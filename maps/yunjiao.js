// Yunjiao: a mountain valley, 512 m square. A half-timbered temple yard in the north looks over pine slopes, a stream
// that falls in steps from a reservoir, a small modern town, tea hills, a bamboo grove, a meadow and an old quarry.
// All graded lines, lots and spots come from src/game/data/places.js; houses and street furniture from town.* assets.
import { PolyMesh, Vert, icoSphere, rng, spline, Noise, clamp, lerp, smoothstep } from '../src/modeler/index.js';
import { Color, Vector3 } from 'three';
import { defineAsset, hasAsset } from '../src/assets/index.js';
import { Kit, STONE as LAID, PLASTER, mix, mul } from '../src/assets/village-kit.js';
import {
  BRIDGE, BUILDINGS, BUS_STOP, COURT, FORDS, HALL, LAKES, MARKERS, OLD_LANE, PAVILIONS, PEOPLE, PLAYABLE, RIVER, ROAD, ROAD_BRIDGE,
  SIZE, SPOTS, SQUARE, STEPS, TEA_ROAD, TRAILS, inTown, lineDistance, regionAt,
} from '../src/game/data/places.js';

export const config = { size: SIZE, seed: 11 };

// ------------------------------------------------------------------ models of this map

const kit = (name, { build, settle = true, ...def }) => {
  if (hasAsset(name)) return;
  const make = (p, r, level) => { const k = new Kit(r, level); build(k, p, r); return k.done(); };
  defineAsset(name, { settle, ...def, lod: { levels: [1, 2].map((level) => (_, p, __, ctx) => make(p, rng(`${name}:${ctx.seed}`), level)) }, build: (p, r) => make(p, r, 0) });
};
const SLAB = ['#cfc5b0', '#ddd3bd', '#c2b8a4', '#d6c8aa'], CEMENT = '#d5cebe';

kit('stone.tread', {
  description: 'One worn stone step, 2.3 m wide, across the way (its top 6 cm above the ground).', settle: false, radius: 1.1,
  build(k, p, r) {
    let x = -1.15;
    for (let i = 0, n = r.int(2, 3); i < n; i++) { // laid from two or three blocks
      const w = i === n - 1 ? 1.15 - x : (2.3 / n) * r.range(0.8, 1.2);
      const c = mix(r.pick(SLAB), '#93a566', r() < 0.4 ? r.range(0.15, 0.45) : 0);
      k.box(LAID, [x + w / 2, -0.06 + r.range(-0.015, 0.015), r.range(-0.03, 0.03)], [w - 0.025, 0.24, 0.44], c, { jitter: 0.014, top: 0.965, faces: 'xXYzZ', tone: [1.06, 0.7] });
      x += w;
    }
  },
});

kit('stone.flags', {
  description: 'Patch of worn paving, 4 x 4 m, nearly flush with the ground.', settle: false, radius: 2,
  build(k, p, r) {
    for (let z = -2; z < 1.95;) {
      const d = Math.min(2 - z, r.range(0.7, 1.05));
      for (let x = -2; x < 1.95;) {
        let w = r.range(0.8, 1.5);
        if (x + w > 1.6) w = 2 - x;
        k.box(LAID, [x + w / 2, -0.03 + r.range(-0.012, 0.012), z + d / 2], [w - 0.035, 0.1, d - 0.035], mix(r.pick(SLAB), '#a9b07a', r() < 0.25 ? 0.3 : 0), { jitter: 0.012, faces: 'xXYzZ', vary: 0.05 });
        x += w;
      }
      z += d;
    }
  },
});

kit('gate.tunnel', {
  description: 'Mouth of a road tunnel (opening 8 m wide, 5.8 m high) facing +Z, its face at z = 0: laid stone, a concrete ring, dark after a few metres.', radius: 7,
  build(k) {
    const N = k.pick(14, 10, 6), R = 4, foot = 1.8, W = 8.5, H = 9.5, ring = [], outer = [], wide = [];
    for (let i = 0; i <= N; i++) {
      const a = Math.PI * (1 - i / N), c = Math.cos(a), s = Math.sin(a);
      ring.push([c * R, foot + s * R]); outer.push([c * (R + 0.75), foot + s * (R + 0.75)]);
      const m = Math.max(Math.abs(c) / W, s / (H - foot)); wide.push([c / m, foot + s / m]);
    }
    const strip = (desc, a, b, za, zb, ca, cb) => {
      const legs = (l) => [[l[0][0], -0.6], ...l, [l[l.length - 1][0], -0.6]], A = legs(a), B = legs(b);
      for (let i = 0; i < A.length - 1; i++) k.face(desc, [[...A[i], za], [...A[i + 1], za], [...B[i + 1], zb], [...B[i], zb]].reverse(), [ca, ca, cb, cb].reverse());
    };
    strip(PLASTER, ring, outer, 0.35, 0.35, mul(CEMENT, 1.05), mul(CEMENT, 1.02));
    strip(PLASTER, outer, outer, 0.35, 0, mul(CEMENT, 0.8), mul(CEMENT, 0.7));
    strip(LAID, outer, wide, 0, 0, mul('#b7a88c', 0.95), mul('#c9bb9d', 1));
    strip(PLASTER, ring.map((q) => q), ring, -5, 0.35, mul('#4a463f', 0.35), mul(CEMENT, 0.62));
    k.face(PLASTER, [[-R, -0.6, -5], [R, -0.6, -5], ...[...ring].reverse().map(([x, y]) => [x, y, -5])], mul('#2c2f33', 0.5));
    k.box(LAID, [0, H + 0.2, -0.1], [W * 2 + 0.8, 0.6, 1.5], '#d9ccb0', { faces: 'xXYzZy' });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.box(LAID, [s * (W + 1.1 + i * 2.1), 3.3 - i * 1.5, 0.5 + i * 0.9], [2.4, 8.2 - i * 2.4, 1], mix('#c2b395', '#9aa56c', i * 0.15), { faces: 'xXYZz', vary: 0.03 });
    for (const x of [-1, 1]) k.box({ ...PLASTER, glow: 'night' }, [x * 3.0, 4.6, -1.2], [0.7, 0.14, 0.3], '#fff2cf', { faces: 'xXyYzZ' });
  },
});

