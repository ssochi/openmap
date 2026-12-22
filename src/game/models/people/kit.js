// Mesh helpers of the people: lofted tubes, ribbons laid on a body, chunky locks and flat patches.
// Everything returns a PolyMesh whose vertices carry a bone (assets/animals-kit.js: onBone) set by the caller.
import { Vector3 } from 'three';
import { PolyMesh, Vert } from '../../../modeler/index.js';
import { TAU, clamp, color, lerp, smoothstep } from '../../../modeler/math.js';

export { clamp, lerp, smoothstep, TAU };
export const mix = (a, b, t) => color(a).clone().lerp(color(b), clamp(t));
/** Colour darkened (k < 1) or lightened (k > 1, towards a warm white). */
export const tone = (c, k) => (k <= 1 ? color(c).clone().multiplyScalar(k) : color(c).clone().lerp(color('#fff6e4'), k - 1));

export function vert(p, col) {
  const v = new Vert(p.isVector3 ? p : new Vector3(...p));
  v.col = color(col).clone();
  return v;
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
 * paint({ a, s, c, t, i, p }): a = angle (0 in front, growing to +x), s = sin a, c = cos a, t along the tube.
 */
export function tube(stations, paint, { sides = 10, p = 2, caps = [true, true], turn = 0, dome = 0 } = {}) {
  const e = 2 / p;
  return skin(stations.map(([x, y, z, rx, rz, rb = rz], i) => Array.from({ length: sides }, (_, k) => {
    const a = ((k + turn) / sides) * TAU, s = Math.sin(a), c = Math.cos(a);
    const at = new Vector3(x + pow(s, e) * rx, y, z + pow(c, e) * (c > 0 ? rz : rb));
    return vert(at, typeof paint === 'function' ? paint({ a, s, c, t: i / (stations.length - 1), i, p: at }) : paint);
  })), { caps, dome });
}

/** Plain box with hard edges, 12 triangles; `at` is its middle. */
export function brick([x, y, z], [w, h, d], paint) {
  const m = tube([[x, y - h / 2, z, w / 2, d / 2], [x, y + h / 2, z, w / 2, d / 2]], paint, { sides: 4, p: 60, turn: 0.5 });
  for (const f of m.faces) f.smooth = false;
  return m;
}

/** Box with rounded upright edges, centred at `at`; size [w, h, d]; cut = share of the height that is chamfered. */
export function block(at, [w, h, d], paint, { sides = 8, p = 5, cut = 0.12, inset = 0.86 } = {}) {
  const [x, y, z] = at, a = w / 2, b = d / 2;
  return tube([[x, y - h / 2, z, a * inset, b * inset], [x, y - h / 2 + h * cut, z, a, b], [x, y + h / 2 - h * cut, z, a, b], [x, y + h / 2, z, a * inset, b * inset]], paint, { sides, p, turn: 0.5 });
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

/** A lock of hair: like strand(), but only its outside (four points across); seen from below it shows the same colour. */
export function wisp(points, width, thick, out, paint) {
  const n = points.length, dir = new Vector3(), o = new Vector3(), side = new Vector3(), sect = [[-1, -0.55], [-0.45, 0.8], [0.45, 0.8], [1, -0.55]];
  const m = skin(points.map((p, i) => {
    const t = i / (n - 1);
    dir.subVectors(points[Math.min(i + 1, n - 1)], points[Math.max(i - 1, 0)]).normalize();
    o.copy(out(p, t));
    o.addScaledVector(dir, -o.dot(dir)).normalize();
    side.crossVectors(dir, o);
    return sect.map(([a, b], k) => vert(p.clone().addScaledVector(side, a * width(t)).addScaledVector(o, b * thick(t)), paint(t, k % 3 ? 0 : 1)));
  }), { closed: false });
  let sum = 0;
  for (const f of m.faces) { f.areaNormal(o); f.center(dir); sum += o.dot(out(dir, 0.5)); }
  return sum < 0 ? m.flip(true) : m;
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
    return [pt(-1, edge), pt(-0.82, lift), pt(0.82, lift), pt(1, edge)];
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
