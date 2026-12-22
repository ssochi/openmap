// Animals: a grazing antelope-like herd animal, a hare-like hopper, a fox-like prowler, a wading bird, a plump
// ground bird, a big soaring bird, a songbird, butterfly, dragonfly and fish. Original designs: readable
// silhouettes first (long ears, swept horns, a brush, an S-neck), broad painted markings second.
//
// They are ordinary assets (place('animal.grazer') sets a still one) and the bodies of map.wildlife():
// animalModel(name, level) returns { mesh, rig } with bones for the animated ones. Look towards +Z, y = 0 = ground.
import { merge } from '../modeler/index.js';
import { clamp, color, lerp, smoothstep } from '../modeler/math.js';
import { defineAsset } from './registry.js';
import { bead, horn, hull, limb, makeRig, meltTop, onBone, rigPoint, sheet } from './animals-kit.js';

/** Fur and feathers: soft painterly bands, a light rim, both sides (wings are single sheets). */
export const PELT = { color: '#ffffff', side: 'double', bands: 2, softness: 0.1, mid: 0.74, rim: 0.7, detail: 'painterly', detailStrength: 0.7 };

const mix = (a, b, t) => color(a).clone().lerp(color(b), clamp(t));
const st = smoothstep;
const DEG = Math.PI / 180;

// ------------------------------------------------------------------ four legs
//
// Channels: 0-3 upper legs (front left, front right, hind left, hind right), 4-7 lower legs, 8 neck down,
// 9 look aside, 10 nose down, 11 tail, 12 horn size, 13 ears back, 14 arch of the back, 15 head size.
// Left is +x (the animal looks along +z).

export const QUAD_REST = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1];

function quadRig(s) {
  const bones = {
    hind: { pivot: [0, s.waist[0], s.waist[1]], axis: 'x', channel: 14 },
    yaw: { pivot: [0, s.neck[0][0], s.neck[0][1]], axis: 'y', channel: 9 },
    neckLow: { parent: 'yaw', pivot: [0, ...s.neck[0]], axis: 'x', channel: 8, gain: s.neckGain?.[0] ?? 0.55, share: true },
    neckHigh: { parent: 'neckLow', pivot: [0, ...s.neck[1]], axis: 'x', channel: 8, gain: s.neckGain?.[1] ?? 0.45 },
    head: { parent: 'neckHigh', pivot: [0, ...s.skull], axis: 'x', channel: 10 },
    skull: { parent: 'head', pivot: [0, ...s.skull], axis: 'scale', channel: 15 },
    tail: { parent: 'hind', pivot: [0, ...s.tail], axis: 'x', channel: 11 },
  };
  for (const [side, x] of [['L', 1], ['R', -1]]) {
    bones[`ear${side}`] = { parent: 'skull', pivot: [x * s.ear[0], s.ear[1], s.ear[2]], axis: 'x', channel: 13, gain: -1 };
    if (s.horn) bones[`horn${side}`] = { parent: 'skull', pivot: [x * s.horn[0], s.horn[1], s.horn[2]], axis: 'scale', channel: 12 };
  }
  let c = 0;
  for (const [leg, l] of [['front', s.front], ['back', s.back]]) {
    for (const [side, x] of [['L', 1], ['R', -1]]) {
      bones[`${leg}${side}`] = { parent: leg === 'back' ? 'hind' : null, pivot: [x * l.x, ...l.hip], axis: 'x', channel: c };
      bones[`${leg}Low${side}`] = { parent: `${leg}${side}`, pivot: [x * l.x, ...l.knee], axis: 'x', channel: 4 + c };
      c++;
    }
  }
  return makeRig(bones);
}

/** Shared assembly: spec `s` holds the stations and colours of one species (see GRAZER). */
function quadruped(s, level) {
  const rig = quadRig(s), parts = [];
  const sides = [14, 8, 6][level], skip = level === 2 ? 2 : 1;
  const [n0, n1] = s.neck;
  // Weights along the spine: the hind part bends behind the waist, the neck in two joints.
  const alongNeck = (p) => ((p.z - n0[1]) * (n1[1] - n0[1]) + (p.y - n0[0]) * (n1[0] - n0[0])) / ((n1[1] - n0[1]) ** 2 + (n1[0] - n0[0]) ** 2);
  const spine = (p) => {
    const t = alongNeck(p);
    if (p.z > s.waist[1] && t > -0.35) return t > 1 ? ['neckHigh', st(0.8, 1.7, t)] : ['neckLow', st(-0.35, 1, t)];
    return ['hind', st(s.waist[1] + 0.1, s.waist[1] - s.flex, p.z)];
  };
  // neckHigh starts at weight 0 where neckLow has reached 1, so the skin stays closed.
  parts.push(onBone(rig, hull(s.body, s.paint.body, { sides, skip, square: s.square ?? 1 }), (p) => {
    const t = alongNeck(p);
    if (p.z > s.waist[1] && t > 1) return ['neckHigh', st(1, 1.8, t)];
    return spine(p);
  }));
  parts.push(onBone(rig, hull(s.head, s.paint.head, { sides: [12, 8, 5][level], skip }), 'skull'));
  if (level < 2) for (const x of [1, -1]) parts.push(onBone(rig, bead([x * s.eye[0], s.eye[1], s.eye[2]], s.eye[3], '#1d1512', level === 0), 'skull'));
  if (level === 0) for (const x of [1, -1]) parts.push(onBone(rig, bead([x * (s.eye[0] + s.eye[3][0] * 0.72), s.eye[1] + s.eye[3][1] * 0.42, s.eye[2] + s.eye[3][2] * 0.3], s.eye[3][1] * 0.28, '#fffaf0', false), 'skull'));
  for (const [side, x] of [['L', 1], ['R', -1]]) {
    parts.push(onBone(rig, ear(s, x, level), `ear${side}`));
    if (s.horn) parts.push(onBone(rig, horn(s.hornPath.map(([px, y, z]) => [x * px, y, z]), s.hornRadius, s.paint.horn, [6, 4, 3][level]), `horn${side}`));
    for (const [leg, l] of [['front', s.front], ['back', s.back]]) {
      const m = limb(l.stations, (o) => s.paint.leg({ ...o, leg }), { sides: [8, 5, 4][level], x: x * l.x, skip });
      if (level < 2) meltTop(m, [0, l.melt[0], l.hip[1]], l.melt[1], l.melt[2], 0.85);
      const [ky] = l.knee, band = 0.05 * s.size;
      parts.push(onBone(rig, m, (p) => (p.y < ky + band ? [`${leg}Low${side}`, st(ky + band, ky - band, p.y)] : [`${leg}${side}`, st(l.hip[0] + l.soft, l.hip[0] - l.soft * 0.6, p.y)])));
    }
  }
  for (const [m, bone] of s.extras(level)) parts.push(typeof bone === 'string' ? onBone(rig, m, bone) : onBone(rig, m, spine));
  const mesh = merge(parts).material(PELT);
  return { mesh, rig };
}

/** Leaf-shaped, cupped ear: s.earShape = { length, width, dir: [x, y, z], out } */
function ear(s, x, level) {
  const { length, width, dir, face = [0.35, 0, 1] } = s.earShape, n = [5, 3, 2][level];
  const at = [x * s.ear[0], s.ear[1], s.ear[2]], d = [x * dir[0], dir[1], dir[2]], f = [x * face[0], face[1], face[2]];
  const dl = Math.hypot(...d), side = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]], sl = Math.hypot(...side);
  const rows = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, w = width * (level === 2 ? [0.5, 1, 0][i] : Math.sin(Math.PI * (0.16 + 0.84 * t) ** 0.8) ** 0.85), back = -length * 0.16 * t * t;
    return [-1, -0.35, 0.35, 1].filter((_, k) => level < 2 || k === 0 || k === 3).map((k) => [0, 1, 2].map((a) => at[a] + (d[a] / dl) * length * t + (side[a] / sl) * k * w + f[a] * (back + Math.abs(k) * w * 0.55)));
  });
  return sheet(rows, (i, j) => s.paint.ear(i / n, j), f);
}

