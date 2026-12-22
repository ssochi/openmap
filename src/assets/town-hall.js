// The trial hall of the town: a threshing yard of an old granary under a golden roof. The round floor of the five
// elements, twin silos with their bridge, the granary front, stands, fences and the gate; and the wardens' house half-way
// up the mountain.
import {
  BRASS, BUSH, CLAY, CLOTH, GLASS, GLAZE, GLOW, LEAF, LEAVES, METAL, PAINT, STONE, STRAW, TAU, WALL, WOOD,
  clamp, col, define, frame, lerp, loft, mix, mul, panel, rect, smoothstep, walls,
} from './town-kit.js';
import { CANVAS, pipe, shrub, tileRun, vent, vine, washing } from './town-parts.js';
import {
  BRICK, CREAM, GILT, GOLD, JADE, LACQUER, LIT, OAK, PAPER, TEAL, bare, basket, brackets, carve, corner, drying, facing, mended, moonLattice, moonPane, moonRing, near,
  paintedBeam, pierced, pillow, quilt, ridge, sack, sash, slope, stones, voussoirs, washed,
} from './town-craft.js';

const GRAIN = '#f1b740', CHARCOAL = '#4c5a62';

// ------------------------------------------------------------------ the floor of the five elements

/** The elements in the order in which each feeds the next, clockwise seen from above, wood in the north. */
export const ARENA_ELEMENTS = [['mu', '#5fae57'], ['huo', '#ee7d3b'], ['tu', '#cf9b52'], ['jin', '#d5dbdf'], ['shui', '#4f9fd3']];
export const ARENA_TOP = 0.035; // height of the floor over y = 0

define('town.arena', {
  description: 'Round floor of five colours (radius 8.5 m, 3.5 cm high) for contests: sectors of tiles for wood, fire, earth, metal and water, each with its sign (leaf, flame, square, disc, drop), an inlaid star between them, a grain ear in the middle, stone rings.',
  radius: 8.5, params: { radius: 8.5 },
  signs: (p) => [{ id: 'pool', at: [0, 0.1, 0], w: p.radius * 2, h: p.radius * 2, flat: 1, glow: 2 }], // the light of the hall's lamps
  shade: false,
  build(k, p) {
    const { rng } = k, L = k.level, R = p.radius, y = ARENA_TOP, S = TAU / 5, P = (r, a, h = y) => [Math.sin(a) * r, h, -Math.cos(a) * r]; // a: clockwise from north
    const tile = (desc, r0, r1, a0, a1, h, c, c1 = c) => k.face(desc, [P(r0, a0, h), P(r0, a1, h), P(r1, a1, h), P(r1, a0, h)], [c1, c1, c, c]);
    const line = (a, b, w, h, c, desc = BRASS) => { const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d), nx = (-d[1] / l) * w / 2, nz = (d[0] / l) * w / 2; k.face(desc, [[a[0] - nx, h, a[1] - nz], [a[0] + nx, h, a[1] + nz], [b[0] + nx, h, b[1] + nz], [b[0] - nx, h, b[1] - nz]], mul(c, 1)); };
    const seg = k.pick(8, 4, 2), rows = k.pick([1.62, 2.9, 4.2, 5.55], [1.62, 5.55], [0.2, 5.55]), gap = L ? 0 : 0.016, worn = (r, a) => 1 + 0.05 * Math.sin(a * 3 + r) * Math.sin(r * 0.9 + a); // broad, faint
    // Bed under the joints.
    const m = k.pick(40, 24, 15);
    k.face(STONE, Array.from({ length: m }, (_, i) => P(R, -(i / m) * TAU, 0.012)), mul('#a8926f', 0.95));
    ARENA_ELEMENTS.forEach(([, color], e) => {
      const a0 = (e - 0.5) * S, c = col(color);
      for (let i = 0; i < seg; i++) for (let j = 0; j + 1 < rows.length; j++) {
        const u0 = a0 + (i / seg) * S, u1 = a0 + ((i + 1) / seg) * S, g = gap / rows[j + 1], q = (r, a) => mul(mix(c, CREAM, lerp(0.3, 0.04, smoothstep(1.4, 5.6, r))), worn(r, a) * (L ? 1 : lerp(0.94, 1.05, ((i * 3 + j * 5) % 4) / 3)));
        const r0 = rows[j] + gap, r1 = rows[j + 1] - gap, a = u0 + g, b = u1 - g;
        pillow(k, GLAZE, [P(r0, a), P(r0, b), P(r1, b), P(r1, a)], [q(r0, a), q(r0, b), q(r1, b), q(r1, a)], [0, 1, 0], L ? 0 : 0.09); // each tile a shallow cushion that catches the light by itself
      }
      // Outer band: deep colour, with the sign of the element on a pale medallion in a brass ring.
      const n = k.pick(8, 4, 2);
      for (let i = 0; i < n; i++) { const u0 = a0 + (i / n) * S, u1 = a0 + ((i + 1) / n) * S, g = gap / 7; tile(GLAZE, 5.78, 7.42, u0 + g, u1 - g, y, mul(c, 0.8 * (i % 2 ? 1 : 1.03)), mul(c, 0.9)); }
      if (L < 2) {
        const mid = P(6.6, e * S), disc = (r, h, q, desc, n = k.pick(22, 10)) => k.face(desc, Array.from({ length: n }, (_, i) => [mid[0] + Math.sin((i / n) * TAU) * r, h, mid[2] + Math.cos((i / n) * TAU) * r]), q);
        disc(0.8, y + 0.004, mul(GILT, 0.95), BRASS); disc(0.72, y + 0.007, mul(CREAM, 1), GLAZE); emblem(k, e, mid, e * S, y + 0.012, mul(e === 3 ? '#8b98a1' : color, 0.82));
        // Grains on the ring, pointing on: each element feeds the next.
        const q = (e + 0.5) * S; for (const d of k.pick([-0.12, 0, 0.12], [0])) { const r = d ? 0.62 : 1, w = 0.05 * r; const drop = (t, h, c) => lying(k, [[1.5, 0], [0.8, 0.62], [0, 1], [-0.8, 0.72], [-1.15, 0], [-0.8, -0.72], [0, -1], [0.8, -0.62]].map(([u, v]) => { const [x, , z] = P(6.6 + v * 0.17 * r * t, q + d + u * w * t); return [x, z]; }), h, mul(c, 1), BRASS); drop(1, y + 0.008, '#e0a94a'); if (!L) drop(0.62, y + 0.011, '#ffe2a0'); }
      }
    });
    // Stone rings and the inlaid star (which element holds which).
    const N = k.pick(50, 30, 15), circle = (desc, r0, r1, h, c) => { for (let i = 0; i < N; i++) tile(desc, r0, r1, (i / N) * TAU, ((i + 1) / N) * TAU, h, mul(c, 1)); };
    if (L) circle(STONE, 7.45, R - 0.02, 0.05, '#e6dcc6');
    else for (let i = 0; i < 25; i++) { const a = ((i + 0.012) / 25) * TAU, b = ((i + 0.988) / 25) * TAU, h = (a + b) / 2, c = mul('#e3d8c1', 1 + 0.035 * Math.sin(i * 2.4)); // kerb of broad stones with soft edges
      for (const [r0, r1, h0, h1, t] of [[7.45, 7.52, 0.036, 0.05, 1.06], [7.52, R - 0.09, 0.05, 0.05, 1], [R - 0.09, R - 0.02, 0.05, 0.03, 0.94]]) k.face(STONE, [P(r0, a, h0), P(r0, h, h0), P(r0, b, h0), P(r1, b, h1), P(r1, h, h1), P(r1, a, h1)], mul(c, t)); }
    if (L < 2) for (let i = 0; i < N; i++) { const a = (i / N) * TAU, b = ((i + 1) / N) * TAU; k.face(STONE, [P(R, b, -0.3), P(R, a, -0.3), P(R - 0.02, a, L ? 0.05 : 0.032), P(R - 0.02, b, L ? 0.05 : 0.032)], [mul('#b8ad97', 0.9), mul('#b8ad97', 0.9), col('#d9cfb9'), col('#d9cfb9')]); }
    circle(L ? PAINT : GLAZE, 5.57, 5.76, y + 0.004, CREAM);
    if (L > 1) return;
    circle(BRASS, 7.4, 7.46, y + 0.012, '#d0a050');
    for (let e = 0; e < 5; e++) { const a = P(5.5, e * S), b = P(5.5, (e + 2) * S); line([a[0], a[2]], [b[0], b[2]], 0.15, y + 0.003, mul(CREAM, 0.98), GLAZE); if (!L) line([a[0], a[2]], [b[0], b[2]], 0.05, y + 0.0045, '#e2b866'); }
    if (!L) for (let e = 0; e < 5; e++) k.at(P(5.5, e * S, 0), {}, () => k.face(BRASS, Array.from({ length: 12 }, (_, i) => [Math.cos(-(i / 12) * TAU) * 0.17, y + 0.007, Math.sin(-(i / 12) * TAU) * 0.17]), mul(GILT, 1.1)));
    const M = k.pick(28, 14);
    k.face(GLAZE, Array.from({ length: M }, (_, i) => P(1.6, -(i / M) * TAU, y + 0.006)), mul('#fbf0cf', 1));
    circle(BRASS, 1.5, 1.68, y + 0.01, GILT);
    if (L) return;
    circle(GLAZE, 1.36, 1.42, y + 0.008, '#c9604a');
    // The grain ear: a bowed stem, plump grains to both sides, awns.
    const stem = (t) => [0.16 * Math.sin(t * 1.5), lerp(1.12, -0.7, t)];
    for (let i = 0; i < 6; i++) line(stem(i / 6), stem((i + 1) / 6), 0.055, y + 0.012, '#a9762f');
    for (let i = 0; i < 11; i++) {
      const s = i === 10 ? 0 : i % 2 ? 1 : -1, b = stem(0.42 + (i >> 1) * 0.116), a = s * 0.62, l = 0.36, w = 0.085, D = [Math.sin(a), -Math.cos(a)], Q = [-D[1], D[0]], at = (u, v) => [b[0] + D[0] * u * l + Q[0] * v * w, b[1] + D[1] * u * l + Q[1] * v * w];
      line(at(0.9, 0), at(1.75, 0), 0.014, y + 0.012, '#c99a4e');
      lying(k, [at(0, 0), at(0.25, 0.8), at(0.55, 1), at(0.85, 0.55), at(1, 0), at(0.85, -0.55), at(0.55, -1), at(0.25, -0.8)], y + 0.0145, mul('#e0a033', 1), BRASS);
      lying(k, [at(0.2, 0.1), at(0.5, 0.55), at(0.85, 0.2), at(0.5, 0.05)], y + 0.0165, mul('#ffdc8a', 1), BRASS);
    }
  },
});

/** Flat shape of [x, z] points at height h, whichever way they turn: it looks up. */
function lying(k, pts, h, color, desc = GLAZE) {
  let s = 0;
  pts.forEach(([x, z], i) => { const [x1, z1] = pts[(i + 1) % pts.length]; s += x * z1 - x1 * z; });
  k.face(desc, (s > 0 ? [...pts].reverse() : pts).map(([x, z]) => [x, h, z]), color);
}

/** Leaf, flame, square, disc in a triangle, drop: element e at `mid`, turned outwards by a. */
function emblem(k, e, mid, a, h, c) {
  const shape = (pts, q = c, dy = 0) => lying(k, pts.map(([x, z]) => [mid[0] + x * Math.cos(a) - z * Math.sin(a), mid[2] + x * Math.sin(a) + z * Math.cos(a)]), h + dy, q);
  const pale = mul(CREAM, 1), near = !k.level;
  /** Closed curve through the points. */
  const soft = (pts) => (near ? pts.flatMap((p, i) => { const n = pts.length, a = pts[(i + n - 1) % n], c1 = pts[(i + 1) % n], d = pts[(i + 2) % n], q = (t, j) => 0.5 * (2 * p[j] + (c1[j] - a[j]) * t + (2 * a[j] - 5 * p[j] + 4 * c1[j] - d[j]) * t * t + (3 * p[j] - a[j] - 3 * c1[j] + d[j]) * t ** 3); return [p, [q(0.5, 0), q(0.5, 1)]]; }) : pts);
  if (e === 0) { shape(soft([[0, -0.56], [0.24, -0.22], [0.29, 0.1], [0.12, 0.38], [0, 0.46], [-0.12, 0.38], [-0.29, 0.1], [-0.24, -0.22]])); shape([[-0.018, -0.36], [0.018, -0.36], [0.026, 0.6], [-0.026, 0.6]], pale, 0.004); if (near) for (const s of [-1, 1]) for (const v of [-0.1, 0.1, 0.28]) shape([[0, v + 0.03], [0, v - 0.005], [s * 0.17, v - 0.13], [s * 0.18, v - 0.11]], pale, 0.004); }
  else if (e === 1) { shape(soft([[0.04, -0.6], [0.16, -0.26], [0.3, -0.24], [0.36, 0.12], [0.2, 0.42], [0, 0.48], [-0.2, 0.42], [-0.36, 0.12], [-0.27, -0.14], [-0.12, -0.12]])); shape(soft([[0.03, -0.12], [0.15, 0.16], [0.08, 0.36], [-0.08, 0.36], [-0.14, 0.16]]), pale, 0.004); }
  else if (e === 2) { shape([[-0.36, -0.42], [0.36, -0.42], [0.42, -0.36], [0.42, 0.36], [0.36, 0.42], [-0.36, 0.42], [-0.42, 0.36], [-0.42, -0.36]]); shape([[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]], pale, 0.004); shape([[-0.09, -0.09], [0.09, -0.09], [0.09, 0.09], [-0.09, 0.09]], c, 0.006); }
  else if (e === 3) { shape([[0.05, -0.52], [0.5, 0.28], [0.45, 0.36], [-0.45, 0.36], [-0.5, 0.28], [-0.05, -0.52]]); shape(Array.from({ length: near ? 16 : 10 }, (_, i, q = near ? 16 : 10) => [Math.cos((i / q) * TAU) * 0.18, 0.08 + Math.sin((i / q) * TAU) * 0.18]), pale, 0.004); }
  else { shape(soft([[0, -0.6], [0.15, -0.26], [0.32, 0.04], [0.32, 0.26], [0.17, 0.44], [0, 0.48], [-0.17, 0.44], [-0.32, 0.26], [-0.32, 0.04], [-0.15, -0.26]])); shape(soft([[-0.21, 0.08], [-0.12, 0.06], [-0.05, 0.27], [-0.13, 0.27]]), pale, 0.004); }
}

// ------------------------------------------------------------------ the open roof

const RED = '#d85f42';

/** Post of the hall: red lacquer on a round stone, a jade collar with gilt rings under its head. */
function lacquerPost(k, x, z, y0, y1, r = 0.24, { sides = 10 } = {}) {
  const L = k.level;
  if (L > 1) { k.beam(PAINT, [x, y0, z], [x, y1, z], r * 1.7, r * 1.7, { colors: LACQUER, end: null }); return; }
  k.at([x, 0, z], {}, () => {
    const c = y1 - 0.75, red = (t) => mul(mix(LACQUER[0], LACQUER[1], t), 1);
    k.turn(PAINT, L ? [[r, y0], [r * 0.86, y1]] : [[r, y0], [r * 1.05, lerp(y0, c, 0.3)], [r * 0.88, c]], k.pick(sides, 5), (i) => (L ? red(0.4 + i * 0.4) : red([0.1, 0.5, 0.95][i])), { cap: false });
    k.turn(STONE, L ? [[r * 1.8, y0 - 0.3], [r * 1.5, y0 + 0.3]] : [[r * 1.6, y0 - 0.3], [r * 1.88, y0 + 0.14], [r * 1.75, y0 + 0.27], [r * 1.1, y0 + 0.36]], k.pick(18, 5), (i) => mul('#dacdb2', L ? [0.8, 1.05][i] : [0.72, 1, 1.14, 0.88][i]), { cap: false });
    if (L) return;
    k.turn(PAINT, [[r * 1.13, c], [r * 1.02, c + 0.1], [r * 1.02, y1 - 0.12], [r * 1.16, y1]], sides, (i) => (i % 3 ? mul(JADE, i === 1 ? 0.95 : 1.2) : mul(GILT, i ? 1.1 : 1)), { cap: false });
  });
}

/** Round paper lantern: big, plump and warm, eight soft ribs, caps of gilt wood, a tassel; from r = 0.3 on. */
function paperLantern(k, p, r = 0.36, color = '#ff7a35') {
  const L = k.level;
  if (L > 1) return;
  k.at(p, {}, () => near(k, () => {
    const n = k.pick(14, 5), R = [[0.42, -2.02], [0.86, -1.84], [1.08, -1.46], [1.08, -1.04], [0.86, -0.64], [0.42, -0.44]], top = '#ffc06a';
    if (L) k.turn(PAPER, [R[0], R[2], R[5]].map(([a, b]) => [a * r, b * r]), n, () => mix(color, top, 0.45), { cap: false });
    else {
      const V = R.map(([a, b], i) => Array.from({ length: n }, (_, j) => { const q = (j / n) * TAU, rib = j % 2, e = a * r * (rib ? 0.965 : 1.01), ny = [-1.2, -0.75, -0.25, 0.25, 0.75, 1.2][i]; return k.vn([Math.cos(q) * e, b * r, Math.sin(q) * e], mul(mix(color, top, [0.1, 0.35, 0.75, 0.85, 0.5, 0.15][i]), rib ? 0.9 : 1.04), [Math.cos(q), ny, Math.sin(q)]); }));
      for (let i = 0; i < 5; i++) for (let j = 0; j < n; j++) { const q = (j + 1) % n; k.out(PAPER, [V[i][j], V[i][q], V[i + 1][q], V[i + 1][j]]); }
      for (const [a, b] of [[-0.46, -0.26], [-2.18, -2.0]]) k.turn(BRASS, [[r * 0.4, r * a], [r * 0.48, r * (a + b) / 2], [r * 0.4, r * b]], 9, (i) => mul(GILT, [0.8, 1.15, 1][i]), { bottom: b < -1 });
      k.rod(PAINT, [[0, -r * 0.28, 0], [0, 0.04, 0]], 0.016, 0.016, { sides: 3, colors: ['#5a4030', '#5a4030'], caps: [false, false] });
      k.turn(CLOTH, [[0.06, -r * 3.15], [0.05, -r * 2.5], [0.016, -r * 2.16]], 6, (i) => mul(RED, [0.85, 1, 1.1][i]), { cap: false });
    }
  }));
}

/** Pennant with a forked tail between two points of a line: soft folds, a pale hem. */
function pennant(k, a, b, drop, color) {
  const c = col(color), P = (u, v) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u) - v * drop, lerp(a[2], b[2], u)];
  if (k.level) { k.face(CLOTH, [P(0, 1), P(0.5, 0.75), P(1, 1), P(1, 0), P(0, 0)], [mul(c, 0.86), mul(c, 0.9), mul(c, 0.86), c, c], [0.1, 0.1, 0.1, 0, 0]); return; }
  const n = 3, V = [0, 0.55, 1].map((v) => Array.from({ length: n + 1 }, (_, i) => { const u = i / n, f = Math.sin(u * TAU * 1.1 + a[0]) * 0.05 * v, q = P(u, v === 1 ? 1 - 0.24 * (1 - Math.abs(u * 2 - 1)) : v); return k.vn([q[0], q[1], q[2] + f], mul(c, lerp(1.05, 0.9, v) + f * 1.6), [-Math.cos(u * TAU * 1.1 + a[0]) * 0.3 * v, 0.15, 1], 0.12 * v); }));
  for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) k.out(CLOTH, [V[j][i], V[j][i + 1], V[j + 1][i + 1], V[j + 1][i]]);
}

