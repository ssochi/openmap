// What people carry: the satchel of the heroes and the things in people's left hands. Every prop is of its own stuff
// (render/surfaces.js): brass, enamel, straw, wood, paint, leather.
import { Vector3 } from 'three';
import { PolyMesh } from '../../../modeler/index.js';
import { strap } from './wear.js';
import { CLOTH, PLAIT, TAU, ball, flow, hoop, made, lerp, oval, pad, roundBox, skin, slip, smoothstep, strand, tube, vert, wash } from './kit.js';

/** A little temple bell that hangs from its ring at the origin. */
const bell = (color, size = 1) => made('brass', tube([[0.013, -0.035], [0.0205, -0.038], [0.0175, -0.026], [0.0115, -0.01], [0.002, 0.002]].map(([r, y]) => [0, y * size, 0, r * size, r * size]), ({ i }) => wash(color, [-0.9, 0.35, 0.05, 0.1, 0.1][i]), { sides: 7, caps: [true, false] }));

/** A thin strip along points, seen from the side `out`: what is painted on a paper. */
const strip = (pts, w, out, color) => {
  const P = pts.map((p) => new Vector3(...p)), o = new Vector3(...out), d = new Vector3().subVectors(P[P.length - 1], P[0]).normalize(), side = d.cross(o).normalize();
  const m = skin(P.map((p) => [-1, 1].map((k) => vert(p.clone().addScaledVector(side, k * w), color))), { closed: false });
  return m.faces[0].areaNormal(new Vector3()).dot(o) < 0 ? m.flip(true) : m;
};

/**
 * The satchel of the heroes, which one sees all day: a plump canvas bag behind the left hip under a thick flap with a bound,
 * round edge and the sign of the mountain; three talismans that swing out from under it, a red radio, a bell with a tassel.
 */
