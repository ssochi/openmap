// Street furniture of the modern mountain town: poles, lamps, bus stop, scooters, benches, parcels, court, railings,
// embankment, stone bridge, rest pavilion, the friendly stone marker, the repeller in the bamboo and the tea rows.
import {
  BRASS, BUSH, CLAY, CLOTH, CONCRETE, GLASS, GLAZE, GLOW, LEAVES, METAL, PAINT, PANE, RUBBER, SLATE, STEEL, STONE, TAU, WALL, WOOD,
  clamp, col, define, frame, lerp, loft, mix, mul, oval, panel, rect, smoothstep,
} from './town-kit.js';
import { BRICK, CREAM, GILT, JADE, LACQUER, OAK, TEAL, brackets, carve, paintedBeam, pillow, ridge, slope } from './town-craft.js';
import { CANVAS, blades, flower, lantern, leaf, tileRun, pane, washing } from './town-parts.js';
import { carton, steamers, stool, tyre } from './town-house.js';

const steel = [mul(STEEL, 0.86), mul(STEEL, 1.08)], GOLD = '#f2c247', MOSS = '#8d9468';

// ------------------------------------------------------------------ along the road

/** Where the wires hang on a pole, in its own frame. The arms lie along X, wires run along Z. */
export const WIRE_POINTS = [[-0.95, 9.42, 0], [0.95, 9.42, 0], [0.42, 8.52, 0]];

define('town.pole', {
  description: 'Concrete pole (10 m) with two cross arms along X and insulators; wires run along Z (src/game/town/wires.js). transformer: 1 adds the grey tub; box: 1 a meter box; note: 1 a paper notice (sign layer).',
  radius: 0.3, params: { transformer: 0, box: 1, note: 0 },
  signs: (p) => (p.note ? [{ id: 'note-pole', at: [0, 1.55, 0.2], w: 0.34, h: 0.46, glow: 0 }] : []),
  build(k, p) {
    const L = k.level, n = k.pick(12, 7, 5);
    k.turn(WALL, L ? [[0.19, -0.5], [0.12, 10]] : [[0.195, -0.5], [0.19, 0], [0.185, 1.3], [0.16, 5], [0.122, 9.97], [0.1, 10]], n, (i) => (L ? mul('#ddd6c8', i ? 1.05 : 0.9) : [mul(mix('#c9c2b3', MOSS, 0.4), 0.8), mul('#c9c2b3', 0.92), col('#ddd6c8'), col('#e6dfd2'), col('#efe9dc'), mul('#efe9dc', 0.9)][i]));
    if (L < 2) k.turn(PAINT, L ? [[0.2, 0.25], [0.198, 1.25]] : [[0.19, 0.24], [0.2, 0.26], [0.197, 1.24], [0.186, 1.26]], n, (i) => mul(GOLD, L ? 1 : [0.8, 0.94, 1.04, 1.1][i]), { cap: false });
    if (!L) for (const y of [0.42, 0.78]) k.turn(PAINT, [[0.2015, y], [0.2, y + 0.16]], n, '#4a4d52', { cap: false });
    for (const [y, w] of [[9.2, 1.15], [8.3, 0.7]]) {
      k.beam(METAL, [-w, y, 0], [w, y, 0], 0.09, 0.11, { colors: ['#7f8d92', '#a7b2b4'], end: L ? null : '#8f9ba0' });
      if (L) continue;
      for (const s of [-1, 1]) k.beam(METAL, [s * w * 0.7, y, 0], [0, y - 0.5, 0], 0.045, 0.045, { colors: ['#7f8d92', '#a7b2b4'], end: null, r: 0 });
      k.turn(METAL, [[0.15, y - 0.07], [0.15, y + 0.07]], 10, '#8f9ba0', { bottom: true });
    }
    if (!L) for (const [x, y] of WIRE_POINTS) k.at([x, y - 0.17, 0], {}, () => k.turn(GLAZE, [[0.03, 0], [0.08, 0.04], [0.045, 0.085], [0.07, 0.125], [0.035, 0.18]], 8, (i) => mul('#9a5238', [0.7, 1, 0.8, 1.1, 1][i]), { cap: false }));
    if (L < 2 && p.box) {
      k.box(PAINT, [0, 2.5, 0.27], [0.42, 0.55, 0.22], '#dfe6e2', { faces: 'xXyYZ' });
      if (!L) { const at = (u, v, o) => [u, 2.5 + v, 0.38 + o]; rect(k, GLASS, at, -0.12, 0.12, 0, 0.18, 0.003, PANE[0], PANE[1]); frame(k, PAINT, at, -0.12, 0.12, 0, 0.18, 0.025, 0, 0.015, '#8f9ba0', { inner: 0.004, bevel: 0.006 }); k.rod(PAINT, [[0.12, 2.24, 0.24], [0.12, 1.9, 0.21], [0.1, 0.1, 0.2]], 0.02, 0.02, { sides: 4, colors: ['#6f7a7d', '#a7b2b4'], caps: [false, false] }); }
    }
    if (p.transformer) k.at([0, 6.3, 0.52], {}, () => {
      k.turn(PAINT, L ? [[0.36, 0], [0.4, 0.05], [0.4, 0.95], [0.3, 1.08], [0.08, 1.12]] : [[0.34, 0], [0.4, 0.05], [0.4, 0.86], [0.43, 0.88], [0.43, 0.95], [0.38, 1.02], [0.12, 1.1]], k.pick(16, 7, 5), (i) => mul('#a9bcc0', L ? 1 : [0.75, 0.9, 1.02, 0.95, 1.12, 1.1, 1.12][i]), { bottom: true });
      if (!L) { for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 1.5 - 0.9, x = Math.cos(a), z = Math.sin(a); k.beam(PAINT, [x * 0.43, 0.14, z * 0.43], [x * 0.43, 0.76, z * 0.43], 0.03, 0.08, { up: [x, 0, z], colors: ['#93a7ab', '#b4c5c8'], end: '#b4c5c8', r: 0 }); } for (const x of [-0.16, 0.16]) k.at([x, 1.06, 0], {}, () => k.turn(GLAZE, [[0.05, 0], [0.07, 0.05], [0.04, 0.09], [0.06, 0.14], [0.03, 0.2]], 8, '#9a5238')); }
    });
  },
});

define('town.lamp', {
  description: 'Street lamp, light towards +Z. kind "street": white mast of 6.5 m with a curved arm of 1.4 m; "lane": 3.2 m lantern of the old lane. Lit at night: halo, and a pool of light on the road layer.',
  radius: 0.25, params: { kind: 'street', color: '#3f7f7a' },
  anchors: (p) => ({ glow: [p.kind === 'lane' ? [0, 2.86, 0, 1.2, 0.95] : [0, 6.2, 1.35, 2.1, 1]] }),
  build(k, p) {
    const L = k.level, tone = [mul(p.color, 0.8), mul(p.color, 1.05)];
    if (p.kind === 'lane') {
      k.turn(STONE, L ? [[0.2, -0.2], [0.19, 0.22], [0.1, 0.34]] : [[0.21, -0.2], [0.21, 0.1], [0.19, 0.17], [0.13, 0.2], [0.12, 0.27], [0.07, 0.3]], k.pick(12, 5, 4), (i) => mul('#c4bba9', L ? 1 : [0.75, 0.95, 1.1, 0.9, 1.05, 1][i]), { cap: false });
      k.rod(METAL, [[0, L ? -0.3 : 0.25, 0], [0, 2.5, 0]], 0.06, 0.045, { sides: 9, colors: tone, caps: [false, false] });
      if (!L) { k.at([0, 0, 0], {}, () => k.turn(METAL, [[0.05, 1.18], [0.075, 1.21], [0.075, 1.27], [0.05, 1.3]], 9, p.color, { cap: false })); k.turn(METAL, [[0.045, 2.42], [0.07, 2.5], [0.17, 2.6], [0.2, 2.64], [0.19, 2.67]], 4, (i) => mul(p.color, [0.8, 0.85, 0.95, 1.15, 1.1][i]), { smooth: false, phase: Math.PI / 4 }); }
      k.box(GLASS, [0, 2.86, 0], [0.3, 0.42, 0.3], '#fff0c4', { faces: 'xXzZ', top: 1.15, r: 0 });
      k.at([0, 3.06, 0], {}, () => { k.turn(METAL, L ? [[0.34, 0], [0.05, 0.22], [0, 0.32]] : [[0.36, 0.0], [0.37, 0.035], [0.24, 0.09], [0.12, 0.17], [0.05, 0.25]], 4, (i) => mul(p.color, L ? 0.85 : [0.8, 1.2, 0.95, 0.9, 1][i]), { cap: false, bottom: true, smooth: false, phase: Math.PI / 4 }); if (!L) k.ball(BRASS, [0, 0.23, 0], [0.1, 0.13, 0.1], '#e6b75c', { sides: 7 }); });
      if (!L) for (const s of [-1, 1]) for (const q of [-1, 1]) k.beam(METAL, [s * 0.155, 2.62, q * 0.155], [s * 0.178, 3.09, q * 0.178], 0.034, 0.034, { colors: tone, end: null, r: 0 });
      return;
    }
    const c = ['#e3e9e6', '#ffffff'], n = k.pick(7, 3, 1), arm = Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * 1.25; return [0, 5.5 + Math.sin(a) * 0.95, 0.02 + (1 - Math.cos(a)) * 1.5]; });
    k.rod(PAINT, [[0, -0.4, 0], [0, 5.5, 0]], 0.1, 0.065, { sides: k.pick(12, 6, 4), colors: c, caps: [false, false] });
    k.rod(PAINT, arm, 0.062, 0.045, { sides: k.pick(9, 5, 3), colors: c, caps: [false, false] });
    if (L < 2) k.turn(PAINT, L ? [[0.17, 0], [0.16, 0.7], [0.1, 0.78]] : [[0.2, -0.05], [0.2, 0.05], [0.165, 0.09], [0.155, 0.68], [0.17, 0.71], [0.17, 0.76], [0.1, 0.8]], k.pick(12, 6), (i) => mul(p.color, L ? 1 : [0.8, 1.05, 1.0, 1.0, 1.1, 1.2, 1.05][i]), { cap: false });
    if (L) { k.box(PAINT, [0, 6.44, 1.32], [0.34, 0.12, 0.8], p.color, { faces: 'xXYzZ', top: 0.7 }); k.box(GLASS, [0, 6.35, 1.34], [0.28, 0.07, 0.68], '#fff3cf', { faces: 'xXyzZ' }); return; }
    loft(k, PAINT, [[0.84, 0.04, 6.42, 6.5], [0.95, 0.12, 6.38, 6.53], [1.2, 0.17, 6.37, 6.55], [1.55, 0.165, 6.37, 6.52], [1.72, 0.1, 6.38, 6.46]].map(([z, w, y0, y1]) => oval((x, y) => [x, y, z], w, y0, y1, 12, 2.4)), (i, j) => mul(p.color, 1 + 0.22 * Math.sin(((j + 0.5) / 12) * TAU)));
    loft(k, GLASS, [[1.0, 0.09, 6.33, 6.4], [1.12, 0.135, 6.31, 6.4], [1.52, 0.13, 6.31, 6.4], [1.64, 0.08, 6.34, 6.4]].map(([z, w, y0, y1]) => oval((x, y) => [x, y, z], w, y0, y1, 10, 2.4)), () => col('#fff3cf'));
    k.rod(PAINT, [[-0.48, 4.6, 0], [0.48, 4.6, 0]], 0.024, 0.024, { sides: 6, colors: tone, end: p.color }); // two pennants, softly folded
    for (const s of [-1, 1]) { k.ball(BRASS, [s * 0.5, 4.565, 0], [0.07, 0.07, 0.07], '#e6b75c', { sides: 6, rows: 2 }); k.sheet(CLOTH, 5, 5, (u, v) => { const f = Math.sin(u * 7 + v * 2.2) * 0.03 * (0.3 + v), end = v > 0.99 ? 0.1 * (1 - Math.abs(u * 2 - 1)) : 0; return { p: [s * (0.09 + u * 0.35), 4.58 - v * 0.88 - end, 0.02 + f], c: mul(v < 0.7 ? '#efb73e' : '#fff4d4', (1 - v * 0.08) * (1 + f * 5)), w: 0.05 * v }; }, { flip: s > 0 }); }
  },
});

define('town.busStop', {
  description: 'Bus shelter (5 m along X, 2.6 m high), open towards +Z: green steel frame, a small tiled roof, glass back wall, a long bench, a time table and a map on the end wall (sign layer), the stop sign on its own post.',
  radius: 2.4, params: { color: '#2f8f7f' },
  signs: () => [{ id: 'bus-table', at: [-1.35, 1.42, -0.6], w: 1.05, h: 1.3, glow: 0.7 }, { id: 'bus-poster', at: [1.4, 1.42, -0.6], w: 1.0, h: 1.3, glow: 0.7 }, { id: 'bus-name', at: [0, 2.62, 0.84], w: 5.27, h: 0.31, glow: 0.7 }, ...[1, -1].map((s) => ({ id: 'bus-flag', at: [2.95, 2.45, 0.63 + s * 0.035], ry: s > 0 ? 0 : Math.PI, w: 0.62, h: 0.78, glow: 0.4 }))],
  anchors: () => ({ glow: [[0, 2.3, 0.1, 1.5, 0.7]] }),
  build(k, p) {
    const L = k.level, w = 5, c = [mul(p.color, 0.8), mul(p.color, 1.05)], foot = (x, z, r) => k.at([x, 0, z], {}, () => k.turn(STONE, [[r * 1.1, -0.1], [r * 1.1, 0.03], [r, 0.07], [r * 0.5, 0.09]], 10, (i) => mul('#c9c1b0', [0.8, 1, 1.1, 0.8][i]), { cap: false }));
    for (const x of [-w / 2 + 0.12, w / 2 - 0.12]) for (const z of [-0.65, 0.45]) if (L < 2 || z < 0) { if (L) k.beam(PAINT, [x, -0.2, z], [x, 2.48, z], 0.1, 0.1, { colors: c, end: null }); else { k.rod(PAINT, [[x, -0.2, z], [x, 2.48, z]], 0.075, 0.07, { sides: 10, colors: c, caps: [false, false] }); foot(x, z, 0.19); if (z > 0) k.rod(PAINT, [[x, 1.95, z], [x, 2.28, z - 0.1], [x, 2.48, z - 0.42]], 0.03, 0.03, { sides: 6, colors: c, caps: [false, false] }); } }
    k.box(PAINT, [0, 2.56, -0.04], [w + 0.4, 0.14, 1.68], '#f7f5ea', { faces: 'xXyYzZ', r: 0.05 }); k.box(PAINT, [0, 2.62, 0.808], [w + 0.44, 0.4, 0.05], p.color, { faces: 'xXYzZ', r: 0.015 });
    for (const s of [1, -1]) slope(k, (u, t, up = 0) => { const x = lerp(-w / 2 - 0.42, w / 2 + 0.42, u); return [x, 3.32 - 0.44 * (t * 1.2 - 0.2 * t * t) + 0.12 * Math.abs(x / 2.9) ** 4 + up, -0.02 + s * t * 1.05]; }, [1, 0, 0], { colors: TEAL, rolls: 14, r: 0.085, nu: 4, nv: 2, seg: 1, thick: 0.1, drip: false, board: BRICK, soffit: '#e6b274', moss: 0.4 });
    ridge(k, [[-w / 2 - 0.46, 3.5, -0.02], [-2.2, 3.4, -0.02], [2.2, 3.4, -0.02], [w / 2 + 0.46, 3.5, -0.02]], 0.1, TEAL, { sides: 7 });
    if (L < 2) for (const x of [-w / 2 - 0.1, w / 2 + 0.1]) k.face(WOOD, x < 0 ? [[x, 2.62, -0.86], [x, 2.62, 0.8], [x, 2.92, 0.8], [x, 3.28, -0.02], [x, 2.92, -0.86]] : [[x, 2.62, 0.8], [x, 2.62, -0.86], [x, 2.92, -0.86], [x, 3.28, -0.02], [x, 2.92, 0.8]], mul(OAK[1], 0.95));
    if (!L) { frame(k, PAINT, (u, v, o) => [u, 2.62 + v, 0.833 + o], -w / 2 - 0.17, w / 2 + 0.17, -0.155, 0.155, 0.035, -0.01, 0.025, mix(p.color, '#fff3cf', 0.5), { inner: 0, bevel: 0.01 }); k.box(GLASS, [0, 2.47, 0.05], [w * 0.7, 0.05, 0.16], '#fff6dc', { faces: 'xXyzZ' }); }
    for (const s of [1, -1]) { // glass wall between the posts, the sky on it
      const at = (u, v, o) => [s * u, v, -0.66 + s * o], glass = [mix(PANE[0], PANE[1], 0.75), mix(PANE[1], '#ffffff', 0.35)], cut = L ? [-2.3, 2.3] : [-2.3, -0.72, 0.8, 2.3].map((x) => x * s).sort((a, b) => a - b);
      for (let i = 0; i + 1 < cut.length; i++) pane(k, at, cut[i], cut[i + 1], 0.35, 2.3, 0.01, glass);
    }
    if (L < 2) { for (const x of [-1.95, -0.72, 0.8, 2]) k.beam(PAINT, [x, 0.3, -0.64], [x, 2.45, -0.64], 0.05, 0.05, { colors: c, end: null }); if (!L) for (const y of [0.33, 2.32]) k.beam(PAINT, [-w / 2 + 0.12, y, -0.65], [w / 2 - 0.12, y, -0.65], 0.06, 0.06, { colors: c, end: null }); }
    if (!L) for (const x of [-1.35, 1.4]) frame(k, PAINT, (u, v, o) => [x + u, 1.42 + v, -0.64 + o], -0.53, 0.53, -0.66, 0.66, 0.05, 0, 0.06, '#f4f2e8', { inner: 0.02, bevel: 0.014 });
    for (let i = 0; i < k.pick(3, 1); i++) k.box(WOOD, [0, 0.46, -0.34 + (L ? 0.13 : i * 0.14)], [w - 1.3, 0.06, L ? 0.42 : 0.12], mul('#dba868', [1, 0.97, 1.03][i]), { faces: 'xXYzZ' });
    if (L < 2) for (const x of [-1.5, 0, 1.5]) { if (L) k.box(METAL, [x, 0.21, -0.2], [0.08, 0.46, 0.36], c[0], { faces: 'xXzZ' }); else k.rod(PAINT, [[x, -0.02, -0.02], [x, 0.36, -0.06], [x, 0.42, -0.12], [x, 0.42, -0.62]], 0.032, 0.032, { sides: 7, colors: c, caps: [false, true], end: p.color }); }
    k.rod(PAINT, [[2.95, -0.2, 0.55], [2.95, 2.95, 0.55]], 0.045, 0.045, { sides: 10, colors: ['#e6ebe8', '#ffffff'] });
    k.box(PAINT, [2.95, 2.45, 0.63], [0.7, 0.86, 0.06], p.color, { faces: L > 1 ? 'zZ' : 'xXyYzZ', r: 0.025 });
    if (!L) { foot(2.95, 0.55, 0.13); k.ball(BRASS, [2.95, 2.92, 0.55], [0.13, 0.13, 0.13], '#e6b75c', { sides: 9 }); }
  },
});

