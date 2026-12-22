// Traces of people: a village kit in one building style (village-house.js) with everything that stands around the
// houses - windmill, well, market stall, hay, carts, beds, fences, washing in the wind, lanterns, a jetty and a boat.
//
// These assets are drawn by the settlement layer (world/settleLayer.js), which merges all of them into one draw,
// turns the sails, rocks the boats and lights the windows at night; `settle: true` sends an asset there. The
// recipes map.hamlet() and map.farm() arrange them (world/Settle.js). Models rebuild themselves with simpler
// parts for the farther detail levels: every builder takes (params, rng, level).
import { TAU, lerp, rng as makeRng } from '../modeler/math.js';
import { defineAsset } from './registry.js';
import { HOUSE_PARAMS, building, houseAnchors, lantern } from './village-house.js';
import { CLAY, CLOTH, CUT, GLASS, Kit, LEAF, PLANK, PLASTER, ROPE, ROUND, STONE, STONES, STRAW, THATCH, TIMBER, WOOD, col, mix, mul, patches } from './village-kit.js';

const WHEAT = { ...LEAF, detail: 'none' };
const STALKS = { ...THATCH, side: 'double' };

/** Define an asset from build(kit, params, rng): one builder for all detail levels. */
function define(name, { build, ...def }) {
  const make = (p, rng, level) => { const k = new Kit(rng, level); build(k, p, rng); return k.done(); };
  defineRaw(name, make, def);
}
function defineRaw(name, make, def) {
  defineAsset(name, {
    settle: true, ...def,
    lod: { levels: [1, 2].map((level) => (_, p, __, ctx) => make(p, makeRng(`${name}:${ctx.seed}`), level)) },
    build: (p, rng) => make(p, rng, 0),
  });
}

// ------------------------------------------------------------------ buildings

/** What the smoke layer (world/smoke.js) adds to a house: { smoke: [x, y, z] | null, glow: [[x, y, z, radius, strength]] }. */
const houseAir = (p) => { const a = houseAnchors(p); return { smoke: a.smoke, glow: p.chimney ? [[...a.lamp, 1.3]] : [] }; };

defineRaw('village.cottage', building, {
  description: 'Thatched cottage (~6.4 x 4.8 m, 7 m high), door towards +Z: rough stone foot, crooked timber frame with lime plaster, steep sagging roof that swells over a round-topped door, crossed gable boards, stone chimney (chimney: 1 | -1 | 0), shutters and flower boxes, windows and door lamp glowing at night. leanTo: 1 | -1 adds a shed with firewood.',
  radius: 3.6, params: HOUSE_PARAMS, anchors: houseAir,
});
defineRaw('village.barn', building, {
  description: 'Thatched barn (~8 x 6.2 m, 8 m high) with walls of upright boards, a wide round-topped double door towards +Z and loft hatches with a hoist beam in the gables.',
  radius: 4.4,
  params: { ...HOUSE_PARAMS, width: 8, depth: 6.2, wall: 2.75, pitch: 1.3, walls: 'boards', door: 2.1, doorX: 0, double: 1, chimney: 0, windows: 0, hoist: 1, paint: '#7d4b36' },
});
defineRaw('village.shed', building, {
  description: 'Small thatched shed (~3.4 x 2.8 m, 4.6 m high) of upright boards with a round-topped door towards +Z.',
  radius: 1.9,
  params: { ...HOUSE_PARAMS, width: 3.4, depth: 2.8, wall: 2.15, pitch: 1.3, walls: 'boards', door: 0.95, doorX: 0, chimney: 0, windows: 0, paint: '#5d6b4a' },
});

/** Cone of thatch in ragged courses: rings from the eave (radius R, height y0) to the tip. */
function thatchCone(k, R, y0, H, { sides = 14, courses = 3, thatch = HOUSE_PARAMS.thatch, moss = '#6f8440', mossAmount = 0.4, bow = 0.3, thick = 0.2 } = {}) {
  const { rng } = k, n = k.pick(sides, Math.ceil(sides * 0.6), 6), c = k.pick(courses, 1, 1), mossy = patches(rng, 1.2, 0.5 - mossAmount, 0.3);
  const at = (s) => [R * s, y0 + H * (1 - s - bow * s * (1 - s))], prof = [], shade = [];
  const add = (r, y, sh) => { prof.push([r, y]); shade.push(sh); };
  add(R * 0.8, y0 - thick * 0.4, 0.4); add(R * 0.97, y0 - thick, 0.45); add(R * 1.0, y0 - thick * 0.45, 0.75);
  for (let i = c; i >= 1; i--) {
    const [r, y] = at(i / c);
    add(r + 0.05, y + 0.06, 1.12);
    if (i > 1) { const q = at((i - 1) / c + 0.012); add(q[0], q[1], 0.62); }
  }
  add(R * 0.07, y0 + H, 1); add(0, y0 + H + 0.06, 1);
  const streak = Array.from({ length: n }, () => rng.range(0.15, 0.85));
  k.turn(ROUND, prof, n, (i, j, y) => mix(mix(thatch[0], thatch[1], streak[j] ?? 0.5), moss, mossy(j * 1.7, y, 0) * 0.8).multiplyScalar(shade[i]), { cap: false, wobble: k.level ? 0 : 0.02 });
}

