// Building blocks of the yaoguai: big smooth volumes, painted faces that hug the skin, one set of face bones.
//
// Every model function takes a detail level 0..2; `lod(level, n)` thins out a segment count. Models look along +Z,
// stand on y = 0, +x is their left. Faces are decals: discs and strokes projected onto the finished body mesh of the
// same level, so that they follow every bulge of it. Expressions are parts that scale in and out (see FACE).
import { Vector3 } from 'three';
import { PolyMesh, Vert } from '../../../modeler/index.js';
import { TAU, clamp, color, lerp, smoothstep } from '../../../modeler/math.js';
import { bead, onBone } from '../../../assets/animals-kit.js';
import { SURFACE_NAMES } from '../../../render/surfaces.js';

export { TAU, clamp, color, lerp, smoothstep, bead, onBone };
export const DEG = Math.PI / 180;
export const mix = (a, b, t) => color(a).clone().lerp(color(b), clamp(t));
const THIN = [1.6, 0.8, 0.3];
/** Segment count of a level: n at level 0, never below `min`. */
export const lod = (level, n, min = 3) => Math.max(min, Math.round(n * THIN[level]));

/** Catmull-Rom through rows of numbers at t = 0..1. */
export function spline(rows, t) {
  const n = rows.length - 1, f = clamp(t) * n, i = Math.min(n - 1, Math.floor(f)), u = f - i;
  const a = rows[Math.max(0, i - 1)], b = rows[i], c = rows[i + 1], d = rows[Math.min(n, i + 2)];
  return b.map((_, k) => b[k] + 0.5 * u * (c[k] - a[k] + u * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + u * (3 * (b[k] - c[k]) + d[k] - a[k]))));
}

const quads = (m, A, B) => {
  const n = A.length;
  for (let k = 0; k < n; k++) {
    const q = [A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]].filter((v, i, all) => all.indexOf(v) === i);
    if (q.length > 2) m.addFace(q, { smooth: true });
  }
};
/** Faces outwards, seen from the middle of the part (it may be open at one end). */
function outward(m) {
  const c = new Vector3(), a = new Vector3(), b = new Vector3(), verts = m.verts();
  for (const v of verts) c.addScaledVector(v.p, 1 / verts.length);
  let sum = 0;
  for (const f of m.faces) sum += f.areaNormal(a).dot(b.subVectors(f.v[0].p, c));
  return sum < 0 ? m.flip(true) : m;
}

/**
 * A turned body: profile [[radius, y], ...] from the bottom to the top, smoothed; a radius of 0 closes it.
 *   sides, rings   segments (rings = 0 keeps the profile's own points: for hard pots, lids and rims)
 *   at             offset;  sx, sz  stretch of the cross-section
 *   shape(p, f)    moves a point, f = { a: angle (0 = front, towards +x), t: 0..1 up }
 *   paint(p, f)    colour of a point (before `at` is added, after shape)
 */
export function turned(profile, { sides = 24, rings = 12, at = [0, 0, 0], sx = 1, sz = 1, shape = null, paint }) {
  const m = new PolyMesh(), rows = rings || profile.length - 1, f = { a: 0, t: 0 };
  let last = null;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, [r, y] = rings ? spline(profile, t) : profile[i], n = r < 1e-4 ? 1 : sides;
    let ring = Array.from({ length: n }, (_, k) => {
      const a = (k / n) * TAU, v = new Vert(new Vector3(Math.sin(a) * Math.max(r, 0) * sx, y, Math.cos(a) * Math.max(r, 0) * sz));
      f.a = a > Math.PI ? a - TAU : a; f.t = t;
      shape?.(v.p, f);
      v.col = color(typeof paint === 'function' ? paint(v.p, f) : paint).clone();
      v.p.x += at[0]; v.p.y += at[1]; v.p.z += at[2];
      return v;
    });
    if (n === 1) ring = Array(sides).fill(ring[0]);
    if (last) quads(m, last, ring);
    last = ring;
  }
  return outward(m);
}

/** Ellipsoid-like blob; pow < 1 makes it boxier. */
export function blob(at, r, { sides = 12, rings = 7, pow = 1, shape = null, paint }) {
  const [rx, ry, rz] = Array.isArray(r) ? r : [r, r, r];
  const profile = Array.from({ length: rings + 1 }, (_, i) => { const a = (i / rings) * Math.PI; return [i % rings ? Math.sin(a) ** pow : 0, -Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** pow * ry]; });
  return turned(profile, { sides, rings: 0, at, sx: rx, sz: rz, shape, paint });
}

/**
 * A limb: rows [x, y, z, radius] smoothed along their length, with a round end. It starts
 * open (inside the body) unless `both` ends are to be seen. flat: thickness across `face`
 * (a direction) relative to the width, for ears, hands and tails; end: how far the last cap bulges (0.2 = a flat foot). paint(t, p, c): t along it, c = -1..1 towards `face`.
 */
export function limb(rows, { sides = 8, rings = 6, flat = 1, face = [0, 0, 1], paint, caps = 2, end = 1, both = false }) {
  const m = new PolyMesh(), T = new Vector3(), U = new Vector3(), W = new Vector3(), F = new Vector3(...face), P = new Vector3();
  const at = [];
  if (both) for (let i = caps; i > 0; i--) at.push([0, i / caps]);
  for (let i = 0; i <= rings; i++) at.push([i / rings, 0]);
  for (let i = 1; i <= caps; i++) at.push([1, i / caps]);
  let last = null;
  at.forEach(([t, cap], i) => {
    const [x, y, z, r0] = spline(rows, t), r = Math.max(r0, 1e-3), e = 0.02;
    const p1 = spline(rows, Math.min(1, t + e)), p0 = spline(rows, Math.max(0, t - e));
    T.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
    W.copy(F).addScaledVector(T, -F.dot(T));
    if (W.lengthSq() < 1e-4) W.set(0, 1, 0).addScaledVector(T, -T.y);
    W.normalize(); U.crossVectors(W, T);
    P.set(x, y, z).addScaledVector(T, (t < 0.5 ? -1 : 1) * r * Math.min(1, flat * 1.4) * (t < 0.5 ? 1 : end) * Math.sin(cap * Math.PI / 2));
    const k = r * Math.cos(cap * Math.PI / 2), tip = cap === 1;
    let ring = Array.from({ length: tip ? 1 : sides }, (_, j) => {
      const a = (j / sides) * TAU, v = new Vert(P.clone());
      if (!tip) v.p.addScaledVector(U, Math.sin(a) * k).addScaledVector(W, Math.cos(a) * k * flat);
      v.col = color(typeof paint === 'function' ? paint(t, v.p, tip ? 0 : Math.cos(a)) : paint).clone();
      return v;
    });
    if (tip) ring = Array(sides).fill(ring[0]);
    if (i) quads(m, last, ring);
    last = ring;
  });
  return outward(m);
}