/** Medallion on a wall: gilt ring of petals, jade ground, three ears of grain. R: outer radius. */
function medallion(k, at, u, v, R, o, { ground = '#2f5a58', plain = 0 } = {}) {
  const L = k.level, n = k.pick(plain ? 14 : 22, 10, 6), dir = facing(at), P = (a, r) => [u + Math.cos(a) * r, v + Math.sin(a) * r];
  const loop = (r, q, c, z) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, [x, y] = P(a, r); return [x, y, o + q, mul(c, 1 + 0.1 * Math.sin(a)), [Math.cos(a) * z[0], Math.sin(a) * z[0], z[1]]]; });
  if (L) { k.face(PAINT, Array.from({ length: n }, (_, i) => { const [x, y] = P((i / n) * TAU, R); return at(x, y, o + 0.1); }), mix(GILT, ground, 0.45)); return; }
  if (plain) quilt(k, BRASS, at, [loop(R, 0, mul(GILT, 0.8), [1, 0.2]), loop(R * 0.94, 0.16, mul(GILT, 1.15), [0.4, 1]), loop(R * 0.76, 0.13, GILT, [-0.5, 1])], { closed: true });
  else quilt(k, WALL, at, [loop(R * 1.02, 0, BRICK, [1, 0]), loop(R * 1.02, 0.14, mul(BRICK, 1.08), [1, 0.4]), loop(R * 0.92, 0.17, mul(BRICK, 1.12), [0, 1])], { closed: true });
  if (!plain) quilt(k, BRASS, at, [loop(R * 0.92, 0.16, mul(GILT, 0.8), [0.8, 0.6]), loop(R * 0.86, 0.21, mul(GILT, 1.15), [0.3, 1]), loop(R * 0.78, 0.2, GILT, [-0.4, 1]), loop(R * 0.74, 0.13, mul(GILT, 0.7), [-1, 0.3])], { closed: true });
  k.out(PAINT, Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, [x, y] = P(a, R * 0.75); return k.vn(at(x, y, o + 0.135), mul(ground, 1 + 0.22 * Math.sin(a)), dir(0, 0, 1)); }), false);
  if (!plain) for (let i = 0; i < 15; i++) { const a = (i / 15) * TAU, d = 0.13, q = [P(a - d, R * 0.7), P(a - d * 0.7, R * 0.6), P(a, R * 0.54), P(a + d * 0.7, R * 0.6), P(a + d, R * 0.7)]; k.face(PAINT, q.map(([x, y]) => at(x, y, o + 0.14)), mul('#3f7a74', 1)); } // petals of paint round the ground
  for (const [x, bow, q] of plain ? [[0, 0, 1.15]] : [[-0.2, -0.95, 0.86], [0.2, 0.95, 0.86], [0, 0, 1.12]]) paintedEar(k, BRASS, (a, b, e) => at(u + a, v - R * 0.6 + b, o + 0.145 + e), x * R * 0.6, 0, q * R * 1.12, bow, '#ffd873', { pairs: 3, stem: 0.36 });
}

define('town.hallRoof', {
  close: 2.4,
  description: 'Open roof of the trial hall (30 x 24 m, 9 m high), ridge along X: red lacquered posts with bracket clusters, bent timber arches with painted bands, two sweeping slopes of golden glazed tiles with lifted corners over a honey-coloured ceiling, a wide opening over the middle so that the sun reaches the floor, a gable with a grain medallion over the entrance side (+Z), paper lanterns, pennants, sacks and baskets at the outer posts.',
  radius: 15, params: { w: 30, d: 24, h: 9 },
  anchors: (p) => ({ glow: [...[-1, 1].flatMap((s) => [-1, 0, 1].map((i) => [i * p.w * 0.3, p.h - 2.05, s * p.d * 0.31, 1.7, 0.7])), ...[-2, -1, 1, 2].map((i) => [i * p.w * 0.192, p.h - 3.75, p.d / 2 - 0.7, 1.2, 0.5])] }),
  build(k, p) {
    const { w, d, h } = p, L = k.level, z0 = d / 2 - 0.7, open = 7, frames = 6, eave = h - 2.3, X = w / 2 + 0.7, out = d / 2 + 0.75;
    const lift = (x) => 0.75 * Math.abs(x / X) ** 5, Y = (z, x = 0) => eave + (h - eave) * (1 - (Math.abs(z) / (d / 2)) ** 2) + lift(x) * smoothstep(open * 0.6, out, Math.abs(z)) + 0.35 * Math.max(0, Math.abs(z) - d / 2 + 0.6) ** 2, xs = Array.from({ length: frames }, (_, i) => lerp(-w / 2 + 0.6, w / 2 - 0.6, i / (frames - 1)));
    for (const x of xs) {
      const n = k.pick(8, 4, 2), at = (z, y, o) => [x + o, Y(z) - 0.36 + y, z];
      // The arch: one bent timber with round edges, painted bands where the forces meet.
      const half = 0.15, high = 0.27, prof = L ? [[-half, -high], [half, -high], [half, high], [-half, high]] : [[-half + 0.06, -high], [half - 0.06, -high], [half, -high + 0.07], [half, high], [-half, high], [-half, -high + 0.07]];
      const cuts = Array.from({ length: n + 1 }, (_, i) => lerp(-z0 - 0.55, z0 + 0.55, i / n));
      loft(k, WOOD, cuts.map((z) => prof.map(([o, y]) => at(z, y, o))), (i, j) => mul(mix(OAK[0], OAK[1], clamp(0.62 + prof[j][1] * 1.3)), 1.05), { smooth: true });
      for (const s of [-1, 1]) lacquerPost(k, x, s * z0, 0, eave - 0.95);
      if (L > 1) continue;
      const bandAt = (za, zb, c, e = 0.014) => { for (const q of [-1, 1]) { const f = [at(za, -high + 0.05, q * (half + e)), at(zb, -high + 0.05, q * (half + e)), at(zb, high - 0.02, q * (half + e)), at(za, high - 0.02, q * (half + e))]; k.face(PAINT, q < 0 ? f : f.reverse(), mul(c, 1)); } const g = [at(za, -high - e, -half), at(zb, -high - e, -half), at(zb, -high - e, half), at(za, -high - e, half)]; k.face(PAINT, g.reverse(), mul(c, 0.9)); };
      for (const s of [-1, 1]) for (const [a, b, c] of L ? [[5.2, 6.7, JADE]] : [[4.95, 5.2, GILT], [5.2, 6.7, JADE], [6.7, 6.95, GILT]]) bandAt(Math.min(s * a, s * b), Math.max(s * a, s * b), c);
      if (!L) { bandAt(-0.95, 0.95, RED); for (const s of [-1, 1]) for (const q of [-1, 1]) { const o = q * (half + 0.024), f = Array.from({ length: 8 }, (_, i) => at(s * 5.95 + Math.cos((i / 8) * TAU) * 0.2, Math.sin((i / 8) * TAU) * 0.17, o)); k.face(PAINT, q < 0 ? f : f.reverse(), mul('#ffe0a0', 1)); } }
      for (const s of [-1, 1]) { // brackets on the posts, a curved knee brace inwards
        brackets(k, [x, eave - 0.97, s * z0], 1.12, { r: 0 });
        if (L) { k.beam(WOOD, [x, eave - 2.0, s * z0], [x, Y(z0 - 1.9) - 0.6, s * (z0 - 1.9)], 0.14, 0.2, { colors: OAK, end: null }); continue; }
        const K = (u, v, o) => [x + o, v, s * (z0 - u)];
        carve(k, WOOD, K, [[0.18, eave - 2.5], [0.42, eave - 1.75], [0.95, eave - 1.12], [2.0, Y(z0 - 2.0) - 0.62], [2.3, Y(z0 - 2.3) - 0.6], [1.5, Y(z0 - 1.5) - 0.6], [0.8, eave - 0.86], [0.18, eave - 1.2]], -0.075, 0.075, mix(OAK[0], OAK[1], 0.6), { r: 0, both: true, side: 0.8 });
      }
    }
    // Painted beams from post to post; carved corner pieces under them.
    for (const s of [-1, 1]) {
      const y0 = eave - 0.62, F = (q) => (u, v, o) => [q * u, v, s * z0 + q * o];
      for (const q of [1, -1]) paintedBeam(k, F(q), xs[0] - 0.5, xs[frames - 1] + 0.5, y0, y0 + 0.44, 0, 0.13, 5, { faces: q > 0 ? 'fudlr' : 'f' });
      if (L > 1) continue;
      if (!L) for (let i = 0; i < frames; i++) for (const e of [-1, 1]) { if ((i === 0 && e < 0) || (i === frames - 1 && e > 0)) continue; carve(k, WOOD, (u, v, o) => [xs[i] + e * u, v, s * z0 + o], [[0.18, y0], [1.35, y0], [1.02, y0 - 0.16], [0.84, y0 - 0.3], [0.52, y0 - 0.32], [0.18, y0 - 0.6]], -0.05, 0.05, JADE, { r: 0, both: true, side: 0.75, top: 1.1 }); }
      k.beam(WOOD, [-X + 0.4, Y(open + 0.2) - 0.02, s * (open + 0.2)], [X - 0.4, Y(open + 0.2) - 0.02, s * (open + 0.2)], 0.2, 0.26, { colors: OAK, tone: 0.9 });
      k.beam(WOOD, [-X + 0.4, Y((open + z0) / 2) - 0.14, s * (open + z0) / 2], [X - 0.4, Y((open + z0) / 2) - 0.14, s * (open + z0) / 2], 0.16, 0.18, { colors: OAK, tone: 0.9 });
    }
    // Golden slopes over a ceiling of honey-coloured boards.
    for (const s of [-1, 1]) {
      const P = (u, t, up = 0) => { const x = lerp(-X, X, u), z = lerp(open - 0.15, out, t); return [x, Y(z, x) + 0.1 + up, s * z]; };
      slope(k, P, [1, 0, 0], { colors: GOLD, rolls: 34, r: 0.14, nu: 10, nv: 2, seg: 1, soffit: L ? '#f0a468' : null, board: BRICK, thick: 0.2, lap: 0.05 });
      if (!L) for (let b = 0; b < 5; b++) for (let j = 0; j < 6; j++) { // boards between the arches, no two alike
        const u = (i) => clamp((i === 0 ? -X : i === 5 ? X : xs[i]) / (2 * X) + 0.5), a = u(b), c = u(b + 1), t0 = j / 6, t1 = (j + 1) / 6, y = -0.14, q = mul(mix('#ffa264', '#ffbf8a', ((b * 3 + j * 5) % 7) / 6), 1.08), f = [P(a, t0, y), P(c, t0, y), P(c, t1, y), P(a, t1, y)], v = f.map((e) => k.vn(e, q, [0, -1, 0]));
        for (const e of v) e.open = 0.85; k.out(WOOD, v, false);
      }
      if (!L) for (let i = 0; i < 26; i++) { const a = P((i + 0.5) / 26, 0.995, -0.29); k.box(PAINT, [a[0], a[1], a[2] - s * 0.45], [0.17, 0.17, 0.9], i % 2 ? '#f3b45e' : RED, { faces: s > 0 ? 'xXyZ' : 'xXyz', r: 0 }); } // painted ends of the rafters
      // Rolled curb at the opening and a gilt line along the eaves.
      const N = k.pick(8, 4, 1), rail = (t, y, r, c) => { for (let i = 0; i < N; i++) k.beam(PAINT, P(i / N, t, y), P((i + 1) / N, t, y), r[0], r[1], { colors: c, end: !L && (i === 0 || i === N - 1) ? c[1] : null, r: 0 }); };
      rail(0, 0.07, [0.34, 0.3], [mul(BRICK, 0.92), mul(BRICK, 1.12)]);
      if (L < 2) rail(1, -0.24, [0.1, 0.12], [mul(GILT, 0.9), mul(GILT, 1.1)]);
      // Boards along the verges, their feet curling up.
      if (L < 2) for (const e of [0, 1]) { const n = k.pick(5, 2), V = Array.from({ length: n + 1 }, (_, i) => { const t = lerp(-0.02, 1.03, i / n), a = P(e, t); return [[a[0] + (e ? 0.05 : -0.05), a[1] - 0.34 + t * 0.06, a[2]], [a[0] + (e ? 0.05 : -0.05), a[1] + 0.13, a[2]], [a[0] - (e ? 0.12 : -0.12), a[1] + 0.13, a[2]]]; }); for (let i = 0; i < n; i++) { k.out(PAINT, [V[i][0], V[i][1], V[i + 1][1], V[i + 1][0]].map((q, j) => k.vn(q, mul(BRICK, j === 1 || j === 2 ? 1.1 : 0.88), [e ? 1 : -1, 0, 0])), false); k.out(PAINT, [V[i][1], V[i][2], V[i + 1][2], V[i + 1][1]].map((q) => k.vn(q, mul(BRICK, 1.2), [0, 1, 0])), false); } }
    }
    // Gable over the way in: a small golden roof across the big one, the medallion of the hall in it.
    const gx = 3.7, gy = Y(d / 2) + 0.12, top = gy + 2.35, zf = out + 0.35, zb = open + 1.2, G = (u, v, o) => [u, v, zf - 0.24 + o]; // it stands before the ends of the tiles
    for (const s of [-1, 1]) slope(k, (u, t, up = 0) => [s * t * gx, top - (top - gy) * (t * 1.28 - 0.28 * t * t) + 0.3 * t ** 4 + up, lerp(zf, zb, u)], [0, 0, 1], { colors: GOLD, rolls: 9, r: 0.12, nu: 2, nv: 2, soffit: '#f0a468', board: BRICK, thick: 0.16, drip: false });
    ridge(k, [[0, top + 0.1, zf + 0.12], [0, top + 0.1, zb]], 0.17, [mul(BRICK, 0.9), mul(BRICK, 1.15)], { sides: 9 });
    const field = Array.from({ length: 9 }, (_, i) => { const t = (i / 8) * 2 - 1, a = Math.abs(t); return [t * (gx - 0.25), top - 0.2 - (top - gy) * (a * 1.28 - 0.28 * a * a) + 0.1 * a ** 4]; });
    k.face(WALL, [[-gx + 0.3, gy - 0.75], [gx - 0.3, gy - 0.75], ...[...field].reverse()].map(([u, v]) => G(u, v, 0)), mul(BRICK, 0.98)); k.face(WOOD, [[-gx + 0.3, gy - 0.3], [gx - 0.3, gy - 0.3], ...[...field].reverse()].map(([u, v]) => [u, v, zb + 0.15]).reverse(), mul(OAK[1], 0.9));
    if (L < 2) {
      const V = Array.from({ length: 9 }, (_, i) => { const t = (i / 8) * 2 - 1, a = Math.abs(t); return [t * (gx + 0.12), top - (top - gy) * (a * 1.28 - 0.28 * a * a) + 0.3 * a ** 4]; }); // verge board, thicker towards its feet
      carve(k, PAINT, (u, v, o) => [u, v, zf + o], [...V.map(([u, v]) => [u, v + 0.1]).reverse(), ...V.map(([u, v]) => [u * 0.985, v - 0.24 - 0.1 * (Math.abs(u) / gx) ** 3])], -0.08, 0.08, GILT, { r: 0.03, side: 0.8 });
      medallion(k, G, 0, gy + 0.62, 0.92, 0.02);
      paintedBeam(k, G, -gx + 0.2, gx - 0.2, gy - 0.62, gy - 0.2, 0, 0.16, 3, { blossom: 0 });
      if (!L) for (const s of [-1, 1]) carve(k, PAINT, G, Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * TAU, q = 1 + 0.17 * Math.sin(a * 5 + 0.6), c = Math.cos(a), h = Math.sin(a); return [s * (1.86 + c * 0.82 * q - h * 0.1), gy + 0.3 + (h > 0 ? h * 0.42 * q * (1 - c * 0.45) : h * 0.24)]; }), 0, 0.07, '#f0b04e', { r: 0.03, top: 1.18 }); // clouds of carved wood
    }
    if (L > 1) return;
    // A pair of brass lines let into the ground from post to post: they frame the round floor.
    if (!L) for (const s of [-1, 1]) for (const q of [-0.34, 0.34]) { const lay = (a, b, c, d) => k.face(BRASS, [[a, 0.046, d], [b, 0.046, d], [b, 0.046, c], [a, 0.046, c]], mul('#f0b64c', 1)), x = xs[0] + q, z = s * z0 + q; lay(-Math.abs(xs[0]) - 0.34, Math.abs(xs[0]) + 0.34, z - 0.035, z + 0.035); lay(s * x - 0.035, s * x + 0.035, -z0, z0); }
    for (const s of [-1, 1]) for (const i of [-1, 0, 1]) { // lamps
      const at = [i * w * 0.3, h - 1.75, s * d * 0.31];
      k.at(at, {}, () => {
        k.turn(PAINT, L ? [[0.4, -0.3], [0.14, 0], [0.05, 0.08]] : [[0.47, -0.3], [0.34, -0.08], [0.09, 0.06], [0.05, 0.16]], k.pick(11, 5), (i) => mul(JADE, L ? 1 : [1.3, 1.08, 0.95, 0.9][i]), { cap: false });
        k.ball(GLASS, [0, -0.46, 0], [0.5, 0.32, 0.5], '#fff0c0', { sides: 7, rows: 2, dark: 0.96, light: 1 });
        if (!L) k.rod(METAL, [[0, 0.1, 0], [0, Y(at[2]) - at[1] - 0.05, 0]], 0.022, 0.022, { sides: 3, colors: [CHARCOAL, CHARCOAL], caps: [false, false] });
      });
    }
    for (let i = 0; i < 5; i++) if (i !== 2) for (const s of [1]) paperLantern(k, [(xs[i] + xs[i + 1]) / 2, eave - 0.62, s * z0], 0.4);
    const cs = ['#7cc566', '#ff9150', '#ffc94e', '#fff3d6', '#62b4e2']; // pennants of the five elements across the opening
    for (const s of [-1, 1]) {
      const n = k.pick(15, 10), a = -w / 2 + 1.2, b = w / 2 - 1.2, q = (t) => [lerp(a, b, t), Y(open) - 0.62 - 0.42 * Math.abs(Math.sin(t * Math.PI * 5)), s * open];
      for (let i = 0; i < n; i++) pennant(k, q((i + 0.16) / n), q((i + 0.84) / n), 0.7, cs[i % 5]);
      if (!L) k.rod(CANVAS, Array.from({ length: 11 }, (_, i) => q(i / 10)), 0.014, 0.014, { sides: 3, colors: ['#efe9da', '#ffffff'], caps: [false, false] });
    }
    // Harvest at the feet of the outer posts.
    for (const [i, s, e] of [[0, 1, 1], [5, 1, -1], [0, -1, 1], [5, -1, -1]]) {
      const x = xs[i], z = s * z0;
      sack(k, [x + e * 0.62, 0, z - s * 0.05], { ry: 0.3 * e, open: s > 0 ? 1 : 0 }); if (s > 0) sack(k, [x + e * 0.2, 0, z - s * 0.66], { ry: 1.2, color: '#d9ad6c', s: 0.95 });
      if (s > 0) { sack(k, [x + e * 1.05, 0, z - s * 0.5], { ry: -0.4 * e, color: '#ead0a0', s: 0.9 }); basket(k, [x - e * 0.38, 0.28, z - s * 0.24], 0.42, { rx: 1.25 * s, ry: -0.5 * e }); }
    }
  },
});

/** Round-headed stud on a wall frame. */
function stud(k, desc, at, u, v, o, r, color) {
  const n = 6, z = at(0, 0, 0), dir = (a, b, c) => { const q = at(a, b, c); return [q[0] - z[0], q[1] - z[1], q[2] - z[2]]; }, tip = k.vn(at(u, v, o + r * 0.6), mul(color, 1.25), dir(0, 0, 1)), m = k.mesh(desc);
  const rim = Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, x = Math.cos(a), y = Math.sin(a); return k.vn(at(u + x * r, v + y * r, o), mul(color, 0.8 + 0.2 * y), dir(x, y, 0.5)); });
  for (let i = 0; i < n; i++) m.addFace([rim[i], rim[(i + 1) % n], tip], { smooth: true });
}

