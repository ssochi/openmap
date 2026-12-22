// Benchmark scene 2 - "vista": a wind-worn ledge high above a broad valley. A river winds from the snow
// range through meadows and woods, passes under a broken stone arcade and ends in a lake; the arcade leads
// to a rocky butte crowned by a ruined ring of arches. Table lands frame both sides, ranges fade into blue
// haze. Original layout (see docs/benchmark.md).
import { Quaternion, Vector3 } from 'three';
import { defineAsset, hasAsset } from '../src/assets/index.js';
import { distToPolyline } from '../src/world/Terrain.js';
import { Noise, PolyMesh, Vert, clamp, color, lerp, rng, smoothstep } from '../src/modeler/index.js';

export const config = { size: 1536, resolution: 1025, seed: 33 };

// ------------------------------------------------------------------ the arcade (map-local asset)
//
// One bay of the arcade, block by block: its left pier stands on the origin (walkers bump into that one), the
// arch spans BAY metres along +X. The stock ruins stop drawing at
// 170 m; this one is the landmark of the whole valley, so it is drawn up to 1.5 km with levels of its own.
const BAY = 13.2, PIER = 3.4, DEPTH = 3.2, SPRING = 12.6, RING = 1.15, DECK = 20.4;
const OPENING = (BAY - PIER) / 2;

