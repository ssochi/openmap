// Shared rock-building helpers (geometry + painting) for src/assets/rocks*.js.
//
// Rock recipe ("hand-sculpted" stylised stone):
//   1. chunks: convex polytopes cut out of a box by planes (big confident facets), chamfered by
//      extra edge / corner planes (worn edges that can never fold over, unlike a mesh bevel);
//   2. compound shapes: exact union of several convex chunks (non-convex silhouettes, crisp creases);
//   3. gentle low-frequency warp (breaks the perfectly planar look);
//   4. finish: split normals (planes stay crisp, chamfers round the edges), baked ambient
//      occlusion, lighter worn edges and tops, lichen / moss on up-facing surfaces.
import { Color, Vector3 } from 'three';
import { PolyMesh, Vert, merge } from '../modeler/index.js';
import { DEG, Noise, TAU, clamp, colorRamp, lerp, smoothstep } from '../modeler/math.js';

const _v = new Vector3();
const _n0 = new Vector3();
const _n1 = new Vector3();

export const col = (c) => new Color(c);

// ----------------------------------------------------------------- polytopes

/** Area of a convex polygon (Vector3[]). */
function polyArea(poly) {
  const s = new Vector3();
  for (let i = 1; i < poly.length - 1; i++) s.add(_n0.subVectors(poly[i], poly[0]).cross(_n1.subVectors(poly[i + 1], poly[0])));
  return s.length() / 2;
}

/** Clip a convex polygon (Vector3[]) against the half-space n.p <= d. Returns [kept, newPointsOnPlane]. */
function clipPoly(poly, n, d) {
  const out = [], cut = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = a.dot(n) - d, db = b.dot(n) - d;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const q = a.clone().lerp(b, da / (da - db));
      out.push(q);
      cut.push(q);
    }
  }
  return [out, cut];
}

/** Sort points of a convex planar polygon counter-clockwise around normal n. */
function orderOnPlane(items, n, pos) {
  const ctr = new Vector3();
  for (const it of items) ctr.add(pos(it));
  ctr.multiplyScalar(1 / Math.max(items.length, 1));
  const u = new Vector3(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0).cross(n).normalize();
  const w = new Vector3().crossVectors(n, u);
  const ang = items.map((it) => {
    _v.subVectors(pos(it), ctr);
    return Math.atan2(_v.dot(w), _v.dot(u));
  });
  return items.map((it, i) => [ang[i], it]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
}

/**
 * Convex polytope: the box [-a,a]x[-b,b]x[-c,c] cut by planes {n, d, tag?} (keeps n.p <= d).
 * Planes may instead carry `chip` (metres to shave off the current extreme point in direction n).
 * Faces are rebuilt from plane membership after the clipping, so vertices are shared exactly
 * (watertight, no T-junctions) and corners closer than `weldDist` are merged. Returns a PolyMesh
 * with `.planes` = the planes that ended up as faces (faces carry the plane's `tag`).
 */
export function hull(half, planes, weldDist = 0, minWidth = 0.002) {
  const [a, b, c] = half;
  const P = (x, y, z) => new Vector3(x * a, y * b, z * c);
  const boxPlane = (x, y, z, d) => ({ n: new Vector3(x, y, z), d, tag: y < 0 ? 'bottom' : 'box' });
  let polys = [
    { pl: boxPlane(1, 0, 0, a), v: [P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1)] },
    { pl: boxPlane(-1, 0, 0, a), v: [P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), P(-1, -1, -1)] },
    { pl: boxPlane(0, 1, 0, b), v: [P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)] },
    { pl: boxPlane(0, -1, 0, b), v: [P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)] },
    { pl: boxPlane(0, 0, 1, c), v: [P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)] },
    { pl: boxPlane(0, 0, -1, c), v: [P(-1, 1, -1), P(1, 1, -1), P(1, -1, -1), P(-1, -1, -1)] },
  ];
  for (const src of planes) {
    const n = src.n.clone().normalize();
    let d = src.d;
    if (src.chip !== undefined) {
      let mx = -Infinity;
      for (const poly of polys) for (const q of poly.v) mx = Math.max(mx, q.dot(n));
      d = mx - src.chip;
    }
    const next = [], pts = [];
    for (const poly of polys) {
      const [kept, cut] = clipPoly(poly.v, n, d);
      if (kept.length >= 3) next.push({ pl: poly.pl, v: kept });
      pts.push(...cut);
    }
    const cap = orderOnPlane(pts.filter((q, i) => pts.findIndex((o) => o.distanceToSquared(q) < 1e-12) === i), n, (q) => q);
    if (cap.length >= 3) next.push({ pl: { n, d, tag: src.tag ?? null, src }, v: cap });
    polys = next;
  }
  // Planes that only shave off a sliver (thinner than minWidth) are dropped and the polytope is
  // rebuilt without them: micro facets would only tangle the union and waste triangles.
  if (minWidth > 0) {
    const drop = new Set();
    for (const poly of polys) {
      if (!poly.pl.src) continue;
      let span = 0;
      for (let i = 0; i < poly.v.length; i++) for (let j = i + 1; j < poly.v.length; j++) span = Math.max(span, poly.v[i].distanceToSquared(poly.v[j]));
      if (polyArea(poly.v) < Math.sqrt(span) * minWidth) drop.add(poly.pl.src);
    }
    if (drop.size) return hull(half, planes.filter((pl) => !drop.has(pl)), weldDist, minWidth);
  }
  // Weld all corners (greedy clustering), then rebuild every face from the welded vertices
  // lying on its plane, ordered counter-clockwise around n.
  const verts = [];
  const eps = 1e-6 * Math.max(a, b, c);
  const w2 = eps * eps;
  for (const poly of polys) {
    for (const q of poly.v) {
      let hit = null;
      for (const v of verts) if (v.p.distanceToSquared(q) <= w2) { hit = v; break; }
      if (!hit) verts.push(new Vert(q.clone()));
    }
  }
  const m = new PolyMesh();
  m.planes = [];
  const tol = eps * 4;
  for (const { pl } of polys) {
    const { n, d } = pl;
    const on = verts.filter((v) => Math.abs(v.p.dot(n) - d) <= tol);
    if (on.length < 3) continue;
    const f = m.addFace(orderOnPlane(on, n, (v) => v.p));
    if (f.area() < 1e-8) { m.faces.pop(); continue; }
    if (pl.tag) f.tags = [pl.tag];
    m.planes.push(pl);
  }
  if (weldDist > eps) {
    // Collapse tiny edges (Merge by Distance); keep the plane list in step with the faces.
    const keep = new Map(m.faces.map((f, i) => [f, m.planes[i]]));
    m.weld(weldDist);
    m.faces = m.faces.filter((f) => new Set(f.v).size >= 3);
    m.planes = m.faces.map((f) => keep.get(f));
  }
  return m;
}

