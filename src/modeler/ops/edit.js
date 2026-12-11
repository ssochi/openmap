// Edit-mode operators (Blender: Mesh > Extrude / Inset / Bevel / Poke ...).
// They act on the current face selection and leave the affected faces selected.
// Every operator interpolates the vertex attributes (colour, wind, groups via mixVerts / clone),
// face UVs, and keeps edge marks (mesh.edgeData) on edges that survive or are split.
import { Matrix4, Quaternion, Vector2, Vector3 } from 'three';
import { Face, PolyMesh, Vert, edgeKey, mixVerts, triangulateFace } from '../PolyMesh.js';
import { axisVector, color as toColor, vec3 } from '../math.js';

const P = PolyMesh.prototype;
const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const MARKS = ['crease', 'sharp', 'seam', 'bevel', 'sel'];

/**
 * Directed boundary edges of a face set: edges used by exactly one face of the set.
 * Each record: { a, b, f, i } with a = f.v[i], b = f.v[i + 1].
 */
function regionBoundary(faces) {
  const seen = new Map(); // Vert -> Map<Vert, {a,b,f,i,count}>
  const get = (a, b) => seen.get(a)?.get(b);
  const edges = [];
  for (const f of faces) {
    const n = f.v.length;
    for (let i = 0; i < n; i++) {
      const a = f.v[i], b = f.v[(i + 1) % n];
      const twin = get(b, a);
      if (twin) { twin.count++; continue; }
      const e = { a, b, f, i, count: 1 };
      let m = seen.get(a);
      if (!m) seen.set(a, (m = new Map()));
      m.set(b, e);
      edges.push(e);
    }
  }
  return edges.filter((e) => e.count === 1);
}

function tagFaces(faces, tag) {
  for (const f of faces) if (!f.hasTag(tag)) f.tags = f.tags ? [...f.tags, tag] : [tag];
}

/** Interior angle of face f at corner k (radians). */
function cornerAngle(f, k) {
  const n = f.v.length, p = f.v[k].p;
  _a.subVectors(f.v[(k + n - 1) % n].p, p);
  _b.subVectors(f.v[(k + 1) % n].p, p);
  return _a.angleTo(_b);
}

/**
 * Blender's vertex normals over a face set: face normals weighted by the corner angle. With
 * shell = true also the shell factor (angle-weighted mean of 1 / cos between the vertex normal and
 * each face normal) that keeps offset surfaces at an even distance ("Even Thickness").
 */
function angleNormals(faces, shell = false) {
  const normals = new Map(), fac = new Map(), tot = new Map();
  const fn = new Vector3();
  for (const f of faces) {
    f.normal(fn);
    for (let k = 0; k < f.v.length; k++) {
      let n = normals.get(f.v[k]);
      if (!n) normals.set(f.v[k], (n = new Vector3()));
      n.addScaledVector(fn, cornerAngle(f, k));
    }
  }
  for (const n of normals.values()) n.normalize();
  if (shell) {
    for (const f of faces) {
      f.normal(fn);
      for (let k = 0; k < f.v.length; k++) {
        const v = f.v[k], w = cornerAngle(f, k);
        const c = Math.abs(normals.get(v).dot(fn));
        fac.set(v, (fac.get(v) || 0) + (c < 1e-8 ? 1 : 1 / c) * w);
        tot.set(v, (tot.get(v) || 0) + w);
      }
    }
    for (const [v, s] of fac) fac.set(v, tot.get(v) > 0 ? s / tot.get(v) : 1);
  }
  return { normals, shell: fac };
}

/** Drop an edge record when it carries no mark any more. */
function pruneMark(mesh, d) {
  if (MARKS.every((k) => !d[k])) mesh.edgeData.delete(edgeKey(d.a, d.b));
}

/**
 * Carry edge marks onto duplicated verts (extrude / inset): edges inside the region move to the
 * duplicates; with copyBoundary, region boundary edges are copied too (the copy takes the edge
 * selection), as Blender does.
 */
function carryMarks(mesh, faces, boundary, dup, copyBoundary = true) {
  if (!mesh.edgeData.size) return;
  const bkeys = new Set(boundary.map((e) => edgeKey(e.a, e.b)));
  const done = new Set();
  for (const f of faces) {
    for (let i = 0; i < f.v.length; i++) {
      const a = f.v[i], b = f.v[(i + 1) % f.v.length];
      const key = edgeKey(a, b);
      if (done.has(key)) continue;
      done.add(key);
      const d = mesh.edgeData.get(key);
      const a2 = dup.get(a), b2 = dup.get(b);
      if (!d || !a2 || !b2 || (!copyBoundary && bkeys.has(key))) continue;
      mesh.edgeData.set(edgeKey(a2, b2), { ...d, a: a2, b: b2 });
      if (bkeys.has(key)) { if (d.sel) { d.sel = false; pruneMark(mesh, d); } } else mesh.edgeData.delete(key);
    }
  }
}

