// Garments and things people carry. Each is a function (ctx) => void that adds parts; ctx: { s, m, B, level, T, torso, face }.
import { Vector3 } from 'three';
import { PolyMesh } from '../../../modeler/index.js';
import { rng } from '../../../modeler/math.js';
import { onTorso } from './body.js';
import { TAU, ball, band, block, brick, lerp, mix, outwards, oval, patch, skin, smoothstep, strand, tone, tube, vert } from './kit.js';

/** Collar of a cross-over jacket: the wearer's left lapel runs over the right one, down to the hem on the right. */
export const crossCollar = (color, { width = 0.036, to = null } = {}) => ({ m, B, level, T, torso, s }) => {
  const top = m.chin * 0.958, cross = lerp(m.waist, m.shoulder.y, 0.42), hem = to ?? m.chin * (s.top.hem ?? 0.565) + 0.004, w = width * m.k ** 0.5, n = level || !m.fine ? 1 : 2;
  const line = (pts) => { // finer steps so that the band hugs the chest
    const out = [];
    for (let i = 0; i + 1 < pts.length; i++) for (let j = 0; j < n; j++) out.push(pts[i].map((v, q) => lerp(v, pts[i + 1][q], j / n)));
    return [...out, pts[pts.length - 1]];
  };
  const paint = (t, k) => tone(color, k < -0.9 || k > 0.9 ? 0.72 : 1);
  const lay = (pts, lift) => B(band(level === 2 ? [pts[1], pts[3], pts[pts.length - 1]] : line(pts), T.at, paint, { lift, edge: 0.002, scale: 0.13 * m.g, flat: level > 0 }), torso);
  if (level < 2) lay([[-1.25, top, w * 0.8], [-0.75, top - 0.045 * m.k, w], [-0.3, lerp(top, cross, 0.62), w], [0.02, cross + 0.01, w], [0.22, cross - 0.05 * m.k, w * 0.9]], 0.007);
  lay([[1.25, top, w * 0.8], [0.75, top - 0.045 * m.k, w], [0.3, lerp(top, cross, 0.6), w], [-0.06, cross, w], [-0.42, m.waist + 0.005, w], [-0.5, m.hip.y + 0.01, w], [-0.52, hem, w]], 0.012);
  if (level === 2) return;
  // Standing part around the neck.
  const ring = (y, r, l) => [0, y, -0.008, (0.058 + r) * m.g ** 0.4, (0.05 + l) * m.g ** 0.4, (0.062 + r) * m.g ** 0.4];
  B(tube([ring(top - 0.03, 0.022, 0.0), ring(top + 0.02, 0.012, 0.0), ring(top - 0.005, 0.002, -0.006)], ({ i }) => tone(color, i === 1 ? 1.08 : i > 1 ? 0.7 : 1), { sides: [m.fine ? 12 : 9, 7][level], caps: [false, false] }), torso);
};

/** Belt band with a buckle in front (or a knot). */
export const belt = (color, { y = 0, h = 0.03, buckle = '#3b3f4a', at = -0.12 } = {}) => ({ m, B, level, T, torso }) => {
  if (level === 2) return;
  const Y = m.waist - 0.012 + y, sides = [16, 10][level];
  B(skin([[-h, 0.002], [-h * 0.7, 0.012], [h, 0.01]].map(([dy, l]) => Array.from({ length: sides }, (_, k) => vert(T.at((k / sides) * TAU, Y + dy, l), tone(color, dy === -h ? 0.75 : 1)))), { caps: [false, false] }), torso);
  if (buckle && !level) B(brick(T.at(at, Y, 0.014), [0.052, h * 2.1, 0.016], buckle), torso);
};

/** Strap around the chest from a shoulder (side 1 = left) to the opposite hip. */
export const strap = (color, side, { w = 0.017, low = null, lift = 0.02 } = {}) => ({ m, B, T, torso, level }) => {
  const top = m.shoulder.y + 0.03 * m.k, bot = low ?? m.hip.y + 0.02, pts = [];
  const n = [7, 4, 2][level];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([lerp(1.15, -1.25, t) * side, lerp(top, bot, t ** 1.1), w]); }
  const paint = (t, k) => tone(color, Math.abs(k) > 0.9 ? 0.75 : 1);
  B(band(pts, T.at, paint, { lift, edge: 0.004, scale: 0.13, flat: level > 0 }), torso);
  B(band(pts.map(([a, y, ww]) => [Math.PI - a, y, ww]), T.at, paint, { lift, edge: 0.004, scale: 0.13, flat: level > 0 }), torso);
};

