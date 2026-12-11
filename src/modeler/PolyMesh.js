// PolyMesh - an n-gon polygon mesh in the spirit of Blender's BMesh.
//
// A PolyMesh is a list of faces; every face references shared Vert objects.
// Editing works like Blender's edit mode: there is a face selection, edit
// operators act on the selection, and modifiers act on the whole mesh.
// All methods mutate the mesh and return `this`, so they chain:
//
//   box({ size: 1 }).select(f => f.normal().y > 0.9).inset(0.2).extrude(0.5).subsurf(2)
//
// Coordinates are three.js style: Y is up, 1 unit = 1 metre.
import { BufferAttribute, BufferGeometry, Color, Matrix3, Matrix4, ShapeUtils, Vector2, Vector3 } from 'three';
import { color as toColor, vec3 } from './math.js';

const _a = new Vector3();
const _b = new Vector3();

let nextVertId = 1;

/** Canonical key of the undirected edge a-b (stable for the lifetime of the two verts). */
export const edgeKey = (a, b) => (a.id < b.id ? `${a.id}_${b.id}` : `${b.id}_${a.id}`);

/** A mesh vertex. Attributes live directly on the vertex (point domain). */
export class Vert {
  constructor(p) {
    this.id = nextVertId++; // unique, never reused
    this.g = null; // { groupName: weight } | null  (vertex groups)
    this.p = p; // Vector3 position
    this.col = null; // THREE.Color | null   (vertex color)
    this.wind = 0; // 0..1 sway weight consumed by the wind shader
    this.n = null; // Vector3 | null       (custom normal override)
    this.i = -1; // scratch index, valid after mesh.verts()
  }

  clone() {
    const v = new Vert(this.p.clone());
    if (this.col) v.col = this.col.clone();
    v.wind = this.wind;
    if (this.n) v.n = this.n.clone();
    if (this.g) v.g = { ...this.g };
    return v;
  }
}

/** Blend several verts into a new one (position and all attributes). */
export function mixVerts(verts, weights = null) {
  const p = new Vector3();
  let col = null;
  let n = null;
  let wind = 0;
  const hasCol = verts.some((v) => v.col);
  const hasN = verts.every((v) => v.n);
  if (hasCol) col = new Color(0, 0, 0);
  if (hasN) n = new Vector3();
  const w0 = 1 / verts.length;
  for (let k = 0; k < verts.length; k++) {
    const v = verts[k];
    const w = weights ? weights[k] : w0;
    p.addScaledVector(v.p, w);
    wind += v.wind * w;
    if (hasCol) {
      const c = v.col || WHITE;
      col.r += c.r * w;
      col.g += c.g * w;
      col.b += c.b * w;
    }
    if (hasN) n.addScaledVector(v.n, w);
  }
  const out = new Vert(p);
  out.col = col;
  out.wind = wind;
  if (n) out.n = n.normalize();
  for (let k = 0; k < verts.length; k++) {
    const g = verts[k].g;
    if (!g) continue;
    const w = weights ? weights[k] : w0;
    if (!out.g) out.g = {};
    for (const name in g) out.g[name] = (out.g[name] || 0) + g[name] * w;
  }
  return out;
}

const WHITE = new Color(1, 1, 1);

export class Face {
  constructor(v, mat = 0, smooth = false, uv = null) {
    this.v = v; // Vert[] counter-clockwise seen from outside
    this.mat = mat; // material slot index
    this.smooth = smooth;
    this.uv = uv; // [u,v][] per corner | null
    this.col = null; // THREE.Color | null, overrides vertex colors (face domain)
    this.sel = true;
    this.tags = null; // string[] | null   (named face sets)
  }

  /** New face that inherits material/shading/selection/tags from this one. */
  like(v, uv = null) {
    const f = new Face(v, this.mat, this.smooth, uv);
    f.col = this.col;
    f.sel = this.sel;
    f.tags = this.tags;
    return f;
  }

  /** Unit normal (Newell's method - robust for n-gons). */
  normal(target = new Vector3()) {
    return this.areaNormal(target).normalize();
  }