const GRAZER = {
  size: 1, waist: [0.96, -0.05], flex: 0.35,
  neck: [[1.06, 0.44], [1.32, 0.63]], skull: [1.52, 0.76], tail: [1.05, -0.62],
  ear: [0.06, 1.58, 0.71], horn: [0.032, 1.6, 0.76], eye: [0.066, 1.545, 0.845, [0.017, 0.024, 0.026]],
  earShape: { length: 0.2, width: 0.052, dir: [0.9, 0.5, -0.3], face: [0.35, 0.1, 1] },
  body: [
    [-0.655, 1.0, -10, 0.045, 0.05, 0.05],
    [-0.62, 0.985, -8, 0.125, 0.105, 0.12],
    [-0.52, 0.965, -4, 0.185, 0.145, 0.19],
    [-0.36, 0.955, 0, 0.198, 0.15, 0.215],
    [-0.14, 0.95, 2, 0.185, 0.14, 0.205],
    [0.08, 0.94, 2, 0.195, 0.145, 0.235],
    [0.27, 0.95, 4, 0.19, 0.165, 0.265],
    [0.41, 0.985, 16, 0.162, 0.17, 0.265],
    [0.52, 1.06, 38, 0.122, 0.15, 0.2],
    [0.595, 1.17, 55, 0.09, 0.12, 0.135],
    [0.65, 1.29, 63, 0.072, 0.098, 0.1],
    [0.7, 1.41, 62, 0.064, 0.085, 0.082],
    [0.745, 1.5, 52, 0.06, 0.07, 0.07],
  ],
  head: [
    [0.66, 1.555, -18, 0.03, 0.03, 0.03],
    [0.69, 1.55, -18, 0.062, 0.062, 0.06],
    [0.755, 1.54, -22, 0.076, 0.07, 0.078],
    [0.835, 1.515, -28, 0.068, 0.062, 0.076],
    [0.915, 1.475, -31, 0.049, 0.05, 0.058],
    [0.99, 1.432, -31, 0.038, 0.042, 0.042],
    [1.045, 1.4, -31, 0.036, 0.036, 0.036],
    [1.075, 1.383, -31, 0.02, 0.02, 0.02],
  ],
  front: { x: 0.105, hip: [0.84, 0.35], knee: [0.45, 0.375], soft: 0.14, melt: [0.95, 0.66, 0.84], stations: [
    [0.98, 0.33, 0.03, 0.06, 0], [0.93, 0.33, 0.068, 0.115, 0.018], [0.8, 0.34, 0.07, 0.108, 0.022], [0.68, 0.355, 0.052, 0.075, 0.01], [0.56, 0.37, 0.036, 0.046], [0.46, 0.378, 0.034, 0.038],
    [0.39, 0.374, 0.024, 0.027], [0.2, 0.366, 0.02, 0.023], [0.115, 0.366, 0.026, 0.03], [0.06, 0.38, 0.026, 0.03], [0.045, 0.385, 0.034, 0.042], [0.0, 0.396, 0.038, 0.05],
  ] },
  back: { x: 0.108, hip: [0.9, -0.43], knee: [0.49, -0.545], soft: 0.16, melt: [0.98, 0.68, 0.9], stations: [
    [1.03, -0.44, 0.02, 0.05, 0], [0.98, -0.44, 0.07, 0.14, 0.01], [0.85, -0.425, 0.084, 0.165, 0.018], [0.72, -0.425, 0.066, 0.12, 0.008], [0.6, -0.48, 0.042, 0.066], [0.5, -0.545, 0.03, 0.044],
    [0.42, -0.545, 0.025, 0.031], [0.22, -0.515, 0.021, 0.025], [0.115, -0.503, 0.027, 0.032], [0.06, -0.49, 0.026, 0.03], [0.045, -0.485, 0.034, 0.042], [0.0, -0.474, 0.038, 0.05],
  ] },
  hornPath: [[0.03, 1.585, 0.745], [0.04, 1.68, 0.742], [0.066, 1.79, 0.7], [0.1, 1.885, 0.61], [0.122, 1.945, 0.495], [0.12, 1.97, 0.375], [0.098, 1.985, 0.28]],
  hornRadius: (t) => lerp(0.0235, 0.005, t ** 0.85),
};

function grazer(p, level) {
  const { coat, back, belly, flank, mane, hornColor } = p;
  const s = {
    ...GRAZER,
    paint: {
      body: ({ s: up, z, y, t }) => {
        // Dark saddle fading into the tawny side, a brown band above the cream belly, pale rump and throat.
        const neck = st(0.45, 0.62, z);
        let c = mix(coat, back, st(0.45, 1, up) * 0.9);
        c = mix(c, coat, 0.35 * neck);
        const low = -up;
        c = mix(c, flank, st(0.12, 0.38, low) * (1 - neck) * st(-0.6, -0.35, z) * 0.85);
        c = mix(c, belly, st(0.42, 0.62, low) * (1 - neck));
        c = mix(c, belly, st(0.05, 0.75, low) * neck);
        return mix(c, belly, st(-0.5, -0.63, z) * st(0.75, 0.3, up) * 0.95);
      },
      head: ({ s: up, side, z }) => {
        let c = mix(coat, belly, st(0.1, 0.7, -up));
        c = mix(c, flank, st(0.78, 0.98, up) * st(0.8, 0.86, z)); // dark blaze down the nose
        c = mix(c, belly, st(0.35, 0.55, up) * st(0.95, 0.72, up) * st(0.84, 0.9, z) * 0.85);
        return mix(c, '#2a1f1c', st(1.035, 1.06, z));
      },
      leg: ({ y, s: f, leg }) => {
        let c = mix(leg === 'back' && f < 0 ? mix(coat, belly, 0.45) : coat, coat, 0.4);
        c = mix(c, belly, st(0.62, 0.42, y) * 0.9);
        c = mix(c, flank, st(0.5, 0.44, y) * st(0.37, 0.43, y) * 0.75);
        return mix(c, '#33261f', st(0.075, 0.045, y));
      },
      ear: (t, j) => (j === 1 || j === 2 ? mix('#e9cdb4', coat, t) : mix(back, '#4a3326', st(0.6, 1, t))),
      horn: (t) => mix(hornColor[0], hornColor[1], t * 0.6 + (Math.round(t * 30) % 2) * 0.16),
    },
    extras: (lv) => {
      const out = [];
      // Tail: thin, ending in a dark tuft.
      out.push([horn([[0, 1.04, -0.62], [0, 0.99, -0.7], [0, 0.88, -0.735], [0, 0.76, -0.74], [0, 0.64, -0.73], [0, 0.55, -0.715]], (t) => [0.03, 0.022, 0.02, 0.036, 0.032, 0.006][Math.round(t * 5)], (t) => mix(coat, '#3a2820', st(0.45, 0.7, t)), [6, 4, 3][lv]), 'tail']);
      if (lv < 2) {
        // Upright mane from the ears to the withers and a pale ruff on the chest: jagged edges, single sheets.
        const crest = [[1.565, 0.655], [1.48, 0.605], [1.38, 0.565], [1.28, 0.515], [1.19, 0.44], [1.14, 0.34], [1.115, 0.22]], hs = [0.02, 0.065, 0.075, 0.075, 0.065, 0.045, 0.008];
        out.push([sheet(crest.map(([y, z], i) => [[0, y - 0.05, z + 0.05], [0, y + hs[i] * 0.62, z - hs[i] * 0.7]]), (i, j) => (j ? mane : mix(mane, back, 0.6)), [1, 0, 0]), null]);
        const ruff = [[1.3, 0.765], [1.24, 0.75], [1.17, 0.725], [1.11, 0.705], [1.04, 0.67], [0.98, 0.635], [0.91, 0.585], [0.85, 0.53], [0.79, 0.46]], len = [0.0, 0.05, 0.022, 0.075, 0.035, 0.09, 0.04, 0.075, 0.0];
        out.push([sheet(ruff.filter((_, i) => !lv || i % 2 === 0 || i === 5).map(([y, z]) => { const i = ruff.findIndex((q) => q[0] === y); return [[0, y + 0.03, z - 0.05], [0, y - len[i] * 1.1, z + len[i] * 0.4]]; }), (i, j) => (j ? '#fff6e2' : belly), [1, 0, 0]), null]);
      }
      return out;
    },
  };
  return quadruped(s, level);
}

