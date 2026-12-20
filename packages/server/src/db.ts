/** Accounts, sign-in sessions, match history and ratings, in one SQLite file (node:sqlite). */
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { type AchProgress, type AccountInfo, cleanProgress, mergeProgress, type LeaderRow, type MatchSummary, type PersonalStats, type PlayerStats, type RoundLog, personalStatsOf } from '@faromi/engine';
import { START_RATING } from './elo.js';

export interface UserRow {
  id: number;
  email: string | null;
  google_sub: string | null;
  name: string;
  rating: number;
  rated_games: number;
  created: number;
}

export interface MatchPlayerInput {
  seat: number;
  userId: number | null;
  bot: string | null;
  name: string;
  total: number;
  place: number;
  ratingBefore: number | null;
  ratingAfter: number | null;
  /** Per-round details, kept for signed-in players' statistics. */
  rounds?: RoundLog[];
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const SESSION_DAYS = 365;
const CODE_MINUTES = 15;

export class Db {
  db: DatabaseSync;

  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY,
        email TEXT UNIQUE,
        google_sub TEXT UNIQUE,
        name TEXT NOT NULL,
        rating REAL NOT NULL DEFAULT ${START_RATING},
        rated_games INTEGER NOT NULL DEFAULT 0,
        created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS login_codes (
        email TEXT PRIMARY KEY,
        code_hash TEXT NOT NULL,
        expires INTEGER NOT NULL,
        sent INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS matches (
        id INTEGER PRIMARY KEY,
        code TEXT NOT NULL,
        ranked INTEGER NOT NULL,
        ended INTEGER NOT NULL,
        settings TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS match_players (
        match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        seat INTEGER NOT NULL,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        bot TEXT,
        name TEXT NOT NULL,
        total INTEGER NOT NULL,
        place INTEGER NOT NULL,
        rating_before REAL,
        rating_after REAL,
        PRIMARY KEY (match_id, seat)
      );
      CREATE INDEX IF NOT EXISTS match_players_user ON match_players(user_id);
      CREATE TABLE IF NOT EXISTS achievements (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        id TEXT NOT NULL,
        at INTEGER NOT NULL,
        PRIMARY KEY (user_id, id)
      );
      CREATE TABLE IF NOT EXISTS round_stats (
        match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        seat INTEGER NOT NULL,
        idx INTEGER NOT NULL,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        r INTEGER NOT NULL,
        pts INTEGER NOT NULL,
        won TEXT,
        no_meld INTEGER NOT NULL,
        robs INTEGER NOT NULL,
        rob_pts INTEGER NOT NULL,
        PRIMARY KEY (match_id, seat, idx)
      );
      CREATE INDEX IF NOT EXISTS round_stats_user ON round_stats(user_id);
      CREATE TABLE IF NOT EXISTS achievement_progress (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        data TEXT NOT NULL
      );
    `);
  }

  close(): void {
    this.db.close();
  }

  // Users

  userById(id: number): UserRow | undefined {
    return this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  }

  userByEmail(email: string): UserRow | undefined {
    return this.db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
  }

  userByGoogle(sub: string): UserRow | undefined {
    return this.db.prepare('SELECT * FROM users WHERE google_sub = ?').get(sub) as UserRow | undefined;
  }

  createUser(u: { email: string | null; googleSub?: string | null; name: string }): UserRow {
    const r = this.db
      .prepare('INSERT INTO users (email, google_sub, name, created) VALUES (?, ?, ?, ?)')
      .run(u.email, u.googleSub ?? null, u.name, Date.now());
    return this.userById(Number(r.lastInsertRowid))!;
  }

  linkGoogle(id: number, sub: string): void {
    this.db.prepare('UPDATE users SET google_sub = ? WHERE id = ?').run(sub, id);
  }

  setName(id: number, name: string): void {
    this.db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, id);
  }

  account(u: UserRow): AccountInfo {
    return { id: u.id, name: u.name, email: u.email, rating: Math.round(u.rating), ratedGames: u.rated_games };
  }

  // Sessions: the browser keeps a random token; only its hash is stored.

  createSession(userId: number): string {
    const token = randomBytes(24).toString('base64url');
    this.db.prepare('INSERT INTO sessions (token_hash, user_id, created) VALUES (?, ?, ?)').run(sha(token), userId, Date.now());
    return token;
  }

  userBySession(token: string | null | undefined): UserRow | undefined {
    if (!token || typeof token !== 'string') return undefined;
    const row = this.db.prepare('SELECT user_id, created FROM sessions WHERE token_hash = ?').get(sha(token)) as
      | { user_id: number; created: number }
      | undefined;
    if (!row || Date.now() - row.created > SESSION_DAYS * 86400e3) return undefined;
    return this.userById(row.user_id);
  }

  deleteSession(token: string): void {
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token));
  }

  // Email sign-in codes: 6 digits, 15 minutes, 5 tries, one email per 30 seconds.

  newLoginCode(email: string): string | { wait: number } {
    const now = Date.now();
    const old = this.db.prepare('SELECT sent FROM login_codes WHERE email = ?').get(email) as { sent: number } | undefined;
    if (old && now - old.sent < 30e3) return { wait: Math.ceil((30e3 - (now - old.sent)) / 1000) };
    const code = String(randomInt(0, 1e6)).padStart(6, '0');
    this.db
      .prepare('INSERT OR REPLACE INTO login_codes (email, code_hash, expires, sent, attempts) VALUES (?, ?, ?, ?, 0)')
      .run(email, sha(`${email}:${code}`), now + CODE_MINUTES * 60e3, now);
    return code;
  }

  checkLoginCode(email: string, code: string): boolean {
    const row = this.db.prepare('SELECT code_hash, expires, attempts FROM login_codes WHERE email = ?').get(email) as
      | { code_hash: string; expires: number; attempts: number }
      | undefined;
    if (!row || row.expires < Date.now() || row.attempts >= 5) return false;
    const a = Buffer.from(row.code_hash);
    const b = Buffer.from(sha(`${email}:${String(code).trim()}`));
    if (a.length === b.length && timingSafeEqual(a, b)) {
      this.db.prepare('DELETE FROM login_codes WHERE email = ?').run(email);
      return true;
    }
    this.db.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE email = ?').run(email);
    return false;
  }

  // Matches and ratings

  /** Saves a finished match; for a ranked one also the players' new ratings, all at once. */
  recordMatch(m: { code: string; ranked: boolean; settings: object; players: MatchPlayerInput[] }): number {
    this.db.exec('BEGIN');
    try {
      const r = this.db
        .prepare('INSERT INTO matches (code, ranked, ended, settings) VALUES (?, ?, ?, ?)')
        .run(m.code, m.ranked ? 1 : 0, Date.now(), JSON.stringify(m.settings));
      const id = Number(r.lastInsertRowid);
      const ins = this.db.prepare(
        'INSERT INTO match_players (match_id, seat, user_id, bot, name, total, place, rating_before, rating_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      );
      const upd = this.db.prepare('UPDATE users SET rating = ?, rated_games = rated_games + 1 WHERE id = ?');
      const insRound = this.db.prepare(
        'INSERT INTO round_stats (match_id, seat, idx, user_id, r, pts, won, no_meld, robs, rob_pts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      );
      for (const p of m.players) {
        ins.run(id, p.seat, p.userId, p.bot, p.name, p.total, p.place, p.ratingBefore, p.ratingAfter);
        if (p.userId !== null)
          (p.rounds ?? []).forEach((x, idx) => insRound.run(id, p.seat, idx, p.userId, x.r, x.pts, x.won, x.noMeld ? 1 : 0, x.robs, x.robPts));
        if (m.ranked && p.userId !== null && p.ratingAfter !== null) upd.run(p.ratingAfter, p.userId);
      }
      this.db.exec('COMMIT');
      return id;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  history(userId: number, limit = 30): MatchSummary[] {
    const ids = this.db
      .prepare('SELECT m.id, m.ended, m.ranked FROM matches m JOIN match_players p ON p.match_id = m.id WHERE p.user_id = ? ORDER BY m.ended DESC LIMIT ?')
      .all(userId, limit) as { id: number; ended: number; ranked: number }[];
    const players = this.db.prepare('SELECT * FROM match_players WHERE match_id = ? ORDER BY place, seat');
    return ids.map((m) => ({
      id: m.id,
      ended: m.ended,
      ranked: !!m.ranked,
      players: (players.all(m.id) as { user_id: number | null; bot: string | null; name: string; total: number; place: number; rating_before: number | null; rating_after: number | null }[]).map(
        (p) => ({
          name: p.name,
          bot: p.bot,
          total: p.total,
          place: p.place,
          ratingBefore: p.rating_before === null ? null : Math.round(p.rating_before),
          ratingAfter: p.rating_after === null ? null : Math.round(p.rating_after),
          me: p.user_id === userId,
        }),
      ),
    }));
  }

  leaderboard(limit = 50): LeaderRow[] {
    return (
      this.db
        .prepare(
          `SELECT u.id, u.name, u.rating, u.rated_games, COUNT(p.match_id) AS matches, COALESCE(SUM(p.place = 1), 0) AS wins
           FROM users u LEFT JOIN match_players p ON p.user_id = u.id
           WHERE u.rated_games > 0 GROUP BY u.id ORDER BY u.rating DESC LIMIT ?`,
        )
        .all(limit) as { id: number; name: string; rating: number; rated_games: number; matches: number; wins: number }[]
    ).map((r) => ({ id: r.id, name: r.name, rating: Math.round(r.rating), ratedGames: r.rated_games, matches: Number(r.matches), wins: Number(r.wins) }));
  }

  /** Unlocked achievements of a player (ids are the web app's; the server only keeps them). */
  achievements(userId: number): { id: string; at: number }[] {
    return (this.db.prepare('SELECT id, at FROM achievements WHERE user_id = ? ORDER BY at').all(userId) as { id: string; at: number }[]).map((r) => ({ id: r.id, at: Number(r.at) }));
  }

  addAchievements(userId: number, items: { id: string; at: number }[]): void {
    const ins = this.db.prepare('INSERT OR IGNORE INTO achievements (user_id, id, at) VALUES (?, ?, ?)');
    for (const it of items.slice(0, 100)) {
      if (typeof it?.id !== 'string' || !/^[A-Za-z0-9]{1,32}$/.test(it.id)) continue;
      const at = Number.isFinite(it.at) && it.at > 0 && it.at <= Date.now() + 60000 ? Math.floor(it.at) : Date.now();
      ins.run(userId, it.id, at);
    }
  }

  /** Statistics over every online round of a signed-in player (null before the first one). */
  roundStats(userId: number): PersonalStats | null {
    const rows = this.db.prepare('SELECT r, pts, won, no_meld, robs, rob_pts FROM round_stats WHERE user_id = ?').all(userId) as {
      r: number; pts: number; won: string | null; no_meld: number; robs: number; rob_pts: number;
    }[];
    return personalStatsOf(
      rows.map((x) => ({ r: Number(x.r), pts: Number(x.pts), won: (x.won as RoundLog['won']) ?? null, noMeld: !!x.no_meld, robs: Number(x.robs), robPts: Number(x.rob_pts) })),
    );
  }

  /** Achievement progress (mergeable sets and per-device counters), or null before the first sync. */
  achProgress(userId: number): AchProgress | null {
    const r = this.db.prepare('SELECT data FROM achievement_progress WHERE user_id = ?').get(userId) as { data: string } | undefined;
    if (!r) return null;
    try {
      return cleanProgress(JSON.parse(r.data));
    } catch {
      return null;
    }
  }

  /** Merges a device's progress into the stored one and returns the result. */
  mergeAchProgress(userId: number, raw: unknown): AchProgress {
    const merged = mergeProgress(this.achProgress(userId) ?? cleanProgress({}), cleanProgress(raw));
    this.db
      .prepare('INSERT INTO achievement_progress (user_id, data) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data')
      .run(userId, JSON.stringify(merged));
    return merged;
  }

  stats(userId: number): PlayerStats {
    const r = this.db
      .prepare(
        `SELECT COUNT(*) AS matches, COALESCE(SUM(place = 1), 0) AS wins, COALESCE(SUM(place <= 3), 0) AS podiums, MAX(total) AS best
         FROM match_players WHERE user_id = ?`,
      )
      .get(userId) as { matches: number; wins: number; podiums: number; best: number | null };
    return { matches: Number(r.matches), wins: Number(r.wins), podiums: Number(r.podiums), bestTotal: r.best === null ? null : Number(r.best) };
  }
}
