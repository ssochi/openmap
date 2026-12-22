// Terrain level of detail: the height field drawn as one instanced draw per pass (the camera: two).
//
// A quadtree over the grid (CDLOD) splits the terrain into square pieces of PATCH x PATCH quads whose
// spacing doubles with every level: level L pieces cover the distances range * 2^(L-1) .. range * 2^L from
// the camera. All pieces share one small grid (Uint8 vertices, Uint16 indices); the vertex shader reads the
// heights from a float texture, so the terrain has no per-vertex memory at all.
//
// No pops: towards the end of its distance band a vertex that the next level does not have slides onto the
// surface of the next level. The grid's diagonals alternate exactly like Terrain.toGeometry(), and that
// pattern nests, so a fully morphed piece IS the surface of the next level and the switch cannot be seen.
// No cracks: heights, positions and morph factors depend only on the grid vertex and the camera, so
// neighbours of one level agree bit for bit. Where two levels meet, the finer vertices are fully morphed and
// the coarser ones not yet (TerrainLod.minRange guarantees it), and the finer in-between vertices are merged
// into the coarser ones, so there are not even T-junctions, and no skirts are needed.
// Shading does not depend on the level: normals come from a full-resolution texture.
//
// Even ground needs no fine grid at any distance: for the camera, pieces whose surface moves by less than a pixel
// (PLAIN_ERROR) are drawn as "plain" pieces, a second index list that keeps every vertex of the border, so the
// neighbours still fit, and only every fourth one inside (224 triangles instead of 2,048).
//
// Every pass (main camera, each shadow cascade) culls the pieces against its own frustum right before its
// draw, so mountains behind the camera keep casting. Pieces are drawn front to back.
import {
  BackSide, Box3, BufferAttribute, ClampToEdgeWrapping, DataTexture, FloatType, Frustum, HalfFloatType, InstancedBufferGeometry,
  LinearFilter, Matrix4, Mesh, NearestFilter, NearestMipmapNearestFilter, RGFormat, RedFormat, ShaderMaterial, Sphere, Vector3, Vector4,
} from 'three';
import { clamp } from '../modeler/math.js';
import { RENDER_ORDER } from '../render/order.js';
import { isMobileTier } from '../render/tier.js';
import { toHalfBits } from './terrainMaterial.js';

/** Quads per side of a piece. */
export const PATCH = 32;
/** Pieces that one pass can draw (four per vec4 uniform; WebGL2 guarantees 256 vertex uniform vectors). */
export const MAX_PIECES = 640;
/** Finest spacing x 2^MAX_LEVEL is the coarsest. */
export const MAX_LEVEL = 5;
/** A level morphs into the next one between these fractions of its range. */
export const MORPH_START = 0.9;
export const MORPH_END = 0.985;

/** Largest error of a plain piece (rad): one pixel of a 1080p view with a field of view of 50 degrees. */
export const PLAIN_ERROR = 1 / 1160;
const PLAIN_STEP = 4; // vertex spacing inside a plain piece

const LEVEL_SHIFT = 18; // piece code: x | z << 9 | level << 18 (x, z in units of PATCH cells)

/**
 * GLSL for a vertex stage: omTerrainVertex(position, texel, coarse) -> position of this vertex on the map;
 * texel = its grid vertex, coarse = 0 at full resolution .. 1 from the first coarser level on.
 * TerrainLod.vertexAt() mirrors it (tests check cracks and pops with the mirror).
 */
