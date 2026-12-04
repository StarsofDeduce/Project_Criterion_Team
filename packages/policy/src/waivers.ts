import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { matchesAnyGlob } from './matcher.js';
import type { TeamWaiver, TeamWaiversFile, WaiverValidationIssue } from './types.js';

const EXPIRING_SOON_MS = 7 * 24 * 60 * 60 * 1000;

export function getTeamWaiversPath(repoRoot: string): string {
  return path.join(repoRoot, '.criterion', 'waivers.yaml');
}

export function loadTeamWaivers(
  repoRoot: string,
  now: Date = new Date(),
): {
  waivers: TeamWaiver[];
  activeWaivers: TeamWaiver[];
  issues: WaiverValidationIssue[];
} {
  const filePath = getTeamWaiversPath(repoRoot);
  if (!fs.existsSync(filePath)) {
    return { waivers: [], activeWaivers: [], issues: [] };
  }

  let parsed: unknown;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) {
      return { waivers: [], activeWaivers: [], issues: [] };
    }
    parsed = YAML.parse(raw);
  } catch (err) {
    return {
      waivers: [],
      activeWaivers: [],
      issues: [
        {
          waiverId: 'waivers.yaml',
          severity: 'error',
          code: 'missing_field',
          message: `Failed to parse .criterion/waivers.yaml: ${err instanceof Error ? err.message : String(err)}`,
        },
      ],
    };
  }

  const file = parsed as TeamWaiversFile;
  const list = Array.isArray(file?.waivers) ? file.waivers : [];
  const issues: WaiverValidationIssue[] = [];
  const activeWaivers: TeamWaiver[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < list.length; i += 1) {
    const item = list[i] as Partial<TeamWaiver> | undefined;
    const id = item?.id?.trim() || `waivers[${i}]`;

    if (seenIds.has(id)) {
      issues.push({
        waiverId: id,
        severity: 'error',
        code: 'duplicate_id',
        message: `Duplicate waiver id "${id}".`,
      });
    }
    seenIds.add(id);

    const missingFields: string[] = [];
    if (!item?.id?.trim()) missingFields.push('id');
    if (!item?.ruleId?.trim()) missingFields.push('ruleId');
    if (!item?.reason?.trim()) missingFields.push('reason');
    if (!item?.issue?.trim()) missingFields.push('issue');
    if (!item?.approvedBy?.trim()) missingFields.push('approvedBy');
    if (!item?.expiresAt?.trim()) missingFields.push('expiresAt');

    if (missingFields.length > 0) {
      issues.push({
        waiverId: id,
        severity: 'error',
        code: 'missing_field',
        message: `Waiver "${id}" is missing required governance fields: ${missingFields.join(', ')}.`,
      });
      continue;
    }

    const expiryMs = Date.parse(item!.expiresAt!);
    if (Number.isNaN(expiryMs)) {
      issues.push({
        waiverId: id,
        severity: 'error',
        code: 'invalid_expiry',
        message: `Waiver "${id}" has invalid ISO-8601 expiresAt "${item!.expiresAt}".`,
      });
      continue;
    }

    const nowMs = now.getTime();
    if (expiryMs <= nowMs) {
      issues.push({
        waiverId: id,
        severity: 'error',
        code: 'expired',
        message: `Waiver "${id}" for rule "${item!.ruleId}" expired at ${item!.expiresAt}. Remove it or renew via PR review.`,
      });
      continue;
    }

    if (expiryMs - nowMs <= EXPIRING_SOON_MS) {
      const daysLeft = Math.max(1, Math.ceil((expiryMs - nowMs) / (24 * 60 * 60 * 1000)));
      issues.push({
        waiverId: id,
        severity: 'warning',
        code: 'expiring_soon',
        message: `Waiver "${id}" for rule "${item!.ruleId}" expires in ${daysLeft} day(s) (${item!.expiresAt}).`,
      });
    }

    activeWaivers.push(item as TeamWaiver);
  }

  return {
    waivers: list,
    activeWaivers,
    issues,
  };
}

export function findMatchingTeamWaiver(
  activeWaivers: TeamWaiver[],
  ruleId: string,
  affectedFiles: string[],
): TeamWaiver | null {
  for (const waiver of activeWaivers) {
    if (waiver.ruleId !== ruleId && waiver.ruleId !== '*') {
      continue;
    }
    if (!waiver.paths || waiver.paths.length === 0) {
      return waiver;
    }
    if (affectedFiles.length === 0) {
      continue;
    }
    // Only waive if EVERY affected file for this finding is covered by waiver.paths
    const allCovered = affectedFiles.every((file) => matchesAnyGlob(file, waiver.paths!));
    if (allCovered) {
      return waiver;
    }
  }
  return null;
}

export function appendTeamWaiverScaffold(
  repoRoot: string,
  waiver: TeamWaiver,
): { filePath: string; waiver: TeamWaiver } {
  const filePath = getTeamWaiversPath(repoRoot);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  let existing: TeamWaiversFile = { version: 1, waivers: [] };
  if (fs.existsSync(filePath)) {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (raw.trim()) {
      const parsed = YAML.parse(raw) as TeamWaiversFile;
      if (parsed && Array.isArray(parsed.waivers)) {
        existing = parsed;
      }
    }
  }

  existing.version = existing.version ?? 1;
  existing.waivers.push(waiver);
  fs.writeFileSync(filePath, YAML.stringify(existing), 'utf8');
  return { filePath, waiver };
}
