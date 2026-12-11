// Decimate modifier (Blender: Decimate > Collapse and Decimate > Un-Subdivide).
//
// decimate() is a Garland-Heckbert quadric-error-metric edge collapse on a triangulated
// working copy. Feature edges (boundaries, material / face-colour borders, UV seams, marked
// seams and sharp edges, optional dihedral angle) get perpendicular constraint planes and may
// only slide along themselves; feature corners are pinned. Collapses that break the link
// condition (non-manifold result), pinch a boundary or flip a triangle are rejected, so closed
// manifold input stays closed manifold. Vertex attributes (colour, wind, vertex groups, custom
// normals) are interpolated along the collapsed edge and UVs are re-interpolated per corner.
import { Color } from 'three';
import { PolyMesh, edgeKey, triangulateFace } from '../PolyMesh.js';
import { axisVector } from '../math.js';

const P = PolyMesh.prototype;
const WHITE = new Color(1, 1, 1);
const MARKS = ['crease', 'sharp', 'seam', 'bevel', 'sel'];

// ------------------------------------------------------------------ min-heap

/** Binary min-heap of { cost, key } records; ties broken by key (deterministic). */
class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  static less(x, y) { return x.cost < y.cost || (x.cost === y.cost && x.key < y.key); }
  push(x) {
    const a = this.a;
    let i = a.length;
    a.push(x);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!Heap.less(x, a[p])) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = x;
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      let i = 0;
      const n = a.length;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= n) break;
        const r = l + 1;
        const c = r < n && Heap.less(a[r], a[l]) ? r : l;
        if (!Heap.less(a[c], last)) break;
        a[i] = a[c];
        i = c;
      }
      a[i] = last;
    }
    return top;
  }
}

// ---------------------------------------------------------------- quadrics
// Q = [a2, ab, ac, ad, b2, bc, bd, c2, cd, d2] for planes a x + b y + c z + d = 0.

function addPlane(Q, o, a, b, c, d, w) {
  Q[o] += w * a * a; Q[o + 1] += w * a * b; Q[o + 2] += w * a * c; Q[o + 3] += w * a * d;
  Q[o + 4] += w * b * b; Q[o + 5] += w * b * c; Q[o + 6] += w * b * d;
  Q[o + 7] += w * c * c; Q[o + 8] += w * c * d; Q[o + 9] += w * d * d;
}

function evalQ(q, x, y, z) {
  return q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x +
    q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
}

