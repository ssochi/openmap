// Deform modifiers and edit-mode transform tools (Blender: Lattice, Curve, Shrinkwrap,
// Laplacian Smooth, Simple Deform, Wave, Weighted Normal, Data Transfer modifiers and the
// Shear / To Sphere / Shrink-Fatten / Push-Pull / Proportional Editing transforms).
//
// Deformers never change topology. Every deformer accepts `{ group }` - a vertex group name or
// a function (p, vert) => weight - that weights its effect like Blender's "Vertex Group" field.
// The numerics follow Blender's C code so results match the real modifiers (see
// tools/parity/cases/deform.mjs).
import { Color, Quaternion, Vector3 } from 'three';
import { PolyMesh, triangulateFace } from '../PolyMesh.js';
import { weightOf } from './edges.js';
import { axisVector, rng, vec3 } from '../math.js';

const P = PolyMesh.prototype;
const AX = { x: 0, y: 1, z: 2 };
const FLT_EPSILON = 1.1920929e-7;
const comp = (p, i) => (i === 0 ? p.x : i === 1 ? p.y : p.z);
const setComp = (p, i, v) => { if (i === 0) p.x = v; else if (i === 1) p.y = v; else p.z = v; };
const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();

// ------------------------------------------------------------------ helpers

/** Per-vertex weights of a `group` option (null = everything at full strength). */
function groupWeights(verts, group) {
  if (group === null || group === undefined) return null;
  return verts.map((v) => (typeof group === 'function' ? group(v.p, v) : weightOf(v, group)));
}

/** Write deformed positions back, blending by the group weights like Blender's interp_v3_v3v3. */
function commit(verts, out, w) {
  for (let i = 0; i < verts.length; i++) {
    if (!out[i]) continue;
    if (w) {
      const k = w[i];
      if (k === 0) continue;
      verts[i].p.lerp(out[i], k);
    } else verts[i].p.copy(out[i]);
  }
}

/** Interior angle of face f at corner k. */
function cornerAngle(f, k) {
  const n = f.v.length;
  const p = f.v[k].p;
  _a.subVectors(f.v[(k + n - 1) % n].p, p).normalize();
  _b.subVectors(f.v[(k + 1) % n].p, p).normalize();
  return Math.acos(Math.min(1, Math.max(-1, _a.dot(_b))));
}

/**
 * Angle-weighted vertex normals (Blender's vertex normals), indexed by Vert.i - call
 * mesh.verts() first. faceFilter limits the faces that contribute (e.g. the selection).
 */
export function angleNormals(mesh, faceFilter = null) {
  const verts = mesh.verts();
  const out = verts.map(() => new Vector3());
  const fn = new Vector3();
  for (const f of mesh.faces) {
    if (f.v.length < 3 || (faceFilter && !faceFilter(f))) continue;
    f.normal(fn);
    for (let k = 0; k < f.v.length; k++) out[f.v[k].i].addScaledVector(fn, cornerAngle(f, k));
  }
  for (const n of out) n.normalize();
  return out;
}

/**
 * Selected verts + the transform pivot: 'median' (mean of the selected verts, Blender's
 * Median Point), 'bounds' (centre of their bounding box) or an explicit [x, y, z].
 */
function selection(mesh, pivot = 'median') {
  const verts = mesh.selectedVerts();
  const c = new Vector3();
  if (pivot && typeof pivot !== 'string') c.copy(vec3(pivot));
  else if (verts.length && pivot === 'bounds') {
    const lo = verts[0].p.clone(), hi = verts[0].p.clone();
    for (const v of verts) { lo.min(v.p); hi.max(v.p); }
    c.addVectors(lo, hi).multiplyScalar(0.5);
  } else if (verts.length) { for (const v of verts) c.add(v.p); c.multiplyScalar(1 / verts.length); }
  return { verts, c };
}

/**
 * Proportional-editing falloff curves (Blender: Proportional Editing Falloff).
 * Returns f(d) where d = 1 - distance / radius (1 at the selection, 0 at the radius).
 */
export function falloff(kind = 'smooth', seed = 1) {
  const r = rng(seed);
  switch (kind) {
    case 'sharp': return (d) => d * d;
    case 'root': return (d) => Math.sqrt(d);
    case 'linear': return (d) => d;
    case 'constant': return () => 1;
    case 'sphere': return (d) => Math.sqrt(2 * d - d * d);
    case 'inverseSquare': return (d) => d * (2 - d);
    case 'random': return (d) => r() * d;
    case 'smooth': default: return (d) => 3 * d * d - 2 * d * d * d;
  }
}

// ------------------------------------------------------------- Simple Deform

/**
 * Simple Deform modifier, numerically identical to Blender's.
 *   simpleDeform({ mode: 'twist' | 'bend' | 'taper' | 'stretch', angle | factor, axis: 'x'|'y'|'z',
 *                  limits: [0, 1], origin: [x,y,z], lock: 'x' | 'xz' ..., group })
 * Like Blender the effect is relative to `origin` (default: the mesh origin), angle / factor
 * spans the `limits` range (fractions of the bounds along the limit axis) and the parts outside
 * the limits continue rigidly. twist rotates around `axis`, taper scales the cross-section by
 * 1 + factor * t, stretch lengthens along `axis` (volume-preserving squash).
 * bend: `axis` is the axis the mesh curls AROUND; the mesh length runs along Z for axis x / y and
 * along X for axis z (Blender's convention). Pass `length: 'y'` to bend along another axis
 * (an extension; Blender cannot bend along its own up axis).
 */
P.simpleDeform = function simpleDeform(opts = {}) {
  const { mode = 'twist', axis = 'y', limits = [0, 1], origin = null, lock = '', group = null } = opts;
  const f0 = opts.angle ?? opts.factor ?? Math.PI / 4;
  const D = AX[axis];
  let L, T;
  if (mode === 'bend') {
    L = opts.length ? AX[opts.length] : D === 2 ? 0 : 2;
    T = 3 - D - L;
  }
  const limitAxis = mode === 'bend' ? L : D;
  const lockAxes = [...lock].map((ch) => AX[ch]).filter((a) => a !== undefined && !(mode === 'bend' && a === D));
  const o = origin ? vec3(origin) : new Vector3();
  const verts = this.verts();
  const w = groupWeights(verts, group);

  let lower = Infinity, upper = -Infinity;
  for (const v of verts) {
    const x = comp(v.p, limitAxis) - comp(o, limitAxis);
    if (x < lower) lower = x;
    if (x > upper) upper = x;
  }
  const l0 = Math.min(limits[0], limits[1]), l1 = Math.max(limits[0], limits[1]);
  const lim0 = lower + (upper - lower) * l0, lim1 = lower + (upper - lower) * l1;
  const fac = f0 / Math.max(FLT_EPSILON, lim1 - lim0);
  if (mode === 'bend' && Math.abs(fac) < 1e-6) return this;
  const map = D === 0 ? [1, 2, 0] : D === 1 ? [2, 0, 1] : [0, 1, 2];

  const co = [0, 0, 0], dcut = [0, 0, 0], r = [0, 0, 0];
  const out = verts.map((v, i) => {
    if (w && w[i] === 0) return null;
    co[0] = v.p.x - o.x; co[1] = v.p.y - o.y; co[2] = v.p.z - o.z;
    dcut[0] = dcut[1] = dcut[2] = 0;
    for (const a of lockAxes) { dcut[a] = co[a]; co[a] = 0; }
    const val = Math.min(lim1, Math.max(lim0, co[limitAxis]));
    dcut[limitAxis] = co[limitAxis] - val;
    co[limitAxis] = val;
    if (mode === 'bend') {
      const theta = co[L] * fac;
      const s = Math.sin(theta), c = Math.cos(theta);
      r[D] = co[D] + dcut[D];
      r[T] = co[T] * c + (1 - c) / fac + s * dcut[L];
      r[L] = -(co[T] - 1 / fac) * s + c * dcut[L];
    } else {
      const x = co[map[0]], y = co[map[1]], z = co[map[2]];
      let rx = x, ry = y, rz = z;
      if (mode === 'twist') {
        const theta = z * fac, s = Math.sin(theta), c = Math.cos(theta);
        rx = x * c - y * s;
        ry = x * s + y * c;
      } else if (mode === 'taper') {
        const sc = z * fac;
        rx = x + x * sc;
        ry = y + y * sc;
      } else if (mode === 'stretch') {
        const sc = z * z * fac - fac + 1;
        rx = x * sc;
        ry = y * sc;
        rz = z * (1 + fac);
      } else throw new Error(`simpleDeform(): unknown mode '${mode}'`);
      r[map[0]] = rx + dcut[map[0]];
      r[map[1]] = ry + dcut[map[1]];
      r[map[2]] = rz + dcut[map[2]];
    }
    return new Vector3(r[0] + o.x, r[1] + o.y, r[2] + o.z);
  });
  commit(verts, out, w);
  return this;
};

/** Simple Deform > Stretch along `axis` (factor 0.5 = 50 % longer, thinner in the middle). */
P.stretch = function stretch(factor = 0.5, axis = 'y', opts = {}) {
  return this.simpleDeform({ ...opts, mode: 'stretch', factor, axis });
};

// ------------------------------------------------------------------- Lattice

const INTERP = { linear: 0, cardinal: 1, bspline: 2, catmull: 3, catmullrom: 3 };

/** Blender's key_curve_position_weights: 4 weights for the points around parameter t. */
export function keyWeights(t, type = 'bspline', out = [0, 0, 0, 0]) {
  const kind = typeof type === 'number' ? type : INTERP[type];
  if (kind === 0) {
    out[0] = 0; out[1] = 1 - t; out[2] = t; out[3] = 0;
    return out;
  }
  const t2 = t * t, t3 = t2 * t;
  if (kind === 2) {
    out[0] = -0.16666666 * t3 + 0.5 * t2 - 0.5 * t + 0.16666666;
    out[1] = 0.5 * t3 - t2 + 0.66666666;
    out[2] = -0.5 * t3 + 0.5 * t2 + 0.5 * t + 0.16666666;
    out[3] = 0.16666666 * t3;
    return out;
  }
  const fc = kind === 1 ? 0.71 : 0.5;
  out[0] = -fc * t3 + 2 * fc * t2 - fc * t;
  out[1] = (2 - fc) * t3 + (fc - 3) * t2 + 1;
  out[2] = (fc - 2) * t3 + (3 - 2 * fc) * t2 + fc * t;
  out[3] = fc * t3 - fc * t2;
  return out;
}