kit('gate.weir', {
  description: 'Sluice of the reservoir, across the outflow (X): two concrete walls with a 6.6 m gap, a walkway with rails and two hand wheels above the water.', radius: 3,
  build(k) {
    for (const s of [-1, 1]) {
      k.box(PLASTER, [s * 6.4, -0.9, 0], [6.2, 4.6, 1.1], CEMENT, { faces: 'xXYzZ' });
      k.box(PLASTER, [s * 3.6, -0.4, 0], [0.8, 5.9, 1.9], mul(CEMENT, 1.05), { faces: 'xXYzZ' });
      k.box(PLASTER, [s * 6.6, 1.5, 0], [6.6, 0.24, 1.5], mul(CEMENT, 1.08), { faces: 'xXyYzZ' });
      if (k.level < 2) k.turn(PLASTER, [[0.05, 2.7], [0.05, 3.4]], 5, '#8a9396', { cap: true });
    }
    k.box(PLASTER, [0, 2.6, 0], [8.6, 0.22, 1.5], mul(CEMENT, 1.08), { faces: 'xXyYzZ' });
    const rail = '#3f8f97';
    for (const z of [-0.68, 0.68]) for (const [x0, x1, y] of [[-4.2, 4.2, 2.7], [-9.8, -4.3, 1.6], [4.3, 9.8, 1.6]]) {
      for (const h of k.pick([0.5, 1.0], [1.0], [1.0])) k.box(PLASTER, [(x0 + x1) / 2, y + h, z], [x1 - x0, 0.07, 0.07], rail, { faces: 'yYzZ' });
      for (let i = 0, n = k.pick(5, 3, 2); i < n; i++) k.box(PLASTER, [lerp(x0, x1, i / (n - 1)), y + 0.5, z], [0.09, 1.05, 0.09], rail, { faces: 'xXzZ' });
    }
    for (const x of [-1.5, 1.5]) { // hand wheels over the gates
      k.box(PLASTER, [x, 3.15, 0], [0.16, 0.9, 0.16], '#59666b', { faces: 'xXzZ' });
      k.at([x, 3.6, 0], { rx: 0.35 }, () => k.turn(PLASTER, [[0.42, -0.04], [0.48, 0], [0.42, 0.04], [0.34, 0]], k.pick(12, 8, 5), '#e2653c', { cap: false }));
      k.box(PLASTER, [x, 0.4, 0], [2.7, 4.2, 0.18], '#6f8f8d', { faces: 'yzZY' });
    }
  },
});

if (!hasAsset('rock.egg')) defineAsset('rock.egg', {
  description: 'Smooth silver-grey stone egg (~1.2 m high), speckled, standing a little askew.', radius: 0.5, params: {},
  build(p, r) {
    const m = icoSphere({ radius: 0.5, subdivisions: 2 }), nz = new Noise(r.int(1, 9999)), a = r() * 6.28, lean = r.range(0.1, 0.35);
    m.warp((q) => { const k = 1 - 0.22 * q.y; q.x *= k; q.z *= k; q.y = q.y * 1.28 + 0.54; });
    m.warp((q) => { q.x += Math.cos(a) * lean * q.y * 0.5; q.z += Math.sin(a) * lean * q.y * 0.5; });
    const lo = new Color('#8e9398'), hi = new Color('#dfe2e0'), dot = new Color('#6b7278');
    m.colorBy((q) => { const c = lo.clone().lerp(hi, clamp(q.y * 0.75 + nz.noise3(q.x * 3, q.y * 3, q.z * 3) * 0.25)); return nz.noise3(q.x * 9, q.y * 9, q.z * 9) > 0.42 ? c.lerp(dot, 0.55) : c; });
    return m.shadeSmooth().material({ color: '#ffffff', detail: 'none', specular: 0.25, gloss: 30, rim: 1 });
  },
});

// ------------------------------------------------------------------ the ground

