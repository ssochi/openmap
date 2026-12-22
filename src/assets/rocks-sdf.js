// Weathered-stone toolkit shared by src/assets/rocks*.js and props.js.
//
// A rock is a signed distance field: a smooth union of ellipsoids (boulders) or of battered
// buttresses (cliffs), cut by a few broad planes with soft bevels, then displaced by strata ledges,
// erosion grooves and cracks. bakeRock() turns the field into a model:
//   1. polygonise the field (one closed surface, so low-detail levels never tear), optionally
//      together with a turf / moss layer that lies on the up-facing rock and hangs over the lips;
//   2. decimate to the triangle budget (planes collapse to a few big triangles, edges keep theirs);
//   3. normals weighted by face area: big planes shade flat, the narrow bevels carry the rounding;
//   4. paint the vertices from the field itself: occlusion, sky exposure, worn convex edges, strata
//      tones, moss and lichen.
// Fields are plain functions (x, y, z) => distance (negative inside); they only need to be
// approximately distances near the surface.
import { Color, Vector3 } from 'three';
import { mixVerts, sdfMesh } from '../modeler/index.js';
import { Noise, TAU, clamp, lerp, smoothstep } from '../modeler/math.js';
import { faceIslands } from './lod.js';

export const col = (c) => new Color(c);
export const STONE = { color: '#ffffff', softness: 0.09 };
export const TURF = { color: '#ffffff', detail: 'painterly', soft: true, rim: 0.6 };

/** Smooth minimum / maximum with blend width k. */
export const smin = (a, b, k) => {
  const h = k - Math.abs(a - b);
  return h > 0 ? Math.min(a, b) - (h * h) / (4 * k) : Math.min(a, b);
};
export const smax = (a, b, k) => {
  const h = k - Math.abs(a - b);
  return h > 0 ? Math.max(a, b) + (h * h) / (4 * k) : Math.max(a, b);
};

/** Approximate distance to an axis-aligned ellipsoid of radii (a, b, c) at the origin. */
function ellipsoid(x, y, z, a, b, c) {
  const k0 = Math.hypot(x / a, y / b, z / c);
  const k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c));
  return k1 < 1e-9 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
}

