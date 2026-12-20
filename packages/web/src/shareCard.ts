/**
 * The match-over share card (Dave, 2026-12-20: "can we include the table state too in the
 * picture?"): a PNG with the standings, the round-by-round table, the final table of the last
 * round (everyone's melds as small tiles) and the highlights. Drawn on a canvas, no DOM needed.
 */
import { type Meld, type RoundResult, type Tile, standings } from '@faromi/engine';
import { type Key, type Lang, tr } from './i18n';
import { matchHighlights } from './matchHighlights';
import { DARK_NUMBER, PALETTES, type Palette, lightPanel } from './palette';

export interface ShareInput {
  lang: Lang;
  names: string[];
  results: RoundResult[];
  totals: number[];
  /** The table at the end of the last round. */
  melds: Meld[];
  /** Points robbed per seat in the last round (shown beside their melds). */
  stolenPts?: number[];
  palette?: Palette;
  material?: 'wood' | 'plastic';
  /** Painted panel with a light number, or a coloured number (ink). Default: by material. */
  design?: 'painted' | 'ink';
  date?: Date;
  /** Quick game: the one round type played. */
  onlyRound?: number;
}

const W = 1080;
const PAD = 56;
const TW = 30;
const TH = 41;
const TGAP = 3;
const MGAP = 28;
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const C = {
  felt: '#1f5a3a',
  feltDark: '#123a25',
  ink: '#f4f1e8',
  muted: '#bcd3c4',
  accent: '#f2c14e',
  panel: 'rgba(0,0,0,0.22)',
  line: 'rgba(255,255,255,0.12)',
};
const MEDAL = ['#f2c14e', '#cfd6dc', '#d08b4f'];

/** The tiles of a meld in table order, with null for a gap a robbery left in a run. */
function meldTiles(m: Meld): (Tile | null)[] {
  if (m.kind === 'set') return m.cells.map((c) => c.tile);
  const cells = [...m.cells].sort((a, b) => a.pos - b.pos);
  const out: (Tile | null)[] = [];
  cells.forEach((c, i) => {
    if (i > 0 && c.pos > cells[i - 1]!.pos + 1) out.push(null);
    out.push(c.tile);
  });
  return out;
}

/** A robbed run keeps only a small gap where its middle tiles were, like on the table. */
const GAPW = 4;
const cellW = (t: Tile | null) => (t ? TW : GAPW);
const meldWidth = (tiles: (Tile | null)[]) => tiles.reduce((a, t) => a + cellW(t), 0) + (tiles.length - 1) * TGAP;