/** Heights that no line gives: [x, z, height, strength]. Together with the lines they span the valley. */
const RELIEF = [
  // north: the temple hill and the ridge behind it, falling off to the west and the east
  [-95, -238, 76, 3], [-160, -205, 66, 3], [-205, -150, 58, 3], [-40, -215, 62, 2], [30, -205, 50, 3], [95, -205, 48, 3], [150, -215, 47, 2],
  [-150, -150, 47, 1], [-20, -165, 33, 2], [60, -160, 33, 2], [112, -168, 36, 1],
  // west: a wide meadow floor with a low swell
  [-215, -80, 38, 2], [-222, -20, 24, 1], [-222, 30, 17, 1], [-165, 25, 12.5, 1], [-180, 100, 12.2, 2], [-228, 110, 19, 1], [-225, 175, 17, 1], [-165, -10, 14, 1], [-120, -45, 14, 1],
  [-60, -20, 13, 1], [-85, 0, 12.6, 1],
  // south: bamboo saddle and tea hills
  [-20, 100, 15, 1], [-70, 105, 13.5, 2], [-60, 222, 33, 2], [-110, 215, 20, 2], [0, 225, 40, 2], [60, 232, 47, 2], [100, 225, 48, 2], [10, 160, 27, 1], [85, 140, 29, 1],
  [70, 105, 20, 1], [120, 110, 25, 1], [110, 70, 17.5, 1], [-60, 80, 13, 1], [40, 80, 14.5, 1],
  // east: quarry floor, the shoulder above the hall, the reservoir basin
  [198, 146, 39.5, 3], [150, 215, 50, 2], [225, 100, 46, 2], [225, 40, 37, 2], [185, 55, 27, 1], [200, -60, 32, 2], [226, -110, 40, 2], [180, -100, 28, 1], [150, 5, 18, 1],
];
/**
 * The first look: from the temple gate over the roofs to the silos. Highest top (m) that anything may have at a place without
 * hiding the town from the camera behind the hero there; Infinity beside the view.
 */
const GATE = { x: SPOTS.start.x - 1.6, y: 59.7, z: SPOTS.start.z - 2.6 };
export function sightTop(x, z) {
  const dx = x - GATE.x, dz = z - GATE.z, a = Math.atan2(dx, dz), d = Math.hypot(dx, dz);
  if (a < -0.16 || a > 1.02 || z > -36) return Infinity;
  return GATE.y - (GATE.y - 14.5) * (d / ((-32 - GATE.z) / Math.cos(a)));
}

/** Mountains at the edge of the map, by the angle of the place (0 = east, quarter turns clockwise): metres above the ground there. */
const RIM = [[0, 26], [0.6, 24], [1.2, 24], [1.75, 26], [2.1, 18], [2.4, 14], [2.75, 24], [3.14, 22], [3.6, 26], [4.2, 30], [4.7, 26], [5.2, 24], [5.7, 24], [6.2832, 26]];

const lotOf = (x, z, w, d, y, rotation = 0) => { const turned = Math.abs(Math.sin(rotation)) > 0.7; return { x, z, hw: (turned ? d : w) / 2, hd: (turned ? w : d) / 2, y }; };
const LOTS = [
  ...BUILDINGS.map((b) => lotOf(b.x, b.z, b.w + (b.id === 'temple' ? 8 : 1.6), b.d + (b.id === 'temple' ? 6 : 1.6), b.y, b.rotation)),
  lotOf(SQUARE.x, SQUARE.z, SQUARE.w, SQUARE.d, SQUARE.y), lotOf(COURT.x, COURT.z, COURT.w + 2, COURT.d + 2, COURT.y), lotOf(HALL.x, HALL.z - 6, HALL.w, HALL.d + 12, HALL.y),
  lotOf(-95, -193, 26, 21, 58),
  ...PAVILIONS.map((p) => lotOf(p.x, p.z, 7, 7, p.y)),
];
const outside = (l, x, z) => Math.hypot(Math.max(0, Math.abs(x - l.x) - l.hw), Math.max(0, Math.abs(z - l.z) - l.hd));

/** Closest place on a graded line: writes distance and height. */
const _near = { d: 0, h: 0, i: 0, t: 0 };
function near(line, x, z) {
  _near.d = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)), d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
    if (d < _near.d) { _near.d = d; _near.h = a[2] + (b[2] - a[2]) * t; _near.i = i; _near.t = t; }
  }
  return _near;
}

/** Calls fn(k, x, z, distance, height of the line) for the ground cells within `reach` of a line; blocks far from it are skipped. */
function band(t, line, reach, fn) {
  const { res, cell } = t, half = SIZE / 2, B = 16;
  for (let bj = 0; bj < res; bj += B) for (let bi = 0; bi < res; bi += B) {
    if (near(line, (bi + B / 2) * cell - half, (bj + B / 2) * cell - half).d > reach + B * 0.75) continue;
    for (let j = bj; j < Math.min(res, bj + B); j++) for (let i = bi; i < Math.min(res, bi + B); i++) {
      const x = i * cell - half, z = j * cell - half, { d, h } = near(line, x, z);
      if (d < reach) fn(j * res + i, x, z, d, h);
    }
  }
  t.version++;
}

/** The stream as [x, z, water level]: runs of quiet water with falls of two and a half metres. */
function course() {
  const line = spline(RIVER.map(([x, z, h]) => [x, h, z]), RIVER.length * 24).map((p) => [p.x, p.z, p.y]);
  const drop = 2.6;
  let least = Infinity;
  for (const p of line) {
    least = Math.min(least, p[2]);
    const k = (least - 0.4) / drop, f = k - Math.floor(k), stepped = (Math.floor(k) + smoothstep(0.45, 0.55, f)) * drop + 0.4;
    p[2] = lerp(least, stepped, 0.94 * smoothstep(10.2, 13, least) * (1 - smoothstep(26.8, 27.2, least)));
  }
  // Even steps of four metres: map.river() expects them.
  const out = [line[0]];
  for (let i = 1, rest = 4; i < line.length; i++) {
    const [ax, az, ah] = line[i - 1], [bx, bz, bh] = line[i], l = Math.hypot(bx - ax, bz - az);
    let s = rest;
    for (; s <= l; s += 4) out.push([lerp(ax, bx, s / l), lerp(az, bz, s / l), lerp(ah, bh, s / l)]);
    rest = s - l;
  }
  return out;
}

