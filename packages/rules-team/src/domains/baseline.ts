import type { FindingLocation, RuleDefinition } from '@criterion-team/engine';

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'AWS Access Key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: 'GitHub Token', regex: /\bgh[pousr]_[A-Za-z0-9_]{24,}\b/ },
  { label: 'Private Key PEM', regex: /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { label: 'API Key Assignment', regex: /\b(sk-[A-Za-z0-9]{20,}|sk-ant-[A-Za-z0-9_-]{20,})\b/ },
  { label: 'Hardcoded Secret Credential', regex: /(?:api_key|secret_key|password|passwd|private_token)\s*[:=]\s*['"][A-Za-z0-9_\-+/=.]{16,}['"]/i },
];

const HIGH_RISK_SINK_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Dynamic eval()', regex: /\beval\s*\(/ },
  { label: 'new Function()', regex: /\bnew\s+Function\s*\(/ },
  { label: 'Unsafe innerHTML/dangerouslySetInnerHTML', regex: /(dangerouslySetInnerHTML|\.innerHTML\s*=)/ },
  { label: 'Shell injection risk (shell=True)', regex: /subprocess\.[A-Za-z_]+\([^)]*shell\s*=\s*True/ },
  { label: 'Template interpolation in exec/execSync', regex: /\bexec(?:Sync)?\s*\(\s*`[^`]*\$\{/ },
  { label: 'Raw SQL string interpolation', regex: /\b(?:SELECT|INSERT|UPDATE|DELETE)\b[^'"`]*\$\{/i },
];

const DESTRUCTIVE_CMD_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Recursive root/home delete', regex: /\brm\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\s+(\/|~|\$HOME|\*)\b/ },
  { label: 'Force push to protected branch', regex: /\bgit\s+push\b.*(?:--force|-f)\b.*\b(main|master|production)\b/i },
  { label: 'Hard git reset', regex: /\bgit\s+reset\s+--hard\b/ },
  { label: 'SQL DROP DATABASE/TABLE', regex: /\bDROP\s+(DATABASE|TABLE)\b/i },
  { label: 'Skip Git hooks (--no-verify)', regex: /\bgit\s+(commit|push)\b.*--no-verify\b/ },
];

export const BASELINE_RULES: RuleDefinition[] = [
  {
    id: 'git-sync/protected-branch',
    domain: 'git-sync',
    title: 'Protected Branch Guard',
    description: 'Prevent direct commits or pushes to protected branches; use a feature branch and Pull Request.',
    planes: ['local'],
    events: ['pre_tool_use', 'git_pre_commit', 'git_pre_push'],
    minTier: 'chill',
    defaultAction: 'block',
    check(ctx) {
      if (!ctx.git.isRepo || !ctx.git.isProtectedBranch) return null;
      if (ctx.event.event === 'pre_tool_use') {
        const cmd = ctx.event.command ?? '';
        if (!/\bgit\s+(commit|push)\b/.test(cmd)) return null;
      }
      return {
        triggered: true,
        summary: `Direct commit/push on protected branch "${ctx.git.branch}" is blocked by team policy.`,
        suggestion: 'Create a feature branch (e.g. git checkout -b feat/your-change) and open a Pull Request.',
      };
    },
  },
  {
    id: 'git-sync/remote-behind',
    domain: 'git-sync',
    title: 'Remote Sync Behind Check',
    description: 'Warn when the local branch is behind its upstream tracking branch.',
    planes: ['local'],
    events: ['session_start', 'git_pre_push', 'manual_check'],
    minTier: 'chill',
    defaultAction: 'nudge',
    check(ctx) {
      if (!ctx.git.isRepo || ctx.git.behind <= 0) return null;
      return {
        triggered: true,
        summary: `Branch "${ctx.git.branch}" is behind "${ctx.git.upstream}" by ${ctx.git.behind} commit(s).`,
        suggestion: 'Run `git pull --rebase` before continuing or pushing to avoid merge conflicts.',
      };
    },
  },
  {
    id: 'security/secret-leak',
    domain: 'security',
    title: 'Secret & Credential Leak Guard',
    description: 'Block hardcoded secrets, API tokens, and private keys in staged or PR diffs.',
    planes: ['local', 'ci'],
    events: ['git_pre_commit', 'git_pre_push', 'pr_gate', 'manual_check'],
    minTier: 'chill',
    defaultAction: 'block',
    check(ctx) {
      const hits: Array<{ label: string; file: string; line: number }> = [];
      for (const added of ctx.git.addedLines) {
        // Ignore obvious test placeholders
        if (/(EXAMPLE|PLACEHOLDER|DUMMY|FAKE_KEY|REDACTED)/i.test(added.content)) {
          continue;
        }
        for (const pat of SECRET_PATTERNS) {
          if (pat.regex.test(added.content)) {
            hits.push({ label: pat.label, file: added.file, line: added.line });
            break;
          }
        }
      }
      if (hits.length === 0) return null;

      const affectedFiles = [...new Set(hits.map((h) => h.file))];
      const locations: FindingLocation[] = hits.slice(0, 20).map((h) => ({
        file: h.file,
        line: h.line,
      }));
      const labels = [...new Set(hits.map((h) => h.label))].join(', ');
      return {
        triggered: true,
        summary: `Potential secret detected (${labels}) across ${hits.length} added line(s).`,
        detail: hits
          .slice(0, 5)
          .map((h) => `- ${h.file}:${h.line} (${h.label})`)
          .join('\n'),
        suggestion: 'Remove the secret from code, rotate it immediately if already exposed, and inject via environment secrets.',
        skillToWake: 'criterion-team-security-gate',
        affectedFiles,
        locations,
      };
    },
  },
  {
    id: 'security/high-risk-sink',
    domain: 'security',
    title: 'High-Risk Security Sink Scan',
    description: 'Detect dangerous execution/XSS/SQL injection sinks introduced in added diff lines.',
    planes: ['local', 'ci'],
    events: ['git_pre_commit', 'git_pre_push', 'pr_gate', 'manual_check'],
    minTier: 'standard',
    defaultAction: 'ask',
    check(ctx) {
      const hits: Array<{ label: string; file: string; line: number }> = [];
      for (const added of ctx.git.addedLines) {
        if (/\.(test|spec)\.[jt]sx?$/.test(added.file) || added.file.endsWith('.md')) continue;
        for (const pat of HIGH_RISK_SINK_PATTERNS) {
          if (pat.regex.test(added.content)) {
            hits.push({ label: pat.label, file: added.file, line: added.line });
            break;
          }
        }
      }
      if (hits.length === 0) return null;

      const affectedFiles = [...new Set(hits.map((h) => h.file))];
      return {
        triggered: true,
        action: ctx.risk.level === 'critical' || ctx.risk.sensitiveFiles.length > 0 ? 'block' : 'ask',
        summary: `Detected ${hits.length} high-risk sink(s): ${[...new Set(hits.map((h) => h.label))].join(', ')}.`,
        detail: hits.slice(0, 8).map((h) => `- ${h.file}:${h.line} (${h.label})`).join('\n'),
        suggestion: 'Replace with parameterized queries / safe APIs (execFile, sanitized rendering) and run security review.',
        skillToWake: 'criterion-team-security-gate',
        affectedFiles,
        locations: hits.slice(0, 20).map((h) => ({ file: h.file, line: h.line })),
      };
    },
  },
  {
    id: 'scope-guard/destructive-command',
    domain: 'scope-guard',
    title: 'Destructive & Hook-Bypass Command Guard',
    description: 'Block destructive shell operations and --no-verify hook bypass attempts.',
    planes: ['local'],
    events: ['pre_tool_use'],
    minTier: 'chill',
    defaultAction: 'block',
    check(ctx) {
      const cmd = ctx.event.command ?? '';
      if (!cmd.trim()) return null;
      for (const pat of DESTRUCTIVE_CMD_PATTERNS) {
        if (pat.regex.test(cmd)) {
          return {
            triggered: true,
            summary: `Blocked dangerous command (${pat.label}): ${cmd.slice(0, 100)}`,
            suggestion: 'Avoid destructive commands or --no-verify bypasses. Use a reviewed waiver if an exception is genuinely required.',
          };
        }
      }
      return null;
    },
  },
  {
    id: 'scope-guard/large-diff',
    domain: 'scope-guard',
    title: 'PR / Diff Size Guard',
    description: 'Warn on large PRs and block excessively huge diffs unless waived.',
    planes: ['local', 'ci'],
    events: ['git_pre_push', 'pr_gate', 'manual_check'],
    minTier: 'standard',
    defaultAction: 'nudge',
    check(ctx) {
      const total = ctx.risk.changedLines;
      const { maxChangedLinesSoft, maxChangedLinesHard } = ctx.effective.policy.prPolicy;
      if (total < maxChangedLinesSoft) return null;

      const exceedsHard = total >= maxChangedLinesHard;
      return {
        triggered: true,
        action: exceedsHard ? 'block' : 'nudge',
        summary: exceedsHard
          ? `Diff size (${total} lines) exceeds team hard limit (${maxChangedLinesHard} lines).`
          : `Diff size (${total} lines) exceeds team soft threshold (${maxChangedLinesSoft} lines).`,
        suggestion: 'Split into smaller, reviewable PRs or add a time-boxed waiver in .criterion/waivers.yaml for generated code.',
        skillToWake: 'criterion-team-pr-review',
        affectedFiles: ctx.git.changedFiles,
      };
    },
  },
  {
    id: 'delivery/commit-message-spec',
    domain: 'delivery',
    title: 'Team Commit Message Specification',
    description: 'Enforce conventional commits, length bounds, and optional scope/issue references.',
    planes: ['local'],
    events: ['git_commit_msg', 'pre_tool_use'],
    minTier: 'standard',
    defaultAction: 'block',
    check(ctx) {
      let msg = ctx.event.commitMessage?.trim() ?? '';
      if (!msg && ctx.event.command) {
        const match = /\bgit\s+commit\b.*?-m\s+["']([^"']+)["']/.exec(ctx.event.command);
        if (match) msg = match[1]!.trim();
      }
      if (!msg) return null;
      if (/^Merge\s+(branch|pull request)\b/i.test(msg)) return null;

      const subject = msg.split(/\r?\n/)[0]!.trim();
      const style = ctx.effective.policy.commitStyle;
      const errors: string[] = [];

      if (subject.length < style.minSubjectLength) {
        errors.push(`subject too short (${subject.length} < ${style.minSubjectLength})`);
      }
      if (subject.length > style.maxSubjectLength) {
        errors.push(`subject too long (${subject.length} > ${style.maxSubjectLength})`);
      }

      if (style.convention === 'conventional') {
        const typesPattern = style.allowedTypes.join('|');
        const scopePattern = style.requireScope ? '\\([a-z0-9._/-]+\\)' : '(?:\\([a-z0-9._/-]+\\))?';
        const rx = new RegExp(`^(${typesPattern})${scopePattern}!?:\\s+.+`);
        if (!rx.test(subject)) {
          errors.push(
            `must match conventional format "${style.requireScope ? 'type(scope): description' : 'type(scope?): description'}"`,
          );
        }
      }

      if (style.requireIssueRef) {
        const issueRx = new RegExp(style.issuePattern);
        if (!issueRx.test(msg)) {
          errors.push(`missing required issue reference matching ${style.issuePattern}`);
        }
      }

      if (errors.length === 0) return null;
      return {
        triggered: true,
        summary: `Commit message violates team spec: ${errors.join('; ')}.`,
        suggestion: 'Example: feat(auth): enforce PKCE verification (#123)',
      };
    },
  },
  {
    id: 'delivery/branch-naming',
    domain: 'delivery',
    title: 'Team Branch Naming Convention',
    description: 'Ensure working branches match the team branch naming regex.',
    planes: ['local', 'ci'],
    events: ['git_pre_push', 'pr_gate'],
    minTier: 'standard',
    defaultAction: 'nudge',
    check(ctx) {
      const branch = ctx.pr?.headRef || ctx.git.branch;
      if (!branch || branch === 'HEAD' || ctx.git.isProtectedBranch) return null;
      const rx = new RegExp(ctx.effective.policy.branchNamePattern);
      if (rx.test(branch)) return null;
      return {
        triggered: true,
        summary: `Branch name "${branch}" does not match team pattern: ${ctx.effective.policy.branchNamePattern}.`,
        suggestion: 'Use a standard prefix such as feat/<slug>, fix/<slug>, or chore/<slug>.',
      };
    },
  },
];