/** Says what a part is made of (src/render/surfaces.js): made('enamel', cup). */
export const made = (surface, mesh) => mesh.material({ surface });

/** Multiplies the colours of what lies low (below y1, fully at y0) by a tint: a painted, warm contact shade. */
export function ground(mesh, y0, y1, tint = '#c79aa0', k = 1) {
  const c = color(tint), w = color('#ffffff');
  for (const v of mesh.verts()) v.col.multiply(w.clone().lerp(c, (1 - smoothstep(y0, y1, v.p.y)) * k));
  return mesh;
}

/** [name, side] of the left and the right one. */
export const PAIR = [['L', 1], ['R', -1]];
/** Bones that come in pairs: twice('arm', (side) => bone) -> { armL, armR }. */
export const twice = (name, bone) => Object.fromEntries(PAIR.map(([n, s]) => [name + n, bone(s, n)]));

/** Turns / moves a finished part: order x, y, z rotation in degrees about `about`. */
export function turn(mesh, { x = 0, y = 0, z = 0, about = [0, 0, 0], move = [0, 0, 0] }) {
  mesh.translate(-about[0], -about[1], -about[2]);
  if (x) mesh.rotateX(x * DEG);
  if (y) mesh.rotateY(y * DEG);
  if (z) mesh.rotateZ(z * DEG);
  return mesh.translate(about[0] + move[0], about[1] + move[1], about[2] + move[2]);
}

// ------------------------------------------------------------------ painting on the skin

const E1 = new Vector3(), E2 = new Vector3(), H = new Vector3(), Q = new Vector3(), S = new Vector3();

/** Ray caster over a finished mesh: hit(origin, dir) -> { p, n } of the nearest skin, or null. */
export function skin(mesh) {
  const normals = mesh.vertexNormals(), tris = [];
  for (const f of mesh.faces) for (let i = 1; i + 1 < f.v.length; i++) tris.push([f.v[0], f.v[i], f.v[i + 1]]);
  return (o, d) => {
    let best = Infinity, hit = null;
    for (const [a, b, c] of tris) {
      E1.subVectors(b.p, a.p); E2.subVectors(c.p, a.p); H.crossVectors(d, E2);
      const det = E1.dot(H);
      if (Math.abs(det) < 1e-12) continue;
      S.subVectors(o, a.p);
      const u = S.dot(H) / det;
      if (u < -1e-5 || u > 1.00001) continue;
      Q.crossVectors(S, E1);
      const v = d.dot(Q) / det;
      if (v < -1e-5 || u + v > 1.00001) continue;
      const t = E2.dot(Q) / det;
      if (t > 0 && t < best) { best = t; hit = [a, b, c, u, v]; }
    }
    if (!hit) return null;
    const [a, b, c, u, v] = hit;
    return { p: o.clone().addScaledVector(d, best), n: normals[a.i].clone().multiplyScalar(1 - u - v).addScaledVector(normals[b.i], u).addScaledVector(normals[c.i], v).normalize() };
  };
}

/**
 * A place on the skin to paint at: `yaw` degrees round the y axis through `axis` [x, z], height y; `tip` tilts the ray
 * down (degrees), `out` moves its aim out from the axis. Returns put(u, v, lift) -> Vert at u metres to the picture's right, v up, `lift` above the skin.
 */
export function spot(hit, { yaw = 0, y, axis = [0, 0], tip = 0, side = 0, out = 0 }) {
  const a = yaw * DEG, b = tip * DEG;
  const d = new Vector3(-Math.sin(a) * Math.cos(b), -Math.sin(b), -Math.cos(a) * Math.cos(b)), right = new Vector3(Math.cos(a), 0, -Math.sin(a)), up = new Vector3().crossVectors(d, right).negate();
  if (up.y < 0) up.negate();
  const base = new Vector3(axis[0], y, axis[1]).addScaledVector(right, side), o = new Vector3();
  base.x += Math.sin(a) * out; base.z += Math.cos(a) * out;
  const centre = hit(o.copy(base).addScaledVector(d, -4), d) ?? { p: base.clone(), n: d.clone().negate() };
  const put = (u, v, lift) => {
    let k = 1, h = null;
    // Beyond the edge of the body: the last place that is still on it.
    while (!h && k > 0.2) { h = hit(o.copy(base).addScaledVector(d, -4).addScaledVector(right, u * k).addScaledVector(up, v * k), d); if (h && Math.abs(h.p.clone().sub(centre.p).dot(d)) > 0.6 * Math.hypot(u, v) + 0.05) h = null; k -= 0.1; }
    h ??= centre;
    return new Vert(h.p.clone().addScaledVector(h.n, lift));
  };
  put.centre = centre;
  put.inside = centre.p.clone().addScaledVector(d, 0.03).toArray();
  return put;
}

const facing = (m, put) => { let s = 0; for (const f of m.faces) s += f.areaNormal(new Vector3()).dot(put.centre.n); return s < 0 ? m.flip(true) : m; };

/** A painted disc: radii rx, ry; paint(r 0..1, x -1..1, y -1..1, p); bulge lifts its middle; form(angle) -> radius factor. */
export function disc(put, { x = 0, y = 0, rx, ry = rx, lift = 0.004, bulge = 0, rings = 2, sides = 12, tilt = 0, form = null, paint }) {
  const m = new PolyMesh(), c = Math.cos(tilt * DEG), s = Math.sin(tilt * DEG);
  const at = (r, a) => {
    const k = r * (form?.(a) ?? 1), u = Math.sin(a) * k, w = Math.cos(a) * k, px = u * rx, py = w * ry;
    const v = put(x + px * c - py * s, y + px * s + py * c, lift + bulge * (1 - r * r));
    v.col = color(typeof paint === 'function' ? paint(r, u, w, v.p) : paint).clone();
    return v;
  };
  let last = Array(sides).fill(at(0, 0));
  for (let i = 1; i <= rings; i++) {
    const ring = Array.from({ length: sides }, (_, k) => at(i / rings, (k / sides) * TAU));
    quads(m, last, ring);
    last = ring;
  }
  return facing(m, put);
}

