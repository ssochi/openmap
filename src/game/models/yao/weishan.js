// 尾扇鼠: a mouse with the face of a hare and a tail like a palm-leaf fan. Floats by beating the fan, and fans itself when idle.
import { Vector3 } from 'three';
import { PolyMesh, Vert } from '../../../modeler/index.js';
import { makeRig } from '../../../assets/animals-kit.js';
import { rng } from '../../../modeler/math.js';
import { defineYao } from './define.js';
import { DEG, PAIR, blob, blush, clumps, faceBones, graft, limb, made, mix, onSkin, plump, skin, smoothstep, spot, stroke, turned, twice, visage } from './kit.js';
import { bump, clamp, habit, hold, key, lerp, max, wave } from './motion.js';

const FUR = '#f2c085', BACK = '#c98848', CREAM = '#ffe9c2', DOWN = '#fff0d2', LEAF = '#8fcb52', RIB = '#4b8f40', HEM = '#ecd083', PINK = '#f3a08c';

/** Where the fan is at angle a (degrees from the top) and r 0..1 of its size: pleats that open towards the rim, dished to the front. */
function onFan(a, r, pleat) {
  const w = 0.275 * r * (0.94 + 0.1 * Math.cos(a * DEG));
  return [Math.sin(a * DEG) * w * 1.04, 0.355 + Math.cos(a * DEG) * w, -0.2 + 0.075 * r * r + pleat * 0.012 * smoothstep(0, 0.55, r)];
}
/** The leaf of the fan, its front to the front: broad soft pleats, a pale rib on every ridge. */
function fan(level) {
  const m = new PolyMesh(), pleats = [15, 15, 5][level], per = [4, 2, 2][level], n = pleats * per, rows = [[0.05, 0.3, 0.62, 0.98], [0.08, 0.96], [0.1, 1]][level];
  let last = null;
  for (const r of rows) {
    const row = Array.from({ length: n + 1 }, (_, k) => {
      const t = (k / per) % 1, ridge = Math.cos(t * Math.PI * 2), v = new Vert(new Vector3(...onFan(lerp(-152, 152, k / n), r, ridge)));
      // Deep green in the folds and at the heart, sunlit on the ridges, going yellow towards the rim.
      const leaf = mix(mix(RIB, LEAF, 0.35 + 0.65 * smoothstep(-0.9, 0.7, ridge)), '#cfe57f', 0.7 * smoothstep(0.45, 1, r) * (0.45 + 0.55 * smoothstep(-0.6, 0.8, ridge)));
      v.col = level === 2 && r === 1 ? mix(HEM, LEAF, 0.35) : mix(mix(RIB, leaf, smoothstep(0, 0.42, r)), '#e3f0a6', 0.35 * smoothstep(0.9, 1, ridge));
      return v;
    });
    if (last) for (let k = 0; k < n; k++) m.addFace([last[k], last[k + 1], row[k + 1], row[k]], { smooth: true });
    last = row;
  }
  return m;
}