/** The satchel of the heroes: behind the left hip, a flap with the sign of the joined halves, three papers, a radio. */
export const satchel = (c) => (ctx) => {
  const { m, B, level } = ctx, y = m.hip.y - 0.045, x = 0.152, z = -0.105, yaw = -0.72;
  strap(c.bag, -1, { w: 0.0165, low: y + 0.12 })(ctx);
  const place = (mesh) => mesh.rotateY(yaw).translate(x, y, z); // built with its outer face towards -z
  const swing = (k) => [() => ['legL', k]];
  const [W, H, D] = [0.25, 0.185, 0.082];
  const bag = [level ? brick([0, 0, 0], [W, H, D], c.bag) : block([0, 0, 0], [W, H, D], ({ i }) => (i === 0 ? c.trim : tone(c.bag, i === 1 ? 0.82 : 0.96)), { sides: 8, p: 6 })];
  if (level === 1) bag.push(brick([0, 0.03, -0.008], [W * 1.04, H * 0.78, D], tone(c.bag, 1.06)), brick([0, -H / 2, 0], [W * 1.02, 0.03, D * 1.05], c.trim));
  if (level < 2) {
    if (!level) bag.push(block([0, 0.026, -0.012], [W * 1.05, H * 0.8, D * 0.95], ({ i }) => (i === 0 ? c.trim : i === 3 ? tone(c.bag, 1.12) : c.bag), { sides: 8, p: 6, cut: 0.16 }));
    // Sign: two halves of one slip that fit together along a stair.
    const zf = level ? -0.052 : -0.062, half = (d, dy) => slab([[d * 0.036, 0.036], [d * 0.036, -0.036], [d * 0.004 - 0.008, -0.036], [d * 0.004 - 0.008, -0.012], [d * 0.004, -0.012], [d * 0.004, 0.012], [d * 0.004 + 0.008, 0.012], [d * 0.004 + 0.008, 0.036]].map(([a, b]) => [a, b + dy + 0.032]), zf, c.sign);
    if (!level) bag.push(half(1, 0.005), half(-1, -0.005));
    else bag.push(slab([[-0.036, -0.004], [0.036, -0.004], [0.036, 0.068], [-0.036, 0.068]], zf, c.sign));
  }
  for (const b of bag) B(place(b), ...swing(0.13));
  if (level < 2) for (const [i, dx] of [-0.07, 0.0, 0.066].entries()) { // papers under the flap
    const p = skin([0, 1, 2].map((r) => [-1, 1].map((q) => vert([dx + q * 0.0235 + r * 0.004 * (i - 1), -0.03 - r * 0.05, -0.0585 - r * 0.007 - (i === 1 ? 0.002 : 0)], tone(c.paper, r === 0 ? 0.85 : 1)))), { closed: false });
    const mark = skin([0, 1].map((r) => [-1, 1].map((q) => vert([dx + q * 0.007 + 0.006 * (i - 1), -0.066 - r * 0.045, -0.066 - r * 0.0063 - (i === 1 ? 0.002 : 0)], '#d2452f'))), { closed: false });
    B(place(p), () => ['legL', 0.17]);
    if (!level) B(place(mark), () => ['legL', 0.17]);
  }
  // Radio on the front side of the bag.
  const radio = [brick([-0.151, 0.005, 0.004], [0.05, 0.1, 0.07], c.radio)];
  if (!level) radio.push(tube([[-0.178, -0.012, 0.004, 0.001, 0.022], [-0.1795, 0.012, 0.004, 0.001, 0.022]], '#f1e3c4', { sides: 6 }), strand([[-0.151, 0.05, 0.028], [-0.156, 0.13, 0.034], [-0.16, 0.2, 0.04]], 0.0032, 0.0032, [1, 0, 0], '#d9dadb', { sides: 3 }));
  for (const r of radio) B(place(r), ...swing(0.13));
};

/** Flat plate facing -z with an outline [x, y]. */
function slab(outline, z, color) {
  const m = new PolyMesh(), v = outline.map(([x, y]) => vert([x, y, z], color)), w = v.length;
  m.addFace([v[0], v[1], v[2], v[3]]); // the outline is a stair: a strip between its long sides
  for (let i = 3; i + 1 < w - 1; i += 2) m.addFace(i === 3 ? [v[3], v[4], v[w - 1], v[0]] : [v[i], v[i + 1], v[w - 1]]);
  for (const f of m.faces) if (f.areaNormal(new Vector3()).z > 0) f.v.reverse();
  return m;
}

// ---------------------------------------------------------------- garments of the townspeople

/**
 * A second layer over the body: vests, open jackets, coats. gap = half angle of the opening in front (0 = closed),
 * hem = share of the chin height, puff = quilted rings, trim = colour of the edges, band = [y share, colour] strips.
 */