/** Minimise q along the segment a + t (b - a), t in [0, 1]. Returns t. */
function lineSolve(q, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  // A d
  const adx = q[0] * dx + q[1] * dy + q[2] * dz;
  const ady = q[1] * dx + q[4] * dy + q[5] * dz;
  const adz = q[2] * dx + q[5] * dy + q[7] * dz;
  const den = adx * dx + ady * dy + adz * dz;
  if (!(den > 1e-30)) return 0.5;
  const num = adx * ax + ady * ay + adz * az + q[3] * dx + q[6] * dy + q[8] * dz;
  const t = -num / den;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** Solve A p = -b. Returns false when A is ill-conditioned. */
function fullSolve(q, out) {
  const a = q[0], b = q[1], c = q[2], d = q[4], e = q[5], f = q[7];
  const c00 = d * f - e * e, c01 = c * e - b * f, c02 = b * e - c * d;
  const det = a * c00 + b * c01 + c * c02;
  const scale = Math.max(Math.abs(a), Math.abs(d), Math.abs(f));
  if (!(Math.abs(det) > 1e-9 * scale * scale * scale) || scale === 0) return false;
  const c11 = a * f - c * c, c12 = b * c - a * e, c22 = a * d - b * b;
  const rx = -q[3], ry = -q[6], rz = -q[8];
  const inv = 1 / det;
  out[0] = (c00 * rx + c01 * ry + c02 * rz) * inv;
  out[1] = (c01 * rx + c11 * ry + c12 * rz) * inv;
  out[2] = (c02 * rx + c12 * ry + c22 * rz) * inv;
  return true;
}

// ------------------------------------------------------------ attributes

/** s = lerp(s, r, t) for every point-domain attribute. */
function mixInto(s, r, t) {
  if (t <= 0) return;
  if (s.col || r.col) {
    const a = s.col || WHITE, b = r.col || WHITE;
    s.col = new Color(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
  }
  s.wind += (r.wind - s.wind) * t;
  if (s.g || r.g) {
    const out = {};
    const sg = s.g || {}, rg = r.g || {};
    for (const k in sg) out[k] = sg[k] * (1 - t) + (rg[k] || 0) * t;
    for (const k in rg) if (!(k in out)) out[k] = rg[k] * t;
    s.g = out;
  }
  if (s.n && r.n) s.n.lerp(r.n, t).normalize();
}

const sameColor = (a, b) => (a === b) || (!!a && !!b && Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) < 1e-4);

// ------------------------------------------------------------------ decimate

/**
 * Decimate (Collapse). Reduces the triangle count with quadric edge collapses.
 *   decimate(0.3)                            keep 30 % of the triangles (Blender's Ratio)
 *   decimate({ count: 500 })                 target triangle count
 *   decimate({ maxError: 0.01 })             every collapse whose error (metres) stays below 0.01
 * Options:
 *   preserveBoundary = true   open borders only slide along themselves
 *   preserveSharp    = true   edges marked sharp are kept; a number (degrees) also keeps edges sharper than it
 *   preserveSeams    = true   UV seams and marked seams are kept
 *   preserveMaterials= true   borders between materials / face colours are kept
 *   lock             = false  pin every vertex on a preserved feature (no sliding)
 *   symmetry         = null   'x' | 'y' | 'z': collapse mirrored pairs together (mirror-symmetric input)
 *   triangulate      = false  false re-joins untouched triangle pairs of source quads
 *   colorWeight      = 1      penalty for collapsing across vertex-colour changes
 *   boundaryWeight   = 4      strength of the feature constraint planes
 * Output faces inherit material / smooth / tags / face colour from their source face.
 */
P.decimate = function decimate(opts = {}) {
  if (typeof opts === 'number') opts = { ratio: opts };
  const {
    ratio = null, count = null, maxError = null,
    preserveBoundary = true, preserveSharp = true, preserveSeams = true, preserveMaterials = true,
    lock = false, symmetry = null, triangulate = false,
    colorWeight = 1, boundaryWeight = 4, minNormalDot = 0.05,
  } = opts;

  const verts = this.verts();
  const nv = verts.length;
  const srcFaces = this.faces;
  const hasUV = srcFaces.some((f) => f.uv);

  // --- triangulated working copy
  const tvList = [], tsrcList = [], tuvList = [];
  srcFaces.forEach((f, fi) => {
    if (f.v.length < 3) return;
    for (const t of triangulateFace(f)) {
      const a = f.v[t[0]].i, b = f.v[t[1]].i, c = f.v[t[2]].i;
      if (a === b || b === c || a === c) continue;
      tvList.push(a, b, c);
      tsrcList.push(fi);
      if (hasUV) for (const k of t) { const u = f.uv ? f.uv[k] : [0, 0]; tuvList.push(u[0], u[1]); }
    }
  });
  const nt = tsrcList.length;
  const tv = Int32Array.from(tvList);
  const tsrc = Int32Array.from(tsrcList);
  const tuv = hasUV ? Float64Array.from(tuvList) : null;
  const talive = new Uint8Array(nt).fill(1);
  let aliveTris = nt;

  let target = 0;
  if (ratio !== null) target = Math.round(Math.max(0, Math.min(1, ratio)) * nt);
  if (count !== null) target = Math.max(target, Math.round(count));
  if (ratio === null && count === null && maxError === null) target = Math.round(nt * 0.5);
  if (aliveTris <= target || nt === 0) return this;

  const pos = new Float64Array(nv * 3);
  verts.forEach((v, i) => { pos[3 * i] = v.p.x; pos[3 * i + 1] = v.p.y; pos[3 * i + 2] = v.p.z; });
  const vt = Array.from({ length: nv }, () => []);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) vt[tv[3 * t + k]].push(t);

  // --- quadrics
  const Q = new Float64Array(nv * 10);
  const Qw = new Float64Array(nv);
  const tn = new Float64Array(nt * 3); // unit normals of the input triangles
  for (let t = 0; t < nt; t++) {
    const a = tv[3 * t], b = tv[3 * t + 1], c = tv[3 * t + 2];
    const ux = pos[3 * b] - pos[3 * a], uy = pos[3 * b + 1] - pos[3 * a + 1], uz = pos[3 * b + 2] - pos[3 * a + 2];
    const vx = pos[3 * c] - pos[3 * a], vy = pos[3 * c + 1] - pos[3 * a + 1], vz = pos[3 * c + 2] - pos[3 * a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-30) continue;
    nx /= len; ny /= len; nz /= len;
    tn[3 * t] = nx; tn[3 * t + 1] = ny; tn[3 * t + 2] = nz;
    const d = -(nx * pos[3 * a] + ny * pos[3 * a + 1] + nz * pos[3 * a + 2]);
    const area = len * 0.5;
    for (const v of [a, b, c]) { addPlane(Q, 10 * v, nx, ny, nz, d, area); Qw[v] += area; }
  }

  // --- edges and features
  const ekey = (a, b) => (a < b ? a * nv + b : b * nv + a);
  const edgeTris = new Map();
  for (let t = 0; t < nt; t++) {
    for (let k = 0; k < 3; k++) {
      const key = ekey(tv[3 * t + k], tv[3 * t + (k + 1) % 3]);
      const l = edgeTris.get(key);
      if (l) l.push(t); else edgeTris.set(key, [t]);
    }
  }
  const cornerUV = (t, v) => {
    const k = tv[3 * t] === v ? 0 : tv[3 * t + 1] === v ? 1 : 2;
    return 6 * t + 2 * k;
  };
  const uvDiffer = (t0, t1, v) => {
    const i = cornerUV(t0, v), j = cornerUV(t1, v);
    return Math.abs(tuv[i] - tuv[j]) + Math.abs(tuv[i + 1] - tuv[j + 1]) > 1e-6;
  };
  const cosSharp = typeof preserveSharp === 'number' ? Math.cos((preserveSharp * Math.PI) / 180) : null;
  const feature = new Set();
  const fdeg = new Int32Array(nv);
  const locked = new Uint8Array(nv);
  const featurePlane = (a, b, t) => {
    const ex = pos[3 * b] - pos[3 * a], ey = pos[3 * b + 1] - pos[3 * a + 1], ez = pos[3 * b + 2] - pos[3 * a + 2];
    const nx = tn[3 * t], ny = tn[3 * t + 1], nz = tn[3 * t + 2];
    let mx = ey * nz - ez * ny, my = ez * nx - ex * nz, mz = ex * ny - ey * nx;
    const len = Math.hypot(mx, my, mz);
    if (len < 1e-30) return;
    mx /= len; my /= len; mz /= len;
    const d = -(mx * pos[3 * a] + my * pos[3 * a + 1] + mz * pos[3 * a + 2]);
    const w = boundaryWeight * (ex * ex + ey * ey + ez * ez);
    addPlane(Q, 10 * a, mx, my, mz, d, w);
    addPlane(Q, 10 * b, mx, my, mz, d, w);
  };
  const marks = new Map(); // ekey -> mark record (crease / sharp / seam / bevel / sel)
  for (const d of this.edgeData.values()) {
    if (d.a.i >= 0 && d.b.i >= 0 && verts[d.a.i] === d.a && verts[d.b.i] === d.b) {
      const rec = {};
      for (const k of MARKS) if (d[k]) rec[k] = d[k];
      marks.set(ekey(d.a.i, d.b.i), rec);
    }
  }
  for (const [key, ts] of edgeTris) {
    const a = Math.floor(key / nv), b = key - a * nv;
    if (ts.length > 2) { locked[a] = locked[b] = 1; continue; }
    let feat = false;
    if (ts.length === 1) {
      feat = preserveBoundary;
      featurePlane(a, b, ts[0]);
    } else {
      const [t0, t1] = ts;
      const f0 = srcFaces[tsrc[t0]], f1 = srcFaces[tsrc[t1]];
      if (preserveMaterials && (f0.mat !== f1.mat || !sameColor(f0.col, f1.col))) feat = true;
      if (preserveSeams && hasUV && (uvDiffer(t0, t1, a) || uvDiffer(t0, t1, b))) feat = true;
      const m = marks.get(key);
      if (m && ((preserveSeams && m.seam) || (preserveSharp && m.sharp))) feat = true;
      if (cosSharp !== null) {
        const dot = tn[3 * t0] * tn[3 * t1] + tn[3 * t0 + 1] * tn[3 * t1 + 1] + tn[3 * t0 + 2] * tn[3 * t1 + 2];
        if (dot < cosSharp) feat = true;
      }
      if (feat) { featurePlane(a, b, t0); featurePlane(a, b, t1); }
    }
    if (feat) { feature.add(key); fdeg[a]++; fdeg[b]++; }
  }

  // --- symmetry: mirrored vertex pairs; the mirror plane acts as a feature line
  let mirror = null;
  let ax = 0;
  if (symmetry) {
    const axv = axisVector(symmetry);
    ax = Math.abs(axv.x) > 0.5 ? 0 : Math.abs(axv.y) > 0.5 ? 1 : 2;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < nv * 3; i++) { if (pos[i] < lo) lo = pos[i]; if (pos[i] > hi) hi = pos[i]; }
    const eps = Math.max(1e-6, (hi - lo) * 1e-5);
    const q = (x) => Math.round(x / eps);
    const grid = new Map();
    const key3 = (x, y, z) => `${x},${y},${z}`;
    for (let i = 0; i < nv; i++) grid.set(key3(q(pos[3 * i]), q(pos[3 * i + 1]), q(pos[3 * i + 2])), i);
    mirror = new Int32Array(nv).fill(-1);
    const onPlane = new Uint8Array(nv);
    for (let i = 0; i < nv; i++) {
      const p = [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
      if (Math.abs(p[ax]) <= eps) { mirror[i] = i; onPlane[i] = 1; continue; }
      p[ax] = -p[ax];
      const c = p.map(q);
      search: for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const j = grid.get(key3(c[0] + dx, c[1] + dy, c[2] + dz));
        if (j !== undefined && Math.hypot(pos[3 * j] - p[0], pos[3 * j + 1] - p[1], pos[3 * j + 2] - p[2]) <= eps * 2) { mirror[i] = j; break search; }
      }
    }
    for (const key of edgeTris.keys()) {
      const a = Math.floor(key / nv), b = key - a * nv;
      if (onPlane[a] && onPlane[b] && !feature.has(key)) { feature.add(key); fdeg[a]++; fdeg[b]++; }
    }
  }

  for (let i = 0; i < nv; i++) {
    if (fdeg[i] === 1 || fdeg[i] > 2 || (lock && fdeg[i] > 0)) locked[i] = 1;
  }

  // --- collapse candidates
  const vcol = verts.map((v) => v.col);
  const valive = new Uint8Array(nv).fill(1);
  const stamp = new Int32Array(nv);
  const q = new Float64Array(10);
  const sol = new Float64Array(3);

  // mode 0: optimal placement, 1: at a, 2: at b, 3: midpoint (fallbacks after a rejected collapse)
  const evaluate = (a, b, mode = 0) => {
    if (a === b) return null;
    if (mirror && mirror[a] === b && a !== b) return null;
    const feat = feature.has(ekey(a, b));
    const remA = !locked[a] && (fdeg[a] === 0 || (fdeg[a] === 2 && feat));
    const remB = !locked[b] && (fdeg[b] === 0 || (fdeg[b] === 2 && feat));
    if (!remA && !remB) return null;
    for (let k = 0; k < 10; k++) q[k] = Q[10 * a + k] + Q[10 * b + k];
    const ax_ = pos[3 * a], ay = pos[3 * a + 1], az = pos[3 * a + 2];
    const bx = pos[3 * b], by = pos[3 * b + 1], bz = pos[3 * b + 2];
    const L2 = (bx - ax_) ** 2 + (by - ay) ** 2 + (bz - az) ** 2;
    let x, y, z, keep;
    if (mode > 0) {
      if (mode === 1 && remB) { x = ax_; y = ay; z = az; keep = a; } else if (mode === 2 && remA) { x = bx; y = by; z = bz; keep = b; } else if (mode === 3 && remA && remB) {
        x = (ax_ + bx) / 2; y = (ay + by) / 2; z = (az + bz) / 2; keep = a < b ? a : b;
      } else return null;
    } else if (remA && remB) {
      let ok = false;
      if (!feat && fullSolve(q, sol)) {
        const mx = sol[0] - (ax_ + bx) / 2, my = sol[1] - (ay + by) / 2, mz = sol[2] - (az + bz) / 2;
        if (mx * mx + my * my + mz * mz <= L2) { x = sol[0]; y = sol[1]; z = sol[2]; ok = true; }
      }
      if (!ok) {
        const t = lineSolve(q, ax_, ay, az, bx, by, bz);
        x = ax_ + (bx - ax_) * t; y = ay + (by - ay) * t; z = az + (bz - az) * t;
      }
      const da = (x - ax_) ** 2 + (y - ay) ** 2 + (z - az) ** 2;
      const db = (x - bx) ** 2 + (y - by) ** 2 + (z - bz) ** 2;
      keep = da < db || (da === db && a < b) ? a : b;
    } else if (remA) { x = bx; y = by; z = bz; keep = b; } else { x = ax_; y = ay; z = az; keep = a; }
    let cost = Math.max(0, evalQ(q, x, y, z));
    const ca = vcol[a], cb = vcol[b];
    if (colorWeight > 0 && (ca || cb) && ca !== cb) {
      const A = ca || WHITE, B = cb || WHITE;
      const dc = Math.max(Math.abs(A.r - B.r), Math.abs(A.g - B.g), Math.abs(A.b - B.b));
      cost += colorWeight * (Qw[a] + Qw[b]) * dc * dc * L2 * 0.25;
    }
    return { cost, key: ekey(a, b), a, b, sa: stamp[a], sb: stamp[b], x, y, z, keep, mode };
  };

  const heap = new Heap();
  const fillHeap = () => {
    heap.a.length = 0;
    const seen = new Set();
    for (let t = 0; t < nt; t++) {
      if (!talive[t]) continue;
      for (let k = 0; k < 3; k++) {
        const a = tv[3 * t + k], b = tv[3 * t + (k + 1) % 3];
        const key = ekey(a, b);
        if (seen.has(key)) continue;
        seen.add(key);
        const e = evaluate(a, b);
        if (e) heap.push(e);
      }
    }
  };

  // --- validity of collapsing r into s at (x, y, z)
  const mark = new Int32Array(nv), cnt = new Int32Array(nv), mark2 = new Int32Array(nv), cnt2 = new Int32Array(nv);
  let gen = 0;
  const shared = [];
  const triNormal = (t, mv, x, y, z, out) => {
    const i0 = tv[3 * t], i1 = tv[3 * t + 1], i2 = tv[3 * t + 2];
    const p = (i, c) => (i === mv ? (c === 0 ? x : c === 1 ? y : z) : pos[3 * i + c]);
    const ux = p(i1, 0) - p(i0, 0), uy = p(i1, 1) - p(i0, 1), uz = p(i1, 2) - p(i0, 2);
    const vx = p(i2, 0) - p(i0, 0), vy = p(i2, 1) - p(i0, 1), vz = p(i2, 2) - p(i0, 2);
    out[0] = uy * vz - uz * vy; out[1] = uz * vx - ux * vz; out[2] = ux * vy - uy * vx;
  };
  const n0 = new Float64Array(3), n1 = new Float64Array(3);
  const flips = (list, mv, x, y, z, skip) => {
    for (const t of list) {
      if (!talive[t] || skip.includes(t)) continue;
      triNormal(t, -1, 0, 0, 0, n0);
      triNormal(t, mv, x, y, z, n1);
      const l0 = Math.hypot(n0[0], n0[1], n0[2]), l1 = Math.hypot(n1[0], n1[1], n1[2]);
      if (l1 <= l0 * 1e-6 + 1e-30) return true;
      if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < minNormalDot * l0 * l1) return true;
    }
    return false;
  };
  const canCollapse = (r, s, x, y, z) => {
    if (!valive[r] || !valive[s]) return false;
    gen++;
    shared.length = 0;
    let rBoundary = false, sBoundary = false;
    for (const t of vt[r]) {
      if (!talive[t]) continue;
      let hasS = false;
      for (let k = 0; k < 3; k++) {
        const w = tv[3 * t + k];
        if (w === r) continue;
        if (w === s) hasS = true;
        if (mark[w] !== gen) { mark[w] = gen; cnt[w] = 0; }
        cnt[w]++;
      }
      if (hasS) shared.push(t);
    }
    if (shared.length === 0 || shared.length > 2) return false;
    const opp = shared.map((t) => {
      for (let k = 0; k < 3; k++) { const w = tv[3 * t + k]; if (w !== r && w !== s) return w; }
      return -1;
    });
    for (const t of vt[r]) {
      if (!talive[t]) continue;
      for (let k = 0; k < 3; k++) { const w = tv[3 * t + k]; if (w !== r && cnt[w] === 1) rBoundary = true; }
    }
    for (const t of vt[s]) {
      if (!talive[t]) continue;
      for (let k = 0; k < 3; k++) {
        const w = tv[3 * t + k];
        if (w === s) continue;
        if (mark2[w] !== gen) { mark2[w] = gen; cnt2[w] = 0; }
        cnt2[w]++;
      }
    }
    for (const t of vt[s]) {
      if (!talive[t]) continue;
      for (let k = 0; k < 3; k++) {
        const w = tv[3 * t + k];
        if (w === s) continue;
        if (cnt2[w] === 1) sBoundary = true;
        // link condition: common neighbours must be the opposite verts of the shared triangles
        if (w !== r && mark[w] === gen && !opp.includes(w)) return false;
      }
    }
    if (shared.length === 2 && rBoundary && sBoundary) return false;
    if (opp.length === 2) {
      // collapsing would turn (r, o1, o2) into a duplicate of an existing (s, o1, o2): tetrahedron / pocket
      let rTri = false;
      for (const t of vt[r]) {
        if (!talive[t] || shared.includes(t)) continue;
        let n = 0;
        for (let k = 0; k < 3; k++) { const w = tv[3 * t + k]; if (w === opp[0] || w === opp[1]) n++; }
        if (n === 2) rTri = true;
      }
      if (rTri) for (const t of vt[s]) {
        if (!talive[t] || shared.includes(t)) continue;
        let n = 0;
        for (let k = 0; k < 3; k++) { const w = tv[3 * t + k]; if (w === opp[0] || w === opp[1]) n++; }
        if (n === 2) return false;
      }
    }
    if (flips(vt[r], r, x, y, z, shared)) return false;
    if (flips(vt[s], s, x, y, z, shared)) return false;
    return true;
  };

  // --- perform the collapse r -> s at (x, y, z)
  const collapse = (r, s, x, y, z) => {
    const ex = pos[3 * r] - pos[3 * s], ey = pos[3 * r + 1] - pos[3 * s + 1], ez = pos[3 * r + 2] - pos[3 * s + 2];
    const L2 = ex * ex + ey * ey + ez * ez;
    let lam = L2 > 0 ? ((x - pos[3 * s]) * ex + (y - pos[3 * s + 1]) * ey + (z - pos[3 * s + 2]) * ez) / L2 : 0;
    lam = lam < 0 ? 0 : lam > 1 ? 1 : lam;
    mixInto(verts[s], verts[r], lam);
    vcol[s] = verts[s].col;
    const sharedT = vt[r].filter((t) => talive[t] && (tv[3 * t] === s || tv[3 * t + 1] === s || tv[3 * t + 2] === s));
    if (hasUV) {
      // re-interpolate the corner UVs of r and s from the collapsed triangle on the same UV island
      const match = (t, v) => {
        const i = cornerUV(t, v);
        for (const st of sharedT) {
          const j = cornerUV(st, v);
          if (Math.abs(tuv[i] - tuv[j]) + Math.abs(tuv[i + 1] - tuv[j + 1]) < 1e-6) return st;
        }
        return -1;
      };
      for (const t of vt[r]) {
        if (!talive[t] || sharedT.includes(t)) continue;
        const st = match(t, r);
        if (st < 0) continue;
        const i = cornerUV(t, r), j = cornerUV(st, s);
        tuv[i] += (tuv[j] - tuv[i]) * (1 - lam);
        tuv[i + 1] += (tuv[j + 1] - tuv[i + 1]) * (1 - lam);
      }
      for (const t of vt[s]) {
        if (!talive[t] || sharedT.includes(t)) continue;
        const st = match(t, s);
        if (st < 0) continue;
        const i = cornerUV(t, s), j = cornerUV(st, r);
        tuv[i] += (tuv[j] - tuv[i]) * lam;
        tuv[i + 1] += (tuv[j + 1] - tuv[i + 1]) * lam;
      }
    }
    // move features and edge marks from r's edges to s's
    const rs = ekey(r, s);
    feature.delete(rs);
    marks.delete(rs);
    for (const t of vt[r]) {
      if (!talive[t]) continue;
      for (let k = 0; k < 3; k++) {
        const w = tv[3 * t + k];
        if (w === r || w === s) continue;
        const kr = ekey(r, w), ks = ekey(s, w);
        if (feature.delete(kr)) feature.add(ks);
        const m = marks.get(kr);
        if (m) { marks.delete(kr); if (!marks.has(ks)) marks.set(ks, m); }
      }
    }
    for (const t of vt[r]) {
      if (!talive[t]) continue;
      if (sharedT.includes(t)) { talive[t] = 0; aliveTris--; continue; }
      for (let k = 0; k < 3; k++) if (tv[3 * t + k] === r) tv[3 * t + k] = s;
      vt[s].push(t);
    }
    vt[s] = vt[s].filter((t) => talive[t]);
    vt[r] = [];
    valive[r] = 0;
    pos[3 * s] = x; pos[3 * s + 1] = y; pos[3 * s + 2] = z;
    for (let k = 0; k < 10; k++) Q[10 * s + k] += Q[10 * r + k];
    Qw[s] += Qw[r];
    stamp[s]++; stamp[r]++;
    // re-evaluate every edge around s
    gen++;
    for (const t of vt[s]) {
      for (let k = 0; k < 3; k++) {
        const w = tv[3 * t + k];
        if (w === s || mark[w] === gen) continue;
        mark[w] = gen;
        const e = evaluate(s, w);
        if (e) heap.push(e);
      }
    }
  };

  const errorOf = (e) => Math.sqrt(e.cost / Math.max(Qw[e.a] + Qw[e.b], 1e-30));
  const reflect = (e) => {
    const p = [e.x, e.y, e.z];
    p[ax] = -p[ax];
    return p;
  };

  for (let pass = 0; pass < 8 && aliveTris > target; pass++) {
    fillHeap();
    let progress = 0;
    while (heap.size && aliveTris > target) {
      const e = heap.pop();
      if (!valive[e.a] || !valive[e.b] || stamp[e.a] !== e.sa || stamp[e.b] !== e.sb) continue;
      if (maxError !== null && errorOf(e) > maxError) continue;
      const s = e.keep, r = s === e.a ? e.b : e.a;
      if (!canCollapse(r, s, e.x, e.y, e.z)) {
        for (let m = e.mode + 1; m <= 3; m++) {
          const alt = evaluate(e.a, e.b, m);
          if (alt) { heap.push(alt); break; }
        }
        continue;
      }
      let mr = -1, ms = -1;
      if (mirror && mirror[r] >= 0 && mirror[s] >= 0) {
        mr = mirror[r]; ms = mirror[s];
        if ((mr === r && ms === s) || (mr === s && ms === r)) mr = -1;
      }
      collapse(r, s, e.x, e.y, e.z);
      progress++;
      if (mr >= 0 && valive[mr] && valive[ms] && mr !== ms) {
        const p = reflect(e);
        if (canCollapse(mr, ms, p[0], p[1], p[2])) collapse(mr, ms, p[0], p[1], p[2]);
      }
    }
    if (!progress) break;
  }

  // --- write back
  for (let i = 0; i < nv; i++) if (valive[i]) verts[i].p.set(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]);
  const faces = [];
  const triUV = (t) => (hasUV ? [0, 1, 2].map((k) => [tuv[6 * t + 2 * k], tuv[6 * t + 2 * k + 1]]) : null);
  const joined = new Uint8Array(nt);
  let edgeMap = null;
  if (!triangulate) {
    edgeMap = new Map();
    for (let t = 0; t < nt; t++) {
      if (!talive[t]) continue;
      for (let k = 0; k < 3; k++) edgeMap.set(tv[3 * t + k] * nv + tv[3 * t + (k + 1) % 3], t);
    }
  }
  const nrm = (a, b, c, out) => {
    const ux = pos[3 * b] - pos[3 * a], uy = pos[3 * b + 1] - pos[3 * a + 1], uz = pos[3 * b + 2] - pos[3 * a + 2];
    const vx = pos[3 * c] - pos[3 * a], vy = pos[3 * c + 1] - pos[3 * a + 1], vz = pos[3 * c + 2] - pos[3 * a + 2];
    out[0] = uy * vz - uz * vy; out[1] = uz * vx - ux * vz; out[2] = ux * vy - uy * vx;
    const l = Math.hypot(out[0], out[1], out[2]) || 1;
    out[0] /= l; out[1] /= l; out[2] /= l;
  };
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const na = [0, 0, 0], nb = [0, 0, 0], nc = [0, 0, 0], nd = [0, 0, 0];
  for (let t = 0; t < nt; t++) {
    if (!talive[t] || joined[t]) continue;
    const src = srcFaces[tsrc[t]];
    if (edgeMap && src.v.length >= 4) {
      let done = false;
      for (let k = 0; k < 3 && !done; k++) {
        const x = tv[3 * t + k], y = tv[3 * t + (k + 1) % 3], z = tv[3 * t + (k + 2) % 3];
        const u = edgeMap.get(y * nv + x);
        if (u === undefined || u === t || joined[u] || tsrc[u] !== tsrc[t]) continue;
        let ku = 0;
        while (tv[3 * u + ku] !== y) ku++;
        const w = tv[3 * u + (ku + 2) % 3];
        if (w === z) continue;
        nrm(x, y, z, na); nrm(y, x, w, nb);
        if (dot3(na, nb) < 0.9995) continue;
        nrm(x, w, z, nc); nrm(w, y, z, nd); // other diagonal: convexity
        if (dot3(nc, na) < 0.5 || dot3(nd, na) < 0.5) continue;
        joined[t] = joined[u] = 1;
        let uv = null;
        if (hasUV) {
          const tu = triUV(t), uu = triUV(u);
          uv = [tu[k], uu[(ku + 2) % 3], tu[(k + 1) % 3], tu[(k + 2) % 3]];
        }
        faces.push(src.like([verts[x], verts[w], verts[y], verts[z]], uv));
        done = true;
      }
      if (done) continue;
    }
    faces.push(src.like([verts[tv[3 * t]], verts[tv[3 * t + 1]], verts[tv[3 * t + 2]]], triUV(t)));
  }
  for (const f of faces) if (f.tags) f.tags = [...f.tags];
  this.faces = faces;
  this.edgeData = new Map();
  const exists = new Set();
  for (let t = 0; t < nt; t++) if (talive[t]) for (let k = 0; k < 3; k++) exists.add(ekey(tv[3 * t + k], tv[3 * t + (k + 1) % 3]));
  for (const [key, m] of marks) {
    if (!exists.has(key)) continue;
    const a = Math.floor(key / nv), b = key - a * nv;
    this.edgeData.set(edgeKey(verts[a], verts[b]), { a: verts[a], b: verts[b], ...m });
  }
  return this;
};

