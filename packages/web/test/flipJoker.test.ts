import { describe, expect, it } from 'vitest';
import type { MeldSpec, Tile } from '@faromi/engine';
import { flipStagedJoker } from '../src/Table';

const tile = (id: number, value: number): Tile => ({ id, color: 'red', value, joker: false }) as Tile;
const joker: Tile = { id: 99, color: 'red', value: 0, joker: true } as Tile;
const pool = [tile(1, 5), tile(2, 6), tile(3, 7), tile(4, 12), tile(5, 13), tile(6, 1), joker];
const run = (cells: [number, number][]): MeldSpec => ({ kind: 'run', cells: cells.map(([tileId, pos]) => ({ tileId, pos })) });

describe('moving a staged run end joker (Dave, 2026-12-18)', () => {
  it('moves a high-end joker below the run, and back', () => {
    const low = flipStagedJoker(run([[1, 5], [2, 6], [3, 7], [99, 8]]), 99, pool);
    expect(low).toEqual(run([[99, 4], [1, 5], [2, 6], [3, 7]]));
    expect(flipStagedJoker(low!, 99, pool)).toEqual(run([[1, 5], [2, 6], [3, 7], [99, 8]]));
  });
  it('allows the joker as the 1 after 13 but nothing before 1', () => {
    expect(flipStagedJoker(run([[99, 11], [4, 12], [5, 13]]), 99, pool)).toEqual(run([[4, 12], [5, 13], [99, 14]]));
    expect(flipStagedJoker(run([[6, 1], [7, 2], [99, 3]]), 99, [...pool, tile(7, 2)])).toBeNull();
  });
  it('leaves middle jokers, real tiles and sets alone', () => {
    expect(flipStagedJoker(run([[1, 5], [99, 6], [3, 7]]), 99, pool)).toBeNull();
    expect(flipStagedJoker(run([[1, 5], [2, 6], [3, 7]]), 3, pool)).toBeNull();
    expect(flipStagedJoker({ kind: 'set', cells: [] } as unknown as MeldSpec, 99, pool)).toBeNull();
  });
});