const HOPPER = {
  size: 0.45, waist: [0.24, -0.02], flex: 0.16, neckGain: [0.5, 0.5],
  neck: [[0.27, 0.13], [0.33, 0.185]], skull: [0.385, 0.215], tail: [0.23, -0.27],
  ear: [0.028, 0.44, 0.19], eye: [0.05, 0.405, 0.262, [0.012, 0.018, 0.018]],
  earShape: { length: 0.25, width: 0.047, dir: [0.34, 1, -0.38], face: [1, 0.3, 0.75] },
  body: [
    [-0.285, 0.205, 10, 0.03, 0.03, 0.03],
    [-0.265, 0.205, 10, 0.075, 0.07, 0.075],
    [-0.205, 0.22, 8, 0.112, 0.105, 0.115],
    [-0.12, 0.235, 2, 0.122, 0.118, 0.13],
    [-0.02, 0.235, -4, 0.112, 0.105, 0.12],
    [0.07, 0.235, 4, 0.096, 0.088, 0.11],
    [0.13, 0.258, 28, 0.08, 0.08, 0.1],
    [0.17, 0.305, 50, 0.062, 0.068, 0.075],
    [0.2, 0.35, 55, 0.052, 0.055, 0.056],
    [0.215, 0.375, 50, 0.046, 0.048, 0.048],
  ],
  head: [
    [0.15, 0.4, -8, 0.026, 0.026, 0.026],
    [0.168, 0.4, -8, 0.05, 0.05, 0.048],
    [0.215, 0.396, -10, 0.062, 0.058, 0.058],
    [0.265, 0.386, -16, 0.054, 0.05, 0.053],
    [0.31, 0.37, -20, 0.038, 0.035, 0.04],
    [0.335, 0.362, -20, 0.024, 0.022, 0.026],
    [0.345, 0.359, -20, 0.01, 0.01, 0.01],
  ],
  front: { x: 0.05, hip: [0.2, 0.115], knee: [0.105, 0.115], soft: 0.05, melt: [0.24, 0.14, 0.2], stations: [
    [0.26, 0.09, 0.012, 0.022], [0.235, 0.092, 0.035, 0.045, 0.012], [0.18, 0.1, 0.032, 0.04, 0.006], [0.12, 0.112, 0.022, 0.026], [0.07, 0.118, 0.018, 0.02], [0.03, 0.125, 0.018, 0.022], [0.012, 0.138, 0.021, 0.036], [0.0, 0.14, 0.02, 0.036],
  ] },
  back: { x: 0.078, hip: [0.215, -0.13], knee: [0.09, -0.16], soft: 0.05, melt: [0.24, 0.13, 0.23], stations: [
    [0.3, -0.14, 0.012, 0.03], [0.275, -0.14, 0.045, 0.075, 0.012], [0.21, -0.13, 0.055, 0.1, 0.018], [0.14, -0.125, 0.045, 0.085, 0.014], [0.09, -0.155, 0.026, 0.045], [0.045, -0.15, 0.024, 0.056], [0.018, -0.105, 0.025, 0.1], [0.0, -0.1, 0.024, 0.1],
  ] },
};

function hopper(p, level) {
  const { coat, back, belly, tip } = p;
  return quadruped({
    ...HOPPER,
    paint: {
      body: ({ s: up, z }) => {
        let c = mix(coat, back, st(0.1, 0.95, up) * st(0.2, 0.02, z));
        c = mix(c, belly, st(0.35, 0.75, -up));
        return mix(c, belly, st(0.0, 0.7, -up) * st(0.08, 0.16, z) * 0.9);
      },
      head: ({ s: up, z }) => {
        let c = mix(coat, belly, st(0.15, 0.7, -up));
        c = mix(c, belly, st(0.3, 0.335, z) * 0.8);
        return mix(c, '#5b3a34', st(0.336, 0.345, z) * st(-0.2, 0.3, up));
      },
      leg: ({ y, leg }) => mix(leg === 'back' ? mix(coat, back, 0.25) : coat, belly, st(0.09, 0.03, y) * 0.85),
      ear: (t, j) => (t > 0.86 ? tip : j === 1 || j === 2 ? mix('#e8b8a4', coat, t * 0.6) : mix(coat, back, 0.4)),
    },
    extras: (lv) => [[hull([[-0.35, 0.265, 40, 0.012, 0.012], [-0.335, 0.262, 30, 0.038, 0.042], [-0.295, 0.245, 20, 0.046, 0.05], [-0.255, 0.23, 10, 0.03, 0.03]], ({ s: up }) => mix('#fffaf0', back, st(0.6, 1, up) * 0.5), { sides: [8, 6, 4][lv] }), 'tail']],
  }, level);
}

const PROWLER = {
  size: 0.6, waist: [0.44, -0.02], flex: 0.24, neckGain: [0.6, 0.4],
  neck: [[0.48, 0.26], [0.56, 0.35]], skull: [0.62, 0.42], tail: [0.45, -0.34],
  ear: [0.046, 0.664, 0.385], eye: [0.05, 0.632, 0.482, [0.012, 0.015, 0.018]],
  earShape: { length: 0.15, width: 0.052, dir: [0.32, 1, -0.12], face: [0.35, 0.1, 1] },
  body: [
    [-0.36, 0.43, 0, 0.03, 0.03, 0.03],
    [-0.335, 0.43, 0, 0.075, 0.066, 0.075],
    [-0.26, 0.425, 0, 0.1, 0.082, 0.105],
    [-0.13, 0.425, 0, 0.096, 0.08, 0.1],
    [0.0, 0.425, 0, 0.098, 0.082, 0.112],
    [0.13, 0.425, 3, 0.104, 0.088, 0.132],
    [0.23, 0.445, 18, 0.094, 0.092, 0.135],
    [0.295, 0.495, 38, 0.078, 0.088, 0.115],
    [0.345, 0.55, 42, 0.066, 0.075, 0.09],
    [0.385, 0.59, 36, 0.056, 0.06, 0.07],
  ],
  head: [
    [0.335, 0.628, -4, 0.03, 0.03, 0.03],
    [0.36, 0.628, -4, 0.066, 0.058, 0.06],
    [0.415, 0.625, -8, 0.086, 0.066, 0.07],
    [0.47, 0.612, -14, 0.068, 0.054, 0.058],
    [0.52, 0.594, -16, 0.037, 0.034, 0.036],
    [0.575, 0.579, -14, 0.026, 0.024, 0.025],
    [0.612, 0.571, -10, 0.021, 0.02, 0.018],
    [0.622, 0.57, -10, 0.008, 0.008, 0.008],
  ],
  front: { x: 0.058, hip: [0.4, 0.21], knee: [0.205, 0.222], soft: 0.07, melt: [0.44, 0.3, 0.4], stations: [
    [0.47, 0.19, 0.012, 0.03], [0.44, 0.195, 0.036, 0.062, 0.012], [0.38, 0.205, 0.038, 0.058, 0.012], [0.3, 0.214, 0.029, 0.038, 0.004], [0.21, 0.224, 0.023, 0.026], [0.1, 0.224, 0.019, 0.021], [0.04, 0.228, 0.02, 0.023], [0.02, 0.24, 0.025, 0.037], [0.0, 0.243, 0.025, 0.038],
  ] },
  back: { x: 0.06, hip: [0.42, -0.24], knee: [0.2, -0.315], soft: 0.08, melt: [0.45, 0.3, 0.42], stations: [
    [0.47, -0.24, 0.012, 0.03], [0.44, -0.24, 0.042, 0.075, 0.012], [0.38, -0.235, 0.046, 0.082, 0.01], [0.3, -0.25, 0.034, 0.055, 0.004], [0.215, -0.305, 0.021, 0.03], [0.18, -0.315, 0.019, 0.024], [0.09, -0.3, 0.018, 0.02], [0.035, -0.292, 0.02, 0.023], [0.018, -0.28, 0.025, 0.037], [0.0, -0.277, 0.025, 0.038],
  ] },
};

