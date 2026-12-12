// Tileable cloud density field: the ONE noise behind the drifting cloud shadows on the ground and the
// cumulus layer in the sky (scene.js: omCloudRaw / omCloudField / omCloudShadow).
//
// It used to be evaluated in every shader that needed it (two 4-octave value-noise fbms with sin hashes,
// ~470 ALU per call, per lit vertex and several times per sky / water pixel). Now it is baked once on the
// CPU into a periodic R8 texture and every consumer does ONE bilinear fetch.
//
// The field, in feature-size units p = xz / uCloudParams.x (the shader adds the wind drift first):
//   n(p)  = fbm(p) * 0.75 + fbm(0.375 p + 5) * 0.5      fbm: 4 octaves of value noise, lacunarity 2
//   texel = n / 1.17  (0..1; the coverage threshold is applied in the shader, so weather changes are free)
// Periodic by construction: the lattice of octave k wraps every period * 2^k cells (0.375 * period * 2^k
// for the second fbm), so the field repeats every CLOUD_PERIOD feature sizes (16 x 520 m = 8.3 km for the
// default look) and one texture holds exactly one period: it tiles without a seam, and the shader wraps
// the drift offset with fract(), so the field is exact after any number of hours of drift.
// Hashes are integer (PCG), so the bytes are identical on every machine (no sin() precision games).
//
// Pure JS: bakeCloudField() / cloudFieldAt() run in Node (tests); cloudFieldTexture() wraps the bytes in
// a three DataTexture, built once on first use. prepareCloudField() bakes in slices for async loaders.
import { DataTexture, LinearFilter, RedFormat, RepeatWrapping, UnsignedByteType } from 'three';

/** Feature sizes per texture period (multiple of 8, so 0.375 * period is a whole number of cells). */
export const CLOUD_PERIOD = 16;
/** Texels per side of the baked texture (one period). */
export const CLOUD_TEXTURE_SIZE = 1024;
/** n is divided by this before storing (the analytic field of earlier versions did the same). */
export const CLOUD_FIELD_NORM = 1.17;

const OCTAVES = 4;
const SHIFT_X = 17.3, SHIFT_Y = 9.1; // per-octave domain shift (decorrelates the octaves)
const SECOND_SCALE = 0.375, SECOND_SHIFT = 5;
const W_FIRST = 0.75, W_SECOND = 0.5;

/** PCG hash of a uint32 (Jarzynski & Olano 2020); the GLSL twin is omPcg in scene.js. */
export function pcg(v) {
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}

/** Hash of an integer lattice point to [0, 1) with 24 bits; without a seed it equals GLSL scHash. */
export function hash2(ix, iy, seed = null) {
  const key = ix + Math.imul(iy, 1597334677) + (seed === null ? 0 : pcg(seed >>> 0));
  return (pcg(key >>> 0) >>> 8) / 16777216;
}

// Lattice values of one fbm: tables[k][j * M + i] for octave k with M = base * 2^k cells per period.
function fbmTables(base, seedBase) {
  const tables = [];
  for (let k = 0, m = base; k < OCTAVES; k++, m *= 2) {
    const t = new Float32Array(m * m);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) t[j * m + i] = hash2(i, j, seedBase + k);
    tables.push({ t, m });
  }
  return tables;
}

const cache = new Map();
function fieldTables(period) {
  if (!Number.isInteger(period) || period <= 0 || period % 8) throw new Error(`cloudField: period must be a positive multiple of 8 (got ${period})`);
  let e = cache.get(period);
  if (!e) cache.set(period, (e = { first: fbmTables(period, 0), second: fbmTables(period * SECOND_SCALE, OCTAVES) }));
  return e;
}

const smooth = (f) => f * f * (3 - 2 * f);
const wrap = (i, m) => ((i % m) + m) % m;

function fbmAt(x, y, tables) {
  let s = 0, a = 0.5;
  for (let k = 0; k < OCTAVES; k++) {
    const { t, m } = tables[k];
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = smooth(x - ix), fy = smooth(y - iy);
    const x0 = wrap(ix, m), y0 = wrap(iy, m), x1 = (x0 + 1) % m, y1 = (y0 + 1) % m;
    const a00 = t[y0 * m + x0], a10 = t[y0 * m + x1], a01 = t[y1 * m + x0], a11 = t[y1 * m + x1];
    const lo = a00 + (a10 - a00) * fx, hi = a01 + (a11 - a01) * fx;
    s += a * (lo + (hi - lo) * fy);
    x = x * 2 + SHIFT_X; y = y * 2 + SHIFT_Y; a *= 0.5;
  }
  return s;
}

/**
 * The raw field (texel value, 0..~1) at p in feature-size units, evaluated analytically in float64.
 * Periodic: cloudFieldAt(x + period, y) === cloudFieldAt(x, y).
 */
export function cloudFieldAt(x, y, period = CLOUD_PERIOD) {
  const { first, second } = fieldTables(period);
  const n = fbmAt(x, y, first) * W_FIRST + fbmAt(x * SECOND_SCALE + SECOND_SHIFT, y * SECOND_SCALE + SECOND_SHIFT, second) * W_SECOND;
  return n / CLOUD_FIELD_NORM;
}

