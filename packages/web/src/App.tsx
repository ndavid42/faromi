import { iosSafari, standalone, useInstall } from './pwa';
import { useNewVersion } from './update';
import { useEffect, useRef, useState } from 'react';
import { type GameState, type Settings, DEFAULT_SETTINGS, createGame } from '@faromi/engine';
import { PERSONALITIES } from '@faromi/ai';
import { type Key, type Lang, tr } from './i18n';
import { Home } from './Home';
import { type Look, LookContext, loadLook, rackOf, saveLook, useLook } from './look';
import { LocalGame, personality } from './LocalGame';
import { recordLocalMatch } from './localHistory';
import { OnlineSession, type OnlineStart, useServerAvailable } from './Online';
import { LangFlags, SlotContext, type Slots } from './Slots';
import { RulesPage } from './Rules';
import { PrivacyPage } from './Privacy';
import { HistoryPage, WhatsNewModal } from './WhatsNew';
import { markSeen, unseenReleases } from './changelog';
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

const LANG_STORE = 'faromi-lang';

/**
 * The language: the player's own choice if they made one, else a #szabalyok/#rules link, else the
 * browser's languages (Dave, 2026-12-18): Hungarian if the browser asks for it before English,
 * English for everyone else.
 */
function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_STORE);
    if (saved === 'hu' || saved === 'en') return saved;
  } catch {
    /* no storage */
  }
  if (location.hash === '#rules') return 'en';
  if (location.hash === '#szabalyok' || location.hash === '#adatvedelem') return 'hu';
  if (location.hash === '#privacy') return 'en';
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const l of langs) {
    const code = (l ?? '').toLowerCase();
    if (code.startsWith('hu')) return 'hu';
    if (code.startsWith('en')) return 'en';
  }
  return 'en';
}

