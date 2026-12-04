import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import {
  antigravityAdapter,
  claudeCodeAdapter,
  cursorAdapter,
  formatAntigravityHookResponse,
  formatHookNudgeText,
  gitHooksAdapter,
  parseAntigravityHookPayload,
  startTeamMcpStdioServer,
  type HostAdapter,
} from '@criterion-team/adapters';
import {
  appendAuditEventJsonl,
  buildSarifReport,
  formatGitHubAnnotations,
  renderPrCommentMarkdown,
  upsertGitHubPrComment,
  writeGitHubStepSummary,
} from '@criterion-team/ci-reporter';
import {
  checkHookReentrancy,
  detectProjectStack,
  evaluateTeamEvent,
  loadPrMetadataFromEnvironment,
  resolveGitRepoRoot,
} from '@criterion-team/engine';
import {
  appendTeamWaiverScaffold,
  ENGINE_VERSION,
  getTeamWaiversPath,
  listBuiltinPresets,
  loadEffectivePolicy,
  normalizePresetName,
  resolveCodeowners,
  verifyLockfile,
  writeLockfile,
} from '@criterion-team/policy';
import { BUILTIN_TEAM_RULES } from '@criterion-team/rules-team';

function getCliEntryPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, 'bin.js');
}

function getSkillsSourceDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', '..', '..', 'skills');
}

