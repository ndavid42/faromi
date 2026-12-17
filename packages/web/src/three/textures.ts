import * as THREE from 'three';
import type { Color, Tile } from '@faromi/engine';
import { CLOTH_COLOR, RACK_COLOR } from '../look';

/** Tile faces and wood surfaces, drawn on canvases so the page needs no image files. */

export type Material = 'plastic' | 'wood';
export type TileDesign = 'painted' | 'ink';
export type ClothKind = keyof typeof CLOTH_COLOR;
export type RackKind = keyof typeof RACK_COLOR;

const PLASTIC_INK: Record<Color, string> = { red: '#d0102a', blue: '#1565c0', yellow: '#e89a00', green: '#2e7d32', black: '#1b1b1b' };
const WOOD_PAINT: Record<Color, string> = { red: '#b31f2b', blue: '#1747b5', yellow: '#f0a61c', green: '#1f4a2c', black: '#222222' };

const cache = new Map<string, THREE.Texture>();

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finish(c: HTMLCanvasElement, repeat = false): THREE.Texture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A little deterministic noise so every texture looks the same on every visit. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** Pine grain: soft lengthwise lines on a light base. */
function grain(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, line: string, seed: number, vertical = true) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  const r = rng(seed);
  ctx.strokeStyle = line;
  const n = vertical ? w : h;
  for (let p = 0; p < n; p += 3 + r() * 9) {
    ctx.globalAlpha = 0.12 + r() * 0.3;
    ctx.lineWidth = 0.6 + r() * 2.2;
    ctx.beginPath();
    const wobble = r() * 6;
    if (vertical) {
      ctx.moveTo(p, 0);
      ctx.bezierCurveTo(p + wobble, h * 0.3, p - wobble, h * 0.7, p + wobble / 2, h);
    } else {
      ctx.moveTo(0, p);
      ctx.bezierCurveTo(w * 0.3, p + wobble, w * 0.7, p - wobble, w, p + wobble / 2);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function smiley(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, lw: number) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx - r * 0.36, cy - r * 0.25, r * 0.13, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.36, cy - r * 0.25, r * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.05, r * 0.55, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
}

const W = 240;
const H = 320;

/** The face of a tile, upright (top of the canvas = far edge of the tile). */
export function faceTexture(material: Material, design: TileDesign, tile: Tile, standsFor?: { color: Color; value: number }): THREE.Texture {
  const key = `${material}|${design}|${tile.color}|${tile.joker ? 'J' : tile.value}|${standsFor ? `${standsFor.color}${standsFor.value}` : ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas(W, H);
  const font = (px: number) => `800 ${px}px "Segoe UI", Roboto, Arial, sans-serif`;
  const label = String(tile.value);
  const numPx = label.length > 1 ? 132 : 158;
  // The tile itself: wood grain or cream plastic.
  if (material === 'plastic') {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#fbf6e8');
    g.addColorStop(1, '#ece2c6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  } else {
    grain(ctx, W, H, '#e2c08d', '#a8773f', 7 + tile.value * 13 + tile.color.length);
  }
  const light = material === 'plastic' ? '#fbf6e8' : '#ecd2a4';
  let ink: string;
  if (design === 'painted') {
    // A painted colour panel with a border of the tile showing, the number in the tile's own colour.
    ctx.fillStyle = WOOD_PAINT[tile.color];
    roundRect(ctx, 20, 20, W - 40, H - 40, 14);
    ctx.fill();
    const r = rng(tile.id + 3);
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    for (let x = 24; x < W - 24; x += 4 + r() * 6) {
      ctx.lineWidth = 1 + r() * 2;
      ctx.beginPath();
      ctx.moveTo(x, 24);
      ctx.lineTo(x + r() * 3, H - 24);
      ctx.stroke();
    }
    ink = light;
  } else {
    ink = PLASTIC_INK[tile.color];
  }
  if (tile.joker) smiley(ctx, W / 2, H * 0.4, 62, ink, 12);
  else {
    ctx.fillStyle = ink;
    ctx.font = font(numPx);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, W / 2, H * 0.4);
  }
  // The dot under the number.
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.arc(W / 2, H * 0.78, 13, 0, Math.PI * 2);
  ctx.fill();
  if (standsFor) {
    ctx.font = font(56);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = design === 'painted' ? '#ffffff' : PLASTIC_INK[standsFor.color];
    ctx.fillText(String(standsFor.value), W - 28, H - 26);
  }
  const t = finish(c);
  cache.set(key, t);
  return t;
}

/** Striped end grain for the edges of wooden tiles; plain for plastic. */
export function edgeTexture(material: Material): THREE.Texture | null {
  if (material === 'plastic') return null;
  const key = 'edge';
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas(128, 32);
  ctx.fillStyle = '#e8c992';
  ctx.fillRect(0, 0, 128, 32);
  const r = rng(99);
  for (let x = 0; x < 128; x += 2 + r() * 4) {
    ctx.fillStyle = `rgba(150, 100, 45, ${0.25 + r() * 0.4})`;
    ctx.fillRect(x, 0, 0.8 + r() * 1.6, 32);
  }
  const t = finish(c, true);
  t.repeat.set(1, 1);
  cache.set(key, t);
  return t;
}

/** The back of a tile (face down in the talon). */
export function backTexture(material: Material): THREE.Texture {
  const key = `back|${material}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas(120, 160);
  if (material === 'plastic') {
    const g = ctx.createLinearGradient(0, 0, 120, 160);
    g.addColorStop(0, '#f6efdc');
    g.addColorStop(1, '#e6dbbd');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 120, 160);
  } else grain(ctx, 120, 160, '#e0bd88', '#9c6c36', 5);
  const t = finish(c);
  cache.set(key, t);
  return t;
}

