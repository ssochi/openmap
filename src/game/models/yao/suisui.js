// 穗穗猪: a fat little pig with two teeth like grains of rice and a row of young rice along its back. A good year follows it.
import { Vector3 } from 'three';
import { PolyMesh, Vert } from '../../../modeler/index.js';
import { makeRig } from '../../../assets/animals-kit.js';
import { rng } from '../../../modeler/math.js';
import { defineYao } from './define.js';
import { PAIR, blob, blush, clamp, clumps, faceBones, graft, hoof, limb, made, mix, nostril, plump, relief, skin, smoothstep, spline, spot, turned, twice, visage } from './kit.js';
import { bump, habit, hold, max, wave } from './motion.js';

const PIG = '#fcbc82', LOW = '#d98556', CREAM = '#ffe6bf', SNOUT = '#f79a84', PINK = '#f48f7f', SOIL = '#6a4230', SOIL2 = '#a06c48', SPROUT = '#a2d957', STEM = '#56a546', TIP = '#dfe98a', GRAIN = '#ffd257';

/** A blade of rice: a creased strip that rises, leans out along [x, z] and lets its tip hang. */
function blade(level, [x0, y0, z0], [x, z], tall, reach, droop, w, tone) {
  const m = new PolyMesh(), n = [8, 4, 2][level], side = new Vector3(z, 0, -x).normalize(), out = new Vector3(x, 0, z).normalize(), T = new Vector3(), N = new Vector3();
  const path = (t) => [x0 + out.x * reach * t ** 1.9, y0 + tall * (t - droop * t ** 3.2), z0 + out.z * reach * t ** 1.9];
  let last = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = path(t), a = path(Math.max(0, t - 0.03)), b = path(Math.min(1, t + 0.03)), k = w * spline([[0.5], [0.85], [1], [0.86], [0.5], [0]], t)[0];
    T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); N.crossVectors(side, T).normalize();
    if (N.dot(out) < 0) N.negate(); // the outer side: it is the one that is seen
    let row = (i === n ? [0] : [1, 0, -1]).map((c) => {
      const v = new Vert(new Vector3(...p).addScaledVector(side, c * k).addScaledVector(N, c ? -0.35 * k : 0));
      v.n = N.clone().addScaledVector(side, c * 0.5).lerp(new Vector3(out.x * 0.5, 1, out.z * 0.5), 0.62).normalize();
      v.col = mix(mix(mix(STEM, SPROUT, smoothstep(0, 0.5, t) * (0.75 + 0.25 * tone)), '#c9e76f', c ? 0 : 0.45 * smoothstep(0.1, 0.5, t)), TIP, smoothstep(0.72, 1, t));
      return v;
    });
    if (row.length === 1) row = Array(3).fill(row[0]);
    if (last) for (let j = 0; j < 2; j++) m.addFace([last[j], last[j + 1], row[j + 1], row[j]].filter((v, l, all) => all.indexOf(v) === l), { smooth: true });
    last = row;
  }
  return m.faces[0].areaNormal(T).dot(out) < 0 ? m.flip(true) : m;
}

