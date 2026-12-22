// Little things off the path: what a walker finds in the wild (FINDS in data/places.js), way signs at the forks,
// barriers before the tunnels, wind wheels on the southern ridge. All of them are part of the settlement layer: they
// add no draw calls. The boards of the way signs are panels of the sign layer (signs.js).
//
//   placeFinds(map)      from the map script, after the ground is graded and before anything is planted
import { TAU, clamp, lerp } from '../../modeler/math.js';
import { hasAsset } from '../../assets/index.js';
import { CLAY, CLOTH, GLASS, LEAF, STONE, WOOD, mix, mul } from '../../assets/village-kit.js';
import { GLOW, LEAVES, METAL, PAINT, RUBBER, define } from '../../assets/town-kit.js';
import { BARRIERS, FINDS, GUIDES, PAPERS, WHEELS } from '../data/places.js';

const { PI, sin, cos } = Math;
const model = (name, def) => { if (!hasAsset(name)) define(name, def); };
const OAK = ['#7d5b3f', '#b08a60'], PALE = ['#b9925f', '#e0bd86'], RUST = ['#7a4a30', '#b8764a'];

/** Ring round the local Y axis: tyres, rims, hoops. */
const ring = (k, desc, R, r, sides, c) => k.turn(desc, [[R - r, 0], [R, -r], [R + r, 0], [R, r], [R - r, 0]], sides, c, { cap: false, phase: 0 });
/** Rounded lump standing on y: sizes across, up. */
const lump = (k, desc, [x, y, z], [w, h, d], sides, c) => k.at([x, y, z], {}, () => {
  const rows = k.pick(w < 0.12 ? 3 : 5, 3, 2), n = k.pick(sides, Math.ceil(sides * 0.7), 4);
  k.sheet(desc, n, rows, (u, v) => { const a = -u * TAU, e = (v - 0.5) * PI; return { p: [cos(a) * cos(e) * w / 2, h / 2 + sin(e) * h / 2, sin(a) * cos(e) * d / 2], c: typeof c === 'function' ? c(u, v) : mul(c, 0.82 + 0.28 * v) }; });
});
const flowers = (k, list, h, colors) => { // stems with round heads
  if (k.level > 1) return;
  list.forEach(([x, y, z], i) => { const H = h * (0.7 + 0.3 * ((i * 7) % 5) / 4); k.beam(LEAF, [x, y, z], [x * 1.1, y + H, z * 1.1], 0.015, 0.015, { colors: LEAVES, end: null }); lump(k, CLAY, [x * 1.1, y + H, z * 1.1], [0.1, 0.07, 0.1], 6, colors[i % colors.length]); });
};

// ------------------------------------------------------------------ things to find

model('find.slipper', {
  description: 'Thick mossy log (3 m along X) with one orange clog on top.', radius: 1.4,
  build(k) {
    const bark = ['#5f4836', '#8f7355'];
    k.rod(WOOD, [[-1.5, 0.3, 0], [0, 0.36, 0.06], [1.5, 0.3, -0.04]], 0.42, 0.34, { sides: 9, colors: bark, end: '#d8b684' });
    k.rod(WOOD, [[0.7, 0.5, 0.1], [0.95, 0.95, 0.34]], 0.09, 0.06, { sides: 5, colors: bark });
    k.sheet(LEAF, k.pick(7, 4, 2), 3, (u, v) => { const a = (v - 0.5) * 1.7, x = lerp(-1.3, 0.55, u), r = 0.415 - 0.02 * Math.abs(v - 0.5) + 0.03 * sin(u * 20) * (v > 0.3 && v < 0.7 ? 1 : 0); return { p: [x, 0.33 + cos(a) * r, -sin(a) * r + 0.02], c: mix('#6f9a42', '#9cc255', 0.5 + 0.5 * sin(u * 13 + v * 5)) }; }, { flip: true });
    k.at([-0.2, 0.75, 0], { ry: 0.5 }, () => {
      const c = '#f0803c';
      lump(k, CLAY, [0, 0, 0], [0.36, 0.06, 0.16], 9, mul(c, 0.8));
      k.sheet(CLAY, k.pick(6, 4, 3), k.pick(4, 3, 2), (u, v) => { const x = lerp(0.0, 0.18, v), a = u * PI, w = 0.085 * Math.sqrt(1 - (v * 0.96) ** 3); return { p: [x, 0.03 + sin(a) * lerp(0.115, 0.03, v * v), cos(a) * w], c: mul(c, 0.9 + 0.25 * sin(a)) }; }, { flip: true });
      if (!k.level) { for (const [x, z] of [[0.05, 0.03], [0.05, -0.03], [0.1, 0]]) lump(k, CLAY, [x, 0.115 - x * 0.25, z], [0.026, 0.016, 0.026], 5, '#8f4520'); k.rod(CLAY, [[0.02, 0.06, 0.082], [-0.13, 0.12, 0.05], [-0.16, 0.12, 0], [-0.13, 0.12, -0.05], [0.02, 0.06, -0.082]], 0.014, 0.014, { sides: 4, colors: [mul(c, 0.9), c], end: null }); }
    });
  },
});

model('find.tea', {
  description: 'Sawn stump laid as a tea table for somebody very small: leaf mats, acorn cups, a pot; four mushroom stools around it.', radius: 1.2,
  build(k, p, rng) {
    k.turn(WOOD, [[0.72, -0.2], [0.56, 0.08], [0.48, 0.24], [0.47, 0.42]], k.pick(12, 8, 6), (i, j) => mul('#8a694a', 0.8 + 0.12 * i + 0.1 * (j % 2)), { cap: false, wobble: 0.05 });
    k.turn(WOOD, [[0.47, 0.42], [0.36, 0.425], [0.24, 0.43], [0.1, 0.432], [0, 0.433]], k.pick(12, 8, 6), (i) => mul('#dcb884', i % 2 ? 0.86 : 1.04), { cap: false });
    for (let i = 0; i < 4; i++) {
      const a = 0.6 + (i / 4) * TAU, x = cos(a), z = sin(a);
      k.at([x * 0.95, -0.03, z * 0.95], {}, () => { k.turn(CLAY, [[0.07, 0], [0.055, 0.18]], 6, '#f3e6cd', { cap: false }); k.turn(CLAY, [[0.03, 0.15], [0.17, 0.17], [0.17, 0.21], [0.1, 0.27], [0, 0.29]], k.pick(9, 6, 5), (j, q) => mul(['#e0553c', '#e98a4a', '#d9a441', '#c8604a'][i], j === 0 ? 0.6 : 0.9 + 0.12 * (q % 2)), { cap: false }); });
      if (k.level) continue;
      k.at([x * 0.31, 0.435, z * 0.31], { ry: -a }, () => {
        k.face(LEAF, [[-0.13, 0.004, 0], [0, 0.004, 0.07], [0.13, 0.004, 0], [0, 0.004, -0.07]], ['#5c9a45', '#8fc25a', '#5c9a45', '#7fb450'].map((c) => mix(c, c, 0)));
        k.turn(WOOD, [[0.02, 0], [0.04, 0.02], [0.045, 0.05]], 7, '#8a5a34'); k.turn(CLAY, [[0.036, 0.051], [0, 0.0515]], 7, '#c9963c', { cap: false });
      });
    }
    lump(k, CLAY, [0, 0.43, 0], [0.17, 0.13, 0.17], 9, '#4f9a94');
    if (!k.level) { lump(k, CLAY, [0, 0.55, 0], [0.04, 0.04, 0.04], 5, '#f2c14c'); k.rod(CLAY, [[0.07, 0.48, 0], [0.14, 0.53, 0]], 0.015, 0.01, { sides: 4, colors: ['#4f9a94', '#6fb8b0'] }); }
  },
});

