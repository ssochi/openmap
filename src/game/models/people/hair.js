// Hair as sculpted shapes: sheets of heavy locks that overlap like leaves, combed (comb), hanging (fall), over the brow
// (fringe) or wound (ropes, bun). One closed surface per layer keeps its light calm; volume, tips and grooves are geometry,
// the soft ring of light is painted (dye).
import { Vector3 } from 'three';
import { CLOTH, HAIR, TAU, ball, clamp, flow, hoop, lerp, made, mix, outwards, skin, smoothTable, smoothstep, strand, tress, tube, vert, wash } from './kit.js';

/**
 * Colour of hair: deep at the roots and between the locks (k = 1), warmer towards the tips, and a broad, faint band of
 * light around the crown that lies on the ridges of the locks only. It has no edge anywhere: it must read as light.
 */
const dye = (color, light) => {
  const hi = light ?? mix(color, '#c08a5c', 0.42);
  return (t, along = 0.5, k = 0, tone = 0) => {
    const ring = Math.exp(-(((t - 0.8) / 0.17) ** 2)) * (1 - k) ** 1.5;
    return wash(mix(color, hi, 0.04 + 0.42 * ring + 0.2 * along ** 2 * (1 - 0.6 * k)), 0.6 * tone - 0.42 * k - 0.25 * smoothstep(0.3, 0, along));
  };
};
/** Normals of a sheet of locks, leaned towards those of the round head: light falls over the mass first, over the locks second. */
const soften = (mesh, c, k = 0.5, inner = null) => {
  const own = mesh.vertexNormals(), q = new Vector3();
  for (const v of mesh.verts()) if (!inner?.has(v)) v.n = own[v.i].clone().lerp(q.subVectors(v.p, c).setY((v.p.y - c.y) * 0.6).normalize(), k).normalize();
  return mesh;
};
const from0 = (a) => Math.min(a, TAU - a);

/** face.at, but below `fall` the hair hangs straight down. */
const hang = (face, m, fall) => (a, t, l) => { const p = face.at(a, Math.max(t, fall), l); p.y += Math.min(0, t - fall) * m.hh; return p; };

/** The closed shell under loose hair: edge = [[angle from the front, t of the hair line], ...]. lift(a, t) = thickness in head units. */
export function shell({ face, B, level, m, s }, { edge, color, light, lift = 0.016, high = 0.985 }) {
  const n = [11, 11, 8][level], line = smoothTable(edge), paint = dye(color, light);
  const steps = [[0, 0.35, 0.7, 1], [0, 0.5, 1], [0, 0.5, 1]][level], top = s.hat ? Math.min(high, 0.78) : high; // open above, where a hat or more hair hides it
  const rows = steps.map((f) => Array.from({ length: n }, (_, k) => {
    const a = (k / n) * TAU, low = line(from0(a))[0], t = lerp(top, low, f), L = (typeof lift === 'function' ? lift(from0(a), t) : lift) * m.hu;
    return vert(face.at(a, t, L * lerp(1, 0.5, f ** 5)), paint(t, 0.4, 0, -0.3));
  }));
  B(made(HAIR, skin(rows, { caps: [top > 0.9, false], dome: 0.004 })), 'head');
}

// One lock of a sheet in columns [place 0..1, height of the relief, how far its end reaches]: the valley, where it dips
// under its neighbour, then its round back; the end is a curved blade, longest off its middle.
const LOCK = [[0, -1, 0], [0.2, 0.4, 0.62], [0.48, 0.8, 1], [0.78, 0.4, 0.72]], HALF = [[0, -1, 0], [0.5, 0.6, 1]];
const JAG = [0.1, -0.7, 0.55, -0.25, 0.9, -0.5, 0.35, -0.95, 0.7, 0, -0.4, 0.8, -0.15];
const jag = (i, q = 0) => JAG[(i * 5 + q * 3) % JAG.length];
/** The columns of n locks of uneven width: { u 0..1, i, h height of the relief, tip how far it reaches }; right of the middle they are mirrored. */
function columns(n, level, closed, seed = 0) {
  if (level === 2) { const c = Math.max(9, Math.round(n * 1.5)); return Array.from({ length: c + (closed ? 0 : 1) }, (_, i) => ({ u: i / c, i, h: 0.25, tip: 0.7, k: 0 })); }
  const list = [], one = level ? HALF : LOCK, edge = (i) => (i % n ? i + 0.34 * jag(i, seed + 4) : i) / n;
  for (let i = 0; i < n; i++) {
    const a = edge(i), b = edge(i + 1), mid = (a + b) / 2, set = mid > 0.5 ? [one[0], ...one.slice(1).reverse().map(([u, h, r]) => [1 - u, h, r])] : one;
    for (const [u, h, tip] of set) list.push({ u: lerp(a, b, u), mid, i, h, tip, k: h < 0 ? 1 : 0.12 * (1 - h) });
  }
  if (!closed) list.push({ u: 1, mid: 1, i: n - 1, h: -1, tip: 0, k: 1 });
  return list;
}

/**
 * Hair that lies close to the head as ONE sculpted surface of overlapping locks, from the hair line to a knot, a parting or a whorl.
 *   line(angle from the front) = t of the hair line, or loop(u) -> [angle, t];  knot [angle, t];  to: how far it runs towards the knot
 *   puff: height in the middle, root: height at the hair line, depth: relief of the locks, swirl: radians the locks turn on their way, tips: how far they reach over the hair line (falling hair)
 */