export function App() {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(LANG_STORE, l);
    } catch {
      /* not remembered */
    }
  };
  // The page language and title follow the language toggle (for screen readers and the tab title).
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = lang === 'hu' ? 'Farömi – táblás römi online, gépi ellenfelekkel és 3D asztallal' : 'Farömi – Hungarian tile rummy online, with computer players and a 3D table';
  }, [lang]);
  const [saved, setSaved] = useState<Saved | null>(() => load());
  const [playing, setPlaying] = useState(false);
  /** Counts rematches on this device, so the table starts fresh (log and all). */
  const [localMatch, setLocalMatch] = useState(0);
  const install = useInstall();
  const [online, setOnline] = useState<OnlineStart | null>(null);
  const [look, setLookState] = useState<Look>(loadLook);
  const setLook = (l: Look) => {
    setLookState(l);
    saveLook(l);
  };
  const [askQuit, setAskQuit] = useState(false);
  // The rules open over everything (also mid-game); #szabalyok or #rules links straight to them.
  const [rules, setRulesState] = useState(() => /^#(szabalyok|rules)$/.test(location.hash));
  const [unseen, setUnseen] = useState(() => unseenReleases());
  const [historyOpen, setHistoryOpen] = useState(false);
  const closeWhatsNew = () => {
    markSeen();
    setUnseen([]);
  };
  const [privacy, setPrivacyState] = useState(() => /^#(adatvedelem|privacy)$/.test(location.hash));
  const setPrivacy = (open: boolean) => {
    setPrivacyState(open);
    history.replaceState(null, '', open ? `#${lang === 'hu' ? 'adatvedelem' : 'privacy'}` : location.pathname + location.search);
  };
  const setRules = (open: boolean) => {
    setRulesState(open);
    history.replaceState(null, '', open ? `#${lang === 'hu' ? 'szabalyok' : 'rules'}` : location.pathname + location.search);
  };
  const serverUp = useServerAvailable();
  const acc = useAccount(serverUp);
  const [slotInfo, setSlotInfo] = useState<HTMLElement | null>(null);
  const [slotMenu, setSlotMenu] = useState<HTMLElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuBox = useRef<HTMLDivElement>(null);
  const menuEl = useRef<HTMLDivElement>(null);
  // The game menu closes on a click anywhere else.
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: PointerEvent) => {
      const el = e.target as Element;
      if (!menuBox.current?.contains(el) && !el.closest?.('.modal')) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', close);
    // Any button in the menu closes it. A native listener: the table's items are rendered through a
    // portal, and React sends their clicks to the table, not to this menu (Dave, 2026-12-19).
    const el = menuEl.current;
    const pick = (e: MouseEvent) => (e.target as Element).closest('button') && setMenuOpen(false);
    el?.addEventListener('click', pick);
    return () => {
      document.removeEventListener('pointerdown', close);
      el?.removeEventListener('click', pick);
    };
  }, [menuOpen]);
  const [slotActions, setSlotActions] = useState<HTMLElement | null>(null);
  const [slotScores, setSlotScores] = useState<HTMLElement | null>(null);
  const slots: Slots = { info: slotInfo, menu: slotMenu, actions: slotActions, scores: slotScores };
  const [page, setPage] = useState<'home' | 'signin' | 'profile' | 'leaders'>('home');
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);

  useEffect(() => save(saved), [saved]);

  const inGame = playing || online !== null;
  const newVersion = useNewVersion(serverUp, inGame);
  const [versionHidden, setVersionHidden] = useState(false);
  return (
    <div className={`app material-${look.material} design-${look.design} fourth-${look.fourth} rack-${rackOf(look)} palette-${look.palette} ${look.shapes ? 'shapes' : ''}`}>
      <LookContext.Provider value={{ look, setLook }}>
      <SlotContext.Provider value={slots}>
      {inGame ? (
        // In a game: one thin row, the rest in the ☰ menu (Dave chose design A, 2026-12-19).
        <header className="gamebar">
          <strong className="brand">Farömi</strong>
          <div className="slot-info" ref={setSlotInfo} />
          <div className="slot-scores" ref={setSlotScores} />
          <div className="gb-actions" ref={menuBox}>
            <div className="slot-actions" ref={setSlotActions} />
            <button className={`ghost menubtn ${menuOpen ? 'on' : ''}`} aria-expanded={menuOpen} aria-label={t('gameMenu')} title={t('gameMenu')} onClick={() => setMenuOpen(!menuOpen)}>
              ☰
            </button>
            {menuOpen && (
              <div className="gamemenu" role="menu" ref={menuEl}>
                <button className="gm-rules" onClick={() => setRules(true)}>📖 {t('rules')}</button>
                <div className="slot-menu" ref={setSlotMenu} />
                <button className="gm-lang" onClick={() => setLang(lang === 'hu' ? 'en' : 'hu')}>🌐 {lang === 'hu' ? 'English' : 'Magyar'}</button>
                <button className="gm-quit" onClick={() => setAskQuit(true)}>🏠 {t('menu')}</button>
                <div className="gmver" title={__APP_COMMIT__ ? `commit ${__APP_COMMIT__}` : undefined}>
                  v{__APP_VERSION__}
                  {__APP_COMMIT__ && ` · ${__APP_COMMIT__}`}
                </div>
              </div>
            )}
          </div>
        </header>
      ) : (
      <header className="topbar">
        <div className="tb-left">
          <div className="tb-brand">
            <strong className="brand">Farömi</strong>
            <span className="muted" title={__APP_COMMIT__ ? `commit ${__APP_COMMIT__}` : undefined}>
              v{__APP_VERSION__}
              {__APP_COMMIT__ && <span className="small"> · {__APP_COMMIT__}</span>}
            </span>
          </div>
        </div>
        <div className="tb-right">
        <div className="tb-buttons">
        <button className="ghost" onClick={() => setPage('leaders')}>
          {t('leaderboard')}
        </button>
        {serverUp && (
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
          {t('rules')}
        </button>
        <LangFlags lang={lang} setLang={setLang} />
        </div>
        </div>
      </header>
      )}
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
          key={localMatch}
          lang={lang}
          names={saved.names}
          bots={saved.bots ?? saved.names.map(() => null)}
          game={saved.game}
          onChange={(game) => {
            if (game.phase === 'matchOver' && saved.game.phase !== 'matchOver') recordLocalMatch(saved.names, saved.bots ?? saved.names.map(() => null), game);
            setSaved((cur) => (cur ? { ...cur, game } : cur));
          }}
          onMenu={() => {
            setPlaying(false);
            setSaved(null);
          }}
          onRematch={() => {
            setLocalMatch((k) => k + 1);
            setSaved((cur) =>
              cur ? { ...cur, game: createGame({ playerCount: cur.names.length, settings: cur.game.settings, seed: Math.floor(Math.random() * 2 ** 31) }) } : cur,
            );
          }}
        />
      ) : (
        !inGame && (
          <Home
            lang={lang}
            saved={saved}
            serverUp={serverUp}
            acc={acc}
            invite={inviteCode()}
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
      {historyOpen && <HistoryPage lang={lang} onClose={() => setHistoryOpen(false)} setLang={setLang} />}
      {!inGame && unseen.length > 0 && !rules && !privacy && !historyOpen && (
        <WhatsNewModal
          lang={lang}
          releases={unseen}
          onClose={closeWhatsNew}
          onHistory={() => {
            closeWhatsNew();
            setHistoryOpen(true);
          }}
        />
      )}
      {privacy && <PrivacyPage lang={lang} onClose={() => setPrivacy(false)} setLang={setLang} />}
      {!inGame && (
        <footer className="sitefoot">
          <button className="linkish" onClick={() => setPrivacy(true)}>
            {t('privacy')}
          </button>
          <span>·</span>
          <button className="linkish" onClick={() => setRules(true)}>
            {t('rules')}
          </button>
          <span>·</span>
          <button className="linkish" onClick={() => setHistoryOpen(true)}>
            {lang === 'hu' ? 'Verziótörténet' : 'Version history'}
          </button>
          <span>·</span>
          <a href="https://github.com/ndavid42/faromi" target="_blank" rel="noreferrer">
            GitHub
          </a>
          {install.canInstall && !standalone() && (
            <>
              <span>·</span>
              <button className="linkish installbtn" title={t('installHint')} onClick={install.install}>
                📲 {t('install')}
              </button>
            </>
          )}
          {!install.canInstall && iosSafari() && !standalone() && (
            <>
              <span>·</span>
              <span className="muted">📲 {t('installIos')}</span>
            </>
          )}
        </footer>
      )}
      {(newVersion.seconds !== null || (newVersion.manual && !versionHidden)) && (
        <p className="newversion floating">
          {newVersion.manual ? t(inGame ? 'newVersionGame' : 'newVersion') : t('reloadIn', { n: newVersion.seconds ?? 0 })}{' '}
          <button className="primary" onClick={() => location.reload()}>
            {t('reload')}
          </button>
          {newVersion.manual && (
            <button className="ghost" onClick={() => setVersionHidden(true)} aria-label={t('later')}>
              {t('later')}
            </button>
          )}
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