model('find.telescope', {
  description: 'Coin telescope (1.5 m) on a round foot, looking along +Z.', radius: 0.35,
  build(k) {
    const n = k.pick(10, 7, 5);
    k.turn(METAL, [[0.3, -0.2], [0.3, 0.07], [0.08, 0.12], [0.07, 1.05], [0.14, 1.1], [0.14, 1.16]], n, '#3b8d92');
    k.at([0, 1.32, 0], { rx: PI / 2 - 0.05 }, () => {
      k.turn(METAL, [[0.07, -0.36], [0.09, -0.34], [0.1, -0.1], [0.15, -0.04], [0.16, 0.3], [0.18, 0.31], [0.18, 0.37]], n, (i) => mul(i > 2 ? '#e9efe9' : '#3b8d92', 1), { cap: false });
      k.turn(PAINT, [[0.18, 0.35], [0, 0.351]], n, '#26343a', { cap: false });
    });
    k.box(METAL, [0, 1.12, -0.13], [0.16, 0.16, 0.1], '#f2c14c', { faces: 'xXyYzZ' });
    k.box(STONE, [0, 0.04, -0.62], [0.6, 0.2, 0.4], '#cfc7b6', { faces: 'xXYzZ' });
  },
});

model('find.bicycle', {
  description: 'Old roadster (1.8 m along X) leaning on a post, rusty, flowers growing out of its basket and through its wheels.', radius: 0.9,
  build(k) {
    const R = 0.33, n = k.pick(16, 10, 6), frame = ['#2f5f5a', '#4a8a80'], tube = (a, b, r = 0.018) => k.rod(METAL, [a, b], r, r, { sides: 5, colors: frame, caps: [false, false] });
    k.rod(WOOD, [[0.1, -0.4, -0.42], [0.1, 1.15, -0.32]], 0.07, 0.06, { sides: 6, colors: OAK });
    k.at([0, 0, 0], { rx: -0.2 }, () => {
      for (const x of [-0.56, 0.56]) k.at([x, R - 0.05, 0], { rx: PI / 2 }, () => { ring(k, METAL, R, 0.026, n, RUBBER); if (k.level < 2) ring(k, METAL, R - 0.035, 0.012, n, '#c08a5a'); if (!k.level) for (let i = 0; i < 6; i++) { const a = (i / 6) * PI; k.beam(METAL, [cos(a) * 0.3, 0, sin(a) * 0.3], [-cos(a) * 0.3, 0, -sin(a) * 0.3], 0.007, 0.007, { colors: ['#9a8a78', '#c4b49c'], end: null }); } });
      const y = R - 0.05, seat = [-0.24, 0.84, 0], crank = [-0.08, y - 0.02, 0], head = [0.36, 0.86, 0];
      tube([-0.56, y, 0], crank); tube([-0.56, y, 0], [-0.21, 0.74, 0]); tube(crank, seat); tube(crank, [0.38, 0.7, 0], 0.022); tube([-0.21, 0.74, 0], [0.36, 0.8, 0], 0.022); tube([0.56, y, 0], [0.35, 0.95, 0], 0.02);
      k.rod(METAL, [[0.22, 0.98, 0.27], [0.36, 0.97, 0.12], [0.36, 0.97, -0.12], [0.22, 0.98, -0.27]], 0.014, 0.014, { sides: 5, colors: ['#a8a196', '#d6d0c4'] });
      lump(k, CLAY, [-0.26, 0.84, 0], [0.27, 0.08, 0.17], 8, '#7a4a30');
      if (k.level < 2) { k.box(METAL, [-0.58, 0.68, 0], [0.4, 0.02, 0.16], '#7a5a42', { faces: 'yYxXzZ' }); for (const x of [-0.56, 0.56]) k.sheet(METAL, 6, 1, (u, v) => { const a = lerp(0.35, 2.6, u); return { p: [x - cos(a) * (R + 0.045), y + sin(a) * (R + 0.045), (v - 0.5) * 0.07], c: mix(RUST[0], RUST[1], u) }; }); }
      for (const [z, x, h, d] of [[-0.12, 0.6, 0.24, 0.02], [0.12, 0.6, 0.24, 0.02]]) k.box(WOOD, [x, 0.8, z], [0.34, h, d], '#c79a5c', { faces: 'xXyYzZ' });
      for (const x of [0.44, 0.76]) k.box(WOOD, [x, 0.8, 0], [0.02, 0.24, 0.24], '#b98a4e', { faces: 'xXyYzZ' });
      lump(k, LEAF, [0.6, 0.82, 0], [0.36, 0.2, 0.28], 8, LEAVES[1]);
      flowers(k, [[0.5, 0.95, 0.04], [0.58, 0.97, -0.05], [0.66, 0.95, 0.05], [0.54, 0.97, -0.02], [0.68, 0.93, -0.06]].map(([x, y2, z]) => [x, y2 - 0.02, z]), 0.16, ['#f2788c', '#fff3d0', '#ffd05a', '#c79be0']);
    });
    flowers(k, [[-0.7, 0, 0.12], [-0.45, 0, 0.16], [0.4, 0, 0.14], [0.72, 0, 0.1], [0.55, 0, -0.2]], 0.45, ['#fff3d0', '#ffd05a', '#f2788c']);
  },
});

