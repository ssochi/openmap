// 等等獭: a big grey-green otter dressed in lotus leaves, one for a cape and one for an umbrella. Runs upright and waves:
// wait for me! When it is hit it hides behind the leaf.
import { makeRig } from '../../../assets/animals-kit.js';
import { rng } from '../../../modeler/math.js';
import { defineYao } from './define.js';
import { PAIR, blob, blush, clamp, clumps, faceBones, graft, limb, made, mix, onSkin, plump, skin, smoothstep, spot, stroke, turned, twice, visage } from './kit.js';
import { bump, habit, hold, key, max, wave } from './motion.js';

const FUR = '#7fb0b0', DARK = '#3f6f80', DEEP = '#2c5063', CREAM = '#ffe8c4', LEAF = '#62b552', VEIN = '#c4ea96', EDGE = '#2f8450', UNDER = '#a5d987', PINK = '#ff9fae', PAW = '#d9a888';
const SLEEK = 'skin', WAX = 'skin'; // a faint, wide sheen and light that bleeds through; anything glossier looks like plastic

/**
 * A lotus leaf round the y axis as one closed skin: dished, its veins raised, the edge waving and rolled over, paler below.
 *   rows    [[r 0..1, lift, side: 1 = upper, -1 = lower face], ...] from one end of the skin to the other
 *   place   (a, r, vein 0..1) -> [distance from the axis, height] at angle a
 */
function leafSkin(level, { rows, sides, veins, place }) {
  const pale = (a) => (level ? 0 : smoothstep(0.55, 1, Math.cos(a * veins)));
  return turned(rows.map((_, i) => [1, i]), {
    sides, rings: 0,
    shape: (p, { a, t }) => { const [r, lift] = rows[Math.round(t * (rows.length - 1))], [w, y] = place(a, r, pale(a)); p.set(Math.sin(a) * w, y + lift, Math.cos(a) * w); },
    paint: (p, { a, t }) => {
      const [r, , side] = rows[Math.round(t * (rows.length - 1))];
      if (side < 0) return mix(mix(UNDER, VEIN, 0.6 * pale(a)), LEAF, 0.35 * smoothstep(0.5, 1, r));
      const base = mix(mix('#8fd069', LEAF, smoothstep(0.05, 0.45, r)), EDGE, 0.85 * smoothstep(0.6, 0.97, r));
      return mix(mix(base, VEIN, pale(a) * (0.85 - 0.6 * r)), '#a9dd7c', r > 0.99 ? 0.75 : 0);
    },
  });
}

