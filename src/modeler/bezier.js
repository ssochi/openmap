// Curve objects (Blender: Add > Curve): Bezier and NURBS splines, polyline helpers,
// curve meshes with bevel / taper / tilt, and extruded 2D shapes.
//
//   const path = bezier([[0, 0, 0], [1, 1, 0], [2, 0, 1]], { resolution: 12 });   auto handles
//   const horn = curveMesh(path, { radius: 0.2, taper: (t) => 1 - t, tilt: 0.5 });
//   const sign = extrudeShape([outer, hole], { depth: 0.1, bevel: 0.02 });
//
// All curve functions return Vector3[]; points may carry `radius` and `tilt` properties
// (Blender's per-point Radius / Tilt) which curveMesh() honours.
import { Quaternion, ShapeUtils, Vector2, Vector3 } from 'three';
import { PolyMesh, Vert } from './PolyMesh.js';
import { frames } from './curves.js';
import { TAU, vec3 } from './math.js';

const _a = new Vector3();
const _quat = new Quaternion();

// ------------------------------------------------------------------- Bezier

/** Normalise a control point: [x,y,z] | Vector3 | { p, left?, right?, type?, radius?, tilt? }. */
function bezPoint(q) {
  if (q && (Array.isArray(q) || q.isVector3)) return { p: vec3(q).clone(), left: null, right: null, type: 'auto', radius: q.radius, tilt: q.tilt };
  return {
    p: vec3(q.p ?? q.co).clone(),
    left: q.left ? vec3(q.left).clone() : null,
    right: q.right ? vec3(q.right).clone() : null,
    type: q.type || (q.left || q.right ? 'free' : 'auto'),
    radius: q.radius, tilt: q.tilt,
  };
}

/** Blender's automatic handles (BKE_nurb_handle_calc, HD_AUTO) and vector handles. */
function computeHandles(pts, closed) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const c = pts[i];
    const prev = i > 0 ? pts[i - 1] : closed ? pts[n - 1] : null;
    const next = i < n - 1 ? pts[i + 1] : closed ? pts[0] : null;
    const p2 = c.p;
    let p1 = prev ? prev.p : null, p3 = next ? next.p : null;
    if (!p1 && !p3) { c.left = c.left || p2.clone(); c.right = c.right || p2.clone(); continue; }
    if (!p1) p1 = p2.clone().multiplyScalar(2).sub(p3);
    if (!p3) p3 = p2.clone().multiplyScalar(2).sub(p1);
    const da = new Vector3().subVectors(p2, p1), db = new Vector3().subVectors(p3, p2);
    let la = da.length(), lb = db.length();
    if (la === 0) la = 1;
    if (lb === 0) lb = 1;
    if (c.type === 'vector') {
      if (!c.left) c.left = p2.clone().addScaledVector(da, -1 / 3);
      if (!c.right) c.right = p2.clone().addScaledVector(db, 1 / 3);
      continue;
    }
    if (c.type === 'auto' || c.type === 'aligned') {
      const t = da.clone().divideScalar(la).add(db.clone().divideScalar(lb));
      const len = t.length() * 2.5614;
      if (len !== 0) {
        if (c.type === 'auto' || !c.left) c.left = p2.clone().addScaledVector(t, -la / len);
        if (c.type === 'auto' || !c.right) c.right = p2.clone().addScaledVector(t, lb / len);
      }
    }
    if (!c.left) c.left = p2.clone();
    if (!c.right) c.right = p2.clone();
  }
}

/**
 * Bezier spline (Blender: Bezier curve) sampled into a polyline.
 *   bezier([[x,y,z], ...])                                  automatic handles (Blender 'AUTO')
 *   bezier([{ p, left, right }, { p, type: 'vector' }, ...]) explicit / corner handles
 * Options: resolution (samples per segment, Blender's Resolution Preview U, default 12),
 * closed (cyclic). Returns Vector3[] with `segments * resolution (+1 when open)` points,
 * matching Blender's evaluated points (a segment between two 'vector' points is straight and
 * contributes a single point, as in Blender); per-point radius / tilt are interpolated.
 */
