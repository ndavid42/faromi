import { createSign, generateKeyPairSync } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { type AccountInfo, type ClientMsg, type LobbyInfo, type ServerMsg, DEFAULT_SETTINGS } from '@faromi/engine';
import { verifyGoogleToken } from '../src/auth.js';
import { Db } from '../src/db.js';
import { expected, kFactor, rateMatch } from '../src/elo.js';
import { GameServer } from '../src/server.js';

describe('ELO', () => {
  it('moves two equal players by K/2 each way', () => {
    const [a, b] = rateMatch([{ rating: 1500, ratedGames: 0 }, { rating: 1500, ratedGames: 0 }], [300, 100]);
    expect(a).toBeCloseTo(1520);
    expect(b).toBeCloseTo(1480);
  });

  it('rates 4 players pairwise and keeps bots fixed', () => {
    const players = [
      { rating: 1500, ratedGames: 30 },
      { rating: 1600, ratedGames: 5 },
      { rating: 1400, ratedGames: 0, fixed: true },
      { rating: 1100, ratedGames: 0, fixed: true },
    ];
    const r = rateMatch(players, [500, 200, 200, -100]);
    // Seat 0 beat everyone: K 24 / 3 * sum(1 - E).
    const e0 = expected(1500, 1600) + expected(1500, 1400) + expected(1500, 1100);
    expect(r[0]).toBeCloseTo(1500 + (24 / 3) * (3 - e0));
    // Seat 1 lost to 0, tied with 2, beat 3: K 40.
    const s1 = 0 - expected(1600, 1500) + (0.5 - expected(1600, 1400)) + (1 - expected(1600, 1100));
    expect(r[1]).toBeCloseTo(1600 + (40 / 3) * s1);
    expect(r[2]).toBe(1400);
    expect(r[3]).toBe(1100);
    expect(kFactor(19)).toBe(40);
    expect(kFactor(20)).toBe(24);
  });

  it('puts a player who left below everyone', () => {
    const r = rateMatch([{ rating: 1500, ratedGames: 0, forfeit: true }, { rating: 1500, ratedGames: 0 }], [900, -300]);
    expect(r[0]).toBeLessThan(1500);
    expect(r[1]).toBeGreaterThan(1500);
  });
});

describe('database', () => {
  it('checks sign-in codes: right code once, 5 tries, 30 s between emails', () => {
    const db = new Db(':memory:');
    const code = db.newLoginCode('a@b.hu') as string;
    expect(code).toMatch(/^\d{6}$/);
    expect(db.newLoginCode('a@b.hu')).toHaveProperty('wait');
    expect(db.checkLoginCode('a@b.hu', '000000x')).toBe(false);
    expect(db.checkLoginCode('a@b.hu', code)).toBe(true);
    expect(db.checkLoginCode('a@b.hu', code)).toBe(false);
    db.close();
  });

  it('keeps sessions by token and records ranked matches', () => {
    const db = new Db(':memory:');
    const u = db.createUser({ email: 'x@y.hu', name: 'X' });
    const token = db.createSession(u.id);
    expect(db.userBySession(token)?.id).toBe(u.id);
    expect(db.userBySession('nope')).toBeUndefined();
    db.recordMatch({
      code: 'ABCD',
      ranked: true,
      settings: {},
      players: [
        {
          seat: 0, userId: u.id, bot: null, name: 'X', total: 300, place: 1, ratingBefore: 1500, ratingAfter: 1520,
          rounds: [
            { r: 1, pts: 150, won: 'rummy', noMeld: false, robs: 2, robPts: 15 },
            { r: 2, pts: 150, won: null, noMeld: false, robs: 0, robPts: 0 },
          ],
        },
        { seat: 1, userId: null, bot: 'bence', name: 'Bence', total: 100, place: 2, ratingBefore: 1400, ratingAfter: 1400, rounds: [{ r: 1, pts: 1, won: null, noMeld: true, robs: 0, robPts: 0 }] },
      ],
    });
    expect(db.account(db.userById(u.id)!)).toMatchObject({ rating: 1520, ratedGames: 1 });
    expect(db.history(u.id)[0]!.players[0]).toMatchObject({ me: true, ratingAfter: 1520 });
    expect(db.leaderboard()).toEqual([{ id: u.id, name: 'X', rating: 1520, ratedGames: 1, matches: 1, wins: 1 }]);
    expect(db.stats(u.id)).toEqual({ matches: 1, wins: 1, podiums: 1, bestTotal: 300 });
    expect(db.roundStats(u.id)).toMatchObject({ rounds: 2, rummy: 1, robs: 2, robPts: 15, byRound: [{ r: 1, played: 1, avg: 150, wins: 1 }, { r: 2, played: 1, wins: 0 }, { r: 3, played: 0 }, {}, {}, {}] });
    expect(db.roundStats(999)).toBeNull();
    expect(db.achProgress(u.id)).toBeNull();
    db.mergeAchProgress(u.id, { days: ['2026-12-01'], counts: { a: { rummy: 2, jokers: 0, matches: 1 } } });
    expect(db.mergeAchProgress(u.id, { days: ['2026-12-02'], counts: { a: { rummy: 1, jokers: 0, matches: 3 }, b: { rummy: 1, jokers: 1, matches: 0 } } })).toEqual({
      days: ['2026-12-01', '2026-12-02'], roundTypesWon: [], botsBeaten: [],
      counts: { a: { rummy: 2, jokers: 0, matches: 3 }, b: { rummy: 1, jokers: 1, matches: 0 } },
    });
    db.deleteSession(token);
    expect(db.userBySession(token)).toBeUndefined();
    db.close();
  });
});

