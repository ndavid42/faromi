import type { Color, Tile } from '@faromi/engine';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Lang } from './i18n';
import { motionOff } from './look';
import { TileView } from './TileView';

/**
 * Small looping animations in the rulebook (Dave, 2026-12-18): tiles glide between the table,
 * the rack and the piles, one step at a time with a caption. With animations off it shows the
 * steps as buttons instead of playing by itself.
 */
type Pos = { x: number; y: number; hidden?: boolean; hl?: boolean; back?: boolean };
interface Step {
  caption: [string, string];
  at: Record<string, Pos>;
}
interface Area {
  x: number;
  y: number;
  w: number;
  h?: number;
  label: [string, string];
  pile?: boolean;
}
export interface AnimSpec {
  tiles: Record<string, string>;
  areas: Area[];
  steps: Step[];
  height: number;
}

const C: Record<string, Color> = { r: 'red', b: 'blue', y: 'yellow', g: 'green' };
const UX = 38;
const UY = 58;
/** Room above the first row for the area labels. */
const TOP = 16;

function tileOf(code: string, id: number): Tile {
  if (code.startsWith('j')) return { id, joker: true, color: C[code[1] ?? 'r']!, value: 0 } as Tile;
  return { id, joker: false, color: C[code[0]!]!, value: Number(code.slice(1)) } as Tile;
}

export function RulesAnim(props: { lang: Lang; spec: AnimSpec }) {
  const { spec } = props;
  const hu = props.lang === 'hu';
  const still = motionOff();
  const [step, setStep] = useState(still ? spec.steps.length - 1 : 0);
  const [playing, setPlaying] = useState(!still);
  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => setStep((s) => (s + 1) % spec.steps.length), step === spec.steps.length - 1 ? 2600 : 1700);
    return () => clearTimeout(id);
  }, [playing, step, spec.steps.length]);
  const cur = spec.steps[step]!;
  const width = Math.max(...spec.areas.map((a) => (a.x + a.w) * UX)) + 8;
  const height = spec.height * UY + TOP + 6;
  // Narrow screens: the whole scene shrinks to fit.
  const box = useRef<HTMLElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(Math.min(1, el.clientWidth / width));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);
  return (
    <figure className="ranim" ref={box}>
      <div style={{ height: height * scale }}>
      <div className="ranimstage" style={{ width, height, transform: `scale(${scale})`, transformOrigin: '0 0' }}>
        {spec.areas.map((a, i) => (
          <div key={i} className={`ranimarea ${a.pile ? 'pile' : ''}`} style={{ left: a.x * UX - 4, top: a.y * UY - 4 + TOP, width: a.w * UX + 4, height: (a.h ?? 1) * UY - 6 }}>
            <span>{a.label[hu ? 0 : 1]}</span>
          </div>
        ))}
        {Object.entries(spec.tiles).map(([key, code], i) => {
          const p = cur.at[key];
          if (!p) return null;
          return (
            <span
              key={key}
              className={`ranimtile ${p.hl ? 'hl' : ''} ${p.hidden ? 'gone' : ''}`}
              style={{ transform: `translate(${p.x * UX}px, ${p.y * UY + 7 + TOP}px)`, zIndex: p.hl ? 3 : 1 }}
            >
              {p.back ? <span className="tile small back" /> : <TileView tile={tileOf(code, 9000 + i)} small />}
            </span>
          );
        })}
      </div>
      </div>
      <figcaption>
        <span className="ranimsteps">
          {spec.steps.map((_, i) => (
            <button
              key={i}
              className={i === step ? 'on' : ''}
              aria-label={`${i + 1}`}
              onClick={() => {
                setPlaying(false);
                setStep(i);
              }}
            />
          ))}
          <button className="ranimplay" onClick={() => setPlaying(!playing)} aria-label={playing ? (hu ? 'Szünet' : 'Pause') : hu ? 'Lejátszás' : 'Play'}>
            {playing ? '❚❚' : '▶'}
          </button>
        </span>
        <span className="ranimcap">{cur.caption[hu ? 0 : 1] as ReactNode}</span>
      </figcaption>
    </figure>
  );
}

// ---------- the animations ----------

/** A turn: draw from the talon, lay a run, discard. */
export const TURN_ANIM: AnimSpec = {
  height: 2.55,
  tiles: { a: 'r4', b: 'r5', c: 'r7', d: 'b9', e: 'g2', t: 'r6' },
  areas: [
    { x: 0, y: 0, w: 2, label: ['Talon', 'Talon'], pile: true },
    { x: 3, y: 0, w: 4, label: ['Asztalod', 'Your table'] },
    { x: 8, y: 0, w: 2, label: ['Dobott lapjaid', 'Your discards'], pile: true },
    { x: 1, y: 1.5, w: 7, label: ['Táblád', 'Your rack'] },
  ],
  steps: [
    {
      caption: ['Kezdés: ez van a tábládon.', 'Start: this is on your rack.'],
      at: { t: { x: 0.5, y: 0, back: true }, a: { x: 1.5, y: 1.5 }, b: { x: 2.5, y: 1.5 }, c: { x: 3.5, y: 1.5 }, d: { x: 4.5, y: 1.5 }, e: { x: 5.5, y: 1.5 } },
    },
    {
      caption: ['1. Húzás: egy lap a talonból (vagy a jobb oldali dobott lapokból).', '1. Draw: a tile from the talon (or from the discards on your right).'],
      at: { t: { x: 6.5, y: 1.5, hl: true }, a: { x: 1.5, y: 1.5 }, b: { x: 2.5, y: 1.5 }, c: { x: 3.5, y: 1.5 }, d: { x: 4.5, y: 1.5 }, e: { x: 5.5, y: 1.5 } },
    },
    {
      caption: ['2. Lerakás: a piros 4-5-6-7 számsor az asztalodra kerül.', '2. Lay: the red 4-5-6-7 run goes to your table.'],
      at: { a: { x: 3, y: 0, hl: true }, b: { x: 4, y: 0, hl: true }, t: { x: 5, y: 0, hl: true }, c: { x: 6, y: 0, hl: true }, d: { x: 4.5, y: 1.5 }, e: { x: 5.5, y: 1.5 } },
    },
    {
      caption: ['3. Dobás: egy lapot a saját dobott lapjaidra teszel, és vége a lépésnek.', '3. Discard: one tile goes on your own discard pile, and your turn is over.'],
      at: { a: { x: 3, y: 0 }, b: { x: 4, y: 0 }, t: { x: 5, y: 0 }, c: { x: 6, y: 0 }, d: { x: 4.5, y: 1.5 }, e: { x: 8.5, y: 0, hl: true } },
    },
  ],
};

