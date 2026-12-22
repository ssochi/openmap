// Performance tier of the explorer: the quality levels, the 30 Hz frame pacer, the dynamic-resolution
// controller (render scale first, then a geometry "detail" knob), GPU timing from fences or timer queries,
// the camera FOV rules, frame statistics, the bench summary and the window.name hand-off that carries a
// few settings across a page reload (the artifact sandbox has no storage).
//
// Pure: no DOM and no three.js, so Node tests drive every piece with simulated clocks
// (tests/explore-tier.test.js). src/explore/main.js wires them to the renderer, the world and the UI;
// src/viewer/ uses the level settings for ?quality=mobile.

// ------------------------------------------------------------------ levels

/**
 * Explorer levels. 'mobile' = phones: mobile shader variants + grade folded into the materials, canvas
 * MSAA, no post passes, 30 Hz cap, dynamic resolution. The others are the desktop post-processing levels.
 */
export const LEVELS = Object.freeze(['mobile', 'low', 'medium', 'high', 'ultra']);
export const DESKTOP_LEVELS = Object.freeze(['low', 'medium', 'high', 'ultra']);
/** What the quality menu offers ('auto' picks the level). */
export const QUALITY_CHOICES = Object.freeze(['auto', ...LEVELS]);

export const isChoice = (c) => QUALITY_CHOICES.includes(c);

/** Level a choice starts at: 'auto' -> 'mobile' on touch devices, 'medium' elsewhere (the desktop probe moves on). */
export function startLevel(choice, isTouch) {
  if (LEVELS.includes(choice)) return choice;
  return isTouch ? 'mobile' : 'medium';
}

/** The shader tier is fixed per page load: going between 'mobile' and a desktop level needs a reload. */
export function needsReload(current, next) {
  return (current === 'mobile') !== (next === 'mobile');
}

/** Settings of the mobile level besides its shaders (the viewer's ?quality=mobile uses them too). */
export const MOBILE = Object.freeze({
  fps: 30, // frame cap
  scaleMin: 0.7, // render scale range (x CSS pixels)
  scaleMax: 1.25,
  scaleStart: 1,
  detailMin: 0.6, // geometry knob floor, used once the scale is at its floor
  shadowFar: 320, // m, as 'low'; x0.75 at the detail floor
  vfov: 70, // portrait vertical FOV (deg)
  hfovMax: 80, // landscape: horizontal FOV limit (deg)
});

/** Lighter grass for 'low' (phones use MOBILE_GRASS of world/Grass.js; grass is built once, at load). g: the map's grass options merged with the defaults. */
export function lightGrass(g) {
  return {
    density: g.density * 0.55,
    detail: g.detail ? { ...g.detail, density: g.detail.density * 0.5, distance: Math.min(g.detail.distance, 16) } : g.detail,
  };
}

/** Shadow distance factor of the geometry knob: 1 at detail 1, 0.75 at detail 0.6. */
export const shadowFactor = (detail) => 1 - (1 - Math.min(1, Math.max(0, detail))) * 0.625;

// ------------------------------------------------------------------ camera

const RAD = Math.PI / 180;

/** Vertical FOV (deg) that gives a horizontal FOV of hfov (deg) at this aspect (width / height). */
export function vfovForHfov(hfov, aspect) {
  return (2 * Math.atan(Math.tan((hfov * RAD) / 2) / aspect)) / RAD;
}

/** Horizontal FOV (deg) of a vertical FOV at this aspect. */
export function hfovOf(vfov, aspect) {
  return (2 * Math.atan(Math.tan((vfov * RAD) / 2) * aspect)) / RAD;
}

/**
 * Vertical camera FOV (deg). Mobile: 70 deg, but never wider than 80 deg horizontally (landscape phones;
 * the field of view is a performance parameter there). Desktop levels: 58 deg, clamped to 100 deg
 * horizontally for very wide windows.
 */
export function cameraFov(level, aspect) {
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  if (level === 'mobile') return Math.min(MOBILE.vfov, vfovForHfov(MOBILE.hfovMax, a));
  return Math.min(58, vfovForHfov(100, a));
}

