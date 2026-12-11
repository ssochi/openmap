// Modifiers (Blender: Properties > Modifiers). They act on the whole mesh.
import { Matrix4, Vector3 } from 'three';
import { edgeKey, PolyMesh, mixVerts } from '../PolyMesh.js';
import { Noise, TAU, axisVector, lerp, vec3 } from '../math.js';

const P = PolyMesh.prototype;
const _a = new Vector3();
const _b = new Vector3();

const AXES = { x: 0, y: 1, z: 2 };
const comp = (p, i) => (i === 0 ? p.x : i === 1 ? p.y : p.z);
const setComp = (p, i, v) => { if (i === 0) p.x = v; else if (i === 1) p.y = v; else p.z = v; };

/**
 * Subdivision Surface (Catmull-Clark). subsurf(2) | subsurf(levels, { simple, crease })
 * simple: true subdivides without smoothing (Blender's "Simple" mode).
 * crease: angle in degrees - edges sharper than this stay hard (like fully
 *         creased edges), so boxes keep their corners while curved parts smooth.
 * Vertex colours, wind weights, UVs, selection and tags are interpolated.
 */
P.subsurf = function subsurf(levels = 1, { simple = false, crease = null } = {}) {
  // Edge sharpness in OpenSubdiv terms: >= 1 is fully sharp at this level, it drops by one per
  // level. Blender maps an edge crease c (0..1) to sharpness c * c * 10; c = 1 never softens.
  let sharp = null;
  const creased = [...this.edgeData.values()].some((d) => d.crease > 0);
  if ((crease !== null || creased) && !simple) {
    sharp = new Map();
    const cosLimit = crease === null ? -2 : Math.cos((crease * Math.PI) / 180);
    for (const e of this.edges().values()) {
      if (e.faces.length !== 2) continue;
      const c = e.data?.crease || 0;
      if (c >= 1 || e.faces[0].f.normal(_a).dot(e.faces[1].f.normal(_b)) < cosLimit) markSharp(sharp, e.a, e.b, Infinity);
      else if (c > 0) markSharp(sharp, e.a, e.b, c * c * 10);
    }
  }
  for (let l = 0; l < levels; l++) subdivideOnce(this, simple, sharp);
  return this;
};

function markSharp(sharp, a, b, s) {
  if (!sharp.has(a)) sharp.set(a, new Map());
  if (!sharp.has(b)) sharp.set(b, new Map());
  sharp.get(a).set(b, s);
  sharp.get(b).set(a, s);
}