/**
 * A lattice cage (Blender: Lattice object). Control points are stored u-fastest in `points`
 * (world-space Vector3s you can move); `rest` keeps the undeformed grid.
 *   const lat = new Lattice({ resolution: [3, 2, 2], min, max, interpolation: 'bspline' })
 *   lat.point(2, 1, 1).y += 0.5;  mesh.lattice(lat)
 */
export class Lattice {
  constructor({ resolution = [2, 2, 2], min = [-0.5, -0.5, -0.5], max = [0.5, 0.5, 0.5], interpolation = 'bspline' } = {}) {
    this.res = typeof resolution === 'number' ? [resolution, resolution, resolution] : [...resolution];
    this.min = vec3(min).clone();
    this.max = vec3(max).clone();
    this.center = this.min.clone().add(this.max).multiplyScalar(0.5);
    this.size = this.max.clone().sub(this.min);
    for (let i = 0; i < 3; i++) if (Math.abs(comp(this.size, i)) < 1e-9) setComp(this.size, i, 1);
    const types = Array.isArray(interpolation) ? interpolation : [interpolation, interpolation, interpolation];
    this.types = types.map((t) => INTERP[t] ?? 2);
    this.rest = [];
    this.points = [];
    const [nu, nv, nw] = this.res;
    for (let w = 0; w < nw; w++) {
      for (let v = 0; v < nv; v++) {
        for (let u = 0; u < nu; u++) {
          const p = new Vector3(this._f(0, u), this._f(1, v), this._f(2, w)).multiply(this.size).add(this.center);
          this.rest.push(p);
          this.points.push(p.clone());
        }
      }
    }
  }

  /** Lattice-local coordinate of grid index i along an axis (Blender: fu + i * du). */
  _f(axis, i) {
    const n = this.res[axis];
    return n > 1 ? -0.5 + i / (n - 1) : 0;
  }

  index(u, v, w) { return (w * this.res[1] + v) * this.res[0] + u; }

  /** The (movable) control point at grid index u, v, w. */
  point(u, v, w) { return this.points[this.index(u, v, w)]; }

  /** Deform a point in place (Blender: BKE_lattice_deform_data_eval_co). */
  deform(p, weight = 1) {
    const [nu, nv, nw] = this.res;
    const t = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    const idx = [0, 0, 0];
    for (let a = 0; a < 3; a++) {
      const n = this.res[a];
      if (n > 1) {
        const local = (comp(p, a) - comp(this.center, a)) / comp(this.size, a);
        let x = (local + 0.5) * (n - 1);
        const i = Math.floor(x);
        x -= i;
        idx[a] = i;
        keyWeights(x, this.types[a], t[a]);
      } else {
        t[a][0] = t[a][2] = t[a][3] = 0; t[a][1] = 1; idx[a] = 0;
      }
    }
    const clampI = (i, n) => (i < 0 ? 0 : i >= n ? n - 1 : i);
    let dx = 0, dy = 0, dz = 0;
    for (let ww = idx[2] - 1; ww <= idx[2] + 2; ww++) {
      const fw = weight * t[2][ww - idx[2] + 1];
      if (fw === 0) continue;
      const iw = clampI(ww, nw);
      for (let vv = idx[1] - 1; vv <= idx[1] + 2; vv++) {
        const fv = fw * t[1][vv - idx[1] + 1];
        if (fv === 0) continue;
        const iv = clampI(vv, nv);
        for (let uu = idx[0] - 1; uu <= idx[0] + 2; uu++) {
          const fu = fv * t[0][uu - idx[0] + 1];
          if (fu === 0) continue;
          const k = (iw * nv + iv) * nu + clampI(uu, nu);
          const a = this.points[k], b = this.rest[k];
          dx += (a.x - b.x) * fu; dy += (a.y - b.y) * fu; dz += (a.z - b.z) * fu;
        }
      }
    }
    p.x += dx; p.y += dy; p.z += dz;
    return p;
  }
}

/**
 * Lattice modifier / free-form deformation.
 *   lattice({ resolution: [3, 3, 3], deform: (point, [iu, iv, iw], [u, v, w]) => { point.y += ... } })
 *   lattice({ resolution, points: [[x,y,z], ...] })     explicit control points (u fastest)
 *   lattice(latticeInstance)                             a prepared Lattice
 * The cage spans `bounds` ([[min], [max]], default: the mesh bounds grown by `padding`).
 * deform() receives each control point (world space, mutate it or return a new position),
 * its grid index and its normalised 0..1 position in the cage.
 * interpolation: 'bspline' (Blender default) | 'linear' | 'cardinal' | 'catmull', or one per axis.
 */
P.lattice = function lattice(opts = {}) {
  let lat = opts instanceof Lattice ? opts : opts.lattice;
  const group = opts instanceof Lattice ? null : opts.group;
  if (!lat) {
    const { resolution = [3, 3, 3], bounds = null, padding = 0, interpolation = 'bspline', deform = null, points = null } = opts;
    let min, max;
    if (bounds) { min = vec3(bounds[0]).clone(); max = vec3(bounds[1]).clone(); } else {
      const b = this.bounds();
      min = b.min.subScalar(padding);
      max = b.max.addScalar(padding);
    }
    lat = new Lattice({ resolution, min, max, interpolation });
    const [nu, nv, nw] = lat.res;
    if (points) {
      const list = typeof points === 'function' ? lat.points.map((p, i) => points(p.clone(), i)) : points;
      list.forEach((q, i) => lat.points[i].copy(vec3(q)));
    }
    if (deform) {
      for (let w = 0; w < nw; w++) {
        for (let v = 0; v < nv; v++) {
          for (let u = 0; u < nu; u++) {
            const p = lat.point(u, v, w);
            const uvw = [nu > 1 ? u / (nu - 1) : 0.5, nv > 1 ? v / (nv - 1) : 0.5, nw > 1 ? w / (nw - 1) : 0.5];
            const r = deform(p, [u, v, w], uvw);
            if (r && r !== p) p.copy(vec3(r));
          }
        }
      }
    }
  }
  const verts = this.verts();
  const w = groupWeights(verts, group);
  for (let i = 0; i < verts.length; i++) {
    const k = w ? w[i] : 1;
    if (k !== 0) lat.deform(verts[i].p, k);
  }
  return this;
};

// --------------------------------------------------------------------- Curve

/** Blender's vec_to_quat (track axis 0..5 = X Y Z -X -Y -Z, up axis 0..2) -> three Quaternion. */
export function trackQuat(vec, axis = 5, upflag = 1) {
  const q = new Quaternion();
  const len = vec.length();
  if (len === 0) return q;
  let tv;
  if (axis > 2) { tv = [vec.x, vec.y, vec.z]; axis -= 3; } else tv = [-vec.x, -vec.y, -vec.z];
  const eps = 1e-4;
  let nor, co;
  if (axis === 0) {
    nor = [0, -tv[2], tv[1]];
    if (Math.abs(tv[1]) + Math.abs(tv[2]) < eps) nor[1] = 1;
    co = tv[0];
  } else if (axis === 1) {
    nor = [tv[2], 0, -tv[0]];
    if (Math.abs(tv[0]) + Math.abs(tv[2]) < eps) nor[2] = 1;
    co = tv[1];
  } else {
    nor = [-tv[1], tv[0], 0];
    if (Math.abs(tv[0]) + Math.abs(tv[1]) < eps) nor[0] = 1;
    co = tv[2];
  }
  co /= len;
  const n = new Vector3(nor[0], nor[1], nor[2]).normalize();
  q.setFromAxisAngle(n, Math.acos(Math.max(-1, Math.min(1, co))));
  if (axis !== upflag) {
    const fp = new Vector3(0, 0, 1).applyQuaternion(q); // third column of the rotation matrix
    let angle;
    if (axis === 0) angle = upflag === 1 ? 0.5 * Math.atan2(fp.z, fp.y) : -0.5 * Math.atan2(fp.y, fp.z);
    else if (axis === 1) angle = upflag === 0 ? -0.5 * Math.atan2(fp.z, fp.x) : 0.5 * Math.atan2(fp.x, fp.z);
    else angle = upflag === 0 ? 0.5 * Math.atan2(-fp.y, -fp.x) : -0.5 * Math.atan2(-fp.x, -fp.y);
    const c = Math.cos(angle), s = Math.sin(angle) / len;
    const q2 = new Quaternion(tv[0] * s, tv[1] * s, tv[2] * s, c);
    q.premultiply(q2);
  }
  return q;
}

/** Blender's interp_qt_qtqt (slerp along the shortest arc, linear when nearly equal). */
function slerpQ(a, b, t, out = new Quaternion()) {
  let cosom = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  let s = 1;
  if (cosom < 0) { cosom = -cosom; s = -1; }
  let sc1, sc2;
  if (1 - cosom > 0.0001) {
    const omega = Math.acos(cosom), sinom = Math.sin(omega);
    sc1 = Math.sin((1 - t) * omega) / sinom;
    sc2 = Math.sin(t * omega) / sinom;
  } else { sc1 = 1 - t; sc2 = t; }
  sc1 *= s;
  return out.set(a.x * sc1 + b.x * sc2, a.y * sc1 + b.y * sc2, a.z * sc1 + b.z * sc2, a.w * sc1 + b.w * sc2);
}

const SQ = Math.SQRT1_2;
// quat_apply_track tables (w, x, y, z), matching vec_to_quat.
const TRACK = [[SQ, 0, -SQ, 0], [0.5, 0.5, 0.5, 0.5], [SQ, 0, 0, SQ], [SQ, 0, SQ, 0], [0.5, -0.5, -0.5, 0.5], [0, SQ, SQ, 0]];