/**
 * UV of point p inside a polygon given by positions `pts` and corner UVs `uvs` (barycentric in the
 * triangle of the polygon's triangulation that contains p, or the nearest one).
 */
function polygonUV(pts, uvs, p, normal) {
  const fake = { v: pts.map((q) => ({ p: q })) };
  const tris = triangulateFace(fake, normal);
  const u = new Vector3(Math.abs(normal.x) < 0.9 ? 1 : 0, Math.abs(normal.x) < 0.9 ? 0 : 1, 0).cross(normal).normalize();
  const w = new Vector3().crossVectors(normal, u);
  const P2 = (q) => new Vector2(q.dot(u), q.dot(w));
  const x = P2(p);
  let best = null, bestScore = -Infinity;
  for (const t of tris) {
    const A = P2(pts[t[0]]), B = P2(pts[t[1]]), C = P2(pts[t[2]]);
    const det = (B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y);
    if (Math.abs(det) < 1e-20) continue;
    const l1 = ((B.x - x.x) * (C.y - x.y) - (C.x - x.x) * (B.y - x.y)) / det;
    const l2 = ((C.x - x.x) * (A.y - x.y) - (A.x - x.x) * (C.y - x.y)) / det;
    const l3 = 1 - l1 - l2;
    const score = Math.min(l1, l2, l3);
    if (score > bestScore) { bestScore = score; best = [t, l1, l2, l3]; }
  }
  if (!best) return [...uvs[0]];
  const [t, l1, l2, l3] = best;
  return [0, 1].map((k) => uvs[t[0]][k] * l1 + uvs[t[1]][k] * l2 + uvs[t[2]][k] * l3);
}

/**
 * Extrude the selected faces (Blender: E).
 *   extrude(0.5)                         along the region's average normal (Extrude Region)
 *   extrude({ offset: [0, 1, 0] })       along a vector
 *   extrude({ distance, alongNormals })  every vert along its own normal (Extrude Faces Along
 *                                        Normals = region extrude + Shrink/Fatten)
 *   extrude({ distance, even: true })    along normals with Even Thickness (shell factor)
 *   extrude({ distance, individual })    each face separately along its own normal
 *   extrude({ distance, scale: 0.8 })    scale the cap about its centre afterwards
 * Along-normal extrusion uses Blender's vertex normals of the selected faces (corner-angle
 * weighted). The side walls copy the UVs of the edge they grow from and are tagged 'sides';
 * the caps stay selected; edge marks inside the region move with the cap. Marks on the region
 * outline stay on the bottom edges, unless copyMarks: true (Blender copies them to the cap).
 */
P.extrude = function extrude(opts = {}) {
  if (typeof opts === 'number') opts = { distance: opts };
  const { distance = 0, offset = null, individual = false, scale = null, even = false, copyMarks = false } = opts;
  const alongNormals = !!opts.alongNormals || even;
  this.forget('sides');
  const sel = this.selected();
  if (sel.length === 0) return this;
  const groups = individual ? sel.map((f) => [f]) : [sel];
  for (const group of groups) {
    const boundary = regionBoundary(group);
    const avg = new Vector3();
    for (const f of group) avg.add(f.areaNormal(_a));
    avg.normalize();
    const vn = alongNormals ? angleNormals(group, even) : null;
    const dup = new Map();
    const sides = [];
    for (const e of boundary) {
      const uv = e.f.uv ? [e.f.uv[e.i], e.f.uv[(e.i + 1) % e.f.v.length]] : null;
      const side = e.f.like([e.a, e.b, null, null], uv ? [[...uv[0]], [...uv[1]], [...uv[1]], [...uv[0]]] : null);
      side.sel = false;
      sides.push(side);
    }
    for (const f of group) for (const v of f.v) if (!dup.has(v)) dup.set(v, v.clone());
    carryMarks(this, group, boundary, dup, copyMarks);
    for (const f of group) f.v = f.v.map((v) => dup.get(v));
    sides.forEach((side) => { side.v[2] = dup.get(side.v[1]); side.v[3] = dup.get(side.v[0]); });
    tagFaces(sides, 'sides');
    this.faces.push(...sides);
    const off = offset ? vec3(offset).clone() : null;
    for (const [orig, d] of dup) {
      if (off) d.p.add(off);
      else if (vn) d.p.addScaledVector(vn.normals.get(orig), distance * (even ? vn.shell.get(orig) : 1));
      else d.p.addScaledVector(avg, distance);
    }
    if (scale !== null) scaleVerts([...dup.values()], scale);
  }
  return this;
};

function centroid(verts, target = new Vector3()) {
  target.set(0, 0, 0);
  for (const v of verts) target.add(v.p);
  return target.multiplyScalar(1 / Math.max(1, verts.length));
}

