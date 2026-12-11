// Mesh topology / edit-mode tools (Blender: Select Edge Loop / Ring / Linked / Shortest Path,
// Loop Cut, Subdivide, Dissolve, Limited Dissolve, Tris to Quads, Fill, Fill Holes, Grid Fill,
// Bridge Edge Loops, Recalculate Normals, Separate by Loose Parts, Collapse, Merge, Edge Split,
// Connect Vertex Path, Symmetrize, Spin).
//
// Edge selections live in mesh.edgeData[..].sel (see ops/edges.js). Vertex arguments accept a
// Vert or a position [x, y, z] (the nearest vertex is used). New vertices are made with mixVerts
// so every vertex attribute is interpolated; new faces with face.like so material / smoothing /
// colour / selection / tags carry over; face UVs are interpolated.
//
// SPDX-License-Identifier: GPL-3.0-or-later
// Parts of this file are a JavaScript re-implementation that follows the algorithms of Blender
// (https://www.blender.org, Copyright Blender Authors, GPL-2.0-or-later).
import { Quaternion, Vector3 } from 'three';
import { PolyMesh, edgeKey, mixVerts } from '../PolyMesh.js';
import { axisVector, vec3 } from '../math.js';

const P = PolyMesh.prototype;
const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const DEG = Math.PI / 180;

// ======================================================================== helpers

/** Edge / vertex adjacency of a face list, keyed by edgeKey. */
function topo(faces) {
  const E = new Map(); // key -> { a, b, key, faces: [{ f, i }] }
  const VE = new Map(); // Vert -> edge records
  const VF = new Map(); // Vert -> Face[]
  for (const f of faces) {
    const n = f.v.length;
    for (let i = 0; i < n; i++) {
      const a = f.v[i], b = f.v[(i + 1) % n];
      const key = edgeKey(a, b);
      let e = E.get(key);
      if (!e) {
        E.set(key, (e = { a, b, key, faces: [] }));
        for (const v of [a, b]) { const l = VE.get(v); if (l) l.push(e); else VE.set(v, [e]); }
      }
      e.faces.push({ f, i });
      const l = VF.get(a);
      if (l) l.push(f); else VF.set(a, [f]);
    }
  }
  return { E, VE, VF, edge: (a, b) => E.get(edgeKey(a, b)) };
}

const other = (e, v) => (e.a === v ? e.b : e.a);
const lerpUV = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
const isVec = (x) => Array.isArray(x) || (x && x.isVector3);

/** A Vert of the mesh from a Vert or a position (nearest vertex). */
function resolveVert(mesh, x, verts = null) {
  if (x && x.p && x.id !== undefined) return x;
  if (!isVec(x)) throw new Error('expected a Vert or a position [x, y, z]');
  const p = vec3(x);
  let best = null, bd = Infinity;
  for (const v of verts || mesh.verts()) {
    const d = v.p.distanceToSquared(p);
    if (d < bd) { bd = d; best = v; }
  }
  return best;
}

/** Edge [a, b] pairs from an argument: [[a, b], ...] | {a, b} records | selectEdges() selector. */
function edgePairs(mesh, what) {
  if (Array.isArray(what) && what.length && (Array.isArray(what[0]) || what[0]?.a)) {
    const verts = mesh.verts();
    return what.map((e) => (Array.isArray(e) ? [resolveVert(mesh, e[0], verts), resolveVert(mesh, e[1], verts)] : [e.a, e.b]));
  }
  if (what === undefined || what === null || what === 'selected') {
    const live = topo(mesh.faces).E;
    const out = [];
    for (const d of mesh.edgeData.values()) if (d.sel && live.has(edgeKey(d.a, d.b))) out.push([d.a, d.b]);
    return out;
  }
  // Reuse selectEdges' selector parsing, then restore the edge selection.
  const saved = [...mesh.edgeData.values()].filter((d) => d.sel).map((d) => [d.a, d.b]);
  mesh.selectEdges(what);
  const out = mesh.selectedEdges().map((e) => [e.a, e.b]);
  mesh.selectNoEdges();
  for (const [a, b] of saved) mesh.edgeInfo(a, b, true).sel = true;
  return out;
}

/** Selected edges, or when none are selected the edges of the selected faces. */
function edgesOrFaceEdges(mesh, what) {
  if (what !== undefined) return edgePairs(mesh, what);
  const sel = edgePairs(mesh);
  if (sel.length) return sel;
  const seen = new Map();
  for (const f of mesh.faces) {
    if (!f.sel) continue;
    for (let i = 0; i < f.v.length; i++) {
      const a = f.v[i], b = f.v[(i + 1) % f.v.length];
      const k = edgeKey(a, b);
      if (!seen.has(k)) seen.set(k, [a, b]);
    }
  }
  return [...seen.values()];
}

/**
 * Vertices from an argument: Vert[] / positions | (p, vert) => bool | { box } | undefined
 * (undefined: the verts of the selected edges, or when none, of the selected faces).
 */
function pickVerts(mesh, what) {
  const verts = mesh.verts();
  if (Array.isArray(what)) return [...new Set(what.map((x) => resolveVert(mesh, x, verts)))];
  if (typeof what === 'function') return verts.filter((v) => what(v.p, v));
  if (what && what.box) {
    const [lo, hi] = what.box;
    return verts.filter((v) => v.p.x >= lo[0] && v.p.x <= hi[0] && v.p.y >= lo[1] && v.p.y <= hi[1] && v.p.z >= lo[2] && v.p.z <= hi[2]);
  }
  const pairs = edgePairs(mesh);
  if (pairs.length) return [...new Set(pairs.flat())];
  return mesh.selectedVerts();
}

function setEdgeSel(mesh, pairs, add) {
  if (!add) mesh.selectNoEdges();
  for (const [a, b] of pairs) mesh.edgeInfo(a, b, true).sel = true;
  return mesh;
}

/** Drop edge records whose edge no longer exists. */
function pruneEdgeData(mesh) {
  if (!mesh.edgeData.size) return;
  const live = topo(mesh.faces).E;
  for (const k of [...mesh.edgeData.keys()]) if (!live.has(k)) mesh.edgeData.delete(k);
}

/** Move edge records after vertices were replaced (old Vert -> new Vert). */
function remapEdgeData(mesh, rep) {
  if (!mesh.edgeData.size || !rep.size) return;
  const data = [...mesh.edgeData.values()];
  mesh.edgeData.clear();
  for (const d of data) {
    const a = rep.get(d.a) || d.a, b = rep.get(d.b) || d.b;
    if (a !== b) Object.assign(mesh.edgeInfo(a, b, true), d, { a, b });
  }
  pruneEdgeData(mesh);
}

/** Copy edge records onto split copies of vertices (copy Vert -> original Vert). */
function copyEdgeDataToSplits(mesh, orig) {
  if (!mesh.edgeData.size || !orig.size) return;
  const old = new Map(mesh.edgeData);
  for (const f of mesh.faces) {
    const n = f.v.length;
    for (let i = 0; i < n; i++) {
      const a = f.v[i], b = f.v[(i + 1) % n];
      const oa = orig.get(a) || a, ob = orig.get(b) || b;
      if (oa === a && ob === b) continue;
      const d = old.get(edgeKey(oa, ob));
      if (d) mesh.edgeData.set(edgeKey(a, b), { ...d, a, b });
    }
  }
  pruneEdgeData(mesh);
}

/** Split edge a-b's record over a chain of sub-edges [a, v1, ..., b]. */
function inheritEdge(mesh, chain) {
  const a = chain[0], b = chain[chain.length - 1];
  const d = mesh.edgeData.get(edgeKey(a, b));
  if (!d) return;
  mesh.edgeData.delete(edgeKey(a, b));
  for (let i = 0; i + 1 < chain.length; i++) {
    const x = chain[i], y = chain[i + 1];
    mesh.edgeData.set(edgeKey(x, y), { ...d, a: x, b: y });
  }
}

function newFaceUv(corners) {
  return corners.every((c) => c.uv) ? corners.map((c) => [c.uv[0], c.uv[1]]) : null;
}

/**
 * Merge a set of faces into one polygon: the region's boundary as one simple loop.
 * Returns { verts, uvs } (face winding preserved) or null when the region has holes,
 * touches itself at a vertex or is not consistently wound.
 */
function mergeRegion(faces) {
  const count = new Map();
  for (const f of faces) {
    const n = f.v.length;
    for (let i = 0; i < n; i++) {
      const k = edgeKey(f.v[i], f.v[(i + 1) % n]);
      count.set(k, (count.get(k) || 0) + 1);
    }
  }
  const next = new Map();
  let total = 0;
  for (const f of faces) {
    const n = f.v.length;
    for (let i = 0; i < n; i++) {
      const a = f.v[i], b = f.v[(i + 1) % n];
      const c = count.get(edgeKey(a, b));
      if (c > 2) return null;
      if (c !== 1) continue;
      if (next.has(a)) return null;
      next.set(a, { b, uv: f.uv ? f.uv[i] : null });
      total++;
    }
  }
  if (total < 3) return null;
  const start = next.keys().next().value;
  const verts = [], uvs = [];
  let cur = start;
  do {
    const s = next.get(cur);
    if (!s) return null;
    verts.push(cur);
    uvs.push(s.uv);
    cur = s.b;
    if (verts.length > total) return null;
  } while (cur !== start);
  if (verts.length !== total) return null;
  return { verts, uvs: uvs.every((u) => u) ? uvs.map((u) => [u[0], u[1]]) : null };
}

/** Number of distinct edges at v (in the given faces). */
function valence(v, faces) {
  const nb = new Set();
  for (const f of faces) {
    const n = f.v.length;
    for (let i = 0; i < n; i++) {
      if (f.v[i] !== v) continue;
      nb.add(f.v[(i + 1) % n]);
      nb.add(f.v[(i + n - 1) % n]);
    }
  }
  return nb.size;
}

/** Remove a vertex from the faces that use it (when each keeps >= 3 corners). */
function removeVertFromFaces(v, faces) {
  if (faces.some((f) => f.v.length - f.v.filter((x) => x === v).length < 3)) return false;
  for (const f of faces) {
    const keep = f.v.map((x) => x !== v);
    if (f.uv) f.uv = f.uv.filter((_, i) => keep[i]);
    f.v = f.v.filter((_, i) => keep[i]);
  }
  return true;
}

/** Angle-weighted vertex normals (like BMesh vertex normals). */
function angleNormals(faces) {
  const out = new Map();
  for (const f of faces) {
    const fn = f.normal(new Vector3());
    const n = f.v.length;
    for (let i = 0; i < n; i++) {
      const v = f.v[i];
      _a.subVectors(f.v[(i + n - 1) % n].p, v.p).normalize();
      _b.subVectors(f.v[(i + 1) % n].p, v.p).normalize();
      const ang = Math.acos(Math.max(-1, Math.min(1, _a.dot(_b))));
      let s = out.get(v);
      if (!s) out.set(v, (s = new Vector3()));
      s.addScaledVector(fn, ang);
    }
  }
  for (const s of out.values()) s.normalize();
  return out;
}