/** [line, half width, slope of the bank below, slope of the cutting above], the most important last. */
const GRADED = [
  ...Object.values(TRAILS).map((l) => [l, 1.5, 0.45, 0.6]), [STEPS, 1.7, 0.5, 0.65], [OLD_LANE, 2, 0.3, 0.3], [TEA_ROAD, 2.4, 0.5, 0.7], [ROAD, 4.4, 0.45, 0.6],
];

function sculpt(map) {
  const t = map.terrain, stream = course(), nz = new Noise(21);
  // --- one smooth surface through all lines, lots and free heights (every segment weighs by distance and length)
  const spans = [];
  const lay = (line, k = 1, lift = 0) => { for (let i = 1; i < line.length; i++) { const [ax, az, ah] = line[i - 1], [bx, bz, bh] = line[i]; spans.push([ax, az, ah + lift, bx - ax, bz - az, bh - ah, k * Math.sqrt(Math.hypot(bx - ax, bz - az)) * 0.4]); } };
  for (const l of [ROAD, TEA_ROAD, OLD_LANE, STEPS, ...Object.values(TRAILS)]) lay(l);
  lay(RIVER, 1.4, 1.2);
  for (const [x, z, h, k] of RELIEF) spans.push([x, z, h, 0, 0, 0, k * 2.2]);
  for (const l of LOTS) spans.push([l.x - l.hw / 2, l.z, l.y, l.hw, 0, 0, 1.4]);
  for (const l of LAKES) spans.push([l.x, l.z, l.level + 1, 0, 0, 0, 5]);
  const base = (x, z) => {
    let s = 0, sum = 0;
    for (const [ax, az, ah, dx, dz, dh, k] of spans) {
      const len2 = dx * dx + dz * dz, u = len2 ? clamp(((x - ax) * dx + (z - az) * dz) / len2) : 0;
      const ex = ax + dx * u - x, ez = az + dz * u - z, q = ex * ex + ez * ez + 60, w = k / (q * Math.sqrt(q));
      s += w; sum += w * (ah + dh * u);
    }
    return sum / s;
  };
  // Every second metre is enough for so smooth a surface.
  const { res, cell, heights } = t, half = SIZE / 2;
  for (let j = 0; j < res; j += 2) for (let i = 0; i < res; i += 2) heights[j * res + i] = base(i * cell - half, j * cell - half);
  for (let j = 0; j < res; j += 2) for (let i = 1; i < res; i += 2) heights[j * res + i] = (heights[j * res + i - 1] + heights[j * res + i + 1]) / 2;
  for (let j = 1; j < res; j += 2) for (let i = 0; i < res; i++) heights[j * res + i] = (heights[(j - 1) * res + i] + heights[(j + 1) * res + i]) / 2;

  // --- swells and hummocks in the wild, the mountains round the edge
  const open = new Float32Array(res * res).fill(1e3); // distance to the nearest line or lot
  for (const [line] of GRADED) band(t, line, 47, (k, x, z, d) => { if (d < open[k]) open[k] = d; });
  for (const l of LOTS) t._each({ rect: [l.x - l.hw - 47, l.z - l.hd - 47, l.x + l.hw + 47, l.z + l.hd + 47] }, (k, x, z) => { open[k] = Math.min(open[k], outside(l, x, z)); });
  t._each(null, (cellId, x, z) => {
    let h = heights[cellId];
    const d = open[cellId];
    const wild = inTown(x, z) ? 0.12 : 1;
    h += wild * (nz.fbm(x / 80, z / 80, 0, { octaves: 2 }) * 9 * smoothstep(6, 46, d) + nz.fbm(x / 26, z / 26, 5, { octaves: 2 }) * 2.1 * smoothstep(3, 16, d));
    const wobble = nz.fbm(x / 55, z / 55, 9, { octaves: 3 }), e = Math.max(Math.abs(x), Math.abs(z)) + wobble * 20;
    const inner = 214 + (x > 150 && z < -140 ? 15 : 0) + (x < -120 && z > 170 ? 10 : 0);
    if (e > inner) {
      const a = (Math.atan2(z, x) + Math.PI * 2) % (Math.PI * 2);
      let i = 1;
      while (RIM[i][0] < a) i++;
      const high = lerp(RIM[i - 1][1], RIM[i][1], (a - RIM[i - 1][0]) / (RIM[i][0] - RIM[i - 1][0])), k = (e - inner) / (half - inner);
      h += high * (0.55 * smoothstep(0, 0.62, k) + 0.45 * smoothstep(0.45, 1.15, k)) * (1 + wobble * 0.5);
    }
    heights[cellId] = h;
  });
  // --- the quarry: a round floor cut into the hill, two benches high on its eastern side
  t.apply((x, z, h) => {
    const dx = x - 198, dz = z - 146, r = Math.hypot(dx, dz) + nz.fbm(x / 14, z / 14, 3, { octaves: 2 }) * 5, side = smoothstep(-0.35, 0.55, (dx * 0.94 - dz * 0.1) / (r + 1));
    const wall = 39.5 + side * (9.5 * smoothstep(23, 26, r) + 9 * smoothstep(33, 36.5, r));
    return lerp(h, r < 24 ? 39.5 + nz.fbm(x / 9, z / 9, 1) * 0.5 : Math.max(wall, side > 0.3 ? h : 0) || h, r < 24 ? 1 : side * (1 - smoothstep(42, 56, r)));
  });
  // --- lines and lots exactly at their heights, with banks that meet the slope
  const bend = (off, k) => off * k + off * off * 0.022; // banks get steeper outwards, so that they always meet the slope
  const grade = (line, w, fill, cut, keep = null) => band(t, line, 40 + w, (k, x, z, d, at) => {
    const off = Math.max(0, d - w), g = clamp(heights[k], at - bend(off, fill), at + bend(off, cut));
    heights[k] = keep ? lerp(heights[k], g, keep(x, z)) : g;
  });
  const level = () => {
    for (const l of LOTS) t._each({ rect: [l.x - l.hw - 40, l.z - l.hd - 40, l.x + l.hw + 40, l.z + l.hd + 40] }, (k, x, z) => { const off = Math.max(0, outside(l, x, z) - 0.4); heights[k] = clamp(heights[k], l.y - bend(off, 0.5), l.y + bend(off, 0.5)); });
  };
  for (const [line, w, fill, cut] of GRADED) grade(line, w, fill, cut);
  level();
  t._each({ rect: [-130, -181, 110, -36] }, (k, x, z) => { heights[k] = Math.min(heights[k], sightTop(x, z) - 1.5); });
  clearings(map, stream);
  // --- water: the stream gets a shelf at its own level, then its bed
  const bank = (x, z) => near(stream, x, z).d;
  band(t, stream, 26, (k, x, z, d, at) => { heights[k] = clamp(heights[k], at + 0.35, at + 1.1 + Math.max(0, d - 5) * 0.8); });
  for (const l of LAKES) map.lake({ x: l.x, z: l.z, radius: l.radius, depth: 4, level: l.level, irregularity: 0.18, shore: 6, sand: 0.5, seed: 1 });
  // Three reaches that meet under the bridges (one long river would search all its points for every cell).
  let from = 0;
  for (const to of [...[BRIDGE, ROAD_BRIDGE].map((b) => stream.reduce((best, p, i) => (Math.hypot(p[0] - b.x, p[1] - b.z) < Math.hypot(stream[best][0] - b.x, stream[best][1] - b.z) ? i : best), 0)), stream.length - 1]) {
    map.river({ points: stream.slice(from, to + 1).map(([x, z]) => [x, z]), width: 7.4, depth: 1.25, banks: 4, sand: 0.55, speed: 1.2 });
    from = to;
  }
  for (const [line, w, fill, cut] of GRADED) grade(line, w, fill * 1.6, cut * 1.6, (x, z) => smoothstep(6, 8.6, bank(x, z)));
  level();
  // Fords: the bed comes up to wading depth.
  for (const [x, z, a] of FORDS) {
    const y = map.waterLevelAt(x, z), reach = (k) => [x + Math.cos(a) * k, z - Math.sin(a) * k];
    t.apply((px, pz, h) => Math.max(h, y - 0.32), { points: [reach(-7), reach(7)], width: 6, falloff: 0.5 });
  }
  t.rockSlope = 41;
  t.rockStyle = { strata: 0.4, blocks: 0.5 };
  return stream;
}

