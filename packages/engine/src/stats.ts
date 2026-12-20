import type { GameState, RoundResult, WinType } from './game.js';

/** One round of one player, kept for the personal statistics. */
export interface RoundLog {
  /** Round type 1-6 (its first-meld requirement). */
  r: number;
  pts: number;
  won: WinType | null;
  noMeld: boolean;
  robs: number;
  robPts: number;
}

export interface RoundTypeStats {
  r: number;
  played: number;
  avg: number;
  wins: number;
  noMeld: number;
}

export interface PersonalStats {
  rounds: number;
  byRound: RoundTypeStats[];
  rummy: number;
  superRummy: number;
  robs: number;
  robPts: number;
}

/** A seat's rounds of a finished match, for the statistics. */
export function roundLogs(results: RoundResult[], settings: Pick<GameState['settings'], 'onlyRound'>, seat: number): RoundLog[] {
  return results.map((rr, i) => ({
    r: settings.onlyRound ?? i + 1,
    pts: rr.scores[seat]!.total,
    won: rr.winner === seat ? rr.winType : null,
    noMeld: rr.scores[seat]!.noMeld,
    robs: rr.robs?.[seat]?.length ?? 0,
    robPts: (rr.robs?.[seat] ?? []).reduce((a, b) => a + b, 0),
  }));
}

/** Statistics over a player's rounds, or null when there are none. */
export function personalStatsOf(all: RoundLog[]): PersonalStats | null {
  if (all.length === 0) return null;
  const byRound = [1, 2, 3, 4, 5, 6].map((r) => {
    const rs = all.filter((x) => x.r === r);
    return {
      r,
      played: rs.length,
      avg: rs.length ? Math.round(rs.reduce((a, x) => a + x.pts, 0) / rs.length) : 0,
      wins: rs.filter((x) => x.won).length,
      noMeld: rs.filter((x) => x.noMeld).length,
    };
  });
  return {
    rounds: all.length,
    byRound,
    rummy: all.filter((x) => x.won === 'rummy').length,
    superRummy: all.filter((x) => x.won === 'superRummy').length,
    robs: all.reduce((a, x) => a + x.robs, 0),
    robPts: all.reduce((a, x) => a + x.robPts, 0),
  };
}
