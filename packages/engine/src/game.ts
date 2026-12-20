/**
 * The Farömi game: state, actions and the referee that applies them.
 * State is plain JSON, so the server can store it and send filtered views.
 */
import {
  type Meld,
  type MeldSpec,
  type RoundNumber,
  type RunCell,
  type RunMeld,
  type SetCell,
  type SetMeld,
  RuleError,
  checkRunCells,
  checkSetCells,
  duplicatedColor,
  meldPoints,
  roundRules,
  valueAtPos,
} from './melds.js';
import { createRng, shuffle } from './rng.js';
import { chooseFirstDealer, dealRound } from './setup.js';
import { checkSwapOffer, resolveSwaps } from './swap.js';
import { type Color, type Settings, type Tile, DEFAULT_SETTINGS, gameColors, positionPoints, rackPoints } from './tiles.js';

export interface PlayerState {
  rack: Tile[];
  /** Tiles taken by robbery: beside the rack, only scored. */
  stolen: { tile: Tile; points: number }[];
  /** Points of substitute tiles (segédlap) received from robberies. */
  substitutePoints: number;
  /** Cycle of the player's first meld this round, or null before it. */
  firstMeldCycle: number | null;
  /** Tiles offered in this round's swap; null until the player has answered. */
  swapOffer: number[] | null;
  /** Agrees to end a stuck round with no winner. */
  agreesToEnd: boolean;
  /** Points of each robbery this round (missing in older saves). */
  robs?: number[];
  /** Jokers swapped out this round (missing in older saves). */
  jokerSwaps?: number;
}

export interface TurnState {
  seat: number;
  /** 1-based cycle (kör): every player takes one turn per cycle. */
  cycle: number;
  /** Talon or the right DS: at most one of them per turn. */
  mainDraw: 'talon' | 'right' | null;
  /** Seats whose DS top was taken this turn (opposite DSs). */
  oppositeDraws: number[];
  /** Took the face-up tile: must go out this turn. */
  tookFaceUp: boolean;
  /** Ids of the tiles drawn this turn (so the player can spot them on the rack). */
  drawnIds: number[];
  /**
   * Jokers taken by joker swaps this turn. They go to the rack and must be laid (in a new meld or
   * added to one) before the discard (Dave, 2026-12-17; it used to be "at once").
   */
  swappedJokers: number[];
  /** Old saves only: a swapped joker kept off the rack. Moved to the rack when such a game goes on. */
  pendingJoker?: Tile | null;
  /** State to go back to with resetTurn: taken before the first lay, rob, swap or face-up draw. */
  snapshot: TurnSnapshot | null;
}

export interface TurnSnapshot {
  players: PlayerState[];
  melds: Meld[];
  faceUp: Tile | null;
  nextMeldId: number;
}

export type WinType = 'normal' | 'rummy' | 'superRummy';

export const WIN_BONUS: Record<WinType, number> = { normal: 100, rummy: 200, superRummy: 300 };

export interface PlayerRoundScore {
  meldPoints: number;
  stolenPoints: number;
  rackPoints: number;
  bonus: number;
  total: number;
  /** No meld on the table: the round scores a flat -100. */
  noMeld: boolean;
}

export interface RoundResult {
  /** Null when the round ended because no tile could be drawn any more. */
  winner: number | null;
  winType: WinType | null;
  scores: PlayerRoundScore[];
  /** The cycle the round ended in (missing in older saves). */
  cycle?: number;
  /** Per seat: the cycle of the first meld (null: none), each robbery's points, jokers swapped. */
  firstMeldCycle?: (number | null)[];
  robs?: number[][];
  jokerSwaps?: number[];
  /** The round's deal (tells one match's rounds from another's). */
  dealId?: number;
  /** The winner went out with the face-up tile. */
  faceUpOut?: boolean;
}

