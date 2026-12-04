export interface ReentrancyCheck {
  isLoop: boolean;
  depth: number;
  chain: string[];
  reason?: string;
}

export function checkHookReentrancy(
  eventLabel: string,
  maxDepth = 4,
): ReentrancyCheck {
  const rawDepth = Number.parseInt(process.env.CRITERION_TEAM_HOOK_DEPTH ?? '0', 10);
  const depth = Number.isNaN(rawDepth) ? 0 : rawDepth;
  const chain = (process.env.CRITERION_TEAM_CALL_CHAIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (depth >= maxDepth) {
    return {
      isLoop: true,
      depth,
      chain,
      reason: `Hook reentrancy depth (${depth}) reached limit (${maxDepth}). Breaking recursive loop.`,
    };
  }

  if (chain.includes(eventLabel)) {
    return {
      isLoop: true,
      depth,
      chain,
      reason: `Circular hook chain detected: ${[...chain, eventLabel].join(' -> ')}.`,
    };
  }

  return {
    isLoop: false,
    depth: depth + 1,
    chain: [...chain, eventLabel],
  };
}
