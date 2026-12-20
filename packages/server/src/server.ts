/** The game server: serves the web page and runs private tables over a WebSocket at /ws. */
import { type JsonWebKey, createHash, randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { type ClientMsg, type RatingChange, type ServerMsg, DEFAULT_SETTINGS, RANKED_RULES, type Settings, roundLogs, standings } from '@faromi/engine';
import { PERSONALITIES } from '@faromi/ai';
import { type MailSender, handleApi } from './auth.js';
import { handleClientError } from './errors.js';
import { Db, type UserRow } from './db.js';
import { type Rated, rateMatch } from './elo.js';
import { type Conn, Room, type SavedRoom, type Seat, botRating, cleanName, newToken } from './room.js';

export interface ServerOptions {
  port: number;
  /** The built page (packages/web/dist/index.html); without it only /ws and /health answer. */
  pagePath?: string;
  /** Where tables are saved, so they survive a restart; none = memory only. */
  dataFile?: string;
  botDelay?: number;
  /** Tables nobody has touched for this long are removed (ms). */
  idleLimit?: number;
  /** SQLite file for accounts and ratings (':memory:' in tests). */
  dbFile?: string;
  mail?: MailSender | null;
  googleClientId?: string | null;
  googleKeys?: () => Promise<JsonWebKey[]>;
  /** Turn timer at ranked tables, in seconds. */
  rankedTurnSeconds?: number;
  graceSeconds?: number;
  scoreSeconds?: number;
}

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export class GameServer {
  rooms = new Map<string, Room>();
  http: Server;
  wss: WebSocketServer;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private sweepTimer: ReturnType<typeof setInterval>;
  db: Db;

  constructor(private opts: ServerOptions) {
    this.db = new Db(opts.dbFile ?? ':memory:');
    this.load();
    this.http = createServer((req, res) => void this.serveHttp(req, res));
    this.wss = new WebSocketServer({ server: this.http, path: '/ws', maxPayload: 64 * 1024 });
    this.wss.on('connection', (ws) => this.onConnection(ws));
    this.sweepTimer = setInterval(() => this.sweep(), 10 * 60 * 1000);
    this.sweepTimer.unref();
  }

  listen(): Promise<number> {
    return new Promise((resolve) => {
      this.http.listen(this.opts.port, () => {
        const addr = this.http.address();
        resolve(typeof addr === 'object' && addr ? addr.port : this.opts.port);
      });
    });
  }

  async close(): Promise<void> {
    clearInterval(this.sweepTimer);
    this.saveNow();
    for (const r of this.rooms.values()) r.dispose();
    for (const c of this.wss.clients) c.terminate();
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
    await new Promise<void>((resolve) => this.http.close(() => resolve()));
    this.db.close();
  }

  private files = new Map<string, { mtime: number; size: number; body: Buffer; etag: string }>();
  /** A served file from memory, read again only when it changes on disk, with an ETag for 304 replies. */
  private cached(path: string): { body: Buffer; etag: string } {
    const st = statSync(path);
    let f = this.files.get(path);
    if (!f || f.mtime !== st.mtimeMs || f.size !== st.size) {
      const body = readFileSync(path);
      f = { mtime: st.mtimeMs, size: st.size, body, etag: `"${createHash('sha1').update(body).digest('base64url')}"` };
      this.files.set(path, f);
    }
    return f;
  }

  /** Sends a file, or 304 Not Modified when the browser already has this version (Cloudflare may weaken the ETag: W/ is ignored). */
  private sendFile(req: IncomingMessage, res: ServerResponse, path: string, type: string, cache: string): void {
    const f = this.cached(path);
    const tags = (req.headers['if-none-match'] ?? '').split(',').map((t) => t.trim().replace(/^W\//, ''));
    if (tags.includes(f.etag)) {
      res.writeHead(304, { etag: f.etag, 'cache-control': cache });
      res.end();
      return;
    }
    res.writeHead(200, { 'content-type': type, 'cache-control': cache, etag: f.etag, 'content-length': f.body.length });
    res.end(f.body);
  }

  private build: { mtime: number; build: string } | null = null;
  /** The commit of the page being served (its faromi-build meta tag); '' when unknown. */
  pageBuild(): string {
    const path = this.opts.pagePath;
    if (!path || !existsSync(path)) return '';
    const mtime = statSync(path).mtimeMs;
    if (this.build?.mtime !== mtime) {
      const m = /<meta name="faromi-build" content="([^"]*)"/.exec(readFileSync(path, 'utf8').slice(0, 2000));
      this.build = { mtime, build: m?.[1] ?? '' };
    }
    return this.build.build;
  }

  private roomOptions() {
    return {
      botDelay: this.opts.botDelay ?? 700,
      onChange: () => this.scheduleSave(),
      onMatchOver: (room: Room) => this.recordMatch(room),
      graceSeconds: this.opts.graceSeconds,
      scoreSeconds: this.opts.scoreSeconds,
    };
  }

  /** Saves a finished match for the history of signed-in players, and rates it when ranked. */
  recordMatch(room: Room): RatingChange[] | null {
    const g = room.game;
    if (!g) return null;
    const accounts = room.seats.map((s) => (s.userId !== undefined ? this.db.userById(s.userId) : undefined));
    if (!accounts.some(Boolean)) return null;
    const places = standings(g);
    const placeOf = (seat: number) => places.find((r) => r.seat === seat)!.place;
    let after: number[] | null = null;
    const rated: Rated[] = room.seats.map((s, i) => {
      const u = accounts[i];
      if (u) return { rating: u.rating, ratedGames: u.rated_games, forfeit: room.forfeited(i) };
      return { rating: s.kind === 'bot' ? botRating(s.bot) : 1500, ratedGames: 0, fixed: true, forfeit: room.forfeited(i) };
    });
    if (room.ranked) after = rateMatch(rated, g.totals);
    this.db.recordMatch({
      code: room.code,
      ranked: room.ranked,
      settings: room.settings,
      players: room.seats.map((s, i) => ({
        seat: i,
        userId: accounts[i]?.id ?? null,
        bot: s.bot ?? null,
        name: s.name,
        total: g.totals[i]!,
        place: placeOf(i),
        ratingBefore: room.ranked ? rated[i]!.rating : null,
        ratingAfter: after ? after[i]! : null,
        rounds: accounts[i] ? roundLogs(g.roundResults, g.settings, i) : undefined,
      })),
    });
    return after ? rated.map((r, i) => ({ before: Math.round(r.rating), after: Math.round(after![i]!) })) : null;
  }

  private newCode(): string {
    for (;;) {
      const code = Array.from({ length: 4 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');
      if (!this.rooms.has(code)) return code;
    }
  }

  private async serveHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method === 'POST' && req.url === '/api/client-error') {
      return handleClientError(req, res, this.opts.dataFile ? join(dirname(this.opts.dataFile), 'errors.jsonl') : null);
    }
    const handled = await handleApi(req, res, {
      db: this.db,
      mail: this.opts.mail ?? null,
      googleClientId: this.opts.googleClientId ?? null,
      googleKeys: this.opts.googleKeys,
    });
    if (handled) return;
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      // players: people connected to a table right now (the auto-deploy waits until nobody is playing).
      let players = 0;
      for (const r of this.rooms.values()) players += r.connectedCount();
      res.end(JSON.stringify({ ok: true, tables: this.rooms.size, players, build: this.pageBuild() }));
      return;
    }
    // Icons, the share image, robots.txt and the like sit next to the page.
    const asset = STATIC_FILES[url.pathname];
    if (asset && req.method === 'GET' && this.opts.pagePath) {
      const file = join(dirname(this.opts.pagePath), url.pathname === '/favicon.ico' ? 'favicon-32.png' : url.pathname.slice(1));
      if (existsSync(file)) {
        // The service worker must be checked for updates on every visit.
        const cache = url.pathname === '/sw.js' ? 'no-cache' : 'public, max-age=86400';
        this.sendFile(req, res, file, asset, cache);
        return;
      }
    }
    if (req.method !== 'GET' || !this.opts.pagePath || !existsSync(this.opts.pagePath)) {
      res.writeHead(404).end('Not found');
      return;
    }
    this.sendFile(req, res, this.opts.pagePath, 'text/html; charset=utf-8', 'no-cache');
  }

  private onConnection(ws: WebSocket): void {
    let room: Room | null = null;
    let seat = -1;
    let user: UserRow | undefined;
    const conn: Conn = {
      send: (msg: ServerMsg) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
      },
    };
    const fail = (message: string, fatal = false) => conn.send({ t: 'error', message, fatal });
    const enter = (r: Room, s: number, token: string) => {
      room = r;
      seat = s;
      conn.send({ t: 'welcome', code: r.code, seat: s, token, build: this.pageBuild() });
      r.attach(s, conn);
    };

    // Keep the connection alive through proxies (Cloudflare closes idle sockets).
    let alive = true;
    ws.on('pong', () => (alive = true));
    const ping = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, 30000);

    ws.on('close', () => {
      clearInterval(ping);
      room?.detach(conn);
    });

    ws.on('message', (data) => {
      let msg: ClientMsg;
      try {
        msg = JSON.parse(String(data)) as ClientMsg;
      } catch {
        return fail('Bad message.');
      }
      if (!msg || typeof msg !== 'object') return fail('Bad message.');
      switch (msg.t) {
        case 'auth': {
          user = this.db.userBySession(String(msg.token ?? ''));
          if (!user) fail('Your sign-in has expired. Please sign in again.');
          return;
        }
        case 'create': {
          if (room) return fail('You are already at a table.');
          const wanted = Array.isArray(msg.seats) ? msg.seats.slice(0, 4) : [];
          if (wanted.length < 2) return fail('A table needs 2 to 4 seats.');
          const ranked = !!msg.ranked;
          if (ranked && !user) return fail('Sign in to play at a ranked table.');
          const token = newToken();
          const seats: Seat[] = wanted.map((bot, i) => {
            if (i === 0)
              return { kind: 'human', name: user ? user.name : cleanName(msg.name, 'Host'), token, userId: user?.id, rating: user ? Math.round(user.rating) : undefined };
            const p = PERSONALITIES.find((x) => x.id === bot);
            return p ? { kind: 'bot', name: p.name, bot: p.id } : { kind: 'open', name: '' };
          });
          const settings = sanitizeSettings(msg.settings);
          const r = new Room(this.newCode(), seats, ranked ? { ...settings, ...RANKED_RULES, onlyRound: undefined } : settings, this.roomOptions());
          if (ranked) {
            r.ranked = true;
            r.turnSeconds = this.opts.rankedTurnSeconds ?? 120;
          }
          this.rooms.set(r.code, r);
          this.scheduleSave();
          return enter(r, 0, token);
        }
        case 'join': {
          if (room) return fail('You are already at a table.');
          const r = this.rooms.get(String(msg.code ?? '').trim().toUpperCase());
          if (!r) return fail('No table with this code.');
          const res = r.join(user ? user.name : cleanName(msg.name, 'Player'), user ? { id: user.id, rating: user.rating } : undefined);
          if ('error' in res) return fail(res.error);
          return enter(r, res.seat, res.token);
        }
        case 'resume': {
          const r = this.rooms.get(String(msg.code ?? '').toUpperCase());
          const s = r ? r.seatOfToken(String(msg.token ?? '')) : -1;
          if (!r || s < 0) return fail('This table is gone.', true);
          return enter(r, s, String(msg.token));
        }
        case 'leave': {
          if (room) room.leave(seat);
          room = null;
          seat = -1;
          return;
        }
      }
      if (!room) return fail('Join a table first.');
      switch (msg.t) {
        case 'setSeat': {
          const err = room.setSeat(seat, Number(msg.index), msg.bot ?? null);
          return err ? fail(err) : undefined;
        }
        case 'start': {
          const err = room.start(seat);
          return err ? fail(err) : undefined;
        }
        case 'act': {
          let error: string | null;
          try {
            error = room.act(seat, msg.action);
          } catch {
            error = 'That move is not possible.';
          }
          return conn.send({ t: 'result', id: msg.id, error });
        }
        case 'next': {
          const err = room.next(seat);
          return err ? fail(err) : undefined;
        }
        case 'rematch': {
          const err = room.wantRematch(seat, !!msg.want);
          return err ? fail(err) : undefined;
        }
        case 'react': {
          room.react(seat, String(msg.emoji ?? ''));
          return;
        }
        default:
          return fail('Bad message.');
      }
    });
  }

  /** Removes tables nobody has used for a while, keeping ones with players connected. */
  sweep(now = Date.now()): void {
    const limit = this.opts.idleLimit ?? 7 * 24 * 3600 * 1000;
    for (const [code, r] of this.rooms) {
      const over = r.game?.phase === 'matchOver';
      const idle = now - r.touched > (over ? Math.min(limit, 6 * 3600 * 1000) : limit);
      if (idle && r.connectedCount() === 0) {
        r.dispose();
        this.rooms.delete(code);
        this.scheduleSave();
      }
    }
  }

  private scheduleSave(): void {
    if (!this.opts.dataFile || this.saveTimer) return;
    this.saveTimer = setTimeout(() => this.saveNow(), 1000);
  }

  saveNow(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    const file = this.opts.dataFile;
    if (!file) return;
    mkdirSync(dirname(file), { recursive: true });
    const data: SavedRoom[] = [...this.rooms.values()].map((r) => r.save());
    writeFileSync(`${file}.tmp`, JSON.stringify({ version: 1, rooms: data }));
    renameSync(`${file}.tmp`, file);
  }

  private load(): void {
    const file = this.opts.dataFile;
    if (!file || !existsSync(file)) return;
    try {
      const data = JSON.parse(readFileSync(file, 'utf8')) as { rooms: SavedRoom[] };
      for (const saved of data.rooms) this.rooms.set(saved.code, Room.restore(saved, this.roomOptions()));
    } catch (e) {
      console.error('Could not read saved tables:', e);
    }
  }
}