  /** Normal scaled by twice the face area. */
  areaNormal(target = new Vector3()) {
    const v = this.v;
    let x = 0, y = 0, z = 0;
    for (let i = 0, n = v.length; i < n; i++) {
      const a = v[i].p, b = v[(i + 1) % n].p;
      x += (a.y - b.y) * (a.z + b.z);
      y += (a.z - b.z) * (a.x + b.x);
      z += (a.x - b.x) * (a.y + b.y);
    }
    return target.set(x, y, z);
  }

  area() {
    return this.areaNormal(_a).length() * 0.5;
  }

  center(target = new Vector3()) {
    target.set(0, 0, 0);
    for (const v of this.v) target.add(v.p);
    return target.multiplyScalar(1 / this.v.length);
  }

  hasTag(tag) {
    return this.tags !== null && this.tags.includes(tag);
  }
}

export class PolyMesh {
  constructor() {
    this.faces = [];
    /** Material descriptors, indexed by Face.mat. See render/materials.js. */
    this.materials = [{}];
    /** Auto-smooth angle in radians (null = smooth faces are smooth everywhere). */
    this.autoSmoothAngle = null;
    this.name = '';
    /**
     * Sparse per-edge data (Blender: edge crease / sharp / seam / bevel weight / edge selection).
     * Map<edgeKey(a, b), { a, b, crease?, sharp?, seam?, bevel?, sel? }>. See ops/edges.js.
     */
    this.edgeData = new Map();
  }

  /** Edge data record for a-b (or null). Pass create = true to make one. */
  edgeInfo(a, b, create = false) {
    const key = edgeKey(a, b);
    let d = this.edgeData.get(key);
    if (!d && create) this.edgeData.set(key, (d = { a, b }));
    return d || null;
  }

  // ---------------------------------------------------------------- building

  /** Add a face from Vert objects. opts: { mat, smooth, uv, col } */
  addFace(verts, opts = {}) {
    const f = new Face(verts, opts.mat ?? 0, opts.smooth ?? false, opts.uv ?? null);
    if (opts.col) f.col = toColor(opts.col);
    this.faces.push(f);
    return f;
  }

  /** Build from raw arrays: positions [[x,y,z]...], faces [[i,j,k,...]...]. */
  static fromData(positions, faces, opts = {}) {
    const m = new PolyMesh();
    const verts = positions.map((p) => new Vert(vec3(p).clone()));
    for (const f of faces) m.addFace(f.map((i) => verts[i]), opts);
    return m;
  }

  /** Unique vertices in first-use order. Also refreshes Vert.i indices. */
  verts() {
    const out = [];
    const faces = this.faces;
    for (let i = 0; i < faces.length; i++) for (const v of faces[i].v) v.i = -1;
    for (let i = 0; i < faces.length; i++) {
      for (const v of faces[i].v) if (v.i < 0) { v.i = out.length; out.push(v); }
    }
    return out;
  }

  clone() {
    const m = new PolyMesh();
    m.materials = this.materials.map((d) => ({ ...d }));
    m.autoSmoothAngle = this.autoSmoothAngle;
    m.name = this.name;
    const map = new Map();
    for (const f of this.faces) {
      const v = f.v.map((x) => {
        let y = map.get(x);
        if (!y) map.set(x, (y = x.clone()));
        return y;
      });
      const g = f.like(v, f.uv ? f.uv.map((u) => [u[0], u[1]]) : null);
      g.tags = f.tags ? [...f.tags] : null;
      m.faces.push(g);
    }
    for (const d of this.edgeData.values()) {
      const a = map.get(d.a), b = map.get(d.b);
      if (a && b) m.edgeData.set(edgeKey(a, b), { ...d, a, b });
    }
    return m;
  }

