import { useEffect, useMemo, useState } from 'react';
import {
  type Action,
  type CellSpec,
  type LogEntry,
  type Meld,
  type MeldSpec,
  type PlayerView,
  type RatingChange,
  type Tile,
  arrangeRun,
  arrangeSet,
  duplicatedColor,
  extensionCells,
  gameColors,
  positionPoints,
  rightDs,
  robCell,
  roundRules,
  standings,
} from '@faromi/engine';
import { type Key, type Lang, colorName, requirement, tr, translateError, winName } from './i18n';
import { TileView } from './TileView';

export type SortMode = 'color' | 'number';

interface RobDialog {
  meldId: number;
  add: CellSpec;
  tile: Tile;
  take: number[];
}

const COLOR_ORDER = ['red', 'blue', 'yellow', 'green', 'black'];

export function sortTiles(tiles: Tile[], mode: SortMode): Tile[] {
  const key = (x: Tile) =>
    mode === 'color' ? (x.joker ? 999 : COLOR_ORDER.indexOf(x.color) * 20 + x.value) : x.joker ? 999 : x.value * 10 + COLOR_ORDER.indexOf(x.color);
  return tiles.slice().sort((a, b) => key(a) - key(b) || a.id - b.id);
}

export function logLine(lang: Lang, names: string[], e: LogEntry): string {
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const tileName = (x: Tile) => (x.joker ? t('jokerName') : `${colorName(lang, x.color)} ${x.value}`);
  const name = names[e.seat] ?? '?';
  switch (e.kind) {
    case 'talon':
      return t('logTalon', { name });
    case 'take':
      return t('logTake', { name, tile: tileName(e.tile) });
    case 'adulap':
      return t('logAdulap', { name });
    case 'lay':
      return t('logLay', { name, n: e.n });
    case 'extend':
      return t('logExtend', { name });
    case 'rob':
      return t('logRob', { name, owner: names[e.owner] ?? '?' });
    case 'swapJoker':
      return t('logSwap', { name });
    case 'discard':
      return t('logDiscard', { name, tile: tileName(e.tile) });
  }
}

export interface TableProps {
  lang: Lang;
  names: string[];
  /** What the player at this screen may see. */
  view: PlayerView;
  /** Sends an action; resolves to an English error, or null when it was applied. */
  onAction: (action: Action) => Promise<string | null>;
  /** Newest first. */
  log: LogEntry[];
  isBot: (seat: number) => boolean;
  /** Online: who is connected right now. */
  connected?: boolean[];
  onNextRound: () => void;
  /** Online: names still to press "next round" after this player did. */
  waitingFor?: string[];
  /** Hot-seat: everyone at the screen agrees at once; online each player votes. */
  agreeAll?: () => void;
  /** Online: when the awaited player's time runs out (local clock), or null for no timer. */
  deadline?: number | null;
  /** Ranked match: rating changes once it has been rated. */
  ratings?: RatingChange[] | null;
  ranked?: boolean;
}

/** Time left, ticking every second. */
function Countdown(props: { deadline: number; lang: Lang }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((props.deadline - now) / 1000));
  const text = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return <span className={`clock ${left <= 15 ? 'low' : ''}`}>⏱ {tr(props.lang, 'timeLeft', { t: text })}</span>;
}

