// Dynamic resolution in a closed loop (src/explore/perf.js): the real pacer, GPU timer and controller against a
// simulated display, main thread and GPU. The controller has to settle, and at the best scale that lasts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRS_DEFAULTS, DrsController, FramePacer, GpuTimer, MOBILE } from '../src/explore/perf.js';
import { rng } from '../src/modeler/math.js';

/** WebGL stand-in: fences and timer queries that finish at the times the simulated GPU gives them. */
function fakeGl(mode, clock) {
  const ext = { TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 };
  let last = null;
  return {
    SYNC_GPU_COMMANDS_COMPLETE: 3, SYNC_STATUS: 4, SIGNALED: 5, QUERY_RESULT_AVAILABLE: 6, QUERY_RESULT: 7,
    getExtension: () => (mode === 'timer' ? ext : null),
    fenceSync: () => (last = { done: Infinity }), getSyncParameter: (s) => (s.done <= clock.now ? 5 : 0), deleteSync() {},
    createQuery: () => (last = { done: Infinity, ms: 0 }), beginQuery() {}, endQuery() {}, deleteQuery() {}, getParameter: () => false,
    getQueryParameter: (q, p) => (p === 6 ? q.done <= clock.now : q.ms * 1e6),
    submit(done, ms) { last.done = done; last.ms = ms; },
  };
}

/**
 * Runs `seconds` of the explorer's frame loop. load(scale, detail) -> { cpu, gpu } in ms, noise = relative
 * spread of both. Callbacks come at the refreshes the main thread is free for; at most two frames wait for the GPU.
 * fixed: a scale to hold instead of controlling. Returns { drs, changes, late (share of frames that missed
 * their slot), gpu (true p90, ms) }.
 */
function simulate({ hz, mode, load, noise = 0, seconds = 300, fixed = null, seed = 1, events = null }) {
  const period = 1000 / hz, clock = { now: 0 }, r = rng(`drs:${hz}:${mode}:${seed}`);
  const gl = fakeGl(mode, clock);
  const timer = new GpuTimer(gl, { now: () => clock.now });
  const pacer = new FramePacer({ fps: MOBILE.fps });
  const drs = new DrsController();
  if (fixed !== null) { drs.set(fixed); drs.enabled = false; }
  const spread = () => 1 + noise * (r() + r() - 1);
  const changes = [], queue = [];
  const costs = [];
  let gpuFree = 0, lastFrame = null, late = 0;
  for (let i = 1; i * period < seconds * 1000;) {
    const t = i * period;
    clock.now = t + 0.1 + 0.2 * r();
    timer.poll((ts, ms, least) => drs.pushGpu(ts, ms, least));
    let busy = clock.now;
    if (pacer.tick(t)) {
      const interval = lastFrame === null ? 0 : t - lastFrame;
      lastFrame = t;
      events?.(t, drs);
      const l = load(drs.scale, drs.detail, t), cpu = l.cpu * spread(), gpu = l.gpu * spread();
      timer.begin(t);
      clock.now += cpu;
      timer.end(t);
      gpuFree = Math.max(clock.now, gpuFree) + gpu;
      gl.submit(gpuFree, gpu);
      queue.push(gpuFree);
      busy = clock.now;
      if (interval > 0) drs.pushFrame(t, cpu, interval > pacer.deadline);
      const change = drs.update(t);
      if (change) changes.push({ t, ...change });
      if (interval > 0 && interval > pacer.deadline) late++;
      costs.push(gpu);
    }
    while (queue.length && queue[0] <= busy) queue.shift();
    if (queue.length > 2) busy = Math.max(busy, queue[queue.length - 3]);
    i = Math.max(i + 1, Math.ceil(busy / period));
  }
  costs.sort((a, b) => a - b);
  return { drs, changes, late: late / costs.length, gpu: costs[Math.floor(costs.length * 0.9)] };
}

const LOADS = {
  light: (s) => ({ cpu: 4, gpu: 3 + 6 * s * s }),
  'fits at 1.25': (s) => ({ cpu: 4, gpu: 3 + 12 * s * s }),
  'fits at 1.1': (s) => ({ cpu: 4, gpu: 6 + 18 * s * s }),
  'fits at 1': (s) => ({ cpu: 4, gpu: 8 + 18 * s * s }),
  heavy: (s) => ({ cpu: 4, gpu: 5 + 26 * s * s }),
  'heavy, busy CPU': (s) => ({ cpu: 14, gpu: 8 + 22 * s * s }),
  'very heavy': (s) => ({ cpu: 6, gpu: 10 + 32 * s * s }),
};
const SCALES = [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.25];