export interface GameState {
  settings: Settings;
  playerCount: number;
  rngState: number;
  phase: 'swap' | 'play' | 'roundOver' | 'matchOver';
  round: RoundNumber;
  dealer: number;
  /** Player after the dealer, who has 15 tiles and opens the round with a discard. */
  starter: number;
  talon: Tile[];
  faceUp: Tile | null;
  /** discards[s] is the DS on seat s's left; seat s discards onto it. */
  discards: Tile[][];
  melds: Meld[];
  nextMeldId: number;
  players: PlayerState[];
  /** Turns played this round, counting the starter's opening discard. */
  turnIndex: number;
  turn: TurnState;
  /** Tiles each seat received in this round's swap (private to that seat). */
  swapReceived: number[][];
  roundResults: RoundResult[];
  totals: number[];
  /** Tells one deal from another (the random state it was dealt from); missing in older saves. */
  dealId?: number;
  /** turnIndex of the last turn that changed the table (lay, add, rob, joker swap); missing in older saves. */
  lastPlayTurn?: number;
}

export type Action =
  | { type: 'offerSwap'; tileIds: number[] }
  | { type: 'draw'; source: 'talon' | 'right' }
  | { type: 'drawOpposite'; ds: number }
  | { type: 'takeFaceUp' }
  | { type: 'lay'; melds: MeldSpec[] }
  | { type: 'extend'; meldId: number; cells: CellSpec[] }
  | { type: 'rob'; meldId: number; add: CellSpec; take: number[] }
  | { type: 'swapJoker'; meldId: number; jokerId: number; tileId: number }
  | { type: 'resetTurn' }
  | { type: 'discard'; tileId: number }
  | { type: 'agreeToEnd'; agree: boolean }
  | { type: 'nextRound' };

/** A tile added to a meld: pos for runs, color for sets. */
export interface CellSpec {
  tileId: number;
  pos?: number;
  color?: Color;
}

export type ActionResult = { ok: true; state: GameState } | { ok: false; error: string };

export interface NewGameOptions {
  playerCount: number;
  settings?: Partial<Settings>;
  seed: number;
}

export function createGame(options: NewGameOptions): GameState {
  const { playerCount, seed } = options;
  if (playerCount < 2 || playerCount > 4) throw new RuleError('Farömi is for 2 to 4 players.');
  const settings: Settings = { ...DEFAULT_SETTINGS, ...options.settings };
  const rng = createRng(seed);
  const dealer = chooseFirstDealer(settings, playerCount, rng);
  const state = {
    settings,
    playerCount,
    rngState: rng.state(),
    round: 1,
    dealer,
    roundResults: [],
    totals: Array(playerCount).fill(0),
  } as unknown as GameState;
  startRound(state, settings.onlyRound ?? 1, dealer);
  return state;
}

function startRound(state: GameState, round: RoundNumber, dealer: number): void {
  state.dealId = Number(state.rngState) >>> 0;
  const rng = createRng(state.rngState);
  const deal = dealRound(state.settings, state.playerCount, dealer, rng);
  state.rngState = rng.state();
  state.phase = 'swap';
  state.round = round;
  state.dealer = dealer;
  state.starter = (dealer + 1) % state.playerCount;
  state.talon = deal.talon;
  state.faceUp = deal.faceUp;
  state.discards = Array.from({ length: state.playerCount }, () => []);
  state.melds = [];
  state.nextMeldId = 1;
  state.players = deal.racks.map((rack) => ({
    rack,
    stolen: [],
    substitutePoints: 0,
    firstMeldCycle: null,
    swapOffer: null,
    agreesToEnd: false,
    robs: [],
    jokerSwaps: 0,
  }));
  state.swapReceived = Array.from({ length: state.playerCount }, () => []);
  state.turnIndex = 0;
  state.lastPlayTurn = 0;
  state.turn = newTurn(state.starter, 1);
}

function newTurn(seat: number, cycle: number): TurnState {
  return { seat, cycle, mainDraw: null, oppositeDraws: [], drawnIds: [], tookFaceUp: false, swappedJokers: [], snapshot: null };
}

/** Seat whose DS lies on this seat's right (the previous player's discards). */
export function rightDs(state: Pick<GameState, 'playerCount'>, seat: number): number {
  return (seat - 1 + state.playerCount) % state.playerCount;
}

/** Seats whose DSs lie opposite this seat: neither its own nor the right one. */
export function oppositeDss(state: Pick<GameState, 'playerCount'>, seat: number): number[] {
  const right = rightDs(state, seat);
  return Array.from({ length: state.playerCount }, (_, s) => s).filter((s) => s !== seat && s !== right);
}

/** True on the starter's opening turn, which is a discard only. */
export function isOpeningTurn(state: GameState): boolean {
  return state.turnIndex === 0;
}

