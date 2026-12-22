// 灶蹦 and its grown form 掀盖蹦: a stove cricket that is a clay pot. Hops on two big folded legs, wears the lid as a hat,
// and the fire inside shines out of the gap. When it grows up the lid stays open and the fire comes out.
import { makeRig } from '../../../assets/animals-kit.js';
import { defineYao } from './define.js';
import { blob, cheek, disc, face, faceBones, limb, lod, made, mix, PAIR, skin, smoothstep, spot, turned, twice } from './kit.js';
import { bump, clamp, habit, hold, key, lerp, max, sin, wave } from './motion.js';

const SMALL = {
  id: 'zaobeng', height: 0.56, radius: 0.24, k: 1,
  pot: [[0, 0.062], [0.075, 0.064], [0.142, 0.115], [0.172, 0.2], [0.168, 0.28], [0.142, 0.345], [0.13, 0.372]],
  rim: [0.13, 0.372], lid: 0.172, dome: 0.075, eye: [0.042, 0.056], eyeY: 0.255, eyeYaw: 28, mouthY: 0.193, flame: 0.55, arms: 1, rest: 0,
  coat: '#ee6a3a', dark: '#c2452c', belly: '#ffe2b0', legs: '#d2502f', feet: '#7a3036', iron: '#4b5164', blush: '#ff6f61',
};
const BIG = {
  id: 'zaobeng2', height: 0.98, radius: 0.36, k: 1.42,
  pot: [[0, 0.075], [0.07, 0.077], [0.13, 0.115], [0.166, 0.19], [0.17, 0.275], [0.15, 0.352], [0.138, 0.385]],
  rim: [0.138, 0.385], lid: 0.182, dome: 0.07, eye: [0.038, 0.049], eyeY: 0.27, eyeYaw: 27, mouthY: 0.207, flame: 1, arms: 1.35, rest: -1.72,
  coat: '#d24a30', dark: '#8f2c2a', belly: '#ffd092', legs: '#a93529', feet: '#54262f', iron: '#3f4457', blush: '#ff8a4c',
};

