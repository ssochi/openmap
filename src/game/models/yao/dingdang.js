// 叮当雀: a pebble that is an egg that is a bird. The two halves of the stone shell are its wings: it opens them like a
// cloak, claps them like a bell, glides on them, and closes them when it wants to be a stone.
import { Vector3 } from 'three';
import { PolyMesh, Vert } from '../../../modeler/index.js';
import { makeRig } from '../../../assets/animals-kit.js';
import { defineYao } from './define.js';
import { PAIR, cheek, clamp, disc, face, faceBones, limb, lod, mix, skin, smoothstep, spline, spot, turned, twice } from './kit.js';
import { bump, habit, hold, key, max, wave } from './motion.js';

const STONE = '#c6cedb', SHADE = '#8f9bb3', LIGHT = '#f6f9fc', GOLD = '#f0b63c', PEARL = '#ffe9b4', DOWN = '#fff6e2', CAP = '#526a92';
const EGG = [[0, 0.028], [0.105, 0.05], [0.158, 0.125], [0.168, 0.2], [0.15, 0.29], [0.1, 0.375], [0, 0.42]];
const SPINE = [0, 0.2, -0.155]; // the hinge, at the back

/** Half of the stone egg on side s: outside, inside and a golden edge that zigzags against the other half; the columns crowd there. */
function half(s, level) {
  const m = new PolyMesh(), rows = lod(level, 11, 4), cols = lod(level, 8, 3);
  const at = (i, j, d) => {
    const t = i / rows, [rad, y] = spline(EGG, t), zig = i % 2 ? 0.075 : -0.075, a = 0.04 + (Math.PI - 0.04) * (j / cols) ** 1.4 + (j === 0 ? zig * (i && i < rows ? 1 : 0) : 0);
    const k = Math.max(rad - d, 0), v = new Vert(new Vector3(s * Math.sin(a) * k, y + (d ? (y > 0.2 ? -d : d) * (rad < 0.09 ? 1 : 0.2) : 0), Math.cos(a) * k * 1.0));
    if (d) v.col = mix(PEARL, '#f7c869', smoothstep(0.3, 0.06, y));
    else v.col = mix(mix(SHADE, STONE, smoothstep(0.04, 0.2, y)), LIGHT, 0.75 * smoothstep(0.24, 0.4, y));
    if (j === 0) v.col = mix(GOLD, '#ffe08a', d ? 1 : 0);
    return v;
  };
  const out = [], inn = [];
  for (let i = 0; i <= rows; i++) { out.push(Array.from({ length: cols + 1 }, (_, j) => at(i, j, 0))); inn.push(Array.from({ length: cols + 1 }, (_, j) => at(i, j, 0.013))); }
  const quad = (...v) => { const q = v.filter((x, k) => v.findIndex((o) => o.p.distanceToSquared(x.p) < 1e-10) === k); if (q.length > 2) m.addFace(q, { smooth: true }); };
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) { quad(out[i][j], out[i][j + 1], out[i + 1][j + 1], out[i + 1][j]); quad(inn[i][j + 1], inn[i][j], inn[i + 1][j], inn[i + 1][j + 1]); }
    for (const j of [0, cols]) quad(out[i][j], inn[i][j], inn[i + 1][j], out[i + 1][j]);
  }
  return s < 0 ? m.flip(true) : m;
}

