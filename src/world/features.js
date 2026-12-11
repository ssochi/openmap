// Feature recipes: one-call "biome brushes" built on scatter() and paint().
// They are conveniences - everything they do can be done by hand with
// map.scatter / terrain.paint when you need finer control.
import { hasAsset } from '../assets/index.js';

const only = (list) => list.filter((n) => hasAsset(typeof n === 'string' ? n : n.name));

const TREES = {
  oak: [{ name: 'tree.oak', weight: 1 }, { name: 'tree.sapling', weight: 0.18 }],
  birch: [{ name: 'tree.birch', weight: 1 }, { name: 'tree.oak', weight: 0.15 }, { name: 'tree.sapling', weight: 0.2 }],
  pine: [{ name: 'tree.pine', weight: 1 }],
  mixed: [{ name: 'tree.oak', weight: 1 }, { name: 'tree.birch', weight: 0.4 }, { name: 'tree.pine', weight: 0.25 }, { name: 'tree.sapling', weight: 0.2 }],
  blossom: [{ name: 'tree.blossom', weight: 1 }, { name: 'tree.sapling', weight: 0.15 }],
  poplar: [{ name: 'tree.poplar', weight: 1 }],
  dead: [{ name: 'tree.dead', weight: 1 }],
};

/**
 * Woodland: trees plus undergrowth (bushes, ferns, mushrooms, logs, stumps).
 *   forest(map, { area, kind: 'oak' | 'birch' | 'pine' | 'mixed' | 'blossom' | 'poplar' | 'dead', density: 1, undergrowth: 1, floor: 0, seed, rules })
 * density / undergrowth are multipliers; floor > 0 paints that much bare dirt under the trees.
 * rules: extra scatter options for the trees, e.g. { height: [20, 70], cluster: { scale: 50 } }.
 */
export function forest(map, { area = null, kind = 'mixed', density = 1, undergrowth = 1, floor = 0, scale = [0.8, 1.35], slope = [0, 30], seed = 1, rules = {} } = {}) {
  const pine = kind === 'pine';
  const out = {};
  if (floor > 0 && area && typeof area === 'object') {
    map.terrain.paint('dirt', { ...area, noise: { scale: 9, amount: 0.9, seed } }, floor);
  }
  out.trees = map.scatter(TREES[kind] || TREES.mixed, {
    area, density: 0.02 * density, spacing: pine ? 4 : 5.5, slope, scale, seed: `forest-${seed}`, nearWater: [2.5, Infinity], ...rules,
  });
  if (undergrowth > 0) {
    const u = undergrowth;
    const common = { area, slope, nearWater: [1, Infinity], ...(rules.height ? { height: rules.height } : {}) };
    out.bushes = map.scatter(only(['bush.round', { name: 'bush.berry', weight: 0.4 }, { name: 'bush.flowering', weight: pine ? 0 : 0.3 }]), {
      ...common, density: 0.006 * u, spacing: 2.5, scale: [0.7, 1.3], seed: `bush-${seed}`,
    });
    out.ferns = map.scatter(only(['fern', { name: 'plant.broadleaf', weight: pine ? 0.1 : 0.5 }, { name: 'plant.clover', weight: 0.3 }, { name: 'flower.foxglove', weight: pine ? 0.05 : 0.15 }]), {
      ...common, density: 0.035 * u, scale: [0.7, 1.4], cluster: { scale: 14, threshold: 0.45, seed }, seed: `fern-${seed}`,
    });
    out.mushrooms = map.scatter(only([{ name: 'mushroom.brown', weight: 1 }, { name: 'mushroom.red', weight: pine ? 1 : 0.4 }, { name: 'mushroom.glow', weight: 0.15 }]), {
      ...common, density: 0.012 * u, scale: [0.8, 1.5], cluster: { scale: 9, threshold: 0.55, seed: seed + 3 }, seed: `mush-${seed}`,
    });
    out.debris = map.scatter(only([{ name: 'branch.twigs', weight: 1 }, { name: 'log.fallen', weight: 0.3 }, { name: 'log.hollow', weight: 0.1 }, { name: 'stump', weight: 0.3 }, { name: 'rock.small', weight: 0.6 }]), {
      ...common, density: 0.004 * u, spacing: 3, scale: [0.8, 1.2], align: 0.8, seed: `debris-${seed}`,
    });
  }
  return out;
}

/**
 * Flower meadow: drifts of flowers (each species in its own patches) and tall grass tufts.
 *   meadow(map, { area, flowers: ['flower.daisy', ...], density: 1, tufts: 1, seed })
 */
