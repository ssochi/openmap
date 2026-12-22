// Street furniture of the modern mountain town: poles, lamps, bus stop, scooters, benches, parcels, court, railings,
// embankment, stone bridge, rest pavilion, the friendly stone marker, the repeller in the bamboo and the tea rows.
import {
  CLAY, CLOTH, CONCRETE, GLASS, GLOW, LEAF, LEAVES, METAL, PAINT, PANE, RUBBER, SLATE, STEEL, STONE, TAU, WOOD,
  clamp, col, define, lantern, lerp, mix, mul, panel, rect, washing,
} from './town-kit.js';
import { carton, stool, tyre } from './town-house.js';

const steel = [mul(STEEL, 0.86), mul(STEEL, 1.08)];

// ------------------------------------------------------------------ along the road

/** Where the wires hang on a pole, in its own frame. The arms lie along X, wires run along Z. */
export const WIRE_POINTS = [[-0.95, 9.42, 0], [0.95, 9.42, 0], [0.42, 8.52, 0]];

define('town.pole', {
  description: 'Concrete pole (10 m) with two cross arms along X and insulators; wires run along Z (src/game/town/wires.js). transformer: 1 adds the grey tub; box: 1 a meter box; note: 1 a paper notice (sign layer).',
  radius: 0.3, params: { transformer: 0, box: 1, note: 0 },
  signs: (p) => (p.note ? [{ id: 'note-pole', at: [0, 1.55, 0.2], w: 0.34, h: 0.46, glow: 0 }] : []),
  build(k, p) {
    const L = k.level;
    k.rod(PAINT, [[0, -0.5, 0], [0, 10, 0]], 0.19, 0.12, { sides: k.pick(9, 7, 5), colors: ['#c9c2b3', '#ebe5d8'], end: '#ded7c8' });
    if (L < 2) k.turn(PAINT, [[0.2, 0.25], [0.198, 1.25]], k.pick(9, 7), (i, j) => mul(GOLD, 1 + (j % 2) * 0.05), { cap: false });
    for (const [y, w] of [[9.2, 1.15], [8.3, 0.7]]) { k.beam(METAL, [-w, y, 0], [w, y, 0], 0.09, 0.11, { colors: ['#7f8d92', '#a7b2b4'], end: null }); if (!L) for (const s of [-1, 1]) k.beam(METAL, [s * w * 0.7, y, 0], [0, y - 0.5, 0], 0.05, 0.05, { colors: ['#7f8d92', '#a7b2b4'], end: null }); }
    if (!L) for (const [x, y] of WIRE_POINTS) k.at([x, y - 0.17, 0], {}, () => k.turn(CLAY, [[0.03, 0], [0.075, 0.05], [0.045, 0.09], [0.07, 0.13], [0.03, 0.18]], 6, '#8a4a34', { cap: false }));
    if (L < 2 && p.box) { k.box(METAL, [0, 2.5, 0.27], [0.42, 0.55, 0.22], '#e6ebe8', { faces: 'xXyYZ' }); if (!L) k.box(GLASS, [0, 2.58, 0.385], [0.24, 0.2, 0.01], PANE[1], { faces: 'Z' }); }
    if (p.transformer) { k.at([0, 6.3, 0.52], {}, () => k.turn(METAL, [[0.36, 0], [0.4, 0.05], [0.4, 0.95], [0.3, 1.08], [0.08, 1.12]], k.pick(10, 7, 5), (i, j) => mul('#a9bcc0', 0.95 + (j % 2) * 0.1), { bottom: true })); }
  },
});
const GOLD = '#f2c247';

define('town.lamp', {
  description: 'Street lamp, light towards +Z. kind "street": white mast of 6.5 m with a curved arm of 1.4 m; "lane": 3.2 m lantern of the old lane. Lit at night: halo, and a pool of light on the road layer.',
  radius: 0.25, params: { kind: 'street', color: '#3f7f7a' },
  anchors: (p) => ({ glow: [p.kind === 'lane' ? [0, 2.86, 0, 1.2, 0.95] : [0, 6.2, 1.35, 2.1, 1]] }),
  build(k, p) {
    const L = k.level;
    if (p.kind === 'lane') {
      k.rod(METAL, [[0, -0.3, 0], [0, 2.55, 0]], 0.065, 0.05, { sides: 6, colors: [mul(p.color, 0.8), p.color], caps: [false, false] });
      k.turn(STONE, [[0.2, -0.2], [0.19, 0.22], [0.1, 0.34]], k.pick(7, 5, 4), '#b9b0a0', { cap: false });
      k.box(GLASS, [0, 2.86, 0], [0.3, 0.42, 0.3], '#fff0c4', { faces: 'xXzZ', top: 1.15 });
      k.at([0, 3.08, 0], { ry: Math.PI / 4 }, () => k.turn(METAL, [[0.34, 0], [0.05, 0.22], [0, 0.32]], 4, mul(p.color, 0.8), { cap: false, bottom: true, smooth: false, phase: 0 }));
      if (!L) for (const s of [-1, 1]) for (const q of [-1, 1]) k.beam(METAL, [s * 0.15, 2.62, q * 0.15], [s * 0.18, 3.09, q * 0.18], 0.03, 0.03, { colors: [p.color, p.color], end: null });
      return;
    }
    const c = ['#e3e9e6', '#ffffff'], n = k.pick(6, 3, 1), arm = Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * 1.25; return [0, 5.5 + Math.sin(a) * 0.95, 0.02 + (1 - Math.cos(a)) * 1.5]; });
    k.rod(METAL, [[0, -0.4, 0], [0, 5.5, 0]], 0.1, 0.065, { sides: k.pick(8, 6, 4), colors: c, caps: [false, false] });
    k.rod(METAL, arm, 0.06, 0.045, { sides: k.pick(6, 5, 3), colors: c, caps: [false, false] });
    if (L < 2) k.turn(METAL, [[0.17, 0], [0.16, 0.7], [0.1, 0.78]], k.pick(8, 6), p.color, { cap: false });
    k.box(METAL, [0, 6.44, 1.32], [0.34, 0.12, 0.8], p.color, { faces: 'xXYzZ', top: 0.7 }); k.box(GLASS, [0, 6.35, 1.34], [0.28, 0.07, 0.68], '#fff3cf', { faces: 'xXyzZ' });
    if (!L) { k.box(METAL, [0, 4.6, 0.02], [0.9, 0.05, 0.05], p.color); for (const s of [-1, 1]) k.sheet(CLOTH, 1, 2, (u, v) => ({ p: [s * 0.08 + s * u * 0.34, 4.58 - v * 0.95, 0.02], c: mul(v < 0.7 ? '#efb73e' : '#fff4d4', 1 - v * 0.05), w: 0.05 * v }), { flip: s > 0 }); }
  },
});

define('town.busStop', {
  description: 'Bus shelter (5 m along X, 2.6 m high), open towards +Z: green steel frame, light roof, glass back wall, a long bench, a time table and a map on the end wall (sign layer), the stop sign on its own post.',
  radius: 2.4, params: { color: '#2f8f7f' },
  signs: () => [{ id: 'bus-table', at: [-1.35, 1.42, -0.6], w: 1.05, h: 1.3, glow: 0.7 }, { id: 'bus-poster', at: [1.4, 1.42, -0.6], w: 1.0, h: 1.3, glow: 0.7 }, { id: 'bus-name', at: [0, 2.62, 0.84], w: 3.4, h: 0.34, glow: 0.7 }, ...[1, -1].map((s) => ({ id: 'bus-flag', at: [2.95, 2.45, 0.63 + s * 0.035], ry: s > 0 ? 0 : Math.PI, w: 0.62, h: 0.78, glow: 0.4 }))],
  anchors: () => ({ glow: [[0, 2.3, 0.1, 1.5, 0.7]] }),
  build(k, p) {
    const L = k.level, w = 5, c = [mul(p.color, 0.8), p.color];
    for (const x of [-w / 2 + 0.12, w / 2 - 0.12]) for (const z of [-0.65, 0.45]) if (L < 2 || z < 0) k.beam(METAL, [x, -0.2, z], [x, 2.48, z], 0.1, 0.1, { colors: c, end: null });
    k.box(METAL, [0, 2.56, 0.02], [w + 0.4, 0.14, 1.75], '#f7f5ea', { faces: 'xXyYzZ' }); k.box(METAL, [0, 2.62, 0.82], [w + 0.44, 0.4, 0.05], p.color, { faces: 'xXYzZ' });
    if (!L) k.box(GLASS, [0, 2.47, 0.05], [w * 0.7, 0.05, 0.16], '#fff6dc', { faces: 'xXyzZ' });
    for (const s of [1, -1]) rect(k, GLASS, (u, v, o) => [s * u, v, -0.66 + s * o], -w / 2 + 0.2, w / 2 - 0.2, 0.35, 2.3, 0.01, mix(PANE[0], PANE[1], 0.6), mul(PANE[1], 1.15));
    if (L < 2) { for (const x of [-1.95, -0.72, 0.8, 2]) k.beam(METAL, [x, 0.3, -0.64], [x, 2.45, -0.64], 0.05, 0.05, { colors: c, end: null }); }
    for (let i = 0; i < k.pick(3, 1); i++) k.box(WOOD, [0, 0.46, -0.34 + (L ? 0.13 : i * 0.14)], [w - 1.3, 0.06, L ? 0.42 : 0.12], '#dba868', { faces: 'xXYzZ' });
    if (L < 2) for (const x of [-1.5, 0, 1.5]) k.box(METAL, [x, 0.21, -0.2], [0.08, 0.46, 0.36], c[0], { faces: 'xXzZ' });
    k.rod(METAL, [[2.95, -0.2, 0.55], [2.95, 2.95, 0.55]], 0.045, 0.045, { sides: 6, colors: ['#eef1ef', '#ffffff'] });
    k.box(METAL, [2.95, 2.45, 0.63], [0.7, 0.86, 0.06], p.color, { faces: L > 1 ? 'zZ' : 'xXyYzZ' });
  },
});