export const over = (color, { gap = 0.35, hem = 0.55, lift = 0.014, puff = 0, trim = null, bands = [], collar = 0.03, flare = 0 } = {}) => ({ m, B, level, T, torso }) => {
  const n = [bands.length > 1 ? 10 : 12, 8, 7][level], y0 = m.chin * hem, y1 = m.shoulder.y + 0.022 * m.k, long = hem < 0.5, fewer = bands.length > 1 && level < 2 ? 2 : 0, count = puff && !level ? 7 : [5, 4, 3][level], ys = Array.from({ length: count - fewer }, (_, i) => lerp(y0, y1, i / (count - 1 - fewer)));
  if (long && !level) ys.splice(1, 0, lerp(y0, ys[1], 0.5));
  const at = (a, y, l) => { // below the garment it hangs over: continue the hips downwards
    const low = Math.max(y, T.rows[0][0]), p = T.at(a, low, l + (low - y) * (0.12 + flare));
    return [p[0], y, p[2]];
  };
  const cols = (y, i) => Array.from({ length: n + 1 }, (_, k) => {
    const open = gap * (0.55 + 0.45 * smoothstep(m.shoulder.y, m.waist, y)), a = lerp(open, TAU - open, k / n), edge = gap && (k === 0 || k === n), quilt = puff && !level && i % 2 ? puff : 0;
    let c = edge && trim ? trim : tone(color, quilt ? 1.08 : puff && !level ? 0.86 : 1 - 0.1 * smoothstep(m.hip.y, y0, y));
    for (const [b, col, h = 0.02] of bands) if (Math.abs(y - m.chin * b) < h) c = col;
    return vert(at(a, y, lift + (level === 2 ? 0.022 : 0) + quilt + 0.008 * smoothstep(m.chest, m.shoulder.y, y) + (edge ? 0.004 : 0)), c);
  });
  for (const [b, , h = 0.02] of level === 2 ? [] : bands) ys.push(m.chin * b - h + 0.001, m.chin * b + h - 0.001, m.chin * b - h - 0.002, m.chin * b + h + 0.002);
  ys.sort((p, q) => p - q);
  B(outwards(skin(ys.map(cols), { closed: false })), long ? onTorso(m, true) : torso);
  if (level < 2 && collar) { // standing collar, open in front
    const y = m.chin * 0.955, ring = (dy, l) => Array.from({ length: 10 }, (_, k) => { const a = lerp(gap * 1.6 + 0.1, TAU - gap * 1.6 - 0.1, k / 9); return vert([Math.sin(a) * (0.064 + l) * m.g ** 0.4, y + dy, -0.008 + Math.cos(a) * (0.062 + l) * m.g ** 0.4], dy > 0 ? tone(trim ?? color, 1.05) : color); });
    B(outwards(skin([ring(-0.035, 0.028), ring(collar, 0.014)], { closed: false })), torso);
  }
};

/** Turn-down collar of a shirt or work jacket. */
export const shirtCollar = (color, { drop = 0.05, spread = 0.2 } = {}) => ({ m, B, level, torso }) => {
  if (level === 2) return;
  const y = m.chin * 0.965, n = level ? 6 : 10, g = m.g ** 0.4, row = (dy, l) => Array.from({ length: n + 1 }, (_, k) => {
    const a = lerp(spread, TAU - spread, k / n), tip = Math.abs(k / n - 0.5) > 0.42 ? 1.3 : 1;
    return vert([Math.sin(a) * (0.06 + l) * g, y + dy * (dy < 0 ? tip : 1), -0.008 + Math.cos(a) * (0.058 + l) * g], dy > 0 ? color : tone(color, 0.93));
  });
  B(outwards(skin([row(-drop, 0.036), row(0.016, 0.01)], { closed: false })), torso);
};

/** Little flowers scattered over a garment: at(a, y, lift) is its surface, width(y) the half angle they may cover. */
function sprinkle({ B, level, torso }, at, color, { y0, y1, width, n = 24, r = 0.013 }) {
  if (level) return;
  const next = rng(n * 31 + 7);
  for (let i = 0; i < n; i++) { // rows of a brick wall, shaken
    const f = (i + 0.5) / n, y = lerp(y0, y1, f) + 0.012, w = width(y), a = (((i * 0.618034) % 1) * 2 - 1) * w + (next() - 0.5) * 0.1, s = r * (0.8 + 0.5 * next()), q = s / 0.14, turn = next() * TAU;
    B(outwards(skin([[0, 1], [3, 2]].map((row) => row.map((k) => vert(at(a + Math.cos(turn + (k * TAU) / 4) * q, y + Math.sin(turn + (k * TAU) / 4) * s, 0.004), color))), { closed: false })), torso);
  }
}
export const flowers = (color, { n = 30, r = 0.013, lift = 0.002 } = {}) => (ctx) => sprinkle(ctx, (a, y, l) => ctx.T.at(a, y, l + lift), color, { y0: ctx.T.rows[0][0] + 0.02, y1: ctx.m.shoulder.y - 0.03, width: () => Math.PI, n, r });