define('village.windmill', {
  description: 'Small windmill (~10 m, sails 9 m across) facing +Z: a tapering tower of rough stone and timbered plaster under a leaning thatched cap, with six leaf-shaped cloth sails that turn slowly; lit windows at night. sails: speed in radians per second.',
  radius: 3.2,
  params: { height: 8, radius: 2.3, speed: 0.55, cloth: ['#e6d8b6', '#b4583d'], plaster: '#e6d6b4', timber: TIMBER, paint: '#4f7a76' },
  build(k, p, rng) {
    const H = p.height, R = p.radius, n = 10, L = k.level, foot = H * 0.36, rad = (y) => R * lerp(1.12, 0.66, Math.max(0, y) / H);
    const wall = (j, m) => (u, v, d) => { const a = ((j + u) / m) * TAU - Math.PI / m, r = rad(v) + d; return [Math.sin(a) * r, v, Math.cos(a) * r]; };
    const N = k.pick(n, n, 6);
    for (let j = 0; j < N; j++) k.laid(wall(j, N), 0, 1, -0.7, foot, { size: k.pick(0.55, 0.62), rows: k.pick(6, 1), proud: 0.09, moss: 0.25 });
    if (!L) k.turn(STONE, [[rad(0) + 0.03, -0.7], [rad(0) + 0.03, 0], [rad(foot) + 0.03, foot]], n, mul('#8d8268', 0.75), { smooth: false, cap: false, phase: Math.PI / 2 + Math.PI / n });
    const worn = patches(rng, 1.3, 0.1, 0.3), top = H - 0.1;
    k.turn(PLASTER, [[rad(foot), foot], ...(L < 2 ? [[rad(lerp(foot, top, 0.5)), lerp(foot, top, 0.5)]] : []), [rad(top), top]], N, (i, j, y) => mix(p.plaster, '#b79f78', worn(j * 1.3, y, 0) * 0.5).multiplyScalar(i ? (i > 1 ? 0.8 : 1) : 0.85), { cap: false, smooth: false, phase: Math.PI / 2 + Math.PI / N });
    k.turn(STONE, [[rad(foot) + 0.12, foot - 0.02], [rad(foot) - 0.05, foot + 0.08]], N, mul(STONES[1], 1), { smooth: false, cap: false, phase: Math.PI / 2 + Math.PI / N });
    if (L < 2) {
      for (let j = 0; j < n; j++) {
        const f = wall(j, n), o = { colors: p.timber, chamfer: 0.02, end: null };
        k.beam(WOOD, f(0, foot, 0.03), f(0, top, 0.03), 0.17, 0.12, o);
        for (const v of [foot + 0.12, lerp(foot, top, 0.52), top - 0.1]) k.beam(WOOD, f(0, v, 0.02), f(1, v, 0.02), 0.1, 0.15, { ...o, chamfer: 0 });
        if (!L && j % 2) k.beam(WOOD, f(0.06, foot + 0.2, 0.02), f(0.94, lerp(foot, top, 0.48), 0.02), 0.12, 0.09, { ...o, chamfer: 0 });
      }
    }
    // Door and round lights, one above the other, turned a little so each shows beside the sails.
    const pane = (ang, y, w, h) => k.at([0, 0, 0], { ry: ang }, () => {
      const z = rad(y) * Math.cos(Math.PI / n) + 0.06, m = k.pick(8, 6, 4), pts = (r, dz) => Array.from({ length: m }, (_, i) => { const a = (i / m) * TAU + Math.PI / m; return [Math.cos(a) * w * r, y + Math.sin(a) * h * r, z + dz]; });
      const a = pts(1, 0.02), b = pts(1.32, 0.02), c = pts(1.25, 0.12), d = pts(1.0, 0.12);
      k.face(GLASS, a, mul('#6d8488', 0.8));
      if (L > 1) return;
      for (let i = 0; i < m; i++) { const j = (i + 1) % m, q = mul(p.timber[1], rng.range(0.85, 1.1)); k.face(WOOD, [d[i], c[i], c[j], d[j]].map((v) => v), mul(q, 1.1)); k.face(WOOD, [c[i], b[i], b[j], c[j]], mul(q, 0.75)); k.face(WOOD, [a[i], d[i], d[j], a[j]], mul(q, 0.6)); }
    });
    for (const [a, y] of [[0.0, H * 0.5], [Math.PI * 0.6, H * 0.46], [-Math.PI * 0.6, H * 0.7], [Math.PI, H * 0.6], [Math.PI * 0.4, H * 0.8]]) pane(a, y, 0.27, 0.34);
    k.at([0, 0, 0], { ry: 0 }, () => {
      const z = rad(1) * Math.cos(Math.PI / n), w = 0.5, h = 1.95, c = mul(p.paint, 1);
      const out = [[-w, 0], [w, 0], [w, h - 0.5], [w * 0.6, h - 0.12], [0, h], [-w * 0.6, h - 0.12], [-w, h - 0.5]];
      k.face(WOOD, out.map(([x, y]) => [x, y, z + 0.2]), mul(c, 0.35));
      if (L > 1) return;
      const nb = k.pick(5, 2), ty = (x) => h - 0.5 + 0.5 * Math.sqrt(Math.max(0, 1 - (x / w) ** 2));
      for (let i = 0; i < nb; i++) { const a = lerp(-w, w, i / nb) + 0.012, b = lerp(-w, w, (i + 1) / nb) - 0.012, q = mul(c, rng.range(0.82, 1.1)); k.face(WOOD, [[a, 0.03, z + 0.23], [b, 0.03, z + 0.23], [b, ty(b) - 0.02, z + 0.23], [a, ty(a) - 0.02, z + 0.23]], [mul(q, 0.8), mul(q, 0.8), q, q]); }
      const m = 7;
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.box(STONE, [s * (w + 0.12), i * 0.48 + 0.22, z + 0.12], [0.27, 0.47, 0.42], mul(mix(rng.pick(STONES), '#c9bda2', 0.4), rng.range(0.9, 1.1)), { jitter: 0.015, faces: 'xXYZ' });
      for (let i = 0; i < m; i++) { const a = Math.PI - ((i + 0.5) / m) * Math.PI; k.at([Math.cos(a) * (w + 0.1), h - 0.5 + Math.sin(a) * (0.5 + 0.1), z + 0.13], { rz: a - Math.PI / 2 }, () => k.box(STONE, [0, 0, 0], [0.27, 0.25, 0.42], mul(mix(rng.pick(STONES), '#c9bda2', 0.4), rng.range(0.9, 1.1)), { jitter: 0.012, faces: 'xXyYZ' })); }
      k.box(STONE, [0, -0.1, z + 0.5], [1.5, 0.34, 0.7], STONES[1], { jitter: 0.03, faces: 'xXYZ' });
    });
    k.turn(WOOD, [[rad(H) + 0.5, H - 0.22], [rad(H) - 0.1, H - 0.3]], N, mul(p.timber[0], 0.7), { smooth: false, cap: false }); // soffit
    thatchCone(k, rad(H) + 0.62, H - 0.12, H * 0.37, { courses: 3 });
    // Shaft and sails.
    const hub = [0, H + 0.42, rad(H) + 0.95], sail = { kind: 'spin', pivot: hub, axis: [0, 0, 1], speed: p.speed };
    k.beam(WOOD, [0, H + 0.42, 0.2], [0, H + 0.42, hub[2] - 0.05], 0.24, 0.24, { colors: p.timber, chamfer: 0.04 });
    const SW = { ...WOOD, move: sail }, SC = { ...CLOTH, wind: 0, move: sail }, len = 4.45;
    k.at(hub, {}, () => {
      k.at([0, 0, -0.12], { rx: Math.PI / 2 }, () => k.turn(SW, [[0.2, 0], [0.3, 0.08], [0.3, 0.26], [0.12, 0.42]], k.pick(8, 6, 4), mul(p.timber[1], 0.9), { smooth: false, bottom: true }));
      for (let i = 0; i < 6; i++) k.at([0, 0, 0], { rz: (i / 6) * TAU + 0.2 }, () => {
        if (L < 2) k.beam(SW, [0, 0.15, 0], [0, len, 0], 0.1, 0.08, { colors: PLANK, taper: 0.5 });
        const nv = k.pick(6, 3, 2), c = p.cloth[i % 2], w = (v) => 0.74 * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.09) ** 0.75) ** 0.8;
        // Each sail is a leaf: full on one side of the spar, narrow on the other, bellied by the wind.
        k.sheet(SC, k.pick(3, 2, 1), nv, (u, v) => {
          const x = (u - 0.3) * 1.35 * w(v), y = lerp(0.75, len - 0.05, v);
          return { p: [x, y, 0.06 + 0.2 * Math.sin(u * Math.PI) * w(v) - x * 0.32], c: mul(c, (0.82 + 0.2 * v) * (L ? 1 : rng.range(0.93, 1.05)) * (u > 0.98 ? 0.8 : 1)) };
        });
      });
    });
  },
});

// ------------------------------------------------------------------ common place

define('village.well', {
  description: 'Village well (~1.7 m wide, 3 m high): a round kerb of rough stones, two posts with a windlass, bucket on a rope, under a small thatched roof.',
  radius: 1.1,
  params: { radius: 0.72, timber: TIMBER },
  build(k, p, rng) {
    const R = p.radius, n = k.pick(11, 7, 6), L = k.level;
    for (let r = 0; r < k.pick(2, 1, 1); r++) for (let i = 0; i < n; i++) {
      const a = ((i + r * 0.5) / n) * TAU, h = k.pick(0.42, 0.84, 0.84), w = (TAU * R) / n;
      k.at([Math.sin(a) * R, r * 0.42 - 0.08, Math.cos(a) * R], { ry: a }, () => {
        const c = mul(mix(rng.pick(STONES), '#7d8f4b', r ? 0 : rng.range(0, 0.4)), rng.range(0.88, 1.1));
        k.box(STONE, [0, h / 2, rng.range(-0.02, 0.02)], [w * 0.98, h, 0.32], c, { jitter: L ? 0 : 0.02, top: r ? 0.9 : 0.97, tone: [1.1, 0.72], faces: 'xXYzZ' });
      });
    }
    k.turn(STONE, [[0, 0.32]].concat([[R, 0.32]]).reverse(), 8, mul('#26343a', 1), { cap: false, smooth: false }); // dark water
    for (const s of [-1, 1]) k.beam(WOOD, [s * (R + 0.08), -0.3, 0], [s * (R + 0.04), 2.1, 0], 0.15, 0.15, { colors: p.timber, chamfer: 0.025 });
    k.rod(WOOD, [[-R - 0.1, 1.45, 0], [R + 0.3, 1.45, 0]], 0.075, 0.075, { sides: 7, colors: PLANK });
    if (L < 2) {
      k.rod(CLAY, [[-0.12, 1.45, 0], [0.12, 1.45, 0]], 0.115, 0.115, { sides: 7, colors: ROPE });
      k.beam(WOOD, [R + 0.3, 1.45, 0], [R + 0.3, 1.18, 0.1], 0.05, 0.05, { colors: PLANK });
      k.rod(CLAY, [[0, 1.4, 0.1], [0, 1.02, 0.1]], 0.014, 0.014, { sides: 3, colors: ROPE });
      k.at([0, 0.72, 0.1], {}, () => bucket(k, 0.15, 0.27));
    }
    // Roof: two steep slopes with a sag.
    const nu = k.pick(8, 4, 1);
    for (const s of [1, -1]) {
      const rows = k.pick([[0, 0], [0.55, 0.05], [0.53, 0], [1, 0.05]], [[0, 0], [1, 0.03]], [[0, 0], [1, 0]]), cs = Array.from({ length: nu + 1 }, () => rng.range(0.2, 0.9));
      const at = (u, t, o) => [(u * 2 - 1) * (R + 0.42), 2.92 - 0.1 * Math.sin(u * Math.PI) - t * 0.95 + 0.12 * t * t + o, s * t * 0.86];
      k.sheet(THATCH, nu, rows.length - 1, (u, v, i, j) => ({ p: at(u, rows[j][0], rows[j][1]), c: mul(mix(mix(HOUSE_PARAMS.thatch[0], HOUSE_PARAMS.thatch[1], cs[i]), '#6f8440', rng() * 0.4), j === 2 ? 0.6 : 1) }), { flip: s > 0 });
      k.sheet(THATCH, nu, 1, (u, v) => ({ p: at(u, v ? 0 : 1, v ? -0.14 : -0.12), c: mul(HOUSE_PARAMS.thatch[0], v ? 0.35 : 0.5) }), { flip: s > 0 });
      k.sheet(THATCH, nu, 1, (u, v) => ({ p: at(u, 1, v ? -0.12 : 0.05), c: mul(HOUSE_PARAMS.thatch[0], v ? 0.6 : 0.85) }), { flip: s > 0 });
      for (const e of [0, 1]) k.sheet(THATCH, 1, 1, (u, v) => ({ p: at(e, u, v ? -0.13 : 0.03), c: mul(HOUSE_PARAMS.thatch[1], v ? 0.55 : 0.8) }), { flip: (s > 0) === (e === 0) });
    }
  },
});

