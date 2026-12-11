// Curve-based generators (Blender: Curve bevel/taper, Screw modifier, Spin).
import { CatmullRomCurve3, Quaternion, Vector3 } from 'three';
import { PolyMesh, Vert } from './PolyMesh.js';
import { TAU, vec3 } from './math.js';

/** Sample a smooth Catmull-Rom spline through points -> Vector3[]. */
export function spline(points, samples = 16, { closed = false, tension = 0.5 } = {}) {
  const pts = points.map((p) => vec3(p).clone());
  if (pts.length < 3) return resample(pts, samples);
  const c = new CatmullRomCurve3(pts, closed, 'catmullrom', tension);
  const out = [];
  const n = closed ? samples : samples - 1;
  for (let i = 0; i < samples; i++) out.push(c.getPoint(i / n));
  return out;
}

function resample(pts, samples) {
  if (pts.length < 2) return pts;
  const out = [];
  for (let i = 0; i < samples; i++) out.push(pts[0].clone().lerp(pts[1], i / (samples - 1)));
  return out;
}

/**
 * Rotation-minimising frames along a polyline.
 * tangents: 'chord' (default: direction from the previous to the next point; the first normal is
 * cross(up, tangent) with up = Y, or X for steep tangents) | 'bisector' (Blender's poly curves:
 * the sum of the two unit segment directions, and Blender's minimum-twist start normal - horizontal
 * unless the tangent is vertical).
 */
export function frames(points, closed = false, tangentMode = 'chord') {
  const n = points.length;
  const tangents = points.map((p, i) => {
    const a = points[closed ? (i + n - 1) % n : Math.max(i - 1, 0)];
    const b = points[closed ? (i + 1) % n : Math.min(i + 1, n - 1)];
    if (tangentMode === 'bisector' && a !== p && b !== p) {
      const d1 = new Vector3().subVectors(p, a).normalize(), d2 = new Vector3().subVectors(b, p).normalize();
      return d1.add(d2).normalize();
    }
    return new Vector3().subVectors(b, a).normalize();
  });
  const t0 = tangents[0];
  let normal;
  if (tangentMode === 'bisector') {
    // Blender's minimum-twist start: horizontal, perpendicular to the tangent (+X when vertical).
    normal = Math.abs(t0.x) + Math.abs(t0.z) < 1e-4 ? new Vector3(1, 0, 0) : new Vector3(-t0.z, 0, t0.x).normalize();
  } else {
    const ref = Math.abs(t0.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
    normal = new Vector3().crossVectors(ref, t0).normalize();
  }
  const q = new Quaternion();
  const out = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      q.setFromUnitVectors(tangents[i - 1], tangents[i]);
      normal = normal.clone().applyQuaternion(q).normalize();
    }
    const binormal = new Vector3().crossVectors(tangents[i], normal).normalize();
    out.push({ t: tangents[i], n: normal, b: binormal });
  }
  return out;
}

/**
 * Sweep a profile along a path (Blender: curve with Bevel + Taper).
 *   sweep(points, { radius: 0.2, sides: 8 })
 *   sweep(points, { radius: t => 0.3 * (1 - t), caps: true })      tapering branch
 *   sweep(points, { profile: [[x,y]...], scale: t => ..., twist: t => radians })
 * points: Vector3[] | [x,y,z][]. A radius of 0 at an end closes it to a point.
 * Options: closed (loop the path), caps, smooth, mat, uv (adds u around / v along).
 */
export function sweep(points, opts = {}) {
  const {
    radius = 0.1, sides = 8, profile = null, closed = false, caps = true,
    twist = null, smooth = true, mat = 0, uv = false, uvScale = [1, 1], tangents = 'chord',
  } = opts;
  const pts = points.map((p) => vec3(p));
  const n = pts.length;
  const fr = frames(pts, closed, tangents);
  const shape = profile || Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * TAU;
    return [Math.cos(a), Math.sin(a)];
  });
  const k = shape.length;
  const lengths = [0];
  for (let i = 1; i < n; i++) lengths.push(lengths[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const total = lengths[n - 1] || 1;
  const radiusAt = (t, i) => (typeof radius === 'function' ? radius(t, i) : Array.isArray(radius) ? radius[i] : radius);

  const m = new PolyMesh();
  const rings = [];
  const d = new Vector3();
  for (let i = 0; i < n; i++) {
    const t = lengths[i] / total;
    const r = radiusAt(t, i);
    const isEnd = !closed && (i === 0 || i === n - 1);
    if (isEnd && r < 1e-6) { rings.push([new Vert(pts[i].clone())]); continue; }
    const f = fr[i];
    const tw = twist ? (typeof twist === 'function' ? twist(t) : twist * t) : 0;
    const cs = Math.cos(tw), sn = Math.sin(tw);
    const ring = [];
    for (let j = 0; j < k; j++) {
      const x = shape[j][0] * cs - shape[j][1] * sn;
      const y = shape[j][0] * sn + shape[j][1] * cs;
      d.set(0, 0, 0).addScaledVector(f.n, x * r).addScaledVector(f.b, y * r);
      ring.push(new Vert(pts[i].clone().add(d)));
    }
    rings.push(ring);
  }
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const A = rings[i], B = rings[(i + 1) % n];
    const v0 = (lengths[i] / uvScale[1]), v1 = (i + 1 < n ? lengths[i + 1] : total) / uvScale[1];
    for (let j = 0; j < k; j++) {
      const j1 = (j + 1) % k;
      const u0 = (j / k) * uvScale[0], u1 = ((j + 1) / k) * uvScale[0];
      if (A.length === 1 && B.length === 1) continue;
      if (A.length === 1) m.addFace([A[0], B[j1], B[j]], { smooth, mat, uv: uv ? [[(u0 + u1) / 2, v0], [u1, v1], [u0, v1]] : null });
      else if (B.length === 1) m.addFace([A[j], A[j1], B[0]], { smooth, mat, uv: uv ? [[u0, v0], [u1, v0], [(u0 + u1) / 2, v1]] : null });
      else m.addFace([A[j], A[j1], B[j1], B[j]], { smooth, mat, uv: uv ? [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] : null });
    }
  }
  if (caps && !closed) {
    if (rings[0].length > 1) m.addFace([...rings[0]].reverse(), { mat });
    if (rings[n - 1].length > 1) m.addFace(rings[n - 1], { mat });
  }
  return m;
}