/**
 * Level places all over the wild: a disc of five metres every twenty or so, turned into the slope, so that there is
 * always room for a fight; nothing is planted on them (map.scatterer.clearings).
 */
function clearings(map, stream) {
  const t = map.terrain, step = 21, r = rng('clearings');
  const tilt = (x, z) => { let s = 0; for (let i = 0; i < 8; i++) s = Math.max(s, t.slopeAt(x + Math.cos(i * 0.785) * 4.2, z + Math.sin(i * 0.785) * 4.2)); return Math.max(s, t.slopeAt(x, z)); };
  map.glades = [];
  for (let gz = -230; gz <= 230; gz += step) for (let gx = -230 + ((gz / step) & 1) * step * 0.5; gx <= 230; gx += step) {
    let best = null, least = 40;
    for (let i = 0; i < 12; i++) {
      const x = gx + r.range(-8, 8), z = gz + r.range(-8, 8);
      if (!regionAt(x, z) || near(stream, x, z).d < 11.5 || LAKES.some((l) => Math.hypot(x - l.x, z - l.z) < l.radius + 12)) continue;
      const s = tilt(x, z);
      if (s < least) { least = s; best = [x, z]; }
    }
    if (!best) continue;
    const [x, z] = best;
    if (least > 9) {
      // Keep the lie of the land up to eight degrees, cut and fill the rest.
      const n = t.normalAt(x, z), g = Math.hypot(n.x, n.z) / n.y, k = Math.min(1, 0.14 / g), y = t.heightAt(x, z);
      const plane = (px, pz) => y - ((n.x / n.y) * (px - x) + (n.z / n.y) * (pz - z)) * k;
      const onLine = GRADED.some(([line, w]) => near(line, x, z).d < w + 9);
      if (onLine) continue; // roads and trails keep their own grade: the discs next to them serve
      t.apply((px, pz, h) => lerp(plane(px, pz), h, smoothstep(5.6, 10.5, Math.hypot(px - x, pz - z))), { x, z, radius: 10.5, falloff: 0 });
    }
    map.glades.push([x, z]);
  }
}