function applyTrack(q, axis, upflag) {
  const t = TRACK[axis];
  q.multiply(new Quaternion(t[1], t[2], t[3], t[0]));
  const a = axis > 2 ? axis - 3 : axis;
  if (upflag !== (2 - a) >> 1) {
    const r = [0, 0, 0];
    r[a] = a === 1 ? SQ : -SQ;
    q.multiply(new Quaternion(r[0], r[1], r[2], SQ));
  }
  return q;
}

function applyTrackVec(v, axis) {
  const [x, y, z] = v;
  if (axis === 0 || axis === 3) { v[1] = z; v[2] = -y; } else if (axis === 4) { v[0] = -z; v[2] = x; } else if (axis === 5) { v[0] = -x; v[1] = -y; }
}

/**
 * A path with Blender's bevel-list frames (minimum twist), shared by curveDeform.
 * Returns { points, quats, radius, accum, length, at(fac) -> { loc, quat, radius } }.
 */
export function curvePath(path, { closed = false, radius = null, tilt = null } = {}) {
  const pts = path.map((p) => vec3(p).clone());
  const n = pts.length;
  if (n < 2) throw new Error('curvePath(): need at least two points');
  const segs = closed ? n : n - 1;
  const accum = [];
  let total = 0;
  for (let i = 0; i < segs; i++) { total += pts[i].distanceTo(pts[(i + 1) % n]); accum.push(total); }
  const tOf = (i) => (i === 0 ? 0 : accum[i - 1] / (total || 1));
  const rad = pts.map((_, i) => (radius === null ? 1 : typeof radius === 'function' ? radius(tOf(i), i) : Array.isArray(radius) ? radius[i] : radius));
  const tilts = pts.map((_, i) => (tilt === null ? 0 : typeof tilt === 'function' ? tilt(tOf(i), i) : Array.isArray(tilt) ? tilt[i] : tilt * tOf(i)));
  // Directions: bisectors inside, segment directions at the open ends.
  const dirs = pts.map((p, i) => {
    if (!closed && i === 0) return new Vector3().subVectors(pts[1], p).normalize();
    if (!closed && i === n - 1) return new Vector3().subVectors(p, pts[n - 2]).normalize();
    const a = pts[(i + n - 1) % n], c = pts[(i + 1) % n];
    const d1 = new Vector3().subVectors(p, a).normalize();
    const d2 = new Vector3().subVectors(c, p).normalize();
    return d1.add(d2).normalize();
  });
  const quats = new Array(n);
  const minTwist = (cur, prev) => {
    const angle = Math.acos(Math.max(-1, Math.min(1, dirs[prev].dot(dirs[cur]))));
    if (angle > 0) {
      const ax = new Vector3().crossVectors(dirs[prev], dirs[cur]);
      if (ax.lengthSq() > 0) {
        quats[cur] = new Quaternion().setFromAxisAngle(ax.normalize(), angle).multiply(quats[prev]);
        return;
      }
    }
    quats[cur] = quats[prev].clone();
  };
  if (!closed) {
    quats[0] = trackQuat(dirs[0], 5, 1);
    for (let i = 1; i < n; i++) minTwist(i, i - 1);
  } else {
    // Blender's order: the last point is initialised directly, 0..n-2 propagate from it, and
    // the mismatch between the last two is spread over the loop.
    quats[n - 1] = trackQuat(dirs[n - 1], 5, 1);
    minTwist(0, n - 1);
    for (let i = 1; i < n - 1; i++) minTwist(i, i - 1);
    const first = n - 1, last = n - 2;
    const v1 = new Vector3(0, 1, 0).applyQuaternion(quats[first]).normalize();
    const v2 = new Vector3(0, 1, 0).applyQuaternion(quats[last]).normalize();
    const ang0 = Math.acos(Math.max(-1, Math.min(1, dirs[first].dot(dirs[last]))));
    const cr = new Vector3().crossVectors(dirs[last], dirs[first]);
    if (cr.lengthSq() > 0) v2.applyQuaternion(new Quaternion().setFromAxisAngle(cr.normalize(), ang0));
    let angle = Math.acos(Math.max(-1, Math.min(1, v1.dot(v2))));
    const cr2 = new Vector3().crossVectors(v1, v2).normalize();
    if (Math.acos(Math.max(-1, Math.min(1, dirs[first].dot(cr2)))) < Math.PI / 2) angle = -angle;
    // Blender walks last, 0, 1, ... with nr counting down from n.
    const order = [n - 1, ...Array.from({ length: n - 1 }, (_, i) => i)];
    order.forEach((idx, k) => {
      const nr = n - 1 - k;
      const angFac = angle * (1 - nr / n);
      quats[idx] = new Quaternion().setFromAxisAngle(dirs[idx], angFac).multiply(quats[idx]);
    });
  }
  for (let i = 0; i < n; i++) {
    if (tilts[i]) quats[i] = new Quaternion().setFromAxisAngle(dirs[i], tilts[i]).multiply(quats[i]);
    quats[i].normalize();
  }
  const q = new Quaternion();
  return {
    points: pts, quats, dirs, radius: rad, accum, length: total, closed,
    /** Position / orientation / radius at fraction `fac` of the length (extrapolates past the ends). */
    at(fac) {
      if (closed && (fac < 0 || fac > 1)) fac -= Math.floor(fac); // cyclic paths wrap around
      const goal = fac * total;
      let idx;
      if (fac <= 0 || fac >= 1) idx = Math.floor(Math.min(1, Math.max(0, fac)) * (segs - 1));
      else {
        let lo = 0, hi = segs - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (accum[mid] < goal) lo = mid + 1; else hi = mid; }
        idx = lo;
      }
      const prev = idx === 0 ? 0 : accum[idx - 1];
      const frac = (goal - prev) / ((accum[idx] - prev) || 1);
      const i1 = idx, i2 = (idx + 1) % n;
      const loc = new Vector3().lerpVectors(pts[i1], pts[i2], frac);
      // Past the ends only the position extrapolates; orientation and radius stay clamped.
      const fc = Math.min(1, Math.max(0, frac));
      slerpQ(quats[i1], quats[i2], fc, q);
      return { loc, quat: q.clone(), radius: rad[i1] + (rad[i2] - rad[i1]) * fc };
    },
  };
}

/**
 * Curve modifier: bend the mesh so its `axis` follows a path.
 *   curveDeform(points, { axis: 'x' | 'y' | 'z' | '-x' ..., stretch: false, radius, twist, closed })
 * The path is a polyline in mesh space (pass spline(...) samples for smooth curves); like a
 * Blender poly curve it uses minimum-twist frames. Like Blender, coordinate 0 along `axis` maps to
 * the first path point and the mesh is laid along the path by arc length (parts beyond the ends
 * continue straight); bounds: true starts at the mesh minimum instead (Blender: Bounds Clamp).
 * stretch: true fits the mesh length to the path (implies bounds). radius: number | [] | (t, i) =>
 * scale of the cross-section; twist: total radians or (t, i) => tilt per path point (Blender: tilt).
 */
P.curveDeform = function curveDeform(path, opts = {}) {
  const { axis = 'x', stretch = false, radius = null, twist = null, closed = false, bounds = stretch, group = null } = opts;
  const curve = path.quats ? path : curvePath(path, { closed, radius, tilt: twist });
  const neg = axis.startsWith('-');
  const index = AX[axis.replace(/[+-]/, '')];
  const ax6 = index + (neg ? 3 : 0);
  const upflag = ax6 === 0 || ax6 === 2 ? 1 : 0;
  const verts = this.verts();
  const w = groupWeights(verts, group);
  let dmin = neg ? -1 : 0, dmax = neg ? 0 : 1;
  if (bounds) {
    dmin = Infinity; dmax = -Infinity;
    verts.forEach((v, i) => {
      if (w && !(w[i] > 0)) return;
      const c = comp(v.p, index);
      if (c < dmin) dmin = c;
      if (c > dmax) dmax = c;
    });
  }
  const len = curve.length;
  const cent = [0, 0, 0];
  const out = verts.map((v, i) => {
    if (w && w[i] === 0) return null;
    const c = comp(v.p, index);
    let fac;
    if (neg) fac = stretch ? -(c - dmax) / (dmax - dmin) : -(c - dmax) / len;
    else if (stretch) fac = (c - dmin) / (dmax - dmin);
    else fac = len > FLT_EPSILON ? (c - dmin) / len : 0;
    const { loc, quat, radius: r } = curve.at(fac);
    applyTrack(quat, ax6, upflag).normalize();
    cent[0] = v.p.x; cent[1] = v.p.y; cent[2] = v.p.z;
    applyTrackVec(cent, ax6);
    cent[index] = 0;
    return new Vector3(cent[0] * r, cent[1] * r, cent[2] * r).applyQuaternion(quat).add(loc);
  });
  commit(verts, out, w);
  return this;
};

// ----------------------------------------------------------------------- BVH

/** Closest point on triangle abc to p (Ericson). Writes the point to out, returns barycentrics [wa, wb, wc]. */
function closestOnTri(px, py, pz, t, o, out) {
  const ax = t[o], ay = t[o + 1], az = t[o + 2];
  const abx = t[o + 3] - ax, aby = t[o + 4] - ay, abz = t[o + 5] - az;
  const acx = t[o + 6] - ax, acy = t[o + 7] - ay, acz = t[o + 8] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let u, v, ww; // weights of a, b, c
  if (d1 <= 0 && d2 <= 0) { u = 1; v = 0; ww = 0; } else {
    const bpx = px - t[o + 3], bpy = py - t[o + 4], bpz = pz - t[o + 5];
    const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    const cpx = px - t[o + 6], cpy = py - t[o + 7], cpz = pz - t[o + 8];
    const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) { u = 0; v = 1; ww = 0; } else if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      const s = d1 / (d1 - d3); u = 1 - s; v = s; ww = 0;
    } else if (d6 >= 0 && d5 <= d6) { u = 0; v = 0; ww = 1; } else if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      const s = d2 / (d2 - d6); u = 1 - s; v = 0; ww = s;
    } else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const s = (d4 - d3) / (d4 - d3 + (d5 - d6)); u = 0; v = 1 - s; ww = s;
    } else {
      const den = 1 / (va + vb + vc);
      v = vb * den; ww = vc * den; u = 1 - v - ww;
    }
  }
  out.set(ax + abx * v + acx * ww, ay + aby * v + acy * ww, az + abz * v + acz * ww);
  return [u, v, ww];
}

