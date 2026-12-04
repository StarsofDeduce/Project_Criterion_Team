import type { FindingLocation, RuleDefinition } from '@criterion-team/engine';

const MANIFEST_TO_LOCKFILE: Array<{ manifest: RegExp; lockfiles: RegExp[]; label: string }> = [
  {
    manifest: /(^|\/)package\.json$/,
    lockfiles: [/(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/],
    label: 'JS/TS package.json',
  },
  {
    manifest: /(^|\/)pyproject\.toml$/,
    lockfiles: [/(^|\/)(poetry\.lock|uv\.lock|pdm\.lock)$/],
    label: 'Python pyproject.toml',
  },
  {
    manifest: /(^|\/)Cargo\.toml$/,
    lockfiles: [/(^|\/)Cargo\.lock$/],
    label: 'Rust Cargo.toml',
  },
  {
    manifest: /(^|\/)go\.mod$/,
    lockfiles: [/(^|\/)go\.sum$/],
    label: 'Go go.mod',
  },
];

export const SUPPLY_CHAIN_RULES: RuleDefinition[] = [
  {
    id: 'supply-chain/dependency-policy',
    domain: 'supply-chain',
    title: 'Dependency & Supply-Chain Policy',
    description: 'Check blocked packages, lockfile synchronization, and risky install scripts.',
    planes: ['local', 'ci'],
    events: ['git_pre_commit', 'git_pre_push', 'pr_gate', 'manual_check'],
    minTier: 'standard',
    defaultAction: 'block',
    check(ctx) {
      const depPolicy = ctx.effective.policy.dependencyPolicy;
      const changed = ctx.git.changedFiles;
      const problems: string[] = [];
      const locations: FindingLocation[] = [];
      let hardBlock = false;

      // 1. Blocked packages scan in dependency manifest diffs
      if (depPolicy.blockedPackages.length > 0) {
        for (const added of ctx.git.addedLines) {
          if (!/(package\.json|requirements.*\.txt|pyproject\.toml|go\.mod|Cargo\.toml)$/i.test(added.file)) {
            continue;
          }
          for (const pkg of depPolicy.blockedPackages) {
            const pkgName = pkg.split('@')[0] || pkg;
            if (added.content.includes(pkgName)) {
              hardBlock = true;
              problems.push(`Blocked package "${pkg}" referenced in ${added.file}:${added.line}`);
              locations.push({ file: added.file, line: added.line });
            }
          }
        }
      }

      // 2. Risky npm lifecycle scripts (preinstall/postinstall)
      if (depPolicy.warnInstallScripts) {
        for (const added of ctx.git.addedLines) {
          if (!/(^|\/)package\.json$/.test(added.file)) continue;
          if (/"(preinstall|postinstall|install)"\s*:/.test(added.content)) {
            problems.push(`Lifecycle install script added in ${added.file}:${added.line} — verify supply-chain safety`);
            locations.push({ file: added.file, line: added.line });
          }
        }
      }

      // 3. Lockfile sync when dependency sections changed
      if (depPolicy.requireLockfileSync) {
        for (const pair of MANIFEST_TO_LOCKFILE) {
          const touchedManifests = changed.filter((f) => pair.manifest.test(f));
          if (touchedManifests.length === 0) continue;

          // Check whether dependencies actually changed in diff (not just version/scripts)
          const manifestDiffLines = ctx.git.addedLines.filter((l) => pair.manifest.test(l.file));
          const touchesDeps =
            pair.label !== 'JS/TS package.json' ||
            manifestDiffLines.some((l) => /"[^"]+"\s*:\s*"[\^~>=<\d]/.test(l.content));
          if (!touchesDeps) continue;

          const hasLockfileChange = changed.some((f) => pair.lockfiles.some((rx) => rx.test(f)));
          if (!hasLockfileChange) {
            problems.push(`${pair.label} dependency changed without updating the corresponding lockfile`);
            touchedManifests.forEach((f) => locations.push({ file: f }));
          }
        }
      }

      if (problems.length === 0) return null;

      return {
        triggered: true,
        action: hardBlock ? 'block' : 'ask',
        summary: `Supply-chain policy triggered (${problems.length} finding(s)).`,
        detail: problems.map((p) => `- ${p}`).join('\n'),
        suggestion: 'Remove blocked packages, audit lifecycle scripts, and commit the regenerated lockfile.',
        affectedFiles: [...new Set(locations.map((l) => l.file))],
        locations,
      };
    },
  },
  {
    id: 'supply-chain/rule-pack-integrity',
    domain: 'supply-chain',
    title: 'Rule Pack & Lockfile Integrity Check',
    description: 'Ensure .criterion/lock.json matches all extended presets, rule packs, and local custom rules.',
    planes: ['local', 'ci'],
    events: ['session_start', 'git_pre_push', 'pr_gate', 'manual_check'],
    minTier: 'chill',
    defaultAction: 'block',
    check(ctx) {
      if (!ctx.effective.hasTeamPolicy) return null;
      if (!ctx.effective.policy.governance.requireLockfileIntegrity) return null;

      const hasSources =
        ctx.effective.policy.extends.length > 0 || ctx.effective.declarativeRules.length > 0;
      if (!hasSources) return null;

      if (ctx.lockfileStatus.valid) return null;

      return {
        triggered: true,
        action: ctx.event.plane === 'ci' ? 'block' : 'nudge',
        summary: `Team policy lockfile integrity failed (${ctx.lockfileStatus.mismatches.length} mismatch(es)).`,
        detail: ctx.lockfileStatus.mismatches
          .map((m) => `- ${m.source}: ${m.reason}`)
          .join('\n'),
        suggestion: 'Run `criterion-team sync` and commit the updated .criterion/lock.json for PR review.',
        affectedFiles: ['.criterion/lock.json'],
        locations: [{ file: '.criterion/lock.json' }],
      };
    },
  },
];