/** Apron from the chest to the thighs, with a pattern, a band around the waist and a bow behind. */
export const apron = (color, { hem = 0.42, top = 0.86, dots = null, tie = null, pocket = null } = {}) => (ctx) => {
  const { m, B, level, T, torso } = ctx, lap = onTorso(m, true);
  const n = level ? 4 : 6, rows = level ? 4 : 6, t = tie ?? tone(color, 0.72), width = (f) => lerp(0.62, 1.5, smoothstep(0.25, 0.5, f));
  const at = (a, y, l) => { const low = Math.max(y, T.rows[0][0]), p = T.at(a, low, l + (low - y) * 0.1); return [p[0], y, p[2]]; };
  B(outwards(skin(Array.from({ length: rows }, (_, i) => Array.from({ length: n + 1 }, (_, k) => {
    const f = i / (rows - 1), y = lerp(m.chin * top, m.chin * hem, f), a = ((k / n) * 2 - 1) * width(f);
    return vert(at(a, y, 0.018), tone(color, 1.04 - 0.14 * f));
  })), { closed: false })), lap);
  if (dots) sprinkle({ ...ctx, torso: lap }, (a, y, l) => at(a, y, 0.018 + l), dots, { y0: m.chin * hem + 0.03, y1: m.chin * (top - 0.02), width: (y) => width((m.chin * top - y) / (m.chin * (top - hem))) * 0.9, n: 20 });
  if (level === 2) return;
  B(outwards(skin([-0.016, 0.016].map((d) => Array.from({ length: 11 }, (_, k) => vert(T.at(lerp(1.3, TAU - 1.3, k / 10), m.waist + d, 0.014), t))), { closed: false })), torso);
  for (const x of [1, -1]) {
    B(band([[x * 0.5, m.chin * top - 0.01, 0.011], [x * 0.75, m.shoulder.y + 0.012, 0.011], [x * 1.4, m.shoulder.y + 0.03 * m.k, 0.011], [x * 2.6, m.chin * 0.955, 0.011]], T.at, t, { lift: 0.02, scale: 0.1, flat: true }), torso);
    if (!level) {
      const b = T.at(Math.PI, m.waist, 0.02);
      B(strand([[0, b[1], b[2]], [x * 0.045, b[1] + 0.022, b[2] - 0.012], [x * 0.075, b[1] - 0.004, b[2] - 0.006]], (q) => 0.007 + 0.017 * Math.sin(q * Math.PI * 0.85), 0.006, [0, 0, -1], t, { sides: 4 }), torso);
      B(strand([[0, b[1], b[2]], [x * 0.022, b[1] - 0.06, b[2] - 0.012], [x * 0.032, b[1] - 0.12, b[2] - 0.006]], 0.012, 0.004, [0, 0, -1], tone(t, 0.92), { sides: 4 }), torso);
    }
  }
  if (pocket && !level) B(outwards(skin([0.555, 0.49].map((y) => [-0.4, 0, 0.4].map((a) => vert(at(a, m.chin * y, 0.026), pocket))), { closed: false })), lap);
};

/** Backpack with straps; size [w, h, d]. */
export const backpack = (color, { size = [0.26, 0.3, 0.13], y = 0.8, trim = null, pocket = null, box = false, lift = 0.016 } = {}) => ({ m, B, level, T, torso }) => {
  const [w, h, d] = size, back = T.at(Math.PI, m.chin * y, 0.01), c = [0, m.chin * y, back[2] - d / 2], t = trim ?? tone(color, 0.75);
  B(level ? brick(c, size, color) : block(c, size, ({ i }) => (i === 0 ? tone(color, 0.75) : i === 3 ? tone(color, 1.1) : color), { p: box ? 14 : 4.5, cut: box ? 0.05 : 0.2, inset: box ? 0.95 : 0.78, sides: 8 }), 'twist');
  if (level === 2) return;
  if (pocket) B(level ? brick([0, c[1] - h * 0.18, c[2] - d / 2], [w * 0.7, h * 0.4, 0.04], pocket) : block([0, c[1] - h * 0.18, c[2] - d / 2], [w * 0.7, h * 0.42, 0.06], pocket, { p: 5 }), 'twist');
  for (const x of [1, -1]) B(band([[x * 0.95, m.waist + 0.03, 0.015], [x * 0.72, m.chin * 0.82, 0.016], [x * 0.85, m.shoulder.y - 0.02, 0.017], [x * 1.3, m.shoulder.y + 0.03 * m.k, 0.017], [x * 2.3, m.shoulder.y, 0.017]], T.at, t, { lift, edge: lift - 0.012, scale: 0.12, flat: level > 0 }), torso);
};