/** Files served next to the page, with their content type. Anything else gets the page. */
const STATIC_FILES: Record<string, string> = {
  '/favicon.svg': 'image/svg+xml',
  '/favicon-32.png': 'image/png',
  '/favicon.ico': 'image/png',
  '/apple-touch-icon.png': 'image/png',
  '/icon-192.png': 'image/png',
  '/icon-512.png': 'image/png',
  '/og-image.png': 'image/png',
  '/site.webmanifest': 'application/manifest+json',
  '/robots.txt': 'text/plain; charset=utf-8',
  '/sitemap.xml': 'application/xml; charset=utf-8',
  '/sw.js': 'text/javascript; charset=utf-8',
};

function sanitizeSettings(s: Partial<Settings> | undefined): Settings {
  return {
    jokers: s?.jokers === 2 ? 2 : 4,
    fourthColor: s?.fourthColor === 'black' ? 'black' : 'green',
    material: s?.material === 'wood' ? 'wood' : DEFAULT_SETTINGS.material,
    jokerPenalty: s?.jokerPenalty === 50 ? 50 : 5,
    ...(s?.onlyRound && [1, 2, 3, 4, 5, 6].includes(s.onlyRound) ? { onlyRound: s.onlyRound } : {}),
  };
}

export const pagePathFrom = (root: string) => join(root, 'packages/web/dist/index.html');
