// 叮当雀: a pebble that is an egg that is a bird. The two halves of the stone shell are its wings: it opens them like a
// cloak, claps them like a bell, glides on them, and closes them when it wants to be a stone.
import { Vector3 } from 'three';
import { PolyMesh, Vert } from '../../../modeler/index.js';
import { makeRig } from '../../../assets/animals-kit.js';
import { defineYao } from './define.js';
import { DEG, PAIR, blob, blush, clamp, disc, faceBones, gaze, girth, limb, locks, lod, made, mix, skin, smoothstep, spline, spot, stroke, turn, turned, twice } from './kit.js';
import { bump, habit, hold, key, lerp, max, wave } from './motion.js';

const STONE = '#b9c3d2', SHADE = '#7f8ba6', LIGHT = '#eef3f6', GOLD = '#e9ae3c', DOWN = '#fff3dc', WARM = '#f2cf98', CAP = '#4a6490', INKY = '#31456b', LEG = '#e39a35';
const EGG = [[0, 0.028], [0.105, 0.05], [0.158, 0.125], [0.168, 0.2], [0.15, 0.29], [0.1, 0.375], [0, 0.42]];
const SPINE = [0, 0.2, -0.155]; // the hinge, at the back
const OPEN = 0.95; // the model has its wings open by this angle: the soft shade between the parts is baked in this pose
/** The crack that split the pebble: angle off the middle at height t. Both halves follow the same line, so they close. */
const crack = (t) => (0.085 * Math.sin(t * 15 + 0.6) + 0.045 * Math.sin(t * 27 + 2)) * smoothstep(0, 0.16, t) * smoothstep(1, 0.84, t);

/** Half of the stone egg on side s: outside and inside; the columns crowd at the crack. */
function half(s, level) {
  const m = new PolyMesh(), rows = lod(level, 13, 4), cols = lod(level, 7, 3);
  const at = (i, j, d) => {
    const t = i / rows, [rad, y] = spline(EGG, t), q = (j / cols) ** 1.3, a = (0.03 + s * crack(t)) * (1 - q) + Math.PI * q;
    const k = Math.max(rad - d, 0), v = new Vert(new Vector3(s * Math.sin(a) * k, y + (d ? (y > 0.2 ? -d : d) * (rad < 0.09 ? 1 : 0.2) : 0), Math.cos(a) * k * 1.0));
    if (d) v.col = mix('#e2ae66', '#ffe9c4', smoothstep(0.05, 0.25, y));
    else v.col = mix(mix(mix(SHADE, STONE, smoothstep(0.04, 0.2, y)), LIGHT, 0.85 * smoothstep(0.2, 0.39, y)), '#a9a3b4', 0.25 * smoothstep(0.35, 0.9, Math.sin(a * 2.2 + y * 9)));
    return v;
  };
  const out = [], inn = [];
  for (let i = 0; i <= rows; i++) { out.push(Array.from({ length: cols + 1 }, (_, j) => at(i, j, 0))); inn.push(Array.from({ length: cols + 1 }, (_, j) => at(i, j, 0.012))); }
  const quad = (...v) => { const q = v.filter((x, k) => v.findIndex((o) => o.p.distanceToSquared(x.p) < 1e-10) === k); if (q.length > 2) m.addFace(q, { smooth: true }); };
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) { quad(out[i][j], out[i][j + 1], out[i + 1][j + 1], out[i + 1][j]); quad(inn[i][j + 1], inn[i][j], inn[i + 1][j], inn[i + 1][j + 1]); }
    for (const j of [0, cols]) quad(out[i][j], inn[i][j], inn[i + 1][j], out[i + 1][j]);
  }
  return s < 0 ? m.flip(true) : m;
}

/** The seam: brass that was poured along the crack and set as a soft, uneven bead. */
function seam(s, level) {
  const rows = [], n = level === 2 ? 6 : level ? 10 : 20;
  for (let i = 0; i <= n; i++) {
    const t = 0.02 + (0.96 * i) / n, [rad, y] = spline(EGG, t), a = 0.03 + s * crack(t), k = rad - 0.0045;
    rows.push([s * Math.sin(a) * k, y, Math.cos(a) * k, (level === 2 ? 0.013 : 0.0098) + 0.0018 * Math.sin(i * 2.1 + s)]);
  }
  return made('brass', limb(rows, { sides: [6, 4, 3][level], rings: [30, 11, 5][level], caps: 1, both: true, paint: (t, p) => mix('#b8742a', '#ffd06a', smoothstep(0.08, 0.36, p.y)) }));
}