/**
 * Bounding-volume hierarchy over a mesh's triangles for closest-point and ray queries
 * (Blender: BVHTree). Quads are split like Blender's tessellation (0-2 diagonal unless flipped).
 *   const bvh = meshBVH(mesh)
 *   bvh.closestPoint(p) -> { point, distance, normal, face, verts: [Vert x3], bary: [w0, w1, w2], tri }
 *   bvh.raycast(origin, dir, { maxDist, near, cull: 'back' | 'front' }) -> same + { distance } | null
 *   bvh.intersects(origin, dir, maxDist) -> boolean (any hit, cheaper)
 *   bvh.nearestVertex(p) -> { vert, distance }
 * The BVH snapshots positions; rebuild it after moving the mesh.
 */
export class MeshBVH {
  constructor(mesh) {
    const tv = [], tf = [];
    for (const f of mesh.faces) {
      const v = f.v;
      if (v.length < 3) continue;
      if (v.length === 4) {
        if (quadFlip(v[0].p, v[1].p, v[2].p, v[3].p)) { tv.push(v[0], v[1], v[3], v[1], v[2], v[3]); } else tv.push(v[0], v[1], v[2], v[0], v[2], v[3]);
        tf.push(f, f);
        continue;
      }
      for (const t of triangulateFace(f, f.normal(new Vector3()))) { tv.push(v[t[0]], v[t[1]], v[t[2]]); tf.push(f); }
    }
    const n = tf.length;
    this.mesh = mesh;
    this.count = n;
    this.tv = tv;
    this.tf = tf;
    const T = (this.tri = new Float64Array(n * 9));
    const N = (this.nrm = new Float64Array(n * 3));
    const cen = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) { const p = tv[i * 3 + k].p; T[i * 9 + k * 3] = p.x; T[i * 9 + k * 3 + 1] = p.y; T[i * 9 + k * 3 + 2] = p.z; }
      const o = i * 9;
      const ex = T[o + 3] - T[o], ey = T[o + 4] - T[o + 1], ez = T[o + 5] - T[o + 2];
      const fx = T[o + 6] - T[o], fy = T[o + 7] - T[o + 1], fz = T[o + 8] - T[o + 2];
      let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      N[i * 3] = nx; N[i * 3 + 1] = ny; N[i * 3 + 2] = nz;
      for (let k = 0; k < 3; k++) cen[i * 3 + k] = (T[o + k] + T[o + 3 + k] + T[o + 6 + k]) / 3;
    }
    this.order = new Int32Array(n).map((_, i) => i);
    const max = Math.max(1, 2 * n);
    this.bmin = new Float64Array(max * 3);
    this.bmax = new Float64Array(max * 3);
    this.left = new Int32Array(max).fill(-1);
    this.right = new Int32Array(max).fill(-1);
    this.start = new Int32Array(max);
    this.cnt = new Int32Array(max);
    this.nodes = 0;
    if (n) this._build(0, n, cen);
  }

  _build(start, end, cen) {
    const id = this.nodes++;
    const T = this.tri, ord = this.order;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = start; i < end; i++) {
      const o = ord[i] * 9;
      for (let k = 0; k < 9; k += 3) {
        const x = T[o + k], y = T[o + k + 1], z = T[o + k + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
    }
    this.bmin[id * 3] = x0; this.bmin[id * 3 + 1] = y0; this.bmin[id * 3 + 2] = z0;
    this.bmax[id * 3] = x1; this.bmax[id * 3 + 1] = y1; this.bmax[id * 3 + 2] = z1;
    if (end - start <= 4) { this.start[id] = start; this.cnt[id] = end - start; return id; }
    let ax = 0;
    const ex = x1 - x0, ey = y1 - y0, ez = z1 - z0;
    if (ey > ex && ey >= ez) ax = 1; else if (ez > ex && ez > ey) ax = 2;
    const sub = Array.from(ord.subarray(start, end)).sort((a, b) => cen[a * 3 + ax] - cen[b * 3 + ax]);
    ord.set(sub, start);
    const mid = (start + end) >> 1;
    this.cnt[id] = 0;
    this.left[id] = this._build(start, mid, cen);
    this.right[id] = this._build(mid, end, cen);
    return id;
  }

  _boxDist2(id, px, py, pz) {
    const a = this.bmin, b = this.bmax, o = id * 3;
    const dx = px < a[o] ? a[o] - px : px > b[o] ? px - b[o] : 0;
    const dy = py < a[o + 1] ? a[o + 1] - py : py > b[o + 1] ? py - b[o + 1] : 0;
    const dz = pz < a[o + 2] ? a[o + 2] - pz : pz > b[o + 2] ? pz - b[o + 2] : 0;
    return dx * dx + dy * dy + dz * dz;
  }

  _hit(t, point, distance, bary) {
    return {
      point, distance, tri: t, bary, face: this.tf[t],
      verts: [this.tv[t * 3], this.tv[t * 3 + 1], this.tv[t * 3 + 2]],
      normal: new Vector3(this.nrm[t * 3], this.nrm[t * 3 + 1], this.nrm[t * 3 + 2]),
    };
  }

  /** Closest point on the surface (null if none within maxDist). */
  closestPoint(p, maxDist = Infinity) {
    if (!this.count) return null;
    const px = p.x, py = p.y, pz = p.z;
    let best = maxDist * maxDist, bestT = -1, bestBary = null;
    const bestP = new Vector3(), tmp = new Vector3();
    const stack = [0];
    while (stack.length) {
      const id = stack.pop();
      if (this._boxDist2(id, px, py, pz) >= best) continue;
      if (this.left[id] < 0) {
        for (let i = this.start[id], e = i + this.cnt[id]; i < e; i++) {
          const t = this.order[i];
          const bary = closestOnTri(px, py, pz, this.tri, t * 9, tmp);
          const d = tmp.distanceToSquared(p);
          if (d < best) { best = d; bestT = t; bestBary = bary; bestP.copy(tmp); }
        }
      } else {
        const l = this.left[id], r = this.right[id];
        const dl = this._boxDist2(l, px, py, pz), dr = this._boxDist2(r, px, py, pz);
        if (dl < dr) { stack.push(r, l); } else stack.push(l, r);
      }
    }
    return bestT < 0 ? null : this._hit(bestT, bestP, Math.sqrt(best), bestBary);
  }

  _ray(o, d, maxDist, near, cull, any) {
    if (!this.count) return null;
    const ox = o.x, oy = o.y, oz = o.z;
    const len = Math.hypot(d.x, d.y, d.z) || 1;
    const dx = d.x / len, dy = d.y / len, dz = d.z / len;
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
    let best = maxDist, bestT = -1, bu = 0, bv = 0;
    const T = this.tri, N = this.nrm;
    const stack = [0];
    while (stack.length) {
      const id = stack.pop();
      const a = this.bmin, b = this.bmax, k = id * 3;
      let t0 = (a[k] - ox) * ix, t1 = (b[k] - ox) * ix;
      let tmin = Math.min(t0, t1), tmax = Math.max(t0, t1);
      t0 = (a[k + 1] - oy) * iy; t1 = (b[k + 1] - oy) * iy;
      tmin = Math.max(tmin, Math.min(t0, t1)); tmax = Math.min(tmax, Math.max(t0, t1));
      t0 = (a[k + 2] - oz) * iz; t1 = (b[k + 2] - oz) * iz;
      tmin = Math.max(tmin, Math.min(t0, t1)); tmax = Math.min(tmax, Math.max(t0, t1));
      if (Number.isNaN(tmin) || Number.isNaN(tmax)) { tmin = -Infinity; tmax = Infinity; }
      if (tmax < Math.max(tmin, near - 1e-9) || tmin > best) continue;
      if (this.left[id] >= 0) { stack.push(this.left[id], this.right[id]); continue; }
      for (let i = this.start[id], e = i + this.cnt[id]; i < e; i++) {
        const t = this.order[i], q = t * 9;
        if (cull) {
          const dn = dx * N[t * 3] + dy * N[t * 3 + 1] + dz * N[t * 3 + 2];
          if ((cull === 'back' && dn >= 0) || (cull === 'front' && dn <= 0)) continue;
        }
        const e1x = T[q + 3] - T[q], e1y = T[q + 4] - T[q + 1], e1z = T[q + 5] - T[q + 2];
        const e2x = T[q + 6] - T[q], e2y = T[q + 7] - T[q + 1], e2z = T[q + 8] - T[q + 2];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-14) continue;
        const inv = 1 / det;
        const tx = ox - T[q], ty = oy - T[q + 1], tz = oz - T[q + 2];
        const u = (tx * px + ty * py + tz * pz) * inv;
        if (u < -1e-7 || u > 1 + 1e-7) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < -1e-7 || u + v > 1 + 1e-7) continue;
        const dist = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (dist < near || dist >= best) continue;
        if (any) return true;
        best = dist; bestT = t; bu = u; bv = v;
      }
    }
    if (any) return false;
    if (bestT < 0) return null;
    const point = new Vector3(ox + dx * best, oy + dy * best, oz + dz * best);
    return this._hit(bestT, point, best, [1 - bu - bv, bu, bv]);
  }

  /** Nearest ray hit (direction need not be normalised; distance is in world units). */
  raycast(origin, dir, { maxDist = Infinity, near = 0, cull = null } = {}) {
    return this._ray(origin, dir, maxDist, near, cull, false);
  }

  /** True when the ray hits anything closer than maxDist. */
  intersects(origin, dir, maxDist = Infinity, near = 0) {
    return this._ray(origin, dir, maxDist, near, null, true);
  }

  /** Nearest vertex of the mesh (brute force over a lazily built vertex grid). */
  nearestVertex(p) {
    if (!this._vgrid) {
      const verts = [...new Set(this.tv)];
      const b = this.bmin, c = this.bmax;
      const size = Math.max(c[0] - b[0], c[1] - b[1], c[2] - b[2], 1e-9);
      const cell = size / Math.max(1, Math.cbrt(verts.length / 2));
      const map = new Map();
      const key = (x, y, z) => `${x},${y},${z}`;
      for (const v of verts) {
        const k = key(Math.floor(v.p.x / cell), Math.floor(v.p.y / cell), Math.floor(v.p.z / cell));
        if (!map.has(k)) map.set(k, []);
        map.get(k).push(v);
      }
      this._vgrid = { map, cell, key, verts };
    }
    const { map, cell, key, verts } = this._vgrid;
    const cx = Math.floor(p.x / cell), cy = Math.floor(p.y / cell), cz = Math.floor(p.z / cell);
    let best = Infinity, bestV = null;
    for (let r = 0; r < 1e6; r++) {
      for (let x = cx - r; x <= cx + r; x++) {
        for (let y = cy - r; y <= cy + r; y++) {
          for (let z = cz - r; z <= cz + r; z++) {
            if (Math.max(Math.abs(x - cx), Math.abs(y - cy), Math.abs(z - cz)) !== r) continue;
            for (const v of map.get(key(x, y, z)) || []) { const d = v.p.distanceToSquared(p); if (d < best) { best = d; bestV = v; } }
          }
        }
      }
      if (bestV && Math.sqrt(best) <= r * cell) break;
      if (r > 2 && !bestV && r * cell > 4 * cell * Math.cbrt(verts.length + 8)) break;
    }
    if (!bestV) for (const v of verts) { const d = v.p.distanceToSquared(p); if (d < best) { best = d; bestV = v; } }
    return bestV ? { vert: bestV, distance: Math.sqrt(best) } : null;
  }
}

