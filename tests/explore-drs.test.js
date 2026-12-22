// Dynamic resolution in a closed loop (src/explore/perf.js): the real pacer, GPU timer and controller against a
// simulated display, main thread and GPU. The controller has to settle, and at the best scale that lasts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DESKTOP, DRS_DEFAULTS, DrsController, FramePacer, GpuTimer, MOBILE, scaleRange } from '../src/explore/perf.js';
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
 * fixed: a scale (and fixedDetail) to hold instead of controlling. Returns { drs, changes, late (share of frames
 * that came more than half a refresh after their slot), gpu (true p90, ms), scale (mean) }.
 * desktop: full pixel ratio of a computer (60 fps). throttle: the browser calls back only every n-th refresh.
 */
function simulate({ hz, mode, load, noise = 0, seconds = 300, fixed = null, fixedDetail = 1, seed = 1, events = null, desktop = 0, throttle = 0 }) {
  const period = 1000 / hz, clock = { now: 0 }, r = rng(`drs:${hz}:${mode}:${seed}`);
  const gl = fakeGl(mode, clock);
  const timer = new GpuTimer(gl, { now: () => clock.now });
  const fps = desktop ? DESKTOP.fps : MOBILE.fps;
  const pacer = new FramePacer({ fps });
  const drs = new DrsController(desktop ? { ...DESKTOP.drs, start: desktop * DESKTOP.start } : {});
  if (desktop) drs.range(scaleRange('medium', desktop));
  if (fixed !== null) { drs.set(fixed, fixedDetail); drs.enabled = false; }
  const spread = () => 1 + noise * (r() + r() - 1);
  const changes = [], queue = [];
  const costs = [];
  let gpuFree = 0, lastFrame = null, late = 0, scales = 0;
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
      if (interval > Math.max(1000 / fps, period) + period / 2) late++; // the pacer's own deadline is looser while its refresh estimate is off
      costs.push(gpu);
      scales += drs.scale;
      if (desktop && mode === 'fence') {
        for (const ms of [5, 9, 13]) { clock.now = busy + ms; timer.poll((ts, g, least) => drs.pushGpu(ts, g, least)); }
      }
    }
    while (queue.length && queue[0] <= busy) queue.shift();
    if (queue.length > 2) busy = Math.max(busy, queue[queue.length - 3]);
    i = Math.max(i + 1, Math.ceil(busy / period));
    if (throttle) i = Math.ceil(i / throttle) * throttle;
  }
  costs.sort((a, b) => a - b);
  return { drs, changes, late: late / costs.length, gpu: costs[Math.floor(costs.length * 0.9)], scale: scales / costs.length };
}

const LOADS = {
  light: (s) => ({ cpu: 4, gpu: 3 + 3 * s * s }),
  'fits at 2': (s) => ({ cpu: 4, gpu: 3 + 5 * s * s }),
  'fits at 1.7': (s) => ({ cpu: 4, gpu: 6 + 7 * s * s }),
  'fits at 1.3': (s) => ({ cpu: 4, gpu: 8 + 11 * s * s }),
  heavy: (s) => ({ cpu: 4, gpu: 5 + 20 * s * s }),
  'heavy, busy CPU': (s) => ({ cpu: 14, gpu: 8 + 19 * s * s }),
  'very heavy': (s) => ({ cpu: 6, gpu: 10 + 25 * s * s }),
};
const { start: START, max: MAX, min: MIN } = DRS_DEFAULTS;
const SCALES = Array.from({ length: Math.round((MAX - MIN) * 10) + 1 }, (_, i) => Math.round((MIN + i / 10) * 10) / 10);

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
      assert.ok(objects.drs.detail < 0.95 && objects.drs.scale >= START, `${label}: scale ${objects.drs.scale}, detail ${objects.drs.detail}`);
      assert.ok(objects.changes.length <= 14, `${label}: ${objects.changes.length} changes`);
      // GPU work that the driver waits for inside the frame: the pixels are what helps.
      const hidden = simulate({ hz, mode, noise: 0.05, load: (s) => ({ cpu: 8 + 30 * s * s, gpu: 2 }) });
      assert.ok(hidden.drs.scale <= 0.9, `${label}: scale ${hidden.drs.scale}, detail ${hidden.drs.detail}`);
      // Nothing helps: picture quality is not thrown away for nothing.
      const stuck = simulate({ hz, mode, noise: 0.05, load: () => ({ cpu: 36, gpu: 5 }) });
      assert.ok(stuck.drs.scale === START && stuck.drs.detail === 1, `${label}: scale ${stuck.drs.scale}, detail ${stuck.drs.detail}`);
    }
  }
});

