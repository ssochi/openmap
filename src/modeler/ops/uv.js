// UV tools (Blender: UV > Unwrap menu, UV editor Pack / Transform, Seams from Islands).
//
// UVs live per face corner in Face.uv ([u, v] per vertex of the face), so a seam needs no
// vertex duplication: two faces simply disagree about the UV of a shared vertex.
//
//   mesh.markEdges({ seam: true }, { angle: 60 }).uvUnwrap()          seams -> islands -> LSCM -> pack
//   mesh.uvSmartProject({ angle: 66, margin: 0.02 })
//   mesh.uvCube(1) / uvCylinder({ axis: 'y' }) / uvSphere() / uvProjectFromView([0, 0, -1])
//   mesh.uvPack({ margin: 0.02, rotate: true }) / uvTransform({ offset, scale, rotate })
//   mesh.uvIslands() / markSeamsFromIslands() / uvStats()
//
// Like the shading tools, every operator works on the whole mesh unless { sel: true } is passed.
import { Vector3 } from 'three';
import { PolyMesh, triangulateFace } from '../PolyMesh.js';
import { axisVector, vec3 } from '../math.js';

const P = PolyMesh.prototype;
const TAU = Math.PI * 2;
const _a = new Vector3();
const _b = new Vector3();
const _n = new Vector3();

const targetFaces = (mesh, sel) => mesh.faces.filter((f) => f.v.length >= 3 && (!sel || f.sel));
const sameUV = (a, b, eps = 1e-6) => Math.abs(a[0] - b[0]) < eps && Math.abs(a[1] - b[1]) < eps;

/** Orthonormal (u, v) basis of the plane perpendicular to n (n need not be unit). */
function planeBasis(n, up = null) {
  const z = n.clone().normalize();
  let ref = up ? vec3(up).clone() : Math.abs(z.y) < 0.99 ? new Vector3(0, 1, 0) : new Vector3(0, 0, -1);
  if (Math.abs(ref.clone().normalize().dot(z)) > 0.999) ref = Math.abs(z.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1);
  const u = ref.clone().cross(z).normalize(); // right-handed: u x v = z, so ccw faces stay ccw in UV
  const v = z.clone().cross(u);
  return { u, v, z };
}

// ------------------------------------------------------------ connectivity

/**
 * Group faces into islands. Two faces are connected through a shared manifold edge that is not
 * a cut: with `seams` an edge marked seam is a cut; with `uv` an edge whose two faces disagree
 * about the UVs of its ends is a cut. Returns Face[][] (deterministic order).
 */
function connectedIslands(mesh, faces, { seams = false, uv = false } = {}) {
  const inSet = new Set(faces);
  const index = new Map(faces.map((f, i) => [f, i]));
  const parent = faces.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (const e of mesh.edges().values()) {
    const fs = e.faces.filter((x) => inSet.has(x.f));
    if (fs.length !== 2 || e.faces.length !== 2) continue;
    if (seams && e.data?.seam) continue;
    const [A, B] = fs;
    if (uv) {
      if (!A.f.uv || !B.f.uv) continue;
      const na = A.f.v.length, nb = B.f.v.length;
      const a0 = A.f.uv[A.i], a1 = A.f.uv[(A.i + 1) % na];
      // B traverses the edge in the opposite direction (consistent winding) or the same one.
      const sameDir = B.f.v[B.i] === A.f.v[A.i];
      const b0 = sameDir ? B.f.uv[B.i] : B.f.uv[(B.i + 1) % nb];
      const b1 = sameDir ? B.f.uv[(B.i + 1) % nb] : B.f.uv[B.i];
      if (!sameUV(a0, b0) || !sameUV(a1, b1)) continue;
    }
    parent[find(index.get(A.f))] = find(index.get(B.f));
  }
  const groups = new Map();
  faces.forEach((f, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(f);
  });
  return [...groups.values()];
}

/**
 * UV vertices of an island: corners around a mesh vertex that are connected through uncut edges
 * share one UV vertex. Returns { count, corner: Map<Face, int[]>, pos: Vector3[], boundary }.
 */
function islandWedges(mesh, faces, edgeMap, cut) {
  const inSet = new Set(faces);
  const ids = new Map();
  let n = 0;
  for (const f of faces) ids.set(f, f.v.map(() => n++));
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  let boundary = 0;
  for (const e of edgeMap.values()) {
    const fs = e.faces.filter((x) => inSet.has(x.f));
    if (!fs.length) continue;
    if (fs.length !== 2 || e.faces.length !== 2 || cut(e)) { boundary += fs.length; continue; }
    const [A, B] = fs;
    const na = A.f.v.length, nb = B.f.v.length;
    const ia = ids.get(A.f), ib = ids.get(B.f);
    const a0 = A.i, a1 = (A.i + 1) % na;
    if (B.f.v[B.i] === A.f.v[a0]) { // same direction
      parent[find(ia[a0])] = find(ib[B.i]);
      parent[find(ia[a1])] = find(ib[(B.i + 1) % nb]);
    } else {
      parent[find(ia[a0])] = find(ib[(B.i + 1) % nb]);
      parent[find(ia[a1])] = find(ib[B.i]);
    }
  }
  const remap = new Map();
  const pos = [];
  const corner = new Map();
  for (const f of faces) {
    corner.set(f, ids.get(f).map((c, k) => {
      const r = find(c);
      let id = remap.get(r);
      if (id === undefined) { remap.set(r, (id = pos.length)); pos.push(f.v[k].p); }
      return id;
    }));
  }
  return { count: pos.length, corner, pos, boundary };
}

// ------------------------------------------------------------ sparse solvers

