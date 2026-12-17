import { describe, expect, it } from 'vitest';
import type { Meld, RunMeld, SetMeld } from '../src/index.js';
import { describeMove } from '../src/index.js';
import { id, play, refused, run, scenario, set, t, tiles } from './helpers.js';

const runSpec = (rack: ReturnType<typeof tiles>, labels: string, start: number) => ({
  kind: 'run' as const,
  cells: labels.split(' ').map((l, i) => ({ tileId: id(rack, l), pos: start + i })),
});

describe('drawing', () => {
  it('allows talon plus both opposite DS tops (1 to 3 tiles)', () => {
    const s = scenario({ racks: [tiles('R5'), tiles('B5'), tiles('Y5'), tiles('G5')], discards: [[], [t('B9')], [t('Y9')], [t('G9')]] });
    const after = play(s, 0, { type: 'draw', source: 'talon' }, { type: 'drawOpposite', ds: 1 }, { type: 'drawOpposite', ds: 2 });
    expect(after.players[0]!.rack).toHaveLength(4);
  });

  it('refuses talon and right DS in the same turn', () => {
    const s = scenario({ racks: [tiles('R5'), tiles('B5'), tiles('Y5'), tiles('G5')], discards: [[], [], [], [t('G9')]] });
    const after = play(s, 0, { type: 'draw', source: 'talon' });
    expect(refused(after, 0, { type: 'draw', source: 'right' })).toMatch(/only one/);
  });

  it('knows which DS is right and which are opposite', () => {
    const s = scenario({ racks: [tiles('R5'), tiles('B5'), tiles('Y5'), tiles('G5')], discards: [[t('R9')], [t('B9')], [t('Y9')], [t('G9')]] });
    // Seat 0's right DS is seat 3's (the previous player); its own DS is never drawn.
    const after = play(s, 0, { type: 'draw', source: 'right' });
    expect(after.players[0]!.rack.map((x) => x.color)).toContain('green');
    expect(refused(s, 0, { type: 'drawOpposite', ds: 0 })).toMatch(/opposite/);
    expect(refused(s, 0, { type: 'drawOpposite', ds: 3 })).toMatch(/opposite/);
  });

  it('has one opposite DS with 3 players and none with 2', () => {
    const three = scenario({ racks: [tiles('R5'), tiles('B5'), tiles('Y5')], discards: [[], [t('B9')], []] });
    play(three, 0, { type: 'drawOpposite', ds: 1 });
    const two = scenario({ racks: [tiles('R5'), tiles('B5')], discards: [[], [t('B9')]] });
    expect(refused(two, 0, { type: 'drawOpposite', ds: 1 })).toMatch(/opposite/);
  });

  it('refills the talon from the DSs, keeping each top tile', () => {
    const s = scenario({
      racks: [tiles('R5'), tiles('B5')],
      talon: [],
      discards: [tiles('R1 R2 R3'), tiles('B1 B2')],
    });
    const after = play(s, 0, { type: 'draw', source: 'talon' });
    expect(after.talon.length).toBe(2); // 3 refilled, 1 drawn
    expect(after.discards[0]!.map((x) => x.value)).toEqual([3]);
    expect(after.discards[1]!.map((x) => x.value)).toEqual([2]);
  });

  it('refills an empty talon at the end of the turn, so the next player never sees it empty (Dave, 2026-12-17)', () => {
    const s = scenario({
      racks: [tiles('R5 R7'), tiles('B5')],
      talon: [t('Y9')],
      discards: [tiles('R1 R2'), tiles('B1 B2')],
    });
    const drew = play(s, 0, { type: 'draw', source: 'talon' });
    expect(drew.talon.length).toBe(0);
    const after = play(drew, 0, { type: 'discard', tileId: id(drew.players[0]!.rack, 'R7') });
    expect(after.talon.length).toBe(3); // R1, R2 and B1; the tops R7 and B2 stay
    const action = { type: 'discard' as const, tileId: id(drew.players[0]!.rack, 'R7') };
    expect(describeMove(drew, 0, action, after).map((e) => e.kind)).toEqual(['discard', 'reshuffle']);
    expect(after.discards[0]!.map((x) => x.value)).toEqual([7]);
    expect(after.discards[1]!.map((x) => x.value)).toEqual([2]);
  });
});

