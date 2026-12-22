// The trial hall of the town: a threshing yard of an old granary under an open roof of steel and timber. The round floor
// of the five elements, twin silos, the granary front, stands, fences and the gate.
import {
  BRASS, GLASS, GLAZE, METAL, PAINT, SLATE, STONE, STRAW, TAU, WALL, WOOD,
  clamp, col, define, frame, lerp, loft, mix, mul, panel, rect, smoothstep, wall, walls, weathered,
} from './town-kit.js';
import { CANVAS, flag, lantern, pipe, ribbed, tiledRoof, vent, vine, window_ } from './town-parts.js';

const GRAIN = '#efb73e', CREAM = '#fbf4e2', OAK = ['#a87042', '#dba768'], CHARCOAL = '#4c5a62', BRICK = '#c4644a', GILT = '#e0ab4c', JADE = '#3f8a7f';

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
        const u0 = a0 + (i / seg) * S, u1 = a0 + ((i + 1) / seg) * S, g = gap / rows[j + 1], q = (r, a) => mul(mix(c, CREAM, lerp(0.46, 0.05, smoothstep(1.4, 5.6, r))), worn(r, a) * (L ? 1 : lerp(0.975, 1.03, ((i * 3 + j * 5) % 4) / 3)));
        const r0 = rows[j] + gap, r1 = rows[j + 1] - gap, a = u0 + g, b = u1 - g;
        k.face(GLAZE, [P(r0, a), P(r0, b), P(r1, b), P(r1, a)], [q(r0, a), q(r0, b), q(r1, b), q(r1, a)]);
      }
      // Outer band: deep colour, with the sign of the element on a pale medallion in a brass ring.
      const n = k.pick(8, 4, 2);
      for (let i = 0; i < n; i++) { const u0 = a0 + (i / n) * S, u1 = a0 + ((i + 1) / n) * S, g = gap / 7; tile(GLAZE, 5.78, 7.42, u0 + g, u1 - g, y, mul(c, 0.8 * (i % 2 ? 1 : 1.03)), mul(c, 0.9)); }
      if (L < 2) {
        const mid = P(6.6, e * S), disc = (r, h, q, desc, n = k.pick(22, 10)) => k.face(desc, Array.from({ length: n }, (_, i) => [mid[0] + Math.sin((i / n) * TAU) * r, h, mid[2] + Math.cos((i / n) * TAU) * r]), q);
        disc(0.8, y + 0.004, mul(GILT, 0.95), BRASS); disc(0.72, y + 0.007, mul(CREAM, 1), GLAZE); emblem(k, e, mid, e * S, y + 0.012, mul(e === 3 ? '#8b98a1' : color, 0.82));
        // Grains on the ring, pointing on: each element feeds the next.
        const q = (e + 0.5) * S; for (const d of k.pick([-0.12, 0, 0.12], [0])) { const r = d ? 0.62 : 1, w = 0.05 * r; for (const e of [-1, 1]) lying(k, [P(6.6 + e * 0.28 * r, q + d - w * 0.7), P(6.6 + e * 0.16 * r, q + d + w * 0.3), P(6.6, q + d + w), P(6.6, q + d - w * 0.1)].map(([x, , z]) => [x, z]), y + 0.008, mul('#f2cf7c', 1), BRASS); }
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

const WHITE = ['#e2e8e8', '#fbfcfa'];

define('town.hallRoof', {
  close: 0,
  description: 'Open roof of the trial hall (30 x 24 m, 9 m high), ridge along X: arched timber beams with painted bands on white steel posts, two sheets of ribbed steel in grain yellow and white, a wide opening over the middle so that the sun reaches the floor, strings of little flags and lamps.',
  radius: 15, params: { w: 30, d: 24, h: 9 },
  anchors: (p) => ({ glow: [-1, 1].flatMap((s) => [-1, 0, 1].map((i) => [i * p.w * 0.3, p.h - 2.05, s * p.d * 0.31, 1.7, 0.7])) }),
  build(k, p) {
    const { w, d, h } = p, L = k.level, z0 = d / 2 - 0.7, open = 7, frames = 6, eave = h - 2.3;
    const Y = (z) => eave + (h - eave) * (1 - (Math.abs(z) / (d / 2)) ** 2), xs = Array.from({ length: frames }, (_, i) => lerp(-w / 2 + 0.6, w / 2 - 0.6, i / (frames - 1)));
    for (const x of xs) {
      const n = k.pick(10, 6, 2), at = (z, y, o) => [x + o, Y(z) - 0.34 + y, z];
      // The arch: one bent timber with round edges, painted bands where the forces meet.
      const half = 0.14, high = L > 1 ? 0.25 : 0.26, prof = L ? [[-half, -high], [half, -high], [half, high], [-half, high]] : [[-half + 0.05, -high], [half - 0.05, -high], [half, -high + 0.05], [half, high - 0.05], [half - 0.05, high], [-half + 0.05, high], [-half, high - 0.05], [-half, -high + 0.05]];
      const cuts = Array.from({ length: n + 1 }, (_, i) => lerp(-z0 - 0.5, z0 + 0.5, i / n));
      loft(k, WOOD, cuts.map((z) => prof.map(([o, y]) => at(z, y, o))), (i, j) => mul(mix(OAK[0], OAK[1], clamp(0.5 + prof[j][1] * 1.7)), 1), { smooth: true });
      if (L > 1) { for (const s of [-1, 1]) k.beam(METAL, [x, -0.4, s * z0], [x, eave - 0.6, s * z0], 0.3, 0.3, { colors: WHITE, end: null }); continue; }
      const bandAt = (za, zb, c, e = 0.012) => { for (const q of [-1, 1]) { const f = [at(za, -high + 0.03, q * (half + e)), at(zb, -high + 0.03, q * (half + e)), at(zb, high - 0.03, q * (half + e)), at(za, high - 0.03, q * (half + e))]; k.face(PAINT, q < 0 ? f : f.reverse(), mul(c, 1)); } const g = [at(za, -high - e, -half), at(zb, -high - e, -half), at(zb, -high - e, half), at(za, -high - e, half)]; k.face(PAINT, g.reverse(), mul(c, 0.84)); };
      for (const s of [-1, 1]) for (const [a, b, c] of L ? [[5.2, 6.6, JADE]] : [[5.0, 5.2, GILT], [5.2, 6.6, JADE], [6.6, 6.8, GILT], [1.5, 1.7, GILT], [0.0, 1.5, JADE]]) bandAt(Math.min(s * a, s * b), Math.max(s * a, s * b), c);
      if (!L) for (const s of [-1, 1]) for (const z of [5.9, 0.75]) for (const q of [-1, 1]) { // blossoms on the bands
        const o = q * (half + 0.018), P = (a, r) => at(s * z + Math.cos(a) * r, Math.sin(a) * r, o), ringOf = (r, m, c, e) => { const f = Array.from({ length: m }, (_, i) => { const v = P((i / m) * TAU, r); return [v[0] + q * e, v[1], v[2]]; }); k.face(PAINT, q < 0 ? f : f.reverse(), mul(c, 1)); };
        ringOf(0.17, 10, CREAM, 0); ringOf(0.09, 7, '#e2694a', 0.006);
      }
      for (const s of [-1, 1]) { // post with two raking arms, a painted sleeve, a stone foot
        k.rod(PAINT, [[x, -0.4, s * z0], [x, eave - 0.6, s * z0]], 0.17, 0.15, { sides: 12, colors: WHITE, caps: [false, false] });
        k.rod(PAINT, [[x, eave - 2.1, s * z0], [x, Y(z0 - 2) - 0.5, s * (z0 - 2)]], 0.075, 0.075, { sides: 8, colors: WHITE, caps: [false, false] });
        if (L) continue;
        k.rod(PAINT, [[x, eave - 1.4, s * z0], [x, Y(z0 + 0.9) - 0.4, s * (z0 + 0.9)]], 0.06, 0.06, { sides: 7, colors: WHITE, caps: [false, false] });
        k.at([x, 0, s * z0], {}, () => {
          k.turn(STONE, [[0.42, -0.2], [0.42, 0.16], [0.38, 0.22], [0.27, 0.26], [0.24, 0.34]], 14, (i) => mul('#d3cbba', [0.8, 1, 1.1, 1.04, 0.8][i]), { cap: false });
          k.turn(PAINT, [[0.19, 0.34], [0.215, 0.38], [0.215, 1.52], [0.19, 1.56]], 12, (i) => mul(GRAIN, [0.8, 0.95, 1.06, 1.1][i]), { cap: false });
          for (const y of [0.42, 1.4]) k.turn(PAINT, [[0.222, y], [0.222, y + 0.08]], 12, BRICK, { cap: false });
          k.turn(PAINT, [[0.17, eave - 2.3], [0.21, eave - 2.24], [0.21, eave - 1.98], [0.17, eave - 1.92]], 12, (i) => mul(CHARCOAL, [0.9, 1.1, 1.2, 1.25][i]), { cap: false });
        });
      }
    }
    // Purlins, then the two sheets.
    if (L < 2) for (const z of [open, (open + z0) / 2, z0 + 0.35]) for (const s of [-1, 1]) k.beam(WOOD, [-w / 2, Y(z) - 0.06, s * z], [w / 2, Y(z) - 0.06, s * z], 0.14, 0.2, { colors: OAK, tone: 0.7 });
    const nx = 15, nz = k.pick(2, 2, 1);
    for (const s of [-1, 1]) for (let j = 0; j < nz; j++) {
      const a = lerp(d / 2 + 0.4, open - 0.2, j / nz), b = lerp(d / 2 + 0.4, open - 0.2, (j + 1) / nz), X = [-s * (w / 2 + 0.5), s * (w / 2 + 0.5)];
      if (L > 1) { ribbed(k, PAINT, [X[0], Y(a) + 0.12, s * a], [X[1], Y(a) + 0.12, s * a], [X[0], Y(b) + 0.12, s * b], [X[1], Y(b) + 0.12, s * b], mix(GRAIN, CREAM, 0.33), {}); k.face(PAINT, [[X[1], Y(a), s * a], [X[0], Y(a), s * a], [X[0], Y(b), s * b], [X[1], Y(b), s * b]], mul(mix(GRAIN, CREAM, 0.33), 0.6)); continue; }
      for (let i = 0; i < nx; i++) {
        const x0 = lerp(X[0], X[1], i / nx), x1 = lerp(X[0], X[1], (i + 1) / nx), c = i % 3 === 1 ? CREAM : GRAIN;
        ribbed(k, PAINT, [x0, Y(a) + 0.12, s * a], [x1, Y(a) + 0.12, s * a], [x0, Y(b) + 0.12, s * b], [x1, Y(b) + 0.12, s * b], c, { step: 1.02, rib: 0.07, under: true });
      }
    }
    // White edge beams round the opening and at the eaves.
    for (const s of [-1, 1]) for (const [z, t] of [[open - 0.2, 0.3], [d / 2 + 0.4, 0.26]]) k.beam(PAINT, [-w / 2 - 0.5, Y(z) + 0.1, s * z], [w / 2 + 0.5, Y(z) + 0.1, s * z], 0.18, t, { colors: ['#eef1ef', '#ffffff'], end: L ? null : '#f4f2ea', r: 0.05 });
    if (L > 1) return;
    for (const s of [-1, 1]) for (const i of [-1, 0, 1]) { // lamps
      const at = [i * w * 0.3, h - 1.75, s * d * 0.31];
      k.at(at, {}, () => {
        k.turn(PAINT, L ? [[0.36, -0.3], [0.14, 0], [0.05, 0.08]] : [[0.4, -0.3], [0.41, -0.26], [0.33, -0.12], [0.16, 0.0], [0.08, 0.04], [0.06, 0.14]], k.pick(16, 6), (i) => mul(L ? CHARCOAL : JADE, L ? 1 : [1.3, 1.15, 1, 0.95, 0.9, 0.9][i]), { cap: false });
        k.ball(GLASS, [0, -0.44, 0], [0.46, 0.3, 0.46], '#fff6d6', { sides: 10, dark: 0.96, light: 1 });
        if (!L) k.rod(METAL, [[0, 0.1, 0], [0, Y(at[2]) - at[1] - 0.05, 0]], 0.02, 0.02, { sides: 4, colors: [CHARCOAL, CHARCOAL], caps: [false, false] });
      });
    }
    const cs = ['#5fae57', '#ee7d3b', '#e0ad5c', '#f4f6f4', '#4f9fd3']; // little flags
    for (const s of [-1, 1]) for (let r = 0; r < 2; r++) {
      const n = k.pick(16, 10), z = s * (r ? z0 - 0.3 : open), a = [-w / 2 + 1, h - 2.9], b = w / 2 - 1, q = (t) => [lerp(a[0], b, t), a[1] - (0.2 + 0.35 * Math.abs(Math.sin(t * Math.PI * 5))), z];
      for (let i = 0; i < n; i++) flag(k, q((i + 0.1) / n), q((i + 0.9) / n), 0.66, cs[i % 5]);
      if (!L) k.rod(CANVAS, Array.from({ length: 21 }, (_, i) => q(i / 20)), 0.013, 0.013, { sides: 3, colors: ['#efe9da', '#ffffff'], caps: [false, false] });
    }
  },
});

// ------------------------------------------------------------------ silos and the old granary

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
  if (leaf && !k.level) for (const s of [-1, 1]) { const b = S(stem * (s > 0 ? 0.35 : 0.6)), r = h * 0.3; k.face(desc, [[0, 0], [0.32, 0.42], [0.75, 0.6], [1, 0.42], [0.7, 0.42], [0.36, 0.26]].map(([x, y]) => at(b[0] + s * x * r * 0.7, b[1] + y * r, o + 0.006))[s > 0 ? 'reverse' : 'slice'](), mul(leaf, s > 0 ? 1 : 0.9)); }
}

