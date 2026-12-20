import { useState } from 'react';
import { type GameState, type Settings, DEFAULT_SETTINGS } from '@faromi/engine';
import { PERSONALITIES } from '@faromi/ai';
import { type Key, type Lang, requirement, tr } from './i18n';
import { SettingsEditor } from './SettingsForm';
import { personality } from './LocalGame';
import { OnlineCreate, type OnlineStart, loadOnline } from './Online';
import { type AccountState } from './Account';

/**
 * The start page (design A, Dave 2026-12-18): a title over a few tiles, a bar to continue a
 * match, and two cards: this computer (full match or quick game, each set up in a modal) and
 * online (join by code, or create a table in a modal).
 */

const SETUP_STORE = 'faromi-setup-v1';
const NAME_STORE = 'faromi-name-v1';

interface Setup {
  count: number;
  names: string[];
  bots: (string | null)[];
  settings: Settings;
  quickRound: NonNullable<Settings['onlyRound']>;
}

const DEFAULT_SETUP: Setup = { count: 4, names: ['', '', '', ''], bots: [null, 'bence', 'olga', 'gizi'], settings: DEFAULT_SETTINGS, quickRound: 1 };

function loadSetup(): Setup {
  try {
    const s = JSON.parse(localStorage.getItem(SETUP_STORE) ?? 'null') as Partial<Setup> | null;
    if (!s) return DEFAULT_SETUP;
    return {
      count: [2, 3, 4].includes(s.count ?? 0) ? s.count! : 4,
      names: Array.isArray(s.names) && s.names.length === 4 ? s.names : DEFAULT_SETUP.names,
      bots: Array.isArray(s.bots) && s.bots.length === 4 ? s.bots.map((b) => (b && personality(b) ? b : null)) : DEFAULT_SETUP.bots,
      settings: { ...DEFAULT_SETTINGS, ...s.settings, onlyRound: undefined },
      quickRound: s.quickRound && s.quickRound >= 1 && s.quickRound <= 6 ? s.quickRound : 1,
    };
  } catch {
    return DEFAULT_SETUP;
  }
}

const COLORS = ['#c62828', '#1565c0', '#d49a00', '#2e7d32'];

/** A small painted tile, as on the wooden set. */
function MiniTile(props: { color: string; n: number; size?: 'big' }) {
  return (
    <span className={`mini ${props.size ?? ''}`} style={{ '--c': props.color } as React.CSSProperties}>
      <span>{props.n}</span>
    </span>
  );
}

/** The tiles that show a round's first-meld requirement. */
function RequirementTiles(props: { round: number }) {
  const run = [3, 3, 4, 4, 5, 5][props.round - 1]!;
  const set = [0, 3, 0, 4, 0, 5][props.round - 1]!;
  const start = [3, 3, 3, 2, 7, 1][props.round - 1]!;
  const runColor = COLORS[(props.round - 1) % 4]!;
  const setValue = [0, 9, 0, 5, 0, 11][props.round - 1]!;
  return (
    // The run on one row and the set below it, so neither meld breaks in half (Dave, 2026-12-19).
    <span className="reqtiles">
      <span className="reqrow">
        {Array.from({ length: run }, (_, i) => (
          <MiniTile key={i} color={runColor} n={start + i} />
        ))}
      </span>
      {set > 0 && (
        <span className="reqrow">
          {Array.from({ length: set }, (_, i) => (
            <MiniTile key={`s${i}`} color={COLORS[i % 4]!} n={setValue} />
          ))}
        </span>
      )}
    </span>
  );
}

