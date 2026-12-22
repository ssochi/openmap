// 叮当雀: a pebble that is an egg that is a bird. The two halves of the stone shell are its wings: it opens them like a
// cloak, claps them like a bell, glides on them, and closes them when it wants to be a stone.
import { Vector3 } from 'three';
import { PolyMesh, Vert } from '../../../modeler/index.js';
import { makeRig } from '../../../assets/animals-kit.js';
import { defineYao } from './define.js';
import { DEG, PAIR, blob, blush, clamp, faceBones, gaze, girth, limb, lod, made, mix, skin, smoothstep, spline, spot, stroke, turn, turned, twice } from './kit.js';
import { bump, habit, hold, key, lerp, max, wave } from './motion.js';

const STONE = '#9fabc0', SHADE = '#66708c', LIGHT = '#d3dbe6', GOLD = '#e9ae3c', DOWN = '#fff3dc', WARM = '#f2cf98', CAP = '#4a6490', INKY = '#31456b', LEG = '#e39a35';
const EGG = [[0, 0.028], [0.105, 0.05], [0.158, 0.125], [0.168, 0.2], [0.15, 0.29], [0.118, 0.354], [0.064, 0.403], [0, 0.42]];
const SPINE = [0, 0.2, -0.155]; // the hinge, at the back
const OPEN = 0.95; // the model has its wings open by this angle: the soft shade between the parts is baked in this pose
/** The crack that split the pebble: angle off the middle at height t. Both halves follow the same line, so they close. */
const crack = (t) => (0.085 * Math.sin(t * 15 + 0.6) + 0.045 * Math.sin(t * 27 + 2)) * smoothstep(0, 0.16, t) * smoothstep(1, 0.84, t);

/** The same at the back, where the two halves hang together. */
const crackBack = (t) => (0.07 * Math.sin(t * 13 + 3) + 0.04 * Math.sin(t * 24)) * smoothstep(0, 0.16, t) * smoothstep(1, 0.84, t);
/** Angles of the front and the back edge of the half on side s. */
const edges = (s, t) => [0.03 + s * crack(t), Math.PI - 0.012 - s * crackBack(t)];

/**
 * Rows of the stone. They swing up and down round the pebble, so that some of them can carry the edges of the quartz:
 * a pale vein runs once round it, tilted, through both halves, and a thin one keeps it company. [t, 1 = quartz, swell]
 */
const BED = [
  [0, 0.05, 0.11, 0.17, 0.24, 0.31, 0.36, [0.389, 0, -1], [0.392, 1, -1], [0.452, 1, 1], [0.455, 0, 1], [0.479, 0, 1], [0.482, 1, 1], [0.493, 1, 1], [0.496, 0, 1], 0.56, 0.63, 0.7, 0.77, 0.83, 0.885, 0.93, 0.967, 1],
  [0, 0.09, 0.21, 0.32, [0.389, 0, -1], [0.392, 1, -1], [0.452, 1, 1], [0.455, 0, 1], 0.58, 0.72, 0.87, 1],
  [0, 0.17, [0.375, 0.8], [0.455, 0.8], 0.72, 1],
].map((rows) => rows.map((r) => (Array.isArray(r) ? r : [r, 0])));

/** Half of the stone egg on side s: outside, and a simpler inside; the columns crowd at the crack. Brass covers the edge between them. */
function half(s, level) {
  const m = new PolyMesh();
  let bed = null, cols = 0;
  const at = (i, j, d) => {
    const q = (j / cols) ** 1.2, round = s * Math.PI * q, [t0, quartz, swell = 0] = bed[i];
    const t = t0 + 4 * t0 * (1 - t0) * (0.115 * Math.sin(round - 0.8) + 0.012 * Math.sin(round * 4) + swell * 0.01 * Math.sin(round * 3 + 1));
    const [rad, y] = spline(EGG, t), [a0, a1] = edges(s, t), a = lerp(a0, a1, q);
    const k = Math.max(rad - d, 0), v = new Vert(new Vector3(s * Math.sin(a) * k, y + (d ? (y > 0.2 ? -d : d) * (rad < 0.09 ? 1 : 0.2) : 0), Math.cos(a) * k));
    if (d) v.col = mix('#6787ba', '#8fb0dc', smoothstep(0.05, 0.3, y));
    else v.col = mix(mix(mix(SHADE, STONE, smoothstep(0.04, 0.21, y)), LIGHT, 0.9 * smoothstep(0.19, 0.38, y)), '#f7f5ee', 0.92 * quartz);
    return v;
  };
  const quad = (...v) => { const q = v.filter((x, k) => v.findIndex((o) => o.p.distanceToSquared(x.p) < 1e-10) === k); if (q.length > 2) m.addFace(q, { smooth: true }); };
  for (const d of [0, 0.012]) {
    bed = d ? BED[Math.max(1, level)].filter(([, , swell]) => !swell) : BED[level]; cols = d ? [11, 5, 3][level] : [15, 6, 3][level];
    const grid = bed.map((_, i) => Array.from({ length: cols + 1 }, (_, j) => at(i, j, d)));
    for (let i = 0; i + 1 < bed.length; i++) for (let j = 0; j < cols; j++) { const f = [grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]]; quad(...(d ? f.reverse() : f)); }
  }
  return s < 0 ? m.flip(true) : m;
}

