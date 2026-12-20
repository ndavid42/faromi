import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { type Action, type ClientMsg, type PlayerView, type ServerMsg, DEFAULT_SETTINGS } from '@faromi/engine';
import { PERSONALITIES, nextAction } from '@faromi/ai';
import { GameServer } from '../src/server.js';

/** A test player: a socket plus everything the server has told it. */
class Client {
  ws: WebSocket;
  msgs: ServerMsg[] = [];
  view: PlayerView | null = null;
  waitingNext: number[] = [];
  welcome: Extract<ServerMsg, { t: 'welcome' }> | null = null;
  private waiters: (() => void)[] = [];
  private nextId = 1;
  constructor(port: number) {
    this.ws = new WebSocket(`ws://localhost:${port}/ws`);
    this.ws.on('message', (d) => {
      const m = JSON.parse(String(d)) as ServerMsg;
      this.msgs.push(m);
      if (m.t === 'view') {
        this.view = m.view;
        this.waitingNext = m.waitingNext;
      }
      if (m.t === 'welcome') this.welcome = m;
      const w = this.waiters;
      this.waiters = [];
      w.forEach((f) => f());
    });
  }
  open() {
    return new Promise<void>((r) => this.ws.once('open', () => r()));
  }
  send(m: ClientMsg) {
    this.ws.send(JSON.stringify(m));
  }
  async until<T>(f: () => T | undefined | null | false, ms = 5000): Promise<T> {
    const end = Date.now() + ms;
    for (;;) {
      const v = f();
      if (v) return v;
      if (Date.now() > end) throw new Error('timeout');
      await new Promise<void>((r) => {
        this.waiters.push(r);
        setTimeout(r, 50);
      });
    }
  }
  async act(action: Action) {
    const id = this.nextId++;
    this.send({ t: 'act', id, action });
    const res = await this.until(() => this.msgs.find((m) => m.t === 'result' && m.id === id));
    return (res as Extract<ServerMsg, { t: 'result' }>).error;
  }
  lastError() {
    return [...this.msgs].reverse().find((m) => m.t === 'error') as Extract<ServerMsg, { t: 'error' }> | undefined;
  }
  close() {
    this.ws.close();
  }
}

let server: GameServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

async function boot(dataFile?: string) {
  server = new GameServer({ port: 0, botDelay: 0, dataFile });
  return server.listen();
}