/** state: 'whole' | 'left' (only the left springer stands) | 'pier' (a lone pier at the left end). */
function arcadeBay(p, level) {
  const m = new PolyMesh();
  m.materialSlot({ color: '#ffffff', softness: 0.09 });
  const r = rng(`arcade:${p.state}`), nz = new Noise(77);
  const low = color('#a39a86'), high = color('#efe6d0'), moss = color('#7d9350');
  // A block turned by `a` around z; bevelled edges only close up.
  const block = (x, y, hx, hy, hz, a = 0, taper = 0) => {
    const tone = r.range(-0.1, 0.1), dz = r.range(-0.07, 0.07), mossy = r.chance(0.35);
    if (level === 1) { hx += 0.02; hy += 0.02; }
    const c = Math.cos(a), s = Math.sin(a), b = level === 0 ? 0.11 : 0;
    const vert = (sx, sy, sz, ix, iy, iz) => {
      const lx = sx * (hx - ix) * (1 + taper * sy), ly = sy * (hy - iy);
      const v = new Vert(new Vector3(x + lx * c - ly * s, y + lx * s + ly * c, sz * (hz - iz) + dz));
      const lift = clamp(0.42 + (v.p.y / DECK) * 0.4 + tone + nz.noise3(v.p.x * 0.3, v.p.y * 0.22, v.p.z * 0.3) * 0.22);
      v.col = low.clone().lerp(high, lift);
      if (mossy && sy > 0) v.col.lerp(moss, 0.55);
      return v;
    };
    const S = [-1, 1];
    // Three rings of corners: each corner has one vertex per adjacent face, inset by the bevel.
    const cx = {}, cy = {}, cz = {};
    for (const i of S) for (const j of S) for (const k of S) {
      const id = `${i}${j}${k}`;
      cx[id] = vert(i, j, k, 0, b, b);
      cy[id] = b ? vert(i, j, k, b, 0, b) : cx[id];
      cz[id] = b ? vert(i, j, k, b, b, 0) : cx[id];
    }
    const quad = (A, sign) => m.addFace(sign > 0 ? A : A.reverse());
    for (const i of S) {
      quad([cx[`${i}-1-1`], cx[`${i}1-1`], cx[`${i}11`], cx[`${i}-11`]], i);
      quad([cy[`-1${i}-1`], cy[`-1${i}1`], cy[`1${i}1`], cy[`1${i}-1`]], i);
      quad([cz[`-1-1${i}`], cz[`1-1${i}`], cz[`11${i}`], cz[`-11${i}`]], i);
      if (!b) continue;
      for (const j of S) {
        quad([cx[`${i}${j}-1`], cy[`${i}${j}-1`], cy[`${i}${j}1`], cx[`${i}${j}1`]], i * j);
        quad([cy[`-1${i}${j}`], cz[`-1${i}${j}`], cz[`1${i}${j}`], cy[`1${i}${j}`]], i * j);
        quad([cx[`${i}-1${j}`], cx[`${i}1${j}`], cz[`${i}1${j}`], cz[`${i}-1${j}`]], i * j);
        for (const k of S) quad([cx[`${i}${j}${k}`], cy[`${i}${j}${k}`], cz[`${i}${j}${k}`]], i * j * k);
      }
    }
  };
  const stump = p.state === 'pier';
  for (const s of stump ? [-1] : [-1, 1]) {
    // Neighbouring bays share a pier: each one lays its own half unless the other bay is missing.
    const x = (s * BAY) / 2, broken = p.state === 'left' && s > 0;
    const top = broken ? SPRING * 0.72 : stump ? SPRING * 0.86 : SPRING;
    if (level === 2) { block(x, (top - 9) / 2, PIER / 2, (top + 9) / 2, DEPTH / 2); }
    else {
      for (let y = -9, i = 0; y < top - 0.3; i++) {
        const h = Math.min(y < 0 ? 3 : r.range(1.15, 1.7), top - y), wide = y < 1.4 ? 0.3 : 0;
        if (y < 0 || i % 2) block(x, y + h / 2, PIER / 2 + wide, h / 2, DEPTH / 2 + wide);
        else {
          const k = r.range(0.35, 0.65) * PIER;
          block(x - PIER / 2 + k / 2, y + h / 2, k / 2, h / 2, DEPTH / 2);
          if (!((broken || stump) && y + h > top - 0.4)) block(x + k / 2, y + h / 2, (PIER - k) / 2, h / 2, DEPTH / 2);
        }
        y += h;
      }
    }
    if (!broken && !stump) block(x, SPRING + 0.3, PIER / 2 + 0.35, 0.42, DEPTH / 2 + 0.35); // impost
  }
  if (stump) return m.translate(BAY / 2, 0, 0);
  // The ring of wedge stones, then the wall above it, then the water channel on top.
  const N = level === 2 ? 5 : 11, keep = p.state === 'left' ? Math.round(N * 0.36) : N;
  const mid = OPENING + RING / 2, y0 = SPRING + 0.7;
  for (let i = 0; i < keep; i++) {
    const a = Math.PI * (1 - (i + 0.5) / N);
    block(Math.cos(a) * mid, y0 + Math.sin(a) * mid, (mid * Math.PI) / N / 2, RING / 2, DEPTH / 2 + 0.12, a - Math.PI / 2, 0.1);
  }
  const outer = OPENING + RING * 0.8, rows = level === 2 ? 2 : 4, rowH = (DECK - 1.1 - y0) / rows;
  for (const s of p.state === 'left' ? [-1] : [-1, 1]) {
    for (let j = 0; j < rows; j++) {
      const y = y0 + rowH * (j + 0.5), dy = Math.max(0, y - y0 - rowH * 0.3);
      const inner = dy < outer ? Math.sqrt(outer * outer - dy * dy) : 0;
      let from = BAY / 2, to = inner;
      if (p.state === 'left') to = Math.max(to, 2.2 + j * 0.9 + r.range(-0.6, 0.6)); // ragged edge
      if (from - to < 0.4) continue;
      const n = level === 2 ? 1 : Math.max(1, Math.round((from - to) / 2.2));
      const w = (from - to) / n;
      for (let i = 0; i < n; i++) block(s * (from - w * (i + 0.5)), y, w / 2, rowH / 2, DEPTH / 2 - 0.12);
    }
  }
  const end = p.state === 'left' ? -3.4 : BAY / 2, slabs = level === 2 ? 1 : 4, w = (end + BAY / 2) / slabs;
  for (let i = 0; i < slabs; i++) {
    const x = -BAY / 2 + w * (i + 0.5);
    block(x, DECK - 0.75, w / 2, 0.42, DEPTH / 2 + 0.4);
    if (level < 2 && r.chance(0.72)) block(x + r.range(-0.3, 0.3), DECK + 0.05, w * 0.36, r.range(0.25, 0.6), DEPTH / 2);
  }
  return m.translate(BAY / 2, 0, 0);
}

