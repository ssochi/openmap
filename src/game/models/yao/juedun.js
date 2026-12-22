// 犟墩牛: a stubborn little bull like a stone drum. Its head has sunk into its shoulders, dried mud hangs over its brow.
// Paws the ground, puts its horns down and runs; when nothing happens it turns up its nose.
import { makeRig } from '../../../assets/animals-kit.js';
import { Vector3 } from 'three';
import { rng } from '../../../modeler/math.js';
import { defineYao } from './define.js';
import { DEG, PAIR, blob, flush, clamp, clumps, cuff, faceBones, graft, hoof, limb, made, mix, nostril, plump, relief, skin, smoothstep, spot, turned, twice, visage } from './kit.js';
import { PolyMesh, Vert } from '../../../modeler/index.js';
import { bump, habit, hold, key, max, wave } from './motion.js';

const HIDE = '#c98a55', LOW = '#8f5a3e', NOSE = '#f6d3a8', HORN = '#fff0d0';
// The mane: deep in the parting, chestnut, sunburnt at the tips.
const ROOT = '#54302a', MANE = '#824a30', SUN = '#c4824a';
/** Colour of a lock: t from root to tip, c = 1 on its ridge, -1 below. */
const strand = (t, tone, p, c) => mix(mix(ROOT, MANE, smoothstep(-0.2, 0.7, c) * (0.55 + 0.45 * smoothstep(0, 0.3, t))), SUN, smoothstep(0.35, 1, t) * smoothstep(-0.3, 0.9, c) * (0.45 + 0.45 * tone));

