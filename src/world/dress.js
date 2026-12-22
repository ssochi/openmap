// map.dress(): plants a whole map in one call, in communities rather than sprinkled.
//
// The map is walked once in jittered sites a few metres apart. Each site reads what the place is (ecology.js:
// under trees, at the edge of a wood, on a bank, at the foot of a rock, beside a path, in a tall stand, a flower
// drift, on poor ground ...) and may get one group of plants that belong together there: ferns with foxgloves, a
// fallen trunk with its mushrooms, reeds with pebbles. The groups follow the same sward as the grass blades.
import { hasAsset } from '../assets/index.js';
import { rng, clamp, smoothstep, Noise } from '../modeler/math.js';
import { SiteFacts, growSward } from './ecology.js';
import { makeBrush } from './Terrain.js';
import { forest } from './features.js';

/**
 * Plant groups per community. `share`: relative frequency of the group among its community; `plants`:
 * [asset, [min, max] count, spread (m), [min, max] scale, options]. Options: sink, align, gap (free radius asked for).
 */
const GROUPS = {
  // Under closed crowns.
  shade: [
    { share: 5, plants: [['fern', [2, 5], 1.5, [0.8, 1.5]], ['plant.broadleaf', [0, 2], 1.4, [0.8, 1.3]]] },
    { share: 4, plants: [['ground.litter', [1, 2], 1.1, [1.1, 1.9]], ['branch.twigs', [0, 1], 1.2, [0.8, 1.2]]] },
    { share: 2.2, plants: [['plant.broadleaf', [3, 6], 1.2, [0.8, 1.4]]] },
    { share: 1.6, plants: [['mushroom.brown', [2, 5], 0.6, [1, 1.9]], ['ground.litter', [1, 1], 0.4, [1, 1.4]]] },
    { share: 0.9, plants: [['mushroom.red', [2, 4], 0.7, [0.9, 1.7]], ['fern', [1, 2], 1.3, [0.8, 1.2]]] },
    { share: 0.55, plants: [['log.fallen', [1, 1], 0, [0.8, 1.3], { align: 0.8, sink: 0.08 }], ['fern', [2, 3], 2, [0.8, 1.3]], ['mushroom.brown', [2, 4], 1.4, [1, 1.8]]] },
    { share: 0.5, plants: [['stump', [1, 1], 0, [0.8, 1.2], { sink: 0.05 }], ['mushroom.brown', [2, 4], 0.9, [1, 1.7]], ['fern', [1, 2], 1.3, [0.7, 1.1]]] },
    { share: 0.6, plants: [['rock.mossy', [1, 1], 0, [0.45, 0.9], { sink: 0.3 }], ['fern', [2, 4], 1.6, [0.8, 1.3]]] },
  ],
  // The sunny rim of a wood: the richest place on the map.
  edge: [
    { share: 3, plants: [['bush.round', [1, 2], 1.6, [0.7, 1.25], { sink: 0.05 }], ['fern', [1, 3], 2, [0.8, 1.3]], ['flower.foxglove', [0, 3], 2, [0.9, 1.4]]] },
    { share: 2.6, plants: [['flower.foxglove', [3, 7], 1.5, [0.85, 1.4]], ['fern', [0, 2], 1.6, [0.8, 1.2]]] },
    { share: 2.4, plants: [['fern', [3, 6], 1.7, [0.9, 1.5]]] },
    { share: 1.4, plants: [['bush.berry', [1, 1], 0, [0.8, 1.2], { sink: 0.05 }], ['plant.broadleaf', [1, 3], 1.6, [0.8, 1.2]]] },
    { share: 1.2, plants: [['tree.sapling', [1, 2], 2.4, [0.6, 1.15]], ['grass.tuft', [1, 3], 1.6, [0.8, 1.3]]] },
    { share: 1, plants: [['bush.flowering', [1, 2], 1.8, [0.7, 1.1], { sink: 0.05 }], ['grass.tuft', [1, 2], 1.8, [0.8, 1.2]]] },
  ],
  // Fresh water: the first metres of the bank, and the shallows.
  bank: [
    { share: 3, plants: [['rock.pebbles', [1, 2], 1.1, [0.8, 1.6], { align: 1 }], ['rock.small', [1, 2], 1.2, [0.7, 1.7], { sink: 0.04 }]] },
    { share: 2.6, plants: [['plant.broadleaf', [2, 5], 1.3, [0.9, 1.6]], ['grass.tuft', [1, 2], 1.4, [0.8, 1.3]]] },
    { share: 1.6, plants: [['fern', [2, 4], 1.4, [0.8, 1.3]]] },
    { share: 0.8, plants: [['rock.boulder', [1, 1], 0, [0.3, 0.6], { sink: 0.3 }], ['rock.small', [2, 3], 1.3, [0.8, 1.5]], ['reed.cattail', [1, 3], 1.4, [0.7, 1]]] },
  ],
  reeds: [{ share: 1, plants: [['reed.cattail', [4, 9], 1.3, [0.75, 1.25], { wade: true, sink: 0.05 }]] }],
  lilies: [{ share: 1, plants: [['lily.pad', [2, 6], 1.9, [0.7, 1.35], { float: true, spread: 0.8 }]] }],
  // Open ground.
  stand: [
    { share: 3, plants: [['plant.tallgrass', [1, 2], 1.8, [0.8, 1.2]], ['grass.tuft', [1, 3], 1.8, [0.9, 1.4]]] },
    { share: 1, plants: [['plant.thistle', [2, 4], 1.4, [0.9, 1.4]], ['grass.tuft', [1, 2], 1.5, [0.9, 1.3]]] },
    { share: 0.35, plants: [['grass.pampas', [1, 3], 1.8, [0.7, 1.05]]] },
  ],
  turf: [
    { share: 3, plants: [['plant.clover', [2, 4], 1.2, [0.8, 1.4]]] },
    { share: 1.2, plants: [['flower.daisy', [2, 5], 0.9, [0.7, 1]]] },
    { share: 0.8, plants: [['rock.small', [1, 2], 0.9, [0.7, 1.4], { sink: 0.05 }], ['plant.clover', [1, 2], 0.9, [0.8, 1.2]]] },
  ],
  field: [
    { share: 2, plants: [['grass.tuft', [1, 3], 1.3, [0.7, 1.2]]] },
    { share: 1.4, plants: [['flower.wild', [2, 4], 1.2, [0.8, 1.3]]] },
    { share: 0.28, plants: [['bush.round', [1, 2], 1.8, [0.6, 1.2], { sink: 0.05 }], ['grass.tuft', [2, 3], 1.8, [0.8, 1.3]], ['flower.wild', [1, 3], 2, [0.8, 1.2]]] },
    { share: 0.16, plants: [['bush.flowering', [1, 1], 0, [0.8, 1.2], { sink: 0.05 }], ['flower.daisy', [2, 4], 1.8, [0.8, 1.2]]] },
  ],
  // Foot of boulders and cliffs.
  rocks: [
    { share: 3, plants: [['rock.small', [1, 3], 1.1, [0.7, 1.8], { sink: 0.04 }], ['fern', [0, 2], 1.1, [0.7, 1.1]]] },
    { share: 2, plants: [['rock.pebbles', [1, 2], 0.9, [0.8, 1.5], { align: 1 }], ['grass.tuft', [1, 2], 1, [0.7, 1.1]]] },
    { share: 1.2, plants: [['plant.thistle', [1, 3], 1, [0.8, 1.3]], ['rock.small', [1, 1], 1, [0.8, 1.4]]] },
    { share: 0.35, plants: [['rock.scree', [1, 1], 0, [0.5, 0.9], { align: 0.9, sink: 0.1 }]] },
  ],
  // Poor, dry or high ground.
  heath: [
    { share: 3, plants: [['bush.heather', [2, 5], 1.6, [0.7, 1.3], { sink: 0.03 }]] },
    { share: 1.6, plants: [['plant.thistle', [2, 4], 1.4, [0.8, 1.3]]] },
    { share: 1.6, plants: [['rock.small', [2, 4], 1.4, [0.7, 1.9], { sink: 0.05 }], ['rock.pebbles', [0, 1], 1, [0.8, 1.4], { align: 1 }]] },
    { share: 0.4, plants: [['rock.boulder', [1, 1], 0, [0.35, 0.8], { sink: 0.3, align: 0.5 }], ['bush.heather', [1, 3], 1.8, [0.8, 1.2]]] },
  ],
  // Beside a path.
  wayside: [
    { share: 3, plants: [['rock.pebbles', [1, 2], 0.9, [0.6, 1.2], { align: 1 }]] },
    { share: 2, plants: [['plant.clover', [1, 3], 1, [0.7, 1.2]]] },
    { share: 1.4, plants: [['rock.small', [1, 3], 0.9, [0.6, 1.4], { sink: 0.04 }]] },
    { share: 1.2, plants: [['flower.daisy', [2, 5], 1, [0.7, 1.05]]] },
  ],
  // Behind the beach.
  dune: [
    { share: 3, plants: [['grass.tuft', [2, 5], 1.6, [0.8, 1.3]]] },
    { share: 1.6, plants: [['grass.pampas', [1, 3], 1.8, [0.6, 1]]] },
    { share: 1.6, plants: [['rock.pebbles', [1, 3], 1.4, [0.9, 1.7], { align: 1 }], ['rock.small', [0, 2], 1.4, [0.8, 1.6]]] },
    { share: 0.4, plants: [['log.driftwood', [1, 1], 0, [0.7, 1.2], { align: 0.8, sink: 0.08 }], ['rock.small', [1, 2], 1.6, [0.7, 1.3]]] },
  ],
};

