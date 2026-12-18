/**
 * One private table: seats, the match, its bots and its turn timer. Knows nothing about
 * sockets: each seat has a `conn` that can send a message, or null when nobody is connected.
 */
import { randomBytes } from 'node:crypto';
import {
  type Action,
  type GameState,
  type LobbyInfo,
  type LogEntry,
  type RatingChange,
  type ServerMsg,
  type Settings,
  REACTIONS,
  applyAction,
  createGame,
  describeMove,
  viewFor,
} from '@faromi/engine';
import { PERSONALITIES, type Personality, nextAction, playBotTurn } from '@faromi/ai';
import { BOT_RATINGS } from './elo.js';

export interface Conn {
  send(msg: ServerMsg): void;
}

export interface Seat {
  kind: 'open' | 'human' | 'bot';
  name: string;
  bot?: string;
  /** Secret that lets a player take their seat back after a reconnect. */
  token?: string;
  /** Signed-in player's account. */
  userId?: number;
  /** Rating when they sat down (shown at the table). */
  rating?: number;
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
  ranked?: boolean;
  turnSeconds?: number | null;
  autoTurns?: number[];
  ratings?: RatingChange[] | null;
  recorded?: boolean;
  rematch?: number[];
  match?: number;
}

export interface RoomOptions {
  /** Milliseconds between bot actions. */
  botDelay: number;
  /** Called after every change, for saving. */
  onChange: () => void;
  /** Called once when the match ends; returns rating changes for a ranked match. */
  onMatchOver?: (room: Room) => RatingChange[] | null;
  /** Seconds a disconnected player gets before the autopilot moves for them. */
  graceSeconds?: number;
  /** Seconds everyone gets to look at the scores before the next round starts by itself (ranked). */
  scoreSeconds?: number;
}

export const MAX_NAME = 24;

export function cleanName(name: unknown, fallback: string): string {
  const s = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) : '';
  return s || fallback;
}

export const newToken = () => randomBytes(18).toString('base64url');

/** Plays for a player who is away or out of time: the careful bot. */
const AUTOPILOT: Personality = PERSONALITIES.find((p) => p.id === 'olga')!;

export const botRating = (botId: string | undefined) => BOT_RATINGS[PERSONALITIES.find((p) => p.id === botId)?.level ?? 'normal'] ?? 1400;

