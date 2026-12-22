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
  scaleMin: 0.8, // render scale range (x CSS pixels)
  scaleMax: 2,
  scaleStart: 1.6,
  maxPixels: 3e6, // tablets: many CSS pixels, the same kind of GPU
  detailMin: 0.6, // geometry knob floor, used once the scale is at its floor
  shadowFar: 320, // m, as 'low'; x0.75 at the detail floor
  vfov: 70, // portrait vertical FOV (deg)
  hfovMax: 80, // landscape: horizontal FOV limit (deg)
});

/**
 * Computers: 60 fps with dynamic resolution. The render scale runs between half (never below 0.75) and the full
 * pixel ratio of the level; the controller gets the budgets of a 16.7 ms frame.
 */
export const DESKTOP = Object.freeze({
  fps: 60,
  start: 0.8, // share of the full pixel ratio a page begins with
  drs: Object.freeze({ budget: 15, severe: 21, room: 13.5, idle: 7, real: true, maxStep: 0.3 }),
});

/** Range of the render scale: level, full pixel ratio, CSS pixels of the view. 'ultra' always draws every pixel. */
export function scaleRange(level, ratio, css = 0) {
  if (level === 'mobile') {
    const max = Math.min(MOBILE.scaleMax, Math.max(1, ratio), css ? Math.sqrt(MOBILE.maxPixels / css) : Infinity);
    return { min: Math.min(MOBILE.scaleMin, max), max: Math.floor(max * 100) / 100 };
  }
  return { min: level === 'ultra' ? ratio : Math.min(ratio, Math.max(0.75, ratio / 2)), max: ratio };
}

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

const SLOWEST_REFRESH = 1000 / 50; // ms

/** Refreshes per rendered frame: rather a little faster than the target than clearly slower (60 fps at 90 Hz: 1). */
const refreshesPerFrame = (fps, period) => Math.max(1, Math.floor(1000 / fps / period + 0.4));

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
    this.every = refreshesPerFrame(fps, this.period);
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

  /**
   * Refresh period for deadlines (ms). When every frame keeps the page busy past several refreshes no short
   * gap is left and `period` grows to the frame time; no display is that slow, so it counts as 50 Hz at most.
   */
  get refresh() {
    return Math.min(this.period, SLOWEST_REFRESH);
  }

  /** Whether `period` can be a display's refresh period (see refresh). */
  get measured() {
    return this._n >= 4 && this.period <= SLOWEST_REFRESH * 1.05;
  }

  /** A rendered frame that came later than this after the previous one (ms) missed its slot. */
  get deadline() {
    return Math.max(this.enabled ? 1000 / this.fps : 0, this.every * this.refresh) + this.refresh / 2;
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
    this.every = refreshesPerFrame(this.fps, min);
  }
}

// ------------------------------------------------------------------ automatic desktop level

/**
 * Automatic quality of the desktop levels, on top of the dynamic resolution. push() takes every rendered frame:
 * its interval, the GPU time when known (ms), and whether the resolution controller is at its floor or its ceiling.
 * Down when 3 s in a row stay below ~50 fps although the resolution and the detail are at their floor and the
 * machine is really busy (a page held at 30 fps by the browser is left alone). Up, at most to 'high', when full
 * resolution leaves more than half of the GPU time free; never again after a step down.
 */