/** Ear of grain painted on a surface: at(u, v, o); foot at (u, v), height h, bowed to the side `bow`. */
function paintedEar(k, desc, at, u, v, h, bow, color, { stem = 0.35, pairs = 5, o = 0, leaf = null } = {}) {
  const c = col(color), S = (t) => [u + bow * h * 0.22 * t * t, v + h * t], T = (t) => { const a = S(t - 0.02), b = S(t + 0.02), l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const w = h * 0.011, m = k.pick(5, 2, 1);
  for (let i = 0; i < m; i++) { const a = S(i / m), b = S((i + 1) / m); k.face(desc, [at(a[0] - w, a[1], o), at(a[0] + w, a[1], o), at(b[0] + w, b[1], o), at(b[0] - w, b[1], o)], mul(c, 0.82)); }
  const grain = (b, a, l, q, dark) => { const D = [Math.sin(a), Math.cos(a)], N = [D[1], -D[0]], P = (x, y, e = 0) => at(b[0] + D[0] * x * l + N[0] * y * q, b[1] + D[1] * x * l + N[1] * y * q, o + 0.012 + e); k.face(desc, k.level ? [P(0, 0), P(0.5, 1), P(1, 0), P(0.5, -1)] : [P(0, 0), P(0.3, 0.85), P(0.6, 1), P(1, 0), P(0.6, -1), P(0.3, -0.85)], k.level ? mul(c, dark) : [0.8, 0.92, 1, 1.12, 1, 0.92].map((e) => mul(c, e * dark))); if (!k.level) k.face(desc, [P(0.9, 0.12), P(1.75, 0), P(0.9, -0.12)], mul(c, 0.95)); };
  const l = (h * (1 - stem)) / (pairs + 0.6) * 1.5, q = l * 0.27, step = k.level ? 2 : 1;
  for (let i = 0; i < pairs; i += step) { const t = stem + (1 - stem) * (i / pairs), b = S(t), d = T(t), a = Math.atan2(d[0], d[1]); for (const s of [-1, 1]) grain(b, a + s * 0.52, l * step, q * step, s > 0 ? 1.04 : 0.94); }
  grain(S(0.97), Math.atan2(...T(1)), l, q, 1.1);
  if (leaf && !k.level) for (const s of [-1, 1]) { // bowed blades, wide in the middle, their tips hanging
    const b = S(stem * (s > 0 ? 0.2 : 0.5)), r = h * 0.17, M = [[0, 0, 0.03], [0.2, 0.6, 0.13], [0.52, 1.12, 0.16], [0.95, 1.42, 0.12], [1.35, 1.36, 0]];
    for (let i = 0; i < 4; i++) { const [x0, y0, w0] = M[i], [x1, y1, w1] = M[i + 1], P = (x, y) => at(b[0] + s * x * r, b[1] + y * r, o + 0.006), f = [P(x0 + w0, y0 - w0 * 0.6), P(x1 + w1, y1 - w1 * 0.6), P(x1 - w1, y1 + w1 * 0.6), P(x0 - w0, y0 + w0 * 0.6)]; if (!w1) f.splice(2, 1); k.face(desc, s > 0 ? f : f.reverse(), mul(leaf, (s > 0 ? 1.02 : 0.92) * (1 + i * 0.05))); }
  }
}

define('town.silo', {
  close: 6,
  description: 'Grain silo (radius 5.5 m, 17 m high): warm round tower on laid stone with riveted hoops, a big painted picture round its foot (sun, hills, ripe grain, swallows), a jade and gilt frieze on corbels, a sweeping hat of golden tiles with a lit lantern room and a second small hat, a gallery with lamps, a caged ladder, an arched door; the word 满仓 painted on three sides (sign layer).',
  radius: 5.8, params: { radius: 5.5, height: 17 },
  signs: (p) => [0, 1, -1].map((i) => ({ id: 'silo', at: [0, p.height * 0.47, 0], ry: i * TAU / 3 - 0.12, w: p.radius * 0.82, h: p.height * 0.52, bend: p.radius + 0.03, glow: 0.75 })),
  anchors: (p) => ({ glow: Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * TAU + 0.3; return [Math.sin(a) * (p.radius + 0.6), p.height * 0.815, Math.cos(a) * (p.radius + 0.6), 1.5, 0.8]; }) }),
  build(k, p) {
    const { radius: R, height: H } = p, L = k.level, n = k.pick(36, 18, 10), top = H * 0.79, Q = (a, r, v) => [Math.sin(a) * r, v, Math.cos(a) * r], skin = (u, v, o = 0) => Q(u / R, R + o, v); // u: metres round the tower
    const paintWall = (a, y) => mul(mix('#ffd0ac', '#ffe6cc', smoothstep(0, 1, y / top) * 0.9 + 0.1 * Math.sin(a * 2 + y * 0.5)), lerp(0.93, 1.02, smoothstep(0, 0.5, y / top)) * (1 - 0.14 * smoothstep(top - 1.3, top, y)));
    const cyl = (desc, prof, c, m = n) => { const V = prof.map(([r, y, t = 1, s = 0]) => Array.from({ length: m }, (_, i) => { const a = (i / m) * TAU; return k.vn(Q(a, r, y), typeof c === 'function' ? mul(c(a, y), t) : mul(c, t), [Math.sin(a) * (1 - Math.abs(s)), s, Math.cos(a) * (1 - Math.abs(s))]); })); for (let i = 0; i + 1 < V.length; i++) for (let j = 0; j < m; j++) { const q = (j + 1) % m; k.out(desc, [V[i][j], V[i][q], V[i + 1][q], V[i + 1][j]]); } };
    cyl(WALL, (L > 1 ? [0.4, top] : L ? [0.4, top * 0.5, top] : [0.4, 3.2, 6, 8.6, 11.2, top - 0.5, top]).map((y) => [R, y]), paintWall);
    // Foot of laid stone.
    if (L) cyl(STONE, [[R + 0.3, -0.8, 0.8], [R + 0.3, 0.72], [R, 0.86, 1.1, 0.6]], '#c9bb9d');
    else {
      cyl(STONE, [[R + 0.26, -0.8], [R + 0.26, 0.355, 1, 0.5], [R + 0.18, 0.36], [R + 0.18, 0.845, 1, 0.5], [R, 0.86]], '#a8977c', 52);
      for (let r = 0; r < 2; r++) for (let i = 0; i < 26; i++) { const w = (TAU * R) / 26, u = (i + (r ? 0.5 : 0)) * w; k.at([0, 0, 0], {}, () => stones(k, skin, u + 0.01, u + w - 0.01, r ? 0.36 : -0.3, r ? 0.86 : 0.36, { size: 9, proud: r ? 0.24 : 0.33, o: r ? 0.16 : 0.24 })); }
    }
    // The painted picture: a sun, three hills, a jade field, ears of grain, swallows. Big calm shapes, each lighter above.
    const hill = (a, q) => [3.3 + 0.75 * Math.sin(a * 3 - 0.6) + 0.2 * Math.sin(a * 6), 2.45 + 0.5 * Math.sin(a * 3 + 1.2) + 0.15 * Math.sin(a * 5), 1.65 + 0.26 * Math.sin(a * 3 + 3) + 0.12 * Math.sin(a * 7)][q];
    const swath = (yLo, yHi, o, lo, hi, m = k.pick(42, 18, 10)) => { for (let i = 0; i < m; i++) { const a = (i / m) * TAU, b = ((i + 1) / m) * TAU, V = (t, v, c) => k.vn(Q(t, R + o, v), mul(c, 1), Q(t, 1, 0)); k.out(PAINT, [V(a, yLo(a), lo), V(b, yLo(b), lo), V(b, yHi(b), hi), V(a, yHi(a), hi)]); } };
    for (let s = 0; s < 3; s++) { const m = ((s + 0.5) * TAU / 3 - 0.12) * R, disc = (r, o, c, q = k.pick(10, 7, 4), u = m + 0.35, v = 6.4) => { const V = Array.from({ length: q + 1 }, (_, i) => { const a = (i / q) * Math.PI, x = u - Math.cos(a) * r, h = Math.sin(a) * r; return [1, -1].map((e) => k.vn(skin(x, v + e * h, o), mul(c, 1 + 0.1 * e), Q(x / R, 1, 0))); }); for (let i = 0; i < q; i++) k.out(PAINT, i === 0 ? [V[0][0], V[1][1], V[1][0]] : i === q - 1 ? [V[i][0], V[i][1], V[q][0]] : [V[i][1], V[i + 1][1], V[i + 1][0], V[i][0]]); }; if (!L) disc(1.8, 0.012, '#ffcf8c'); disc(L > 1 ? 1.7 : 1.42, L > 1 ? 0.09 : 0.018, '#f2854a'); }
    if (L > 1) swath(() => 0.86, () => 2.7, 0.03, '#e79a35', '#f3bd4e');
    else {
      swath((a) => 0.86, (a) => hill(a, 0), 0.022, '#ffc470', '#ffe0a0'); swath((a) => 0.86, (a) => hill(a, 1), 0.028, '#78b566', '#a9d67e'); swath((a) => 0.86, (a) => hill(a, 2), 0.034, '#f09a34', '#ffc558');
      for (let s = 0; s < 3; s++) { const m = ((s + 0.5) * TAU / 3 - 0.12) * R; for (const [d, h, bow, v] of k.pick([[-2.1, 3.7, -0.8, 1.35], [-1.05, 5.3, -0.4, 1.1], [0.15, 6.6, 0.2, 1.2], [1.35, 5.0, 0.6, 1.1], [2.3, 3.5, 0.9, 1.35]], [[-1.05, 5.3, -0.4, 1.1], [0.15, 6.6, 0.25, 1.2], [1.35, 5.0, 0.6, 1.1]])) paintedEar(k, PAINT, skin, m + d, v, h, bow, mix('#f7a834', '#e2853a', (d + 2) * 0.12), { pairs: 6, stem: 0.44, o: 0.042, leaf: '#4f9a58' });
        if (!L) for (const [u, v, q] of [[m - 2.3, 7.6, 0.5], [m + 2.2, 8.5, 0.4]]) for (const e of [-1, 1]) k.face(PAINT, [[0, 0], [e * 0.5, 0.42], [e * 1.25, 0.5], [e * 0.62, 0.12], [e * 0.16, -0.16]].map(([x, y]) => skin(u + x * q, v + y * q, 0.02))[e > 0 ? 'slice' : 'reverse'](), mul('#3f6a78', 1)); } // swallows
    }
    // Hoops with round edges and rivets.
    const hoop = (y, h, c, o = 0.09) => { if (L) { cyl(PAINT, [[R + o * 0.7, y], [R + o * 0.7, y + h, 1.05]], c); return; } cyl(PAINT, [[R, y, 0.66, -0.6], [R + o, y + 0.05, 0.92], [R + o, y + h - 0.05, 1.06], [R, y + h, 1.15, 0.7]], c); for (let i = 0; i < 14; i++) stud(k, BRASS, (u, v, e) => Q(((i + 0.5) / 14) * TAU + u / R, R + o + e, y + h / 2 + v), 0, 0, 0, 0.11, '#eebb55'); };
    if (L < 2) hoop(0.88, 0.26, BRICK); hoop(H * 0.7, L > 1 ? 0.4 : 0.26, BRICK);
    // Frieze under the eaves: jade and gilt points, corbels.
    const f0 = H * 0.7 + 0.26, f1 = top - 0.12;
    if (L) cyl(PAINT, [[R + 0.05, f0], [R + 0.05, f1]], JADE);
    else {
      cyl(PAINT, [[R + 0.03, f0, 0.95], [R + 0.03, f1, 0.7]], '#35776d');
      for (let i = 0; i < 28; i++) { const a = (i / 28) * TAU, w = TAU / 56, V = (t, v, c) => k.vn(Q(t, R + 0.05, v), mul(c, 1), Q(t, 1, 0)); k.out(PAINT, [V(a - w * 0.9, f0 + 0.05, GILT), V(a + w * 0.9, f0 + 0.05, GILT), V(a, f0 + 0.8, '#fbd98a')]); }
      for (let i = 0; i < 18; i++) { const a = ((i + 0.5) / 18) * TAU; k.at(Q(a, R + 0.3, top - 0.42), { ry: a }, () => k.box(WOOD, [0, 0, 0], [0.24, 0.36, 0.66], i % 2 ? RED : OAK[1], { faces: 'xXyZ', r: 0 })); }
    }
    // Hat: a wide sweeping cone of golden tiles, a lantern room, a second hat, a gourd.
    const r1 = 2.05, y1 = lerp(top, H, 0.56), y2 = y1 + 0.72, hat = (r0, ya, rb, yb, m, rolls, rr) => {
      const S = (t) => [lerp(r0, rb, t), lerp(ya, yb, t) - (yb - ya) * 0.42 * 4 * t * (1 - t) * 0.42], rows = L > 1 ? [0, 1] : L ? [0, 0.45, 1] : [0, 0.28, 0.6, 1];
      const V = rows.map((t) => Array.from({ length: m }, (_, i) => { const a = (i / m) * TAU, [r, y] = S(t), [r9, y9] = S(Math.min(1, t + 0.05)), [r8, y8] = S(Math.max(0, t - 0.05)), dr = r8 - r9, dy = y9 - y8; return k.vn(Q(a, r, y), mul(mix(GOLD[0], GOLD[1], L ? 0.72 : 0.35 + 0.15 * Math.sin(a * 5)), 1.08 - 0.12 * t), [Math.sin(a) * dy, dr, Math.cos(a) * dy]); }));
      for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < m; j++) { const q = (j + 1) % m; k.out(CLAY, [V[i][j], V[i][q], V[i + 1][q], V[i + 1][j]]); }
      if (L < 2) cyl(PAINT, L ? [[r0 - 0.35, ya - 0.34, 0.7], [r0, ya, 1]] : [[r0 - 0.5, ya - 0.3, 0.62, -0.8], [r0 - 0.06, ya - 0.24, 0.85, -0.3], [r0 + 0.02, ya - 0.06, 1.05], [r0 - 0.04, ya + 0.02, 1.2, 0.7]], BRICK, m);
      if (!L) for (let i = 0; i < rolls; i++) { const a = (i / rolls) * TAU, c = mul(GOLD[1], i % 3 === 1 ? 0.93 : 1.04); tileRun(k, [-0.012, 0.4, 0.98].map((t) => { const [r, y] = S(t); return Q(a, r, y + 0.02); }), [Math.cos(a), 0, -Math.sin(a)], rr, c, { disc: 1 }); }
    };
    hat(R + 1.15, top + 0.06, r1, y1, n, 30, 0.15);
    if (L < 2) { cyl(PAINT, [[r1, y1 - 0.1, 0.9], [r1, y2, 1]], CREAM, k.pick(18, 9)); for (let i = 0; i < k.pick(9, 5); i++) { const a = ((i + 0.5) / k.pick(9, 5)) * TAU, c = [mul('#7fb4bf', 1), mul('#d8ecdf', 1)]; k.at(Q(a, r1 + 0.03, y1 + 0.06), { ry: a }, () => { k.face(GLASS, [[-0.4, 0.05, 0], [0.4, 0.05, 0], [0.4, 0.58, 0], [-0.4, 0.58, 0]], [c[0], c[0], c[1], c[1]]); if (!L) { k.box(WOOD, [0, 0.3, 0.01], [0.06, 0.6, 0.06], BRICK, { faces: 'xXZ', r: 0 }); k.box(WOOD, [0.62, 0.3, -0.02], [0.2, 0.66, 0.1], RED, { faces: 'xXZ', r: 0 }); } }); } }
    hat(r1 + 0.75, y2 + 0.04, 0.12, H + 0.1, k.pick(18, 9, 6), 16, 0.085);
    k.turn(PAINT, L ? [[0.26, H - 0.1], [0.3, H + 0.3], [0, H + 0.62]] : [[0.3, H - 0.1], [0.34, H], [0.2, H + 0.08], [0.3, H + 0.2], [0.27, H + 0.34], [0.1, H + 0.42], [0.15, H + 0.52], [0.08, H + 0.62], [0, H + 0.7]], k.pick(12, 6, 4), (i) => mul(BRICK, L ? 1.1 : [0.8, 1, 0.8, 1.05, 1.15, 0.85, 1.1, 1.2, 1.2][i]), { cap: false });
    if (L > 1) return;
    // Lamps under the eaves.
    for (let i = 0; i < k.pick(9, 6); i++) { const a = (i / k.pick(9, 6)) * TAU + 0.3; k.ball(GLASS, Q(a, R + 0.62, H * 0.815 - 0.86), [0.38, 0.38, 0.38], '#fff0c0', { sides: 7, rows: 2, dark: 0.96, light: 1 }); if (!L) k.at(Q(a, R + 0.62, H * 0.815 - 0.54), {}, () => k.turn(PAINT, [[0.22, 0], [0.07, 0.12]], 7, mul(JADE, 1.1), { cap: false })); }
    // Arched door in a stone frame, a lamp and a small golden roof over it.
    const D = 0.95;
    k.at(Q(D, R - 0.12, 0), { ry: D }, () => {
      const at = (u, v, o) => [u, v, o], h = { u: 0, w: 1.7, v0: 0.06, v1: 2.35, arch: 0.55, door: 1 };
      if (L) { panel(k, STONE, at, -1.15, 1.15, 0, 2.6, 0, 0.5, '#e8dcc0', 'fulr'); rect(k, PAINT, at, -0.85, 0.85, 0.05, 2.25, 0.51, BRICK); return; }
      pierced(k, STONE, at, -1.2, 1.2, 0, 2.7, () => col('#ecdfc2'), [h], { o: 0.5, deep: 0.26, step: 3 });
      for (const s of [-1, 1]) k.face(STONE, s > 0 ? [at(1.2, 0, 0.5), at(1.2, 0, 0), at(1.2, 2.7, 0), at(1.2, 2.7, 0.5)] : [at(-1.2, 0, 0), at(-1.2, 0, 0.5), at(-1.2, 2.7, 0.5), at(-1.2, 2.7, 0)], mul('#ecdfc2', 0.86));
      rect(k, WALL, at, -0.85, 0.85, 0.06, 2.35, 0.26, '#5a2a1f');
      for (let i = 0; i < 6; i++) { const u0 = lerp(-0.85, 0.85, i / 6), u1 = lerp(-0.85, 0.85, (i + 1) / 6), y = (u) => 1.8 + 0.55 * Math.sqrt(Math.max(0, 1 - (u / 0.85) ** 2)); pillow(k, PAINT, [at(u0 + 0.008, 0.06, 0.27), at(u1 - 0.008, 0.06, 0.27), at(u1 - 0.008, y(u1), 0.27), at(u0 + 0.008, y(u0), 0.27)], mul(BRICK, [1, 0.93, 1.06, 0.97, 1.04, 0.92][i]), [0, 0, 1], 0.3); }
      for (const v of [0.5, 1.6]) panel(k, METAL, at, -0.84, 0.84, v, v + 0.1, 0.27, 0.3, CHARCOAL, 'fud', 0); k.ball(BRASS, [0.1, 1.05, 0.32], [0.12, 0.12, 0.12], '#f0cf7a', { sides: 7 });
      for (const s of [-1, 1]) k.beam(WOOD, [s * 1.05, 2.35, 0.45], [s * 1.05, 2.85, 1.15], 0.1, 0.12, { colors: OAK, end: null });
      slope(k, (u, t, up = 0) => [lerp(-1.45, 1.45, u), 3.3 - 0.5 * t + up, 0.35 + t * 1.0], [1, 0, 0], { colors: GOLD, rolls: 7, r: 0.09, nu: 1, nv: 2, seg: 1, thick: 0.1, drip: false });
    });
    // Ladder with a cage up to the eaves.
    const a = 2.05, C = (s, r, v) => [Math.sin(a) * (R + r) + Math.cos(a) * s, v, Math.cos(a) * (R + r) - Math.sin(a) * s], iron = [mul('#c8872f', 1), GRAIN];
    for (const s of [-0.26, 0.26]) k.beam(METAL, C(s, 0.36, 0.5), C(s, 0.36, top - 0.35), 0.08, 0.08, { colors: iron, end: null, r: 0 });
    if (!L) { for (let i = 0; i < 20; i++) { const v = 0.8 + i * 0.6; k.beam(METAL, C(0.26, 0.36, v), C(-0.26, 0.36, v), 0.055, 0.055, { colors: iron, end: null, back: false }); } for (let i = 0; i < 6; i++) { const v = 3.2 + i * 1.65; k.rod(METAL, [[-0.28, 0.36], [-0.42, 0.72], [0, 1.05], [0.42, 0.72], [0.28, 0.36]].map(([s, r]) => C(s, r, v)), 0.03, 0.03, { sides: 3, colors: iron, caps: [false, false] }); } for (const s of [-0.42, 0, 0.42]) k.beam(METAL, C(s, s ? 0.72 : 1.05, 3.2), C(s, s ? 0.72 : 1.05, 11.45), 0.04, 0.03, { colors: iron, end: null, r: 0 }); }
  },
});
/** Round stone drum beside the door, on a stepped foot. */
function drumStone(k, p) {
  k.at(p, {}, () => {
    k.box(STONE, [0, 0.12, 0], [0.42, 0.24, 0.72], '#c4bba9', { faces: 'xXYzZ' }); k.box(STONE, [0, 0.29, 0], [0.34, 0.12, 0.56], '#d3cab8', { faces: 'xXYzZ' });
    k.at([0, 0.68, 0], { rz: Math.PI / 2 }, () => { k.turn(STONE, [[0, -0.19], [0.22, -0.18], [0.37, -0.08], [0.37, 0.08], [0.22, 0.18], [0, 0.19]], 13, (i) => mul('#e6d6b4', [1.05, 0.86, 1.04, 1.04, 0.86, 1.05][i]), { cap: false }); });
  });
}

