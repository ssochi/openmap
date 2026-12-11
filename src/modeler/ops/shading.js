// Shading, normals and vertex-attribute tools (Blender: Shade Smooth, Data
// Transfer, Vertex Paint, Dirty Vertex Colors ...).
import { Color, Vector3 } from 'three';
import { PolyMesh } from '../PolyMesh.js';
import { DEG, Noise, axisVector, clamp, color as toColor, colorRamp, vec3 } from '../math.js';

const P = PolyMesh.prototype;
const _a = new Vector3();

/**
 * Shade smooth. Optional auto-smooth angle in degrees: edges sharper than the
 * angle stay hard (Blender: Shade Auto Smooth).
 */
P.shadeSmooth = function shadeSmooth(angleDeg = null) {
  for (const f of this.faces) f.smooth = true;
  this.autoSmoothAngle = angleDeg === null ? null : angleDeg * DEG;
  return this;
};

P.shadeFlat = function shadeFlat() {
  for (const f of this.faces) f.smooth = false;
  return this;
};

/**
 * Replace normals with ones radiating from a point - the classic trick for
 * fluffy, evenly lit foliage (Blender: Data Transfer from a sphere).
 *   spherizeNormals({ center: [0,1,0], blend: 1, squash: [1, 1, 1] })
 * blend < 1 mixes with the real surface normal. Selection only when sel = true.
 */
P.spherizeNormals = function spherizeNormals({ center = null, blend = 1, squash = null, sel = false } = {}) {
  const verts = this.verts();
  const normals = this.vertexNormals();
  const c = center ? vec3(center) : this.bounds().center;
  const sq = squash ? vec3(squash) : null;
  const targets = sel ? new Set(this.selectedVerts()) : null;
  verts.forEach((v, i) => {
    if (targets && !targets.has(v)) return;
    const n = _a.subVectors(v.p, c);
    if (sq) n.multiply(sq);
    n.normalize();
    v.n = normals[i].clone().lerp(n, blend).normalize();
  });
  return this;
};

/** Point every (selected) normal the same way, e.g. straight up for grass-like cards. */
P.setNormals = function setNormals(dir = [0, 1, 0], { blend = 1, sel = false } = {}) {
  const verts = this.verts();
  const normals = this.vertexNormals();
  const d = vec3(dir).clone().normalize();
  const targets = sel ? new Set(this.selectedVerts()) : null;
  verts.forEach((v, i) => {
    if (targets && !targets.has(v)) return;
    v.n = normals[i].clone().lerp(d, blend).normalize();
  });
  return this;
};

/** Drop custom normals again. */
P.clearNormals = function clearNormals() {
  for (const v of this.verts()) v.n = null;
  return this;
};

/** Fill vertex colours: color('#7a5') - selection only when sel = true. */
P.color = function color(c, { sel = false } = {}) {
  const col = toColor(c);
  for (const v of sel ? this.selectedVerts() : this.verts()) v.col = col.clone();
  return this;
};

/**
 * Paint vertex colours procedurally: colorBy((p, vert, normal) => color).
 * Return anything color-like (hex string, Color, [r,g,b]).
 */
P.colorBy = function colorBy(fn, { sel = false } = {}) {
  const verts = this.verts();
  const normals = this.vertexNormals();
  const targets = sel ? new Set(this.selectedVerts()) : null;
  verts.forEach((v, i) => {
    if (targets && !targets.has(v)) return;
    v.col = toColor(fn(v.p, v, normals[i])).clone();
  });
  return this;
};

/**
 * Gradient vertex colours along an axis (Blender: Separate XYZ > ColorRamp).
 *   gradient('y', [[0, '#254'], [1, '#9c6']])    stops are in 0..1 of the bounds
 *   gradient('y', stops, { noise: 0.2, seed, scale })  breaks the bands up
 */