export class AutoLevel {
  constructor(level = 'medium', { slow = 20, gpuRoom = 6, window = 3000, top = 'high' } = {}) {
    Object.assign(this, { level, slow, gpuRoom, window, top });
    this.steppedDown = false;
    this._wait = 0;
    this._reset();
  }
  _reset() { this._sum = 0; this._n = 0; this._worst = 0; this._floor = this._ceiling = true; }
  /** Ignore the next ms milliseconds (loading, a teleport, a level change). */
  hold(ms) {
    this._wait = Math.max(this._wait, ms);
    this._reset();
  }
  push(interval, { gpu = null, busy = true, floor = true, ceiling = true } = {}) {
    if (!(interval > 0)) return null;
    if (this._wait > 0) { this._wait -= interval; return null; }
    this._sum += interval;
    this._n++;
    this._worst = Math.max(this._worst, interval);
    this._floor &&= floor;
    this._ceiling &&= ceiling;
    if (this._sum < this.window || this._n < 3) return null;
    // One hitch (a shader compile, a garbage collection) is not a slow machine.
    const mean = this._n >= 10 ? (this._sum - this._worst) / (this._n - 1) : this._sum / this._n;
    const atFloor = this._floor, atCeiling = this._ceiling;
    this._reset();
    const i = DESKTOP_LEVELS.indexOf(this.level);
    if (mean > this.slow && atFloor && busy && i > 0) {
      this.steppedDown = true;
      this.level = DESKTOP_LEVELS[i - 1];
    } else if (mean < this.slow && atCeiling && !this.steppedDown && i < DESKTOP_LEVELS.indexOf(this.top) && gpu !== null && gpu <= this.gpuRoom) {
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
  bigStep: 0.3, // step on a severe overload, up to maxStep when the GPU time asks for it
  maxStep: 0.5,
  detailMin: MOBILE.detailMin,
  detailStep: 0.1,
  budget: 30, // ms: a p90 frame cost above this (or missed frames) steps down
  severe: 37.5, // ms: ... by the big step
  room: 29, // ms: a step up is tried when the cost expected after it stays below this
  fixed: 0.3, // share of the cost that is assumed not to change with the scale / detail
  idle: 18, // ms: a GPU that is done before this is not what makes a frame late
  evalEvery: 500, // ms between decisions
  downWindow: 1000, // ms of samples a down decision looks at
  upWindow: 3000, // ms of good samples needed for a step up
  minGap: 2000, // ms between two changes (a failed step up is taken back after downWindow)
  real: false, // late frames count only when the CPU or the GPU was busy (computers: browsers may hold a page at 30 fps)
  missLimit: 2, // missed frames in the down window that count as an overload (4 = severe)
  trial: 4000, // ms after a step up in which an overload means that the step failed
  retry: 60000, // ms before a value that failed is tried again, doubling up to retryMax
  retryMax: 600000,
  probe: 1500, // ms of frames compared before and after a step that finds out whether a knob helps the CPU
  settle: 150, // ms after such a step that are left out (new buffers, shadow maps)
  gain: 0.05, // share of the CPU time that a knob has to bring between its value and its floor
  changed: 0.06, // a CPU time this far from the one at the verdict: another load, so the verdict may be wrong
});

/**
 * Dynamic-resolution controller. Feed it one sample per rendered frame (CPU ms of the frame and whether it
 * missed its deadline) plus GPU-busy samples when they arrive; update(t) returns a new { scale, detail }
 * when it decides to change something.
 *
 * Down: an overloaded GPU lowers the render scale to its floor first, then the geometry detail. When only the
 * CPU is over the budget fewer pixels should not help: the detail goes first, then the scale once as a test
 * (drivers can hide GPU work in CPU time). A knob at its floor with the CPU still over the budget is put back in
 * one step: when that costs no CPU time the knob is useless and stays there. Only the frames around that one step
 * are compared, so a load that rises or falls meanwhile is not taken for the effect of the knob. A verdict lasts
 * a minute, then two, four ... ten; "useless" ends early when the CPU has room again or its load has changed.
 * Up: detail back first, then the scale (up to `max`), as long as the next step is expected to fit. Fences tell
 * the GPU time only to within a refresh, so some steps up are tries; one that fails is taken back exactly and
 * its value is left alone for a minute, then two, four ... ten. That is what makes the controller settle.
 */
export class DrsController {
  constructor(options = {}) {
    this.o = { ...DRS_DEFAULTS, ...options };
    this.max = this.o.max; // may be lowered (e.g. to the device pixel ratio)
    this.scale = this.o.start;
    this.detail = 1;
    this.enabled = true;
    this.reason = '';
    this._frames = new SampleRing(1024); // t, cost, missed, missed although the frame before it was cheap for the CPU
    this._gpu = new SampleRing(1024); // t (frame timestamp), ms, least ms
    this._tmp = [];
    this._stats = { n: 0, cpu: NaN, gpu: NaN, gpuLeast: NaN, misses: 0 };
    this._lastEval = -Infinity;
    this._lastChange = -Infinity;
    this._holdUntil = -Infinity;
    this._start = null; // first sample: decisions need history from here on
    this._lastCpu = 0;
    this._trial = null; // the last step up: { t, scale, detail } before it
    this._failed = { scale: [], detail: [] }; // values that did not work: { value, t, until, wait }
    this._cpuFrom = null; // scale before it was lowered for the CPU's sake
    this._verdict = { scale: null, detail: null }; // does it help the CPU? { helps, cpu, t, until, wait }
    this._probe = null; // step being judged: { t, knob, value (before it), cpu (before it) }
  }

