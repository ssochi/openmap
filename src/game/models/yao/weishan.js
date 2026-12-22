// 尾扇鼠: a mouse with the face of a hare and a tail like a palm-leaf fan. Floats by beating the fan, and fans itself when idle.
import { Vector3 } from 'three';
import { PolyMesh, Vert } from '../../../modeler/index.js';
import { makeRig } from '../../../assets/animals-kit.js';
import { defineYao } from './define.js';
import { DEG, PAIR, blob, cheek, disc, face, faceBones, limb, lod, mix, skin, smoothstep, spot, turned, twice } from './kit.js';
import { bump, clamp, habit, hold, key, lerp, max, wave } from './motion.js';

const FUR = '#f0c288', BACK = '#cf9152', CREAM = '#fff1d2', LEAF = '#8ccf4f', RIB = '#4f9a3f', HEM = '#f2dc86';

/** The fan: pleated like a dried palm leaf, a straw hem round it. Stands behind the body, its face to the front. */
function fan(level) {
  const m = new PolyMesh(), n = lod(level, 20, 8), rows = level === 2 ? [0.12, 0.88, 1] : [0.1, 0.5, 0.86, 0.93, 1], R = 0.275;
  let last = null;
  rows.forEach((r, i) => {
    const row = Array.from({ length: n + 1 }, (_, k) => {
      const f = k / n, a = lerp(-152, 152, f) * DEG, rib = k % 2 ? 1 : -1, w = R * r * (0.94 + 0.1 * Math.cos(a) + (i === rows.length - 1 ? 0.012 * rib : 0));
      const v = new Vert(new Vector3(Math.sin(a) * w * 1.04, 0.355 + Math.cos(a) * w, -0.2 + 0.075 * r * r + rib * 0.011 * r));
      v.col = r > 0.9 ? mix(HEM, '#d9b25a', rib > 0 ? 0 : 0.6) : mix(mix(RIB, LEAF, rib > 0 ? 1 : 0.3), '#c9e87a', 0.5 * smoothstep(0.2, 0.9, r) * (rib > 0 ? 1 : 0.3));
      return v;
    });
    if (last) for (let k = 0; k < n; k++) m.addFace([last[k], last[k + 1], row[k + 1], row[k]], { smooth: true });
    last = row;
  });
  return m;
}

