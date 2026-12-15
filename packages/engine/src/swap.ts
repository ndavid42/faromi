/** The secret swap (csere) of duplicate tiles before the first move of a round. */
import type { Tile } from './tiles.js';
import { RuleError } from './melds.js';

/** Checks that every offered tile is one of a duplicate pair the player holds. */
export function checkSwapOffer(rack: Tile[], tileIds: number[]): void {
  const ids = new Set(tileIds);
  if (ids.size !== tileIds.length) throw new RuleError('A tile was offered twice.');
  const offeredPerKind = new Map<string, number>();
  for (const id of tileIds) {
    const tile = rack.find((t) => t.id === id);
    if (!tile) throw new RuleError('You can only offer tiles from your rack.');
    if (tile.joker) throw new RuleError('Only duplicate numbered tiles can be swapped.');
    const key = `${tile.color}${tile.value}`;
    offeredPerKind.set(key, (offeredPerKind.get(key) ?? 0) + 1);
  }
  for (const [key, offered] of offeredPerKind) {
    const held = rack.filter((t) => !t.joker && `${t.color}${t.value}` === key).length;
    if (held - offered < 1) throw new RuleError('You can only offer one tile of a pair you hold twice.');
  }
}

export interface SwapTransfer {
  from: number;
  to: number;
  tileId: number;
}

/**
 * Matches the offers so every player gives and receives the same number of
 * tiles, 1 for 1, never with themselves. Offers are listed by player, largest
 * offer first, and each tile goes to the owner of the tile `m` places later,
 * where m is the largest offer. Three single offers go round in a circle; a
 * double offer from P1 with single offers from P2 and P3 gives P2 and P3 each
 * a 1 for 1 swap with P1. Offers above the total of all other offers are
 * returned unused.
 */
export function resolveSwaps(offers: number[][], starter: number): SwapTransfer[] {
  const n = offers.length;
  const counts = offers.map((o) => o.length);
  const total = () => counts.reduce((a, b) => a + b, 0);
  for (;;) {
    const max = Math.max(...counts);
    if (max === 0 || max * 2 <= total()) break;
    counts[counts.indexOf(max)]!--;
  }
  const seats = Array.from({ length: n }, (_, k) => (starter + k) % n).filter((s) => counts[s]! > 0);
  seats.sort((a, b) => counts[b]! - counts[a]!); // stable: ties keep seat order from the starter
  const list: { seat: number; tileId: number }[] = [];
  for (const seat of seats) for (let k = 0; k < counts[seat]!; k++) list.push({ seat, tileId: offers[seat]![k]! });
  if (list.length < 2) return [];
  const m = Math.max(...counts);
  return list.map((item, j) => ({ from: item.seat, to: list[(j + m) % list.length]!.seat, tileId: item.tileId }));
}
