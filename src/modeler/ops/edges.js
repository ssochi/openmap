// Edge domain: edge selection and per-edge marks (crease, sharp, seam, bevel weight),
// plus vertex groups. Marks are stored sparsely in mesh.edgeData and follow the two
// vertices of the edge: they survive transforms, extrude / inset, clone, join, mirror
// and subsurf (both halves of a split edge inherit the marks).
import { Vector3 } from 'three';
import { PolyMesh, edgeKey } from '../PolyMesh.js';
import { vec3 } from '../math.js';

const P = PolyMesh.prototype;
const _a = new Vector3();
const _b = new Vector3();
const ATTRS = ['crease', 'sharp', 'seam', 'bevel', 'sel'];

/**
 * Edge list with geometry: [{ a, b, faces, data, key, boundary, angle (degrees between the two
 * face normals; 180 on boundary / non-manifold edges), length }].
 */
P.edgeList = function edgeList() {
  const out = [];
  for (const e of this.edges().values()) {
    e.key = edgeKey(e.a, e.b);
    e.boundary = e.faces.length === 1;
    e.length = e.a.p.distanceTo(e.b.p);
    if (e.faces.length === 2) {
      const d = e.faces[0].f.normal(_a).dot(e.faces[1].f.normal(_b));
      e.angle = (Math.acos(Math.min(1, Math.max(-1, d))) * 180) / Math.PI;
    } else e.angle = 180;
    out.push(e);
  }
  return out;
};

function edgePredicate(mesh, what) {
  if (typeof what === 'function') return what;
  if (what === 'all' || what === undefined || what === null) return () => true;
  if (what === 'boundary') return (e) => e.boundary;
  if (what === 'selected') return (e) => !!e.data?.sel;
  if (what === 'faceSel') return (e) => e.faces.some((x) => x.f.sel);
  if (what === 'selBoundary') return (e) => e.faces.filter((x) => x.f.sel).length === 1;
  if (typeof what === 'string') return (e) => !!e.data?.[what]; // 'sharp' | 'seam' | 'crease' | 'bevel'
  const tests = [];
  if (what.angle !== undefined) tests.push((e) => !e.boundary && e.angle > what.angle);
  if (what.maxAngle !== undefined) tests.push((e) => e.angle <= what.maxAngle);
  if (what.boundary !== undefined) tests.push((e) => e.boundary === what.boundary);
  if (what.dir) {
    const d = vec3(what.dir).clone().normalize();
    const minDot = what.minDot ?? 0.9;
    tests.push((e) => Math.abs(_a.subVectors(e.b.p, e.a.p).normalize().dot(d)) >= minDot);
  }
  if (what.box) {
    const [lo, hi] = what.box;
    const inside = (p) => p.x >= lo[0] && p.x <= hi[0] && p.y >= lo[1] && p.y <= hi[1] && p.z >= lo[2] && p.z <= hi[2];
    tests.push((e) => inside(e.a.p) && inside(e.b.p));
  }
  if (what.faceSel) tests.push((e) => e.faces.some((x) => x.f.sel));
  if (what.selBoundary) tests.push((e) => e.faces.filter((x) => x.f.sel).length === 1);
  if (what.mark) tests.push((e) => !!e.data?.[what.mark]);
  return (e) => tests.every((t) => t(e));
}

function prune(mesh, d) {
  if (ATTRS.every((k) => !d[k])) mesh.edgeData.delete(edgeKey(d.a, d.b));
}

/**
 * Replace the edge selection (Blender: edge select mode).
 *   selectEdges('all' | 'boundary' | 'faceSel' | 'selBoundary' | 'sharp' | 'seam' | 'crease' | 'bevel')
 *   selectEdges({ angle: 30 })                 edges sharper than 30 degrees
 *   selectEdges({ dir: [0,1,0], minDot: 0.9 }) edges parallel to a direction
 *   selectEdges({ box: [[x0,y0,z0],[x1,y1,z1]] }) both ends inside a box
 *   selectEdges(e => e.length > 1)             predicate on edgeList() records
 * Object keys combine with AND. Pass { add: true } as the 2nd argument to extend the selection.
 */
