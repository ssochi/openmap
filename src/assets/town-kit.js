// Construction kit of the modern mountain town (town-house.js, town-hall.js, town-street.js): the village kit plus flat
// walls with openings, windows, tiled bands, corrugated and grey tiled roofs, railings, pots and washing.
//
// A wall is a frame `at(u, v, o)`: u metres to the right of its middle seen from outside, v up, o outwards.
// Extra fields of the asset definitions that src/game/town/ reads:
//   signs(p)  -> [{ id, at: [x, y, z], ry, w, h, glow, bend }]   painted panels of the sign layer, in the model's frame
//   steam(p)  -> [{ at: [x, y, z], height, width, strength }]    small plumes of steam
//   anchors(p).glow -> [[x, y, z, radius, strength]]             lamps: halos, and pools of light on the roads
import { TAU, lerp, rng as makeRng } from '../modeler/math.js';
import { defineAsset } from './registry.js';
import { CLAY, CLOTH, GLASS, Kit, LEAF, col, mix, mul } from './village-kit.js';

export const PAINT = { color: '#ffffff', detail: 'none', softness: 0.09 };
export const METAL = { color: '#ffffff', detail: 'none', softness: 0.09 };
export const GLOW = { color: '#ffffff', detail: 'none', emissive: '#ffffff' }; // small signal lamps, always lit

export const STEEL = '#dce3e4', RUBBER = '#33353a', CONCRETE = '#d9d2c4', SLATE = ['#66757c', '#8c9b9f'], LEAVES = ['#5c9a45', '#7fb450', '#4b8748'];
export const PANE = ['#4f8399', '#a9d4dc']; // window glass by day, bottom to top

/** Registers an asset from build(kit, params, rng): one builder for all detail levels. */
export function define(name, { build, ...def }) {
  const make = (p, rng, level) => { const k = new Kit(rng, level); build(k, p, rng); return k.done(); };
  defineAsset(name, {
    settle: true, ...def,
    lod: { levels: [1, 2].map((level) => (_, p, __, ctx) => make(p, makeRng(`${name}:${ctx.seed}`), level)) },
    build: (p, rng) => make(p, rng, 0),
  });
}

/** The four outer walls of a w x d box. */
export function walls(w, d) {
  const x = w / 2, z = d / 2;
  return {
    front: Object.assign((u, v, o = 0) => [u, v, z + o], { half: x }),
    back: Object.assign((u, v, o = 0) => [-u, v, -z - o], { half: x }),
    right: Object.assign((u, v, o = 0) => [x + o, v, -u], { half: z }),
    left: Object.assign((u, v, o = 0) => [-x - o, v, u], { half: z }),
  };
}

/** Upright rectangle in a wall, lo / hi: colours at its foot and top. */
export const rect = (k, desc, at, u0, u1, v0, v1, o, lo, hi = lo) => { const a = col(lo), b = col(hi); return k.face(desc, [at(u0, v0, o), at(u1, v0, o), at(u1, v1, o), at(u0, v1, o)], [a, a, b, b]); };

/** Box standing on a wall from o0 to o1. faces: f front, u up, d down, l left, r right. */
export function panel(k, desc, at, u0, u1, v0, v1, o0, o1, color, faces = 'fudlr') {
  const c = col(color), hi = mul(c, 1.03), lo = mul(c, 0.95);
  for (const f of faces) {
    if (f === 'f') rect(k, desc, at, u0, u1, v0, v1, o1, lo, hi);
    else if (f === 'u') k.face(desc, [at(u0, v1, o1), at(u1, v1, o1), at(u1, v1, o0), at(u0, v1, o0)], mul(c, 1.06));
    else if (f === 'd') k.face(desc, [at(u0, v0, o0), at(u1, v0, o0), at(u1, v0, o1), at(u0, v0, o1)], mul(c, 0.66));
    else if (f === 'l') k.face(desc, [at(u0, v0, o0), at(u0, v0, o1), at(u0, v1, o1), at(u0, v1, o0)], [mul(lo, 0.9), mul(lo, 0.9), mul(hi, 0.9), mul(hi, 0.9)]);
    else k.face(desc, [at(u1, v0, o1), at(u1, v0, o0), at(u1, v1, o0), at(u1, v1, o1)], [mul(lo, 0.9), mul(lo, 0.9), mul(hi, 0.9), mul(hi, 0.9)]);
  }
}

