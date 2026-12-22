// Mesh helpers of the people: lofted tubes, ribbons laid on a body, chunky locks and flat patches.
// Everything returns a PolyMesh whose vertices carry a bone (assets/animals-kit.js: onBone) set by the caller.
import { Vector3 } from 'three';
import { PolyMesh, Vert } from '../../../modeler/index.js';
import { TAU, clamp, color, lerp, smoothstep } from '../../../modeler/math.js';

export { clamp, color, lerp, smoothstep, TAU };
export const mix = (a, b, t) => color(a).clone().lerp(color(b), clamp(t));
/** Colour darkened (k < 1) or lightened (k > 1, towards a warm white). */
export const tone = (c, k) => (k <= 1 ? color(c).clone().multiplyScalar(k) : color(c).clone().lerp(color('#fff6e4'), k - 1));

export function vert(p, col) {
  const v = new Vert(p.isVector3 ? p : new Vector3(...p));
  v.col = color(col).clone();
  return v;
}

/** Says what a part is made of (src/render/surfaces.js): made('brass', bell). */
export const made = (surface, mesh) => mesh.material({ surface });

// Surfaces of what covers most of a person. Both are calm ones without a printed pattern: folds and locks are geometry,
// and the ring of light on hair is painted (hair.js).
// Plaited straw and wicker as well: turns, staves and rims are shapes; a printed grain looks like noise on a hat.
export const CLOTH = 'velvet', HAIR = 'velvet', PLAIT = 'clay';

/** Painted shade of a colour: deeper and more saturated, never just greyer; k = 0..1. */
export function shade(c, k) {
  const q = color(c).clone(), m = Math.max(q.r, q.g, q.b, 0.02), deep = (v) => v * (v / m) ** 0.55 * 0.42;
  return q.lerp(color('#000000').clone().setRGB(deep(q.r) + 0.006, deep(q.g) + 0.003, deep(q.b) + 0.014), clamp(k));
}
/** Lit side of a colour: brighter and a little warmer, as saturated as before; k = 0..1. */
export function lit(c, k) {
  const q = color(c).clone(), f = 1 + 0.5 * clamp(k), g = 0.02 * clamp(k);
  return q.setRGB(Math.min(1, q.r * f + g), Math.min(1, q.g * f + g * 0.75), Math.min(1, q.b * f + g * 0.4));
}
/** shade() below 0, lit() above it. */
export const wash = (c, k) => (k < 0 ? shade(c, -k) : lit(c, k));

/** Smooth table [[x, ...values], ...] without overshoot (monotone cubic); constant beyond its ends. */
export function smoothTable(rows) {
  const n = rows.length, w = rows[0].length - 1, h = [], slope = [];
  for (let i = 0; i + 1 < n; i++) { h.push(rows[i + 1][0] - rows[i][0]); slope.push(rows[i].slice(1).map((v, k) => (rows[i + 1][k + 1] - v) / h[i])); }
  const tan = rows.map((_, i) => Array.from({ length: w }, (_, k) => {
    if (i === 0 || i === n - 1) return slope[i ? n - 2 : 0][k];
    const a = slope[i - 1][k], b = slope[i][k], p = 2 * h[i] + h[i - 1], q = h[i] + 2 * h[i - 1];
    return a * b <= 0 ? 0 : (p + q) / (p / a + q / b);
  }));
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > rows[i + 1][0]) i++;
    const t = clamp((x - rows[i][0]) / h[i]), t2 = t * t, t3 = t2 * t;
    return tan[i].map((d, k) => (2 * t3 - 3 * t2 + 1) * rows[i][k + 1] + (t3 - 2 * t2 + t) * h[i] * d + (3 * t2 - 2 * t3) * rows[i + 1][k + 1] + (t3 - t2) * h[i] * tan[i + 1][k]);
  };
}

/** n points evenly along a smooth curve through rows of numbers (Catmull-Rom). */
export function flow(rows, n) {
  const q = rows.map((r) => (r.isVector3 ? r.toArray() : r)), last = q.length - 1;
  return Array.from({ length: n }, (_, j) => {
    const f = (j / (n - 1)) * last, i = Math.min(last - 1, Math.floor(f)), u = f - i;
    const a = q[Math.max(0, i - 1)], b = q[i], c = q[i + 1], d = q[Math.min(last, i + 2)];
    return b.map((_, k) => b[k] + 0.5 * u * (c[k] - a[k] + u * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + u * (3 * (b[k] - c[k]) + d[k] - a[k]))));
  });
}

