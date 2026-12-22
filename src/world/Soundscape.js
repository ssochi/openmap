// Ambient sound of a map, synthesised with WebAudio: no files, no fetch, no worklets.
//
//   map.sound({ volume: 0.7, birds: 1, wind: 1, leaves: 1, water: 1, insects: 1, rain: 1, fire: 1, steps: 1 });
//   world.start()                                         // from a user gesture: creates or resumes the AudioContext
//   const s = world.layers.find((l) => l.name === 'sound');
//   s.setVolume(0.4);  s.footstep('grass', 4.2);          // surfaces: STEP_SOUNDS
//
// Three parts:
//   soundSites / soundMix   pure: where sound comes from on the map, and how loud everything is for a listener
//   CALLS                   pure: call patterns of birds and owl as notes
//   SoundEngine             the synth: beds (filtered noise whose gains and filters follow the mix about ten times a
//                           second) and events (calls, chirps, bubbles, crackles, steps) scheduled a moment ahead.
//                           Works on any BaseAudioContext: tools/sound-check.mjs renders it offline
// The layer object steers the engine, keeps silent when the page is hidden and never throws without audio.
import { clamp, rng, smoothstep } from '../modeler/math.js';
import { sceneUniforms } from '../render/scene.js';
import { airState, findFalls, sceneAir, waterSpots } from './Atmosphere.js';

export const SOUND_DEFAULTS = { volume: 0.7, wind: 1, leaves: 1, water: 1, birds: 1, insects: 1, rain: 1, fire: 1, steps: 1, seed: 1 };

/** Seconds between two steps of the engine, and how far ahead events are scheduled. */
const STEP = 0.1;
const AHEAD = 0.35;

// --------------------------------------------------------------------------------- the map's sound sources

/**
 * Sound sources of a map as flat arrays:
 *   trees  [x, z, leafy 0..1, height]      rivers [x, y, z, loudness]     shores [x, y, z, 1 = sea]
 *   falls  [x, y, z, drop]                 fires  [x, y, z, 1]            top: highest ground
 */
export function soundSites(map, { falls: extra = null, seed = 1 } = {}) {
  const trees = [], rivers = [], shores = [], falls = [], fires = [];
  for (const i of map.scatterer.instances) {
    if (i.name.startsWith('tree.')) trees.push(i.x, i.z, i.name === 'tree.dead' ? 0.1 : /pine|fir|spruce/.test(i.name) ? 0.55 : 1, i.y + 5 * i.scale);
    else if (i.name === 'camp.fire' && i.params?.lit !== 0) fires.push(i.x, i.y + 0.3, i.z, 1);
  }
  for (const w of map.waters) {
    if (!w.samples) continue;
    for (let k = 5; k < w.samples.length; k += 5) {
      const a = w.samples[k - 5], b = w.samples[k];
      const slope = (a.y - b.y) / Math.max(0.1, Math.hypot(b.x - a.x, b.z - a.z));
      rivers.push(b.x, b.y, b.z, clamp(0.3 + slope * 5 + (w.speed - 1) * 0.2, 0.2, 1));
    }
  }
  const all = [...map.waters.filter((w) => w.samples).flatMap((w) => findFalls(w.samples)), ...(extra || [])];
  for (const f of all) falls.push(f.x, f.y, f.z, f.drop);
  const sea = map.waters.find((w) => w.kind === 'sea');
  for (const p of waterSpots(map, { count: 700, reach: 5, depth: 0.05, seed: seed + 31 })) shores.push(p.x, p.y, p.z, sea && Math.abs(p.y - sea.level) < 0.05 ? 1 : 0);
  return {
    trees: new Float32Array(trees), rivers: new Float32Array(rivers), shores: new Float32Array(shores),
    falls: new Float32Array(falls), fires: new Float32Array(fires), top: map.terrain.minMax().max,
  };
}

/** The gust over the grass (Grass.js, Atmosphere.js), 0..1. */
export function gustAt(time, x, z, dirX, dirZ) {
  const g = Math.sin(time * 1.5 - (x * dirX + z * dirZ) * 0.19 + Math.sin((z * dirX - x * dirZ) * 0.07 + time * 0.3) * 1.7) * 0.5 + 0.5;
  return g * g;
}

