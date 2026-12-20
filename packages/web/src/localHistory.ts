import { type GameState, type PersonalStats, type RoundLog, personalStatsOf, roundLogs, standings } from '@faromi/engine';

export type { PersonalStats, RoundLog };

/** Matches played on this device (hot-seat and against bots), newest first. Kept in localStorage. */
export interface LocalMatch {
  ended: number;
  players: { name: string; bot: string | null; total: number; place: number; rounds?: RoundLog[] }[];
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
  const roundsOf = (seat: number): RoundLog[] => roundLogs(game.roundResults, game.settings, seat);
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

/** A human player's statistics over this device's recorded rounds, or null when none are recorded. */
export function personalStats(list: LocalMatch[], name: string): PersonalStats | null {
  return personalStatsOf(list.flatMap((m) => m.players.filter((p) => !p.bot && p.name === name).flatMap((p) => p.rounds ?? [])));
}