/** Wheel: axle along X, foot at y = 0. */
const wheel = (k, x, z, r, w) => k.at([x + w / 2, r, z], { rz: Math.PI / 2 }, () => { if (k.level < 2) { tyre(k, r, w); k.turn(METAL, [[r * 0.52, w * 0.5], [0, w * 0.55]], k.pick(8, 5), STEEL, { cap: false }); k.turn(METAL, [[0, w * 0.45], [r * 0.52, w * 0.5]], k.pick(8, 5), STEEL, { cap: false }); } else k.turn(PAINT, [[r, 0], [r, w]], 6, RUBBER, { bottom: true }); });

define('town.scooter', {
  description: 'Electric scooter (1.75 m along Z, front towards +Z) with a round mudguard, seat, mirrors and a foot board. color; box: 1 = delivery crate behind the seat; cover: 1 = a quilted wind apron.',
  radius: 0.75, params: { color: '#4fae9f', box: 0, cover: 0 },
  build(k, p) {
    const L = k.level, c = col(p.color), dark = '#3d4147', cream = mul('#fbf4e2', 1);
    wheel(k, 0, 0.62, 0.23, 0.12); wheel(k, 0, -0.56, 0.23, 0.13);
    // Body: apron, foot board, tail as swept sections [z, y0, y1, half width].
    const hull = (rows, shade = 1) => {
      const m = rows.map(([z, y0, y1, w, t = 0.72]) => [[-w, y0, z], [w, y0, z], [w * t, y1, z], [-w * t, y1, z]]);
      for (let i = 0; i + 1 < m.length; i++) for (let j = 0; j < 4; j++) { const q = (j + 1) % 4; k.face(METAL, [m[i][j], m[i][q], m[i + 1][q], m[i + 1][j]].reverse(), mul(c, shade * [0.7, 0.92, 1.12, 0.92][j])); }
      k.face(METAL, [...m[0]].reverse(), mul(c, 0.85 * shade)); k.face(METAL, m[m.length - 1], mul(c, 0.95 * shade));
    };
    hull(L > 1 ? [[-0.85, 0.42, 0.74, 0.12], [-0.1, 0.3, 0.7, 0.17]] : [[-0.9, 0.5, 0.72, 0.07], [-0.62, 0.4, 0.76, 0.16], [-0.25, 0.28, 0.72, 0.18], [-0.12, 0.26, 0.6, 0.17]]);
    hull([[-0.14, 0.22, 0.32, 0.19, 1], [0.36, 0.22, 0.32, 0.19, 1]], 0.9);
    k.face(METAL, [[-0.2, 0.3, 0.34], [0.2, 0.3, 0.34], [0.15, 0.98, 0.5], [-0.15, 0.98, 0.5]].reverse(), mul(cream, 0.9)); // apron, inside and out
    k.face(METAL, [[-0.2, 0.3, 0.38], [0.2, 0.3, 0.38], [0.16, 0.98, 0.56], [-0.16, 0.98, 0.56]], mul(c, 1.05));
    for (const s of L < 2 ? [-1, 1] : []) k.face(METAL, s > 0 ? [[0.2, 0.3, 0.38], [0.2, 0.3, 0.34], [0.15, 0.98, 0.5], [0.16, 0.98, 0.56]] : [[-0.2, 0.3, 0.34], [-0.2, 0.3, 0.38], [-0.16, 0.98, 0.56], [-0.15, 0.98, 0.5]], mul(c, 0.9));
    k.box(PAINT, [0, 0.8, -0.42], [0.3, 0.12, 0.72], dark, { faces: 'xXYzZ', top: 0.82 });
    if (L < 2) {
      hull([[0.42, 0.44, 0.52, 0.08], [0.62, 0.48, 0.56, 0.09], [0.86, 0.36, 0.44, 0.06]], 1.05); // mudguard
      k.box(METAL, [0, 1.04, 0.5], [0.26, 0.2, 0.18], c, { faces: 'xXYzZ', top: 0.85 }); k.box(GLASS, [0, 0.86, 0.565], [0.17, 0.13, 0.05], '#fff3cf', { faces: 'xXYZ' });
      k.beam(METAL, [-0.34, 1.12, 0.42], [0.34, 1.12, 0.42], 0.05, 0.05, { colors: [dark, dark], end: dark });
      for (const s of [-1, 1]) { k.beam(METAL, [s * 0.05, 0.92, 0.5], [s * 0.07, 0.3, 0.62], 0.04, 0.05, { colors: steel, end: null }); if (!L) { k.beam(METAL, [s * 0.26, 1.13, 0.42], [s * 0.34, 1.32, 0.42], 0.02, 0.02, { colors: [dark, dark], end: null }); k.box(METAL, [s * 0.36, 1.37, 0.42], [0.14, 0.1, 0.025], dark, { faces: 'xXYzZ' }); k.face(METAL, [[s * 0.36 + 0.06, 1.33, 0.405], [s * 0.36 - 0.06, 1.33, 0.405], [s * 0.36 - 0.06, 1.41, 0.405], [s * 0.36 + 0.06, 1.41, 0.405]], mul(PANE[1], 1)); } }
      k.box(GLOW, [0, 0.64, -0.905], [0.13, 0.06, 0.02], '#c93a2a', { faces: 'xXz' });
      if (!L) k.beam(METAL, [0.14, 0.24, -0.2], [0.3, 0.02, -0.26], 0.03, 0.03, { colors: steel, end: null });
    }
    if (p.box) { k.box(PAINT, [0, 1.12, -0.72], [0.46, 0.48, 0.46], '#f4c531', { faces: 'xXyYzZ' }); if (!L) k.box(PAINT, [0, 1.38, -0.72], [0.5, 0.05, 0.5], '#e0a51d', { faces: 'xXYzZ' }); } else if (!L) k.box(METAL, [0, 0.9, -0.86], [0.26, 0.03, 0.2], steel[0], { faces: 'xXYzZ' });
    if (p.cover && L < 2) k.sheet(CLOTH, 2, 2, (u, v) => ({ p: [(u - 0.5) * lerp(0.62, 0.56, v), lerp(1.08, 0.42, v), 0.56 + Math.sin(u * Math.PI) * 0.09 + v * 0.02], c: mul(['#e98a9b', '#f7d3da', '#e98a9b'][Math.round(v * 2)], 1), w: 0.04 * v }), { flip: true });
  },
});