function hasDrawn(turn: TurnState): boolean {
  return turn.mainDraw !== null || turn.oppositeDraws.length > 0 || turn.tookFaceUp;
}

/** Applies one action for a seat. Never mutates the given state. */
export function applyAction(state: GameState, seat: number, action: Action): ActionResult {
  const next = structuredClone(state);
  try {
    referee(next, seat, action);
    return { ok: true, state: next };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: e.message };
    throw e;
  }
}

function fail(message: string): never {
  throw new RuleError(message);
}

/** Every turn ends with a discard, so lays and robberies must leave at least one tile on the rack. */
function checkTileLeftToDiscard(state: GameState, seat: number): void {
  const swapped = state.turn.swappedJokers ?? [];
  if (state.players[seat]!.rack.some((t) => !swapped.includes(t.id))) return;
  // A tile can still be drawn to discard.
  const turn = state.turn;
  const mainOpen =
    turn.mainDraw === null &&
    !turn.tookFaceUp &&
    (state.talon.length > 0 || state.discards.some((d) => d.length > 1) || state.discards[rightDs(state, seat)]!.length > 0);
  const canStillDraw =
    mainOpen || oppositeDss(state, seat).some((s) => !turn.oppositeDraws.includes(s) && state.discards[s]!.length > 0);
  if (!canStillDraw) fail('Keep one tile on your rack to discard.');
}

function referee(state: GameState, seat: number, action: Action): void {
  if (seat < 0 || seat >= state.playerCount) fail('No such player.');
  if (action.type === 'offerSwap') return offerSwap(state, seat, action.tileIds);
  if (action.type === 'nextRound') return nextRound(state);
  if (action.type === 'agreeToEnd') return agreeToEnd(state, seat, action.agree);
  if (state.phase !== 'play') fail('That is not possible right now.');
  if (state.turn.seat !== seat) fail('It is not your turn.');
  const turn = state.turn;
  // Games saved before swapped jokers went to the rack.
  if (!turn.swappedJokers) turn.swappedJokers = [];
  if (turn.pendingJoker) {
    state.players[seat]!.rack.push(turn.pendingJoker);
    turn.swappedJokers.push(turn.pendingJoker.id);
    turn.pendingJoker = null;
  }
  switch (action.type) {
    case 'draw':
      return draw(state, seat, action.source);
    case 'drawOpposite':
      return drawOpposite(state, seat, action.ds);
    case 'takeFaceUp':
      return takeFaceUp(state, seat);
    case 'lay':
      lay(state, seat, action.melds);
      return checkTileLeftToDiscard(state, seat);
    case 'extend':
      extend(state, seat, action.meldId, action.cells);
      return checkTileLeftToDiscard(state, seat);
    case 'rob':
      rob(state, seat, action.meldId, action.add, action.take);
      return checkTileLeftToDiscard(state, seat);
    case 'swapJoker':
      return swapJoker(state, seat, action.meldId, action.jokerId, action.tileId);
    case 'resetTurn':
      return resetTurn(state);
    case 'discard':
      return discard(state, seat, action.tileId);
  }
}

// ---------- swap ----------

function offerSwap(state: GameState, seat: number, tileIds: number[]): void {
  if (state.phase !== 'swap') fail('Swapping is only possible before the first move.');
  const player = state.players[seat]!;
  if (player.swapOffer !== null) fail('You have already answered the swap.');
  checkSwapOffer(player.rack, tileIds);
  player.swapOffer = tileIds.slice();
  if (state.players.every((p) => p.swapOffer !== null)) {
    const transfers = resolveSwaps(
      state.players.map((p) => p.swapOffer!),
      state.starter,
    );
    const moving = transfers.map((t) => ({ ...t, tile: takeFromRack(state.players[t.from]!, t.tileId) }));
    for (const t of moving) {
      state.players[t.to]!.rack.push(t.tile);
      state.swapReceived[t.to]!.push(t.tileId);
    }
    state.phase = 'play';
  }
}

// ---------- draws ----------

/** Draws may come before or after laying (Dave, 2026-12-15). */
function checkCanDraw(state: GameState): void {
  if (isOpeningTurn(state)) fail('The first player only discards on the opening turn.');
}