// ---------------------------------------------------------------- on the head

/** Glasses on the nose; slip = how far down they sit (head units). */
export const glasses = (color, { slip = 0, r = 0.033, round = 2.2, lens = null } = {}) => ({ m, B, level, face }) => {
  if (level === 2) return;
  const { hu, eyeY } = m, n = level ? 6 : 10, y0 = eyeY - slip * hu, z = (x, y) => Math.max(face.z(x, y), face.z(0.05 * hu, y0)) + 0.012 * hu;
  for (const x of [1, -1]) {
    const cx = x * 0.0545 * hu, ring = (q) => oval(r * hu * q, r * hu * 0.9 * q, n, round).map(([a, b]) => vert([cx + a, y0 + b, z(cx + a, y0 + b)], color));
    const m1 = skin([ring(1.0), ring(0.83)], { caps: [false, false], outward: false });
    B(m1, 'head');
    if (lens) B(patch(cx, y0, oval(r * hu * 0.86, r * hu * 0.78, n, round), z, lens), 'head');
    const w = face.rows[4][1];
    if (!level) B(strand([[x * (0.0545 * hu + r * hu * 0.95), y0 + 0.006, z(x * 0.085 * hu, y0)], [x * (w + 0.004), eyeY + 0.006, -0.005]], 0.0028, 0.0028, [x, 0, 0.2], color, { sides: 3 }), 'head');
  }
  B(strand([[-0.024 * hu, y0 + 0.004, z(0.02, y0) + 0.001], [0.024 * hu, y0 + 0.004, z(0.02, y0) + 0.001]], 0.0032, 0.0032, [0, 0, 1], color, { sides: 3 }), 'head');
};

/** Cap or helmet: a shell down to `edge` with a brim. */
export const cap = (color, { edge = 0.68, back = 0.5, lift = 0.036, brim = 0.075, trim = null, stripe = null, top = 0, turn = 0 } = {}) => ({ m, B, level, face }) => {
  if (level === 2) lift += 0.016;
  const n = [16, 11, 7][level], steps = level === 2 ? [0.12, 0.6, 1] : level ? [0, 0.4, 0.85, 1] : [0, 0.22, 0.48, 0.85, 1], low = (a) => lerp(edge, back, smoothstep(0.6, 2, Math.min(Math.abs(a), TAU - Math.abs(a))));
  const at = (a, t, l) => { const p = face.at(a, t, l * m.hu); p.y += top * m.hu * smoothstep(0.7, 1, t); return p; };
  const dome = skin(steps.map((f) => Array.from({ length: n }, (_, k) => { const a = ((k + 0.5) / n) * TAU; return vert(at(a, lerp(0.985, low(a), f ** 0.85), lift), tone(color, 1.05 - 0.1 * f)); })), { caps: [true, false] }), c0 = new Vector3();
  if (level < 2) for (const f of dome.faces) { // crisp: the rim and a stripe over the middle
    f.center(c0);
    if (trim && f.v.every((v) => v.p.y < at(Math.atan2(v.p.x, v.p.z), lerp(0.985, low(Math.atan2(v.p.x, v.p.z)), 0.84), lift).y)) f.col = tone(trim, 1);
    else if (stripe && Math.abs(c0.x) < 0.01 * m.hu) f.col = tone(stripe, 1);
  }
  B(dome, 'head');
  if (!brim || level === 2) return;
  const c = level ? 4 : 8, row = (out, dy) => Array.from({ length: c + 1 }, (_, k) => { const a = lerp(-1.0, 1.0, k / c), p = at(a, low(a) + 0.01, lift), f = Math.cos(a * 1.25) ** 0.6; return vert([p.x * (1 + out * 0.6 * f), p.y + dy * f, p.z + out * m.hu * f * (brim / 0.1)], out ? tone(trim ?? color, 0.95) : tone(trim ?? color, 0.85)); });
  const b = skin([row(0, 0), row(0.1, -0.016)], { closed: false });
  if (turn) for (const v of b.verts()) v.p.set(-v.p.x, v.p.y, -v.p.z);
  B(b, 'head');
};

