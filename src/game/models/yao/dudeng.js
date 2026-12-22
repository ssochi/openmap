// 独灯鸟: a standing lamp of a bird. One leg, a shade for a hat, a bright face under it and a pull cord it likes to pull.
import { makeRig } from '../../../assets/animals-kit.js';
import { rng } from '../../../modeler/math.js';
import { defineYao } from './define.js';
import { DEG, FEATHER, PAIR, blob, cheek, clamp, faceBones, graft, limb, made, mix, onSkin, plump, skin, smoothstep, spot, tufts, turned, twice, visage } from './kit.js';
import { bump, habit, hold, key, max, wave } from './motion.js';

const TEAL = '#2b8fab', NIGHT = '#1d5680', SKY = '#86d3d8', RED = '#e2492f', WINE = '#a92a26', AMBER = '#ffb84a', GLOW = '#fff0b0', DOWN = '#ffe2a6', LEG = '#dd7838', BRASS = '#f0bd4c';

/** The shade: pleated paper over a light, brightest where the head shines behind it. A closed skin, so that it has an edge. */
function shade(level) {
  const pleats = [18, 9, 4][level], sides = pleats * 2;
  // [radius, y, how deep the pleats are, 1 = inside]
  const rows = [[[0.02, 0.566, 0, 1], [0.12, 0.556, 0.3, 1], [0.186, 0.466, 0.1, 1], [0.196, 0.459, 0.1, 0], [0.202, 0.47, 0.2, 0], [0.18, 0.512, 0.9, 0], [0.152, 0.562, 1, 0], [0.122, 0.61, 0.7, 0], [0.09, 0.65, 0.4, 0], [0.07, 0.664, 0.1, 0]], [[0, 0.56, 0, 1], [0.182, 0.47, 0.8, 1], [0.2, 0.463, 1, 0], [0.152, 0.562, 0.9, 0], [0.088, 0.652, 0.4, 0], [0, 0.668, 0, 0]], [[0.2, 0.462, 0, 0], [0.152, 0.562, 0, 0], [0.085, 0.655, 0, 0], [0, 0.668, 0, 0]]][level];
  return turned(rows, {
    sides, rings: 0,
    shape: (p, { a, t }) => { const i = Math.round(t * (rows.length - 1)), [r, , deep] = rows[i], w = r * (1 + 0.045 * deep * Math.cos(a * pleats)); p.set(Math.sin(a) * w, p.y - 0.006 * deep * Math.cos(a * pleats) * (p.y < 0.475 ? 1 : 0), Math.cos(a) * w); },
    paint: (p, { a, t }) => {
      const [, y, deep, inside] = rows[Math.round(t * (rows.length - 1))], ridge = 0.5 + 0.5 * Math.cos(a * pleats);
      if (inside) return mix(GLOW, AMBER, 0.35 * smoothstep(0.5, 0.47, y));
      const lit = mix(mix('#ffe08a', AMBER, smoothstep(0.5, 0.6, y)), '#ea7430', smoothstep(0.57, 0.665, y));
      return mix(mix(lit, '#e2682c', 0.42 * (1 - ridge) * deep), '#ff9a48', 0.5 * smoothstep(0.49, 0.462, y));
    },
  });
}

