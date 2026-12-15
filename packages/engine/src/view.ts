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
  rackCounts: number[];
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
  turn: Omit<TurnState, 'snapshot'>;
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
    rackCounts: state.players.map((p) => p.rack.length),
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
    turn,
    roundResults: state.roundResults,
    totals: state.totals,
  });
}
