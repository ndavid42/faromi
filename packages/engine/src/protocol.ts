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
}

export interface LobbyInfo {
  code: string;
  host: number;
  seats: SeatInfo[];
  settings: Settings;
  started: boolean;
}

export type ClientMsg =
  /** seats: a bot personality id per seat, or null for a human (seat 0 is the creator). */
  | { t: 'create'; name: string; seats: (string | null)[]; settings: Settings }
  | { t: 'join'; code: string; name: string }
  | { t: 'resume'; code: string; token: string }
  /** Host, before the start: make a seat open (null) or put a bot in it. */
  | { t: 'setSeat'; index: number; bot: string | null }
  | { t: 'start' }
  | { t: 'act'; id: number; action: Action }
  /** Ready for the next round (it starts when every human is ready). */
  | { t: 'next' }
  | { t: 'leave' };

export type ServerMsg =
  | { t: 'welcome'; code: string; seat: number; token: string }
  | { t: 'lobby'; lobby: LobbyInfo }
  /** waitingNext: seats still to press "next round", after a round ends. */
  | { t: 'view'; view: PlayerView; waitingNext: number[] }
  | { t: 'log'; entry: LogEntry }
  | { t: 'result'; id: number; error: string | null }
  /** English message; the browser translates the known ones. */
  | { t: 'error'; message: string; fatal?: boolean };
