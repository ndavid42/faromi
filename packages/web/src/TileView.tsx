import type { Color, Tile } from '@faromi/engine';
import { grainClass } from './woodGrain';

/** One tile: a number with a dot under it, like Dave's wooden set; jokers show a smiley. */
export function TileView(props: {
  tile: Tile;
  selected?: boolean;
  /** Drawn this turn: marked so the player can find it. */
  fresh?: boolean;
  small?: boolean;
  onClick?: (e?: React.MouseEvent) => void;
  /** For a joker in a meld: the tile it stands for. */
  standsFor?: { color: Color; value: number };
  /** Starts dragging this tile (rack tiles). */
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  /** Makes this tile a drop target with this key (jokers in melds). */
  drop?: string;
  /** Extra classes, e.g. drop-target state. */
  className?: string;
}) {
  const { tile } = props;
  const cls = ['tile', `c-${tile.color}`, grainClass(tile.id), props.small ? 'small' : '', props.selected ? 'selected' : '', props.fresh ? 'fresh' : '', props.onClick ? 'clickable' : '', props.onPointerDown ? 'draggable' : '', props.className ?? '']
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type="button"
      className={cls}
      onClick={props.onClick}
      onPointerDown={props.onPointerDown}
      data-drop={props.drop}
      data-tile={tile.id}
      disabled={!props.onClick && !props.drop}
      aria-pressed={props.selected}
    >
      <span className="tedge" aria-hidden="true" />
      {tile.joker ? (
        <>
          <span className="smiley">☺</span>
          {props.standsFor && <span className={`stands c-${props.standsFor.color}`}>{props.standsFor.value}</span>}
        </>
      ) : (
        <>
          <span className="num">{tile.value}</span>
          <span className="dot" />
        </>
      )}
    </button>
  );
}