function build(S, level) {
  const { k } = S, [rr, ry] = S.rim, parts = [], big = S.rest !== 0;
  const s3 = (p) => p.map((v) => v * k), hinge = s3([0, ry + 0.02, -rr * 0.95]);
  const bellyAt = (p) => smoothstep(1.05, 0.6, Math.hypot(p.x / (0.13 * k), (p.y - 0.13 * k) / (0.115 * k))) * smoothstep(0, 0.07 * k, p.z);
  const coat = (p) => mix(mix(mix(S.dark, S.coat, smoothstep(0.05 * k, 0.17 * k, p.y)), '#f58a4a', 0.55 * smoothstep(0.2 * k, 0.34 * k, p.y)), S.belly, bellyAt(p));
  const body = turned(S.pot.map(([r, y]) => [r * k, y * k]), { sides: lod(level, 19, 7), rings: lod(level, 8, 4), sz: 0.96, paint: coat });
  const hit = skin(body);
  const eyes = [1, -1].map((s) => spot(hit, { yaw: s * S.eyeYaw, y: S.eyeY * k })), mouth = spot(hit, { y: S.mouthY * k });
  const rig = makeRig({
    turn: { axis: 'y', channel: 4 },
    torso: { parent: 'turn', axis: 'y', channel: 7 },
    pot: { parent: 'torso', pivot: s3([0, 0.1, 0]), axis: 'x', channel: 8 },
    lid: { parent: 'pot', pivot: hinge, axis: 'x', channel: 3 },
    flame: { parent: 'pot', pivot: s3([0, ry - 0.03, 0]), axis: 'scale', channel: 9 },
    feeler: { parent: 'pot', pivot: s3([0, ry, 0.12]), axis: 'x', channel: 6 },
    ...twice('arm', (s) => ({ parent: 'pot', pivot: s3([s * 0.15, 0.205, 0.06]), axis: 'z', channel: 5, gain: s })),
    ...twice('hip', (s) => ({ parent: 'turn', pivot: s3([s * 0.125, 0.15, -0.045]), axis: 'x', channel: s > 0 ? 0 : 1 })),
    ...twice('knee', (s, n) => ({ parent: `hip${n}`, pivot: s3([s * 0.21, 0.29, -0.135]), axis: 'x', channel: 2 })),
    ...faceBones('pot', { eyes, mouth }),
  });
  parts.push([made('clay', body), 'pot']);

  // Rim of the pot and the embers in it.
  const lip = [[rr - 0.012, ry - 0.014], [rr + 0.018, ry - 0.006], [rr + 0.014, ry + 0.016], [rr - 0.014, ry + 0.018]];
  if (level < 2) parts.push([turned(lip.map((v) => s3(v)), { sides: lod(level, 20, 8), rings: 0, sz: 0.96, paint: (p, f) => mix(S.dark, '#ffb04a', f.t) }), 'pot']);
  parts.push([turned([[rr - 0.004, ry - 0.004], [rr - 0.022, ry + 0.034], [0, ry + 0.044]].map((v) => s3(v)), { sides: lod(level, 14, 6), rings: 0, paint: (p, f) => mix('#ffb52e', '#fff3a8', f.t) }), 'pot']);

  // The lid: an iron hat with a wooden knob.
  const y0 = ry + 0.042, R = S.lid;
  const hat = [[0, y0 + 0.018], [R * 0.97, y0 - 0.005], [R * 1.06, y0 + 0.006], [R * 1.0, y0 + 0.023], [R * 0.78, y0 + S.dome * 0.64], [R * 0.42, y0 + S.dome * 0.94], [0, y0 + S.dome]];
  const cap = turned((level === 2 ? hat.filter((_, i) => i !== 1 && i !== 4) : hat).map((v) => s3(v)), { sides: lod(level, 22, 8), rings: 0, sz: 0.98, paint: (p, { t }) => {
    const y = p.y / k - y0;
    return t < 0.2 ? mix('#ffb03a', '#a8482e', t * 6) : y < 0.026 ? mix('#a9aec0', S.iron, smoothstep(0.014, 0.026, y)) : mix(S.iron, '#969db6', smoothstep(0.02, S.dome, y) * 0.8);
  } });
  parts.push([made('iron', cap), 'lid']);
  // Vents: the fire shows through the iron from above, too.
  if (level < 2) {
    const top = skin(cap);
    for (const yaw of [0, 60, -60, 135, -135]) parts.push([disc(spot(top, { yaw, y: (y0 + S.dome * 0.5) * k, tip: 62, out: R * 0.62 * k }), { rx: 0.017 * k, ry: 0.024 * k, rings: 1, sides: level ? 5 : 8, lift: 0.003, paint: (r) => mix('#fff6b0', '#ff9a2a', r) }), 'lid']);
  }
  parts.push([blob(s3([0, y0 + S.dome + 0.016, 0]), s3([0.033, 0.028, 0.033]), { sides: lod(level, 9, 5), rings: lod(level, 5, 3), paint: (p) => mix('#a9662f', '#f0b765', smoothstep(-0.02 * k, 0.02 * k, p.y)) }), 'lid']);

  // Fire: one fat curl and two small ones.
  const lick = (x, z, h, r, lean) => limb([[x, ry - 0.02, z, r * 0.7], [x * 1.1, ry + h * 0.3, z, r], [x * 1.1 + lean, ry + h * 0.62, z - 0.01, r * 0.62], [x + lean * 0.4, ry + h, z, r * 0.1]].map((v) => s3(v)), {
    sides: lod(level, 7, 4), rings: lod(level, 5, 3), caps: 1, paint: (t) => mix(mix('#fff3a8', '#ffb02a', smoothstep(0.05, 0.5, t)), '#f0522a', smoothstep(0.45, 1, t)),
  });
  const F = big ? 1 : 0.8;
  parts.push([lick(0, 0, 0.27 * F, 0.088, 0.03), 'flame']);
  if (level < 2) parts.push([lick(0.055, 0.02, 0.15 * F, 0.05, 0.02), 'flame'], [lick(-0.06, -0.01, 0.17 * F, 0.052, -0.026), 'flame']);

  // Feelers with glowing tips (they carry the outline of a cricket).
  for (const s of [1, -1]) {
    const path = [[s * 0.085, ry - 0.012, 0.105, 0.013], [s * 0.15, ry + 0.03, 0.185, 0.0125], [s * 0.205, ry + 0.12, 0.2, 0.012], [s * 0.235, ry + 0.185, 0.14, 0.011]].map((v) => s3(v));
    parts.push([limb(path, { sides: lod(level, 5, 3), rings: lod(level, 5, 2), caps: 1, paint: (t) => mix(S.dark, S.feet, t) }), 'feeler']);
    parts.push([blob(path[3].slice(0, 3), 0.03 * k, { sides: lod(level, 8, 4), rings: lod(level, 4, 2), paint: (p) => mix('#ff7a1f', '#ffe07a', smoothstep(-0.02 * k, 0.02 * k, p.y)) }), 'feeler']);
  }

  for (const [n, s] of PAIR) {
    const q = S.arms;
    parts.push([limb([[s * 0.145, 0.215, 0.055, 0.026], [s * 0.185, 0.195, 0.085, 0.025 * q], [s * 0.2, 0.165, 0.125, 0.032 * q]].map((v) => s3(v)), { sides: lod(level, 7, 3), rings: lod(level, 3, 1), caps: level ? 1 : 2, paint: (t) => mix(S.legs, S.feet, smoothstep(0.45, 0.75, t)) }), `arm${n}`]);
    // Hind legs: a fat drumstick up to the knee, the shin down again, a long foot.
    parts.push([limb([[s * 0.12, 0.13, -0.03, 0.05], [s * 0.175, 0.185, -0.08, 0.066], [s * 0.208, 0.29, -0.135, 0.037]].map((v) => s3(v)), { sides: lod(level, 9, 4), rings: lod(level, 4, 2), caps: level ? 1 : 2, paint: (t, p, c) => mix(mix(S.legs, S.coat, 0.6 * (0.5 + 0.5 * c)), S.dark, smoothstep(0.6, 1, t)) }), `hip${n}`]);
    parts.push([limb([[s * 0.21, 0.29, -0.137, 0.03], [s * 0.212, 0.16, -0.125, 0.026], [s * 0.208, 0.05, -0.105, 0.028]].map((v) => s3(v)), { sides: lod(level, 6, 3), rings: lod(level, 3, 1), caps: 1, paint: (t) => mix(S.legs, S.feet, smoothstep(0.35, 0.8, t)) }), `knee${n}`]);
    parts.push([limb([[s * 0.207, 0.034, -0.13, 0.03], [s * 0.215, 0.037, -0.04, 0.037], [s * 0.225, 0.032, 0.05, 0.031]].map((v) => s3(v)), { sides: lod(level, 7, 4), rings: lod(level, 2, 1), caps: level ? 1 : 2, both: true, paint: (t, p) => mix('#4a2028', S.feet, smoothstep(0, 0.06 * k, p.y)) }), `knee${n}`]);
  }

  for (const p of parts) if (/feeler|arm|hip|knee/.test(p[1])) made('shell', p[0]);
  parts.push(...face(level, { eyes, mouth, rx: S.eye[0] * k, ry: S.eye[1] * k, iris: '#e0702a', home: 'pot', smile: [0.02 * k, 0.012 * k], open: [0.027 * k, 0.026 * k], tilt: -4, brow: big ? 1.25 : 1 }));
  if (level < 2) for (const s of [1, -1]) parts.push([cheek(spot(hit, { yaw: s * 50, y: (S.mouthY + 0.004) * k }), 0.027 * k, S.blush, coat, level), 'pot']);
  return { rig, parts };
}