for (const hz of [60, 90, 120]) {
  for (const mode of ['fence', 'timer']) {
    test(`DRS closed loop, ${hz} Hz, ${mode}: settles at the best scale that lasts`, () => {
      for (const [name, load] of Object.entries(LOADS)) {
        for (const noise of [0, 0.1, 0.25]) {
          const label = `${name}, noise ${noise}`;
          const { drs, changes } = simulate({ hz, mode, load, noise });
          const late = changes.filter((c) => c.t > 240000), log = changes.map((c) => `${(c.t / 1000).toFixed(0)}:${c.scale}`).join(' ');
          assert.ok(changes.length <= 10, `${label}: ${changes.length} changes in 300 s: ${log}`);
          assert.ok(late.length <= 2, `${label}: still moving at the end: ${log}`);
          // Fixed runs: `most` is the largest scale without late frames, `safe` also keeps the GPU within `room`.
          let safe = SCALES[0], most = SCALES[0];
          for (const fixed of SCALES) {
            const run = simulate({ hz, mode, load, noise, fixed, seconds: 40 });
            if (run.late < 0.01) most = fixed;
            if (run.late < 0.01 && run.gpu < DRS_DEFAULTS.room) safe = fixed;
          }
          const slack = noise ? 0.1 : 0;
          assert.ok(drs.scale >= safe - slack - 0.01 && drs.scale <= most + slack + 0.01, `${label}: ${drs.scale}, not in ${safe}..${most}: ${log}`);
        }
      }
    });
  }
}

test('DRS closed loop: a CPU that is over the budget gives up detail, not pixels', () => {
  for (const hz of [60, 90, 120]) {
    for (const mode of ['fence', 'timer']) {
      const label = `${hz} Hz, ${mode}`;
      // Objects cost: 33 ms with all of them, 28 ms with 60 %.
      const objects = simulate({ hz, mode, noise: 0.05, load: (s, d) => ({ cpu: 20 + 13 * d, gpu: 4 + 4 * s * s }) });
      assert.ok(objects.drs.detail < 0.95 && objects.drs.scale >= 1, `${label}: scale ${objects.drs.scale}, detail ${objects.drs.detail}`);
      assert.ok(objects.changes.length <= 14, `${label}: ${objects.changes.length} changes`);
      // GPU work that the driver waits for inside the frame: the pixels are what helps.
      const hidden = simulate({ hz, mode, noise: 0.05, load: (s) => ({ cpu: 8 + 30 * s * s, gpu: 2 }) });
      assert.ok(hidden.drs.scale <= 0.9, `${label}: scale ${hidden.drs.scale}, detail ${hidden.drs.detail}`);
      // Nothing helps: picture quality is not thrown away for nothing.
      const stuck = simulate({ hz, mode, noise: 0.05, load: () => ({ cpu: 36, gpu: 5 }) });
      assert.ok(stuck.drs.scale === 1 && stuck.drs.detail === 1, `${label}: scale ${stuck.drs.scale}, detail ${stuck.drs.detail}`);
    }
  }
});

test('DRS closed loop: a heavy view lowers the scale and a light one brings it back', () => {
  for (const mode of ['fence', 'timer']) {
    // One minute in turn: open country, a dense forest, open country.
    const load = (s, d, t) => ({ cpu: 5, gpu: t > 60000 && t < 120000 ? 6 + 36 * s * s : 4 + 9 * s * s });
    let deep = Infinity;
    const { drs, changes } = simulate({ hz: 60, mode, load, noise: 0.1, seconds: 180, events: (t, c) => { if (t > 100000 && t < 120000) deep = Math.min(deep, c.scale); } });
    assert.ok(deep <= 0.9, `${mode}: ${deep} in the forest`);
    assert.equal(drs.scale, 1.25, `${mode}: ${changes.map((c) => `${(c.t / 1000).toFixed(0)}:${c.scale}`).join(' ')}`);
  }
});