/** Preconditioned conjugate gradients for SPD `apply(x, out)`. Returns iterations used. */
function pcg(apply, b, x, diag, { tol = 1e-10, maxIter = 4000 } = {}) {
  const n = b.length;
  const r = new Float64Array(n), z = new Float64Array(n), p = new Float64Array(n), Ap = new Float64Array(n);
  apply(x, Ap);
  let bn = 0;
  for (let i = 0; i < n; i++) { r[i] = b[i] - Ap[i]; bn += b[i] * b[i]; }
  bn = Math.sqrt(bn) || 1;
  for (let i = 0; i < n; i++) { z[i] = r[i] / (diag[i] || 1); p[i] = z[i]; }
  let rz = 0;
  for (let i = 0; i < n; i++) rz += r[i] * z[i];
  let it = 0;
  for (; it < maxIter; it++) {
    let rn = 0;
    for (let i = 0; i < n; i++) rn += r[i] * r[i];
    if (Math.sqrt(rn) / bn < tol) break;
    apply(p, Ap);
    let pAp = 0;
    for (let i = 0; i < n; i++) pAp += p[i] * Ap[i];
    if (!(Math.abs(pAp) > 1e-300)) break;
    const alpha = rz / pAp;
    for (let i = 0; i < n; i++) { x[i] += alpha * p[i]; r[i] -= alpha * Ap[i]; }
    let rz2 = 0;
    for (let i = 0; i < n; i++) { z[i] = r[i] / (diag[i] || 1); rz2 += r[i] * z[i]; }
    const beta = rz2 / rz;
    rz = rz2;
    for (let i = 0; i < n; i++) p[i] = z[i] + beta * p[i];
  }
  return it;
}

/** Triangles of an island in local 2D coordinates: [{ ids: [i,j,k], x: [[x,y]x3], area }]. */
function islandTriangles(faces, wedges) {
  const tris = [];
  for (const f of faces) {
    const ids = wedges.corner.get(f);
    const fn = f.normal(new Vector3());
    for (const t of triangulateFace(f, fn)) {
      const p0 = f.v[t[0]].p, p1 = f.v[t[1]].p, p2 = f.v[t[2]].p;
      _a.subVectors(p1, p0); _b.subVectors(p2, p0);
      _n.crossVectors(_a, _b);
      const area = _n.length() * 0.5;
      if (area < 1e-14) continue;
      const l = _a.length();
      const ex = _a.clone().divideScalar(l);
      const ey = _n.clone().normalize().cross(ex);
      tris.push({ ids: [ids[t[0]], ids[t[1]], ids[t[2]]], x: [[0, 0], [l, 0], [_b.dot(ex), _b.dot(ey)]], area });
    }
  }
  return tris;
}

/**
 * Least Squares Conformal Maps (Levy et al. 2002) for one island with two pinned UV vertices.
 * Minimises the Cauchy-Riemann residual sum over triangles with CG on the normal equations.
 * init: Float64Array(2n) starting guess (planar projection). Returns Float64Array(2n) or null.
 */
function lscm(tris, n, init) {
  // Pins: two far-apart vertices (double sweep on the initial layout).
  const far = (from) => {
    let best = from, bd = -1;
    for (let i = 0; i < n; i++) {
      const d = (init[2 * i] - init[2 * from]) ** 2 + (init[2 * i + 1] - init[2 * from + 1]) ** 2;
      if (d > bd) { bd = d; best = i; }
    }
    return best;
  };
  const pinA = far(0), pinB = far(pinA);
  if (pinA === pinB) return null;
  const pinned = new Map([[pinA, [init[2 * pinA], init[2 * pinA + 1]]], [pinB, [init[2 * pinB], init[2 * pinB + 1]]]]);
  // Free unknown index per variable (-1 = pinned).
  const col = new Int32Array(2 * n).fill(-1);
  let m = 0;
  for (let i = 0; i < n; i++) if (!pinned.has(i)) { col[2 * i] = m++; col[2 * i + 1] = m++; }
  // Rows: 2 per triangle, 6 entries each (variable index, coefficient).
  const rowsVar = new Int32Array(tris.length * 12), rowsVal = new Float64Array(tris.length * 12);
  tris.forEach((t, ti) => {
    const w = 1 / (2 * Math.sqrt(t.area));
    for (let j = 0; j < 3; j++) {
      const a = t.x[(j + 1) % 3], b = t.x[(j + 2) % 3];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const u = 2 * t.ids[j], v = u + 1;
      const o1 = ti * 12 + j * 2, o2 = ti * 12 + 6 + j * 2;
      rowsVar[o1] = u; rowsVal[o1] = -ey * w; rowsVar[o1 + 1] = v; rowsVal[o1 + 1] = -ex * w;
      rowsVar[o2] = u; rowsVal[o2] = ex * w; rowsVar[o2 + 1] = v; rowsVal[o2 + 1] = -ey * w;
    }
  });
  const rows = tris.length * 2;
  const pinVal = (varIndex) => pinned.get(varIndex >> 1)[varIndex & 1];
  // rhs = -A_free^T (A_pinned * x_pinned); diag = column sums of squares.
  const b = new Float64Array(m), diag = new Float64Array(m);
  for (let r = 0; r < rows; r++) {
    let s = 0;
    for (let k = r * 6; k < r * 6 + 6; k++) if (col[rowsVar[k]] < 0) s += rowsVal[k] * pinVal(rowsVar[k]);
    for (let k = r * 6; k < r * 6 + 6; k++) {
      const c = col[rowsVar[k]];
      if (c >= 0) { b[c] -= rowsVal[k] * s; diag[c] += rowsVal[k] * rowsVal[k]; }
    }
  }
  const apply = (x, out) => {
    out.fill(0);
    for (let r = 0; r < rows; r++) {
      let s = 0;
      for (let k = r * 6; k < r * 6 + 6; k++) { const c = col[rowsVar[k]]; if (c >= 0) s += rowsVal[k] * x[c]; }
      if (s === 0) continue;
      for (let k = r * 6; k < r * 6 + 6; k++) { const c = col[rowsVar[k]]; if (c >= 0) out[c] += rowsVal[k] * s; }
    }
  };
  const x = new Float64Array(m);
  for (let i = 0; i < 2 * n; i++) if (col[i] >= 0) x[col[i]] = init[i];
  pcg(apply, b, x, diag, { tol: 1e-9, maxIter: Math.max(500, 8 * n) });
  const out = new Float64Array(2 * n);
  for (let i = 0; i < 2 * n; i++) out[i] = col[i] >= 0 ? x[col[i]] : pinVal(i);
  for (const v of out) if (!Number.isFinite(v)) return null;
  return out;
}