class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(k, x) {
    const a = this.a;
    a.push([k, x]);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

function unionFind(n) {
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  return { parent, find, union: (i, j) => { i = find(i); j = find(j); if (i !== j) parent[i] = j; return j; } };
}

/** Chain undirected edges into paths / loops: [{ verts, closed }]. */
function chainEdges(pairs) {
  const adj = new Map();
  const add = (a, b) => { const l = adj.get(a); if (l) l.push(b); else adj.set(a, [b]); };
  for (const [a, b] of pairs) { add(a, b); add(b, a); }
  const used = new Set();
  const out = [];
  const walk = (start) => {
    const verts = [start];
    let prev = null, cur = start;
    for (;;) {
      const nxt = (adj.get(cur) || []).find((x) => x !== prev && !used.has(edgeKey(cur, x)));
      if (!nxt) break;
      used.add(edgeKey(cur, nxt));
      if (nxt === start) return { verts, closed: true };
      verts.push(nxt);
      prev = cur;
      cur = nxt;
    }
    return { verts, closed: false };
  };
  // Open chains first (start at their ends), then loops.
  for (const [v, l] of adj) if (l.length === 1 && !used.has(edgeKey(v, l[0]))) out.push(walk(v));
  for (const [v, l] of adj) if (l.some((x) => !used.has(edgeKey(v, x)))) out.push(walk(v));
  return out;
}

// ==================================================================== selection

/** Next edge of an edge loop leaving vertex v through edge e (or null). */
function loopStep(T, e, v) {
  const edges = T.VE.get(v) || [];
  if (e.faces.length === 1) { // boundary loop: follow the boundary
    const nb = edges.filter((x) => x !== e && x.faces.length === 1);
    return nb.length === 1 ? nb[0] : null;
  }
  if (edges.length !== 4 || edges.some((x) => x.faces.length !== 2)) return null;
  const fs = new Set(e.faces.map((x) => x.f));
  const nb = edges.filter((x) => x !== e && !x.faces.some((y) => fs.has(y.f)));
  return nb.length === 1 ? nb[0] : null;
}

function walkLoop(T, seed) {
  const out = [seed];
  const seen = new Set([seed]);
  for (const start of [seed.b, seed.a]) {
    let e = seed, v = start;
    for (;;) {
      const n = loopStep(T, e, v);
      if (!n || seen.has(n)) break;
      seen.add(n);
      out.push(n);
      v = other(n, v);
      e = n;
    }
  }
  return out;
}

/** Edges of a ring, oriented: [{ e, a, b }] where a/b follow the seed's direction across quads. */
function walkRing(T, seed, a0 = seed.a) {
  const b0 = other(seed, a0);
  const out = [{ e: seed, a: a0, b: b0 }];
  const seen = new Set([seed]);
  for (const side of [0, 1]) {
    let cur = { e: seed, a: a0, b: b0 };
    let via = seed.faces[side]?.f;
    while (via) {
      if (via.v.length !== 4) break;
      const n = via.v.length;
      const ia = via.v.indexOf(cur.a), ib = via.v.indexOf(cur.b);
      // a's other neighbour and b's other neighbour in the quad
      const a2 = via.v[(ia + 1) % n] === cur.b ? via.v[(ia + n - 1) % n] : via.v[(ia + 1) % n];
      const b2 = via.v[(ib + 1) % n] === cur.a ? via.v[(ib + n - 1) % n] : via.v[(ib + 1) % n];
      const e2 = T.edge(a2, b2);
      if (!e2 || seen.has(e2)) break;
      seen.add(e2);
      cur = { e: e2, a: a2, b: b2 };
      out.push(cur);
      const nf = e2.faces.find((x) => x.f !== via);
      via = e2.faces.length === 2 ? nf?.f : null;
    }
  }
  return out;
}

/** Seed edges from (a, b) | (edgeRecord) | ({ from: selector }) | () = the selected edges. */
function seedEdges(mesh, T, args) {
  let opts = {};
  if (args.length && args[args.length - 1] && typeof args[args.length - 1] === 'object' &&
    !isVec(args[args.length - 1]) && !args[args.length - 1].p && !args[args.length - 1].a && !args[args.length - 1].from) {
    opts = args[args.length - 1];
    args = args.slice(0, -1);
  }
  let pairs;
  if (args.length >= 2) pairs = [[resolveVert(mesh, args[0]), resolveVert(mesh, args[1])]];
  else if (args.length === 1 && args[0].from !== undefined) pairs = edgePairs(mesh, args[0].from);
  else if (args.length === 1 && args[0].a) pairs = [[args[0].a, args[0].b]];
  else pairs = edgePairs(mesh);
  const edges = [];
  for (const [a, b] of pairs) {
    const e = T.edge(a, b);
    if (e) edges.push({ e, a });
  }
  return { edges, add: !!opts.add };
}

/**
 * Select edge loops (Blender: Alt+click). Through quads the loop continues across valence-4
 * vertices; a boundary edge selects its boundary loop.
 *   selectEdgeLoop(a, b)                 a, b: Vert or [x,y,z] (nearest vertex)
 *   selectEdgeLoop(edgeRecord)           { a, b } from edgeList() / selectedEdges()
 *   selectEdgeLoop({ from: selector })   every edge matched by a selectEdges() selector seeds a loop
 *   selectEdgeLoop()                     loops through the currently selected edges
 * Pass { add: true } as the last argument to extend the edge selection.
 */
P.selectEdgeLoop = function selectEdgeLoop(...args) {
  const T = topo(this.faces);
  const { edges, add } = seedEdges(this, T, args);
  const pairs = [];
  for (const { e } of edges) for (const x of walkLoop(T, e)) pairs.push([x.a, x.b]);
  return setEdgeSel(this, pairs, add);
};

/** Select edge rings (Blender: Ctrl+Alt+click): the opposite edges across quads. Arguments as selectEdgeLoop. */
P.selectEdgeRing = function selectEdgeRing(...args) {
  const T = topo(this.faces);
  const { edges, add } = seedEdges(this, T, args);
  const pairs = [];
  for (const { e } of edges) for (const x of walkRing(T, e)) pairs.push([x.e.a, x.e.b]);
  return setEdgeSel(this, pairs, add);
};

/** Select the boundary edges of the face selection (Blender: Select Boundary Loop). */
P.selectBoundaryLoop = function selectBoundaryLoop({ add = false } = {}) {
  return this.selectEdges('selBoundary', { add });
};

/**
 * Grow the face selection to every face connected to it (Blender: Select Linked, Ctrl+L).
 * delimit: null | 'seam' | 'sharp' | 'material' (or an array) - edges that stop the growth.
 */
P.selectLinked = function selectLinked({ delimit = null } = {}) {
  const lim = delimit ? [].concat(delimit) : [];
  const T = topo(this.faces);
  const stack = this.faces.filter((f) => f.sel);
  while (stack.length) {
    const f = stack.pop();
    const n = f.v.length;
    for (let i = 0; i < n; i++) {
      const e = T.edge(f.v[i], f.v[(i + 1) % n]);
      const d = this.edgeData.get(e.key);
      if (d && ((lim.includes('seam') && d.seam) || (lim.includes('sharp') && d.sharp))) continue;
      for (const { f: g } of e.faces) {
        if (g.sel || (lim.includes('material') && g.mat !== f.mat)) continue;
        g.sel = true;
        stack.push(g);
      }
    }
  }
  return this;
};

/** Deselect faces on the border of the face selection or of the mesh (Blender: Select Less, Ctrl -). */
P.shrinkSelection = function shrinkSelection() {
  const outside = new Set();
  for (const f of this.faces) if (!f.sel) for (const v of f.v) outside.add(v);
  for (const e of topo(this.faces).E.values()) if (e.faces.length === 1) { outside.add(e.a); outside.add(e.b); }
  for (const f of this.faces) if (f.sel && f.v.some((v) => outside.has(v))) f.sel = false;
  return this;
};

/** Edge selection -> face selection: faces whose edges are all selected (others deselected). */
P.edgesToFaces = function edgesToFaces() {
  const sel = new Set(edgePairs(this).map(([a, b]) => edgeKey(a, b)));
  for (const f of this.faces) f.sel = f.v.every((v, i) => sel.has(edgeKey(v, f.v[(i + 1) % f.v.length])));
  return this;
};

/** Face selection -> edge selection: the edges of the selected faces. */
P.facesToEdges = function facesToEdges({ add = false } = {}) {
  return this.selectEdges('faceSel', { add });
};

/** Select the shortest edge path between two verts (Blender: Select Shortest Path, Ctrl+click). */
P.selectShortestPath = function selectShortestPath(from, to, { add = false } = {}) {
  const verts = this.verts();
  const a = resolveVert(this, from, verts), b = resolveVert(this, to, verts);
  const T = topo(this.faces);
  const dist = new Map([[a, 0]]);
  const prev = new Map();
  const heap = new Heap();
  heap.push(0, a);
  while (heap.size) {
    const [d, v] = heap.pop();
    if (d > dist.get(v)) continue;
    if (v === b) break;
    for (const e of T.VE.get(v) || []) {
      const o = other(e, v);
      const nd = d + v.p.distanceTo(o.p);
      if (nd < (dist.get(o) ?? Infinity)) { dist.set(o, nd); prev.set(o, v); heap.push(nd, o); }
    }
  }
  const pairs = [];
  for (let v = b; prev.has(v); v = prev.get(v)) pairs.push([prev.get(v), v]);
  return setEdgeSel(this, pairs, add);
};

// ============================================================ subdivide / loop cut

/**
 * Split faces given cut vertices on some of their edges, with Blender's subdivide patterns
 * (bmesh.ops.subdivide_edges, quad corner type "Straight Cut", grid fill on):
 * fully cut quads / triangles become grids, quads cut on 2 opposite edges become strips,
 * 2 adjacent edges of a quad / triangle get straight corner cuts, 3 edges of a quad the
 * Blender 3-edge pattern; every other face just gains the new vertices (n-gon).
 * cuts: Map<edgeKey, { a, verts, ts }>  (verts ordered from a to the other end, ts their params)
 */
function subdivideFaces(mesh, cuts, ctx) {
  const out = [];
  for (const f of mesh.faces) {
    const n = f.v.length;
    const ce = new Array(n).fill(null); // per edge: { verts, ts } in face direction
    let k = 0, counts = new Set();
    for (let i = 0; i < n; i++) {
      const a = f.v[i], b = f.v[(i + 1) % n];
      const c = cuts.get(edgeKey(a, b));
      if (!c || a === b) continue;
      ce[i] = c.a === a ? { verts: c.verts, ts: c.ts } : { verts: [...c.verts].reverse(), ts: c.ts.map((t) => 1 - t).reverse() };
      k++;
      counts.add(c.verts.length);
    }
    if (!k) { out.push(f); continue; }
    const uvAt = (i, t) => (f.uv ? lerpUV(f.uv[i], f.uv[(i + 1) % n], t) : null);
    // Polygon of corners with the cut verts inserted.
    const corners = [];
    for (let i = 0; i < n; i++) {
      corners.push({ v: f.v[i], uv: f.uv ? f.uv[i] : null });
      if (ce[i]) ce[i].verts.forEach((v, j) => corners.push({ v, uv: uvAt(i, ce[i].ts[j]) }));
    }
    const c = counts.size === 1 ? [...counts][0] : -1;
    const cut = (i) => !!ce[((i % n) + n) % n];
    const C = (i) => ce[((i % n) + n) % n].verts;
    if (c > 0 && n === 4 && k === 4) { out.push(...quadGrid(f, ce, c, ctx)); continue; }
    if (c > 0 && n === 3 && k === 3) { out.push(...triGrid(f, ce, c, ctx)); continue; }
    let chords = null;
    if (c > 0 && n === 4 && k === 2 && cut(0) === cut(2)) {
      const i = cut(0) ? 0 : 1;
      chords = [];
      for (let j = 0; j < c; j++) chords.push([C(i)[j], C(i + 2)[c - 1 - j]]);
    } else if (c > 0 && (n === 4 || n === 3) && k === 2) {
      let i = 0; // edges i and i+1 are cut; the corner is f.v[i+1]
      while (!(cut(i) && cut(i + 1))) i++;
      chords = [];
      for (let j = 0; j < c; j++) chords.push([C(i)[c - 1 - j], C(i + 1)[j]]);
    } else if (c > 0 && n === 4 && k === 3) {
      let u = 0;
      while (cut(u)) u++;
      const m = u + 2; // middle edge, opposite the uncut one
      const L = C(m), B = [...C(m - 1)].reverse(), Tt = C(m + 1);
      const h = Math.ceil(c / 2);
      chords = [];
      for (let j = 1; j <= h; j++) { chords.push([L[j - 1], B[j - 1]]); chords.push([L[c - j], Tt[j - 1]]); }
      for (let j = h; j <= c; j++) chords.push([B[j - 1], Tt[j - 1]]);
    }
    for (const poly of chords ? splitPolygon(corners, chords) : [corners]) out.push(f.like(poly.map((x) => x.v), newFaceUv(poly)));
  }
  mesh.faces = out;
}

/** Split a corner polygon by chords between its vertices (non-crossing). */
function splitPolygon(corners, chords) {
  let polys = [corners];
  for (const [u, w] of chords) {
    for (let p = 0; p < polys.length; p++) {
      const poly = polys[p];
      const iu = poly.findIndex((x) => x.v === u), iw = poly.findIndex((x) => x.v === w);
      if (iu < 0 || iw < 0) continue;
      const m = poly.length;
      if ((iu + 1) % m === iw || (iw + 1) % m === iu) break;
      const p1 = [], p2 = [];
      for (let i = iu; ; i = (i + 1) % m) { p1.push(poly[i]); if (i === iw) break; }
      for (let i = iw; ; i = (i + 1) % m) { p2.push(poly[i]); if (i === iu) break; }
      polys.splice(p, 1, p1, p2);
      break;
    }
  }
  return polys;
}

function quadGrid(f, ce, c, ctx) {
  const N = c + 1;
  const G = Array.from({ length: N + 1 }, () => new Array(N + 1));
  const p = f.v;
  G[0][0] = p[0]; G[N][0] = p[1]; G[N][N] = p[2]; G[0][N] = p[3];
  for (let i = 1; i < N; i++) {
    G[i][0] = ce[0].verts[i - 1];
    G[N][i] = ce[1].verts[i - 1];
    G[N - i][N] = ce[2].verts[i - 1];
    G[0][N - i] = ce[3].verts[i - 1];
  }
  // inner verts along chords from edge 0's cuts to edge 2's (Blender's quad_4edge_subdivide)
  for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) G[i][j] = ctx.interp(G[i][0], G[i][N], j / N);
  const uv = f.uv ? (i, j) => {
    const s = i / N, t = j / N;
    const lo = lerpUV(f.uv[0], f.uv[1], s), hi = lerpUV(f.uv[3], f.uv[2], s);
    return lerpUV(lo, hi, t);
  } : null;
  const out = [];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      out.push(f.like([G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]],
        uv ? [uv(i, j), uv(i + 1, j), uv(i + 1, j + 1), uv(i, j + 1)] : null));
    }
  }
  return out;
}

