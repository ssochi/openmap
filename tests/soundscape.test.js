import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { WorldMap } from '../src/world/WorldMap.js';
import { airState } from '../src/world/Atmosphere.js';
import { CALLS, OWL, STEP_SOUNDS, SoundEngine, createSoundscape, gustAt, noiseLoop, soundMix, soundSites } from '../src/world/Soundscape.js';
import { rng } from '../src/modeler/math.js';

// ------------------------------------------------------------------ a fake AudioContext that checks its use

class Param {
  constructor(v = 0) { this._v = v; this.calls = 0; this.last = v; this.log = []; }
  get value() { return this._v; }
  set value(v) { assert.ok(Number.isFinite(v)); this._v = this.last = v; }
  _set(kind, v, t) { assert.ok(Number.isFinite(v) && Number.isFinite(t) && t >= 0, `${kind}(${v}, ${t})`); this.calls++; this.last = v; this.log.push([kind, v, t]); return this; }
  setValueAtTime(v, t) { return this._set('set', v, t); }
  linearRampToValueAtTime(v, t) { return this._set('lin', v, t); }
  exponentialRampToValueAtTime(v, t) { assert.ok(v > 0); return this._set('exp', v, t); }
  setTargetAtTime(v, t, tc) { assert.ok(tc > 0); return this._set('target', v, t); }
}
class FakeNode {
  constructor(ctx, params = {}) { this.ctx = ctx; this.to = []; for (const [k, v] of Object.entries(params)) this[k] = new Param(v); ctx.nodes++; }
  connect(n) { assert.ok(n, 'connect to something'); this.to.push(n); return n; }
  disconnect() { this.to.length = 0; }
  start(t = 0, offset = 0) { assert.ok(t >= 0 && offset >= 0); this.started = t; this.ctx.sources.push(this); }
  stop(t) { assert.ok(t > this.started); this.stopped = t; }
}
class FakeContext {
  constructor({ state = 'running', panner = true } = {}) {
    this.sampleRate = 8000; this.currentTime = 0; this.state = state; this.nodes = 0; this.sources = []; this.destination = new FakeNode(this);
    if (panner) this.createStereoPanner = () => new FakeNode(this, { pan: 0 });
  }
  createGain() { return new FakeNode(this, { gain: 1 }); }
  createBiquadFilter() { return new FakeNode(this, { frequency: 350, Q: 1 }); }
  createOscillator() { return new FakeNode(this, { frequency: 440 }); }
  createBufferSource() { return new FakeNode(this, { playbackRate: 1 }); }
  createDynamicsCompressor() { return new FakeNode(this, { threshold: 0, knee: 0, ratio: 1, attack: 0, release: 0 }); }
  createBuffer(ch, n, rate) { const d = new Float32Array(n); return { duration: n / rate, getChannelData: () => d }; }
  resume() { this.resumed = (this.resumed || 0) + 1; if (!this.blocked) this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
  /** Let time pass: sources that ended report it. */
  advance(dt) { this.currentTime += dt; for (const s of this.sources) if (!s.gone && ((s.stopped ?? Infinity) < this.currentTime || (!s.loop && s.buffer && !s.stopped && s.started + 0.2 < this.currentTime))) { s.gone = true; s.onended?.(); } }
}
const events = () => { const on = new Map(); return { on, addEventListener: (e, f) => on.set(e, f), removeEventListener: (e) => on.delete(e) }; };

function village() {
  const map = new WorldMap({ size: 256, seed: 5 });
  map.terrain.fill(6);
  map.lake({ x: 70, z: 0, radius: 28, depth: 3 });
  map.scatter('tree.oak', { count: 40, area: { x: -70, z: 0, radius: 28 }, spacing: 5, seed: 1 });
  map.place('camp.fire', { x: 0, z: 90 });
  return map;
}
const map = village();
const listener = (x, z, y = 7.7, altitude = 1.7) => ({ x, y, z, rx: 1, rz: 0, altitude });
const day = airState({ hour: 11, sunY: 0.8, stars: 0 }), night = airState({ hour: 23, sunY: 0.6, stars: 1 }), storm = airState({ hour: 12, sunY: 0.8, stars: 0, weather: 'storm' });
const breeze = { strength: 1, gust: 0.4 };

test('sources come from the map', () => {
  const s = soundSites(map);
  assert.equal(s.trees.length, 40 * 4);
  assert.deepEqual([...s.fires].map(Math.round), [0, 6, 90, 1]);
  assert.ok(s.shores.length >= 100);
  assert.equal(s.falls.length + s.rivers.length, 0);
  assert.equal(soundSites(map, { falls: [{ x: 1, y: 2, z: 3, drop: 9 }] }).falls[3], 9);
});

test('the mix follows place, hour, weather, wind and height', () => {
  const s = soundSites(map);
  const wood = soundMix(s, listener(-70, 0), day, breeze), open = soundMix(s, listener(0, -60), day, breeze), shore = soundMix(s, listener(44, 0), day, breeze);
  assert.ok(wood.leaves > 0.2 && open.leaves < 0.05);
  assert.ok(shore.lap > 0.4 && wood.lap < 0.05);
  assert.ok(shore.lapPan > 0.2, 'the lake lies to the right');
  assert.ok(soundMix(s, { ...listener(44, 0), rx: -1 }, day, breeze).lapPan < -0.2, 'and to the left after turning round');
  assert.ok(wood.birds > open.birds && wood.crickets === 0 && wood.owl === 0);
  const dark = soundMix(s, listener(-70, 0), night, breeze);
  assert.ok(dark.birds === 0 && dark.crickets > 0.5 && dark.owl === 1);
  const wet = soundMix(s, listener(-70, 0), storm, { strength: 2.2, gust: 0.8 });
  assert.ok(wet.rain === 1 && wet.birds === 0 && wet.wind > wood.wind * 1.8);
  const high = soundMix(s, listener(-70, 0, 90, 80), day, breeze);
  assert.ok(high.wind > wood.wind * 1.3 && high.leaves === 0 && high.birds === 0);
  assert.ok(soundMix(s, listener(0, 88), day, breeze).fire > 0.5 && soundMix(s, listener(0, 50), day, breeze).fire === 0);
  assert.ok(soundMix(s, listener(0, 0), day, { strength: 1, gust: 1 }).wind > soundMix(s, listener(0, 0), day, { strength: 1, gust: 0 }).wind * 1.4);
  for (let t = 0; t < 20; t += 0.37) { const g = gustAt(t, 3, 4, 0.8, 0.6); assert.ok(g >= 0 && g <= 1); }
});

test('calls are well formed, varied and stay in a pleasant range', () => {
  for (const [name, c] of [...Object.entries(CALLS), ['owl', { notes: OWL }]]) {
    const a = c.notes(rng(1)), b = c.notes(rng(2));
    assert.notDeepEqual(a, b, `${name} varies`);
    for (const [start, len, f0, f1, amp] of a) {
      assert.ok(start >= 0 && len > 0.02 && len < 1.5 && amp > 0 && amp <= 1);
      assert.ok(Math.min(f0, f1) > 250 && Math.max(f0, f1) < 6000, `${name}: ${f0} -> ${f1}`);
    }
    for (let i = 1; i < a.length; i++) assert.ok(a[i][0] >= a[i - 1][0] + a[i - 1][1] - 1e-9, `${name}: one note at a time`);
  }
  assert.ok(Object.keys(CALLS).length >= 6);
});

test('noise loops are level, centred and close without a step', () => {
  for (const tint of ['white', 'pink', 'brown']) {
    const d = noiseLoop(1.5, 8000, tint, 3);
    assert.deepEqual(d.slice(0, 50), noiseLoop(1.5, 8000, tint, 3).slice(0, 50));
    let sum = 0, jump = 0;
    for (let i = 0; i < d.length; i++) { sum += d[i] * d[i]; if (i) jump = Math.max(jump, Math.abs(d[i] - d[i - 1])); }
    assert.ok(Math.abs(Math.sqrt(sum / d.length) - 0.2) < 1e-3);
    assert.ok(Math.abs(d[0] - d[d.length - 1]) <= jump);
  }
});

test('the engine plays every place for a minute without piling up nodes', () => {
  const sites = soundSites(map);
  for (const [air, L, wind] of [[day, listener(-70, 0), 1], [night, listener(-70, 0), 0.5], [storm, listener(44, 0), 2.3], [night, listener(0, 89), 0.4]]) {
    const ctx = new FakeContext({ panner: wind !== 0.4 }), e = new SoundEngine(ctx, {});
    e.setVolume(0.7);
    const beds = ctx.sources.length;
    let most = 0;
    for (let i = 0; i < 600; i++) {
      e.step(ctx.currentTime, soundMix(sites, L, air, { strength: wind, gust: gustAt(i / 10, 0, 0, 0.8, 0.6) }), L, sites.trees);
      if (i % 5 === 0) e.footstep(Object.keys(STEP_SOUNDS)[(i / 5) % 8], 4);
      most = Math.max(most, e.active);
      ctx.advance(0.1);
    }
    assert.ok(ctx.sources.length > beds + 60, 'events happened');
    assert.ok(most <= 30, `${most} voices at once`);
    ctx.advance(10);
    assert.ok(e.active <= 1);
    // Every event starts silent and ends silent.
    for (const s of ctx.sources.slice(beds)) for (const g of s.to) if (g.gain?.log.length > 1) assert.equal(g.gain.log[0][1] * g.gain.log.at(-1)[1], 0);
  }
});

function layerWith(opts = {}, ctxOpts = {}) {
  const made = [], win = events(), doc = { ...events(), hidden: false };
  const layer = createSoundscape({ map, groundAt: () => 6 }, opts, { createContext: () => { const c = Object.assign(new FakeContext(ctxOpts), ctxOpts); made.push(c); return c; }, doc, win });
  const cam = new PerspectiveCamera();
  cam.position.set(-70, 7.7, 0);
  cam.updateMatrixWorld();
  return { layer, made, win, doc, cam };
}

test('the layer makes no sound before start, then steps about ten times a second', () => {
  const { layer, made, cam } = layerWith();
  layer.update(cam, 0.016);
  layer.footstep('grass', 3);
  assert.equal(made.length, 0);
  layer.start(); layer.start();
  assert.equal(made.length, 1);
  const gain = layer.engine.beds.wind.src.playbackRate;
  for (let i = 0; i < 120; i++) { layer.update(cam, 1 / 60); made[0].advance(1 / 60); }
  assert.ok(gain.calls >= 15 && gain.calls <= 21, `${gain.calls} steps in 2 s`);
  assert.ok(layer.mix.leaves > 0);
});

test('volume, hidden pages and blocked contexts', () => {
  const { layer, made, win, doc } = layerWith({ volume: 0.5 }, { state: 'suspended', blocked: true });
  layer.start();
  const [ctx] = made;
  assert.equal(ctx.state, 'suspended');
  assert.ok(win.on.has('pointerdown') && win.on.has('keydown'), 'waits for the next gesture');
  ctx.blocked = false;
  win.on.get('pointerdown')();
  assert.equal(ctx.state, 'running');
  win.on.get('keydown')?.();
  assert.equal(win.on.size, 0, 'and stops listening once it runs');
  const master = layer.engine.master.gain;
  assert.equal(master.last, 0.5);
  doc.hidden = true; doc.on.get('visibilitychange')();
  assert.ok(ctx.state === 'suspended' && master.last === 0);
  doc.hidden = false; doc.on.get('visibilitychange')();
  assert.ok(ctx.state === 'running' && master.last === 0.5);
  layer.setVolume(0);
  assert.equal(ctx.state, 'suspended');
  layer.setVolume(3);
  assert.ok(ctx.state === 'running' && master.last === 1);
  layer.dispose();
  assert.equal(ctx.state, 'closed');
  assert.equal(doc.on.size, 0);
});

test('nothing throws when audio is missing or broken', () => {
  const cam = new PerspectiveCamera();
  for (const createContext of [() => null, () => { throw new Error('blocked'); }, () => ({ state: 'running', sampleRate: 8000, currentTime: 0, createGain() { throw new Error('no'); } })]) {
    const layer = createSoundscape({ map }, {}, { createContext, doc: undefined, win: undefined });
    layer.start(); layer.update(cam, 1); layer.footstep('stone', 5); layer.setVolume(0.3); layer.start(); layer.dispose();
  }
  const plain = createSoundscape({ map });
  plain.start(); plain.update(cam, 1); plain.dispose();
});

test('map.sound() adds one layer', () => {
  const m = village().sound({ volume: 0.4 }).sound({ birds: 0 });
  assert.equal(m.layerBuilders.length, village().layerBuilders.length + 1);
  assert.deepEqual(m.lifeOptions.sound, { volume: 0.4, birds: 0 });
});
