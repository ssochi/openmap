// The trial hall of the town: a threshing yard of an old granary under an open roof of steel and timber. The round floor
// of the five elements, twin silos, the granary front, stands, fences and the gate.
import {
  CLAY, CLOTH, GLASS, METAL, PAINT, SLATE, STEEL, STONE, TAU, WOOD, col, define, lantern, lerp, mix, mul, panel, rect, ribbed, tiledRoof, walls, window_,
} from './town-kit.js';

const GRAIN = '#efb73e', CREAM = '#fbf4e2', OAK = ['#b9804a', '#e0ae70'], CHARCOAL = '#4c5a62';

// ------------------------------------------------------------------ the floor of the five elements

/** The elements in the order in which each feeds the next, clockwise seen from above, wood in the north. */
export const ARENA_ELEMENTS = [['mu', '#5fae57'], ['huo', '#ee7d3b'], ['tu', '#cf9b52'], ['jin', '#d5dbdf'], ['shui', '#4f9fd3']];
export const ARENA_TOP = 0.035; // height of the floor over y = 0

define('town.arena', {
  description: 'Round floor of five colours (radius 8.5 m, 3.5 cm high) for contests: sectors of tiles for wood, fire, earth, metal and water, each with its sign (leaf, flame, square, disc, drop), an inlaid star between them, a grain ear in the middle, stone rings.',
  radius: 8.5, params: { radius: 8.5 },
  signs: (p) => [{ id: 'pool', at: [0, 0.1, 0], w: p.radius * 2, h: p.radius * 2, flat: 1, glow: 2 }], // the light of the hall's lamps
  build(k, p) {
    const { rng } = k, L = k.level, R = p.radius, y = ARENA_TOP, S = TAU / 5, P = (r, a, h = y) => [Math.sin(a) * r, h, -Math.cos(a) * r]; // a: clockwise from north
    const ringTile = (r0, r1, a0, a1, h, c, c1 = c) => k.face(PAINT, [P(r0, a0, h), P(r0, a1, h), P(r1, a1, h), P(r1, a0, h)], [c1, c1, c, c]);
    const line = (a, b, w, h, c) => { const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d), nx = (-d[1] / l) * w / 2, nz = (d[0] / l) * w / 2; k.face(PAINT, [[a[0] - nx, h, a[1] - nz], [a[0] + nx, h, a[1] + nz], [b[0] + nx, h, b[1] + nz], [b[0] - nx, h, b[1] - nz]], c); };
    const seg = k.pick(8, 4, 2), rows = k.pick([1.62, 2.9, 4.2, 5.55], [1.62, 5.55], [0.2, 5.55]), gap = L ? 0 : 0.022;
    // Dark bed under the joints.
    const bed = Array.from({ length: k.pick(40, 24, 15) }, (_, i, n = k.pick(40, 24, 15)) => P(R, -(i / n) * TAU, 0.012));
    k.face(PAINT, bed, mul('#8f7d64', 0.9));
    ARENA_ELEMENTS.forEach(([, color], e) => {
      const a0 = (e - 0.5) * S, c = col(color);
      for (let i = 0; i < seg; i++) for (let j = 0; j + 1 < rows.length; j++) {
        const u0 = a0 + (i / seg) * S, u1 = a0 + ((i + 1) / seg) * S, g = gap / rows[j + 1], t = L ? 1 : rng.range(0.93, 1.06), edge = Math.min(i, seg - 1 - i) / seg;
        const pale = mix(c, CREAM, lerp(0.4, 0.12, (rows[j] - 1.6) / 4) + (edge < 0.1 && !L ? 0.05 : 0));
        ringTile(rows[j] + gap, rows[j + 1] - gap, u0 + g, u1 - g, y, mul(mix(c, CREAM, 0.06), t), mul(pale, t));
      }
      // Outer band: deep colour, with the sign of the element on a pale disc.
      const n = k.pick(8, 4, 2);
      for (let i = 0; i < n; i++) { const u0 = a0 + (i / n) * S, u1 = a0 + ((i + 1) / n) * S, g = gap / 7; ringTile(5.78, 7.42, u0 + g, u1 - g, y, mul(c, 0.86 * (L ? 1 : rng.range(0.96, 1.05))), mul(c, 0.94)); }
      if (L < 2) {
        const mid = P(6.6, e * S), disc = (r, h, q, m = k.pick(16, 10)) => k.face(PAINT, Array.from({ length: m }, (_, i) => [mid[0] + Math.sin((i / m) * TAU) * r, h, mid[2] + Math.cos((i / m) * TAU) * r]), q);
        disc(0.74, y + 0.006, mul(CREAM, 1)); emblem(k, e, mid, e * S, y + 0.012, mul(e === 3 ? '#8b98a1' : color, 0.82));
        // Arrow heads on the ring: each element feeds the next.
        const q = (e + 0.5) * S; k.face(PAINT, [P(6.05, q - 0.045, y + 0.008), P(6.6, q + 0.05, y + 0.008), P(7.15, q - 0.045, y + 0.008), P(6.6, q - 0.015, y + 0.008)], mul('#fff3c4', 1));
      }
    });
    // Stone rings and the inlaid star (which element holds which).
    const N = k.pick(50, 30, 15), circle = (r0, r1, h, c, wob = 0) => { for (let i = 0; i < N; i++) ringTile(r0, r1, (i / N) * TAU, ((i + 1) / N) * TAU, h, mul(c, 1 + (wob && !L ? rng.range(-wob, wob) : 0))); };
    circle(7.45, R - 0.02, 0.05, '#e6dcc6', 0.06);
    if (L < 2) for (let i = 0; i < N; i++) { const a = (i / N) * TAU, b = ((i + 1) / N) * TAU; k.face(STONE, [P(R, b, -0.3), P(R, a, -0.3), P(R - 0.02, a, 0.05), P(R - 0.02, b, 0.05)], [mul('#b8ad97', 0.9), mul('#b8ad97', 0.9), col('#d9cfb9'), col('#d9cfb9')]); }
    circle(5.57, 5.76, y + 0.004, CREAM);
    if (L > 1) return;
    circle(7.4, 7.47, y + 0.018, '#a88f68');
    for (let e = 0; e < 5; e++) { const a = P(5.5, e * S), b = P(5.5, (e + 2) * S); line([a[0], a[2]], [b[0], b[2]], 0.13, y + 0.003, mul(CREAM, 0.98)); }
    k.face(PAINT, Array.from({ length: k.pick(24, 14) }, (_, i, n = k.pick(24, 14)) => P(1.6, -(i / n) * TAU, y + 0.006)), mul('#f6e3ab', 1));
    circle(1.5, 1.68, y + 0.01, '#c99a4e');
    if (L) return;
    // The grain ear.
    line([0, 1.15], [0, -0.75], 0.07, y + 0.014, mul('#a9762f', 1));
    for (let i = 0; i < 9; i++) { const s = i % 2 ? 1 : -1, t = 0.45 - i * 0.16, q = i === 8 ? [0, -1.12] : [s * 0.34, t - 0.3], b = [0, t], m = [(q[0] + b[0]) / 2, (q[1] + b[1]) / 2], d = [q[0] - b[0], q[1] - b[1]]; lying(k, [b, [m[0] - d[1] * 0.28, m[1] + d[0] * 0.28], q, [m[0] + d[1] * 0.28, m[1] - d[0] * 0.28]], y + 0.016, mul('#d99a2b', 1)); }
  },
});