function subdivideOnce(mesh, simple, sharp) {
  const verts = mesh.verts();
  const count = verts.length;
  const edges = mesh.edges();
  const facePoint = new Map();
  for (const f of mesh.faces) facePoint.set(f, mixVerts(f.v));
  for (const e of edges.values()) {
    e.point = mixVerts([e.a, e.b]);
    e.mid = e.point.p.clone();
    // e.s: sharpness (Infinity on boundaries), e.w: how sharp the edge is at this level (0..1).
    e.s = e.faces.length !== 2 ? Infinity : (sharp !== null && sharp.get(e.a)?.get(e.b)) || 0;
    e.w = Math.min(1, e.s);
    e.hard = e.w >= 1;
    if (!simple && !e.hard) {
      // smooth rule: (a + b + f1 + f2) / 4, blended towards the midpoint by the sharpness
      const sm = e.mid.clone().multiplyScalar(2).add(facePoint.get(e.faces[0].f).p).add(facePoint.get(e.faces[1].f).p).multiplyScalar(0.25);
      e.point.p.lerpVectors(sm, e.mid, e.w);
    }
  }
  if (!simple) {
    const acc = verts.map(() => ({ F: new Vector3(), nf: 0, R: new Vector3(), ne: 0, B: new Vector3(), nb: 0, w: 0, open: false }));
    for (const f of mesh.faces) {
      const fp = facePoint.get(f).p;
      for (const v of f.v) { acc[v.i].F.add(fp); acc[v.i].nf++; }
    }
    for (const e of edges.values()) {
      for (const v of [e.a, e.b]) {
        const a = acc[v.i];
        a.R.add(e.mid); a.ne++;
        if (e.w > 0) { a.B.add(e.mid); a.nb++; a.w += e.w; }
        if (e.faces.length !== 2) a.open = true;
      }
    }
    const next = verts.map((v) => {
      const a = acc[v.i];
      const n = a.ne;
      const regular = n >= 3 && a.nf === n && !a.open;
      const smoothP = regular
        ? a.F.clone().multiplyScalar(1 / (n * n)).addScaledVector(a.R, 2 / (n * n)).addScaledVector(v.p, (n - 3) / n)
        : v.p.clone();
      if (a.nb < 2) return a.open ? v.p.clone() : smoothP;
      const w = a.w / a.nb; // vertex sharpness = mean of its sharp edges
      // Crease / boundary rule: 3/4 P + 1/8 (B1 + B2) == 1/2 P + 1/4 (mid1 + mid2); 3+ sharp edges: corner.
      const sharpP = a.nb === 2 ? v.p.clone().multiplyScalar(0.5).addScaledVector(a.B, 0.25) : v.p.clone();
      return w >= 1 || !regular ? sharpP : smoothP.lerp(sharpP, w);
    });
    verts.forEach((v, i) => v.p.copy(next[i]));
  }
  for (const e of edges.values()) {
    if (sharp !== null && e.faces.length === 2 && e.s > 1) { markSharp(sharp, e.a, e.point, e.s - 1); markSharp(sharp, e.point, e.b, e.s - 1); }
    if (e.data) { // both halves inherit the edge marks
      Object.assign(mesh.edgeInfo(e.a, e.point, true), e.data, { a: e.a, b: e.point });
      Object.assign(mesh.edgeInfo(e.point, e.b, true), e.data, { a: e.point, b: e.b });
      mesh.edgeData.delete(edgeKey(e.a, e.b));
    }
  }
  const edgeOf = (a, b) => edges.get(a.i < b.i ? a.i * count + b.i : b.i * count + a.i);
  const out = [];
  for (const f of mesh.faces) {
    const n = f.v.length;
    const fp = facePoint.get(f);
    const eps = f.v.map((v, i) => edgeOf(v, f.v[(i + 1) % n]).point);
    let fuv = null;
    if (f.uv) {
      fuv = [0, 0];
      for (const u of f.uv) { fuv[0] += u[0] / n; fuv[1] += u[1] / n; }
    }
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    for (let i = 0; i < n; i++) {
      const prev = (i + n - 1) % n, next = (i + 1) % n;
      out.push(f.like(
        [f.v[i], eps[i], fp, eps[prev]],
        f.uv ? [f.uv[i], mid(f.uv[i], f.uv[next]), fuv, mid(f.uv[prev], f.uv[i])] : null,
      ));
    }
  }
  mesh.faces = out;
}

/**
 * Blender's vertex normals: face normals weighted by the corner angle (Mesh vertex normals, used
 * by Displace / Solidify / Shrink-Fatten). Indexed by Vert.i; call mesh.verts() first.
 */
function angleVertexNormals(mesh, count) {
  const out = Array.from({ length: count }, () => new Vector3());
  const fn = new Vector3();
  for (const f of mesh.faces) {
    f.normal(fn);
    const n = f.v.length;
    for (let k = 0; k < n; k++) {
      _a.subVectors(f.v[(k + n - 1) % n].p, f.v[k].p);
      _b.subVectors(f.v[(k + 1) % n].p, f.v[k].p);
      out[f.v[k].i].addScaledVector(fn, _a.angleTo(_b));
    }
  }
  for (const n of out) n.normalize();
  return out;
}

/**
 * Solidify's "High Quality Normals": every edge contributes the sum of its two face normals scaled
 * to the angle between them (a lone face normal on open edges); flat regions fall back to the
 * regular vertex normal.
 */