/** Coverage threshold of the shader (omCloudField): density 0..1 from a raw value and cover 0..1. */
export function cloudDensity(raw, cover) {
  const e0 = 1 - cover - 0.14, e1 = 1 - cover + 0.16;
  const t = Math.min(1, Math.max(0, (raw - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Incremental baker: { data (Uint8Array size*size, row-major, row 0 = v 0), size, period, rows, done,
 * step(nRows) -> done }. Texel (x, y) holds the field at p = ((x + 0.5) / size, (y + 0.5) / size) * period,
 * i.e. at the texel centre the GPU samples for uv = p / period.
 */
export function createCloudFieldBaker({ size = CLOUD_TEXTURE_SIZE, period = CLOUD_PERIOD } = {}) {
  if (!Number.isInteger(size) || size < 8) throw new Error(`cloudField: bad texture size ${size}`);
  const { first, second } = fieldTables(period);
  const data = new Uint8Array(size * size);
  // Octave k of an fbm whose input is q0 = p * scale + shift samples q_k = 2^k q0 + (2^k - 1) * SHIFT.
  // Column lattice indices and smoothed fractions are the same for every row: precompute them.
  const octs = [];
  const addOctaves = (tables, scale, shift, weight) => {
    for (let k = 0, f = 1, amp = 0.5 * weight; k < OCTAVES; k++, f *= 2, amp *= 0.5) {
      const { t, m } = tables[k];
      const mul = f * scale * period / size; // q per texel
      const offX = f * shift + (f - 1) * SHIFT_X + 0.5 * mul, offY = f * shift + (f - 1) * SHIFT_Y + 0.5 * mul;
      const i0 = new Int32Array(size), i1 = new Int32Array(size), fx = new Float64Array(size);
      for (let x = 0; x < size; x++) {
        const q = x * mul + offX;
        const qi = Math.floor(q);
        i0[x] = wrap(qi, m); i1[x] = (i0[x] + 1) % m; fx[x] = smooth(q - qi);
      }
      octs.push({ t, m, mul, offY, amp, i0, i1, fx, row: new Float64Array(m) });
    }
  };
  addOctaves(first, 1, 0, W_FIRST);
  addOctaves(second, SECOND_SCALE, SECOND_SHIFT, W_SECOND);
  const acc = new Float64Array(size);
  const baker = { data, size, period, rows: 0, done: false, step };
  function step(nRows = size) {
    const end = Math.min(size, baker.rows + Math.max(1, nRows | 0));
    for (let y = baker.rows; y < end; y++) {
      acc.fill(0);
      for (const o of octs) {
        const q = y * o.mul + o.offY;
        const qi = Math.floor(q);
        const j0 = wrap(qi, o.m), j1 = (j0 + 1) % o.m, fy = smooth(q - qi);
        const { t, m, row, i0, i1, fx, amp } = o;
        for (let i = 0; i < m; i++) { const a = t[j0 * m + i]; row[i] = a + (t[j1 * m + i] - a) * fy; }
        for (let x = 0; x < size; x++) { const a = row[i0[x]]; acc[x] += amp * (a + (row[i1[x]] - a) * fx[x]); }
      }
      const base = y * size;
      for (let x = 0; x < size; x++) {
        const v = acc[x] / CLOUD_FIELD_NORM;
        data[base + x] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
      }
    }
    baker.rows = end;
    baker.done = end >= size;
    return baker.done;
  }
  return baker;
}

/** The whole texture at once (Uint8Array, size * size). */
export function bakeCloudField(opts = {}) {
  const b = createCloudFieldBaker(opts);
  b.step(b.size);
  return b.data;
}

let texture = null;
let pending = null;

function makeTexture(data, size) {
  const tex = new DataTexture(data, size, size, RedFormat, UnsignedByteType);
  tex.name = 'om-cloud-field';
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = tex.minFilter = LinearFilter; // no mipmaps: they would average the cumulus away near the horizon
  tex.generateMipmaps = false;
  tex.unpackAlignment = 1;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * The shared cloud field texture (sceneUniforms.uCloudField reads it). Baked synchronously on first use
 * unless prepareCloudField() already did it; created once per page.
 */
export function cloudFieldTexture() {
  if (texture) return texture;
  const b = pending || createCloudFieldBaker();
  if (!b.done) b.step(b.size - b.rows);
  pending = null;
  texture = makeTexture(b.data, b.size);
  return texture;
}

/** True once the texture exists (no bake left for the first frame). */
export function cloudFieldReady() {
  return texture !== null;
}

/**
 * Bake the field in slices of about sliceMs, yielding between slices (await-able from an async
 * loader, so the bake never becomes one long task). Resolves to the texture. Safe to call many times;
 * a synchronous cloudFieldTexture() call in between simply finishes the remaining rows.
 */
export async function prepareCloudField({ sliceMs = 12, yieldFn = () => new Promise((r) => setTimeout(r, 0)) } = {}) {
  if (texture) return texture;
  const b = pending || (pending = createCloudFieldBaker());
  let rowsPerSlice = 16;
  while (!texture && !b.done) {
    const t0 = performance.now();
    b.step(rowsPerSlice);
    const ms = performance.now() - t0;
    if (ms > 0) rowsPerSlice = Math.max(4, Math.min(b.size, Math.round((rowsPerSlice * sliceMs) / ms)));
    if (!b.done) await yieldFn();
  }
  return cloudFieldTexture();
}
