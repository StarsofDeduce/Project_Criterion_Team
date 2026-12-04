import fs from 'node:fs';
import type { EvaluationResult } from '@criterion-team/engine';
import { renderPrCommentMarkdown } from './comment.js';

function escapeGhaValue(value: string): string {
  return value.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

export function formatGitHubAnnotations(result: EvaluationResult): string[] {
  const output: string[] = [];

  for (const finding of result.findings) {
    const level =
      finding.action === 'block'
        ? 'error'
        : finding.action === 'ask'
          ? 'warning'
          : 'notice';

    const loc = finding.locations[0];
    const props: string[] = [`title=${escapeGhaValue(`${finding.ruleId}${finding.locked ? ' [LOCKED]' : ''}`)}`];
    if (loc?.file) props.push(`file=${escapeGhaValue(loc.file)}`);
    if (loc?.line) props.push(`line=${loc.line}`);

    const msg = escapeGhaValue(
      [finding.summary, finding.suggestion].filter(Boolean).join(' | '),
    );
    output.push(`::${level} ${props.join(',')}::${msg}`);
  }

  return output;
}

export function writeGitHubStepSummary(result: EvaluationResult, summaryPath = process.env.GITHUB_STEP_SUMMARY): boolean {
  if (!summaryPath) return false;
  fs.appendFileSync(summaryPath, `${renderPrCommentMarkdown(result)}\n\n`, 'utf8');
  return true;
}