model('find.sofa', {
  description: 'Red sofa (2.1 m along X, front +Z) out in the open with a standing lamp, a crate for a table and two cushions.', radius: 1.5,
  anchors: () => ({ glow: [[-1.42, 1.55, -0.25, 0.8, 0.9]] }),
  build(k) {
    const red = '#c94f3d', n = { detail: 'fabric' }, SOFT = { ...CLAY, ...n };
    k.box(SOFT, [0, 0.28, 0.06], [1.9, 0.3, 0.8], mul(red, 0.86), { faces: 'xXYzZ' });
    for (const s of [-1, 1]) { lump(k, SOFT, [s * 0.46, 0.38, 0.1], [0.94, 0.24, 0.84], 10, red); k.at([s * 0.99, 0.5, 0.05], { rx: PI / 2 }, () => k.turn(SOFT, [[0.13, -0.42], [0.16, -0.38], [0.16, 0.38], [0.13, 0.42]], k.pick(9, 6, 5), mul(red, 1.05), { bottom: true })); k.box(SOFT, [s * 0.99, 0.26, 0.05], [0.24, 0.44, 0.78], mul(red, 0.9), { faces: 'xXzZ' }); for (const z of [-0.26, 0.4]) k.box(WOOD, [s * 0.84, 0.02, z], [0.08, 0.24, 0.08], '#6d4a36', { faces: 'xXzZ' }); }
    k.at([0, 0.42, -0.36], { rx: -0.2 }, () => { k.box(SOFT, [0, 0.24, 0], [1.9, 0.62, 0.22], mul(red, 0.96), { faces: 'xXYzZ' }); for (const s of [-1, 1]) lump(k, SOFT, [s * 0.46, 0.02, 0.1], [0.92, 0.58, 0.2], 10, mul(red, 1.06)); });
    k.at([-0.62, 0.58, 0.02], { rx: -0.35, rz: 0.3 }, () => lump(k, SOFT, [0, 0, 0], [0.42, 0.4, 0.14], 8, '#f2c14c'));
    k.at([0.66, 0.56, 0.06], { rx: -0.3, rz: -0.2 }, () => lump(k, SOFT, [0, 0, 0], [0.4, 0.38, 0.14], 8, '#4f9a94'));
    k.at([-1.42, 0, -0.25], {}, () => {
      k.turn(METAL, [[0.17, -0.1], [0.17, 0.03], [0.022, 0.06], [0.022, 1.62]], k.pick(8, 6, 4), '#5a4a3a');
      k.turn({ ...GLASS, side: 'double' }, [[0.27, 1.4], [0.16, 1.76]], k.pick(10, 7, 5), '#ffd98a', { cap: false });
    });
    k.box(WOOD, [1.6, 0.18, 0.35], [0.46, 0.42, 0.42], '#c79a5c', { faces: 'xXYzZ' });
    if (k.level < 2) { k.at([1.55, 0.39, 0.33], {}, () => k.turn(CLAY, [[0.04, 0], [0.055, 0.1]], 7, '#fdf9ee')); k.box(PAINT, [1.72, 0.41, 0.42], [0.14, 0.035, 0.2], '#4f9fd3', { faces: 'xXYzZ' }); }
  },
});

model('find.vending', {
  description: 'Vending machine (1.9 m, front +Z) in the woods, moss on its roof, a cable that ends in the ground; lit.', radius: 0.7,
  anchors: () => ({ glow: [[0, 1.2, 0.55, 1.1, 1]] }),
  signs: () => [{ id: '竹风汽水', at: [0, 1.73, 0.425], w: 0.92, h: 0.2, glow: 0.8 }],
  build(k, p, rng) {
    const body = '#2f8f86';
    k.box(METAL, [0, 0.93, 0], [1.1, 1.9, 0.8], body, { faces: 'xXYzZ', vary: 0.02 });
    k.box(PAINT, [0, 1.73, 0.405], [1.0, 0.24, 0.03], '#f7efdc', { faces: 'xXyYZ' });
    k.box(GLASS, [-0.08, 1.12, 0.405], [0.86, 0.9, 0.02], '#dff0ea', { faces: 'Z', tone: [1, 0.92] });
    if (k.level < 2) for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) k.box(GLASS, [-0.42 + i * 0.136, 0.83 + r * 0.29, 0.43], [0.085, 0.17, 0.05], ['#e8583f', '#f2b23e', '#5fae57', '#4f9fd3', '#f08fa8', '#8f6fc0'][(i * 5 + r * 2) % 6], { faces: 'xXYZ' });
    k.box(PAINT, [0.44, 1.15, 0.41], [0.13, 0.42, 0.03], '#33474a', { faces: 'xXyYZ' });
    if (!k.level) { k.box(GLOW, [0.44, 1.27, 0.43], [0.06, 0.04, 0.01], '#7fe08a', { faces: 'Z' }); k.box(METAL, [0.44, 1.08, 0.43], [0.07, 0.02, 0.01], '#e9efe9', { faces: 'Z' }); }
    k.box(PAINT, [-0.08, 0.36, 0.405], [0.7, 0.22, 0.02], '#25363a', { faces: 'Z' });
    lump(k, LEAF, [-0.2, 1.83, -0.05], [0.8, 0.13, 0.6], 10, '#7fa648'); lump(k, LEAF, [0.35, 1.84, 0.1], [0.4, 0.1, 0.4], 8, '#93b956');
    k.rod(CLAY, [[0.55, 0.2, -0.3], [0.8, 0.04, -0.25], [1.05, 0.05, 0.0], [1.2, -0.12, 0.1]], 0.02, 0.02, { sides: 5, colors: ['#2c3032', '#3f4548'], end: null });
    flowers(k, [[-0.66, 0, 0.3], [-0.7, 0, 0.1], [0.68, 0, 0.36], [-0.3, 0, 0.55]], 0.4, ['#fff3d0', '#f2788c', '#ffd05a']);
  },
});

/** A frog looking along +Z, about 0.26 m long. */
const frog = (k, at, ry, s, c) => k.at(at, { ry, s }, () => {
  lump(k, CLAY, [0, 0, 0], [0.24, 0.17, 0.26], 9, (u, v) => (v < 0.35 ? mul('#eef0b8', 0.9) : mul(c, 0.85 + 0.3 * v)));
  if (k.level < 2) for (const q of [-1, 1]) {
    lump(k, CLAY, [q * 0.065, 0.13, 0.055], [0.075, 0.075, 0.075], 7, c);
    if (!k.level) { lump(k, CLAY, [q * 0.072, 0.145, 0.078], [0.048, 0.05, 0.035], 6, '#fffdf0'); lump(k, CLAY, [q * 0.074, 0.156, 0.098], [0.024, 0.028, 0.014], 5, '#22302a'); lump(k, CLAY, [q * 0.12, 0, -0.03], [0.09, 0.09, 0.17], 6, mul(c, 0.85)); lump(k, CLAY, [q * 0.085, -0.005, 0.12], [0.07, 0.035, 0.08], 5, mul(c, 0.95)); }
  }
  if (!k.level) k.beam(CLAY, [-0.05, 0.095, 0.122], [0.05, 0.095, 0.122], 0.008, 0.008, { colors: ['#3a5a34', '#3a5a34'], end: null });
});
model('find.frogs', {
  description: 'Choir of six frogs on flat stones in shallow water (y = 0 is the water), the conductor on a higher one with a twig; they face each other.', radius: 1.6,
  build(k, p, rng) {
    const G = ['#6fb04a', '#8cc45a', '#5a9d56', '#a3c653', '#78b86a', '#63a64a'];
    const slab = (x, z, r, h) => k.at([x, 0, z], {}, () => k.turn(STONE, [[r * 0.9, -1.9], [r * 1.04, h * 0.4], [r * 0.94, h]], k.pick(9, 7, 5), (i, j) => mul('#b9b2a0', [0.55, 0.9, 1.08][i] * (0.95 + 0.08 * (j % 2))), { wobble: 0.07 }));
    slab(0, 1.05, 0.34, 0.34); frog(k, [0, 0.34, 1.05], PI, 1.25, '#4f9a64');
    k.rod(WOOD, [[0.14, 0.5, 0.92], [0.3, 0.74, 0.8]], 0.012, 0.008, { sides: 4, colors: OAK });
    for (let i = 0; i < 6; i++) { const a = -1.05 + (i / 5) * 2.1, back = i % 2 ? 0.45 : 0, x = sin(a) * (1.35 + back * 0.3), z = 1.05 - cos(a) * (1.35 + back); slab(x, z, 0.24, 0.1 + back * 0.22); frog(k, [x, 0.1 + back * 0.22, z], -a, 1, G[i]); }
  },
});

