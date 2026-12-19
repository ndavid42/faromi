import { createContext, useContext } from 'react';
import type { Color } from '@faromi/engine';
import { PALETTE_NAMES, type Palette } from './palette';

/**
 * How the table looks to this player. Personal and stored in the browser, so it can be changed at
 * any time, even mid-game, without touching the game's rules or the other players' screens.
 */
export interface Look {
  material: 'wood' | 'plastic';
  /** The face: a painted colour panel with a light number (like the wooden set), or a coloured number. */
  design: TileDesign;
  /** The 4th tile colour as shown: the green/black tiles of every game are drawn in this colour. */
  fourth: 'green' | 'black';
  cloth: Cloth;
  rack: RackKind;
  /** Animations and celebrations: 'auto' follows the system's "reduce motion" setting. */
  motion: Motion;
  /** Tile colours: classic, colour-blind friendly or high contrast. */
  palette: Palette;
  /** A small shape per colour under the number, so colours can be told apart without colour. */
  shapes: boolean;
}
export type Motion = 'auto' | 'on' | 'off';
export type TileDesign = 'painted' | 'ink';
export type Cloth = 'auto' | 'walnut' | 'linen' | 'felt' | 'blue' | 'burgundy';
export type RackKind = 'auto' | 'pine' | 'walnut' | 'black' | 'white';

export const CLOTHS: readonly Exclude<Cloth, 'auto'>[] = ['walnut', 'linen', 'felt', 'blue', 'burgundy'];
export const RACKS: readonly Exclude<RackKind, 'auto'>[] = ['pine', 'walnut', 'black', 'white'];

/** Swatch colours, also used for the 3D tablecloth and the page behind it. */
export const CLOTH_COLOR: Record<Exclude<Cloth, 'auto'>, string> = {
  walnut: '#3a2d24',
  linen: '#a9a49b',
  felt: '#2f6b45',
  blue: '#2c4a72',
  burgundy: '#6e2630',
};
export const RACK_COLOR: Record<Exclude<RackKind, 'auto'>, [string, string]> = {
  pine: ['#e4c896', '#b98b52'],
  walnut: ['#8a5f3c', '#55361f'],
  black: ['#1d2024', '#1d2024'],
  white: ['#ece8de', '#ece8de'],
};

export const DEFAULT_LOOK: Look = { material: 'wood', design: 'painted', fourth: 'green', cloth: 'auto', rack: 'auto', motion: 'auto', palette: 'classic', shapes: false };
const STORE = 'faromi-look';

export function loadLook(): Look {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Partial<Look> | null;
    if (!raw) return DEFAULT_LOOK;
    return {
      material: raw.material === 'plastic' ? 'plastic' : 'wood',
      design: raw.design === 'ink' ? 'ink' : 'painted',
      fourth: raw.fourth === 'black' ? 'black' : 'green',
      cloth: raw.cloth && (raw.cloth === 'auto' || CLOTHS.includes(raw.cloth as never)) ? raw.cloth : 'auto',
      rack: raw.rack && (raw.rack === 'auto' || RACKS.includes(raw.rack as never)) ? raw.rack : 'auto',
      motion: raw.motion === 'on' || raw.motion === 'off' ? raw.motion : 'auto',
      palette: raw.palette && PALETTE_NAMES.includes(raw.palette) ? raw.palette : 'classic',
      shapes: raw.shapes === true,
    };
  } catch {
    return DEFAULT_LOOK;
  }
}
export function saveLook(l: Look) {
  try {
    localStorage.setItem(STORE, JSON.stringify(l));
  } catch {
    /* private mode: the look just isn't remembered */
  }
}

/** The tablecloth and rack actually used: "auto" follows the tiles, like the real sets. */
export const clothOf = (l: Look): Exclude<Cloth, 'auto'> => (l.cloth !== 'auto' ? l.cloth : l.material === 'wood' ? 'walnut' : 'linen');
export const rackOf = (l: Look): Exclude<RackKind, 'auto'> => (l.rack !== 'auto' ? l.rack : l.material === 'wood' ? 'pine' : 'black');

/** The colour a tile is drawn in. */
export const shownColor = (c: Color, l: Look): Color => (c === 'green' || c === 'black' ? l.fourth : c);

export const LookContext = createContext<{ look: Look; setLook: (l: Look) => void }>({ look: DEFAULT_LOOK, setLook: () => undefined });
export const useLook = () => useContext(LookContext);

/** Whether animations are off: by the player's choice, or (on 'auto') by the system setting. */
export function motionOff(): boolean {
  const m = loadLook().motion;
  if (m !== 'auto') return m === 'off';
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Whether the system asks for less motion (shown next to the 'auto' choice). */
export function systemReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** The classes that make tiles inside an element look like this. */
export const lookClasses = (l: Look) =>
  `material-${l.material} design-${l.design} fourth-${l.fourth} rack-${rackOf(l)} palette-${l.palette}${l.shapes ? ' shapes' : ''}`;