function build(level) {
  const parts = [], coat = (p) => mix(mix(DOWN, '#f3cf95', smoothstep(0.13, 0.05, p.y)), CAP, Math.max(smoothstep(0.29, 0.325, p.y + 0.2 * Math.abs(p.x) - 0.02), smoothstep(-0.02, -0.07, p.z)));
  const body = turned([[0, 0.05], [0.08, 0.055], [0.128, 0.115], [0.141, 0.19], [0.13, 0.27], [0.085, 0.345], [0, 0.375]], { sides: lod(level, 20, 8), rings: lod(level, 11, 5), paint: coat });
  const hit = skin(body), eyes = [1, -1].map((s) => spot(hit, { yaw: s * 30, y: 0.238 })), mouth = spot(hit, { y: 0.192 });
  const rig = makeRig({
    turn: { axis: 'y', channel: 4 },
    legs: { parent: 'turn', pivot: [0, 0.08, 0], axis: 'hide', channel: 2 },
    step: { parent: 'legs', pivot: [0, 0.08, 0], axis: 'x', channel: 3 },
    egg: { parent: 'turn', pivot: [0, 0.06, 0], axis: 'x', channel: 8 },
    bird: { parent: 'egg', pivot: [0, 0.2, -0.05], axis: 'hide', channel: 9 },
    head: { parent: 'bird', axis: 'y', channel: 7 },
    ...twice('lift', (s) => ({ parent: 'egg', pivot: [s * 0.03, 0.3, -0.1], axis: 'z', channel: 1, gain: s })),
    ...twice('wing', (s, n) => ({ parent: `lift${n}`, pivot: SPINE, axis: 'y', channel: 0, gain: s })),
    crest: { parent: 'head', pivot: [0, 0.36, 0], axis: 'x', channel: 6 },
    tail: { parent: 'bird', pivot: [0, 0.12, -0.11], axis: 'x', channel: 5 },
    ...faceBones('head', { eyes, mouth }),
  });
  parts.push([body, 'head']);
  for (const [n, s] of PAIR) {
    const shell = half(s, level);
    parts.push([shell, `wing${n}`]);
    // Freckles of a quail's egg.
    if (level < 2) for (const [yaw, y, r] of [[62, 0.3, 0.02], [98, 0.215, 0.027], [58, 0.13, 0.016], [140, 0.29, 0.024], [150, 0.13, 0.021], [118, 0.35, 0.012]]) {
      parts.push([disc(spot(skin(shell), { yaw: s * (yaw + s * 6), y }), { rx: r, ry: r * 0.82, tilt: yaw * 3, lift: 0.002, rings: 1, sides: level ? 5 : 8, form: (q) => 1 + 0.14 * Math.sin(q * 2 + yaw), paint: '#7484a3' }), `wing${n}`]);
    }
    // Three toes and a short leg.
    parts.push([limb([[s * 0.055, 0.075, 0, 0.018], [s * 0.06, 0.02, 0.005, 0.016]], { sides: lod(level, 6, 3), rings: 1, caps: 1, paint: '#d98a2b' }), s > 0 ? 'step' : 'legs']);
    for (const x of level === 2 ? [0] : [-0.6, 0, 0.6]) parts.push([limb([[s * 0.06, 0.016, -0.012, 0.015], [s * 0.06 + Math.sin(x) * 0.055, 0.015, 0.005 + Math.cos(x) * 0.055, 0.016]], { sides: lod(level, 6, 3), rings: 1, caps: 1, paint: (t) => mix('#d98a2b', GOLD, t) }), s > 0 ? 'step' : 'legs']);
    if (level < 2) parts.push([cheek(spot(hit, { yaw: s * 50, y: 0.196 }), 0.027, '#ff9a7e', coat, level, 0.85), 'head']);
  }
  // Beak above the mouth, a crest of three feathers, a short tail.
  parts.push([limb([[0, 0.212, 0.125, 0.024], [0, 0.211, 0.152, 0.02], [0, 0.199, 0.176, 0.008]], { sides: lod(level, 8, 4), rings: lod(level, 3, 1), caps: 1, flat: 0.8, face: [0, 1, 0], paint: (t, p, c) => mix('#d98a2b', GOLD, 0.6 + 0.4 * c) }), 'head']);
  for (const [x, h] of level === 2 ? [[0, 0.1]] : [[0, 0.105], [0.55, 0.07], [-0.55, 0.075]]) {
    const dx = Math.sin(x), dy = Math.cos(x);
    parts.push([limb([[dx * 0.01, 0.35, -0.005, 0.014], [dx * h * 0.55, 0.36 + dy * h * 0.5, -0.03, 0.026], [dx * h * 0.95, 0.36 + dy * h * 0.95, -0.02, 0.016], [dx * h * 1.1, 0.36 + dy * h * 1.05, 0.012, 0.005]], { sides: lod(level, 7, 4), rings: lod(level, 4, 2), caps: 1, flat: 0.45, paint: (t) => mix(CAP, GOLD, smoothstep(0.55, 0.95, t)) }), 'crest']);
  }
  for (const x of level === 2 ? [0] : [-0.5, 0, 0.5]) parts.push([limb([[x * 0.05, 0.12, -0.1, 0.022], [x * 0.12, 0.105, -0.19, 0.027], [x * 0.17, 0.115, -0.24, 0.014]], { sides: lod(level, 7, 4), rings: lod(level, 3, 2), caps: 1, flat: 0.45, face: [0, 1, 0], paint: (t) => mix(CAP, '#5f76a0', smoothstep(0.4, 0.9, t)) }), 'tail']);
  parts.push(...face(level, { eyes, mouth, rx: 0.036, ry: 0.045, iris: '#b07a1e', home: 'head', smile: [0, 0], open: [0.02, 0.02], ink: '#26222e' }));
  return { rig, parts };
}