/** Field of glazed tiles: every tile has its own tone, here and there one of another colour. One quad from level 1 on. */
export function tiles(k, at, u0, u1, v0, v1, o, color, { size = [0.42, 0.3], vary = 0.09, second = null, share = 0.5 } = {}) {
  const { rng } = k;
  if (k.level) { rect(k, PAINT, at, u0, u1, v0, v1, o, mul(second ? mix(color, second, share) : color, 0.97), second ? mix(color, second, share) : color); return; }
  const nu = Math.max(1, Math.round((u1 - u0) / size[0])), nv = Math.max(1, Math.round((v1 - v0) / size[1]));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const alt = second && (share === 0.5 ? (i + j) % 2 : rng() < share);
    rect(k, METAL, at, lerp(u0, u1, i / nu), lerp(u0, u1, (i + 1) / nu), lerp(v0, v1, j / nv), lerp(v0, v1, (j + 1) / nv), o, mul(alt ? second : color, 1 + rng.range(-vary, vary)));
  }
}

/**
 * Window in a light metal frame: glass (lit at night) with curtains and a glint, sill, optional hood and flower box.
 * cross: glazing bars [upright, level]; door: reaches the floor (no sill).
 */
export function window_(k, at, u, v, w, h, { frame = STEEL, sill = '#fbf6ea', hood = null, flowers = false, curtain = '#f6ead2', bars = [1, 1], door = false, glass = PANE, o = 0 } = {}) {
  const { rng } = k, L = k.level, x0 = u - w / 2, x1 = u + w / 2, y0 = v - h / 2, y1 = v + h / 2, f = 0.075, P = (a, b, c) => at(a, b, c + o);
  const lo = mul(glass[0], rng.range(0.9, 1.08)), hi = mul(glass[1], rng.range(0.94, 1.05));
  if (L) rect(k, METAL, P, x0 - f, x1 + f, y0 - f, y1 + f, 0.02, mul(frame, 0.97));
  rect(k, GLASS, P, x0, x1, y0, y1, 0.035, lo, hi);
  if (L) { if (L < 2 && flowers) panel(k, LEAF, P, x0, x1, y0 - 0.12, y0 + 0.16, 0.02, 0.3, LEAVES[1], 'fulr'); return; }
  if (curtain) {
    const c = mul(curtain, rng.range(0.92, 1.04)), n = rng.range(0.12, 0.3) * w, m = rng.range(0.1, 0.24) * w, d = mul(c, 0.82);
    k.face(GLASS, [P(x0, y0, 0.04), P(x0 + n * 0.55, y0, 0.04), P(x0 + n, y1, 0.04), P(x0, y1, 0.04)], [d, d, c, c]);
    k.face(GLASS, [P(x1 - m * 0.55, y0, 0.04), P(x1, y0, 0.04), P(x1, y1, 0.04), P(x1 - m, y1, 0.04)], [d, d, c, c]);
  }
  const g = mix(hi, '#ffffff', 0.55), q = x0 + w * 0.42; // the glint
  k.face(GLASS, [P(q, y0 + h * 0.1, 0.045), P(q + w * 0.1, y0 + h * 0.1, 0.045), P(q + w * 0.3, y1 - h * 0.08, 0.045), P(q + w * 0.2, y1 - h * 0.08, 0.045)], [mix(lo, g, 0.4), mix(lo, g, 0.4), g, g]);
  const c = mul(frame, rng.range(0.95, 1.04));
  panel(k, METAL, P, x0 - f, x1 + f, y1, y1 + f, 0, 0.08, c, 'fud'); panel(k, METAL, P, x0 - f, x1 + f, y0 - f, y0, 0, 0.08, c, 'fu');
  panel(k, METAL, P, x0 - f, x0, y0, y1, 0, 0.08, c, 'flr'); panel(k, METAL, P, x1, x1 + f, y0, y1, 0, 0.08, c, 'flr');
  for (let i = 1; i <= bars[0]; i++) { const x = lerp(x0, x1, i / (bars[0] + 1)); rect(k, METAL, P, x - 0.028, x + 0.028, y0, y1, 0.065, c); }
  if (bars[1]) { const y = lerp(y0, y1, door ? 0.8 : 0.7); rect(k, METAL, P, x0, x1, y - 0.025, y + 0.025, 0.064, c); }
  if (!door && sill) panel(k, PAINT, P, x0 - 0.16, x1 + 0.16, y0 - f - 0.1, y0 - f, 0, 0.2, sill);
  if (hood) panel(k, PAINT, P, x0 - 0.2, x1 + 0.2, y1 + 0.16, y1 + 0.25, 0, 0.45, hood);
  if (flowers) flowerBox(k, P, x0, x1, y0 - f, 0.32);
}