describe('laying', () => {
  it('forbids melds in the first cycle', () => {
    const rack = tiles('R4 R5 R6 B9');
    const s = scenario({ racks: [rack, tiles('B5')], cycle: 1, seat: 1 });
    const s2 = scenario({ racks: [tiles('B5'), rack], cycle: 1, seat: 1 });
    const drawn = play(s2, 1, { type: 'draw', source: 'talon' });
    expect(refused(drawn, 1, { type: 'lay', melds: [runSpec(rack, 'R4 R5 R6', 4)] })).toMatch(/first cycle/);
    expect(s).toBeTruthy();
  });

  it('allows laying before drawing, but needs a draw before the discard', () => {
    const rack = tiles('R4 R5 R6 B9');
    const s = scenario({ racks: [rack, tiles('B5')] });
    const laid = play(s, 0, { type: 'lay', melds: [runSpec(rack, 'R4 R5 R6', 4)] });
    expect(refused(laid, 0, { type: 'discard', tileId: id(rack, 'B9') })).toMatch(/Draw first/);
    const done = play(laid, 0, { type: 'draw', source: 'talon' }, { type: 'discard', tileId: id(rack, 'B9') });
    expect(done.turn.seat).toBe(1);
  });

  it('needs a run and a set for the first meld in round 2', () => {
    const rack = tiles('R4 R5 R6 B7 Y7 G7 K1');
    const s = play(scenario({ round: 2, racks: [rack, tiles('B5')] }), 0, { type: 'draw', source: 'talon' });
    expect(refused(s, 0, { type: 'lay', melds: [runSpec(rack, 'R4 R5 R6', 4)] })).toMatch(/run and a set/);
    const setSpec = { kind: 'set' as const, cells: ['B7', 'Y7', 'G7'].map((l) => ({ tileId: id(rack, l), color: t(l).color })) };
    const after = play(s, 0, { type: 'lay', melds: [runSpec(rack, 'R4 R5 R6', 4), setSpec] });
    expect(after.melds).toHaveLength(2);
    expect(after.players[0]!.firstMeldCycle).toBe(3);
  });

  it('keeps the round minimum for later melds', () => {
    const rack = tiles('R4 R5 R6 R7 B4 B5 B6 B9');
    const s = scenario({ round: 3, racks: [rack, tiles('B5')], firstMeldCycle: [2, null] });
    const drawn = play(s, 0, { type: 'draw', source: 'talon' });
    expect(refused(drawn, 0, { type: 'lay', melds: [runSpec(rack, 'B4 B5 B6', 4)] })).toMatch(/at least 4/);
  });

  it('extends own runs at the ends only', () => {
    const rack = tiles('R7 R8 R2 B1');
    const meld = run(1, 0, 'R4 R5 R6');
    const s = play(scenario({ racks: [rack, tiles('B5')], melds: [meld], firstMeldCycle: [2, null] }), 0, { type: 'draw', source: 'talon' });
    const after = play(s, 0, { type: 'extend', meldId: 1, cells: [{ tileId: id(rack, 'R7'), pos: 7 }, { tileId: id(rack, 'R8'), pos: 8 }] });
    expect(after.melds[0]!.ownerPoints).toBe(25);
    expect(refused(s, 0, { type: 'extend', meldId: 1, cells: [{ tileId: id(rack, 'R2'), pos: 2 }] })).toMatch(/without gaps/);
  });
});

describe('face-up tile', () => {
  it('may only be taken to go out, and not after a talon draw', () => {
    const rack = tiles('R4 R5 B9');
    const s = scenario({ racks: [rack, tiles('B5')], faceUp: t('R6'), firstMeldCycle: [2, null] });
    const drawn = play(s, 0, { type: 'draw', source: 'talon' });
    expect(refused(drawn, 0, { type: 'takeFaceUp' })).toMatch(/talon/);
    const took = play(s, 0, { type: 'takeFaceUp' });
    expect(refused(took, 0, { type: 'discard', tileId: id(rack, 'R4') })).toMatch(/go out/);
    const fu = took.players[0]!.rack.find((x) => x.value === 6)!;
    const out = play(took, 0, { type: 'lay', melds: [{ kind: 'run', cells: [{ tileId: id(rack, 'R4'), pos: 4 }, { tileId: id(rack, 'R5'), pos: 5 }, { tileId: fu.id, pos: 6 }] }] }, { type: 'discard', tileId: id(rack, 'B9') });
    expect(out.phase).toBe('roundOver');
  });

  it('can be undone with a reset', () => {
    const s = scenario({ racks: [tiles('R4 B9'), tiles('B5')], faceUp: t('R6') });
    const back = play(s, 0, { type: 'takeFaceUp' }, { type: 'resetTurn' });
    expect(back.faceUp?.value).toBe(6);
    expect(back.players[0]!.rack).toHaveLength(2);
  });
});