/** Roughly even directions on the sphere (Fibonacci), jittered. */
export function directions(count, rng, jitter = 0.35) {
  const out = [];
  const off = rng() * TAU;
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(1 - y * y);
    const a = off + i * 2.39996323;
    out.push(new Vector3(Math.cos(a) * r + rng.range(-jitter, jitter), y + rng.range(-jitter, jitter), Math.sin(a) * r + rng.range(-jitter, jitter)).normalize());
  }
  return out;
}

/**
 * Bevel a convex hull by intersecting it with extra planes: one per sharp edge (normal =
 * bisector of the two faces) and optionally one per corner. Unlike a mesh bevel this can never
 * fold over, whatever the edge lengths. `width` is the approximate strip width;
 * opts.jitter varies it per edge (hand-chiselled), opts.filter(tag0, tag1, mid) returns a width
 * factor (0 = leave the edge sharp). Chamfer faces are tagged 'bevel'.
 */
export function chamferHull(m, box, width, { angle = 25, corners = true, rng = null, jitter = 0, filter = null, weld = 0 } = {}) {
  const cos = Math.cos(angle * DEG);
  const info = new Map(m.faces.map((f, i) => [f, m.planes[i]]));
  const extra = [];
  const mid = new Vector3();
  const used = new Set();
  for (const e of m.edges().values()) {
    if (e.faces.length !== 2) continue;
    const p0 = info.get(e.faces[0].f), p1 = info.get(e.faces[1].f);
    const dot = p0.n.dot(p1.n);
    if (dot > cos) continue;
    mid.copy(e.a.p).add(e.b.p).multiplyScalar(0.5);
    let w = width;
    if (filter) w *= filter(p0.tag, p1.tag, mid, e);
    if (w <= 0) continue;
    if (rng && jitter) w *= 1 + rng.range(-jitter, jitter);
    // Never eat more than ~a third of the edge's neighbourhood.
    w = Math.min(w, e.a.p.distanceTo(e.b.p) * 0.45 + width * 0.25);
    const n = p0.n.clone().add(p1.n).normalize();
    const half = Math.acos(clamp(dot, -1, 1)) / 2;
    extra.push({ n, d: n.dot(mid) - w * Math.sin(half), tag: 'bevel' });
    used.add(e.a); used.add(e.b);
  }
  if (corners) {
    const acc = new Map();
    for (const f of m.faces) for (const v of f.v) (acc.get(v) || acc.set(v, new Vector3()).get(v)).add(info.get(f).n);
    for (const [v, sum] of acc) {
      if (!used.has(v)) continue;
      const n = sum.normalize();
      extra.push({ n, d: n.dot(v.p) - width * 0.9, tag: 'bevel' });
    }
  }
  if (!extra.length) return m;
  const out = hull(box, [...m.planes, ...extra], width * weld);
  out.box = box;
  return out;
}

