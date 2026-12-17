/**
 * Sound effects, made on the fly with Web Audio (no sound files): short high ticks for tiles,
 * a chime when it is your turn, a little tune for a round and a fanfare for the match.
 * On or off is a personal choice, kept in localStorage.
 */
const KEY = 'faromi-sound';

let ctx: AudioContext | null = null;
let enabled = (() => {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
})();

export function soundOn(): boolean {
  return enabled;
}

export function setSoundOn(on: boolean): void {
  enabled = on;
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // private mode: only for this visit
  }
}

function audio(): AudioContext | null {
  if (!enabled || typeof window === 'undefined') return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  // Browsers start audio suspended until the first click or key press.
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

let noiseBuf: AudioBuffer | null = null;
function noise(a: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === a.sampleRate) return noiseBuf;
  noiseBuf = a.createBuffer(1, a.sampleRate * 0.3, a.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

/** A short, high tick, like a tile snapping onto a hard surface. */
function knock(a: AudioContext, at: number, pitch: number, gain: number): void {
  const src = a.createBufferSource();
  src.buffer = noise(a);
  const hp = a.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 3200 * pitch;
  const g = a.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + 0.025);
  src.connect(hp).connect(g).connect(a.destination);
  src.start(at);
  src.stop(at + 0.03);
  const o = a.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(2600 * pitch, at);
  o.frequency.exponentialRampToValueAtTime(1900 * pitch, at + 0.03);
  const og = a.createGain();
  og.gain.setValueAtTime(gain * 0.5, at);
  og.gain.exponentialRampToValueAtTime(0.001, at + 0.035);
  o.connect(og).connect(a.destination);
  o.start(at);
  o.stop(at + 0.04);
}

/** A soft bell-like note. */
function note(a: AudioContext, at: number, freq: number, dur: number, gain: number, type: OscillatorType = 'triangle'): void {
  const o = a.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(a.destination);
  o.start(at);
  o.stop(at + dur + 0.02);
}

const N = (semitones: number) => 1046.5 * Math.pow(2, semitones / 12); // from C6: light, high notes

export type Sfx = 'draw' | 'discard' | 'lay' | 'rob' | 'turn' | 'roundWin' | 'roundEnd' | 'matchWin' | 'pop';

export function play(sfx: Sfx): void {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + 0.01;
  switch (sfx) {
    case 'draw':
      knock(a, t, 1.2, 0.22);
      break;
    case 'discard':
      knock(a, t, 0.95, 0.35);
      break;
    case 'lay':
      for (let i = 0; i < 3; i++) knock(a, t + i * 0.06, 1 + i * 0.05, 0.3);
      break;
    case 'rob':
      knock(a, t, 1, 0.35);
      note(a, t + 0.06, N(7), 0.25, 0.08);
      note(a, t + 0.14, N(12), 0.3, 0.08);
      break;
    case 'turn':
      note(a, t, N(4), 0.35, 0.1);
      note(a, t + 0.12, N(9), 0.5, 0.1);
      break;
    case 'roundWin':
      [0, 4, 7, 12].forEach((s, i) => note(a, t + i * 0.11, N(s), 0.5, 0.12));
      break;
    case 'roundEnd':
      [7, 4, 0].forEach((s, i) => note(a, t + i * 0.14, N(s - 12), 0.4, 0.08));
      break;
    case 'matchWin':
      [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => note(a, t + i * 0.12 + (i > 3 ? 0.1 : 0), N(s - 12), i === 6 ? 1.2 : 0.4, 0.07, 'square'));
      break;
    case 'pop': {
      // A distant firework: a thump and a crackle.
      const src = a.createBufferSource();
      src.buffer = noise(a);
      const lp = a.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900 + Math.random() * 800;
      const g = a.createGain();
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      src.connect(lp).connect(g).connect(a.destination);
      src.start(t);
      src.stop(t + 0.3);
      break;
    }
  }
}