function prowler(p, level) {
  const { coat, mantle, belly, sock } = p;
  return quadruped({
    ...PROWLER,
    paint: {
      body: ({ s: up, z }) => {
        let c = mix(coat, mantle, st(0.35, 0.95, up) * st(0.42, 0.25, z) * 0.85);
        return mix(c, belly, st(z > 0.2 ? 0.1 : 0.4, 0.75, -up));
      },
      head: ({ s: up, side, z }) => {
        let c = mix(coat, belly, st(0.0, 0.45, -up) * st(0.4, 0.47, z));
        c = mix(c, belly, st(0.55, 0.85, Math.abs(side)) * st(0.44, 0.52, z) * 0.7);
        c = mix(c, mantle, st(0.7, 1, up) * st(0.47, 0.54, z) * 0.6);
        return mix(c, '#241a1a', st(0.598, 0.612, z));
      },
      leg: ({ y }) => mix(coat, sock, st(0.3, 0.19, y)),
      ear: (t, j) => (j === 1 || j === 2 ? mix('#f3dfc4', mantle, st(0.7, 1, t)) : mix(coat, sock, st(0.35, 0.75, t))),
    },
    extras: (lv) => {
      const brush = [[-0.33, 0.435, 4, 0.022, 0.022, 0.022], [-0.39, 0.425, 14, 0.036, 0.034, 0.036], [-0.48, 0.395, 18, 0.062, 0.058, 0.062], [-0.58, 0.36, 16, 0.078, 0.072, 0.076], [-0.68, 0.336, 6, 0.076, 0.07, 0.07], [-0.76, 0.332, -4, 0.054, 0.05, 0.05], [-0.82, 0.337, -8, 0.022, 0.02, 0.02], [-0.835, 0.34, -8, 0.005, 0.005, 0.005]].reverse();
      const out = [[hull(brush, ({ z, s: up }) => mix(mix(coat, mantle, st(0.2, 0.9, up) * 0.8), belly, st(-0.66, -0.73, z)), { sides: [10, 6, 5][lv], skip: lv === 2 ? 2 : 1 }), 'tail']];
      // Cheek ruffs: the wide, pointed face of the silhouette.
      if (lv < 2) for (const x of [1, -1]) out.push([sheet([[[x * 0.07, 0.655, 0.415], [x * 0.066, 0.62, 0.44], [x * 0.045, 0.575, 0.45]], [[x * 0.092, 0.628, 0.37], [x * 0.125, 0.578, 0.36], [x * 0.072, 0.548, 0.38]]], (i, j) => (j === 0 ? coat : belly), [x, 0, 1]), 'skull']);
      return out;
    },
  }, level);
}

// ---------------------------------------------------------------------- birds
//
// Channels: 0 inner wing up, 1 outer wing up, 2 wings open (0 folded .. 1 spread), 3 / 4 legs back (left, right),
// 5 / 6 lower legs, 7 lower neck down, 8 upper neck down, 9 look aside, 10 nose down, 11 tail down, 12 wings swept back.

export const BIRD_REST = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

function birdRig(s) {
  const [sx, sy, sz] = s.shoulder, bones = {
    folded: { pivot: [0, sy, sz], axis: 'hide', channel: 2 },
    yaw: { pivot: [0, ...s.neck[0]], axis: 'y', channel: 9 },
    neckLow: { parent: 'yaw', pivot: [0, ...s.neck[0]], axis: 'x', channel: 7, share: true },
    neckHigh: { parent: 'neckLow', pivot: [0, ...s.neck[1]], axis: 'x', channel: 8 },
    head: { parent: 'neckHigh', pivot: [0, ...s.skull], axis: 'x', channel: 10 },
    tail: { pivot: [0, ...s.tail], axis: 'x', channel: 11, gain: -1 },
  };
  for (const [side, x] of [['L', 1], ['R', -1]]) {
    bones[`open${side}`] = { pivot: [x * sx, sy, sz], axis: 'scale', channel: 2 };
    bones[`sweep${side}`] = { parent: `open${side}`, pivot: [x * sx, sy, sz], axis: 'y', channel: 12, gain: x };
    bones[`inner${side}`] = { parent: `sweep${side}`, pivot: [x * sx, sy, sz], axis: 'z', channel: 0, gain: x };
    bones[`outer${side}`] = { parent: `inner${side}`, pivot: [x * (sx + s.wing.wrist), sy, sz], axis: 'z', channel: 1, gain: x };
    if (s.legs) {
      bones[`leg${side}`] = { pivot: [x * s.legs.x, ...s.legs.hip], axis: 'x', channel: x > 0 ? 3 : 4 };
      bones[`shank${side}`] = { parent: `leg${side}`, pivot: [x * s.legs.x, ...s.legs.knee], axis: 'x', channel: x > 0 ? 5 : 6 };
    }
  }
  return makeRig(bones);
}

/** One spread wing: arm rows [out, lead z, trail z, y] and separate feather fingers. */
function wing(s, x, level) {
  const { rows, fingers = 0, finger = [0.3, 0.05], wrist } = s.wing, [sx, sy, sz] = s.shoulder, parts = [];
  const R = level === 2 ? rows.filter((_, i) => i % 2 === 0 || i === rows.length - 1) : rows;
  const chord = level ? [0, 0.45, 1] : [0, 0.28, 0.62, 1], span = rows[rows.length - 1][0];
  parts.push(sheet(R.map(([o, lead, trail, y]) => chord.map((c) => [x * (sx + o), sy + y + Math.sin(c * Math.PI) * s.wing.camber, sz + lerp(lead, trail, c)])), (i, j) => s.paint.wing(R[i][0] / span, chord[j]), [0, 1, 0]));
  if (fingers) {
    const n = level ? Math.min(3, fingers) : fingers, [tipO, lead, trail, tipY] = rows[rows.length - 1];
    for (let i = 0; i < n; i++) {
      const f = n > 1 ? i / (n - 1) : 0, a = (12 + f * 62) * DEG, len = finger[0] * (1 - 0.3 * f * f), w = finger[1] * (level ? fingers / n : 1);
      const z0 = lerp(lead, trail, 0.08 + 0.84 * f), dir = [Math.cos(a), -Math.sin(a)], ortho = [-dir[1], dir[0]];
      const at = (t, k) => [x * (sx + tipO - 0.04 * span + dir[0] * len * t + ortho[0] * -k * w), sy + tipY + 0.1 * len * t * t, sz + z0 + dir[1] * len * t + ortho[1] * k * w];
      parts.push(sheet(level ? [[at(0, 1), at(0, -1)], [at(1, 0.4), at(1, -0.4)]] : [[at(0, 0.9), at(0, -0.9)], [at(0.6, 1), at(0.6, -1)], [at(1, 0.35), at(1, -0.35)]], () => s.paint.finger(f), [0, 1, 0]));
    }
  }
  const m = merge(parts), d = 0.12 * span;
  return { mesh: m, bone: (p) => { const o = Math.abs(p.x) - sx; return o > wrist - d * 0.5 ? ['outer', st(wrist - d * 0.5, wrist + d, o)] : ['inner', st(-0.02 * span, 0.1 * span, o)]; } };
}

