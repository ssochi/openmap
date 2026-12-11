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
 * Mirror across one or more axes through the origin: mirror('x') | mirror('xz')
 * Verts within `threshold` of the mirror plane are merged (and snapped onto it).
 */
P.mirror = function mirror(axes = 'x', { threshold = 1e-4 } = {}) {
  for (const ch of axes) {
    const ax = AXES[ch];
    const map = new Map();
    const copies = [];
    for (const f of this.faces) {
      const v = f.v.map((x) => {
        if (Math.abs(comp(x.p, ax)) <= threshold) { setComp(x.p, ax, 0); return x; }
        let y = map.get(x);
        if (!y) {
          y = x.clone();
          setComp(y.p, ax, -comp(y.p, ax));
          if (y.n) setComp(y.n, ax, -comp(y.n, ax));
          map.set(x, y);
        }
        return y;
      }).reverse();
      const g = f.like(v, f.uv ? [...f.uv].reverse() : null);
      copies.push(g);
    }
    this.faces.push(...copies);
  }
  return this;
};

/**
 * Array modifier.
 *   array({ count: 5, offset: [1, 0, 0] })      constant offset
 *   array({ count: 5, relative: [1.1, 0, 0] })  offset as a multiple of the bounding box
 *   array({ count: 8, matrix })                 cumulative Matrix4 (Blender: object offset)
 *   merge: weld distance for touching copies (false to skip)
 */
P.array = function array({ count = 2, offset = null, relative = null, matrix = null, merge = false } = {}) {
  let step = matrix;
  if (!step) {
    const d = offset ? vec3(offset).clone() : new Vector3();
    if (relative) d.add(this.bounds().size.multiply(vec3(relative)));
    step = new Matrix4().makeTranslation(d.x, d.y, d.z);
  }
  const base = this.clone();
  const m = new Matrix4();
  for (let i = 1; i < count; i++) {
    m.premultiply(step);
    this.join(base, m);
  }
  if (merge) this.weld(typeof merge === 'number' ? merge : 1e-4);
  return this;
};

/** Radial array: `count` copies rotated evenly around an axis through the origin. */
P.radialArray = function radialArray({ count = 6, axis = 'y', angle = TAU, merge = false } = {}) {
  const step = new Matrix4().makeRotationAxis(axisVector(axis), angle / count);
  return this.array({ count, matrix: step, merge });
};

/**
 * Solidify: give a surface thickness.
 *   solidify(0.1) | solidify({ thickness, offset: -1..1, rim: true })
 * offset -1 grows inward (original surface stays outside), +1 outward.
 */
P.solidify = function solidify(opts = {}) {
  if (typeof opts === 'number') opts = { thickness: opts };
  const { thickness = 0.1, offset = -1, rim = true } = opts;
  const verts = this.verts();
  const normals = this.vertexNormals();
  const edges = this.edges();
  const outer = thickness * (offset + 1) * 0.5;
  const inner = thickness * (offset - 1) * 0.5;
  const dup = verts.map((v, i) => {
    const d = v.clone();
    d.p.addScaledVector(normals[i], inner);
    v.p.addScaledVector(normals[i], outer);
    return d;
  });
  const shell = this.faces.map((f) => f.like(f.v.map((v) => dup[v.i]).reverse(), f.uv ? [...f.uv].reverse() : null));
  if (rim) {
    for (const e of edges.values()) {
      if (e.faces.length !== 1) continue;
      const { f, i } = e.faces[0];
      const a = f.v[i], b = f.v[(i + 1) % f.v.length];
      shell.push(f.like([b, a, dup[a.i], dup[b.i]]));
    }
  }
  this.faces.push(...shell);
  return this;
};

/**
 * Displace vertices along their normals (or a fixed direction).
 *   displace((p, vert, normal) => number, strength)
 *   displace({ noise: 'fbm'|'ridged'|'perlin'|'worley', scale, seed, octaves, strength, mid, direction })
 */
P.displace = function displace(src, strength = 1) {
  let fn = src, dir = null;
  if (typeof src !== 'function') {
    const { noise = 'fbm', scale = 1, seed = 1, octaves = 4, mid = 0, direction = null } = src;
    strength = src.strength ?? strength;
    dir = direction ? axisVector(direction) : null;
    const nz = new Noise(seed);
    const o = { octaves };
    if (noise === 'ridged') fn = (p) => nz.ridged(p.x * scale, p.y * scale, p.z * scale, o) - 0.5 - mid;
    else if (noise === 'perlin') fn = (p) => nz.noise3(p.x * scale, p.y * scale, p.z * scale) - mid;
    else if (noise === 'worley') fn = (p) => nz.worley(p.x * scale, p.y * scale, p.z * scale).f1 - 0.5 - mid;
    else fn = (p) => nz.fbm(p.x * scale, p.y * scale, p.z * scale, o) - mid;
  }
  const verts = this.verts();
  const normals = this.vertexNormals();
  const amounts = verts.map((v, i) => fn(v.p, v, normals[i]) * strength);
  verts.forEach((v, i) => v.p.addScaledVector(dir || normals[i], amounts[i]));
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

/** Laplacian smooth (Blender: Smooth modifier). */
P.smooth = function smooth(iterations = 1, factor = 0.5) {
  for (let it = 0; it < iterations; it++) {
    const verts = this.verts();
    const sum = verts.map(() => new Vector3());
    const n = new Float32Array(verts.length);
    for (const e of this.edges().values()) {
      sum[e.a.i].add(e.b.p); n[e.a.i]++;
      sum[e.b.i].add(e.a.p); n[e.b.i]++;
    }
    verts.forEach((v, i) => { if (n[i]) v.p.lerp(sum[i].multiplyScalar(1 / n[i]), factor); });
  }
  return this;
};

/** Cast modifier: push the shape towards a sphere around its bounding-box centre. */
P.cast = function cast(factor = 1, radius = null) {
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
