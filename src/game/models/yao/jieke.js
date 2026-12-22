// 借壳蟹: a hermit crab in an enamel mug that somebody threw away. Runs sideways, peeks out from under the rim,
// and when it is frightened there is only a mug.
import { makeRig } from '../../../assets/animals-kit.js';
import { rng } from '../../../modeler/math.js';
import { defineYao } from './define.js';
import { DEG, PAIR, blob, cheek, clamp, disc, face, faceBones, limb, lod, made, mix, skin, smoothstep, spot, turn, turned, twice } from './kit.js';
import { bump, habit, hold, key, max, wave } from './motion.js';

const CRAB = '#35aebd', DARK = '#1f7a94', PALE = '#ffe8c6', CORAL = '#ff7d5e', ENAMEL = '#fbf7ec', BLUE = '#2d62ab', IRON = '#3a3f52';
const R = 0.142, LEN = 0.25, TILT = 52; // the mug lies on its back, its mouth to the front
const seat = (mesh) => turn(mesh, { x: 90 + TILT, about: [0, LEN, 0], move: [0, 0.165 - LEN, 0.085] }); // from standing on its base to its place

function mug(level) {
  const parts = [], sides = lod(level, 20, 8);
  const enamel = (p) => (level === 2 ? (p.y ? ENAMEL : BLUE) : p.y > LEN - 0.016 ? BLUE : p.y < 0.014 ? mix(BLUE, ENAMEL, smoothstep(0.004, 0.014, p.y)) : mix('#d5dcea', ENAMEL, smoothstep(0, 0.14, p.y)));
  const profile = level === 2 ? [[0, 0], [R * 0.96, 0.006], [R, LEN], [R * 0.86, LEN - 0.01], [R * 0.8, 0.12]]
    : [[0, 0.004], [R * 0.86, 0], [R * 0.985, 0.012], [R, 0.03], [R, LEN * 0.5], [R, LEN - 0.018], [R * 1.07, LEN - 0.012], [R * 1.07, LEN + 0.004], [R * 0.95, LEN + 0.002], [R * 0.9, LEN - 0.05], [R * 0.7, 0.12]];
  const cup = turned(profile, { sides, rings: 0, paint: (p, { t }) => (t > (level === 2 ? 0.7 : 0.88) ? mix('#5c6684', '#2c3148', smoothstep(LEN, 0.14, p.y)) : enamel(p)) });
  parts.push(cup);
  // Handle on its left flank, towards the top.
  const h = [[0.128, LEN - 0.045, 0, 0.018], [0.2, LEN - 0.045, 0, 0.019], [0.225, LEN * 0.55, 0, 0.019], [0.2, 0.062, 0, 0.019], [0.128, 0.065, 0, 0.018]];
  parts.push(turn(limb(h, { sides: lod(level, 6, 3), rings: lod(level, 7, 3), caps: 1, flat: 0.8, face: [0, 0, 1], paint: (t) => mix(BLUE, ENAMEL, smoothstep(0.02, 0.2, t) * smoothstep(0.98, 0.8, t)) }), { y: -28 }));
  if (level < 2) {
    const hit = skin(cup), r = rng(7);
    // A red peony, the way they were printed, and the places where the enamel came off.
    for (const yaw of [180, 62]) {
      const at = spot(hit, { yaw, y: LEN * 0.5 });
      for (const [x, y] of [[-0.062, -0.034], [0.064, -0.028], [0.02, 0.066]]) parts.push(disc(at, { x, y, rx: 0.026, ry: 0.014, tilt: Math.atan2(y, x) / DEG, lift: 0.0025, rings: 1, sides: 6, paint: '#4f9b57' }));
      parts.push(disc(at, { rx: 0.053, lift: 0.004, rings: 2, sides: 10, form: (a) => 0.88 + 0.13 * Math.cos(a * 5), paint: (q) => (q < 0.1 ? '#ffd46a' : mix('#ff9a8a', '#dc3f44', smoothstep(0.1, 0.75, q))) }));
    }
    for (const [yaw, y, s] of [[150, 0.035, 0.02], [118, 0.2, 0.017], [-140, 0.21, 0.024], [-95, 0.06, 0.02], [-70, 0.19, 0.015], [215, 0.03, 0.014]]) {
      const k = r() * 6;
      parts.push(disc(spot(hit, { yaw, y }), { rx: s, ry: s * 0.8, lift: 0.0025, rings: 1, sides: level ? 5 : 8, form: (a) => 0.85 + 0.2 * Math.sin(a * 3 + k), paint: (q) => (q > 0.9 ? '#8a7468' : IRON) }));
    }
  }
  return parts.map((m) => made('enamel', seat(m)));
}