function comb(ctx, o, { n = 11, line, loop = null, knot = [Math.PI, 0.98], to = 0.94, puff = 0.03, root = 0.004, depth = 0.007, tips = 0, seed = 0, end = 0.022, bone = 'head', swirl = 0 }) {
  const { face, B, level, m, s } = ctx, hu = m.hu, paint = dye(o.color, o.light), way = loop ?? ((u) => [u * TAU, line(from0(u * TAU))]);
  const K = face.at(...knot).sub(face.c).normalize(), steps = [tips ? [0, 0.13, 0.3, 0.48, 0.66, 0.84, 1].slice(0, s.hat ? 5 : 7) : m.fine ? [0, 0.07, 0.21, 0.39, 0.58, 0.78, 1] : [0, 0.08, 0.28, 0.52, 0.76, 1], [0, 0.12, 0.4, 0.72, 1], [0, 0.4, 1]][level], cols = columns(n, level, true, seed), q = new Vector3();
  const rows = steps.map((f) => cols.map((c) => {
    const [a0, t00] = way(c.u), t0 = t00 - (tips ? 0 : 0.022 * c.tip * (1 - smoothstep(0, 0.3, f))), t = t0 - tips * (s.hat ? 0.4 : 1) * (c.tip * (0.8 + 0.45 * jag(c.i, seed)) - 0.35) * (1 - smoothstep(0, 0.4, f)), a = a0 + (tips && f === 0 && c.mid !== undefined && c.tip ? 0.55 * (way(c.mid)[0] - a0) : 0);
    const p0 = face.at(a, t).sub(face.c).normalize(), w = Math.acos(clamp(p0.dot(K), -1, 1)), g = f * to;
    q.copy(p0).multiplyScalar(Math.sin((1 - g) * w)).addScaledVector(K, Math.sin(g * w)).normalize();
    if (swirl) q.applyAxisAngle(K, swirl * smoothstep(0, 1, f));
    const relief = depth * c.h * (tips ? lerp(0.7, 1, smoothstep(0, 0.3, f)) : smoothstep(0, 0.2, f)) * lerp(1, 0.45, f);
    let lift = lerp((typeof root === 'function' ? root(from0(a0)) : root) + (tips ? 0.006 * jag(c.i, seed + 1) : 0), end, f) + (puff - end * f) * Math.sin(Math.PI * clamp(f * 1.02)) ** (tips ? 0.7 : 0.85) + relief;
    const here = face.ray(q, 0), T = (here.y - m.chin) / m.hh;
    if (level === 2 && !s.hat) lift += 0.016;
    if (s.hat) lift = lerp(lift, Math.min(lift, 0.007), smoothstep(s.hatLow ?? 0.52, (s.hatLow ?? 0.52) + 0.12, T));
    return vert(face.ray(q, Math.max(0.0015, lift) * hu), paint(T, tips ? 1 - f : 0.45, c.k * (tips ? 1 : lerp(0.75, 1, smoothstep(0, 0.2, f))), 0.075 * jag(c.i, seed + 2)));
  }));
  B(made(HAIR, soften(skin(rows, { caps: [false, !(s.hat && tips && !level)], dome: 0.002 }), face.c)), bone);
}

/**
 * Hair that hangs, again as ONE surface of locks with pointed ends and a thickness.
 *   from: angle of its front edge (0 = all around);  t0, low(angle from the front) = its top and its ends;  lift [top, middle, ends]
 */
function fall(ctx, o, { n = 9, from = 0, t0 = 0.95, low, lift = [0.02, 0.04, 0.03], depth = 0.012, tips = 0.12, seed = 0, straight = 0.24, turnIn = 0, sweep = 0, bone = 'head' }) {
  const { face, B, level, m } = ctx, hu = m.hu, paint = dye(o.color, o.light), at = hang(face, m, straight), closed = !from, cols = columns(n, level, closed, seed), high = typeof t0 === 'function' ? t0 : () => t0;
  const steps = [m.fine ? [0, 0.2, 0.42, 0.63, 0.83, 1] : [0, 0.25, 0.52, 0.8, 1], [0, 0.35, 0.7, 1], [0, 0.5, 1]][level], inside = new Set(), angle = (u) => (closed ? u * TAU : lerp(from, TAU - from, u));
  const spread = (f) => (f < 0.5 ? lerp(lift[0], lift[1], smoothstep(0, 0.5, f)) : lerp(lift[1], lift[2], smoothstep(0.5, 1, f)));
  const place = (c, f, inner = 0) => {
    const end = f === 1, a0 = angle(c.u), A = c.tip && c.mid !== undefined ? lerp(a0, angle(c.mid), end ? 0.72 : 0.3 * smoothstep(0.6, 1, f)) : a0, a = A + (sweep + 0.07 * jag(c.i, seed)) * f * f * (A > Math.PI ? 1 : -1), l = low(from0(a0)) + 0.055 * jag(c.i, seed + 1);
    const t = lerp(high(from0(a0)), l + (1 - c.tip) * tips, f) + inner * 0.05, edge = closed ? 1 : smoothstep(0, 0.05, Math.min(c.u, 1 - c.u));
    const p = at(a, t, Math.max(0.003, (spread(f) + depth * c.h * lerp(0.6, 1, f) + (c.tip ? 0.008 * jag(c.i, seed + 3) * f : 0) - (level === 1 ? 0.009 * Math.sin(Math.PI * f) : 0)) * lerp(0.55, 1, edge) - inner * 0.02 - turnIn * smoothstep(0.7, 1, f)) * hu);
    const v = vert(p, inner ? paint(0.3, 0.3, 0.9) : paint(t, 0.25 + 0.75 * f, c.k * lerp(1, 0.75, f), 0.085 * jag(c.i, seed + 2)));
    if (inner) inside.add(v);
    return v;
  };
  const rows = steps.map((f) => cols.map((c) => place(c, f)));
  if (!level) rows.push(cols.map((c) => place(c, 1, 1)));
  const mesh = skin(rows, { closed, caps: [closed && high(0) > 0.9, false], dome: 0.004 });
  B(made(HAIR, soften(closed ? mesh : outwards(mesh), new Vector3(0, face.c.y, 0), 0.45, inside)), bone);
}