  /** Ignore everything until t + ms (loading hitches, teleports, resizes). */
  hold(t, ms) {
    this._holdUntil = Math.max(this._holdUntil, t + ms);
  }

  /** Another view or window size: what failed before may work now. (_cpuFrom stays: the scale is still down.) */
  forget() {
    this._failed.scale.length = this._failed.detail.length = 0;
    this._trial = null;
    this._probe = null;
    this._verdict.scale = this._verdict.detail = null;
  }

  /** One rendered frame at time t (ms): cpu = JS ms of the frame, missed = it came later than the paced interval. */
  pushFrame(t, cpu, missed = false) {
    if (this._start === null) this._start = t;
    const cost = Number.isFinite(cpu) ? cpu : 0;
    this._frames.push(t, cost, missed ? 1 : 0, missed && this._lastCpu <= this.o.budget ? 1 : 0);
    this._lastCpu = cost;
  }

  /** GPU-busy ms of the frame rendered at time t (frame timestamp, not arrival time); least = its lower bound. */
  pushGpu(t, ms, least = ms) {
    if (Number.isFinite(ms)) this._gpu.push(t, ms, least);
  }

  /** Another range of scales (another level or window): the scale keeps its place in it. */
  range({ min, max }) {
    if (min === this.o.min && max === this.max) return;
    const full = this.scale >= this.max - 1e-6;
    this.o.min = min;
    this.max = max;
    this.scale = full ? max : r2(Math.min(max, Math.max(min, this.scale)));
    this._cpuFrom = null;
    this.forget();
  }

  /** At the bottom: neither pixels nor detail are left to give. */
  get atFloor() { return this.scale <= this.o.min + 1e-6 && this.detail <= this.o.detailMin + 1e-6; }
  get atCeiling() { return this.scale >= this.max - 1e-6 && this.detail >= 1; }

  /** Set scale / detail from outside (debug); samples so far are dropped. */
  set(scale, detail = this.detail, t = -Infinity) {
    this.scale = scale;
    this.detail = detail;
    this._lastChange = t;
    this._frames.clear();
    this._gpu.clear();
    this._cpuFrom = null;
    this.forget();
  }

  /**
   * Statistics of the samples in [from, now]: { n, cpu, gpu (p90, ms; gpu NaN without samples), gpuLeast (p90 of
   * the lower bounds), misses }. A late frame after a CPU hitch (streaming, garbage collection) is not counted as
   * long as GPU samples show that the GPU is idle. The object is reused.
   */
  stats(from) {
    const s = this._stats;
    const cost = this._frames.sorted(from, 'a', this._tmp);
    s.n = cost.length;
    s.cpu = percentileSorted(cost, 90);
    s.gpu = percentileSorted(this._gpu.sorted(from, 'a', this._tmp), 90);
    s.gpuLeast = percentileSorted(this._gpu.sorted(from, 'b', this._tmp), 90);
    const field = s.gpuLeast < this.o.idle ? 'c' : 'b';
    s.misses = 0;
    for (const m of this._frames.sorted(from, field, this._tmp)) s.misses += m;
    if (this.o.real && s.gpuLeast < this.o.idle && s.cpu < this.o.idle) s.misses = 0;
    return s;
  }

  /** Typical CPU ms of the frames since `from`: the mean without the slowest tenth (hitches). */
  _cpu(from) {
    const cost = this._frames.sorted(from, 'a', this._tmp), n = Math.ceil(cost.length * 0.9);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += cost[i];
    return sum / n;
  }