export const TERRAIN_LOD_GLSL = /* glsl */ `
uniform highp sampler2D uLodHeights; // R32F, one texel per grid vertex; mip k: the heights of spacing 2^k
uniform vec4 uLodGrid;               // cell (m), half size (m), last grid vertex, coarsest level
uniform vec4 uLodCamera;             // xyz: centre of the distance bands, w: range of level 0 (m)
uniform int uLodSkip;                // 1: draw every other vertex only (far shadow cascades)
uniform vec4 uLodPieces[${MAX_PIECES / 4}];
/** Height of vertex q of spacing 2^k; vertices beyond the border have the height of the border. */
float omLodHeight(ivec2 q, int k) { return texelFetch(uLodHeights, min(q, ivec2((int(uLodGrid.z) + (1 << k) - 1) >> k)), k).r; }
vec3 omTerrainVertex(vec3 grid, out vec2 texel, out float coarse) {
  int piece = grid.y > 0.5 ? ${MAX_PIECES - 1} - gl_InstanceID : gl_InstanceID; // plain pieces fill the list from its end
  vec4 four = uLodPieces[piece >> 2];
  int code = int(dot(four, vec4(equal(ivec4(piece & 3), ivec4(0, 1, 2, 3)))) + 0.5);
  int level = code >> ${LEVEL_SHIFT};
  int k = level + uLodSkip, s = 1 << k;
  ivec2 last = ivec2(int(uLodGrid.z));
  ivec2 p = ivec2(code & 511, (code >> 9) & 511) * ${PATCH} + (ivec2(grid.xz + 0.5) << level);
  ivec2 q = p >> k, t = min(p, last); // vertices beyond the border collapse onto it
  float h = omLodHeight(q, k);
  float m = 0.0;
  if (level < int(uLodGrid.w)) {
    vec3 w = vec3(float(t.x) * uLodGrid.x - uLodGrid.y, h, float(t.y) * uLodGrid.x - uLodGrid.y);
    m = (distance(w, uLodCamera.xyz) / (uLodCamera.w * float(1 << level)) - ${MORPH_START}) * ${(1 / (MORPH_END - MORPH_START)).toFixed(6)};
    m = clamp(m, 0.0, 1.0);
    if (m > 0.0) {
      // Where the next level's surface passes this vertex: at one of its vertices, or between two of them,
      // along an edge or along the diagonal of a quad.
      ivec2 odd = q & 1, half2 = q >> 1;
      if (odd.x + odd.y == 2 && ((half2.x + half2.y) & 1) == 1) odd.y = -1;
      ivec2 a = (q - odd) >> 1, b = (q + odd) >> 1;
      ivec2 ta = min(a * (2 * s), last), tb = min(b * (2 * s), last);
      float ha = omLodHeight(a, k + 1), hb = omLodHeight(b, k + 1);
      ivec2 ab = tb - ta, at = t - ta;
      float f = ab.x != 0 ? float(at.x) / float(ab.x) : ab.y != 0 ? float(at.y) / float(ab.y) : 0.0;
      if (m < 1.0) h = mix(h, mix(ha, hb, f), m);
      else if (odd.x + odd.y == 1) { t = ta; h = ha; } // merged into its neighbour: no T-junctions
      else h = mix(ha, hb, f);
    }
  }
  texel = vec2(t);
  coarse = min(1.0, float(level) + m);
  return vec3(float(t.x) * uLodGrid.x - uLodGrid.y, h, float(t.y) * uLodGrid.x - uLodGrid.y);
}
`;

/** Shared grid of n x n quads: vertices (i, 0, j), then the indices of all quads and those of every other vertex. */
export function patchGeometry(n = PATCH) {
  const w = n + 1;
  const pos = new Uint8Array(w * w * 4); // 4 bytes: aligned
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { pos[(j * w + i) * 4] = i; pos[(j * w + i) * 4 + 2] = j; }
  const index = new Uint16Array(n * n * 6 * 1.25);
  let k = 0;
  const strip = 8; // columns per strip: a strip's vertices stay in the GPU's vertex cache
  for (const s of [1, 2]) {
    for (let i0 = 0; i0 < n; i0 += strip * s) {
      for (let j = 0; j < n; j += s) {
        for (let i = i0; i < Math.min(n, i0 + strip * s); i += s) {
          const a = j * w + i, b = a + s, c = a + s * w, d = c + s;
          // Alternating diagonals, as in Terrain.toGeometry().
          if (((i + j) / s) & 1) { index[k++] = a; index[k++] = c; index[k++] = b; index[k++] = b; index[k++] = c; index[k++] = d; }
          else { index[k++] = a; index[k++] = c; index[k++] = d; index[k++] = a; index[k++] = d; index[k++] = b; }
        }
      }
    }
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 4));
  g.setIndex(new BufferAttribute(index, 1));
  g.userData.ranges = { 1: [0, n * n * 6], 2: [n * n * 6, (n * n * 6) / 4] };
  return g;
}

/** The grid of plain pieces: the vertices of patchGeometry() with y = 1, and the 224 triangles described at the top. */
export function plainPatchGeometry(n = PATCH, step = PLAIN_STEP) {
  const w = n + 1, pos = new Uint8Array(w * w * 4), index = [];
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) pos.set([i, 1, j, 0], (j * w + i) * 4);
  for (let j = 0; j < n; j += step) {
    for (let i = 0; i < n; i += step) {
      // Outline of the block, counter-clockwise seen from above, with all vertices where it is on the border.
      const ring = [];
      const side = (x, z, dx, dz, border) => { for (let k = 0; k < step; k += border ? 1 : step) ring.push((z + dz * k) * w + x + dx * k); };
      side(i, j, 0, 1, i === 0);
      side(i, j + step, 1, 0, j + step === n);
      side(i + step, j + step, 0, -1, i + step === n);
      side(i + step, j, -1, 0, j === 0);
      // Fan from a corner that is on no border side, else from the one opposite to the border's corner.
      const inner = (i === 0 ? i + step : i) + (j === 0 ? j + step : j) * w;
      const at = i > 0 && i + step < n && j > 0 && j + step < n ? (((i + j) / step) & 1 ? 1 : 0) : ring.indexOf(inner);
      for (let k = 1; k + 1 < ring.length; k++) index.push(ring[at], ring[(at + k) % ring.length], ring[(at + k + 1) % ring.length]);
    }
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 4));
  g.setIndex(new BufferAttribute(new Uint16Array(index), 1));
  return g;
}