function triGrid(f, ce, c, ctx) {
  const N = c + 1;
  const G = Array.from({ length: N + 1 }, () => []); // G[j][i], i + j <= N
  const p = f.v;
  G[0][0] = p[0]; G[0][N] = p[1]; G[N][0] = p[2];
  for (let k = 1; k < N; k++) {
    G[0][k] = ce[0].verts[k - 1];
    G[k][N - k] = ce[1].verts[k - 1];
    G[N - k][0] = ce[2].verts[k - 1];
  }
  for (let j = 1; j < N; j++) {
    const m = N - j;
    for (let i = 1; i < m; i++) G[j][i] = ctx.interp(G[j][0], G[j][m], i / m);
  }
  const uv = f.uv ? (i, j) => {
    const s = i / N, t = j / N;
    return [f.uv[0][0] + (f.uv[1][0] - f.uv[0][0]) * s + (f.uv[2][0] - f.uv[0][0]) * t,
      f.uv[0][1] + (f.uv[1][1] - f.uv[0][1]) * s + (f.uv[2][1] - f.uv[0][1]) * t];
  } : null;
  const out = [];
  const tri = (a, b, cc) => out.push(f.like([G[a[1]][a[0]], G[b[1]][b[0]], G[cc[1]][cc[0]]], uv ? [uv(...a), uv(...b), uv(...cc)] : null));
  for (let j = 0; j < N; j++) {
    for (let i = 0; i + j < N; i++) {
      tri([i, j], [i + 1, j], [i, j + 1]);
      if (i + j + 2 <= N) tri([i + 1, j], [i + 1, j + 1], [i, j + 1]);
    }
  }
  return out;
}

/** Point at fac on the circle through co_a, co_b whose tangents are normal to no_a, no_b (Blender: interp_slerp_co_no_v3). */
function slerpCo(ca, na, cb, nb, fac) {
  const w0 = _a.subVectors(ca, cb);
  const B = na.dot(nb), D = na.dot(w0), E = nb.dot(w0);
  const den = 1 - B * B;
  const flat = () => new Vector3().lerpVectors(ca, cb, fac);
  if (den < 1e-12) return flat();
  const s = (B * E - D) / den, t = (E - B * D) / den;
  const center = ca.clone().addScaledVector(na, s).add(cb.clone().addScaledVector(nb, t)).multiplyScalar(0.5);
  const oa = ca.clone().sub(center), ob = cb.clone().sub(center);
  const da = oa.length(), db = ob.length();
  if (da < 1e-12 || db < 1e-12) return flat();
  oa.multiplyScalar(1 / da); ob.multiplyScalar(1 / db);
  const ang = Math.acos(Math.max(-1, Math.min(1, oa.dot(ob))));
  const sn = Math.sin(ang);
  if (sn < 1e-6) return flat();
  const dir = oa.multiplyScalar(Math.sin((1 - fac) * ang) / sn).addScaledVector(ob, Math.sin(fac * ang) / sn);
  return center.addScaledVector(dir, da + (db - da) * fac);
}

/**
 * Subdivision context: interp(a, b, t) makes the vertex at t on edge a-b. With smooth > 0 it
 * follows Blender's subdivide smoothing (linear falloff, as the Subdivide operator): the point
 * on the circle defined by the end positions and their vertex normals, blended with the flat
 * point by `smooth`. New verts get interpolated normals so inner grid verts smooth too.
 */
function subdivContext(mesh, smooth) {
  const normals = smooth ? angleNormals(mesh.faces) : null;
  const interp = (a, b, t) => {
    const v = mixVerts([a, b], [1 - t, t]);
    if (!smooth) return v;
    const na = normals.get(a), nb = normals.get(b);
    if (!na || !nb) return v;
    const dir = _c.subVectors(a.p, b.p).normalize().clone();
    const reflect = (n) => n.clone().addScaledVector(dir, -2 * n.dot(dir));
    let r = reflect(na);
    const coA = na.distanceToSquared(r) < 1e-5 ? null : slerpCo(a.p, na, b.p, r, t);
    r = reflect(nb);
    const coB = nb.distanceToSquared(r) < 1e-5 ? null : slerpCo(a.p, r, b.p, nb, t);
    const flat = v.p.clone();
    const co = new Vector3().lerpVectors(coA || flat, coB || flat, t);
    v.p.lerpVectors(flat, co, smooth);
    normals.set(v, na.clone().lerp(nb, t).normalize());
    return v;
  };
  return { interp };
}

/** Cut vertices along edges (their marks are split over the pieces). Returns the cuts map. */
function makeCuts(mesh, ctx, oriented /* [{ a, b, ts }] */) {
  const cuts = new Map();
  for (const { a, b, ts } of oriented) {
    const key = edgeKey(a, b);
    if (cuts.has(key)) continue;
    const verts = ts.map((t) => ctx.interp(a, b, t));
    cuts.set(key, { a, verts, ts });
    inheritEdge(mesh, [a, ...verts, b]);
  }
  return cuts;
}

/**
 * Subdivide edges (Blender: Edge > Subdivide, bmesh.ops.subdivide_edges).
 *   subdivideEdges()                         the selected edges, or the edges of the selected faces
 *   subdivideEdges({ cuts: 2, smooth: 0.5 }) number of cuts per edge, smoothness (bulge, 0..1)
 *   subdivideEdges({ edges: { dir: [0,1,0] } })  any selectEdges() selector or [[a, b], ...]
 * Faces with all edges cut become grids (quads) / triangle grids (triangles); quads with two
 * opposite cut edges become strips; adjacent cut edges get Blender's "straight cut" corner,
 * three cut edges of a quad Blender's 3-edge pattern. Other partially cut faces (and fully cut
 * n-gons) just gain the new vertices (n-gons), exactly as Blender does. Split edges keep their
 * marks. smooth > 0 bulges the new verts onto the circle through the edge ends (Blender's
 * smoothness; 1 turns a subdivided cube into a sphere).
 */
P.subdivideEdges = function subdivideEdges({ cuts = 1, smooth = 0, edges } = {}) {
  const pairs = edgesOrFaceEdges(this, edges);
  if (!pairs.length || cuts < 1) return this;
  const ts = Array.from({ length: cuts }, (_, i) => (i + 1) / (cuts + 1));
  const ctx = subdivContext(this, smooth);
  const map = makeCuts(this, ctx, pairs.map(([a, b]) => ({ a, b, ts })));
  subdivideFaces(this, map, ctx);
  return this;
};