model('find.jetty', {
  description: 'Short plank landing (4 m along Z, water at y = 0, shore at -Z) with a fishing rod on a fork, a bucket, a folding stool and a straw hat.', radius: 1.8,
  build(k, p, rng) {
    for (const z of [-1.8, 0, 1.8]) for (const x of [-0.6, 0.6]) k.rod(WOOD, [[x, -1.8, z], [x, 0.62, z]], 0.08, 0.075, { sides: 6, colors: OAK });
    for (const x of [-0.55, 0.55]) k.beam(WOOD, [x, 0.4, -2.2], [x, 0.4, 2.1], 0.1, 0.12, { colors: OAK });
    const n = k.pick(15, 8, 4); for (let i = 0; i < n; i++) { const z = lerp(-2.15, 2.05, (i + 0.5) / n); k.box(WOOD, [rng.range(-0.04, 0.04), 0.49, z], [1.45, 0.06, 4.2 / n - 0.04], mul('#b9966a', rng.range(0.85, 1.12)), { faces: 'xXyYzZ' }); }
    k.rod(WOOD, [[0.42, 0.5, 1.1], [0.5, 1.0, 2.2], [0.56, 1.6, 4.1]], 0.02, 0.008, { sides: 5, colors: ['#c79a4c', '#e6c884'] });
    k.beam(PAINT, [0.56, 1.6, 4.1], [0.6, 0.02, 4.5], 0.008, 0.008, { colors: ['#f3f1ea', '#f3f1ea'], end: null }); lump(k, CLAY, [0.6, -0.03, 4.5], [0.09, 0.11, 0.09], 6, '#e8583f');
    k.beam(WOOD, [0.45, 0.5, 1.5], [0.45, 0.78, 1.5], 0.03, 0.03, { colors: OAK });
    k.at([-0.42, 0.52, 1.45], {}, () => { k.turn(METAL, [[0.12, 0], [0.17, 0.3], [0.18, 0.31]], k.pick(10, 7, 5), '#5f9fc4', { cap: false }); k.turn(PAINT, [[0.165, 0.24], [0, 0.241]], k.pick(10, 7, 5), '#a8d6d6', { cap: false }); });
    k.at([0.05, 0.52, 0.75], {}, () => { for (const s of [-1, 1]) { k.beam(METAL, [s * 0.17, 0, -0.15], [s * 0.17, 0.36, 0.15], 0.025, 0.025, { colors: ['#8a9396', '#c4ccce'] }); k.beam(METAL, [s * 0.17, 0, 0.15], [s * 0.17, 0.36, -0.15], 0.025, 0.025, { colors: ['#8a9396', '#c4ccce'] }); } k.box(CLAY, [0, 0.37, 0], [0.4, 0.03, 0.34], '#e0553c', { faces: 'xXyYzZ' });
      k.at([0, 0.39, 0], {}, () => k.turn(CLAY, [[0.26, 0], [0.13, 0.035], [0.11, 0.14], [0, 0.17]], k.pick(11, 7, 5), (i) => mul('#dcb866', [0.9, 0.8, 1, 1.1][i]), { cap: false })); });
  },
});

model('find.cottage', {
  description: 'House for somebody half a metre tall: whitewashed walls, a grey tiled roof with lifted corners, a red door, a lit window, a bench with two oranges, on a flat stone. Front +Z.', radius: 0.9,
  anchors: () => ({ glow: [[0.28, 0.5, 0.42, 0.5, 0.9]] }),
  build(k) {
    k.turn(STONE, [[0.95, -0.4], [0.92, 0.1], [0.84, 0.17]], k.pick(11, 8, 6), (i, j) => mul('#b3ab99', [0.6, 0.95, 1.1][i] * (0.94 + 0.1 * (j % 2))), { wobble: 0.05 });
    k.box(CLAY, [0, 0.45, 0], [0.92, 0.58, 0.66], '#fbf3e0', { faces: 'xXzZ', vary: 0.02 });
    k.box(STONE, [0, 0.2, 0], [0.96, 0.1, 0.7], '#8f8b80', { faces: 'xXzZ' });
    const N = k.pick(8, 5, 3), roof = (s) => k.sheet(CLAY, N, k.pick(4, 3, 2), (u, v) => { const x = lerp(-0.66, 0.66, u) * lerp(1, 0.9, v), e = 0.5 * (1 - v); return { p: [x, 0.72 + 0.36 * v ** 0.8 + 0.09 * Math.abs(2 * u - 1) ** 3 * (1 - v), s * e], c: mul('#5f7078', (Math.round(u * N) % 2 ? 0.82 : 1.12) * (0.9 + 0.2 * v)) }; }, { flip: s < 0 });
    roof(1); roof(-1);
    k.beam(CLAY, [-0.62, 1.1, 0], [0.62, 1.1, 0], 0.08, 0.08, { colors: ['#4a5960', '#6b7c84'] });
    for (const x of [-0.46, 0.46]) k.face(CLAY, x < 0 ? [[x, 0.74, -0.33], [x, 0.74, 0.33], [x, 1.02, 0]] : [[x, 0.74, 0.33], [x, 0.74, -0.33], [x, 1.02, 0]], mul('#fbf3e0', 0.95));
    k.box(WOOD, [-0.12, 0.37, 0.335], [0.24, 0.4, 0.03], '#c4402f', { faces: 'xXYZ' });
    if (k.level < 2) { k.box(METAL, [-0.04, 0.38, 0.355], [0.03, 0.03, 0.02], '#f2c14c', { faces: 'xXyYZ' }); k.box(WOOD, [0.28, 0.5, 0.335], [0.24, 0.22, 0.02], '#8a5a34', { faces: 'xXyYZ' }); for (const [x, y] of [[0.225, 0.45], [0.335, 0.45], [0.225, 0.55], [0.335, 0.55]]) k.box(GLASS, [x, y, 0.348], [0.09, 0.08, 0.01], '#ffdf96', { faces: 'Z' }); }
    k.box(WOOD, [0.3, 0.27, 0.58], [0.42, 0.04, 0.16], '#c79a5c', { faces: 'xXyYzZ' }); for (const x of [0.13, 0.47]) k.box(WOOD, [x, 0.2, 0.58], [0.04, 0.12, 0.12], '#96622f', { faces: 'xXzZ' });
    if (k.level < 2) for (const x of [0.22, 0.36]) { lump(k, CLAY, [x, 0.29, 0.58], [0.11, 0.1, 0.11], 8, '#f7962e'); if (!k.level) lump(k, LEAF, [x, 0.385, 0.58], [0.05, 0.015, 0.03], 5, '#5c9a45'); }
    flowers(k, [[-0.7, 0.1, 0.3], [-0.62, 0.1, 0.5], [-0.75, 0.1, 0.05]], 0.24, ['#f2788c', '#fff3d0', '#c79be0']);
  },
});