/** Wheel: axle along X, foot at y = 0; rim, hub and spokes on both sides. */
const wheel = (k, x, z, r, w, spokes = 5) => k.at([x + w / 2, r, z], { rz: Math.PI / 2 }, () => {
  const L = k.level;
  if (L > 1) { k.turn(PAINT, [[r, 0], [r, w]], 6, RUBBER, { bottom: true }); return; }
  tyre(k, r, w);
  if (L) { k.turn(METAL, [[r * 0.52, w * 0.5], [0, w * 0.55]], 5, STEEL, { cap: false }); k.turn(METAL, [[0, w * 0.45], [r * 0.52, w * 0.5]], 5, STEEL, { cap: false }); return; }
  const prof = [[r * 0.66, 0.96], [r * 0.6, 0.86], [r * 0.54, spokes ? 0.6 : 0.8], [r * 0.26, spokes ? 0.62 : 0.94], [r * 0.2, spokes ? 0.93 : 0.92], [0, 0.99]], c = [1.05, 0.8, spokes ? 0.6 : 0.95, spokes ? 0.66 : 1.05, spokes ? 1.05 : 0.85, 1.12];
  k.turn(METAL, prof.map(([a, b]) => [a, b * w]), 12, (i) => mul(STEEL, c[i]), { cap: false });
  k.turn(METAL, [...prof].reverse().map(([a, b]) => [a, (1 - b) * w]), 12, (i) => mul(STEEL, c[5 - i]), { cap: false });
  for (let i = 0; i < spokes; i++) { const a = (i / spokes) * TAU, X = Math.cos(a), Z = Math.sin(a); for (const y of [0.83, 0.17]) k.beam(METAL, [X * r * 0.18, y * w, Z * r * 0.18], [X * r * 0.58, y * w, Z * r * 0.58], r * 0.16, w * 0.12, { colors: ['#eef2f2', '#ffffff'], end: null, r: 0 }); }
});

define('town.scooter', {
  description: 'Electric scooter (1.75 m along Z, front towards +Z) with a round mudguard, seat, mirrors and a foot board. color; box: 1 = delivery crate behind the seat; cover: 1 = a quilted wind apron.',
  radius: 0.75, params: { color: '#4fae9f', box: 0, cover: 0 },
  build(k, p) {
    const L = k.level, c = col(p.color), dark = '#3d4147', cream = mul('#fbf4e2', 1), n = k.pick(14, 8, 6);
    wheel(k, 0, 0.62, 0.23, 0.12); wheel(k, 0, -0.56, 0.23, 0.13);
    // Swept bodies: sections along z [z, y0, y1, half width].
    const body = (rows, color, e = 2.6, desc = PAINT) => loft(k, desc, rows.map(([z, y0, y1, w, dz = 0]) => oval((x, y) => [x, y, z + dz * (y - y0)], w, y0, y1, n, e)), (i, j) => mul(color, 0.98 + 0.16 * Math.sin(((j + 0.5) / n) * TAU)));
    body(L > 1 ? [[-0.88, 0.46, 0.76, 0.1], [-0.12, 0.28, 0.72, 0.17]] : [[-0.94, 0.56, 0.68, 0.05], [-0.88, 0.5, 0.74, 0.1], [-0.66, 0.4, 0.78, 0.165], [-0.36, 0.3, 0.77, 0.19], [-0.18, 0.26, 0.73, 0.182], [-0.1, 0.28, 0.67, 0.16], [-0.055, 0.34, 0.57, 0.1]], c);
    body([[-0.16, 0.2, 0.31, 0.18], [0.1, 0.2, 0.3, 0.19], [0.4, 0.21, 0.32, 0.17]], mul(c, 0.86), 4);
    // Leg shield: a bent shell, cream inside.
    const Z = (y) => 0.38 + (y - 0.28) * 0.24 + 0.05 * Math.sin((y - 0.28) * 4), W = (y) => lerp(0.2, 0.15, smoothstep(0.3, 1.02, y)) * (y > 0.9 ? 0.9 : 1), ny = k.pick(4, 2, 1), nx = k.pick(5, 3, 1);
    k.sheet(PAINT, nx, ny, (u, v) => { const y = lerp(0.26, 0.98, v), a = u * 2 - 1; return { p: [a * W(y), y, Z(y) + 0.055 - 0.09 * a * a], c: mul(c, lerp(0.92, 1.1, v) * (1 - 0.08 * a * a)) }; });
    k.sheet(PAINT, nx, ny, (u, v) => { const y = lerp(0.26, 0.98, v), a = 1 - u * 2; return { p: [a * W(y), y, Z(y) + 0.015 - 0.09 * a * a], c: mul(cream, lerp(0.75, 0.98, v)) }; });
    if (L < 2) for (const s of [-1, 1]) k.sheet(PAINT, 1, ny, (u, v) => { const y = lerp(0.26, 0.98, v), q = u * 0.04; return { p: [s * W(y), y, Z(y) - 0.035 - (s > 0 ? q : 0.04 - q)], c: mul(cream, 0.95) }; });
    if (L) k.box(PAINT, [0, 0.8, -0.42], [0.3, 0.12, 0.72], dark, { faces: 'xXYzZ', top: 0.82 });
    else { body([[-0.84, 0.76, 0.82, 0.1], [-0.76, 0.73, 0.875, 0.14], [-0.44, 0.73, 0.87, 0.155], [-0.14, 0.71, 0.82, 0.12], [-0.06, 0.7, 0.76, 0.07]], '#4a3f3c', 2.8, CANVAS); body([[-0.8, 0.715, 0.75, 0.13], [-0.1, 0.69, 0.73, 0.13]], '#eadfca', 3); }
    if (L < 2) {
      loft(k, PAINT, Array.from({ length: k.pick(8, 3) }, (_, i, m = k.pick(7, 2)) => { const a = lerp(2.5, 0.35, i / m), r = 0.27; return [[-0.085, -0.03], [-0.07, 0.012], [0, 0.03], [0.07, 0.012], [0.085, -0.03]].map(([x, q]) => [x * (i % m ? 1 : 0.8), 0.23 + Math.sin(a) * (r + q), 0.62 + Math.cos(a) * (r + q)]); }), (i, j) => mul(c, [0.8, 1, 1.12, 1, 0.8][j]), { closed: false, caps: [false, false] });
      body(L ? [[0.42, 0.98, 1.1, 0.1], [0.48, 0.94, 1.16, 0.135], [0.6, 0.95, 1.08, 0.08]] : [[0.375, 1.0, 1.08, 0.05], [0.41, 0.95, 1.13, 0.11], [0.48, 0.925, 1.16, 0.137], [0.565, 0.93, 1.13, 0.12], [0.6, 0.95, 1.09, 0.08]], c, 2.3);
      if (L) k.box(GLASS, [0, 1.02, 0.6], [0.15, 0.13, 0.04], '#fff3cf', { faces: 'xXYZ' });
      else k.at([0, 1.02, 0.595], { rx: Math.PI / 2 }, () => { k.turn(METAL, [[0.075, 0], [0.085, 0.02], [0.072, 0.035]], 12, (i) => mul(STEEL, [0.8, 1.1, 1][i]), { cap: false }); k.turn(GLASS, [[0.072, 0.03], [0.04, 0.045], [0, 0.05]], 10, '#fff3cf', { cap: false }); });
      if (L) k.beam(METAL, [-0.34, 1.12, 0.42], [0.34, 1.12, 0.42], 0.05, 0.05, { colors: [dark, dark], end: dark });
      else for (const s of [-1, 1]) {
        k.rod(METAL, [[s * 0.06, 1.1, 0.48], [s * 0.2, 1.14, 0.45], [s * 0.3, 1.13, 0.4]], 0.016, 0.016, { sides: 6, colors: steel, caps: [false, false] });
        k.rod(PAINT, [[s * 0.25, 1.135, 0.425], [s * 0.38, 1.12, 0.36]], 0.026, 0.028, { sides: 5, colors: [dark, '#5a5f66'], end: '#5a5f66' });
        k.rod(METAL, [[s * 0.22, 1.14, 0.44], [s * 0.27, 1.26, 0.45], [s * 0.3, 1.33, 0.43]], 0.009, 0.009, { sides: 4, colors: steel, caps: [false, false] });
        k.at([s * 0.31, 1.385, 0.42], { rx: Math.PI / 2 - 0.1 }, () => { k.turn(PAINT, [[0.068, -0.01], [0.07, 0.005], [0.05, 0.026], [0, 0.03]], 9, (i) => mul(dark, [1.1, 1.2, 1.3, 1.1][i]), { cap: false }); k.turn(GLASS, [[0, -0.008], [0.064, -0.0085]], 10, PANE[1], { cap: false }); });
        k.rod(METAL, [[s * 0.07, 0.24, 0.62], [s * 0.075, 0.5, 0.56], [s * 0.05, 0.8, 0.5]], 0.02, 0.022, { sides: 5, colors: steel, caps: [false, false] });
        k.box(GLOW, [s * 0.1, 0.94, 0.575], [0.035, 0.03, 0.02], '#f5a23a', { faces: 'xXYZ', r: 0 });
      }
      if (L) k.box(GLOW, [0, 0.64, -0.905], [0.13, 0.06, 0.02], '#c93a2a', { faces: 'xXz' }); else loft(k, GLOW, [[-0.955, 0.04], [-0.93, 0.055]].map(([z, w]) => oval((x, y) => [x, y, z], w, 0.6, 0.655, 8, 2.4)), () => col('#c93a2a'));
      if (!L) { k.beam(METAL, [0.14, 0.24, -0.2], [0.3, 0.02, -0.26], 0.03, 0.03, { colors: steel, end: null }); rect(k, PAINT, (u, v, o) => [-u, v, -0.9 - o], -0.09, 0.09, 0.36, 0.48, 0, '#fbfaf2'); }
    }
    if (p.box) {
      k.box(PAINT, [0, 1.12, -0.72], [0.46, 0.48, 0.46], '#f4c531', { faces: 'xXyYzZ', r: 0.05 });
      if (!L) { k.box(PAINT, [0, 1.36, -0.72], [0.5, 0.07, 0.5], '#e0a51d', { faces: 'xXyYzZ', r: 0.03 }); for (const s of [-1, 1]) rect(k, PAINT, (u, v, o) => [s * (0.23 + o), v, -0.72 - s * u], -0.13, 0.13, 1.0, 1.24, 0.004, '#fff6d8'); k.box(METAL, [0, 1.3, -0.945], [0.09, 0.07, 0.02], STEEL, { faces: 'xXyYz' }); }
    } else if (!L) for (const s of [-1, 1]) k.rod(METAL, [[s * 0.1, 0.8, -0.72], [s * 0.12, 0.9, -0.84], [s * 0.06, 0.92, -0.98], [0, 0.92, -0.99]], 0.012, 0.012, { sides: 5, colors: steel, caps: [false, false] });
    if (p.cover && L < 2) k.sheet(CLOTH, k.pick(6, 2), k.pick(6, 2), (u, v) => ({ p: [(u - 0.5) * lerp(0.62, 0.56, v), lerp(1.08, 0.42, v), 0.6 + Math.sin(u * Math.PI) * 0.09 + v * 0.02 + (L ? 0 : 0.018 * Math.abs(Math.sin(u * 3 * Math.PI) * Math.sin(v * 3 * Math.PI)))], c: mul(v > 0.1 && v < 0.9 ? '#e98a9b' : '#f7d3da', 1), w: 0.03 * v }), { flip: true });
  },
});

