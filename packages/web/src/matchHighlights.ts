import type { RoundResult } from '@faromi/engine';

/** One line of the match-over highlights: what, who, how much, in which round (1-based). */
export interface Highlight {
  key: 'robber' | 'fastest' | 'bestRound' | 'rummies' | 'jokers' | 'unlucky';
  seats: number[];
  value: number;
  round?: number;
  /** For 'robber': how many robberies brought those points. */
  count?: number;
}

/**
 * The moments of a match worth a line on the match-over screen. Rounds saved before the engine
 * kept robbery and cycle details simply add nothing to those lines.
 */
export function matchHighlights(results: RoundResult[], players: number): Highlight[] {
  const out: Highlight[] = [];
  // Fastest way out: the earliest cycle a round was won in.
  let fast: Highlight | null = null;
  results.forEach((r, ri) => {
    if (r.winner === null || r.cycle === undefined) return;
    if (!fast || r.cycle < fast.value) fast = { key: 'fastest', seats: [r.winner], value: r.cycle, round: ri + 1 };
  });
  if (fast) out.push(fast);
  // Best single round score.
  let top: Highlight | null = null;
  results.forEach((r, ri) =>
    r.scores.forEach((sc, seat) => {
      if (!top || sc.total > top.value) top = { key: 'bestRound', seats: [seat], value: sc.total, round: ri + 1 };
    }),
  );
  if (top) out.push(top);
  const perSeat = (f: (r: RoundResult, seat: number) => number) => Array.from({ length: players }, (_, s) => results.reduce((n, r) => n + f(r, s), 0));
  const leaders = (counts: number[], min: number): { seats: number[]; value: number } | null => {
    const max = Math.max(...counts);
    if (max < min) return null;
    return { seats: counts.flatMap((c, s) => (c === max ? [s] : [])), value: max };
  };
  const rummies = leaders(perSeat((r, s) => (r.winner === s && (r.winType === 'rummy' || r.winType === 'superRummy') ? 1 : 0)), 1);
  if (rummies) out.push({ key: 'rummies', ...rummies });
  // A single robbery is worth at most 10, so the robber of the match is the one with most points robbed.
  const robPts = perSeat((r, s) => (r.robs?.[s] ?? []).reduce((a, b) => a + b, 0));
  const robber = leaders(robPts, 1);
  if (robber) out.unshift({ key: 'robber', ...robber, count: robber.seats.length === 1 ? perSeat((r, s) => r.robs?.[s]?.length ?? 0)[robber.seats[0]!] : undefined });
  const jokers = leaders(perSeat((r, s) => r.jokerSwaps?.[s] ?? 0), 2);
  if (jokers) out.push({ key: 'jokers', ...jokers });
  const unlucky = leaders(perSeat((r, s) => (r.scores[s]?.noMeld ? 1 : 0)), 2);
  if (unlucky) out.push({ key: 'unlucky', ...unlucky });
  return out;
}