/** The model for a drift of the grass blades' flowers, by the colour of the drift (ecology.js). */
const DRIFT_ASSETS = [
  ['#f7f3e2', 'flower.daisy'], ['#f4cf45', 'flower.wild'], ['#c79be0', 'flower.lavender'], ['#f08a5c', 'flower.poppy'],
  ['#8ea6ee', 'flower.bluebell'], ['#f3b3c4', 'flower.foxglove'],
];
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export function driftAsset(color) {
  const c = rgb(color);
  let best = null, bd = Infinity;
  for (const [hex, name] of DRIFT_ASSETS) {
    const d = rgb(hex).reduce((s, v, i) => s + (v - c[i]) ** 2, 0);
    if (d < bd) { bd = d; best = name; }
  }
  return best;
}

/** How much of each community a biome gets (1 when not named). */
const BIOMES = {
  auto: {},
  meadow: { drift: 1.25, stand: 1.2, field: 1.3 },
  forest: { shade: 1.2, edge: 1.3, field: 0.7, drift: 0.7, stand: 0.6 },
  alpine: { heath: 1.8, rocks: 1.4, turf: 0.7, drift: 0.7, stand: 0.4, field: 0.6, edge: 0.7 },
  shore: { dune: 1.6, bank: 1.2, stand: 1.1, field: 0.7 },
};