/** Puts a drawn tile on the rack; an undo of this turn's lays keeps it. */
function giveDrawn(state: GameState, seat: number, tile: Tile): void {
  state.players[seat]!.rack.push(tile);
  state.turn.snapshot?.players[seat]!.rack.push(structuredClone(tile));
  state.turn.drawnIds.push(tile.id);
}

function draw(state: GameState, seat: number, source: 'talon' | 'right'): void {
  checkCanDraw(state);
  const turn = state.turn;
  if (turn.mainDraw) fail('You can draw only one tile from the talon or the right DS.');
  if (turn.tookFaceUp) fail('After taking the face-up tile you cannot draw from the talon or the right DS.');
  if (source === 'talon') {
    if (state.talon.length === 0) refillTalon(state);
    if (state.talon.length === 0) fail('The talon is empty.');
    giveDrawn(state, seat, state.talon.pop()!);
  } else {
    const ds = state.discards[rightDs(state, seat)]!;
    if (ds.length === 0) fail('The DS on your right is empty.');
    giveDrawn(state, seat, ds.pop()!);
  }
  turn.mainDraw = source;
}

/** When the talon is empty, the DSs (except each top tile) are shuffled into a new talon. */
function refillTalon(state: GameState): void {
  const rng = createRng(state.rngState);
  const pool: Tile[] = [];
  for (const ds of state.discards) pool.push(...ds.splice(0, Math.max(0, ds.length - 1)));
  state.talon = shuffle(rng, pool);
  state.rngState = rng.state();
}

function drawOpposite(state: GameState, seat: number, ds: number): void {
  checkCanDraw(state);
  const turn = state.turn;
  if (!oppositeDss(state, seat).includes(ds)) fail('That is not an opposite DS.');
  if (turn.oppositeDraws.includes(ds)) fail('You already took from that DS this turn.');
  const pile = state.discards[ds]!;
  if (pile.length === 0) fail('That DS is empty.');
  giveDrawn(state, seat, pile.pop()!);
  turn.oppositeDraws.push(ds);
}

function takeFaceUp(state: GameState, seat: number): void {
  const turn = state.turn;
  if (isOpeningTurn(state) || turn.cycle < 2) fail('The face-up tile can only be taken to go out.');
  if (!state.faceUp) fail('The face-up tile is gone.');
  if (turn.mainDraw) fail('The face-up tile cannot be taken after drawing from the talon or the right DS.');
  if (turn.tookFaceUp) fail('You already took the face-up tile.');
  startPlays(state);
  state.players[seat]!.rack.push(state.faceUp);
  turn.drawnIds.push(state.faceUp.id);
  state.faceUp = null;
  turn.tookFaceUp = true;
}

// ---------- plays ----------

/** Laying may come before drawing (Dave, 2026-12-15); the draw is still needed before the discard. */
function checkCanPlay(state: GameState): void {
  if (state.turn.cycle < 2) fail('Nobody may lay melds in the first cycle.');
}

function startPlays(state: GameState): void {
  if (state.turn.snapshot) return;
  state.turn.snapshot = structuredClone({
    players: state.players,
    melds: state.melds,
    faceUp: state.faceUp,
    nextMeldId: state.nextMeldId,
  });
}

function resetTurn(state: GameState): void {
  const snap = state.turn.snapshot;
  if (!snap) return;
  state.players = snap.players;
  state.melds = snap.melds;
  state.faceUp = snap.faceUp;
  state.nextMeldId = snap.nextMeldId;
  state.turn.snapshot = null;
  state.turn.swappedJokers = [];
  if (state.turn.tookFaceUp && snap.faceUp) state.turn.drawnIds = state.turn.drawnIds.filter((id) => id !== snap.faceUp!.id);
  state.turn.tookFaceUp = false;
}

/** Removes a tile from the rack. */
function takeTile(state: GameState, seat: number, tileId: number): Tile {
  return takeFromRack(state.players[seat]!, tileId);
}

function takeFromRack(player: PlayerState, tileId: number): Tile {
  const i = player.rack.findIndex((t) => t.id === tileId);
  if (i < 0) fail('That tile is not on your rack.');
  return player.rack.splice(i, 1)[0]!;
}

