import {
  ALL_DOMAINS,
  type PartialTeamPolicyConfig,
  type PolicyValidationIssue,
  type PolicyValidationResult,
  type RuleDomain,
} from './types.js';
import { getBuiltinPreset } from './presets.js';

const VALID_TIERS = new Set(['off', 'chill', 'standard', 'strict', 'paranoid', 'auto']);
const VALID_RESOLVED_TIERS = new Set(['off', 'chill', 'standard', 'strict', 'paranoid']);
const VALID_STAGES = new Set(['auto', 'prototype', 'implement', 'deliver', 'release']);
const VALID_MODES = new Set(['inherit', 'off', 'nudge', 'ask', 'block']);
const VALID_DOMAINS = new Set<string>(ALL_DOMAINS);

export function validateTeamPolicy(raw: unknown): PolicyValidationResult {
  const errors: PolicyValidationIssue[] = [];
  const warnings: PolicyValidationIssue[] = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push({
      path: '$',
      severity: 'error',
      message: 'Policy file must be a YAML/JSON object.',
    });
    return { valid: false, errors, warnings };
  }

  const cfg = raw as PartialTeamPolicyConfig & Record<string, unknown>;

  if (cfg.version !== undefined && (typeof cfg.version !== 'number' || cfg.version < 1)) {
    errors.push({
      path: 'version',
      severity: 'error',
      message: 'Field "version" must be a positive integer (e.g. 1).',
    });
  }

  if (cfg.team !== undefined && (typeof cfg.team !== 'string' || cfg.team.trim().length === 0)) {
    errors.push({
      path: 'team',
      severity: 'error',
      message: 'Field "team" must be a non-empty string.',
    });
  }

  if (cfg.tier !== undefined && (typeof cfg.tier !== 'string' || !VALID_TIERS.has(cfg.tier))) {
    errors.push({
      path: 'tier',
      severity: 'error',
      message: `Invalid tier "${String(cfg.tier)}". Expected one of: ${[...VALID_TIERS].join(', ')}.`,
    });
  }

  if (cfg.stage !== undefined && (typeof cfg.stage !== 'string' || !VALID_STAGES.has(cfg.stage))) {
    errors.push({
      path: 'stage',
      severity: 'error',
      message: `Invalid stage "${String(cfg.stage)}". Expected one of: ${[...VALID_STAGES].join(', ')}.`,
    });
  }

  if (cfg.extends !== undefined) {
    if (!Array.isArray(cfg.extends)) {
      errors.push({
        path: 'extends',
        severity: 'error',
        message: 'Field "extends" must be an array of preset or rule-pack references.',
      });
    } else {
      for (let i = 0; i < cfg.extends.length; i += 1) {
        const entry = cfg.extends[i];
        if (typeof entry !== 'string' || !entry.trim()) {
          errors.push({
            path: `extends[${i}]`,
            severity: 'error',
            message: 'Each extends entry must be a non-empty string.',
          });
          continue;
        }
        if (entry.startsWith('preset:') && !getBuiltinPreset(entry)) {
          errors.push({
            path: `extends[${i}]`,
            severity: 'error',
            message: `Unknown built-in preset "${entry}".`,
          });
        }
      }
    }
  }

  if (cfg.governance !== undefined) {
    if (typeof cfg.governance !== 'object' || cfg.governance === null || Array.isArray(cfg.governance)) {
      errors.push({
        path: 'governance',
        severity: 'error',
        message: 'Field "governance" must be an object.',
      });
    } else {
      const gov = cfg.governance;
      if (gov.minTier !== undefined && !VALID_RESOLVED_TIERS.has(gov.minTier)) {
        errors.push({
          path: 'governance.minTier',
          severity: 'error',
          message: `Invalid governance.minTier "${String(gov.minTier)}". Must be a concrete tier (off|chill|standard|strict|paranoid).`,
        });
      }
      if (gov.minTier === 'off') {
        warnings.push({
          path: 'governance.minTier',
          severity: 'warning',
          message: 'governance.minTier is set to "off"; teammates can disable non-locked checks locally.',
        });
      }
      if (gov.allowLocalEnvBypass === true) {
        warnings.push({
          path: 'governance.allowLocalEnvBypass',
          severity: 'warning',
          message: 'allowLocalEnvBypass is enabled; local CRITERION_TIER=off can bypass local checks (CI Gate still enforces).',
        });
      }
    }
  }

  if (cfg.lockedDomains !== undefined) {
    if (!Array.isArray(cfg.lockedDomains)) {
      errors.push({
        path: 'lockedDomains',
        severity: 'error',
        message: 'Field "lockedDomains" must be an array of domain names.',
      });
    } else {
      for (const domain of cfg.lockedDomains) {
        if (!VALID_DOMAINS.has(domain)) {
          errors.push({
            path: 'lockedDomains',
            severity: 'error',
            message: `Unknown domain "${String(domain)}" in lockedDomains.`,
          });
        }
      }
    }
  }

  if (cfg.domains !== undefined) {
    if (typeof cfg.domains !== 'object' || cfg.domains === null || Array.isArray(cfg.domains)) {
      errors.push({
        path: 'domains',
        severity: 'error',
        message: 'Field "domains" must be a map of domain -> boolean.',
      });
    } else {
      for (const [domain, enabled] of Object.entries(cfg.domains)) {
        if (!VALID_DOMAINS.has(domain as RuleDomain)) {
          warnings.push({
            path: `domains.${domain}`,
            severity: 'warning',
            message: `Unknown rule domain "${domain}".`,
          });
        }
        if (typeof enabled !== 'boolean') {
          errors.push({
            path: `domains.${domain}`,
            severity: 'error',
            message: `Domain toggle "${domain}" must be a boolean.`,
          });
        }
      }
    }
  }

  if (cfg.rules !== undefined) {
    if (typeof cfg.rules !== 'object' || cfg.rules === null || Array.isArray(cfg.rules)) {
      errors.push({
        path: 'rules',
        severity: 'error',
        message: 'Field "rules" must be a map of ruleId -> RuleOverride.',
      });
    } else {
      for (const [ruleId, override] of Object.entries(cfg.rules)) {
        if (!override || typeof override !== 'object') {
          errors.push({
            path: `rules.${ruleId}`,
            severity: 'error',
            message: 'Rule override must be an object.',
          });
          continue;
        }
        if (override.mode !== undefined && !VALID_MODES.has(override.mode)) {
          errors.push({
            path: `rules.${ruleId}.mode`,
            severity: 'error',
            message: `Invalid rule mode "${String(override.mode)}".`,
          });
        }
      }
    }
  }

  if (cfg.branchNamePattern !== undefined) {
    try {
      new RegExp(cfg.branchNamePattern);
    } catch {
      errors.push({
        path: 'branchNamePattern',
        severity: 'error',
        message: `Invalid regular expression: "${cfg.branchNamePattern}".`,
      });
    }
  }

  if (cfg.pathPolicies !== undefined) {
    if (!Array.isArray(cfg.pathPolicies)) {
      errors.push({
        path: 'pathPolicies',
        severity: 'error',
        message: 'Field "pathPolicies" must be an array.',
      });
    } else {
      cfg.pathPolicies.forEach((pp, idx) => {
        if (!pp || !Array.isArray(pp.match) || pp.match.length === 0) {
          errors.push({
            path: `pathPolicies[${idx}].match`,
            severity: 'error',
            message: 'Each pathPolicy must define a non-empty "match" glob array.',
          });
        }
        if (pp?.tier !== undefined && !VALID_RESOLVED_TIERS.has(pp.tier)) {
          errors.push({
            path: `pathPolicies[${idx}].tier`,
            severity: 'error',
            message: `Invalid tier "${String(pp.tier)}" in pathPolicy.`,
          });
        }
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
