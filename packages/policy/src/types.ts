export type HostKind = 'claude-code' | 'antigravity' | 'cursor' | 'git-hook' | 'cli' | 'mcp' | 'ci';

export type ExecutionPlane = 'local' | 'ci';

export type EventKind =
  | 'session_start'
  | 'pre_tool_use'
  | 'post_tool_use'
  | 'stop'
  | 'git_pre_commit'
  | 'git_commit_msg'
  | 'git_pre_push'
  | 'pr_gate'
  | 'manual_check';

export type ResolvedTier = 'off' | 'chill' | 'standard' | 'strict' | 'paranoid';
export type IntensityTier = ResolvedTier | 'auto';

export type DevStage = 'prototype' | 'implement' | 'deliver' | 'release';
export type StageSetting = DevStage | 'auto';

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type PersonalRuleDomain =
  | 'git-sync'
  | 'scope-guard'
  | 'verification'
  | 'security'
  | 'delivery'
  | 'docs-sync';

export type TeamRuleDomain =
  | 'ownership'
  | 'collaboration'
  | 'supply-chain'
  | 'ci-parity';

export type RuleDomain = PersonalRuleDomain | TeamRuleDomain;

export type EnforcementAction = 'skip' | 'pass' | 'nudge' | 'wake_skill' | 'ask' | 'block';
export type RuleMode = 'inherit' | 'off' | 'nudge' | 'ask' | 'block';

export const TIER_ORDER: Record<ResolvedTier, number> = {
  off: 0,
  chill: 1,
  standard: 2,
  strict: 3,
  paranoid: 4,
};

export const MODE_ORDER: Record<Exclude<RuleMode, 'inherit'>, number> = {
  off: 0,
  nudge: 1,
  ask: 2,
  block: 3,
};

export const RISK_ORDER: Record<RiskLevel, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

export const ALL_DOMAINS: RuleDomain[] = [
  'git-sync',
  'scope-guard',
  'verification',
  'security',
  'delivery',
  'docs-sync',
  'ownership',
  'collaboration',
  'supply-chain',
  'ci-parity',
];

export interface RuleOverride {
  enabled?: boolean;
  mode?: RuleMode;
  locked?: boolean;
  ignorePaths?: string[];
  options?: Record<string, unknown>;
}

export interface TeamPathPolicy {
  name?: string;
  match: string[];
  tier?: ResolvedTier;
  stage?: DevStage;
  enableRules?: string[];
  disableRules?: string[];
  requireOwners?: string[];
  requireMigrationNote?: boolean;
  requireSecurityReview?: boolean;
}

export interface CommitStyleConfig {
  convention: 'conventional' | 'gitmoji' | 'freeform-clear';
  language: 'any' | 'en' | 'zh';
  allowedTypes: string[];
  requireScope: boolean;
  requireIssueRef: boolean;
  issuePattern: string;
  minSubjectLength: number;
  maxSubjectLength: number;
}

export interface PrPolicyConfig {
  language: 'zh' | 'en' | 'any';
  requireTitleConvention: boolean;
  requireIssueRef: boolean;
  issuePattern: string;
  requiredSections: string[];
  maxChangedLinesSoft: number;
  maxChangedLinesHard: number;
  maxCrossOwnerTeams: number;
  requireVerificationEvidence: boolean;
  verificationPatterns: string[];
  requireBreakingChangeNote: boolean;
}

export interface DependencyPolicyConfig {
  requireLockfileSync: boolean;
  blockedPackages: string[];
  warnInstallScripts: boolean;
  allowMajorUpgradeWithoutNote: boolean;
}

export interface GovernanceConfig {
  minTier: ResolvedTier;
  allowLocalEnvBypass: boolean;
  allowPersonalWaiversOnLocked: boolean;
  protectPolicyFiles: boolean;
  policyFiles: string[];
  policyOwners: string[];
  requireLockfileIntegrity: boolean;
  requiredVerifyCommands: string[];
  minEngineVersion?: string;
}

export interface DeclarativeRuleSpec {
  id: string;
  domain?: RuleDomain | string;
  title?: string;
  description?: string;
  planes?: ExecutionPlane[];
  events?: EventKind[];
  minTier?: Exclude<ResolvedTier, 'off'>;
  stages?: DevStage[];
  minRisk?: RiskLevel;
  action?: Exclude<EnforcementAction, 'skip' | 'pass'>;
  locked?: boolean;
  commandRegex?: string;
  diffAddedRegex?: string;
  filePathGlobs?: string[];
  branchRegex?: string;
  summary?: string;
  suggestion?: string;
  skillToWake?: string;
}

