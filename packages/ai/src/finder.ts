/**
 * Meld finder: the best way to split a rack into runs and sets for a round.
 * It works on tile kinds (colour + number) with counts, so duplicates and
 * jokers are handled once, then maps the result back to real tile ids.
 */
import { type Color, type MeldSpec, type RoundNumber, type Tile, positionPoints, roundRules } from '@faromi/engine';

type Key = string; // e.g. "red7"

const keyOf = (color: Color, value: number): Key => `${color}${value}`;

interface Candidate {
  kind: 'run' | 'set';
  /** One key per slot, in order; for runs slot i is position start + i. */
  slots: Key[];
  /** Runs: the first position. */
  start: number;
  /** Sets: the colour each slot counts as. */
  colors: Color[];
  points: number;
}

export interface FindOptions {
  round: RoundNumber;
  colors: Color[];
  /** The first meld of the round: must include a run (and a set in rounds 2, 4, 6). */
  firstMeld: boolean;
  /** Tiles that must stay on the rack (usually 1, to discard). */
  keep: number;
  /** Safety cap on search nodes. */
  maxNodes?: number;
}

export interface FindResult {
  melds: MeldSpec[];
  /** Tiles used, jokers included. */
  used: number;
  points: number;
  /** Tile ids not used in any meld. */
  leftover: number[];
}

function candidates(round: RoundNumber, colors: Color[], present: Set<Key>): Candidate[] {
  const rules = roundRules(round);
  const out: Candidate[] = [];
  for (const color of colors) {
    for (let a = 1; a <= 14; a++) {
      for (let b = a + rules.minRun - 1; b <= 14; b++) {
        const slots: Key[] = [];
        let points = 0;
        for (let p = a; p <= b; p++) {
          slots.push(keyOf(color, p === 14 ? 1 : p));
          points += positionPoints(p);
        }
        if (slots.some((k) => present.has(k))) out.push({ kind: 'run', slots, start: a, colors: [], points });
      }
    }
  }
  if (rules.setsAllowed) {
    for (let v = 1; v <= 13; v++) {
      const subsets: Color[][] = [];
      if (round === 6) {
        for (const dup of colors) subsets.push([...colors, dup]);
      } else {
        const n = colors.length;
        for (let mask = 1; mask < 1 << n; mask++) {
          const sub = colors.filter((_, i) => mask & (1 << i));
          if (sub.length >= rules.minSet && sub.length <= rules.maxSet) subsets.push(sub);
        }
      }
      for (const sub of subsets) {
        const slots = sub.map((c) => keyOf(c, v));
        if (slots.some((k) => present.has(k))) out.push({ kind: 'set', slots, start: 0, colors: sub, points: sub.length * positionPoints(v) });
      }
    }
  }
  return out;
}

interface Chosen {
  cand: Candidate;
  /** Per slot: true when a joker fills it. */
  joker: boolean[];
}

/** Finds the melds that use the most tiles (then the most points), keeping `keep` tiles back. */
export function findMelds(rack: Tile[], opts: FindOptions): FindResult {
  const counts = new Map<Key, number>();
  for (const t of rack) if (!t.joker) counts.set(keyOf(t.color, t.value), (counts.get(keyOf(t.color, t.value)) ?? 0) + 1);
  let jokers = rack.filter((t) => t.joker).length;
  const keys = [...counts.keys()].sort();
  const cands = candidates(opts.round, opts.colors, new Set(keys));
  const byKey = new Map<Key, Candidate[]>();
  for (const c of cands) for (const k of new Set(c.slots)) byKey.set(k, [...(byKey.get(k) ?? []), c]);
  const rules = roundRules(opts.round);
  const limit = rack.length - opts.keep;
  const maxNodes = opts.maxNodes ?? 40000;

  let best: { chosen: Chosen[]; used: number; points: number } = { chosen: [], used: 0, points: 0 };
  let nodes = 0;
  const chosen: Chosen[] = [];
  let used = 0;
  let points = 0;
  let realLeft = rack.length - jokers;

  const valid = () => {
    if (!opts.firstMeld) return true;
    if (!chosen.some((c) => c.cand.kind === 'run')) return false;
    return !rules.firstMeldNeedsSet || chosen.some((c) => c.cand.kind === 'set');
  };

  const consider = () => {
    if (used > limit || !valid()) return;
    if (used > best.used || (used === best.used && points > best.points)) best = { chosen: chosen.slice(), used, points };
  };

  const dfs = (from: number) => {
    if (++nodes > maxNodes) return;
    consider();
    // Upper bound: every real tile left plus every joker.
    if (Math.min(limit, used + realLeft + jokers) < best.used) return;
    let i = from;
    while (i < keys.length && (counts.get(keys[i]!) ?? 0) === 0) i++;
    if (i >= keys.length) return;
    const key = keys[i]!;
    for (const cand of byKey.get(key) ?? []) {
      // Fill each slot with a real tile if one is left, else a joker.
      const take = new Map<Key, number>();
      const joker: boolean[] = [];
      let needJ = 0;
      let real = 0;
      for (const k of cand.slots) {
        const have = (counts.get(k) ?? 0) - (take.get(k) ?? 0);
        if (have > 0) {
          take.set(k, (take.get(k) ?? 0) + 1);
          joker.push(false);
          real++;
        } else {
          needJ++;
          joker.push(true);
        }
      }
      if (!take.has(key) || needJ > jokers || real === 0) continue;
      for (const [k, n] of take) counts.set(k, counts.get(k)! - n);
      jokers -= needJ;
      realLeft -= real;
      used += cand.slots.length;
      points += cand.points;
      chosen.push({ cand, joker });
      dfs(i);
      chosen.pop();
      points -= cand.points;
      used -= cand.slots.length;
      realLeft += real;
      jokers += needJ;
      for (const [k, n] of take) counts.set(k, counts.get(k)! + n);
    }
    // Leave one copy of this kind unused.
    counts.set(key, counts.get(key)! - 1);
    realLeft--;
    dfs(i);
    realLeft++;
    counts.set(key, counts.get(key)! + 1);
  };
  dfs(0);

  // Map kinds back to tile ids.
  const pool = new Map<Key, Tile[]>();
  for (const t of rack) if (!t.joker) pool.set(keyOf(t.color, t.value), [...(pool.get(keyOf(t.color, t.value)) ?? []), t]);
  const jokerTiles = rack.filter((t) => t.joker);
  const usedIds = new Set<number>();
  const melds: MeldSpec[] = best.chosen.map(({ cand, joker }) => {
    const ids = cand.slots.map((k, i) => {
      const tile = joker[i] ? jokerTiles.shift()! : pool.get(k)!.shift()!;
      usedIds.add(tile.id);
      return tile.id;
    });
    if (cand.kind === 'run') return { kind: 'run', cells: ids.map((tileId, i) => ({ tileId, pos: cand.start + i })) };
    return { kind: 'set', cells: ids.map((tileId, i) => ({ tileId, color: cand.colors[i]! })) };
  });
  return { melds, used: best.used, points: best.points, leftover: rack.filter((t) => !usedIds.has(t.id)).map((t) => t.id) };
}