function scaleVerts(verts, s, pivot = null) {
  const sv = vec3(s);
  const c = pivot ? vec3(pivot) : centroid(verts);
  for (const v of verts) v.p.sub(c).multiply(sv).add(c);
}

/**
 * Inset the selected faces (Blender: I / bmesh.ops.inset_region / inset_individual).
 *   inset(0.1) | inset({ thickness, depth, individual, even, outset, boundary })
 * even (default true): keep the ring at an even width (Blender's Offset Even); false moves each
 *   corner by `thickness` along the bisector.
 * depth: move the inner faces along their (Blender) vertex normals afterwards.
 * outset: grow the ring outside the selection instead (the selected faces keep their verts and
 *   the neighbouring faces shrink).
 * boundary (default true): also inset along open mesh edges; false keeps them in place and the
 *   neighbouring corners slide along them.
 * The inner faces stay selected; the new ring is tagged 'sides'. UVs are interpolated.
 */
P.inset = function inset(opts = {}) {
  if (typeof opts === 'number') opts = { thickness: opts };
  const { thickness = 0.1, depth = 0, individual = false, even = true, outset = false, boundary = true } = opts;
  this.forget('sides');
  const sel = this.selected();
  if (sel.length === 0) return this;
  // Directed edge keys -> owning face, to know what lies across each region edge.
  const across = new Map();
  for (const f of this.faces) f.v.forEach((a, i) => across.set(`${a.id}_${f.v[(i + 1) % f.v.length].id}`, f));
  const twin = (e) => across.get(`${e.b.id}_${e.a.id}`) || null;
  if (outset) {
    // Outset = inset the rest of the mesh along the edges it shares with the selection.
    const rest = this.faces.filter((f) => !f.sel);
    insetRegion(this, rest, { thickness, depth: 0, even, include: (e) => !!twin(e)?.sel, sel: false });
    return this;
  }
  const include = boundary ? null : (e) => !!twin(e);
  const groups = individual ? sel.map((f) => [f]) : [sel];
  for (const group of groups) insetRegion(this, group, { thickness, depth, even, include, sel: true });
  return this;
};

function insetRegion(mesh, group, { thickness, depth, even, include, sel }) {
  const all = regionBoundary(group);
  const used = include ? all.filter(include) : all;
  if (!used.length) return;
  const isUsed = new Set(used);
  const inAll = new Map(), outAll = new Map();
  for (const e of all) { outAll.set(e.a, e); inAll.set(e.b, e); }
  const before = new Map(); // original corner positions / UVs of every region face
  for (const f of group) before.set(f, { verts: [...f.v], pts: f.v.map((v) => v.p.clone()), uv: f.uv, n: f.normal(new Vector3()) });
  const depthDirs = new Map();
  if (depth !== 0) {
    const fn = new Vector3();
    // Interior verts use their regular (corner-angle weighted) normal, verts on the region
    // outline the plain mean of the region's face normals around them.
    const inGroup = new Set(group);
    const outline = new Set();
    for (const f of mesh.faces) if (!inGroup.has(f)) for (const v of f.v) outline.add(v);
    for (const f of group) {
      f.normal(fn);
      f.v.forEach((v, k) => {
        let d = depthDirs.get(v);
        if (!d) depthDirs.set(v, (d = { n: new Vector3() }));
        d.n.addScaledVector(fn, outline.has(v) ? 1 : cornerAngle(f, k));
      });
    }
    for (const d of depthDirs.values()) d.n.normalize();
    for (const f of group) {
      f.normal(fn);
      f.v.forEach((v, k) => {
        const d = depthDirs.get(v), w = cornerAngle(f, k), c = Math.abs(d.n.dot(fn));
        d.s = (d.s || 0) + w * (c < 1e-8 ? 1 : 1 / c);
        d.w = (d.w || 0) + w;
      });
    }
    for (const d of depthDirs.values()) d.shell = d.w > 0 ? d.s / d.w : 1;
  }
  const perp = (e) => {
    const d = new Vector3().subVectors(e.b.p, e.a.p).normalize();
    return e.f.normal(new Vector3()).cross(d).normalize(); // inward, in the face plane
  };
  const dup = new Map();
  const verts = new Set();
  for (const e of used) { verts.add(e.a); verts.add(e.b); }
  for (const v of verts) {
    const eIn = inAll.get(v), eOut = outAll.get(v);
    const useIn = eIn && isUsed.has(eIn), useOut = eOut && isUsed.has(eOut);
    const nv = v.clone();
    if (useIn && useOut) {
      const p1 = perp(eIn), p2 = perp(eOut);
      const dir = p1.clone().add(p2);
      if (even) nv.p.addScaledVector(dir, thickness / Math.max(0.2, 1 + p1.dot(p2))); // mitre, clamped for sharp corners
      else nv.p.addScaledVector(dir.normalize(), thickness);
    } else {
      // One inset edge meets an edge that stays: slide along the staying edge (Blender's edge rail).
      const e = useIn ? eIn : eOut, rail = useIn ? eOut : eIn;
      const p = perp(e);
      const other = rail ? (rail.a === v ? rail.b : rail.a) : null;
      const u = other ? new Vector3().subVectors(other.p, v.p).normalize() : p;
      const c = u.dot(p);
      nv.p.addScaledVector(u, thickness / (Math.abs(c) < 1e-6 ? 1 : c));
    }
    dup.set(v, nv);
  }
  const ring = used.map((e) => {
    const side = e.f.like([e.a, e.b, dup.get(e.b), dup.get(e.a)]);
    side.sel = false;
    return side;
  });
  carryMarks(mesh, group, used, dup);
  for (const f of group) f.v = f.v.map((v) => dup.get(v) || v);
  // UVs: moved corners are interpolated inside the original face, the ring takes both.
  const uvAt = (f, p) => { const b = before.get(f); return polygonUV(b.pts, b.uv, p, b.n); };
  ring.forEach((side, k) => {
    const { f: src, i } = used[k];
    const b = before.get(src);
    if (!b.uv) return;
    const n = b.pts.length;
    side.uv = [[...b.uv[i]], [...b.uv[(i + 1) % n]], uvAt(src, side.v[2].p), uvAt(src, side.v[3].p)];
  });
  for (const f of group) {
    const b = before.get(f);
    if (b.uv) f.uv = f.v.map((v, k) => (v === b.verts[k] ? [...b.uv[k]] : uvAt(f, v.p)));
  }
  tagFaces(ring, 'sides');
  if (!sel) for (const f of ring) f.sel = false;
  mesh.faces.push(...ring);
  if (depth !== 0) {
    // Blender: each inner vertex moves along the normal of its original vertex (see above),
    // scaled by the shell factor when even.
    for (const [v, d] of depthDirs) {
      const target = dup.get(v) || v;
      target.p.addScaledVector(d.n, depth * (even ? d.shell : 1));
    }
  }
}