function move(S, out, a, A) {
  const f = A.phase % 1, go = A.go, air = go * hold((f - 0.2) / 0.72, 0.22), crouch = max(0, 1 - A.squash) * 2.2 + 0.5 * go * bump((f + 0.12) / 0.3);
  const big = S.rest !== 0, still = go ? 0 : 1, idle = a.anim === 'idle' ? still : 0;
  // Legs: folded on the ground, thrown back in the air, stuck out in front when it sits.
  const fly = clamp((A.lift / S.k) * 5.5), sit = A.sit;
  const legs = -1.15 * fly + 0.32 * crouch * (1 - fly) + 0.75 * sit, tap = idle * bump(habit(a, 5.3, 0.9, 0.3, 0.3)) * max(0, wave(a.time, 5));
  out[0] = legs - 0.16 * A.gather; out[1] = legs - 0.12 * tap - 0.16 * A.gather;
  out[2] = 1.75 * fly - 0.42 * crouch * (1 - fly) - 1.55 * sit + (a.anim === 'paw' ? 0.35 * max(0, wave(A.t, 2.6)) : 0);
  // Hiccup: pressure, rattle, the lid pops up and a flame looks out.
  const h = idle * habit(a, 6.4, 1.5, 0.1), rattle = h > 0 && h < 0.45 ? h / 0.45 : 0, pop = h ? key(h, [0.42, 0, 0.5, 1, 0.62, 0.7, 0.8, 0]) : 0;
  A.squash *= 1 - 0.1 * rattle + 0.12 * pop - 0.16 * (h ? key(h, [0.62, 0, 0.72, 1, 0.9, 0]) : 0);
  A.lift += 0.05 * pop;
  A.wide += 0.2 * pop;
  if (pop > 0.3 && A.mouth < 0.7) A.mouth = 0.8 * pop;
  const shut = A.hide + A.doze * 0.6, open = max(pop * 0.5, A.power * 1.15, 0.5 * A.startle, 0.35 * A.cheer * (0.5 + 0.5 * wave(A.t, 1.9)), 0.3 * hold(A.strike));
  const clink = 0.05 * (rattle + A.gather * 1.5) * sin(a.time * 58) + 0.12 * max(0, -A.bob) * (1 - shut);
  if (big) {
    // The lid hangs in its neck like a hat; it only comes down for cover.
    out[3] = S.rest * (1 - max(A.hide, 0.8 * A.doze)) + 0.35 * A.bob - 0.25 * A.power + clink;
    out[9] = (1 + 0.07 * wave(a.time, 2.3) + 0.05 * wave(a.time, 3.7, 0.2) + 0.25 * max(0, A.bob)) * (1 - 0.62 * A.hide) * lerp(1, 0.4, A.doze) * lerp(1, 0.55, sit) + 0.45 * A.power - 0.25 * A.gather + 0.12 * A.strike;
  } else {
    out[3] = -0.07 - open - clink;
    out[9] = clamp(open * 1.5) * S.flame * (1.1 + 0.12 * wave(a.time, 4.1)) * (A.power > 0.1 ? 1.7 : 1);
  }
  out[4] = A.twist;
  out[5] = 0.25 * wave(a.time, 0.42, a.seed) * still + 0.75 * air + 1.5 * A.cheer + 1.35 * A.power + 0.6 * A.startle - 0.3 * A.strike - 0.35 * sit + 0.9 * A.hide + 0.5 * A.munch;
  out[6] = 0.7 * A.bob + 0.35 * A.sit + 0.3 * A.doze - 0.35 * A.startle - 0.3 * A.power + 0.12 * wave(a.time, 0.55, a.seed) + 0.25 * bump(habit(a, 4.1, 0.5, 0.6)) * wave(a.time, 6);
  out[7] = A.look * 0.9 + 0.4 * A.sway + idle * 0.35 * (key(habit(a, 7.9, 2.4, 0.55, 0.35), [0, 0, 0.12, 1, 0.45, 1, 0.58, -1, 0.88, -1, 1, 0]));
  out[8] = A.nod * 0.6 - 0.1 * A.strike;
}

for (const S of [SMALL, BIG]) {
  defineYao({
    id: S.id, height: S.height, radius: S.radius, lean: 0.35,
    gait: { kind: 'hop', reach: [0.55 * S.k ** 0.5, 2.3 * S.k ** 0.5], height: [0.13 * S.k, 0.3 * S.k] },
    build: (level) => build(S, level),
    move: (out, a, A) => move(S, out, a, A),
  });
}

