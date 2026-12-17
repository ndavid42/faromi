/**
 * Helpers that turn a handful of tiles into meld specs, so a player (or the AI)
 * only has to pick tiles: positions of runs and jokers' colours are worked out.
 * They return null when the tiles cannot form what was asked; the referee in
 * game.ts still checks every move.
 */
import type { CellSpec } from './game.js';
import { type Meld, type RoundNumber, type RunSpec, type SetSpec, duplicatedColor } from './melds.js';
import type { Color, Tile } from './tiles.js';

/** Each real 1 can stand at position 1 or 14 (after 13); try every way. */
function onePositions(ones: number): number[][] {
  if (ones === 0) return [[]];
  const rest = onePositions(ones - 1);
  return [...rest.map((r) => [1, ...r]), ...rest.map((r) => [14, ...r])];
}

/** Places jokers in gaps first, then above the top, then below the bottom (or below first with preferLow). */
function placeJokers(real: number[], jokers: number, preferLow: boolean): number[] | null {
  const min = Math.min(...real);
  const max = Math.max(...real);
  const used = new Set(real);
  const out: number[] = [];
  for (let p = min; p <= max; p++) if (!used.has(p)) out.push(p);
  if (out.length > jokers) return null;
  let lo = min;
  let hi = max;
  while (out.length < jokers) {
    const canUp = hi < 14;
    const canDown = lo > 1;
    if (!canUp && !canDown) return null;
    if ((preferLow && canDown) || !canUp) out.push(--lo);
    else out.push(++hi);
  }
  return out;
}

/** Arranges tiles into a run, or null if they cannot make one. */
export function arrangeRun(tiles: Tile[], preferLow = false): RunSpec | null {
  const real = tiles.filter((t) => !t.joker);
  const jokers = tiles.filter((t) => t.joker);
  if (real.length === 0) return null;
  const color = real[0]!.color;
  if (real.some((t) => t.color !== color)) return null;
  const ones = real.filter((t) => t.value === 1);
  const others = real.filter((t) => t.value !== 1);
  for (const onePos of onePositions(ones.length)) {
    const positions = [...others.map((t) => t.value), ...onePos];
    if (new Set(positions).size !== positions.length) continue;
    const jokerPos = placeJokers(positions, jokers.length, preferLow);
    if (!jokerPos) continue;
    const all = [...positions, ...jokerPos].sort((a, b) => a - b);
    if (all[all.length - 1]! - all[0]! + 1 !== all.length) continue;
    const cells = [
      ...others.map((t) => ({ tileId: t.id, pos: t.value })),
      ...ones.map((t, i) => ({ tileId: t.id, pos: onePos[i]! })),
      ...jokers.map((t, i) => ({ tileId: t.id, pos: jokerPos[i]! })),
    ].sort((a, b) => a.pos - b.pos);
    return { kind: 'run', cells };
  }
  return null;
}

/** Arranges tiles into a set; jokers take the missing colours. */
export function arrangeSet(tiles: Tile[], colors: Color[], round: RoundNumber): SetSpec | null {
  const real = tiles.filter((t) => !t.joker);
  const jokers = tiles.filter((t) => t.joker);
  if (real.length === 0) return null;
  const value = real[0]!.value;
  if (real.some((t) => t.value !== value)) return null;
  const present = real.map((t) => t.color);
  const missing = colors.filter((c) => !present.includes(c));
  const hasDouble = new Set(present).size !== present.length;
  const jokerColors: Color[] = [];
  for (let i = 0; i < jokers.length; i++) {
    const next = missing[i];
    if (next) jokerColors.push(next);
    else if (round === 6 && !hasDouble && i === missing.length) jokerColors.push(colors[0]!);
    else return null;
  }
  return {
    kind: 'set',
    cells: [...real.map((t) => ({ tileId: t.id, color: t.color })), ...jokers.map((t, i) => ({ tileId: t.id, color: jokerColors[i]! }))],
  };
}

/**
 * Where tiles go when added to a meld's ends (own meld extension), or null when they don't fit:
 * a run takes tiles of its colour just beyond its ends (gaps only filled by jokers), a set takes
 * tiles of its value in colours it lacks (in round 6 one colour may be there twice).
 * preferLow: jokers that only lengthen a run go before its first tile instead of after its last.
 */