export interface TeamPolicyConfig {
  version: number;
  team: string;
  preset?: string;
  extends: string[];
  tier: IntensityTier;
  stage: StageSetting;
  governance: GovernanceConfig;
  lockedRules: string[];
  lockedDomains: RuleDomain[];
  protectedBranches: string[];
  branchNamePattern: string;
  sensitivePathPatterns: string[];
  contractPathPatterns: string[];
  migrationPathPatterns: string[];
  scopeDriftFileThreshold: number;
  scopeDriftModuleThreshold: number;
  largeDiffLineThreshold: number;
  maxHookDepth: number;
  loopRepeatThreshold: number;
  loopWindowSeconds: number;
  deduplicateInSession: boolean;
  maxNudgesPerEvent: number;
  commitStyle: CommitStyleConfig;
  prPolicy: PrPolicyConfig;
  dependencyPolicy: DependencyPolicyConfig;
  pathPolicies: TeamPathPolicy[];
  domains: Record<RuleDomain, boolean>;
  rules: Record<string, RuleOverride>;
}

export type PartialTeamPolicyConfig = {
  version?: number;
  team?: string;
  preset?: string;
  extends?: string[];
  tier?: IntensityTier;
  stage?: StageSetting;
  governance?: Partial<GovernanceConfig>;
  lockedRules?: string[];
  lockedDomains?: RuleDomain[];
  protectedBranches?: string[];
  branchNamePattern?: string;
  sensitivePathPatterns?: string[];
  contractPathPatterns?: string[];
  migrationPathPatterns?: string[];
  scopeDriftFileThreshold?: number;
  scopeDriftModuleThreshold?: number;
  largeDiffLineThreshold?: number;
  maxHookDepth?: number;
  loopRepeatThreshold?: number;
  loopWindowSeconds?: number;
  deduplicateInSession?: boolean;
  maxNudgesPerEvent?: number;
  commitStyle?: Partial<CommitStyleConfig>;
  prPolicy?: Partial<PrPolicyConfig>;
  dependencyPolicy?: Partial<DependencyPolicyConfig>;
  pathPolicies?: TeamPathPolicy[];
  domains?: Partial<Record<RuleDomain, boolean>>;
  rules?: Record<string, RuleOverride>;
};

export interface TeamWaiver {
  id: string;
  ruleId: string;
  paths?: string[];
  reason: string;
  issue: string;
  approvedBy: string;
  expiresAt: string;
  createdAt?: string;
}

export interface TeamWaiversFile {
  version?: number;
  waivers: TeamWaiver[];
}

export interface WaiverValidationIssue {
  waiverId: string;
  severity: 'error' | 'warning';
  code: 'missing_field' | 'invalid_expiry' | 'expired' | 'expiring_soon' | 'duplicate_id';
  message: string;
}

export interface LockfileEntry {
  source: string;
  kind: 'preset' | 'local-file' | 'rule-pack';
  resolvedPath?: string;
  sha256: string;
  updatedAt: string;
}

export interface CriterionLockfile {
  version: number;
  generatedBy: string;
  entries: LockfileEntry[];
}

export interface LockfileVerifyResult {
  exists: boolean;
  valid: boolean;
  mismatches: Array<{
    source: string;
    reason: 'missing_entry' | 'hash_mismatch' | 'missing_file' | 'stale_entry';
    expected?: string;
    actual?: string;
  }>;
}

export interface PolicyValidationIssue {
  path: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface PolicyValidationResult {
  valid: boolean;
  errors: PolicyValidationIssue[];
  warnings: PolicyValidationIssue[];
}

export interface ClampedOverride {
  target: string;
  requested: string;
  enforced: string;
  reason: string;
}

export interface EffectivePolicyResult {
  policy: TeamPolicyConfig;
  teamPolicyPath: string | null;
  hasTeamPolicy: boolean;
  personalConfigPath: string | null;
  hasPersonalOverlay: boolean;
  resolvedExtends: string[];
  lockedRuleIds: Set<string>;
  clampedOverrides: ClampedOverride[];
  validation: PolicyValidationResult;
  waivers: TeamWaiver[];
  waiverIssues: WaiverValidationIssue[];
  declarativeRules: DeclarativeRuleSpec[];
}

export interface CodeownerRule {
  pattern: string;
  owners: string[];
  line: number;
}

export interface CodeownersSummary {
  found: boolean;
  filePath: string | null;
  rules: CodeownerRule[];
  fileOwners: Record<string, string[]>;
  distinctOwnerGroups: string[];
  unownedFiles: string[];
}