/** Plank wood for the racks (pine or walnut), or black or white plastic. */
export function rackTexture(kind: RackKind): THREE.Texture {
  const key = `rack|${kind}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas(512, 128);
  const [light, dark] = RACK_COLOR[kind];
  if (kind === 'black' || kind === 'white') {
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 512, 128);
    const r = rng(11);
    for (let y = 0; y < 128; y += 2) {
      ctx.fillStyle = `rgba(255,255,255,${r() * 0.05})`;
      ctx.fillRect(0, y, 512, 1);
    }
  } else grain(ctx, 512, 128, light, dark, 21, false);
  // Extruded rack UVs are in scene units: repeat the picture every 25 units along the rack.
  const t = finish(c, true);
  t.repeat.set(0.12, 0.04);
  t.rotation = Math.PI / 2;
  cache.set(key, t);
  return t;
}

/** The table: bare dark wood, or a woven tablecloth in one of the colours. */
export function tableTexture(cloth: ClothKind): THREE.Texture {
  const key = `table|${cloth}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas(1024, 1024);
  if (cloth !== 'walnut') {
    ctx.fillStyle = CLOTH_COLOR[cloth];
    ctx.fillRect(0, 0, 1024, 1024);
    const r = rng(5);
    // Linen weave: fine crossing threads.
    for (let i = 0; i < 1024; i += 2) {
      ctx.fillStyle = `rgba(120, 105, 80, ${0.03 + r() * 0.06})`;
      ctx.fillRect(0, i, 1024, 1);
      ctx.fillStyle = `rgba(255, 255, 255, ${0.03 + r() * 0.05})`;
      ctx.fillRect(i, 0, 1, 1024);
    }
    const t = finish(c, true);
    t.repeat.set(3, 3);
    cache.set(key, t);
    return t;
  }
  grain(ctx, 1024, 1024, '#3a2d24', '#16100c', 31, false);
  const r = rng(77);
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = `rgba(255,240,220,${r() * 0.025})`;
    ctx.fillRect(r() * 1024, r() * 1024, 40 + r() * 200, 1);
  }
  const t = finish(c, true);
  t.repeat.set(2, 2);
  cache.set(key, t);
  return t;
}