define('town.silo', {
  close: 6,
  description: 'Grain silo (radius 5.5 m, 17 m high): pale round tower with riveted hoops and a painted field of ripe grain round its foot, a cone of grain yellow steel, a gallery with a ring of lamps, a ladder and a loading spout; the word 满仓 painted on three sides (sign layer).',
  radius: 5.8, params: { radius: 5.5, height: 17 },
  signs: (p) => [0, 1, -1].map((i) => ({ id: 'silo', at: [0, p.height * 0.47, 0], ry: i * TAU / 3 - 0.12, w: p.radius * 0.82, h: p.height * 0.52, bend: p.radius + 0.03, glow: 0.75 })),
  anchors: (p) => ({ glow: Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * TAU + 0.3; return [Math.sin(a) * (p.radius + 0.6), p.height * 0.815, Math.cos(a) * (p.radius + 0.6), 1.5, 0.8]; }) }),
  build(k, p) {
    const { radius: R, height: H } = p, L = k.level, n = k.pick(36, 18, 10), top = H * 0.79, Q = (a, r, v) => [Math.sin(a) * r, v, Math.cos(a) * r], skin = (u, v, o = 0) => Q(u / R, R + o, v); // u: metres round the tower
    k.turn(STONE, [[R + 0.2, -0.8], [R + 0.2, 0.72], [R + 0.14, 0.86], [R, 0.9]], n, (i) => mul('#b7ab95', [0.78, 1.0, 1.1, 1.05][i]), { cap: false, phase: 0 });
    k.turn(WALL, (L > 1 ? [0.8, top] : [0.8, H * 0.2, H * 0.36, H * 0.52, H * 0.66, top]).map((y) => [R, y]), n, (i, j, y) => mul(mix(CREAM, '#e6d8bd', L > 1 ? 0.2 : (1 - smoothstep(0, 1, (y * (R + 1)) / top)) * 0.55), 0.93 + (L > 1 ? 0.04 : i * 0.016)), { cap: false, phase: 0 });
    // The painted field: hills of ripe grain, two tones, ears standing up between the words.
    const hill = (a, q) => (q ? 1.75 + 0.42 * Math.sin(a * 3 + 1.2) + 0.2 * Math.sin(a * 5 + 0.4) : 2.7 + 0.6 * Math.sin(a * 3 - 0.6) + 0.24 * Math.sin(a * 7));
    for (const [q, c, o] of [[0, '#f3cf74', 0.012], [1, GRAIN, 0.022]].slice(L > 1 ? 1 : 0)) { const m = k.pick(48, 18, 10); for (let i = 0; i < m; i++) { const a = (i / m) * TAU, b = ((i + 1) / m) * TAU, y = (t) => (L > 1 ? 2.4 : hill(t, q)), lo = mul(c, 0.84), hi = mul(c, 1.03); const V = (t, v, c) => k.vn(Q(t, R + o, v), c, Q(t, 1, 0)); k.out(PAINT, [V(a, 0.88, lo), V(b, 0.88, lo), V(b, y(b), hi), V(a, y(a), hi)]); } }
    if (L < 2) for (let s = 0; s < 3; s++) { const m = ((s + 0.5) * TAU / 3 - 0.12) * R; for (const [d, h, bow, v] of k.pick([[-2.0, 3.6, -0.7, 1.7], [-1.0, 5.2, -0.4, 1.4], [0.15, 6.3, 0.25, 1.5], [1.25, 4.9, 0.6, 1.4], [2.1, 3.4, 0.9, 1.7]], [[-1.0, 5.2, -0.4, 1.4], [0.15, 6.3, 0.25, 1.5], [1.25, 4.9, 0.6, 1.4]])) paintedEar(k, PAINT, skin, m + d, v, h, bow, mix('#e3a02f', '#d98a35', (d + 2) * 0.12), { pairs: 6, stem: 0.44, o: 0.032, leaf: '#8fae52' }); }
    // Hoops with rivets.
    const hoop = (y, h, c, o = 0.06) => { k.turn(PAINT, L ? [[R + o * 0.6, y], [R + o * 0.6, y + h]] : [[R + 0.004, y], [R + o, y + 0.035], [R + o, y + h - 0.035], [R + 0.004, y + h]], n, (i) => mul(c, L ? 1 : [0.7, 0.95, 1.05, 1.12][i]), { cap: false, phase: 0 }); if (!L) for (let i = 0; i < 24; i++) stud(k, BRASS, (u, v, e) => Q(((i + 0.5) / 24) * TAU + u / R, R + o + e, y + h / 2 + v), 0, 0, 0, 0.075, '#e6b75c'); };
    hoop(H * 0.748, 0.32, BRICK); if (L < 2) hoop(H * 0.205 + 0.05, 0.24, '#d8cba9'); 
    // Cone and lantern on top.
    const cone = L ? [[R + 0.5, top - 0.12], [R + 0.55, top + 0.08], [R * 0.52, lerp(top, H, 0.62)], [R * 0.2, H - 0.42]] : [[R + 0.36, top - 0.16], [R + 0.56, top - 0.12], [R + 0.6, top - 0.02], [R + 0.52, top + 0.08], [R * 0.52, lerp(top, H, 0.62)], [R * 0.2, H - 0.42]];
    k.turn(PAINT, cone, n, (i, j) => mul(GRAIN, (L ? [0.75, 1.05, 1, 1.08] : [0.55, 0.8, 1.0, 1.1, 1.0, 1.1])[i] * (L ? 1 : j % 2 ? 0.98 : 1.03)), { cap: false, phase: 0 });
    if (!L) for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; k.beam(PAINT, Q(a, R + 0.5, top + 0.1), Q(a, R * 0.52, lerp(top, H, 0.62) + 0.03), 0.09, 0.09, { colors: [mul(GRAIN, 0.95), mul(GRAIN, 1.15)], end: null, r: 0, taper: 0.7 }); k.beam(METAL, Q(a, R * 0.52, lerp(top, H, 0.62) + 0.03), Q(a, R * 0.2, H - 0.4), 0.065, 0.08, { colors: [mul(GRAIN, 0.95), mul(GRAIN, 1.15)], end: null, r: 0, taper: 0.6 }); }
    k.turn(PAINT, L ? [[R * 0.2, H - 0.62], [R * 0.2, H - 0.12], [R * 0.27, H - 0.1], [0, H + 0.42]] : [[R * 0.2, H - 0.62], [R * 0.2, H - 0.14], [R * 0.27, H - 0.12], [R * 0.285, H - 0.07], [R * 0.25, H], [R * 0.09, H + 0.24], [R * 0.02, H + 0.3], [R * 0.028, H + 0.38], [0, H + 0.45]], k.pick(18, 8, 5), (i) => (i > 1 ? mul(BRICK, L ? 1 : [0, 0, 0.7, 1, 1.08, 1.1, 1.2, 1.3, 1.3][i]) : mul(CREAM, 1)), { cap: false });
    // Gallery with lamps.
    const y = top, m = k.pick(20, 12, 0);
    if (L < 2) {
      k.turn(METAL, [[R, y - 0.24], [R + 0.82, y - 0.22], [R + 0.87, y - 0.15], [R + 0.85, y - 0.08], [R, y - 0.08]], n, (i) => mul(CHARCOAL, [0.8, 0.95, 1.3, 1.35, 1.1][i]), { cap: false, phase: 0 });
      for (let i = 0; i < m; i++) { const a = (i / m) * TAU, b = ((i + 1) / m) * TAU; k.beam(PAINT, Q(a, R + 0.8, y + 0.85), Q(b, R + 0.8, y + 0.85), 0.07, 0.07, { colors: WHITE, end: null, r: 0 }); if (!L) { k.beam(PAINT, Q(a, R + 0.8, y + 0.4), Q(b, R + 0.8, y + 0.4), 0.04, 0.04, { colors: WHITE, end: null }); k.beam(PAINT, Q(a, R + 0.8, y - 0.1), Q(a, R + 0.8, y + 0.85), 0.06, 0.06, { colors: WHITE, end: null, r: 0 }); } }
    }
    for (let i = 0; i < k.pick(12, 12, 0); i++) { const a = (i / 12) * TAU + 0.3; k.ball(GLASS, Q(a, R + 0.62, y - 0.56), [0.34, 0.34, 0.34], '#fff1c2', { sides: 7, rows: 2, dark: 0.96, light: 1 }); if (!L) k.at(Q(a, R + 0.62, y - 0.3), {}, () => k.turn(PAINT, [[0.19, 0], [0.06, 0.1]], 7, mul(CHARCOAL, 1.2), { cap: false })); }
    if (L > 1) return;
    // Door with a round lamp over it, ladder in hoops, loading spout.
    const D = 0.95;
    k.at(Q(D, R - 0.05, 0), { ry: D }, () => {
      const at = (u, v, o) => [u, v, o];
      panel(k, PAINT, at, -0.95, 0.95, 0, 2.35, 0, 0.2, '#e8dcc2', 'fulr');
      if (L) { rect(k, PAINT, at, -0.8, 0.8, 0.05, 2.2, 0.21, BRICK); return; }
      for (const s of [-1, 1]) { const a = s < 0 ? -0.82 : 0.02, b = a + 0.8; panel(k, PAINT, at, a, b, 0.08, 2.2, 0.2, 0.25, BRICK, 'fulr'); rect(k, PAINT, at, a + 0.12, b - 0.12, 0.24, 1.0, 0.256, mul(BRICK, 0.82), mul(BRICK, 0.95)); rect(k, PAINT, at, a + 0.12, b - 0.12, 1.16, 2.04, 0.256, mul(BRICK, 0.82), mul(BRICK, 0.95)); k.rod(BRASS, [at(s * 0.1, 0.95, 0.27), at(s * 0.1, 0.98, 0.34), at(s * 0.1, 1.3, 0.34), at(s * 0.1, 1.33, 0.27)], 0.02, 0.02, { sides: 5, colors: ['#b98435', '#f0cf7a'], caps: [false, false] }); }
      ribbed(k, PAINT, at(-1.2, 2.5, 0.85), at(1.2, 2.5, 0.85), at(-1.2, 2.8, 0.02), at(1.2, 2.8, 0.02), GRAIN, { step: 0.4 });
    });
    const a = 2.05, C = (s, r, v) => [Math.sin(a) * (R + r) + Math.cos(a) * s, v, Math.cos(a) * (R + r) - Math.sin(a) * s];
    for (const s of [-0.24, 0.24]) k.beam(METAL, C(s, 0.25, 0.5), C(s, 0.25, y), 0.06, 0.06, { colors: [CHARCOAL, CHARCOAL], end: null, r: 0 });
    if (!L) { for (let i = 0; i < 26; i++) { const v = 0.8 + i * 0.47; k.beam(METAL, C(0.24, 0.25, v), C(-0.24, 0.25, v), 0.045, 0.045, { colors: [CHARCOAL, CHARCOAL], end: null }); } for (let i = 0; i < 6; i++) { const v = 3.2 + i * 1.7; k.rod(METAL, [[-0.26, 0.25], [-0.34, 0.6], [0, 0.88], [0.34, 0.6], [0.26, 0.25]].map(([s, r]) => C(s, r, v)), 0.025, 0.025, { sides: 4, colors: ['#e6b04a', GRAIN], caps: [false, false] }); } }
  },
});