  /** Decide (at most every evalEvery ms). Returns { scale, detail, reason } after a change, else null. */
  update(t) {
    const o = this.o;
    if (!this.enabled || t - this._lastEval < o.evalEvery) return null;
    this._lastEval = t;
    if (t < this._holdUntil || this._start === null) return null;
    const since = Math.max(this._lastChange, this._holdUntil, this._start);
    if (this._probe) {
      if (this._probe.t > this._holdUntil) return this._judge(t);
      this._probe = null; // interrupted
    }
    const trial = this._trial && t - this._trial.t < o.trial ? this._trial : null;

    // Overload: step down.
    const s = this.stats(Math.max(since, t - o.downWindow));
    const enough = s.n >= 3 || (s.n >= 1 && t - since >= o.downWindow);
    if (enough && this._over(s)) {
      // A step up that did not work is taken back after one window; every other change waits minGap.
      return t - this._lastChange >= (trial ? o.downWindow : o.minGap) ? this._down(t, s, trial, since) : null;
    }
    if (t - since < Math.max(o.upWindow, o.minGap)) return null;
    return this._up(t, this.stats(Math.max(since, t - o.upWindow)));
  }

  /** Overloaded? A fence that may have finished in time counts only when a frame was late as well. */
  _over(s) {
    const { budget, missLimit } = this.o;
    return s.cpu > budget || s.gpuLeast > budget || (s.gpu > budget && s.misses > 0) || s.misses >= missLimit;
  }

  _down(t, s, trial, since) {
    const o = this.o, { scale, detail } = this;
    const severe = Math.max(s.cpu, Number.isFinite(s.gpuLeast) ? s.gpuLeast : 0) > o.severe || s.misses >= o.missLimit * 2;
    let reason = severe ? 'down-severe' : 'down';
    if (trial) {
      this.scale = trial.scale;
      this.detail = trial.detail;
      reason = 'back';
    } else if (s.cpu > o.budget && (s.gpuLeast < o.idle || s.gpu < o.room)) {
      this._cpuDown(t, severe, since);
      reason = 'cpu';
    } else if (scale > o.min + 1e-6) this.scale = r2(Math.max(o.min, scale - (severe ? this._severeStep(s) : o.step)));
    else this.detail = r2(Math.max(o.detailMin, detail - (severe ? 2 : 1) * o.detailStep));
    if (this._probe) return this._changed(t, reason); // no failure yet, only a question
    if (this.scale === scale && this.detail === detail) return null;
    if (this.scale < scale) this._fail(t, 'scale', scale, !!trial);
    if (this.detail < detail) this._fail(t, 'detail', detail, !!trial);
    this._trial = null;
    return this._changed(t, reason);
  }

  /** Straight to the scale that should fit, in whole steps, instead of two seconds of late frames per step. */
  _severeStep(s) {
    const o = this.o, share = (o.room / s.gpuLeast - o.fixed) / (1 - o.fixed); // of the pixels
    if (!(s.gpuLeast > o.budget)) return o.bigStep;
    const step = Math.ceil((this.scale * (1 - Math.sqrt(Math.max(0, share)))) / o.step - 1e-6) * o.step;
    return Math.min(o.maxStep, Math.max(o.bigStep, step));
  }

  /** The CPU is over the budget and the GPU, as far as is known, is not. */
  _cpuDown(t, severe, since) {
    const o = this.o, cpu = this._cpu(Math.max(since, t - o.upWindow));
    for (const knob of ['detail', 'scale']) {
      const value = this[knob], floor = knob === 'detail' ? o.detailMin : o.min, v = this._verdict[knob];
      const from = knob === 'detail' ? 1 : this._cpuFrom;
      const open = !v || t >= v.until || (!v.helps && t - v.t >= v.wait / 4 && Math.abs(cpu / v.cpu - 1) > o.changed);
      if (value > floor + 1e-6) {
        if (v && !v.helps && !open) continue;
        if (knob === 'scale') this._cpuFrom = value;
        if (knob === 'detail' && (!v || v.helps)) this[knob] = r2(Math.max(floor, value - (severe ? 2 : 1) * o.detailStep));
        else this._try(t, knob, floor);
        return;
      }
      if (open && from !== null) {
        this._try(t, knob, from);
        return;
      }
    }
  }