const _near = { level: 0, pan: 0, d: Infinity };
/** Loudest source of rows [x, y, z, w]: level = gain(distance, w), and its side (-1 left .. 1 right). */
function loudest(rows, L, gain) {
  let best = 0, bd = Infinity, sx = 0, sz = 0, sum = 0;
  for (let i = 0; i < rows.length; i += 4) {
    const dx = rows[i] - L.x, dy = rows[i + 1] - L.y, dz = rows[i + 2] - L.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > 90000) continue;
    const d = Math.sqrt(d2), g = gain(d, rows[i + 3]);
    if (g > best) { best = g; bd = d; }
    sum += g; sx += (dx / (d + 1)) * g; sz += (dz / (d + 1)) * g;
  }
  _near.level = best;
  _near.d = bd;
  // Direction of the whole stretch rather than of one point; centred when it is all around.
  _near.pan = sum > 0 ? clamp((sx / sum) * L.rx + (sz / sum) * L.rz, -1, 1) * 0.8 : 0;
  return _near;
}
const riverGain = (d, w) => (w * 1.1) / (1 + (d / 7) ** 2);
const shoreGain = (d, sea) => (sea ? 1.25 / (1 + (d / 16) ** 2) : 0.8 / (1 + (d / 6) ** 2));
const fallGain = (d, drop) => Math.min(1.3, 0.35 + drop * 0.07) / (1 + (d / (9 + drop * 0.9)) ** 2);
const fireGain = (d) => (d > 30 ? 0 : 1 / (1 + (d / 3.2) ** 2));

/**
 * Loudness 0..~1.3 of every voice for a listener (pure, no allocation with `out`).
 *   L     { x, y, z, rx, rz (unit vector to the right), altitude (m above the ground) }
 *   air   airState()        wind  { strength, gust 0..1 }
 */
export function soundMix(sites, L, air, wind, out = {}) {
  // Trees: how much foliage is around, on which side, and is this the inside of a wood.
  const t = sites.trees;
  let leaf = 0, side = 0, count = 0;
  for (let i = 0; i < t.length; i += 4) {
    const dx = t[i] - L.x, dz = t[i + 1] - L.z, d2 = dx * dx + dz * dz;
    if (d2 > 1156) continue; // 34 m
    const d = Math.sqrt(d2), k = (1 - d / 34) ** 2 * t[i + 2];
    leaf += k; count++;
    side += ((dx * L.rx + dz * L.rz) / (d + 2)) * k;
  }
  const below = 1 - smoothstep(6, 26, L.altitude); // high above the crowns and meadows their sounds stay behind
  const foliage = (1 - Math.exp(-leaf * 0.9)) * below;
  const s = clamp(wind.strength, 0, 3), gust = clamp(wind.gust);
  const high = Math.max(smoothstep(4, 60, L.altitude), smoothstep(0.45, 0.95, L.y / Math.max(40, sites.top)) * 0.7);
  out.wind = (0.16 + 0.2 * s + 0.34 * s * gust) * (1 + 0.9 * high) * (1 - 0.3 * foliage);
  out.whistle = high * s * (0.25 + 0.75 * gust) * 0.5 + Math.max(0, s - 1.4) * gust * 0.5;
  out.gust = gust;
  out.leaves = foliage * (0.12 + 0.3 * s + 0.58 * s * gust);
  out.leavesPan = leaf > 0 ? clamp(side / leaf, -1, 1) * 0.6 : 0;
  let n = loudest(sites.rivers, L, riverGain);
  out.river = Math.min(1.1, n.level); out.riverPan = n.pan;
  n = loudest(sites.shores, L, shoreGain);
  out.lap = Math.min(1.1, n.level) * (0.55 + 0.45 * Math.min(1.6, s)); out.lapPan = n.pan;
  n = loudest(sites.falls, L, fallGain);
  out.falls = n.level; out.fallsPan = n.pan;
  n = loudest(sites.fires, L, fireGain);
  out.fire = n.level * (1 - air.rain * 0.8); out.firePan = n.pan;
  out.rain = air.rain;
  // Life goes quiet in rain, in a gale and high in the air.
  const calm = (1 - air.rain) * (1 - smoothstep(1.7, 2.6, s)) * below;
  const home = 0.35 + 0.65 * Math.min(1, count / 6);
  out.birds = air.day * calm * home * (count ? 1 : 0.25) * (0.65 + 0.75 * air.dawn);
  out.crickets = Math.max(air.night, air.dusk ?? 0) * calm * (0.75 + 0.25 * (1 - foliage));
  out.owl = air.night * calm * (count > 2 ? 1 : 0);
  return out;
}

// ------------------------------------------------------------------------------------------- calls

/**
 * Call patterns: (r) -> notes [start s, length s, from Hz, to Hz, loudness 0..1, trill Hz (0 = none)].
 * Made up for this toolkit; `weight` is how often a kind is picked.
 */