/** Strands wound or laid around a spine: a bun, a bunch, a tail. stations [[x, y, z, r], ...], twist in turns. */
function ropes({ B, level }, o, stations, { n = 5, twist = 0, depth = 0.1, squash = 1, shade: tones = [0.6, 0.3], tip = null, side = [1, 0, 0], hue = 0 }, bone = 'head', weight = null) {
  const paint = dye(o.color, o.light), P = stations.map((p) => new Vector3(...p)), N = P.length, cols = columns(n, level, true, 2), dir = new Vector3();
  const rows = P.map((p, i) => {
    const f = i / (N - 1), r = stations[i][3], u = new Vector3(...side), v = new Vector3();
    dir.subVectors(P[Math.min(i + 1, N - 1)], P[Math.max(i - 1, 0)]).normalize();
    u.addScaledVector(dir, -u.dot(dir)).normalize(); v.crossVectors(dir, u);
    return cols.map((c) => {
      const a = (c.u + twist * f) * TAU, k = r * (1 + depth * c.h * Math.sin(Math.PI * clamp(0.1 + 0.8 * f))), q = p.clone().addScaledVector(u, Math.cos(a) * k).addScaledVector(v, Math.sin(a) * k * squash);
      if (tip && i === N - 1) q.addScaledVector(dir, tip * c.tip * (1 + 0.4 * jag(c.i)));
      return vert(q, paint(lerp(...tones, f), f, c.k, hue + 0.08 * jag(c.i, 1)));
    });
  });
  B(made(HAIR, skin(rows, { dome: tip ? 0 : 0.003 })), bone, ...(weight ? [weight] : []));
}

/**
 * One lock along [[angle, t, lift], ...] (lift in head units); width and thickness in head units at its widest.
 *   up: widest where it starts and narrow where it ends (combed into a knot);  tip: width left at its end;  main: also in the distance
 */
export function lock({ face, B, level, m, s }, path, { width = 0.036, thick = 0.014, color, light, tip = 0, n = 5, across = 3, fall = 0, tone = 0, up = false, over = 0, main = false, bone = 'head', soft = 0.3 } = {}) {
  if (level === 2 && !main) return;
  if (s.hat) path = path.map(([a, t, l]) => (t > 0.66 ? [a, 0.66, 0.008] : [a, t, l]));
  const at = hang(face, m, fall), c = new Vector3(0, face.c.y, -0.01), paint = dye(color, light), steps = [n, 5, 3][level], hu = m.hu;
  const rows = flow(path, steps), pts = rows.map(([a, t, l]) => at(a, t, l * hu)), k = [1, 1, 1.25][level];
  const wide = up ? (t) => lerp(smoothstep(-0.25, 0.22, t), 0.42, smoothstep(0.35, 1, t)) : (t) => lerp(0.5, 1, smoothstep(0, 0.38, t)) * Math.max(tip, 1 - clamp((t - 0.4) / 0.6) ** 1.75);
  B(made(HAIR, tress(pts, (t) => width * hu * k * wide(t), (t) => thick * hu * Math.min(1, wide(t) * 1.15), (p) => new Vector3().subVectors(p, c).setY((p.y - c.y) * 0.4), (t, q) => paint(lerp(rows[0][1], rows[steps - 1][1], t), up ? 0.55 : t, q, tone), { soft, over, across: level ? 2 : across })), bone);
}

/** A bun wound of thick strands. dir = where its winding ends (unit vector). */
export function bun(ctx, c, r, color, light, { squash = 0.88, strands = 6, dir = [0, 1, 0], twist = 0.3, bone = 'head' } = {}) {
  const { level, m } = ctx, R = r * m.hu, D = new Vector3(...dir).normalize(), lats = [m.fine ? [-1.1, -0.66, -0.24, 0.18, 0.58, 0.96, 1.3] : [-1, -0.5, 0, 0.5, 0.95, 1.3], [-1.1, -0.45, 0.2, 0.75, 1.25], [-0.9, 0, 0.95]][level];
  ropes(ctx, { color, light }, lats.map((l) => [c[0] + D.x * Math.sin(l) * R * squash, c[1] + D.y * Math.sin(l) * R * squash, c[2] + D.z * Math.sin(l) * R * squash, Math.cos(l) * R * (level === 2 ? 1.05 : 1)]), { n: strands, twist, depth: 0.075, shade: [0.5, 0.95] }, bone);
}

