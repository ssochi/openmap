// Baked terrain noise: the low-frequency value-noise fields of the ground shader (GROUND_GLSL and the rock
// strata in terrainMaterial.js), evaluated once per terrain grid vertex on the CPU and stored in RGBA8 textures.
// Shaders read them with one bilinear fetch instead of evaluating many octaves of value noise per fragment.
//
// Ground fields (uGroundFields, omGroundFields(xz); also read by the grass):
//   R  n1     omFbm(xz * 0.035)          lawn colour (grassB -> grassA)
//   G  n2     omFbm(xz * 0.011 + 31.0)   dry patches
//   B  mid    omFbm(xz * 0.12)           dirt tone, sand brightness, rock edge and snow line wobble
//   A  patch  omFbm(xz * 0.23 + 17.0)    dirt patch edges
// Rock fields (uRockFields, terrain only):
//   R, G  strata warp 1.1 * omNoise(xz * 0.045) + 1.5 * omNoise(xz * 0.02 + 9.0)  (0..2.6, 16 bits: R high, G low byte)
//   B     omNoise(xz * 0.3)                                                      (the fine strata warp, mobile tier)
//
// xz are map-local coordinates (the terrain mesh's own x / z). Texel (i, j) holds the value at the grid vertex
// (-size / 2 + i * cell, -size / 2 + j * cell), so texel centres sit exactly on the terrain's vertices.
//
// Hash: GROUND_GLSL's float omHash is chaotic in its last bits, so the bake reproduces the GPU's float32
// arithmetic step by step (Math.fround) and the baked fields equal what the shader computed per fragment
// before (up to the bilinear reconstruction between vertices). The float hash degrades with the distance
// from the origin (its input is multiplied by ~456 and only 24 bits survive), so maps reaching further than
// ~1 km from their centre use an integer hash instead (OM_INT_HASH), mirrored here exactly in uint32.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, RGBAFormat, UnsignedByteType, Vector4 } from 'three';

/** omFbm(xz * scale + offset) for each channel of the ground fields texture. */
export const GROUND_FIELDS = Object.freeze([
  Object.freeze({ name: 'n1', scale: 0.035, offset: 0 }),
  Object.freeze({ name: 'n2', scale: 0.011, offset: 31 }),
  Object.freeze({ name: 'mid', scale: 0.12, offset: 0 }),
  Object.freeze({ name: 'patch', scale: 0.23, offset: 17 }),
]);

/** Range of the strata warp stored in the rock fields (R, G). */
export const STRATA_WARP_RANGE = 2.6;

/** Maps larger than this (metres per side, i.e. reaching > ~1 km from the centre) use the integer hash. */
export const INT_HASH_MIN_SIZE = 2048;

/** 'int' or 'float': the omHash variant of a map of this size (see INT_HASH_MIN_SIZE). */
export function groundHashMode(size) {
  return size > INT_HASH_MIN_SIZE ? 'int' : 'float';
}

const f32 = Math.fround;
const K1 = f32(123.34), K2 = f32(456.21), K3 = f32(45.32);
const OCT_MUL = f32(2.03), OCT_ADD = f32(11.7);
// Lattice cells per grid cell above which an fbm octave is baked as its mean: sampled at the vertices it
// only aliases (measured rms error 8.3 vs 8.5 / 255 for `patch` on 1.5 m cells).
export const ALIAS_STEP = 2.5;

/** fract() of a float32 value (exact). */
const fract32 = (v) => f32(v - Math.floor(v));

/**
 * GROUND_GLSL's float omHash(p) with float32 rounding at every step:
 *   p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y);
 */
export function omHashFloat(x, y) {
  const px = fract32(f32(f32(x) * K1));
  const py = fract32(f32(f32(y) * K2));
  const d = f32(f32(px * f32(px + K3)) + f32(py * f32(py + K3)));
  return fract32(f32(f32(px + d) * f32(py + d)));
}