export const CALLS = {
  // Three falling whistles, each a little lower.
  lilt: { weight: 1.2, notes: (r) => { const f = r.range(3300, 3900), n = r.int(2, 4); return Array.from({ length: n }, (_, i) => [i * 0.24, 0.15, f * 0.96 ** i * 1.12, f * 0.96 ** i * 0.9, 0.9 - i * 0.12, 0]); } },
  // A quick rattle that slows down.
  rattle: { weight: 0.9, notes: (r) => { const f = r.range(3700, 4500), n = r.int(9, 15), out = []; let t = 0; for (let i = 0; i < n; i++) { out.push([t, 0.038, f * r.range(0.97, 1.03), f * 0.88, 0.45 + 0.35 * Math.sin((i / n) * Math.PI), 0]); t += 0.055 + 0.0045 * i; } return out; } },
  // One long rising line and a hooked end.
  rise: { weight: 1, notes: (r) => { const f = r.range(2200, 2700); return [[0, 0.5, f, f * 1.32, 0.7, 0], [0.56, 0.09, f * 1.6, f * 1.45, 0.8, 0], [0.7, 0.16, f * 1.42, f * 1.1, 0.6, 0]]; } },
  // A wandering warble over a pentatonic-like set of steps.
  warble: { weight: 1.2, notes: (r) => { const f = r.range(2100, 2600), steps = [1, 1.122, 1.26, 1.498, 1.682, 1.888], out = []; let t = 0, k = 2; const n = r.int(7, 12); for (let i = 0; i < n; i++) { k = clamp(k + r.int(-2, 2), 0, 5); const d = r.range(0.07, 0.17); out.push([t, d, f * steps[k], f * steps[k] * r.range(0.93, 1.09), r.range(0.5, 0.9), r.chance(0.2) ? 26 : 0]); t += d + r.range(0.02, 0.07); } return out; } },
  // High thin double notes.
  tink: { weight: 0.8, notes: (r) => { const f = r.range(4700, 5400), out = [], n = r.int(2, 4); for (let i = 0; i < n; i++) out.push([i * 0.34, 0.06, f, f * 1.04, 0.45, 0], [i * 0.34 + 0.1, 0.075, f * 0.87, f * 0.84, 0.5, 0]); return out; } },
  // A soft low coo in four breaths.
  coo: { weight: 0.55, low: true, notes: (r) => { const f = r.range(430, 510); return [[0, 0.24, f * 0.96, f * 1.04, 0.6, 0], [0.4, 0.52, f * 1.1, f * 1.02, 1, 0], [1.1, 0.3, f, f * 0.98, 0.7, 0], [1.52, 0.34, f, f * 0.95, 0.6, 0]]; } },
  // A buzzy trill that swells.
  purr: { weight: 0.6, notes: (r) => { const f = r.range(3000, 3500); return [[0, 0.75, f, f * 1.06, 0.55, 34], [0.86, 0.12, f * 1.25, f * 0.95, 0.7, 0]]; } },
};
/** The owl: a breath, a pause, a long wavering hoot. */
export const OWL = (r) => { const f = r.range(330, 380); return r.chance(0.7) ? [[0, 0.34, f * 0.97, f, 0.75, 0], [0.95, 0.16, f, f, 0.5, 0], [1.2, 0.85, f * 1.03, f * 0.93, 1, 7]] : [[0, 0.5, f * 1.05, f * 0.95, 0.8, 0], [0.8, 0.5, f * 1.02, f * 0.93, 0.7, 0]]; };

/** Footsteps: noise band (Hz), its length, loudness, grains, and a low thud. */
export const STEP_SOUNDS = {
  grass: { lo: 700, hi: 3800, len: 0.13, gain: 0.5, grains: 2, thud: 0.2 },
  dirt: { lo: 300, hi: 1900, len: 0.09, gain: 0.55, grains: 1, thud: 0.5 },
  sand: { lo: 350, hi: 2600, len: 0.17, gain: 0.45, grains: 1, thud: 0.15 },
  stone: { lo: 900, hi: 3200, len: 0.045, gain: 0.6, grains: 2, thud: 0.4 },
  gravel: { lo: 1200, hi: 5200, len: 0.05, gain: 0.5, grains: 5, thud: 0.25 },
  snow: { lo: 500, hi: 2800, len: 0.1, gain: 0.5, grains: 4, thud: 0.2 },
  wood: { lo: 250, hi: 1200, len: 0.07, gain: 0.5, grains: 1, thud: 1 },
  water: { lo: 400, hi: 2600, len: 0.26, gain: 0.75, grains: 3, thud: 0.1, drops: 3 },
};

// ------------------------------------------------------------------------------------------- synth

// Loudness of every voice at mix level 1 (tuned with tools/sound-check.mjs).
const LEVEL = { wind: 0.23, whistle: 0.06, leaves: 0.13, river: 0.34, lap: 0.3, falls: 0.34, rumble: 0.28, rain: 0.2, fire: 0.18, bird: 0.07, coo: 0.05, owl: 0.06, cricket: 0.02, bubble: 0.045, crackle: 0.2, drop: 0.03, step: 0.17 };

