import { useEffect, useState } from 'react';
import { type GameState, type Settings, DEFAULT_SETTINGS, createGame } from '@faromi/engine';
import { PERSONALITIES } from '@faromi/ai';
import { type Key, type Lang, tr } from './i18n';
import { SettingsEditor } from './SettingsForm';
import { LocalGame, personality } from './LocalGame';
import { OnlineSession, OnlineSetup, type OnlineStart, loadOnline, useServerAvailable } from './Online';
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
  const [lang, setLang] = useState<Lang>('hu');
  const [saved, setSaved] = useState<Saved | null>(() => load());
  const [playing, setPlaying] = useState(false);
  const [online, setOnline] = useState<OnlineStart | null>(null);
  const [material, setMaterial] = useState<string>('plastic');
  const [askQuit, setAskQuit] = useState(false);
  const serverUp = useServerAvailable();
  const acc = useAccount(serverUp);
  const [page, setPage] = useState<'home' | 'signin' | 'profile' | 'leaders'>('home');
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);

  useEffect(() => save(saved), [saved]);

  const inGame = playing || online !== null;
  return (
    <div className={`app material-${online ? material : (saved?.game.settings.material ?? 'plastic')}`}>
      <header className="topbar">
        <strong className="brand">Farömi</strong>
        <span className="muted">{t('prototype')}</span>
        <span className="spacer" />
        {online && (
          <button className="ghost" onClick={() => setOnline(null)}>
            {t('menu')}
          </button>
        )}
        {playing && !askQuit && (
          <button className="ghost" onClick={() => setAskQuit(true)}>
            {t('menu')}
          </button>
        )}
        {askQuit && (
          <span className="confirm">
            {t('quitConfirm')}
            <button
              onClick={() => {
                setAskQuit(false);
                setPlaying(false);
                setSaved(null);
              }}
            >
              {t('yes')}
            </button>
            <button onClick={() => setAskQuit(false)}>{t('cancel')}</button>
          </span>
        )}
        {serverUp && !inGame && (
          <>
            <button className="ghost" onClick={() => setPage('leaders')}>
              {t('leaderboard')}
            </button>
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
        <button className="ghost" onClick={() => setLang(lang === 'hu' ? 'en' : 'hu')}>
          {lang === 'hu' ? 'English' : 'Magyar'}
        </button>
      </header>
      {!inGame && page === 'signin' ? (
        <SignInPage lang={lang} acc={acc} onDone={() => setPage('home')} />
      ) : !inGame && page === 'profile' && acc.account ? (
        <ProfilePage lang={lang} acc={acc} onDone={() => setPage('home')} />
      ) : !inGame && page === 'leaders' ? (
        <LeaderboardPage lang={lang} me={acc.account} onDone={() => setPage('home')} />
      ) : online ? (
        <OnlineSession lang={lang} start={online} token={acc.token} onMaterial={setMaterial} onExit={() => setOnline(null)} />
      ) : playing && saved ? (
        <LocalGame
          lang={lang}
          names={saved.names}
          bots={saved.bots ?? saved.names.map(() => null)}
          game={saved.game}
          onChange={(game) => setSaved((cur) => (cur ? { ...cur, game } : cur))}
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
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const seatBots = bots.slice(0, count);
  const finalNames = names
    .slice(0, count)
    .map((n, i) => (seatBots[i] ? `${personality(seatBots[i])!.name} (${t('bot')})` : n.trim() || t('playerN', { n: i + 1 })));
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
      <section>
        <h2>{t('settings')}</h2>
        <SettingsEditor lang={lang} settings={settings} onChange={setSettings} />
      </section>
      <button className="primary big" disabled={!hasHuman} onClick={() => props.onStart(finalNames, seatBots, settings)}>
        {t('start')}
      </button>
      </>
      )}
    </main>
  );
}