/** Board of the hall: jade glazed ground, a carved gilt frame, cloud scrolls at the corners. w x h: free field for the sign. */
function signBoard(k, at, w, h, o0, o1) {
  const L = k.level, x = w / 2, y = h / 2;
  panel(k, GLAZE, at, -x - 0.2, x + 0.2, -y - 0.2, y + 0.2, o0, o1, '#2c4a4a', L > 1 ? 'fud' : 'fudlr', 0.04);
  if (L > 1) return;
  frame(k, BRASS, at, -x, x, -y, y, 0.13, o1 - 0.02, o1 + 0.09, GILT, { inner: o1 + 0.004, bevel: 0.04 });
  if (L) return;
  frame(k, GLAZE, at, -x - 0.16, x + 0.16, -y - 0.16, y + 0.16, 0.1, o0, o1 + 0.05, '#3f8a7f', { inner: o1, bevel: 0.03 });
  for (const s of [-1, 1]) for (const t of [-1, 1]) for (const [a, b, r] of [[0.12, 0.12, 0.15], [0.36, 0.17, 0.1], [0.17, 0.36, 0.1], [0.54, 0.19, 0.065]]) { // scrolls
    const c = [s * (x + 0.22 - a), t * (y + 0.22 - b)], P = (q, e) => at(c[0] + Math.cos(q) * e, c[1] + Math.sin(q) * e, o1 + 0.09);
    const m = 10, z = at(0, 0, 0), dir = (u, v, o) => { const q = at(u, v, o); return [q[0] - z[0], q[1] - z[1], q[2] - z[2]]; }, rows = [[r, 0, 0.75], [r * 0.8, 0.035, 1.1], [r * 0.45, 0.02, 0.8], [r * 0.3, 0.045, 1.2]], V = rows.map(([e, u, q], i) => Array.from({ length: m }, (_, j) => { const f = (j / m) * TAU, v = P(f, e), n = dir(0, 0, 1); return k.vn([v[0] + n[0] * u, v[1] + n[1] * u, v[2] + n[2] * u], mul(GILT, q * (1 + 0.06 * Math.sin(f))), dir(Math.cos(f) * [0.8, 0.2, -0.3, 0.2][i], Math.sin(f) * [0.8, 0.2, -0.3, 0.2][i], 1)); }));
    for (let i = 0; i < 3; i++) for (let j = 0; j < m; j++) { const q = (j + 1) % m; k.out(BRASS, [V[i][j], V[i][q], V[i + 1][q], V[i + 1][j]]); }
    k.out(BRASS, V[3], true);
  }
}