define('town.van', {
  description: 'Small parcel van (4.1 m along Z, front towards +Z): rounded one-box body in teal and cream, sliding door, name on both sides (sign layer). color, band.',
  radius: 2.1, params: { color: '#3aa79f', band: '#fbf4e2' },
  signs: () => [1, -1].map((s) => ({ id: 'van', at: [s * 0.815, 1.36, -1.22], ry: (s * Math.PI) / 2, w: 1.5, h: 0.56, glow: 0 })),
  build(k, p) {
    const L = k.level, c = col(p.color), b = col(p.band);
    // Sections from the tail to the nose: [z, floor, belt, roof, half width].
    const all = [[-2.08, 0.5, 0.95, 1.5, 0.7], [-2.03, 0.4, 0.95, 1.74, 0.785], [-1.92, 0.33, 0.95, 1.84, 0.815], [-1.2, 0.31, 0.95, 1.885, 0.82], [0.3, 0.31, 0.95, 1.88, 0.82], [0.95, 0.31, 0.95, 1.82, 0.82], [1.22, 0.31, 0.96, 1.69, 0.82], [1.78, 0.33, 0.97, 1.06, 0.8], [1.96, 0.37, 0.93, 0.98, 0.76], [2.06, 0.45, 0.86, 0.9, 0.68]];
    const rows = L > 1 ? [1, 5, 7, 9].map((i) => all[i]) : L ? [0, 2, 5, 6, 7, 9].map((i) => all[i]) : all;
    const S = (z) => { let i = 0; while (i < all.length - 2 && z > all[i + 1][0]) i++; const a = all[i], q = all[i + 1], t = clamp((z - a[0]) / (q[0] - a[0])); return a.map((v, j) => lerp(v, q[j], t)); };
    const E = 5, lean = (t) => 1 - 0.09 * t; // upper body: a boxy arch that leans in
    const nu = k.pick(14, 8, 4), nl = k.pick(8, 6, 4), up = (r, a) => { const C = Math.cos(a), q = Math.abs(Math.sin(a)) ** (2 / E); return [Math.sign(C) * Math.abs(C) ** (2 / E) * r[4] * lean(q), r[2] + q * (r[3] - r[2]), r[0]]; }, down = (r, a) => { const C = Math.cos(a), q = Math.abs(Math.sin(a)) ** 0.5; return [Math.sign(C) * Math.abs(C) ** 0.5 * r[4], r[2] - q * (r[2] - r[1]), r[0]]; };
    loft(k, PAINT, rows.map((r) => Array.from({ length: nu + 1 }, (_, j) => up(r, (j / nu) * Math.PI))), (i, j) => mul(b, 0.94 + 0.1 * Math.sin((j / nu) * Math.PI)), { closed: false, caps: [false, false] });
    loft(k, PAINT, rows.map((r) => Array.from({ length: nl + 1 }, (_, j) => down(r, (j / nl) * Math.PI))), (i, j) => mul(c, 1.04 - 0.3 * Math.sin((j / nl) * Math.PI) ** 2), { closed: false, caps: [false, false] });
    for (const [r, t] of [[rows[0], 0], [rows[rows.length - 1], 1]]) { const f = [...Array.from({ length: nu + 1 }, (_, j) => up(r, (j / nu) * Math.PI))], g = [...Array.from({ length: nl + 1 }, (_, j) => down(r, (j / nl) * Math.PI))].reverse(); k.face(PAINT, t ? f : f.reverse(), mul(b, 0.95)); k.face(PAINT, t ? g : g.reverse(), mul(c, 0.95)); }
    const X = (z, y, o) => { const r = S(z), t = clamp((y - r[2]) / (r[3] - r[2])); return (y < r[2] ? r[4] : r[4] * lean(t) * Math.max(0, 1 - t ** E) ** (1 / E)) + o; }, Y = (z, x) => { const r = S(z); return r[2] + (r[3] - r[2]) * Math.max(0, 1 - Math.abs(x / (r[4] * 0.92)) ** E) ** (1 / E); };
    const shine = (v) => (v < 0.4 ? mix(PANE[0], mul(PANE[0], 1.25), v / 0.4) : mix('#a9d6de', mul(PANE[1], 1.1), (v - 0.4) / 0.6));
    // Windscreen, side and rear windows follow the body, each in a dark rubber seam.
    const screen = (z0, z1, w0, w1, o, paint) => k.sheet(paint === null ? PAINT : GLASS, k.pick(8, 2, 1), k.pick(3, 1), (u, v) => { const z = lerp(z0, z1, v), x = (u * 2 - 1) * lerp(w0, w1, v); return { p: [x, Y(z, x) + o, z + o], c: paint === null ? col('#33454c') : shine(v) }; });
    if (L < 2) screen(1.77, 1.21, 0.68, 0.62, 0.008, null);
    screen(1.73, 1.25, 0.64, 0.58, 0.016);
    for (const s of [-1, 1]) {
      const pane = (z0, z1, lo, hi, cut, o, paint) => k.sheet(paint === null ? PAINT : GLASS, k.pick(5, 1), k.pick(5, 1), (u, v) => { const y = lerp(lo, hi, v), z = lerp(s > 0 ? z1 : z0, s > 0 ? z0 : z1, u); const zz = z - (Math.max(z0, z1) === z1 ? Math.max(0, (z - z0) / (z1 - z0)) * v * cut : 0); return { p: [s * X(zz, y, o), y, zz], c: paint === null ? col('#33454c') : shine(v) }; }, { flip: false });
      for (const [z0, z1, cut] of [[0.5, 1.4, 0.42], [-0.42, 0.4, 0]]) { if (L < 2) pane(z0 - 0.035, z1 + 0.045, 1.035, 1.655, cut, 0.009, null); pane(z0, z1, 1.075, 1.615, cut, 0.017); }
      if (L < 2) {
        // Belt strip, arches, lamps, mirror, handles, the rail of the sliding door.
        if (L) { k.box(GLASS, [s * 0.55, 0.74, 2.02], [0.24, 0.17, 0.1], '#fff6df', { faces: 'xXYZ' }); k.box(GLOW, [s * 0.68, 0.82, -2.05], [0.12, 0.26, 0.06], '#b83a2a', { faces: 'xXYz' }); }
        for (const z of [1.28, -1.25]) { const m = k.pick(14, 6), A = (r, o) => Array.from({ length: m + 1 }, (_, i) => { const a = lerp(-0.04, Math.PI + 0.04, i / m); return [s * (0.823 + o), 0.33 + Math.sin(a) * r, z + Math.cos(a) * r * s * -1]; }); k.face(PAINT, A(0.41, 0), mul('#2b2f33', 1)); if (!L) k.rod(PAINT, A(0.42, 0.002), 0.03, 0.03, { sides: 6, colors: [mul(c, 0.8), mul(c, 1.15)], caps: [false, false] }); }
        if (!L) {
          for (const [z0, z1] of [[-2.0, 1.86]]) loft(k, METAL, Array.from({ length: 9 }, (_, i) => { const z = lerp(z0, z1, i / 8), r = S(z); return [[0, -0.025], [0.022, -0.012], [0.022, 0.012], [0, 0.025]].map(([o, y]) => [s * (r[4] + o - 0.004), r[2] + y, z]); }), (i, j) => mul(STEEL, [0.8, 1.05, 1.15, 0.95][j]));
          k.at([s * 0.52, 0.76, 1.99], { rx: Math.PI / 2, ry: 0 }, () => { k.turn(METAL, [[0.125, 0], [0.15, 0.05], [0.135, 0.085], [0.118, 0.08]], 18, (i) => mul(STEEL, [0.7, 1.05, 1.18, 0.8][i]), { cap: false }); k.turn(GLASS, [[0.12, 0.07], [0.085, 0.1], [0, 0.115]], 16, '#fff6df', { cap: false }); });
          k.box(GLOW, [s * 0.72, 0.74, 1.965], [0.07, 0.1, 0.09], '#f5a23a', { faces: 'xXyYZ' }); k.box(GLOW, [s * 0.69, 0.82, -2.045], [0.11, 0.3, 0.07], '#b83a2a', { faces: 'xXyYz' });
          k.rod(PAINT, [[s * 0.8, 1.06, 1.36], [s * 0.92, 1.1, 1.36]], 0.018, 0.018, { sides: 5, colors: [RUBBER, RUBBER], caps: [false, false] });
          loft(k, PAINT, [[1.41, 0.05], [1.38, 0.08], [1.33, 0.082]].map(([z, w]) => oval((x, y) => [s * 0.95 + x, y, z], w, 1.1 - w * 1.15, 1.1 + w * 1.15, 10, 3)), () => mul(c, 1.0)); rect(k, GLASS, (u, v, o) => [s * 0.95 - u, 1.1 + v, 1.328 - o], -0.062, 0.062, -0.075, 0.075, 0, PANE[0], PANE[1]);
          for (const z of [0.62, -0.32]) k.rod(METAL, [[s * 0.822, 0.88, z], [s * 0.85, 0.88, z + 0.01], [s * 0.85, 0.88, z + 0.13], [s * 0.822, 0.88, z + 0.14]], 0.012, 0.012, { sides: 5, colors: steel, caps: [false, false] });
          for (const z of [0.45, -0.52, 1.44]) rect(k, PAINT, (u, v, o) => [s * (0.8225 + o), v, z - s * u], -0.006, 0.006, 0.4, 0.92, 0, mul(c, 0.62)); // door joints
        }
      }
    }
    for (const s of [-1, 1]) for (const z of [1.28, -1.25]) wheel(k, s * (L ? 0.745 : 0.785), z, 0.33, 0.19, 0);
    if (L) { k.box(PAINT, [0, 0.44, 2.08], [1.5, 0.2, 0.1], '#f3f3ec', { faces: 'xXYZ' }); k.box(PAINT, [0, 0.44, -2.08], [1.5, 0.2, 0.1], '#f3f3ec', { faces: 'xXYz' }); } else for (const s of [-1, 1]) loft(k, PAINT, Array.from({ length: 9 }, (_, i) => { const a = i / 4 - 1, z = 2.1 - 0.2 * Math.abs(a) ** 4; return oval((q, y) => [a * 0.8, y, s * (z + q)], 0.055, 0.34, 0.53, 8, 3); }), (i, j) => mul('#f3f3ec', 0.96 + 0.1 * Math.sin(((j + 0.5) / 8) * TAU)));
    k.face(GLASS, [[-0.56, 1.08, -2.092], [0.56, 1.08, -2.092], [0.52, 1.46, -2.092], [-0.52, 1.46, -2.092]].reverse(), [mul(PANE[1], 1), mul(PANE[1], 1), mul(PANE[0], 1.1), mul(PANE[0], 1.1)]);
    if (!L) {
      frame(k, PAINT, (u, v, o) => [-u, v, -2.085 - o], -0.55, 0.55, 1.08, 1.46, 0.05, 0, 0.02, '#33454c', { inner: 0.002, bevel: 0.008 });
      for (const z of [2.158, -2.158]) rect(k, PAINT, (u, v, o) => [Math.sign(z) * u, v, z + Math.sign(z) * o], -0.2, 0.2, 0.39, 0.49, 0, '#3f7fb5', '#5b9fd0');
      frame(k, METAL, (u, v, o) => [u, v, 2.055 + o], -0.24, 0.24, 0.66, 0.8, 0.03, -0.02, 0.03, '#eef2f2', { inner: 0.005, bevel: 0.01 }); for (const v of [0.69, 0.73, 0.77]) panel(k, METAL, (u, q, o) => [u, q, 2.06 + o], -0.24, 0.24, v - 0.01, v + 0.01, 0, 0.012, '#eef2f2', 'f', 0); // grille: a small smile of chrome
      for (const s of [-1, 1]) { k.rod(METAL, [[s * 0.52, 1.93, -1.5], [s * 0.52, 1.95, -1.4], [s * 0.52, 1.95, 0.0], [s * 0.52, 1.88, 0.12]], 0.02, 0.02, { sides: 6, colors: steel }); k.rod(PAINT, [[s * 0.28 - 0.2, 1.1 + 0.02, 1.74], [s * 0.28 + 0.12, 1.36, 1.545]], 0.008, 0.008, { sides: 4, colors: [RUBBER, RUBBER], caps: [false, false] }); }
      for (const z of [-1.2, -0.7, -0.2]) k.rod(METAL, [[-0.52, 1.95, z], [0.52, 1.95, z]], 0.018, 0.018, { sides: 6, colors: steel, caps: [false, false] });
      carton(k, [0.12, 1.96, -0.95], [0.5, 0.26, 0.4]); k.at([-0.28, 1.96, -0.45], {}, () => k.box(PAINT, [0, 0.11, 0], [0.34, 0.22, 0.3], '#e98a74', { faces: 'xXYzZ' }));
    } else if (L < 2) k.box(METAL, [0, 1.92, -0.7], [1.1, 0.05, 1.9], '#e8ece9', { faces: 'xXYzZ' });
  },
});

// ------------------------------------------------------------------ small things

define('town.bench', {
  description: 'Park bench (1.7 m along X), back at -Z: warm slats on cast legs.',
  radius: 0.8, params: { color: '#d59a58' },
  build(k, p, rng) {
    const L = k.level, iron = ['#335a56', '#4f8580'];
    for (let i = 0; i < k.pick(4, 1); i++) k.box(WOOD, [0, 0.46 - (L ? 0 : 0.012 * Math.sin((i / 3) * Math.PI)), L ? 0 : 0.19 - i * 0.125], [1.7, 0.05, L ? 0.46 : 0.105], mul(p.color, 1 + rng.range(-0.04, 0.04)), { faces: L ? 'xXYzZ' : 'xXyYzZ' });
    for (let i = 0; i < k.pick(3, 1); i++) k.at([0, 0.62 + (L ? 0.13 : i * 0.13), -0.26 - i * 0.03], { rx: -0.18 }, () => k.box(WOOD, [0, 0, 0], [1.7, L ? 0.36 : 0.105, 0.04], mul(p.color, 1 + rng.range(-0.04, 0.04)), { faces: 'xXyYzZ' }));
    if (L > 1) return;
    for (const s of [-0.68, 0.68]) {
      if (L) { k.beam(METAL, [s, -0.1, 0.2], [s, 0.44, 0.16], 0.07, 0.07, { colors: iron, end: null }); k.beam(METAL, [s, -0.1, -0.24], [s, 0.98, -0.36], 0.07, 0.07, { colors: iron }); continue; }
      const R = (pts, r = 0.028) => k.rod(PAINT, pts.map(([y, z]) => [s, y, z]), r, r, { sides: 7, colors: iron, end: iron[1] }); // cast iron: a sweeping leg, back and arm rest
      R([[-0.05, 0.26], [0.04, 0.22], [0.24, 0.17], [0.4, 0.2], [0.425, 0.1], [0.42, -0.2]]); R([[-0.05, -0.32], [0.04, -0.27], [0.3, -0.22], [0.46, -0.25], [0.98, -0.355]]); R([[0.43, 0.2], [0.58, 0.24], [0.66, 0.2], [0.67, 0.02], [0.66, -0.28]], 0.022);
      k.rod(PAINT, Array.from({ length: 9 }, (_, i) => { const a = i * 0.7, r = 0.085 - i * 0.007; return [s, 0.22 + Math.cos(a) * r, -0.02 + Math.sin(a) * r]; }), 0.012, 0.012, { sides: 5, colors: iron });
    }
  },
});

define('town.bin', {
  description: 'Pair of sorting bins (0.95 m high) with round lids, green and blue; front +Z.',
  radius: 0.55, params: { colors: ['#5ba35a', '#4a92c4'] },
  build(k, p) {
    const L = k.level;
    p.colors.forEach((c, i) => k.at([(i - 0.5) * 0.58, 0, 0], {}, () => {
      if (L) { k.box(PAINT, [0, 0.4, 0], [0.42, 0.82, 0.42], c, { faces: 'xXzZ', top: 1.18 }); k.box(PAINT, [0, 0.87, 0], [0.54, 0.12, 0.54], mul(c, 0.85), { faces: 'xXYzZ', top: 0.84 }); return; }
      const lid = mul(c, 0.8), sec = (y, w, e = 5) => oval((x, z) => [x, y, z], w, -w, w, 16, e);
      loft(k, PAINT, [sec(-0.02, 0.2), sec(0.03, 0.215), sec(0.4, 0.232), sec(0.8, 0.25)], (r) => mul(c, [0.7, 0.9, 0.98, 1.05][r]), { caps: [false, false] });
      loft(k, PAINT, [sec(0.78, 0.268), sec(0.8, 0.282), sec(0.87, 0.282), sec(0.93, 0.25), sec(0.97, 0.16, 3), sec(0.985, 0.04, 2)], (r) => mul(lid, [0.8, 1, 1.05, 1.2, 1.3, 1.3][r]), { caps: [false, true] });
      const at = (u, v, o) => [u, v, 0.24 + o];
      rect(k, PAINT, at, -0.12, 0.12, 0.64, 0.72, 0.008, '#2b373e'); frame(k, PAINT, at, -0.12, 0.12, 0.64, 0.72, 0.025, 0, 0.025, mul(c, 1.15), { inner: 0.009, bevel: 0.008 });
      k.face(PAINT, Array.from({ length: 16 }, (_, j) => [Math.cos((j / 16) * TAU) * 0.115, 0.4 + Math.sin((j / 16) * TAU) * 0.115, 0.236]), mul('#fbf6e8', 1));
      if (i) for (let j = 0; j < 3; j++) { const a = (j / 3) * TAU + 0.5, q = (r, t) => [Math.cos(a + t) * r, 0.4 + Math.sin(a + t) * r, 0.24]; k.face(PAINT, [q(0.05, 0), q(0.08, 0), q(0.082, 0.7), q(0.082, 1.3), q(0.05, 1.3), q(0.05, 0.7)], mul(c, 0.9)); k.face(PAINT, [q(0.035, 1.3), q(0.097, 1.3), q(0.066, 1.85)], mul(c, 0.9)); }
      else k.face(PAINT, [[0, 0.32, 0.24], [0.06, 0.37, 0.24], [0.065, 0.43, 0.24], [0, 0.49, 0.24], [-0.065, 0.43, 0.24], [-0.06, 0.37, 0.24]], mul(c, 0.95));
    }));
  },
});

