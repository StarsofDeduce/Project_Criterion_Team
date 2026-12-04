import type { EvaluationResult } from '@criterion-team/engine';

export const STICKY_COMMENT_MARKER = '<!-- criterion-team-gate -->';

function decisionBadge(decision: EvaluationResult['decision']): string {
  switch (decision) {
    case 'allow':
      return '✅ **PASS**';
    case 'nudge':
      return '💡 **PASS WITH ADVISORIES**';
    case 'ask':
      return '⚠️ **REVIEW REQUIRED**';
    case 'block':
      return '🛑 **BLOCKED**';
  }
}

export function renderPrCommentMarkdown(result: EvaluationResult): string {
  const lines: string[] = [
    STICKY_COMMENT_MARKER,
    `## Project Criterion Team Gate — ${decisionBadge(result.decision)}`,
    '',
    `| Team | Plane | Stage | Effective Tier | Risk | Blocked | Advisories | Waived | Time |`,
    `| :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: |`,
    `| \`${result.effective.policy.team}\` | \`${result.plane}\` | \`${result.stage}\` | \`${result.resolvedTier}\` | \`${result.risk.level}\` (${result.risk.score}) | **${result.auditEvent.blockedCount}** | ${result.auditEvent.warnedCount} | ${result.auditEvent.waivedCount} | ${result.elapsedMs}ms |`,
    '',
  ];

  if (result.findings.length === 0) {
    lines.push('All team engineering standards passed with zero active findings.');
  } else {
    lines.push('### Findings');
    lines.push('');
    lines.push('| Action | Rule | Summary | Location |');
    lines.push('| :--- | :--- | :--- | :--- |');
    for (const f of result.findings) {
      const lockIcon = f.locked ? ' 🔒' : '';
      const loc = f.locations[0]
        ? `\`${f.locations[0].file}${f.locations[0].line ? `:${f.locations[0].line}` : ''}\``
        : '—';
      const safeSummary = f.summary.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
      lines.push(`| \`${f.action.toUpperCase()}\` | \`${f.ruleId}\`${lockIcon} | ${safeSummary} | ${loc} |`);
    }

    const detailed = result.findings.filter((f) => f.detail || f.suggestion);
    if (detailed.length > 0) {
      lines.push('');
      lines.push('<details>');
      lines.push('<summary>Remediation Details</summary>');
      lines.push('');
      for (const f of detailed) {
        lines.push(`#### \`${f.ruleId}\` (${f.action})`);
        if (f.detail) lines.push(f.detail);
        if (f.suggestion) lines.push(`> **Next step**: ${f.suggestion}`);
        lines.push('');
      }
      lines.push('</details>');
    }
  }

  if (result.wokenSkills.length > 0) {
    lines.push('');
    lines.push('### Recommended Team Micro-Skills');
    for (const s of result.wokenSkills) {
      const scope = s.files.length > 0 ? ` — scope: ${s.files.map((f) => `\`${f}\``).join(', ')}` : '';
      lines.push(`- \`${s.skill}\` (triggered by \`${s.ruleId}\`${scope})`);
    }
  }

  if (result.waivedFindings.length > 0) {
    lines.push('');
    lines.push('### Active Team Waivers Applied');
    for (const w of result.waivedFindings) {
      lines.push(
        `- \`${w.waiver.id}\` waived \`${w.finding.ruleId}\` (approved by \`${w.waiver.approvedBy}\`, issue \`${w.waiver.issue}\`, expires \`${w.waiver.expiresAt}\`): ${w.waiver.reason}`,
      );
    }
  }

  lines.push('');
  lines.push('_Generated deterministically by [Project_Criterion_Team](https://github.com/StarsofDeduce/Project_Criterion_Team) (0-token fast-path)._');

  return lines.join('\n');
}

export async function upsertGitHubPrComment(options: {
  token: string;
  repository: string;
  prNumber: number;
  body: string;
  apiBaseUrl?: string;
}): Promise<{ action: 'created' | 'updated'; commentId?: number }> {
  const apiBase = (options.apiBaseUrl ?? process.env.GITHUB_API_URL ?? 'https://api.github.com').replace(/\/$/, '');
  const headers = {
    Authorization: `Bearer ${options.token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'project-criterion-team',
  };

  const listUrl = `${apiBase}/repos/${options.repository}/issues/${options.prNumber}/comments?per_page=100`;
  const listRes = await fetch(listUrl, { headers });
  if (!listRes.ok) {
    throw new Error(`GitHub list comments failed (${listRes.status}): ${await listRes.text()}`);
  }

  const comments = (await listRes.json()) as Array<{ id: number; body?: string }>;
  const existing = comments.find((c) => typeof c.body === 'string' && c.body.includes(STICKY_COMMENT_MARKER));

  if (existing) {
    const patchUrl = `${apiBase}/repos/${options.repository}/issues/comments/${existing.id}`;
    const patchRes = await fetch(patchUrl, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ body: options.body }),
    });
    if (!patchRes.ok) {
      throw new Error(`GitHub update comment failed (${patchRes.status}): ${await patchRes.text()}`);
    }
    return { action: 'updated', commentId: existing.id };
  }

  const createUrl = `${apiBase}/repos/${options.repository}/issues/${options.prNumber}/comments`;
  const createRes = await fetch(createUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ body: options.body }),
  });
  if (!createRes.ok) {
    throw new Error(`GitHub create comment failed (${createRes.status}): ${await createRes.text()}`);
  }
  const created = (await createRes.json()) as { id?: number };
  return { action: 'created', commentId: created.id };
}