function bucket(k, r, h, { full = null } = {}) {
  k.turn(WOOD, [[r * 0.8, 0], [r, h], [r * 0.86, h], [r * 0.8, h * 0.7]], k.pick(8, 5), (i, j) => mul(PLANK[1], (j % 2 ? 0.82 : 1) * (i > 1 ? 0.5 : 1)), { smooth: false, cap: true });
  if (full) k.turn(CLAY, [[r * 0.86, h * 0.8], [0, h * 1.02]], k.pick(8, 5), full, { cap: false });
}

define('village.stall', {
  description: 'Market stall (~2.8 m wide, 2.5 m high) open towards +Z: a counter of planks with crates of vegetables, pots and loaves under a striped awning whose scalloped hem moves in the wind.',
  radius: 1.6,
  params: { width: 2.6, stripes: ['#b7523c', '#ead9b4'], timber: TIMBER },
  build(k, p, rng) {
    const W = p.width, L = k.level, zf = 0.62, zb = -0.62;
    for (const s of [-1, 1]) {
      k.beam(WOOD, [s * W / 2, -0.3, zf], [s * W / 2 + rng.range(-0.03, 0.03), 2.02, zf], 0.11, 0.11, { colors: p.timber, chamfer: 0.02 });
      k.beam(WOOD, [s * W / 2, -0.3, zb], [s * W / 2, 2.5, zb], 0.11, 0.11, { colors: p.timber, chamfer: 0.02 });
      if (L < 2) k.beam(WOOD, [s * W / 2, 2.0, zf + 0.12], [s * W / 2, 2.46, zb - 0.1], 0.07, 0.07, { colors: p.timber });
    }
    // Counter: a slanted front of boards and a top.
    const nb = k.pick(6, 1, 1);
    for (let i = 0; i < nb; i++) { const w = W / nb; k.box(WOOD, [-W / 2 + (i + 0.5) * w, 0.44, 0.42], [w * 0.95, 0.8, 0.05], mul(mix(PLANK[0], PLANK[1], rng()), rng.range(0.85, 1.05)), { faces: 'xXZ' }); }
    if (!L) k.box(WOOD, [0, 0.44, 0.39], [W * 0.98, 0.8, 0.01], mul(PLANK[0], 0.4), { faces: 'zZ' });
    k.box(WOOD, [0, 0.89, 0.18], [W + 0.16, 0.07, 0.78], PLANK[1], { faces: 'xXyYzZ', jitter: 0.01 });
    // Awning.
    const n = k.pick(10, 5, 5), hem = 0.28, at = (u, v) => [(u - 0.5) * (W + 0.3), lerp(2.56, 2.05, v) - 0.1 * Math.sin(v * Math.PI), lerp(zb - 0.12, zf + 0.42, v)];
    for (let i = 0; i < n; i++) {
      const c = col(p.stripes[i % 2]), q = (u) => (i + u) / n;
      k.sheet(CLOTH, 1, k.pick(3, 1), (u, v) => ({ p: at(q(u), v), c: mul(c, lerp(0.86, 1.05, v)), w: 0.02 * Math.sin(v * Math.PI) }), { flip: true });
      const a = at(q(0), 1), b = at(q(1), 1), m = [(a[0] + b[0]) / 2, a[1] - hem, a[2] + 0.02];
      if (L < 2) k.face(CLOTH, [a, [a[0] + 0.01, a[1] - hem * 0.62, a[2] + 0.02], m, [b[0] - 0.01, b[1] - hem * 0.62, b[2] + 0.02], b], [c, mul(c, 0.85), mul(c, 0.8), mul(c, 0.85), c], [0, 0.07, 0.1, 0.07, 0]);
    }
    if (L > 1) return;
    // Goods.
    const goods = [['#c8543a', 0.075], ['#d9a03c', 0.08], ['#6f9a44', 0.1], ['#b9793f', 0.09], ['#8c4f6d', 0.07]];
    for (let i = 0; i < k.pick(4, 3); i++) {
      const x = lerp(-W * 0.36, W * 0.36, i / k.pick(3, 2)), [c, r] = goods[(i + rng.int(0, 4)) % 5];
      k.at([x, 0.93, 0.2 + rng.range(-0.05, 0.05)], { ry: rng.range(-0.12, 0.12), rx: 0.16 }, () => {
        crate(k, 0.5, 0.17, 0.4);
        const m = k.pick(5, 1);
        for (let j = 0; j < m; j++) k.cobble(CLAY, L ? [0, 0.1, 0] : [((j % 3) - 1) * 0.14 + rng.range(-0.02, 0.02), 0.1 + rng.range(0, 0.04), (j < 3 ? -0.08 : 0.08)], L ? [0.44, 0.14, 0.34] : [r * 2, r * 1.8, r * 2], c, { sides: 4, simple: true });
      });
    }
    k.at([-W * 0.42, 0, 0.95], {}, () => sack(k, 0.26, 0.5, '#c6b183'));
    k.at([-W * 0.2, 0, 1.05], {}, () => sack(k, 0.22, 0.4, '#b59f72'));
    if (!L) k.at([W * 0.3, 0, 0.98], { ry: 0.3 }, () => crate(k, 0.55, 0.34, 0.42));
  },
});

/** Open crate of slats, w x h x d, standing on its floor. */
function crate(k, w, h, d) {
  const { rng } = k, low = h < 0.2, c = () => mul(mix(PLANK[0], PLANK[1], 0.4 + rng() * 0.6), rng.range(0.9, 1.1));
  if (k.level) { k.box(WOOD, [0, h / 2, 0], [w, h, d], c(), {}); return; }
  k.face(WOOD, [[-w / 2, h * 0.45, d / 2], [w / 2, h * 0.45, d / 2], [w / 2, h * 0.45, -d / 2], [-w / 2, h * 0.45, -d / 2]], mul(PLANK[0], 0.4));
  for (const y of low ? [0.5] : [0.24, 0.76]) {
    for (const s of [-1, 1]) {
      k.box(WOOD, [0, h * y, s * d / 2], [w + 0.03, h * (low ? 0.95 : 0.42), 0.025], c(), { faces: 'xXYzZ' });
      k.box(WOOD, [s * w / 2, h * y, 0], [0.025, h * (low ? 0.95 : 0.42), d], c(), { faces: 'xXY' });
    }
  }
}

/** Tied sack of cloth. */
function sack(k, r, h, color) {
  k.turn(CLAY, [[r * 0.85, 0], [r * 1.05, h * 0.25], [r * 0.95, h * 0.6], [r * 0.4, h * 0.86], [r * 0.34, h * 0.9], [r * 0.55, h * 1.05]], k.pick(8, 5, 4), (i, j) => mul(color, [0.65, 0.95, 1.05, 0.85, 0.6, 1.1][i] * (j % 2 ? 0.92 : 1.05)), { wobble: 0.06 });
}

define('village.lantern', {
  description: 'Lantern post (~2.5 m): a crooked post wedged by stones with a curved arm carrying a lantern that glows at night.',
  radius: 0.35, anchors: (p) => ({ glow: [[0.52, p.height - 0.42, 0, 1.9]] }),
  params: { height: 2.45, timber: TIMBER },
  build(k, p, rng) {
    const H = p.height, w = rng.range(-0.05, 0.05);
    k.beam(WOOD, [0, -0.35, 0], [w, H, 0], 0.13, 0.13, { colors: p.timber, chamfer: 0.025, seg: 2, bend: 0.02, taper: 0.8 });
    const arm = [[w, H - 0.42, 0], [0.24, H - 0.1, 0], [0.56, H - 0.02, 0]];
    for (let i = 0; i < 2; i++) k.beam(WOOD, arm[i], arm[i + 1], 0.075, 0.075, { colors: p.timber });
    lantern(k, [0.52, H - 0.42, 0], 1.35);
    if (k.level < 2) for (let i = 0; i < k.pick(5, 3); i++) { const a = (i / k.pick(5, 3)) * TAU + rng.range(-0.2, 0.2); k.cobble(STONE, [Math.cos(a) * 0.19, -0.06, Math.sin(a) * 0.19], [0.24, rng.range(0.17, 0.27), 0.2], rng.pick(STONES)); }
  },
});

