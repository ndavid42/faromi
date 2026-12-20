/**
 * Farömi bots. A bot sees only its own PlayerView (what a human in that seat
 * sees) and answers with one action at a time; playBotTurn drives it.
 */
import {
  type Action,
  type CellSpec,
  type Color,
  type GameState,
  type Meld,
  type PlayerView,
  type Tile,
  applyAction,
  duplicatedColor,
  gameColors,
  oppositeDss,
  positionPoints,
  rackPoints,
  rightDs,
  roundRules,
  viewFor,
} from '@faromi/engine';
import { findMelds } from './finder.js';

export type BotLevel = 'easy' | 'normal' | 'hard';

export interface Personality {
  id: string;
  /** Hungarian name shown in the game. */
  name: string;
  level: BotLevel;
  /** How readily it robs and swaps jokers (0..1). */
  robbing: number;
  /** How readily it takes opposite DS tops that only help later (0..1). */
  collecting: number;
  /** How hard it avoids discarding tiles others can use (0..1). */
  caution: number;
  /**
   * Hard bots: holds back its first meld of the round, aiming to lay everything at once and go
   * out with a táblagyőzelem, while at most this many tiles are missing (0 or unset: never).
   */
  rummy?: number;
}

export const PERSONALITIES: Personality[] = [
  { id: 'kata', name: 'Kata', level: 'easy', robbing: 0, collecting: 0, caution: 0 },
  { id: 'tibi', name: 'Tibi', level: 'easy', robbing: 0, collecting: 0.2, caution: 0.2 },
  { id: 'bence', name: 'Bence', level: 'normal', robbing: 1, collecting: 0.5, caution: 0.5 },
  { id: 'olga', name: 'Olga', level: 'normal', robbing: 0.6, collecting: 0.2, caution: 1 },
  { id: 'gizi', name: 'Gizi', level: 'normal', robbing: 0.7, collecting: 1, caution: 0.6 },
  { id: 'zoli', name: 'Zoli', level: 'hard', robbing: 1, collecting: 0.6, caution: 1, rummy: 3 },
  { id: 'erzsi', name: 'Erzsi', level: 'hard', robbing: 0.9, collecting: 0.9, caution: 0.8, rummy: 5 },
];

const keyOf = (t: Tile) => `${t.color}${t.value}`;

interface Ctx {
  view: PlayerView;
  me: number;
  bot: Personality;
  colors: Color[];
  rack: Tile[];
  myMelds: Meld[];
  laid: boolean;
  canRob: boolean;
  drawn: boolean;
  /** Plays (lay, extend, rob) can be made this turn. */
  canPlay: boolean;
  /** Hard bots: copies of each tile (colour+value) the bot cannot see anywhere, 0 to 2. */
  unseen: (color: Color, value: number) => number;
}

function context(view: PlayerView, bot: Personality): Ctx {
  const me = view.seat;
  const turn = view.turn;
  const first = view.firstMeldCycle[me] ?? null;
  return {
    view,
    me,
    bot,
    colors: gameColors(view.settings),
    rack: view.rack,
    myMelds: view.melds.filter((m) => m.owner === me),
    laid: first !== null,
    canRob: first !== null && first < turn.cycle,
    drawn: turn.mainDraw !== null || turn.oppositeDraws.length > 0 || turn.tookFaceUp,
    canPlay: turn.cycle >= 2 && view.turn.seat === me,
    unseen: unseenCounter(view),
  };
}

/**
 * What a careful player keeps track of: every numbered tile they can see (own rack, all melds,
 * discard tops, stolen tiles). Whatever is not seen may still come.
 */
function unseenCounter(view: PlayerView): (color: Color, value: number) => number {
  const seen = new Map<string, number>();
  const see = (t: Tile | null | undefined) => {
    if (t && !t.joker) seen.set(keyOf(t), (seen.get(keyOf(t)) ?? 0) + 1);
  };
  view.rack.forEach(see);
  for (const m of view.melds) for (const c of m.cells) see(c.tile);
  for (const d of view.discards) see(d.top);
  for (const st of view.stolen) for (const x of st) see(x.tile);
  see(view.faceUp);
  return (color, value) => {
    const v = value === 14 ? 1 : value;
    if (v < 1 || v > 13) return 0;
    return Math.max(0, 2 - (seen.get(`${color}${v}`) ?? 0));
  };
}

