import type { PlayerView } from '@faromi/engine';
import { useEffect, useRef, useState } from 'react';
import { play } from './sound';

const tilesOnTable = (v: PlayerView) => v.melds.reduce((n, m) => n + m.cells.length, 0);
const stolenCount = (v: PlayerView) => v.stolen.reduce((n, s) => n + s.length, 0) + v.substitutePoints.reduce((a, b) => a + b, 0);
const dsCount = (v: PlayerView) => v.discards.reduce((n, d) => n + d.count, 0);

/**
 * Sounds for what just happened on the table (compared with the previous view), and the
 * celebration to show: confetti when you win a round, fireworks when the match ends.
 */
export interface RummyBurst {
  winner: number;
  type: 'rummy' | 'superRummy';
  /** Changes for every new burst, so the same winner twice still shows again. */
  key: number;
}

export function useTableFx(view: PlayerView): { celebrate: 'confetti' | 'fireworks' | null; burst: RummyBurst | null } {
  const prev = useRef<PlayerView | null>(null);
  const [celebrate, setCelebrate] = useState<'confetti' | 'fireworks' | null>(null);
  const [burst, setBurst] = useState<RummyBurst | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = view;
    if (!p || p.round !== view.round) return;
    if (p.phase !== view.phase) {
      if (view.phase === 'matchOver') {
        play('matchWin');
        setCelebrate('fireworks');
      }
      if (view.phase === 'roundOver' || view.phase === 'matchOver') {
        const last = view.roundResults[view.roundResults.length - 1];
        const won = last?.winner === view.seat;
        if (view.phase === 'roundOver') {
          play(won ? 'roundWin' : 'roundEnd');
          if (won) setCelebrate(last?.winType === 'normal' ? 'confetti' : 'fireworks');
        }
        // Going rummy is a pro move: everyone at the table sees it.
        if (last && last.winner !== null && (last.winType === 'rummy' || last.winType === 'superRummy')) {
          setBurst({ winner: last.winner, type: last.winType, key: view.roundResults.length });
        }
      }
      return;
    }
    if (view.phase !== 'play') return;
    if (stolenCount(view) > stolenCount(p)) play('rob');
    else if (tilesOnTable(view) > tilesOnTable(p)) play('lay');
    else if (dsCount(view) > dsCount(p)) play('discard');
    else if (view.rack.length > p.rack.length || view.talonCount < p.talonCount || dsCount(view) < dsCount(p)) play('draw');
    if (view.talonCount > p.talonCount) play('shuffle');
    const mine = view.turn.seat === view.seat;
    if (mine && p.turn.seat !== view.seat) setTimeout(() => play('turn'), 220);
  }, [view]);
  useEffect(() => {
    if (!burst) return;
    const id = setTimeout(() => setBurst(null), 4200);
    return () => clearTimeout(id);
  }, [burst]);
  return { celebrate, burst };
}
