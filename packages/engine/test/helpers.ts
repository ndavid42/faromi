import { type Action, type GameState, type RunMeld, type SetMeld, type Tile, applyAction, createGame } from '../src/index.js';
type Meld = RunMeld | SetMeld;
import type { Color, RoundNumber } from '../src/index.js';

let nextId = 1000;
const COLORS: Record<string, Color> = { R: 'red', B: 'blue', Y: 'yellow', G: 'green', K: 'black' };

/** A tile from a label such as R7, Y13 or J (joker). Every call makes a new tile. */
export function t(label: string): Tile {
  if (label === 'J') return { id: nextId++, joker: true, color: 'red', value: 0 };
  return { id: nextId++, joker: false, color: COLORS[label[0]!]!, value: Number(label.slice(1)) };
}

export function tiles(labels: string): Tile[] {
  return labels.split(/\s+/).filter(Boolean).map(t);
}

/** A run meld; jokers take the position after the previous tile. */
export function run(id: number, owner: number, labels: string, startPos?: number): RunMeld {
  const ts = tiles(labels);
  const first = ts.find((x) => !x.joker)!;
  const firstIndex = ts.indexOf(first);
  const start = startPos ?? first.value - firstIndex;
  const cells = ts.map((tile, i) => ({ tile, pos: start + i }));
  const meld: RunMeld = { id, owner, kind: 'run', color: first.color, cells, ownerPoints: 0 };
  meld.ownerPoints = cells.reduce((s, c) => s + (c.pos <= 9 ? 5 : 10), 0);
  return meld;
}

/** A set meld from labels; a joker is written J:green. */
export function set(id: number, owner: number, labels: string): SetMeld {
  const cells = labels.split(/\s+/).map((l) => {
    if (l.startsWith('J:')) return { tile: t('J'), color: l.slice(2) as Color };
    const tile = t(l);
    return { tile, color: tile.color };
  });
  const value = cells.find((c) => !c.tile.joker)!.tile.value;
  return { id, owner, kind: 'set', value, cells, ownerPoints: cells.length * (value <= 9 ? 5 : 10) };
}

export interface ScenarioOptions {
  round?: RoundNumber;
  playerCount?: number;
  racks: Tile[][];
  melds?: Meld[];
  /** Cycle of the current turn (default 3). */
  cycle?: number;
  /** Seat to move (default 0). */
  seat?: number;
  firstMeldCycle?: (number | null)[];
  talon?: Tile[];
  discards?: Tile[][];
  faceUp?: Tile | null;
  settings?: Partial<GameState['settings']>;
}

/** A game in the play phase, set up exactly as a test needs it. */
export function scenario(o: ScenarioOptions): GameState {
  const n = o.playerCount ?? o.racks.length;
  const s = createGame({ playerCount: n, seed: 7, settings: o.settings });
  const cycle = o.cycle ?? 3;
  const seat = o.seat ?? 0;
  s.phase = 'play';
  s.round = o.round ?? 1;
  s.dealer = n - 1;
  s.starter = 0;
  s.players = o.racks.map((rack, i) => ({
    rack,
    stolen: [],
    substitutePoints: 0,
    firstMeldCycle: o.firstMeldCycle?.[i] ?? null,
    swapOffer: [],
    agreesToEnd: false,
  }));
  s.melds = o.melds ?? [];
  s.nextMeldId = 100;
  s.talon = o.talon ?? tiles('R1 R2 R3 B1 B2 B3');
  s.discards = o.discards ?? Array.from({ length: n }, () => []);
  s.faceUp = o.faceUp === undefined ? t('Y9') : o.faceUp;
  s.turnIndex = (cycle - 1) * n + seat;
  s.turn = { seat, cycle, mainDraw: null, oppositeDraws: [], drawnIds: [], tookFaceUp: false, pendingJoker: null, snapshot: null };
  return s;
}

/** Applies actions in order and fails the test on the first refused one. */
export function play(state: GameState, seat: number, ...actions: Action[]): GameState {
  let s = state;
  for (const a of actions) {
    const r = applyAction(s, seat, a);
    if (!r.ok) throw new Error(`${a.type} refused: ${r.error}`);
    s = r.state;
  }
  return s;
}

/** The error message of a refused action (fails if it is accepted). */
export function refused(state: GameState, seat: number, action: Action): string {
  const r = applyAction(state, seat, action);
  if (r.ok) throw new Error(`${action.type} was accepted but should be refused`);
  return r.error;
}

export function id(rack: Tile[], label: string, nth = 0): number {
  const want = t(label);
  const found = rack.filter((x) => (label === 'J' ? x.joker : !x.joker && x.color === want.color && x.value === want.value));
  return found[nth]!.id;
}