/** Piecewise linear table [[x, ...values], ...] -> values at x. */
export function table(rows) {
  return (x) => {
    let i = 1;
    while (i < rows.length - 1 && x > rows[i][0]) i++;
    const a = rows[i - 1], b = rows[i], t = clamp((x - a[0]) / (b[0] - a[0]));
    return a.slice(1).map((v, k) => lerp(v, b[k + 1], t));
  };
}

/** Skin over rings of verts with equal counts. closed: the rings are loops; caps: [first, last] closed with a fan, `dome` metres high. */
export function skin(rings, { closed = true, caps = [true, true], outward = true, dome = 0 } = {}) {
  const m = new PolyMesh(), n = rings[0].length, last = rings.length - 1;
  const add = (...c) => { const q = c.filter((v, i) => c.indexOf(v) === i); if (q.length > 2) m.addFace(q, { smooth: true }); };
  for (let i = 0; i < last; i++) for (let k = 0; k < (closed ? n : n - 1); k++) {
    const j = (k + 1) % n;
    add(rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]);
  }
  if (closed) for (const [on, ring, flip] of [[caps[0], rings[0], true], [caps[1], rings[last], false]]) {
    if (!on) continue;
    const c = new Vector3();
    for (const v of ring) c.addScaledVector(v.p, 1 / n);
    c.y += flip ? -dome : dome;
    const tip = vert(c, ring[0].col);
    for (let k = 0; k < n; k++) add(...(flip ? [ring[(k + 1) % n], ring[k], tip] : [ring[k], ring[(k + 1) % n], tip]));
  }
  if (outward && closed) { // measured from the middle, so that open ends do not matter
    const c = new Vector3(), a = new Vector3(), q = new Vector3();
    let sum = 0;
    for (const r of rings) for (const v of r) c.addScaledVector(v.p, 1 / (n * rings.length));
    for (const f of m.faces) sum += f.areaNormal(a).dot(f.center(q).sub(c));
    if (sum < 0) m.flip(true);
  }
  return m;
}

const pow = (v, e) => Math.sign(v) * Math.abs(v) ** e;

/**
 * Upright tube through stations [x, y, z, rx, rz, rzBack?] with superelliptic rings (p = 2 round, 4 boxy).
 *   paint({ a, s, c, t, i, k, p }): a = angle (0 in front, growing to +x), s = sin a, c = cos a, t along the tube
 *   shape(p, { a, s, c, t, i, k }): moves a point before it is painted (folds);   rings: resampled smoothly to so many
 */
export function tube(stations, paint, { sides = 10, p = 2, caps = [true, true], turn = 0, dome = 0, shape = null, rings = 0 } = {}) {
  const e = 2 / p;
  if (rings) stations = flow(stations.map((q) => (q.length < 6 ? [...q, q[4]] : q)), rings);
  return skin(stations.map(([x, y, z, rx, rz, rb = rz], i) => Array.from({ length: sides }, (_, k) => {
    const a = ((k + turn) / sides) * TAU, s = Math.sin(a), c = Math.cos(a), f = { a, s, c, t: i / (stations.length - 1), i, k };
    const at = new Vector3(x + pow(s, e) * rx, y, z + pow(c, e) * (c > 0 ? rz : rb));
    shape?.(at, f);
    f.p = at;
    return vert(at, typeof paint === 'function' ? paint(f) : paint);
  })), { caps, dome });
}

/** Box with round edges all over, centred at `at`; p squares the plan, q the sides (larger = boxier). */
export function roundBox([x, y, z], [w, h, d], paint, { sides = 12, rings = 6, p = 4.5, q = 5, end = 0.86, shape = null } = {}) {
  if (rings === 3 && q >= 6) rings = 4;
  const st = Array.from({ length: rings }, (_, i) => {
    // Few rings and a boxy side: put them where the edge turns, or a box becomes a barrel with six corners.
    const f = rings === 4 && q >= 6 ? [-1.26, -0.62, 0.62, 1.26][i] : ((i / (rings - 1)) * 2 - 1) * end * (Math.PI / 2), r = Math.cos(f) ** (2 / q);
    return [x, y + pow(Math.sin(f), 2 / q) * (h / 2), z, (w / 2) * r, (d / 2) * r];
  });
  return tube(st, paint, { sides, p, turn: 0.5, shape });
}