/** Straw hat: a crown and a wide brim. */
export const strawHat = (color, { r = 0.24, ribbon = '#9a4a3a', tilt = 0.06 } = {}) => ({ m, B, level }) => {
  const y = m.chin + m.hh * 0.8, s = [16, 10, 7][level], hu = m.hu;
  const hat = tube([[0, y - 0.018, -0.01, r * hu, r * hu], [0, y + 0.004, -0.01, r * 0.62 * hu, r * 0.62 * hu], [0, y + 0.008, -0.01, 0.152 * hu, 0.16 * hu], [0, y + 0.04, -0.01, 0.15 * hu, 0.158 * hu], [0, y + 0.092 * hu, -0.01, 0.125 * hu, 0.13 * hu], [0, y + 0.112 * hu, -0.01, 0.07 * hu, 0.075 * hu]],
    ({ i, a }) => tone(color, (i === 0 ? 0.92 : 1) - 0.06 * (Math.round(a * 3.2) % 2)), { sides: s, caps: [false, true] });
  for (const f of hat.faces) if (f.v.every((v) => v.p.y > y + 0.006 && v.p.y < y + 0.042)) f.col = tone(ribbon, 1);
  for (const v of hat.verts()) v.p.y += (v.p.z + 0.01) * -tilt;
  B(hat, 'head');
};

/** Lines of age: folds beside the mouth, crow's feet, bags under the eyes. */
export const age = (k = 1) => ({ m, B, level, face, s }) => {
  if (level) return;
  const { hu, eyeY, chin, hh, eh } = m, c = mix(s.skin, '#8c4a38', 0.42 * k), line = (pts, w) => {
    const P = pts.map(([x, y]) => [x * hu, y]), rows = [-1, 1].map((q) => P.map(([x, y], i) => { const X = x, Y = y + q * w * hu * (i === 0 || i === P.length - 1 ? 0.2 : 1); const v = vert([X, Y, face.z(X, Y) + 0.0016 * hu], c); v.n = face.normal(v.p); return v; }));
    const mesh = skin(rows, { closed: false });
    for (const f of mesh.faces) if (f.areaNormal(new Vector3()).z < 0) f.v.reverse();
    B(mesh, 'head');
  };
  const my = chin + hh * 0.165;
  for (const x of [1, -1]) {
    line([[x * 0.026, my + 0.035 * hu], [x * 0.036, my + 0.017 * hu], [x * 0.036, my - 0.004 * hu]], 0.002);
    line([[x * 0.034, eyeY - eh * 1.28], [x * 0.054, eyeY - eh * 1.5], [x * 0.074, eyeY - eh * 1.22]], 0.0017);
    line([[x * 0.085, eyeY - eh * 0.1], [x * 0.094, eyeY + eh * 0.05]], 0.0016);
  }
};

// ---------------------------------------------------------------- in the left hand and around the neck

const palmL = (m) => [m.hand.x, m.hand.y - 0.012, m.hand.z + 0.006];
/** Puts a mesh modelled around the origin (grip in the middle, y up when the forearm points forward) into the left hand. */
const held = ({ m, B }, mesh) => B(mesh.rotateX(Math.PI / 2).translate(...palmL(m)), 'elbowL'); // up in the hand = the thumb, +z