function parseFlags(args: string[]): { positional: string[]; flags: Record<string, string | boolean> } {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!;
    if (arg.startsWith('--')) {
      const eqIdx = arg.indexOf('=');
      if (eqIdx !== -1) {
        flags[arg.slice(2, eqIdx)] = arg.slice(eqIdx + 1);
      } else {
        const key = arg.slice(2);
        const next = args[i + 1];
        if (next && !next.startsWith('--')) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function readStdinSync(): string {
  try {
    if (process.stdin.isTTY) return '';
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function renderWorkflowYaml(): string {
  return [
    'name: Criterion Team Gate',
    '',
    'on:',
    '  pull_request:',
    '    types: [opened, synchronize, reopened, edited, labeled, unlabeled]',
    '',
    'permissions:',
    '  contents: read',
    '  pull-requests: write',
    '  security-events: write',
    '',
    'jobs:',
    '  criterion-gate:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - uses: actions/checkout@v4',
    '        with:',
    '          fetch-depth: 0',
    '      - uses: StarsofDeduce/Project_Criterion_Team@main',
    '        with:',
    '          post-comment: true',
    '          upload-sarif: true',
    '          fail-on-block: true',
    '',
  ].join('\n');
}

function printHelp(): void {
  console.log(`criterion-team v${ENGINE_VERSION} — Git-native Team AI Agent Engineering Standards Engine

Usage:
  criterion-team <command> [options]

Team Lead Commands:
  init [--preset standard|startup|strict|monorepo] [--team <name>] [--with-github-action] [--force]
       Initialize .criterion/policy.yaml, waivers.yaml, lock.json (and optional GitHub Actions workflow)
  sync
       Recompute .criterion/lock.json integrity hashes for extends presets, rule packs, and .criterion/rules/*
  waive list | validate | add --rule <id> --reason <text> --issue <#123> --approved-by <@lead> [--days 30] [--paths <glob>]
       Manage Git-tracked, time-boxed team waivers in .criterion/waivers.yaml

Developer Commands:
  join [--host all|git-hooks|claude-code|antigravity|cursor]
       Install local hooks idempotently, link team micro-skills, and display personal-vs-team policy floor diff
  uninstall [--host all|git-hooks|claude-code|antigravity|cursor]
       Cleanly remove Criterion Team hooks without affecting personal hooks
  status [--json]
       Show detected stack, effective policy, locked rules, floor tier, clamped personal overrides, and active waivers
  rules [--json]
       List all built-in + repo declarative rules with lock status and domains
  check [--staged] [--json] [--sarif <path>] [--audit <path>]
       Run local 0-token team checks on current worktree or staged diff
  doctor [--json]
       Validate schema, lockfile integrity, waivers, CODEOWNERS, and stack verify commands

CI & Integration Commands:
  ci [--base <ref>] [--head <ref>] [--pr-title <t>] [--pr-body <b>] [--sarif <path>] [--audit <path>] [--comment] [--no-fail] [--json]
       Run authoritative Pull Request Gate (base..head diff + PR contract + SARIF + Sticky PR Comment + GitHub annotations)
  hook <antigravity|claude-code|git> <event> [args...]
       Internal hook entrypoint invoked by Agent hosts and Git hooks
  mcp
       Start read-only / governed Team MCP stdio server`);
}

function cmdInit(cwd: string, flags: Record<string, string | boolean>): number {
  const repoRoot = resolveGitRepoRoot(cwd);
  const presetInput = typeof flags.preset === 'string' ? flags.preset : 'standard';
  const presetKey = normalizePresetName(presetInput);
  if (!listBuiltinPresets().includes(presetKey)) {
    console.error(`Unknown preset "${presetInput}". Available: ${listBuiltinPresets().join(', ')}`);
    return 1;
  }

  const teamName = typeof flags.team === 'string' ? flags.team : path.basename(repoRoot);
  const force = Boolean(flags.force);
  const stack = detectProjectStack(repoRoot);
  const codeowners = resolveCodeowners(repoRoot, []);

  const criterionDir = path.join(repoRoot, '.criterion');
  const policyPath = path.join(criterionDir, 'policy.yaml');
  const waiversPath = getTeamWaiversPath(repoRoot);

  if (fs.existsSync(policyPath) && !force) {
    console.error(`.criterion/policy.yaml already exists. Pass --force to overwrite.`);
    return 1;
  }

  fs.mkdirSync(criterionDir, { recursive: true });
  const initialPolicy = {
    version: 1,
    team: teamName,
    extends: [presetKey],
    governance: {
      minTier: presetKey === 'preset:team-strict' ? 'strict' : presetKey === 'preset:team-startup' ? 'chill' : 'standard',
      allowLocalEnvBypass: presetKey === 'preset:team-startup',
      protectPolicyFiles: true,
      policyOwners: codeowners.rules[0]?.owners ?? [],
      requireLockfileIntegrity: true,
      requiredVerifyCommands: stack.suggestedVerifyCommands,
    },
    pathPolicies: [
      {
        name: 'core-security-paths',
        match: ['**/auth/**', '**/payments/**', '**/migrations/**'],
        tier: 'paranoid',
        requireSecurityReview: true,
      },
    ],
  };

  fs.writeFileSync(
    policyPath,
    `# Project Criterion Team Policy — committed to Git as the team's single source of truth.\n${YAML.stringify(initialPolicy)}`,
    'utf8',
  );

  if (!fs.existsSync(waiversPath) || force) {
    fs.writeFileSync(
      waiversPath,
      [
        '# Git-tracked team waivers. Every waiver requires id, ruleId, reason, issue, approvedBy, and ISO-8601 expiresAt.',
        'version: 1',
        'waivers: []',
        '',
      ].join('\n'),
      'utf8',
    );
  }

  const { filePath: lockPath } = writeLockfile(repoRoot, { extends: [presetKey] });
  console.log(`Initialized Project Criterion Team in ${repoRoot}`);
  console.log(`  - Policy:   ${path.relative(repoRoot, policyPath)}`);
  console.log(`  - Waivers:  ${path.relative(repoRoot, waiversPath)}`);
  console.log(`  - Lockfile: ${path.relative(repoRoot, lockPath)}`);

  if (flags['with-github-action']) {
    const wfPath = path.join(repoRoot, '.github', 'workflows', 'criterion-gate.yml');
    fs.mkdirSync(path.dirname(wfPath), { recursive: true });
    fs.writeFileSync(wfPath, renderWorkflowYaml(), 'utf8');
    console.log(`  - Workflow: ${path.relative(repoRoot, wfPath)}`);
  }

  console.log(`Detected stack: ${stack.languages.join(', ') || 'generic'} | verify: ${stack.suggestedVerifyCommands.join(' && ') || 'none'}`);
  console.log(`Next step: commit .criterion/ and have teammates run \`criterion-team join\`.`);
  return 0;
}

function cmdSync(cwd: string): number {
  const repoRoot = resolveGitRepoRoot(cwd);
  const eff = loadEffectivePolicy(repoRoot, { plane: 'local', ignorePersonal: true });
  if (!eff.hasTeamPolicy) {
    console.error('No .criterion/policy.yaml found. Run `criterion-team init` first.');
    return 1;
  }
  const { filePath, lockfile } = writeLockfile(repoRoot, eff.policy);
  console.log(`Updated ${path.relative(repoRoot, filePath)} with ${lockfile.entries.length} locked source(s):`);
  for (const e of lockfile.entries) {
    console.log(`  - [${e.kind}] ${e.source} (${e.sha256.slice(0, 12)})`);
  }
  return 0;
}

function getSelectedAdapters(hostFlag: string): HostAdapter[] {
  const all: Record<string, HostAdapter> = {
    'git-hooks': gitHooksAdapter,
    'claude-code': claudeCodeAdapter,
    antigravity: antigravityAdapter,
    cursor: cursorAdapter,
  };
  if (hostFlag === 'all') {
    return [gitHooksAdapter, antigravityAdapter, claudeCodeAdapter];
  }
  const adapter = all[hostFlag];
  return adapter ? [adapter] : [];
}

function cmdJoin(cwd: string, flags: Record<string, string | boolean>): number {
  const repoRoot = resolveGitRepoRoot(cwd);
  const hostFlag = typeof flags.host === 'string' ? flags.host : 'all';
  const adapters = getSelectedAdapters(hostFlag);
  if (adapters.length === 0) {
    console.error(`Unknown host "${hostFlag}". Expected: all | git-hooks | claude-code | antigravity | cursor`);
    return 1;
  }

  const eff = loadEffectivePolicy(repoRoot, { plane: 'local' });
  const lock = verifyLockfile(repoRoot, eff.policy);
  const cliEntryPath = getCliEntryPath();
  const skillsSourceDir = getSkillsSourceDir();

  console.log(`Joining team "${eff.policy.team}" (${repoRoot})`);
  console.log(`  - Team policy:   ${eff.hasTeamPolicy ? eff.teamPolicyPath : 'none (using defaults)'}`);
  console.log(`  - Lockfile:      ${lock.valid ? 'OK' : `WARNING (${lock.mismatches.length} mismatch(es))`}`);
  console.log(`  - Tier floor:    ${eff.policy.governance.minTier} | Effective tier: ${eff.policy.tier}`);
  console.log(`  - Locked rules:  ${eff.lockedRuleIds.size}`);

  if (eff.clampedOverrides.length > 0) {
    console.log(`\nPersonal overlay clamped by Team Policy Floor (~/.criterion/config.yaml):`);
    for (const c of eff.clampedOverrides) {
      console.log(`  - ${c.target}: requested "${c.requested}" -> enforced "${c.enforced}" (${c.reason})`);
    }
  }

  console.log('\nInstalling adapters:');
  for (const adapter of adapters) {
    const res = adapter.install({ repoRoot, cliEntryPath, skillsSourceDir });
    console.log(`  - [${res.installed ? 'OK' : 'SKIP'}] ${res.host}: ${res.notes.join(' ')}`);
  }

  return 0;
}

function cmdUninstall(cwd: string, flags: Record<string, string | boolean>): number {
  const repoRoot = resolveGitRepoRoot(cwd);
  const hostFlag = typeof flags.host === 'string' ? flags.host : 'all';
  const adapters = getSelectedAdapters(hostFlag);
  for (const adapter of adapters) {
    const res = adapter.uninstall({ repoRoot });
    console.log(`  - [CLEANED] ${res.host}: ${res.notes.join(' ')}`);
  }
  return 0;
}

function cmdStatus(cwd: string, flags: Record<string, string | boolean>): number {
  const repoRoot = resolveGitRepoRoot(cwd);
  const eff = loadEffectivePolicy(repoRoot, { plane: 'local' });
  const stack = detectProjectStack(repoRoot);
  const lock = verifyLockfile(repoRoot, eff.policy);
  const codeowners = resolveCodeowners(repoRoot, []);

  const payload = {
    version: ENGINE_VERSION,
    repoRoot,
    team: eff.policy.team,
    hasTeamPolicy: eff.hasTeamPolicy,
    resolvedExtends: eff.resolvedExtends,
    tier: eff.policy.tier,
    minTierFloor: eff.policy.governance.minTier,
    allowLocalEnvBypass: eff.policy.governance.allowLocalEnvBypass,
    lockedRules: [...eff.lockedRuleIds],
    lockedDomains: eff.policy.lockedDomains,
    personalOverlayActive: eff.hasPersonalOverlay,
    clampedPersonalOverrides: eff.clampedOverrides,
    lockfileValid: lock.valid,
    schemaValid: eff.validation.valid,
    codeownersFound: codeowners.found,
    activeWaivers: eff.waivers.length,
    waiverIssues: eff.waiverIssues.length,
    stack,
  };

  if (flags.json) {
    console.log(JSON.stringify(payload, null, 2));
    return 0;
  }

  console.log(`Project Criterion Team v${ENGINE_VERSION}`);
  console.log(`  Repo:             ${repoRoot}`);
  console.log(`  Team:             ${payload.team} (${payload.hasTeamPolicy ? 'configured' : 'default fallback'})`);
  console.log(`  Extends:          ${payload.resolvedExtends.join(', ') || 'none'}`);
  console.log(`  Tier / Floor:     ${payload.tier} (floor: ${payload.minTierFloor})`);
  console.log(`  Locked Rules:     ${payload.lockedRules.length} | Locked Domains: ${payload.lockedDomains.join(', ') || 'none'}`);
  console.log(`  Lockfile / Schema: ${lock.valid ? 'OK' : 'DRIFT'} / ${eff.validation.valid ? 'VALID' : 'INVALID'}`);
  console.log(`  CODEOWNERS:       ${codeowners.found ? codeowners.filePath : 'not found'}`);
  console.log(`  Active Waivers:   ${payload.activeWaivers} (issues: ${payload.waiverIssues})`);
  console.log(`  Stack:            ${stack.languages.join(', ') || 'generic'} | Verify: ${stack.suggestedVerifyCommands.join(' && ') || 'none'}`);
  if (eff.clampedOverrides.length > 0) {
    console.log(`  Clamped Personal Overrides:`);
    for (const c of eff.clampedOverrides) {
      console.log(`    - ${c.target}: ${c.requested} -> ${c.enforced}`);
    }
  }
  return 0;
}

function cmdRules(cwd: string, flags: Record<string, string | boolean>): number {
  const repoRoot = resolveGitRepoRoot(cwd);
  const eff = loadEffectivePolicy(repoRoot, { plane: 'local' });
  const rows = [
    ...BUILTIN_TEAM_RULES.map((r) => ({
      id: r.id,
      domain: r.domain,
      planes: r.planes.join('+'),
      minTier: r.minTier,
      defaultAction: r.defaultAction,
      locked:
        eff.lockedRuleIds.has(r.id) ||
        eff.policy.lockedDomains.includes(r.domain as never),
      source: 'builtin',
    })),
    ...eff.declarativeRules.map((d) => ({
      id: d.id,
      domain: d.domain ?? 'collaboration',
      planes: (d.planes ?? ['local', 'ci']).join('+'),
      minTier: d.minTier ?? 'standard',
      defaultAction: d.action ?? 'nudge',
      locked: Boolean(d.locked || eff.lockedRuleIds.has(d.id)),
      source: 'repo-yaml',
    })),
  ];

  if (flags.json) {
    console.log(JSON.stringify(rows, null, 2));
    return 0;
  }

  console.log(`Loaded ${rows.length} rule(s) for team "${eff.policy.team}":`);
  for (const r of rows) {
    const lockTag = r.locked ? '[LOCKED]' : '        ';
    console.log(`  ${lockTag} ${r.id.padEnd(38)} ${String(r.domain).padEnd(14)} ${r.planes.padEnd(9)} ${r.defaultAction}`);
  }
  return 0;
}

function cmdCheck(cwd: string, flags: Record<string, string | boolean>): number {
  const result = evaluateTeamEvent(
    {
      plane: 'local',
      host: 'cli',
      event: flags.staged ? 'git_pre_commit' : 'manual_check',
      cwd,
      sessionId: `cli-${Date.now()}`,
      baseRef: typeof flags.base === 'string' ? flags.base : undefined,
      headRef: typeof flags.head === 'string' ? flags.head : undefined,
    },
    {
      rules: BUILTIN_TEAM_RULES,
      stagedOnly: Boolean(flags.staged),
    },
  );

  if (typeof flags.sarif === 'string') {
    fs.writeFileSync(flags.sarif, `${JSON.stringify(buildSarifReport(result), null, 2)}\n`, 'utf8');
  }
  if (typeof flags.audit === 'string') {
    appendAuditEventJsonl(flags.audit, result.auditEvent);
  }

  if (flags.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(
      `[Criterion Team] decision=${result.decision.toUpperCase()} | stage=${result.stage} | tier=${result.resolvedTier} | risk=${result.risk.level}(${result.risk.score}) | ${result.elapsedMs}ms`,
    );
    if (result.findings.length === 0) {
      console.log('  All checks passed.');
    } else {
      console.log(formatHookNudgeText(result));
    }
    if (result.waivedFindings.length > 0) {
      console.log(`  Waived (${result.waivedFindings.length}): ${result.waivedFindings.map((w) => `${w.finding.ruleId} via ${w.waiver.id}`).join(', ')}`);
    }
  }

  return result.decision === 'block' ? 2 : 0;
}

async function cmdCi(cwd: string, flags: Record<string, string | boolean>): Promise<number> {
  const prFromEnv = loadPrMetadataFromEnvironment({
    title: typeof flags['pr-title'] === 'string' ? flags['pr-title'] : undefined,
    body: typeof flags['pr-body'] === 'string' ? flags['pr-body'] : undefined,
    baseRef: typeof flags.base === 'string' ? flags.base : undefined,
    headRef: typeof flags.head === 'string' ? flags.head : undefined,
    number: typeof flags['pr-number'] === 'string' ? Number.parseInt(flags['pr-number'], 10) : undefined,
    labels:
      typeof flags.labels === 'string'
        ? flags.labels.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined,
  });

  const result = evaluateTeamEvent(
    {
      plane: 'ci',
      host: 'ci',
      event: 'pr_gate',
      cwd,
      sessionId: `ci-${process.env.GITHUB_RUN_ID ?? Date.now()}`,
      baseRef: typeof flags.base === 'string' ? flags.base : prFromEnv?.baseRef,
      headRef: typeof flags.head === 'string' ? flags.head : prFromEnv?.headRef,
      pr: prFromEnv,
    },
    {
      rules: BUILTIN_TEAM_RULES,
      ignorePersonal: true,
    },
  );

  if (typeof flags.sarif === 'string') {
    fs.writeFileSync(flags.sarif, `${JSON.stringify(buildSarifReport(result), null, 2)}\n`, 'utf8');
  }
  if (typeof flags.audit === 'string') {
    appendAuditEventJsonl(flags.audit, result.auditEvent);
  }

  if (flags.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    const annotations = formatGitHubAnnotations(result);
    if (process.env.GITHUB_ACTIONS === 'true') {
      for (const line of annotations) {
        console.log(line);
      }
      writeGitHubStepSummary(result);
    } else {
      console.log(renderPrCommentMarkdown(result));
    }
  }

  if (flags.comment) {
    const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
    const repo = prFromEnv?.repository ?? process.env.GITHUB_REPOSITORY;
    const prNumber = prFromEnv?.number;
    if (token && repo && prNumber) {
      const commentRes = await upsertGitHubPrComment({
        token,
        repository: repo,
        prNumber,
        body: renderPrCommentMarkdown(result),
      });
      console.error(`[Criterion Team] PR comment ${commentRes.action} (#${commentRes.commentId ?? 'n/a'}).`);
    } else {
      console.error('[Criterion Team] Skipping PR comment: missing GITHUB_TOKEN, repository, or PR number.');
    }
  }

  if (result.decision === 'block' && !flags['no-fail']) {
    return 2;
  }
  return 0;
}

function cmdWaive(cwd: string, positional: string[], flags: Record<string, string | boolean>): number {
  const repoRoot = resolveGitRepoRoot(cwd);
  const sub = positional[1] ?? 'list';
  const eff = loadEffectivePolicy(repoRoot, { plane: 'local', ignorePersonal: true });

  if (sub === 'list' || sub === 'validate') {
    console.log(`Active team waivers (${eff.waivers.length}):`);
    for (const w of eff.waivers) {
      console.log(`  - ${w.id} | ${w.ruleId} | approvedBy=${w.approvedBy} | issue=${w.issue} | expires=${w.expiresAt}`);
    }
    if (eff.waiverIssues.length > 0) {
      console.log(`\nWaiver governance issues (${eff.waiverIssues.length}):`);
      for (const i of eff.waiverIssues) {
        console.log(`  - [${i.severity.toUpperCase()}] ${i.waiverId}: ${i.message}`);
      }
      return eff.waiverIssues.some((i) => i.severity === 'error') ? 1 : 0;
    }
    return 0;
  }

  if (sub === 'add') {
    const ruleId = typeof flags.rule === 'string' ? flags.rule : '';
    const reason = typeof flags.reason === 'string' ? flags.reason : '';
    const issue = typeof flags.issue === 'string' ? flags.issue : '';
    const approvedBy = typeof flags['approved-by'] === 'string' ? flags['approved-by'] : '';
    if (!ruleId || !reason || !issue || !approvedBy) {
      console.error('Usage: criterion-team waive add --rule <id> --reason <text> --issue <#123> --approved-by <@lead> [--days 30] [--paths <glob>]');
      return 1;
    }
    const days = typeof flags.days === 'string' ? Number.parseInt(flags.days, 10) || 30 : 30;
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    const id = `WVR-${new Date().getUTCFullYear()}-${String(Date.now()).slice(-4)}`;
    const paths =
      typeof flags.paths === 'string'
        ? flags.paths.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;

    const { filePath, waiver } = appendTeamWaiverScaffold(repoRoot, {
      id,
      ruleId,
      paths,
      reason,
      issue,
      approvedBy,
      expiresAt,
      createdAt: new Date().toISOString(),
    });
    console.log(`Added waiver ${waiver.id} to ${path.relative(repoRoot, filePath)}. Commit and review via PR.`);
    return 0;
  }

  console.error(`Unknown waive subcommand "${sub}". Use: list | validate | add`);
  return 1;
}

function cmdDoctor(cwd: string, flags: Record<string, string | boolean>): number {
  const repoRoot = resolveGitRepoRoot(cwd);
  const eff = loadEffectivePolicy(repoRoot, { plane: 'local' });
  const lock = verifyLockfile(repoRoot, eff.policy);
  const codeowners = resolveCodeowners(repoRoot, []);
  const stack = detectProjectStack(repoRoot);

  const checks = [
    { name: 'team-policy-exists', ok: eff.hasTeamPolicy, detail: eff.teamPolicyPath ?? 'Run `criterion-team init`' },
    {
      name: 'policy-schema-valid',
      ok: eff.validation.valid,
      detail: eff.validation.valid ? 'Valid' : eff.validation.errors.map((e) => `${e.path}: ${e.message}`).join('; '),
    },
    {
      name: 'lockfile-integrity',
      ok: !eff.hasTeamPolicy || lock.valid,
      detail: lock.valid ? 'Verified SHA-256 hashes' : `${lock.mismatches.length} mismatch(es) — run \`criterion-team sync\``,
    },
    {
      name: 'waiver-governance',
      ok: !eff.waiverIssues.some((i) => i.severity === 'error'),
      detail: eff.waiverIssues.length === 0 ? `${eff.waivers.length} active, 0 issues` : eff.waiverIssues.map((i) => i.message).join('; '),
    },
    {
      name: 'codeowners-present',
      ok: codeowners.found,
      detail: codeowners.found ? `${codeowners.rules.length} rule(s)` : 'Optional: add .github/CODEOWNERS for team boundary checks',
    },
    {
      name: 'verify-commands-detected',
      ok: stack.suggestedVerifyCommands.length > 0,
      detail: stack.suggestedVerifyCommands.join(' && ') || 'No standard verify command detected',
    },
  ];

  const hasHardFailure = checks
    .slice(0, 4)
    .some((c) => !c.ok);

  if (flags.json) {
    console.log(JSON.stringify({ ok: !hasHardFailure, checks }, null, 2));
  } else {
    console.log(`Criterion Team Doctor (${repoRoot}):`);
    for (const c of checks) {
      console.log(`  [${c.ok ? 'PASS' : 'WARN'}] ${c.name.padEnd(26)} ${c.detail}`);
    }
  }

  return hasHardFailure ? 1 : 0;
}

function cmdHook(cwd: string, positional: string[]): number {
  const host = positional[1];
  const eventName = positional[2];
  const loopCheck = checkHookReentrancy(`${host}:${eventName}`);
  if (loopCheck.isLoop) {
    if (host === 'antigravity' || host === 'claude-code') {
      console.log(JSON.stringify({ decision: 'allow' }));
    }
    return 0;
  }

  if (host === 'git') {
    const gitEventMap: Record<string, 'git_pre_commit' | 'git_commit_msg' | 'git_pre_push'> = {
      'pre-commit': 'git_pre_commit',
      'commit-msg': 'git_commit_msg',
      'pre-push': 'git_pre_push',
    };
    const mapped = gitEventMap[eventName ?? ''];
    if (!mapped) return 0;

    let commitMessage: string | undefined;
    if (mapped === 'git_commit_msg' && positional[3] && fs.existsSync(positional[3])) {
      commitMessage = fs.readFileSync(positional[3], 'utf8');
    }

    const res = evaluateTeamEvent(
      {
        plane: 'local',
        host: 'git-hook',
        event: mapped,
        cwd,
        sessionId: `git-${Date.now()}`,
        commitMessage,
      },
      {
        rules: BUILTIN_TEAM_RULES,
        stagedOnly: mapped === 'git_pre_commit',
      },
    );

    if (res.findings.length > 0) {
      console.error(formatHookNudgeText(res));
    }
    return res.decision === 'block' ? 1 : 0;
  }

  if (host === 'antigravity' || host === 'claude-code') {
    const raw = readStdinSync();
    const hookType =
      eventName === 'session-start' || eventName === 'pre-tool-use' || eventName === 'stop'
        ? eventName
        : 'pre-tool-use';
    const ev = parseAntigravityHookPayload(raw, hookType, cwd);
    ev.host = host;

    if (ev.continuationActive && ev.event === 'stop') {
      console.log(JSON.stringify({ decision: 'allow' }));
      return 0;
    }

    const res = evaluateTeamEvent(ev, { rules: BUILTIN_TEAM_RULES });
    console.log(JSON.stringify(formatAntigravityHookResponse(res)));
    return 0;
  }

  return 0;
}

export async function runCli(argv: string[], cwd = process.cwd()): Promise<number> {
  const { positional, flags } = parseFlags(argv);
  const command = positional[0];

  if (!command || command === 'help' || flags.help || flags.h) {
    printHelp();
    return 0;
  }
  if (flags.version || flags.v || command === 'version') {
    console.log(ENGINE_VERSION);
    return 0;
  }

  switch (command) {
    case 'init':
      return cmdInit(cwd, flags);
    case 'sync':
      return cmdSync(cwd);
    case 'join':
      return cmdJoin(cwd, flags);
    case 'uninstall':
      return cmdUninstall(cwd, flags);
    case 'status':
      return cmdStatus(cwd, flags);
    case 'rules':
      return cmdRules(cwd, flags);
    case 'check':
      return cmdCheck(cwd, flags);
    case 'ci':
      return cmdCi(cwd, flags);
    case 'waive':
      return cmdWaive(cwd, positional, flags);
    case 'doctor':
      return cmdDoctor(cwd, flags);
    case 'hook':
      return cmdHook(cwd, positional);
    case 'mcp':
      startTeamMcpStdioServer();
      return 0;
    default:
      console.error(`Unknown command "${command}". Run \`criterion-team --help\` for usage.`);
      return 1;
  }
}