function bird(s, level, stance) {
  const rig = birdRig(s), parts = [], skip = level === 2 ? 2 : 1, [n0, n1] = s.neck;
  const neckT = (p) => ((p.z - n0[1]) * (n1[1] - n0[1]) + (p.y - n0[0]) * (n1[0] - n0[0])) / ((n1[1] - n0[1]) ** 2 + (n1[0] - n0[0]) ** 2);
  const spine = (p) => {
    const t = neckT(p), u = s.neckSoft ?? 0.5;
    if (p.z < s.neckFrom || t < -u) return [null, 0];
    return t > 1 ? ['neckHigh', st(1, 1 + 2 * u, t)] : ['neckLow', st(-u, 1, t)];
  };
  parts.push(onBone(rig, hull(s.body, s.paint.body, { sides: [12, 8, 5][level], skip }), spine));
  if (s.head) parts.push(onBone(rig, hull(s.head, s.paint.head, { sides: [10, 7, 4][level], skip }), 'head'));
  parts.push(onBone(rig, horn(s.beak.path, s.beak.radius, s.beak.color, level ? 3 : 5), 'head'));
  if (level < 2) for (const x of [1, -1]) parts.push(onBone(rig, bead([x * s.eye[0], s.eye[1], s.eye[2]], s.eye[3], '#181214', level === 0), 'head'));
  // Tail fan.
  const { at, length, spread, drop = 0.1, fork = 0 } = s.fan, n = level === 0 ? 6 : level === 1 ? 4 : 2;
  parts.push(onBone(rig, sheet(Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n - 0.5) * spread, r = length * (1 + fork * (Math.abs(i / n - 0.5) * 2 - 0.5) * 2);
    return [0, 0.55, 1].map((t) => [at[2] * (i / n - 0.5) * (1 - t) + Math.sin(a) * r * t, at[0] - r * t * drop - 0.012 * Math.cos(a * 2) * t, at[1] - Math.cos(a) * r * t]);
  }), (i, j) => s.paint.tail(Math.abs(i / n - 0.5) * 2, j / 2), [0, 1, 0]), 'tail'));
  for (const [side, x] of [['L', 1], ['R', -1]]) {
    if (stance !== 'stand') {
      const w = wing(s, x, level);
      parts.push(onBone(rig, w.mesh, (p) => { const [b, k] = w.bone(p); return [b + side, k]; }));
    }
    if (stance !== 'fly' && s.folded) parts.push(onBone(rig, hull(s.folded, s.paint.folded, { sides: [8, 6, 4][level], x: x * (s.foldedX ?? s.shoulder[0]), skip }), 'folded'));
    if (s.legs) {
      const { hip, knee, foot, radius, color: lc, toes, thigh } = s.legs, lx = x * s.legs.x;
      const m = [horn([[lx, hip[0], hip[1]], [lx, knee[0], knee[1]], [lx, foot[0] + 0.004, foot[1]]], (t) => (t < 0.3 ? radius * 1.2 : radius), () => lc, level === 0 ? 5 : 3)];
      if (thigh && level < 2) m.push(limb([[hip[0] + thigh * 0.5, hip[1], thigh * 0.4, thigh * 0.5], [hip[0], hip[1], thigh * 0.62, thigh * 0.8], [hip[0] - thigh * 0.9, lerp(hip[1], knee[1], 0.4), radius * 1.4, radius * 1.6]], () => s.legs.feather, { sides: 5, x: lx }));
      if (level < 2) for (const a of [-0.55, 0, 0.55, Math.PI]) m.push(horn([[lx, foot[0] + 0.006, foot[1]], [lx + Math.sin(a) * toes * (a > 3 ? 0.5 : 1), foot[0] + 0.004, foot[1] + Math.cos(a) * toes * (a > 3 ? 0.5 : 1)]], (t) => radius * (1 - 0.6 * t), () => lc, 3));
      const band = (hip[0] - knee[0]) * 0.12;
      parts.push(onBone(rig, merge(m), (p) => (p.y < knee[0] + band ? [`shank${side}`, st(knee[0] + band, knee[0] - band, p.y)] : [`leg${side}`, st(hip[0] + 0.02, hip[0] - 0.02, p.y)])));
    }
  }
  for (const [m, bone] of s.extras?.(level) ?? []) parts.push(bone ? onBone(rig, m, bone) : onBone(rig, m, spine));
  return { mesh: merge(parts).material(PELT), rig };
}

const WADER = {
  shoulder: [0.085, 0.79, 0.12], neck: [[0.84, 0.2], [1.0, 0.27]], neckFrom: 0.1, neckSoft: 0.45, skull: [1.235, 0.235], tail: [0.72, -0.2],
  eye: [0.031, 1.262, 0.275, [0.007, 0.011, 0.011]],
  body: [
    [-0.27, 0.69, 18, 0.02, 0.02, 0.02], [-0.22, 0.705, 16, 0.055, 0.045, 0.05], [-0.12, 0.735, 14, 0.092, 0.075, 0.09], [0.0, 0.765, 14, 0.108, 0.088, 0.108], [0.11, 0.795, 20, 0.095, 0.082, 0.1],
    [0.19, 0.84, 42, 0.062, 0.062, 0.07], [0.235, 0.9, 62, 0.041, 0.043, 0.046], [0.262, 0.97, 78, 0.032, 0.034, 0.036], [0.265, 1.045, 96, 0.028, 0.03, 0.03], [0.248, 1.12, 104, 0.026, 0.028, 0.028], [0.23, 1.19, 96, 0.027, 0.029, 0.029], [0.232, 1.235, 78, 0.027, 0.03, 0.03],
  ],
  head: [[0.185, 1.262, 4, 0.012, 0.012, 0.012], [0.2, 1.262, 4, 0.03, 0.03, 0.03], [0.24, 1.258, -2, 0.037, 0.038, 0.036], [0.285, 1.25, -8, 0.028, 0.028, 0.026], [0.315, 1.243, -10, 0.016, 0.016, 0.015]],
  beak: { path: [[0, 1.248, 0.295], [0, 1.226, 0.4], [0, 1.196, 0.525]], radius: (t) => lerp(0.0165, 0.0035, t), color: (t) => mix('#f2a93b', '#4a3a38', st(0.55, 1, t)) },
  fan: { at: [0.715, -0.2, 0.07], length: 0.2, spread: 0.6, drop: 0.32 },
  folded: [[-0.36, 0.665, 20, 0.008, 0.02, 0.02], [-0.27, 0.7, 20, 0.022, 0.05, 0.045], [-0.12, 0.755, 18, 0.034, 0.078, 0.075], [0.03, 0.795, 14, 0.034, 0.078, 0.082], [0.13, 0.815, 10, 0.024, 0.05, 0.055], [0.165, 0.82, 10, 0.006, 0.02, 0.02]],
  legs: { x: 0.05, hip: [0.7, 0.0], knee: [0.38, -0.035], foot: [0, 0.0], radius: 0.0105, toes: 0.1, thigh: 0.075, color: '#cf6a4a', feather: '#e9eae4' },
  wing: { wrist: 0.42, camber: 0.025, fingers: 5, finger: [0.3, 0.036], rows: [[0, 0.06, -0.24, 0], [0.2, 0.09, -0.24, 0.025], [0.42, 0.1, -0.23, 0.03], [0.62, 0.05, -0.23, 0.028], [0.8, -0.02, -0.22, 0.02]] },
};

function wader(p, level, stance) {
  const { body, mantle, cap, tips } = p;
  return bird({
    ...WADER,
    paint: {
      body: ({ s: up, z, y }) => {
        let c = mix(body, mantle, st(0.2, 0.75, up) * st(0.2, 0.08, z) * 0.9);
        c = mix(c, cap, st(0.35, 0.8, -up) * st(0.95, 1.05, y) * st(1.2, 1.12, y) * 0.9); // russet throat stripe
        return c;
      },
      head: ({ s: up, z }) => mix(mix(body, cap, st(0.05, 0.4, up)), '#f2a93b', st(0.3, 0.315, z)),
      folded: ({ s: up, z }) => mix(mix(mantle, '#93a8bd', st(0.1, 0.9, up) * 0.6), tips, st(-0.18, -0.3, z)),
      wing: (o, c) => mix(mix('#93a8bd', mantle, c < 0.2 ? 0.55 : 0.1), tips, Math.max(st(0.5, 0.95, c) * st(0.1, 0.4, o), st(0.86, 1, o))),
      finger: () => color(tips),
      tail: (e, t) => mix(mantle, body, st(0.4, 1, t) * 0.8),
    },
    extras: (lv) => (lv < 2 ? [[horn([[0, 1.28, 0.215], [0, 1.268, 0.12], [0, 1.225, 0.045]], (t) => lerp(0.013, 0.002, t), () => cap, 4), 'head']] : []), // crest plume
  }, level, stance);
}

