/**
 * One private table: seats, the match and its bots. Knows nothing about sockets:
 * each seat has a `conn` that can send a message, or null when nobody is connected.
 */
import { randomBytes } from 'node:crypto';
import {
  type Action,
  type GameState,
  type LobbyInfo,
  type LogEntry,
  type ServerMsg,
  type Settings,
  applyAction,
  createGame,
  describeAction,
  viewFor,
} from '@faromi/engine';
import { PERSONALITIES, nextAction, playBotTurn } from '@faromi/ai';

export interface Conn {
  send(msg: ServerMsg): void;
}

export interface Seat {
  kind: 'open' | 'human' | 'bot';
  name: string;
  bot?: string;
  /** Secret that lets a player take their seat back after a reconnect. */
  token?: string;
}

/** What is saved to disk, so tables survive a server restart. */
export interface SavedRoom {
  code: string;
  host: number;
  seats: Seat[];
  settings: Settings;
  game: GameState | null;
  readyNext: number[];
  touched: number;
}

export interface RoomOptions {
  /** Milliseconds between bot actions. */
  botDelay: number;
  /** Called after every change, for saving. */
  onChange: () => void;
}

export const MAX_NAME = 24;

export function cleanName(name: unknown, fallback: string): string {
  const s = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) : '';
  return s || fallback;
}

export const newToken = () => randomBytes(18).toString('base64url');

export class Room {
  code: string;
  host = 0;
  seats: Seat[];
  settings: Settings;
  game: GameState | null = null;
  readyNext = new Set<number>();
  touched = Date.now();
  conns: (Conn | null)[];
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private botSteps = { key: '', n: 0 };

  constructor(
    code: string,
    seats: Seat[],
    settings: Settings,
    private opts: RoomOptions,
  ) {
    this.code = code;
    this.seats = seats;
    this.settings = settings;
    this.conns = seats.map(() => null);
  }

  static restore(saved: SavedRoom, opts: RoomOptions): Room {
    const room = new Room(saved.code, saved.seats, saved.settings, opts);
    room.host = saved.host;
    room.game = saved.game;
    room.readyNext = new Set(saved.readyNext);
    room.touched = saved.touched;
    room.pump();
    return room;
  }

  save(): SavedRoom {
    return {
      code: this.code,
      host: this.host,
      seats: this.seats,
      settings: this.settings,
      game: this.game,
      readyNext: [...this.readyNext],
      touched: this.touched,
    };
  }

  get started(): boolean {
    return this.game !== null;
  }

  connectedCount(): number {
    return this.conns.filter(Boolean).length;
  }

  lobby(): LobbyInfo {
    return {
      code: this.code,
      host: this.host,
      started: this.started,
      settings: this.settings,
      seats: this.seats.map((s, i) => ({ kind: s.kind, name: s.name, bot: s.bot, connected: s.kind === 'bot' || !!this.conns[i] })),
    };
  }

  /** Takes the first open seat. Returns the seat and its token, or an error. */
  join(name: string): { seat: number; token: string } | { error: string } {
    if (this.started) return { error: 'The match has already started.' };
    const seat = this.seats.findIndex((s) => s.kind === 'open');
    if (seat < 0) return { error: 'This table is full.' };
    const token = newToken();
    this.seats[seat] = { kind: 'human', name, token };
    this.changed();
    return { seat, token };
  }

  seatOfToken(token: string): number {
    return this.seats.findIndex((s) => s.kind === 'human' && s.token === token);
  }

  attach(seat: number, conn: Conn): void {
    const old = this.conns[seat];
    if (old && old !== conn) old.send({ t: 'error', message: 'You joined this table from another window.', fatal: true });
    this.conns[seat] = conn;
    this.touched = Date.now();
    this.broadcastLobby();
    this.sendView(seat);
  }

  detach(conn: Conn): void {
    const seat = this.conns.indexOf(conn);
    if (seat < 0) return;
    this.conns[seat] = null;
    this.broadcastLobby();
  }

  /** A player leaves before the start: the seat opens again. */
  leave(seat: number): void {
    this.conns[seat] = null;
    if (!this.started && seat !== this.host) this.seats[seat] = { kind: 'open', name: '' };
    this.changed();
    this.broadcastLobby();
  }

  setSeat(by: number, index: number, bot: string | null): string | null {
    if (by !== this.host) return 'Only the host can change the seats.';
    if (this.started) return 'The match has already started.';
    const seat = this.seats[index];
    if (!seat || index === this.host || seat.kind === 'human') return 'This seat is taken.';
    if (bot === null) this.seats[index] = { kind: 'open', name: '' };
    else {
      const p = PERSONALITIES.find((x) => x.id === bot);
      if (!p) return 'Unknown bot.';
      this.seats[index] = { kind: 'bot', name: p.name, bot: p.id };
    }
    this.changed();
    this.broadcastLobby();
    return null;
  }