/** Move the selection: moveSel([x,y,z]) or moveSel(x, y, z) (Blender: G). */
P.moveSel = function moveSel(x, y, z) {
  const d = typeof x === 'number' ? new Vector3(x, y ?? 0, z ?? 0) : vec3(x);
  for (const v of this.selectedVerts()) v.p.add(d);
  return this;
};

/** Scale the selection about its centroid or a pivot (Blender: S). */
P.scaleSel = function scaleSel(s, pivot = null) {
  scaleVerts(this.selectedVerts(), s, pivot);
  return this;
};

/** Rotate the selection about its centroid or a pivot (Blender: R). */
P.rotateSel = function rotateSel(axis, angle, pivot = null) {
  const verts = this.selectedVerts();
  const c = pivot ? vec3(pivot).clone() : centroid(verts);
  const q = new Quaternion().setFromAxisAngle(axisVector(axis), angle);
  for (const v of verts) v.p.sub(c).applyQuaternion(q).add(c);
  return this;
};

/** Delete the selected faces (Blender: X > Faces). Marks of vanished edges are dropped. */
P.deleteSel = function deleteSel() {
  this.faces = this.faces.filter((f) => !f.sel);
  pruneEdgeData(this);
  return this;
};

/** Remove edge records whose edge no longer exists. */
function pruneEdgeData(mesh) {
  if (!mesh.edgeData.size) return;
  const live = new Set();
  for (const f of mesh.faces) for (let i = 0; i < f.v.length; i++) live.add(edgeKey(f.v[i], f.v[(i + 1) % f.v.length]));
  for (const key of [...mesh.edgeData.keys()]) if (!live.has(key)) mesh.edgeData.delete(key);
}

/** Copy the edge marks of the edges among `faces` onto their duplicates (vert map `dup`). */
function copyMarks(mesh, faces, dup, target = mesh) {
  if (!mesh.edgeData.size) return;
  for (const f of faces) {
    for (let i = 0; i < f.v.length; i++) {
      const a = f.v[i], b = f.v[(i + 1) % f.v.length];
      const d = mesh.edgeData.get(edgeKey(a, b));
      const a2 = dup.get(a), b2 = dup.get(b);
      if (d && a2 && b2) target.edgeData.set(edgeKey(a2, b2), { ...d, a: a2, b: b2 });
    }
  }
}

/**
 * Duplicate the selected faces as a detached copy (Blender: Shift+D); the copy becomes the
 * selection. Vertex attributes, UVs, tags and edge marks are copied.
 */
