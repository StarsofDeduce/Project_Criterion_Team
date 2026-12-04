import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import YAML from 'yaml';
import { collectLocalRuleFiles, resolveExtendSource } from './lockfile.js';
import { DEFAULT_TEAM_POLICY, getBuiltinPreset } from './presets.js';
import {
  MODE_ORDER,
  TIER_ORDER,
  type ClampedOverride,
  type DeclarativeRuleSpec,
  type EffectivePolicyResult,
  type ExecutionPlane,
  type IntensityTier,
  type PartialTeamPolicyConfig,
  type ResolvedTier,
  type RuleDomain,
  type RuleMode,
  type StageSetting,
  type TeamPolicyConfig,
} from './types.js';
import { validateTeamPolicy } from './validator.js';
import { loadTeamWaivers } from './waivers.js';

export function getCriterionHomeDir(): string {
  const custom = process.env.CRITERION_HOME;
  if (custom && custom.trim().length > 0) {
    return path.resolve(custom.trim());
  }
  return path.join(os.homedir(), '.criterion');
}

export function getPersonalGlobalConfigPath(): string {
  return path.join(getCriterionHomeDir(), 'config.yaml');
}

export function getTeamPolicyPath(repoRoot: string): string | null {
  const candidates = [
    path.join(repoRoot, '.criterion', 'policy.yaml'),
    path.join(repoRoot, '.criterion', 'policy.yml'),
    path.join(repoRoot, '.criterion', 'policy.json'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function readStructuredFile<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return null;
    if (filePath.endsWith('.json')) {
      return JSON.parse(raw) as T;
    }
    return YAML.parse(raw) as T;
  } catch {
    return null;
  }
}

export function mergeTeamPolicyLayers(
  base: TeamPolicyConfig,
  ...layers: Array<PartialTeamPolicyConfig | null | undefined>
): TeamPolicyConfig {
  const out: TeamPolicyConfig = {
    ...base,
    extends: [...base.extends],
    governance: {
      ...base.governance,
      policyFiles: [...base.governance.policyFiles],
      policyOwners: [...base.governance.policyOwners],
      requiredVerifyCommands: [...base.governance.requiredVerifyCommands],
    },
    lockedRules: [...base.lockedRules],
    lockedDomains: [...base.lockedDomains],
    protectedBranches: [...base.protectedBranches],
    sensitivePathPatterns: [...base.sensitivePathPatterns],
    contractPathPatterns: [...base.contractPathPatterns],
    migrationPathPatterns: [...base.migrationPathPatterns],
    commitStyle: {
      ...base.commitStyle,
      allowedTypes: [...base.commitStyle.allowedTypes],
    },
    prPolicy: {
      ...base.prPolicy,
      requiredSections: [...base.prPolicy.requiredSections],
      verificationPatterns: [...base.prPolicy.verificationPatterns],
    },
    dependencyPolicy: {
      ...base.dependencyPolicy,
      blockedPackages: [...base.dependencyPolicy.blockedPackages],
    },
    pathPolicies: [...base.pathPolicies],
    domains: { ...base.domains },
    rules: { ...base.rules },
  };

  for (const layer of layers) {
    if (!layer) continue;
    if (layer.version !== undefined) out.version = layer.version;
    if (layer.team !== undefined) out.team = layer.team;
    if (layer.preset !== undefined) out.preset = layer.preset;
    if (layer.extends !== undefined) out.extends = [...layer.extends];
    if (layer.tier !== undefined) out.tier = layer.tier;
    if (layer.stage !== undefined) out.stage = layer.stage;

    if (layer.governance) {
      out.governance = {
        ...out.governance,
        ...layer.governance,
        policyFiles: layer.governance.policyFiles
          ? [...layer.governance.policyFiles]
          : out.governance.policyFiles,
        policyOwners: layer.governance.policyOwners
          ? [...layer.governance.policyOwners]
          : out.governance.policyOwners,
        requiredVerifyCommands: layer.governance.requiredVerifyCommands
          ? [...layer.governance.requiredVerifyCommands]
          : out.governance.requiredVerifyCommands,
      };
    }

    if (layer.lockedRules !== undefined) {
      out.lockedRules = [...new Set([...out.lockedRules, ...layer.lockedRules])];
    }
    if (layer.lockedDomains !== undefined) {
      out.lockedDomains = [...new Set([...out.lockedDomains, ...layer.lockedDomains])];
    }
    if (layer.protectedBranches !== undefined) out.protectedBranches = [...layer.protectedBranches];
    if (layer.branchNamePattern !== undefined) out.branchNamePattern = layer.branchNamePattern;
    if (layer.sensitivePathPatterns !== undefined) {
      out.sensitivePathPatterns = [...layer.sensitivePathPatterns];
    }
    if (layer.contractPathPatterns !== undefined) {
      out.contractPathPatterns = [...layer.contractPathPatterns];
    }
    if (layer.migrationPathPatterns !== undefined) {
      out.migrationPathPatterns = [...layer.migrationPathPatterns];
    }
    if (layer.scopeDriftFileThreshold !== undefined) {
      out.scopeDriftFileThreshold = layer.scopeDriftFileThreshold;
    }
    if (layer.scopeDriftModuleThreshold !== undefined) {
      out.scopeDriftModuleThreshold = layer.scopeDriftModuleThreshold;
    }
    if (layer.largeDiffLineThreshold !== undefined) {
      out.largeDiffLineThreshold = layer.largeDiffLineThreshold;
    }
    if (layer.maxHookDepth !== undefined) out.maxHookDepth = layer.maxHookDepth;
    if (layer.loopRepeatThreshold !== undefined) out.loopRepeatThreshold = layer.loopRepeatThreshold;
    if (layer.loopWindowSeconds !== undefined) out.loopWindowSeconds = layer.loopWindowSeconds;
    if (layer.deduplicateInSession !== undefined) {
      out.deduplicateInSession = layer.deduplicateInSession;
    }
    if (layer.maxNudgesPerEvent !== undefined) out.maxNudgesPerEvent = layer.maxNudgesPerEvent;

    if (layer.commitStyle) {
      out.commitStyle = {
        ...out.commitStyle,
        ...layer.commitStyle,
        allowedTypes: layer.commitStyle.allowedTypes
          ? [...layer.commitStyle.allowedTypes]
          : out.commitStyle.allowedTypes,
      };
    }
    if (layer.prPolicy) {
      out.prPolicy = {
        ...out.prPolicy,
        ...layer.prPolicy,
        requiredSections: layer.prPolicy.requiredSections
          ? [...layer.prPolicy.requiredSections]
          : out.prPolicy.requiredSections,
        verificationPatterns: layer.prPolicy.verificationPatterns
          ? [...layer.prPolicy.verificationPatterns]
          : out.prPolicy.verificationPatterns,
      };
    }
    if (layer.dependencyPolicy) {
      out.dependencyPolicy = {
        ...out.dependencyPolicy,
        ...layer.dependencyPolicy,
        blockedPackages: layer.dependencyPolicy.blockedPackages
          ? [...layer.dependencyPolicy.blockedPackages]
          : out.dependencyPolicy.blockedPackages,
      };
    }
    if (layer.pathPolicies !== undefined) {
      out.pathPolicies = [...out.pathPolicies, ...layer.pathPolicies];
    }
    if (layer.domains) {
      for (const [k, v] of Object.entries(layer.domains)) {
        if (typeof v === 'boolean') {
          out.domains[k as RuleDomain] = v;
        }
      }
    }
    if (layer.rules) {
      for (const [ruleId, override] of Object.entries(layer.rules)) {
        out.rules[ruleId] = {
          ...(out.rules[ruleId] ?? {}),
          ...override,
        };
      }
    }
  }

  return out;
}

function resolveExtendsLayers(
  repoRoot: string,
  extendsList: string[],
  visited = new Set<string>(),
): { layers: PartialTeamPolicyConfig[]; resolvedNames: string[] } {
  const layers: PartialTeamPolicyConfig[] = [];
  const resolvedNames: string[] = [];

  for (const source of extendsList) {
    if (visited.has(source)) continue;
    visited.add(source);

    if (source.startsWith('preset:')) {
      const preset = getBuiltinPreset(source);
      if (preset) {
        layers.push(preset);
        resolvedNames.push(source);
      }
      continue;
    }

    const resolved = resolveExtendSource(repoRoot, source);
    if (!resolved.exists || !resolved.resolvedPath) continue;
    const absPath = path.isAbsolute(resolved.resolvedPath)
      ? resolved.resolvedPath
      : path.resolve(repoRoot, resolved.resolvedPath);
    const parsed = readStructuredFile<PartialTeamPolicyConfig>(absPath);
    if (!parsed) continue;

    if (Array.isArray(parsed.extends) && parsed.extends.length > 0) {
      const nested = resolveExtendsLayers(repoRoot, parsed.extends, visited);
      layers.push(...nested.layers);
      resolvedNames.push(...nested.resolvedNames);
    }
    layers.push(parsed);
    resolvedNames.push(source);
  }

  return { layers, resolvedNames };
}

export function loadDeclarativeRules(repoRoot: string): DeclarativeRuleSpec[] {
  const relFiles = collectLocalRuleFiles(repoRoot);
  const rules: DeclarativeRuleSpec[] = [];

  for (const rel of relFiles) {
    const abs = path.join(repoRoot, rel);
    const parsed = readStructuredFile<{ rules?: DeclarativeRuleSpec[] } | DeclarativeRuleSpec[]>(abs);
    if (!parsed) continue;
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.rules) ? parsed.rules : [];
    for (const item of list) {
      if (item && typeof item.id === 'string' && item.id.trim().length > 0) {
        rules.push(item);
      }
    }
  }

  return rules;
}

