import { describe, expect, it } from 'vitest';
import { type Color, type Tile, applyAction, checkRunCells, checkSetCells, roundRules } from '@faromi/engine';
import { findMelds } from '../src/finder.js';

const C: Record<string, Color> = { R: 'red', B: 'blue', Y: 'yellow', G: 'green' };
const COLORS: Color[] = ['red', 'blue', 'yellow', 'green'];
let n = 1;
const rack = (s: string): Tile[] =>
  s.split(' ').map((l) => (l === 'J' ? { id: n++, joker: true, color: 'red', value: 0 } : { id: n++, joker: false, color: C[l[0]!]!, value: Number(l.slice(1)) }));

function check(tiles: Tile[], round: 1 | 2 | 3 | 4 | 5 | 6, res: ReturnType<typeof findMelds>) {
  const byId = new Map(tiles.map((t) => [t.id, t]));
  for (const m of res.melds) {
    if (m.kind === 'run') checkRunCells(m.cells.map((c) => ({ tile: byId.get(c.tileId)!, pos: c.pos })), roundRules(round).minRun);
    else checkSetCells(m.cells.map((c) => ({ tile: byId.get(c.tileId)!, color: c.color })), roundRules(round), COLORS, 'lay');
  }
}

describe('meld finder', () => {
  it('finds a run and keeps one tile', () => {
    const t = rack('R4 R5 R6 B9');
    const r = findMelds(t, { round: 1, colors: COLORS, firstMeld: true, keep: 1 });
    expect(r.used).toBe(3);
    check(t, 1, r);
  });
  it('needs a run and a set for the first meld in round 2', () => {
    const t = rack('R4 R5 R6 B7 Y7 G7 B1');
    const r = findMelds(t.slice(0, 6), { round: 2, colors: COLORS, firstMeld: true, keep: 0 });
    expect(r.melds.map((m) => m.kind).sort()).toEqual(['run', 'set']);
    const none = findMelds(rack('R4 R5 R6 B1'), { round: 2, colors: COLORS, firstMeld: true, keep: 1 });
    expect(none.used).toBe(0);
  });
  it('uses jokers and duplicates', () => {
    const t = rack('R4 J R6 R4 R5 R6 B2');
    const r = findMelds(t, { round: 1, colors: COLORS, firstMeld: false, keep: 1 });
    expect(r.used).toBe(6);
    check(t, 1, r);
  });
  it('handles 12-13-1 and round minimums', () => {
    const t = rack('Y12 Y13 Y1 Y2 B5');
    const r = findMelds(t, { round: 1, colors: COLORS, firstMeld: true, keep: 1 });
    expect(r.used).toBe(3);
    check(t, 1, r);
    const r5 = findMelds(rack('Y9 Y10 Y11 Y12 B5'), { round: 5, colors: COLORS, firstMeld: true, keep: 1 });
    expect(r5.used).toBe(0);
  });
  it('builds round 6 sets with one colour twice', () => {
    const t = rack('R5 B5 Y5 G5 G5 R1 R2 R3 R4 J B9');
    const r = findMelds(t, { round: 6, colors: COLORS, firstMeld: true, keep: 1 });
    expect(r.used).toBe(10);
    check(t, 6, r);
  });
  it('is fast on a full rack', () => {
    const t = rack('R1 R2 R3 R4 R5 B5 Y5 G5 B6 B7 B8 Y9 Y10 Y11 J');
    const start = Date.now();
    const r = findMelds(t, { round: 2, colors: COLORS, firstMeld: true, keep: 1 });
    expect(Date.now() - start).toBeLessThan(500);
    expect(r.used).toBeGreaterThanOrEqual(13);
    check(t, 2, r);
    expect(applyAction).toBeTruthy();
  });
});
