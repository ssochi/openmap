// Every sound effect: a few noises and tones each, short, soft at the edges and a little funny.
//   SFX[name] = [level, (k) => ...]: k is a small kit bound to a moment and an output, see Kit. Levels are balanced with
//   tools/game-sound.mjs: blows loudest, steps and buttons far below.
import { VOICES } from './synth.js';

/** p: pitch factor of this one sound; times in seconds from its start. */
class Kit {
  constructor(synth, t, out, p) { Object.assign(this, { s: synth, t, out, p }); }
  /** A tone that glides from f to `to` (a list: through all of them) within d. */
  tone(f, to, { at = 0, d = 0.15, a = 0.004, v = 0.5, wave = 'sine', wet = 0.15, wobble = 0 } = {}) {
    const { s, p } = this, t = this.t + at, g = s.env(t, v, a, d * 0.35, d, s.wet(this.out, wet)), path = [f, ...[to ?? f].flat()], o = s.osc(wave, f * p, t, t + d * 2, g);
    path.slice(1).forEach((q, i) => o.frequency.exponentialRampToValueAtTime(q * p, t + (d * (i + 1)) / (path.length - 1)));
    if (wobble) s.osc('sine', 13, t, t + d * 2, s.gain(f * wobble, o.frequency));
  }
  /** Filtered noise; the filter glides from f to `to`. */
  hiss(f, to, { at = 0, d = 0.12, a = 0.003, v = 0.5, type = 'bandpass', q = 0.9, wet = 0.1, pink = false } = {}) {
    const { s, p } = this, t = this.t + at, b = s.filter(type, f * p, q, s.env(t, v * 2.4, a, d * 0.3, d, s.wet(this.out, wet)));
    b.frequency.setValueAtTime(f * p, t);
    b.frequency.exponentialRampToValueAtTime((to ?? f) * p, t + d);
    s.noise(pink ? s.pink : s.white, t, t + d * 1.9, b, t * 3 + at);
  }
  /** A note of one of the instruments. */
  play(i, m, { at = 0, d = 0.2, v = 0.8 } = {}) { VOICES[i](this.s, this.t + at, d, m + 12 * Math.log2(this.p), v, this.out); }
  /** Something heavy; its upper part is for the small speaker of a phone. */
  thump(f, { at = 0, d = 0.14, v = 0.8 } = {}) { this.tone(f * 2.2, f, { at, d, a: 0.002, v, wet: 0.05 }); this.tone(f * 5, f * 2.6, { at, d: d * 0.5, a: 0.001, v: v * 0.45, wave: 'triangle', wet: 0.05 }); }
}

const C5 = 72, up = (k, notes, i, gap, v, d) => notes.forEach((n, j) => k.play(i, C5 + n, { at: j * gap, v, d }));