/** Board of the hall: dark jade ground in a carved gilt frame, cloud scrolls at the corners. w x h: free field for the sign. */
function signBoard(k, at, w, h, o0, o1) {
  const L = k.level, x = w / 2, y = h / 2;
  panel(k, GLAZE, at, -x - 0.2, x + 0.2, -y - 0.2, y + 0.2, o0, o1, '#2c4a4a', L > 1 ? 'fud' : 'fudlr', 0.04);
  if (L > 1) return;
  frame(k, BRASS, at, -x, x, -y, y, 0.13, o1 - 0.02, o1 + 0.09, GILT, { inner: o1 + 0.004, bevel: 0.04 });
  if (L) return;
  frame(k, GLAZE, at, -x - 0.16, x + 0.16, -y - 0.16, y + 0.16, 0.12, o0, o1 + 0.05, BRICK, { inner: o1, bevel: 0.04 });
  const r = Math.min(0.62, h * 0.42), curl = [[-0.16, -0.16], [0.86, -0.16], [1, -0.02], [0.88, 0.14], [0.62, 0.1], [0.52, 0.24], [0.3, 0.3], [0.24, 0.52], [0.1, 0.62], [0.14, 0.88], [-0.02, 1], [-0.16, 0.86]]; // curling fittings on the corners
  for (const s of [-1, 1]) for (const t of [-1, 1]) carve(k, BRASS, at, curl.map(([u, v]) => [s * (x + 0.06 - u * r), t * (y + 0.06 - v * r)]), o1 + 0.03, o1 + 0.12, GILT, { r: 0.03, top: 1.15 });
}

/** Urn on a cornice: a chubby grain jar with a lid. */
function urn(k, p, s = 1) {
  if (k.level > 1) return;
  k.at(p, { s }, () => k.turn(CLAY, k.level ? [[0.16, 0], [0.3, 0.3], [0.1, 0.62]] : [[0.13, 0], [0.3, 0.24], [0.28, 0.44], [0.19, 0.53], [0.24, 0.58], [0, 0.78]], k.pick(6, 5), (i) => mul('#dc7a55', k.level ? 1 : [0.75, 0.98, 1.08, 0.95, 1.15, 1.15][i]), { cap: false }));
}

define('town.hallFront', {
  close: 6.5,
  description: 'Front of the old granary behind the trial floor (26 x 5 m, 8 m high), towards +Z: a stepped gable with a grain medallion over a deep door with brass studs, open arcades with sacks, drying maize and lit windows to both sides, brick red pilasters, painted beams, grey-blue tiled roof; at the back shuttered windows, bare bricks, a hoist. A covered bridge with lit windows joins the two silos behind it and carries the head house, a square tower with medallions, a lantern room and two golden tent roofs, 24 m high (span: distance of their axes, back: metres behind the middle, silo: their radius). The glazed board above the door carries the name of the hall (sign layer).',
  radius: 13, params: { w: 26, d: 5, h: 4.9, span: 22, back: 11, silo: 5.5 },
  signs: (p) => [{ id: 'hall-big', at: [0, 4.62, p.d / 2 + 0.94], w: 6.6, h: 1.5, glow: 0.9 }, { id: 'motto-l', at: [-3.35, 1.95, p.d / 2 + 0.36], w: 0.62, h: 3.1, glow: 0 }, { id: 'motto-r', at: [3.35, 1.95, p.d / 2 + 0.36], w: 0.62, h: 3.1, glow: 0 }],
  anchors: (p) => ({ glow: [[-4.4, 3.3, p.d / 2 + 0.6, 1.3, 0.8], [4.4, 3.3, p.d / 2 + 0.6, 1.3, 0.8], ...[-1, 1].map((s) => [s * 8.65, 3.1, p.d / 2 - 0.75, 1.5, 0.6])] }),
  build(k, p) {
    const { w, d, h } = p, L = k.level, r = L > 1 ? 0 : 0.14, W = walls(w, d), F = W.front, e = w / 2, z = d / 2, ochre = washed('#ffcf9e', { top: h, seed: 4 }), mid = 4.55;
    // Arcades: a wall 0.4 m thick with round arches, a warm lit room of 1.3 m behind it.
    const arches = [6.72, 10.58].map((u, i) => ({ u, w: 2.85, v0: i ? 0.95 : 0.12, v1: 3.72, arch: 1.12, door: i ? 0 : 1, deep: 0.42 }));
    for (const s of [-1, 1]) {
      const Fs = (u, v, o) => F(s * u, v, o), A = arches.map((a) => ({ ...a, u: a.u * s }));
      pierced(k, WALL, F, s > 0 ? mid : -e + r, s > 0 ? e - r : -mid, -0.6, h, ochre, A, { step: 2, r: 0.07 });
      if (L) { for (const a of A) k.face(PAINT, [[-1, a.v0], [1, a.v0], [1, 2.9], [0.6, 3.5], [0, 3.72], [-0.6, 3.5], [-1, 2.9]].map(([x, v]) => F(a.u + x * 1.42, v, 0.02)), [0.62, 0.62, 0.8, 0.86, 0.9, 0.86, 0.8].map((t) => mul('#a8683c', t))); }
      else {
        const o = -1.62, X = [mid + 0.35, e - 0.4], R = (u, v, q) => F(s * u, v, q); // back wall, floor, ceiling, ends
        const face = (pts, cs, desc = WALL) => { const v = pts.map((q, i) => { const x = k.vert(R(...q), mul(cs[i], 1)); x.open = 1; return x; }); k.mesh(desc).addFace(s > 0 ? v : v.reverse()); };
        const warm = (u, v, q) => mix('#e2743a', '#ffeeb0', 1 / (1 + 0.3 * ((u - 8.65) ** 2 + (v - 2.7) ** 2 + (q + 0.8) ** 2))), glow = (pts) => face(pts, pts.map((e) => mul(warm(...e), 1.12)), GLASS), N = 5; // the light of the lamp, painted
        for (let i = 0; i < N; i++) { const a = lerp(X[0], X[1], i / N), b = lerp(X[0], X[1], (i + 1) / N); face([[a, 0.12, o], [b, 0.12, o], [b, 1.3, o], [a, 1.3, o]], [mul(BRICK, 0.92), mul(BRICK, 0.92), BRICK, BRICK]); for (const [c, d] of [[1.3, 2.6], [2.6, 4]]) glow([[a, c, o], [b, c, o], [b, d, o], [a, d, o]]); }
        face([[X[0], 0.12, -0.3], [X[1], 0.12, -0.3], [X[1], 0.12, o], [X[0], 0.12, o]], ['#dcb98a', '#dcb98a', '#c69a68', '#c69a68']); face([[X[0], 4, o], [X[1], 4, o], [X[1], 4, -0.3], [X[0], 4, -0.3]], ['#a8683c', '#a8683c', '#c98a52', '#c98a52']);
        for (const pts of [[[X[0], 0.12, -0.3], [X[0], 0.12, o], [X[0], 4, o], [X[0], 4, -0.3]], [[X[1], 0.12, o], [X[1], 0.12, -0.3], [X[1], 4, -0.3], [X[1], 4, o]]]) face(pts, pts.map((e) => mul(warm(...e), 1.1)));
        panel(k, PAINT, Fs, X[0], X[1], 1.28, 1.36, o, o + 0.05, CREAM, 'f', 0);
        const B = (u, v, q) => F(u, v, q + o + 0.1), win = { u: s * 6.9, w: 1.5, v0: 1.62, v1: 3.1 };
        sash(k, B, win, { deep: 0.08, bars: [1, 1], tone: BRICK, inside: 'jars', sill: '#f3dfb8', glass: ['#8a4618', '#c98432'], lit: 1 });
        if (s > 0) sash(k, B, { u: s * 10.6, w: 1.7, v0: 1.62, v1: 3.1 }, { deep: 0.08, bars: [1, 1], tone: BRICK, inside: 'lamp', sill: '#f3dfb8', glass: ['#8a4618', '#c98432'], lit: 1 });
        if (s < 0) for (const v of [1.9, 2.6]) { panel(k, WOOD, R, 9.6, 11.6, v - 0.06, v, o, o + 0.3, OAK[1], 'fu', 0); for (let i = 0; i < 3; i++) k.at(R(9.95 + i * 0.62, v, o + 0.17), { s: [1.1, 0.9, 1.2, 1][(i + (v > 2)) % 4] }, () => k.turn(CLAY, [[0.1, 0], [0.16, 0.16], [0.09, 0.32], [0.12, 0.36]], 6, (j) => mul(['#d98a5c', '#efd9a4', '#4f9a8c', '#c9604a'][(i * 3 + (v > 2)) % 4], [0.8, 1, 1.05, 1.15][j]))); } // jars on shelves
        // Harvest in the arcade: sacks in heaps, maize and chillies on a pole under the arch.
        const S = (u, v, q, t) => sack(k, F(s * u, v, q), t);
        if (s > 0) S(5.75, 0.12, -1.05, { ry: 0.2, s: 1.2 }); S(7.6, 0.12, -0.95, { open: 1, s: 1.25, ry: 0.4 });
        S(s > 0 ? 9.75 : 11.4, 0.12, -0.85, { s: 1.65, ry: 0.5, open: +(s > 0), color: '#e0b478' });
        k.ball(GLOW, F(s * 8.65, 2.95, -0.8), [0.34, 0.34, 0.34], '#ffd486', { sides: 8, dark: 0.96, light: 1 });
        for (const a of arches) { k.rod(WOOD, [F(s * (a.u - 1.45), 3.05, -0.2), F(s * (a.u + 1.45), 3.05, -0.2)], 0.035, 0.035, { sides: 5, colors: OAK, caps: [false, false] }); for (const [x, l, q] of a.u > 8 ? [[-0.9, 0.9, s > 0 ? 'chilli' : 'maize']] : [[0.92, 0.95, 'maize']]) drying(k, F(s * (a.u + x), 3.05, -0.2), l, q); }
      }
      for (const a of A) { voussoirs(k, F, a, BRICK, { wide: 0.3, proud: 0.07 }); if (!L) for (const q of [-1, 1]) { const m = a.u + q * (a.w / 2 + 0.17); panel(k, STONE, F, m - 0.2, m + 0.2, a.v1 - a.arch - 0.24, a.v1 - a.arch, -0.1, 0.13, CREAM, 'fudlr', 0.04); } } // the ring stands on two blocks
      if (L < 2) { const a = A[1]; panel(k, STONE, F, a.u - a.w / 2 - 0.16, a.u + a.w / 2 + 0.16, a.v0 - 0.16, a.v0 + 0.02, -0.4, 0.17, '#f0e2c4', 'fudlr', 0.04); }
      // Foot of laid stone, pilasters with capitals, the painted beam under the eaves.
      for (const [a, b] of [[mid, 5.24], [8.2, e - 0.06]]) stones(k, F, s > 0 ? a : -b, s > 0 ? b : -a, -0.4, 0.56, { rows: 2, size: 1.5, proud: 0.1 });
      for (const u of [8.66, e - 0.42]) {
        if (L > 1) { rect(k, WALL, F, s * u - 0.32, s * u + 0.32, 0.4, h - 0.7, 0.13, BRICK); continue; }
        panel(k, WALL, F, s * u - 0.33, s * u + 0.33, 0.5, h - 0.62, 0, 0.18, BRICK, 'flr', 0.06);
        if (L) continue;
        panel(k, STONE, F, s * u - 0.42, s * u + 0.42, 0.44, 0.7, 0, 0.27, '#efe0c0', 'fulr', 0.05); panel(k, WALL, F, s * u - 0.4, s * u + 0.4, 3.62, 3.8, 0, 0.25, CREAM, 'fdlr', 0.04);
        rect(k, WALL, F, s * u - 0.17, s * u + 0.17, 1.0, 3.3, 0.186, mul(BRICK, 0.86), mul(BRICK, 1.16));
      }
      paintedBeam(k, F, s > 0 ? mid : -e - 0.05, s > 0 ? e + 0.05 : -mid, h - 0.72, h - 0.26, 0, 0.22, 3);
      if (!L) for (let i = 0; i < 6; i++) { const u = s * lerp(mid + 0.5, e - 0.42, i / 5); k.box(WOOD, F(u, h - 0.17, 0.3), [0.17, 0.2, 0.62], i % 2 ? RED : OAK[1], { faces: 'xXyZ', r: 0 }); } // beam ends under the eaves
      // Side: round corners, a loft door with a hoist, a shuttered window, bricks showing.
      const G = s > 0 ? W.right : W.left, rise = 2.0;
      pierced(k, WALL, G, -z + r, z - r, -0.6, h, ochre, [{ u: 0, w: 1.15, v0: 1.55, v1: 2.95, arch: 0.3 }], { step: 2.2, deep: 0.2 });
      for (const q of [-1, 1]) corner(k, WALL, s * e, q * z, s, q, r, -0.6, h, (v) => ochre(q * 3, v));
      k.face(WALL, [G(-z, h, 0), G(z, h, 0), G(0, h + rise, 0)], [mul('#ffcf9e', 0.92), mul('#ffcf9e', 0.92), mul('#ffdfc0', 1)]);
      if (L < 2) {
        sash(k, G, { u: 0, w: 1.15, v0: 1.55, v1: 2.95, arch: 0.3 }, { deep: 0.2, bars: [1, 2], inside: s > 0 ? 'curtain' : 'jars', shutters: JADE, tone: '#fff0cf' });
        stones(k, G, -z, z, -0.4, 0.56, { rows: 2, size: 1.7, proud: 0.1 }); panel(k, WALL, G, -z, z, 3.55, 3.78, 0, 0.12, BRICK, 'fud', 0.04);
        for (const q of [-1, 1]) panel(k, WALL, G, q * (z - 0.3) - 0.3, q * (z - 0.3) + 0.3, 0.5, h - 0.05, 0, 0.12, BRICK, 'flr', 0.05);
        const y = h - 0.55; // loft door of planks, its beam with a pulley and a sack on the rope
        if (L) rect(k, WOOD, G, -0.45, 0.45, y - 0.2, y + 1.2, 0.05, OAK[0], OAK[1]);
        else {
          frame(k, WOOD, G, -0.42, 0.42, y - 0.15, y + 1.05, 0.12, 0, 0.12, OAK[1], { inner: 0.02, bevel: 0.03 }); for (let i = 0; i < 4; i++) pillow(k, WOOD, [G(-0.42 + i * 0.21 + 0.006, y - 0.15, 0.03), G(-0.21 + i * 0.21 - 0.006, y - 0.15, 0.03), G(-0.21 + i * 0.21 - 0.006, y + 1.05, 0.03), G(-0.42 + i * 0.21 + 0.006, y + 1.05, 0.03)], mul(mix(OAK[0], OAK[1], [0.3, 0.6, 0.2, 0.5][i]), 1), facing(G)(0, 0, 1), 0.3);
          k.beam(WOOD, G(0, h + 1.02, -0.2), G(0, h + 1.02, 1.1), 0.18, 0.22, { colors: OAK, end: '#f0cd95', r: 0.03 }); k.at(G(0, h + 0.76, 0.92), { rz: Math.PI / 2 }, () => k.turn(METAL, [[0.14, -0.05], [0.09, 0], [0.14, 0.05]], 10, CHARCOAL, { bottom: true }));
          k.rod(CLOTH, [G(0, h + 0.7, 1.05), G(0, 3.35, 1.05)], 0.018, 0.018, { sides: 3, colors: ['#c9a468', '#ecd09a'], caps: [false, false] }); sack(k, G(0, 2.68, 1.05), { ry: 0.5, s: 0.95 });
          bare(k, G, s * 1.45, 1.2, 1.1, 0.8, '#f8cda2'); mended(k, G, -s * 1.35, 2.75, 0.8, 0.5, '#ffd6ac'); pipe(k, G, -s * (z - 0.62), 0.05, h, { r: 0.07, color: '#d9a05c' });
          panel(k, METAL, G, -s * 1.3 - 0.2, -s * 1.3 + 0.2, 1.1, 1.62, 0, 0.16, '#a9b8ae', 'fudlr', 0.03);
        }
      }
    }
    // Roof of dark blue-grey tiles.
    const hz = z + 0.95, hx = e + 0.55, top = h + 2.35, RP = (q) => (u, t, up = 0) => { const x = lerp(-hx, hx, u); return [x, top - (top - h + 0.02) * (t * 1.22 - 0.22 * t * t) + 0.34 * Math.abs(x / hx) ** 5 * (0.4 + 0.6 * t) + up, q * t * hz]; }, tiles = { colors: TEAL, r: 0.125, nv: 2, seg: 1, soffit: '#eb9c66', thick: 0.14, moss: 0.4 }, cut = (mid - 0.02) / (2 * hx);
    slope(k, RP(-1), [1, 0, 0], { ...tiles, rolls: 15, r: 0.165, nu: 6, drip: false });
    for (const s of [-1, 1]) slope(k, (u, t, up = 0) => RP(1)(s < 0 ? lerp(0, 0.5 - cut, u) : lerp(0.5 + cut, 1, u), t, up), [1, 0, 0], { ...tiles, rolls: 9, r: 0.135, nu: 3, seg: 2 }); // the gable stands between the two
    k.face(CLAY, [RP(1)(0.5 - cut, 0.5), RP(1)(0.5 + cut, 0.5), RP(1)(0.5 + cut, 0), RP(1)(0.5 - cut, 0)], mul(TEAL[0], 1.1));
    if (L < 2) {
      ridge(k, [0, 0.12, 0.88, 1].map((u) => { const q = RP(1)(u, 0); return [q[0], q[1] + 0.12, 0]; }), 0.17, TEAL, { sides: 7 });
      for (const s of [-1, 1]) for (const q of [1, -1]) { const V = [0, 0.5, 1.02].map((t) => RP(q)(s > 0 ? 1 : 0, t)); for (let i = 0; i < 2; i++) k.beam(WOOD, [V[i][0] + s * 0.06, V[i][1] - 0.1, V[i][2]], [V[i + 1][0] + s * 0.06, V[i + 1][1] - 0.1, V[i + 1][2]], 0.12, 0.36, { colors: [mul(BRICK, 0.95), mul(BRICK, 1.08)], end: i ? BRICK : null, r: 0 }); }
      for (const s of [-1, 1]) { const q = RP(1)(s > 0 ? 1 : 0, 0); if (L) { k.beam(CLAY, [q[0] - s * 0.3, q[1] + 0.2, 0], [q[0] + s * 0.25, q[1] + 0.75, 0], 0.3, 0.36, { colors: TEAL, taper: 0.4 }); continue; } carve(k, CLAY, (u, v, o) => [q[0] + s * u, q[1] + v, o], [[-0.55, 0.02], [0.1, 0.0], [0.2, 0.16], [0.4, 0.34], [0.42, 0.62], [0.3, 0.9], [0.18, 0.66], [-0.02, 0.5], [-0.2, 0.34], [-0.5, 0.26]], -0.13, 0.13, TEAL[0], { r: 0.04, both: true, top: 1.3 }); } // ridge ends like curling leaves
    }
    // Middle: a stepped gable standing out, its door set deep.
    const steps = [[mid, h + 0.95], [3.2, h + 2.05], [1.85, h + 3.05]], door = { u: 0, w: 3.9, v0: 0.08, v1: 3.42, arch: 0, door: 1, deep: 0.5 }, o1 = 0.3, cream = washed('#ffdcae', { top: 20, seed: 9 });
    steps.forEach(([u, v], i) => {
      const v0 = i ? steps[i - 1][1] : -0.4;
      pierced(k, WALL, F, -u, u, v0, v, cream, i ? [] : [door], { o: o1, step: 1.6, r: 0.07 });
      for (const s of [-1, 1]) k.face(WALL, s > 0 ? [F(u, v0, o1), F(u, v0, -0.5), F(u, v, -0.5), F(u, v, o1)] : [F(-u, v0, -0.5), F(-u, v0, o1), F(-u, v, o1), F(-u, v, -0.5)], [0, 1, 2, 3].map(() => mul('#ffdab8', 0.88)));
      k.face(WALL, [F(u, Math.max(v0, h), -0.5), F(-u, Math.max(v0, h), -0.5), F(-u, v, -0.5), F(u, v, -0.5)], mul('#ffdab8', 0.9));
      if (L > 1) { panel(k, WALL, F, -u - 0.14, u + 0.14, v, v + 0.22, -0.6, 0.44, BRICK, 'fu'); return; }
      panel(k, WALL, F, -u - 0.2, u + 0.2, v + 0.02, v + 0.24, -0.62, o1 + 0.24, BRICK, 'fudlr', 0.07);
      if (!L) { panel(k, WALL, F, -u - 0.1, u + 0.1, v - 0.13, v + 0.02, -0.5, o1 + 0.13, CREAM, 'fdlr', 0.04); if (i) for (const s of [-1, 1]) urn(k, F(s * (u - 0.22), v + 0.24, -0.1), 0.86); }
    });
    if (L < 2) for (const s of [-1, 1]) for (const [a, b, y] of [[3.2, mid - 0.32, h + 1.19], [1.85, 3.05, h + 2.29]]) carve(k, WALL, F, [[a - 0.02, y - 0.05], [b, y - 0.05], [b + 0.02, y + 0.14], [b - 0.14, y + 0.26], [b - 0.3, y + 0.2], [lerp(a, b, 0.42), y + 0.3], [a + 0.18, y + 0.52], [a - 0.02, y + 0.78]].map(([u, v]) => [s * u, v]), 0.02, o1 - 0.03, CREAM, { r: 0.05, side: 0.84 }); // scrolls that lead down the steps
    if (!L) for (const s of [-1, 1]) { panel(k, WALL, F, s * (mid - 0.3) - 0.3, s * (mid - 0.3) + 0.3, 0.3, h + 0.82, o1 - 0.02, o1 + 0.12, BRICK, 'flr', 0.06); panel(k, STONE, F, s * (mid - 0.3) - 0.38, s * (mid - 0.3) + 0.38, -0.2, 0.5, o1 - 0.02, o1 + 0.2, '#efe0c0', 'fulr', 0.05); }
    signBoard(k, (u, v, o) => [u, 4.62 + v, z + o], 6.6, 1.5, 0.26, 0.92);
    medallion(k, F, 0, h + 1.78, 0.98, o1, {});
    if (!L) rect(k, WALL, F, -door.w / 2, door.w / 2, 0.06, 3.44, o1 - 0.44, '#21463f');
    // Door: two leaves of planks, bands and studs of brass, round pulls; boards for the mottos on both sides.
    for (const s of [0, 1]) {
      const D = door.w / 2, o = o1 - 0.42, a = s ? 0.02 : -D, b = s ? D : -0.02;
      if (L) { rect(k, PAINT, F, a, b, 0.08, 3.4, L > 1 ? o1 + 0.02 : o1 + 0.015, mul('#2f7a6d', 0.8), '#2f7a6d'); continue; }
      for (let i = 0; i < 4; i++) { const u0 = lerp(a, b, i / 4) + 0.008, u1 = lerp(a, b, (i + 1) / 4) - 0.008; pillow(k, PAINT, [F(u0, 0.08, o), F(u1, 0.08, o), F(u1, 3.42, o), F(u0, 3.42, o)], [0.82, 0.82, 1.1, 1.1].map((q) => mul('#3a9384', q * [1, 0.94, 1.05, 0.97][i])), [0, 0, 1], 0.28); }
      for (const v of [0.45, 1.05, 2.4, 3.0]) { panel(k, BRASS, F, a + 0.05, b - 0.05, v - 0.07, v + 0.07, o, o + 0.035, '#d99f45', 'fud', 0); for (let i = 0; i < 4; i++) stud(k, BRASS, F, lerp(a + 0.25, b - 0.25, i / 3), v, o + 0.035, 0.105, '#ffd471'); }
      const x = s ? a + 0.34 : b - 0.34, ringAt = (R, q) => Array.from({ length: 14 }, (_, i) => F(x + Math.cos((i / 14) * TAU) * R, 1.7 + Math.sin((i / 14) * TAU) * R, q));
      k.face(BRASS, ringAt(0.27, o + 0.03), mul('#c98a36', 1)); k.face(BRASS, ringAt(0.21, o + 0.045), mul('#f0bb58', 1)); k.ball(BRASS, F(x, 1.62, o + 0.05), [0.24, 0.22, 0.16], '#ffd471', { sides: 9 });
      k.rod(BRASS, Array.from({ length: 10 }, (_, i) => F(x + Math.sin((i / 9) * TAU) * 0.17, 1.52 - Math.cos((i / 9) * TAU) * 0.17, o + 0.12)), 0.03, 0.03, { sides: 4, colors: ['#b98435', '#ffe09a'], caps: [false, false] });
    }
    if (L < 2) {
      for (const s of [-1, 1]) {
        panel(k, STONE, F, s < 0 ? -2.36 : 2.0, s < 0 ? -2.0 : 2.36, 0, 3.46, o1 - 0.02, o1 + 0.14, '#f0e2c4', 'flr', 0.05);
        panel(k, PAINT, F, s * 3.35 - 0.4, s * 3.35 + 0.4, 0.28, 3.62, o1 - 0.02, 0.35, mul(BRICK, 0.8), 'fudlr', 0.02);
        if (!L) frame(k, BRASS, F, s * 3.35 - 0.31, s * 3.35 + 0.31, 0.4, 3.5, 0.06, 0.33, 0.4, GILT, { inner: 0.352, bevel: 0.02 });
        k.rod(METAL, [F(s * 4.4, 3.5, 0.24), F(s * 4.4, 3.86, 0.4), F(s * 4.4, 3.74, 0.6)], 0.03, 0.03, { sides: 5, colors: [CHARCOAL, mul(CHARCOAL, 1.3)], caps: [false, false] });
        paperLantern(k, F(s * 4.4, 3.72, 0.6), 0.34);
      }
      panel(k, STONE, F, -2.5, 2.5, 3.46, 3.78, o1 - 0.02, o1 + 0.24, '#f6e8ca', 'fudlr', 0.05);
      if (L) panel(k, STONE, F, -2.7, 2.7, -0.3, 0.08, 0.2, 1.15, '#dccdae', 'fulr', 0.04);
      else {
        for (let i = 0; i < 3; i++) panel(k, STONE, F, lerp(-2.7, 2.7, i / 3) + 0.01, lerp(-2.7, 2.7, (i + 1) / 3) - 0.01, -0.3, 0.09, -0.3, 1.1, ['#dccdae', '#e6d8ba', '#d6c6a5'][i], 'fulr', 0.05);
        for (const s of [-1, 1]) drumStone(k, [s * 2.25, 0.08, z + 0.72]);
      }
    }
    // The back: pilasters, shuttered windows, a loading door under a small roof, a creeper, bare bricks, a downpipe.
    const Bk = W.back, sides = [-9.4, -5.4, 5.4, 9.4], load = { u: 0, w: 2.2, v0: 0.5, v1: 2.75, door: 1, deep: 0.3 }, hole = sides.map((u) => ({ u, w: 1.3, v0: 1.75, v1: 3.1 }));
    pierced(k, WALL, Bk, -e + r, e - r, -0.6, h, ochre, [...hole, load], { step: 5, deep: 0.2 });
    if (L < 2) {
      hole.forEach((q, i) => sash(k, Bk, q, { deep: 0.2, bars: [1, 1], inside: ['curtain', 'sacks', 'jars', 'lamp'][i], shutters: i % 3 ? BRICK : JADE, closed: i !== 1, tone: '#fff0cf' }));
      for (const u of [-e + 0.35, -7.4, -2.4, 2.4, 7.4, e - 0.35]) panel(k, WALL, Bk, u - 0.28, u + 0.28, 0.4, h - 0.1, 0, 0.13, BRICK, L ? 'f' : 'flr', 0.05);
      panel(k, WALL, Bk, -e, e, 3.65, 3.86, 0, 0.1, CREAM, L ? 'f' : 'fud', 0.04); stones(k, Bk, -e, e, -0.4, 0.42, { rows: 1, size: 1.9, proud: 0.1 });
      if (L) rect(k, WOOD, Bk, -1.1, 1.1, 0.5, 2.75, 0.02, OAK[0], OAK[1]);
      else {
        rect(k, WALL, Bk, -1.1, 1.1, 0.5, 2.75, -0.28, '#5a351f');
        for (let i = 0; i < 6; i++) { const a = lerp(-1.1, 1.1, i / 6) + 0.007, b = lerp(-1.1, 1.1, (i + 1) / 6) - 0.007; pillow(k, WOOD, [Bk(a, 0.5, -0.27), Bk(b, 0.5, -0.27), Bk(b, 2.75, -0.27), Bk(a, 2.75, -0.27)], mul(mix(OAK[0], OAK[1], [0.5, 0.2, 0.7, 0.4, 0.8, 0.3][i]), 1), facing(Bk)(0, 0, 1), 0.28); }
        for (const v of [0.9, 2.2]) panel(k, METAL, Bk, -1.08, 1.08, v, v + 0.12, -0.27, -0.23, CHARCOAL, 'fud', 0);
        k.at([0, 0, 0], { ry: Math.PI }, () => slope(k, (u, t, up = 0) => [lerp(-1.7, 1.7, u), 3.62 - 0.42 * t + up, z + 0.05 + t * 1.05], [1, 0, 0], { colors: TEAL, rolls: 8, r: 0.09, nu: 1, nv: 2, seg: 1, thick: 0.1, drip: false }));
        for (const s of [-1, 1]) k.beam(WOOD, Bk(s * 1.45, 2.55, 0.05), Bk(s * 1.45, 3.15, 0.85), 0.1, 0.12, { colors: OAK, end: null });
        panel(k, STONE, Bk, -1.5, 1.5, -0.4, 0.5, 0, 0.55, '#d6c6a5', 'fulr', 0.05); 
        bare(k, Bk, -6.6, 1.15, 1.3, 0.9, '#f8cda2'); mended(k, Bk, 4.0, 1.35, 1.5, 0.9, '#ffd6ac');
        for (const u of [-7.95]) pipe(k, Bk, u, 0.1, h, { r: 0.07, color: '#d9a05c' }); vent(k, Bk, -4.0, 3.0, 0.7, 0.5, '#d9c39a');
      }
      vine(k, Bk, e - 2.6, 0.1, 3.4, 1.4, { avoid: [[8.4, 10.4, 1.4, 3.3]] });
    }
    if (p.span) bridgeRoom(k, p);
  },
});