describe('robbery', () => {
  function robScenario(meld: Meld, rackLabels: string, round: 1 | 2 | 4 | 6 = 1) {
    const rack = tiles(rackLabels);
    const s = scenario({ round, racks: [rack, tiles('B5')], melds: [meld], firstMeldCycle: [2, 2] });
    return { rack, s: play(s, 0, { type: 'draw', source: 'talon' }) };
  }
  const cellId = (m: Meld, value: number) => m.cells.find((c) => !c.tile.joker && c.tile.value === value)!.tile.id;

  it('B3-B4-B5 + B6 takes B4 or B5 (5 for 5)', () => {
    const meld = run(1, 1, 'B3 B4 B5');
    const { rack, s } = robScenario(meld, 'B6 R1');
    const after = play(s, 0, { type: 'rob', meldId: 1, add: { tileId: id(rack, 'B6'), pos: 6 }, take: [cellId(meld, 4)] });
    expect((after.melds[0] as RunMeld).cells.map((c) => c.pos)).toEqual([3, 5, 6]);
    expect(after.players[0]!.stolen.map((x) => x.points)).toEqual([5]);
    expect(after.melds[0]!.ownerPoints).toBe(15);
    expect(refused(s, 0, { type: 'rob', meldId: 1, add: { tileId: id(rack, 'B6'), pos: 6 }, take: [cellId(meld, 3)] })).toMatch(/end tiles/);
  });

  it('Y7-Y8-Y9 + Y10 takes Y8 and Y9 (10 for 5+5), leaving a 2-tile meld', () => {
    const meld = run(1, 1, 'Y7 Y8 Y9');
    const { rack, s } = robScenario(meld, 'Y10 R1');
    const after = play(s, 0, { type: 'rob', meldId: 1, add: { tileId: id(rack, 'Y10'), pos: 10 }, take: [cellId(meld, 8), cellId(meld, 9)] });
    expect((after.melds[0] as RunMeld).cells.map((c) => c.pos)).toEqual([7, 10]);
    expect(after.players[0]!.substitutePoints).toBe(0);
  });

  it('R8-R9-R10 + R11 can take R9 plus a 5-point substitute tile', () => {
    const meld = run(1, 1, 'R8 R9 R10');
    const { rack, s } = robScenario(meld, 'R11 B1');
    const after = play(s, 0, { type: 'rob', meldId: 1, add: { tileId: id(rack, 'R11'), pos: 11 }, take: [cellId(meld, 9)] });
    expect(after.players[0]!.substitutePoints).toBe(5);
    expect(after.melds[0]!.ownerPoints).toBe(20);
  });

  it('gives a full substitute tile when there are no middle tiles', () => {
    const meld = run(1, 1, 'Y7 Y10', 7);
    meld.cells[1]!.pos = 10;
    const { rack, s } = robScenario(meld, 'Y11 R1');
    const after = play(s, 0, { type: 'rob', meldId: 1, add: { tileId: id(rack, 'Y11'), pos: 11 }, take: [] });
    expect(after.players[0]!.substitutePoints).toBe(10);
    expect(after.melds[0]!.cells).toHaveLength(3);
  });

  it('never takes a joker', () => {
    const meld = run(1, 1, 'B3 J B5');
    const { rack, s } = robScenario(meld, 'B6 R1');
    const joker = meld.cells[1]!.tile.id;
    expect(refused(s, 0, { type: 'rob', meldId: 1, add: { tileId: id(rack, 'B6'), pos: 6 }, take: [joker] })).toMatch(/joker/);
  });

  it('is only allowed from the cycle after the first meld', () => {
    const rack = tiles('B6 R1');
    const s = scenario({ racks: [rack, tiles('B5')], melds: [run(1, 1, 'B3 B4 B5')], firstMeldCycle: [3, 2] });
    const drawn = play(s, 0, { type: 'draw', source: 'talon' });
    expect(refused(drawn, 0, { type: 'rob', meldId: 1, add: { tileId: id(rack, 'B6'), pos: 6 }, take: [] })).toMatch(/cycle after/);
  });

  it('round 2: add the missing colour and take any tile', () => {
    const meld = set(1, 1, 'R4 B4 Y4');
    const { rack, s } = robScenario(meld, 'G4 R1', 2);
    const r4 = meld.cells[0]!.tile.id;
    const after = play(s, 0, { type: 'rob', meldId: 1, add: { tileId: id(rack, 'G4'), color: 'green' }, take: [r4] });
    expect((after.melds[0] as SetMeld).cells.map((c) => c.color).sort()).toEqual(['blue', 'green', 'yellow']);
    const full = set(2, 1, 'R4 B4 Y4 G4');
    const f = robScenario(full, 'R4 R1', 2);
    expect(refused(f.s, 0, { type: 'rob', meldId: 2, add: { tileId: id(f.rack, 'R4'), color: 'red' }, take: [] })).toMatch(/all 4 colours/);
  });

  it('round 4: sets cannot be robbed', () => {
    const meld = set(1, 1, 'R4 B4 Y4 G4');
    const { rack, s } = robScenario(meld, 'R4 R1', 4);
    expect(refused(s, 0, { type: 'rob', meldId: 1, add: { tileId: id(rack, 'R4'), color: 'red' }, take: [] })).toMatch(/round 4/);
  });

  it('round 6: Y3-G3-R3-B3-B3 + G3 takes a B3', () => {
    const meld = set(1, 1, 'Y3 G3 R3 B3 B3');
    const { rack, s } = robScenario(meld, 'G3 R1', 6);
    const b3 = meld.cells[3]!.tile.id;
    const after = play(s, 0, { type: 'rob', meldId: 1, add: { tileId: id(rack, 'G3'), color: 'green' }, take: [b3] });
    expect((after.melds[0] as SetMeld).cells.map((c) => c.color).sort()).toEqual(['blue', 'green', 'green', 'red', 'yellow']);
    const y3 = meld.cells[0]!.tile.id;
    expect(refused(s, 0, { type: 'rob', meldId: 1, add: { tileId: id(rack, 'G3'), color: 'green' }, take: [y3] })).toBeTruthy();
  });
});