/** Rows of melds that fit in the width, as lists of meld indexes. */
function flow(widths: number[], width: number): number[][] {
  const rows: number[][] = [];
  let row: number[] = [];
  let x = 0;
  widths.forEach((w, i) => {
    if (row.length && x + MGAP + w > width) {
      rows.push(row);
      row = [];
      x = 0;
    }
    x += (row.length ? MGAP : 0) + w;
    row.push(i);
  });
  if (row.length) rows.push(row);
  return rows;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawTile(ctx: CanvasRenderingContext2D, t: Tile, x: number, y: number, pal: Palette, material: 'wood' | 'plastic', ink = material === 'plastic'): void {
  ctx.save();
  tileBody(ctx, t, x, y, pal, material, ink);
  ctx.restore();
}

function tileBody(ctx: CanvasRenderingContext2D, t: Tile, x: number, y: number, pal: Palette, material: 'wood' | 'plastic', ink: boolean): void {
  const p = PALETTES[pal];
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1.5;
  rr(ctx, x, y, TW, TH, 4);
  if (material === 'wood') {
    const g = ctx.createLinearGradient(x, y, x + TW, y + TH);
    g.addColorStop(0, '#e9cc9a');
    g.addColorStop(1, '#cfa66c');
    ctx.fillStyle = g;
  } else ctx.fillStyle = '#f3ecd9';
  ctx.fill();
  ctx.restore();
  const cx = x + TW / 2;
  if (!ink) {
    const fill = p.paint[t.color];
    rr(ctx, x + 3, y + 3, TW - 6, TH - 6, 2.5);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.fillStyle = lightPanel(fill) ? DARK_NUMBER : '#fffaf0';
  } else ctx.fillStyle = p.ink[t.color];
  if (t.joker) {
    // A smiley, like the wooden jokers.
    const cy = y + TH / 2;
    ctx.strokeStyle = ctx.fillStyle as string;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - 3.3, cy - 2.5, 1.5, 0, Math.PI * 2);
    ctx.arc(cx + 3.3, cy - 2.5, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy + 0.5, 5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    return;
  }
  ctx.font = `700 ${t.value >= 10 ? 16 : 19}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(t.value), cx, y + TH / 2 - 3);
  ctx.beginPath();
  ctx.arc(cx, y + TH - 9.5, 2.3, 0, Math.PI * 2);
  ctx.fill();
}

function fit(ctx: CanvasRenderingContext2D, s: string, max: number): string {
  if (ctx.measureText(s).width <= max) return s;
  let t = s;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

export function drawShareCard(
  input: ShareInput,
  canvas: HTMLCanvasElement | OffscreenCanvas = document.createElement('canvas'),
): HTMLCanvasElement | OffscreenCanvas {
  const t = (key: Key, params?: Record<string, string | number>) => tr(input.lang, key, params);
  const pal = input.palette ?? 'classic';
  const material = input.material ?? 'wood';
  const ink = (input.design ?? (material === 'plastic' ? 'ink' : 'painted')) === 'ink';
  const n = input.names.length;
  const st = standings({ totals: input.totals });
  const rounds = input.results.length;
  const lastRound = input.onlyRound ?? rounds;
  const hl = matchHighlights(input.results, n);

  // Layout, top to bottom.
  const nameW = 190;
  const meldArea = W - 2 * PAD - nameW - 24;
  const byOwner = input.names.map((_, seat) => input.melds.filter((m) => m.owner === seat).map(meldTiles));
  const meldRows = byOwner.map((ms) =>
    ms.length
      ? flow(
          ms.map((m) => meldWidth(m)),
          meldArea,
        )
      : [],
  );
  const headerH = 130;
  const podiumH = 150;
  const tableH = 52 + 46 * n;
  const footH = 90;
  // First pass on a tall canvas finds the height, the second draws at that size.
  canvas.width = W;
  canvas.height = 4000;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const H = paint(4000) + footH;
  canvas.height = H;
  paint(H);
  return canvas;

  function paint(H: number): number {
    // Felt.
    const bg = ctx.createRadialGradient(W / 2, H * 0.35, 100, W / 2, H * 0.5, H);
    bg.addColorStop(0, C.felt);
    bg.addColorStop(1, C.feltDark);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(242,193,78,0.5)';
    ctx.lineWidth = 3;
    rr(ctx, 18, 18, W - 36, H - 36, 22);
    ctx.stroke();

    let y = PAD;
    // Header: brand and date.
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = C.ink;
    ctx.font = `800 58px ${FONT}`;
    ctx.fillText('Farömi', PAD, y + 50);
    ctx.font = `500 26px ${FONT}`;
    ctx.fillStyle = C.muted;
    const date = (input.date ?? new Date()).toLocaleDateString(input.lang === 'hu' ? 'hu-HU' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' });
    const kind = input.onlyRound ? t('shareQuick', { n: input.onlyRound }) : t('shareMatch');
    ctx.fillText(`${kind} · ${date}`, PAD, y + 92);
    // Three little tiles on the right, as a logo.
    const logo: Tile[] = [
      { id: -1, joker: false, color: 'red', value: 12 },
      { id: -2, joker: false, color: 'blue', value: 13 },
      { id: -3, joker: false, color: 'yellow', value: 1 },
    ];
    logo.forEach((tile, i) => drawTile(ctx, tile, W - PAD - 3 * TW - 2 * TGAP + i * (TW + TGAP), y + 18, pal, material, ink));
    y += headerH;

    // Podium: one card per player, best first.
    const order = [...st].sort((a, b) => a.place - b.place || a.seat - b.seat);
    const cw = (W - 2 * PAD - (n - 1) * 16) / n;
    order.forEach((r, i) => {
      const x = PAD + i * (cw + 16);
      rr(ctx, x, y, cw, podiumH - 10, 16);
      ctx.fillStyle = r.place === 1 ? 'rgba(242,193,78,0.18)' : C.panel;
      ctx.fill();
      if (r.place === 1) {
        ctx.strokeStyle = C.accent;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(x + 34, y + 38, 19, 0, Math.PI * 2);
      ctx.fillStyle = MEDAL[r.place - 1] ?? 'rgba(255,255,255,0.25)';
      ctx.fill();
      ctx.fillStyle = r.place <= 3 ? '#2a2012' : C.ink;
      ctx.font = `800 21px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(r.place), x + 34, y + 39);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = C.ink;
      ctx.font = `700 26px ${FONT}`;
      ctx.fillText(fit(ctx, input.names[r.seat]!, cw - 76), x + 64, y + 47);
      ctx.font = `800 50px ${FONT}`;
      ctx.fillStyle = r.place === 1 ? C.accent : C.ink;
      ctx.fillText(String(r.total), x + 22, y + 116);
    });
    y += podiumH + 30;

    // Round table.
    rr(ctx, PAD, y, W - 2 * PAD, tableH, 16);
    ctx.fillStyle = C.panel;
    ctx.fill();
    const colX0 = PAD + 24 + nameW;
    const cols = rounds + 1;
    const colW = (W - 2 * PAD - 24 - nameW - 16) / cols;
    ctx.font = `600 20px ${FONT}`;
    ctx.fillStyle = C.muted;
    ctx.textAlign = 'center';
    const roundNo = (i: number) => (input.onlyRound ? input.onlyRound : i + 1);
    for (let c = 0; c < cols; c++) ctx.fillText(c < rounds ? `${roundNo(c)}.` : 'Σ', colX0 + c * colW + colW / 2, y + 36);
    for (let s = 0; s < n; s++) {
      const ry = y + 52 + s * 46;
      ctx.fillStyle = C.line;
      ctx.fillRect(PAD + 16, ry, W - 2 * PAD - 32, 1);
      ctx.textAlign = 'left';
      ctx.fillStyle = C.ink;
      ctx.font = `600 22px ${FONT}`;
      ctx.fillText(fit(ctx, input.names[s]!, nameW - 8), PAD + 24, ry + 31);
      ctx.textAlign = 'center';
      input.results.forEach((res, c) => {
        const cx = colX0 + c * colW + colW / 2;
        const won = res.winner === s;
        ctx.font = `${won ? 800 : 500} 22px ${FONT}`;
        ctx.fillStyle = won ? C.accent : C.ink;
        ctx.fillText(`${res.scores[s]!.total}${won ? ' ★' : ''}`, cx, ry + 31);
        if (won && (res.winType === 'rummy' || res.winType === 'superRummy')) {
          ctx.strokeStyle = C.accent;
          ctx.lineWidth = 2;
          rr(ctx, cx - colW / 2 + 6, ry + 6, colW - 12, 36, 7);
          ctx.stroke();
          if (res.winType === 'superRummy') {
            rr(ctx, cx - colW / 2 + 10, ry + 10, colW - 20, 28, 5);
            ctx.stroke();
          }
        }
      });
      const best = st.find((r) => r.seat === s)!.place === 1;
      ctx.font = `800 24px ${FONT}`;
      ctx.fillStyle = best ? C.accent : C.ink;
      ctx.fillText(String(input.totals[s]), colX0 + rounds * colW + colW / 2, ry + 31);
    }
    y += tableH + 34;

    // The final table: everyone's melds of the last round.
    ctx.textAlign = 'left';
    ctx.fillStyle = C.ink;
    ctx.font = `700 26px ${FONT}`;
    ctx.fillText(t('shareFinalTable', { n: lastRound }), PAD, y + 26);
    y += 60;
    const last = input.results[rounds - 1];
    for (let s = 0; s < n; s++) {
      const rows = meldRows[s]!;
      const stolen = input.stolenPts?.[s] ?? 0;
      const h = Math.max(Math.max(1, rows.length) * (TH + 12), stolen > 0 ? 84 : 62);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = C.ink;
      ctx.font = `600 22px ${FONT}`;
      ctx.fillText(fit(ctx, input.names[s]!, nameW - 8), PAD, y + 28);
      ctx.font = `500 18px ${FONT}`;
      ctx.fillStyle = last?.winner === s ? C.accent : C.muted;
      const sub = last ? (last.winner === s ? t('shareOut') : last.scores[s]!.noMeld ? '−100' : `${last.scores[s]!.total} ${t('sharePts')}`) : '';
      ctx.fillText(sub, PAD, y + 52);
      if (stolen > 0) ctx.fillText(`+${stolen} ${t('shareRobbed')}`, PAD, y + 74);
      if (!rows.length) {
        ctx.fillStyle = C.muted;
        ctx.font = `italic 500 20px ${FONT}`;
        ctx.fillText(t('shareNoMelds'), PAD + nameW + 24, y + 28);
      }
      rows.forEach((row, ri) => {
        let x = PAD + nameW + 24;
        const ty = y + ri * (TH + 12);
        for (const mi of row) {
          const tiles = byOwner[s]![mi]!;
          let tx = x;
          for (const tile of tiles) {
            if (tile) drawTile(ctx, tile, tx, ty, pal, material, ink);
            tx += cellW(tile) + TGAP;
          }
          x += meldWidth(tiles) + MGAP;
        }
      });
      y += h + 22;
      if (s < n - 1) {
        ctx.fillStyle = C.line;
        ctx.fillRect(PAD, y - 12, W - 2 * PAD, 1);
      }
    }

    // Highlights, two per row.
    if (hl.length) {
      y += 24;
      ctx.fillStyle = C.ink;
      ctx.font = `700 26px ${FONT}`;
      ctx.fillText(t('shareHighlights'), PAD, y + 26);
      y += 56;
      const hw = (W - 2 * PAD - 16) / 2;
      hl.forEach((h, i) => {
        const x = PAD + (i % 2) * (hw + 16);
        const hy = y + Math.floor(i / 2) * 64;
        rr(ctx, x, hy, hw, 52, 12);
        ctx.fillStyle = C.panel;
        ctx.fill();
        ctx.textAlign = 'left';
        ctx.font = `500 19px ${FONT}`;
        ctx.fillStyle = C.muted;
        const label = t(`hl_${h.key}` as Key);
        ctx.fillText(label, x + 16, hy + 33);
        const lw = ctx.measureText(label).width;
        ctx.font = `700 20px ${FONT}`;
        ctx.fillStyle = C.ink;
        const who = h.seats.map((s) => input.names[s]!).join(', ');
        const val = t(`hlv_${h.key}` as Key, { n: h.value });
        ctx.fillText(fit(ctx, `${who} · ${val}`, hw - lw - 44), x + 28 + lw, hy + 33);
      });
      y += Math.ceil(hl.length / 2) * 64;
    }

    // Footer.
    ctx.textAlign = 'center';
    ctx.font = `600 22px ${FONT}`;
    ctx.fillStyle = C.muted;
    ctx.fillText('faromi.ndavid.eu', W / 2, H - 46);
    return y;
  }
}

/** Shares the card as a PNG (phones: the share sheet), or downloads it where sharing files isn't possible. */
export async function shareCard(input: ShareInput): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const canvas = drawShareCard(input) as HTMLCanvasElement;
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) throw new Error('Could not draw the picture.');
  const d = input.date ?? new Date();
  const name = `faromi-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.png`;
  const file = new File([blob], name, { type: 'image/png' });
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  if (coarse && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Farömi' });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}
