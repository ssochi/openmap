// Bigger pieces of the town, made with town-kit.js: windows, grey tiled and ribbed steel roofs, awnings, railings, washing,
// lanterns, plants, vines, pipes. Each takes the detail level from the kit: near = round and layered, middle = the same
// outline and mean colour in a few faces, far = hardly anything.
import { Vector3 } from 'three';
import {
  BUSH, CLAY, CLOTH, GLASS, GLAZE, LEAF, LEAVES, METAL, PAINT, PANE, SLATE, STEEL, TAU, WALL, WOOD,
  clamp, col, frame, lerp, mix, mul, panel, rect, smoothstep,
} from './town-kit.js';

/** Stretched canvas: closed, does not blow about. */
export const CANVAS = { color: '#ffffff', detail: 'none', softness: 0.14, surface: 'velvet' };

const V3 = (p) => (p.isVector3 ? p.clone() : new Vector3(p[0], p[1], p[2]));

// ------------------------------------------------------------------ windows

/** Pane of glass: the sky lies on it, deeper towards the foot, and two soft gleams slant across it. */
export function pane(k, at, x0, x1, y0, y1, o, [low, high], { tilt = 0.3 } = {}) {
  const lo = mul(low, 0.96), hi = mul(high, 1), w = x1 - x0, h = y1 - y0, m = mix(lo, hi, 0.62), y = y0 + h * 0.5;
  k.face(GLASS, [at(x0, y0, o), at(x1, y0, o), at(x1, y, o), at(x0, y, o)], [lo, lo, m, m]);
  k.face(GLASS, [at(x0, y, o), at(x1, y, o), at(x1, y1, o), at(x0, y1, o)], [m, m, hi, hi]);
  if (k.level) return;
  const lean = Math.min(w * tilt, h * 0.34);
  for (const [a, b] of [[0.42, 0.62], [0.68, 0.74]]) { // brightest at the top, gone at the foot
    const p = x0 + (w - lean) * a, q = x0 + (w - lean) * b, y2 = y0 + h * 0.12, c = mix(lo, hi, 0.16), g = mix(hi, '#ffffff', 0.5);
    k.face(GLASS, [at(p, y2, o + 0.003), at(q, y2, o + 0.003), at(q + lean, y1, o + 0.003), at(p + lean, y1, o + 0.003)], [c, c, g, g]);
  }
}

/**
 * Window in a moulded frame: glass with the sky on it (lit at night), pleated curtains or a shelf behind it, a
 * sill with a drip edge, optional hood and flower box. bars: glazing bars [upright, level]; door: reaches the floor (no
 * sill); inside: 'curtain' | 'shelf' | 'cat' | ''.
 */
export function window_(k, at, u, v, w, h, { frame: tone = STEEL, sill = '#fbf6ea', hood = null, flowers = false, curtain = '#f6ead2', inside = curtain ? 'curtain' : 'shelf', bars = [1, 1], door = false, glass = PANE, o = 0 } = {}) {
  const { rng } = k, L = k.level, x0 = u - w / 2, x1 = u + w / 2, y0 = v - h / 2, y1 = v + h / 2, f = 0.09, P = (a, b, c) => at(a, b, c + o);
  const lo = mul(glass[0], rng.range(0.92, 1.05)), hi = mul(glass[1], rng.range(0.96, 1.04));
  if (L) {
    rect(k, PAINT, P, x0 - f, x1 + f, y0 - f, y1 + f, 0.02, mul(tone, 0.95));
    rect(k, GLASS, P, x0, x1, y0, y1, 0.035, mix(lo, curtain ?? lo, 0.12), mix(hi, curtain ?? hi, 0.18));
    if (L > 1) return;
    if (!door && sill) rect(k, PAINT, P, x0 - 0.16, x1 + 0.16, y0 - f - 0.1, y0 - f, 0.09, sill);
    if (flowers) panel(k, BUSH, P, x0, x1, y0 - 0.12, y0 + 0.2, 0.04, 0.32, mix(LEAVES[0], '#3f7a3c', 0.2), 'fulr');
    return;
  }
  const g = 0.012;
  pane(k, P, x0, x1, y0, y1, g, [lo, hi]);
  if (inside === 'curtain' && curtain) for (const s of [-1, 1]) { // tied back at a third of the height
    const e = s < 0 ? x0 : x1, wide = rng.range(0.24, 0.32) * w, c = mix(curtain, hi, 0.22);
    k.sheet(PAINT, 4, 2, (a, b) => { const t = 1 - b, q = wide * [1, 0.48, 0.62][Math.round(b * 2)]; return { p: P(e - s * a * q, y0 + t * h, g + 0.008), c: mul(c, (Math.round(a * 4) % 2 ? 0.8 : 1.04) * lerp(0.8, 1.02, t)) }; }, { flip: s < 0 });
  } else if (inside === 'shelf') {
    const y = y0 + h * 0.34; rect(k, PAINT, P, x0, x1, y - 0.035, y, g + 0.008, '#b98f62');
    for (let i = 0, x = x0 + 0.16; i < 4 && x < x1 - 0.16; i++) { // jars, a plant
      const b = rng.range(0.07, 0.1), t = rng.range(0.16, 0.26), c = mix(rng.pick(['#d98a5c', '#e9d9b0', '#6f9a86', '#c9705c', '#7f9fb0']), hi, 0.2), q = (a, e) => P(x + a * b, y + e * t, g + 0.009);
      k.face(PAINT, [q(-0.7, 0), q(0.7, 0), q(1, 0.35), q(0.9, 0.62), q(0.45, 0.8), q(0.5, 1), q(-0.5, 1), q(-0.45, 0.8), q(-0.9, 0.62), q(-1, 0.35)], c);
      if (i === 1) for (const a of [-0.9, -0.3, 0.35, 0.9]) k.face(PAINT, [q(0, 0.95), q(a * 1.2 + 0.25, 1.5), q(a * 1.9, 1.9 - Math.abs(a) * 0.35), q(a * 1.2 - 0.25, 1.6)], mix('#6fae57', hi, 0.15));
      x += rng.range(0.24, 0.36);
    }
  } else if (inside === 'cat') {
    const x = u + w * 0.22, c = col('#3b332f'), q = (a, b) => P(x + a * 0.3, y0 + b * 0.42, g + 0.01);
    k.face(PAINT, [q(-0.5, 0), q(0.5, 0), q(0.44, 0.45), q(0.2, 0.68), q(-0.2, 0.68), q(-0.44, 0.45)], c);
    k.face(PAINT, [q(-0.34, 0.66), q(0.34, 0.66), q(0.4, 0.9), q(0.34, 1.2), q(0.14, 1.04), q(-0.14, 1.04), q(-0.34, 1.2), q(-0.4, 0.9)], c);
  }
  frame(k, PAINT, P, x0, x1, y0, y1, f, 0, 0.095, tone, { inner: 0.012 });
  for (let i = 1; i <= bars[0]; i++) { const x = lerp(x0, x1, i / (bars[0] + 1)); panel(k, PAINT, P, x - 0.027, x + 0.027, y0, y1, 0.02, 0.066, tone, 'flr', 0); }
  if (bars[1]) { const y = lerp(y0, y1, door ? 0.8 : 0.7); panel(k, PAINT, P, x0, x1, y - 0.025, y + 0.025, 0.02, 0.06, tone, 'fu', 0); }
  if (!door && sill) panel(k, WALL, P, x0 - 0.17, x1 + 0.17, y0 - f - 0.11, y0 - f, 0, 0.22, sill);
  if (hood) panel(k, WALL, P, x0 - 0.22, x1 + 0.22, y1 + 0.16, y1 + 0.27, 0, 0.46, hood);
  if (flowers) flowerBox(k, P, x0, x1, y0 - f, 0.36);
}

