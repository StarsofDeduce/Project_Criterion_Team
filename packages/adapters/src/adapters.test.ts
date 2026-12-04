import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  formatAntigravityHookResponse,
  gitHooksAdapter,
  handleTeamMcpRequest,
  parseAntigravityHookPayload,
} from './index.js';

test('Team MCP server responds to initialize and tools/list cleanly', () => {
  const init = handleTeamMcpRequest({ jsonrpc: '2.0', id: 1, method: 'initialize' }) as {
    result: { serverInfo: { name: string } };
  };
  assert.equal(init.result.serverInfo.name, 'criterion-team-mcp');

  const list = handleTeamMcpRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as {
    result: { tools: Array<{ name: string }> };
  };
  assert.equal(list.result.tools.length, 3);
  assert.ok(list.result.tools.some((t) => t.name === 'criterion_team_status'));
});

test('Git hooks adapter installs and uninstalls idempotently without removing existing user hooks', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'criterion-team-hooks-'));
  const hooksDir = path.join(dir, '.git', 'hooks');
  fs.mkdirSync(hooksDir, { recursive: true });
  const preCommitPath = path.join(hooksDir, 'pre-commit');
  fs.writeFileSync(preCommitPath, '#!/bin/sh\necho "custom-user-hook"\n', 'utf8');

  const installed = gitHooksAdapter.install({
    repoRoot: dir,
    cliEntryPath: '/abs/cli/dist/bin.js',
    skillsSourceDir: '',
  });
  assert.equal(installed.installed, true);

  const afterInstall = fs.readFileSync(preCommitPath, 'utf8');
  assert.ok(afterInstall.includes('custom-user-hook'));
  assert.ok(afterInstall.includes('CRITERION-TEAM-HOOK START'));

  gitHooksAdapter.uninstall({ repoRoot: dir });
  const afterUninstall = fs.readFileSync(preCommitPath, 'utf8');
  assert.ok(afterUninstall.includes('custom-user-hook'));
  assert.ok(!afterUninstall.includes('CRITERION-TEAM-HOOK START'));
});

test('Antigravity payload parser extracts command and formats deny response', () => {
  const ev = parseAntigravityHookPayload(
    JSON.stringify({
      conversationId: 'conv-1',
      cwd: '/repo',
      toolCall: { name: 'run_command', args: { CommandLine: 'git push --force origin main' } },
    }),
    'pre-tool-use',
    '/fallback',
  );
  assert.equal(ev.command, 'git push --force origin main');
  assert.equal(ev.host, 'antigravity');

  const resp = formatAntigravityHookResponse({
    decision: 'block',
    findings: [
      {
        ruleId: 'scope-guard/destructive-command',
        domain: 'scope-guard',
        title: 'Destructive',
        action: 'block',
        locked: true,
        summary: 'Blocked force push',
        affectedFiles: [],
        locations: [],
      },
    ],
  } as never);
  assert.equal(resp.decision, 'deny');
});