test('DRS closed loop: a heavy view lowers the scale and a light one brings it back', () => {
  for (const mode of ['fence', 'timer']) {
    // One minute in turn: open country, a dense forest, open country.
    const load = (s, d, t) => ({ cpu: 5, gpu: t > 60000 && t < 120000 ? 6 + 36 * s * s : 4 + 4 * s * s });
    let deep = Infinity;
    const { drs, changes } = simulate({ hz: 60, mode, load, noise: 0.1, seconds: 180, events: (t, c) => { if (t > 100000 && t < 120000) deep = Math.min(deep, c.scale); } });
    assert.ok(deep <= 0.9, `${mode}: ${deep} in the forest`);
    assert.equal(drs.scale, MAX, `${mode}: ${changes.map((c) => `${(c.t / 1000).toFixed(0)}:${c.scale}`).join(' ')}`);
  }
});

/** 0 -> 1 while t (ms) goes from a to b (seconds). */
const ramp = (t, a, b) => Math.min(1, Math.max(0, (t / 1000 - a) / (b - a)));
const inForest = (t) => Math.floor(t / 20000) % 2 === 1; // in and out every 20 s
const log = (changes) => changes.map((c) => `${(c.t / 1000).toFixed(0)}:${c.scale}/${c.detail}`).join(' ');

/** Loads that change while the detail is being judged. end: what has to hold after four minutes. */
const MOVING = {
  'CPU rising over 15 s': {
    load: (s, d, t) => ({ cpu: 12 + 9 * ramp(t, 0, 15) + 13 * d, gpu: 3 + 4 * s * s }),
    end: (c) => c.detail <= 0.8 && c.scale >= START,
  },
  'CPU rising over 5 s, later': {
    load: (s, d, t) => ({ cpu: 10 + 11 * ramp(t, 60, 65) + 13 * d, gpu: 3 + 4 * s * s }),
    end: (c) => c.detail <= 0.8 && c.scale >= START,
  },
  'CPU falling': {
    load: (s, d, t) => ({ cpu: 24 - 14 * ramp(t, 60, 100) + 13 * d, gpu: 3 + 4 * s * s }),
    end: (c) => c.detail === 1 && c.scale === MAX,
  },
  'nothing helps for 20 s, then an ordinary load': {
    load: (s, d, t) => ({ cpu: t < 20000 ? 36 : 20 + 13 * d, gpu: 5 }),
    end: (c) => c.detail <= 0.8 && c.scale >= START,
  },
  'nothing helps for 80 s, then an ordinary load': {
    load: (s, d, t) => ({ cpu: t < 80000 ? 36 : 20 + 13 * d, gpu: 5 }),
    end: (c) => c.detail <= 0.8 && c.scale >= START,
  },
  'an ordinary load, then nothing helps': {
    load: (s, d, t) => ({ cpu: t < 60000 ? 20 + 13 * d : 36, gpu: 5 }),
    end: (c) => c.detail === 1 && c.scale >= START,
  },
  'in and out of a forest, CPU': {
    load: (s, d, t) => ({ cpu: inForest(t) ? 20 + 13 * d : 8 + 6 * d, gpu: 3 + 5 * s * s }),
    end: (c) => c.scale >= START,
  },
  'in and out of a forest, GPU': {
    load: (s, d, t) => ({ cpu: 6 + 4 * d, gpu: inForest(t) ? 5 + 16 * s * s : 3 + 5 * s * s }),
    end: (c) => c.detail === 1,
  },
  'in and out of a forest, CPU and GPU': {
    load: (s, d, t) => (inForest(t) ? { cpu: 20 + 13 * d, gpu: 5 + 20 * s * s } : { cpu: 8 + 6 * d, gpu: 3 + 5 * s * s }),
    end: (c) => c.scale <= 1.4,
  },
  'CPU and GPU over the budget': {
    load: (s, d) => ({ cpu: 20 + 13 * d, gpu: 6 + 28 * s * s }),
    end: (c) => c.detail <= 0.8 && c.scale <= 0.9,
  },
};

for (const hz of [60, 90, 120]) {
  test(`DRS closed loop, ${hz} Hz: moving loads stay close to the best fixed scale and detail`, () => {
    for (const mode of ['fence', 'timer']) {
      for (const [name, { load, end }] of Object.entries(MOVING)) {
        for (const noise of [0.1, 0.25]) {
          const run = { hz, mode, load, noise, seconds: 240 };
          let best = 1;
          for (const fixed of [MIN, 1.2, MAX]) {
            for (const fixedDetail of [0.6, 1]) best = Math.min(best, simulate({ ...run, fixed, fixedDetail }).late);
          }
          for (const seed of [1, 2]) {
            const { drs, changes, late } = simulate({ ...run, seed });
            const label = `${mode}, ${name}, noise ${noise}: ${(late * 100).toFixed(1)} % late (best fixed ${(best * 100).toFixed(1)} %), ${log(changes)}`;
            assert.ok(late <= best + (noise > 0.1 ? 0.06 : 0.04) + best * 0.3, label);
            // The forests need two changes each time; everything else settles.
            assert.ok(changes.length <= (name.includes('forest') ? 64 : 26), `${changes.length} changes, ${label}`);
            if (noise === 0.1) assert.ok(end(drs), `ends at ${drs.scale}/${drs.detail}, ${label}`);
          }
        }
      }
    }
  });
}