/**
 * As-rigid-as-possible refinement (Liu et al. 2008, local/global) starting from `uv`. Reduces
 * area distortion that LSCM leaves on long or curved islands; used by uvUnwrap({ method: 'angle' }).
 */
function arap(tris, n, uv, iterations = 8) {
  const cot = (a, b, c) => { // cotangent of the angle at a
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - a[0], vy = c[1] - a[1];
    const cr = Math.abs(ux * vy - uy * vx);
    return Math.min(1e3, Math.max(1e-3, (ux * vx + uy * vy) / Math.max(cr, 1e-12)));
  };
  // Half-edge weights: edge (j, j+1) of each triangle weighted by cot of the opposite angle / 2.
  const W = tris.map((t) => [0, 1, 2].map((j) => 0.5 * cot(t.x[(j + 2) % 3], t.x[j], t.x[(j + 1) % 3])));
  const diag = new Float64Array(n);
  const nbr = Array.from({ length: n }, () => new Map());
  tris.forEach((t, ti) => {
    for (let j = 0; j < 3; j++) {
      const a = t.ids[j], b = t.ids[(j + 1) % 3], w = W[ti][j];
      diag[a] += w; diag[b] += w;
      nbr[a].set(b, (nbr[a].get(b) || 0) + w);
      nbr[b].set(a, (nbr[b].get(a) || 0) + w);
    }
  });
  const pin = 0;
  const applyL = (x, out) => {
    for (let i = 0; i < n; i++) {
      if (i === pin) { out[i] = x[i]; continue; }
      let s = diag[i] * x[i];
      for (const [j, w] of nbr[i]) if (j !== pin) s -= w * x[j];
      out[i] = s;
    }
  };
  const D = Float64Array.from(diag, (d, i) => (i === pin ? 1 : d));
  const u = new Float64Array(n), v = new Float64Array(n);
  for (let i = 0; i < n; i++) { u[i] = uv[2 * i]; v[i] = uv[2 * i + 1]; }
  const R = tris.map(() => [1, 0, 0, 1]);
  for (let it = 0; it < iterations; it++) {
    // Local step: best rotation per triangle (2x2 polar decomposition).
    tris.forEach((t, ti) => {
      let a = 0, b = 0, c = 0, d = 0; // S = sum w (u_i-u_j)(x_i-x_j)^T
      for (let j = 0; j < 3; j++) {
        const i0 = t.ids[j], i1 = t.ids[(j + 1) % 3], w = W[ti][j];
        const du = u[i0] - u[i1], dv = v[i0] - v[i1];
        const dx = t.x[j][0] - t.x[(j + 1) % 3][0], dy = t.x[j][1] - t.x[(j + 1) % 3][1];
        a += w * du * dx; b += w * du * dy; c += w * dv * dx; d += w * dv * dy;
      }
      // Closest rotation to [[a,b],[c,d]]: angle of (a + d, c - b).
      const ang = Math.atan2(c - b, a + d);
      R[ti] = [Math.cos(ang), -Math.sin(ang), Math.sin(ang), Math.cos(ang)];
    });
    // Global step: L u = b.
    const bu = new Float64Array(n), bv = new Float64Array(n);
    tris.forEach((t, ti) => {
      const [r00, r01, r10, r11] = R[ti];
      for (let j = 0; j < 3; j++) {
        const i0 = t.ids[j], i1 = t.ids[(j + 1) % 3], w = W[ti][j];
        const dx = t.x[j][0] - t.x[(j + 1) % 3][0], dy = t.x[j][1] - t.x[(j + 1) % 3][1];
        const rx = r00 * dx + r01 * dy, ry = r10 * dx + r11 * dy;
        bu[i0] += w * rx; bv[i0] += w * ry;
        bu[i1] -= w * rx; bv[i1] -= w * ry;
      }
    });
    for (const [j, w] of nbr[pin]) { bu[j] += w * u[pin]; bv[j] += w * v[pin]; }
    bu[pin] = u[pin]; bv[pin] = v[pin];
    pcg(applyL, bu, u, D, { tol: 1e-8, maxIter: Math.max(300, 4 * n) });
    pcg(applyL, bv, v, D, { tol: 1e-8, maxIter: Math.max(300, 4 * n) });
  }
  const out = new Float64Array(2 * n);
  for (let i = 0; i < n; i++) { out[2 * i] = u[i]; out[2 * i + 1] = v[i]; }
  for (const x of out) if (!Number.isFinite(x)) return null;
  return out;
}

/** Signed UV area sum of the island triangles and the count of flipped ones. */
function orientation(tris, uv) {
  let flipped = 0, area = 0;
  for (const t of tris) {
    const [a, b, c] = t.ids;
    const s = (uv[2 * b] - uv[2 * a]) * (uv[2 * c + 1] - uv[2 * a + 1]) - (uv[2 * c] - uv[2 * a]) * (uv[2 * b + 1] - uv[2 * a + 1]);
    area += s * 0.5;
    if (s < 0) flipped++;
  }
  return { area, flipped };
}

