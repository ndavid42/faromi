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
