/**
 * Sign-in and account API (JSON over HTTP under /api):
 *   GET  /api/config        which sign-in methods are on
 *   POST /api/auth/email    { email }               sends a 6-digit code
 *   POST /api/auth/verify   { email, code, name? }  -> { token, account }
 *   POST /api/auth/google   { credential }          -> { token, account }
 *   GET  /api/me            -> { account, history, stats, roundStats, achievements, progress }   (Authorization: Bearer <token>)
 *   POST /api/achievements  { items: [{ id, at }], progress? } -> { achievements, progress }   (merges unlocked achievements and progress)
 *   POST /api/me            { name }                -> { account }
 *   POST /api/logout
 *   GET  /api/leaderboard   -> { rows, bots }  (bots: the fixed rating of each bot level)
 */
import { type JsonWebKey, createPublicKey, createVerify } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Db, UserRow } from './db.js';
import { cleanName } from './room.js';
import { BOT_RATINGS } from './elo.js';

export interface MailSender {
  send(to: string, subject: string, text: string): Promise<void>;
}

export interface AuthOptions {
  db: Db;
  mail: MailSender | null;
  googleClientId: string | null;
  /** Fetches Google's signing keys; replaceable in tests. */
  googleKeys?: () => Promise<JsonWebKey[]>;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const tokenOf = (req: IncomingMessage): string | null => {
  const h = req.headers.authorization;
  return h?.startsWith('Bearer ') ? h.slice(7) : null;
};

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

export async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 16 * 1024) throw new Error('too big');
    chunks.push(c as Buffer);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  const v = text ? JSON.parse(text) : {};
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

let keyCache: { keys: JsonWebKey[]; until: number } | null = null;
async function fetchGoogleKeys(): Promise<JsonWebKey[]> {
  if (keyCache && keyCache.until > Date.now()) return keyCache.keys;
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  const body = (await res.json()) as { keys: JsonWebKey[] };
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '')?.[1] ?? 3600);
  keyCache = { keys: body.keys, until: Date.now() + maxAge * 1000 };
  return body.keys;
}

/** Checks a Google ID token (RS256 JWT) and returns its claims, or null. */
export async function verifyGoogleToken(
  credential: string,
  clientId: string,
  keys: () => Promise<JsonWebKey[]> = fetchGoogleKeys,
): Promise<{ sub: string; email?: string; email_verified?: boolean; name?: string } | null> {
  const parts = credential.split('.');
  if (parts.length !== 3) return null;
  const [h, p, sig] = parts as [string, string, string];
  let header: { alg?: string; kid?: string };
  let claims: { iss?: string; aud?: string; exp?: number; sub?: string; email?: string; email_verified?: boolean; name?: string };
  try {
    header = JSON.parse(Buffer.from(h, 'base64url').toString());
    claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  } catch {
    return null;
  }
  if (header.alg !== 'RS256') return null;
  const jwk = (await keys()).find((k) => (k as { kid?: string }).kid === header.kid);
  if (!jwk) return null;
  const ok = createVerify('RSA-SHA256').update(`${h}.${p}`).verify(createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(sig, 'base64url'));
  if (!ok) return null;
  if (claims.aud !== clientId) return null;
  if (claims.iss !== 'accounts.google.com' && claims.iss !== 'https://accounts.google.com') return null;
  if (!claims.exp || claims.exp * 1000 < Date.now() || !claims.sub) return null;
  return { sub: claims.sub, email: claims.email, email_verified: claims.email_verified, name: claims.name };
}

const nameFromEmail = (email: string) => cleanName(email.split('@')[0]!.replace(/[._-]+/g, ' '), 'Player');