define('town.hallFront', {
  close: 6.5,
  description: 'Front of the old granary behind the trial floor (26 x 5 m, 8 m high), towards +Z: cream walls between brick red piers, a stepped gable with a grain ear, a wide jade door with brass studs, high round-topped windows, grey tiled roof. The glazed board in its carved frame above the door carries the name of the hall (sign layer).',
  radius: 13, params: { w: 26, d: 5, h: 4.9 },
  signs: (p) => [{ id: 'hall-big', at: [0, 4.62, p.d / 2 + 0.94], w: 6.6, h: 1.5, glow: 0.9 }, { id: 'motto-l', at: [-3.35, 1.95, p.d / 2 + 0.29], w: 0.62, h: 3.1, glow: 0 }, { id: 'motto-r', at: [3.35, 1.95, p.d / 2 + 0.29], w: 0.62, h: 3.1, glow: 0 }],
  anchors: (p) => ({ glow: [[-4.4, 3.3, p.d / 2 + 0.6, 1.3, 0.8], [4.4, 3.3, p.d / 2 + 0.6, 1.3, 0.8]] }),
  build(k, p) {
    const { w, d, h } = p, L = k.level, W = walls(w, d), F = W.front, e = w / 2, z = d / 2, white = weathered('#ffeccb', { top: h, seed: 4, foot: 1.1 });
    for (const n of ['front', 'back', 'left', 'right']) wall(k, WALL, W[n], -W[n].half, W[n].half, -0.6, h, white, { step: 2.4 });
    const ridge = h + 2.05, hz = z + 0.7;
    for (const s of [-1, 1]) { const P = (q, v) => [s * e, v, s > 0 ? -q : q]; k.face(WALL, [P(-z, h), P(z, h), P(0, ridge - 0.25)], mul(CREAM, 1)); }
    tiledRoof(k, { hx: e + 0.5, hz, eave: h - 0.02, ridge, lift: 0.2, step: 0.72, colors: SLATE });
    if (L < 2) for (const at of [F, W.back, W.left, W.right]) panel(k, STONE, at, -at.half - 0.05, at.half + 0.05, -0.6, 0.55, 0, 0.12, '#b3aa98', 'fulr');
    // Piers with a stone foot and a stepped head.
    for (const u of [-e + 0.35, -e + 4.2, -e + 8, e - 8, e - 4.2, e - 0.35]) {
      if (L > 1) { rect(k, PAINT, F, u - 0.35, u + 0.35, 0, h, 0.14, BRICK); continue; }
      panel(k, WALL, F, u - 0.35, u + 0.35, 0.5, h - 0.05, 0, 0.2, BRICK, 'flr', 0.05); panel(k, WALL, F, u - 0.46, u + 0.46, h - 0.3, h - 0.05, 0, 0.32, mul(CREAM, 1.02));
      if (L) continue;
      panel(k, WALL, F, u - 0.4, u + 0.4, h - 0.5, h - 0.36, 0, 0.26, CREAM, 'fudlr', 0.02); panel(k, STONE, F, u - 0.42, u + 0.42, 0.5, 0.72, 0, 0.27, '#cbc2b0', 'fulr', 0.03);
      rect(k, WALL, F, u - 0.17, u + 0.17, 1.2, h - 1.35, 0.205, mul(BRICK, 0.88), mul(BRICK, 1.12));
    }
    if (L < 2) { panel(k, WALL, F, -e, e, h - 1.0, h - 0.8, 0, 0.12, BRICK, 'fud', 0.03); if (!L) panel(k, WALL, F, -e, e, h - 0.8, h - 0.74, 0, 0.16, CREAM, 'fud', 0.015); }
    if (L < 2) for (const s of [-1, 1]) { // painted beam under the eaves: jade fields between gilt ends, a grain in each
      const x0 = 4.62, x1 = e - 0.02, n = 3, y0 = h - 0.7, y1 = h - 0.24;
      panel(k, PAINT, F, s > 0 ? x0 : -x1, s > 0 ? x1 : -x0, y0, y1, 0, 0.1, JADE, 'fud', 0.02);
      if (!L) for (let i = 0; i < n; i++) {
        const a = s * lerp(x0, x1, (i + 0.5) / n) , w = (x1 - x0) / n / 2 - 0.42, y = (y0 + y1) / 2, D = (r, q, o, m = 4) => Array.from({ length: m }, (_, j) => F(a + Math.cos((j / m) * TAU) * r, y + Math.sin((j / m) * TAU) * q, o));
        rect(k, PAINT, F, a - w, a + w, y0 + 0.07, y1 - 0.07, 0.106, '#2f6f68', '#357a72');
        for (const t of [-1, 1]) for (const [d, u, c] of [[0.05, 0.05, GILT], [0.15, 0.03, CREAM]]) rect(k, PAINT, F, a + t * (w + d) - u, a + t * (w + d) + u, y0 + 0.03, y1 - 0.03, 0.108, mul(c, 0.94), mul(c, 1.05));
        k.face(PAINT, D(0.34, 0.15, 0.11), mul(GILT, 1.05)); k.face(PAINT, D(0.25, 0.105, 0.113), mul(BRICK, 1)); k.face(PAINT, D(0.11, 0.055, 0.116, 10), mul('#ffe6a8', 1));
      }
    }
    for (const s of [-1, 1]) for (const x of [6.4, 10.7]) {
      window_(k, F, s * x, 2.45, 1.7, 1.9, { frame: '#f7f2e4', bars: [2, 1], curtain: null, inside: 'shelf', sill: '#e6dcc6' });
      if (L > 1) continue;
      const m = k.pick(10, 5), arch = (r, o) => Array.from({ length: m + 1 }, (_, i) => { const a = (i / m) * Math.PI; return F(s * x + Math.cos(a) * r * 1.05, 3.5 + Math.sin(a) * r * 0.46, o); }); // round head with a sunburst, brick arch
      k.face(GLASS, arch(0.86, 0.03), mul('#9fd0da', 1)); const A = arch(0.86, 0.12), B = arch(1.1, 0.12), C = arch(1.12, 0);
      for (let i = 0; i < m; i++) { k.face(WALL, [A[i], B[i], B[i + 1], A[i + 1]], mul(BRICK, i % 2 && !L ? 0.94 : 1.05)); k.face(WALL, [B[i], C[i], C[i + 1], B[i + 1]], mul(BRICK, 0.85)); }
      if (!L) for (const a of [0.28, 0.5, 0.72]) { const q = a * Math.PI, c = [s * x, 3.5]; k.beam(PAINT, F(c[0], c[1], 0.05), F(c[0] + Math.cos(q) * 0.9, c[1] + Math.sin(q) * 0.4, 0.05), 0.045, 0.045, { colors: ['#f7f2e4', '#f7f2e4'], end: null }); }
    }
    // Stepped middle gable.
    const steps = [[4.55, h + 0.9], [3.2, h + 2.1], [1.8, h + 3.0]];
    for (const [u, v] of steps) { panel(k, WALL, F, -u, u, 0.0, v, -0.5, 0.26, CREAM, 'fulr', 0); panel(k, WALL, F, -u - 0.14, u + 0.14, v, v + 0.2, -0.6, 0.38, BRICK, L > 1 ? 'fu' : 'fudlr', 0.05); if (!L) panel(k, WALL, F, -u - 0.06, u + 0.06, v - 0.09, v, -0.5, 0.32, mul(CREAM, 1.02), 'fdlr', 0.02); }
    for (const [u, v] of steps) k.face(WALL, [F(u, h, -0.5), F(-u, h, -0.5), F(-u, v, -0.5), F(u, v, -0.5)], mul(CREAM, 0.9));
    if (!L) for (const [u, v] of steps) for (const s of [-1, 1]) k.ball(WALL, [s * (u - 0.1), v + 0.2, z - 0.11], [0.36, 0.38, 0.36], '#d2735a', { sides: 9 });
    signBoard(k, (u, v, o) => [u, 4.62 + v, z + o], 6.6, 1.5, 0.26, 0.92);
    // Medallion with ears of grain, standing out over the cornices.
    const m = k.pick(26, 12, 8), vy = h + 1.68, ear = (r, o) => Array.from({ length: m }, (_, i) => F(Math.cos((i / m) * TAU) * r, vy + Math.sin((i / m) * TAU) * r, o)), band = (A, B, c, desc = BRASS) => { for (let i = 0; i < m; i++) { const j = (i + 1) % m; k.face(desc, [A[i], B[i], B[j], A[j]], mul(c, 1)); } };
    k.face(PAINT, ear(L ? 0.86 : 0.74, 0.44), mul(L ? mix(GRAIN, '#2c4a4a', 0.6) : '#2c4a4a', 1));
    if (L < 2) band(ear(0.86, 0.44), ear(0.88, 0.2), mul(BRICK, 0.9), WALL);
    if (!L) { band(ear(0.72, 0.445), ear(0.75, 0.5), mul(GILT, 0.8)); band(ear(0.75, 0.5), ear(0.83, 0.5), mul(GILT, 1.12)); band(ear(0.83, 0.5), ear(0.88, 0.43), mul(GILT, 0.9)); for (const [u, bow, q] of [[-0.24, -0.9, 0.85], [0.24, 0.9, 0.85], [0, 0, 1.12]]) paintedEar(k, BRASS, (a, b, o) => F(a, vy - 0.54 + b, 0.45 + o), u * 0.5, 0, q, bow, '#ffd46a', { pairs: 4, stem: 0.4 }); }
    // Door of two leaves in a stone frame, five rows of brass studs, ring handles in round plates.
    const D = 1.95;
    for (const s of [0, 1]) {
      const u = -D + s * D, a = u + 0.03, b = u + D - 0.03;
      panel(k, PAINT, F, a, b, 0, 3.3, 0.26, 0.34, JADE, L ? 'f' : 'fulr');
      if (L) continue;
      for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) stud(k, BRASS, F, lerp(a + 0.2, b - 0.2, j / 4), 0.36 + i * 0.52, 0.34, 0.058, '#e6b75c');
      const x = s ? a + 0.36 : b - 0.36, plate = (r, o, q, c) => k.face(BRASS, Array.from({ length: q }, (_, i) => F(x + Math.cos((i / q) * TAU) * r, 1.66 + Math.sin((i / q) * TAU) * r, o)), mul(c, 1));
      plate(0.2, 0.375, 14, '#d39f45'); k.ball(BRASS, F(x, 1.58, 0.38), [0.2, 0.18, 0.12], '#f0cf7a', { sides: 9 });
      k.rod(BRASS, Array.from({ length: 13 }, (_, i) => F(x + Math.sin((i / 12) * TAU) * 0.13, 1.5 - Math.cos((i / 12) * TAU) * 0.13, 0.43)), 0.02, 0.02, { sides: 5, colors: ['#a9762f', '#f0cf7a'], caps: [false, false] });
    }
    if (L < 2) {
      for (const s of [-1, 1]) panel(k, STONE, F, s < 0 ? -D - 0.34 : D, s < 0 ? -D : D + 0.34, 0, 3.32, 0.24, 0.44, '#d9d0bd', L ? 'f' : 'flr', 0.04);
      panel(k, STONE, F, -D - 0.42, D + 0.42, 3.32, 3.66, 0.24, 0.5, '#e2d9c6', 'fudlr', 0.04);
      if (!L) for (const x of [-1.2, 0, 1.2]) { const o = F(x, 3.42, 0.5); k.ball(BRASS, o, [0.24, 0.2, 0.16], '#e6b75c', { sides: 8 }); }
      for (const s of [-1, 1]) {
        k.rod(METAL, [F(s * 4.4, 3.4, 0.24), F(s * 4.4, 3.72, 0.4), F(s * 4.4, 3.62, 0.56)], 0.03, 0.03, { sides: 5, colors: [CHARCOAL, mul(CHARCOAL, 1.3)], caps: [false, false] });
        k.ball(GLASS, [s * 4.4, 3.16, z + 0.56], [0.36, 0.38, 0.36], '#fff1c2', { sides: 9, dark: 0.96, light: 1 });
        if (!L) k.at([s * 4.4, 3.5, z + 0.56], {}, () => k.turn(PAINT, [[0.24, -0.04], [0.22, 0.02], [0.08, 0.12]], 12, (i) => mul(CHARCOAL, [1.4, 1.2, 1][i]), { cap: false }));
      }
      panel(k, STONE, F, -2.6, 2.6, -0.3, 0.08, 0.2, 1.15, '#cfc7b6', 'fulr', 0.04);
      if (!L) for (const s of [-1, 1]) drumStone(k, [s * 2.2, 0.08, z + 0.72]);
    }
    // The back: vents, pipes, a creeper over the corner, sacks' door.
    const Bk = W.back;
    if (L < 2) for (const u of [-8, -2.6, 2.8, 8.2]) window_(k, Bk, u, 3.1, 1.3, 0.9, { frame: '#f7f2e4', bars: [2, 0], curtain: null, sill: '#e6dcc6' });
    if (!L) { for (const u of [-5.3, 5.5]) vent(k, Bk, u, 3.2, 0.8, 0.6); for (const u of [-e + 1.2, e - 1.2]) pipe(k, Bk, u, 0.1, h, { r: 0.07 }); }
    for (const [u, v, q] of [[-e + 3, 4.4, 2.2], [e - 4.4, 3.4, 1.7]]) vine(k, Bk, u, 0.1, v, q, { avoid: [-8, 8.2].map((x) => [x - 0.8, x + 0.8, 2.5, 3.7]) });
  },
});