/** Fast seeded white noise in -1..1. */
function whiteNoise(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => { a ^= a << 13; a ^= a >>> 17; a ^= a << 5; return (a >>> 0) / 2147483648 - 1; };
}

/** Seamless noise loop as samples: tint 'white' | 'pink' | 'brown', RMS 0.2; the end is cross-faded into the start. */
export function noiseLoop(seconds, rate, tint, seed = 1) {
  const n = Math.floor(seconds * rate), fade = Math.floor(0.3 * rate), next = whiteNoise(seed);
  const raw = new Float32Array(n + fade);
  let b0 = 0, b1 = 0, b2 = 0, last = 0;
  for (let i = -4000; i < raw.length; i++) {
    const w = next();
    let v = w;
    if (tint === 'pink') { // three one-pole filters: close to -3 dB per octave
      b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
      v = b0 + b1 + b2 + w * 0.1848;
    } else if (tint === 'brown') { last = last * 0.997 + w * 0.05; v = last; }
    if (i >= 0) raw[i] = v;
  }
  const out = raw.subarray(0, n);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    out[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k);
  }
  let sum = 0;
  for (let i = 0; i < n; i++) sum += out[i] * out[i];
  const gain = 0.2 / Math.sqrt(sum / n);
  for (let i = 0; i < n; i++) out[i] *= gain;
  return out;
}