/** Round curls: [angle, t, radius] each: domes that swell outwards, lit like one cloud. */
export function curls({ face, B, level, m }, list, color, light) {
  const paint = dye(color, light), n = level ? 6 : 10, c0 = face.c, U = new Vector3(), V = new Vector3();
  if (level === 2) return;
  for (const [i, [a, t, r]] of list.entries()) {
    const R = r * m.hu * (level ? 0.95 : 1), D = face.at(a, t).sub(c0).normalize(), C = c0.clone().addScaledVector(D, face.at(a, t).distanceTo(c0) + 0.012 * m.hu);
    U.set(D.z, 0.001, -D.x).normalize(); V.crossVectors(D, U);
    const rows = (level ? [-0.3, 0.5] : [-0.35, 0.2, 0.75]).map((l) => Array.from({ length: n }, (_, k) => { const b = ((k + i * 0.4) / n) * TAU; return vert(C.clone().addScaledVector(U, Math.cos(b) * Math.cos(l) * R).addScaledVector(V, Math.sin(b) * Math.cos(l) * R).addScaledVector(D, Math.sin(l) * R), paint(t, 0.4, 0.8 * smoothstep(0.5, -0.4, l), 0.09 * jag(i))); }));
    const mesh = skin(rows, { caps: [false, true], dome: R * (level ? 0.42 : 0.27) });
    for (const f of mesh.faces) for (const v of f.v) if (!v.n) v.n = new Vector3().subVectors(v.p, C).normalize().lerp(D, 0.2).normalize();
    B(made(HAIR, mesh), 'head');
  }
}

const EDGE = [[0, 0.74], [0.5, 0.72], [0.95, 0.6], [1.25, 0.46], [1.5, 0.42], [1.72, 0.4], [2.0, 0.3], [2.5, 0.14], [Math.PI, 0.1]];
const SHORT = [[0, 0.75], [0.5, 0.73], [0.95, 0.62], [1.25, 0.47], [1.5, 0.43], [1.75, 0.45], [2.1, 0.33], [2.6, 0.22], [Math.PI, 0.2]];

const smoothLine = (edge) => { const f = smoothTable(edge); return (a) => f(a)[0]; };

/** The bun of the two heroes: high at the back of the crown, big, tied with a ribbon, a wooden pin through it. */
function topknot(ctx, color, light, pin, ribbon) {
  const { B, level, m } = ctx, hu = m.hu, c = [0, m.chin + m.hh * 1.17, -0.056 * hu], y = c[1] - 0.064 * hu;
  bun(ctx, c, 0.086, color, light, { squash: 0.9, strands: 4 });
  if (level < 2) B(made(CLOTH, tube([[0, y - 0.016 * hu, c[2] + 0.006, 0.062 * hu, 0.06 * hu], [0, y - 0.004 * hu, c[2] + 0.004, 0.067 * hu, 0.066 * hu], [0, y + 0.01 * hu, c[2], 0.065 * hu, 0.064 * hu], [0, y + 0.02 * hu, c[2], 0.052 * hu, 0.052 * hu]], ({ i, a }) => wash(ribbon, [-0.6, 0.2, 0.1, -0.5][i] + 0.12 * Math.sin(a * 5)), { sides: level ? 7 : 9, caps: [false, false] })), 'head');
  if (level < 2) { // knot and two tails of the ribbon, lying on the back of the head
    const k = [0, y + 0.014 * hu, c[2] - 0.106 * hu], Z = (t, l) => { const p = ctx.face.at(Math.PI, t, l * hu); return p.z; }, Y = (t) => m.chin + t * m.hh;
    B(made(CLOTH, ball(k, [0.023 * hu, 0.018 * hu, 0.015 * hu], ({ t }) => wash(ribbon, t - 0.5), { sides: level ? 5 : 7, rings: 3 })), 'head');
    for (const [x, len, w] of [[-1, 0.36, 0.0125], [1, 0.44, 0.0135]]) {
      const pts = flow([[x * 0.006, k[1], k[2]], [x * 0.024 * hu, Y(0.9), Z(0.9, 0.102)], [x * 0.046 * hu, Y(0.74), Z(0.74, 0.094)], [x * 0.05 * hu, Y(1 - len - 0.08), Z(0.5, 0.09)], [x * 0.074 * hu, Y(1 - len - 0.2), Z(0.42, 0.096)]], level ? 5 : 6);
      B(made(CLOTH, strand(pts, (t) => (w + level * 0.004) * hu * (0.5 + 0.9 * Math.min(1, t * 1.3)) * (t > 0.99 ? 0.45 : 1), 0.0036 + level * 0.006, [0.25 * x, 0.12, -1], (t, q) => wash(ribbon, 0.35 * Math.sin(t * 9 + x) - 0.25 * q), { sides: 4 })), 'head');
    }
  }
  const d = [0.148 * hu, 0.026 * hu, 0.014], rows = level ? [[-1, 0.0052], [1, 0.0125]] : [[-1, 0.0035], [-0.94, 0.0064], [0.72, 0.0088], [0.76, 0.0125], [0.82, 0.0108], [0.89, 0.015], [0.97, 0.0135], [1.0, 0.007]];
  if (level < 2) B(made('wood', strand(rows.map(([u]) => [u * d[0], c[1] - 0.004 + u * d[1], c[2] + u * d[2]]), (t) => rows[Math.round(t * (rows.length - 1))][1] * hu * 0.92, (t) => rows[Math.round(t * (rows.length - 1))][1] * hu * 0.92, [0, 0, 1], (t) => wash(pin, t > 0.45 ? 0.3 : -0.1), { sides: level ? 4 : 5 })), 'head');
}

