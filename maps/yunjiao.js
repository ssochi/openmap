// Yunjiao: a mountain valley, 512 m square. A small temple yard in the north looks over pine slopes, a stream
// that falls in steps from a reservoir, a small modern town, tea hills, a bamboo grove, a meadow and an old quarry.
// All graded lines, lots and spots come from src/game/data/places.js; houses and street furniture from town.* assets.
import { icoSphere, rng, spline, Noise, clamp, lerp, smoothstep } from '../src/modeler/index.js';
import { Color } from 'three';
import { defineAsset, hasAsset } from '../src/assets/index.js';
import { isMobileTier } from '../src/render/tier.js';
import { Kit, LEAF, STONE as LAID, PLASTER, WOOD, mix, mul } from '../src/assets/village-kit.js';
import {
  BRIDGE, BUILDINGS, BUS_STOP, COURT, FINDS, FORDS, GUIDES, HALL, LAKES, MARKERS, OLD_LANE, PAPERS, PAVILIONS, PEOPLE, REGIONS, RIVER, ROAD, ROAD_BRIDGE,
  SIZE, SPOTS, SQUARE, STEPS, TEA_ROAD, TRAILS, TUNNELS, TUNNEL_BEND, inTown, regionAt,
} from '../src/game/data/places.js';

export const config = { size: SIZE, seed: 11 };

// ------------------------------------------------------------------ models of this map

const kit = (name, { build, settle = true, ...def }) => {
  if (hasAsset(name)) return;
  const make = (p, r, level) => { const k = new Kit(r, level); build(k, p, r); return k.done(); };
  defineAsset(name, { settle, ...def, lod: { levels: [1, 2].map((level) => (_, p, __, ctx) => make(p, rng(`${name}:${ctx.seed}`), level)) }, build: (p, r) => make(p, r, 0) });
};
const SLAB = ['#bdb9ad', '#ccc6b8', '#afaca1', '#c4bba8'], CEMENT = '#d5cebe';