function compareModeSeverity(a: RuleMode | undefined, b: RuleMode | undefined): number {
  const rank = (m: RuleMode | undefined): number => {
    if (!m || m === 'inherit') return 2;
    return MODE_ORDER[m];
  };
  return rank(a) - rank(b);
}

/**
 * Applies a personal overlay (compatible with personal Project_Criterion ~/.criterion/config.yaml)
 * while strictly enforcing Team Floor & Locked Rules (monotonic tightening only).
 */
export function applyPersonalOverlayWithFloor(
  teamPolicy: TeamPolicyConfig,
  personalLayer: PartialTeamPolicyConfig | null,
  plane: ExecutionPlane,
  envOverrides?: { tier?: string; stage?: string },
): {
  effective: TeamPolicyConfig;
  lockedRuleIds: Set<string>;
  clampedOverrides: ClampedOverride[];
} {
  const clampedOverrides: ClampedOverride[] = [];
  const effective = mergeTeamPolicyLayers(teamPolicy);

  // Collect all locked rule IDs from lockedRules, rules[id].locked, and lockedDomains
  const lockedRuleIds = new Set<string>(teamPolicy.lockedRules);
  for (const [ruleId, ov] of Object.entries(teamPolicy.rules)) {
    if (ov.locked) lockedRuleIds.add(ruleId);
  }
  const lockedDomainSet = new Set<RuleDomain>(teamPolicy.lockedDomains);

  // In CI plane, personal overlays & local env bypasses are ALWAYS ignored for deterministic governance
  if (plane === 'ci') {
    if (effective.tier !== 'auto') {
      const floor = effective.governance.minTier;
      if (TIER_ORDER[effective.tier] < TIER_ORDER[floor]) {
        effective.tier = floor;
      }
    }
    return { effective, lockedRuleIds, clampedOverrides };
  }

  const floorTier = teamPolicy.governance.minTier;

  // 1. Personal tier overlay (can tighten, never weaken below governance.minTier)
  if (personalLayer?.tier && personalLayer.tier !== 'auto') {
    const requested = personalLayer.tier as ResolvedTier;
    if (TIER_ORDER[requested] < TIER_ORDER[floorTier]) {
      clampedOverrides.push({
        target: 'tier',
        requested,
        enforced: floorTier,
        reason: `Team governance.minTier floor is "${floorTier}"; personal config cannot lower tier.`,
      });
      effective.tier = floorTier;
    } else if (
      effective.tier === 'auto' ||
      TIER_ORDER[requested] > TIER_ORDER[effective.tier]
    ) {
      effective.tier = requested;
    }
  }

  // 2. Personal stage overlay (allowed locally)
  if (personalLayer?.stage) {
    effective.stage = personalLayer.stage;
  }

  // 3. Personal domain toggles (lockedDomains cannot be disabled)
  if (personalLayer?.domains) {
    for (const [domainKey, enabled] of Object.entries(personalLayer.domains)) {
      const domain = domainKey as RuleDomain;
      if (enabled === false && (lockedDomainSet.has(domain) || teamPolicy.domains[domain] === true && lockedDomainSet.has(domain))) {
        clampedOverrides.push({
          target: `domains.${domain}`,
          requested: 'false',
          enforced: 'true',
          reason: `Domain "${domain}" is locked by team policy.`,
        });
        effective.domains[domain] = true;
      } else if (typeof enabled === 'boolean') {
        // Only allow enabling or disabling unlocked domains
        if (enabled === true) {
          effective.domains[domain] = true;
        } else if (!lockedDomainSet.has(domain)) {
          effective.domains[domain] = false;
        }
      }
    }
  }

  // 4. Personal rule overrides (locked rules or rules in locked domains cannot be weakened)
  if (personalLayer?.rules) {
    for (const [ruleId, personalOverride] of Object.entries(personalLayer.rules)) {
      const domain = ruleId.split('/')[0] as RuleDomain;
      const isLocked = lockedRuleIds.has(ruleId) || lockedDomainSet.has(domain);
      const teamRule = teamPolicy.rules[ruleId];

      if (isLocked) {
        if (personalOverride.enabled === false) {
          clampedOverrides.push({
            target: `rules.${ruleId}.enabled`,
            requested: 'false',
            enforced: 'true',
            reason: `Rule "${ruleId}" is locked by team policy and cannot be disabled locally.`,
          });
        }
        if (
          personalOverride.mode &&
          personalOverride.mode !== 'inherit' &&
          compareModeSeverity(personalOverride.mode, teamRule?.mode ?? 'block') < 0
        ) {
          const enforcedMode = teamRule?.mode && teamRule.mode !== 'inherit' ? teamRule.mode : 'block';
          clampedOverrides.push({
            target: `rules.${ruleId}.mode`,
            requested: personalOverride.mode,
            enforced: enforcedMode,
            reason: `Rule "${ruleId}" is locked by team policy and cannot be downgraded from "${enforcedMode}" to "${personalOverride.mode}".`,
          });
        } else if (personalOverride.mode && compareModeSeverity(personalOverride.mode, teamRule?.mode) > 0) {
          effective.rules[ruleId] = {
            ...(effective.rules[ruleId] ?? {}),
            mode: personalOverride.mode,
          };
        }
      } else {
        effective.rules[ruleId] = {
          ...(effective.rules[ruleId] ?? {}),
          ...personalOverride,
        };
      }
    }
  }

  // 5. Personal pathPolicies append (additive tightening)
  if (personalLayer?.pathPolicies && personalLayer.pathPolicies.length > 0) {
    effective.pathPolicies = [...effective.pathPolicies, ...personalLayer.pathPolicies];
  }

  // 6. Environment variables (CRITERION_TIER / CRITERION_STAGE)
  const envTier = envOverrides?.tier as IntensityTier | undefined;
  if (envTier && ['off', 'chill', 'standard', 'strict', 'paranoid', 'auto'].includes(envTier)) {
    if (envTier === 'off' && !teamPolicy.governance.allowLocalEnvBypass) {
      clampedOverrides.push({
        target: 'env:CRITERION_TIER',
        requested: 'off',
        enforced: floorTier,
        reason: 'Team governance.allowLocalEnvBypass is false; CRITERION_TIER=off cannot bypass team policy.',
      });
      effective.tier = floorTier;
    } else if (envTier !== 'auto' && TIER_ORDER[envTier] < TIER_ORDER[floorTier] && !teamPolicy.governance.allowLocalEnvBypass) {
      clampedOverrides.push({
        target: 'env:CRITERION_TIER',
        requested: envTier,
        enforced: floorTier,
        reason: `CRITERION_TIER="${envTier}" is below team governance.minTier="${floorTier}".`,
      });
      effective.tier = floorTier;
    } else {
      effective.tier = envTier;
    }
  }

  const envStage = envOverrides?.stage as StageSetting | undefined;
  if (envStage && ['auto', 'prototype', 'implement', 'deliver', 'release'].includes(envStage)) {
    effective.stage = envStage;
  }

  return { effective, lockedRuleIds, clampedOverrides };
}