/** Round stone drum beside the door, on a stepped foot. */
function drumStone(k, p) {
  k.at(p, {}, () => {
    k.box(STONE, [0, 0.12, 0], [0.42, 0.24, 0.72], '#c4bba9', { faces: 'xXYzZ' }); k.box(STONE, [0, 0.29, 0], [0.34, 0.12, 0.56], '#d3cab8', { faces: 'xXYzZ' });
    k.at([0, 0.68, 0], { rz: Math.PI / 2 }, () => { k.turn(STONE, [[0, -0.19], [0.2, -0.19], [0.24, -0.16], [0.35, -0.12], [0.38, 0], [0.35, 0.12], [0.24, 0.16], [0.2, 0.19], [0, 0.19]], 16, (i) => mul('#d3cab8', [1.05, 0.8, 1.05, 0.95, 1.05, 0.95, 1.05, 0.8, 1.05][i]), { cap: false }); });
  });
}

// ------------------------------------------------------------------ stands, fence, gate

define('town.stand', {
  description: 'Stand of three steps along X (length 14 m, 3.2 m deep, seats 0.42 / 0.84 / 1.26 m high), looking towards +Z: warm planks on a painted base, coloured cushions, a back rail with a cloth banner. The box of its footprint is solid.',
  radius: 7, params: { length: 14 },
  build(k, p, rng) {
    const w = p.length, L = k.level, cs = ['#5fae57', '#ee7d3b', '#efb73e', '#4f9fd3', '#e98a9b'];
    for (let r = 0; r < 3; r++) {
      const y = 0.42 * (r + 1), z = 1.6 - r * 1.06, d = 1.06, n = k.pick(3, 1);
      k.box(WALL, [0, y / 2 - 0.25, z - d / 2], [w, y + 0.4, d], '#d9cbb0', { faces: 'xXZ', vary: 0.01, r: 0 });
      if (!L) rect(k, PAINT, (u, v, o) => [u, v, z + o], -w / 2, w / 2, y - 0.3, y - 0.16, 0.006, [BRICK, JADE, BRICK][r]);
      for (let i = 0; i < n; i++) k.box(WOOD, [0, y, z - (i + 0.5) * (d / n) + (i || L ? 0 : 0.03)], [w + 0.1, 0.08, (d / n) * (L ? 1 : 0.94)], mul('#d9a566', 1 + rng.range(-0.04, 0.04)), { faces: L ? 'xXYZ' : 'xXyYzZ' });
      if (L < 2) for (let i = 0; i < k.pick(9, 5); i++) if (L || rng() < 0.62) {
        const x = lerp(-w / 2 + 0.7, w / 2 - 0.7, (i + 0.5) / k.pick(9, 5)) + rng.range(-0.2, 0.2), c = cs[(i + r * 2) % 5];
        if (L) { k.box(CANVAS, [x, y + 0.08, z - 0.4], [0.48, 0.09, 0.46], c, { faces: 'xXYZ', top: 0.88 }); continue; }
        // Stuffed cushion: round seams, a button that pulls the middle down.
        const g = 4, H = (a, b) => 0.045 + 0.11 * (Math.max(0, 1 - Math.abs(a) ** 4) * Math.max(0, 1 - Math.abs(b) ** 4)) ** 0.5 - 0.035 * Math.max(0, 1 - Math.hypot(a, b) * 1.6), t = rng.range(-0.15, 0.15);
        k.at([x, y, z - 0.42], { ry: t }, () => { k.sheet(CANVAS, g, g, (u, v) => { const a = u * 2 - 1, b = 1 - v * 2, q = 1 - 0.07 * a * a * b * b; return { p: [a * 0.25 * q, 0.04 + H(a, b), b * 0.24 * q], c: mul(c, 0.72 + H(a, b) * 2.6) }; }); k.box(CANVAS, [0, 0.055, 0], [0.47, 0.06, 0.45], mul(c, 0.72), { faces: 'xXzZ', r: 0 }); });
      }
    }
    const z = -1.62, y = 1.26;
    for (let i = 0; i <= k.pick(7, 3, 1); i++) { const x = lerp(-w / 2, w / 2, i / k.pick(7, 3, 1)); if (L) k.beam(PAINT, [x, -0.2, z], [x, y + 1.05, z], 0.08, 0.08, { colors: WHITE, end: null }); else { k.rod(PAINT, [[x, -0.2, z], [x, y + 1.12, z]], 0.045, 0.045, { sides: 7, colors: WHITE, caps: [false, false] }); k.ball(PAINT, [x, y + 1.08, z], [0.15, 0.15, 0.15], GRAIN, { sides: 8 }); } }
    k.beam(PAINT, [-w / 2, y + 1.05, z], [w / 2, y + 1.05, z], 0.08, 0.08, { colors: WHITE, end: null });
    // Banner of cloth in the five colours, laced to the rail: it hangs in shallow bellies between the lacings.
    const n = k.pick(14, 7, 2), belly = (t) => (L ? 0 : 0.045 * Math.sin(t * n * Math.PI) ** 2);
    for (const s of [1, -1]) for (let i = 0; i < n; i++) {
      const c = L > 1 ? GRAIN : i % 2 ? CREAM : cs[(i >> 1) % 5], m = k.pick(3, 1);
      k.sheet(CANVAS, m, k.pick(2, 1), (u, v) => { const t = (i + u) / n; return { p: [lerp(-w / 2, w / 2, t), lerp(y + 0.97 - belly(t) * 0.7, y + 0.25 + belly(t) * 0.5, v), z + 0.012 * s + belly(t) * Math.sin(v * Math.PI) * 1.4], c: mul(c, lerp(1.04, 0.9, v) * (1 - belly(t) * (s > 0 ? -1 : 1.5))) }; }, { flip: s > 0 });
    }
  },
});