  /** Move a knob to see what that does to the CPU time. */
  _try(t, knob, value) {
    this._probe = { t, knob, value: this[knob], cpu: this._cpu(Math.max(this._lastChange, this._holdUntil, t - this.o.probe)) };
    this[knob] = value;
  }

  /** The end of a probe: compare the CPU time right before and right after the step. */
  _judge(t) {
    const o = this.o, { t: at, knob, value, cpu } = this._probe;
    if (t - at < o.settle + o.probe) return null;
    const now = this._cpu(at + o.settle), lowered = this[knob] < value;
    this._probe = null;
    if (!Number.isFinite(now)) return null;
    if (lowered) {
      // Only the step back up is judged: on the way down a load that falls by itself would pass for the knob's effect,
      // and a rising one would hide it.
      this._try(t, knob, value);
      return this._changed(t, 'probe');
    }
    const helps = now - cpu > o.gain * now;
    const old = this._verdict[knob];
    const wait = old && old.helps === helps && t - old.t < old.wait * 2 ? Math.min(o.retryMax, old.wait * 2) : o.retry;
    this._verdict[knob] = { helps, cpu: now, t, until: t + wait, wait };
    if (!helps) return null;
    this._fail(t, knob, this[knob], false);
    this[knob] = value;
    return this._changed(t, 'cpu');
  }

  /** Remember a value that was too much. Outside a trial (another view, a walk) only when it happens again soon. */
  _fail(t, knob, value, sure) {
    const list = this._failed[knob], old = list.find((f) => Math.abs(f.value - value) < 1e-6);
    if (!old) {
      const wait = sure ? this.o.retry : 0;
      list.push({ value, t, until: t + wait, wait });
      return;
    }
    if (sure || t - old.t < Math.max(this.o.retry, old.wait) * 2) old.wait = Math.min(this.o.retryMax, Math.max(this.o.retry, old.wait * 2));
    else old.wait = 0;
    old.t = t;
    old.until = t + old.wait;
  }

  _blocked(t, knob, value) {
    for (const f of this._failed[knob]) if (value >= f.value - 1e-6 && t < f.until) return true;
    return false;
  }

  /** Is a cost expected to stay below `room` when the pixels / objects grow by `ratio`? */
  _fits(cost, ratio) {
    return !(cost * (this.o.fixed + (1 - this.o.fixed) * ratio) >= this.o.room);
  }

  _up(t, s) {
    const o = this.o;
    if (s.n < 3 || s.misses) return null;
    const timed = Number.isFinite(s.gpu);
    const gpu = timed ? (s.gpu + s.gpuLeast) / 2 : 0; // fences: optimistic, a wrong guess is taken back
    const detail = r2(Math.min(1, this.detail + o.detailStep));
    const scale = r2(Math.min(this.max, this.scale + o.step));
    const before = { t, scale: this.scale, detail: this.detail };
    const more = detail / this.detail, pixels = (scale / this.scale) ** 2;
    if (detail > this.detail + 1e-6 && this._fits(s.cpu, more) && this._fits(gpu, more) && !this._blocked(t, 'detail', detail)) {
      this.detail = detail;
    } else if (scale > this.scale + 1e-6 && (timed || (this.detail === 1 && this._fits(s.cpu, pixels)))
      && this._fits(gpu, pixels) && !this._blocked(t, 'scale', scale)) {
      this.scale = scale;
    } else return null;
    this._trial = before;
    if (this.scale > before.scale) this._cpuFrom = null;
    return this._changed(t, 'up');
  }

