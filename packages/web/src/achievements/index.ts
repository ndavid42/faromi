/**
 * Achievements (kitüntetések), Dave's list of 2026-12-20. Progress lives on this device
 * (localStorage); signed-in players also get their unlocked ones on their profile (server sync).
 *
 * Who earns them: the player at this screen. Hot-seat games with more than one person at the
 * device earn nobody anything. Hints are fine, except for Gépverő. Quick games (one round) count
 * for round achievements only.
 */
import { type PlayerView, type RoundResult, standings } from '@faromi/engine';
import { PERSONALITIES } from '@faromi/ai';
import { BADGES } from './icons';

const KEY = 'faromi-achievements-v1';

export interface AchState {
  /** id -> unlock time (ms). */
  unlocked: Record<string, number>;
  rummyTotal: number;
  jokerSwapsTotal: number;
  matches: number;
  /** Local dates (YYYY-MM-DD) with at least one finished round. */
  days: string[];
  roundTypesWon: number[];
  botsBeaten: string[];
  /** Deals (round dealIds) in which the hint was used. */
  hintDeals: number[];
  /** Rounds and matches already counted (by dealId), so a re-render or reload never counts twice. */
  seenRounds: number[];
  seenMatches: number[];
}

const empty = (): AchState => ({
  unlocked: {},
  rummyTotal: 0,
  jokerSwapsTotal: 0,
  matches: 0,
  days: [],
  roundTypesWon: [],
  botsBeaten: [],
  hintDeals: [],
  seenRounds: [],
  seenMatches: [],
});

export function loadAch(): AchState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<AchState> | null;
    return raw && typeof raw === 'object' ? { ...empty(), ...raw } : empty();
  } catch {
    return empty();
  }
}

function save(s: AchState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // storage full or blocked
  }
}

type Listener = (ids: string[]) => void;
const listeners = new Set<Listener>();
/** Called with newly unlocked ids (the popup and the server sync listen). */
export function onUnlock(f: Listener): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

function update(f: (s: AchState, unlock: (id: string) => void) => void): void {
  const s = loadAch();
  const fresh: string[] = [];
  const unlock = (id: string) => {
    if (s.unlocked[id] || !BADGES.some((b) => b.id === id)) return;
    s.unlocked[id] = Date.now();
    fresh.push(id);
  };
  f(s, unlock);
  save(s);
  if (fresh.length) for (const l of listeners) l(fresh);
}

/** Unlocks one achievement directly (rematch, Csabicsere, ratings). */
export function unlockNow(id: string): void {
  update((_s, unlock) => unlock(id));
}

/** Achievements unlocked on another device (from the profile): taken in silently. */
export function mergeUnlocked(list: { id: string; at: number }[]): void {
  const s = loadAch();
  let changed = false;
  for (const { id, at } of list)
    if (!s.unlocked[id] && BADGES.some((b) => b.id === id)) {
      s.unlocked[id] = at;
      changed = true;
    }
  if (changed) save(s);
}

export function markHint(dealId: number | undefined): void {
  if (dealId === undefined) return;
  update((s) => {
    if (!s.hintDeals.includes(dealId)) s.hintDeals = [...s.hintDeals, dealId].slice(-60);
  });
}

/** Who sits at the table, as this screen sees it. */
export interface AchContext {
  seat: number;
  /** Personality id per seat for bots, null for people. */
  bots: (string | null)[];
  online: boolean;
}

/** Hot-seat with several people at one device earns nothing (Dave). */
export function eligible(ctx: AchContext): boolean {
  return ctx.online || ctx.bots.filter((b) => b === null).length <= 1;
}

