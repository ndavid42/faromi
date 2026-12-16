import { useEffect, useRef, useState } from 'react';
import type { AccountInfo, LeaderRow, MatchSummary } from '@faromi/engine';
import { type Key, type Lang, tr, translateError } from './i18n';

const TOKEN_STORE = 'faromi-session-v1';

export function loadToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORE);
  } catch {
    return null;
  }
}

function saveToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORE, token);
    else localStorage.removeItem(TOKEN_STORE);
  } catch {
    /* storage not available */
  }
}

export interface ServerConfig {
  googleClientId: string | null;
  emailLogin: boolean;
}

async function api<T>(path: string, opts: { method?: string; body?: unknown; token?: string | null } = {}): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method: opts.method ?? (opts.body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? 'Something went wrong.');
  return data;
}

/** The signed-in account (if any) and the server's sign-in options. */
export function useAccount(serverUp: boolean | null) {
  const [token, setToken] = useState<string | null>(() => loadToken());
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [config, setConfig] = useState<ServerConfig | null>(null);
  useEffect(() => {
    if (!serverUp) return;
    void api<ServerConfig>('config').then(setConfig, () => setConfig({ googleClientId: null, emailLogin: false }));
  }, [serverUp]);
  useEffect(() => {
    if (!serverUp || !token) {
      setAccount(null);
      return;
    }
    api<{ account: AccountInfo }>('me', { token }).then(
      (d) => setAccount(d.account),
      (e: Error) => {
        // Only a rejected session signs you out; a network hiccup does not.
        if (e.message === 'Not signed in.') {
          saveToken(null);
          setToken(null);
        }
      },
    );
  }, [serverUp, token]);
  return {
    token,
    account,
    config,
    signedIn(t: string, a: AccountInfo) {
      saveToken(t);
      setToken(t);
      setAccount(a);
    },
    async signOut() {
      if (token) await api('logout', { method: 'POST', token }).catch(() => undefined);
      saveToken(null);
      setToken(null);
      setAccount(null);
    },
    setAccount,
  };
}
export type AccountState = ReturnType<typeof useAccount>;

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(o: { client_id: string; callback: (r: { credential: string }) => void }): void;
          renderButton(el: HTMLElement, o: Record<string, unknown>): void;
        };
      };
    };
  }
}

function GoogleButton(props: { clientId: string; lang: Lang; onCredential: (c: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const draw = () => {
      if (!window.google || !ref.current) return;
      window.google.accounts.id.initialize({ client_id: props.clientId, callback: (r) => props.onCredential(r.credential) });
      window.google.accounts.id.renderButton(ref.current, { theme: 'filled_black', size: 'large', text: 'signin_with', locale: props.lang });
    };
    if (window.google) return draw();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = draw;
    document.head.appendChild(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.clientId, props.lang]);
  return <div ref={ref} />;
}

export function SignInPage(props: { lang: Lang; acc: AccountState; onDone: () => void }) {
  const { lang, acc } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cfg = acc.config;

  async function run(f: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const finish = (d: { token: string; account: AccountInfo }) => {
    acc.signedIn(d.token, d.account);
    props.onDone();
  };

  return (
    <main className="setup narrow">
      <h1>{t('signIn')}</h1>
      <p className="muted">{t('signInWhy')}</p>
      {cfg && !cfg.emailLogin && !cfg.googleClientId && <p className="error">{t('noSignIn')}</p>}
      {cfg?.googleClientId && (
        <div className="google">
          <GoogleButton
            clientId={cfg.googleClientId}
            lang={lang}
            onCredential={(credential) => void run(async () => finish(await api('auth/google', { body: { credential } })))}
          />
        </div>
      )}
      {cfg?.googleClientId && cfg.emailLogin && <p className="muted or">{t('orGoogle')}</p>}
      {cfg?.emailLogin &&
        (!sent ? (
          <form
            className="panel signin"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await api('auth/email', { body: { email } });
                setSent(true);
              });
            }}
          >
            <label>
              {t('email')}
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            </label>
            <button className="primary" disabled={busy}>
              {t('sendCode')}
            </button>
          </form>
        ) : (
          <form
            className="panel signin"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => finish(await api('auth/verify', { body: { email, code, name } })));
            }}
          >
            <p>{t('codeSent', { email })}</p>
            <label>
              {t('code')}
              <input className="codeinput digits" inputMode="numeric" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoComplete="one-time-code" />
            </label>
            <label>
              {t('newName')}
              <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
            </label>
            <div className="actions">
              <button className="primary" disabled={busy || code.length !== 6}>
                {t('verify')}
              </button>
              <button type="button" className="ghost" onClick={() => setSent(false)}>
                {t('back')}
              </button>
            </div>
          </form>
        ))}
      {error && <p className="error">{translateError(lang, error)}</p>}
      <p>
        <button className="ghost" onClick={props.onDone}>
          {t('back')}
        </button>
      </p>
    </main>
  );
}