test('DRS closed loop: a knob that does not help is tried again, less and less often', () => {
  for (const hz of [60, 120]) {
    const { drs, changes } = simulate({ hz, mode: 'fence', noise: 0.05, seconds: 1800, load: () => ({ cpu: 36, gpu: 5 }) });
    const tries = changes.filter((c, i) => c.detail === DRS_DEFAULTS.detailMin && (i === 0 || changes[i - 1].detail > c.detail)).map((c) => c.t / 60000);
    const waits = tries.slice(1).map((t, i) => t - tries[i]);
    assert.ok(waits.length >= 3 && waits.every((w, i) => Math.abs(w - 2 ** i) < 0.25 || w > 7), `${hz} Hz: waits of ${waits.map((w) => w.toFixed(1))} min`);
    // Each try is one short step down and back.
    changes.forEach((c, i) => {
      if (c.t > 30000 && c.detail < 1) assert.ok(changes[i + 1].t - c.t < 2500 && changes[i + 1].detail === 1, `${hz} Hz: ${log(changes)}`);
    });
    assert.ok(drs.scale === START && drs.detail === 1, `${hz} Hz: ends at ${drs.scale}/${drs.detail}`);
  }
});

test('DRS closed loop: a teleport or a pause in the middle of a test step leaves no knob down', () => {
  for (const act of [(t, c) => { c.hold(t, 1500); c.forget(); }, (t, c) => c.hold(t, 1500)]) {
    for (let at = 1000; at < 16000; at += 500) {
      let done = false;
      const events = (t, c) => { if (!done && t >= at) { done = true; act(t, c); } };
      const { drs, changes } = simulate({ hz: 60, mode: 'fence', noise: 0.05, seconds: 60, load: () => ({ cpu: 36, gpu: 5 }), events });
      assert.ok(drs.scale === START && drs.detail === 1, `at ${at} ms: ends at ${drs.scale}/${drs.detail}: ${log(changes)}`);
    }
  }
});

test('DRS closed loop: hitches and loads that change by themselves do not make the resolution jump', () => {
  const loads = {
    // A 40 ms hitch of four frames every five seconds.
    hitches: (s, d, t) => ({ cpu: 12 + 6 * d + (t % 5000 < 130 ? 40 : 0), gpu: 8 }),
    // Every ten seconds a load that no knob changes.
    'on and off': (s, d, t) => ({ cpu: Math.floor(t / 10000) % 2 ? 15 : 36, gpu: 5 }),
  };
  for (const [name, load] of Object.entries(loads)) {
    for (const hz of [60, 120]) {
      const { changes, scale } = simulate({ hz, mode: 'fence', noise: 0.1, seconds: 600, load });
      const drops = changes.filter((c, i) => i && changes[i - 1].scale - c.scale > 0.35).length;
      assert.ok(drops <= 8, `${name}, ${hz} Hz: ${drops} drops: ${log(changes)}`);
      assert.ok(scale > START - 0.15, `${name}, ${hz} Hz: mean scale ${scale}`);
    }
  }
});

test('DRS closed loop, computers: 60 fps on a slow GPU, full resolution on a fast one, no loss when the browser holds 30 fps', () => {
  for (const hz of [60, 120]) {
    for (const mode of ['fence', 'timer']) {
      const run = (load, more) => simulate({ hz, mode, noise: 0.1, seconds: 120, desktop: 1.5, load, ...more });
      const label = `${hz} Hz, ${mode}`;
      const slow = run((s) => ({ cpu: 4, gpu: 3 + 15 * s * s })); // 37 ms at full resolution
      assert.ok(slow.drs.scale >= 0.75 && slow.drs.scale <= 0.9 && slow.late < 0.12, `${label}: ${slow.drs.scale}, ${(slow.late * 100).toFixed(1)} % late, ${log(slow.changes)}`);
      const fast = run((s) => ({ cpu: 4, gpu: 2 + 3 * s * s }));
      assert.ok(fast.drs.scale === 1.5 && fast.late < 0.01, `${label}: ${fast.drs.scale}, ${log(fast.changes)}`);
      const held = run((s) => ({ cpu: 4, gpu: 2 + s * s }), { throttle: hz / 30 });
      assert.ok(held.drs.scale === 1.5 && held.drs.detail === 1, `${label}, held at 30 fps: ${held.drs.scale}, ${log(held.changes)}`);
    }
  }
});