// --------------------------------------------------------------- un-subdivide

/**
 * Decimate (Un-Subdivide): reverse Catmull-Clark / simple subdivision on all-quad meshes by
 * dissolving every other edge loop. iterations = how many subdivision levels to undo.
 * Components that are not a subdivided pattern (not all quads, or the vertex classes are not
 * consistent) are left unchanged. Positions of the kept (original) corners are not moved.
 */
P.unsubdivide = function unsubdivide(iterations = 1) {
  for (let i = 0; i < iterations; i++) if (!unsubdivideOnce(this)) break;
  return this;
};

function unsubdivideOnce(mesh) {
  const verts = mesh.verts();
  const nv = verts.length;
  const faces = mesh.faces;
  const vf = Array.from({ length: nv }, () => []); // incident faces
  const adj = Array.from({ length: nv }, () => new Set());
  for (const f of faces) {
    const n = f.v.length;
    for (let k = 0; k < n; k++) {
      vf[f.v[k].i].push(f);
      adj[f.v[k].i].add(f.v[(k + 1) % n].i);
      adj[f.v[(k + 1) % n].i].add(f.v[k].i);
    }
  }
  const boundary = new Uint8Array(nv);
  for (let i = 0; i < nv; i++) if (adj[i].size !== vf[i].length) boundary[i] = 1;

  // connected components over shared vertices
  const comp = new Int32Array(nv).fill(-1);
  const comps = [];
  for (let s = 0; s < nv; s++) {
    if (comp[s] >= 0) continue;
    const list = [s];
    comp[s] = comps.length;
    for (let h = 0; h < list.length; h++) for (const w of adj[list[h]]) if (comp[w] < 0) { comp[w] = comps.length; list.push(w); }
    comps.push(list);
  }
  const compFaces = comps.map(() => []);
  for (const f of faces) compFaces[comp[f.v[0].i]].push(f);

  const kind = new Int8Array(nv).fill(-1); // 0 = original corner, 1 = edge vert, 2 = face centre
  const twoColour = (list, nbrs) => {
    const col = new Map();
    for (const s of list) {
      if (col.has(s)) continue;
      col.set(s, 0);
      const stack = [s];
      while (stack.length) {
        const v = stack.pop();
        for (const w of nbrs(v)) {
          if (!col.has(w)) { col.set(w, 1 - col.get(v)); stack.push(w); } else if (col.get(w) === col.get(v)) return null;
        }
      }
    }
    return col;
  };
  let changed = false;
  const newFaces = [];
  const rebuilt = new Set();
  comps.forEach((list, ci) => {
    const cf = compFaces[ci];
    const keepAsIs = () => { for (const f of cf) newFaces.push(f); };
    if (cf.length < 4 || cf.some((f) => f.v.length !== 4)) return keepAsIs();
    const c1 = twoColour(list, (v) => adj[v]);
    if (!c1) return keepAsIs();
    const regularE = (v) => (boundary[v] ? vf[v].length === 2 && adj[v].size === 3 : vf[v].length === 4 && adj[v].size === 4);
    const irregular = (v) => boundary[v] || adj[v].size !== 4;
    const options = [];
    for (const eCol of [0, 1]) {
      const E = list.filter((v) => c1.get(v) === eCol);
      if (!E.every(regularE)) continue;
      const C = list.filter((v) => c1.get(v) !== eCol);
      const diag = new Map(C.map((v) => [v, []]));
      for (const f of cf) {
        const k = f.v.findIndex((v) => c1.get(v.i) !== eCol);
        const a = f.v[k].i, b = f.v[(k + 2) % 4].i;
        diag.get(a).push(b); diag.get(b).push(a);
      }
      const c2 = twoColour(C, (v) => diag.get(v));
      if (!c2) continue;
      for (const fCol of [0, 1]) {
        const F = C.filter((v) => c2.get(v) === fCol);
        if (!F.every((v) => !boundary[v] && vf[v].length >= 3)) continue;
        // face centres are usually valence 4 (quads) or 3 (triangles); rarely more
        const fcost = (x) => { const n = adj[x].size; return n === 4 ? 0 : n === 3 ? 1 : 3 * (n - 4); };
        const score = F.reduce((acc, x) => acc + fcost(x), 0) * 4 + E.filter(irregular).length;
        options.push({ eCol, c2, fCol, score, minO: Math.min(...C.filter((v) => c2.get(v) !== fCol)) });
      }
    }
    if (!options.length) return keepAsIs();
    options.sort((a, b) => a.score - b.score || a.minO - b.minO);
    const best = options[0];
    for (const v of list) kind[v] = c1.get(v) === best.eCol ? 1 : best.c2.get(v) === best.fCol ? 2 : 0;
    // walk the fan of quads around each face centre
    const byStart = new Map();
    for (const f of cf) {
      const k = f.v.findIndex((v) => kind[v.i] === 2);
      if (k < 0) return keepAsIs();
      byStart.set(`${f.v[k].i}_${f.v[(k + 1) % 4].i}`, { f, k });
    }
    const out = [];
    const used = new Set();
    for (const f of cf) {
      if (used.has(f)) continue;
      const k0 = f.v.findIndex((v) => kind[v.i] === 2);
      const centre = f.v[k0].i;
      const ring = [], uv = [];
      let cur = { f, k: k0 };
      let guard = 0;
      do {
        used.add(cur.f);
        const q = cur.f.v;
        ring.push(q[(cur.k + 2) % 4]);
        uv.push(cur.f.uv ? cur.f.uv[(cur.k + 2) % 4] : null);
        cur = byStart.get(`${centre}_${q[(cur.k + 3) % 4].i}`);
        if (!cur || ++guard > 64) return keepAsIs();
      } while (cur.f !== f);
      if (ring.length < 3 || new Set(ring).size !== ring.length) return keepAsIs();
      const nf = f.like(ring, uv.every((u) => u) ? uv.map((u) => [u[0], u[1]]) : null);
      if (f.tags) nf.tags = [...f.tags];
      nf.sel = cf.some((g) => used.has(g) && g.sel) && f.sel;
      out.push(nf);
    }
    if (used.size !== cf.length) return keepAsIs();
    for (const f of out) { newFaces.push(f); rebuilt.add(f); }
    changed = true;
  });
  if (!changed) return false;
  // edge marks: an original edge O-E-O keeps the marks of its first half
  const edgeData = new Map();
  for (const f of newFaces) {
    const n = f.v.length;
    for (let k = 0; k < n; k++) {
      const a = f.v[k], b = f.v[(k + 1) % n];
      const key = edgeKey(a, b);
      if (edgeData.has(key)) continue;
      let d = mesh.edgeData.get(key);
      if (!d && rebuilt.has(f)) {
        for (const e of adj[a.i]) {
          if (kind[e] !== 1 || !adj[b.i].has(e)) continue;
          d = mesh.edgeData.get(edgeKey(a, verts[e]));
          if (d) break;
        }
      }
      if (d) edgeData.set(key, { ...d, a, b });
    }
  }
  mesh.faces = newFaces;
  mesh.edgeData = edgeData;
  return true;
}