P.duplicateSel = function duplicateSel() {
  const dup = new Map();
  const sel = this.selected();
  const copies = [];
  for (const f of sel) {
    const g = f.like(f.v.map((v) => {
      let d = dup.get(v);
      if (!d) dup.set(v, (d = v.clone()));
      return d;
    }), f.uv ? f.uv.map((u) => [...u]) : null);
    g.tags = f.tags ? [...f.tags] : null;
    copies.push(g);
  }
  copyMarks(this, sel, dup);
  for (const f of sel) f.sel = false;
  this.faces.push(...copies);
  return this;
};

/** Split the selected faces into a new PolyMesh (Blender: P > Selection). Edge marks go along. */
P.separate = function separate() {
  const other = new PolyMesh();
  other.materials = this.materials.map((d) => ({ ...d }));
  other.autoSmoothAngle = this.autoSmoothAngle;
  other.name = this.name;
  other.faces = this.selected();
  other.edgeData = new Map(this.edgeData);
  this.faces = this.faces.filter((f) => !f.sel);
  pruneEdgeData(other);
  pruneEdgeData(this);
  return other.clone();
};

/** Face centre: 'mean' (vertex average), 'weighted' (Blender's Median Weighted: by the lengths of
 *  the two edges at each corner) or 'bounds' (bounding-box centre). Returns weights per corner. */
function centerWeights(f, mode) {
  const n = f.v.length;
  if (mode === 'weighted') {
    const len = f.v.map((v, i) => v.p.distanceTo(f.v[(i + 1) % n].p));
    const w = f.v.map((_, i) => len[i] + len[(i + n - 1) % n]);
    const tot = w.reduce((s, x) => s + x, 0);
    return tot > 0 ? w.map((x) => x / tot) : null;
  }
  return null;
}

/**
 * Poke faces (Blender: Poke Faces): replace each selected face with a triangle fan around its
 * centre, optionally pushed along the face normal (spikes, crystals).
 *   poke(offset) | poke({ offset, center: 'mean' | 'weighted' | 'bounds', relative })
 * center 'weighted' is Blender's default (Weighted Median); relative scales the offset by the
 * mean distance from the centre to the corners (Blender's Offset Relative).
 */
P.poke = function poke(opts = 0) {
  if (typeof opts === 'number') opts = { offset: opts };
  const { offset = 0, center = 'mean', relative = false } = opts;
  const out = [];
  for (const f of this.faces) {
    if (!f.sel || f.v.length < 3) { out.push(f); continue; }
    const n = f.v.length;
    const w = centerWeights(f, center);
    const c = mixVerts(f.v, w);
    if (center === 'bounds') {
      const lo = f.v[0].p.clone(), hi = f.v[0].p.clone();
      for (const v of f.v) { lo.min(v.p); hi.max(v.p); }
      c.p.copy(lo.add(hi).multiplyScalar(0.5));
    }
    let d = offset;
    if (relative) { let s = 0; for (const v of f.v) s += v.p.distanceTo(c.p); d *= s / n; }
    if (d) c.p.addScaledVector(f.normal(_a), d);
    let cuv = null;
    if (f.uv) {
      cuv = [0, 0];
      for (let i = 0; i < n; i++) { const k = w ? w[i] : 1 / n; cuv[0] += f.uv[i][0] * k; cuv[1] += f.uv[i][1] * k; }
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const g = f.like([f.v[i], f.v[j], c], f.uv ? [[...f.uv[i]], [...f.uv[j]], [...cuv]] : null);
      g.tags = f.tags ? [...f.tags] : null;
      out.push(g);
    }
  }
  this.faces = out;
  return this;
};

/** Twice the signed area of the 2D triangle (a, b, c). */
const cross2 = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);

/**
 * Blender's "beauty" test (BLI_polyfill_beautify_quad_rotate_calc) for the 2D quad v1..v4 whose
 * current diagonal is v2-v4: negative when the v1-v3 diagonal is better (larger sum of
 * area / perimeter of the two triangles), +Infinity when v1-v3 is unusable.
 */
function beautyCost(v1, v2, v3, v4) {
  const a234 = cross2(v2, v3, v4), a241 = cross2(v2, v4, v1), a123 = cross2(v1, v2, v3), a134 = cross2(v1, v3, v4);
  const eps = 1e-12;
  if ((a123 >= 0) !== (a134 >= 0) || Math.abs(a123) <= eps || Math.abs(a134) <= eps) return Infinity;
  if ((a234 >= 0) !== (a241 >= 0) || Math.abs(a234) <= eps || Math.abs(a241) <= eps) return -Infinity;
  const l12 = v1.distanceTo(v2), l23 = v2.distanceTo(v3), l34 = v3.distanceTo(v4), l41 = v4.distanceTo(v1);
  const l13 = v1.distanceTo(v3), l24 = v2.distanceTo(v4);
  const f24 = Math.abs(a234) / (l23 + l34 + l24) + Math.abs(a241) / (l41 + l12 + l24);
  const f13 = Math.abs(a123) / (l12 + l23 + l13) + Math.abs(a134) / (l34 + l41 + l13);
  return f24 - f13;
}