/** For every vertex of a piece the plain grid leaves out: vertex, the plain triangle it lies in, two weights. */
function plainFill({ index: { array: index } }, w = PATCH + 1) {
  const out = [], done = new Uint8Array(w * w);
  for (const v of index) done[v] = 1;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = index.subarray(t, t + 3), [ax, az, bx, bz, cx, cz] = [a, b, c].flatMap((v) => [v % w, (v / w) | 0]);
    const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    for (let z = Math.min(az, bz, cz); z <= Math.max(az, bz, cz); z++) {
      for (let x = Math.min(ax, bx, cx); x <= Math.max(ax, bx, cx); x++) {
        const u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / det, v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / det;
        if (done[z * w + x] || u < 0 || v < 0 || u + v > 1) continue;
        done[z * w + x] = 1;
        out.push([x, z, a % w, (a / w) | 0, b % w, (b / w) | 0, c % w, (c / w) | 0, u, v]);
      }
    }
  }
  return out;
}

/**
 * The heights of every spacing 2^k, k = 0 .. levels - 1, as mip levels: [{ data, width, height }]. Entry (i, j)
 * of level k is grid vertex (i, j) * 2^k, or the border for vertices beyond it.
 * Coarser levels take the terrain's own heights, except next to water: there the vertices are lowered until
 * the bed stays under the surface, or the banks would close over narrow rivers. `waters`: the water bodies of
 * the map, { mask, level | levels } per grid vertex.
 */
export function heightLevels(terrain, levels, waters = []) {
  const { heights: H, res } = terrain, last = res - 1;
  const unit = 2 ** (levels - 1); // every level's size is an exact half of the one below
  const width = (Math.ceil(last / unit) + 1) * unit;
  const out = [];
  let wet = null; // water level over every entry of the level below (-Infinity: dry)
  for (let k = 0; k < levels; k++) {
    const w = width / 2 ** k, s = 2 ** k, data = new Float32Array(w * w);
    const n = Math.min(w - 1, Math.ceil(last / s)); // last index that carries a vertex
    for (let j = 0; j < w; j++) {
      const row = Math.min(j * s, last) * res;
      for (let i = 0; i < w; i++) data[j * w + i] = H[row + Math.min(i * s, last)];
    }
    if (k === 0) {
      if (waters.length) {
        wet = new Float32Array(w * w).fill(-Infinity);
        for (const { mask, level, levels: own } of waters) {
          for (let v = 0; v < mask.length; v++) {
            if (!mask[v]) continue;
            const o = ((v / res) | 0) * w + (v % res), l = own ? own[v] : level;
            if (l > wet[o]) wet[o] = l;
          }
        }
      }
    } else if (wet) {
      const F = out[k - 1].data, W = out[k - 1].width, next = new Float32Array(w * w).fill(-Infinity);
      // Vertices lowered on the finer level stay so.
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) data[j * w + i] = F[j * 2 * W + i * 2];
      for (let j = 0; j < W; j++) {
        for (let i = 0; i < W; i++) {
          const v = j * W + i, level = wet[v], oi = i & 1;
          if (level === -Infinity) continue;
          let oj = j & 1;
          if (oi && oj && (((i >> 1) + (j >> 1)) & 1)) oj = -1;
          const a = ((j - oj) >> 1) * w + ((i - oi) >> 1), b = ((j + oj) >> 1) * w + ((i + oi) >> 1);
          if (a === b) { if (level > next[a]) next[a] = level; continue; }
          const over = (data[a] + data[b]) / 2 - Math.max(F[v], level - 0.25);
          if (over <= 0) continue;
          data[a] -= over; data[b] -= over;
          if (level > next[a]) next[a] = level;
          if (level > next[b]) next[b] = level;
        }
      }
      wet = next;
    }
    out.push({ data, width: w, height: w });
  }
  return out;
}