export function meadow(map, { area = null, flowers = ['flower.daisy', 'flower.poppy', 'flower.wild', 'flower.bluebell'], density = 1, tufts = 1, slope = [0, 28], seed = 1, rules = {} } = {}) {
  const out = {};
  only(flowers).forEach((name, i) => {
    out[name] = map.scatter(name, {
      area, density: 0.22 * density, grass: true, slope, scale: [0.8, 1.35],
      cluster: { scale: 22, threshold: 0.6, softness: 0.1, seed: seed * 31 + i * 7 }, seed: `meadow-${seed}-${name}`, nearWater: [0.5, Infinity], ...rules,
    });
  });
  if (tufts > 0) {
    out.tufts = map.scatter(only(['grass.tuft', { name: 'grass.pampas', weight: 0.12 }]), {
      area, density: 0.03 * tufts, grass: true, slope, scale: [0.7, 1.3], cluster: { scale: 30, threshold: 0.45, seed: seed + 11 }, seed: `tufts-${seed}`,
    });
  }
  return out;
}

/**
 * Dress the water's edge: reeds in the shallows, lily pads on calm water, stones on the bank.
 *   shore(map, { area, reeds: 1, lilies: 1, stones: 1, seed })
 * Works on every lake / river inside the area (the sea gets stones only).
 */
export function shore(map, { area = null, reeds = 1, lilies = 1, stones = 1, seed = 1 } = {}) {
  const out = {};
  const calm = (x, z) => {
    // Lily pads and reeds belong to lakes and slow rivers, not the open sea.
    const level = map.waterLevelAt(x, z);
    for (const w of map.waters) if (w.kind === 'sea' && w.level === level) return 0;
    return 1;
  };
  const nearFresh = (x, z) => {
    const t = map.terrain;
    for (const w of map.waters) {
      if (w.kind !== 'sea') continue;
      if (t.heightAt(x, z) < w.level + 1.2) return 0;
    }
    return 1;
  };
  if (reeds > 0) {
    out.reeds = map.scatter(only(['reed.cattail']), {
      area, density: 0.5 * reeds, nearWater: [0, 1.6], avoidWater: false, depth: [0, 0.45], slope: [0, 35], scale: [0.75, 1.25],
      cluster: { scale: 12, threshold: 0.5, seed }, mask: nearFresh, seed: `reeds-${seed}`,
    });
  }
  if (lilies > 0) {
    out.lilies = map.scatter(only(['lily.pad']), {
      area, density: 0.05 * lilies, underwater: true, float: true, depth: [0.25, 1.6], slope: [0, 90], spacing: 1.2, scale: [0.8, 1.3],
      cluster: { scale: 16, threshold: 0.5, seed: seed + 5 }, mask: calm, seed: `lily-${seed}`, tint: 0.05,
    });
  }
  if (stones > 0) {
    out.stones = map.scatter(only([{ name: 'rock.small', weight: 1 }, { name: 'rock.slab', weight: 0.15 }, { name: 'rock.boulder', weight: 0.08 }, { name: 'log.driftwood', weight: 0.1 }]), {
      area, density: 0.03 * stones, nearWater: [0, 3.5], avoidWater: false, depth: [0, 0.3], slope: [0, 40], scale: [0.6, 1.2], align: 0.7, sink: 0.05,
      seed: `stones-${seed}`,
    });
  }
  return out;
}

/**
 * Rock field / outcrop: boulders with smaller stones around them.
 *   rocks(map, { area, density: 1, big: 1, kinds, seed })
 */
export function rocks(map, { area = null, density = 1, big = 1, kinds = null, slope = [0, 50], seed = 1, rules = {} } = {}) {
  const out = {};
  const large = only(kinds || [{ name: 'rock.boulder', weight: 1 }, { name: 'rock.mossy', weight: 0.5 }, { name: 'rock.slab', weight: 0.3 }, { name: 'rock.scree', weight: 0.3 }, { name: 'rock.spire', weight: 0.08 * big }]);
  out.boulders = map.scatter(large, {
    area, density: 0.004 * density, spacing: 3, slope, scale: [0.5, 1.5 * big], align: 0.5, sink: 0.15,
    cluster: { scale: 35, threshold: 0.5, seed }, seed: `rocks-${seed}`, ...rules,
  });
  out.small = map.scatter(only(['rock.small']), {
    area, density: 0.02 * density, slope, scale: [0.6, 1.6], align: 0.8, cluster: { scale: 35, threshold: 0.45, seed }, seed: `pebbles-${seed}`, ...rules,
  });
  return out;
}