/** Handles /api requests; returns false for any other path. */
export async function handleApi(req: IncomingMessage, res: ServerResponse, opts: AuthOptions): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://x');
  if (!url.pathname.startsWith('/api/')) return false;
  const { db } = opts;
  const route = `${req.method} ${url.pathname}`;
  const signIn = (u: UserRow) => json(res, 200, { token: db.createSession(u.id), account: db.account(u) });
  try {
    switch (route) {
      case 'GET /api/config':
        return json(res, 200, { googleClientId: opts.googleClientId, emailLogin: !!opts.mail }), true;

      case 'POST /api/auth/email': {
        if (!opts.mail) return json(res, 400, { error: 'Email sign-in is not set up on this server.' }), true;
        const body = await readJson(req);
        const email = String(body.email ?? '').trim().toLowerCase();
        if (!EMAIL_RE.test(email) || email.length > 200) return json(res, 400, { error: 'That is not an email address.' }), true;
        const code = db.newLoginCode(email);
        if (typeof code !== 'string') return json(res, 429, { error: `Wait ${code.wait} seconds before asking for a new code.` }), true;
        await opts.mail.send(
          email,
          `Farömi belépési kód: ${code}`,
          `A Farömi belépési kódod / Your Farömi sign-in code:\n\n    ${code}\n\n15 percig érvényes. / Valid for 15 minutes.\n`,
        );
        return json(res, 200, { ok: true }), true;
      }

      case 'POST /api/auth/verify': {
        const body = await readJson(req);
        const email = String(body.email ?? '').trim().toLowerCase();
        if (!db.checkLoginCode(email, String(body.code ?? ''))) return json(res, 400, { error: 'Wrong or expired code.' }), true;
        const user = db.userByEmail(email) ?? db.createUser({ email, name: cleanName(body.name, nameFromEmail(email)) });
        return signIn(user), true;
      }

      case 'POST /api/auth/google': {
        if (!opts.googleClientId) return json(res, 400, { error: 'Google sign-in is not set up on this server.' }), true;
        const body = await readJson(req);
        const claims = await verifyGoogleToken(String(body.credential ?? ''), opts.googleClientId, opts.googleKeys);
        if (!claims) return json(res, 400, { error: 'Google sign-in failed.' }), true;
        const email = claims.email && claims.email_verified ? claims.email.toLowerCase() : null;
        let user = db.userByGoogle(claims.sub);
        if (!user && email) {
          // Same person who signed in by email before: link the accounts.
          user = db.userByEmail(email);
          if (user) db.linkGoogle(user.id, claims.sub);
        }
        user ??= db.createUser({ email, googleSub: claims.sub, name: cleanName(claims.name, email ? nameFromEmail(email) : 'Player') });
        return signIn(user), true;
      }

      case 'GET /api/me': {
        const user = db.userBySession(tokenOf(req));
        if (!user) return json(res, 401, { error: 'Not signed in.' }), true;
        return json(res, 200, { account: db.account(user), history: db.history(user.id), stats: db.stats(user.id), roundStats: db.roundStats(user.id), achievements: db.achievements(user.id), progress: db.achProgress(user.id) }), true;
      }

      case 'POST /api/achievements': {
        const user = db.userBySession(tokenOf(req));
        if (!user) return json(res, 401, { error: 'Not signed in.' }), true;
        const body = await readJson(req);
        db.addAchievements(user.id, Array.isArray(body.items) ? (body.items as { id: string; at: number }[]) : []);
        const progress = body.progress !== undefined ? db.mergeAchProgress(user.id, body.progress) : db.achProgress(user.id);
        return json(res, 200, { achievements: db.achievements(user.id), progress }), true;
      }

      case 'POST /api/me': {
        const user = db.userBySession(tokenOf(req));
        if (!user) return json(res, 401, { error: 'Not signed in.' }), true;
        const body = await readJson(req);
        db.setName(user.id, cleanName(body.name, user.name));
        return json(res, 200, { account: db.account(db.userById(user.id)!) }), true;
      }

      case 'POST /api/logout': {
        const token = tokenOf(req);
        if (token) db.deleteSession(token);
        return json(res, 200, { ok: true }), true;
      }

      case 'GET /api/leaderboard':
        return json(res, 200, { rows: db.leaderboard(), bots: BOT_RATINGS }), true;

      default:
        return json(res, 404, { error: 'Not found.' }), true;
    }
  } catch (e) {
    console.error('API error:', route, e);
    json(res, 500, { error: 'Something went wrong.' });
    return true;
  }
}
