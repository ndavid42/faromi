import { useEffect, useRef, useState } from 'react';
import { type Action, type ClientMsg, type LobbyInfo, type LogEntry, type PlayerView, type ServerMsg, type Settings, DEFAULT_SETTINGS } from '@faromi/engine';
import { PERSONALITIES } from '@faromi/ai';
import { type Key, type Lang, tr, translateError } from './i18n';
import { SettingsEditor } from './SettingsForm';
import type { AccountState } from './Account';
import { Table } from './Table';

const STORE = 'faromi-online-v1';
const NAME_STORE = 'faromi-name-v1';

interface Ticket {
  code: string;
  token: string;
}

export function loadOnline(): Ticket | null {
  try {
    const raw = localStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as Ticket) : null;
  } catch {
    return null;
  }
}

function saveOnline(t: Ticket | null): void {
  try {
    if (t) localStorage.setItem(STORE, JSON.stringify(t));
    else localStorage.removeItem(STORE);
  } catch {
    /* storage not available */
  }
}

const wsUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;

/** Whether this page was served by the Farömi server (true), not (false), or we don't know yet (null). */
export function useServerAvailable(): boolean | null {
  const [up, setUp] = useState<boolean | null>(() => (location.protocol.startsWith('http') ? null : false));
  useEffect(() => {
    if (up === false) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl());
    } catch {
      setUp(false);
      return;
    }
    const timer = setTimeout(() => setUp(false), 4000);
    ws.onopen = () => {
      clearTimeout(timer);
      setUp(true);
      ws.close();
    };
    ws.onerror = () => {
      clearTimeout(timer);
      setUp(false);
    };
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return up;
}

/** How the session begins: create a table, join one, or come back to one. */
export type OnlineStart = { first: ClientMsg };

export function OnlineSetup(props: {
  lang: Lang;
  serverUp: boolean | null;
  acc: AccountState;
  onSignIn: () => void;
  invite: string;
  onGo: (s: OnlineStart) => void;
}) {
  const { lang } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const [name, setName] = useState(() => localStorage.getItem(NAME_STORE) ?? '');
  const [count, setCount] = useState(4);
  const [seats, setSeats] = useState<(string | null)[]>([null, null, 'bence', 'olga']);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [code, setCode] = useState(props.invite);
  const [ranked, setRanked] = useState(false);
  const account = props.acc.account;
  const ticket = loadOnline();

  if (props.serverUp === false) return <p className="muted">{t('onlineUnavailable')}</p>;
  if (props.serverUp === null) return <p className="muted">{t('connecting')}</p>;

  const remember = () => {
    try {
      localStorage.setItem(NAME_STORE, name.trim());
    } catch {
      /* ignore */
    }
  };
  const myName = account?.name ?? (name.trim() || t('playerN', { n: 1 }));

  return (
    <>
      {ticket && (
        <p>
          <button className="primary" onClick={() => props.onGo({ first: { t: 'resume', code: ticket.code, token: ticket.token } })}>
            {t('backToTable', { code: ticket.code })}
          </button>
        </p>
      )}
      {account ? (
        <p className="muted">{t('signedInAs', { name: account.name })}</p>
      ) : (
        <section>
          <h2>{t('yourName')}</h2>
          <input className="nameinput" value={name} maxLength={24} placeholder={t('yourName')} onChange={(e) => setName(e.target.value)} />
        </section>
      )}
      <section className="online-cols">
        <div className="panel">
          <h2>{t('joinTable')}</h2>
          <div className="seatrow">
            <input
              className="codeinput"
              value={code}
              maxLength={4}
              placeholder={t('tableCode')}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            />
            <button
              className="primary"
              disabled={code.length !== 4}
              onClick={() => {
                remember();
                props.onGo({ first: { t: 'join', code, name: myName } });
              }}
            >
              {t('join')}
            </button>
          </div>
        </div>
        <div className="panel">
          <h2>{t('createTable')}</h2>
          <p className="muted small">{t('createHint')}</p>
          <div className="seg seats">
            {[2, 3, 4].map((n) => (
              <button key={n} className={n === count ? 'on' : ''} onClick={() => setCount(n)}>
                {n}
              </button>
            ))}
          </div>
          {Array.from({ length: count }, (_, i) => (
            <div key={i} className="seatrow">
              <span className="seatno">{i + 1}.</span>
              {i === 0 ? (
                <span>
                  {myName} ({t('you')})
                </span>
              ) : (
                <select
                  value={seats[i] ?? 'friend'}
                  onChange={(e) => setSeats(seats.map((b, j) => (j === i ? (e.target.value === 'friend' ? null : e.target.value) : b)))}
                >
                  <option value="friend">{t('friend')}</option>
                  {PERSONALITIES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({t(p.level)}): {t(`persona_${p.id}` as Key)}
                    </option>
                  ))}
                </select>
              )}
            </div>
          ))}
          <label className="check ranked">
            <input type="checkbox" checked={ranked} disabled={!account} onChange={(e) => setRanked(e.target.checked)} /> <strong>{t('rankedTable')}</strong>
          </label>
          <p className="muted small">
            {account ? (
              t('rankedHint', { s: 120 })
            ) : (
              <button className="linkish" onClick={props.onSignIn}>
                {t('rankedNeedsSignIn')}
              </button>
            )}
          </p>
          <SettingsEditor lang={lang} settings={settings} onChange={setSettings} ranked={ranked && !!account} />
          <button
            className="primary big"
            onClick={() => {
              remember();
              props.onGo({ first: { t: 'create', name: myName, seats: seats.slice(0, count).map((s, i) => (i === 0 ? null : s)), settings, ranked: ranked && !!account } });
            }}
          >
            {t('createTable')}
          </button>
        </div>
      </section>
    </>
  );
}

