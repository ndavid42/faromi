import { describe, expect, it } from 'vitest';
import { type GameState, applyAction, createGame, createRng } from '@faromi/engine';
import { PERSONALITIES, type Personality, chooseSwap, playBotTurn } from '../src/index.js';

export interface MatchStats {
  rounds: number;
  wins: number[];
  winTypes: Record<string, number>;
  stuckRounds: number;
  turns: number;
  totals: number[];
  fallbacks: number;
}

/** Plays a whole match between bots; a round over 600 turns ends by agreement. */
export function simulateMatch(bots: Personality[], seed: number, settings = {}): MatchStats {
  const rng = createRng(seed * 7 + 1);
  const r = () => rng.next();
  let s: GameState = createGame({ playerCount: bots.length, seed, settings });
  const stats: MatchStats = { rounds: 0, wins: bots.map(() => 0), winTypes: {}, stuckRounds: 0, turns: 0, totals: [], fallbacks: 0 };
  let roundTurns = 0;
  for (let guard = 0; guard < 20000; guard++) {
    if (s.phase === 'matchOver') break;
    if (s.phase === 'roundOver') {
      const res = s.roundResults.at(-1)!;
      stats.rounds++;
      if (res.winner !== null) {
        stats.wins[res.winner]!++;
        stats.winTypes[res.winType!] = (stats.winTypes[res.winType!] ?? 0) + 1;
      } else stats.stuckRounds++;
      const n = applyAction(s, 0, { type: 'nextRound' });
      if (!n.ok) throw new Error(n.error);
      s = n.state;
      roundTurns = 0;
      continue;
    }
    if (s.phase === 'swap') {
      for (let seat = 0; seat < bots.length; seat++) s = playBotTurn(s, seat, bots[seat]!, r).state;
      continue;
    }
    const seat = s.turn.seat;
    const before = s.turnIndex;
    const res = playBotTurn(s, seat, bots[seat]!, r);
    s = res.state;
    if (res.actions.some((a) => a.type === 'resetTurn')) stats.fallbacks++;
    if (s.phase === 'play' && s.turnIndex === before) throw new Error(`Bot ${seat} could not finish its turn: ${JSON.stringify(res.actions)}`);
    stats.turns++;
    roundTurns++;
    if (roundTurns > 600 && s.phase === 'play') {
      for (let k = 0; k < bots.length; k++) {
        const a = applyAction(s, k, { type: 'agreeToEnd', agree: true });
        if (a.ok) s = a.state;
      }
    }
  }
  stats.totals = s.totals;
  return stats;
}

const by = (id: string) => PERSONALITIES.find((p) => p.id === id)!;

describe('bot simulations', () => {
  it('bots finish full matches with every player count and setting', () => {
    const configs: [Personality[], object][] = [
      [[by('bence'), by('olga'), by('gizi'), by('kata')], {}],
      [[by('bence'), by('olga'), by('tibi')], { jokers: 2, jokerPenalty: 50 }],
      [[by('gizi'), by('kata')], { fourthColor: 'black' }],
    ];
    for (const [bots, settings] of configs) {
      for (let seed = 1; seed <= 3; seed++) {
        const st = simulateMatch(bots, seed, settings);
        expect(st.rounds).toBe(6);
      }
    }
  }, 120000);

  it('normal bots beat easy bots', () => {
    let normal = 0;
    let easy = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const bots = seed % 2 ? [by('bence'), by('kata'), by('olga'), by('tibi')] : [by('kata'), by('bence'), by('tibi'), by('olga')];
      const st = simulateMatch(bots, 100 + seed);
      bots.forEach((b, i) => (b.level === 'normal' ? (normal += st.totals[i]!) : (easy += st.totals[i]!)));
    }
    expect(normal).toBeGreaterThan(easy);
  }, 120000);

  it('hard bots beat normal bots', () => {
    let hard = 0;
    let normal = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const bots = seed % 2 ? [by('zoli'), by('bence'), by('erzsi'), by('olga')] : [by('bence'), by('zoli'), by('olga'), by('erzsi')];
      const st = simulateMatch(bots, 500 + seed);
      bots.forEach((b, i) => (b.level === 'hard' ? (hard += st.totals[i]!) : (normal += st.totals[i]!)));
    }
    expect(hard).toBeGreaterThan(normal);
  }, 180000);

  it('bots offer spare duplicates only in run-only rounds', () => {
    const t = (id: number, color: 'red' | 'blue', value: number) => ({ id, joker: false, color, value });
    const view = (round: number) =>
      ({ phase: 'swap', round, mySwapOffer: null, rack: [t(1, 'red', 5), t(2, 'red', 5), t(3, 'blue', 9), t(4, 'blue', 2)] }) as never;
    expect(chooseSwap(view(1), by('bence'))).toEqual({ type: 'offerSwap', tileIds: [2] });
    expect(chooseSwap(view(2), by('bence'))).toEqual({ type: 'offerSwap', tileIds: [] });
  });
});