  _changed(t, reason) {
    this._lastChange = t;
    this.reason = reason;
    return { scale: this.scale, detail: this.detail, reason };
  }
}

// ------------------------------------------------------------------ GPU timing

const STUCK = 3000; // ms

/**
 * GPU-busy time per frame. With EXT_disjoint_timer_query_webgl2 (rare on phones): the GPU time of the
 * frame. Otherwise a fence after each frame, polled on every animation frame: completion is known to
 * within one refresh, and the sample is the midpoint estimate (submit -> completion) plus its lower bound.
 *
 *   timer.begin(t); renderer.render(...); timer.end(t);   // t = the frame's rAF timestamp
 *   timer.poll((t, ms, least) => ...);                   // every rAF callback, rendered or not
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
    this._active = { q, t, at: this.now() };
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
      if (sync) this._pending.push({ sync, t, at: this.now() });
    }
  }

  /** Report finished frames: onSample(frameTimestamp, gpuMs, leastMs). Call on every animation frame. */
  poll(onSample) {
    const gl = this.gl, now = this.now();
    const p = this._pending;
    // A query or fence that never finishes (lost context, driver) must not block the ones behind it.
    while (p.length && now - p[0].at > STUCK) this._drop(p.shift());
    if (this.mode === 'timer') {
      const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
      while (p.length && gl.getQueryParameter(p[0].q, gl.QUERY_RESULT_AVAILABLE)) {
        const { q, t } = p.shift();
        const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
        gl.deleteQuery(q);
        if (!disjoint) onSample(t, ns / 1e6, ns / 1e6);
      }
    } else if (this.mode === 'fence') {
      while (p.length && gl.getSyncParameter(p[0].sync, gl.SYNC_STATUS) === gl.SIGNALED) {
        const { sync, t, at: submit } = p.shift();
        gl.deleteSync(sync);
        // Done somewhere between the previous poll (or the submission) and now.
        const lo = Math.max(submit, this._lastPoll);
        onSample(t, Math.max(0, (lo + now) / 2 - submit), lo - submit);
      }
    }
    this._lastPoll = now;
  }

  _drop({ q, sync }) {
    if (q) this.gl.deleteQuery(q);
    if (sync) this.gl.deleteSync(sync);
  }

  dispose() {
    const gl = this.gl;
    for (const x of this._pending) this._drop(x);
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
 * Clock of a bench run. A gap without frames that the page did not cause itself (the screen went off, the app
 * was in the background) is taken out of the run and counted, so every part of the route is still measured.
 */
export class BenchClock {
  constructor({ settle = 2000, gap = 1000 } = {}) {
    this.gap = gap;
    this.settle = settle;
    this.interruptions = 0;
    this._start = null;
    this._last = null;
    this._usual = 0; // recent interval between frames (ms)
  }
  /** Next frame at time t (ms); busy = JS ms of the previous one. True after an interruption. */
  step(t, busy = 0) {
    const gap = this._last === null ? 0 : t - this._last;
    this._last = t;
    if (this._start === null) this._start = t + this.settle;
    // A machine that is slow all the time, or one long frame, is part of the measurement.
    if (gap > this.gap && gap > this._usual * 4 && busy < gap / 2) {
      this._start += gap;
      this._usual = this._usual ? this._usual * 1.5 : this.gap; // should every frame be like this, it is not a gap
      this.interruptions++;
      return true;
    }
    if (gap > 0) this._usual = this._usual ? this._usual + (gap - this._usual) * 0.2 : gap;
    return false;
  }
  /** Seconds into the run (negative while the page settles). */
  get seconds() { return this._start === null ? -this.settle / 1000 : (this._last - this._start) / 1000; }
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

/**
 * Overall frame-time figures of a whole bench: intervalLists = the frame intervals (ms) of every map,
 * vsync = the refresh period, one number or one per map (each map is a page load that measures its own).
 */
export function summarizeIntervals(intervalLists, { target = 1000 / 30, vsync = 1000 / 60 } = {}) {
  const lists = intervalLists.map((list) => list.filter(Number.isFinite));
  const iv = Float64Array.from(lists.flat()).sort();
  const n = iv.length;
  let over = 0, over50 = 0, total = 0;
  lists.forEach((list, i) => {
    const late = target + ((Array.isArray(vsync) ? vsync[i] : vsync) ?? 1000 / 60) / 2;
    for (const v of list) {
      if (v > late) over++;
      if (v > 50) over50++;
      total += v;
    }
  });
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
 * Was a hand-off written at most `limit` ms before this page load began? now = Date.now(), loading = ms since the
 * navigation (performance.now()): a slow download of the page's own files does not count.
 */
export const isFresh = (state, limit, now, loading) => !!state && now - loading - state.at < limit;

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