model('find.bathtub', {
  description: 'Enamel bathtub (1.7 m along X) on lion feet full of clear water, a yellow duck and petals on it, a tap on a bamboo pole.', radius: 1,
  build(k) {
    const N = k.pick(18, 12, 8), shell = (r0, y0, r1, y1, c0, c1, inside) => k.sheet(CLAY, N, 1, (u, v) => { const a = u * TAU * (inside ? 1 : -1), r = lerp(r0, r1, v); return { p: [cos(a) * (0.42 + r), lerp(y0, y1, v), sin(a) * r * 1.02], c: mix(c0, c1, v) }; });
    shell(0.2, 0.14, 0.4, 0.62, '#cfe0dc', '#fbfdf8', false); shell(0.4, 0.62, 0.43, 0.67, '#fbfdf8', '#ffffff', false); shell(0.36, 0.66, 0.43, 0.67, '#e6f0ec', '#ffffff', true); shell(0.3, 0.4, 0.36, 0.66, '#bcd8d4', '#e6f0ec', true);
    k.sheet({ ...PAINT, specular: 0.4 }, N, 1, (u, v) => { const a = u * TAU, r = (1 - v) * 1; return { p: [cos(a) * 0.74 * r, 0.55, sin(a) * 0.335 * r], c: mix('#8fd3d6', '#c9efe9', v) }; }, { flip: true });
    for (const x of [-0.5, 0.5]) for (const z of [-0.22, 0.22]) lump(k, METAL, [x, -0.04, z], [0.13, 0.24, 0.13], 6, '#c9a24a');
    k.at([-0.2, 0.52, 0.04], { ry: 0.6 }, () => { lump(k, CLAY, [0, 0, 0], [0.16, 0.12, 0.22], 9, '#ffcf3a'); lump(k, CLAY, [0, 0.085, 0.06], [0.11, 0.11, 0.11], 8, '#ffd84e'); lump(k, CLAY, [0, 0.12, 0.125], [0.06, 0.025, 0.06], 5, '#f0803c'); if (!k.level) for (const s of [-1, 1]) lump(k, CLAY, [s * 0.034, 0.135, 0.103], [0.016, 0.02, 0.014], 5, '#2a2523'); });
    if (k.level < 2) for (const [x, z, c] of [[0.2, 0.1, '#f3a6c0'], [0.36, -0.1, '#fbd3df'], [-0.45, -0.12, '#f3a6c0'], [0.05, -0.18, '#fbd3df']]) k.turn(CLAY, [[0.045, 0.556], [0, 0.566]], 6, c, { cap: false });
    k.at([0.95, 0, 0], {}, () => { k.rod(WOOD, [[0.05, -0.3, 0], [0.02, 1.25, 0]], 0.045, 0.04, { sides: 6, colors: ['#7ba34e', '#b9d070'] }); k.rod(WOOD, [[0.05, 1.08, 0], [-0.42, 0.94, 0]], 0.035, 0.03, { sides: 6, colors: ['#8db45a', '#c9d568'] }); k.beam(PAINT, [-0.4, 0.92, 0], [-0.43, 0.56, 0], 0.02, 0.02, { colors: ['#d8f2f0', '#ffffff'], end: null }); });
  },
});

model('find.scarecrow', {
  description: 'Scarecrow in a rider\'s yellow helmet and vest (1.9 m), arms wide, a small bird on one hand.', radius: 0.4,
  build(k) {
    k.rod(WOOD, [[0, -0.3, 0], [0.02, 1.5, 0]], 0.045, 0.04, { sides: 5 }); k.rod(WOOD, [[-0.75, 1.24, 0], [0.75, 1.18, 0]], 0.032, 0.028, { sides: 5 });
    const n = k.pick(10, 7, 5);
    k.turn({ ...CLOTH, wind: 0 }, [[0.3, 0.5], [0.26, 0.85], [0.25, 1.15], [0.15, 1.34], [0.07, 1.4]], n, (i, j) => mul(i === 1 || i === 3 ? '#e9efe9' : '#ffc42e', (j % 2 ? 0.88 : 1.05)), { cap: false, wobble: 0.04 });
    for (const s of [-1, 1]) { k.rod(CLAY, [[s * 0.2, 1.23, 0], [s * 0.62, 1.2, 0]], 0.1, 0.08, { sides: 6, colors: ['#4a7fb0', '#7fa8dc'] }); if (k.level < 2) for (let i = 0; i < 4; i++) k.beam(CLAY, [s * 0.62, 1.2, 0], [s * 0.86, 1.17 + 0.07 * sin(i * 1.7), 0.08 * cos(i * 1.7)], 0.025, 0.025, { colors: ['#b48f45', '#e2c678'], end: null }); }
    lump(k, CLAY, [0.02, 1.38, 0], [0.3, 0.32, 0.3], 9, '#ddc79a');
    k.at([0.02, 1.54, -0.01], { rx: -0.08 }, () => { k.turn(METAL, [[0.19, -0.03], [0.2, 0.04], [0.16, 0.15], [0.08, 0.21], [0, 0.22]], n, '#ffc42e', { cap: false }); k.box(METAL, [0, 0.0, 0.2], [0.24, 0.03, 0.1], '#33474a', { faces: 'xXyYZ' }); if (!k.level) for (const s of [-1, 1]) k.beam(METAL, [s * 0.09, 0.19, 0], [s * 0.13, 0.34, 0], 0.03, 0.03, { colors: ['#e8583f', '#e8583f'], end: '#e8583f' }); });
    if (k.level < 2) { for (const s of [-1, 1]) lump(k, CLAY, [0.02 + s * 0.06, 1.5, 0.135], [0.035, 0.045, 0.02], 5, '#2a2523'); k.beam(CLAY, [-0.04, 1.45, 0.147], [0.08, 1.46, 0.147], 0.01, 0.01, { colors: ['#8f4a34', '#8f4a34'], end: null }); lump(k, CLAY, [0.72, 1.22, 0], [0.1, 0.12, 0.17], 7, '#5f9fc4'); lump(k, CLAY, [0.72, 1.31, 0.06], [0.08, 0.08, 0.08], 6, '#4a8fb8'); lump(k, CLAY, [0.72, 1.335, 0.105], [0.02, 0.02, 0.04], 4, '#f0a03c'); }
  },
});

model('find.kite', {
  description: 'Swallow kite caught at the top of a bare pole (5 m); the kite sways, its tails flutter.', radius: 0.3,
  build(k) {
    k.rod(WOOD, [[0, -0.4, 0], [0.05, 2.4, 0.03], [0, 4.9, 0]], 0.08, 0.045, { sides: 6, colors: OAK });
    const mv = { kind: 'rock', pivot: [0, 4.6, 0], axis: [0, 0, 1], amp: 0.16 }, K = { ...CLOTH, move: mv }, q = [0, 4.75, 0.12];
    const wing = (s) => k.sheet(K, k.pick(7, 4, 2), 2, (u, v) => { const x = s * u * 1.35, top = 0.42 + 0.34 * sin(u * 2.4), low = lerp(-0.05, 0.36, u ** 0.7); return { p: [q[0] + x, q[1] + lerp(low, top, v), q[2] + 0.12 * u * u], c: mix(u < 0.35 ? '#e0553c' : u < 0.7 ? '#ffd05a' : '#e0553c', '#fff3d0', v > 0.4 && v < 0.6 && u > 0.3 && u < 0.8 ? 0.7 : 0), w: 0.12 * u }; }, { flip: s < 0 });
    wing(1); wing(-1);
    k.sheet(K, 1, 3, (u, v) => ({ p: [q[0] + (u - 0.5) * lerp(0.16, 0.36, v), q[1] + lerp(-0.3, 0.62, v), q[2] + 0.02], c: mix('#2f5f8a', '#4f9fd3', v), w: 0 }));
    for (const s of [-1, 1]) k.sheet(K, 1, k.pick(8, 4, 2), (u, v) => ({ p: [q[0] + s * (0.05 + 0.4 * v) + (u - 0.5) * 0.16 * (1 - 0.6 * v), q[1] - 0.28 - 1.5 * v, q[2] + 0.1 * sin(v * 6)], c: mix('#4f9fd3', '#fff3d0', v), w: 0.5 * v }), { flip: true });
  },
});