/** The seam: brass that was poured along the crack and set as a soft, uneven bead. */
function seam(s, level, back = false) {
  const rows = [], n = level === 2 ? 6 : level ? 10 : 20;
  for (let i = 0; i <= n; i++) {
    const t = 0.02 + (0.96 * i) / n, [rad, y] = spline(EGG, t), a = edges(s, t)[back ? 1 : 0], k = rad - 0.0045;
    rows.push([s * Math.sin(a) * k, y, Math.cos(a) * k, (level === 2 ? 0.013 : back ? 0.0075 : 0.0098) + 0.0014 * Math.sin(i * 2.1 + s)]);
  }
  return made('brass', limb(rows, { sides: [6, 4, 3][level], rings: [back ? 22 : 30, 11, 5][level], caps: 1, both: true, paint: (t, p) => mix('#cf8f34', '#ffd473', smoothstep(0.06, 0.34, p.y)) }));
}

function build(level) {
  const parts = [], coat = (p) => mix(WARM, DOWN, smoothstep(0.05, 0.16, p.y));
  const PLUMP = [[0, 0.05], [0.08, 0.055], [0.13, 0.115], [0.143, 0.19], [0.133, 0.262], [0.112, 0.32], [0.068, 0.361], [0, 0.378]];
  const body = turned(PLUMP, { sides: lod(level, 20, 8), rings: lod(level, 10, 5), paint: coat });
  const hit = skin(body), eyes = [1, -1].map((s) => spot(hit, { yaw: s * 30, y: 0.238 })), mouth = spot(hit, { y: 0.192 });
  const rig = makeRig({
    turn: { axis: 'y', channel: 4 },
    legs: { parent: 'turn', pivot: [0, 0.08, 0], axis: 'hide', channel: 2 },
    step: { parent: 'legs', pivot: [0, 0.08, 0], axis: 'x', channel: 3 },
    egg: { parent: 'turn', pivot: [0, 0.06, 0], axis: 'x', channel: 8 },
    bird: { parent: 'egg', pivot: [0, 0.2, -0.05], axis: 'hide', channel: 9 },
    head: { parent: 'bird', axis: 'y', channel: 7 },
    ...twice('lift', (s) => ({ parent: 'egg', pivot: [s * 0.03, 0.3, -0.1], axis: 'z', channel: 1, gain: s })),
    ...twice('wing', (s, n) => ({ parent: `lift${n}`, pivot: SPINE, axis: 'y', channel: 0, gain: s })),
    crest: { parent: 'head', pivot: [0, 0.36, 0], axis: 'x', channel: 6 },
    tail: { parent: 'bird', pivot: [0, 0.12, -0.11], axis: 'x', channel: 5 },
    ...faceBones('head', { eyes, mouth }),
  });
  parts.push([made('velvet', body), 'head']);
  // The hood: a smooth cap of navy down that comes to a peak over the beak, arches over the eyes and runs down the back.
  const stout = girth(PLUMP), brim = (a) => 0.085 + 0.217 * smoothstep(1.8, 0.8, Math.abs(a)) - 0.032 * Math.exp(-((a / 0.2) ** 2));
  const steps = level === 2 ? [0, 0.5, 1] : level ? [0, 0.12, 0.45, 0.75, 1] : [0, 0.03, 0.09, 0.2, 0.32, 0.44, 0.57, 0.71, 0.86, 1];
  parts.push([made('velvet', turned(steps.map((t) => [1, t]), { sides: [48, 18, 9][level], rings: 0,
    shape: (p, { a, t }) => { const i = Math.round(t * (steps.length - 1)), y0 = brim(a), y = 0.3775 - (0.3775 - y0) * (1 - steps[i]) ** 1.7, r = i === steps.length - 1 ? 0.0001 : stout(y) + (level === 2 ? 0.006 : i === 0 ? -0.003 : i === 1 && !level ? 0.0065 : 0.0085); p.set(Math.sin(a) * r, y + 0.007 * steps[i], Math.cos(a) * r); },
    paint: (p) => mix(mix(INKY, CAP, smoothstep(0.1, 0.29, p.y)), '#6f8dbd', 0.5 * smoothstep(0.3, 0.385, p.y)) })), 'head']);
  const inside = girth(EGG), wings = parts.length;
  for (const [n, s] of PAIR) {
    const shell = half(s, level);
    parts.push([made('clay', shell), `wing${n}`], [seam(s, level), `wing${n}`]);
    if (level < 2) parts.push([seam(s, level, true), `wing${n}`]);
    if (level < 2) {
      const on = skin(shell);
      // Fine cracks run out from the seam, mended with the same brass.
      for (const [yaw, y, path, w] of s > 0 ? [[34, 0.265, [[-0.12, -0.008], [-0.082, -0.006], [-0.04, 0.012], [-0.012, 0], [0.03, 0.022], [0.052, 0.018]], 0.0085], [38, 0.27, [[-0.012, -0.004], [0.002, -0.024], [0.022, -0.036]], 0.006]]
        : [[-32, 0.16, [[0.12, 0.012], [0.076, 0.01], [0.034, -0.006], [0.01, 0.01], [-0.022, -0.004], [-0.054, 0.012]], 0.0085], [-36, 0.165, [[0.006, 0.006], [-0.012, 0.03], [-0.01, 0.046]], 0.006]]) {
        parts.push([made('brass', stroke(spot(on, { yaw, y }), path, (t) => w * (1.05 - 0.8 * t), '#e5a93a', { lift: 0.0012, steps: level ? 6 : 14 })), `wing${n}`]);
      }
      // The wing is under the stone: rows of covert feathers on the inside, the longest at the bottom.
      const rows = level ? [[0.31, 3, 0.115, 0.04]] : [[0.205, 5, 0.105, 0.032], [0.28, 5, 0.105, 0.032], [0.35, 4, 0.1, 0.03]];
      rows.forEach(([y, count, len, w], row) => {
        for (let i = 0; i < count; i++) {
          const a = 0.36 + (1.8 * (i + (row % 2) * 0.4)) / (count - 0.6), inward = new Vector3(-s * Math.sin(a), 0, -Math.cos(a));
          const quill = [0, 0.35, 0.72, 1].map((t, j) => { const h = y - t * len, r = inside(h) - 0.0175 - 0.004 * row; return [s * Math.sin(a + 0.08 * t) * r, h, Math.cos(a + 0.08 * t) * r, w * [0.7, 1, 0.95, 0.5][j]]; });
          const m = limb(quill, { sides: level ? 3 : 5, rings: level ? 2 : 4, caps: level ? 1 : 2, flat: 0.14, face: inward.toArray(), paint: (t) => mix(mix(CAP, '#7c9fd4', smoothstep(0, 0.55, t)), '#fdf3dd', smoothstep(0.7, 0.82, t)) });
          for (const v of m.verts()) v.n = inward.clone();
          parts.push([made('velvet', m), `wing${n}`]);
        }
      });
    }
    // Down over the thigh, a thin leg, three toes with claws.
    const leg = s > 0 ? 'step' : 'legs';
    if (level < 2) parts.push([made('velvet', blob([s * 0.056, 0.068, 0.004], [0.034, 0.024, 0.034], { sides: lod(level, 8), rings: lod(level, 4), paint: mix(WARM, DOWN, 0.4) })), leg]);
    parts.push([made('horn', limb([[s * 0.055, 0.075, 0, 0.0155], [s * 0.058, 0.045, 0.002, 0.0125], [s * 0.06, 0.02, 0.004, 0.0155]], { sides: lod(level, 6, 3), rings: lod(level, 2, 1), caps: 1, paint: '#c97d2b' })), leg]);
    for (const x of level === 2 ? [0] : [-0.62, 0, 0.62]) {
      const toe = (d, y, r) => [s * 0.06 + Math.sin(x) * d, y, 0.002 + Math.cos(x) * d, r];
      parts.push([made('horn', limb([toe(-0.012, 0.018, 0.0125), toe(0.022, 0.0165, 0.0135), toe(0.05, 0.0165, 0.0155), toe(0.066, 0.012, 0.009), toe(0.076, 0.006, 0.0025)], { sides: lod(level, 5, 3), rings: lod(level, 4, 1), caps: 1, paint: (t) => mix(mix('#cf812c', LEG, smoothstep(0, 0.6, t)), '#5b3a35', smoothstep(0.8, 0.95, t)) })), leg]);
    }
    if (level < 2) parts.push([made('velvet', blush(spot(hit, { yaw: s * 50, y: 0.188 }), 0.036, '#ff9474', coat, level, 0.8)), 'head']);
  }
  for (const [m, bone] of parts.slice(wings)) if (/wing/.test(bone)) turn(m, { y: (bone === 'wingL' ? OPEN : -OPEN) / DEG, about: SPINE });
  // What holds the halves together at the back: a little brass hinge, as on a locket. It stays on the left half when they fly up.
  if (level < 2) {
    const knuckle = [[0, 0.176], [0.0085, 0.178]], pin = [0.18, 0.206, 0.208, 0.24, 0.242, 0.268];
    for (let i = 0; i < 6; i += 2) knuckle.push([0.0125, pin[i] + 0.002], [0.0145, pin[i] + 0.006], [0.0145, pin[i + 1] - 0.006], [0.0125, pin[i + 1] - 0.002]);
    knuckle.push([0.0085, 0.27], [0.0105, 0.275], [0.007, 0.283], [0, 0.285]);
    parts.push([made('brass', turned(level ? [[0, 0.176], [0.014, 0.18], [0.014, 0.27], [0, 0.284]] : knuckle, { sides: level ? 7 : 14, rings: 0, at: [0, 0, SPINE[2] - 0.012], paint: (p) => mix('#d09236', '#ffd473', smoothstep(0.17, 0.28, p.y)) })), 'liftL']);
  }
  // Beak above the mouth: a hooked upper bill over a short lower one.
  parts.push([made('horn', limb([[0, 0.215, 0.12, 0.026], [0, 0.216, 0.146, 0.0235], [0, 0.209, 0.166, 0.015], [0, 0.196, 0.178, 0.0055]], { sides: lod(level, 9, 4), rings: lod(level, 5, 1), caps: 1, flat: 0.78, face: [0, 1, 0], paint: (t, p, c) => mix(mix('#c56f24', '#f4b545', smoothstep(-0.6, 0.8, c)), '#a85a24', 0.6 * smoothstep(0.75, 1, t)) })), 'head']);
  if (level < 2) parts.push([made('horn', limb([[0, 0.196, 0.13, 0.0165], [0, 0.194, 0.15, 0.012], [0, 0.194, 0.161, 0.005]], { sides: lod(level, 6, 4), rings: 2, caps: 1, flat: 0.6, face: [0, 1, 0], paint: '#bf6a26' })), 'head']);
  // A crest of three curled plumes on thin quills, a fan of a tail.
  for (const [x, h, w, back] of level === 2 ? [[0, 0.1, 1.2, 0]] : [[0.05, 0.106, 1, 0], [0.62, 0.07, 0.78, 0.012], [-0.6, 0.08, 0.84, 0.008]]) {
    const dx = Math.sin(x), dy = Math.cos(x), at = (u, v, z, r) => [dx * h * u, 0.366 + dy * h * v, z - back, r * w];
    parts.push([made('velvet', limb([at(0, -0.12, 0.006, 0.0075), at(0.2, 0.22, -0.022, 0.009), at(0.6, 0.6, -0.044, 0.0185), at(0.95, 0.88, -0.038, 0.018), at(1.25, 1.1, -0.014, 0.0012)], { sides: lod(level, 5, 4), rings: lod(level, 6, 2), caps: 1, flat: 0.5, paint: (t) => mix(mix(INKY, CAP, smoothstep(0, 0.35, t)), GOLD, smoothstep(0.66, 0.8, t)) })), 'crest']);
  }
  for (const [x, z, h] of level === 2 ? [[0, 0, 0]] : [[-0.85, 0.01, 0], [0.85, 0.01, 0], [0, 0, 0.01]]) {
    const m = limb([[x * 0.02, 0.122 + h, -0.1 + z, 0.018], [x * 0.055, 0.112 + h, -0.16 + z, 0.027], [x * 0.095, 0.113 + h, -0.215 + z, 0.031], [x * 0.118, 0.122 + h, -0.25 + z, 0.0165]], { sides: lod(level, 6, 4), rings: lod(level, 5, 2), caps: level ? 1 : 3, flat: 0.17, face: [0, 1, 0], paint: (t) => mix(mix(INKY, CAP, smoothstep(0.1, 0.6, t)), '#f4efe2', smoothstep(0.8, 0.9, t)) });
    parts.push([made('velvet', m), 'tail']);
  }
  parts.push(...gaze(level, { eyes, mouth, rx: 0.037, ry: 0.046, iris: '#c8821e', home: 'head', smile: [0, 0], open: [0.02, 0.02], ink: '#26222e', lash: 0.7 }));
  return { rig, parts };
}