/** A brush stroke through points [[x, y], ...], width(t) or a number. */
export function stroke(put, points, width, col, { lift = 0.007, steps = 6 } = {}) {
  const m = new PolyMesh(), w = typeof width === 'function' ? width : (t) => width * Math.sqrt(Math.max(0.12, 1 - (2 * t - 1) ** 4));
  let last = null;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, [x, y] = spline(points, t), a = spline(points, Math.min(1, t + 0.02)), b = spline(points, Math.max(0, t - 0.02));
    const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, nx = -(a[1] - b[1]) / l, ny = (a[0] - b[0]) / l, k = w(t) / 2;
    const row = [1, 0, -1].map((j) => { const v = put(x + nx * k * j, y + ny * k * j, lift + (j ? 0 : k * 0.35)); v.col = color(col).clone(); return v; });
    if (last) for (let j = 0; j < 2; j++) m.addFace([last[j], row[j], row[j + 1], last[j + 1]], { smooth: true });
    last = row;
  }
  return facing(m, put);
}

// ------------------------------------------------------------------ faces

/** Channels of every face; bodies use 0..9. EYE and LINE are 0 = shown, the others 0 = hidden. */
export const FACE = { EYE: 10, SHUT: 11, JOY: 12, OUCH: 13, BROW: 14, MOUTH: 15 };
const INK = '#2b1a1c';

/** The bones of a face (7), to be spread into makeRig(): parent bone, eyes and mouth as spot() places. */
export function faceBones(parent, { eyes, mouth }) {
  const [l, r] = eyes, mid = l.inside.map((v, i) => (v + r.inside[i]) / 2);
  mid[2] -= 0.06;
  return {
    eyeL: { parent, pivot: l.inside, axis: 'hide', channel: FACE.EYE },
    eyeR: { parent, pivot: r.inside, axis: 'hide', channel: FACE.EYE },
    shut: { parent, pivot: mid, axis: 'scale', channel: FACE.SHUT },
    joy: { parent, pivot: mid, axis: 'scale', channel: FACE.JOY },
    ouch: { parent, pivot: mid, axis: 'scale', channel: FACE.OUCH },
    brow: { parent, pivot: mid, axis: 'scale', channel: FACE.BROW },
    mouth: { parent, pivot: mouth.inside, axis: 'scale', channel: FACE.MOUTH },
  };
}

/**
 * The parts of a face as [[mesh, bone], ...].
 *   eyes: [left, right] spots, mouth: spot (null: no mouth); rx, ry: size of an eye; iris: colour glowing in its lower half
 *   white: ring of white round the iris (0 = none); smile: [half width, depth] of the resting mouth, home: bone of what never hides
 */
export function face(level, { eyes, mouth, rx, ry, iris, home, ink = INK, white = 0, smile = [0.03, 0.012], open = [0.03, 0.03], tongue = '#e2685c', brow = 1, browCol = ink, tilt = 0, lift = 0.004 }) {
  const out = [], [L, R] = eyes, rich = level === 0, n = [26, 12, 6][level];
  [[L, 1, 'eyeL'], [R, -1, 'eyeR']].forEach(([put, s, bone]) => {
    if (white) out.push([disc(put, { rx: rx * (1 + white), ry: ry * (1 + white * 0.8), tilt: tilt * s, lift: lift * 0.6, bulge: rx * 0.1, rings: 1, sides: n, paint: '#fffaf0' }), bone]);
    out.push([disc(put, {
      rx, ry, tilt: tilt * s, lift, bulge: rx * 0.2, rings: rich ? 3 : level === 1 ? 2 : 1, sides: n,
      paint: (r, x, y) => (r > 0.99 ? ink : mix(ink, iris, smoothstep(0.25, -0.75, y) * (r > 0.6 ? 0.75 : 1) * 0.95)),
    }), bone]);
    // Highlights sit on the same side of both eyes, as one lamp would make them.
    out.push([disc(put, { x: rx * 0.3, y: ry * 0.4, rx: rx * 0.36, ry: ry * 0.33, lift: lift + rx * 0.24, rings: 1, sides: [16, 7, 4][level], paint: '#ffffff' }), bone]);
    if (level < 2) out.push([disc(put, { x: -rx * 0.36, y: -ry * 0.42, rx: rx * 0.17, ry: ry * 0.15, lift: lift + rx * 0.22, rings: 1, sides: rich ? 10 : 5, paint: '#fff2dc' }), bone]);
    const w = rx * 1.12, h = ry * 0.42, t = Math.max(rx * 0.34, 0.012), up = lift + 0.003, steps = [5, 4, 2][level];
    if (level < 2) out.push([stroke(put, [[-w, h * 0.25], [-w * 0.5, -h * 0.55], [0, -h * 0.8], [w * 0.5, -h * 0.55], [w, h * 0.25]], t, ink, { lift: up, steps }), 'shut']);
    if (level < 2) {
      out.push([stroke(put, [[-w, -h * 0.6], [-w * 0.55, h * 0.5], [0, h * 0.95], [w * 0.55, h * 0.5], [w, -h * 0.6]], t, ink, { lift: up, steps }), 'joy']);
      // Squeezed shut: > <
      out.push([stroke(put, [[s * w * 0.8, h * 1.1], [s * w * 0.1, h * 0.55], [-s * w * 0.75, 0], [s * w * 0.1, -h * 0.55], [s * w * 0.8, -h * 1.1]], t, ink, { lift: up, steps }), 'ouch']);
      if (brow) out.push([stroke(put, [[-s * rx * 1.05, ry * 0.42], [0, ry * 0.86], [s * rx * 1.15, ry * 1.12]], (k) => rx * 0.42 * brow * (s > 0 ? 1 - 0.45 * k : 1 - 0.45 * k), browCol, { lift: lift + rx * 0.34, steps: rich ? 4 : 2 }), 'brow']);
    }
  });
  if (mouth && level < 2) {
    const [w, d] = smile, k = Math.max(0.0085, w * 0.24);
    if (w) out.push([stroke(mouth, [[-w, d * 0.6], [-w * 0.55, -d * 0.5], [0, -d], [w * 0.55, -d * 0.5], [w, d * 0.6]], k, ink, { lift: 0.005, steps: rich ? 5 : 4 }), home]);
    const [mw, mh] = open;
    out.push([disc(mouth, { y: -mh * 0.35, rx: mw, ry: mh, lift: 0.0075, rings: 2, sides: rich ? 12 : 8, form: (a) => (Math.cos(a) > 0 ? 0.55 + 0.45 * Math.abs(Math.sin(a)) : 1), paint: (r, x, y) => (r > 0.99 ? '#4a1a1e' : r < 0.6 && y < 0.1 ? tongue : '#7a2a2c') }), 'mouth']);
  }
  return out;
}