export class SoundEngine {
  /** ctx: an AudioContext or OfflineAudioContext. options: SOUND_DEFAULTS without the volume. */
  constructor(ctx, options = {}) {
    this.ctx = ctx;
    this.o = { ...SOUND_DEFAULTS, ...options };
    this.r = rng(`sound:${this.o.seed}`);
    this.active = 0; // events playing
    this.volume = 0;
    this.next = { bird: 0, owl: 0, bubble: 0, crackle: 0, drop: 0, lap: 0 };
    this.perch = null; // the tree a bird keeps singing from
    const t = ctx.currentTime;
    this.master = ctx.createGain();
    this.master.gain.setValueAtTime(0, t);
    // Catches rare pile-ups; ordinary scenes stay below its threshold.
    if (ctx.createDynamicsCompressor) {
      const c = this.limiter = ctx.createDynamicsCompressor();
      c.threshold.value = -12; c.knee.value = 8; c.ratio.value = 12; c.attack.value = 0.004; c.release.value = 0.25;
      this.master.connect(c); c.connect(ctx.destination);
    } else this.master.connect(ctx.destination);

    const rate = ctx.sampleRate;
    const loop = (tint, seconds, seed) => {
      const data = noiseLoop(seconds, rate, tint, seed + this.o.seed * 97), b = ctx.createBuffer(1, data.length, rate);
      b.getChannelData(0).set(data);
      return b;
    };
    this.white = loop('white', 4.7, 11);
    this.pink = loop('pink', 7.3, 12);
    this.brown = loop('brown', 6.1, 13);

    // ---- beds: noise -> filters -> gain -> side
    this.beds = {
      wind: this._bed(this.pink, 1, [['lowpass', 520, 0.3], ['highpass', 90, 0.5]]),
      windHigh: this._bed(this.pink, 0.83, [['bandpass', 760, 0.9]]),
      whistle: this._bed(this.pink, 1.13, [['bandpass', 980, 7]]),
      leaves: this._bed(this.white, 0.91, [['highpass', 1700, 0.4], ['lowpass', 6200, 0.3]], true),
      riverLow: this._bed(this.pink, 1.07, [['bandpass', 420, 0.9]], true),
      riverMid: this._bed(this.pink, 1.31, [['bandpass', 980, 1.1]], true),
      riverHigh: this._bed(this.white, 0.87, [['bandpass', 2300, 0.8]], true),
      lap: this._bed(this.pink, 0.94, [['lowpass', 900, 0.3], ['highpass', 140, 0.3]], true),
      falls: this._bed(this.pink, 0.97, [['lowpass', 2600, 0.2], ['highpass', 120, 0.3]], true),
      rumble: this._bed(this.brown, 1, [['lowpass', 210, 0.4]], true),
      rain: this._bed(this.white, 1, [['highpass', 1100, 0.3], ['lowpass', 7000, 0.2]]),
      rainLow: this._bed(this.pink, 1.21, [['bandpass', 520, 0.5]]),
      fire: this._bed(this.brown, 1.3, [['bandpass', 240, 0.6]], true),
    };

    // ---- crickets: one chirp as a buffer, a few animals with their own pitch, side and rhythm
    const pulse = 0.017, gap = 0.012, pulses = 3, len = Math.ceil(rate * (pulses * (pulse + gap)));
    this.chirp = ctx.createBuffer(1, len, rate);
    const ch = this.chirp.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const time = i / rate, k = time % (pulse + gap);
      if (k < pulse) ch[i] = Math.sin(2 * Math.PI * 4150 * time) * Math.sin((Math.PI * k) / pulse) ** 2;
    }
    this.crickets = Array.from({ length: 5 }, (_, i) => {
      const gain = ctx.createGain(), pan = this._pan((i / 4 - 0.5) * 1.5);
      gain.gain.setValueAtTime(this.r.range(0.45, 1), t);
      gain.connect(pan); pan.connect(this.master);
      return { gain, rate: this.r.range(0.92, 1.1), every: this.r.range(0.42, 0.85), at: 0, left: 0 };
    });
    this.targets = {};
  }

  _pan(value = 0) {
    const { ctx } = this;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (p.pan) p.pan.setValueAtTime(value, ctx.currentTime);
    return p;
  }

  _bed(buffer, rate, filters, sided = false) {
    const { ctx } = this, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true; src.playbackRate.value = rate;
    let node = src;
    const made = filters.map(([type, freq, q]) => {
      const f = ctx.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.Q.value = q;
      node.connect(f); node = f;
      return f;
    });
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    node.connect(gain); node = gain;
    let pan = null;
    if (sided) { pan = this._pan(); gain.connect(pan); node = pan; }
    node.connect(this.master);
    src.start(t, this.r() * buffer.duration * 0.9);
    return { src, rate, filters: made, gain, pan };
  }

  /** Glide a parameter; skipped when it hardly changes. */
  _to(param, value, t, tc, key) {
    const old = this.targets[key];
    if (old !== undefined && Math.abs(old - value) < 1e-4 + Math.abs(old) * 0.004) return;
    this.targets[key] = value;
    param.setTargetAtTime(value, t, tc);
  }

  _level(name, value, t, tc = 0.25, pan) {
    const b = this.beds[name];
    this._to(b.gain.gain, value, t, tc, name);
    if (pan !== undefined && b.pan?.pan) this._to(b.pan.pan, pan, t, 0.3, `${name}.pan`);
  }

  /** Overall loudness 0..1, gliding. */
  setVolume(v, t = this.ctx.currentTime, tc = 0.4) {
    this.volume = v;
    this.master.gain.setTargetAtTime(v, t, tc);
  }

  /**
   * One step of the mix at time t (~10 per second): `m` from soundMix(), `L` the listener, `trees` the tree rows
   * birds sit in. Schedules the events of the next moment.
   */
  step(t, m, L, trees) {
    const { o, r, next } = this;
    const w = m.wind * o.wind, g = m.gust;
    // The loops speed up and slow down by a few percent, each in its own time: no pass repeats the one before.
    let k = 0;
    for (const name in this.beds) {
      const b = this.beds[name];
      b.src.playbackRate.setTargetAtTime(b.rate * (1 + 0.035 * Math.sin(t * (0.23 + 0.031 * k) + k * 1.9)), t, 0.6);
      k++;
    }
    this._level('wind', w * LEVEL.wind, t, 0.45);
    this._to(this.beds.wind.filters[0].frequency, 300 + 420 * Math.min(1.5, m.wind) + 160 * g, t, 0.5, 'wind.f');
    this._level('windHigh', w * LEVEL.wind * (0.18 + 0.5 * g), t, 0.4);
    this._to(this.beds.windHigh.filters[0].frequency, 520 + 460 * g + 120 * Math.min(2, m.wind), t, 0.6, 'windHigh.f');
    this._level('whistle', m.whistle * o.wind * LEVEL.whistle, t, 0.6);
    this._to(this.beds.whistle.filters[0].frequency, 760 + 420 * g + 90 * Math.sin(t * 0.37), t, 0.7, 'whistle.f');
    this._level('leaves', m.leaves * o.leaves * LEVEL.leaves * (0.85 + 0.3 * r()), t, 0.22, m.leavesPan);

    // Running water: three bands that wander on their own, plus bubbles.
    const river = m.river * o.water * LEVEL.river;
    this._level('riverLow', river * r.range(0.5, 0.85), t, 0.3, m.riverPan);
    this._level('riverMid', river * r.range(0.3, 0.62), t, 0.16, m.riverPan);
    this._level('riverHigh', river * r.range(0.1, 0.2) * Math.min(1, 0.4 + m.river), t, 0.2, m.riverPan);
    this._level('falls', m.falls * o.water * LEVEL.falls * r.range(0.9, 1.05), t, 0.35, m.fallsPan);
    this._level('rumble', m.falls * m.falls * o.water * LEVEL.rumble, t, 0.4, m.fallsPan * 0.5);
    this._level('rain', m.rain * o.rain * LEVEL.rain * r.range(0.92, 1.08), t, 0.7);
    this._level('rainLow', m.rain * o.rain * LEVEL.rain * 0.8, t, 0.7);
    this._level('fire', m.fire * o.fire * LEVEL.fire * r.range(0.55, 1.1), t, 0.12, m.firePan);

    // Small waves: one swell after the other, never evenly spaced.
    if (this.beds.lap.pan?.pan) this._to(this.beds.lap.pan.pan, m.lapPan, t, 0.3, 'lap.pan');
    if (t + STEP >= next.lap) {
      const p = this.beds.lap.gain.gain, v = m.lap * o.water * LEVEL.lap, up = r.range(0.35, 0.8);
      p.setTargetAtTime(v * r.range(0.45, 1), t, up * 0.4);
      p.setTargetAtTime(v * 0.12, t + up, r.range(0.5, 0.9));
      next.lap = t + up + r.range(1.1, 3.4);
    }

    const until = t + AHEAD;
    const due = (name, wait) => {
      if (next[name] < t) next[name] = t + r() * wait * 0.5; // first time, or after a break
      if (next[name] >= until) return 0;
      const at = next[name];
      next[name] = at + wait * r.range(0.35, 1.65);
      return at;
    };
    let at;
    if (river > 0.02) for (let i = 0; i < 4 && (at = due('bubble', 0.16)); i++) this._bubble(at, river / LEVEL.river, m.riverPan);
    if (m.fire * o.fire > 0.03) for (let i = 0; i < 4 && (at = due('crackle', 0.21)); i++) this._crackle(at, m.fire * o.fire, m.firePan);
    if (m.rain * o.rain > 0.1) for (let i = 0; i < 3 && (at = due('drop', 0.13)); i++) this._burst(at + 0.01, 0.018, 1800 + 3200 * r(), 5, LEVEL.drop * m.rain * o.rain * r.range(0.4, 1.4), r.range(-0.9, 0.9));

    const birds = m.birds * o.birds;
    if (birds > 0.05 && (at = due('bird', 3.4 / Math.min(1.6, birds)))) this._bird(at, L, trees);
    if (m.owl * o.insects > 0.3 && (at = due('owl', 26))) this._call(OWL(r), at, LEVEL.owl * r.range(0.4, 1), r.range(-0.8, 0.8), 1100, 0.18);

    const cr = m.crickets * o.insects;
    if (cr > 0.04) {
      for (const c of this.crickets) {
        if (c.at < t) { c.at = t + r() * c.every; c.left ||= r.int(6, 22); }
        while (c.at < until) {
          this._chirp(c, c.at, cr);
          c.at += c.every * r.range(0.93, 1.09);
          if (--c.left <= 0) { c.left = r.int(6, 24); c.at += r.range(1.5, 6); } // everyone rests now and then
        }
      }
    }
  }

  // ---- events: every one starts and ends at zero gain

  _done(src, nodes) {
    this.active++;
    src.onended = () => { this.active--; for (const n of nodes) n.disconnect(); };
  }

  /** A phrase on one oscillator (plus a quiet overtone): notes as in CALLS. */
  _call(notes, t, gain, pan, cutoff, overtone = 0) {
    if (this.active > 24) return;
    const { ctx } = this;
    const osc = ctx.createOscillator(), env = ctx.createGain(), low = ctx.createBiquadFilter(), side = this._pan(pan);
    low.type = 'lowpass'; low.frequency.value = cutoff; low.Q.value = 0.2;
    env.gain.setValueAtTime(0, ctx.currentTime);
    osc.connect(env);
    const voices = [[osc, 1]], nodes = [osc, env, low, side];
    if (overtone) {
      const o2 = ctx.createOscillator(), g2 = ctx.createGain();
      g2.gain.setValueAtTime(overtone, ctx.currentTime);
      o2.connect(g2); g2.connect(env);
      voices.push([o2, 2]); nodes.push(o2, g2);
    }
    env.connect(low); low.connect(side); side.connect(this.master);
    let end = t;
    for (const [start, len, f0, f1, amp, trill] of notes) {
      const a = t + start, attack = Math.min(0.03, len * 0.3), b = a + len;
      for (const [v, mult] of voices) {
        v.frequency.setValueAtTime(f0 * mult, a);
        if (trill) {
          const n = Math.max(2, Math.round(len * trill) * 2), depth = trill > 15 ? 0.045 : 0.012;
          for (let i = 1; i <= n; i++) v.frequency.linearRampToValueAtTime((f0 + ((f1 - f0) * i) / n) * (1 + (i % 2 ? depth : -depth)) * mult, a + (len * i) / n);
        } else v.frequency.exponentialRampToValueAtTime(f1 * mult, b);
      }
      env.gain.setValueAtTime(0, a);
      env.gain.linearRampToValueAtTime(amp * gain, a + attack);
      env.gain.linearRampToValueAtTime(amp * gain * 0.75, a + len * 0.6);
      env.gain.linearRampToValueAtTime(0, b);
      end = Math.max(end, b);
    }
    for (const [v] of voices) { v.start(t); v.stop(end + 0.05); }
    this._done(osc, nodes);
  }

  /** The bird on its perch sings again, or another one somewhere else answers. */
  _bird(t, L, trees) {
    const { r } = this;
    if (!this.perch || this.perch.left <= 0) {
      const names = Object.keys(CALLS), total = names.reduce((s, n) => s + CALLS[n].weight, 0);
      let pick = r() * total, name = names[0];
      for (const n of names) if ((pick -= CALLS[n].weight) <= 0) { name = n; break; }
      // A tree 8 to 70 m away; without one, somewhere in the open.
      let x = L.x + r.range(-50, 50), z = L.z + r.range(-50, 50);
      if (trees?.length) for (let i = 0; i < 24; i++) {
        const k = Math.floor(r() * (trees.length / 4)) * 4, d = Math.hypot(trees[k] - L.x, trees[k + 1] - L.z);
        if (d > 8 && d < 70) { x = trees[k]; z = trees[k + 1]; break; }
      }
      this.perch = { name, x, z, left: r.int(1, 4), tune: r.fork('tune') };
    }
    const b = this.perch, call = CALLS[b.name];
    b.left--;
    const dx = b.x - L.x, dz = b.z - L.z, d = Math.hypot(dx, dz) + 1;
    const near = 1 / (1 + (d / 26) ** 1.4);
    this._call(call.notes(b.tune), t + 0.02, (call.low ? LEVEL.coo : LEVEL.bird) * (0.25 + near), clamp((dx * L.rx + dz * L.rz) / d, -1, 1) * 0.85, call.low ? 1600 : 2600 + 5200 * near, call.low ? 0.12 : 0.04);
  }

  _chirp(c, t, level) {
    const { ctx } = this;
    if (this.active > 24) return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = this.chirp; src.playbackRate.value = c.rate;
    g.gain.setValueAtTime(LEVEL.cricket * level, ctx.currentTime);
    src.connect(g); g.connect(c.gain);
    src.start(t);
    this._done(src, [src, g]);
  }

  /** A drop closing under water: a short tone that slides up. */
  _bubble(t, level, pan) {
    const { r } = this;
    const f = 340 + 900 * r() ** 1.6;
    this._call([[0, r.range(0.025, 0.07), f, f * r.range(1.15, 1.6), r.range(0.3, 1), 0]], t, LEVEL.bubble * level, clamp(pan + r.range(-0.3, 0.3), -1, 1), 2400);
  }

  _crackle(t, level, pan) {
    const { r } = this;
    const big = r.chance(0.12);
    this._burst(t, big ? 0.05 : r.range(0.006, 0.02), big ? r.range(500, 1100) : r.range(1300, 3600), big ? 1.2 : 2.5, LEVEL.crackle * level * (big ? 0.9 : r.range(0.15, 0.7)), clamp(pan + r.range(-0.1, 0.1), -1, 1));
  }

  /** A short burst of filtered noise with a soft start and an exponential tail. */
  _burst(t, len, freq, q, gain, pan, type = 'bandpass', attack = 0.002) {
    if (this.active > 28) return;
    const { ctx } = this;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), side = this._pan(pan);
    src.buffer = this.white;
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setTargetAtTime(0, t + attack, len * 0.4);
    src.connect(f); f.connect(g); g.connect(side); side.connect(this.master);
    src.start(t, this.r() * (this.white.duration - 1));
    src.stop(t + attack + len * 3.5);
    this._done(src, [src, f, g, side]);
  }

  /** One step of a walker: surface from STEP_SOUNDS, speed in m/s. */
  footstep(surface = 'grass', speed = 3, t = this.ctx.currentTime + 0.01) {
    const s = STEP_SOUNDS[surface] || STEP_SOUNDS.dirt, { r, o } = this;
    const gain = LEVEL.step * o.steps * s.gain * (0.45 + 0.55 * clamp(speed / 6)) * r.range(0.8, 1.15);
    if (gain <= 0) return;
    const side = (this._foot = -(this._foot || 1)) * 0.12, mid = Math.sqrt(s.lo * s.hi) * r.range(0.88, 1.14);
    for (let i = 0; i < s.grains; i++) {
      this._burst(t + i * r.range(0.018, 0.045), s.len * r.range(0.6, 1.1), mid * r.range(0.8, 1.25), mid / (s.hi - s.lo), gain * (i ? 0.6 : 1) * 2.2, side, 'bandpass', s.len > 0.08 ? 0.012 : 0.003);
    }
    if (s.thud) this._call([[0, 0.075, 125 * r.range(0.9, 1.1), 62, 1, 0]], t, gain * s.thud * 0.8, side, 400);
    for (let i = 0; i < (s.drops || 0); i++) this._bubble(t + r.range(0.03, 0.2), 1.2, side);
  }
}