/** Covered bridge high between the two silos behind the hall: a golden roof with a turret, a row of windows that are lit at night. */
function bridgeRoom(k, p) {
  const L = k.level, x = p.span / 2 - p.silo + 0.55, z = -p.back, y0 = 11.3, y1 = 13.7, hw = 1.35, wood = mul(BRICK, 1.02);
  for (const s of [1, -1]) {
    const F = (u, v, o = 0) => [s * u, v, z + s * (hw + o)];
    rect(k, WALL, F, -x, x, y0, y1, 0, mul('#ffd2ac', 0.94), mul('#ffe3c8', 1)); if (L > 1) { rect(k, GLASS, F, -x + 0.8, x - 0.8, y0 + 1.1, y1 - 0.45, 0.02, '#7fb4bf', '#d8ecdf'); rect(k, PAINT, F, -x, x, y0, y0 + 0.75, 0.03, JADE); continue; }
    panel(k, PAINT, F, -x, x, y0 - 0.12, y0 + 0.14, -0.1, 0.14, wood, 'fud', 0); panel(k, PAINT, F, -x, x, y1 - 0.3, y1 - 0.06, -0.1, 0.12, wood, 'fud', 0); rect(k, PAINT, F, -x, x, y0 + 0.14, y0 + 0.86, 0.02, mul(JADE, 0.86), mul(JADE, 1.05));
    const n = k.pick(6, 4);
    for (let i = 0; i < n; i++) { const a = lerp(-x, x, i / n) + 0.16, b = lerp(-x, x, (i + 1) / n) - 0.16, t = 1 + 0.05 * Math.sin(i * 2.3); rect(k, GLASS, F, a, b, y0 + 1.02, y1 - 0.42, 0.02, mul('#7fb4bf', t), mul('#dcefe2', t)); if (!L) { panel(k, WOOD, F, b, b + 0.32, y0 + 0.1, y1 - 0.1, 0, 0.1, wood, 'flr', 0); panel(k, WOOD, F, (a + b) / 2 - 0.03, (a + b) / 2 + 0.03, y0 + 1.02, y1 - 0.42, 0.02, 0.07, CREAM, 'flr', 0); rect(k, PAINT, F, a + 0.1, b - 0.1, y0 + 0.28, y0 + 0.72, 0.03, mul(GILT, 0.95), mul(GILT, 1.1)); } }
    for (const e of [-1, 1]) { k.beam(WOOD, F(e * (x - 0.1), y0 - 2.0, -0.2), F(e * (x - 2.4), y0 - 0.1, -0.2), 0.26, 0.3, { colors: OAK, end: null }); }
  }
  k.face(WOOD, [[-x, y0 - 0.1, z - hw], [x, y0 - 0.1, z - hw], [x, y0 - 0.1, z + hw], [-x, y0 - 0.1, z + hw]], mul(OAK[0], 0.9));
  const roofAt = (cx, half, eave, top, out) => { for (const s of [1, -1]) slope(k, (u, t, up = 0) => [lerp(cx - half, cx + half, u), top - (top - eave) * (t * 1.25 - 0.25 * t * t) + up, z + s * t * out], [1, 0, 0], { colors: GOLD, rolls: Math.round(half * 1.3), r: 0.17, nu: 2, nv: 1, seg: 1, soffit: '#eb9c66', thick: 0.14, drip: false }); ridge(k, [[cx - half - 0.1, top + 0.1, z], [cx + half + 0.1, top + 0.1, z]], 0.16, [mul(BRICK, 0.9), mul(BRICK, 1.15)], { sides: 6 }); };
  roofAt(0, x - 0.2, y1 - 0.05, y1 + 1.35, hw + 0.75);
  headHouse(k, z, y0 + 0.3, y1 + 0.9);
}

/** Tent roof over a square: half widths a (eaves) and b (top), corners that sweep up. */
function tent(k, z, ya, yb, a, b, rolls, r, { nu = 4, nv = 2, soffit = null } = {}) {
  const top = (t) => yb - (yb - ya) * (t * 1.45 - 0.45 * t * t), P = (q) => (u, t, up = 0) => { const e = u * 2 - 1, h = lerp(b, a, t), x = e * h, o = h, y = top(t) + 0.5 * Math.abs(e) ** 5 * t * t + up; return [[x, y, z + o], [o, y, z - x], [-x, y, z - o], [-o, y, z + x]][q]; };
  for (let q = 0; q < 4; q++) {
    slope(k, P(q), q % 2 ? [0, 0, 1] : [1, 0, 0], { colors: GOLD, rolls: q === 2 ? rolls >> 1 : rolls, r, nu, nv, seg: 1, soffit, board: BRICK, thick: 0.16, drip: false });
    if (k.level < 2) { const n = k.pick(3, 2); for (let i = 0; i < n; i++) k.beam(PAINT, P(q)(1, i / n, 0.06), P(q)(1, (i + 1 + (i === n - 1 ? 0.12 : 0)) / n, i === n - 1 ? 0.22 : 0.06), 0.2, 0.22, { colors: [mul(BRICK, 0.95), mul(BRICK, 1.15)], end: i === n - 1 ? GILT : null, r: 0 }); }
  }
}

/** The head house over the bridge, the landmark of the town: a square tower with the medallion of the hall, a lit lantern room, two golden tent roofs, a gilt gourd. */
function headHouse(k, z, y0, y1) {
  const L = k.level, w = 2.05, y2 = y1 + 3.3, wall = [col('#ffcfa8'), col('#ffe6cc')], side = [(u, v, o) => [u, v, z + w + o], (u, v, o) => [w + o, v, z - u], (u, v, o) => [-u, v, z - w - o], (u, v, o) => [-w - o, v, z + u]];
  side.forEach((F, q) => {
    rect(k, WALL, F, -w, w, y0, y2 + 0.2, 0, wall[0], wall[1]);
    if (L > 1) { rect(k, PAINT, F, -w, w, y1 - 0.1, y1 + 0.4, 0.06, BRICK); k.face(PAINT, Array.from({ length: 6 }, (_, i) => F(Math.cos((i / 6) * TAU) * 1.1, y1 + 1.9 + Math.sin((i / 6) * TAU) * 1.1, 0.06)), mix(GILT, '#2f5a58', 0.4)); return; }
    for (const e of [-1, 1]) panel(k, WALL, F, e * (w - 0.22) - 0.26, e * (w - 0.22) + 0.26, y0, y2, 0, 0.16, BRICK, 'flr', 0);
    panel(k, PAINT, F, -w - 0.16, w + 0.16, y1 - 0.12, y1 + 0.12, 0, 0.3, BRICK, 'fud', 0); panel(k, PAINT, F, -w - 0.1, w + 0.1, y2 - 0.42, y2, 0, 0.24, JADE, 'fd', 0);
    if (q % 2 === 0) medallion(k, F, 0, y1 + 1.5, 1.22, 0, { plain: 1 });
    else { rect(k, LIT, F, -0.62, 0.62, y1 + 0.7, y1 + 2.3, 0.02, '#a8602a', '#d99a50'); if (!L) for (const e of [-0.62, 0, 0.62]) panel(k, WOOD, F, e - 0.05, e + 0.05, y1 + 0.62, y1 + 2.38, 0, 0.08, CREAM, 'flr', 0); }
    if (!L && q % 2 === 0) for (let i = 0; i < 5; i++) rect(k, PAINT, F, -1.55 + i * 0.64, -1.55 + i * 0.64 + 0.5, y2 - 0.34, y2 - 0.1, 0.25, GILT, '#ffd98a');
    if (!L && q % 2 === 0) for (const e of [-1, 1]) k.beam(WOOD, F(e * 1.3, y0 - 0.9, -0.75), F(e * 1.3, y0 + 0.05, 0.05), 0.24, 0.26, { colors: OAK, end: null, r: 0 }); // it stands out over the bridge on struts
  });
  k.face(WOOD, [[-w, y0, z - w], [w, y0, z - w], [w, y0, z + w], [-w, y0, z + w]], mul(OAK[0], 0.9));
  tent(k, z, y2 + 0.05, y2 + 1.75, w + 1.15, 1.1, 5, 0.16, { soffit: '#eb9c66' });
  // Lantern room: lit panes between red posts, day and night.
  const v = 1.12, y3 = y2 + 1.6, y4 = y3 + 1.35;
  for (let q = 0; q < 4; q++) {
    const F = (u, h, o) => [[u, h, z + v + o], [v + o, h, z - u], [-u, h, z - v - o], [-v - o, h, z + u]][q];
    rect(k, LIT, F, -v, v, y3, y4, 0, '#b06a2c', '#e2a85c'); if (L > 1) continue;
    for (const e of L ? [-1, 1] : [-1, -0.33, 0.33, 1]) panel(k, WOOD, F, e * (v - 0.08) - 0.08, e * (v - 0.08) + 0.08, y3, y4, 0, 0.08, BRICK, 'flr', 0);
    panel(k, PAINT, F, -v - 0.06, v + 0.06, y3 + 0.12, y3 + 0.36, 0, 0.14, JADE, 'fu', 0);
  }
  tent(k, z, y4 - 0.05, y4 + 1.75, v + 0.8, 0.14, 4, 0.11, { nu: 2, nv: 1, soffit: '#eb9c66' });
  k.at([0, y4 + 1.7, z], {}, () => k.turn(BRASS, L ? [[0.3, 0], [0.36, 0.5], [0, 1.4]] : [[0.3, 0], [0.18, 0.16], [0.4, 0.48], [0.38, 0.66], [0.15, 0.86], [0.25, 1.04], [0.2, 1.18], [0, 1.45]], k.pick(10, 5, 4), (i) => mul(GILT, L ? 1.05 : [0.85, 0.8, 1.05, 1.15, 0.9, 1.1, 1.2, 1.2][i]), { cap: false }));
}