  /**
   * Append copies of other meshes (Blender: Join). Material slots are merged
   * by value. An optional Matrix4 transforms the incoming geometry.
   */
  join(other, matrix = null) {
    if (Array.isArray(other)) {
      for (const o of other) this.join(o, matrix);
      return this;
    }
    const src = other.clone();
    if (matrix) src.applyMatrix(matrix);
    const remap = src.materials.map((d) => this.materialSlot(d));
    if (src.autoSmoothAngle !== null && this.autoSmoothAngle === null) this.autoSmoothAngle = src.autoSmoothAngle;
    for (const f of src.faces) {
      f.mat = remap[f.mat] ?? 0;
      this.faces.push(f);
    }
    for (const [key, d] of src.edgeData) this.edgeData.set(key, d);
    return this;
  }

  /** Find or create the slot index for a material descriptor. */
  materialSlot(desc) {
    const key = JSON.stringify(desc);
    let i = this.materials.findIndex((d) => JSON.stringify(d) === key);
    if (i < 0) {
      // Reuse the untouched default slot when nothing references it.
      if (this.materials.length === 1 && key !== '{}' && JSON.stringify(this.materials[0]) === '{}' &&
        !this.faces.some((f) => f.mat === 0)) {
        this.materials[0] = { ...desc };
        return 0;
      }
      i = this.materials.length;
      this.materials.push({ ...desc });
    }
    return i;
  }

  // --------------------------------------------------------------- selection

  selected() {
    return this.faces.filter((f) => f.sel);
  }

  selectAll() {
    for (const f of this.faces) f.sel = true;
    return this;
  }

  selectNone() {
    for (const f of this.faces) f.sel = false;
    return this;
  }

  invertSelection() {
    for (const f of this.faces) f.sel = !f.sel;
    return this;
  }

  /**
   * Replace the selection.
   *   select('name')                  faces tagged by remember('name') or by an operator
   *   select(f => f.normal().y > .9)  predicate (face, index)
   *   select({ normal: [0,1,0], minDot: 0.9 })   faces facing a direction
   *   select({ mat: 1 })              faces in a material slot
   *   select({ box: [[x0,y0,z0],[x1,y1,z1]] })   faces whose centre is inside a box
   */
  select(what) {
    const pred = this._facePredicate(what);
    this.faces.forEach((f, i) => { f.sel = !!pred(f, i); });
    return this;
  }

  /** Add to the selection (same arguments as select). */
  selectMore(what) {
    const pred = this._facePredicate(what);
    this.faces.forEach((f, i) => { if (pred(f, i)) f.sel = true; });
    return this;
  }

  /** Remove from the selection (same arguments as select). */
  deselect(what) {
    const pred = this._facePredicate(what);
    this.faces.forEach((f, i) => { if (pred(f, i)) f.sel = false; });
    return this;
  }

  _facePredicate(what) {
    if (typeof what === 'function') return what;
    if (typeof what === 'string') return (f) => f.hasTag(what);
    if (what && what.normal) {
      const d = vec3(what.normal).clone().normalize();
      const minDot = what.minDot ?? 0.9;
      return (f) => f.normal(_a).dot(d) >= minDot;
    }
    if (what && what.mat !== undefined) return (f) => f.mat === what.mat;
    if (what && what.box) {
      const lo = vec3(what.box[0]), hi = vec3(what.box[1]);
      return (f) => {
        const c = f.center(_a);
        return c.x >= lo.x && c.x <= hi.x && c.y >= lo.y && c.y <= hi.y && c.z >= lo.z && c.z <= hi.z;
      };
    }
    throw new Error('select(): unsupported selector');
  }

  /** Grow the selection by one ring of faces (Blender: Ctrl +). */
  growSelection() {
    const touched = new Set();
    for (const f of this.faces) if (f.sel) for (const v of f.v) touched.add(v);
    for (const f of this.faces) if (!f.sel && f.v.some((v) => touched.has(v))) f.sel = true;
    return this;
  }

  /** Tag the selected faces with a name so they can be re-selected later. */
  remember(name) {
    for (const f of this.faces) {
      if (f.sel && !f.hasTag(name)) f.tags = f.tags ? [...f.tags, name] : [name];
    }
    return this;
  }