function hqVertexNormals(mesh, count) {
  const out = Array.from({ length: count }, () => new Vector3());
  const fallback = angleVertexNormals(mesh, count);
  const n0 = new Vector3(), n1 = new Vector3(), en = new Vector3();
  for (const e of mesh.edges().values()) {
    if (e.faces.length === 2) {
      e.faces[0].f.normal(n0); e.faces[1].f.normal(n1);
      en.addVectors(n0, n1);
      const len = en.length();
      if (len > 0) en.multiplyScalar(n0.angleTo(n1) / len);
    } else if (e.faces.length === 1) e.faces[0].f.normal(en);
    else continue;
    out[e.a.i].add(en); out[e.b.i].add(en);
  }
  out.forEach((n, i) => { if (n.lengthSq() < 1e-24) n.copy(fallback[i]); else n.normalize(); });
  return out;
}

/** Vertex normals by mode: 'area' (area weighted, legacy) | 'angle' (Blender) | 'hq' (solidify). */
function vertexNormalsBy(mesh, mode) {
  const count = mesh.verts().length;
  if (mode === 'angle' || mode === 'blender') return angleVertexNormals(mesh, count);
  if (mode === 'hq') return hqVertexNormals(mesh, count);
  return mesh.vertexNormals();
}

/** Copy the edge marks of `faces` onto the vert copies `map` (old Vert -> new Vert). */
function copyEdgeMarks(mesh, faces, map) {
  if (!mesh.edgeData.size) return;
  const add = [];
  for (const f of faces) {
    for (let i = 0; i < f.v.length; i++) {
      const a = f.v[i], b = f.v[(i + 1) % f.v.length];
      const d = mesh.edgeData.get(edgeKey(a, b));
      if (!d) continue;
      const a2 = map.get(a) || a, b2 = map.get(b) || b;
      if (a2 !== a || b2 !== b) add.push({ ...d, a: a2, b: b2 });
    }
  }
  for (const d of add) mesh.edgeData.set(edgeKey(d.a, d.b), d);
}

/**
 * Mirror modifier.
 *   mirror('x') | mirror('xz', { threshold, merge, bisect, flip, center, mirrorU, mirrorV, uvOffset })
 * Mirrors across planes through `center` (default the origin; Blender: Mirror Object) one axis
 * after the other. Verts within `threshold` of the plane (|x| <= threshold) are merged and
 * snapped onto it. Blender's merge_threshold is a distance between a vertex and its mirror image,
 * i.e. merge: d merges |x| < d / 2 (pass merge: false to never merge).
 * bisect: first cut the mesh at the plane and drop the part on the negative side (flip: the
 * positive side), so geometry crossing the plane is not doubled (Blender: Bisect / Flip).
 * mirrorU / mirrorV: flip the mirrored UVs around 0.5 (+ uvOffset), as Blender's Mirror U/V.
 * Edge marks are copied to the mirrored half.
 */
P.mirror = function mirror(axes = 'x', opts = {}) {
  const { threshold = 1e-4, merge = null, bisect = false, flip = false, center = null, mirrorU = false, mirrorV = false, uvOffset = [0, 0] } = opts;
  const c = center ? vec3(center).clone() : new Vector3();
  const limit = merge === false ? -1 : merge !== null ? merge / 2 : threshold;
  const strict = merge !== null && merge !== false;
  for (const ch of axes) {
    const ax = AXES[ch];
    const flipAx = flip === true || (typeof flip === 'string' && flip.includes(ch));
    if (bisect === true || (typeof bisect === 'string' && bisect.includes(ch))) {
      const n = [0, 0, 0];
      n[ax] = 1;
      this.bisect({ point: c, normal: n, clear: flipAx ? 'above' : 'below', fill: false });
    }
    const o = comp(c, ax);
    const map = new Map();
    const copies = [];
    const src = this.faces.slice();
    for (const f of src) {
      const v = f.v.map((x) => {
        const d = comp(x.p, ax) - o;
        if (strict ? Math.abs(d) < limit : Math.abs(d) <= limit) { setComp(x.p, ax, o); return x; }
        let y = map.get(x);
        if (!y) {
          y = x.clone();
          setComp(y.p, ax, o - d);
          if (y.n) setComp(y.n, ax, -comp(y.n, ax));
          map.set(x, y);
        }
        return y;
      }).reverse();
      const uv = f.uv ? [...f.uv].reverse().map((u) => [mirrorU ? 1 - u[0] + uvOffset[0] : u[0], mirrorV ? 1 - u[1] + uvOffset[1] : u[1]]) : null;
      const g = f.like(v, uv);
      g.tags = f.tags ? [...f.tags] : null;
      copies.push(g);
    }
    copyEdgeMarks(this, src, map);
    this.faces.push(...copies);
  }
  return this;
};