export const SFX = {
  // ---- feet
  'step-grass': [0.75, (k) => { k.hiss(2600, 1500, { d: 0.07, v: 0.35, a: 0.012 }); k.hiss(4800, 3600, { at: 0.03, d: 0.05, v: 0.16 }); }],
  'step-stone': [0.32, (k) => { k.hiss(1900, 1200, { d: 0.035, v: 0.6, q: 1.6 }); k.thump(120, { d: 0.05, v: 0.3 }); }],
  'step-wood': [0.16, (k) => { k.tone(330, 230, { d: 0.05, v: 0.5, wave: 'triangle' }); k.hiss(1100, 800, { d: 0.03, v: 0.9 }); }],
  jump: [0.45, (k) => { k.tone(260, 520, { d: 0.12, v: 0.3, wave: 'triangle' }); k.hiss(900, 2200, { d: 0.12, v: 0.25 }); }],
  land: [0.25, (k) => { k.thump(95, { d: 0.09, v: 0.7 }); k.hiss(1400, 600, { d: 0.08, v: 0.8 }); }],
  bump: [0.36, (k) => { k.thump(130, { d: 0.1, v: 0.7 }); k.tone(420, 230, { d: 0.09, v: 0.3, wave: 'triangle' }); }],
  splash: [0.9, (k) => { k.hiss(700, 2600, { d: 0.32, v: 0.5, a: 0.02 }); for (const [at, f] of [[0.05, 500], [0.12, 760], [0.2, 620], [0.27, 980]]) k.tone(f, f * 1.7, { at, d: 0.06, v: 0.22 }); }],
  door: [0.3, (k) => { k.tone(310, [350, 300, 390], { d: 0.34, a: 0.05, v: 0.12, wave: 'sawtooth' }); k.thump(95, { at: 0.36, d: 0.12, v: 0.7 }); k.hiss(700, 400, { at: 0.36, d: 0.06, v: 0.4 }); }],
  // ---- on wheels
  'ride-on': [0.62, (k) => { k.hiss(2200, 4200, { d: 0.16, a: 0.03, v: 0.42, q: 1.2 }); for (const [at, f] of [[0.1, 900], [0.17, 1200], [0.24, 1600]]) k.hiss(f * 2, f, { at, d: 0.03, v: 0.5 }); k.tone(240, 520, { at: 0.24, d: 0.12, v: 0.4, wave: 'triangle' }); k.thump(110, { at: 0.3, d: 0.09, v: 0.5 }); k.play('bell', C5 + 7, { at: 0.34, v: 0.35 }); }],
  'ride-off': [0.55, (k) => { k.tone(480, 230, { d: 0.12, v: 0.35, wave: 'triangle' }); for (const [at, f] of [[0.06, 1700], [0.12, 1300], [0.18, 1000]]) k.hiss(f * 2, f, { at, d: 0.03, v: 0.5 }); k.hiss(4000, 1900, { at: 0.2, d: 0.16, a: 0.03, v: 0.36, q: 1.2 }); }],
  'bike-bell': [0.85, (k) => { for (const at of [0, 0.075, 0.15, 0.36, 0.43]) for (const [f, v] of [[2093, 0.2], [3136, 0.1], [5230, 0.04]]) k.tone(f, f * 0.998, { at, d: at === 0.15 || at === 0.43 ? 0.36 : 0.06, a: 0.001, v, wet: 0.35 }); }],
  'bike-tick': [0.3, (k) => { k.hiss(4600, 3600, { d: 0.016, a: 0.001, v: 1.1, q: 1.6, wet: 0 }); k.tone(2900, 2500, { d: 0.012, a: 0.001, v: 0.09, wave: 'triangle', wet: 0 }); }],
  'bike-chain': [0.3, (k) => { k.hiss(2300, 1700, { d: 0.06, a: 0.012, v: 0.85, q: 1.4 }); k.tone(520, 470, { d: 0.035, v: 0.16, wave: 'triangle', wet: 0 }); }],
  'moto-horn': [0.55, (k) => { for (const [at, d] of [[0, 0.11], [0.17, 0.3]]) { k.tone(392, 388, { at, d, a: 0.012, v: 0.3, wave: 'sawtooth', wet: 0.2, wobble: 0.012 }); k.tone(494, 490, { at, d, a: 0.012, v: 0.22, wave: 'square', wet: 0.2 }); } }],
  brake: [0.42, (k) => { k.tone(1250, [1420, 1180, 1300], { d: 0.26, a: 0.05, v: 0.14, wave: 'triangle', wobble: 0.02 }); k.hiss(2600, 1300, { d: 0.3, a: 0.02, v: 0.5, q: 0.8 }); }],
  // ---- buttons, paper, phone
  'ui-move': [1.1, (k) => k.play('wood', 0, { v: 0.5 })],
  'ui-ok': [0.55, (k) => { k.play('pluck', C5 + 4, { v: 0.6 }); k.play('pluck', C5 + 9, { at: 0.06, v: 0.7 }); }],
  'ui-back': [0.55, (k) => { k.play('pluck', C5 + 4, { v: 0.5 }); k.play('pluck', C5 - 3, { at: 0.06, v: 0.5 }); }],
  type: [0.25, (k) => k.tone(620, 560, { d: 0.022, v: 0.4, wave: 'triangle', wet: 0 })],
  phone: [0.7, (k) => { for (const at of [0, 0.42]) [0, 7, 4, 9].forEach((n, i) => k.play('bell', C5 + 7 + n, { at: at + i * 0.075, v: 0.7 })); }],
  // ---- wild ones
  alert: [0.85, (k) => { k.tone(520, 1240, { d: 0.1, v: 0.45, wave: 'triangle' }); k.tone(1320, 1240, { at: 0.12, d: 0.14, v: 0.4, wave: 'triangle', wobble: 0.03 }); }],
  paw: [0.85, (k) => { for (const at of [0, 0.15]) { k.hiss(1500, 600, { at, d: 0.09, v: 0.5, q: 0.7 }); k.thump(90, { at: at + 0.02, d: 0.06, v: 0.4 }); } }],
  // ---- blows: a body and the voice of the element
  hit: [0.5, (k) => { k.thump(115, { d: 0.12, v: 0.7 }); k.hiss(1700, 800, { d: 0.08, v: 1.1, q: 0.6 }); }],
  'hit-mu': [0.55, (k) => { k.hiss(1200, 5200, { d: 0.18, a: 0.03, v: 0.45 }); k.hiss(3600, 1700, { at: 0.12, d: 0.13, v: 0.55 }); k.play('wood', 0, { at: 0.13, v: 0.8 }); k.thump(120, { at: 0.13, d: 0.1, v: 0.6 }); }],
  'hit-huo': [0.48, (k) => { k.hiss(420, 1900, { d: 0.3, a: 0.05, v: 1.5, pink: true, q: 0.5 }); k.thump(88, { at: 0.12, d: 0.16, v: 0.75 }); for (const at of [0.14, 0.2, 0.27, 0.31]) k.hiss(4200, 3000, { at, d: 0.018, v: 0.5 }); }],
  'hit-tu': [0.4, (k) => { k.thump(66, { d: 0.22, v: 0.85 }); k.hiss(1300, 420, { d: 0.22, v: 1.7, pink: true, q: 0.5 }); for (const at of [0.09, 0.15, 0.22]) k.hiss(1000, 700, { at, d: 0.03, v: 0.4 }); }],
  'hit-jin': [0.47, (k) => { for (const [f, v] of [[1480, 0.4], [2213, 0.26], [3390, 0.18], [4570, 0.09]]) k.tone(f, f * 0.995, { d: 0.32, a: 0.001, v, wet: 0.5 }); k.hiss(5200, 3800, { d: 0.03, v: 0.5 }); k.thump(140, { d: 0.07, v: 0.5 }); }],
  'hit-shui': [0.7, (k) => { k.hiss(600, 2300, { d: 0.22, a: 0.02, v: 0.6 }); k.thump(110, { at: 0.03, d: 0.1, v: 0.6 }); for (const [at, f] of [[0.05, 420], [0.11, 640], [0.17, 880]]) k.tone(f, f * 2, { at, d: 0.07, v: 0.34 }); }],
  guard: [0.8, (k) => { k.tone(300, 420, { d: 0.12, v: 0.4, wave: 'triangle' }); k.play('bell', C5 + 4, { v: 0.6 }); k.play('bell', C5 + 11, { at: 0.04, v: 0.5 }); k.hiss(2400, 5200, { d: 0.2, a: 0.04, v: 0.14 }); }],
  heal: [0.95, (k) => up(k, [0, 4, 7, 12], 'bell', 0.075, 0.6)],
  faint: [0.7, (k) => { k.tone(620, [500, 520, 260], { d: 0.42, v: 0.4, wave: 'triangle', wobble: 0.02 }); k.thump(80, { at: 0.42, d: 0.1, v: 0.45 }); }],
  // ---- the pact
  draw: [1.1, (k) => { k.hiss(1500, 3200, { d: 0.26, a: 0.06, v: 0.45, q: 1.2 }); k.hiss(3000, 1700, { at: 0.24, d: 0.16, a: 0.03, v: 0.3, q: 1.2 }); }],
  stamp: [0.5, (k) => { k.thump(78, { d: 0.15, v: 0.8 }); k.hiss(1500, 700, { d: 0.06, v: 1.8, q: 0.6 }); k.tone(196, 185, { d: 0.12, v: 0.3, wave: 'triangle' }); }],
  bite: [0.95, (k) => { k.hiss(2600, 1300, { d: 0.05, v: 0.7 }); k.tone(700, 380, { d: 0.05, v: 0.35, wave: 'triangle' }); k.hiss(3300, 1500, { at: 0.09, d: 0.09, v: 0.5 }); k.tone(420, 760, { at: 0.2, d: 0.07, v: 0.3 }); }],
  caught: [0.9, (k) => { up(k, [0, 2, 4, 7, 9, 12], 'pluck', 0.085, 0.9); [12, 16, 19].forEach((n) => k.play('bell', C5 + n, { at: 0.55, v: 0.55 })); k.play('gong', 0, { at: 0.55, v: 0.6 }); }],
  fail: [1.4, (k) => { k.hiss(3400, 1400, { d: 0.1, v: 0.4 }); k.play('reed', C5 - 8, { at: 0.08, d: 0.16, v: 0.7 }); k.play('reed', C5 - 10, { at: 0.28, d: 0.3, v: 0.7 }); }],
  // ---- growing
  levelup: [0.95, (k) => { up(k, [0, 4, 7], 'pluck', 0.08, 0.9); k.play('flute', C5 + 12, { at: 0.24, d: 0.36, v: 0.9 }); k.play('bell', C5 + 16, { at: 0.26, v: 0.5 }); }],
  evolve: [0.38, (k) => {
    k.hiss(300, 4200, { d: 0.95, a: 0.7, v: 0.4, pink: true, wet: 0.4 }); up(k, [-12, -5, 0, 2, 4, 7, 9, 12, 14, 16], 'pluck', 0.09, 0.8);
    k.thump(58, { at: 0.95, d: 0.3, v: 0.9 }); [0, 7, 12, 16].forEach((n) => { k.play('flute', C5 + n - 12, { at: 0.95, d: 0.9, v: 0.6 }); k.play('bell', C5 + n, { at: 0.97, v: 0.6 }); }); k.play('gong', 0, { at: 0.95, v: 0.9 });
  }],
  seal: [0.42, (k) => { k.thump(62, { d: 0.3, v: 0.75 }); k.hiss(1400, 500, { d: 0.1, v: 1.6, q: 0.6 }); k.play('gong', 0, { at: 0.04, v: 1 }); [0, 4, 7, 9, 12].forEach((n, i) => { k.play('pluck', C5 - 12 + n, { at: 0.3 + i * 0.05, v: 0.9 }); k.play('bell', C5 + n, { at: 0.36 + i * 0.05, v: 0.5 }); }); }],
};

/** Plays an effect; returns false when there is none of that name. gain 0..1+, pitch a factor. */
export function playSfx(synth, name, t, out, { gain = 1, pitch = 1 } = {}) {
  const def = SFX[name];
  if (!def) return false;
  def[1](new Kit(synth, t, synth.bus(def[0] * gain, out), pitch));
  return true;
}