/**
 * Loop cut (Blender: Ctrl+R): cut the edge ring through quads that crosses an edge.
 *   loopCut({ edge: [a, b] })               a, b: Vert or [x,y,z]; or an edgeList() record
 *   loopCut({ edge, cuts: 3 })              several parallel loops
 *   loopCut({ edge, factor: 0.25 })         one loop at 25% from a towards b (edge slide)
 *   loopCut()                               use the selected edges as the ring(s)
 * The new loop edges become the edge selection.
 */
P.loopCut = function loopCut({ edge = null, cuts = 1, factor = 0.5, smooth = 0 } = {}) {
  const T = topo(this.faces);
  let ring;
  if (edge) {
    const [a, b] = Array.isArray(edge) ? [resolveVert(this, edge[0]), resolveVert(this, edge[1])] : [edge.a, edge.b];
    const e = T.edge(a, b);
    if (!e) throw new Error('loopCut(): the two verts do not share an edge');
    ring = walkRing(T, e, a);
  } else {
    const seen = new Set();
    ring = [];
    for (const [a, b] of edgePairs(this)) {
      const e = T.edge(a, b);
      if (!e || seen.has(e)) continue;
      for (const r of walkRing(T, e, a)) {
        if (seen.has(r.e)) continue;
        seen.add(r.e);
        ring.push(r);
      }
    }
  }
  if (!ring.length) return this;
  const ts = cuts === 1 ? [factor] : Array.from({ length: cuts }, (_, i) => (i + 1) / (cuts + 1));
  const ctx = subdivContext(this, smooth);
  const map = makeCuts(this, ctx, ring.map(({ a, b }) => ({ a, b, ts })));
  subdivideFaces(this, map, ctx);
  // select the new loops: edges between two cut verts of the same index
  this.selectNoEdges();
  const byVert = new Map();
  for (const c of map.values()) c.verts.forEach((v, i) => byVert.set(v, i));
  for (const f of this.faces) {
    const n = f.v.length;
    for (let i = 0; i < n; i++) {
      const a = f.v[i], b = f.v[(i + 1) % n];
      if (byVert.has(a) && byVert.has(b) && byVert.get(a) === byVert.get(b)) this.edgeInfo(a, b, true).sel = true;
    }
  }
  return this;
};

// ===================================================================== dissolve

/** Group faces by union over the given edges; returns groups (arrays of faces, length >= 2). */
function groupFaces(mesh, T, edgeList, faceFilter = null) {
  const index = new Map(mesh.faces.map((f, i) => [f, i]));
  const uf = unionFind(mesh.faces.length);
  for (const e of edgeList) {
    if (e.faces.length !== 2) continue;
    const [x, y] = e.faces;
    if (x.f === y.f) continue;
    if (faceFilter && (!faceFilter(x.f) || !faceFilter(y.f))) continue;
    uf.union(index.get(x.f), index.get(y.f));
  }
  const groups = new Map();
  mesh.faces.forEach((f, i) => {
    const r = uf.find(i);
    const g = groups.get(r);
    if (g) g.push(f); else groups.set(r, [f]);
  });
  return [...groups.values()].filter((g) => g.length > 1);
}

/** Merge groups of faces into n-gons in one pass (groups that cannot merge are kept). */
function joinGroups(mesh, groups) {
  const replace = new Map();
  for (const g of groups) {
    const m = mergeRegion(g);
    if (!m) continue;
    const nf = g[0].like(m.verts, m.uvs);
    nf.sel = g.some((f) => f.sel);
    for (const f of g) replace.set(f, f === g[0] ? nf : null);
  }
  const out = [];
  for (const f of mesh.faces) {
    if (!replace.has(f)) out.push(f);
    else if (replace.get(f)) out.push(replace.get(f));
  }
  mesh.faces = out;
  return replace;
}

/**
 * After a dissolve: remove the given verts that are left with exactly two edges, when every face
 * around them came out of the merge (Blender keeps a vertex shared with an untouched face) and
 * the two edges deviate from a straight line by at most `limit` radians.
 */
function dissolveValence2(mesh, verts, made, limit = Math.PI) {
  const VF = new Map();
  for (const f of mesh.faces) for (const v of f.v) { const l = VF.get(v); if (l) l.add(f); else VF.set(v, new Set([f])); }
  for (const v of verts) {
    const faces = [...(VF.get(v) || [])];
    if (!faces.length || faces.some((f) => !made.has(f)) || valence(v, faces) !== 2) continue;
    if (limit < Math.PI) {
      const f = faces[0], n = f.v.length, i = f.v.indexOf(v);
      _a.subVectors(f.v[(i + n - 1) % n].p, v.p).normalize();
      _b.subVectors(f.v[(i + 1) % n].p, v.p).normalize();
      if (Math.PI - Math.acos(Math.max(-1, Math.min(1, _a.dot(_b)))) > limit + 1e-9) continue;
    }
    removeVertFromFaces(v, faces);
  }
}

/**
 * Dissolve edges (Blender: X > Dissolve Edges): merge the two faces of every selected edge.
 *   dissolveEdges()                       the selected edges
 *   dissolveEdges({ edges, verts: true, angle: 180 })
 *     edges: any selectEdges() selector; verts: also dissolve endpoints left with two edges (only
 *     between merged faces, like Blender) whose bend from straight is at most `angle` degrees
 * Boundary edges and edges whose merge would create a face with a hole are left alone.
 */
P.dissolveEdges = function dissolveEdges({ edges, verts = true, angle = 180 } = {}) {
  const pairs = edgePairs(this, edges);
  if (!pairs.length) return this;
  const T = topo(this.faces);
  const list = pairs.map(([a, b]) => T.edge(a, b)).filter(Boolean);
  const replace = joinGroups(this, groupFaces(this, T, list));
  if (verts) dissolveValence2(this, [...new Set(pairs.flat())], new Set([...replace.values()].filter(Boolean)), angle * DEG);
  pruneEdgeData(this);
  return this;
};

/**
 * Dissolve vertices (Blender: X > Dissolve Vertices): the faces around each vertex merge into
 * one face without it; a boundary vertex is removed from its boundary.
 *   dissolveVerts()  verts of the selected edges (or the selected faces' verts if no edges are
 *                    selected - careful); dissolveVerts([v, [x,y,z]]) | dissolveVerts((p, v) => bool)
 */
P.dissolveVerts = function dissolveVerts(what) {
  const verts = pickVerts(this, what);
  const VF = new Map(); // live faces around each vertex
  for (const f of this.faces) for (const v of f.v) { const l = VF.get(v); if (l) l.add(f); else VF.set(v, new Set([f])); }
  const kill = new Set();
  const added = [];
  for (const v of verts) {
    const faces = [...(VF.get(v) || [])];
    if (!faces.length) continue;
    if (faces.length === 1 || valence(v, faces) === 2) { // on a straight run: just drop the vertex
      if (removeVertFromFaces(v, faces)) VF.delete(v);
      continue;
    }
    const m = mergeRegion(faces);
    if (!m) continue;
    const k = m.verts.indexOf(v); // boundary vertex: it stays on the merged loop
    if (k >= 0) { m.verts.splice(k, 1); if (m.uvs) m.uvs.splice(k, 1); }
    if (m.verts.length < 3) continue;
    const nf = faces[0].like(m.verts, m.uvs);
    nf.sel = faces.some((f) => f.sel);
    for (const f of faces) {
      kill.add(f);
      for (const x of f.v) VF.get(x)?.delete(f);
    }
    VF.delete(v);
    for (const x of nf.v) VF.get(x).add(nf);
    added.push(nf);
  }
  this.faces = this.faces.concat(added).filter((f) => !kill.has(f));
  pruneEdgeData(this);
  return this;
};

/**
 * Dissolve faces (Blender: X > Dissolve Faces): every connected region of selected faces
 * becomes one n-gon (regions with holes are left alone). { verts: true } also dissolves the
 * boundary verts left with two edges.
 */
P.dissolveFaces = function dissolveFaces({ verts = false } = {}) {
  const T = topo(this.faces);
  const groups = groupFaces(this, T, [...T.E.values()], (f) => f.sel);
  const replace = joinGroups(this, groups);
  if (verts) {
    const made = new Set([...replace.values()].filter(Boolean));
    dissolveValence2(this, new Set([...made].flatMap((f) => f.v)), made);
  }
  pruneEdgeData(this);
  return this;
};

/**
 * Limited dissolve (Blender: X > Limited Dissolve, Decimate "Planar"): merges selected faces
 * whose normals differ by less than `angle` degrees (flattest first, like Blender), then removes
 * vertices with two edges whose bend (scaled by the angle between the faces on either side, as
 * in Blender) is below the limit.
 *   limitedDissolve({ angle: 5, delimit: ['seam', 'sharp', 'material'], verts: true })
 */