/** Trees for a map that has none yet. */
const TREES = {
  auto: { kind: 'mixed', share: 0.2, density: 0.8, lone: 0.00045 },
  meadow: { kind: 'oak', share: 0.12, density: 0.8, lone: 0.0005 },
  forest: { kind: 'mixed', share: 0.62, density: 1, lone: 0.0008 },
  alpine: { kind: 'pine', share: 0.26, density: 0.8, lone: 0.0004 },
  shore: { kind: 'birch', share: 0.1, density: 0.7, lone: 0.0003 },
};

const SITE = 3; // m between sites
/** Plants a map may get at most: larger maps are dressed a little thinner. */
const MAX_PLANTS = 20000;

function plantTrees(map, biome, seed, area, allowed, r) {
  const conf = TREES[biome];
  const nz = new Noise(`groves:${map.terrain.seed}:${seed}`);
  const at = (x, z) => nz.fbm(x / 75, z / 75, 0, { octaves: 3 });
  const s = [];
  const half = map.size / 2;
  for (let i = 0; i < 2000; i++) s.push(at((r() * 2 - 1) * half, (r() * 2 - 1) * half));
  s.sort((a, b) => a - b);
  const cut = s[Math.floor((1 - conf.share) * (s.length - 1))];
  const base = makeBrush(area, map.size);
  const out = {};
  const groves = (x, z) => base.weight(x, z) * smoothstep(cut - 0.02, cut + 0.05, at(x, z)) * allowed(x, z, 4);
  out.groves = forest(map, { area: groves, kind: conf.kind, density: conf.density, undergrowth: 0, seed: `dress-${seed}`, rules: { layer: { dirt: [0, 0.2] } } }).trees;
  const lone = biome === 'alpine' ? ['tree.pine', 'tree.fir'] : ['tree.oak', { name: 'tree.birch', weight: 0.4 }];
  out.lone = map.scatter(lone, {
    area: (x, z) => base.weight(x, z) * allowed(x, z, 4), density: conf.lone, spacing: 18, slope: [0, 20], grass: true, nearWater: [3, Infinity], scale: [0.9, 1.4], seed: `dress-lone-${seed}`,
  });
  return out;
}