/** Cheeks: soft painted blush that fades into the skin colour `base(p)`, the paint of the body. */
export function cheek(put, r, col, base, level, k = 0.85) {
  return disc(put, { rx: r, ry: r * 0.72, lift: 0.0025, rings: 2, sides: lod(level, 10, 6), paint: (q, x, y, p) => mix(col, base(p), 1 - k * (1 - smoothstep(0.2, 1, q))) });
}

/**
 * Locks of hair, as shapes: flat, tapered leaves that grow out of the skin at p and lie along dir.
 *   list    [{ p: [x, y, z], n: [x, y, z] outwards, dir: [x, y, z], len, w, lift, curl, tone }, ...]
 *   paint   (t, tone, side) colour along a lock, root to tip
 * Their light is mostly that of the skin below (soft): a mane is one soft mass with a ragged edge, not a pile of cones.
 */
export function locks(level, list, paint, soft = 0.6) {
  const N = new Vector3(), D = new Vector3(), P = new Vector3();
  return list.map(({ p, n, dir, len, w, lift = 0.25, curl = 0.35, side = 0, tone = 0 }) => {
    N.set(...n).normalize(); D.set(...dir).addScaledVector(N, -D.set(...dir).dot(N)).normalize();
    // Out of the skin, along it, and the tip away from it again.
    const rows = [[0, -0.42, 0.75], [0.3, lift * 0.2, 1], [0.68, lift * 0.8, 0.74], [1, lift * (0.8 + curl), 0.06]].map(([u, h, r]) => {
      P.set(...p).addScaledVector(D, u * len).addScaledVector(N, h * w * 1.6);
      if (side) P.addScaledVector(S.crossVectors(N, D), side * len * u * u * 0.3);
      return [P.x, P.y, P.z, r * w];
    });
    const m = limb(rows, { sides: [5, 4, 3][level], rings: [4, 2, 1][level], caps: 1, end: 0.6, flat: 0.42, face: N.toArray(), paint: (t, q, c) => paint(t, tone, c) });
    const own = m.vertexNormals();
    for (const v of m.verts()) v.n = new Vector3().copy(own.get?.(v) ?? own[v.i]).lerp(N, soft).normalize();
    return m;
  });
}

// --- yaoA
/** Radius of a turned body at height y, read from its profile [[radius, y], ...] (y growing). */
export function girth(profile) {
  const at = Array.from({ length: 97 }, (_, i) => spline(profile, i / 96));
  return (y) => {
    if (y <= at[0][1]) return at[0][0];
    for (let i = 1; i < at.length; i++) if (y <= at[i][1]) return lerp(at[i - 1][0], at[i][0], (y - at[i - 1][1]) / Math.max(1e-6, at[i][1] - at[i - 1][1]));
    return at[at.length - 1][0];
  };
}

/** A rolled edge: a round bead of half width w and half height h that runs around the y axis at radius r, height y. */
export function rolled(r, y, w, { h = w, around = 8, sides = 24, ...rest }) {
  return turned(Array.from({ length: around + 1 }, (_, i) => { const a = Math.PI + (i / around) * TAU; return [r + Math.cos(a) * w, y - Math.sin(a) * h]; }), { sides, rings: 0, ...rest });
}

/** One tongue of fire: from its foot `at`, h high, r thick, bending like an S by `lean` [x, z]. Yellow inside and below, red at tip and edge. */
export function tongue(level, { at, h, r, lean = [0, 0], hot = 1, small = false }) {
  const [x, y, z] = at, [lx, lz] = lean;
  return made('glow', limb([[x * 0.85, y, z * 0.85, r * 0.6], [x - lx * 0.3, y + h * 0.18, z - lz * 0.25, r], [x - lx * 0.35, y + h * 0.4, z - lz * 0.2, r * 0.8], [x + lx * 0.55, y + h * 0.68, z + lz * 0.6, r * 0.4], [x + lx * 0.7, y + h, z + lz * 0.75, r * 0.015]], {
    sides: [small ? 7 : 10, 6, 4][level], rings: [small ? 11 : 13, small ? 4 : 5, 3][level], caps: 1,
    paint: (t, p, c) => mix(mix(mix('#ffeb8c', '#ffb62e', smoothstep(0.12, 0.42, t / hot)), '#ff7420', smoothstep(0.36, 0.7, t / hot)), '#e23a22', Math.max(smoothstep(0.66, 1, t / hot), 0.45 * (1 - Math.abs(c)) * smoothstep(0.1, 0.5, t))),
  }));
}

/**
 * face() with deep eyes: a dome with a dark limbus and a big pupil, an iris that glows from below and drowns in the shade
 * of the upper lid, and a soft lash line that thickens outwards. `lash`: thickness of that line (0 = none); `pupil`: its size.
 * The lights in it are painted, so they are there in the shade, too.
 */