/** Flat shape of [x, z] points at height h, whichever way they turn: it looks up. */
function lying(k, pts, h, color) {
  let s = 0;
  pts.forEach(([x, z], i) => { const [x1, z1] = pts[(i + 1) % pts.length]; s += x * z1 - x1 * z; });
  k.face(PAINT, (s > 0 ? [...pts].reverse() : pts).map(([x, z]) => [x, h, z]), color);
}

/** Leaf, flame, square, disc in a triangle, drop: element e at `mid`, turned outwards by a. */
function emblem(k, e, mid, a, h, c) {
  const shape = (pts, q = c, dy = 0) => lying(k, pts.map(([x, z]) => [mid[0] + x * Math.cos(a) - z * Math.sin(a), mid[2] + x * Math.sin(a) + z * Math.cos(a)]), h + dy, q);
  const pale = mul(CREAM, 1);
  if (e === 0) { shape([[0, -0.55], [0.26, -0.22], [0.3, 0.1], [0.12, 0.38], [0, 0.46], [-0.12, 0.38], [-0.3, 0.1], [-0.26, -0.22]]); shape([[-0.022, -0.35], [0.022, -0.35], [0.022, 0.6], [-0.022, 0.6]], pale, 0.004); }
  else if (e === 1) { shape([[0.02, -0.58], [0.2, -0.22], [0.34, -0.26], [0.36, 0.12], [0.2, 0.42], [0, 0.48], [-0.2, 0.42], [-0.36, 0.12], [-0.28, -0.12], [-0.14, -0.08]]); shape([[0.02, -0.1], [0.15, 0.16], [0.08, 0.36], [-0.08, 0.36], [-0.14, 0.16]], pale, 0.004); }
  else if (e === 2) { shape([[-0.42, -0.42], [0.42, -0.42], [0.42, 0.42], [-0.42, 0.42]]); shape([[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]], pale, 0.004); }
  else if (e === 3) { shape([[0, -0.54], [0.5, 0.36], [-0.5, 0.36]]); shape(Array.from({ length: 10 }, (_, i) => [Math.cos((i / 10) * TAU) * 0.17, 0.08 + Math.sin((i / 10) * TAU) * 0.17]), pale, 0.004); }
  else { shape([[0, -0.58], [0.16, -0.24], [0.33, 0.04], [0.32, 0.26], [0.17, 0.44], [0, 0.48], [-0.17, 0.44], [-0.32, 0.26], [-0.33, 0.04], [-0.16, -0.24]]); shape([[-0.2, 0.08], [-0.1, 0.06], [-0.06, 0.28], [-0.14, 0.26]], pale, 0.004); }
}

