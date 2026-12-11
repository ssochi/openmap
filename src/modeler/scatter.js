// Point distribution and instancing (Blender geometry nodes: Distribute Points
// on Faces, Instance on Points, Realize Instances).
import { Matrix4, Quaternion, Vector3 } from 'three';
import { PolyMesh, triangulateFace } from './PolyMesh.js';
import { TAU, rng } from './math.js';

const _up = new Vector3(0, 1, 0);

/**
 * Distribute random points on the faces of a mesh.
 *   scatterOnFaces(mesh, { count: 200, seed: 1 })
 *   scatterOnFaces(mesh, { density: 4 })                   points per square unit
 *   scatterOnFaces(mesh, { count, filter: (p, n) => n.y > 0.2, selected: true, minDistance: 0.3 })
 * Returns [{ p: Vector3, n: Vector3, face }].
 */
export function scatterOnFaces(mesh, { count = null, density = 1, seed = 1, filter = null, selected = false, minDistance = 0 } = {}) {
  const r = rng(seed);
  const tris = [];
  let total = 0;
  const e1 = new Vector3(), e2 = new Vector3();
  for (const f of mesh.faces) {
    if (selected && !f.sel) continue;
    const n = f.normal(new Vector3());
    for (const t of triangulateFace(f, n)) {
      const a = f.v[t[0]].p, b = f.v[t[1]].p, c = f.v[t[2]].p;
      const area = e1.subVectors(b, a).cross(e2.subVectors(c, a)).length() * 0.5;
      if (area <= 0) continue;
      total += area;
      tris.push({ a, b, c, n, f, acc: total });
    }
  }
  if (tris.length === 0) return [];
  const want = count ?? Math.round(total * density);
  const out = [];
  const md2 = minDistance * minDistance;
  let attempts = 0;
  while (out.length < want && attempts < want * 20) {
    attempts++;
    const x = r() * total;
    let lo = 0, hi = tris.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (tris[mid].acc < x) lo = mid + 1; else hi = mid; }
    const t = tris[lo];
    let u = r(), v = r();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const p = new Vector3().copy(t.a).addScaledVector(e1.subVectors(t.b, t.a), u).addScaledVector(e2.subVectors(t.c, t.a), v);
    if (filter && !filter(p, t.n, t.f)) continue;
    if (md2 > 0 && out.some((o) => o.p.distanceToSquared(p) < md2)) continue;
    out.push({ p, n: t.n, face: t.f });
  }
  return out;
}

/**
 * Instance a mesh on points and merge the copies into one PolyMesh.
 *   instanceOnPoints(points, leaf, { scale: [0.8, 1.2], align: 'normal', spin: true, seed })
 * source: PolyMesh | (point, index, rng) => PolyMesh | null
 * align:  'normal' (source +Y follows the point normal) | 'up' (keep upright)
 * spin:   random rotation about the aligned axis;  tilt: random lean in radians
 * points may be plain positions (Vector3 / [x,y,z]) or { p, n } records.
 */
export function instanceOnPoints(points, source, { scale = 1, align = 'normal', spin = true, tilt = 0, seed = 1 } = {}) {
  const r = rng(seed);
  const out = new PolyMesh();
  const q = new Quaternion(), q2 = new Quaternion();
  const m = new Matrix4();
  const s = new Vector3();
  const axis = new Vector3();
  points.forEach((pt, i) => {
    const p = pt.p || (pt.isVector3 ? pt : new Vector3(pt[0], pt[1], pt[2]));
    const n = pt.n || _up;
    const src = typeof source === 'function' ? source(pt, i, r) : source;
    if (!src) return;
    if (align === 'normal') q.setFromUnitVectors(_up, n); else q.identity();
    if (tilt) {
      const a = r() * TAU;
      q.multiply(q2.setFromAxisAngle(axis.set(Math.cos(a), 0, Math.sin(a)), r() * tilt));
    }
    if (spin) q.multiply(q2.setFromAxisAngle(_up, r() * TAU));
    const k = r.of(scale);
    out.join(src, m.compose(p, q, s.set(k, k, k)));
  });
  return out;
}