/**
 * Revolve a profile around the Y axis (Blender: Screw modifier / Spin).
 *   lathe([[r, y], ...], { segments: 16 })      profile runs bottom -> top
 *   lathe(profile, { angle: Math.PI })           partial revolution (open)
 *   lathe(profile, { screw: 2, turns: 3 })       helix: rise per turn, number of turns
 * Points with r = 0 become poles.
 */
export function lathe(profile, { segments = 16, angle = TAU, screw = 0, turns = 1, smooth = true, caps = false, mat = 0 } = {}) {
  const total = angle * turns;
  const full = Math.abs(angle - TAU) < 1e-6 && screw === 0 && turns === 1;
  const steps = Math.round(segments * turns * (angle / TAU)) || 1;
  const m = new PolyMesh();
  const cols = [];
  const count = full ? steps : steps + 1;
  const poles = profile.map(([r, y]) => (r < 1e-9 && !screw ? new Vert(new Vector3(0, y, 0)) : null));
  for (let i = 0; i < count; i++) {
    const a = (i / steps) * total;
    const rise = (a / TAU) * screw;
    cols.push(profile.map(([r, y], j) => poles[j] || new Vert(new Vector3(Math.cos(a) * r, y + rise, -Math.sin(a) * r))));
  }
  for (let i = 0; i < steps; i++) {
    const A = cols[i], B = cols[(i + 1) % count];
    for (let j = 0; j < profile.length - 1; j++) {
      // Profile going up + rotation counter-clockwise => outward-facing quads.
      const quad = [A[j], B[j], B[j + 1], A[j + 1]].filter((v, idx, arr) => arr.indexOf(v) === idx);
      if (quad.length >= 3) m.addFace(quad, { smooth, mat });
    }
  }
  if (caps && full) {
    const bottom = cols.map((c) => c[0]), top = cols.map((c) => c[profile.length - 1]);
    if (profile[0][0] > 1e-9) m.addFace(bottom.reverse(), { mat });
    if (profile[profile.length - 1][0] > 1e-9) m.addFace(top, { mat });
  }
  return m;
}

/**
 * Build a surface by connecting a series of rings (Blender: Bridge Edge Loops / loft).
 * rings: Vector3[][] each with the same number of points.
 * For closed rings the result always faces outward, whatever the ring winding or stacking order
 * (the orientation is chosen so the volume enclosed together with the end caps is positive).
 * caps: close both ends with n-gons (tagged 'cap'). closed: false lofts open polylines (a sheet,
 * oriented by the ring order: the front side is counter-clockwise for ring points going +X and
 * rings stacking +Y). uv: add u along the ring / v along the stack.
 */
export function loft(rings, { closed = true, caps = true, smooth = true, mat = 0, uv = false } = {}) {
  const m = new PolyMesh();
  const vr = rings.map((r) => r.map((p) => new Vert(vec3(p).clone())));
  const k = vr[0].length;
  const segs = closed ? k : k - 1;
  for (let i = 0; i < vr.length - 1; i++) {
    const A = vr[i], B = vr[i + 1];
    const v0 = i / (vr.length - 1), v1 = (i + 1) / (vr.length - 1);
    for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % k;
      const u0 = j / segs, u1 = (j + 1) / segs;
      m.addFace([A[j], A[j1], B[j1], B[j]], { smooth, mat, uv: uv ? [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] : null });
    }
  }
  if (closed) {
    const capFaces = [m.addFace([...vr[0]].reverse(), { mat }), m.addFace(vr[vr.length - 1], { mat })];
    // Outward: the volume enclosed with the caps must be positive.
    if (m.volume() < 0) m.flip(true);
    if (caps) for (const f of capFaces) f.tags = ['cap'];
    else m.faces = m.faces.filter((f) => !capFaces.includes(f));
  }
  return m;
}
