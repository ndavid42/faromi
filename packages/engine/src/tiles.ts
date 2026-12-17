/** Tiles, colours, settings and tile points. */

export type Color = 'red' | 'blue' | 'yellow' | 'green' | 'black';

export interface Tile {
  /** Unique id within one game's tile set. */
  id: number;
  joker: boolean;
  /** Tile colour. For a joker this is only its look (the wooden jokers have one colour each). */
  color: Color;
  /** 1..13 for numbered tiles, 0 for jokers. */
  value: number;
}

export interface Settings {
  /** 2 or 4 jokers: 106 or 108 tiles. */
  jokers: 2 | 4;
  /** The fourth colour besides red, blue and yellow. */
  fourthColor: 'green' | 'black';
  /** Look of tiles and racks only; no rule change. */
  material: 'wood' | 'plastic';
  /** Points lost for each joker left on the rack at round end. */
  jokerPenalty: 5 | 50;
  /** Quick game: just this one round (its first-meld requirement) instead of all six. */
  onlyRound?: 1 | 2 | 3 | 4 | 5 | 6;
}

export const DEFAULT_SETTINGS: Settings = {
  jokers: 2,
  fourthColor: 'green',
  material: 'wood',
  jokerPenalty: 5,
};

export function gameColors(settings: Settings): Color[] {
  return ['red', 'blue', 'yellow', settings.fourthColor];
}

/** 1..13 twice in each colour, plus the jokers. */
export function createTileSet(settings: Settings): Tile[] {
  const tiles: Tile[] = [];
  let id = 0;
  const colors = gameColors(settings);
  for (const color of colors) {
    for (let copy = 0; copy < 2; copy++) {
      for (let value = 1; value <= 13; value++) {
        tiles.push({ id: id++, joker: false, color, value });
      }
    }
  }
  for (let j = 0; j < settings.jokers; j++) {
    tiles.push({ id: id++, joker: true, color: colors[j % colors.length]!, value: 0 });
  }
  return tiles;
}

/**
 * Points of a tile standing at a position: 1-9 are worth 5, 10-13 are worth 10.
 * Position 14 is a 1 placed after 13, worth 10.
 */
export function positionPoints(position: number): number {
  return position <= 9 ? 5 : 10;
}

/** Points a tile costs when left on the rack at round end. */
export function rackPoints(tile: Tile, settings: Settings): number {
  return tile.joker ? settings.jokerPenalty : positionPoints(tile.value);
}

const SHORT: Record<Color, string> = { red: 'R', blue: 'B', yellow: 'Y', green: 'G', black: 'K' };

/** Short label like R7 or J (joker), for logs and tests. */
export function tileLabel(tile: Tile): string {
  return tile.joker ? 'J' : `${SHORT[tile.color]}${tile.value}`;
}
