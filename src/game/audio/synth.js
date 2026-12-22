// The instruments: turn a note { d, m, v, i } into WebAudio nodes. Works on any BaseAudioContext, so that
// tools/game-sound.mjs can render everything offline. Nothing here keeps a timer: whoever plays gives the time.
import { rng } from '../../modeler/math.js';
import { noiseLoop } from '../../world/Soundscape.js';

export const hertz = (m) => 440 * 2 ** ((m - 69) / 12);

/** A plucked string (Karplus-Strong): a burst of noise goes round a delay that dulls and fades it. Samples in -1..1. */
export function pluckString(rate, midi, seconds, seed = 1) {
  const n = Math.floor(rate * seconds), out = new Float32Array(n), f = hertz(midi), dull = 0.36;
  const delay = rate / f - dull, k = Math.floor(delay), frac = delay - k, r = rng(`string:${midi}:${seed}`), pick = Math.max(2, Math.round(k * 0.19));
  let low = 0, sum = 0;
  for (let i = 0; i <= k; i++) { low += (r() * 2 - 1 - low) * 0.42; out[i] = low; } // a soft finger, no nail
  for (let i = k; i >= pick; i--) out[i] -= out[i - pick] * 0.85; // where it is plucked
  for (let i = 0; i <= k; i++) sum += out[i];
  for (let i = 0; i <= k; i++) out[i] -= sum / (k + 1);
  const keep = 0.5 ** (1 / (f * (0.5 - (midi - 60) * 0.007))); // half as loud every half second, sooner when high
  let before = 0, peak = 0;
  for (let i = k + 1; i < n; i++) {
    const v = out[i - k] * (1 - frac) + out[i - k - 1] * frac; // the fraction tunes it
    out[i] = (v * (1 - dull) + before * dull) * keep;
    before = v;
  }
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
  const fade = Math.floor(rate * 0.06), attack = Math.floor(rate * 0.0015);
  for (let i = 0; i < n; i++) out[i] *= (0.9 / peak) * Math.min(1, i / attack, (n - i) / fade);
  return out;
}

const STRING = 1.7; // s

export class Synth {
  /** out: where everything goes; room: loudness of the echo (0 = none). */
  constructor(ctx, out, { room = 0.22 } = {}) {
    this.ctx = ctx;
    this.out = out;
    this.strings = new Map();
    const rate = ctx.sampleRate;
    const buffer = (data) => { const b = ctx.createBuffer(1, data.length, rate); b.getChannelData(0).set(data); return b; };
    this.buffer = buffer;
    this.white = buffer(noiseLoop(1.7, rate, 'white', 5));
    this.pink = buffer(noiseLoop(2.3, rate, 'pink', 6));
    const wave = (...h) => ctx.createPeriodicWave(new Float32Array(h.length + 1), new Float32Array([0, ...h]));
    this.waves = { flute: wave(1, 0.34, 0.13, 0.05, 0.02), reed: wave(1, 0.55, 0.62, 0.3, 0.3, 0.14, 0.12, 0.05), pad: wave(1, 0.3, 0.16, 0.08, 0.04), bass: wave(1, 0.42, 0.14, 0.05) };
    this.send = null;
    if (room && ctx.createConvolver) { // a small wooden hall
      const n = Math.floor(rate * 1.3), b = ctx.createBuffer(2, n, rate), r = rng('room');
      for (let c = 0; c < 2; c++) {
        const d = b.getChannelData(c);
        let low = 0;
        for (let i = 0; i < n; i++) { const t = i / n; low += (r() * 2 - 1 - low) * (0.5 - 0.38 * t); d[i] = i < rate * 0.012 ? 0 : low * Math.exp(-5.2 * t) * (1 - t); }
      }
      const hall = ctx.createConvolver(), cut = ctx.createBiquadFilter();
      hall.buffer = b;
      this.send = ctx.createGain();
      this.send.gain.value = room;
      cut.type = 'highpass'; cut.frequency.value = 220;
      this.send.connect(cut); cut.connect(hall); hall.connect(out);
    }
  }

