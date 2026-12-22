// 犟墩牛: a stubborn little bull like a stone drum. Its head has sunk into its shoulders, dried mud hangs over its brow.
// Paws the ground, puts its horns down and runs; when nothing happens it turns up its nose.
import { makeRig } from '../../../assets/animals-kit.js';
import { Vector3 } from 'three';
import { rng } from '../../../modeler/math.js';
import { defineYao } from './define.js';
import { DEG, PAIR, blob, cheek, clamp, faceBones, graft, hoof, limb, made, mix, nostril, plump, relief, skin, smoothstep, spot, tufts, turned, twice, visage } from './kit.js';
import { PolyMesh, Vert } from '../../../modeler/index.js';
import { bump, habit, hold, key, max, wave } from './motion.js';

const HIDE = '#c98a55', LOW = '#8f5a3e', MUD = '#6b4636', NOSE = '#f6d3a8', HORN = '#fff0d0';

/** Moss that has settled on top: soft cushions of several sizes that grew into each other and hang over between the locks. */
function moss(level, top) {
  const list = [[0.0, 0.0, 0.15, 1], [0.13, 0.05, 0.085, 0.95], [-0.13, 0.06, 0.075, 0.8], [0.05, -0.15, 0.09, 0.85], [-0.09, -0.12, 0.07, 1], [0.02, 0.145, 0.06, 0.7], [0.2, -0.05, 0.045, 0.7], [-0.2, -0.03, 0.04, 0.6]];
  const rows = [[[0, 1], [0.45, 0.93], [0.78, 0.66], [0.96, 0.24], [1.02, -0.4]], [[0, 1], [0.7, 0.74], [1, -0.2]], [[0, 0.8], [1, -0.3]]][level];
  return list.slice(0, [8, 5, 1][level]).map(([cx, cz, size, fat], i) => {
    const m = new PolyMesh(), sides = [i > 4 ? 11 : i ? 15 : 22, i ? 6 : 9, 7][level], R = level === 2 ? 0.2 : size;
    let last = null;
    for (const [r, h] of rows) {
      const n = r ? sides : 1;
      let ring = Array.from({ length: n }, (_, k) => {
        const a = (k / n) * Math.PI * 2, q = r * R * (1 + 0.11 * Math.sin(a * 3 + i * 2) + 0.06 * Math.sin(a * 5 + i));
        const x = cx + Math.sin(a) * q, z = cz + Math.cos(a) * q, at = top(new Vector3(x, 2, z), new Vector3(0, -1, 0)), v = new Vert(at.p.clone().addScaledVector(at.n, h * (0.026 + 0.17 * R) * fat));
        v.col = mix(mix('#3f5f30', '#6f9440', smoothstep(0, 0.7, h)), '#a9b957', 0.6 * smoothstep(0.7, 1, h) * (i % 2 ? 0.5 : 1));
        return v;
      });
      if (n === 1) ring = Array(sides).fill(ring[0]);
      if (last) for (let k = 0; k < sides; k++) m.addFace([last[k], ring[k], ring[(k + 1) % sides], last[(k + 1) % sides]].filter((v, l, all) => all.indexOf(v) === l), { smooth: true });
      last = ring;
    }
    return m;
  });
}

