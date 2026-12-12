// Grass tile builder, shared by the main thread and a Web Worker.
//
// grassKernel() builds the blades of one tile from a request prepared by grassFields.js (the terrain
// heights and material layers around the tile plus a per-node wet threshold). It reproduces the original
// per-blade code exactly: the same seeded random stream (mulberry32 seeded by FNV-1a, as in
// src/modeler/math.js), the same Terrain#grassAt / heightAt / normalAt arithmetic, the same patch noise
// (Noise#fbm, 2 octaves) and the same shuffle, so a tile is bit-identical whichever thread builds it.
//
// The kernel is stringified (Function.prototype.toString) into the source of a classic worker made from a
// blob: URL - the packaged explorer is one inline bundle, so there is no separate worker file to load. It
// must therefore stay self-contained: no imports, nothing from the module scope, plain ES2020.
//
// grassWorker() returns the shared worker client (one per page) or null when workers are unavailable
// (Node, no Blob URLs) or the worker cannot start (CSP); callers then build on the main thread.

/* eslint-disable no-bitwise */
export function grassKernel() {
  'use strict';

  // ---------------------------------------------------------------- seeded random (math.js rng)
  function hashString(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  // Hot loops below never pass or return a double through a call that the JIT might not inline (that
  // would box it on the heap: megabytes of garbage per tile). Helpers read and write scratch typed arrays.

  /** mulberry32: n draws into out[0..n) from the state in S[0] (math.js rng advances it by 0x6d2b79f5). */
  function draws(S, out, n) {
    let a = S[0];
    for (let q = 0; q < n; q++) {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      out[q] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    S[0] = a;
  }

  // ---------------------------------------------------------------- Perlin noise (math.js Noise)
  // Noise's grad3(h, x, y, z) = (+-u) + (+-v) with u, v two different axes picked by h & 15: as a table of
  // per-axis signs (-1, 0, 1) it needs no unpredictable branches. GX * x + GY * y + GZ * z sums the same two
  // terms (exactly; the zero term can only flip the sign of a zero result, which never reaches a blade).
  const GX = new Float64Array(256), GY = new Float64Array(256), GZ = new Float64Array(256);
  for (let h = 0; h < 256; h++) {
    const g = h & 15, su = (g & 1) === 0 ? 1 : -1, sv = (g & 2) === 0 ? 1 : -1;
    const u = g < 8 ? 0 : 1, v = g < 4 ? 1 : g === 12 || g === 14 ? 0 : 2;
    GX[h] = (u === 0 ? su : 0) + (v === 0 ? sv : 0);
    GY[h] = (u === 1 ? su : 0) + (v === 1 ? sv : 0);
    GZ[h] = v === 2 ? sv : 0;
  }
  // Patch noise state: [ox, oy, wz, x, y, result]; zr / zr1 of the constant third coordinate are folded
  // into GZ0 = GZ * zr and GZ1 = GZ * zr1.
  const NS = new Float64Array(6);
  let GZ0 = null, GZ1 = null, gzFor = NaN;

  /**
   * Noise#fbm(x, y, 0, { octaves: 2 }) for (NS[3], NS[4]) into NS[5]: Noise#noise3 per octave, whose third
   * coordinate is always 0 (0 + oz), so its floor, fraction and fade are the constants Z, zr, zr1 and wz.
   */
  function patchNoise(p, Z) {
    const ox = NS[0], oy = NS[1], wz = NS[2];
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let oc = 0; oc < 2; oc++) {
      let x = NS[3] * freq, y = NS[4] * freq;
      x += ox;
      y += oy;
      const xf = Math.floor(x), yf = Math.floor(y);
      const X = xf & 255, Y = yf & 255;
      x -= xf; y -= yf;
      const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10);
      const x1 = x - 1, y1 = y - 1;
      const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z;
      const B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z;
      let h = p[AA];
      const g000 = GX[h] * x + GY[h] * y + GZ0[h];
      h = p[BA];
      const g100 = GX[h] * x1 + GY[h] * y + GZ0[h];
      h = p[AB];
      const g010 = GX[h] * x + GY[h] * y1 + GZ0[h];
      h = p[BB];
      const g110 = GX[h] * x1 + GY[h] * y1 + GZ0[h];
      h = p[AA + 1];
      const g001 = GX[h] * x + GY[h] * y + GZ1[h];
      h = p[BA + 1];
      const g101 = GX[h] * x1 + GY[h] * y + GZ1[h];
      h = p[AB + 1];
      const g011 = GX[h] * x + GY[h] * y1 + GZ1[h];
      h = p[BB + 1];
      const g111 = GX[h] * x1 + GY[h] * y1 + GZ1[h];
      // lerp(a, b, t) = a + (b - a) * t
      const l00 = g000 + (g100 - g000) * u, l10 = g010 + (g110 - g010) * u;
      const l01 = g001 + (g101 - g001) * u, l11 = g011 + (g111 - g011) * u;
      const m0 = l00 + (l10 - l00) * v, m1 = l01 + (l11 - l01) * v;
      sum += amp * (m0 + (m1 - m0) * wz);
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    NS[5] = sum / norm;
  }

  // ---------------------------------------------------------------- scratch (grows, reused)
  let sBlades = null, sIdx = null;
  function scratch(cap) {
    if (!sBlades || sIdx.length < cap) {
      sBlades = new Float32Array(cap * 9); // blades are stored as float32 in the end anyway
      sIdx = new Int32Array(cap);
    }
  }
  const RS = new Int32Array(1), RD = new Float64Array(7);

  // Request layout (see grassFields.js): one ArrayBuffer of n = w * h terrain nodes,
  //   [ T: Float64 x n | H, G, D, S, R, N: Float32 x n each ]
  // T = wet threshold per node (a blade is wet when its height < T; only when flags & 1),
  // H = heights, G = grass layer, D / S / R / N = dirt / sand / rock / snow layers (when flags & 2/4/8/16).
  const F_WET = 1, F_DIRT = 2, F_SAND = 4, F_ROCK = 8, F_SNOW = 16;

  /**
   * Blades of one tile. q: { seed, tx, tz, tile, density, height, width, half, cell, res, rockSlope,
   * i0, j0, w, h, flags, buf }, N: { perm, ox, oy, oz }. Returns { count, minY, maxY, out } where out is a
   * Float32Array of count * 9 floats: iPos (3 x count) | iData (4 x count) | iNrm (2 x count).
   * Every expression keeps the operation order of the Terrain / Noise / Grass code it replaces:
   * bilinear samples are A[k] * (1 - u) * (1 - v) + A[k + 1] * u * (1 - v) + A[k + w] * (1 - u) * v +
   * A[k + w + 1] * u * v (Terrain#heightAt / layerAt) and grid positions clamp((c + half) / cell, 0, res - 1.0001).
   */
  function buildTile(q, N) {
    const size = q.tile, half = q.half, cell = q.cell, maxF = q.res - 1.0001;
    const i0 = q.i0, j0 = q.j0, w = q.w, n = q.w * q.h, flags = q.flags;
    const buf = q.buf;
    const T = flags & F_WET ? new Float64Array(buf, 0, n) : null;
    const H = new Float32Array(buf, 8 * n, n);
    const G = new Float32Array(buf, 12 * n, n);
    const D = flags & F_DIRT ? new Float32Array(buf, 16 * n, n) : null;
    const S = flags & F_SAND ? new Float32Array(buf, 20 * n, n) : null;
    const R = flags & F_ROCK ? new Float32Array(buf, 24 * n, n) : null;
    const W = flags & F_SNOW ? new Float32Array(buf, 28 * n, n) : null;

    const x0 = q.tx * size, z0 = q.tz * size;
    const perSide = Math.ceil(size * Math.sqrt(q.density));
    const step = size / perSide;
    RS[0] = hashString(q.seed + q.tx + ':' + q.tz) || 1;
    const hb = half - 0.5; // Terrain#inBounds(x, z, 0.5)
    const e = cell, e2 = 2 * e;
    const sa = q.rockSlope - 10, sb = q.rockSlope - 2;
    // Slopes clearly below sa leave the grass weight untouched (smoothstep = 0): skip atan / hypot there.
    const tq = sa > 0 && sa < 89 ? Math.tan((sa * Math.PI) / 180) * (1 - 1e-6) : -1;
    const slopeQ = tq > 0 ? tq * tq : -1;
    const RAD2DEG = 180 / Math.PI;
    const height = q.height, width = q.width;
    const p = N.perm;
    const zz = 0 + N.oz, zf = Math.floor(zz), Z = zf & 255, zr = zz - zf, zr1 = zr - 1;
    if (gzFor !== zr) {
      GZ0 = new Float64Array(256);
      GZ1 = new Float64Array(256);
      for (let h = 0; h < 256; h++) { GZ0[h] = GZ[h] * zr; GZ1[h] = GZ[h] * zr1; }
      gzFor = zr;
    }
    NS[0] = N.ox; NS[1] = N.oy; NS[2] = zr * zr * zr * (zr * (zr * 6 - 15) + 10);

    scratch(perSide * perSide);
    const out9 = sBlades, rd = RD;
    let count = 0, minY = Infinity, maxY = -Infinity;
    for (let jj = 0; jj < perSide; jj++) {
      for (let ii = 0; ii < perSide; ii++) {
        draws(RS, rd, 7);
        const x = x0 + (ii + rd[0]) * step, z = z0 + (jj + rd[1]) * step;
        const keep = rd[2];
        if (!(x >= -hb && x <= hb && z >= -hb && z <= hb)) continue;
        // Terrain#grassAt. Every factor is in [0, 1], so g only shrinks: stop as soon as the blade is lost.
        const fxr = (x + half) / cell, fzr = (z + half) / cell;
        const fx = fxr < 0 ? 0 : fxr > maxF ? maxF : fxr;
        const fz = fzr < 0 ? 0 : fzr > maxF ? maxF : fzr;
        const ci = fx | 0, cj = fz | 0, u = fx - ci, v = fz - cj;
        const row = (cj - j0) * w - i0, k = row + ci;
        let g = G[k] * (1 - u) * (1 - v) + G[k + 1] * u * (1 - v) + G[k + w] * (1 - u) * v + G[k + w + 1] * u * v;
        if (g <= 0 || g <= 0.02 || keep > g) continue;
        if (D !== null) {
          const m = (D[k] * (1 - u) * (1 - v) + D[k + 1] * u * (1 - v) + D[k + w] * (1 - u) * v + D[k + w + 1] * u * v) * 1.6;
          g *= 1 - (m < 0 ? 0 : m > 1 ? 1 : m);
          if (g <= 0.02 || keep > g) continue;
        }
        if (S !== null) {
          const m = (S[k] * (1 - u) * (1 - v) + S[k + 1] * u * (1 - v) + S[k + w] * (1 - u) * v + S[k + w + 1] * u * v) * 1.6;
          g *= 1 - (m < 0 ? 0 : m > 1 ? 1 : m);
          if (g <= 0.02 || keep > g) continue;
        }
        if (R !== null) {
          const m = (R[k] * (1 - u) * (1 - v) + R[k + 1] * u * (1 - v) + R[k + w] * (1 - u) * v + R[k + w + 1] * u * v) * 1.6;
          g *= 1 - (m < 0 ? 0 : m > 1 ? 1 : m);
          if (g <= 0.02 || keep > g) continue;
        }
        if (W !== null) {
          const m = (W[k] * (1 - u) * (1 - v) + W[k + 1] * u * (1 - v) + W[k + w] * (1 - u) * v + W[k + w + 1] * u * v) * 1.6;
          g *= 1 - (m < 0 ? 0 : m > 1 ? 1 : m);
          if (g <= 0.02 || keep > g) continue;
        }
        // Terrain#slopeAt / normalAt sample heightAt(x +- e, z) and heightAt(x, z +- e): the unchanged
        // coordinate maps to the same grid position as the blade's own.
        let fa = (x + e + half) / cell, fb = (x - e + half) / cell, ga = (z + e + half) / cell, gb = (z - e + half) / cell;
        fa = fa < 0 ? 0 : fa > maxF ? maxF : fa;
        fb = fb < 0 ? 0 : fb > maxF ? maxF : fb;
        ga = ga < 0 ? 0 : ga > maxF ? maxF : ga;
        gb = gb < 0 ? 0 : gb > maxF ? maxF : gb;
        const ia = fa | 0, ib = fb | 0, ja = ga | 0, jb = gb | 0;
        const ua = fa - ia, ub = fb - ib, va = ga - ja, vb = gb - jb;
        let kk = row + ia;
        const hR = H[kk] * (1 - ua) * (1 - v) + H[kk + 1] * ua * (1 - v) + H[kk + w] * (1 - ua) * v + H[kk + w + 1] * ua * v;
        kk = row + ib;
        const hL = H[kk] * (1 - ub) * (1 - v) + H[kk + 1] * ub * (1 - v) + H[kk + w] * (1 - ub) * v + H[kk + w + 1] * ub * v;
        kk = (ja - j0) * w - i0 + ci;
        const hU = H[kk] * (1 - u) * (1 - va) + H[kk + 1] * u * (1 - va) + H[kk + w] * (1 - u) * va + H[kk + w + 1] * u * va;
        kk = (jb - j0) * w - i0 + ci;
        const hD = H[kk] * (1 - u) * (1 - vb) + H[kk + 1] * u * (1 - vb) + H[kk + w] * (1 - u) * vb + H[kk + w + 1] * u * vb;
        const dx = (hR - hL) / e2, dz = (hU - hD) / e2;
        if (!(dx * dx + dz * dz < slopeQ)) {
          const s = Math.atan(Math.hypot(dx, dz)) * RAD2DEG;
          let t = (s - sa) / (sb - sa);
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          g *= 1 - t * t * (3 - 2 * t);
          if (g <= 0.02 || keep > g) continue;
        }
        const y = H[k] * (1 - u) * (1 - v) + H[k + 1] * u * (1 - v) + H[k + w] * (1 - u) * v + H[k + w + 1] * u * v;
        // isWet(x, z): water level of the nearest node above the ground height (WorldMap#waterLevelAt).
        if (T !== null && y < T[(Math.round(fzr) - j0) * w + (Math.round(fxr) - i0)]) continue;
        // Patches of taller and shorter grass: Noise#fbm(x * 0.06, z * 0.06, 0, { octaves: 2 }).
        NS[3] = x * 0.06;
        NS[4] = z * 0.06;
        patchNoise(p, Z);
        const patch = 0.75 + 0.6 * (NS[5] * 0.5 + 0.5);
        const bh = height * patch * (0.65 + rd[4] * 0.7) * Math.min(1, 0.4 + g);
        // Terrain#normalAt (Vector3#normalize): only x and z are kept.
        const nx = hL - hR, ny = e2, nz = hD - hU;
        const inv = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        const o = count * 9;
        out9[o] = x; out9[o + 1] = y - 0.02; out9[o + 2] = z;
        out9[o + 3] = rd[3] * Math.PI * 2; out9[o + 4] = bh; out9[o + 5] = width * (0.75 + rd[5] * 0.6); out9[o + 6] = rd[6];
        out9[o + 7] = nx * inv; out9[o + 8] = nz * inv;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        count++;
      }
    }
    if (count === 0) return { count: 0, minY: 0, maxY: 0, out: null };
    // Shuffle so drawing only the first N instances thins the tile evenly (LOD): the same swaps as before,
    // applied to an index permutation and gathered once.
    const idx = sIdx;
    for (let i = 0; i < count; i++) idx[i] = i;
    for (let i = count - 1; i > 0; i--) {
      draws(RS, rd, 1);
      const j = Math.floor(rd[0] * (i + 1));
      const t = idx[i]; idx[i] = idx[j]; idx[j] = t;
    }
    const out = new Float32Array(count * 9);
    const pd = count * 3, pn = count * 7;
    for (let i = 0; i < count; i++) {
      const s = idx[i] * 9;
      out[i * 3] = out9[s]; out[i * 3 + 1] = out9[s + 1]; out[i * 3 + 2] = out9[s + 2];
      const d = pd + i * 4;
      out[d] = out9[s + 3]; out[d + 1] = out9[s + 4]; out[d + 2] = out9[s + 5]; out[d + 3] = out9[s + 6];
      out[pn + i * 2] = out9[s + 7]; out[pn + i * 2 + 1] = out9[s + 8];
    }
    return { count, minY, maxY, out };
  }

  /** Worker side of the protocol (see GrassWorkerClient). */
  function serve(scope) {
    const contexts = new Map();
    const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);
    scope.onmessage = (ev) => {
      const m = ev.data;
      if (!m) return;
      if (m.type === 'ctx') {
        contexts.set(m.id, { perm: m.perm, ox: m.ox, oy: m.oy, oz: m.oz });
        return;
      }
      if (m.type !== 'build') return;
      const t0 = now();
      try {
        const res = buildTile(m, contexts.get(m.ctx));
        const msg = { type: 'tile', id: m.id, count: res.count, minY: res.minY, maxY: res.maxY, out: res.out, buf: m.buf, ms: now() - t0 };
        scope.postMessage(msg, res.out ? [res.out.buffer, m.buf] : [m.buf]);
      } catch (err) {
        scope.postMessage({ type: 'error', id: m.id, message: String((err && err.message) || err), buf: m.buf }, [m.buf]);
      }
    };
    scope.postMessage({ type: 'ready' });
  }

  return { buildTile, serve };
}

