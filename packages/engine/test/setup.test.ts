import { describe, expect, it } from 'vitest';
import { applyAction, createGame, createTileSet, DEFAULT_SETTINGS, rackPoints, positionPoints } from '../src/index.js';

describe('tiles', () => {
  it('has 104 numbered tiles plus 2 or 4 jokers', () => {
    expect(createTileSet({ ...DEFAULT_SETTINGS, jokers: 2 })).toHaveLength(106);
    const all = createTileSet({ ...DEFAULT_SETTINGS, jokers: 4 });
    expect(all).toHaveLength(108);
    expect(all.filter((x) => x.joker)).toHaveLength(4);
  });

  it('uses green or black as the fourth colour', () => {
    const black = createTileSet({ ...DEFAULT_SETTINGS, fourthColor: 'black' });
    expect(new Set(black.map((x) => x.color))).toEqual(new Set(['red', 'blue', 'yellow', 'black']));
  });

  it('scores 1-9 as 5, 10-13 as 10, a 1 after 13 as 10', () => {
    expect([1, 9, 10, 13, 14].map(positionPoints)).toEqual([5, 5, 10, 10, 10]);
  });

  it('costs 5 or 50 for a joker left on the rack', () => {
    const joker = { id: 1, joker: true, color: 'red' as const, value: 0 };
    expect(rackPoints(joker, DEFAULT_SETTINGS)).toBe(5);
    expect(rackPoints(joker, { ...DEFAULT_SETTINGS, jokerPenalty: 50 })).toBe(50);
  });
});

describe('setup', () => {
  it('deals 15 to the player after the dealer and 14 to the others (4 players, 106 tiles)', () => {
    const g = createGame({ playerCount: 4, seed: 42, settings: { jokers: 2 } });
    const counts = g.players.map((p) => p.rack.length);
    expect(counts[g.starter]).toBe(15);
    expect(counts.reduce((a, b) => a + b)).toBe(57);
    // 49 stay in the talon, including the face-up tile.
    expect(g.talon.length + 1).toBe(49);
    expect(g.faceUp?.joker).toBe(false);
  });

  it('keeps all 108 tiles with 4 jokers', () => {
    const g = createGame({ playerCount: 3, seed: 5, settings: { jokers: 4 } });
    const total = g.players.reduce((a, p) => a + p.rack.length, 0) + g.talon.length + 1;
    expect(total).toBe(108);
    const ids = new Set([...g.players.flatMap((p) => p.rack), ...g.talon, g.faceUp!].map((x) => x.id));
    expect(ids.size).toBe(108);
  });

  it('deals correctly whichever end stack N is counted from', () => {
    // The face-up tile ends up in the talon order at a place that depends on which end was used;
    // over many seeds both ends must occur, so just check dealing stays valid for every seed.
    for (let seed = 0; seed < 50; seed++) {
      const g = createGame({ playerCount: 4, seed });
      expect(g.players.reduce((a, p) => a + p.rack.length, 0)).toBe(57);
    }
  });

  it('works for 2 players', () => {
    const g = createGame({ playerCount: 2, seed: 9 });
    expect(g.players.map((p) => p.rack.length).sort()).toEqual([14, 15]);
  });

  it('is the same game for the same seed', () => {
    expect(createGame({ playerCount: 4, seed: 1 })).toEqual(createGame({ playerCount: 4, seed: 1 }));
    expect(createGame({ playerCount: 4, seed: 1 })).not.toEqual(createGame({ playerCount: 4, seed: 2 }));
  });

  it('starts with the swap, then the starter only discards', () => {
    let g = createGame({ playerCount: 3, seed: 3 });
    expect(g.phase).toBe('swap');
    for (let s = 0; s < 3; s++) {
      const r = applyAction(g, s, { type: 'offerSwap', tileIds: [] });
      if (!r.ok) throw new Error(r.error);
      g = r.state;
    }
    expect(g.phase).toBe('play');
    expect(g.turn.seat).toBe(g.starter);
    const draw = applyAction(g, g.starter, { type: 'draw', source: 'talon' });
    expect(draw.ok).toBe(false);
    const tile = g.players[g.starter]!.rack[0]!;
    const r = applyAction(g, g.starter, { type: 'discard', tileId: tile.id });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.state.turn.seat).toBe((g.starter + 1) % 3);
      expect(r.state.turn.cycle).toBe(1);
      expect(r.state.discards[g.starter]!.at(-1)!.id).toBe(tile.id);
    }
  });
});