define('town.van', {
  description: 'Small parcel van (4.1 m along Z, front towards +Z): rounded one-box body in teal and cream, sliding door, name on both sides (sign layer). color, band.',
  radius: 2.1, params: { color: '#3aa79f', band: '#fbf4e2' },
  signs: () => [1, -1].map((s) => ({ id: 'van', at: [s * 0.815, 1.36, -1.22], ry: (s * Math.PI) / 2, w: 1.5, h: 0.56, glow: 0 })),
  build(k, p) {
    const L = k.level, c = col(p.color), b = col(p.band), W = 0.82;
    for (const s of [-1, 1]) for (const z of [1.28, -1.25]) wheel(k, s * (W - 0.1), z, 0.33, 0.2);
    // Section by section from the tail to the nose: [z, floor, belt, roof, width at the roof].
    const rows = [[-2.05, 0.42, 0.95, 1.72, 0.7], [-1.95, 0.32, 0.95, 1.86, 0.74], [0.55, 0.32, 0.95, 1.86, 0.74], [1.2, 0.32, 0.98, 1.74, 0.7], [1.78, 0.34, 1.0, 1.04, 0.72], [2.05, 0.42, 0.86, 0.9, 0.66]];
    const sect = ([z, y0, y1, y2, w]) => [[-W + 0.04, y0, z], [W - 0.04, y0, z], [W, y1, z], [w, y2, z], [-w, y2, z], [-W, y1, z]], S = rows.map(sect);
    for (let i = 0; i + 1 < S.length; i++) for (let j = 1; j < 6; j++) { const q = (j + 1) % 6, top = j === 3; const base = j === 1 || j === 5 ? c : b; k.face(METAL, [S[i][j], S[i][q], S[i + 1][q], S[i + 1][j]].reverse(), [0, 1].flatMap(() => [mul(base, top ? 1.08 : 0.98), mul(base, top ? 1.08 : 0.98)])); }
    k.face(METAL, [...S[0]].reverse(), [c, c, c, b, b, c].map((q) => mul(q, 0.95))); k.face(METAL, S[S.length - 1], mul(c, 1));
    const P = (i, t, u) => { const a = S[i], q = S[i + 1], m = (j) => [0, 1, 2].map((n) => lerp(a[j][n], q[j][n], t)); const l = m(4), r = m(3); return [lerp(l[0], r[0], u), l[1], l[2]]; };
    { const o = 0.012, w = (t, u) => { const q = P(3, t, u); return [q[0], q[1] + o, q[2] + o]; }; k.face(GLASS, [w(0.92, 0.07), w(0.92, 0.93), w(0.1, 0.9), w(0.1, 0.1)], [mul(PANE[0], 1), mul(PANE[0], 1), col(PANE[1]), col(PANE[1])]); }
    for (const s of [-1, 1]) { // side windows on the leaning upper body
      const y0 = 1.05, y1 = 1.68, X = (y) => s * (lerp(W, 0.74, (y - 0.95) / 0.91) + 0.012);
      for (const [z0, z1, z2] of [[0.5, 1.28, 1.02], [-0.42, 0.4, 0.4]]) { const f = [[X(y0), y0, z1], [X(y0), y0, z0], [X(y1), y1, z0], [X(y1), y1, z2]]; k.face(GLASS, s > 0 ? f : f.reverse(), s > 0 ? [mul(PANE[0], 1), mul(PANE[0], 1), col(PANE[1]), col(PANE[1])] : [col(PANE[1]), col(PANE[1]), mul(PANE[0], 1), mul(PANE[0], 1)]); }
      if (L < 2) { k.box(GLASS, [s * 0.55, 0.78, 2.02], [0.24, 0.17, 0.1], '#fff6df', { faces: 'xXYZ' }); k.box(GLOW, [s * 0.68, 0.82, -2.03], [0.12, 0.26, 0.06], '#b83a2a', { faces: 'xXYz' }); if (!L) k.box(METAL, [s * 0.95, 1.12, 1.18], [0.16, 0.22, 0.08], RUBBER, { faces: 'xXYzZ' }); }
    }
    k.box(METAL, [0, 0.44, 2.08], [1.5, 0.2, 0.1], '#f3f3ec', { faces: 'xXYZ' }); k.box(METAL, [0, 0.44, -2.08], [1.5, 0.2, 0.1], '#f3f3ec', { faces: 'xXYz' });
    k.face(METAL, [[-0.6, 1.1, -2.075], [0.6, 1.1, -2.075], [0.56, 1.6, -2.065], [-0.56, 1.6, -2.065]].reverse(), mul(PANE[0], 1.1));
    if (L < 2) k.box(METAL, [0, 1.92, -0.7], [1.1, 0.05, 1.9], '#e8ece9', { faces: 'xXYzZ' });
  },
});

// ------------------------------------------------------------------ small things

define('town.bench', {
  description: 'Park bench (1.7 m along X), back at -Z: warm slats on cast legs.',
  radius: 0.8, params: { color: '#d59a58' },
  build(k, p, rng) {
    const L = k.level;
    for (let i = 0; i < k.pick(4, 1); i++) k.box(WOOD, [0, 0.46, L ? 0 : 0.19 - i * 0.125], [1.7, 0.05, L ? 0.46 : 0.1], mul(p.color, 1 + rng.range(-0.06, 0.06)), { faces: 'xXYzZ' });
    for (let i = 0; i < k.pick(3, 1); i++) k.at([0, 0.62 + (L ? 0.13 : i * 0.13), -0.26 - i * 0.03], { rx: -0.18 }, () => k.box(WOOD, [0, 0, 0], [1.7, L ? 0.36 : 0.1, 0.04], mul(p.color, 1 + rng.range(-0.06, 0.06)), { faces: 'xXYzZ' }));
    if (L < 2) for (const s of [-0.68, 0.68]) { k.beam(METAL, [s, -0.1, 0.2], [s, 0.44, 0.16], 0.07, 0.07, { colors: ['#3f6a66', '#4f8580'], end: null }); k.beam(METAL, [s, -0.1, -0.24], [s, 0.98, -0.36], 0.07, 0.07, { colors: ['#3f6a66', '#4f8580'] }); k.beam(METAL, [s, 0.42, 0.22], [s, 0.42, -0.28], 0.07, 0.06, { colors: ['#3f6a66', '#4f8580'], end: null }); }
  },
});

define('town.bin', {
  description: 'Pair of sorting bins (0.95 m high) with round lids, green and blue; front +Z.',
  radius: 0.55, params: { colors: ['#5ba35a', '#4a92c4'] },
  build(k, p) {
    const L = k.level;
    p.colors.forEach((c, i) => k.at([(i - 0.5) * 0.58, 0, 0], {}, () => {
      k.box(METAL, [0, 0.4, 0], [0.42, 0.82, 0.42], c, { faces: 'xXzZ', top: 1.18 });
      k.box(METAL, [0, 0.87, 0], [0.54, 0.12, 0.54], mul(c, 0.85), { faces: 'xXYzZ', top: 0.84 });
      if (!L) { k.box(METAL, [0, 0.72, 0.25], [0.28, 0.12, 0.02], '#33414a', { faces: 'Z' }); k.box(PAINT, [0, 0.42, 0.236], [0.2, 0.2, 0.01], '#fbf6e8', { faces: 'Z' }); }
    }));
  },
});

define('town.planter', {
  description: 'Long planter of pale concrete (1.8 m along X) with a clipped hedge and flowers.',
  radius: 0.95, params: { length: 1.8, flowers: ['#e8604f', '#f4b63f', '#f3b6c6'] },
  build(k, p, rng) {
    const w = p.length, L = k.level;
    k.box(PAINT, [0, 0.2, 0], [w, 0.5, 0.56], '#e8dfcc', { faces: 'xXYzZ' }); if (L < 2) k.box(PAINT, [0, 0.43, 0], [w + 0.08, 0.08, 0.64], '#f6efe0', { faces: 'xXYzZ' });
    const n = k.pick(5, 3, 1);
    for (let i = 0; i < n; i++) { const x = lerp(-w / 2 + 0.2, w / 2 - 0.2, n > 1 ? i / (n - 1) : 0.5); k.cobble(LEAF, [x, 0.44, 0], [n > 1 ? 0.62 : w * 0.9, 0.46 * rng.range(0.85, 1.1), 0.54], LEAVES[i % 2], { sides: 8 }); if (!L) for (let j = 0; j < 3; j++) k.cobble(LEAF, [x + rng.range(-0.2, 0.2), 0.8, rng.range(-0.2, 0.2)], [0.17, 0.17, 0.17], rng.pick(p.flowers), { sides: 5 }); }
  },
});