describe('joker swap', () => {
  it('puts the joker on the rack; it must be laid before the discard (Dave, 2026-12-17)', () => {
    const rack = tiles('B4 R7 R8 B11');
    const meld = run(1, 1, 'B3 J B5');
    const s = play(scenario({ racks: [rack, tiles('B5')], melds: [meld], firstMeldCycle: [2, 2] }), 0, { type: 'draw', source: 'talon' });
    const joker = meld.cells[1]!.tile.id;
    const swapped = play(s, 0, { type: 'swapJoker', meldId: 1, jokerId: joker, tileId: id(rack, 'B4') });
    expect(swapped.players[0]!.rack.some((x) => x.id === joker)).toBe(true);
    expect(swapped.turn.swappedJokers).toEqual([joker]);
    expect(refused(swapped, 0, { type: 'discard', tileId: id(rack, 'B11') })).toMatch(/swapped joker/);
    expect(refused(swapped, 0, { type: 'discard', tileId: joker })).toMatch(/swapped joker/);
    const used = play(swapped, 0, {
      type: 'lay',
      melds: [{ kind: 'run', cells: [{ tileId: id(rack, 'R7'), pos: 7 }, { tileId: id(rack, 'R8'), pos: 8 }, { tileId: joker, pos: 9 }] }],
    });
    expect(play(used, 0, { type: 'discard', tileId: id(rack, 'B11') }).turn.seat).toBe(1);
  });

  it('allows other moves between the swap and laying the joker', () => {
    const rack = tiles('B4 R7 R8 B11');
    const meld = run(1, 1, 'B3 J B5');
    const s = scenario({ racks: [rack, tiles('B5')], melds: [meld], firstMeldCycle: [2, 2] });
    const joker = meld.cells[1]!.tile.id;
    const swapped = play(s, 0, { type: 'swapJoker', meldId: 1, jokerId: joker, tileId: id(rack, 'B4') });
    const drawn = play(swapped, 0, { type: 'draw', source: 'talon' });
    const used = play(drawn, 0, {
      type: 'lay',
      melds: [{ kind: 'run', cells: [{ tileId: joker, pos: 6 }, { tileId: id(rack, 'R7'), pos: 7 }, { tileId: id(rack, 'R8'), pos: 8 }] }],
    });
    expect(used.turn.swappedJokers).toEqual([joker]);
    expect(used.players[0]!.rack.some((x) => x.id === joker)).toBe(false);
  });

  it('needs the exact tile the joker stands for', () => {
    const rack = tiles('B6 R1');
    const meld = run(1, 1, 'B3 J B5');
    const s = play(scenario({ racks: [rack, tiles('B5')], melds: [meld], firstMeldCycle: [2, 2] }), 0, { type: 'draw', source: 'talon' });
    expect(refused(s, 0, { type: 'swapJoker', meldId: 1, jokerId: meld.cells[1]!.tile.id, tileId: id(rack, 'B6') })).toMatch(/stands for/);
  });
});

