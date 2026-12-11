// Boolean modifier via BSP-tree CSG (after Evan Wallace's csg.js), followed by a clean-up that
// makes the result look like Blender's Exact boolean: welded, without T-junctions (closed and
// manifold for closed inputs), with the fragments of each original face merged back into n-gons.
// Works on closed meshes; the result keeps materials, colours, smoothing, UVs and tags.
import { ShapeUtils, Vector2, Vector3 } from 'three';
import { PolyMesh, edgeKey, mixVerts, triangulateFace } from './PolyMesh.js';

const EPS = 1e-5;
const COPLANAR = 0, FRONT = 1, BACK = 2, SPANNING = 3;

class Plane {
  constructor(n, w) { this.n = n; this.w = w; }
  static fromPoly(v) {
    const n = new Vector3();
    for (let i = 0; i < v.length; i++) {
      const a = v[i].p, b = v[(i + 1) % v.length].p;
      n.x += (a.y - b.y) * (a.z + b.z);
      n.y += (a.z - b.z) * (a.x + b.x);
      n.z += (a.x - b.x) * (a.y + b.y);
    }
    n.normalize();
    return new Plane(n, n.dot(v[0].p));
  }
  clone() { return new Plane(this.n.clone(), this.w); }
  flip() { this.n.negate(); this.w = -this.w; }

  split(poly, coFront, coBack, front, back) {
    let type = 0;
    const types = poly.v.map((v) => {
      const t = this.n.dot(v.p) - this.w;
      const k = t < -EPS ? BACK : t > EPS ? FRONT : COPLANAR;
      type |= k;
      return k;
    });
    if (type === COPLANAR) (this.n.dot(poly.plane.n) > 0 ? coFront : coBack).push(poly);
    else if (type === FRONT) front.push(poly);
    else if (type === BACK) back.push(poly);
    else {
      const f = [], b = [];
      const n = poly.v.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ti = types[i], tj = types[j];
        const vi = poly.v[i], vj = poly.v[j];
        if (ti !== BACK) f.push(vi);
        if (ti !== FRONT) b.push(vi);
        if ((ti | tj) === SPANNING) {
          const d = new Vector3().subVectors(vj.p, vi.p);
          const t = (this.w - this.n.dot(vi.p)) / this.n.dot(d);
          const v = mixVerts([vi, vj], [1 - t, t]);
          f.push(v);
          b.push(v);
        }
      }
      if (f.length >= 3) front.push({ v: f, plane: poly.plane, src: poly.src, tri: poly.tri });
      if (b.length >= 3) back.push({ v: b, plane: poly.plane, src: poly.src, tri: poly.tri });
    }
  }
}

class Node {
  constructor(polys) {
    this.plane = null; this.front = null; this.back = null; this.polys = [];
    if (polys && polys.length) this.build(polys);
  }
  invert() {
    for (const p of this.polys) { p.v = [...p.v].reverse(); p.plane = p.plane.clone(); p.plane.flip(); p.flipped = !p.flipped; }
    this.plane.flip();
    if (this.front) this.front.invert();
    if (this.back) this.back.invert();
    [this.front, this.back] = [this.back, this.front];
  }
  clip(polys) {
    if (!this.plane) return polys.slice();
    let front = [], back = [];
    for (const p of polys) this.plane.split(p, front, back, front, back);
    if (this.front) front = this.front.clip(front);
    back = this.back ? this.back.clip(back) : [];
    return front.concat(back);
  }
  /** Split polygons by every plane of the tree, keeping all pieces (for winding classification). */
  split(polys) {
    if (!this.plane) return polys.slice();
    let front = [], back = [];
    for (const p of polys) this.plane.split(p, front, back, front, back);
    if (this.front) front = this.front.split(front);
    if (this.back) back = this.back.split(back);
    return front.concat(back);
  }
  clipTo(bsp) {
    this.polys = bsp.clip(this.polys);
    if (this.front) this.front.clipTo(bsp);
    if (this.back) this.back.clipTo(bsp);
  }
  all() {
    let out = this.polys.slice();
    if (this.front) out = out.concat(this.front.all());
    if (this.back) out = out.concat(this.back.all());
    return out;
  }
  build(polys) {
    // Iterative-ish build: recursion depth is bounded by picking the plane first.
    if (!this.plane) this.plane = polys[0].plane.clone();
    const front = [], back = [];
    for (const p of polys) this.plane.split(p, this.polys, this.polys, front, back);
    if (front.length) { if (!this.front) this.front = new Node(); this.front.build(front); }
    if (back.length) { if (!this.back) this.back = new Node(); this.back.build(back); }
  }
}