export const satchel = (c) => (ctx) => {
  const { m, B, level } = ctx, y = m.hip.y - 0.035, x = 0.158, z = -0.122, yaw = -0.72;
  strap(c.bag, -1, { w: 0.02, low: y + 0.075, end: 0.98, lift: 0.026, buckle: c.brass })(ctx);
  const place = (mesh) => mesh.rotateY(yaw).translate(x, y, z); // built with its outer face towards -z
  const [W, H, D] = [0.25, 0.185, 0.09], P = 0.13, on = (mesh, k = P) => B(place(mesh), () => ['legL', k]);
  const swing = (mesh, top, long) => B(place(mesh), (p) => ['legL', P + 0.34 * smoothstep(top, top - long, p.y - y)]); // free ends lag behind the bag
  // Plump at the bottom, drawn in under the flap.
  const bag = ({ t, c: co, p }) => wash(c.bag, 0.12 * t - 0.5 * smoothstep(0.45, 0, t) - 0.3 * smoothstep(0, 1, co) - 0.55 * smoothstep(-0.02, -0.045, p.z) * smoothstep(-0.075, -0.05, p.y));
  on(made(CLOTH, roundBox([0, 0, 0], [W, H, D], bag, { sides: [12, 8, 4][level], rings: [5, 4, 3][level], p: level === 2 ? 40 : 3.6, q: level ? 8 : 3.8, shape: level ? null : (p) => { const k = smoothstep(0.35, -0.6, p.y / (H / 2)); p.x *= 0.96 + 0.1 * k; p.z *= 0.92 + 0.3 * k; } })));
  if (level === 2) return;
  const zf = -D / 2 - 0.021;
  if (level) {
    const flap = skin([[H / 2 + 0.004, 0.01], [H / 2 - 0.004, -D / 2 - 0.006], [-0.05, zf + 0.002]].map(([v, w], i) => [-1, -0.4, 0.4, 1].map((u) => vert([-u * W * 0.49, v + (i === 2 ? 0.02 * (Math.abs(u) > 0.9 ? 1 : 0) : 0), w], i === 2 ? c.trim : wash(c.bag, 0.4 - 0.3 * i)))), { closed: false });
    on(made(CLOTH, flap.faces[0].areaNormal(new Vector3()).y < 0 ? flap.flip(true) : flap));
  } else { // [height, depth, lift, kind]: 1 = the binding, 2 = its under side; the lower corners are round
    const r = 0.058, low = -0.06, half = W / 2 + 0.006, hem = 0.012;
    const rows = [[H / 2 - 0.016, 0.038, 0, 0], [H / 2 + 0.008, 0.02, 0, 0], [H / 2 + 0.012, -0.02, 0, 0], [H / 2 - 0.012, -D / 2 - 0.006, 0, 0], [0.03, zf + 0.004, 0, 0], [low + r, zf, 0, 0], [low + r * 0.45, zf, 0, 0], [low + hem + 0.002, zf, 0, 0], [low + hem, zf, 0.005, 1], [low + 0.003, zf, 0.004, 1], [low, zf, -0.007, 2]];
    const cols = [[-1, 0, -0.008, 2], [-1, 0.002, 0.003, 1], [-1, hem, 0.005, 1], [-1, hem + 0.002, 0, 0], [-0.42, 0, 0, 0], [0.42, 0, 0, 0], [1, -hem - 0.002, 0, 0], [1, -hem, 0.005, 1], [1, -0.002, 0.003, 1], [1, 0, -0.008, 2]];
    const flap = skin(rows.map(([v, w, l, k], i) => cols.map(([u, du, dl, q]) => {
      const drop = Math.max(0, low + r - v), wide = half - (drop > 0 ? r - Math.sqrt(Math.max(0, r * r - drop * drop)) : 0) - (i < 2 ? 0.006 : 0), X = u * wide + du, kind = Math.max(k, q), h = Math.min(l || 9, dl || 9), out = (h === 9 ? 0 : h) + 0.004 * (1 - (X / half) ** 2);
      const p = i < 3 ? [-X, v + out, w] : [-X, v, w - out]; // away from the bag: up on top, outwards in front
      return vert(p, kind ? wash(c.trim, kind === 2 ? -0.7 : 0.18) : wash(c.bag, 0.42 - 0.4 * (i / rows.length) - 0.18 * (X / half) ** 4));
    })), { closed: false }), q = new Vector3();
    on(made(CLOTH, flap.faces[Math.floor(flap.faces.length / 2)].areaNormal(q).z > 0 ? flap.flip(true) : flap));
  }
  // Sign: a round patch with the trigram of the mountain, one whole line over two broken ones.
  const my = 0.024, R = 0.038, on2 = (u, v, l) => [-u, my + v, zf - 0.002 - l];
  on(made(CLOTH, level ? patchOn(oval(R, R, 7), on2, 0.004, c.sign) : pad(on2, oval(R, R, 11), (k) => wash(c.sign, k ? (k === 1 ? 0.15 : -0.04) : -0.6), { h: 0.0075, bevel: 0.004 })));
  for (const [v, broken] of [[0.0165, false], [0, true], [-0.0165, true]]) for (const [u, w] of broken ? [[-0.0135, 0.0095], [0.0135, 0.0095]] : [[0, 0.023]])
    on(made(CLOTH, patchOn([[u - w, v - 0.0046], [u + w, v - 0.0046], [u + w, v + 0.0046], [u - w, v + 0.0046]], on2, level ? 0.0065 : 0.0092, c.trim)));
  // Three talismans under the flap: broad papers with a red seal and a line, each with its own curl.
  for (const [i, dx] of [-0.078, -0.004, 0.072].entries()) {
    const len = [0.14, 0.165, 0.145][i], tilt = [0.12, -0.02, -0.13][i], curl = [0.03, 0.016, 0.036][i], top = -0.03, out = [0, 0.1, -1];
    const pts = Array.from({ length: level ? 3 : 4 }, (_, k, n = level ? 2 : 3) => { const t = k / n; return [-(dx + tilt * t * len), top - t * len, -D / 2 - 0.008 - (i === 1 ? 0.004 : 0) - 0.01 * t - curl * t ** 3]; });
    swing(made('plain', strand(pts, 0.0275, 0.002, out, (t) => wash(c.paper, 0.3 * t - 0.55 * (1 - t) ** 3), { sides: 4, caps: [false, true] })), top - 0.02, len);
    const ink = (q, w, l) => swing(made(CLOTH, strip(q.map(([px, py, pz]) => [px, py, pz - l]), w, out, '#cf3a28')), top - 0.02, len);
    ink(pts, 0.005, 0.004);
    if (!level) ink([0.42, 0.72].map((f) => pts[1].map((v, k) => lerp(v, pts[2][k], f * 1.6 - 0.4))), 0.0165, 0.006); // the seal
  }
  // The red radio at the end towards the back.
  on(made('paint', roundBox([-0.152, 0.006, 0.0], [0.056, 0.112, 0.078], ({ t }) => wash(c.radio, 0.35 * t - 0.2), { sides: 8, rings: 4, p: 5, q: 6 })));
  if (level) { on(made('leather', patchOn(slip(0.036, 0.05, 6, 4), (u, v, l) => [u, -0.05 + v, zf - 0.004 - l], 0.002, c.leather))); return; }
  on(made('plaster', pad((u, v, l) => [-0.152 + u, -0.012 + v, -0.039 - l], oval(0.021, 0.021, 8), (k) => wash('#f3e4c4', k ? 0 : -0.7), { h: 0.005, bevel: 0.004 })));
  on(made('brass', patchOn(slip(0.032, 0.013, 6, 4), (u, v, l) => [-0.152 + u, 0.035 + v, -0.0395 - l], 0.001, c.brass)));
  on(made('wood', strand([[-0.171, 0.058, 0.014], [-0.171, 0.077, 0.014], [-0.133, 0.077, 0.014], [-0.133, 0.058, 0.014]], 0.0052, 0.0052, [0, 0, 1], '#8a5a34', { sides: 4, caps: [false, false] }))); // its handle
  // Leather tab with a stud, a ring for the strap, the bell and its tassel on the other side.
  on(made('leather', pad((u, v, l) => [u, -0.052 + v, zf - 0.002 - l], slip(0.042, 0.056, 8, 3.4), (k) => wash(c.leather, k ? 0.15 : -0.6), { h: 0.0105, bevel: 0.006 })));
  on(made('brass', ball([0, -0.06, zf - 0.013], [0.011, 0.011, 0.006], c.brass, { sides: 6, rings: 2 })));
  const hangAt = [W / 2 + 0.014, H / 2 - 0.046, -0.03], cord = '#c8452f';
  swing(bell(c.brass, 1.25).translate(...hangAt), 0.1, 0.3);
  swing(made(CLOTH, strand([[hangAt[0], hangAt[1] - 0.05, hangAt[2]], [hangAt[0] + 0.002, hangAt[1] - 0.064, hangAt[2]], [hangAt[0] + 0.003, hangAt[1] - 0.115, hangAt[2] - 0.002]], (t) => 0.004 + 0.0085 * smoothstep(0, 0.5, t), (t) => 0.004 + 0.0075 * smoothstep(0, 0.5, t), [1, 0, 0], (t) => wash(cord, 0.3 * t - 0.2), { sides: 5 })), 0.1, 0.3);
};