/**
 * The fringe: ONE sheet of locks that rises out of the crown and falls over the forehead.
 * list of [angle, t, angle, t at the tip, width]: where each lock starts and ends; neighbours share a valley.
 */
function fringe(ctx, list, o) {
  const { face, B, level, m, s } = ctx, hu = m.hu, paint = dye(o.color, o.light), L = [...list].sort((p, q) => p[2] - q[2]), n = L.length, cols = [];
  const between = (i) => { const p = L[Math.max(0, i - 1)], q = L[Math.min(n - 1, i)], out = i === 0 ? -1 : i === n ? 1 : 0, w = (out ? (out < 0 ? q : p)[4] : 0) * 5.2; return { a0: (p[0] + q[0]) / 2 + out * w * 0.7, a1: (p[2] + q[2]) / 2 + out * w, t0: (p[1] + q[1]) / 2, t1: Math.max(p[3], q[3]) + 0.085, h: -1, k: 1, i }; };
  for (let i = 0; i < n; i++) {
    const p = between(i), q = between(i + 1), [a0, t0, a1, t1] = L[i], set = level === 2 ? [[0.5, 0.3, 1]] : level ? HALF.slice(1) : a1 < 0 ? LOCK.slice(1).reverse().map(([u, h, r]) => [1 - u, h, r]) : LOCK.slice(1);
    if (level < 2 || i === 0) cols.push(p);
    for (const [u, h, r] of set) cols.push({ a0: u < 0.5 ? lerp(p.a0, a0, u * 2) : lerp(a0, q.a0, u * 2 - 1), a1: lerp(lerp(p.a1, q.a1, u), a1, 0.15), end: a1, t0, t1: t1 + 0.055 * (1 - r), h, k: 0.12 * (1 - h), i });
    if (i === n - 1) cols.push(q);
  }
  const steps = [m.fine ? [0, 0.16, 0.34, 0.54, 0.78, 1] : [0, 0.2, 0.46, 0.76, 1], [0, 0.35, 0.7, 1], [0, 0.55, 1]][level];
  const rows = steps.map((f) => cols.map((c, j) => {
    const t = lerp(c.t0, c.t1, f), side = j === 0 || j === cols.length - 1, a = lerp(c.a0, c.a1, smoothstep(0, 1, f) * 0.35 + f * 0.65), A = c.end !== undefined ? lerp(a, c.end, f === 1 ? 0.68 : 0.25 * smoothstep(0.5, 1, f)) : a;
    let l = (f < 0.42 ? lerp(level === 2 ? 0.04 : 0.004, 0.041, smoothstep(0, 0.42, f)) : lerp(0.043, 0.02, smoothstep(0.42, 1, f))) + 0.0105 * c.h * lerp(0.5, 1, f) - (side ? 0.012 : 0);
    if (s.hat && t > 0.62) l = 0.006;
    return vert(face.at(A, t, l * hu), paint(t, 0.15 + 0.85 * f, c.k * lerp(0.6, 1, f), 0.07 * jag(c.i, 6)));
  }));
  B(made(HAIR, soften(outwards(skin(rows, { closed: false })), face.c, s.hat ? 0.9 : 0.45)), 'head'); // pressed flat under a hat
}
export const heroGirl = (color, light, pin, ribbon) => ({ color, make(ctx) {
  const o = { color, light };
  // Half up, half down: from the temples the hair is drawn back into the knot, underneath it falls loose to the shoulders.
  fall(ctx, o, { n: 5, from: 1.42, t0: (a) => lerp(0.6, 0.8, smoothstep(1.7, 2.6, a)), low: (a) => lerp(0.0, -0.19, smoothstep(1.6, 2.6, a)), lift: [0.006, 0.05, 0.066], depth: 0.0135, tips: 0.17, seed: 3, sweep: 0.05 });
  comb(ctx, o, { n: 7, line: (a) => lerp(lerp(0.89, 0.44, smoothstep(0.3, 1.4, a)), 0.66, smoothstep(1.55, 2.9, a)), knot: [Math.PI, 0.965], root: (a) => lerp(0.008, 0.026, smoothstep(0.8, 1.7, a)), puff: 0.04, end: 0.026, swirl: 0.3, seed: 5 });
  topknot(ctx, color, light, pin, ribbon);
  // Fringe swept to one side from a parting over the left eye.
  fringe(ctx, [[-0.62, 0.88, -1.2, 0.34, 0.034], [-0.42, 0.92, -0.84, 0.47, 0.04], [-0.12, 0.94, -0.42, 0.545, 0.046], [0.16, 0.94, 0.04, 0.63, 0.04], [0.42, 0.93, 0.66, 0.58, 0.04], [0.62, 0.89, 1.14, 0.38, 0.036]], o);
  for (const x of [1, -1]) // a long lock frames the face
    lock(ctx, [[x * 1.05, 0.76, 0.018], [x * 1.27, 0.5, 0.036], [x * 1.28, 0.2, 0.028], [x * 1.2, -0.04, 0.026], [x * 1.3, -0.2, 0.05]], { ...o, fall: 0.3, width: 0.03, thick: 0.018, n: 8, main: true, soft: 0.45, tone: 0.06 });
} });

