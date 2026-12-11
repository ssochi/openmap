// Bevel (Blender: Bevel modifier / Ctrl+B).
import { Vector3 } from 'three';
import { Face, PolyMesh, Vert, mixVerts } from '../PolyMesh.js';

const P = PolyMesh.prototype;
const _a = new Vector3();
const _b = new Vector3();

/**
 * Bevel (chamfer) edges - Blender's Bevel modifier with one segment.
 *   bevel(0.05) | bevel({ width, angle: 30 (degrees), edges: (edge) => bool })
 * By default every edge sharper than `angle` is bevelled. Follow with
 * subsurf() for rounded results.
 */
P.bevel = function bevel(opts = {}) {
  if (typeof opts === 'number') opts = { width: opts };
  const { width = 0.05, angle = 30, edges: edgePred = null } = opts;
  const cosLimit = Math.cos((angle * Math.PI) / 180);
  const verts = this.verts();
  const edges = this.edges();
  const count = verts.length;
  const normals = new Map();
  for (const f of this.faces) normals.set(f, f.normal(new Vector3()));

  const isBevel = (e) => {
    if (e.faces.length !== 2) return false;
    if (edgePred) return !!edgePred(e);
    return normals.get(e.faces[0].f).dot(normals.get(e.faces[1].f)) < cosLimit;
  };
  for (const e of edges.values()) e.bevel = isBevel(e);
  const edgeOf = (a, b) => edges.get(a.i < b.i ? a.i * count + b.i : b.i * count + a.i);

  // 1. Offset position for every face corner.
  const corners = new Map(); // face -> corner[]
  const all = [];
  for (const f of this.faces) {
    const n = f.v.length;
    const fnrm = normals.get(f);
    const list = [];
    for (let i = 0; i < n; i++) {
      const v = f.v[i], prev = f.v[(i + n - 1) % n], next = f.v[(i + 1) % n];
      const wPrev = edgeOf(prev, v).bevel ? width : 0;
      const wNext = edgeOf(v, next).bevel ? width : 0;
      const pos = v.p.clone();
      if (wPrev || wNext) {
        const pPrev = _a.subVectors(v.p, prev.p).normalize();
        pPrev.crossVectors(fnrm, pPrev).normalize();
        const pNext = _b.subVectors(next.p, v.p).normalize();
        pNext.crossVectors(fnrm, pNext).normalize();
        const c = pPrev.dot(pNext);
        const det = 1 - c * c;
        if (det < 1e-6) pos.addScaledVector(pPrev, Math.max(wPrev, wNext));
        else {
          pos.addScaledVector(pPrev, (wPrev - c * wNext) / det);
          pos.addScaledVector(pNext, (wNext - c * wPrev) / det);
          // Near-straight corners (and edges shorter than the bevel) would shoot the corner far
          // away; keep the slide within half of the shorter adjacent edge.
          const limit = Math.min(4 * width, 0.5 * Math.min(v.p.distanceTo(prev.p), v.p.distanceTo(next.p)));
          const moved = pos.distanceTo(v.p);
          if (moved > limit) pos.sub(v.p).multiplyScalar(limit / moved).add(v.p);
        }
      }
      const corner = { f, i, v, pos, moved: !!(wPrev || wNext), parent: null, out: null };
      corner.parent = corner;
      list.push(corner);
      all.push(corner);
    }
    corners.set(f, list);
  }

  // 2. Corners that meet across an un-bevelled edge must stay one vertex.
  const find = (c) => {
    while (c.parent !== c) { c.parent = c.parent.parent; c = c.parent; }
    return c;
  };
  for (const e of edges.values()) {
    if (e.bevel || e.faces.length !== 2) continue;
    const [A, B] = e.faces;
    for (const v of [e.a, e.b]) {
      const ca = corners.get(A.f)[A.f.v.indexOf(v)];
      const cb = corners.get(B.f)[B.f.v.indexOf(v)];
      find(ca).parent = find(cb);
    }
  }
  const groups = new Map();
  for (const c of all) {
    const r = find(c);
    let g = groups.get(r);
    if (!g) groups.set(r, (g = []));
    g.push(c);
  }
  for (const g of groups.values()) {
    const nv = g[0].v.clone();
    if (g.length === 1) nv.p.copy(g[0].pos);
    else if (g.some((c) => !c.moved)) nv.p.copy(g[0].v.p);
    else {
      nv.p.set(0, 0, 0);
      for (const c of g) nv.p.addScaledVector(c.pos, 1 / g.length);
    }
    for (const c of g) c.out = nv;
  }

  const dedupe = (list) => {
    const out = [];
    for (const v of list) if (out[out.length - 1] !== v) out.push(v);
    while (out.length > 1 && out[0] === out[out.length - 1]) out.pop();
    return out;
  };

  const faces = [];
  // 3a. Shrunk original faces.
  for (const f of this.faces) {
    const cs = corners.get(f);
    const v = [], uv = f.uv ? [] : null;
    cs.forEach((c, i) => {
      if (v[v.length - 1] === c.out) return;
      v.push(c.out);
      if (uv) uv.push(f.uv[i]);
    });
    while (v.length > 1 && v[0] === v[v.length - 1]) { v.pop(); if (uv) uv.pop(); }
    if (v.length >= 3) faces.push(f.like(v, uv));
  }
  // 3b. One quad per bevelled edge.
  for (const e of edges.values()) {
    if (!e.bevel) continue;
    const [A, B] = e.faces;
    const a = A.f.v[A.i], b = A.f.v[(A.i + 1) % A.f.v.length];
    const cA = corners.get(A.f), cB = corners.get(B.f);
    const quad = dedupe([
      cA[A.f.v.indexOf(b)].out, cA[A.i].out,
      cB[B.f.v.indexOf(a)].out, cB[B.f.v.indexOf(b)].out,
    ]);
    if (quad.length >= 3) faces.push(A.f.like(quad));
  }
  // 3c. One polygon per vertex whose corners spread apart.
  const fans = verts.map(() => []);
  for (const c of all) fans[c.v.i].push(c);
  for (const fan of fans) {
    if (fan.length < 3) continue;
    // Walk the faces around the vertex counter-clockwise (across incoming edges).
    const byFace = new Map(fan.map((c) => [c.f, c]));
    const ring = [];
    let cur = fan[0];
    const guard = new Set();
    while (cur && !guard.has(cur)) {
      guard.add(cur);
      ring.push(cur.out);
      const n = cur.f.v.length;
      const prev = cur.f.v[(cur.i + n - 1) % n];
      const e = edgeOf(prev, cur.v);
      const other = e.faces.length === 2 ? (e.faces[0].f === cur.f ? e.faces[1].f : e.faces[0].f) : null;
      cur = other ? byFace.get(other) : null;
    }
    if (guard.size !== fan.length) continue; // open fan (mesh boundary)
    const poly = dedupe(ring);
    if (new Set(poly).size >= 3 && poly.length >= 3) faces.push(fan[0].f.like(poly));
  }
  this.faces = faces;
  return this;
};

