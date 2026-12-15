/** The game server: serves the web page and runs private tables over a WebSocket at /ws. */
import { randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { type ClientMsg, type ServerMsg, DEFAULT_SETTINGS, type Settings } from '@faromi/engine';
import { PERSONALITIES } from '@faromi/ai';
import { type Conn, Room, type SavedRoom, type Seat, cleanName, newToken } from './room.js';

export interface ServerOptions {
  port: number;
  /** The built page (packages/web/dist/index.html); without it only /ws and /health answer. */
  pagePath?: string;
  /** Where tables are saved, so they survive a restart; none = memory only. */
  dataFile?: string;
  botDelay?: number;
  /** Tables nobody has touched for this long are removed (ms). */
  idleLimit?: number;
}

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export class GameServer {
  rooms = new Map<string, Room>();
  http: Server;
  wss: WebSocketServer;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private sweepTimer: ReturnType<typeof setInterval>;

  constructor(private opts: ServerOptions) {
    this.load();
    this.http = createServer((req, res) => this.serveHttp(req, res));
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
  }

  private roomOptions() {
    return { botDelay: this.opts.botDelay ?? 700, onChange: () => this.scheduleSave() };
  }

  private newCode(): string {
    for (;;) {
      const code = Array.from({ length: 4 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');
      if (!this.rooms.has(code)) return code;
    }
  }

  private serveHttp(req: IncomingMessage, res: ServerResponse): void {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, tables: this.rooms.size }));
      return;
    }
    if (req.method !== 'GET' || !this.opts.pagePath || !existsSync(this.opts.pagePath)) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
    res.end(readFileSync(this.opts.pagePath));
  }

  private onConnection(ws: WebSocket): void {
    let room: Room | null = null;
    let seat = -1;
    const conn: Conn = {
      send: (msg: ServerMsg) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
      },
    };
    const fail = (message: string, fatal = false) => conn.send({ t: 'error', message, fatal });
    const enter = (r: Room, s: number, token: string) => {
      room = r;
      seat = s;
      conn.send({ t: 'welcome', code: r.code, seat: s, token });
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
        case 'create': {
          if (room) return fail('You are already at a table.');
          const wanted = Array.isArray(msg.seats) ? msg.seats.slice(0, 4) : [];
          if (wanted.length < 2) return fail('A table needs 2 to 4 seats.');
          const token = newToken();
          const seats: Seat[] = wanted.map((bot, i) => {
            if (i === 0) return { kind: 'human', name: cleanName(msg.name, 'Host'), token };
            const p = PERSONALITIES.find((x) => x.id === bot);
            return p ? { kind: 'bot', name: p.name, bot: p.id } : { kind: 'open', name: '' };
          });
          const r = new Room(this.newCode(), seats, sanitizeSettings(msg.settings), this.roomOptions());
          this.rooms.set(r.code, r);
          this.scheduleSave();
          return enter(r, 0, token);
        }
        case 'join': {
          if (room) return fail('You are already at a table.');
          const r = this.rooms.get(String(msg.code ?? '').trim().toUpperCase());
          if (!r) return fail('No table with this code.');
          const res = r.join(cleanName(msg.name, 'Player'));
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

function sanitizeSettings(s: Partial<Settings> | undefined): Settings {
  return {
    jokers: s?.jokers === 2 ? 2 : 4,
    fourthColor: s?.fourthColor === 'black' ? 'black' : 'green',
    material: s?.material === 'wood' ? 'wood' : DEFAULT_SETTINGS.material,
    jokerPenalty: s?.jokerPenalty === 50 ? 50 : 5,
  };
}

export const pagePathFrom = (root: string) => join(root, 'packages/web/dist/index.html');