/**
 * Array modifier.
 *   array({ count: 5, offset: [1, 0, 0] })      constant offset
 *   array({ count: 5, relative: [1.1, 0, 0] })  offset as a multiple of the bounding box
 *   array({ count: 8, matrix })                 cumulative Matrix4 (Blender: object offset)
 * Offsets combine as in Blender: step = translate(offset + relative * size) * matrix.
 *   fitLength: choose the count so the copies span this length (Blender: Fit Length)
 *   merge: weld distance for touching copies (false to skip); mergeFirstLast: also weld the last
 *          copy onto the first (Blender: First and Last Copies)
 *   start / end: cap meshes added before the first / after the last copy (Blender: Caps),
 *          given in this mesh's coordinates
 */
P.array = function array({
  count = 2, offset = null, relative = null, matrix = null, merge = false, mergeFirstLast = false,
  start = null, end = null, fitLength = null,
} = {}) {
  const t = new Vector3();
  if (offset) t.add(vec3(offset));
  if (relative) t.add(this.bounds().size.multiply(vec3(relative)));
  const step = new Matrix4().makeTranslation(t.x, t.y, t.z);
  if (matrix) step.multiply(matrix);
  if (fitLength !== null) {
    const d = new Vector3().setFromMatrixPosition(step).length();
    count = d > 1e-6 ? Math.floor(fitLength / d + 1e-5) + 1 : 1;
  }
  const base = this.clone();
  const m = new Matrix4();
  for (let i = 1; i < count; i++) {
    m.premultiply(step);
    this.join(base, m);
  }
  const dist = typeof merge === 'number' ? merge : 1e-4;
  if (merge) this.weld(dist);
  if (start) this.join(start, step.clone().invert());
  if (end) this.join(end, m.clone().premultiply(step));
  if (merge && (start || end || mergeFirstLast)) this.weld(dist);
  return this;
};

/** Radial array: `count` copies rotated evenly around an axis through the origin. */
P.radialArray = function radialArray({ count = 6, axis = 'y', angle = TAU, merge = false } = {}) {
  const step = new Matrix4().makeRotationAxis(axisVector(axis), angle / count);
  return this.array({ count, matrix: step, merge });
};

/**
 * Solidify (Blender: Solidify modifier, Simple mode): give a surface thickness.
 *   solidify(0.1) | solidify({ thickness, offset: -1..1, rim, rimOnly, even, normals, clamp,
 *                              flip, matOffset, rimMat })
 * offset -1 grows inward (original surface stays outside), +1 outward.
 * even: Even Thickness (shell factor); normals: 'area' (default, area-weighted vertex normals) |
 * 'angle' (Blender's vertex normals) | 'hq' (High Quality Normals); even uses 'angle' unless
 * normals is given. clamp: Clamp Offset (offset at most clamp x the shortest adjacent edge).
 * rim (default true): Fill Rim along open edges; rimOnly: no inner shell, only the original
 * faces (moved by the offset) plus the rim (Blender: Only Rim).
 * flip: Flip Normals. matOffset / rimMat: material slot offsets for the inner shell / rim.
 * The new inner shell is tagged 'shell', the rim 'rim'.
 */
