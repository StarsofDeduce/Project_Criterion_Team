import type { RuleDefinition } from '@criterion-team/engine';

export const CI_PARITY_RULES: RuleDefinition[] = [
  {
    id: 'ci-parity/policy-schema-valid',
    domain: 'ci-parity',
    title: 'Team Policy Schema Validation',
    description: 'Validate .criterion/policy.yaml syntax and schema so invalid rules never fail silently.',
    planes: ['local', 'ci'],
    events: ['session_start', 'git_pre_commit', 'git_pre_push', 'pr_gate', 'manual_check'],
    minTier: 'chill',
    defaultAction: 'block',
    check(ctx) {
      if (!ctx.effective.hasTeamPolicy) return null;
      const { validation } = ctx.effective;
      if (validation.valid) return null;

      return {
        triggered: true,
        action: 'block',
        summary: `.criterion/policy.yaml has ${validation.errors.length} schema error(s).`,
        detail: validation.errors.map((e) => `- ${e.path}: ${e.message}`).join('\n'),
        suggestion: 'Fix the schema errors in .criterion/policy.yaml and verify with `criterion-team doctor`.',
        affectedFiles: ['.criterion/policy.yaml'],
        locations: [{ file: '.criterion/policy.yaml' }],
      };
    },
  },
  {
    id: 'ci-parity/verify-command-drift',
    domain: 'ci-parity',
    title: 'Verification Command Parity Check',
    description: 'Ensure team-mandated verify scripts exist in package.json so local and CI checks stay aligned.',
    planes: ['local', 'ci'],
    events: ['pr_gate', 'manual_check'],
    minTier: 'standard',
    defaultAction: 'nudge',
    check(ctx) {
      const required = ctx.effective.policy.governance.requiredVerifyCommands;
      if (required.length === 0) return null;
      if (!ctx.stack.languages.includes('javascript') && !ctx.stack.languages.includes('typescript')) {
        return null;
      }

      const missing: string[] = [];
      for (const cmd of required) {
        const match = /^(?:npm\s+run|pnpm|yarn|bun\s+run)\s+([a-zA-Z0-9:_-]+)$/.exec(cmd.trim());
        if (match) {
          const scriptName = match[1]!;
          if (!ctx.stack.packageScripts[scriptName]) {
            missing.push(`${cmd} (script "${scriptName}" missing in package.json)`);
          }
        }
      }

      if (missing.length === 0) return null;

      return {
        triggered: true,
        summary: `Local/CI verification command drift detected: ${missing.join('; ')}.`,
        suggestion: 'Define the missing script(s) in package.json or update governance.requiredVerifyCommands in .criterion/policy.yaml.',
        affectedFiles: ['package.json', '.criterion/policy.yaml'],
        locations: [{ file: 'package.json' }],
      };
    },
  },
];