// ------------------------------------------------------------------ the open roof

define('town.hallRoof', {
  description: 'Open roof of the trial hall (30 x 24 m, 9 m high), ridge along X: arched timber beams on white steel posts, two sheets of ribbed steel in grain yellow and white, a wide opening over the middle so that the sun reaches the floor, strings of little flags and lamps.',
  radius: 15, params: { w: 30, d: 24, h: 9 },
  anchors: (p) => ({ glow: [-1, 1].flatMap((s) => [-1, 0, 1].map((i) => [i * p.w * 0.3, p.h - 2.05, s * p.d * 0.31, 1.7, 0.7])) }),
  build(k, p, rng) {
    const { w, d, h } = p, L = k.level, z0 = d / 2 - 0.7, open = 7, frames = 6, eave = h - 2.3;
    const Y = (z) => eave + (h - eave) * (1 - (Math.abs(z) / (d / 2)) ** 2), xs = Array.from({ length: frames }, (_, i) => lerp(-w / 2 + 0.6, w / 2 - 0.6, i / (frames - 1)));
    for (const x of xs) {
      const n = k.pick(10, 6, 2);
      for (let i = 0; i < n; i++) { // the arch
        const a = lerp(-z0 - 0.5, z0 + 0.5, i / n), b = lerp(-z0 - 0.5, z0 + 0.5, (i + 1) / n);
        k.beam(WOOD, [x, Y(a) - 0.34, a], [x, Y(b) - 0.34, b], 0.26, L > 1 ? 0.5 : 0.52, { colors: OAK, end: i && i < n - 1 ? null : '#edc88f', tone: 0.55, vary: 0.05 });
      }
      for (const s of [-1, 1]) { // post with two raking arms
        k.rod(METAL, [[x, -0.4, s * z0], [x, eave - 0.6, s * z0]], 0.17, 0.15, { sides: 8, colors: ['#e6eaea', '#fbfcfa'], caps: [false, false] });
        if (L > 1) continue;
        k.beam(METAL, [x, eave - 2.1, s * z0], [x, Y(z0 - 2) - 0.5, s * (z0 - 2)], 0.13, 0.13, { colors: ['#e6eaea', '#fbfcfa'], end: null });
        if (!L) { k.beam(METAL, [x, eave - 1.4, s * z0], [x, Y(z0 + 0.9) - 0.4, s * (z0 + 0.9)], 0.1, 0.1, { colors: ['#e6eaea', '#fbfcfa'], end: null }); k.box(STONE, [x, 0.1, s * z0], [0.75, 0.5, 0.75], '#cfc7b6', { top: 0.86 }); k.box(PAINT, [x, 1.05, s * z0], [0.42, 1.3, 0.42], GRAIN, { faces: 'xXzZY' }); }
      }
    }
    // Purlins, then the two sheets.
    if (L < 2) for (const z of [open, (open + z0) / 2, z0 + 0.35]) for (const s of [-1, 1]) k.beam(WOOD, [-w / 2, Y(z) - 0.06, s * z], [w / 2, Y(z) - 0.06, s * z], 0.14, 0.2, { colors: OAK, tone: 0.7 });
    const nx = k.pick(15, 15, 5), nz = k.pick(3, 2, 1);
    for (const s of [-1, 1]) for (let j = 0; j < nz; j++) {
      const a = lerp(d / 2 + 0.4, open - 0.2, j / nz), b = lerp(d / 2 + 0.4, open - 0.2, (j + 1) / nz), A = [-s * (w / 2 + 0.5), Y(a) + 0.12, s * a], B = [s * (w / 2 + 0.5), Y(a) + 0.12, s * a];
      for (let i = 0; i < nx; i++) {
        const q = (t, u) => lerp(u[0], u[1], t), X = [A[0], B[0]], x0 = q(i / nx, X), x1 = q((i + 1) / nx, X), c = i % 3 === 1 ? CREAM : GRAIN;
        ribbed(k, METAL, [x0, A[1], A[2]], [x1, A[1], A[2]], [x0, Y(b) + 0.12, s * b], [x1, Y(b) + 0.12, s * b], c, { step: 1.02, rib: L ? 0 : 0.06, under: true });
      }
    }
    // White edge beams round the opening and at the eaves.
    for (const s of [-1, 1]) for (const [z, t] of [[open - 0.2, 0.3], [d / 2 + 0.4, 0.26]]) k.beam(METAL, [-w / 2 - 0.5, Y(z) + 0.1, s * z], [w / 2 + 0.5, Y(z) + 0.1, s * z], 0.16, t, { colors: ['#eef1ef', '#ffffff'], end: null });
    if (L > 1) return;
    for (const s of [-1, 1]) for (const i of [-1, 0, 1]) { // lamps
      const at = [i * w * 0.3, h - 1.75, s * d * 0.31];
      k.at(at, {}, () => { k.turn(METAL, [[0.36, -0.3], [0.14, 0], [0.05, 0.08]], k.pick(9, 6), CHARCOAL, { cap: false }); k.cobble(GLASS, [0, -0.42, 0], [0.42, 0.22, 0.42], '#fff6d6', { sides: 7 }); });
    }
    const cs = ['#5fae57', '#ee7d3b', '#e0ad5c', '#f4f6f4', '#4f9fd3']; // little flags
    for (const s of [-1, 1]) for (let r = 0; r < 2; r++) {
      const n = k.pick(24, 10), a = [-w / 2 + 1, h - 2.9, s * (r ? z0 - 0.3 : open)], b = [w / 2 - 1, h - 2.9, s * (r ? z0 - 0.3 : open)], q = (t, y = 0) => [lerp(a[0], b[0], t), a[1] - (0.2 + 0.35 * Math.abs(Math.sin(t * Math.PI * 5))) - y, a[2]];
      for (let i = 0; i < n; i++) { const t0 = (i + 0.12) / n, t1 = (i + 0.88) / n; k.face(CLOTH, [q((t0 + t1) / 2, 0.62), q(t1), q(t0)], mul(cs[i % 5], rng.range(0.95, 1.05)), [0.12, 0, 0]); }
    }
  },
});