/** Planar projection of an island along its area-weighted normal (the fallback layout). */
function planarLayout(faces, wedges) {
  const n = new Vector3();
  for (const f of faces) n.add(f.areaNormal(_a));
  if (n.lengthSq() < 1e-20) n.set(0, 1, 0);
  const { u, v } = planeBasis(n);
  const out = new Float64Array(2 * wedges.count);
  wedges.pos.forEach((p, i) => { out[2 * i] = p.dot(u); out[2 * i + 1] = p.dot(v); });
  return out;
}

/** Write per-wedge UVs back into the faces. */
function writeIsland(faces, wedges, uv) {
  for (const f of faces) f.uv = wedges.corner.get(f).map((i) => [uv[2 * i], uv[2 * i + 1]]);
}

// ------------------------------------------------------------ projections

/**
 * Cube projection (Blender: UV > Cube Projection). Each face is projected along the dominant
 * axis of its normal, never mirrored. uvCube(size) | uvCube({ size: 1, center: [0,0,0], sel })
 * uv = (p - center) / size + 0.5.
 */
P.uvCube = function uvCube(opts = {}) {
  if (typeof opts === 'number') opts = { size: opts };
  const { size = 1, center = [0, 0, 0], sel = false } = opts;
  const c = vec3(center).clone();
  for (const f of targetFaces(this, sel)) {
    const n = f.normal(_n);
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    f.uv = f.v.map((v) => {
      const p = _a.subVectors(v.p, c).divideScalar(size);
      let u, w;
      if (ax >= ay && ax >= az) { u = n.x > 0 ? -p.z : p.z; w = p.y; }
      else if (ay >= az) { u = p.x; w = n.y > 0 ? -p.z : p.z; }
      else { u = n.z > 0 ? p.x : -p.x; w = p.y; }
      return [u + 0.5, w + 0.5];
    });
  }
  return this;
};

/** Fix a face's wrapped u (cylinder / sphere seam) and its pole corners. */
function fixWrap(uv, poles) {
  const us = uv.map((t) => t[0]);
  if (Math.max(...us) - Math.min(...us) > 0.5) for (const t of uv) if (t[0] < 0.5) t[0] += 1;
  const nonPole = uv.filter((_, k) => !poles[k]);
  if (nonPole.length && nonPole.length < uv.length) {
    const avg = nonPole.reduce((s, t) => s + t[0], 0) / nonPole.length;
    uv.forEach((t, k) => { if (poles[k]) t[0] = avg; });
  }
  return uv;
}

function axisFrame(axis) {
  const a = axisVector(axis).clone().normalize();
  const { u, v } = planeBasis(a, Math.abs(a.y) > 0.9 ? [0, 0, -1] : [0, 1, 0]);
  // (u, v, a) right-handed; angle measured from u towards v.
  return { a, u, v };
}

/**
 * Cylinder projection (Blender: UV > Cylinder Projection) around an axis through `center`
 * (default: bounds centre). u = angle / 2pi, v = height fitted to 0..1 (aspect: true keeps the
 * world proportion instead: v = height / circumference). Faces crossing the seam are unwrapped
 * continuously (u may exceed 1); corners on the axis take the face's mean u.
 */
P.uvCylinder = function uvCylinder({ axis = 'y', center = null, aspect = false, sel = false } = {}) {
  const faces = targetFaces(this, sel);
  const { a, u: bu, v: bv } = axisFrame(axis);
  const c = center ? vec3(center).clone() : this.bounds().center;
  let hmin = Infinity, hmax = -Infinity, rsum = 0, rn = 0;
  for (const f of faces) for (const v of f.v) {
    const d = _a.subVectors(v.p, c);
    const h = d.dot(a);
    hmin = Math.min(hmin, h); hmax = Math.max(hmax, h);
    rsum += Math.hypot(d.dot(bu), d.dot(bv)); rn++;
  }
  const scaleV = aspect ? 1 / (TAU * Math.max(rsum / Math.max(rn, 1), 1e-9)) : 1 / Math.max(hmax - hmin, 1e-9);
  for (const f of faces) {
    const poles = [];
    const uv = f.v.map((v) => {
      const d = _a.subVectors(v.p, c);
      const x = d.dot(bu), y = d.dot(bv);
      poles.push(Math.hypot(x, y) < 1e-6);
      return [Math.atan2(y, x) / TAU + 0.5, (d.dot(a) - hmin) * scaleV];
    });
    f.uv = fixWrap(uv, poles);
  }
  return this;
};

/**
 * Sphere projection (Blender: UV > Sphere Projection): u = longitude / 2pi, v = latitude
 * (0 at the -axis pole, 1 at the +axis pole), around `center` (default: bounds centre).
 */
P.uvSphere = function uvSphere({ axis = 'y', center = null, sel = false } = {}) {
  const { a, u: bu, v: bv } = axisFrame(axis);
  const c = center ? vec3(center).clone() : this.bounds().center;
  for (const f of targetFaces(this, sel)) {
    const poles = [];
    const uv = f.v.map((v) => {
      const d = _a.subVectors(v.p, c);
      const x = d.dot(bu), y = d.dot(bv), h = d.dot(a);
      const r = Math.hypot(x, y);
      poles.push(r < 1e-6 * Math.max(1, Math.abs(h)));
      return [Math.atan2(y, x) / TAU + 0.5, Math.atan2(h, r) / Math.PI + 0.5];
    });
    f.uv = fixWrap(uv, poles);
  }
  return this;
};

/**
 * Project from a view direction (Blender: Project From View, orthographic). dir is the direction
 * the camera looks along (default [0,0,-1] = looking north, the front view); `up` the camera up.
 * fit: true scales the result into 0..1 keeping its aspect ratio; fit: false uses `scale`
 * world units per UV unit.
 */
