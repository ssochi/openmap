// 等等獭: a big grey-green otter dressed in lotus leaves, one for a cape and one for an umbrella. Runs upright and waves:
// wait for me! When it is hit it hides behind the leaf.
import { makeRig } from '../../../assets/animals-kit.js';
import { defineYao } from './define.js';
import { PAIR, blob, cheek, clamp, face, faceBones, limb, lod, mix, skin, smoothstep, spot, turned, twice } from './kit.js';
import { bump, habit, hold, key, max, wave } from './motion.js';

const FUR = '#86b0ac', DARK = '#4f7d86', CREAM = '#fff0d6', LEAF = '#6fbf55', VEIN = '#b9e58a', EDGE = '#3f9150', UNDER = '#a9dd8c', STEM = '#6aa84f', PINK = '#ff9fae';

/** A lotus leaf round the y axis: dished, wavy, veins from the middle. */
const lotus = (level, R, y, dish, cut, petals) => turned([[1, 0], [1, 0.34], [1, 0.72], [1, 1]].slice(level === 2 ? 1 : 0), {
  sides: lod(level, 26, 10), rings: 0,
  shape: (p, { a, t }) => {
    const r = level === 2 ? [1, 0.6, 0.0][Math.round(t * 2)] : [1, 0.72, 0.3, 0][Math.round(t * 3)], notch = cut * Math.exp(-((Math.abs(a) - 0) ** 2) / 0.03);
    const w = R * r * (1 + (r === 1 ? 0.05 * Math.cos(a * petals) - notch : 0));
    p.set(Math.sin(a) * w, y + dish * (1 - r ** 2.2) + (r === 1 ? 0.016 * Math.sin(a * petals) : 0), Math.cos(a) * w);
  },
  paint: (p, { a }) => { const q = Math.hypot(p.x, p.z) / R, v = Math.cos(a * 13) > 0.55 ? 1 : 0; return mix(mix(mix(VEIN, LEAF, smoothstep(0.02, 0.4, q)), EDGE, smoothstep(0.75, 1, q)), VEIN, 0.55 * v * (1 - q) + (q < 0.1 ? 0.6 : 0)); },
});