function lay(state: GameState, seat: number, specs: MeldSpec[]): void {
  checkCanPlay(state);
  if (specs.length === 0) fail('Lay at least one meld.');
  const rules = roundRules(state.round);
  const player = state.players[seat]!;
  const ids = specs.flatMap((s) => s.cells.map((c) => c.tileId));
  if (new Set(ids).size !== ids.length) fail('A tile is used twice.');
  if (player.firstMeldCycle === null) {
    if (!specs.some((s) => s.kind === 'run')) fail(`Your first meld in round ${state.round} needs a run.`);
    if (rules.firstMeldNeedsSet && !specs.some((s) => s.kind === 'set')) {
      fail(`Your first meld in round ${state.round} needs a run and a set.`);
    }
  }
  startPlays(state);
  for (const spec of specs) {
    const meld = buildMeld(state, seat, spec);
    state.melds.push(meld);
  }
  if (player.firstMeldCycle === null) player.firstMeldCycle = state.turn.cycle;
}

function lookupTile(state: GameState, seat: number, tileId: number): Tile {
  const tile = state.players[seat]!.rack.find((t) => t.id === tileId);
  if (!tile) fail('That tile is not on your rack.');
  return tile;
}

function buildMeld(state: GameState, seat: number, spec: MeldSpec): Meld {
  const rules = roundRules(state.round);
  const id = state.nextMeldId++;
  if (spec.kind === 'run') {
    const cells: RunCell[] = spec.cells.map((c) => ({ tile: lookupTile(state, seat, c.tileId), pos: c.pos }));
    const color = checkRunCells(cells, rules.minRun);
    cells.sort((a, b) => a.pos - b.pos);
    for (const c of spec.cells) takeTile(state, seat, c.tileId);
    const meld: RunMeld = { id, owner: seat, kind: 'run', color, cells, ownerPoints: 0 };
    meld.ownerPoints = meldPoints(meld);
    return meld;
  }
  const cells: SetCell[] = spec.cells.map((c) => ({ tile: lookupTile(state, seat, c.tileId), color: c.color }));
  const value = checkSetCells(cells, rules, gameColors(state.settings), 'lay');
  for (const c of spec.cells) takeTile(state, seat, c.tileId);
  const meld: SetMeld = { id, owner: seat, kind: 'set', value, cells, ownerPoints: 0 };
  meld.ownerPoints = meldPoints(meld);
  return meld;
}

function findMeld(state: GameState, meldId: number): Meld {
  const meld = state.melds.find((m) => m.id === meldId);
  if (!meld) fail('No such meld.');
  return meld;
}

function runEnds(meld: RunMeld): { min: number; max: number } {
  return { min: meld.cells[0]!.pos, max: meld.cells[meld.cells.length - 1]!.pos };
}

function checkRunTile(tile: Tile, color: Color, pos: number | undefined): number {
  if (pos === undefined || !Number.isInteger(pos) || pos < 1 || pos > 14) fail('Say where the tile goes in the run.');
  if (!tile.joker && (tile.color !== color || tile.value !== valueAtPos(pos))) {
    fail('That tile does not fit there.');
  }
  return pos;
}

/** Adds tiles to one's own meld. Not robbery; raises the meld's points. */
function extend(state: GameState, seat: number, meldId: number, specs: CellSpec[]): void {
  checkCanPlay(state);
  const meld = findMeld(state, meldId);
  if (meld.owner !== seat) fail('You can only add to your own melds without robbing.');
  if (specs.length === 0) fail('Add at least one tile.');
  const ids = specs.map((s) => s.tileId);
  if (new Set(ids).size !== ids.length) fail('A tile is used twice.');
  startPlays(state);
  if (meld.kind === 'run') {
    const { min, max } = runEnds(meld);
    const added = specs.map((s) => {
      const tile = lookupTile(state, seat, s.tileId);
      return { tile, pos: checkRunTile(tile, meld.color, s.pos) };
    });
    const below = added.filter((c) => c.pos < min).map((c) => c.pos).sort((a, b) => b - a);
    const above = added.filter((c) => c.pos > max).map((c) => c.pos).sort((a, b) => a - b);
    if (below.length + above.length !== added.length) fail('Tiles can only be added at the ends of a run.');
    below.forEach((p, i) => p !== min - 1 - i && fail('Tiles added to a run must follow on without gaps.'));
    above.forEach((p, i) => p !== max + 1 + i && fail('Tiles added to a run must follow on without gaps.'));
    for (const s of specs) takeTile(state, seat, s.tileId);
    meld.cells.push(...added);
    meld.cells.sort((a, b) => a.pos - b.pos);
    meld.ownerPoints += added.reduce((sum, c) => sum + positionPoints(c.pos), 0);
  } else {
    if (state.round === 4) fail('Sets cannot be added to in round 4.');
    const added: SetCell[] = specs.map((s) => {
      if (!s.color) fail('Say which colour the tile counts as.');
      return { tile: lookupTile(state, seat, s.tileId), color: s.color };
    });
    checkSetCells([...meld.cells, ...added], roundRules(state.round), gameColors(state.settings), 'max');
    const real = added.find((c) => !c.tile.joker);
    if (real && real.tile.value !== meld.value) fail('All tiles of a set must have the same number.');
    for (const s of specs) takeTile(state, seat, s.tileId);
    meld.cells.push(...added);
    meld.ownerPoints += added.length * positionPoints(meld.value);
  }
}