  gain(value, to) { const g = this.ctx.createGain(); g.gain.value = value; if (to) g.connect(to); return g; }
  filter(type, f, q, to) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; }

  /** A fader for the sound and its way into the hall alike: whatever plays into it takes its echo along. */
  bus(value, to) {
    const g = this.gain(value, to);
    if (this.send) g.hall = this.gain(value, to.hall ?? this.send);
    return g;
  }

  /** Envelope: 0 -> v in `a` seconds, held until t + d, then gone within `r` seconds. */
  env(t, v, a, d, r, to) {
    const g = this.gain(0, to), p = g.gain;
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(v, t + a);
    p.setTargetAtTime(0, t + Math.max(a, d), r / 4);
    return g;
  }
  osc(wave, f, t, end, to) {
    const o = this.ctx.createOscillator();
    if (typeof wave === 'string') o.type = wave; else o.setPeriodicWave(wave);
    o.frequency.setValueAtTime(f, t);
    o.connect(to);
    o.start(t);
    o.stop(end);
    return o;
  }
  noise(buffer, t, end, to, at = 0) {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer; s.loop = true;
    s.connect(to);
    s.start(t, at % 1.5);
    s.stop(end);
    return s;
  }
  string(midi) {
    const m = Math.round(midi / 2) * 2; // one string for two notes
    if (!this.strings.has(m)) this.strings.set(m, this.buffer(pluckString(this.ctx.sampleRate, m, STRING)));
    return [this.strings.get(m), 2 ** ((midi - m) / 12)];
  }

  /** Plays a note at time t into `to` (dry) and the echo. */
  note({ d, m, v, i }, t, to = this.out) { VOICES[i](this, t, d, m, v, to); }
  /** Into `to`, and a share of it into the hall. */
  wet(to, share, pan = 0) {
    const { ctx } = this, g = this.gain(1);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(to); } else g.connect(to);
    if (this.send && share) g.connect(this.gain(share, to.hall ?? this.send));
    return g;
  }
}

// ------------------------------------------------------------------ voices: (synth, time, length, midi, loudness, output)

const drum = (from, to, fall, ring, level, noise) => (s, t, d, m, v, out) => {
  const g = s.env(t, v * level, 0.002, 0.004, ring, s.wet(out, 0.12)), o = s.osc('sine', from, t, t + ring * 1.6, g);
  o.frequency.exponentialRampToValueAtTime(to, t + fall);
  if (noise) s.noise(s.pink, t, t + 0.12, s.filter('lowpass', 900, 0.4, s.env(t, v * noise, 0.001, 0.002, 0.07, out)), t);
};
const tick = (type, f, q, ring, level, pan = 0, wet = 0) => (s, t, d, m, v, out) => {
  s.noise(s.white, t, t + ring * 1.7, s.filter(type, f, q, s.env(t, v * level, 0.001, 0.003, ring, s.wet(out, wet, pan))), t * 7);
};

