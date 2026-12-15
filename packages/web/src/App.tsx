import { useEffect, useMemo, useState } from 'react';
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
} from '@faromi/engine';
import { type Key, type Lang, colorName, requirement, tr, translateError, winName } from './i18n';
import { TileView } from './TileView';

const STORE = 'faromi-hotseat-v1';

interface Saved {
  names: string[];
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
        <Game lang={lang} names={saved.names} game={saved.game} onChange={(game) => setSaved({ ...saved, game })} />
      ) : (
        <SetupScreen
          lang={lang}
          canContinue={!!saved}
          onContinue={() => setPlaying(true)}
          onStart={(names, settings) => {
            const game = createGame({ playerCount: names.length, settings, seed: Math.floor(Math.random() * 2 ** 31) });
            setSaved({ names, game });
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
  onStart: (names: string[], settings: Settings) => void;
}) {
  const { lang } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const [count, setCount] = useState(4);
  const [names, setNames] = useState(['', '', '', '']);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const finalNames = names.slice(0, count).map((n, i) => n.trim() || t('playerN', { n: i + 1 }));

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
          <input
            key={i}
            placeholder={t('playerN', { n: i + 1 })}
            value={names[i]}
            onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))}
          />
        ))}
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
      <button className="primary big" onClick={() => props.onStart(finalNames, settings)}>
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

function Game(props: { lang: Lang; names: string[]; game: GameState; onChange: (g: GameState) => void }) {
  const { lang, names, game } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const seat = activeSeat(game);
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
  const viewKey = seat === null ? null : `${game.round}-${game.phase}-${game.turnIndex}-${seat}`;
  const hidden = viewKey !== null && revealed !== viewKey;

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
      {names.map((n, i) => (
        <span key={i} className={`score ${i === seat ? 'me' : ''}`}>
          {n}: {game.totals[i]}
        </span>
      ))}
    </div>
  );

  if (game.phase === 'swap' && seat !== null && me) {
    return (
      <main className="game">
        {header}
        <section className="panel">
          <h2>
            {t('swapTitle')}: {names[seat]}
          </h2>
          <p>{t('swapHint')}</p>
          <Rack tiles={sortTiles(me.rack, sortMode)} selected={selected} onToggle={toggle} />
          <div className="actions">
            <SortButtons t={t} mode={sortMode} setMode={setSortMode} />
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
  const canDraw = !opening;
  const canMainDraw = canDraw && turn.mainDraw === null && !turn.tookFaceUp;
  const canTakeAdulap = !opening && turn.cycle >= 2 && !!game.faceUp && turn.mainDraw === null && !turn.tookFaceUp;
  const canPlay = turn.cycle >= 2 && !opening;
  const canRob = canPlay && me.firstMeldCycle !== null && me.firstMeldCycle < turn.cycle;
  const canDiscard = opening || drawn;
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
      <section className={`felt n${n}`}>
        {others.map((s) => (
          <div key={s} className={`opponent side-${sideOf(s)}`}>
            <div className="who">
              <strong>{names[s]}</strong>
              <span>{t('tiles', { n: game.players[s]!.rack.length })}</span>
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
          <div className="pile">
            <div className="label">{t('talon')}</div>
            <div className="talon">{game.talon.length}</div>
            <button disabled={!canMainDraw} onClick={() => act(seat, { type: 'draw', source: 'talon' })}>
              {t('drawTalon')}
            </button>
          </div>
          <div className="pile">
            <div className="label">{t('adulap')}</div>
            {game.faceUp ? <TileView tile={game.faceUp} /> : <div className="empty" />}
            <button disabled={!canTakeAdulap} onClick={() => act(seat, { type: 'takeFaceUp' })}>
              {t('takeAdulap')}
            </button>
          </div>
        </div>
        {Array.from({ length: n }, (_, s) => s).map((s) => {
          const ds = game.discards[s]!;
          const top = ds[ds.length - 1];
          const relation = s === seat ? 'dsOwn' : s === right ? 'dsRight' : 'dsOpposite';
          const canTake =
            !!top && !opening && (s === right ? canMainDraw : s !== seat && !game.turn.oppositeDraws.includes(s));
          return (
            <div key={s} className={`pile ds corner-${cornerOf(s)}`}>
              <div className="label">
                {t('dsOf', { name: names[s]! })} · {t(relation)}
              </div>
              {top ? <TileView tile={top} /> : <div className="empty" />}
              <span className="muted">{t('tiles', { n: ds.length })}</span>
              {s !== seat && (
                <button
                  disabled={!canTake}
                  onClick={() => act(seat, s === right ? { type: 'draw', source: 'right' } : { type: 'drawOpposite', ds: s })}
                >
                  {t('take')}
                </button>
              )}
            </div>
          );
        })}
        <div className="side-bottom me-label">
          <strong>{names[seat]}</strong>
        </div>
      </section>

      <section className="mine panel">
        <div className="who">
          <strong>{t('turnOf', { name: names[seat]! })}</strong>
          {stolenPts(seat) > 0 && <span className="muted">{t('stolen', { n: stolenPts(seat) })}</span>}
          {opening && <span className="hint">{t('openingHint')}</span>}
          {!opening && game.turn.cycle === 1 && <span className="hint">{t('firstCycleHint')}</span>}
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
        {pending && (
          <div className="pendingJoker">
            <span>{t('pendingJoker')}</span>
            <TileView tile={pending} selected={selected.includes(pending.id)} onClick={() => toggle(pending.id)} />
          </div>
        )}
        <h3>{t('rack')}</h3>
        <Rack tiles={rackTiles} selected={selected} onToggle={toggle} fresh={game.turn.drawnIds} />
        <div className="actions">
          <SortButtons t={t} mode={sortMode} setMode={setSortMode} />
          <span className="muted">{t('selected', { n: selected.length })}</span>
          <span className="spacer" />
          <label className="check">
            <input type="checkbox" checked={jokersLow} onChange={(e) => setJokersLow(e.target.checked)} /> {t('jokersLow')}
          </label>
          <button onClick={makeMeld}>{t('makeMeld')}</button>
          {staged.length > 0 && (
            <>
              <button onClick={() => setStaged([])}>{t('cancel')}</button>
              <button className="primary" disabled={!canPlay} onClick={() => act(seat, { type: 'lay', melds: staged }) && setStaged([])}>
                {t('layMelds')}
              </button>
            </>
          )}
          {game.turn.snapshot && (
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
        <p className="muted small">{t('jokerHint')}</p>
        <p>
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
        </p>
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
    <div className="seg">
      <button className={props.mode === 'color' ? 'on' : ''} onClick={() => props.setMode('color')}>
        {props.t('sortColor')}
      </button>
      <button className={props.mode === 'number' ? 'on' : ''} onClick={() => props.setMode('number')}>
        {props.t('sortNumber')}
      </button>
    </div>
  );
}

function Rack(props: { tiles: Tile[]; selected: number[]; onToggle: (id: number) => void; fresh?: number[] }) {
  return (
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