function build(level) {
  const parts = [], add = (surface, mesh, bone) => { parts.push([made(surface, mesh), bone]); return mesh; };
  const width = (y) => [[0, 0.2], [0.24, 0.3], [0.36, 0.385], [0.56, 0.43], [0.72, 0.405], [0.84, 0.31], [0.9, 0.17]].reduce((r, [h, w], i, all) => (i && y >= all[i - 1][0] ? all[i - 1][1] + (w - all[i - 1][1]) * clamp((y - all[i - 1][0]) / (h - all[i - 1][0])) : r), 0.2);
  // The cap closes in a round dome.
  const dome = (y) => (y < 0.62 ? width(y) : 0.42 * Math.sqrt(Math.max(0, 1 - ((y - 0.62) / 0.325) ** 2.3)));
  // The lower edge of the mud cap: hangs in tongues over the brow, reaches further down at the back.
  const edge = (a) => 0.665 - 0.06 * (1 - Math.cos(a)) + 0.012 * Math.cos(a * 5);
  const lean = (p) => { const k = smoothstep(0.35, 0.9, p.y); p.z += 0.06 * k * smoothstep(-0.1, 0.2, p.z); p.y += 0.045 * k * smoothstep(-0.1, 0.25, p.z); p.y -= 0.1 * smoothstep(0, -0.4, p.z) * k; };
  // Warm light on brow and shoulders, a pale belly, red-brown shade below.
  const coat = (p) => mix(mix(mix(LOW, HIDE, smoothstep(0.2, 0.48, p.y)), '#e2a868', 0.7 * smoothstep(0.42, 0.62, p.y) * smoothstep(-0.05, 0.35, p.z)), '#efc592', 0.55 * smoothstep(0.2, 0.06, Math.abs(p.x)) * smoothstep(0.42, 0.28, p.y) * smoothstep(0.02, 0.26, p.z));
  const body = turned([[0, 0.2], [0.2, 0.205], [0.35, 0.29], [0.425, 0.45], [0.425, 0.6], [0.36, 0.76], [0.21, 0.87], [0, 0.905]], { sides: [36, 18, 8][level], rings: [16, 9, 4][level], sx: 0.95, sz: 1.08, shape: lean, paint: (p) => coat(p) });
  plump(level, body);
  const hit = skin(body);
  const cap = turned(([[0, 0.2, 0.42, 0.62, 0.78, 0.9, 0.97, 1], [0, 0.3, 0.6, 0.85, 0.97, 1], [0, 0.4, 0.75, 1]][level]).map((t) => [1, t]), {
    sides: [30, 16, 8][level], rings: 0,
    shape: (p, { a, t }) => { const y0 = edge(a), y = y0 + (0.935 - y0) * t, w = t === 1 ? 0.0001 : dome(y) + (t === 0 ? -0.014 : 0.026); p.set(Math.sin(a) * w * 0.95, y, Math.cos(a) * w * 1.08); lean(p); },
    paint: (p, { t }) => mix('#5f3b30', '#7a4d3c', smoothstep(0, 0.6, t)),
  });
  plump(level, cap);
  const eyes = [1, -1].map((s) => spot(hit, { yaw: s * 27, y: 0.54 }));
  const muzzle = blob([0, 0.385, 0.42], [0.185, 0.12, 0.115], { sides: [24, 13, 7][level], rings: [11, 6, 4][level], pow: 0.9, paint: (p) => mix(mix('#dc9a78', NOSE, smoothstep(-0.09, 0.05, p.y)), '#eeb091', 0.6 * smoothstep(0.02, 0.06, p.y) * smoothstep(0.14, 0.08, Math.abs(p.x))) }), snout = skin(muzzle), mouth = spot(snout, { y: 0.335 });
  const rig = makeRig({
    turn: { axis: 'y', channel: 4 },
    ...twice('front', (s) => ({ parent: 'turn', pivot: [s * 0.215, 0.3, 0.2], axis: 'x', channel: s > 0 ? 0 : 1 })),
    ...twice('back', (s) => ({ parent: 'turn', pivot: [s * 0.21, 0.3, -0.2], axis: 'x', channel: s > 0 ? 2 : 3 })),
    torso: { parent: 'turn', axis: 'y', channel: 9 },
    body: { parent: 'torso', pivot: [0, 0.3, -0.12], axis: 'x', channel: 8 },
    muzzle: { parent: 'body', pivot: [0, 0.385, 0.33], axis: 'hide', channel: 7 },
    ...twice('ear', (s) => ({ parent: 'body', pivot: [s * 0.385, 0.62, 0.14], axis: 'z', channel: 6, gain: s })),
    tail: { parent: 'body', pivot: [0, 0.58, -0.43], axis: 'y', channel: 5 },
    ...faceBones('body', { eyes, mouth }),
  });
  rig.bones[rig.index.mouth].parent = rig.index.muzzle;
  add('velvet', body, 'body'); add('fur', cap, 'body'); add('velvet', graft(muzzle, body, 0.03, { light: 0.5, tint: 0.5 }), 'muzzle');
  const r = rng(11);
  if (level < 2) {
    // The wet part of the nose: a rounded patch between and over the nostrils.
    const nose = spot(snout, { y: 0.425, axis: [0, 0.36] });
    add('wet', relief(nose, { rx: 0.088, ry: 0.044, sides: level ? 10 : 22, form: (a) => 1 + 0.14 * Math.cos(a * 2 + Math.PI) - 0.1 * Math.cos(a), rows: level ? [[0, 0.008], [1, -0.002]] : [[0, 0.008], [0.7, 0.007], [0.9, 0.004], [1.02, -0.003]], paint: (q, x, y) => mix(mix('#c4685c', '#e28f7c', smoothstep(-0.4, 0.8, y)), '#e3a083', smoothstep(0.75, 1, q)) }), 'muzzle');
  }
  for (const [n, s] of PAIR) {
    // Thick horns, out and up: dark, blunt, polished tips, faint growth rings near the root.
    const horn = [[s * 0.22, 0.71, 0.225, 0.074], [s * 0.39, 0.765, 0.275, 0.074], [s * 0.465, 0.86, 0.3, 0.052], [s * 0.45, 0.957, 0.325, 0.017]];
    add('horn', limb(horn, { sides: [14, 9, 5][level], rings: [13, 6, 3][level], caps: [3, 2, 1][level], paint: (t) => mix(mix(mix('#a87855', HORN, smoothstep(0.12, 0.46, t)), '#e2bb8c', 0.35 * (level ? 0 : 0.5 + 0.5 * Math.cos(t * 41)) * smoothstep(0.66, 0.4, t)), '#6b4442', smoothstep(0.68, 0.97, t)) }), 'body');
    // Ears: a cupped leaf with a thick rim, hanging a little.
    const cup = 0.026;
    add('velvet', graft(limb([[s * 0.35, 0.63, 0.135, 0.03], [s * 0.41, 0.622, 0.145, 0.05], [s * 0.475, 0.592, 0.158, 0.062], [s * 0.53, 0.552, 0.168, 0.043], [s * 0.556, 0.527, 0.172, 0.012]], {
      sides: [14, 8, 3][level], rings: [8, 4, 2][level], caps: level ? 1 : 2, flat: 0.5, face: [0, 0.3, 1],
      paint: (t, p, c) => { const inner = smoothstep(0.35, 0.9, c) * smoothstep(0.12, 0.35, t) * smoothstep(0.95, 0.7, t); if (level < 2) { p.z -= cup * inner; p.y -= 0.3 * cup * inner; } return mix(mix(HIDE, LOW, 0.8 * t), '#ee9c84', inner * 0.95); },
    }), body, 0.05), `ear${n}`);
    for (const [bone, z] of [['front', 0.2], ['back', -0.2]]) {
      // Legs flow out of shoulder and haunch, swell at the knee and stand in cloven hooves.
      const hip = bone === 'back' ? 0.012 : 0;
      const leg = limb([[s * 0.16, 0.48, z * 0.8, 0.12 + hip], [s * 0.196, 0.345, z * 0.95, 0.127 + hip], [s * 0.215, 0.25, z, 0.106], [s * 0.223, 0.165, z + 0.006, 0.098], [s * 0.225, 0.085, z + 0.012, 0.102]], { sides: [16, 10, 4][level], rings: [6, 4, 1][level], caps: 1, end: 0.05, paint: (t, p) => mix(HIDE, LOW, smoothstep(0.34, 0.14, p.y)) });
      add('velvet', graft(leg, body, 0.055), `${bone}${n}`);
      const at = [s * 0.225, 0, z + 0.016];
      parts.push([hoof(level, at, 0.117, 0.104), `${bone}${n}`]);
      if (level < 2) {
        // Feathering over the hoof.
        const heel = (level ? [-140, -70, 0, 70, 140] : [-150, -95, -40, 20, 75, 125, 180]).map((d) => { const a = d * DEG, x = Math.sin(a), q = Math.cos(a); return { p: [at[0] + x * 0.092, 0.175, at[2] + q * 0.092], n: [x, 0.05, q], dir: [x * 0.2, -1, q * 0.2], len: 0.115 * r.range(0.85, 1.12), w: (level ? 0.062 : 0.05) * r.range(0.9, 1.15), lift: 0.1, side: r.range(-0.5, 0.5), tone: r() }; });
        for (const m of tufts(level, null, heel, (t, tone, p) => mix(mix(HIDE, LOW, smoothstep(0.34, 0.14, p.y)), '#c58b5c', smoothstep(0.3, 1, t) * (0.25 + 0.4 * tone)), { soft: 0.7, rings: [6, 4] })) add('velvet', m, `${bone}${n}`);
      }
    }
    if (level < 2) {
      add('velvet', nostril(spot(snout, { yaw: s * 21, y: 0.415, axis: [0, 0.36] }), { rx: 0.026, ry: 0.032, tilt: s * -20, skin: '#d98472', level, lift: 0.006 }), 'muzzle');
      add('velvet', cheek(spot(hit, { yaw: s * 47, y: 0.465 }), 0.056, '#ee7a58', coat, level, 0.7), 'body');
    }
  }
  // The tail: a cord that swings out and ends in a full brush.
  add('velvet', graft(limb([[0, 0.61, -0.4, 0.05], [0, 0.585, -0.475, 0.031], [0, 0.5, -0.555, 0.024], [0, 0.41, -0.578, 0.022], [0, 0.35, -0.575, 0.03]], { sides: [9, 5, 3][level], rings: [8, 4, 2][level], caps: 1, paint: (t) => mix(HIDE, LOW, smoothstep(0.5, 1, t)) }), body, 0.05), 'tail');
  const brush = (level ? [0, 180] : [0, 60, 120, 180, 240, 300]).map((d, i) => { const x = Math.sin(d * DEG), z = Math.cos(d * DEG); return { p: [x * 0.012, 0.385 - 0.012 * (i % 2), -0.576 + z * 0.012], n: [x, 0.15, z], dir: [0.02, -1, 0.05], len: level === 2 ? 0.17 : 0.16 * r.range(0.85, 1.1), w: level ? 0.055 : 0.04, lift: 0.05, side: r.range(-0.4, 0.4), tone: r() }; });
  for (const m of tufts(level, null, level === 2 ? brush.slice(0, 1) : brush, (t, tone) => mix(mix('#6b4232', MUD, tone), '#b27a50', smoothstep(0.35, 1, t) * (0.3 + 0.5 * tone)), { soft: 0.45, flat: 0.7 })) add('fur', m, 'tail');
  // The mane: long heavy locks from the crown over brow, shoulders and back, in three tiers.
  const top = skin(cap), over = (o, d) => { const a = top(o, d), b = hit(o, d); return a && b ? (a.p.distanceToSquared(o) < b.p.distanceToSquared(o) ? a : b) : a ?? b; }, mid = new Vector3(0, 0.62, 0), mane = [];
  const tiers = [[[60, 11, 0.36, 0.085], [38, 14, 0.33, 0.078], [17, 17, 0.27, 0.066], [1, 18, 0.19, 0.055]], [[58, 9, 0.36, 0.095], [30, 12, 0.31, 0.082], [5, 15, 0.21, 0.066]], [[22, 9, 0.26, 0.12]]][level];
  if (level < 2) tiers.push([46, 5, 0.3, 0.085]); // the forelock
  tiers.forEach(([up, count, len, w], row) => {
    for (let i = 0; i < count; i++) {
      const a = row > (level ? 2 : 3) ? [-0.62, -0.28, 0.08, 0.38, 0.72][i] : ((i + (row % 2) * 0.5 + r.range(-0.15, 0.15)) / count) * Math.PI * 2, b = (up + r.range(-5, 5)) * DEG, q = Math.cos(b), out = new Vector3(Math.sin(a) * q, Math.sin(b), Math.cos(a) * q);
      const at = top(mid.clone().addScaledVector(out, 2), out.negate());
      if (!at) continue;
      // Parted over the nose, swept back at the sides; the eyes stay free.
      const front = smoothstep(0.45, 1, Math.cos(a)), eye = smoothstep(0.7, 0.9, Math.cos(a)) * smoothstep(0.995, 0.95, Math.cos(a)), part = Math.sin(a) < 0 ? -1 : 1;
      mane.push({ p: at.p.toArray(), n: at.n.toArray(), dir: [Math.sin(a) + part * 0.5 * front, -1, Math.cos(a) - 0.5 * (1 - front)], len: len * r.range(0.85, 1.15) * (1 - 0.38 * eye) * (row > (level ? 2 : 3) ? 0.9 : row === (level ? 2 : 3) ? 1 - 0.34 * front : 1), w: w * r.range(0.8, 1.2), lift: 0.012 + 0.025 * r() + 0.022 * row, side: part * r.range(-0.12, 0.4), fall: 0.4, rise: 0.5 - 0.07 * row, tone: r() });
    }
  });
  for (const m of tufts(level, over, mane, (t, tone) => mix(mix('#7a4d3c', '#5f3b30', 0.7 * tone * smoothstep(0.2, 0, t)), mix('#8d5a3e', '#b67c4e', tone), smoothstep(0.35, 1, t) * (0.35 + 0.4 * tone)))) add('fur', m, 'body');
  for (const m of moss(level, top)) add('velvet', m, 'body');
  // A full tuft on the chest, short ones on the cheeks behind the blush.
  if (level < 2) {
    const chest = (level ? [[0, 0.31, 0.15], [-0.08, 0.33, 0.13], [0.08, 0.33, 0.13]] : [[-0.13, 0.345, 0.1], [0.13, 0.345, 0.1], [-0.065, 0.335, 0.13], [0.065, 0.335, 0.13], [0, 0.33, 0.14], [-0.095, 0.29, 0.1], [0.095, 0.29, 0.1], [-0.035, 0.28, 0.125], [0.035, 0.275, 0.12]]).map(([x, y, len]) => { const at = hit(new Vector3(x, y, 1), new Vector3(0, 0, -1)); return at && { p: at.p.toArray(), n: at.n.toArray(), dir: [x * 2.2, -1, 0.1], len: len * 1.25, w: level ? 0.06 : 0.046, lift: 0.2, side: x < 0 ? -0.4 : 0.4, tone: r() }; }).filter(Boolean);
    for (const m of tufts(level, hit, chest, (t, tone, p) => mix(coat(p), '#f0c68c', smoothstep(0.1, 0.9, t) * (0.7 + 0.3 * tone)), { soft: 0.6, flat: 0.6 })) add('velvet', m, 'body');
  }
  parts.push(...visage(level, { eyes, mouth, rx: 0.066, ry: 0.079, iris: '#a8622a', home: 'muzzle', smile: [0.05, -0.017], open: [0.055, 0.04], tilt: 10, brow: 1.1 }));
  return { rig, parts };
}