// ------------------------------------------------------------------ silos and the old granary

define('town.silo', {
  description: 'Grain silo (radius 5.5 m, 17 m high): pale round tower with hoops, a cone of grain yellow steel, a gallery with a ring of lamps, a ladder and a loading spout; the word 满仓 painted on three sides (sign layer).',
  radius: 5.8, params: { radius: 5.5, height: 17 },
  signs: (p) => [0, 1, -1].map((i) => ({ id: 'silo', at: [0, p.height * 0.47, 0], ry: i * TAU / 3 - 0.12, w: p.radius * 0.82, h: p.height * 0.52, bend: p.radius + 0.03, glow: 0.75 })),
  anchors: (p) => ({ glow: Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * TAU + 0.3; return [Math.sin(a) * (p.radius + 0.6), p.height * 0.815, Math.cos(a) * (p.radius + 0.6), 1.5, 0.8]; }) }),
  build(k, p) {
    const { radius: R, height: H } = p, L = k.level, n = k.pick(28, 18, 10), top = H * 0.79, tone = (i, j) => mul(CREAM, [0.86, 0.96, 1, 1.02][Math.min(3, i)] * (j % 2 ? 0.985 : 1.01));
    k.turn(PAINT, [[R + 0.14, -0.8], [R + 0.14, 0.9]], n, (i, j) => mul('#b7ab95', i ? 1.02 : 0.85), { cap: false, phase: 0, smooth: false });
    k.turn(PAINT, [[R, 0.8], [R, H * 0.27], [R, H * 0.52], [R, top]], n, tone, { cap: false, phase: 0 });
    for (const [y, c, h] of [[0.95, GRAIN, 0.95], [H * 0.735, GRAIN, 0.34]]) k.turn(PAINT, [[R + 0.02, y], [R + 0.05, y + 0.03], [R + 0.05, y + h], [R + 0.02, y + h + 0.03]], n, mul(c, 1), { cap: false, phase: 0 });
    // Cone and lantern on top.
    k.turn(METAL, [[R + 0.5, top - 0.12], [R + 0.55, top + 0.08], [R * 0.52, lerp(top, H, 0.62)], [R * 0.2, H - 0.42]], n, (i, j) => mul(GRAIN, [0.75, 1.05, 1, 1.08][i] * (j % 2 ? 0.93 : 1.06)), { cap: false, phase: 0, smooth: false });
    k.turn(METAL, [[R * 0.2, H - 0.62], [R * 0.2, H - 0.12], [R * 0.27, H - 0.1], [0, H + 0.42]], k.pick(10, 8, 5), (i) => mul(i > 1 ? '#c9604a' : CREAM, 1), { cap: false });
    // Gallery with lamps.
    const y = H * 0.79, m = k.pick(18, 12, 0), Q = (a, r, v) => [Math.sin(a) * r, v, Math.cos(a) * r];
    if (L < 2) {
      k.turn(METAL, [[R, y - 0.22], [R + 0.85, y - 0.2], [R + 0.85, y - 0.08], [R, y - 0.08]], n, mul(CHARCOAL, 1.1), { cap: false, phase: 0, smooth: false });
      for (let i = 0; i < m; i++) { const a = (i / m) * TAU, b = ((i + 1) / m) * TAU; k.beam(METAL, Q(a, R + 0.8, y + 0.85), Q(b, R + 0.8, y + 0.85), 0.07, 0.07, { colors: [CREAM, CREAM], end: null }); if (!L) k.beam(METAL, Q(a, R + 0.8, y - 0.1), Q(a, R + 0.8, y + 0.85), 0.06, 0.06, { colors: [CREAM, CREAM], end: null }); }
    }
    for (let i = 0; i < k.pick(12, 12, 0); i++) k.cobble(GLASS, Q((i / 12) * TAU + 0.3, R + 0.62, y - 0.52), [0.34, 0.34, 0.34], '#fff1c2', { sides: 6, simple: L > 0 });
    if (L > 1) return;
    // Hoops, door, ladder, spout.
    for (const v of k.pick([0.34, 0.53, 0.66], [0.53])) k.turn(PAINT, [[R + 0.005, H * v], [R + 0.045, H * v + 0.05], [R + 0.005, H * v + 0.1]], n, mul('#d8cfba', 1), { cap: false, phase: 0 });
    k.at([Math.sin(0.95) * (R - 0.05), 0, Math.cos(0.95) * (R - 0.05)], { ry: 0.95 }, () => { const at = (u, v, o) => [u, v, o]; panel(k, METAL, at, -0.95, 0.95, 0, 2.35, 0, 0.2, '#c9604a', 'fulr'); if (!L) for (const u of [-0.45, 0.45]) panel(k, METAL, at, u - 0.36, u + 0.36, 0.2, 2.15, 0.2, 0.24, '#dd7a60', 'fu'); });
    const a = 2.05; // ladder in a cage
    for (const s of [-0.24, 0.24]) k.beam(METAL, [Math.sin(a) * (R + 0.25) + Math.cos(a) * s, 0.5, Math.cos(a) * (R + 0.25) - Math.sin(a) * s], [Math.sin(a) * (R + 0.25) + Math.cos(a) * s, y, Math.cos(a) * (R + 0.25) - Math.sin(a) * s], 0.06, 0.06, { colors: [CHARCOAL, CHARCOAL], end: null });
    if (!L) for (let i = 0; i < 26; i++) { const v = 0.8 + i * 0.47; k.beam(METAL, [Math.sin(a) * (R + 0.25) + Math.cos(a) * 0.24, v, Math.cos(a) * (R + 0.25) - Math.sin(a) * 0.24], [Math.sin(a) * (R + 0.25) - Math.cos(a) * 0.24, v, Math.cos(a) * (R + 0.25) + Math.sin(a) * 0.24], 0.045, 0.045, { colors: [CHARCOAL, CHARCOAL], end: null }); }
  },
});