describe('game server', () => {
  it('serves the page from memory with an ETag and answers 304 when unchanged', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'faromi-page-'));
    const page = join(dir, 'index.html');
    writeFileSync(page, '<html><head><meta name="faromi-build" content="abc"></head>v1</html>');
    server = new GameServer({ port: 0, botDelay: 0, pagePath: page });
    const port = await server.listen();
    const r1 = await fetch(`http://localhost:${port}/`);
    const etag = r1.headers.get('etag')!;
    expect(r1.status).toBe(200);
    expect(await r1.text()).toContain('v1');
    expect(etag).toMatch(/^".+"$/);
    expect((await fetch(`http://localhost:${port}/`, { headers: { 'if-none-match': etag } })).status).toBe(304);
    expect((await fetch(`http://localhost:${port}/`, { headers: { 'if-none-match': `W/${etag}` } })).status).toBe(304);
    // A new build changes the page: the old ETag gets the new page.
    writeFileSync(page, '<html><head><meta name="faromi-build" content="def"></head>v2 longer</html>');
    const r3 = await fetch(`http://localhost:${port}/`, { headers: { 'if-none-match': etag } });
    expect(r3.status).toBe(200);
    expect(await r3.text()).toContain('v2');
    expect(r3.headers.get('etag')).not.toBe(etag);
  });

  it('creates a table, lets a friend join by code, and starts', async () => {
    const port = await boot();
    const host = new Client(port);
    await host.open();
    host.send({ t: 'create', name: 'Dave', seats: [null, null, 'bence'], settings: DEFAULT_SETTINGS });
    const w = await host.until(() => host.welcome);
    expect(w.code).toMatch(/^[A-Z]{4}$/);

    const friend = new Client(port);
    await friend.open();
    friend.send({ t: 'join', code: w.code.toLowerCase(), name: '  Anna  ' });
    const fw = await friend.until(() => friend.welcome);
    expect(fw.seat).toBe(1);

    const lobby = await host.until(() => {
      const l = [...host.msgs].reverse().find((m) => m.t === 'lobby');
      return l && l.t === 'lobby' && l.lobby.seats[1]!.name === 'Anna' ? l.lobby : null;
    });
    expect(lobby.seats.map((s) => s.kind)).toEqual(['human', 'human', 'bot']);

    // Only the host starts, and a full table can't be joined.
    friend.send({ t: 'start' });
    await friend.until(() => friend.lastError()?.message === 'Only the host can start the match.');
    const third = new Client(port);
    await third.open();
    third.send({ t: 'join', code: w.code, name: 'X' });
    await third.until(() => third.lastError()?.message === 'This table is full.');

    host.send({ t: 'start' });
    const v = await host.until(() => host.view);
    expect(v.seat).toBe(0);
    expect(v.rack.length).toBeGreaterThanOrEqual(14);
    expect(JSON.stringify(v)).not.toContain('"talon"');
    [host, friend, third].forEach((c) => c.close());
  });

  it('plays a whole match: two people online and two bots', async () => {
    const port = await boot();
    const a = new Client(port);
    await a.open();
    a.send({ t: 'create', name: 'A', seats: [null, 'olga', null, 'gizi'], settings: DEFAULT_SETTINGS });
    const { code } = await a.until(() => a.welcome);
    const b = new Client(port);
    await b.open();
    b.send({ t: 'join', code, name: 'B' });
    await b.until(() => b.welcome);
    a.send({ t: 'start' });
    const players = [a, b];
    const brain = PERSONALITIES.find((p) => p.id === 'bence')!;
    let logs = 0;
    for (let step = 0; step < 20000; step++) {
      await Promise.all(players.map((c) => c.until(() => c.view)));
      const v = a.view!;
      if (v.phase === 'matchOver') break;
      let moved = false;
      for (const c of players) {
        const cv = c.view!;
        if (cv.phase === 'roundOver' && c.waitingNext.includes(cv.seat)) {
          c.send({ t: 'next' });
          await c.until(() => !c.waitingNext.includes(cv.seat) || c.view!.phase !== 'roundOver');
          moved = true;
        } else if ((cv.phase === 'swap' && cv.mySwapOffer === null) || (cv.phase === 'play' && cv.turn.seat === cv.seat)) {
          const err = await c.act(nextAction(cv, brain, Math.random));
          if (err) {
            // Same fallback as the browser: draw, then discard anything.
            const fallback = cv.turn.mainDraw === null ? await c.act({ type: 'draw', source: 'talon' }) : 'x';
            if (fallback) await c.act({ type: 'discard', tileId: c.view!.rack[0]!.id });
          }
          moved = true;
        }
      }
      if (!moved) await new Promise((r) => setTimeout(r, 5));
      logs = a.msgs.filter((m) => m.t === 'log').length;
    }
    expect(a.view!.phase).toBe('matchOver');
    expect(b.view!.totals).toEqual(a.view!.totals);
    expect(logs).toBeGreaterThan(50);
    a.close();
    b.close();
  }, 120000);

  it('gives a seat back after a reconnect, and keeps tables over a restart', async () => {
    const dataFile = join(mkdtempSync(join(tmpdir(), 'faromi-')), 'tables.json');
    let port = await boot(dataFile);
    const a = new Client(port);
    await a.open();
    a.send({ t: 'create', name: 'A', seats: [null, 'kata'], settings: DEFAULT_SETTINGS });
    const { code, token } = await a.until(() => a.welcome);
    a.send({ t: 'start' });
    const before = await a.until(() => a.view);
    a.close();

    await server!.close();
    port = await boot(dataFile);
    const again = new Client(port);
    await again.open();
    again.send({ t: 'resume', code, token: 'wrong' });
    await again.until(() => again.lastError()?.fatal);
    again.send({ t: 'resume', code, token });
    const v = await again.until(() => again.view);
    expect(v.seat).toBe(0);
    expect(v.rack.map((x) => x.id).sort()).toEqual(before.rack.map((x) => x.id).sort());
    again.close();
  });
});