  /** Remove a tag from every face. */
  forget(name) {
    for (const f of this.faces) if (f.hasTag(name)) f.tags = f.tags.filter((t) => t !== name);
    return this;
  }

  /** Unique verts used by the selected faces. */
  selectedVerts() {
    const set = new Set();
    for (const f of this.faces) if (f.sel) for (const v of f.v) set.add(v);
    return [...set];
  }

  // -------------------------------------------------------------- transforms

  applyMatrix(m) {
    const nm = new Matrix3().getNormalMatrix(m);
    for (const v of this.verts()) {
      v.p.applyMatrix4(m);
      if (v.n) v.n.applyMatrix3(nm).normalize();
    }
    if (m.determinant() < 0) this.flip(true);
    return this;
  }

  translate(x, y, z) {
    const d = typeof x === 'number' ? _a.set(x, y ?? 0, z ?? 0) : vec3(x);
    for (const v of this.verts()) v.p.add(d);
    return this;
  }

  /** scale(2) | scale(1, 2, 1) | scale([1,2,1]) - about the origin. */
  scale(x, y, z) {
    const s = typeof x === 'number' ? new Vector3(x, y ?? x, z ?? x) : vec3(x);
    return this.applyMatrix(new Matrix4().makeScale(s.x, s.y, s.z));
  }