/**
 * Robbery (rablás): add one tile to another player's meld and take tiles of
 * the same points out of it. The meld's owner keeps scoring the meld's value
 * from before the robbery.
 */
function rob(state: GameState, seat: number, meldId: number, add: CellSpec, take: number[]): void {
  checkCanPlay(state);
  const player = state.players[seat]!;
  checkCanRob(state, seat, 'rob');
  const meld = findMeld(state, meldId);
  if (meld.owner === seat) fail('You cannot rob your own meld.');
  if (new Set(take).size !== take.length) fail('A tile is taken twice.');
  const tile = lookupTile(state, seat, add.tileId);
  startPlays(state);

  if (meld.kind === 'run') {
    const { min, max } = runEnds(meld);
    const pos = checkRunTile(tile, meld.color, add.pos);
    if (pos !== min - 1 && pos !== max + 1) fail('In a run, the new tile goes on an end.');
    const x = positionPoints(pos);
    const newMin = Math.min(min, pos);
    const newMax = Math.max(max, pos);
    const taken = take.map((id) => {
      const cell = meld.cells.find((c) => c.tile.id === id);
      if (!cell) fail('That tile is not in the meld.');
      if (cell.tile.joker) fail('A robber never takes a joker.');
      if (cell.pos === newMin || cell.pos === newMax) fail('Only middle tiles can be taken; both end tiles stay.');
      return cell;
    });
    const sum = taken.reduce((s, c) => s + positionPoints(c.pos), 0);
    if (sum > x) fail(`You can take at most ${x} points for that tile.`);
    takeTile(state, seat, add.tileId);
    meld.cells = meld.cells.filter((c) => !take.includes(c.tile.id));
    meld.cells.push({ tile, pos });
    meld.cells.sort((a, b) => a.pos - b.pos);
    for (const c of taken) player.stolen.push({ tile: c.tile, points: positionPoints(c.pos) });
    player.substitutePoints += x - sum;
    player.robs = [...(player.robs ?? []), x];
    meld.robbed = true;
    return;
  }

  // Sets
  const color = add.color;
  if (!color) fail('Say which colour the tile counts as.');
  if (!tile.joker && (tile.value !== meld.value || tile.color !== color)) fail('That tile does not fit this set.');
  if (!gameColors(state.settings).includes(color)) fail('That colour is not used in this game.');
  const x = positionPoints(meld.value);
  let eligible: SetCell[];
  if (state.round === 2) {
    if (meld.cells.length >= 4) fail('A set with all 4 colours cannot be robbed.');
    if (meld.cells.some((c) => c.color === color)) fail('Add the missing colour.');
    eligible = meld.cells.filter((c) => !c.tile.joker);
  } else if (state.round === 6) {
    const dup = duplicatedColor(meld);
    if (!dup) fail('This set cannot be robbed.');
    if (color === dup) fail('Rob with a colour other than the one that is twice in the set.');
    eligible = meld.cells.filter((c) => !c.tile.joker && c.color === dup);
    if (eligible.length === 0) fail('Only jokers stand for the doubled colour: swap a joker instead of robbing.');
  } else {
    fail(`Sets cannot be robbed in round ${state.round}.`);
  }
  if (take.length > 1) fail('Take one tile from a set.');
  if (take.length !== 1) fail('Choose the one tile to take.');
  const takenCell = eligible.find((c) => c.tile.id === take[0]);
  if (!takenCell) fail('That tile cannot be taken from this set.');
  takeTile(state, seat, add.tileId);
  meld.cells = meld.cells.filter((c) => c !== takenCell);
  player.stolen.push({ tile: takenCell.tile, points: x });
  player.robs = [...(player.robs ?? []), x];
  meld.cells.push({ tile, color });
  meld.robbed = true;
}