/**
 * A chiselled stone: ellipsoid with semi-axes `half` faceted by `cuts` planes.
 * depth = [min, max] fraction of the ellipsoid support distance (lower = deeper cuts).
 * extra: additional planes; chips: small corner cuts; bevel: chamfer width (0 = none).
 */
export function stone(rng, { half = [1, 0.7, 0.9], cuts = 16, depth = [0.78, 0.97], jitter = 0.35, extra = [], chips = 0, chipDepth = [0.05, 0.15], weld = null, bevel = 0, bevelAngle = 25, corners = true, bevelJitter = 0.35, filter = null } = {}) {
  const [a, b, c] = half;
  const planes = directions(cuts, rng, jitter).map((n) => {
    const h = Math.sqrt(a * a * n.x * n.x + b * b * n.y * n.y + c * c * n.z * n.z);
    // Downward-facing planes cut shallow so the stone keeps a full, grounded base.
    const k = n.y < -0.25 ? lerp(depth[1], 1, 0.5) + rng.range(0, 0.04) : rng.range(depth[0], depth[1]);
    return { n, d: h * k };
  });
  for (const e of extra) planes.push({ n: e.n.clone().normalize(), d: e.d, tag: e.tag });
  // Shuffle so caps are not biased towards the Fibonacci order.
  for (let i = planes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [planes[i], planes[j]] = [planes[j], planes[i]];
  }
  // Small chips knocked off the corners after the big planes (secondary facets).
  const sz = Math.min(a, b, c);
  for (let i = 0; i < chips; i++) {
    const n = new Vector3(rng.range(-1, 1), rng.range(-0.4, 1), rng.range(-1, 1)).normalize();
    planes.push({ n, chip: sz * rng.range(chipDepth[0], chipDepth[1]) });
  }
  const box = [a * 1.02, b * 1.02, c * 1.02];
  const m = hull(box, planes, weld ?? 0);
  m.box = box;
  return bevel > 0 ? chamferHull(m, box, bevel, { angle: bevelAngle, corners, rng, jitter: bevelJitter, filter, weld: weld ? 0.3 : 0 }) : m;
}

// ------------------------------------------------------------- convex union
//
// Polygons here are { p: Vector3[], e: number[] }: e[i] is the id of the plane that cuts the edge
// p[i] -> p[i+1] out of the polygon's own plane. A vertex is therefore the meeting point of three
// planes, which gives it a stable identity (no fragile geometric matching) across all the
// fragments that share it.

/** Split a convex polygon by the plane n.p = t (id K). Returns [inside (<= t), outside (> t)], either may be null. */
function splitPoly(poly, n, t, tiny, K) {
  const P = poly.p, E = poly.e, N = P.length;
  let neg = false, pos = false;
  const dist = P.map((q) => {
    const d = q.dot(n) - t;
    if (d > tiny) pos = true; else if (d < -tiny) neg = true;
    return d;
  });
  if (!pos) return [poly, null];
  if (!neg) return [null, poly];
  const inside = { p: [], e: [] }, outside = { p: [], e: [] };
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    const da = dist[i], db = dist[j];
    const cross = (da < -tiny && db > tiny) || (da > tiny && db < -tiny) ? P[i].clone().lerp(P[j], da / (da - db)) : null;
    // inside polygon: vertices with d <= tiny
    if (da <= tiny) {
      inside.p.push(P[i]);
      inside.e.push(db > tiny && !cross ? K : E[i]);
      if (cross) { inside.p.push(cross); inside.e.push(K); }
    } else if (cross) { inside.p.push(cross); inside.e.push(E[i]); }
    // outside polygon: vertices with d >= -tiny
    if (da >= -tiny) {
      outside.p.push(P[i]);
      outside.e.push(db < -tiny && !cross ? K : E[i]);
      if (cross) { outside.p.push(cross); outside.e.push(K); }
    } else if (cross) { outside.p.push(cross); outside.e.push(E[i]); }
  }
  return [inside.p.length >= 3 ? inside : null, outside.p.length >= 3 ? outside : null];
}

/** The part of a convex polygon inside the convex solid (or null). */
function insidePart(poly, solid, bias, tiny) {
  let rest = poly;
  for (const pl of solid.planes) {
    rest = splitPoly(rest, pl.n, pl.d + bias, tiny, pl.id)[0];
    if (!rest) return null;
  }
  return rest;
}

