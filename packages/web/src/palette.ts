import type { Color } from '@faromi/engine';

/**
 * Tile colours, with colour-blind friendly choices (Dave, 2026-12-18). "classic" is the real wooden
 * set; "cb" follows the Okabe–Ito palette, which stays apart for the common kinds of colour
 * blindness; "contrast" is bright and strong. `paint` is the panel of painted tiles, `ink` the
 * number of ink tiles (on cream).
 */
export type Palette = 'classic' | 'cb' | 'contrast';
export const PALETTE_NAMES: readonly Palette[] = ['classic', 'cb', 'contrast'];

export const PALETTES: Record<Palette, { paint: Record<Color, string>; ink: Record<Color, string> }> = {
  classic: {
    paint: { red: '#b31f2b', blue: '#1747b5', yellow: '#f0a61c', green: '#1f4a2c', black: '#222222' },
    ink: { red: '#d0102a', blue: '#1565c0', yellow: '#e89a00', green: '#2e7d32', black: '#1b1b1b' },
  },
  cb: {
    paint: { red: '#d55e00', blue: '#0072b2', yellow: '#f0e442', green: '#009e73', black: '#222222' },
    ink: { red: '#c75300', blue: '#0067a3', yellow: '#9a8400', green: '#008a65', black: '#1b1b1b' },
  },
  contrast: {
    paint: { red: '#e3001b', blue: '#0040e0', yellow: '#ffd500', green: '#00a651', black: '#000000' },
    ink: { red: '#c4001a', blue: '#0033c4', yellow: '#a88a00', green: '#007a3a', black: '#000000' },
  },
};

/** A painted panel this light gets a dark number. */
export function lightPanel(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 165;
}
export const DARK_NUMBER = '#2a2012';

/** The small shape under the number when shapes are on: one per colour. */
export type Shape = 'circle' | 'square' | 'triangle' | 'diamond' | 'cross';
export const SHAPE: Record<Color, Shape> = { red: 'circle', blue: 'square', yellow: 'triangle', green: 'diamond', black: 'cross' };