function move(out, a, A) {
  const go = A.go, still = 1 - go, idle = a.anim === 'idle' ? still : 0, f = A.phase;
  // Glide: a few beats, then the wings stay out.
  const cycle = f % 4, beat = go * (1 - smoothstep(1.6, 2, cycle) + smoothstep(3.7, 4, cycle));
  const air = max(go, clamp(A.lift * 5) * (A.hide ? 0 : 1));
  A.lift += go * (0.2 + 0.02 * A.speed + 0.05 * wave(f, 1, -0.2) * beat + 0.04 * wave(f, 0.25));
  A.pitch -= go * (0.16 + 0.035 * A.speed); A.roll -= 0.9 * go * A.sway;
  // Idle: claps its halves twice, or shuts itself in for a nap that lasts two seconds.
  const c = idle * habit(a, 6.2, 1.1, 0.15), clap = c ? bump((c * 2) % 1) * hold(c, 0.1) : 0, z = idle * habit(a, 14.5, 3, 0.55), nap = key(z, [0, 0, 0.13, 1, 0.55, 1, 0.62, 0.8, 0.68, 1, 0.8, 0]);
  const shut = clamp(max(A.hide, nap, 0.8 * A.doze, a.anim === 'attack' ? key(A.u, [0.05, 0, 0.26, 1, 0.52, 1, 0.68, 0]) : 0));
  const flap = A.cheer * (0.5 + 0.5 * wave(A.t, 3.8));
  const rest = 0.72 + 0.05 * wave(a.time, 0.42, a.seed) * still;
  out[0] = (rest - 0.6 * clap + 0.55 * go + 0.4 * A.power + 0.35 * A.cheer + 0.2 * A.startle + 0.35 * A.bite) * (1 - shut) - 0.05 * shut * (a.anim === 'guard' ? max(0, 1 - A.t * 2) : 0);
  out[0] -= OPEN;
  out[1] = (0.1 + go * (0.95 + 0.6 * beat * wave(f)) + 0.35 * clap + 0.95 * A.power + 0.3 * A.power * wave(A.t, 7) + 0.9 * flap + 0.45 * A.startle + 0.35 * air * still - 0.1 * A.sit - 0.6 * A.bob * still) * (1 - shut);
  out[2] = max(shut, 0.75 * go);
  out[3] = 1.2 * air - 0.9 * A.sit + 0.5 * idle * bump(habit(a, 5.1, 0.7, 0.4, 0.3)) * max(0, wave(a.time, 4)) + (a.anim === 'paw' ? -0.6 * max(0, wave(A.t, 2.6)) : 0);
  out[4] = A.twist; out[5] = 0.6 * A.bob - 0.25 * A.sit - 0.3 * go + 0.4 * A.startle + 0.25 * bump(habit(a, 3.3, 0.5, 0.7, 0.3)) * wave(a.time, 5);
  out[6] = 0.9 * A.bob + 0.6 * A.startle - 0.6 * go - 0.7 * A.sit - 0.35 * A.gather + 0.1 * wave(a.time, 0.7, a.seed);
  // Shut in: the plumes lie down, the tail folds up against its back.
  out[5] = lerp(out[5], 1.35, shut); out[6] = lerp(out[6], -1.45, shut);
  out[7] = (A.look * 0.9 + 0.35 * A.sway + 0.55 * idle * key(habit(a, 4.7, 2.4, 0.3, 0.25), [0, 0, 0.06, 1, 0.4, 1, 0.46, -0.7, 0.8, -0.7, 0.86, 0])) * (1 - shut);
  out[8] = A.nod * 0.7;
  out[9] = 0.17 * smoothstep(0.35, 0.9, shut);
  A.sink = 0.024 * smoothstep(0.5, 1, shut) * still;
}

defineYao({ id: 'dingdang', height: 0.46, radius: 0.22, lean: 0.35, gait: { kind: 'walk', reach: [0.85, 3] }, build, move });
