import { useEffect, useRef } from 'react';
import { play } from './sound';

/**
 * A celebration over the whole page: confetti for a round you won, confetti and fireworks for
 * the end of the match. A canvas that lets clicks through and clears itself after a few seconds.
 */
type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; spin: number; rot: number; kind: 'confetti' | 'spark' };

const COLORS = ['#d8342c', '#1f63c4', '#e8a514', '#2e8b3e', '#f2c14e', '#ffffff'];

export function Celebration(props: { kind: 'confetti' | 'fireworks'; seconds?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const g = canvas.getContext('2d');
    if (!g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let w = 0;
    let h = 0;
    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    const parts: Particle[] = [];
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const pick = () => COLORS[Math.floor(Math.random() * COLORS.length)]!;
    const confetti = (n: number) => {
      for (let i = 0; i < n; i++)
        parts.push({ x: rnd(0, w), y: rnd(-h * 0.3, -10), vx: rnd(-40, 40), vy: rnd(60, 160), life: 0, max: rnd(3, 5), color: pick(), size: rnd(6, 11), spin: rnd(-8, 8), rot: rnd(0, 6), kind: 'confetti' });
    };
    const burst = () => {
      const x = rnd(w * 0.15, w * 0.85);
      const y = rnd(h * 0.12, h * 0.45);
      const color = pick();
      const n = 60;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const v = rnd(120, 260);
        parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: rnd(0.9, 1.5), color: Math.random() < 0.2 ? '#ffffff' : color, size: rnd(2, 3.2), spin: 0, rot: 0, kind: 'spark' });
      }
      play('pop');
    };
    const total = props.seconds ?? (props.kind === 'fireworks' ? 6 : 4);
    confetti(props.kind === 'fireworks' ? 160 : 110);
    let nextBurst = 0.2;
    let t = 0;
    let last = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      if (props.kind === 'fireworks' && t < total - 1.5 && t >= nextBurst) {
        burst();
        nextBurst = t + rnd(0.35, 0.8);
      }
      g.clearRect(0, 0, w, h);
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i]!;
        p.life += dt;
        if (p.life > p.max || p.y > h + 20) {
          parts.splice(i, 1);
          continue;
        }
        if (p.kind === 'confetti') {
          p.vy += 30 * dt;
          p.vx += Math.sin(t * 3 + p.rot) * 20 * dt;
          p.rot += p.spin * dt;
        } else {
          p.vy += 160 * dt;
          p.vx *= 1 - 1.6 * dt;
          p.vy *= 1 - 1.6 * dt;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const fade = Math.min(1, (p.max - p.life) * 2);
        g.globalAlpha = fade;
        g.fillStyle = p.color;
        if (p.kind === 'confetti') {
          g.save();
          g.translate(p.x, p.y);
          g.rotate(p.rot);
          g.fillRect(-p.size / 2, -p.size / 4, p.size, (p.size / 2) * Math.abs(Math.cos(p.rot * 1.7)) + 1);
          g.restore();
        } else {
          g.beginPath();
          g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.globalAlpha = 1;
      if (t < total || parts.length > 0) raf = requestAnimationFrame(frame);
      else g.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [props.kind, props.seconds]);
  return <canvas ref={ref} className="celebration" aria-hidden />;
}
