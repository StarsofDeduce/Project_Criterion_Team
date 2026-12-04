import {
  findMatchingTeamWaiver,
  loadEffectivePolicy,
  matchesAnyGlob,
  resolveCodeowners,
  RISK_ORDER,
  TIER_ORDER,
  verifyLockfile,
  type DeclarativeRuleSpec,
  type EnforcementAction,
  type RuleDomain,
} from '@criterion-team/policy';
import { collectGitSnapshot, resolveGitRepoRoot } from './git.js';
import { loadPrMetadataFromEnvironment } from './pr-context.js';
import { computeRiskProfile, detectStage, resolveEffectiveTier } from './risk.js';
import { detectProjectStack } from './stack.js';
import type {
  EvaluationResult,
  FindingLocation,
  RuleContext,
  RuleDefinition,
  RuleFinding,
  TeamEvent,
  WaivedFinding,
} from './types.js';

export function compileDeclarativeRule(spec: DeclarativeRuleSpec): RuleDefinition {
  const commandRx = spec.commandRegex ? new RegExp(spec.commandRegex, 'i') : null;
  const diffRx = spec.diffAddedRegex ? new RegExp(spec.diffAddedRegex, 'i') : null;
  const branchRx = spec.branchRegex ? new RegExp(spec.branchRegex, 'i') : null;

  return {
    id: spec.id,
    domain: spec.domain ?? 'collaboration',
    title: spec.title ?? spec.id,
    description: spec.description ?? spec.summary ?? `Declarative team rule ${spec.id}`,
    planes: spec.planes ?? ['local', 'ci'],
    events: spec.events ?? ['pre_tool_use', 'git_pre_commit', 'git_pre_push', 'pr_gate', 'manual_check'],
    minTier: spec.minTier ?? 'standard',
    stages: spec.stages,
    minRisk: spec.minRisk,
    defaultAction: spec.action ?? 'nudge',
    check(ctx) {
      const matchedFiles = spec.filePathGlobs?.length
        ? ctx.git.changedFiles.filter((f) => matchesAnyGlob(f, spec.filePathGlobs!))
        : [];
      const locations: FindingLocation[] = [];

      let matched = false;
      if (commandRx && ctx.event.command && commandRx.test(ctx.event.command)) {
        matched = true;
      }
      if (branchRx && ctx.git.branch && branchRx.test(ctx.git.branch)) {
        matched = true;
      }
      if (spec.filePathGlobs?.length && matchedFiles.length > 0 && !diffRx) {
        matched = true;
        matchedFiles.forEach((f) => locations.push({ file: f }));
      }
      if (diffRx) {
        const candidateLines = spec.filePathGlobs?.length
          ? ctx.git.addedLines.filter((l) => matchesAnyGlob(l.file, spec.filePathGlobs!))
          : ctx.git.addedLines;
        for (const added of candidateLines) {
          if (diffRx.test(added.content)) {
            matched = true;
            locations.push({ file: added.file, line: added.line });
          }
        }
      }

      if (!matched) return null;

      const affected = [...new Set([...matchedFiles, ...locations.map((l) => l.file)])];
      return {
        triggered: true,
        summary: spec.summary ?? `Triggered declarative team rule "${spec.id}".`,
        suggestion: spec.suggestion,
        skillToWake: spec.skillToWake,
        affectedFiles: affected,
        locations: locations.slice(0, 20),
      };
    },
  };
}

function actionSeverity(action: EnforcementAction): number {
  switch (action) {
    case 'skip':
    case 'pass':
      return 0;
    case 'nudge':
    case 'wake_skill':
      return 1;
    case 'ask':
      return 2;
    case 'block':
      return 3;
  }
}

export interface EvaluateOptions {
  rules: RuleDefinition[];
  stagedOnly?: boolean;
  ignorePersonal?: boolean;
  now?: Date;
}