P.limitedDissolve = function limitedDissolve({ angle = 5, delimit = [], verts = true } = {}) {
  const limit = angle * DEG;
  const lim = [].concat(delimit || []);
  const T = topo(this.faces);
  const faces = this.faces;
  const index = new Map(faces.map((f, i) => [f, i]));
  const uf = unionFind(faces.length);
  const N = faces.map((f) => f.areaNormal(new Vector3()));
  const members = faces.map((f) => [f]);
  const angleOf = (g1, g2) => {
    const l1 = N[g1].length(), l2 = N[g2].length();
    if (l1 < 1e-20 || l2 < 1e-20) return 0;
    return Math.acos(Math.max(-1, Math.min(1, N[g1].dot(N[g2]) / (l1 * l2))));
  };
  const heap = new Heap();
  for (const e of T.E.values()) {
    if (e.faces.length !== 2) continue;
    const [x, y] = e.faces;
    if (x.f === y.f || !x.f.sel || !y.f.sel) continue;
    // consistent winding only (Blender's contiguous check)
    if (x.f.v[x.i] === y.f.v[y.i]) continue;
    const d = this.edgeData.get(e.key);
    if (d && ((lim.includes('seam') && d.seam) || (lim.includes('sharp') && d.sharp))) continue;
    if (lim.includes('material') && x.f.mat !== y.f.mat) continue;
    e.cand = { i: index.get(x.f), j: index.get(y.f), failed: false };
    const ang = angleOf(e.cand.i, e.cand.j);
    if (ang < limit) heap.push(ang, e.cand);
  }
  // Every group (a disk of faces) keeps its boundary edges and the number of boundary edges at
  // each boundary vertex, merged small-into-large, so checking that a merge leaves one simple
  // loop (no hole, no pinched vertex) costs only the smaller boundary.
  const group = faces.map((f) => {
    const bedges = new Set(), bverts = new Map();
    for (let k = 0; k < f.v.length; k++) {
      bedges.add(T.edge(f.v[k], f.v[(k + 1) % f.v.length]));
      bverts.set(f.v[k], (bverts.get(f.v[k]) || 0) + 2);
    }
    return { bedges, bverts };
  });
  const tryMerge = (g1, g2) => {
    let [sm, lg] = [g1, g2];
    if (group[sm].bedges.size > group[lg].bedges.size) [sm, lg] = [lg, sm];
    const S = [], deg = new Map();
    for (const e of group[sm].bedges) {
      if (e.faces.length !== 2) continue;
      const o = uf.find(index.get(e.faces[0].f)) === sm ? e.faces[1].f : e.faces[0].f;
      if (uf.find(index.get(o)) !== lg) continue;
      S.push(e);
      deg.set(e.a, (deg.get(e.a) || 0) + 1);
      deg.set(e.b, (deg.get(e.b) || 0) + 1);
    }
    if (!S.length || deg.size !== S.length + 1) return false;
    let ends = 0;
    for (const n of deg.values()) { if (n > 2) return false; if (n === 1) ends++; }
    if (ends !== 2) return false;
    for (const v of group[sm].bverts.keys()) if (group[lg].bverts.has(v) && !deg.has(v)) return false; // pinched
    // the shared edges must form one path (a path plus a separate cycle has the same counts)
    const adj = new Map();
    for (const e of S) { for (const [p, q] of [[e.a, e.b], [e.b, e.a]]) { if (!adj.has(p)) adj.set(p, []); adj.get(p).push(q); } }
    let start = null;
    for (const [v, n] of deg) if (n === 1) { start = v; break; }
    let prev = null, cur = start, walked = 0;
    for (;;) {
      const nx = adj.get(cur).find((x) => x !== prev);
      if (!nx) break;
      walked++;
      prev = cur;
      cur = nx;
      if (walked > S.length) return false;
    }
    if (walked !== S.length) return false;
    return { sm, lg, S };
  };
  // Flattest edge first; after each merge the edges around the new face are re-queued with the
  // angle to the merged normal (Blender updates their heap entries the same way).
  while (heap.size) {
    const [key, c] = heap.pop();
    if (c.failed) continue;
    const g1 = uf.find(c.i), g2 = uf.find(c.j);
    if (g1 === g2) continue;
    const na = angleOf(g1, g2);
    if (na > key + 1e-12) { if (na < limit) heap.push(na, c); continue; }
    const m = tryMerge(g1, g2);
    if (!m) { c.failed = true; continue; }
    const { sm, lg, S } = m;
    const A = group[lg], B = group[sm];
    for (const e of B.bedges) A.bedges.add(e);
    for (const e of S) A.bedges.delete(e);
    for (const [v, n] of B.bverts) A.bverts.set(v, (A.bverts.get(v) || 0) + n);
    for (const e of S) for (const v of [e.a, e.b]) { const n = A.bverts.get(v) - 2; if (n > 0) A.bverts.set(v, n); else A.bverts.delete(v); }
    const big = members[lg].length >= members[sm].length ? members[lg] : members[sm];
    for (const f of big === members[lg] ? members[sm] : members[lg]) big.push(f);
    const r = uf.union(g1, g2);
    N[r] = N[g1].clone().add(N[g2]);
    members[r] = big;
    group[r] = A;
    for (const g of [g1, g2]) if (g !== r) { members[g] = null; group[g] = null; }
    for (const e of A.bedges) {
      const c2 = e.cand;
      if (!c2 || c2.failed) continue;
      const r1 = uf.find(c2.i), r2 = uf.find(c2.j);
      if (r1 === r2) continue;
      const a2 = angleOf(r1, r2);
      if (a2 < limit) heap.push(a2, c2);
    }
  }
  const groups = [];
  faces.forEach((f, i) => { if (uf.find(i) === i && members[i] && members[i].length > 1) groups.push(members[i]); });
  joinGroups(this, groups);

  if (verts) {
    // collinear vertex pass (smallest deviation first)
    const VF = new Map();
    for (const f of this.faces) for (const v of f.v) { const l = VF.get(v); if (l) l.add(f); else VF.set(v, new Set([f])); }
    const selVerts = new Set();
    for (const f of this.faces) if (f.sel) for (const v of f.v) selVerts.add(v);
    const devOf = (v) => {
      const fs = [...(VF.get(v) || [])];
      if (!fs.length || fs.some((f) => !f.sel)) return Infinity;
      const nb = new Set();
      for (const f of fs) {
        const n = f.v.length, i = f.v.indexOf(v);
        nb.add(f.v[(i + 1) % n]); nb.add(f.v[(i + n - 1) % n]);
      }
      if (nb.size !== 2) return Infinity;
      const [p, q] = [...nb];
      _a.subVectors(p.p, v.p); _b.subVectors(q.p, v.p);
      const l = _a.length() * _b.length();
      const dev = l < 1e-20 ? 0 : Math.PI - Math.acos(Math.max(-1, Math.min(1, _a.dot(_b) / l)));
      if (fs.length !== 2) return dev;
      // Blender: between two faces the bend is scaled by the angle of those faces (so a bent
      // edge between coplanar faces always goes)
      const fa = Math.acos(Math.max(-1, Math.min(1, fs[0].normal(_a).dot(fs[1].normal(_b)))));
      return dev * fa / (Math.PI / 2);
    };
    // As Blender: smallest cost first; after a removal only the two joined verts get new costs
    // (plus verts that were blocked as degenerate on the touched faces).
    const valenceOf = (v) => valence(v, [...(VF.get(v) || [])]);
    const cost = new Map();
    const vh = new Heap();
    const setCost = (v, d) => { cost.set(v, d); if (d < limit) vh.push(d, v); };
    for (const v of selVerts) setCost(v, devOf(v));
    while (vh.size) {
      const [d, v] = vh.pop();
      if (cost.get(v) !== d) continue;
      const fs = [...VF.get(v)];
      if (valenceOf(v) !== 2 || collapseIsDegenerate(v, fs, valenceOf)) { cost.set(v, Infinity); continue; }
      const f0 = fs[0], n = f0.v.length, i = f0.v.indexOf(v);
      const ends = [f0.v[(i + 1) % n], f0.v[(i + n - 1) % n]];
      if (!removeVertFromFaces(v, fs)) { cost.set(v, Infinity); continue; }
      cost.delete(v);
      VF.delete(v);
      for (const x of ends) if (cost.has(x)) setCost(x, devOf(x));
      for (const f of fs) for (const x of f.v) if (cost.get(x) === Infinity && !ends.includes(x)) setCost(x, devOf(x));
    }
  }
  pruneEdgeData(this);
  return this;
};

/** True when the quad folds over itself (the two splits disagree), like Blender's is_quad_flip_v3. */
function quadFlipped([v1, v2, v3, v4]) {
  const d12 = new Vector3().subVectors(v1, v2), d23 = new Vector3().subVectors(v2, v3);
  const d34 = new Vector3().subVectors(v3, v4), d41 = new Vector3().subVectors(v4, v1);
  const c = (x, y) => new Vector3().crossVectors(x, y);
  return c(d12, d23).dot(c(d34, d41)) < 0 || c(d23, d34).dot(c(d41, d12)) < 0;
}

/**
 * Would removing vertex v (two edges) fold a face over or swallow another of its corners?
 * (Blender's limited dissolve degenerate check, in each face's plane.)
 */
function collapseIsDegenerate(v, faces, valenceOf) {
  for (const f of faces) {
    const n = f.v.length;
    if (n <= 3) continue;
    const i = f.v.indexOf(v);
    const prev = f.v[(i + n - 1) % n], next = f.v[(i + 1) % n];
    _a.subVectors(prev.p, v.p).normalize();
    _b.subVectors(next.p, v.p).normalize();
    if (Math.abs(_a.dot(_b)) >= 1 - 1e-7) return false; // straight: always fine
    const nrm = f.normal(new Vector3());
    const u = new Vector3(Math.abs(nrm.x) < 0.9 ? 1 : 0, Math.abs(nrm.x) < 0.9 ? 0 : 1, 0).cross(nrm).normalize();
    const w = new Vector3().crossVectors(nrm, u);
    const to2 = (x) => { const d = x.p.clone().sub(v.p); return [d.dot(u), d.dot(w)]; };
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const t0 = to2(prev), t1 = [0, 0], t2 = to2(next);
    if (valenceOf(prev) !== 2) {
      const adj = to2(f.v[(i + n - 2) % n]);
      if (Math.sign(cross(adj, t0, t1)) !== Math.sign(cross(adj, t0, t2))) return true;
    }
    if (valenceOf(next) !== 2) {
      const adj = to2(f.v[(i + 2) % n]);
      if (Math.sign(cross(adj, t2, t1)) !== Math.sign(cross(adj, t2, t0))) return true;
    }
    const s0 = Math.sign(cross(t0, t1, t2));
    for (let k = 2; k < n - 1; k++) {
      const q = to2(f.v[(i + k) % n]);
      const a1 = Math.sign(cross(t0, t1, q)), a2 = Math.sign(cross(t1, t2, q)), a3 = Math.sign(cross(t2, t0, q));
      if (a1 === s0 && a2 === s0 && a3 === s0) return true;
    }
  }
  return false;
}

/** Blender's join_triangles quad quality (lower is better). */
function quadError(v1, v2, v3, v4) {
  const triN = (a, b, c) => new Vector3().subVectors(b, a).cross(_c.subVectors(c, a)).normalize();
  const ang = (x, y) => Math.acos(Math.max(-1, Math.min(1, x.dot(y))));
  let err = 0;
  { // normal difference
    let n1 = triN(v1, v2, v3), n2 = triN(v1, v3, v4);
    const aa = n1.distanceTo(n2) < 1e-7 ? 0 : ang(n1, n2);
    n1 = triN(v2, v3, v4); n2 = triN(v4, v1, v2);
    const ab = n1.distanceTo(n2) < 1e-7 ? 0 : ang(n1, n2);
    err += (aa + ab) / (Math.PI * 2);
  }
  { // co-linearity (corners away from 90 degrees)
    const e = [[v1, v2], [v2, v3], [v3, v4], [v4, v1]].map(([a, b]) => new Vector3().subVectors(a, b).normalize());
    let d = 0;
    for (let i = 0; i < 4; i++) d += Math.abs(ang(e[i], e[(i + 1) % 4]) - Math.PI / 2);
    err += d / (Math.PI * 2);
  }
  { // concavity
    const area = (a, b, c) => _a.subVectors(b, a).cross(_b.subVectors(c, a)).length() * 0.5;
    const aa = area(v1, v2, v3) + area(v1, v3, v4);
    const ab = area(v2, v3, v4) + area(v4, v1, v2);
    const mx = Math.max(aa, ab);
    err += mx ? 1 - Math.min(aa, ab) / mx : 1;
  }
  return err;
}

/**
 * Join pairs of selected triangles into quads (Blender: Face > Tris to Quads, Alt+J).
 *   trisToQuads({ angle: 40, shape: 40, seam: false, sharp: false, materials: false })
 * angle: max angle between the two triangles' normals; shape: max deviation of every quad
 * corner from 90 degrees (rejects skinny / concave quads). seam / sharp /
 * materials: don't join across seams / sharp edges / material borders. Best quads first.
 */
