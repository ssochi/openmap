// 借壳蟹: a hermit crab in an enamel mug that somebody threw away. Runs sideways, peeks out from under the rim,
// and when it is frightened there is only a mug.
import { makeRig } from '../../../assets/animals-kit.js';
import { rng } from '../../../modeler/math.js';
import { defineYao } from './define.js';
import { DEG, PAIR, blob, blush, clamp, disc, faceBones, gaze, limb, lod, made, mix, rolled, skin, smoothstep, spot, stroke, turn, turned, twice } from './kit.js';
import { bump, habit, hold, key, max, wave } from './motion.js';

const CRAB = '#2fa9ba', DARK = '#1b6684', LIGHT = '#7fdcd8', PALE = '#ffe8c6', CORAL = '#f8694c', DEEP = '#c23b3c', CREAM = '#ffdcb4', ENAMEL = '#fbf6ea', COOL = '#cfd7e6', BLUE = '#2a5cab', NAVY = '#1f3f7c', IRON = '#34343f';
const R = 0.142, LEN = 0.25, TILT = 52; // the mug lies on its back, its mouth to the front
const seat = (mesh) => turn(mesh, { x: 90 + TILT, about: [0, LEN, 0], move: [0, 0.165 - LEN, 0.085] }); // from standing on its base to its place

/** A mug of enamelled sheet iron: rolled blue rim, foot ring, printed peony; where it was dropped the iron shows. */
function mug(level) {
  const parts = [], sides = lod(level, 23, 9), add = (what, m) => parts.push(made(what, m));
  const line = [LEN - 0.047, LEN - 0.038];
  const outside = level === 2 ? [[0, 0.008], [R * 0.93, 0], [R, 0.022], [R, 0.026], [R, LEN]]
    : [[0, 0.0135], [R * 0.35, 0.0135], [R * 0.7, 0.0135], [R * 0.735, 0.0115], [R * 0.79, 0.003], [R * 0.86, 0], [R * 0.94, 0.003], [R * 0.985, 0.0135], [R, 0.024], [R, 0.0255], [R, 0.09], [R, 0.15], [R, line[0] - 0.0015], [R, line[0]], [R, line[1]], [R, line[1] + 0.0015], [R * 1.01, LEN - 0.012], [R * 1.02, LEN]].filter((_, i) => !level || ![1, 3, 10, 11].includes(i));
  const cup = turned(outside, { sides, rings: 0, paint: (p) => {
    const r = Math.hypot(p.x, p.z);
    if (r < R * 0.8) return '#eef0f2';
    if (p.y < 0.0245) return BLUE;
    if (level < 2 && p.y > line[0] - 0.001 && p.y < line[1] + 0.001) return BLUE;
    return mix(COOL, ENAMEL, smoothstep(0.01, 0.12, p.y));
  } });
  add('enamel', cup);
  // The wall is thick: rim, then the inside that runs into the dark.
  add('enamel', rolled(R * 1.0, LEN, 0.0115, { h: 0.0105, sides, around: [7, 4, 3][level], paint: (p) => mix(NAVY, '#3f7ad0', smoothstep(LEN - 0.008, LEN + 0.009, p.y)) }));
  add('enamel', turned([[R * 0.94, LEN], [R * 0.93, LEN - 0.03], [R * 0.9, LEN - 0.09], [R * 0.72, LEN - 0.14]].slice(0, level === 2 ? 3 : 4), { sides, rings: 0, paint: (p) => mix('#dfe3ec', '#252b45', smoothstep(LEN - 0.005, LEN - 0.085, p.y)) }).flip(true));
  // Handle: a strap of blue enamel, towards the top of the left flank.
  const h = [[0.128, LEN - 0.056, 0, 0.0145], [0.178, LEN - 0.05, 0, 0.012], [0.216, LEN - 0.08, 0, 0.0115], [0.224, LEN * 0.5, 0, 0.012], [0.205, 0.08, 0, 0.0115], [0.168, 0.058, 0, 0.012], [0.128, 0.066, 0, 0.0145]];
  add('enamel', turn(limb(h, { sides: lod(level, 7, 3), rings: lod(level, 11, 3), caps: 1, flat: 1.65, paint: (t) => mix(BLUE, '#4a83d6', 0.6 * Math.sin(t * Math.PI)) }), { y: -28 }));
  if (level === 2) {
    // From afar only the red of the print is left.
    const at = spot(skin(cup), { yaw: 180, y: 0.115 });
    parts.push(disc(at, { rx: 0.054, lift: 0.004, rings: 1, sides: 7, paint: (q) => mix('#ffb0a4', '#f0606a', q) }));
    return parts.map(seat);
  }
  const hit = skin(cup), r = rng(7), print = (m) => parts.push(m); // printed: no highlight washes it out
  {
    const k = 1, at = spot(hit, { yaw: 180, y: 0.118 }), rich = level === 0;
    print(stroke(at, [[0.006, -0.05], [-0.004, -0.066], [0.002, -0.09]], (t) => 0.0065 * k * (1 - 0.4 * t), '#3f7d45', { lift: 0.0012, steps: rich ? 5 : 3 }));
    for (const [x, y, l, deg] of [[-0.052, -0.05, 0.034, 28], [0.056, -0.046, 0.036, -30], [-0.066, 0.004, 0.026, -8], [0.066, 0.012, 0.027, 14], [0.03, -0.078, 0.022, -52]].slice(0, rich ? 5 : 4)) {
      print(disc(at, { x: x * k, y: y * k, rx: l * k, ry: l * 0.47 * k, tilt: deg, lift: 0.0014, rings: rich ? 2 : 1, sides: rich ? 14 : 7, form: (a) => 1 - 0.16 * Math.abs(Math.cos(a)) ** 3, paint: (q, u, v) => mix(mix('#2f7348', '#6cb565', smoothstep(-0.5, 0.5, v)), '#a8d58a', 0.7 * smoothstep(0.28, 0, Math.abs(v)) * (1 - q)) }));
    }
    // Peony: three rounds of petals, deeper towards the heart.
    const rounds = rich ? [[8, 0.036, 0.0245], [6, 0.0225, 0.021], [5, 0.0105, 0.015]] : [[7, 0.034, 0.027], [5, 0.015, 0.021]];
    rounds.forEach(([n, out, size], i) => {
      for (let j = 0; j < n; j++) {
        const a = ((j + i * 0.5) / n) * Math.PI * 2 + r.range(-0.1, 0.1), z = size * k * r.range(0.92, 1.08), warm = r();
        print(disc(at, { x: Math.sin(a) * out * k, y: Math.cos(a) * out * k, rx: z, ry: z * 0.94, tilt: -a / DEG, lift: 0.0022 + i * 0.0013 + (j % 2) * 0.0006, rings: rich ? 2 : 1, sides: rich ? 12 : 7, form: (b) => 1 - 0.1 * Math.max(0, Math.cos(b)) ** 6,
          paint: (q, u, v) => mix(mix(i ? '#b3203c' : '#c92b45', mix('#f0566a', '#ff7f7c', warm), smoothstep(-0.65, 0.45, v)), '#ffc4bd', 0.75 * smoothstep(0.55, 1, v)) }));
      }
    });
    print(disc(at, { rx: 0.0075 * k, lift: 0.0058, bulge: 0.001, rings: 1, sides: rich ? 10 : 6, paint: (q) => mix('#ffe08a', '#e8a53c', q) }));
  }
  // Chips: a pale ledge of broken enamel, bare iron, a breath of rust.
  for (const [yaw, y, s, l] of [[208, LEN - 0.018, 0.022, 0.8], [140, 0.03, 0.021, 0.7], [-109, 0.165, 0.026, 0.85], [-96, 0.13, 0.009, 1], [-132, 0.2, 0.011, 0.8], [112, 0.205, 0.013, 0.9]]) {
    const k = r() * 6, at = spot(hit, { yaw, y }), form = (a) => 0.86 + 0.13 * Math.sin(a * 3 + k) + 0.07 * Math.sin(a * 5 + k * 2), n = level ? 7 : 15;
    print(disc(at, { rx: s * 1.17, ry: s * l * 1.2, lift: 0.0012, rings: 1, sides: n, form, paint: '#b9b1ac' }));
    add('iron', disc(at, { rx: s, ry: s * l, lift: 0.002, rings: 1, sides: n, form, paint: (q, u, v) => mix(IRON, '#8a5140', smoothstep(0.55, 1, q) * smoothstep(0.3, -0.6, v)) }));
  }
  return parts.map(seat);
}