/** Source triangles: each BSP polygon remembers its original face and a triangle of it for UVs. */
function toPolys(mesh, origin) {
  const out = [];
  for (const f of mesh.faces) {
    if (f.v.length < 3) continue;
    const fn = f.normal(new Vector3());
    const tris = triangulateFace(f, fn);
    // UVs of the pieces are interpolated in the triangle of the source face that contains them.
    const tri = f.uv ? tris.map((t) => ({ p: t.map((i) => f.v[i].p.clone()), uv: t.map((i) => f.uv[i]) })) : null;
    for (const t of tris) {
      const v = t.map((i) => f.v[i]);
      const plane = Plane.fromPoly(v);
      if (plane.n.lengthSq() < 0.5) continue;
      out.push({ v, plane, src: f, tri, origin });
    }
  }
  return out;
}

/** Classic CSG on BSP trees (closed operands). */
function bspBoolean(polysA, polysB, op) {
  const a = new Node(polysA);
  const b = new Node(polysB);
  if (op === 'union') {
    a.clipTo(b); b.clipTo(a); b.invert(); b.clipTo(a); b.invert();
    a.build(b.all());
  } else if (op === 'intersect') {
    a.invert(); b.clipTo(a); b.invert(); a.clipTo(b); b.clipTo(a);
    a.build(b.all()); a.invert();
  } else {
    a.invert(); a.clipTo(b); b.clipTo(a); b.invert(); b.clipTo(a); b.invert();
    a.build(b.all()); a.invert();
  }
  return a.all();
}

/** Generalized winding number of a triangle soup at point p (1 inside a closed mesh, 0 outside). */
function windingNumber(tris, p) {
  let sum = 0;
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), t = new Vector3();
  for (const [A, B, C] of tris) {
    a.subVectors(A, p); b.subVectors(B, p); c.subVectors(C, p);
    const la = a.length(), lb = b.length(), lc = c.length();
    const det = a.dot(t.crossVectors(b, c));
    const den = la * lb * lc + a.dot(b) * lc + b.dot(c) * la + c.dot(a) * lb;
    sum += Math.atan2(det, den);
  }
  return sum / (2 * Math.PI);
}

const closedMesh = (m) => { const s = m.stats(); return s.boundary === 0 && s.nonManifold === 0; };

/** Triangles of a mesh as [Vector3, Vector3, Vector3] (for winding numbers). */
function soup(mesh) {
  const out = [];
  for (const f of mesh.faces) for (const t of triangulateFace(f)) out.push(t.map((i) => f.v[i].p));
  return out;
}

/**
 * Hole-tolerant boolean (Blender: Exact solver with Hole Tolerant) for operands that are not
 * closed: both meshes are split by each other's planes and every piece is kept or dropped by the
 * generalized winding number of the other operand at a point just in front of it.
 */
function windingBoolean(polysA, polysB, meshA, meshB, op, tol) {
  const treeA = new Node(polysA.map((p) => ({ ...p, v: [...p.v] })));
  const treeB = new Node(polysB.map((p) => ({ ...p, v: [...p.v] })));
  const piecesA = treeB.split(polysA), piecesB = treeA.split(polysB);
  const softA = soup(meshA), softB = soup(meshB);
  const c = new Vector3();
  const inside = (piece, tris) => {
    c.set(0, 0, 0);
    for (const v of piece.v) c.add(v.p);
    c.multiplyScalar(1 / piece.v.length).addScaledVector(piece.plane.n, tol * 10);
    return windingNumber(tris, c) > 0.5;
  };
  const out = [];
  for (const p of piecesA) {
    const inB = inside(p, softB);
    if (op === 'intersect' ? inB : !inB) out.push(p);
  }
  for (const p of piecesB) {
    const inA = inside(p, softA);
    if (op === 'union' ? !inA : inA) out.push(op === 'difference' ? { ...p, v: [...p.v].reverse() } : p);
  }
  return out;
}