/** Deterministic hash of two integers -> 0..1. */
export const hash2 = (i, j, seed = 0) => {
  let h = (Math.imul(i + 101, 374761393) ^ Math.imul(j + 57, 668265263) ^ Math.imul(seed + 7, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// ------------------------------------------------------------------ boulders

/**
 * A weathered boulder: smooth union of a few ellipsoids, planed by broad cuts with soft bevels.
 *   half: [a, b, c] radii; lobes: extra ellipsoids; cuts: number of planes; depth: [min, max] cut
 *   position as a fraction of the extent; bevel: blend width relative to the size;
 *   rough: warp amplitude relative to the size; cracks: number of joints; bury: fraction of the
 *   height below y = 0; flat: 0..1 how much the top cut is levelled.
 * Returns { field, bounds, size, height }.
 */
export function boulderField(rng, {
  half = [1, 0.75, 0.85], lobes = 2, cuts = 6, depth = [0.56, 0.8], bevel = 0.1, rough = 0.06, cracks = 0,
  bury = 0.22, flat = 0.4, chips = 0, lean = 0.2, spin = rng() * TAU,
} = {}) {
  const [a, b, c] = half;
  const size = Math.max(a, b, c);
  const E = [[0, 0, 0, a, b, c]];
  for (let i = 0; i < lobes; i++) {
    const t = rng() * TAU, s = rng.range(0.5, 0.78);
    E.push([Math.cos(t) * a * 0.55, rng.range(-0.35, 0.25) * b, Math.sin(t) * c * 0.55,
      a * s * rng.range(0.85, 1.15), b * s * rng.range(0.9, 1.25), c * s * rng.range(0.85, 1.15)]);
  }
  const support = (n) => Math.max(...E.map(([x, y, z, ra, rb, rc]) => x * n[0] + y * n[1] + z * n[2] + Math.hypot(ra * n[0], rb * n[1], rc * n[2])));
  const P = [];
  const cut = (n, k) => {
    const l = Math.hypot(...n);
    n = n.map((v) => v / l);
    P.push([n[0], n[1], n[2], support(n) * k]);
  };
  // One dominant top plane, then faces spread around the sides (golden angle) with varied lean.
  cut([rng.range(-1, 1) * (1 - flat), 1.6, rng.range(-1, 1) * (1 - flat)], rng.range(0.68, 0.84));
  const a0 = rng() * TAU;
  for (let i = 1; i < cuts; i++) {
    const t = a0 + i * 2.4 + rng.range(-0.35, 0.35);
    cut([Math.cos(t), rng.range(-0.12, 0.62), Math.sin(t)], rng.range(depth[0], depth[1]));
  }
  const C = [];
  for (let i = 0; i < cracks; i++) {
    const t = rng() * TAU, l = rng.range(-0.35, 0.35);
    // A joint opens at one side of the stone and closes towards the other.
    const o = t + rng.sign() * Math.PI / 2;
    C.push({ n: [Math.cos(t), l, Math.sin(t)], o: [Math.cos(o) / size, rng.range(0.2, 0.7) / size, Math.sin(o) / size], d: rng.range(-0.4, 0.4) * a, w: size * rng.range(0.085, 0.11), deep: size * rng.range(0.14, 0.2), ph: rng() * 9 });
  }
  // Broken corners: a notch between two planes, one of them close to level.
  const K = [];
  for (let i = 0; i < chips; i++) {
    const t = rng() * TAU, l = rng.range(0.1, 0.4);
    const n1 = [Math.cos(t) / Math.hypot(1, l), l / Math.hypot(1, l), Math.sin(t) / Math.hypot(1, l)];
    const t2 = t + rng.range(-0.5, 0.5), n2 = [Math.cos(t2) * 0.3, 0.954, Math.sin(t2) * 0.3];
    K.push([...n1, support(n1) * rng.range(0.42, 0.58), ...n2, b * rng.range(-0.1, 0.4)]);
  }
  const noise = new Noise(rng.int(1, 1e6));
  const f = 0.75 / size, amp = size * rough, k = size * bevel, ku = size * 0.35;
  const cs = Math.cos(spin), sn = Math.sin(spin);
  const lx = rng.range(-lean, lean), lz = rng.range(-lean, lean);
  const y0 = b * (1 - bury * 2) * 0.8;
  const field = (X, Y, Z) => {
    // World -> rock space: spin, lean (shear), lift.
    Y -= y0;
    let x = X * cs + Z * sn + Y * lx, y = Y, z = -X * sn + Z * cs + Y * lz;
    const wx = noise.noise3(x * f, y * f, z * f), wy = noise.noise3(x * f + 31, y * f, z * f), wz = noise.noise3(x * f, y * f + 17, z * f);
    x += wx * amp; y += wy * amp; z += wz * amp;
    let d = Infinity;
    for (const e of E) d = smin(d, ellipsoid(x - e[0], y - e[1], z - e[2], e[3], e[4], e[5]), ku);
    if (d > size * 0.6) return d;
    for (const p of P) d = smax(d, x * p[0] + y * p[1] + z * p[2] - p[3], k);
    for (const q of K) d = smax(d, smin(x * q[0] + y * q[1] + z * q[2] - q[3], x * q[4] + y * q[5] + z * q[6] - q[7], k * 0.5), k * 0.5);
    for (const q of C) {
      const u = Math.abs(x * q.n[0] + y * q.n[1] + z * q.n[2] - q.d + wy * amp * 1.5 + Math.sin(y * 3 / size + q.ph) * size * 0.03);
      const open = smoothstep(0.1, 0.75, x * q.o[0] + y * q.o[1] + z * q.o[2]);
      if (u < q.w * open) d += (1 - u / (q.w * open)) * q.deep * open;
    }
    return d;
  };
  const R = size * 1.32 + b * lean;
  return { field, bounds: [[-R, -Math.min(b * 0.4, size * 0.3), -R], [R, y0 + b * 1.35, R]], size, height: y0 + b * 0.85 };
}

// ------------------------------------------------------------------ strata

/**
 * Irregular beds between y0 and y1: thick hard beds and thin soft ones that weather back.
 * Returns { offset(yy, cell, u), index(yy), soft(yy), top } where yy is the (wavering) height.
 * u (about -1..1) is the position across the cell: beds of one cell are yawed against each other.
 *   beds: approximate number of hard beds; ledge: how far beds step in and out (m); weld: share of beds fused to the one below
 */
export function strataBeds(rng, { y0, y1, beds = 5, ledge = 0.25, recess = 0.18, softBeds = 0.55, blend = 0.12, cap = true, weld = 0.35 }) {
  const list = [];
  let y = y0;
  const mean = (y1 - y0) / beds;
  const seed = rng.int(1, 1e6);
  while (y < y1 - mean * 0.35) {
    let h = mean * (rng.chance(0.3) ? rng.range(0.4, 0.65) : rng.range(0.85, 1.6));
    if (y + h > y1 - mean * 0.4) h = y1 - y;
    list.push({ y0: y, y1: y + h, out: rng.range(-0.5, 0.5) * ledge, soft: 0, lip: rng.range(0.1, 0.5) * recess });
    y += h;
    if (y < y1 - mean * 0.6 && rng.chance(softBeds)) {
      const s = mean * rng.range(0.14, 0.24);
      list.push({ y0: y, y1: y + s, out: -recess * rng.range(0.7, 1.25), soft: 1, lip: 0 });
      y += s;
    }
  }
  const last = list[list.length - 1];
  last.y1 = Infinity;
  if (cap) { last.out = clamp(last.out, ledge * 0.05, ledge * 0.25); last.lip = recess * 0.4; last.cap = true; }
  const n = list.length;
  const at = (yy) => { let i = 0; while (i < n - 1 && yy >= list[i].y1) i++; return i; };
  // In places a bed is welded to the one below it (no recess, same set-back): blocks of one, two or
  // three beds instead of a regular masonry grid.
  const eff = (i, cell) => { while (i > 0 && !list[i].cap && hash2(i, cell, seed + 9) < weld) i--; return i; };
  const outOf = (i, cell, yy, u) => {
    i = eff(i, cell);
    const b = list[i];
    const t = clamp((yy - b.y0) / Math.min(b.y1 - b.y0, mean));
    const j = 1 - b.soft * 0.8;
    // Every bed of every buttress is its own block: set-back, batter and yaw differ a little.
    return b.out + ((hash2(i, cell, seed) - 0.5) * 0.9 + (hash2(i, cell, seed + 1) - 0.5) * 0.8 * (t - 0.5)
      + (hash2(i, cell, seed + 2) - 0.5) * u * 1.1) * ledge * j + b.lip * (t - 0.5);
  };
  return {
    list,
    index: at,
    soft: (yy) => list[at(yy)].soft,
    tone: (yy) => hash2(at(yy), 5, seed),
    offset(yy, cell = 0, u = 0) {
      const i = at(yy);
      let o = outOf(i, cell, yy, u);
      // Blend across the bedding planes so ledges have worn, rounded edges.
      const b = list[i];
      if (i < n - 1 && b.y1 - yy < blend) o = lerp(o, outOf(i + 1, cell, yy, u), 0.5 * (1 - (b.y1 - yy) / blend));
      else if (i > 0 && yy - b.y0 < blend) o = lerp(o, outOf(i - 1, cell, yy, u), 0.5 * (1 - (yy - b.y0) / blend));
      return o;
    },
  };
}

// ------------------------------------------------------------------ turf / moss layer

/**
 * A layer lying on the up-facing parts of a rock field and hanging over the lips.
 *   thickness (m), drape(x, y, z) -> how far below a top the layer hangs (m; <= 0 = bare),
 *   root: how far inside the rock the layer looks for a top (ignores ledges narrower than this).
 * Returns a field to be united with the rock (see bakeRock's `turf`).
 */
export function turfField(rock, { thickness = 0.14, drape, root = 0.3, eps = 0.05, taper = 0.5 }) {
  return (x, y, z, d = rock(x, y, z)) => {
    if (d > thickness * 1.6 || d < -root) return Math.max(d - thickness, thickness);
    const hang = drape(x, y, z);
    if (hang <= 0) return Math.max(d - thickness, thickness);
    // Step into the rock behind the face, then up: free sky there means a top is close.
    let gx = rock(x + eps, y, z) - d, gy = rock(x, y + eps, z) - d, gz = rock(x, y, z + eps) - d;
    const l = Math.hypot(gx, gy, gz) || 1;
    gx /= l; gy /= l; gz /= l;
    if (gy < -0.35) return Math.max(d - thickness, thickness); // undersides stay bare
    const r = d + root;
    const s = rock(x - gx * r, y + hang, z - gz * r);
    // Thinner towards the ragged lower edge.
    const th = thickness * (taper + (1 - taper) * clamp(s / (root * 0.8)));
    return Math.max(d - th, -s * 0.8);
  };
}

// ------------------------------------------------------------------ baking

const _n = new Vector3(), _c = new Color();

/** Area-weighted vertex normals after splitting the edges sharper than `crease` degrees. */
export function stoneNormals(mesh, { crease = 50, up = 0.25, softMats = null } = {}) {
  const cos = Math.cos((crease * Math.PI) / 180);
  const n0 = new Vector3(), n1 = new Vector3();
  const sharp = [];
  for (const e of mesh.edges().values()) {
    if (e.faces.length !== 2) continue;
    const f0 = e.faces[0].f, f1 = e.faces[1].f;
    if (f0.mat !== f1.mat) { sharp.push([e.a, e.b]); continue; }
    if (softMats && softMats.has(f0.mat)) continue;
    if (f0.normal(n0).dot(f1.normal(n1)) < cos) sharp.push([e.a, e.b]);
  }
  if (sharp.length) mesh.splitEdges(sharp);
  mesh.autoSmoothAngle = null;
  const acc = new Map();
  for (const f of mesh.faces) {
    f.smooth = true;
    const w = Math.pow(f.area(), 1.4);
    f.normal(n0);
    const soft = softMats && softMats.has(f.mat);
    for (const v of f.v) {
      let a = acc.get(v);
      if (!a) acc.set(v, (a = { n: new Vector3(), soft }));
      a.n.addScaledVector(n0, w);
    }
  }
  for (const [v, a] of acc) {
    if (a.n.lengthSq() < 1e-20) a.n.set(0, 1, 0);
    v.n = a.n.normalize().clone();
    if (a.soft) { v.n.y += up; v.n.normalize(); }
  }
  return mesh;
}

/**
 * Same field, evaluated exactly only near the surface: elsewhere a coarse lattice (3 voxels) answers.
 * Sampling a grid through it costs a quarter of the evaluations.
 */
function banded(f, bounds, voxel) {
  const h = voxel * 3, pad = h * 2, band = voxel * 3.4;
  const o = bounds[0].map((v) => v - pad), n = bounds[1].map((v, i) => Math.ceil((v + pad - o[i]) / h) + 2);
  const g = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0, q = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) g[q++] = f(o[0] + i * h, o[1] + j * h, o[2] + k * h);
  const sy = n[0], sz = n[0] * n[1];
  return (x, y, z) => {
    const u = (x - o[0]) / h, v = (y - o[1]) / h, w = (z - o[2]) / h;
    const i = Math.floor(u), j = Math.floor(v), k = Math.floor(w);
    if (i < 0 || j < 0 || k < 0 || i > n[0] - 2 || j > n[1] - 2 || k > n[2] - 2) return f(x, y, z);
    const a = u - i, b = v - j, c = w - k, q = i + sy * j + sz * k;
    const d = (((g[q] * (1 - a) + g[q + 1] * a) * (1 - b) + (g[q + sy] * (1 - a) + g[q + sy + 1] * a) * b) * (1 - c)
      + ((g[q + sz] * (1 - a) + g[q + sz + 1] * a) * (1 - b) + (g[q + sz + sy] * (1 - a) + g[q + sz + sy + 1] * a) * b) * c);
    return Math.abs(d) > band ? d : f(x, y, z);
  };
}

/** Drop loose crumbs: islands with fewer than `share` of the faces. */
function dropCrumbs(mesh, share = 0.02) {
  const islands = faceIslands(mesh.faces);
  if (islands.length < 2) return;
  const min = mesh.faces.length * share;
  mesh.faces = islands.filter((l) => l.length >= min).flat();
}

/**
 * Field -> finished, painted rock.
 *   field, bounds       the rock (see boulderField); a flat cap at the bottom of the bounds is removed
 *   turf                optional turfField()
 *   voxel, tris         sampling step and triangle budget
 *   keep(x, y, z)       optional: false drops faces (hidden backs)
 *   paint               options of paintStone()
 */
export function bakeRock(field, { bounds, voxel, tris, turf = null, keep = null, crease = 50, paint, turfMaterial = TURF, material = STONE, crumbs = 0.02, mode = 'voxel' }) {
  const f = turf ? (x, y, z) => { const d = field(x, y, z); return Math.min(d, turf(x, y, z, d)); } : field;
  const m = sdfMesh(banded(f, bounds, voxel), { bounds, voxel, mode });
  const yb = bounds[0][1] + voxel * 0.3;
  m.faces = m.faces.filter((q) => !q.v.every((v) => v.p.y < yb) && (!keep || q.v.some((v) => keep(v.p.x, v.p.y, v.p.z))));
  if (crumbs) dropCrumbs(m, crumbs);
  m.materials = [{ ...material }];
  if (turf) {
    const slot = m.materialSlot({ ...turfMaterial });
    splitAlong(m, ({ p }) => { const d = field(p.x, p.y, p.z); return d - turf(p.x, p.y, p.z, d) - voxel * 0.15; }, slot);
    dropSpecks(m, voxel * voxel * 30);
  }
  let count = 0;
  for (const q of m.faces) count += q.v.length - 2;
  if (count > tris) m.decimate({ count: tris, colorWeight: 0, boundaryWeight: 1.5 });
  m.selectAll();
  stoneNormals(m, { crease, softMats: turf ? new Set([1]) : null });
  if (paint) paintStone(m, field, paint);
  return m;
}

/**
 * Triangulate the mesh, cut the triangles along the zero line of level(vert) and give the positive
 * side material `slot`: the border between two materials follows the line, not the sampling grid.
 */
function splitAlong(mesh, level, slot) {
  mesh.selectAll().triangulate();
  const L = new Map();
  for (const v of mesh.verts()) { const l = level(v); L.set(v, Math.abs(l) < 1e-6 ? 1e-6 : l); }
  const cuts = new Map(), id = new Map();
  let n = 0;
  for (const v of L.keys()) id.set(v, n++);
  const cutOf = (a, b) => {
    const key = id.get(a) < id.get(b) ? id.get(a) * n + id.get(b) : id.get(b) * n + id.get(a);
    let v = cuts.get(key);
    if (!v) {
      const la = L.get(a), lb = L.get(b);
      // Snap away from the ends so that no slivers appear.
      cuts.set(key, (v = mixVerts([a, b], [1 - clamp(la / (la - lb), 0.12, 0.88), clamp(la / (la - lb), 0.12, 0.88)])));
    }
    return v;
  };
  const out = [];
  for (const f of mesh.faces) {
    const s = f.v.map((v) => L.get(v) > 0);
    const c = s[0] + s[1] + s[2];
    if (c === 0 || c === 3) { f.mat = c ? slot : 0; out.push(f); continue; }
    const i = s.findIndex((q) => q === (c === 1)); // the lone corner
    const a = f.v[i], b = f.v[(i + 1) % 3], d = f.v[(i + 2) % 3];
    const ab = cutOf(a, b), ad = cutOf(a, d);
    const t = f.like([a, ab, ad]), q = f.like([ab, b, d]), r = f.like([ab, d, ad]);
    t.mat = c === 1 ? slot : 0;
    q.mat = r.mat = c === 1 ? 0 : slot;
    out.push(t, q, r);
  }
  mesh.faces = out;
}

/** Give patches of one material smaller than `area` to the material around them. */
function dropSpecks(mesh, area) {
  for (const mat of [0, 1]) {
    for (const island of faceIslands(mesh.faces.filter((f) => f.mat === mat))) {
      let a = 0;
      for (const f of island) a += f.area();
      if (a < area) for (const f of island) f.mat = 1 - mat;
    }
  }
}

/**
 * Vertex colours for stone (material 0) and turf / moss (material 1), read off the field.
 *   base, top           shaded / sun-bleached stone colours
 *   size                feature size (m): radius of the occlusion and the edge test
 *   height              visible height (m), for the vertical gradient
 *   edge (0..1)         sun-bleached convex edges;  ao (0..1) crevices and undersides
 *   beds, waver, strata per-bed tones (strataBeds, height warp, colour of the soft beds)
 *   tint, tintAmount    lichen / moss on up- and north-facing (-Z) stone
 *   grass, turfDark     turf colours;  drift: hue drift of the whole stone (-1 cool .. 1 warm)
 */
export function paintStone(mesh, field, {
  seed = 1, base, top, size = 1, height = null, edge = 0.75, ao = 0.75, beds = null, waver = null, strata = null, strataAmount = 0.5,
  tint = null, tintAmount = 0, tintScale = null, tintMinY = 0.05, grass = null, grassDark = null, drift = 0, north = 0.35, ground = true,
}) {
  const nz = new Noise(seed);
  const cb = col(base), ct = col(top), cs = strata ? col(strata) : null, tc = tint ? col(tint) : null;
  const cg = grass ? col(grass) : null;
  const cgd = grassDark ? col(grassDark) : cg ? cg.clone().multiplyScalar(0.55) : null;
  const cgl = cg ? cg.clone().lerp(col('#c9c98a'), 0.18) : null;
  const sun = ct.clone().lerp(col('#fff3dc'), 0.45);
  const cold = cb.clone().multiplyScalar(0.55); cold.r *= 0.92; cold.b *= 1.14;
  const H = height ?? Math.max(mesh.bounds().max.y, 1e-3);
  const F = 0.35 / size, fine = 1.5 / size, ts = tintScale ?? 1.1 / size;
  const g = ground ? (x, y, z) => Math.min(field(x, y, z), y + size * 0.05) : field;
  const verts = mesh.verts();
  const mat = new Map();
  for (const f of mesh.faces) for (const v of f.v) mat.set(v, f.mat);
  const steps = [[0.1, 0.4], [0.28, 0.35], [0.7, 0.25]];
  for (const v of verts) {
    const { x, y, z } = v.p, n = v.n;
    // Occlusion along the normal, and how much sky a point sees from above.
    let occ = 0, sky = 0;
    for (const [h, w] of steps) {
      const r = h * size;
      const o = r * 0.15;
      occ += w * (1 - clamp(g(x + n.x * (r + o), y + n.y * (r + o), z + n.z * (r + o)) / r));
      sky += w * (1 - clamp(g(x + n.x * r * 0.5, y + n.y * r * 0.5 + r, z + n.z * r * 0.5) / r));
    }
    occ = clamp(occ * 0.75 + sky * 0.35);
    if (mat.get(v) === 1) {
      const e = nz.fbm(x * 0.9, y * 0.9, z * 0.9, { octaves: 2 });
      const l = clamp(0.62 + e * 0.7) * smoothstep(-0.1, 0.75, n.y);
      _c.copy(cgd).lerp(cg, clamp(0.25 + l * 1.1));
      if (l > 0.55) _c.lerp(cgl, (l - 0.55) * 1.4);
      _c.multiplyScalar(1 - occ * 0.35);
      v.col = _c.clone();
      continue;
    }
    // Convexity: the mean field value on a small ring around the point (positive on edges).
    const r = size * 0.13;
    _n.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0).cross(n).normalize();
    const bx = n.y * _n.z - n.z * _n.y, by = n.z * _n.x - n.x * _n.z, bz = n.x * _n.y - n.y * _n.x;
    const cv = (field(x + _n.x * r, y + _n.y * r, z + _n.z * r) + field(x - _n.x * r, y - _n.y * r, z - _n.z * r)
      + field(x + bx * r, y + by * r, z + bz * r) + field(x - bx * r, y - by * r, z - bz * r)) / (4 * r);
    const convex = clamp(cv * 3.6), concave = clamp(-cv * 3);
    const patch = nz.fbm(x * F, y * F * 1.4, z * F, { octaves: 2 });
    const grain = nz.fbm(x * fine + 9, y * fine, z * fine, { octaves: 2 });
    const upness = smoothstep(-0.5, 0.95, n.y);
    const plane = nz.noise3(n.x * 1.7 + 21, n.y * 1.7, n.z * 1.7); // every plane gets its own shade
    const t = clamp(0.24 + 0.46 * upness + 0.24 * clamp(y / H) + patch * 0.4 + plane * 0.3);
    _c.copy(cb).lerp(ct, t).multiplyScalar(lerp(0.84, 1.08, smoothstep(0.1, 0.8, t)));
    if (beds) {
      const yy = y + (waver ? waver(x, z) : 0);
      const k = beds.soft(yy) ? 0.8 : beds.tone(yy) < 0.3 ? 0.35 : 0;
      if (cs && k) _c.lerp(_c2.copy(cs).lerp(ct, t * 0.35), k * strataAmount);
      _c.multiplyScalar(1 + (beds.tone(yy) - 0.5) * 0.12);
    }
    _c.multiplyScalar(1 + grain * 0.16);
    if (beds) { // water stains running down the faces
      const st = nz.fbm(x * F * 4 + 50, y * F * 0.45, z * F * 4, { octaves: 2 });
      _c.multiplyScalar(1 - 0.32 * smoothstep(0.05, 0.4, st) * (1 - Math.abs(n.y)));
    }
    // Warm bleached edges and tops, cool dark crevices.
    _c.lerp(sun, edge * clamp(convex * 0.75 + smoothstep(0.75, 1, n.y) * 0.3) * (1 - occ) * 0.8);
    const dark = clamp(ao * (occ * 1.05 + concave * 0.45));
    _c.lerp(cold, dark * 0.75).multiplyScalar(1 - dark * 0.28);
    const w = drift * 0.05 + patch * 0.05;
    _c.r *= 1 + w; _c.b *= 1 - w;
    if (tc && tintAmount > 0) {
      const e = nz.fbm(x * ts, y * ts + 40, z * ts, { octaves: 3 });
      const up = n.y * 0.9 - n.z * north + e * 0.75 + concave * 0.15;
      const thr = 1.05 - tintAmount * 1.15;
      const k = smoothstep(thr - 0.16, thr + 0.16, up) * smoothstep(tintMinY - 0.05, tintMinY + 0.2, y / H);
      _c.lerp(_c2.copy(tc).multiplyScalar(0.72 + 0.4 * upness - dark * 0.3), k * 0.85);
    }
    v.col = _c.clone();
  }
  return mesh;
}
const _c2 = new Color();