if (!hasAsset('ruin.arcade')) {
  defineAsset('ruin.arcade', {
    description: 'One bay of a tall ruined arcade (13.2 m between piers, 20 m high), landmark of bench-vista.',
    radius: 2.2, drawDistance: 1500, lodDistance: 110,
    lod: { levels: [(poly, p) => arcadeBay(p, 1), (poly, p) => arcadeBay(p, 2)], castShadow: [true, true, true] },
    params: { state: 'whole' },
    build: (p) => arcadeBay(p, 0),
  });
}

// ------------------------------------------------------------------ the map

const bump = (v, c, w) => Math.exp(-(((v - c) / w) ** 2));
const BUTTE = { x: 58, z: 122 };
// Course of the river from the pass to the lake.
const RIVER = [[30, -640], [44, -540], [20, -450], [58, -350], [92, -262], [66, -176], [4, -112], [-30, -40], [8, 24], [-6, 88], [-62, 138], [-92, 200], [-58, 262], [10, 276], [70, 296], [108, 306]];

export default function build(map) {
  const t = map.terrain;

  // --- big shapes. Regions are signed distances (m, positive inside) with a wandering edge `w`.
  const nz = new Noise(5);
  const regions = {
    // Rim of the southern high ground: our ledge juts out at x = 0, a second headland closes the left side.
    south: (x, z, w) => z - (524 - 58 * bump(x, 2, 40) - 95 * bump(x, -215, 85) - 60 * bump(x, 330, 120)) + w * 12,
    west: (x, z, w) => -175 - x + 60 * bump(z, 235, 70) - 110 * bump(z, 40, 70) + w * 46 + Math.min(0, 330 - z) * 1.2 + Math.min(0, z + 190) * 0.9,
    east: (x, z, w) => x - 236 + 40 * bump(z, 40, 60) - w * 50 + Math.min(0, 350 - z) * 0.8 + Math.min(0, z + 260) * 0.8,
    butte: (x, z, w) => 42 - Math.hypot(x - BUTTE.x, z - BUTTE.z) + w * 10,
  };
  const mesa = (cx, cz, r, s) => (x, z, w) => (Math.abs(x - cx) > r * 2 ? -99 : r - Math.hypot(x - cx, (z - cz) * s) + w * r * 0.6);
  // Cliff profile across an edge: scree foot, lower wall, a ledge, upper wall.
  const cliff = (d) => 0.1 * smoothstep(-26, 0, d) + 0.46 * smoothstep(0, 9, d) + 0.06 * smoothstep(9, 22, d) + 0.38 * smoothstep(20, 29, d);
  const scarp = (d) => 0.12 * smoothstep(-18, 0, d) + 0.88 * smoothstep(0, 13, d); // one sheer wall
  const tables = [
    [regions.west, 47, cliff], [regions.east, 78, cliff], [(x, z, w) => regions.east(x, z, w) - 130, 112, cliff], [regions.butte, 60, scarp],
    [mesa(215, -205, 62, 1.3), 66, cliff], [mesa(-95, -265, 58, 1.4), 72, cliff], [mesa(-330, -90, 80, 1.2), 84, cliff],
    [regions.south, 90, scarp], [(x, z, w) => regions.south(x, z, w) - 120, 112, cliff],
  ];
  const valley = (z) => 23 + clamp((260 - z) / 660) * 26;
  t.apply((x, z) => {
    const w = nz.fbm(x / 120, z / 120, 0, { octaves: 2 }) + nz.fbm(x / 34, z / 34, 7, { octaves: 2 }) * 0.3;
    const floor = valley(z);
    let h = floor;
    for (const [region, top, profile] of tables) {
      const d = region(x, z, w);
      if (d > -26) h = Math.max(h, lerp(floor, top, profile(d)));
    }
    return h;
  });
  t.noise({ amplitude: 6, scale: 150, octaves: 3, seed: 2 });
  // The far side: wooded front hills, the snow range behind them with a pass where the river comes from.
  t.mountain({ x: -330, z: -400, radius: 250, height: 74, peaks: 4, stretch: 2.0, angle: 0.15, roughness: 0.4, seed: 9 });
  t.mountain({ x: 400, z: -420, radius: 260, height: 66, peaks: 3, stretch: 2.0, angle: -0.3, roughness: 0.4, seed: 10 });
  t.mountain({ x: -400, z: -660, radius: 440, height: 225, peaks: 4, stretch: 1.7, angle: 0.1, roughness: 0.5, seed: 5 });
  t.mountain({ x: 560, z: -660, radius: 440, height: 190, peaks: 4, stretch: 1.8, angle: -0.35, roughness: 0.5, seed: 7 });
  // The river has cut its pass: ease the ground down to a gently falling bed.
  const bed = (z) => valley(z) + 0.09 * Math.max(0, -400 - z) - 1;
  t.apply((x, z, h) => Math.min(h, bed(z)), { points: RIVER.slice(0, 9), width: 150, falloff: 0.8 });
  // The ledge dips towards its lip, so the valley opens below the eye.
  t.apply((x, z, h) => (h > 84 ? h - 3.6 * smoothstep(500, 478, z) : h), { x: 2, z: 482, radius: 34, falloff: 0.3 });
  t.crags({ amplitude: 6, scale: 22, seed: 1, area: (x, z) => (z > -420 ? 1 : 0.4) });
  t.smooth({ iterations: 1, strength: 0.5 });
  t.rockSlope = 39;
  t.rockStyle = { strata: 0.3, blocks: 0.5 };
  t.snowLine = 225;

  map.colors({ grassA: '#7fc447', grassB: '#63ad3c', grassDry: '#9fc653', rockA: '#cdc4ac', rockB: '#948e7e', dirt: '#c2ab78', dirtDark: '#9a8457' });

  // --- water: the river is the line the eye follows from the lake up to the pass.
  map.lake({ x: 108, z: 306, radius: 50, depth: 5, irregularity: 0.4, level: 20.5, seed: 2 });
  map.river({ points: RIVER, width: 17, depth: 1.7, banks: 9, sand: 0.7 });

  // --- trails (trees keep clear of them). trail() follows the ground, ramp() lays an even slope through [x, z, height] points where it is too steep.
  // `fill` and `cut` are the slopes of the bank below the trail and of the cutting above it.
  const trails = [];
  const trail = (points, width = 2.8) => { trails.push(points); t.path({ points, width }); };
  const ramp = (points, width, fill = 0.7, cut = 1.1) => {
    trails.push(points);
    t.apply((x, z, old) => {
      let best = Infinity, h = 0;
      for (let i = 1; i < points.length; i++) {
        const [ax, az, ah] = points[i - 1], [bx, bz, bh] = points[i];
        const f = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2));
        const d = Math.hypot(x - lerp(ax, bx, f), z - lerp(az, bz, f));
        if (d < best) { best = d; h = lerp(ah, bh, f); }
      }
      const off = Math.max(0, best - width * 0.9);
      return clamp(old, h - off * fill, h + off * cut);
    }, { points, width: 150, falloff: 0 });
    t.paint('dirt', { points, width, falloff: 0.5, noise: { scale: 3, amount: 0.3, seed: 5 } });
  };
  // The way up the butte winds around its far side; the ground inside the bend is filled up to the trail.
  const turn = (f) => 1.75 + 2.6 * f, reach = (f) => lerp(47, 29, f * f * (1.6 - 0.6 * f)), rise = (f) => lerp(27.5, 59.6, f);
  const climb = Array.from({ length: 19 }, (_, i) => {
    const f = i / 18, a = turn(f);
    return [BUTTE.x + Math.sin(a) * reach(f), BUTTE.z + Math.cos(a) * reach(f), rise(f)];
  });
  t.apply((x, z, h) => {
    const dx = x - BUTTE.x, dz = z - BUTTE.z, a = Math.atan2(dx, dz), f = ((a < 0 ? a + Math.PI * 2 : a) - 1.75) / 2.6;
    return f < 0 || f > 1 || Math.hypot(dx, dz) > reach(f) ? h : Math.max(h, rise(f));
  }, { ...BUTTE, radius: 52, falloff: 0 });
  ramp(climb, 3.2, 2.6, 2.6);
  ramp([[-6, 584, 90], [-52, 566, 86], [-92, 528, 72], [-112, 482, 56], [-108, 440, 41], [-92, 408, 29]], 3);
  trail([[-92, 408], [-86, 376], [-96, 348], [-112, 326]]);
  ramp([[-112, 326, 24], [-134, 304, 28], [-160, 282, 38], [-170, 256, 47]], 3);
  trail([[-170, 256], [-160, 232], [-140, 214]]);
  trail([[62, 366], [40, 330], [26, 306]]);
  trail([[60, 250], [96, 240], [122, 196], climb[0].slice(0, 2)]);

  map.environment({
    time: 9.2,
    sun: { elevation: 34, azimuth: 116 },   // side light from the right: lit and shaded faces everywhere
    shadowFar: 1700,                         // mountains shade themselves and the valleys
    fogScale: 1,
    look: {
      // Aerial perspective: the haze is bluer and darker than the horizon sky, so far ranges
      // read as blue silhouettes instead of washing out to white.
      fog: { color: '#7fabdd', sunColor: '#cfe0ea', density: 0.0012, heightFalloff: 0.003, max: 0.74 },
      sky: { zenith: '#4d9ae6', horizon: '#cfe8f6' },
      clouds: { cover: 0.42, soft: 0.8, scale: 800 },
    },
  });
  map.horizon({ layers: 3, distance: [1700, 6500], height: [260, 780], snowLine: 620, seed: 3 });

  // --- the arcade: from the western table land over the river to the butte, some bays long gone.
  const A = [-168, 200], along = Math.atan2(A[1] - BUTTE.z - 4, BUTTE.x - 40 - A[0]);
  ['whole', 'whole', 'left', null, 'pier', 'whole', 'whole', 'whole', 'left', null, 'pier', 'whole', 'whole'].forEach((state, i) => {
    if (!state) return;
    const x = A[0] + Math.cos(along) * BAY * (i - 0.5), z = A[1] - Math.sin(along) * BAY * (i - 0.5);
    map.place('ruin.arcade', { x, z, y: 26, rotation: along, params: { state } });
  });
  // The crown: a ring of the same arches on the butte.
  const n = 8, R = BAY / 2 / Math.tan(Math.PI / n);
  ['whole', 'whole', 'left', null, 'pier', 'whole', 'whole', 'whole'].forEach((state, i) => {
    if (!state) return;
    const a = (i / n) * Math.PI * 2 + 0.3;
    map.place('ruin.arcade', {
      x: BUTTE.x + Math.sin(a) * R - (Math.cos(a) * BAY) / 2, z: BUTTE.z + Math.cos(a) * R + (Math.sin(a) * BAY) / 2, y: 59, rotation: a, params: { state },
    });
  });

  // --- woods: groves with edges and gaps, gathered at the cliff feet, in the river bends and on the table lands.
  // [x, z, half width, half depth]
  const groves = [
    [-125, 330, 60, 42], [-30, 372, 34, 22], [182, 345, 40, 42], [186, 235, 30, 62], [112, 232, 40, 17],
    [128, 40, 62, 48], [-100, 60, 46, 44], [-140, -60, 70, 60], [60, -100, 34, 36], [150, -60, 40, 60], [20, -230, 40, 50],
    [-290, 130, 110, 80], [-265, 262, 70, 36], [-420, 230, 90, 80], [330, 120, 60, 120], [345, -90, 60, 80], [430, 260, 110, 90],
    [-250, -200, 80, 50], [150, -290, 60, 40], [-470, 20, 90, 110],
  ];
  const clear = (x, z) => trails.every((points) => distToPolyline(x, z, points).d > 4.5);
  const woods = (x, z) => {
    let best = 0;
    for (const [cx, cz, rx, rz] of groves) {
      const dx = (x - cx) / rx, dz = (z - cz) / rz;
      if (dx * dx + dz * dz < 2.2) best = Math.max(best, 1.25 - Math.hypot(dx, dz));
    }
    if (best <= 0 || !clear(x, z)) return 0;
    return clamp((best + nz.fbm(x / 38, z / 38, 3, { octaves: 2 }) * 0.55) * 3);
  };
  const oaks = [{ name: 'tree.oak', weight: 1 }, { name: 'tree.birch', weight: 0.16 }];
  map.scatter(oaks, { area: woods, density: 0.017, spacing: 6, slope: [0, 24], height: [21, 130], nearWater: [5, Infinity], scale: [0.85, 1.4], variants: 3, seed: 1 });
  map.scatter('tree.oak', { density: 0.0003, spacing: 40, slope: [0, 14], height: [24, 125], grass: true, nearWater: [8, Infinity], mask: (x, z) => (Math.hypot(x, z - 480) > 60 && Math.hypot(x - BUTTE.x, z - BUTTE.z) > 70 && clear(x, z) ? 1 : 0), scale: [1.0, 1.5], variants: 3, seed: 4 });
  const upper = (x, z) => clamp((-140 - z) / 120) * clamp((nz.fbm(x / 95, z / 95, 11, { octaves: 2 }) + 0.1) * 6);
  map.scatter('tree.spruce', { area: upper, density: 0.0085, spacing: 6.5, slope: [0, 34], height: [52, 220], nearWater: [8, Infinity], scale: [0.6, 1.15], variants: 2, seed: 3 });

  // Cliff sections break up the smooth wall of the butte.
  const cliffs = { height: 39, base: '#8f8878', top: '#cdc4ac', strata: '#7d7566', grass: '#8fbf52' };
  for (const [a, r, y, seed] of [[-1.12, 34, 24.5, 1], [-0.28, 36, 26, 2], [0.62, 35, 24, 1], [1.42, 36, 21, 2]]) {
    map.place('rock.bluff', { x: BUTTE.x + Math.sin(a) * r, z: BUTTE.z + Math.cos(a) * r, y, rotation: a, seed, params: cliffs });
  }

  // A stand of old spruces on the northern slope, looking down the valley.
  // [distance along the view, metres to the right of it, scale]
  for (const [ahead, side, scale] of [[22, -17, 1.05], [28, -24, 1.15], [27, -12, 0.72], [18, 12.5, 1.0], [25, 19, 1.2], [34, 17, 0.95], [30, 26, 1.2]]) {
    map.place('tree.spruce', { x: -118 + ahead * 0.41 - side * 0.912, z: -252 + ahead * 0.912 + side * 0.41, scale, seed: 1 + (ahead % 2), rotation: ahead, sink: 0.2 });
  }

  // --- the ledge we stand on: a leaning oak, a cairn, bare rock at the lip, heather and tall grass.
  const eye = [2.2, 491];
  const worn = { scale: 2.6, amount: 0.9, seed: 6 };
  t.paint('rock', { points: [[-8, 477.5], [0, 476.5], [9, 478]], width: 6, falloff: 0.9, noise: worn }, 0.9);
  t.path({ points: [[14, 640], [-6, 584], [6, 540], [8, 505], [5.4, 492], [4.2, 483]], width: 2.2 });
  t.paint('grass', { x: 1.5, z: 480, radius: 5, falloff: 0.8, noise: worn }, -0.8);
  const lean = (inst, toX, toZ, degrees) => {
    const l = Math.hypot(toX, toZ);
    inst.quaternion.premultiply(new Quaternion().setFromAxisAngle(new Vector3(toZ / l, 0, -toX / l), (degrees * Math.PI) / 180));
  };
  lean(map.place('tree.oak', { x: -6.0, z: 481.2, scale: 0.92, seed: 3, rotation: 2.2, sink: 0.35 }), 1, -0.4, 12);
  map.place('marker.cairn', { x: 5.2, z: 480.4, scale: 1.35, seed: 2, sink: 0.05 });
  map.place('rock.cluster', { x: -1.6, z: 479, scale: 0.55, seed: 3, sink: 0.3, rotation: 1 });
  map.place('rock.slab', { x: 2.6, z: 479, scale: 1.2, seed: 2, sink: 0.16, rotation: 0.4 });
  map.place('rock.slab', { x: 7.6, z: 479.6, scale: 1.0, seed: 3, sink: 0.14, rotation: 1.4 });
  const free = (x, z) => (Math.hypot(x - eye[0], z - eye[1]) > 2.4 && Math.abs(x - 4.6) > 1.3 ? 1 : 0);
  const ledge = { x: 1, z: 486, radius: 15 };
  map.scatter('plant.tallgrass', { count: 14, area: ledge, spacing: 1.7, slope: [0, 26], mask: free, scale: [0.6, 0.95], variants: 2, seed: 2 });
  map.scatter('bush.heather', { count: 24, area: ledge, spacing: 0.8, slope: [0, 34], mask: free, cluster: { scale: 5, threshold: 0.5, seed: 4 }, variants: 2, seed: 3 });
  const flowers = ['flower.daisy', 'flower.poppy'];
  map.scatter(flowers, { area: { x: 0, z: 494, radius: 45 }, density: 0.7, spacing: 0.5, grass: true, slope: [0, 26], mask: free, cluster: { scale: 9, threshold: 0.55, seed: 2 }, variants: 2, seed: 5 });

  // --- paving inside the crown.
  t.paint('grass', { ...BUTTE, radius: 9, falloff: 0.6, noise: worn }, -1);
  for (const [x, z, rotation, seed] of [[0, 0, 0.3, 1], [5.6, 2.2, 0.35, 2], [-2.4, 5.4, 0.25, 3]]) {
    t.paint('grass', { x: BUTTE.x + x, z: BUTTE.z + z, radius: 4, falloff: 0.4 }, -1);
    map.place('ruin.floor', { x: BUTTE.x + x, z: BUTTE.z + z, scale: 1.35, rotation, seed, align: 1, sink: 0.04 });
  }

  // --- undergrowth where the trail enters the woods, flowers on the open slopes.
  const grove = { x: -98, z: 350, radius: 46 }, dry = [2, Infinity];
  map.scatter(['fern', { name: 'bush.round', weight: 0.3 }], { area: grove, density: 0.11, spacing: 1.2, grass: true, slope: [0, 26], cluster: { scale: 9, threshold: 0.48, seed: 3 }, scale: [0.8, 1.4], variants: 2, seed: 21 });
  for (const [x, z, radius, density] of [[92, 366, 22, 0.8], [-138, 222, 24, 0.7], [58, 122, 26, 0.35], [-96, 356, 26, 0.35]]) {
    map.scatter(flowers, { area: { x, z, radius }, density, spacing: 0.45, grass: true, slope: [0, 28], nearWater: dry, cluster: { scale: 7, threshold: 0.52, seed: 4 }, variants: 2, seed: 22 + x });
  }

  // --- the lake shore.
  map.shore({ area: { x: 108, z: 306, radius: 78 }, reeds: 0.7, lilies: 0.6, stones: 0, seed: 2 });

  map.view({ position: [eye[0], t.heightAt(...eye) + 1.8, eye[1]], target: [-4, 52, 120] });
}