/** UV of point p: barycentric in the source triangle that contains it (or comes closest). */
function triUV(tris, p) {
  let best = null, score = -Infinity;
  for (const tri of tris) {
    const [a, b, c] = tri.p;
    const v0 = _u.subVectors(b, a), v1 = _w.subVectors(c, a), v2 = _q.subVectors(p, a);
    const d00 = v0.dot(v0), d01 = v0.dot(v1), d11 = v1.dot(v1), d20 = v2.dot(v0), d21 = v2.dot(v1);
    const den = d00 * d11 - d01 * d01;
    if (Math.abs(den) < 1e-30) continue;
    const y = (d11 * d20 - d01 * d21) / den, z = (d00 * d21 - d01 * d20) / den, x = 1 - y - z;
    const m = Math.min(x, y, z);
    if (m > score) { score = m; best = [tri, x, y, z]; }
  }
  if (!best) return [...tris[0].uv[0]];
  const [tri, x, y, z] = best;
  return [0, 1].map((k) => tri.uv[0][k] * x + tri.uv[1][k] * y + tri.uv[2][k] * z);
}
const _u = new Vector3(), _w = new Vector3(), _q = new Vector3();

/** Insert verts that lie on the inside of face edges (T-junctions) into those faces. */
function fixTJunctions(mesh, tol) {
  const verts = mesh.verts();
  const lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const v of verts) { lo.min(v.p); hi.max(v.p); }
  const size = Math.max(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z, 1e-9);
  const cell = size / Math.max(4, Math.cbrt(verts.length) * 2);
  const grid = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  const ci = (x, o) => Math.floor((x - o) / cell);
  for (const v of verts) {
    const k = key(ci(v.p.x, lo.x), ci(v.p.y, lo.y), ci(v.p.z, lo.z));
    const list = grid.get(k);
    if (list) list.push(v); else grid.set(k, [v]);
  }
  const d = new Vector3(), w = new Vector3();
  const onEdge = (a, b) => {
    d.subVectors(b.p, a.p);
    const len2 = d.lengthSq();
    if (len2 < tol * tol) return null;
    const x0 = ci(Math.min(a.p.x, b.p.x) - tol, lo.x), x1 = ci(Math.max(a.p.x, b.p.x) + tol, lo.x);
    const y0 = ci(Math.min(a.p.y, b.p.y) - tol, lo.y), y1 = ci(Math.max(a.p.y, b.p.y) + tol, lo.y);
    const z0 = ci(Math.min(a.p.z, b.p.z) - tol, lo.z), z1 = ci(Math.max(a.p.z, b.p.z) + tol, lo.z);
    let hits = null;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const list = grid.get(key(x, y, z));
      if (!list) continue;
      for (const v of list) {
        if (v === a || v === b) continue;
        w.subVectors(v.p, a.p);
        const t = w.dot(d) / len2;
        if (t <= 0 || t >= 1) continue;
        if (w.addScaledVector(d, -t).lengthSq() > tol * tol) continue;
        if (v.p.distanceToSquared(a.p) < tol * tol || v.p.distanceToSquared(b.p) < tol * tol) continue;
        (hits ||= []).push([t, v]);
      }
    }
    return hits && hits.sort((p, q) => p[0] - q[0]).map((h) => h[1]);
  };
  for (const f of mesh.faces) {
    const n = f.v.length;
    let out = null;
    for (let i = 0; i < n; i++) {
      const a = f.v[i], b = f.v[(i + 1) % n];
      const extra = onEdge(a, b);
      if (extra && !out) out = f.v.slice(0, i + 1);
      if (out) { if (out[out.length - 1] !== a) out.push(a); if (extra) out.push(...extra); }
    }
    if (out) {
      f.v = out;
      f.uv = null; // recomputed by the caller from the source triangles
    }
  }
}

