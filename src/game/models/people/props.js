// What people carry: the satchel of the heroes and the things in people's left hands. Every prop is of its own stuff
// (render/surfaces.js): brass, enamel, straw, wood, paint, leather.
import { Vector3 } from 'three';
import { PolyMesh } from '../../../modeler/index.js';
import { strap } from './wear.js';
import { CLOTH, TAU, ball, flow, hoop, made, pad, roundBox, shade, skin, slip, smoothstep, strand, tube, vert, wash } from './kit.js';

/** A little temple bell that hangs from its ring at the origin. */
function bell(color, size = 1) {
  const st = [[0.013, -0.035], [0.0195, -0.038], [0.0175, -0.029], [0.013, -0.014], [0.0085, -0.006], [0.002, 0.002]].map(([r, y]) => [0, y * size, 0, r * size, r * size]);
  return [
    made('brass', tube(st, ({ i }) => wash(color, i === 0 ? -0.9 : i === 1 ? 0.35 : 0.05), { sides: 9, caps: [true, false] })),
  ];
}

/**
 * The satchel of the heroes: a soft canvas bag behind the left hip. A piped flap with the sign of the joined halves,
 * three talismans hanging out from under it, a leather tab with a brass stud, a red radio, a bell and a tassel.
 */
export const satchel = (c) => (ctx) => {
  const { m, B, level } = ctx, y = m.hip.y - 0.04, x = 0.158, z = -0.118, yaw = -0.72;
  strap(c.bag, -1, { w: 0.0185, low: y + 0.12, lift: 0.021, buckle: c.brass })(ctx);
  const place = (mesh) => mesh.rotateY(yaw).translate(x, y, z); // built with its outer face towards -z
  const [W, H, D] = [0.255, 0.19, 0.088], P = 0.13, on = (mesh, k = P) => B(place(mesh), () => ['legL', k]);
  const bag = ({ t, s: si, c: co }) => wash(c.bag, 0.2 * t - 0.42 * smoothstep(0.5, 0, t) - 0.3 * smoothstep(0, 1, co));
  on(made(CLOTH, roundBox([0, 0, 0], [W, H, D], bag, { sides: [12, 8, 4][level], rings: [4, 4, 3][level], p: level === 2 ? 40 : 4.6, q: level ? 8 : 4.2, shape: level ? null : (p) => { const k = smoothstep(0.3, -0.7, p.y / (H / 2)); p.x *= 1 + 0.045 * k; p.z *= 1 + 0.16 * k; } })));
  if (level === 2) return;
  // Flap: over the back edge, over the top and down the front, with round corners.
  const prof = level ? [[H / 2 + 0.004, 0.01], [H / 2 - 0.004, -D / 2 - 0.006], [-0.046, -D / 2 - 0.014]] : flow([[H / 2 - 0.012, 0.036], [H / 2 + 0.009, 0.018], [H / 2 + 0.011, -0.024], [H / 2 - 0.012, -D / 2 - 0.008], [H / 2 - 0.06, -D / 2 - 0.0135], [0, -D / 2 - 0.0165], [-0.056, -D / 2 - 0.0165]], 6), cols = level ? 3 : 8, last = prof.length - 1;
  const half = W / 2 + 0.006, lower = (u, i) => (prof[last][0] - prof[0][0]) * -0.22 * Math.max(0, Math.abs(u) - 0.55) ** 2 * 5 * (i / last) ** 4;
  const at = (u, i) => new Vector3(-u * half * (i > 2 || level ? 1 : 0.97), prof[i][0] + lower(u, i), prof[i][1] + 0.016 * Math.abs(u) ** 5 * (level ? 0.4 : 1));
  const flap = skin(prof.map((_, i) => Array.from({ length: cols + 1 }, (_, k) => vert(at((k / cols) * 2 - 1, i), wash(c.bag, 0.5 - 0.42 * (i / last) - 0.2 * Math.abs((k / cols) * 2 - 1) ** 4)))), { closed: false }), q = new Vector3();
  let sum = 0;
  for (const f of flap.faces) sum += f.areaNormal(q).dot(f.center(new Vector3()));
  if (sum < 0) flap.flip(true);
  on(made(CLOTH, flap));
  const e = level ? 2 : 1, edge = [...Array.from({ length: last - e + 1 }, (_, i) => at(-1, i + e)), ...Array.from({ length: cols - 1 }, (_, k) => at(((k + 1) / cols) * 2 - 1, last)), ...Array.from({ length: last - e + 1 }, (_, i) => at(1, last - i))];
  on(made(CLOTH, strand(edge, 0.0062, 0.0062, [0, 0, -1], (t) => wash(c.trim, 0.15), { sides: 3, caps: [false, false] })));
  // Sign: two halves of one slip that fit together along a stair.
  const zf = -D / 2 - 0.0172;
  if (level) on(made(CLOTH, slab([[-0.036, -0.004], [0.036, -0.004], [0.036, 0.062], [-0.036, 0.062]], zf - 0.002, c.sign)));
  else for (const [d, dy] of [[1, 0.004], [-1, -0.004]]) {
    const outline = [[d * 0.036, 0.034], [d * 0.036, -0.034], [d * 0.0045 - 0.008, -0.034], [d * 0.0045 - 0.008, -0.011], [d * 0.0045, -0.011], [d * 0.0045, 0.011], [d * 0.0045 + 0.008, 0.011], [d * 0.0045 + 0.008, 0.034]].map(([a, b]) => [a, b + dy + 0.022]);
    on(made(CLOTH, slab(outline, zf - 0.0045, c.sign, 0.006)));
  }
  // Three talismans under the flap: long papers with a red seal line, each with its own curl.
  for (const [i, dx] of [-0.074, -0.002, 0.07].entries()) {
    const len = [0.115, 0.135, 0.12][i], tilt = [0.12, -0.03, -0.14][i], curl = [0.02, 0.012, 0.024][i], rows = level ? 3 : 4;
    const pts = Array.from({ length: rows }, (_, r) => { const t = r / (rows - 1); return [-(dx + tilt * t * len), -0.026 - t * len, -D / 2 - 0.004 - (i === 1 ? 0.003 : 0) - 0.012 * t - curl * t ** 3]; });
    on(made('plain', strand(pts, 0.0235, 0.0016, [0, 0.1, -1], (t) => wash(c.paper, 0.3 * t - 0.5 * (1 - t) ** 3), { sides: 4, caps: [false, true] })), 0.17);
    if (level) continue;
    const mark = (a, b, w, dz = -0.0032) => on(made(CLOTH, strand(pts.slice(a, b).map(([px, py, pz]) => [px, py, pz + dz]), w, 0.0009, [0, 0.1, -1], '#cf3a28', { sides: 3, caps: [false, false] })), 0.17);
    mark(1, 4, 0.0036); mark(2, 4, 0.0105, -0.003);
  }
  // Radio on the side towards the back, its aerial up.
  on(made('paint', roundBox([-0.158, 0.004, 0.0], [0.054, 0.106, 0.074], ({ t }) => wash(c.radio, 0.3 * t - 0.15), { sides: 8, rings: 3, p: 7, q: 7 })));
  if (level) return;
  on(made('plaster', pad((u, v, l) => [-0.158 + u, -0.012 + v, -0.037 - l], slip(0.036, 0.04, 9, 4), (r) => wash('#f3e4c4', r ? 0 : -0.7), { h: 0.004, bevel: 0.003 })));
  for (const v of [-0.02, -0.004]) on(made(CLOTH, strand([[-0.171, v, -0.0418], [-0.145, v, -0.0418]], 0.0014, 0.001, [0, 0, -1], '#8a6a4c', { sides: 3, caps: [false, false] })));
  on(made('brass', pad((u, v, l) => [-0.17 + u, 0.034 + v, -0.037 - l], slip(0.016, 0.016, 6, 2), c.brass, { h: 0.007, bevel: 0.002 })));
  on(made('iron', strand([[-0.166, 0.05, 0.022], [-0.176, 0.205, 0.034], [-0.1765, 0.21, 0.034]], (t) => (t > 0.4 ? 0.0052 : 0.0026) * (t === 0.5 ? 0.5 : 1), (t) => (t > 0.6 ? 0.0052 : 0.0026), [1, 0, 0], '#d9dadb', { sides: 4 })));
  // Leather tab with a stud, rings for the strap, the bell and its tassel on the other side.
  on(made('leather', pad((u, v, l) => [u, -0.05 + v, zf - 0.002 - l], slip(0.034, 0.05, 9, 4), (r) => wash(c.leather, r ? 0.1 : -0.6), { h: 0.008, bevel: 0.005 })));
  on(made('brass', ball([0, -0.056, zf - 0.0105], [0.0085, 0.0085, 0.005], c.brass, { sides: 6, rings: 3 })));
  for (const u of [1]) on(made('brass', hoop([u * (W / 2 + 0.004), H / 2 - 0.028, 0.004], 0.014, 0.0032, c.brass, { u: [0, 0, 1], v: [0, 1, 0], n: 7, sides: 3 })));
  const hangAt = [W / 2 + 0.012, H / 2 - 0.046, -0.03], cord = '#c8452f';
  for (const part of bell(c.brass, 1.15)) on(part.translate(...hangAt), 0.17);
  on(made(CLOTH, strand([[hangAt[0], hangAt[1] - 0.046, hangAt[2]], [hangAt[0] + 0.002, hangAt[1] - 0.058, hangAt[2]], [hangAt[0] + 0.003, hangAt[1] - 0.1, hangAt[2] - 0.002]], (t) => 0.004 + 0.0065 * smoothstep(0, 0.5, t), (t) => 0.004 + 0.0055 * smoothstep(0, 0.5, t), [1, 0, 0], (t) => wash(cord, 0.3 * t - 0.2), { sides: 5 })), 0.17);
};