/** Box of flowers in front of a wall. */
export function flowerBox(k, at, u0, u1, v, out, colors = ['#e8604f', '#f4b63f', '#f6efe0', '#e57f9b']) {
  const { rng } = k, n = Math.max(3, Math.round((u1 - u0) / 0.42));
  panel(k, PAINT, at, u0, u1, v - 0.02, v + 0.18, 0.06, out, '#c9704a');
  for (let i = 0; i < n; i++) {
    const c = at(lerp(u0, u1, (i + 0.5) / n), v + 0.14, out * 0.55);
    k.cobble(LEAF, c, [0.46, rng.range(0.24, 0.34), 0.32], rng.pick(LEAVES), { sides: 5, simple: true });
    k.cobble(LEAF, [c[0], c[1] + 0.18, c[2]], [0.2, 0.14, 0.2], rng.pick(colors), { sides: 4, simple: true });
  }
}

/** Railing between two points of a wall frame: bars, a rail on top and one near the foot. dir: 'u' along the wall, 'o' away from it. */
export function railing(k, a, b, h, { color = STEEL, step = 0.3, thick = 0.045, fill = null } = {}) {
  const L = k.level, len = Math.hypot(b[0] - a[0], b[2] - a[2]), up = (p, y) => [p[0], p[1] + y, p[2]], c = [mul(color, 0.92), mul(color, 1.04)];
  if (L) { // a light band stands for the bars
    const g = mul(fill ?? color, 0.86);
    for (const s of [1, 0]) { const q = [up(a, 0.06), up(b, 0.06), up(b, h), up(a, h)]; k.face(METAL, s ? q : q.reverse(), g); }
    return;
  }
  k.beam(METAL, up(a, h), up(b, h), thick * 1.7, thick * 1.5, { colors: c, end: null, vary: 0.03 });
  k.beam(METAL, up(a, 0.12), up(b, 0.12), thick, thick, { colors: c, end: null, vary: 0.03 });
  const n = Math.max(1, Math.round(len / step)), w = [((b[0] - a[0]) / len) * thick * 0.45, ((b[2] - a[2]) / len) * thick * 0.45];
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = [lerp(a[0], b[0], t), a[1], lerp(a[2], b[2], t)];
    if (i % n === 0) { k.beam(METAL, up(p, 0), up(p, h), thick * 1.3, thick * 1.3, { colors: c, end: null, vary: 0.03 }); continue; }
    const q = [-1, 1].map((d) => [p[0] + d * w[0], p[1], p[2] + d * w[1]]), f = [up(q[0], 0.1), up(q[1], 0.1), up(q[1], h), up(q[0], h)]; // flat bars, seen from both sides
    k.face(METAL, f, c[1]); k.face(METAL, f.map((v) => [v[0], v[1], v[2]]).reverse(), c[0]);
  }
}

/** Garments and sheets on a line from a to b (points), pegged at the top, moving in the wind. */
export function washing(k, a, b, { n = 4, drop = 0.8, colors = ['#f7f2e4', '#7fb6cf', '#f0c659', '#e98a74', '#a9cf9b', '#c9a2cf'], rope = true } = {}) {
  const { rng } = k, L = k.level, at = (t, y) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - 0.12 * 4 * t * (1 - t) - y, lerp(a[2], b[2], t)];
  if (rope && !L) k.rod(METAL, [a, at(0.5, 0), b], 0.012, 0.012, { sides: 3, colors: ['#d8d2c2', '#efe9da'], caps: [false, false] });
  let t = 0.06;
  const w = 0.88 / n, start = rng.int(0, 5);
  for (let i = 0; i < n; i++, t += w) {
    const c = col(colors[(start + i) % colors.length]), h = drop * rng.range(0.7, 1.1), t1 = t + w * rng.range(0.72, 0.9);
    if (L > 1 && i % 2) continue;
    k.sheet(CLOTH, 1, k.pick(2, 1), (u, v) => ({ p: at(lerp(t, t1, u), 0.02 + v * h), c: mul(c, 1.04 - v * 0.12), w: 0.14 * v }), { flip: true });
    if (!L && i % 2) for (const s of [0, 1]) { // sleeves
      const e = s ? t1 : t, o = (s ? 1 : -1) * w * 0.22;
      k.face(CLOTH, [at(e, 0.03), at(e + o, 0.24), at(e + o * 0.7, 0.4), at(e, 0.3)], mul(c, 0.94), [0, 0.05, 0.08, 0.02]);
    }
  }
}