const STEP = [0.25, 0.75, 0.75, 0.25];
function move(out, a, A) {
  const go = A.go, still = 1 - go, idle = a.anim === 'idle' ? still : 0, f = A.phase, run = smoothstep(3, 6.5, A.speed);
  for (let i = 0; i < 4; i++) {
    // Trot on the diagonals; at a run the front and the hind pair go together.
    const own = wave(f, 1, STEP[i]), pair = wave(f, 1, i < 2 ? 0.1 : 0.55);
    out[i] = go * (0.55 + 0.3 * run) * (own + (pair - own) * run);
  }
  A.lift += go * (0.03 + 0.09 * run) * Math.abs(wave(f, run > 0.5 ? 0.5 : 1)); A.roll += go * 0.07 * (1 - run) * wave(f);
  A.pitch += go * run * 0.12 * wave(f, 1, 0.3) - go * 0.05 * run; A.squash *= 1 + go * 0.05 * wave(f, 2, 0.1);
  if (a.anim === 'paw') {
    // Scrapes the ground, head low, three times a second.
    const c = (A.t * 1.7) % 1;
    out[0] = key(c, [0, 0, 0.25, -0.75, 0.5, 0.65, 0.8, 0.15, 1, 0]);
    A.pitch -= 0.06; A.roll = -0.05; A.lift += 0;
  }
  // Snort: the muzzle swells. Stomp. "Hmph": eyes shut, face turned away.
  const s = idle * bump(habit(a, 4.3, 0.5, 0.2, 0.2)), h = idle * habit(a, 9.1, 2.6, 0.55), hmph = hold(h, 0.13);
  if (hmph > 0.5 && A.face === 'calm') A.face = 'closed';
  const stomp = idle * habit(a, 9.1, 0.8, 0.62), foot = key(stomp, [0, 0, 0.35, -0.6, 0.5, 0]);
  out[1] += foot; A.squash *= 1 - 0.05 * bump((stomp - 0.45) / 0.4);
  if (A.sit) { out[0] = out[1] = -1.35 * A.sit; out[2] = out[3] = -1.3 * A.sit; A.sink = 0.145 * A.sit; }
  if (A.doze) { out[0] = out[1] = -1.4 * A.doze; out[2] = out[3] = 1.4 * A.doze; A.sink = 0.145 * A.doze; }
  const air = clamp(A.lift * 5) * still;
  out[0] -= 0.7 * air; out[1] -= 0.7 * air; out[2] += 0.7 * air; out[3] += 0.7 * air;
  out[4] = A.twist * 0.6;
  out[5] = 0.6 * A.sway + 0.35 * wave(a.time, 0.6, a.seed) + 0.7 * bump(habit(a, 3.4, 0.7, 0.7, 0.2)) * wave(a.time, 4) + 0.6 * A.cheer * wave(A.t, 3) + 0.4 * go * wave(f);
  out[6] = 0.7 * A.bob - 0.25 * A.sit - 0.2 * A.doze + 0.6 * A.startle - 0.5 * A.hide - 0.35 * go * run + 0.5 * bump(habit(a, 5.2, 0.35, 0.3, 0.2));
  out[7] = -0.13 * s - 0.12 * A.gather * (0.5 + 0.5 * wave(A.t, 6)) - (a.anim === 'paw' ? 0.14 * bump((A.t * 1.7 + 0.4) % 1) : 0) - 0.08 * A.munch;
  out[8] = A.nod * 0.5 + 0.1 * go * run + 0.12 * A.hide + (a.anim === 'paw' ? 0.18 : 0) + 0.2 * max(0, -A.strike) - 0.3 * max(0, A.strike) - 0.16 * hmph - 0.2 * A.power + 0.1 * s;
  out[9] = A.look * 0.55 + 0.25 * A.sway + 0.42 * hmph;
}

defineYao({ id: 'juedun', height: 0.98, radius: 0.5, lean: 0.85, far: 110, gait: { kind: 'walk', reach: [0.8, 2.7] }, build, move });