function build(level) {
  const parts = [], add = (surface, mesh, bone) => { parts.push([made(surface, mesh), bone]); return mesh; }, r = rng(21);
  // One big caramel patch over its left hip.
  const patch = (p) => smoothstep(1.15, 0.7, Math.hypot((p.x - 0.24) / 0.2, (p.y - 0.47) / 0.17, (p.z + 0.17) / 0.19) + 0.07 * Math.sin(p.z * 26) + 0.05 * Math.sin(p.y * 31));
  const coat = (p) => mix(mix(mix(mix(LOW, PIG, smoothstep(0.12, 0.38, p.y)), '#f3a673', 0.5 * smoothstep(0.1, -0.35, p.z)), '#d08648', 0.75 * patch(p)), CREAM, 0.9 * smoothstep(1.15, 0.5, Math.hypot(p.x / 0.21, (p.y - 0.3) / 0.17)) * smoothstep(0.05, 0.28, p.z));
  const body = turned([[0, 0.118], [0.1, 0.12], [0.2, 0.146], [0.285, 0.23], [0.325, 0.37], [0.292, 0.51], [0.2, 0.6], [0.09, 0.638], [0, 0.642]], {
    sides: [32, 18, 8][level], rings: [14, 9, 4][level], sx: 0.98, sz: 1.14, paint: coat,
    // Round jowls beside the snout.
    shape: (p) => { if (p.z > 0) { const c = Math.exp(-(((Math.abs(p.x) - 0.17) / 0.07) ** 2) - ((p.y - 0.33) / 0.08) ** 2); p.x *= 1 + 0.06 * c; p.z += 0.016 * c; } },
  });
  plump(level, body);
  const hit = skin(body);
  const eyes = [1, -1].map((s) => spot(hit, { yaw: s * 29, y: 0.435 })), mouth = spot(hit, { y: 0.255 });
  const back = (z) => 0.622 - 0.36 * z * z - (z < -0.2 ? (z + 0.2) ** 2 * 1.2 : 0);
  const rig = makeRig({
    turn: { axis: 'y', channel: 4 },
    ...twice('front', (s) => ({ parent: 'turn', pivot: [s * 0.16, 0.2, 0.17], axis: 'x', channel: s > 0 ? 0 : 1 })),
    ...twice('back', (s) => ({ parent: 'turn', pivot: [s * 0.16, 0.2, -0.17], axis: 'x', channel: s > 0 ? 2 : 3 })),
    torso: { parent: 'turn', axis: 'y', channel: 7 },
    body: { parent: 'torso', pivot: [0, 0.22, -0.08], axis: 'x', channel: 8 },
    ...twice('ear', (s) => ({ parent: 'body', pivot: [s * 0.17, 0.565, 0.13], axis: 'z', channel: 5, gain: s })),
    crop: { parent: 'body', pivot: [0, 0.6, -0.02], axis: 'z', channel: 6 },
    grain: { parent: 'crop', pivot: [0, 0.64, -0.02], axis: 'scale', channel: 9 },
    ...faceBones('body', { eyes, mouth }),
  });
  add('velvet', body, 'body');

  // The furrow over its back: a crumbled ridge of dark earth, small clods along its foot.
  const ridge = [[0, back(0.2) - 0.032, 0.2, 0.062], [0, back(0.12) - 0.004, 0.12, 0.084], [0, back(-0.04), -0.04, 0.092], [0, back(-0.2) - 0.002, -0.2, 0.084], [0, back(-0.31) - 0.035, -0.31, 0.05]];
  add('clay', limb(ridge, { sides: [12, 8, 4][level], rings: [13, 8, 3][level], caps: level ? 1 : 2, both: true, flat: 0.6, face: [0, 1, 0], paint: (t, p, c) => {
    if (level < 2) { const n = Math.sin(p.z * 61 + 1) * 0.5 + Math.sin(p.z * 37 + p.x * 55) * 0.5; p.x *= 1 + 0.09 * n; p.y += 0.007 * n * smoothstep(0, 1, c); }
    return mix(mix('#54332a', SOIL, smoothstep(-0.2, 0.3, c)), SOIL2, 0.75 * smoothstep(0.45, 1, c));
  } }), 'body');
  if (!level) for (let i = 0; i < 5; i++) {
    const s = i % 2 ? 1 : -1, z = 0.13 - i * 0.075 + r.range(-0.015, 0.015), x = s * (0.088 + r.range(-0.006, 0.012)) * Math.sqrt(1 - ((z + 0.045) / 0.36) ** 2), q = r.range(0.012, 0.023), at = hit(new Vector3(x, 2, z), new Vector3(0, -1, 0));
    add('clay', blob([x, at.p.y + q * 0.35, z], [q, q * 0.8, q * 1.1], { sides: 7, rings: 4, paint: (p) => mix(SOIL, SOIL2, 0.8 * smoothstep(-0.4, 0.9, p.y / q)) }), 'body');
  }
  // Rice: clumps of blades that lean on each other, tall in the middle, tips hanging.
  const rice = level === 2 ? [0.13, -0.05, -0.23] : [0.15, 0.05, -0.06, -0.17, -0.27];
  rice.forEach((z, i) => {
    const y = back(z) + 0.035, tall = 0.285 + 0.035 * Math.sin(1 + i * 1.5) - (i === rice.length - 1 ? 0.03 : 0), blades = [7, 4, 3][level] - (level === 2 ? 0 : i % 2);
    for (let b = 0; b < blades; b++) {
      const a = (b / blades) * Math.PI * 2 + i * 0.9 + r() * 0.5, x = Math.sin(a), d = Math.cos(a), first = b === 0, h = tall * (first ? 1.08 : r.range(0.72, 1));
      add('skin', blade(level, [x * 0.02, y - 0.02, z + d * 0.02], [x, d * 0.75], h * (level === 2 ? 1 : 1.12), (first ? 0.06 : r.range(0.1, 0.17)) * (level === 2 ? 0.8 : 1), first ? 0.05 : r.range(0.12, 0.34), [0.0165, 0.022, 0.036][level], r()), 'crop');
    }
    // Ears of rice, heavy with grain: only when it calls the harvest.
    if (level < 2) {
      const s = i % 2 ? 1 : -1;
      if (level && i % 2) return;
      add('horn', limb([[s * 0.01, y + tall * 0.8, z, 0.007], [s * 0.05, y + tall * 1.12, z + 0.01, 0.022], [s * 0.12, y + tall * 1.08, z + 0.02, 0.03], [s * 0.158, y + tall * 0.86, z + 0.024, 0.021], [s * 0.168, y + tall * 0.72, z + 0.026, 0.004]], { sides: level ? 4 : 6, rings: level ? 1 : 8, caps: 1, paint: (t, p) => { const k = 0.5 + 0.5 * Math.cos(t * Math.PI * 8); return mix(mix('#d98a2c', GRAIN, k), '#fff0a0', 0.4 * k * smoothstep(0.3, 1, t)); } }), 'grain');
    }
  });

  // The snout: a soft drum with a rolled rim, its face wet.
  const place = (m) => m.rotateX(Math.PI / 2 - 0.06).translate(0, 0.342, 0.325);
  const nose = place(turned(level === 2 ? [[0.08, 0], [0.084, 0.05], [0, 0.056]] : level ? [[0.076, 0], [0.086, 0.02], [0.088, 0.052], [0.074, 0.066], [0, 0.064]] : [[0.092, -0.02], [0.08, 0.004], [0.083, 0.026], [0.0895, 0.044], [0.0895, 0.058], [0.08, 0.0685], [0.055, 0.0685], [0, 0.066]], { sides: [24, 13, 7][level], rings: 0, sz: 0.78, paint: (p) => mix(mix(PIG, SNOUT, smoothstep(-0.005, 0.035, p.y)), PINK, 0.7 * smoothstep(0.05, 0.068, p.y)) }));
  add('velvet', level === 2 ? nose : graft(nose, body, 0.02), 'body');
  if (level < 2) {
    const front = spot(skin(nose), { y: 0.345 });
    add('wet', relief(front, { rx: 0.069, ry: 0.054, sides: level ? 11 : 26, rows: level ? [[0, 0.003], [1, 0.0005]] : [[0, 0.0045], [0.7, 0.004], [0.92, 0.0025], [1.03, -0.002]], paint: (q, x, y) => mix(mix('#e0705f', '#f79885', smoothstep(-0.7, 0.8, y)), PINK, smoothstep(0.85, 1, q)) }), 'body');
    for (const s of [1, -1]) add('velvet', nostril(spot(skin(nose), { y: 0.345, side: s * 0.028 }), { rx: 0.0135, ry: 0.022, tilt: s * -10, skin: '#d9695b', hole: '#6e2428', level, lift: 0.0035 }), 'body');
  }
  for (const [n, s] of PAIR) {
    // Two teeth like grains of rice.
    add('horn', limb([[s * 0.074, 0.258, 0.31, 0.012], [s * 0.081, 0.288, 0.342, 0.0195], [s * 0.088, 0.318, 0.352, 0.014], [s * 0.091, 0.333, 0.352, 0.006]], { sides: [11, 6, 4][level], rings: [8, 3, 2][level], caps: [2, 1, 1][level], paint: (t) => mix('#f1d59a', '#fffdf2', smoothstep(0, 0.5, t)) }), 'body');
    // Ears: broad leaves that fold over, soft and hollow.
    const face = new Vector3(s * 0.2, 0.5, 1).normalize();
    add('velvet', graft(limb([[s * 0.125, 0.555, 0.115, 0.045], [s * 0.185, 0.6, 0.147, 0.076], [s * 0.25, 0.585, 0.19, 0.08], [s * 0.298, 0.52, 0.226, 0.06], [s * 0.315, 0.455, 0.244, 0.034], [s * 0.318, 0.425, 0.248, 0.014]], {
      sides: [13, 7, 4][level], rings: [14, 5, 2][level], caps: level ? 1 : 2, flat: level === 1 ? 0.22 : 0.34, face: face.toArray(),
      paint: (t, p, c) => { const inner = smoothstep(0.3, 0.85, c) * smoothstep(0.1, 0.3, t) * smoothstep(1, 0.8, t); if (level < 2) p.addScaledVector(face, -0.008 * inner); return mix(mix(PIG, LOW, 0.75 * smoothstep(0.4, 1, t)), PINK, 0.85 * inner); },
    }), body, 0.035), `ear${n}`);
    for (const [bone, z] of [['front', 0.17], ['back', -0.18]]) {
      // Trotters stand under a soft fold; the paddy has left its mud on them.
      const leg = limb([[s * 0.115, 0.355, z * 0.8, 0.098], [s * 0.145, 0.255, z * 0.95, 0.102], [s * 0.16, 0.175, z, 0.08], [s * 0.166, 0.115, z + 0.006, 0.069], [s * 0.168, 0.062, z + 0.012, 0.08]], { sides: [16, 9, 4][level], rings: [7, 4, 1][level], caps: level ? 1 : 2, end: 0.12, paint: (t, p) => mix(mix(PIG, LOW, smoothstep(0.26, 0.1, p.y)), '#9c6242', 0.55 * smoothstep(0.125, 0.06, p.y)) });
      add('velvet', graft(leg, body, 0.045), `${bone}${n}`);
      parts.push([hoof(level, [s * 0.168, 0, z + 0.013], 0.082, 0.066, ['#5d3230', '#a1655a']), `${bone}${n}`]);
    }
    if (level < 2) add('velvet', blush(level, spot(hit, { yaw: s * 47, y: 0.345 }), 0.075, '#ff7762', coat, 0.75), 'body');
  }
  if (level < 2) {
    // A curl of a tail, a soft little beard.
    add('velvet', graft(limb(Array.from({ length: 10 }, (_, i) => { const k = i / 9, q = k * 8.6; return [0.036 * Math.sin(q) * Math.min(1, k * 3), 0.4 + 0.036 * (1 - Math.cos(q)) + 0.015 * k, -0.325 - 0.155 * k, 0.03 - 0.017 * k - 0.004 * Math.min(1, k * 6)]; }), { sides: level ? 4 : 7, rings: level ? 7 : 15, caps: level ? 1 : 2, paint: (t) => mix(PIG, SNOUT, t) }), body, 0.03), 'body');
    const fur = [], tuft = (at, dir, len, w, more) => fur.push({ p: at.p.toArray(), n: at.n.toArray(), dir, len, w: w * (level ? 1.4 : 1), thick: 0.62, sink: 0.35, lift: 0.18, fall: 0.2, tone: r(), ...more });
    for (const [x, len] of level ? [[0, 0.1]] : [[-0.06, 0.075], [0.06, 0.075], [0, 0.1]]) tuft(hit(new Vector3(x, 0.222, 2), new Vector3(0, 0, -1)), [x * 4, -1, 0], len, 0.034, { side: -x * 8, curl: x * 12 });
    // Baby hair on the brow, in front of the furrow.
    for (const [x, len, lean] of level ? [[0, 0.1, 0.4]] : [[-0.035, 0.075, -0.8], [0.035, 0.085, 1.1], [0.0, 0.105, 0.35]]) tuft(hit(new Vector3(x, 0.56, 2), new Vector3(0, 0, -1)), [lean, 0.9, 0], len, 0.026, { lift: 0.42, fall: -0.1, side: -0.2, curl: -1.1, brow: 1, sink: 0.5 });
    for (const m of clumps(level, hit, fur, (t, tone, p, c) => mix(mix(coat(p), LOW, 0.3 * smoothstep(0.4, -0.5, c)), p.y > 0.4 ? '#e59a5e' : CREAM, smoothstep(0.1, 0.8, t) * smoothstep(-0.6, 0.6, c) * (p.y > 0.4 ? 0.8 : 0.7)))) add('velvet', m, 'body');
  }
  parts.push(...visage(level, { eyes, mouth, rx: 0.047, ry: 0.062, iris: '#7c4f22', home: 'body', smile: [0.03, 0.012], open: [0.036, 0.034], tilt: -6 }));
  return { rig, parts };
}