// ------------------------------------------------------------------ plants

/** Leaf or petal that takes the light of the mass it grows on: normal n on both sides. */
export function leaf(k, pts, colors, n) {
  const f = pts.map((p, i) => k.vn(p, colors[i] ?? colors, n));
  k.mesh(BUSH).addFace(f, { smooth: true });
  if (!k.high(pts[0])) k.mesh(BUSH).addFace([...f].reverse(), { smooth: true });
}

/** Gives the vertices of a sheet the normal n (in the current frame): foliage takes the light as one mass. */
function dress(rows, k, n) {
  const N = n.clone(); if (k.m) N.transformDirection(k.m); else N.normalize();
  for (const r of rows) for (const v of r) v.n = N;
}

/** Star of five petals at p looking along n. */
export function flower(k, p, n, r, color, heart = '#ffdf7a') {
  const N = V3(n).normalize(), a = new Vector3(0, 1, 0).cross(N); if (a.lengthSq() < 1e-3) a.set(1, 0, 0); a.normalize();
  const b = N.clone().cross(a), ph = k.rng() * TAU, at = (t, q, up) => V3(p).addScaledVector(a, Math.cos(t) * q).addScaledVector(b, Math.sin(t) * q).addScaledVector(N, up), c = col(color), h = col(heart), deep = mul(c, 0.84);
  const mid = k.vn(at(0, 0, 0), h, N);
  for (let i = 0; i < 5; i++) { const t = ph + (i / 5) * TAU, d = 0.56; k.mesh(BUSH).addFace([mid, k.vn(at(t - d, r * 0.74, r * 0.22), deep, N), k.vn(at(t, r, r * 0.3), c, N), k.vn(at(t + d, r * 0.74, r * 0.22), deep, N)], { smooth: true }); }
}

/** Leaves lying on a round mass of size s with its foot at c, tip down like scales; their tips lift a little off it. */
export function blades(k, c, s, n, color, { size = 0.13 } = {}) {
  const { rng } = k;
  if (k.high(c)) n = Math.ceil(n * 0.6);
  for (let i = 0; i < n; i++) { // from the foot up: evenly spread, upper leaves over lower ones
    const y = lerp(-0.5, 0.94, (i + 0.5) / n), a = i * 2.4 + rng.range(-0.25, 0.25), r = Math.sqrt(1 - y * y), D = (dy, da, q) => { const v = clamp(y + dy, -0.98, 1), e = Math.sqrt(1 - v * v), b = a + da / Math.max(0.35, r); return [c[0] + Math.cos(b) * e * s[0] * 0.5 * q, c[1] + s[1] * (0.5 + v * 0.5 * q), c[2] + Math.sin(b) * e * s[2] * 0.5 * q]; };
    const q = (size * rng.range(0.9, 1.25)) / Math.max(s[0], s[1]) * 2, l = mul(color, lerp(0.74, 1.3, clamp((y + 0.5) / 1.4)) * rng.range(0.94, 1.08)), sun = mix(mul(l, 1.1), '#eaf2a8', 0.1), t = rng.range(-0.3, 0.3) * q;
    k.out(BUSH, [[0.42, 0, 1.0, mul(l, 0.8)], [-0.1, 0.42, 1.05, l], [-0.75, 0, 1.16, sun], [-0.1, -0.42, 1.05, l]].map(([dy, da, e, tone], j) => k.vn(D(dy * q, da * q + (j === 2 ? t : 0), e), tone, [Math.cos(a) * r * 0.9, y + 0.2, Math.sin(a) * r * 0.9])));
  }
}

/** Round shrub: a soft body under a coat of leaves, flowers. Sides follow the size, so that the outline stays round. */
export function shrub(k, c, s, color = LEAVES[0], { leaves = 10, flowers = 0, tones = ['#e8604f'], sides = Math.round(clamp(7 + Math.max(...s) * 8, 8, 13)), size = 0.15 } = {}) {
  k.ball(BUSH, c, s, color, { sides, rows: sides > 9 ? 4 : 3, lump: 0.025, dark: 0.46, light: 1.1 });
  if (k.level) return;
  if (leaves) blades(k, c, s, leaves, color, { size });
  for (let i = 0; i < flowers; i++) { const a = i * 2.4 + k.rng() * 1.2, y = k.rng.range(0.25, 0.9), r = Math.sqrt(1 - y * y), n = [Math.cos(a) * r, y, Math.sin(a) * r]; flower(k, [c[0] + n[0] * s[0] * 0.55, c[1] + s[1] * (0.5 + y * 0.53), c[2] + n[2] * s[2] * 0.55], n, size * 0.62, k.rng.pick(tones)); }
}