function quadFlip(v1, v2, v3, v4) {
  const d12 = _a.subVectors(v2, v1), d13 = _b.subVectors(v3, v1), d14 = _c.subVectors(v4, v1);
  const ca = new Vector3().crossVectors(d12, d13), cb = new Vector3().crossVectors(d14, d13);
  return ca.dot(cb) > 0;
}

/** Build a MeshBVH (closest point / raycast queries) for a mesh. */
export const meshBVH = (mesh) => new MeshBVH(mesh);

// ---------------------------------------------------------------- Shrinkwrap

/** Blender's shrinkwrap_snap_with_side. */
function snapWithSide(point, hit, no, goal, forceSign, forceSnap) {
  const delta = new Vector3().subVectors(point, hit);
  const dist = delta.length();
  if (dist < FLT_EPSILON) {
    if (forceSnap || goal > 0) return hit.clone().addScaledVector(no, goal * forceSign);
    return hit.clone();
  }
  const dsign = Math.sign(delta.dot(no));
  if (forceSign === 0) forceSign = dsign;
  if (forceSnap || dsign * dist * forceSign < goal) {
    delta.multiplyScalar(dsign / dist);
    const eps = (Math.abs(goal) + Math.abs(hit.x) + Math.abs(hit.y) + Math.abs(hit.z)) * 1e-4;
    if (dist < eps) delta.lerpVectors(no, delta, dist / eps);
    return hit.clone().addScaledVector(delta, goal * forceSign);
  }
  return point.clone();
}

/** Blender's BKE_shrinkwrap_snap_point_to_surface for the supported wrap modes. */
function snapToSurface(wrap, point, hit, no, goal) {
  switch (wrap) {
    case 'inside': return snapWithSide(point, hit, no, goal, -1, false);
    case 'outside': return snapWithSide(point, hit, no, goal, 1, false);
    case 'outsideSurface': return goal !== 0 ? snapWithSide(point, hit, no, goal, 1, true) : hit.clone();
    case 'above': return goal !== 0 ? hit.clone().addScaledVector(no, goal) : hit.clone();
    case 'onSurface': default: return goal !== 0 ? snapWithSide(point, hit, no, goal, 0, true) : hit.clone();
  }
}

/**
 * Shrinkwrap modifier: pull the mesh onto a target surface.
 *   shrinkwrap(target, { mode: 'nearest' | 'vertex' | 'project' | 'normal', axis, both, offset, keepAbove })
 * nearest: closest surface point; vertex: closest target vertex; project: cast rays along `axis`
 * ('-y', 'x', [x,y,z]); normal: cast rays along the vertex normals. both: also try the
 * opposite direction (Blender: Negative + Positive). Verts whose rays miss stay put; limit > 0
 * ignores hits farther away. offset keeps that distance from the surface; keepAbove (Blender:
 * Outside Surface) keeps points on the outer side. wrap: 'onSurface' | 'outsideSurface' | 'above' |
 * 'inside' | 'outside' for the other Blender snap modes. cull: 'back' | 'front' faces to ignore.
 * target: PolyMesh or MeshBVH (reuse one BVH for many calls).
 */
P.shrinkwrap = function shrinkwrap(target, opts = {}) {
  const { mode = 'nearest', axis = null, both = false, offset = 0, keepAbove = false, limit = 0, cull = null, group = null } = opts;
  const wrap = opts.wrap || (keepAbove ? 'outsideSurface' : 'onSurface');
  const bvh = target instanceof MeshBVH ? target : new MeshBVH(target);
  const verts = this.verts();
  const w = groupWeights(verts, group);
  let normals = null, dir = null;
  if (mode === 'normal' || (mode === 'project' && !axis)) normals = angleNormals(this);
  else if (mode === 'project') dir = axisVector(axis);
  const neg = new Vector3();
  const out = verts.map((v, i) => {
    if (w && w[i] === 0) return null;
    const p = v.p;
    if (mode === 'vertex') {
      const r = bvh.nearestVertex(p);
      if (!r) return null;
      let k = 1;
      if (r.distance * r.distance > FLT_EPSILON) k = (r.distance - offset) / r.distance;
      return p.clone().lerp(r.vert.p, k);
    }
    if (mode === 'nearest') {
      const h = bvh.closestPoint(p);
      return h ? snapToSurface(wrap, p, h.point, h.normal, offset) : null;
    }
    const d = normals ? normals[i] : dir;
    if (d.lengthSq() === 0) return null;
    let hit = bvh.raycast(p, d, { cull });
    if (both) {
      const h2 = bvh.raycast(p, neg.copy(d).negate(), { cull: cull === 'back' ? 'front' : cull === 'front' ? 'back' : null, maxDist: hit ? hit.distance : Infinity });
      if (h2) hit = h2;
    }
    if (!hit || (limit > 0 && hit.distance > limit)) return null;
    return snapToSurface(wrap, p, hit.point, hit.normal, offset);
  });
  commit(verts, out, w);
  return this;
};

// ----------------------------------------------------------- Smoothing

/** Small sparse matrix (rows of Map<col, value>) + BiCGSTAB solve for Ax = b. */
function solveSparse(rows, b, x0) {
  const n = b.length;
  const cols = rows.map((r) => Int32Array.from(r.keys()));
  const vals = rows.map((r) => Float64Array.from(r.values()));
  const diag = rows.map((r, i) => r.get(i) || 1);
  const mul = (x, out) => {
    for (let i = 0; i < n; i++) {
      let s = 0;
      const c = cols[i], v = vals[i];
      for (let k = 0; k < c.length; k++) s += v[k] * x[c[k]];
      out[i] = s;
    }
    return out;
  };
  const x = Float64Array.from(x0);
  const r = new Float64Array(n), rh = new Float64Array(n), p = new Float64Array(n), v = new Float64Array(n);
  const s = new Float64Array(n), t = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n);
  mul(x, r);
  let bn = 0;
  for (let i = 0; i < n; i++) { r[i] = b[i] - r[i]; rh[i] = r[i]; bn += b[i] * b[i]; }
  bn = Math.sqrt(bn) || 1;
  let rho = 1, alpha = 1, omega = 1;
  for (let it = 0; it < 2000; it++) {
    let rn = 0;
    for (let i = 0; i < n; i++) rn += r[i] * r[i];
    if (Math.sqrt(rn) / bn < 1e-13) break;
    let rho1 = 0;
    for (let i = 0; i < n; i++) rho1 += rh[i] * r[i];
    if (rho1 === 0) break;
    const beta = (rho1 / rho) * (alpha / omega);
    rho = rho1;
    for (let i = 0; i < n; i++) p[i] = r[i] + beta * (p[i] - omega * v[i]);
    for (let i = 0; i < n; i++) y[i] = p[i] / diag[i];
    mul(y, v);
    let d = 0;
    for (let i = 0; i < n; i++) d += rh[i] * v[i];
    alpha = rho / d;
    for (let i = 0; i < n; i++) s[i] = r[i] - alpha * v[i];
    for (let i = 0; i < n; i++) z[i] = s[i] / diag[i];
    mul(z, t);
    let tt = 0, ts = 0;
    for (let i = 0; i < n; i++) { tt += t[i] * t[i]; ts += t[i] * s[i]; }
    omega = tt ? ts / tt : 0;
    for (let i = 0; i < n; i++) { x[i] += alpha * y[i] + omega * z[i]; r[i] = s[i] - omega * t[i]; }
    if (omega === 0) break;
  }
  return x;
}

const cot = (v1, v2, v3) => {
  _a.subVectors(v2, v1); _b.subVectors(v3, v1);
  const c = _c.crossVectors(_a, _b).length();
  return c > FLT_EPSILON ? _a.dot(_b) / c : 0;
};

/**
 * Laplacian Smooth modifier (Blender's implicit cotangent smoothing, numerically identical).
 *   laplacianSmooth({ iterations: 1, lambda: 0.01, lambdaBorder: 0.01, preserveVolume: true,
 *                     normalized: true, axes: 'xyz', weights: 'cotan' | 'uniform', group })
 * Unlike smooth() it barely shrinks the shape: large lambda values (1..20) smooth strongly,
 * negative ones exaggerate detail. lambdaBorder (alias: boundary) acts on open borders.
 */
