import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { EvaluationResult, TeamEvent } from '@criterion-team/engine';

export interface InstallResult {
  host: string;
  installed: boolean;
  paths: string[];
  notes: string[];
}

export interface HostAdapter {
  kind: 'git-hooks' | 'claude-code' | 'antigravity' | 'cursor';
  install(options: { repoRoot: string; cliEntryPath: string; skillsSourceDir: string }): InstallResult;
  uninstall(options: { repoRoot: string }): InstallResult;
}

export function formatHookNudgeText(result: EvaluationResult): string {
  const lines: string[] = [];
  for (const f of result.findings) {
    const lock = f.locked ? ' [TEAM-LOCKED]' : '';
    lines.push(`[Criterion Team | ${f.action.toUpperCase()}${lock}] ${f.ruleId}: ${f.summary}`);
    if (f.suggestion) lines.push(`  -> ${f.suggestion}`);
    if (f.skillToWake) {
      const files = f.affectedFiles.slice(0, 6).join(', ');
      lines.push(`  -> Wake micro-skill: ${f.skillToWake}${files ? ` (scope: ${files})` : ''}`);
    }
  }
  return lines.join('\n');
}

export function parseAntigravityHookPayload(
  rawJson: string,
  hookType: 'session-start' | 'pre-tool-use' | 'stop',
  fallbackCwd: string,
): TeamEvent {
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(rawJson || '{}') as Record<string, unknown>;
  } catch {
    payload = {};
  }

  const toolCall = (payload.toolCall ?? payload.tool_input ?? {}) as Record<string, unknown>;
  const toolArgs = (toolCall.args ?? toolCall) as Record<string, unknown>;
  const command =
    typeof toolArgs.CommandLine === 'string'
      ? toolArgs.CommandLine
      : typeof toolArgs.command === 'string'
        ? toolArgs.command
        : undefined;

  const eventMap = {
    'session-start': 'session_start',
    'pre-tool-use': 'pre_tool_use',
    stop: 'stop',
  } as const;

  return {
    plane: 'local',
    host: 'antigravity',
    event: eventMap[hookType],
    cwd: typeof payload.cwd === 'string' ? payload.cwd : fallbackCwd,
    sessionId: typeof payload.conversationId === 'string' ? payload.conversationId : 'default',
    toolName: typeof toolCall.name === 'string' ? toolCall.name : undefined,
    command,
    continuationActive: Boolean(payload.stop_hook_active || payload.continuationActive),
  };
}

export function formatAntigravityHookResponse(result: EvaluationResult): Record<string, unknown> {
  const message = formatHookNudgeText(result);
  if (result.decision === 'block') {
    return { decision: 'deny', reason: message };
  }
  if (result.decision === 'ask') {
    return { decision: 'ask', reason: message };
  }
  if (result.decision === 'nudge') {
    return { decision: 'allow', additionalContext: message };
  }
  return { decision: 'allow' };
}

export function copyTeamSkills(skillsSourceDir: string, targetSkillsDir: string): string[] {
  if (!fs.existsSync(skillsSourceDir)) return [];
  fs.mkdirSync(targetSkillsDir, { recursive: true });
  const copied: string[] = [];

  for (const entry of fs.readdirSync(skillsSourceDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const srcSkill = path.join(skillsSourceDir, entry.name, 'SKILL.md');
    if (!fs.existsSync(srcSkill)) continue;
    const dstDir = path.join(targetSkillsDir, entry.name);
    fs.mkdirSync(dstDir, { recursive: true });
    const dstSkill = path.join(dstDir, 'SKILL.md');
    fs.copyFileSync(srcSkill, dstSkill);
    copied.push(dstSkill);
  }
  return copied;
}

export function getHomeDir(): string {
  return os.homedir();
}
