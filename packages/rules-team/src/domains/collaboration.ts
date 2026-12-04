import type { RuleDefinition } from '@criterion-team/engine';

export const COLLABORATION_RULES: RuleDefinition[] = [
  {
    id: 'collaboration/pr-contract',
    domain: 'collaboration',
    title: 'Pull Request Contract & Template Compliance',
    description: 'Validate PR title convention, linked issue reference, required sections, and breaking change notes.',
    planes: ['ci', 'local'],
    events: ['pr_gate', 'manual_check'],
    minTier: 'standard',
    defaultAction: 'block',
    check(ctx) {
      if (!ctx.pr) return null;
      const prPolicy = ctx.effective.policy.prPolicy;
      const commitStyle = ctx.effective.policy.commitStyle;
      const violations: string[] = [];

      if (prPolicy.requireTitleConvention && ctx.pr.title.trim()) {
        const typesPattern = commitStyle.allowedTypes.join('|');
        const rx = new RegExp(`^(${typesPattern})(?:\\([a-z0-9._/-]+\\))?!?:\\s+.+`);
        if (!rx.test(ctx.pr.title.trim())) {
          violations.push(`PR title "${ctx.pr.title}" does not follow Conventional PR format (e.g. feat(scope): summary)`);
        }
      }

      const fullText = `${ctx.pr.title}\n${ctx.pr.body}`;
      if (prPolicy.requireIssueRef) {
        const issueRx = new RegExp(prPolicy.issuePattern);
        if (!issueRx.test(fullText)) {
          violations.push(`Missing issue reference matching ${prPolicy.issuePattern}`);
        }
      }

      if (prPolicy.requiredSections.length > 0) {
        const missingSections = prPolicy.requiredSections.filter((section) => {
          const escaped = section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const rx = new RegExp(`(^|\\n)#+\\s*.*${escaped}`, 'i');
          return !rx.test(ctx.pr!.body);
        });
        if (missingSections.length > 0) {
          violations.push(`Missing required PR description section(s): ${missingSections.join(', ')}`);
        }
      }

      const isBreaking =
        /!:\s/.test(ctx.pr.title) ||
        ctx.pr.labels.some((l) => /breaking/i.test(l));
      if (prPolicy.requireBreakingChangeNote && isBreaking) {
        if (!/(BREAKING CHANGE|迁移指南|破坏性变更|Migration)/i.test(ctx.pr.body)) {
          violations.push('PR indicates a breaking change but lacks a BREAKING CHANGE / migration note in body');
        }
      }

      if (violations.length === 0) return null;

      return {
        triggered: true,
        summary: `PR contract failed (${violations.length} issue(s)).`,
        detail: violations.map((v) => `- ${v}`).join('\n'),
        suggestion: 'Update the PR title/description to include linked issue and all required sections.',
        skillToWake: 'criterion-team-pr-review',
      };
    },
  },
  {
    id: 'collaboration/ai-verification-evidence',
    domain: 'collaboration',
    title: 'AI & Developer Verification Evidence Gate',
    description: 'Require concrete verification command / test pass evidence in PR description to prevent unverified AI claims.',
    planes: ['ci', 'local'],
    events: ['pr_gate', 'manual_check'],
    minTier: 'standard',
    defaultAction: 'block',
    check(ctx) {
      if (!ctx.pr || !ctx.effective.policy.prPolicy.requireVerificationEvidence) return null;
      if (ctx.git.changedFiles.length === 0) return null;

      // Docs-only PRs do not need test execution evidence
      const allDocs = ctx.git.changedFiles.every((f) => /\.(md|mdx|txt)$/i.test(f) || f.startsWith('docs/'));
      if (allDocs) return null;

      const body = ctx.pr.body ?? '';
      const patterns = ctx.effective.policy.prPolicy.verificationPatterns;
      const hasEvidence = patterns.some((p) => {
        try {
          return new RegExp(p, 'i').test(body);
        } catch {
          return false;
        }
      });

      if (hasEvidence) return null;

      const suggested = ctx.stack.suggestedVerifyCommands.join(' && ') || 'npm test';
      return {
        triggered: true,
        summary: 'PR description is missing verifiable test/check execution evidence.',
        detail: `No verification command or pass evidence matched in PR body. Detected verify command(s): ${suggested}`,
        suggestion: `Run \`${suggested}\` and record the command and pass summary under the Verification section of the PR.`,
        skillToWake: 'criterion-team-pr-review',
        affectedFiles: ctx.git.changedFiles.slice(0, 10),
      };
    },
  },
  {
    id: 'collaboration/waiver-governance',
    domain: 'collaboration',
    title: 'Team Waiver Governance & Expiry Check',
    description: 'Block expired or malformed team waivers in .criterion/waivers.yaml and warn on soon-to-expire waivers.',
    planes: ['local', 'ci'],
    events: ['session_start', 'git_pre_commit', 'git_pre_push', 'pr_gate', 'manual_check'],
    minTier: 'chill',
    defaultAction: 'block',
    check(ctx) {
      const issues = ctx.effective.waiverIssues;
      if (issues.length === 0) return null;

      const errors = issues.filter((i) => i.severity === 'error');
      const warnings = issues.filter((i) => i.severity === 'warning');

      if (errors.length > 0) {
        return {
          triggered: true,
          action: 'block',
          summary: `${errors.length} invalid or expired team waiver(s) in .criterion/waivers.yaml.`,
          detail: errors.map((e) => `- [${e.waiverId}] ${e.message}`).join('\n'),
          suggestion: 'Remove expired waivers or renew them via PR with approver, issue reference, and future expiresAt.',
          affectedFiles: ['.criterion/waivers.yaml'],
          locations: [{ file: '.criterion/waivers.yaml' }],
        };
      }

      if (warnings.length > 0) {
        return {
          triggered: true,
          action: 'nudge',
          summary: `${warnings.length} team waiver(s) expiring within 7 days.`,
          detail: warnings.map((w) => `- [${w.waiverId}] ${w.message}`).join('\n'),
          suggestion: 'Resolve the underlying tech debt or schedule a waiver renewal before expiry.',
          affectedFiles: ['.criterion/waivers.yaml'],
          locations: [{ file: '.criterion/waivers.yaml' }],
        };
      }

      return null;
    },
  },
  {
    id: 'collaboration/schema-compat-guard',
    domain: 'collaboration',
    title: 'Migration & API Contract Compatibility Guard',
    description: 'Require backward-compatibility and rollback notes when database migrations or API schemas change.',
    planes: ['local', 'ci'],
    events: ['git_pre_push', 'pr_gate', 'manual_check'],
    minTier: 'standard',
    defaultAction: 'ask',
    check(ctx) {
      const criticalSchemaFiles = [
        ...new Set([...ctx.risk.migrationFiles, ...ctx.risk.contractFiles]),
      ];
      if (criticalSchemaFiles.length === 0) return null;

      const prBody = ctx.pr?.body ?? '';
      const hasCompatNote = /(rollback|backward[- ]compat|compatibility|回滚|兼容|双写|expand-and-contract)/i.test(
        prBody,
      );

      if (ctx.pr && hasCompatNote) return null;

      return {
        triggered: true,
        action: ctx.risk.migrationFiles.length > 0 && ctx.event.plane === 'ci' ? 'block' : 'ask',
        summary: `Detected ${criticalSchemaFiles.length} database migration / API contract file(s) without rollback or compatibility notes.`,
        detail: `Changed files: ${criticalSchemaFiles.join(', ')}`,
        suggestion: 'Document backward compatibility and rollback strategy in the PR description, or run the migration audit micro-skill.',
        skillToWake: 'criterion-team-migration-audit',
        affectedFiles: criticalSchemaFiles,
        locations: criticalSchemaFiles.map((file) => ({ file })),
      };
    },
  },
];