P.solidify = function solidify(opts = {}) {
  if (typeof opts === 'number') opts = { thickness: opts };
  const {
    thickness = 0.1, offset = -1, rim = true, rimOnly = false, even = false, clamp = 0, flip = false,
    matOffset = 0, rimMat = 0,
  } = opts;
  const normalsMode = opts.normals ?? (even ? 'angle' : 'area');
  const verts = this.verts();
  const normals = vertexNormalsBy(this, normalsMode);
  const edges = this.edges();
  const outer = thickness * (offset + 1) * 0.5;
  const inner = thickness * (offset - 1) * 0.5;
  // Per-vertex scale: shell factor (even) and clamp.
  const scale = new Float64Array(verts.length).fill(1);
  if (even) {
    const acc = new Float64Array(verts.length), tot = new Float64Array(verts.length);
    const fn = new Vector3();
    for (const f of this.faces) {
      f.normal(fn);
      const n = f.v.length;
      for (let k = 0; k < n; k++) {
        // Blender weights by the turning angle between consecutive edges (as face_angles_calc).
        _a.subVectors(f.v[(k + n - 1) % n].p, f.v[k].p).normalize();
        _b.subVectors(f.v[k].p, f.v[(k + 1) % n].p).normalize();
        const w = Math.max(_a.angleTo(_b), 1e-7);
        const i = f.v[k].i;
        const cs = Math.abs(normals[i].dot(fn));
        acc[i] += (cs < 1e-8 ? 1 : 1 / cs) * w;
        tot[i] += w;
      }
    }
    for (let i = 0; i < verts.length; i++) if (tot[i] > 0) scale[i] = acc[i] / tot[i];
  }
  if (clamp > 0) {
    const minLen = new Float64Array(verts.length).fill(Infinity);
    for (const e of edges.values()) {
      const l = e.a.p.distanceToSquared(e.b.p);
      if (l < minLen[e.a.i]) minLen[e.a.i] = l;
      if (l < minLen[e.b.i]) minLen[e.b.i] = l;
    }
    const lim = Math.abs(thickness) * clamp;
    for (let i = 0; i < verts.length; i++) {
      const l = Math.sqrt(minLen[i]);
      if (l < lim) scale[i] *= l / lim;
    }
  }
  const dup = verts.map((v, i) => {
    const d = v.clone();
    d.p.addScaledVector(normals[i], inner * scale[i]);
    v.p.addScaledVector(normals[i], outer * scale[i]);
    return d;
  });
  const shell = rimOnly ? [] : this.faces.map((f) => {
    const g = f.like(f.v.map((v) => dup[v.i]).reverse(), f.uv ? [...f.uv].reverse().map((u) => [...u]) : null);
    g.mat = f.mat + matOffset;
    g.tags = f.tags ? [...f.tags] : null;
    return g;
  });
  tagFaces(shell, 'shell');
  const map = new Map(verts.map((v, i) => [v, dup[i]]));
  copyEdgeMarks(this, this.faces, map);
  const rimFaces = [];
  if (rim) {
    for (const e of edges.values()) {
      if (e.faces.length !== 1) continue;
      const { f, i } = e.faces[0];
      const a = f.v[i], b = f.v[(i + 1) % f.v.length];
      const g = f.like([b, a, dup[a.i], dup[b.i]]);
      g.mat = f.mat + rimMat;
      if (f.uv) { const ua = f.uv[i], ub = f.uv[(i + 1) % f.v.length]; g.uv = [[...ub], [...ua], [...ua], [...ub]]; }
      rimFaces.push(g);
    }
  }
  tagFaces(rimFaces, 'rim');
  this.faces.push(...shell, ...rimFaces);
  let maxMat = 0;
  for (const f of this.faces) if (f.mat > maxMat) maxMat = f.mat;
  while (this.materials.length <= maxMat) this.materials.push({ ...this.materials[0] });
  if (flip) this.flip(true);
  return this;
};