/** 2D coordinates of a face's corners in its own plane. */
function project2D(f, normal) {
  const n = normal || f.normal(new Vector3());
  const u = new Vector3(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0).cross(n).normalize();
  const w = new Vector3().crossVectors(n, u);
  return f.v.map((v) => new Vector2(v.p.dot(u), v.p.dot(w)));
}

/** Quad split: true = diagonal 0-2, false = 1-3. */
function quadSplit02(f, method) {
  const [p0, p1, p2, p3] = f.v.map((v) => v.p);
  const d02 = p0.distanceToSquared(p2), d13 = p1.distanceToSquared(p3);
  if (method === 'fixed') return true;
  if (method === 'alternate') return false;
  if (method === 'longest') return d02 > d13;
  if (method === 'beauty') {
    // Plane of the quad as Blender builds it: normal of (1,2,3) + (1,3,0) in corner order.
    const n = new Vector3();
    n.add(_a.subVectors(p2, p1).cross(_b.subVectors(p3, p1)));
    n.add(_a.subVectors(p3, p1).cross(_b.subVectors(p0, p1)));
    if (n.lengthSq() < 1e-30) return d02 <= d13;
    const q = project2D(f, n.normalize());
    return beautyCost(q[0], q[1], q[2], q[3]) < 0;
  }
  return d02 <= d13; // 'shortest'
}

/** Improve a triangulation of an n-gon by flipping interior edges with the beauty test. */
function beautify(f, tris) {
  const q = project2D(f);
  for (let pass = 0; pass < 4 * tris.length; pass++) {
    let flipped = false;
    const edges = new Map();
    tris.forEach((t, ti) => {
      for (let k = 0; k < 3; k++) {
        const a = t[k], b = t[(k + 1) % 3];
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        const list = edges.get(key);
        if (list) list.push([ti, k]); else edges.set(key, [[ti, k]]);
      }
    });
    const n = f.v.length;
    for (const [key, list] of edges) {
      if (list.length !== 2) continue;
      const [a, b] = key.split('_').map(Number);
      if ((a + 1) % n === b || (b + 1) % n === a) continue; // polygon boundary
      const [[t1, k1], [t2, k2]] = list;
      const T1 = tris[t1], T2 = tris[t2];
      const e1 = T1[(k1 + 2) % 3], e2 = T2[(k2 + 2) % 3]; // opposite corners
      // Quad e1, T1[k1], e2, T1[k1+1]: current diagonal is T1[k1] - T1[k1+1].
      const s = T1[k1], t = T1[(k1 + 1) % 3];
      if (beautyCost(q[e1], q[s], q[e2], q[t]) < -1e-9) {
        tris[t1] = [e1, s, e2];
        tris[t2] = [e2, t, e1];
        flipped = true;
        break;
      }
    }
    if (!flipped) break;
  }
  return tris;
}

/**
 * Triangulate faces (Blender: Triangulate modifier / Ctrl+T).
 *   triangulate() | triangulate({ quad, ngon, minVertices, sel })
 * quad: 'shortest' (default, Blender SHORT_EDGE) | 'beauty' (Blender's default) | 'fixed' (0-2) |
 *       'alternate' (1-3) | 'longest'.  ngon: 'clip' (ear clipping, default) | 'beauty'.
 * minVertices: only faces with at least this many corners (Blender: Minimum Vertices, 4).
 * sel: only the selected faces (edit-mode Ctrl+T).
 */
P.triangulate = function triangulate(opts = {}) {
  const { quad = 'shortest', ngon = 'clip', minVertices = 4, sel = false } = opts;
  const out = [];
  for (const f of this.faces) {
    if (f.v.length === 3 || f.v.length < minVertices || (sel && !f.sel)) { out.push(f); continue; }
    let tris;
    if (f.v.length === 4) tris = quadSplit02(f, quad) ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]];
    else {
      tris = triangulateFace(f);
      if (ngon === 'beauty') tris = beautify(f, tris);
    }
    for (const t of tris) {
      const g = f.like(t.map((i) => f.v[i]), f.uv ? t.map((i) => [...f.uv[i]]) : null);
      g.tags = f.tags ? [...f.tags] : null;
      out.push(g);
    }
  }
  this.faces = out;
  return this;
};

/**
 * Merge vertices closer than `distance` (Blender: Merge by Distance / Weld modifier).
 *   weld(1e-4) | weld(distance, { mode: 'all' | 'connected', sel, keep: 'first' | 'mean' })
 * mode 'connected' only merges verts joined by an edge (Weld modifier: Connected).
 * sel: only the verts of the selected faces.
 * keep: which position the merged vertex gets - 'first' (default: the first vertex in mesh order
 *   survives, like Merge by Distance which keeps one vertex of each cluster - Blender picks it in
 *   kd-tree order) or 'mean' (the cluster average with averaged attributes, like the Weld modifier).
 * Degenerate faces and faces that become copies of another face are removed; edge marks stay on
 * the merged edges.
 */