export function bezier(points, { resolution = 12, closed = false } = {}) {
  const pts = points.map(bezPoint);
  computeHandles(pts, closed);
  const n = pts.length;
  if (n < 2) return pts.map((q) => q.p.clone());
  const segs = closed ? n : n - 1;
  const hasR = pts.some((q) => q.radius !== undefined), hasT = pts.some((q) => q.tilt !== undefined);
  const out = [];
  for (let s = 0; s < segs; s++) {
    const A = pts[s], B = pts[(s + 1) % n];
    const last = !closed && s === segs - 1;
    // A segment between two vector handles is straight: Blender emits only its start point.
    const res = A.type === 'vector' && B.type === 'vector' ? 1 : resolution;
    const count = last ? res + 1 : res;
    for (let i = 0; i < count; i++) {
      const t = i / res, u = 1 - t;
      const p = new Vector3()
        .addScaledVector(A.p, u * u * u)
        .addScaledVector(A.right, 3 * u * u * t)
        .addScaledVector(B.left, 3 * u * t * t)
        .addScaledVector(B.p, t * t * t);
      // Blender eases radius / tilt between control points.
      const e = t * t * (3 - 2 * t);
      if (hasR) p.radius = (A.radius ?? 1) * (1 - e) + (B.radius ?? 1) * e;
      if (hasT) p.tilt = (A.tilt ?? 0) * (1 - t) + (B.tilt ?? 0) * t;
      out.push(p);
    }
  }
  return out;
}

// -------------------------------------------------------------------- NURBS

/** Knot vector like Blender's (uniform, or clamped with endpoint). */
function knotVector(count, order, endpoint) {
  const k = [];
  const total = count + order;
  if (!endpoint) { for (let i = 0; i < total; i++) k.push(i); return k; }
  let c = 0;
  for (let i = 0; i < total; i++) {
    if (i >= order && i <= count) c++;
    k.push(c);
  }
  return k;
}

/** Non-zero basis functions N_{i,order}(u) for all i (Cox-de Boor). */
function basis(knots, count, order, u, last) {
  const N = new Float64Array(count + order);
  for (let i = 0; i < count + order - 1; i++) {
    if ((u >= knots[i] && u < knots[i + 1]) || (last && u === knots[i + 1] && knots[i] < knots[i + 1] && i + 1 === count)) N[i] = 1;
  }
  for (let d = 2; d <= order; d++) {
    for (let i = 0; i < count + order - d; i++) {
      let v = 0;
      const d1 = knots[i + d - 1] - knots[i], d2 = knots[i + d] - knots[i + 1];
      if (d1 > 0) v += ((u - knots[i]) / d1) * N[i];
      if (d2 > 0) v += ((knots[i + d] - u) / d2) * N[i + 1];
      N[i] = v;
    }
  }
  return N;
}

/**
 * NURBS spline (Blender: Nurbs curve) sampled into a polyline.
 *   nurbs(points, { order: 4, resolution: 12, closed: false, endpoint: false, weights })
 * endpoint clamps the curve to its first and last control points (Blender's Endpoint U);
 * weights (one per point, default 1) pull the curve towards heavier points.
 * Returns `resolution * spans (+1 when open)` points like Blender (spans = points - order + 1,
 * or points when closed).
 */
export function nurbs(points, { order = 4, resolution = 12, closed = false, endpoint = false, weights = null } = {}) {
  const base = points.map((q) => (q && !Array.isArray(q) && !q.isVector3 && q.p ? vec3(q.p).clone() : vec3(q).clone()));
  const w0 = weights || points.map((q) => (q && q.w !== undefined ? q.w : 1));
  const n = base.length;
  if (n < 2) return base;
  const k = Math.max(2, Math.min(order, closed ? n : n));
  const ctrl = closed ? [...base, ...base.slice(0, k - 1)] : base;
  const w = closed ? [...w0, ...w0.slice(0, k - 1)] : w0;
  const count = ctrl.length;
  const knots = knotVector(count, k, endpoint && !closed);
  const u0 = knots[k - 1], u1 = knots[closed ? n + k - 1 : count];
  // Blender: `resolution` samples per knot span (plus the end point on open curves).
  const samples = closed ? resolution * n : resolution * (count - k + 1) + 1;
  const stepDiv = closed ? samples : samples - 1;
  const out = [];
  for (let s = 0; s < samples; s++) {
    const u = s === samples - 1 && !closed ? u1 : u0 + ((u1 - u0) * s) / stepDiv;
    const N = basis(knots, count, k, u, !closed && s === samples - 1);
    const p = new Vector3();
    let sum = 0;
    for (let i = 0; i < count; i++) {
      if (!N[i]) continue;
      const f = N[i] * w[i];
      p.addScaledVector(ctrl[i], f);
      sum += f;
    }
    out.push(sum > 0 ? p.divideScalar(sum) : ctrl[Math.min(count - 1, Math.round(u))].clone());
  }
  return out;
}