/** Plant in a pot or a white foam box: kind 'pot' | 'box' | 'tree'. */
export function potted(k, p, kind = 'pot', s = 1) {
  const { rng } = k, L = k.level;
  k.at(p, { ry: rng.range(-0.3, 0.3), s }, () => {
    if (kind === 'box') { // spring onions in a foam box
      k.box(PAINT, [0, 0.14, 0], [0.62, 0.28, 0.36], '#fbf8ee', { faces: 'xXYzZ' });
      const n = k.pick(9, 0);
      if (L) k.box(LEAF, [0, 0.38, 0], [0.5, 0.22, 0.24], LEAVES[0], { faces: 'xXYzZ' });
      for (let i = 0; i < n; i++) {
        const x = lerp(-0.25, 0.25, i / (n - 1)), z = rng.range(-0.1, 0.1), a = rng.range(-0.1, 0.1), h = rng.range(0.28, 0.46);
        k.face(LEAF, [[x - 0.035, 0.26, z], [x + 0.035, 0.26, z], [x + a, 0.28 + h, z + rng.range(-0.08, 0.08)]], [mul('#d9e8c0', 1), mul('#d9e8c0', 1), mul('#4f9a43', rng.range(0.9, 1.15))], [0, 0, 0.12]);
      }
      return;
    }
    const pot = rng.pick(['#c9704a', '#3f7f8c', '#e6e0d0', '#b8573f']);
    k.turn(CLAY, [[0.15, 0], [0.21, 0.3], [0.235, 0.3], [0.235, 0.35]], k.pick(7, 5, 4), pot);
    if (kind === 'tree') {
      if (!L) k.rod(PAINT, [[0, 0.3, 0], [0.03, 0.8, 0]], 0.03, 0.025, { sides: 4, colors: ['#6d5540', '#8d6f52'], caps: [false, false] });
      for (let i = 0; i < k.pick(3, 1); i++) k.cobble(LEAF, [rng.range(-0.12, 0.12), 0.62 + i * 0.22, rng.range(-0.12, 0.12)], [0.62 - i * 0.12, 0.42, 0.6 - i * 0.12], LEAVES[i % 3], { sides: 6 });
      return;
    }
    for (let i = 0; i < k.pick(3, 1); i++) k.cobble(LEAF, [rng.range(-0.08, 0.08), 0.28 + i * 0.13, rng.range(-0.08, 0.08)], [0.44 - i * 0.08, 0.3, 0.44 - i * 0.08], LEAVES[(i + 1) % 3], { sides: 5, simple: true });
    if (!L && rng() < 0.6) for (let i = 0; i < 3; i++) k.cobble(LEAF, [rng.range(-0.16, 0.16), 0.48 + rng.range(0, 0.14), rng.range(-0.16, 0.16)], [0.13, 0.11, 0.13], rng.pick(['#e8604f', '#f4b63f', '#f3b6c6']), { sides: 4, simple: true });
  });
}