P.uvProjectFromView = function uvProjectFromView(dir = [0, 0, -1], { up = [0, 1, 0], fit = true, scale = 1, sel = false } = {}) {
  const d = vec3(dir).clone().normalize();
  // Looking straight up / down: north (-Z) is up, like Blender's top view.
  const upv = Math.abs(vec3(up).clone().normalize().dot(d)) > 0.999 ? [0, 0, -1] : up;
  const { u, v } = planeBasis(d.clone().negate(), upv);
  const faces = targetFaces(this, sel);
  for (const f of faces) f.uv = f.v.map((x) => [x.p.dot(u) / scale, x.p.dot(v) / scale]);
  if (fit) fitFaces(faces);
  return this;
};

/** Scale + translate the UVs of `faces` into [margin, 1 - margin] keeping their aspect. */
function fitFaces(faces, margin = 0) {
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (const f of faces) for (const t of f.uv) { u0 = Math.min(u0, t[0]); v0 = Math.min(v0, t[1]); u1 = Math.max(u1, t[0]); v1 = Math.max(v1, t[1]); }
  const s = (1 - 2 * margin) / Math.max(u1 - u0, v1 - v0, 1e-12);
  for (const f of faces) for (const t of f.uv) { t[0] = (t[0] - u0) * s + margin; t[1] = (t[1] - v0) * s + margin; }
}

// ------------------------------------------------------------ smart project

/**
 * Smart UV Project (Blender: UV > Smart UV Project). Faces are clustered by normal: projection
 * directions are picked greedily from the largest unassigned face and refined to the mean of
 * the faces within `angle` degrees; every face then goes to its closest direction. Each cluster
 * splits into connected islands, every island is projected flat and the islands are packed.
 * opts: { angle: 66, margin: 0.02, rotate: true, sel: false }
 */
P.uvSmartProject = function uvSmartProject({ angle = 66, margin = 0.02, rotate = true, sel = false } = {}) {
  const faces = targetFaces(this, sel);
  const cosLimit = Math.cos((angle * Math.PI) / 180);
  const info = faces.map((f) => ({ f, n: f.normal(new Vector3()), area: f.area() }));
  const order = [...info].sort((p, q) => q.area - p.area);
  const dirs = [];
  const assigned = new Set();
  for (const seed of order) {
    if (assigned.has(seed)) continue;
    let d = seed.n.clone();
    for (let pass = 0; pass < 2; pass++) {
      const sum = new Vector3();
      for (const x of info) if (!assigned.has(x) && x.n.dot(d) > cosLimit) sum.addScaledVector(x.n, x.area + 1e-12);
      if (sum.lengthSq() > 1e-20) d = sum.normalize();
    }
    let any = false;
    for (const x of info) if (!assigned.has(x) && x.n.dot(d) > cosLimit) { assigned.add(x); any = true; }
    if (!any) assigned.add(seed);
    dirs.push(d);
  }
  // Assign every face to the closest direction, split clusters into connected islands.
  const cluster = new Map();
  for (const x of info) {
    let best = 0, bd = -Infinity;
    dirs.forEach((d, i) => { const k = x.n.dot(d); if (k > bd) { bd = k; best = i; } });
    if (!cluster.has(best)) cluster.set(best, []);
    cluster.get(best).push(x.f);
  }
  const islands = [];
  for (const [di, fs] of [...cluster].sort((p, q) => p[0] - q[0])) {
    const { u, v } = planeBasis(dirs[di]);
    for (const isl of connectedIslands(this, fs)) {
      for (const f of isl) f.uv = f.v.map((x) => [x.p.dot(u), x.p.dot(v)]);
      islands.push(isl);
    }
  }
  packIslands(islands, { margin, rotate });
  return this;
};

// ------------------------------------------------------------ unwrap

/**
 * Unwrap (Blender: UV > Unwrap). Islands are cut along edges marked seam (markEdges({ seam }))
 * and along boundary / non-manifold edges, flattened and packed into 0..1.
 *   method: 'conformal'  LSCM (least squares conformal maps), solved with conjugate gradients
 *           'angle'      LSCM followed by ARAP (as-rigid-as-possible) relaxation - our stand-in
 *                        for Blender's ABF++: similar angle quality, less area distortion
 * A closed island (no seam reaches it, e.g. a sphere without seams) cannot be flattened; such an
 * island - and any island whose solve fails or flips triangles - falls back to Smart UV Project
 * clustering (`angle` degrees) for that island only. The result reports `mesh.lastUnwrap`
 * ({ islands, fallback }) for inspection.
 * opts: { method: 'angle', margin: 0.02, rotate: true, angle: 66, pack: true, sel: false }
 */