/**
 * Hard bots: how many still-unseen tiles would join this one into a meld. A tile whose partners
 * are all gone is dead weight, whatever it looks like on the rack.
 */
function outs(tile: Tile, ctx: Ctx): number {
  if (tile.joker) return 50;
  const u = ctx.unseen;
  const v = tile.value;
  const near = (d: number) => {
    const w = v + d;
    if (w === 14 || (v === 13 && d === 1)) return u(tile.color, 1);
    return w >= 1 && w <= 13 ? u(tile.color, w) : 0;
  };
  let o = 3 * (near(-1) + near(1)) + 1.5 * (near(-2) + near(2));
  if (roundRules(ctx.view.round).setsAllowed) for (const c of ctx.colors) if (c !== tile.color) o += 2 * u(c, v);
  return o;
}

// ---------- evaluation helpers ----------

/** Where a tile could be added at an end of a meld (run end or missing set colour), or null. */
function fitsMeld(meld: Meld, tile: Tile, ctx: Ctx, asRobbery: boolean): CellSpec | null {
  const round = ctx.view.round;
  if (meld.kind === 'run') {
    const min = meld.cells[0]!.pos;
    const max = meld.cells[meld.cells.length - 1]!.pos;
    if (tile.joker) return max < 14 ? { tileId: tile.id, pos: max + 1 } : min > 1 ? { tileId: tile.id, pos: min - 1 } : null;
    if (tile.color !== meld.color) return null;
    const pos = tile.value === 1 && max === 13 ? 14 : tile.value;
    return pos === min - 1 || pos === max + 1 ? { tileId: tile.id, pos } : null;
  }
  if (round === 4 || tile.joker) return null;
  if (tile.value !== meld.value) return null;
  const present = meld.cells.map((c) => c.color);
  if (round === 2) return present.length < 4 && !present.includes(tile.color) ? { tileId: tile.id, color: tile.color } : null;
  if (round === 6 && asRobbery) {
    const dup = duplicatedColor(meld);
    const realDup = meld.cells.some((c) => c.color === dup && !c.tile.joker);
    return dup && tile.color !== dup && realDup ? { tileId: tile.id, color: tile.color } : null;
  }
  return null;
}

/** How much a tile is worth keeping on the rack: higher means keep. */
function usefulness(tile: Tile, rack: Tile[], ctx: Ctx): number {
  if (tile.joker) return 1000;
  const others = rack.filter((t) => t.id !== tile.id && !t.joker);
  let score = 0;
  for (const o of others) {
    if (o.color === tile.color) {
      const d = Math.abs(o.value - tile.value);
      if (d === 1 || (tile.value === 1 && o.value === 13) || (tile.value === 13 && o.value === 1)) score += 10;
      else if (d === 2) score += 5;
      else if (d === 0) score += 1;
    } else if (o.value === tile.value && roundRules(ctx.view.round).setsAllowed) {
      score += 7;
    }
  }
  // Tiles that fit my own melds are worth laying, so keep them.
  if (ctx.myMelds.some((m) => fitsMeld(m, tile, ctx, false))) score += 30;
  // High tiles cost more if they stay on the rack.
  score -= positionPoints(tile.value) * 0.6;
  if (ctx.bot.level === 'hard') score += outs(tile, ctx) * 1.2 - 9;
  return score;
}

/** How dangerous a discard is: others could lay or rob with it. */
function danger(tile: Tile, ctx: Ctx): number {
  if (tile.joker) return 100;
  let d = 0;
  // The next player draws from my discard pile, so feeding their melds is worst.
  const next = (ctx.me + 1) % ctx.view.playerCount;
  for (const m of ctx.view.melds) {
    if (m.owner === ctx.me) {
      if (fitsMeld(m, tile, ctx, true)) d += 4;
    } else if (fitsMeld(m, tile, ctx, true) || (ctx.bot.level === 'hard' && fitsMeld(m, tile, ctx, false))) {
      d += ctx.bot.level === 'hard' && m.owner === next ? 18 : 10;
    }
  }
  return d;
}

/** Best melds the rack can lay now (respecting the first-meld requirement). */
function plan(rack: Tile[], ctx: Ctx, keep = 1) {
  return findMelds(rack, { round: ctx.view.round, colors: ctx.colors, firstMeld: !ctx.laid, keep });
}