P.trisToQuads = function trisToQuads({ angle = 40, shape = 40, seam = false, sharp = false, materials = false } = {}) {
  const T = topo(this.faces);
  const cosFace = Math.cos(angle * DEG), shapeLim = shape * DEG;
  const cands = [];
  let order = 0;
  for (const e of T.E.values()) {
    order++;
    if (e.faces.length !== 2) continue;
    const [x, y] = e.faces;
    const f1 = x.f, f2 = y.f;
    if (f1 === f2 || f1.v.length !== 3 || f2.v.length !== 3 || !f1.sel || !f2.sel) continue;
    if (f1.v[x.i] === f2.v[y.i]) continue; // inconsistent winding
    const d = this.edgeData.get(e.key);
    if (d && ((seam && d.seam) || (sharp && d.sharp))) continue;
    if (materials && f1.mat !== f2.mat) continue;
    if (f1.normal(_a).dot(f2.normal(_b)) < cosFace - 1e-9) continue;
    // quad loop: p (shared), s (f2's apex), q (shared), r (f1's apex)
    const p = f1.v[x.i], q = f1.v[(x.i + 1) % 3], r = f1.v[(x.i + 2) % 3];
    const s = f2.v[(y.i + 2) % 3];
    const quad = [p, s, q, r];
    if (new Set(quad).size < 4) continue;
    const P4 = quad.map((v) => v.p);
    // shape: not folded over, and every corner within `shape` degrees of a right angle
    let bad = quadFlipped(P4);
    for (let k = 0; k < 4 && !bad; k++) {
      _a.subVectors(P4[(k + 3) % 4], P4[k]).normalize();
      _b.subVectors(P4[(k + 1) % 4], P4[k]).normalize();
      bad = Math.abs(Math.acos(Math.max(-1, Math.min(1, _a.dot(_b)))) - Math.PI / 2) > shapeLim;
    }
    if (bad) continue;
    const uv = f1.uv && f2.uv ? [f1.uv[x.i], f2.uv[(y.i + 2) % 3], f1.uv[(x.i + 1) % 3], f1.uv[(x.i + 2) % 3]] : null;
    cands.push({ err: quadError(...P4), order, f1, f2, quad, uv });
  }
  cands.sort((a, b) => a.err - b.err || a.order - b.order);
  const used = new Set();
  const replace = new Map();
  for (const c of cands) {
    if (used.has(c.f1) || used.has(c.f2)) continue;
    used.add(c.f1); used.add(c.f2);
    const nf = c.f1.like(c.quad, c.uv ? c.uv.map((u) => [u[0], u[1]]) : null);
    replace.set(c.f1, nf);
    replace.set(c.f2, null);
  }
  const out = [];
  for (const f of this.faces) {
    if (!replace.has(f)) out.push(f);
    else if (replace.get(f)) out.push(replace.get(f));
  }
  this.faces = out;
  pruneEdgeData(this);
  return this;
};

// ======================================================================== fill

/** Boundary loops of the mesh, each oriented as a face that would close the hole. */
function boundaryLoops(mesh, filter = null) {
  const T = topo(mesh.faces);
  const next = new Map(); // b -> { a, f }   (the hole runs against the face direction)
  for (const e of T.E.values()) {
    if (e.faces.length !== 1) continue;
    const { f, i } = e.faces[0];
    const a = f.v[i], b = f.v[(i + 1) % f.v.length];
    if (filter && !filter(a, b)) continue;
    if (!next.has(b)) next.set(b, { a, f });
  }
  const used = new Set();
  const loops = [];
  for (const start of next.keys()) {
    if (used.has(start)) continue;
    const verts = [];
    let cur = start, template = null;
    while (cur && !used.has(cur)) {
      used.add(cur);
      verts.push(cur);
      const s = next.get(cur);
      if (!s) { cur = null; break; }
      template = template || s.f;
      cur = s.a;
    }
    if (cur === start && verts.length >= 3) loops.push({ verts, template });
  }
  return loops;
}

/** Orient a closed loop of verts so a face through it agrees with the neighbouring faces. */
function orientLoop(T, verts) {
  const n = verts.length;
  let vote = 0;
  for (let i = 0; i < n; i++) {
    const a = verts[i], b = verts[(i + 1) % n];
    const e = T.edge(a, b);
    if (!e) continue;
    for (const { f, i: k } of e.faces) vote += f.v[k] === a ? -1 : 1; // existing a->b: we need b->a
  }
  return vote < 0 ? [...verts].reverse() : verts;
}

function templateFor(T, verts, fallback) {
  for (let i = 0; i < verts.length; i++) {
    const e = T.edge(verts[i], verts[(i + 1) % verts.length]);
    if (e) return e.faces[0].f;
  }
  return fallback;
}

/**
 * Fill holes (Blender: Mesh > Clean Up > Fill Holes): close every boundary loop with at most
 * `sides` edges (0 = any) with an n-gon. { selected: true } only fills loops whose edges are all
 * selected. The new faces become the face selection.
 */
P.fillHoles = function fillHoles({ sides = 4, selected = false } = {}) {
  const sel = selected ? new Set(edgePairs(this).map(([a, b]) => edgeKey(a, b))) : null;
  const loops = boundaryLoops(this, sel ? (a, b) => sel.has(edgeKey(a, b)) : null);
  const added = [];
  for (const { verts, template } of loops) {
    if (sides > 0 && verts.length > sides) continue;
    const f = template.like(verts);
    f.tags = null;
    added.push(f);
  }
  if (added.length) {
    for (const f of this.faces) f.sel = false;
    for (const f of added) f.sel = true;
    this.faces.push(...added);
  }
  return this;
};

/**
 * Fill the selected closed edge loop(s) with an n-gon each (Blender: F). The faces wind so
 * they agree with the faces around the loop; they become the face selection.
 */
P.fill = function fill() {
  const T = topo(this.faces);
  const added = [];
  for (const ch of chainEdges(edgePairs(this))) {
    if (!ch.closed || ch.verts.length < 3) continue;
    const verts = orientLoop(T, ch.verts);
    const tpl = templateFor(T, verts, this.faces[0]);
    const f = tpl.like(verts);
    f.tags = null;
    added.push(f);
  }
  if (added.length) {
    for (const f of this.faces) f.sel = false;
    for (const f of added) f.sel = true;
    this.faces.push(...added);
  }
  return this;
};

/** Turning angle at each vertex of a closed loop (0 = straight). */
function turning(verts) {
  const n = verts.length;
  return verts.map((v, i) => {
    _a.subVectors(v.p, verts[(i + n - 1) % n].p).normalize();
    _b.subVectors(verts[(i + 1) % n].p, v.p).normalize();
    return Math.acos(Math.max(-1, Math.min(1, _a.dot(_b))));
  });
}

/**
 * Grid fill (Blender: Face > Grid Fill): fill a selected closed edge loop with a grid of quads.
 * The loop is split into four sides (a, b, a, b edges). span: edges on the first side; offset:
 * index of the first corner along the loop. By default the four sharpest corners are used when
 * they give matching opposite sides, otherwise span = loop / 4 from the sharpest corner.
 * Inner verts use a Coons patch of the four sides. The new faces become the face selection.
 */
P.gridFill = function gridFill({ span = null, offset = null } = {}) {
  const T = topo(this.faces);
  const added = [];
  for (const ch of chainEdges(edgePairs(this))) {
    if (!ch.closed) continue;
    const L = orientLoop(T, ch.verts);
    const m = L.length;
    if (m < 4 || m % 2) continue;
    const turn = turning(L);
    const sharp = turn.map((t, i) => i).sort((x, y) => turn[y] - turn[x] || x - y);
    let a = span, o = offset;
    if (a === null && o === null) {
      const c = sharp.slice(0, 4).sort((x, y) => x - y);
      const s = [c[1] - c[0], c[2] - c[1], c[3] - c[2], m - (c[3] - c[0])];
      if (s[0] === s[2] && s[1] === s[3] && s.every((x) => x > 0)) { a = s[0]; o = c[0]; }
    }
    if (o === null) o = sharp[0];
    if (a === null) a = Math.max(1, Math.floor(m / 4));
    a = Math.max(1, Math.min(m / 2 - 1, a));
    const b = m / 2 - a;
    const at = (k) => L[(((o + k) % m) + m) % m];
    const G = Array.from({ length: a + 1 }, () => new Array(b + 1));
    for (let i = 0; i <= a; i++) { G[i][0] = at(i); G[a - i][b] = at(a + b + i); }
    for (let j = 0; j <= b; j++) { G[a][j] = at(a + j); G[0][b - j] = at(2 * a + b + j); }
    for (let i = 1; i < a; i++) {
      for (let j = 1; j < b; j++) {
        const s = i / a, t = j / b;
        G[i][j] = mixVerts(
          [G[i][0], G[i][b], G[0][j], G[a][j], G[0][0], G[a][0], G[0][b], G[a][b]],
          [1 - t, t, 1 - s, s, -(1 - s) * (1 - t), -s * (1 - t), -(1 - s) * t, -s * t],
        );
      }
    }
    const tpl = templateFor(T, L, this.faces[0]);
    for (let i = 0; i < a; i++) {
      for (let j = 0; j < b; j++) {
        const f = tpl.like([G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]]);
        f.tags = null;
        added.push(f);
      }
    }
  }
  if (added.length) {
    for (const f of this.faces) f.sel = false;
    for (const f of added) f.sel = true;
    this.faces.push(...added);
  }
  return this;
};

/**
 * Bridge two edge loops with faces (Blender: Edge > Bridge Edge Loops).
 *   bridgeLoops()                        two selected edge loops (closed or open chains), or
 *                                        when no edges are selected two selected face regions,
 *                                        which are deleted first (a tunnel / handle)
 *   bridgeLoops({ segments: 4, twist: 1 }) intermediate rings; rotate the pairing by `twist`
 * Closed loops are paired with the rotation that gives the shortest bridge. Loops of different
 * length are joined with triangles. The new faces become the face selection.
 */