P.laplacianSmooth = function laplacianSmooth(opts = {}) {
  const { iterations = 1, lambda = 0.01, preserveVolume = true, normalized = true, axes = 'xyz', weights = 'cotan', group = null } = opts;
  const lambdaBorder = opts.lambdaBorder ?? opts.boundary ?? 0.01;
  const verts = this.verts();
  const n = verts.length;
  const wp = groupWeights(verts, group);
  const pos = verts.map((v) => v.p.clone());
  const edges = [...this.edges().values()].map((e) => [e.a.i, e.b.i]);
  const centroid = new Vector3();
  for (const p of pos) centroid.add(p);
  if (n) centroid.multiplyScalar(1 / n);
  const useAx = [axes.includes('x'), axes.includes('y'), axes.includes('z')];
  const faces = this.faces.filter((f) => f.v.length >= 3).map((f) => f.v.map((v) => v.i));
  const volume = () => {
    let vol = 0;
    for (const f of faces) {
      for (let k = 2; k < f.length; k++) {
        _a.subVectors(pos[f[0]], centroid); _b.subVectors(pos[f[k - 1]], centroid); _c.subVectors(pos[f[k]], centroid);
        vol += _a.dot(_b.cross(_c)) / 6;
      }
    }
    return Math.abs(vol);
  };
  const lam = Math.abs(lambda), lamB = Math.abs(lambdaBorder);

  // Like Blender, the system (cotangent weights, ring / boundary classification) is built once
  // from the input positions and re-solved with the updated right-hand side every iteration.
  const vw = new Float64Array(n), ring = new Float64Array(n), vlen = new Float64Array(n);
  const neEd = new Int32Array(n), neFa = new Int32Array(n);
  const zero = new Uint8Array(n);
  const ew = new Float64Array(edges.length);
  edges.forEach(([a, b], k) => {
    neEd[a]++; neEd[b]++;
    let l = pos[a].distanceTo(pos[b]);
    if (l < 0.00001) { zero[a] = zero[b] = 1; } else l = 1 / l;
    ew[k] = l;
  });
  const corners = []; // [prev, curr, next, w1, w2, w3]
  for (const f of faces) {
    const m = f.length;
    for (let k = 0; k < m; k++) {
      const pv = f[(k + m - 1) % m], cu = f[k], nx = f[(k + 1) % m];
      neFa[cu]++;
      const area = _c.crossVectors(_a.subVectors(pos[cu], pos[pv]), _b.subVectors(pos[nx], pos[pv])).length() * 0.5;
      if (area < 0.00001) zero[cu] = 1;
      ring[pv] += area; ring[cu] += area; ring[nx] += area;
      let w1, w2, w3;
      if (weights === 'uniform') { w1 = w2 = w3 = 0.5; } else {
        w1 = cot(pos[cu], pos[nx], pos[pv]) / 2;
        w2 = cot(pos[nx], pos[pv], pos[cu]) / 2;
        w3 = cot(pos[pv], pos[cu], pos[nx]) / 2;
      }
      corners.push([pv, cu, nx, w1, w2, w3]);
      vw[cu] += w2 + w3; vw[nx] += w1 + w3; vw[pv] += w1 + w2;
    }
  }
  const isRing = (i) => neEd[i] === neFa[i];
  edges.forEach(([a, b], k) => {
    if (!isRing(a) && !isRing(b)) { vlen[a] += ew[k]; vlen[b] += ew[k]; }
  });
  const rows = Array.from({ length: n }, () => new Map());
  const add = (i, j, v) => rows[i].set(j, (rows[i].get(j) || 0) + v);
  for (let i = 0; i < n; i++) {
    const wpaint = wp ? wp[i] : 1;
    if (zero[i]) { add(i, i, 1); continue; }
    if (normalized) {
      vw[i] = vw[i] === 0 ? 0 : (-lam * wpaint) / vw[i];
      vlen[i] = vlen[i] === 0 ? 0 : (-lamB * wpaint * 2) / vlen[i];
      add(i, i, isRing(i) ? 1 + lam * wpaint : 1 + lamB * wpaint * 2);
    } else {
      const ww = vw[i] * ring[i];
      vw[i] = ww === 0 ? 0 : (-lam * wpaint) / (4 * ww);
      vlen[i] = vlen[i] === 0 ? 0 : (-lamB * wpaint * 2) / vlen[i];
      add(i, i, isRing(i) ? 1 + (lam * wpaint) / (4 * ring[i]) : 1 + lamB * wpaint * 2);
    }
  }
  for (const [pv, cu, nx, w1, w2, w3] of corners) {
    if (isRing(cu) && !zero[cu]) { add(cu, nx, w3 * vw[cu]); add(cu, pv, w2 * vw[cu]); }
    if (isRing(nx) && !zero[nx]) { add(nx, cu, w3 * vw[nx]); add(nx, pv, w1 * vw[nx]); }
    if (isRing(pv) && !zero[pv]) { add(pv, cu, w2 * vw[pv]); add(pv, nx, w1 * vw[pv]); }
  }
  edges.forEach(([a, b], k) => {
    if (!isRing(a) && !isRing(b) && !zero[a] && !zero[b]) { add(a, b, ew[k] * vlen[a]); add(b, a, ew[k] * vlen[b]); }
  });

  for (let it = 0; it < iterations; it++) {
    const vini = preserveVolume ? volume() : 0;
    for (let ax = 0; ax < 3; ax++) {
      const b = pos.map((p) => comp(p, ax));
      const x = solveSparse(rows, b, b);
      if (!useAx[ax]) continue;
      for (let i = 0; i < n; i++) {
        if (zero[i]) continue;
        const s = isRing(i) ? (lambda >= 0 ? 1 : -1) : (lambdaBorder >= 0 ? 1 : -1);
        setComp(pos[i], ax, b[i] + s * (x[i] - b[i]));
      }
    }
    if (preserveVolume) {
      const vend = volume();
      if (vend !== 0) {
        const beta = Math.pow(vini / vend, 1 / 3);
        for (const p of pos) for (let ax = 0; ax < 3; ax++) if (useAx[ax]) setComp(p, ax, (comp(p, ax) - comp(centroid, ax)) * beta + comp(centroid, ax));
      }
    }
  }
  verts.forEach((v, i) => v.p.copy(pos[i]));
  return this;
};

/**
 * Tangential relaxation (Blender: Relax / Smooth Vertices with volume kept): moves every vertex
 * towards the average of its neighbours inside its tangent plane, evening out quads without
 * shrinking. relax({ iterations: 1, factor: 0.5, boundary: false, sel: false, group })
 * Open-boundary verts stay fixed unless boundary: true (they then relax along the border).
 */
P.relax = function relax(opts = {}) {
  if (typeof opts === 'number') opts = { iterations: opts };
  const { iterations = 1, factor = 0.5, boundary = false, sel = false, group = null } = opts;
  const verts = this.verts();
  const w = groupWeights(verts, group);
  const only = sel ? new Set(this.selectedVerts()) : null;
  const edges = [...this.edges().values()];
  const nb = verts.map(() => []);
  const bnb = verts.map(() => []);
  for (const e of edges) {
    nb[e.a.i].push(e.b.i); nb[e.b.i].push(e.a.i);
    if (e.faces.length === 1) { bnb[e.a.i].push(e.b.i); bnb[e.b.i].push(e.a.i); }
  }
  for (let it = 0; it < iterations; it++) {
    const normals = angleNormals(this);
    const next = verts.map((v, i) => {
      if (only && !only.has(v)) return null;
      const k = factor * (w ? w[i] : 1);
      if (k === 0) return null;
      const open = bnb[i].length > 0;
      if (open && !boundary) return null;
      const list = open ? bnb[i] : nb[i];
      if (!list.length) return null;
      const avg = new Vector3();
      for (const j of list) avg.add(verts[j].p);
      avg.multiplyScalar(1 / list.length).sub(v.p);
      if (open) {
        // slide along the border: keep the component along the border tangent
        const t = new Vector3().subVectors(verts[bnb[i][0]].p, verts[bnb[i][bnb[i].length - 1]].p);
        if (t.lengthSq() > 0) { t.normalize(); avg.copy(t.multiplyScalar(avg.dot(t))); }
      } else avg.addScaledVector(normals[i], -avg.dot(normals[i]));
      return v.p.clone().addScaledVector(avg, k);
    });
    next.forEach((p, i) => { if (p) verts[i].p.copy(p); });
  }
  return this;
};

// ---------------------------------------------------------------------- Wave

/**
 * Wave modifier (Blender's, numerically identical with up: 'z').
 *   wave({ height: 0.5, width: 1.5, narrowness: 1.5, speed: 0.25, time: 0, axis: 'both' | 'x' | 'z',
 *          up: 'y', start: [0, 0], cyclic: true, falloff: 0, normals: false, offset (time offset),
 *          lifetime: 0, damping: 10, group })
 * Ripples travel across the plane perpendicular to `up` (x / z for the default y-up) and lift the
 * surface along `up` (or along the vertex normals when normals: true or 'xyz' subset).
 * axis: 'both' makes circular ripples around `start`; a single axis makes straight waves.
 */
P.wave = function wave(opts = {}) {
  const { width = 1.5, narrowness = 1.5, speed = 0.25, time = 0, axis = 'both', up = 'y', start = [0, 0], cyclic = true, falloff: fall = 0, normals = false, offset = 0, lifetime = 0, damping = 10, group = null } = opts;
  const height = opts.height ?? opts.amplitude ?? 0.5;
  const upI = AX[up];
  const plane = [0, 1, 2].filter((a) => a !== upI);
  const useX = axis === 'both' || AX[axis] === plane[0];
  const useY = axis === 'both' || AX[axis] === plane[1];
  const minfac = 1 / Math.exp(width * narrowness * width * narrowness);
  let lifefac = height;
  if (lifetime !== 0) {
    const x = time - offset;
    if (x > lifetime) {
      lifefac = x - lifetime;
      lifefac = lifefac > (damping || 10) ? 0 : height * (1 - Math.sqrt(lifefac / (damping || 10)));
    }
  }
  if (lifefac === 0) return this;
  const verts = this.verts();
  const w = groupWeights(verts, group);
  const nrm = normals ? angleNormals(this) : null;
  const nAxes = normals === true ? 'xyz' : normals || '';
  const fInv = fall !== 0 ? 1 / fall : 1;
  const out = verts.map((v, i) => {
    const x = comp(v.p, plane[0]) - start[0], y = comp(v.p, plane[1]) - start[1];
    let amp = 0;
    if (useX && useY) amp = Math.sqrt(x * x + y * y); else if (useX) amp = x; else if (useY) amp = y;
    amp -= (time - offset) * speed;
    if (cyclic) amp = ((amp - width) % (2 * width)) + width;
    let ff = 1;
    if (fall !== 0) {
      const dist = useX && useY ? Math.sqrt(x * x + y * y) : useX ? Math.abs(x) : Math.abs(y);
      ff = Math.min(1, Math.max(0, 1 - dist * fInv));
    }
    if (!(amp > -width && amp < width)) return null;
    amp *= narrowness;
    amp = 1 / Math.exp(amp * amp) - minfac;
    amp *= (w ? w[i] : 1) * ff;
    const p = v.p.clone();
    if (nrm) {
      for (const ch of nAxes) { const a = AX[ch]; setComp(p, a, comp(p, a) + lifefac * amp * comp(nrm[i], a)); }
    } else setComp(p, upI, comp(p, upI) + lifefac * amp);
    return p;
  });
  commit(verts, out, null);
  return this;
};