define('village.banner', {
  description: 'Banner pole (~4.6 m): a long swallow-tailed cloth with a leaf emblem on a crossbar, moving in the wind. cloth, trim: colours.',
  radius: 0.4,
  params: { height: 4.6, cloth: '#3f6f73', trim: '#e2c98f', timber: TIMBER },
  build(k, p, rng) {
    const H = p.height, L = k.level, W = 0.82, len = 2.35, x = 0.1;
    k.beam(WOOD, [0, -0.4, 0], [0, H, 0], 0.11, 0.11, { colors: p.timber, chamfer: 0.02, taper: 0.7 });
    k.beam(WOOD, [-0.12, H - 0.3, 0.07], [W + 0.2, H - 0.26, 0.07], 0.06, 0.06, { colors: PLANK });
    k.at([0, H, 0], {}, () => k.turn(WOOD, [[0.04, 0], [0.1, 0.12], [0, 0.34]], k.pick(6, 4), '#c9a24f', { smooth: false }));
    const nu = k.pick(4, 2, 1), nv = k.pick(9, 4, 2), top = H - 0.32;
    const at = (px, v, o = 0) => ({ p: [x + px * W, top - v * len + (v > 0.98 ? 0.34 * (1 - Math.abs(px - 0.5) * 2) : 0), 0.08 + 0.05 * Math.sin(v * 5 + px * 2) + o], w: 0.32 * v ** 1.3 });
    // Trim, field, trim: three strips so that the border stays crisp.
    for (const [a, b, c, n] of L ? [[0, 1, p.cloth, nu]] : [[0, 0.09, p.trim, 1], [0.09, 0.91, p.cloth, nu], [0.91, 1, p.trim, 1]]) {
      k.sheet(CLOTH, n, nv, (u, v) => ({ ...at(lerp(a, b, u), v), c: mul(c, 0.9 + 0.12 * Math.sin(v * 7)) }), { flip: true });
    }
    if (!L) for (const s of [1, -1]) { // a sprig of leaves, a little off the cloth on both sides
      const e = (px, py) => at(px, (top - py) / len, s * 0.012), c = top - len * 0.5;
      const leaf = (a, b, wd) => {
        const d = [(b[0] - a[0]) * W, b[1] - a[1]], q = [-d[1] * wd / W, d[0] * wd], m = [lerp(a[0], b[0], 0.5), lerp(a[1], b[1], 0.5)];
        const P = [a, [m[0] - q[0], m[1] - q[1]], b, [m[0] + q[0], m[1] + q[1]]].map((v) => e(...v));
        if (s < 0) P.reverse();
        k.face(CLOTH, P.map((v) => v.p), col(p.trim), P.map((v) => v.w));
      };
      leaf([0.5, c - 0.45], [0.5, c + 0.32], 0.02); leaf([0.5, c + 0.24], [0.5, c + 0.62], 0.24);
      for (const [y, l] of [[-0.18, 0.3], [0.05, 0.25]]) for (const f of [-1, 1]) leaf([0.5, c + y], [0.5 + f * l, c + y + 0.24], 0.2);
    }
  },
});

define('village.bunting', {
  description: 'String of small coloured pennants between two poles (6 m along X, 3 m high), fluttering in the wind.',
  radius: 0.4, spread: true,
  params: { length: 6, height: 3, colors: ['#b7523c', '#ead9b4', '#4f7f80', '#d3a24a'] },
  build(k, p, rng) {
    const W = p.length, H = p.height, L = k.level, n = k.pick(13, 9, 5), y = (u) => H - 0.1 - 0.55 * 4 * u * (1 - u);
    for (const s of [-1, 1]) k.beam(WOOD, [s * W / 2, -0.4, 0], [s * (W / 2 + 0.08), H, 0], 0.09, 0.09, { colors: TIMBER, chamfer: 0.018 });
    if (L < 2) k.rod(CLAY, Array.from({ length: k.pick(9, 4) }, (_, i) => { const u = i / k.pick(8, 3); return [(u - 0.5) * W, y(u), 0]; }), 0.011, 0.011, { sides: 3, colors: ROPE, caps: [false, false] });
    const first = rng.int(0, 3), w = (W / n) * 0.36;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n, x = (u - 0.5) * W, c = p.colors[(first + i) % p.colors.length], h = 0.42 * rng.range(0.9, 1.1), t = rng.range(-0.05, 0.05);
      k.face(CLOTH, [[x + t, y(u) - h, t], [x + w, y(u + w / W), 0], [x - w, y(u - w / W), 0]], [mul(c, 0.85), col(c), col(c)], [0.17, 0, 0]);
    }
  },
});

define('village.bench', {
  description: 'Rough bench (~1.6 m): a thick split log seat on two stub legs.',
  radius: 0.7,
  params: { length: 1.6 },
  build(k, p, rng) {
    k.beam(WOOD, [-p.length / 2, 0.44, 0], [p.length / 2, 0.45, 0], 0.36, 0.1, { colors: PLANK, chamfer: 0.025, seg: 2, bend: 0.015 });
    for (const s of [-1, 1]) k.beam(WOOD, [s * p.length * 0.34, -0.15, 0], [s * p.length * 0.32, 0.4, 0], 0.13, 0.3, { colors: TIMBER, up: [0, 0, 1] });
    if (rng.chance(0.5) && k.level < 2) k.at([p.length * 0.25, 0.5, 0], {}, () => k.turn(CLAY, [[0.07, 0], [0.1, 0.09], [0.06, 0.18], [0.07, 0.2]], k.pick(7, 5), '#a8694a'));
  },
});

define('village.goods', {
  description: 'Household heap (~1.8 m wide): a hooped barrel, clay pots, a crate and a sack, arranged differently per seed.',
  radius: 0.95,
  params: { barrel: PLANK, clay: '#a8694a' },
  build(k, p, rng) {
    const L = k.level, flip = rng.sign();
    k.at([-0.45 * flip, -0.03, -0.1], { ry: rng() * TAU }, () => {
      const n = k.pick(10, 6, 5);
      k.turn(WOOD, [[0.27, 0], [0.335, 0.27], [0.335, 0.55], [0.275, 0.84], [0.245, 0.84], [0.24, 0.79]], n, (i, j) => mix(p.barrel[0], p.barrel[1], (j * 0.37) % 1).multiplyScalar(i > 3 ? 0.65 : i ? 1.02 : 0.75), { smooth: false });
      if (L < 2) for (const [y, r] of [[0.17, 0.318], [0.62, 0.332]]) k.turn(WOOD, [[r, y - 0.025], [r + 0.012, y], [r - 0.002, y + 0.03]], n, '#4a4640', { cap: false });
    });
    const pot = (x, z, s) => k.at([x * flip, -0.02, z], {}, () => k.turn(CLAY, [[0.12 * s, 0], [0.22 * s, 0.16 * s], [0.2 * s, 0.34 * s], [0.1 * s, 0.46 * s], [0.14 * s, 0.53 * s], [0.1 * s, 0.52 * s], [0.08 * s, 0.42 * s]], k.pick(9, 6, 4), (i, j) => mul(p.clay, [0.7, 0.95, 1.05, 0.9, 1.15, 0.6, 0.25][i] * rng.range(0.96, 1.04)), { cap: true }));
    pot(0.05, 0.28, 1.05); pot(0.42, 0.42, 0.72);
    k.at([0.38 * flip, 0, -0.18], { ry: rng.range(-0.4, 0.4) }, () => crate(k, 0.62, 0.42, 0.46));
    if (L < 2) k.at([0.38 * flip, 0.18, -0.18], {}, () => sack(k, 0.19, 0.36, '#c6b183'));
  },
});

// ------------------------------------------------------------------ yards and work