function build(level) {
  const parts = [];
  const coat = (p) => {
    const belly = smoothstep(1.08, 0.7, Math.hypot(p.x / 0.105, (p.y - 0.2) / 0.17)) * smoothstep(0, 0.07, p.z), jaw = smoothstep(1.12, 0.72, Math.hypot(p.x / 0.13, (p.y - 0.475) / 0.075)) * smoothstep(0, 0.07, p.z);
    return mix(mix(FUR, DARK, 0.8 * smoothstep(0.02, -0.11, p.z) + 0.5 * smoothstep(0.58, 0.66, p.y) + 0.35 * smoothstep(0.14, 0.05, p.y)), CREAM, Math.max(belly, jaw));
  };
  const body = turned([[0, 0.045], [0.1, 0.05], [0.158, 0.12], [0.156, 0.21], [0.128, 0.3], [0.122, 0.365], [0.162, 0.45], [0.178, 0.54], [0.148, 0.635], [0.08, 0.675], [0, 0.685]], { sides: lod(level, 20, 8), rings: lod(level, 14, 7), sz: 0.95, paint: coat });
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
  parts.push([body, (p) => (p.y > 0.34 ? ['head', smoothstep(0.35, 0.45, p.y)] : ['torso', 1])]);

  // Cape: a leaf with a hole for the neck.
  parts.push([turned(level === 2 ? [[0.12, 0.415], [0.2, 0.3]] : [[0.112, 0.418], [0.142, 0.398], [0.178, 0.345], [0.205, 0.285]], {
    sides: lod(level, 22, 9), rings: 0, sz: 0.94, shape: (p, { a, t }) => { const low = p.y < 0.3 ? 1 : 0; p.y += low * 0.022 * Math.cos(a * 8); },
    paint: (p, { a, t }) => mix(mix(EDGE, LEAF, smoothstep(0, 0.35, t)), VEIN, smoothstep(0.75, 1, t) + (Math.cos(a * 11) > 0.6 ? 0.35 : 0)),
  }), 'torso']);

  // Umbrella.
  const leaf = lotus(level, 0.335, 0, 0.09, 0.14, 7), place = (m) => m.rotateZ(0.12).rotateX(-0.08).translate(...top);
  parts.push([place(leaf), 'leaf']);
  if (level < 2) parts.push([place(turned([[0.305, 0.002], [0.17, 0.045], [0, 0.074]], { sides: lod(level, 13, 8), rings: 0, paint: (p) => mix(UNDER, VEIN, smoothstep(0.2, 0, Math.hypot(p.x, p.z))) })), 'leaf']);
  parts.push([limb([[hand[0] + 0.02, 0.37, 0.12, 0.014], [hand[0], hand[1], hand[2], 0.015], [-0.195, 0.66, 0.075, 0.015], [top[0], top[1] + 0.065, top[2], 0.017]], { sides: lod(level, 6, 3), rings: lod(level, 5, 2), caps: 1, paint: (t) => mix('#8fc963', STEM, t) }), 'leaf']);

  const muzzle = blob([0, 0.49, 0.152], [0.068, 0.042, 0.042], { sides: lod(level, 12, 6), rings: lod(level, 6, 3), paint: (p) => mix('#f0d3ae', CREAM, smoothstep(-0.03, 0.01, p.y)) });
  parts.push([muzzle, 'head'], [blob([0, 0.517, 0.187], [0.026, 0.018, 0.016], { sides: lod(level, 8, 4), rings: lod(level, 4, 2), paint: (p) => mix('#3a2a34', '#7a5a62', smoothstep(0, 0.016, p.y)) }), 'head']);
  for (const [n, s] of PAIR) {
    parts.push([blob([s * 0.138, 0.63, -0.02], [0.04, 0.04, 0.024], { sides: lod(level, 9, 4), rings: lod(level, 5, 3), paint: (p) => mix(DARK, PINK, smoothstep(0.006, 0.018, p.z) * smoothstep(0.03, 0.01, Math.hypot(p.x, p.y))) }), 'ear']);
    parts.push([limb([[s * 0.085, 0.045, -0.04, 0.046], [s * 0.095, 0.036, 0.05, 0.048], [s * 0.1, 0.03, 0.12, 0.043]], { sides: lod(level, 9, 4), rings: lod(level, 3, 1), caps: level ? 1 : 2, both: true, flat: 0.75, face: [0, 1, 0], paint: (t) => mix(DARK, '#e9b98f', smoothstep(0.45, 0.9, t) * 0.75) }), `foot${n}`]);
    if (level < 2) parts.push([cheek(spot(hit, { yaw: s * 50, y: 0.485 }), 0.031, '#ff9a86', coat, level, 0.8), 'head']);
  }
  const arm = (rows) => limb(rows, { sides: lod(level, 8, 4), rings: lod(level, 5, 2), caps: level ? 1 : 2, paint: (t) => mix(FUR, DARK, smoothstep(0.55, 0.85, t)) });
  parts.push([arm([[0.105, 0.36, 0.02, 0.042], [0.185, 0.31, 0.05, 0.038], [0.235, 0.25, 0.09, 0.042]]), 'armL']);
  parts.push([arm([[-0.105, 0.36, 0.02, 0.042], [-0.19, 0.365, 0.07, 0.038], [hand[0], hand[1] - 0.02, hand[2], 0.042]]), 'armR']);
  parts.push([limb([[0, 0.12, -0.1, 0.075], [0, 0.07, -0.21, 0.066], [0, 0.05, -0.33, 0.05], [0.01, 0.075, -0.43, 0.022]], { sides: lod(level, 9, 4), rings: lod(level, 6, 2), caps: 1, flat: 0.7, face: [0, 1, 0], paint: (t) => mix(DARK, '#2f4f5f', t) }), 'tail']);
  parts.push(...face(level, { eyes, mouth, rx: 0.04, ry: 0.052, iris: '#2f8f9a', home: 'head', smile: [0.03, 0.013], open: [0.036, 0.036] }));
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