// lowbias32 finaliser (Chris Wellons) on the mixed cell coordinates; GLSL twin in GROUND_GLSL (terrainMaterial.js).
const H1 = 0x8da6b343, H2 = 0xd8163841, H3 = 0xcb1ab31f;
function mix32(h) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * GROUND_GLSL's integer omHash (OM_INT_HASH): the integer cell floor(p) plus the first 8 fractional bits of
 * each coordinate, mixed in uint32. Exact at any distance; values in [0, 1) with 24 random bits.
 */
export function omHashInt(x, y) {
  x = f32(x); y = f32(y);
  const cx = Math.floor(x), cy = Math.floor(y);
  const fr = (Math.floor(f32(x - cx) * 256) << 8) | Math.floor(f32(y - cy) * 256);
  const h = (Math.imul(cx | 0, H1) ^ Math.imul(cy | 0, H2) ^ Math.imul(fr, H3)) >>> 0;
  return (mix32(h) >>> 8) / 16777216;
}

/** Reference (slow) GROUND_GLSL omNoise at one point. */
export function omNoiseRef(x, y, hash = omHashFloat) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  const ab = a + (b - a) * fx, cd = c + (d - c) * fx;
  return ab + (cd - ab) * fy;
}

/** Reference (slow) GROUND_GLSL omFbm at one point. */
export function omFbmRef(x, y, hash = omHashFloat) {
  let a = 0.5, s = 0;
  for (let i = 0; i < 4; i++) {
    s += a * omNoiseRef(x, y, hash);
    x = x * OCT_MUL + OCT_ADD;
    y = y * OCT_MUL + OCT_ADD;
    a *= 0.5;
  }
  return s / 0.9375;
}

/**
 * Lattice of one noise layer along a grid axis: for every vertex coordinate the layer's p (p0 = coord * scale
 * + offset, then `octave` times p * 2.03 + 11.7, as omFbm), split into the integer cell, the smoothstep
 * weight and the cell's slot in a compact sorted list of the lattice lines actually used.
 */
function latticeAxis(res, size, scale, offset, octave) {
  const half = size / 2, cell = size / (res - 1);
  const ix = new Int32Array(res);
  const w = new Float64Array(res);
  const sc = f32(scale), off = f32(offset);
  for (let i = 0; i < res; i++) {
    let p = f32(-half + i * cell) * sc + off;
    for (let k = 0; k < octave; k++) p = p * OCT_MUL + OCT_ADD;
    const c = Math.floor(p);
    const f = p - c;
    ix[i] = c;
    w[i] = f * f * (3 - 2 * f);
  }
  // Vertex i reads lattice lines ix[i] and ix[i] + 1; ix never decreases along the axis.
  const cols = [];
  for (let i = 0; i < res; i++) {
    const c = ix[i];
    if (!cols.length || cols[cols.length - 1] < c) cols.push(c);
    if (cols[cols.length - 1] < c + 1) cols.push(c + 1);
  }
  const slot = new Int32Array(res);
  for (let i = 0, s = 0; i < res; i++) {
    while (cols[s] !== ix[i]) s++;
    slot[i] = s;
  }
  return { ix, w, cols: Int32Array.from(cols), slot };
}

/**
 * One value-noise layer over the grid with cached hash rows. prepare(j) blends the two lattice rows around
 * vertex row j over z into `mixed`; addLayer then finishes along x. Rows must come in increasing j.
 */