/** Box of flowers in front of a wall: a lumpy cushion of leaves that hangs over the rim. */
export function flowerBox(k, at, u0, u1, v, out, colors = ['#e8604f', '#f4b63f', '#f6efe0', '#e57f9b']) {
  const { rng } = k, L = k.level, w = u1 - u0;
  panel(k, CLAY, at, u0, u1, v - 0.02, v + 0.16, 0.06, out, '#c9704a', 'fudlr');
  if (L > 1) { panel(k, BUSH, at, u0 + 0.03, u1 - 0.03, v + 0.1, v + 0.32, 0.08, out, mix(LEAVES[1], '#e8604f', 0.12), 'fu'); return; }
  if (L) { const m = [0, 0.8, 1.15, 0.75, 1.05, 0], t = mix(LEAVES[0], '#3f7a3c', 0.25); k.sheet(BUSH, 5, 2, (a, b) => { const i = Math.round(a * 5), q = b * 2.2 - 0.2; return { p: at(lerp(u0, u1, a), v + 0.14 + Math.sin(q) * 0.2 * m[i], (out + 0.06) / 2 + Math.cos(q) * (out - 0.06) * 0.6), c: mul(b === 0.5 && i % 2 ? mix(t, colors[i % colors.length], 0.45) : t, lerp(0.75, 1.15, b)) }; }); return; }
  const n = Math.max(4, Math.round(w / (k.high(at(u0, v, 0)) ? 0.36 : 0.28))), ph = rng() * 6, tone = mix(rng.pick(LEAVES), '#3f7a3c', 0.25), mid = (out + 0.06) / 2, bump = (u) => 0.82 + 0.2 * Math.sin(u * 7.3 + ph) + 0.1 * Math.sin(u * 13.1 + ph * 2);
  const rows = k.sheet(BUSH, n, 3, (a, b) => { const u = lerp(u0 - 0.02, u1 + 0.02, a), t = lerp(-0.35, Math.PI * 0.85, b), s = bump(u) * Math.sin(Math.min(1, a * 5 + 0.35, (1 - a) * 5 + 0.35) * Math.PI / 2); return { p: at(u, v + 0.15 + Math.sin(t) * 0.2 * s, mid + Math.cos(t) * (out - 0.06) * 0.6 * s), c: mul(tone, lerp(0.6, 1.1, clamp(0.2 + Math.sin(t) * 0.9))) }; });
  const m = Math.round(w / (k.high(at(u0, v, 0)) ? 0.19 : 0.12)), z = at(0, 0, 0), dir = (a, b, c) => { const q = at(a, b, c); return new Vector3(q[0] - z[0], q[1] - z[1], q[2] - z[2]); };
  rows.forEach((r, j) => { const t = lerp(-0.35, Math.PI * 0.85, j / 3); dress([r], k, dir(0, Math.sin(t) * 0.7 + 0.45, Math.cos(t) * 0.6 + 0.4)); });
  for (let i = 0; i < m; i++) { // leaves over the rim, flowers on top: t runs round the cushion from its front foot
    const u = lerp(u0 + 0.05, u1 - 0.05, (i + rng()) / m), f = i % 3 === 0, t = f ? rng.range(0.55, 1.35) : i % 2 ? rng.range(-0.1, 0.4) : rng.range(0.9, 1.5), s = bump(u), S = Math.sin(t), C = Math.cos(t);
    const P = (a, along, off) => at(u + a, v + 0.15 + S * 0.2 * s + S * off - C * along, mid + C * (out - 0.06) * 0.6 * s + C * off + S * along), nn = dir(0, S + 0.25, C + 0.1);
    if (f) { flower(k, P(0, 0, 0.045), dir(0, S * 0.6 + 0.1, C + 0.75), rng.range(0.08, 0.105), rng.pick(colors)); continue; }
    const q = rng.range(0.08, 0.11), lean = rng.range(-0.07, 0.07), c = mul(rng.pick(LEAVES), rng.range(1.02, 1.18));
    leaf(k, [P(0, -0.04, 0), P(q * 0.5, 0.05, 0.05), P(lean, 0.17, 0.06), P(-q * 0.5, 0.05, 0.05)], [mul(c, 0.8), c, mul(c, 1.18), c], nn);
  }
}

/** Plant in a pot or a white foam box: kind 'pot' | 'box' | 'tree'. */
export function potted(k, p, kind = 'pot', s = 1) {
  const { rng } = k, L = k.level;
  k.at(p, { ry: rng.range(-0.3, 0.3), s }, () => {
    if (kind === 'box') { // spring onions in a foam box
      k.box(WALL, [0, 0.14, 0], [0.62, 0.28, 0.36], '#fbf8ee', { faces: 'xXYzZ' });
      if (L) { k.box(BUSH, [0, 0.38, 0], [0.5, 0.22, 0.24], LEAVES[0], { faces: 'xXYzZ' }); return; }
      k.box(CLAY, [0, 0.275, 0], [0.52, 0.02, 0.26], '#6d5440', { faces: 'Y' });
      for (let i = 0; i < 10; i++) {
        const x = lerp(-0.23, 0.23, i / 9), z = rng.range(-0.09, 0.09), a = rng.range(-0.1, 0.1), b = rng.range(-0.06, 0.06), h = rng.range(0.26, 0.46), g = mul('#4f9a43', rng.range(0.92, 1.15)), pale = mul('#dcebc6', 1), m = mix(pale, g, 0.8);
        k.face(LEAF, [[x - 0.016, 0.27, z], [x + 0.016, 0.27, z], [x + a * 0.4 + 0.02, 0.27 + h * 0.6, z + b * 0.4], [x + a * 0.4 - 0.02, 0.27 + h * 0.6, z + b * 0.4]], [pale, pale, m, m]);
        k.face(LEAF, [[x + a * 0.4 - 0.02, 0.27 + h * 0.6, z + b * 0.4], [x + a * 0.4 + 0.02, 0.27 + h * 0.6, z + b * 0.4], [x + a, 0.27 + h, z + b]], [m, m, mul(g, 1.12)], [0, 0, 0.12]);
      }
      return;
    }
    const pot = rng.pick(['#c9704a', '#3f7f8c', '#e6e0d0', '#b8573f']);
    k.turn(GLAZE, L ? [[0.16, 0], [0.235, 0.34]] : [[0.14, 0], [0.2, 0.26], [0.24, 0.285], [0.24, 0.34], [0.2, 0.34]], k.pick(11, 6, 4), (i) => mul(pot, L ? [0.75, 1][i] : [0.65, 0.98, 1.06, 1.12, 0.7][i]), { cap: L > 0 });
    if (!L) k.face(CLAY, Array.from({ length: 8 }, (_, i) => [Math.cos(-(i / 8) * TAU) * 0.205, 0.325, Math.sin(-(i / 8) * TAU) * 0.205]), mul('#5d4636', 1));
    if (kind === 'tree') { // three clipped balls on a stem
      if (!L) k.rod(WOOD, [[0, 0.3, 0], [0.025, 0.7, 0.01], [0, 1.3, 0]], 0.035, 0.024, { sides: 6, colors: ['#6d5540', '#8d6f52'], caps: [false, false] });
      const t = rng.int(0, 2), balls = k.pick([[0.46, 0.62], [0.86, 0.5], [1.18, 0.36]], [[0.48, 0.64], [1.0, 0.56]], [[0.5, 0.9]]);
      balls.forEach(([y, q], i) => shrub(k, [rng.range(-0.02, 0.02), y - q * 0.28, 0], [q, L > 1 ? 1.05 : q * 0.82, q], LEAVES[(t + (i >> 1)) % 3], { leaves: 17 - i * 4, sides: 11 - i, size: 0.14 }));
      return;
    }
    shrub(k, [0, 0.28, 0], [0.46, 0.4, 0.44], LEAVES[rng.int(0, 2)], { leaves: 15, sides: 10, flowers: rng() < 0.65 ? 5 : 0, tones: [rng.pick(['#e8604f', '#f4b63f', '#f3b6c6', '#fff4e2'])], size: 0.12 });
  });
}