function build(level) {
  const parts = [], add = (surface, mesh, bone) => { parts.push([made(surface, mesh), bone]); return mesh; }, r = rng(8);
  const coat = (p) => {
    const belly = smoothstep(1.12, 0.62, Math.hypot(p.x / 0.13, (p.y - 0.2) / 0.175)) * smoothstep(0, 0.08, p.z), jaw = smoothstep(1.16, 0.7, Math.hypot(p.x / 0.13, (p.y - 0.47) / 0.078)) * smoothstep(0, 0.08, p.z);
    const c = mix(mix(FUR, DARK, clamp(0.85 * smoothstep(0.05, -0.11, p.z) + 0.6 * smoothstep(0.56, 0.665, p.y) + 0.4 * smoothstep(0.15, 0.05, p.y))), DEEP, 0.55 * smoothstep(0.6, 0.68, p.y) * smoothstep(0.1, -0.05, p.z));
    return mix(mix(c, '#f3cf9e', belly * 0.92), CREAM, jaw);
  };
  const body = turned([[0, 0.045], [0.1, 0.05], [0.158, 0.12], [0.156, 0.21], [0.128, 0.3], [0.122, 0.365], [0.162, 0.45], [0.18, 0.54], [0.158, 0.625], [0.1, 0.673], [0.045, 0.685], [0, 0.687]], {
    sides: [28, 17, 8][level], rings: [18, 13, 7][level], sz: 0.95, paint: coat,
    // Full cheeks, a soft belly.
    shape: (p) => { const c = smoothstep(0.08, 0, Math.abs(p.y - 0.485)) * smoothstep(0.05, 0.14, Math.abs(p.x)); p.x *= 1 + 0.08 * c; if (p.z > 0) p.z += 0.016 * smoothstep(0.1, 0, Math.abs(p.y - 0.17)); },
  });
  plump(level, body);
  const hit = skin(body);
  const eyes = [1, -1].map((s) => spot(hit, { yaw: s * 31, y: 0.55 })), mouth = spot(hit, { y: 0.455 });
  const hand = [-0.235, 0.47, 0.11], top = [-0.11, 0.835, 0.02];
  const rig = makeRig({
    turn: { axis: 'y', channel: 4 },
    ...twice('foot', (s) => ({ parent: 'turn', pivot: [s * 0.085, 0.1, 0], axis: 'x', channel: s > 0 ? 0 : 1 })),
    tail: { parent: 'turn', pivot: [0, 0.1, -0.12], axis: 'y', channel: 2 },
    torso: { parent: 'turn', pivot: [0, 0.1, 0], axis: 'x', channel: 8 },
    head: { parent: 'torso', pivot: [0, 0.4, 0], axis: 'y', channel: 7 },
    ear: { parent: 'head', pivot: [0, 0.61, -0.02], axis: 'x', channel: 9 },
    armL: { parent: 'torso', pivot: [0.12, 0.35, 0.02], axis: 'z', channel: 5 },
    armR: { parent: 'torso', pivot: [-0.12, 0.35, 0.02], axis: 'x', channel: 6 },
    leaf: { parent: 'armR', pivot: hand, axis: 'x', channel: 3 },
    ...faceBones('head', { eyes, mouth }),
  });
  // Sleek, wet fur: no nap, a soft sheen.
  add(SLEEK, body, (p) => (p.y > 0.34 ? ['head', smoothstep(0.35, 0.45, p.y)] : ['torso', 1]));

  // Cape: a leaf with a hole for the neck, falling in folds to a rolled hem.
  const fold = (a, k) => k * (Math.cos(a * 7 + 0.4) + 0.35 * Math.cos(a * 4 + 1));
  add(WAX, leafSkin(level, {
    veins: 14, sides: [56, 21, 9][level],
    rows: [[[0.0, 0, 1], [0.1, 0.007, 1], [0.35, 0, 1], [0.7, 0, 1], [0.96, 0.003, 1], [1, -0.006, 1], [0.95, -0.012, -1], [0.6, -0.011, -1]], [[0, 0, 1], [0.35, 0, 1], [0.95, 0, 1], [0.9, -0.012, -1]], [[0, 0, 1], [1, 0, 1]]][level],
    place: (a, q, v) => [0.114 + 0.097 * q ** 0.85 + fold(a, 0.015 * q * q) + 0.0015 * v, 0.418 - 0.125 * q ** 1.35 - 0.05 * q * q * (0.5 - 0.5 * Math.cos(a * 7 + 0.4)) * 0.6 - 0.012 * Math.cos(a) * q],
  }), 'torso');

  // Umbrella: a big leaf on its own stem, with a dimple over the stem.
  const R = 0.335, place = (m) => m.rotateZ(0.12).rotateX(-0.08).translate(...top);
  const rise = (a, q) => 0.088 * (1 - q ** 2.1) - 0.022 * Math.exp(-((q / 0.13) ** 2)) + 0.022 * q ** 4 * Math.sin(a * 5 + 0.5) + 0.012 * q ** 5 * Math.sin(a * 3 + 2);
  const wide = (a, q) => R * q * (1 + q * q * (0.035 * Math.cos(a * 5) + 0.02 * Math.cos(a * 9 + 1) - 0.15 * Math.exp(-((Math.atan2(Math.sin(a - 0.5), Math.cos(a - 0.5)) / 0.16) ** 2))));
  add(WAX, place(leafSkin(level, {
    veins: 13, sides: [48, 22, 9][level],
    rows: [[[0, -0.012, -1], [0.55, -0.01, -1], [0.96, -0.009, -1], [1, 0.002, 1], [0.965, 0.011, 1], [0.88, 0.003, 1], [0.6, 0, 1], [0.24, 0, 1], [0.08, 0, 1], [0, 0, 1]], [[0, -0.012, -1], [0.7, -0.01, -1], [1, 0, 1], [0.86, 0.004, 1], [0.45, 0, 1], [0, 0, 1]], [[1, 0, 1], [0.55, 0, 1], [0, 0, 1]]][level],
    place: (a, q, v) => [Math.max(1e-4, wide(a, q)), rise(a, q) + 0.003 * v * smoothstep(0.02, 0.2, q) * (1 - q)],
  })), 'leaf');
  add(SLEEK, limb([[hand[0] + 0.02, 0.365, 0.12, 0.015], [hand[0], hand[1], hand[2], 0.0145], [-0.2, 0.66, 0.075, 0.0135], [-0.142, 0.79, 0.04, 0.0145], [top[0] - 0.004, top[1] + 0.062, top[2], 0.024]], { sides: [8, 5, 3][level], rings: [12, 5, 2][level], caps: level ? 1 : 2, both: true, end: 0.6, paint: (t, p, c) => mix(mix('#c9e59a', '#6cae52', smoothstep(0, 0.14, t)), UNDER, 0.6 * smoothstep(0.8, 1, t) + 0.15 * c) }), 'leaf');
  // Rain has pearled on the leaf.
  if (level === 0) for (const [a, q, s] of [[0.75, 0.55, 0.017], [1.25, 0.66, 0.01]]) add('glass', place(blob([Math.sin(a) * wide(a, q), rise(a, q) + s * 0.35, Math.cos(a) * wide(a, q)], [s, s * 0.72, s], { sides: 9, rings: 5, paint: (p) => mix('#57b36a', '#c9f5c8', smoothstep(0.1, 0.9, p.y / s)) })), 'leaf');

  // The snout: two soft puffs, a chin, a broad wet nose, a few whiskers.
  const lip = (p) => mix('#efc999', CREAM, smoothstep(-0.03, 0.012, p.y));
  if (level === 2) add('velvet', blob([0, 0.49, 0.152], [0.068, 0.042, 0.042], { sides: 6, rings: 3, paint: lip }), 'head');
  else for (const s of [1, -1]) add('velvet', graft(blob([s * 0.03, 0.488, 0.158], [0.043, 0.035, 0.037], { sides: level ? 8 : 15, rings: level ? 5 : 8, paint: lip }), body, 0.014), 'head');
  add('wet', blob([0, 0.519, 0.19], [0.029, 0.019, 0.017], { sides: [16, 7, 4][level], rings: [9, 4, 2][level], paint: (p) => mix('#33222c', '#7d5a64', smoothstep(-0.004, 0.018, p.y)), shape: (p) => { p.x *= 1 + 0.25 * smoothstep(-0.01, 0.012, p.y); } }), 'head');
  for (const [n, s] of PAIR) {
    if (level === 0) for (const k of [0, 1, 2]) add('hair', limb([[s * 0.052, 0.496 - k * 0.012, 0.178, 0.002], [s * 0.105, 0.502 - k * 0.022, 0.178, 0.0017], [s * 0.15, 0.49 - k * 0.032, 0.155, 0.0006]], { sides: 3, rings: 3, caps: 1, paint: '#f3e6cc' }), 'head');
    add('velvet', graft(blob([s * 0.135, 0.632, -0.02], [0.041, 0.041, 0.026], { sides: [11, 7, 4][level], rings: [7, 5, 3][level], paint: (p) => mix(DARK, PINK, smoothstep(0.006, 0.02, p.z) * smoothstep(0.031, 0.02, Math.hypot(p.x, p.y))), shape: (p) => { if (level < 2 && p.z > 0) p.z -= 0.02 * smoothstep(0.03, 0.0, Math.hypot(p.x, p.y)); } }), body, 0.014), 'ear');
    // Webbed feet: a sole with three round toes.
    add(SLEEK, graft(limb([[s * 0.075, 0.075, -0.035, 0.056], [s * 0.088, 0.045, 0.005, 0.05], [s * 0.096, 0.034, 0.06, 0.047], [s * 0.1, 0.03, 0.105, 0.044]], { sides: [12, 7, 4][level], rings: [5, 3, 1][level], caps: [2, 1, 1][level], both: true, flat: 0.72, face: [0, 1, 0], paint: (t) => mix(DARK, PAW, smoothstep(0.4, 0.8, t)) }), body, 0.03), `foot${n}`);
    if (level === 0) for (const k of [-1, 0, 1]) add(SLEEK, limb([[s * 0.1 + k * 0.022, 0.032, 0.1, 0.02], [s * 0.101 + k * 0.032, 0.025, 0.143 - Math.abs(k) * 0.008, 0.0175]], { sides: 7, rings: 1, caps: 2, both: true, paint: (t) => mix(PAW, '#f0c4a4', t) }), `foot${n}`);
    if (level < 2) add('velvet', blush(level, spot(hit, { yaw: s * 49, y: 0.487 }), 0.042, '#ff8a74', coat, 0.75), 'head');
  }
  // Arms with a wrist and stubby fingers.
  const arm = (rows, bone, tips) => {
    add(SLEEK, graft(limb(rows, { sides: [12, 7, 4][level], rings: [8, 5, 2][level], caps: [2, 1, 1][level], paint: (t) => mix(FUR, DARK, smoothstep(0.45, 0.85, t)) }), body, 0.03), bone);
    if (level === 0) for (const [from, to] of tips) add(SLEEK, limb([[...from, 0.017], [...to, 0.0135]], { sides: 6, rings: 1, caps: 2, both: true, paint: (t) => mix(DARK, DEEP, t) }), bone);
  };
  arm([[0.085, 0.355, 0.015, 0.05], [0.148, 0.335, 0.035, 0.042], [0.198, 0.297, 0.062, 0.036], [0.237, 0.25, 0.09, 0.042]], 'armL', [[[0.225, 0.235, 0.115], [0.228, 0.205, 0.13]], [[0.25, 0.23, 0.105], [0.259, 0.2, 0.116]], [[0.213, 0.255, 0.115], [0.198, 0.245, 0.142]]]);
  arm([[-0.085, 0.355, 0.015, 0.05], [-0.15, 0.352, 0.04, 0.042], [-0.205, 0.385, 0.08, 0.037], [hand[0], hand[1] - 0.02, hand[2], 0.042]], 'armR', [[[hand[0] - 0.022, 0.45, 0.13], [hand[0] + 0.004, 0.452, 0.15]], [[hand[0] - 0.022, 0.478, 0.127], [hand[0] + 0.004, 0.482, 0.147]], [[hand[0] + 0.028, 0.468, 0.113], [hand[0] + 0.018, 0.478, 0.14]]]);
  add(SLEEK, graft(limb([[0, 0.15, -0.07, 0.1], [0, 0.105, -0.15, 0.082], [0, 0.066, -0.24, 0.064], [0.004, 0.053, -0.33, 0.049], [0.01, 0.07, -0.41, 0.03], [0.014, 0.092, -0.45, 0.013]], { sides: [14, 8, 4][level], rings: [8, 6, 2][level], caps: level ? 1 : 2, flat: 0.72, face: [0, 1, 0], paint: (t, p, c) => mix(mix(DARK, DEEP, smoothstep(0.2, 1, t)), '#5c93a0', 0.3 * smoothstep(0.2, 1, c)) }), body, 0.05), 'tail');

  if (level < 2) {
    // Fur that the rain has gathered into points: a cowlick on the crown, the cheeks.
    const wetFur = [], tuft = (yaw, y, dir, len, w, more = {}) => { const at = onSkin(hit, yaw, y); if (at) wetFur.push({ ...at, dir, len: len * r.range(0.92, 1.08), w: w * (level ? 1.3 : 1), thick: 0.65, sink: 0.35, lift: 0.2, fall: 0, tone: r(), ...more }); };
    for (const [yaw, y, len, lean, w] of level ? [[0, 0.65, 0.13, 0.5, 0.03]] : [[-16, 0.645, 0.1, 0.1, 0.026], [16, 0.64, 0.12, 1.1, 0.028], [1, 0.65, 0.15, 0.55, 0.032]]) tuft(yaw, y, [lean * 0.7, 1, 0], len, w, { lift: 0.3, side: -0.35, curl: -1.3, sink: 0.45 });
    for (const s of [1, -1]) for (const [yaw, y, len] of level ? [[74, 0.47, 0.095]] : [[72, 0.49, 0.085], [78, 0.455, 0.09]]) tuft(s * yaw, y, [s * 0.3, -0.7, -0.8], len, 0.029, { lift: 0.24, side: s * 0.2, curl: s * 0.6 });
    for (const m of clumps(level, hit, wetFur, (t, tone, p, c) => mix(coat(p), p.y > 0.58 ? mix(DEEP, DARK, 0.5 + 0.5 * c) : FUR, smoothstep(0.05, 0.8, t) * (0.6 + 0.3 * tone)), { sides: [6, 4, 3] })) add(SLEEK, m, 'head');
  }
  if (level < 2) {
    const line = (points) => parts.push([stroke(mouth, points, 0.008, '#3a2024', { lift: 0.004, steps: level ? 3 : 7 }), 'head']);
    line([[-0.034, 0.008], [-0.018, -0.006], [0, -0.01], [0.018, -0.006], [0.034, 0.008]]);
  }
  parts.push(...visage(level, { eyes, mouth, rx: 0.04, ry: 0.052, iris: '#2f8f9a', home: 'head', smile: [0, 0], open: [0.036, 0.036] }));
  return { rig, parts };
}