define('town.planter', {
  description: 'Long planter of pale concrete (1.8 m along X) with a clipped hedge and flowers.',
  radius: 0.95, params: { length: 1.8, flowers: ['#e8604f', '#f4b63f', '#f3b6c6'] },
  build(k, p, rng) {
    const w = p.length, L = k.level;
    k.box(WALL, [0, 0.2, 0], [w, 0.5, 0.56], '#e6cfa2', { faces: 'xXYzZ', r: 0.05 });
    if (!L) { // stone feet, and raised panels of glazed tile between pale frames
      for (const s of [-1, 1]) k.box(STONE, [s * (w / 2 - 0.2), 0.02, 0], [0.24, 0.1, 0.66], '#cdb58a', { faces: 'xXYzZ', r: 0.025 });
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.box(GLAZE, [(i - 1) * (w - 0.24) / 3, 0.225, s * 0.285], [(w - 0.24) / 3 - 0.09, 0.2, 0.05], mul(['#4fa394', '#5bb0a0', '#489a8e'][(i + (s > 0)) % 3], 1), { faces: s > 0 ? 'xXyYZ' : 'xXyYz', r: 0.02 });
      for (const s of [-1, 1]) k.box(GLAZE, [s * (w / 2 + 0.005), 0.225, 0], [0.05, 0.2, 0.34], '#4fa394', { faces: s > 0 ? 'XyYzZ' : 'xyYzZ', r: 0.02 });
    }
    if (L < 2) k.box(WALL, [0, 0.43, 0], [w + 0.08, 0.09, 0.64], CREAM, { faces: L ? 'xXYzZ' : 'xXyYzZ', r: 0.035 });
    if (L > 1) { k.ball(BUSH, [0, 0.42, 0], [w * 0.92, 0.46, 0.54], LEAVES[1], { sides: 7 }); return; }
    // One hedge of rolling mounds, leaves in its outline, flowers in clumps of a colour.
    const ph = rng() * 6, B = (u) => 0.86 + 0.14 * Math.sin(u * 7 + ph) + 0.07 * Math.sin(u * 13 + ph), E = (a) => Math.sqrt(Math.max(0, 1 - Math.abs(a * 2 - 1) ** 5)), top = (u, a, t) => [u, 0.42 + Math.sin(t) * 0.42 * B(u) * E(a), Math.cos(t) * 0.27 * (0.75 + 0.25 * E(a))], base = mix(LEAVES[0], '#3f7a3c', 0.25);
    k.sheet(BUSH, k.pick(11, 7), k.pick(6, 4), (a, b) => { const u = (a - 0.5) * (w - 0.08), t = b * Math.PI; return { p: top(u, a, t), c: mul(base, lerp(0.6, 1.14, Math.sin(t) ** 0.8 * E(a)) * (0.9 + 0.12 * B(u))) }; });
    const many = k.pick(84, 26);
    for (let i = 0; i < many; i++) { // round leaves lying like scales on it, their tips lifted
      const a = 0.03 + 0.94 * ((i * 0.618) % 1), u = (a - 0.5) * (w - 0.08), t = lerp(0.1, 3.0, (i + rng()) / many), q = top(u, a, t), S = Math.sin(t), C = Math.cos(t), l = rng.range(0.11, 0.15) * (L ? 1.6 : 1), lean = rng.range(-0.7, 0.7), c = mul(LEAVES[i % 3], lerp(0.85, 1.2, S) * rng.range(0.94, 1.06)), P = (x, d, o) => [q[0] + (x + lean * d) * l, q[1] + (S * o - Math.abs(C) * d) * l, q[2] + (C * o + Math.sign(C) * S * d) * l];
      if (L) k.face(BUSH, C > 0 ? [P(0, -0.5, 0.05), P(-0.42, 0.05, 0.1), P(0, 0.7, 0.2), P(0.42, 0.05, 0.1)].reverse() : [P(0, -0.5, 0.05), P(-0.42, 0.05, 0.1), P(0, 0.7, 0.2), P(0.42, 0.05, 0.1)], mul(c, 1.05));
      else leaf(k, [P(0, -0.5, 0.0), P(0.34, -0.22, 0.05), P(0.42, 0.14, 0.09), P(0.24, 0.5, 0.15), P(0, 0.66, 0.2), P(-0.24, 0.5, 0.15), P(-0.42, 0.14, 0.09), P(-0.34, -0.22, 0.05)], [0.8, 0.88, 1, 1.1, 1.18, 1.1, 1, 0.88].map((e) => mul(c, e)), [0, S + 0.3, C]);
    }
    if (L) { for (let i = 0; i < 10; i++) { const a = (i + 0.5) / 10, u = (a - 0.5) * (w - 0.2), t = [0.8, 1.5, 2.2][i % 3], q = top(u, a, t); k.ball(BUSH, [q[0], q[1] - 0.02, q[2]], [0.13, 0.09, 0.13], p.flowers[Math.floor(a * 5) % p.flowers.length], { sides: 5, rows: 1 }); } return; }
    for (let i = 0; i < 17; i++) { const a = (i + rng.range(0.1, 0.9)) / 17, u = (a - 0.5) * (w - 0.2), t = rng.range(0.55, 2.1), q = top(u, a, t); flower(k, [q[0], q[1] + 0.02, q[2] + Math.cos(t) * 0.02], [rng.range(-0.3, 0.3), Math.sin(t) + 0.2, Math.cos(t) + 0.1], rng.range(0.055, 0.075), p.flowers[Math.floor(a * 5) % p.flowers.length]); }
  },
});

define('town.parcels', {
  description: 'Heap of parcels (1.9 m along X, 1.3 m high) of many sizes on a pallet, a few in colour.',
  radius: 1, params: {},
  build(k, p, rng) {
    const L = k.level;
    if (L === 1) k.box(WOOD, [0, 0.07, 0], [2, 0.12, 1], '#c08a55', { faces: 'xXYzZ' });
    if (L > 1) { k.box(PAINT, [-0.3, 0.55, 0], [1.2, 1.1, 0.85], '#d3a066', { faces: 'xXYzZ' }); k.box(PAINT, [0.6, 0.35, 0], [0.7, 0.7, 0.8], '#dcae76', { faces: 'xXYzZ' }); return; }
    if (!L) { for (let i = 0; i < 6; i++) k.box(WOOD, [0, 0.115, -0.42 + i * 0.168], [2, 0.03, 0.13], mul('#cf9a62', 1 + rng.range(-0.05, 0.05)), { faces: 'xXYzZ', r: 0.008 }); for (const x of [-0.92, 0, 0.92]) k.box(WOOD, [x, 0.045, 0], [0.12, 0.11, 0.98], '#a9764a', { faces: 'xXzZ', r: 0 }); }
    for (const [x, y, z, s] of [[-0.62, 0.13, -0.05, 0.62], [0.08, 0.13, -0.12, 0.56], [0.68, 0.13, 0.02, 0.48], [-0.5, 0.75, -0.08, 0.46], [0.14, 0.69, -0.06, 0.38], [0.7, 0.61, -0.02, 0.3], [-0.46, 1.21, -0.05, 0.26]]) carton(k, [x, y, z], [s * 1.12, s, s], rng);
    for (const [x, z, s, c, ry] of [[0.28, 0.4, [0.42, 0.34, 0.24], '#4fae9f', 0.1], [-0.2, 0.42, [0.34, 0.22, 0.22], '#e98a74', -0.15]]) k.at([x, 0.13, z], { ry }, () => { k.box(PAINT, [0, s[1] / 2, 0], s, c, { faces: 'xXYzZ' }); if (!L) { k.box(PAINT, [0, s[1] / 2, 0], [0.05, s[1] + 0.008, s[2] + 0.008], '#fff3cf', { faces: 'YzZ', r: 0 }); k.box(PAINT, [0, s[1] / 2, 0], [s[0] + 0.008, s[1] + 0.008, 0.05], '#fff3cf', { faces: 'xXY', r: 0 }); } });
  },
});

define('town.hoop', {
  description: 'Basketball stand: blue padded post, arm and white board, rim at 3.05 m about 1.2 m before the post, looking towards +Z.',
  radius: 0.8, params: { color: '#3f7fb5' },
  build(k, p) {
    const L = k.level, c = [mul(p.color, 0.85), mul(p.color, 1.08)], z = 1.0, r = '#e2583c';
    k.box(PAINT, [0, 0.12, -0.45], [1.1, 0.3, 1.5], mul(p.color, 0.9), { faces: 'xXYzZ', r: 0.06 });
    if (!L) k.box(PAINT, [0, 0.29, -0.8], [0.9, 0.1, 0.6], '#f2c247', { faces: 'xXYzZ' });
    k.beam(PAINT, [0, 0.2, -0.5], [0, 2.7, -0.1], 0.2, 0.2, { colors: c, end: null, r: 0.04 }); k.beam(PAINT, [0, 2.62, -0.13], [0, 3.35, z - 0.05], 0.15, 0.15, { colors: c, end: c[1], r: 0.035 });
    if (L < 2) { k.beam(CANVAS, [0, 0.25, -0.44], [0, 1.9, -0.18], 0.36, 0.36, { colors: ['#e26a4a', '#f08a5f'], end: '#f08a5f', r: 0.09 }); k.beam(PAINT, [0, 1.9, -0.2], [0, 3.05, z - 0.05], 0.08, 0.08, { colors: c, end: null }); }
    if (!L) for (const t of [0.33, 0.66]) k.beam(CANVAS, [0, lerp(0.25, 1.9, t), lerp(-0.44, -0.18, t)], [0, lerp(0.25, 1.9, t) + 0.05, lerp(-0.44, -0.18, t) + 0.008], 0.375, 0.375, { colors: ['#b94c33', '#b94c33'], end: null, r: 0.09 });
    k.box(PAINT, [0, 3.42, z], [1.8, 1.05, 0.05], '#fbfcfa', { faces: 'xXyYzZ', r: 0.018 });
    const m = (x0, x1, y0, y1) => rect(k, PAINT, (u, v, o) => [u, v, z + 0.026 + o], x0, x1, y0, y1, 0, r);
    if (L === 1) { m(-0.86, 0.86, 2.94, 2.99); m(-0.86, 0.86, 3.85, 3.9); m(-0.86, -0.81, 2.94, 3.9); m(0.81, 0.86, 2.94, 3.9); }
    if (!L) { frame(k, PAINT, (u, v, o) => [u, v, z + 0.02 + o], -0.86, 0.86, 2.94, 3.9, 0.045, -0.03, 0.03, r, { inner: 0.006, bevel: 0.012 }); m(-0.3, 0.3, 3.5, 3.54); m(-0.3, 0.3, 3.1, 3.14); m(-0.3, -0.26, 3.1, 3.54); m(0.26, 0.3, 3.1, 3.54); }
    const n = k.pick(18, 8, 5), q = (i, e, y) => [Math.cos((i / n) * TAU) * e, y, z + 0.3 + Math.sin((i / n) * TAU) * e];
    if (L) for (let i = 0; i < n; i++) k.beam(METAL, q(i, 0.23, 3.05), q(i + 1, 0.23, 3.05), 0.03, 0.03, { colors: [r, '#f07a55'], end: null });
    else { k.rod(PAINT, Array.from({ length: n + 1 }, (_, i) => q(i, 0.23, 3.05)), 0.014, 0.014, { sides: 6, colors: [mul(r, 0.9), '#f07a55'], caps: [false, false] }); k.box(PAINT, [0, 3.03, z + 0.06], [0.2, 0.12, 0.09], r, { faces: 'xXyYZ' }); }
    if (!L) { // net of crossed cords, drawn in at the waist
      const N = 10, R = [0.222, 0.19, 0.15, 0.13], Y = [3.04, 2.88, 2.74, 2.6], P = (i, j) => [Math.cos(((i + j / 2) / N) * TAU) * R[j], Y[j], z + 0.3 + Math.sin(((i + j / 2) / N) * TAU) * R[j]], D = { ...CLOTH, wind: 0.5 };
      for (let j = 0; j < 3; j++) for (let i = 0; i < N; i++) for (const e of [0, -1]) { const a = P(i, j), b = P(i + e, j + 1), x = 0.006; k.face(D, [[a[0], a[1], a[2] - x], [a[0], a[1], a[2] + x], [b[0], b[1], b[2] + x], [b[0], b[1], b[2] - x]], mul('#ffffff', 0.98), [j * 0.02, j * 0.02, (j + 1) * 0.02, (j + 1) * 0.02]); }
    }
  },
});

define('town.mailbox', {
  description: 'Round-topped letter box (1.3 m) in leaf green with a cream stripe, a slot and a small smile; front +Z.',
  radius: 0.35, params: { color: '#3f9a6a' },
  build(k, p) {
    const L = k.level, c = p.color, n = k.pick(20, 8, 6);
    k.turn(PAINT, L ? [[0.27, 0], [0.27, 0.14], [0.22, 0.18], [0.24, 1.0], [0.29, 1.03], [0.28, 1.12], [0.16, 1.27], [0, 1.32]] : [[0.27, 0], [0.275, 0.03], [0.275, 0.12], [0.25, 0.15], [0.225, 0.18], [0.24, 1.0], [0.285, 1.02], [0.297, 1.05], [0.285, 1.1], [0.24, 1.18], [0.15, 1.26], [0.06, 1.3], [0, 1.31]], n, (i) => mul(c, L ? (i < 2 ? 0.7 : 1) : [0.6, 0.72, 0.76, 0.8, 0.86, 1.02, 0.8, 1.08, 1.12, 1.12, 1.15, 1.18, 1.18][i]), { cap: false });
    if (L > 1) return;
    k.turn(PAINT, L ? [[0.232, 0.55], [0.243, 0.75]] : [[0.23, 0.545], [0.2385, 0.555], [0.2425, 0.745], [0.235, 0.755]], n, (i) => mul('#fbf4e2', L ? 1 : [0.85, 0.97, 1.02, 1][i]), { cap: false });
    if (L) return;
    const at = (u, v, o) => { const a = u / 0.24; return [Math.sin(a) * (0.238 + o), v, Math.cos(a) * (0.238 + o)]; };
    k.box(PAINT, [0, 0.91, 0.235], [0.26, 0.09, 0.05], mul(c, 1.1), { faces: 'xXyYZ', r: 0.016 }); rect(k, PAINT, (u, v, o) => [u, v, 0.2605 + o], -0.1, 0.1, 0.892, 0.922, 0, '#1d3630'); k.box(PAINT, [0, 0.965, 0.255], [0.29, 0.02, 0.08], mul(c, 1.18), { faces: 'xXyYZ', r: 0.006 });
    for (const s of [-1, 1]) { k.face(PAINT, Array.from({ length: 10 }, (_, i) => at(s * 0.075 + Math.cos((i / 10) * TAU) * 0.018, 0.675 + Math.sin((i / 10) * TAU) * 0.026, 0.006)), mul('#33403b', 1)); k.face(PAINT, Array.from({ length: 10 }, (_, i) => at(s * 0.125 + Math.cos((i / 10) * TAU) * 0.024, 0.635 + Math.sin((i / 10) * TAU) * 0.016, 0.006)), mul('#f0a58e', 1)); }
    for (let i = 0; i < 6; i++) { const S = (t, e) => { const a = t * 2 - 1; return at(a * 0.045, 0.64 + a * a * 0.018 + e, 0.006); }; k.face(PAINT, [S(i / 6, -0.006), S((i + 1) / 6, -0.006), S((i + 1) / 6, 0.006), S(i / 6, 0.006)], mul('#33403b', 1)); }
    frame(k, PAINT, at, -0.1, 0.1, 0.26, 0.48, 0.016, 0, 0.012, mul(c, 1.1), { inner: 0.002, bevel: 0.005 }); k.ball(BRASS, at(0.065, 0.36, 0.0), [0.035, 0.035, 0.03], '#e6b75c', { sides: 6, rows: 2 });
  },
});

define('town.drying', {
  description: 'Drying frame (3 m along X, 1.8 m high) with quilts, sheets and shirts that move in the wind.',
  radius: 1.5, params: { length: 3 },
  build(k, p) {
    const w = p.length / 2, L = k.level, c = steel;
    for (const s of [-1, 1]) for (const q of [-1, 1]) { if (L) k.beam(METAL, [s * w, -0.1, q * 0.45], [s * w, 1.8, 0], 0.05, 0.05, { colors: c, end: null }); else k.rod(PAINT, [[s * w, -0.1, q * 0.47], [s * w, 1.8, 0]], 0.026, 0.024, { sides: 7, colors: c, caps: [false, false] }); }
    if (L) k.beam(METAL, [-w, 1.8, 0], [w, 1.8, 0], 0.05, 0.05, { colors: c, end: null }); else { k.rod(PAINT, [[-w - 0.06, 1.8, 0], [w + 0.06, 1.8, 0]], 0.026, 0.026, { sides: 7, colors: c, end: '#4fae9f' }); for (const s of [-1, 1]) k.rod(PAINT, [[s * w, 0.55, -0.31], [s * w, 0.55, 0.31]], 0.018, 0.018, { sides: 5, colors: c, caps: [false, false] }); }
    washing(k, [-w + 0.05, 1.83, 0], [w - 0.05, 1.83, 0], { n: k.pick(5, 3, 2), drop: 1.15, rope: false, colors: ['#fdf8ea', '#f3a78f', '#8cc3dc', '#f6d97e', '#b7dba4', '#e7b4cf'] });
    if (L < 2) k.at([w + 0.35, 0, 0.2], {}, () => { k.turn(PAINT, L ? [[0.2, 0], [0.28, 0.26], [0.26, 0.26], [0.18, 0.06]] : [[0.19, 0], [0.2, 0.02], [0.265, 0.24], [0.295, 0.25], [0.295, 0.275], [0.262, 0.27], [0.19, 0.07], [0, 0.06]], k.pick(16, 6), (i) => mul('#5bb6d0', L ? 1 : [0.7, 0.85, 1.02, 1.05, 1.15, 0.95, 0.75, 0.7][i]), { cap: false }); if (!L) k.ball(CANVAS, [0.02, 0.05, 0], [0.38, 0.24, 0.36], '#fdf8ea', { sides: 7, lump: 0.1 }); });
  },
});