export const thermos = (color, lid = '#d9d5cc') => (ctx) => {
  if (ctx.level === 2) return;
  const s = ctx.level ? 6 : 10;
  held(ctx, tube([[0, -0.085, 0, 0.032, 0.032], [0, -0.08, 0, 0.036, 0.036], [0, 0.085, 0, 0.036, 0.036], [0, 0.088, 0, 0.033, 0.033], [0, 0.092, 0, 0.034, 0.034], [0, 0.135, 0, 0.032, 0.032], [0, 0.142, 0, 0.026, 0.026]].filter((_, i) => !ctx.level || i % 2 === 0), ({ i }) => ((ctx.level ? i > 1 : i > 3) ? lid : i === 3 ? '#8d8f92' : color), { sides: s }));
};
export const scanner = () => (ctx) => {
  if (ctx.level === 2) return;
  held(ctx, brick([0, -0.01, 0], [0.032, 0.12, 0.036], '#2c3036'));
  held(ctx, brick([0, 0.075, 0.03], [0.044, 0.05, 0.125], '#e8a02c'));
  held(ctx, brick([0, 0.077, 0.095], [0.05, 0.056, 0.012], '#c03a30'));
};
export const screwdriver = () => (ctx) => {
  if (ctx.level === 2) return;
  held(ctx, tube([[0, -0.055, 0, 0.013, 0.013], [0, -0.045, 0, 0.018, 0.018], [0, 0.03, 0, 0.018, 0.018], [0, 0.04, 0, 0.01, 0.01]], '#d9542f', { sides: 6 }));
  held(ctx, tube([[0, 0.04, 0, 0.006, 0.006], [0, 0.16, 0, 0.005, 0.005]], '#c6cace', { sides: 4 }));
};
/** Board (clip board or tablet) held at its lower edge. */
export const board = (color, face, { w = 0.19, h = 0.25, clip = null } = {}) => (ctx) => {
  if (ctx.level === 2) return;
  held(ctx, brick([0.026, h * 0.36, 0.03], [0.012, h, w], color));
  held(ctx, brick([0.0185, h * 0.34, 0.03], [0.004, h * 0.86, w * 0.86], face));
  if (clip) held(ctx, brick([0.016, h * 0.8, 0.03], [0.012, 0.024, w * 0.4], clip));
};
/** Something that hangs from the hand by a handle (specs with `hang: true`). */
const hung = ({ m, B }, mesh) => { const [x, y, z] = palmL(m); return B(mesh.translate(x + 0.012, y - 0.03, z), 'sway'); };
export const basket = (color, fill) => (ctx) => {
  const { level } = ctx, s = [12, 8, 5][level];
  hung(ctx, tube([[0, -0.205, 0, 0.066, 0.085], [0, -0.2, 0, 0.074, 0.095], [0, -0.11, 0, 0.09, 0.118], [0, -0.095, 0, 0.096, 0.124], [0, -0.1, 0, 0.082, 0.11]], ({ i, a }) => tone(color, i === 3 ? 1.12 : (Math.round(a * 4) + i) % 2 ? 0.86 : 1), { sides: s, caps: [true, false] }));
  hung(ctx, ball([0, -0.105, 0], [0.08, 0.03, 0.106], ({ a, i }) => tone(fill, (Math.round(a * 5) + i) % 2 ? 0.86 : 1.06), { sides: s, rings: 3 }));
  if (level < 2) hung(ctx, strand(Array.from({ length: level ? 5 : 8 }, (_, i, n = level ? 4 : 7) => [0, -0.1 + 0.115 * Math.sin((i / n) * Math.PI), Math.cos((i / n) * Math.PI) * 0.112]), 0.008, 0.006, [0, 1, 0.01], tone(color, 0.8), { sides: 4 }));
};
export const shoppingBag = (color, { leek = false } = {}) => (ctx) => {
  hung(ctx, tube([[0, -0.29, 0, 0.05, 0.1], [0, -0.27, 0, 0.06, 0.115], [0, -0.1, 0, 0.045, 0.105], [0, -0.02, 0, 0.008, 0.03]], ({ i }) => tone(color, i === 0 ? 0.8 : i === 3 ? 0.9 : 1), { sides: ctx.level ? 5 : 8 }));
  if (leek && !ctx.level) for (const [z, c] of [[0.05, '#6fae4a'], [0.075, '#8cc05c'], [0.03, '#5a9a42']]) hung(ctx, strand([[0, -0.14, z], [0.01, 0.0, z + 0.05], [0.02, 0.09, z + 0.11]], 0.012, 0.005, [1, 0, 0], (t) => (t < 0.3 ? '#f2f0dc' : c), { sides: 4 }));
};
/** Round fan or disc on a short handle. */
export const fan = (color, rim) => (ctx) => {
  if (ctx.level === 2) return;
  held(ctx, brick([0, 0.02, 0], [0.012, 0.13, 0.014], '#a87a48'));
  held(ctx, tube([[0, 0.07, 0, 0.004, 0.03], [0, 0.1, 0, 0.005, 0.082], [0, 0.165, 0, 0.005, 0.105], [0, 0.23, 0, 0.005, 0.08], [0, 0.26, 0, 0.004, 0.03]], ({ c }) => (Math.abs(c) > 0.8 ? rim : color), { sides: 6 }));
};
export const millstone = () => (ctx) => {
  if (ctx.level === 2) return;
  held(ctx, tube([[0, 0.02, 0.01, 0.078, 0.078], [0, 0.026, 0.01, 0.084, 0.084], [0, 0.05, 0.01, 0.084, 0.084], [0, 0.056, 0.01, 0.062, 0.062], [0, 0.085, 0.01, 0.06, 0.06]], ({ i }) => (i > 2 ? '#a9a59c' : '#8d8a84'), { sides: ctx.level ? 7 : 12 }));
  if (!ctx.level) held(ctx, brick([0.055, 0.1, 0.01], [0.016, 0.04, 0.016], '#8a5a34'));
};

