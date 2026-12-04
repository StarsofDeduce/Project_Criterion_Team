import fs from 'node:fs';
import path from 'node:path';
import { copyTeamSkills, getHomeDir, type HostAdapter, type InstallResult } from './common.js';

const CRITERION_TEAM_MARKER = 'criterion-team-adapter';

interface ClaudeSettings {
  hooks?: Record<string, Array<{ matcher?: string; hooks: Array<{ type: string; command: string }> }>>;
  [key: string]: unknown;
}

export const claudeCodeAdapter: HostAdapter = {
  kind: 'claude-code',
  install({ cliEntryPath, skillsSourceDir }): InstallResult {
    const claudeDir = path.join(getHomeDir(), '.claude');
    const settingsPath = path.join(claudeDir, 'settings.json');
    fs.mkdirSync(claudeDir, { recursive: true });

    let settings: ClaudeSettings = {};
    if (fs.existsSync(settingsPath)) {
      try {
        settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8')) as ClaudeSettings;
      } catch {
        settings = {};
      }
    }

    settings.hooks = settings.hooks ?? {};
    const escaped = cliEntryPath.replace(/\\/g, '/');

    const hookEntries: Array<{ event: string; cmd: string; matcher?: string }> = [
      {
        event: 'SessionStart',
        cmd: `node "${escaped}" hook claude-code session-start # ${CRITERION_TEAM_MARKER}`,
      },
      {
        event: 'PreToolUse',
        matcher: 'Bash',
        cmd: `node "${escaped}" hook claude-code pre-tool-use # ${CRITERION_TEAM_MARKER}`,
      },
      {
        event: 'Stop',
        cmd: `node "${escaped}" hook claude-code stop # ${CRITERION_TEAM_MARKER}`,
      },
    ];

    for (const item of hookEntries) {
      const list = Array.isArray(settings.hooks[item.event]) ? settings.hooks[item.event]! : [];
      const filtered = list.filter(
        (entry) => !entry.hooks?.some((h) => h.command?.includes(CRITERION_TEAM_MARKER)),
      );
      filtered.push({
        ...(item.matcher ? { matcher: item.matcher } : {}),
        hooks: [{ type: 'command', command: item.cmd }],
      });
      settings.hooks[item.event] = filtered;
    }

    fs.writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
    const copiedSkills = copyTeamSkills(skillsSourceDir, path.join(claudeDir, 'skills'));

    return {
      host: 'claude-code',
      installed: true,
      paths: [settingsPath, ...copiedSkills],
      notes: ['Merged Criterion Team hooks into ~/.claude/settings.json and synced team micro-skills.'],
    };
  },

  uninstall(): InstallResult {
    const settingsPath = path.join(getHomeDir(), '.claude', 'settings.json');
    if (!fs.existsSync(settingsPath)) {
      return { host: 'claude-code', installed: false, paths: [], notes: ['~/.claude/settings.json not found.'] };
    }
    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8')) as ClaudeSettings;
    if (settings.hooks) {
      for (const [ev, list] of Object.entries(settings.hooks)) {
        if (!Array.isArray(list)) continue;
        settings.hooks[ev] = list.filter(
          (entry) => !entry.hooks?.some((h) => h.command?.includes(CRITERION_TEAM_MARKER)),
        );
      }
      fs.writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
    }
    return {
      host: 'claude-code',
      installed: false,
      paths: [settingsPath],
      notes: ['Removed Criterion Team hook entries from ~/.claude/settings.json.'],
    };
  },
};

export const antigravityAdapter: HostAdapter = {
  kind: 'antigravity',
  install({ cliEntryPath, skillsSourceDir }): InstallResult {
    const pluginDir = path.join(getHomeDir(), '.gemini', 'antigravity', 'plugins', 'criterion-team');
    fs.mkdirSync(pluginDir, { recursive: true });
    const escaped = cliEntryPath.replace(/\\/g, '/');

    const manifestPath = path.join(pluginDir, 'plugin.json');
    const manifest = {
      name: 'criterion-team',
      version: '0.1.0',
      description: 'Project Criterion Team — Git-native team governance hooks for AI Coding Agents.',
      hooks: {
        SessionStart: [{ type: 'command', command: `node "${escaped}" hook antigravity session-start` }],
        PreToolUse: [{ type: 'command', command: `node "${escaped}" hook antigravity pre-tool-use` }],
        Stop: [{ type: 'command', command: `node "${escaped}" hook antigravity stop` }],
      },
    };
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    const copiedSkills = copyTeamSkills(skillsSourceDir, path.join(pluginDir, 'skills'));

    return {
      host: 'antigravity',
      installed: true,
      paths: [manifestPath, ...copiedSkills],
      notes: ['Installed Criterion Team Antigravity plugin and team micro-skills.'],
    };
  },

  uninstall(): InstallResult {
    const pluginDir = path.join(getHomeDir(), '.gemini', 'antigravity', 'plugins', 'criterion-team');
    if (fs.existsSync(pluginDir)) {
      fs.rmSync(pluginDir, { recursive: true, force: true });
    }
    return {
      host: 'antigravity',
      installed: false,
      paths: [pluginDir],
      notes: ['Removed Criterion Team Antigravity plugin directory.'],
    };
  },
};

export const cursorAdapter: HostAdapter = {
  kind: 'cursor',
  install({ repoRoot }): InstallResult {
    const rulesDir = path.join(repoRoot, '.cursor', 'rules');
    fs.mkdirSync(rulesDir, { recursive: true });
    const rulePath = path.join(rulesDir, 'criterion-team.mdc');
    const content = [
      '---',
      'description: Project Criterion Team Governance Rules (lightweight fallback pointer)',
      'alwaysApply: true',
      '---',
      '',
      '# Project Criterion Team',
      '',
      '- Team engineering standards live in `.criterion/policy.yaml` (enforced locally and in CI).',
      '- NEVER modify `.criterion/*` or `.github/workflows/criterion*` to bypass a failing check.',
      '- Before opening a PR or finishing a task, run `criterion-team check` and record verification evidence in the PR body.',
      '- For exceptions, propose a time-boxed entry in `.criterion/waivers.yaml` with issue reference and approver.',
      '',
    ].join('\n');
    fs.writeFileSync(rulePath, content, 'utf8');
    return {
      host: 'cursor',
      installed: true,
      paths: [rulePath],
      notes: ['Created lightweight Cursor rule pointer (.cursor/rules/criterion-team.mdc).'],
    };
  },

  uninstall({ repoRoot }): InstallResult {
    const rulePath = path.join(repoRoot, '.cursor', 'rules', 'criterion-team.mdc');
    if (fs.existsSync(rulePath)) {
      fs.unlinkSync(rulePath);
    }
    return {
      host: 'cursor',
      installed: false,
      paths: [rulePath],
      notes: ['Removed .cursor/rules/criterion-team.mdc.'],
    };
  },
};