/** Group faces by their source face and merge each connected group into as few n-gons as possible. */
function mergeFragments(mesh, original, tol) {
  // Verts the BSP left on a straight region outline: on that outline graph they have exactly two
  // neighbours and lie between them. They are dropped from the outlines of every region.
  const owner = new Map();
  for (const f of mesh.faces) f.v.forEach((a, k) => owner.set(dk(a, f.v[(k + 1) % f.v.length]), f));
  const outline = new Map();
  for (const f of mesh.faces) {
    f.v.forEach((a, k) => {
      const b = f.v[(k + 1) % f.v.length];
      const g = owner.get(dk(b, a));
      if (g && g._src === f._src) return;
      if (!outline.has(a)) outline.set(a, new Set());
      if (!outline.has(b)) outline.set(b, new Set());
      outline.get(a).add(b); outline.get(b).add(a);
    });
  }
  const drop = new Set();
  const d = new Vector3(), w = new Vector3();
  for (const [v, nb] of outline) {
    if (original.has(v) || nb.size !== 2) continue;
    const [a, b] = [...nb];
    d.subVectors(b.p, a.p);
    const len2 = d.lengthSq();
    w.subVectors(v.p, a.p);
    const t = len2 > 0 ? w.dot(d) / len2 : -1;
    if (t > 0 && t < 1 && w.addScaledVector(d, -t).lengthSq() <= tol * tol) drop.add(v);
  }
  const bySrc = new Map();
  for (const f of mesh.faces) {
    const list = bySrc.get(f._src);
    if (list) list.push(f); else bySrc.set(f._src, [f]);
  }
  const out = [];
  for (const group of bySrc.values()) {
    if (group.length === 1) { out.push(group[0]); continue; }
    for (const part of components(group)) out.push(...mergeRegion(part, drop));
  }
  mesh.faces = out;
}

/** Edge-connected components of a face list. */
function components(faces) {
  const owner = new Map();
  faces.forEach((f, i) => f.v.forEach((a, k) => owner.set(dk(a, f.v[(k + 1) % f.v.length]), i)));
  const parent = faces.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  faces.forEach((f, i) => f.v.forEach((a, k) => {
    const j = owner.get(dk(f.v[(k + 1) % f.v.length], a));
    if (j !== undefined) parent[find(i)] = find(j);
  }));
  const groups = new Map();
  faces.forEach((f, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(f); });
  return [...groups.values()];
}

/**
 * Merge one connected, coplanar region: a single boundary loop becomes one n-gon; a region with
 * holes is re-triangulated from its boundary loops only (dropping the BSP's interior split verts)
 * and the triangles are merged back greedily.
 */
function mergeRegion(group, drop) {
  const next = new Map();
  const set = new Set();
  for (const f of group) f.v.forEach((a, k) => set.add(dk(a, f.v[(k + 1) % f.v.length])));
  let pinched = false;
  for (const f of group) {
    f.v.forEach((a, k) => {
      const b = f.v[(k + 1) % f.v.length];
      if (set.has(dk(b, a))) return;
      if (next.has(a)) pinched = true;
      next.set(a, b);
    });
  }
  if (pinched) return mergeGroup(group);
  const loops = [];
  const used = new Set();
  for (const start of next.keys()) {
    if (used.has(start)) continue;
    const loop = [];
    let v = start;
    while (v && !used.has(v)) { used.add(v); loop.push(v); v = next.get(v); }
    if (v !== start) return mergeGroup(group);
    const kept = loop.filter((x) => !drop.has(x));
    if (kept.length < 3) return mergeGroup(group);
    loops.push(kept);
  }
  const template = group[0];
  if (loops.length === 1) {
    if (loops[0].length < 3) return mergeGroup(group);
    const f = template.like(loops[0]);
    f.tags = template.tags;
    f._src = template._src; f._tri = template._tri;
    return [f];
  }
  // Outer loop + holes, triangulated in the face plane.
  const n = template.normal(new Vector3());
  const u = new Vector3(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0).cross(n).normalize();
  const w = new Vector3().crossVectors(n, u);
  const to2 = (loop) => loop.map((v) => new Vector2(v.p.dot(u), v.p.dot(w)));
  const area2 = (pts) => { let s = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a.x * b.y - b.x * a.y; } return s / 2; };
  const pl = loops.map((l) => ({ l, p: to2(l) }));
  pl.forEach((x) => { x.a = area2(x.p); });
  const outers = pl.filter((x) => x.a > 0), holes = pl.filter((x) => x.a <= 0);
  if (outers.length !== 1) return mergeGroup(group);
  const contour = outers[0].p, contourV = outers[0].l;
  const holePts = holes.map((h) => h.p.slice().reverse()), holeV = holes.map((h) => h.l.slice().reverse());
  const all = [...contourV, ...holeV.flat()];
  const tris = ShapeUtils.triangulateShape(contour, holePts);
  if (!tris.length) return mergeGroup(group);
  const allP = [...contour, ...holePts.flat()];
  const faces = tris.map((t) => {
    const [a, b, c] = t;
    const ccw = (allP[b].x - allP[a].x) * (allP[c].y - allP[a].y) - (allP[c].x - allP[a].x) * (allP[b].y - allP[a].y) >= 0;
    const f = template.like(ccw ? [all[a], all[b], all[c]] : [all[a], all[c], all[b]]);
    f.tags = template.tags;
    f._src = template._src; f._tri = template._tri;
    return f;
  });
  return mergeGroup(faces);
}