export class Room {
  code: string;
  host = 0;
  seats: Seat[];
  settings: Settings;
  ranked = false;
  turnSeconds: number | null = null;
  game: GameState | null = null;
  readyNext = new Set<number>();
  touched = Date.now();
  conns: (Conn | null)[];
  /** Turns in a row the autopilot played for each seat. */
  autoTurns: number[];
  ratings: RatingChange[] | null = null;
  recorded = false;
  /** After the match: seats that asked for a rematch. */
  rematch = new Set<number>();
  /** Matches played at this table, counting from 1. */
  match = 1;
  private lastReaction: number[];
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private botSteps = { key: '', n: 0 };
  private clock: ReturnType<typeof setTimeout> | null = null;
  /** What everyone is waiting for (a turn, the swap, the scores) and since when. */
  private waitKey = '';
  private waitSince = 0;
  private awaySince: (number | null)[];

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
    this.autoTurns = seats.map(() => 0);
    this.awaySince = seats.map(() => null);
    this.lastReaction = seats.map(() => 0);
  }

  static restore(saved: SavedRoom, opts: RoomOptions): Room {
    const room = new Room(saved.code, saved.seats, saved.settings, opts);
    room.host = saved.host;
    room.game = saved.game;
    room.readyNext = new Set(saved.readyNext);
    room.touched = saved.touched;
    room.ranked = !!saved.ranked;
    room.turnSeconds = saved.turnSeconds ?? null;
    room.autoTurns = saved.autoTurns ?? saved.seats.map(() => 0);
    room.ratings = saved.ratings ?? null;
    room.recorded = !!saved.recorded;
    room.rematch = new Set(saved.rematch ?? []);
    room.match = saved.match ?? 1;
    // After a restart nobody is connected yet: everyone gets the grace period from now.
    room.awaySince = saved.seats.map(() => Date.now());
    room.pump();
    room.schedule();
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
      ranked: this.ranked,
      turnSeconds: this.turnSeconds,
      autoTurns: this.autoTurns,
      ratings: this.ratings,
      recorded: this.recorded,
      rematch: [...this.rematch],
      match: this.match,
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
      ranked: this.ranked,
      turnSeconds: this.turnSeconds,
      ratings: this.ratings,
      rematch: [...this.rematch],
      match: this.match,
      seats: this.seats.map((s, i) => ({
        kind: s.kind,
        name: s.name,
        bot: s.bot,
        connected: s.kind === 'bot' || !!this.conns[i],
        account: s.userId !== undefined,
        rating: s.kind === 'bot' ? botRating(s.bot) : s.rating,
      })),
    };
  }

  /** Takes the first open seat. Returns the seat and its token, or an error. */
  join(name: string, user?: { id: number; rating: number }): { seat: number; token: string } | { error: string } {
    if (this.started) return { error: 'The match has already started.' };
    if (this.ranked && !user) return { error: 'Sign in to play at a ranked table.' };
    if (this.ranked && user && this.seats.some((s) => s.userId === user.id)) return { error: 'You already sit at this table.' };
    const seat = this.seats.findIndex((s) => s.kind === 'open');
    if (seat < 0) return { error: 'This table is full.' };
    const token = newToken();
    this.seats[seat] = { kind: 'human', name, token, userId: user?.id, rating: user ? Math.round(user.rating) : undefined };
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
    this.awaySince[seat] = null;
    this.touched = Date.now();
    this.broadcastLobby();
    this.schedule();
    this.sendView(seat);
  }

  detach(conn: Conn): void {
    const seat = this.conns.indexOf(conn);
    if (seat < 0) return;
    this.conns[seat] = null;
    this.awaySince[seat] = Date.now();
    this.broadcastLobby();
    this.schedule();
    this.broadcastViews();
  }

  /** A player leaves before the start: the seat opens again. */
  leave(seat: number): void {
    this.conns[seat] = null;
    this.awaySince[seat] = Date.now();
    if (!this.started && seat !== this.host) this.seats[seat] = { kind: 'open', name: '' };
    this.rematch.delete(seat);
    this.changed();
    this.broadcastLobby();
    this.schedule();
    this.tryRematch();
  }

  /** After the match: a player asks for a rematch, or takes it back. */
  wantRematch(seat: number, want: boolean): string | null {
    if (this.game?.phase !== 'matchOver') return 'The match is not over yet.';
    if (want) this.rematch.add(seat);
    else this.rematch.delete(seat);
    this.changed();
    this.broadcastLobby();
    this.tryRematch();
    return null;
  }

  /**
   * Starts the rematch once every player still at the table asked for it. At a private table,
   * the seat of a player who left goes to a bot; a ranked rematch needs every player again.
   */
  private tryRematch(): void {
    if (this.game?.phase !== 'matchOver' || this.rematch.size === 0) return;
    const humans = this.seats.map((s, i) => (s.kind === 'human' ? i : -1)).filter((i) => i >= 0);
    const missing = humans.filter((i) => !this.rematch.has(i));
    if (missing.some((i) => this.ranked || this.conns[i])) return;
    for (const i of missing) {
      // Gone: a bot takes the seat, and the old seat link stops working.
      this.seats[i] = { kind: 'bot', name: AUTOPILOT.name, bot: AUTOPILOT.id };
    }
    if (!this.seats.some((s) => s.kind === 'human')) return;
    if (this.host < 0 || this.seats[this.host]!.kind !== 'human') this.host = this.seats.findIndex((s) => s.kind === 'human');
    this.game = createGame({ playerCount: this.seats.length, settings: this.settings, seed: randomBytes(4).readUInt32LE() >>> 1 });
    this.match++;
    this.rematch.clear();
    this.readyNext.clear();
    this.recorded = false;
    this.ratings = null;
    this.autoTurns = this.seats.map(() => 0);
    this.changed();
    this.broadcastLobby();
    this.broadcastViews();
    this.pump();
    this.schedule();
  }

  /** A quick reaction, at most one every 1.5 seconds per seat. Returns false when it was dropped. */
  react(seat: number, emoji: string, now = Date.now()): boolean {
    if (!this.game || !(REACTIONS as readonly string[]).includes(emoji)) return false;
    if (now - (this.lastReaction[seat] ?? 0) < 1500) return false;
    this.lastReaction[seat] = now;
    for (const c of this.conns) c?.send({ t: 'reaction', seat, emoji });
    return true;
  }

  /** Bots now and then react when a round ends: the winner looks cool, the others clap or wince. */
  private botsReact(): void {
    const g = this.game;
    const last = g?.roundResults[g.roundResults.length - 1];
    if (!g || !last) return;
    this.seats.forEach((s, i) => {
      if (s.kind !== 'bot' || Math.random() > 0.45) return;
      const emoji = last.winner === i ? '😎' : last.winner !== null && this.seats[last.winner]!.kind === 'human' ? '👏' : '😅';
      const t = setTimeout(() => this.react(i, emoji), 600 + Math.random() * 1800);
      t.unref?.();
    });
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
    this.schedule();
    return null;
  }

  act(seat: number, action: Action): string | null {
    if (!this.game) return 'The match has not started yet.';
    if (action.type === 'nextRound') return this.next(seat);
    const before = this.game;
    const r = applyAction(before, seat, action);
    if (!r.ok) return r.error;
    this.game = r.state;
    this.autoTurns[seat] = 0;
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
    this.tryNextRound();
    return null;
  }

  private tryNextRound(): void {
    const g = this.game;
    if (!g || g.phase !== 'roundOver') return;
    const humans = this.seats.map((s, i) => (s.kind === 'human' ? i : -1)).filter((i) => i >= 0);
    if (humans.every((i) => this.readyNext.has(i))) {
      const r = applyAction(g, humans[0] ?? 0, { type: 'nextRound' });
      if (r.ok) this.game = r.state;
      this.readyNext.clear();
      // After the 6th round, "next" ends the match.
      this.finishIfOver();
      this.pump();
    }
    this.changed();
    this.broadcastViews();
    this.schedule();
  }

  waitingNext(): number[] {
    if (!this.game || this.game.phase !== 'roundOver') return [];
    return this.seats.map((s, i) => (s.kind === 'human' && !this.readyNext.has(i) ? i : -1)).filter((i) => i >= 0);
  }

  // Turn timer and autopilot

  /** Seats a decision is awaited from now, and a key that changes when the wait changes. */
  private awaited(): { key: string; seats: number[]; scores: boolean } {
    const g = this.game;
    if (!g) return { key: '', seats: [], scores: false };
    const humans = (s: number) => this.seats[s]!.kind === 'human';
    if (g.phase === 'swap') {
      return { key: `swap-${g.round}`, seats: g.players.map((p, s) => (humans(s) && p.swapOffer === null ? s : -1)).filter((s) => s >= 0), scores: false };
    }
    if (g.phase === 'play') return { key: `play-${g.round}-${g.turnIndex}`, seats: humans(g.turn.seat) ? [g.turn.seat] : [], scores: false };
    if (g.phase === 'roundOver') return { key: `scores-${g.round}`, seats: this.waitingNext(), scores: true };
    return { key: '', seats: [], scores: false };
  }

  /** When this seat's time runs out, or null for no limit. */
  deadlineOf(seat: number): number | null {
    const { seats, scores } = this.awaited();
    if (!seats.includes(seat)) return null;
    const grace = (this.opts.graceSeconds ?? 60) * 1000;
    const away = this.awaySince[seat] ?? null;
    const awayDeadline = away === null || this.conns[seat] ? null : Math.max(away, this.waitSince) + grace;
    let own: number | null = null;
    if (this.ranked) own = this.waitSince + (scores ? (this.opts.scoreSeconds ?? 60) : (this.turnSeconds ?? 120)) * 1000;
    if (own === null) return awayDeadline;
    return awayDeadline === null ? own : Math.min(own, awayDeadline);
  }

  /** Starts or moves the timer for whatever the table is waiting for. */
  schedule(): void {
    const { key, seats } = this.awaited();
    if (key !== this.waitKey) {
      this.waitKey = key;
      this.waitSince = Date.now();
    }
    if (this.clock) clearTimeout(this.clock);
    this.clock = null;
    const deadlines = seats.map((s) => this.deadlineOf(s)).filter((d): d is number => d !== null);
    if (!deadlines.length) return;
    const wait = Math.max(0, Math.min(...deadlines) - Date.now());
    this.clock = setTimeout(() => {
      this.clock = null;
      this.timeUp();
    }, wait + 5);
    this.clock.unref?.();
  }

  private timeUp(): void {
    const g = this.game;
    if (!g) return;
    const now = Date.now();
    const late = this.awaited().seats.filter((s) => (this.deadlineOf(s) ?? Infinity) <= now);
    if (!late.length) return this.schedule();
    if (g.phase === 'swap') {
      let next = g;
      for (const s of late) {
        const r = applyAction(next, s, { type: 'offerSwap', tileIds: [] });
        if (r.ok) next = r.state;
      }
      this.game = next;
      this.changed();
      this.broadcastViews();
      this.pump();
      this.schedule();
      return;
    }
    if (g.phase === 'play') {
      const s = g.turn.seat;
      const res = playBotTurn(g, s, AUTOPILOT, Math.random);
      this.game = res.state;
      this.autoTurns[s] = (this.autoTurns[s] ?? 0) + 1;
      this.afterMove(g, s, res.actions);
      return;
    }
    if (g.phase === 'roundOver') {
      for (const s of late) this.readyNext.add(s);
      this.tryNextRound();
    }
  }

  // Sending

  sendView(seat: number): void {
    const conn = this.conns[seat];
    if (!conn || !this.game) return;
    const g = this.game;
    // Everyone sees the clock of the player on turn; in the swap and the scores, their own.
    const deadline = g.phase === 'play' ? this.deadlineOf(g.turn.seat) : this.deadlineOf(seat);
    conn.send({ t: 'view', view: viewFor(g, seat), waitingNext: this.waitingNext(), msLeft: deadline === null ? null : Math.max(0, deadline - Date.now()) });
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
      const step = applyAction(g, seat, a);
      entries.push(...describeMove(g, seat, a, step.ok ? step.state : null));
      if (step.ok) g = step.state;
    }
    this.broadcastLog(entries);
    if (before.phase === 'play' && this.game && this.game.phase !== 'play') this.botsReact();
    this.finishIfOver();
    this.changed();
    this.schedule();
    this.broadcastViews();
    this.pump();
  }

  /** Records a finished match once (and rates it when ranked). */
  private finishIfOver(): void {
    if (this.game?.phase !== 'matchOver' || this.recorded) return;
    this.recorded = true;
    try {
      this.ratings = this.opts.onMatchOver?.(this) ?? null;
    } catch (e) {
      console.error('Could not record the match:', e);
    }
    if (this.ratings) this.ratings.forEach((r, s) => this.seats[s]!.userId !== undefined && (this.seats[s]!.rating = Math.round(r.after)));
    this.broadcastLobby();
  }

  /** A seat that left the match: away at the end and played by the autopilot for its last 3 turns or more. */
  forfeited(seat: number): boolean {
    return this.seats[seat]!.kind === 'human' && !this.conns[seat] && (this.autoTurns[seat] ?? 0) >= 3;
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
        this.schedule();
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
    if (this.clock) clearTimeout(this.clock);
    this.botTimer = null;
    this.clock = null;
  }
}