describe('Google sign-in token check', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' };
  const keys = async () => [jwk];
  const sign = (claims: object, kid = 'k1') => {
    const h = Buffer.from(JSON.stringify({ alg: 'RS256', kid })).toString('base64url');
    const p = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const sig = createSign('RSA-SHA256').update(`${h}.${p}`).sign(privateKey).toString('base64url');
    return `${h}.${p}.${sig}`;
  };
  const good = { iss: 'https://accounts.google.com', aud: 'cid', sub: '42', email: 'd@x.hu', email_verified: true, exp: Date.now() / 1000 + 600 };

  it('accepts a valid token and rejects wrong audience, expiry or signature', async () => {
    expect(await verifyGoogleToken(sign(good), 'cid', keys)).toMatchObject({ sub: '42', email: 'd@x.hu' });
    expect(await verifyGoogleToken(sign({ ...good, aud: 'other' }), 'cid', keys)).toBeNull();
    expect(await verifyGoogleToken(sign({ ...good, exp: 1 }), 'cid', keys)).toBeNull();
    const t = sign(good);
    expect(await verifyGoogleToken(t.slice(0, -4) + 'AAAA', 'cid', keys)).toBeNull();
    expect(await verifyGoogleToken(sign(good, 'k2'), 'cid', keys)).toBeNull();
  });
});

// Server-level: sign in over HTTP, then play a ranked match over the WebSocket.

let server: GameServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

const mails: { to: string; subject: string }[] = [];

async function boot(extra: Partial<ConstructorParameters<typeof GameServer>[0]> = {}) {
  server = new GameServer({
    port: 0,
    botDelay: 0,
    mail: { send: async (to, subject) => void mails.push({ to, subject }) },
    ...extra,
  });
  return server.listen();
}

async function signIn(port: number, email: string, name: string): Promise<{ token: string; account: AccountInfo }> {
  const base = `http://localhost:${port}/api`;
  const r1 = await fetch(`${base}/auth/email`, { method: 'POST', body: JSON.stringify({ email }) });
  expect(r1.status).toBe(200);
  const code = /(\d{6})/.exec(mails.filter((m) => m.to === email).at(-1)!.subject)![1]!;
  const bad = await fetch(`${base}/auth/verify`, { method: 'POST', body: JSON.stringify({ email, code: '999999' === code ? '111111' : '999999' }) });
  expect(bad.status).toBe(400);
  const r2 = await fetch(`${base}/auth/verify`, { method: 'POST', body: JSON.stringify({ email, code, name }) });
  return (await r2.json()) as { token: string; account: AccountInfo };
}

