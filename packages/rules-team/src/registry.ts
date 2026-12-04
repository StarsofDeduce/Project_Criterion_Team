import type { RuleDefinition } from '@criterion-team/engine';
import { BASELINE_RULES } from './domains/baseline.js';
import { CI_PARITY_RULES } from './domains/ci-parity.js';
import { COLLABORATION_RULES } from './domains/collaboration.js';
import { OWNERSHIP_RULES } from './domains/ownership.js';
import { SUPPLY_CHAIN_RULES } from './domains/supply-chain.js';

export const BUILTIN_TEAM_RULES: RuleDefinition[] = [
  ...BASELINE_RULES,
  ...OWNERSHIP_RULES,
  ...COLLABORATION_RULES,
  ...SUPPLY_CHAIN_RULES,
  ...CI_PARITY_RULES,
];

export function getTeamRuleById(id: string): RuleDefinition | undefined {
  return BUILTIN_TEAM_RULES.find((r) => r.id === id);
}