/** Drawing-buffer size for a render scale (x CSS pixels), rounded: 390x844 at 1.25 -> 488x1055. */
export function bufferSize(cssW, cssH, scale) {
  return [Math.max(1, Math.round(cssW * scale)), Math.max(1, Math.round(cssH * scale))];
}

// ------------------------------------------------------------------ statistics

/** p-th percentile (0..100) of a SORTED array, linear interpolation; NaN when empty. */
export function percentileSorted(sorted, p) {
  const n = sorted.length;
  if (!n) return NaN;
  const x = (Math.min(100, Math.max(0, p)) / 100) * (n - 1);
  const i = Math.floor(x), f = x - i;
  return i + 1 < n ? sorted[i] + (sorted[i + 1] - sorted[i]) * f : sorted[i];
}

/** p-th percentile (0..100) of numbers (copied, not modified); NaN when empty. */
export function percentile(values, p) {
  return percentileSorted(Float64Array.from(values).sort(), p);
}

const r1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);

/**
 * Fixed-capacity ring of timestamped samples with up to three numbers each (no allocation per push).
 * forEach(from, fn) visits the samples with t >= from, oldest first.
 */
export class SampleRing {
  constructor(capacity = 512) {
    this.cap = capacity;
    this.t = new Float64Array(capacity);
    this.a = new Float64Array(capacity);
    this.b = new Float64Array(capacity);
    this.c = new Float64Array(capacity);
    this.n = 0;
    this.head = 0; // next write
  }
  push(t, a = 0, b = 0, c = 0) {
    const i = this.head;
    this.t[i] = t; this.a[i] = a; this.b[i] = b; this.c[i] = c;
    this.head = (i + 1) % this.cap;
    if (this.n < this.cap) this.n++;
  }
  clear() { this.n = 0; this.head = 0; }
  forEach(from, fn) {
    for (let k = this.n; k >= 1; k--) {
      const i = (this.head - k + this.cap) % this.cap;
      if (this.t[i] >= from) fn(this.t[i], this.a[i], this.b[i], this.c[i]);
    }
  }
  /** The values of one field ('a' | 'b' | 'c') with t >= from, into `out` (reused), sorted. */
  sorted(from, field, out) {
    out.length = 0;
    const arr = this[field];
    for (let k = this.n; k >= 1; k--) {
      const i = (this.head - k + this.cap) % this.cap;
      if (this.t[i] >= from) out.push(arr[i]);
    }
    return out.sort((x, y) => x - y);
  }
}

// ------------------------------------------------------------------ frame pacing

/**
 * Caps the frame rate by rendering on every Nth display refresh: 60 / 90 / 120 Hz -> N = 2 / 3 / 4 for
 * 30 fps. The refresh period is measured from the requestAnimationFrame timestamps themselves (the
 * shortest recent gap: skipped callbacks are cheap, so they arrive at the display rate).
 *
 *   const pacer = new FramePacer({ fps: 30 });
 *   function tick(t) { requestAnimationFrame(tick); if (!pacer.tick(t)) return; ...render... }
 */
export class FramePacer {
  constructor({ fps = 30, enabled = true } = {}) {
    this.fps = fps;
    this.enabled = enabled;
    this.period = 1000 / 60; // refresh period estimate (ms) until measured
    this.every = Math.max(1, Math.round(1000 / fps / this.period));
    this._gaps = new Float64Array(90); // recent callback gaps (about 1.5 s at 60 Hz)
    this._n = 0;
    this._i = 0;
    this._last = null; // last callback timestamp
    this._lastRender = null;
  }

  /** Target interval between rendered frames (ms). */
  get interval() {
    return this.enabled ? Math.max(this.every * this.period, 1000 / this.fps - 5) : this.period;
  }

  /** Display refresh rate estimate (Hz). */
  get refreshHz() {
    return 1000 / this.period;
  }