/** Sloping roof of ribbed steel between four corners (outer edge first): a0 -> a1 low edge, b0 -> b1 high edge. */
export function ribbed(k, desc, a0, a1, b0, b1, color, { step = 0.4, rib = 0.05, under = true, second = null } = {}) {
  const L = k.level, len = Math.hypot(a1[0] - a0[0], a1[2] - a0[2]), n = Math.max(1, L ? k.pick(1, second ? 4 : 1, 1) : Math.round(len / step));
  const P = (s, t, y = 0) => { const lo = [0, 1, 2].map((i) => lerp(a0[i], a1[i], s)), hi = [0, 1, 2].map((i) => lerp(b0[i], b1[i], s)); return [lerp(lo[0], hi[0], t), lerp(lo[1], hi[1], t) + y, lerp(lo[2], hi[2], t)]; };
  for (let i = 0; i < n; i++) {
    const s0 = i / n, s1 = (i + 1) / n, c = mul(second && i % 2 ? second : color, 1 + (L ? 0 : k.rng.range(-0.03, 0.03)));
    k.face(desc, [P(s0, 0), P(s1, 0), P(s1, 1), P(s0, 1)], [mul(c, 1.04), mul(c, 1.04), mul(c, 0.96), mul(c, 0.96)]);
    if (!L && rib) {
      const m = (s0 + s1) / 2, e = 0.12 * (s1 - s0), hi = mul(c, 1.1), lo = mul(c, 0.86);
      k.face(desc, [P(m - e, 0, 0.004), P(m, 0, rib), P(m, 1, rib), P(m - e, 1, 0.004)], hi);
      k.face(desc, [P(m, 0, rib), P(m + e, 0, 0.004), P(m + e, 1, 0.004), P(m, 1, rib)], lo);
    }
  }
  if (under && L < 2) k.face(desc, [P(0, 1, -0.03), P(1, 1, -0.03), P(1, 0, -0.03), P(0, 0, -0.03)], mul(color, 0.6));
}

/**
 * Roof of grey tiles over a box: ridge along X at height `ridge`, eaves at `eave`, half length hx, half depth hz.
 * The slope hangs a little and lifts at the corners; round tiles run down it and end in small discs.
 */
export function tiledRoof(k, { hx, hz, eave, ridge, colors = SLATE, lift = 0.28, step = 0.46, ends = true, x = 0, z = 0 }) {
  const { rng } = k, L = k.level, sag = 0.16;
  const P = (u, s, side, up = 0) => { // u -1..1 along, s 0 ridge .. 1 eave
    const e = Math.abs(u) ** 3, y = lerp(ridge, eave, s) - sag * 4 * s * (1 - s) * 0.5 + lift * e * s * s + 0.12 * Math.abs(u) ** 4 * (1 - s);
    return [x + u * (hx + 0.06 * s), y + up, z + side * s * hz];
  };
  const nu = k.pick(8, 4, 2), nv = k.pick(5, 2, 1), dark = col(colors[0]), pale = col(colors[1]), under = mul('#8d6a4c', 0.62);
  for (const side of [1, -1]) {
    const flip = (f) => (side > 0 ? f : f.reverse());
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const u0 = (i / nu) * 2 - 1, u1 = ((i + 1) / nu) * 2 - 1, s0 = j / nv, s1 = (j + 1) / nv, c = mix(dark, pale, (L ? 0.5 : 0.22) + rng.range(0, 0.16)), d = mul(c, 0.86);
      const q = [P(u0, s1, side), P(u1, s1, side), P(u1, s0, side), P(u0, s0, side)];
      k.face(CLAY, flip(q), side > 0 ? [mul(c, 1.08), mul(c, 1.08), d, d] : [d, d, mul(c, 1.08), mul(c, 1.08)]);
    }
    if (L < 2) for (let i = 0; i < nu; i++) { // soffit and front edge
      const u0 = (i / nu) * 2 - 1, u1 = ((i + 1) / nu) * 2 - 1;
      k.face(CLAY, flip([P(u0, 1, side, -0.13), P(u1, 1, side, -0.13), P(u1, 1, side), P(u0, 1, side)]), mul(dark, 0.72));
      for (const [s0, s1] of L ? [[0, 1]] : [[0, 0.5], [0.5, 1]]) k.face(CLAY, flip([P(u0, s0, side, -0.15), P(u1, s0, side, -0.15), P(u1, s1, side, -0.14), P(u0, s1, side, -0.14)]), under);
    }
    // Verge boards at both ends.
    if (L < 2) for (const u of [-1, 1]) for (let j = 0; j < nv; j++) { const s0 = j / nv, s1 = (j + 1) / nv, f = [P(u, s1, side, -0.2), P(u, s0, side, -0.2), P(u, s0, side, 0.03), P(u, s1, side, 0.03)]; k.face(CLAY, u * side > 0 ? f : f.reverse(), mul('#8d6a4c', 0.95)); }
    const n = Math.round((2 * hx) / (step * k.pick(1, 2.2, 1e9)));
    for (let i = 0; i <= n && L < 2; i++) {
      const u = lerp(-0.985, 0.985, i / n), r = 0.075 / hx * (L ? 1.8 : 1), h = 0.085, c = mix(dark, pale, 0.55 + rng.range(-0.18, 0.25)), m = k.pick(2, 1);
      for (let j = 0; j < m; j++) {
        const s0 = lerp(0.03, 1.01, j / m), s1 = lerp(0.03, 1.01, (j + 1) / m), t = mul(c, j ? 1.06 : 0.97);
        k.face(CLAY, flip([P(u - r, s1, side, 0.005), P(u, s1, side, h), P(u, s0, side, h), P(u - r, s0, side, 0.005)]), mul(t, 1.08));
        k.face(CLAY, flip([P(u, s1, side, h), P(u + r, s1, side, 0.005), P(u + r, s0, side, 0.005), P(u, s0, side, h)]), mul(t, 0.9));
      }
      if (!L) { const e = P(u, 1.012, side, 0), q = 0.095; k.face(CLAY, flip([[e[0] - q, e[1] + 0.02, e[2]], [e[0], e[1] - 0.09, e[2]], [e[0] + q, e[1] + 0.02, e[2]], [e[0], e[1] + 0.12, e[2]]]), mul(pale, 1.12)); }
    }
  }
  // Ridge: a low wall of tiles, its ends curling up.
  const N = k.pick(8, 4, 1), top = (u) => P(u, 0, 1)[1] + 0.02;
  for (let i = 0; i < N; i++) {
    const u0 = (i / N) * 2.04 - 1.02, u1 = ((i + 1) / N) * 2.04 - 1.02, a = [x + u0 * hx, top(u0) + 0.1, z], b = [x + u1 * hx, top(u1) + 0.1, z];
    k.beam(CLAY, a, b, 0.26, 0.28, { colors: [mul(dark, 0.9), mul(dark, 1.05)], end: null, vary: 0.04 });
    if (!L) k.beam(CLAY, [a[0], a[1] + 0.17, a[2]], [b[0], b[1] + 0.17, b[2]], 0.34, 0.07, { colors: [pale, mul(pale, 1.1)], end: null, vary: 0.04 });
  }
  if (ends && L < 2) for (const s of [-1, 1]) {
    const e = [x + s * hx * 1.0, top(1) + 0.2, z];
    k.beam(CLAY, [e[0] - s * 0.2, e[1], e[2]], [e[0] + s * 0.32, e[1] + 0.34, e[2]], 0.22, 0.26, { colors: [mul(dark, 0.85), dark], taper: 0.45, end: dark });
  }
  return P;
}

