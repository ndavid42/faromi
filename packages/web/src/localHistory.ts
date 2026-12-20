import { type GameState, type WinType, standings } from '@faromi/engine';

/** Matches played on this device (hot-seat and against bots), newest first. Kept in localStorage. */
export interface LocalMatch {
  ended: number;
  players: { name: string; bot: string | null; total: number; place: number; rounds?: RoundLog[] }[];
}

/** One round of one player, kept for the personal statistics (matches recorded since the statistics were added). */
export interface RoundLog {
  /** Round type 1-6 (its first-meld requirement). */
  r: number;
  pts: number;
  won: WinType | null;
  noMeld: boolean;
  robs: number;
  robPts: number;
}

const KEY = 'faromi-local-history';
const MAX = 50;

export function localHistory(): LocalMatch[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as LocalMatch[];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function recordLocalMatch(names: string[], bots: (string | null)[], game: GameState): void {
  const roundsOf = (seat: number): RoundLog[] =>
    game.roundResults.map((rr, i) => ({
      r: game.settings.onlyRound ?? i + 1,
      pts: rr.scores[seat]!.total,
      won: rr.winner === seat ? rr.winType : null,
      noMeld: rr.scores[seat]!.noMeld,
      robs: rr.robs?.[seat]?.length ?? 0,
      robPts: (rr.robs?.[seat] ?? []).reduce((a, b) => a + b, 0),
    }));
  const players = standings(game).map((r) => ({
    name: names[r.seat]!,
    bot: bots[r.seat] ?? null,
    total: r.total,
    place: r.place,
    ...(bots[r.seat] ? {} : { rounds: roundsOf(r.seat) }),
  }));
  const list = [{ ended: Date.now(), players }, ...localHistory()].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // storage full or blocked: the match just isn't remembered
  }
}

/** Wins and matches per human name over the device's history (bots left out), best first. */
export function localTable(list: LocalMatch[]): { name: string; matches: number; wins: number; podiums: number; best: number }[] {
  const by = new Map<string, { name: string; matches: number; wins: number; podiums: number; best: number }>();
  for (const m of list)
    for (const p of m.players) {
      if (p.bot) continue;
      const r = by.get(p.name) ?? { name: p.name, matches: 0, wins: 0, podiums: 0, best: -Infinity };
      r.matches++;
      if (p.place === 1) r.wins++;
      if (p.place <= 3) r.podiums++;
      r.best = Math.max(r.best, p.total);
      by.set(p.name, r);
    }
  return [...by.values()].sort((a, b) => b.wins - a.wins || b.wins / b.matches - a.wins / a.matches || b.best - a.best);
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

/** A human player's statistics over this device's recorded rounds, or null when none are recorded. */
export function personalStats(list: LocalMatch[], name: string): PersonalStats | null {
  const all = list.flatMap((m) => m.players.filter((p) => !p.bot && p.name === name).flatMap((p) => p.rounds ?? []));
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