describe('joker in a set (Dave, 2026-12-16)', () => {
  it('stands for any missing colour: J-Y5-G5 takes B5 or R5, but not Y5', () => {
    const meld = set(1, 1, 'J:red Y5 G5');
    const rack = tiles('B5 Y5 R7 R8');
    const s = play(scenario({ round: 2, racks: [rack, tiles('B9')], melds: [meld], firstMeldCycle: [2, 2] }), 0, { type: 'draw', source: 'talon' });
    const joker = meld.cells[0]!.tile.id;
    expect(refused(s, 0, { type: 'swapJoker', meldId: 1, jokerId: joker, tileId: id(rack, 'Y5') })).toMatch(/already in the set/);
    const swapped = play(s, 0, { type: 'swapJoker', meldId: 1, jokerId: joker, tileId: id(rack, 'B5') });
    expect((swapped.melds[0] as SetMeld).cells.map((c) => c.color).sort()).toEqual(['blue', 'green', 'yellow']);
    expect(swapped.turn.swappedJokers).toEqual([joker]);
  });
});

describe('Dave\'s answers (2026-12-15)', () => {
  it('allows joker swaps only from the cycle after the first meld', () => {
    const rack = tiles('B4 R7 R8');
    const meld = run(1, 1, 'B3 J B5');
    for (const first of [null, 3]) {
      const s = play(scenario({ racks: [rack, tiles('B5')], melds: [meld], firstMeldCycle: [first, 2] }), 0, { type: 'draw', source: 'talon' });
      expect(refused(s, 0, { type: 'swapJoker', meldId: 1, jokerId: meld.cells[1]!.tile.id, tileId: id(rack, 'B4') })).toMatch(/cycle after/);
    }
  });

  it('round 6: when only jokers stand for the doubled colour, swap instead of robbing', () => {
    const meld = set(1, 1, 'Y3 G3 R3 J:blue J:blue');
    const rack = tiles('G3 B3 R1');
    const s = play(scenario({ round: 6, racks: [rack, tiles('B5')], melds: [meld], firstMeldCycle: [2, 2] }), 0, { type: 'draw', source: 'talon' });
    expect(refused(s, 0, { type: 'rob', meldId: 1, add: { tileId: id(rack, 'G3'), color: 'green' }, take: [] })).toMatch(/swap a joker/);
    const swapped = play(s, 0, { type: 'swapJoker', meldId: 1, jokerId: meld.cells[3]!.tile.id, tileId: id(rack, 'B3') });
    expect(swapped.turn.swappedJokers).toEqual([meld.cells[3]!.tile.id]);
  });

  it('ends a stuck round when every player agrees, with no winner', () => {
    const melds = [run(1, 0, 'R4 R5 R6')];
    let s = scenario({ racks: [tiles('B9'), tiles('Y13'), tiles('G2')], melds, firstMeldCycle: [2, null, null] });
    s = play(s, 0, { type: 'agreeToEnd', agree: true });
    s = play(s, 1, { type: 'agreeToEnd', agree: true });
    expect(s.phase).toBe('play');
    s = play(s, 2, { type: 'agreeToEnd', agree: true });
    expect(s.phase).toBe('roundOver');
    expect(s.roundResults[0]!.winner).toBeNull();
    expect(s.roundResults[0]!.scores.map((x) => x.total)).toEqual([15 - 5, -100, -100]);
  });
});