/** Plate facing -z with a stair outline [x, y]; thick: with an edge behind it. */
function slab(outline, z, color, thick = 0) {
  const m = new PolyMesh(), v = outline.map(([x, y]) => vert([x, y, z], color)), w = v.length, q = new Vector3();
  m.addFace([v[0], v[1], v[2], v[3]]); // the outline is a stair: a strip between its long sides
  for (let i = 3; i + 1 < w - 1; i += 2) m.addFace(i === 3 ? [v[3], v[4], v[w - 1], v[0]] : [v[i], v[i + 1], v[w - 1]]);
  for (const f of m.faces) if (f.areaNormal(q).z > 0) f.v.reverse();
  if (!thick) return m;
  const cx = outline.reduce((s, p) => s + p[0], 0) / w, cy = outline.reduce((s, p) => s + p[1], 0) / w, back = outline.map(([x, y]) => vert([x + (x - cx) * 0.05, y + (y - cy) * 0.05, z + thick], shade(color, 0.5)));
  for (let i = 0; i < w; i++) { const f = m.addFace([v[i], v[(i + 1) % w], back[(i + 1) % w], back[i]]); f.areaNormal(q); const e = f.center(new Vector3()); if (q.x * (e.x - cx) + q.y * (e.y - cy) < 0) f.v.reverse(); }
  return m;
}

