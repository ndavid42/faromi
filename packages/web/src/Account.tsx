import { useEffect, useMemo, useRef, useState } from 'react';
import type { AccountInfo, LeaderRow, MatchSummary, PersonalStats, PlayerStats } from '@faromi/engine';
import { checkRating, loadAch, mergeProgressIn, mergeUnlocked, onProgress, onUnlock, progressOf } from './achievements';
import { localHistory, localTable, personalStats, type LocalMatch } from './localHistory';
import { type Key, type Lang, requirement, tr, translateError } from './i18n';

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
    api<{ account: AccountInfo; achievements?: { id: string; at: number }[]; progress?: unknown }>('me', { token }).then(
      (d) => {
        setAccount(d.account);
        checkRating(d.account.ratedGames > 0 ? d.account.rating : null);
        // Signed in: the profile keeps every achievement and the progress towards them, from this device and others.
        mergeUnlocked(d.achievements ?? []);
        if (d.progress) mergeProgressIn(d.progress);
        const s = loadAch();
        const items = Object.entries(s.unlocked).map(([id, at]) => ({ id, at }));
        void api<{ progress?: unknown }>('achievements', { method: 'POST', token, body: { items, progress: progressOf(s) } }).then(
          (r) => r.progress && mergeProgressIn(r.progress),
          () => undefined,
        );
      },
      (e: Error) => {
        // Only a rejected session signs you out; a network hiccup does not.
        if (e.message === 'Not signed in.') {
          saveToken(null);
          setToken(null);
        }
      },
    );
  }, [serverUp, token]);
  useEffect(() => {
    if (!serverUp || !token) return;
    const offUnlock = onUnlock((ids) => {
      const s = loadAch();
      void api('achievements', { method: 'POST', token, body: { items: ids.map((id) => ({ id, at: s.unlocked[id] ?? Date.now() })) } }).catch(() => undefined);
    });
    const offProgress = onProgress((progress) => {
      void api('achievements', { method: 'POST', token, body: { items: [], progress } }).catch(() => undefined);
    });
    return () => {
      offUnlock();
      offProgress();
    };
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
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [roundStats, setRoundStats] = useState<PersonalStats | null | undefined>(undefined);
  const [name, setName] = useState(acc.account?.name ?? '');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!acc.token) return;
    api<{ account: AccountInfo; history: MatchSummary[]; stats?: PlayerStats; roundStats?: PersonalStats | null }>('me', { token: acc.token }).then(
      (d) => {
        acc.setAccount(d.account);
        setHistory(d.history);
        setStats(d.stats ?? null);
        setRoundStats(d.roundStats ?? null);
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
        {stats && (
          <>
            <div>
              <span className="big">{stats.wins}</span>
              <span className="muted">{t('winsOf', { n: stats.matches })}</span>
            </div>
            <div>
              <span className="big">{stats.podiums}</span>
              <span className="muted">{t('podiumsCol')}</span>
            </div>
            {stats.bestTotal !== null && (
              <div>
                <span className="big">{stats.bestTotal}</span>
                <span className="muted">{t('bestCol')}</span>
              </div>
            )}
          </>
        )}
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
      {roundStats !== undefined && <OnlineStats lang={lang} st={roundStats} />}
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
                    <div className="placings">
                    {m.players.map((p, i) => (
                      <span key={i} className={p.me ? 'me' : ''}>
                        <Place place={p.place} /> {p.bot ? `${p.name} (${t('bot')})` : p.name} <span className="muted">{p.total}</span>
                      </span>
                    ))}
                    </div>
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

const MEDAL = ['gold', 'silver', 'bronze', 'aluminium'] as const;

/** A small medal for places 1 to 4 (ties share it), a plain number after that. */
export function Place(props: { place: number }) {
  return props.place <= 4 ? <span className={`medal sm ${MEDAL[props.place - 1]}`}>{props.place}</span> : <span className="placenum">{props.place}.</span>;
}

export function LeaderboardPage(props: { lang: Lang; me: AccountInfo | null; serverUp: boolean; onDone: () => void }) {
  const t = (key: Key, params?: Record<string, string | number>) => tr(props.lang, key, params);
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [bots, setBots] = useState<Record<string, number> | null>(null);
  const local = useMemo(() => localHistory(), []);
  const localRows = useMemo(() => localTable(local), [local]);
  useEffect(() => {
    if (!props.serverUp) return;
    api<{ rows: LeaderRow[]; bots?: Record<string, number> }>('leaderboard').then(
      (d) => {
        setRows(d.rows);
        setBots(d.bots ?? null);
      },
      () => setRows([]),
    );
  }, [props.serverUp]);
  const date = (ms: number) => new Date(ms).toLocaleDateString(props.lang === 'hu' ? 'hu-HU' : 'en-GB', { month: 'short', day: 'numeric' });
  // Shared places on equal ratings.
  const placeOf = (i: number) => (rows ? rows.findIndex((r) => r.rating === rows[i]!.rating) + 1 : i + 1);
  return (
    <main className="setup narrow leaderpage">
      <h1>{t('leaderboard')}</h1>
      {props.serverUp && (
        <>
          <h2>{t('onlineBoard')}</h2>
          {rows && rows.length === 0 && <p className="muted">{t('noRanked')}</p>}
          {rows && rows.length > 0 && (
            <table className="history leaders">
              <thead>
                <tr>
                  <th>{t('rank')}</th>
                  <th>{t('playerCol')}</th>
                  <th>{t('rating')}</th>
                  <th>{t('winsCol')}</th>
                  <th>{t('matchesCol')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id} className={props.me?.id === r.id ? 'me' : ''}>
                    <td>
                      <Place place={placeOf(i)} />
                    </td>
                    <td>{r.name}</td>
                    <td>
                      <strong>{r.rating}</strong>
                    </td>
                    <td>{r.wins}</td>
                    <td>{r.matches}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {bots && (
            <p className="muted small">
              {t('botRatings', { list: (['easy', 'normal', 'hard'] as const).filter((k) => bots[k]).map((k) => `${t(k)} ${bots[k]}`).join(' · ') })}
            </p>
          )}
        </>
      )}
      <h2>{t('thisDevice')}</h2>
      {local.length === 0 ? (
        <p className="muted">{t('noLocal')}</p>
      ) : (
        <>
          <table className="history leaders">
            <thead>
              <tr>
                <th>{t('playerCol')}</th>
                <th>{t('winsCol')}</th>
                <th>{t('podiumsCol')}</th>
                <th>{t('matchesCol')}</th>
                <th>{t('bestCol')}</th>
              </tr>
            </thead>
            <tbody>
              {localRows.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td>
                    <strong>{r.wins}</strong>
                  </td>
                  <td>{r.podiums}</td>
                  <td>{r.matches}</td>
                  <td>{r.best}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <MyStats lang={props.lang} list={local} names={localRows.map((r) => r.name)} />
          <h3>{t('recentMatches')}</h3>
          <table className="history">
            <tbody>
              {local.slice(0, 15).map((m, i) => (
                <tr key={i}>
                  <td className="muted">{date(m.ended)}</td>
                  <td>
                    <div className="placings">
                    {m.players.map((p, k) => (
                      <span key={k}>
                        <Place place={p.place} /> {p.name}
                        {p.bot ? ` (${t('bot')})` : ''} <span className="muted">{p.total}</span>
                      </span>
                    ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <button onClick={props.onDone}>{t('back')}</button>
    </main>
  );
}

/** Personal statistics per round type, from the rounds recorded on this device (Dave, 2026-12-20). */
function MyStats(props: { lang: Lang; list: LocalMatch[]; names: string[] }) {
  const t = (key: Key, params?: Record<string, string | number>) => tr(props.lang, key, params);
  const withRounds = props.names.filter((n) => personalStats(props.list, n));
  const [name, setName] = useState(withRounds[0] ?? '');
  const st = name ? personalStats(props.list, name) : null;
  return (
    <section className="mystats">
      <h3>{t('myStats')}</h3>
      {!st ? (
        <p className="muted small">{t('myStatsNone')}</p>
      ) : (
        <>
          {withRounds.length > 1 && (
            <div className="statnames">
              {withRounds.map((n) => (
                <button key={n} className={n === name ? 'on' : 'ghost'} onClick={() => setName(n)}>
                  {n}
                </button>
              ))}
            </div>
          )}
          <StatsView lang={props.lang} st={st} />
          <p className="muted small">{t('myStatsNote')}</p>
        </>
      )}
    </section>
  );
}

/** The same statistics for a signed-in player's online rounds, kept on the server. */
function OnlineStats(props: { lang: Lang; st: PersonalStats | null }) {
  const t = (key: Key, params?: Record<string, string | number>) => tr(props.lang, key, params);
  return (
    <section className="mystats">
      <h2>{t('myStatsOnline')}</h2>
      {!props.st ? (
        <p className="muted small">{t('myStatsOnlineNone')}</p>
      ) : (
        <>
          <StatsView lang={props.lang} st={props.st} />
          <p className="muted small">{t('myStatsOnlineNote')}</p>
        </>
      )}
    </section>
  );
}

function StatsView(props: { lang: Lang; st: PersonalStats }) {
  const t = (key: Key, params?: Record<string, string | number>) => tr(props.lang, key, params);
  const st = props.st;
  const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '–');
  const played = st.byRound.filter((x) => x.played > 0);
  return (
    <>
      <div className="statchips">
        <span><strong>{st.rounds}</strong> {t('statRounds')}</span>
        <span><strong>{st.rummy}</strong> {t('statRummy')}</span>
        <span><strong>{st.superRummy}</strong> {t('statSuper')}</span>
        <span><strong>{(st.robs / st.rounds).toFixed(1)}</strong> {t('statRobsPerRound')}</span>
        <span><strong>{st.robPts}</strong> {t('statRobPts')}</span>
      </div>
      <table className="history statstable">
        <thead>
          <tr>
            <th>{t('statRoundCol')}</th>
            <th>{t('statPlayed')}</th>
            <th>{t('statAvg')}</th>
            <th>{t('statWin')}</th>
            <th>{t('statNoMeld')}</th>
          </tr>
        </thead>
        <tbody>
          {st.byRound.map((b) => {
            const best = played.length > 1 && b.played > 0 && b.avg === Math.max(...played.map((x) => x.avg));
            const worst = played.length > 1 && b.played > 0 && b.avg === Math.min(...played.map((x) => x.avg));
            return (
              <tr key={b.r} className={best ? 'best' : worst ? 'worst' : ''}>
                <td>
                  <span title={requirement(props.lang, b.r)}>
                    {b.r}. <span className="muted small">{['', '3', '3 + 3', '4', '4 + 4', '5', '5 + 5'][b.r]}</span>
                  </span>
                </td>
                <td>{b.played || '–'}</td>
                <td>
                  <strong>{b.played ? b.avg : '–'}</strong>
                </td>
                <td>{pct(b.wins, b.played)}</td>
                <td>{pct(b.noMeld, b.played)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