export function Home(props: {
  lang: Lang;
  saved: { names: string[]; game: GameState } | null;
  serverUp: boolean | null;
  acc: AccountState;
  invite: string;
  onSignIn: () => void;
  onContinue: () => void;
  onOnline: (s: OnlineStart) => void;
  onStart: (names: string[], bots: (string | null)[], settings: Settings) => void;
}) {
  const { lang } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const [setup, setSetupState] = useState<Setup>(loadSetup);
  const setSetup = (s: Setup) => {
    setSetupState(s);
    try {
      localStorage.setItem(SETUP_STORE, JSON.stringify(s));
    } catch {
      /* storage not available */
    }
  };
  const [modal, setModal] = useState<null | { kind: 'full' } | { kind: 'quick' } | { kind: 'players'; then: 'full' | 'quick' } | { kind: 'online'; ranked: boolean }>(
    () => (props.invite ? null : null),
  );
  const [code, setCode] = useState(props.invite);
  const [name, setName] = useState(() => localStorage.getItem(NAME_STORE) ?? '');
  const account = props.acc.account;
  const ticket = props.serverUp ? loadOnline() : null;

  const bots = setup.bots.slice(0, setup.count);
  const names = setup.names
    .slice(0, setup.count)
    .map((n, i) => (bots[i] ? personality(bots[i])!.name : n.trim() || (i === 0 && account ? account.name : t('playerN', { n: i + 1 }))));
  const hasHuman = bots.some((b) => b === null);
  const myName = account?.name ?? (name.trim() || t('playerN', { n: 1 }));
  const rememberName = () => {
    try {
      localStorage.setItem(NAME_STORE, name.trim());
    } catch {
      /* ignore */
    }
  };

  const start = (quick: boolean) => {
    if (!hasHuman) return;
    props.onStart(names, bots, { ...setup.settings, onlyRound: quick ? setup.quickRound : undefined });
  };

  // The match that can be continued: its round and who leads.
  const cont = props.saved && props.saved.game.phase !== 'matchOver' ? props.saved : null;
  const leader = cont ? cont.game.totals.indexOf(Math.max(...cont.game.totals)) : -1;

  return (
    <main className="home">
      <div className="hero">
        <div className="herotiles" aria-hidden="true">
          <MiniTile color={COLORS[0]!} n={10} size="big" />
          <MiniTile color={COLORS[0]!} n={11} size="big" />
          <MiniTile color={COLORS[0]!} n={12} size="big" />
          <span className="reqgap" />
          <MiniTile color={COLORS[1]!} n={7} size="big" />
          <MiniTile color={COLORS[2]!} n={7} size="big" />
          <MiniTile color={COLORS[3]!} n={7} size="big" />
        </div>
        <h1>{t('homeTitle')}</h1>
      </div>

      {cont && (
        <div className="continuebar">
          <div>
            <strong>{t('unfinishedMatch')}</strong>
            <div className="small">
              {t('round', { n: cont.game.round })} · {cont.names.join(', ')} ·{' '}
              {t('leads', { name: cont.names[leader]!, n: cont.game.totals[leader]! })}
            </div>
          </div>
          <button className="primary" onClick={props.onContinue}>
            {t('continueMatch')}
          </button>
        </div>
      )}
      {ticket && (
        <div className="continuebar">
          <div>
            <strong>{t('onlineTable')}</strong>
            <div className="small">{t('tableCodeIs', { code: ticket.code })}</div>
          </div>
          <button className="primary" onClick={() => props.onOnline({ first: { t: 'resume', code: ticket.code, token: ticket.token } })}>
            {t('backToTable', { code: ticket.code })}
          </button>
        </div>
      )}

      <div className="homecards">
        <section className="homecard">
          <h2>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="3" y="4" width="18" height="12" rx="2" />
              <path d="M8 20h8M12 16v4" />
            </svg>
            {t('modeLocal')}
          </h2>
          <p className="muted">{t('localHint')}</p>
          <div className="chips">
            {names.map((n, i) => (
              <span key={i} className={`chip ${bots[i] ? '' : 'me'}`}>
                {n}
                {bots[i] ? ` · ${t(personality(bots[i])!.level)}` : ''}
              </span>
            ))}
          </div>
          {!hasHuman && <p className="error">{t('needHuman')}</p>}
          <div className="cardbtns">
            <button className="primary" onClick={() => setModal({ kind: 'full' })}>
              {t('fullMatchBtn')}
            </button>
            <button className="outline" onClick={() => setModal({ kind: 'quick' })}>
              {t('quickGameBtn')}
            </button>
          </div>
        </section>

        <section className="homecard">
          <h2>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />
            </svg>
            {t('modeOnline')}
          </h2>
          {props.serverUp === false ? (
            <p className="muted">{t('onlineUnavailable')}</p>
          ) : props.serverUp === null ? (
            <p className="muted">{t('connecting')}</p>
          ) : (
            <>
              <p className="muted">{t('onlineHint')}</p>
              {account ? (
                <p className="muted small">{t('signedInAs', { name: account.name })}</p>
              ) : (
                <label className="field">
                  {t('yourName')}
                  <input value={name} maxLength={24} placeholder={t('yourName')} onChange={(e) => setName(e.target.value)} />
                </label>
              )}
              <label className="field">
                {t('tableCode')}
                <span className="joinrow">
                  <input
                    className="codeinput"
                    value={code}
                    maxLength={4}
                    placeholder="KLMN"
                    onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                  />
                  <button
                    className="primary"
                    disabled={code.length !== 4}
                    onClick={() => {
                      rememberName();
                      props.onOnline({ first: { t: 'join', code, name: myName } });
                    }}
                  >
                    {t('join')}
                  </button>
                </span>
              </label>
              <div className="cardbtns">
                <button className="outline" onClick={() => setModal({ kind: 'online', ranked: false })}>
                  {t('newTable')}
                </button>
                <button className="outline" onClick={() => (account ? setModal({ kind: 'online', ranked: true }) : props.onSignIn())} title={account ? undefined : t('rankedNeedsSignIn')}>
                  {t('rankedTableBtn')}
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      {modal && (
        <div className="modal" onClick={(e) => e.target === e.currentTarget && setModal(null)}>
          <div className={`panel homemodal ${modal.kind === 'quick' ? 'wide' : ''}`} role="dialog" aria-modal="true">
            <div className="modalhead">
              <div>
                <h1>
                  {modal.kind === 'full' ? t('fullMatchBtn') : modal.kind === 'quick' ? t('quickGameBtn') : modal.kind === 'players' ? t('players') : modal.ranked ? t('rankedTableBtn') : t('newTable')}
                </h1>
                <span className="muted">
                  {modal.kind === 'full' ? t('fullMatchHint') : modal.kind === 'quick' ? t('quickGameHint') : modal.kind === 'online' ? t('createHint') : ''}
                </span>
              </div>
              <button className="closex2" aria-label={t('close')} onClick={() => setModal(null)}>
                ×
              </button>
            </div>

            {modal.kind === 'online' ? (
              <OnlineCreate
                lang={lang}
                acc={props.acc}
                myName={myName}
                ranked={modal.ranked}
                onCancel={() => setModal(null)}
                onGo={(s) => {
                  rememberName();
                  props.onOnline(s);
                }}
              />
            ) : (
              <>
                {modal.kind === 'quick' ? (
                  <>
                    <div className="reqcards">
                      {([1, 2, 3, 4, 5, 6] as const).map((r) => (
                        <button key={r} className={`reqcard ${setup.quickRound === r ? 'on' : ''}`} aria-pressed={setup.quickRound === r} onClick={() => setSetup({ ...setup, quickRound: r })}>
                          <span className="reqround">{t('round', { n: r })}</span>
                          <RequirementTiles round={r} />
                          <strong>{requirement(lang, r).replace(/^[^:]+:\s*/, '')}</strong>
                        </button>
                      ))}
                    </div>
                    <div className="playersummary">
                      <span className="muted">{t('players')}</span>
                      <span className="chips">
                        {names.map((n, i) => (
                          <span key={i} className={`chip ${bots[i] ? '' : 'me'}`}>
                            {n}
                            {bots[i] ? ` · ${t(personality(bots[i])!.level)}` : ''}
                          </span>
                        ))}
                      </span>
                      <button className="linkish" onClick={() => setModal({ kind: 'players', then: 'quick' })}>
                        {t('change')}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <PlayersEditor lang={lang} setup={setup} setSetup={setSetup} account={account?.name ?? null} />
                    {modal.kind === 'full' && (
                      <section className="modalsection">
                        <h2>{t('rulesSettings')}</h2>
                        <SettingsEditor lang={lang} settings={setup.settings} onChange={(settings) => setSetup({ ...setup, settings })} noLength />
                      </section>
                    )}
                  </>
                )}
                <div className="modalfoot">
                  {modal.kind === 'players' ? (
                    <button className="primary big" disabled={!hasHuman} onClick={() => setModal({ kind: modal.then })}>
                      {t('done')}
                    </button>
                  ) : (
                    <>
                      <button className="outline big" onClick={() => setModal(null)}>
                        {t('cancel')}
                      </button>
                      <button className="primary big" disabled={!hasHuman} onClick={() => start(modal.kind === 'quick')}>
                        {t('start')}
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

/** The seats of a game on this computer: each one a person (with a name) or a bot. */
function PlayersEditor(props: { lang: Lang; setup: Setup; setSetup: (s: Setup) => void; account: string | null }) {
  const { lang, setup } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const setBot = (i: number, v: string | null) => props.setSetup({ ...setup, bots: setup.bots.map((b, j) => (j === i ? v : b)) });
  const botSeats = setup.bots.slice(0, setup.count).filter(Boolean).length;
  // Every bot seat gets a random bot, each a different one, so the levels come out mixed (Dave, 2026-12-20).
  const randomBots = () => {
    const pool = PERSONALITIES.map((p) => p.id);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    props.setSetup({ ...setup, bots: setup.bots.map((b, i) => (b && i < setup.count ? pool.pop()! : b)) });
  };
  return (
    <section className="modalsection">
      <div className="rowline">
        <h2>{t('players')}</h2>
        <button className="ghost randombots" disabled={botSeats === 0} title={t('randomBotsHint')} onClick={randomBots}>
          🎲 {t('randomBots')}
        </button>
        <div className="seg">
          {[2, 3, 4].map((n) => (
            <button key={n} className={n === setup.count ? 'on' : ''} onClick={() => props.setSetup({ ...setup, count: n })}>
              {n}
            </button>
          ))}
        </div>
      </div>
      {Array.from({ length: setup.count }, (_, i) => {
        const bot = setup.bots[i] ? personality(setup.bots[i]!) : null;
        return (
          <div key={i} className="seatcard">
            <span className="seatno">{i + 1}.</span>
            <span className="avatar" style={{ background: bot ? COLORS[i % 4] : 'var(--accent)' }}>
              {bot ? (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" aria-hidden="true">
                  <rect x="5" y="8" width="14" height="11" rx="2" />
                  <path d="M12 4v4M9 13h.01M15 13h.01" />
                </svg>
              ) : (setup.names[i]?.trim() || (i === 0 && props.account)) ? (
                (setup.names[i]?.trim() || props.account || '').slice(0, 1).toUpperCase()
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#2a2116" strokeWidth="2" aria-hidden="true">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
                </svg>
              )}
            </span>
            {bot ? (
              <div className="seatinfo">
                <strong>
                  {bot.name} <span className="muted small">· {t(bot.level)}</span>
                </strong>
                <span className="small">{t(`persona_${bot.id}` as Key)}</span>
              </div>
            ) : (
              <input
                className="seatname"
                aria-label={t('playerN', { n: i + 1 })}
                value={setup.names[i] ?? ''}
                placeholder={i === 0 && props.account ? props.account : t('playerN', { n: i + 1 })}
                onChange={(e) => props.setSetup({ ...setup, names: setup.names.map((x, j) => (j === i ? e.target.value : x)) })}
              />
            )}
            <select aria-label={t('seatKind')} value={setup.bots[i] ?? 'human'} onChange={(e) => setBot(i, e.target.value === 'human' ? null : e.target.value)}>
              <option value="human">{t('human')}</option>
              {PERSONALITIES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({t(p.level)})
                </option>
              ))}
            </select>
          </div>
        );
      })}
    </section>
  );
}