// ---------------------------------------------------------------- in the left hand

/** Puts a mesh modelled around the origin (grip in the middle, y up when the forearm points forward) into the curled left hand; r = radius of its grip. */
const held = ({ m, B }, mesh, r = 0.022) => B(mesh.rotateX(Math.PI / 2).translate(m.hand.x - 0.016 - r, m.wristY - 0.064, m.hand.z + 0.004), 'elbowL'); // up in the hand = the thumb, +z

export const thermos = (color, lid = '#d9d5cc') => (ctx) => {
  if (ctx.level === 2) return;
  const add = (what, rows, paint) => held(ctx, made(what, tube(rows.map(([y, r]) => [0, y, 0, r, r]), paint, { sides: ctx.level ? 7 : 12 })), 0.036);
  if (ctx.level) { add('enamel', [[-0.085, 0.034], [0.085, 0.036]], color); add('iron', [[0.086, 0.034], [0.142, 0.03]], lid); return; }
  add('iron', [[-0.091, 0.031], [-0.079, 0.0355], [-0.075, 0.034]], '#c9cbc8');
  add('enamel', [[-0.075, 0.034], [-0.071, 0.037], [0.06, 0.037], [0.082, 0.031]], ({ t }) => wash(color, 0.35 * t - 0.2));
  add('iron', [[0.08, 0.031], [0.085, 0.033], [0.093, 0.0295]], '#c9cbc8');
  add('iron', [[0.092, 0.031], [0.097, 0.034], [0.132, 0.033], [0.146, 0.024]], ({ t }) => wash(lid, 0.3 * t - 0.1));
  // A painted flower, and a chip in the enamel.
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; held(ctx, made('enamel', ball([0.033 - 0.002, 0.02 + Math.cos(a) * 0.013, Math.sin(a) * 0.013], [0.006, 0.0085, 0.0085], '#f6d9d4', { sides: 4, rings: 2 })), 0.036); }
  held(ctx, made('enamel', ball([0.034, 0.02, 0], [0.006, 0.0062, 0.0062], '#e8b13c', { sides: 5, rings: 2 })), 0.036);
};
export const scanner = () => (ctx) => {
  if (ctx.level === 2) return;
  const l = ctx.level, o = { sides: l ? 5 : 8, rings: l ? 3 : 4 };
  held(ctx, made('rubber', roundBox([0, -0.01, 0], [0.034, 0.125, 0.038], '#2c3036', o)));
  held(ctx, made('paint', roundBox([0, 0.077, 0.03], [0.048, 0.054, 0.13], ({ t }) => wash('#e8a02c', 0.4 * t - 0.2), { ...o, p: 5 })));
  held(ctx, made('rubber', roundBox([0, 0.078, 0.09], [0.055, 0.061, 0.022], '#2c3036', { ...o, p: 5 })));
  held(ctx, made('glass', roundBox([0, 0.078, 0.099], [0.04, 0.04, 0.01], '#c03a30', { ...o, p: 5 })));
  if (!l) held(ctx, made('rubber', roundBox([0, 0.036, 0.022], [0.014, 0.026, 0.018], '#c03a30', { sides: 7, rings: 4 })));
};
export const screwdriver = () => (ctx) => {
  if (ctx.level === 2) return;
  const row = (r, y) => [0, y, 0, r, r], l = ctx.level;
  held(ctx, made('paint', tube([row(0.011, -0.06), row(0.0185, -0.052), row(0.0195, -0.02), row(0.0165, 0.01), row(0.019, 0.028), row(0.0125, 0.042)].filter((_, i) => !l || i % 2 === 1), ({ s: si, i }) => wash('#d9542f', i === 5 ? -0.4 : 0.2 * Math.abs(si)), { sides: l ? 5 : 10 })), 0.018);
  held(ctx, made('iron', tube([row(0.0058, 0.04), row(0.0055, 0.145), row(0.0085, 0.158), row(0.007, 0.172)], '#c6cace', { sides: l ? 4 : 7 })), 0.018);
};
/** Board (clip board or tablet) held at its lower edge. */
export const board = (color, face, { w = 0.19, h = 0.25, clip = null } = {}) => (ctx) => {
  if (ctx.level === 2) return;
  const l = ctx.level, put = (mesh) => held(ctx, mesh.translate(0.012, 0, 0), 0.006), o = { sides: l ? 4 : 8, rings: 3, p: l ? 40 : 12, q: 9 };
  put(made(clip ? 'wood' : 'rubber', roundBox([0.006, h * 0.36, 0.03], [0.014, h, w], color, o)));
  put(made(clip ? 'plain' : 'glass', roundBox([-0.0015, h * 0.34, 0.03], [0.005, h * 0.86, w * 0.86], face, o)));
  if (clip) put(made('iron', roundBox([-0.003, h * 0.8, 0.03], [0.014, 0.026, w * 0.42], clip, o)));
  if (clip && !l) for (let i = 0; i < 4; i++) put(made('plain', strand([[-0.0052, h * (0.62 - i * 0.12), 0.03 - w * 0.32], [-0.0052, h * (0.62 - i * 0.12), 0.03 + w * (0.3 - 0.14 * (i % 2))]], 0.0022, 0.0006, [-1, 0, 0], '#9aa3ad', { sides: 4 })));
};
/** Something that hangs from the hand by a handle (specs with `hang: true`). */
const hung = ({ m, B }, mesh) => B(mesh.translate(m.hand.x - 0.022, m.hand.y - 0.05, m.hand.z + 0.004), 'sway');
/** A woven basket: staves in front of and behind each round, a rolled rim, a bent handle; a heap of `fill`. */
export const basket = (color, fill) => (ctx) => {
  const { level } = ctx, s = [14, 8, 5][level];
  const st = level ? [[0.07, -0.205], [0.092, -0.11], [0.097, -0.095]] : [[0.068, -0.21], [0.079, -0.196], [0.0845, -0.172], [0.089, -0.148], [0.0925, -0.124], [0.095, -0.102]];
  hung(ctx, made('straw', tube(st.map(([r, y]) => [0, y, 0, r, r * 1.3]), ({ i, k }) => wash(color, level ? 0 : (i + (k >> 1)) % 2 ? 0.3 : -0.5), { sides: s, caps: [true, false], shape: level ? null : (p, f) => { const w = 0.0042 * ((f.i + (f.k >> 1)) % 2 ? 1 : -0.6); p.x += f.s * w; p.z += f.c * w; } })));
  hung(ctx, made('straw', tube((level ? [[0.097, -0.108], [0.1, -0.095], [0.084, -0.1]] : [[0.096, -0.11], [0.106, -0.1], [0.098, -0.088], [0.086, -0.095]]).map(([r, y]) => [0, y, 0, r, r * 1.29]), ({ k, i }) => wash(color, (level ? 0.1 : k % 2 ? 0.35 : -0.15) - (i === 3 ? 0.6 : 0)), { sides: s, caps: [false, false] })));
  hung(ctx, made('clay', ball([0, -0.108, 0], [0.084, 0.032, 0.11], wash(fill, -0.45), { sides: Math.min(s, 10), rings: 2 })));
  if (!level) for (let i = 0; i < 10; i++) { // peanuts: two bumps each
    const a = i * 2.4, r = 0.076 * Math.sqrt((i + 0.4) / 10), c = [Math.cos(a) * r, -0.078 - 0.022 * (r / 0.076) ** 2, Math.sin(a) * r * 1.28], d = i * 1.7;
    hung(ctx, made('clay', strand([[-0.0205, 0], [-0.0105, 0.0095], [0, 0.007], [0.0115, 0.01], [0.022, 0]].map(([u]) => [c[0] + Math.cos(d) * u, c[1] + 0.004 * Math.sin(i), c[2] + Math.sin(d) * u]), (t) => [0.005, 0.0125, 0.0095, 0.013, 0.005][Math.round(t * 4)], (t) => [0.005, 0.0115, 0.009, 0.012, 0.005][Math.round(t * 4)], [0, 1, 0], wash(fill, 0.3 * ((i % 3) - 1)), { sides: 4, caps: [false, false] })));
  }
  if (level < 2) { const n = level ? 5 : 9, arc = Array.from({ length: n }, (_, i) => { const u = (i / (n - 1)) * Math.PI; return [0, -0.1 + 0.105 * Math.sin(u), Math.cos(u) * 0.122]; }); hung(ctx, made('wood', strand(arc, 0.0085, 0.0062, (p) => new Vector3(0, p.y + 0.12, p.z), (t) => wash(color, -0.45 + (level ? 0 : 0.25 * Math.sin(t * 60))), { sides: 4 }))); }
};
/** A soft bag with creases and two handles; leek: what sticks out. */
export const shoppingBag = (color, { leek = false, label = null } = {}) => (ctx) => {
  const { level } = ctx, st = [[0.046, 0.09, -0.292], [0.062, 0.112, -0.276], [0.067, 0.12, -0.23], [0.061, 0.115, -0.17], [0.05, 0.108, -0.12], [0.04, 0.1, -0.092], [0.034, 0.094, -0.09]].filter((_, i) => !level || i % 2 === 0);
  const pleat = (p, f) => { if (level) return; const d = 0.006 * Math.sin(f.a * 7 + p.y * 14) * smoothstep(0.1, 0.9, f.t); p.x += f.s * d; p.z += f.c * d; };
  hung(ctx, made('silk', tube(st.map(([a, b, y]) => [0, y, 0, a, b]), ({ t, a, p }) => wash(color, 0.35 * t - 0.4 * (1 - t) ** 2 + (level ? 0 : 0.28 * Math.sin(a * 7 + p.y * 14) * t)), { sides: [16, 8, 5][level], p: 2.4, shape: pleat })));
  if (level === 2) return;
  for (const x of [1, -1]) hung(ctx, made('silk', strand(flow([[x * 0.036, -0.1, 0.045], [x * 0.022, -0.045, 0.024], [x * 0.004, -0.004, 0], [x * 0.022, -0.045, -0.024], [x * 0.036, -0.1, -0.045]], level ? 5 : 9), 0.0085, 0.0028, [1, 0, 0], wash(color, -0.15), { sides: 4, caps: [false, false] })));
  if (leek && !level) for (const [z, x, c, h] of [[0.05, 0.004, '#6fae4a', 0.02], [0.075, -0.006, '#8cc05c', -0.01], [0.03, -0.012, '#5a9a42', 0.0]]) hung(ctx, made('leaf', strand(flow([[x, -0.17, z * 0.8], [x + 0.004, -0.09, z], [x + 0.012, 0.0, z + 0.045 + h], [x + 0.024, 0.075 + h, z + 0.11 + h]], 5), (t) => (t < 0.35 ? 0.0115 : 0.0125 * (1 - ((t - 0.35) / 0.65) ** 3) + 0.001), (t) => (t < 0.35 ? 0.0105 : 0.004), [1, 0, 0.2], (t) => (t < 0.3 ? '#f4f2dc' : wash(c, 0.5 * (t - 0.6))), { sides: 5 })));
};
/** Round palm-leaf fan with a bound rim. */
export const fan = (color, rim) => (ctx) => {
  if (ctx.level === 2) return;
  const l = ctx.level, n = l ? 8 : 16, c = [0, 0.165, 0];
  held(ctx, made('wood', strand([[0, -0.06, 0], [0, 0.02, 0], [0, 0.09, 0]], (t) => 0.0095 - 0.003 * t, (t) => 0.0095 - 0.003 * t, [1, 0, 0], '#a87a48', { sides: l ? 4 : 7 })), 0.012);
  const leaf = skin([[0, 0.5], [0.55, 0.8], [1, 1]].map(([r], i) => Array.from({ length: n }, (_, k) => { const a = (k / n) * TAU; return vert([l ? 0 : 0.003 * (k % 2 ? 1 : -1) * r, c[1] + Math.cos(a) * r * 0.103, Math.sin(a) * r * 0.112], wash(color, (l ? 0 : k % 2 ? 0.35 : -0.35) * Math.min(1, r * 1.4))); })), { caps: [false, false], outward: false });
  held(ctx, made('straw', leaf), 0.012);
  if (!l) held(ctx, made(CLOTH, hoop(c, 0.107, 0.0055, wash(rim, 0.1), { u: [0, 0, 1.045], v: [0, 0.965, 0], n: 20, sides: 5 })), 0.012);
};
/** A hand mill of stone with a wooden peg. */
export const millstone = () => (ctx) => {
  if (ctx.level === 2) return;
  const l = ctx.level, add = (rows, c) => held(ctx, made('stone', tube(rows.map(([r, y]) => [0, y, 0.01, r, r]), ({ t }) => wash(c, 0.4 * t - 0.25), { sides: l ? 8 : 13 })), 0.03);
  add(l ? [[0.084, 0.02], [0.084, 0.05]] : [[0.074, 0.017], [0.086, 0.024], [0.085, 0.047], [0.074, 0.053]], '#9a968e');
  add(l ? [[0.062, 0.05], [0.06, 0.09]] : [[0.06, 0.05], [0.0645, 0.06], [0.0635, 0.082], [0.052, 0.091]], '#b7b2a6');
  if (!l) { held(ctx, made('wood', strand([[0.046, 0.08, 0.01], [0.048, 0.118, 0.01], [0.049, 0.126, 0.01]], (t) => (t > 0.4 ? 0.0105 : 0.0075), (t) => (t > 0.4 ? 0.0105 : 0.0075), [1, 0, 0], '#8a5a34', { sides: 7 })), 0.03); }
};