export function evaluateTeamEvent(event: TeamEvent, options: EvaluateOptions): EvaluationResult {
  const startedAt = Date.now();
  const repoRoot = resolveGitRepoRoot(event.cwd);
  const effective = loadEffectivePolicy(repoRoot, {
    plane: event.plane,
    ignorePersonal: options.ignorePersonal,
    now: options.now,
  });

  const policy = effective.policy;
  const pr = event.pr ?? (event.plane === 'ci' ? loadPrMetadataFromEnvironment() : undefined);
  const git = collectGitSnapshot(repoRoot, policy.protectedBranches, {
    plane: event.plane,
    baseRef: event.baseRef ?? pr?.baseRef,
    headRef: event.headRef ?? pr?.headRef,
    stagedOnly: options.stagedOnly ?? event.event === 'git_pre_commit',
  });
  const stack = detectProjectStack(repoRoot);
  const codeowners = resolveCodeowners(repoRoot, git.changedFiles);
  const lockfileStatus = verifyLockfile(repoRoot, policy);
  const stage = detectStage(policy, event, git);
  const risk = computeRiskProfile(policy, git, event);
  const resolvedTier = resolveEffectiveTier(policy, stage, risk);

  const ctx: RuleContext = {
    event,
    effective,
    git,
    stack,
    codeowners,
    lockfileStatus,
    stage,
    risk,
    resolvedTier,
    pr,
  };

  const compiledDeclarative = effective.declarativeRules.map(compileDeclarativeRule);
  const allRules = [...options.rules, ...compiledDeclarative];

  const findings: RuleFinding[] = [];
  const waivedFindings: WaivedFinding[] = [];
  const wokenSkills: Array<{ skill: string; ruleId: string; files: string[] }> = [];
  let skippedCount = 0;

  const lockedDomains = new Set<RuleDomain>(policy.lockedDomains);

  for (const rule of allRules) {
    const isLocked =
      effective.lockedRuleIds.has(rule.id) ||
      lockedDomains.has(rule.domain as RuleDomain) ||
      effective.declarativeRules.some((d) => d.id === rule.id && d.locked);

    if (!rule.planes.includes(event.plane)) {
      skippedCount += 1;
      continue;
    }
    if (!rule.events.includes(event.event)) {
      skippedCount += 1;
      continue;
    }

    const domainEnabled = policy.domains[rule.domain as RuleDomain] ?? true;
    const ruleOverride = policy.rules[rule.id];

    // Check disable switches (locked rules ignore disable switches)
    if (!isLocked) {
      if (!domainEnabled || ruleOverride?.enabled === false || ruleOverride?.mode === 'off') {
        skippedCount += 1;
        continue;
      }
      if (resolvedTier === 'off') {
        skippedCount += 1;
        continue;
      }
      if (TIER_ORDER[resolvedTier] < TIER_ORDER[rule.minTier]) {
        skippedCount += 1;
        continue;
      }
      if (rule.stages && !rule.stages.includes(stage)) {
        skippedCount += 1;
        continue;
      }
      if (rule.minRisk && RISK_ORDER[risk.level] < RISK_ORDER[rule.minRisk]) {
        skippedCount += 1;
        continue;
      }
    }

    const output = rule.check(ctx);
    if (!output || !output.triggered) {
      continue;
    }

    let action = output.action ?? rule.defaultAction;
    if (ruleOverride?.mode && ruleOverride.mode !== 'inherit' && ruleOverride.mode !== 'off') {
      if (!isLocked || actionSeverity(ruleOverride.mode) >= actionSeverity(action)) {
        action = ruleOverride.mode;
      }
    }

    // In CI plane, interactive "ask" upgrades to "block" for locked rules, or "nudge" for advisory rules
    if (event.plane === 'ci' && action === 'ask') {
      action = isLocked ? 'block' : 'nudge';
    }

    const affectedFiles = output.affectedFiles ?? [];
    if (!isLocked && ruleOverride?.ignorePaths?.length && affectedFiles.length > 0) {
      const remaining = affectedFiles.filter((f) => !matchesAnyGlob(f, ruleOverride.ignorePaths!));
      if (remaining.length === 0) {
        skippedCount += 1;
        continue;
      }
    }

    const finding: RuleFinding = {
      ruleId: rule.id,
      domain: rule.domain,
      title: rule.title,
      action,
      locked: isLocked,
      summary: output.summary ?? rule.description,
      detail: output.detail,
      suggestion: output.suggestion,
      skillToWake: output.skillToWake,
      affectedFiles,
      locations: output.locations ?? affectedFiles.map((file) => ({ file })),
    };

    // Check Git-tracked team waivers (waiver-governance itself cannot be waived!)
    if (rule.id !== 'collaboration/waiver-governance' && rule.id !== 'ownership/policy-self-protection') {
      const matchedWaiver = findMatchingTeamWaiver(effective.waivers, rule.id, affectedFiles);
      if (matchedWaiver) {
        waivedFindings.push({ finding, waiver: matchedWaiver });
        continue;
      }
    }

    findings.push(finding);
    if (finding.skillToWake) {
      wokenSkills.push({
        skill: finding.skillToWake,
        ruleId: finding.ruleId,
        files: finding.affectedFiles.slice(0, 15),
      });
    }
  }

  let decision: 'allow' | 'nudge' | 'ask' | 'block' = 'allow';
  for (const f of findings) {
    if (f.action === 'block') {
      decision = 'block';
      break;
    }
    if (f.action === 'ask' && decision !== 'ask') {
      decision = 'ask';
    }
    if ((f.action === 'nudge' || f.action === 'wake_skill') && decision === 'allow') {
      decision = 'nudge';
    }
  }

  const elapsedMs = Date.now() - startedAt;
  const blockedCount = findings.filter((f) => f.action === 'block').length;
  const warnedCount = findings.length - blockedCount;

  return {
    decision,
    plane: event.plane,
    stage,
    resolvedTier,
    risk,
    findings,
    waivedFindings,
    wokenSkills,
    skippedCount,
    effective,
    git,
    stack,
    codeowners,
    lockfileStatus,
    pr,
    auditEvent: {
      schemaVersion: 1,
      timestamp: new Date().toISOString(),
      team: policy.team,
      plane: event.plane,
      host: event.host,
      event: event.event,
      repoRoot: git.repoRoot,
      branch: git.branch,
      prNumber: pr?.number,
      stage,
      resolvedTier,
      riskLevel: risk.level,
      riskScore: risk.score,
      decision,
      blockedCount,
      warnedCount,
      waivedCount: waivedFindings.length,
      wokenSkills: [...new Set(wokenSkills.map((s) => s.skill))],
      clampedPersonalOverrides: effective.clampedOverrides.length,
      elapsedMs,
    },
    elapsedMs,
  };
}
