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
export function useTableFx(view: PlayerView): 'confetti' | 'fireworks' | null {
  const prev = useRef<PlayerView | null>(null);
  const [celebrate, setCelebrate] = useState<'confetti' | 'fireworks' | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = view;
    if (!p || p.round !== view.round) return;
    if (p.phase !== view.phase) {
      if (view.phase === 'matchOver') {
        play('matchWin');
        setCelebrate('fireworks');
      } else if (view.phase === 'roundOver') {
        const won = view.roundResults[view.roundResults.length - 1]?.winner === view.seat;
        play(won ? 'roundWin' : 'roundEnd');
        if (won) setCelebrate('confetti');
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
  return celebrate;
}
