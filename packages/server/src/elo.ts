/**
 * Pairwise ELO for a match of 2 to 4 players: every pair is a duel decided by the final
 * match totals, and each rating moves by K/(N-1) times the sum of (result - expected).
 */

export const START_RATING = 1500;
/** K is 40 for a player's first 20 rated matches, then 24. */
export const kFactor = (ratedGames: number) => (ratedGames < 20 ? 40 : 24);
/** Bots have fixed ratings that never move. */
export const BOT_RATINGS: Record<string, number> = { easy: 1100, normal: 1400, hard: 1700 };

export interface Rated {
  rating: number;
  ratedGames: number;
  /** Bots: rating used for the others, but never changed. */
  fixed?: boolean;
  /** Left the match: counts as last, below everyone else. */
  forfeit?: boolean;
}

export const expected = (ra: number, rb: number) => 1 / (1 + 10 ** ((rb - ra) / 400));

/** New ratings, in the same order. A forfeit is below everyone; two forfeits tie. */
export function rateMatch(players: Rated[], totals: number[]): number[] {
  const n = players.length;
  const score = (a: number, b: number): number => {
    const fa = !!players[a]!.forfeit;
    const fb = !!players[b]!.forfeit;
    if (fa !== fb) return fa ? 0 : 1;
    if (fa && fb) return 0.5;
    return totals[a]! > totals[b]! ? 1 : totals[a]! < totals[b]! ? 0 : 0.5;
  };
  return players.map((p, a) => {
    if (p.fixed) return p.rating;
    let sum = 0;
    for (let b = 0; b < n; b++) if (b !== a) sum += score(a, b) - expected(p.rating, players[b]!.rating);
    return p.rating + (kFactor(p.ratedGames) / (n - 1)) * sum;
  });
}
