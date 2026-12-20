import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type Action,
  type Color,
  type RoundNumber,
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
import { PlayerIcon } from './Icons';
import { Slot } from './Slots';
import { type Corner, type Glow, Scene3D, type Side } from './three/Scene3D';
import { TileView } from './TileView';
import { useFlip } from './flip';
import { Celebration } from './Celebration';
import { setSoundOn, soundOn } from './sound';
import { useTableFx } from './tableFx';
import { type AchContext, botIdByName, checkRack, checkRoundEnd, eligible, markHint, unlockNow } from './achievements';
import { type Highlight, matchHighlights } from './matchHighlights';
import { type Slots, layoutRack, placeTiles } from './rackLayout';
import { clothOf, rackOf, useLook } from './look';
import { shareCard } from './shareCard';
import { LookWindow } from './LookWindow';
import { type TipId, TipBar } from './Tips';
import { type Hint, type Reaction, HintBar, ReactButton, ReactionLayer, hintFor } from './Social';

export type SortMode = 'color' | 'number';

const VIEW_STORE = 'faromi-view';
const RACK_STORE = 'faromi-rack-v1';

/** Swap notes already shown, by round and tiles: kept across table remounts and page reloads. */
const NOTES_STORE = 'faromi-swap-notes';
const receivedNotes = {
  has(key: string): boolean {
    try {
      return (JSON.parse(sessionStorage.getItem(NOTES_STORE) ?? '[]') as string[]).includes(key);
    } catch {
      return false;
    }
  },
  add(key: string): void {
    try {
      const all = JSON.parse(sessionStorage.getItem(NOTES_STORE) ?? '[]') as string[];
      sessionStorage.setItem(NOTES_STORE, JSON.stringify([...all, key].slice(-20)));
    } catch {
      /* private mode: the note may show again, nothing worse */
    }
  },
};
/** Columns of the rack grid: 11 like the real rack, 8 on phones (the same breakpoint as the CSS). */
function useRackCols(): number {
  const q = '(max-width: 760px)';
  const [narrow, setNarrow] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow ? 10 : 11;
}

/** A tile being dragged from the rack: where the pointer is, and the drop target under it. */
interface DragState {
  ids: number[];
  /** The discard stack the tile is dragged from (not from the rack). */
  fromDs?: number;
  x: number;
  y: number;
  target: string | null;
  /** Where the pointer holds the grabbed tile, so the group keeps its place under the pointer. */
  grab: { index: number; dx: number; dy: number; w: number; h: number };
}

const COLOR_ORDER = ['red', 'blue', 'yellow', 'green', 'black'];

export function sortTiles(tiles: Tile[], mode: SortMode): Tile[] {
  const key = (x: Tile) =>
    mode === 'color' ? (x.joker ? 999 : COLOR_ORDER.indexOf(x.color) * 20 + x.value) : x.joker ? 999 : x.value * 10 + COLOR_ORDER.indexOf(x.color);
  return tiles.slice().sort((a, b) => key(a) - key(b) || a.id - b.id);
}

export function logLine(lang: Lang, names: string[], e: LogEntry, fourth: 'green' | 'black' = 'green'): string {
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const tileName = (x: Tile) => (x.joker ? t('jokerName') : `${colorName(lang, x.color === 'green' || x.color === 'black' ? fourth : x.color)} ${x.value}`);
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
    case 'reshuffle':
      return t('logReshuffle');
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
  /** Leaves the finished match for the start page. */
  onMenu?: () => void;
  /** Online: names still to press "next round" after this player did. */
  waitingFor?: string[];
  /** Hot-seat: everyone at the screen agrees at once; online each player votes. */
  agreeAll?: () => void;
  /** Online: when the awaited player's time runs out (local clock), or null for no timer. */
  deadline?: number | null;
  /** Ranked match: rating changes once it has been rated. */
  ratings?: RatingChange[] | null;
  ranked?: boolean;
  /** After the match: start a rematch (on this device) or ask for one (online, want=false takes it back). */
  onRematch?: (want: boolean) => void;
  /** Online: whether this player asked, who else asked, and who is still missing. */
  rematch?: RematchState;
  /** Online: reactions on screen now, and sending one. */
  reactions?: Reaction[];
  onReact?: (emoji: string) => void;
}

export interface RematchState {
  asked: boolean;
  others: string[];
  waiting: string[];
  /** Ranked table where someone left: no rematch possible. */
  blocked: boolean;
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
  /** Where the last drag was let go, while its drop is handled. */
  const lastPoint = useRef<{ x: number; y: number } | null>(null);
  const grabIndex = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [askEnd, setAskEnd] = useState(false);
  const { look, setLook } = useLook();
  const [lookOpen, setLookOpen] = useState(false);
  const closeLook = useCallback(() => setLookOpen(false), []);
  const [hint, setHint] = useState<Hint | 'none' | null>(null);
  // A hint is for this moment only: any change at the table takes it away.
  useEffect(() => setHint(null), [view]);
  const ended = view.phase === 'roundOver' || view.phase === 'matchOver';
  // The result window opens on its own at the end of each round; closing it shows the final table.
  const resultKey = `${view.round}-${view.phase}`;
  const [resultHidden, setResultHidden] = useState<string | null>(null);
  const showResult = ended && resultHidden !== resultKey;
  const [mode, setModeState] = useState<'2d' | '3d'>(() => (localStorage.getItem(VIEW_STORE) === '2d' ? '2d' : '3d'));
  const setMode = (m: '2d' | '3d') => {
    setModeState(m);
    try {
      localStorage.setItem(VIEW_STORE, m);
    } catch {
      /* storage not available */
    }
  };
  const pick3d = useRef<((x: number, y: number) => string[]) | null>(null);
  const sceneRef = useRef<HTMLElement | null>(null);
  const canTakeRef = useRef<(s: number) => boolean>(() => false);
  const viewRef = useRef(view);
  viewRef.current = view;
  // Phones: a finger on the 3D table scrolls the page (Dave, 2026-12-19), except when it starts on a
  // discard stack's top tile that can be taken: then it drags that tile, as before.
  useEffect(() => {
    const el = sceneRef.current;
    if (!el) return;
    // Only the moves are stopped, not the touch itself: stopping the touchstart also cancelled
    // the tap, so a single tap no longer took the tile (Dave, 2026-12-19).
    let onDs = false;
    const onStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      onDs = false;
      if (!touch || e.touches.length > 1) return;
      const keys = pick3d.current?.(touch.clientX, touch.clientY) ?? [];
      const tile = keys.find((k) => k.startsWith('tile:'));
      const id = tile ? Number(tile.slice(5)) : NaN;
      const dsKey = keys.find((k) => /^atds:\d+$/.test(k));
      const ds = dsKey ? Number(dsKey.slice(5)) : viewRef.current.discards.findIndex((d) => d.top?.id === id);
      onDs = ds >= 0 && canTakeRef.current(ds);
    };
    const onMove = (e: TouchEvent) => {
      if (onDs && e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
    };
  }, [mode]);
  /** A discard waiting while staged melds are not laid down yet. */
  const [askDiscard, setAskDiscard] = useState<Tile | null>(null);
  const colors = gameColors(view.settings);
  const rules = roundRules(view.round);

  function reset() {
    setSelected([]);
    setStaged([]);
    setError(null);
  }

  async function act(action: Action): Promise<boolean> {
    const err = await props.onAction(action);
    // Csabicsere: trying to slip a tile that is not a duplicate into the secret swap (Dave's friend Csabi).
    if (err && action.type === 'offerSwap' && /pair you hold twice|Only duplicate/.test(err) && eligible(achCtx)) unlockNow('csabi');
    if (err) {
      setError(translateError(lang, err));
      return false;
    }
    setError(null);
    return true;
  }