model('find.boss', {
  description: 'Stone egg (0.9 m) with sunglasses, on a cut block, front +Z.', radius: 0.7,
  build(k) {
    k.box(STONE, [0, 0.12, 0], [1.2, 0.5, 1], '#e2b67a', { faces: 'xXYzZ', jitter: 0.03 });
    const N = k.pick(16, 10, 6);
    k.sheet(CLAY, N, k.pick(9, 6, 4), (u, v) => { const a = -u * TAU, e = (v - 0.5) * PI, y = sin(e), r = cos(e) * 0.36 * (1 - 0.18 * y); return { p: [cos(a) * r, 0.84 + y * 0.48, sin(a) * r], c: mix('#8e9398', '#e2e6e4', clamp(0.5 + y * 0.6 + 0.12 * sin(u * 40 + v * 17))) }; });
    for (const s of [-1, 1]) { k.at([s * 0.15, 0.98, 0.3], { ry: s * 0.38, rx: -0.1 }, () => { k.box(PAINT, [0, 0, 0], [0.24, 0.15, 0.05], '#1f2a30', { faces: 'xXyYzZ', vary: 0.02 }); if (!k.level) k.face(PAINT, [[-0.08, 0.0, 0.027], [-0.03, 0.0, 0.027], [0.02, 0.05, 0.027], [-0.03, 0.05, 0.027]], mix('#6f8f9a', '#6f8f9a', 0)); }); k.beam(PAINT, [s * 0.26, 1.0, 0.24], [s * 0.33, 1.02, 0], 0.025, 0.03, { colors: ['#1f2a30', '#1f2a30'], end: null }); }
    k.beam(PAINT, [-0.05, 1.0, 0.34], [0.05, 1.0, 0.34], 0.03, 0.03, { colors: ['#1f2a30', '#1f2a30'], end: null });
  },
});

model('find.tent', {
  description: 'Small orange tent (2.4 m along Z, open towards +Z), a camp stool, a kettle on a stove, a line of socks.', radius: 1.6,
  anchors: () => ({ glow: [[0, 0.6, 0.6, 0.8, 0.7]] }),
  build(k) {
    const T = { ...CLOTH, wind: 0 }, N = k.pick(8, 5, 3);
    for (const s of [-1, 1]) k.sheet(T, N, k.pick(5, 3, 2), (u, v) => { const z = lerp(1.1, -1.3, u), sag = 1 - 0.08 * sin(u * PI); return { p: [s * lerp(0.95, 0, v) * (1 - 0.06 * sin(v * PI)), 1.25 * v * sag * lerp(1, 0.82, u), z], c: mul(u < 0.12 ? '#fff0d0' : '#f0803c', 0.82 + 0.28 * v) }; }, { flip: s < 0 });
    k.face(T, [[0.95, 0, -1.3], [-0.95, 0, -1.3], [0, 1.02, -1.3]], mul('#d96a2c', 0.9));
    k.face({ ...GLASS, side: 'double' }, [[-0.8, 0.02, -0.9], [0.8, 0.02, -0.9], [0, 0.9, -0.9]], mul('#a8562c', 0.8));
    k.box(CLAY, [0, 0.07, -0.1], [0.8, 0.12, 1.9], '#4f9a94', { faces: 'xXYZ' });
    for (const z of [1.12, -1.32]) k.rod(WOOD, [[0, -0.1, z], [0, z > 0 ? 1.4 : 1.12, z]], 0.025, 0.025, { sides: 5 });
    k.at([1.35, 0, 1.2], {}, () => { k.turn(METAL, [[0.16, -0.05], [0.16, 0.12], [0.1, 0.16]], k.pick(8, 6, 4), '#5a6468'); k.turn(METAL, [[0.1, 0.17], [0.13, 0.22], [0.12, 0.33], [0.05, 0.4], [0.02, 0.44]], k.pick(9, 6, 4), '#d79b4c'); k.rod(METAL, [[0.1, 0.27, 0], [0.22, 0.36, 0]], 0.02, 0.012, { sides: 4, colors: ['#b9803a', '#d79b4c'] }); });
    k.at([0.3, 0, 1.75], { ry: 0.4 }, () => { k.box(CLAY, [0, 0.34, 0], [0.42, 0.04, 0.36], '#4f9fd3', { faces: 'xXyYzZ' }); for (const x of [-0.17, 0.17]) { k.beam(METAL, [x, -0.05, -0.16], [x, 0.33, 0.16], 0.025, 0.025, { colors: ['#8a9396', '#c4ccce'] }); k.beam(METAL, [x, -0.05, 0.16], [x, 0.33, -0.16], 0.025, 0.025, { colors: ['#8a9396', '#c4ccce'] }); } });
    k.rod(WOOD, [[-1.9, -0.2, 1.3], [-1.9, 1.3, 1.3]], 0.03, 0.025, { sides: 5 }); k.beam(WOOD, [-1.9, 1.24, 1.3], [0, 1.32, 1.12], 0.012, 0.012, { colors: ['#d8cfb8', '#d8cfb8'], end: null });
    if (k.level < 2) [['#e0553c', -1.55], ['#fff3d0', -1.2], ['#4f9a94', -0.85]].forEach(([c, x]) => k.sheet(CLOTH, 1, 2, (u, v) => ({ p: [x + (u - 0.5) * 0.12 + (v > 0.6 ? 0.05 : 0), 1.25 - v * 0.3, 1.27 - 0.09 * ((x + 1.9) / 1.9)], c: mul(c, 1 - 0.15 * v), w: 0.12 * v })));
  },
});

