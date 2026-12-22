// 独灯鸟: a standing lamp of a bird. One leg, a shade for a hat, a bright face under it and a pull cord it likes to pull.
import { makeRig } from '../../../assets/animals-kit.js';
import { defineYao } from './define.js';
import { PAIR, blob, cheek, clamp, disc, face, faceBones, limb, lod, mix, skin, smoothstep, spot, turned, twice } from './kit.js';
import { bump, habit, hold, key, max, wave } from './motion.js';

const TEAL = '#2b8ba8', NIGHT = '#1f5f86', SKY = '#79cfd8', RED = '#e4513a', AMBER = '#ffbf52', GLOW = '#fff3bf', LEG = '#e07a3a';

function build(level) {
  const parts = [], bulb = (p) => mix(mix('#ffd27a', GLOW, smoothstep(0.33, 0.44, p.y)), TEAL, smoothstep(0.02, -0.05, p.z));
  // Bulb (the head) and the round body under it.
  const head = blob([0, 0.41, 0.005], [0.122, 0.112, 0.115], { sides: lod(level, 18, 8), rings: lod(level, 9, 4), paint: GLOW });
  for (const v of head.verts()) v.col = bulb(v.p);
  const coat = (p) => {
    const breast = smoothstep(1.1, 0.6, Math.hypot(p.x / 0.085, (p.y - 0.265) / 0.075)) * smoothstep(0.02, 0.09, p.z);
    return mix(mix(NIGHT, TEAL, smoothstep(0.19, 0.3, p.y)), '#ffe3a0', breast);
  };
  const body = turned([[0, 0.168], [0.07, 0.178], [0.125, 0.235], [0.135, 0.3], [0.105, 0.365], [0, 0.4]], { sides: lod(level, 18, 8), rings: lod(level, 7, 4), sz: 1.08, paint: coat });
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
  parts.push([head, 'head'], [body, 'body']);

  // The shade: paper that glows, red hems, a brass knob.
  const S = [[0.186, 0.468], [0.198, 0.456], [0.2, 0.47], [0.166, 0.54], [0.124, 0.604], [0.088, 0.652], [0.08, 0.668], [0, 0.674]], keep = level === 2 ? [1, 3, 5, 7] : [0, 1, 2, 3, 4, 5, 6, 7];
  const sides = lod(level, 20, 8), pleat = (f) => 0.5 + 0.5 * Math.cos(f.a * 10);
  parts.push([turned(keep.map((i) => S[i]), { sides, rings: 0, paint: (p, f) => (p.y < 0.472 || p.y > 0.645 ? RED : mix(mix('#fff0a8', AMBER, smoothstep(0.47, 0.62, p.y)), '#f08a34', smoothstep(0.55, 0.65, p.y) * 0.6 + 0.12 * pleat(f))) }), 'shade']);
  if (level < 2) parts.push([turned([[0.184, 0.47], [0.12, 0.56], [0, 0.57]], { sides: lod(level, 14, 8), rings: 0, paint: GLOW }).flip(true), 'shade']);
  parts.push([blob([0, 0.69, 0], [0.026, 0.024, 0.026], { sides: lod(level, 8, 4), rings: lod(level, 5, 3), paint: '#f3c04a' }), 'shade']);
  if (level < 2) {
    parts.push([limb([[0.125, 0.49, 0.08, 0.0065], [0.125, 0.36, 0.08, 0.0065]], { sides: 4, rings: 1, caps: 1, paint: '#c08a3a' }), 'cord']);
    parts.push([blob([0.125, 0.345, 0.08], [0.021, 0.025, 0.021], { sides: lod(level, 8, 5), rings: lod(level, 5, 3), paint: (p) => mix(RED, '#ff9270', smoothstep(0, 0.02, p.y)) }), 'cord']);
  }

  // White beak; red dapples on the blue; one leg like a lamp stand.
  parts.push([limb([[0, 0.39, 0.105, 0.026], [0, 0.388, 0.15, 0.021], [0, 0.372, 0.182, 0.008]], { sides: lod(level, 8, 4), rings: lod(level, 3, 1), caps: 1, flat: 0.85, face: [0, 1, 0], paint: (t, p, c) => mix('#e9e2d2', '#ffffff', 0.6 + 0.4 * c) }), 'head']);
  const side = skin(body);
  if (level < 2) for (const [yaw, y, r] of [[78, 0.285, 0.022], [112, 0.25, 0.017], [150, 0.3, 0.024], [-78, 0.285, 0.022], [-112, 0.25, 0.017], [-150, 0.3, 0.024], [180, 0.235, 0.02]]) parts.push([disc(spot(side, { yaw, y }), { rx: r, rings: 1, sides: level ? 5 : 8, lift: 0.003, paint: RED }), 'body']);
  parts.push([limb([[0, 0.21, 0, 0.034], [0, 0.15, 0, 0.021], [0, 0.03, 0, 0.022]], { sides: lod(level, 8, 4), rings: lod(level, 4, 2), caps: 1, paint: (t) => mix(NIGHT, LEG, smoothstep(0.12, 0.35, t)) }), 'leg']);
  for (const [x, len] of level === 2 ? [[0, 0.115], [Math.PI, 0.07]] : [[-0.75, 0.1], [0, 0.115], [0.75, 0.1], [Math.PI, 0.07]]) parts.push([limb([[0, 0.022, 0, 0.022], [Math.sin(x) * len * 0.6, 0.022, Math.cos(x) * len * 0.6, 0.022], [Math.sin(x) * len, 0.018, Math.cos(x) * len, 0.017]], { sides: lod(level, 7, 4), rings: lod(level, 2, 1), caps: level ? 1 : 2, paint: (t) => mix(LEG, '#ffb35c', t) }), 'foot']);
  for (const [n, s] of PAIR) {
    parts.push([limb([[s * 0.112, 0.33, 0.0, 0.03], [s * 0.15, 0.285, -0.02, 0.05], [s * 0.158, 0.225, -0.055, 0.038], [s * 0.15, 0.185, -0.085, 0.012]], { sides: lod(level, 8, 4), rings: lod(level, 5, 3), caps: 1, flat: 0.4, face: [s, 0.2, 0], paint: (t) => mix(mix(TEAL, SKY, smoothstep(0.1, 0.5, t)), RED, smoothstep(0.72, 0.9, t)) }), `wing${n}`]);
    if (level < 2) parts.push([cheek(spot(hit, { yaw: s * 50, y: 0.372 }), 0.026, '#ff8a5a', bulb, level, 0.85), 'head']);
  }
  for (const x of level === 2 ? [0] : [-1, 0, 1]) parts.push([limb([[x * 0.02, 0.27, -0.11, 0.026], [x * 0.06, 0.3, -0.2, 0.032], [x * 0.09, 0.36 - Math.abs(x) * 0.03, -0.26, 0.012]], { sides: lod(level, 7, 4), rings: lod(level, 4, 2), caps: 1, flat: 0.4, face: [0, 0.8, 0.5], paint: (t) => mix(mix(NIGHT, TEAL, t), RED, smoothstep(0.65, 0.9, t)) }), 'tail']);
  parts.push(...face(level, { eyes, mouth, rx: 0.037, ry: 0.047, iris: '#d0701e', home: 'head', smile: [0, 0], open: [0.019, 0.019] }));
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
