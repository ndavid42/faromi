import { type RefObject, useLayoutEffect, useRef } from 'react';
import { motionOff } from './look';

/**
 * Tiles glide to their new place (FLIP). After every render each tile ([data-tile]) is
 * compared with where it was in the previous render: a moved tile slides from there, a
 * tile nobody could see before (drawn from the talon, laid or discarded by an opponent)
 * comes from its source: the talon for your rack, otherwise the player's name.
 * A tile being dragged is remembered at the drag ghost, so a drop glides from the pointer.
 */
type Point = { x: number; y: number };

const DURATION = 420;
const EASING = 'cubic-bezier(.2,.75,.25,1)';

function pagePos(el: Element): Point {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2 + window.scrollX, y: r.top + r.height / 2 + window.scrollY };
}

/**
 * Where the tile sits in the layout, without its own CSS transform: a selected tile is lifted by a
 * few pixels in CSS, and that lift must not count as a move to glide (it made selection look slow
 * and then jump: Dave, 2026-12-18). The lift has its own short CSS transition.
 */
function layoutPos(el: HTMLElement): Point {
  const p = pagePos(el);
  const tf = getComputedStyle(el).transform;
  if (!tf || tf === 'none') return p;
  const m = new DOMMatrix(tf);
  return { x: p.x - m.e, y: p.y - m.f };
}

/** Where a tile that was hidden before came from. */
function sourceOf(tile: HTMLElement): Point | null {
  if (tile.closest('.mine')) {
    const talon = document.querySelector('[data-talon]');
    if (talon) return pagePos(talon);
    // 3D: the rack is a page panel under the table; the tile comes from where it lay on the
    // table (a discard stack), otherwise from the talon.
    const three = (window as unknown as { faromi3d?: { where: (id: number) => Point | null; locate: (k: string) => Point | null } }).faromi3d;
    if (!three || !document.querySelector('.scene3d canvas')) return null;
    const p = three.where(Number(tile.dataset.tile)) ?? three.locate('talon');
    return p ? { x: p.x + window.scrollX, y: p.y + window.scrollY } : null;
  }
  const owner = (tile.closest<HTMLElement>('[data-owner]') ?? tile.closest<HTMLElement>('[data-seat]'))?.dataset.owner ??
    tile.closest<HTMLElement>('[data-seat]')?.dataset.seat;
  if (owner === undefined) return null;
  const who = document.querySelector(`[data-seat="${owner}"] .who`);
  return who ? pagePos(who) : null;
}

/**
 * A page-space offset in the tile's own coordinates: undoes the rotation of its ancestors
 * (the tilted discard stacks). Scales are ignored, as an ancestor may be mid-animation.
 */
function localOffset(tile: HTMLElement, dx: number, dy: number): Point {
  let angle = 0;
  for (let el: HTMLElement | null = tile.parentElement; el && el !== document.body; el = el.parentElement) {
    const tf = getComputedStyle(el).transform;
    if (tf && tf !== 'none') {
      const m = new DOMMatrix(tf);
      angle += Math.atan2(m.b, m.a);
    }
  }
  if (Math.abs(angle) < 1e-3) return { x: dx, y: dy };
  const c = Math.cos(-angle);
  const s = Math.sin(-angle);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

export function useFlip(root: RefObject<HTMLElement | null>, resetKey: unknown): void {
  const prev = useRef(new Map<string, Point>());
  const last = useRef<{ key: unknown; size: string } | null>(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const size = `${window.innerWidth}x${window.innerHeight}`;
    // Nothing glides on the first render, after a resize or in a new round.
    const still =
      !last.current ||
      last.current.key !== resetKey ||
      last.current.size !== size ||
      motionOff();
    last.current = { key: resetKey, size };
    const now = new Map<string, Point>();
    const ghost = new Map<string, Point>();
    for (const g of el.querySelectorAll<HTMLElement>('.dragghost [data-tile]')) ghost.set(g.dataset.tile!, pagePos(g));
    for (const t of el.querySelectorAll<HTMLElement>('[data-tile]')) {
      if (t.closest('.dragghost, .modal, .toast, .hintbar')) continue;
      const id = t.dataset.tile!;
      // A glide still running would distort the measurement: note where the tile shows now,
      // stop the glide, measure its true place, and resume the glide if that place is unchanged.
      const running = t.getAnimations().filter((a) => a.id === 'flip');
      const visual = running.length ? pagePos(t) : null;
      const saved = running.map((a) => ({ kf: (a.effect as KeyframeEffect).getKeyframes(), timing: a.effect!.getTiming(), time: a.currentTime }));
      running.forEach((a) => a.cancel());
      const pos = layoutPos(t);
      now.set(id, ghost.get(id) ?? pos);
      if (still || ghost.has(id)) continue;
      const before = prev.current.get(id);
      if (visual && before && Math.abs(before.x - pos.x) < 3 && Math.abs(before.y - pos.y) < 3) {
        for (const sv of saved) {
          const a = t.animate(sv.kf as Keyframe[], sv.timing as KeyframeAnimationOptions);
          a.id = 'flip';
          a.currentTime = sv.time;
        }
        continue;
      }
      const from = visual ?? before ?? sourceOf(t);
      if (!from) {
        if (!prev.current.has(id) && prev.current.size > 0 && t.closest('.mine')) {
          t.animate([{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EASING, id: 'flip' });
        }
        continue;
      }
      const dx = from.x - pos.x;
      const dy = from.y - pos.y;
      if (Math.abs(dx) < 3 && Math.abs(dy) < 3) continue;
      if (Math.abs(dx) > 4000 || Math.abs(dy) > 4000) continue;
      const o = localOffset(t, dx, dy);
      t.animate(
        [
          { transform: `translate(${o.x}px, ${o.y}px)`, zIndex: 30 },
          { transform: 'none', zIndex: 30 },
        ],
        { duration: DURATION, easing: EASING, id: 'flip' },
      );
    }
    prev.current = now;
  });
}