const GROUNDBIRD = {
  shoulder: [0.062, 0.165, 0.05], foldedX: 0.07, neck: [[0.185, 0.085], [0.225, 0.115]], neckFrom: 0.06, neckSoft: 0.5, skull: [0.255, 0.118], tail: [0.135, -0.12],
  eye: [0.0225, 0.265, 0.138, [0.006, 0.0085, 0.0085]],
  body: [
    [-0.15, 0.125, 6, 0.015, 0.015, 0.015], [-0.125, 0.13, 8, 0.045, 0.035, 0.042], [-0.065, 0.138, 10, 0.079, 0.062, 0.076], [0.005, 0.145, 14, 0.088, 0.07, 0.088], [0.065, 0.165, 28, 0.073, 0.06, 0.078],
    [0.1, 0.2, 52, 0.045, 0.045, 0.054], [0.115, 0.235, 60, 0.034, 0.034, 0.036], [0.12, 0.25, 50, 0.028, 0.028, 0.03],
  ],
  head: [[0.078, 0.262, 0, 0.01, 0.01, 0.01], [0.088, 0.262, 0, 0.026, 0.024, 0.025], [0.12, 0.26, -4, 0.032, 0.031, 0.031], [0.15, 0.252, -10, 0.022, 0.021, 0.022], [0.162, 0.249, -10, 0.012, 0.012, 0.012]],
  beak: { path: [[0, 0.252, 0.155], [0, 0.246, 0.178], [0, 0.234, 0.19]], radius: (t) => lerp(0.011, 0.003, t), color: () => '#c9563c' },
  fan: { at: [0.13, -0.125, 0.05], length: 0.085, spread: 1.0, drop: 0.35 },
  folded: [[-0.145, 0.125, 10, 0.004, 0.01, 0.01], [-0.105, 0.135, 12, 0.014, 0.03, 0.03], [-0.03, 0.152, 14, 0.025, 0.05, 0.05], [0.04, 0.17, 18, 0.022, 0.042, 0.045], [0.075, 0.178, 18, 0.006, 0.015, 0.015]],
  legs: { x: 0.032, hip: [0.085, 0.0], knee: [0.05, -0.008], foot: [0, 0.004], radius: 0.0062, toes: 0.036, color: '#c9563c', feather: '#caa67a' },
  wing: { wrist: 0.12, camber: 0.014, fingers: 4, finger: [0.075, 0.016], rows: [[0, 0.03, -0.09, 0], [0.06, 0.045, -0.1, 0.006], [0.12, 0.045, -0.105, 0.008], [0.175, 0.015, -0.1, 0.004]] },
};

function groundbird(p, level, stance) {
  const { back, breast, belly, tail, stripe } = p;
  return bird({
    ...GROUNDBIRD,
    paint: {
      body: ({ s: up, z, i }) => {
        let c = mix(breast, back, st(-0.1, 0.5, up) * st(0.1, 0.02, z));
        c = mix(c, stripe, (i % 2) * 0.55 * st(-0.65, -0.2, up) * st(0.35, 0.0, up) * st(0.05, -0.02, z)); // barred flanks
        return mix(c, belly, st(0.55, 0.95, -up) * st(0.1, 0.0, z));
      },
      head: ({ s: up, z }) => mix(mix(stripe, tail, st(0.35, 0.65, up)), '#2f2320', st(0.3, 0.0, up) * st(-0.4, -0.05, up) * st(0.095, 0.14, z) * 0.9),
      folded: ({ s: up, t }) => mix(mix(back, stripe, (Math.round(t * 4) % 2) * 0.35), '#6b4b36', st(0.35, 0.1, t)),
      wing: (o, c) => mix(mix(back, stripe, c > 0.2 && c < 0.5 ? 0.45 : 0), '#6b4b36', st(0.5, 1, c)),
      finger: () => color('#5b4030'),
      tail: (e, t) => mix(tail, '#3a2620', st(0.8, 1, t) * 0.7),
    },
    extras: (lv) => (lv < 2 ? [[horn([[0, 0.283, 0.118], [0, 0.312, 0.112], [0, 0.335, 0.124], [0, 0.338, 0.148]], (t) => [0.0035, 0.0055, 0.0085, 0.004][Math.round(t * 3)], () => '#2f2320', 4), 'head']] : []),
  }, level, stance);
}

const SOARER = {
  shoulder: [0.1, 0.05, 0.12], neck: [[0.02, 0.28], [0.02, 0.36]], neckFrom: 0.2, neckSoft: 0.6, skull: [0.02, 0.4], tail: [0.0, -0.3],
  eye: [0.043, 0.04, 0.455, [0.008, 0.011, 0.012]],
  body: [
    [-0.42, 0.01, 0, 0.03, 0.03, 0.03], [-0.34, 0.01, 0, 0.07, 0.055, 0.06], [-0.18, 0.005, 0, 0.12, 0.09, 0.11], [0.0, 0.0, 0, 0.145, 0.105, 0.135], [0.16, 0.005, 0, 0.13, 0.1, 0.12], [0.28, 0.015, 0, 0.09, 0.08, 0.085], [0.37, 0.022, 0, 0.068, 0.062, 0.062], [0.43, 0.025, -4, 0.06, 0.055, 0.052], [0.48, 0.018, -10, 0.04, 0.037, 0.036], [0.505, 0.012, -10, 0.015, 0.015, 0.015],
  ],
  beak: { path: [[0, 0.015, 0.49], [0, 0.008, 0.545], [0, -0.03, 0.57]], radius: (t) => lerp(0.026, 0.005, t), color: (t) => mix('#f0b23e', '#3a2f2c', st(0.4, 1, t)) },
  fan: { at: [0.005, -0.36, 0.1], length: 0.36, spread: 0.85, drop: 0.02, fork: -0.12 },
  wing: { wrist: 0.72, camber: 0.05, fingers: 6, finger: [0.5, 0.045], rows: [[0, 0.1, -0.3, 0], [0.25, 0.15, -0.34, 0.03], [0.5, 0.2, -0.36, 0.05], [0.75, 0.21, -0.34, 0.06], [0.98, 0.16, -0.3, 0.06], [1.18, 0.09, -0.25, 0.055]] },
};

function soarer(p, level, stance = 'fly') {
  const { body, wingColor, gold, pale, tips } = p;
  return bird({
    ...SOARER,
    paint: {
      body: ({ s: up, z }) => mix(mix(body, wingColor, st(0.2, 0.9, -up) * 0.4), gold, st(0.24, 0.4, z)),
      wing: (o, c) => mix(mix(mix(wingColor, gold, c < 0.1 ? 0.35 : 0), body, st(0.3, 0.65, c)), pale, st(0.55, 0.72, o) * st(0.98, 0.86, o) * st(0.2, 0.4, c)),
      finger: () => color(tips),
      tail: (e, t) => (t < 0.3 ? color(body) : t < 0.8 ? color(pale) : color(tips)),
    },
  }, level, 'fly');
}

