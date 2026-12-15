import { useEffect, useMemo, useRef, useState } from 'react';
import {
  type Action,
  type CellSpec,
  type GameState,
  type Meld,
  type MeldSpec,
  type Settings,
  type Tile,
  DEFAULT_SETTINGS,
  applyAction,
  arrangeRun,
  arrangeSet,
  createGame,
  duplicatedColor,
  extensionCells,
  gameColors,
  oppositeDss,
  positionPoints,
  rightDs,
  robCell,
  roundRules,
  standings,
  viewFor,
} from '@faromi/engine';
import { PERSONALITIES, type Personality, nextAction, playBotTurn } from '@faromi/ai';
import { type Key, type Lang, colorName, requirement, tr, translateError, winName } from './i18n';
import { TileView } from './TileView';

const STORE = 'faromi-hotseat-v1';

interface Saved {
  names: string[];
  /** Personality id of the bot in each seat, or null for a human. */
  bots?: (string | null)[];
  game: GameState;
}

const personality = (id: string | null | undefined): Personality | null => PERSONALITIES.find((p) => p.id === id) ?? null;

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

export function App() {
  const [lang, setLang] = useState<Lang>('hu');
  const [saved, setSaved] = useState<Saved | null>(() => load());
  const [playing, setPlaying] = useState(false);
  const [askQuit, setAskQuit] = useState(false);
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);

  useEffect(() => save(saved), [saved]);

  return (
    <div className={`app material-${saved?.game.settings.material ?? 'plastic'}`}>
      <header className="topbar">
        <strong className="brand">Farömi</strong>
        <span className="muted">{t('prototype')}</span>
        <span className="spacer" />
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
        <button className="ghost" onClick={() => setLang(lang === 'hu' ? 'en' : 'hu')}>
          {lang === 'hu' ? 'English' : 'Magyar'}
        </button>
      </header>
      {playing && saved ? (
        <Game
          lang={lang}
          names={saved.names}
          bots={saved.bots ?? saved.names.map(() => null)}
          game={saved.game}
          onChange={(game) => setSaved((cur) => (cur ? { ...cur, game } : cur))}
        />
      ) : (
        <SetupScreen
          lang={lang}
          canContinue={!!saved}
          onContinue={() => setPlaying(true)}
          onStart={(names, bots, settings) => {
            const game = createGame({ playerCount: names.length, settings, seed: Math.floor(Math.random() * 2 ** 31) });
            setSaved({ names, bots, game });
            setPlaying(true);
          }}
        />
      )}
    </div>
  );
}