define('village.fence', {
  description: 'Yard fence bay (3 m along X, ~1 m high): uneven split pales on two rails between posts, one or two leaning or missing. Bays join end to end; end: 1 adds the closing post.',
  radius: 1.4, spread: true,
  params: { length: 3, height: 0.95, end: 0, wood: PLANK },
  build(k, p, rng) {
    const { length: W, height: H } = p, L = k.level;
    for (const u of p.end ? [0, 1] : [0]) k.beam(WOOD, [(u - 0.5) * W, -0.4, 0], [(u - 0.5) * W + rng.range(-0.03, 0.03), H * 1.12, rng.range(-0.04, 0.04)], 0.12, 0.12, { colors: TIMBER });
    for (const y of L > 1 ? [0.55] : [0.28, 0.72]) k.beam(WOOD, [-W / 2, H * y + rng.range(-0.03, 0.03), 0.05], [W / 2, H * y + rng.range(-0.03, 0.03), 0.05], 0.05, L > 1 ? H * 0.6 : 0.085, { colors: p.wood, end: null });
    if (L > 1) return;
    const n = k.pick(10, 5);
    for (let i = 0; i < n; i++) {
      if (!L && rng.chance(0.07)) continue;
      const x = (i + 0.7) / (n + 0.4) * W - W / 2, w = rng.range(0.1, 0.15) * (L ? 1.7 : 1), h = H * rng.range(0.86, 1.1), t = rng.chance(0.12) ? rng.range(-0.18, 0.18) : rng.range(-0.04, 0.04), c = mul(mix(p.wood[0], p.wood[1], rng()), rng.range(0.85, 1.1)), lo = mul(c, 0.72), z = 0.085, d = 0.03;
      const a = [x - w / 2, -0.05], b = [x + w / 2, -0.05], q = [x + w / 2 + t, h * 0.93], m = [x + t, h], r = [x - w / 2 + t, h * 0.9];
      k.face(WOOD, [a, b, q, m, r].map((v) => [...v, z + d]), [lo, lo, c, mul(c, 1.1), c]);
      k.face(WOOD, [r, m, q, b, a].map((v) => [...v, z]), [c, c, c, lo, lo]);
      if (!L) { k.face(WOOD, [[...r, z + d], [...m, z + d], [...m, z], [...r, z]], mul(c, 1.2)); k.face(WOOD, [[...m, z + d], [...q, z + d], [...q, z], [...m, z]], mul(c, 1.2)); k.face(WOOD, [[...b, z + d], [...b, z], [...q, z], [...q, z + d]], mul(c, 0.75)); }
    }
  },
});

define('village.wall', {
  description: 'Bay of dry stone wall (3 m along X, ~0.9 m high): two uneven courses with flat cap stones and moss. Bays join end to end.',
  radius: 1.5, spread: true,
  params: { length: 3, height: 0.88, moss: 0.35 },
  build(k, p, rng) {
    const { length: W, height: H } = p, L = k.level, D = 0.46, h = H * 0.8, slope = 0.12;
    const side = (s) => (u, v, d) => [s * (u - W / 2), v, s * (D / 2 - slope * Math.max(0, v) * 0.8 + d)];
    for (const s of [1, -1]) k.laid(side(s), 0, W, -0.3, h, { size: 0.55, rows: 2, split: 0.25, proud: 0.06, moss: p.moss });
    if (L < 2) for (const s of [1, -1]) { // mortarless core behind the joints, and the ends
      const f = side(s), dark = mul('#8d8268', 0.55);
      if (!L) k.face(STONE, [f(0, -0.3, 0.02), f(W, -0.3, 0.02), f(W, h, 0.02), f(0, h, 0.02)], dark);
      k.face(STONE, [f(W, -0.3, 0.04), side(-s)(0, -0.3, 0.04), side(-s)(0, h, 0.04), f(W, h, 0.04)], mul(STONES[2], 0.8));
    }
    let u = -W / 2;
    const step = k.pick(0.5, 1, 3);
    while (u < W / 2 - 0.05) {
      let w = step * rng.range(0.7, 1.3);
      if (u + w > W / 2 - 0.25) w = W / 2 - u;
      k.box(STONE, [u + w / 2, h + 0.07 + rng.range(-0.02, 0.02), rng.range(-0.02, 0.02)], [w * 0.97, 0.17 * rng.range(0.8, 1.2), D * rng.range(0.95, 1.12)], mix(rng.pick(STONES), '#7d8f4b', rng() < p.moss ? rng.range(0.3, 0.75) : 0), { jitter: k.level ? 0 : 0.025, faces: 'xXYzZ', top: 0.93 });
      u += w;
    }
  },
});

define('village.gate', {
  description: 'Wooden yard gate (2.4 m along X): two stout posts and a braced leaf of rails standing ajar.',
  radius: 1.3, spread: true,
  params: { width: 2.2, open: 0.9, wood: PLANK },
  build(k, p, rng) {
    const W = p.width, L = k.level;
    for (const s of [-1, 1]) { k.beam(WOOD, [s * W / 2, -0.4, 0], [s * W / 2, 1.42, 0], 0.2, 0.2, { colors: TIMBER, chamfer: 0.03 }); if (L < 2) k.box(WOOD, [s * W / 2, 1.47, 0], [0.28, 0.08, 0.28], TIMBER[1], { faces: 'xXyYzZ' }); }
    k.at([-W / 2 + 0.12, 0, 0.02], { ry: -p.open }, () => {
      const w = W - 0.26, o = { colors: p.wood };
      for (const y of L > 1 ? [0.6] : [0.24, 0.55, 0.86, 1.12]) k.beam(WOOD, [0, y, 0], [w, y - 0.03, 0], 0.05, L > 1 ? 0.6 : 0.1, o);
      if (L > 1) return;
      for (const x of [0.05, w - 0.05]) k.beam(WOOD, [x, 0.12, 0.03], [x, 1.24, 0.03], 0.1, 0.06, o);
      k.beam(WOOD, [0.08, 0.2, 0.04], [w - 0.1, 1.1, 0.04], 0.09, 0.045, o);
    });
  },
});

define('village.haystack', {
  description: 'Haystack (~2.6 m wide, 2.9 m high): a sagging dome of straw round a centre pole, combed downwards, with loose stalks at its foot.',
  radius: 1.35,
  params: { radius: 1.25, height: 2.6, straw: STRAW },
  build(k, p, rng) {
    const R = p.radius, H = p.height, n = k.pick(14, 9, 6), lean = [rng.range(-0.12, 0.12), rng.range(-0.12, 0.12)];
    k.rod(WOOD, [[lean[0], H * 0.6, lean[1]], [lean[0] * 1.3, H + 0.38, lean[1] * 1.3]], 0.045, 0.03, { sides: 5, colors: PLANK });
    const prof = k.pick([[1.12, -0.05], [1.02, 0.12], [1.02, 0.29], [1.05, 0.34], [0.94, 0.54], [0.95, 0.585], [0.7, 0.785], [0.7, 0.82], [0.3, 0.97], [0, 1.03]], [[1.1, -0.05], [1.02, 0.3], [0.94, 0.55], [0.7, 0.8], [0.28, 0.98], [0, 1.02]], [[1.08, -0.04], [0.98, 0.5], [0.6, 0.86], [0, 1.02]]);
    const st = Array.from({ length: n }, () => rng.range(0, 1)), dark = k.pick([0.6, 0.88, 0.8, 1.02, 0.86, 1.05, 0.9, 1.08, 1.05, 1], [0.65, 0.95, 1, 1.05, 1.05, 1], [0.7, 1, 1.05, 1]);
    k.at([0, 0, 0], {}, () => k.turn(ROUND, prof.map(([r, y]) => [r * R, y * H]), n, (i, j) => mix(p.straw[0], p.straw[1], 0.15 + st[j] * 0.75).multiplyScalar(dark[i]), { cap: false, wobble: k.level ? 0.02 : 0.045 }));
    if (k.level) return;
    for (let i = 0; i < 12; i++) { const a = rng() * TAU, r = R * rng.range(1.0, 1.35), c = [Math.cos(a) * r, 0.03, Math.sin(a) * r]; k.at(c, { ry: rng() * TAU, rx: rng.range(-0.2, 0.2) }, () => k.face(STALKS, [[-0.24, 0, 0.03], [0.24, 0.03, 0.05], [0.2, 0.05, -0.04], [-0.2, 0.02, -0.05]], mul(p.straw[1], rng.range(0.8, 1.1)))); }
  },
});

function wheel(k, r, w) {
  const n = k.pick(12, 8, 6), rim = (R, z) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * TAU) * R, Math.sin((i / n) * TAU) * R, z]);
  const o0 = rim(r, -w / 2), o1 = rim(r, w / 2), i0 = rim(r * 0.8, -w / 2), i1 = rim(r * 0.8, w / 2);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, c = mul(mix(PLANK[0], TIMBER[1], 0.5), i % 2 ? 0.9 : 1.05);
    k.face(WOOD, [o1[i], o0[i], o0[j], o1[j]], mul('#5a534a', 1));
    k.face(WOOD, [i1[i], o1[i], o1[j], i1[j]], c); k.face(WOOD, [i0[j], o0[j], o0[i], i0[i]], mul(c, 0.9));
    if (!k.level) k.face(WOOD, [i0[i], i1[i], i1[j], i0[j]], mul(c, 0.6));
  }
  if (k.level > 1) return;
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; k.beam(WOOD, [Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0], [Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85, 0], 0.05, 0.045, { colors: PLANK, end: null, up: [0, 0, 1] }); }
  k.at([0, 0, -w * 0.9], { rx: Math.PI / 2 }, () => k.turn(WOOD, [[0.09, 0], [0.11, w * 0.9], [0.07, w * 1.8]], 6, TIMBER[1], { smooth: false, bottom: true }));
}