  /** Feed every requestAnimationFrame timestamp (ms); true when this callback should render. */
  tick(t) {
    if (this._last !== null) {
      const gap = t - this._last;
      // 3-70 ms: ignore duplicates and pauses (background tab, a long frame that skipped refreshes).
      if (gap >= 3 && gap <= 70) this._addGap(gap);
    }
    this._last = t;
    if (!this.enabled || this._lastRender === null) {
      this._lastRender = t;
      return true;
    }
    // Half a refresh of slack against timestamp jitter, never less than 5 ms below the target
    // (so a wrong refresh estimate can never let frames through faster than the cap).
    const minGap = Math.max(this.every * this.period - this.period / 2, 1000 / this.fps - 5);
    if (t - this._lastRender < minGap) return false;
    this._lastRender = t;
    return true;
  }

  /** Forget the timing history (after the tab was hidden, for example). */
  reset() {
    this._n = this._i = 0;
    this._last = this._lastRender = null;
  }

  _addGap(gap) {
    this._gaps[this._i] = gap;
    this._i = (this._i + 1) % this._gaps.length;
    if (this._n < this._gaps.length) this._n++;
    if (this._n < 4) return;
    let min = Infinity;
    for (let k = 0; k < this._n; k++) if (this._gaps[k] < min) min = this._gaps[k];
    this.period = min;
    this.every = Math.max(1, Math.round(1000 / this.fps / min));
  }
}

// ------------------------------------------------------------------ automatic desktop level

/**
 * Automatic quality of the desktop levels. push() takes the interval of every rendered frame (ms) and the
 * GPU time when known; it returns the new level when it changes. Below ~27 fps over 3 s: one level down (a
 * display capped at 30 fps is left alone). Above 50 fps with GPU headroom: one level up, at most to 'high'
 * and never again after a step down.
 */
export class AutoLevel {
  constructor(level = 'medium', { slow = 37, fast = 20, gpuRoom = 10, window = 3000, top = 'high' } = {}) {
    Object.assign(this, { level, slow, fast, gpuRoom, window, top });
    this.steppedDown = false;
    this._wait = 0;
    this._reset();
  }
  _reset() { this._sum = 0; this._n = 0; this._worst = 0; }
  /** Ignore the next ms milliseconds (loading, a teleport, a level change). */
  hold(ms) {
    this._wait = Math.max(this._wait, ms);
    this._reset();
  }
  push(interval, gpuMs = null) {
    if (!(interval > 0)) return null;
    if (this._wait > 0) { this._wait -= interval; return null; }
    this._sum += interval;
    this._n++;
    this._worst = Math.max(this._worst, interval);
    if (this._sum < this.window || this._n < 3) return null;
    // One hitch (a shader compile, a garbage collection) is not a slow machine.
    const mean = this._n >= 10 ? (this._sum - this._worst) / (this._n - 1) : this._sum / this._n;
    this._reset();
    const i = DESKTOP_LEVELS.indexOf(this.level);
    if (mean > this.slow && i > 0) {
      this.steppedDown = true;
      this.level = DESKTOP_LEVELS[i - 1];
    } else if (mean < this.fast && !this.steppedDown && i < DESKTOP_LEVELS.indexOf(this.top) && !(gpuMs > this.gpuRoom)) {
      this.level = DESKTOP_LEVELS[i + 1];
    } else return null;
    this.hold(2000);
    return this.level;
  }
}

// ------------------------------------------------------------------ dynamic resolution

export const DRS_DEFAULTS = Object.freeze({
  min: MOBILE.scaleMin,
  max: MOBILE.scaleMax,
  start: MOBILE.scaleStart,
  step: 0.1, // render scale step
  bigStep: 0.2, // step on a severe overload
  detailMin: MOBILE.detailMin,
  detailStep: 0.1,
  budget: 30, // ms: a p90 frame cost above this (or missed frames) steps down
  severe: 37.5, // ms: ... by the big step
  up: 22, // ms: a p90 frame cost below this over the up window (and no missed frame) steps up
  evalEvery: 500, // ms between decisions
  downWindow: 1000, // ms of samples a down decision looks at
  upWindow: 3000, // ms of good samples needed for a step up (doubles while it oscillates)
  maxUpWindow: 24000,
  calm: 30000, // ms without a step down that resets the up window
  minGap: 2000, // ms between two changes (a failed step up is taken back after downWindow)
  missLimit: 2, // missed frames in the down window that count as an overload (4 = severe)
});