describe('winning and scoring', () => {
  it('ends the round and scores everyone', () => {
    const rack0 = tiles('R7 B9');
    const melds = [run(1, 0, 'R4 R5 R6'), run(2, 1, 'B10 B11 B12')];
    const s = scenario({ racks: [rack0, tiles('Y13 J'), tiles('G2')], melds, firstMeldCycle: [2, 2, null], discards: [[], [], [t('R8')]] });
    s.players[0]!.stolen.push({ tile: t('Y5'), points: 5 });
    const end = play(
      s,
      0,
      { type: 'draw', source: 'right' },
      { type: 'extend', meldId: 1, cells: [{ tileId: id(rack0, 'R7'), pos: 7 }, { tileId: s.discards[2]![0]!.id, pos: 8 }] },
      { type: 'discard', tileId: id(rack0, 'B9') },
    );
    expect(end.phase).toBe('roundOver');
    const result = end.roundResults[0]!;
    expect(result.winner).toBe(0);
    expect(result.winType).toBe('normal');
    expect(result.scores.map((x) => x.total)).toEqual([25 + 5 + 100, 30 - 15, -100]);
  });

  it('uses the -50 joker penalty setting', () => {
    const rack0 = tiles('R7 B9');
    const melds = [run(1, 0, 'R4 R5 R6'), run(2, 1, 'B10 B11 B12')];
    const s = scenario({ racks: [rack0, tiles('J'), tiles('G2')], melds, firstMeldCycle: [2, 2, 2], settings: { jokerPenalty: 50 } });
    s.talon = tiles('K1');
    const end = play(s, 0, { type: 'draw', source: 'talon' }, { type: 'extend', meldId: 1, cells: [{ tileId: id(rack0, 'R7'), pos: 7 }] });
    const k = end.players[0]!.rack.find((x) => x.value === 1)!;
    const fin = play(end, 0, { type: 'discard', tileId: k.id });
    expect(fin.phase).toBe('play');
    const done = play(scenario({ racks: [tiles('R7 B9'), tiles('J'), tiles('G2')], melds: [run(1, 0, 'R4 R5 R6'), run(2, 1, 'B10 B11 B12')], firstMeldCycle: [2, 2, 2], settings: { jokerPenalty: 50 }, talon: tiles('R8') }), 0,
      { type: 'draw', source: 'talon' },
    );
    const r = done.players[0]!.rack;
    const fin2 = play(done, 0, { type: 'extend', meldId: 1, cells: [{ tileId: id(r, 'R7'), pos: 7 }, { tileId: id(r, 'R8'), pos: 8 }] }, { type: 'discard', tileId: id(r, 'B9') });
    expect(fin2.roundResults[0]!.scores[1]!.total).toBe(30 - 50);
  });

  it('super rummy in the second cycle (+300), rummy later (+200)', () => {
    for (const [cycle, type, bonus] of [[2, 'superRummy', 300], [3, 'rummy', 200]] as const) {
      const rack = tiles('R4 R5 R6 B9');
      const s = scenario({ racks: [rack, tiles('B5')], cycle, talon: tiles('R7') });
      const end = play(
        s,
        0,
        { type: 'draw', source: 'talon' },
        { type: 'lay', melds: [{ kind: 'run', cells: [4, 5, 6].map((v) => ({ tileId: id(rack, `R${v}`), pos: v })).concat([{ tileId: s.talon[0]!.id, pos: 7 }]) }] },
        { type: 'discard', tileId: id(rack, 'B9') },
      );
      expect(end.roundResults[0]!.winType).toBe(type);
      expect(end.roundResults[0]!.scores[0]!.total).toBe(20 + bonus);
    }
  });
});

describe('drawn tiles', () => {
  it('remembers which tiles were drawn this turn', () => {
    const s = scenario({ racks: [tiles('R5'), tiles('B5'), tiles('Y5'), tiles('G5')], discards: [[], [t('B9')], [], []] });
    const after = play(s, 0, { type: 'draw', source: 'talon' }, { type: 'drawOpposite', ds: 1 });
    expect(after.turn.drawnIds).toEqual([s.talon.at(-1)!.id, s.discards[1]![0]!.id]);
  });
});