function build(level) {
  const parts = [];
  const coat = (p) => {
    const belly = smoothstep(1.05, 0.7, Math.hypot(p.x / 0.115, (p.y - 0.135) / 0.12)) * smoothstep(0, 0.06, p.z), muzzle = smoothstep(1.1, 0.65, Math.hypot(p.x / 0.085, (p.y - 0.235) / 0.055)) * smoothstep(0, 0.06, p.z);
    return mix(mix(mix(FUR, BACK, smoothstep(0.03, -0.12, p.z) * 0.9 + 0.3 * smoothstep(0.32, 0.4, p.y)), '#a96f45', 0.4 * smoothstep(0.1, 0.03, p.y)), CREAM, Math.max(belly, muzzle));
  };
  // Head and body in one: a wide-cheeked pear standing on its thin end.
  const body = turned([[0, 0.035], [0.075, 0.04], [0.115, 0.085], [0.125, 0.14], [0.15, 0.2], [0.168, 0.26], [0.15, 0.33], [0.095, 0.385], [0, 0.405]], {
    sides: lod(level, 22, 8), rings: lod(level, 11, 5), sz: 0.9, paint: coat,
    shape: (p) => { const c = smoothstep(0.075, 0.0, Math.abs(p.y - 0.225)) * smoothstep(0.06, 0.14, Math.abs(p.x)); p.x *= 1 + 0.1 * c; },
  });
  const hit = skin(body);
  const eyes = [1, -1].map((s) => spot(hit, { yaw: s * 31, y: 0.285 })), mouth = spot(hit, { y: 0.212 });
  const rig = makeRig({
    turn: { axis: 'y', channel: 4 },
    torso: { parent: 'turn', axis: 'y', channel: 7 },
    body: { parent: 'torso', pivot: [0, 0.12, 0], axis: 'x', channel: 8 },
    tail: { parent: 'turn', pivot: [0, 0.12, -0.11], axis: 'z', channel: 3 },
    fan: { parent: 'tail', pivot: [0, 0.12, -0.14], axis: 'x', channel: 2 },
    legs: { parent: 'turn', pivot: [0, 0.08, 0], axis: 'x', channel: 1 },
    nut: { parent: 'body', pivot: [0, 0.185, 0.16], axis: 'scale', channel: 9 },
    ...twice('arm', (s) => ({ parent: 'body', pivot: [s * 0.1, 0.165, 0.06], axis: 'z', channel: 0, gain: s })),
    ...twice('ear', (s) => ({ parent: 'body', pivot: [s * 0.06, 0.375, -0.01], axis: 'x', channel: s > 0 ? 5 : 6 })),
    ...faceBones('body', { eyes, mouth }),
  });
  parts.push([body, 'body'], [fan(level), 'fan']);
  parts.push([limb([[0, 0.09, -0.08, 0.03], [0, 0.105, -0.16, 0.024], [0, 0.2, -0.2, 0.02], [0, 0.36, -0.205, 0.011]], { sides: lod(level, 7, 3), rings: lod(level, 5, 2), caps: 1, paint: (t) => mix(BACK, RIB, smoothstep(0.3, 0.6, t)) }), 'fan']);
  for (const [n, s] of PAIR) {
    // Long ears; the right one breaks over at the tip.
    const bent = s < 0, rows = bent ? [[s * 0.055, 0.365, -0.01, 0.026], [s * 0.085, 0.45, -0.02, 0.042], [s * 0.118, 0.525, -0.01, 0.038], [s * 0.165, 0.535, 0.035, 0.033], [s * 0.188, 0.478, 0.068, 0.018]]
      : [[s * 0.055, 0.365, -0.01, 0.026], [s * 0.08, 0.445, -0.02, 0.042], [s * 0.108, 0.53, -0.03, 0.043], [s * 0.135, 0.605, -0.035, 0.018]];
    parts.push([limb(rows, { sides: lod(level, 8, 4), rings: lod(level, bent ? 8 : 6, bent ? 4 : 3), caps: 1, flat: 0.42, face: [s * 0.25, 0.1, 1], paint: (t, p, c) => mix(mix(FUR, '#6aa84a', smoothstep(0.68, 0.92, t)), '#f6a58c', smoothstep(0.35, 0.8, c) * smoothstep(0.1, 0.3, t) * (1 - smoothstep(0.7, 0.85, t))) }), `ear${n}`]);
    parts.push([limb([[s * 0.095, 0.17, 0.055, 0.024], [s * 0.1, 0.155, 0.1, 0.023], [s * 0.062, 0.16, 0.14, 0.026]], { sides: lod(level, 7, 4), rings: lod(level, 3, 2), caps: level ? 1 : 2, paint: (t) => mix(FUR, CREAM, smoothstep(0.5, 0.8, t)) }), `arm${n}`]);
    parts.push([limb([[s * 0.075, 0.036, -0.045, 0.033], [s * 0.085, 0.034, 0.04, 0.037], [s * 0.092, 0.03, 0.115, 0.03]], { sides: lod(level, 8, 4), rings: lod(level, 3, 2), caps: level ? 1 : 2, both: true, paint: (t) => mix(BACK, CREAM, smoothstep(0.35, 0.75, t)) }), 'legs']);
    if (level < 2) parts.push([cheek(spot(hit, { yaw: s * 52, y: 0.222 }), 0.032, '#ff8f78', coat, level, 0.8), 'body']);
  }
  parts.push([blob([0, 0.243, 0.149], [0.017, 0.012, 0.011], { sides: lod(level, 7, 4), rings: lod(level, 4, 2), paint: '#e0705e' }), 'body']);
  if (level < 2) {
    parts.push([disc(mouth, { y: -0.014, rx: 0.011, ry: 0.014, lift: 0.007, rings: 1, sides: 6, paint: '#ffffff' }), 'body']);
    const nut = (t, p) => mix('#e9b765', '#c98a3e', 0.5 + 0.5 * Math.sin(p.x * 160));
    parts.push([limb([[-0.045, 0.18, 0.165, 0.02], [-0.018, 0.186, 0.168, 0.024], [0.002, 0.186, 0.17, 0.016], [0.022, 0.188, 0.168, 0.023], [0.045, 0.184, 0.165, 0.018]], { sides: lod(level, 7), rings: lod(level, 7), caps: 1, both: true, paint: nut }), 'nut']);
  }
  parts.push(...face(level, { eyes, mouth, rx: 0.036, ry: 0.049, iris: '#7a9a30', home: 'body', smile: [0.021, 0.009], open: [0.021, 0.023], tilt: -5 }));
  return { rig, parts };
}