/**
 * Dress the map (WorldMap#dress): dress(map, { biome, density, seed, area, keep, trees, max }).
 * Returns { trees, plants, communities: { shade: groups placed, ... } }.
 */
export function dress(map, { biome = 'auto', density = 1, seed = 1, area = null, keep = [], trees = 'auto', max = MAX_PLANTS } = {}) {
  const mix = BIOMES[biome];
  if (!mix) throw new Error(`dress(): unknown biome "${biome}" (use ${Object.keys(BIOMES).join(', ')})`);
  const t = map.terrain, scatterer = map.scatterer;
  const r = rng(`dress:${t.seed}:${seed}`);
  const clear = (Array.isArray(keep) ? keep : [keep]).filter(Boolean).map((a) => makeBrush(a, t.size));
  const allowed = (x, z, margin = 0) => {
    for (const b of clear) if (b.weight(x, z) > 0.02) return 0;
    return margin && !t.inBounds(x, z, margin) ? 0 : 1;
  };
  const out = { trees: 0, plants: 0, communities: {} };

  if (trees && (trees !== 'auto' || scatterer.instances.filter((i) => i.name.startsWith('tree.')).length < t.size * t.size / 9000)) {
    const n = plantTrees(map, biome, seed, area, allowed, r);
    out.trees = (n.groves || 0) + (n.lone || 0);
  }

  const facts = new SiteFacts(map);
  const patches = map.grassOptions.patches === false ? { bare: 0 } : map.grassOptions.patches || {};
  const sward = growSward(facts, patches, t.seed);
  const groups = Object.fromEntries(Object.entries(GROUPS).map(([k, list]) => [k, list.map((g) => ({ ...g, plants: g.plants.filter((p) => hasAsset(p[0])) }))]));
  const half = t.size / 2 - 3, brush = makeBrush(area, t.size);
  const x0 = Math.max(-half, brush.minX), x1 = Math.min(half, brush.maxX), z0 = Math.max(-half, brush.minZ), z1 = Math.min(half, brush.maxZ);
  const { res, cell } = facts;
  const NAMES = ['shade', 'edge', 'bank', 'reeds', 'lilies', 'stand', 'turf', 'field', 'rocks', 'heath', 'wayside', 'dune', 'drift'];
  const weight = NAMES.map((n) => mix[n] ?? 1);
  const C = new Float64Array(NAMES.length); // chance of a group of each community at the site

  /** Reads the site into C; returns its grid cell (-1: nothing grows there). */
  const read = (x, z) => {
    if (brush.weight(x, z) <= 0 || !allowed(x, z)) return -1;
    const k = Math.min(res - 1, Math.round((z + t.size / 2) / cell)) * res + Math.min(res - 1, Math.round((x + t.size / 2) / cell));
    C.fill(0);
    const slope = facts.slope[k], grown = facts.grass[k];
    const wet = map.waterLevelAt(x, z), fresh = facts.fresh[k], sea = facts.sea[k];
    const path = Math.min(facts.path[k], facts.props[k]), rock = facts.rock[k], canopy = facts.canopy[k], wood = facts.wood[k];
    if (wet > -Infinity) {
      const depth = wet - t.heightAt(x, z);
      if (sea > 0) {
        C[3] = depth < 0.55 ? 0.62 : 0;
        C[4] = depth > 0.35 && depth < 1.8 ? 0.1 : 0;
      }
    } else if (path < 0.7 || slope > 38 || grown < 0.15) {
      // Trodden, too steep, or nothing grows.
      if (rock < 2.5 && path > 1 && slope < 45) C[8] = 0.12;
    } else {
      const open = 1 - smoothstep(0.15, 0.5, canopy);
      C[0] = (1 - open) * 0.42;
      C[1] = open * (wood < 7 ? smoothstep(7, 1.5, wood) : 0) * 0.42;
      C[2] = fresh < 5 ? smoothstep(5, 1, fresh) * 0.42 : 0;
      C[3] = fresh < 1.2 ? 0.3 : 0;
      C[8] = rock < 3.2 ? smoothstep(3.2, 0.8, rock) * (slope > 25 ? 0.14 : 0.34) : 0;
      C[10] = path < 3.6 ? 0.2 : 0;
      const rest = open * (1 - sward.bare[k] * 0.7) * (path < 2.5 ? 0.25 : 1);
      const poor = clamp(1.3 - sward.height[k] * 1.3) * smoothstep(0.42, 0.25, sward.tone[k]);
      C[9] = rest * Math.max(poor * 0.2, slope > 22 ? 0.07 : 0) * (sea > 14 ? 1 : 0);
      C[11] = sea < 16 ? open * 0.2 * smoothstep(16, 6, sea) : 0;
      C[5] = rest * sward.tall[k] * 0.12;
      C[6] = rest * sward.short[k] * 0.055;
      C[7] = rest * (1 - sward.tall[k]) * (1 - sward.short[k]) * 0.055;
      C[12] = rest * sward.bloom[k] * 0.24;
    }
    for (let i = 0; i < C.length; i++) C[i] *= weight[i];
    return k;
  };

  // How many plants that makes (from every fourth site each way): over the limit everything gets thinner alike.
  const size = NAMES.map((n) => meanPlants(n === 'drift' ? [{ share: 1, plants: drift('flower.daisy') }] : groups[n]));
  let expected = 0;
  for (let z = z0 + SITE / 2; z < z1; z += SITE * 4) for (let x = x0 + SITE / 2; x < x1; x += SITE * 4) {
    if (read(x, z) >= 0) for (let i = 0; i < C.length; i++) expected += C[i] * size[i] * 16;
  }
  const D = Math.min(density, max / Math.max(1, expected));

  for (let sz = z0; sz < z1; sz += SITE) {
    for (let sx = x0; sx < x1; sx += SITE) {
      const x = sx + r() * SITE, z = sz + r() * SITE, roll = r(), which = r();
      const k = read(x, z);
      if (k < 0) continue;
      let p = roll / (D * brush.weight(x, z)), c = -1;
      for (let i = 0; i < C.length; i++) { p -= C[i]; if (p < 0) { c = i; break; } }
      if (c < 0) continue;
      const name = NAMES[c];
      let plants;
      if (name === 'drift') {
        const asset = driftAsset(sward.colors[sward.kinds[k]]);
        plants = drift(asset);
      } else {
        const list = groups[name];
        let total = 0;
        for (const g of list) total += g.share;
        let q = which * total, g = list[0];
        for (const e of list) { q -= e.share; if (q <= 0) { g = e; break; } }
        plants = g.plants;
      }
      const n = plantGroup(map, plants, x, z, r, allowed);
      if (n) {
        out.plants += n;
        out.communities[name] = (out.communities[name] || 0) + 1;
      }
    }
  }
  return out;
}

