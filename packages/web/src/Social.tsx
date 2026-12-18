/** Quick reactions at an online table, and the hint ("what would the hard bot do?"). */
import { useEffect, useRef, useState } from 'react';
import { type Action, type PlayerView, type Tile, REACTIONS } from '@faromi/engine';
import { PERSONALITIES, nextAction } from '@faromi/ai';
import { type Key, type Lang, tr } from './i18n';
import { TileView } from './TileView';

export interface Reaction {
  id: number;
  seat: number;
  emoji: string;
}

/** The reactions now on screen, each beside its player's side of the table for a few seconds. */
export function ReactionLayer(props: { reactions: Reaction[]; names: string[]; sideOf: (seat: number) => string }) {
  return (
    <div className="reactlayer" aria-live="polite">
      {props.reactions.map((r) => (
        <div key={r.id} className={`reaction at-${props.sideOf(r.seat)}`}>
          <span className="remoji">{r.emoji}</span>
          <span className="rname">{props.names[r.seat]}</span>
        </div>
      ))}
    </div>
  );
}

/** A round button that opens the reaction palette. */
export function ReactButton(props: { lang: Lang; onReact: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  return (
    <div className="reactbox" ref={ref}>
      {open && (
        <div className="reactpalette">
          {REACTIONS.map((e) => (
            <button
              key={e}
              onClick={() => {
                props.onReact(e);
                setOpen(false);
              }}
            >
              {e}
            </button>
          ))}
        </div>
      )}
      <button className="reactbtn" title={tr(props.lang, 'react')} aria-label={tr(props.lang, 'react')} onClick={() => setOpen(!open)}>
        😊
      </button>
    </div>
  );
}

export interface Hint {
  text: string;
  tiles: Tile[][];
  /** Rack tiles to select, so the player sees them on the rack too. */
  select: number[];
}

const HARD = PERSONALITIES.find((p) => p.level === 'hard') ?? PERSONALITIES[PERSONALITIES.length - 1]!;

/** What the hard bot would do next from this view, in words and tiles. Null when it has no idea. */
export function hintFor(view: PlayerView, lang: Lang, names: string[]): Hint | null {
  const t = (key: Key, params?: Record<string, string | number>) => tr(lang, key, params);
  let a: Action;
  try {
    a = nextAction(view, HARD, Math.random);
  } catch {
    return null;
  }
  const byId = (id: number) => view.rack.find((x) => x.id === id);
  const rackTiles = (ids: number[]) => ids.map(byId).filter((x): x is Tile => !!x);
  const ownerOf = (meldId: number) => names[view.melds.find((m) => m.id === meldId)?.owner ?? -1] ?? '';
  switch (a.type) {
    case 'offerSwap':
      return a.tileIds.length
        ? { text: t('hint_swap'), tiles: [rackTiles(a.tileIds)], select: a.tileIds }
        : { text: t('hint_noSwap'), tiles: [], select: [] };
    case 'draw': {
      if (a.source === 'talon') return { text: t('hint_talon'), tiles: [], select: [] };
      const top = view.discards[(view.seat + view.playerCount - 1) % view.playerCount]?.top;
      return { text: t('hint_right'), tiles: top ? [[top]] : [], select: [] };
    }
    case 'drawOpposite': {
      const top = view.discards[a.ds]?.top;
      return { text: t('hint_opposite', { name: names[a.ds] ?? '' }), tiles: top ? [[top]] : [], select: [] };
    }
    case 'takeFaceUp':
      return { text: t('hint_adulap'), tiles: view.faceUp ? [[view.faceUp]] : [], select: [] };
    case 'lay': {
      const groups = a.melds.map((m) => rackTiles(m.cells.map((c) => c.tileId)));
      return { text: t('hint_lay'), tiles: groups, select: groups.flat().map((x) => x.id) };
    }
    case 'extend': {
      const ids = a.cells.map((c) => c.tileId);
      return { text: t('hint_extend'), tiles: [rackTiles(ids)], select: ids };
    }
    case 'rob':
      return { text: t('hint_rob', { name: ownerOf(a.meldId) }), tiles: [rackTiles([a.add.tileId])], select: [a.add.tileId] };
    case 'swapJoker':
      return { text: t('hint_joker', { name: ownerOf(a.meldId) }), tiles: [rackTiles([a.tileId])], select: [a.tileId] };
    case 'discard':
      return { text: t('hint_discard'), tiles: [rackTiles([a.tileId])], select: [a.tileId] };
    default:
      return null;
  }
}

/** The hint, above the rack, until the view changes or it is closed. */
export function HintBar(props: { lang: Lang; hint: Hint | 'none'; onClose: () => void }) {
  const { hint } = props;
  return (
    <div className="hintbar" role="status">
      <span className="hinticon">💡</span>
      <span className="hinttitle">{tr(props.lang, 'hintTitle')}</span>
      {hint === 'none' ? (
        <span>{tr(props.lang, 'hintNone')}</span>
      ) : (
        <>
          <span>{hint.text}</span>
          {hint.tiles.map((g, i) => (
            <span key={i} className="hintgroup">
              {g.map((x) => (
                <TileView key={x.id} tile={x} small />
              ))}
            </span>
          ))}
        </>
      )}
      <button className="ghost hintclose" onClick={props.onClose} aria-label={tr(props.lang, 'close')}>
        ✕
      </button>
    </div>
  );
}