/** Tiles of a plan's leftovers that can extend my own melds (one pass, chained). */
function extensions(leftover: Tile[], ctx: Ctx, keep: number): { meld: Meld; cell: CellSpec }[] {
  const out: { meld: Meld; cell: CellSpec }[] = [];
  const melds = structuredClone(ctx.myMelds);
  let pool = leftover.filter((t) => !t.joker);
  let progress = true;
  while (progress && pool.length > keep) {
    progress = false;
    for (const tile of pool) {
      const meld = melds.find((m) => fitsMeld(m, tile, ctx, false));
      if (!meld) continue;
      const cell = fitsMeld(meld, tile, ctx, false)!;
      out.push({ meld: ctx.myMelds.find((m) => m.id === meld.id)!, cell });
      if (meld.kind === 'run') {
        meld.cells.push({ tile, pos: cell.pos! });
        meld.cells.sort((a, b) => a.pos - b.pos);
      } else meld.cells.push({ tile, color: cell.color! });
      pool = pool.filter((t) => t.id !== tile.id);
      progress = true;
      break;
    }
  }
  return out;
}

/** Tiles left after laying the best plan and extending own melds. */
function leftoverAfterPlan(rack: Tile[], ctx: Ctx): Tile[] {
  const p = plan(rack, ctx, 1);
  const left = rack.filter((t) => p.leftover.includes(t.id));
  if (!ctx.laid && p.melds.length === 0) return left;
  const ext = extensions(left, ctx, 1);
  return left.filter((t) => !ext.some((e) => e.cell.tileId === t.id));
}

/** Would this rack go out (one tile left to discard) this turn? */
function canGoOut(rack: Tile[], ctx: Ctx): boolean {
  return leftoverAfterPlan(rack, ctx).length <= 1;
}

/** Value of having a tile on top of the rack, for draw decisions. */
function gain(tile: Tile, ctx: Ctx): number {
  const before = plan(ctx.rack, ctx, 0).used;
  const after = plan([...ctx.rack, tile], ctx, 0).used;
  const playable = after > before ? 50 + (after - before) * 5 : 0;
  const fitsOwn = ctx.myMelds.some((m) => fitsMeld(m, tile, ctx, false)) ? 30 : 0;
  const fitsRob = ctx.canRob && ctx.view.melds.some((m) => m.owner !== ctx.me && fitsMeld(m, tile, ctx, true)) ? 20 * ctx.bot.robbing : 0;
  return playable + fitsOwn + fitsRob + usefulness(tile, ctx.rack, ctx);
}

// ---------- decisions ----------

/** Tuning knobs for holdForRummy (exported for the benchmark). */
export const RUMMY_TUNING = { lastCycle: 99, maxLaidOthers: 3, needOuts: true, laidPenalty: 1 };

/**
 * Going rummy (táblagyőzelem: laying everything in one turn and going out) is worth 200 instead
 * of 100, or 300 in the second cycle. A hard bot that could lay its first meld keeps it back
 * when only a few tiles are missing and it still looks safe: early in the round, nobody (or at
 * most one other player) has laid yet, and the missing tiles can still come. Waiting too long is
 * costly, because a player without melds scores -100 when someone else goes out.
 */
function holdForRummy(ctx: Ctx): boolean {
  const max = ctx.bot.rummy ?? 0;
  if (max <= 0 || ctx.laid) return false;
  const left = leftoverAfterPlan(ctx.rack, ctx);
  if (left.length <= 1) return false; // goes out right now: lay it all
  const missing = left.length - 1; // one leftover tile is the last discard
  const othersLaid = ctx.view.hasLaid.filter((h, i) => h && i !== ctx.me).length;
  if (missing > max - (othersLaid > 0 ? RUMMY_TUNING.laidPenalty : 0)) return false;
  if (ctx.view.turn.cycle > RUMMY_TUNING.lastCycle || othersLaid > RUMMY_TUNING.maxLaidOthers) return false;
  if (RUMMY_TUNING.needOuts && left.filter((t) => outs(t, ctx) > 0).length < missing) return false;
  return true;
}