define('town.fence', {
  description: 'Low fence of the trial hall (length 3 m along X, 1 m high): grain yellow posts with round heads, two white rails and slats.',
  radius: 1.5, params: { length: 3 },
  build(k, p) {
    const w = p.length, L = k.level;
    for (const s of [-1, 1]) { k.box(PAINT, [s * w / 2, 0.42, 0], [0.13, 1.14, 0.13], GRAIN, { faces: 'xXYzZ' }); if (!L) k.ball(PAINT, [s * w / 2, 0.96, 0], [0.2, 0.2, 0.2], '#fff3cf', { sides: 8 }); }
    if (L > 1) { for (const s of [1, -1]) { const f = [[-w / 2, 0.3, 0], [w / 2, 0.3, 0], [w / 2, 0.85, 0], [-w / 2, 0.85, 0]]; k.face(PAINT, s > 0 ? f : f.reverse(), mul('#eef1ef', 0.95)); } return; }
    for (const y of [0.28, 0.8]) k.beam(PAINT, [-w / 2, y, 0], [w / 2, y, 0], 0.05, 0.09, { colors: ['#eef1ef', '#ffffff'], end: null });
    const n = Math.round(w / 0.375);
    for (let i = 1; i < n; i += k.pick(1, 2)) {
      const x = lerp(-w / 2, w / 2, i / n);
      if (L) { k.box(PAINT, [x, 0.52, 0], [0.18, 0.74, 0.03], '#fbfcfa', { faces: 'xXYzZ' }); continue; }
      for (const s of [1, -1]) { const q = [[-0.055, 0.15], [0.055, 0.15], [0.055, 0.86], [0.035, 0.91], [0, 0.93], [-0.035, 0.91], [-0.055, 0.86]].map(([a, b]) => [x + a * s, b, s * 0.034]); k.face(PAINT, q, q.map((v) => mul('#fbfaf3', lerp(0.9, 1.02, v[1])))); }
      for (const s of [-1, 1]) { const f = [[x + s * 0.055, 0.15, s * 0.034], [x + s * 0.055, 0.15, -s * 0.034], [x + s * 0.055, 0.86, -s * 0.034], [x + s * 0.055, 0.86, s * 0.034]]; k.face(PAINT, f, mul('#e9e6dc', 0.95)); }
    }
  },
});

