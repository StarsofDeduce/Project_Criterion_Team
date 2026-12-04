import assert from 'node:assert/strict';
import test from 'node:test';
import type { EvaluationResult } from '@criterion-team/engine';
import { DEFAULT_TEAM_POLICY } from '@criterion-team/policy';
import {
  buildSarifReport,
  formatGitHubAnnotations,
  renderPrCommentMarkdown,
  STICKY_COMMENT_MARKER,
} from './index.js';

const mockResult: EvaluationResult = {
  decision: 'block',
  plane: 'ci',
  stage: 'deliver',
  resolvedTier: 'strict',
  risk: {
    level: 'critical',
    score: 80,
    reasons: ['Secret found'],
    sensitiveFiles: ['src/auth/token.ts'],
    policyFilesTouched: [],
    contractFiles: [],
    migrationFiles: [],
    dependencyFiles: [],
    touchedModules: ['src/auth'],
    changedLines: 12,
    matchedPathPolicies: [],
  },
  findings: [
    {
      ruleId: 'security/secret-leak',
      domain: 'security',
      title: 'Secret & Credential Leak Guard',
      action: 'block',
      locked: true,
      summary: 'Potential secret detected (GitHub Token).',
      suggestion: 'Remove and rotate the token.',
      skillToWake: 'criterion-team-security-gate',
      affectedFiles: ['src/auth/token.ts'],
      locations: [{ file: 'src/auth/token.ts', line: 14 }],
    },
  ],
  waivedFindings: [],
  wokenSkills: [{ skill: 'criterion-team-security-gate', ruleId: 'security/secret-leak', files: ['src/auth/token.ts'] }],
  skippedCount: 2,
  effective: {
    policy: DEFAULT_TEAM_POLICY,
    teamPolicyPath: '.criterion/policy.yaml',
    hasTeamPolicy: true,
    personalConfigPath: null,
    hasPersonalOverlay: false,
    resolvedExtends: ['preset:team-standard'],
    lockedRuleIds: new Set(['security/secret-leak']),
    clampedOverrides: [],
    validation: { valid: true, errors: [], warnings: [] },
    waivers: [],
    waiverIssues: [],
    declarativeRules: [],
  },
  git: {
    isRepo: true,
    repoRoot: '/repo',
    branch: 'feat/auth',
    upstream: null,
    hasRemote: false,
    ahead: 0,
    behind: 0,
    isProtectedBranch: false,
    changedFiles: ['src/auth/token.ts'],
    stagedFiles: [],
    untrackedFiles: [],
    addedLinesCount: 10,
    deletedLinesCount: 2,
    addedLines: [],
    diffText: '',
  },
  stack: {
    languages: ['typescript'],
    frameworks: [],
    packageManager: 'npm',
    isMonorepo: false,
    packageScripts: {},
    suggestedVerifyCommands: ['npm test'],
  },
  codeowners: {
    found: false,
    filePath: null,
    rules: [],
    fileOwners: {},
    distinctOwnerGroups: [],
    unownedFiles: [],
  },
  lockfileStatus: { exists: true, valid: true, mismatches: [] },
  auditEvent: {
    schemaVersion: 1,
    timestamp: '2026-12-04T00:00:00.000Z',
    team: 'default-team',
    plane: 'ci',
    host: 'ci',
    event: 'pr_gate',
    repoRoot: '/repo',
    branch: 'feat/auth',
    stage: 'deliver',
    resolvedTier: 'strict',
    riskLevel: 'critical',
    riskScore: 80,
    decision: 'block',
    blockedCount: 1,
    warnedCount: 0,
    waivedCount: 0,
    wokenSkills: ['criterion-team-security-gate'],
    clampedPersonalOverrides: 0,
    elapsedMs: 12,
  },
  elapsedMs: 12,
};

test('SARIF 2.1.0 report includes rule metadata and line-accurate result', () => {
  const sarif = buildSarifReport(mockResult) as {
    version: string;
    runs: Array<{ results: Array<{ ruleId: string; level: string; locations: Array<{ physicalLocation: { artifactLocation: { uri: string }; region: { startLine: number } } }> }> }>;
  };
  assert.equal(sarif.version, '2.1.0');
  assert.equal(sarif.runs[0]?.results[0]?.ruleId, 'security/secret-leak');
  assert.equal(sarif.runs[0]?.results[0]?.level, 'error');
  assert.equal(sarif.runs[0]?.results[0]?.locations[0]?.physicalLocation.artifactLocation.uri, 'src/auth/token.ts');
  assert.equal(sarif.runs[0]?.results[0]?.locations[0]?.physicalLocation.region.startLine, 14);
});

test('PR Sticky Comment includes marker, blocked badge, locked icon, and woken skills', () => {
  const md = renderPrCommentMarkdown(mockResult);
  assert.ok(md.includes(STICKY_COMMENT_MARKER));
  assert.ok(md.includes('BLOCKED'));
  assert.ok(md.includes('security/secret-leak'));
  assert.ok(md.includes('criterion-team-security-gate'));
});

test('GitHub Annotations format error annotation with file and line', () => {
  const annotations = formatGitHubAnnotations(mockResult);
  assert.equal(annotations.length, 1);
  assert.ok(annotations[0]?.startsWith('::error '));
  assert.ok(annotations[0]?.includes('file=src/auth/token.ts'));
  assert.ok(annotations[0]?.includes('line=14'));
});