/** Robbing and joker swaps start in the cycle after the player's first meld. */
function checkCanRob(state: GameState, seat: number, what: string): void {
  const first = state.players[seat]!.firstMeldCycle;
  if (first === null || first >= state.turn.cycle) fail(`You can ${what} from the cycle after your first meld.`);
}

/** Takes a joker from any meld by putting the real tile in its place; the joker goes to the rack and must be laid this turn. */
function swapJoker(state: GameState, seat: number, meldId: number, jokerId: number, tileId: number): void {
  checkCanPlay(state);
  checkCanRob(state, seat, 'swap a joker');
  const meld = findMeld(state, meldId);
  const tile = lookupTile(state, seat, tileId);
  if (tile.joker) fail('Put the real tile in the joker’s place.');
  startPlays(state);
  if (meld.kind === 'run') {
    const cell = meld.cells.find((c) => c.tile.id === jokerId && c.tile.joker);
    if (!cell) fail('No such joker in that meld.');
    if (tile.color !== meld.color || tile.value !== valueAtPos(cell.pos)) fail('That tile is not the one the joker stands for.');
    takeTile(state, seat, tileId);
    takeSwappedJoker(state, seat, cell.tile);
    cell.tile = tile;
  } else {
    const cell = meld.cells.find((c) => c.tile.id === jokerId && c.tile.joker);
    if (!cell) fail('No such joker in that meld.');
    if (tile.value !== meld.value) fail('That tile is not the one the joker stands for.');
    // A joker in a set stands for any colour the set is missing (Dave, 2026-12-16): on J-Y5-G5,
    // R5 or B5 can replace it. The real tiles must still make a valid set afterwards.
    if (tile.color !== cell.color) {
      const counts = new Map<Color, number>();
      for (const c of meld.cells) if (c !== cell && !c.tile.joker) counts.set(c.color, (counts.get(c.color) ?? 0) + 1);
      counts.set(tile.color, (counts.get(tile.color) ?? 0) + 1);
      const doubles = [...counts.values()].filter((n) => n === 2).length;
      const ok = [...counts.values()].every((n) => n <= 2) && (state.round === 6 && meld.cells.length === 5 ? doubles <= 1 : doubles === 0);
      if (!ok) fail('That colour is already in the set.');
      // Another joker that stood for this colour now stands for the one this joker had.
      const other = meld.cells.find((c) => c !== cell && c.tile.joker && c.color === tile.color);
      if (other && !(state.round === 6 && meld.cells.length === 5)) other.color = cell.color;
      cell.color = tile.color;
    }
    takeTile(state, seat, tileId);
    takeSwappedJoker(state, seat, cell.tile);
    cell.tile = tile;
  }
}

function takeSwappedJoker(state: GameState, seat: number, joker: Tile): void {
  state.players[seat]!.jokerSwaps = (state.players[seat]!.jokerSwaps ?? 0) + 1;
  state.players[seat]!.rack.push(joker);
  state.turn.swappedJokers.push(joker.id);
}

// ---------- discard, winning, scoring ----------

function anyDrawPossible(state: GameState, seat: number): boolean {
  if (state.talon.length > 0) return true;
  if (state.discards.some((ds) => ds.length > 1)) return true; // talon can be refilled
  if (state.discards[rightDs(state, seat)]!.length > 0) return true;
  return oppositeDss(state, seat).some((s) => state.discards[s]!.length > 0);
}