function tagFaces(faces, tag) {
  for (const f of faces) if (!f.hasTag(tag)) f.tags = f.tags ? [...f.tags, tag] : [tag];
}

/**
 * Displace vertices along their normals (or a fixed direction) (Blender: Displace modifier).
 *   displace((p, vert, normal) => number, strength, opts?)
 *   displace({ noise: 'fbm'|'ridged'|'perlin'|'worley'|'none', scale, seed, octaves, strength, mid,
 *              midlevel, direction, group, normals, fn })
 * The displacement is (value - mid - midlevel) * strength * weight. noise 'none' is Blender's
 * texture-less Displace (value 1). fn may also return a Vector3 / [x,y,z]: Blender's RGB to XYZ.
 * direction: null = vertex normals, 'x' | 'y' | 'z' | [x,y,z] = fixed. group: vertex group name
 * (or (p, vert) => weight) scaling the result. normals: 'area' (default) | 'angle' (Blender).
 */
P.displace = function displace(src, strength = 1, extra = {}) {
  let fn = src, dir = null;
  let o = { ...extra };
  if (typeof src !== 'function') {
    o = { ...src, ...extra };
    const { noise = 'fbm', scale = 1, seed = 1, octaves = 4, mid = 0 } = o;
    strength = o.strength ?? strength;
    const nz = new Noise(seed);
    const opt = { octaves };
    if (o.fn) fn = (p, v, n) => o.fn(p, v, n);
    else if (noise === 'none') fn = () => 1 - mid;
    else if (noise === 'ridged') fn = (p) => nz.ridged(p.x * scale, p.y * scale, p.z * scale, opt) - 0.5 - mid;
    else if (noise === 'perlin') fn = (p) => nz.noise3(p.x * scale, p.y * scale, p.z * scale) - mid;
    else if (noise === 'worley') fn = (p) => nz.worley(p.x * scale, p.y * scale, p.z * scale).f1 - 0.5 - mid;
    else fn = (p) => nz.fbm(p.x * scale, p.y * scale, p.z * scale, opt) - mid;
  }
  dir = o.direction ? axisVector(o.direction) : null;
  const midlevel = o.midlevel ?? 0;
  const group = o.group ?? null;
  const verts = this.verts();
  const normals = vertexNormalsBy(this, o.normals ?? 'area');
  const weight = (v) => (group === null ? 1 : typeof group === 'function' ? group(v.p, v) : (v.g && v.g[group]) || 0);
  const moves = verts.map((v, i) => {
    const w = weight(v) * strength;
    const r = fn(v.p, v, normals[i]);
    if (r !== null && typeof r === 'object') { // RGB to XYZ
      const d = vec3(r).clone().subScalar(midlevel);
      return d.multiplyScalar(w);
    }
    return (dir || normals[i]).clone().multiplyScalar((r - midlevel) * w);
  });
  verts.forEach((v, i) => v.p.add(moves[i]));
  return this;
};

function axisRange(mesh, ax) {
  let lo = Infinity, hi = -Infinity;
  const verts = mesh.verts();
  for (const v of verts) { const c = comp(v.p, ax); if (c < lo) lo = c; if (c > hi) hi = c; }
  return { verts, lo, hi, len: Math.max(hi - lo, 1e-9) };
}

/** Simple Deform > Twist: rotate around `axis` by up to `angle` along the mesh length. */
P.twist = function twist(angle, axis = 'y') {
  const ax = AXES[axis];
  const { verts, lo, len } = axisRange(this, ax);
  const dir = axisVector(axis);
  for (const v of verts) {
    const t = (comp(v.p, ax) - lo) / len;
    v.p.applyAxisAngle(dir, angle * t);
    if (v.n) v.n.applyAxisAngle(dir, angle * t);
  }
  return this;
};

/**
 * Simple Deform > Taper: scale the cross-section from 1 (at the min end) to
 * `factor` (at the max end) along `axis`. A function t => scale is also accepted.
 */