  start(by: number): string | null {
    if (by !== this.host) return 'Only the host can start the match.';
    if (this.started) return 'The match has already started.';
    if (this.seats.some((s) => s.kind === 'open')) return 'Wait until every seat is taken.';
    this.game = createGame({ playerCount: this.seats.length, settings: this.settings, seed: randomBytes(4).readUInt32LE() >>> 1 });
    this.changed();
    this.broadcastLobby();
    this.broadcastViews();
    this.pump();
    return null;
  }

  act(seat: number, action: Action): string | null {
    if (!this.game) return 'The match has not started yet.';
    if (action.type === 'nextRound') return this.next(seat);
    const before = this.game;
    const r = applyAction(before, seat, action);
    if (!r.ok) return r.error;
    this.game = r.state;
    // When a human agrees to end a stuck round, the bots agree too.
    if (action.type === 'agreeToEnd' && action.agree) {
      for (let s = 0; s < this.seats.length; s++) {
        if (this.seats[s]!.kind !== 'bot') continue;
        const b = applyAction(this.game, s, { type: 'agreeToEnd', agree: true });
        if (b.ok) this.game = b.state;
      }
    }
    this.afterMove(before, seat, [action]);
    return null;
  }

  /** Ready for the next round; it starts once every human is ready. */
  next(seat: number): string | null {
    const g = this.game;
    if (!g || g.phase !== 'roundOver') return null;
    this.readyNext.add(seat);
    const humans = this.seats.map((s, i) => (s.kind === 'human' ? i : -1)).filter((i) => i >= 0);
    if (humans.every((i) => this.readyNext.has(i))) {
      const r = applyAction(g, seat, { type: 'nextRound' });
      if (!r.ok) return r.error;
      this.game = r.state;
      this.readyNext.clear();
      this.pump();
    }
    this.changed();
    this.broadcastViews();
    return null;
  }

  waitingNext(): number[] {
    if (!this.game || this.game.phase !== 'roundOver') return [];
    return this.seats.map((s, i) => (s.kind === 'human' && !this.readyNext.has(i) ? i : -1)).filter((i) => i >= 0);
  }

  sendView(seat: number): void {
    const conn = this.conns[seat];
    if (!conn || !this.game) return;
    conn.send({ t: 'view', view: viewFor(this.game, seat), waitingNext: this.waitingNext() });
  }

  broadcastViews(): void {
    for (let s = 0; s < this.seats.length; s++) this.sendView(s);
  }

  broadcastLobby(): void {
    const lobby = this.lobby();
    for (const c of this.conns) c?.send({ t: 'lobby', lobby });
  }

  private broadcastLog(entries: (LogEntry | null)[]): void {
    for (const entry of entries) {
      if (!entry) continue;
      for (const c of this.conns) c?.send({ t: 'log', entry });
    }
  }

  private afterMove(before: GameState, seat: number, actions: Action[]): void {
    const entries: (LogEntry | null)[] = [];
    let g = before;
    for (const a of actions) {
      entries.push(describeAction(g, seat, a));
      const step = applyAction(g, seat, a);
      if (step.ok) g = step.state;
    }
    this.broadcastLog(entries);
    this.changed();
    this.broadcastViews();
    this.pump();
  }

  private changed(): void {
    this.touched = Date.now();
    this.opts.onChange();
  }

  /** Lets bots move: the swap at once, turns one action at a time. */
  pump(): void {
    const g = this.game;
    if (!g || this.botTimer) return;
    if (g.phase === 'swap') {
      let next = g;
      for (let s = 0; s < this.seats.length; s++) {
        const seat = this.seats[s]!;
        const p = PERSONALITIES.find((x) => x.id === seat.bot);
        if (seat.kind === 'bot' && p && next.players[s]!.swapOffer === null) next = playBotTurn(next, s, p, Math.random).state;
      }
      if (next !== g) {
        this.game = next;
        this.changed();
        this.broadcastViews();
      }
      return;
    }
    if (g.phase !== 'play') return;
    const s = g.turn.seat;
    const seat = this.seats[s]!;
    const bot = PERSONALITIES.find((x) => x.id === seat.bot);
    if (seat.kind !== 'bot' || !bot) return;
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      const game = this.game;
      if (!game || game.phase !== 'play' || game.turn.seat !== s) return this.pump();
      const key = `${game.round}-${game.turnIndex}`;
      if (this.botSteps.key !== key) this.botSteps = { key, n: 0 };
      this.botSteps.n++;
      const action = nextAction(viewFor(game, s), bot, Math.random);
      const r = this.botSteps.n < 40 ? applyAction(game, s, action) : ({ ok: false } as const);
      if (r.ok) {
        this.game = r.state;
        this.afterMove(game, s, [action]);
        return;
      }
      const res = playBotTurn(game, s, bot, Math.random);
      this.game = res.state;
      this.afterMove(game, s, res.actions);
    }, this.opts.botDelay);
  }

  dispose(): void {
    if (this.botTimer) clearTimeout(this.botTimer);
    this.botTimer = null;
  }
}