export const heroBoy = (color, light, pin, ribbon) => ({ color, make(ctx) {
  const o = { color, light };
  // Everything combed up; at the nape and the ears short ends have come loose.
  fall(ctx, o, { n: 4, from: 1.95, t0: 0.42, low: (a) => lerp(0.17, 0.02, smoothstep(2, 2.9, a)), lift: [0.004, 0.02, 0.034], depth: 0.008, tips: 0.1, seed: 4, sweep: 0.06 });
  comb(ctx, o, { n: 6, line: (a) => lerp(0.9, 0.24, smoothstep(0.35, 2.4, a)) + 0.1 * Math.exp(-(((a - 1.62) / 0.32) ** 2)), knot: [Math.PI, 0.965], root: 0.012, puff: 0.044, end: 0.03, swirl: 0.6, seed: 5 });
  topknot(ctx, color, light, pin, ribbon);
  // Short choppy fringe, a few ends that stick out.
  fringe(ctx, [[-0.66, 0.88, -1.14, 0.5, 0.036], [-0.4, 0.92, -0.78, 0.585, 0.042], [-0.1, 0.94, -0.36, 0.545, 0.046], [0.2, 0.94, 0.16, 0.625, 0.042], [0.44, 0.92, 0.62, 0.55, 0.042], [0.68, 0.88, 1.1, 0.52, 0.034]], o);
  for (const x of [1, -1]) lock(ctx, [[x * 1.05, 0.66, 0.016], [x * 1.22, 0.46, 0.03], [x * 1.17, 0.25, 0.02]], { ...o, width: 0.026, thick: 0.014, n: 5, main: true, soft: 0.45 });
  lock(ctx, [[1.95, 0.58, 0.022], [2.05, 0.4, 0.044], [2.2, 0.24, 0.08]], { ...o, width: 0.03, thick: 0.014, n: 4, soft: 0.45 });
  lock(ctx, [[-2.35, 0.5, 0.022], [-2.45, 0.32, 0.044], [-2.62, 0.16, 0.085]], { ...o, width: 0.03, thick: 0.014, n: 4, soft: 0.45 });
} });

// ---------------------------------------------------------------- townspeople: each returns { color, make(ctx) }

/** Combed back into a bun; up, back = place of the bun in head units from the middle of the skull, r its size (0: under a cloth). */
export const combedBun = (color, { light, up = 0.05, back = 0.17, r = 0.06, fringe: f = [], pin = null } = {}) => ({ color, make(ctx) {
  const { m, B, level, s } = ctx, o = { color, light }, c = [0, m.chin + m.hh * 0.5 + up * m.hu, -back * m.hu], to = clamp(0.5 + up / 0.3, 0.2, 0.9);
  comb(ctx, o, { n: s.hat ? 5 : 8, swirl: 0.25, seed: 3, line: smoothLine(EDGE), knot: [Math.PI, to], puff: 0.03, depth: 0.0105, end: 0.016 });
  if (r) bun(ctx, c, r, color, light, { dir: [0, 0.35, -1], strands: 4, squash: 0.8 });
  if (f.length) fringe(ctx, f, o);
  for (const x of [1, -1]) lock(ctx, [[x * 1.12, 0.58, 0.014], [x * 1.24, 0.42, 0.026], [x * 1.18, 0.28, 0.03]], { ...o, width: 0.012, thick: 0.007, across: 2 });
  if (pin && level < 2) B(made('wood', strand([[-0.1 * m.hu, c[1] + 0.024, c[2] - 0.01], [0.085 * m.hu, c[1] - 0.012, c[2] - 0.01], [0.1 * m.hu, c[1] - 0.015, c[2] - 0.01]], (t) => (t > 0.4 ? 0.0095 : 0.0055), (t) => (t > 0.4 ? 0.0095 : 0.0055), [0, 0, -1], pin, { sides: 5 })), 'head');
} });