export function gaze(level, opts) {
  const { eyes, mouth, rx, ry, iris, home, smile = [0.03, 0.012], ink = INK, tilt = 0, lift = 0.004, lash = 1, pupil = 0.6 } = opts;
  const all = face(level, { ...opts, smile: [0, 0] }), lid = (b) => b === 'eyeL' || b === 'eyeR';
  if (level === 2) return all;
  const out = all.filter(([, bone]) => !lid(bone)), rich = level === 0, dome = rx * 0.26, glint = mix(iris, '#ffe9a8', 0.5), rim = mix(ink, iris, 0.12);
  [[eyes[0], 1, 'eyeL'], [eyes[1], -1, 'eyeR']].forEach(([put, s, bone]) => {
    const c = Math.cos(tilt * s * DEG), q = Math.sin(tilt * s * DEG), at = (x, y) => [x * rx * c - y * ry * q, x * rx * q + y * ry * c];
    out.push([disc(put, {
      rx, ry, tilt: tilt * s, lift, bulge: dome, rings: rich ? 5 : 2, sides: rich ? 26 : 12,
      paint: (r, x, y) => {
        const low = mix(mix(ink, iris, 0.75), mix(iris, glint, smoothstep(-0.45, -0.85, y)), smoothstep(0.05, -0.6, y)), lit = mix(low, ink, smoothstep(-0.25, 0.35, y));
        return mix(mix(ink, lit, smoothstep(pupil - 0.14, pupil + 0.14, Math.hypot(x, y - 0.06))), rim, smoothstep(0.8, 0.98, r));
      },
    }), bone]);
    // Highlights: the same lamp for both eyes; a big one, a small one opposite. They lie on the dome, so they never stick out.
    const on = (x, y, h) => put(x, y, h + dome * Math.max(0, 1 - ((x * c + y * q) / rx) ** 2 - ((y * c - x * q) / ry) ** 2)), lie = lift + rx * (rich ? 0.02 : 0.07);
    on.centre = put.centre;
    out.push([disc(on, { x: rx * 0.27, y: ry * 0.4, rx: rx * 0.32, ry: ry * 0.31, tilt: -20, lift: lie, rings: rich ? 2 : 1, sides: rich ? 18 : 7, paint: '#ffffff' }), bone]);
    out.push([disc(on, { x: -rx * 0.36, y: -ry * 0.44, rx: rx * 0.14, ry: ry * 0.125, lift: lie, rings: 1, sides: rich ? 10 : 5, paint: '#fff4dc' }), bone]);
    if (lash) out.push([stroke(put, [[-s * 0.9, 0.42], [-s * 0.6, 0.79], [0, 0.99], [s * 0.66, 0.79], [s * 1.12, 0.44]].map(([x, y]) => at(x, y)), (t) => rx * lash * (0.05 + 0.2 * Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.06))) * smoothstep(1.02, 0.8, t), ink, { lift: lift + dome * 0.3, steps: rich ? 9 : 4 }), bone]);
  });
  // The mouth: a fine line that swells in the middle and runs out at the corners.
  if (mouth && smile[0]) {
    const [w, d] = smile, k = Math.min(0.0085, w * 0.42);
    out.push([stroke(mouth, [[-w, d * 0.75], [-w * 0.6, -d * 0.45], [0, -d], [w * 0.6, -d * 0.45], [w, d * 0.75]], (t) => k * (0.12 + 0.88 * Math.sin(Math.PI * t) ** 0.7), ink, { lift: 0.0028, steps: rich ? 12 : 5 }), home]);
  }
  return out;
}

/** Cheeks that melt into the skin colour `base(p)`: like cheek(), with more rounds, no visible edge and the light of the skin below. */
export function blush(put, r, col, base, level, k = 0.8) {
  const N = new Vector3(), lift = 0.0016;
  // disc() asks for the skin at every point; asking a little higher as well gives the direction outwards there.
  const same = (u, v) => { const q = put(u, v, lift); q.n = N.copy(put(u, v, lift + 0.1).p).sub(q.p).normalize().clone(); return q; };
  same.centre = put.centre;
  return disc(same, { rx: r, ry: r * 0.8, rings: [4, 2, 1][level], sides: lod(level, 11, 6), paint: (q, x, y, p) => mix(base(p), col, k * Math.exp(-((q / 0.5) ** 2)) * smoothstep(1, 0.7, q)) });
}

// --- yaoB: softness without patterns (juedun, weishan, dengdengta, dudeng, suisui)

/**
 * Grows a part out of a body: where it nears the body's skin its light and colour become those of the skin, so the
 * joint reads as one soft surface instead of a tube stuck into a ball. Works on the finished part, in place.
 */
export function graft(part, body, reach = 0.05, { light = 1, tint = 1 } = {}) {
  const n = body.vertexNormals(), all = body.verts(), own = part.vertexNormals(), N = new Vector3(), P = new Vector3(), C = color('#000').clone(), D = new Float64Array(4), K = new Int32Array(4);
  part.verts().forEach((v, i) => {
    // The four nearest points of the skin, the closest counts most.
    D.fill(Infinity);
    for (let k = 0; k < all.length; k++) {
      const p = all[k].p, x = p.x - v.p.x, y = p.y - v.p.y, z = p.z - v.p.z, d = x * x + y * y + z * z;
      if (d >= D[3]) continue;
      let at = 3;
      for (; at > 0 && D[at - 1] > d; at--) { D[at] = D[at - 1]; K[at] = K[at - 1]; }
      D[at] = d; K[at] = k;
    }
    N.set(0, 0, 0); P.set(0, 0, 0); C.setRGB(0, 0, 0);
    let sum = 0;
    for (let q = 0; q < 4; q++) { const k = K[q], w = 1 / (D[q] + 1e-6); sum += w; N.addScaledVector(n[k], w); P.addScaledVector(all[k].p, w); C.r += all[k].col.r * w; C.g += all[k].col.g * w; C.b += all[k].col.b * w; }
    N.normalize(); P.multiplyScalar(1 / sum); C.multiplyScalar(1 / sum);
    const k = 1 - smoothstep(0, reach, S.subVectors(v.p, P).dot(N));
    v.n = new Vector3().copy(v.n ?? own[i]).lerp(N, k * light).normalize();
    v.col.lerp(C, k * tint);
  });
  return part;
}

const LOCK = [[0.7], [0.95], [1], [0.86], [0.6], [0.31], [0]];
/** Outline of a feather for tufts({ shape }): narrow at the quill, widest near its round end. */
export const FEATHER = [[0.45], [0.7], [0.88], [0.98], [1], [0.8], [0]];
/**
 * Tufts of soft fur: thick locks that grow out of the skin without an edge, follow it, and leave it at the tip.
 * Their light is that of the skin below, less and less towards the tip: many of them are one soft mass with a
 * tufted outline.
 *   hit    ray caster of the skin they lie on (skin(mesh)), null: they fly free from the start
 *   list   [{ p, n, dir, len, w, lift: how far the tip stands off (in lengths), side: bends sideways,
 *            fall: 0..1 how much weight pulls it down, rise: how high it lies (in widths), tone }, ...]
 *   paint  (t, tone, p, c) colour from the root to the tip, c = -1..1 across
 */