  /** Rotate about an axis ('x' | 'y' | 'z' | [x,y,z]) by radians, around the origin. */
  rotate(axis, angle) {
    const ax = typeof axis === 'string'
      ? new Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0)
      : vec3(axis).clone().normalize();
    return this.applyMatrix(new Matrix4().makeRotationAxis(ax, angle));
  }

  rotateX(a) { return this.rotate('x', a); }
  rotateY(a) { return this.rotate('y', a); }
  rotateZ(a) { return this.rotate('z', a); }

  /** Arbitrary per-vertex deformation: fn(p: Vector3, vert, index). Mutate p in place. */
  warp(fn) {
    this.verts().forEach((v, i) => {
      const r = fn(v.p, v, i);
      if (r && r.isVector3 && r !== v.p) v.p.copy(r);
    });
    return this;
  }

  /** Reverse face winding (Blender: Flip Normals). all=false flips only the selection. */
  flip(all = false) {
    for (const f of this.faces) {
      if (!all && !f.sel) continue;
      f.v.reverse();
      if (f.uv) f.uv.reverse();
    }
    return this;
  }

  bounds() {
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const v of this.verts()) { min.min(v.p); max.max(v.p); }
    return { min, max, size: max.clone().sub(min), center: min.clone().add(max).multiplyScalar(0.5) };
  }

  /** Move the mesh so its lowest point sits on y = 0 (and optionally centre x/z). */
  toGround(centerXZ = false) {
    const b = this.bounds();
    return this.translate(centerXZ ? -b.center.x : 0, -b.min.y, centerXZ ? -b.center.z : 0);
  }

  // ---------------------------------------------------------------- topology

  /**
   * Edge adjacency. Returns Map<key, { a, b, faces: [{ f, i }], data }> where i is
   * the index of the edge's first vertex inside face f (edge = f.v[i] -> f.v[i+1])
   * and data is the edge's edgeData record (or null). Look an edge up with
   * map.get(a.i < b.i ? a.i * count + b.i : b.i * count + a.i), count = verts().length.
   */
  edges() {
    const count = this.verts().length;
    const map = new Map();
    const marked = this.edgeData.size > 0;
    for (const f of this.faces) {
      const n = f.v.length;
      for (let i = 0; i < n; i++) {
        const a = f.v[i], b = f.v[(i + 1) % n];
        const key = a.i < b.i ? a.i * count + b.i : b.i * count + a.i;
        let e = map.get(key);
        if (!e) map.set(key, (e = { a, b, faces: [], data: marked ? this.edgeData.get(edgeKey(a, b)) || null : null }));
        e.faces.push({ f, i });
      }
    }
    return map;
  }

  /** Area-weighted vertex normals, indexed by Vert.i. */
  vertexNormals() {
    const verts = this.verts();
    const normals = verts.map(() => new Vector3());
    for (const f of this.faces) {
      f.areaNormal(_a);
      for (const v of f.v) normals[v.i].add(_a);
    }
    for (const n of normals) n.normalize();
    return normals;
  }

  /** Signed volume (positive when normals point outward on a closed mesh). */
  volume() {
    let vol = 0;
    for (const f of this.faces) {
      const p0 = f.v[0].p;
      for (let i = 1; i < f.v.length - 1; i++) {
        vol += p0.dot(_a.crossVectors(f.v[i].p, f.v[i + 1].p));
      }
    }
    return vol / 6;
  }

  /** Counts for debugging / tests. boundary = edges with a single face. */
  stats() {
    const edges = this.edges();
    let boundary = 0, nonManifold = 0;
    for (const e of edges.values()) {
      if (e.faces.length === 1) boundary++;
      else if (e.faces.length > 2) nonManifold++;
    }
    let tris = 0;
    for (const f of this.faces) tris += f.v.length - 2;
    return { verts: this.verts().length, faces: this.faces.length, edges: edges.size, tris, boundary, nonManifold };
  }

  // ------------------------------------------------------------------ output

  /**
   * Bake to a THREE.BufferGeometry (indexed, with material groups).
   * Attributes: position, normal, and when present uv, color, wind.
   */
  toGeometry() {
    const verts = this.verts();
    const faces = [...this.faces].sort((a, b) => a.mat - b.mat);
    const hasUv = faces.some((f) => f.uv);
    const hasCol = faces.some((f) => f.col) || verts.some((v) => v.col);
    const hasWind = verts.some((v) => v.wind !== 0);
    const cosLimit = this.autoSmoothAngle === null ? -2 : Math.cos(this.autoSmoothAngle);

    // Per-vertex list of smooth faces with their area normals.
    const fn = new Map();
    const incident = verts.map(() => []);
    for (const f of faces) {
      const an = f.areaNormal(new Vector3());
      const unit = an.clone().normalize();
      fn.set(f, { an, unit });
      if (f.smooth) for (let k = 0; k < f.v.length; k++) incident[f.v[k].i].push({ f, k });
    }
    const sharpEdges = [...this.edgeData.values()].some((d) => d.sharp);

    // Smooth fans (Blender's split normals): around every vertex, neighbouring smooth faces
    // share a normal unless the edge between them is marked sharp or exceeds the auto-smooth
    // angle. Returns Map<Face, Vector3> for vertex v, computed once per vertex.
    const fanCache = new Array(verts.length).fill(null);
    const fans = (v) => {
      let out = fanCache[v.i];
      if (out) return out;
      const list = incident[v.i];
      const parent = list.map((_, i) => i);
      const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
      const spokes = new Map(); // neighbour vert -> indices of faces using the edge v-neighbour
      list.forEach(({ f, k }, i) => {
        const n = f.v.length;
        for (const o of [f.v[(k + 1) % n], f.v[(k + n - 1) % n]]) {
          const arr = spokes.get(o);
          if (arr) arr.push(i); else spokes.set(o, [i]);
        }
      });
      for (const [o, arr] of spokes) {
        if (arr.length !== 2) continue;
        if (sharpEdges && this.edgeData.get(edgeKey(v, o))?.sharp) continue;
        if (fn.get(list[arr[0]].f).unit.dot(fn.get(list[arr[1]].f).unit) < cosLimit) continue;
        parent[find(arr[0])] = find(arr[1]);
      }
      const sums = new Map();
      list.forEach(({ f }, i) => {
        const r = find(i);
        let sum = sums.get(r);
        if (!sum) sums.set(r, (sum = new Vector3()));
        sum.add(fn.get(f).an);
      });
      out = new Map();
      list.forEach(({ f }, i) => out.set(f, sums.get(find(i))));
      for (const sum of sums.values()) sum.normalize();
      return (fanCache[v.i] = out);
    };

    const position = [], normal = [], uv = [], col = [], wind = [], index = [];
    const variants = verts.map(() => []); // per vertex: emitted [nx,ny,nz,u,v,r,g,b,index]
    const n = new Vector3();
    const groups = [];
    let group = null;

    const corner = (f, k) => {
      const v = f.v[k];
      if (v.n) n.copy(v.n);
      else if (!f.smooth) n.copy(fn.get(f).unit);
      else {
        n.copy(fans(v).get(f));
        if (n.lengthSq() < 1e-20) n.copy(fn.get(f).unit);
      }
      const u0 = f.uv ? f.uv[k][0] : 0, v0 = f.uv ? f.uv[k][1] : 0;
      const c = f.col || v.col || WHITE;
      const list = variants[v.i];
      for (let j = 0; j < list.length; j++) {
        const e = list[j];
        if (Math.abs(e[0] - n.x) < 1e-4 && Math.abs(e[1] - n.y) < 1e-4 && Math.abs(e[2] - n.z) < 1e-4 &&
          Math.abs(e[3] - u0) < 1e-5 && Math.abs(e[4] - v0) < 1e-5 &&
          Math.abs(e[5] - c.r) < 1e-3 && Math.abs(e[6] - c.g) < 1e-3 && Math.abs(e[7] - c.b) < 1e-3) return e[8];
      }
      const id = position.length / 3;
      position.push(v.p.x, v.p.y, v.p.z);
      normal.push(n.x, n.y, n.z);
      if (hasUv) uv.push(u0, v0);
      if (hasCol) col.push(c.r, c.g, c.b);
      if (hasWind) wind.push(v.wind);
      list.push([n.x, n.y, n.z, u0, v0, c.r, c.g, c.b, id]);
      return id;
    };

    for (const f of faces) {
      if (f.v.length < 3) continue;
      if (!group || group.materialIndex !== f.mat) {
        group = { start: index.length, count: 0, materialIndex: f.mat };
        groups.push(group);
      }
      const ids = f.v.map((_, k) => corner(f, k));
      for (const t of triangulateFace(f, fn.get(f).unit)) {
        index.push(ids[t[0]], ids[t[1]], ids[t[2]]);
        group.count += 3;
      }
    }

    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
    if (hasUv) g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    if (hasCol) g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    if (hasWind) g.setAttribute('wind', new BufferAttribute(new Float32Array(wind), 1));
    const count = position.length / 3;
    g.setIndex(new BufferAttribute(count > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
    for (const gr of groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const _basisU = new Vector3();
const _basisV = new Vector3();

/** Triangulate one face; returns index triples into face.v. */
export function triangulateFace(f, unitNormal) {
  const v = f.v;
  const n = v.length;
  if (n === 3) return [[0, 1, 2]];
  if (n === 4) {
    // Split along the shorter diagonal (matches Blender's "shortest diagonal").
    const d02 = v[0].p.distanceToSquared(v[2].p);
    const d13 = v[1].p.distanceToSquared(v[3].p);
    return d02 <= d13 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]];
  }
  // n-gon: ear clipping in the face plane.
  const nn = unitNormal || f.normal(new Vector3());
  _basisU.set(Math.abs(nn.x) < 0.9 ? 1 : 0, Math.abs(nn.x) < 0.9 ? 0 : 1, 0);
  _basisU.cross(nn).normalize();
  _basisV.crossVectors(nn, _basisU);
  const pts = v.map((x) => new Vector2(x.p.dot(_basisU), x.p.dot(_basisV)));
  const tris = ShapeUtils.triangulateShape(pts, []);
  const out = [];
  for (const t of tris) {
    const a = pts[t[0]], b = pts[t[1]], c = pts[t[2]];
    const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    out.push(area >= 0 ? [t[0], t[1], t[2]] : [t[0], t[2], t[1]]);
  }
  if (out.length === 0) for (let i = 1; i < n - 1; i++) out.push([0, i, i + 1]);
  return out;
}