/** Two bunches at the sides that swing on the bone `sway` (rig: around the head's long axis). */
export const twinTails = (color, { light, tie = '#e0503c' } = {}) => ({ color, make(ctx) {
  const { m, B, level } = ctx, o = { color, light }, hu = m.hu;
  // Parted down the middle; each half is combed to its bunch, along the hair line and along the parting, where the halves overlap a little.
  const line = smoothLine(EDGE), lap = level ? 0.32 : 0.14;
  for (const x of [1, -1]) {
    const loop = (u) => (u < 0.62 ? [x * lerp(-0.1, Math.PI + lap, u / 0.62), line(Math.min(Math.PI, Math.abs(lerp(-0.1, Math.PI + lap, u / 0.62))))] : [u < 0.81 ? (Math.PI + lap) * x : -0.1 * x, u < 0.81 ? lerp(0.1, 0.985, (u - 0.62) / 0.19) : lerp(0.985, 0.74, (u - 0.81) / 0.19)]);
    comb(ctx, o, { n: 4, loop, knot: [x * 1.62, 0.72], to: 0.9, puff: 0.028, root: 0.006, depth: 0.0075, end: 0.02, seed: x + 1 });
  }
  fringe(ctx, [[0.62, 0.9, 1.02, 0.5, 0.036], [0.32, 0.93, 0.56, 0.6, 0.042], [0.05, 0.95, 0.08, 0.57, 0.044], [-0.32, 0.93, -0.5, 0.61, 0.042], [-0.62, 0.9, -1.0, 0.52, 0.036]], o);
  for (const x of [1, -1]) {
    lock(ctx, [[x * 1.1, 0.68, 0.02], [x * 1.27, 0.42, 0.028], [x * 1.2, 0.2, 0.02]], { ...o, width: 0.022, thick: 0.013 });
    const y = m.chin + m.hh * 0.72, tail = (px, py, pz) => [x * px * hu, y + py * hu, pz * hu], weight = (p) => smoothstep(0.02, -0.12, (p.y - y) / hu) * 0.6 + 0.4;
    if (level < 2) for (const [dx, dy] of level ? [[0.148, 0.02]] : [[0.15, 0.028], [0.146, -0.004]]) B(made('paint', ball(tail(dx, dy, -0.05), 0.0185 * hu, tie, { sides: level ? 5 : 6, rings: 3 })), 'head');
    const body = [[0.15, 0.03, -0.047, 0.015], [0.182, 0.036, -0.052, 0.036], [0.21, 0.008, -0.056, 0.05], [0.222, -0.05, -0.057, 0.055], [0.218, -0.12, -0.055, 0.046], [0.206, -0.185, -0.05, 0.026], [0.212, -0.222, -0.048, 0.009]].filter((_, r) => !level || r % 2 === 0 || r === 6).filter((_, r) => level < 2 || r % 2 === 0);
    ropes(ctx, o, body.map(([a, b, c, r]) => [...tail(a, b, c), r * hu]), { n: 3, twist: 0.2 * x, depth: 0.1, shade: [0.8, 0.2], tip: 0.012 * hu }, 'sway', weight);
  }
} });

/** Straight hair cut at `len` (t of the head), with a fringe; ends turn in. */
export const bob = (color, { light, len = 0.05, part = 0.25, tips = 0.012, fringeAt = 0.6, short = 0 } = {}) => ({ color, make(ctx) {
  const o = { color, light, fall: 0.24 }, back = lerp(len, 0.2, short), low = (a) => lerp(len, back, smoothstep(1.6, 3, a));
  shell(ctx, { edge: [[0, 0.74], [0.55, 0.72], [0.92, 0.62], [1.1, 0.4], [1.3, len + 0.22], [1.9, low(1.9) + 0.14], [Math.PI, back + 0.1]], ...o, lift: 0.014 });
  fall(ctx, o, { n: 7, from: 0.98, t0: 0.93, low: (a) => low(a) - 0.05, lift: [0.014, 0.05, tips + 0.03], depth: 0.012, tips: 0.08, turnIn: 0.022, seed: 2 });
  fringe(ctx, [[part + 0.02, 0.95, 1.0, fringeAt - 0.09, 0.044], [part - 0.05, 0.96, 0.58, fringeAt + 0.01, 0.042], [part - 0.12, 0.965, 0.14, fringeAt, 0.042], [part - 0.3, 0.95, -0.98, fringeAt - 0.08, 0.044], [part - 0.24, 0.96, -0.62, fringeAt + 0.01, 0.042], [part - 0.18, 0.965, -0.24, fringeAt + 0.01, 0.04]], o);
  for (const x of [1, -1]) lock(ctx, [[x * 0.98, 0.76, 0.026], [x * 1.16, 0.42, 0.042], [x * 1.12, len + 0.14, 0.04], [x * 0.98, len - 0.03, tips]], { ...o, width: 0.034, thick: 0.017, n: 7, main: true, tone: 0.06 });
} });

/** Short hair: spiky = how far the front stands up, sweep = where the fringe goes. */
export const crop = (color, { light, spiky = 0, sweep = 0.4, edge = SHORT, lift = 0.015, long = 0 } = {}) => ({ color, make(ctx) {
  const o = { color, light };
  const line = smoothLine(edge);
  comb(ctx, o, { n: ctx.s.hat ? 5 : 7, line: (a) => line(a) - (0.02 + long) * smoothstep(0.9, 1.4, a), knot: ctx.s.hat ? [0, 0.98] : [Math.PI, 0.93], tips: 0.1, root: 0.012, puff: lift + 0.017, depth: 0.0095, end: 0.02, seed: 2 });
  if (spiky) {
    for (const [i, [a, t, w]] of [[0.7, 0.78, 0.034], [0.36, 0.81, 0.038], [0, 0.82, 0.04], [-0.36, 0.81, 0.038], [-0.7, 0.78, 0.034], [0.95, 0.86, 0.036], [0.5, 0.9, 0.04], [0, 0.92, 0.042], [-0.5, 0.9, 0.04], [-0.95, 0.86, 0.036]].entries()) lock(ctx, [[a, t - 0.09, 0.008], [a * 0.97, t, 0.032], [a * 0.9, t + 0.035, 0.03 + 0.05 * spiky], [a * 0.8 - 0.1, t + 0.04, 0.036 + 0.085 * spiky]], { ...o, width: w, thick: 0.019, n: 5, main: i % 2 === 0, tone: (i % 3 - 1) * 0.07 });
    if (!ctx.level) for (const a of [1.6, 2.4, 3.1, -2.4, -1.6]) lock(ctx, [[a, 0.8, 0.02], [a, 0.92, 0.05], [a + 0.2, 0.99, 0.03 + 0.05 * spiky]], { ...o, width: 0.034, thick: 0.017, n: 5 });
  } else {
    fringe(ctx, [[0.52, 0.92, 0.6 + sweep, 0.55 - long, 0.038], [0.2, 0.95, 0.24 + sweep, 0.625 - long, 0.046], [-0.12, 0.96, -0.12 + sweep, 0.575 - long, 0.046], [-0.44, 0.93, -0.58 + sweep * 0.8, 0.63 - long, 0.042], [-0.72, 0.88, -1.05 + sweep * 0.2, 0.52 - long, 0.034]], o);
  }
  for (const x of [1, -1]) lock(ctx, [[x * 1.1, 0.68, 0.016], [x * 1.27, 0.5, 0.024], [x * 1.31, 0.33, 0.01]], { ...o, width: 0.027, thick: 0.012, n: 5 });
} });