function build(level) {
  const parts = [], add = (surface, mesh, bone) => { parts.push([made(surface, mesh), bone]); return mesh; }, r = rng(5);
  const coat = (p) => {
    const belly = smoothstep(1.1, 0.6, Math.hypot(p.x / 0.115, (p.y - 0.13) / 0.12)) * smoothstep(0, 0.07, p.z), muzzle = smoothstep(1.15, 0.6, Math.hypot(p.x / 0.09, (p.y - 0.23) / 0.058)) * smoothstep(0, 0.07, p.z);
    const c = mix(mix(FUR, BACK, smoothstep(0.05, -0.13, p.z) * 0.85 + 0.35 * smoothstep(0.31, 0.4, p.y)), '#a9683c', 0.45 * smoothstep(0.11, 0.03, p.y));
    return mix(mix(c, '#f8cf98', belly * 0.85), CREAM, muzzle);
  };
  // Head and body in one: a wide-cheeked pear standing on its thin end, with the split lip of a hare.
  const body = turned([[0, 0.033], [0.075, 0.037], [0.118, 0.085], [0.126, 0.14], [0.15, 0.2], [0.17, 0.26], [0.158, 0.325], [0.112, 0.378], [0.05, 0.4], [0, 0.405]], {
    sides: [36, 18, 9][level], rings: [22, 11, 5][level], sz: 0.9, paint: coat,
    shape: (p) => {
      const c = smoothstep(0.075, 0.0, Math.abs(p.y - 0.225)) * smoothstep(0.06, 0.14, Math.abs(p.x)); p.x *= 1 + 0.1 * c;
      if (p.z > 0) for (const s of [1, -1]) p.z += 0.02 * Math.exp(-(((p.x - s * 0.026) / 0.03) ** 2) - ((p.y - 0.226) / 0.026) ** 2);
    },
  });
  plump(level, body);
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
  add('velvet', body, 'body'); add('skin', fan(level), 'fan');
  if (level < 2) {
    // The rim is bound with a rolled straw braid; the ribs run together in a small knot.
    const n = level ? 15 : 45, hem = Array.from({ length: n + 1 }, (_, k) => [...onFan(lerp(-153, 153, k / n), 1.0, level ? 0 : 0.35 * Math.cos((k / n) * Math.PI * 30)), level ? 0.011 : 0.0135]);
    add('velvet', limb(hem, { sides: level ? 4 : 5, rings: level ? 20 : 50, caps: 1, both: true, paint: (t, p, c) => mix('#c9964a', HEM, 0.55 + 0.45 * c) }), 'fan');
    add('velvet', blob([0, 0.355, -0.19], [0.024, 0.026, 0.015], { sides: level ? 6 : 12, rings: level ? 3 : 6, paint: (p) => mix('#c9964a', HEM, smoothstep(-0.01, 0.015, p.y)) }), 'fan');
  }
  add('velvet', graft(limb([[0, 0.085, -0.07, 0.042], [0, 0.092, -0.125, 0.029], [0, 0.125, -0.18, 0.022], [0, 0.22, -0.208, 0.019], [0, 0.35, -0.212, 0.014]], { sides: [10, 6, 3][level], rings: [10, 4, 2][level], caps: 1, paint: (t) => mix(BACK, '#7fae4e', smoothstep(0.35, 0.75, t)) }), body, 0.03), 'fan');
  for (const [n, s] of PAIR) {
    // Long ears, thick rims round a soft hollow; the right one breaks over at the tip.
    const bent = s < 0, rows = bent ? [[s * 0.05, 0.355, -0.01, 0.026], [s * 0.078, 0.43, -0.02, 0.041], [s * 0.108, 0.508, -0.014, 0.042], [s * 0.15, 0.545, 0.018, 0.037], [s * 0.186, 0.515, 0.056, 0.03], [s * 0.196, 0.468, 0.074, 0.01]]
      : [[s * 0.05, 0.355, -0.01, 0.026], [s * 0.074, 0.43, -0.02, 0.041], [s * 0.1, 0.51, -0.028, 0.045], [s * 0.123, 0.575, -0.033, 0.032], [s * 0.136, 0.617, -0.036, 0.009]];
    const face = new Vector3(s * 0.25, 0.1, 1).normalize();
    add('velvet', graft(limb(rows, {
      sides: [12, 7, 4][level], rings: [bent ? 14 : 11, bent ? 6 : 4, 2][level], caps: level ? 1 : 2, flat: level === 1 ? 0.3 : 0.46, face: face.toArray(),
      paint: (t, p, c) => {
        const inner = smoothstep(0.3, 0.85, c) * smoothstep(0.08, 0.3, t) * (1 - smoothstep(0.7, 0.9, t));
        if (level < 2 && !(bent && t > 0.5)) p.addScaledVector(face, -0.007 * inner);
        return mix(mix(mix(FUR, BACK, 0.5 * smoothstep(0.2, -0.6, c)), '#7fb450', smoothstep(0.72, 0.96, t)), PINK, inner * 0.95);
      },
    }), body, 0.03), `ear${n}`);
    // Short arms with mitten paws, feet with toes.
    add('velvet', graft(limb([[s * 0.088, 0.172, 0.045, 0.031], [s * 0.103, 0.158, 0.088, 0.026], [s * 0.088, 0.153, 0.125, 0.025], [s * 0.064, 0.16, 0.145, 0.027]], { sides: [11, 6, 4][level], rings: [8, 4, 2][level], caps: [3, 1, 1][level], paint: (t) => mix(FUR, DOWN, smoothstep(0.45, 0.8, t)) }), body, 0.022), `arm${n}`);
    add('velvet', graft(limb([[s * 0.066, 0.05, -0.05, 0.04], [s * 0.08, 0.036, 0.0, 0.04], [s * 0.087, 0.034, 0.055, 0.037], [s * 0.093, 0.033, 0.1, 0.035]], { sides: [12, 7, 4][level], rings: [6, 3, 2][level], caps: [3, 1, 1][level], both: true, flat: 0.92, face: [0, 1, 0], paint: (t, p) => mix(mix(BACK, DOWN, smoothstep(0.3, 0.7, t)), '#d9a873', 0.5 * smoothstep(0.02, 0, p.y)) }), body, 0.02), 'legs');
    if (level === 0) for (const x of [-0.017, 0.0, 0.017]) add('velvet', blob([s * 0.0945 + x, 0.029, 0.124 - Math.abs(x) * 0.4], [0.0125, 0.0165, 0.015], { sides: 8, rings: 5, paint: (p) => mix('#e8c79c', DOWN, smoothstep(-0.012, 0.004, p.y)) }), 'legs');
    if (level < 2) add('velvet', blush(level, spot(hit, { yaw: s * 50, y: 0.23 }), 0.042, '#ff8468', coat, 0.7), 'body');
  }
  if (level < 2) {
    // The down: a deep ruff on the chest, round tufts at the cheeks, a cowlick between the ears.
    const down = [], tuft = (yaw, y, dir, len, w, more = {}) => { const at = onSkin(hit, yaw, y); if (at) down.push({ ...at, dir, len: len * r.range(0.92, 1.1), w: w * (level ? 1.4 : 1), thick: 0.6, sink: 0.3, lift: 0.1, fall: 0.2, tone: r(), ...more }); };
    const ruff = level ? [[0.18, [-24, 24], 0.075]] : [[0.158, [-34, -12, 12, 34], 0.062], [0.186, [-23, 0, 23], 0.07]];
    ruff.forEach(([y, at, len]) => at.forEach((yaw, i) => tuft(yaw, y, [yaw * 0.006, -1, 0], len, 0.026, { side: -yaw * 0.012, curl: i % 2 ? 0.5 : -0.5, lift: 0.14 })));
    for (const s of [1, -1]) for (const [yaw, y, len] of level ? [[72, 0.236, 0.085]] : [[72, 0.252, 0.075], [78, 0.225, 0.082]]) tuft(s * yaw, y, [s * 0.35, -0.55, -1], len, 0.024, { lift: 0.32, fall: 0, side: s * 0.2, curl: s * 0.7, sink: 0.4 });
    for (const [yaw, len, lean] of level ? [[0, 0.09, 0.4]] : [[-9, 0.07, 0.1], [9, 0.075, 1.0], [0, 0.098, 0.5]]) tuft(yaw, 0.375, [lean * 0.7, 1, 0], len, 0.021, { lift: 0.35, fall: 0, side: -0.3, curl: -1.2, sink: 0.5 });
    for (const m of clumps(level, hit, down, (t, tone, p, c) => mix(mix(coat(p), BACK, 0.25 * smoothstep(0.4, -0.4, c)), p.z > 0.05 && p.y < 0.2 ? DOWN : '#ffe0b0', smoothstep(0, 0.6, t) * smoothstep(-0.7, 0.7, c) * (0.8 + 0.2 * tone)))) add('velvet', m, 'body');
  }
  add('wet', blob([0, 0.246, 0.157], [0.0175, 0.0125, 0.011], { sides: [14, 7, 4][level], rings: [8, 4, 2][level], paint: (p) => mix('#c9564c', '#f08a78', smoothstep(-0.006, 0.01, p.y)) }), 'body');
  if (level < 2) {
    // The split lip of a hare: a short groove and two bows.
    const lip = (points) => parts.push([stroke(mouth, points, 0.0065, '#4a2420', { lift: 0.003, steps: level ? 3 : 7 }), 'body']);
    lip([[0, 0.02], [0.0005, 0.008], [0, -0.002]]);
    for (const s of [1, -1]) lip([[0, -0.001], [s * 0.012, -0.007], [s * 0.024, -0.004], [s * 0.031, 0.005]]);
    // Two front teeth, one soft block.
    for (const x of level ? [0] : [-0.0062, 0.0062]) add('horn', limb([[x, 0.208, 0.156, 0.0062], [x, 0.194, 0.158, 0.0066], [x, 0.187, 0.158, 0.0055]], { sides: level ? 4 : 8, rings: 2, caps: 1, end: 0.4, flat: 0.6, paint: '#fffdf4' }), 'body');
    add('horn', limb([[-0.045, 0.18, 0.165, 0.02], [-0.018, 0.186, 0.168, 0.024], [0.002, 0.186, 0.17, 0.016], [0.022, 0.188, 0.168, 0.023], [0.045, 0.184, 0.165, 0.018]], { sides: level ? 6 : 9, rings: level ? 6 : 8, caps: level ? 1 : 2, both: true, paint: (t, p, c) => mix('#d99a4a', '#f3cf86', 0.5 + 0.5 * c) }), 'nut');
  }
  parts.push(...visage(level, { eyes, mouth, rx: 0.036, ry: 0.049, iris: '#7a9a30', home: 'body', smile: [0, 0], open: [0.021, 0.023], tilt: -5 }));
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