function discard(state: GameState, seat: number, tileId: number): void {
  const turn = state.turn;
  if (!isOpeningTurn(state) && !hasDrawn(turn)) {
    if (anyDrawPossible(state, seat)) fail('Draw first.');
  }
  const player = state.players[seat]!;
  if (turn.tookFaceUp && player.rack.length !== 1) fail('With the face-up tile you must go out this turn.');
  if ((turn.swappedJokers ?? []).some((id) => player.rack.some((t) => t.id === id))) fail('Lay the swapped joker before you discard.');
  const tile = takeFromRack(player, tileId);
  state.discards[seat]!.push(tile);
  if (turn.snapshot) {
    // The table changed this turn: a round that looked stuck is moving again.
    state.lastPlayTurn = state.turnIndex;
    for (const p of state.players) p.agreesToEnd = false;
  }
  if (player.rack.length === 0) return endRound(state, seat);
  if (!isOpeningTurn(state) && !hasDrawn(turn) && !state.players.some((_, s) => anyDrawPossible(state, s))) {
    return endRound(state, null);
  }
  // The talon never waits empty: once it runs out, the DSs (except each top tile) become a new talon.
  if (state.talon.length === 0 && state.discards.some((ds) => ds.length > 1)) refillTalon(state);
  state.turnIndex++;
  const nextSeat = (seat + 1) % state.playerCount;
  state.turn = newTurn(nextSeat, Math.floor(state.turnIndex / state.playerCount) + 1);
}

function endRound(state: GameState, winner: number | null): void {
  let winType: WinType | null = null;
  if (winner !== null) {
    const p = state.players[winner]!;
    const laidThisTurn = p.firstMeldCycle === state.turn.cycle;
    if (!laidThisTurn) winType = 'normal';
    else winType = state.turn.cycle === 2 ? 'superRummy' : 'rummy';
  }
  const scores = state.players.map((p, s): PlayerRoundScore => {
    const meldPts = state.melds.filter((m) => m.owner === s).reduce((sum, m) => sum + m.ownerPoints, 0);
    const stolenPts = p.stolen.reduce((sum, t) => sum + t.points, 0) + p.substitutePoints;
    const rackPts = p.rack.reduce((sum, t) => sum + rackPoints(t, state.settings), 0);
    if (s === winner) {
      const bonus = WIN_BONUS[winType!];
      return { meldPoints: meldPts, stolenPoints: stolenPts, rackPoints: 0, bonus, total: meldPts + stolenPts + bonus, noMeld: false };
    }
    if (p.firstMeldCycle === null) {
      return { meldPoints: 0, stolenPoints: 0, rackPoints: rackPts, bonus: 0, total: -100, noMeld: true };
    }
    return { meldPoints: meldPts, stolenPoints: stolenPts, rackPoints: rackPts, bonus: 0, total: meldPts + stolenPts - rackPts, noMeld: false };
  });
  state.roundResults.push({
    winner,
    winType,
    scores,
    cycle: state.turn.cycle,
    firstMeldCycle: state.players.map((p) => p.firstMeldCycle),
    robs: state.players.map((p) => p.robs ?? []),
    jokerSwaps: state.players.map((p) => p.jokerSwaps ?? 0),
    dealId: state.dealId,
    faceUpOut: winner !== null && state.turn.tookFaceUp,
  });
  state.totals = state.totals.map((t, s) => t + scores[s]!.total);
  state.phase = 'roundOver';
}

/**
 * A stuck round (nobody will discard what others need) ends when every player
 * agrees. Nobody wins; everyone scores the state of the game.
 */
function agreeToEnd(state: GameState, seat: number, agree: boolean): void {
  if (state.phase !== 'play') fail('That is not possible right now.');
  state.players[seat]!.agreesToEnd = agree;
  if (state.players.every((p) => p.agreesToEnd)) endRound(state, null);
}

function nextRound(state: GameState): void {
  if (state.phase !== 'roundOver') fail('The round is not over yet.');
  if (state.round === 6 || state.settings.onlyRound) {
    state.phase = 'matchOver';
    return;
  }
  startRound(state, (state.round + 1) as RoundNumber, (state.dealer + 1) % state.playerCount);
}

/** Final places: highest total first; tied players share the place. */
export function standings(state: Pick<GameState, 'totals'>): { seat: number; total: number; place: number }[] {
  const rows = state.totals.map((total, seat) => ({ seat, total, place: 0 }));
  rows.sort((a, b) => b.total - a.total);
  rows.forEach((r) => (r.place = rows.findIndex((o) => o.total === r.total) + 1));
  return rows;
}