const SONGBIRD = {
  shoulder: [0.03, 0.085, 0.025], foldedX: 0.033, neck: [[0.095, 0.045], [0.112, 0.055]], neckFrom: 0.03, neckSoft: 0.6, skull: [0.12, 0.06], tail: [0.065, -0.06],
  eye: [0.0165, 0.126, 0.075, [0.005, 0.0065, 0.0065]],
  body: [[-0.075, 0.062, 8, 0.008, 0.008, 0.008], [-0.05, 0.066, 12, 0.026, 0.021, 0.025], [-0.01, 0.074, 18, 0.04, 0.032, 0.038], [0.028, 0.088, 32, 0.036, 0.031, 0.037], [0.048, 0.106, 55, 0.028, 0.026, 0.03], [0.055, 0.118, 50, 0.022, 0.02, 0.022]],
  head: [[0.03, 0.124, 0, 0.007, 0.007, 0.007], [0.038, 0.124, 0, 0.021, 0.02, 0.02], [0.06, 0.122, -4, 0.026, 0.026, 0.025], [0.08, 0.116, -10, 0.017, 0.016, 0.017], [0.088, 0.113, -10, 0.008, 0.008, 0.008]],
  beak: { path: [[0, 0.114, 0.083], [0, 0.108, 0.108]], radius: (t) => lerp(0.0075, 0.001, t), color: () => '#4a3b36' },
  fan: { at: [0.063, -0.055, 0.02], length: 0.075, spread: 0.55, drop: 0.12, fork: 0.12 },
  folded: [[-0.085, 0.062, 8, 0.002, 0.006, 0.006], [-0.055, 0.069, 12, 0.007, 0.014, 0.014], [-0.01, 0.08, 16, 0.013, 0.024, 0.024], [0.03, 0.09, 20, 0.008, 0.014, 0.016]],
  legs: { x: 0.013, hip: [0.042, 0.0], knee: [0.024, -0.008], foot: [0, 0.0], radius: 0.0026, toes: 0.018, color: '#5d4a42', feather: '#ffffff' },
  wing: { wrist: 0.06, camber: 0.006, fingers: 0, rows: [[0, 0.014, -0.045, 0], [0.035, 0.022, -0.05, 0.003], [0.075, 0.02, -0.048, 0.003], [0.11, -0.004, -0.045, 0.001], [0.14, -0.04, -0.055, -0.002]] },
};

function songbird(p, level, stance) {
  const { body, belly, wingColor, bar } = p;
  return bird({
    ...SONGBIRD,
    paint: {
      body: ({ s: up }) => mix(body, belly, st(0.0, 0.6, -up)),
      head: ({ s: up }) => mix(mix(body, belly, st(0.35, 0.8, -up)), body, 0.2),
      folded: ({ t }) => mix(mix(wingColor, body, st(0.45, 0.9, t)), bar, st(0.45, 0.55, t) * st(0.75, 0.65, t)),
      wing: (o, c) => mix(mix(body, wingColor, st(0.15, 0.6, c)), bar, st(0.25, 0.3, c) * st(0.62, 0.5, c) * st(0.8, 0.4, o) * 0.9),
      finger: () => color(wingColor),
      tail: (e, t) => mix(wingColor, bar, st(0.6, 1, e) * 0.7),
    },
  }, level, stance);
}

// ----------------------------------------------------------------- small life
//
// Butterfly, dragonfly, fish and the ring on the water share one geometry and one draw: each kind hangs on a bone
// scaled by its own channel. Channels: 0 butterfly, 1 dragonfly, 2 fish, 3 ring (sizes 0 / 1), 4 wings up (both
// insects), 5 fish front bend, 6 fish tail bend, 7 inner edge of the ring (0 = full disc .. 1 = nothing left).

const smallRig = makeRig({
  butterfly: { axis: 'scale', channel: 0 },
  dragonfly: { axis: 'scale', channel: 1 },
  fish: { axis: 'scale', channel: 2 },
  ring: { axis: 'scale', channel: 3 },
  flyWingL: { parent: 'butterfly', axis: 'z', channel: 4 },
  flyWingR: { parent: 'butterfly', axis: 'z', channel: 4, gain: -1 },
  dragonL: { parent: 'dragonfly', pivot: [0, 0.01, 0.04], axis: 'z', channel: 4 },
  dragonR: { parent: 'dragonfly', pivot: [0, 0.01, 0.04], axis: 'z', channel: 4, gain: -1 },
  fishBack: { parent: 'fish', pivot: [0, 0, 0.04], axis: 'y', channel: 5 },
  fishTail: { parent: 'fishBack', pivot: [0, 0, -0.14], axis: 'y', channel: 6 },
  ringInner: { parent: 'ring', axis: 'scale', channel: 7 },
});

function butterflyMesh(p, level = 0) {
  const parts = [], edge = '#33262b';
  for (const [bone, x] of [['flyWingL', 1], ['flyWingR', -1]]) {
    // Fore wing and hind wing; the light middle takes the tint, the dark rim stays dark.
    const fore = [[[0.004, 0.012], [0.05, 0.062], [0.092, 0.078]], [[0.004, 0.0], [0.052, 0.025], [0.1, 0.05]], [[0.004, -0.008], [0.045, -0.008], [0.082, 0.0]]];
    const hind = [[[0.004, -0.002], [0.042, -0.012], [0.07, -0.02]], [[0.004, -0.012], [0.034, -0.038], [0.055, -0.056]], [[0.004, -0.018], [0.014, -0.045], [0.022, -0.074]]];
    const cut = (g) => (level ? [g[0], g[2]].map((r) => [r[0], r[2]]) : g);
    for (const [g, k] of [[fore, 0], [hind, 1]]) {
      const G = cut(g), last = G[0].length - 1;
      parts.push(onBone(smallRig, sheet(G.map((r) => r.map(([a, z]) => [x * a, 0.002 * k, z])), (i, j) => (j === last ? mix(edge, p.wing, level ? 0.45 : i === 1 ? 0.35 : 0.05) : j === 0 ? mix(p.wing, edge, 0.3) : color(p.wing))), bone));
    }
  }
  parts.push(onBone(smallRig, horn([[0, 0, 0.035], [0, 0.002, 0.012], [0, 0, -0.045]], (t) => [0.0045, 0.0065, 0.002][Math.round(t * 2)], () => edge, 3), 'butterfly'));
  return merge(parts).material(PELT);
}

function dragonflyMesh(p, level = 0) {
  const parts = [onBone(smallRig, horn([[0, 0, 0.075], [0, 0.002, 0.045], [0, 0, 0.0], [0, -0.004, -0.13]], (t) => [0.012, 0.0125, 0.007, 0.0045][Math.round(t * 3)], (t) => (t < 0.2 ? color(p.eye) : mix(p.body, '#1c3440', st(0.85, 1, t))), level ? 3 : 5), 'dragonfly')];
  for (const [bone, x] of [['dragonL', 1], ['dragonR', -1]]) {
    for (const [z, a] of [[0.045, 0.12], [0.022, -0.22]]) {
      const tip = [x * 0.125 * Math.cos(a), 0.012, z + 0.125 * Math.sin(a)];
      parts.push(onBone(smallRig, sheet([[[0, 0.01, z + 0.004], [0, 0.01, z - 0.008]], [[tip[0] * 0.75, 0.012, lerp(z, tip[2], 0.75) + 0.012], [tip[0] * 0.75, 0.012, lerp(z, tip[2], 0.75) - 0.016]], [[tip[0], 0.012, tip[2] + 0.004], [tip[0], 0.012, tip[2] - 0.006]]], (i) => mix(p.wing, '#35505c', i === 2 ? 0.5 : 0)), bone));
    }
  }
  return merge(parts).material(PELT);
}

function fishMesh(p, level = 0) {
  const n = level ? 4 : 6;
  const bone = (q) => (q.z < -0.14 ? ['fishTail', st(-0.14, -0.2, q.z)] : ['fishBack', st(0.08, -0.14, q.z)]);
  const paint = ({ s: up }) => mix(mix(p.side, p.back, st(-0.1, 0.5, up)), p.belly, st(0.3, 0.8, -up));
  const parts = [
    hull([[-0.2, 0, 0, 0.007, 0.014], [-0.12, 0, 0, 0.018, 0.034], [0.0, 0, 0, 0.032, 0.055], [0.1, 0, 0, 0.032, 0.05], [0.17, 0, 0, 0.018, 0.026], [0.195, 0, 0, 0.004, 0.006]], paint, { sides: n }),
    sheet([[[0, 0.012, -0.19], [0, -0.012, -0.19]], [[0.034, 0.066, -0.285], [-0.034, -0.066, -0.285]]], (i) => (i ? color(p.fin) : color(p.back)), [1, 0, 0]),
    sheet([[[0, 0.048, 0.04], [0, 0.085, -0.02]], [[0, 0.036, -0.08], [0, 0.055, -0.1]]], () => color(p.fin), [1, 0, 0]),
  ];
  // Side fins read in the silhouette from above.
  for (const x of [1, -1]) parts.push(sheet([[[x * 0.025, -0.01, 0.09], [x * 0.025, -0.01, 0.05]], [[x * 0.085, -0.02, 0.035], [x * 0.07, -0.02, 0.005]]], () => color(p.fin)));
  return onBone(smallRig, merge(parts), bone).material(PELT);
}