model('find.phone', {
  description: 'Old card telephone (2.2 m, front +Z) under a yellow bubble hood on a pole; the hood is lit at night.', radius: 0.45,
  anchors: () => ({ glow: [[0, 1.85, 0.25, 0.8, 1]] }),
  build(k) {
    k.rod(METAL, [[0, -0.3, -0.12], [0, 2.05, -0.12]], 0.06, 0.06, { sides: 7, colors: ['#5a6468', '#8a9396'] });
    const hood = { ...CLAY, side: 'double' }, N = k.pick(12, 8, 5);
    k.sheet(hood, N, k.pick(7, 5, 3), (u, v) => { const a = lerp(-2.0, 2.0, u), e = lerp(-0.75, 1.5, v), r = 0.52; return { p: [sin(a) * cos(e) * r, 1.62 + sin(e) * r * 1.15, 0.1 - cos(a) * cos(e) * r * 0.85 + 0.12], c: mul('#ffb52e', 0.8 + 0.3 * v) }; });
    k.box(METAL, [0, 1.42, 0.02], [0.32, 0.5, 0.18], '#e8583f', { faces: 'xXyYzZ' });
    k.box(GLASS, [0.05, 1.58, 0.115], [0.18, 0.08, 0.01], '#cfe9b8', { faces: 'Z' });
    if (!k.level) for (let i = 0; i < 12; i++) k.box(PAINT, [0.0 + (i % 3) * 0.05, 1.47 - Math.floor(i / 3) * 0.05, 0.113], [0.035, 0.034, 0.012], '#f7f3e6', { faces: 'xXyYZ' });
    k.at([-0.11, 1.44, 0.14], {}, () => { k.beam(PAINT, [0, -0.13, 0], [0, 0.13, 0], 0.04, 0.04, { colors: ['#2a2f33', '#3f4548'] }); for (const y of [-0.13, 0.13]) lump(k, PAINT, [0, y - 0.03, -0.01], [0.07, 0.06, 0.07], 6, '#2a2f33'); });
    if (k.level < 2) k.rod(PAINT, [[-0.11, 1.28, 0.14], [-0.14, 1.05, 0.2], [-0.02, 0.98, 0.18], [0.02, 1.18, 0.1]], 0.012, 0.012, { sides: 4, colors: ['#3f4548', '#5a6468'], end: null });
    k.box(STONE, [0, 0.0, 0], [0.7, 0.2, 0.7], '#cfc7b6', { faces: 'xXYzZ' });
  },
});

model('find.swing', {
  description: 'Tyre swing: a log frame (3.2 m along X, 2.7 m high) with a tyre on two ropes that sways gently.', radius: 1.7,
  build(k) {
    for (const s of [-1, 1]) for (const z of [-0.85, 0.85]) k.rod(WOOD, [[s * 1.65, -0.3, z], [s * 1.35, 2.75, 0]], 0.1, 0.08, { sides: 6, colors: OAK });
    k.rod(WOOD, [[-1.75, 2.62, 0], [1.75, 2.62, 0]], 0.1, 0.09, { sides: 7, colors: PALE });
    const mv = { kind: 'rock', pivot: [0, 2.6, 0], axis: [1, 0, 0], amp: 0.2 }, R = { ...PAINT, move: mv };
    for (const s of [-1, 1]) k.rod(R, [[s * 0.28, 2.6, 0], [s * 0.26, 1.0, 0]], 0.02, 0.02, { sides: 4, colors: ['#a58d5c', '#d8c48f'], end: null });
    k.at([0, 0.72, 0], { rx: PI / 2 }, () => ring(k, R, 0.33, 0.1, k.pick(16, 10, 6), '#3a3d42'));
    flowers(k, [[1.75, 0, 0.8], [1.8, 0, 1.0], [-1.7, 0, -0.95]], 0.4, ['#fff3d0', '#ffd05a']);
  },
});

/** Yellow paper with a red picture (a smile, no writing), about 0.16 x 0.36 m. */
const slip = (k, at, o) => k.at(at, o, () => {
  k.sheet({ ...CLOTH, wind: 0.6 }, 1, 3, (u, v) => ({ p: [(u - 0.5) * 0.17, -v * 0.36, 0.012 + 0.02 * sin(v * 3)], c: mul('#ffd75e', 1.05 - 0.1 * v), w: 0.05 * v }), { flip: true });
  if (k.level) return;
  const c = '#d8442c', z = 0.036;
  for (const s of [-1, 1]) k.box(PAINT, [s * 0.03, -0.12, z], [0.016, 0.026, 0.004], c, { faces: 'Z' });
  k.box(PAINT, [0, -0.18, z], [0.06, 0.012, 0.004], c, { faces: 'Z' }); for (const s of [-1, 1]) k.box(PAINT, [s * 0.036, -0.17, z], [0.014, 0.02, 0.004], c, { faces: 'Z' });
  k.box(PAINT, [0, -0.045, z], [0.11, 0.012, 0.004], c, { faces: 'Z' }); k.box(PAINT, [0, -0.29, z], [0.012, 0.09, 0.004], c, { faces: 'Z' });
});
model('find.paper', {
  description: 'Pile of flat stones (0.7 m) with a yellow talisman under the top one, front +Z.', radius: 0.4,
  build(k, p, rng) {
    for (const [y, r, h, c] of [[-0.1, 0.38, 0.3, '#a9a291'], [0.18, 0.3, 0.17, '#bdb6a4'], [0.34, 0.24, 0.15, '#9d9789'], [0.48, 0.17, 0.12, '#c9c2af']]) k.at([rng.range(-0.04, 0.04), y, rng.range(-0.03, 0.03)], { ry: rng() * 6 }, () => k.turn(STONE, [[r * 0.8, 0], [r, h * 0.45], [r * 0.82, h]], k.pick(8, 6, 5), (i, j) => mul(c, [0.7, 1, 1.14][i] * (0.94 + 0.1 * (j % 2))), { wobble: 0.07, bottom: true }));
    slip(k, [0.02, 0.5, 0.24], { rx: -0.25, rz: 0.12 });
  },
});

// ------------------------------------------------------------------ signs, barriers, wind wheels

const BOARD = { h: 0.24, z: 0.045 };
const widthOf = (text) => 0.34 + [...text].length * 0.2;
/** boards: [[text, turn (0 = the arrow points along +X, growing towards -Z)], ...] from the top. */
const guideBoards = (boards) => boards.map(([text, turn], i) => ({ text, turn, y: 1.78 - i * 0.31, w: widthOf(text) }));
model('find.guide', {
  description: 'Way sign (2 m): a post with arrow boards that point along X turned by their angle; text on both sides.', radius: 0.3, params: { boards: [['云脚镇', 0]] },
  signs: ({ boards }) => guideBoards(boards).flatMap(({ text, turn, y, w }) => [0, 1].map((back) => {
    const x = 0.12 + (w - 0.2) / 2 - 0.06, z = (back ? -1 : 1) * (BOARD.z + 0.03), ry = turn + back * PI, X = cos(turn), Z = -sin(turn);
    return { id: text, at: [x * X + z * sin(turn), y, x * Z + z * cos(turn)], ry, w: w - 0.34, h: 0.17 };
  })),
  build(k, p) {
    k.rod(WOOD, [[0, -0.4, 0], [0.01, 2.02, 0]], 0.065, 0.055, { sides: k.pick(7, 5, 4), colors: OAK });
    k.turn(CLAY, [[0.1, 2.0], [0.02, 2.12]], 6, '#c4402f');
    for (const { turn, y, w } of guideBoards(p.boards)) k.at([0, y, 0], { ry: turn }, () => {
      const z = BOARD.z, a = -0.1, b = w - 0.14, tip = w, h = BOARD.h / 2, P = [[a, -h], [b, -h], [tip, 0], [b, h], [a, h]], c = mul('#ffe9bd', 1);
      k.at([0, 0, 0.0], {}, () => { k.face(WOOD, P.map(([x, q]) => [x, q, z + 0.02]), c); k.face(WOOD, [...P].reverse().map(([x, q]) => [x, q, -z - 0.02]), c); for (let i = 0; i < 5; i++) { const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % 5]; k.face(WOOD, [[x0, y0, z + 0.02], [x0, y0, -z - 0.02], [x1, y1, -z - 0.02], [x1, y1, z + 0.02]], mul('#b98f58', i === 3 ? 1.15 : 0.9)); } });
    });
    if (!k.level) lump(k, STONE, [0.05, -0.08, 0.1], [0.36, 0.24, 0.3], 7, '#a9a291');
  },
});

