import { describe, expect, it } from 'vitest';
import { checkSwapOffer, resolveSwaps, RuleError } from '../src/index.js';
import { tiles } from './helpers.js';

describe('swap', () => {
  it('goes round in a circle with three single offers', () => {
    const r = resolveSwaps([[1], [2], [3], []], 0);
    expect(r).toEqual([
      { from: 0, to: 1, tileId: 1 },
      { from: 1, to: 2, tileId: 2 },
      { from: 2, to: 0, tileId: 3 },
    ]);
  });

  it('swaps P2 and P3 each 1 for 1 with P1 when P1 offers 2', () => {
    const r = resolveSwaps([[1, 2], [3], [4]], 0);
    const pairs = r.map((x) => `${x.from}->${x.to}`).sort();
    expect(pairs).toEqual(['0->1', '0->2', '1->0', '2->0']);
  });

  it('gives and receives the same number per player, never to oneself', () => {
    for (const offers of [[[1, 2, 3], [4], [5, 6], [7]], [[1], [2]], [[1, 2], [3, 4], [5], [6]]]) {
      const r = resolveSwaps(offers, 1);
      for (const x of r) expect(x.from).not.toBe(x.to);
      offers.forEach((o, s) => {
        const gives = r.filter((x) => x.from === s).length;
        const gets = r.filter((x) => x.to === s).length;
        expect(gives).toBe(gets);
      });
    }
  });

  it('does nothing when only one player offers', () => {
    expect(resolveSwaps([[1, 2], [], []], 0)).toEqual([]);
  });

  it('only accepts one tile of a pair held twice', () => {
    const rack = tiles('G4 G4 R7 R7 R7 B2');
    expect(() => checkSwapOffer(rack, [rack[0]!.id])).not.toThrow();
    expect(() => checkSwapOffer(rack, [rack[0]!.id, rack[1]!.id])).toThrow(RuleError);
    expect(() => checkSwapOffer(rack, [rack[2]!.id, rack[3]!.id])).not.toThrow();
    expect(() => checkSwapOffer(rack, [rack[5]!.id])).toThrow(RuleError);
  });
});