// ------------------------------------------------------------ polyline tools

const toV3 = (points) => points.map((p) => vec3(p));

/** Total length of a polyline (closed adds the closing segment). */
export function curveLength(points, closed = false) {
  const pts = toV3(points);
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += pts[i].distanceTo(pts[i - 1]);
  if (closed && pts.length > 2) L += pts[0].distanceTo(pts[pts.length - 1]);
  return L;
}

/** Cumulative arc lengths of a polyline. */
function cumulative(pts, closed) {
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + pts[i].distanceTo(pts[i - 1]));
  if (closed) s.push(s[s.length - 1] + pts[0].distanceTo(pts[pts.length - 1]));
  return s;
}

/**
 * Sample a polyline at arc length `d` (metres). Beyond the ends the curve is extended along
 * its end tangents. Returns { p, t: unit tangent, i: segment index, f: fraction in segment }.
 */
export function sampleCurve(points, d, { closed = false, lengths = null } = {}) {
  const pts = toV3(points);
  const s = lengths || cumulative(pts, closed);
  const n = pts.length;
  const L = s[s.length - 1];
  const at = (i) => pts[i % n];
  if (closed && L > 0) d = ((d % L) + L) % L;
  let lo = 0, hi = s.length - 1;
  if (d <= 0) hi = 1;
  else if (d >= L) lo = s.length - 2;
  else while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s[mid] <= d) lo = mid; else hi = mid; }
  if (hi > lo + 1) hi = lo + 1;
  const a = at(lo), b = at(lo + 1);
  const segLen = s[lo + 1] - s[lo] || 1e-12;
  const f = (d - s[lo]) / segLen;
  const t = new Vector3().subVectors(b, a);
  if (t.lengthSq() < 1e-20) t.set(0, 0, 1); else t.normalize();
  return { p: a.clone().lerp(b, f), t, i: lo, f };
}

/** Point at fraction t (0..1) of the arc length. */
export function pointAt(points, t, { closed = false } = {}) {
  return sampleCurve(points, t * curveLength(points, closed), { closed }).p;
}

/** Unit tangent at fraction t (0..1) of the arc length (smoothed between segments). */
export function tangentAt(points, t, { closed = false } = {}) {
  const L = curveLength(points, closed);
  const e = Math.min(L * 1e-3, 1e-3);
  const a = sampleCurve(points, t * L - e, { closed }).p, b = sampleCurve(points, t * L + e, { closed }).p;
  return b.sub(a).normalize();
}

/**
 * Resample a polyline evenly by arc length.
 *   resample(points, 20)                    20 points (end points kept)
 *   resample(points, { spacing: 0.5 })      about one point every 0.5 m
 *   resample(points, { count, closed })     closed loops get `count` points without duplicate
 */
export function resample(points, opts = 16) {
  const o = typeof opts === 'number' ? { count: opts } : opts;
  const closed = !!o.closed;
  const pts = toV3(points);
  if (pts.length < 2) return pts.map((p) => p.clone());
  const s = cumulative(pts, closed);
  const L = s[s.length - 1];
  const count = o.count ?? Math.max(2, Math.round(L / Math.max(o.spacing ?? L / 15, 1e-9)) + (closed ? 0 : 1));
  const out = [];
  const div = closed ? count : count - 1;
  for (let i = 0; i < count; i++) out.push(sampleCurve(pts, (L * i) / div, { closed, lengths: s }).p);
  return out;
}

/**
 * Offset a 2D polyline / polygon sideways (miter joins). Positive distance moves points to the
 * right of the travel direction, i.e. outward for counter-clockwise polygons.
 *   offsetCurve2D([[x, y], ...], 0.1, { closed: true, miterLimit: 4 }) -> [[x, y], ...]
 */