/** Source of the worker script: the kernel above, serving `self`. */
export function grassWorkerSource() {
  return `(${grassKernel.toString()})().serve(self);\n`;
}

/**
 * Client of the shared grass worker. post(msg, transfer, done) queues a build; done(result) or
 * done(null, error) is called exactly once. state: 'starting' -> 'ready' (the worker script runs and
 * answered), or 'failed' (it threw, could not start, or stopped answering): then every queued build
 * reports an error and callers build on the main thread. Callers only queue builds once the client is
 * ready, so nothing ever waits on a worker that may never start.
 */
export class GrassWorkerClient {
  constructor(worker, url = null, { startTimeout = 60000, buildTimeout = 15000 } = {}) {
    this.worker = worker;
    this.url = url;
    this.state = 'starting';
    this.error = null;
    this.started = now();
    this.startTimeout = startTimeout;
    this.buildTimeout = buildTimeout;
    this.inFlight = 0;
    this.built = 0;
    this.workerMs = 0;
    this._seq = 0;
    this._ctx = 0;
    this._wait = new Map(); // id -> [done, posted at]
    worker.onmessage = (ev) => this._message(ev.data);
    worker.onerror = (ev) => {
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      this.fail(new Error(`grass worker: ${(ev && ev.message) || 'failed to start'}`));
    };
    worker.onmessageerror = () => this.fail(new Error('grass worker: message could not be decoded'));
  }

