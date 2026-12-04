import fs from 'node:fs';
import path from 'node:path';
import type { HostAdapter, InstallResult } from './common.js';

const MARKER_START = '# >>> CRITERION-TEAM-HOOK START >>>';
const MARKER_END = '# <<< CRITERION-TEAM-HOOK END <<<';

function renderHookBlock(cliEntryPath: string, hookKind: 'pre-commit' | 'commit-msg' | 'pre-push'): string {
  const escaped = cliEntryPath.replace(/\\/g, '/');
  const extraArg = hookKind === 'commit-msg' ? ' "$1"' : '';
  return [
    MARKER_START,
    `node "${escaped}" hook git ${hookKind}${extraArg}`,
    'CRITERION_EXIT=$?',
    'if [ "$CRITERION_EXIT" -ne 0 ]; then',
    '  exit "$CRITERION_EXIT"',
    'fi',
    MARKER_END,
  ].join('\n');
}

function stripCriterionBlock(content: string): string {
  const rx = new RegExp(`${MARKER_START}[\\s\\S]*?${MARKER_END}\\r?\\n?`, 'g');
  return content.replace(rx, '').trim();
}

export const gitHooksAdapter: HostAdapter = {
  kind: 'git-hooks',
  install({ repoRoot, cliEntryPath }): InstallResult {
    const hooksDir = path.join(repoRoot, '.git', 'hooks');
    if (!fs.existsSync(path.join(repoRoot, '.git'))) {
      return {
        host: 'git-hooks',
        installed: false,
        paths: [],
        notes: ['Not a git repository (.git directory missing).'],
      };
    }

    fs.mkdirSync(hooksDir, { recursive: true });
    const hooks: Array<'pre-commit' | 'commit-msg' | 'pre-push'> = [
      'pre-commit',
      'commit-msg',
      'pre-push',
    ];
    const written: string[] = [];

    for (const hookName of hooks) {
      const hookPath = path.join(hooksDir, hookName);
      const existing = fs.existsSync(hookPath) ? fs.readFileSync(hookPath, 'utf8') : '';
      const cleaned = stripCriterionBlock(existing);
      const header = cleaned.startsWith('#!') ? '' : '#!/bin/sh\n';
      const body = [header.trimEnd(), cleaned, renderHookBlock(cliEntryPath, hookName)]
        .filter((part) => part.length > 0)
        .join('\n\n')
        .concat('\n');

      fs.writeFileSync(hookPath, body, { encoding: 'utf8', mode: 0o755 });
      written.push(hookPath);
    }

    return {
      host: 'git-hooks',
      installed: true,
      paths: written,
      notes: ['Installed idempotent repository Git hooks (pre-commit, commit-msg, pre-push) without overwriting user hooks.'],
    };
  },

  uninstall({ repoRoot }): InstallResult {
    const hooksDir = path.join(repoRoot, '.git', 'hooks');
    const touched: string[] = [];
    for (const hookName of ['pre-commit', 'commit-msg', 'pre-push']) {
      const hookPath = path.join(hooksDir, hookName);
      if (!fs.existsSync(hookPath)) continue;
      const existing = fs.readFileSync(hookPath, 'utf8');
      if (!existing.includes(MARKER_START)) continue;
      const cleaned = stripCriterionBlock(existing);
      if (!cleaned || cleaned === '#!/bin/sh') {
        fs.unlinkSync(hookPath);
      } else {
        fs.writeFileSync(hookPath, `${cleaned}\n`, { encoding: 'utf8', mode: 0o755 });
      }
      touched.push(hookPath);
    }
    return {
      host: 'git-hooks',
      installed: false,
      paths: touched,
      notes: ['Cleaned Criterion Team hook blocks from repository .git/hooks.'],
    };
  },
};
