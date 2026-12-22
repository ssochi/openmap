// 犟墩牛: a stubborn little bull like a stone drum. Its head has sunk into its shoulders, dried mud hangs over its brow.
// Paws the ground, puts its horns down and runs; when nothing happens it turns up its nose.
import { makeRig } from '../../../assets/animals-kit.js';
import { Vector3 } from 'three';
import { rng } from '../../../modeler/math.js';
import { defineYao } from './define.js';
import { PAIR, blob, cheek, clamp, disc, face, faceBones, limb, locks, lod, made, mix, skin, smoothstep, spot, turned, twice } from './kit.js';
import { bump, habit, hold, key, max, wave } from './motion.js';

const HIDE = '#c98a55', LOW = '#8f5a3e', MUD = '#6b4636', MUDDY = '#94644a', NOSE = '#f6d3a8', HORN = '#fff0d0', HOOF = '#4a3034', MOSS = '#7fa64a';

function build(level) {
  const parts = [];
  const width = (y) => [[0, 0.2], [0.24, 0.3], [0.36, 0.385], [0.56, 0.43], [0.72, 0.405], [0.84, 0.31], [0.9, 0.17]].reduce((r, [h, w], i, all) => (i && y >= all[i - 1][0] ? all[i - 1][1] + (w - all[i - 1][1]) * clamp((y - all[i - 1][0]) / (h - all[i - 1][0])) : r), 0.2);
  // The cap closes in a round dome.
  const dome = (y) => (y < 0.62 ? width(y) : 0.42 * Math.sqrt(Math.max(0, 1 - ((y - 0.62) / 0.325) ** 2.3)));
  // The lower edge of the mud cap: hangs in tongues over the brow, reaches further down at the back.
  const edge = (a) => 0.665 - 0.06 * (1 - Math.cos(a)) + 0.012 * Math.cos(a * 5);
  const lean = (p) => { const k = smoothstep(0.35, 0.9, p.y); p.z += 0.06 * k * smoothstep(-0.1, 0.2, p.z); p.y += 0.045 * k * smoothstep(-0.1, 0.25, p.z); p.y -= 0.1 * smoothstep(0, -0.4, p.z) * k; };
  const coat = (p) => mix(mix(LOW, HIDE, smoothstep(0.2, 0.46, p.y)), '#e0a66c', 0.6 * smoothstep(0.42, 0.62, p.y) * smoothstep(0, 0.35, p.z));
  const body = turned([[0, 0.2], [0.2, 0.205], [0.35, 0.29], [0.425, 0.45], [0.425, 0.6], [0.36, 0.76], [0.21, 0.87], [0, 0.905]], { sides: lod(level, 24, 9), rings: lod(level, 13, 5), sx: 0.95, sz: 1.08, shape: lean, paint: (p) => coat(p) });
  const hit = skin(body);
  const cap = turned((level === 2 ? [0, 0.4, 0.75, 1] : level ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.14, 0.28, 0.42, 0.56, 0.7, 0.82, 0.92, 1]).map((t) => [1, t]), {
    sides: lod(level, 24, 8), rings: 0,
    shape: (p, { a, t }) => { const y0 = edge(a), y = y0 + (0.935 - y0) * t, w = t === 1 ? 0.0001 : dome(y) + (t === 0 ? -0.014 : 0.026); p.set(Math.sin(a) * w * 0.95, y, Math.cos(a) * w * 1.08); lean(p); },
    paint: (p, { t }) => mix(mix(MUD, '#7d5040', smoothstep(0, 0.6, t)), MOSS, 0.55 * smoothstep(0.86, 0.93, p.y)),
  });
  const eyes = [1, -1].map((s) => spot(hit, { yaw: s * 27, y: 0.54 }));
  const muzzle = blob([0, 0.385, 0.42], [0.185, 0.12, 0.115], { sides: lod(level, 18, 7), rings: lod(level, 9, 4), pow: 0.9, paint: (p) => mix('#e3a57e', NOSE, smoothstep(-0.09, 0.05, p.y)) }), snout = skin(muzzle), mouth = spot(snout, { y: 0.335 });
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
  parts.push([body, 'body'], [cap, 'body'], [muzzle, 'muzzle']);
  for (const [n, s] of PAIR) {
    // Thick horns, out and up, dark tips.
    parts.push([made('horn', limb([[s * 0.22, 0.71, 0.225, 0.07], [s * 0.39, 0.765, 0.275, 0.074], [s * 0.465, 0.86, 0.3, 0.052], [s * 0.45, 0.965, 0.325, 0.02]], { sides: lod(level, 12, 5), rings: lod(level, 8, 3), caps: 1, paint: (t) => mix(mix('#d9a877', HORN, smoothstep(0.05, 0.4, t)), '#7a5148', smoothstep(0.72, 1, t)) })), 'body']);
    parts.push([limb([[s * 0.37, 0.625, 0.14, 0.04], [s * 0.46, 0.6, 0.15, 0.062], [s * 0.54, 0.55, 0.165, 0.028]], { sides: lod(level, 8, 3), rings: lod(level, 4, 2), caps: 1, flat: 0.45, face: [0, 0.3, 1], paint: (t, p, c) => mix(mix(HIDE, LOW, t), '#f3b093', smoothstep(0.4, 0.9, c) * 0.8) }), `ear${n}`]);
    for (const [bone, z] of [['front', 0.2], ['back', -0.2]]) {
      parts.push([limb([[s * 0.185, 0.43, z * 0.85, 0.085], [s * 0.21, 0.3, z, 0.113], [s * 0.222, 0.17, z + 0.005, 0.1], [s * 0.225, 0.035, z + 0.015, 0.104]], { sides: lod(level, 13, 4), rings: lod(level, 5, 1), caps: level === 2 ? 1 : 2, end: 0.3, paint: (t, p) => mix(mix(HIDE, LOW, smoothstep(0.3, 0.17, p.y)), HOOF, smoothstep(0.105, 0.085, p.y)) }), `${bone}${n}`]);
    }
    if (level < 2) {
      parts.push([disc(spot(snout, { yaw: s * 20, y: 0.42, axis: [0, 0.36] }), { rx: 0.026, ry: 0.034, tilt: s * -18, lift: 0.004, rings: 1, sides: level ? 6 : 9, paint: (r) => mix('#5a2f2e', '#a5604e', r) }), 'muzzle']);
      parts.push([cheek(spot(hit, { yaw: s * 47, y: 0.465 }), 0.052, '#ee7a58', coat, level, 0.75), 'body']);
    }
  }
  parts.push([limb([[0, 0.6, -0.42, 0.03], [0, 0.55, -0.53, 0.026], [0, 0.42, -0.57, 0.024], [0, 0.34, -0.575, 0.058], [0, 0.27, -0.56, 0.02]], { sides: lod(level, 7, 3), rings: lod(level, 7, 3), caps: 1, paint: (t) => mix(HIDE, MUD, smoothstep(0.5, 0.65, t)) }), 'tail']);
  // The mane: rows of heavy locks over brow, shoulders and back, longest at the forehead.
  const r = rng(11), mane = [];
  const rows = level === 2 ? [[0.03, 11, 0.15]] : level ? [[0.03, 18, 0.17], [0.13, 13, 0.17]] : [[0.01, 24, 0.17], [0.08, 22, 0.18], [0.155, 19, 0.19], [0.215, 15, 0.19]];
  const top = skin(cap), MANE = '#75493a';
  rows.forEach(([up, count, len], row) => {
    for (let i = 0; i < count; i++) {
      const a = ((i + (row % 2) * 0.5 + r.range(-0.2, 0.2)) / count) * Math.PI * 2, y = edge(a) + up + r.range(-0.012, 0.012) + 0.03;
      const at = top(new Vector3(Math.sin(a) * 0.9, y, Math.cos(a) * 0.9 + 0.03), new Vector3(-Math.sin(a), 0, -Math.cos(a)));
      if (!at) continue;
      // Combed away from the parting over the nose; the brow gets the longest ones, the eyes stay free.
      const front = smoothstep(0.55, 1, Math.cos(a)), l = len * r.range(0.8, 1.15) * (1 - 0.22 * smoothstep(0.75, 0.93, Math.cos(a)) * smoothstep(0.985, 0.93, Math.cos(a)));
      mane.push({ p: at.p.toArray(), n: at.n.toArray(), dir: [Math.sin(a) * 0.3 + Math.sin(a) * 0.5 * front, -1, -0.25 * (1 - front)], len: l, w: 0.047 * r.range(0.85, 1.15) * (level ? 1.35 : 1), lift: 0.32, side: r.range(-0.7, 0.7), curl: r.range(0.1, 0.6), tone: r() * (1 - row * 0.28) });
    }
  });
  for (const m of locks(level, mane, (t, tone) => mix(mix(MANE, MUD, 0.55 * (1 - t) + 0.25 * tone), '#c08a5c', smoothstep(0.45, 1, t) * (0.12 + 0.62 * tone)))) parts.push([m, 'body']);
  // A tuft on the chest and at the end of the tail.
  if (level < 2) {
    const chest = [[0, 0.27, 0.13], [-0.09, 0.3, 0.12], [0.09, 0.3, 0.12], [-0.045, 0.24, 0.1], [0.045, 0.24, 0.1]].map(([x, y, len]) => { const at = hit(new Vector3(x, y, 1), new Vector3(0, 0, -1)); return at && { p: at.p.toArray(), n: at.n.toArray(), dir: [x * 1.5, -1, 0.1], len, w: len * 0.3, lift: 0.3, tone: r() }; }).filter(Boolean);
    for (const m of locks(level, chest, (t) => mix(HIDE, '#f3d3a0', 0.35 + 0.55 * t))) parts.push([m, 'body']);
  }
  const what = new Map([[muzzle, 'velvet'], [cap, 'fur']]);
  for (const p of parts) if (!p[0].materials[0].surface) made(what.get(p[0]) ?? 'fur', p[0]);
  parts.push(...face(level, { eyes, mouth, rx: 0.066, ry: 0.079, iris: '#9a5a28', home: 'muzzle', smile: [0.05, -0.017], open: [0.055, 0.04], tilt: 10, brow: 1.1 }));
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