P.bridgeLoops = function bridgeLoops({ segments = 1, twist = 0 } = {}) {
  let chains = chainEdges(edgePairs(this));
  if (!chains.length) {
    const T0 = topo(this.faces);
    const groups = groupFaces(this, T0, [...T0.E.values()], (f) => f.sel);
    const singles = this.faces.filter((f) => f.sel && !groups.some((g) => g.includes(f))).map((f) => [f]);
    const regions = groups.concat(singles);
    if (regions.length !== 2) throw new Error(`bridgeLoops(): need 2 edge loops or 2 face regions, got ${regions.length} regions`);
    chains = [];
    for (const g of regions) {
      const m = mergeRegion(g);
      if (!m) throw new Error('bridgeLoops(): a face region has holes');
      chains.push({ verts: m.verts, closed: true });
    }
    const kill = new Set(regions.flat());
    this.faces = this.faces.filter((f) => !kill.has(f));
  }
  if (chains.length !== 2) throw new Error(`bridgeLoops(): need exactly 2 edge loops, got ${chains.length}`);
  // the loop with neighbouring faces (if any) fixes the winding: make it the first one
  const T = topo(this.faces);
  const touches = (ch) => ch.verts.some((v, i) => i + 1 < ch.verts.length && T.edge(v, ch.verts[i + 1]));
  const [c1, c2] = !touches(chains[0]) && touches(chains[1]) ? [chains[1], chains[0]] : chains;
  if (c1.closed !== c2.closed) throw new Error('bridgeLoops(): cannot bridge a closed loop with an open chain');
  const closed = c1.closed;
  // Orient both loops along their neighbouring faces; the bridge then pairs them running opposite.
  const alongFaces = (verts) => {
    let vote = 0;
    const n = verts.length, lim = closed ? n : n - 1;
    for (let i = 0; i < lim; i++) {
      const e = T.edge(verts[i], verts[(i + 1) % n]);
      if (e) for (const { f, i: k } of e.faces) vote += f.v[k] === verts[i] ? 1 : -1;
    }
    return vote;
  };
  let L1 = c1.verts, L2 = c2.verts;
  const v1 = alongFaces(L1), v2 = alongFaces(L2);
  if (v1 < 0) L1 = [...L1].reverse();
  if (v2 < 0) L2 = [...L2].reverse();
  const fixed2 = v2 !== 0;
  const n1 = L1.length, n2 = L2.length;
  // Pairing: L1[k] <-> L2[r - k] (L2 runs opposite). Choose r (and direction when free) by length.
  const cost = (A, B, r) => {
    let s = 0;
    if (A.length === B.length) for (let k = 0; k < A.length; k++) s += A[k].p.distanceTo(B[(((r - k) % B.length) + B.length) % B.length].p);
    else for (let k = 0; k < A.length; k++) s += A[k].p.distanceTo(B[(((r - Math.round((k * B.length) / A.length)) % B.length) + B.length) % B.length].p);
    return s;
  };
  let best = null;
  const options = fixed2 ? [L2] : [L2, [...L2].reverse()];
  for (const B of options) {
    const rs = closed ? Array.from({ length: n2 }, (_, r) => r) : [n2 - 1];
    for (const r of rs) {
      const c = cost(L1, B, r);
      if (!best || c < best.c - 1e-9) best = { c, B, r };
    }
  }
  L2 = best.B;
  const r = best.r + (closed ? twist : 0);
  // L2' aligned with L1 (same running direction): M[k] = L2[r - k]
  const M = Array.from({ length: n2 }, (_, k) => L2[(((r - k) % n2) + n2) % n2]);
  const tpl = templateFor(T, L1, null) || templateFor(T, M, null) || this.faces[0];
  const added = [];
  const face = (vs) => { const f = tpl.like(vs); f.tags = null; added.push(f); };
  if (n1 === n2) {
    const rings = [L1];
    for (let s = 1; s < segments; s++) rings.push(L1.map((v, k) => mixVerts([v, M[k]], [1 - s / segments, s / segments])));
    rings.push(M);
    const lim = closed ? n1 : n1 - 1;
    for (let s = 0; s < segments; s++) {
      const A = rings[s], B = rings[s + 1];
      for (let k = 0; k < lim; k++) {
        const k1 = (k + 1) % n1;
        face([A[k1], A[k], B[k], B[k1]]);
      }
    }
  } else {
    // zip two loops of different length with triangles (by normalised arc position)
    const param = (L) => {
      const d = [0];
      const n = L.length, lim = closed ? n : n - 1;
      for (let k = 0; k < lim; k++) d.push(d[k] + L[k].p.distanceTo(L[(k + 1) % n].p));
      const tot = d[d.length - 1] || 1;
      return d.map((x) => x / tot);
    };
    const t1 = param(L1), t2 = param(M);
    const e1 = closed ? n1 : n1 - 1, e2 = closed ? n2 : n2 - 1;
    let i = 0, j = 0;
    while (i < e1 || j < e2) {
      const adv1 = j >= e2 || (i < e1 && t1[i + 1] <= t2[j + 1]);
      if (adv1) { face([L1[(i + 1) % n1], L1[i], M[j % n2]]); i++; }
      else { face([L1[i % n1], M[j], M[(j + 1) % n2]]); j++; }
    }
  }
  for (const f of this.faces) f.sel = false;
  for (const f of added) f.sel = true;
  this.faces.push(...added);
  pruneEdgeData(this);
  return this;
};

// ============================================================ normals / islands

/** Connected face islands (through shared edges, or shared verts when byVerts). */
function faceIslands(faces, byVerts = false) {
  const uf = unionFind(faces.length);
  const first = new Map();
  faces.forEach((f, i) => {
    const n = f.v.length;
    for (let k = 0; k < n; k++) {
      const key = byVerts ? f.v[k] : edgeKey(f.v[k], f.v[(k + 1) % n]);
      const j = first.get(key);
      if (j === undefined) first.set(key, i); else uf.union(i, j);
    }
  });
  const groups = new Map();
  faces.forEach((f, i) => {
    const r = uf.find(i);
    const g = groups.get(r);
    if (g) g.push(f); else groups.set(r, [f]);
  });
  return [...groups.values()];
}

/**
 * Recalculate normals (Blender: Shift+N): make the winding consistent across every connected
 * island of selected faces and point it outward (closed islands: positive signed volume; open
 * islands: Blender's "outermost face faces away from the centre" rule). { inside: true } points
 * them inward (Ctrl+Shift+N).
 */
P.recalcNormals = function recalcNormals({ inside = false } = {}) {
  const sel = this.faces.filter((f) => f.sel);
  const T = topo(sel);
  for (const island of faceIslands(sel)) {
    const flip = new Map([[island[0], false]]);
    const queue = [island[0]];
    while (queue.length) {
      const f = queue.shift();
      const ff = flip.get(f);
      const n = f.v.length;
      for (let i = 0; i < n; i++) {
        const a = f.v[i];
        const e = T.edge(a, f.v[(i + 1) % n]);
        if (e.faces.length !== 2) continue;
        const o = e.faces.find((x) => x.f !== f);
        if (!o || flip.has(o.f)) continue;
        const same = o.f.v[o.i] === a; // both run a->b: inconsistent
        flip.set(o.f, same ? !ff : ff);
        queue.push(o.f);
      }
    }
    for (const f of island) if (flip.get(f)) { f.v.reverse(); if (f.uv) f.uv.reverse(); }
    let outward;
    const closed = island.every((f) => f.v.every((v, i) => T.edge(v, f.v[(i + 1) % f.v.length]).faces.length === 2));
    if (closed) {
      let vol = 0;
      for (const f of island) for (let i = 1; i < f.v.length - 1; i++) vol += f.v[0].p.dot(_a.crossVectors(f.v[i].p, f.v[i + 1].p));
      outward = vol >= 0;
    } else {
      // Blender: area-weighted centre; outermost vertex; its most tangential edge; that edge's
      // face most aligned with the radial direction must face outward.
      const cent = new Vector3();
      let wsum = 0;
      for (const f of island) { const ar = f.area(); cent.addScaledVector(f.center(_a), ar); wsum += ar; }
      if (wsum > 0) cent.multiplyScalar(1 / wsum);
      let bv = null, bd = -1;
      for (const f of island) for (const v of f.v) { const d = v.p.distanceToSquared(cent); if (d > bd + 1e-12) { bd = d; bv = v; } }
      const radial = new Vector3().subVectors(bv.p, cent).normalize();
      let be = null, bed = Infinity;
      for (const e of T.VE.get(bv) || []) {
        if (!e.faces.some((x) => island.includes(x.f))) continue;
        const d = Math.abs(_a.subVectors(other(e, bv).p, bv.p).normalize().dot(radial));
        if (d < bed - 1e-9) { bed = d; be = e; }
      }
      let bf = null, bfd = -1;
      for (const { f } of be.faces) { const d = Math.abs(f.normal(_a).dot(radial)); if (d > bfd) { bfd = d; bf = f; } }
      outward = bf.normal(_a).dot(radial) >= 0;
    }
    if (outward === inside) for (const f of island) { f.v.reverse(); if (f.uv) f.uv.reverse(); }
  }
  return this;
};

/**
 * Split into loose parts (Blender: P > By Loose Parts): returns one new PolyMesh per connected
 * island (faces sharing a vertex), in face order. The mesh itself is left untouched.
 */
P.islands = function islands() {
  return faceIslands(this.faces, true).map((faces) => {
    const m = new PolyMesh();
    m.materials = this.materials;
    m.autoSmoothAngle = this.autoSmoothAngle;
    m.name = this.name;
    m.faces = faces;
    const vs = new Set(faces.flatMap((f) => f.v));
    for (const [k, d] of this.edgeData) if (vs.has(d.a) && vs.has(d.b)) m.edgeData.set(k, d);
    return m.clone();
  });
};

// ============================================================== merge / split

/** Replace vertices (old -> new), cleaning up degenerate faces; keeps edge marks. */
function replaceVerts(mesh, rep) {
  const out = [];
  for (const f of mesh.faces) {
    if (!f.v.some((v) => rep.has(v))) { out.push(f); continue; }
    let v = [], uv = f.uv ? [] : null;
    for (let i = 0; i < f.v.length; i++) {
      const r = rep.get(f.v[i]) || f.v[i];
      if (v.length && v[v.length - 1] === r) continue;
      v.push(r);
      if (uv) uv.push(f.uv[i]);
    }
    while (v.length > 1 && v[0] === v[v.length - 1]) { v.pop(); if (uv) uv.pop(); }
    // pinched polygon (a vertex repeats): split off the loops
    const pieces = [];
    for (let guard = 0; guard < 64; guard++) {
      let cut = null;
      for (let i = 0; i < v.length && !cut; i++) for (let j = i + 1; j < v.length; j++) if (v[i] === v[j]) { cut = [i, j]; break; }
      if (!cut) break;
      const [i, j] = cut;
      pieces.push({ v: v.slice(i, j), uv: uv ? uv.slice(i, j) : null });
      v = v.slice(0, i).concat(v.slice(j));
      if (uv) uv = uv.slice(0, i).concat(uv.slice(j));
    }
    pieces.push({ v, uv });
    for (const p of pieces) {
      if (new Set(p.v).size < 3) continue;
      out.push(p === pieces[pieces.length - 1] ? Object.assign(f, { v: p.v, uv: p.uv }) : f.like(p.v, p.uv));
    }
  }
  mesh.faces = out;
  remapEdgeData(mesh, rep);
}

/**
 * Collapse edges (Blender: Merge > Collapse, bmesh.ops.collapse): every connected group of
 * selected edges merges into one vertex at its centre. collapseEdges({ edges }) takes any
 * selectEdges() selector.
 */