/** Plain box with hard edges, 12 triangles; `at` is its middle. */
export function brick([x, y, z], [w, h, d], paint) {
  const m = tube([[x, y - h / 2, z, w / 2, d / 2], [x, y + h / 2, z, w / 2, d / 2]], paint, { sides: 4, p: 60, turn: 0.5 });
  for (const f of m.faces) f.smooth = false;
  return m;
}

/**
 * Flattened strand along points, for locks of hair, straps and sticks: width(t) lies across `out`, thick(t) along it.
 * out: (point, t) => outward direction. paint(t, k in 0..1 around: 0 = outside).
 */
export function strand(points, width, thick, out, paint, { sides = 6, caps = [true, true] } = {}) {
  const P = points.map((p) => (p.isVector3 ? p : new Vector3(...p))), n = P.length, dir = new Vector3();
  return skin(P.map((p, i) => {
    const t = i / (n - 1), o = Array.isArray(out) ? new Vector3(...out) : new Vector3().copy(out(p, t));
    dir.subVectors(P[Math.min(i + 1, n - 1)], P[Math.max(i - 1, 0)]).normalize();
    o.addScaledVector(dir, -o.dot(dir)).normalize();
    const side = new Vector3().crossVectors(dir, o), w = typeof width === 'function' ? width(t) : width, h = typeof thick === 'function' ? thick(t) : thick;
    return Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * TAU;
      return vert(p.clone().addScaledVector(o, Math.cos(a) * h).addScaledVector(side, Math.sin(a) * w), typeof paint === 'function' ? paint(t, 0.5 - 0.5 * Math.cos(a)) : paint);
    });
  }), { caps });
}

/**
 * A ribbon of cloth along points: flat on both sides, with an edge that catches the light. width(t) = half of it;
 * out: (point, t) => side it shows;  paint(t, q): q = 0 in front, 1 behind;  slant: how far its end is cut at an angle, in widths.
 */
export function tape(points, width, out, paint, { thick = 0.003, slant = 0 } = {}) {
  const P = points.map((p) => (p.isVector3 ? p : new Vector3(...p))), n = P.length, dir = new Vector3();
  return skin(P.map((p, i) => {
    const t = i / (n - 1), o = Array.isArray(out) ? new Vector3(...out) : new Vector3().copy(out(p, t)), w = width(t);
    dir.subVectors(P[Math.min(i + 1, n - 1)], P[Math.max(i - 1, 0)]).normalize();
    o.addScaledVector(dir, -o.dot(dir)).normalize();
    const side = new Vector3().crossVectors(dir, o);
    return [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([f, k]) => {
      const v = vert(p.clone().addScaledVector(o, f * thick).addScaledVector(side, k * w).addScaledVector(dir, i === n - 1 ? k * slant * w : 0), paint(t, f > 0 ? 0 : 1));
      v.n = o.clone().multiplyScalar(f).addScaledVector(side, 0.3 * k).normalize();
      return v;
    });
  }));
}

/**
 * A lock of hair, as a shape: a tapering shell, high in its middle, that lies on the head and ends in a point.
 *   width(t), thick(t) in metres;  out(p) = away from the head;  paint(t, k): k = 0 on its ridge .. 1 at its edges
 *   soft: share of the head's own round normal, so that many locks read as one soft mass;  across: 2, 3, 4
 *   over: one edge is tucked down and the other raised, so that neighbours overlap like shingles, with a clean line
 */