function chooseDraw(ctx: Ctx): Action | null {
  const { view, bot } = ctx;
  const turn = view.turn;
  const me = ctx.me;
  // Go out with the face-up tile when it makes that possible.
  if (view.faceUp && turn.cycle >= 2 && !turn.mainDraw && !turn.tookFaceUp && canGoOut([...ctx.rack, view.faceUp], ctx)) {
    return { type: 'takeFaceUp' };
  }
  if (!turn.mainDraw && !turn.tookFaceUp) {
    const rightTop = view.discards[rightDs(fakeState(view), me)]!.top;
    if (rightTop && (bot.level !== 'easy' ? rightTop.joker || gain(rightTop, ctx) >= (bot.level === 'hard' ? 40 : 45) : plan([...ctx.rack, rightTop], ctx, 0).used > plan(ctx.rack, ctx, 0).used)) {
      return { type: 'draw', source: 'right' };
    }
    if (view.talonCount > 0 || view.discards.some((d) => d.count > 1)) return { type: 'draw', source: 'talon' };
    if (rightTop) return { type: 'draw', source: 'right' };
  }
  if (bot.level !== 'easy') {
    for (const ds of oppositeDss(fakeState(view), me)) {
      if (turn.oppositeDraws.includes(ds)) continue;
      const top = view.discards[ds]!.top;
      if (!top) continue;
      const threshold = (bot.level === 'hard' ? 62 : 70) - 40 * bot.collecting;
      if (top.joker || gain(top, ctx) >= threshold) return { type: 'drawOpposite', ds };
    }
  }
  return null;
}

function choosePlay(ctx: Ctx): Action | null {
  if (!ctx.canPlay) return null;
  const { view, bot } = ctx;
  const p = plan(ctx.rack, ctx, 1);
  // First meld or further melds.
  if (p.melds.length > 0 && (ctx.laid || p.used > 0) && !holdForRummy(ctx)) {
    return { type: 'lay', melds: p.melds };
  }
  if (!ctx.laid) return null;
  const left = ctx.rack.filter((t) => p.leftover.includes(t.id));
  // Add to my own melds.
  const ext = extensions(left, ctx, 1);
  if (ext.length > 0) return { type: 'extend', meldId: ext[0]!.meld.id, cells: [ext[0]!.cell] };
  if (bot.level === 'easy' || !ctx.canRob) return null;

  // Joker swap: put a spare real tile in a joker's place and add the joker to my run.
  const myRun = ctx.myMelds.find((m) => m.kind === 'run' && (m.cells[0]!.pos > 1 || m.cells[m.cells.length - 1]!.pos < 14));
  if (myRun && bot.robbing > 0.3 && left.length > 1) {
    for (const m of view.melds) {
      for (const c of m.cells) {
        if (!c.tile.joker) continue;
        const want = m.kind === 'run' ? { color: m.color, value: (c as { pos: number }).pos === 14 ? 1 : (c as { pos: number }).pos } : { color: (c as { color: Color }).color, value: m.value };
        const real = left.find((t) => !t.joker && t.color === want.color && t.value === want.value);
        if (real) return { type: 'swapJoker', meldId: m.id, jokerId: c.tile.id, tileId: real.id };
      }
    }
  }

  // Robbery with spare tiles (never a joker unless it is the pending one).
  if (left.length > 1 && bot.robbing > 0 && bot.level === 'hard') {
    // Rob with the spare tile that is worth the most and least useful to keep.
    let best: { action: Action; score: number } | null = null;
    for (const tile of left) {
      if (tile.joker) continue;
      for (const m of view.melds) {
        if (m.owner === ctx.me) continue;
        const add = fitsMeld(m, tile, ctx, true);
        if (!add) continue;
        const score = positionPoints(add.pos ?? (m.kind === 'set' ? m.value : 0)) - usefulness(tile, ctx.rack, ctx) * 0.1;
        if (!best || score > best.score) best = { action: { type: 'rob', meldId: m.id, add, take: chooseTake(m, add, ctx) }, score };
      }
    }
    if (best) return best.action;
  }
  if (left.length > 1 && bot.robbing > 0) {
    for (const tile of left) {
      if (tile.joker) continue;
      for (const m of view.melds) {
        if (m.owner === ctx.me) continue;
        const add = fitsMeld(m, tile, ctx, true);
        if (!add) continue;
        return { type: 'rob', meldId: m.id, add, take: chooseTake(m, add, ctx) };
      }
    }
  }
  return null;
}