/** A handful of one kind and now and then a stray. */
const drift = (asset) => [[asset, [3, 7], 1.7, [0.8, 1.3]], ['flower.wild', [0, 1], 2, [0.8, 1.2]]];

/** Mean number of plants of a group from the list. */
function meanPlants(list) {
  let n = 0, total = 0;
  for (const g of list) {
    total += g.share;
    for (const [, count] of g.plants) n += (g.share * (count[0] + count[1])) / 2;
  }
  return n / total;
}

const BIG = /^(tree|bush|rock\.(boulder|mossy|scree)|log|stump)/;

/**
 * One group around (x, z); returns the number of plants placed. One seed per kind (every seed is another draw):
 * turn, size and tint tell the plants of a group apart.
 */
function plantGroup(map, plants, x, z, r, allowed) {
  const t = map.terrain, s = map.scatterer;
  let n = 0;
  for (const [name, count, spread, scale, o = {}] of plants) {
    const want = count[0] + Math.floor(r() * (count[1] - count[0] + 1));
    for (let i = 0; i < want; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * spread;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, sc = scale[0] + r() * (scale[1] - scale[0]), rot = r() * Math.PI * 2, tint = 0.92 + r() * 0.16;
      if (!t.inBounds(px, pz, 2) || !allowed(px, pz)) continue;
      const level = map.waterLevelAt(px, pz), ground = t.heightAt(px, pz), wet = level > ground;
      if (o.float ? !wet || level - ground < 0.25 : wet && !(o.wade && level - ground < 0.6)) continue;
      if (!o.float && t.layerAt('dirt', px, pz) > 0.45 && !/pebbles|small|litter/.test(name)) continue;
      const big = BIG.test(name);
      if (!s.isFree(px, pz, big ? 0.6 * sc : 0.12)) continue;
      s.place(name, { x: px, z: pz, y: o.float ? level : null, rotation: rot, scale: sc, seed: name === 'bush.round' ? 1 + (i % 2) : 1, sink: o.sink ?? 0, align: o.align ?? 0, collide: big, tint });
      n++;
    }
  }
  return n;
}