function build(level) {
  const parts = [], add = (surface, mesh, bone) => { parts.push([made(surface, mesh), bone]); return mesh; }, r = rng(17);
  // Light from within: palest at the crown, amber down at the cheeks, a dark nape.
  const bulb = (p) => mix(mix(mix('#b8692c', '#eaae5e', smoothstep(0.32, 0.415, p.y)), '#ffd98a', smoothstep(0.42, 0.51, p.y)), '#174a66', smoothstep(0.05, -0.055, p.z));
  // Bulb (the head) and the round body under it.
  const head = blob([0, 0, 0], [0.122, 0.112, 0.115], { sides: [26, 14, 8][level], rings: [13, 8, 4][level], paint: GLOW }).translate(0, 0.41, 0.005);
  for (const v of head.verts()) v.col = bulb(v.p).clone();
  const coat = (p) => {
    const breast = smoothstep(1.12, 0.62, Math.hypot(p.x / 0.088, (p.y - 0.262) / 0.08)) * smoothstep(0.02, 0.09, p.z);
    return mix(mix(mix(NIGHT, TEAL, smoothstep(0.18, 0.31, p.y)), NIGHT, 0.4 * smoothstep(0, -0.13, p.z)), DOWN, breast);
  };
  const body = turned([[0, 0.166], [0.07, 0.176], [0.125, 0.23], [0.137, 0.3], [0.108, 0.365], [0.05, 0.395], [0, 0.4]], { sides: [30, 14, 8][level], rings: [14, 7, 4][level], sz: 1.08, paint: coat });
  plump(level, head); plump(level, body);
  const hit = skin(head), eyes = [1, -1].map((s) => spot(hit, { yaw: s * 27, y: 0.418 })), mouth = spot(hit, { y: 0.362 });
  const rig = makeRig({
    turn: { axis: 'y', channel: 4 },
    leg: { parent: 'turn', pivot: [0, 0.2, 0], axis: 'x', channel: 0 },
    foot: { parent: 'leg', pivot: [0, 0.025, 0], axis: 'x', channel: 1 },
    body: { parent: 'turn', pivot: [0, 0.2, 0], axis: 'x', channel: 8 },
    tilt: { parent: 'body', pivot: [0, 0.34, 0], axis: 'z', channel: 2 },
    head: { parent: 'tilt', pivot: [0, 0.34, 0], axis: 'y', channel: 7 },
    shade: { parent: 'head', pivot: [0, 0.47, -0.1], axis: 'x', channel: 3 },
    cord: { parent: 'shade', pivot: [0.125, 0.475, 0.08], axis: 'z', channel: 9 },
    ...twice('wing', (s) => ({ parent: 'body', pivot: [s * 0.115, 0.325, 0], axis: 'z', channel: 5, gain: s })),
    tail: { parent: 'body', pivot: [0, 0.27, -0.12], axis: 'x', channel: 6 },
    ...faceBones('head', { eyes, mouth }),
  });
  add('glow', head, 'head'); add('velvet', body, 'body');

  // The lamp on its head: glowing paper, a red bound hem, a brass collar with a knob, a cord to pull.
  add('glow', shade(level), 'shade');
  const ring = (y, R, w, surface, col, n = 1) => add(surface, turned(Array.from({ length: level ? 5 : 7 }, (_, i) => { const a = (i / (level ? 4 : 6)) * Math.PI * 2; return [R - Math.cos(a) * w, y - Math.sin(a) * w * n]; }), { sides: [32, 18, 8][level], rings: 0, paint: col }), 'shade');
  if (level < 2) {
    ring(0.461, 0.2, 0.0085, 'silk', (p) => mix(WINE, RED, smoothstep(0.452, 0.468, p.y)));
    add('brass', turned([[0.076, 0.655], [0.081, 0.663], [0.076, 0.672], [0.045, 0.68], [0.02, 0.684], [0.014, 0.69]].filter((_, i) => !level || i % 2 === 0), { sides: level ? 12 : 24, rings: 0, paint: (p) => mix('#b97a28', BRASS, smoothstep(0.655, 0.675, p.y)) }), 'shade');
  }
  add(level === 2 ? 'velvet' : 'brass', blob([0, 0.703, 0], [0.022, 0.021, 0.022], { sides: [14, 8, 4][level], rings: [8, 4, 2][level], paint: BRASS }), 'shade');
  if (level < 2) {
    add('silk', limb([[0.125, 0.49, 0.08, 0.0055], [0.125, 0.36, 0.08, 0.0055]], { sides: level ? 4 : 6, rings: level ? 1 : 3, caps: 1, paint: '#b9762f' }), 'cord');
    add('enamel', blob([0.125, 0.35, 0.08], [0.0185, 0.0195, 0.0185], { sides: level ? 7 : 12, rings: level ? 4 : 7, paint: (p) => mix(WINE, '#f2694a', smoothstep(-0.014, 0.014, p.y)) }), 'cord');
    if (!level) add('velvet', turned([[0.006, 0.334], [0.0105, 0.325], [0.0115, 0.308], [0.017, 0.286], [0, 0.29]], { sides: 12, rings: 0, at: [0.125, 0, 0.08], shape: (p, { a, t }) => { if (t > 0.6 && t < 1) p.multiplyScalar(1).setY(p.y + 0.003 * Math.cos(a * 4)); }, paint: (p) => mix(RED, WINE, smoothstep(0.325, 0.29, p.y)) }), 'cord');
  }

  // White beak, a groove along the bill.
  add('horn', graft(limb([[0, 0.394, 0.095, 0.031], [0, 0.392, 0.132, 0.026], [0, 0.383, 0.165, 0.0175], [0, 0.367, 0.186, 0.007]], { sides: [14, 7, 4][level], rings: [9, 3, 1][level], caps: level ? 1 : 2, flat: 0.9, face: [0, 1, 0], paint: (t, p, c) => mix(mix('#e2c79c', '#fffaf0', smoothstep(-0.5, 0.2, c)), '#f0b065', 0.5 * smoothstep(0.75, 1, t)) }), head, 0.006, { light: 0.4, tint: 0.3 }), 'head');

  const side = skin(body);
  // One leg like a lamp stand: feather trousers, a ringed shank, three long toes and a spur with claws.
  add('horn', limb([[0, 0.2, 0, 0.036], [0, 0.15, 0, 0.023], [0, 0.09, 0, 0.0185], [0, 0.045, 0, 0.021], [0, 0.022, 0, 0.029]], { sides: [12, 7, 4][level], rings: [12, 4, 2][level], caps: 1, end: 0.4, paint: (t) => mix(mix(LEG, '#b9552a', level ? 0 : 0.45 * smoothstep(0.2, 1, Math.cos(t * 52)) * smoothstep(0.35, 0.5, t) * smoothstep(0.95, 0.85, t)), '#ffb060', 0.4 * smoothstep(0.75, 1, t)) }), 'leg');
  for (const [x, len] of level === 2 ? [[0, 0.115], [Math.PI, 0.07]] : [[-0.72, 0.1], [0, 0.112], [0.72, 0.1], [Math.PI, 0.068]]) {
    const X = Math.sin(x), Z = Math.cos(x);
    add('horn', limb([[0, 0.034, 0, 0.022], [X * len * 0.35, 0.036, Z * len * 0.35, 0.0215], [X * len * 0.7, 0.024, Z * len * 0.7, 0.0225], [X * len, 0.018, Z * len, 0.0175]], { sides: [10, 5, 4][level], rings: [5, 2, 1][level], caps: [2, 1, 1][level], paint: (t, p) => mix(mix('#c9632e', '#f29a4e', smoothstep(0.005, 0.045, p.y)), '#ffc27a', 0.5 * t) }), 'foot');
    if (!level) add('horn', limb([[X * (len + 0.006), 0.022, Z * (len + 0.006), 0.0095], [X * (len + 0.026), 0.018, Z * (len + 0.026), 0.007], [X * (len + 0.037), 0.007, Z * (len + 0.037), 0.0022]], { sides: 6, rings: 3, caps: 1, paint: (t) => mix('#7b4a3c', '#3c2630', t) }), 'foot');
  }
  if (level < 2) {
    const trousers = (level ? [0, 90, 180, 270] : [0, 51, 103, 154, 206, 257, 309]).map((d) => { const x = Math.sin(d * DEG), z = Math.cos(d * DEG); return { p: [x * 0.03, 0.192, z * 0.03], n: [x, -0.1, z], dir: [x * 0.12, -1, z * 0.12], len: 0.062 * r.range(0.9, 1.15), w: level ? 0.03 : 0.022, lift: 0.08, side: r.range(-0.3, 0.3), tone: r() }; });
    for (const m of tufts(level, null, trousers, (t, tone) => mix(NIGHT, TEAL, smoothstep(0.1, 1, t) * (0.6 + 0.4 * tone)), { rings: [6, 4], shape: FEATHER })) add('velvet', m, 'leg');
  }

  // Wings: a soft shoulder and three layers of real feathers, red at the longest tips.
  for (const [n, s] of PAIR) {
    const arm = limb([[s * 0.1, 0.338, 0.005, 0.034], [s * 0.138, 0.31, -0.008, 0.046], [s * 0.15, 0.262, -0.03, 0.038], [s * 0.148, 0.225, -0.055, 0.014]], { sides: [12, 7, 4][level], rings: [9, 4, 3][level], caps: 1, flat: 0.42, face: [s, 0.2, 0], paint: (t) => (level === 2 ? mix(TEAL, RED, smoothstep(0.75, 1, t)) : mix(TEAL, NIGHT, 0.4 * t)) });
    add('velvet', graft(arm, body, 0.02), `wing${n}`);
    if (level < 2) {
      const quills = [], put = (y, z, d, len, w, layer) => quills.push({ p: [s * (0.143 + 0.007 * layer + 0.09 * (0.3 - y)), y, z], n: [s, 0.12, 0], dir: [s * 0.1, -1, d], len, w: w * (level ? 1.25 : 1), lift: -0.1, fall: 0, rise: 0.12, side: 0, tone: layer });
      // From the longest to the shortest: each covers the quills of the one before.
      if (level) { put(0.275, -0.03, -0.55, 0.125, 0.032, 0); put(0.31, -0.01, -0.4, 0.08, 0.04, 1); }
      else {
        for (const [y, z, d, len] of [[0.278, -0.052, -0.95, 0.115], [0.27, -0.038, -0.72, 0.13], [0.267, -0.022, -0.5, 0.125], [0.268, -0.006, -0.3, 0.105]]) put(y, z, d, len, 0.022, 0);
        for (const [y, z, d] of [[0.305, -0.042, -0.7], [0.3, -0.018, -0.5], [0.3, 0.008, -0.28]]) put(y, z, d, 0.075, 0.025, 1);
        put(0.333, -0.026, -0.55, 0.062, 0.028, 2); put(0.332, 0.004, -0.35, 0.064, 0.029, 2);
      }
      for (const m of tufts(level, null, quills, (t, tone) => (tone === 0 ? mix(mix('#2f8fae', SKY, smoothstep(0.1, 0.6, t)), RED, smoothstep(0.7, 0.84, t)) : tone === 1 ? mix('#2a86a6', '#5dbac8', smoothstep(0.2, 1, t)) : mix(TEAL, '#3fa3ba', smoothstep(0.2, 1, t))), { shape: FEATHER, soft: 0.5, flat: 0.3 })) add('velvet', m, `wing${n}`);
      add('glow', cheek(spot(hit, { yaw: s * 50, y: 0.372 }), 0.027, '#ff8a5a', bulb, level, 0.8), 'head');
    }
  }
  // Tail: five long feathers in a raised fan.
  const plumes = (level === 2 ? [0] : level ? [-1, 0, 1] : [-2, 2, -1, 1, 0]).map((k) => { const q = level ? k * 1.6 : k, len = 0.185 - 0.014 * Math.abs(q); return { p: [q * 0.013, 0.262, -0.118], n: [q * 0.12, 0.85, 0.5], dir: [q * 0.24, 0.5, -1], len, w: [0.029, 0.036, 0.05][level], lift: 0.16, fall: -0.12, rise: 0.12 * (2 - Math.abs(q)), tone: Math.abs(q) / 2 }; });
  for (const m of tufts(level, null, plumes, (t, tone) => mix(mix(NIGHT, mix(TEAL, SKY, 0.35), smoothstep(0.1, 0.65, t)), mix(RED, WINE, tone * 0.5), smoothstep(0.7, 0.82, t)), { shape: FEATHER, soft: 0.35, flat: 0.3 })) add('velvet', m, 'tail');
  add('velvet', graft(limb([[0, 0.265, -0.095, 0.052], [0, 0.272, -0.145, 0.034], [0, 0.29, -0.178, 0.012]], { sides: [12, 6, 3][level], rings: [6, 2, 1][level], caps: 1, flat: 0.75, face: [0, 1, 0], paint: NIGHT }), body, 0.03), 'tail');

  if (level < 2) {
    // Down where the bright breast meets the blue, a small ruff under the chin; a few feathers dipped in red.
    const down = [], put = (yaw, y, dir, len, w, more) => { const at = onSkin(side, yaw, y); if (at) down.push({ ...at, dir, len, w: w * (level ? 1.4 : 1), lift: 0.12, fall: 0.2, rise: 0.35, side: 0, tone: r(), ...more }); };
    for (const yaw of level ? [-24, 24] : [-52, -31, -10, 10, 31, 52]) put(yaw, 0.352, [yaw * 0.008, -1, 0], 0.062, 0.027, { gold: 0.35 });
    for (const yaw of level ? [] : [-42, -21, 0, 21, 42]) put(yaw, 0.318, [yaw * 0.01, -1, 0], 0.058, 0.026, { gold: 0.5, rise: 0.22 });
    for (const [yaw, y] of level ? [[150, 0.31], [-150, 0.31]] : [[132, 0.325], [-132, 0.325], [156, 0.285], [-156, 0.285], [180, 0.34]]) put(yaw, y, [0, -1, 0], 0.05, 0.019, { red: 1, rise: 0.25 });
    down.forEach((d) => { for (const m of tufts(level, side, [d], (t, tone, p) => (d.gold ? mix(coat(p), '#fff0c8', smoothstep(0.2, 1, t) * d.gold * (Math.abs(p.x) < 0.09 ? 1 - Math.abs(p.x) / 0.1 : 0.1)) : mix(coat(p), RED, 0.85 * smoothstep(0.4, 0.95, t))), { shape: FEATHER, soft: 0.7, flat: 0.35, rings: [7, 5] })) add('velvet', m, 'body'); });
  }
  parts.push(...visage(level, { eyes, mouth, rx: 0.037, ry: 0.047, iris: '#c8661c', home: 'head', smile: [0, 0], open: [0.019, 0.019] }));
  return { rig, parts };
}