export function offsetCurve2D(points, distance, { closed = true, miterLimit = 4 } = {}) {
  const pts = points.map((p) => (p.isVector2 ? [p.x, p.y] : [p[0], p[1]]));
  const n = pts.length;
  const normalOf = (i, j) => {
    const dx = pts[j][0] - pts[i][0], dy = pts[j][1] - pts[i][1];
    const l = Math.hypot(dx, dy) || 1;
    return [dy / l, -dx / l];
  };
  return pts.map((p, i) => {
    const hasPrev = closed || i > 0, hasNext = closed || i < n - 1;
    const n0 = hasPrev ? normalOf((i + n - 1) % n, i) : null;
    const n1 = hasNext ? normalOf(i, (i + 1) % n) : null;
    let m;
    if (n0 && n1) {
      m = [n0[0] + n1[0], n0[1] + n1[1]];
      const l = Math.hypot(m[0], m[1]);
      if (l < 1e-9) m = n1;
      else {
        m = [m[0] / l, m[1] / l];
        const c = m[0] * n1[0] + m[1] * n1[1];
        const s = Math.min(1 / Math.max(c, 1e-9), miterLimit);
        m = [m[0] * s, m[1] * s];
      }
    } else m = n0 || n1;
    return [p[0] + m[0] * distance, p[1] + m[1] * distance];
  });
}

const signedArea2D = (pts) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
};

// ---------------------------------------------------------------- curveMesh

/** Taper value at t from fn | number | [[t, s], ...] | [s0, s1, ...]. */
function taperAt(taper, t) {
  if (taper === null || taper === undefined) return 1;
  if (typeof taper === 'function') return taper(t);
  if (typeof taper === 'number') return 1 + (taper - 1) * t;
  if (!taper.length) return 1;
  const pairs = Array.isArray(taper[0]) ? taper : taper.map((s, i) => [taper.length > 1 ? i / (taper.length - 1) : 0, s]);
  if (t <= pairs[0][0]) return pairs[0][1];
  for (let i = 1; i < pairs.length; i++) {
    if (t <= pairs[i][0]) {
      const [t0, s0] = pairs[i - 1], [t1, s1] = pairs[i];
      return s0 + ((s1 - s0) * (t - t0)) / (t1 - t0 || 1);
    }
  }
  return pairs[pairs.length - 1][1];
}

/**
 * Curve object -> mesh (Blender: curve with Bevel Object / Depth, Taper Object, per-point
 * Radius and Tilt, Fill Mode).
 *   curveMesh(path, { radius: 0.1, sides: 8 })                                  round tube
 *   curveMesh(path, { profile: [[x, y], ...], taper: [[0, 1], [1, 0]] })       custom bevel shape
 *   curveMesh(path, { radius: 0.3, taper: t => 1 - t, tilt: t => t * 3 })     horn / tentacle
 * path: Vector3[] | [x,y,z][] (e.g. from bezier() / nurbs() / spline()); points may carry
 *   `radius` (multiplies the profile) and `tilt` (radians).
 * Options:
 *   profile   'circle' | [[x, y], ...] bevel shape (x along the curve normal, y along the binormal)
 *   radius    profile scale (Blender: Bevel Depth), sides: circle resolution
 *   taper     fn(t) | end scale number | [[t, s], ...] | [s0, s1, ...]   (Taper Object)
 *   tilt      fn(t) -> radians | number (total twist from start to end)
 *   fill      'full' (closed profile + caps) | 'half' (open profile: half pipe, gutter, leaf)
 *             | 'none' (closed profile, no caps)
 *   caps, closed (path loop), smooth, mat, uv (u around / v along in metres * uvScale)
 * A radius of 0 at an open end closes it to a point.
 */