  const stagedIds = staged.flatMap((m) => m.cells.map((c) => c.tileId));
  // Jokers taken by a swap this turn are on the rack and must be laid before the discard.
  const swappedOnRack = myTurn ? view.rack.filter((x) => (view.turn.swappedJokers ?? []).includes(x.id)) : [];
  const pool: Tile[] = view.rack;
  const rackTiles = sortTiles(view.rack.filter((x) => !stagedIds.includes(x.id)), sortMode);
  // The player's own arrangement of the rack (drag a tile to any place), kept through a reload.
  // One arrangement per deal: tile ids repeat in every deal, so an arrangement saved in another
  // game must not be used (it scattered the new rack: Dave, 2026-12-18).
  const dealKey = view.dealId ?? `${game.dealer}-${game.totals.join(',')}`;
  const rackKey = `${view.round}-${seat}-${dealKey}`;
  const [slots, setSlotsState] = useState<Slots>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(RACK_STORE) ?? 'null') as { key: string; slots: Slots } | null;
      return saved?.key === rackKey ? saved.slots : {};
    } catch {
      return {};
    }
  });
  const setSlots = (s: Slots) => {
    setSlotsState(s);
    try {
      localStorage.setItem(RACK_STORE, JSON.stringify({ key: rackKey, slots: s }));
    } catch {
      /* not remembered */
    }
  };
  const rackCols = useRackCols();
  const rackCells = layoutRack(rackTiles, slots, rackCols);
  const rackCellsRef = useRef(rackCells);
  rackCellsRef.current = rackCells;
  const tileById = (id: number) => pool.find((x) => x.id === id) ?? view.discards.map((d) => d.top).find((x) => x?.id === id) ?? undefined;
  const selectedTiles = selected.map(tileById).filter((x): x is Tile => !!x);

  function toggle(id: number) {
    if (justDragged.current) return;
    setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  }

  /** The meld these tiles make in this round, or the error to show. */
  function meldOf(tiles: Tile[]): MeldSpec | string {
    if (tiles.length === 0) return t('needSelect');
    const spec = arrangeRun(tiles) ?? (rules.setsAllowed ? arrangeSet(tiles, colors, view.round) : null);
    if (!spec) return t('notMeld');
    if (spec.kind === 'run' && spec.cells.length < rules.minRun) return translateError(lang, `A run needs at least ${rules.minRun} tiles in this round.`);
    if (spec.kind === 'set' && spec.cells.length < rules.minSet) return translateError(lang, `A set needs ${rules.minSet} tiles in this round.`);
    return spec;
  }

  function makeMeld(tiles: Tile[] = selectedTiles) {
    const spec = meldOf(tiles);
    if (typeof spec === 'string') return setError(spec);
    setStaged([...staged, spec]);
    setSelected(selected.filter((id) => !tiles.some((x) => x.id === id)));
    setError(null);
  }

  async function extend(meld: Meld, tiles: Tile[] = selectedTiles, preferLow = false) {
    if (tiles.length === 0) return setError(t('needSelect'));
    const cells = extensionCells(meld, tiles, colors, preferLow, view.round);
    if (!cells) return setError(t('notFit'));
    if (await act({ type: 'extend', meldId: meld.id, cells })) setSelected([]);
  }

  /** Robbery, done for the player: the tiles taken are the ones worth the most points allowed. */
  async function startRob(meld: Meld, tiles: Tile[] = selectedTiles) {
    if (tiles.length === 0) return setError(t('needSelect'));
    // Several tiles rob one after another, in an order where each one fits (Dave, 2026-12-17).
    const plan = robPlan(meld, tiles, colors, view.round);
    if (!plan) return setError(t('notFit'));
    for (const step of plan) if (!(await act({ type: 'rob', meldId: meld.id, add: step.add, take: step.take }))) return;
    setSelected([]);
  }

  async function swapJoker(meld: Meld, jokerId: number, tiles: Tile[] = selectedTiles) {
    if (tiles.length !== 1) return setError(t('jokerHint'));
    if (await act({ type: 'swapJoker', meldId: meld.id, jokerId, tileId: tiles[0]!.id })) setSelected([]);
  }

  async function discard(tiles: Tile[] = selectedTiles, sure = false) {
    if (tiles.length !== 1) return setError(t('needOne'));
    if (staged.length > 0 && !sure) return setAskDiscard(tiles[0]!);
    if (await act({ type: 'discard', tileId: tiles[0]!.id })) reset();
  }

  async function layStaged(): Promise<boolean> {
    if (!(await act({ type: 'lay', melds: staged }))) return false;
    setStaged([]);
    return true;
  }

  /** Whether another player's meld can be robbed at all this round (sets only in rounds 2 and 6). */
  function robbable(m: Meld): boolean {
    if (m.kind === 'run') return true;
    if (view.round === 2) return m.cells.length < 4;
    if (view.round === 6) {
      const dup = duplicatedColor(m);
      return !!dup && m.cells.some((c) => !c.tile.joker && c.color === dup);
    }
    return false;
  }

  /** Whether one's own meld can still grow (no adding to sets in round 4). */
  function addable(m: Meld): boolean {
    if (m.kind === 'run') return m.cells.length < 14;
    return view.round !== 4 && m.cells.length < (view.round === 6 ? 5 : colors.length);
  }

  // Drag and drop: press a rack tile and move it. A selected tile carries the whole selection with it.
  // Drop targets carry a data-drop key: "discard", "table" (a new meld), "meld:<id>" or "joker:<meldId>:<jokerId>".
  const [drag, setDrag] = useState<DragState | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  useFlip(rootRef, `${game.round}-${mode}`);
  const { celebrate, burst } = useTableFx(view);
  // Achievements: the player at this screen (online: always; on this device: only with one person).
  const achCtx: AchContext = { seat: view.seat, bots: names.map((n, i) => (props.isBot(i) ? botIdByName(n) : null)), online: !!props.connected };
  useEffect(() => {
    if (view.phase === 'play') checkRack(view, achCtx);
    if (view.phase === 'roundOver' || view.phase === 'matchOver') checkRoundEnd(view, achCtx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  const rematch =
    props.onRematch &&
    ((want: boolean) => {
      props.onRematch!(want);
      if (want && eligible(achCtx)) unlockNow('rematch');
    });
  const [hiddenBurst, setHiddenBurst] = useState(0);
  const [sound, setSound] = useState(soundOn);
  const press = useRef<{ id: number; x: number; y: number; ids: number[] | null } | null>(null);
  const justDragged = useRef(false);
  const dropRef = useRef<(target: string, ids: number[], fromDs?: number) => void>(() => {});
  const canDropRef = useRef<(target: string, ids: number[], fromDs?: number) => boolean>(() => false);
  /** A drop waiting for a tile taken from a discard stack to arrive on the rack. */
  const pendingDrop = useRef<{ key: string; ids: number[] } | null>(null);

  /** Whether the top tile of another player's discard stack can be taken now. */
  canTakeRef.current = (s: number) => canTakeFrom(s);
  function canTakeFrom(s: number): boolean {
    if (view.phase !== 'play' || !myTurn || view.turnIndex === 0 || s === seat || !view.discards[s]?.top) return false;
    const turn = view.turn;
    if (s === rightDs(view, seat)) return turn.mainDraw === null && !turn.tookFaceUp;
    return !turn.oppositeDraws.includes(s);
  }

  function takeAction(s: number): Action {
    return s === rightDs(view, seat) ? { type: 'draw', source: 'right' } : { type: 'drawOpposite', ds: s };
  }

  /** Takes a discard stack's top tile, then does with it what the drop asked (or just keeps it). */
  async function dropFromDs(s: number, key: string, ids: number[]) {
    // Set before taking: the new view (and the effect below) may come before act() returns.
    pendingDrop.current = key === 'rack' ? null : { key, ids };
    // A tile dropped on a rack place: the rack's cells change when it arrives, so place it then.
    if (!(await act(takeAction(s)))) pendingDrop.current = null;
  }

  useEffect(() => {
    const p = pendingDrop.current;
    if (p && p.ids.every((id) => view.rack.some((x) => x.id === id))) {
      pendingDrop.current = null;
      dropRef.current(p.key, p.ids);
    }
  }, [view]);

  function canDrop(target: string, ids: number[], fromDs?: number): boolean {
    // Rearranging your own rack is always allowed; a tile from a discard stack is taken first.
    if (target.startsWith('slot:')) {
      if (fromDs !== undefined) return view.phase === 'play' && myTurn && canTakeFrom(fromDs);
      return ids.every((id) => view.rack.some((x) => x.id === id));
    }
    if (view.phase !== 'play' || !myTurn) return false;
    if (fromDs !== undefined) {
      // A tile dragged from a discard stack: it is taken first, so drawing is done by then.
      if (!canTakeFrom(fromDs)) return false;
      if (target === 'rack' || target === 'discard') return true;
    } else if (target === 'rack') return false;
    const turn = view.turn;
    const opening = view.turnIndex === 0;
    const drawn = turn.mainDraw !== null || turn.oppositeDraws.length > 0 || turn.tookFaceUp;
    const play = turn.cycle >= 2 && !opening;
    const first = view.firstMeldCycle[seat];
    const robOk = play && first !== null && first !== undefined && first < turn.cycle;
    const [kind, a] = target.split(':');
    if (kind === 'discard') return (opening || drawn) && ids.length === 1 && swappedOnRack.length === 0;
    const tiles = ids.map(tileById).filter((x): x is Tile => !!x);
    if (kind === 'table') return play && typeof meldOf(tiles) !== 'string';
    if (kind === 'joker') {
      const meld = view.melds.find((m) => m.id === Number(a));
      return robOk && tiles.length === 1 && !!meld && jokerFits(meld, Number(target.split(':')[2]), tiles[0]!, view.round);
    }
    if (kind === 'meld') {
      const meld = view.melds.find((m) => m.id === Number(a));
      if (!meld) return false;
      if (meld.owner === seat) return play && addable(meld) && !!extensionCells(meld, tiles, colors, false, view.round);
      return robOk && tiles.length > 0 && robbable(meld) && !!robPlan(meld, tiles, colors, view.round);
    }
    return false;
  }

  function onDrop(target: string, ids: number[], fromDs?: number) {
    if (fromDs !== undefined) return void dropFromDs(fromDs, target, ids);
    const tiles = ids.map(tileById).filter((x): x is Tile => !!x);
    const [kind, a, b] = target.split(':');
    const meld = view.melds.find((m) => m.id === Number(a));
    if (kind === 'slot') {
      // The grabbed tile lands on the place under the pointer; the others keep their order around it.
      const at = Math.max(0, Number(a) - grabIndex.current);
      grabIndex.current = 0;
      return setSlots(placeTiles(rackCellsRef.current, ids, at));
    }
    if (kind === 'discard') void discard(tiles);
    else if (kind === 'table') makeMeld(tiles);
    else if (kind === 'joker' && meld) void swapJoker(meld, Number(b), tiles);
    else if (kind === 'meld' && meld) {
      if (meld.owner === seat) void extend(meld, tiles, lowEndUnder(meld));
      else startRob(meld, tiles);
    }
  }
  dropRef.current = onDrop;

  /**
   * A joker dropped on a run goes to the end it was dropped near: on the left half it goes before
   * the first tile (Dave, 2026-12-17). Elsewhere it goes after the last.
   */
  function lowEndUnder(meld: Meld): boolean {
    const pt = lastPoint.current;
    if (meld.kind !== 'run' || !pt) return false;
    let id: number | null = null;
    const hit = document.elementFromPoint(pt.x, pt.y);
    if (hit?.closest('.scene3d canvas') && pick3d.current) {
      const k = pick3d.current(pt.x, pt.y).find((x) => x.startsWith('tile:'));
      if (k) id = Number(k.slice(5));
    } else {
      // 2D: meld tiles don't take pointer events, so go by which half of the meld's tiles it is over.
      const cells = document.querySelector(`[data-drop="meld:${meld.id}"] .cells`);
      if (!cells) return false;
      const r = cells.getBoundingClientRect();
      return pt.x < r.left + r.width / 2;
    }
    const cell = meld.cells.find((c) => c.tile.id === id);
    if (!cell) return false;
    return cell.pos <= (meld.cells[0]!.pos + meld.cells[meld.cells.length - 1]!.pos) / 2;
  }
  canDropRef.current = canDrop;

  function startPress(id: number, e: { button: number; clientX: number; clientY: number }, fromDs?: number) {
    if (e.button !== 0) return;
    const order = (x: number) => {
      const i = rackCellsRef.current.findIndex((c) => c?.id === x);
      return i < 0 ? 999 : i;
    };
    // A group goes in rack order, held at the tile that was grabbed (Dave, 2026-12-18).
    const ids =
      fromDs !== undefined
        ? [id]
        : selected.includes(id)
          ? selected.filter((x) => pool.some((p) => p.id === x)).sort((a, b) => order(a) - order(b))
          : [id];
    const el = fromDs === undefined ? document.querySelector(`.mine .rack [data-tile="${id}"]`) : null;
    const r = el?.getBoundingClientRect();
    const grab = r
      ? { index: ids.indexOf(id), dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height }
      : { index: 0, dx: 24, dy: 32, w: 48, h: 64 };
    grabIndex.current = grab.index;
    press.current = { id, x: e.clientX, y: e.clientY, ids: null };
    const targetAt = (x: number, y: number) => {
      const hit = document.elementFromPoint(x, y);
      if (hit?.closest('.scene3d canvas') && pick3d.current) return pick3d.current(x, y).find((k) => canDropRef.current(k, ids, fromDs)) ?? null;
      const el = hit?.closest('[data-drop]');
      const key = el?.getAttribute('data-drop') ?? null;
      return key && canDropRef.current(key, ids, fromDs) ? key : null;
    };
    // Near the top or bottom edge the page scrolls, so a tile can reach melds off screen (phones).
    let last = { x: e.clientX, y: e.clientY };
    const scroller = setInterval(() => {
      if (!press.current?.ids) return;
      const edge = 70;
      const dy = last.y < edge ? -(edge - last.y) / 3 : last.y > innerHeight - edge ? (last.y - innerHeight + edge) / 3 : 0;
      if (!dy) return;
      scrollBy(0, dy);
      setDrag({ ids, fromDs, x: last.x, y: last.y, target: targetAt(last.x, last.y), grab });
    }, 30);
    const move = (ev: PointerEvent) => {
      const p = press.current;
      if (!p) return;
      last = { x: ev.clientX, y: ev.clientY };
      if (!p.ids) {
        if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < 6) return;
        p.ids = ids;
      }
      ev.preventDefault();
      setDrag({ ids, fromDs, x: ev.clientX, y: ev.clientY, target: targetAt(ev.clientX, ev.clientY), grab });
    };
    const up = (ev: PointerEvent) => {
      clearInterval(scroller);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      const p = press.current;
      press.current = null;
      if (!p?.ids) return;
      // The click that follows the drag must not toggle the tile.
      justDragged.current = true;
      setTimeout(() => (justDragged.current = false), 0);
      setDrag(null);
      const key = targetAt(ev.clientX, ev.clientY);
      lastPoint.current = { x: ev.clientX, y: ev.clientY };
      if (key) dropRef.current(key, p.ids, fromDs);
      lastPoint.current = null;
    };
    const cancel = () => {
      clearInterval(scroller);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      press.current = null;
      setDrag(null);
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  }

  /**
   * Box selection: press on an empty place of the rack and draw a box over tiles (Dave, 2026-12-17).
   * With Shift or Ctrl the boxed tiles are added to the selection.
   */
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const boxEnded = useRef(false);
  function startBox(e: React.PointerEvent) {
    if (e.button !== 0) return;
    const base = e.shiftKey || e.ctrlKey || e.metaKey ? selected : [];
    const x0 = e.clientX, y0 = e.clientY;
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      moved = true;
      ev.preventDefault();
      const r = { left: Math.min(x0, ev.clientX), right: Math.max(x0, ev.clientX), top: Math.min(y0, ev.clientY), bottom: Math.max(y0, ev.clientY) };
      const hit: number[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('.mine .rack [data-tile]')) {
        const b = el.getBoundingClientRect();
        if (b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom) hit.push(Number(el.dataset.tile));
      }
      setSelected([...new Set([...base, ...hit])]);
      setBox({ x0, y0, x1: ev.clientX, y1: ev.clientY });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setBox(null);
      // The click that ends the box must not drop the selection (the next press clears this).
      boxEnded.current = moved;
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  // A click anywhere that is not a tile, a button or a place the selection can go drops the selection.
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  useEffect(() => {
    const onDown = () => (boxEnded.current = false);
    const onClick = (e: MouseEvent) => {
      if (boxEnded.current) return void (boxEnded.current = false);
      if (justDragged.current || selectedRef.current.length === 0) return;
      const el = e.target as Element | null;
      if (!el?.closest || el.closest('[data-tile], button, input, select, label, a, .modal, canvas, .seg')) return;
      const key = el.closest('[data-drop]')?.getAttribute('data-drop');
      if (key && !key.startsWith('slot:') && key !== 'rack' && canDropRef.current(key, selectedRef.current)) return;
      setSelected([]);
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('click', onClick);
    };
  }, []);

  /** Classes for a drop target while a tile is dragged. */
  const dropCls = (key: string) => {
    if (drag) {
      if (key.startsWith('slot:')) return drag.target === key ? 'drop-over' : '';
      return drag.target === key ? 'drop-over' : canDrop(key, drag.ids, drag.fromDs) ? 'drop-ok' : '';
    }
    if (key.startsWith('slot:')) return '';
    // With tiles selected (no drag), melds and jokers they fit are outlined and can be clicked.
    if (selected.length > 0 && !key.startsWith('discard') && key !== 'table' && key !== 'rack' && canDrop(key, selected)) return 'drop-ok sel';
    return '';
  };

  const icon = (s: number) => <PlayerIcon bot={props.isBot(s)} title={props.isBot(s) ? t('bot') : t('human')} />;
  const dot = (s: number) =>
    props.connected && !props.isBot(s) ? <span className={`conn ${props.connected[s] ? 'on' : 'off'}`} title={props.connected[s] ? t('online') : t('offline')} /> : null;

  const top = Math.max(...game.totals);
  const header = (
    <>
    <Slot to="info">
      <span className="gbchip">
        {t('round', { n: game.round })} · {t('cycle', { n: game.turn.cycle })}
      </span>
      {props.ranked && <span className="tag">{t('ranked')}</span>}
      {props.deadline && <Countdown deadline={props.deadline} lang={lang} />}
      <span className="gbchip req">{requirement(lang, game.round)}</span>
    </Slot>
    <Slot to="scores">
      {/* Score pills: the leader yellow, the player on turn framed (Dave chose design A, 2026-12-19). */}
      {names.map((nm, i) => (
        <span
          key={i}
          className={`scorepill ${i === seat ? 'me' : ''} ${game.totals[i] === top && top !== 0 ? 'lead' : ''} ${game.phase === 'play' && game.turn.seat === i ? 'onturn' : ''}`}
        >
          {dot(i)}
          {icon(i)}
          <span className="spname">{nm}</span>
          <b>{game.totals[i]}</b>
        </span>
      ))}
    </Slot>
    </>
  );

  const n = game.playerCount;
  const right = rightDs(game, seat);
  const opening = game.turnIndex === 0;
  const received = view.mySwapReceived.map((id) => view.rack.find((x) => x.id === id)).filter((x): x is Tile => !!x);
  // The tiles got in the swap: a short note right when the swap is done, not later in the cycle.
  const [showReceived, setShowReceived] = useState(false);
  const hasReceived = received.length > 0 && game.phase === 'play' && game.turn.cycle === 1;
  // Remembered outside the component: the table can be mounted again during the cycle, and the note
  // must not come back then (it did for the 3rd and 4th player while the others made their first moves).
  const receivedKey = `${dealKey}:${view.round}:${view.mySwapReceived.join(',')}`;
  useEffect(() => {
    if (!hasReceived || receivedNotes.has(receivedKey)) return;
    receivedNotes.add(receivedKey);
    setShowReceived(true);
    const id = setTimeout(() => setShowReceived(false), 5000);
    return () => clearTimeout(id);
  }, [hasReceived, receivedKey]);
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

  const lastResult = view.roundResults[view.roundResults.length - 1];
  const swapping = view.phase === 'swap';
  // First-game tips that fit the moment, most useful first.
  const tipFits: TipId[] = [];
  if (swapping && view.mySwapOffer === null) tipFits.push('swap');
  if (myTurn && opening) tipFits.push('opening');
  if (canDraw && !drawn) tipFits.push('draw');
  if (myTurn && !opening && turn.cycle === 1) tipFits.push('firstCycle');
  if (canPlay && drawn && (myFirst === null || myFirst === undefined)) tipFits.push('lay');
  if (canRob && game.melds.some((m) => m.owner !== seat)) tipFits.push('rob');
  if (canRob && game.melds.some((m) => m.cells.some((c) => c.tile.joker))) tipFits.push('joker');
  if (canDiscard && !opening && drawn) tipFits.push('discard');
  if (game.phase === 'play' && !myTurn) tipFits.push('arrange');
  const waitingSwap = names.filter((_, i) => !view.swapAnswered[i]);
  const bannerEl = swapping ? (
    <div className="turnbanner swapbox">
      <div className="turnname">{t('swapTitle')}</div>
      {view.mySwapOffer !== null ? (
        <div className="turnhint">{t('waitingFor', { names: waitingSwap.join(', ') })}</div>
      ) : (
        <>
          <div className="turnhint">{t('swapHint')}</div>
          <button className="primary" onClick={async () => (await act({ type: 'offerSwap', tileIds: selected })) && setSelected([])}>
            {selected.length ? t('offer', { n: selected.length }) : t('noSwap')}
          </button>
        </>
      )}
    </div>
  ) : ended ? (
    <div className="turnbanner ended">
      <div className="turnname">
        {view.phase === 'matchOver' ? t('matchOver') : t('roundOver')}
      </div>
      {lastResult && (
        <div className="turnhint">
          {lastResult.winner !== null ? t('won', { name: names[lastResult.winner]!, type: winName(lang, lastResult.winType!) }) : t('noWinner')}
        </div>
      )}
      <button className="primary" onClick={() => setResultHidden(null)}>
        {t('showResults')}
      </button>
      {view.phase === 'matchOver' && props.rematch && props.rematch.others.length > 0 && !props.rematch.asked && !props.rematch.blocked && (
        <div className="turnhint">
          {t('rematchOffer', { names: props.rematch.others.join(', ') })}{' '}
          <button className="primary" onClick={() => rematch?.(true)}>
            {t('rematch')}
          </button>
        </div>
      )}
    </div>
  ) : (
          <div className={`turnbanner ${myTurn ? 'mine' : ''}`}>
            <div className="turnname">
              {icon(game.turn.seat)}
              {myTurn ? t('yourTurn') : t('turnOf', { name: names[game.turn.seat]! })}
            </div>
            {props.isBot(game.turn.seat) && !myTurn && <div className="turnhint">{t('thinking', { name: names[game.turn.seat]! })}</div>}
            {myTurn && opening && <div className="turnhint">{t('openingHint')}</div>}
            {myTurn && !opening && game.turn.cycle === 1 && <div className="turnhint">{t('firstCycleHint')}</div>}
            {/* Phones: the round's requirement sits here instead of the game bar. */}
            {(myFirst === null || myFirst === undefined) && <div className="turnreq">{requirement(lang, game.round)}</div>}
            {!myTurn && props.log[0] && <div className="lastmove">{logLine(lang, names, props.log[0], look.fourth)}</div>}
          </div>
  );
  // Melds ready to lay: only a yellow dashed outline and a yellow ✓ (Dave, 2026-12-17).
  // A click on one sends its tiles back to the rack.
  const unstage = (i: number) => setStaged(staged.filter((_, j) => j !== i));
  /** Moves a staged run's end joker to its other end; false when it can't move (then a click unstages). */
  const flipStaged = (i: number, tileId: number): boolean => {
    const spec = staged[i] && flipStagedJoker(staged[i], tileId, pool);
    if (!spec) return false;
    setStaged(staged.map((x, j) => (j === i ? spec : x)));
    return true;
  };
  const stagedEl = (
    <>
      {staged.map((spec, i) => (
        <div key={`s${i}`} className="meld staged" title={t('unstage')} onClick={() => unstage(i)}>
          {specTiles(spec, pool).map((x, j) =>
            flipStagedJoker(spec, x.id, pool) ? (
              <span
                key={j}
                className="flipjoker"
                title={t('flipJoker')}
                onClick={(e) => {
                  e.stopPropagation();
                  flipStaged(i, x.id);
                }}
              >
                <TileView tile={x} small />
              </span>
            ) : (
              <TileView key={j} tile={x} small />
            ),
          )}
        </div>
      ))}
      {staged.length > 0 && (
        <button className="laycheck" disabled={!canPlay} onClick={() => void layStaged()} title={t('layMelds')} aria-label={t('layMelds')}>
          ✓
        </button>
      )}
    </>
  );
  const stagedMelds: Meld[] = staged.map((spec, i) => specMeld(spec, pool, seat, -1 - i));
  const receivedEl = hasReceived && showReceived && (
    <div className="received toast">
      {t('received')} {received.map((x) => <TileView key={x.id} tile={x} small />)}
    </div>
  );
  const glow3d = (key: string): Glow => {
    const c = dropCls(key);
    return c.includes('drop-over') ? 'over' : c.includes('drop-ok') ? 'ok' : '';
  };

  return (
    <main ref={rootRef} className={`game ${drag ? 'dragging' : ''}`}>
      {header}
      {mode === '3d' ? (
        <>
        {/* The turn banner sits above the 3D table, hint text included, on every screen (Dave, 2026-12-19). */}
        <div className={`bannerstrip ${swapping ? 'swap' : ''}`}>{bannerEl}</div>
        <section className="scene3d" ref={sceneRef}>
          <Scene3D
            view={view}
            material={look.material}
            design={look.design}
            cloth={clothOf(look)}
            rack={rackOf(look)}
            fourth={look.fourth}
            tileStyle={{ palette: look.palette, shapes: look.shapes }}
            robbedTag={(n) => t('robbedTag', { n })}
            names={names}
            isBot={props.isBot}
            sideOf={(s) => sideOf(s) as Side}
            cornerOf={(s) => cornerOf(s) as Corner}
            subtitle={(s) =>
              [s === game.dealer ? t('dealer') : '', stolenPts(s) > 0 ? t('stolen', { n: stolenPts(s) }) : ''].filter(Boolean).join(' · ')
            }
            canTakeDs={(s) => {
              const top = game.discards[s]!.top;
              return !!top && canDraw && (s === right ? canMainDraw : s !== seat && !game.turn.oppositeDraws.includes(s));
            }}
            onTakeDs={(s) => !justDragged.current && void act(takeAction(s))}
            onDsPress={(s, e) => {
              const top = game.discards[s]!.top;
              if (top && canTakeFrom(s)) startPress(top.id, e, s);
            }}
            canMainDraw={canMainDraw}
            onTalon={() => void act({ type: 'draw', source: 'talon' })}
            canTakeAdulap={canTakeAdulap}
            onAdulap={() => void act({ type: 'takeFaceUp' })}
            glow={glow3d}
            onMiss={() => !justDragged.current && setSelected([])}
            staged={stagedMelds}
            canLay={canPlay}
            onLay={() => void layStaged()}
            onUnstage={unstage}
            onFlipStaged={flipStaged}
            meldClick={(m) =>
              selected.length > 0 && canDrop(`meld:${m.id}`, selected) ? () => void (m.owner === seat ? extend(m) : startRob(m)) : undefined
            }
            onJoker={canRob ? (m, j) => void swapJoker(m, j) : undefined}
            inert={(m) =>
              m.owner === seat
                ? canPlay && !addable(m) && !(canRob && m.cells.some((c) => c.tile.joker))
                : canRob && !robbable(m) && !m.cells.some((c) => c.tile.joker)
            }
            pickRef={pick3d}
          />
          {/* Names: the side players in the lower corners, the opposite player at the top (Dave, 2026-12-19). */}
          {others.map((s) => (
            <div key={s} className={`seatname3d at-${sideOf(s)} ${game.phase === 'play' && game.turn.seat === s ? 'onturn' : ''}`}>
              {dot(s)}
              {icon(s)}
              <strong>{names[s]}</strong>
              {s === game.dealer && <span className="tag">{t('dealer')}</span>}
              {stolenPts(s) > 0 && <span className="small">{t('stolen', { n: stolenPts(s) })}</span>}
            </div>
          ))}
          {props.reactions && <ReactionLayer reactions={props.reactions} names={names} sideOf={sideOf} />}
        </section>
        </>
      ) : (
      <section className={`felt n${n}`}>
        {props.reactions && <ReactionLayer reactions={props.reactions} names={names} sideOf={sideOf} />}
        {others.map((s) => {
          const box = (
          <div key={s} data-seat={s} className={`opponent side-${sideOf(s)} ${game.phase === 'play' && game.turn.seat === s ? 'onturn' : ''}`}>
            <div className="who">
              {dot(s)}
              {icon(s)}
              <strong>{names[s]}</strong>
              {s === game.dealer && <span className="tag">{t('dealer')}</span>}
              {game.phase === 'play' && game.turn.seat === s && <span className="tag turn">{t('onTurn')}</span>}
              {stolenPts(s) > 0 && <span className="muted">{t('stolen', { n: stolenPts(s) })}</span>}
            </div>
            <div className="melds">
              {meldsOf(s).map((m) => (
                <MeldView
                  robbedLabel={t('robbedShort')}
                  robbedText={t('robbedExplain')}
                  key={m.id}
                  meld={m}
                  onJoker={canRob ? (j) => swapJoker(m, j) : undefined}
                  drop
                  dropCls={dropCls}
                  onClick={selected.length > 0 && canDrop(`meld:${m.id}`, selected) ? () => startRob(m) : undefined}
                  inert={canRob && !robbable(m) && !m.cells.some((c) => c.tile.joker)}
                />
              ))}
            </div>
          </div>
          );
          // The opposite player sits in the page header, between the round info and the scores.
          return box;
        })}
        <div className="center">
          {Array.from({ length: n }, (_, s) => s).map((s) => {
            const ds = game.discards[s]!;
            const top = ds.top;
            const relation = s === seat ? 'dsOwn' : s === right ? 'dsRight' : 'dsOpposite';
            const canTake = !!top && canDraw && (s === right ? canMainDraw : s !== seat && !game.turn.oppositeDraws.includes(s));
            const take = () => act(s === right ? { type: 'draw', source: 'right' } : { type: 'drawOpposite', ds: s });
            const title = `${t('dsOf', { name: names[s]! })} · ${t(relation)} · ${t('tiles', { n: ds.count })}`;
            return (
              <div
                key={s}
                className={`ds corner-${cornerOf(s)} ${s === seat ? `own ${dropCls('discard')}` : canTake ? 'can' : 'cannot'}`}
                title={title}
                data-owner={s}
                data-drop={s === seat ? 'discard' : undefined}
              >
                <div className="stack">
                  {top ? (
                    <TileView
                      tile={top}
                      onClick={canTake ? () => !justDragged.current && void take() : undefined}
                      onPointerDown={canTake ? (e) => startPress(top.id, e, s) : undefined}
                      className={drag?.fromDs === s ? 'lifted' : ''}
                    />
                  ) : (
                    <div className="empty" />
                  )}
                </div>
              </div>
            );
          })}
          <div className="piles">
          <div className={`pile talonpile ${canMainDraw ? 'can' : 'cannot'}`} title={t('drawTalon')}>
            <button className="talon" data-talon disabled={!canMainDraw} onClick={() => act({ type: 'draw', source: 'talon' })}>
              {game.talonCount}
            </button>
            <div className="label">{t('talon')}</div>
          </div>
          <div className={`pile ${canTakeAdulap ? 'can' : 'cannot'}`} title={t('takeAdulap')}>
            {game.faceUp ? <TileView tile={game.faceUp} onClick={canTakeAdulap ? () => act({ type: 'takeFaceUp' }) : undefined} /> : <div className="empty" />}
            <div className="label">{t('adulap')}</div>
          </div>
          </div>
          {bannerEl}
        </div>
        <div className={`opponent side-bottom ${myTurn ? 'onturn' : ''} ${dropCls('table')}`} data-drop="table" data-seat={seat}>
          <div className="who">
            {icon(seat)}
            <strong className="me-label">{names[seat]}</strong>
            {seat === game.dealer && <span className="tag">{t('dealer')}</span>}
            {myTurn && <span className="tag turn">{t('onTurn')}</span>}
            {stolenPts(seat) > 0 && <span className="muted">{t('stolen', { n: stolenPts(seat) })}</span>}
          </div>
          <div className="melds">
            {meldsOf(seat).map((m) => (
              <MeldView
                robbedLabel={t('robbedShort')}
                robbedText={t('robbedExplain')}
                key={m.id}
                meld={m}
                onJoker={canRob ? (j) => swapJoker(m, j) : undefined}
                drop
                dropCls={dropCls}
                onClick={selected.length > 0 && canDrop(`meld:${m.id}`, selected) ? () => extend(m) : undefined}
                inert={canPlay && !addable(m) && !(canRob && m.cells.some((c) => c.tile.joker))}
              />
            ))}
            {stagedEl}
          </div>
        </div>
      </section>
      )}

      <section className={`mine panel ${dropCls('rack')}`} data-drop="rack">
        {receivedEl}
        {swappedOnRack.length > 0 && <div className="pendingJoker">{t('swappedJokerHint')}</div>}
        <TipBar lang={lang} fits={tipFits} />
        {hint && (
          <HintBar
            lang={lang}
            hint={hint}
            onClose={() => {
              // Closing the hint also drops the selection it made (Dave, 2026-12-19).
              if (hint !== 'none' && hint.select.length) setSelected(selected.filter((id) => !hint.select.includes(id)));
              setHint(null);
            }}
          />
        )}
        <div className="minerow">
          <Rack
            cells={rackCells}
            selected={selected}
            onToggle={toggle}
            fresh={myTurn ? game.turn.drawnIds : []}
            onPress={game.phase === 'play' || game.phase === 'swap' ? startPress : undefined}
            onBox={startBox}
            lifted={drag?.ids ?? []}
            dropCls={dropCls}
            sort={
              <SortButtons
                t={t}
                onHint={
                  props.ranked
                    ? undefined
                    : (myTurn && game.phase === 'play') || (swapping && view.mySwapOffer === null)
                      ? () => {
                          markHint(view.dealId);
                          const h = hintFor(view, lang, names);
                          setHint(h ?? 'none');
                          if (h && h.select.length) {
                            setStaged([]);
                            setSelected(h.select);
                          }
                        }
                      : null
                }
                mode={sortMode}
                setMode={(m) => {
                  setSortMode(m);
                  setSlots({});
                }}
              />
            }
          />
          <div className="controls">
            <div className="actions">
              {props.onReact && <ReactButton lang={lang} onReact={props.onReact} />}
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
            </div>
            {error && <p className="error">{error}</p>}
            <div className="foot">
              <span className="muted small">{t('dragHint')}</span>
              {agreed.length > 0 && <span className="hint small">{t('agreedSoFar', { names: agreed.join(', ') })}</span>}
              <Slot to="actions">
                <button
                  className="ghost soundbtn"
                  title={sound ? t('soundOff') : t('soundOn')}
                  aria-label={sound ? t('soundOff') : t('soundOn')}
                  onClick={() => {
                    setSoundOn(!sound);
                    setSound(!sound);
                  }}
                >
                  {sound ? '🔊' : '🔇'}
                </button>
                <button className="ghost viewtoggle" title={t('viewToggle')} onClick={() => setMode(mode === '3d' ? '2d' : '3d')}>
                  {mode === '3d' ? '2D' : '3D'}
                </button>
                <button className="ghost gbicon" title={t('look')} aria-label={t('look')} onClick={() => setLookOpen(true)}>🎨</button>
                <LogButton lang={lang} lines={props.log.slice(0, 8).map((e) => logLine(lang, names, e, look.fourth))} />
                {game.phase !== 'play' ? null : iAgreed && !props.agreeAll ? (
                  <button className="ghost gbicon on" title={t('withdrawAgree')} aria-label={t('withdrawAgree')} onClick={() => act({ type: 'agreeToEnd', agree: false })}>🏳</button>
                ) : (
                  <button
                    className={`ghost gbicon${agreed.length > 0 ? ' nudge' : ''}`}
                    title={agreed.length > 0 ? `${t('agreeEnd')} · ${t('agreedSoFar', { names: agreed.join(', ') })}` : t('agreeEnd')}
                    aria-label={t('agreeEnd')}
                    onClick={() => setAskEnd(true)}
                  >
                    🏳
                  </button>
                )}
              </Slot>
            </div>
          </div>
        </div>
      </section>

      {showResult && (
        <div className="modal">
          <Scores
            lang={lang}
            names={names}
            isBot={props.isBot}
            view={view}
            onNext={props.onNextRound}
            onClose={() => setResultHidden(resultKey)}
            onMenu={props.onMenu}
            onRematch={rematch}
            rematch={props.rematch}
            waitingFor={props.waitingFor}
            ratings={props.ratings ?? null}
            deadline={props.deadline ?? null}
          />
        </div>
      )}
      {lookOpen && <LookWindow lang={lang} look={look} onChange={setLook} onClose={closeLook} />}
      {askEnd && (
        <div className="modal">
          <div className="panel">
            <h2>{t('agreeEnd')}</h2>
            <p>{t('agreeConfirm')}</p>
            <div className="actions">
              <button
                className="primary"
                onClick={() => {
                  setAskEnd(false);
                  if (props.agreeAll) props.agreeAll();
                  else void act({ type: 'agreeToEnd', agree: true });
                }}
              >
                {t('yes')}
              </button>
              <button className="ghost" onClick={() => setAskEnd(false)}>
                {t('cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
      {askDiscard && (
        <div className="modal">
          <div className="panel">
            <h2>{t('unlaidTitle')}</h2>
            <p>{t('unlaidText')}</p>
            <div className="actions">
              <button
                className="primary"
                disabled={!canPlay}
                onClick={async () => {
                  const tile = askDiscard;
                  setAskDiscard(null);
                  if (await layStaged()) await discard([tile], true);
                }}
              >
                {t('layThenDiscard')}
              </button>
              <button
                onClick={() => {
                  const tile = askDiscard;
                  setAskDiscard(null);
                  setStaged([]);
                  void discard([tile], true);
                }}
              >
                {t('discardAnyway')}
              </button>
              <button className="ghost" onClick={() => setAskDiscard(null)}>
                {t('cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
      {celebrate && <Celebration kind={celebrate} />}
      {burst && burst.key !== hiddenBurst && (
        <div key={burst.key} className={`rummyburst ${burst.type}`} role="status" onClick={() => setHiddenBurst(burst.key)}>
          <div className="rb-title">{t(burst.type === 'superRummy' ? 'burstSuper' : 'burstRummy')}</div>
          <div className="rb-who">
            {burst.winner === seat ? t('burstMe') : t('burstWho', { name: names[burst.winner]! })}
            <span className="rb-bonus">+{burst.type === 'superRummy' ? 300 : 200}</span>
          </div>
        </div>
      )}
      {box && (
        <div
          className="selbox"
          style={{ left: Math.min(box.x0, box.x1), top: Math.min(box.y0, box.y1), width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0) }}
        />
      )}
      {drag && (
        <div
          className="dragghost"
          style={
            {
              left: drag.x - drag.grab.dx - drag.grab.index * (drag.grab.w + 5),
              top: drag.y - drag.grab.dy,
              '--gw': `${drag.grab.w}px`,
              '--gh': `${drag.grab.h}px`,
              transformOrigin: `${drag.grab.dx + drag.grab.index * (drag.grab.w + 5)}px ${drag.grab.dy}px`,
            } as React.CSSProperties
          }
        >
          {drag.ids.map(tileById).filter((x): x is Tile => !!x).map((x) => (
            <TileView key={x.id} tile={x} />
          ))}
        </div>
      )}
    </main>
  );
}

/** Whether a tile is the one a meld's joker stands for, so it can be swapped in (Dave, 2026-12-17). */
export function jokerFits(meld: Meld, jokerId: number, tile: Tile, round: number): boolean {
  if (tile.joker) return false;
  if (meld.kind === 'run') {
    const cell = meld.cells.find((c) => c.tile.id === jokerId && c.tile.joker);
    return !!cell && tile.color === meld.color && tile.value === (cell.pos === 14 ? 1 : cell.pos);
  }
  const cell = meld.cells.find((c) => c.tile.id === jokerId && c.tile.joker);
  if (!cell || tile.value !== meld.value) return false;
  if (tile.color === cell.color) return true;
  // A set's joker stands for any missing colour (Dave, 2026-12-16).
  const present = meld.cells.filter((c) => c !== cell && !c.tile.joker).map((c) => c.tile.color);
  return round === 6 && meld.cells.length === 5 ? present.filter((c) => c === tile.color).length < 2 : !present.includes(tile.color);
}

/** A meld that is ready to lay, as a meld the 3D table can show. */
/**
 * A staged run's joker at one end moves to the other end (Dave, 2026-12-18), so the player can pick
 * which tile it stands for before laying. Null when that joker can't move.
 */
export function flipStagedJoker(spec: MeldSpec, tileId: number, pool: Tile[]): MeldSpec | null {
  if (spec.kind !== 'run' || spec.cells.length < 2) return null;
  if (!pool.find((x) => x.id === tileId)?.joker) return null;
  const cells = [...spec.cells].sort((a, b) => a.pos - b.pos);
  const first = cells[0]!;
  const last = cells[cells.length - 1]!;
  let pos: number;
  if (first.tileId === tileId) pos = last.pos + 1;
  else if (last.tileId === tileId) pos = first.pos - 1;
  else return null;
  // Positions run 1..14: 14 is the 1 after 13; nothing comes before 1 (13-1-2 is not a run).
  if (pos < 1 || pos > 14) return null;
  const moved = cells.map((c) => (c.tileId === tileId ? { tileId, pos } : c)).sort((a, b) => a.pos - b.pos);
  return { kind: 'run', cells: moved };
}

function specMeld(spec: MeldSpec, pool: Tile[], owner: number, id: number): Meld {
  const tile = (tileId: number) => pool.find((x) => x.id === tileId)!;
  if (spec.kind === 'run') {
    const cells = spec.cells.filter((c) => tile(c.tileId)).map((c) => ({ tile: tile(c.tileId), pos: c.pos })).sort((a, b) => a.pos - b.pos);
    const real = cells.find((c) => !c.tile.joker);
    return { id, owner, kind: 'run', color: real ? real.tile.color : 'red', cells, ownerPoints: 0 };
  }
  const cells = spec.cells.filter((c) => tile(c.tileId)).map((c) => ({ tile: tile(c.tileId), color: c.color }));
  const real = cells.find((c) => !c.tile.joker);
  return { id, owner, kind: 'set', value: real ? real.tile.value : 0, cells, ownerPoints: 0 };
}

function specTiles(spec: MeldSpec, pool: Tile[]): Tile[] {
  return spec.cells.map((c) => pool.find((x) => x.id === c.tileId)!).filter(Boolean);
}

function SortButtons(props: { t: (k: Key) => string; mode: SortMode; setMode: (m: SortMode) => void; onHint?: (() => void) | null }) {
  return (
    <div className="sorticons">
      {/* The hint on top (null: not now; undefined: never, e.g. ranked), then the two sorts (Dave, 2026-12-19). */}
      {props.onHint !== undefined && (
        <button className="icon hintbtn" title={props.t('hintTitle')} aria-label={props.t('hintTitle')} disabled={!props.onHint} onClick={props.onHint ?? undefined}>
          💡
        </button>
      )}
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

function Rack(props: {
  cells: (Tile | null)[];
  dropCls: (key: string) => string;
  selected: number[];
  onToggle: (id: number) => void;
  fresh?: number[];
  sort: React.ReactNode;
  onPress?: (id: number, e: React.PointerEvent) => void;
  onBox?: (e: React.PointerEvent) => void;
  lifted?: number[];
}) {
  return (
    <div className="rackwrap">
    {props.sort}
    <div className="rack" onPointerDown={props.onBox ? (e) => !(e.target as Element).closest('[data-tile]') && props.onBox!(e) : undefined}>
      {props.cells.map((x, i) =>
        x ? (
          <TileView
            key={x.id}
            tile={x}
            fresh={props.fresh?.includes(x.id)}
            selected={props.selected.includes(x.id)}
            onClick={() => props.onToggle(x.id)}
            onPointerDown={props.onPress ? (e) => props.onPress!(x.id, e) : undefined}
            drop={`slot:${i}`}
            className={`${props.lifted?.includes(x.id) ? 'lifted' : ''} ${props.dropCls(`slot:${i}`)}`}
          />
        ) : (
          <div key={`gap${i}`} className={`slot ${props.dropCls(`slot:${i}`)}`} data-drop={`slot:${i}`} />
        ),
      )}
    </div>
    </div>
  );
}

function MeldView(props: {
  meld: Meld;
  onJoker?: (jokerId: number) => void;
  children?: React.ReactNode;
  /** Accept dropped tiles (and on jokers, a joker swap). */
  drop?: boolean;
  dropCls?: (key: string) => string;
  /** Click with tiles selected: add to it or rob it. */
  onClick?: () => void;
  /** Nothing can be done with it now (shown faded). */
  inert?: boolean;
  /** Shown on robbed melds: a short tag and its explanation. */
  robbedLabel?: string;
  robbedText?: string;
}) {
  const { meld } = props;
  const jokerDrop = (id: number) => (props.drop ? `joker:${meld.id}:${id}` : undefined);
  const jokerCls = (id: number) => (props.drop && props.dropCls ? props.dropCls(`joker:${meld.id}:${id}`) : '');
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
          onClick={c.tile.joker && props.onJoker && jokerCls(c.tile.id).includes('drop-ok') ? (e) => (e?.stopPropagation(), props.onJoker!(c.tile.id)) : undefined}
          drop={c.tile.joker ? jokerDrop(c.tile.id) : undefined}
          className={c.tile.joker ? jokerCls(c.tile.id) : ''}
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
          onClick={c.tile.joker && props.onJoker && jokerCls(c.tile.id).includes('drop-ok') ? (e) => (e?.stopPropagation(), props.onJoker!(c.tile.id)) : undefined}
          drop={c.tile.joker ? jokerDrop(c.tile.id) : undefined}
          className={c.tile.joker ? jokerCls(c.tile.id) : ''}
        />,
      ),
    );
  }
  return (
    <div
      className={`meld ${props.drop && props.dropCls ? props.dropCls(`meld:${meld.id}`) : ''} ${props.onClick ? 'clickable' : ''} ${props.inert ? 'inert' : ''}`}
      data-drop={props.drop ? `meld:${meld.id}` : undefined}
      onClick={props.onClick}
    >
      <div className="cells">{items}</div>
      <div className="meldfoot">
        <span className="muted">{meld.ownerPoints}</span>
        {meld.robbed && props.robbedText && (
          <span className="robbedtag" title={props.robbedText}>
            {props.robbedLabel}
          </span>
        )}
      </div>
    </div>
  );
}

/** Match over: the share picture with the standings and the final table (Dave, 2026-12-20). */
function ShareButton(props: { lang: Lang; names: string[]; view: PlayerView }) {
  const { look } = useLook();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const t = (key: Key) => tr(props.lang, key);
  const v = props.view;
  return (
    <button
      className="outline big"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        shareCard({
          lang: props.lang,
          names: props.names,
          results: v.roundResults,
          totals: v.totals,
          melds: v.melds,
          stolenPts: v.stolen.map((list, s) => list.reduce((a, x) => a + x.points, 0) + (v.substitutePoints[s] ?? 0)),
          palette: look.palette,
          material: look.material,
          design: look.design,
          onlyRound: v.settings.onlyRound,
        }).then(
          (r) => setDone(r === 'downloaded' ? t('shareSaved') : r === 'shared' ? t('shareDone') : null),
          () => setDone(t('shareFailed')),
        ).finally(() => setBusy(false));
      }}
    >
      📤 {done ?? t('share')}
    </button>
  );
}

function Scores(props: {
  lang: Lang;
  names: string[];
  isBot: (seat: number) => boolean;
  view: PlayerView;
  onNext: () => void;
  onClose: () => void;
  onMenu?: () => void;
  onRematch?: (want: boolean) => void;
  rematch?: RematchState;
  waitingFor?: string[];
  ratings: RatingChange[] | null;
  deadline: number | null;
}) {
  const { lang, names, view: game } = props;
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const last = game.roundResults[game.roundResults.length - 1]!;
  const over = game.phase === 'matchOver';
  return (
    <div className="scores panel">
      <button className="ghost closex" onClick={props.onClose} title={t('viewTable')} aria-label={t('viewTable')}>
        ✕
      </button>
      <h1>{over ? t('matchOver') : t('roundOver')}</h1>
      {over ? <Podium lang={lang} names={names} isBot={props.isBot} view={game} ratings={props.ratings} /> : null}
      {over && game.roundResults.length > 1 ? (
        // After the last round the match table: every round's points as a column (Dave, 2026-12-20).
        <table className="matchtable">
          <thead>
            <tr>
              <th />
              {game.roundResults.map((_, r) => (
                <th key={r} title={t('round', { n: r + 1 })}>
                  {r + 1}.
                </th>
              ))}
              <th title={t('matchTotal')}>
                <span className="longlbl">{t('matchTotal')}</span>
                <span className="shortlbl">Σ</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {names.map((n, i) => (
              <tr key={i}>
                <th>
                  <PlayerIcon bot={props.isBot(i)} />
                  {n}
                </th>
                {game.roundResults.map((rr, r) => (
                  <td key={r} className={rr.winner === i ? `roundwin win-${rr.winType}` : ''} title={rr.winner === i ? winName(lang, rr.winType!) : undefined}>
                    {rr.scores[i]!.total}
                  </td>
                ))}
                <td>
                  <strong>{game.totals[i]}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {over && game.roundResults.length > 1 && <Highlights lang={lang} names={names} view={game} />}
      {over && game.roundResults.length > 1 ? null : (
      <>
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
                  <th>
                    <PlayerIcon bot={props.isBot(i)} />
                    {n}
                  </th>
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
      </>
      )}
      <div className="actions">
        {!over && (
          <button className="primary big" disabled={!!props.waitingFor} onClick={props.onNext}>
            {game.round === 6 || game.settings.onlyRound ? t('finalResults') : t('nextRound')}
          </button>
        )}
        {over && props.onRematch && !props.rematch?.blocked && (
          props.rematch?.asked ? (
            <span className="rematchwait">
              <strong>{t('rematchAsked')}</strong>
              {props.rematch.waiting.length > 0 && <span className="muted"> · {t('rematchWaiting', { names: props.rematch.waiting.join(', ') })}</span>}
              <button className="ghost" onClick={() => props.onRematch?.(false)}>
                {t('rematchCancel')}
              </button>
            </span>
          ) : (
            <button className="primary big" onClick={() => props.onRematch?.(true)}>
              🔁 {t('rematch')}
            </button>
          )
        )}
        {over && <ShareButton lang={lang} names={names} view={game} />}
        {over && props.onMenu && (
          <button className={props.onRematch ? 'outline big' : 'primary big'} onClick={props.onMenu}>
            {t('mainMenu')}
          </button>
        )}
        {over && props.rematch && !props.rematch.asked && props.rematch.others.length > 0 && !props.rematch.blocked && (
          <span className="hint">{t('rematchOffer', { names: props.rematch.others.join(', ') })}</span>
        )}
        {over && props.rematch?.blocked && <span className="muted small">{t('rematchRanked')}</span>}
        <button className="ghost" onClick={props.onClose}>
          {t('viewTable')}
        </button>
        {!over && props.waitingFor && <span className="muted">{t('waitingFor', { names: props.waitingFor.join(', ') })}</span>}
        {!over && props.deadline && <Countdown deadline={props.deadline} lang={lang} />}
      </div>
    </div>
  );
}

const MEDALS = ['gold', 'silver', 'bronze', 'aluminium'] as const;

/** The end of the match: a podium, the winner in the middle, medals by place (ties share a medal). */
function Podium(props: {
  lang: Lang;
  names: string[];
  isBot: (seat: number) => boolean;
  view: PlayerView;
  ratings: RatingChange[] | null;
}) {
  const t = (key: Key, params?: Record<string, string | number>) => tr(props.lang, key, params);
  const rows = standings(props.view);
  // Second, first, third, then fourth beside them.
  const order = [1, 0, 2, 3].filter((i) => i < rows.length).map((i) => rows[i]!);
  return (
    <div className="podium">
      {order.map((r) => {
        const medal = MEDALS[Math.min(r.place, 4) - 1]!;
        const rc = props.ratings?.[r.seat];
        const diff = rc ? rc.after - rc.before : 0;
        return (
          <div key={r.seat} className={`step place${Math.min(r.place, 4)}`}>
            <div className={`medal ${medal}`} title={t(`medal_${medal}`)}>
              {r.place}
            </div>
            <div className="who">
              <PlayerIcon bot={props.isBot(r.seat)} />
              {props.names[r.seat]}
            </div>
            <div className="pts">{r.total}</div>
            {rc && diff !== 0 && (
              <div className="muted small">
                {t('ratingChange', { before: rc.before, after: rc.after, diff: `${diff > 0 ? '+' : ''}${diff}` })}
              </div>
            )}
            <div className="block">{r.place}.</div>
          </div>
        );
      })}
    </div>
  );
}

export interface RobStep {
  add: CellSpec;
  take: number[];
}

/**
 * Robbing with several tiles: one robbery per tile, in the first order where every tile fits
 * the meld as the earlier robberies left it. Null when no order works.
 */
export function robPlan(meld: Meld, tiles: Tile[], colors: Color[], round: RoundNumber): RobStep[] | null {
  if (tiles.length === 0 || tiles.length > 5) return null;
  const go = (m: Meld, left: Tile[]): RobStep[] | null => {
    if (left.length === 0) return [];
    for (const tile of left) {
      const add = robCell(m, tile, colors, round);
      if (!add) continue;
      if (m.kind === 'set' && round === 2 && m.cells.length >= 4) continue;
      const take = bestTake(m, add, round);
      const next: Meld =
        m.kind === 'run'
          ? { ...m, cells: [...m.cells.filter((c) => !take.includes(c.tile.id)), { tile, pos: add.pos! }].sort((a, b) => a.pos - b.pos) }
          : { ...m, cells: [...m.cells.filter((c) => !take.includes(c.tile.id)), { tile, color: add.color! }] };
      const rest = go(next, left.filter((x) => x !== tile));
      if (rest) return [{ add, take }, ...rest];
    }
    return null;
  };
  return go(meld, tiles);
}

/**
 * The tiles a robber takes: the most points that the added tile allows (its value, X),
 * and among those the fewest tiles. Whatever is left of X is paid as a substitute tile.
 */
export function bestTake(meld: Meld, add: CellSpec, round: number): number[] {
  if (meld.kind === 'set') {
    const dup = round === 6 ? duplicatedColor(meld) : null;
    const c = meld.cells.find((c) => !c.tile.joker && (!dup || c.color === dup));
    return c ? [c.tile.id] : [];
  }
  const pos = add.pos!;
  const x = positionPoints(pos);
  const min = Math.min(meld.cells[0]!.pos, pos);
  const max = Math.max(meld.cells[meld.cells.length - 1]!.pos, pos);
  const eligible = meld.cells.filter((c) => !c.tile.joker && c.pos !== min && c.pos !== max).map((c) => ({ id: c.tile.id, points: positionPoints(c.pos) }));
  let best: { ids: number[]; sum: number } = { ids: [], sum: 0 };
  const n = eligible.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    let sum = 0;
    const ids: number[] = [];
    for (let i = 0; i < n; i++) if (mask & (1 << i)) (sum += eligible[i]!.points), ids.push(eligible[i]!.id);
    if (sum > x) continue;
    if (sum > best.sum || (sum === best.sum && ids.length < best.ids.length)) best = { ids, sum };
  }
  return best.ids;
}

/** The game log behind an icon in the game bar: the last moves in a small popover. */
function LogButton(props: { lang: Lang; lines: string[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  const label = tr(props.lang, 'logTitle');
  return (
    <span className="logwrap" ref={box}>
      <button className={`ghost gbicon ${open ? 'on' : ''}`} title={label} aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>📜</button>
      {open && (
        <div className="logpop">
          <div className="menuhead">{label}</div>
          {props.lines.length === 0 ? <p className="muted small">–</p> : (
            <ul>
              {props.lines.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </span>
  );
}

/** A few lines about the match: biggest robbery, fastest way out, best round, … (Dave, 2026-12-20). */
function Highlights(props: { lang: Lang; names: string[]; view: PlayerView }) {
  const t = (key: Key, params?: Record<string, string | number>) => tr(props.lang, key, params);
  const list = matchHighlights(props.view.roundResults, props.names.length);
  if (list.length === 0) return null;
  const icon: Record<Highlight['key'], string> = { robber: '💰', fastest: '⚡', bestRound: '🏅', rummies: '🎯', jokers: '🃏', unlucky: '🌧' };
  return (
    <ul className="highlights">
      {list.map((h) => {
        const who = h.seats.map((s) => props.names[s]!).join(', ');
        const round = h.round ? t('hlRound', { n: h.round }) : '';
        return (
          <li key={h.key}>
            <span className="hl-icon" aria-hidden>{icon[h.key]}</span>
            <span className="hl-label">{t(`hl_${h.key}` as Key)}</span>
            <span className="hl-who">{who}</span>
            <span className="hl-val">{t(`hlv_${h.key}` as Key, { n: h.value })}{round && <span className="muted"> · {round}</span>}{h.count !== undefined && <span className="muted"> · {t('hlRobs', { n: h.count })}</span>}</span>
          </li>
        );
      })}
    </ul>
  );
}