export interface LoadEffectivePolicyOptions {
  plane?: ExecutionPlane;
  ignorePersonal?: boolean;
  now?: Date;
  envOverrides?: { tier?: string; stage?: string };
}

export function loadEffectivePolicy(
  repoRoot: string,
  options: LoadEffectivePolicyOptions = {},
): EffectivePolicyResult {
  const plane: ExecutionPlane = options.plane ?? (process.env.CI === 'true' ? 'ci' : 'local');
  const teamPolicyPath = getTeamPolicyPath(repoRoot);
  const rawTeamPolicy = teamPolicyPath
    ? readStructuredFile<PartialTeamPolicyConfig>(teamPolicyPath)
    : null;

  const validation = teamPolicyPath
    ? validateTeamPolicy(rawTeamPolicy)
    : { valid: true, errors: [], warnings: [] };

  const extendsList = Array.isArray(rawTeamPolicy?.extends) ? rawTeamPolicy!.extends : [];
  const { layers: extendLayers, resolvedNames } = resolveExtendsLayers(repoRoot, extendsList);

  const mergedTeam = mergeTeamPolicyLayers(
    DEFAULT_TEAM_POLICY,
    ...extendLayers,
    rawTeamPolicy,
  );

  // Also read personal overlay (~/.criterion/config.yaml + repo-local .criterion.local.yaml)
  const personalPath = getPersonalGlobalConfigPath();
  const personalGlobal =
    plane === 'local' && !options.ignorePersonal
      ? readStructuredFile<PartialTeamPolicyConfig>(personalPath)
      : null;
  const localIgnored =
    plane === 'local' && !options.ignorePersonal
      ? readStructuredFile<PartialTeamPolicyConfig>(path.join(repoRoot, '.criterion.local.yaml'))
      : null;

  let combinedPersonal: PartialTeamPolicyConfig | null = null;
  if (personalGlobal || localIgnored) {
    combinedPersonal = {
      ...(personalGlobal ?? {}),
      ...(localIgnored ?? {}),
      domains: {
        ...(personalGlobal?.domains ?? {}),
        ...(localIgnored?.domains ?? {}),
      },
      rules: {
        ...(personalGlobal?.rules ?? {}),
        ...(localIgnored?.rules ?? {}),
      },
    };
  }

  const envOverrides = options.envOverrides ?? {
    tier: process.env.CRITERION_TIER,
    stage: process.env.CRITERION_STAGE,
  };

  const { effective, lockedRuleIds, clampedOverrides } = applyPersonalOverlayWithFloor(
    mergedTeam,
    combinedPersonal,
    plane,
    envOverrides,
  );

  const { activeWaivers, issues: waiverIssues } = loadTeamWaivers(repoRoot, options.now);
  const declarativeRules = loadDeclarativeRules(repoRoot);

  return {
    policy: effective,
    teamPolicyPath,
    hasTeamPolicy: teamPolicyPath !== null,
    personalConfigPath: personalGlobal ? personalPath : null,
    hasPersonalOverlay: combinedPersonal !== null,
    resolvedExtends: resolvedNames,
    lockedRuleIds,
    clampedOverrides,
    validation,
    waivers: activeWaivers,
    waiverIssues,
    declarativeRules,
  };
}