/** One connection to the server, kept alive across drops by resuming with the seat's token. */
export function OnlineSession(props: { lang: Lang; start: OnlineStart; token: string | null; onExit: () => void }) {
  const { lang } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const [lobby, setLobby] = useState<LobbyInfo | null>(null);
  const [view, setView] = useState<PlayerView | null>(null);
  const [waitingNext, setWaitingNext] = useState<number[]>([]);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<'connecting' | 'open' | 'lost'>('connecting');
  /** The server now serves a newer page than this one. */
  const [outdated, setOutdated] = useState(false);
  const [copied, setCopied] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const ticketRef = useRef<Ticket | null>(null);
  const seatRef = useRef(-1);
  const pending = useRef(new Map<number, (err: string | null) => void>());
  const nextId = useRef(1);
  const closed = useRef(false);

  useEffect(() => {
    closed.current = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const connect = (first: ClientMsg) => {
      const ws = new WebSocket(wsUrl());
      wsRef.current = ws;
      setStatus('connecting');
      ws.onopen = () => {
        setStatus('open');
        if (props.token) ws.send(JSON.stringify({ t: 'auth', token: props.token } satisfies ClientMsg));
        ws.send(JSON.stringify(first));
      };
      ws.onmessage = (ev) => {
        const m = JSON.parse(String(ev.data)) as ServerMsg;
        switch (m.t) {
          case 'welcome':
            ticketRef.current = { code: m.code, token: m.token };
            if (m.build && __APP_COMMIT__ && m.build !== __APP_COMMIT__) setOutdated(true);
            seatRef.current = m.seat;
            saveOnline(ticketRef.current);
            setError(null);
            break;
          case 'lobby':
            setLobby(m.lobby);
            break;
          case 'view':
            setView(m.view);
            setWaitingNext(m.waitingNext);
            setDeadline(m.msLeft === null ? null : Date.now() + m.msLeft);
            break;
          case 'log':
            setLog((cur) => [m.entry, ...cur].slice(0, 8));
            break;
          case 'result': {
            const f = pending.current.get(m.id);
            pending.current.delete(m.id);
            f?.(m.error);
            break;
          }
          case 'error':
            setError(m.message);
            if (m.fatal) {
              closed.current = true;
              if (m.message === 'This table is gone.') saveOnline(null);
              ws.close();
            } else if (!ticketRef.current) {
              // Joining failed: nothing to keep open.
              closed.current = true;
              ws.close();
            }
            break;
        }
      };
      ws.onclose = () => {
        for (const f of pending.current.values()) f('Connection lost.');
        pending.current.clear();
        if (closed.current) return;
        setStatus('lost');
        const ticket = ticketRef.current;
        if (ticket) retry = setTimeout(() => connect({ t: 'resume', code: ticket.code, token: ticket.token }), 2000);
      };
    };
    connect(props.start.first);
    return () => {
      closed.current = true;
      if (retry) clearTimeout(retry);
      wsRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = (m: ClientMsg): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(m));
    return true;
  };

  function onAction(action: Action): Promise<string | null> {
    const id = nextId.current++;
    return new Promise((resolve) => {
      pending.current.set(id, resolve);
      if (!send({ t: 'act', id, action })) {
        pending.current.delete(id);
        resolve('Connection lost.');
      }
    });
  }

  const exit = () => {
    send({ t: 'leave' });
    saveOnline(null);
    props.onExit();
  };

  if (!lobby) {
    return (
      <main className="setup">
        {error ? <p className="error">{translateError(lang, error)}</p> : <p className="muted">{t('connecting')}</p>}
        <button onClick={props.onExit}>{t('cancel')}</button>
      </main>
    );
  }

  const seat = seatRef.current;
  const names = lobby.seats.map((s, i) => (s.kind === 'bot' ? s.name : s.name || t('playerN', { n: i + 1 })));
  const banner = (
    <>
      {status === 'lost' && <p className="error">{t('reconnecting')}</p>}
      {outdated && (
        <p className="newversion">
          {t('newVersion')}{' '}
          <button className="primary" onClick={() => location.reload()}>
            {t('reload')}
          </button>
        </p>
      )}
    </>
  );

  if (!lobby.started || !view) {
    const link = `${location.origin}${location.pathname}?t=${lobby.code}`;
    const isHost = seat === lobby.host;
    const full = lobby.seats.every((s) => s.kind !== 'open');
    return (
      <main className="setup lobby">
        {banner}
        <h1>
          {t('lobbyTitle', { code: lobby.code })} <span className="tag">{lobby.ranked ? t('ranked') : t('casual')}</span>
        </h1>
        {lobby.ranked && <p className="muted">{t('rankedHint', { s: lobby.turnSeconds ?? 120 })}</p>}
        <p>{t('inviteHint')}</p>
        <div className="invite">
          <code className="bigcode">{lobby.code}</code>
          <input readOnly value={link} onFocus={(e) => e.target.select()} />
          <button
            onClick={() => {
              void navigator.clipboard?.writeText(link).then(() => setCopied(true));
            }}
          >
            {copied ? t('copied') : t('copy')}
          </button>
        </div>
        {lobby.seats.map((s, i) => (
          <div key={i} className="seatrow">
            <span className="seatno">{i + 1}.</span>
            <span className={`conn ${s.connected ? 'on' : 'off'}`} />
            {s.kind === 'human' && (
              <span>
                <strong>{s.name}</strong>
                {s.rating !== undefined && <span className="muted"> {s.rating}</span>}
                {i === lobby.host && <span className="tag">{t('host')}</span>} {i === seat && <span className="muted">({t('you')})</span>}
              </span>
            )}
            {s.kind !== 'human' &&
              (isHost ? (
                <select value={s.bot ?? 'friend'} onChange={(e) => send({ t: 'setSeat', index: i, bot: e.target.value === 'friend' ? null : e.target.value })}>
                  <option value="friend">{t('friend')}</option>
                  {PERSONALITIES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({t(p.level)}): {t(`persona_${p.id}` as Key)}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="muted">{s.kind === 'bot' ? names[i] : t('openSeat')}</span>
              ))}
          </div>
        ))}
        {error && <p className="error">{translateError(lang, error)}</p>}
        <div className="actions">
          {isHost ? (
            <button className="primary big" disabled={!full} onClick={() => send({ t: 'start' })}>
              {t('startMatch')}
            </button>
          ) : (
            <span className="muted">{t('waitHost')}</span>
          )}
          <button className="ghost" onClick={exit}>
            {t('leaveTable')}
          </button>
        </div>
      </main>
    );
  }

  return (
    <>
      {banner}
      <Table
        key={view.round}
        lang={lang}
        names={names}
        view={view}
        onAction={onAction}
        log={log}
        isBot={(s) => lobby.seats[s]?.kind === 'bot'}
        connected={lobby.seats.map((s) => s.connected)}
        onNextRound={() => send({ t: 'next' })}
        waitingFor={waitingNext.includes(seat) || waitingNext.length === 0 ? undefined : waitingNext.map((s) => names[s]!)}
        deadline={deadline}
        ratings={lobby.ratings ?? null}
        ranked={lobby.ranked}
      />
      {view.phase === 'matchOver' && (
        <p>
          <button onClick={exit}>{t('leaveTable')}</button>
        </p>
      )}
    </>
  );
}