/** Red paper lantern hanging from p. */
export function lantern(k, p, r = 0.26, color = '#e2452f') {
  k.at(p, {}, () => {
    k.turn({ ...GLASS }, [[r * 0.45, -r * 1.75], [r * 0.95, -r * 1.35], [r, -r * 0.9], [r * 0.45, -r * 0.3]], k.pick(8, 6, 4), (i, j) => mul(color, j % 2 ? 1 : 1.18));
    if (k.level) return;
    k.turn(PAINT, [[r * 0.5, -r * 0.34], [r * 0.5, -r * 0.18]], 6, '#f2c14e');
    k.turn(PAINT, [[r * 0.48, -r * 1.86], [r * 0.48, -r * 1.7]], 6, '#f2c14e');
    k.rod(PAINT, [[0, -r * 0.2, 0], [0, 0, 0]], 0.012, 0.012, { sides: 3, colors: ['#5a4938', '#5a4938'], caps: [false, false] });
    k.face(CLOTH, [[-0.05, -r * 2.5, 0], [0.05, -r * 2.5, 0], [0.025, -r * 1.85, 0], [-0.025, -r * 1.85, 0]], mul('#f2b63f', 1), [0.1, 0.1, 0, 0]);
  });
}

/** Lying cylinder from a to b with closed ends. */
export function drum(k, desc, a, b, r, color, sides = 10) {
  k.rod(desc, [a, b], r, r, { sides, colors: [mul(color, 0.8), mul(color, 1.12)], end: mul(color, 0.92) });
}

export { CLAY, CLOTH, GLASS, Kit, LEAF, STONE, WOOD, col, mix, mul } from './village-kit.js';
export { TAU, clamp, lerp } from '../modeler/math.js';
export const ring = (n, fn) => Array.from({ length: n }, (_, i) => fn((i / n) * TAU, i));
