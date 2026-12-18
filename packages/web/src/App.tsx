import { useNewVersion } from './update';
import { useEffect, useState } from 'react';
import { type GameState, type Settings, DEFAULT_SETTINGS, createGame } from '@faromi/engine';
import { PERSONALITIES } from '@faromi/ai';
import { type Key, type Lang, tr } from './i18n';
import { LookEditor, SettingsEditor } from './SettingsForm';
import { type Look, LookContext, loadLook, rackOf, saveLook, useLook } from './look';
import { LocalGame, personality } from './LocalGame';
import { recordLocalMatch } from './localHistory';
import { OnlineSession, OnlineSetup, type OnlineStart, loadOnline, useServerAvailable } from './Online';
import { LangFlags, SlotContext, type Slots } from './Slots';
import { RulesPage } from './Rules';
import { type AccountState, LeaderboardPage, ProfilePage, SignInPage, useAccount } from './Account';

const STORE = 'faromi-hotseat-v1';

interface Saved {
  names: string[];
  /** Personality id of the bot in each seat, or null for a human. */
  bots?: (string | null)[];
  game: GameState;
}

function load(): Saved | null {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    // Games saved by an older version have no list of drawn tiles.
    saved.game.turn.drawnIds ??= [];
    return saved;
  } catch {
    return null;
  }
}

function save(s: Saved | null): void {
  try {
    if (s) localStorage.setItem(STORE, JSON.stringify(s));
    else localStorage.removeItem(STORE);
  } catch {
    /* storage not available */
  }
}

const inviteCode = () => new URLSearchParams(location.search).get('t')?.toUpperCase() ?? '';