function move(out, a, A) {
  const go = A.go, still = 1 - go, idle = a.anim === 'idle' ? still : 0, f = A.phase;
  // Glide: a few beats, then the wings stay out.
  const cycle = f % 4, beat = go * (1 - smoothstep(1.6, 2, cycle) + smoothstep(3.7, 4, cycle));
  const air = max(go, clamp(A.lift * 5) * (A.hide ? 0 : 1));
  A.lift += go * (0.2 + 0.02 * A.speed + 0.05 * wave(f, 1, -0.2) * beat + 0.04 * wave(f, 0.25));
  A.pitch -= go * (0.16 + 0.035 * A.speed); A.roll -= 0.9 * go * A.sway;
  // Idle: claps its halves twice, or shuts itself in for a nap that lasts two seconds.
  const c = idle * habit(a, 6.2, 1.1, 0.15), clap = c ? bump((c * 2) % 1) * hold(c, 0.1) : 0, z = idle * habit(a, 14.5, 3, 0.55), nap = key(z, [0, 0, 0.13, 1, 0.55, 1, 0.62, 0.8, 0.68, 1, 0.8, 0]);
  const shut = clamp(max(A.hide, nap, 0.8 * A.doze, a.anim === 'attack' ? key(A.u, [0.05, 0, 0.26, 1, 0.52, 1, 0.68, 0]) : 0));
  const flap = A.cheer * (0.5 + 0.5 * wave(A.t, 3.8));
  const rest = 0.72 + 0.05 * wave(a.time, 0.42, a.seed) * still;
  out[0] = (rest - 0.6 * clap + 0.55 * go + 0.4 * A.power + 0.35 * A.cheer + 0.2 * A.startle + 0.35 * A.bite) * (1 - shut) - 0.05 * shut * (a.anim === 'guard' ? max(0, 1 - A.t * 2) : 0);
  out[1] = (0.1 + go * (0.95 + 0.6 * beat * wave(f)) + 0.35 * clap + 0.95 * A.power + 0.3 * A.power * wave(A.t, 7) + 0.9 * flap + 0.45 * A.startle + 0.35 * air * still - 0.1 * A.sit - 0.6 * A.bob * still) * (1 - shut);
  out[2] = max(shut, 0.75 * go);
  out[3] = 1.2 * air - 0.9 * A.sit + 0.5 * idle * bump(habit(a, 5.1, 0.7, 0.4, 0.3)) * max(0, wave(a.time, 4)) + (a.anim === 'paw' ? -0.6 * max(0, wave(A.t, 2.6)) : 0);
  out[4] = A.twist; out[5] = 0.6 * A.bob - 0.25 * A.sit - 0.3 * go + 0.4 * A.startle + 0.25 * bump(habit(a, 3.3, 0.5, 0.7, 0.3)) * wave(a.time, 5);
  out[6] = 0.9 * A.bob + 0.6 * A.startle - 0.6 * go - 0.7 * A.sit - 0.35 * A.gather + 0.1 * wave(a.time, 0.7, a.seed);
  out[7] = (A.look * 0.9 + 0.35 * A.sway + 0.55 * idle * key(habit(a, 4.7, 2.4, 0.3, 0.25), [0, 0, 0.06, 1, 0.4, 1, 0.46, -0.7, 0.8, -0.7, 0.86, 0])) * (1 - shut);
  out[8] = A.nod * 0.7;
  out[9] = 0.17 * smoothstep(0.35, 0.9, shut);
  A.sink = 0.024 * smoothstep(0.5, 1, shut) * still;
}

defineYao({ id: 'dingdang', height: 0.46, radius: 0.22, lean: 0.35, gait: { kind: 'walk', reach: [0.85, 3] }, build, move });