define('town.hallFront', {
  description: 'Front of the old granary behind the trial floor (26 x 5 m, 8 m high), towards +Z: cream walls between brick red piers, a stepped gable with a grain ear, a wide wooden door on rollers, high round-topped windows, grey tiled roof. The board above the door carries the name of the hall (sign layer).',
  radius: 13, params: { w: 26, d: 5, h: 4.9 },
  signs: (p) => [{ id: 'hall-big', at: [0, 4.62, p.d / 2 + 0.36], w: 6.6, h: 1.5, glow: 0.9 }, { id: 'motto-l', at: [-3.35, 1.95, p.d / 2 + 0.29], w: 0.62, h: 3.1, glow: 0 }, { id: 'motto-r', at: [3.35, 1.95, p.d / 2 + 0.29], w: 0.62, h: 3.1, glow: 0 }],
  anchors: (p) => ({ glow: [[-4.4, 3.3, p.d / 2 + 0.6, 1.3, 0.8], [4.4, 3.3, p.d / 2 + 0.6, 1.3, 0.8]] }),
  build(k, p) {
    const { w, d, h } = p, L = k.level, W = walls(w, d), F = W.front, brick = '#c4644a', e = w / 2, z = d / 2;
    for (const n of ['front', 'back', 'left', 'right']) rect(k, PAINT, W[n], -W[n].half, W[n].half, -0.6, h, 0, mul(CREAM, 0.88), mul(CREAM, 1));
    const ridge = h + 2.05, hz = z + 0.7;
    for (const s of [-1, 1]) { const P = (q, v) => [s * e, v, s > 0 ? -q : q]; k.face(PAINT, [P(-z, h), P(z, h), P(0, ridge - 0.25)], mul(CREAM, 0.98)); }
    tiledRoof(k, { hx: e + 0.5, hz, eave: h - 0.02, ridge, lift: 0.2, step: 0.62, colors: SLATE });
    if (L < 2) panel(k, STONE, F, -e - 0.05, e + 0.05, -0.6, 0.55, 0, 0.12, '#a89f8f', 'fulr');
    for (const u of [-e + 0.35, -e + 4.2, -e + 8, e - 8, e - 4.2, e - 0.35]) { if (L > 1) rect(k, PAINT, F, u - 0.35, u + 0.35, 0, h, 0.14, brick); else { panel(k, PAINT, F, u - 0.35, u + 0.35, 0.5, h - 0.05, 0, 0.18, brick, 'flr'); panel(k, PAINT, F, u - 0.46, u + 0.46, h - 0.3, h - 0.05, 0, 0.28, mul(CREAM, 1.02)); } }
    if (L < 2) panel(k, PAINT, F, -e, e, h - 1.0, h - 0.78, 0, 0.1, brick, 'fud');
    for (const s of [-1, 1]) for (const x of [6.4, 10.7]) window_(k, F, s * x, 2.45, 1.7, 1.9, { frame: '#f7f2e4', bars: [2, 1], curtain: null, sill: '#d9cfba', hood: brick });
    // Stepped middle gable.
    const steps = [[4.55, h + 0.9], [3.2, h + 2.1], [1.8, h + 3.0]];
    for (const [u, v] of steps) { panel(k, PAINT, F, -u, u, 0.0, v, -0.5, 0.26, CREAM, 'fulr'); panel(k, PAINT, F, -u - 0.14, u + 0.14, v, v + 0.2, -0.6, 0.38, brick, L > 1 ? 'fu' : 'fudlr'); }
    for (const [u, v] of steps) k.face(PAINT, [F(u, h, -0.5), F(-u, h, -0.5), F(-u, v, -0.5), F(u, v, -0.5)], mul(CREAM, 0.9));
    panel(k, METAL, F, -3.45, 3.45, 3.78, 5.46, 0.26, 0.34, '#2f3f46', L > 1 ? 'f' : 'fudlr');
    // Grain ear in a ring.
    const m = k.pick(20, 12, 8), ear = (r, o) => Array.from({ length: m }, (_, i) => F(Math.cos((i / m) * TAU) * r, h + 1.72 + Math.sin((i / m) * TAU) * r, o));
    k.face(PAINT, ear(0.82, 0.275), mul(GRAIN, 1)); k.face(PAINT, ear(0.68, 0.285), mul('#7d3d2f', 1));
    if (!L) for (let i = 0; i < 7; i++) { const s = i === 6 ? 0 : i % 2 ? 1 : -1, v = h + 1.42 + (i >> 1) * 0.2; k.face(PAINT, [F(0, v, 0.295), F(s * 0.26 + 0.07, v + 0.18, 0.295), F(s * 0.3, v + 0.36, 0.295), F(s * 0.1 - 0.07, v + 0.24, 0.295)], mul('#ffd873', 1)); }
    // Rolling door.
    const D = 1.95;
    for (const s of [0, 1]) { const u = -D + s * D; panel(k, WOOD, F, u + 0.03, u + D - 0.03, 0, 3.3, 0.26, 0.34, '#a9764a', L ? 'f' : 'fulr'); if (!L) { for (let i = 0; i < 6; i++) rect(k, WOOD, F, u + 0.06 + i * 0.31, u + 0.33 + i * 0.31, 0.1, 3.2, 0.35, mul('#bd8752', 0.92 + (i % 3) * 0.08)); for (const v of [0.45, 2.7]) panel(k, METAL, F, u + 0.06, u + D - 0.06, v, v + 0.12, 0.34, 0.38, CHARCOAL, 'fu'); } }
    if (L < 2) { panel(k, METAL, F, -D - 1, D + 1, 3.36, 3.48, 0.26, 0.42, CHARCOAL); for (const s of [-1, 1]) { k.box(METAL, [s * 4.4, 3.55, z + 0.42], [0.4, 0.12, 0.6], CHARCOAL, { faces: 'xXyYzZ' }); k.cobble(GLASS, [s * 4.4, 3.2, z + 0.52], [0.34, 0.32, 0.34], '#fff1c2', { sides: 7 }); } }
    if (!L) k.box(STONE, [0, 0.03, z + 0.7], [5, 0.1, 0.9], '#cfc7b6', { faces: 'xXYZ' });
  },
});