export function tufts(level, hit, list, paint, { soft = 0.6, flat = 0.5, rings = [9, 5, 3], steps = 7, shape = LOCK } = {}) {
  const N = new Vector3(), D = new Vector3(), P = new Vector3(), X = new Vector3(), O = new Vector3(), B = new Vector3();
  // Level 1 is also what casts the shadow of level 0: its tufts lie lower, or every lock would be striped by its own shade.
  const low = level === 1 ? 0.45 : 1, count = rings[level], across = level ? [1, -1] : [1, 0, -1];
  return list.map(({ p, n, dir, len, w, lift = 0.12, side = 0, fall = 0.3, rise = 0.4, tone = 0 }) => {
    N.set(...n).normalize(); P.set(...p); D.set(...dir); D.addScaledVector(N, -D.dot(N)).normalize();
    const rows = [], step = len / steps;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, h = lerp(-0.6, rise * low, smoothstep(0, 0.36, u)) * w * (1 - 0.3 * smoothstep(0.6, 1, u)) + lift * low * len * u * u;
      rows.push([P.x + N.x * h, P.y + N.y * h, P.z + N.z * h, N.x, N.y, N.z]);
      // One step on: sideways and downwards, then back onto the skin if there is any.
      X.crossVectors(N, D);
      D.addScaledVector(X, (side / steps) * 1.6 * (u + 0.3)); D.y -= (fall / steps) * 2; D.normalize();
      P.addScaledVector(D, step);
      B.copy(N).negate();
      const at = hit?.(O.copy(P).addScaledVector(N, 0.15), B);
      if (at && at.p.distanceTo(P) < step * 1.2 && at.n.dot(N) > 0.2) { P.copy(at.p); N.lerp(at.n, 0.7).normalize(); D.addScaledVector(N, -D.dot(N)).normalize(); }
    }
    // Hair has no corners.
    for (let pass = 0; pass < 4; pass++) for (let i = 1; i < steps; i++) for (let k = 0; k < 6; k++) rows[i][k] = rows[i][k] * 0.4 + (rows[i - 1][k] + rows[i + 1][k]) * 0.3;
    // The upper side only: an arched strip that ends in a point (flat on the lighter levels). What it lies on closes it.
    const m = new PolyMesh();
    let last = null;
    for (let i = 0; i <= count; i++) {
      const u = i / count, q = spline(rows, u), e = spline(rows, Math.min(1, u + 0.04)), f = spline(rows, Math.max(0, u - 0.04)), r = w * spline(shape, u)[0], k = lerp(1, soft, smoothstep(0.1, 0.6, u));
      D.set(e[0] - f[0], e[1] - f[1], e[2] - f[2]).normalize(); N.set(q[3], q[4], q[5]).normalize(); X.crossVectors(N, D).normalize(); B.crossVectors(D, X).normalize();
      let row = (i === count ? [0] : across).map((c) => {
        const v = new Vert(new Vector3(q[0], q[1], q[2]).addScaledVector(X, c * r).addScaledVector(B, r * flat * (level === 1 ? 0.12 : level ? 0.4 : c ? -0.2 : 1)));
        v.n = B.clone().addScaledVector(X, c * 1.1).normalize().lerp(N, k).normalize();
        v.col = color(paint(u, tone, v.p, c)).clone();
        return v;
      });
      if (row.length === 1) row = Array(across.length).fill(row[0]);
      if (last) for (let j = 0; j + 1 < across.length; j++) m.addFace([last[j], last[j + 1], row[j + 1], row[j]].filter((v, l, all) => all.indexOf(v) === l), { smooth: true });
      last = row;
    }
    return m.faces[0].areaNormal(O).dot(N.set(...n)) < 0 ? m.flip(true) : m;
  });
}

/** A place for a tuft: the skin seen from outside at angle `yaw` (degrees, 0 = front) and height y. */
export function onSkin(hit, yaw, y, axis = [0, 0]) {
  const a = yaw * DEG, at = hit(new Vector3(axis[0] + Math.sin(a) * 3, y, axis[1] + Math.cos(a) * 3), new Vector3(-Math.sin(a), 0, -Math.cos(a)));
  return at && { p: at.p.toArray(), n: at.n.toArray() };
}

/** Rings on the skin with a height profile: rows [[r 0..1, lift], ...] from the middle out. For nostrils, lids, pads. */
export function relief(put, { x = 0, y = 0, rx, ry = rx, tilt = 0, rows, sides = 14, form = null, paint }) {
  const m = new PolyMesh(), c = Math.cos(tilt * DEG), s = Math.sin(tilt * DEG);
  let last = null;
  rows.forEach(([r, lift]) => {
    const ring = Array.from({ length: r < 1e-4 ? 1 : sides }, (_, k) => {
      const a = (k / sides) * TAU, q = r * (form?.(a) ?? 1), u = Math.sin(a) * q, w = Math.cos(a) * q;
      const v = put(x + u * rx * c - w * ry * s, y + u * rx * s + w * ry * c, lift);
      v.col = color(typeof paint === 'function' ? paint(r, u, w, v.p) : paint).clone();
      return v;
    });
    const full = ring.length === 1 ? Array(sides).fill(ring[0]) : ring;
    if (last) quads(m, last, full);
    last = full;
  });
  return facing(m, put);
}

/** A nostril: a dark hole behind a soft raised rim. */
export const nostril = (put, { rx, ry, tilt = 0, skin: col, hole = '#5a2430', level = 0, x = 0, y = 0, lift = 0 }) => relief(put, {
  x, y, rx, ry, tilt, sides: [16, 10, 5][level],
  rows: (level ? [[0, 0.003], [0.6, 0.004], [1, 0.0015]] : [[0, 0.0015], [0.5, 0.0015], [0.68, rx * 0.08], [0.88, rx * 0.12], [1.25, -0.003]]).map(([r, h]) => [r, h + lift]),
  paint: (r, u, w, p) => { const c = typeof col === 'function' ? col(p) : col; return r < 0.5 ? hole : mix(mix(hole, c, 0.25), c, smoothstep(0.52, 0.8, r)); },
});

/**
 * The face() of the kit with deeper eyes: a round wet ball, pupil, an iris that glows at its foot, the shade of the
 * lid, one crisp light and the line of the upper lid. More options: lash (thickness of that line), light (size of the lights).
 */
