import type {
  CodeownersSummary,
  DeclarativeRuleSpec,
  DevStage,
  EffectivePolicyResult,
  EnforcementAction,
  EventKind,
  ExecutionPlane,
  HostKind,
  LockfileVerifyResult,
  ResolvedTier,
  RiskLevel,
  RuleDomain,
  TeamPathPolicy,
  TeamWaiver,
} from '@criterion-team/policy';

export interface DiffAddedLine {
  file: string;
  line: number;
  content: string;
}

export interface GitDiffSnapshot {
  isRepo: boolean;
  repoRoot: string;
  branch: string;
  baseRef?: string;
  headRef?: string;
  upstream: string | null;
  hasRemote: boolean;
  ahead: number;
  behind: number;
  isProtectedBranch: boolean;
  changedFiles: string[];
  stagedFiles: string[];
  untrackedFiles: string[];
  addedLinesCount: number;
  deletedLinesCount: number;
  addedLines: DiffAddedLine[];
  diffText: string;
}

export interface PrMetadata {
  number?: number;
  title: string;
  body: string;
  author?: string;
  baseRef?: string;
  headRef?: string;
  labels: string[];
  draft?: boolean;
  repository?: string;
}

export interface ProjectStack {
  languages: string[];
  frameworks: string[];
  packageManager: string | null;
  isMonorepo: boolean;
  packageScripts: Record<string, string>;
  suggestedVerifyCommands: string[];
}

export interface RiskProfile {
  level: RiskLevel;
  score: number;
  reasons: string[];
  sensitiveFiles: string[];
  policyFilesTouched: string[];
  contractFiles: string[];
  migrationFiles: string[];
  dependencyFiles: string[];
  touchedModules: string[];
  changedLines: number;
  matchedPathPolicies: TeamPathPolicy[];
}

export interface TeamEvent {
  plane: ExecutionPlane;
  host: HostKind;
  event: EventKind;
  cwd: string;
  sessionId: string;
  command?: string;
  toolName?: string;
  filePaths?: string[];
  commitMessage?: string;
  continuationActive?: boolean;
  baseRef?: string;
  headRef?: string;
  pr?: PrMetadata;
}

export interface FindingLocation {
  file: string;
  line?: number;
}

export interface RuleFinding {
  ruleId: string;
  domain: RuleDomain | string;
  title: string;
  action: Exclude<EnforcementAction, 'skip' | 'pass'>;
  locked: boolean;
  summary: string;
  detail?: string;
  suggestion?: string;
  skillToWake?: string;
  affectedFiles: string[];
  locations: FindingLocation[];
}

export interface WaivedFinding {
  finding: RuleFinding;
  waiver: TeamWaiver;
}

export interface RuleContext {
  event: TeamEvent;
  effective: EffectivePolicyResult;
  git: GitDiffSnapshot;
  stack: ProjectStack;
  codeowners: CodeownersSummary;
  lockfileStatus: LockfileVerifyResult;
  stage: DevStage;
  risk: RiskProfile;
  resolvedTier: ResolvedTier;
  pr?: PrMetadata;
}

export interface RuleCheckOutput {
  triggered: boolean;
  action?: Exclude<EnforcementAction, 'skip' | 'pass'>;
  summary?: string;
  detail?: string;
  suggestion?: string;
  skillToWake?: string;
  affectedFiles?: string[];
  locations?: FindingLocation[];
}

export interface RuleDefinition {
  id: string;
  domain: RuleDomain | string;
  title: string;
  description: string;
  planes: ExecutionPlane[];
  events: EventKind[];
  minTier: Exclude<ResolvedTier, 'off'>;
  stages?: DevStage[];
  minRisk?: RiskLevel;
  defaultAction: Exclude<EnforcementAction, 'skip' | 'pass'>;
  check(ctx: RuleContext): RuleCheckOutput | null;
}

export interface CriterionAuditEvent {
  schemaVersion: 1;
  timestamp: string;
  team: string;
  plane: ExecutionPlane;
  host: HostKind;
  event: EventKind;
  repoRoot: string;
  branch: string;
  prNumber?: number;
  stage: DevStage;
  resolvedTier: ResolvedTier;
  riskLevel: RiskLevel;
  riskScore: number;
  decision: 'allow' | 'nudge' | 'ask' | 'block';
  blockedCount: number;
  warnedCount: number;
  waivedCount: number;
  wokenSkills: string[];
  clampedPersonalOverrides: number;
  elapsedMs: number;
}

export interface EvaluationResult {
  decision: 'allow' | 'nudge' | 'ask' | 'block';
  plane: ExecutionPlane;
  stage: DevStage;
  resolvedTier: ResolvedTier;
  risk: RiskProfile;
  findings: RuleFinding[];
  waivedFindings: WaivedFinding[];
  wokenSkills: Array<{ skill: string; ruleId: string; files: string[] }>;
  skippedCount: number;
  effective: EffectivePolicyResult;
  git: GitDiffSnapshot;
  stack: ProjectStack;
  codeowners: CodeownersSummary;
  lockfileStatus: LockfileVerifyResult;
  pr?: PrMetadata;
  auditEvent: CriterionAuditEvent;
  elapsedMs: number;
}

export type DeclarativeRuleList = DeclarativeRuleSpec[];