/** Convex pieces of a convex polygon lying outside the convex solid (the untouched polygon when they do not meet). */
function outsideParts(poly, solid, bias, tiny, minArea) {
  const b = solid.box;
  for (const ax of ['x', 'y', 'z']) {
    let mn = Infinity, mx = -Infinity;
    for (const q of poly.p) { if (q[ax] < mn) mn = q[ax]; if (q[ax] > mx) mx = q[ax]; }
    if (mn > b.max[ax] || mx < b.min[ax]) return [poly];
  }
  const inner = insidePart(poly, solid, bias, tiny);
  if (!inner || polyArea(inner.p) < minArea) return [poly];
  const out = [];
  let rest = poly;
  for (const pl of solid.planes) {
    const [inside, outside] = splitPoly(rest, pl.n, pl.d + bias, tiny, pl.id);
    if (outside) out.push(outside);
    if (!inside) return out;
    rest = inside;
  }
  return out; // what is left of `rest` lies inside the solid
}

/** A colour multiplier (0..2 per channel) as a face tag, and back (see fuse(), finishRock()). */
export const toneTag = (tone) => `pre:${_c.copy(tone).multiplyScalar(0.5).getHexString()}`;
export const tagTone = (tag) => new Color(`#${tag.slice(4)}`).multiplyScalar(2);
const _c = new Color();

/**
 * Exact union of convex chunks (and optional convex cutters that are subtracted): every face is
 * clipped against the other solids plane by plane, so the result is a watertight non-convex
 * rock whose creases are real edges - without the fragility of a general mesh boolean.
 * Chunks must be exact convex polytopes (hull / stone / chamferHull, any rigid transform).
 * Faces keep their tags; a chunk's `tone` (Color) travels as a 'pre:<hex>' tag (finishRock
 * multiplies it in); faces carved by a cutter are tagged 'cut'. `weld` merges short edges afterwards.
 */
