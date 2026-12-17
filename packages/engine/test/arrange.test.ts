import { describe, expect, it } from 'vitest';
import { arrangeRun, arrangeSet, checkRunCells, extensionCells, robCell } from '../src/index.js';
import { run, set, tiles } from './helpers.js';

const positions = (labels: string, preferLow = false) => {
  const ts = tiles(labels);
  const spec = arrangeRun(ts, preferLow);
  if (!spec) return null;
  checkRunCells(spec.cells.map((c) => ({ tile: ts.find((t) => t.id === c.tileId)!, pos: c.pos })), 3);
  return spec.cells.map((c) => c.pos);
};

describe('arrange', () => {
  it('orders a run and places jokers in gaps and at the ends', () => {
    expect(positions('R6 R4 R5')).toEqual([4, 5, 6]);
    expect(positions('R4 J R6')).toEqual([4, 5, 6]);
    expect(positions('R4 R5 J')).toEqual([4, 5, 6]);
    expect(positions('R4 R5 J', true)).toEqual([3, 4, 5]);
    expect(positions('R13 R12 J')).toEqual([12, 13, 14]);
  });
  it('treats a 1 after 13 as position 14', () => {
    expect(positions('B1 B12 B13')).toEqual([12, 13, 14]);
    expect(positions('B1 B2 B3')).toEqual([1, 2, 3]);
    expect(positions('B13 B1 B2')).toBeNull();
  });
  it('refuses mixed colours', () => expect(positions('R4 B5 R6')).toBeNull());
  it('gives jokers the missing colours of a set', () => {
    const spec = arrangeSet(tiles('R7 B7 J'), ['red', 'blue', 'yellow', 'green'], 2)!;
    expect(spec.cells.map((c) => c.color)).toEqual(['red', 'blue', 'yellow']);
    expect(arrangeSet(tiles('R7 B8 Y7'), ['red', 'blue', 'yellow', 'green'], 2)).toBeNull();
  });
  it('extends runs at the ends', () => {
    const m = run(1, 0, 'R4 R5 R6');
    const ts = tiles('R7 J R3');
    expect(extensionCells(m, ts, [])!.map((c) => c.pos)).toEqual([7, 3, 8]);
  });
  it('puts a lone joker before the run when asked (G10-G13 + J -> G9)', () => {
    const m = run(1, 0, 'G10 G11 G12 G13');
    expect(extensionCells(m, tiles('J'), [])!.map((c) => c.pos)).toEqual([14]);
    expect(extensionCells(m, tiles('J'), [], true)!.map((c) => c.pos)).toEqual([9]);
  });
  it('puts a robber tile on the right end or colour', () => {
    const m = run(1, 0, 'R11 R12 R13');
    expect(robCell(m, tiles('R1')[0]!, [], 1)!.pos).toBe(14);
    expect(robCell(m, tiles('R9')[0]!, [], 1)).toBeNull();
    const s = set(2, 0, 'Y3 G3 R3 B3 B3');
    expect(robCell(s, tiles('J')[0]!, ['red', 'blue', 'yellow', 'green'], 6)!.color).toBe('red');
  });
});

describe('which tiles fit a meld (Dave, 2026-12-17: melds lit up for tiles that did not fit)', () => {
  const colors = ['red', 'blue', 'yellow', 'green'] as const;
  const r10 = run(1, 0, 'R10 R11 R12');
  const b12 = run(3, 0, 'B12 B13 B1');
  const b7 = run(4, 0, 'B7 B8 B9 B10');
  it('a run takes only its own colour, only beyond its ends', () => {
    for (const [meld, label] of [[b7, 'G6'], [r10, 'B12'], [b12, 'B12'], [r10, 'Y9'], [b7, 'Y9']] as const) {
      expect(extensionCells(meld, tiles(label), [...colors]), `${label} on meld ${meld.id}`).toBeNull();
      expect(robCell(meld, tiles(label)[0]!, [...colors], 1), `rob ${label} on meld ${meld.id}`).toBeNull();
    }
    expect(extensionCells(b7, tiles('B6'), [...colors])).not.toBeNull();
    expect(extensionCells(r10, tiles('R9 R13'), [...colors])).not.toBeNull();
    expect(robCell(b7, tiles('B11')[0]!, [...colors], 1)).not.toBeNull();
  });
  it('a set takes only its value in a missing colour', () => {
    const s = set(5, 0, 'R7 B7 Y7');
    expect(extensionCells(s, tiles('G8'), [...colors])).toBeNull();
    expect(extensionCells(s, tiles('R7'), [...colors])).toBeNull();
    expect(extensionCells(s, tiles('G7'), [...colors])).not.toBeNull();
    expect(robCell(s, tiles('G8')[0]!, [...colors], 2)).toBeNull();
    expect(robCell(s, tiles('B7')[0]!, [...colors], 2)).toBeNull();
  });
});