define('town.stand', {
  close: 1.6,
  description: 'Stand of three steps along X (length 14 m, 3.2 m deep, seats 0.42 / 0.84 / 1.26 m high), looking towards +Z: thick honey-coloured planks on painted trestles, cushions, a slatted back with a scalloped cloth in the colours of the five elements, sacks and a drum at the ends. The box of its footprint is solid.',
  radius: 7, params: { length: 14 },
  build(k, p, rng) {
    const w = p.length, L = k.level, cs = ['#6fb95f', '#ee8143', '#f1b945', '#5aa6d2', '#ea8f9f'], d = 1.06;
    for (let r = 0; r < 3; r++) {
      const y = 0.42 * (r + 1), z = 1.6 - r * d, n = k.pick(3, 1), F = (u, v, o) => [u, v, z - 0.1 + o];
      for (const s of [-1, 1]) k.box(WOOD, [s * (w / 2 - 0.12), y / 2 - 0.28, z - d / 2 - 0.05], [0.16, y + 0.44, d - 0.12], [BRICK, JADE, BRICK][r], { faces: 'xXZ', r: 0 });
      rect(k, WOOD, F, -w / 2 + 0.2, w / 2 - 0.2, y - 0.5, y - 0.08, 0, mul(OAK[0], 0.62), mul(OAK[0], 0.78));
      if (!L) { // painted riser between the trestles
        for (let i = 0; i < 7; i++) { const a = lerp(-w / 2 + 0.12, w / 2 - 0.12, i / 7), b = lerp(-w / 2 + 0.12, w / 2 - 0.12, (i + 1) / 7); pillow(k, PAINT, [F(a + 0.12, y - 0.36, 0.03), F(b - 0.12, y - 0.36, 0.03), F(b - 0.12, y - 0.1, 0.03), F(a + 0.12, y - 0.1, 0.03)], [0.9, 0.9, 1.08, 1.08].map((t) => mul([BRICK, JADE, BRICK][r], t)), [0, 0, 1], 0.2); panel(k, WOOD, F, b - 0.1, b + 0.1, -0.2, y - 0.04, 0, 0.08, OAK[1], 'flr', 0); }
      }
      for (let i = 0; i < n; i++) { // planks: round noses, no two alike, one end a little longer
        const e = L ? 0 : rng.range(-0.05, 0.06), c = mul(mix('#d89a56', '#f4cb8a', L ? 0.55 : rng.range(0.25, 0.9)), 1), at = (u, v, o) => [u + e, y + 0.08 - o, z - (i + 0.5) * (d / n) + v];
        k.box(WOOD, [e, y + 0.02, z - (i + 0.5) * (d / n) + (i || L ? 0 : 0.03)], [w + 0.14, 0.12, (d / n) * (L ? 1 : 0.95)], c, { faces: L ? 'xXYZ' : 'xXYzZ', r: L || i ? 0 : 0.03 });
        if (!L) for (const s of [-1, 1]) for (const v of [-0.08, 0.08]) k.face(METAL, Array.from({ length: 5 }, (_, j) => { const a = -(j / 5) * TAU; return at(s * (w / 2 - 0.12) + Math.cos(a) * 0.022, v + Math.sin(a) * 0.022, -0.003); }), mul(CHARCOAL, 1.2));
      }
      if (L < 2) for (let i = 0; i < k.pick(8, 5); i++) if (L || rng() < 0.42) {
        const x = lerp(-w / 2 + 0.8, w / 2 - 0.8, (i + 0.5) / k.pick(8, 5)) + rng.range(-0.2, 0.2), c = cs[(i + r * 2) % 5], y1 = y + 0.08;
        if (L) { k.at([x, y1, z - 0.42], {}, () => k.turn(CANVAS, [[0.27, 0], [0.25, 0.08], [0, 0.12]], 6, (i) => mul(c, [0.75, 1, 1.05][i]), { cap: false })); continue; }
        // Round stuffed cushion: full sides, a piped seam, a button that pulls the middle down.
        k.at([x, y1, z - 0.42], { ry: rng.range(-0.5, 0.5) }, () => k.turn(CANVAS, [[0.25, 0], [0.285, 0.045], [0.27, 0.1], [0.14, 0.145], [0, 0.11]], 10, (i, j) => mul(c, [0.6, 0.85, 1.06, 1.15, 0.8][i] * (j % 2 ? 0.96 : 1.03)), { cap: false }));
      }
    }
    // Back: posts with round heads, boards with gaps, a rail.
    const z = -1.6, y = 1.26, n = k.pick(7, 3, 1), B = (u, v, o) => [-u, v, z - o];
    for (let i = 0; i <= n; i++) { const x = lerp(-w / 2 + 0.06, w / 2 - 0.06, i / n); k.box(PAINT, [x, 0.95, z], [0.15, 2.7, 0.15], RED, { faces: 'xXzZ', tone: [1.05, 0.8], r: 0 }); if (!L) k.ball(PAINT, [x, 2.28, z], [0.22, 0.22, 0.22], GILT, { sides: 8, rows: 3 }); }
    k.beam(WOOD, [-w / 2 - 0.12, y + 0.98, z], [w / 2 + 0.12, y + 0.98, z], 0.13, 0.13, { colors: OAK, end: '#f0cd95', r: 0 });
    if (L < 2) for (let i = 0; i < k.pick(4, 1); i++) { const v0 = L ? -0.1 : 0.02 + i * 0.31, v1 = L ? 1.2 : v0 + 0.27, c = mix('#c98a4c', '#e8b673', [0.4, 0.8, 0.2, 0.65][i]); rect(k, WOOD, B, -w / 2, w / 2, v0, v1, 0.02, mul(c, 0.9), mul(c, 1.05)); }
    // Cloth of the five elements over the rail: scallops with a pale hem, in shallow folds.
    const m = k.pick(10, 5, 1);
    for (const s of [1, -1]) for (let i = 0; i < m; i++) {
      const c = L > 1 ? col('#f1b945') : col(cs[i % 5]), a = lerp(-w / 2 + 0.05, w / 2 - 0.05, i / m), b = lerp(-w / 2 + 0.05, w / 2 - 0.05, (i + 1) / m), q = k.pick(6, 2, 1);
      if (L > 1 && s < 0) { k.face(CLOTH, [[a, y + 0.3, z], [a, y + 0.95, z], [b, y + 0.95, z], [b, y + 0.3, z]], mul(c, 0.95)); continue; }
      const V = (L ? [0, 1] : [0, 0.45, 0.88, 1]).map((v) => Array.from({ length: q + 1 }, (_, j) => { const t = j / q, drop = 0.36 + 0.24 * Math.sin(t * Math.PI) ** 0.6, f = 0.04 * Math.sin(t * TAU * 1.5 + i) * v; return k.vn([lerp(a, b, t), y + 1.03 - v * drop, z + s * (0.075 + 0.05 * v) + f], mul(v === 1 && !L ? mix(c, '#fff3d6', 0.75) : c, lerp(1.08, 0.92, v) + f * 2), [-Math.cos(t * TAU * 1.5 + i) * 0.35 * v, 0.2, s]); }));
      for (let e = 0; e + 1 < V.length; e++) for (let j = 0; j < q; j++) k.out(CANVAS, [V[e][j], V[e][j + 1], V[e + 1][j + 1], V[e + 1][j]]);
    }
  },
});

define('town.fence', {
  description: 'Low fence of the trial hall (length 3 m along X, 1 m high): stout red posts with gilt heads on stone feet, two round rails of light wood, pickets with round heads.',
  radius: 1.5, params: { length: 3 },
  build(k, p) {
    const w = p.length, L = k.level;
    for (const s of [-1, 1]) { k.box(PAINT, [s * w / 2, 0.42, 0], [0.17, 1.14, 0.17], RED, { faces: L ? 'xXYzZ' : 'xXzZ', tone: [1.06, 0.84], r: 0 }); if (!L) k.at([s * w / 2, 0, 0], {}, () => k.turn(PAINT, [[0.125, 0.97], [0.09, 1.0], [0.125, 1.07], [0.08, 1.14], [0, 1.16]], 8, (i) => mul(GILT, [1, 0.8, 1.05, 1.2, 1.25][i]), { cap: false })); }
    if (L > 1) { for (const s of [1, -1]) { const f = [[-w / 2, 0.3, 0], [w / 2, 0.3, 0], [w / 2, 0.85, 0], [-w / 2, 0.85, 0]]; k.face(WOOD, s > 0 ? f : f.reverse(), mul('#f0d3a0', 0.95)); } return; }
    for (const y of [0.28, 0.76]) k.beam(WOOD, [-w / 2, y, 0], [w / 2, y, 0], 0.07, 0.1, { colors: ['#c98d50', '#edc182'], end: null });
    const n = 7;
    for (let i = 1; i < n; i += k.pick(1, 2)) {
      const x = lerp(-w / 2, w / 2, i / n), c = mul('#f7dfb2', [1, 0.95, 1.03, 0.97, 1.02, 0.94, 1][i]), e = L ? 0 : [0, 0.02, -0.02, 0.01, 0.03, -0.01, 0][i];
      if (L) { k.box(WOOD, [x, 0.52, 0], [0.2, 0.74, 0.04], c, { faces: 'xXYzZ' }); continue; }
      const O = [[-0.095, 0.15], [0.095, 0.15], [0.095, 0.82], [0.06, 0.92], [0, 0.96], [-0.06, 0.92], [-0.095, 0.82]].map(([a, b]) => [x + a, b + e]);
      for (const s of [1, -1]) k.out(WOOD, O.map(([a, b]) => k.vn([a, b, s * 0.055], mul(c, lerp(0.86, 1.05, b)), [(a - x) * 3, 0.1, s])));
      for (const [a, b] of [[1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0]]) k.out(WOOD, [[O[a], 0.055], [O[b], 0.055], [O[b], -0.055], [O[a], -0.055]].map(([q, z]) => k.vn([q[0], q[1], z], mul(c, q[1] > 0.8 ? 1.08 : 0.84), [O[a][0] + O[b][0] - 2 * x, O[a][1] + O[b][1] - (q[1] > 0.8 ? 1.4 : O[a][1] + O[b][1]), 0])), false);
    }
  },
});

define('town.gate', {
  close: 2.2,
  description: 'Gate of the trial hall (6 m wide opening, 6.6 m high), front towards +Z: two broad brick red piers on laid stone with painted ears of grain, painted beams and bracket clusters under a sweeping golden roof, the name board in a carved gilt frame (sign layer), paper lanterns, low side walls with moon windows and tiled caps, sheaves and sacks.',
  radius: 6.2, params: { w: 6 },
  signs: (p) => [1, -1].map((s) => ({ id: 'hall-gate', at: [0, 4.12, s * 0.36], ry: s > 0 ? 0 : Math.PI, w: Math.min(4.6, p.w * 0.76), h: 0.98, glow: 0.9 })),
  anchors: (p) => ({ glow: [[-p.w / 2 + 0.75, 2.95, 0.35, 1.3, 0.9], [p.w / 2 - 0.75, 2.95, 0.35, 1.3, 0.9]] }),
  build(k, p) {
    const x0 = p.w / 2 + 0.45, L = k.level, w = Math.min(4.6, p.w * 0.76), hw = 0.5;
    for (const s of [-1, 1]) {
      const x = s * x0;
      // Pier: laid stone foot, red body with round edges and a sunk picture, a moulded head.
      if (L) { k.box(STONE, [x, 0.1, 0], [1.24, 1.2, 1.24], '#d3c5a6', { faces: 'xXYzZ' }); k.box(WALL, [x, 2.1, 0], [1, 3.0, 1], BRICK, { faces: 'xXzZ', tone: [1.04, 0.86] }); }
      else {
        const W = walls(1.06, 1.06); k.box(STONE, [x, 0.06, 0], [1.07, 1.32, 1.07], '#a8977a', { faces: 'xXzZ', r: 0 });
        for (const at of [W.front, W.back, W.left, W.right]) stones(k, (u, v, o) => { const q = at(u, v, o); return [x + q[0], q[1], q[2]]; }, -0.6, 0.6, -0.3, 0.72, { rows: 2, size: 0.8, proud: 0.09 });
        k.box(STONE, [x, 0.72, 0], [1.2, 0.05, 1.2], '#e6d9bb', { faces: 'Y', r: 0 }); k.box(WALL, [x, 2.1, 0], [1, 2.9, 1], BRICK, { faces: 'xXzZ', tone: [1.06, 0.84], r: 0.08 });
        k.box(STONE, [x, 0.83, 0], [1.14, 0.2, 1.14], '#f0e2c4', { faces: 'xXYzZ', r: 0.05 });
        for (const z of [-1, 1]) {
          const at = (u, v, o) => [x + u * z, 2.08 + v, z * (hw + o)];
          rect(k, PAINT, at, -0.3, 0.3, -0.92, 0.92, 0.004, '#f6c778', '#ffe9b8'); frame(k, WALL, at, -0.3, 0.3, -0.92, 0.92, 0.07, 0, 0.06, '#e8785a', { inner: 0.006, bevel: 0.025 });
          paintedEar(k, PAINT, at, 0, -0.76, 1.46, s * z * 0.35, '#e08f2c', { pairs: 4, stem: 0.42, o: 0.008, leaf: '#6ea552' });
        }
      }
      if (L < 2) { k.box(WALL, [x, 3.62, 0], [1.26, 0.22, 1.26], CREAM, { faces: 'xXyYzZ', r: 0.05 }); if (!L) k.box(WALL, [x, 3.45, 0], [1.1, 0.12, 1.1], '#e8785a', { faces: 'xXyzZ', r: 0.02 }); }
      for (const z of [-1, 1]) { brackets(k, [x, 4.52, z * 0.44], 1.0, { r: 0 });  }
      paperLantern(k, [s * (p.w / 2 - 0.75), 3.5, 0.1], 0.36);
      // Side wall with a moon window and a small tiled cap.
      const a = x0 + hw - 0.05, b = x0 + 2.75, m = (a + b) / 2 + 0.1, h = 2.25, paint = washed('#ffcb90', { top: h, seed: 5 + s, eave: 0.12 });
      for (const z of [1, -1]) {
        const at = (u, v, o) => [s * u, v, z * (0.2 + o)];
        pierced(k, WALL, at, a, b, -0.4, h, paint, [{ u: m, round: 0.62, v: 1.38, deep: 0.2 }], { step: 2.5, r: 0.05 });
        if (L < 2) { moonRing(k, at, m, 1.38, 0.62, BRICK); stones(k, at, a, b, -0.35, 0.4, { rows: 1, size: 0.8, proud: 0.08 }); }
      }
      k.face(WALL, [[s * b, -0.4, s * 0.2], [s * b, -0.4, -s * 0.2], [s * b, h, -s * 0.2], [s * b, h, s * 0.2]], mul('#ffc88c', 0.9));
      if (!L) { moonLattice(k, (u, v, o) => [s * u, v, o], m, 1.38, 0.62, '#c9683f'); k.box(WALL, [s * (b + 0.02), 1.05, 0], [0.42, 2.9, 0.56], BRICK, { faces: 'xXzZ', r: 0.05 }); k.box(STONE, [s * (b + 0.02), 2.56, 0], [0.56, 0.16, 0.7], CREAM, { faces: 'xXyYzZ', r: 0.04 }); urn(k, [s * (b + 0.02), 2.64, 0], 0.9); }
      if (L > 1) k.beam(CLAY, [s * a, h + 0.14, 0], [s * b, h + 0.14, 0], 0.6, 0.3, { colors: GOLD, back: false });
      else { for (const z of [1, -1]) slope(k, (u, t, up = 0) => [s * lerp(a, b - 0.2, u), h + 0.42 - 0.34 * t + up, z * t * 0.46], [1, 0, 0], { colors: GOLD, rolls: 5, r: 0.09, nu: 1, nv: 1, seg: 1, thick: 0.1, drip: false, soffit: null }); ridge(k, [[s * a, h + 0.46, 0], [s * (b - 0.2), h + 0.46, 0]], 0.1, [mul(BRICK, 0.9), mul(BRICK, 1.15)], { sides: 6 }); }
      if (!L) { k.at([s * (x0 + 1.05), 0, 0.62], { s: 0.95 }, () => sheaf(k)); if (s > 0) sack(k, [s * (x0 + 1.75), 0, 0.62], { ry: s * 0.4, open: 1 }); }
    }
    // Two painted beams, the board between them, the roof.
    for (const s of [1, -1]) { const at = (u, v, o) => [s * u, v, s * o]; paintedBeam(k, at, -x0 - 0.95, x0 + 0.95, 3.32, 3.62 + 0.06, -0.24, 0.24, 3, { faces: s > 0 ? 'fudlr' : 'f' }); paintedBeam(k, at, -x0 - 0.8, x0 + 0.8, 4.62, 4.9, -0.24, 0.24, 5, { faces: s > 0 ? 'fudlr' : 'f', field: BRICK, ground: JADE, blossom: 0 }); if (L < 2) signBoard(k, (u, v, o) => [s * u, 4.12 + v, s * o], w, 0.98, 0, 0.32); }
    if (L > 1) k.box(GLAZE, [0, 4.12, 0], [w + 0.3, 1.2, 0.5], '#2c4a4a', { faces: 'zZ' });
    const X = x0 + 1.75, ye = 4.98, yt = 6.35;
    for (const s of [1, -1]) slope(k, (u, t, up = 0) => { const x = lerp(-X, X, u); return [x, yt - (yt - ye) * (t * 1.32 - 0.32 * t * t) + 0.62 * Math.abs(x / X) ** 4 * (0.45 + 0.55 * t) + up, s * t * 1.75]; }, [1, 0, 0], { colors: GOLD, rolls: 13, r: 0.15, nu: 5, nv: 2, seg: 2, soffit: '#f0a468', board: BRICK, thick: 0.16 });
    const R = (u) => yt + 0.62 * Math.abs(u) ** 4 * 0.45 + 0.1;
    ridge(k, [-1.02, -0.8, -0.5, 0, 0.5, 0.8, 1.02].map((u) => [u * X, R(u), 0]), 0.16, [mul(BRICK, 0.92), mul(BRICK, 1.15)], { sides: 8 });
    if (L < 2) for (const s of [-1, 1]) {
      if (L) k.beam(PAINT, [s * X, R(1), 0], [s * (X + 0.35), R(1) + 0.6, 0], 0.26, 0.3, { colors: [BRICK, BRICK], taper: 0.4 });
      else carve(k, PAINT, (u, v, o) => [s * (X + u), R(1) + v, o], [[-0.5, -0.02], [0.08, -0.06], [0.24, 0.1], [0.42, 0.3], [0.44, 0.56], [0.3, 0.84], [0.18, 0.6], [-0.02, 0.44], [-0.22, 0.3], [-0.46, 0.2]], -0.12, 0.12, GILT, { r: 0.035, both: true, top: 1.2 });
      for (const q of [-1, 1]) for (let i = 0; i < k.pick(2, 1); i++) { const n = k.pick(2, 1), V = (t) => [s * (X + 0.03), yt - (yt - ye) * (t * 1.32 - 0.32 * t * t) + 0.62 * (0.45 + 0.55 * t) - 0.08, q * t * 1.8]; k.beam(PAINT, V(i / n), V((i + 1) / n), 0.1, 0.32, { colors: [mul(BRICK, 0.95), mul(BRICK, 1.1)], end: BRICK, r: 0 }); }
    }
    if (!L) { medallionRoof(k, yt); for (const s of [-1, 1]) for (const z of [0.36, -0.36]) for (const e of [1]) carve(k, WOOD, (u, v, o) => [s * (x0 - hw - u), v, z + o], [[0, 3.34], [0.95, 3.34], [0.8, 3.2], [0.55, 3.18], [0.42, 3.0], [0.2, 2.94], [0, 2.62]], -0.05 * e, 0.05 * e, JADE, { r: 0, both: true, side: 0.76 }); }
  },
});
/** Gilt gourd of the gate on the middle of the ridge. */
function medallionRoof(k, y) { k.at([0, y + 0.18, 0], {}, () => k.turn(BRASS, [[0.22, 0], [0.13, 0.12], [0.28, 0.36], [0.11, 0.56], [0.18, 0.7], [0, 0.92]], 8, (i) => mul(GILT, [0.9, 0.8, 1.06, 0.9, 1.12, 1.2][i]), { cap: false })); }

