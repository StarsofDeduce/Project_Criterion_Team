import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import YAML from 'yaml';
import { evaluateTeamEvent } from '@criterion-team/engine';
import { writeLockfile } from '@criterion-team/policy';
import { BUILTIN_TEAM_RULES } from './index.js';

function git(cwd: string, args: string[]): void {
  execFileSync('git', ['-c', 'core.hooksPath=.git/hooks-disabled', ...args], {
    cwd,
    stdio: ['ignore', 'ignore', 'ignore'],
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test Bot',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test Bot',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  });
}

function createSampleTeamRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'criterion-team-e2e-'));
  git(dir, ['init', '-b', 'main']);
  fs.mkdirSync(path.join(dir, '.criterion'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.github'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src', 'payments'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src', 'billing'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src', 'auth'), { recursive: true });

  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: 'demo-app', scripts: { test: 'echo ok' } }, null, 2),
  );
  fs.writeFileSync(
    path.join(dir, '.github', 'CODEOWNERS'),
    [
      '* @org/platform',
      '/src/payments/ @org/payments',
      '/src/billing/ @org/billing',
      '/src/auth/ @org/security',
    ].join('\n'),
  );
  fs.writeFileSync(
    path.join(dir, '.criterion', 'policy.yaml'),
    YAML.stringify({
      version: 1,
      team: 'demo-team',
      extends: ['preset:team-standard'],
      governance: {
        minTier: 'standard',
        protectPolicyFiles: true,
        policyOwners: ['@org/platform-leads'],
      },
      prPolicy: {
        maxCrossOwnerTeams: 2,
      },
    }),
  );
  writeLockfile(dir, { extends: ['preset:team-standard'] });

  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'chore: init demo repo']);
  git(dir, ['checkout', '-b', 'feat/payments-upgrade']);
  return dir;
}

test('CI PR Gate detects secret leak with exact line location, missing PR evidence, and policy self-modification', () => {
  const dir = createSampleTeamRepo();

  // Introduce a secret leak (exact 20-char AWS Access Key format) + modify policy file + touch 3 CODEOWNERS teams
  const fakeAwsKey = ['AKIA', 'IOSFODNN7', '9876543'].join('');
  fs.writeFileSync(
    path.join(dir, 'src', 'payments', 'gateway.ts'),
    `export const awsKey = "${fakeAwsKey}";\n`,
  );
  fs.writeFileSync(path.join(dir, 'src', 'billing', 'inv.ts'), 'export const inv = 1;\n');
  fs.writeFileSync(path.join(dir, 'src', 'auth', 'login.ts'), 'export const ok = true;\n');
  fs.appendFileSync(path.join(dir, '.criterion', 'policy.yaml'), '\n# sneaky edit\n');

  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'feat(payments): add gateway']);

  const res = evaluateTeamEvent(
    {
      plane: 'ci',
      host: 'ci',
      event: 'pr_gate',
      cwd: dir,
      sessionId: 'ci-test-1',
      baseRef: 'main',
      headRef: 'HEAD',
      pr: {
        number: 42,
        title: 'update stuff',
        body: 'Just a quick change.',
        labels: [],
      },
    },
    { rules: BUILTIN_TEAM_RULES, ignorePersonal: true },
  );

  assert.equal(res.decision, 'block');
  const secretFinding = res.findings.find((f) => f.ruleId === 'security/secret-leak');
  assert.ok(secretFinding, 'Expected security/secret-leak finding');
  assert.equal(secretFinding.locations[0]?.file, 'src/payments/gateway.ts');
  assert.equal(secretFinding.locations[0]?.line, 1);

  assert.ok(
    res.findings.some((f) => f.ruleId === 'ownership/policy-self-protection' && f.action === 'block'),
    'Expected policy self-protection block',
  );
  assert.ok(
    res.findings.some((f) => f.ruleId === 'ownership/codeowner-alignment'),
    'Expected CODEOWNERS cross-team alignment finding',
  );
  assert.ok(
    res.findings.some((f) => f.ruleId === 'collaboration/pr-contract'),
    'Expected PR contract violation',
  );
  assert.ok(
    res.findings.some((f) => f.ruleId === 'collaboration/ai-verification-evidence'),
    'Expected AI verification evidence violation',
  );
});

test('Clean PR with valid title, issue ref, sections, and verification evidence passes CI Gate', () => {
  const dir = createSampleTeamRepo();

  fs.writeFileSync(path.join(dir, 'src', 'payments', 'calc.ts'), 'export const add = (a: number, b: number) => a + b;\n');
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'feat(payments): add calc helper (#88)']);

  const res = evaluateTeamEvent(
    {
      plane: 'ci',
      host: 'ci',
      event: 'pr_gate',
      cwd: dir,
      sessionId: 'ci-test-2',
      baseRef: 'main',
      headRef: 'HEAD',
      pr: {
        number: 89,
        title: 'feat(payments): add calc helper (#88)',
        body: '## Summary\nAdd deterministic calculator.\n\n## Verification\n- Ran `npm test` — passed (12/12)\n',
        labels: [],
      },
    },
    { rules: BUILTIN_TEAM_RULES, ignorePersonal: true },
  );

  assert.equal(res.decision, 'allow');
  assert.equal(res.findings.length, 0);
});

test('Local hook blocks --no-verify bypass attempt immediately', () => {
  const dir = createSampleTeamRepo();
  const res = evaluateTeamEvent(
    {
      plane: 'local',
      host: 'antigravity',
      event: 'pre_tool_use',
      cwd: dir,
      sessionId: 'local-1',
      toolName: 'run_command',
      command: 'git commit --no-verify -m "skip"',
    },
    { rules: BUILTIN_TEAM_RULES, ignorePersonal: true },
  );

  assert.equal(res.decision, 'block');
  assert.ok(res.findings.some((f) => f.ruleId === 'scope-guard/destructive-command'));
});