// ------------------------------------------------------------------ plants

const PINE = ['#1d4a44', '#3a7a5c', '#93bf74'], OAK = ['#2f7048', '#5fa046', '#acd45c'], BIRCH = ['#4d9150', '#93c258', '#e0e97e'];
const STONE = { base: '#968c7c', top: '#dcd3bd' }, OCHRE = { base: '#a8733f', top: '#e8c084' };

function plant(map, stream) {
  const t = map.terrain, nz = new Noise(8);
  map.scatterer.clearings.push(
    ...map.glades.map(([x, z]) => ({ x, z, r: 5.4 })), ...FIGHTS.map((f) => ({ x: f.x, z: f.z, r: f.r })), ...Object.values(PEOPLE).map(({ x, z }) => ({ x, z, r: 2.4 })),
    ...Object.values(SPOTS).map(({ x, z, radius = 3 }) => ({ x, z, r: radius + 1 })),
  );
  const ways = GRADED.map(([line, w]) => [line, w]);
  /** 1 where something of radius r may stand: off the ways, lots and out of the first look when it is `high` metres tall. */
  const open = (r, high = 0) => (x, z) => {
    if (high && t.heightAt(x, z) + high > sightTop(x, z)) return 0;
    for (const [line, w] of ways) if (near(line, x, z).d < w * 0.8 + r) return 0;
    for (const l of LOTS) if (outside(l, x, z) < r + 0.6) return 0;
    return 1;
  };
  const within = (ids, r, high) => { const ok = open(r, high); return (x, z) => { const g = regionAt(x, z); return g && ids.includes(g.id) ? ok(x, z) : 0; }; };
  const groves = (scale, from, to, seed) => (x, z) => smoothstep(from, to, nz.fbm(x / scale, z / scale, seed, { octaves: 2 }));
  const both = (a, b) => (x, z) => { const k = a(x, z); return k ? k * b(x, z) : 0; };
  const round = (x, z, radius) => ({ x, z, radius, falloff: 0.35 });
  const dry = { nearWater: [3.4, Infinity] };

  // --- pine path: old pines beside the steps, young ones where the view must stay open, azaleas and ferns
  const pines = (o) => map.scatter([{ name: 'tree.pine', params: { leaves: PINE } }], { slope: [0, 36], variants: 3, sink: 0.12, ...dry, ...o });
  const north = { rect: [-240, -240, 60, -40] };
  pines({ area: north, density: 0.016, spacing: 5, mask: both(within(['pine'], 2, 18), groves(44, -0.32, 0.05, 1)), scale: [0.95, 1.4], seed: 1 });
  pines({ area: north, density: 0.012, spacing: 4, mask: within(['pine'], 1.8, 10), scale: [0.5, 0.78], seed: 2 });
  pines({ area: { rect: [-125, -180, 20, -70] }, density: 0.007, spacing: 4, mask: within(['pine'], 1.5, 5.5), scale: [0.26, 0.42], seed: 3 });
  map.scatter({ name: 'bush.flowering', params: {} }, { area: north, density: 0.012, spacing: 2, mask: within(['pine'], 0.9, 2), cluster: { scale: 18, threshold: 0.5, seed: 1 }, slope: [0, 34], scale: [0.7, 1.25], variants: 2, seed: 4 });
  map.scatter('fern', { area: north, density: 0.09, mask: within(['pine'], 0.4), cluster: { scale: 12, threshold: 0.52, seed: 2 }, slope: [0, 36], scale: [0.8, 1.5], variants: 2, seed: 5 });
  map.scatter(['rock.mossy', { name: 'rock.boulder', weight: 0.7, params: STONE }], { area: north, density: 0.0035, spacing: 4, mask: within(['pine'], 1.5, 2), slope: [0, 38], scale: [0.4, 1.1], sink: 0.25, variants: 2, seed: 6 });

  // --- upper stream: birches, foxgloves, ferns on the wet banks
  const upper = { rect: [0, -240, 240, -40] };
  map.scatter([{ name: 'tree.birch', params: { leaves: BIRCH } }, { name: 'tree.oak', weight: 0.3, params: { leaves: OAK } }], { area: upper, density: 0.017, spacing: 5, mask: both(within(['upstream'], 1.8, 15), groves(36, -0.25, 0.1, 2)), slope: [0, 36], scale: [0.8, 1.25], variants: 2, sink: 0.1, ...dry, seed: 11 });
  map.scatter(['fern', { name: 'flower.foxglove', weight: 0.5 }], { area: upper, density: 0.07, mask: within(['upstream'], 0.4), cluster: { scale: 13, threshold: 0.52, seed: 3 }, slope: [0, 34], scale: [0.8, 1.4], variants: 2, seed: 12 });

  // --- meadow: open grass, single oaks, drifts of flowers and silver grass
  const west = { rect: [-240, -70, -100, 240] };
  for (const [x, z, k, seed] of [[-208, 60, 1.5, 1], [-172, 88, 1.1, 2], [-214, 6, 1.25, 3], [-160, 8, 0.95, 1], [-222, 116, 1.3, 2], [-168, 140, 1.15, 3], [-146, -20, 1.2, 2]]) {
    map.place('tree.oak', { x, z, scale: k, seed, rotation: seed * 2, sink: 0.12, params: { leaves: OAK } });
  }
  map.scatter({ name: 'tree.oak', params: { leaves: OAK } }, { area: west, density: 0.006, spacing: 7, mask: both(within(['meadow', 'stream'], 3), groves(42, 0.05, 0.3, 3)), slope: [0, 34], scale: [0.7, 1.2], variants: 3, ...dry, seed: 21 });
  map.scatter('grass.pampas', { area: west, density: 0.05, spacing: 1.2, mask: within(['meadow', 'stream'], 0.8), cluster: { scale: 17, threshold: 0.6, seed: 4 }, slope: [0, 30], scale: [0.7, 1.2], variants: 2, ...dry, seed: 22 });
  map.meadow({ area: { x: -186, z: 60, radius: 110, falloff: 0.2 }, flowers: ['flower.daisy', 'flower.poppy', 'flower.lavender'], density: 0.8, tufts: 0.6, seed: 5, rules: { mask: within(['meadow'], 0.5), variants: 2 } });

  // --- bamboo grove: culms close together with lanes and glades between them
  const south = { rect: [-140, 90, 10, 240] };
  map.scatter('tree.bamboo', { area: south, density: 0.075, spacing: 3.1, mask: both(within(['bamboo'], 1.3), groves(30, -0.42, -0.12, 4)), slope: [0, 34], scale: [0.8, 1.2], variants: 3, sink: 0.08, ...dry, seed: 31 });
  map.scatter([{ name: 'ground.litter', params: {} }, { name: 'plant.shoot', weight: 0.45 }], { area: south, density: 0.06, mask: within(['bamboo'], 0.2), slope: [0, 30], align: 1, scale: [0.9, 1.7], variants: 2, seed: 32 });
  map.scatter('rock.mossy', { area: south, density: 0.004, spacing: 5, mask: within(['bamboo'], 1), slope: [0, 34], scale: [0.4, 0.9], sink: 0.3, variants: 2, seed: 33 });

  // --- quarry: bare ochre ground, thorn, thistle, spires
  const cut = { rect: [140, 50, 244, 200] };
  map.scatter(['bush.thorn', { name: 'plant.thistle', weight: 1.6 }], { area: cut, density: 0.02, spacing: 1.6, mask: within(['quarry'], 0.8), cluster: { scale: 14, threshold: 0.5, seed: 5 }, slope: [0, 36], scale: [0.8, 1.3], variants: 2, seed: 41 });
  map.scatter([{ name: 'rock.boulder', params: OCHRE }, { name: 'rock.small', weight: 1.5, params: {} }], { area: cut, density: 0.012, spacing: 2.4, mask: within(['quarry'], 1.4), cluster: { scale: 20, threshold: 0.5, seed: 6 }, slope: [0, 40], scale: [0.4, 1.2], sink: 0.2, variants: 2, seed: 42 });
  pines({ area: cut, density: 0.006, spacing: 7, mask: both(within(['quarry'], 2.4), groves(30, 0, 0.3, 5)), scale: [0.6, 0.95], seed: 43 });

  // --- the mountains round the edge: mixed woods, closed towards the top
  const rim = (x, z) => smoothstep(200, 222, Math.max(Math.abs(x), Math.abs(z)) + nz.fbm(x / 30, z / 30, 6) * 14);
  const far = (r, high) => both(open(r, high), rim);
  map.scatter([{ name: 'tree.pine', params: { leaves: PINE } }, { name: 'tree.oak', weight: 0.9, params: { leaves: OAK } }], { density: 0.013, spacing: 6, mask: far(2, 14), slope: [0, 46], scale: [0.9, 1.5], variants: 2, sink: 0.2, ...dry, seed: 51 });
}