P.selectEdges = function selectEdges(what, { add = false } = {}) {
  if (!add) this.selectNoEdges();
  const pred = edgePredicate(this, what);
  for (const e of this.edgeList()) if (pred(e)) this.edgeInfo(e.a, e.b, true).sel = true;
  return this;
};

P.deselectEdges = function deselectEdges(what) {
  const pred = edgePredicate(this, what);
  for (const e of this.edgeList()) {
    if (e.data?.sel && pred(e)) { e.data.sel = false; prune(this, e.data); }
  }
  return this;
};

P.selectNoEdges = function selectNoEdges() {
  for (const d of [...this.edgeData.values()]) if (d.sel) { d.sel = false; prune(this, d); }
  return this;
};

/** Selected edges as edgeList() records. */
P.selectedEdges = function selectedEdges() {
  return this.edgeList().filter((e) => e.data?.sel);
};

/**
 * Mark edges (Blender: Edge Crease, Mark Sharp, Mark Seam, Bevel Weight).
 *   markEdges({ crease: 1 })                 on the selected edges
 *   markEdges({ sharp: true }, { angle: 40 }) on the edges matching the 2nd argument (as selectEdges)
 * crease 0..1 is honoured by subsurf(), sharp by smooth shading, seam by the UV tools and
 * bevel (0..1 weight) by bevel({ limit: 'weight' }). Falsy values clear a mark.
 */
P.markEdges = function markEdges(attrs, what = 'selected') {
  const pred = edgePredicate(this, what);
  for (const e of this.edgeList()) {
    if (!pred(e)) continue;
    const d = this.edgeInfo(e.a, e.b, true);
    Object.assign(d, attrs);
    prune(this, d);
  }
  return this;
};

/** Remove marks: clearEdgeMarks() removes everything but the selection, clearEdgeMarks('crease') one kind. */
P.clearEdgeMarks = function clearEdgeMarks(kind = null) {
  for (const d of [...this.edgeData.values()]) {
    for (const k of ATTRS) if (k !== 'sel' && (kind === null || kind === k)) delete d[k];
    prune(this, d);
  }
  return this;
};

// ------------------------------------------------------------ vertex groups

/**
 * Vertex group weights (Blender: Vertex Groups / weight paint).
 *   weight('top', 1, { sel: true })                 assign to the verts of the selected faces
 *   weight('top', (p, vert) => smoothstep(0, 2, p.y)) procedural
 * Weights are interpolated by every operator that creates vertices. Use them with masked().
 */
P.weight = function weight(name, value = 1, { sel = false } = {}) {
  const verts = sel ? this.selectedVerts() : this.verts();
  for (const v of verts) {
    const w = typeof value === 'function' ? value(v.p, v) : value;
    if (!v.g) v.g = {};
    v.g[name] = w;
  }
  return this;
};

/** Weight of a vertex in a group (0 when unassigned). */
export const weightOf = (v, name) => (v.g && v.g[name]) || 0;

/**
 * Run a deformation and keep only a weighted part of it (Blender: the "Vertex Group" field of a
 * modifier, or proportional editing).
 *   masked('top', m => m.twist(1.2))
 *   masked((p, vert) => smoothstep(0, 1, p.y), m => m.displace({ ... }))
 * The callback must not add or remove vertices.
 */
P.masked = function masked(group, fn) {
  const verts = this.verts();
  const w = verts.map((v) => (typeof group === 'function' ? group(v.p, v) : weightOf(v, group)));
  const before = verts.map((v) => v.p.clone());
  fn(this);
  verts.forEach((v, i) => { v.p.lerpVectors(before[i], v.p, Math.min(1, Math.max(0, w[i]))); });
  return this;
};