export function App() {
  const [lang, setLang] = useState<Lang>(() => (location.hash === '#rules' ? 'en' : 'hu'));
  const [saved, setSaved] = useState<Saved | null>(() => load());
  const [playing, setPlaying] = useState(false);
  const [online, setOnline] = useState<OnlineStart | null>(null);
  const [look, setLookState] = useState<Look>(loadLook);
  const setLook = (l: Look) => {
    setLookState(l);
    saveLook(l);
  };
  const [askQuit, setAskQuit] = useState(false);
  // The rules open over everything (also mid-game); #szabalyok or #rules links straight to them.
  const [rules, setRulesState] = useState(() => /^#(szabalyok|rules)$/.test(location.hash));
  const setRules = (open: boolean) => {
    setRulesState(open);
    history.replaceState(null, '', open ? `#${lang === 'hu' ? 'szabalyok' : 'rules'}` : location.pathname + location.search);
  };
  const serverUp = useServerAvailable();
  const newVersion = useNewVersion(serverUp);
  const acc = useAccount(serverUp);
  const [slotInfo, setSlotInfo] = useState<HTMLElement | null>(null);
  const [slotLog, setSlotLog] = useState<HTMLElement | null>(null);
  const [slotTop, setSlotTop] = useState<HTMLElement | null>(null);
  const [slotActions, setSlotActions] = useState<HTMLElement | null>(null);
  const [slotScores, setSlotScores] = useState<HTMLElement | null>(null);
  const slots: Slots = { info: slotInfo, log: slotLog, top: slotTop, actions: slotActions, scores: slotScores };
  const [page, setPage] = useState<'home' | 'signin' | 'profile' | 'leaders'>('home');
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);

  useEffect(() => save(saved), [saved]);

  const inGame = playing || online !== null;
  return (
    <div className={`app material-${look.material} design-${look.design} fourth-${look.fourth} rack-${rackOf(look)}`}>
      <LookContext.Provider value={{ look, setLook }}>
      <SlotContext.Provider value={slots}>
      <header className={`topbar ${inGame ? 'ingame' : ''}`}>
        <div className="tb-left">
          <div className="tb-brand">
            <strong className="brand">Farömi</strong>
            <span className="muted" title={__APP_COMMIT__ ? `commit ${__APP_COMMIT__}` : undefined}>
              {t('prototype')} v{__APP_VERSION__}
              {__APP_COMMIT__ && <span className="small"> · {__APP_COMMIT__}</span>}
            </span>
          </div>
          <div className="slot-info" ref={setSlotInfo} />
          <div className="slot-log" ref={setSlotLog} />
        </div>
        <div className="slot-top" ref={setSlotTop} />
        <div className="tb-right">
        <div className="tb-buttons">
        {inGame && (
          <button className="ghost" onClick={() => setAskQuit(true)}>
            {t('menu')}
          </button>
        )}
        {!inGame && (
          <button className="ghost" onClick={() => setPage('leaders')}>
            {t('leaderboard')}
          </button>
        )}
        {serverUp && !inGame && (
          <>
            {acc.account ? (
              <button className="ghost account" onClick={() => setPage('profile')}>
                {acc.account.name} · {acc.account.rating}
              </button>
            ) : (
              <button className="ghost" onClick={() => setPage('signin')}>
                {t('signIn')}
              </button>
            )}
          </>
        )}
        <button className="ghost rulesbtn" title={t('rules')} onClick={() => setRules(true)}>
          {inGame ? '?' : t('rules')}
        </button>
        <div className="slot-actions" ref={setSlotActions} />
        <LangFlags lang={lang} setLang={setLang} />
        </div>
        <div className="slot-scores" ref={setSlotScores} />
        </div>
      </header>
      {!inGame && page === 'signin' ? (
        <SignInPage lang={lang} acc={acc} onDone={() => setPage('home')} />
      ) : !inGame && page === 'profile' && acc.account ? (
        <ProfilePage lang={lang} acc={acc} onDone={() => setPage('home')} />
      ) : !inGame && page === 'leaders' ? (
        <LeaderboardPage lang={lang} me={acc.account} serverUp={!!serverUp} onDone={() => setPage('home')} />
      ) : online ? (
        <OnlineSession lang={lang} start={online} token={acc.token} onExit={() => setOnline(null)} />
      ) : playing && saved ? (
        <LocalGame
          lang={lang}
          names={saved.names}
          bots={saved.bots ?? saved.names.map(() => null)}
          game={saved.game}
          onChange={(game) => {
            if (game.phase === 'matchOver' && saved.game.phase !== 'matchOver') recordLocalMatch(saved.names, saved.bots ?? saved.names.map(() => null), game);
            setSaved((cur) => (cur ? { ...cur, game } : cur));
          }}
        />
      ) : (
        !inGame && (
          <SetupScreen
            lang={lang}
            canContinue={!!saved}
            serverUp={serverUp}
            acc={acc}
            onSignIn={() => setPage('signin')}
            onContinue={() => setPlaying(true)}
            onOnline={setOnline}
            onStart={(names, bots, settings) => {
              const game = createGame({ playerCount: names.length, settings, seed: Math.floor(Math.random() * 2 ** 31) });
              setSaved({ names, bots, game });
              setPlaying(true);
            }}
          />
        )
      )}
      {rules && <RulesPage lang={lang} onClose={() => setRules(false)} setLang={setLang} />}
      {(newVersion.seconds !== null || newVersion.manual) && (
        <p className="newversion floating">
          {newVersion.manual ? t('newVersion') : t('reloadIn', { n: newVersion.seconds ?? 0 })}{' '}
          <button className="primary" onClick={() => location.reload()}>
            {t('reload')}
          </button>
        </p>
      )}
      {askQuit && inGame && (
        <div className="modal" onClick={(e) => e.target === e.currentTarget && setAskQuit(false)}>
          <div className="panel">
            <h2>{t('menu')}</h2>
            <p>{online ? t('leaveConfirm') : t('quitConfirm')}</p>
            <div className="actions">
              <button
                className="primary"
                onClick={() => {
                  setAskQuit(false);
                  if (online) setOnline(null);
                  else {
                    setPlaying(false);
                    setSaved(null);
                  }
                }}
              >
                {t('yes')}
              </button>
              <button className="ghost" onClick={() => setAskQuit(false)}>
                {t('cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
      </SlotContext.Provider>
      </LookContext.Provider>
    </div>
  );
}

function SetupScreen(props: {
  lang: Lang;
  canContinue: boolean;
  serverUp: boolean | null;
  acc: AccountState;
  onSignIn: () => void;
  onContinue: () => void;
  onOnline: (s: OnlineStart) => void;
  onStart: (names: string[], bots: (string | null)[], settings: Settings) => void;
}) {
  const { lang } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const [count, setCount] = useState(4);
  const [names, setNames] = useState(['', '', '', '']);
  const [bots, setBots] = useState<(string | null)[]>([null, 'bence', 'olga', 'gizi']);
  const { look, setLook } = useLook();
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const seatBots = bots.slice(0, count);
  const finalNames = names
    .slice(0, count)
    .map((n, i) => (seatBots[i] ? personality(seatBots[i])!.name : n.trim() || t('playerN', { n: i + 1 })));
  const hasHuman = seatBots.some((b) => b === null);
  const [mode, setMode] = useState<'local' | 'online'>(inviteCode() || loadOnline() ? 'online' : 'local');

  return (
    <main className="setup">
      <h1>{t('newMatch')}</h1>
      <div className="seg tabs">
        <button className={mode === 'local' ? 'on' : ''} onClick={() => setMode('local')}>
          {t('modeLocal')}
        </button>
        <button className={mode === 'online' ? 'on' : ''} onClick={() => setMode('online')}>
          {t('modeOnline')}
        </button>
      </div>
      {mode === 'online' ? (
        <OnlineSetup lang={lang} serverUp={props.serverUp} acc={props.acc} onSignIn={props.onSignIn} invite={inviteCode()} onGo={props.onOnline} />
      ) : (
      <>
      {props.canContinue && (
        <p>
          <button onClick={props.onContinue}>{t('continueMatch')}</button>
        </p>
      )}
      <div className="setup-cols">
      <div className="setup-main">
      <section>
        <h2>{t('players')}</h2>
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
            <select value={bots[i] ?? 'human'} onChange={(e) => setBots(bots.map((b, j) => (j === i ? (e.target.value === 'human' ? null : e.target.value) : b)))}>
              <option value="human">{t('human')}</option>
              {PERSONALITIES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({t(p.level)}): {t(`persona_${p.id}` as Key)}
                </option>
              ))}
            </select>
            {bots[i] === null && (
              <input
                placeholder={t('playerN', { n: i + 1 })}
                value={names[i]}
                onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))}
              />
            )}
          </div>
        ))}
        {!hasHuman && <p className="error">{t('needHuman')}</p>}
      </section>
      </div>
      <div className="setup-side">
      <section>
        <h2>{t('settings')}</h2>
        <SettingsEditor lang={lang} settings={settings} onChange={setSettings} />
      </section>
      <section>
        <h2>{t('look')}</h2>
        <LookEditor lang={lang} look={look} onChange={setLook} />
        <p className="muted small">{t('lookHint')}</p>
      </section>
      </div>
      </div>
      <button className="primary big" disabled={!hasHuman} onClick={() => props.onStart(finalNames, seatBots, settings)}>
        {t('start')}
      </button>
      </>
      )}
    </main>
  );
}

