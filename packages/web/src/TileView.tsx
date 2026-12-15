import type { Color, Tile } from '@faromi/engine';

/** One tile: a number with a dot under it, like Dave's wooden set; jokers show a smiley. */
export function TileView(props: {
  tile: Tile;
  selected?: boolean;
  /** Drawn this turn: marked so the player can find it. */
  fresh?: boolean;
  small?: boolean;
  onClick?: () => void;
  /** For a joker in a meld: the tile it stands for. */
  standsFor?: { color: Color; value: number };
}) {
  const { tile } = props;
  const cls = ['tile', `c-${tile.color}`, props.small ? 'small' : '', props.selected ? 'selected' : '', props.fresh ? 'fresh' : '', props.onClick ? 'clickable' : '']
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" className={cls} onClick={props.onClick} disabled={!props.onClick} aria-pressed={props.selected}>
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
