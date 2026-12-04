import fs from 'node:fs';
import path from 'node:path';
import { matchesGlob, normalizeRelPath } from './matcher.js';
import type { CodeownerRule, CodeownersSummary } from './types.js';

const CODEOWNERS_CANDIDATES = [
  '.github/CODEOWNERS',
  'CODEOWNERS',
  'docs/CODEOWNERS',
];

export function parseCodeownersContent(content: string): CodeownerRule[] {
  const rules: CodeownerRule[] = [];
  const lines = content.split(/\r?\n/);

  lines.forEach((rawLine, index) => {
    const stripped = rawLine.trim();
    if (!stripped || stripped.startsWith('#')) return;

    const parts = stripped.split(/\s+/);
    if (parts.length < 2) return;

    const pattern = parts[0]!;
    const owners = parts.slice(1).filter((token) => !token.startsWith('#'));
    if (owners.length === 0) return;

    rules.push({
      pattern,
      owners,
      line: index + 1,
    });
  });

  return rules;
}

function matchCodeownersPattern(filePath: string, rawPattern: string): boolean {
  const normalizedFile = normalizeRelPath(filePath);
  let pattern = rawPattern.trim();
  if (!pattern) return false;

  if (pattern === '*') return true;

  // Leading slash anchors to repo root
  const anchored = pattern.startsWith('/');
  if (anchored) {
    pattern = pattern.slice(1);
  }

  // Trailing slash matches everything inside directory
  if (pattern.endsWith('/')) {
    if (anchored) {
      return normalizedFile.toLowerCase().startsWith(pattern.toLowerCase());
    }
    return (
      normalizedFile.toLowerCase().startsWith(pattern.toLowerCase()) ||
      normalizedFile.toLowerCase().includes(`/${pattern.toLowerCase()}`)
    );
  }

  if (!anchored && !pattern.includes('/')) {
    return matchesGlob(normalizedFile, `**/${pattern}`) || matchesGlob(normalizedFile, pattern);
  }

  return matchesGlob(normalizedFile, pattern) || matchesGlob(normalizedFile, `${pattern}/**`);
}

export function resolveCodeowners(repoRoot: string, changedFiles: string[]): CodeownersSummary {
  let foundPath: string | null = null;
  for (const rel of CODEOWNERS_CANDIDATES) {
    const abs = path.join(repoRoot, rel);
    if (fs.existsSync(abs)) {
      foundPath = abs;
      break;
    }
  }

  if (!foundPath) {
    return {
      found: false,
      filePath: null,
      rules: [],
      fileOwners: {},
      distinctOwnerGroups: [],
      unownedFiles: [...changedFiles],
    };
  }

  const content = fs.readFileSync(foundPath, 'utf8');
  const rules = parseCodeownersContent(content);
  const fileOwners: Record<string, string[]> = {};
  const distinctGroups = new Set<string>();
  const unownedFiles: string[] = [];

  for (const rawFile of changedFiles) {
    const file = normalizeRelPath(rawFile);
    let matchedOwners: string[] = [];
    // GitHub CODEOWNERS uses "last matching pattern wins"
    for (const rule of rules) {
      if (matchCodeownersPattern(file, rule.pattern)) {
        matchedOwners = rule.owners;
      }
    }

    if (matchedOwners.length === 0) {
      unownedFiles.push(file);
    } else {
      fileOwners[file] = matchedOwners;
      distinctGroups.add([...matchedOwners].sort().join(','));
    }
  }

  return {
    found: true,
    filePath: foundPath,
    rules,
    fileOwners,
    distinctOwnerGroups: [...distinctGroups],
    unownedFiles,
  };
}