define('village.cart', {
  description: 'Two-wheeled hand cart (~2.9 m long with its shafts, along X): plank box with raked sides on big spoked wheels, resting on its shafts, loaded with hay (load: 0 for empty).',
  radius: 1.3,
  params: { load: 1, wood: PLANK },
  build(k, p, rng) {
    const L = k.level, r = 0.5, W = 0.95, len = 1.5;
    for (const s of [-1, 1]) k.at([0, r - 0.03, s * (W / 2 + 0.13)], { ry: s < 0 ? Math.PI : 0 }, () => wheel(k, r, 0.075));
    k.at([0, r - 0.02, 0], { rz: 0.12 }, () => {
      k.rod(WOOD, [[0, 0, -W / 2 - 0.15], [0, 0, W / 2 + 0.15]], 0.04, 0.04, { sides: 5 });
      k.box(WOOD, [0, 0.12, 0], [len, 0.07, W], mul(p.wood[0], 0.95), { faces: 'xXyYzZ' });
      for (const s of [-1, 1]) {
        for (const y of L > 1 ? [0.34] : [0.26, 0.45]) k.beam(WOOD, [-len / 2, y, s * (W / 2 + y * 0.16)], [len / 2, y, s * (W / 2 + y * 0.16)], 0.035, L > 1 ? 0.38 : 0.165, { colors: p.wood });
        for (const y of L > 1 ? [0.34] : [0.26, 0.45]) k.beam(WOOD, [s * (len / 2 + y * 0.12), y, -W / 2 - 0.04], [s * (len / 2 + y * 0.12), y, W / 2 + 0.04], 0.035, L > 1 ? 0.38 : 0.165, { colors: p.wood });
        k.beam(WOOD, [-len * 0.4, 0.06, s * 0.36], [len / 2 + 1.1, 0.0, s * 0.33], 0.07, 0.07, { colors: TIMBER, chamfer: 0.015 });
      }
      if (p.load) k.at([-0.02, 0.36, 0], {}, () => k.cobble(ROUND, [0, 0, 0], [len * 1.18, 0.62, W * 1.28], STRAW[1], { sides: 9 }));
    });
  },
});

define('village.hives', {
  description: 'Three straw beehives (skeps) on a low plank bench under a slanted board roof, facing +Z (~2.2 m wide, 1.5 m high).',
  radius: 1.1,
  params: { count: 3, straw: STRAW },
  build(k, p, rng) {
    const n = p.count, W = n * 0.68, L = k.level;
    k.box(WOOD, [0, 0.36, 0], [W + 0.1, 0.07, 0.62], PLANK[1], { faces: 'xXyYzZ' });
    for (const s of [-1, 1]) for (const z of [-0.24, 0.24]) k.beam(WOOD, [s * W * 0.44, -0.2, z], [s * W * 0.44, z < 0 ? 1.42 : 1.16, z * 1.1], 0.08, 0.08, { colors: TIMBER });
    for (let i = 0; i < (L > 1 ? 1 : 3); i++) k.beam(WOOD, [-W / 2 - 0.12, 1.42 - i * 0.12, -0.36 + i * 0.27], [W / 2 + 0.12, 1.42 - i * 0.12, -0.36 + i * 0.27], L > 1 ? 0.8 : 0.3, 0.035, { colors: PLANK, up: [0, 1, 0.42] });
    for (let i = 0; i < n; i++) k.at([(i - (n - 1) / 2) * 0.66, 0.4, 0.02 + rng.range(-0.03, 0.03)], { ry: rng() }, () => {
      const s = rng.range(0.92, 1.05), m = k.pick(5, 3, 2), prof = [], sh = [];
      for (let j = 0; j < m; j++) { const y = j / m, r = 0.27 * Math.sqrt(1 - (y * 0.96) ** 2.4); prof.push([r * s, y * 0.52 * s]); sh.push(0.68); if (!L) { prof.push([r * 1.04 * s, (y + 0.5 / m) * 0.52 * s]); sh.push(1.08); } }
      prof.push([0, 0.55 * s]); sh.push(1);
      k.turn(ROUND, prof, k.pick(8, 7, 5), (q, j) => mul(mix(p.straw[0], p.straw[1], 0.35 + (j % 3) * 0.2), sh[q]), { cap: false });
    });
    if (!L) for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.66; k.face(CLAY, [[x - 0.06, 0.41, 0.31], [x + 0.06, 0.41, 0.31], [x + 0.04, 0.5, 0.29], [x - 0.04, 0.5, 0.29]], mul('#2a2018', 1)); }
  },
});

/** Leafy rosette: a cabbage or lettuce. Open outer leaves, closed inner ones round a heart. */
function rosette(k, c, r, color, heart) {
  const { rng } = k, ph = rng() * TAU, inner = heart ?? mix(color, '#cfdc9a', 0.4);
  for (const [n, out, up, wide, tint] of k.pick([[5, 1.15, 0.42, 0.7, color], [3, 0.62, 0.85, 0.75, inner]], [[4, 1.15, 0.5, 0.8, color]], [[3, 1.1, 0.6, 0.8, color]])) for (let i = 0; i < n; i++) {
    const a = ph + ((i + rng.range(-0.15, 0.15)) / n) * TAU + out, d = [Math.cos(a), Math.sin(a)], q = [-d[1], d[0]], w = r * wide, tone = rng.range(0.86, 1.1);
    const at = (o, s, y) => [c[0] + d[0] * o * r + q[0] * s, c[1] + y * r, c[2] + d[1] * o * r + q[1] * s];
    k.face(LEAF, [at(0.05, 0, 0), at(out * 0.55, w, up * 0.8), at(out, w * 0.55, up), at(out * 1.02, -w * 0.45, up * 1.05), at(out * 0.55, -w, up * 0.72)], [mul(tint, 0.45), mul(tint, tone * 0.95), mul(tint, tone * 1.15), mul(tint, tone * 1.15), mul(tint, tone * 0.95)]);
  }
  if (k.level < 2) k.cobble(LEAF, [c[0], c[1] + r * 0.2, c[2]], [r * 1.05, r * 0.95, r * 1.05], inner, { sides: k.level ? 5 : 6, simple: true });
}

/** Feathery upright tuft: carrots, onions, cereal. */
function tuft(k, c, h, r, color, tip, n = 5) {
  const { rng } = k, m = k.pick(n, Math.ceil(n * 0.6), 2), ph = rng() * TAU;
  for (let i = 0; i < m; i++) {
    const a = ph + (i / m) * TAU, d = [Math.cos(a), Math.sin(a)], w = r * 0.24, o = r * rng.range(0.6, 1.1), y = h * rng.range(0.8, 1.1);
    k.face(LEAF, [[c[0] - d[1] * w, c[1], c[2] + d[0] * w], [c[0] + d[1] * w, c[1], c[2] - d[0] * w], [c[0] + d[0] * o + d[1] * w * 0.9, c[1] + y * 0.8, c[2] + d[1] * o - d[0] * w * 0.9], [c[0] + d[0] * o * 1.2, c[1] + y, c[2] + d[1] * o * 1.2]], [mul(color, 0.55), mul(color, 0.55), col(color), col(tip)], [0, 0, 0.04, 0.06]);
  }
}

define('village.bed', {
  description: 'Vegetable bed (~2.6 x 1.3 m): dark soil framed by boards with rows of cabbages, carrot tops and a pole of beans.',
  radius: 1.3,
  params: { width: 2.6, depth: 1.3 },
  build(k, p, rng) {
    const { width: W, depth: D } = p, L = k.level;
    for (const s of [-1, 1]) { k.beam(WOOD, [-W / 2, 0.08, s * D / 2], [W / 2, 0.08, s * D / 2], 0.06, 0.3, { colors: PLANK }); k.beam(WOOD, [s * W / 2, 0.08, -D / 2], [s * W / 2, 0.08, D / 2], 0.06, 0.28, { colors: PLANK }); }
    k.sheet(CLAY, k.pick(6, 1), k.pick(5, 1), (u, v) => ({ p: [(u - 0.5) * W, 0.15 + (L ? 0 : 0.045 * Math.cos(v * 5 * Math.PI) + rng.range(-0.01, 0.01)), (0.5 - v) * D], c: mul('#5c4531', L ? 0.9 : rng.range(0.75, 1.1)) }));
    const rows = L > 1 ? 2 : 3;
    for (let r = 0; r < rows; r++) {
      const z = ((r + 0.5) / rows - 0.5) * D * 0.88, kind = (r + rng.int(0, 1)) % 3, n = [k.pick(4, 3, 3), k.pick(7, 4, 3), k.pick(5, 4, 3)][kind];
      for (let i = 0; i < n; i++) {
        const c = [((i + 0.5) / n - 0.5) * W * 0.92 + rng.range(-0.03, 0.03), 0.16, z + rng.range(-0.03, 0.03)];
        if (kind === 0) rosette(k, c, rng.range(0.17, 0.22), '#6f9c55');
        else if (kind === 1) tuft(k, c, 0.34, 0.16, '#5f9440', '#a5c95c', 5);
        else rosette(k, c, rng.range(0.13, 0.17), '#7d3f5a', '#a35f78');
      }
    }
  },
});