export function visage(level, o) {
  const { eyes, rx, ry, iris, ink = '#2b1a1c', tilt = 0, lift = 0.004, lash = 1, light = 1 } = o;
  const out = face(level, o).filter(([, bone]) => !(level ? ['eyeL', 'eyeR'] : ['eyeL', 'eyeR', 'shut', 'joy', 'ouch']).includes(bone));
  const deep = mix(ink, iris, 0.3), bright = mix(iris, '#ffe9b0', 0.3);
  eyes.forEach((put, i) => {
    const s = i ? -1 : 1, bone = i ? 'eyeR' : 'eyeL', at = { tilt: tilt * s };
    const ball = (r) => lift + rx * 0.4 * Math.sqrt(Math.max(0, 1 - r * r));
    const rows = [[0, 0.38, 0.54, 0.72, 0.88, 0.97, 1.03], [0, 0.5, 0.85, 1], [0, 1]][level].map((r) => [Math.min(r, 1.03), r > 1 ? -0.004 : ball(r)]);
    out.push([made(level === 2 ? 'plain' : surfaceOr('eye', 'wet'), relief(put, {
      rx, ry, ...at, rows, sides: [32, 12, 7][level],
      paint: (r, x, y) => {
        if (level === 2) return r ? ink : deep;
        const pupil = smoothstep(0.66, 0.4, Math.hypot(x * 1.05, y - 0.06)), foot = smoothstep(0.25, -0.72, y);
        const c = mix(mix(deep, iris, smoothstep(0.35, -0.55, y)), bright, foot * smoothstep(0.35, 0.72, r) * 0.95);
        return mix(mix(mix(c, ink, pupil), ink, 0.8 * smoothstep(0.05, 0.6, y)), ink, smoothstep(0.84, 0.97, r));
      },
    })), bone]);
    const spark = (x, y, r, col, n) => out.push([made('glow', disc(put, { x: rx * x, y: ry * y, rx: rx * r, ry: rx * r * 1.12, lift: lift + rx * 0.41 * Math.sqrt(1 - x * x - y * y) + 0.0015, rings: 1, sides: n, paint: col })), bone]);
    spark(0.29, 0.31, 0.28 * light, '#fffdf6', [16, 7, 4][level]);
    if (level < 2) spark(-0.34, -0.42, 0.12 * light, '#ffe9c4', [10, 5, 3][level]);
    if (level === 2) return;
    if (level === 0) {
      // Shut, happy, squeezed: the strokes of face(), drawn with a rounder hand.
      const w = rx * 1.12, h = ry * 0.42, line = (points, name) => out.push([stroke(put, points, (t) => Math.max(rx * 0.3, 0.011) * (0.35 + 0.65 * Math.sin(Math.PI * clamp(0.06 + 0.88 * t)) ** 0.6), ink, { lift: lift + 0.003, steps: 11 }), name]);
      line([[-w, h * 0.25], [-w * 0.5, -h * 0.55], [0, -h * 0.8], [w * 0.5, -h * 0.55], [w, h * 0.25]], 'shut');
      line([[-w, -h * 0.6], [-w * 0.55, h * 0.5], [0, h * 0.95], [w * 0.55, h * 0.5], [w, -h * 0.6]], 'joy');
      line([[s * w * 0.8, h * 1.1], [s * w * 0.1, h * 0.55], [-s * w * 0.75, 0], [s * w * 0.1, -h * 0.55], [s * w * 0.8, -h * 1.1]], 'ouch');
    }
    // Upper lid: a line that thins out to both sides.
    const c = Math.cos(at.tilt * DEG), n = Math.sin(at.tilt * DEG), arc = (deg, k, up) => {
      const a = deg * DEG, u = Math.sin(a) * rx * k, w = Math.cos(a) * ry * k, v = put(u * c - w * n, u * n + w * c, up);
      return [v.p.x, v.p.y, v.p.z];
    };
    const row = (from, to, k, up, r) => [0, 0.2, 0.5, 0.8, 1].map((t, j) => [...arc((from + (to - from) * t) * s, k, up), r * [0.15, 0.75, 1, 0.9, 0.15][j]]);
    const d = put.centre.n.toArray();
    out.push([limb(row(-74, 98, 1.0, lift + rx * 0.06, rx * 0.115 * lash), { sides: level ? 3 : 5, rings: level ? 4 : 11, caps: 1, both: true, flat: 0.8, face: d, paint: ink }), bone]);
  });
  return out;
}

/** A cloven hoof on the ground at `at`, radius r and height h: bevelled sole, a cleft in front, darker towards the ground. */
export function hoof(level, at, r, h, [dark, pale] = ['#3b262c', '#6e4a48']) {
  return made('horn', turned((level === 2 ? [[0.8, 0], [0.92, 0.95]] : level ? [[0.86, 0], [1, 0.22], [0.86, 0.96]] : [[0, 0.03], [0.86, 0.015], [1, 0.22], [0.96, 0.6], [0.86, 0.96]]).map(([a, b]) => [a * r, b * h]), {
    sides: [24, 10, 4][level], rings: 0, at, sz: 1.04,
    shape: (p, { a }) => { if (!level) { p.z -= 0.29 * r * Math.exp(-((a / 0.13) ** 2)) * smoothstep(h, 0.38 * h, p.y) * smoothstep(0.4 * r, 0.85 * r, p.z); p.x *= 1 + 0.06 * smoothstep(0.2 * r, 0.8 * r, p.z); } },
    paint: (p, { a }) => mix(mix(dark, pale, smoothstep(0, 0.85 * h, p.y)), dark, 0.9 * Math.exp(-((a / 0.12) ** 2))),
  }));
}

/**
 * Keeps the levels of a round body in step, before anything is painted on it. The lightest one gets back the volume
 * that its corners cut off; the middle one, which also casts the shadow of the full model, stays a few millimetres
 * under its skin: where it came through, it would leave dirty spots.
 */
export function plump(level, mesh, k = 0.045) {
  if (!level) return mesh;
  const n = mesh.vertexNormals(), size = mesh.bounds().size, d = ((size.x + size.z) / 4) * (level === 1 ? -0.022 : k);
  mesh.verts().forEach((v, i) => { v.p.x += n[i].x * d; v.p.z += n[i].z * d; if (level === 1) v.p.y += n[i].y * d; });
  return mesh;
}

/** Name of a surface, or what comes nearest to it where the table does not have it yet. */
export const surfaceOr = (name, other) => (SURFACE_NAMES.includes(name) ? name : other);

const CLUMP = [[0.3], [0.72], [0.96], [1], [0.88], [0.66], [0.38], [0]];
/**
 * Combed hair as a sculptor makes it: full, rounded locks with a soft blunt point that press against each other.
 * Closed bodies, so creases between them are clean and their tips are round from every side.
 *   hit    ray caster of the skin they lie on, null: they hang free
 *   list   [{ p, n, dir, len (or to: the height at which it ends, len is then the longest), w: half width, thick: height / width,
 *            sink: how deep it lies in the skin (0..1 of its height), lift: the tip leaves the skin (lengths), side: turns sideways (radians), curl: and
 *            back again towards the tip, fall: pull of its weight, tone }, ...]
 *   paint  (t, tone, p, c) colour from root to tip, c = 1 on the ridge, 0 at the edges, -1 below
 */