/**
 * Creeper on a wall frame: a trunk at (u, v0), pads of leaves that climb to v1 and reach `wide` to both sides. All levels
 * sample the same pads, leaves lie over each other like scales and cover them. avoid: [[u0, u1, v0, v1]] stays free.
 */
export function vine(k, at, u, v0, v1, wide, { colors = LEAVES, bloom = null, avoid = [], size = 0.3 } = {}) {
  const L = k.level, h = v1 - v0, seed = u * 3.7 + v1 * 2.1 + wide * 5.3, side = Math.sin(seed) > 0 ? 1 : -1, hash = (i, j) => { const q = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453; return q - Math.floor(q); };
  const pads = [[0.05, 0.02, 0.3, 0.09], [-0.1, 0.2, 0.26, 0.15], [0.12, 0.38, 0.36, 0.14], [-0.3, 0.55, 0.5, 0.13], [0.5, 0.6, 0.42, 0.11], [0.05, 0.75, 0.55, 0.14], [-0.68, 0.7, 0.4, 0.1], [0.62, 0.83, 0.34, 0.09], [-0.22, 0.92, 0.36, 0.1]].map(([a, b, r, q]) => [u + side * a * wide, v0 + b * h, r * wide, Math.max(q * h, 0.3)]);
  const field = (x, y) => { // > 0 inside; the rim is ragged
    if (y < v0 - 0.02 || avoid.some(([a, b, c, d]) => x > a - 0.12 && x < b + 0.12 && y > c - 0.12 && y < d + 0.12)) return -1;
    let f = -1; for (const [a, b, r, q] of pads) f = Math.max(f, 1 - Math.hypot((x - a) / r, (y - b) / q));
    return f + 0.1 * Math.sin(x * 9 + y * 5 + seed) * Math.sin(y * 7 - x * 4);
  };
  const o0 = at(0, 0, 0), dir = (a, b, c) => { const q = at(a, b, c); return new Vector3(q[0] - o0[0], q[1] - o0[1], q[2] - o0[2]); };
  if (!L) k.rod(WOOD, [[0.05, 0], [0.02, 0.14], [-0.08, 0.3], [0.05, 0.48]].map(([a, b]) => at(u + side * a * wide, v0 + b * h, 0.035)), 0.045, 0.02, { sides: 5, colors: ['#6d5540', '#8d6f52'], caps: [false, false] });
  if (L > 1) { // far away: one ragged patch
    const n = 7, row = Array.from({ length: n }, (_, j) => { const y = lerp(v0 + 0.05, v1 - 0.1, j / (n - 1)); let a = null, b = null; for (let i = -14; i <= 14; i++) { const x = u + (i / 14) * wide * 1.15; if (field(x, y) > 0) { a ??= x; b = x; } } return a === null || b - a < 0.1 ? null : [a, b, y]; });
    for (let j = 0; j + 1 < n; j++) { const p = row[j], q = row[j + 1], c = (y) => mul(mix(colors[0], colors[1], 0.35), lerp(0.72, 1.02, (y - v0) / h)); if (p && q) k.face(BUSH, [at(p[0], p[2], 0.08), at(p[1], p[2], 0.08), at(q[1], q[2], 0.08), at(q[0], q[2], 0.08)], [c(p[2]), c(p[2]), c(q[2]), c(q[2])]); }
    return;
  }
  const g = size * (L ? 1.85 : 1.15), rows = Math.ceil(h * 1.06 / (g * 0.8)), cols = Math.ceil((wide * 2.3) / g), deep = mix(colors[0], '#2f6a3c', 0.5);
  // What lies under the leaves: dark cells of the same field.
  if (L < 2) { const c = g * 1.5; for (let j = 0; j * c < h; j++) for (let i = -Math.ceil(wide * 1.2 / c); i * c < wide * 1.2; i++) { const x = u + i * c, y = v0 + j * c, P = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => [x + a * c, y + b * c]); if (P.every(([a, b]) => field(a, b) > 0.02)) k.face(BUSH, P.map(([a, b]) => at(a, b, 0.03)), mul(deep, 0.62)); } }
  for (let j = 0; j < rows; j++) for (let i = 0; i <= cols; i++) { // from the foot up: upper leaves over lower ones
    const x = u - wide * 1.15 + (i + (j % 2) * 0.5 + (hash(i, j) - 0.5) * 0.5) * g, y = v0 + (j + 0.35 + (hash(j, i + 9) - 0.5) * 0.4) * g * 0.8, f = field(x, y);
    if (f < 0) continue;
    const r1 = hash(i + 3, j + 5), r2 = hash(i + 11, j + 2), rim = smoothstep(0, 0.45, f), z = g * lerp(0.62, 0.86, r1) * (L ? 1.12 : 1), lean = (r2 - 0.5) * 1.0 - (x - u) / wide * 0.3, X = Math.cos(lean), Y = Math.sin(lean), o = 0.05 + rim * 0.09 + r1 * 0.03;
    const c = mul(mix(colors[r2 < 0.55 ? 0 : r2 < 0.85 ? 1 : 2], '#d3e27c', 0.16 * (y - v0) / h * r1), lerp(0.84, 1.08, r1) * lerp(0.84, 1.06, (y - v0) / h)), n = dir((r2 - 0.5) * 0.7, 0.35 + (r1 - 0.5) * 0.4, 1);
    const P = (a, b, e) => at(x + (a * X - b * Y) * z, y + (a * Y + b * X) * z, o + e * z);
    const pts = L ? [[0, 0.62, -0.05, 0.8], [-0.72, 0.1, 0.05, 1], [0, -0.9, 0.24, 1.16], [0.72, 0.1, 0.05, 1]] : [[0, 0.4, -0.02, 0.74], [-0.62, 0.42, 0, 0.94], [-0.6, -0.12, 0.08, 1.02], [0, -0.86, 0.26, 1.2], [0.6, -0.12, 0.08, 1.02], [0.62, 0.42, 0, 0.94]];
    k.out(BUSH, pts.map(([a, b, e, t]) => k.vn(P(a, b, e), mul(c, t), n)));
    if (bloom && !L && hash(i * 2 + 1, j * 3) > 0.9) flower(k, at(x, y, o + 0.1), dir(0, 0.3, 1), 0.1, bloom);
  }
}