define('village.washing', {
  description: 'Washing line (~4.2 m along X) between two forked posts: sheets, a shirt and coloured cloths that swing in the wind.',
  radius: 1.9, spread: true,
  params: { length: 4.2, height: 1.95, cloths: ['#f0e6cf', '#a8553f', '#5b8790', '#ead9ac', '#7f8f5a'] },
  build(k, p, rng) {
    const W = p.length, H = p.height, L = k.level, sag = (u) => H - 0.16 - 0.2 * 4 * u * (1 - u), X = (u) => (u - 0.5) * W;
    for (const s of [-1, 1]) {
      k.beam(WOOD, [s * W / 2, -0.35, 0], [s * (W / 2 + 0.07), H, 0], 0.1, 0.1, { colors: TIMBER, chamfer: 0.02 });
      if (L < 2) k.beam(WOOD, [s * (W / 2 + 0.05), H - 0.35, 0], [s * (W / 2 - 0.1), H + 0.12, 0], 0.055, 0.055, { colors: TIMBER });
    }
    if (L < 2) k.rod(CLAY, Array.from({ length: k.pick(9, 4) }, (_, i, n = k.pick(8, 3)) => [X(i / n), sag(i / n), 0]), 0.012, 0.012, { sides: 3, colors: ROPE, caps: [false, false] });
    let u = 0.09, i = rng.int(0, 4);
    while (u < 0.86) {
      const shirt = i % 3 === 1, w = (shirt ? 0.72 : rng.range(0.62, 1.05)) / W, h = shirt ? 0.72 : rng.range(0.75, 1.2), c = p.cloths[i % p.cloths.length], u0 = u;
      const nu = k.pick(4, 2, 1), nv = k.pick(4, 2, 1), ph = rng() * TAU, point = (a, v) => {
        const uu = u0 + a * w, fold = 0.045 * Math.sin(a * 9 + ph) * (0.3 + v);
        return { p: [X(uu) + (a - 0.5) * -0.05 * v, sag(uu) - v * h, fold], w: 0.34 * v ** 1.2 };
      };
      k.sheet(CLOTH, nu, nv, (a, v) => { const q = point(a, v); return { ...q, c: mul(c, 0.88 + 0.16 * Math.sin(a * 9 + ph) + 0.05 * v) }; }, { flip: true });
      if (shirt) for (const s of [-1, 1]) { // sleeves
        const a = s < 0 ? 0.02 : 0.98, q = point(a, 0.02), r = point(a, 0.34), e = [q.p[0] + s * 0.3, q.p[1] - 0.42, 0.05], f = [q.p[0] + s * 0.17, q.p[1] - 0.52, 0.04];
        const P = s > 0 ? [r.p, f, e, q.p] : [q.p, e, f, r.p], wv = s > 0 ? [r.w, 0.2, 0.18, q.w] : [q.w, 0.18, 0.2, r.w];
        k.face(CLOTH, P, mul(c, 0.92), wv);
      } else if (!L && i % 2 === 0) { // a woven border
        const b = [0.8, 0.88].map((v) => [0, 0.5, 1].map((a) => point(a, v)));
        for (const o of [0.012, -0.012]) for (let j = 0; j < 2; j++) { const P = [b[1][j], b[1][j + 1], b[0][j + 1], b[0][j]].map((q) => ({ p: [q.p[0], q.p[1], q.p[2] + o], w: q.w })); if (o < 0) P.reverse(); k.face(CLOTH, P.map((q) => q.p), mul('#a8553f', 1), P.map((q) => q.w)); }
      }
      if (!L) for (const a of [0.04, 0.96]) k.box(WOOD, [X(u0 + a * w), sag(u0 + a * w), 0], [0.03, 0.1, 0.04], PLANK[1], { faces: 'xXzZ' });
      u += w + rng.range(0.02, 0.06); i++;
    }
  },
});

define('village.scarecrow', {
  description: 'Scarecrow (~2 m): a ragged coat stuffed with straw on a cross of poles, a sack head under a wide straw hat; sleeves and hem move in the wind.',
  radius: 0.5,
  params: { coat: '#7a5a48', scarf: '#b4583d' },
  build(k, p, rng) {
    const L = k.level;
    k.rod(WOOD, [[0, -0.3, 0], [0.02, 1.62, 0]], 0.045, 0.04, { sides: 5 });
    k.rod(WOOD, [[-0.72, 1.3, 0], [0.72, 1.24, 0]], 0.032, 0.028, { sides: 5 });
    const n = k.pick(9, 6, 5);
    k.turn(CLOTH, [[0.34, 0.5], [0.27, 0.85], [0.24, 1.15], [0.15, 1.36], [0.07, 1.42]], n, (i, j) => mul(p.coat, (j % 2 ? 0.85 : 1.05) * [0.8, 1, 1, 1.05, 0.9][i]), { cap: false, wobble: 0.05 });
    if (!L) { k.turn(CLAY, [[0.275, 0.86], [0.285, 0.9], [0.265, 0.94]], 9, ROPE[1], { cap: false }); k.face(CLOTH, [[-0.02, 0.62, 0.335], [0.14, 0.6, 0.32], [0.13, 0.77, 0.285], [-0.01, 0.78, 0.295]], mul('#a98a55', 1)); }
    if (L < 2) for (const s of [-1, 1]) {
      k.sheet(CLOTH, 2, 1, (u, v) => ({ p: [s * lerp(0.12, 0.66, u), 1.36 - v * lerp(0.26, 0.42, u) - u * 0.02, 0.05], c: mul(p.coat, 0.95 - v * 0.15), w: 0.1 * v * (0.4 + u) }), { flip: s > 0 });
      for (let i = 0; i < k.pick(5, 2); i++) { const a = (i / 5) * TAU; k.beam(THATCH, [s * 0.68, 1.27, 0], [s * 0.9, 1.25 + Math.sin(a) * 0.11, Math.cos(a) * 0.11], 0.028, 0.028, { colors: STRAW, end: null }); }
    }
    if (!L) for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; k.beam(THATCH, [Math.cos(a) * 0.24, 0.56, Math.sin(a) * 0.24], [Math.cos(a) * 0.3, 0.3 + rng.range(-0.06, 0.06), Math.sin(a) * 0.3], 0.03, 0.03, { colors: STRAW, end: null }); }
    k.at([0.02, 1.4, 0], { rz: rng.range(-0.12, 0.12) }, () => {
      k.turn(CLAY, [[0.07, 0], [0.15, 0.1], [0.155, 0.22], [0.1, 0.33]], k.pick(8, 6, 4), '#c9b283');
      k.turn(ROUND, [[0.16, 0.2], [0.36, 0.2], [0.34, 0.235], [0.15, 0.29], [0.12, 0.46], [0, 0.5]], k.pick(10, 7, 5), (i, j) => mul(mix(STRAW[0], STRAW[1], 0.4 + (j % 2) * 0.35), [0.5, 0.75, 1, 0.75, 1.05, 1.1][i]), { cap: false, wobble: 0.03 });
      if (L < 2) k.turn(CLAY, [[0.12, -0.03], [0.14, 0.02], [0.1, 0.07]], 7, p.scarf, { cap: false });
      if (!L) for (const s of [-1, 1]) k.face(CLAY, [[s * 0.055 - 0.02, 0.16, 0.156], [s * 0.055 + 0.02, 0.16, 0.156], [s * 0.055 + 0.02, 0.2, 0.156], [s * 0.055 - 0.02, 0.2, 0.156]], mul('#2a2018', 1));
    });
  },
});

// ------------------------------------------------------------------ water

