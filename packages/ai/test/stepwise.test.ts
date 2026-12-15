import { expect, it } from 'vitest';
import { type GameState, applyAction, createGame, createRng, viewFor } from '@faromi/engine';
import { PERSONALITIES, nextAction, playBotTurn } from '../src/index.js';

// Mimics the web app: one action at a time, at most 40 per turn, then playBotTurn.
it('step-by-step bot play never stalls', () => {
  let stalls = 0, fallbacks = 0, matches = 0, rounds = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const n = 2 + (seed % 3);
    const bots = [0, 1, 2, 3].slice(0, n).map((i) => PERSONALITIES[(seed + i) % PERSONALITIES.length]!);
    const rng = createRng(seed * 13 + 5);
    const r = () => rng.next();
    let s: GameState = createGame({ playerCount: n, seed, settings: seed % 2 ? {} : { jokers: 2 } });
    let key = '', steps = 0, roundTurns = 0;
    for (let guard = 0; guard < 200000 && s.phase !== 'matchOver'; guard++) {
      if (s.phase === 'roundOver') {
        rounds++; roundTurns = 0;
        const x = applyAction(s, 0, { type: 'nextRound' });
        if (!x.ok) throw new Error(x.error);
        s = x.state; continue;
      }
      if (s.phase === 'swap') {
        for (let seat = 0; seat < n; seat++) if (s.players[seat]!.swapOffer === null) s = playBotTurn(s, seat, bots[seat]!, r).state;
        continue;
      }
      const seat = s.turn.seat;
      const k = `${s.round}-${s.turnIndex}`;
      if (k !== key) { key = k; steps = 0; roundTurns++; }
      if (roundTurns > 600) {
        for (let p = 0; p < n; p++) { const x = applyAction(s, p, { type: 'agreeToEnd', agree: true }); if (x.ok) s = x.state; }
        continue;
      }
      steps++;
      const a = nextAction(viewFor(s, seat), bots[seat]!, r);
      const res = steps < 40 ? applyAction(s, seat, a) : ({ ok: false } as const);
      if (res.ok) { s = res.state; continue; }
      fallbacks++;
      const before = s;
      s = playBotTurn(s, seat, bots[seat]!, r).state;
      if (s === before || (s.phase === 'play' && `${s.round}-${s.turnIndex}` === k)) { stalls++; break; }
    }
    if (s.phase === 'matchOver') matches++;
  }

  expect(stalls).toBe(0);
  expect(matches).toBe(10);
}, 600000);
