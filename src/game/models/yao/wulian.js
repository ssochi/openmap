// 捂脸团: a ball of clay with two seed leaves on its tip that hides its face behind two big hands and peeks through its fingers.
// Rolls when it is in a hurry and always comes to rest the right way up.
import { Vector3 } from 'three';
import { makeRig } from '../../../assets/animals-kit.js';
import { defineYao } from './define.js';
import { PAIR, blob, blush, clamp, faceBones, gaze, limb, lod, made, mix, skin, smoothstep, spot, turned, twice } from './kit.js';
import { TAU, bump, habit, hold, key, lerp, max, wave } from './motion.js';

const CLAY = '#f2b77e', DEEP = '#b9704c', PALE = '#ffe8c4', GLOW = '#ffd29a', HAND = '#dd8659', TIP = '#b2543f', LEAF = '#8fce4c', LEAF2 = '#4f9440', ROOT = '#e6e2ae', MID = 0.225;
const OPEN = 0.85, SHOULDER = [0.2, 0.18, 0.05]; // the model holds its hands apart by this angle: no soft shade of them is baked into the face

function build(level) {
  const pale = (p) => smoothstep(1.2, 0.5, Math.hypot(p.x / 0.17, (p.y - 0.235) / 0.125)) * smoothstep(0, 0.08, p.z);
  const coat = (p) => mix(mix(mix(DEEP, CLAY, smoothstep(0.02, 0.19, p.y)), GLOW, 0.55 * smoothstep(0.24, 0.4, p.y)), PALE, 0.85 * pale(p));
  // The tip leans over, like the last bit of clay pulled off by hand.
  const pull = (p) => { const k = smoothstep(0.39, 0.51, p.y); p.x += 0.06 * k * k; p.y -= 0.02 * k * k; p.z -= 0.02 * k; };
  const parts = [], base = turned([[0, 0.022], [0.078, 0.024], [0.142, 0.056], [0.19, 0.115], [0.211, 0.175], [0.2145, 0.235], [0.2, 0.3], [0.165, 0.354], [0.114, 0.396], [0.062, 0.43], [0.034, 0.47], [0.016, 0.505], [0, 0.512]], {
    sides: lod(level, 23, 8), rings: lod(level, 13, 6), sz: 0.98, shape: pull,
    paint: (p) => mix(coat(p), '#e39a63', 0.45 * smoothstep(0.37, 0.43, p.y)),
  });
  const hit = skin(base);
  const eyes = [1, -1].map((s) => spot(hit, { yaw: s * 25, y: 0.278 })), mouth = spot(hit, { y: 0.192 });
  const apart = ([x, y, z], s) => { const c = Math.cos(OPEN * s), q = Math.sin(OPEN * s), u = x - s * SHOULDER[0], v = z - SHOULDER[2]; return [s * SHOULDER[0] + u * c + v * q, y, SHOULDER[2] + v * c - u * q]; };
  const rig = makeRig({
    turn: { axis: 'y', channel: 4 },
    roll: { parent: 'turn', pivot: [0, MID, 0], axis: 'x', channel: 3 },
    torso: { parent: 'roll', axis: 'y', channel: 7 },
    ball: { parent: 'torso', pivot: [0, 0.06, 0], axis: 'x', channel: 8 },
    tuft: { parent: 'ball', pivot: [0, 0.39, 0], axis: 'z', channel: 9 },
    hands: { parent: 'ball', pivot: [0, 0.2, 0.02], axis: 'x', channel: 1 },
    ...twice('hand', (s) => ({ parent: 'hands', pivot: [s * 0.2, 0.18, 0.05], axis: 'y', channel: 0, gain: s })),
    ...twice('finger', (s, n) => ({ parent: `hand${n}`, pivot: apart([s * 0.125, 0.19, 0.2], s), axis: 'z', channel: 2, gain: -s })),
    feet: { parent: 'turn', pivot: [0, 0.1, 0], axis: 'hide', channel: 5 },
    step: { parent: 'feet', pivot: [0, 0.06, 0], axis: 'x', channel: 6 },
    ...faceBones('ball', { eyes, mouth }),
  });
  const sway = (p) => (p.y > 0.39 ? ['tuft', smoothstep(0.39, 0.46, p.y)] : ['ball', 1]);
  parts.push([made('velvet', base), sway]);
  // A rope of clay is wound round the tip and runs out on the shoulder.
  if (level < 2) {
    const v = new Vector3(), rows = Array.from({ length: 15 }, (_, i) => { const t = i / 14, a = 1.1 - t * 9.6, y = lerp(0.462, 0.382, t ** 0.9), r = lerp(0.03, 0.132, t ** 1.05); pull(v.set(Math.sin(a) * r, y, Math.cos(a) * r * 0.98)); return [v.x, v.y, v.z, 0.0185 * smoothstep(-0.12, 0.2, t) * lerp(1, 0.18, smoothstep(0.72, 1, t)) + 0.001]; });
    parts.push([made('velvet', limb(rows, { sides: level ? 5 : 8, rings: level ? 16 : 32, caps: 1, both: true, flat: 0.9, face: [0, 1, 0], paint: (t, p, c) => mix(mix('#cf8656', '#f8c48a', 0.5 + 0.5 * c), coat(p), smoothstep(0.8, 1, t)) })), sway]);
  }
  // Two seed leaves on a split stalk: something has taken root on it, and the roots feel their way down its back.
  for (const [s, h, k] of [[1, 0.052, 1], [-0.82, 0.03, 0.85]]) {
    const x = 0.055, blade = [[x, 0.468, -0.02, 0.0115], [x + s * 0.016, 0.492 + h * 0.6, -0.02, 0.0085], [x + s * 0.045, 0.502 + h, -0.018, 0.024 * k], [x + s * 0.085, 0.503 + h * 1.02, -0.012, 0.043 * k], [x + s * 0.12, 0.49 + h * 0.75, -0.005, 0.026 * k], [x + s * 0.142, 0.47 + h * 0.5, 0.001, 0.003]];
    parts.push([made('leaf', limb(blade, { sides: lod(level, 7, 3), rings: lod(level, 8, 3), caps: 1, flat: 0.26, face: [0, 1, 0.35], paint: (t, p, c) => mix(mix(LEAF2, LEAF, smoothstep(0.1, 0.55, t)), c > 0 ? '#c9ec7a' : '#5da045', 0.45 * Math.abs(c) * smoothstep(0.2, 0.5, t)) })), 'tuft']);
    if (!level) parts.push([made('leaf', limb(blade.slice(1).map(([bx, by, bz, r], i) => [bx, by + r * 0.26, bz + r * 0.08, [0.005, 0.0042, 0.0036, 0.003, 0.001][i]]), { sides: 5, rings: 8, caps: 1, paint: '#b4dc72' })), 'tuft']);
  }
  if (level < 2) for (const path of [[[208, 0.41], [204, 0.375], [214, 0.335], [208, 0.29], [218, 0.25]], [[152, 0.405], [156, 0.37], [148, 0.335], [151, 0.3]], [[262, 0.4], [258, 0.365], [264, 0.335]]].slice(0, level ? 1 : 3)) {
    const rows = path.map(([yaw, y], i) => { const { p, n } = spot(hit, { yaw, y, axis: [0, 0] }).centre; return [p.x + n.x * 0.001, p.y, p.z + n.z * 0.001, 0.0078 * (1 - (0.75 * i) / (path.length - 1))]; });
    parts.push([made('leaf', limb(rows, { sides: lod(level, 4, 3), rings: lod(level, 8, 3), caps: 1, both: true, paint: (t) => mix('#8fb552', ROOT, smoothstep(0, 0.5, t)) })), sway]);
  }
  for (const [n, s] of PAIR) {
    // Arms come out of the body in its own colour and end in big warm hands.
    parts.push([made('velvet', limb([[s * 0.176, 0.174, 0.03, 0.046], [s * 0.2, 0.158, 0.08, 0.043], [s * 0.19, 0.148, 0.145, 0.04], [s * 0.13, 0.152, 0.2, 0.037]], { sides: lod(level, 9, 4), rings: lod(level, 6, 2), caps: level === 2 ? 1 : 2, both: true, paint: (t, p, c) => mix(mix(mix(DEEP, CLAY, 0.85), HAND, smoothstep(0.25, 1, t)), GLOW, 0.2 * smoothstep(0, 1, c)) })), `hand${n}`]);
    parts.push([made('clay', blob([s * 0.09, 0.158, 0.219], [0.072, 0.051, 0.037], { sides: lod(level, 11, 5), rings: lod(level, 6, 3), paint: (p) => mix(TIP, HAND, smoothstep(-0.05, 0.015, p.y)) })), `hand${n}`]);
    // One fat finger next to the nose, two outside: the eye looks out between them.
    const fingers = [[0.037, 0.0, 0.27, 0.0325], [0.106, 0.03, 0.262, 0.032], [0.142, 0.064, 0.208, 0.028]];
    fingers.forEach(([x, dx, y, r], i) => {
      const at = (t, w) => [s * (x + dx * t * (0.6 + 0.4 * t)), 0.158 + (y - 0.158) * t, 0.226 + 0.013 * Math.sin(t * Math.PI) - (i ? 0.028 * t : 0.002 * t), r * w];
      parts.push([made('clay', limb([at(0, 0.8), at(0.3, 0.92), at(0.7, 1.06), at(1, 0.98)], { sides: lod(level, 9, 4), rings: lod(level, 4, 1), caps: level ? 1 : 3, paint: (t, p, c) => mix(mix(HAND, TIP, 0.6 * smoothstep(0.55, 1, t)), '#f3a877', 0.55 * smoothstep(0.1, 1, c) * smoothstep(1, 0.5, t)) })), i ? `finger${n}` : `hand${n}`]);
    });
    parts.push([made('clay', limb([[s * 0.09, 0.034, -0.03, 0.034], [s * 0.097, 0.031, 0.03, 0.036], [s * 0.103, 0.031, 0.085, 0.038], [s * 0.104, 0.029, 0.105, 0.034]], { sides: lod(level, 10, 4), rings: lod(level, 4, 1), caps: level ? 1 : 3, both: true, paint: (t, p) => mix('#83382f', mix(TIP, HAND, 0.35), smoothstep(0.005, 0.06, p.y)) })), 'step', s > 0 ? 1 : 0.7]);
    if (level < 2) parts.push([made('velvet', blush(spot(hit, { yaw: s * 40, y: 0.202 }), 0.05, '#ff6a58', coat, level, 0.85)), 'ball']);
  }
  for (const [m, bone] of parts) if (/^(hand|finger)[LR]$/.test(bone)) for (const v of m.verts()) { [v.p.x, , v.p.z] = apart([v.p.x, v.p.y, v.p.z], bone.endsWith('L') ? 1 : -1) }
  parts.push(...gaze(level, { eyes, mouth, rx: 0.046, ry: 0.058, iris: '#b9692c', home: 'ball', smile: [0.017, 0.007], open: [0.024, 0.026], lash: 0.75, tilt: -7 }));
  return { rig, parts };
}