/** Sheaf of ripe grain: a waist tied with a red cord, a full head of ears bowing outwards. */
function sheaf(k) {
  const { rng } = k, n = 8;
  k.turn(STRAW, [[0.27, 0], [0.125, 0.5], [0.24, 0.88], [0.16, 0.97]], n, (i, j) => mul('#f3cd76', [0.78, 0.88, 1.08, 1][i] * (j % 2 ? 0.93 : 1.04)));
  k.turn(CANVAS, [[0.15, 0.46], [0.16, 0.56]], 8, (i) => mul(BRICK, [0.85, 1.1][i]), { cap: false });
  for (let i = 0; i < 6; i++) { // ears: a stalk that bows, a plump head, a beard
    const a = i * 2.4 + rng.range(-0.2, 0.2), q = Math.sqrt((i + 0.5) / 6), r = 0.05 + 0.17 * q, out = 0.05 + 0.24 * q, x = Math.cos(a), z = Math.sin(a), c = mul(i % 3 ? '#f0b84a' : '#f7cf6c', rng.range(0.96, 1.05)), y = 0.92 + rng.range(-0.03, 0.03) + (1 - q) * 0.1;
    const P = [[r, 0], [r + out * 0.2, 0.13], [r + out * 0.5, 0.27], [r + out * 0.85, 0.36], [r + out * 1.15, 0.38], [r + out * 1.4, 0.33]].map(([d, h]) => [x * d, y + h, z * d]);
    k.rod(STRAW, P.slice(0, 2), 0.013, 0.016, { sides: 3, colors: [mul(c, 0.84), c], caps: [false, false] });
    for (const [f, t, r0, r1] of [[1, 2, 0.02, 0.078], [2, 3, 0.078, 0.07], [3, 5, 0.07, 0.008]]) k.rod(STRAW, t > 4 ? [P[3], P[5]] : P.slice(f, t + 1), r0, r1, { sides: 4, colors: [mul(c, 0.86), mul(c, 1.12)], caps: [false, false] });
  }
}

// ------------------------------------------------------------------ the temple half-way up the mountain

const TEMPLE = { w: 16, d: 9, wall: '#ffd1a2', timber: '#8a4f34', door: '#c25a3c', roofTiles: TEAL };

/** Door leaf from u0 to u1 with a carved foot panel and a lattice of paper panes, each with its own tone. */
function paperLeaf(k, at, u0, u1, v0, v1, o, color, cells = [3, 4]) {
  const { rng } = k, L = k.level, f = 0.085, m = lerp(v0, v1, 0.36);
  if (L) { rect(k, WOOD, at, u0, u1, v0, m, o, mul(color, 0.85), color); if (L < 2) rect(k, GLASS, at, u0 + 0.06, u1 - 0.06, m, v1 - 0.06, o, '#e6bd7a', '#fdedc4'); else rect(k, WOOD, at, u0, u1, m, v1, o, '#d9b27a'); return; }
  const x0 = u0 + f, x1 = u1 - f, y0 = m + f / 2, y1 = v1 - f, [nu, nv] = cells;
  for (const [a, b, c, d, F] of [[u0, x0, v0, v1, 'flr'], [x1, u1, v0, v1, 'flr'], [x0, x1, v0, v0 + f, 'fu'], [x0, x1, m - f / 2, y0, 'fud'], [x0, x1, y1, v1, 'fd']]) panel(k, WOOD, at, a, b, c, d, o - 0.03, o + 0.035, color, F, 0.012);
  const n = facing(at)(0, 0, 1), a = v0 + f + 0.03, b = m - f / 2 - 0.03; // foot panel: a cushion with a small blossom
  rect(k, WOOD, at, x0, x1, v0 + f, m - f / 2, o - 0.02, mul(color, 0.66)); pillow(k, WOOD, [at(x0 + 0.04, a, o + 0.01), at(x1 - 0.04, a, o + 0.01), at(x1 - 0.04, b, o + 0.01), at(x0 + 0.04, b, o + 0.01)], [0.92, 0.92, 1.1, 1.1].map((t) => mul(color, t)), n, 0.4);
  const cx = (x0 + x1) / 2, cy = (a + b) / 2; k.face(PAINT, [[-0.2, 0], [0, -0.14], [0.2, 0], [0, 0.14]].map(([p, q]) => at(cx + p, cy + q, o + 0.02)), mul(GILT, 1)); k.face(PAINT, [[-0.12, 0], [0, -0.08], [0.12, 0], [0, 0.08]].map(([p, q]) => at(cx + p, cy + q, o + 0.026)), mul(color, 0.8));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const p = lerp(x0, x1, i / nu), q = lerp(x0, x1, (i + 1) / nu), c = lerp(y0, y1, j / nv), d = lerp(y0, y1, (j + 1) / nv), t = rng.range(0.93, 1.06), C = (v) => mul(mix('#e8bd78', '#fff0c8', smoothstep(0, 1, (v - y0) / (y1 - y0))), t); k.face(GLASS, [at(p, c, o - 0.012), at(q, c, o - 0.012), at(q, d, o - 0.012), at(p, d, o - 0.012)], [C(c), C(c), C(d), C(d)]); }
  for (let i = 1; i < nu; i++) { const x = lerp(x0, x1, i / nu); panel(k, WOOD, at, x - 0.017, x + 0.017, y0, y1, o - 0.012, o + 0.022, color, 'flr', 0); }
  for (let j = 1; j < nv; j++) { const y = lerp(y0, y1, j / nv); panel(k, WOOD, at, x0, x1, y - 0.017, y + 0.017, o - 0.012, o + 0.018, color, 'fud', 0); }
}

/** Low glazed vat with lotus: a rim that shines, round leaves, a flower. */
function lotusVat(k, p, r = 0.62) {
  k.at(p, {}, () => {
    const L = k.level, n = k.pick(16, 7);
    k.turn(GLAZE, L ? [[r * 0.75, 0], [r, 0.4], [r * 1.02, 0.68]] : [[r * 0.72, 0], [r * 0.78, 0.05], [r * 0.98, 0.24], [r * 1.02, 0.42], [r * 0.93, 0.58], [r * 1.04, 0.64], [r * 1.05, 0.7], [r * 0.93, 0.71], [r * 0.9, 0.62]], n, (i) => mul('#4b8f94', L ? [0.7, 1, 1.15][i] : [0.6, 0.72, 0.95, 1.1, 0.88, 1.15, 1.3, 1.1, 0.6][i]), { cap: false });
    k.turn(GLAZE, [[r * 0.94, 0.62], [0, 0.625]], n, (i) => mul('#4a8c8e', i ? 1.1 : 0.8), { cap: false });
    if (L) return;
    for (const [x, z, y, q, t] of [[0.14, 0.18, 0.86, 0.3, 0.25], [-0.28, 0.1, 0.76, 0.26, -0.3], [0.05, -0.25, 0.98, 0.32, 0.2], [0.34, -0.12, 0.72, 0.2, -0.25], [-0.2, -0.3, 0.7, 0.19, 0.1]]) { k.rod(LEAF, [[x * 0.6, 0.6, z * 0.6], [x, y, z]], 0.014, 0.012, { sides: 3, colors: ['#4f8a4a', '#7fb85e'], caps: [false, false] }); const m = 9, C = k.vn([x, y - 0.03, z], mul('#a9d47c', 1), [0, 1, 0]), R = Array.from({ length: m }, (_, i) => { const a = (i / m) * TAU, u = Math.cos(a), v = Math.sin(a); return k.vn([x + u * q, y + 0.035 * Math.sin(a * 3) + u * t * q, z + v * q], mul('#6fae58', 1 + 0.12 * Math.sin(a * 2)), [-u * 0.35, 1, -v * 0.35]); }); for (let i = 0; i < m; i++) k.out(LEAF, [C, R[i], R[(i + 1) % m]]); }
    for (const [x, z, y] of [[0.3, 0.26, 1.04], [-0.12, -0.02, 1.2]]) { k.rod(LEAF, [[x * 0.5, 0.6, z * 0.5], [x, y, z]], 0.014, 0.012, { sides: 3, colors: ['#4f8a4a', '#8fc06a'], caps: [false, false] }); for (let q = 0; q < 2; q++) for (let i = 0; i < 5; i++) { const a = ((i + q / 2) / 5) * TAU, u = Math.cos(a), v = Math.sin(a), R = q ? 0.08 : 0.16, H = q ? 0.17 : 0.12; for (const s of [1, -1]) k.out(LEAF, [[0, 0], [R * 0.6, H * 0.35, 0.05], [R, H, 0], [R * 0.6, H * 0.35, -0.05]].map(([e, h, w = 0]) => k.vn([x + u * e - v * w, y + h, z + v * e + u * w], mix('#fff3ea', '#f08fa6', h / 0.17), [-u * s * 0.6, 0.8 * s, -v * s * 0.6]))); } }
  });
}