function SetupScreen(props: {
  lang: Lang;
  canContinue: boolean;
  onContinue: () => void;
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

  return (
    <main className="setup">
      <h1>{t('newMatch')}</h1>
      {props.canContinue && (
        <p>
          <button onClick={props.onContinue}>{t('continueMatch')}</button>
        </p>
      )}
      <section>
        <h2>{t('players')}</h2>
        <div className="seg">
          {[2, 3, 4].map((n) => (
            <button key={n} className={n === count ? 'on' : ''} onClick={() => setCount(n)}>
              {n}
            </button>
          ))}
        </div>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="seatrow">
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
        <Choice label={t('jokers')} value={settings.jokers} options={[2, 4]} show={(v) => String(v)} onPick={(jokers) => setSettings({ ...settings, jokers })} />
        <Choice
          label={t('fourthColor')}
          value={settings.fourthColor}
          options={['green', 'black'] as const}
          show={(v) => colorName(lang, v)}
          onPick={(fourthColor) => setSettings({ ...settings, fourthColor })}
        />
        <Choice
          label={t('material')}
          value={settings.material}
          options={['plastic', 'wood'] as const}
          show={(v) => t(v)}
          onPick={(material) => setSettings({ ...settings, material })}
        />
        <Choice
          label={t('jokerPenalty')}
          value={settings.jokerPenalty}
          options={[5, 50] as const}
          show={(v) => `−${v} ${t('points')}`}
          onPick={(jokerPenalty) => setSettings({ ...settings, jokerPenalty })}
        />
      </section>
      <button className="primary big" disabled={!hasHuman} onClick={() => props.onStart(finalNames, seatBots, settings)}>
        {t('start')}
      </button>
    </main>
  );
}

function Choice<T extends string | number>(props: { label: string; value: T; options: readonly T[]; show: (v: T) => string; onPick: (v: T) => void }) {
  return (
    <div className="choice">
      <span>{props.label}</span>
      <div className="seg">
        {props.options.map((o) => (
          <button key={String(o)} className={o === props.value ? 'on' : ''} onClick={() => props.onPick(o)}>
            {props.show(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

type SortMode = 'color' | 'number';

interface RobDialog {
  meldId: number;
  add: CellSpec;
  tile: Tile;
  take: number[];
}

/** Seat that should be looking at the screen now, or null when nobody's rack is shown. */
function activeSeat(game: GameState): number | null {
  if (game.phase === 'swap') {
    for (let k = 0; k < game.playerCount; k++) {
      const s = (game.starter + k) % game.playerCount;
      if (game.players[s]!.swapOffer === null) return s;
    }
    return null;
  }
  if (game.phase === 'play') return game.turn.seat;
  return null;
}

const COLOR_ORDER = ['red', 'blue', 'yellow', 'green', 'black'];

function sortTiles(tiles: Tile[], mode: SortMode): Tile[] {
  const key = (x: Tile) =>
    mode === 'color' ? (x.joker ? 999 : COLOR_ORDER.indexOf(x.color) * 20 + x.value) : x.joker ? 999 : x.value * 10 + COLOR_ORDER.indexOf(x.color);
  return tiles.slice().sort((a, b) => key(a) - key(b) || a.id - b.id);
}

function Game(props: { lang: Lang; names: string[]; bots: (string | null)[]; game: GameState; onChange: (g: GameState) => void }) {
  const { lang, names, game, bots } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const isBot = (s: number) => !!bots[s];
  const humanSeats = names.map((_, i) => i).filter((i) => !isBot(i));
  const active = activeSeat(game);
  const activeHuman = active !== null && !isBot(active) ? active : null;
  const [lastHuman, setLastHuman] = useState(humanSeats[0]!);
  // The seat whose rack is on screen: the human whose turn it is, else the last human who played.
  const seat: number | null = activeHuman ?? lastHuman;
  const myTurn = game.phase === 'play' && game.turn.seat === seat;
  const [log, setLog] = useState<string[]>([]);
  const botSteps = useRef({ key: '', n: 0 });

  useEffect(() => {
    if (activeHuman !== null && activeHuman !== lastHuman) setLastHuman(activeHuman);
  }, [activeHuman, lastHuman]);

  const tileName = (x: Tile) => (x.joker ? t('jokerName') : `${colorName(lang, x.color)} ${x.value}`);

  function describe(s: number, action: Action, before: GameState): string | null {
    const name = names[s]!;
    switch (action.type) {
      case 'draw': {
        if (action.source === 'talon') return t('logTalon', { name });
        const ds = before.discards[rightDs(before, s)]!;
        return t('logTake', { name, tile: tileName(ds[ds.length - 1]!) });
      }
      case 'drawOpposite': {
        const ds = before.discards[action.ds]!;
        return t('logTake', { name, tile: tileName(ds[ds.length - 1]!) });
      }
      case 'takeFaceUp':
        return t('logAdulap', { name });
      case 'lay':
        return t('logLay', { name, n: action.melds.length });
      case 'extend':
        return t('logExtend', { name });
      case 'rob': {
        const owner = before.melds.find((m) => m.id === action.meldId)?.owner ?? 0;
        return t('logRob', { name, owner: names[owner]! });
      }
      case 'swapJoker':
        return t('logSwap', { name });
      case 'discard': {
        const tile = before.players[s]!.rack.find((x) => x.id === action.tileId);
        return tile ? t('logDiscard', { name, tile: tileName(tile) }) : null;
      }
      default:
        return null;
    }
  }

  function addLog(lines: (string | null)[]) {
    const clean = lines.filter((x): x is string => !!x);
    if (clean.length) setLog((cur) => [...clean.reverse(), ...cur].slice(0, 8));
  }

  // Bots answer the swap at once and play their turns one action at a time.
  useEffect(() => {
    if (game.phase === 'swap') {
      let g = game;
      for (let s = 0; s < g.playerCount; s++) {
        const bot = personality(bots[s]);
        if (bot && g.players[s]!.swapOffer === null) g = playBotTurn(g, s, bot, Math.random).state;
      }
      if (g !== game) props.onChange(g);
      return;
    }
    if (game.phase !== 'play') return;
    const s = game.turn.seat;
    const bot = personality(bots[s]);
    if (!bot) return;
    const timer = setTimeout(() => {
      const key = `${game.round}-${game.turnIndex}`;
      if (botSteps.current.key !== key) botSteps.current = { key, n: 0 };
      botSteps.current.n++;
      const action = nextAction(viewFor(game, s), bot, Math.random);
      const r = botSteps.current.n < 40 ? applyAction(game, s, action) : ({ ok: false } as const);
      if (r.ok) {
        addLog([describe(s, action, game)]);
        props.onChange(r.state);
        return;
      }
      const res = playBotTurn(game, s, bot, Math.random);
      const lines: (string | null)[] = [];
      let g = game;
      for (const a of res.actions) {
        lines.push(describe(s, a, g));
        const step = applyAction(g, s, a);
        if (step.ok) g = step.state;
      }
      addLog(lines);
      props.onChange(res.state);
    }, 650);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [staged, setStaged] = useState<MeldSpec[]>([]);
  const [sortMode, setSortMode] = useState<SortMode>('color');
  const [jokersLow, setJokersLow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rob, setRob] = useState<RobDialog | null>(null);
  const [askEnd, setAskEnd] = useState(false);
  const colors = gameColors(game.settings);
  const rules = roundRules(game.round);

  // A new viewer (new turn or the next player's swap) needs the pass screen first.
  const viewKey = activeHuman === null ? null : `${game.round}-${game.phase}-${game.turnIndex}-${activeHuman}`;
  const hidden = humanSeats.length > 1 && viewKey !== null && revealed !== viewKey;

  function reset() {
    setSelected([]);
    setStaged([]);
    setError(null);
    setRob(null);
  }

  function act(s: number, action: Action): boolean {
    const r = applyAction(game, s, action);
    if (!r.ok) {
      setError(translateError(lang, r.error));
      return false;
    }
    setError(null);
    addLog([describe(s, action, game)]);
    props.onChange(r.state);
    return true;
  }

  const me = seat !== null ? game.players[seat]! : null;
  const stagedIds = staged.flatMap((m) => m.cells.map((c) => c.tileId));
  const pending = game.turn.pendingJoker;
  const pool: Tile[] = me ? [...me.rack, ...(pending ? [pending] : [])] : [];
  const rackTiles = sortTiles(me?.rack.filter((x) => !stagedIds.includes(x.id)) ?? [], sortMode);
  const tileById = (id: number) => pool.find((x) => x.id === id);
  const selectedTiles = selected.map(tileById).filter((x): x is Tile => !!x);

  function toggle(id: number) {
    setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  }

  function makeMeld() {
    if (selectedTiles.length === 0) return setError(t('needSelect'));
    const spec = arrangeRun(selectedTiles, jokersLow) ?? (rules.setsAllowed ? arrangeSet(selectedTiles, colors, game.round) : null);
    if (!spec) return setError(t('notMeld'));
    if (spec.kind === 'run' && spec.cells.length < rules.minRun) {
      return setError(translateError(lang, `A run needs at least ${rules.minRun} tiles in this round.`));
    }
    if (spec.kind === 'set' && spec.cells.length < rules.minSet) {
      return setError(translateError(lang, `A set needs ${rules.minSet} tiles in this round.`));
    }
    setStaged([...staged, spec]);
    setSelected([]);
    setError(null);
  }

  function extend(meld: Meld) {
    if (selectedTiles.length === 0) return setError(t('needSelect'));
    const cells = extensionCells(meld, selectedTiles, colors);
    if (!cells) return setError(t('notFit'));
    if (act(seat!, { type: 'extend', meldId: meld.id, cells })) setSelected([]);
  }

  function startRob(meld: Meld) {
    if (selectedTiles.length !== 1) return setError(t('needOne'));
    const tile = selectedTiles[0]!;
    const add = robCell(meld, tile, colors, game.round);
    if (!add) return setError(t('notFit'));
    setRob({ meldId: meld.id, add, tile, take: [] });
    setError(null);
  }

  function swapJoker(meld: Meld, jokerId: number) {
    if (selectedTiles.length !== 1) return setError(t('jokerHint'));
    if (act(seat!, { type: 'swapJoker', meldId: meld.id, jokerId, tileId: selectedTiles[0]!.id })) setSelected([]);
  }

  if (game.phase === 'roundOver' || game.phase === 'matchOver') {
    return <Scores lang={lang} names={names} game={game} onNext={() => act(0, { type: 'nextRound' })} />;
  }

  if (hidden && seat !== null) {
    return (
      <main className="pass">
        <h1>{t('passTo', { name: names[seat]! })}</h1>
        <p className="muted">{t('passHint')}</p>
        <button
          className="primary big"
          onClick={() => {
            reset();
            setRevealed(viewKey);
          }}
        >
          {t('ready')}
        </button>
      </main>
    );
  }

  const header = (
    <div className="roundbar">
      <strong>{t('round', { n: game.round })}</strong>
      <span>{t('cycle', { n: game.turn.cycle })}</span>
      <span className="req">{requirement(lang, game.round)}</span>
      <span className="spacer" />
      {game.phase === 'play' && isBot(game.turn.seat) && <span className="hint">{t('thinking', { name: names[game.turn.seat]! })}</span>}
      {names.map((n, i) => (
        <span key={i} className={`score ${i === seat ? 'me' : ''}`}>
          {n}: {game.totals[i]}
        </span>
      ))}
    </div>
  );

  if (game.phase === 'swap' && activeHuman === null) {
    return (
      <main className="game">
        {header}
        <p className="muted">{t('waitingSwap')}</p>
      </main>
    );
  }

  if (game.phase === 'swap' && seat !== null && me) {
    return (
      <main className="game">
        {header}
        <section className="panel">
          <h2>
            {t('swapTitle')}: {names[seat]}
          </h2>
          <p>{t('swapHint')}</p>
          <Rack
            tiles={sortTiles(me.rack, sortMode)}
            selected={selected}
            onToggle={toggle}
            sort={<SortButtons t={t} mode={sortMode} setMode={setSortMode} />}
          />
          <div className="actions">
            <button className="primary" onClick={() => act(seat, { type: 'offerSwap', tileIds: selected }) && setSelected([])}>
              {selected.length ? t('offer', { n: selected.length }) : t('noSwap')}
            </button>
          </div>
          {error && <p className="error">{error}</p>}
        </section>
      </main>
    );
  }

  if (seat === null || !me) return null;
  const n = game.playerCount;
  const right = rightDs(game, seat);
  const opposite = oppositeDss(game, seat);
  const opening = game.turnIndex === 0;
  const received = game.swapReceived[seat]!.map((id) => me.rack.find((x) => x.id === id)).filter((x): x is Tile => !!x);
  const others = Array.from({ length: n - 1 }, (_, k) => (seat + 1 + k) % n);
  const meldsOf = (s: number) => game.melds.filter((m) => m.owner === s);
  const turn = game.turn;
  const drawn = turn.mainDraw !== null || turn.oppositeDraws.length > 0 || turn.tookFaceUp;
  const canDraw = myTurn && !opening;
  const canMainDraw = canDraw && turn.mainDraw === null && !turn.tookFaceUp;
  const canTakeAdulap = myTurn && !opening && turn.cycle >= 2 && !!game.faceUp && turn.mainDraw === null && !turn.tookFaceUp;
  const canPlay = myTurn && turn.cycle >= 2 && !opening;
  const canRob = canPlay && me.firstMeldCycle !== null && me.firstMeldCycle < turn.cycle;
  const canDiscard = myTurn && (opening || drawn);
  // Seats around the table, clockwise from the viewer at the bottom: left, top, right.
  const sides: Record<number, string[]> = { 2: ['bottom', 'top'], 3: ['bottom', 'left', 'right'], 4: ['bottom', 'left', 'top', 'right'] };
  const sideOf = (s: number) => sides[n]![(s - seat + n) % n]!;
  // Each player's DS lies in the corner on their left.
  const corners: Record<string, string> = { bottom: 'bl', left: 'tl', top: 'tr', right: 'br' };
  const cornerOf = (s: number) => corners[sideOf(s)]!;
  const stolenPts = (s: number) => game.players[s]!.stolen.reduce((a, x) => a + x.points, 0) + game.players[s]!.substitutePoints;

  return (
    <main className="game">
      {header}
      {log.length > 0 && (
        <ul className="log">
          {log.slice(0, 4).map((line, i) => (
            <li key={i} className={i === 0 ? 'latest' : ''}>
              {line}
            </li>
          ))}
        </ul>
      )}
      <section className={`felt n${n}`}>
        {others.map((s) => (
          <div key={s} className={`opponent side-${sideOf(s)}`}>
            <div className="who">
              <strong>{names[s]}</strong>
              {s === game.dealer && <span className="tag">{t('dealer')}</span>}
              {stolenPts(s) > 0 && <span className="muted">{t('stolen', { n: stolenPts(s) })}</span>}
            </div>
            <div className="melds">
              {meldsOf(s).map((m) => (
                <MeldView key={m.id} meld={m} onJoker={canRob ? (j) => swapJoker(m, j) : undefined}>
                  <button disabled={!canRob} onClick={() => startRob(m)}>
                    {t('rob')}
                  </button>
                </MeldView>
              ))}
            </div>
          </div>
        ))}
        <div className="center">
          {Array.from({ length: n }, (_, s) => s).map((s) => {
            const ds = game.discards[s]!;
            const top = ds[ds.length - 1];
            const relation = s === seat ? 'dsOwn' : s === right ? 'dsRight' : 'dsOpposite';
            const canTake =
              !!top && canDraw && (s === right ? canMainDraw : s !== seat && !game.turn.oppositeDraws.includes(s));
            const take = () => act(seat, s === right ? { type: 'draw', source: 'right' } : { type: 'drawOpposite', ds: s });
            const title = `${t('dsOf', { name: names[s]! })} · ${t(relation)} · ${t('tiles', { n: ds.length })}`;
            return (
              <div key={s} className={`ds corner-${cornerOf(s)} ${s === seat ? 'own' : canTake ? 'can' : 'cannot'}`} title={title}>
                <div className="stack">
                  {top ? <TileView tile={top} onClick={canTake ? take : undefined} /> : <div className="empty" />}
                </div>
              </div>
            );
          })}
          <div className={`pile talonpile ${canMainDraw ? 'can' : 'cannot'}`} title={t('drawTalon')}>
            <button className="talon" disabled={!canMainDraw} onClick={() => act(seat, { type: 'draw', source: 'talon' })}>
              {game.talon.length}
            </button>
            <div className="label">{t('talon')}</div>
          </div>
          <div className={`pile ${canTakeAdulap ? 'can' : 'cannot'}`} title={t('takeAdulap')}>
            {game.faceUp ? (
              <TileView tile={game.faceUp} onClick={canTakeAdulap ? () => act(seat, { type: 'takeFaceUp' }) : undefined} />
            ) : (
              <div className="empty" />
            )}
            <div className="label">{t('adulap')}</div>
          </div>
        </div>
        <div className="opponent side-bottom">
          <div className="who">
            <strong className="me-label">{names[seat]}</strong>
            <span>{t('turnOf', { name: names[game.turn.seat]! })}</span>
            {stolenPts(seat) > 0 && <span className="muted">{t('stolen', { n: stolenPts(seat) })}</span>}
            {myTurn && opening && <span className="hint">{t('openingHint')}</span>}
            {myTurn && !opening && game.turn.cycle === 1 && <span className="hint">{t('firstCycleHint')}</span>}
          </div>
          {received.length > 0 && game.turn.cycle === 1 && (
            <div className="received">
              {t('received')} {received.map((x) => <TileView key={x.id} tile={x} small />)}
            </div>
          )}
          <div className="melds">
          {meldsOf(seat).map((m) => (
            <MeldView key={m.id} meld={m} onJoker={canRob ? (j) => swapJoker(m, j) : undefined}>
              <button disabled={!canPlay} onClick={() => extend(m)}>
                {t('add')}
              </button>
            </MeldView>
          ))}
          {staged.map((spec, i) => (
            <div key={`s${i}`} className="meld staged">
              <span className="tag">{t('staged')}</span>
              {specTiles(spec, pool).map((x, j) => (
                <TileView key={j} tile={x} small />
              ))}
            </div>
          ))}
          </div>
        </div>
      </section>

      <section className="mine panel">
        {pending && (
          <div className="pendingJoker">
            <span>{t('pendingJoker')}</span>
            <TileView tile={pending} selected={selected.includes(pending.id)} onClick={() => toggle(pending.id)} />
          </div>
        )}
        <div className="minerow">
        <Rack
          tiles={rackTiles}
          selected={selected}
          onToggle={toggle}
          fresh={myTurn ? game.turn.drawnIds : []}
          sort={<SortButtons t={t} mode={sortMode} setMode={setSortMode} />}
        />
        <div className="controls">
        <div className="actions">
          <span className="muted">{t('selected', { n: selected.length })}</span>
          <label className="check">
            <input type="checkbox" checked={jokersLow} onChange={(e) => setJokersLow(e.target.checked)} /> {t('jokersLow')}
          </label>
          <button disabled={!canPlay} onClick={makeMeld}>
            {t('makeMeld')}
          </button>
          {staged.length > 0 && (
            <>
              <button onClick={() => setStaged([])}>{t('cancel')}</button>
              <button className="primary" disabled={!canPlay} onClick={() => act(seat, { type: 'lay', melds: staged }) && setStaged([])}>
                {t('layMelds')}
              </button>
            </>
          )}
          {myTurn && game.turn.snapshot && (
            <button
              onClick={() => {
                act(seat, { type: 'resetTurn' });
                setSelected([]);
                setStaged([]);
              }}
            >
              {t('undoLays')}
            </button>
          )}
          <button
            className="primary"
            disabled={!canDiscard}
            onClick={() => {
              if (selected.length !== 1) return setError(t('needOne'));
              if (act(seat, { type: 'discard', tileId: selected[0]! })) reset();
            }}
          >
            {t('discard')}
          </button>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="foot">
          <span className="muted small">{t('jokerHint')}</span>
          <span className="spacer" />
          {askEnd ? (
            <span className="confirm">
              {t('agreeConfirm')}{' '}
              <button
                onClick={() => {
                  let g = game;
                  for (let s = 0; s < n; s++) {
                    const r = applyAction(g, s, { type: 'agreeToEnd', agree: true });
                    if (r.ok) g = r.state;
                  }
                  setAskEnd(false);
                  props.onChange(g);
                }}
              >
                {t('yes')}
              </button>{' '}
              <button onClick={() => setAskEnd(false)}>{t('cancel')}</button>
            </span>
          ) : (
            <button className="ghost small" onClick={() => setAskEnd(true)}>
              {t('agreeEnd')}
            </button>
          )}
        </div>
        </div>
        </div>
      </section>

      {rob && (
        <RobModal
          lang={lang}
          game={game}
          rob={rob}
          setRob={setRob}
          onConfirm={() => {
            if (act(seat, { type: 'rob', meldId: rob.meldId, add: rob.add, take: rob.take })) {
              setRob(null);
              setSelected([]);
            }
          }}
          error={error}
        />
      )}
    </main>
  );
}

function specTiles(spec: MeldSpec, pool: Tile[]): Tile[] {
  return spec.cells.map((c) => pool.find((x) => x.id === c.tileId)!).filter(Boolean);
}

function SortButtons(props: { t: (k: Key) => string; mode: SortMode; setMode: (m: SortMode) => void }) {
  return (
    <div className="sorticons">
      <button
        className={`icon ${props.mode === 'color' ? 'on' : ''}`}
        title={props.t('sortColor')}
        aria-label={props.t('sortColor')}
        onClick={() => props.setMode('color')}
      >
        <span className="dots">
          <i className="c-red" />
          <i className="c-blue" />
          <i className="c-yellow" />
          <i className="c-green" />
        </span>
      </button>
      <button
        className={`icon ${props.mode === 'number' ? 'on' : ''}`}
        title={props.t('sortNumber')}
        aria-label={props.t('sortNumber')}
        onClick={() => props.setMode('number')}
      >
        <span className="nums">123</span>
      </button>
    </div>
  );
}

function Rack(props: { tiles: Tile[]; selected: number[]; onToggle: (id: number) => void; fresh?: number[]; sort: React.ReactNode }) {
  return (
    <div className="rackwrap">
    <div className="rack">
      {props.tiles.map((x) => (
        <TileView
          key={x.id}
          tile={x}
          fresh={props.fresh?.includes(x.id)}
          selected={props.selected.includes(x.id)}
          onClick={() => props.onToggle(x.id)}
        />
      ))}
    </div>
    {props.sort}
    </div>
  );
}

function MeldView(props: { meld: Meld; onJoker?: (jokerId: number) => void; children?: React.ReactNode }) {
  const { meld } = props;
  const items: React.ReactNode[] = [];
  if (meld.kind === 'run') {
    meld.cells.forEach((c, i) => {
      const prev = meld.cells[i - 1];
      if (prev && c.pos !== prev.pos + 1) items.push(<span key={`g${i}`} className="gap">…</span>);
      items.push(
        <TileView
          key={c.tile.id}
          tile={c.tile}
          small
          standsFor={c.tile.joker ? { color: meld.color, value: c.pos === 14 ? 1 : c.pos } : undefined}
          onClick={c.tile.joker && props.onJoker ? () => props.onJoker!(c.tile.id) : undefined}
        />,
      );
    });
  } else {
    meld.cells.forEach((c) =>
      items.push(
        <TileView
          key={c.tile.id}
          tile={c.tile}
          small
          standsFor={c.tile.joker ? { color: c.color, value: meld.value } : undefined}
          onClick={c.tile.joker && props.onJoker ? () => props.onJoker!(c.tile.id) : undefined}
        />,
      ),
    );
  }
  return (
    <div className="meld">
      <div className="cells">{items}</div>
      <div className="meldfoot">
        <span className="muted">{meld.ownerPoints}</span>
        {props.children}
      </div>
    </div>
  );
}

function RobModal(props: {
  lang: Lang;
  game: GameState;
  rob: RobDialog;
  setRob: (r: RobDialog | null) => void;
  onConfirm: () => void;
  error: string | null;
}) {
  const { lang, game, rob } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const meld = game.melds.find((m) => m.id === rob.meldId)!;
  const { eligible, x } = useMemo(() => {
    if (meld.kind === 'run') {
      const pos = rob.add.pos!;
      const min = Math.min(meld.cells[0]!.pos, pos);
      const max = Math.max(meld.cells[meld.cells.length - 1]!.pos, pos);
      return {
        x: positionPoints(pos),
        eligible: meld.cells.filter((c) => !c.tile.joker && c.pos !== min && c.pos !== max).map((c) => ({ tile: c.tile, points: positionPoints(c.pos) })),
      };
    }
    const dup = game.round === 6 ? duplicatedColor(meld) : null;
    return {
      x: positionPoints(meld.value),
      eligible: meld.cells.filter((c) => !c.tile.joker && (!dup || c.color === dup)).map((c) => ({ tile: c.tile, points: positionPoints(meld.value) })),
    };
  }, [meld, rob.add, game.round]);
  const sum = eligible.filter((e) => rob.take.includes(e.tile.id)).reduce((a, e) => a + e.points, 0);

  return (
    <div className="modal">
      <div className="panel">
        <h2>{t('robTitle')}</h2>
        <MeldView meld={meld} />
        <div className="rack">
          {eligible.map((e) => (
            <TileView
              key={e.tile.id}
              tile={e.tile}
              selected={rob.take.includes(e.tile.id)}
              onClick={() =>
                props.setRob({ ...rob, take: rob.take.includes(e.tile.id) ? rob.take.filter((i) => i !== e.tile.id) : [...rob.take, e.tile.id] })
              }
            />
          ))}
        </div>
        <p>{t('robValue', { x, sum, rest: Math.max(0, x - sum) })}</p>
        {props.error && <p className="error">{props.error}</p>}
        <div className="actions">
          <button onClick={() => props.setRob(null)}>{t('cancel')}</button>
          <button className="primary" onClick={props.onConfirm}>
            {t('rob')}
          </button>
        </div>
      </div>
    </div>
  );
}

function Scores(props: { lang: Lang; names: string[]; game: GameState; onNext: () => void }) {
  const { lang, names, game } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const last = game.roundResults[game.roundResults.length - 1]!;
  const over = game.phase === 'matchOver';
  return (
    <main className="scores panel">
      <h1>{over ? t('matchOver') : t('roundOver')}</h1>
      <p>
        {t('round', { n: game.round })}:{' '}
        {last.winner !== null ? t('won', { name: names[last.winner]!, type: winName(lang, last.winType!) }) : t('noWinner')}
      </p>
      <table>
        <thead>
          <tr>
            <th />
            <th>{t('meldPts')}</th>
            <th>{t('stolenPts')}</th>
            <th>{t('rackPts')}</th>
            <th>{t('bonus')}</th>
            <th>{t('roundTotal')}</th>
            <th>{t('matchTotal')}</th>
          </tr>
        </thead>
        <tbody>
          {names.map((n, i) => {
            const s = last.scores[i]!;
            return (
              <tr key={i}>
                <th>{n}</th>
                <td>{s.meldPoints}</td>
                <td>{s.stolenPoints}</td>
                <td>{s.noMeld ? '–' : s.rackPoints ? `−${s.rackPoints}` : 0}</td>
                <td>{s.bonus}</td>
                <td>
                  <strong>{s.total}</strong>
                </td>
                <td>{game.totals[i]}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {over ? (
        <ol className="standings">
          {standings(game).map((r) => (
            <li key={r.seat}>
              {t('place', { n: r.place })}: {names[r.seat]} ({r.total})
            </li>
          ))}
        </ol>
      ) : (
        <button className="primary big" onClick={props.onNext}>
          {t('nextRound')}
        </button>
      )}
    </main>
  );
}