kit('stone.flags', {
  description: 'Patch of worn paving, 4 x 4 m, nearly flush with the ground.', radius: 2,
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
  description: 'Mouth of a road tunnel (opening 8 m wide, 5.8 m high) facing +Z, its face at z = 0: laid stone, a concrete ring, inside a lit vault that bends to the right after a few metres (TUNNEL_BEND).', radius: 7,
  build(k) {
    const N = k.pick(14, 10, 6), R = 4, foot = 1.8, W = 8.5, H = 9.5, ring = [], outer = [], wide = [];
    for (let i = 0; i <= N; i++) {
      const a = Math.PI * (1 - i / N), c = Math.cos(a), s = Math.sin(a);
      ring.push([c * R, foot + s * R]); outer.push([c * (R + 0.75), foot + s * (R + 0.75)]);
      const m = Math.max(Math.abs(c) / W, s / (H - foot)); wide.push([c / m, foot + s / m]);
    }
    const strip = (desc, a, b, za, zb, ca, cb) => {
      const legs = (l) => [[l[0][0], -0.6], ...l, [l[l.length - 1][0], -0.6]], A = legs(a), B = legs(b);
      for (let i = 0; i < A.length - 1; i++) k.face(desc, [[...A[i], za], [...A[i + 1], za], [...B[i + 1], zb], [...B[i], zb]], [ca, ca, cb, cb]);
    };
    strip(PLASTER, ring, outer, 0.35, 0.35, mul(CEMENT, 1.05), mul(CEMENT, 1.02));
    strip(PLASTER, outer, outer, 0.35, 0, mul(CEMENT, 0.8), mul(CEMENT, 0.7));
    strip(LAID, outer, wide, 0, 0, mul('#b7a88c', 0.95), mul('#c9bb9d', 1));
    strip(PLASTER, ring, ring, 0, 0.35, mul(CEMENT, 0.8), mul(CEMENT, 0.9));
    // Inside: round the bend of TUNNEL_BEND, a row of lamps under the vault, so that nobody looks into a black hole.
    const M = k.pick(9, 6, 3), { radius, angle } = TUNNEL_BEND, turn = (a) => ([x, y]) => [radius - (radius - x) * Math.cos(a), y, -(radius - x) * Math.sin(a)];
    const shell = [[-R, -0.6], [-R, 0], [-R, 1], ...ring, [R, 1], [R, 0], [R, -0.6]], n = shell.length - 1;
    k.sheet(PLASTER, n, M, (u, v) => {
      const p = shell[Math.round(u * n)], a = v * angle, high = p[1] / (R + foot), lamp = 0.5 + 0.5 * Math.cos(v * M * Math.PI * (k.level ? 2 : 1));
      const c = p[1] < 1.2 ? '#e09a3e' : mix('#ecd3a0', '#ffe3a4', lamp * high);
      return { p: turn(a)(p), c: mul(c, lerp(1.15, 0.8, v) * (0.78 + 0.4 * lamp)) };
    }, { flip: true });
    const last = turn(angle);
    k.face(PLASTER, [last([-R, -0.6]), last([R, -0.6]), ...[...ring].reverse().map(last)], mul('#7d6a4c', 0.55));
    k.sheet(LAID, 2, M, (u, v) => ({ p: turn(v * angle)([lerp(-R, R, u), 0.035]), c: mul('#8d9094', lerp(0.95, 0.7, v)) }));
    k.sheet(PLASTER, 1, M, (u, v) => ({ p: turn(v * angle)([lerp(-0.08, 0.08, u), 0.05]), c: mul('#f4ead0', lerp(1, 0.7, v)) }));
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
      const a = angle * (0.1 + i * 0.2), at = turn(a);
      k.at(at([s * 2.6, 4.72]), { ry: a, rz: s * -0.7 }, () => k.box({ ...PLASTER, emissive: '#ffffff' }, [0, 0, 0], [0.34, 0.08, 1.1], '#fff0c4', { faces: 'yxXzZ' }));
    }
    // The hill over it, seen from the slopes at its side.
    k.sheet(LEAF, 6, 3, (u, v) => ({ p: [lerp(-W - 4, W + 9, u), H + 0.3 + 1.5 * v - 7 * Math.abs(2 * u - 1) ** 2.4 + 0.5 * Math.sin(u * 19) * v, lerp(-0.6, -19, v)], c: mix('#79b045', '#9cc95c', 0.5 + 0.5 * Math.sin(u * 9 + v * 5)) }));
    k.box(LAID, [0, H + 0.2, -0.1], [W * 2 + 0.8, 0.6, 1.5], '#d9ccb0', { faces: 'xXYzZy' });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.box(LAID, [s * (W + 1.1 + i * 2.1), 3.3 - i * 1.5, 0.5 + i * 0.9], [2.4, 8.2 - i * 2.4, 1], mix('#c2b395', '#9aa56c', i * 0.15), { faces: 'xXYZz', vary: 0.03 });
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

kit('rock.cut', {
  description: 'Stack of cut ochre blocks (3 x 2 m) left behind in the quarry.', radius: 1.6,
  build(k, p, r) {
    for (const [x, y, z, w, h, d] of [[-0.8, 0, 0, 1.5, 0.8, 1.6], [0.85, 0, 0.1, 1.6, 0.8, 1.5], [-0.1, 0.8, 0, 1.7, 0.75, 1.3], [0.2, 1.55, 0.1, 1.1, 0.6, 1], [1.9, 0, 1.2, 1, 0.7, 0.9]]) {
      if (y > 1 && r() < 0.4) continue;
      k.at([x + r.range(-0.08, 0.08), y, z], { ry: r.range(-0.12, 0.12) }, () => k.box(LAID, [0, h / 2 - 0.04, 0], [w, h + 0.08, d], r.pick(['#dcae72', '#e8c28a', '#cf9c60']), { jitter: 0.03, faces: 'xXYzZ' }));
    }
  },
});

kit('gate.derrick', {
  description: 'Old hand derrick of the quarry (8 m): a timber mast with stays, a boom towards +Z, a hook and a hanging block of stone, a yellow winch.', radius: 2.4,
  build(k) {
    const wood = { colors: ['#7d5b3f', '#b08a60'], chamfer: 0.04 };
    k.beam(WOOD, [0, -0.3, 0], [0, 8, 0], 0.34, 0.34, wood);
    for (const x of [-1, 1]) { k.beam(WOOD, [x * 2.1, -0.3, -1.9], [0, 6.6, 0], 0.22, 0.22, wood); k.beam(WOOD, [x * 1.35, 2.3, -1.2], [0, 2.3, 0], 0.14, 0.14, wood); }
    k.beam(WOOD, [0, 1.4, 0.1], [0, 6.9, 5], 0.24, 0.24, wood);
    const rope = { colors: ['#8f7d58', '#c0ab7c'], sides: 4, caps: [false, false] };
    k.rod(WOOD, [[0, 7.9, 0], [0, 6.9, 5]], 0.035, 0.035, rope); k.rod(WOOD, [[0, 6.9, 5], [0, 2.7, 5]], 0.035, 0.035, rope);
    k.box(LAID, [0, 2.2, 5], [1.3, 0.8, 1], '#e2b67a', { faces: 'xXyYzZ', jitter: 0.03 });
    k.box(PLASTER, [0, 0.75, -0.75], [1, 0.9, 0.8], '#f0b33c', { faces: 'xXYzZ' });
    k.box(PLASTER, [0.62, 0.9, -0.75], [0.12, 0.6, 0.6], '#d9553a', { faces: 'xXYyzZ' });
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
  [-215, -80, 38, 2], [-222, -20, 24, 1], [-222, 30, 17, 1], [-165, 25, 12.5, 1], [-180, 100, 12.2, 2], [-228, 110, 19, 1], [-225, 175, 17, 1], [-178, 250, 11, 3], [-165, -10, 14, 1], [-120, -45, 14, 1],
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

/** The fan of open slope below the lookout and the tea pavilion. */
const outlook = (x, z) => [[SPOTS.lookout, 0.8, 48], [SPOTS.teaTop, 3.6, 40]].some(([p, yaw, far]) => {
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
  return d < far && (d < 6 || (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d > 0.8);
});

/** Mountains at the edge of the map, by the angle of the place (0 = east, quarter turns clockwise): metres above the ground there. */
const RIM = [[0, 26], [0.6, 24], [1.2, 24], [1.75, 26], [2.05, 18], [2.16, 8], [2.3, 8], [2.45, 14], [2.75, 24], [3.14, 22], [3.6, 26], [4.2, 30], [4.7, 26], [5.2, 24], [5.7, 24], [6.2832, 26]];

const lotOf = (x, z, w, d, y, rotation = 0) => { const turned = Math.abs(Math.sin(rotation)) > 0.7; return { x, z, hw: (turned ? d : w) / 2, hd: (turned ? w : d) / 2, y }; };
const LOTS = [
  ...BUILDINGS.map((b) => lotOf(b.x, b.z, b.w + (b.id === 'temple' ? 8 : 1.6), b.d + (b.id === 'temple' ? 6 : 1.6), b.y, b.rotation)),
  lotOf(SQUARE.x, SQUARE.z, SQUARE.w, SQUARE.d, SQUARE.y), lotOf(COURT.x, COURT.z, COURT.w + 2, COURT.d + 2, COURT.y), lotOf(HALL.x, HALL.z - 6, HALL.w, HALL.d + 12, HALL.y),
  lotOf(-95, -193, 26, 21, 58),
  ...PAVILIONS.map((p) => lotOf(p.x, p.z, 7, 7, p.y)),
];
const outside = (l, x, z) => Math.hypot(Math.max(0, Math.abs(x - l.x) - l.hw), Math.max(0, Math.abs(z - l.z) - l.hd));

/** The town's bank of the stream: a wall WALL metres from the middle, QUAY metres above the water. */
const WALL = 4.9, QUAY = 1.5;
const walled = (x, z) => x < 28 && z < 34 && z > -66;

/**
 * Closest place on a graded line: writes distance and height. Every line keeps squares of sixteen metres with the segments that
 * can be the nearest from there (a line is asked millions of times while the map is built).
 */
const _near = { d: 0, h: 0, i: 0, t: 0 }, SQ = 16, squares = new WeakMap(), every = new WeakMap();
function near(line, x, z) {
  if (line.length < 3) return nearest(line, all(line), x, z);
  let grid = squares.get(line);
  if (!grid) squares.set(line, (grid = new Map()));
  const gx = Math.floor(x / SQ), gz = Math.floor(z / SQ), key = gx * 4096 + gz;
  let list = grid.get(key);
  if (!list) {
    const cx = (gx + 0.5) * SQ, cz = (gz + 0.5) * SQ, far = nearest(line, all(line), cx, cz).d + SQ * 1.4143;
    list = all(line).filter((i) => nearest(line, [i], cx, cz).d <= far);
    grid.set(key, list);
  }
  return nearest(line, list, x, z);
}
function all(line) { let l = every.get(line); if (!l) every.set(line, (l = line.slice(1).map((_, i) => i + 1))); return l; }
function nearest(line, list, x, z) {
  let best = Infinity, at = 1, along = 0;
  for (let n = 0; n < list.length; n++) {
    const i = list[n], a = line[i - 1], b = line[i], dx = b[0] - a[0], dz = b[1] - a[1], ex = x - a[0], ez = z - a[1];
    let t = (ex * dx + ez * dz) / (dx * dx + dz * dz);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = dx * t - ex, pz = dz * t - ez, d = px * px + pz * pz;
    if (d < best) { best = d; at = i; along = t; }
  }
  const a = line[at - 1], b = line[at];
  _near.d = Math.sqrt(best); _near.h = a[2] + (b[2] - a[2]) * along; _near.i = at; _near.t = along;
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

/** Paints a layer along a line, like terrain.paint({ points, width, falloff, noise }), without asking the whole map. */
function stroke(t, layer, line, { width, falloff = 0.5, noise = null }, amount) {
  const w = width / 2, data = t.layers[layer], nz = noise && new Noise(noise.seed);
  band(t, line, w, (k, x, z, d) => {
    let a = 1 - smoothstep(w * (1 - falloff), w, d);
    if (nz && a > 0) a = clamp(a + nz.fbm(x / noise.scale, z / noise.scale, 0, { octaves: 3 }) * noise.amount);
    data[k] = clamp(data[k] + a * amount);
  });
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
  ...Object.values(TRAILS).map((l) => [l, 1.5, 0.45, 0.6]), [STEPS, 1.7, 0.5, 0.65], [OLD_LANE, 2, 0.3, 0.3], [TEA_ROAD, 2.4, 0.5, 0.7], ...TUNNELS.map(({ line }) => [line, 4.4, 0.45, 0.9]), [ROAD, 4.4, 0.45, 0.6],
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
    const inner = 214 + (x > 150 && z < -140 ? 15 : 0) + (x < -120 && z > 170 ? 18 : 0);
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
  // Behind the wall of the town the bank is filled up to its cap (the town is left of the stream).
  const inland = (x, z) => { const n = near(stream, x, z), a = stream[n.i - 1], b = stream[n.i]; return (b[1] - a[1]) * (x - a[0]) - (b[0] - a[0]) * (z - a[1]) > 0; };
  const quay = () => band(t, stream, 16, (k, x, z, d, at) => { if (walled(x, z) && d > WALL + 0.1 && inland(x, z)) heights[k] = Math.max(heights[k], at + QUAY + 0.05 - Math.max(0, d - 12) * 0.4); });
  for (const l of LAKES) map.lake({ x: l.x, z: l.z, radius: l.radius, depth: 4, level: l.level, irregularity: 0.18, shore: 6, sand: 0.5, seed: 1 });
  // Three reaches that meet under the bridges (one long river would search all its points for every cell).
  let from = 0;
  for (const to of [...[BRIDGE, ROAD_BRIDGE].map((b) => stream.reduce((best, p, i) => (Math.hypot(p[0] - b.x, p[1] - b.z) < Math.hypot(stream[best][0] - b.x, stream[best][1] - b.z) ? i : best), 0)), stream.length - 1]) {
    map.river({ points: stream.slice(from, to + 1).map(([x, z]) => [x, z]), width: 7.4, depth: 1.25, banks: 4, sand: 0.55, speed: 1.2 });
    from = to;
  }
  quay();
  // Landings beside the steps for the first fights.
  for (const f of FIGHTS) { const y = near(STEPS, f.x, f.z).h; t.apply((px, pz, h) => lerp(y, h, smoothstep(5.4, 9, Math.hypot(px - f.x, pz - f.z))), { x: f.x, z: f.z, radius: 9, falloff: 0 }); }
  settle(t, stream);
  // Level ground under what stands about in the wild.
  for (const f of [...FINDS, ...PAPERS, ...GUIDES]) if (!f.water) { const y = t.heightAt(f.x, f.z), r = f.r ?? (f.model ? 2 : 0.9); t.apply((px, pz, h) => lerp(y, h, smoothstep(r, r * 2 + 1.6, Math.hypot(px - f.x, pz - f.z))), { x: f.x, z: f.z, radius: r * 2 + 2, falloff: 0 }); }
  for (const [line, w, fill, cut] of GRADED) grade(line, w, fill * 1.6, cut * 1.6, (x, z) => smoothstep(6, 8.6, bank(x, z)));
  // Abutments at both ends of the bridges.
  for (const b of [BRIDGE, ROAD_BRIDGE]) for (const s of [-1, 1]) {
    const x = b.x + Math.sin(b.rotation) * (b.length / 2 + 0.4) * s, z = b.z + Math.cos(b.rotation) * (b.length / 2 + 0.4) * s, r = b.w / 2 + 0.7;
    t.apply((px, pz, h) => (bank(px, pz) < 4.8 ? h : lerp(b.y - 0.04, h, smoothstep(r, r + 3.5, Math.hypot(px - x, pz - z)))), { x, z, radius: r + 3.5, falloff: 0 });
  }
  level();
  // Fords: the bed comes up to wading depth.
  for (const [x, z, a] of FORDS) {
    const y = map.waterLevelAt(x, z), reach = (k) => [x + Math.cos(a) * k, z - Math.sin(a) * k];
    t.apply((px, pz, h) => Math.max(h, y - 0.32), { points: [reach(-7), reach(7)], width: 6, falloff: 0.5 });
  }
  t.rockSlope = 48;
  t.rockStyle = { strata: 0.75, blocks: 0.8 };
  return stream;
}

/** Slopes steeper than forty-two degrees slide down until they hold (and carry grass); the quarry and the bed of the stream stay. */
function settle(t, stream) {
  const { res, cell, heights: h } = t, half = SIZE / 2, most = Math.tan((42 * Math.PI) / 180) * cell;
  const fixed = (k) => { const x = (k % res) * cell - half, z = Math.floor(k / res) * cell - half; return Math.hypot(x - 198, z - 146) < 54 || near(stream, x, z).d < 7 || LAKES.some((l) => Math.hypot(x - l.x, z - l.z) < l.radius + 3); };
  const held = new Map(), stay = (k) => { let v = held.get(k); if (v === undefined) held.set(k, (v = fixed(k))); return v; };
  let work = [];
  for (let j = 1; j < res - 1; j++) for (let i = 1; i < res - 1; i++) { const k = j * res + i; if (Math.abs(h[k + 1] - h[k]) > most || Math.abs(h[k + res] - h[k]) > most) work.push(k); }
  for (let pass = 0; pass < 30 && work.length; pass++) {
    const next = new Set();
    for (const k of work) for (const q of [k + 1, k + res, k - 1, k - res]) {
      const i = q % res, d = h[k] - h[q], over = Math.abs(d) - most;
      if (over <= 0 || i === 0 || i === res - 1 || q < res || q >= res * (res - 1)) continue;
      const a = stay(k), b = stay(q), move = Math.sign(d) * over * (a || b ? 0.5 : 0.28);
      if (a && b) continue;
      if (!a) h[k] -= move;
      if (!b) h[q] += move;
      if (over > 0.03) { next.add(k); next.add(q); for (const n of [k - 1, k - res]) next.add(n); }
    }
    work = [...next].filter((k) => k > res && k < res * (res - 1));
  }
  t.version++;
}

/**
 * Level places all over the wild: a disc of five metres every twenty or so, turned into the slope, so that there is
 * always room for a fight; nothing is planted on them (map.scatterer.clearings).
 */
function clearings(map, stream) {
  const t = map.terrain, step = 21, r = rng('clearings');
  const tilt = (x, z) => { let s = 0; for (let i = 0; i < 8; i++) s = Math.max(s, t.slopeAt(x + Math.cos(i * 0.785) * 4.2, z + Math.sin(i * 0.785) * 4.2)); return Math.max(s, t.slopeAt(x, z)); };
  map.glades = [];
  const level = (x, z) => {
    if (tilt(x, z) > 9) { // keep the lie of the land up to eight degrees, cut and fill the rest
      const n = t.normalAt(x, z), g = Math.hypot(n.x, n.z) / n.y, k = Math.min(1, 0.14 / g), y = t.heightAt(x, z);
      const plane = (px, pz) => y - ((n.x / n.y) * (px - x) + (n.z / n.y) * (pz - z)) * k;
      t.apply((px, pz, h) => lerp(plane(px, pz), h, smoothstep(5.6, 10.5, Math.hypot(px - x, pz - z))), { x, z, radius: 10.5, falloff: 0 });
    }
    map.glades.push([x, z]);
  };
  for (const [x, z] of BETWEEN) if (near(stream, x, z).d > 11.5) level(x, z);
  for (let gz = -230; gz <= 230; gz += step) for (let gx = -230 + ((gz / step) & 1) * step * 0.5; gx <= 230; gx += step) {
    let best = null, least = 40;
    for (let i = 0; i < 12; i++) {
      const x = gx + r.range(-8, 8), z = gz + r.range(-8, 8);
      if (!regionAt(x, z) || near(stream, x, z).d < 11.5 || LAKES.some((l) => Math.hypot(x - l.x, z - l.z) < l.radius + 12) || BETWEEN.some((p) => Math.hypot(p[0] - x, p[1] - z) < 15)) continue;
      const s = tilt(x, z);
      if (s < least) { least = s; best = [x, z]; }
    }
    // Roads and trails keep their own grade: the discs next to them serve.
    if (best && (least <= 9 || !GRADED.some(([line, w]) => near(line, best[0], best[1]).d < w + 9))) level(best[0], best[1]);
  }
}
/** Level places beside the paths: where the yaoguai live (REGIONS), and between the bends of the steps. */
const HOMES = REGIONS.flatMap((r) => r.at);
const BETWEEN = [...HOMES, [-49, -110], [-148, 212]];

// ------------------------------------------------------------------ plants

const PINE = ['#1d4a44', '#3a7a5c', '#93bf74'], OAK = ['#2f7048', '#5fa046', '#acd45c'], BIRCH = ['#4d9150', '#93c258', '#e0e97e'];
const STONE = { base: '#968c7c', top: '#dcd3bd' }, OCHRE = { base: '#a8733f', top: '#e8c084' };

/** Discs where nothing is planted. */
function keepFree(map) {
  map.scatterer.clearings.push(
    ...map.glades.map(([x, z]) => ({ x, z, r: 5.4 })), ...FIGHTS.map((f) => ({ x: f.x, z: f.z, r: f.r })), ...Object.values(PEOPLE).map(({ x, z }) => ({ x, z, r: 2.4 })),
    ...Object.values(SPOTS).map(({ x, z, radius = 3 }) => ({ x, z, r: radius + 1 })),
  );
}

function plant(map) {
  // Phones draw one model of a kind and a thinner stand of them (draw calls and triangles).
  const lean = isMobileTier(), kin = (a) => (lean && a.name === 'rock.boulder' && a.params === STONE ? { name: 'rock.mossy', weight: a.weight ?? 1, params: {} } : a); // one grey rock will do
  const sow = (what, o) => map.scatter(Array.isArray(what) ? what.map(kin) : kin(what), lean ? { ...o, density: o.density * (o.thin ?? 0.62), variants: Math.min(o.variants ?? 3, o.kinds ?? 1) } : o);
  const t = map.terrain, nz = new Noise(8);
  const ways = [...GRADED.map(([line, w]) => [line, w]), ...SHORTCUTS.map((line) => [line, 1])];
  /** 1 where something of radius r may stand: off the ways, lots and out of the first look when it is `high` metres tall. */
  const open = (r, high = 0) => (x, z) => {
    if (high && (t.heightAt(x, z) + high > sightTop(x, z) || (high > 3 && outlook(x, z)))) return 0;
    for (const [line, w] of ways) if (near(line, x, z).d < w * 0.8 + r) return 0;
    for (const l of LOTS) if (outside(l, x, z) < r + 0.6) return 0;
    if (high > 3 && HOMES.some((p) => Math.hypot(p[0] - x, p[1] - z) < 8.5)) return 0; // no crowns between the camera and a chase
    return 1;
  };
  const within = (ids, r, high) => { const ok = open(r, high); return (x, z) => { const g = regionAt(x, z); return g && ids.includes(g.id) ? ok(x, z) : 0; }; };
  const groves = (scale, from, to, seed) => (x, z) => smoothstep(from, to, nz.fbm(x / scale, z / scale, seed, { octaves: 2 }));
  const both = (a, b) => (x, z) => { const k = a(x, z); return k ? k * b(x, z) : 0; };
  const dry = { nearWater: [3.4, Infinity] };

  // --- pine path: old pines beside the steps, young ones where the view must stay open, azaleas and ferns
  const pines = (o) => sow([{ name: 'tree.pine', params: { leaves: PINE } }], { slope: [0, 36], variants: 3, sink: 0.12, kinds: 2, ...dry, ...o });
  const north = { rect: [-240, -240, 60, -40] };
  pines({ area: north, density: 0.016, spacing: 5, mask: both(within(['pine'], 2, 18), groves(44, -0.32, 0.05, 1)), scale: [0.95, 1.4], seed: 1 });
  pines({ area: north, density: 0.012, spacing: 4, mask: within(['pine'], 1.8, 10), scale: [0.5, 0.78], seed: 2 });
  pines({ area: { rect: [-125, -180, 20, -70] }, density: 0.007, spacing: 4, mask: within(['pine'], 1.5, 5.5), scale: [0.26, 0.42], seed: 3 });
  sow({ name: 'bush.flowering', params: {} }, { area: north, density: 0.012, spacing: 2, mask: within(['pine'], 0.9, 2), cluster: { scale: 18, threshold: 0.5, seed: 1 }, slope: [0, 34], scale: [0.7, 1.25], variants: 2, seed: 4 });
  sow('fern', { area: north, density: 0.09, mask: within(['pine'], 0.4), cluster: { scale: 12, threshold: 0.52, seed: 2 }, slope: [0, 36], scale: [0.8, 1.5], variants: 2, seed: 5 });
  sow(['rock.mossy', { name: 'rock.boulder', weight: 0.7, params: STONE }], { area: north, density: 0.0035, spacing: 4, mask: within(['pine'], 1.5, 2), slope: [0, 38], scale: [0.4, 1.1], sink: 0.25, variants: 2, seed: 6 });

  sow('log.fallen', { area: north, density: 0.0016, spacing: 14, mask: within(['pine'], 2.4, 1.2), slope: [0, 24], scale: [0.7, 1], sink: 0.1, seed: 7 });

  // --- upper stream: birches, foxgloves, ferns on the wet banks
  const upper = { rect: [0, -240, 240, -40] };
  sow([{ name: 'tree.birch', params: { leaves: BIRCH } }, { name: 'tree.oak', weight: 0.3, params: { leaves: OAK } }], { area: upper, density: 0.017, spacing: 5, mask: both(within(['upstream'], 1.8, 15), groves(36, -0.25, 0.1, 2)), slope: [0, 36], scale: [0.8, 1.25], variants: 2, sink: 0.1, ...dry, seed: 11 });
  sow(['fern', { name: 'flower.foxglove', weight: 0.5 }], { area: upper, density: 0.07, mask: within(['upstream'], 0.4), cluster: { scale: 13, threshold: 0.52, seed: 3 }, slope: [0, 34], scale: [0.8, 1.4], variants: 2, seed: 12 });

  sow([{ name: 'rock.mossy', params: {} }, { name: 'rock.boulder', weight: 0.6, params: STONE }], { area: upper, density: 0.012, spacing: 2.6, mask: within(['upstream'], 1.2, 2), nearWater: [0.6, 9], avoidWater: false, depth: [0, 0.4], slope: [0, 40], scale: [0.35, 0.95], sink: 0.25, variants: 2, seed: 13 });

  // --- meadow: open grass, single oaks, drifts of flowers and silver grass
  const west = { rect: [-240, -70, -100, 240] };
  for (const [x, z, k, seed] of [[-208, 60, 1.5, 1], [-172, 88, 1.1, 2], [-214, 6, 1.25, 3], [-160, 8, 0.95, 1], [-222, 116, 1.3, 2], [-168, 140, 1.15, 3], [-146, -20, 1.2, 2]]) {
    map.place('tree.oak', { x, z, scale: k, seed, rotation: seed * 2, sink: 0.12, params: { leaves: OAK } });
  }
  sow({ name: 'tree.oak', params: { leaves: OAK } }, { area: west, density: 0.006, spacing: 7, mask: both(within(['meadow', 'stream'], 3), groves(42, 0.05, 0.3, 3)), slope: [0, 34], scale: [0.7, 1.2], variants: 3, ...dry, seed: 21 });
  sow({ name: 'rock.boulder', params: STONE }, { area: west, density: 0.0035, spacing: 5, mask: within(['meadow', 'stream'], 1.4), cluster: { scale: 26, threshold: 0.5, seed: 9 }, slope: [0, 34], scale: [0.4, 1.15], sink: 0.25, variants: 2, seed: 22 });
  sow({ name: 'bush.flowering', params: {} }, { area: west, density: 0.007, spacing: 2, mask: within(['meadow', 'stream'], 1), cluster: { scale: 20, threshold: 0.55, seed: 10 }, slope: [0, 34], scale: [0.7, 1.2], variants: 2, ...dry, seed: 23 });
  map.meadow({ area: { x: -186, z: 60, radius: 110, falloff: 0.2 }, flowers: ['flower.daisy', 'flower.poppy', 'flower.lavender'], density: lean ? 0.5 : 0.8, tufts: lean ? 0 : 0.6, seed: 5, rules: { mask: within(['meadow'], 0.5), variants: lean ? 1 : 2 } });

  // --- bamboo grove: culms close together with lanes and glades between them
  const south = { rect: [-140, 90, 10, 240] };
  sow({ name: 'tree.bamboo', params: lean ? { sprays: 42, leafSize: 1.3 } : {} }, { area: south, density: 0.062, spacing: 3.5, mask: both(within(['bamboo'], 1.3), groves(30, -0.42, -0.12, 4)), slope: [0, 34], scale: [0.8, 1.2], variants: 3, sink: 0.08, kinds: 2, thin: 0.6, ...dry, seed: 31 });
  sow([{ name: 'ground.litter', params: {} }, { name: 'plant.shoot', weight: 0.45 }], { area: south, density: 0.06, mask: within(['bamboo'], 0.2), slope: [0, 30], align: 1, scale: [0.9, 1.7], variants: 2, seed: 32 });
  sow('rock.mossy', { area: south, density: 0.004, spacing: 5, mask: within(['bamboo'], 1), slope: [0, 34], scale: [0.4, 0.9], sink: 0.3, variants: 2, seed: 33 });

  // --- quarry: bare ochre ground, thorn, thistle, spires
  const cut = { rect: [140, 50, 244, 200] };
  sow(['bush.thorn', { name: 'plant.thistle', weight: 1.6 }], { area: cut, density: 0.02, spacing: 1.6, mask: within(['quarry'], 0.8), cluster: { scale: 14, threshold: 0.5, seed: 5 }, slope: [0, 36], scale: [0.8, 1.3], variants: 2, seed: 41 });
  sow([{ name: 'rock.boulder', params: OCHRE }, { name: 'rock.small', weight: 1.5, params: {} }], { area: cut, density: 0.012, spacing: 2.4, mask: within(['quarry'], 1.4), cluster: { scale: 20, threshold: 0.5, seed: 6 }, slope: [0, 40], scale: [0.4, 1.2], sink: 0.2, variants: 2, seed: 42 });
  pines({ area: cut, density: 0.006, spacing: 7, mask: both(within(['quarry'], 2.4), groves(30, 0, 0.3, 5)), scale: [0.6, 0.95], seed: 43 });

  // --- town: small trees in the gaps, blossom by the water, hedges of flowers at the walls
  const yard = (r, high) => { const ok = open(r, high); return (x, z) => +(inTown(x, z) && ok(x, z) > 0 && t.slopeAt(x, z) < 24); };
  const streets = { rect: [-118, -52, 142, 72] };
  // No crowns on the axis of the hall: from the crossing one looks straight through its gate.
  sow([{ name: 'tree.birch', params: { leaves: BIRCH } }, { name: 'tree.blossom', weight: 0.7, params: {} }, { name: 'tree.oak', weight: 0.5, params: { leaves: OAK, spread: 2.7 } }], { area: streets, density: 0.011, spacing: 8, mask: both(yard(3.4, 7), (x, z) => +(Math.abs(x - HALL.x) > 11 || z < 22)), scale: [0.62, 0.85], variants: 2, ...dry, seed: 61 });
  sow({ name: 'bush.flowering', params: {} }, { area: streets, density: 0.02, spacing: 1.8, mask: yard(0.9, 1.4), cluster: { scale: 15, threshold: 0.52, seed: 8 }, scale: [0.6, 1], variants: 2, ...dry, seed: 62 });

  // --- banks of the lower stream and the pond
  map.shore({ area: { rect: [-215, 60, -100, 245] }, stones: 0.7, seed: 4 });

  // --- the mountains round the edge: mixed woods, closed towards the top
  const rim = (x, z) => smoothstep(200, 222, Math.max(Math.abs(x), Math.abs(z)) + nz.fbm(x / 30, z / 30, 6) * 14);
  const far = (r, high) => both(open(r, high), rim);
  sow([{ name: 'tree.pine', params: { leaves: PINE } }, { name: 'tree.birch', weight: 0.75, params: { leaves: OAK, spread: 2.5 } }], { density: 0.022, spacing: 4.6, mask: both(far(2, 14), (x, z) => +(Math.hypot(x - 198, z - 146) > 47)), slope: [0, 46], scale: [0.9, 1.5], variants: 2, sink: 0.2, ...dry, seed: 51 });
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

/** Places an asset of the town if there is one by that name (the map also works without them). */
const put = (map, name, x, z, rotation = 0, o = {}) => hasAsset(name) && map.place(name, { x, z, rotation, sink: 0, ...o });

/** The town's own modules; missing ones are left out. Node has no import.meta.glob. */
async function townModules() {
  let mods;
  try { mods = Object.values(import.meta.glob('../src/game/town/*.js', { eager: true })); } catch {
    mods = await Promise.all(['buildings', 'roads', 'wires', 'signs', 'finds'].map((n) => import(/* @vite-ignore */ `../src/game/town/${n}.js`).catch(() => ({}))));
  }
  return Object.assign({}, ...mods);
}

const TURN = Math.PI / 2;
/** Street furniture: [name, x, z, rotation, params]. */
const STREET = [
  ['parcels', -84, 37.6, 0.1], ['parcels', -86.6, 34, 1.3], ['van', -90.5, 37, -TURN], ['mailbox', -73.4, 37.2, 0],
  ['scooter', -87.4, 37.6, 0.35, { box: 1 }], ['scooter', -53.6, 37, 0.2, { color: '#ef8f5a' }], ['scooter', -41.6, 47.4, 2.9, { color: '#e2604a', cover: 1 }],
  ['scooter', -40.2, 47.5, 3.3, { color: '#f2c14c', box: 1 }], ['scooter', 32.6, 35.4, -0.3, { color: '#7fa8dc' }], ['scooter', 13.8, 1, 1.9, { color: '#b9d06a', cover: 1 }],
  ['stall', -68, 38, 0], ['stall', -65, 38.2, 1, { color: '#f0b23e' }], ['stall', -57.4, 38, 2, { color: '#4fae9f' }], ['stall', -13.6, -17, 0.6, { color: '#7ba65a' }], ['stall', -13.8, -23, 0.2, { color: '#d9774a' }],
  ['bench', -27, -1.4, 0], ['bench', -33, 9.4, Math.PI], ['bench', -36.2, 4, TURN], ['bench', -10, -3, 0], ['bench', 70, 20.4, Math.PI], ['bench', 78, 20.4, Math.PI], ['bench', -38, 26, TURN],
  ['bin', -7.5, 34.6, 0], ['bin', 57.5, 20, 0], ['bin', -37.6, 29, 0], ['bin', 104.6, 24, 0], ['hoop', 60.8, 11, TURN], ['hoop', 87.2, 11, -TURN],
  ['planter', -61.4, 37, 0], ['planter', -72.4, 48, 0], ['planter', -59.4, 48, 0], ['planter', 17.6, 35, 0], ['planter', 35, 35, 0], ['planter', 44, 34.8, 0], ['planter', -27, 47.6, 0],
  ['planter', -30, 28.4, 0], ['planter', -22, 28.4, 0], ['planter', -14, 28.4, 0], ['planter', 104, 27.4, 0], ['planter', 120, 27.4, 0], ['planter', 12.8, -14.6, TURN], ['planter', 18, 9.4, 0],
  ['drying', 27, -20, TURN], ['drying', 33, 4, TURN], ['drying', -24, 60.5, 0], ['drying', -20, 61.6, 0], ['drying', -57, 57, TURN], ['tub', -92, -46, 0], ['tub', -56.6, -74, 0], ['tub', -9.8, 23.4, 0], ['tub', 95.4, 196.6, 0],
];

/** Trodden shortcuts of the town: between the backs of the houses, to the water, to the court. */
const SHORTCUTS = [
  [[-39.5, 14], [-56, 9], [-74, 5], [-90, 9], [-96.5, 24], [-94, 36]], [[-74, 5], [-84, -12], [-88, -22]], [[14, -5], [32, -7], [44, -3], [58, 4]],
  [[-76, 60], [-62, 68.5], [-38, 66.5], [-12, 65], [12, 62]], [[44, -3], [48, -22], [62, -30], [84, -30]],
];
/** Behind the houses: [asset, x, z, rotation, params]. All of it belongs to the settlement layer. */
const YARDS = [
  // between station and square: the common vegetable garden, bees, a seat by the water
  ...[[-70, 16], [-66.4, 16], [-62.8, 16], [-70, 13.2], [-66.4, 13.2], [-62.8, 13.2]].map(([x, z]) => ['village.bed', x, z, 0]), ...[-71, -68, -65, -62].map((x) => ['village.fence', x, 18.4, 0]),
  ['village.scarecrow', -59.4, 14.6, 0.4], ['village.washing', -81, 15.5, 0.2], ['village.hives', -88, 1, 1.2], ['village.haystack', -80.5, -2, 0], ['village.cart', -77, -2.6, 0.5], ['village.well', -56, 3.6, 0.3],
  ['town.bench', -90.6, -20, -2.2], ['village.goods', -76.4, 24.8, 0], ['village.washing', -58, 23.4, 0], ['town.tub', -52.4, 23.6, 0],
  // south of the inn, the workshop and the old house
  ['village.washing', -46, 61.4, 0], ['village.bed', -36.6, 62, 0], ['village.bed', -33, 62, 0], ['village.haystack', -70, 64.4, 0], ['village.hives', -53, 71, 2.8], ['village.goods', -52.4, 60.6, 2],
  ['village.cart', -5, 61, 2.6], ['village.bed', -2.6, 57.6, 0], ['village.bed', 1, 57.6, 0], ['village.well', -29, 70.6, 0], ['town.bench', -22, 69, 3.14], ['find.swing', -44, 71.6, 0.4],
  // east of the lane, towards the court
  ...[[37.4, 13], [41, 13], [37.4, 16], [41, 16]].map(([x, z]) => ['village.bed', x, z, 0]), ['village.washing', 36, -13.4, 0.9], ['village.haystack', 52, -14, 0], ['village.cart', 55.4, -12.6, 2.4], ['village.hives', 41, -27.6, 0.3],
  ['village.scarecrow', 44, 18.6, 2.6], ['town.bench', 63, -26.4, 0.2], ['village.goods', 30.2, 22, 0], ['village.bed', 33.4, -9.8, 0],
  // pennants over the square
  ['village.bunting', -36.6, 17, TURN], ['village.bunting', -36.6, 23.2, TURN], ['village.bunting', -3.2, 2, TURN], ['village.bunting', -3.2, 8.2, TURN], ['village.bunting', -16, -3.6, 0], ['village.bunting', -22.2, -3.6, 0],
];

/** Houses, hall, bridges, poles and lamps, and everything that stands about in the streets. */
function town(map, mods) {
  const t = map.terrain, { y } = HALL, taken = [...Object.values(PEOPLE), BUS_STOP, ...STREET.map(([, x, z]) => ({ x, z }))];
  const free = (x, z, r = 1.4) => taken.every((p) => Math.hypot(p.x - x, p.z - z) > r) && LOTS.every((l) => l.hw * l.hd > 260 || outside(l, x, z) > 0.2) && GRADED.every(([line, w]) => line === ROAD || near(line, x, z).d > w + 0.6);
  mods.placeBuildings?.(map);
  for (const yard of [HALL.west, HALL.east]) { // low fences, open towards the middle
    const s = Math.sign(yard.x - HALL.x), z0 = yard.z - yard.d / 2, z1 = yard.z + yard.d / 2;
    for (let i = 0; i < 4; i++) { const x = yard.x + s * (yard.w / 2 - 1.5 - i * 3); put(map, 'town.fence', x, z1, 0, { y }); if (i < 3) put(map, 'town.fence', x, z0, 0, { y }); }
    for (let i = 0; i < 3; i++) put(map, 'town.fence', yard.x + (s * yard.w) / 2, z0 + 2 + i * 3, TURN, { y });
  }
  for (const b of PAVILIONS) put(map, 'town.pavilion', b.x, b.z, { bridge: TURN, square: -TURN / 2, tea: Math.PI + 0.5 }[b.id] ?? 0, { y: b.y });
  put(map, 'town.busStop', BUS_STOP.x, BUS_STOP.z, BUS_STOP.rotation);
  put(map, 'town.repeller', SPOTS.repeller.x, SPOTS.repeller.z, 0.3);
  MARKERS.forEach(([x, z], i) => put(map, 'town.marker', x, z, Math.atan2(x - 10, z - 10), { seed: i }));
  for (const [name, x, z, rotation, params] of STREET) put(map, `town.${name}`, x, z, rotation, { params, seed: Math.abs(Math.round(x)) % 3 });

  for (const [name, x, z, rotation, params] of YARDS) if (free(x, z, 0.5)) put(map, name, x, z, rotation, { params, seed: 1 + (Math.abs(Math.round(x + z)) % 4), sink: 0.03 });

  // The old camphor of the square, vegetable plots behind the houses, wheat beside the hall road.
  const row = (crop, x, z, a) => put(map, 'plant.croprow', x, z, a, { sink: 0.06, params: { crop }, seed: Math.abs(Math.round(x * 3 + z)) % 3, collide: false });
  map.place('tree.elder', { x: -30, z: 4, scale: 0.62, seed: 2, collide: true, sink: 0.1, params: { leaves: ['#2f7048', '#64a848', '#b4d95e'] } });
  for (const [x0, z0, nx, nz, crop] of [[-42, 60.6, 3, 4, 'cabbage'], [-78, 21, 3, 3, 'leek'], [34, -21, 2, 5, 'cabbage'], [21, 17, 3, 3, 'leek'], [88, 46, 11, 13, 'wheat'], [36, 48, 8, 9, 'wheat'], [-14, 50, 2, 6, 'cabbage']]) {
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = x0 + i * 3.1, z = z0 + j * 1.15; if (free(x, z, 1.8) && near(ROAD, x, z).d > 7 && near(TEA_ROAD, x, z).d > 4.5) row(crop, x, z, 0); }
  }

  // Poles on the south side of the road, lamps on the north side, lanterns in the lane and round the square.
  const poles = [], bridge = (x, z) => Math.hypot(x - ROAD_BRIDGE.x, z - ROAD_BRIDGE.z) < 13;
  walk(ROAD, 28, 5.6, (x, z, a) => { if (!bridge(x, z) && Math.abs(x) < 215) poles.push({ x, z, y: t.heightAt(x, z), rotation: a }); }, 20);
  for (const [i, p] of poles.entries()) {
    const door = () => BUILDINGS.some((b) => Math.abs(b.x - p.x) < b.w / 2 + 0.6 && Math.abs(b.z - p.z) < 14);
    for (let k = 0; k < 14 && (door() || !free(p.x, p.z, 1.6)); k++) p.x += 1.2;
    p.y = t.heightAt(p.x, p.z);
    put(map, 'town.pole', p.x, p.z, p.rotation, { y: p.y, params: { transformer: +(i % 4 === 2), box: i % 2, note: +(i % 3 === 1) } });
  }
  walk(ROAD, 28, -5, (x, z, a) => { if (inTown(x, z) && !bridge(x, z) && free(x, z)) put(map, 'town.lamp', x, z, a - TURN); }, 6);
  const lantern = { params: { kind: 'lane' } };
  walk(OLD_LANE, 17, 2.6, (x, z) => { if (free(x, z)) put(map, 'town.lamp', x, z, 0, lantern); }, 14);
  for (const [x, z] of [[-37.5, -3.5], [-2.5, -3.5], [-37.5, 27.5], [-49, -66], [-60, -74], [-104, -184], [-84, -196], [96, 27], [128, 25]]) put(map, 'town.lamp', x, z, 0, lantern);

  // The stream is walled where the town is near (the bank behind is filled up in sculpt).
  for (let i = 1; i < map.stream.length; i++) {
    const [ax, az, ah] = map.stream[i - 1], [bx, bz, bh] = map.stream[i], x = (ax + bx) / 2, z = (az + bz) / 2, l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l;
    if (!walled(x, z) || bridge(x, z) || Math.hypot(x - BRIDGE.x, z - BRIDGE.z) < 4) continue;
    put(map, 'town.wall', x + dz * WALL, z - dx * WALL, Math.atan2(-dz, dx) + Math.PI, { y: (ah + bh) / 2 + QUAY, params: { length: 4.5, height: 0.3, depth: 3 } });
  }
  return poles;
}

/** Rows of tea along the contour lines: lines of even distance, traced over the hill from one another. */
function teaRows(map) {
  const name = hasAsset('town.tealeaf') ? 'town.tealeaf' : 'bush.hedge', L = 3, GAP = 2.3, t = map.terrain, nz = new Noise(31), grid = new Map(), r = rng('tea');
  const key = (x, z) => Math.floor(x / GAP) * 4096 + Math.floor(z / GAP);
  const clear = (x, z, gap, self) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of grid.get(key(x + i * GAP, z + j * GAP)) ?? []) if (p[2] !== self && Math.hypot(p[0] - x, p[1] - z) < gap) return false;
    return true;
  };
  const ok = (x, z) => {
    if (regionAt(x, z)?.id !== 'tea' || t.slopeAt(x, z) > 32 || nz.fbm(x / 34, z / 34, 2, { octaves: 2 }) < -0.22) return false;
    if (map.scatterer.clearings.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.9)) return false;
    return !GRADED.some(([line, w]) => near(line, x, z).d < w + 0.7) && !LOTS.some((l) => outside(l, x, z) < 2);
  };
  const along = (x, z) => { const n = t.normalAt(x, z), l = Math.hypot(n.x, n.z) || 1; return [n.z / l, -n.x / l]; };
  let id = 0;
  const seeds = [[52, 172]];
  for (let i = 0; i < 260; i++) seeds.push([r.range(-10, 130), r.range(100, 226)]);
  while (seeds.length) {
    const [sx, sz] = seeds.shift();
    if (!ok(sx, sz) || !clear(sx, sz, GAP * 0.98, -1)) continue;
    id++;
    for (const dir of [1, -1]) {
      let x = sx, z = sz, [ux, uz] = along(x, z);
      ux *= dir; uz *= dir;
      for (let n = 0; n < 14; n++) {
        let [vx, vz] = along(x, z);
        if (vx * ux + vz * uz < 0) { vx = -vx; vz = -vz; }
        const nx = x + vx * L * 0.96, nz2 = z + vz * L * 0.96, mx = (x + nx) / 2, mz = (z + nz2) / 2;
        if (vx * ux + vz * uz < 0.8 || !ok(mx, mz) || !ok(nx, nz2) || !clear(mx, mz, GAP * 0.86, id) || !clear(nx, nz2, GAP * 0.86, id)) break;
        const rise = Math.atan2(t.heightAt(nx, nz2) - t.heightAt(x, z), L);
        map.place(name, { x: mx, z: mz, rotation: Math.atan2(-vz, vx), sink: 0.12 + Math.abs(rise) * 0.8, seed: r.int(1, 3), collide: false, tint: r.range(0.92, 1.08), ...(name === 'bush.hedge' ? { scale: 1.3 } : {}) });
        t.paint('grass', { x: mx, z: mz, radius: 2, falloff: 0.5 }, -0.85);
        for (const p of [[x, z, id], [mx, mz, id], [nx, nz2, id]]) { const k = key(p[0], p[1]); grid.has(k) ? grid.get(k).push(p) : grid.set(k, [p]); }
        for (const s of [1, -1]) seeds.push([mx - vz * GAP * s, mz + vx * GAP * s]);
        x = nx; z = nz2; ux = vx; uz = vz;
      }
    }
  }
}

/** Steps, fords, tunnels, the sluice: things of the ground itself. */
function stonework(map) {
  const t = map.terrain, r = rng('stonework');
  walk(STEPS, 0.5, 0, (x, z, a) => put(map, 'town.step', x, z, a + r.range(-0.04, 0.04), { y: t.heightAt(x, z) - 0.03, seed: r.int(1, 4), tint: r.range(0.94, 1.05) }));
  const terrace = { x: -95, z: -188 };
  for (let i = -3; i <= 2; i++) for (let j = 0; j < 3; j++) {
    if (Math.abs(i + 0.5) > 2 && j === 0) continue;
    map.place('stone.flags', { x: terrace.x + (i + 0.5) * 4.02, z: terrace.z + 3.4 - j * 4.02, rotation: r.int(0, 3) * Math.PI / 2, seed: r.int(1, 3), sink: 0, collide: false });
  }
  for (const [x, z, a] of FORDS) map.place('stone.stepping', { x, z, y: map.waterLevelAt(x, z) + 0.02, rotation: a, seed: 2, scale: 1.15, params: { length: 7, count: 7, size: 0.52, top: '#cfc6b2', base: '#8d8675' } });
  for (const { x, z, y, yaw, line } of TUNNELS) {
    t.paint('grass', { x, z, radius: 9, falloff: 0.3 }, -1);
    stroke(t, 'grass', line, { width: 13, falloff: 0.2 }, -1);
    map.place('gate.tunnel', { x, z, y, rotation: yaw });
  }
  const [a, b] = [RIVER[1], RIVER[2]];
  map.place('gate.weir', { x: a[0] + 0.8, z: a[1] - 1.6, y: 33, rotation: Math.atan2(b[0] - a[0], b[1] - a[1]) });
  // The lookout: a flat rock with a bench.
  map.place('rock.slab', { x: SPOTS.lookout.x + 5.4, z: SPOTS.lookout.z + 4.2, scale: 1.6, seed: 2, sink: 0.2, params: STONE });
  put(map, 'town.bench', SPOTS.lookout.x + 1.6, SPOTS.lookout.z + 3, 0.9);
  // Stone eggs: the nest in the quarry and three that rolled away.
  const { x, z } = SPOTS.eggs;
  for (const [dx, dz, k, seed] of [[6, -2, 1.7, 1], [7.4, 0.6, 1.25, 2], [5.4, 1.4, 1.1, 3], [8.2, -2.6, 1.0, 2], [4.3, -3.4, 0.8, 1], [6.4, 3.4, 0.7, 3], [-7, 9, 0.9, 2], [-6, -13, 0.7, 1], [-1, -15, 0.8, 3]]) {
    map.place('rock.egg', { x: x + dx, z: z + dz, scale: k, seed, rotation: dx, sink: 0.08 });
  }
}

/** The faces of the quarry: ochre cliffs on two benches, fallen blocks, a spire that marks it from afar. */
function quarry(map) {
  const face = { width: 26, height: 20, depth: 9, base: '#c08243', top: '#f0d09a', strata: '#a06c3c', grass: '#8fbb4c', grassAmount: 0.12 };
  for (const [a, r, y, k, seed] of [[0.62, 26, 38.6, 0.62, 1], [1.24, 25.4, 38.6, 0.68, 2], [1.86, 25.6, 38.6, 0.64, 3], [2.46, 26.4, 38.6, 0.58, 4], [1.0, 36.5, 47.4, 0.6, 3], [1.62, 36.8, 47.4, 0.66, 1], [2.2, 36.5, 47, 0.56, 2]]) {
    map.place('rock.bluff', { x: 198 + Math.sin(a) * r, z: 146 + Math.cos(a) * r, y, scale: k, rotation: a + Math.PI, seed, params: face });
  }
  map.place('gate.derrick', { x: 190, z: 161, rotation: 2.2, sink: 0.05 });
  for (const [x, z, a, k] of [[195, 163, 0.4, 1], [186, 156.5, 1.9, 0.8], [206, 128, 2.6, 1.1], [172, 158, 0.9, 0.9]]) map.place('rock.cut', { x, z, rotation: a, scale: k, seed: Math.round(x) % 3, sink: 0.05 });
  for (const [x, z, k, seed] of [[182, 166, 1.5, 1], [212, 124, 1.2, 2], [177, 119, 1.0, 3]]) map.place('rock.spire', { x, z, scale: k, seed, sink: 0.2, rotation: x, params: { base: '#b9834c', top: '#f0d3a2', lichenAmount: 0.05 } });
}

/** Lawns: round the homes of the yaoguai (they are knee-high), beside the paths, in the glades and in town. */
const LAWN = 0.4; // of the height of the sward
function mow(map) {
  const grow = map.sward.bind(map), discs = [...HOMES.map(([x, z]) => [x, z, 11]), ...map.glades.map(([x, z]) => [x, z, 5]), ...FIGHTS.map(({ x, z }) => [x, z, 8]), [SPOTS.bambooClearing.x, SPOTS.bambooClearing.z, 13], [SPOTS.eggs.x, SPOTS.eggs.z, 10], ...[...FINDS, ...PAPERS, ...GUIDES].map(({ x, z, r = 1.6 }) => [x, z, r + 3])];
  map.sward = () => {
    const s = grow();
    if (!s) return s;
    const { res, size, height, tall, short, bloom } = s, n = res, step = size / n, half = size / 2, lawn = new Float32Array(n * n), nz = new Noise(77);
    const each = (x0, z0, x1, z1, fn) => {
      for (let j = Math.max(0, Math.floor((z0 + half) / step)); j <= Math.min(n - 1, (z1 + half) / step); j++) for (let i = Math.max(0, Math.floor((x0 + half) / step)); i <= Math.min(n - 1, (x1 + half) / step); i++) fn(j * n + i, i * step - half, j * step - half);
    };
    for (const [x, z, r] of discs) each(x - r - 6, z - r - 6, x + r + 6, z + r + 6, (k, px, pz) => { lawn[k] = Math.max(lawn[k], 1 - smoothstep(r - 1, r + 5, Math.hypot(px - x, pz - z) + nz.noise3(px / 4, pz / 4, 1) * 2)); });
    for (const [line, w] of GRADED) for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i], r = w + 8, seg = [line[i - 1], line[i]];
      each(Math.min(ax, bx) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(az, bz) + r, (k, px, pz) => { // here a wide verge, there the tall grass comes up to the path
        const wide = smoothstep(-0.25, 0.3, nz.noise3(px / 22, pz / 22, 2)), d = near(seg, px, pz).d;
        lawn[k] = Math.max(lawn[k], 0.85 * (1 - smoothstep(w + 0.4 + wide * 2, w + 2 + wide * 6, d)));
      });
    }
    each(-130, -66, 150, 84, (k, px, pz) => { if (inTown(px, pz)) lawn[k] = Math.max(lawn[k], 0.8 + 0.2 * nz.noise3(px / 9, pz / 9, 3)); });
    for (let k = 0; k < n * n; k++) if (lawn[k] > 0) {
      const a = lawn[k];
      height[k] = lerp(height[k], Math.min(height[k], LAWN), a); tall[k] *= 1 - a; short[k] = Math.max(short[k], a * 0.7); bloom[k] *= 1 - a * 0.35;
    }
    return s;
  };
}

/** Places that the story fights in: nothing grows there. */
const FIGHTS = [{ ...SPOTS.firstFight, r: 6 }, { ...SPOTS.firstPact, r: 6 }];

export default async function build(map) {
  const stream = sculpt(map), t = map.terrain, mods = await townModules();
  map.stream = stream;
  // --- ground: trodden earth, bare lots, ochre rubble in the quarry
  for (const line of SHORTCUTS) stroke(t, 'dirt', line, { width: 1.5, falloff: 0.7, noise: { scale: 3, amount: 0.4, seed: 8 } }, 0.9);
  for (const line of Object.values(TRAILS)) stroke(t, 'dirt', line, { width: 2.3, falloff: 0.6, noise: { scale: 3, amount: 0.35, seed: 5 } }, 0.95);
  stroke(t, 'dirt', STEPS, { width: 3.2, falloff: 0.6, noise: { scale: 3, amount: 0.4, seed: 6 } }, 0.8);
  for (const [line, w] of [[ROAD, 7.4], [TEA_ROAD, 4.6], [OLD_LANE, 3.8]]) stroke(t, 'dirt', line, { width: w, falloff: 0.2 }, 1);
  for (const l of LOTS) t.paint('dirt', { rect: [l.x - l.hw, l.z - l.hd, l.x + l.hw, l.z + l.hd], falloff: 0.6 }, 0.9);
  t.paint('grass', { rect: [-108, -203, -82, -182.5], falloff: 0.8 }, -1);
  t.paint('dirt', { x: 198, z: 146, radius: 44, falloff: 0.5, noise: { scale: 12, amount: 0.8, seed: 7 } }, 0.85);

  mods.pave?.(map);

  map.colors({ grassA: '#8fc748', grassB: '#5ea33e', grassDry: '#c3cd62', dirt: '#dac598', dirtDark: '#bfa273', sand: '#dccda2', rockA: '#ecd0a0', rockB: '#cda06a', forestFloor: '#7da18a' }, { shallow: '#8fd8c8', deep: '#2f86a0' });
  map.grass({ height: 0.46, tip: '#d2e67e', patches: { tall: 0.3, dry: 0.4, bloom: 0.3 } });
  keepFree(map);
  stonework(map);
  quarry(map);
  mods.placeFinds?.(map);
  const poles = town(map, mods);
  teaRows(map);
  plant(map);
  for (const layer of [mods.createRoads, mods.createWires && ((ctx) => mods.createWires(ctx, poles)), mods.createSigns]) if (layer) map.layer(layer);
  mow(map);
  // The feet of the ranges lie far below the rim of the map, and with them the mist that hides them: seen over the rim it
  // would look like a lake.
  map.horizon({ level: -55, layers: 3, distance: [520, 3200], height: [215, 550], roughness: 0.3, mesa: 0, gaps: 0.35, forest: 0.7, haze: [0, 0.16], colors: { grass: '#7cb350', forest: '#3f7f58', rock: '#a9b7ba', rockDark: '#8198a6' }, seed: 4 });
  map.environment({
    time: 7.5, shadowFar: 420,
    look: { fog: { color: '#7fb0e2', density: 0.0009, heightFalloff: 0.006, max: 0.7 }, sky: { zenith: '#4a9be8', horizon: '#d3ecf6' }, clouds: { cover: 0.4, soft: 0.8 } },
  });
  map.lightShafts({ area: { x: -74, z: 160, radius: 26 }, count: 12, strength: 0.5, seed: 3 });
  map.lightShafts({ area: { x: -86, z: -130, radius: 26 }, count: 9, strength: 0.4, seed: 4 });
  map.atmosphere({ streaks: 0.12 });
  map.sound();
  map.view({ position: [GATE.x, GATE.y + 0.8, GATE.z], target: [20, 10, 0] });
  // Birds in the trees, a heron or two, butterflies, dragonflies and fish; the ground is left to the yaoguai.
  const lean = isMobileTier();
  map.wildlife({ herds: false, hoppers: false, prowlers: false, migration: false, coveys: lean ? false : 5, waders: lean ? false : 3, soarers: lean ? false : 1, songbirds: lean ? 4 : 7, butterflies: { scale: 1.5 }, seed: 7 });
}