export function tress(points, width, thick, out, paint, { soft = 0.5, across = 4, over = 0 } = {}) {
  const P = points.map((p) => (p.isVector3 ? p : new Vector3(...p))), n = P.length, dir = new Vector3(), o = new Vector3(), side = new Vector3();
  const sect = across === 4 ? [[-1, -0.8, 1], [-0.58, 0.42, 0.42], [0, 0.95, 0], [0.58, 0.42, 0.42], [1, -0.8, 1]] : across === 3 ? [[-1, -0.8, 1], [-0.36, 0.8, 0.12], [0.36, 0.8, 0.12], [1, -0.8, 1]] : [[-1, -0.6, 1], [0, 0.85, 0], [1, -0.6, 1]];
  const m = skin(P.map((p, i) => {
    const t = i / (n - 1), w = width(t), h = thick(t);
    if (w < 1e-3) return Array(sect.length).fill(vert(p.clone(), paint(t, 0.5)));
    dir.subVectors(P[Math.min(i + 1, n - 1)], P[Math.max(i - 1, 0)]).normalize();
    o.copy(out(p, t));
    o.addScaledVector(dir, -o.dot(dir)).normalize();
    side.crossVectors(dir, o);
    return sect.map(([a, b, k]) => vert(p.clone().addScaledVector(side, a * w).addScaledVector(o, (b + a * over) * h), paint(t, k)));
  }), { closed: false });
  let sum = 0;
  for (const f of m.faces) { f.areaNormal(o); f.center(dir); sum += o.dot(out(dir, 0.5)); }
  if (sum < 0) m.flip(true);
  if (soft) { const own = m.vertexNormals(); for (const v of m.verts()) v.n = own[v.i].clone().lerp(new Vector3().copy(out(v.p, 0.5)).normalize(), soft).normalize(); }
  return m;
}

/**
 * A stitched-on piece with thickness and a rounded edge: pocket, flap, patch, badge, plate.
 * at(u, v, lift) -> [x, y, z] is the surface it lies on, outline [[u, v], ...] in metres, h its height.
 * paint(ring, u, v): ring 0 = the edge on the surface, 1 = the rim, 2 = inside, 3 = middle.
 */
export function pad(at, outline, paint, { h = 0.008, bevel = 0.006, seat = 0, open = false } = {}) {
  const c = outline.reduce((s, [u, v]) => [s[0] + u / outline.length, s[1] + v / outline.length], [0, 0]);
  const col = (r, u, v) => (typeof paint === 'function' ? paint(r, u, v) : r === 0 ? shade(paint, 0.45) : paint);
  const ring = (r, inset, l) => outline.map(([u, v]) => { const d = Math.hypot(u - c[0], v - c[1]) || 1, k = 1 - inset / d, U = c[0] + (u - c[0]) * k, V = c[1] + (v - c[1]) * k; return vert(at(U, V, l), col(r, U, V)); });
  const top = ring(2, bevel * 1.2, h), m = skin([ring(0, 0, seat), ring(1, bevel * 0.25, h * 0.7), top], { caps: [false, false], outward: false }), mid = vert(at(c[0], c[1], h * 1.12), col(3, ...c));
  if (!open) for (let k = 0; k < top.length; k++) m.addFace([top[k], top[(k + 1) % top.length], mid], { smooth: true });
  const up = new Vector3(...at(c[0], c[1], 0.01)).sub(new Vector3(...at(c[0], c[1], 0))), q = new Vector3();
  let sum = 0;
  for (const f of m.faces) sum += f.areaNormal(q).dot(up);
  return sum < 0 ? m.flip(true) : m;
}
/** Outline of a rounded rectangle for pad(). */
export const slip = (w, h, n = 12, sq = 5) => oval(w / 2, h / 2, n, sq);

/** Ring-shaped wire or roll: circle of radius r in the plane given by two axes; wire = its thickness. */
export function hoop(at, r, wire, paint, { u = [1, 0, 0], v = [0, 1, 0], n = 12, sides = 5, from = 0, to = 1, squash = 1 } = {}) {
  const c = new Vector3(...at), U = new Vector3(...u), V = new Vector3(...v), closed = to - from >= 1, axis = new Vector3().crossVectors(U, V).normalize();
  const rows = Array.from({ length: closed ? n : n + 1 }, (_, i) => {
    const a = lerp(from, to, i / n) * TAU, o = U.clone().multiplyScalar(Math.sin(a)).addScaledVector(V, Math.cos(a));
    return Array.from({ length: sides }, (_, k) => { const b = (k / sides) * TAU; return vert(c.clone().addScaledVector(o, r + Math.cos(b) * wire).addScaledVector(axis, Math.sin(b) * wire * squash), typeof paint === 'function' ? paint(a, b) : paint); });
  });
  if (closed) rows.push(rows[0]);
  const m = skin(rows, { caps: [!closed, !closed], outward: false }), q = new Vector3(), f0 = m.faces[0], mid = rows[0].reduce((s, v) => s.addScaledVector(v.p, 1 / sides), new Vector3());
  return f0.areaNormal(q).dot(f0.center(new Vector3()).sub(mid)) < 0 ? m.flip(true) : m;
}

