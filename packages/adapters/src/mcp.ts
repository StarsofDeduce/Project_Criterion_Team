import readline from 'node:readline';
import { evaluateTeamEvent } from '@criterion-team/engine';
import { ENGINE_VERSION, loadEffectivePolicy, verifyLockfile } from '@criterion-team/policy';
import { BUILTIN_TEAM_RULES } from '@criterion-team/rules-team';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const TEAM_MCP_TOOLS = [
  {
    name: 'criterion_team_status',
    description:
      'Inspect effective team policy, locked rules, floor tier, clamped personal overrides, lockfile integrity, and active waivers.',
    inputSchema: {
      type: 'object',
      properties: {
        cwd: { type: 'string', description: 'Repository directory path (defaults to process cwd).' },
      },
    },
  },
  {
    name: 'criterion_team_check',
    description:
      'Run deterministic 0-token team engineering checks on current worktree or PR range and return structured findings & woken micro-skills.',
    inputSchema: {
      type: 'object',
      properties: {
        cwd: { type: 'string' },
        plane: { type: 'string', enum: ['local', 'ci'] },
        baseRef: { type: 'string' },
        headRef: { type: 'string' },
        prTitle: { type: 'string' },
        prBody: { type: 'string' },
      },
    },
  },
  {
    name: 'criterion_team_explain',
    description:
      'Explain why a rule is locked or enforced, and whether any active team waiver covers it.',
    inputSchema: {
      type: 'object',
      properties: {
        cwd: { type: 'string' },
        ruleId: { type: 'string' },
      },
      required: ['ruleId'],
    },
  },
];

export function handleTeamMcpRequest(req: JsonRpcRequest): Record<string, unknown> | null {
  if (req.method === 'notifications/initialized') {
    return null;
  }

  if (req.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id: req.id ?? null,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: {
          name: 'criterion-team-mcp',
          version: ENGINE_VERSION,
        },
      },
    };
  }

  if (req.method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id: req.id ?? null,
      result: { tools: TEAM_MCP_TOOLS },
    };
  }

  if (req.method === 'tools/call') {
    const params = req.params ?? {};
    const name = String(params.name ?? '');
    const args = (params.arguments ?? {}) as Record<string, unknown>;
    const cwd = typeof args.cwd === 'string' && args.cwd.trim() ? args.cwd : process.cwd();

    if (name === 'criterion_team_status') {
      const eff = loadEffectivePolicy(cwd, { plane: 'local' });
      const lock = verifyLockfile(cwd, eff.policy);
      const payload = {
        team: eff.policy.team,
        hasTeamPolicy: eff.hasTeamPolicy,
        resolvedExtends: eff.resolvedExtends,
        tier: eff.policy.tier,
        minTierFloor: eff.policy.governance.minTier,
        lockedRules: [...eff.lockedRuleIds],
        lockedDomains: eff.policy.lockedDomains,
        clampedPersonalOverrides: eff.clampedOverrides,
        lockfileValid: lock.valid,
        activeWaivers: eff.waivers.map((w) => ({
          id: w.id,
          ruleId: w.ruleId,
          approvedBy: w.approvedBy,
          expiresAt: w.expiresAt,
        })),
        waiverIssues: eff.waiverIssues,
      };
      return {
        jsonrpc: '2.0',
        id: req.id ?? null,
        result: {
          content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
        },
      };
    }

    if (name === 'criterion_team_check') {
      const plane = args.plane === 'ci' ? 'ci' : 'local';
      const result = evaluateTeamEvent(
        {
          plane,
          host: 'mcp',
          event: plane === 'ci' ? 'pr_gate' : 'manual_check',
          cwd,
          sessionId: 'mcp-session',
          baseRef: typeof args.baseRef === 'string' ? args.baseRef : undefined,
          headRef: typeof args.headRef === 'string' ? args.headRef : undefined,
          pr:
            typeof args.prTitle === 'string' || typeof args.prBody === 'string'
              ? {
                  title: String(args.prTitle ?? ''),
                  body: String(args.prBody ?? ''),
                  labels: [],
                }
              : undefined,
        },
        { rules: BUILTIN_TEAM_RULES },
      );

      return {
        jsonrpc: '2.0',
        id: req.id ?? null,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  decision: result.decision,
                  stage: result.stage,
                  resolvedTier: result.resolvedTier,
                  risk: { level: result.risk.level, score: result.risk.score, reasons: result.risk.reasons },
                  findings: result.findings,
                  waivedFindings: result.waivedFindings.map((w) => ({
                    ruleId: w.finding.ruleId,
                    waiverId: w.waiver.id,
                    approvedBy: w.waiver.approvedBy,
                    expiresAt: w.waiver.expiresAt,
                  })),
                  wokenSkills: result.wokenSkills,
                },
                null,
                2,
              ),
            },
          ],
        },
      };
    }

    if (name === 'criterion_team_explain') {
      const ruleId = String(args.ruleId ?? '');
      const eff = loadEffectivePolicy(cwd, { plane: 'local' });
      const rule = BUILTIN_TEAM_RULES.find((r) => r.id === ruleId);
      const isLocked =
        eff.lockedRuleIds.has(ruleId) ||
        eff.policy.lockedDomains.includes((ruleId.split('/')[0] ?? '') as never);
      const matchingWaivers = eff.waivers.filter((w) => w.ruleId === ruleId || w.ruleId === '*');
      return {
        jsonrpc: '2.0',
        id: req.id ?? null,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  ruleId,
                  found: Boolean(rule),
                  title: rule?.title ?? ruleId,
                  description: rule?.description ?? 'Custom or unknown rule',
                  locked: isLocked,
                  canBypassLocally: !isLocked && eff.policy.governance.allowLocalEnvBypass,
                  matchingWaivers,
                },
                null,
                2,
              ),
            },
          ],
        },
      };
    }

    return {
      jsonrpc: '2.0',
      id: req.id ?? null,
      error: { code: -32601, message: `Unknown tool: ${name}` },
    };
  }

  return {
    jsonrpc: '2.0',
    id: req.id ?? null,
    error: { code: -32601, message: `Method not found: ${req.method}` },
  };
}

export function startTeamMcpStdioServer(): void {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const req = JSON.parse(trimmed) as JsonRpcRequest;
      const res = handleTeamMcpRequest(req);
      if (res) {
        process.stdout.write(`${JSON.stringify(res)}\n`);
      }
    } catch (err) {
      process.stdout.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: err instanceof Error ? err.message : 'Parse error' },
        })}\n`,
      );
    }
  });
}