/** Cord around the neck with a whistle (or a badge when `card`). */
export const whistle = (cord, color, { card = null } = {}) => ({ m, B, T, torso, level }) => {
  if (level === 2) return;
  const y0 = m.chin * 0.95, y1 = m.chin * (card ? 0.78 : 0.81), lift = card ? 0.03 : 0.014;
  const at = (a, y, l) => T.at(a, y, l + 0.026 * smoothstep(0.2, 0.5, Math.abs(a))); // over the edges of a jacket
  for (const x of [1, -1]) B(band([[x * 1.5, y0, 0.005], [x * 0.75, m.shoulder.y + 0.02, 0.005], [x * 0.5, lerp(m.shoulder.y, y1, 0.5), 0.005], [x * 0.05, y1, 0.005]], at, cord, { lift, scale: 0.12, flat: true }), torso);
  const p = T.at(0, y1 - 0.012, lift + 0.006);
  if (card) B(brick([p[0], p[1] - 0.04, p[2]], [0.06, 0.082, 0.006], card), torso);
  else { B(ball([p[0], p[1] - 0.01, p[2]], [0.013, 0.019, 0.019], color, { sides: 7, rings: 3 }), torso); B(brick([p[0], p[1] - 0.002, p[2] + 0.02], [0.02, 0.013, 0.03], color), torso); }
};
/** Name plate or pocket on the chest: side 1 = the wearer's left. */
export const plate = (color, side = 1, { y = 0.82, w = 0.05, h = 0.026, lift = 0.02 } = {}) => ({ m, B, T, torso, level }) => {
  if (level) return;
  const x0 = side * 0.42, g = (a, b) => vert(T.at(x0 + (a * w) / 0.24, m.chin * y + b * h, lift), color);
  B(outwards(skin([[g(-1, -0.5), g(1, -0.5)], [g(-1, 0.5), g(1, 0.5)]], { closed: false })), torso);
};
/** Buttons (cloth knots when `knot`) down the middle. */
export const buttons = (color, { from = 0.88, to = 0.6, n = 4, knot = false, lift = 0.006, x = 0 } = {}) => ({ m, B, T, torso, level }) => {
  if (level) return;
  for (let i = 0; i < n; i++) {
    const y = m.chin * lerp(from, to, i / (n - 1)), p = T.at(x, y, lift);
    B(knot ? brick(p, [0.062, 0.009, 0.012], color) : ball(p, [0.008, 0.008, 0.006], color, { sides: 5, rings: 2 }), torso);
  }
};
/** A line down the middle: zip, placket. */
export const zip = (color, { from = 0.94, to = null, w = 0.006, lift = 0.004 } = {}) => ({ m, B, T, torso, s, level }) => {
  if (level) return;
  const end = m.chin * (to ?? s.top.hem ?? 0.565), ys = [m.chin * from, ...T.rows.map((r) => r[0]).reverse().filter((y) => y < m.chin * from - 0.02 && y > end + 0.02), end];
  B(band(ys.map((y) => [0, y, w]), T.at, color, { lift, scale: 0.12, flat: true }), torso);
};
/** Hood lying on the back. */
export const hood = (color, lining) => ({ m, B, level, torso }) => {
  if (level === 2) return;
  const y = m.chin * 0.93, n = level ? 5 : 8, g = m.g ** 0.4;
  const roll = Array.from({ length: n + 1 }, (_, i) => {
    const a = lerp(0.62, TAU - 0.62, i / n), back = smoothstep(1.2, Math.PI, Math.min(a, TAU - a));
    return [Math.sin(a) * (0.084 + 0.02 * back) * g, y + 0.012 - 0.045 * back, (Math.cos(a) * 0.08 - 0.012 - 0.03 * back) * g];
  });
  const fat = (a, b) => (t) => a + b * Math.sin(t * Math.PI);
  B(strand(roll, fat(0.02, 0.045), fat(0.014, 0.016), (p) => new Vector3(p.x, 0.02, p.z), (t, k) => (k > 0.6 ? lining : color), { sides: level ? 4 : 6 }), torso);
};
/** Cloth tied over the hair. */
export const kerchief = (color, edge = null) => ({ m, B, level, face }) => {
  const n = [14, 9, 6][level], low = (a) => lerp(0.76, 0.36, smoothstep(0.5, 1.9, Math.min(a, TAU - a)));
  B(skin([0, 0.35, 0.7, 0.92, 1].filter((_, i) => level < 2 || i % 2 === 0).map((f) => Array.from({ length: n }, (_, k) => { const a = (k / n) * TAU; return vert(face.at(a, lerp(0.985, low(a), f), 0.03 * m.hu), f > 0.9 && edge ? edge : tone(color, 1.04 - 0.1 * f)); })), { caps: [true, false] }), 'head');
  if (!level) for (const x of [1, -1]) B(strand([face.at(Math.PI, 0.36, 0.03), face.at(Math.PI + x * 0.22, 0.24, 0.05), face.at(Math.PI + x * 0.3, 0.08, 0.05)], (t) => 0.012 + 0.012 * t, 0.005, [0, 0, -1], color, { sides: 4 }), 'head');
};