define('bridge.jetty', {
  description: 'Small landing stage (6 m along Z, 1.5 m wide): uneven planks on round piles, deck 0.55 m above y = 0 (place it at the water level, shore at -Z), mooring posts and a coil of rope.',
  radius: 2.6, spread: true,
  params: { length: 6, width: 1.5, deck: 0.55, depth: 2.2 },
  build(k, p, rng) {
    const { length: D, width: W } = p, L = k.level, y = p.deck, n = k.pick(20, 6, 1);
    for (const s of [-1, 1]) k.beam(WOOD, [s * W * 0.36, y - 0.12, -D / 2], [s * W * 0.36, y - 0.12, D / 2], 0.14, 0.14, { colors: TIMBER });
    for (let i = 0; i < n; i++) {
      if (!L && i > 3 && i < n - 2 && rng.chance(0.06)) continue;
      const z = ((i + 0.5) / n - 0.5) * D, w = W * (L ? 1 : rng.range(0.94, 1.08));
      k.at([rng.range(-0.03, 0.03), y + (L ? 0 : rng.range(-0.012, 0.012)), z], { ry: L ? 0 : rng.range(-0.03, 0.03) }, () => k.box(WOOD, [0, 0, 0], [w, 0.055, (D / n) * (L ? 1 : 0.88)], mul(mix(PLANK[0], '#b3a792', rng.range(0.2, 0.9)), rng.range(0.86, 1.06)), { faces: L ? 'xXYzZ' : 'xXyYzZ', vary: 0.08 }));
    }
    const m = k.pick(3, 3, 2);
    for (const s of [-1, 1]) for (let i = 0; i < m; i++) {
      const z = lerp(-D / 2 + 0.5, D / 2 - 0.2, i / (m - 1)), top = i === m - 1 ? y + 0.62 : y + rng.range(0.05, 0.12);
      k.rod(WOOD, [[s * (W / 2 + 0.02), -p.depth, z], [s * (W / 2 - 0.02), 0.12, z], [s * (W / 2 - 0.02), top, z]], 0.095, 0.085, { sides: 7, colors: ['#4a4438', '#9a8a70'] });
    }
    if (!L) k.at([W * 0.24, y + 0.03, D * 0.34], {}, () => { for (let i = 0; i < 2; i++) k.turn(CLAY, [[0.2 - i * 0.03, i * 0.045], [0.24 - i * 0.03, 0.025 + i * 0.045], [0.2 - i * 0.03, 0.05 + i * 0.045], [0.13, 0.04 + i * 0.045]], 9, mul(ROPE[1], i ? 1 : 0.8), { cap: false }); });
  },
});

define('village.boat', {
  description: 'Rowing boat (3.2 m along X): clinker planks, pointed at both ends, two thwarts and a pair of oars. Place it on the water: it rocks slowly.',
  radius: 1.4,
  params: { length: 3.2, paint: '#4f7a76', wood: PLANK },
  build(k, p, rng) {
    const len = p.length, B = 0.62, H = 0.46, L = k.level, sway = { kind: 'rock', pivot: [0, 0.05, 0], axis: [1, 0, 0.35], amp: 0.055 };
    const HW = { ...WOOD, move: sway }, nu = k.pick(9, 5, 3), draft = -0.16;
    // Hull section: t 0 keel .. 1 gunwale; the ends rise and close.
    const hull = (u, t, inn = 0) => { const x = (u - 0.5) * len, e = Math.abs(2 * u - 1), w = (B - inn) * Math.max(0, 1 - e ** 2.4) * Math.sin((0.12 + 0.88 * t) * Math.PI / 2) ** 0.7; return [x * (1 - 0.06 * (1 - t)), draft + inn * 0.8 + t * (H - inn * 0.8) + 0.24 * e ** 3 * (0.35 + 0.65 * t), w]; };
    const nt = k.pick(4, 2, 1);
    for (const s of [1, -1]) {
      for (let r = 0; r < nt; r++) k.sheet(HW, nu, 1, (u, v) => { const t = (r + v) / nt, q = hull(u, t), lap = !L && v === 0 && r ? 0.02 : 0; return { p: [q[0], q[1], s * (q[2] + lap)], c: mul(r === nt - 1 ? p.paint : mix(p.wood[0], p.wood[1], 0.3 + (r % 2) * 0.3), (v ? 1.05 : 0.78) * rng.range(0.95, 1.05)) }; }, { flip: s < 0 });
      if (L < 2) k.sheet(HW, nu, k.pick(2, 1), (u, v) => { const q = hull(u, v, 0.05); return { p: [q[0], q[1], s * Math.max(0, q[2])], c: mul(p.wood[1], lerp(0.45, 0.85, v)) }; }, { flip: s > 0 });
      k.sheet(HW, nu, 1, (u, v) => { const q = hull(u, 1, v ? 0 : 0.09); return { p: [q[0], hull(u, 1)[1] + 0.025, s * (v ? q[2] + 0.03 : Math.max(0, q[2]))], c: mul(PLANK[1], v ? 0.95 : 1.1) }; }, { flip: s > 0 });
    }
    k.sheet(HW, L > 1 ? 1 : 4, 1, (u, v) => { const q = hull(lerp(0.1, 0.9, u), 0.24, 0.05); return { p: [q[0], q[1] + 0.02, (0.5 - v) * 2 * q[2]], c: mul(p.wood[0], 0.62) }; });
    if (L > 1) return;
    for (const u of [0.32, 0.62]) { const q = hull(u, 0.72, 0.03); k.box(HW, [q[0], q[1], 0], [0.24, 0.045, q[2] * 2], PLANK[1], { faces: 'xXyY' }); }
    for (const s of [-1, 1]) { k.rod(HW, [[-0.75, 0.34, s * 0.12], [1.15, 0.46, s * 0.34]], 0.022, 0.02, { sides: 5 }); k.beam(HW, [-0.72, 0.34, s * 0.12], [-1.15, 0.31, s * 0.08], 0.13, 0.02, { colors: PLANK }); }
  },
});

// ------------------------------------------------------------------ fields

define('plant.croprow', {
  description: 'Row of a field (3 m along X): a ridge of turned soil with a crop. crop: "wheat" (0.9 m, sways), "cabbage", "leek" or "soil" (bare).',
  radius: 1.4, spread: true,
  params: { crop: 'wheat', length: 3 },
  build(k, p, rng) {
    const W = p.length, L = k.level, nu = k.pick(7, 2, 1);
    k.sheet(CLAY, nu, k.pick(3, 2, 2), (u, v) => ({ p: [(u - 0.5) * W, Math.sin(v * Math.PI) * (0.13 + (L ? 0 : rng.range(-0.02, 0.02))) + 0.015, (0.5 - v) * 0.92], c: mul('#6a5038', (0.72 + 0.35 * Math.sin(v * Math.PI)) * rng.range(0.9, 1.08)) }));
    if (p.crop === 'soil') return;
    if (p.crop === 'wheat') {
      const lo = mul('#8d8544', 0.55), mid = col('#c4a54e'), hi = col('#e6c974');
      if (!L) { // single stalks, each with a nodding ear
        for (let i = 0; i < 54; i++) {
          const x = ((i + rng.range(0, 1)) / 54 - 0.5) * W, z = rng.range(-0.24, 0.24), h = rng.range(0.7, 0.98), a = rng() * Math.PI, c = Math.cos(a), d = Math.sin(a), lx = rng.range(-0.13, 0.13), lz = rng.range(-0.1, 0.1), t = rng.range(0.86, 1.12);
          const at = (w, y, l) => [x + c * w + lx * l, y, z + d * w + lz * l];
          k.face(WHEAT, [at(-0.03, 0.04, 0), at(0.03, 0.04, 0), at(0.012, h * 0.72, 0.6), at(-0.012, h * 0.72, 0.6)], [lo, lo, mul(mid, t), mul(mid, t)], [0, 0, 0.09, 0.09]);
          k.face(WHEAT, [at(0, h * 0.68, 0.55), at(0.038, h * 0.84, 1), at(0, h * 1.06, 1.9), at(-0.038, h * 0.84, 1)], [mul(mid, t * 0.8), mul(hi, t), mul(hi, t * 1.05), mul(hi, t)], [0.08, 0.12, 0.17, 0.12]);
        }
      } else { // the mass of stalks as jagged strips
        for (const z of k.pick([0], [-0.16, 0.14], [0])) {
          const n = k.pick(1, 16, 7), xs = (i) => (i / n - 0.5) * W, tips = Array.from({ length: n + 1 }, () => rng.range(0.6, 0.72));
          for (let i = 0; i < n; i++) {
            const t = rng.range(0.85, 1.1), m = (xs(i) + xs(i + 1)) / 2 + rng.range(-0.04, 0.04), lean = z + rng.range(-0.07, 0.07);
            k.face(WHEAT, [[xs(i), 0.03, z], [xs(i + 1), 0.03, z], [xs(i + 1), tips[i + 1], lean], [m, rng.range(0.9, 1.04), lean], [xs(i), tips[i], lean]], [lo, lo, mul(mid, t), mul(hi, t * 1.05), mul(mid, t)], [0, 0, 0.09, 0.15, 0.09]);
          }
        }
      }
    } else {
      const n = k.pick(6, 5, 3);
      for (let i = 0; i < n; i++) {
        const c = [((i + 0.5) / n - 0.5) * W + rng.range(-0.04, 0.04), 0.1, rng.range(-0.05, 0.05)];
        if (p.crop === 'cabbage') rosette(k, c, rng.range(0.2, 0.27), '#6f9f5c'); else tuft(k, c, 0.52, 0.17, '#5d9146', '#a9c96a', 5);
      }
    }
  },
});
