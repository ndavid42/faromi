import { describe, expect, it } from 'vitest';
import { applyAction, standings, viewFor } from '../src/index.js';
import { scenario, tiles } from './helpers.js';

describe('match flow', () => {
  it('moves the dealer clockwise and ends after round 6', () => {
    let s = scenario({ racks: [tiles('R1'), tiles('B1'), tiles('Y1')] });
    s.phase = 'roundOver';
    s.dealer = 0;
    for (let round = 1; round <= 5; round++) {
      s.round = round as 1;
      const r = applyAction(s, 0, { type: 'nextRound' });
      if (!r.ok) throw new Error(r.error);
      s = r.state;
      expect(s.round).toBe(round + 1);
      expect(s.dealer).toBe(round % 3);
      expect(s.phase).toBe('swap');
      s.phase = 'roundOver';
    }
    const last = applyAction(s, 0, { type: 'nextRound' });
    expect(last.ok && last.state.phase).toBe('matchOver');
  });

  it('ranks by total, tied players share the place', () => {
    const s = scenario({ racks: [tiles('R1'), tiles('B1'), tiles('Y1'), tiles('G1')] });
    s.totals = [120, 300, 120, -40];
    expect(standings(s).map((r) => [r.seat, r.place])).toEqual([[1, 1], [0, 2], [2, 2], [3, 4]]);
  });
});

describe('player view', () => {
  it('shows only your own rack and the DS tops', () => {
    const s = scenario({ racks: [tiles('R1 R2'), tiles('B1 B2 B3')], discards: [tiles('Y1 Y2'), []] });
    const v = viewFor(s, 1);
    expect(v.rack).toHaveLength(3);
    expect(v).not.toHaveProperty("rackCounts"); // nobody sees how many tiles others hold
    expect(v.discards[0]).toEqual({ top: s.discards[0]![1], count: 2 });
    expect(JSON.stringify(v)).not.toContain(`"id":${s.players[0]!.rack[0]!.id},`);
    expect(v).not.toHaveProperty('talon');
  });
});
