import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import YAML from 'yaml';
import {
  applyPersonalOverlayWithFloor,
  DEFAULT_TEAM_POLICY,
  findMatchingTeamWaiver,
  loadEffectivePolicy,
  loadTeamWaivers,
  mergeTeamPolicyLayers,
  resolveCodeowners,
  validateTeamPolicy,
  verifyLockfile,
  writeLockfile,
} from './index.js';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('Monotonic Floor: personal config can tighten tier, never weaken below governance.minTier', () => {
  const teamPolicy = mergeTeamPolicyLayers(DEFAULT_TEAM_POLICY, {
    tier: 'standard',
    governance: { minTier: 'standard', allowLocalEnvBypass: false },
    lockedRules: ['security/secret-leak'],
    lockedDomains: ['security'],
  });

  // Attempt to downgrade to chill & disable locked rule
  const downgraded = applyPersonalOverlayWithFloor(
    teamPolicy,
    {
      tier: 'chill',
      domains: { security: false },
      rules: { 'security/secret-leak': { enabled: false, mode: 'nudge' } },
    },
    'local',
    { tier: 'off' },
  );

  assert.equal(downgraded.effective.tier, 'standard');
  assert.equal(downgraded.effective.domains.security, true);
  assert.ok(downgraded.clampedOverrides.length >= 3);

  // Tightening to paranoid succeeds without clamping
  const tightened = applyPersonalOverlayWithFloor(
    teamPolicy,
    { tier: 'paranoid' },
    'local',
    {},
  );
  assert.equal(tightened.effective.tier, 'paranoid');
  assert.equal(tightened.clampedOverrides.length, 0);
});

test('Team Waivers: validates missing fields, expired waivers, and path-scoped matching', () => {
  const dir = makeTempDir('criterion-team-waivers-');
  fs.mkdirSync(path.join(dir, '.criterion'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, '.criterion', 'waivers.yaml'),
    YAML.stringify({
      version: 1,
      waivers: [
        {
          id: 'WVR-ACTIVE',
          ruleId: 'scope-guard/large-diff',
          paths: ['src/generated/**'],
          reason: 'OpenAPI SDK regen',
          issue: '#101',
          approvedBy: '@lead',
          expiresAt: '2027-01-01T00:00:00Z',
        },
        {
          id: 'WVR-EXPIRED',
          ruleId: 'collaboration/pr-contract',
          reason: 'Old temporary waiver',
          issue: '#90',
          approvedBy: '@lead',
          expiresAt: '2025-01-01T00:00:00Z',
        },
        {
          id: 'WVR-BAD',
          ruleId: 'security/secret-leak',
          reason: 'Missing approver and issue',
        },
      ],
    }),
    'utf8',
  );

  const loaded = loadTeamWaivers(dir, new Date('2026-06-01T00:00:00Z'));
  assert.equal(loaded.activeWaivers.length, 1);
  assert.equal(loaded.activeWaivers[0]?.id, 'WVR-ACTIVE');
  assert.ok(loaded.issues.some((i) => i.code === 'expired' && i.waiverId === 'WVR-EXPIRED'));
  assert.ok(loaded.issues.some((i) => i.code === 'missing_field' && i.waiverId === 'WVR-BAD'));

  // Matches when all files are within src/generated/**
  assert.ok(
    findMatchingTeamWaiver(loaded.activeWaivers, 'scope-guard/large-diff', [
      'src/generated/client.ts',
    ]),
  );
  // Does NOT match if an out-of-scope file is included
  assert.equal(
    findMatchingTeamWaiver(loaded.activeWaivers, 'scope-guard/large-diff', [
      'src/generated/client.ts',
      'src/core/app.ts',
    ]),
    null,
  );
});

test('CODEOWNERS parser resolves last-match-wins owners and detects cross-team boundaries', () => {
  const dir = makeTempDir('criterion-team-co-');
  fs.mkdirSync(path.join(dir, '.github'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, '.github', 'CODEOWNERS'),
    [
      '# Global fallback',
      '* @org/platform',
      '/src/payments/ @org/payments-team',
      '/src/billing/ @org/billing-team',
    ].join('\n'),
    'utf8',
  );

  const summary = resolveCodeowners(dir, [
    'src/payments/charge.ts',
    'src/billing/invoice.ts',
    'README.md',
  ]);
  assert.equal(summary.found, true);
  assert.deepEqual(summary.fileOwners['src/payments/charge.ts'], ['@org/payments-team']);
  assert.deepEqual(summary.fileOwners['src/billing/invoice.ts'], ['@org/billing-team']);
  assert.deepEqual(summary.fileOwners['README.md'], ['@org/platform']);
  assert.equal(summary.distinctOwnerGroups.length, 3);
});

test('Lockfile write & verify catches tampering of local custom rules', () => {
  const dir = makeTempDir('criterion-team-lock-');
  fs.mkdirSync(path.join(dir, '.criterion', 'rules'), { recursive: true });
  const ruleFile = path.join(dir, '.criterion', 'rules', 'custom.yaml');
  fs.writeFileSync(ruleFile, 'rules:\n  - id: custom/no-todo\n', 'utf8');

  writeLockfile(dir, { extends: ['preset:team-standard'] });
  const ok = verifyLockfile(dir, { extends: ['preset:team-standard'] });
  assert.equal(ok.valid, true);

  // Tamper with local rule file
  fs.writeFileSync(ruleFile, 'rules:\n  - id: custom/no-todo\n    action: nudge\n', 'utf8');
  const tampered = verifyLockfile(dir, { extends: ['preset:team-standard'] });
  assert.equal(tampered.valid, false);
  assert.ok(tampered.mismatches.some((m) => m.reason === 'hash_mismatch'));
});

test('Schema validation flags invalid tier and unknown preset', () => {
  const res = validateTeamPolicy({
    version: 1,
    team: 'demo',
    tier: 'ultra-mega',
    extends: ['preset:does-not-exist'],
  });
  assert.equal(res.valid, false);
  assert.equal(res.errors.length, 2);
});

test('loadEffectivePolicy resolves preset extends and enforces CI isolation', () => {
  const dir = makeTempDir('criterion-team-load-');
  fs.mkdirSync(path.join(dir, '.criterion'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, '.criterion', 'policy.yaml'),
    YAML.stringify({
      version: 1,
      team: 'core-eng',
      extends: ['preset:team-strict'],
    }),
    'utf8',
  );

  const loaded = loadEffectivePolicy(dir, {
    plane: 'ci',
    envOverrides: { tier: 'off' },
  });
  assert.equal(loaded.hasTeamPolicy, true);
  assert.equal(loaded.policy.team, 'core-eng');
  assert.equal(loaded.policy.tier, 'strict');
  assert.ok(loaded.lockedRuleIds.has('ownership/policy-self-protection'));
});
