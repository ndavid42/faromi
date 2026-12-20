/**
 * Achievement progress that can be merged between devices and the server (Dave, 2026-12-20:
 * "achievements on server, yes"). Sets merge by union; counters are kept per device and merge
 * by taking each device's larger count, so the same progress never counts twice.
 */
export interface AchCounts {
  rummy: number;
  jokers: number;
  matches: number;
}

export interface AchProgress {
  /** Local dates (YYYY-MM-DD) with a finished round. */
  days: string[];
  roundTypesWon: number[];
  botsBeaten: string[];
  /** Device id -> that device's counters. */
  counts: Record<string, AchCounts>;
}

const MAX_DAYS = 400;
const MAX_DEVICES = 40;

export const emptyProgress = (): AchProgress => ({ days: [], roundTypesWon: [], botsBeaten: [], counts: {} });

const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.min(Math.floor(x), 1e6) : 0);

/** Cleans progress from an untrusted source (the server's request body, old storage). */
export function cleanProgress(raw: unknown): AchProgress {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof AchProgress, unknown>>;
  const arr = (x: unknown) => (Array.isArray(x) ? x : []);
  const counts: Record<string, AchCounts> = {};
  const c = p.counts && typeof p.counts === 'object' ? (p.counts as Record<string, Partial<AchCounts>>) : {};
  for (const [id, v] of Object.entries(c).slice(0, MAX_DEVICES))
    if (/^[A-Za-z0-9]{1,24}$/.test(id) && v && typeof v === 'object') counts[id] = { rummy: num(v.rummy), jokers: num(v.jokers), matches: num(v.matches) };
  return {
    days: [...new Set(arr(p.days).filter((d): d is string => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d)))].sort().slice(-MAX_DAYS),
    roundTypesWon: [...new Set(arr(p.roundTypesWon).filter((r): r is number => Number.isInteger(r) && r >= 1 && r <= 6))].sort(),
    botsBeaten: [...new Set(arr(p.botsBeaten).filter((b): b is string => typeof b === 'string' && /^[a-z]{1,16}$/.test(b)))].sort().slice(0, 40),
    counts,
  };
}

export function mergeProgress(a: AchProgress, b: AchProgress): AchProgress {
  const counts: Record<string, AchCounts> = { ...a.counts };
  for (const [id, v] of Object.entries(b.counts)) {
    const w = counts[id];
    counts[id] = w ? { rummy: Math.max(w.rummy, v.rummy), jokers: Math.max(w.jokers, v.jokers), matches: Math.max(w.matches, v.matches) } : v;
  }
  return cleanProgress({
    days: [...a.days, ...b.days],
    roundTypesWon: [...a.roundTypesWon, ...b.roundTypesWon],
    botsBeaten: [...a.botsBeaten, ...b.botsBeaten],
    counts,
  });
}

export function progressTotals(p: AchProgress): AchCounts {
  const t = { rummy: 0, jokers: 0, matches: 0 };
  for (const v of Object.values(p.counts)) {
    t.rummy += v.rummy;
    t.jokers += v.jokers;
    t.matches += v.matches;
  }
  return t;
}
