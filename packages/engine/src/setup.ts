/** Choosing the first dealer, building the 15 stacks (stóc), the face-up tile (adulap) and the deal. */
import { type Rng, randomInt, shuffle } from './rng.js';
import { type Settings, type Tile, createTileSet } from './tiles.js';

export const STACK_COUNT = 15;
export const STACK_HEIGHT = 7;

/**
 * Each player draws a tile; the highest number deals round 1. Tied players draw
 * again; if anyone draws a joker, everyone draws again.
 */
export function chooseFirstDealer(settings: Settings, playerCount: number, rng: Rng): number {
  let contenders = Array.from({ length: playerCount }, (_, i) => i);
  for (;;) {
    const tiles = shuffle(rng, createTileSet(settings));
    const draws = contenders.map((seat, i) => ({ seat, tile: tiles[i]! }));
    if (draws.some((d) => d.tile.joker)) continue;
    const best = Math.max(...draws.map((d) => d.tile.value));
    const top = draws.filter((d) => d.tile.value === best).map((d) => d.seat);
    if (top.length === 1) return top[0]!;
    contenders = top;
  }
}

export interface DealResult {
  racks: Tile[][];
  /** Draw pile, drawn from the end: other stacks first, then stack N, then the set-aside tiles. */
  talon: Tile[];
  faceUp: Tile;
  /** Number N of the stack the face-up tile sits on (1..15, counted from one end). */
  faceUpStack: number;
}

/**
 * Builds the stacks and deals a round. The player after the dealer gets 15
 * tiles (the 8-high stack plus a 7-high one); everyone else gets 14.
 */
export function dealRound(settings: Settings, playerCount: number, dealer: number, rng: Rng): DealResult {
  for (;;) {
    const tiles = shuffle(rng, createTileSet(settings));
    const stacks: Tile[][] = [];
    for (let s = 0; s < STACK_COUNT; s++) stacks.push(tiles.slice(s * STACK_HEIGHT, (s + 1) * STACK_HEIGHT));
    const leftovers = tiles.slice(STACK_COUNT * STACK_HEIGHT);
    const faceUp = leftovers[0]!;
    // A joker turned up means reshuffle and rebuild the stacks.
    if (faceUp.joker) continue;
    // Stack N is counted from a randomly chosen end of the row of stacks.
    const fromFarEnd = rng.next() < 0.5;
    const n = fromFarEnd ? STACK_COUNT - faceUp.value : faceUp.value - 1; // index of stack N
    const removed = stacks[n]!.pop()!;
    const others = Array.from({ length: STACK_COUNT }, (_, i) => i).filter((i) => i !== n);
    const eightHigh = others[randomInt(rng, others.length)]!;
    stacks[eightHigh]!.push(removed);

    // Pick the stacks to deal: the 8-high one plus 2n-1 others, never stack N.
    const pool = shuffle(rng, others.filter((i) => i !== eightHigh));
    const dealt = [eightHigh, ...pool.slice(0, 2 * playerCount - 1)];
    const undealt = pool.slice(2 * playerCount - 1);

    const racks: Tile[][] = Array.from({ length: playerCount }, () => []);
    const first = (dealer + 1) % playerCount;
    let next = 0;
    for (let k = 0; k < playerCount; k++) {
      const seat = (first + k) % playerCount;
      racks[seat] = [...stacks[dealt[next++]!]!, ...stacks[dealt[next++]!]!];
    }

    // 108 tiles: the other 2 leftovers sit on an undealt stack and are drawn last.
    const setAside = leftovers.slice(1);
    // Draw order: undealt stacks one by one, then stack N, then the set-aside tiles.
    const drawOrder: Tile[] = [];
    for (const i of undealt) drawOrder.push(...stacks[i]!.slice().reverse());
    drawOrder.push(...stacks[n]!.slice().reverse());
    drawOrder.push(...setAside);
    return { racks, talon: drawOrder.reverse(), faceUp, faceUpStack: faceUp.value };
  }
}