P.weld = function weld(distance = 1e-4, { mode = 'all', sel = false, keep = 'first' } = {}) {
  const center = keep;
  const inv = 1 / distance;
  const cells = new Map();
  const rep = new Map();
  const d2 = distance * distance;
  let candidates = sel ? new Set(this.selectedVerts()) : null;
  let neighbours = null;
  if (mode === 'connected') {
    neighbours = new Map();
    for (const f of this.faces) {
      for (let i = 0; i < f.v.length; i++) {
        const a = f.v[i], b = f.v[(i + 1) % f.v.length];
        if (!neighbours.has(a)) neighbours.set(a, new Set());
        if (!neighbours.has(b)) neighbours.set(b, new Set());
        neighbours.get(a).add(b); neighbours.get(b).add(a);
      }
    }
  }
  const all = this.verts();
  for (const v of all) {
    if (candidates && !candidates.has(v)) continue;
    let found = null;    if (neighbours) {
      for (const o of neighbours.get(v)) {
        if (o === v || o.i > v.i || (candidates && !candidates.has(o))) continue;
        const r = rep.get(o) || o;
        if (o.p.distanceToSquared(v.p) <= d2) { found = r; break; }
      }
    } else {
      const cx = Math.floor(v.p.x * inv), cy = Math.floor(v.p.y * inv), cz = Math.floor(v.p.z * inv);
      search:
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            const list = cells.get(`${cx + dx},${cy + dy},${cz + dz}`);
            if (!list) continue;
            for (const o of list) if (o.p.distanceToSquared(v.p) <= d2) { found = o; break search; }
          }
        }
      }
    }
    if (found) rep.set(v, found);
    else if (!neighbours) {
      const key = `${Math.floor(v.p.x * inv)},${Math.floor(v.p.y * inv)},${Math.floor(v.p.z * inv)}`;
      const list = cells.get(key);
      if (list) list.push(v); else cells.set(key, [v]);
    }
  }
  if (center === 'mean' && rep.size) {
    const groups = new Map();
    for (const [v, r] of rep) { if (!groups.has(r)) groups.set(r, [r]); groups.get(r).push(v); }
    for (const [r, list] of groups) {
      const m = mixVerts(list);
      r.p.copy(m.p); r.col = m.col; r.wind = m.wind; r.g = m.g;
    }
  }
  const out = [];
  const seen = new Set();
  if (rep.size) for (const f of this.faces) if (!f.v.some((x) => rep.has(x))) seen.add(f.v.map((x) => x.id).sort((p, q) => p - q).join(','));
  for (const f of this.faces) {
    const v = [], uv = f.uv ? [] : null;
    for (let i = 0; i < f.v.length; i++) {
      const r = rep.get(f.v[i]) || f.v[i];
      if (v.length && (v[v.length - 1] === r)) continue;
      v.push(r);
      if (uv) uv.push(f.uv[i]);
    }
    while (v.length > 1 && v[0] === v[v.length - 1]) { v.pop(); if (uv) uv.pop(); }
    if (new Set(v).size < 3) continue;
    if (rep.size && f.v.some((x) => rep.has(x))) {
      // A face that became a copy of an existing one (same verts) is removed, as in Blender.
      const key = v.map((x) => x.id).sort((p, q) => p - q).join(',');
      if (seen.has(key)) continue;
      seen.add(key);
    }
    f.v = v;
    f.uv = uv;
    out.push(f);
  }
  this.faces = out;
  if (rep.size && this.edgeData.size) { // keep edge marks on merged vertices
    const data = [...this.edgeData.values()];
    this.edgeData.clear();
    for (const d of data) {
      const a = rep.get(d.a) || d.a, b = rep.get(d.b) || d.b;
      if (a !== b) Object.assign(this.edgeInfo(a, b, true), d, { a, b });
    }
  }
  return this;
};

/**
 * Bisect: cut the mesh with a plane (Blender: Mesh > Bisect).
 *   bisect({ point: [0, 1, 0], normal: [0, 1, 0], clear: 'above', fill: true })
 * clear: 'above' removes the side the normal points to, 'below' the other side,
 *        null only cuts new edges.  fill caps the opening with an n-gon.
 * Great for chiselled rock facets and broken ruins.
 */