// ------------------------------------------------------------------ metal and cloth on the walls

/** Down pipe with collars and an elbow at the foot. */
export function pipe(k, at, u, v0, v1, { r = 0.055, color = '#e9e2d2', out = 0.1 } = {}) {
  if (k.level) return;
  k.rod(PAINT, [at(u, v1, out), at(u, v0 + 0.2, out), at(u, v0 + 0.06, out + 0.18)], r, r, { sides: 6, colors: [mul(color, 0.8), mul(color, 1.03)], caps: [false, false] });
  for (let v = v0 + 0.7; v < v1; v += 2.4) panel(k, METAL, at, u - r - 0.025, u + r + 0.025, v, v + 0.06, 0, out + r + 0.02, '#aeb8b8', 'fulr', 0);
}

/** Louvred vent in a frame. */
export function vent(k, at, u, v, w = 0.5, h = 0.4, color = '#cfd6d4') {
  rect(k, PAINT, at, u - w / 2, u + w / 2, v - h / 2, v + h / 2, 0.015, mul(color, 0.45));
  if (k.level) return;
  frame(k, PAINT, at, u - w / 2, u + w / 2, v - h / 2, v + h / 2, 0.05, 0, 0.05, color, { inner: 0.015 });
  for (let i = 0; i < 4; i++) { const y = lerp(v - h / 2, v + h / 2, (i + 0.2) / 4), a = mul(color, 1.02), b = mul(color, 0.7); k.face(PAINT, [at(u - w / 2, y, 0.05), at(u + w / 2, y, 0.05), at(u + w / 2, y + h * 0.18, 0.02), at(u - w / 2, y + h * 0.18, 0.02)], [a, a, b, b]); }
}

/** Shaded lamp on a swan neck, over signs. */
export function swanLamp(k, at, u, v, { out = 0.7, color = '#2f4a4c' } = {}) {
  if (k.level) return;
  k.rod(PAINT, [[0, 0.03], [0.17, 0.1], [0.24, 0.3], [0.2, 0.52], [0.05, 0.64]].map(([y, o]) => at(u, v + y, o * out / 0.64)), 0.022, 0.022, { sides: 4, colors: [mul(color, 0.8), mul(color, 1.1)], caps: [false, false] });
  k.at(at(u, v - 0.12, out), {}, () => { k.turn(PAINT, [[0.19, 0], [0.17, 0.06], [0.08, 0.13], [0.035, 0.2]], 9, (i) => mul(color, [1.35, 1.1, 1, 0.9][i])); k.turn(GLASS, [[0, -0.035], [0.12, -0.015], [0.17, 0.01]], 9, '#fff0c4', { cap: false }); });
}

/** Slim upright bar: three faces shaded as if it were round. */
function bar(k, desc, p, r, y0, y1, color) {
  const V = [0, 1, 2].map((i) => { const a = (i / 3) * TAU + 0.5, n = [Math.sin(a), 0, Math.cos(a)]; return [y0, y1].map((y) => k.vn([p[0] + n[0] * r, p[1] + y, p[2] + n[2] * r], mul(color, y > y0 ? 1.03 : 0.9), n)); });
  for (let i = 0; i < 3; i++) { const q = (i + 1) % 3; k.out(desc, [V[i][0], V[q][0], V[q][1], V[i][1]]); }
}

/** Railing between two points: a round rail on top, one near the foot, bars. fill: colour of the band that stands for it far away. */
export function railing(k, a, b, h, { color = STEEL, step = 0.3, thick = 0.045, fill = null, desc = PAINT } = {}) {
  const L = k.level, len = Math.hypot(b[0] - a[0], b[2] - a[2]), up = (p, y) => [p[0], p[1] + y, p[2]], c = [mul(color, 0.86), mul(color, 1.04)];
  if (L) { // a light band stands for the bars
    const g = mul(fill ?? color, 0.86);
    for (const s of [1, 0]) { const q = [up(a, 0.06), up(b, 0.06), up(b, h), up(a, h)]; k.face(desc, s ? q : q.reverse(), g); }
    return;
  }
  k.beam(desc, up(a, h), up(b, h), thick * 1.9, thick * 1.4, { colors: c, end: null, r: k.high(a) ? 0 : thick * 0.42 });
  k.beam(desc, up(a, 0.12), up(b, 0.12), thick, thick, { colors: c, end: null, r: 0 });
  const n = Math.max(1, Math.round(len / (k.high(a) ? step * 1.3 : step)));
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = [lerp(a[0], b[0], t), a[1], lerp(a[2], b[2], t)];
    if (i % n === 0) { k.beam(desc, up(p, 0), up(p, h), thick * 1.4, thick * 1.4, { colors: c, end: null, r: 0 }); continue; }
    bar(k, desc, p, thick * 0.55, 0.12, h, color);
  }
}

