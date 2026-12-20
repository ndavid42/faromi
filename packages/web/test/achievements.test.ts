import { beforeEach, describe, expect, it } from 'vitest';
import { type GameState, applyAction, createGame, createRng, viewFor } from '@faromi/engine';
import { PERSONALITIES, playBotTurn } from '@faromi/ai';
import { checkRoundEnd, loadAch, mergeProgressIn, totals, unlockNow } from '../src/achievements';
import { cleanProgress, mergeProgress } from '@faromi/engine';
import { BADGES } from '../src/achievements/icons';

const store: Record<string, string> = {};
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => void (store[k] = v),
  removeItem: (k: string) => void delete store[k],
};

/** Plays a whole match with bots and shows the human seat 0's view at every round end. */
function playMatch(seed: number, bots: string[], onEnd: (g: GameState) => void): GameState {
  const ps = bots.map((id) => PERSONALITIES.find((p) => p.id === id)!);
  const rng = createRng(seed);
  const r = () => rng.next();
  let g = createGame({ playerCount: 4, seed, settings: {} });
  for (let i = 0; i < 100000 && g.phase !== 'matchOver'; i++) {
    if (g.phase === 'roundOver') {
      onEnd(g);
      g = (applyAction(g, 0, { type: 'nextRound' }) as { state: GameState }).state;
      continue;
    }
    if (g.phase === 'swap') {
      for (let s = 0; s < 4; s++) if (g.players[s]!.swapOffer === null) g = playBotTurn(g, s, ps[s]!, r).state;
      continue;
    }
    g = playBotTurn(g, g.turn.seat, ps[g.turn.seat]!, r).state;
    if (g.phase === 'play' && g.turn.cycle > 120) for (let p = 0; p < 4; p++) g = (applyAction(g, p, { type: 'agreeToEnd', agree: true }) as { state: GameState }).state;
  }
  onEnd(g);
  return g;
}

describe('achievements', () => {
  beforeEach(() => {
    for (const k of Object.keys(store)) delete store[k];
  });

  it('every badge has a unique id, a group and both languages', () => {
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length);
    for (const b of BADGES) expect(b.hu[0] && b.hu[1] && b.en[0] && b.en[1]).toBeTruthy();
  });

  it('counts a match once, however often its end is shown', () => {
    const ctx = { seat: 0, bots: [null, 'zoli', 'erzsi', 'zoli'], online: false };
    const g = playMatch(7, ['zoli', 'zoli', 'erzsi', 'zoli'], (g) => {
      checkRoundEnd(viewFor(g, 0), ctx);
      checkRoundEnd(viewFor(g, 0), ctx);
    });
    const s = loadAch();
    expect(totals(s).matches).toBe(1);
    expect(s.seenRounds.length).toBe(6);
    const won = g.roundResults.some((r) => r.winner === 0);
    expect(!!s.unlocked.firstRound).toBe(won);
    const noMelds = g.roundResults.filter((r) => r.scores[0]!.noMeld).length;
    expect(!!s.unlocked.clean).toBe(noMelds === 0);
    expect(!!s.unlocked.caughtOut).toBe(noMelds > 0);
  });

  it('gives nothing in hot-seat with two people at the device', () => {
    const ctx = { seat: 0, bots: [null, null, 'zoli', 'zoli'], online: false };
    playMatch(8, ['zoli', 'zoli', 'zoli', 'zoli'], (g) => checkRoundEnd(viewFor(g, 0), ctx));
    expect(Object.keys(loadAch().unlocked)).toEqual([]);
    expect(totals().matches).toBe(0);
  });

  it('unlocks once', () => {
    unlockNow('csabi');
    const at = loadAch().unlocked.csabi;
    unlockNow('csabi');
    expect(loadAch().unlocked.csabi).toBe(at);
    unlockNow('noSuchThing');
    expect(loadAch().unlocked.noSuchThing).toBeUndefined();
  });

  it('takes over the old plain counters as this device\'s', () => {
    store['faromi-achievements-v1'] = JSON.stringify({ unlocked: {}, rummyTotal: 4, jokerSwapsTotal: 2, matches: 9, days: [] });
    const s = loadAch();
    expect(totals(s)).toEqual({ rummy: 4, jokers: 2, matches: 9 });
    expect(loadAch().device).toBe(s.device);
  });

  it('merges progress from other devices without counting twice, and unlocks what it adds up to', () => {
    store['faromi-achievements-v1'] = JSON.stringify({ unlocked: {}, device: 'here', counts: { here: { rummy: 6, jokers: 0, matches: 9 } }, days: ['2026-12-01'] });
    const other = { days: ['2026-12-02'], roundTypesWon: [1, 2], botsBeaten: ['kata'], counts: { there: { rummy: 4, jokers: 1, matches: 1 }, here: { rummy: 2, jokers: 0, matches: 3 } } };
    mergeProgressIn(other);
    mergeProgressIn(other);
    const s = loadAch();
    expect(totals(s)).toEqual({ rummy: 10, jokers: 1, matches: 10 });
    expect(s.days).toEqual(['2026-12-01', '2026-12-02']);
    expect(Object.keys(s.unlocked).sort()).toEqual(['rummyMaster', 'ten']);
  });

  it('cleans untrusted progress', () => {
    const p = cleanProgress({ days: ['x', '2026-01-01', '2026-01-01'], roundTypesWon: [0, 3, 9], botsBeaten: ['Bad!', 'zoli'], counts: { 'a b': { rummy: 1 }, ok: { rummy: -5, jokers: 2.7 } } });
    expect(p).toEqual({ days: ['2026-01-01'], roundTypesWon: [3], botsBeaten: ['zoli'], counts: { ok: { rummy: 0, jokers: 2, matches: 0 } } });
    expect(mergeProgress(p, cleanProgress(null))).toEqual(p);
  });
});