/**
 * Dynamic-resolution controller. Feed it one sample per rendered frame (CPU ms of the frame and whether it
 * missed its deadline) plus GPU-busy samples when they arrive; update(t) returns a new { scale, detail }
 * when it decides to change something. Overload lowers the render scale to its floor first, then the
 * geometry detail; headroom restores detail first, then the scale (up to `max`).
 */
export class DrsController {
  constructor(options = {}) {
    this.o = { ...DRS_DEFAULTS, ...options };
    this.max = this.o.max; // may be lowered (e.g. to the device pixel ratio)
    this.scale = this.o.start;
    this.detail = 1;
    this.enabled = true;
    this.reason = '';
    this._frames = new SampleRing(1024); // t, cost, missed
    this._gpu = new SampleRing(1024); // t (frame timestamp), ms
    this._tmp = [];
    this._lastEval = -Infinity;
    this._lastChange = -Infinity;
    this._lastUp = -Infinity;
    this._lastDown = -Infinity;
    this._holdUntil = -Infinity;
    this._start = null; // first sample: decisions need history from here on
    this._upWindow = this.o.upWindow;
  }

  /** Ignore everything until t + ms (loading hitches, teleports, resizes). */
  hold(t, ms) {
    this._holdUntil = Math.max(this._holdUntil, t + ms);
  }

  /** One rendered frame at time t (ms): cpu = JS ms of the frame, missed = it came later than the paced interval. */
  pushFrame(t, cpu, missed = false) {
    if (this._start === null) this._start = t;
    this._frames.push(t, Number.isFinite(cpu) ? cpu : 0, missed ? 1 : 0);
  }

  /** GPU-busy ms of the frame rendered at time t (frame timestamp, not arrival time). */
  pushGpu(t, ms) {
    if (Number.isFinite(ms)) this._gpu.push(t, ms);
  }

  /** Set scale / detail from outside (debug); samples so far are dropped. */
  set(scale, detail = this.detail, t = -Infinity) {
    this.scale = scale;
    this.detail = detail;
    this._lastChange = t;
    this._frames.clear();
    this._gpu.clear();
  }

  /** Frame-cost statistics of the samples in [from, now]: { n, p90, misses }. */
  stats(from) {
    const cost = this._frames.sorted(from, 'a', this._tmp);
    const n = cost.length;
    let p90 = n ? percentileSorted(cost, 90) : NaN;
    let misses = 0;
    this._frames.forEach(from, (t, a, b) => { misses += b; });
    const gpu = this._gpu.sorted(from, 'a', this._tmp);
    if (gpu.length) p90 = Math.max(n ? p90 : 0, percentileSorted(gpu, 90));
    return { n, p90, misses };
  }