function noiseLayer(res, size, scale, offset, octave, intHash) {
  const ax = latticeAxis(res, size, scale, offset, octave);
  const n = ax.cols.length;
  // Column halves of the hash: float px = fract(x * 123.34), qx = px * (px + 45.32); int x * H1.
  const px = new Float64Array(n), qx = new Float64Array(n), hx = new Int32Array(n);
  for (let s = 0; s < n; s++) {
    if (intHash) hx[s] = Math.imul(ax.cols[s], H1);
    else {
      px[s] = fract32(f32(ax.cols[s] * K1));
      qx[s] = f32(px[s] * f32(px[s] + K3));
    }
  }
  let rowA = new Float32Array(n), rowB = new Float32Array(n), keyA = NaN, keyB = NaN;
  const mixed = new Float32Array(n + 1);
  const hashRow = (iy, dst) => {
    if (intHash) {
      // Lattice points have no fractional part: omHashInt(x, y) = mix32(x * H1 ^ y * H2).
      const hy = Math.imul(iy, H2);
      for (let s = 0; s < n; s++) dst[s] = (mix32((hx[s] ^ hy) >>> 0) >>> 8) / 16777216;
      return;
    }
    const py = fract32(f32(iy * K2));
    const qy = f32(py * f32(py + K3));
    for (let s = 0; s < n; s++) {
      const d = f32(qx[s] + qy);
      const v = f32(f32(px[s] + d) * f32(py + d));
      dst[s] = v - Math.floor(v);
    }
  };
  const prepare = (j) => {
    const iy = ax.ix[j], wy = ax.w[j];
    if (keyA !== iy) {
      if (keyB === iy) { const t = rowA; rowA = rowB; rowB = t; keyA = iy; keyB = NaN; }
      else { hashRow(iy, rowA); keyA = iy; }
    }
    if (keyB !== iy + 1) { hashRow(iy + 1, rowB); keyB = iy + 1; }
    for (let s = 0; s < n; s++) mixed[s] = rowA[s] + (rowB[s] - rowA[s]) * wy;
  };
  return { prepare, mixed, slot: ax.slot, w: ax.w };
}

/** acc[i] += amp * the prepared row's noise at column i. */
function addLayer(acc, L, amp, res) {
  const { mixed, slot, w } = L;
  for (let i = 0; i < res; i++) {
    const k = slot[i], a = mixed[k];
    acc[i] += amp * (a + (mixed[k + 1] - a) * w[i]);
  }
}

function checkGrid(size, res) {
  if (!(res >= 2) || !(size > 0)) throw new Error(`terrainBake: bad terrain size ${size} / res ${res}`);
}

/**
 * Bakes the ground fields of a size x size m terrain with res x res vertices.
 * Returns RGBA8 data (res * res * 4 bytes, row j = z, column i = x).
 *   bakeGroundFields({ size, res, hash: 'float' | 'int' }, out?, rows?)
 *     out   Uint8Array(res * res * 4) to fill (default: a new one)
 *     rows  [j0, j1): bake only these rows (a long bake can be split over several tasks)
 * Up to 16 noise layers per vertex: ~50-100 ms for 1025^2 on a desktop core.
 */
export function bakeGroundFields({ size, res, hash = groundHashMode(size) }, out = null, rows = null) {
  checkGrid(size, res);
  const data = out || new Uint8Array(res * res * 4);
  const j0 = rows ? Math.max(0, rows[0]) : 0, j1 = rows ? Math.min(res, rows[1]) : res;
  const intHash = hash === 'int';
  const cell = size / (res - 1);
  const fields = GROUND_FIELDS.map(({ scale, offset }) => {
    const octaves = [];
    let mean = 0;
    for (let k = 0; k < 4; k++) {
      const amp = 0.5 / (1 << k);
      if (scale * OCT_MUL ** k * cell > ALIAS_STEP) mean += amp * 0.5;
      else octaves.push({ amp, L: noiseLayer(res, size, scale, offset, k, intHash) });
    }
    return { octaves, mean };
  });
  const acc = fields.map(() => new Float64Array(res));
  for (let j = j0; j < j1; j++) {
    for (let c = 0; c < 4; c++) {
      const { octaves, mean } = fields[c];
      acc[c].fill(mean);
      for (const { amp, L } of octaves) {
        L.prepare(j);
        addLayer(acc[c], L, amp, res);
      }
    }
    packRow(data, j * res, acc[0], acc[1], acc[2], acc[3], 255 / 0.9375, res);
  }
  return data;
}

const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const toByte = (v) => { const q = Math.floor(v + 0.5); return q < 0 ? 0 : q > 255 ? 255 : q; };

