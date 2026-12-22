// 捂脸团: a ball of clay with two seed leaves on its tip that hides its face behind two big hands and peeks through its fingers.
// Rolls when it is in a hurry and always comes to rest the right way up.
import { makeRig } from '../../../assets/animals-kit.js';
import { defineYao } from './define.js';
import { PAIR, blob, cheek, clamp, face, faceBones, limb, lod, mix, skin, smoothstep, spot, turned, twice } from './kit.js';
import { TAU, bump, habit, hold, key, max, wave } from './motion.js';

const CLAY = '#f0bd85', DEEP = '#c07d52', PALE = '#ffe9c6', HAND = '#c96f50', TIP = '#a84f3e', LEAF = '#8ccb4e', MID = 0.225;

function build(level) {
  const parts = [], base = turned([[0, 0.022], [0.1, 0.03], [0.185, 0.11], [0.214, 0.215], [0.19, 0.32], [0.118, 0.395], [0.052, 0.435], [0.032, 0.478], [0.016, 0.505], [0, 0.512]], {
    sides: lod(level, 22, 8), rings: lod(level, 13, 6), sz: 0.98,
    shape: (p) => { const k = smoothstep(0.39, 0.51, p.y); p.x += 0.06 * k * k; p.y -= 0.02 * k * k; p.z -= 0.02 * k; },
    paint: (p, { a, t }) => {
      const face = smoothstep(1.15, 0.6, Math.hypot(p.x / 0.17, (p.y - 0.235) / 0.12)) * smoothstep(0, 0.08, p.z);
      const coil = 0.5 + 0.5 * Math.sin(a - p.y * 26), top = smoothstep(0.33, 0.4, p.y);
      return mix(mix(mix(DEEP, CLAY, smoothstep(0.02, 0.17, p.y)), mix('#d6905f', '#f6cb95', coil), 0.7 * top), PALE, face * 0.85);
    },
  });
  const coat = (p) => mix(CLAY, PALE, 0.85 * smoothstep(1.15, 0.6, Math.hypot(p.x / 0.17, (p.y - 0.235) / 0.12)));
  const hit = skin(base);
  const eyes = [1, -1].map((s) => spot(hit, { yaw: s * 25, y: 0.278 })), mouth = spot(hit, { y: 0.192 });
  const rig = makeRig({
    turn: { axis: 'y', channel: 4 },
    roll: { parent: 'turn', pivot: [0, MID, 0], axis: 'x', channel: 3 },
    torso: { parent: 'roll', axis: 'y', channel: 7 },
    ball: { parent: 'torso', pivot: [0, 0.06, 0], axis: 'x', channel: 8 },
    tuft: { parent: 'ball', pivot: [0, 0.39, 0], axis: 'z', channel: 9 },
    hands: { parent: 'ball', pivot: [0, 0.2, 0.02], axis: 'x', channel: 1 },
    ...twice('hand', (s) => ({ parent: 'hands', pivot: [s * 0.2, 0.18, 0.05], axis: 'y', channel: 0, gain: s })),
    ...twice('finger', (s, n) => ({ parent: `hand${n}`, pivot: [s * 0.125, 0.19, 0.2], axis: 'z', channel: 2, gain: -s })),
    feet: { parent: 'turn', pivot: [0, 0.1, 0], axis: 'hide', channel: 5 },
    step: { parent: 'feet', pivot: [0, 0.06, 0], axis: 'x', channel: 6 },
    ...faceBones('ball', { eyes, mouth }),
  });
  parts.push([base, (p) => (p.y > 0.39 ? ['tuft', smoothstep(0.39, 0.46, p.y)] : ['ball', 1])]);
  // Two seed leaves: something has taken root on it.
  for (const [s, h] of [[1, 0.05], [-0.8, 0.035]]) parts.push([limb([[0.055, 0.475, -0.02, 0.009], [0.055 + s * 0.03, 0.49 + h, -0.02, 0.014], [0.055 + s * 0.075, 0.5 + h, -0.015, 0.031], [0.055 + s * 0.125, 0.485 + h * 0.6, -0.005, 0.006]], { sides: lod(level, 6, 3), rings: lod(level, 6, 3), caps: 1, flat: 0.35, face: [0, 1, 0.35], paint: (t) => mix('#5f9d3c', LEAF, smoothstep(0.1, 0.6, t)) }), 'tuft']);
  for (const [n, s] of PAIR) {
    const skinOf = (t) => mix(HAND, TIP, smoothstep(0.55, 1, t));
    parts.push([limb([[s * 0.19, 0.165, 0.03, 0.04], [s * 0.205, 0.15, 0.12, 0.038], [s * 0.13, 0.155, 0.2, 0.034]], { sides: lod(level, 7, 4), rings: lod(level, 4, 2), caps: 1, paint: (t) => mix(CLAY, HAND, smoothstep(0, 0.5, t)) }), `hand${n}`]);
    parts.push([blob([s * 0.087, 0.158, 0.222], [0.074, 0.05, 0.032], { sides: lod(level, 11, 5), rings: lod(level, 5, 3), paint: HAND }), `hand${n}`]);
    // One fat finger next to the nose, two outside: the eye looks out between them.
    const fingers = [[0.036, 0.0, 0.272, 0.034], [0.128, 0.022, 0.262, 0.033], [0.146, 0.062, 0.204, 0.028]];
    fingers.forEach(([x, dx, y, r], i) => {
      parts.push([limb([[s * x, 0.17, 0.226, r], [s * (x + dx * 0.35), (0.17 + y) / 2 + 0.01, 0.236 - (i ? 0.014 : 0), r * 1.06], [s * (x + dx), y, 0.223 - (i ? 0.03 : 0), r]], { sides: lod(level, 8, 4), rings: lod(level, 3, 1), caps: level ? 1 : 2, paint: skinOf }), i ? `finger${n}` : `hand${n}`]);
    });
    parts.push([limb([[s * 0.09, 0.034, -0.03, 0.036], [s * 0.098, 0.03, 0.06, 0.036], [s * 0.1, 0.028, 0.1, 0.03]], { sides: lod(level, 8, 4), rings: lod(level, 2, 1), caps: level ? 1 : 2, both: true, paint: TIP }), 'step', s > 0 ? 1 : 0.7]);
    if (level < 2) parts.push([cheek(spot(hit, { yaw: s * 40, y: 0.198 }), 0.044, '#ff6a5c', coat, level, 0.95), 'ball']);
  }
  parts.push(...face(level, { eyes, mouth, rx: 0.045, ry: 0.057, iris: '#a9602c', home: 'ball', smile: [0.017, 0.007], open: [0.024, 0.026] }));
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
  out[0] = (open + 0.12 * peek) * (1 - cover) + 0.03 * idle * wave(a.time, 0.42, a.seed) - 0.04 * cover;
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