define('town.parcels', {
  description: 'Heap of parcels (1.9 m along X, 1.3 m high) of many sizes on a pallet, a few in colour.',
  radius: 1, params: {},
  build(k, p, rng) {
    if (k.level < 2) k.box(WOOD, [0, 0.07, 0], [2, 0.12, 1], '#c08a55', { faces: 'xXYzZ' });
    if (k.level > 1) { k.box(PAINT, [-0.3, 0.55, 0], [1.2, 1.1, 0.85], '#d3a066', { faces: 'xXYzZ' }); k.box(PAINT, [0.6, 0.35, 0], [0.7, 0.7, 0.8], '#dcae76', { faces: 'xXYzZ' }); return; }
    for (const [x, y, z, s] of [[-0.62, 0.13, -0.05, 0.62], [0.08, 0.13, -0.12, 0.56], [0.68, 0.13, 0.02, 0.48], [-0.5, 0.75, -0.08, 0.46], [0.14, 0.69, -0.06, 0.38], [0.7, 0.61, -0.02, 0.3], [-0.46, 1.21, -0.05, 0.26]]) carton(k, [x, y, z], [s * 1.12, s, s], rng);
    k.box(PAINT, [0.28, 0.3, 0.4], [0.42, 0.34, 0.24], '#4fae9f', { faces: 'xXYzZ' }); k.box(PAINT, [-0.2, 0.24, 0.42], [0.34, 0.22, 0.22], '#e98a74', { faces: 'xXYzZ' });
  },
});

define('town.hoop', {
  description: 'Basketball stand: blue padded post, arm and white board, rim at 3.05 m about 1.2 m before the post, looking towards +Z.',
  radius: 0.8, params: { color: '#3f7fb5' },
  build(k, p) {
    const L = k.level, c = [mul(p.color, 0.85), mul(p.color, 1.08)], z = 1.0;
    k.box(METAL, [0, 0.12, -0.45], [1.1, 0.3, 1.5], mul(p.color, 0.9), { faces: 'xXYzZ' });
    k.beam(METAL, [0, 0.2, -0.5], [0, 2.7, -0.1], 0.2, 0.2, { colors: c, end: null }); k.beam(METAL, [0, 2.65, -0.12], [0, 3.35, z - 0.05], 0.15, 0.15, { colors: c, end: null });
    if (L < 2) { k.beam(PAINT, [0, 0.25, -0.44], [0, 1.9, -0.18], 0.34, 0.34, { colors: ['#e26a4a', '#f08a5f'] }); k.beam(METAL, [0, 1.9, -0.2], [0, 3.05, z - 0.05], 0.08, 0.08, { colors: c, end: null }); }
    k.box(METAL, [0, 3.42, z], [1.8, 1.05, 0.05], '#fbfcfa', { faces: 'xXyYzZ' });
    const m = (x0, x1, y0, y1, q) => k.face(METAL, [[x0, y0, z + 0.03], [x1, y0, z + 0.03], [x1, y1, z + 0.03], [x0, y1, z + 0.03]], mul(q, 1));
    if (L < 2) { const r = '#e2583c'; m(-0.86, 0.86, 2.94, 2.99, r); m(-0.86, 0.86, 3.85, 3.9, r); m(-0.86, -0.81, 2.94, 3.9, r); m(0.81, 0.86, 2.94, 3.9, r); m(-0.3, 0.3, 3.5, 3.54, r); m(-0.3, 0.3, 3.1, 3.14, r); m(-0.3, -0.26, 3.1, 3.54, r); m(0.26, 0.3, 3.1, 3.54, r); }
    const n = k.pick(12, 8, 5), q = (i, r, y) => [Math.cos((i / n) * TAU) * r, y, z + 0.3 + Math.sin((i / n) * TAU) * r];
    for (let i = 0; i < n; i++) k.beam(METAL, q(i, 0.23, 3.05), q(i + 1, 0.23, 3.05), 0.03, 0.03, { colors: ['#e2583c', '#f07a55'], end: null });
    if (!L) for (let i = 0; i < n; i++) k.face({ ...CLOTH, detail: 'none' }, [q(i, 0.225, 3.04), q(i + 0.35, 0.225, 3.04), q(i + 1.1, 0.13, 2.62), q(i + 0.8, 0.13, 2.62)], mul('#ffffff', 1), [0, 0, 0.05, 0.05]);
  },
});

define('town.mailbox', {
  description: 'Round-topped letter box (1.3 m) in leaf green with a cream stripe, a slot and a small smile; front +Z.',
  radius: 0.35, params: { color: '#3f9a6a' },
  build(k, p) {
    const L = k.level, c = p.color;
    k.turn(METAL, [[0.27, 0], [0.27, 0.14], [0.22, 0.18], [0.24, 1.0], [0.29, 1.03], [0.28, 1.12], [0.16, 1.27], [0, 1.32]], k.pick(12, 8, 6), (i, j) => mul(i < 2 ? mul(c, 0.7) : c, 1 + (j % 2) * 0.05), { cap: false });
    if (L > 1) return;
    k.turn(METAL, [[0.232, 0.55], [0.243, 0.75]], k.pick(12, 8), '#fbf4e2', { cap: false });
    if (!L) { k.box(METAL, [0, 0.91, 0.235], [0.24, 0.045, 0.03], '#23423a', { faces: 'xXYZ' }); for (const s of [-1, 1]) k.cobble(PAINT, [s * 0.075, 0.63, 0.235], [0.04, 0.06, 0.02], '#33403b', { sides: 5, simple: true }); }
  },
});

define('town.drying', {
  description: 'Drying frame (3 m along X, 1.8 m high) with quilts, sheets and shirts that move in the wind.',
  radius: 1.5, params: { length: 3 },
  build(k, p) {
    const w = p.length / 2, L = k.level, c = steel;
    for (const s of [-1, 1]) for (const q of [-1, 1]) k.beam(METAL, [s * w, -0.1, q * 0.45], [s * w, 1.8, 0], 0.05, 0.05, { colors: c, end: null });
    k.beam(METAL, [-w, 1.8, 0], [w, 1.8, 0], 0.05, 0.05, { colors: c, end: null });
    washing(k, [-w + 0.05, 1.83, 0], [w - 0.05, 1.83, 0], { n: k.pick(5, 3, 2), drop: 1.15, rope: false, colors: ['#fdf8ea', '#f3a78f', '#8cc3dc', '#f6d97e', '#b7dba4', '#e7b4cf'] });
    if (L < 2) k.at([w + 0.35, 0, 0.2], {}, () => k.turn(PAINT, [[0.2, 0], [0.28, 0.26], [0.26, 0.26], [0.18, 0.06]], k.pick(9, 6), '#5bb6d0', { cap: false }));
  },
});

define('town.stall', {
  description: 'Breakfast table under a parasol (2.4 m across): round table with bowls and a steamer, four plastic stools. color, color2: gores of the parasol.',
  radius: 1.3, params: { color: '#e2583c', color2: '#fff4d8' },
  steam: () => [{ at: [0.12, 0.95, 0.1], height: 0.8, width: 0.08, strength: 0.24 }],
  build(k, p) {
    const L = k.level, n = k.pick(10, 8, 6), R = 1.35;
    k.rod(METAL, [[0, 0, 0], [0, 2.5, 0]], 0.035, 0.03, { sides: 6, colors: ['#eef1ef', '#ffffff'] });
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU, b = ((i + 1) / n) * TAU, m = (a + b) / 2, P = (q, r, y) => [Math.cos(q) * r, y, Math.sin(q) * r], c = mul(i % 2 ? p.color : p.color2, 1); k.face(PAINT, [P(b, R, 2.05), P(a, R, 2.05), P(a, 0.02, 2.56), P(b, 0.02, 2.56)], c); k.face(PAINT, [P(a, R, 2.05), P(b, R, 2.05), P(b, 0.02, 2.52), P(a, 0.02, 2.52)], mul(c, 0.62)); if (!L) { k.face(PAINT, [P(b, R, 1.9), P(m, R, 1.84), P(a, R, 1.9), P(a, R, 2.05), P(b, R, 2.05)], mul(c, 0.95)); k.face(PAINT, [P(a, R - 0.01, 1.9), P(m, R - 0.01, 1.84), P(b, R - 0.01, 1.9), P(b, R - 0.01, 2.05), P(a, R - 0.01, 2.05)], mul(c, 0.7)); } }
    k.turn(PAINT, [[0.5, 0.68], [0.52, 0.71], [0.5, 0.74]], k.pick(14, 9, 6), '#fbf6ea', { bottom: true }); if (L < 2) k.turn(METAL, [[0.26, 0], [0.05, 0.08], [0.05, 0.68]], k.pick(8, 5), STEEL, { cap: false });
    if (L > 1) return;
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.5; k.at([Math.cos(a) * 0.86, 0, Math.sin(a) * 0.86], {}, () => stool(k, i % 2 ? '#4a92c4' : '#e2583c')); }
    if (!L) { k.at([0.12, 0.74, 0.1], {}, () => k.turn(WOOD, [[0.17, 0], [0.18, 0.13], [0.16, 0.14]], 9, '#e0b878')); for (const [x, z] of [[-0.24, 0.12], [-0.1, -0.24], [0.3, -0.18]]) k.at([x, 0.74, z], {}, () => k.turn(CLAY, [[0.05, 0], [0.1, 0.07], [0.09, 0.07], [0.04, 0.03]], 8, '#ffffff', { cap: false })); }
  },
});