define('town.stall', {
  description: 'Breakfast table under a parasol (2.4 m across): round table with bowls and a steamer, four plastic stools. color, color2: gores of the parasol.',
  radius: 1.3, params: { color: '#e2583c', color2: '#fff4d8' },
  steam: () => [{ at: [0.12, 0.95, 0.1], height: 0.8, width: 0.08, strength: 0.24 }],
  build(k, p) {
    const L = k.level, n = k.pick(8, 8, 6), R = 1.35;
    k.rod(PAINT, [[0, 0, 0], [0, 2.5, 0]], 0.032, 0.028, { sides: 8, colors: ['#e6ebe8', '#ffffff'] });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, b = ((i + 1) / n) * TAU, c = mul(i % 2 ? p.color : p.color2, 1), P = (q, r, y) => [Math.cos(q) * r, y, Math.sin(q) * r];
      if (L) { k.face(CANVAS, [P(b, R, 2.05), P(a, R, 2.05), P(a, 0.02, 2.56), P(b, 0.02, 2.56)], c); k.face(CANVAS, [P(a, R, 2.05), P(b, R, 2.05), P(b, 0.02, 2.52), P(a, 0.02, 2.52)], mul(c, 0.62)); continue; }
      // Cloth between two ribs: it hangs a little, and is drawn in at the edge.
      const Q = (u, r, o = 0) => { const h = Math.sin(u * Math.PI), e = r / R; return P(lerp(a, b, u), r * (1 - 0.055 * h * e), 2.56 - 0.5 * e ** 1.55 - 0.075 * h * e + o); };
      k.sheet(CANVAS, 4, 4, (u, v) => ({ p: Q(1 - u, lerp(R, 0.03, v)), c: mul(c, lerp(0.95, 1.06, v)) }));
      k.sheet(CANVAS, 2, 2, (u, v) => ({ p: Q(u, lerp(R, 0.03, v), -0.035 * Math.sin(v * Math.PI) - 0.012), c: mul(c, 0.62) }));
      const m = 6, hem = (u, d, o) => { const q = Q(u, R); return [q[0] * (1 + o), q[1] - d, q[2] * (1 + o)]; }, arc = Array.from({ length: m + 1 }, (_, j) => hem(j / m, 0.1 + 0.075 * Math.abs(Math.sin((j / m) * TAU)), 0)), top = [hem(1, 0, 0.004), hem(0.5, 0, 0.004), hem(0, 0, 0.004)];
      k.face(CANVAS, [...arc, ...top].reverse(), [mul(c, 1), mul(c, 1), mul(c, 1), ...arc.map(() => mul(c, 0.88))]); k.face(CANVAS, [...arc, ...top].map(([x, y, z]) => [x * 0.99, y, z * 0.99]), mul(c, 0.66));
      k.rod(PAINT, [P(a, R * 0.98, 2.035), P(a, R * 0.5, 2.36)], 0.012, 0.012, { sides: 3, colors: ['#e6ebe8', '#ffffff'], caps: [false, false] }); k.rod(PAINT, [P(a, R * 0.5, 2.36), P(a, 0.04, 2.1)], 0.009, 0.009, { sides: 3, colors: ['#e6ebe8', '#ffffff'], caps: [false, false] });
    }
    if (!L) { k.ball(PAINT, [0, 2.54, 0], [0.1, 0.13, 0.1], p.color, { sides: 9 }); k.turn(PAINT, [[0.05, 2.06], [0.05, 2.14]], 8, STEEL, { bottom: true }); }
    k.turn(PAINT, L ? [[0.5, 0.68], [0.52, 0.71], [0.5, 0.74]] : [[0.44, 0.67], [0.505, 0.685], [0.52, 0.71], [0.51, 0.735], [0.48, 0.742]], k.pick(18, 9, 6), (i) => mul('#fbf6ea', L ? 1 : [0.7, 0.86, 1, 1.04, 1.02][i]), { bottom: true });
    if (L < 2) k.turn(PAINT, L ? [[0.26, 0], [0.05, 0.08], [0.05, 0.68]] : [[0.3, 0], [0.3, 0.03], [0.24, 0.06], [0.08, 0.1], [0.055, 0.16], [0.055, 0.68]], k.pick(14, 5), (i) => mul(STEEL, L ? 1 : [0.75, 1.05, 1.1, 0.9, 0.95, 0.85][i]), { cap: false });
    if (L > 1) return;
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.5; k.at([Math.cos(a) * 0.86, 0, Math.sin(a) * 0.86], {}, () => stool(k, i % 2 ? '#4a92c4' : '#e2583c')); }
    if (L) return;
    k.at([0.12, 0.74, 0.1], {}, () => steamers(k, 1, 0.17));
    for (const [x, z] of [[-0.24, 0.12], [-0.1, -0.24], [0.3, -0.18]]) k.at([x, 0.742, z], {}, () => { k.turn(GLAZE, [[0.045, 0], [0.05, 0.015], [0.09, 0.05], [0.102, 0.075], [0.094, 0.072], [0.075, 0.055], [0, 0.055]], 11, (i) => (i > 5 ? mul('#f2e2b8', 1) : mul('#fdfcf6', [0.7, 0.85, 1, 1.05, 0.95, 0.8][i])), { cap: false }); k.turn(GLAZE, [[0.0965, 0.0655], [0.1005, 0.0725]], 10, '#5b8fc0', { cap: false }); });
    k.at([-0.02, 0.742, 0.32], { ry: 0.4 }, () => { k.turn(GLAZE, [[0.05, 0], [0.1, 0.012], [0.12, 0.024], [0.1, 0.018], [0, 0.012]], 14, (i) => mul('#fdfcf6', [0.7, 0.9, 1.05, 0.95, 0.92][i]), { cap: false }); for (const s of [-0.025, 0.025]) k.rod(CLAY, [[-0.13, 0.03, s], [0.0, 0.036, s * 1.3], [0.13, 0.03, s]], 0.022, 0.022, { sides: 6, colors: ['#c98a3c', '#efbd68'], end: '#f3cf8a' }); }); // fried dough sticks
    k.at([0.16, 0.742, -0.34], {}, () => { k.turn(CLAY, [[0.035, 0], [0.04, 0.05], [0.04, 0.09], [0.032, 0.095]], 9, '#4fae8c'); for (const a of [0.3, 1.5, 2.9, 4.4]) k.rod(WOOD, [[Math.cos(a) * 0.01, 0.06, Math.sin(a) * 0.01], [Math.cos(a) * 0.05, 0.24, Math.sin(a) * 0.05]], 0.005, 0.005, { sides: 3, colors: ['#c98a5a', '#e8b98a'], caps: [false, false] }); });
  },
});

// ------------------------------------------------------------------ banks, steps, bridges

define('town.rail', {
  description: 'Railing of the stream bank (length 4 m along X, 1.05 m high): square concrete posts with round caps and two teal rails. Rows join when placed 4 m apart.',
  radius: 2, params: { length: 4, color: '#4a9a92' },
  build(k, p) {
    const w = p.length, L = k.level, n = Math.max(1, Math.round(w / 2)), c = [mul(p.color, 0.84), mul(p.color, 1.04)];
    for (let i = 0; i <= n; i++) { const x = lerp(-w / 2, w / 2, i / n); k.box(WALL, [x, 0.35, 0], [0.2, 1.3, 0.2], '#ece4d3', { faces: 'xXYzZ', tone: [1.02, 0.86] }); if (!L) { k.box(WALL, [x, 1.01, 0], [0.27, 0.07, 0.27], '#fbf5e6', { faces: 'xXyYzZ' }); k.ball(WALL, [x, 1.0, 0], [0.22, 0.15, 0.22], '#fbf5e6', { sides: 8, rows: 2, dark: 0.8, light: 1.04 }); } }
    for (const y of k.pick([0.38, 0.84], [0.38, 0.84], [0.7])) { if (L) k.beam(PAINT, [-w / 2, y, 0], [w / 2, y, 0], 0.07, k.pick(0.08, 0.1, 0.3), { colors: c, end: null }); else k.rod(PAINT, [[-w / 2, y, 0], [w / 2, y, 0]], 0.042, 0.042, { sides: 8, colors: c, caps: [false, false] }); }
  },
});

define('town.wall', {
  description: 'Stretch of embankment wall (length 4 m along X, 0.5 m thick): cap at y = height (0.45 m), pale panels with ribs and weep holes on the side of +Z reaching `depth` (3 m) below y = 0. Rows join when placed 4 m apart.',
  radius: 2, params: { length: 4, height: 0.45, depth: 3 }, shade: { ground: false, strength: 0.5 },
  build(k, p, rng) {
    const w = p.length, { height: h, depth: d } = p, L = k.level, c = col('#e4d0a6'), Z = (v) => 0.2 + ((h - v) / (h + d)) * 0.1, wet = mul(MOSS, 0.68), t = 1 + rng.range(-0.02, 0.02);
    const V = k.pick([h - 0.12, -0.35, -1.1, -1.9, -d], [h - 0.12, -1.1, -d], [h - 0.12, -d]), tone = (v) => mix(mul(c, t), wet, smoothstep(-0.2, -2.6, v) * 0.85);
    for (let i = 0; i + 1 < V.length; i++) { const a = V[i + 1], b = V[i]; k.face(WALL, [[-w / 2, a, Z(a)], [w / 2, a, Z(a)], [w / 2, b, Z(b)], [-w / 2, b, Z(b)]], [tone(a), tone(a), tone(b), tone(b)]); }
    if (!L) for (const x of [-w / 2, 0]) for (let i = 0; i + 1 < V.length; i++) { // ribs with round edges
      const A = V[i + 1], B = V[i], S = (v) => [[-0.1, 0], [-0.075, 0.06], [0.075, 0.06], [0.1, 0]].map(([u, o], j) => k.vn([x + u, v, Z(v) + o], mul(tone(v), [0.86, 1.06, 1.06, 0.86][j]), [[-1, 0, 0.6], [-0.4, 0, 1], [0.4, 0, 1], [1, 0, 0.6]][j])), P = S(A), Q = S(B);
      for (let j = 0; j < 3; j++) k.out(WALL, [P[j], P[j + 1], Q[j + 1], Q[j]]);
    }
    k.face(WALL, [[w / 2, -0.4, -0.25], [-w / 2, -0.4, -0.25], [-w / 2, h - 0.12, -0.25], [w / 2, h - 0.12, -0.25]], [mul(c, 0.8), mul(c, 0.8), mul(c, 0.98), mul(c, 0.98)]);
    k.box(WALL, [0, h - 0.05, 0], [w, 0.16, 0.64], '#f6e6c4', { faces: L ? (L > 1 ? 'YzZ' : 'xXyYzZ') : 'yYzZ', vary: 0.01, r: 0.045 });
    if (!L) for (const x of [-w / 4, w / 4]) { const y = -0.7, o = Z(y) + 0.008; k.face(PAINT, Array.from({ length: 8 }, (_, i) => [x + Math.cos((i / 8) * TAU) * 0.075, y + Math.sin((i / 8) * TAU) * 0.075, o]), mul('#5d6258', 1)); k.face(WALL, [[x - 0.09, y - 1.2, Z(y - 1.2) + 0.006], [x + 0.09, y - 1.2, Z(y - 1.2) + 0.006], [x + 0.05, y - 0.07, o], [x - 0.05, y - 0.07, o]], [tone(y - 1.2), tone(y - 1.2), mul(MOSS, 0.85), mul(MOSS, 0.85)]); }
  },
});

define('town.step', {
  description: 'One stone step (width 2.4 m along X, 0.5 m deep, top at y = 0.09, 0.4 m into the ground): two or three worn slabs with moss in the joints; place it every 0.45 m along a stair, front towards +Z (downhill).',
  radius: 0.5, params: { width: 2.4, depth: 0.5, rise: 0.09 }, shade: false,
  build(k, p, rng) {
    const { width: w, depth: d, rise: y } = p, L = k.level, n = k.pick(rng.int(2, 3), 1);
    let x = -w / 2;
    for (let i = 0; i < n; i++) {
      const b = i === n - 1 ? w / 2 : x + (w / n) * rng.range(0.85, 1.15), c = mul(mix('#cbc1ac', '#a8b07e', rng() < 0.35 ? 0.22 : 0.05), rng.range(0.97, 1.04)), j = () => (L ? 0 : rng.range(-0.012, 0.012)), e = L ? 0 : 0.05, g = L ? 0 : 0.012, hi = y + j();
      if (L) { k.face(STONE, [[x, hi, d / 2], [b, hi, d / 2], [b, hi, -d / 2], [x, hi, -d / 2]], [mul(c, 1.1), mul(c, 1.1), mul(c, 0.96), mul(c, 0.96)]); k.face(STONE, [[x, -0.4, d / 2], [b, -0.4, d / 2], [b, hi, d / 2], [x, hi, d / 2]], [mul(c, 0.55), mul(c, 0.55), mul(c, 0.86), mul(c, 0.86)]); } else {
        const f = d / 2 + j(), u = [0, 1, 0], v = [0, 0.1, 1], T = [k.vn([x + g + e * 0.4, hi, f - e], mul(c, 1.12), u), k.vn([b - g - e * 0.4, hi + j(), f - e], mul(c, 1.12), u), k.vn([b - g, hi, -d / 2], mul(c, 0.92), u), k.vn([x + g, hi, -d / 2], mul(c, 0.92), u)], F = [k.vn([x + g, hi - e, f], mul(c, 0.96), v), k.vn([b - g, hi - e, f], mul(c, 0.96), v)]; // nose worn round
        k.out(STONE, [...T]); k.out(STONE, [F[0], F[1], T[1], T[0]]); k.out(STONE, [k.vn([x + g, -0.4, f], mul(c, 0.55), v), k.vn([b - g, -0.4, f], mul(c, 0.55), v), F[1], F[0]]);
      }
      if (!i) k.face(STONE, [[-w / 2, -0.4, -d / 2], [-w / 2, -0.4, d / 2], [-w / 2, hi - 0.04, d / 2], [-w / 2, hi, -d / 2]], mul(c, 0.72));
      if (i === n - 1) k.face(STONE, [[w / 2, -0.4, d / 2], [w / 2, -0.4, -d / 2], [w / 2, hi, -d / 2], [w / 2, hi - 0.04, d / 2]], mul(c, 0.72));
      x = b;
    }
  },
});

/** Height of the arched deck over its ends at z (m from the middle): BRIDGE and DECKS in src/game/data/places.js. */
export const bridgeDeck = (z, length, rise) => rise * (1 - clamp(Math.abs(z) / (length / 2)) ** 2);