function move(out, a, A) {
  const go = A.go, still = 1 - go, idle = a.anim === 'idle' ? still : 0, f = A.phase;
  // Floating: the fan beats down, the body rises after it and leans into the way.
  A.lift += go * (0.15 + 0.012 * A.speed + 0.035 * wave(f, 1, -0.2));
  A.pitch -= go * (0.1 + 0.035 * A.speed);
  A.roll += go * 0.05 * wave(f, 0.5) - 0.3 * go * A.sway;
  const air = max(go, clamp(A.lift * 5));
  // Fans itself with the tail bent over its head, eyes shut in the breeze.
  const h = idle * habit(a, 9.5, 3.4, 0.12), breeze = hold(h, 0.16), nibble = idle * bump(habit(a, 5.7, 0.7, 0.7, 0.2));
  if (breeze > 0.6 && A.face === 'calm') A.face = 'closed';
  out[0] = 0.2 * A.gather + 1.5 * A.power + 1.3 * A.cheer + 0.9 * A.startle + 0.5 * air + 0.6 * max(0, A.strike) - 0.25 * A.munch - 0.35 * A.sit + 0.08 * still * wave(a.time, 0.42, a.seed);
  out[1] = 0.75 * go + 0.45 * air * still - 1.15 * A.sit + (a.anim === 'paw' ? 0.25 * wave(A.t, 2.6) : 0);
  const beat = go * (0.42 * wave(f, 1, 0.1) - 0.5) + breeze * (0.55 + 0.2 * wave(a.time, 1.9)) + 0.05 * still * wave(a.time, 0.3, a.seed);
  out[2] = beat - 0.75 * A.gather + 0.5 * A.power + 0.62 * A.hide - 0.6 * A.sit - 0.25 * A.startle + 0.35 * A.strike + 0.35 * A.cheer * wave(A.t, 3.8) - 0.7 * A.doze + 0.3 * A.bob;
  if (A.power) out[2] += 0.32 * A.power * wave(A.t, 5);
  out[3] = 0.7 * A.sway + 0.14 * still * (1 - breeze) * wave(a.time, 0.33, a.seed) + 0.25 * A.cheer * wave(A.t, 0.95) + 0.25 * breeze;
  out[4] = A.twist;
  const flick = bump(habit(a, 3.7, 0.35, 0.4, 0.2)), ears = -0.85 * A.bob - 0.35 * go - 0.75 * A.hide - 0.9 * A.sit - 0.6 * A.doze + 0.25 * A.startle - 0.25 * breeze - 0.4 * A.gather;
  out[5] = ears + 0.35 * flick; out[6] = ears * 1.15 + 0.3 * bump(habit(a, 4.9, 0.4, 0.1, 0.2)) + 0.06 * breeze * wave(a.time, 1.9, 0.3);
  out[7] = A.look * 0.9 + 0.3 * A.sway + idle * (1 - breeze) * 0.45 * key(habit(a, 6.7, 2.2, 0.5, 0.3), [0, 0, 0.1, 1, 0.45, 1, 0.56, -0.8, 0.88, -0.8, 1, 0]);
  out[8] = A.nod * 0.7 - 0.12 * breeze + 0.05 * nibble * wave(a.time, 7);
  out[9] = a.anim === 'eat' ? smoothstep(0, 0.2, A.t) * (1 - 0.35 * ((A.t * 0.6) % 1)) : 0;
}

defineYao({ id: 'weishan', height: 0.6, radius: 0.23, gait: { kind: 'walk', reach: [0.8, 3.1] }, build, move });