function build(level) {
  const parts = [], coat = (p) => mix(mix(mix(DARK, CRAB, smoothstep(0.07, 0.15, p.y)), LIGHT, 0.55 * smoothstep(0.16, 0.21, p.y)), PALE, 0.95 * smoothstep(1.12, 0.62, Math.hypot(p.x / 0.1, (p.y - 0.098) / 0.052)) * smoothstep(0.1, 0.17, p.z));
  const body = blob([0, 0.13, 0.1], [0.125, 0.082, 0.112], { sides: lod(level, 15, 7), rings: lod(level, 6, 4), pow: 0.9, paint: DARK });
  for (const v of body.verts()) v.col = coat(v.p);
  // Eyes: two balls on fat stalks that look over the rim.
  const E = [0.066, 0.262, 0.182], ball = (p) => mix(mix(DARK, CRAB, smoothstep(-0.06, -0.02, p.y)), LIGHT, 0.75 * smoothstep(-0.02, 0.05, p.y));
  const balls = PAIR.map(([, s]) => blob([s * E[0], E[1], E[2]], [0.055, 0.058, 0.052], { sides: lod(level, 10, 5), rings: lod(level, 5, 3), paint: ball }));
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
  parts.push(...mug(level).map((m) => [m, 'shell']), [made('paint', body), 'body'], ...balls.map((b) => [made('paint', b), 'stalk']));
  for (const [n, s] of PAIR) {
    parts.push([made('horn', limb([[s * 0.046, 0.15, 0.138, 0.04], [s * 0.06, 0.2, 0.165, 0.031], [s * E[0], 0.236, 0.178, 0.036]], { sides: lod(level, 7, 4), rings: lod(level, 2, 1), caps: 1, paint: (t) => mix(CRAB, DARK, smoothstep(0.2, 0.9, t)) })), 'stalk']);
    if (level < 2) {
      // The upper lid: a cap with a rolled edge, a little lower on the outside.
      const c = [s * E[0], E[1], E[2]], pose = (m) => turn(m, { x: -12, z: s * -8, about: c }), lid = (level ? [1, 0.6, 0] : [1, 0.72, 0.4, 0]).map((t) => [Math.sin(t * 1.12) * 0.0575, Math.cos(t * 1.12) * 0.061]);
      const paint = (p) => mix(CRAB, LIGHT, 0.6 * smoothstep(0.035, 0.06, p.y));
      parts.push([made('paint', pose(turned(lid, { sides: lod(level, 11), rings: 0, at: c, paint }))), 'stalk'], [made('paint', pose(rolled(0.0517, 0.0268, 0.0034, { sides: lod(level, 11), around: level ? 3 : 5, at: c, paint: mix(DARK, CRAB, 0.8) }))), 'stalk']);
    }
    // Legs: thigh, knee, shin, a hard point.
    for (const [bone, z0, z1] of [['front', 0.09, 0.15], ['hind', 0.035, 0.02]]) {
      const zm = (z0 + z1) / 2;
      parts.push([made('horn', limb([[s * 0.085, 0.08, z0, 0.024], [s * 0.13, 0.103, (z0 + zm) / 2, 0.031], [s * 0.176, 0.116, zm, 0.0225], [s * 0.212, 0.085, (zm + z1) / 2, 0.0245], [s * 0.234, 0.044, z1, 0.0165], [s * 0.246, 0.008, z1 + 0.005, 0.0065]], { sides: lod(level, 6, 3), rings: lod(level, 7, 2), caps: 1, paint: (t) => mix(mix(mix(DARK, CRAB, smoothstep(0, 0.35, t)), LIGHT, 0.5 * Math.exp(-(((t - 0.42) / 0.07) ** 2))), mix(CORAL, CREAM, smoothstep(0.85, 1, t)), smoothstep(0.62, 0.8, t)) })), `${bone}${n}`]);
    }
    // One claw is much bigger: that is the one it waves.
    const k = s > 0 ? 1.45 : 1, cx = s * 0.182, cy = 0.108, cz = 0.2, at = (x, y, z, r) => [cx + s * x * k, cy + y * k, cz + z * k, r * k];
    parts.push([made('horn', limb([[s * 0.1, 0.115, 0.13, 0.026], [s * 0.15, 0.1, 0.15, 0.028], [cx, cy, cz - 0.004, 0.023]], { sides: lod(level, 8, 3), rings: lod(level, 4, 1), caps: 1, paint: (t) => mix(DARK, CRAB, t) })), `arm${n}`]);
    const shade = (t, p, c) => mix(mix(mix(DEEP, CORAL, smoothstep(0.02, 0.3, t)), '#ff9a70', 0.6 * smoothstep(0.1, 1, c) * smoothstep(0.7, 0.3, t)), CREAM, smoothstep(0.72, 0.95, t));
    // Palm and lower finger in one, a hooked upper finger.
    parts.push([made('paint', limb([at(0, 0, -0.006, 0.02), at(0.004, 0.001, 0.014, 0.036), at(0.004, -0.001, 0.036, 0.0385), at(-0.001, -0.014, 0.062, 0.024), at(-0.009, -0.016, 0.09, 0.015), at(-0.017, -0.004, 0.113, 0.006)], { sides: lod(level, 8, 4), rings: lod(level, 7, 2), caps: 1, both: true, flat: 0.86, face: [0, 1, 0], paint: shade })), `arm${n}`]);
    parts.push([made('paint', limb([at(0.004, 0.016, 0.03, 0.021), at(0.002, 0.029, 0.052, 0.0215), at(-0.006, 0.027, 0.08, 0.016), at(-0.016, 0.01, 0.108, 0.0055)], { sides: lod(level, 7, 3), rings: lod(level, 5, 2), caps: 1, both: !level, flat: 0.86, face: [0, 1, 0], paint: (t, p, c) => shade(0.25 + 0.75 * t, p, c) })), `claw${n}`]);
    if (level < 2) parts.push([blush(spot(hit, { yaw: s * 31, y: 0.117, axis: [0, 0.1] }), 0.0195, CORAL, coat, level, 0.9), 'body']);
  }
  parts.push(...gaze(level, { eyes, mouth, rx: 0.037, ry: 0.044, iris: '#3aa6dc', home: 'body', smile: [0.02, 0.009], open: [0.024, 0.022], lash: 0, pupil: 0.52 }));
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
