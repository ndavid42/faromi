import { expect, it } from 'vitest';
import { type GameState, applyAction, createGame, createRng } from '@faromi/engine';
import { PERSONALITIES, playBotTurn } from '../src/index.js';

// Hard bots keep their first meld back when only a few tiles are missing, to go rummy.
it('hard bots sometimes go rummy (lay everything in one turn)', () => {
  const erzsi = PERSONALITIES.find((p) => p.id === 'erzsi')!;
  const types: Record<string, number> = {};
  for (let seed = 1; seed <= 4; seed++) {
    const rng = createRng(seed);
    const r = () => rng.next();
    let s: GameState = createGame({ playerCount: 4, seed, settings: {} });
    for (let guard = 0; guard < 100000 && s.phase !== 'matchOver'; guard++) {
      if (s.phase === 'roundOver') { s = (applyAction(s, 0, { type: 'nextRound' }) as { state: GameState }).state; continue; }
      if (s.phase === 'swap') { for (let seat = 0; seat < 4; seat++) if (s.players[seat]!.swapOffer === null) s = playBotTurn(s, seat, erzsi, r).state; continue; }
      s = playBotTurn(s, s.turn.seat, erzsi, r).state;
      if (s.phase === 'play' && s.turn.cycle > 120) for (let p = 0; p < 4; p++) s = (applyAction(s, p, { type: 'agreeToEnd', agree: true }) as { state: GameState }).state;
    }
    for (const rr of s.roundResults) if (rr.winType) types[rr.winType] = (types[rr.winType] ?? 0) + 1;
  }
  expect((types.rummy ?? 0) + (types.superRummy ?? 0)).toBeGreaterThan(0);
}, 120000);