/** A perm: a soft cloud of hair and round curls that swell out of it; r = their size in head units. */
export const perm = (color, { light, r = 0.066, low = 0.3 } = {}) => ({ color, make(ctx) {
  const { level } = ctx, line = smoothLine(EDGE);
  shell(ctx, { edge: EDGE.map(([a, t]) => [a, Math.max(t, low - 0.06)]), color, light, lift: [0.034, 0.034, 0.085][level] });
  const list = [[0.3, 0.84, r * 1.05], [-0.28, 0.86, r * 1.2], [0.88, 0.71, r * 1.16], [-0.86, 0.71, r * 1.06], [1.26, 0.44, r * 1.14], [-1.26, 0.45, r * 1.2], [0.2, 1, r * 1.3]];
  for (const [t, n, from, k] of [[0.8, 3, 1.75, 1.3], [0.56, 4, 1.6, 1.3], [low - 0.05, 3, 2.1, 1.1]]) for (let i = 0; i < n; i++) list.push([lerp(from, TAU - from, i / (n - 1)), Math.max(t, line(Math.PI)) + 0.02 * jag(i, n), r * k * (1 + 0.08 * jag(i, 3))]);
  curls(ctx, list, color, light);
} });

/** Hair only at the sides and behind, and a few strands over the top. */
export const balding = (color, { light } = {}) => ({ color, bald: true, make(ctx) {
  const { level } = ctx, o = { color, light };
  fall(ctx, o, { n: 7, from: 1.5, t0: 0.68, low: () => 0.2, lift: [0.001, 0.022, 0.008], depth: 0.008, tips: 0.07, seed: 3 });
  if (level) return;
  for (const a of [0.3, 0, -0.3]) lock(ctx, [[a + 2.6, 0.72, 0.01], [a * 2, 0.97, 0.012], [a * 1.5 - 0.5, 0.82, 0.003]], { ...o, width: 0.019, thick: 0.004, n: 6, tone: 0.2 });
} });

/** Ponytail behind (under a cap when there is no fringe). */
export const ponytail = (color, { light, tie = '#f0803c', y = 0.62, len = 0.2, fringed = true } = {}) => ({ color, make(ctx) {
  const { m, B, level } = ctx, o = { color, light }, hu = m.hu, c = [0, m.chin + m.hh * y, -0.152 * hu], bone = ctx.s.sway ? 'sway' : 'head';
  comb(ctx, o, { n: 7, seed: 3, line: smoothLine(EDGE), knot: [Math.PI, y], to: 0.92, puff: 0.028, depth: 0.0075, end: 0.016 });
  if (fringed) fringe(ctx, [[0.55, 0.91, 1.06, 0.48, 0.036], [0.36, 0.94, 0.74, 0.57, 0.038], [0.12, 0.955, 0.32, 0.6, 0.038], [-0.55, 0.91, -1.06, 0.5, 0.036], [-0.34, 0.94, -0.72, 0.58, 0.038], [-0.1, 0.955, -0.2, 0.605, 0.038]], o);
  for (const x of [1, -1]) lock(ctx, [[x * 1.12, 0.6, 0.018], [x * 1.24, 0.36, 0.03], [x * 1.14, 0.08, 0.024]], { ...o, width: 0.022, thick: 0.013, n: 6, main: true });
  if (level < 2) B(made(CLOTH, hoop([0, c[1], c[2] - 0.016 * hu], 0.018 * hu, 0.0085 * hu, wash(tie, 0.1), { n: level ? 6 : 10, sides: level ? 3 : 6, u: [1, 0, 0], v: [0, 1, 0.25] })), 'head');
  const q = len / 0.2, spine = [[0, 0.004, 0.012], [0.02, -0.024, 0.03], [0.004, -0.056, 0.043], [-0.04 * q, -0.078, 0.048], [-0.095 * q, -0.084, 0.045], [-0.15 * q, -0.076, 0.036], [-0.2 * q, -0.062, 0.023], [-0.235 * q, -0.06, 0.008]].filter((_, i) => !level || i % 2 === 0 || i === 7).filter((_, i) => level < 2 || i % 2 === 0);
  ropes(ctx, o, spine.map(([dy, dz, r]) => [0, c[1] + dy, c[2] + dz, r * hu]), { n: 3, twist: 0.2, depth: 0.1, squash: 0.85, shade: [0.8, 0.2], tip: 0.014 * hu }, bone);
} });