define('town.temple', {
  close: 4.6,
  description: 'Small friendly mountain house of the wardens (16 x 9 m, 7 m high), front towards +Z: a hall under a sweeping mossy blue-green roof, bracket clusters on four red veranda posts, paper lattice doors of which two stand open on a warm room, two lower wings of timber and warm plaster with deep moon windows on laid stone, stone terrace with steps; a robe on the line, a lotus vat, tea on a small table, firewood, a radio aerial. No figures.',
  radius: 8, params: TEMPLE,
  signs: (p) => [{ id: 'plaque-temple', at: [0, 3.02, p.d / 2 + 0.33], w: 2.3, h: 0.78, glow: 0.3 }, { id: 'couplet-tl', at: [-2.98, 1.75, p.d / 2 - 0.88], w: 0.3, h: 1.85, glow: 0 }, { id: 'couplet-tr', at: [2.98, 1.75, p.d / 2 - 0.88], w: 0.3, h: 1.85, glow: 0 }],
  anchors: (p) => ({ glow: [[-2.1, 2.45, p.d / 2 - 0.2, 1.2, 0.9], [2.1, 2.45, p.d / 2 - 0.2, 1.2, 0.9]] }),
  build(k, p) {
    const L = k.level, z = p.d / 2, hw = p.w * 0.26, wing = p.w / 2 - hw, base = 0.32, H = 3.45, front = z - 1.35, back = -z + 0.25, tim = [mul(p.timber, 0.88), mul(p.timber, 1.28)], bright = mul(p.timber, 1.12);
    const plaster = (top, seed) => washed(p.wall, { top, seed, eave: 0.16 });
    // Terrace: broad slabs on laid blocks, steps between cheeks.
    const TX = p.w / 2 + 0.25, TZ = z + 0.15, TB = -z - 0.15;
    if (L) k.box(STONE, [0, base / 2 - 0.5, 0], [TX * 2, base + 1, TZ - TB], '#d3c8ae', { faces: 'xXYzZ' });
    else {
      const f = (u, v, o) => [u, v, TZ - 0.1 + o], S = [[-TX + 0.02, -2.25], [2.25, TX - 0.02]];
      k.face(STONE, [[-TX, base - 0.012, TZ - 0.1], [TX, base - 0.012, TZ - 0.1], [TX, base - 0.012, TB], [-TX, base - 0.012, TB]], mul('#a89a7c', 1));
      for (const [a, b] of [...S, [-2.25, 2.25]]) stones(k, f, a, b, -0.35, base - 0.1, { rows: 1, size: 1.05, proud: 0.06 });
      const n = 9; for (let i = 0; i < n; i++) { const a = lerp(-TX, TX, i / n) + 0.008, b = lerp(-TX, TX, (i + 1) / n) - 0.008; for (const [c, d, t] of [[TZ + 0.06, front - 0.05, 0], ...(Math.abs((a + b) / 2) > hw ? [[front - 0.065, front - 1.0, 1]] : [])]) { const q = mul('#dfd2b5', [1, 0.95, 1.03, 0.97][(i * 3 + t) % 4]); pillow(k, STONE, [[a, base, c], [b, base, c], [b, base, d], [a, base, d]], q, [0, 1, 0], 0.12); if (!t) panel(k, STONE, (u, v, o) => [u, v, TZ + o], a, b, base - 0.1, base, -0.05, 0.06, q, 'fdlr', 0.025); } }
      for (const s of [-1, 1]) { const Q = s > 0 ? (u, v, o) => [TX - 0.08 + o, v, -u] : (u, v, o) => [-TX + 0.08 - o, v, u]; stones(k, Q, s > 0 ? -TZ + 0.05 : TB, s > 0 ? -TB : TZ - 0.05, -0.35, base, { rows: 1, size: 1.2, proud: 0.08 }); }
      stones(k, (u, v, o) => [-u, v, TB + 0.08 - o], -TX, TX, -0.35, base, { rows: 1, size: 2.2, proud: 0.08 });
    }
    if (L < 2) for (const i of [0, 1]) k.box(STONE, [0, (0.1 + i * 0.11) / 2 - 0.2, z + 0.78 - i * 0.33], [4.1, 0.5 + i * 0.11, 0.42], i ? '#e6dabd' : '#d9cbab', { faces: 'xXYZ', r: 0.05 });
    if (!L) for (const s of [-1, 1]) { const at = (u, v, o) => [s * 2.2 + o, v, z + 0.1 + u]; carve(k, STONE, at, [[0, -0.3], [1.08, -0.3], [1.08, 0.06], [0.98, 0.14], [0.2, 0.44], [0, 0.46]], -0.16, 0.16, '#e0d3b4', { r: 0.045, both: true, side: 0.92 }); }
    // Hall: timber front with lattice doors, two of them open on a warm room.
    const F = (u, v, o = 0) => [u, v + base, front + o], eave = H + base, top = 6.75, hz = z + 0.95, hx = hw + 0.75, n = 6, dw = (hw * 2 - 1.9) / n, door = (i) => -hw + 0.95 + i * dw;
    const RP = (s) => (u, t, up = 0) => { const x = lerp(-hx, hx, u); return [x, top - (top - eave - 0.06) * (t * 1.3 - 0.3 * t * t) + 0.62 * Math.abs(x / hx) ** 4 * (0.45 + 0.55 * t) + up, s * t * hz]; }, g = (q) => RP(1)(0.5, Math.abs(q) / hz)[1] - 0.14;
    if (L) rect(k, WOOD, F, -hw, hw, 0, H + 0.2, 0, mul(p.timber, 0.8), mul(p.timber, 1.05));
    else {
      for (const [a, b, c, d] of [[-hw, door(2), 0, H + 0.2], [door(4), hw, 0, H + 0.2], [door(2), door(4), 2.75, H + 0.2]]) rect(k, WOOD, F, a, b, c, d, 0, mul(p.timber, 0.86), mul(p.timber, 1.08));
      const X = [door(2), door(4)], o = -1.9, face = (pts, c, desc = WOOD) => { const V = pts.map((q, i) => { const v = k.vert(F(...q), mul(Array.isArray(c) ? c[i] : c, 1)); v.open = 0.75; return v; }); k.mesh(desc).addFace(V); }; // the room
      for (let i = 0; i < 4; i++) { const a = lerp(X[0], X[1], i / 4), b = lerp(X[0], X[1], (i + 1) / 4); face([[a + 0.006, 0.01, 0.05], [b - 0.006, 0.01, 0.05], [b - 0.006, 0.01, o], [a + 0.006, 0.01, o]], mix('#c98a50', '#e2a868', [0.3, 0.8, 0.1, 0.6][i])); }
      face([[X[0], 0, o], [X[1], 0, o], [X[1], 2.75, o], [X[0], 2.75, o]], ['#f0b46c', '#f0b46c', '#ffdca0', '#ffdca0'], GLASS); face([[X[0], 0, 0], [X[0], 0, o], [X[0], 2.75, o], [X[0], 2.75, 0]], '#d98f55'); face([[X[1], 0, o], [X[1], 0, 0], [X[1], 2.75, 0], [X[1], 2.75, o]], '#d98f55'); face([[X[0], 2.75, o], [X[1], 2.75, o], [X[1], 2.75, 0], [X[0], 2.75, 0]], '#8a5230');
      const R = (u, v, q) => F(u, v, o + q); // scroll with a mountain, a table with a burner and fruit
      rect(k, PAINT, R, -0.36, 0.36, 1.1, 2.45, 0.02, '#fff4d8'); k.face(PAINT, [[-0.3, 1.5], [0.3, 1.5], [0.3, 1.66], [0.12, 1.86], [0.02, 2.1], [-0.12, 1.9], [-0.3, 1.7]].map(([u, v]) => R(u, v, 0.03)), mul('#5f9a8c', 1)); k.face(PAINT, Array.from({ length: 9 }, (_, i) => R(0.17 + Math.cos((i / 9) * TAU) * 0.075, 2.23 + Math.sin((i / 9) * TAU) * 0.075, 0.03)), mul('#e2694a', 1)); for (const v of [1.08, 2.45]) panel(k, WOOD, R, -0.42, 0.42, v - 0.03, v + 0.03, 0.01, 0.06, BRICK, 'fud', 0);
      k.box(WOOD, R(0, 0.8, 0.42), [1.35, 0.09, 0.5], '#b4623c', { faces: 'xXYZ', r: 0.02 }); for (const s of [-1, 1]) k.box(WOOD, R(s * 0.56, 0.4, 0.55), [0.1, 0.74, 0.1], '#9c5234', { faces: 'xXZ', r: 0 }); k.at(R(0, 0.85, 0.46), {}, () => k.turn(BRASS, [[0.08, 0], [0.16, 0.09], [0.13, 0.18], [0.17, 0.21]], 9, GILT)); for (const s of [-1, 1]) k.ball(GLASS, R(s * 0.42, 0.86, 0.45), [0.13, 0.24, 0.13], '#ffd98a', { sides: 7, rows: 3 });
    }
    for (let i = 0; i < n; i++) {
      const u0 = door(i) + 0.02, u1 = door(i + 1) - 0.02;
      if (!L && (i === 2 || i === 3)) { const s = i === 2 ? 1 : -1, x = i === 2 ? door(2) + 0.06 : door(4) - 0.06; paperLeaf(k, s > 0 ? (u, v, o) => [x + o * 1 - 0.12 * u, v + base, front - u] : (u, v, o) => [x - o - 0.12 * (dw - u) + 0.12, v + base, front - (dw - u)], 0.03, dw - 0.03, 0.06, 2.72, 0, p.door); continue; }
      paperLeaf(k, F, u0, u1, 0.06, 2.72, 0.06, p.door);
    }
    if (L < 2) { panel(k, WOOD, F, -hw + 0.6, hw - 0.6, 2.74, 2.98, 0, 0.15, bright, L ? 'f' : 'fud', 0.03); for (const s of [-1, 1]) panel(k, WOOD, F, s * (hw - 0.78) - 0.12, s * (hw - 0.78) + 0.12, 0, 2.98, 0, 0.11, bright, 'flr', 0.03); if (!L) panel(k, WOOD, F, -hw + 0.6, hw - 0.6, 0, 0.075, 0, 0.12, tim[0], 'fu', 0.02); }
    if (!L) for (let i = 0; i < 4; i++) { const u = lerp(-hw + 0.95, hw - 0.95, (i + 0.5) / 4); panel(k, WOOD, F, u - 0.68, u + 0.68, 3.08, 3.36, 0, 0.05, JADE, 'fud', 0.02); } // carved lights over the doors
    // Side gables over the wings, the back wall.
    for (const s of [-1, 1]) {
      const P = (q, v, o = 0) => [s * (hw + o), v + base, s > 0 ? -q : q], N = k.pick(8, 4, 2), lo = 0, paint = plaster(6.2, 3 + s);
      for (let i = 0; i < N; i++) { const a = lerp(-z + 0.25, z - 0.25, i / N), b = lerp(-z + 0.25, z - 0.25, (i + 1) / N), A = g(a) - base, B = g(b) - base; for (const [c, d, e, f] of L ? [[lo, lo, B, A]] : [[lo, lo, 2.6, 2.6], [2.6, 2.6, B, A]]) k.face(WALL, [P(a, c), P(b, d), P(b, e), P(a, f)], [paint(a, c), paint(b, d), paint(b, e), paint(a, f)]); }
      if (L < 2) { for (const q of [-2.4, 0, 2.4]) k.beam(WOOD, [s * (hw + 0.03), H - 0.3, q], [s * (hw + 0.03), g(q) - 0.05, q], 0.22, 0.17, { colors: tim, end: null, up: [s, 0, 0], back: false, r: L ? 0 : 0.03 }); k.beam(WOOD, [s * (hw + 0.05), H + 0.35, -z + 0.3], [s * (hw + 0.05), H + 0.35, z - 0.3], 0.24, 0.18, { colors: tim, end: null, up: [s, 0, 0], back: false, r: L ? 0 : 0.03 }); if (!L) { medallion(k, (u, v, o) => P(u, v, o), 0, 5.02, 0.44, 0.06, { plain: 1 });
        { const e = (v) => -s * v, a = z - 1.72, b = z - 0.27, lo = Math.min(e(a), e(b)), hi = Math.max(e(a), e(b)), m = (lo + hi) / 2; stones(k, P, lo, hi, 0, 0.66, { rows: 2, size: 0.75 }); for (const v of [0.74, 2.6]) panel(k, WOOD, P, lo, hi, v - 0.09, v + 0.09, 0, 0.11, bright, 'fud', 0.02); sash(k, P, { u: m, w: 0.86, v0: 1.18, v1: 2.12 }, { deep: 0, bars: [2, 2], tone: bright, sill: '#e6dabd', lit: 1, glass: ['#a8662c', '#d9a058'] }); k.box(WOOD, [s * (hw - 0.03), base + H / 2, b], [0.3, H, 0.2], bright, { faces: 'xXzZ', r: 0.02 });
          const I = (u, v, o) => [s * (hw - 0.14 - o), v + base, s * u], i0 = Math.min(s * front, s * b), i1 = Math.max(s * front, s * b); rect(k, WALL, I, i0, i1, 0, 1.1, 0, mul(BRICK, 0.8), mul(BRICK, 0.95)); rect(k, WALL, I, i0, i1, 1.1, g(b) - base, 0, '#ffc894', '#ffd9b0'); panel(k, WOOD, I, i0, i1, 1.04, 1.16, 0, 0.05, bright, 'fud', 0); } // seen from the porch // the end wall of the veranda
        mended(k, P, s * 1.2, 4.3, 0.9, 0.6, '#ffd6ac'); } }
    }
    const Bk = (u, v, o = 0) => [-u, v + base, back - o], hi = g(back) - base, bw = [-2.6, 2.6].map((u) => ({ u, w: 1.15, v0: 1.2, v1: 2.45 }));
    pierced(k, WALL, Bk, -hw, hw, 0, hi, plaster(hi, 7), bw, { step: 1.8 });
    if (L < 2) {
      bw.forEach((q, i) => sash(k, Bk, q, { bars: [2, 1], tone: bright, inside: i ? 'jars' : 'curtain', sill: '#e6dabd' }));
      for (const u of [-hw + 0.1, -0.95, 0.95, hw - 0.1]) k.beam(WOOD, Bk(u, 0, 0.02), Bk(u, hi, 0.02), 0.22, 0.16, { colors: tim, end: null, back: false, r: L ? 0 : 0.03, up: [0, 0, -1] });
      k.beam(WOOD, Bk(-hw, 2.86, 0.04), Bk(hw, 2.86, 0.04), 0.22, 0.2, { colors: tim, end: null, back: false }); stones(k, Bk, -hw, hw, 0, 0.62, { rows: 1, size: 0.95 });
      if (!L) { bare(k, Bk, 3.55, 1.0, 0.9, 0.65, '#fbd3a8'); }
    }
    for (const s of [1, -1]) slope(k, RP(s), [1, 0, 0], { colors: p.roofTiles, rolls: s > 0 ? 22 : 14, r: s > 0 ? 0.125 : 0.14, nu: s > 0 ? 8 : 5, nv: s > 0 ? 3 : 2, seg: s > 0 ? 2 : 1, soffit: '#eb9c66', board: BRICK, thick: 0.16, moss: 0.5, drip: s > 0 });
    const ry = (u) => RP(1)(u, 0)[1] + 0.13;
    ridge(k, [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1].map((u) => [lerp(-hx, hx, u), ry(u), 0]), 0.17, p.roofTiles, { sides: 9 });
    if (L < 2) for (const s of [-1, 1]) {
      const e = s > 0 ? 1 : 0;
      if (L) k.beam(CLAY, [s * (hx - 0.1), ry(e), 0], [s * (hx + 0.35), ry(e) + 0.6, 0], 0.28, 0.32, { colors: p.roofTiles, taper: 0.4 });
      else carve(k, CLAY, (u, v, o) => [s * (hx + u), ry(e) + v, o], [[-0.7, 0.0], [0.08, -0.1], [0.26, 0.06], [0.44, 0.28], [0.48, 0.58], [0.34, 0.92], [0.2, 0.64], [-0.02, 0.46], [-0.26, 0.32], [-0.62, 0.22]], -0.13, 0.13, mix(p.roofTiles[0], p.roofTiles[1], 0.4), { r: 0.04, both: true, top: 1.25 });
      for (const q of [-1, 1]) { const m = k.pick(3, 2); for (let i = 0; i < m; i++) { const a = RP(q)(e, i / m), b = RP(q)(e, (i + 1.03) / m); k.beam(WOOD, [a[0] + s * 0.04, a[1] - 0.12, a[2]], [b[0] + s * 0.04, b[1] - 0.12, b[2]], 0.11, 0.34, { colors: [mul(BRICK, 0.94), mul(BRICK, 1.08)], end: i === m - 1 ? BRICK : null, r: 0 }); } }
    }
    if (!L) { k.at([0, ry(0.5) + 0.12, 0], {}, () => k.turn(CLAY, [[0.2, 0], [0.13, 0.1], [0.26, 0.26], [0.26, 0.38], [0.1, 0.5], [0.17, 0.64], [0.1, 0.77], [0, 0.88]], 10, (i) => mul('#d8694a', [0.8, 0.85, 1, 1.1, 0.85, 1.1, 1.15, 1.2][i]), { cap: false })); for (const s of [-1, 1]) k.ball(CLAY, [s * 0.95, ry(0.5) + 0.04, 0], [0.6, 0.34, 0.24], mix(p.roofTiles[0], p.roofTiles[1], 0.55), { sides: 7, rows: 3 }); }
    // Veranda: four red posts, painted beam, brackets, the plaque, lanterns.
    const px = [-hw + 0.3, -hw * 0.42, hw * 0.42, hw - 0.3];
    for (const x of px) {
      if (L > 1) { k.beam(PAINT, [x, base, z - 0.35], [x, eave + 0.2, z - 0.35], 0.32, 0.32, { colors: LACQUER, end: null }); continue; }
      lacquerPost(k, x, z - 0.35, base, 3.46, 0.18);
      brackets(k, [x, 3.74, z - 0.35], 0.82, { r: 0.015 });
      k.beam(WOOD, [x, 3.3, front], [x, 3.3, z + 0.22], 0.15, 0.2, { colors: tim, end: '#edc48c' });
      if (!L) for (const s of [-1, 1]) if (Math.abs(x + s * 0.6) < hw) carve(k, WOOD, (u, v, o) => [x + s * u, v, z - 0.35 + o], [[0.14, 3.44], [0.9, 3.44], [0.78, 3.33], [0.58, 3.31], [0.48, 3.17], [0.26, 3.14], [0.14, 2.9]], -0.045, 0.045, JADE, { r: 0, both: true, side: 0.76 });
    }
    paintedBeam(k, (u, v, o) => [u, v, z - 0.35 + o], -hw - 0.12, hw + 0.12, 3.44, 3.76, -0.14, 0.14, 3, { faces: 'fudlr' });
    if (!L) for (let i = 0; i < 4; i++) { const x = [-3.1, -0.85, 0.85, 3.1][i]; k.box(WOOD, [x, 3.86, z - 0.35], [0.5, 0.24, 0.3], i % 3 ? RED : JADE, { faces: 'xXyzZ', r: 0 }); }
    k.box(WOOD, [0, 3.02, z + 0.24], [2.56, 1.02, 0.14], '#5a3526', { faces: 'xXyYzZ', r: 0.03 });
    if (!L) { frame(k, BRASS, (u, v, o) => [u, 3.02 + v, z + 0.31 + o], -1.17, 1.17, -0.41, 0.41, 0.09, 0, 0.06, GILT, { inner: 0.004, bevel: 0.025 });  for (const x of [-1, 1]) k.rod(METAL, [[x, 3.5, z - 0.2], [x, 3.52, z + 0.24]], 0.02, 0.02, { sides: 4, colors: tim }); }
    for (const s of [-1, 1]) paperLantern(k, [s * 2.1, 3.16, z - 0.1], 0.33);
    // Wings: warm plaster between timbers on laid stone, a deep moon window in each.
    for (const s of [-1, 1]) {
      const x = s * (hw + wing / 2), z1 = z - 1.75, z0 = -z + 0.4, zc = (z1 + z0) / 2, half = (z1 - z0) / 2, W = walls(wing, half * 2), D = (at) => (u, v, o = 0) => { const q = at(u, v, o); return [q[0] + x, q[1] + base, q[2] + zc]; }, h = 2.72, rh = 1.6, wx = wing / 2, paint = plaster(h, 5 + s);
      const Fw = D(W.front), Bw = D(W.back), out = D(s > 0 ? W.right : W.left), rx = wx + 0.55, rz = half + 0.75, rt = h + base + rh, WR = (q) => (u, t, up = 0) => { const e = s > 0 ? u : 1 - u; return [x + s * 0.12 + lerp(-rx, rx, u), rt - (rh + 0.12) * (t * 1.28 - 0.28 * t * t) + 0.38 * e ** 6 * (0.4 + 0.6 * t) + up, zc + q * t * rz]; }, gy = (q) => rt - (rh + 0.12) * ((Math.abs(q) / rz) * 1.28 - 0.28 * (q / rz) ** 2) - base - 0.12;
      pierced(k, WALL, Fw, -wx, wx, 0, h + 0.1, paint, [{ u: 0, round: 0.78, v: 1.62, deep: 0.24 }], { step: 1.4, r: 0.05 });
      if (L > 1) k.face(GLASS, Array.from({ length: 6 }, (_, i) => Fw(Math.cos((i / 6) * TAU) * 0.8, 1.62 + Math.sin((i / 6) * TAU) * 0.8, 0.03)), mul('#f6dca4', 1));
      else { moonRing(k, Fw, 0, 1.62, 0.78, '#e6dabd'); moonPane(k, Fw, 0, 1.62, 0.78, L ? 0.03 : -0.22, s); moonLattice(k, (u, v, o) => Fw(u, v, o - 0.17), 0, 1.62, 0.78, bright); }
      const hole = { u: 0, w: 1.0, v0: 1.25, v1: 2.35 };
      pierced(k, WALL, Bw, -wx, wx, 0, h + 0.1, paint, [hole], { step: 1.4 });
      pierced(k, WALL, out, -half, half, 0, h, paint, s > 0 ? [{ u: -1.2, w: 1.1, v0: 1.2, v1: 2.3 }] : [{ u: 1.2, w: 1.1, v0: 1.2, v1: 2.3 }], { step: 1.6 });
      k.face(WALL, [out(-half, h), out(half, h), out(half, gy(half)), out(0, gy(0)), out(-half, gy(half))], [paint(-2, h), paint(2, h), paint(2, 2), mul(p.wall, 1), paint(-2, 2)]);
      for (const q of [1, -1]) slope(k, WR(q), [1, 0, 0], { colors: p.roofTiles, rolls: q > 0 ? 9 : 6, r: 0.12, nu: 4, nv: 2, seg: q > 0 ? 2 : 1, soffit: '#eb9c66', board: BRICK, thick: 0.14, moss: 0.5, drip: q > 0 });
      if (L > 1) continue;
      const R = [0, 0.5, 0.85, 1].map((e) => WR(1)(s > 0 ? e : 1 - e, 0)); ridge(k, R.map((q) => [q[0], q[1] + 0.12, zc]), 0.14, p.roofTiles, { sides: 8 });
      const tip = R[3]; if (!L) carve(k, CLAY, (u, v, o) => [tip[0] + s * u, tip[1] + 0.1 + v, zc + o], [[-0.45, 0], [0.06, -0.08], [0.24, 0.1], [0.34, 0.36], [0.24, 0.6], [0.12, 0.4], [-0.08, 0.28], [-0.4, 0.18]], -0.1, 0.1, mix(p.roofTiles[0], p.roofTiles[1], 0.4), { r: 0, both: true, top: 1.2 });
      for (const q of [-1, 1]) { const m = 2; for (let i = 0; i < m; i++) { const a = WR(q)(s > 0 ? 1 : 0, i / m), b = WR(q)(s > 0 ? 1 : 0, (i + 1.03) / m); k.beam(WOOD, [a[0] + s * 0.03, a[1] - 0.1, a[2]], [b[0] + s * 0.03, b[1] - 0.1, b[2]], 0.1, 0.3, { colors: [mul(BRICK, 0.94), mul(BRICK, 1.08)], end: i ? BRICK : null, r: 0 }); } }
      sash(k, Bw, hole, { bars: [1, 1], tone: bright, inside: 'curtain', sill: '#e6dabd', shutters: s > 0 ? BRICK : null, closed: s > 0 }); sash(k, out, { u: -s * 1.2, w: 1.1, v0: 1.2, v1: 2.3 }, { bars: [1, 1], tone: bright, inside: s > 0 ? 'curtain' : 'jars', sill: '#e6dabd', shutters: s < 0 ? JADE : null });
      stones(k, Fw, -wx, wx, 0, 0.66, { rows: 2, size: 0.85 }); stones(k, Bw, -wx, wx, 0, 0.66, { rows: 1, size: 0.9 }); stones(k, out, -half, half, 0, 0.66, { rows: 2, size: 1.1 });
      // Timber frame: corner posts, a rail under the eaves, a sill on the stone.
      const post = (at, u, a = 0, b = h) => k.beam(WOOD, at(u, a, 0.02), at(u, b, 0.02), 0.2, 0.15, { colors: tim, end: null, back: false, r: 0, up: facing(at)(0, 0, 1) }), rail = (at, a, b, v) => k.beam(WOOD, at(a, v, 0.03), at(b, v, 0.03), 0.19, 0.17, { colors: tim, end: null, back: false, r: 0 });
      for (const at of [Fw, Bw]) { for (const u of [-wx + 0.08, wx - 0.08]) post(at, u); if (!L) rail(at, -wx, wx, 0.74); rail(at, -wx, wx, h - 0.12); }
      for (const u of [-half + 0.08, 0, half - 0.08]) post(out, u, 0, u ? h : gy(0) - 0.1); rail(out, -half, half, h - 0.1); if (!L) rail(out, -half, half, 0.74);
      if (!L) { bare(k, out, s * 1.7, 1.25, 1.1, 0.72, '#fbd3a8'); mended(k, Bw, -1.15, 1.35, 0.8, 0.6, '#ffd6ac'); if (s > 0) firewood(k, (u, v, o) => out(u, v, o), 0.5, 2.3, 0, 1.05); if (s < 0) vine(k, Bw, -1.5, 0.1, 2.5, 0.9, { avoid: [[-0.75, 0.75, 1.0, 2.6]] }); }
    }
    if (L > 1) return;
    // Life: a robe on the line, tea, a vat with lotus, pots, an aerial.
    const a = [hw + 0.5, 2.15, z - 0.75], b = [p.w / 2 - 0.1, 2.15, z - 0.75];
    for (const q of [a, b]) k.rod(WOOD, [[q[0], base, q[2]], [q[0], 2.2, q[2]]], 0.04, 0.035, { sides: 6, colors: ['#a9764a', '#d9a866'] });
    washing(k, a, b, { n: 3, drop: 1.15, colors: ['#3f8a8c', '#fff3dc', '#f0a648', '#3f8a8c'] });
    lotusVat(k, [-hw - 0.95, base, z - 0.72]); littlePine(k, [-p.w / 2 + 0.5, base, z - 1.05]);
    k.beam(METAL, [-hw - 1, 4.2, -1.2], [-hw - 1, 5.9, -1.2], 0.05, 0.05, { colors: ['#9fb0b4', '#c4d0d2'], end: null });
    if (L) return;
    for (let i = 0; i < 4; i++) k.beam(METAL, [-hw - 1.35 + i * 0.05, 5.2 + i * 0.18, -1.2], [-hw - 0.65 - i * 0.05, 5.2 + i * 0.18, -1.2], 0.03, 0.03, { colors: ['#9fb0b4', '#c4d0d2'], end: null });
    k.at([-hw - 2.35, base, z - 0.62], {}, () => { // low table with a teapot, two cups; a stool
      k.box(WOOD, [0, 0.43, 0], [0.86, 0.08, 0.6], '#e0a462', { faces: 'xXYzZ', r: 0.03 }); for (const u of [-1, 1]) for (const v of [-1, 1]) k.box(WOOD, [u * 0.33, 0.2, v * 0.2], [0.09, 0.4, 0.09], OAK[0], { faces: 'xXzZ', r: 0 });
      k.at([-0.1, 0.47, 0], {}, () => { k.turn(CLAY, [[0.08, 0], [0.14, 0.07], [0.13, 0.14], [0.05, 0.18], [0.03, 0.21], [0, 0.23]], 9, (i) => mul('#c9603f', [0.75, 0.95, 1.1, 1.05, 1.1, 1.2][i]), { cap: false }); k.rod(CLAY, [[0.12, 0.07, 0], [0.24, 0.16, 0]], 0.035, 0.018, { sides: 5, colors: ['#b45236', '#d97650'] }); });
      for (const [u, v] of [[0.24, 0.14], [0.16, -0.16]]) k.at([u, 0.47, v], {}, () => k.turn(GLAZE, [[0.03, 0], [0.055, 0.06]], 7, '#fff3dc', { cap: false }));
      k.at([0.72, 0, 0.1], {}, () => k.turn(WOOD, [[0.15, 0], [0.2, 0.18], [0.2, 0.32], [0.16, 0.37]], 9, (i) => mul('#cf8f50', [0.7, 0.95, 1.08, 1.2][i])));
    });
  },
});

/** Little pine in a glazed pot: a bent trunk, cushions of needles in layers. */
function littlePine(k, p) {
  k.at(p, {}, () => {
    const L = k.level; k.turn(GLAZE, L ? [[0.24, 0], [0.34, 0.36]] : [[0.24, 0], [0.33, 0.2], [0.31, 0.3], [0.36, 0.34], [0.35, 0.39], [0.28, 0.37]], k.pick(12, 6), (i) => mul('#3f8f8a', L ? 1 : [0.7, 0.95, 0.9, 1.15, 1.25, 0.6][i])); if (L) { k.ball(BUSH, [0.02, 0.45, 0], [0.9, 1.0, 0.8], LEAVES[0], { sides: 6 }); return; }
    k.rod(WOOD, [[0, 0.3, 0], [0.1, 0.6, 0.02], [-0.06, 0.95, 0], [0.04, 1.3, 0]], 0.06, 0.03, { sides: 6, colors: ['#7a4a30', '#b57a4c'], caps: [false, false] }); k.rod(WOOD, [[0.06, 0.62, 0], [0.32, 0.78, 0.04]], 0.035, 0.02, { sides: 4, colors: ['#7a4a30', '#b57a4c'], caps: [false, false] });
    for (const [x, y, z, w, h] of [[0.34, 0.72, 0.04, 0.5, 0.26], [-0.24, 0.9, 0.02, 0.62, 0.3], [0.08, 1.2, 0, 0.6, 0.36]]) shrub(k, [x, y, z], [w, h, w * 0.84], LEAVES[1], { leaves: 14, sides: 8, size: 0.13 });
  });
}

/** Split logs in a neat pile against a wall. */
function firewood(k, at, u0, u1, v0, v1) {
  const { rng } = k, r = 0.14;
  for (let j = 0; v0 + r + j * r * 1.75 < v1; j++) for (let i = 0; u0 + r + (i + (j % 2) / 2) * r * 2 < u1 - r * 0.5; i++) {
    const u = u0 + r + (i + (j % 2) / 2) * r * 2, v = v0 + r + j * r * 1.75, o = 0.44 + rng.range(-0.05, 0.05), t = rng() * TAU, P = (a, q, z) => at(u + Math.cos(a) * q, v + Math.sin(a) * q, z), n = 5, c = mul('#f3cf96', rng.range(0.9, 1.05)), dir = facing(at);
    k.out(WOOD, Array.from({ length: n }, (_, m) => k.vn(P(t + (m / n) * TAU, r * 0.95, o), mul(c, m % 2 ? 1 : 0.94), dir(0, 0, 1))), false);
    quilt(k, WOOD, at, [o, 0].map((z) => Array.from({ length: n }, (_, m) => { const a = t + (m / n) * TAU; return [u + Math.cos(a) * r * 0.98, v + Math.sin(a) * r * 0.98, z, mul('#a8683c', z ? 1 : 0.7), [Math.cos(a), Math.sin(a), 0.1]]; })), { closed: true });
  }
}