/** A small chip over a robbed meld: what it scores for its owner. */
export function chipTexture(text: string): THREE.Texture {
  const key = `chip|${text}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas(384, 96);
  ctx.fillStyle = 'rgba(120, 30, 30, 0.88)';
  roundRect(ctx, 4, 4, 376, 88, 40);
  ctx.fill();
  ctx.fillStyle = '#fff4e0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 46px "Segoe UI", Roboto, Arial, sans-serif';
  ctx.fillText(text, 192, 50, 350);
  const t = finish(c);
  cache.set(key, t);
  return t;
}

/** A name label lying on the table. */
export function labelTexture(text: string, sub: string, highlight: boolean, bot: boolean): THREE.Texture {
  const key = `label|${text}|${sub}|${highlight}|${bot}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas(512, 128);
  ctx.fillStyle = highlight ? 'rgba(242, 193, 78, 0.95)' : 'rgba(0, 0, 0, 0.45)';
  roundRect(ctx, 4, 4, 504, 120, 28);
  ctx.fill();
  ctx.fillStyle = highlight ? '#1b1b1b' : '#f4f1e8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 50px "Segoe UI", Roboto, Arial, sans-serif';
  const tw = Math.min(400, ctx.measureText(text).width);
  const ty = sub ? 46 : 64;
  ctx.fillText(text, 256 + 22, ty, 400);
  // A little robot or person before the name (drawn: emoji fonts differ between computers).
  const ix = 256 + 22 - tw / 2 - 38;
  const ink = ctx.fillStyle;
  ctx.save();
  ctx.translate(ix, ty);
  if (bot) {
    ctx.fillRect(-1.5, -24, 3, 8);
    ctx.beginPath();
    ctx.arc(0, -25, 3.5, 0, Math.PI * 2);
    ctx.fill();
    roundRect(ctx, -17, -17, 34, 30, 7);
    ctx.fill();
    ctx.fillStyle = highlight ? 'rgb(242, 193, 78)' : '#3a3a3a';
    ctx.beginPath();
    ctx.arc(-7, -4, 4, 0, Math.PI * 2);
    ctx.arc(7, -4, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-7, 5, 14, 3);
  } else {
    ctx.beginPath();
    ctx.arc(0, -10, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, 14, 17, 12, 0, Math.PI, 0);
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = ink;
  if (sub) {
    ctx.font = '500 32px "Segoe UI", Roboto, Arial, sans-serif';
    ctx.fillText(sub, 256, 96, 480);
  }
  const t = finish(c);
  cache.set(key, t);
  return t;
}

/** The yellow dashed outline of a meld that is ready to lay, for a box of w x d table units. */
export function dashedBoxTexture(w: number, d: number): THREE.Texture {
  const key = `dash|${w.toFixed(1)}|${d.toFixed(1)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const s = 24;
  const [c, ctx] = canvas(Math.round(w * s), Math.round(d * s));
  ctx.strokeStyle = '#f2c14e';
  ctx.lineWidth = 0.22 * s;
  ctx.setLineDash([0.7 * s, 0.45 * s]);
  roundRect(ctx, ctx.lineWidth, ctx.lineWidth, c.width - 2 * ctx.lineWidth, c.height - 2 * ctx.lineWidth, 0.6 * s);
  ctx.stroke();
  const t = finish(c);
  cache.set(key, t);
  return t;
}

/** The face of the yellow "lay" button: a dark check mark on a yellow disc. */
export function checkTexture(enabled: boolean): THREE.Texture {
  const key = `check|${enabled}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas(128, 128);
  ctx.fillStyle = enabled ? '#f2c14e' : '#8d8470';
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2a2116';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(34, 66);
  ctx.lineTo(55, 88);
  ctx.lineTo(95, 42);
  ctx.stroke();
  const t = finish(c);
  cache.set(key, t);
  return t;
}