export function fuse(chunks, { cut = [], weld = 0, slice = [], sliceSkip = null } = {}) {
  chunks = chunks.filter((m) => m && m.faces.length >= 4);
  let nextId = 0;
  const solidOf = (m) => {
    const ids = new Map();
    const planes = m.faces.map((f) => {
      const n = f.normal(new Vector3());
      let d = 0;
      for (const v of f.v) d += v.p.dot(n);
      const pl = { n, d: d / f.v.length, id: nextId++ };
      ids.set(f, pl.id);
      return pl;
    });
    // Polygons with the id of the neighbouring face across every edge.
    const across = new Map();
    for (const f of m.faces) f.v.forEach((v, k) => across.set(`${v.id}>${f.v[(k + 1) % f.v.length].id}`, ids.get(f)));
    const polys = m.faces.map((f) => ({
      p: f.v.map((v) => v.p),
      e: f.v.map((v, k) => across.get(`${f.v[(k + 1) % f.v.length].id}>${v.id}`) ?? nextId++),
    }));
    return { planes, polys, box: m.bounds(), mesh: m };
  };
  const solids = chunks.map(solidOf), cutters = cut.map(solidOf);
  if (!solids.length) return new PolyMesh();
  let size = 0;
  for (const s of solids) size = Math.max(size, s.box.size.x, s.box.size.y, s.box.size.z);
  const eps = size * 2e-6, tiny = size * 1e-9, minArea = size * size * 1e-10;
  const out = new PolyMesh();
  const byKey = new Map(), lines = new Map();
  const lineKey = (x, y) => (x < y ? x * 1048576 + y : y * 1048576 + x);
  const vert = (pt, a, b, c) => {
    const t = [a, b, c].sort((x, y) => x - y);
    const key = `${t[0]},${t[1]},${t[2]}`;
    let v = byKey.get(key);
    if (!v) {
      byKey.set(key, (v = new Vert(pt.clone())));
      for (const lk of [lineKey(t[0], t[1]), lineKey(t[0], t[2]), lineKey(t[1], t[2])]) {
        const list = lines.get(lk);
        if (list) list.push(v); else lines.set(lk, [v]);
      }
    }
    return v;
  };
  const emit = (poly, id, src, tone, flip, tag) => {
    const N = poly.p.length;
    const vs = poly.p.map((pt, k) => vert(pt, id, poly.e[(k + N - 1) % N], poly.e[k]));
    const f = out.addFace(flip ? [...vs].reverse() : vs);
    f.tags = tag ? [tag] : src.tags ? [...src.tags] : [];
    if (tone) f.tags.push(toneTag(tone));
    f.line = flip ? vs.map((_, k) => lineKey(id, poly.e[(2 * N - 2 - k) % N])) : poly.e.map((e) => lineKey(id, e));
  };
  solids.forEach((s, i) => {
    s.mesh.faces.forEach((f, fi) => {
      let frags = [s.polys[fi]];
      for (let j = 0; j < solids.length && frags.length; j++) {
        if (j === i) continue;
        // Coincident faces: the earlier chunk keeps them.
        const bias = j < i ? eps : -eps;
        frags = frags.flatMap((fr) => outsideParts(fr, solids[j], bias, tiny, minArea));
      }
      for (const c of cutters) frags = frags.flatMap((fr) => outsideParts(fr, c, -eps, tiny, minArea));
      for (const fr of frags) emit(fr, s.planes[fi].id, f, s.mesh.tone, false, null);
    });
  });
  // Walls of the carved space: cutter faces inside the union (each piece owned by one chunk).
  for (const c of cutters) {
    c.mesh.faces.forEach((f, fi) => {
      solids.forEach((s, i) => {
        const inner = insidePart(c.polys[fi], s, -eps, tiny);
        if (!inner || polyArea(inner.p) < minArea) return;
        let frags = [inner];
        for (let j = 0; j < i && frags.length; j++) frags = frags.flatMap((fr) => outsideParts(fr, solids[j], eps, tiny, minArea));
        // Cutters may touch or overlap: what lies inside (or on) another cutter is not a wall.
        for (const o of cutters) if (o !== c) frags = frags.flatMap((fr) => outsideParts(fr, o, eps, tiny, minArea));
        for (const fr of frags) emit(fr, c.planes[fi].id, f, s.mesh.tone, true, 'cut');
      });
    });
  }
  // Repair T-junctions: every vertex that lies on the same plane-plane line between an edge's
  // end points is inserted into that edge.
  const ab = new Vector3(), ap = new Vector3();
  for (const f of out.faces) {
    const loop = [];
    let changed = false;
    for (let k = 0; k < f.v.length; k++) {
      const A = f.v[k], B = f.v[(k + 1) % f.v.length];
      loop.push(A);
      const list = lines.get(f.line[k]);
      if (!list || list.length <= 2) continue;
      ab.subVectors(B.p, A.p);
      const len2 = ab.lengthSq();
      if (len2 < tiny * tiny) continue;
      const hits = [];
      for (const v of list) {
        if (v === A || v === B) continue;
        const t = ap.subVectors(v.p, A.p).dot(ab) / len2;
        if (t > 1e-9 && t < 1 - 1e-9) hits.push([t, v]);
      }
      if (hits.length) {
        hits.sort((x, y) => x[0] - y[0]);
        for (const [, v] of hits) { loop.push(v); changed = true; }
      }
    }
    delete f.line;
    if (changed) f.v = loop;
  }
  // Weld the duplicates of degenerate corners, then merge the coplanar fragments of every
  // original face back into one n-gon (Limited Dissolve).
  out.weld(size * 2e-5);
  out.faces = out.faces.filter((f) => new Set(f.v).size >= 3);
  // Slices: cut edge loops along the given planes (strata boundaries) and tag every face with
  // the band it lies in ('band:<k>', k = number of slice planes below it).
  if (slice.length) {
    const c = new Vector3();
    for (const sl of slice) out.bisect({ point: sl.point, normal: sl.normal, clear: null, fill: false, eps: size * 1e-6 });
    const planes = slice.map((sl) => { const n = new Vector3(...sl.normal).normalize(); return { n, d: n.dot(new Vector3(...sl.point)) }; });
    out.materials = [{}, {}];
    for (const f of out.faces) {
      f.center(c);
      let k = 0;
      if (!sliceSkip || !f.hasTag(sliceSkip)) for (const pl of planes) if (pl.n.dot(c) > pl.d) k++;
      f.tags = [...(f.tags || []), `band:${k}`];
      f.mat = k % 2; // keeps the dissolve below from merging across a slice
    }
  }
  out.limitedDissolve({ angle: 0.5, delimit: 'material' });
  if (slice.length) { out.materials = [{}]; for (const f of out.faces) f.mat = 0; }
  // Merge by Distance only now (clipping wants exactly planar faces): short edges and slivers.
  if (weld > 0) {
    out.weld(weld);
    out.faces = out.faces.filter((f) => new Set(f.v).size >= 3);
  }
  return out;
}

// ------------------------------------------------------------------- shaping

/**
 * Organic, non-convex deformation: smooth vector-noise bend, base flare/taper, lean (shear).
 * Keeps facets mostly planar because it is low frequency.
 */
export function sculpt(mesh, rng, { amount = 0.08, freq = 0.7, taper = 0.15, lean = 0, leanDir = 0, height = null } = {}) {
  const nz = new Noise(rng.int(1, 1e6));
  const bb = mesh.bounds();
  const y0 = bb.min.y, h = height ?? (bb.max.y - bb.min.y);
  const s = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z);
  const lx = Math.cos(leanDir) * lean, lz = Math.sin(leanDir) * lean;
  mesh.warp((p) => {
    const t = clamp((p.y - y0) / h);
    const k = 1 + taper * (0.5 - t) * 2;
    p.x *= k; p.z *= k;
    const f = freq / s;
    p.x += nz.noise3(p.x * f, p.y * f, p.z * f + 11) * amount * s;
    p.y += nz.noise3(p.x * f + 23, p.y * f, p.z * f) * amount * s * 0.6;
    p.z += nz.noise3(p.x * f, p.y * f + 37, p.z * f) * amount * s;
    p.x += lx * t * t * h; p.z += lz * t * t * h;
  });
  return mesh;
}

