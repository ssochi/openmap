// 庆忌, called 黄盖儿: the courier. A tiny man in yellow under a yellow umbrella on a little horse, a parcel behind him.
import { makeRig } from '../../../assets/animals-kit.js';
import { defineYao } from './define.js';
import { PAIR, blob, cheek, disc, face, faceBones, limb, lod, mix, skin, smoothstep, spot, turned, twice } from './kit.js';
import { bump, habit, hold, key, max, wave } from './motion.js';

const COAT = '#ffc928', COAT2 = '#e08f1c', SKIN = '#ffd9b0', HAIR = '#3a2b2c', HORSE = '#fff4e2', HORSE2 = '#dcbfa0', MANE = '#b5673f', HOOF = '#6d4438', BOX = '#c9935a', TAPE = '#f6ead0', TROUSER = '#3f5f7f';

function build(level) {
  const parts = [], face0 = (p) => mix(SKIN, '#f4b98c', smoothstep(0.02, -0.06, p.y));
  const head = blob([0, 0.318, 0.02], [0.064, 0.058, 0.058], { sides: lod(level, 13, 6), rings: lod(level, 7, 3), paint: face0 }), hit = skin(head);
  const eyes = [1, -1].map((s) => spot(hit, { yaw: s * 28, y: 0.314, axis: [0, 0.02] })), mouth = spot(hit, { y: 0.29 });
  const rig = makeRig({
    turn: { axis: 'y', channel: 4 },
    ...twice('front', (s) => ({ parent: 'turn', pivot: [s * 0.036, 0.1, 0.065], axis: 'x', channel: s > 0 ? 0 : 1 })),
    ...twice('back', (s) => ({ parent: 'turn', pivot: [s * 0.036, 0.1, -0.075], axis: 'x', channel: s > 0 ? 2 : 3 })),
    neck: { parent: 'turn', pivot: [0, 0.15, 0.09], axis: 'x', channel: 5 },
    man: { parent: 'turn', pivot: [0, 0.18, 0], axis: 'x', channel: 6 },
    look: { parent: 'man', axis: 'y', channel: 7 },
    arm: { parent: 'man', pivot: [0.04, 0.245, 0.015], axis: 'z', channel: 9 },
    canopy: { parent: 'man', pivot: [-0.03, 0.42, -0.005], axis: 'y', channel: 8 },
    ...faceBones('look', { eyes, mouth }),
  });

  parts.push([head, 'look']);

  // Horse: a loaf on four pegs, a big soft head.
  parts.push([limb([[0, 0.135, -0.1, 0.058], [0, 0.135, 0, 0.06], [0, 0.145, 0.08, 0.056]], { sides: lod(level, 11, 5), rings: lod(level, 3, 1), caps: level ? 1 : 2, both: true, paint: (t, p) => mix(HORSE2, HORSE, smoothstep(0.08, 0.14, p.y)) }), 'turn']);
  parts.push([limb([[0, 0.155, 0.09, 0.043], [0, 0.205, 0.128, 0.036], [0, 0.245, 0.15, 0.036]], { sides: lod(level, 9, 5), rings: lod(level, 3, 1), caps: 1, paint: HORSE }), 'neck']);
  const nag = limb([[0, 0.262, 0.128, 0.036], [0, 0.254, 0.165, 0.04], [0, 0.232, 0.215, 0.035], [0, 0.222, 0.238, 0.03]], { sides: lod(level, 10, 5), rings: lod(level, 4, 1), caps: level ? 1 : 2, both: true, paint: (t) => mix(HORSE, '#f0a98a', smoothstep(0.62, 0.95, t) * 0.8) });
  parts.push([nag, 'neck']);
  parts.push([limb([[0, 0.3, 0.158, 0.012], [0, 0.302, 0.118, 0.024], [0, 0.25, 0.088, 0.025], [0, 0.19, 0.068, 0.016]], { sides: lod(level, 7, 4), rings: lod(level, 5, 2), caps: 1, both: true, paint: (t) => mix('#cf7f4e', MANE, t) }), 'neck']);
  parts.push([limb([[0, 0.165, -0.145, 0.018], [0, 0.165, -0.19, 0.026], [0, 0.105, -0.21, 0.026], [0, 0.06, -0.2, 0.01]], { sides: lod(level, 7, 3), rings: lod(level, 5, 2), caps: 1, paint: (t) => mix('#cf7f4e', MANE, t) }), 'turn']);
  for (const [n, s] of PAIR) {
    const e = spot(skin(nag), { yaw: s * 62, y: 0.262, axis: [0, 0.165] });
    parts.push([disc(e, { rx: 0.011, ry: 0.014, lift: 0.002, bulge: 0.003, rings: 1, sides: level ? 5 : 8, paint: HAIR }), 'neck']);
    if (level === 0) parts.push([disc(e, { x: 0.003, y: 0.005, rx: 0.0045, lift: 0.0055, rings: 1, sides: 5, paint: '#ffffff' }), 'neck']);
    if (level < 2) parts.push([limb([[s * 0.022, 0.29, 0.135, 0.011], [s * 0.032, 0.318, 0.135, 0.012], [s * 0.034, 0.342, 0.14, 0.004]], { sides: 4, rings: 2, caps: 1, flat: 0.6, paint: (t, p, c) => mix(HORSE, '#f0a98a', c > 0.4 ? 0.7 : 0) }), 'neck']);
    for (const [bone, z] of [['front', 0.066], ['back', -0.078]]) parts.push([limb([[s * 0.034, 0.12, z, 0.027], [s * 0.037, 0.06, z, 0.0215], [s * 0.038, 0.009, z + 0.002, 0.025]], { sides: lod(level, 7, 4), rings: lod(level, 2, 1), caps: level === 2 ? 1 : 2, end: 0.3, paint: (t, p) => mix(HORSE, HOOF, smoothstep(0.034, 0.026, p.y)) }), `${bone}${n}`]);
    // His legs hang down the saddle.
    parts.push([limb([[s * 0.035, 0.195, 0.012, 0.022], [s * 0.066, 0.175, 0.03, 0.02], [s * 0.07, 0.128, 0.03, 0.019], [s * 0.071, 0.112, 0.046, 0.018]], { sides: lod(level, 6, 3), rings: lod(level, 5, 2), caps: 1, paint: (t) => mix(TROUSER, '#f6f1e6', smoothstep(0.66, 0.74, t)) }), 'man']);
    if (level < 2) parts.push([cheek(spot(hit, { yaw: s * 50, y: 0.296, axis: [0, 0.02] }), 0.015, '#ff8a72', () => face0({ y: -0.02 }), level, 0.85), 'look']);
  }
  // Rain coat, arms, hair with a bun.
  parts.push([turned([[0, 0.175], [0.062, 0.176], [0.058, 0.2], [0.04, 0.25], [0.027, 0.275], [0, 0.28]], { sides: lod(level, 11, 6), rings: lod(level, 5, 3), paint: (p) => mix(COAT2, COAT, smoothstep(0.17, 0.205, p.y)) }), 'man']);
  parts.push([limb([[0.032, 0.254, 0.012, 0.017], [0.06, 0.226, 0.034, 0.017], [0.058, 0.208, 0.07, 0.015]], { sides: lod(level, 7, 3), rings: lod(level, 3, 1), caps: 1, paint: (t) => mix(COAT, SKIN, smoothstep(0.75, 0.82, t)) }), 'arm']);
  parts.push([limb([[-0.032, 0.254, 0.01, 0.017], [-0.066, 0.238, 0.03, 0.017], [-0.072, 0.268, 0.045, 0.015]], { sides: lod(level, 7, 3), rings: lod(level, 3, 1), caps: 1, paint: (t) => mix(COAT, SKIN, smoothstep(0.75, 0.82, t)) }), 'man']);
  parts.push([blob([0, 0.332, 0.006], [0.069, 0.055, 0.06], { sides: lod(level, 11, 6), rings: lod(level, 6, 3), shape: (p) => { const k = smoothstep(0, 0.03, p.z) * smoothstep(0.03, 0.012, p.y); p.z *= 1 - 0.9 * k; }, paint: (p) => mix(HAIR, '#6b4a42', 0.5 * smoothstep(0.02, 0.05, p.y)) }), 'look']);
  if (level < 2) parts.push([blob([0, 0.39, -0.012], [0.023, 0.02, 0.023], { sides: lod(level, 8, 5), rings: lod(level, 5, 3), paint: HAIR }), 'look']);

  // Parcel with its tape.
  const box = blob([0, 0.232, -0.098], [0.062, 0.05, 0.046], { sides: [12, 8, 4][level], rings: [6, 4, 3][level], pow: 0.28, shape: (p) => { const w = (v, r) => Math.sign(v) * Math.abs(v / r) ** 0.45 * r; p.x = w(p.x, 0.062); p.z = w(p.z, 0.046); }, paint: (p) => mix('#a87240', BOX, smoothstep(-0.05, 0.03, p.y)) });
  parts.push([box, 'turn']);
  if (level < 2) parts.push([blob([0, 0.232, -0.098], [0.014, 0.0515, 0.0475], { sides: 4, rings: 5, pow: 0.28, paint: TAPE }), 'turn']);

  // Umbrella: eight ribs, scalloped, a red bobble.
  const R = 0.165, H = 0.075, y0 = 0.425, cx = -0.03, ribs = 8, sides = level === 2 ? 8 : 16, off = (m) => m.translate(cx, y0, -0.005);
  const rings = level === 0 ? [1, 0.75, 0.4, 0] : [1, 0.6, 0];
  parts.push([off(turned(rings.map((r) => [r * R, 0]), { sides, rings: 0, shape: (p, { a }) => { const r = Math.hypot(p.x, p.z) / R, c = Math.abs(Math.sin((a * ribs) / 2)); p.y = H * (1 - r ** 2.1) + 0.014 * c * r * r * r; p.x *= 1 - 0.05 * c * r; p.z *= 1 - 0.05 * c * r; }, paint: (p, { a }) => { const r = Math.hypot(p.x, p.z) / R; return mix(mix('#ffe27a', COAT, smoothstep(0, 0.6, r)), COAT2, r > 0.95 ? 0.7 : Math.floor(((a + Math.PI) / Math.PI / 2) * ribs + 1e-6) % 2 ? 0.28 : 0); } })), 'canopy']);
  parts.push([off(blob([0, H + 0.008, 0], [0.013, 0.013, 0.013], { sides: lod(level, 7, 4), rings: lod(level, 4, 2), paint: '#e2533a' })), 'canopy']);
  parts.push([limb([[-0.072, 0.24, 0.045, 0.0075], [-0.066, 0.31, 0.035, 0.0075], [cx, y0 + H, -0.005, 0.0075]], { sides: level === 2 ? 3 : 5, rings: 2, caps: 1, paint: '#a5673a' }), 'man']);
  parts.push(...face(level, { eyes, mouth, rx: 0.0125, ry: 0.0175, iris: '#6a3a20', home: 'look', smile: [0.012, 0.006], open: [0.013, 0.013], lift: 0.002 }));
  return { rig, parts };
}

