import { describe, expect, it } from 'vitest';
import type { Meld, Tile } from '@faromi/engine';
import { robPlan } from '../src/Table';

const tile = (id: number, color: Tile['color'], value: number): Tile => ({ id, color, value, joker: false }) as Tile;
const run = (cells: Tile[]): Meld =>
  ({ id: 1, owner: 1, kind: 'run', color: cells[0]!.color, cells: cells.map((t) => ({ tile: t, pos: t.value })), ownerPoints: 0 }) as Meld;
const colors = ['red', 'blue', 'yellow', 'green'] as const;

describe('robbing with several tiles (Dave, 2026-12-17)', () => {
  const g9 = tile(9, 'green', 9), g10 = tile(10, 'green', 10), g11 = tile(11, 'green', 11);
  const meld = run([g9, g10, g11]);
  it('G7 + G8 rob G9-G10-G11: G8 first, then G7', () => {
    const plan = robPlan(meld, [tile(7, 'green', 7), tile(8, 'green', 8)], [...colors], 1);
    expect(plan?.map((s) => s.add.pos)).toEqual([8, 7]);
    expect(plan?.[0]!.take).toEqual([9]);
  });
  it('tiles from both ends', () => {
    const plan = robPlan(meld, [tile(12, 'green', 12), tile(8, 'green', 8)], [...colors], 1);
    expect(plan?.length).toBe(2);
  });
  it('no plan when a tile never fits', () => {
    expect(robPlan(meld, [tile(8, 'green', 8), tile(6, 'blue', 6)], [...colors], 1)).toBeNull();
    expect(robPlan(meld, [tile(6, 'green', 6), tile(8, 'green', 8)], [...colors], 1)).toBeNull();
  });
});

import { jokerFits } from '../src/Table';
describe('which tile a joker takes (Dave, 2026-12-17)', () => {
  it('R10-J-R12-R13-R1: only R11 lights the joker', () => {
    const j = { id: 50, joker: true, color: 'red', value: 0 } as Tile;
    const m = { id: 1, owner: 1, kind: 'run', color: 'red', ownerPoints: 0,
      cells: [{ tile: tile(1, 'red', 10), pos: 10 }, { tile: j, pos: 11 }, { tile: tile(2, 'red', 12), pos: 12 }, { tile: tile(3, 'red', 13), pos: 13 }, { tile: tile(4, 'red', 1), pos: 14 }] } as Meld;
    expect(jokerFits(m, 50, tile(9, 'red', 11), 1)).toBe(true);
    for (const t of [tile(9, 'blue', 11), tile(9, 'red', 9), tile(9, 'red', 1), tile(9, 'green', 6)]) expect(jokerFits(m, 50, t, 1)).toBe(false);
  });
});