define('town.bridge', {
  description: 'Stone arch bridge along Z (length 17 m, 3.2 m between the parapets, deck rising 1.6 m in the middle above its ends at y = 0 as a parabola): slab deck, coursed walls and a ring of arch stones, low parapets with carved posts, moss in the lower courses. Foundations reach 5 m down.',
  radius: 5, params: { length: 17, w: 3.2, rise: 1.6 }, shade: { ground: false, strength: 0.6 },
  build(k, p, rng) {
    const { length: len, w, rise } = p, L = k.level, n = k.pick(26, 12, 6), half = w / 2, out = half + 0.36, Y = (z) => bridgeDeck(z, len, rise), stones = ['#e6d2a8', '#d5bf94', '#eedcb8', '#c9bf94'];
    const span = len * 0.32, crown = rise - 0.62, spring = -3.4, A = (t) => [Math.cos(t) * span, spring + Math.sin(t) * (crown - spring)]; // the opening: [z, y]
    const under = (z) => (Math.abs(z) >= span ? -5 : spring + Math.sqrt(1 - (z / span) ** 2) * (crown - spring)), side = col(L ? '#d9c69e' : '#b3a17c'), wet = mul(mix(side, '#7f8a5f', 0.5), 0.66), tone = (y) => mix(side, wet, smoothstep(0.6, -3.6, y));
    for (let i = 0; i < n; i++) {
      const z0 = lerp(-len / 2, len / 2, i / n), z1 = lerp(-len / 2, len / 2, (i + 1) / n), m = L ? 1 : 3;
      for (let j = 0; j < m; j++) { // deck slabs, broken joints
        const o = i % 2 ? 0.16 : -0.12, cut = (q) => (q === 0 ? -half : q === m ? half : lerp(-half, half, q / m) + o), x0 = cut(j), x1 = cut(j + 1), c = mul(rng.pick(['#e2d2ae', '#d6c49c', '#eadcbc']), rng.range(0.97, 1.03)), g = L ? 0 : 0.014;
        k.face(STONE, [[x0 + g, Y(z1), z1 - g], [x1 - g, Y(z1), z1 - g], [x1 - g, Y(z0), z0 + g], [x0 + g, Y(z0), z0 + g]], [mul(c, 0.97), mul(c, 1), mul(c, 1.05), mul(c, 1.02)]);
        if (!L && j === 0) k.face(STONE, [[-half, Y(z1) - 0.012, z1], [half, Y(z1) - 0.012, z1], [half, Y(z0) - 0.012, z0], [-half, Y(z0) - 0.012, z0]], mul('#8c8c6e', 0.9));
      }
      for (const s of [-1, 1]) { // side wall between arch and deck, soffit
        const x = s * out, rows = L ? [0, 1] : [0, 0.5, 1];
        for (let q = 0; q + 1 < rows.length; q++) { const v = (z, t) => lerp(under(z), Y(z) + 0.02, t), f = [[x, v(z0, rows[q]), z0], [x, v(z1, rows[q]), z1], [x, v(z1, rows[q + 1]), z1], [x, v(z0, rows[q + 1]), z0]], c = f.map((e) => tone(e[1])); k.face(STONE, s > 0 ? [...f].reverse() : f, s > 0 ? [...c].reverse() : c); }
      }
    }
    if (!L) for (const s of [-1, 1]) for (let j = -7; j < 5; j++) { // courses of laid stones, each a cushion of its own
      const y0 = j * 0.36 + 0.01, y1 = (j + 1) * 0.36 - 0.01, m = 15;
      for (let i = 0; i < m; i++) {
        const z0 = lerp(-len / 2, len / 2, (i + (j & 1 ? 0.5 : 0)) / m) + 0.012, z1 = Math.min(len / 2, z0 + len / m - 0.024), zm = (z0 + z1) / 2; if (under(zm) > y1 - 0.1 || Y(zm) < y0 + 0.08) continue;
        const X = s * (out + 0.025 + 0.015 * ((i * 5 + j * 3) & 1)), v = (z, y) => clamp(y, under(z) - 0.05, Y(z) + 0.02), q = mul(mix(stones[(i * 7 + j * 3 + 40) % 4], '#93a066', 0.75 * smoothstep(0.2, -2.4, y0)), rng.range(0.94, 1.05));
        pillow(k, STONE, [[X, v(z0, y0), z0], [X, v(z1, y0), z1], [X, v(z1, y1), z1], [X, v(z0, y1), z0]], [mul(q, 0.9), mul(q, 0.9), mul(q, 1.06), mul(q, 1.06)], [s, 0, 0], 0.24);
      }
    }
    const a = k.pick(17, 9, 5), th = 0.52;
    for (let i = 0; i < a; i++) {
      const g = L ? 0 : 0.012, t0 = (i / a) * Math.PI, t1 = ((i + 1) / a) * Math.PI, [z0, y0] = A(t0), [z1, y1] = A(t1), key = i === a >> 1, c = mul(key ? '#f4e4c2' : stones[(i * 3) % 4], rng.range(0.97, 1.05));
      k.face(STONE, [[-out, y0, z0], [-out, y1, z1], [out, y1, z1], [out, y0, z0]], mul(c, 0.6)); // soffit
      if (L > 1) continue;
      for (const s of [-1, 1]) { // arch stones, each a cushion of its own; the key stone stands out
        const O = (t, r) => { const q = t0 + (t1 - t0) * t; return [spring + Math.sin(q) * (crown - spring + th * r * 0.94), Math.cos(q) * (span + th * r)]; }, X = s * (out + (key ? 0.13 : 0.07)), top = key ? 1.12 : 1;
        if (L) { const f = [[0, 0], [0, 1], [1, 1], [1, 0]].map(([t, r]) => { const [y, z] = O(t, r); return [X, y, z]; }); k.face(STONE, s > 0 ? [...f].reverse() : f, mul(c, 1.08)); continue; }
        const e = 0.11, inr = [[g + e, e * 0.8], [g + e, top - e * 0.8], [1 - g - e, top - e * 0.8], [1 - g - e, e * 0.8]].map(([t, r]) => { const [y, z] = O(t, r); return k.vn([X, y, z], mul(c, 1.08), [s, 0, 0]); }), rim = [[g, 0], [g, top], [1 - g, top], [1 - g, 0]].map(([t, r], j) => { const [y, z] = O(t, r), q = O(0.5, 0.5); return k.vn([s * (out + 0.005), y, z], mul(c, 0.84), [s * 0.5, y - q[0], z - q[1]]); });
        k.out(STONE, inr.slice(), false); for (let j = 0; j < 4; j++) { const q = (j + 1) % 4; k.out(STONE, [rim[j], rim[q], inr[q], inr[j]]); }
      }
    }
    for (const s of [-1, 1]) { // parapets: posts with lotus heads, slabs with a sunk panel
      const m = k.pick(8, 8, 2), x = s * (half + 0.18), c = mul('#e6d5af', 1);
      for (let i = 0; i < m; i++) {
        const z0 = lerp(-len / 2, len / 2, i / m), z1 = lerp(-len / 2, len / 2, (i + 1) / m), q = 0.1, P = (d, v, z) => [x + d, Y(z) + v, z], prof = L ? [[-q * 1.8, -0.25, 0.9], [-q, 0.62, 0.98], [q, 0.62, 0.98], [q * 1.8, -0.25, 0.9]] : [[-q * 1.8, -0.25, 0.86], [-q * 1.05, 0.5, 0.98], [-q * 1.5, 0.52, 0.84], [-q * 1.5, 0.6, 1.02], [-q * 0.9, 0.65, 1.1], [q * 0.9, 0.65, 1.1], [q * 1.5, 0.6, 1.02], [q * 1.5, 0.52, 0.84], [q * 1.05, 0.5, 0.98], [q * 1.8, -0.25, 0.86]];
        loft(k, STONE, [z0, z1].map((z) => prof.map(([d, v]) => P(d, v, z))), (_, j) => mul(c, prof[j][2]), { closed: false, caps: [false, false] });
        if (!L) for (const d of [-1, 1]) { const at = (u, v, o) => P(d * (lerp(q * 1.8, q * 1.05, (v + 0.25) / 0.75) + o), v, (z0 + z1) / 2 - d * u), u = (z1 - z0) * 0.32; frame(k, STONE, at, -u, u, 0.1, 0.4, 0.035, 0, 0.022, mul(c, 1.08), { inner: 0.004, bevel: 0.008 }); rect(k, STONE, at, -u, u, 0.1, 0.4, 0.005, mul(c, 0.84), mul(c, 0.92)); }
      }
      if (L < 2) for (let i = 0; i <= m; i++) {
        const z = lerp(-len / 2 + 0.1, len / 2 - 0.1, i / m); k.box(STONE, [x, Y(z) + 0.3, z], [0.34, 1.1, 0.34], '#ecdcb8', { faces: 'xXYzZ', r: 0.035 });
        if (!L) k.at([x, Y(z) + 0.85, z], {}, () => { k.turn(STONE, [[0.16, 0.02], [0.09, 0.07], [0.18, 0.17], [0.13, 0.29], [0, 0.37]], 9, (j) => mul('#f0e2c2', [0.95, 0.74, 1, 1.1, 1.14][j]), { cap: false }); });
      }
    }
  },
});

define('town.roadBridge', {
  description: 'Road bridge along Z (length 18 m, 8 m wide): flat concrete deck with its top at y = 0 (the road layer lays the asphalt over it), kerbs, teal railings with cream posts, two piers and abutments reaching 5 m down.',
  radius: 9, params: { length: 18, w: 8 }, shade: { ground: false, strength: 0.6 },
  build(k, p) {
    const { length: len, w } = p, L = k.level, h = w / 2, c = CONCRETE, foot = mul(mix(c, MOSS, 0.5), 0.72);
    k.box(WALL, [0, -0.45, 0], [w, 0.86, len], c, { faces: 'xXy', vary: 0.01, tone: [1, 0.86], r: 0 });
    k.face(WALL, [[-h, -0.02, len / 2], [h, -0.02, len / 2], [h, -0.02, -len / 2], [-h, -0.02, -len / 2]], mul(c, 1));
    if (!L) for (const s of [-1, 1]) panel(k, WALL, (u, v, o) => [s * (h + o), v, -s * u], -len / 2, len / 2, -0.78, -0.62, -0.01, 0.09, mul(c, 1.05), 'fud', 0.025);
    for (const s of [-1, 1]) {
      for (const [z, x, d, y0, y1] of [[s * (len / 2 - 0.5), w / 2 + 0.3, 0.7, -5.4, -0.4], [s * len * 0.17, w * 0.4, 0.4, -5.2, -0.8]]) loft(k, WALL, [y0, L > 1 ? null : -2.6, y1].filter((v) => v !== null).map((y) => (L ? [[-x, y, z - d], [x, y, z - d], [x, y, z + d], [-x, y, z + d]] : oval((a, b) => [a, y, b], x, z - d, z + d, 12, 9))), (i, _) => (i ? mul(c, L > 1 || i > 1 ? 0.92 : 0.84) : foot), { caps: [false, false], smooth: !L });
      if (!L) k.box(WALL, [0, -0.98, s * len * 0.17], [w * 0.9, 0.3, 1.1], mul(c, 1.02), { faces: 'xXyYzZ', r: 0.05 });
      k.box(WALL, [s * (h - 0.22), 0.06, 0], [0.44, 0.26, len], '#efe7d6', { faces: 'xXYzZ', r: 0.05 });
      const n = k.pick(8, 8, 2), x = s * (h - 0.2), t = ['#3f8a83', '#4fa299'];
      if (L < 2) for (let i = 0; i <= n; i++) { const z = lerp(-len / 2 + 0.2, len / 2 - 0.2, i / n); k.box(WALL, [x, 0.6, z], [0.24, 1.0, 0.24], '#f3ecdb', { faces: 'xXYzZ' }); if (!L) { k.box(WALL, [x, 1.1, z], [0.31, 0.07, 0.31], '#fbf5e6', { faces: 'xXyYzZ' }); k.ball(WALL, [x, 1.09, z], [0.25, 0.16, 0.25], '#fbf5e6', { sides: 8, rows: 2, dark: 0.8, light: 1.04 }); } }
      for (const y of k.pick([0.5, 0.92], [0.5, 0.92], [0.75])) { if (L) k.beam(PAINT, [x, y, -len / 2 + 0.2], [x, y, len / 2 - 0.2], 0.08, k.pick(0.1, 0.12, 0.45), { colors: t, end: null }); else k.rod(PAINT, [[x, y, -len / 2 + 0.2], [x, y, len / 2 - 0.2]], 0.05, 0.05, { sides: 8, colors: t, caps: [false, false] }); }
      if (!L) for (let i = 0; i < n; i++) for (let j = 1; j < 6; j++) { const z = lerp(-len / 2 + 0.2, len / 2 - 0.2, (i + j / 6) / n); k.beam(PAINT, [x, 0.5, z], [x, 0.92, z], 0.028, 0.028, { colors: t, end: null }); }
    }
  },
});

// ------------------------------------------------------------------ rest, markers, the story

