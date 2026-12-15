import { describe, expect, it } from 'vitest';
import { type GameState, applyAction, createGame } from '../src/index.js';

function allTileIds(s: GameState): number[] {
  return [
    ...s.players.flatMap((p) => [...p.rack, ...p.stolen.map((x) => x.tile)]),
    ...s.talon,
    ...(s.faceUp ? [s.faceUp] : []),
    ...s.discards.flat(),
    ...s.melds.flatMap((m) => m.cells.map((c) => c.tile)),
  ].map((t) => t.id);
}

describe('random play', () => {
  it('never loses or copies a tile over many turns, including talon refills', () => {
    for (const playerCount of [2, 3, 4]) {
      let s = createGame({ playerCount, seed: 100 + playerCount });
      const total = allTileIds(s).length;
      for (let seat = 0; seat < playerCount; seat++) {
        const r = applyAction(s, seat, { type: 'offerSwap', tileIds: [] });
        if (!r.ok) throw new Error(r.error);
        s = r.state;
      }
      for (let i = 0; i < 400; i++) {
        const seat = s.turn.seat;
        if (s.turnIndex > 0) {
          const r = applyAction(s, seat, { type: 'draw', source: i % 2 ? 'talon' : 'right' });
          s = r.ok ? r.state : s;
          if (!r.ok) {
            const t = applyAction(s, seat, { type: 'draw', source: 'talon' });
            if (!t.ok) throw new Error(t.error);
            s = t.state;
          }
        }
        const rack = s.players[seat]!.rack;
        const r = applyAction(s, seat, { type: 'discard', tileId: rack[i % rack.length]!.id });
        if (!r.ok) throw new Error(r.error);
        s = r.state;
        const ids = allTileIds(s);
        expect(ids).toHaveLength(total);
        expect(new Set(ids).size).toBe(total);
      }
      expect(s.turn.cycle).toBeGreaterThan(50);
    }
  });
});