export function botIdByName(name: string): string | null {
  return PERSONALITIES.find((p) => p.name === name)?.id ?? null;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Longest run of consecutive days in the list ending anywhere. */
function longestStreak(days: string[]): number {
  const ts = [...new Set(days)].map((d) => Date.parse(`${d}T12:00:00Z`)).sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  for (let i = 0; i < ts.length; i++) {
    run = i > 0 && Math.round((ts[i]! - ts[i - 1]!) / 86400000) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

/** During play: things that can happen before a round ends. */
export function checkRack(view: PlayerView, ctx: AchContext): void {
  if (!eligible(ctx)) return;
  if (view.rack.filter((t) => t.joker).length >= 4) unlockNow('fourSmiles');
}

/** The view just showed a finished round (and maybe the end of the match). */
export function checkRoundEnd(view: PlayerView, ctx: AchContext): void {
  if (!eligible(ctx)) return;
  const results = view.roundResults;
  const rr = results[results.length - 1];
  // Rounds saved before achievements existed carry no deal id: they can't be told apart, so skip.
  if (!rr || rr.dealId === undefined) return;
  const me = ctx.seat;
  update((s, unlock) => {
    if (!s.seenRounds.includes(rr.dealId!)) {
      s.seenRounds = [...s.seenRounds, rr.dealId!].slice(-80);
      roundAchievements(s, unlock, rr, view, me, results.length);
    }
    const first = results[0]?.dealId;
    const full = view.phase === 'matchOver' && results.length === 6 && view.settings.onlyRound === undefined;
    if (full && (first === undefined || !s.seenMatches.includes(first))) {
      if (first !== undefined) s.seenMatches = [...s.seenMatches, first].slice(-80);
      matchAchievements(s, unlock, view, ctx);
    }
  });
}

function roundAchievements(s: AchState, unlock: (id: string) => void, rr: RoundResult, view: PlayerView, me: number, index: number): void {
  s.days = [...new Set([...s.days, today()])].slice(-400);
  if (longestStreak(s.days) >= 7) unlock('streak7');
  if (new Set(s.days).size >= 30) unlock('daily30');
  const sc = rr.scores[me];
  if (!sc) return;
  const won = rr.winner === me;
  if (won) {
    unlock('firstRound');
    const type = view.settings.onlyRound ?? index;
    if (!s.roundTypesWon.includes(type)) s.roundTypesWon = [...s.roundTypesWon, type];
    if (s.roundTypesWon.length >= 6) unlock('allSix');
    if (rr.winType === 'rummy' || rr.winType === 'superRummy') {
      unlock('rummy');
      s.rummyTotal++;
      if (s.rummyTotal >= 10) unlock('rummyMaster');
    }
    if (rr.winType === 'superRummy') unlock('super');
    if (rr.faceUpOut) unlock('faceUp');
  }
  const robs = rr.robs?.[me] ?? [];
  if (robs.length >= 1) unlock('firstRob');
  if (robs.reduce((a, b) => a + b, 0) >= 100) unlock('bigHaul');
  if (robs.length >= 5) unlock('outlaw');
  s.jokerSwapsTotal += rr.jokerSwaps?.[me] ?? 0;
  if (s.jokerSwapsTotal >= 10) unlock('jokerHunter');
  if (sc.noMeld) unlock('caughtOut');
  else if (sc.total === 0) unlock('zero');
  if (!won && view.rack.some((t) => t.joker)) unlock('forgotJoker');
  if (rr.winner === null) unlock('stuck');
}

function matchAchievements(s: AchState, unlock: (id: string) => void, view: PlayerView, ctx: AchContext): void {
  const me = ctx.seat;
  const results = view.roundResults;
  s.matches++;
  if (s.matches >= 10) unlock('ten');
  if (s.matches >= 100) unlock('hundred');
  const st = standings({ totals: view.totals });
  const mine = st.find((r) => r.seat === me);
  const firstPlace = mine?.place === 1;
  if (firstPlace) {
    unlock('firstMatch');
    if (st.filter((r) => r.place === 1).length > 1) unlock('deadHeat');
    if (results.every((r) => r.winner === me)) unlock('sweep');
    // Comeback: last (nobody below) after round 5.
    const after5 = view.totals.map((_, seat) => results.slice(0, 5).reduce((a, r) => a + (r.scores[seat]?.total ?? 0), 0));
    if (after5.every((t, seat) => seat === me || t > after5[me]!)) unlock('comeback');
    const others = ctx.bots.filter((_, seat) => seat !== me);
    const hard = others.length === 3 && others.every((b) => b !== null && PERSONALITIES.find((p) => p.id === b)?.level === 'hard');
    const hinted = results.some((r) => r.dealId !== undefined && s.hintDeals.includes(r.dealId));
    if (hard && !hinted) unlock('botBeater');
    for (const b of others) if (b && !s.botsBeaten.includes(b)) s.botsBeaten = [...s.botsBeaten, b];
    if (PERSONALITIES.every((p) => s.botsBeaten.includes(p.id))) unlock('wholeGang');
  }
  if (view.totals[me]! >= 1000) unlock('club1000');
  const noMelds = results.filter((r) => r.scores[me]?.noMeld).length;
  if (noMelds === 0) unlock('clean');
  if (noMelds >= 3) unlock('tripleBlow');
  if (ctx.online) {
    unlock('firstOnline');
    if (ctx.bots.every((b) => b === null) && ctx.bots.length === 4) unlock('friends');
  }
}

/** Ranked rating milestones (from the signed-in account). */
export function checkRating(rating: number | null | undefined): void {
  if (rating == null) return;
  if (rating >= 1600) unlockNow('climber');
  if (rating >= 1800) unlockNow('grandmaster');
}