function build(level) {
  const parts = [], coat = (p) => mix(mix(DARK, CRAB, smoothstep(0.07, 0.15, p.y)), PALE, 0.95 * smoothstep(1.1, 0.6, Math.hypot(p.x / 0.1, (p.y - 0.098) / 0.052)) * smoothstep(0.1, 0.17, p.z));
  const body = blob([0, 0.13, 0.1], [0.125, 0.082, 0.112], { sides: lod(level, 14, 7), rings: lod(level, 7, 4), pow: 0.9, paint: DARK });
  for (const v of body.verts()) v.col = coat(v.p);
  // Eyes: two balls on fat stalks that look over the rim.
  const E = [0.066, 0.262, 0.182], balls = PAIR.map(([, s]) => blob([s * E[0], E[1], E[2]], [0.055, 0.058, 0.052], { sides: lod(level, 10, 5), rings: lod(level, 6, 3), paint: (p) => mix(CRAB, '#a6ecea', smoothstep(-0.02, 0.05, p.y)) }));
  const eyes = balls.map((b, i) => spot(skin(b), { yaw: (i ? -1 : 1) * 12, y: E[1] - 0.002, axis: [(i ? -1 : 1) * E[0], E[2]] })), hit = skin(body), mouth = spot(hit, { y: 0.128 });
  const pivot = [0, 0.2, -0.02];
  const rig = makeRig({
    turn: { axis: 'y', channel: 4 },
    soft: { parent: 'turn', pivot, axis: 'hide', channel: 9 },
    shell: { parent: 'turn', pivot: [0, 0.13, 0.08], axis: 'x', channel: 3 },
    body: { parent: 'soft', pivot: [0, 0.12, 0.03], axis: 'x', channel: 8 },
    ...twice('front', (s) => ({ parent: 'soft', pivot: [s * 0.1, 0.09, 0.08], axis: 'z', channel: s > 0 ? 0 : 1, gain: s })),
    ...twice('hind', (s) => ({ parent: 'soft', pivot: [s * 0.1, 0.09, 0.03], axis: 'z', channel: s > 0 ? 1 : 0, gain: s })),
    ...twice('arm', (s) => ({ parent: 'body', pivot: [s * 0.11, 0.12, 0.14], axis: 'x', channel: s > 0 ? 5 : 2, gain: -1 })),
    ...twice('claw', (s, n) => ({ parent: `arm${n}`, pivot: [s * 0.185, 0.115, s > 0 ? 0.235 : 0.245], axis: 'x', channel: 6, gain: -1 })),
    stalk: { parent: 'body', pivot: [0, 0.15, 0.13], axis: 'x', channel: 7 },
    ...faceBones('stalk', { eyes, mouth }),
  });
  rig.bones[rig.index.mouth].parent = rig.index.body;
  parts.push(...mug(level).map((m) => [m, 'shell']), [body, 'body'], ...balls.map((b) => [b, 'stalk']));
  for (const [n, s] of PAIR) {
    parts.push([limb([[s * 0.05, 0.155, 0.14, 0.034], [s * 0.064, 0.21, 0.168, 0.03], [s * E[0], 0.24, 0.178, 0.034]], { sides: lod(level, 8, 4), rings: lod(level, 2, 1), caps: 1, paint: (t) => mix(DARK, CRAB, t) }), 'stalk']);
    for (const [bone, z0, z1] of [['front', 0.09, 0.15], ['hind', 0.035, 0.02]]) {
      parts.push([limb([[s * 0.09, 0.085, z0, 0.026], [s * 0.168, 0.115, (z0 + z1) / 2, 0.026], [s * 0.225, 0.07, z1, 0.022], [s * 0.245, 0.012, z1 + 0.005, 0.012]], { sides: lod(level, 6, 3), rings: lod(level, 4, 2), caps: 1, paint: (t) => mix(mix(DARK, CRAB, smoothstep(0, 0.4, t)), CORAL, smoothstep(0.7, 0.95, t)) }), `${bone}${n}`]);
    }
    // One claw is much bigger: that is the one it waves.
    const k = s > 0 ? 1.45 : 1, cx = s * 0.182, cy = 0.108, cz = 0.2;
    parts.push([limb([[s * 0.1, 0.115, 0.13, 0.026], [s * 0.155, 0.1, 0.155, 0.024], [cx, cy, cz, 0.026]], { sides: lod(level, 6, 3), rings: lod(level, 3, 1), caps: 1, paint: (t) => mix(DARK, CRAB, t) }), `arm${n}`]);
    const jaw = (up) => limb([[cx, cy + up * 0.006 * k, cz, 0.03 * k], [cx + s * 0.004, cy + up * 0.021 * k, cz + 0.046 * k, 0.031 * k], [cx - s * 0.01 * k, cy + up * 0.024 * k, cz + 0.088 * k, 0.02 * k], [cx - s * 0.02 * k, cy + up * 0.008 * k, cz + 0.112 * k, 0.007 * k]], {
      sides: lod(level, 7, 4), rings: lod(level, 4, 2), caps: 1, flat: 0.72, face: [0, 1, 0], paint: (t) => mix(mix(CRAB, CORAL, smoothstep(0.1, 0.4, t)), '#ffd9b8', smoothstep(0.75, 1, t)),
    });
    parts.push([jaw(-1), `arm${n}`], [jaw(1), `claw${n}`]);
    if (level < 2) parts.push([cheek(spot(hit, { yaw: s * 36, y: 0.128, axis: [0, 0.1] }), 0.023, CORAL, coat, level, 0.9), 'body']);
  }
  for (const p of parts) if (p[1] !== 'shell') made('shell', p[0]);
  parts.push(...face(level, { eyes, mouth, rx: 0.037, ry: 0.044, iris: '#2a7fb0', home: 'body', smile: [0.02, 0.009], open: [0.024, 0.022] }));
  return { rig, parts };
}

