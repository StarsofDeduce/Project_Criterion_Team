import type { RuleDefinition } from '@criterion-team/engine';
import { filterMatchingFiles } from '@criterion-team/policy';

export const OWNERSHIP_RULES: RuleDefinition[] = [
  {
    id: 'ownership/policy-self-protection',
    domain: 'ownership',
    title: 'Governance & Policy Self-Protection',
    description:
      'Prevent AI Agents or unreviewed changes from weakening .criterion/ policies, CI gates, or CODEOWNERS.',
    planes: ['local', 'ci'],
    events: ['pre_tool_use', 'git_pre_commit', 'git_pre_push', 'pr_gate', 'manual_check'],
    minTier: 'chill',
    defaultAction: 'block',
    check(ctx) {
      if (!ctx.effective.policy.governance.protectPolicyFiles) return null;
      const touched = ctx.risk.policyFilesTouched;
      if (touched.length === 0) return null;

      const owners = ctx.effective.policy.governance.policyOwners;
      const ownerHint =
        owners.length > 0
          ? `Required policy owners: ${owners.join(', ')}.`
          : 'Configure governance.policyOwners in .criterion/policy.yaml and ensure lead approval on PR.';

      // In CI plane, if PR has explicit "policy-approved" label, downgrade from block to nudge
      const labels = (ctx.pr?.labels ?? []).map((l) => l.toLowerCase());
      const hasApprovalLabel = labels.includes('policy-approved') || labels.includes('governance-approved');

      return {
        triggered: true,
        action: ctx.event.plane === 'ci' && hasApprovalLabel ? 'nudge' : ctx.event.plane === 'local' ? 'ask' : 'block',
        summary: `Governance/policy files modified (${touched.join(', ')}). Self-modification requires explicit human governance approval.`,
        detail: ownerHint,
        suggestion:
          ctx.event.plane === 'ci'
            ? 'Have a designated policy owner review the diff and apply the "policy-approved" label before merging.'
            : 'Confirm this policy change is intentional and reviewed by the team; AI Agents must not weaken policy files to pass checks.',
        skillToWake: 'criterion-team-policy-review',
        affectedFiles: touched,
        locations: touched.map((file) => ({ file })),
      };
    },
  },
  {
    id: 'ownership/codeowner-alignment',
    domain: 'ownership',
    title: 'CODEOWNERS Boundary Alignment',
    description: 'Flag changes crossing too many CODEOWNERS team boundaries or modifying unowned files.',
    planes: ['local', 'ci'],
    events: ['git_pre_push', 'pr_gate', 'manual_check'],
    minTier: 'standard',
    defaultAction: 'nudge',
    check(ctx) {
      if (!ctx.codeowners.found || ctx.git.changedFiles.length === 0) return null;

      const maxTeams = ctx.effective.policy.prPolicy.maxCrossOwnerTeams;
      const ownerGroups = ctx.codeowners.distinctOwnerGroups;
      const issues: string[] = [];

      if (ownerGroups.length > maxTeams) {
        issues.push(
          `Changes span ${ownerGroups.length} distinct CODEOWNERS groups (limit: ${maxTeams}): ${ownerGroups.join(' | ')}`,
        );
      }

      if (ctx.codeowners.unownedFiles.length > 0 && ctx.resolvedTier === 'paranoid') {
        issues.push(`${ctx.codeowners.unownedFiles.length} changed file(s) have no matching CODEOWNERS entry`);
      }

      if (issues.length === 0) return null;

      return {
        triggered: true,
        action: ownerGroups.length > maxTeams + 1 ? 'ask' : 'nudge',
        summary: issues.join('; '),
        suggestion: 'Consider splitting cross-team changes into smaller PRs or requesting review from each affected owner group.',
        skillToWake: 'criterion-team-pr-review',
        affectedFiles: ctx.git.changedFiles,
      };
    },
  },
  {
    id: 'ownership/protected-path-approval',
    domain: 'ownership',
    title: 'Protected Path Owner Enforcement',
    description: 'Enforce explicit owner and security review checks when sensitive pathPolicies are touched.',
    planes: ['local', 'ci'],
    events: ['git_pre_push', 'pr_gate', 'manual_check'],
    minTier: 'standard',
    defaultAction: 'ask',
    check(ctx) {
      const guarded = ctx.risk.matchedPathPolicies.filter(
        (pp) => (pp.requireOwners && pp.requireOwners.length > 0) || pp.requireSecurityReview,
      );
      if (guarded.length === 0) return null;

      const matchedFiles = [
        ...new Set(
          guarded.flatMap((pp) => filterMatchingFiles(ctx.git.changedFiles, pp.match)),
        ),
      ];
      const requiredOwners = [...new Set(guarded.flatMap((pp) => pp.requireOwners ?? []))];
      const needsSec = guarded.some((pp) => pp.requireSecurityReview);
      const labels = (ctx.pr?.labels ?? []).map((l) => l.toLowerCase());
      const secApproved = labels.includes('security-reviewed') || labels.includes('owner-approved');

      if (ctx.event.plane === 'ci' && secApproved) {
        return null;
      }

      return {
        triggered: true,
        action: needsSec && ctx.event.plane === 'ci' ? 'block' : 'nudge',
        summary: `Protected path policy matched (${guarded.map((g) => g.name ?? g.match[0]).join(', ')}).`,
        detail: [
          requiredOwners.length > 0 ? `Required owners: ${requiredOwners.join(', ')}` : '',
          needsSec ? 'Security review required (add "security-reviewed" label after review).' : '',
        ]
          .filter(Boolean)
          .join(' '),
        suggestion: 'Ensure designated owners review these critical paths before merge.',
        skillToWake: needsSec ? 'criterion-team-security-gate' : 'criterion-team-pr-review',
        affectedFiles: matchedFiles,
        locations: matchedFiles.map((file) => ({ file })),
      };
    },
  },
];