// ------------------------------------------------------------------ banks, steps, bridges

define('town.rail', {
  description: 'Railing of the stream bank (length 4 m along X, 1.05 m high): square concrete posts with round caps and two teal rails. Rows join when placed 4 m apart.',
  radius: 2, params: { length: 4, color: '#4a9a92' },
  build(k, p) {
    const w = p.length, L = k.level, n = Math.max(1, Math.round(w / 2));
    for (let i = 0; i <= n; i++) { const x = lerp(-w / 2, w / 2, i / n); k.box(PAINT, [x, 0.35, 0], [0.2, 1.3, 0.2], '#ece4d3', { faces: 'xXYzZ' }); if (!L) k.box(PAINT, [x, 1.04, 0], [0.26, 0.1, 0.26], '#fbf5e6', { faces: 'xXyYzZ', top: 0.7 }); }
    for (const y of k.pick([0.38, 0.84], [0.38, 0.84], [0.7])) k.beam(METAL, [-w / 2, y, 0], [w / 2, y, 0], 0.07, k.pick(0.08, 0.1, 0.3), { colors: [mul(p.color, 0.85), p.color], end: null });
  },
});

define('town.wall', {
  description: 'Stretch of embankment wall (length 4 m along X, 0.5 m thick): cap at y = height (0.45 m), pale panels with ribs and weep holes on the side of +Z reaching `depth` (3 m) below y = 0. Rows join when placed 4 m apart.',
  radius: 2, params: { length: 4, height: 0.45, depth: 3 },
  build(k, p, rng) {
    const w = p.length, { height: h, depth: d } = p, L = k.level, c = col('#d8d0be');
    const n = k.pick(2, 1);
    for (let i = 0; i < n; i++) { const a = lerp(-w / 2, w / 2, i / n), b = lerp(-w / 2, w / 2, (i + 1) / n), t = 1 + rng.range(-0.04, 0.04); k.face(PAINT, [[a, -d, 0.3], [b, -d, 0.3], [b, h - 0.12, 0.2], [a, h - 0.12, 0.2]], [mul('#9fa588', 0.85 * t), mul('#9fa588', 0.85 * t), mul(c, t), mul(c, t)]); if (!L) panel(k, PAINT, (u, v, o) => [u, v, 0.2 + ((h - v) / (h + d)) * 0.1 + o], a - 0.09, a + 0.09, -d, h - 0.12, 0, 0.07, mul(c, 1.05), 'flr'); }
    k.face(PAINT, [[w / 2, -0.4, -0.25], [-w / 2, -0.4, -0.25], [-w / 2, h - 0.12, -0.25], [w / 2, h - 0.12, -0.25]], mul(c, 0.97));
    k.box(PAINT, [0, h - 0.05, 0], [w, 0.16, 0.64], '#efe7d6', { faces: L > 1 ? 'YzZ' : 'xXyYzZ', vary: 0.02 });
    if (!L) for (const x of [-w / 4, w / 4]) { const y = -0.7; k.face(PAINT, ringAt(x, y, 0.255, 0.08), mul('#5d6258', 1)); k.face(PAINT, [[x - 0.05, y - 1.1, 0.285], [x + 0.05, y - 1.1, 0.285], [x + 0.04, y - 0.06, 0.255], [x - 0.04, y - 0.06, 0.255]], mul('#8f9a7c', 0.95)); }
  },
});
const ringAt = (x, y, z, r, n = 8) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * TAU) * r, y + Math.sin((i / n) * TAU) * r, z]);

define('town.step', {
  description: 'One stone step (width 2.4 m along X, 0.5 m deep, top at y = 0.09, 0.4 m into the ground): two or three worn slabs with moss in the joints; place it every 0.45 m along a stair, front towards +Z (downhill).',
  radius: 0.5, params: { width: 2.4, depth: 0.5, rise: 0.09 },
  build(k, p, rng) {
    const { width: w, depth: d, rise: y } = p, L = k.level, n = k.pick(rng.int(2, 3), 1);
    let x = -w / 2;
    for (let i = 0; i < n; i++) {
      const b = i === n - 1 ? w / 2 : x + (w / n) * rng.range(0.85, 1.15), c = mul(mix('#c4bba6', '#a8b07e', rng() < 0.35 ? 0.35 : 0.08), rng.range(0.94, 1.08)), j = () => (L ? 0 : rng.range(-0.02, 0.02)), e = L ? 0 : 0.045, g = L ? 0 : 0.012;
      const hi = y + j(), T = [[x + g + e, hi, d / 2 - e + j()], [b - g - e, hi + j(), d / 2 - e + j()], [b - g, hi, -d / 2], [x + g, hi, -d / 2]], F = [[x + g, hi - e - 0.005, d / 2 + j()], [b - g, hi - e - 0.005, d / 2 + j()]];
      k.face(STONE, T, [mul(c, 1.1), mul(c, 1.1), mul(c, 0.96), mul(c, 0.96)]);
      if (!L) k.face(STONE, [F[0], F[1], T[1], T[0]], mul(c, 1.2));
      const top = L ? [T[0], T[1]] : F;
      k.face(STONE, [[top[0][0], -0.4, top[0][2]], [top[1][0], -0.4, top[1][2]], top[1], top[0]], [mul(c, 0.55), mul(c, 0.55), mul(c, 0.86), mul(c, 0.86)]);
      if (!i) k.face(STONE, [[-w / 2, -0.4, -d / 2], [-w / 2, -0.4, d / 2], [-w / 2, hi - 0.03, d / 2], [-w / 2, hi, -d / 2]], mul(c, 0.72));
      if (i === n - 1) k.face(STONE, [[w / 2, -0.4, d / 2], [w / 2, -0.4, -d / 2], [w / 2, hi, -d / 2], [w / 2, hi - 0.03, d / 2]], mul(c, 0.72));
      x = b;
    }
  },
});

/** Height of the arched deck over its ends at z (m from the middle): BRIDGE and DECKS in src/game/data/places.js. */
export const bridgeDeck = (z, length, rise) => rise * (1 - clamp(Math.abs(z) / (length / 2)) ** 2);