export function curveMesh(path, opts = {}) {
  const {
    profile = 'circle', radius = 0.1, sides = 8, taper = null, tilt = null, fill = 'full',
    closed = false, smooth = true, mat = 0, uv = true, uvScale = 1,
  } = opts;
  const caps = opts.caps ?? fill === 'full';
  const pts = path.map((p) => vec3(p));
  const n = pts.length;
  if (n < 2) return new PolyMesh();
  const openProfile = fill === 'half';
  let shape;
  if (profile === 'circle' || !profile) {
    if (openProfile) {
      const k = Math.max(2, Math.round(sides / 2));
      shape = Array.from({ length: k + 1 }, (_, i) => [Math.cos((i / k) * Math.PI), Math.sin((i / k) * Math.PI)]);
    } else shape = Array.from({ length: sides }, (_, i) => [Math.cos((i / sides) * TAU), Math.sin((i / sides) * TAU)]);
  } else {
    shape = profile.map((p) => (p.isVector2 ? [p.x, p.y] : [p[0], p[1]]));
    if (!openProfile && signedArea2D(shape) < 0) shape.reverse();
  }
  const k = shape.length;
  const fr = frames(pts, closed);
  const s = cumulative(pts, closed);
  const total = s[closed ? n : n - 1] || 1;
  // Closed paths: spread the frame mismatch at the seam over the loop.
  let seamTwist = 0;
  if (closed) {
    const a = fr[n - 1], b = fr[0];
    const nb = a.n.clone().applyQuaternion(_quat.setFromUnitVectors(a.t, b.t));
    seamTwist = Math.atan2(_a.crossVectors(nb, b.n).dot(b.t), nb.dot(b.n));
  }
  // profile u coordinates
  const pu = [0];
  for (let j = 1; j <= (openProfile ? k - 1 : k); j++) pu.push(pu[j - 1] + Math.hypot(shape[j % k][0] - shape[j - 1][0], shape[j % k][1] - shape[j - 1][1]));
  const pTotal = pu[pu.length - 1] || 1;

  const m = new PolyMesh();
  const rings = [];
  for (let i = 0; i < n; i++) {
    const t = s[i] / total;
    const r = radius * taperAt(taper, t) * (pts[i].radius ?? 1);
    const isEnd = !closed && (i === 0 || i === n - 1);
    if (isEnd && Math.abs(r) < 1e-7) { rings.push([new Vert(pts[i].clone())]); continue; }
    let tw = (pts[i].tilt ?? 0) + (typeof tilt === 'function' ? tilt(t) : typeof tilt === 'number' ? tilt * t : 0);
    if (closed) tw += seamTwist * (s[i] / total);
    const f = fr[i];
    const cs = Math.cos(tw), sn = Math.sin(tw);
    const nx = f.n.clone().multiplyScalar(cs).addScaledVector(f.b, sn);
    const bx = f.b.clone().multiplyScalar(cs).addScaledVector(f.n, -sn);
    rings.push(shape.map(([x, y]) => new Vert(pts[i].clone().addScaledVector(nx, x * r).addScaledVector(bx, y * r))));
  }
  const segs = closed ? n : n - 1;
  const cols = openProfile ? k - 1 : k;
  for (let i = 0; i < segs; i++) {
    const A = rings[i], B = rings[(i + 1) % n];
    const v0 = s[i] * uvScale, v1 = s[i + 1] * uvScale;
    for (let j = 0; j < cols; j++) {
      const j1 = (j + 1) % k;
      const u0 = pu[j] / pTotal, u1 = pu[j + 1] / pTotal;
      if (A.length === 1 && B.length === 1) continue;
      let verts, uvs;
      if (A.length === 1) { verts = [A[0], B[j1], B[j]]; uvs = [[(u0 + u1) / 2, v0], [u1, v1], [u0, v1]]; }
      else if (B.length === 1) { verts = [A[j], A[j1], B[0]]; uvs = [[u0, v0], [u1, v0], [(u0 + u1) / 2, v1]]; }
      else { verts = [A[j], A[j1], B[j1], B[j]]; uvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; }
      m.addFace(verts, { smooth, mat, uv: uv ? uvs : null });
    }
  }
  if (caps && !closed && !openProfile) {
    const capUv = (ring) => ring.map((_, j) => [0.5 + 0.5 * shape[j][0], 0.5 + 0.5 * shape[j][1]]);
    if (rings[0].length > 1) m.addFace([...rings[0]].reverse(), { mat, uv: uv ? capUv(rings[0]).reverse() : null });
    if (rings[n - 1].length > 1) m.addFace(rings[n - 1], { mat, uv: uv ? capUv(rings[n - 1]) : null });
  }
  return m;
}


// -------------------------------------------------------------- extrudeShape

/**
 * Filled 2D shape extruded into a solid (Blender: 2D curve with Fill + Extrude + Bevel).
 *   extrudeShape([[x, y], ...], { depth: 0.1 })
 *   extrudeShape([outer, hole1, hole2], { depth: 0.2, bevel: 0.03, bevelSegments: 2 })
 * The shape lies in the XY plane facing +Z, centred on z = 0 (z from -depth/2 to depth/2).
 * Contours may be given in either winding. bevel rounds the front and back rims inward
 * (the outline keeps its size). Caps are triangulated (earcut), sides are quads.
 * Options: depth, bevel (size), bevelSegments (2), smooth (side shading angle-free: false),
 * mat, uv (caps: planar x/y * uvScale; sides: u along the outline, v along z).
 */