/** Garments and sheets on a line from a to b (points), pegged at the top, moving in the wind. */
export function washing(k, a, b, { n = 4, drop = 0.8, colors = ['#f7f2e4', '#7fb6cf', '#f0c659', '#e98a74', '#a9cf9b', '#c9a2cf'], rope = true } = {}) {
  const { rng } = k, L = k.level, d = [b[0] - a[0], b[2] - a[2]], l = Math.hypot(...d), sx = -d[1] / l, sz = d[0] / l;
  const at = (t, y, o = 0) => [lerp(a[0], b[0], t) + sx * o, lerp(a[1], b[1], t) - 0.12 * 4 * t * (1 - t) - y, lerp(a[2], b[2], t) + sz * o];
  if (rope && !L) k.rod(CLOTH, [0, 0.25, 0.5, 0.75, 1].map((t) => at(t, 0)), 0.01, 0.01, { sides: 3, colors: ['#d8d2c2', '#efe9da'], caps: [false, false] });
  let t = 0.06;
  const w = 0.88 / n, start = rng.int(0, 5), far = k.high(a);
  for (let i = 0; i < n; i++, t += w) {
    const c = col(colors[(start + i) % colors.length]), h = drop * rng.range(0.7, 1.1), t1 = t + w * rng.range(0.74, 0.88), shirt = i % 2, ph = rng() * 6, folds = shirt ? 1.2 : 2.2;
    if (L > 1 && i % 2) continue;
    const fold = (u, v) => 0.035 * Math.sin(u * folds * TAU + ph) * (0.35 + v), hem = (v) => (shirt ? 1 + 0.12 * v : 1);
    k.sheet(CLOTH, k.pick(far ? 4 : 5, 2, 1), k.pick(far ? 1 : 2, 1), (u, v) => ({ p: at(lerp(t, t1, 0.5 + (u - 0.5) * hem(v)), 0.02 + v * h + (shirt || L ? 0 : 0.03 * Math.sin(u * Math.PI)), L ? (L < 2 && u === 0.5 ? 0.06 * v + 0.02 : 0) : fold(u, v)), c: mul(c, (L ? (u === 0.5 ? 1.08 : 0.94) : 1 + fold(u, v) * 4) * (1.04 - v * 0.14)), w: 0.14 * v }), { flip: true });
    if (L) continue;
    if (shirt) for (const s of [0, 1]) { // sleeves
      const e = s ? t1 : t, o = (s ? 1 : -1) * w * 0.26, dark = mul(c, 0.84), f = [at(e, 0.03, fold(s, 0)), at(e + o, 0.2 * h / 0.8, 0.02), at(e + o * 0.72, 0.38 * h / 0.8, 0.02), at(e, 0.27 * h / 0.8, fold(s, 0.3))];
      k.face(CLOTH, f, [c, dark, dark, mul(c, 0.8)], [0, 0.05, 0.08, 0.02]);
    } else if (!far) { const s = mul(mix(c, '#ffffff', 0.45), 1); k.sheet(CLOTH, 5, 1, (u, v) => ({ p: at(lerp(t, t1, u), 0.02 + (0.8 + v * 0.07) * h + 0.03 * Math.sin(u * Math.PI), fold(u, 0.83) + 0.006), c: s, w: 0.11 }), { flip: true }); } // a woven band
    if (!far) for (const u of [0.12, 0.88]) k.at(at(lerp(t, t1, u), 0), {}, () => k.box(WOOD, [0, -0.005, 0], [0.022, 0.07, 0.03], '#d9ae72', { faces: 'zZ', r: 0 }));
  }
}

/** Awning of striped cloth over a stretch of a wall: hangs a little, a rolled front edge with a scalloped valance, two arms. */
export function awning(k, F, u0, u1, v, out, a, b) {
  const drop = 0.42, L = k.level, n = k.pick(Math.round((u1 - u0) / 0.42), 6, 1), nv = k.pick(4, 1), A = col(a), B = col(L > 1 && b ? mix(a, b, 0.5) : b ?? a);
  const P = (u, t, o = 0) => { const s = (u - u0) / (u1 - u0), belly = 0.1 * 4 * t * (1 - t) + 0.05 * t * Math.sin(s * Math.PI * 3) ** 2; return F(u, v - drop * t - (L ? 0 : belly) + o, lerp(0.16, out, t)); };
  for (let i = 0; i < n; i++) {
    const x0 = lerp(u0, u1, i / n), x1 = lerp(u0, u1, (i + 1) / n), c = i % 2 ? B : L > 1 ? B : A;
    k.sheet(CANVAS, 1, nv, (s, t) => ({ p: P(lerp(x0, x1, s), t), c: mul(c, lerp(0.86, 1.06, t)) }), { flip: true });
    if (L < 2) k.sheet(CANVAS, 1, L ? 1 : 2, (s, t) => ({ p: P(lerp(x0, x1, s), t, -0.025), c: mul(c, 0.62) }));
    if (L > 1) continue;
    const y = v - drop - (L ? 0 : 0.03), m = 4, arc = (q) => { const t = q / m; return F(lerp(x0, x1, t), y - 0.12 - 0.13 * Math.sin(t * Math.PI) ** 0.7, out + 0.02); };
    const pts = L ? [F(x0, y - 0.2, out), F(x1, y - 0.2, out)] : Array.from({ length: m + 1 }, (_, q) => arc(q)), lo = mul(c, 0.86), hi = mul(c, 1.02);
    k.face(CANVAS, [...pts, F(x1, y, out + 0.02), F(x0, y, out + 0.02)], [...pts.map(() => lo), hi, hi]);
    if (!L) k.face(CANVAS, [...pts, F(x1, y, out + 0.02), F(x0, y, out + 0.02)].map((p) => p.map((q, j) => q - (F(0, 0, 0.012)[j] - F(0, 0, 0)[j]))).reverse(), mul(c, 0.62));
  }
  for (const [x, s] of [[u0, -1], [u1, 1]]) if (L < 2) { const f = [F(x, v - drop, 0.16), F(x, v - drop, out), F(x, v, 0.16)]; k.face(CANVAS, s < 0 ? f : f.reverse(), [mul(A, 0.72), mul(A, 0.9), mul(A, 0.84)]); }
  if (L) return;
  k.rod(CANVAS, [F(u0 - 0.04, v - drop - 0.02, out), F(u1 + 0.04, v - drop - 0.02, out)], 0.045, 0.045, { sides: 6, colors: [mul(A, 0.8), mul(A, 1.05)], end: STEEL });
  for (const x of [u0 + 0.06, u1 - 0.06]) k.rod(PAINT, [F(x, v - drop - 0.34, 0.02), F(x, v - drop - 0.06, out - 0.04)], 0.02, 0.02, { sides: 5, colors: ['#c9d0cf', '#f3f6f5'], caps: [false, false] });
}
/** Paper lantern hanging from p: a ribbed round body, gilt caps, a tassel. */
export function lantern(k, p, r = 0.26, color = '#e2452f') {
  k.at(p, {}, () => {
    const L = k.level, n = k.pick(14, 7, 5), prof = k.pick([[0.42, -1.74], [0.8, -1.55], [1.02, -1.18], [1.02, -0.86], [0.8, -0.49], [0.42, -0.3]], [[0.45, -1.72], [1, -1.25], [1, -0.8], [0.45, -0.32]], [[0.5, -1.72], [1.05, -1.02], [0.5, -0.32]]);
    k.turn(GLASS, prof.map(([a, b]) => [a * r, b * r]), n, (i, j) => mul(mix(color, '#ffb45a', 0.22 * Math.sin((i / (prof.length - 1)) * Math.PI)), (L ? 1 : j % 2 ? 0.96 : 1.04) * lerp(0.86, 1.08, i / (prof.length - 1))), { cap: L > 0 });
    if (L) return;
    for (const [y0, y1] of [[-0.33, -0.16], [-1.88, -1.71]]) k.turn(PAINT, [[r * 0.5, r * y0], [r * 0.5, r * y1]], 7, (i) => mul('#eab545', [0.8, 1.1][i]), { bottom: true });
    k.rod(PAINT, [[0, -r * 0.2, 0], [0, 0.02, 0]], 0.012, 0.012, { sides: 4, colors: ['#5a4938', '#5a4938'], caps: [false, false] });
    k.turn(CLOTH, [[0.035, -r * 2.75], [0.012, -r * 1.88]], 5, (i) => mul('#f2b63f', [0.85, 1.1][i]), { cap: false });
  });
}