/** A flat piece with the outline [[u, v], ...] at a height over the surface at(u, v, lift), facing -z. */
function patchOn(outline, at, lift, color) {
  const m = new PolyMesh(), f = m.addFace(outline.map(([u, v]) => vert(at(u, v, lift), color)));
  if (f.areaNormal(new Vector3()).z > 0) f.v.reverse();
  return m;
}

// ---------------------------------------------------------------- in the left hand

/** Puts a mesh modelled around the origin (grip in the middle, y up when the forearm points forward) into the curled left hand; r = radius of its grip. */
const held = ({ m, B }, mesh, r = 0.022) => B(mesh.rotateX(Math.PI / 2).translate(m.hand.x - 0.016 - r, m.wristY - 0.064, m.hand.z + 0.004), 'elbowL'); // up in the hand = the thumb, +z

export const thermos = (color, lid = '#d9d5cc') => (ctx) => {
  if (ctx.level === 2) return;
  const add = (what, rows, paint) => held(ctx, made(what, tube(rows.map(([y, r]) => [0, y, 0, r, r]), paint, { sides: ctx.level ? 7 : 11 })), 0.036);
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
  hung(ctx, made(PLAIT, tube(st.map(([r, y]) => [0, y, 0, r, r * 1.3]), ({ i, k }) => wash(color, level ? 0 : (i + (k >> 1)) % 2 ? 0.3 : -0.5), { sides: s, caps: [true, false], shape: level ? null : (p, f) => { const w = 0.0042 * ((f.i + (f.k >> 1)) % 2 ? 1 : -0.6); p.x += f.s * w; p.z += f.c * w; } })));
  hung(ctx, made(PLAIT, tube((level ? [[0.097, -0.108], [0.1, -0.095], [0.084, -0.1]] : [[0.096, -0.11], [0.106, -0.1], [0.098, -0.088], [0.086, -0.095]]).map(([r, y]) => [0, y, 0, r, r * 1.29]), ({ k, i }) => wash(color, (level ? 0.1 : k % 2 ? 0.35 : -0.15) - (i === 3 ? 0.6 : 0)), { sides: s, caps: [false, false] })));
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
  held(ctx, made(PLAIT, leaf), 0.012);
  if (!l) held(ctx, made(CLOTH, hoop(c, 0.107, 0.0055, wash(rim, 0.1), { u: [0, 0, 1.045], v: [0, 0.965, 0], n: 20, sides: 5 })), 0.012);
};
/** A hand mill of stone with a wooden peg. */
export const millstone = () => (ctx) => {
  if (ctx.level === 2) return;
  const l = ctx.level, add = (rows, c) => held(ctx, made('stone', tube(rows.map(([r, y]) => [0, y, 0.01, r, r]), ({ t }) => wash(c, 0.4 * t - 0.25), { sides: l ? 8 : 12 })), 0.03);
  add(l ? [[0.084, 0.02], [0.084, 0.05]] : [[0.074, 0.017], [0.086, 0.024], [0.085, 0.047], [0.074, 0.053]], '#9a968e');
  add(l ? [[0.062, 0.05], [0.06, 0.09]] : [[0.06, 0.05], [0.0645, 0.06], [0.0635, 0.082], [0.052, 0.091]], '#b7b2a6');
  if (!l) { held(ctx, made('wood', strand([[0.046, 0.08, 0.01], [0.048, 0.118, 0.01], [0.049, 0.126, 0.01]], (t) => (t > 0.4 ? 0.0105 : 0.0075), (t) => (t > 0.4 ? 0.0105 : 0.0075), [1, 0, 0], '#8a5a34', { sides: 7 })), 0.03); }
};