// ------------------------------------------------------------------ stands, fence, gate

define('town.stand', {
  description: 'Stand of three steps along X (length 14 m, 3.2 m deep, seats 0.42 / 0.84 / 1.26 m high), looking towards +Z: warm planks on white steel, coloured cushions, a back rail with a cloth banner. The box of its footprint is solid.',
  radius: 7, params: { length: 14 },
  build(k, p, rng) {
    const w = p.length, L = k.level, cs = ['#5fae57', '#ee7d3b', '#efb73e', '#4f9fd3', '#e98a9b'];
    for (let r = 0; r < 3; r++) {
      const y = 0.42 * (r + 1), z = 1.6 - r * 1.06, d = 1.06;
      k.box(PAINT, [0, y / 2 - 0.25, z - d / 2], [w, y + 0.4, d], '#d9cbb0', { faces: 'xXZ', vary: 0.02 });
      const n = k.pick(3, 1);
      for (let i = 0; i < n; i++) k.box(WOOD, [0, y, z - (i + 0.5) * (d / n)], [w + 0.1, 0.08, (d / n) * (L ? 1 : 0.92)], mul('#d9a566', 1 + rng.range(-0.06, 0.06)), { faces: L ? 'xXYZ' : 'xXyYzZ' });
      if (L < 2) for (let i = 0; i < k.pick(9, 5); i++) if (L || rng() < 0.62) { const x = lerp(-w / 2 + 0.7, w / 2 - 0.7, (i + 0.5) / k.pick(9, 5)); k.box(CLOTH, [x + rng.range(-0.2, 0.2), y + 0.08, z - 0.4], [0.48, 0.09, 0.46], cs[(i + r * 2) % 5], { faces: 'xXYZ', top: 0.88 }); }
    }
    const z = -1.62, y = 1.26;
    for (let i = 0; i <= k.pick(7, 3, 1); i++) { const x = lerp(-w / 2, w / 2, i / k.pick(7, 3, 1)); k.beam(METAL, [x, -0.2, z], [x, y + 1.05, z], 0.08, 0.08, { colors: ['#e9eeed', '#ffffff'], end: null }); }
    k.beam(METAL, [-w / 2, y + 1.05, z], [w / 2, y + 1.05, z], 0.1, 0.1, { colors: ['#e9eeed', '#ffffff'], end: null });
    const n = k.pick(14, 7, 2); // banner of cloth in the five colours
    for (const s of [1, -1]) for (let i = 0; i < n; i++) { const a = lerp(-w / 2, w / 2, i / n), b = lerp(-w / 2, w / 2, (i + 1) / n), f = [[a, y + 0.25, z + 0.02 * s], [b, y + 0.25, z + 0.02 * s], [b, y + 0.98, z + 0.02 * s], [a, y + 0.98, z + 0.02 * s]]; k.face(PAINT, s > 0 ? f : f.reverse(), mul(L > 1 ? GRAIN : i % 2 ? CREAM : cs[(i >> 1) % 5], 1)); }
  },
});