function move(out, a, A) {
  const go = A.go, still = 1 - go, idle = a.anim === 'idle' ? still : 0, f = A.phase;
  // Every now and then it sinks into the mug, waits, and looks out again.
  const p = idle * habit(a, 11, 3.4, 0.2), duck = key(p, [0, 0, 0.1, 1, 0.42, 1, 0.56, 0.35, 0.72, 0.35, 0.86, 0]);
  const inside = clamp(max(A.hide, 0.82 * duck, 0.55 * A.doze), 0, 1);
  out[9] = 0.94 * inside;
  A.sink = 0.055 * smoothstep(0.5, 1, inside);
  const rattle = a.anim === 'guard' ? 0.05 * wave(A.t, 11) * (1 - smoothstep(0.3, 0.9, A.t)) : 0;
  // Sideways: the body turns across its way, the eyes keep looking ahead.
  const side = a.seed > 0.5 ? 1 : -1;
  out[4] = A.twist + side * 1.2 * go + 0.8 * still * A.look + 0.25 * A.sway + (a.anim === 'paw' ? 0.15 * wave(A.t, 2.6) : 0);
  A.lift += go * 0.018 * Math.abs(wave(f, 1)); A.roll += go * (0.09 * wave(f, 1) + side * 0.02 * A.speed);
  out[0] = go * 0.62 * wave(f) - 0.5 * A.sit + 0.35 * clamp(A.lift * 7) * still + 0.12 * A.gather;
  out[1] = go * 0.62 * wave(f, 1, 0.5) - 0.5 * A.sit + 0.35 * clamp(A.lift * 7) * still + 0.12 * A.gather;
  out[3] = -0.2 * inside - 0.1 * A.gather + 0.12 * A.strike + 0.3 * A.bob + 0.05 * still * wave(a.time, 0.42, a.seed) + rattle + 0.12 * A.sit - 0.3 * A.power * hold(A.u, 0.2);
  // The big claw waves, both snap.
  const greet = idle * (1 - inside) * habit(a, 7.3, 1.9, 0.62, 0.2), hi = hold(greet, 0.2), snap = max(0, wave(greet * 1.9, 2.1));
  out[5] = 1.25 * hi + 0.25 * hi * wave(greet * 1.9, 2.1) + 1.5 * A.cheer + 0.25 * A.cheer * wave(A.t, 3.8) + 1.3 * A.power + 0.5 * A.gather + key(A.strike, [-1, 1.3, 0, 0, 1, -0.1]) + 0.8 * A.startle - 0.35 * A.sit + 0.5 * A.munch + 0.4 * go;
  out[2] = 1.3 * A.cheer - 0.25 * A.cheer * wave(A.t, 3.8) + 1.2 * A.power + 0.4 * A.gather + 0.5 * max(0, -A.strike) + 0.7 * A.startle - 0.35 * A.sit + 0.5 * (1 - A.munch) * (a.anim === 'eat' ? 1 : 0) + 0.25 * go;
  out[6] = 0.75 * hi * snap + 0.7 * A.power + 0.8 * max(0, -A.strike) + 0.5 * A.cheer * (0.5 + 0.5 * wave(A.t, 3.8)) + 0.5 * A.startle + 0.3 * go * (0.5 + 0.5 * wave(f, 0.5)) + (a.anim === 'paw' ? 0.6 * max(0, wave(A.t, 2.6)) : 0) + 0.5 * idle * bump(habit(a, 4.1, 0.3, 0.8, 0.3)) + 0.7 * A.bite * (A.u < 0.42 ? 1 : 0);
  out[7] = 0.6 * A.bob + 0.12 * wave(a.time, 0.6, a.seed) * still - 0.25 * A.startle + 0.35 * A.sit + A.nod * 0.6 + 0.35 * bump(habit(a, 5.3, 0.6, 0.35, 0.3));
  out[8] = A.nod * 0.4 - 0.1 * A.strike;
}

defineYao({ id: 'jieke', height: 0.46, radius: 0.24, gait: { kind: 'walk', reach: [0.5, 2.1] }, build, move });