P.uvUnwrap = function uvUnwrap({ method = 'angle', margin = 0.02, rotate = true, angle = 66, pack = true, sel = false } = {}) {
  const faces = targetFaces(this, sel);
  const edgeMap = this.edges();
  const cut = (e) => !!e.data?.seam;
  const done = [];
  let fallback = 0;
  for (const isl of connectedIslands(this, faces, { seams: true })) {
    const wedges = islandWedges(this, isl, edgeMap, cut);
    const init = planarLayout(isl, wedges);
    let uv = null;
    if (wedges.boundary > 0) {
      const tris = islandTriangles(isl, wedges);
      if (tris.length) {
        uv = lscm(tris, wedges.count, init);
        if (uv && method === 'angle') {
          const o = orientation(tris, uv);
          if (o.area < 0) for (let i = 0; i < uv.length; i += 2) uv[i] = -uv[i]; // un-mirror
          uv = arap(tris, wedges.count, uv) || uv;
        }
        if (uv) {
          const o = orientation(tris, uv);
          if (o.area < 0) { for (let i = 0; i < uv.length; i += 2) uv[i] = -uv[i]; }
          const o2 = orientation(tris, uv);
          if (o2.flipped > Math.max(0, tris.length * 0.02)) uv = null;
        }
      } else uv = init;
    }
    if (uv) {
      writeIsland(isl, wedges, uv);
      done.push(isl);
    } else {
      // Closed or failed island: smart-project it on its own.
      fallback++;
      const tmp = new PolyMesh();
      tmp.faces = isl;
      tmp.uvSmartProject({ angle, margin: 0, rotate: false });
      done.push(...connectedIslands(this, isl, { uv: true }));
    }
  }
  // Scale every island so its UV area matches its surface area (uniform texel density).
  for (const isl of done) {
    let a3 = 0, a2 = 0;
    for (const f of isl) { a3 += f.area(); a2 += Math.abs(uvArea(f)); }
    const s = a2 > 1e-20 ? Math.sqrt(a3 / a2) : 1;
    for (const f of isl) for (const t of f.uv) { t[0] *= s; t[1] *= s; }
  }
  this.lastUnwrap = { islands: done.length, fallback };
  if (pack) packIslands(done, { margin, rotate });
  return this;
};