model('find.barrier', {
  description: 'Road closed: three red and white barriers across 8 m (along X, front +Z), cones, a board, blinking lamps.', radius: 4.2,
  signs: () => [{ id: '山洞午睡中', at: [0, 1.62, 0.1], w: 1.9, h: 0.36 }, { id: '醒了再走，不急', at: [0, 1.3, 0.1], w: 1.9, h: 0.22 }],
  anchors: () => ({ glow: [[-2.6, 1.18, 0.05, 0.35, 0.8], [2.6, 1.18, 0.05, 0.35, 0.8]] }),
  build(k) {
    for (const x of [-2.6, 0, 2.6]) {
      for (const s of [-1, 1]) { k.box(METAL, [x + s * 0.95, 0.5, 0], [0.08, 1.05, 0.08], '#d9ddd6', { faces: 'xXYzZ' }); k.box(METAL, [x + s * 0.95, 0.02, 0], [0.1, 0.1, 0.7], '#8a9396', { faces: 'xXYzZ' }); }
      if (k.level > 1) { k.box(PAINT, [x, 0.72, 0], [2, 0.5, 0.06], '#ee9a8c', { faces: 'YzZ' }); continue; }
      for (const y of [0.55, 0.9]) for (let i = 0; i < 6; i++) k.box(PAINT, [x - 1 + (i + 0.5) / 3, y, 0], [1 / 3, 0.2, 0.06], i % 2 ? '#fbf7ee' : '#e0452f', { faces: `yYzZ${i ? '' : 'x'}${i < 5 ? '' : 'X'}`, vary: 0.02 });
    }
    for (const x of [-2.6, 2.6]) { k.box(METAL, [x, 1.06, 0], [0.06, 0.12, 0.06], '#59666b'); lump(k, GLASS, [x, 1.1, 0], [0.17, 0.17, 0.12], 8, '#ffb62e'); }
    k.box(METAL, [-0.85, 1.1, 0.03], [0.06, 1.4, 0.06], '#8a9396', { faces: 'xXYzZ' }); k.box(METAL, [0.85, 1.1, 0.03], [0.06, 1.4, 0.06], '#8a9396', { faces: 'xXYzZ' });
    k.box(PAINT, [0, 1.49, 0.05], [2.1, 0.76, 0.07], '#ffd34a', { faces: 'xXyYzZ', vary: 0.01 });
    for (const [x, z] of [[-3.9, 0.7], [-1.35, 1.0], [1.45, 0.9], [3.95, 0.6], [4.3, -0.6]]) k.at([x, 0, z], {}, () => { k.box(PAINT, [0, 0.03, 0], [0.42, 0.06, 0.42], '#d9582e', { faces: 'xXYzZ' }); k.turn(PAINT, [[0.16, 0.05], [0.12, 0.25], [0.085, 0.42], [0.03, 0.7]], k.pick(9, 6, 4), (i) => mul(i === 1 ? '#fbf7ee' : '#f0692f', 1)); });
  },
});

model('find.windwheel', {
  description: 'Wind power wheel: white tapering tower (30 m), three slender blades (12 m) that turn slowly, front +Z.', radius: 1.4,
  build(k) {
    const H = 30, n = k.pick(14, 10, 7), white = '#f4f6f1';
    k.turn(METAL, [[1.25, -4], [1.1, 1.2], [0.62, H]], n, (i) => mul(white, i ? 1 : 0.92));
    k.turn(METAL, [[1.13, 1.2], [1.1, 2.4]], n, '#7fbf9a', { cap: false });
    k.box(METAL, [0, H + 0.45, -0.7], [1.3, 1.3, 3.6], white, { faces: 'xXyYzZ', top: 0.92, vary: 0.02 });
    const mv = { kind: 'spin', pivot: [0, H + 0.45, 1.5], axis: [0, 0, 1], speed: -0.55 }, S = { ...METAL, move: mv };
    k.at([0, H + 0.45, 1.15], { rx: PI / 2 }, () => k.turn(S, [[0.62, 0], [0.6, 0.45], [0.35, 0.9], [0, 1.05]], k.pick(10, 7, 5), white, { cap: false }));
    for (let b = 0; b < 3; b++) k.at([0, H + 0.45, 1.5], { rz: (b / 3) * TAU }, () => {
      const rows = k.pick(6, 4, 2), w = (t) => (t < 0.18 ? lerp(0.3, 0.72, t / 0.18) : lerp(0.72, 0.12, (t - 0.18) / 0.82));
      for (const s of [1, -1]) k.sheet(S, 1, rows, (u, v) => ({ p: [lerp(-0.3, 0.7, u) * w(v) * 1.4, 0.3 + v * 11.8, s * 0.07 * (1 - v) + (u - 0.5) * 0.25 * (1 - v)], c: v > 0.9 ? mul('#e8583f', 1) : mul(white, s > 0 ? 1.02 : 0.9) }), { flip: s < 0 });
    });
  },
});

// ------------------------------------------------------------------ on the map

/** Turn of a board whose arrow points from (x, z) to (tx, tz). */
const pointing = (x, z, tx, tz) => Math.atan2(-(tz - z), tx - x);

export function placeFinds(map) {
  const t = map.terrain, put = (name, x, z, o = {}) => map.place(name, { x, z, ...o });
  for (const { model: name, x, z, yaw = 0, y, water } of FINDS) if (name) put(name, x, z, { rotation: yaw, y: y ?? (water ? map.waterLevelAt(x, z) : null), sink: water ? 0 : 0.03 });
  PAPERS.forEach(({ x, z, yaw = 0 }, i) => put('find.paper', x, z, { rotation: yaw, seed: 1 + (i % 3), sink: 0.03 }));
  for (const { x, z, to } of GUIDES) put('find.guide', x, z, { params: { boards: to.map(([text, tx, tz]) => [text, Math.round(pointing(x, z, tx, tz) * 100) / 100]) } });
  for (const { x, z, yaw } of BARRIERS) put('find.barrier', x, z, { rotation: yaw, sink: 0, collide: false });
  for (const { x, z, yaw } of WHEELS) put('find.windwheel', x, z, { rotation: yaw, y: Math.min(t.heightAt(x, z), t.heightAt(x + 1, z), t.heightAt(x, z + 1)) });
  map.scatterer.clearings.push(...[...FINDS, ...PAPERS, ...GUIDES].map(({ x, z, r = 2.2 }) => ({ x, z, r })));
}