  /** Decide (at most every evalEvery ms). Returns { scale, detail, reason } after a change, else null. */
  update(t) {
    const o = this.o;
    if (!this.enabled || t - this._lastEval < o.evalEvery) return null;
    this._lastEval = t;
    if (t < this._holdUntil || this._start === null) return null;
    const since = Math.max(this._lastChange, this._holdUntil, this._start);

    // Overload: step down (scale to its floor, then detail).
    const down = this.stats(Math.max(since, t - o.downWindow));
    const enough = down.n >= 3 || (down.n >= 1 && t - since >= o.downWindow);
    // A step up that did not work is taken back after one window; every other change waits minGap.
    const gap = this._lastChange === this._lastUp ? o.downWindow : o.minGap;
    if (enough && (down.p90 > o.budget || down.misses >= o.missLimit) && t - this._lastChange >= gap) {
      const severe = down.p90 > o.severe || down.misses >= o.missLimit * 2;
      let changed = false;
      if (this.scale > o.min + 1e-6) {
        this.scale = r2(Math.max(o.min, this.scale - (severe ? o.bigStep : o.step)));
        changed = true;
      } else if (this.detail > o.detailMin + 1e-6) {
        this.detail = r2(Math.max(o.detailMin, this.detail - (severe ? 2 : 1) * o.detailStep));
        changed = true;
      }
      if (changed) {
        // Down soon after an up: it oscillates, wait longer before the next try.
        if (t - this._lastUp < 4000) this._upWindow = Math.min(o.maxUpWindow, this._upWindow * 2);
        this._lastDown = t;
        return this._changed(t, severe ? 'down-severe' : 'down');
      }
      return null;
    }

    // Headroom: step up (detail back to 1 first, then the scale up to max).
    if (t - this._lastDown > o.calm) this._upWindow = o.upWindow;
    if (t - since >= Math.max(this._upWindow, o.minGap)) {
      const up = this.stats(Math.max(since, t - this._upWindow));
      if (up.n >= 3 && up.p90 < o.up && up.misses === 0) {
        let changed = false;
        if (this.detail < 1 - 1e-6) {
          this.detail = r2(Math.min(1, this.detail + o.detailStep));
          changed = true;
        } else if (this.scale < this.max - 1e-6) {
          this.scale = r2(Math.min(this.max, this.scale + o.step));
          changed = true;
        }
        if (changed) {
          this._lastUp = t;
          return this._changed(t, 'up');
        }
      }
    }
    return null;
  }

  _changed(t, reason) {
    this._lastChange = t;
    this.reason = reason;
    return { scale: this.scale, detail: this.detail, reason };
  }
}

// ------------------------------------------------------------------ GPU timing

/**
 * GPU-busy time per frame. With EXT_disjoint_timer_query_webgl2 (rare on phones): the GPU time of the
 * frame. Otherwise a fence after each frame, polled on every animation frame: completion is known to
 * within one refresh, and the sample is the midpoint estimate (submit -> completion).
 *
 *   timer.begin(t); renderer.render(...); timer.end(t);   // t = the frame's rAF timestamp
 *   timer.poll((t, ms) => ...);                          // every rAF callback, rendered or not
 */
export class GpuTimer {
  constructor(gl, { now = () => performance.now(), timerQuery = true } = {}) {
    this.gl = gl;
    this.now = now;
    let ext = null;
    if (timerQuery) {
      try { ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); } catch { ext = null; }
    }
    this.ext = ext;
    this.mode = ext ? 'timer' : typeof gl.fenceSync === 'function' ? 'fence' : 'none';
    this._pending = [];
    this._active = null;
    this._lastPoll = -Infinity;
  }

  begin(t) {
    if (this.mode !== 'timer' || this._active || this._pending.length >= 6) return;
    const gl = this.gl;
    const q = gl.createQuery();
    if (!q) return;
    gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this._active = { q, t };
  }

  end(t) {
    const gl = this.gl;
    if (this.mode === 'timer') {
      if (!this._active) return;
      gl.endQuery(this.ext.TIME_ELAPSED_EXT);
      this._pending.push(this._active);
      this._active = null;
    } else if (this.mode === 'fence' && this._pending.length < 6) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) this._pending.push({ sync, t, submit: this.now() });
    }
  }

  /** Report finished frames: onSample(frameTimestamp, gpuMs). Call on every animation frame. */
  poll(onSample) {
    const gl = this.gl, now = this.now();
    const p = this._pending;
    if (this.mode === 'timer') {
      const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
      while (p.length && gl.getQueryParameter(p[0].q, gl.QUERY_RESULT_AVAILABLE)) {
        const { q, t } = p.shift();
        const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
        gl.deleteQuery(q);
        if (!disjoint) onSample(t, ns / 1e6);
      }
    } else if (this.mode === 'fence') {
      while (p.length && gl.getSyncParameter(p[0].sync, gl.SYNC_STATUS) === gl.SIGNALED) {
        const { sync, t, submit } = p.shift();
        gl.deleteSync(sync);
        // Done somewhere between the previous poll (or the submission) and now.
        const lo = Math.max(submit, this._lastPoll);
        onSample(t, Math.max(0, (lo + now) / 2 - submit));
      }
    }
    this._lastPoll = now;
  }

  dispose() {
    const gl = this.gl;
    for (const x of this._pending) {
      if (x.q) gl.deleteQuery(x.q);
      if (x.sync) gl.deleteSync(x.sync);
    }
    if (this._active) {
      gl.endQuery(this.ext.TIME_ELAPSED_EXT);
      gl.deleteQuery(this._active.q);
    }
    this._pending.length = 0;
    this._active = null;
    this.mode = 'none';
  }
}

