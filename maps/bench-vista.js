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

/** state: 'whole' | 'left' (only the left springer stands) | 'pier' (a lone pier at the left end) | 'fallen' (a heap of its blocks). */
function arcadeBay(p, level) {
  const m = new PolyMesh();
  m.materialSlot({ color: '#ffffff', softness: 0.09 });
  const r = rng(`arcade:${p.state}`), nz = new Noise(77);
  const low = color('#aba28e'), high = color('#fbf3de'), moss = color('#7d9350');
  // A block turned by `a` around z, then by `yaw` around y and moved to `z`; bevelled edges only close up.
  const block = (x, y, hx, hy, hz, a = 0, taper = 0, z = 0, yaw = 0) => {
    const tone = r.range(-0.1, 0.1), dz = r.range(-0.07, 0.07), mossy = r.chance(0.35);
    if (level === 1) { hx += 0.02; hy += 0.02; }
    const c = Math.cos(a), s = Math.sin(a), cw = Math.cos(yaw), sw = Math.sin(yaw), b = level === 0 ? 0.11 : 0;
    const vert = (sx, sy, sz, ix, iy, iz) => {
      const lx = sx * (hx - ix) * (1 + taper * sy), ly = sy * (hy - iy);
      const px = lx * c - ly * s, pz = sz * (hz - iz) + dz;
      const v = new Vert(new Vector3(x + px * cw + pz * sw, y + lx * s + ly * c, z - px * sw + pz * cw));
      const lift = clamp((p.state === 'fallen' ? 0.6 : 0.42) + (v.p.y / DECK) * 0.4 + tone + nz.noise3(v.p.x * 0.3, v.p.y * 0.22, v.p.z * 0.3) * 0.22);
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
  if (p.state === 'fallen') {
    // A length of the arch ring still in one piece, then single blocks, thinning out from where the bay stood.
    for (let i = 0; i < 4; i++) block(-1.4 + i * 1.15, 0.45 + Math.sin(i * 0.8 + 0.2) * 0.42, 0.62, 0.55, 1.5, 0.5 - i * 0.34, 0.1, 0.4 - i * 0.25, 0.25);
    for (let i = 0; i < (level === 2 ? 6 : 11); i++) {
      const a = i * 2.4 + r.range(-0.4, 0.4), d = 2.6 + i * 0.42 + r.range(-0.4, 0.4), size = lerp(1.05, 0.5, i / 11);
      block(Math.cos(a) * d * 1.25, size * r.range(0.1, 0.5), size * r.range(0.8, 1.25), size * 0.62, size * r.range(0.7, 1), r.range(-0.4, 0.4), 0, Math.sin(a) * d, r.range(0, 3));
    }
    return m;
  }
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
const BUTTE = { x: 58, z: 122 }, SHOULDER = { x: -112, z: -244, radius: 26 };
// Course of the river from the pass to the lake.
const RIVER = [[30, -640], [44, -540], [20, -450], [58, -350], [92, -262], [66, -176], [4, -112], [-30, -40], [8, 24], [-6, 88], [-62, 138], [-92, 200], [-58, 262], [10, 276], [70, 296], [108, 306]];

/** Gravel bars on the inner side of the river bends. */
function gravel(map) {
  const { samples } = map.waters.find((w) => w.kind === 'river');
  for (let i = 12; i < samples.length - 12; i += 3) {
    const s = samples[i], a = samples[i - 12], b = samples[i + 12];
    const turn = a.nx * b.dx + a.nz * b.dz, side = Math.sign(turn), k = clamp((Math.abs(turn) - 0.12) * 2.6); // turn towards the normal = inner side
    if (k <= 0) continue;
    const off = 9.5 + k * 2.5;
    map.terrain.paint('sand', { x: s.x + s.nx * off * side, z: s.z + s.nz * off * side, radius: 3 + 5.5 * k, falloff: 0.8, noise: { scale: 6, amount: 0.8, seed: 8 } }, 0.55);
  }
}

/** A gravel ford with stepping stones through the river at `at`, crossing along `dir`. Returns its two ends. */
function ford(map, at, dir) {
  const level = map.waterLevelAt(...at), end = (d) => [at[0] + dir[0] * d, at[1] + dir[1] * d];
  map.terrain.apply((x, z, h) => Math.max(h, level - 0.55), { points: [end(-13), end(13)], width: 11, falloff: 0.6 });
  map.terrain.paint('sand', { points: [end(-16), end(16)], width: 10, falloff: 0.8, noise: { scale: 5, amount: 0.7, seed: 3 } }, 0.9);
  for (let i = 0; i < 4; i++) {
    const [x, z] = end((i - 1.5) * 5.1);
    map.place('stone.stepping', { x, z, y: level + 0.05, scale: 1.2, rotation: Math.atan2(-dir[1], dir[0]) + (i % 2 ? 0.08 : -0.06), seed: 1 + (i % 2) });
  }
  return [end(-15), end(15)];
}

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
  // The ledge dips towards its lip, so the valley opens below the eye; the lip hangs lowest where the river bends.
  t.apply((x, z, h) => h - smoothstep(60, 86, h) * (3.6 * smoothstep(500, 478, z) + 2.2 * smoothstep(487, 475, z)), { x: 2, z: 482, radius: 34, falloff: 0.3 });
  // A shoulder on the northern slope carries the stand of old spruces.
  t.apply((x, z, h) => Math.max(h, 111.5 - 0.1 * Math.max(0, z + 250)), { ...SHOULDER, falloff: 0.45 });
  // Low wooded hills close the western and southern sides, where the table land would run out to a flat horizon.
  t.mountain({ x: -650, z: -70, radius: 270, height: 74, peaks: 4, stretch: 2.0, angle: Math.PI / 2, roughness: 0.4, seed: 12 });
  t.mountain({ x: -640, z: 290, radius: 210, height: 52, peaks: 3, stretch: 1.8, angle: Math.PI / 2, roughness: 0.4, seed: 14 });
  t.mountain({ x: 410, z: 745, radius: 200, height: 62, peaks: 4, stretch: 1.7, roughness: 0.4, seed: 15 });
  t.mountain({ x: -290, z: 750, radius: 185, height: 50, peaks: 3, stretch: 1.6, roughness: 0.4, seed: 16 });
  t.crags({ amplitude: 6, scale: 22, seed: 1, area: (x, z) => (z > -420 ? 1 : 0.4) });
  t.smooth({ iterations: 1, strength: 0.5 });
  t.rockSlope = 39;
  t.rockStyle = { strata: 0.3, blocks: 0.5 };
  t.snowLine = 225;

  map.colors({ grassA: '#8fce4c', grassB: '#559c3a', grassDry: '#c2c766', rockA: '#e2dac4', rockB: '#a59f90', dirt: '#d0bb8e', dirtDark: '#b8a278' });

  // --- water: the river is the line the eye follows from the lake up to the pass.
  map.lake({ x: 108, z: 306, radius: 50, depth: 5, irregularity: 0.4, level: 20.5, seed: 2 });
  map.river({ points: RIVER, width: 19, depth: 1.7, banks: 10, sand: 0.8 });
  gravel(map);
  const FORD = ford(map, [44, 285], [0.3, -0.954]);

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
  trail([[-170, 256], [-162, 234], [-157, 212], [-160, 199]], 2.4);
  // Through the meadow to the lake, over the ford and on to the butte.
  trail([[-92, 408], [-64, 404], [-32, 392], [2, 368], [26, 340], [38, 312], FORD[0]], 2.4);
  trail([FORD[1], [52, 254], [74, 238], [100, 228], [120, 192], climb[0].slice(0, 2)], 2.4);

  map.environment({
    time: 9.2,
    sun: { elevation: 34, azimuth: 116 },   // side light from the right: lit and shaded faces everywhere
    shadowFar: 1700,                         // mountains shade themselves and the valleys
    fogScale: 1,
    look: {
      // Aerial perspective: the haze is bluer and darker than the horizon sky, so far ranges
      // read as blue silhouettes instead of washing out to white.
      fog: { color: '#7fabdd', sunColor: '#cfe0ea', density: 0.0009, heightFalloff: 0.003, max: 0.74 },
      sky: { zenith: '#4d9ae6', horizon: '#cfe8f6' },
      clouds: { cover: 0.42, soft: 0.8, scale: 800, shadow: 0.4 },
    },
  });
  map.horizon({ layers: 3, distance: [1450, 6000], height: [190, 800], roughness: 0.55, mesa: 0, gaps: 0.25, snowLine: 470, haze: [0.06, 0.28], seed: 7 });

  // --- the arcade: from the western table land over the river to the butte, some bays long gone.
  const A = [-174, 202.4], along = 0.3787;
  const pier = (i) => [A[0] + Math.cos(along) * BAY * i, A[1] - Math.sin(along) * BAY * i];
  t.flatten({ points: [pier(-0.4), pier(1.9)], width: 15, falloff: 0.5, height: 46.2 });
  [null, null, 'whole', 'whole', 'whole', 'whole', 'whole', 'left', null, 'pier', null, 'whole', 'whole', 'left'].forEach((state, i) => {
    if (state) map.place('ruin.arcade', { x: pier(i)[0], z: pier(i)[1], y: 26, rotation: along, params: { state } });
  });
  // Where bays are missing their stones lie on the ground and in the shallows.
  for (const [i, off, rotation, scale] of [[8.45, 1.5, 0.5, 1.15], [10.5, -2, 2.1, 1.25], [10.1, 6, 4.0, 0.8], [14.2, 1, 5.2, 1.2], [15.6, -4, 1.0, 0.85], [7.9, -9, 3.0, 0.8]]) {
    const x = pier(i)[0] + Math.sin(along) * off, z = pier(i)[1] + Math.cos(along) * off;
    map.place('ruin.arcade', { x, z, y: Math.max(t.heightAt(x, z), map.waterLevelAt(x, z) - 0.7) - 0.15, rotation, scale, params: { state: 'fallen' } });
  }
  // The channel comes out of the turf of the western table; the trail ends on the paving beside it.
  for (const [i, off, seed] of [[0.95, 0, 1], [1.45, 1.6, 2]]) {
    const x = pier(i)[0] + Math.sin(along) * off, z = pier(i)[1] + Math.cos(along) * off;
    t.paint('grass', { x, z, radius: 4.6, falloff: 0.5, noise: { scale: 2.6, amount: 0.9, seed: 6 } }, -1);
    map.place('ruin.floor', { x, z, scale: 1.25, rotation: along, seed, sink: 0.03 });
  }
  for (const [i, off, seed] of [[0.5, 4.2, 1], [1.7, -4.4, 2]]) map.place('ruin.column', { x: pier(i)[0] + Math.sin(along) * off, z: pier(i)[1] + Math.cos(along) * off, scale: 1.25, seed, rotation: seed });
  // The crown: a ring of the same arches on the butte.
  const n = 8, R = BAY / 2 / Math.tan(Math.PI / n);
  ['whole', 'whole', 'left', null, 'pier', 'whole', 'whole', 'whole'].forEach((state, i) => {
    if (!state) return;
    const a = (i / n) * Math.PI * 2 + 0.3;
    map.place('ruin.arcade', {
      x: BUTTE.x + Math.sin(a) * R - (Math.cos(a) * BAY) / 2, z: BUTTE.z + Math.cos(a) * R + (Math.sin(a) * BAY) / 2, y: 59, rotation: a, params: { state },
    });
  });

  const stone = { base: '#7f7c72', top: '#ccc8ba' };

  // --- woods: groves with edges and gaps, gathered at the cliff feet, in the river bends and on the table lands.
  // [x, z, half width, half depth]
  const groves = [
    [-125, 330, 60, 42], [-30, 372, 34, 22], [182, 345, 40, 42], [186, 235, 30, 62], [112, 232, 40, 17],
    [128, 40, 62, 48], [-100, 60, 46, 44], [-140, -60, 70, 60], [60, -100, 34, 36], [150, -60, 40, 60], [20, -230, 40, 50],
    [-290, 130, 110, 80], [-265, 262, 70, 36], [-420, 230, 90, 80], [330, 120, 60, 120], [345, -90, 60, 80], [430, 260, 110, 90],
    [-640, -40, 90, 130], [-630, 280, 80, 80], [400, 700, 130, 45], [-290, 700, 110, 45],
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
  // Woods are darker and cooler than the meadows, so they read as masses from the ledge.
  const leaves = ['#2b6845', '#4f923f', '#9ccb5e'];
  const oaks = [{ name: 'tree.oak', weight: 1, params: { leaves } }, { name: 'tree.birch', weight: 0.16 }];
  map.scatter(oaks, { area: woods, density: 0.017, spacing: 6, slope: [0, 24], height: [21, 130], nearWater: [5, Infinity], scale: [0.85, 1.4], variants: 3, seed: 1 });
  // Loose groups of two or three in the open, an old tree with younger ones.
  for (const [x, z, seed] of [[-18, 226, 1], [150, 172, 2], [-6, 40, 3], [-136, 268, 4], [36, 372, 1], [-212, 196, 2], [104, -20, 3], [-52, 10, 4]]) {
    [[0, 0, 1.6], [8.5, 3.5, 0.95], [2.5, -8, 0.7]].slice(0, seed === 4 ? 2 : 3).forEach(([dx, dz, scale], i) => {
      const c = Math.cos(seed * 1.7), s = Math.sin(seed * 1.7), px = x + dx * c - dz * s, pz = z + dx * s + dz * c;
      if (clear(px, pz)) map.place('tree.oak', { x: px, z: pz, scale, seed: 1 + ((seed + i) % 3), rotation: seed + i * 2, sink: 0.1, params: { leaves } });
    });
  }
  // Bushes and plumes on the edges of the woods and along the river, stones in loose clusters on its banks.
  const edge = (x, z) => { const w = woods(x, z); return clear(x, z) && w > 0.05 && w < 0.75 ? 1 : 0; };
  map.scatter('bush.round', { mask: edge, area: { x: 10, z: 170, radius: 250, falloff: 0.1 }, density: 0.012, spacing: 3, slope: [0, 26], nearWater: [3, Infinity], cluster: { scale: 26, threshold: 0.5, seed: 2 }, scale: [1, 1.9], variants: 2, seed: 9 });
  const bank = { points: RIVER.slice(6), width: 60, falloff: 0.1 };
  map.scatter('grass.pampas', { area: bank, density: 0.1, spacing: 1.4, nearWater: [1, 9], slope: [0, 24], cluster: { scale: 16, threshold: 0.6, seed: 5 }, mask: (x, z) => (clear(x, z) ? 1 : 0), scale: [0.8, 1.3], variants: 2, seed: 10 });
  map.scatter(['rock.boulder', { name: 'rock.small', weight: 1.6 }], { area: bank, density: 0.05, spacing: 1.6, nearWater: [0, 6], slope: [0, 30], cluster: { scale: 22, threshold: 0.62, seed: 7 }, mask: (x, z) => (clear(x, z) ? 1 : 0), scale: [0.6, 1.5], sink: 0.2, variants: 2, seed: 11, params: stone });
  // Spruces on the mountains; the shoulder with its viewpoint stays open.
  const upper = (x, z) => Math.hypot(x + 128, z + 262) < 42 ? 0 : clamp((-140 - z) / 120) * clamp((nz.fbm(x / 95, z / 95, 11, { octaves: 2 }) + 0.1) * 6);
  map.scatter('tree.spruce', { area: upper, density: 0.0085, spacing: 6.5, slope: [0, 34], height: [52, 220], nearWater: [8, Infinity], scale: [0.6, 1.15], variants: 2, seed: 3 });

  // Cliff sections wrap the front of the butte: they end just below its rim and overlap by a third.
  const face = { width: 30, height: 34, depth: 13, base: '#8f8878', top: '#d8d0ba', strata: '#7d7566', grass: '#7cb045', grassAmount: 0.1 };
  for (const [a, r, y, scale, seed] of [[-1.62, 35.5, 23.5, 0.97, 4], [-1.02, 37, 25.5, 1, 2], [-0.44, 36, 26, 0.94, 1], [0.12, 37.5, 25, 1.02, 3], [0.7, 37, 25.5, 0.96, 4], [1.28, 37.5, 25, 1, 2]]) {
    map.place('rock.bluff', { x: BUTTE.x + Math.sin(a) * r, z: BUTTE.z + Math.cos(a) * r, y, scale, rotation: a, seed, params: face });
  }
  // Fallen rock hides their feet.
  const foot = rng('foot');
  for (let i = 0; i < 13; i++) {
    const a = -1.85 + i * 0.27 + foot.range(-0.08, 0.08), big = i % 3 !== 1, r = big ? foot.range(43, 47) : foot.range(45, 50);
    const x = BUTTE.x + Math.sin(a) * r, z = BUTTE.z + Math.cos(a) * r;
    if (big) map.place('rock.boulder', { x, z, scale: foot.range(1.6, 3.2), seed: 1 + (i % 2), rotation: foot.range(0, 6), sink: 0.35, params: stone });
    else map.place('rock.scree', { x, z, scale: foot.range(1.6, 2.4), seed: 1, rotation: a, sink: 0.1, align: 0.7, params: stone });
  }
  // A stand of old spruces on the northern slope, looking down the valley.
  // [distance along the view, metres to the right of it, scale]
  for (const [ahead, side, scale, seed] of [[15, -8, 1.15, 1], [21, -13.5, 1.0, 2], [13, -11, 0.7, 2], [18, -5.0, 0.8, 1], [18, 11.5, 1.05, 2], [14, 10.6, 0.55, 1], [25, 16, 1.2, 1], [15, -17.5, 1.2, 2], [8, -13.5, 1.0, 1]]) {
    map.place('tree.spruce', { x: -118 + ahead * 0.41 - side * 0.912, z: -252 + ahead * 0.912 + side * 0.41, scale, seed, rotation: ahead, sink: 0.2 });
  }
  for (const [name, ahead, side, scale, seed] of [['rock.boulder', 11.5, -6.4, 1.25, 2], ['rock.boulder', 12.5, 8.2, 1.0, 1], ['bush.round', 13, -4.6, 1.2, 1], ['bush.round', 10, 7.6, 1.0, 2], ['bush.round', 9.5, -7.6, 1.0, 2], ['bush.round', 17, 7.4, 1.4, 1]]) {
    map.place(name, { x: -118 + ahead * 0.41 - side * 0.912, z: -252 + ahead * 0.912 + side * 0.41, scale, seed, rotation: ahead * 2, sink: 0.25, params: name === 'rock.boulder' ? stone : null });
  }
  t.paint('grass', { points: [[-124, -262], [-116, -249], [-106, -232]], width: 11, falloff: 0.8, noise: { scale: 4, amount: 0.9, seed: 9 } }, -0.75);
  map.scatter(['flower.daisy', 'bush.heather'], { area: { x: -113, z: -242, radius: 13 }, density: 0.5, spacing: 0.8, slope: [0, 26], cluster: { scale: 6, threshold: 0.54, seed: 6 }, variants: 2, seed: 33 });
  map.scatter('tree.spruce', { area: { x: -128, z: -205, radius: 62, falloff: 0.4 }, mask: (x, z) => (Math.abs((x + 118) * -0.912 + (z + 252) * 0.41) > 15 ? 1 : 0), density: 0.03, spacing: 5, slope: [0, 36], height: [52, 125], scale: [0.6, 1.1], variants: 2, seed: 31 });

  // --- the ledge we stand on: a leaning oak, a cairn, bare rock at the lip, heather and tall grass.
  const eye = [2.2, 490.5];
  const worn = { scale: 2.6, amount: 0.9, seed: 6 };
  const walk = [[14, 640], [-6, 584], [7, 540], [13, 508], [9, 494], [6.4, 487.5], [4.4, 482.5]];
  t.path({ points: walk, width: 2.1 });
  t.paint('grass', { x: 2, z: 485, radius: 8.5, falloff: 0.6, noise: worn }, -0.7);
  t.paint('grass', { x: 2, z: 479.5, radius: 5, falloff: 0.8, noise: worn }, -0.7);
  const lean = (inst, toX, toZ, degrees) => {
    const l = Math.hypot(toX, toZ);
    inst.quaternion.premultiply(new Quaternion().setFromAxisAngle(new Vector3(toZ / l, 0, -toX / l), (degrees * Math.PI) / 180));
  };
  lean(map.place('tree.oak', { x: -6.4, z: 482.0, scale: 1.08, seed: 3, rotation: 2.2, sink: 0.3 }), 1, -0.4, 9);
  map.place('marker.cairn', { x: 5.6, z: 480.2, scale: 1.35, seed: 2, sink: 0.05 });
  // Bare rock along the lip, with a gap where the river bend shows.
  for (const [name, x, z, top, scale, rotation, seed] of [
    ['rock.boulder', -4.2, 477.4, 0.35, 2.0, 0.6, 1], ['rock.slab', -1.6, 477.4, 0.1, 2.3, 2.0, 2], ['rock.slab', 4.6, 477.2, 0.1, 2.5, 0.3, 3],
    ['rock.boulder', 7.6, 477.6, 0.4, 1.9, 2.7, 2], ['rock.slab', 10.4, 478.4, 0.2, 2.2, 1.2, 2], ['rock.boulder', -8.6, 480.2, 0.4, 1.6, 4.0, 2],
  ]) {
    const inst = map.place(name, { x, z, scale, rotation, seed, params: stone });
    inst.y = t.heightAt(x, 479.6) + top - scale * (name === 'rock.slab' ? 0.45 : 1.6);
  }
  for (const [x, z, s] of [[7.6, 489, 1.1], [6.0, 485.4, 0.9], [4.0, 483.8, 1.2], [6.6, 482.4, 0.8]]) map.place('rock.pebbles', { x, z, scale: s, seed: 1, rotation: x, sink: 0.01 });
  const free = (x, z) => (Math.hypot(x - eye[0], z - eye[1]) > 2.4 && distToPolyline(x, z, walk).d > 1.1 ? 1 : 0);
  const ledge = { x: 1, z: 486, radius: 15 };
  map.scatter('plant.tallgrass', { count: 14, area: ledge, spacing: 1.7, slope: [0, 26], mask: (x, z) => (Math.abs(x - 2) > 3.4 ? free(x, z) : 0), scale: [0.6, 0.95], variants: 2, seed: 2 });
  map.scatter('bush.heather', { count: 24, area: ledge, spacing: 0.8, slope: [0, 34], mask: free, cluster: { scale: 5, threshold: 0.5, seed: 4 }, variants: 2, seed: 3 });
  const flowers = ['flower.daisy', 'flower.poppy'];
  map.scatter(flowers, { area: { x: 0, z: 494, radius: 45 }, density: 0.7, spacing: 0.5, grass: true, slope: [0, 26], mask: free, cluster: { scale: 9, threshold: 0.55, seed: 2 }, variants: 2, seed: 5 });

  // --- paving inside the crown.
  t.paint('grass', { ...BUTTE, radius: 9, falloff: 0.6, noise: worn }, -1);
  for (const [x, z, rotation, seed] of [[0, 0, 0.3, 1], [5.6, 2.2, 0.35, 2], [-2.4, 5.4, 0.25, 3]]) {
    t.paint('grass', { x: BUTTE.x + x, z: BUTTE.z + z, radius: 4, falloff: 0.4 }, -1);
    map.place('ruin.floor', { x: BUTTE.x + x, z: BUTTE.z + z, scale: 1.35, rotation, seed, align: 1, sink: 0.04 });
  }
  map.place('ruin.arcade', { x: BUTTE.x - 2, z: BUTTE.z - 12, scale: 0.7, rotation: 1.2, sink: 0.1, params: { state: 'fallen' } });

  // --- undergrowth where the trail enters the woods, flowers on the open slopes.
  const grove = { x: -98, z: 350, radius: 46 }, dry = [2, Infinity];
  map.scatter(['fern', { name: 'bush.round', weight: 0.3 }], { area: grove, density: 0.11, spacing: 1.2, grass: true, slope: [0, 26], cluster: { scale: 9, threshold: 0.48, seed: 3 }, scale: [0.8, 1.4], variants: 2, seed: 21 });
  for (const [x, z, radius, density] of [[92, 366, 22, 0.8], [-138, 222, 24, 0.7], [58, 122, 26, 0.35], [-96, 356, 26, 0.35]]) {
    map.scatter(flowers, { area: { x, z, radius }, density, spacing: 0.45, grass: true, slope: [0, 28], nearWater: dry, cluster: { scale: 7, threshold: 0.52, seed: 4 }, variants: 2, seed: 22 + x });
  }

  // --- the lake shore: a worn landing among reeds.
  t.paint('grass', { x: 97, z: 355, radius: 7, falloff: 0.7, noise: worn }, -0.8);
  for (const [x, z, scale, seed] of [[91.5, 353.4, 1.2, 1], [89.8, 351.4, 0.7, 2], [101.6, 354.2, 0.6, 2]]) map.place('rock.boulder', { x, z, scale, seed, rotation: x, sink: 0.3, params: stone });
  map.shore({ area: { x: 108, z: 306, radius: 78 }, reeds: 0.7, lilies: 0.6, stones: 0, seed: 2 });

  map.view({ position: [eye[0], t.heightAt(...eye) + 1.8, eye[1]], target: [-2, 46, 120] });
}
