import {
  filterMatchingFiles,
  matchesAnyGlob,
  normalizeRelPath,
  TIER_ORDER,
  type DevStage,
  type ResolvedTier,
  type RiskLevel,
  type TeamPathPolicy,
  type TeamPolicyConfig,
} from '@criterion-team/policy';
import type { GitDiffSnapshot, RiskProfile, TeamEvent } from './types.js';

const DEPENDENCY_MANIFEST_GLOBS = [
  '**/package.json',
  '**/package-lock.json',
  '**/pnpm-lock.yaml',
  '**/yarn.lock',
  '**/pyproject.toml',
  '**/requirements*.txt',
  '**/poetry.lock',
  '**/uv.lock',
  '**/go.mod',
  '**/go.sum',
  '**/Cargo.toml',
  '**/Cargo.lock',
  '**/pom.xml',
  '**/build.gradle*',
];

export function detectStage(policy: TeamPolicyConfig, event: TeamEvent, git: GitDiffSnapshot): DevStage {
  if (policy.stage !== 'auto') {
    return policy.stage;
  }
  if (event.plane === 'ci' || event.event === 'pr_gate') {
    return /^release\//.test(git.branch) ? 'release' : 'deliver';
  }
  if (/^(release|hotfix)\//.test(git.branch) || git.isProtectedBranch) {
    return 'release';
  }
  if (/^(wip|exp|spike|proto)\//.test(git.branch)) {
    return 'prototype';
  }
  if (
    event.event === 'git_pre_push' ||
    event.event === 'git_pre_commit' ||
    event.event === 'git_commit_msg' ||
    event.event === 'stop'
  ) {
    return 'deliver';
  }
  return 'implement';
}

function extractModule(filePath: string): string {
  const parts = normalizeRelPath(filePath).split('/');
  if (parts.length >= 2 && (parts[0] === 'packages' || parts[0] === 'apps' || parts[0] === 'services' || parts[0] === 'src')) {
    return `${parts[0]}/${parts[1]}`;
  }
  return parts[0] || 'root';
}

export function computeRiskProfile(
  policy: TeamPolicyConfig,
  git: GitDiffSnapshot,
  event: TeamEvent,
): RiskProfile {
  const files = [...new Set([...git.changedFiles, ...(event.filePaths ?? []).map(normalizeRelPath)])];
  const policyFilesTouched = filterMatchingFiles(files, policy.governance.policyFiles);
  const sensitiveFiles = filterMatchingFiles(files, policy.sensitivePathPatterns);
  const contractFiles = filterMatchingFiles(files, policy.contractPathPatterns);
  const migrationFiles = filterMatchingFiles(files, policy.migrationPathPatterns);
  const dependencyFiles = filterMatchingFiles(files, DEPENDENCY_MANIFEST_GLOBS);
  const touchedModules = [...new Set(files.map(extractModule))];
  const changedLines = git.addedLinesCount + git.deletedLinesCount;

  const matchedPathPolicies: TeamPathPolicy[] = policy.pathPolicies.filter((pp) =>
    files.some((f) => matchesAnyGlob(f, pp.match)),
  );

  let score = 0;
  const reasons: string[] = [];

  if (policyFilesTouched.length > 0 && policy.governance.protectPolicyFiles) {
    score += 70;
    reasons.push(`Touched governance/policy files: ${policyFilesTouched.join(', ')}`);
  }
  if (sensitiveFiles.length > 0) {
    score += 35;
    reasons.push(`Touched ${sensitiveFiles.length} sensitive file(s)`);
  }
  if (migrationFiles.length > 0) {
    score += 30;
    reasons.push(`Touched ${migrationFiles.length} database/migration file(s)`);
  }
  if (contractFiles.length > 0) {
    score += 20;
    reasons.push(`Touched ${contractFiles.length} API/contract file(s)`);
  }
  if (dependencyFiles.length > 0) {
    score += 15;
    reasons.push(`Touched dependency manifest/lockfile(s)`);
  }
  if (changedLines >= policy.prPolicy.maxChangedLinesHard) {
    score += 35;
    reasons.push(`Very large diff (${changedLines} lines)`);
  } else if (changedLines >= policy.prPolicy.maxChangedLinesSoft) {
    score += 15;
    reasons.push(`Large diff (${changedLines} lines)`);
  }
  if (touchedModules.length >= policy.scopeDriftModuleThreshold) {
    score += 15;
    reasons.push(`Spans ${touchedModules.length} modules`);
  }
  if (git.isProtectedBranch) {
    score += 25;
    reasons.push(`On protected branch "${git.branch}"`);
  }

  let level: RiskLevel = 'low';
  if (score >= 70) level = 'critical';
  else if (score >= 40) level = 'high';
  else if (score >= 20) level = 'medium';

  return {
    level,
    score,
    reasons,
    sensitiveFiles,
    policyFilesTouched,
    contractFiles,
    migrationFiles,
    dependencyFiles,
    touchedModules,
    changedLines,
    matchedPathPolicies,
  };
}

export function resolveEffectiveTier(
  policy: TeamPolicyConfig,
  stage: DevStage,
  risk: RiskProfile,
): ResolvedTier {
  const floor = policy.governance.minTier;
  let tier: ResolvedTier;

  if (policy.tier !== 'auto') {
    tier = policy.tier;
  } else {
    const stageMap: Record<DevStage, ResolvedTier> = {
      prototype: 'chill',
      implement: 'standard',
      deliver: 'strict',
      release: 'paranoid',
    };
    tier = stageMap[stage];
    if (risk.level === 'critical') {
      tier = 'paranoid';
    } else if (risk.level === 'high' && TIER_ORDER[tier] < TIER_ORDER.strict) {
      tier = 'strict';
    }
  }

  // Apply pathPolicy tier escalations (monotonic upward)
  for (const pp of risk.matchedPathPolicies) {
    if (pp.tier && TIER_ORDER[pp.tier] > TIER_ORDER[tier]) {
      tier = pp.tier;
    }
  }

  // Enforce team floor unless allowLocalEnvBypass explicitly turned off locally
  if (tier !== 'off' && TIER_ORDER[tier] < TIER_ORDER[floor]) {
    tier = floor;
  }
  if (tier === 'off' && !policy.governance.allowLocalEnvBypass) {
    tier = floor;
  }

  return tier;
}
