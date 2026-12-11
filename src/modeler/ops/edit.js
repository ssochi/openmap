// Edit-mode operators (Blender: Mesh > Extrude / Inset / Bevel / Poke ...).
// They act on the current face selection and leave the affected faces selected.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { Face, PolyMesh, Vert, mixVerts, triangulateFace } from '../PolyMesh.js';
import { axisVector, color as toColor, vec3 } from '../math.js';

const P = PolyMesh.prototype;
const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();

/** Directed boundary edges of a face set: edges used by exactly one face of the set. */
function regionBoundary(faces) {
  const seen = new Map(); // Vert -> Map<Vert, {a,b,f,count}>
  const get = (a, b) => {
    let m = seen.get(a);
    if (!m) seen.set(a, (m = new Map()));
    return m.get(b);
  };
  const edges = [];
  for (const f of faces) {
    const n = f.v.length;
    for (let i = 0; i < n; i++) {
      const a = f.v[i], b = f.v[(i + 1) % n];
      const twin = get(b, a);
      if (twin) { twin.count++; continue; }
      const e = { a, b, f, count: 1 };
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

/**
 * Extrude the selected faces (Blender: E).
 *   extrude(0.5)                         along the region's average normal
 *   extrude({ offset: [0, 1, 0] })       along a vector
 *   extrude({ distance, alongNormals })  every vert along its own normal (even shell)
 *   extrude({ distance, individual })    each face separately along its own normal
 *   extrude({ distance, scale: 0.8 })    scale the cap about its centre afterwards
 * Afterwards the caps stay selected and the new side walls are tagged 'sides'.
 */
P.extrude = function extrude(opts = {}) {
  if (typeof opts === 'number') opts = { distance: opts };
  const { distance = 0, offset = null, alongNormals = false, individual = false, scale = null } = opts;
  this.forget('sides');
  const sel = this.selected();
  if (sel.length === 0) return this;
  const groups = individual ? sel.map((f) => [f]) : [sel];
  for (const group of groups) {
    const boundary = regionBoundary(group);
    const dup = new Map();
    // Normals before any topology change.
    const avg = new Vector3();
    const vn = new Map();
    for (const f of group) {
      f.areaNormal(_a);
      avg.add(_a);
      if (alongNormals) for (const v of f.v) vn.set(v, (vn.get(v) || new Vector3()).add(_a));
    }
    avg.normalize();
    for (const f of group) {
      f.v = f.v.map((v) => {
        let d = dup.get(v);
        if (!d) dup.set(v, (d = v.clone()));
        return d;
      });
    }
    const sides = [];
    for (const e of boundary) {
      const side = e.f.like([e.a, e.b, dup.get(e.b), dup.get(e.a)]);
      side.sel = false;
      sides.push(side);
    }
    tagFaces(sides, 'sides');
    this.faces.push(...sides);
    for (const [orig, d] of dup) {
      if (offset) d.p.add(vec3(offset));
      else if (alongNormals) d.p.addScaledVector(vn.get(orig).normalize(), distance);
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
 * Inset the selected faces (Blender: I).
 *   inset(0.1) | inset({ thickness, depth, individual })
 * The inner faces stay selected; the new ring is tagged 'sides'.
 */
P.inset = function inset(opts = {}) {
  if (typeof opts === 'number') opts = { thickness: opts };
  const { thickness = 0.1, depth = 0, individual = false } = opts;
  this.forget('sides');
  const sel = this.selected();
  if (sel.length === 0) return this;
  const groups = individual ? sel.map((f) => [f]) : [sel];
  for (const group of groups) {
    const boundary = regionBoundary(group);
    const incoming = new Map(), outgoing = new Map();
    for (const e of boundary) { outgoing.set(e.a, e); incoming.set(e.b, e); }
    const dup = new Map();
    const avg = new Vector3();
    for (const f of group) avg.add(f.areaNormal(_a));
    avg.normalize();
    for (const [v, eOut] of outgoing) {
      const eIn = incoming.get(v);
      if (!eIn) continue;
      // Inward perpendiculars of the two boundary edges, each in its own face plane.
      const d1 = _a.subVectors(eIn.b.p, eIn.a.p).normalize();
      const p1 = eIn.f.normal(new Vector3()).cross(d1).normalize();
      const d2 = _b.subVectors(eOut.b.p, eOut.a.p).normalize();
      const p2 = eOut.f.normal(new Vector3()).cross(d2).normalize();
      const k = thickness / Math.max(0.2, 1 + p1.dot(p2)); // mitre, clamped for sharp corners
      const nv = v.clone();
      nv.p.addScaledVector(p1.add(p2), k);
      dup.set(v, nv);
    }
    const ring = [];
    for (const e of boundary) {
      const a2 = dup.get(e.a), b2 = dup.get(e.b);
      if (!a2 || !b2) continue;
      const side = e.f.like([e.a, e.b, b2, a2]);
      side.sel = false;
      ring.push(side);
    }
    for (const f of group) f.v = f.v.map((v) => dup.get(v) || v);
    tagFaces(ring, 'sides');
    this.faces.push(...ring);
    if (depth !== 0) {
      const inner = new Set();
      for (const f of group) for (const v of f.v) inner.add(v);
      for (const v of inner) v.p.addScaledVector(avg, depth);
    }
  }
  return this;
};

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

/** Delete the selected faces (Blender: X > Faces). */
P.deleteSel = function deleteSel() {
  this.faces = this.faces.filter((f) => !f.sel);
  return this;
};

/** Duplicate the selected faces as a detached copy; the copy becomes the selection. */
P.duplicateSel = function duplicateSel() {
  const dup = new Map();
  const copies = [];
  for (const f of this.selected()) {
    const g = f.like(f.v.map((v) => {
      let d = dup.get(v);
      if (!d) dup.set(v, (d = v.clone()));
      return d;
    }), f.uv ? f.uv.map((u) => [...u]) : null);
    f.sel = false;
    copies.push(g);
  }
  this.faces.push(...copies);
  return this;
};

/** Split the selected faces into a new PolyMesh (Blender: P > Selection). */
P.separate = function separate() {
  const other = new PolyMesh();
  other.materials = this.materials.map((d) => ({ ...d }));
  other.autoSmoothAngle = this.autoSmoothAngle;
  other.faces = this.selected();
  this.faces = this.faces.filter((f) => !f.sel);
  return other.clone();
};

/**
 * Poke faces: replace each selected face with a triangle fan around its centre
 * (optionally pushed along the normal - handy for spikes and crystals).
 */
P.poke = function poke(offset = 0) {
  const out = [];
  for (const f of this.faces) {
    if (!f.sel || f.v.length < 3) { out.push(f); continue; }
    const c = mixVerts(f.v);
    if (offset) c.p.addScaledVector(f.normal(_a), offset);
    const n = f.v.length;
    let cuv = null;
    if (f.uv) {
      cuv = [0, 0];
      for (const u of f.uv) { cuv[0] += u[0] / n; cuv[1] += u[1] / n; }
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      out.push(f.like([f.v[i], f.v[j], c], f.uv ? [f.uv[i], f.uv[j], cuv] : null));
    }
  }
  this.faces = out;
  return this;
};

/** Triangulate all faces (Blender: Triangulate modifier). */
P.triangulate = function triangulate() {
  const out = [];
  for (const f of this.faces) {
    if (f.v.length === 3) { out.push(f); continue; }
    for (const t of triangulateFace(f)) {
      out.push(f.like(t.map((i) => f.v[i]), f.uv ? t.map((i) => f.uv[i]) : null));
    }
  }
  this.faces = out;
  return this;
};

/**
 * Merge vertices closer than `distance` (Blender: Merge by Distance / Weld).
 * Degenerate faces are removed.
 */
P.weld = function weld(distance = 1e-4) {
  const inv = 1 / distance;
  const cells = new Map();
  const rep = new Map();
  const d2 = distance * distance;
  for (const v of this.verts()) {
    const cx = Math.floor(v.p.x * inv), cy = Math.floor(v.p.y * inv), cz = Math.floor(v.p.z * inv);
    let found = null;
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
    if (found) rep.set(v, found);
    else {
      const key = `${cx},${cy},${cz}`;
      const list = cells.get(key);
      if (list) list.push(v); else cells.set(key, [v]);
    }
  }
  const out = [];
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
    f.v = v;
    f.uv = uv;
    out.push(f);
  }
  this.faces = out;
  return this;
};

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

export { regionBoundary, centroid, scaleVerts, Face, Vert, Matrix4 };
