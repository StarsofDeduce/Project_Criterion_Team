import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getBuiltinPreset, normalizePresetName } from './presets.js';
import type {
  CriterionLockfile,
  LockfileEntry,
  LockfileVerifyResult,
  TeamPolicyConfig,
} from './types.js';

export const ENGINE_VERSION = '0.1.0';

export function getLockfilePath(repoRoot: string): string {
  return path.join(repoRoot, '.criterion', 'lock.json');
}

export function getRulePackCacheDir(): string {
  const home = process.env.CRITERION_HOME?.trim() || path.join(os.homedir(), '.criterion');
  return path.join(home, 'packs');
}

export function sha256Text(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function resolveExtendSource(
  repoRoot: string,
  source: string,
): {
  kind: 'preset' | 'local-file' | 'rule-pack';
  resolvedPath?: string;
  contentHash: string | null;
  exists: boolean;
} {
  if (source.startsWith('preset:')) {
    const key = normalizePresetName(source);
    const preset = getBuiltinPreset(key);
    if (!preset) {
      return { kind: 'preset', contentHash: null, exists: false };
    }
    return {
      kind: 'preset',
      contentHash: sha256Text(canonicalJson(preset)),
      exists: true,
    };
  }

  if (source.startsWith('github:') || source.startsWith('pack:')) {
    const safeKey = source.replace(/[^a-zA-Z0-9._-]/g, '_');
    const cachedFile = path.join(getRulePackCacheDir(), `${safeKey}.yaml`);
    if (fs.existsSync(cachedFile)) {
      const raw = fs.readFileSync(cachedFile, 'utf8');
      return {
        kind: 'rule-pack',
        resolvedPath: cachedFile,
        contentHash: sha256Text(raw),
        exists: true,
      };
    }
    return {
      kind: 'rule-pack',
      resolvedPath: cachedFile,
      contentHash: null,
      exists: false,
    };
  }

  const candidate = path.isAbsolute(source) ? source : path.resolve(repoRoot, source);
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    const raw = fs.readFileSync(candidate, 'utf8');
    return {
      kind: 'local-file',
      resolvedPath: path.relative(repoRoot, candidate).replace(/\\/g, '/'),
      contentHash: sha256Text(raw),
      exists: true,
    };
  }

  return {
    kind: 'local-file',
    resolvedPath: source,
    contentHash: null,
    exists: false,
  };
}

export function collectLocalRuleFiles(repoRoot: string): string[] {
  const rulesDir = path.join(repoRoot, '.criterion', 'rules');
  if (!fs.existsSync(rulesDir)) return [];
  return fs
    .readdirSync(rulesDir)
    .filter((f) => f.endsWith('.yaml') || f.endsWith('.yml') || f.endsWith('.json'))
    .sort()
    .map((f) => `.criterion/rules/${f}`);
}

export function buildLockfile(repoRoot: string, policy: Pick<TeamPolicyConfig, 'extends'>): CriterionLockfile {
  const entries: LockfileEntry[] = [];
  const now = new Date().toISOString();
  const sources = [...policy.extends, ...collectLocalRuleFiles(repoRoot)];
  const seen = new Set<string>();

  for (const source of sources) {
    if (seen.has(source)) continue;
    seen.add(source);
    const resolved = resolveExtendSource(repoRoot, source);
    if (!resolved.exists || !resolved.contentHash) continue;
    entries.push({
      source,
      kind: resolved.kind,
      resolvedPath: resolved.resolvedPath,
      sha256: resolved.contentHash,
      updatedAt: now,
    });
  }

  return {
    version: 1,
    generatedBy: `criterion-team@${ENGINE_VERSION}`,
    entries,
  };
}

export function writeLockfile(
  repoRoot: string,
  policy: Pick<TeamPolicyConfig, 'extends'>,
): { filePath: string; lockfile: CriterionLockfile } {
  const filePath = getLockfilePath(repoRoot);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const lockfile = buildLockfile(repoRoot, policy);
  fs.writeFileSync(filePath, `${JSON.stringify(lockfile, null, 2)}\n`, 'utf8');
  return { filePath, lockfile };
}

export function verifyLockfile(
  repoRoot: string,
  policy: Pick<TeamPolicyConfig, 'extends'>,
): LockfileVerifyResult {
  const filePath = getLockfilePath(repoRoot);
  if (!fs.existsSync(filePath)) {
    return {
      exists: false,
      valid: false,
      mismatches: [
        {
          source: '.criterion/lock.json',
          reason: 'missing_file',
        },
      ],
    };
  }

  let parsed: CriterionLockfile;
  try {
    parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as CriterionLockfile;
  } catch {
    return {
      exists: true,
      valid: false,
      mismatches: [
        {
          source: '.criterion/lock.json',
          reason: 'hash_mismatch',
          expected: 'valid JSON lockfile',
          actual: 'corrupted JSON',
        },
      ],
    };
  }

  const lockedMap = new Map<string, LockfileEntry>();
  for (const entry of parsed.entries ?? []) {
    lockedMap.set(entry.source, entry);
  }

  const expectedSources = new Set([...policy.extends, ...collectLocalRuleFiles(repoRoot)]);
  const mismatches: LockfileVerifyResult['mismatches'] = [];

  for (const source of expectedSources) {
    const locked = lockedMap.get(source);
    if (!locked) {
      mismatches.push({ source, reason: 'missing_entry' });
      continue;
    }
    const resolved = resolveExtendSource(repoRoot, source);
    if (!resolved.exists || !resolved.contentHash) {
      mismatches.push({
        source,
        reason: 'missing_file',
        expected: locked.sha256,
      });
      continue;
    }
    if (resolved.contentHash !== locked.sha256) {
      mismatches.push({
        source,
        reason: 'hash_mismatch',
        expected: locked.sha256,
        actual: resolved.contentHash,
      });
    }
  }

  for (const lockedSource of lockedMap.keys()) {
    if (!expectedSources.has(lockedSource)) {
      mismatches.push({
        source: lockedSource,
        reason: 'stale_entry',
      });
    }
  }

  return {
    exists: true,
    valid: mismatches.length === 0,
    mismatches,
  };
}