function move(out, a, A) {
  const go = A.go, still = 1 - go, idle = a.anim === 'idle' ? still : 0, f = A.phase, run = smoothstep(2.5, 6.5, A.speed);
  // Runs like somebody who has missed the bus: short legs, one arm calling, the leaf streaming behind.
  out[0] = go * (0.75 + 0.25 * run) * wave(f); out[1] = -out[0];
  A.lift += go * (0.03 + 0.04 * run) * Math.abs(wave(f)); A.roll += go * 0.13 * wave(f, 1, 0.12); A.pitch -= go * (0.08 + 0.16 * run); A.twist += go * 0.16 * wave(f, 1, 0.1);
  A.squash *= 1 + 0.04 * go * wave(f, 2, 0.1);
  if (go * run > 0.5) A.mouth = max(A.mouth, 0.55 + 0.45 * wave(a.time, 1.3));
  // Idle: spins no coin, but tips the leaf to look at the sky, scratches its belly, waves.
  const sky = idle * hold(habit(a, 8.8, 2.6, 0.25), 0.2), greet = idle * hold(habit(a, 7.1, 1.8, 0.7, 0.25), 0.2), rub = idle * hold(habit(a, 6.1, 1.6, 0.05, 0.4), 0.25);
  if (greet > 0.5 && A.face === 'calm') { A.face = 'happy'; A.mouth = 0.6; }
  const call = max(greet, go * run);
  out[2] = 0.7 * A.sway + 0.3 * wave(a.time, 0.4, a.seed) * still + 0.35 * go * wave(f, 1, 0.3) + 0.5 * A.cheer * wave(A.t, 1.9);
  out[3] = 0.5 * A.bob - 0.3 * go * run + 0.05 * wave(a.time, 0.5, a.seed) - 0.3 * sky + 1.35 * A.hide - 0.35 * A.power + 0.6 * A.gather + 0.95 * max(0, A.strike) - 0.5 * max(0, -A.strike) + 0.25 * A.sit + 0.35 * A.doze - 0.25 * A.startle;
  out[4] = A.twist;
  out[5] = 0.06 * wave(a.time, 0.42, a.seed) + call * (1.95 + 0.45 * wave(a.time, 2.4)) + 1.9 * A.cheer + 0.3 * A.cheer * wave(A.t, 3.8) + 1.6 * A.power + 0.9 * A.startle - 0.45 * rub + 0.12 * rub * wave(a.time, 3) + 0.9 * A.munch + 0.5 * go * (1 - run) * wave(f, 1, 0.5) - 0.3 * A.sit + 0.4 * max(0, -A.strike) - 0.5 * A.hide;
  out[6] = -0.35 * A.cheer * (0.5 + 0.5 * wave(A.t, 3.8)) + 0.55 * A.hide - 0.45 * max(0, -A.strike) + 0.55 * max(0, A.strike) - 0.35 * A.power + 0.15 * go * wave(f, 2) + 0.12 * A.sit;
  out[7] = A.look * 0.9 + 0.35 * A.sway + 0.4 * idle * key(habit(a, 6.7, 2.2, 0.5, 0.3), [0, 0, 0.1, 1, 0.45, 1, 0.56, -0.8, 0.88, -0.8, 1, 0]);
  out[8] = A.nod * 0.35 - 0.14 * sky + 0.08 * A.strike;
  out[9] = 0.6 * A.bob - 0.3 * A.hide - 0.3 * A.sit + 0.3 * bump(habit(a, 3.3, 0.35, 0.4, 0.2));
  if (A.sit) { out[0] = out[1] = -1.15 * A.sit; A.sink = 0.045 * A.sit; }
  if (A.doze) { out[0] = out[1] = -1.1 * A.doze; A.sink = 0.04 * A.doze; }
  const air = clamp(A.lift * 5) * still;
  out[0] += 0.45 * air; out[1] += 0.6 * air;
}

defineYao({ id: 'dengdengta', height: 0.97, radius: 0.32, lean: 0.25, far: 110, gait: { kind: 'walk', reach: [0.7, 2.5] }, build, move });