export function ProfilePage(props: { lang: Lang; acc: AccountState; onDone: () => void }) {
  const { lang, acc } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const [history, setHistory] = useState<MatchSummary[] | null>(null);
  const [name, setName] = useState(acc.account?.name ?? '');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!acc.token) return;
    api<{ account: AccountInfo; history: MatchSummary[] }>('me', { token: acc.token }).then(
      (d) => {
        acc.setAccount(d.account);
        setHistory(d.history);
      },
      (e: Error) => setError(e.message),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acc.token]);
  const a = acc.account;
  if (!a) return null;
  const date = (ms: number) => new Date(ms).toLocaleDateString(lang === 'hu' ? 'hu-HU' : 'en-GB', { year: 'numeric', month: 'short', day: 'numeric' });

  return (
    <main className="setup profile">
      <h1>{a.name}</h1>
      <p className="muted">{a.email}</p>
      <div className="stats">
        <div>
          <span className="big">{a.rating}</span>
          <span className="muted">{t('rating')}</span>
        </div>
        <div>
          <span className="big">{a.ratedGames}</span>
          <span className="muted">{t('ratedGames')}</span>
        </div>
      </div>
      <form
        className="renamerow"
        onSubmit={(e) => {
          e.preventDefault();
          api<{ account: AccountInfo }>('me', { body: { name }, token: acc.token }).then((d) => acc.setAccount(d.account), (er: Error) => setError(er.message));
        }}
      >
        <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
        <button disabled={!name.trim() || name.trim() === a.name}>{t('save')}</button>
      </form>
      <h2>{t('history')}</h2>
      {history && history.length === 0 && <p className="muted">{t('noHistory')}</p>}
      {history && history.length > 0 && (
        <table className="history">
          <tbody>
            {history.map((m) => {
              const me = m.players.find((p) => p.me);
              const diff = me && me.ratingBefore !== null && me.ratingAfter !== null ? me.ratingAfter - me.ratingBefore : null;
              return (
                <tr key={m.id}>
                  <td className="muted">{date(m.ended)}</td>
                  <td>
                    <span className="tag">{m.ranked ? t('ranked') : t('casual')}</span>
                  </td>
                  <td>
                    {m.players.map((p, i) => (
                      <span key={i} className={p.me ? 'me' : ''}>
                        {i > 0 && ' · '}
                        {p.place}. {p.bot ? `${p.name} (${t('bot')})` : p.name} {p.total}
                      </span>
                    ))}
                  </td>
                  <td className={diff === null ? '' : diff >= 0 ? 'plus' : 'minus'}>{diff === null ? '' : `${diff >= 0 ? '+' : ''}${diff}`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {error && <p className="error">{translateError(lang, error)}</p>}
      <div className="actions">
        <button onClick={props.onDone}>{t('back')}</button>
        <button
          className="ghost"
          onClick={() => {
            void acc.signOut();
            props.onDone();
          }}
        >
          {t('signOut')}
        </button>
      </div>
    </main>
  );
}

export function LeaderboardPage(props: { lang: Lang; me: AccountInfo | null; onDone: () => void }) {
  const t = (key: Key, params?: Record<string, string | number>) => tr(props.lang, key, params);
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  useEffect(() => {
    api<{ rows: LeaderRow[] }>('leaderboard').then((d) => setRows(d.rows), () => setRows([]));
  }, []);
  return (
    <main className="setup narrow">
      <h1>{t('leaderboard')}</h1>
      {rows && (
        <table className="history leaders">
          <thead>
            <tr>
              <th>{t('rank')}</th>
              <th>{t('playerCol')}</th>
              <th>{t('rating')}</th>
              <th>{t('ratedGames')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={props.me?.name === r.name ? 'me' : ''}>
                <td>{i + 1}.</td>
                <td>{r.name}</td>
                <td>
                  <strong>{r.rating}</strong>
                </td>
                <td>{r.ratedGames}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <button onClick={props.onDone}>{t('back')}</button>
    </main>
  );
}