/**
 * Band laid on a surface: path of [u, v, half width] in the coordinates of at(u, v, lift) -> [x, y, z].
 * It has a little thickness (unless `flat`): the middle is raised by `lift`, the edges by `edge`.
 */
export function band(path, at, paint, { lift = 0.008, edge = 0.001, scale = 1, flat = false } = {}) {
  const rows = path.map(([u, v, w], i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    // Direction and its normal in metres: u is an angle, `scale` metres per radian.
    let dx = (b[0] - a[0]) * scale, dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    const t = i / (path.length - 1), c = (k) => (typeof paint === 'function' ? paint(t, k) : paint);
    const pt = (k, h) => vert(at(u + (-dy * k * w) / scale, v + dx * k * w, h), c(k));
    if (flat) return [pt(-1, lift), pt(1, lift)];
    return [pt(-1, edge), pt(-0.8, lift), pt(0.8, lift), pt(1, edge)];
  });
  const m = skin(rows, { closed: false });
  return outwards(m);
}

/** Turns an open sheet so that its faces look away from the axis x = 0, z = 0 (or towards +z when `front`). */
export function outwards(m, front = false) {
  let sum = 0;
  const n = new Vector3(), c = new Vector3();
  for (const f of m.faces) { f.areaNormal(n); f.center(c); sum += front ? n.z : n.x * c.x + n.z * c.z; }
  return sum < 0 ? m.flip(true) : m;
}

/** Flat patch on a surface z = zAt(x, y): fan around (x, y) with outline [dx, dy] points; paint(k | -1 = middle, dx, dy). */
export function patch(x, y, outline, zAt, paint, normal = null) {
  const at = (dx, dy, k) => {
    const v = vert([x + dx, y + dy, zAt(x + dx, y + dy)], typeof paint === 'function' ? paint(k, dx, dy) : paint);
    if (normal) v.n = normal(v.p);
    return v;
  };
  const m = new PolyMesh(), ring = outline.map(([dx, dy], k) => at(dx, dy, k)), mid = at(0, 0, -1);
  for (let k = 0; k < ring.length; k++) m.addFace([ring[k], ring[(k + 1) % ring.length], mid], { smooth: true });
  return outwards(m, true);
}

/** Outline of an ellipse with n points; `sq` > 2 squares it. */
export const oval = (rx, ry, n = 10, sq = 2) => Array.from({ length: n }, (_, k) => {
  const a = ((k + 0.5) / n) * TAU;
  return [pow(Math.sin(a), 2 / sq) * rx, pow(Math.cos(a), 2 / sq) * ry];
});

/** Rounded lump: a tube with a sphere profile and the normals of an ellipsoid. r = [rx, ry, rz]. */
export function ball(at, r, paint, { sides = 10, rings = 5, p = 2, turn = 0 } = {}) {
  const [rx, ry, rz] = Array.isArray(r) ? r : [r, r, r], end = Math.cos((0.6 / (rings + 0.2)) * Math.PI);
  const m = tube(Array.from({ length: rings }, (_, i) => {
    const f = -Math.cos(((i + 0.6) / (rings + 0.2)) * Math.PI), q = Math.sqrt(1 - f * f);
    return [at[0], at[1] + f * ry, at[2], rx * q, rz * q];
  }), paint, { sides, p, turn, dome: (1 - end) * ry });
  for (const v of m.verts()) v.n = new Vector3((v.p.x - at[0]) / rx ** 2, (v.p.y - at[1]) / ry ** 2, (v.p.z - at[2]) / rz ** 2).normalize();
  return m;
}