/** Directed edge key. */
const dk = (a, b) => `${a.id}>${b.id}`;

/** Greedily merge adjacent coplanar faces while the union stays a simple polygon. */
function mergeGroup(group) {
  const faces = new Set(group);
  const owner = new Map(); // directed edge -> face
  const index = (f) => { for (let i = 0; i < f.v.length; i++) owner.set(dk(f.v[i], f.v[(i + 1) % f.v.length]), f); };
  const unindex = (f) => { for (let i = 0; i < f.v.length; i++) { const k = dk(f.v[i], f.v[(i + 1) % f.v.length]); if (owner.get(k) === f) owner.delete(k); } };
  for (const f of faces) index(f);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of [...faces]) {
      if (!faces.has(f)) continue;
      for (let i = 0; i < f.v.length; i++) {
        const a = f.v[i], b = f.v[(i + 1) % f.v.length];
        const g = owner.get(dk(b, a));
        if (!g || g === f || !faces.has(g)) continue;
        const merged = unionLoop(f, g);
        if (!merged) continue;
        unindex(f); unindex(g);
        faces.delete(g);
        f.v = merged;
        index(f);
        changed = true;
        break;
      }
    }
  }
  return [...faces];
}

/**
 * Boundary of two faces sharing one contiguous chain of edges, or null when the union would not be
 * a simple polygon (two separate shared chains, or a vertex touching outside the chain).
 */
function unionLoop(f, g) {
  const n = f.v.length, m = g.v.length;
  const inG = new Map(g.v.map((v, i) => [v, i]));
  const shared = f.v.map((v, i) => inG.has(v) && inG.has(f.v[(i + 1) % n]) && g.v[(inG.get(f.v[(i + 1) % n]) + 1) % m] === v);
  const count = shared.filter(Boolean).length;
  if (count === 0) return null;
  // The shared edges must form one contiguous run in f.
  let start = -1;
  for (let i = 0; i < n; i++) if (shared[i] && !shared[(i + n - 1) % n]) { start = i; break; }
  if (start < 0) return null; // f is entirely shared
  for (let k = 0; k < count; k++) if (!shared[(start + k) % n]) return null;
  const chainStart = f.v[start], chainEnd = f.v[(start + count) % n];
  const chain = new Set();
  for (let k = 0; k <= count; k++) chain.add(f.v[(start + k) % n]);
  // Other common verts would pinch the union.
  for (const v of f.v) if (!chain.has(v) && inG.has(v)) return null;
  const loop = [];
  // f from the chain end around to the chain start, then g from chain start to chain end.
  for (let k = 0; k <= n - count; k++) loop.push(f.v[(start + count + k) % n]);
  const gs = inG.get(chainStart), ge = inG.get(chainEnd);
  for (let k = 1; ; k++) {
    const v = g.v[(gs + k) % m];
    if (v === chainEnd) break;
    loop.push(v);
    if (k > m) return null;
  }
  if (loop[loop.length - 1] === chainStart && loop[0] === chainEnd) { /* closed properly */ }
  if (new Set(loop).size !== loop.length || loop.length < 3) return null;
  void ge;
  return loop;
}

