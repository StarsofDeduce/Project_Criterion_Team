import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runCli } from './index.js';

function git(cwd: string, args: string[]): void {
  execFileSync('git', ['-c', 'core.hooksPath=.git/hooks-disabled', ...args], {
    cwd,
    stdio: ['ignore', 'ignore', 'ignore'],
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'CLI Tester',
      GIT_AUTHOR_EMAIL: 'cli@example.com',
      GIT_COMMITTER_NAME: 'CLI Tester',
      GIT_COMMITTER_EMAIL: 'cli@example.com',
    },
  });
}

test('CLI lifecycle: init -> doctor -> sync -> waive add -> check -> ci', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'criterion-team-cli-'));
  git(dir, ['init', '-b', 'main']);
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: 'cli-demo', scripts: { test: 'echo ok' } }, null, 2),
  );

  // 1. init
  const initCode = await runCli(['init', '--preset', 'standard', '--team', 'acme-core'], dir);
  assert.equal(initCode, 0);
  assert.ok(fs.existsSync(path.join(dir, '.criterion', 'policy.yaml')));
  assert.ok(fs.existsSync(path.join(dir, '.criterion', 'waivers.yaml')));
  assert.ok(fs.existsSync(path.join(dir, '.criterion', 'lock.json')));

  // 2. doctor passes
  const doctorCode = await runCli(['doctor', '--json'], dir);
  assert.equal(doctorCode, 0);

  // 3. waive add
  const waiveCode = await runCli(
    [
      'waive',
      'add',
      '--rule',
      'scope-guard/large-diff',
      '--reason',
      'Generated OpenAPI bindings',
      '--issue',
      '#77',
      '--approved-by',
      '@lead',
      '--days',
      '14',
    ],
    dir,
  );
  assert.equal(waiveCode, 0);

  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'chore: initialize team criterion']);
  git(dir, ['checkout', '-b', 'feat/add-service']);

  fs.writeFileSync(path.join(dir, 'service.ts'), 'export const ok = true;\n');
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'feat: add service (#78)']);

  // 4. ci gate passes with valid PR contract + SARIF + Audit output
  const sarifPath = path.join(dir, 'out.sarif');
  const auditPath = path.join(dir, 'audit.jsonl');
  const ciCode = await runCli(
    [
      'ci',
      '--base',
      'main',
      '--head',
      'HEAD',
      '--pr-title',
      'feat: add service (#78)',
      '--pr-body',
      '## Summary\nAdd service.\n\n## Verification\n- Ran `npm test` — passed (1/1)',
      '--sarif',
      sarifPath,
      '--audit',
      auditPath,
    ],
    dir,
  );
  assert.equal(ciCode, 0);
  assert.ok(fs.existsSync(sarifPath));
  assert.ok(fs.existsSync(auditPath));
});
