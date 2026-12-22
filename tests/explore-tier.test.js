// Explorer performance tier (src/explore/perf.js): levels, frame pacer, dynamic resolution, FOV rules,
// GPU timing, statistics, bench summary and the window.name hand-off. Everything runs on simulated clocks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BenchClock, DESKTOP_LEVELS, DRS_DEFAULTS, DrsController, FramePacer, FrameStats, GpuTimer, LEVELS, MOBILE, QUALITY_CHOICES, SampleRing,
  benchSegments, bufferSize, scaleRange, cameraFov, hfovOf, isChoice, isFresh, lightGrass, needsReload, percentile, percentileSorted,
  readSession, shadowFactor, startLevel, summarizeIntervals, summarizeRun, vfovForHfov, writeSession,
} from '../src/explore/perf.js';

const near = (a, b, eps, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} expected ~${b}, got ${a}`);

/** Deterministic jitter in [-amp, amp] (no Math.random in this repo). */
const jitter = (i, amp) => (((i * 2654435761) >>> 0) / 4294967296 - 0.5) * 2 * amp;

// ------------------------------------------------------------------ levels

test('levels: mobile on touch, medium on desktop; crossing mobile <-> desktop needs a reload', () => {
  assert.deepEqual(LEVELS, ['mobile', 'low', 'medium', 'high', 'ultra']);
  assert.deepEqual(DESKTOP_LEVELS, ['low', 'medium', 'high', 'ultra']);
  assert.deepEqual(QUALITY_CHOICES, ['auto', 'mobile', 'low', 'medium', 'high', 'ultra']);
  assert.ok(isChoice('auto') && isChoice('mobile') && !isChoice('gallery') && !isChoice(undefined));
  assert.equal(startLevel('auto', true), 'mobile');
  assert.equal(startLevel('auto', false), 'medium');
  assert.equal(startLevel(null, true), 'mobile');
  assert.equal(startLevel('high', true), 'high');
  assert.equal(startLevel('mobile', false), 'mobile');
  assert.equal(needsReload('mobile', 'medium'), true);
  assert.equal(needsReload('low', 'mobile'), true);
  assert.equal(needsReload('low', 'ultra'), false);
  assert.equal(needsReload('mobile', 'mobile'), false);
});

test('lightGrass halves the blades like the old low level; shadowFactor 1 -> 0.75', () => {
  const g = lightGrass({ density: 20, detail: { density: 40, distance: 26, tile: 13 } });
  assert.equal(g.density, 11);
  assert.deepEqual(g.detail, { density: 20, distance: 16, tile: 13 });
  assert.equal(lightGrass({ density: 10, detail: null }).detail, null);
  assert.equal(shadowFactor(1), 1);
  near(shadowFactor(0.6), 0.75, 1e-12);
  near(shadowFactor(0.8), 0.875, 1e-12);
});

// ------------------------------------------------------------------ camera

test('FOV: portrait phones 70 deg, landscape phones <= 80 deg horizontally, desktop unchanged', () => {
  const portrait = 390 / 844, landscape = 844 / 390;
  near(cameraFov('mobile', portrait), 70, 1e-9, 'portrait vfov');
  near(hfovOf(cameraFov('mobile', landscape), landscape), 80, 1e-9, 'landscape hfov');
  near(cameraFov('mobile', landscape), 2 * Math.atan(Math.tan((40 * Math.PI) / 180) / landscape) * (180 / Math.PI), 1e-9);
  for (const a of [0.3, 0.46, 0.75, 1, 1.33, 1.78, 2.16, 2.4, 3]) {
    const v = cameraFov('mobile', a);
    assert.ok(v <= 70 + 1e-9 && hfovOf(v, a) <= 80 + 1e-9, `mobile aspect ${a}`);
    const d = cameraFov('medium', a);
    assert.ok(d <= 58 + 1e-9 && hfovOf(d, a) <= 100 + 1e-9, `desktop aspect ${a}`);
  }
  assert.equal(cameraFov('medium', 16 / 9), 58, '16:9 desktop keeps 58 deg');
  assert.equal(cameraFov('high', 4 / 3), 58);
  near(hfovOf(cameraFov('low', 21 / 9), 21 / 9), 100, 1e-9, 'ultra-wide clamps to 100 deg');
  near(vfovForHfov(hfovOf(50, 1.5), 1.5), 50, 1e-9);
  assert.equal(cameraFov('mobile', NaN), 70);
});

test('bufferSize: render scale x CSS pixels, rounded', () => {
  assert.deepEqual(bufferSize(390, 844, 1), [390, 844]);
  assert.deepEqual(bufferSize(390, 844, 1.25), [488, 1055]);
  assert.deepEqual(bufferSize(390, 844, 0.7), [273, 591]);
  assert.deepEqual(bufferSize(844, 390, 1.25), [1055, 488]);
  assert.deepEqual(bufferSize(0, 0, 1), [1, 1]);
});

test('scaleRange: phones up to twice the CSS pixels, never more than the screen has; tablets within a pixel budget', () => {
  assert.deepEqual(scaleRange('mobile', 3, 390 * 844), { min: 0.8, max: 2 });
  assert.deepEqual(scaleRange('mobile', 1.5, 390 * 844), { min: 0.8, max: 1.5 });
  const tablet = scaleRange('mobile', 2, 1024 * 1366);
  assert.ok(tablet.max < 2 && tablet.max ** 2 * 1024 * 1366 <= MOBILE.maxPixels && tablet.max > 1.4, `${tablet.max}`);
  assert.deepEqual(scaleRange('medium', 1.5), { min: 0.75, max: 1.5 });
});

// ------------------------------------------------------------------ pacing

function pace(hz, n = 600, { amp = 0.4, fps = 30 } = {}) {
  const pacer = new FramePacer({ fps });
  const period = 1000 / hz;
  const rendered = [];
  for (let i = 0; i < n; i++) {
    const t = 1000 + i * period + jitter(i, amp);
    if (pacer.tick(t)) rendered.push({ i, t });
  }
  return { pacer, rendered };
}

test('pacer: 60 / 90 / 120 Hz render every 2nd / 3rd / 4th callback, 33.3 +- 2 ms apart, never < 30 ms', () => {
  for (const [hz, every] of [[60, 2], [90, 3], [120, 4]]) {
    const { pacer, rendered } = pace(hz);
    assert.equal(pacer.every, every, `${hz} Hz: N`);
    near(pacer.refreshHz, hz, hz * 0.05, `${hz} Hz estimate`);
    const steady = rendered.filter((r) => r.i >= 8); // the first callbacks measure the refresh rate
    for (let k = 1; k < steady.length; k++) {
      const gap = steady[k].t - steady[k - 1].t;
      assert.equal(steady[k].i - steady[k - 1].i, every, `${hz} Hz: callback ${steady[k].i}`);
      near(gap, 1000 / 30, 2, `${hz} Hz interval`);
    }
    for (let k = 1; k < rendered.length; k++) assert.ok(rendered[k].t - rendered[k - 1].t >= 30, `${hz} Hz: no interval < 30 ms (warm-up included)`);
    near(steady.length / ((steady.at(-1).t - steady[0].t) / 1000), 30, 0.3, `${hz} Hz: 30 fps`);
  }
});

test('pacer: late frames render at once, slow devices render every callback, disabled renders all', () => {
  // A long frame: callbacks resume after 70 ms; the next one renders immediately.
  const pacer = new FramePacer();
  const out = [];
  let t = 0;
  for (let i = 0; i < 40; i++) { t += 1000 / 60; out.push(pacer.tick(t)); }
  t += 70;
  assert.equal(pacer.tick(t), true, 'late callback renders');
  // 10 fps device: every callback renders.
  const slow = new FramePacer();
  for (let i = 0; i < 20; i++) assert.equal(slow.tick(i * 100), true);
  // Manual stepping at 1000 / 30 ms (measurement tools): every step renders.
  const manual = new FramePacer();
  for (let i = 0; i < 30; i++) assert.equal(manual.tick(5000 + (i * 1000) / 30), true);
  const off = new FramePacer({ enabled: false });
  for (let i = 0; i < 10; i++) assert.equal(off.tick(i * (1000 / 120)), true);
  assert.equal(new FramePacer({ fps: 60 }).every, 1);
});

// ------------------------------------------------------------------ dynamic resolution

/** Simulated 30 fps frames from t0 to t1 with a cost function; returns the changes. */
function drive(drs, t0, t1, cost, { gpu = true, missed } = {}) {
  const changes = [];
  for (let t = t0; t < t1; t += 1000 / 30) {
    const c = cost(t);
    drs.pushFrame(t, c, missed ? missed(c) : c > 1000 / 30 + 1000 / 120);
    if (gpu) drs.pushGpu(t, c);
    const ch = drs.update(t);
    if (ch) changes.push({ t, ...ch });
  }
  return changes;
}

test('DRS: 40 ms frames lower the scale to its floor within 6 s, then the detail; fast frames restore both', () => {
  const drs = new DrsController();
  assert.equal(drs.scale, MOBILE.scaleStart);
  assert.equal(drs.detail, 1);
  const down = drive(drs, 0, 12000, () => 40);
  const floorAt = down.find((c) => c.scale <= MOBILE.scaleMin + 1e-9).t;
  assert.ok(floorAt <= 6000, `floor after ${floorAt} ms`);
  assert.ok(down.every((c, i) => i === 0 || c.t - down[i - 1].t >= DRS_DEFAULTS.minGap - 1e-6), '>= 2 s between changes');
  const detailAt = down.find((c) => c.detail < 1);
  assert.ok(detailAt && detailAt.t > floorAt, 'detail only after the scale floor');
  assert.equal(drs.scale, MOBILE.scaleMin);
  assert.equal(drs.detail, 0.6);
  // Load gone: detail first, then the scale, up to the maximum.
  const up = drive(drs, 12000, 90000, () => 8);
  const restored = up.find((c) => c.scale >= 1 && c.detail >= 1);
  assert.ok(restored, 'restored');
  const firstScaleUp = up.findIndex((c) => c.scale > MOBILE.scaleMin);
  assert.ok(up.slice(0, firstScaleUp).every((c) => c.scale === MOBILE.scaleMin) && up[firstScaleUp - 1].detail === 1, 'detail back to 1 before the scale moves');
  assert.ok(up.every((c, i) => i === 0 || c.t - up[i - 1].t >= DRS_DEFAULTS.upWindow - 1e-6), 'up steps need 3 s of headroom');
  assert.equal(drs.scale, MOBILE.scaleMax);
  assert.equal(drs.detail, 1);
});

test('DRS: hysteresis below 30 ms, misses count, holds and a lowered max', () => {
  const drs = new DrsController();
  assert.deepEqual(drive(drs, 0, 20000, () => 27.5), [], '27.5 ms: neither down nor up');
  // A single hitch is not an overload; two in a second are.
  const hitch = new DrsController();
  assert.deepEqual(drive(hitch, 0, 1600, (t) => (Math.abs(t - 800) < 17 ? 45 : 10), { gpu: false }), []);
  const two = new DrsController();
  const ch = drive(two, 0, 1600, (t) => (Math.abs(t - 800) < 40 ? 45 : 10), { gpu: false });
  assert.equal(ch.length, 1);
  assert.equal(ch[0].scale, 1.5);
  // GPU samples alone can trigger the step (CPU is fine).
  const g = new DrsController();
  for (let t = 0; t < 1200; t += 1000 / 30) { g.pushFrame(t, 5, false); g.pushGpu(t, 33); }
  assert.equal(g.update(1200)?.scale, 1.5);
  // Hold: no decision while held.
  const h = new DrsController();
  h.hold(0, 5000);
  assert.deepEqual(drive(h, 0, 4900, () => 60), []);
  // A lowered max (device pixel ratio 1): never above it.
  const m = new DrsController();
  m.range({ min: 0.8, max: 1 });
  drive(m, 0, 30000, () => 5);
  assert.equal(m.scale, 1);
  // Disabled: nothing.
  const off = new DrsController();
  off.enabled = false;
  assert.deepEqual(drive(off, 0, 5000, () => 80), []);
});

test('DRS: a step up that fails is taken back exactly and tried again later and later', () => {
  const drs = new DrsController({ start: 1 });
  // Fine at 1.0 but too slow at 1.1: cost depends on the scale.
  const cost = () => (drs.scale > 1.05 ? 34 : 12);
  const ch = drive(drs, 0, 20 * 60000, cost);
  const ups = ch.filter((c) => c.reason === 'up').map((c) => c.t), backs = ch.filter((c) => c.reason === 'back');
  assert.equal(ups.length, backs.length);
  assert.ok(backs.every((c, i) => c.scale === 1 && c.t - ups[i] < 2000), 'back to 1.0 within two seconds');
  const waits = ups.slice(1).map((t, i) => (t - ups[i]) / 60000);
  assert.ok(waits.length >= 3 && waits.every((w, i) => Math.abs(w - 2 ** i) < 0.2 || w > 7), `waits ${waits.map((w) => w.toFixed(1))} min`);
  // Another view: tried again at once.
  drs.forget();
  assert.equal(drive(drs, 20 * 60000, 21 * 60000, cost)[0]?.reason, 'up');
});

test('pacer: a page that is busy past several refreshes does not pass for a slow display', () => {
  // 60 Hz display, every frame takes 50 ms: the shortest gap ever seen is 50 ms.
  const p = new FramePacer({ fps: 30 });
  for (let i = 0; i < 100; i++) p.tick(i * 50);
  assert.equal(Math.round(p.refreshHz), 20);
  assert.equal(p.measured, false);
  assert.ok(p.deadline < 45, `a 50 ms frame is late (deadline ${p.deadline})`);
  for (const [hz, deadline] of [[60, 41.7], [90, 38.9], [120, 37.5]]) {
    const q = new FramePacer({ fps: 30 });
    for (let i = 0; i < 100; i++) q.tick((i * 1000) / hz);
    assert.ok(q.measured && Math.abs(q.deadline - deadline) < 0.2, `${hz} Hz: ${q.deadline}`);
  }
});

test('GpuTimer: a fence that never signals is dropped, not waited for', () => {
  let now = 0;
  const fences = [], deleted = [];
  const gl = {
    SIGNALED: 1, getExtension: () => null, getSyncParameter: (s) => (s.done ? 1 : 0), deleteSync: (s) => deleted.push(s),
    fenceSync: () => { const s = { done: fences.length > 0 }; fences.push(s); return s; },
  };
  const timer = new GpuTimer(gl, { now: () => now }), got = [];
  for (; now < 5000; now += 33) { timer.poll((t, ms, least) => got.push([t, ms, least])); timer.end(now); }
  assert.ok(got.length > 20 && deleted.includes(fences[0]));
  assert.ok(got.every(([, ms, least]) => least <= ms));
});

test('BenchClock: a gap the page did not cause is taken out and counted', () => {
  const c = new BenchClock();
  let t = 1000;
  const run = (n, dt, busy) => { let hits = 0; for (let i = 0; i < n; i++) { t += dt; if (c.step(t, busy)) hits++; } return hits; };
  run(91, 33.3, 10);
  assert.ok(Math.abs(c.seconds - 1) < 0.05, `${c.seconds} s: two seconds settle`);
  const before = c.seconds;
  assert.equal(run(1, 60000, 10), 1); // the screen was off for a minute
  assert.ok(c.seconds - before < 0.01 && c.interruptions === 1);
  assert.equal(run(1, 1500, 1400), 0, 'a long frame of the page itself is measured');
  assert.equal(run(1, 900, 5), 0);
  // A software renderer with 1.5 s per frame still gets through (its frames wait for the GPU, the CPU is idle).
  const slow = new BenchClock();
  let s = 0;
  for (let i = 0; i < 40; i++) slow.step((s += 1500), 20);
  assert.ok(slow.seconds > 40, `${slow.seconds} s`);
});

test('hand-off: its age counts up to the navigation, not to the end of a slow download', () => {
  const at = 1_000_000;
  assert.equal(isFresh({ at }, 60000, at + 150000, 149000), true); // reloaded after 1 s, 149 s of download
  assert.equal(isFresh({ at }, 60000, at + 90000, 2000), false);
  assert.equal(isFresh(null, 60000, at, 0), false);
});

test('GpuTimer: fence midpoint estimate; timer query path', () => {
  let now = 0;
  const signaled = new Set();
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1, SYNC_STATUS: 2, SIGNALED: 3, UNSIGNALED: 4,
    getExtension: () => null,
    fenceSync: () => ({ id: Symbol('s') }),
    getSyncParameter: (s) => (signaled.has(s) ? 3 : 4),
    deleteSync: () => {},
  };
  const timer = new GpuTimer(gl, { now: () => now });
  assert.equal(timer.mode, 'fence');
  const samples = [];
  now = 5;
  timer.end(0);
  const s = timer._pending[0].sync;
  now = 16.7; timer.poll((t, ms) => samples.push([t, ms]));
  assert.equal(samples.length, 0);
  signaled.add(s);
  now = 33.3; timer.poll((t, ms) => samples.push([t, ms]));
  assert.equal(samples.length, 1);
  assert.equal(samples[0][0], 0, 'frame timestamp');
  near(samples[0][1], (16.7 + 33.3) / 2 - 5, 1e-9, 'midpoint between the last poll and now');
  // Timer queries.
  const ext = { TIME_ELAPSED_EXT: 10, GPU_DISJOINT_EXT: 11 };
  const results = new Map();
  const gl2 = {
    QUERY_RESULT_AVAILABLE: 20, QUERY_RESULT: 21,
    getExtension: (n) => (n === 'EXT_disjoint_timer_query_webgl2' ? ext : null),
    createQuery: () => ({}), beginQuery() {}, endQuery() {}, deleteQuery() {},
    getParameter: () => false,
    getQueryParameter: (q, p) => (p === 20 ? results.has(q) : results.get(q)),
  };
  const t2 = new GpuTimer(gl2);
  assert.equal(t2.mode, 'timer');
  t2.begin(100); t2.end(100);
  const q = t2._pending[0].q;
  const got = [];
  t2.poll((t, ms) => got.push([t, ms]));
  assert.equal(got.length, 0);
  results.set(q, 12.5e6);
  t2.poll((t, ms) => got.push([t, ms]));
  assert.deepEqual(got, [[100, 12.5]]);
  t2.dispose();
  assert.equal(t2.mode, 'none');
});

// ------------------------------------------------------------------ statistics

test('percentiles, sample ring and live frame stats', () => {
  assert.equal(percentile([3, 1, 2], 50), 2);
  assert.equal(percentile([], 90), NaN);
  near(percentileSorted([0, 10], 90), 9, 1e-12);
  const ring = new SampleRing(4);
  for (let i = 0; i < 6; i++) ring.push(i, i * 10);
  const seen = [];
  ring.forEach(-Infinity, (t, a) => seen.push([t, a]));
  assert.deepEqual(seen, [[2, 20], [3, 30], [4, 40], [5, 50]], 'oldest first, capacity kept');
  assert.deepEqual(ring.sorted(4, 'a', []), [40, 50]);
  const stats = new FrameStats();
  for (let i = 0; i <= 60; i++) stats.pushFrame(i * (1000 / 30), 1000 / 30, 8 + (i % 10));
  stats.pushGpu(1990, 12);
  const s = stats.summary(2000);
  near(s.fps, 30, 0.2);
  near(s.frameP90, 33.3, 0.1);
  assert.ok(s.cpuP90 >= 16 && s.cpuP90 <= 17);
  assert.equal(s.gpuP90, 12);
  // Slow device: under one frame per second is still reported (no floor at 10 fps).
  const slow = new FrameStats();
  for (let i = 0; i < 5; i++) slow.pushFrame(i * 2700, 2700, 900);
  near(slow.summary(4 * 2700).fps, 0.4, 0.05);
});

test('bench: route segments and run summary (over-33 ms = at least one refresh late)', () => {
  const vps = [{ mode: 'walk' }, { mode: 'fly' }, { mode: 'orbit' }];
  const seg = benchSegments(vps, 60);
  assert.equal(seg.length, 3);
  assert.deepEqual(seg.map((s) => [s.from, s.to]), [[0, 20], [20, 40], [40, 60]]);
  assert.equal(seg[0].drive.forward, 1);
  assert.ok(seg[1].drive.forward < 1 && Math.sign(seg[1].drive.turn) !== Math.sign(seg[0].drive.turn));
  assert.equal(benchSegments([], 10).length, 1);
  const frames = [];
  for (let i = 0; i < 100; i++) frames.push({ interval: i < 97 ? 33.3 + jitter(i, 0.5) : 50, cpu: 10, scale: i < 50 ? 1 : 0.9, detail: 1, draws: 200, triangles: 1e5 });
  const r = summarizeRun({ frames, gpu: [10, 12, 14], seconds: 3.4 });
  assert.equal(r.frames, 100);
  assert.equal(r.pctOver33, 3, 'only the 50 ms frames');
  assert.equal(r.pctOver50, 0);
  near(r.frameMs.p50, 33.3, 0.5);
  assert.equal(r.frameMs.max, 50);
  assert.deepEqual(r.scale.hist, { '1.00': 50, '0.90': 50 });
  assert.equal(r.scale.min, 0.9);
  assert.deepEqual(r.gpuMs, { p50: 12, p95: 13.8, samples: 3 });
  assert.equal(r.draws.mean, 200);
  const all = summarizeIntervals([[33.3, 33.3, 60], [33.3]]);
  assert.equal(all.frames, 4);
  assert.equal(all.pctOver33, 25);
  assert.equal(all.pctOver50, 25);
  assert.equal(summarizeRun({}).frames, 0);
});

// ------------------------------------------------------------------ reload hand-off

test('session: carried in window.name without losing the frame\'s own name', () => {
  assert.deepEqual(readSession(''), { state: null, host: '' });
  assert.deepEqual(readSession('plain'), { state: null, host: 'plain' });
  assert.deepEqual(readSession('{"usable":["user"]}'), { state: null, host: '{"usable":["user"]}' });
  const state = { map: 'demo', quality: 'mobile', at: 5 };
  const host = '{"usable":["permissions","user"],"postKey":"abc"}';
  const name = writeSession(host, state);
  const parsed = JSON.parse(name);
  assert.equal(parsed.postKey, 'abc', 'host fields stay readable at the top level');
  assert.ok(/"postKey":"abc"/.test(name), 'and findable by a regular expression');
  assert.deepEqual(readSession(name), { state, host });
  assert.deepEqual(readSession(writeSession('frame-1', state)), { state, host: 'frame-1' });
  assert.deepEqual(readSession(writeSession('', state)), { state, host: '' });
  assert.deepEqual(readSession('{"openmapMap":"hello","at":7}'), { state: { map: 'hello', at: 7 }, host: '' }, 'older pages');
  assert.deepEqual(MOBILE.fps, 30);
});

test('bench: maps measured on displays of different speed keep their own limit', () => {
  // 40 ms frames: late at 120 Hz (limit 37.5 ms), in time at 60 Hz (41.7 ms).
  const list = Array(10).fill(40);
  assert.equal(summarizeIntervals([list, list], { vsync: [1000 / 60, 1000 / 120] }).pctOver33, 50);
  assert.equal(summarizeIntervals([list], { vsync: 1000 / 60 }).pctOver33, 0);
});