describe('keeping a tile to discard', () => {
  it('refuses a lay that would leave nothing to discard', () => {
    const rack = tiles('R4 R5 R6');
    const s = play(scenario({ racks: [rack, tiles('B5')], talon: tiles('B9') }), 0, { type: 'draw', source: 'talon' });
    const drawn = s.players[0]!.rack.find((x) => x.value === 9)!;
    const all = { kind: 'run' as const, cells: [...[4, 5, 6].map((v) => ({ tileId: id(rack, `R${v}`), pos: v }))] };
    // Laying R4-R6 keeps B9 to discard: fine. Laying everything is refused.
    play(s, 0, { type: 'lay', melds: [all] });
    const s2 = play(scenario({ racks: [rack, tiles('B5')], talon: tiles('R7') }), 0, { type: 'draw', source: 'talon' });
    const r7 = s2.players[0]!.rack.find((x) => x.value === 7)!;
    expect(refused(s2, 0, { type: 'lay', melds: [{ kind: 'run', cells: [...all.cells, { tileId: r7.id, pos: 7 }] }] })).toMatch(/Keep one tile/);
    expect(drawn).toBeTruthy();
  });
});

describe('drawing after laying (Dave, 2026-12-15)', () => {
  it('allows opposite DS draws after laying, also to get a tile to discard', () => {
    const rack = tiles('R4 R5 R6 R7');
    const s = scenario({ racks: [rack, tiles('B5'), tiles('Y5'), tiles('G5')], talon: tiles('R8'), discards: [[], [t('B9')], [], []] });
    const drawn = play(s, 0, { type: 'draw', source: 'talon' });
    const r8 = drawn.players[0]!.rack.find((x) => x.value === 8)!;
    const laid = play(drawn, 0, {
      type: 'lay',
      melds: [{ kind: 'run', cells: [...[4, 5, 6, 7].map((v) => ({ tileId: id(rack, `R${v}`), pos: v })), { tileId: r8.id, pos: 8 }] }],
    });
    expect(laid.players[0]!.rack).toHaveLength(0);
    expect(refused(laid, 0, { type: 'draw', source: 'right' })).toMatch(/only one/);
    const took = play(laid, 0, { type: 'drawOpposite', ds: 1 });
    const end = play(took, 0, { type: 'discard', tileId: took.players[0]!.rack[0]!.id });
    expect(end.phase).toBe('roundOver');
  });

  it('allows the talon draw after laying and opposite draws', () => {
    const rack = tiles('R4 R5 R6 B1');
    const s = scenario({ racks: [rack, tiles('B5'), tiles('Y5'), tiles('G5')], discards: [[], [t('B9')], [], []] });
    const after = play(
      s,
      0,
      { type: 'drawOpposite', ds: 1 },
      { type: 'lay', melds: [{ kind: 'run', cells: [4, 5, 6].map((v) => ({ tileId: id(rack, `R${v}`), pos: v })) }] },
      { type: 'draw', source: 'talon' },
    );
    expect(after.players[0]!.rack).toHaveLength(3);
    expect(refused(after, 0, { type: 'draw', source: 'talon' })).toMatch(/only one/);
  });

  it('forbids talon and right DS after taking the face-up tile', () => {
    const s = scenario({ racks: [tiles('R4 B9'), tiles('B5')], faceUp: t('R6') });
    const took = play(s, 0, { type: 'takeFaceUp' });
    expect(refused(took, 0, { type: 'draw', source: 'talon' })).toMatch(/face-up/);
  });

  it('keeps a tile drawn after laying when the lays are undone', () => {
    const rack = tiles('R4 R5 R6 B1');
    const s = scenario({ racks: [rack, tiles('B5'), tiles('Y5'), tiles('G5')], discards: [[], [t('B9')], [], []] });
    const after = play(
      s,
      0,
      { type: 'draw', source: 'talon' },
      { type: 'lay', melds: [{ kind: 'run', cells: [4, 5, 6].map((v) => ({ tileId: id(rack, `R${v}`), pos: v })) }] },
      { type: 'drawOpposite', ds: 1 },
      { type: 'resetTurn' },
    );
    expect(after.players[0]!.rack).toHaveLength(6);
    expect(after.discards[1]).toHaveLength(0);
  });
});

describe('quick game (Dave, 2026-12-17)', () => {
  it('plays just the chosen round, then the match is over', async () => {
    const { createGame } = await import('../src/game.js');
    const g = createGame({ playerCount: 3, seed: 7, settings: { onlyRound: 4 } });
    expect(g.round).toBe(4);
    const over = { ...structuredClone(g), phase: 'roundOver' as const };
    const next = play(over, 0, { type: 'nextRound' });
    expect(next.phase).toBe('matchOver');
  });
});