P.collapseEdges = function collapseEdges({ edges } = {}) {
  const pairs = edgePairs(this, edges);
  if (!pairs.length) return this;
  const verts = [...new Set(pairs.flat())];
  const index = new Map(verts.map((v, i) => [v, i]));
  const uf = unionFind(verts.length);
  for (const [a, b] of pairs) uf.union(index.get(a), index.get(b));
  const groups = new Map();
  verts.forEach((v, i) => { const r = uf.find(i); const g = groups.get(r); if (g) g.push(v); else groups.set(r, [v]); });
  const rep = new Map();
  for (const g of groups.values()) {
    const nv = mixVerts(g);
    for (const v of g) rep.set(v, nv);
  }
  replaceVerts(this, rep);
  return this;
};

/**
 * Merge vertices into one (Blender: M).
 *   mergeVerts('center')            the selected verts (see dissolveVerts) at their centre
 *   mergeVerts('first' | 'last')    at the first / last vertex of the given list
 *   mergeVerts([x, y, z])           at a point (Blender: At Cursor)
 *   mergeVerts('collapse')          each connected group of selected edges separately
 *   mergeVerts('center', verts)     verts: Vert[] / positions / (p, vert) => bool / { box }
 * Attributes are averaged (mixVerts) whatever the target position.
 */
P.mergeVerts = function mergeVerts(at = 'center', what) {
  if (at === 'collapse') return this.collapseEdges();
  const verts = pickVerts(this, what);
  if (verts.length < 2) return this;
  const nv = mixVerts(verts);
  if (at === 'first') nv.p.copy(verts[0].p);
  else if (at === 'last') nv.p.copy(verts[verts.length - 1].p);
  else if (isVec(at)) nv.p.copy(vec3(at));
  const rep = new Map(verts.map((v) => [v, nv]));
  replaceVerts(this, rep);
  return this;
};

/**
 * Edge split (Blender: Edge Split modifier / Edge > Edge Split): faces on the two sides of the
 * chosen edges stop sharing vertices, so the mesh opens (or shading breaks) along them.
 *   splitEdges()                      the selected edges
 *   splitEdges('sharp')               edges marked sharp; any selectEdges() selector works
 *   splitEdges({ angle: 30 })         edges sharper than 30 degrees
 * Edge marks are copied onto both sides.
 */
P.splitEdges = function splitEdges(what) {
  const split = new Set(edgePairs(this, what).map(([a, b]) => edgeKey(a, b)));
  if (!split.size) return this;
  const T = topo(this.faces);
  const orig = new Map();
  const corner = new Map(); // face -> per-corner replacement verts
  const touched = new Set();
  for (const k of split) { const e = T.E.get(k); if (e) { touched.add(e.a); touched.add(e.b); } }
  for (const v of touched) {
    const faces = [...new Set(T.VF.get(v) || [])];
    if (faces.length < 2) continue;
    const idx = new Map(faces.map((f, i) => [f, i]));
    const uf = unionFind(faces.length);
    for (const e of T.VE.get(v)) {
      if (split.has(e.key) || e.faces.length !== 2) continue;
      uf.union(idx.get(e.faces[0].f), idx.get(e.faces[1].f));
    }
    const fans = new Map();
    faces.forEach((f, i) => { const r = uf.find(i); if (!fans.has(r)) fans.set(r, []); fans.get(r).push(f); });
    let first = true;
    for (const fan of fans.values()) {
      if (first) { first = false; continue; }
      const nv = v.clone();
      orig.set(nv, v);
      for (const f of fan) {
        let c = corner.get(f);
        if (!c) corner.set(f, (c = [...f.v]));
        for (let i = 0; i < f.v.length; i++) if (f.v[i] === v) c[i] = nv;
      }
    }
  }
  for (const [f, c] of corner) f.v = c;
  copyEdgeDataToSplits(this, orig);
  return this;
};

/**
 * Connect vertices (Blender: J, Connect Vertex Path / bmesh.ops.connect_verts): split every face
 * that holds two or more of the verts along new edges between them (adjacent pairs are skipped;
 * three or more verts in one face cut it in their loop order, leaving an inner polygon).
 *   connectVerts(a, b) | connectVerts([a, b, c]) | connectVerts()   (verts: Vert or [x,y,z];
 *   default: the verts of the selected edges)
 * The new edges become the edge selection.
 */
P.connectVerts = function connectVerts(...args) {
  const list = args.length >= 2 ? args : args.length === 1 ? args[0] : undefined;
  const verts = new Set(pickVerts(this, list));
  const out = [];
  const pairs = [];
  for (const f of this.faces) {
    const n = f.v.length;
    const idx = [];
    for (let i = 0; i < n; i++) if (verts.has(f.v[i])) idx.push(i);
    if (idx.length < 2) { out.push(f); continue; }
    const chords = [];
    for (let k = 0; k < idx.length; k++) {
      if (idx.length === 2 && k === 1) break;
      const i = idx[k], j = idx[(k + 1) % idx.length];
      if ((i + 1) % n === j || (j + 1) % n === i) continue;
      chords.push([f.v[i], f.v[j]]);
    }
    if (!chords.length) { out.push(f); continue; }
    const corners = f.v.map((v, i) => ({ v, uv: f.uv ? f.uv[i] : null }));
    for (const poly of splitPolygon(corners, chords)) out.push(f.like(poly.map((x) => x.v), newFaceUv(poly)));
    pairs.push(...chords);
  }
  this.faces = out;
  return setEdgeSel(this, pairs, false);
};

/**
 * Symmetrize (Blender: Mesh > Symmetrize): cut the mesh at the plane through the origin and
 * replace one half with the mirror image of the other.
 *   symmetrize('+x')   keep the +X half and mirror it onto -X ('-x', '+y', '-y', '+z', '-z')
 * Verts within `threshold` of the plane are snapped onto it and shared by both halves.
 */
P.symmetrize = function symmetrize(direction = '+x', { threshold = 1e-4 } = {}) {
  const sign = direction.startsWith('-') ? -1 : 1;
  const ax = direction.replace(/[+-]/, '');
  const k = { x: 0, y: 1, z: 2 }[ax];
  if (k === undefined) throw new Error(`symmetrize(): bad direction ${direction}`);
  const get = (p) => p.getComponent(k);
  for (const v of this.verts()) if (Math.abs(get(v.p)) <= threshold) v.p.setComponent(k, 0);
  const normal = [0, 0, 0];
  normal[k] = sign;
  this.bisect({ point: [0, 0, 0], normal, clear: 'below', fill: false, eps: threshold * 0.5 });
  for (const v of this.verts()) if (Math.abs(get(v.p)) <= threshold) v.p.setComponent(k, 0);
  const dup = new Map();
  const mirrorV = (v) => {
    if (get(v.p) === 0) return v;
    let d = dup.get(v);
    if (!d) {
      d = v.clone();
      d.p.setComponent(k, -get(d.p));
      if (d.n) d.n.setComponent(k, -d.n.getComponent(k));
      dup.set(v, d);
    }
    return d;
  };
  const copies = [];
  for (const f of this.faces) {
    if (f.v.every((v) => get(v.p) === 0)) continue;
    const g = f.like(f.v.map(mirrorV).reverse(), f.uv ? f.uv.map((u) => [u[0], u[1]]).reverse() : null);
    g.tags = f.tags ? [...f.tags] : null;
    copies.push(g);
  }
  for (const d of [...this.edgeData.values()]) {
    const a = mirrorV(d.a), b = mirrorV(d.b);
    if (a !== d.a || b !== d.b) this.edgeData.set(edgeKey(a, b), { ...d, a, b });
  }
  this.faces.push(...copies);
  pruneEdgeData(this);
  return this;
};

/**
 * Spin (Blender: Spin tool / bmesh.ops.spin): sweep the selected faces around an axis,
 * extruding them `steps` times (a solid; the caps stay selected).
 *   spin({ axis: 'y', angle: Math.PI, steps: 8, center: [0, 0, 0] })
 *   spin({ source: 'edges', ... })   sweep the selected edges instead (an open surface)
 * A full turn (angle = 2 pi) welds the last ring onto the first and drops the caps.
 */
P.spin = function spin({ axis = 'y', angle = Math.PI * 2, steps = 12, center = [0, 0, 0], source = 'faces' } = {}) {
  const ax = axisVector(axis).normalize();
  const c = vec3(center).clone();
  const full = Math.abs(Math.abs(angle) - Math.PI * 2) < 1e-6;
  const rot = (p, s) => p.clone().sub(c).applyQuaternion(new Quaternion().setFromAxisAngle(ax, (angle * s) / steps)).add(c);
  let edges, region = [];
  if (source === 'edges') {
    edges = [];
    const T = topo(this.faces);
    for (const [a, b] of edgePairs(this)) {
      const e = T.edge(a, b);
      // run against the attached face so the new sheet continues its winding
      if (e && e.faces.length) { const { f, i } = e.faces[0]; edges.push([f.v[(i + 1) % f.v.length], f.v[i], f]); }
      else edges.push([a, b, this.faces[0]]);
    }
  } else {
    region = this.faces.filter((f) => f.sel);
    const T = topo(region);
    edges = [];
    for (const e of T.E.values()) if (e.faces.length === 1) { const { f, i } = e.faces[0]; edges.push([f.v[i], f.v[(i + 1) % f.v.length], f]); }
  }
  if (!edges.length) return this;
  const verts = [...new Set(edges.flatMap((e) => [e[0], e[1]]).concat(region.flatMap((f) => f.v)))];
  const rings = [new Map(verts.map((v) => [v, v]))];
  for (let s = 1; s <= steps; s++) {
    if (full && s === steps) { rings.push(rings[0]); break; }
    rings.push(new Map(verts.map((v) => { const d = v.clone(); d.p.copy(rot(v.p, s)); if (d.n) d.n.applyQuaternion(new Quaternion().setFromAxisAngle(ax, (angle * s) / steps)); return [v, d]; })));
  }
  const added = [];
  for (let s = 0; s < steps; s++) {
    const A = rings[s], B = rings[s + 1];
    for (const [a, b, f] of edges) {
      const g = f.like([A.get(a), A.get(b), B.get(b), B.get(a)]);
      g.sel = false;
      added.push(g);
    }
  }
  let flipAll = false;
  if (region.length) {
    // does the sweep move towards the region's normal side? (else every new face is inverted)
    const n = new Vector3(), cen = new Vector3();
    for (const f of region) { n.add(f.areaNormal(_a)); cen.add(f.center(_b)); }
    cen.multiplyScalar(1 / region.length);
    const motion = rot(cen, 0.5).sub(cen);
    flipAll = motion.dot(n) < 0;
    const last = rings[steps];
    const caps = [];
    if (!full) {
      for (const f of region) {
        const start = f.like([...f.v].reverse(), f.uv ? f.uv.map((u) => [...u]).reverse() : null);
        caps.push(start);
        f.v = f.v.map((v) => last.get(v));
      }
      added.push(...caps);
    } else {
      this.faces = this.faces.filter((f) => !f.sel);
    }
    if (flipAll) for (const f of added.concat(full ? [] : region)) { f.v.reverse(); if (f.uv) f.uv.reverse(); }
    for (const f of caps) f.sel = false;
  }
  this.faces.push(...added);
  return this;
};

export { topo, mergeRegion, boundaryLoops };