P.gradient = function gradient(axis, stops, { sel = false, noise = 0, seed = 1, scale = 1, mode = 'linear' } = {}) {
  const dir = axisVector(axis);
  const verts = sel ? this.selectedVerts() : this.verts();
  let lo = Infinity, hi = -Infinity;
  for (const v of verts) { const d = v.p.dot(dir); if (d < lo) lo = d; if (d > hi) hi = d; }
  const ramp = colorRamp(stops, mode);
  const nz = noise ? new Noise(seed) : null;
  for (const v of verts) {
    let t = (v.p.dot(dir) - lo) / Math.max(hi - lo, 1e-9);
    if (nz) t += nz.noise3(v.p.x * scale, v.p.y * scale, v.p.z * scale) * noise;
    v.col = ramp(clamp(t), new Color());
  }
  return this;
};

/**
 * Multiply vertex colours by a tint with noise variation - cheap way to
 * break up uniform surfaces.  tint: strength 0..1 of the darkening.
 */
P.colorNoise = function colorNoise({ amount = 0.15, scale = 1, seed = 1, sel = false } = {}) {
  const nz = new Noise(seed);
  for (const v of sel ? this.selectedVerts() : this.verts()) {
    if (!v.col) v.col = new Color(1, 1, 1);
    const k = 1 + nz.fbm(v.p.x * scale, v.p.y * scale, v.p.z * scale, { octaves: 2 }) * amount * 2;
    v.col.multiplyScalar(Math.max(0, k));
  }
  return this;
};

/**
 * Dirty Vertex Colors: darken concave areas and lighten convex ones, giving
 * a baked ambient-occlusion look.  dirt({ strength: 0.5, highlight: 0.2, blur: 1 })
 */
P.dirt = function dirt({ strength = 0.5, highlight = 0.15, blur = 1 } = {}) {
  const verts = this.verts();
  const normals = this.vertexNormals();
  const edges = [...this.edges().values()];
  let conc = new Float32Array(verts.length);
  const cnt = new Float32Array(verts.length);
  for (const e of edges) {
    _a.subVectors(e.b.p, e.a.p).normalize();
    conc[e.a.i] += normals[e.a.i].dot(_a); cnt[e.a.i]++;
    conc[e.b.i] -= normals[e.b.i].dot(_a); cnt[e.b.i]++;
  }
  for (let i = 0; i < conc.length; i++) conc[i] /= cnt[i] || 1;
  for (let b = 0; b < blur; b++) {
    const next = new Float32Array(conc.length);
    for (const e of edges) { next[e.a.i] += conc[e.b.i]; next[e.b.i] += conc[e.a.i]; }
    for (let i = 0; i < conc.length; i++) next[i] = (conc[i] + next[i] / (cnt[i] || 1)) * 0.5;
    conc = next;
  }
  verts.forEach((v, i) => {
    if (!v.col) v.col = new Color(1, 1, 1);
    const c = conc[i]; // > 0 concave, < 0 convex
    const k = c > 0 ? 1 - clamp(c * 2) * strength : 1 + clamp(-c * 2) * highlight;
    v.col.multiplyScalar(k);
  });
  return this;
};

/**
 * Set the wind sway weight per vertex: wind((p, vert) => 0..1) or a number.
 * The toon material's vertex shader bends vertices by this weight.
 */
P.wind = function wind(fn, { sel = false } = {}) {
  for (const v of sel ? this.selectedVerts() : this.verts()) {
    v.wind = typeof fn === 'function' ? fn(v.p, v) : fn;
  }
  return this;
};

/**
 * Simple UV projection (Blender: Project from View / Cube projection).
 * mode: 'box' | 'planar-x' | 'planar-y' | 'planar-z';   scale = world units per UV unit.
 */
P.projectUV = function projectUV(mode = 'box', scale = 1) {
  for (const f of this.faces) {
    let ax = mode === 'planar-x' ? 0 : mode === 'planar-y' ? 1 : mode === 'planar-z' ? 2 : -1;
    if (ax < 0) {
      const n = f.normal(_a);
      const ax_ = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
      ax = ax_ >= ay && ax_ >= az ? 0 : ay >= az ? 1 : 2;
    }
    f.uv = f.v.map((v) => (ax === 0 ? [v.p.z / scale, v.p.y / scale] : ax === 1 ? [v.p.x / scale, v.p.z / scale] : [v.p.x / scale, v.p.y / scale]));
  }
  return this;
};
