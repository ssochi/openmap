import test from 'node:test';
import assert from 'node:assert/strict';
import { CHORDS, PIECES, TUNE, compose, radioTune, readTune } from '../src/game/audio/score.js';
import { VOICES, hertz, pluckString } from '../src/game/audio/synth.js';
import { SFX } from '../src/game/audio/sfx.js';
import { createAudio } from '../src/game/audio/audio.js';

const NAMES = ['title', 'mountain', 'town', 'battle', 'duel', 'master', 'night'];
const EFFECTS = 'step-grass step-stone step-wood jump land ui-move ui-ok ui-back type phone alert paw hit-mu hit-huo hit-tu hit-jin hit-shui hit guard heal draw stamp bite caught fail faint levelup evolve seal bump door splash ride-on ride-off bike-bell bike-tick bike-chain moto-horn brake'.split(' ');

// ------------------------------------------------------------------ the score

test('seven pieces: every bar is full, loops last 40 to 90 s, passes differ, the same pass is the same', () => {
  assert.deepEqual(Object.keys(PIECES).sort(), [...NAMES].sort());
  for (const [name, piece] of Object.entries(PIECES)) {
    for (const [k, part] of piece.parts.entries()) {
      const chords = part.chords.split(/\s+/);
      for (const c of chords) for (const half of c.split('/')) assert.ok(CHORDS[half], c);
      for (const line of part.lines) assert.equal(readTune(line[3]).length8, chords.length * 8, `${name}, part ${k}`);
      for (const pattern of [part.bass, ...part.arp[3], ...Object.values(part.drums ?? {})]) assert.equal(pattern.length, 16);
    }
    const a = compose(name, 0), b = compose(name, 1);
    assert.ok(a.seconds >= 40 && a.seconds <= 90, `${name}: ${a.seconds} s`);
    assert.deepEqual(compose(name, 1), b);
    assert.notDeepEqual(a.notes.map((n) => [n.m, n.i]), b.notes.map((n) => [n.m, n.i]));
    for (const { notes, seconds } of [a, b]) notes.forEach((n, i) => {
      assert.ok(VOICES[n.i], n.i);
      assert.ok(n.t >= 0 && n.t < seconds && n.d > 0 && n.v > 0 && n.v <= 1.2 && (i === 0 || n.t >= notes[i - 1].t));
      if (n.m) assert.ok(n.m >= 33 && n.m <= 92, `${name}: ${n.i} plays ${n.m}`);
    });
  }
});

test('tunes are mostly pentatonic and sit on their chords', () => {
  for (const [name, piece] of Object.entries(PIECES)) {
    let all = 0, five = 0, strong = 0, clash = 0;
    for (const part of piece.parts) for (const [, , , text] of part.lines) for (const q of readTune(text)) {
      const pc = ((q.n % 12) + 12) % 12, [a, b = a] = part.chords.split(/\s+/)[Math.floor(q.at / 8)].split('/'), strings = CHORDS[q.at % 8 < 4 ? a : b][1].map((s) => s % 12);
      all++; if ([0, 2, 4, 7, 9].includes(pc)) five++;
      if (q.at % 4 === 0 && q.long >= 2) { strong++; if (strings.some((s) => [1, 11].includes((pc - s + 12) % 12))) clash++; }
    }
    assert.ok(five / all > 0.88, `${name}: ${five}/${all}`);
    assert.ok(clash / strong < 0.08, `${name}: ${clash} of ${strong} strong notes rub`);
  }
});

test('the tune of the radio: four phrases, a half one too, and the town hums it', () => {
  assert.equal(TUNE.phrases.length, 4);
  assert.ok(radioTune(4).seconds > 15 && radioTune(4).seconds < 30);
  assert.ok(radioTune(0.5).notes.length > 2 && radioTune(0.5).notes.length < radioTune(1).notes.length);
  assert.deepEqual([radioTune(0).notes.length, radioTune(9).notes.length], [0, radioTune(4).notes.length]);
  const own = TUNE.phrases.flatMap((p) => readTune(p).map((q) => q.n)), town = PIECES.town.parts.flatMap((p) => p.lines).map((l) => readTune(l[3]).map((q) => q.n));
  assert.ok(town.some((l) => JSON.stringify(l) === JSON.stringify(own)));
});

test('a string is in tune and rings off', () => {
  for (const m of [45, 60, 77]) {
    const rate = 22050, d = pluckString(rate, m, 1.2), p = rate / hertz(m), n = 5000, at = 3000;
    const score = (k) => { let s = 0; for (let i = 0; i < n; i++) s += d[at + i] * d[at + i + k]; return s; };
    let best = Math.round(p);
    for (let k = Math.floor(p * 0.8); k < p * 1.2; k++) if (score(k) > score(best)) best = k;
    assert.ok(Math.abs(best - p) <= 1, `${m}: ${best} for ${p}`);
    const level = (a) => Math.hypot(...d.subarray(a, a + 500));
    assert.ok(level(20000) < level(1000) * 0.6 && d.every((v) => Math.abs(v) <= 1) && Math.abs(d.at(-1)) < 1e-3);
  }
});

// ------------------------------------------------------------------ a fake AudioContext that checks its use