/** heightLevels() as a mipmapped R32F texture for texelFetch (never filtered: every WebGL2 device has it). */
export function createLodHeightTexture(levels) {
  const tex = new DataTexture(levels[0].data, levels[0].width, levels[0].height, RedFormat, FloatType);
  tex.name = 'om-lod-heights';
  tex.mipmaps = levels;
  tex.generateMipmaps = false;
  tex.magFilter = NearestFilter;
  tex.minFilter = NearestMipmapNearestFilter;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** RG16F texture of normal.x, normal.z: the vertex normals of Terrain.toGeometry() (sampled bilinearly). */
export function createNormalTexture(terrain) {
  const { res, cell, heights: H } = terrain;
  const data = new Uint16Array(res * res * 2);
  const ny = 2 * cell;
  for (let j = 0; j < res; j++) {
    const up = Math.max(j - 1, 0) * res, down = Math.min(j + 1, res - 1) * res, row = j * res;
    for (let i = 0; i < res; i++) {
      const nx = H[row + Math.max(i - 1, 0)] - H[row + Math.min(i + 1, res - 1)], nz = H[up + i] - H[down + i];
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      data[(row + i) * 2] = toHalfBits(nx / l);
      data[(row + i) * 2 + 1] = toHalfBits(nz / l);
    }
  }
  const tex = new DataTexture(data, res, res, RGFormat, HalfFloatType);
  tex.name = 'om-terrain-normals';
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

const _box = new Box3();
const _v = new Vector3();
const _light = new Vector3();
const _m = new Matrix4();
const _frustum = new Frustum();

/** Pieces of the whole map for one camera position: their codes and bounds (box: 6 numbers each), front to back. */
class PieceList {
  constructor(capacity = 512) {
    this.count = 0;
    this._alloc(capacity);
  }
  _alloc(n) {
    const old = this.code ? this : null;
    const code = new Float64Array(n), square = new Uint32Array(n), box = new Float64Array(n * 6), plain = new Uint8Array(n);
    if (old) { code.set(old.code); square.set(old.square); box.set(old.box); plain.set(old.plain); }
    this.code = code;
    this.square = square; // offset of the piece's slopes in bounds[level]
    this.box = box;
    this.plain = plain; // 1: even enough for the plain grid from here
  }
  /** Index for one more piece. */
  add() {
    if (this.count === this.code.length) this._alloc(this.count * 2);
    return this.count++;
  }
}

export class TerrainLod {
  /**
   *   range   distance (m) at full resolution at detail scale 1; every further level reaches twice as far.
   *           Default 240 cells (240 m on a 1 m grid), 192 in the mobile shader tier (tier.js, read here: set the
   *           tier before building the map); never below minRange.
   *   waters  the map's water bodies (see heightLevels)
   */
  constructor(terrain, { range = null, waters = [] } = {}) {
    this.terrain = terrain;
    this.last = terrain.res - 1;
    this.half = terrain.size / 2;
    // Levels up to the first one where a quadtree node (2 x 2 pieces) covers the whole map.
    let top = 0;
    while (PATCH * 2 * 2 ** top < this.last) top++;
    this.top = top;
    this.maxLevel = Math.min(MAX_LEVEL, top);
    this.levels = heightLevels(terrain, this.maxLevel + 2, waters);
    this._bounds();
    this.plainGeometry = plainPatchGeometry();
    this._plainErrors(waters);
    this.minRange = this._minRange();
    this.baseRange = range ?? (isMobileTier() ? 192 : 240) * terrain.cell;
    this.detailScale = 1;
    this.pieces = new PieceList();
    this.centre = new Vector3(NaN, NaN, NaN);
    this._zoom = 1;
    this._crowd = 1;
    this._selected = 0; // range of the current selection (0: none yet)

    const heights = { value: createLodHeightTexture(this.levels) };
    const grid = { value: new Vector4(terrain.cell, this.half, this.last, this.maxLevel) };
    const camera = { value: new Vector4() };
    const pass = () => ({
      uLodHeights: heights, uLodGrid: grid, uLodCamera: camera,
      uLodSkip: { value: 0 }, uLodPieces: { value: new Float32Array(MAX_PIECES) },
    });
    this._camera = camera.value;
    this.vertexGLSL = TERRAIN_LOD_GLSL; // for createTerrainMaterial
    /** Uniforms of the main pass (createTerrainMaterial) and of the shadow passes (depthMaterial). */
    this.uniforms = {
      ...pass(),
      uTerrainNormalMap: { value: createNormalTexture(terrain) },
      uTerrainNormalParams: { value: new Vector4((terrain.res - 1) / (terrain.res * terrain.size), 0.5, 0, 0) },
    };
    this.depthUniforms = pass();
    /** Numbers of the last main pass and of the shadow passes since the last update (for tests and tools). */
    this.stats = { pieces: 0, triangles: 0, shadow: [] };
  }

  /**
   * For every piece-sized square, for each level and the one above: the lowest and highest vertex (data)
   * and the steepest rise along +x, -x, +z, -z between neighbouring vertices (slope, metres per metre).
   */
  _bounds() {
    const { heights: H, res, cell } = this.terrain;
    this.bounds = [];
    // Pieces with vertices that a coarser level puts lower than the terrain (heightLevels).
    const lowered = new Map();
    const pieces = Math.max(1, Math.ceil(this.last / PATCH));
    for (let k = 1; k < this.levels.length; k++) {
      const { data, width: w } = this.levels[k], s = 2 ** k;
      for (let j = 0; j * s < this.last + s; j++) {
        for (let i = 0; i * s < this.last + s; i++) {
          const h = data[j * w + i], x = Math.min(i * s, this.last), z = Math.min(j * s, this.last);
          if (h >= H[z * res + x]) continue;
          for (const pz of new Set([Math.floor((z - 1) / PATCH), Math.floor(z / PATCH)])) {
            for (const px of new Set([Math.floor((x - 1) / PATCH), Math.floor(x / PATCH)])) {
              if (px < 0 || pz < 0 || px >= pieces || pz >= pieces) continue;
              const id = pz * pieces + px;
              lowered.set(id, Math.min(h, lowered.get(id) ?? Infinity));
            }
          }
        }
      }
    }
    for (let level = 0; level <= this.top + 1; level++) {
      const span = PATCH * 2 ** level, n = Math.max(1, Math.ceil(this.last / span));
      const data = new Float32Array(n * n * 2), slope = new Float32Array(n * n * 4);
      const below = this.bounds[level - 1];
      for (let z = 0; z < n; z++) {
        for (let x = 0; x < n; x++) {
          let lo = Infinity, hi = -Infinity, xp = 0, xn = 0, zp = 0, zn = 0;
          if (!below) {
            lo = lowered.get(z * n + x) ?? lo;
            for (let j = z * span; j <= Math.min(this.last, (z + 1) * span); j++) {
              const inner = j < Math.min(this.last, (z + 1) * span);
              for (let k = j * res + x * span, e = j * res + Math.min(this.last, (x + 1) * span); k <= e; k++) {
                const h = H[k];
                if (h < lo) lo = h;
                if (h > hi) hi = h;
                if (k < e) { const d = H[k + 1] - h; if (d > xp) xp = d; else if (-d > xn) xn = -d; }
                if (inner) { const d = H[k + res] - h; if (d > zp) zp = d; else if (-d > zn) zn = -d; }
              }
            }
            xp /= cell; xn /= cell; zp /= cell; zn /= cell;
          } else {
            for (let j = z * 2; j < Math.min(below.n, z * 2 + 2); j++) {
              for (let i = x * 2; i < Math.min(below.n, x * 2 + 2); i++) {
                const k = j * below.n + i, S = below.slope;
                lo = Math.min(lo, below.data[k * 2]);
                hi = Math.max(hi, below.data[k * 2 + 1]);
                xp = Math.max(xp, S[k * 4]); xn = Math.max(xn, S[k * 4 + 1]); zp = Math.max(zp, S[k * 4 + 2]); zn = Math.max(zn, S[k * 4 + 3]);
              }
            }
          }
          data[(z * n + x) * 2] = lo;
          data[(z * n + x) * 2 + 1] = hi;
          slope.set([xp, xn, zp, zn], (z * n + x) * 4);
        }
      }
      this.bounds.push({ n, span, data, slope });
    }
  }

  /**
   * bounds[level].error: how far (m) the surface of each piece moves when it is drawn plain; Infinity where water
   * would run dry or land would drown.
   */
  _plainErrors(waters) {
    const fill = plainFill(this.plainGeometry), { res } = this.terrain, { last } = this;
    const near = waters.length ? new Float32Array(res * res).fill(NaN) : null; // water level over every vertex
    for (const { mask, level, levels } of waters) for (let v = 0; v < mask.length; v++) if (mask[v]) near[v] = levels ? levels[v] : level;
    for (let level = 0; level <= this.maxLevel; level++) {
      const b = this.bounds[level], { data: H, width: w } = this.levels[level], s = 2 ** level, end = Math.ceil(last / s);
      b.error = new Float32Array(b.n * b.n);
      for (let z = 0; z < b.n; z++) for (let x = 0; x < b.n; x++) {
        const px = x * PATCH, pz = z * PATCH;
        const h = (i, j) => H[Math.min(pz + j, end) * w + Math.min(px + i, end)];
        let worst = 0;
        for (const f of fill) {
          const a = h(f[2], f[3]), own = h(f[0], f[1]), plain = a + (h(f[4], f[5]) - a) * f[8] + (h(f[6], f[7]) - a) * f[9];
          const d = Math.abs(plain - own);
          if (d > worst) worst = d;
          if (near && d > 0.02) {
            const water = near[Math.min((pz + f[1]) * s, last) * res + Math.min((px + f[0]) * s, last)];
            if (own < water ? plain > water - 0.1 : plain < water) { worst = Infinity; break; } // never true for NaN
          }
        }
        b.error[z * b.n + x] = worst;
      }
    }
  }

  /**
   * The smallest range that keeps neighbours crack-free: a node of level L - 1 touches the sphere
   * range * 2^(L-1), and none of its vertices may reach the distance where level L starts to morph.
   */
  _minRange() {
    let min = 0;
    for (let level = 0; level < this.maxLevel; level++) {
      const { data } = this.bounds[level + 1];
      let relief = 0;
      for (let k = 0; k < data.length; k += 2) relief = Math.max(relief, data[k + 1] - data[k]);
      const side = PATCH * 2 * 2 ** level * this.terrain.cell;
      min = Math.max(min, Math.hypot(side, side, relief) / ((2 * MORPH_START - 1) * 2 ** level));
    }
    return min * 1.001;
  }

  /** Geometric detail 0.6 .. 1: scales the distance of every level (not below minRange). Changes morph, never pop. */
  setDetailScale(s = 1) {
    this.detailScale = clamp(Number.isFinite(s) ? s : 1, 0.25, 1);
    return this;
  }

  /** Distance covered at full resolution right now. */
  get range() {
    return Math.max(this.minRange, this.baseRange * this.detailScale * this._zoom * this._crowd);
  }

  /** Select the pieces for this camera. Call once per frame, after the camera moved. */
  update(camera) {
    this.stats.shadow.length = 0;
    // A narrow field of view magnifies the distance (40 degrees and wider count as 1).
    const tan = camera.isPerspectiveCamera ? Math.tan((camera.fov * Math.PI) / 360) / (camera.zoom || 1) : 1;
    this._zoom = clamp(0.364 / tan, 1, 8);
    const p = camera.parent ? camera.getWorldPosition(_v) : _v.copy(camera.position);
    const range = this.range;
    if (this._selected === range && this.centre.equals(p)) return;
    this.centre.copy(p);
    this._selected = range;
    this.pieces.count = 0;
    this._node(this.top, 0, 0, this.bounds[this.top + 1]);
    this._camera.set(p.x, p.y, p.z, range);
  }

  /** Squared distance from the camera to the bounding box of square (x, z) of a bounds level. */
  _distance2(b, x, z) {
    const { centre: c, half } = this, side = b.span * this.terrain.cell;
    const k = (z * b.n + x) * 2;
    const x0 = x * side - half, z0 = z * side - half;
    const dx = Math.max(x0 - c.x, 0, c.x - Math.min(half, x0 + side));
    const dz = Math.max(z0 - c.z, 0, c.z - Math.min(half, z0 + side));
    const dy = Math.max(b.data[k] - c.y, 0, c.y - b.data[k + 1]);
    return dx * dx + dy * dy + dz * dz;
  }

  /** Node (x, z) of `level` covers 2 x 2 pieces of that level; b = bounds of its size. */
  _node(level, x, z, b) {
    const drawable = level <= this.maxLevel;
    const inner = level > 0 ? this._selected * 2 ** (level - 1) : 0; // closer than this: the next finer level
    const split = !drawable || (level > 0 && this._distance2(b, x, z) < inner * inner);
    const child = this.bounds[level];
    // Nearest quadrant first: the list comes out front to back.
    const side = b.span * this.terrain.cell;
    const fx = this.centre.x > (x + 0.5) * side - this.half ? 1 : 0, fz = this.centre.z > (z + 0.5) * side - this.half ? 1 : 0;
    const xFirst = Math.abs(this.centre.x - ((x + 0.5) * side - this.half)) < Math.abs(this.centre.z - ((z + 0.5) * side - this.half));
    for (let q = 0; q < 4; q++) {
      const far = q === 3 ? 3 : q === 0 ? 0 : (q === 1) === xFirst ? 1 : 2; // bit 0: other x side, bit 1: other z side
      const cx = x * 2 + (far & 1 ? 1 - fx : fx), cz = z * 2 + (far & 2 ? 1 - fz : fz);
      if (cx >= child.n || cz >= child.n) continue;
      if (split && (!drawable || this._distance2(child, cx, cz) < inner * inner)) {
        this._node(level - 1, cx, cz, child);
      } else this._emit(level, cx, cz, child);
    }
  }

  _emit(level, x, z, b) {
    const { pieces, half } = this, i = pieces.add();
    const side = b.span * this.terrain.cell, k = (z * b.n + x) * 2, o = i * 6, box = pieces.box;
    pieces.code[i] = x * 2 ** level + z * 2 ** level * 512 + level * 2 ** LEVEL_SHIFT;
    box[o] = x * side - half; box[o + 1] = b.data[k]; box[o + 2] = z * side - half;
    box[o + 3] = Math.min(half, (x + 1) * side - half); box[o + 4] = b.data[k + 1]; box[o + 5] = Math.min(half, (z + 1) * side - half);
    pieces.square[i] = (z * b.n + x) * 4;
    const error = b.error[z * b.n + x] * this._zoom;
    pieces.plain[i] = error === 0 || error * error < this._distance2(b, x, z) * PLAIN_ERROR ** 2 ? 1 : 0;
  }

  /**
   * Copies the codes of the pieces inside the camera's frustum into `out`; returns their number
   * (out.length + 1 when there were more). `light` (direction towards the light): also leaves out pieces that face it everywhere. Shadow passes draw
   * back faces only, so such pieces would leave no texel - under a high sun that is most of the ground.
   * With `split` the plain pieces are written from the end of `out` backwards; this.plainCount tells how many.
   */
  cull(camera, out, light = null, split = false) {
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_m, camera.coordinateSystem, camera.reversedDepth);
    const { count, code, box, plain } = this.pieces;
    let n = 0, even = 0;
    for (let i = 0, o = 0; i < count; i++, o += 6) {
      if (light) {
        // A triangle turns away from the light where the ground rises towards it by more than the light does.
        const S = this.bounds[code[i] >> LEVEL_SHIFT].slope, k = this.pieces.square[i];
        const rise = (light.x > 0 ? S[k] * light.x : -S[k + 1] * light.x) + (light.z > 0 ? S[k + 2] * light.z : -S[k + 3] * light.z);
        if (rise * 1.1 < light.y) continue; // 10 %: coarse and morphing triangles can be a bit steeper
      }
      _box.min.set(box[o], box[o + 1], box[o + 2]);
      _box.max.set(box[o + 3], box[o + 4], box[o + 5]);
      if (!_frustum.intersectsBox(_box)) continue;
      if (n + even === out.length) { n++; break; } // full: the farthest pieces are left out
      if (split && plain[i]) out[out.length - ++even] = code[i];
      else out[n++] = code[i];
    }
    this.plainCount = even;
    return n + even;
  }

  /**
   * Vertices per grid cell side for a shadow camera: 2 = every other vertex. A cascade wider than
   * 160 cells cannot resolve the difference (its texels are a good part of a cell).
   */
  shadowStep(camera) {
    return camera.isOrthographicCamera && (camera.right - camera.left) / (camera.zoom || 1) > 160 * this.terrain.cell ? 2 : 1;
  }

  /** Unit direction towards the light of an orthographic shadow camera (null for others). */
  lightDirection(camera) {
    return camera.isOrthographicCamera ? _light.setFromMatrixColumn(camera.matrixWorld, 2).normalize() : null;
  }

  _prepare(camera, uniforms, geometry, step, light = null) {
    const main = uniforms === this.uniforms;
    let n = this.cull(camera, uniforms.uLodPieces.value, light, main);
    if (n > MAX_PIECES) {
      // Only an ultra-wide view over a huge map gets here: from the next frame on a little coarser.
      n = MAX_PIECES;
      if (main) this._crowd = Math.max(0.25, this._crowd * 0.8);
    }
    const range = geometry.userData.ranges[step];
    uniforms.uLodSkip.value = step === 2 ? 1 : 0;
    geometry.setDrawRange(range[0], range[1]);
    const even = this.plainCount;
    if (main) this.plainGeometry.instanceCount = even;
    geometry.instanceCount = n - even;
    return { pieces: n, plain: even, triangles: ((n - even) * range[1] + even * this.plainGeometry.index.count) / 3 };
  }

  /**
   * The terrain mesh. `material` must read this.uniforms (createTerrainMaterial with { lod: this }).
   * It is one draw per pass; its child draws the plain pieces for the camera. Its bounds are those of the whole terrain. Its geometry is the
   * shared piece, so ray casts are not supported: use terrain.heightAt / terrain.toGeometry().
   */
  createMesh(material) {
    const geometry = patchGeometry();
    const { data } = this.bounds[this.top + 1];
    geometry.boundingBox = new Box3(new Vector3(-this.half, data[0], -this.half), new Vector3(this.half, data[1], this.half));
    geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new Sphere());
    const mesh = new Mesh(geometry, material);
    mesh.raycast = () => {};
    mesh.customDepthMaterial = this.createDepthMaterial();
    mesh.onBeforeRender = (renderer, scene, camera) => {
      if (!this._selected) this.update(camera);
      this.stats = Object.assign(this.stats, this._prepare(camera, this.uniforms, geometry, 1));
    };
    mesh.onBeforeShadow = (renderer, object, camera, shadowCamera, geo, depthMaterial) => {
      if (!this._selected) this.update(camera);
      this.stats.shadow.push(this._prepare(shadowCamera, this.depthUniforms, geometry, this.shadowStep(shadowCamera), depthMaterial.side === BackSide ? this.lightDirection(shadowCamera) : null));
      depthMaterial.uniformsNeedUpdate = true; // the cascades draw with the same material one after the other
    };
    // Right after its parent, which has filled the list of pieces for both.
    const plain = new Mesh(this.plainGeometry, material);
    this.plainGeometry.boundingBox = geometry.boundingBox;
    this.plainGeometry.boundingSphere = geometry.boundingSphere;
    plain.name = 'terrain-plain';
    plain.raycast = () => {};
    plain.receiveShadow = true;
    plain.renderOrder = RENDER_ORDER.terrain + 0.5;
    mesh.add(plain);
    return mesh;
  }

  /** Depth-only material with the same morph as the main pass. */
  createDepthMaterial() {
    return new ShaderMaterial({
      name: 'om-terrain-depth',
      uniforms: this.depthUniforms,
      vertexShader: `${TERRAIN_LOD_GLSL}
void main() {
  vec2 texel;
  float coarse;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(omTerrainVertex(position, texel, coarse), 1.0);
}`,
      fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
    });
  }

  dispose() {
    this.uniforms.uLodHeights.value.dispose();
    this.uniforms.uTerrainNormalMap.value.dispose();
  }

  /**
   * JS twin of omTerrainVertex for vertex (i, j) of a piece: { x, y, z, texel: [tx, tz], morph }.
   * `piece` = index into this.pieces.
   */
  vertexAt(piece, i, j, step = 1) {
    const { half, last, levels } = this, { cell } = this.terrain;
    const code = this.pieces.code[piece], level = code >> LEVEL_SHIFT;
    const k = level + (step === 2 ? 1 : 0), s = 1 << k;
    const at = (n, x, z) => {
      const end = (last + (1 << n) - 1) >> n;
      return levels[n].data[Math.min(z, end) * levels[n].width + Math.min(x, end)];
    };
    const px = (code & 511) * PATCH + (i << level), pz = ((code >> 9) & 511) * PATCH + (j << level);
    const qx = px >> k, qz = pz >> k;
    let tx = Math.min(px, last), tz = Math.min(pz, last), h = at(k, qx, qz), m = 0;
    if (level < this.maxLevel) {
      const c = this._camera;
      m = clamp((Math.hypot(tx * cell - half - c.x, h - c.y, tz * cell - half - c.z) / (c.w * (1 << level)) - MORPH_START) / (MORPH_END - MORPH_START));
      if (m > 0) {
        const ox = qx & 1;
        let oz = qz & 1;
        if (ox + oz === 2 && ((qx >> 1) + (qz >> 1)) & 1) oz = -1;
        const ax = (qx - ox) >> 1, az = (qz - oz) >> 1, bx = (qx + ox) >> 1, bz = (qz + oz) >> 1;
        const tax = Math.min(ax * 2 * s, last), taz = Math.min(az * 2 * s, last), tbx = Math.min(bx * 2 * s, last), tbz = Math.min(bz * 2 * s, last);
        const ha = at(k + 1, ax, az), hb = at(k + 1, bx, bz);
        const f = tbx !== tax ? (tx - tax) / (tbx - tax) : tbz !== taz ? (tz - taz) / (tbz - taz) : 0;
        if (m < 1) h += (ha + (hb - ha) * f - h) * m;
        else if (ox + oz === 1) { tx = tax; tz = taz; h = ha; }
        else h = ha + (hb - ha) * f;
      }
    }
    return { x: tx * cell - half, y: h, z: tz * cell - half, texel: [tx, tz], morph: m };
  }
}