define('town.fence', {
  description: 'Low fence of the trial hall (length 3 m along X, 1 m high): grain yellow posts with round heads, two white rails and slats.',
  radius: 1.5, params: { length: 3 },
  build(k, p) {
    const w = p.length, L = k.level, c = ['#eef1ef', '#ffffff'];
    for (const s of [-1, 1]) { k.box(PAINT, [s * w / 2, 0.42, 0], [0.13, 1.14, 0.13], GRAIN, { faces: 'xXYzZ' }); if (!L) k.cobble(PAINT, [s * w / 2, 0.98, 0], [0.2, 0.17, 0.2], '#fff3cf', { sides: 6 }); }
    if (L > 1) { for (const s of [1, -1]) { const f = [[-w / 2, 0.3, 0], [w / 2, 0.3, 0], [w / 2, 0.85, 0], [-w / 2, 0.85, 0]]; k.face(METAL, s > 0 ? f : f.reverse(), mul('#eef1ef', 0.95)); } return; }
    for (const y of [0.28, 0.8]) k.beam(METAL, [-w / 2, y, 0], [w / 2, y, 0], 0.05, 0.09, { colors: c, end: null });
    const n = Math.round(w / 0.375);
    for (let i = 1; i < n; i += k.pick(1, 2)) k.box(METAL, [lerp(-w / 2, w / 2, i / n), 0.52, 0], [k.pick(0.09, 0.18), 0.74, 0.03], '#fbfcfa', { faces: 'xXYzZ' });
  },
});