// --------------------------------------------------- edit-mode transforms

/**
 * Shear the selection: p[along] += factor * (p[axis] - pivot[axis]).
 *   shear(0.5, 'y', 'x')   leans the selection along +x as y grows (Blender: Shear, Shift+Ctrl+Alt+S)
 */
P.shear = function shear(factor, axis = 'y', along = 'x', { pivot = 'median' } = {}) {
  const { verts, c } = selection(this, pivot);
  const a = AX[axis], b = AX[along];
  for (const v of verts) setComp(v.p, b, comp(v.p, b) + factor * (comp(v.p, a) - comp(c, a)));
  return this;
};

/**
 * To Sphere (Shift+Alt+S): blend the selection towards a sphere of its mean radius around the
 * pivot (default: the centre of the selection's bounding box, as Blender does).
 */
P.toSphere = function toSphere(factor = 1, { pivot = 'bounds' } = {}) {
  const { verts, c } = selection(this, pivot);
  if (!verts.length) return this;
  let radius = 0;
  for (const v of verts) radius += v.p.distanceTo(c);
  radius /= verts.length;
  for (const v of verts) {
    _a.subVectors(v.p, c);
    const r = _a.length();
    if (r === 0) continue;
    _a.multiplyScalar((radius * factor + r * (1 - factor)) / r);
    v.p.copy(c).add(_a);
  }
  return this;
};

/**
 * Shrink / Fatten (Alt+S): move the selected verts along their vertex normals.
 * even: true scales the offset by the selected faces' shell factor so they keep an even thickness
 * (Blender: Offset Even).
 */
P.shrinkFatten = function shrinkFatten(distance, { even = false } = {}) {
  const verts = this.selectedVerts();
  const nrm = angleNormals(this);
  const shell = new Map();
  if (even) {
    const acc = new Map();
    const fn = new Vector3();
    for (const f of this.faces) {
      if (!f.sel || f.v.length < 3) continue;
      f.normal(fn);
      f.v.forEach((v, k) => {
        const ang = cornerAngle(f, k);
        const d = Math.abs(nrm[v.i].dot(fn));
        const s = d < 1e-8 ? 1 : 1 / d;
        const r = acc.get(v) || [0, 0];
        r[0] += s * ang; r[1] += ang;
        acc.set(v, r);
      });
    }
    for (const [v, [s, a]] of acc) shell.set(v, a !== 0 ? s / a : 1);
  }
  const moves = verts.map((v) => nrm[v.i].clone().multiplyScalar(distance * (even ? shell.get(v) ?? 1 : 1)));
  verts.forEach((v, i) => v.p.add(moves[i]));
  return this;
};

/** Push / Pull: move the selected verts towards (positive) or away from (negative) the pivot. */
P.pushPull = function pushPull(distance, { pivot = 'bounds' } = {}) {
  const { verts, c } = selection(this, pivot);
  for (const v of verts) {
    _a.subVectors(c, v.p);
    const l = _a.length();
    if (l > 0) v.p.addScaledVector(_a, distance / l);
  }
  return this;
};

/**
 * Flatten the selection onto a plane through the pivot (Blender: S + axis + 0 / Align to plane).
 *   flatten('y')         all selected verts get the pivot's y
 *   flatten([0, 1, 1])   plane with that normal;  flatten() uses the mean selected face normal
 */
P.flatten = function flatten(axis = null, { pivot = 'median' } = {}) {
  const { verts, c } = selection(this, pivot);
  let n;
  if (axis === null) {
    n = new Vector3();
    for (const f of this.faces) if (f.sel) n.add(f.areaNormal(_b));
    if (n.lengthSq() === 0) return this;
    n.normalize();
  } else n = axisVector(axis);
  for (const v of verts) v.p.addScaledVector(n, -_a.subVectors(v.p, c).dot(n));
  return this;
};
P.alignToPlane = P.flatten;

/** Snap selected vertex coordinates to a grid: snapToGrid(0.25) | snapToGrid([0.5, 0.1, 0.5]). */
P.snapToGrid = function snapToGrid(step = 1, { sel = true } = {}) {
  const s = vec3(step);
  for (const v of sel ? this.selectedVerts() : this.verts()) {
    if (s.x) v.p.x = Math.round(v.p.x / s.x) * s.x;
    if (s.y) v.p.y = Math.round(v.p.y / s.y) * s.y;
    if (s.z) v.p.z = Math.round(v.p.z / s.z) * s.z;
  }
  return this;
};

/**
 * Randomize Vertices: offset the selected verts by a seeded random vector of length up to `amount`.
 * uniform 0..1 makes lengths more equal, normal 0..1 biases the direction to the vertex normal.
 */
P.randomize = function randomize(amount = 0.1, { seed = 1, normal = 0, uniform = 0 } = {}) {
  const r = rng(seed);
  const verts = this.selectedVerts();
  const nrm = angleNormals(this);
  for (const v of verts) {
    const z = r() * 2 - 1, t = r() * Math.PI * 2, s = Math.sqrt(1 - z * z);
    const d = new Vector3(s * Math.cos(t), s * Math.sin(t), z);
    if (normal) d.lerp(nrm[v.i].clone().multiplyScalar(r() < 0.5 ? -1 : 1), normal).normalize();
    v.p.addScaledVector(d, amount * (uniform + (1 - uniform) * r()));
  }
  return this;
};

/**
 * Proportional editing (Blender: O). Runs a transform on the selection and blends it into the
 * unselected neighbourhood within `radius` using Blender's falloff curves.
 *   proportional({ radius: 2, falloff: 'smooth' }, (m) => m.moveSel([0, 1, 0]))
 *   proportional({ radius: 2 }, { translate: [0, 1, 0] } | { rotate: ['y', angle] } | { scale: 1.5 })
 *   proportional({ center: [0, 0, 0], radius: 5 }, { translate: [0, 3, 0] })   soft brush, no selection
 * falloff: 'smooth' | 'sphere' | 'root' | 'linear' | 'sharp' | 'constant' | 'inverseSquare' | 'random'.
 * connected: true measures distance along edges instead of straight lines.
 * Descriptor transforms are applied per vertex exactly like Blender (rotation angle * factor);
 * a callback is run on the selection and its motion is extended by a best-fit affine map
 * (exact for moves and scales, close for rotations). pivot defaults to the selection median.
 */
P.proportional = function proportional(opts, fn) {
  const { radius = 1, falloff: kind = 'smooth', connected = false, center = null, seed = 1 } = opts;
  const curve = falloff(kind, seed);
  const verts = this.verts();
  const before = verts.map((v) => v.p.clone());
  const selSet = center ? null : new Set(this.selectedVerts());
  // distance of every vertex to the selection (or the centre)
  const dist = new Float64Array(verts.length).fill(Infinity);
  if (center) {
    const c = vec3(center);
    verts.forEach((v, i) => { dist[i] = v.p.distanceTo(c); });
  } else if (connected) {
    const adj = verts.map(() => []);
    for (const e of this.edges().values()) {
      const l = e.a.p.distanceTo(e.b.p);
      adj[e.a.i].push([e.b.i, l]); adj[e.b.i].push([e.a.i, l]);
    }
    const heap = [];
    const push = (d, i) => { heap.push([d, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    verts.forEach((v, i) => { if (selSet.has(v)) { dist[i] = 0; push(0, i); } });
    while (heap.length) {
      const [d, i] = pop();
      if (d > dist[i] || d > radius) continue;
      for (const [j, l] of adj[i]) if (d + l < dist[j]) { dist[j] = d + l; push(d + l, j); }
    }
  } else {
    const sel = verts.filter((v) => selSet.has(v));
    verts.forEach((v, i) => {
      if (selSet.has(v)) { dist[i] = 0; return; }
      let best = Infinity;
      for (const s of sel) { const d = v.p.distanceToSquared(s.p); if (d < best) best = d; }
      dist[i] = Math.sqrt(best);
    });
  }
  const factor = verts.map((v, i) => {
    if (dist[i] === 0 && !center) return 1;
    if (dist[i] > radius) return 0;
    return curve(Math.max(0, (radius - dist[i]) / radius));
  });
  const pivot = opts.pivot ? vec3(opts.pivot).clone() : center ? vec3(center).clone() : (() => {
    const c = new Vector3();
    let k = 0;
    for (const v of verts) if (selSet.has(v)) { c.add(v.p); k++; }
    return k ? c.multiplyScalar(1 / k) : c;
  })();

  if (typeof fn !== 'function') {
    const tr = fn.translate ? vec3(fn.translate) : null;
    const rot = fn.rotate ? { axis: axisVector(fn.rotate[0]), angle: fn.rotate[1] } : null;
    const sc = fn.scale !== undefined ? vec3(fn.scale) : null;
    verts.forEach((v, i) => {
      const f = factor[i];
      if (f === 0) return;
      if (sc) { _a.subVectors(v.p, pivot); v.p.copy(pivot).add(_a.set(_a.x * (1 + (sc.x - 1) * f), _a.y * (1 + (sc.y - 1) * f), _a.z * (1 + (sc.z - 1) * f))); }
      if (rot) { _a.subVectors(v.p, pivot).applyAxisAngle(rot.axis, rot.angle * f); v.p.copy(pivot).add(_a); }
      if (tr) v.p.addScaledVector(tr, f);
    });
    return this;
  }

  // Callback: run it (on everything when using a centre), then extend the motion.
  const savedSel = center ? this.faces.map((f) => f.sel) : null;
  if (center) this.selectAll();
  fn(this);
  if (savedSel) this.faces.forEach((f, i) => { f.sel = savedSel[i]; });
  const moved = verts.map((v, i) => v.p.clone().sub(before[i]));
  if (center) {
    verts.forEach((v, i) => v.p.copy(before[i]).addScaledVector(moved[i], factor[i]));
    return this;
  }
  // Best-fit affine motion of the selection: d(x) = t + M (x - c), ridge-regularised.
  const idx = verts.map((v, i) => (selSet.has(v) ? i : -1)).filter((i) => i >= 0);
  const c = new Vector3(), t = new Vector3();
  for (const i of idx) { c.add(before[i]); t.add(moved[i]); }
  if (idx.length) { c.multiplyScalar(1 / idx.length); t.multiplyScalar(1 / idx.length); }
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], Dm = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const i of idx) {
    const x = [before[i].x - c.x, before[i].y - c.y, before[i].z - c.z];
    const d = [moved[i].x - t.x, moved[i].y - t.y, moved[i].z - t.z];
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) { C[r][k] += x[r] * x[k]; Dm[r][k] += d[r] * x[k]; }
  }
  const eps = (C[0][0] + C[1][1] + C[2][2]) * 1e-9 + 1e-12;
  for (let r = 0; r < 3; r++) C[r][r] += eps;
  const Ci = invert3(C);
  const M = [0, 1, 2].map((r) => [0, 1, 2].map((k) => Dm[r][0] * Ci[0][k] + Dm[r][1] * Ci[1][k] + Dm[r][2] * Ci[2][k]));
  verts.forEach((v, i) => {
    if (selSet.has(v)) return;
    const f = factor[i];
    v.p.copy(before[i]);
    if (f === 0) return;
    const x = [before[i].x - c.x, before[i].y - c.y, before[i].z - c.z];
    v.p.x += f * (t.x + M[0][0] * x[0] + M[0][1] * x[1] + M[0][2] * x[2]);
    v.p.y += f * (t.y + M[1][0] * x[0] + M[1][1] * x[1] + M[1][2] * x[2]);
    v.p.z += f * (t.z + M[2][0] * x[0] + M[2][1] * x[1] + M[2][2] * x[2]);
  });
  return this;
};

