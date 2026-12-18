import { useEffect, useRef, useState } from 'react';
import { type Action, type GameState, type LogEntry, applyAction, describeMove, viewFor } from '@faromi/engine';
import { PERSONALITIES, type Personality, nextAction, playBotTurn } from '@faromi/ai';
import { type Key, type Lang, tr } from './i18n';
import { Table } from './Table';

export const personality = (id: string | null | undefined): Personality | null => PERSONALITIES.find((p) => p.id === id) ?? null;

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

/** One device: humans pass it between turns, bots play in the browser. */
export function LocalGame(props: { lang: Lang; names: string[]; bots: (string | null)[]; game: GameState; onChange: (g: GameState) => void; onMenu?: () => void; onRematch?: () => void }) {
  const { lang, game, bots } = props;
  // Older saved games put "(gép)" after bot names; the table now shows an icon instead.
  const names = props.names.map((n) => n.replace(/ \((gép|bot)\)$/, ''));
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  const isBot = (s: number) => !!bots[s];
  const humanSeats = names.map((_, i) => i).filter((i) => !isBot(i));
  const active = activeSeat(game);
  const activeHuman = active !== null && !isBot(active) ? active : null;
  const [lastHuman, setLastHuman] = useState(humanSeats[0]!);
  // The seat whose rack is on screen: the human whose turn it is, else the last human who played.
  const seat = activeHuman ?? lastHuman;
  const [log, setLog] = useState<LogEntry[]>([]);
  const [revealed, setRevealed] = useState<string | null>(null);
  const botSteps = useRef({ key: '', n: 0 });
  const gameRef = useRef(game);
  gameRef.current = game;

  useEffect(() => {
    if (activeHuman !== null && activeHuman !== lastHuman) setLastHuman(activeHuman);
  }, [activeHuman, lastHuman]);

  function addLog(entries: (LogEntry | null)[]) {
    const clean = entries.filter((x): x is LogEntry => !!x);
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
        addLog(describeMove(game, s, action, r.state));
        props.onChange(r.state);
        return;
      }
      const res = playBotTurn(game, s, bot, Math.random);
      const lines: (LogEntry | null)[] = [];
      let g = game;
      for (const a of res.actions) {
        const step = applyAction(g, s, a);
        lines.push(...describeMove(g, s, a, step.ok ? step.state : null));
        if (step.ok) g = step.state;
      }
      addLog(lines);
      props.onChange(res.state);
    }, 650);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  async function onAction(action: Action): Promise<string | null> {
    const g = gameRef.current;
    const r = applyAction(g, seat, action);
    if (!r.ok) return r.error;
    addLog(describeMove(g, seat, action, r.state));
    gameRef.current = r.state;
    props.onChange(r.state);
    return null;
  }

  // A new viewer (new turn or the next player's swap) needs the pass screen first.
  const viewKey = activeHuman === null ? null : `${game.round}-${game.phase}-${game.turnIndex}-${activeHuman}`;
  const hidden = humanSeats.length > 1 && viewKey !== null && revealed !== viewKey;
  if (hidden) {
    return (
      <main className="pass">
        <h1>{t('passTo', { name: names[seat]! })}</h1>
        <p className="muted">{t('passHint')}</p>
        <button className="primary big" onClick={() => setRevealed(viewKey)}>
          {t('ready')}
        </button>
      </main>
    );
  }
  if (game.phase === 'swap' && activeHuman === null) {
    return (
      <main className="game">
        <p className="muted">{t('waitingSwap')}</p>
      </main>
    );
  }

  return (
    <Table
      key={`${seat}-${game.round}`}
      lang={lang}
      names={names}
      view={viewFor(game, seat)}
      onAction={onAction}
      log={log}
      isBot={isBot}
      onMenu={props.onMenu}
      onRematch={props.onRematch && (() => props.onRematch!())}
      onNextRound={() => {
        const r = applyAction(game, 0, { type: 'nextRound' });
        if (r.ok) props.onChange(r.state);
      }}
      agreeAll={() => {
        let g = game;
        for (let s = 0; s < game.playerCount; s++) {
          const r = applyAction(g, s, { type: 'agreeToEnd', agree: true });
          if (r.ok) g = r.state;
        }
        props.onChange(g);
      }}
    />
  );
}