// --------------------------------------------------------------------------------------- the layer

const defaultContext = () => {
  const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
  return Ctor ? new Ctor({ latencyHint: 'playback' }) : null;
};

/** The sound layer of a finished map (see WorldMap.layer). options: SOUND_DEFAULTS, falls (as in atmosphere()). */
export function createSoundscape({ map, env = null, groundAt = null }, options = {}, { createContext = defaultContext, doc = globalThis.document, win = globalThis.window } = {}) {
  const o = { ...SOUND_DEFAULTS, ...options };
  let volume = clamp(o.volume), sites = null, ctx = null, engine = null, dead = false, wanted = false, hidden = !!doc?.hidden, since = 0;
  const L = { x: 0, y: 0, z: 0, rx: 1, rz: 0, altitude: 0 };
  const wind = { strength: 1, gust: 0 }, air = {}, mix = {};
  const GESTURES = ['pointerdown', 'keydown', 'touchend'];

  const loud = () => wanted && !hidden && volume > 0;
  /** Bring the context in line with what is wanted; every audio call may fail in a sandbox. */
  const sync = () => {
    if (!ctx || dead) return;
    try {
      if (loud()) {
        if (ctx.state !== 'running') ctx.resume?.()?.catch?.(() => {});
        engine?.setVolume(volume, ctx.currentTime, 0.5);
      } else {
        engine?.setVolume(0, ctx.currentTime, 0.05);
        if (ctx.state === 'running') ctx.suspend?.()?.catch?.(() => {});
      }
    } catch { dead = true; }
  };
  const onGesture = () => { if (ctx?.state === 'running' && engine) listen(false); else layer.start(); };
  let listening = false;
  const listen = (on) => {
    if (on === listening || !win?.addEventListener) return;
    listening = on;
    for (const e of GESTURES) win[on ? 'addEventListener' : 'removeEventListener'](e, onGesture, { passive: true, capture: true });
  };
  const onVisibility = () => { hidden = !!doc.hidden; sync(); };
  doc?.addEventListener?.('visibilitychange', onVisibility);

  const layer = {
    name: 'sound',
    mix,
    get context() { return ctx; },
    get engine() { return engine; },
    get volume() { return volume; },
    /** From a user gesture. Safe to call at any time and any number of times. */
    start() {
      wanted = true;
      if (dead) return;
      try {
        if (!ctx) ctx = createContext();
        if (!ctx) { dead = true; listen(false); return; }
        if (!engine) {
          sites ||= soundSites(map, { falls: o.falls, seed: o.seed });
          engine = new SoundEngine(ctx, o);
        }
      } catch { dead = true; listen(false); return; }
      sync();
      if (ctx.state !== 'running') listen(true); // blocked until the next gesture
    },
    update(camera, dt) {
      if (!engine || dead || !loud()) return;
      since += dt;
      if (since < STEP || ctx.state !== 'running') return;
      since = 0;
      const e = camera.matrixWorld.elements, p = camera.position, u = sceneUniforms;
      L.x = p.x; L.y = p.y; L.z = p.z;
      const k = Math.hypot(e[0], e[2]) || 1;
      L.rx = e[0] / k; L.rz = e[2] / k;
      const g = groundAt ? groundAt(p.x, p.z) : 0, w = map.waterLevelAt(p.x, p.z);
      L.altitude = Math.max(0, p.y - Math.max(g, w));
      sceneAir(env, air);
      const time = u.uTime.value, dir = u.uWindDir.value;
      wind.strength = u.uWindStrength.value;
      // The gusts one sees roll over the grass, under a slow swell of stronger and weaker minutes.
      wind.gust = gustAt(time, p.x, p.z, dir.x, dir.y) * (0.62 + 0.38 * Math.sin(time * 0.11 + 1) * Math.sin(time * 0.047));
      soundMix(sites, L, air, wind, mix);
      try { engine.step(ctx.currentTime, mix, L, sites.trees); } catch { dead = true; }
    },
    /** 0 (silent, the context sleeps) .. 1. */
    setVolume(v) { volume = clamp(Number(v) || 0); sync(); },
    /** A step of the player: surface 'grass' | 'dirt' | 'sand' | 'stone' | 'gravel' | 'snow' | 'wood' | 'water'. */
    footstep(surface, speed) {
      if (!engine || dead || !loud() || ctx.state !== 'running') return;
      try { engine.footstep(surface, speed); } catch { dead = true; }
    },
    dispose() {
      listen(false);
      doc?.removeEventListener?.('visibilitychange', onVisibility);
      dead = true;
      try { ctx?.close?.()?.catch?.(() => {}); } catch { /* already closed */ }
    },
  };
  return layer;
}

export { airState };