define('town.pavilion', {
  description: 'Rest pavilion (4.4 m square, 4.6 m high), open towards +Z: four red posts, a mossy blue-green tiled roof with lifted corners on bracket clusters, painted beams, benches with back rails on three sides, a stone table with a big tea urn and cups, a lantern. Its name board is in the sign layer.',
  radius: 2.6, params: { size: 4.4 },
  signs: (p) => [{ id: 'plaque-rest', at: [0, 2.72, p.size / 2 - 0.14], w: 1.7, h: 0.5, glow: 0.4 }],
  anchors: () => ({ glow: [[0, 2.25, 0, 1.6, 1]] }),
  steam: () => [{ at: [-0.95, 1.42, -0.9], height: 0.9, width: 0.06, strength: 0.28 }],
  build(k, p) {
    const s = p.size / 2, L = k.level, e = s - 0.3, red = LACQUER, jade = JADE;
    k.box(STONE, [0, -0.17, 0], [p.size, 0.42, p.size], '#d8c9a6', { faces: 'xXYzZ', vary: 0.02, r: 0.05 });
    if (!L) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const q = (p.size - 0.3) / 4, x = -s + 0.15 + (i + 0.5) * q, z = -s + 0.15 + (j + 0.5) * q, d = q / 2 - 0.014; pillow(k, STONE, [[x - d, 0.046, z + d], [x + d, 0.046, z + d], [x + d, 0.046, z - d], [x - d, 0.046, z - d]], mul('#e4d5b2', [1, 0.93, 1.04, 0.97][(i * 3 + j * 5) % 4]), [0, 1, 0], 0.12); }
    for (const x of [-e, e]) for (const z of [-e, e]) {
      k.rod(WOOD, [[x, 0, z], [x, 2.85, z]], 0.16, 0.14, { sides: k.pick(12, 6, 4), colors: red, caps: [false, false] });
      if (L < 2) k.at([x, 0.04, z], {}, () => k.turn(STONE, L ? [[0.24, 0.03], [0.25, 0.12], [0.16, 0.24]] : [[0.24, 0], [0.29, 0.07], [0.27, 0.15], [0.17, 0.22]], k.pick(12, 5), (i) => mul('#e6d8b8', L ? 1 : [0.75, 1, 1.12, 0.85][i]), { cap: false }));
      if (!L) for (const [dx, dz] of [[-Math.sign(x), 0], [0, -Math.sign(z)]]) carve(k, WOOD, dx ? (u, v, o) => [x + dx * u, v, z + o] : (u, v, o) => [x + o, v, z + dz * u], [[0.1, 2.38], [0.95, 2.38], [0.8, 2.27], [0.58, 2.25], [0.46, 2.1], [0.26, 2.06], [0.1, 1.82]], -0.045, 0.045, jade, { r: 0, both: true, side: 0.76 }); // carved corner pieces
    }
    if (L < 2) for (let q = 0; q < 4; q++) k.at([0, 0, 0], { ry: (q * Math.PI) / 2 }, () => { // painted beams, bracket clusters under the eaves
      k.beam(WOOD, [-e - 0.22, 2.44, e], [e + 0.22, 2.44, e], 0.13, 0.13, { colors: red, end: L ? null : '#f0b48c' });
      for (const o of [1, -1]) paintedBeam(k, (u, v, d) => [o * u, v, e + o * d], -e - 0.3, e + 0.3, 2.58, 2.88, 0, 0.09, 3, { faces: o > 0 ? 'fudlr' : 'f' });
      brackets(k, [e, 2.88, e], 0.62, { ry: Math.PI / 4, r: 0 });
    });
    k.box(WOOD, [0, 2.72, s - 0.2], [1.86, 0.62, 0.08], '#5a3526', { faces: 'xXyYzZ', r: 0.02 });
    if (!L) frame(k, BRASS, (u, v, o) => [u, 2.72 + v, s - 0.16 + o], -0.86, 0.86, -0.26, 0.26, 0.055, 0, 0.045, '#d9a94f', { inner: 0.004, bevel: 0.016 });
    // Hipped roof: each side a sheet with a hanging slope, courses, rows of round tiles and lifted corners.
    const R = s + 0.85, top = 4.35, eave = 2.9, n = k.pick(8, 4, 2), m = k.pick(5, 2, 1), dark = col(TEAL[0]), pale = col(TEAL[1]);
    const P = (u, t, up = 0) => [u * R * (1 - t * 0.95), lerp(eave, top, Math.max(0, t) ** 1.25) + 0.42 * Math.abs(u) ** 3 * (1 - t) ** 2 + up, R * (1 - t * 0.95)];
    for (let q = 0; q < 4; q++) k.at([0, 0, 0], { ry: (q * Math.PI) / 2 }, () => {
      for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const u0 = (i / n) * 2 - 1, u1 = ((i + 1) / n) * 2 - 1, t0 = j / m, t1 = (j + 1) / m, up = L ? 0 : 0.03, c = mix(dark, pale, L ? 0.45 : 0.12 + 0.05 * Math.sin(i + q * 2)); k.face(CLAY, [P(u0, t0, up), P(u1, t0, up), P(u1, t1), P(u0, t1)], [mul(c, 1.12), mul(c, 1.12), mul(c, 0.8), mul(c, 0.8)]); if (!L) k.face(CLAY, [P(u0, t0), P(u1, t0), P(u1, t0, up), P(u0, t0, up)], mul(dark, 0.62)); }
      if (L > 1) return;
      const N = k.pick(10, 5);
      for (let i = 0; i <= N; i++) { // rows run straight up and end at the hip
        const x = lerp(-0.93, 0.93, i / N), c = mix(dark, pale, 0.62), most = Math.max(0.12, (1 - Math.abs(x)) / 0.95 - 0.01), W = (t) => { const u = x / (1 - t * 0.95); return P(clamp(u, -1, 1), t, 0.012); }, T = Math.min(0.96, most);
        tileRun(k, (L ? [-0.004, T] : [-0.004, T * 0.45, T]).map(W), [1, 0, 0], k.pick(0.082, 0.13), c, { moss: i % 3 === q % 3 ? 0.35 : 0 });
        if (!L && i < N) { const y = lerp(-0.93, 0.93, (i + 1) / N), g = 0.03, D = (t, d) => { const v = P(lerp(x + g, y - g, t), 0); return [v[0], v[1] + d, v[2] + 0.01]; }; k.face(CLAY, [D(0, 0.03), D(0.22, -0.05), D(0.5, -0.09), D(0.78, -0.05), D(1, 0.03)], [mul(c, 0.8), mul(c, 0.98), mul(c, 1.1), mul(c, 0.98), mul(c, 0.8)]); }
      }
      for (let i = 0; i < n; i++) { const u0 = (i / n) * 2 - 1, u1 = ((i + 1) / n) * 2 - 1; k.face(WOOD, [P(u0, 0, -0.13), P(u1, 0, -0.13), P(u1, 0), P(u0, 0)], mul(BRICK, 1)); k.face(WOOD, [P(u1, 0, -0.14), P(u0, 0, -0.14), P(u0, 0.92, -0.16), P(u1, 0.92, -0.16)], mul('#d9975a', 0.86)); }
      if (!L) for (let i = 0; i < 9; i++) { const u = lerp(-0.82, 0.82, i / 8), a = P(u, 0.24, -0.19), b = P(u, 0.015, -0.18); k.beam(WOOD, a, b, 0.07, 0.09, { colors: ['#8a5a3c', '#c08358'], end: '#d9a071', r: 0, back: false }); }
      // Hip: a fat roll, its end curling up.
      const h = k.pick(7, 3), H = Array.from({ length: h + 1 }, (_, i) => P(1, (i / h) * 0.97, 0.05));
      if (L) { for (let i = 0; i < h; i++) k.beam(CLAY, H[i], H[i + 1], 0.15, 0.16, { colors: [mul(dark, 0.9), dark], end: i ? null : dark }); return; }
      const f = H[0], tip = [[0.24, 0.3], [0.21, 0.17], [0.13, 0.07], [0.04, 0.01]].map(([o, y]) => [f[0] + o, f[1] + y, f[2] + o]); // sweeps up like a prow
      k.rod(CLAY, [...tip, ...H.slice(1)], 0.075, 0.13, { sides: 7, colors: [mul(dark, 0.85), mix(dark, pale, 0.35)], end: dark });
    });
    k.at([0, top, 0], {}, () => k.turn(GLAZE, L ? [[0.2, -0.1], [0.24, 0.1], [0.12, 0.2], [0.21, 0.36], [0.08, 0.55], [0, 0.72]] : [[0.3, -0.16], [0.3, -0.08], [0.24, -0.05], [0.22, 0.04], [0.26, 0.07], [0.26, 0.11], [0.12, 0.15], [0.1, 0.19], [0.18, 0.25], [0.215, 0.34], [0.18, 0.43], [0.1, 0.5], [0.08, 0.53], [0.1, 0.57], [0.07, 0.64], [0.02, 0.71], [0, 0.75]], k.pick(11, 6, 4), (i) => mul(i > (L ? 2 : 6) ? '#d8694a' : TEAL[0], L ? 1 : [0.7, 0.95, 1, 0.8, 1, 1.15, 0.9, 0.7, 0.85, 1, 1.1, 1.0, 0.8, 1.05, 1.1, 1.15, 1.15][i]), { cap: false }));
    // Benches on three sides with a leaning rail.
    const seat = mul('#dba868', 1);
    for (const [ry, w] of [[0, e * 2 - 0.3], [Math.PI / 2, e * 2 - 0.3], [-Math.PI / 2, e * 2 - 0.3]]) k.at([0, 0, 0], { ry }, () => {
      if (L) k.box(WOOD, [0, 0.45, -e + 0.16], [w, 0.08, 0.44], seat, { faces: 'xXyYzZ' }); else for (const q of [-0.13, 0.02, 0.17]) k.box(WOOD, [0, 0.45, -e + 0.16 + q], [w, 0.07, 0.142], mul(seat, 1 + q * 0.2), { faces: 'xXyYzZ' });
      if (L > 1) return;
      for (const x of [-w / 2 + 0.2, 0, w / 2 - 0.2]) k.box(WOOD, [x, 0.22, -e + 0.16], [0.1, 0.4, 0.34], red[0], { faces: 'xXzZ' });
      if (L) { k.beam(WOOD, [-w / 2, 0.98, -e - 0.14], [w / 2, 0.98, -e - 0.14], 0.09, 0.08, { colors: red }); return; }
      k.rod(WOOD, [[-w / 2, 0.98, -e - 0.16], [w / 2, 0.98, -e - 0.16]], 0.048, 0.048, { sides: 8, colors: red, end: '#e8a07c' });
      for (let i = 0; i <= 8; i++) { const x = lerp(-w / 2 + 0.08, w / 2 - 0.08, i / 8); k.rod(WOOD, [[x, 0.48, -e - 0.02], [x, 0.7, -e - 0.12], [x, 0.96, -e - 0.16]], 0.018, 0.018, { sides: 5, colors: red, caps: [false, false] }); } // the "beauty's rest" bends outwards
    });
    if (L < 2) { // the tea urn on its table, cups
      k.at([-0.95, 0, -0.9], {}, () => {
        k.turn(STONE, L ? [[0.24, 0], [0.16, 0.12], [0.18, 0.66], [0.42, 0.7], [0.42, 0.78]] : [[0.27, 0.04], [0.27, 0.1], [0.2, 0.15], [0.15, 0.3], [0.17, 0.58], [0.24, 0.66], [0.42, 0.7], [0.44, 0.73], [0.43, 0.77], [0.4, 0.78]], k.pick(18, 6), (i) => mul('#d2cab7', L ? 1 : [0.75, 1, 1.05, 0.85, 0.85, 0.75, 0.8, 1, 1.08, 1.08][i]));
        k.at([0, 0.78, -0.02], {}, () => {
          k.turn(BRASS, L ? [[0.17, 0], [0.24, 0.1], [0.24, 0.42], [0.15, 0.55], [0.17, 0.58], [0.05, 0.68], [0.05, 0.74]] : [[0.19, 0], [0.19, 0.02], [0.14, 0.045], [0.2, 0.09], [0.24, 0.17], [0.245, 0.32], [0.215, 0.43], [0.15, 0.5], [0.145, 0.53], [0.18, 0.545], [0.18, 0.565], [0.13, 0.62], [0.05, 0.655], [0.03, 0.675], [0.045, 0.71], [0.03, 0.74], [0, 0.75]], k.pick(16, 6), (i) => mul('#e3a855', L ? [0.8, 1, 1.1, 1.05, 1.25, 1.1, 0.9][i] : [0.7, 1, 0.8, 0.85, 0.98, 1.06, 1.12, 1.05, 0.85, 1.1, 1.2, 1.15, 1.15, 0.9, 1.15, 1.2, 1.2][i]), { cap: false });
          if (L) return;
          k.rod(BRASS, [[0, 0.13, 0.22], [0, 0.13, 0.33], [0, 0.08, 0.35]], 0.024, 0.018, { sides: 7, colors: ['#a9762f', '#e0ab55'], end: '#6b4a24' }); k.rod(BRASS, [[0, 0.14, 0.3], [0, 0.2, 0.3]], 0.01, 0.018, { sides: 6, colors: ['#a9762f', '#f0cf7a'] });
          for (const q of [-1, 1]) k.rod(BRASS, [[q * 0.23, 0.38, 0], [q * 0.3, 0.42, 0], [q * 0.31, 0.32, 0], [q * 0.245, 0.27, 0]], 0.014, 0.014, { sides: 6, colors: ['#a9762f', '#e0ab55'], caps: [false, false] });
        });
        if (!L) for (const [x, z] of [[0.28, 0.16], [-0.29, 0.14], [0.05, 0.33]]) k.at([x, 0.78, z], {}, () => k.turn(GLAZE, [[0.032, 0], [0.04, 0.012], [0.06, 0.055], [0.066, 0.08], [0.058, 0.076], [0.035, 0.03], [0, 0.028]], 12, (i) => mul('#fdf9ee', [0.7, 0.88, 1, 1.05, 0.9, 0.75, 0.7][i]), { cap: false }));
      });
      lantern(k, [0, 2.75, 0], 0.24, '#f0c06a');
    }
  },
});

define('town.tub', {
  description: 'Steaming wooden foot tub (1.3 m across, 0.5 m high) with brass hoops, warm water, floating petals, a folded towel on the rim: tired yaoguai climb in.',
  radius: 0.75, params: { radius: 0.62 },
  steam: () => [{ at: [0.1, 0.45, 0], height: 1.25, width: 0.14, strength: 0.26 }, { at: [-0.2, 0.45, 0.1], height: 1.0, width: 0.12, strength: 0.22 }],
  build(k, p, rng) {
    const R = p.radius, L = k.level, n = k.pick(20, 10, 7), wood = '#d19a5e';
    if (L) k.turn(WOOD, [[R * 0.88, -0.05], [R * 1.03, 0.5], [R * 0.94, 0.5], [R * 0.9, 0.36]], n, (i, j) => mul(wood, [0.75, 1.05, 1.18, 0.7][i] * (j % 2 ? 0.96 : 1.04)), { cap: false, smooth: false });
    else for (let j = 0; j < n; j++) { // staves, each a little rounded, two of them taller with a grip
      const w = TAU / n, a0 = j * w + 0.018, a1 = (j + 1) * w - 0.018, tall = j === 0 || j === n / 2 ? 0.14 : 0, c = mul(wood, [1, 0.95, 1.04, 0.98, 1.02][j % 5]), P = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r], cut = [[a0, 0], [a0 + 0.04, 0.012], [a1 - 0.04, 0.012], [a1, 0]], Y = [-0.05, 0.47 + tall, 0.5 + tall], RR = [0.88, 1.022, 1.0].map((q) => q * R);
      const V = Y.map((y, i) => cut.map(([a, o], q) => { const t = lerp(a0, a1, q / 3) + (q - 1.5) * 0.16; return k.vn(P(a, RR[i] + o, y), mul(c, [0.72, 1.04, 1.14][i] * (q % 3 ? 1 : 0.8)), [Math.cos(t), i === 2 ? 1 : 0.1, Math.sin(t)]); }));
      for (let i = 0; i < 2; i++) for (let q = 0; q < 3; q++) k.out(WOOD, [V[i][q], V[i][q + 1], V[i + 1][q + 1], V[i + 1][q]]);
      const T = [P(a0, RR[2], Y[2]), P(a1, RR[2], Y[2]), P(a1, R * 0.93, Y[2] - 0.012), P(a0, R * 0.93, Y[2] - 0.012)]; k.face(WOOD, T.reverse(), mul(c, 1.16)); k.face(WOOD, [P(a0, R * 0.93, Y[2] - 0.012), P(a1, R * 0.93, Y[2] - 0.012), P(a1, R * 0.9, 0.34), P(a0, R * 0.9, 0.34)].reverse(), [mul(c, 0.62), mul(c, 0.62), mul(c, 0.95), mul(c, 0.95)]);
      if (tall) { k.rod(WOOD, [P((a0 + a1) / 2 - 0.09, R * 1.02, 0.565), P((a0 + a1) / 2 + 0.09, R * 1.02, 0.565)], 0.022, 0.022, { sides: 6, colors: ['#7a5232', '#7a5232'], end: '#5d3d25' }); }
    }
    if (!L) k.turn(WOOD, [[R * 0.862, -0.05], [R * 0.98, 0.455]], n, (i) => mul(wood, [0.4, 0.55][i]), { cap: false }); // behind the joints
    const water = (r, y, c) => k.face(GLAZE, Array.from({ length: n }, (_, i) => [Math.cos((-i / n) * TAU) * r, y, Math.sin((-i / n) * TAU) * r]), mul(c, 1));
    water(R * 0.93, 0.38, '#7cc4c0'); if (!L) { water(R * 0.8, 0.383, '#93d5cc'); water(R * 0.5, 0.386, '#b0e4d6'); }
    if (L > 1) return;
    for (const y of [0.12, 0.38]) { const r = (v) => R * lerp(0.88, 1.03, (v + 0.05) / 0.55); k.turn(BRASS, L ? [[r(y) + 0.012, y], [r(y) + 0.014, y + 0.05]] : [[r(y) + 0.008, y - 0.004], [r(y) + 0.024, y + 0.006], [r(y) + 0.027, y + 0.05], [r(y) + 0.012, y + 0.06]], k.pick(28, 10), (i) => mul('#dba94a', L ? 1 : [0.7, 0.98, 1.12, 1.05][i]), { cap: false }); }
    if (L) return;
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = Math.sqrt((i + 0.5) / 9) * R * 0.72, q = rng.range(0.04, 0.055), b = rng() * 6, c = rng.pick(['#f3a7b8', '#fff2c9', '#f7c5cf']), P = (u, v, h) => [Math.cos(a) * r + (u * Math.cos(b) - v * Math.sin(b)) * q, 0.392 + h * q, Math.sin(a) * r + (u * Math.sin(b) + v * Math.cos(b)) * q]; k.face(BUSH, [P(0, 1, 0.3), P(0.8, 0.3, 0.12), P(0.5, -0.8, 0), P(-0.5, -0.8, 0), P(-0.8, 0.3, 0.12)], [mul(c, 1.08), col(c), mul(c, 0.9), mul(c, 0.9), col(c)]); }
    // A soft towel hangs over the rim.
    for (const [f, c, y] of [[0, '#ffffff', 0]]) k.sheet({ ...CANVAS, side: 'double' }, 6, 7, (u, v) => { const z = (u - 0.5) * 0.36, t = v * 0.62, [x, h] = t < 0.16 ? [R * 0.9 - 0.004, 0.36 + t] : t < 0.3 ? [lerp(R * 0.89, R * 1.06, (t - 0.16) / 0.14), 0.53 + 0.012 * Math.sin(((t - 0.16) / 0.14) * Math.PI)] : [R * 1.065 - (t - 0.3) * 0.12, 0.52 - (t - 0.3)]; return { p: [x + 0.008 * Math.sin(u * 14) * v, h + y, z * (1 + v * 0.05) + f], c: mul(v > 0.82 && v < 0.94 ? '#7fb6cf' : c, 1 + 0.03 * Math.sin(u * 14)) }; });
  },
});