export function clumps(level, hit, list, paint, { soft = 0.45, sides = [7, 4, 3], rings = [7, 3, 1], shape = CLUMP } = {}) {
  const N = new Vector3(), D = new Vector3(), P = new Vector3(), X = new Vector3(), O = new Vector3(), B = new Vector3(), n = sides[level], steps = 12;
  // The middle level casts the shadow of the full one: a little leaner, it stays inside.
  const slim = level === 1 ? 0.86 : 1;
  const walk = (o, step, count, to) => {
    const rows = [], { w, thick = 0.62, sink = 0.35, lift = 0.05, side = 0, curl = 0, fall = 0.3 } = o;
    N.set(...o.n).normalize(); P.set(...o.p); D.set(...o.dir); D.addScaledVector(N, -D.dot(N)).normalize();
    for (let i = 0; i <= count; i++) {
      const u = i / count, len = step * count, h = lerp(-1, 1 - 2 * sink, smoothstep(0, 0.4, u)) * w * thick + lift * len * u * u;
      rows.push([P.x + N.x * h, P.y + N.y * h, P.z + N.z * h, N.x, N.y, N.z]);
      if (to !== undefined && P.y <= to) break;
      X.crossVectors(N, D);
      D.addScaledVector(X, (side * (1 - u) - curl * u) * 2 * (step / len)); D.y -= fall * 2 * (step / len); D.normalize();
      P.addScaledVector(D, step);
      B.copy(N).negate();
      const at = hit?.(O.copy(P).addScaledVector(N, 0.12), B);
      if (at && at.p.distanceTo(P) < step * 1.5 + 0.01 && at.n.dot(N) > 0.2) { P.copy(at.p); N.lerp(at.n, 0.6).normalize(); D.addScaledVector(N, -D.dot(N)).normalize(); }
    }
    return rows;
  };
  return list.map((o) => {
    const { w, thick = 0.62, tone = 0 } = o, len = o.to === undefined ? o.len : Math.max(w * 1.5, (Math.min(o.len / 0.02, walk(o, 0.02, Math.ceil(o.len / 0.02), o.to).length)) * 0.02);
    const rows = walk(o, len / steps, steps);
    for (let pass = 0; pass < 5; pass++) for (let i = 1; i < steps; i++) for (let k = 0; k < 6; k++) rows[i][k] = rows[i][k] * 0.4 + (rows[i - 1][k] + rows[i + 1][k]) * 0.3;
    const m = new PolyMesh();
    let last = null;
    for (let i = 0; i <= rings[level]; i++) {
      // Rings crowd towards the tip, where the outline turns.
      const u = 1 - (1 - i / rings[level]) ** 1.25, q = spline(rows, u), e = spline(rows, Math.min(1, u + 0.05)), f = spline(rows, Math.max(0, u - 0.05)), r = w * slim * Math.max(0, spline(shape, u)[0]);
      D.set(e[0] - f[0], e[1] - f[1], e[2] - f[2]).normalize(); N.set(q[3], q[4], q[5]).normalize(); X.crossVectors(N, D).normalize(); B.crossVectors(D, X).normalize();
      const tip = i === rings[level];
      let ring = Array.from({ length: tip ? 1 : n }, (_, k) => {
        const a = (k / n) * TAU, x = Math.sin(a), y = Math.cos(a), v = new Vert(new Vector3(q[0], q[1], q[2]).addScaledVector(X, x * r).addScaledVector(B, y * r * thick * (y < 0 ? 0.55 : 1)));
        v.n = (tip ? D.clone().multiplyScalar(0.7).add(B) : X.clone().multiplyScalar(x * thick).addScaledVector(B, y).addScaledVector(D, 0.5 * smoothstep(0.6, 1, u))).normalize().lerp(N, soft * (1 - 0.45 * u)).normalize();
        v.col = color(paint(u, tone, v.p, tip ? 0.6 : y)).clone();
        return v;
      });
      if (tip) ring = Array(n).fill(ring[0]);
      if (last) quads(m, last, ring);
      last = ring;
    }
    return outward(m);
  });
}

/**
 * A cuff of fur round an upright limb (or a neck): one soft skin whose hem hangs in uneven tongues.
 *   rows   [[radius, y, tongue: how much of the hang it takes, out], ...] from the top to the hem and back under it
 *   lobes  number of tongues;  hang  their length;  puff  how far they swell;  paint(p, { t, ridge 0..1 })
 */
export function cuff(level, { at = [0, 0, 0], rows, lobes, hang, puff = 0.1, twist = 0.25, sx = 1, sz = 1, seed = 1, paint }) {
  const per = [4, 3, 2][level], n = lobes * per, own = Array.from({ length: lobes }, (_, i) => 0.8 + 0.4 * (0.5 + 0.5 * Math.sin(i * 2.4 + seed * 1.7)));
  const list = level ? rows.filter((_, i) => i === 0 || i >= rows.length - 2) : rows, info = {};
  return turned(list.map((_, i) => [1, i]), {
    sides: n, rings: 0, at,
    shape: (p, { a, t }) => {
      const [r, y, k] = list[Math.round(t * (list.length - 1))], u = ((a < 0 ? a + TAU : a) / TAU) * lobes, i = Math.floor(u + 1e-6) % lobes, f = u + 1e-6 - Math.floor(u + 1e-6), ridge = 1 - Math.abs(2 * f - 1) ** 1.9;
      const b = a + (0.3 / lobes) * TAU * Math.sin(a * 2 + seed) * 0.5 + (k * twist * TAU) / lobes, w = r * (1 + puff * k * (ridge - 0.4)) * (level === 1 ? 0.96 : 1);
      p.set(Math.sin(b) * w * sx, y - hang * k * ridge * own[i], Math.cos(b) * w * sz);
      info.ridge = ridge * k; info.t = t;
    },
    paint: (p) => paint(p, info),
  });
}

/** Blush that has no edge: a breath of colour on the cheek. base(p) is the paint of the body below. */
export const flush = (level, put, r, col, base, k = 0.6) => relief(put, {
  rx: r, ry: r * 0.74, sides: [18, 8, 5][level], rows: (level ? [0, 0.5, 1] : [0, 0.28, 0.55, 0.8, 1]).map((q) => [q, 0.0028 - 0.0016 * q]),
  paint: (q, x, y, p) => mix(base(p), col, k * (1 - smoothstep(0, 1, q))),
});