const STEP = [0, 0.5, 0.5, 0];
function move(out, a, A) {
  const go = A.go, still = 1 - go, idle = a.anim === 'idle' || a.anim === 'talk' ? still : 0, f = A.phase, run = smoothstep(2, 5, A.speed);
  for (let i = 0; i < 4; i++) { const own = wave(f, 1, STEP[i]), pair = wave(f, 1, i < 2 ? 0 : 0.45); out[i] = go * 0.75 * (own + (pair - own) * run); }
  const bounce = go * Math.abs(wave(f, run > 0.5 ? 0.5 : 1));
  A.lift += bounce * (0.018 + 0.045 * run); A.pitch += go * run * 0.1 * wave(f, 1, 0.2);
  // The horse nods and paws, he lifts his hat hand, the umbrella turns all the time.
  const greet = max(idle * hold(habit(a, 6.2, 1.8, 0.2, 0.2), 0.2), a.anim === 'talk' ? 0.5 + 0.5 * wave(A.t, 0.5) : 0, a.anim === 'wave' ? 1 : 0), graze = idle * hold(habit(a, 8.9, 2.4, 0.65, 0.3), 0.25);
  out[1] -= 0.7 * idle * bump(habit(a, 5.1, 0.8, 0.5, 0.3)) * max(0, wave(a.time, 3));
  if (a.anim === 'paw') out[0] = 0.6 * wave(A.t, 2.2) - 0.2;
  if (a.anim === 'attack' || A.power) { const up = max(A.power, max(0, -A.strike)); A.pitch += 0.3 * up; out[0] -= 0.8 * up; out[1] -= 0.6 * up; }
  if (A.sit || A.doze) { const k = max(A.sit, A.doze); out[0] = out[1] = -1.4 * k; out[2] = out[3] = 1.4 * k; A.sink = 0.07 * k; }
  out[4] = A.twist;
  out[5] = 0.5 * A.bob + 0.1 * wave(a.time, 0.4, a.seed) + 0.75 * graze + 0.35 * A.doze + 0.3 * A.sit + 0.5 * A.munch + 0.18 * go * wave(f, 2, 0.2) - 0.25 * A.startle - 0.3 * A.power;
  out[6] = 0.3 * A.bob + 0.12 * go * run - 0.12 * A.gather + 0.25 * A.hide + 0.18 * A.doze + 0.15 * A.sit - 0.12 * A.power + 0.1 * A.strike;
  out[7] = A.look * 0.9 + 0.3 * A.sway + 0.45 * idle * (1 - greet) * key(habit(a, 7.3, 2.2, 0.45, 0.2), [0, 0, 0.12, 1, 0.45, 1, 0.57, -1, 0.88, -1, 1, 0]);
  out[8] = ((a.time * 0.5 + f * go) % 1) * (Math.PI / 2); // a quarter turn looks like none: the panels repeat
  out[9] = greet * (2.1 + 0.4 * wave(a.time, 2.4)) + 2 * A.cheer + 0.3 * A.cheer * wave(A.t, 3.8) + 1.8 * A.power + 0.8 * A.startle + 0.9 * max(0, A.strike) + 0.5 * A.hide + 0.15 * go * wave(f, 2);
}

defineYao({ id: 'qingji', height: 0.51, radius: 0.22, lean: 0.8, gait: { kind: 'walk', reach: [0.42, 1.9] }, build, move });