/** Robbery: a 10 added to the end of a run takes out two middle tiles worth 5 each. */
export const ROB_ANIM: AnimSpec = {
  height: 2.55,
  tiles: { a: 'y7', b: 'y8', c: 'y9', d: 'y10', e: 'b3' },
  areas: [
    { x: 0, y: 0, w: 5, label: ['Más játékos sora', 'Another player’s meld'] },
    { x: 6, y: 0, w: 3, label: ['Rabolt lapjaid', 'Your stolen tiles'] },
    { x: 1, y: 1.5, w: 4, label: ['Táblád', 'Your rack'] },
  ],
  steps: [
    {
      caption: ['A sárga 7-8-9 valaki más sora. Nálad van a sárga 10.', 'Yellow 7-8-9 is someone else’s meld. You have the yellow 10.'],
      at: { a: { x: 0.5, y: 0 }, b: { x: 1.5, y: 0 }, c: { x: 2.5, y: 0 }, d: { x: 1.5, y: 1.5 }, e: { x: 2.5, y: 1.5 } },
    },
    {
      caption: ['A 10-est a sor végére rakod: 10 pontot adtál.', 'You add the 10 at the end of the run: you gave 10 points.'],
      at: { a: { x: 0.5, y: 0 }, b: { x: 1.5, y: 0 }, c: { x: 2.5, y: 0 }, d: { x: 3.5, y: 0, hl: true }, e: { x: 2.5, y: 1.5 } },
    },
    {
      caption: ['Cserébe 10 pontot veszel ki a közepéről: a 8-ast és a 9-est (5 + 5).', 'In return you take 10 points from the middle: the 8 and the 9 (5 + 5).'],
      at: { a: { x: 0.5, y: 0 }, b: { x: 6.5, y: 0, hl: true }, c: { x: 7.5, y: 0, hl: true }, d: { x: 3.5, y: 0 }, e: { x: 2.5, y: 1.5 } },
    },
    {
      caption: ['A sor hézaggal is érvényes marad; a rabolt lapok csak pontot érnek a forduló végén.', 'The meld stays valid with the gap; stolen tiles only count as points at the end of the round.'],
      at: { a: { x: 0.5, y: 0 }, b: { x: 6.5, y: 0 }, c: { x: 7.5, y: 0 }, d: { x: 3.5, y: 0 }, e: { x: 2.5, y: 1.5 } },
    },
  ],
};

/** Joker swap: the real tile replaces the joker, which then has to be laid this turn. */
export const JOKER_ANIM: AnimSpec = {
  height: 2.55,
  tiles: { a: 'b6', j: 'jy', c: 'b8', d: 'b7', e: 'r11', f: 'r12', g: 'r13' },
  areas: [
    { x: 0, y: 0, w: 4, label: ['Egy sor az asztalon', 'A meld on the table'] },
    { x: 5, y: 0, w: 4, label: ['Asztalod', 'Your table'] },
    { x: 1, y: 1.5, w: 6, label: ['Táblád', 'Your rack'] },
  ],
  steps: [
    {
      caption: ['A kék 6-dzsóker-8 sorban a dzsóker a kék 7-est helyettesíti. Nálad van a kék 7.', 'In blue 6-joker-8 the joker stands for the blue 7. You have the blue 7.'],
      at: { a: { x: 0.5, y: 0 }, j: { x: 1.5, y: 0 }, c: { x: 2.5, y: 0 }, d: { x: 1.5, y: 1.5 }, e: { x: 2.5, y: 1.5 }, f: { x: 3.5, y: 1.5 }, g: { x: 4.5, y: 1.5 } },
    },
    {
      caption: ['A 7-est a dzsókerre húzod: a 7-es a helyére kerül, a dzsóker a tábládra.', 'You drag the 7 onto the joker: the 7 takes its place, the joker comes to your rack.'],
      at: { a: { x: 0.5, y: 0 }, d: { x: 1.5, y: 0, hl: true }, c: { x: 2.5, y: 0 }, j: { x: 1.5, y: 1.5, hl: true }, e: { x: 2.5, y: 1.5 }, f: { x: 3.5, y: 1.5 }, g: { x: 4.5, y: 1.5 } },
    },
    {
      caption: ['A dzsókert még ebben a lépésben le kell raknod, mielőtt eldobsz: itt a piros 11-12-13 mellé.', 'You must lay the joker this same turn, before you discard: here with the red 11-12-13.'],
      at: { a: { x: 0.5, y: 0 }, d: { x: 1.5, y: 0 }, c: { x: 2.5, y: 0 }, e: { x: 5, y: 0, hl: true }, f: { x: 6, y: 0, hl: true }, g: { x: 7, y: 0, hl: true }, j: { x: 8, y: 0, hl: true } },
    },
  ],
};