/** Sink a mesh so `bury` of its height (or `depth` metres) is below y = 0, and centre it in XZ. */
export function sink(mesh, bury = 0.15, { depth = null, center = true } = {}) {
  const bb = mesh.bounds();
  const h = bb.max.y - bb.min.y;
  mesh.translate(center ? -(bb.min.x + bb.max.x) / 2 : 0, -bb.min.y - (depth ?? h * bury), center ? -(bb.min.z + bb.max.z) / 2 : 0);
  return mesh;
}

/**
 * Grow a soft blanket (moss, turf) over the faces chosen by `pick(face, normal, center)`:
 * the region is extruded along its normals, overhangs a little and gets the tag `tag`
 * (its rim faces `tag + 'Rim'`). dome > 0 raises the middle of every covered plane into a low
 * cushion. Works on a welded mesh, before finishRock().
 */
export function blanket(mesh, pick, { thickness = 0.05, overhang = 0.02, dome = 0, tag = 'moss' } = {}) {
  const n = new Vector3(), c = new Vector3();
  const verts = mesh.verts();
  const vn = mesh.vertexNormals();
  const out = new Map(verts.map((v) => [v, vn[v.i]]));
  // Big planes decide; a chamfer joins in only when every plane around it is covered, so the
  // blanket ends cleanly along the edges of the planes.
  const chosen = new Set();
  const isBevel = (f) => f.hasTag('bevel');
  for (const f of mesh.faces) if (!isBevel(f) && pick(f, f.normal(n), f.center(c))) chosen.add(f);
  if (!chosen.size) return mesh;
  const near = new Map(mesh.faces.map((f) => [f, []]));
  for (const e of mesh.edges().values()) {
    if (e.faces.length !== 2) continue;
    near.get(e.faces[0].f).push(e.faces[1].f);
    near.get(e.faces[1].f).push(e.faces[0].f);
  }
  const strips = mesh.faces.filter((f) => isBevel(f) && near.get(f).some((g) => !isBevel(g)));
  for (const f of strips) if (near.get(f).every((g) => isBevel(g) || chosen.has(g))) chosen.add(f);
  for (const f of mesh.faces) if (isBevel(f) && !strips.includes(f) && near.get(f).length && near.get(f).every((g) => chosen.has(g))) chosen.add(f);
  const edge = new Set();
  for (const f of mesh.faces) if (!chosen.has(f)) for (const v of f.v) edge.add(v);
  const faces = [...chosen];
  const orig = faces.map((f) => [...f.v]);
  mesh.select((f) => chosen.has(f));
  mesh.extrude({ distance: thickness * 0.6, alongNormals: true });
  const done = new Set();
  faces.forEach((f, i) => {
    f.tags = [tag];
    f.v.forEach((v, k) => {
      if (done.has(v)) return;
      done.add(v);
      const o = out.get(orig[i][k]);
      if (!o) return;
      // Rim: a slight overhang; interior: a fuller cushion.
      if (edge.has(orig[i][k])) v.p.addScaledVector(_v.set(o.x, Math.min(o.y, 0), o.z), overhang);
      else v.p.addScaledVector(o, thickness * 0.7);
    });
  });
  for (const f of mesh.faces) if (f.hasTag('sides')) f.tags = [tag + 'Rim'];
  // Cushion: a low dome on every covered plane (its apex is tagged by position for painting).
  if (dome > 0) {
    mesh.select((f) => f.hasTag(tag) && f.area() > dome * dome * 40);
    mesh.poke({ offset: dome, center: 'weighted' });
  }
  return mesh.selectAll();
}

// ------------------------------------------------------------------ painting

const KIND = { rock: 0, bevel: 1, soft: 2, rim: 3 };
function kindOf(f, soft) {
  if (f.tags) {
    for (const t of f.tags) {
      if (t === 'bevel') return KIND.bevel;
      if (soft && t === soft) return KIND.soft;
      if (soft && t === soft + 'Rim') return KIND.rim;
    }
  }
  return KIND.rock;
}

