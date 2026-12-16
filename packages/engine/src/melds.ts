/** Melds (sor): runs (számsor) and sets (színsor), round rules and meld points. */
import { type Color, type Tile, positionPoints } from './tiles.js';

export type RoundNumber = 1 | 2 | 3 | 4 | 5 | 6;

/** A tile in a run. pos is 1..14, where 14 is a 1 placed after 13. */
export interface RunCell {
  tile: Tile;
  pos: number;
}

/** A tile in a set. color is the colour it counts as (a joker's chosen colour). */
export interface SetCell {
  tile: Tile;
  color: Color;
}

interface MeldBase {
  id: number;
  owner: number;
  /**
   * What the meld scores for its owner. Robbery never changes it: the owner
   * must not gain points from being robbed. Adding to one's own meld raises it.
   */
  ownerPoints: number;
  /** Robbed at least once this round (shown in the UI, so a score below the tiles' sum is explained). */
  robbed?: boolean;
}

export interface RunMeld extends MeldBase {
  kind: 'run';
  color: Color;
  /** Sorted by pos. May have gaps after robberies. */
  cells: RunCell[];
}

export interface SetMeld extends MeldBase {
  kind: 'set';
  value: number;
  cells: SetCell[];
}

export type Meld = RunMeld | SetMeld;

/** What a player sends to lay a run: every tile with its position. */
export interface RunSpec {
  kind: 'run';
  cells: { tileId: number; pos: number }[];
}

/** What a player sends to lay a set: every tile with the colour it counts as. */
export interface SetSpec {
  kind: 'set';
  cells: { tileId: number; color: Color }[];
}

export type MeldSpec = RunSpec | SetSpec;

export interface RoundRules {
  round: RoundNumber;
  /** Minimum run length for every run laid in this round. */
  minRun: number;
  /** Whether sets may be laid at all (only in rounds 2, 4 and 6). */
  setsAllowed: boolean;
  minSet: number;
  maxSet: number;
  /** The first meld must contain a set as well as a run. */
  firstMeldNeedsSet: boolean;
}

export function roundRules(round: RoundNumber): RoundRules {
  switch (round) {
    case 1:
      return { round, minRun: 3, setsAllowed: false, minSet: 0, maxSet: 0, firstMeldNeedsSet: false };
    case 2:
      return { round, minRun: 3, setsAllowed: true, minSet: 3, maxSet: 4, firstMeldNeedsSet: true };
    case 3:
      return { round, minRun: 4, setsAllowed: false, minSet: 0, maxSet: 0, firstMeldNeedsSet: false };
    case 4:
      return { round, minRun: 4, setsAllowed: true, minSet: 4, maxSet: 4, firstMeldNeedsSet: true };
    case 5:
      return { round, minRun: 5, setsAllowed: false, minSet: 0, maxSet: 0, firstMeldNeedsSet: false };
    case 6:
      return { round, minRun: 5, setsAllowed: true, minSet: 5, maxSet: 5, firstMeldNeedsSet: true };
  }
}

/** The number a tile at this run position must show (14 is a 1 after 13). */
export function valueAtPos(pos: number): number {
  return pos === 14 ? 1 : pos;
}

export class RuleError extends Error {}

function fail(message: string): never {
  throw new RuleError(message);
}

/** Checks the run's tiles match their positions and colour, with no gaps. Returns the colour. */
export function checkRunCells(cells: RunCell[], minLength: number): Color {
  if (cells.length < minLength) fail(`A run needs at least ${minLength} tiles in this round.`);
  const real = cells.filter((c) => !c.tile.joker);
  if (real.length === 0) fail('A meld needs at least one real tile.');
  const color = real[0]!.tile.color;
  for (const c of real) {
    if (c.tile.color !== color) fail('All tiles of a run must have the same colour.');
    if (c.tile.value !== valueAtPos(c.pos)) fail('A tile does not match its place in the run.');
  }
  const positions = cells.map((c) => c.pos).sort((a, b) => a - b);
  for (const p of positions) if (p < 1 || p > 14 || !Number.isInteger(p)) fail('A run position must be 1 to 14.');
  for (let i = 1; i < positions.length; i++) {
    if (positions[i] !== positions[i - 1]! + 1) fail('The numbers of a run must follow each other without gaps.');
  }
  return color;
}

/**
 * Checks a set: same number, colours as the round allows. In round 6 exactly
 * one colour appears twice. Returns the set's number.
 */
export function checkSetCells(cells: SetCell[], rules: RoundRules, colors: Color[], sizeCheck: 'lay' | 'max'): number {
  if (!rules.setsAllowed) fail(`No sets may be laid in round ${rules.round}.`);
  if (sizeCheck === 'lay' && cells.length < rules.minSet) fail(`A set needs ${rules.minSet} tiles in this round.`);
  if (cells.length > rules.maxSet) fail(`A set can have at most ${rules.maxSet} tiles in this round.`);
  const real = cells.filter((c) => !c.tile.joker);
  if (real.length === 0) fail('A meld needs at least one real tile.');
  const value = real[0]!.tile.value;
  for (const c of real) {
    if (c.tile.value !== value) fail('All tiles of a set must have the same number.');
    if (c.tile.color !== c.color) fail('A tile does not match its colour in the set.');
  }
  const counts = new Map<Color, number>();
  for (const c of cells) {
    if (!colors.includes(c.color)) fail('That colour is not used in this game.');
    counts.set(c.color, (counts.get(c.color) ?? 0) + 1);
  }
  const doubles = [...counts.values()].filter((n) => n === 2).length;
  const overTwo = [...counts.values()].some((n) => n > 2);
  if (rules.round === 6) {
    if (overTwo || doubles > 1) fail('A round 6 set has exactly one colour twice.');
    if (sizeCheck === 'lay' && doubles !== 1) fail('A round 6 set has exactly one colour twice.');
  } else if (doubles > 0 || overTwo) {
    fail('All tiles of a set must have different colours.');
  }
  return value;
}

/** Points of a single tile in a meld. */
export function runCellPoints(cell: RunCell): number {
  return positionPoints(cell.pos);
}

export function meldPoints(meld: Meld): number {
  if (meld.kind === 'run') return meld.cells.reduce((sum, c) => sum + positionPoints(c.pos), 0);
  return meld.cells.length * positionPoints(meld.value);
}

/** The colour that appears twice in a round 6 set, if any. */
export function duplicatedColor(meld: SetMeld): Color | null {
  const counts = new Map<Color, number>();
  for (const c of meld.cells) counts.set(c.color, (counts.get(c.color) ?? 0) + 1);
  for (const [color, n] of counts) if (n >= 2) return color;
  return null;
}