function uvArea(f) {
  let s = 0;
  const uv = f.uv;
  for (let i = 0, n = uv.length; i < n; i++) {
    const a = uv[i], b = uv[(i + 1) % n];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s * 0.5;
}

// ------------------------------------------------------------ packing

/** Convex hull (monotone chain) of 2D points. */
function hull2(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}

/** Every distinct [u,v] array of the island (shared arrays are counted once). */
const islandUVs = (isl) => isl.flatMap((f) => f.uv);

/**
 * Pack islands (Face[][] with UVs) into the unit square: optional rotation to the minimum-area
 * bounding box (rotating calipers on the convex hull), uniform scale shared by all islands
 * (relative sizes are kept), shelf packing with `margin` UV units between islands and the border.
 */
function packIslands(islands, { margin = 0.02, rotate = true } = {}) {
  if (!islands.length) return;
  const boxes = islands.map((isl) => {
    const uvs = islandUVs(isl);
    if (rotate && uvs.length > 2) {
      const h = hull2(uvs.map((t) => [t[0], t[1]]));
      let best = { area: Infinity, ang: 0 };
      for (let i = 0; i < h.length; i++) {
        const a = h[i], b = h[(i + 1) % h.length];
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        const c = Math.cos(-ang), s = Math.sin(-ang);
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const p of h) { const x = p[0] * c - p[1] * s, y = p[0] * s + p[1] * c; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        const area = (x1 - x0) * (y1 - y0);
        if (area < best.area - 1e-12) best = { area, ang: -ang, w: x1 - x0, h: y1 - y0 };
      }
      let ang = best.ang;
      if (best.h > best.w) ang += Math.PI / 2; // lie flat: wide shelves pack better
      const c = Math.cos(ang), s = Math.sin(ang);
      for (const t of uvs) { const x = t[0] * c - t[1] * s, y = t[0] * s + t[1] * c; t[0] = x; t[1] = y; }
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const t of uvs) { x0 = Math.min(x0, t[0]); y0 = Math.min(y0, t[1]); x1 = Math.max(x1, t[0]); y1 = Math.max(y1, t[1]); }
    return { uvs, x0, y0, w: Math.max(x1 - x0, 1e-9), h: Math.max(y1 - y0, 1e-9) };
  });
  const order = boxes.map((_, i) => i).sort((a, b) =>
    Math.max(boxes[b].w, boxes[b].h) - Math.max(boxes[a].w, boxes[a].h) || boxes[b].w * boxes[b].h - boxes[a].w * boxes[a].h || a - b);
  // Skyline bottom-left packing into a strip of width W; islands may turn 90 degrees.
  const skyline = (W, gap) => {
    let sky = [{ x: 0, y: 0, w: W + gap }];
    const pos = [];
    let top = 0, right = 0;
    for (const i of order) {
      const b = boxes[i];
      let best = null;
      for (const r of rotate ? [false, true] : [false]) {
        const bw = (r ? b.h : b.w) + gap, bh = (r ? b.w : b.h) + gap;
        for (let s = 0; s < sky.length; s++) {
          const x = sky[s].x;
          if (x + bw > W + gap + 1e-12) break;
          let y = 0;
          for (let j = s; j < sky.length && sky[j].x < x + bw - 1e-12; j++) y = Math.max(y, sky[j].y);
          const score = y + bh;
          if (!best || score < best.score - 1e-12 || (Math.abs(score - best.score) <= 1e-12 && x < best.x)) best = { score, x, y, r, bw, bh };
        }
      }
      if (!best) { const r = b.w > b.h && rotate; best = { x: 0, y: top, r, bw: (r ? b.h : b.w) + gap, bh: (r ? b.w : b.h) + gap }; }
      pos[i] = best;
      // Raise the skyline over [x, x + bw).
      const x0 = best.x, x1 = best.x + best.bw, yTop = best.y + best.bh;
      const next = [];
      for (const seg of sky) {
        const s0 = seg.x, s1 = seg.x + seg.w;
        if (s1 <= x0 + 1e-12 || s0 >= x1 - 1e-12) { next.push(seg); continue; }
        if (s0 < x0) next.push({ x: s0, y: seg.y, w: x0 - s0 });
        if (s1 > x1) next.push({ x: x1, y: seg.y, w: s1 - x1 });
      }
      next.push({ x: x0, y: yTop, w: best.bw });
      next.sort((p, q) => p.x - q.x);
      sky = [];
      for (const seg of next) {
        const last = sky[sky.length - 1];
        if (last && Math.abs(last.y - seg.y) < 1e-12) last.w += seg.w; else sky.push({ ...seg });
      }
      top = Math.max(top, yTop - gap);
      right = Math.max(right, x1 - gap);
    }
    return { pos, size: Math.max(top, right) };
  };
  const layout = (gap) => {
    let tot = 0, maxSide = 0;
    for (const b of boxes) { tot += (b.w + gap) * (b.h + gap); maxSide = Math.max(maxSide, rotate ? Math.min(b.w, b.h) : b.w); }
    let best = null;
    for (let k = 0; k <= 24; k++) {
      const W = Math.max(maxSide, Math.sqrt(tot) * (0.7 + k * 0.03));
      const r = skyline(W, gap);
      if (!best || r.size < best.size - 1e-12) best = r;
    }
    return best;
  };
  let area = 0;
  for (const b of boxes) area += b.w * b.h;
  let scale = (1 - 2 * margin) / Math.sqrt(area * 1.2);
  let best = null;
  for (let iter = 0; iter < 8; iter++) {
    best = layout(margin / Math.max(scale, 1e-12));
    const next = (1 - 2 * margin) / best.size;
    const done = Math.abs(next - scale) < 1e-6 * scale;
    scale = next;
    if (done) break;
  }
  boxes.forEach((b, i) => {
    const { x, y, r } = best.pos[i];
    for (const t of b.uvs) {
      const lu = t[0] - b.x0, lv = t[1] - b.y0;
      const [pu, pv] = r ? [b.h - lv, lu] : [lu, lv]; // +90 degrees, no mirroring
      t[0] = (pu + x) * scale + margin;
      t[1] = (pv + y) * scale + margin;
    }
  });
}

/** Make sure every face owns its UV arrays (projections may share [u,v] arrays between faces). */
function ownUVs(faces) {
  const seen = new Set();
  for (const f of faces) {
    if (!f.uv) continue;
    f.uv = f.uv.map((t) => { if (seen.has(t)) return [t[0], t[1]]; seen.add(t); return t; });
  }
}

/**
 * Pack the UV islands into 0..1 (Blender: UV > Pack Islands). Islands are the UV-connected face
 * groups (see uvIslands). opts: { margin: 0.02, rotate: true, sel: false }
 */
P.uvPack = function uvPack({ margin = 0.02, rotate = true, sel = false } = {}) {
  const faces = targetFaces(this, sel).filter((f) => f.uv);
  ownUVs(faces);
  packIslands(connectedIslands(this, faces, { uv: true }), { margin, rotate });
  return this;
};

/**
 * Transform UVs: uvTransform({ offset: [du, dv], scale: s | [su, sv], rotate: radians,
 * pivot: [0.5, 0.5], sel }). Order: scale and rotate about the pivot, then offset.
 */
P.uvTransform = function uvTransform({ offset = [0, 0], scale = 1, rotate = 0, pivot = [0.5, 0.5], sel = false } = {}) {
  const [su, sv] = Array.isArray(scale) ? scale : [scale, scale];
  const c = Math.cos(rotate), s = Math.sin(rotate);
  const faces = targetFaces(this, sel).filter((f) => f.uv);
  ownUVs(faces);
  for (const f of faces) {
    for (const t of f.uv) {
      const x = (t[0] - pivot[0]) * su, y = (t[1] - pivot[1]) * sv;
      t[0] = pivot[0] + x * c - y * s + offset[0];
      t[1] = pivot[1] + x * s + y * c + offset[1];
    }
  }
  return this;
};

// ------------------------------------------------------------ queries

/**
 * UV islands: faces connected through edges whose UVs agree on both sides.
 * Returns [{ faces, min: [u, v], max: [u, v], uvArea, area }] (area = surface area in m^2).
 */
P.uvIslands = function uvIslands({ sel = false } = {}) {
  const faces = targetFaces(this, sel).filter((f) => f.uv);
  return connectedIslands(this, faces, { uv: true }).map((isl) => {
    const min = [Infinity, Infinity], max = [-Infinity, -Infinity];
    let uvA = 0, a = 0;
    for (const f of isl) {
      for (const t of f.uv) { min[0] = Math.min(min[0], t[0]); min[1] = Math.min(min[1], t[1]); max[0] = Math.max(max[0], t[0]); max[1] = Math.max(max[1], t[1]); }
      uvA += Math.abs(uvArea(f));
      a += f.area();
    }
    return { faces: isl, min, max, uvArea: uvA, area: a };
  });
};

/**
 * Seams from Islands: mark (only) the edges between two faces whose UVs disagree as seams.
 * opts: { clear: true  remove existing seams first, boundary: false  also mark open borders }
 */
P.markSeamsFromIslands = function markSeamsFromIslands({ clear = true, boundary = false } = {}) {
  if (clear) this.clearEdgeMarks('seam');
  for (const e of this.edges().values()) {
    let seam = false;
    if (e.faces.length === 2) {
      const [A, B] = e.faces;
      if (!A.f.uv || !B.f.uv) continue;
      const na = A.f.v.length, nb = B.f.v.length;
      const sameDir = B.f.v[B.i] === A.f.v[A.i];
      const a0 = A.f.uv[A.i], a1 = A.f.uv[(A.i + 1) % na];
      const b0 = sameDir ? B.f.uv[B.i] : B.f.uv[(B.i + 1) % nb], b1 = sameDir ? B.f.uv[(B.i + 1) % nb] : B.f.uv[B.i];
      seam = !sameUV(a0, b0) || !sameUV(a1, b1);
    } else seam = boundary;
    if (seam) this.edgeInfo(e.a, e.b, true).seam = true;
  }
  return this;
};

/**
 * UV quality metrics (all area-weighted over triangles; the global UV scale is factored out):
 *   { faces, missing (faces without UVs), islands, inBounds (fraction of corners in [0,1]),
 *     stretch   Sander's L2 stretch of the UV -> surface map, 1 = isometric up to a global scale
 *               (per-triangle values capped at 10, conformal ratios at 100),
 *     conformal mean sigma_max / sigma_min, 1 = angles preserved,
 *     areaDistortion mean |log(area ratio)|, 0 = uniform texel density,
 *     flipped   triangles mirrored in UV space,
 *     overlap   fraction of covered UV texels covered more than once (grid `res` x `res` over 0..1),
 *     coverage  fraction of the unit square covered }
 */
P.uvStats = function uvStats({ res = 256, sel = false } = {}) {
  const faces = targetFaces(this, sel);
  const withUV = faces.filter((f) => f.uv);
  let corners = 0, inside = 0;
  const tris = [];
  let A3 = 0, A2 = 0;
  for (const f of withUV) {
    for (const t of f.uv) { corners++; if (t[0] >= -1e-6 && t[0] <= 1 + 1e-6 && t[1] >= -1e-6 && t[1] <= 1 + 1e-6) inside++; }
    const fn = f.normal(new Vector3());
    for (const t of triangulateFace(f, fn)) {
      const p0 = f.v[t[0]].p, p1 = f.v[t[1]].p, p2 = f.v[t[2]].p;
      _a.subVectors(p1, p0); _b.subVectors(p2, p0);
      _n.crossVectors(_a, _b);
      const a3 = _n.length() * 0.5;
      if (a3 < 1e-14) continue;
      const l = _a.length();
      const ex = _a.clone().divideScalar(l), ey = _n.clone().normalize().cross(ex);
      const x1 = l, x2 = _b.dot(ex), y2 = _b.dot(ey); // (x1, 0), (x2, y2)
      const u0 = f.uv[t[0]], u1 = f.uv[t[1]], u2 = f.uv[t[2]];
      const du1 = u1[0] - u0[0], dv1 = u1[1] - u0[1], du2 = u2[0] - u0[0], dv2 = u2[1] - u0[1];
      // J = [du1 du2; dv1 dv2] * inv([x1 x2; 0 y2])
      const j00 = du1 / x1, j01 = (du2 - j00 * x2) / y2, j10 = dv1 / x1, j11 = (dv2 - j10 * x2) / y2;
      const a2 = 0.5 * (du1 * dv2 - du2 * dv1);
      A3 += a3; A2 += Math.abs(a2);
      tris.push({ a3, a2, J: [j00, j01, j10, j11], uv: [u0, u1, u2] });
    }
  }
  const scale = A3 > 0 ? Math.sqrt(A2 / A3) : 1; // UV units per metre
  let st = 0, conf = 0, ad = 0, flipped = 0;
  for (const t of tris) {
    const [a, b, c, d] = t.J.map((x) => x / (scale || 1));
    // Singular values of a 2x2 matrix.
    const e = (a + d) / 2, f = (a - d) / 2, g = (c + b) / 2, h = (c - b) / 2;
    const q = Math.hypot(e, h), r = Math.hypot(f, g);
    const s1 = q + r, s2 = Math.abs(q - r);
    // Sander's L2 stretch measures the inverse map (UV -> surface): 1 / sigma.
    // Per-triangle values are capped (degenerate UV triangles would otherwise dominate).
    st += t.a3 * Math.min(100, (1 / Math.max(s1 * s1, 1e-12) + 1 / Math.max(s2 * s2, 1e-12)) * 0.5);
    conf += t.a3 * Math.min(100, s2 > 1e-12 ? s1 / s2 : 100);
    ad += t.a3 * Math.abs(Math.log(Math.max(s1 * s2, 1e-12)));
    if (t.a2 < 0) flipped++;
  }
  // Overlap: rasterise UV triangles over the unit square.
  const grid = new Uint16Array(res * res);
  for (const t of tris) {
    const [p, q, r] = t.uv;
    const minX = Math.max(0, Math.floor(Math.min(p[0], q[0], r[0]) * res)), maxX = Math.min(res - 1, Math.floor(Math.max(p[0], q[0], r[0]) * res));
    const minY = Math.max(0, Math.floor(Math.min(p[1], q[1], r[1]) * res)), maxY = Math.min(res - 1, Math.floor(Math.max(p[1], q[1], r[1]) * res));
    const area = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]);
    if (Math.abs(area) < 1e-18) continue;
    const sgn = Math.sign(area);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const sx = (x + 0.5) / res + 1.3e-7, sy = (y + 0.5) / res + 2.9e-7; // off-grid: no ties on shared edges
        const w0 = ((q[0] - sx) * (r[1] - sy) - (r[0] - sx) * (q[1] - sy)) * sgn;
        const w1 = ((r[0] - sx) * (p[1] - sy) - (p[0] - sx) * (r[1] - sy)) * sgn;
        const w2 = ((p[0] - sx) * (q[1] - sy) - (q[0] - sx) * (p[1] - sy)) * sgn;
        if (w0 >= 0 && w1 >= 0 && w2 >= 0) grid[y * res + x]++;
      }
    }
  }
  let covered = 0, multi = 0;
  for (const g of grid) { if (g) covered++; if (g > 1) multi++; }
  return {
    faces: faces.length,
    missing: faces.length - withUV.length,
    islands: connectedIslands(this, withUV, { uv: true }).length,
    inBounds: corners ? inside / corners : 0,
    stretch: A3 ? Math.sqrt(st / A3) : 0,
    conformal: A3 ? conf / A3 : 0,
    areaDistortion: A3 ? ad / A3 : 0,
    flipped,
    overlap: covered ? multi / covered : 0,
    coverage: covered / (res * res),
  };
};