function build(level) {
  const parts = [], capAt = (p) => Math.max(smoothstep(0.28, 0.292, p.y + 0.24 * Math.abs(p.x) - 0.02), smoothstep(-0.02, -0.06, p.z));
  const down = (p) => mix(WARM, DOWN, smoothstep(0.06, 0.17, p.y));
  const coat = (p) => mix(down(p), mix(CAP, INKY, smoothstep(0.33, 0.12, p.y)), capAt(p));
  const PLUMP = [[0, 0.05], [0.08, 0.055], [0.13, 0.115], [0.143, 0.19], [0.132, 0.27], [0.087, 0.345], [0, 0.377]];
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
  const inside = girth(EGG), wings = parts.length;
  for (const [n, s] of PAIR) {
    const shell = half(s, level);
    parts.push([made('clay', shell), `wing${n}`], [seam(s, level), `wing${n}`]);
    if (level < 2) {
      const on = skin(shell);
      // Freckles of a quail's egg, big and small.
      for (const [yaw, y, r] of [[74, 0.31, 0.018], [100, 0.225, 0.025], [84, 0.248, 0.009], [66, 0.12, 0.015], [140, 0.3, 0.022], [150, 0.14, 0.02], [126, 0.27, 0.008], [118, 0.36, 0.011]].slice(0, level ? 5 : 8)) {
        parts.push([made('clay', disc(spot(on, { yaw: s * (yaw + s * 6), y: y + s * 0.008 }), { rx: r, ry: r * 0.84, tilt: yaw * 3, lift: 0.0016, rings: level ? 1 : 2, sides: level ? 7 : 14, form: (q) => 1 + 0.1 * Math.sin(q * 2 + yaw) + 0.05 * Math.sin(q * 3 + y * 50), paint: (q) => mix('#7383a2', '#95a2ba', q) })), `wing${n}`]);
      }
      // Fine cracks run out from the seam, mended with the same brass.
      for (const [yaw, y, path, w] of s > 0 ? [[34, 0.265, [[-0.12, -0.008], [-0.082, -0.006], [-0.04, 0.012], [-0.012, 0], [0.03, 0.022], [0.052, 0.018]], 0.0085], [38, 0.27, [[-0.012, -0.004], [0.002, -0.024], [0.022, -0.036]], 0.006]]
        : [[-32, 0.16, [[0.12, 0.012], [0.076, 0.01], [0.034, -0.006], [0.01, 0.01], [-0.022, -0.004], [-0.054, 0.012]], 0.0085], [-36, 0.165, [[0.006, 0.006], [-0.012, 0.03], [-0.01, 0.046]], 0.006]]) {
        parts.push([made('brass', stroke(spot(on, { yaw, y }), path, (t) => w * (1.05 - 0.8 * t), '#e5a93a', { lift: 0.0012, steps: level ? 6 : 14 })), `wing${n}`]);
      }
      // The wing is under the stone: rows of covert feathers on the inside, the longest at the bottom.
      const quills = [], rows = level ? [[0.31, 3, 0.1, 0.034]] : [[0.2, 5, 0.105, 0.026], [0.275, 5, 0.1, 0.0255], [0.345, 4, 0.085, 0.0235]];
      rows.forEach(([y, count, len, w], row) => {
        for (let i = 0; i < count; i++) {
          const a = 0.42 + (1.75 * (i + (row % 2) * 0.35)) / (count - 1), steps = [0, 0.35, 0.7, 1].map((t) => { const h = y - t * len, r = inside(h) - 0.0165 - 0.004 * row; return [s * Math.sin(a + 0.1 * t) * r, h, Math.cos(a + 0.1 * t) * r, w * [0.6, 1, 0.92, 0.35][Math.round(t * 3)]]; });
          quills.push([steps, a, row]);
        }
      });
      for (const [steps, a, row] of quills) parts.push([made('velvet', limb(steps, { sides: level ? 4 : 5, rings: level ? 2 : 4, caps: 1, flat: 0.2, face: [-s * Math.sin(a), 0, -Math.cos(a)], paint: (t, p, c) => mix(mix('#ffe7bd', '#fffdf6', smoothstep(0, 0.55, t)), '#5f86c4', smoothstep(0.55, 0.9, t) * [1, 0.85, 0.65][row]) })), `wing${n}`]);
    }
    // Down over the thigh, a thin leg, three toes with claws.
    const leg = s > 0 ? 'step' : 'legs';
    if (level < 2) parts.push([made('velvet', blob([s * 0.056, 0.068, 0.004], [0.034, 0.024, 0.034], { sides: lod(level, 8), rings: lod(level, 4), paint: mix(WARM, DOWN, 0.4) })), leg]);
    parts.push([made('horn', limb([[s * 0.055, 0.075, 0, 0.0155], [s * 0.058, 0.045, 0.002, 0.0125], [s * 0.06, 0.02, 0.004, 0.0155]], { sides: lod(level, 6, 3), rings: lod(level, 2, 1), caps: 1, paint: '#c97d2b' })), leg]);
    for (const x of level === 2 ? [0] : [-0.62, 0, 0.62]) {
      const toe = (d, y, r) => [s * 0.06 + Math.sin(x) * d, y, 0.002 + Math.cos(x) * d, r];
      parts.push([made('horn', limb([toe(-0.012, 0.018, 0.0125), toe(0.022, 0.0165, 0.0135), toe(0.05, 0.0165, 0.0155), toe(0.066, 0.012, 0.009), toe(0.076, 0.006, 0.0025)], { sides: lod(level, 5, 3), rings: lod(level, 4, 1), caps: 1, paint: (t) => mix(mix('#cf812c', LEG, smoothstep(0, 0.6, t)), '#5b3a35', smoothstep(0.8, 0.95, t)) })), leg]);
    }
    if (level < 2) parts.push([made('velvet', blush(spot(hit, { yaw: s * 50, y: 0.196 }), 0.027, '#ff9a7e', coat, level, 0.85)), 'head']);
  }
  for (const [m, bone] of parts.slice(wings)) if (/wing/.test(bone)) turn(m, { y: (bone === 'wingL' ? OPEN : -OPEN) / DEG, about: SPINE });
  // Beak above the mouth: a hooked upper bill over a short lower one.
  parts.push([made('horn', limb([[0, 0.215, 0.12, 0.026], [0, 0.216, 0.146, 0.0235], [0, 0.209, 0.166, 0.015], [0, 0.196, 0.178, 0.0055]], { sides: lod(level, 9, 4), rings: lod(level, 5, 1), caps: 1, flat: 0.78, face: [0, 1, 0], paint: (t, p, c) => mix(mix('#c56f24', '#f4b545', smoothstep(-0.6, 0.8, c)), '#a85a24', 0.6 * smoothstep(0.75, 1, t)) })), 'head']);
  if (level < 2) parts.push([made('horn', limb([[0, 0.196, 0.13, 0.0165], [0, 0.194, 0.15, 0.012], [0, 0.194, 0.161, 0.005]], { sides: lod(level, 6, 4), rings: 2, caps: 1, flat: 0.6, face: [0, 1, 0], paint: '#bf6a26' })), 'head']);
  // A crest of three curled plumes, a fan of a tail.
  for (const [x, h, w] of level === 2 ? [[0, 0.1, 1.2]] : [[0, 0.108, 1], [0.6, 0.074, 0.8], [-0.55, 0.082, 0.85]]) {
    const dx = Math.sin(x), dy = Math.cos(x), at = (u, v, z, r) => [dx * h * u, 0.358 + dy * h * v, z, r * w];
    parts.push([made('velvet', limb([at(0.02, -0.05, 0.004, 0.012), at(0.35, 0.3, -0.026, 0.021), at(0.75, 0.66, -0.042, 0.0265), at(1.05, 0.96, -0.022, 0.0215), at(1.18, 1.03, 0.014, 0.004)], { sides: lod(level, 6, 4), rings: lod(level, 5, 2), caps: 1, flat: 0.4, paint: (t) => mix(mix(INKY, CAP, smoothstep(0, 0.4, t)), GOLD, smoothstep(0.62, 0.9, t)) })), 'crest']);
  }
  for (const x of level === 2 ? [0] : [-0.55, 0.55, 0]) parts.push([made('velvet', limb([[x * 0.05, 0.125, -0.1, 0.02], [x * 0.11, 0.11 + (x ? 0 : 0.008), -0.165, 0.029], [x * 0.17, 0.115 + (x ? 0 : 0.01), -0.222, 0.026], [x * 0.2, 0.128 + (x ? 0 : 0.01), -0.252, 0.007]], { sides: lod(level, 5, 4), rings: lod(level, 5, 2), caps: 1, flat: 0.3, face: [0, 1, 0], paint: (t) => mix(mix(INKY, CAP, smoothstep(0.1, 0.5, t)), DOWN, smoothstep(0.76, 0.92, t)) })), 'tail']);
  // Down that stands off: a bib on the chest, the edge of the cap over the brow.
  if (level < 2) {
    const tufts = [], grow = (yaw, y, dir, len, w, tone) => { const at = hit(new Vector3(Math.sin(yaw) * 0.6, y, Math.cos(yaw) * 0.6), new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw))); if (at) tufts.push({ p: at.p.toArray(), n: at.n.toArray(), dir, len, w, lift: 0.22, curl: 0.4, tone }); };
    for (const [a, y, l] of level ? [] : [[0.02, 0.165, 0.04], [-0.26, 0.158, 0.042], [0.29, 0.155, 0.042], [-0.52, 0.142, 0.042], [0.55, 0.14, 0.042], [-0.13, 0.133, 0.045], [0.16, 0.13, 0.045], [-0.4, 0.116, 0.042], [0.42, 0.114, 0.042], [0.01, 0.106, 0.046]]) grow(a, y, [Math.sin(a) * 0.5, -1, 0.1], l, 0.024, 0);
    const n = level ? 5 : 11;
    for (let i = 0; i < n; i++) { const a = -1.45 + (2.9 * i) / (n - 1); grow(a, 0.345 - 0.026 * Math.abs(Math.sin(a)) - 0.012 * a * a * 0.5, [Math.sin(a) * 0.8, -1, 0.1], (i % 2 ? 0.046 : 0.038) * (level ? 1.2 : 1), level ? 0.03 : 0.0195, 1); }
    for (const m of locks(level, tufts, (t, tone) => (tone ? mix(CAP, '#5f7ba6', t) : mix(mix(WARM, DOWN, 0.85), '#fff7e8', t)), 0.8)) parts.push([made('velvet', m), 'head']);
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