  get ok() {
    return this.state !== 'failed';
  }

  get ready() {
    return this.state === 'ready';
  }

  /** Registers the noise tables of one map; returns the context id for build messages. */
  context(noise) {
    const id = ++this._ctx;
    this._send({ type: 'ctx', id, perm: noise.perm, ox: noise.ox, oy: noise.oy, oz: noise.oz });
    return id;
  }

  post(msg, transfer, done) {
    if (this.state === 'failed') return false;
    const id = ++this._seq;
    msg.type = 'build';
    msg.id = id;
    this._wait.set(id, [done, now()]);
    this.inFlight++;
    if (!this._send(msg, transfer)) {
      if (this._wait.delete(id)) this.inFlight--;
      return false;
    }
    return true;
  }

  /** Gives up on a worker that never started, or stopped answering (a build older than buildTimeout). */
  check(t = now()) {
    if (this.state === 'starting' && t - this.started > this.startTimeout) this.fail(new Error('grass worker: did not start'));
    if (this.state !== 'ready' || this.inFlight === 0) return;
    for (const entry of this._wait.values()) {
      if (t - entry[1] > this.buildTimeout) {
        this.fail(new Error('grass worker: no answer'));
        return;
      }
    }
  }

  fail(error) {
    if (this.state === 'failed') return;
    this.state = 'failed';
    this.error = error;
    try { this.worker.terminate(); } catch { /* already gone */ }
    this._revoke();
    const waiting = [...this._wait.values()];
    this._wait.clear();
    this.inFlight = 0;
    for (const entry of waiting) entry[0](null, error);
  }