class Param {
  constructor(v = 0) { this._v = v; }
  get value() { return this._v; }
  set value(v) { assert.ok(Number.isFinite(v)); this._v = v; }
  _set(v, t) { assert.ok(Number.isFinite(v) && Number.isFinite(t) && t >= 0, `${v} at ${t}`); this._v = v; return this; }
  setValueAtTime(v, t) { return this._set(v, t); }
  linearRampToValueAtTime(v, t) { return this._set(v, t); }
  exponentialRampToValueAtTime(v, t) { assert.ok(v > 0); return this._set(v, t); }
  setTargetAtTime(v, t, k) { assert.ok(k > 0); return this._set(v, t); }
}
class FakeNode {
  constructor(ctx, params = {}) { this.ctx = ctx; this.to = []; for (const [k, v] of Object.entries(params)) this[k] = new Param(v); }
  connect(n) { assert.ok(n, 'connect to something'); this.to.push(n); return n; }
  disconnect() { this.to.length = 0; }
  setPeriodicWave(w) { assert.ok(w); }
  start(t = 0, offset = 0) { assert.ok(t >= this.ctx.currentTime - 0.001 && offset >= 0, `starts ${t} at ${this.ctx.currentTime}`); this.started = t; this.ctx.sources.push(this); }
  stop(t) { assert.ok(t > this.started); }
}
class FakeContext {
  constructor(state = 'running') { this.sampleRate = 8000; this.currentTime = 0; this.state = state; this.sources = []; this.destination = new FakeNode(this); }
  createGain() { return new FakeNode(this, { gain: 1 }); }
  createStereoPanner() { return new FakeNode(this, { pan: 0 }); }
  createConvolver() { return new FakeNode(this); }
  createBiquadFilter() { return new FakeNode(this, { frequency: 350, Q: 1 }); }
  createOscillator() { return new FakeNode(this, { frequency: 440, detune: 0 }); }
  createBufferSource() { return new FakeNode(this, { playbackRate: 1 }); }
  createDynamicsCompressor() { return new FakeNode(this, { threshold: 0, knee: 0, ratio: 1, attack: 0, release: 0 }); }
  createPeriodicWave() { return {}; }
  createBuffer(ch, n, rate) { const d = Array.from({ length: ch }, () => new Float32Array(n)); return { duration: n / rate, getChannelData: (c) => d[c] }; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
}
const page = () => { const on = new Map(); return { on, hidden: false, addEventListener: (e, f) => on.set(e, f), removeEventListener: (e) => on.delete(e) }; };
const camera = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 2, 10, 1] } };
const run = (audio, ctx, seconds) => { for (let t = 0; t < seconds; t += 0.05) { audio.update(0.05, camera); ctx.currentTime += 0.05; } };

test('silence without audio, before the first gesture, and when everything breaks', () => {
  const calls = (a) => { a.music('town'); a.sfx('hit'); a.hum(1, { x: 0, y: 0, z: 0 }); assert.ok(a.melody(1) > 0); a.setVolume({ music: 0.5, sfx: 2 }); a.update(0.016, camera); a.start(); a.music('battle'); a.sfx('nonsense'); a.sfx('hit', { x: 1, y: 1, z: 1 }); a.update(0.016, camera); a.music(null); a.dispose(); };
  calls(createAudio()); // Node has no AudioContext, document or window
  const warn = console.warn;
  console.warn = () => {};
  try {
    calls(createAudio({ createContext: () => { throw new Error('blocked'); } }));
    const broken = new FakeContext();
    broken.createOscillator = () => { throw new Error('out of voices'); };
    calls(createAudio({ createContext: () => broken }));
  } finally { console.warn = warn; }
});

test('every effect plays, near and far; far away nothing is started', () => {
  const ctx = new FakeContext(), audio = createAudio({ createContext: () => ctx });
  audio.start();
  audio.update(0.016, camera);
  for (const name of EFFECTS) {
    assert.ok(SFX[name], name);
    for (const at of [{}, { x: 14, y: 1, z: 6, gain: 0.7, pitch: 1.2 }]) { const n = ctx.sources.length; audio.sfx(name, at); assert.ok(ctx.sources.length > n, name); ctx.currentTime += 0.1; }
    const n = ctx.sources.length;
    audio.sfx(name, { x: 200, y: 0, z: 0 });
    assert.equal(ctx.sources.length, n);
  }
  audio.sfx('hit'); const n = ctx.sources.length; audio.sfx('hit');
  assert.equal(ctx.sources.length, n, 'the same effect twice in one frame is one');
});

test('music: starts with the first gesture, loops, cross-fades, and goes on where a battle broke in', () => {
  const ctx = new FakeContext('suspended'), doc = page(), win = page(), audio = createAudio({ createContext: () => ctx, doc, win });
  audio.music('mountain');
  win.on.get('pointerup')();
  assert.ok(ctx.state === 'running' && audio.playing === 'mountain');
  run(audio, ctx, compose('mountain').seconds + 20);
  const before = ctx.sources.length;
  assert.ok(before > 500);
  audio.music('battle', { fade: 0.3 });
  run(audio, ctx, 3);
  audio.music('mountain');
  run(audio, ctx, 3);
  assert.equal(audio.playing, 'mountain');
  audio.melody(1); audio.hum(0.5, { x: 5, y: 0, z: 5 });
  run(audio, ctx, 8);
  audio.music(null);
  run(audio, ctx, 4);
  const n = ctx.sources.length;
  run(audio, ctx, 5);
  assert.equal(ctx.sources.length, n, 'silence is silent');
});

test('the context sleeps while the page is hidden or everything is turned down', () => {
  const ctx = new FakeContext(), doc = page(), audio = createAudio({ createContext: () => ctx, doc, win: page() });
  audio.start(); audio.music('town');
  doc.hidden = true; doc.on.get('visibilitychange')();
  assert.equal(ctx.state, 'suspended');
  doc.hidden = false; doc.on.get('visibilitychange')();
  assert.equal(ctx.state, 'running');
  audio.setVolume({ music: 0, sfx: 0 });
  assert.equal(ctx.state, 'suspended');
  audio.setVolume({ sfx: 0.4 });
  assert.equal(ctx.state, 'running');
});