// ------------------------------------------------------------------ roofs

/** Sloping roof of ribbed steel between four corners (outer edge first): a0 -> a1 low edge, b0 -> b1 high edge. */
export function ribbed(k, desc, a0, a1, b0, b1, color, { step = 0.4, rib = 0.05, under = true, second = null, thick = 0.03 } = {}) {
  const L = k.level, len = Math.hypot(a1[0] - a0[0], a1[2] - a0[2]), n = Math.max(1, L ? k.pick(1, second ? 4 : 1, 1) : Math.round(len / step));
  const P = (s, t, y = 0) => { const lo = [0, 1, 2].map((i) => lerp(a0[i], a1[i], s)), hi = [0, 1, 2].map((i) => lerp(b0[i], b1[i], s)); return [lerp(lo[0], hi[0], t), lerp(lo[1], hi[1], t) + y, lerp(lo[2], hi[2], t)]; };
  for (let i = 0; i < n; i++) {
    const s0 = i / n, s1 = (i + 1) / n, c = mul(second && i % 2 ? second : color, 1), lo = mul(c, 1.05), hi = mul(c, 0.93);
    k.face(desc, [P(s0, 0), P(s1, 0), P(s1, 1), P(s0, 1)], [lo, lo, hi, hi]);
    if (!L && rib) { // a soft roll
      const m = s0, e = 0.13 * (s1 - s0), far = k.high(a0), row = far ? [[-1, 0.004], [0, rib], [1, 0.004]] : [[-1, 0.004], [-0.45, rib], [0.45, rib], [1, 0.004]], N = row.length - 1, tone = far ? [0.92, 1.1, 0.86] : [0.9, 1.1, 1.06, 0.84];
      k.sheet(desc, N, 1, (a, b) => { const q = Math.round(a * N), [x, y] = row[q]; return { p: P(m + x * e, b, y), c: mul(c, tone[q] * lerp(1.03, 0.95, b)) }; });
    }
  }
  if (under && L < 2) {
    k.face(desc, [P(0, 1, -thick), P(1, 1, -thick), P(1, 0, -thick), P(0, 0, -thick)], mul(color, 0.6));
    if (!L) k.face(desc, [P(0, 0, -thick), P(1, 0, -thick), P(1, 0, 0.004), P(0, 0, 0.004)], mul(color, 0.84));
  }
}

/** Half-round run of tiles along pts (lower end first), `across` = its side direction, ending in a disc. */
export function tileRun(k, pts, across, r, color, { disc = true, high = 1.05, moss = 0 } = {}) {
  const L = k.level, P = pts.map(V3), A = V3(across).normalize(), far = k.high(pts[0]), n = L || far ? 2 : 3, dir = P[P.length - 1].clone().sub(P[0]).normalize(), up = new Vector3().crossVectors(A, dir), last = P.length - 1;
  if (up.y < 0) up.negate();
  const lit = n < 3 ? [0.86, 1.12, 0.86] : [0.74, 1.1, 1.1, 0.74];
  const rows = P.map((p, i) => Array.from({ length: n + 1 }, (_, j) => {
    const a = (j / n) * Math.PI, c = mix(color, '#8a9a5c', moss * (1 - i / last)), N = A.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a) + 0.15);
    return k.vn(p.clone().addScaledVector(A, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r * high), mul(c, lit[j] * lerp(1.06, 0.9, i / last)), N);
  }));
  for (let i = 0; i < last; i++) for (let j = 0; j < n; j++) k.out(CLAY, [rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]]);
  if (!disc || L) return;
  const N = dir.clone().negate(), o = P[0].clone().addScaledVector(up, r * 0.3).addScaledVector(N, 0.012);
  for (const [q, m, d, c] of disc === 1 || far ? [[1.3, 8, 0, 0.9]] : [[1.3, 10, 0, 0.92], [0.78, 8, 0.01, 0.7]]) k.out(CLAY, Array.from({ length: m }, (_, i) => k.vn(o.clone().addScaledVector(A, Math.cos(((i + 0.5) / m) * TAU) * q * r).addScaledVector(up, Math.sin(((i + 0.5) / m) * TAU) * q * r).addScaledVector(N, d), mul(color, c), N)), false);
}

/**
 * Roof of grey tiles over a box: ridge along X at height `ridge`, eaves at `eave`, half length hx, half depth hz.
 * The slope hangs a little and lifts at the corners; the pans lie in courses, half-round rows of tiles run down between
 * them and end in discs with a drip tile between two of them; rafters show under the eaves of +Z.
 */
