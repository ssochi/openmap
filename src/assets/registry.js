// Asset registry: named, parametric, seeded model generators.
//
//   defineAsset('tree.oak', {
//     description: 'Broadleaf tree with a round canopy',
//     params: { height: 9, canopy: '#5f9a3a' },          // defaults (documented for agents)
//     radius: 0.5,                                        // footprint used for spacing
//     build: (p, rng) => PolyMesh,                        // p = defaults merged with overrides
//   });
//   buildAsset('tree.oak', { seed: 3, height: 12 })  -> PolyMesh (cached)
import { rng } from '../modeler/math.js';
import { polyToParts } from '../render/build.js';

const registry = new Map();
const polyCache = new Map();
const partsCache = new Map();

export function defineAsset(name, def) {
  if (def.params && 'seed' in def.params) throw new Error(`Asset "${name}": "seed" is reserved (it selects the variant) and cannot be a param name`);
  registry.set(name, { name, category: name.split('.')[0], params: {}, description: '', radius: 0.5, ...def });
}

export function hasAsset(name) {
  return registry.has(name);
}

/** [{ name, category, description, params, radius }] - the catalogue agents can browse. */
export function listAssets(prefix = '') {
  return [...registry.values()]
    .filter((a) => a.name.startsWith(prefix))
    .map(({ name, category, description, params, radius }) => ({ name, category, description, params, radius }));
}

export function assetInfo(name) {
  const def = registry.get(name);
  if (!def) throw new Error(`Unknown asset "${name}". Known: ${[...registry.keys()].join(', ')}`);
  return def;
}

const keyOf = (name, opts) => `${name}|${JSON.stringify(opts)}`;

/** Build (or fetch) the PolyMesh for an asset. opts: { seed, ...param overrides } */
export function buildAsset(name, opts = {}) {
  const key = keyOf(name, opts);
  let poly = polyCache.get(key);
  if (!poly) {
    const def = assetInfo(name);
    const { seed = 1, ...overrides } = opts;
    poly = def.build({ ...def.params, ...overrides }, rng(`${name}:${seed}`));
    poly.name = name;
    polyCache.set(key, poly);
  }
  return poly;
}

/** Renderable parts ([{ geometry, material }]) for an asset, cached and shared. */
export function assetParts(name, opts = {}) {
  const key = keyOf(name, opts);
  let parts = partsCache.get(key);
  if (!parts) partsCache.set(key, (parts = polyToParts(buildAsset(name, opts))));
  return parts;
}
