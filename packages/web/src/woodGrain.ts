/**
 * Wood grain for the DOM tiles and rack, after Dave's photos of his set (2026-12-19): every wooden
 * tile shows faint, slightly wavy stripes on its face, and on its top edge the same stripes,
 * bolder and slanted, as end grain. Twelve patterns, picked by tile id, so a tile always looks
 * the same. The rack's planks get long, gently wavy horizontal grain.
 */
const VARIANTS = 12;
export const grainClass = (tileId: number) => `g${tileId % VARIANTS}`;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const uni = (r: () => number, a: number, b: number) => a + (b - a) * r();
const pick = <T,>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)]!;
const f = (n: number) => n.toFixed(1);
const uri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

function tileGrain(seed: number, E = 10): [string, string] {
  const r = rng(seed * 7919 + 17);
  const lines: [number, number, number][] = [];
  for (let x = uni(r, -2, 2); x < 52; x += pick(r, [3.0, 3.6, 4.2, 5.0, 5.8])) lines.push([x, pick(r, [1.2, 1.6, 2.0, 2.6, 3.2]), uni(r, 0.55, 1)]);
  const slant = uni(r, -1, 1) * E;
  const face: string[] = [];
  const top: string[] = [];
  for (const [x, w, k] of lines) {
    let d = `M${f(x)} 0`;
    let cx = x;
    for (let y = 0; y < 64; ) {
      const y2 = y + uni(r, 10, 22);
      const nx = cx + uni(r, -0.7, 0.7);
      d += ` Q${f(cx + uni(r, -1, 1))} ${f((y + y2) / 2)} ${f(nx)} ${f(y2)}`;
      cx = nx;
      y = y2;
    }
    face.push(`<path d="${d}" stroke="rgb(135,95,55)" stroke-opacity="${(0.42 * k).toFixed(2)}" stroke-width="${f(w * 0.8)}" fill="none"/>`);
    // The same stripe on the top edge: from the front (bottom, where it meets the face) to the back, slanted.
    const bend = uni(r, -1.2, 1.2);
    top.push(`<path d="M${f(x)} ${E} Q${f(x + slant / 2 + bend)} ${E / 2} ${f(x + slant)} 0" stroke="rgb(110,78,48)" stroke-opacity="${(0.62 * k).toFixed(2)}" stroke-width="${f(w)}" fill="none"/>`);
  }
  const svg = (h: number, body: string[]) => `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="${h}" viewBox="0 0 48 ${h}" preserveAspectRatio="none">${body.join('')}</svg>`;
  return [uri(svg(64, face)), uri(svg(E, top))];
}

function rackGrain(seed: number, W = 640, H = 90): string {
  const r = rng(seed);
  const parts: string[] = [];
  for (let y = uni(r, 0, 4); y < H; y += pick(r, [2.5, 3.5, 5, 7, 9, 12])) {
    const w = pick(r, [0.5, 0.8, 1.1, 1.6, 2.2]);
    let d = `M0 ${f(y)}`;
    let cy = y;
    for (let x = 0; x < W; ) {
      const x2 = x + uni(r, 60, 180);
      const ny = cy + uni(r, -1.6, 1.6);
      d += ` Q${Math.round((x + x2) / 2)} ${f(cy + uni(r, -2.5, 2.5))} ${Math.round(x2)} ${f(ny)}`;
      cy = ny;
      x = x2;
    }
    parts.push(`<path d="${d}" stroke="rgb(150,100,50)" stroke-opacity="${uni(r, 0.05, 0.2).toFixed(2)}" stroke-width="${w}" fill="none"/>`);
  }
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${parts.join('')}</svg>`);
}

let installed = false;
/** Adds the grain patterns to the page once (as CSS variables the stylesheet uses). */
export function installWoodGrain() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const rules = [`.rack { --rackgrain: ${rackGrain(11)}; }`];
  for (let i = 0; i < VARIANTS; i++) {
    const [face, top] = tileGrain(i);
    rules.push(`.tile.g${i} { --g: ${face}; --gt: ${top}; }`);
  }
  const el = document.createElement('style');
  el.id = 'faromi-wood-grain';
  el.textContent = rules.join('\n');
  document.head.appendChild(el);
}