/** Which tiles to take in a robbery: as many real middle points as the added tile is worth. */
function chooseTake(meld: Meld, add: CellSpec, ctx: Ctx): number[] {
  if (meld.kind === 'run') {
    const pos = add.pos!;
    const x = positionPoints(pos);
    const min = Math.min(meld.cells[0]!.pos, pos);
    const max = Math.max(meld.cells[meld.cells.length - 1]!.pos, pos);
    const middle = meld.cells.filter((c) => !c.tile.joker && c.pos !== min && c.pos !== max).sort((a, b) => positionPoints(b.pos) - positionPoints(a.pos));
    const take: number[] = [];
    let sum = 0;
    for (const c of middle) {
      if (sum + positionPoints(c.pos) <= x) {
        take.push(c.tile.id);
        sum += positionPoints(c.pos);
      }
    }
    return take;
  }
  if (ctx.view.round === 6) {
    const dup = duplicatedColor(meld);
    const cell = meld.cells.find((c) => c.color === dup && !c.tile.joker);
    return cell ? [cell.tile.id] : [];
  }
  const cell = meld.cells.find((c) => !c.tile.joker);
  return cell ? [cell.tile.id] : [];
}

/** Uses a joker taken by a joker swap (it is on the rack): add it to my meld, or lay it in a new meld. */
function usePendingJoker(ctx: Ctx): Action | null {
  const swapped = ctx.view.turn.swappedJokers ?? [];
  const joker = ctx.rack.find((t) => swapped.includes(t.id));
  if (!joker) return null;
  for (const m of ctx.myMelds) {
    const cell = fitsMeld(m, joker, ctx, false);
    if (cell) return { type: 'extend', meldId: m.id, cells: [cell] };
  }
  const p = findMelds(ctx.rack, { round: ctx.view.round, colors: ctx.colors, firstMeld: !ctx.laid, keep: 1 });
  if (p.melds.some((m) => m.cells.some((c) => c.tileId === joker.id))) return { type: 'lay', melds: p.melds };
  return { type: 'resetTurn' };
}

function chooseDiscard(ctx: Ctx, rng: () => number): Action {
  const rack = ctx.rack;
  if (rack.length === 1) return { type: 'discard', tileId: rack[0]!.id };
  const left = ctx.canPlay ? leftoverAfterPlan(rack, ctx) : rack;
  const pool = left.length > 0 ? left : rack;
  if (ctx.bot.level === 'easy' && rng() < 0.15) {
    const nonJoker = pool.filter((t) => !t.joker);
    const pick = (nonJoker.length ? nonJoker : pool)[Math.floor(rng() * (nonJoker.length || pool.length))]!;
    return { type: 'discard', tileId: pick.id };
  }
  let best = pool[0]!;
  let bestScore = Infinity;
  for (const t of pool) {
    const score = usefulness(t, rack, ctx) + danger(t, ctx) * ctx.bot.caution;
    if (score < bestScore) {
      best = t;
      bestScore = score;
    }
  }
  return { type: 'discard', tileId: best.id };
}

/** Only seat count and the DS layout are needed from the state for the geometry helpers. */
function fakeState(view: PlayerView): GameState {
  return { playerCount: view.playerCount } as GameState;
}

/**
 * The secret swap. In rounds 1, 3 and 5 only runs count, so the second copy of a tile is rarely
 * any use: offer it, unless both copies fit two runs being built. In rounds 2, 4 and 6 a pair can
 * become part of a set, so keep pairs. Easy bots and careful ones offer less.
 */
export function chooseSwap(view: PlayerView, bot: Personality): Action {
  if (view.mySwapOffer !== null || roundRules(view.round).setsAllowed) return { type: 'offerSwap', tileIds: [] };
  if (bot.level === 'easy' && bot.caution > 0) return { type: 'offerSwap', tileIds: [] };
  const rack = view.rack.filter((t) => !t.joker);
  const byKey = new Map<string, Tile[]>();
  for (const t of rack) byKey.set(keyOf(t), [...(byKey.get(keyOf(t)) ?? []), t]);
  const has = (color: Color, v: number) => rack.some((t) => t.color === color && (t.value === v || (v === 14 && t.value === 1)));
  const offer: number[] = [];
  for (const pair of byKey.values()) {
    if (pair.length < 2) continue;
    const t = pair[0]!;
    // Both copies are worth keeping only if each side of the tile has run partners.
    const below = has(t.color, t.value - 1) && has(t.color, t.value - 2);
    const above = has(t.color, t.value + 1) && has(t.color, t.value + 2);
    if (below && above) continue;
    offer.push(pair[1]!.id);
  }
  const max = bot.caution >= 1 ? 1 : bot.level === 'easy' ? 1 : 3;
  return { type: 'offerSwap', tileIds: offer.slice(0, max) };
}