/** Remove verts made by the boolean that only sit on a straight line between two neighbours. */
function dissolveCollinear(mesh, keep, tol) {
  const nb = new Map();
  for (const f of mesh.faces) {
    for (let i = 0; i < f.v.length; i++) {
      const a = f.v[i], b = f.v[(i + 1) % f.v.length];
      if (!nb.has(a)) nb.set(a, new Set());
      if (!nb.has(b)) nb.set(b, new Set());
      nb.get(a).add(b); nb.get(b).add(a);
    }
  }
  const drop = new Set();
  const d = new Vector3(), w = new Vector3();
  for (const [v, s] of nb) {
    if (keep.has(v) || s.size !== 2) continue;
    const [a, b] = [...s];
    d.subVectors(b.p, a.p);
    const len2 = d.lengthSq();
    if (len2 < 1e-30) continue;
    w.subVectors(v.p, a.p);
    const t = w.dot(d) / len2;
    if (t <= 0 || t >= 1 || w.addScaledVector(d, -t).lengthSq() > tol * tol) continue;
    drop.add(v);
  }
  if (!drop.size) return;
  for (const f of mesh.faces) {
    if (!f.v.some((v) => drop.has(v))) continue;
    const keepIdx = f.v.map((v, i) => i).filter((i) => !drop.has(f.v[i]));
    if (keepIdx.length < 3) continue;
    f.v = keepIdx.map((i) => f.v[i]);
    if (f.uv) f.uv = keepIdx.map((i) => f.uv[i]);
  }
}

/**
 * Boolean modifier: a.boolean(b, 'difference' | 'union' | 'intersect', opts).
 * Both meshes should be closed. Returns `this` with the result:
 *  - closed and manifold (coincident verts are welded and T-junctions repaired),
 *  - fragments of one original face are merged back into n-gons (opts.merge = false keeps the
 *    raw BSP fragments), and verts the cut left on straight edges are dissolved,
 *  - faces keep material, colour, smoothing, tags and (interpolated) UVs of the face they come
 *    from; the cutter's materials are added to this mesh's slots and its faces are tagged 'cut',
 *  - edge marks survive on edges that were not cut.
 * opts.eps: weld tolerance (default 1e-5 for operands of a metre or more, relative below).
 * opts.holeTolerant: classify the pieces by generalized winding numbers instead of the BSP (used
 * automatically when an operand is not closed; Blender: Exact solver, Hole Tolerant).
 */
PolyMesh.prototype.boolean = function boolean(other, op = 'difference', opts = {}) {
  const { merge = true } = opts;
  const b0 = other.clone();
  // Bring the cutter's materials into our slot list.
  const remap = b0.materials.map((d) => this.materialSlot(d));
  for (const f of b0.faces) {
    f.mat = remap[f.mat] ?? 0;
    if (!f.hasTag('cut')) f.tags = f.tags ? [...f.tags, 'cut'] : ['cut'];
  }
  const original = new Set([...this.verts(), ...b0.verts()]);
  const box = this.bounds(), box2 = b0.bounds();
  const diag = Math.max(box.size.length(), box2.size.length(), 1e-9);
  const tol = opts.eps ?? Math.max(1e-7, 1e-5 * Math.min(1, diag));
  const polysA = toPolys(this, 0), polysB = toPolys(b0, 1);
  if (!polysA.length || !polysB.length) {
    if (op === 'union') this.join(other);
    else if (op === 'intersect') this.faces = [];
    return this;
  }
  const holeTolerant = opts.holeTolerant ?? !(closedMesh(this) && closedMesh(b0));
  const result = holeTolerant ? windingBoolean(polysA, polysB, this, b0, op, tol) : bspBoolean(polysA, polysB, op);
  const marks = this.edgeData;
  this.faces = result.map((p) => {
    const f = p.src.like(p.v);
    f.tags = p.src.tags ? [...p.src.tags] : null;
    f._src = p.src;
    f._tri = p.tri;
    return f;
  });
  for (const d of b0.edgeData.values()) marks.set(edgeKey(d.a, d.b), d);
  this.weld(tol);
  fixTJunctions(this, tol);
  // Drop slivers that collapsed to a line.
  this.faces = this.faces.filter((f) => new Set(f.v).size >= 3 && f.areaNormal(_q).length() > tol * tol);
  if (merge) mergeFragments(this, original, tol);
  dissolveCollinear(this, original, tol);
  for (const f of this.faces) {
    if (f._tri) f.uv = f.v.map((v) => triUV(f._tri, v.p));
    else f.uv = null;
    delete f._src;
    delete f._tri;
  }
  // Keep only the marks of edges that still exist.
  const live = new Set();
  for (const f of this.faces) for (let i = 0; i < f.v.length; i++) live.add(edgeKey(f.v[i], f.v[(i + 1) % f.v.length]));
  for (const k of [...marks.keys()]) if (!live.has(k)) marks.delete(k);
  return this;
};