define('town.bridge', {
  description: 'Stone arch bridge along Z (length 17 m, 3.2 m between the parapets, deck rising 1.6 m in the middle above its ends at y = 0 as a parabola): slab deck, ring of arch stones, low parapets with carved posts, moss. Foundations reach 5 m down.',
  radius: 5, params: { length: 17, w: 3.2, rise: 1.6 },
  build(k, p, rng) {
    const { length: len, w, rise } = p, L = k.level, n = k.pick(26, 12, 6), half = w / 2, out = half + 0.36, Y = (z) => bridgeDeck(z, len, rise), stones = ['#c9c1ae', '#b7b09f', '#d5cdb9', '#a9ab93'];
    const span = len * 0.32, crown = rise - 0.62, spring = -3.4, A = (t) => [Math.cos(t) * span, spring + Math.sin(t) * (crown - spring)]; // the opening: [z, y]
    const under = (z) => (Math.abs(z) >= span ? -5 : spring + Math.sqrt(1 - (z / span) ** 2) * (crown - spring));
    for (let i = 0; i < n; i++) {
      const z0 = lerp(-len / 2, len / 2, i / n), z1 = lerp(-len / 2, len / 2, (i + 1) / n), m = L ? 1 : 3;
      for (let j = 0; j < m; j++) { // deck slabs, broken joints
        const o = i % 2 ? 0.16 : -0.12, cut = (q) => (q === 0 ? -half : q === m ? half : lerp(-half, half, q / m) + o), x0 = cut(j), x1 = cut(j + 1), c = mul(rng.pick(['#d3cab6', '#c6beaa', '#dcd4c1']), rng.range(0.95, 1.05)), g = L ? 0 : 0.012;
        k.face(STONE, [[x0 + g, Y(z1), z1 - g], [x1 - g, Y(z1), z1 - g], [x1 - g, Y(z0), z0 + g], [x0 + g, Y(z0), z0 + g]], c);
        if (!L && j === 0) k.face(STONE, [[-half, Y(z1) - 0.012, z1], [half, Y(z1) - 0.012, z1], [half, Y(z0) - 0.012, z0], [-half, Y(z0) - 0.012, z0]], mul('#7f8463', 0.9));
      }
      for (const s of [-1, 1]) { // side wall between arch and deck, soffit
        const x = s * out, f = [[x, under(z0), z0], [x, under(z1), z1], [x, Y(z1) + 0.02, z1], [x, Y(z0) + 0.02, z0]], c = mul(rng.pick(stones), rng.range(0.95, 1.05)), lo = mul(mix(c, '#7f8a5f', 0.35), 0.72);
        k.face(STONE, s > 0 ? [...f].reverse() : f, s > 0 ? [c, c, lo, lo] : [lo, lo, c, c]);
      }
    }
    const a = k.pick(17, 9, 5);
    for (let i = 0; i < a; i++) {
      const t0 = (i / a) * Math.PI, t1 = ((i + 1) / a) * Math.PI, [z0, y0] = A(t0), [z1, y1] = A(t1), c = mul(rng.pick(stones), rng.range(0.95, 1.1)), th = 0.5;
      k.face(STONE, [[-out, y0, z0], [-out, y1, z1], [out, y1, z1], [out, y0, z0]], mul(c, 0.6)); // soffit
      if (L > 1) continue;
      const O = (t) => [Math.cos(t) * (span + th), spring + Math.sin(t) * (crown - spring + th * 0.94)], [Z0, Y0] = O(t0), [Z1, Y1] = O(t1);
      for (const s of [-1, 1]) { const x = s * (out + 0.06), f = [[x, y0, z0], [x, Y0, Z0], [x, Y1, Z1], [x, y1, z1]]; k.face(STONE, s > 0 ? [...f].reverse() : f, mul(c, 1.08)); }
    }
    for (const s of [-1, 1]) { // parapets: posts and slabs
      const m = k.pick(8, 8, 2), x = s * (half + 0.18);
      for (let i = 0; i < m; i++) {
        const z0 = lerp(-len / 2, len / 2, i / m), z1 = lerp(-len / 2, len / 2, (i + 1) / m), q = 0.1, P = (d, v, z) => [x + d, Y(z) + v, z], c = mul(rng.pick(['#d8cfbb', '#cbc3b0']), rng.range(0.96, 1.05));
        k.face(STONE, [P(-q * 1.8, -0.25, z1), P(-q, 0.62, z1), P(-q, 0.62, z0), P(-q * 1.8, -0.25, z0)].reverse(), mul(c, 0.94)); k.face(STONE, [P(q * 1.8, -0.25, z1), P(q * 1.8, -0.25, z0), P(q, 0.62, z0), P(q, 0.62, z1)], mul(c, 0.94));
        k.face(STONE, [P(-q, 0.62, z1), P(q, 0.62, z1), P(q, 0.62, z0), P(-q, 0.62, z0)], mul(c, 1.12));
        if (!L) for (const d of [-1, 1]) { const u0 = lerp(z0, z1, 0.2), u1 = lerp(z0, z1, 0.8), f = [P(d * (q + 0.045), 0.18, u1), P(d * (q + 0.045), 0.18, u0), P(d * (q + 0.02), 0.5, u0), P(d * (q + 0.02), 0.5, u1)]; k.face(STONE, d > 0 ? f : f.reverse(), mul(c, 0.8)); }
      }
      if (L < 2) for (let i = 0; i <= m; i++) { const z = lerp(-len / 2 + 0.1, len / 2 - 0.1, i / m); k.box(STONE, [x, Y(z) + 0.3, z], [0.3, 1.1, 0.3], '#d8cfbb', { faces: 'xXYzZ' }); if (!L) k.at([x, Y(z) + 0.85, z], {}, () => k.turn(STONE, [[0.09, 0], [0.16, 0.09], [0.15, 0.2], [0.05, 0.3]], 7, '#e0d8c5')); }
    }
    if (!L) for (let i = 0; i < 14; i++) { const t = rng.range(0.15, 0.85) * Math.PI, s = rng.pick([-1, 1]); k.cobble(LEAF, [s * (out + 0.1), spring + Math.sin(t) * (crown - spring + 0.55), Math.cos(t) * (span + 0.6)], [0.18, 0.3, 0.55], rng.pick(['#7fa552', '#6b9447', '#8fb463']), { sides: 5, simple: true }); }
  },
});

define('town.roadBridge', {
  description: 'Road bridge along Z (length 18 m, 8 m wide): flat concrete deck with its top at y = 0 (the road layer lays the asphalt over it), kerbs, teal railings with cream posts, two piers and abutments reaching 5 m down.',
  radius: 9, params: { length: 18, w: 8 },
  build(k, p) {
    const { length: len, w } = p, L = k.level, h = w / 2, c = CONCRETE;
    k.box(PAINT, [0, -0.45, 0], [w, 0.86, len], c, { faces: 'xXy', vary: 0.02, tone: [1, 0.86] });
    k.face(PAINT, [[-h, -0.02, len / 2], [h, -0.02, len / 2], [h, -0.02, -len / 2], [-h, -0.02, -len / 2]], mul(c, 1));
    for (const s of [-1, 1]) {
      k.box(PAINT, [0, -2.9, s * (len / 2 - 0.5)], [w + 0.6, 5, 1.4], mul(c, 0.94), { faces: 'xXzZ' });
      k.box(PAINT, [0, -3, s * len * 0.17], [w * 0.8, 4.4, 0.8], mul(c, 0.9), { faces: 'xXzZ' });
      k.box(PAINT, [s * (h - 0.22), 0.06, 0], [0.44, 0.26, len], '#efe7d6', { faces: 'xXYzZ' });
      const n = k.pick(8, 8, 2), x = s * (h - 0.2);
      if (L < 2) for (let i = 0; i <= n; i++) { const z = lerp(-len / 2 + 0.2, len / 2 - 0.2, i / n); k.box(PAINT, [x, 0.6, z], [0.24, 1.0, 0.24], '#fbf5e6', { faces: 'xXYzZ' }); }
      for (const y of k.pick([0.5, 0.92], [0.5, 0.92], [0.75])) k.beam(METAL, [x, y, -len / 2 + 0.2], [x, y, len / 2 - 0.2], 0.08, k.pick(0.1, 0.12, 0.45), { colors: ['#3f8a83', '#4a9a92'], end: null });
    }
  },
});

// ------------------------------------------------------------------ rest, markers, the story