/** Flat ring on the water, 1 m radius: opaque pale strokes of uneven width, thinned by the rig as it spreads. */
function ringMesh(sides = 20) {
  const rows = Array.from({ length: sides + 1 }, (_, i) => {
    const a = (i / sides) * Math.PI * 2, w = 1 - 0.035 * (1 + Math.sin(a * 3 + 1));
    return [[Math.sin(a), 0, Math.cos(a)], [Math.sin(a) * w, 0, Math.cos(a) * w]];
  });
  const m = sheet(rows, () => color('#ffffff'));
  for (const v of m.verts()) { const inner = v.p.length() < 0.9999; v.g = { bone: smallRig.index[inner ? 'ringInner' : 'ring'] + 1, bw: 1 }; }
  return m.material(PELT);
}

// ------------------------------------------------------------------- registry

const MODELS = {
  'animal.grazer': [grazer, { coat: '#d0924f', back: '#96592f', belly: '#f6ead0', flank: '#5c3827', mane: '#4a2f26', hornColor: ['#3a2d2a', '#8b7763'] }],
  'animal.hopper': [hopper, { coat: '#c79a68', back: '#8d6546', belly: '#fbf0dc', tip: '#3b2a26' }],
  'animal.prowler': [prowler, { coat: '#d9773a', mantle: '#8a4a3a', belly: '#fff0dc', sock: '#3a2a30' }],
  'animal.wader': [wader, { body: '#f4f3ec', mantle: '#6f87a3', cap: '#b2543a', tips: '#33405a' }],
  'animal.groundbird': [groundbird, { back: '#a87a4d', breast: '#8a93a3', belly: '#f0e2c6', tail: '#a5512f', stripe: '#f6e7c8' }],
  'animal.soarer': [soarer, { body: '#4a342b', wingColor: '#8a5f3d', gold: '#e0ad62', pale: '#f0dcb4', tips: '#2c2226' }],
  'animal.songbird': [songbird, { body: '#ffffff', belly: '#fff6e0', wingColor: '#5a5562', bar: '#fffdf4' }],
};

/** { mesh, rig } of an animated animal at level 0..2: folded and spread wings together, bones on every vertex. */
export function animalModel(name, level = 0, params = {}) {
  const def = MODELS[name];
  if (!def) throw new Error(`animalModel: unknown animal "${name}" (known: ${Object.keys(MODELS).join(', ')})`);
  return def[0]({ ...def[1], ...params }, level, null);
}

/** { mesh, rig } of the shared small life geometry (butterfly, dragonfly, fish, ring). */
export function smallLifeModel(level = 0) {
  const p = SMALL;
  return { mesh: merge(butterflyMesh(p['animal.butterfly'], level), dragonflyMesh(p['animal.dragonfly'], level), fishMesh(p['animal.fish'], level), ringMesh(level ? 12 : 20)), rig: smallRig };
}

/** Bends a model into a pose (16 channel values) in plain JavaScript: still animals, tests. */
export function poseMesh({ mesh, rig }, pose) {
  for (const v of mesh.verts()) {
    if (!v.g) continue;
    const p = rigPoint(rig, [v.p.x, v.p.y, v.p.z], v.g.bone - 1, v.g.bw, pose);
    v.p.set(p[0], p[1], p[2]);
    v.n = null;
  }
  return mesh;
}

const SMALL = {
  'animal.butterfly': { wing: '#ffffff' },
  'animal.dragonfly': { body: '#3fa7b8', eye: '#8a3b2c', wing: '#cfeaf0' },
  'animal.fish': { back: '#5c7f8c', side: '#b9d3d2', belly: '#fff3df', fin: '#e08a4f' },
};

// Still poses of the placed models.
const POSES = {
  grazer: { stand: {}, graze: { 0: -0.16, 1: 0.12, 8: 1.75, 10: -0.35 }, look: { 9: 0.7 } },
  hopper: { stand: {}, graze: { 8: 0.7, 13: 0.9 } },
  prowler: { stand: {}, sniff: { 8: 0.75, 10: 0.1 } },
};

const quadAsset = (build, short, description, params, radius, extra = {}) => defineAsset(`animal.${short}`, {
  description, params: { ...params, pose: 'stand', ...extra }, radius, drawDistance: 260, lodDistance: 45,
  lod: { levels: [1, 2].map((l) => (poly, p) => still(build, p, l, short)) },
  build: (p) => still(build, p, 0, short),
});

function still(build, p, level, short) {
  const pose = [...QUAD_REST];
  for (const [c, v] of Object.entries(POSES[short][p.pose] ?? {})) pose[c] = v;
  if (p.young) { pose[12] = 0; pose[15] = 1.22; }
  const m = poseMesh(build(p, level), pose);
  return p.young ? m.scale(0.6, 0.62, 0.55) : m;
}

quadAsset(grazer, 'grazer', 'Tawny grazing herd animal (1.1 m at the shoulder) with swept-back horns, cream ruff and dark flank band. pose: stand | graze | look; young: true for a hornless calf.', MODELS['animal.grazer'][1], 0.6, { young: false });
quadAsset(hopper, 'hopper', 'Hare-like hopper with long dark-tipped ears and strong hind legs (0.7 m to the ears). pose: stand | graze.', MODELS['animal.hopper'][1], 0.25);
quadAsset(prowler, 'prowler', 'Fox-like prowler: russet coat, dark stockings, cheek ruffs and a big pale-tipped brush. pose: stand | sniff.', MODELS['animal.prowler'][1], 0.35);

const birdAsset = (build, short, description, stance, radius) => defineAsset(`animal.${short}`, {
  description, params: { ...MODELS[`animal.${short}`][1], pose: stance }, radius, drawDistance: 260, lodDistance: 45,
  lod: { levels: [1, 2].map((l) => (poly, p) => still2(build, p, l)) },
  build: (p) => still2(build, p, 0),
});
/** Birds: pose 'stand' has folded wings, 'fly' spread ones (legs trailing). */
function still2(build, p, level) {
  const pose = [...BIRD_REST];
  if (p.pose === 'fly') { pose[2] = 1; pose[0] = 0.25; pose[1] = -0.1; pose[3] = pose[4] = 1.35; pose[7] = 0.5; pose[8] = 0.6; pose[10] = -0.9; }
  const model = build(p, level, p.pose === 'fly' ? 'fly' : 'stand');
  return build === soarer ? model.mesh.rotate('z', 0).translate(0, 1.2, 0) : poseMesh(model, pose);
}
birdAsset(wader, 'wader', 'Long-legged wading bird (1.3 m): white with a slate mantle, russet cap and throat stripe. pose: stand | fly.', 'stand', 0.3);
birdAsset(groundbird, 'groundbird', 'Plump ground bird with barred flanks, slate breast and a small topknot (0.33 m). pose: stand | fly.', 'stand', 0.15);
birdAsset(soarer, 'soarer', 'Big soaring bird of the cliffs, 3 m wingspan, golden head, pale wing windows and fingered tips (floats 1.2 m up).', 'fly', 1);
birdAsset(songbird, 'songbird', 'Small songbird, light plumage meant to be tinted by body (0.15 m). pose: stand | fly.', 'stand', 0.08);

const smallAsset = (short, description, build) => defineAsset(`animal.${short}`, {
  description, params: SMALL[`animal.${short}`], radius: 0.1, lod: false, drawDistance: 60, build: (p) => build(p),
});
smallAsset('butterfly', 'Butterfly, 0.2 m, wings flat; wing colour is a param.', (p) => butterflyMesh(p).translate(0, 0.02, 0));
smallAsset('dragonfly', 'Dragonfly, 0.2 m long with four clear wings.', (p) => dragonflyMesh(p).translate(0, 0.02, 0));
smallAsset('fish', 'Fish, 0.48 m: dark back, pale side, orange fins (lies on y = 0.1).', (p) => fishMesh(p).translate(0, 0.1, 0));