function move(out, a, A) {
  const go = A.go, still = 1 - go, idle = a.anim === 'idle' ? still : 0, f = A.phase % 1, side = Math.floor(A.phase) % 2 ? 1 : -1;
  // One leg: it leans over to the other side with every hop, wings out for balance.
  const air = go * hold((f - 0.2) / 0.72, 0.22), up = max(air, clamp(A.lift * 6) * still);
  A.roll += 0.09 * go * side * bump(f) + 0.035 * still * (1 - A.sit) * wave(a.time, 0.37, a.seed);
  // Pulls its own cord: a tug, blinks at itself, content.
  const h = idle * habit(a, 8.4, 2.1, 0.1), tug = key(h, [0, 0, 0.18, 1, 0.3, -0.25, 0.42, 0.9, 0.52, -0.2, 0.7, 0]);
  if (h > 0.55 && h < 0.95) A.face = 'happy';
  const wobble = idle * habit(a, 9.7, 1.7, 0.6, 0.2), lose = hold(wobble, 0.25) * wave(wobble * 1.7, 1.5);
  A.roll += 0.13 * lose;
  out[0] = 0.55 * up * (f < 0.6 ? 1 : 0.4) - 1.35 * A.sit + (a.anim === 'paw' ? -0.4 * max(0, wave(A.t, 2.6)) : 0);
  out[1] = 0.6 * up;
  A.sink = 0.1 * A.sit;
  out[2] = -0.28 * max(0, tug) - 0.25 * A.roll - 0.12 * lose + 0.25 * key(habit(a, 5.9, 1.8, 0.4, 0.3), [0, 0, 0.15, 1, 0.8, 1, 1, 0]) * idle + 0.2 * A.cheer * wave(A.t, 0.95) + 0.12 * A.doze;
  // The shade tips up to flash, down to hide the face.
  out[3] = -0.34 + 0.14 * A.bob + 0.95 * A.hide + 0.4 * A.doze + 0.2 * A.sit + 0.25 * A.gather - 0.5 * A.power - 0.25 * A.startle - 0.12 * A.cheer * (0.5 + 0.5 * wave(A.t, 1.9)) + 0.1 * max(0, tug);
  out[4] = A.twist;
  out[5] = 0.55 * up + 1.35 * A.power + 1.25 * A.cheer * (0.75 + 0.25 * wave(A.t, 3.8)) + 0.8 * Math.abs(lose) + 0.9 * A.startle + 0.35 * go * (0.5 + 0.5 * wave(f, 2)) - 0.6 * A.bob * still + 0.6 * max(0, A.strike) + 0.35 * max(0, tug) + 0.25 * A.hide;
  out[6] = -0.6 * A.bob - 0.35 * A.sit + 0.3 * A.startle + 0.08 * wave(a.time, 0.5, a.seed);
  out[7] = A.look * 0.9 + 0.35 * A.sway + 0.5 * max(0, tug) + idle * 0.4 * key(habit(a, 7.1, 2, 0.7, 0.3), [0, 0, 0.1, -1, 0.5, -1, 0.6, 0.6, 0.9, 0.6, 1, 0]);
  out[8] = A.nod * 0.5 - 0.08 * A.strike;
  out[9] = 0.9 * A.sway - 1.2 * A.roll + 0.35 * tug + 0.3 * hold((h - 0.5) / 0.5) * wave(a.time, 1.6) + 0.1 * wave(a.time, 0.8, a.seed) + 0.25 * go * side;
}

defineYao({ id: 'dudeng', height: 0.71, radius: 0.22, lean: 0.2, gait: { kind: 'hop', reach: [0.5, 2.3], height: [0.12, 0.3] }, build, move });