define('town.pavilion', {
  description: 'Rest pavilion (4.4 m square, 4.6 m high), open towards +Z: four red posts, a grey tiled roof with lifted corners, benches with back rails on three sides, a stone table with a big tea urn and cups, a lantern. Its name board is in the sign layer.',
  radius: 2.6, params: { size: 4.4 },
  signs: (p) => [{ id: 'plaque-rest', at: [0, 2.72, p.size / 2 - 0.14], w: 1.7, h: 0.5, glow: 0.4 }],
  anchors: () => ({ glow: [[0, 2.25, 0, 1.6, 1]] }),
  steam: () => [{ at: [-0.95, 1.42, -0.9], height: 0.9, width: 0.06, strength: 0.28 }],
  build(k, p, rng) {
    const s = p.size / 2, L = k.level, e = s - 0.3, red = ['#a8452f', '#cf6243'];
    k.box(STONE, [0, -0.17, 0], [p.size, 0.42, p.size], '#c9c1ae', { faces: 'xXYzZ', vary: 0.02 });
    for (const x of [-e, e]) for (const z of [-e, e]) { k.rod(WOOD, [[x, 0, z], [x, 2.85, z]], 0.13, 0.12, { sides: k.pick(8, 6, 4), colors: red, caps: [false, false] }); if (L < 2) k.turn(STONE, [[0.01, 0]].concat([[0.24, 0.03], [0.25, 0.12], [0.16, 0.24]]).slice(1), k.pick(8, 5), '#dcd4c2', { cap: false }); }
    if (L < 2) for (const q of [-e, e]) { for (const y of [2.42, 2.78]) { k.beam(WOOD, [-e - 0.2, y, q], [e + 0.2, y, q], 0.12, y > 2.5 ? 0.2 : 0.12, { colors: red }); k.beam(WOOD, [q, y, -e - 0.2], [q, y, e + 0.2], 0.12, y > 2.5 ? 0.2 : 0.12, { colors: red }); } }
    k.box(WOOD, [0, 2.72, s - 0.2], [1.86, 0.62, 0.08], '#3b2a22', { faces: 'xXyYzZ' });
    // Pyramid roof: each side a sheet with a hanging slope and lifted corners.
    const R = s + 0.85, top = 4.35, eave = 2.9, n = k.pick(8, 4, 2), m = k.pick(4, 2, 1), dark = col(SLATE[0]), pale = col(SLATE[1]);
    const P = (u, t, up = 0) => [u * R * (1 - t * 0.95), lerp(eave, top, t ** 1.25) + 0.4 * u * u * (1 - t) ** 2 + up, R * (1 - t * 0.95)];
    for (let q = 0; q < 4; q++) k.at([0, 0, 0], { ry: (q * Math.PI) / 2 }, () => {
      for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const u0 = (i / n) * 2 - 1, u1 = ((i + 1) / n) * 2 - 1, t0 = j / m, t1 = (j + 1) / m, c = mix(dark, pale, (L ? 0.5 : 0.25) + rng.range(0, 0.15)); k.face(CLAY, [P(u0, t0), P(u1, t0), P(u1, t1), P(u0, t1)], [mul(c, 1.08), mul(c, 1.08), mul(c, 0.88), mul(c, 0.88)]); }
      if (L > 1) return;
      const N = k.pick(13, 6);
      for (let i = 0; i <= N; i++) { const u = lerp(-0.96, 0.96, i / N), r = 0.028, h = 0.075, c = mix(dark, pale, 0.6 + rng.range(-0.15, 0.2)), t1 = 0.94; k.face(CLAY, [P(u - r, 0, 0.005), P(u, 0, h), P(u, t1, h), P(u - r, t1, 0.005)], mul(c, 1.06)); k.face(CLAY, [P(u, 0, h), P(u + r, 0, 0.005), P(u + r, t1, 0.005), P(u, t1, h)], mul(c, 0.9)); }
      for (let i = 0; i < n; i++) { const u0 = (i / n) * 2 - 1, u1 = ((i + 1) / n) * 2 - 1; k.face(CLAY, [P(u0, 0, -0.14), P(u1, 0, -0.14), P(u1, 0), P(u0, 0)], mul(dark, 0.75)); k.face(WOOD, [P(u1, 0, -0.14), P(u0, 0, -0.14), P(u0, 0.92, -0.16), P(u1, 0.92, -0.16)], mul('#a8704a', 0.75)); }
      const h = k.pick(7, 3); // hip
      for (let i = 0; i < h; i++) { const a = P(1, i / h, 0.05), b = P(1, (i + 1) / h, 0.05); k.beam(CLAY, i ? a : [a[0] + 0.1, a[1] + 0.1, a[2] + 0.1], b, 0.15, 0.16, { colors: [mul(dark, 0.9), dark], end: i ? null : dark }); }
    });
    k.at([0, top, 0], {}, () => k.turn(CLAY, [[0.2, -0.1], [0.24, 0.1], [0.12, 0.2], [0.21, 0.36], [0.08, 0.55], [0, 0.72]], k.pick(9, 6, 4), (i) => mul(i > 2 ? '#c9604a' : SLATE[0], 1), { cap: false }));
    // Benches on three sides with a leaning rail.
    const seat = mul('#dba868', 1);
    for (const [ry, w] of [[0, e * 2 - 0.3], [Math.PI / 2, e * 2 - 0.3], [-Math.PI / 2, e * 2 - 0.3]]) k.at([0, 0, 0], { ry }, () => {
      k.box(WOOD, [0, 0.45, -e + 0.16], [w, 0.08, 0.44], seat, { faces: 'xXyYzZ' });
      if (L > 1) return;
      for (const x of [-w / 2 + 0.2, 0, w / 2 - 0.2]) k.box(WOOD, [x, 0.22, -e + 0.16], [0.1, 0.4, 0.34], red[0], { faces: 'xXzZ' });
      k.beam(WOOD, [-w / 2, 0.98, -e - 0.14], [w / 2, 0.98, -e - 0.14], 0.09, 0.08, { colors: red }); if (!L) for (let i = 0; i <= 9; i++) { const x = lerp(-w / 2 + 0.08, w / 2 - 0.08, i / 9); k.beam(WOOD, [x, 0.48, -e - 0.02], [x, 0.96, -e - 0.13], 0.045, 0.045, { colors: red, end: null }); }
    });
    if (L < 2) { // the tea urn on its table, cups
      k.at([-0.95, 0, -0.9], {}, () => { k.turn(STONE, [[0.24, 0], [0.16, 0.12], [0.18, 0.66], [0.42, 0.7], [0.42, 0.78]], k.pick(9, 6), '#d2cab7'); k.at([0, 0.78, -0.02], {}, () => { k.turn(METAL, [[0.17, 0], [0.24, 0.1], [0.24, 0.42], [0.15, 0.55], [0.17, 0.58], [0.05, 0.68], [0.05, 0.74]], k.pick(10, 6), (i, j) => mul('#d79b4c', [0.8, 1, 1.1, 1.05, 1.25, 1.1, 0.9][i] * (j % 3 ? 0.97 : 1.12))); if (!L) k.beam(METAL, [0, 0.14, 0.22], [0, 0.1, 0.36], 0.05, 0.05, { colors: ['#a9762f', '#c98f3f'] }); }); if (!L) for (const [x, z] of [[0.28, 0.16], [-0.29, 0.14], [0.05, 0.33]]) k.at([x, 0.78, z], {}, () => k.turn(CLAY, [[0.04, 0], [0.065, 0.09]], 7, '#fdf9ee')); });
      lantern(k, [0, 2.75, 0], 0.24, '#f0c06a');
    }
  },
});

define('town.tub', {
  description: 'Steaming wooden foot tub (1.3 m across, 0.5 m high) with brass hoops, warm water, floating petals, a folded towel on the rim: tired yaoguai climb in.',
  radius: 0.75, params: { radius: 0.62 },
  steam: () => [{ at: [0.1, 0.45, 0], height: 1.25, width: 0.14, strength: 0.26 }, { at: [-0.2, 0.45, 0.1], height: 1.0, width: 0.12, strength: 0.22 }],
  build(k, p, rng) {
    const R = p.radius, L = k.level, n = k.pick(16, 10, 7);
    k.turn(WOOD, [[R * 0.88, -0.05], [R * 1.03, 0.5], [R * 0.94, 0.5], [R * 0.9, 0.36]], n, (i, j) => mul('#cf9558', [0.75, 1.05, 1.18, 0.7][i] * (j % 2 ? 0.92 : 1.06)), { cap: false, smooth: false });
    k.face(CLAY, Array.from({ length: n }, (_, i) => [Math.cos((-i / n) * TAU) * R * 0.92, 0.38, Math.sin((-i / n) * TAU) * R * 0.92]), mul('#8fd0c8', 1));
    if (L > 1) return;
    for (const y of [0.12, 0.38]) k.turn(METAL, [[R * lerp(0.88, 1.03, (y + 0.05) / 0.55) + 0.012, y], [R * lerp(0.88, 1.03, (y + 0.1) / 0.55) + 0.014, y + 0.05]], n, '#d9a544', { cap: false });
    if (!L) { for (let i = 0; i < 9; i++) { const a = rng() * TAU, r = rng() * R * 0.7; k.cobble(CLAY, [Math.cos(a) * r, 0.375, Math.sin(a) * r], [0.09, 0.02, 0.07], rng.pick(['#f3a7b8', '#fff2c9', '#f7c5cf']), { sides: 5, simple: true }); } k.at([R * 0.98, 0.52, 0.05], { ry: 0.2 }, () => { k.box(CLOTH, [0, 0.02, 0], [0.2, 0.05, 0.34], '#ffffff', { faces: 'xXYzZ' }); k.box(CLOTH, [0.1, -0.12, 0], [0.03, 0.3, 0.34], '#fdf6e4', { faces: 'xXzZ' }); }); }
  },
});