P.taper = function taper(factor, axis = 'y') {
  const ax = AXES[axis];
  const { verts, lo, len } = axisRange(this, ax);
  const fn = typeof factor === 'function' ? factor : (t) => lerp(1, factor, t);
  for (const v of verts) {
    const s = fn((comp(v.p, ax) - lo) / len);
    for (let i = 0; i < 3; i++) if (i !== ax) setComp(v.p, i, comp(v.p, i) * s);
  }
  return this;
};

/**
 * Simple Deform > Bend: curl the mesh along `axis` into an arc of `angle`
 * radians, bending towards `towards` (an axis perpendicular to `axis`).
 */
P.bend = function bend(angle, axis = 'y', towards = 'x') {
  if (Math.abs(angle) < 1e-6) return this;
  const ax = AXES[axis];
  const to = AXES[towards.replace('-', '')];
  const sign = towards.startsWith('-') ? -1 : 1;
  const { verts, lo, len } = axisRange(this, ax);
  const R = len / angle;
  for (const v of verts) {
    const a = ((comp(v.p, ax) - lo) / len) * angle;
    const r = R - sign * comp(v.p, to);
    setComp(v.p, to, sign * (R - r * Math.cos(a)));
    setComp(v.p, ax, lo + r * Math.sin(a));
  }
  return this;
};

/**
 * Smooth modifier.
 *   smooth(iterations, factor)    legacy: each pass moves verts `factor` of the way to the mean of
 *                                 their edge neighbours
 *   smooth({ factor = 0.5, repeat = 1, axes = 'xyz', group })   exactly Blender's Smooth modifier:
 *                                 each pass moves verts `factor` of the way to the mean of their
 *                                 edge midpoints (half as far as the legacy form), only along
 *                                 `axes`, scaled by the vertex group weight.
 */
P.smooth = function smooth(iterations = 1, factor = 0.5) {
  let axes = 'xyz', group = null, half = false;
  if (typeof iterations === 'object') {
    ({ factor = 0.5, axes = 'xyz', group = null } = iterations);
    iterations = iterations.repeat ?? iterations.iterations ?? 1;
    half = true;
  }
  const use = [axes.includes('x'), axes.includes('y'), axes.includes('z')];
  const verts = this.verts();
  const w = verts.map((v) => (group === null ? 1 : typeof group === 'function' ? group(v.p, v) : (v.g && v.g[group]) || 0));
  for (let it = 0; it < iterations; it++) {
    const sum = verts.map(() => new Vector3());
    const n = new Float32Array(verts.length);
    for (const e of this.edges().values()) {
      sum[e.a.i].add(e.b.p); n[e.a.i]++;
      sum[e.b.i].add(e.a.p); n[e.b.i]++;
    }
    verts.forEach((v, i) => {
      if (!n[i]) return;
      const target = sum[i].multiplyScalar(1 / n[i]);
      if (half) target.add(v.p).multiplyScalar(0.5); // mean of the edge midpoints
      const f = factor * w[i];
      for (let k = 0; k < 3; k++) if (use[k]) setComp(v.p, k, lerp(comp(v.p, k), comp(target, k), f));
    });
  }
  return this;
};

/**
 * Cast modifier.
 *   cast(factor = 1, size?)   legacy: towards a sphere around the bounding-box centre
 *   cast({ type: 'sphere' | 'cylinder' | 'cuboid', factor = 0.5, radius = 0, size = 0,
 *          axes = 'xyz', center = [0, 0, 0] | 'bounds', group })   Blender's Cast modifier:
 * size: target radius / half-size; 0 = Blender's default "Size from Radius": the radius, or when
 * that is 0 too, derived from the mesh (mean distance from the centre for sphere and cylinder,
 * the symmetric bounding box for cuboid). A size > 0 equals Blender with Size from Radius off.
 * radius: only verts closer than this are affected (0 = all). center: the object origin by
 * default (Blender's Control Object position) or 'bounds' for the bounding-box centre.
 * The cylinder's axis is Y (Blender's Z); axes picks the affected axes.
 */