define('town.marker', {
  description: 'Stone marker at the edge of town (1.15 m high, front +Z): a squat, round-shouldered stone with a carved sleepy smile and round cheeks, moss on its head, a red ribbon with a bell. Wild yaoguai stop here.',
  radius: 0.5, params: { ribbon: '#e2452f' },
  build(k, p, rng) {
    const L = k.level, n = k.pick(20, 9, 6), H = 1.12, prof = L ? [[0.34, -0.3], [0.4, 0.05], [0.376, 0.4], [0.343, 0.72], [0.28, 0.95], [0.16, 1.08], [0, H]] : [[0.36, -0.3], [0.405, 0.04], [0.395, 0.22], [0.376, 0.4], [0.36, 0.58], [0.34, 0.74], [0.305, 0.89], [0.26, 1.0], [0.16, 1.08], [0.07, 1.112], [0, H]], grey = '#cdc6b6', depth = 0.8;
    const R = (y) => { for (let i = 1; i < prof.length; i++) if (y <= prof[i][1]) return lerp(prof[i - 1][0], prof[i][0], (y - prof[i - 1][1]) / (prof[i][1] - prof[i - 1][1])); return 0; };
    const P = (a, y, o = 0) => [Math.sin(a) * (R(y) + o), y, Math.cos(a) * (R(y) + o) * depth]; // on the stone, a from the front
    const tone = (y) => mul(grey, lerp(0.8, 1.06, smoothstep(-0.1, 0.9, y)));
    if (L) for (let i = 0; i + 1 < prof.length; i++) for (let j = 0; j < n; j++) { const a0 = (j / n) * TAU, a1 = ((j + 1) / n) * TAU, y0 = prof[i][1], y1 = prof[i + 1][1], c = (y) => mix(tone(y), '#8aa552', y > 0.98 ? 0.6 : 0); k.face(STONE, i === prof.length - 2 ? [P(a0, y0), P(a1, y0), [0, H, 0]] : [P(a0, y0), P(a1, y0), P(a1, y1), P(a0, y1)], i === prof.length - 2 ? [c(y0), c(y0), c(H)] : [c(y0), c(y0), c(y1), c(y1)]); }
    else loft(k, STONE, prof.slice(0, -1).map(([, y]) => Array.from({ length: n }, (_, j) => P((j / n) * TAU, y))), (i) => tone(prof[i][1]), { caps: [false, true] });
    if (L) k.turn(STONE, [[0.62, -0.3], [0.6, 0.02], [0.46, 0.1]], k.pick(18, 7, 5), '#b3ac9b', { cap: false });
    else { k.turn(STONE, [[0.6, -0.3], [0.6, 0.0], [0.57, 0.045], [0.48, 0.07], [0.38, 0.085]], 18, (i) => mul('#b9b2a1', [0.7, 0.95, 1.08, 1.05, 0.8][i]), { cap: false }); for (const [a, q] of [[2.4, 0.2], [-0.9, 0.16], [0.75, 0.13]]) { const c = [Math.sin(a) * 0.49, -0.02, Math.cos(a) * 0.49], z = [q * 1.7, q * 0.7, q * 1.5]; k.ball(BUSH, c, z, '#86a94e', { sides: 9, rows: 2, dark: 0.8, light: 1.1 }); } }
    if (L > 1) return;
    if (!L) { // cap of moss, thick, its edge in tongues
      const M = 20, edge = (a) => 0.9 + 0.055 * Math.sin(a * 3 + 1) + 0.035 * Math.sin(a * 5), rows = [[0, 0.004], [0.12, 0.028], [0.45, 0.034], [0.8, 0.032]], V = rows.map(([t, o], i) => Array.from({ length: M }, (_, j) => { const a = (j / M) * TAU, y = lerp(edge(a), 1.112, t); return k.vn([Math.sin(a) * (R(y) + o * 0.8), y + o * (0.3 + t), Math.cos(a) * (R(y) + o * 0.8) * depth], mul('#86a94e', [0.66, 0.92, 1.05, 1.14][i]), [Math.sin(a) * (1 - t), 0.3 + t * 1.5, Math.cos(a) * (1 - t)]); })), tip = k.vn([0, H + 0.036, 0], mul('#9dbf5c', 1.1), [0, 1, 0]);
      for (let i = 0; i < 3; i++) for (let j = 0; j < M; j++) { const q = (j + 1) % M; k.out(BUSH, [V[i][j], V[i][q], V[i + 1][q], V[i + 1][j]]); }
      for (let j = 0; j < M; j++) k.out(BUSH, [V[3][j], V[3][(j + 1) % M], tip]);
      flower(k, [0.17, 1.115, 0.09], [0.35, 1, 0.4], 0.055, '#fff4e2'); flower(k, [0.1, 1.13, 0.13], [0.1, 1, 0.5], 0.04, '#f3b6c6');
      for (const [x, z, l] of [[-0.05, 0.0, 0.16], [-0.09, 0.02, 0.12]]) { k.rod(BUSH, [[x, 1.12, z], [x - 0.02, 1.13 + l * 0.6, z], [x - 0.05, 1.13 + l, z + 0.01]], 0.007, 0.005, { sides: 4, colors: ['#6f9a4a', '#a4d05a'], caps: [false, false] }); for (const s of [-1, 1]) k.face(BUSH, [[x - 0.05, 1.13 + l, z], [x - 0.05 + s * 0.05, 1.16 + l, z + 0.02], [x - 0.05 + s * 0.07, 1.2 + l, z + 0.03], [x - 0.05 + s * 0.02, 1.18 + l, z + 0.03]][s > 0 ? 'slice' : 'reverse'](), mul('#a4d05a', 1.05)); }
    }
    // Face: eyes closed in two arcs, a wide smile, cheeks - carved strokes, dark, with a light lower lip.
    const stroke = (pts, w, c, o) => { for (let i = 0; i + 1 < pts.length; i++) { const N = (q) => { const a = pts[Math.max(0, q - 1)], b = pts[Math.min(pts.length - 1, q + 1)], l = Math.hypot((b[0] - a[0]) * 0.4, b[1] - a[1]), e = w * (L ? 1 : 0.35 + 0.65 * Math.sin((q / (pts.length - 1)) * Math.PI) ** 0.5) / 2; return [((-(b[1] - a[1]) / l) * e) / 0.4, (((b[0] - a[0]) * 0.4) / l) * e]; }, [a, y] = pts[i], [b, v] = pts[i + 1], [nx, ny] = N(i), [mx, my] = N(i + 1); k.face(PAINT, [P(a - nx, y - ny, o), P(b - mx, v - my, o), P(b + mx, v + my, o), P(a + nx, y + ny, o)], mul(c, 1)); } };
    const m = k.pick(10, 3), arc = (c, y, w, h) => Array.from({ length: m + 1 }, (_, i) => { const t = (i / m) * 2 - 1; return [c + t * w, y + h * (1 - t * t)]; }), all = [...[-1, 1].map((s) => arc(s * 0.38, 0.62, 0.17, 0.065)), arc(0, 0.5, 0.24, -0.08)];
    for (const q of all) { if (!L) stroke(q.map(([a, y]) => [a, y - 0.012]), 0.05, '#e9e3d4', 0.007); stroke(q, L ? 0.034 : 0.038, '#5d5648', L ? 0.012 : 0.01); }
    for (const s of [-1, 1]) { const a = s * 0.66, q = k.pick(16, 8), C = (r, o, c) => k.face(PAINT, Array.from({ length: q }, (_, i) => P(a + (Math.cos((i / q) * TAU) * 0.066 * r) / 0.4, 0.525 + Math.sin((i / q) * TAU) * 0.05 * r, o)), c); C(1, 0.008, mix('#e59a80', grey, L ? 0 : 0.35)); if (!L) C(0.68, 0.0095, mul('#e88f74', 1.03)); }
    // Ribbon with a bell, tied in a bow.
    const N = k.pick(20, 8);
    if (L) for (let j = 0; j < N; j++) { const a0 = (j / N) * TAU, a1 = ((j + 1) / N) * TAU; k.face(CLOTH, [P(a0, 0.24, 0.025), P(a1, 0.24, 0.025), P(a1, 0.33, 0.03), P(a0, 0.33, 0.03)], mul(p.ribbon, 1)); }
    else {
      loft(k, CANVAS, [[0.22, 0.004], [0.232, 0.026], [0.285, 0.03], [0.338, 0.026], [0.35, 0.004]].map(([y, o], i) => Array.from({ length: N }, (_, j) => { const a = (j / N) * TAU; return P(a, y + 0.006 * Math.sin(a * 5 + i), o + 0.003 * Math.sin(a * 7 + i * 2)); })), (i) => mul(p.ribbon, [0.7, 0.95, 1.05, 1.1, 0.85][i]), { caps: [false, false] });
      const f = P(0, 0.285, 0.015)[2];
      for (const s of [-1, 1]) { loft(k, CANVAS, [[0.02, 0.028, 0.02], [0.1, 0.066, 0.034], [0.19, 0.076, 0.032], [0.225, 0.06, 0.016]].map(([x, h, d]) => oval((q, y) => [s * x, 0.262 + y + x * 0.03, f + q + 0.01], d, -h, h, 10, 2)), (i, j) => mul(p.ribbon, 1.02 + 0.14 * Math.sin(((j + 0.5) / 10) * TAU))); k.sheet({ ...CANVAS, side: 'double' }, 2, 4, (u, v) => ({ p: [s * (0.03 + v * 0.1 + (u - 0.5) * 0.085), 0.27 - v * 0.2 - (v > 0.99 ? 0.03 * (u === 0.5 ? -1 : 0) : 0), f + 0.02 + 0.012 * Math.sin(v * 5 + u * 3) + v * 0.01], c: mul(p.ribbon, lerp(1.05, 0.85, v)) }), { flip: s < 0 }); }
      k.ball(CANVAS, [0, 0.225, f + 0.008], [0.07, 0.075, 0.05], mul(p.ribbon, 1.05), { sides: 8 });
      k.at([0, 0.13, f + 0.03], { s: 0.85 }, () => { k.turn(BRASS, [[0.012, 0.0], [0.05, 0.012], [0.072, 0.045], [0.074, 0.06], [0.08, 0.066], [0.08, 0.076], [0.07, 0.084], [0.05, 0.12], [0.015, 0.138], [0, 0.14]], 16, (i) => mul('#f2c247', [0.45, 0.75, 0.95, 0.9, 1.15, 1.1, 1, 1.1, 1.2, 1.2][i]), { cap: false }); });
    }
  },
});

define('town.repeller', {
  description: 'The repeller in the bamboo (2.6 m high, front +Z): a plain grey box on a steel pole with a loudspeaker horn, an aerial, a coil of cable and a blinking red lamp; a paper note (sign layer).',
  radius: 0.4, params: {},
  signs: () => [{ id: 'note-repeller', at: [0, 1.28, 0.21], w: 0.32, h: 0.24, glow: 0 }],
  build(k) {
    const L = k.level;
    k.rod(METAL, [[0, -0.4, 0], [0, 2.1, 0]], 0.05, 0.05, { sides: 9, colors: ['#8d999c', '#b9c3c4'] });
    k.box(WALL, [0, 0.02, 0], [0.5, 0.24, 0.5], '#cbc3b2', { faces: 'xXYzZ', top: 0.85, r: 0.04 });
    k.box(PAINT, [0, 1.4, 0.06], [0.54, 0.74, 0.28], '#aab4b6', { faces: 'xXyYzZ', r: 0.04 });
    if (L < 2) k.box(PAINT, [0, 1.8, 0.08], [0.64, 0.05, 0.4], '#8b979a', { faces: 'xXyYzZ', r: 0.018 });
    k.at([0, 2.12, 0.02], { rx: Math.PI / 2 - 0.12 }, () => k.turn(PAINT, L ? [[0.06, -0.16], [0.09, 0.04], [0.16, 0.2], [0.3, 0.36], [0.31, 0.39], [0.12, 0.16], [0, 0.16]] : [[0, -0.19], [0.07, -0.185], [0.085, -0.16], [0.085, 0.0], [0.07, 0.03], [0.1, 0.12], [0.16, 0.23], [0.24, 0.32], [0.3, 0.36], [0.325, 0.375], [0.32, 0.395], [0.29, 0.385], [0.2, 0.29], [0.13, 0.17], [0.09, 0.08], [0, 0.07]], k.pick(22, 8, 5), (i) => mul('#e6e9e4', L ? [0.7, 0.9, 1, 1.05, 1.1, 0.42, 0.3][i] : [0.8, 0.85, 0.95, 0.95, 0.8, 0.9, 0.98, 1.02, 1.05, 1.12, 1.15, 0.9, 0.72, 0.5, 0.34, 0.28][i]), { cap: false }));
    k.ball(GLOW, [0.19, 1.82, 0.1], [0.11, 0.14, 0.11], '#e23a2a', { sides: 9, dark: 0.9, light: 1.1 });
    if (L) return;
    k.rod(METAL, [[-0.2, 1.8, 0], [-0.2, 2.62, -0.02]], 0.01, 0.006, { sides: 5, colors: ['#4c5558', '#6c7578'] }); k.ball(PAINT, [-0.2, 2.6, -0.02], [0.035, 0.035, 0.035], '#4c5558', { sides: 6, rows: 2 });
    const at = (u, v, o) => [u, 1.4 + v, 0.2 + o];
    frame(k, PAINT, at, -0.215, 0.215, -0.32, 0.32, 0.02, -0.004, 0.012, '#bcc6c8', { inner: 0.002, bevel: 0.005 });
    for (let i = 0; i < 4; i++) { const v = 0.12 + i * 0.045; k.face(PAINT, [at(-0.15, v, 0.016), at(0.15, v, 0.016), at(0.15, v + 0.03, 0.003), at(-0.15, v + 0.03, 0.003)], [mul('#c9d2d3', 1), mul('#c9d2d3', 1), mul('#5b676a', 1), mul('#5b676a', 1)]); }
    for (const [x, c] of [[-0.16, '#5fae57'], [-0.08, '#f2c247']]) k.ball(GLOW, at(x, -0.31 + 0.02, -0.005), [0.045, 0.045, 0.03], c, { sides: 8, rows: 2, dark: 0.95, light: 1.05 });
    for (const u of [-0.19, 0.19]) for (const v of [-0.295, 0.295]) k.ball(METAL, at(u, v - 0.012, 0), [0.024, 0.024, 0.014], '#7d898c', { sides: 6, rows: 2 });
    k.rod(PAINT, [[0.2, 1.05, 0], [0.3, 0.6, 0.06], [0.22, 0.16, 0.12], [0.5, 0.03, 0.3], [0.9, 0.0, 0.1]], 0.018, 0.018, { sides: 5, colors: ['#3b3f42', '#55595c'], caps: [false, false] });
    for (let j = 0; j < 3; j++) k.rod(PAINT, Array.from({ length: 13 }, (_, i) => [-0.32 + Math.cos((i / 12) * TAU) * (0.17 - j * 0.01), 0.025 + j * 0.034, 0.32 + Math.sin((i / 12) * TAU) * (0.17 - j * 0.01)]), 0.018, 0.018, { sides: 5, colors: ['#3b3f42', '#55595c'], caps: [false, false] }); // coil of cable
  },
});

define('town.tealeaf', {
  description: 'Row of tea bushes (length 3 m along X, 1 m wide, 0.8 m high): a clipped round hedge with fresh light shoots on top. Rows follow the contour lines.',
  radius: 1, params: { length: 3 }, shade: false,
  build(k, p, rng) {
    const w = p.length, L = k.level, nu = k.pick(7, 4, 2), prof = k.pick([[0.42, -0.15], [0.53, 0.26], [0.47, 0.56], [0.27, 0.76], [0, 0.82], [-0.27, 0.76], [-0.47, 0.56], [-0.53, 0.26], [-0.42, -0.15]], [[0.46, -0.15], [0.5, 0.4], [0.26, 0.78], [-0.26, 0.78], [-0.5, 0.4], [-0.46, -0.15]], [[0.5, -0.15], [0.34, 0.74], [-0.34, 0.74], [-0.5, -0.15]]);
    const D = { ...BUSH, wind: 0.3, side: 'double' }, ph = rng() * 6, puff = (x, s) => (L ? 1 : 1 + 0.06 * Math.sin(x * 4.3 + ph + s) + 0.04 * Math.sin(x * 7.1 + ph * 2)), shade = (v) => mix('#2c6432', L ? '#86bb4a' : '#6fa843', smoothstep(0.05, 0.95, v)), xs = Array.from({ length: nu + 1 }, (_, i) => (L ? lerp(-w / 2, w / 2, i / nu) : i === 0 ? -w / 2 : i === nu ? w / 2 : lerp(-w / 2 + 0.2, w / 2 - 0.2, (i - 1) / (nu - 2)))); // ends rounded off like a loaf
    const V = xs.map((x, i) => prof.map(([z, y]) => { const e = i === 0 || i === nu ? (L ? 0.86 : 0.7) : !L && (i === 1 || i === nu - 1) ? 0.96 : 1, g = puff(x, z > 0 ? 0 : 1.2) * e; return k.vn([x, y > 0 ? y * g : y, z * g], mul(shade(y / 0.8), 0.93 + (g / e - 0.9) * 0.7), [i === 0 ? -0.6 : i === nu ? 0.6 : 0, Math.max(0, y) * 1.5 + 0.1, z * 1.6]); }));
    for (let i = 0; i < nu; i++) for (let j = 0; j + 1 < prof.length; j++) k.out(L > 1 ? D : BUSH, [V[i][j], V[i + 1][j], V[i + 1][j + 1], V[i][j + 1]]);
    if (L > 1) return;
    for (const i of [0, nu]) k.out(BUSH, V[i].map((v) => v.clone()));
    if (!L) for (let i = 0; i < 40; i++) { // leaves all over it, the fresh ones on top
      const x = lerp(-w / 2 + 0.22, w / 2 - 0.22, (i * 0.618 + 0.2) % 1), t = lerp(0.25, Math.PI - 0.25, (i + rng()) / 40), S = Math.sin(t), C = Math.cos(t), g = puff(x, C > 0 ? 0 : 1.2), top = S > 0.8, l = rng.range(0.13, 0.18) * (top ? 0.9 : 1), a = rng.range(-0.8, 0.8);
      const at = [x, 0.82 * Math.min(1, S ** 0.75) * g - 0.015, 0.53 * Math.sign(C) * Math.abs(C) ** 0.8 * g], n = [0, S + 0.15, C], c = mul(top ? rng.pick(['#a9d062', '#9cc857', '#b9dc76']) : rng.pick(['#5f9a42', '#6fa94a', '#4f8b3c']), rng.range(0.95, 1.06)), e = top ? [Math.cos(a * 3.5), 0.75, Math.sin(a * 3.5)] : [a, -0.65, Math.sign(C) * 0.55], r = top ? [-e[2] * 0.34, 0, e[0] * 0.34] : [0.36, a * 0.4, 0];
      const P = (d, q) => [at[0] + (e[0] * d + r[0] * q) * l, at[1] + (e[1] * d + r[1] * q) * l, at[2] + (e[2] * d + r[2] * q) * l];
      leaf(k, [P(-0.15, 0), P(0.4, 1), P(1, 0), P(0.4, -1)], [mul(c, 0.78), c, mul(c, 1.14), c], n);
    }
  },
});