define('town.marker', {
  description: 'Stone marker at the edge of town (1.15 m high, front +Z): a squat, round-shouldered stone with a carved sleepy smile and round cheeks, moss on its head, a red ribbon with a bell. Wild yaoguai stop here.',
  radius: 0.5, params: { ribbon: '#e2452f' },
  build(k, p, rng) {
    const L = k.level, n = k.pick(14, 9, 6), H = 1.12, prof = [[0.34, -0.3], [0.4, 0.05], [0.415, 0.4], [0.39, 0.72], [0.31, 0.95], [0.16, 1.08], [0, H]], grey = '#c9c2b2', depth = 0.8;
    const R = (y) => { for (let i = 1; i < prof.length; i++) if (y <= prof[i][1]) return lerp(prof[i - 1][0], prof[i][0], (y - prof[i - 1][1]) / (prof[i][1] - prof[i - 1][1])); return 0; };
    const P = (a, y, o = 0) => [Math.sin(a) * (R(y) + o), y, Math.cos(a) * (R(y) + o) * depth]; // on the stone, a from the front
    for (let i = 0; i + 1 < prof.length; i++) for (let j = 0; j < n; j++) {
      const a0 = (j / n) * TAU, a1 = ((j + 1) / n) * TAU, y0 = prof[i][1], y1 = prof[i + 1][1], moss = i > 3 ? 0.55 : i === 0 ? 0.3 : 0.04, c = (q) => mul(mix(grey, '#86a050', clamp(moss + rng.range(-0.2, 0.2))), (i < 1 ? 0.8 : 1) * q * rng.range(0.96, 1.05));
      const f = i === prof.length - 2 ? [P(a0, y0), P(a1, y0), [0, H, 0]] : [P(a0, y0), P(a1, y0), P(a1, y1), P(a0, y1)];
      k.face(STONE, f, f.map((_, q) => c(q < 2 ? 0.96 : 1.04)));
    }
    k.turn(STONE, [[0.62, -0.3], [0.6, 0.02], [0.46, 0.1]], k.pick(10, 7, 5), '#b3ac9b', { cap: false, wobble: L ? 0 : 0.05 });
    if (L > 1) return;
    // Face: eyes closed in two arcs, a wide smile, cheeks - carved, so dark strokes a finger deep.
    const ink = mul('#5d5648', 1), stroke = (pts, w) => { for (let i = 0; i + 1 < pts.length; i++) { const [a, y] = pts[i], [b, v] = pts[i + 1], l = Math.hypot((b - a) * 0.4, v - y), nx = (-(v - y) / l) * w / 0.4 / 2, ny = (((b - a) * 0.4) / l) * w / 2; k.face(PAINT, [P(a - nx, y - ny, 0.012), P(b - nx, v - ny, 0.012), P(b + nx, v + ny, 0.012), P(a + nx, y + ny, 0.012)], ink); } };
    const m = k.pick(6, 3), arc = (c, y, w, h) => Array.from({ length: m + 1 }, (_, i) => { const t = (i / m) * 2 - 1; return [c + t * w, y + h * (1 - t * t)]; });
    for (const s of [-1, 1]) { stroke(arc(s * 0.38, 0.62, 0.17, 0.065), 0.034); const a = s * 0.66; k.face(PAINT, Array.from({ length: 8 }, (_, i) => P(a + (Math.cos((i / 8) * TAU) * 0.06) / 0.4, 0.52 + Math.sin((i / 8) * TAU) * 0.05, 0.01)), mul('#e59a80', 1)); }
    stroke(arc(0, 0.5, 0.24, -0.08), 0.034);
    // Ribbon with a bell.
    const N = k.pick(14, 8);
    for (let j = 0; j < N; j++) { const a0 = (j / N) * TAU, a1 = ((j + 1) / N) * TAU; k.face(CLOTH, [P(a0, 0.24, 0.025), P(a1, 0.24, 0.025), P(a1, 0.33, 0.03), P(a0, 0.33, 0.03)], mul(p.ribbon, 1 + (j % 2) * 0.08)); }
    if (!L) { const b = P(0, 0.25, 0.09); k.cobble(METAL, [b[0], b[1] - 0.07, b[2]], [0.13, 0.13, 0.13], '#f2c247', { sides: 7 }); for (const s of [-1, 1]) k.face(CLOTH, [[s * 0.03, 0.29, b[2] - 0.05], [s * 0.2, 0.22, b[2] - 0.05], [s * 0.2, 0.37, b[2] - 0.06]].sort((a, q) => (s > 0 ? 0 : 0)), mul(p.ribbon, 1.1)); }
  },
});

define('town.repeller', {
  description: 'The repeller in the bamboo (2.6 m high, front +Z): a plain grey box on a steel pole with a loudspeaker horn, an aerial, a coil of cable and a blinking red lamp; a paper note (sign layer).',
  radius: 0.4, params: {},
  signs: () => [{ id: 'note-repeller', at: [0, 1.28, 0.21], w: 0.32, h: 0.24, glow: 0 }],
  build(k) {
    const L = k.level;
    k.rod(METAL, [[0, -0.4, 0], [0, 2.1, 0]], 0.05, 0.05, { sides: 6, colors: ['#8d999c', '#b9c3c4'] });
    k.box(PAINT, [0, 0.02, 0], [0.5, 0.24, 0.5], '#cbc3b2', { faces: 'xXYzZ', top: 0.85 });
    k.box(METAL, [0, 1.4, 0.06], [0.54, 0.74, 0.28], '#aab4b6', { faces: 'xXyYzZ' });
    if (L < 2) { k.box(METAL, [0, 1.8, 0.08], [0.64, 0.05, 0.4], '#8b979a', { faces: 'xXyYzZ' }); }
    k.at([0, 2.12, 0.02], { rx: Math.PI / 2 - 0.12 }, () => k.turn(METAL, [[0.06, -0.16], [0.09, 0.04], [0.16, 0.2], [0.3, 0.36], [0.31, 0.39], [0.1, 0.14]], k.pick(12, 8, 5), (i, j) => mul('#e6e9e4', [0.7, 0.9, 1, 1.05, 1.1, 0.45][i] * (j % 2 ? 0.96 : 1.03)), { cap: false }));
    k.cobble(GLOW, [0.19, 1.86, 0.1], [0.11, 0.12, 0.11], '#e23a2a', { sides: 6, simple: L > 0 });
    if (L) return;
    k.beam(METAL, [-0.2, 1.8, 0], [-0.2, 2.62, -0.02], 0.018, 0.018, { colors: ['#4c5558', '#4c5558'] });
    for (let i = 0; i < 4; i++) k.box(METAL, [0, 1.52 + i * 0.05, 0.203], [0.34, 0.022, 0.01], '#6d797c', { faces: 'Z' });
    for (const [x, c] of [[-0.16, '#5fae57'], [-0.06, '#f2c247']]) k.box(GLOW, [x, 1.12, 0.203], [0.05, 0.05, 0.015], c, { faces: 'xXYZ' });
    k.rod(PAINT, [[0.2, 1.05, 0], [0.3, 0.6, 0.06], [0.22, 0.16, 0.12], [0.5, 0.03, 0.3], [0.9, 0.0, 0.1]], 0.018, 0.018, { sides: 4, colors: ['#3b3f42', '#3b3f42'], caps: [false, false] });
  },
});

define('town.tealeaf', {
  description: 'Row of tea bushes (length 3 m along X, 1 m wide, 0.8 m high): a clipped round hedge with fresh light shoots on top. Rows follow the contour lines.',
  radius: 1, params: { length: 3 },
  build(k, p, rng) {
    const w = p.length, L = k.level, nu = k.pick(6, 4, 2), prof = k.pick([[0.42, 0], [0.54, 0.34], [0.42, 0.66], [0.14, 0.8], [-0.14, 0.8], [-0.42, 0.66], [-0.54, 0.34], [-0.42, 0]], [[0.46, 0], [0.5, 0.4], [0.26, 0.78], [-0.26, 0.78], [-0.5, 0.4], [-0.46, 0]], [[0.5, 0], [0.34, 0.74], [-0.34, 0.74], [-0.5, 0]]);
    const shade = (v) => mix('#2f6b34', '#8cc04c', v), rows = Array.from({ length: nu + 1 }, (_, i) => { const x = lerp(-w / 2, w / 2, i / nu), end = i === 0 || i === nu ? 0.62 : 1; return prof.map(([z, y]) => { const j = L ? 0 : rng.range(-0.05, 0.05); return [[x + j * (end < 1 ? 0 : 1), y * end + (y ? j : 0) - (y ? 0 : 0.15), z * end + j], mul(shade(clamp(y / 0.8 + rng.range(-0.14, 0.14))), 1)]; }); });
    for (let i = 0; i < nu; i++) for (let j = 0; j + 1 < prof.length; j++) { const f = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]]; k.face({ ...LEAF, wind: 0.3 }, f.map((q) => q[0]), f.map((q) => q[1])); }
    if (L > 1) return;
    for (const i of [0, nu]) { const f = rows[i].map((q) => q[0]); k.face(LEAF, i ? f : [...f].reverse(), mul('#4a8a3c', 0.9)); }
    if (!L) for (let i = 0; i < 6; i++) k.cobble(LEAF, [lerp(-w / 2 + 0.4, w / 2 - 0.4, (i + rng()) / 6), 0.68, rng.range(-0.24, 0.24)], [0.46, 0.18, 0.4], rng.pick(['#a4d05a', '#93c652', '#b7dc72']), { sides: 5, simple: true });
  },
});