// ------------------------------------------------------------------ what people built

/** Calls fn(x, z, direction, distance) along a line every `step` metres, `off` metres to its right (looking along it). */
function walk(line, step, off, fn, from = step / 2) {
  let rest = from, gone = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l;
    let s = rest;
    for (; s <= l; s += step) fn(ax + dx * s - dz * off, az + dz * s + dx * off, Math.atan2(dx, dz), gone + s);
    rest = s - l; gone += l;
  }
}

/** Steps, fords, tunnels, the sluice: things of the ground itself. */
function stonework(map) {
  const t = map.terrain, r = rng('stonework');
  walk(STEPS, 0.56, 0, (x, z, a) => map.place('stone.tread', { x, z, rotation: a + r.range(-0.05, 0.05), seed: r.int(1, 4), collide: false, tint: r.range(0.94, 1.05) }));
  const terrace = { x: -95, z: -188 };
  for (let i = -3; i <= 2; i++) for (let j = 0; j < 3; j++) {
    if (Math.abs(i + 0.5) > 2 && j === 0) continue;
    map.place('stone.flags', { x: terrace.x + (i + 0.5) * 4.02, z: terrace.z + 3.4 - j * 4.02, rotation: r.int(0, 3) * Math.PI / 2, seed: r.int(1, 3), sink: 0, collide: false });
  }
  for (const [x, z, a] of FORDS) map.place('stone.stepping', { x, z, y: map.waterLevelAt(x, z) + 0.02, rotation: a, seed: 2, scale: 1.15, params: { length: 7, count: 7, size: 0.52, top: '#cfc6b2', base: '#8d8675' } });
  for (const [end, next] of [[ROAD[0], ROAD[1]], [ROAD[ROAD.length - 1], ROAD[ROAD.length - 2]]]) {
    map.place('gate.tunnel', { x: end[0], z: end[1], y: end[2], rotation: Math.atan2(next[0] - end[0], next[1] - end[1]) });
  }
  const [a, b] = [RIVER[1], RIVER[2]];
  map.place('gate.weir', { x: a[0] + 0.8, z: a[1] - 1.6, y: 33, rotation: Math.atan2(b[0] - a[0], b[1] - a[1]) });
  // Stone eggs: the nest in the quarry and three that rolled away.
  const { x, z } = SPOTS.eggs;
  for (const [dx, dz, k, seed] of [[6, -2, 1.7, 1], [7.4, 0.6, 1.25, 2], [5.4, 1.4, 1.1, 3], [8.2, -2.6, 1.0, 2], [4.3, -3.4, 0.8, 1], [6.4, 3.4, 0.7, 3], [-7, 9, 0.9, 2], [-15, -9, 0.7, 1], [-1, -15, 0.8, 3]]) {
    map.place('rock.egg', { x: x + dx, z: z + dz, scale: k, seed, rotation: dx, sink: 0.08 });
  }
}