function move(out, a, A) {
  const go = A.go, still = 1 - go, idle = a.anim === 'idle' ? still : 0, turnBy = A.phase % 1;
  // One turn per cycle; a little squash each time it comes down on its flat side.
  const tumble = go ? turnBy : 0, spin = a.anim === 'attack' ? key(A.u, [0.24, 0, 0.32, -0.06, 0.62, 1.04, 0.72, 1]) % 1 : 0;
  out[3] = (tumble + spin) * TAU;
  A.lift += go * 0.06 * bump(turnBy); // over its own tip
  A.sink = go * 0.016; A.squash *= 1 - 0.06 * go * bump((turnBy + 0.5) % 1);
  const ball = max(go, a.anim === 'attack' ? hold((A.u - 0.18) / 0.62) : 0);
  // Shy at rest: peeks through a widening gap, lowers its hands for a moment, then covers up again.
  const p = idle * habit(a, 5.6, 3.2, 0.05), peek = key(p, [0, 0, 0.14, 1, 0.36, 1, 0.42, 0]), dare = key(p, [0.5, 0, 0.62, 1, 0.84, 1, 0.9, 0]);
  const cover = max(A.hide, ball), lone = a.anim === 'eat' || a.anim === 'talk' ? 0.75 : 0;
  const open = max(1.9 * A.cheer, 1.7 * A.power, A.startle * 1.3, a.anim === 'hurt' ? 1.2 * hold(A.u, 0.15) : 0, 0.8 * A.sit * (1 - 0.25 * wave(A.t, 0.7)), A.bite * 1.1, lone, a.anim === 'paw' ? 0.9 : 0);
  out[0] = (open + 0.12 * peek) * (1 - cover) + 0.03 * idle * wave(a.time, 0.42, a.seed) - 0.04 * cover - OPEN;
  out[1] = (0.62 * dare + 0.55 * lone + 0.12 * A.munch + 0.45 * A.doze - 0.75 * A.cheer - 0.65 * A.power + 0.35 * A.gather + 0.5 * A.sit + 0.2 * still) * (1 - cover) - 0.3 * A.bob * (1 - cover) - 0.22 * cover;
  out[2] = (0.22 * peek + 0.5 * max(A.cheer, A.power) + 0.06 * dare) * (1 - cover) - 0.3 * cover - 0.05;
  if (dare > 0.4) A.nod += 0.12;
  A.wide += 0.16 * peek;
  out[4] = A.twist;
  out[5] = clamp(ball * 1.1);
  out[6] = -1.05 * A.sit + (a.anim === 'paw' ? 0.5 * wave(A.t, 2.6) : 0) + 0.5 * clamp(A.lift * 6) * still + 0.5 * idle * bump(habit(a, 7.7, 0.8, 0.45, 0.3)) * wave(a.time, 5);
  out[7] = still * (A.look * 0.9 + 0.35 * A.sway + 0.25 * idle * key(habit(a, 8.3, 2, 0.6, 0.2), [0, 0, 0.15, 1, 0.45, 1, 0.6, -1, 0.85, -1, 1, 0]));
  out[8] = still * A.nod * 0.8;
  out[9] = 0.5 * A.sway + 0.12 * wave(a.time, 0.5, a.seed) + 0.6 * A.bob;
}

defineYao({ id: 'wulian', height: 0.54, radius: 0.24, lean: 0.3, gait: { kind: 'roll', reach: [0.75, 2.6] }, build, move });