define('town.gate', {
  description: 'Gate of the trial hall (6 m wide opening, 5.4 m high), front towards +Z: two brick red piers on stone feet, a timber beam with a small tiled roof, the name board (sign layer), lanterns, sheaves of grain.',
  radius: 3.6, params: { w: 6 },
  signs: (p) => [1, -1].map((s) => ({ id: 'hall-gate', at: [0, 4.12, s * 0.22], ry: s > 0 ? 0 : Math.PI, w: Math.min(4.6, p.w * 0.76), h: 0.98, glow: 0.9 })),
  anchors: (p) => ({ glow: [[-p.w / 2 + 0.75, 2.95, 0.35, 1.3, 0.9], [p.w / 2 - 0.75, 2.95, 0.35, 1.3, 0.9]] }),
  build(k, p) {
    const x0 = p.w / 2 + 0.4, L = k.level, brick = '#c4644a', cap = mul(CREAM, 1.02);
    for (const s of [-1, 1]) {
      k.box(STONE, [s * x0, -0.05, 0], [1.02, 0.95, 1.02], '#b9b0a0', { faces: 'xXYzZ' });
      k.box(PAINT, [s * x0, 2, 0], [0.8, 3.2, 0.8], brick, { faces: 'xXYzZ', tone: [1.04, 0.86] });
      if (L < 2) { k.box(PAINT, [s * x0, 3.5, 0], [0.98, 0.22, 0.98], cap, { faces: 'xXyYzZ' }); if (!L) for (const z of [-1, 1]) k.face(PAINT, [[-0.24, 0.9, 0], [0.24, 0.9, 0], [0.24, 2.9, 0], [-0.24, 2.9, 0]].map(([a, b]) => [s * x0 + a * z, b, z * 0.41]), mul(CREAM, 0.98)); }
      if (L < 2) lantern(k, [s * (p.w / 2 - 0.75), 3.32, 0.1], 0.27, '#efb73e');
      if (!L) k.at([s * (x0 + 0.75), 0, 0.2], {}, () => sheaf(k));
    }
    k.beam(WOOD, [-x0 - 0.7, 3.42, 0], [x0 + 0.7, 3.42, 0], 0.36, 0.3, { colors: OAK, tone: 0.5 }); // the beams and board between them
    k.beam(WOOD, [-x0 - 0.5, 4.78, 0], [x0 + 0.5, 4.78, 0], 0.3, 0.26, { colors: OAK, tone: 0.5 });
    k.box(METAL, [0, 4.12, 0], [p.w * 0.76 + 0.16, 1.12, 0.4], '#2f3f46', { faces: 'xXyYzZ' });
    if (L < 2) for (const s of [-1, 1]) for (const q of [0.45, 0.85]) k.beam(WOOD, [s * lerp(0, x0, q === 0.45 ? 0.72 : 0.98), 3.55, 0], [s * lerp(0, x0, q === 0.45 ? 0.72 : 0.98), 4.7, 0], 0.18, 0.18, { colors: OAK, end: null });
    tiledRoof(k, { hx: x0 + 0.95, hz: 0.95, eave: 4.86, ridge: 5.42, lift: 0.3, step: 0.42, colors: SLATE });
  },
});

function sheaf(k) {
  const { rng } = k;
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU, r = 0.16, t = [Math.sin(a) * 0.36, 1.05 + rng.range(-0.1, 0.12), Math.cos(a) * 0.36]; k.beam(CLAY, [Math.sin(a) * r, 0, Math.cos(a) * r], [Math.sin(a) * 0.09, 0.55, Math.cos(a) * 0.09], 0.09, 0.09, { colors: ['#c79a45', '#e6bd62'], end: null }); k.beam(CLAY, [Math.sin(a) * 0.09, 0.55, Math.cos(a) * 0.09], t, 0.08, 0.08, { colors: ['#d6a94f', '#f0cb70'], end: null, taper: 1.8 }); }
  k.turn(CLOTH, [[0.13, 0.46], [0.14, 0.62]], 7, '#c4644a', { cap: false });
}