/** The faces of the quarry: ochre cliffs on two benches, fallen blocks, a spire that marks it from afar. */
function quarry(map) {
  const face = { width: 26, height: 20, depth: 9, base: '#a9713a', top: '#ecc88e', strata: '#8f5f34', grass: '#8fbb4c', grassAmount: 0.12 };
  for (const [a, r, y, k, seed] of [[1.95, 31, 34, 0.62, 1], [1.45, 32, 34, 0.7, 2], [0.95, 31.5, 34, 0.64, 3], [1.75, 42.5, 43, 0.66, 4], [1.2, 43, 43, 0.7, 1], [0.6, 41, 42, 0.6, 2]]) {
    map.place('rock.bluff', { x: 198 + Math.sin(a) * r, z: 146 + Math.cos(a) * r, y, scale: k, rotation: a + Math.PI, seed, params: face });
  }
  for (const [x, z, k, seed] of [[182, 166, 1.5, 1], [212, 124, 1.2, 2], [184, 124, 1.0, 3]]) map.place('rock.spire', { x, z, scale: k, seed, sink: 0.2, rotation: x, params: {} });
}

/** Places that the story fights in: nothing grows there. */
const FIGHTS = [{ ...SPOTS.firstFight, r: 6 }, { ...SPOTS.firstPact, r: 6 }];

export default async function build(map) {
  const stream = sculpt(map), t = map.terrain;
  // --- ground: trodden earth, bare lots, ochre rubble in the quarry
  for (const line of Object.values(TRAILS)) t.paint('dirt', { points: line, width: 2.3, falloff: 0.6, noise: { scale: 3, amount: 0.35, seed: 5 } }, 0.95);
  t.paint('dirt', { points: STEPS, width: 3.2, falloff: 0.6, noise: { scale: 3, amount: 0.4, seed: 6 } }, 0.8);
  for (const [line, w] of [[ROAD, 7.4], [TEA_ROAD, 4.6], [OLD_LANE, 3.8]]) t.paint('dirt', { points: line, width: w, falloff: 0.2 }, 1);
  for (const l of LOTS) t.paint('dirt', { rect: [l.x - l.hw, l.z - l.hd, l.x + l.hw, l.z + l.hd], falloff: 0.6 }, 0.9);
  t.paint('grass', { rect: [-108, -203, -82, -182.5], falloff: 0.8 }, -1);
  t.paint('dirt', { x: 198, z: 146, radius: 44, falloff: 0.5, noise: { scale: 12, amount: 0.8, seed: 7 } }, 0.85);

  map.colors({ grassA: '#8fc748', grassB: '#5ea33e', grassDry: '#c3cd62', dirt: '#dac598', dirtDark: '#bfa273', sand: '#dccda2', rockA: '#d9c29a', rockB: '#a88a63', forestFloor: '#7da18a' }, { shallow: '#8fd8c8', deep: '#2f86a0' });
  map.grass({ height: 0.46, tip: '#d2e67e', patches: { tall: 0.2, dry: 0.4, bloom: 0.3 } });
  stonework(map);
  quarry(map);
  plant(map, stream);
  map.horizon({ layers: 3, distance: [700, 3400], height: [120, 460], roughness: 0.3, mesa: 0, gaps: 0.35, forest: 0.7, haze: [0.02, 0.18], seed: 4 });
  map.environment({
    time: 7.5, shadowFar: 420,
    look: { fog: { color: '#7fb0e2', density: 0.0016, heightFalloff: 0.005, max: 0.78 }, sky: { zenith: '#4a9be8', horizon: '#d3ecf6' }, clouds: { cover: 0.4, soft: 0.8 } },
  });
  map.atmosphere();
  map.sound();
  map.view({ position: [GATE.x, GATE.y + 0.8, GATE.z], target: [20, 10, 0] });
}