// ------------------------------------------------------------------ live statistics

/**
 * Rolling frame statistics for the HUD and window.__explore.perf: rendered frames (interval since the
 * previous rendered frame, CPU ms) and GPU samples.
 */
export class FrameStats {
  constructor() {
    this.frames = new SampleRing(512); // t, interval, cpu
    this.gpu = new SampleRing(512); // t, ms
    this._tmp = [];
  }
  pushFrame(t, interval, cpu) { this.frames.push(t, interval, cpu); }
  pushGpu(t, ms) { this.gpu.push(t, ms); }
  /** { fps (rendered frames per second over the last second), frameP90, cpuP90, gpuP90 (ms, null without samples) }. */
  summary(now, windowMs = 2000) {
    let count = 0, first = Infinity;
    this.frames.forEach(now - 1000, (t) => { count++; if (t < first) first = t; });
    // Rate over the last second; with fewer than two frames in it (slow devices) over the last interval.
    let fps = 0;
    if (count >= 2 && now - first > 0) fps = (count - 1) / ((now - first) / 1000);
    if (count < 2) {
      const iv = this.frames.sorted(now - 10000, 'a', this._tmp);
      fps = iv.length ? 1000 / iv[iv.length >> 1] : 0;
    }
    const from = now - windowMs;
    const p90 = (ring, field) => {
      const v = ring.sorted(from, field, this._tmp);
      return v.length ? r1(percentileSorted(v, 90)) : null;
    };
    return { fps: r1(fps), frameP90: p90(this.frames, 'a'), cpuP90: p90(this.frames, 'b'), gpuP90: p90(this.gpu, 'a') };
  }
}

// ------------------------------------------------------------------ bench

/** How a bench run drives each viewpoint: walkers walk and turn, everything else flies and turns. */
export function benchSegments(viewpoints, seconds) {
  const list = viewpoints && viewpoints.length ? viewpoints : [null];
  const each = seconds / list.length;
  return list.map((vp, i) => {
    const dir = i % 2 ? -1 : 1;
    const walk = vp && vp.mode === 'walk';
    return {
      vp,
      from: i * each,
      to: (i + 1) * each,
      drive: walk ? { forward: 1, turn: 0.15 * dir } : { forward: 0.6, turn: 0.1 * dir },
    };
  });
}

/**
 * Summary of one bench run. frames: [{ interval, cpu, scale, detail, draws, triangles }] (rendered frames
 * after warm-up), gpu: [ms]. A frame is "over 33 ms" when it came at least half a refresh later than the
 * 30 fps frame time (on a 60 Hz screen: > 41.7 ms), i.e. it missed the 30 fps deadline.
 */