/** The next action for a bot, from its own view only. */
export function nextAction(view: PlayerView, bot: Personality, rng: () => number): Action {
  if (view.phase === 'swap') return chooseSwap(view, bot);
  const ctx = context(view, bot);
  if (isOpening(view)) return chooseDiscard(ctx, rng);
  const pending = usePendingJoker(ctx);
  if (pending) return pending;
  if (!view.agreesToEnd[view.seat] && !ctx.drawn && roundLooksStuck(view)) return { type: 'agreeToEnd', agree: true };
  const draw = chooseDraw(ctx);
  if (draw) return draw;
  const play = choosePlay(ctx);
  if (play) return play;
  return chooseDiscard(ctx, rng);
}

/**
 * A round is stuck when nobody can go out because everyone keeps what the others need. Bots then
 * agree to end it (🏳): after 6 full cycles without any change on the table once everybody has
 * laid, otherwise after 15 (someone may still be building a first meld). A bot that has not laid
 * would score -100 by ending, so it waits 30.
 */
export function roundLooksStuck(view: PlayerView): boolean {
  const quietTurns = view.turnIndex - (view.lastPlayTurn ?? view.turnIndex);
  const cycles = !view.hasLaid[view.seat] ? STUCK_CYCLES.notLaid : view.hasLaid.every(Boolean) ? STUCK_CYCLES.allLaid : STUCK_CYCLES.otherwise;
  return view.turn.cycle > 2 && quietTurns >= cycles * view.playerCount;
}

/** Tuning for roundLooksStuck (exported for the benchmark). */
export const STUCK_CYCLES = { allLaid: 6, otherwise: 15, notLaid: 30 };

function isOpening(view: PlayerView): boolean {
  // The opening turn is the starter's first turn: nobody has discarded yet.
  return view.discards.every((d) => d.count === 0) && view.turn.seat === view.starter && view.turn.cycle === 1;
}

/**
 * Plays a bot's whole turn (or its swap answer) on the real state, using only
 * its own view to decide. Returns the new state and the actions taken.
 */
export function playBotTurn(state: GameState, seat: number, bot: Personality, rng: () => number): { state: GameState; actions: Action[] } {
  const actions: Action[] = [];
  let s = state;
  const startRound = s.roundResults.length;
  for (let step = 0; step < 60; step++) {
    if (s.phase === 'swap') {
      if (s.players[seat]!.swapOffer !== null) break;
    } else if (s.phase !== 'play' || s.turn.seat !== seat || s.roundResults.length !== startRound) break;
    const action = nextAction(viewFor(s, seat), bot, rng);
    const r = applyAction(s, seat, action);
    if (r.ok) {
      s = r.state;
      actions.push(action);
      if (action.type === 'discard' || action.type === 'offerSwap') break;
      continue;
    }
    // Fallback: undo any lays, make sure a tile is drawn, then discard.
    const fallback = fallbackActions(s, seat);
    for (const a of fallback) {
      const f = applyAction(s, seat, a);
      if (f.ok) {
        s = f.state;
        actions.push(a);
        if (a.type === 'discard') return { state: s, actions };
      }
    }
    break;
  }
  // Still this bot's turn after all that: finish it plainly.
  if (s.phase === 'play' && s.turn.seat === seat && s.roundResults.length === startRound) {
    for (const a of fallbackActions(s, seat)) {
      const f = applyAction(s, seat, a);
      if (f.ok) {
        s = f.state;
        actions.push(a);
        if (a.type === 'discard') break;
      }
    }
  }
  return { state: s, actions };
}

function fallbackActions(s: GameState, seat: number): Action[] {
  const out: Action[] = [{ type: 'resetTurn' }];
  const t = s.turn;
  const drawn = t.mainDraw !== null || t.oppositeDraws.length > 0 || t.tookFaceUp;
  if (!drawn) {
    out.push({ type: 'draw', source: 'talon' }, { type: 'draw', source: 'right' });
    for (const ds of oppositeDss(s, seat)) out.push({ type: 'drawOpposite', ds });
  }
  const rack = s.players[seat]!.rack;
  const sorted = rack.slice().sort((a, b) => rackPoints(b, s.settings) - rackPoints(a, s.settings));
  for (const tile of sorted) if (!tile.joker) out.push({ type: 'discard', tileId: tile.id });
  for (const tile of sorted) out.push({ type: 'discard', tileId: tile.id });
  return out;
}

export { keyOf };