/** Writes texels [t0, t0 + res) of RGBA8 data from four channel rows scaled by k (rounded, clamped). */
function packRow(data, t0, r, g, b, a, k, res) {
  if (LITTLE_ENDIAN && data.byteOffset % 4 === 0) {
    const u32 = new Uint32Array(data.buffer, data.byteOffset + t0 * 4, res);
    for (let i = 0; i < res; i++) {
      u32[i] = (toByte(r[i] * k) | (toByte(g[i] * k) << 8) | (toByte(b[i] * k) << 16) | (toByte(a[i] * k) << 24)) >>> 0;
    }
    return;
  }
  for (let i = 0, o = t0 * 4; i < res; i++, o += 4) {
    data[o] = toByte(r[i] * k); data[o + 1] = toByte(g[i] * k); data[o + 2] = toByte(b[i] * k); data[o + 3] = toByte(a[i] * k);
  }
}

/**
 * Bakes the rock fields (strata warp in R / G as 16 bits, fine strata warp in B, A = 255).
 * Same arguments as bakeGroundFields.
 */
export function bakeRockFields({ size, res, hash = groundHashMode(size) }, out = null, rows = null) {
  checkGrid(size, res);
  const data = out || new Uint8Array(res * res * 4);
  const j0 = rows ? Math.max(0, rows[0]) : 0, j1 = rows ? Math.min(res, rows[1]) : res;
  const intHash = hash === 'int';
  const wide = noiseLayer(res, size, 0.045, 0, 0, intHash);
  const broad = noiseLayer(res, size, 0.02, 9, 0, intHash);
  const fine = noiseLayer(res, size, 0.3, 0, 0, intHash);
  const warp = new Float64Array(res), fineRow = new Float64Array(res);
  const q16 = 65535 / STRATA_WARP_RANGE;
  for (let j = j0; j < j1; j++) {
    warp.fill(0);
    fineRow.fill(0);
    wide.prepare(j); broad.prepare(j); fine.prepare(j);
    addLayer(warp, wide, 1.1, res); // omNoise(xz * 0.045) * 5.0 * 0.22
    addLayer(warp, broad, 1.5, res); // omNoise(xz * 0.02 + 9.0) * 1.5
    addLayer(fineRow, fine, 1, res); // omNoise(xz * 0.3)
    const row = j * res * 4;
    for (let i = 0; i < res; i++) {
      const q = Math.min(65535, Math.max(0, Math.round(warp[i] * q16)));
      data[row + i * 4] = q >> 8;
      data[row + i * 4 + 1] = q & 255;
      data[row + i * 4 + 2] = Math.min(255, Math.max(0, Math.round(fineRow[i] * 255)));
      data[row + i * 4 + 3] = 255;
    }
  }
  return data;
}

/** uv = xz * x + y of the texel whose centre is the grid vertex at xz (z = size, w = res). */
export function groundFieldsParams(size, res, target = new Vector4()) {
  return target.set((res - 1) / (size * res), 0.5, size, res);
}

function fieldsTexture(data, res, name, meta) {
  const tex = new DataTexture(data, res, res, RGBAFormat, UnsignedByteType);
  tex.name = name;
  // No mipmaps: the shader evaluated the noise without any filtering before, the far ground keeps its look.
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  tex.userData.groundFields = meta;
  return tex;
}

/** RGBA8 texture of the baked ground fields of a size x size m terrain with res x res vertices. */
export function createGroundFieldsTexture({ size, res, hash = groundHashMode(size) }) {
  return fieldsTexture(bakeGroundFields({ size, res, hash }), res, 'om-ground-fields', { size, res, hash });
}

/** RGBA8 texture of the baked rock fields (strata warp) of a size x size m terrain with res x res vertices. */
export function createRockFieldsTexture({ size, res, hash = groundHashMode(size) }) {
  return fieldsTexture(bakeRockFields({ size, res, hash }), res, 'om-rock-fields', { size, res, hash });
}