export function extensionCells(meld: Meld, tiles: Tile[], colors: Color[], preferLow = false, round?: RoundNumber): CellSpec[] | null {
  if (meld.kind === 'set') {
    const present = meld.cells.map((c) => c.color);
    const real = tiles.filter((t) => !t.joker);
    if (real.some((t) => t.value !== meld.value)) return null;
    const all = [...present, ...real.map((t) => t.color)];
    const counts = new Map<Color, number>();
    for (const c of all) counts.set(c, (counts.get(c) ?? 0) + 1);
    const doubles = [...counts.values()].filter((n) => n > 1);
    const doubleOk = round === 6 ? doubles.length <= 1 && doubles.every((n) => n === 2) : doubles.length === 0;
    if (!doubleOk) return null;
    const missing = colors.filter((c) => !all.includes(c));
    let k = 0;
    const out: CellSpec[] = [];
    for (const t of tiles) {
      if (t.joker) {
        const c = missing[k++];
        if (!c) return null;
        out.push({ tileId: t.id, color: c });
      } else out.push({ tileId: t.id, color: t.color });
    }
    return out;
  }
  const min = meld.cells[0]!.pos;
  const max = meld.cells[meld.cells.length - 1]!.pos;
  const real = tiles.filter((t) => !t.joker);
  const jokers = tiles.filter((t) => t.joker);
  if (real.some((t) => t.color !== meld.color)) return null;
  const cells: CellSpec[] = real.map((t) => ({ tileId: t.id, pos: t.value === 1 && max >= 12 ? 14 : t.value }));
  const posList = cells.map((c) => c.pos!);
  // Only beyond the ends, each place once.
  if (posList.some((p) => p >= min && p <= max) || new Set(posList).size !== posList.length) return null;
  const above = posList.filter((p) => p > max);
  const below = posList.filter((p) => p < min);
  const free: number[] = [];
  if (above.length) for (let p = max + 1; p < Math.max(...above); p++) if (!above.includes(p)) free.push(p);
  if (below.length) for (let p = min - 1; p > Math.min(...below); p--) if (!below.includes(p)) free.push(p);
  let hi = Math.max(max, ...above);
  let lo = Math.min(min, ...below);
  while (free.length < jokers.length) {
    if (preferLow && lo > 1) free.push(--lo);
    else if (hi < 14) free.push(++hi);
    else if (lo > 1) free.push(--lo);
    else return null;
  }
  if (free.length > jokers.length) return null;
  return [...cells, ...jokers.map((t, i) => ({ tileId: t.id, pos: free[i]! }))];
}

/** Where a robber's tile goes: an end of a run, or the colour it adds to a set. */
export function robCell(meld: Meld, tile: Tile, colors: Color[], round: RoundNumber): CellSpec | null {
  if (meld.kind === 'run') {
    const min = meld.cells[0]!.pos;
    const max = meld.cells[meld.cells.length - 1]!.pos;
    if (tile.joker) {
      if (max < 14) return { tileId: tile.id, pos: max + 1 };
      if (min > 1) return { tileId: tile.id, pos: min - 1 };
      return null;
    }
    if (tile.color !== meld.color) return null;
    const pos = tile.value === 1 && max === 13 ? 14 : tile.value;
    return pos === min - 1 || pos === max + 1 ? { tileId: tile.id, pos } : null;
  }
  const present = meld.cells.map((c) => c.color);
  if (!tile.joker) {
    if (tile.value !== meld.value) return null;
    // Round 6 robs a set through its doubled colour; otherwise the tile brings a missing colour.
    if (round !== 6 && present.includes(tile.color)) return null;
    return { tileId: tile.id, color: tile.color };
  }
  if (round === 6) {
    const dup = duplicatedColor(meld);
    const c = colors.find((x) => x !== dup);
    return c ? { tileId: tile.id, color: c } : null;
  }
  const c = colors.find((x) => !present.includes(x));
  return c ? { tileId: tile.id, color: c } : null;
}