export function tiledRoof(k, { hx, hz, eave, ridge, colors = SLATE, lift = 0.28, step = 0.54, ends = true, x = 0, z = 0, rafters = true, timber = '#8d6a4c' }) {
  const { rng } = k, L = k.level, sag = 0.16;
  const P = (u, s, side, up = 0) => { // u -1..1 along, s 0 ridge .. 1 eave
    const e = Math.abs(u) ** 3, y = lerp(ridge, eave, s) - sag * 4 * s * (1 - s) * 0.5 + lift * e * s * s + 0.12 * Math.abs(u) ** 4 * (1 - s);
    return [x + u * (hx + 0.06 * s), y + up, z + side * s * hz];
  };
  const nu = k.pick(6, 4, 2), nv = k.pick(4, 2, 1), dark = col(colors[0]), pale = col(colors[1]), under = mul(timber, 0.62), rows = Math.round((2 * hx) / step);
  const tint = (u, s, side) => Math.sin(u * hx * 0.9 + side * 2) * Math.sin(s * 3 + u * 4 + side) * 0.5; // broad patches
  for (const side of [1, -1]) {
    const flip = (f) => (side > 0 ? f : f.reverse());
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { // each course lies on the one below it
      const u0 = (i / nu) * 2 - 1, u1 = ((i + 1) / nu) * 2 - 1, s0 = j / nv, s1 = (j + 1) / nv, up = L ? 0 : 0.035, C = (u, s, q) => mul(mix(dark, pale, (L ? 0.42 : 0.1) + 0.12 * tint(u, s, side)), q);
      const f = [P(u0, s1, side, up), P(u1, s1, side, up), P(u1, s0, side), P(u0, s0, side)], [low, high] = L ? [1.0, 0.9] : [1.12, 0.8], c = [C(u0, s1, low), C(u1, s1, low), C(u1, s0, high), C(u0, s0, high)];
      k.face(CLAY, flip(f), side > 0 ? c : c.reverse());
      if (!L) k.face(CLAY, flip([P(u0, s1, side), P(u1, s1, side), P(u1, s1, side, up), P(u0, s1, side, up)]), mul(dark, 0.62));
    }
    if (L < 2) for (let i = 0; i < nu; i++) { // soffit and front edge
      const u0 = (i / nu) * 2 - 1, u1 = ((i + 1) / nu) * 2 - 1;
      k.face(CLAY, flip([P(u0, 1, side, -0.13), P(u1, 1, side, -0.13), P(u1, 1, side), P(u0, 1, side)]), mul(L ? dark : timber, L ? 0.72 : 0.85));
      for (const [s0, s1] of L ? [[0, 1]] : [[0, 0.5], [0.5, 1]]) k.face(WOOD, flip([P(u0, s0, side, -0.15), P(u1, s0, side, -0.15), P(u1, s1, side, -0.14), P(u0, s1, side, -0.14)]), under);
    }
    if (!L && rafters && side > 0) for (let i = 0; i < rows; i += 2) { const u = lerp(-0.96, 0.96, (i + 0.5) / rows), A = P(u, 0.62, side, -0.19), B = P(u, 0.975, side, -0.17); k.beam(WOOD, A, B, 0.09, 0.11, { colors: [mul(timber, 0.8), mul(timber, 1.1)], end: mul(timber, 1.35), r: 0, back: false }); }
    // Boards along the verges, lower on small roofs.
    const deep = Math.min(0.24, 0.08 + hz * 0.07);
    if (L < 2) for (const u of [-1, 1]) for (let j = 0; j < nv; j++) {
      const s0 = j / nv, s1 = (j + 1) / nv, q = u + Math.sign(u) * 0.05 / hx, f = [P(q, s1, side, -deep), P(q, s0, side, -deep), P(q, s0, side, 0.05), P(q, s1, side, 0.05)], w = mul(timber, 1.05);
      k.face(WOOD, u * side > 0 ? f : f.reverse(), [mul(w, 0.86), mul(w, 0.86), w, w]);
      if (!L) { const g = [P(q, s1, side, 0.05), P(q, s0, side, 0.05), P(u - Math.sign(u) * 0.02, s0, side, 0.05), P(u - Math.sign(u) * 0.02, s1, side, 0.05)]; k.face(WOOD, u * side > 0 ? g : g.reverse(), mul(w, 1.12)); }
    }
    const n = k.pick(rows, Math.round(rows / 2.2), 0), r = k.pick(0.092, 0.16);
    for (let i = 0; i <= n && L < 2; i++) {
      const u = lerp(-0.985, 0.985, i / n), c = mul(mix(dark, pale, 0.62 + 0.25 * tint(u, 0.7, side)), 1 + rng.range(-0.075, 0.06));
      tileRun(k, (L ? [1.012, 0.03] : [1.012, 0.52, 0.03]).map((s) => P(u, s, side, 0.02)), [1, 0, 0], r, c, { disc: side > 0 ? 2 : 1, moss: Math.max(0, tint(u * 1.7, 0.4, side)) * 0.7 });
      if (!L && i < n) { // drip tile
        const v = lerp(-0.985, 0.985, (i + 1) / n), g = r / hx, D = (t, y) => { const q = P(lerp(u + g, v - g, t), 1.006, side); return [q[0], q[1] + y, q[2] + side * 0.008]; };
        k.face(CLAY, flip([D(0, 0.03), D(0.22, -0.05), D(0.5, -0.095), D(0.78, -0.05), D(1, 0.03)]), [mul(c, 0.8), mul(c, 0.98), mul(c, 1.1), mul(c, 0.98), mul(c, 0.8)]);
      }
    }
  }
  // Ridge: two courses of tiles under a round cap, its ends curling up.
  const N = k.pick(6, 4, 1), top = (u) => P(u, 0, 1)[1] + 0.02;
  for (let i = 0; i < N; i++) {
    const u0 = (i / N) * 2.04 - 1.02, u1 = ((i + 1) / N) * 2.04 - 1.02, a = [x + u0 * hx, top(u0) + 0.08, z], b = [x + u1 * hx, top(u1) + 0.08, z], lift2 = (p, y) => [p[0], p[1] + y, p[2]];
    k.beam(CLAY, a, b, 0.24, L ? 0.32 : 0.2, { colors: [mul(dark, 0.78), mul(dark, 1.05)], end: null, r: 0.02 });
    if (!L) { k.beam(CLAY, lift2(a, 0.12), lift2(b, 0.12), 0.32, 0.06, { colors: [mul(pale, 0.9), pale], end: null, r: 0.02 }); tileRun(k, [lift2(a, 0.14), lift2(b, 0.14)], [0, 0, 1], 0.11, mix(dark, pale, 0.45), { disc: false, high: 1 }); }
  }
  if (ends && L < 2) for (const s of [-1, 1]) {
    const e = [x + s * hx, top(1) + 0.16, z];
    if (L) { k.beam(CLAY, [e[0] - s * 0.2, e[1], e[2]], [e[0] + s * 0.36, e[1] + 0.36, e[2]], 0.2, 0.24, { colors: [mul(dark, 0.85), dark], taper: 0.45, end: dark }); continue; }
    k.rod(CLAY, [[-0.2, 0], [0.06, 0.03], [0.22, 0.12], [0.33, 0.26], [0.385, 0.42], [0.37, 0.6]].map(([a, b]) => [e[0] + s * a, e[1] + b, z]), 0.135, 0.05, { sides: 8, colors: [mul(dark, 0.8), mix(dark, pale, 0.3)], caps: [false, true], end: dark });
  }
  return P;
}

/** Triangular flag hanging from two points, rounded tip, a pale hem; blows in the wind. */
export function flag(k, a, b, drop, color) {
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - drop, (a[2] + b[2]) / 2], c = mul(color, 1);
  if (k.level) { k.face(CLOTH, [mid, b, a], [mul(c, 0.88), c, c], [0.12, 0, 0]); return; }
  const P = (u, v, o = 0) => { const q = v * 0.86 / Math.max(0.3, 1); return [lerp(lerp(a[0], b[0], u), mid[0], q), lerp(lerp(a[1], b[1], u), mid[1], v * (1 - 0.1 * (2 * u - 1) ** 2)), lerp(lerp(a[2], b[2], u), mid[2], q) + o]; };
  k.sheet(CLOTH, 2, 2, (u, v) => ({ p: P(u, v, 0.03 * Math.sin(u * 5 + v * 3)), c: mul(c, lerp(1.05, 0.88, v) * (u === 0.5 ? 1.03 : 0.96)), w: 0.12 * v }), { flip: true });
}