  _send(msg, transfer) {
    try {
      this.worker.postMessage(msg, transfer || []);
      return true;
    } catch (e) {
      this.fail(e);
      return false;
    }
  }

  _revoke() {
    if (!this.url) return;
    try { URL.revokeObjectURL(this.url); } catch { /* ignore */ }
    this.url = null;
  }

  _message(m) {
    if (!m || this.state === 'failed') return;
    if (m.type === 'ready') {
      if (this.state === 'starting') this.state = 'ready';
      this._revoke();
      return;
    }
    const entry = this._wait.get(m.id);
    if (!entry) return;
    this._wait.delete(m.id);
    this.inFlight--;
    if (m.type === 'tile') {
      this.built++;
      this.workerMs += m.ms || 0;
      entry[0](m);
    } else entry[0](null, new Error(m.message || 'grass worker error'), m);
  }
}

function now() {
  return typeof performance !== 'undefined' ? performance.now() : 0;
}

let shared; // undefined: not tried yet; null: unavailable

/** The page's grass worker client, created on first use; null without Worker / Blob URL support. */
export function grassWorker() {
  if (shared !== undefined) return shared && shared.ok ? shared : null;
  shared = null;
  if (typeof Worker !== 'function' || typeof Blob !== 'function' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
  let url = null;
  try {
    url = URL.createObjectURL(new Blob([grassWorkerSource()], { type: 'text/javascript' }));
    shared = new GrassWorkerClient(new Worker(url, { name: 'openmap-grass' }), url);
  } catch {
    if (url) try { URL.revokeObjectURL(url); } catch { /* ignore */ }
    shared = null;
  }
  return shared;
}