P.bisect = function bisect({ point = [0, 0, 0], normal = [0, 1, 0], clear = 'above', fill = true, eps = 1e-6 } = {}) {
  const n = vec3(normal).clone().normalize();
  const w = n.dot(vec3(point));
  const verts = this.verts();
  const dist = new Map();
  for (const v of verts) {
    const d = n.dot(v.p) - w;
    dist.set(v, Math.abs(d) < eps ? 0 : d);
  }
  const cuts = new Map(); // Vert -> Map<Vert, Vert>
  const cutVert = (a, b) => {
    const [lo, hi] = a.i < b.i ? [a, b] : [b, a];
    let m = cuts.get(lo);
    if (!m) cuts.set(lo, (m = new Map()));
    let c = m.get(hi);
    if (!c) {
      const da = dist.get(lo), db = dist.get(hi);
      const t = da / (da - db);
      c = mixVerts([lo, hi], [1 - t, t]);
      dist.set(c, 0);
      m.set(hi, c);
      const d = this.edgeData.get(edgeKey(lo, hi));
      if (d) { // both halves of a cut edge keep its marks
        this.edgeData.set(edgeKey(lo, c), { ...d, a: lo, b: c });
        this.edgeData.set(edgeKey(c, hi), { ...d, a: c, b: hi });
      }
    }
    return c;
  };
  const out = [];
  for (const f of this.faces) {
    const ds = f.v.map((v) => dist.get(v));
    const hasPos = ds.some((d) => d > 0), hasNeg = ds.some((d) => d < 0);
    if (!(hasPos && hasNeg)) {
      const side = hasPos ? 'above' : hasNeg ? 'below' : null;
      if (side === null || side !== clear) out.push(f);
      continue;
    }
    const front = [], back = [], fuv = f.uv ? [] : null, buv = f.uv ? [] : null;
    const m = f.v.length;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      const a = f.v[i], b = f.v[j], da = ds[i], db = ds[j];
      if (da >= 0) { front.push(a); if (fuv) fuv.push(f.uv[i]); }
      if (da <= 0) { back.push(a); if (buv) buv.push(f.uv[i]); }
      if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
        const c = cutVert(a, b);
        const t = da / (da - db);
        const uv = f.uv ? [f.uv[i][0] + (f.uv[j][0] - f.uv[i][0]) * t, f.uv[i][1] + (f.uv[j][1] - f.uv[i][1]) * t] : null;
        front.push(c); back.push(c);
        if (fuv) { fuv.push(uv); buv.push(uv); }
      }
    }
    if (clear !== 'above' && front.length >= 3) out.push(f.like(front, fuv));
    if (clear !== 'below' && back.length >= 3) out.push(f.like(back, buv));
  }
  this.faces = out;
  pruneEdgeData(this);
  if (fill && clear) {
    // Chain the open edges lying on the plane into loops and cap them.
    this.verts();
    const next = new Map();
    let template = null;
    for (const e of this.edges().values()) {
      if (e.faces.length !== 1) continue;
      const { f, i } = e.faces[0];
      const a = f.v[i], b = f.v[(i + 1) % f.v.length];
      if (dist.get(a) !== 0 || dist.get(b) !== 0) continue;
      next.set(b, a); // the cap runs against the neighbouring face
      template = template || f;
    }
    const used = new Set();
    for (const start of next.keys()) {
      if (used.has(start)) continue;
      const loop = [];
      let cur = start;
      while (cur && !used.has(cur)) { used.add(cur); loop.push(cur); cur = next.get(cur); }
      if (cur === start && loop.length >= 3) {
        const cap = template.like(loop);
        cap.sel = true;
        tagFaces([cap], 'cap');
        out.push(cap);
      }
    }
  }
  return this;
};

/**
 * Assign a material to the whole mesh, or to the selection with { sel: true }.
 * `desc` is a material descriptor (see render/materials.js), e.g. { color: '#7a5', wind: 1 }.
 */
P.material = function material(desc, { sel = false } = {}) {
  const hit = (f) => !sel || f.sel;
  let slot;
  const key = JSON.stringify(desc);
  const defaultFree = JSON.stringify(this.materials[0]) === '{}' && this.faces.every((f) => f.mat !== 0 || hit(f));
  if (defaultFree && !this.materials.some((d) => JSON.stringify(d) === key)) {
    this.materials[0] = { ...desc };
    slot = 0;
  } else slot = this.materialSlot(desc);
  for (const f of this.faces) if (hit(f)) f.mat = slot;
  return this;
};

/** Flat per-face colour (overrides vertex colours); selection only with { sel: true }. */
P.faceColor = function faceColor(c, { sel = false } = {}) {
  const col = toColor(c).clone();
  for (const f of this.faces) if (!sel || f.sel) f.col = col;
  return this;
};

/** Per-face colour from a function (face, index) => color - e.g. random facet tints. */
P.faceColorBy = function faceColorBy(fn, { sel = false } = {}) {
  this.faces.forEach((f, i) => { if (!sel || f.sel) f.col = toColor(fn(f, i)).clone(); });
  return this;
};

export { regionBoundary, centroid, scaleVerts, angleNormals, cornerAngle, polygonUV, pruneEdgeData, copyMarks, Face, Vert, Matrix4 };