export const VOICES = {
  pluck(s, t, d, m, v, out) {
    const [b, k] = s.string(m), src = s.ctx.createBufferSource(), g = s.gain(v * 0.85, s.wet(out, 0.7, ((m * 7) % 9) / 9 * 0.5 - 0.25));
    src.buffer = b;
    src.playbackRate.value = k;
    src.connect(s.filter('lowpass', 1800 + 6500 * v, 0.4, g));
    src.start(t);
  },
  // Breath, a slow start, and a vibrato that only comes when the note is held.
  flute(s, t, d, m, v, out) {
    const f = hertz(m), end = t + d + 0.25, g = s.env(t, v * 0.17, 0.045, d * 0.94, 0.16, s.wet(out, 1)), o = s.osc(s.waves.flute, f, t, end, g);
    if (d > 0.3) {
      const depth = s.gain(0);
      depth.gain.setValueAtTime(0, t + 0.16);
      depth.gain.linearRampToValueAtTime(13, t + 0.5);
      depth.connect(o.detune);
      s.osc('sine', 5.1, t, end, depth);
    }
    o.detune.setValueAtTime(-55, t);
    o.detune.linearRampToValueAtTime(0, t + 0.05);
    s.noise(s.white, t, end, s.filter('bandpass', Math.min(7000, f * 2), 1.6, s.gain(0.1, g)), t);
  },
  // Something between a mouth organ and a small oboe, with a wink.
  reed(s, t, d, m, v, out) {
    const f = hertz(m), end = t + d + 0.2, g = s.env(t, v * 0.17, 0.018, d * 0.86, 0.1, s.wet(out, 0.6)), cut = s.filter('lowpass', 900, 0.8, g);
    cut.frequency.setValueAtTime(700, t);
    cut.frequency.linearRampToValueAtTime(1500 + 1300 * v, t + 0.05);
    const o = s.osc(s.waves.reed, f, t, end, cut), p = s.osc(s.waves.reed, f, t, end, cut);
    p.detune.value = 7;
    o.detune.setValueAtTime(-70, t);
    o.detune.linearRampToValueAtTime(0, t + 0.045);
  },
  bell(s, t, d, m, v, out) {
    const f = hertz(m), g = s.env(t, v * 0.3, 0.002, 0.01, 1.5, s.wet(out, 0.9, 0.2)), o = s.osc('sine', f, t, t + 2, g), depth = s.env(t, f * 1.6 * v, 0.001, 0.002, 0.35, o.frequency);
    s.osc('sine', f * 3.5, t, t + 0.8, depth);
  },
  bass(s, t, d, m, v, out) {
    const f = hertz(m), g = s.env(t, v * 0.27, 0.008, d * 0.5, 0.35, out), o = s.osc(s.waves.bass, f, t, t + d + 0.5, s.filter('lowpass', 620, 0.5, g));
    o.detune.setValueAtTime(60, t);
    o.detune.linearRampToValueAtTime(0, t + 0.03);
  },
  pad(s, t, d, m, v, out) {
    const f = hertz(m), g = s.env(t, v * 0.085, Math.min(0.7, d * 0.4), d * 0.85, 0.7, s.wet(out, 1)), cut = s.filter('lowpass', 1100, 0.3, g);
    s.osc(s.waves.pad, f, t, t + d + 0.9, cut).detune.value = -5;
    s.osc(s.waves.pad, f, t, t + d + 0.9, cut).detune.value = 6;
  },
  // The little speaker of the radio: a thin organ through a paper cone.
  radio(s, t, d, m, v, out) {
    const g = s.env(t, v * 0.5, 0.02, d * 0.9, 0.12, out), cone = s.filter('highpass', 520, 0.7, s.filter('lowpass', 2500, 1.4, g));
    s.osc(s.waves.reed, hertz(m), t, t + d + 0.2, cone);
    s.osc('triangle', hertz(m + 12), t, t + d + 0.2, s.gain(0.3, cone)).detune.value = 4;
  },
  kick: drum(118, 46, 0.09, 0.2, 0.5, 0.16),
  taiko: drum(168, 78, 0.12, 0.34, 0.45, 0.5),
  shaker: tick('highpass', 5200, 0.5, 0.05, 0.6, 0.3),
  clap: tick('bandpass', 1500, 1.1, 0.11, 2.4, -0.1, 0.4),
  rim: tick('bandpass', 2600, 3, 0.035, 4.5, 0.2, 0.2),
  // A wooden fish: two short, hollow tones.
  wood(s, t, d, m, v, out) {
    const f = v > 0.6 ? 760 : 1010, g = s.env(t, v * 0.26, 0.001, 0.004, 0.09, s.wet(out, 0.35, -0.25)), o = s.osc('sine', f * 1.12, t, t + 0.16, g);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.02);
    s.osc('sine', f * 2.41, t, t + 0.1, s.gain(0.3, g));
  },
  // The small gong of the opera, whose note slides up as if it had just thought of something.
  gong(s, t, d, m, v, out) {
    const g = s.env(t, v * 0.17, 0.003, 0.03, 1, s.wet(out, 0.7, 0.15));
    for (const [k, a] of [[1, 1], [1.48, 0.7], [2.12, 0.55], [2.9, 0.3]]) {
      const o = s.osc('sine', 610 * k, t, t + 1.4, s.gain(a, g));
      o.frequency.linearRampToValueAtTime(690 * k, t + 0.22);
    }
  },
};