define('town.gate', {
  description: 'Gate of the trial hall (6 m wide opening, 5.4 m high), front towards +Z: two brick red piers on stone feet, painted timber beams with a small tiled roof, the name board in a gilt frame (sign layer), lanterns, sheaves of grain.',
  radius: 3.6, params: { w: 6 },
  signs: (p) => [1, -1].map((s) => ({ id: 'hall-gate', at: [0, 4.12, s * 0.22], ry: s > 0 ? 0 : Math.PI, w: Math.min(4.6, p.w * 0.76), h: 0.98, glow: 0.9 })),
  anchors: (p) => ({ glow: [[-p.w / 2 + 0.75, 2.95, 0.35, 1.3, 0.9], [p.w / 2 - 0.75, 2.95, 0.35, 1.3, 0.9]] }),
  build(k, p) {
    const x0 = p.w / 2 + 0.4, L = k.level, cap = mul(CREAM, 1.02);
    for (const s of [-1, 1]) {
      const x = s * x0;
      k.box(STONE, [x, -0.05, 0], [1.02, 0.95, 1.02], '#c0b7a6', { faces: 'xXYzZ', r: 0.06 });
      k.box(WALL, [x, 2, 0], [0.8, 3.2, 0.8], BRICK, { faces: 'xXYzZ', tone: [1.04, 0.86], r: 0.06 });
      if (L < 2) {
        k.box(WALL, [x, 3.5, 0], [0.98, 0.22, 0.98], cap, { faces: 'xXyYzZ', r: 0.05 });
        if (!L) {
          k.box(STONE, [x, 0.5, 0], [0.9, 0.16, 0.9], '#d6cdbb', { faces: 'xXYzZ', r: 0.04 }); k.box(WALL, [x, 3.34, 0], [0.88, 0.1, 0.88], cap, { faces: 'xXyzZ', r: 0.02 });
          for (const z of [-1, 1]) { // sunk panel with a painted ear of grain
            const at = (u, v, o) => [x + u * z, 1.95 + v, z * (0.4 + o)];
            rect(k, WALL, at, -0.24, 0.24, -1.05, 1.05, 0.004, mul(CREAM, 0.9), mul(CREAM, 1.02)); frame(k, WALL, at, -0.24, 0.24, -1.05, 1.05, 0.05, 0, 0.035, mul(BRICK, 1.12), { inner: 0.006, bevel: 0.014 });
            paintedEar(k, PAINT, at, 0, -0.85, 1.6, s * z * 0.35, '#dc9c36', { pairs: 5, stem: 0.42, o: 0.008, leaf: '#8fae52' });
          }
        }
        lantern(k, [s * (p.w / 2 - 0.75), 3.32, 0.1], 0.27, '#efb73e');
      }
      if (!L) k.at([s * (x0 + 0.78), 0, 0.2], {}, () => sheaf(k));
    }
    // The beams and the board between them.
    k.beam(WOOD, [-x0 - 0.7, 3.42, 0], [x0 + 0.7, 3.42, 0], 0.36, 0.3, { colors: OAK, tone: 0.5, end: '#edc88f', r: 0.05 });
    k.beam(WOOD, [-x0 - 0.5, 4.78, 0], [x0 + 0.5, 4.78, 0], 0.3, 0.26, { colors: OAK, tone: 0.5, end: '#edc88f', r: 0.04 });
    const w = Math.min(4.6, p.w * 0.76), B = (s) => (u, v, o) => [u * s, 4.12 + v, s * o];
    k.box(GLAZE, [0, 4.12, 0], [p.w * 0.76 + 0.16, 1.12, 0.4], '#2c4a4a', { faces: 'xXyYzZ' });
    if (L < 2) for (const s of [-1, 1]) {
      frame(k, BRASS, B(s), -w / 2, w / 2, -0.49, 0.49, 0.08, 0.18, 0.27, GILT, { inner: 0.204, bevel: 0.025 });
      for (const q of [0.72, 0.98]) k.beam(WOOD, [s * x0 * q, 3.55, 0], [s * x0 * q, 4.7, 0], 0.18, 0.18, { colors: OAK, end: null });
      if (L) continue;
      for (const [a, b, c] of [[x0 - 1.1, x0 - 0.5, JADE], [x0 - 1.2, x0 - 1.1, GILT], [x0 - 0.5, x0 - 0.4, GILT]]) for (const t of [-1, 1]) panel(k, PAINT, (u, v, o) => [s * u, 3.42 + v, s * (0.18 + o)], t > 0 ? a : -b, t > 0 ? b : -a, -0.13, 0.13, -0.005, 0.012, c, 'f', 0); // painted bands on the beam
      for (const t of [-1, 1]) stud(k, BRASS, (u, v, o) => [t * s * (x0 + 0.35) + u * s, 3.42 + v, s * (0.18 + o)], 0, 0, 0, 0.09, '#e6b75c');
    }
    tiledRoof(k, { hx: x0 + 0.95, hz: 0.95, eave: 4.86, ridge: 5.42, lift: 0.3, step: 0.42, colors: SLATE, rafters: false });
  },
});