function client(port: number) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  const msgs: ServerMsg[] = [];
  ws.on('message', (d) => msgs.push(JSON.parse(String(d)) as ServerMsg));
  const send = (m: ClientMsg) => ws.send(JSON.stringify(m));
  const until = async <T>(f: () => T | undefined | null | false, ms = 10000): Promise<T> => {
    const end = Date.now() + ms;
    for (;;) {
      const v = f();
      if (v) return v;
      if (Date.now() > end) throw new Error('timeout');
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  const last = <K extends ServerMsg['t']>(t: K) => [...msgs].reverse().find((m) => m.t === t) as Extract<ServerMsg, { t: K }> | undefined;
  return { ws, msgs, send, until, last, open: () => new Promise<void>((r) => ws.once('open', () => r())) };
}

describe('accounts on the server', () => {
  it('signs in by email code, renames, and needs an account for ranked tables', async () => {
    const port = await boot();
    const { token, account } = await signIn(port, 'dave@example.hu', 'Dave');
    expect(account).toMatchObject({ name: 'Dave', rating: 1500, ratedGames: 0 });
    const me = await fetch(`http://localhost:${port}/api/me`, { headers: { authorization: `Bearer ${token}` } });
    expect(((await me.json()) as { account: AccountInfo }).account.email).toBe('dave@example.hu');
    const ren = await fetch(`http://localhost:${port}/api/me`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ name: 'Dávid' }) });
    expect(((await ren.json()) as { account: AccountInfo }).account.name).toBe('Dávid');
    expect((await fetch(`http://localhost:${port}/api/me`)).status).toBe(401);
    const cfg = await (await fetch(`http://localhost:${port}/api/config`)).json();
    expect(cfg).toEqual({ googleClientId: null, emailLogin: true });

    const guest = client(port);
    await guest.open();
    guest.send({ t: 'create', name: 'G', seats: [null, 'kata'], settings: DEFAULT_SETTINGS, ranked: true });
    await guest.until(() => guest.last('error')?.message === 'Sign in to play at a ranked table.');

    const host = client(port);
    await host.open();
    host.send({ t: 'auth', token });
    host.send({ t: 'create', name: 'ignored', seats: [null, null], settings: { ...DEFAULT_SETTINGS, jokers: 4, jokerPenalty: 50 }, ranked: true });
    const lobby = await host.until(() => host.last('lobby')?.lobby);
    expect(lobby).toMatchObject({ ranked: true, turnSeconds: 120, settings: { jokers: 2, jokerPenalty: 5 } });
    expect(lobby.seats[0]).toMatchObject({ name: 'Dávid', account: true, rating: 1500 });
    guest.send({ t: 'join', code: lobby.code, name: 'G' });
    await guest.until(() => guest.last('error')?.message === 'Sign in to play at a ranked table.');
    guest.ws.close();
    host.ws.close();
  });

  it('plays a ranked match on the clock and rates it', async () => {
    // Very short turns: the autopilot plays every human turn, the whole match runs by itself.
    const port = await boot({ rankedTurnSeconds: 0.02, scoreSeconds: 0.02 });
    const a = await signIn(port, 'a@x.hu', 'Anna');
    const b = await signIn(port, 'b@x.hu', 'Béla');
    const ca = client(port);
    const cb = client(port);
    await Promise.all([ca.open(), cb.open()]);
    ca.send({ t: 'auth', token: a.token });
    cb.send({ t: 'auth', token: b.token });
    ca.send({ t: 'create', name: '', seats: [null, null, 'bence'], settings: DEFAULT_SETTINGS, ranked: true });
    const code = (await ca.until(() => ca.last('welcome'))).code;
    cb.send({ t: 'join', code, name: '' });
    await cb.until(() => cb.last('welcome'));
    ca.send({ t: 'start' });
    const v = await ca.until(() => ca.last('view'));
    expect(v.msLeft).not.toBeNull();
    const done = await ca.until(() => {
      const l = ca.last('lobby')?.lobby as LobbyInfo | undefined;
      return l?.ratings ? l : null;
    }, 60000).catch((e) => {
      const lv = ca.last('view')!;
      console.log('STUCK', lv.view.phase, lv.view.round, lv.view.turn.seat, lv.view.turnIndex, lv.msLeft, Date.now(), lv.waitingNext);
      throw e;
    });
    expect(ca.last('view')!.view.phase).toBe('matchOver');
    const totals = ca.last('view')!.view.totals;
    const [ra, rb, rbot] = done.ratings!;
    expect(rbot).toEqual({ before: 1400, after: 1400 });
    // The one with more points gains against the other.
    if (totals[0]! > totals[1]!) expect(ra!.after - ra!.before).toBeGreaterThan(rb!.after - rb!.before);
    const board = (await (await fetch(`http://localhost:${port}/api/leaderboard`)).json()) as { rows: { name: string; ratedGames: number }[] };
    expect(board.rows.map((r) => r.name).sort()).toEqual(['Anna', 'Béla']);
    const me = (await (await fetch(`http://localhost:${port}/api/me`, { headers: { authorization: `Bearer ${a.token}` } })).json()) as {
      history: { ranked: boolean; players: { me: boolean }[] }[];
      roundStats: { rounds: number } | null;
    };
    expect(me.history[0]!.ranked).toBe(true);
    expect(me.roundStats?.rounds).toBe(6);
    ca.ws.close();
    cb.ws.close();
  }, 90000);

  it('lets the autopilot move for a player who is away (unranked, after the grace time)', async () => {
    const port = await boot({ graceSeconds: 0.05 });
    const a = client(port);
    await a.open();
    a.send({ t: 'create', name: 'A', seats: [null, null], settings: DEFAULT_SETTINGS });
    const code = (await a.until(() => a.last('welcome'))).code;
    const b = client(port);
    await b.open();
    b.send({ t: 'join', code, name: 'B' });
    await b.until(() => b.last('welcome'));
    a.send({ t: 'start' });
    await b.until(() => b.last('view'));
    b.ws.close();
    // A answers the swap; B's swap and turns are then played for them while A keeps playing.
    a.send({ t: 'act', id: 1, action: { type: 'offerSwap', tileIds: [] } });
    // Whoever starts depends on the deal: if it is A, A opens with a discard so that B's turn comes.
    const play = await a.until(() => {
      const v = a.last('view')?.view;
      return v?.phase === 'play' ? v : undefined;
    });
    if (play.turn.seat === 0) a.send({ t: 'act', id: 2, action: { type: 'discard', tileId: play.rack[0]!.id } });
    const away = await a.until(() => a.msgs.find((m) => m.t === 'log' && m.entry.seat === 1));
    expect(away).toBeTruthy();
    a.ws.close();
  });
});
