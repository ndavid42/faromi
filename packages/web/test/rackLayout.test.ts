import { describe, expect, it } from 'vitest';
import type { Tile } from '@faromi/engine';
import { layoutRack, placeTiles } from '../src/rackLayout';

const tile = (id: number): Tile => ({ id, color: 'red', value: id, joker: false }) as Tile;
const ids = (cells: (Tile | null)[]) => cells.map((c) => (c ? c.id : '_')).join(' ');

describe('arranging the rack by hand', () => {
  it('fills free places in sorted order and keeps whole rows', () => {
    expect(ids(layoutRack([tile(1), tile(2), tile(3)], {}, 4))).toBe('1 2 3 _ _ _ _ _');
    // Once tiles are arranged, a new tile goes after the last of them, not into a gap.
    expect(ids(layoutRack([tile(1), tile(2), tile(3)], { 1: 0, 3: 2 }, 4))).toBe('1 _ 3 2 _ _ _ _');
  });

  it('puts a new tile into a gap when the arranged rows are full at the end', () => {
    expect(ids(layoutRack([tile(1), tile(2), tile(3)], { 1: 0, 3: 7 }, 4))).toBe('1 2 _ _ _ _ _ 3');
  });

  it('drops into a gap, and pushes tiles on until the next gap', () => {
    const cells = layoutRack([tile(1), tile(2), tile(3), tile(4)], { 1: 0, 2: 1, 3: 2, 4: 5 }, 4);
    // Move 4 to place 1: 2 and 3 move one place on, into the gap at 3.
    const slots = placeTiles(cells, [4], 1);
    expect(ids(layoutRack([tile(1), tile(2), tile(3), tile(4)], slots, 4))).toBe('1 4 2 3 _ _ _ _');
  });

  it('moves several selected tiles together', () => {
    const t = [tile(1), tile(2), tile(3), tile(4)];
    const slots = placeTiles(layoutRack(t, {}, 4), [1, 2], 5);
    expect(ids(layoutRack(t, slots, 4))).toBe('_ _ 3 4 _ 1 2 _');
  });

  it('opens a third row when the tiles need it', () => {
    const t = [1, 2, 3, 4, 5].map(tile);
    const slots = placeTiles(layoutRack(t, {}, 2), [1], 3);
    expect(layoutRack(t, slots, 2).length).toBe(6);
  });
});