/**
 * Finish a welded rock mesh (already sunk to its final height): split normals, bake ambient
 * occlusion and paint vertex colours.
 *
 *   base / top      shadowed lower colour -> sunlit upper colour (vertical ramp with noise)
 *   tint, tintAmount, tintEdge, tintScale, tintMinY   lichen / bleaching on up-facing surfaces
 *   worn            how much lighter the chamfered edges are
 *   ao, aoDistance  strength / radius of the baked occlusion (crevices, contact with the ground)
 *   facet           per-plane tone variation (hand-painted planes)
 *   smooth / crease auto-smooth angles (deg): plane-plane, and for concave creases
 *   soft            tag of blanket faces (see blanket()); softColors [dark, light, rim]
 * Faces may carry a 'pre:<hex>' tag (colour multiplier, e.g. per-bed strata tones; see fuse()).
 */
export function finishRock(mesh, rng, o) {
  const {
    base, top, tint = null, tintAmount = 0, tintEdge = 0.12, tintScale = 1, tintMinY = 0.1,
    worn = 0.12, ao = 0.6, aoDistance = null, facet = 0.06, noise = 0.08,
    smooth = 24, bevelSmooth = 56, crease = 12,
    soft = null, softColors = null, softNoise = 1.6,
    height = null, sky = 0.13,
  } = o;
  const seed = rng.int(1, 1e6);
  const fr = rng.fork('facets');

  // --- 1. smoothing groups: split the mesh along sharp edges ------------------------------
  const kinds = new Map(), preTag = new Map();
  for (const f of mesh.faces) {
    kinds.set(f, kindOf(f, soft));
    preTag.set(f, (f.tags && f.tags.find((t) => t.startsWith('pre:'))) || '');
  }
  const cosS = Math.cos(smooth * DEG), cosB = Math.cos(bevelSmooth * DEG), cosC = Math.cos(crease * DEG);
  const sharp = [], border = [];
  for (const e of mesh.edges().values()) {
    if (e.faces.length !== 2) continue;
    const f0 = e.faces[0].f, f1 = e.faces[1].f;
    const k0 = kinds.get(f0), k1 = kinds.get(f1);
    const softPair = (k0 === KIND.soft || k0 === KIND.rim) && (k1 === KIND.soft || k1 === KIND.rim);
    const groupDiffers = (k0 >= KIND.soft) !== (k1 >= KIND.soft);
    f0.normal(_n0); f1.normal(_n1);
    const d = _n0.dot(_n1);
    let isSharp = groupDiffers;
    if (!isSharp && !softPair) {
      const concave = f1.center(_v).sub(e.a.p).dot(_n0) > 1e-5;
      const limit = concave ? cosC : (k0 === KIND.bevel || k1 === KIND.bevel) ? cosB : cosS;
      isSharp = d < limit;
    }
    if (isSharp) sharp.push([e.a, e.b]);
    else if (k0 !== k1 || preTag.get(f0) !== preTag.get(f1)) border.push([e.a, e.b]);
  }
  if (sharp.length) mesh.splitEdges(sharp);
  for (const f of mesh.faces) f.smooth = true;
  mesh.autoSmoothAngle = null;
  // Custom normals: area^1.5-weighted so big planes stay flat and chamfers carry the rounding;
  // blankets get pillowy normals pulled towards "up".
  const verts = mesh.verts();
  const acc = verts.map(() => new Vector3());
  const softV = new Set();
  for (const f of mesh.faces) {
    const k = kinds.get(f);
    const w = Math.pow(f.area(), 1.5);
    f.normal(_n0);
    for (const v of f.v) { acc[v.i].addScaledVector(_n0, w); if (k === KIND.soft) softV.add(v); }
  }
  verts.forEach((v, i) => {
    const n = acc[i];
    if (n.lengthSq() < 1e-24) return;
    n.normalize();
    if (softV.has(v)) n.lerp(_v.set(0, 1, 0), 0.2).normalize();
    v.n = n;
  });
  // Blanket vertices on the rim (shared with the rim faces) are painted darker than the crown.
  const pkey = (p) => `${Math.round(p.x * 2e3)},${Math.round(p.y * 2e3)},${Math.round(p.z * 2e3)}`;
  const rimPos = new Set();
  for (const f of mesh.faces) if (kinds.get(f) === KIND.rim) for (const v of f.v) rimPos.add(pkey(v.p));
  // --- 2. colour groups: chamfers / blankets get their own vertices -----------------------
  if (border.length) mesh.splitEdges(border);
  const all = mesh.verts();
  const vk = new Map();
  for (const f of mesh.faces) for (const v of f.v) vk.set(v, kinds.get(f));
  // Per-plane tone: one random shade per connected patch of plain rock faces.
  const parent = new Map(all.map((v) => [v, v]));
  const find = (v) => { while (parent.get(v) !== v) { parent.set(v, parent.get(parent.get(v))); v = parent.get(v); } return v; };
  for (const f of mesh.faces) for (let i = 1; i < f.v.length; i++) parent.set(find(f.v[i]), find(f.v[0]));
  const tones = new Map();
  const toneOf = (v) => {
    const r = find(v);
    let t = tones.get(r);
    if (!t) tones.set(r, (t = { k: 1 + fr.range(-facet, facet), warm: fr.range(-0.4, 0.4) * facet }));
    return t;
  };

  // --- 3. ambient occlusion (scalar per vertex) -------------------------------------------
  const bb = mesh.bounds();
  const H = Math.max(height ?? bb.max.y, 1e-3); // visible height (the model is sunk below y = 0)
  const size = Math.max(bb.size.x, bb.size.y, bb.size.z);
  const pre = new Map(), preCols = new Map();
  for (const f of mesh.faces) {
    const tag = preTag.get(f);
    if (!tag) continue;
    let pc = preCols.get(tag);
    if (!pc) preCols.set(tag, (pc = tagTone(tag)));
    for (const v of f.v) pre.set(v, pc);
  }
  for (const v of all) v.col = new Color(1, 1, 1);
  if (ao > 0) mesh.vertexColorFromAO({ samples: 20, distance: aoDistance ?? size * 0.3, ground: -0.02, seed, bias: size * 2e-3 });
  const occ = new Map(all.map((v) => [v, v.col.r]));

  // --- 4. colours -------------------------------------------------------------------------
  const cb = col(base), ct = col(top);
  const ramp = colorRamp([[-0.2, cb.clone().multiplyScalar(0.72)], [0, cb.clone().multiplyScalar(0.9)], [0.18, cb], [0.6, cb.clone().lerp(ct, 0.62)], [1, ct]]);
  const cavity = cb.clone().multiplyScalar(0.42);
  cavity.b *= 1.12;
  const edge = ct.clone().lerp(new Color(1, 0.98, 0.92), 0.35);
  const gn = new Noise(seed + 3), tn = new Noise(seed + 2), sn = new Noise(seed + 5);
  const tc = tint ? col(tint) : null;
  const sc = softColors ? softColors.map(col) : null;
  const f1 = 0.55 / Math.max(size, 0.3);
  const c = new Color();
  for (const v of all) {
    const p = v.p, n = v.n || _n0.set(0, 1, 0);
    const kind = vk.get(v) ?? KIND.rock;
    const a = occ.get(v);
    const h = p.y / H;
    if (kind >= KIND.soft) {
      // Moss / turf: dark in the folds and at the rim, light on the sunlit crowns.
      const e = sn.fbm(p.x * softNoise, p.y * softNoise, p.z * softNoise, { octaves: 2 });
      const outer = kind === KIND.soft && rimPos.has(pkey(p));
      const lightness = clamp(0.3 + n.y * 0.4 + e * 0.75 + (a - 0.7) * 0.6 - (outer ? 0.45 : 0));
      c.copy(sc[0]).lerp(sc[1], kind === KIND.rim ? 0 : lightness);
      if (kind === KIND.rim) c.lerp(sc[2] ?? sc[0], 0.75);
      c.multiplyScalar(lerp(1, a, ao * 0.5));
      v.col = c.clone();
      continue;
    }
    ramp(h + gn.fbm(p.x * f1 * 2, p.y * f1 * 2, p.z * f1 * 2, { octaves: 2 }) * 0.24, c);
    const before = pre.get(v);
    if (before) c.multiply(before);
    // Baked sky light: tops lighter, undersides darker.
    c.multiplyScalar(1 + sky * (smoothstep(-0.6, 0.9, n.y) * 2 - 1.1));
    if (kind === KIND.rock) {
      const t = toneOf(v);
      c.multiplyScalar(t.k);
      c.r += t.warm; c.b -= t.warm;
    }
    c.multiplyScalar(1 + gn.fbm(p.x * f1 * 5 + 9, p.y * f1 * 5, p.z * f1 * 5, { octaves: 2 }) * noise * 2);
    if (tc && tintAmount > 0) {
      const up = n.y + tn.fbm(p.x * tintScale, p.y * tintScale, p.z * tintScale, { octaves: 3 }) * 0.5;
      const thr = 1 - tintAmount * 1.1;
      const k = smoothstep(thr - tintEdge, thr + tintEdge, up) * smoothstep(tintMinY - 0.1, tintMinY + 0.25, h);
      c.lerp(tc, k * 0.92);
    }
    if (kind === KIND.bevel) {
      const w = worn * (0.35 + 0.65 * a) * (0.45 + 0.55 * smoothstep(-0.5, 0.6, n.y));
      c.lerp(edge, w * 1.6).multiplyScalar(1 + w * 0.5);
    }
    // Occlusion: darken and cool the crevices.
    const shade = (1 - a) * ao;
    c.multiplyScalar(1 - shade * 0.75).lerp(cavity, shade * 0.45);
    v.col = c.clone();
  }
  return mesh;
}