P.cast = function cast(factor = 1, radius = null) {
  if (typeof factor === 'object') return castBlender(this, factor);
  const b = this.bounds();
  const verts = this.verts();
  let r = radius;
  if (r === null) {
    r = 0;
    for (const v of verts) r += v.p.distanceTo(b.center);
    r /= verts.length;
  }
  for (const v of verts) {
    _a.subVectors(v.p, b.center);
    const l = _a.length() || 1;
    v.p.copy(b.center).addScaledVector(_a, lerp(1, r / l, factor));
  }
  return this;
};

function castBlender(mesh, { type = 'sphere', factor = 0.5, radius = 0, size = 0, axes = 'xyz', center = null, group = null } = {}) {
  const verts = mesh.verts();
  const c = center === 'bounds' ? mesh.bounds().center : center ? vec3(center).clone() : new Vector3();
  const use = [axes.includes('x'), axes.includes('y'), axes.includes('z')];
  const weight = (v) => (group === null ? 1 : typeof group === 'function' ? group(v.p, v) : (v.g && v.g[group]) || 0);
  const local = verts.map((v) => v.p.clone().sub(c));
  const out = local.map((p) => p.clone());
  if (type === 'cuboid') {
    let half;
    const sz = size > 0 ? size : radius;
    if (sz > 0) half = new Vector3(sz, sz, sz);
    else {
      half = new Vector3();
      for (const p of local) half.max(new Vector3(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)));
    }
    local.forEach((p, i) => {
      if (radius > 0 && (Math.abs(p.x) > radius || Math.abs(p.y) > radius || Math.abs(p.z) > radius)) return;
      const f = factor * weight(verts[i]);
      // Project along the ray from the centre onto the box: the wall reached first.
      const ax = [Math.abs(p.x) / (half.x || 1e-30), Math.abs(p.y) / (half.y || 1e-30), Math.abs(p.z) / (half.z || 1e-30)];
      const k = ax[0] >= ax[1] && ax[0] >= ax[2] ? 0 : ax[1] >= ax[2] ? 1 : 2;
      const pk = Math.abs(comp(p, k));
      if (pk < 1e-7) return;
      const fbb = comp(half, k) / pk;
      for (let a = 0; a < 3; a++) if (use[a]) setComp(out[i], a, (1 - f) * comp(p, a) + f * comp(p, a) * fbb);
    });
  } else {
    const cyl = type === 'cylinder';
    let len = size > 0 ? size : radius;
    if (!(len > 0)) {
      len = 0;
      for (const p of local) len += p.length(); // Blender uses the 3D distance for cylinders too
      len = local.length ? len / local.length : 0;
      if (len === 0) len = 10;
    }
    local.forEach((p, i) => {
      const vec = p.clone();
      if (cyl) vec.y = 0;
      if (radius > 0 && vec.length() > radius) return;
      const f = factor * weight(verts[i]);
      vec.normalize();
      for (let a = 0; a < 3; a++) {
        if (!use[a] || (cyl && a === 1)) continue;
        setComp(out[i], a, f * comp(vec, a) * len + (1 - f) * comp(p, a));
      }
    });
  }
  verts.forEach((v, i) => v.p.copy(out[i]).add(c));
  return mesh;
}

/**
 * Add random jitter to every vertex (Blender: Randomize Vertices).
 * amount: number | [x,y,z]
 */
P.jitter = function jitter(amount, seed = 1) {
  const nz = new Noise(seed);
  const a = vec3(amount);
  for (const v of this.verts()) {
    const p = v.p;
    _b.set(nz.noise3(p.x * 7.1, p.y * 7.1, p.z * 7.1), nz.noise3(p.y * 7.1 + 31, p.z * 7.1, p.x * 7.1), nz.noise3(p.z * 7.1, p.x * 7.1 + 57, p.y * 7.1));
    p.add(_b.multiply(a).multiplyScalar(2));
  }
  return this;
};