/** Sheaf of ripe grain: a waist tied with a red cord, a full head of ears bowing outwards. */
function sheaf(k) {
  const { rng } = k, n = 12;
  k.turn(STRAW, [[0.27, 0], [0.2, 0.22], [0.125, 0.5], [0.13, 0.58], [0.2, 0.78], [0.26, 0.92], [0.16, 0.98]], n, (i, j) => mul('#f3cd76', [0.78, 0.92, 0.88, 0.95, 1.04, 1.1, 1][i] * (j % 2 ? 0.9 : 1.05)));
  k.turn(CANVAS, [[0.13, 0.47], [0.155, 0.5], [0.155, 0.57], [0.13, 0.6]], 12, (i) => mul(BRICK, [0.75, 1, 1.1, 1][i]), { cap: false });
  for (let i = 0; i < 13; i++) { // ears: a stalk that bows, a plump head, a beard
    const a = i * 2.4 + rng.range(-0.2, 0.2), q = Math.sqrt((i + 0.5) / 13), r = 0.05 + 0.17 * q, out = 0.05 + 0.24 * q, x = Math.cos(a), z = Math.sin(a), c = mul(i % 3 ? '#f0b84a' : '#f7cf6c', rng.range(0.96, 1.05)), y = 0.92 + rng.range(-0.03, 0.03) + (1 - q) * 0.1;
    const P = [[r, 0], [r + out * 0.25, 0.13], [r + out * 0.6, 0.23], [r + out, 0.24], [r + out * 1.35, 0.17], [r + out * 1.55, 0.08]].map(([d, h]) => [x * d, y + h, z * d]);
    k.rod(STRAW, P.slice(0, 2), 0.013, 0.016, { sides: 3, colors: [mul(c, 0.84), c], caps: [false, false] });
    for (const [f, t, r0, r1] of [[1, 2, 0.016, 0.052], [2, 3, 0.052, 0.054], [3, 5, 0.054, 0.006]]) k.rod(STRAW, P.slice(f, t + 1), r0, r1, { sides: 6, colors: [mul(c, 0.86), mul(c, 1.12)], caps: [false, false] });
  }
}
