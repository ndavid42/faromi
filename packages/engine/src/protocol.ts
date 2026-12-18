/** Messages between the browser and the game server (JSON over a WebSocket). */
import type { Action } from './game.js';
import type { LogEntry } from './log.js';
import type { Settings } from './tiles.js';
import type { PlayerView } from './view.js';

export interface SeatInfo {
  /** open: waiting for a friend to join; human: taken; bot: a computer player. */
  kind: 'open' | 'human' | 'bot';
  name: string;
  /** Personality id, for bots. */
  bot?: string;
  connected: boolean;
  /** Rating of a signed-in player or of a bot level, shown at ranked tables. */
  rating?: number;
  /** A signed-in player (guests have no account). */
  account?: boolean;
}

/** Rating change of each seat after a ranked match. */
export interface RatingChange {
  before: number;
  after: number;
}

export interface LobbyInfo {
  code: string;
  host: number;
  seats: SeatInfo[];
  settings: Settings;
  started: boolean;
  ranked: boolean;
  /** Seconds a player has for a turn, or null for no timer. */
  turnSeconds: number | null;
  /** Set when a ranked match has ended and been rated. */
  ratings?: RatingChange[] | null;
  /** After the match: seats that asked for a rematch. */
  rematch?: number[];
  /** Counts the matches played at this table (a rematch adds one). */
  match?: number;
}

/** The quick reactions players can send during an online match. */
export const REACTIONS = ['👍', '👏', '😂', '😮', '😅', '😬', '🔥', '😎'] as const;

export type ClientMsg =
  /** Signs this connection in with an account session (send before create/join/resume). */
  | { t: 'auth'; token: string }
  /** seats: a bot personality id per seat, or null for a human (seat 0 is the creator). */
  | { t: 'create'; name: string; seats: (string | null)[]; settings: Settings; ranked?: boolean }
  | { t: 'join'; code: string; name: string }
  | { t: 'resume'; code: string; token: string }
  /** Host, before the start: make a seat open (null) or put a bot in it. */
  | { t: 'setSeat'; index: number; bot: string | null }
  | { t: 'start' }
  | { t: 'act'; id: number; action: Action }
  /** Ready for the next round (it starts when every human is ready). */
  | { t: 'next' }
  /** After the match: ask for (or take back) a rematch at the same table. */
  | { t: 'rematch'; want: boolean }
  /** A quick reaction from REACTIONS, shown to everyone at the table. */
  | { t: 'react'; emoji: string }
  | { t: 'leave' };

export type ServerMsg =
  | { t: 'welcome'; code: string; seat: number; token: string; /** The commit of the page the server serves now. */ build?: string }
  | { t: 'lobby'; lobby: LobbyInfo }
  /** waitingNext: seats still to press "next round", after a round ends. */
  /** msLeft: time left for whoever is awaited (the player on turn), or null for no clock. */
  | { t: 'view'; view: PlayerView; waitingNext: number[]; msLeft: number | null }
  | { t: 'log'; entry: LogEntry }
  | { t: 'result'; id: number; error: string | null }
  | { t: 'reaction'; seat: number; emoji: string }
  /** English message; the browser translates the known ones. */
  | { t: 'error'; message: string; fatal?: boolean };

/** Settings of every ranked table: 2 jokers and a -5 joker penalty (colour and material are only looks). */
export const RANKED_RULES = { jokers: 2, jokerPenalty: 5 } as const;

/** Account as the browser sees it. */
export interface AccountInfo {
  id: number;
  name: string;
  email: string | null;
  rating: number;
  ratedGames: number;
}

export interface MatchSummary {
  id: number;
  ended: number;
  ranked: boolean;
  players: { name: string; bot: string | null; total: number; place: number; ratingBefore: number | null; ratingAfter: number | null; me: boolean }[];
}

export interface LeaderRow {
  id: number;
  name: string;
  rating: number;
  ratedGames: number;
  /** All finished matches at online tables, ranked or not, and the ones won (1st place, ties too). */
  matches: number;
  wins: number;
}

/** A signed-in player's record over all online matches. */
export interface PlayerStats {
  matches: number;
  wins: number;
  /** Finished 1st, 2nd or 3rd. */
  podiums: number;
  bestTotal: number | null;
}
