import fs from 'node:fs';
import type { PrMetadata } from './types.js';

interface GitHubPullRequestEvent {
  pull_request?: {
    number?: number;
    title?: string;
    body?: string | null;
    draft?: boolean;
    user?: { login?: string };
    base?: { ref?: string };
    head?: { ref?: string };
    labels?: Array<{ name?: string }>;
  };
  repository?: {
    full_name?: string;
  };
}

export function loadPrMetadataFromEnvironment(overrides?: Partial<PrMetadata>): PrMetadata | undefined {
  let base: PrMetadata | undefined;

  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (eventPath && fs.existsSync(eventPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(eventPath, 'utf8')) as GitHubPullRequestEvent;
      if (raw.pull_request) {
        base = {
          number: raw.pull_request.number,
          title: raw.pull_request.title ?? '',
          body: raw.pull_request.body ?? '',
          author: raw.pull_request.user?.login,
          baseRef: raw.pull_request.base?.ref,
          headRef: raw.pull_request.head?.ref,
          labels: (raw.pull_request.labels ?? [])
            .map((l) => l.name ?? '')
            .filter(Boolean),
          draft: raw.pull_request.draft,
          repository: raw.repository?.full_name ?? process.env.GITHUB_REPOSITORY,
        };
      }
    } catch {
      // Fall back to overrides/env
    }
  }

  if (!base && !overrides && !process.env.CRITERION_PR_TITLE) {
    return undefined;
  }

  return {
    number: overrides?.number ?? base?.number,
    title: overrides?.title ?? base?.title ?? process.env.CRITERION_PR_TITLE ?? '',
    body: overrides?.body ?? base?.body ?? process.env.CRITERION_PR_BODY ?? '',
    author: overrides?.author ?? base?.author ?? process.env.GITHUB_ACTOR,
    baseRef: overrides?.baseRef ?? base?.baseRef ?? process.env.GITHUB_BASE_REF,
    headRef: overrides?.headRef ?? base?.headRef ?? process.env.GITHUB_HEAD_REF,
    labels: overrides?.labels ?? base?.labels ?? [],
    draft: overrides?.draft ?? base?.draft,
    repository: overrides?.repository ?? base?.repository ?? process.env.GITHUB_REPOSITORY,
  };
}
