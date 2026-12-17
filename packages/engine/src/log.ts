/** A short, language-free note of what a player did, for the table's action log. */
import { type Action, type GameState, rightDs } from './game.js';
import type { Tile } from './tiles.js';

export type LogEntry =
  | { kind: 'talon'; seat: number }
  | { kind: 'take'; seat: number; tile: Tile }
  | { kind: 'adulap'; seat: number }
  | { kind: 'lay'; seat: number; n: number }
  | { kind: 'extend'; seat: number }
  | { kind: 'rob'; seat: number; owner: number }
  | { kind: 'swapJoker'; seat: number }
  | { kind: 'discard'; seat: number; tile: Tile }
  /** The empty talon was rebuilt from the discard stacks (their top tiles stay). */
  | { kind: 'reshuffle'; seat: number };

/** Describes an action, given the state just before it was applied. */
export function describeAction(before: GameState, seat: number, action: Action): LogEntry | null {
  switch (action.type) {
    case 'draw': {
      if (action.source === 'talon') return { kind: 'talon', seat };
      const ds = before.discards[rightDs(before, seat)]!;
      const tile = ds[ds.length - 1];
      return tile ? { kind: 'take', seat, tile } : null;
    }
    case 'drawOpposite': {
      const ds = before.discards[action.ds]!;
      const tile = ds[ds.length - 1];
      return tile ? { kind: 'take', seat, tile } : null;
    }
    case 'takeFaceUp':
      return { kind: 'adulap', seat };
    case 'lay':
      return { kind: 'lay', seat, n: action.melds.length };
    case 'extend':
      return { kind: 'extend', seat };
    case 'rob':
      return { kind: 'rob', seat, owner: before.melds.find((m) => m.id === action.meldId)?.owner ?? 0 };
    case 'swapJoker':
      return { kind: 'swapJoker', seat };
    case 'discard': {
      const tile = before.players[seat]!.rack.find((x) => x.id === action.tileId);
      return tile ? { kind: 'discard', seat, tile } : null;
    }
    default:
      return null;
  }
}

/** The log lines for one applied action: what the player did, and a talon reshuffle it caused. */
export function describeMove(before: GameState, seat: number, action: Action, after: GameState | null): LogEntry[] {
  const out: LogEntry[] = [];
  const e = describeAction(before, seat, action);
  if (e) out.push(e);
  if (after && after.round === before.round && after.talon.length > before.talon.length) out.push({ kind: 'reshuffle', seat });
  return out;
}