function move(out, a, A) {
  const go = A.go, still = 1 - go, idle = a.anim === 'idle' ? still : 0, f = A.phase, run = smoothstep(3.5, 7, A.speed);
  // A quick trot, belly swinging from side to side.
  for (let i = 0; i < 4; i++) out[i] = go * (0.62 + 0.2 * run) * wave(f, 1, i === 0 || i === 3 ? 0 : 0.5);
  A.lift += go * (0.025 + 0.05 * run) * Math.abs(wave(f, 1, 0.08)); A.roll += go * 0.085 * wave(f); A.twist += go * 0.07 * wave(f, 1, 0.2);
  A.squash *= 1 + 0.045 * go * wave(f, 2, 0.05);
  // Shakes itself so that the rice rustles; sniffs at the ground; a slow happy sway.
  const shake = idle * habit(a, 8.7, 0.9, 0.35), rustle = hold(shake, 0.2) * wave(a.time, 5.5), sniff = idle * hold(habit(a, 6.9, 1.8, 0.8, 0.2), 0.25);
  A.roll += 0.06 * rustle; A.pitch -= 0.14 * sniff;
  if (shake > 0.05 && shake < 0.95 && A.face === 'calm') A.face = 'happy';
  if (A.sit) { out[0] = out[1] = -1.25 * A.sit; out[2] = out[3] = -1.3 * A.sit; A.pitch += 0.12 * A.sit; A.sink = 0.1 * A.sit; }
  if (A.doze) { out[0] = out[1] = -1.35 * A.doze; out[2] = out[3] = 1.35 * A.doze; A.sink = 0.115 * A.doze; }
  if (a.anim === 'paw') out[0] = 0.6 * wave(A.t, 2.2) - 0.2;
  const air = clamp(A.lift * 5) * still;
  out[0] -= 0.6 * air; out[1] -= 0.6 * air; out[2] += 0.6 * air; out[3] += 0.6 * air;
  out[4] = A.twist;
  out[5] = 0.8 * A.bob - 0.25 * A.sit - 0.2 * A.doze - 0.55 * A.hide + 0.55 * A.startle + 0.5 * A.cheer * (0.5 + 0.5 * wave(A.t, 3.8)) + 0.45 * rustle + 0.4 * bump(habit(a, 3.9, 0.35, 0.15, 0.2)) + 0.2 * go * wave(f, 2);
  out[6] = 0.75 * A.sway + 0.13 * wave(a.time, 0.35, a.seed) + 0.32 * rustle - 0.7 * (A.roll + A.shake) + 0.16 * go * wave(f, 1, -0.15) + 0.2 * A.gather * wave(A.t, 8) + 0.25 * A.cheer * wave(A.t, 1.9);
  out[7] = A.look * 0.7 + 0.25 * A.sway + 0.18 * sniff * wave(a.time, 1.1);
  out[8] = A.nod * 0.6 + 0.18 * max(0, -A.strike) - 0.22 * max(0, A.strike) - 0.12 * A.power;
  out[9] = clamp(max(A.power, 0.95 * A.cheer), 0, 1.2) + 0.05 * A.cheer * wave(A.t, 3.8);
}

defineYao({ id: 'suisui', height: 0.95, radius: 0.42, lean: 0.8, far: 110, gait: { kind: 'walk', reach: [0.62, 2.4] }, build, move });
