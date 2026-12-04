import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { matchesAnyGlob, normalizeRelPath } from '@criterion-team/policy';
import type { DiffAddedLine, GitDiffSnapshot } from './types.js';

function runGit(cwd: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 10 * 1024 * 1024,
    }).trimEnd();
  } catch {
    return null;
  }
}

export function parseUnifiedDiffAddedLines(diffText: string): {
  addedLines: DiffAddedLine[];
  addedCount: number;
  deletedCount: number;
} {
  const addedLines: DiffAddedLine[] = [];
  let addedCount = 0;
  let deletedCount = 0;
  let currentFile = '';
  let currentLine = 0;

  for (const line of diffText.split(/\r?\n/)) {
    if (line.startsWith('+++ b/')) {
      currentFile = normalizeRelPath(line.slice(6));
      continue;
    }
    if (line.startsWith('+++ /dev/null')) {
      currentFile = '';
      continue;
    }
    if (line.startsWith('@@ ')) {
      const match = /\+(\d+)(?:,(\d+))?/.exec(line);
      if (match) {
        currentLine = Number.parseInt(match[1]!, 10);
      }
      continue;
    }
    if (line.startsWith('+') && !line.startsWith('+++')) {
      addedCount += 1;
      if (currentFile) {
        addedLines.push({
          file: currentFile,
          line: currentLine,
          content: line.slice(1),
        });
      }
      currentLine += 1;
      continue;
    }
    if (line.startsWith('-') && !line.startsWith('---')) {
      deletedCount += 1;
      continue;
    }
    if (!line.startsWith('\\') && currentLine > 0 && !line.startsWith('diff ') && !line.startsWith('index ')) {
      currentLine += 1;
    }
  }

  return { addedLines, addedCount, deletedCount };
}

export function resolveGitRepoRoot(cwd: string): string {
  const root = runGit(cwd, ['rev-parse', '--show-toplevel']);
  return root ? path.resolve(root.trim()) : path.resolve(cwd);
}

export function collectGitSnapshot(
  cwd: string,
  protectedBranches: string[],
  options: {
    plane: 'local' | 'ci';
    baseRef?: string;
    headRef?: string;
    stagedOnly?: boolean;
  },
): GitDiffSnapshot {
  const repoRootRaw = runGit(cwd, ['rev-parse', '--show-toplevel']);
  if (!repoRootRaw) {
    return {
      isRepo: false,
      repoRoot: path.resolve(cwd),
      branch: '',
      upstream: null,
      hasRemote: false,
      ahead: 0,
      behind: 0,
      isProtectedBranch: false,
      changedFiles: [],
      stagedFiles: [],
      untrackedFiles: [],
      addedLinesCount: 0,
      deletedLinesCount: 0,
      addedLines: [],
      diffText: '',
    };
  }

  const repoRoot = path.resolve(repoRootRaw.trim());
  const branch =
    (runGit(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD']) ?? '').trim() ||
    (process.env.GITHUB_HEAD_REF ?? '').trim() ||
    'HEAD';

  const remotes = (runGit(repoRoot, ['remote']) ?? '').trim();
  const hasRemote = remotes.length > 0;
  const upstream = (runGit(repoRoot, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']) ?? '').trim() || null;

  let ahead = 0;
  let behind = 0;
  if (upstream) {
    const counts = (runGit(repoRoot, ['rev-list', '--left-right', '--count', `${upstream}...HEAD`]) ?? '').trim();
    const parts = counts.split(/\s+/);
    if (parts.length === 2) {
      behind = Number.parseInt(parts[0]!, 10) || 0;
      ahead = Number.parseInt(parts[1]!, 10) || 0;
    }
  }

  const isProtectedBranch = matchesAnyGlob(branch, protectedBranches);

  // CI / explicit range diff mode (baseRef...headRef)
  if (options.plane === 'ci' || (options.baseRef && options.headRef)) {
    const baseRef = options.baseRef || process.env.GITHUB_BASE_REF || 'origin/main';
    const headRef = options.headRef || 'HEAD';

    // Try merge-base triple-dot first, then fallback to two-dot, then HEAD~1..HEAD
    const rangeCandidates = [
      `${baseRef}...${headRef}`,
      `origin/${baseRef}...${headRef}`,
      `${baseRef}..${headRef}`,
      'HEAD~1..HEAD',
    ];

    let changedFiles: string[] = [];
    let diffText = '';
    for (const range of rangeCandidates) {
      const names = runGit(repoRoot, ['diff', '--name-only', '--diff-filter=ACMRT', range]);
      if (names !== null) {
        changedFiles = names
          .split(/\r?\n/)
          .map((f) => normalizeRelPath(f.trim()))
          .filter(Boolean);
        diffText = runGit(repoRoot, ['diff', '-U0', '--no-color', range]) ?? '';
        break;
      }
    }

    const parsed = parseUnifiedDiffAddedLines(diffText);
    return {
      isRepo: true,
      repoRoot,
      branch,
      baseRef,
      headRef,
      upstream,
      hasRemote,
      ahead,
      behind,
      isProtectedBranch,
      changedFiles,
      stagedFiles: [],
      untrackedFiles: [],
      addedLinesCount: parsed.addedCount,
      deletedLinesCount: parsed.deletedCount,
      addedLines: parsed.addedLines,
      diffText,
    };
  }

  // Local worktree mode
  const stagedRaw = runGit(repoRoot, ['diff', '--cached', '--name-only', '--diff-filter=ACMRT']) ?? '';
  const unstagedRaw = runGit(repoRoot, ['diff', '--name-only', '--diff-filter=ACMRT']) ?? '';
  const untrackedRaw = runGit(repoRoot, ['ls-files', '--others', '--exclude-standard']) ?? '';

  const stagedFiles = stagedRaw.split(/\r?\n/).map((s) => normalizeRelPath(s.trim())).filter(Boolean);
  const unstagedFiles = unstagedRaw.split(/\r?\n/).map((s) => normalizeRelPath(s.trim())).filter(Boolean);
  const untrackedFiles = untrackedRaw.split(/\r?\n/).map((s) => normalizeRelPath(s.trim())).filter(Boolean);

  const changedSet = options.stagedOnly
    ? new Set(stagedFiles)
    : new Set([...stagedFiles, ...unstagedFiles, ...untrackedFiles]);

  const stagedDiff = runGit(repoRoot, ['diff', '--cached', '-U0', '--no-color']) ?? '';
  const unstagedDiff = options.stagedOnly
    ? ''
    : (runGit(repoRoot, ['diff', '-U0', '--no-color']) ?? '');
  const diffText = [stagedDiff, unstagedDiff].filter(Boolean).join('\n');
  const parsed = parseUnifiedDiffAddedLines(diffText);

  return {
    isRepo: true,
    repoRoot,
    branch,
    upstream,
    hasRemote,
    ahead,
    behind,
    isProtectedBranch,
    changedFiles: [...changedSet].sort(),
    stagedFiles,
    untrackedFiles,
    addedLinesCount: parsed.addedCount,
    deletedLinesCount: parsed.deletedCount,
    addedLines: parsed.addedLines,
    diffText,
  };
}