export function extrudeShape(shape, opts = {}) {
  const { depth = 0.1, bevelSegments = 2, smooth = false, mat = 0, uv = true, uvScale = 1 } = opts;
  const isMulti = Array.isArray(shape[0]) && (Array.isArray(shape[0][0]) || shape[0][0]?.isVector2);
  const contours = (isMulti ? shape : [shape]).map((c) => {
    const pts = c.map((p) => (p.isVector2 ? [p.x, p.y] : [p[0], p[1]]));
    // drop a duplicated closing point
    while (pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-9) pts.pop();
    return pts;
  });
  contours.forEach((c, i) => {
    const ccw = signedArea2D(c) > 0;
    if ((i === 0) !== ccw) c.reverse(); // outer CCW, holes CW
  });
  const h = depth / 2;
  const b = Math.min(Math.max(opts.bevel ?? 0, 0), h * 0.999);
  // layers of (inward offset, z), from back cap round the rim to the front cap
  const layers = [];
  if (b > 0) {
    const segs = Math.max(1, bevelSegments);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * (Math.PI / 2);
      layers.push([b - b * Math.sin(a), -(h - b) - b * Math.cos(a)]);
    }
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * (Math.PI / 2);
      layers.push([b - b * Math.cos(a), (h - b) + b * Math.sin(a)]);
    }
  } else layers.push([0, -h], [0, h]);
  // dedupe layers that coincide (b == h)
  const L = layers.filter((l, i) => i === 0 || Math.abs(l[0] - layers[i - 1][0]) > 1e-12 || Math.abs(l[1] - layers[i - 1][1]) > 1e-12);

  const m = new PolyMesh();
  const ringsPer = contours.map((c) => L.map(([inset, z]) => {
    const off = inset > 0 ? offsetCurve2D(c, -inset, { closed: true }) : c;
    return off.map(([x, y]) => new Vert(new Vector3(x, y, z)));
  }));
  // sides
  contours.forEach((c, ci) => {
    const rings = ringsPer[ci];
    const k = c.length;
    const per = [0];
    for (let j = 1; j <= k; j++) per.push(per[j - 1] + Math.hypot(c[j % k][0] - c[j - 1][0], c[j % k][1] - c[j - 1][1]));
    for (let li = 0; li < rings.length - 1; li++) {
      const A = rings[li], B = rings[li + 1];
      const va = (A[0].p.z + h) * uvScale, vb = (B[0].p.z + h) * uvScale;
      for (let j = 0; j < k; j++) {
        const j1 = (j + 1) % k;
        m.addFace([A[j], A[j1], B[j1], B[j]], {
          smooth, mat,
          uv: uv ? [[per[j] * uvScale, va], [per[j + 1] * uvScale, va], [per[j + 1] * uvScale, vb], [per[j] * uvScale, vb]] : null,
        });
      }
    }
  });
  // caps
  const back = ringsPer.map((r) => r[0]), front = ringsPer.map((r) => r[r.length - 1]);
  const toV2 = (ring) => ring.map((v) => new Vector2(v.p.x, v.p.y));
  const tris = ShapeUtils.triangulateShape(toV2(front[0]), front.slice(1).map(toV2));
  const flat = (rings) => rings.flat();
  const fv = flat(front), bv = flat(back);
  const planar = (v) => [v.p.x * uvScale, v.p.y * uvScale];
  for (const t of tris) {
    const [a, c, d] = t;
    const pa = fv[a].p, pc = fv[c].p, pd = fv[d].p;
    const area = (pc.x - pa.x) * (pd.y - pa.y) - (pd.x - pa.x) * (pc.y - pa.y);
    const idx = area >= 0 ? [a, c, d] : [a, d, c];
    m.addFace(idx.map((i) => fv[i]), { mat, uv: uv ? idx.map((i) => planar(fv[i])) : null });
    const rev = [idx[0], idx[2], idx[1]];
    m.addFace(rev.map((i) => bv[i]), { mat, uv: uv ? rev.map((i) => planar(bv[i])) : null });
  }
  return m;
}