export function summarizeRun({ frames = [], gpu = [], seconds = 0, target = 1000 / 30, vsync = 1000 / 60 } = {}) {
  const n = frames.length;
  const sortedBy = (k) => Float64Array.from(frames, (f) => f[k]).sort();
  const iv = sortedBy('interval');
  const late = target + vsync / 2;
  let over = 0, over50 = 0, scaleSum = 0, detailSum = 0, drawSum = 0, triSum = 0;
  let scaleMin = Infinity, detailMin = Infinity, drawMax = 0, triMax = 0, total = 0;
  const hist = {};
  for (const f of frames) {
    if (f.interval > late) over++;
    if (f.interval > 50) over50++;
    total += f.interval;
    scaleSum += f.scale; detailSum += f.detail;
    scaleMin = Math.min(scaleMin, f.scale); detailMin = Math.min(detailMin, f.detail);
    drawSum += f.draws || 0; triSum += f.triangles || 0;
    drawMax = Math.max(drawMax, f.draws || 0); triMax = Math.max(triMax, f.triangles || 0);
    const key = f.scale.toFixed(2);
    hist[key] = (hist[key] || 0) + 1;
  }
  for (const k of Object.keys(hist)) hist[k] = r2((hist[k] / n) * 100);
  const cpu = sortedBy('cpu');
  const g = Float64Array.from(gpu).sort();
  const q = (arr, p) => r1(percentileSorted(arr, p));
  return {
    seconds: r1(seconds),
    frames: n,
    fps: n && total > 0 ? r1(n / (total / 1000)) : 0,
    frameMs: { p50: q(iv, 50), p95: q(iv, 95), p99: q(iv, 99), max: r1(n ? iv[n - 1] : NaN) },
    pctOver33: n ? r2((over / n) * 100) : 0,
    pctOver50: n ? r2((over50 / n) * 100) : 0,
    cpuMs: { p50: q(cpu, 50), p95: q(cpu, 95) },
    gpuMs: g.length ? { p50: q(g, 50), p95: q(g, 95), samples: g.length } : null,
    scale: { mean: n ? r2(scaleSum / n) : null, min: n ? r2(scaleMin) : null, hist },
    detail: { mean: n ? r2(detailSum / n) : null, min: n ? r2(detailMin) : null },
    draws: { mean: n ? Math.round(drawSum / n) : 0, max: drawMax },
    triangles: { mean: n ? Math.round(triSum / n) : 0, max: triMax },
  };
}

/** Overall frame-time figures of a whole bench: intervalLists = the frame intervals (ms) of every map. */
export function summarizeIntervals(intervalLists, { target = 1000 / 30, vsync = 1000 / 60 } = {}) {
  const iv = Float64Array.from(intervalLists.flat().filter(Number.isFinite)).sort();
  const n = iv.length;
  const late = target + vsync / 2;
  let over = 0, over50 = 0, total = 0;
  for (const v of iv) {
    if (v > late) over++;
    if (v > 50) over50++;
    total += v;
  }
  const q = (p) => r1(percentileSorted(iv, p));
  return {
    frames: n,
    fps: n && total > 0 ? r1(n / (total / 1000)) : 0,
    frameMs: { p50: q(50), p95: q(95), p99: q(99), max: r1(n ? iv[n - 1] : NaN) },
    pctOver33: n ? r2((over / n) * 100) : 0,
    pctOver50: n ? r2((over50 / n) * 100) : 0,
  };
}

// ------------------------------------------------------------------ reload hand-off (window.name)

const KEY = 'openmap';

/**
 * Reads our hand-off from a window.name value: { state, host }. state = what writeSession stored (null if
 * none); host = the frame's own name, to put back right away (the host page may use window.name).
 */
export function readSession(name) {
  if (typeof name !== 'string' || !name) return { state: null, host: '' };
  let v = null;
  try { v = JSON.parse(name); } catch { return { state: null, host: name }; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { state: null, host: name };
  if (v[KEY] && typeof v[KEY] === 'object') return { state: v[KEY], host: typeof v.openmapHost === 'string' ? v.openmapHost : '' };
  if (typeof v.openmapMap === 'string') return { state: { map: v.openmapMap, at: v.at }, host: '' }; // older pages
  return { state: null, host: name };
}

/**
 * window.name value that carries `state` over a reload. The frame's own name (host) is kept: if it is a
 * JSON object its fields stay readable at the top level, and readSession() returns it unchanged.
 */
export function writeSession(host, state) {
  let base = {};
  if (host) {
    try {
      const h = JSON.parse(host);
      if (h && typeof h === 'object' && !Array.isArray(h)) base = h;
    } catch { /* a plain string: kept in openmapHost only */ }
  }
  return JSON.stringify({ ...base, [KEY]: state, openmapHost: host || '' });
}