export function Table(props: TableProps) {
  const { lang, names, view } = props;
  const game = view;
  const seat = view.seat;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const myTurn = view.phase === 'play' && view.turn.seat === seat;
  const [selected, setSelected] = useState<number[]>([]);
  const [staged, setStaged] = useState<MeldSpec[]>([]);
  const [sortMode, setSortMode] = useState<SortMode>('color');
  const [jokersLow, setJokersLow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rob, setRob] = useState<RobDialog | null>(null);
  const [askEnd, setAskEnd] = useState(false);
  const colors = gameColors(view.settings);
  const rules = roundRules(view.round);

  function reset() {
    setSelected([]);
    setStaged([]);
    setError(null);
    setRob(null);
  }

  async function act(action: Action): Promise<boolean> {
    const err = await props.onAction(action);
    if (err) {
      setError(translateError(lang, err));
      return false;
    }
    setError(null);
    return true;
  }

  const stagedIds = staged.flatMap((m) => m.cells.map((c) => c.tileId));
  const pending = view.turn.pendingJoker;
  const pool: Tile[] = [...view.rack, ...(pending && myTurn ? [pending] : [])];
  const rackTiles = sortTiles(view.rack.filter((x) => !stagedIds.includes(x.id)), sortMode);
  const tileById = (id: number) => pool.find((x) => x.id === id);
  const selectedTiles = selected.map(tileById).filter((x): x is Tile => !!x);

  function toggle(id: number) {
    setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  }

  function makeMeld() {
    if (selectedTiles.length === 0) return setError(t('needSelect'));
    const spec = arrangeRun(selectedTiles, jokersLow) ?? (rules.setsAllowed ? arrangeSet(selectedTiles, colors, view.round) : null);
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

  async function extend(meld: Meld) {
    if (selectedTiles.length === 0) return setError(t('needSelect'));
    const cells = extensionCells(meld, selectedTiles, colors);
    if (!cells) return setError(t('notFit'));
    if (await act({ type: 'extend', meldId: meld.id, cells })) setSelected([]);
  }

  function startRob(meld: Meld) {
    if (selectedTiles.length !== 1) return setError(t('needOne'));
    const tile = selectedTiles[0]!;
    const add = robCell(meld, tile, colors, view.round);
    if (!add) return setError(t('notFit'));
    setRob({ meldId: meld.id, add, tile, take: [] });
    setError(null);
  }

  async function swapJoker(meld: Meld, jokerId: number) {
    if (selectedTiles.length !== 1) return setError(t('jokerHint'));
    if (await act({ type: 'swapJoker', meldId: meld.id, jokerId, tileId: selectedTiles[0]!.id })) setSelected([]);
  }

  if (view.phase === 'roundOver' || view.phase === 'matchOver') {
    return (
      <Scores lang={lang} names={names} view={view} onNext={props.onNextRound} waitingFor={props.waitingFor} ratings={props.ratings ?? null} deadline={props.deadline ?? null} />
    );
  }

  const dot = (s: number) =>
    props.connected && !props.isBot(s) ? <span className={`conn ${props.connected[s] ? 'on' : 'off'}`} title={props.connected[s] ? t('online') : t('offline')} /> : null;

  const header = (
    <div className="roundbar">
      <strong>{t('round', { n: game.round })}</strong>
      <span>{t('cycle', { n: game.turn.cycle })}</span>
      <span className="req">{requirement(lang, game.round)}</span>
      {props.ranked && <span className="tag">{t('ranked')}</span>}
      {props.deadline && <Countdown deadline={props.deadline} lang={lang} />}
      <span className="spacer" />
      {game.phase === 'play' && props.isBot(game.turn.seat) && <span className="hint">{t('thinking', { name: names[game.turn.seat]! })}</span>}
      {names.map((n, i) => (
        <span key={i} className={`score ${i === seat ? 'me' : ''}`}>
          {dot(i)}
          {n}: {game.totals[i]}
        </span>
      ))}
    </div>
  );

  if (view.phase === 'swap') {
    if (view.mySwapOffer !== null) {
      const waiting = names.filter((_, i) => !view.swapAnswered[i]);
      return (
        <main className="game">
          {header}
          <p className="muted">{t('waitingFor', { names: waiting.join(', ') })}</p>
        </main>
      );
    }
    return (
      <main className="game">
        {header}
        <section className="panel">
          <h2>
            {t('swapTitle')}: {names[seat]}
          </h2>
          <p>{t('swapHint')}</p>
          <Rack tiles={sortTiles(view.rack, sortMode)} selected={selected} onToggle={toggle} sort={<SortButtons t={t} mode={sortMode} setMode={setSortMode} />} />
          <div className="actions">
            <button className="primary" onClick={async () => (await act({ type: 'offerSwap', tileIds: selected })) && setSelected([])}>
              {selected.length ? t('offer', { n: selected.length }) : t('noSwap')}
            </button>
          </div>
          {error && <p className="error">{error}</p>}
        </section>
      </main>
    );
  }

  const n = game.playerCount;
  const right = rightDs(game, seat);
  const opening = game.turnIndex === 0;
  const received = view.mySwapReceived.map((id) => view.rack.find((x) => x.id === id)).filter((x): x is Tile => !!x);
  const others = Array.from({ length: n - 1 }, (_, k) => (seat + 1 + k) % n);
  const meldsOf = (s: number) => game.melds.filter((m) => m.owner === s);
  const turn = game.turn;
  const drawn = turn.mainDraw !== null || turn.oppositeDraws.length > 0 || turn.tookFaceUp;
  const canDraw = myTurn && !opening;
  const canMainDraw = canDraw && turn.mainDraw === null && !turn.tookFaceUp;
  const canTakeAdulap = myTurn && !opening && turn.cycle >= 2 && !!game.faceUp && turn.mainDraw === null && !turn.tookFaceUp;
  const canPlay = myTurn && turn.cycle >= 2 && !opening;
  const myFirst = view.firstMeldCycle[seat];
  const canRob = canPlay && myFirst !== null && myFirst !== undefined && myFirst < turn.cycle;
  const canDiscard = myTurn && (opening || drawn);
  // Seats around the table, clockwise from the viewer at the bottom: left, top, right.
  const sides: Record<number, string[]> = { 2: ['bottom', 'top'], 3: ['bottom', 'left', 'right'], 4: ['bottom', 'left', 'top', 'right'] };
  const sideOf = (s: number) => sides[n]![(s - seat + n) % n]!;
  // Each player's DS lies in the corner on their left.
  const corners: Record<string, string> = { bottom: 'bl', left: 'tl', top: 'tr', right: 'br' };
  const cornerOf = (s: number) => corners[sideOf(s)]!;
  const stolenPts = (s: number) => view.stolen[s]!.reduce((a, x) => a + x.points, 0) + view.substitutePoints[s]!;
  const iAgreed = view.agreesToEnd[seat];
  const agreed = names.filter((_, i) => view.agreesToEnd[i]);

  return (
    <main className="game">
      {header}
      {props.log.length > 0 && (
        <ul className="log">
          {props.log.slice(0, 4).map((e, i) => (
            <li key={i} className={i === 0 ? 'latest' : ''}>
              {logLine(lang, names, e)}
            </li>
          ))}
        </ul>
      )}
      <section className={`felt n${n}`}>
        {others.map((s) => (
          <div key={s} className={`opponent side-${sideOf(s)}`}>
            <div className="who">
              {dot(s)}
              <strong>{names[s]}</strong>
              {s === game.dealer && <span className="tag">{t('dealer')}</span>}
              {game.turn.seat === s && <span className="tag turn">{t('onTurn')}</span>}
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
            const top = ds.top;
            const relation = s === seat ? 'dsOwn' : s === right ? 'dsRight' : 'dsOpposite';
            const canTake = !!top && canDraw && (s === right ? canMainDraw : s !== seat && !game.turn.oppositeDraws.includes(s));
            const take = () => act(s === right ? { type: 'draw', source: 'right' } : { type: 'drawOpposite', ds: s });
            const title = `${t('dsOf', { name: names[s]! })} · ${t(relation)} · ${t('tiles', { n: ds.count })}`;
            return (
              <div key={s} className={`ds corner-${cornerOf(s)} ${s === seat ? 'own' : canTake ? 'can' : 'cannot'}`} title={title}>
                <div className="stack">{top ? <TileView tile={top} onClick={canTake ? take : undefined} /> : <div className="empty" />}</div>
              </div>
            );
          })}
          <div className={`pile talonpile ${canMainDraw ? 'can' : 'cannot'}`} title={t('drawTalon')}>
            <button className="talon" disabled={!canMainDraw} onClick={() => act({ type: 'draw', source: 'talon' })}>
              {game.talonCount}
            </button>
            <div className="label">{t('talon')}</div>
          </div>
          <div className={`pile ${canTakeAdulap ? 'can' : 'cannot'}`} title={t('takeAdulap')}>
            {game.faceUp ? <TileView tile={game.faceUp} onClick={canTakeAdulap ? () => act({ type: 'takeFaceUp' }) : undefined} /> : <div className="empty" />}
            <div className="label">{t('adulap')}</div>
          </div>
        </div>
        <div className="opponent side-bottom">
          <div className="who">
            <strong className="me-label">{names[seat]}</strong>
            <span>{myTurn ? t('yourTurn') : t('turnOf', { name: names[game.turn.seat]! })}</span>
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
        {pending && myTurn && (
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
              <label className="check">
                <input type="checkbox" checked={jokersLow} onChange={(e) => setJokersLow(e.target.checked)} /> {t('jokersLow')}
              </label>
              <button disabled={!canPlay} onClick={makeMeld}>
                {t('makeMeld')}
              </button>
              {staged.length > 0 && (
                <>
                  <button onClick={() => setStaged([])}>{t('cancel')}</button>
                  <button className="primary" disabled={!canPlay} onClick={async () => (await act({ type: 'lay', melds: staged })) && setStaged([])}>
                    {t('layMelds')}
                  </button>
                </>
              )}
              {myTurn && view.canUndo && (
                <button
                  onClick={() => {
                    void act({ type: 'resetTurn' });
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
                onClick={async () => {
                  if (selected.length !== 1) return setError(t('needOne'));
                  if (await act({ type: 'discard', tileId: selected[0]! })) reset();
                }}
              >
                {t('discard')}
              </button>
            </div>
            {error && <p className="error">{error}</p>}
            <div className="foot">
              <span className="muted small">{t('jokerHint')}</span>
              {agreed.length > 0 && !props.agreeAll && <span className="hint small">{t('agreedSoFar', { names: agreed.join(', ') })}</span>}
              {iAgreed && !props.agreeAll ? (
                <button className="ghost small" onClick={() => act({ type: 'agreeToEnd', agree: false })}>
                  {t('withdrawAgree')}
                </button>
              ) : askEnd ? (
                <span className="confirm">
                  {t('agreeConfirm')}{' '}
                  <button
                    onClick={() => {
                      setAskEnd(false);
                      if (props.agreeAll) props.agreeAll();
                      else void act({ type: 'agreeToEnd', agree: true });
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
          view={view}
          rob={rob}
          setRob={setRob}
          onConfirm={async () => {
            if (await act({ type: 'rob', meldId: rob.meldId, add: rob.add, take: rob.take })) {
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
    {props.sort}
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
  view: PlayerView;
  rob: RobDialog;
  setRob: (r: RobDialog | null) => void;
  onConfirm: () => void;
  error: string | null;
}) {
  const { lang, view, rob } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const meld = view.melds.find((m) => m.id === rob.meldId)!;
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
    const dup = view.round === 6 ? duplicatedColor(meld) : null;
    return {
      x: positionPoints(meld.value),
      eligible: meld.cells.filter((c) => !c.tile.joker && (!dup || c.color === dup)).map((c) => ({ tile: c.tile, points: positionPoints(meld.value) })),
    };
  }, [meld, rob.add, view.round]);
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

function Scores(props: {
  lang: Lang;
  names: string[];
  view: PlayerView;
  onNext: () => void;
  waitingFor?: string[];
  ratings: RatingChange[] | null;
  deadline: number | null;
}) {
  const { lang, names, view: game } = props;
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
        <ul className="standings">
          {standings(game).map((r) => (
            <li key={r.seat}>
              {t('place', { n: r.place })}: {names[r.seat]} ({r.total})
              {props.ratings?.[r.seat] && props.ratings[r.seat]!.before !== props.ratings[r.seat]!.after && (
                <span className="muted small">
                  {' '}
                  ·{' '}
                  {t('ratingChange', {
                    before: props.ratings[r.seat]!.before,
                    after: props.ratings[r.seat]!.after,
                    diff: `${props.ratings[r.seat]!.after >= props.ratings[r.seat]!.before ? '+' : ''}${props.ratings[r.seat]!.after - props.ratings[r.seat]!.before}`,
                  })}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="actions">
          <button className="primary big" disabled={!!props.waitingFor} onClick={props.onNext}>
            {t('nextRound')}
          </button>
          {props.waitingFor && <span className="muted">{t('waitingFor', { names: props.waitingFor.join(', ') })}</span>}
          {props.deadline && <Countdown deadline={props.deadline} lang={lang} />}
        </div>
      )}
    </main>
  );
}
