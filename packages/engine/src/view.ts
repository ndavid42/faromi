/** What one player may see: no other racks, no face-down talon tiles, no other players' swaps. */
import type { GameState, RoundResult, TurnState } from './game.js';
import type { Meld, RoundNumber } from './melds.js';
import type { Settings, Tile } from './tiles.js';

export interface PlayerView {
  seat: number;
  settings: Settings;
  playerCount: number;
  phase: GameState['phase'];
  round: RoundNumber;
  dealer: number;
  starter: number;
  rack: Tile[];
  talonCount: number;
  faceUp: Tile | null;
  /** Top tile and size of each DS. */
  discards: { top: Tile | null; count: number }[];
  melds: Meld[];
  stolen: { tile: Tile; points: number }[][];
  substitutePoints: number[];
  hasLaid: boolean[];
  /** Cycle of each player's first meld this round (robbery starts the cycle after). */
  firstMeldCycle: (number | null)[];
  /** Whether each player has answered the swap (not what they offered). */
  swapAnswered: boolean[];
  agreesToEnd: boolean[];
  mySwapOffer: number[] | null;
  mySwapReceived: number[];
  /** Tells one deal from another (for things kept per deal, like the rack arrangement). */
  dealId?: number;
  turn: Omit<TurnState, 'snapshot'>;
  /** Turns played this round; 0 is the starter's opening turn (discard only). */
  turnIndex: number;
  /** turnIndex of the last turn that changed the table (lay, add, rob, joker swap). */
  lastPlayTurn: number;
  /** The player on turn can take back this turn's lays (the turn has a snapshot). */
  canUndo: boolean;
  roundResults: RoundResult[];
  totals: number[];
}

export function viewFor(state: GameState, seat: number): PlayerView {
  const { snapshot: _snapshot, ...turn } = state.turn;
  return structuredClone({
    seat,
    settings: state.settings,
    playerCount: state.playerCount,
    phase: state.phase,
    round: state.round,
    dealer: state.dealer,
    starter: state.starter,
    rack: state.players[seat]!.rack,
    talonCount: state.talon.length,
    faceUp: state.faceUp,
    discards: state.discards.map((ds) => ({ top: ds[ds.length - 1] ?? null, count: ds.length })),
    melds: state.melds,
    stolen: state.players.map((p) => p.stolen),
    substitutePoints: state.players.map((p) => p.substitutePoints),
    hasLaid: state.players.map((p) => p.firstMeldCycle !== null),
    firstMeldCycle: state.players.map((p) => p.firstMeldCycle),
    swapAnswered: state.players.map((p) => p.swapOffer !== null),
    agreesToEnd: state.players.map((p) => p.agreesToEnd),
    mySwapOffer: state.players[seat]!.swapOffer,
    mySwapReceived: state.swapReceived[seat]!,
    dealId: state.dealId,
    turn,
    turnIndex: state.turnIndex,
    lastPlayTurn: state.lastPlayTurn ?? state.turnIndex,
    canUndo: state.turn.snapshot !== null,
    roundResults: state.roundResults,
    totals: state.totals,
  });
}