/** Moss that has settled on top: soft cushions of several sizes that grew into each other and hang over between the locks. */
function moss(level, top) {
  const list = [[0.0, 0.0, 0.15, 1], [0.13, 0.05, 0.085, 0.95], [-0.13, 0.06, 0.075, 0.8], [0.05, -0.15, 0.09, 0.85], [-0.09, -0.12, 0.07, 1], [0.03, 0.14, 0.055, 0.7]];
  const rows = [[[0, 1], [0.45, 0.93], [0.78, 0.66], [0.96, 0.24], [1.02, -0.4]], [[0, 1], [0.7, 0.74], [1, -0.2]], [[0, 0.8], [1, -0.3]]][level];
  return list.slice(0, [6, 4, 1][level]).map(([cx, cz, size, fat], i) => {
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
  // Where the hair ends: above the eyes, long between them and at the temples, over the flanks and down the back.
  const hem = (a) => { const d = Math.abs(a) / DEG; return 0.63 + 0.045 * smoothstep(6, 16, d) - 0.13 * smoothstep(40, 60, d) + 0.05 * smoothstep(75, 105, d) - 0.1 * smoothstep(120, 170, d); };
  const lean = (p) => { const k = smoothstep(0.35, 0.9, p.y); p.z += 0.06 * k * smoothstep(-0.1, 0.2, p.z); p.y += 0.045 * k * smoothstep(-0.1, 0.25, p.z); p.y -= 0.1 * smoothstep(0, -0.4, p.z) * k; };
  // Warm light on brow and shoulders, a pale belly, red-brown shade below.
  const coat = (p) => mix(mix(mix(LOW, HIDE, smoothstep(0.2, 0.48, p.y)), '#e2a868', 0.7 * smoothstep(0.42, 0.62, p.y) * smoothstep(-0.05, 0.35, p.z)), '#efc592', 0.55 * smoothstep(0.2, 0.06, Math.abs(p.x)) * smoothstep(0.42, 0.28, p.y) * smoothstep(0.02, 0.26, p.z));
  const body = turned([[0, 0.2], [0.2, 0.205], [0.35, 0.29], [0.425, 0.45], [0.425, 0.6], [0.36, 0.76], [0.21, 0.87], [0, 0.905]], { sides: [34, 18, 8][level], rings: [13, 9, 4][level], sx: 0.95, sz: 1.08, shape: lean, paint: (p) => coat(p) });
  plump(level, body);
  const hit = skin(body);
  // The mane is one combed mass: locks that run from the crown to an uneven hem, parted over the nose. Row 0 lies under the hem.
  const LOCKS = level === 2 ? 9 : 23, per = [5, 2, 1][level], rows = [[-0.02, 0, 0.09, 0.21, 0.37, 0.56, 0.76, 0.91, 1], [-0.02, 0, 0.2, 0.5, 0.8, 1], [0, 0.5, 1]][level], strandOf = (i, k) => 0.5 + 0.5 * Math.sin(i * k + 1.3);
  const comb = { ridge: 0, tone: 0, t: 0 };
  const cap = turned(rows.map((t) => [1, t]), {
    sides: LOCKS * per, rings: 0,
    shape: (p, { a, t: at }) => {
      const t = rows[Math.round(at * (rows.length - 1))], down = 1 - Math.max(t, 0), u = (((a < 0 ? a + Math.PI * 2 : a) / (Math.PI * 2)) * LOCKS + 1e-6) % LOCKS, i = Math.floor(u), f = u - i, arch = level === 2 ? 0.5 : 1 - Math.abs(2 * f - 1) ** 1.7;
      const size = strandOf(i, 2.4), part = Math.sin(a) < 0 ? -1 : 1, front = smoothstep(0.55, 1, Math.cos(a));
      // Locks of uneven width that wander on their way down and leave the parting to both sides.
      const c = a + 0.1 * Math.sin(3 * a + 1) + 0.05 * Math.sin(7 * a) + 0.09 * down * Math.sin(down * 5 + 2.2 * Math.sin(2 * a + 0.6)) + part * 0.12 * front * down * smoothstep(0, 0.12, Math.abs(a));
      const y0 = hem(c) + 0.035 - (0.055 + 0.05 * size) * arch * smoothstep(0.45, 1, down), y = y0 + (0.935 - y0) * Math.max(t, 0);
      const w = t === 1 ? 0.0001 : Math.max(dome(y), width(y)) + (t < 0 ? -0.03 : (0.012 + 0.028 * arch * (0.6 + 0.6 * size)) * smoothstep(0, 0.55, down) + 0.012 * smoothstep(0.03, 0.12, t));
      p.set(Math.sin(c) * w * 0.95, y - (t < 0 ? 0.004 : 0), Math.cos(c) * w * 1.08); lean(p);
      comb.ridge = arch; comb.tone = strandOf(i, 5.1); comb.t = down;
    },
    paint: () => strand(comb.t, comb.tone, null, comb.ridge * 1.2 - 0.3),
  });
  plump(level, cap);
  const eyes = [1, -1].map((s) => spot(hit, { yaw: s * 27, y: 0.54 }));
  const muzzle = blob([0, 0.385, 0.42], [0.185, 0.12, 0.115], { sides: [24, 13, 7][level], rings: [10, 6, 4][level], pow: 0.9, paint: (p) => mix(mix('#dc9a78', NOSE, smoothstep(-0.09, 0.05, p.y)), '#eeb091', 0.6 * smoothstep(0.02, 0.06, p.y) * smoothstep(0.14, 0.08, Math.abs(p.x))) }), snout = skin(muzzle), mouth = spot(snout, { y: 0.335 });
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
  const pad = (y) => mix('#8a4644', '#cf7f70', smoothstep(-0.7, 0.75, y));
  if (level < 2) {
    // The wet part of the nose: a rounded patch between and over the nostrils.
    const nose = spot(snout, { y: 0.42, axis: [0, 0.36] });
    add('wet', relief(nose, { rx: 0.105, ry: 0.052, sides: level ? 12 : 30, form: (a) => 1 + 0.1 * Math.cos(a * 2 + Math.PI) + 0.08 * Math.cos(a), rows: level ? [[0, 0.01], [0.7, 0.009], [1, -0.002]] : [[0, 0.011], [0.4, 0.012], [0.72, 0.011], [0.9, 0.007], [1.0, 0.002], [1.06, -0.004]], paint: (q, x, y) => mix(pad(y), '#c98468', smoothstep(0.88, 1.05, q)) }), 'muzzle');
  }
  for (const [n, s] of PAIR) {
    // Thick horns, out and up: dark, blunt, polished tips, faint growth rings near the root.
    const horn = [[s * 0.2, 0.7, 0.22, 0.07], [s * 0.34, 0.728, 0.268, 0.072], [s * 0.445, 0.79, 0.3, 0.06], [s * 0.488, 0.88, 0.32, 0.041], [s * 0.47, 0.962, 0.336, 0.018]];
    add('horn', limb(horn, { sides: [14, 8, 5][level], rings: [11, 5, 3][level], caps: [2, 1, 1][level], paint: (t) => mix(mix(mix('#a87855', HORN, smoothstep(0.12, 0.46, t)), '#e2bb8c', 0.4 * smoothstep(0.2, 0.05, t)), '#6b4442', smoothstep(0.68, 0.97, t)) }), 'body');
    // Ears: a cupped leaf with a thick rim, hanging a little.
    const cup = 0.03;
    add('velvet', graft(limb([[s * 0.35, 0.63, 0.135, 0.03], [s * 0.41, 0.622, 0.145, 0.052], [s * 0.475, 0.59, 0.158, 0.064], [s * 0.532, 0.545, 0.168, 0.05], [s * 0.567, 0.505, 0.174, 0.022]], {
      sides: [13, 8, 3][level], rings: [8, 4, 2][level], caps: level ? 1 : 3, flat: level === 1 ? 0.35 : 0.5, face: [0, 0.3, 1],
      paint: (t, p, c) => { const inner = smoothstep(0.35, 0.9, c) * smoothstep(0.12, 0.35, t) * smoothstep(0.95, 0.7, t); if (level < 2) { p.z -= cup * inner; p.y -= 0.3 * cup * inner; } return mix(mix(HIDE, LOW, 0.8 * t), '#ee9c84', inner * 0.95); },
    }), body, 0.05), `ear${n}`);
    for (const [bone, z] of [['front', 0.2], ['back', -0.2]]) {
      // Legs flow out of shoulder and haunch, narrow at the knee and stand in cloven hooves under a cuff of long hair.
      const hip = bone === 'back' ? 0.012 : 0;
      const leg = limb([[s * 0.155, 0.48, z * 0.8, 0.125 + hip], [s * 0.194, 0.355, z * 0.95, 0.134 + hip], [s * 0.215, 0.25, z, 0.107], [s * 0.223, 0.17, z + 0.006, 0.086], [s * 0.225, 0.08, z + 0.012, 0.092]], { sides: [16, 10, 4][level], rings: [6, 4, 1][level], caps: 1, end: 0.05, paint: (t, p) => mix(HIDE, LOW, smoothstep(0.36, 0.15, p.y)) });
      add('velvet', graft(leg, body, 0.055), `${bone}${n}`);
      const at = [s * 0.225, 0, z + 0.016];
      parts.push([hoof(level, at, 0.117, 0.104), `${bone}${n}`]);
      add('velvet', cuff(level, { at, lobes: [8, 5, 5][level], hang: 0.045, seed: s * 2 + z * 9, rows: [[0.076, 0.215, 0], [0.098, 0.18, 0.05], [0.12, 0.125, 0.55], [0.127, 0.09, 1], [0.105, 0.088, 0.9]], paint: (p, { t, ridge }) => (t === 1 ? ROOT : mix(mix(HIDE, LOW, smoothstep(0.36, 0.15, p.y)), mix('#7a4934', '#c98f58', ridge), smoothstep(0.25, 0.8, t) * 0.75)) }), `${bone}${n}`);
    }
    if (level < 2) {
      add('wet', nostril(spot(snout, { yaw: s * 19, y: 0.42, axis: [0, 0.36] }), { rx: 0.018, ry: 0.024, tilt: s * -28, skin: pad(0.1), hole: '#3d1a20', level, lift: 0.0115 }), 'muzzle');
      add('velvet', flush(level, spot(hit, { yaw: s * 49, y: 0.462 }), 0.075, '#f07a58', coat, 0.46), 'body');
    }
  }
  // The tail: a cord that swings out and ends in a full brush.
  add('velvet', graft(limb([[0, 0.61, -0.4, 0.05], [0, 0.585, -0.475, 0.031], [0, 0.5, -0.555, 0.024], [0, 0.41, -0.578, 0.022], [0, 0.35, -0.575, 0.03]], { sides: [9, 5, 3][level], rings: [8, 4, 2][level], caps: 1, paint: (t) => mix(HIDE, LOW, smoothstep(0.5, 1, t)) }), body, 0.05), 'tail');
  // The brush at its end: one drop of hair, its locks wound a little round each other.
  const twist = { ridge: 0, t: 0 }, brush = level === 2 ? 3 : 5;
  add('fur', turned((level ? [[0.02, 0.4], [0.05, 0.315], [0.0, 0.175]] : [[0.016, 0.415], [0.03, 0.39], [0.047, 0.35], [0.052, 0.305], [0.044, 0.258], [0.027, 0.212], [0.012, 0.18], [0, 0.166]]).map(([w, y]) => [w, y]), {
    sides: brush * [4, 2, 1][level], rings: 0, at: [0, 0, -0.576],
    shape: (p, { a, t }) => { twist.t = t; twist.ridge = level === 2 ? 0.6 : 0.5 + 0.5 * Math.cos(a * brush); const w = 1 + 0.17 * (twist.ridge - 0.5) * Math.min(1, (1 - t) * 4), c = Math.cos(1.2 * (1 - t)), q = Math.sin(1.2 * (1 - t)), { x, z } = p; p.x = (x * c - z * q) * w; p.z = (x * q + z * c) * w + 0.02 * (1 - t) ** 2; },
    paint: () => strand(1 - twist.t, 0.7, null, twist.ridge * 1.3 - 0.3),
  }), 'tail');
  // Loose locks over it, long ones, of every size.
  const top = skin(cap), over = (o, d) => { const a = top(o, d), b = hit(o, d); return a && b ? (a.p.distanceToSquared(o) < b.p.distanceToSquared(o) ? a : b) : a ?? b; }, crown = new Vector3(0, 0.62, 0), mane = [];
  // [yaw, degrees above the middle, half width, ends so far above the hem, side, curl]
  const loose = [[[8, 66, 0.052, -0.035, 0.75, 1.1], [-10, 62, 0.06, 0.0, -0.5, -0.9], [-70, 52, 0.05, -0.01, -0.3, -0.6], [-128, 46, 0.056, 0.02, 0.3, 0.8], [166, 62, 0.056, 0.0, 0.3, 0.9]], [[8, 66, 0.06, -0.03, 0.75, 1.1], [-10, 62, 0.07, 0.0, -0.5, -0.9], [-128, 46, 0.07, 0.02, 0.3, 0.8]], []][level];
  for (const [yaw, up, w, above, side, curl] of loose) {
    const a = yaw * DEG, q = Math.cos(up * DEG), out = new Vector3(Math.sin(a) * q, Math.sin(up * DEG), Math.cos(a) * q), at = top(crown.clone().addScaledVector(out, 2), out.negate());
    mane.push({ p: at.p.toArray(), n: at.n.toArray(), dir: [Math.sin(a), -1, Math.cos(a)], len: 0.6, to: hem(a) + above, w, thick: 0.6, sink: 0.12, lift: 0.02, side, curl, fall: 0.3, tone: r() });
  }
  for (const m of clumps(level, over, mane, strand)) add('fur', m, 'body');
  for (const m of moss(level, top)) add('velvet', m, 'body');
  // A full beard on the chest.
  if (level < 2) {
    const chest = (level ? [[0, 0.33, 0.17]] : [[-0.115, 0.36, 0.14], [0.115, 0.36, 0.14], [-0.045, 0.345, 0.19], [0.045, 0.345, 0.2]]).map(([x, y, len]) => { const at = hit(new Vector3(x, y, 1), new Vector3(0, 0, -1)); return at && { p: at.p.toArray(), n: at.n.toArray(), dir: [x * 0.8, -1, 0], len, w: level ? 0.09 : 0.05, thick: 0.6, sink: 0.4, lift: 0.12, side: x < 0 ? 0.4 : -0.4, curl: x < 0 ? 0.5 : -0.5, tone: r() }; }).filter(Boolean);
    for (const m of clumps(level, hit, chest, (t, tone, p, c) => mix(mix(coat(p), LOW, 0.4 * smoothstep(0.5, -0.5, c)), '#f4d09a', smoothstep(0.1, 0.8, t) * smoothstep(-0.4, 0.8, c)))) add('velvet', m, 'body');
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