function invert3(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = -(d * i - f * g), Cc = d * h - e * g;
  const det = a * A + b * B + c * Cc || 1e-30;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [Cc / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}

// ------------------------------------------------------- normals & data

/**
 * Weighted Normal modifier: custom normals weighted by face area, corner angle or both, so large
 * flat faces stay flat-shaded on smooth-shaded hard-surface models.
 *   weightedNormals({ mode: 'area' | 'angle' | 'both', weight: 50, threshold: 0.01, keepSharp: true })
 * Custom normals are per vertex here (Vert.n), not per face corner like Blender: with keepSharp,
 * verts on sharp edges (marked sharp, flat-shaded faces or beyond the auto-smooth angle) keep no
 * custom normal so the renderer's split normals stay sharp there.
 */
P.weightedNormals = function weightedNormals({ mode = 'area', weight = 50, threshold = 0.01, keepSharp = true } = {}) {
  const verts = this.verts();
  const items = verts.map(() => []);
  const fn = new Vector3();
  for (const f of this.faces) {
    if (f.v.length < 3) continue;
    const area = f.area();
    f.v.forEach((v, k) => {
      const val = mode === 'angle' ? cornerAngle(f, k) : mode === 'both' ? area * cornerAngle(f, k) : area;
      items[v.i].push([val, f]);
    });
  }
  let sharp = null;
  if (keepSharp) {
    sharp = new Set();
    const cosLimit = this.autoSmoothAngle === null ? -2 : Math.cos(this.autoSmoothAngle);
    for (const e of this.edges().values()) {
      const fs = e.faces.map((x) => x.f);
      const isSharp = e.data?.sharp || (fs.length === 2 && (!fs[0].smooth || !fs[1].smooth || fs[0].normal(_a).dot(fs[1].normal(_b)) < cosLimit));
      if (isSharp) { sharp.add(e.a); sharp.add(e.b); }
    }
  }
  // Blender's weight mapping: 50 = all faces equal, 100 / 1 = only the largest / smallest.
  let wf = weight / 50;
  if (weight === 100) wf = 32767;
  else if (weight === 1) wf = 1 / 32767;
  else if ((wf - 1) * 25 > 1) wf = (wf - 1) * 25;
  verts.forEach((v, i) => {
    if (sharp && sharp.has(v)) { v.n = null; return; }
    const list = items[i].sort((a, b) => b[0] - a[0]);
    const n = new Vector3();
    let cur = 0, loops = 0;
    for (const [val, f] of list) {
      if (cur === 0) cur = val;
      if (Math.abs(cur - val) > threshold) { loops++; cur = val; }
      n.addScaledVector(f.normal(fn), val / Math.pow(wf, loops));
    }
    if (n.lengthSq() > 0) v.n = n.normalize();
  });
  return this;
};

function cornerColor(face, vert) {
  return face.col || vert.col || null;
}

/**
 * Data Transfer: copy vertex colours from another mesh.
 *   transferColors(source, { mode: 'nearest' | 'interpolated', mix: 1, sel: false })
 * nearest: colour of the closest source vertex (Blender: Nearest Vertex);
 * interpolated: barycentric blend on the closest source face (Blender: Nearest Face Interpolated).
 * Face colours of the source take precedence over its vertex colours; missing ones count as white.
 */
P.transferColors = function transferColors(source, { mode = 'interpolated', mix = 1, sel = false } = {}) {
  const bvh = source instanceof MeshBVH ? source : new MeshBVH(source);
  const white = new Color(1, 1, 1);
  const vertCol = new Map();
  if (mode === 'nearest') for (const f of bvh.mesh.faces) for (const v of f.v) if (!vertCol.has(v)) vertCol.set(v, cornerColor(f, v));
  for (const v of sel ? this.selectedVerts() : this.verts()) {
    let c;
    if (mode === 'nearest') {
      const r = bvh.nearestVertex(v.p);
      if (!r) continue;
      c = (vertCol.get(r.vert) || white).clone();
    } else {
      const h = bvh.closestPoint(v.p);
      if (!h) continue;
      c = new Color(0, 0, 0);
      h.verts.forEach((u, k) => {
        const s = cornerColor(h.face, u) || white;
        c.r += s.r * h.bary[k]; c.g += s.g * h.bary[k]; c.b += s.b * h.bary[k];
      });
    }
    v.col = v.col && mix < 1 ? v.col.clone().lerp(c, mix) : mix < 1 ? white.clone().lerp(c, mix) : c;
  }
  return this;
};

/**
 * Data Transfer: copy (smooth) normals from another mesh into custom normals - the classic
 * foliage trick of shading a bumpy mesh with the normals of a simple proxy shape.
 *   transferNormals(source, { mix: 1, sel: false })
 */
P.transferNormals = function transferNormals(source, { mix = 1, sel = false } = {}) {
  const src = source instanceof MeshBVH ? source.mesh : source;
  const bvh = source instanceof MeshBVH ? source : new MeshBVH(source);
  src.verts();
  const srcN = angleNormals(src);
  const ownN = (this.verts(), angleNormals(this));
  for (const v of sel ? this.selectedVerts() : this.verts()) {
    const h = bvh.closestPoint(v.p);
    if (!h) continue;
    const n = new Vector3();
    h.verts.forEach((u, k) => n.addScaledVector(u.n || srcN[u.i], h.bary[k]));
    if (n.lengthSq() === 0) continue;
    n.normalize();
    v.n = mix < 1 ? (v.n || ownN[v.i]).clone().lerp(n, mix).normalize() : n;
  }
  return this;
};

/**
 * Bake ray-traced ambient occlusion into the vertex colours (multiplied into existing ones).
 *   vertexColorFromAO({ samples: 32, distance: 1, strength: 1, seed: 1, ground: null, blockers: [], tint })
 * distance: occlusion search radius; ground: y of an infinite floor that also occludes;
 * blockers: extra meshes (or MeshBVHs) that cast occlusion; tint: colour of fully occluded areas
 * (default black). Deterministic (seeded cosine-weighted hemisphere samples).
 */
P.vertexColorFromAO = function vertexColorFromAO(opts = {}) {
  const { samples = 32, distance = 1, strength = 1, seed = 1, ground = null, blockers = [], bias = 1e-3, tint = null } = opts;
  const bvhs = [new MeshBVH(this), ...blockers.map((b) => (b instanceof MeshBVH ? b : new MeshBVH(b)))];
  const verts = this.verts();
  const nrm = angleNormals(this);
  const r = rng(seed);
  const tintC = tint ? new Color(tint) : new Color(0, 0, 0);
  const t1 = new Vector3(), t2 = new Vector3(), d = new Vector3(), o = new Vector3();
  const ao = verts.map((v, i) => {
    const n = nrm[i];
    if (n.lengthSq() === 0) return 1;
    t1.set(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0).cross(n).normalize();
    t2.crossVectors(n, t1);
    o.copy(v.p).addScaledVector(n, bias);
    let hits = 0;
    for (let s = 0; s < samples; s++) {
      // stratified cosine-weighted direction
      const u1 = (s + r()) / samples, u2 = r();
      const rr = Math.sqrt(u1), phi = 2 * Math.PI * u2;
      const x = rr * Math.cos(phi), y = rr * Math.sin(phi), z = Math.sqrt(Math.max(0, 1 - u1));
      d.set(0, 0, 0).addScaledVector(t1, x).addScaledVector(t2, y).addScaledVector(n, z);
      let hit = false;
      if (ground !== null && d.y < 0 && (o.y - ground) / -d.y < distance) hit = true;
      for (let b = 0; !hit && b < bvhs.length; b++) hit = bvhs[b].intersects(o, d, distance, 0);
      if (hit) hits++;
    }
    return 1 - hits / samples;
  });
  verts.forEach((v, i) => {
    const k = 1 - strength * (1 - ao[i]);
    const c = v.col ? v.col.clone() : new Color(1, 1, 1);
    v.col = c.lerp(tintC.clone().multiply(c), 1 - k);
  });
  return this;
};
