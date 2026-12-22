// Asset registry: named, parametric, seeded model generators.
//
//   defineAsset('tree.oak', {
//     description: 'Broadleaf tree with a round canopy',
//     params: { height: 9, canopy: '#5f9a3a' },          // defaults (documented for agents)
//     radius: 0.5,                                        // footprint used for spacing
//     build: (p, rng) => PolyMesh,                        // p = defaults merged with overrides
//     lod: { ... },                                       // optional: low-detail levels (see assetLod)
//   });
//   buildAsset('tree.oak', { seed: 3, height: 12 })  -> PolyMesh (cached)
//   assetLod('tree.oak', { seed: 3 }, 2)             -> PolyMesh of a low-detail level (cached)
//   assetParts('tree.oak', { seed: 3 }, 1)           -> [{ geometry, material, desc }] (cached)
import { rng } from '../modeler/math.js';
import { polyToParts } from '../render/build.js';
import { cardGrow, lodMesh } from './lod.js';
import { blobProxy, boughProxy, crownProxy, foliageKind, foliageParts, spireProxy } from './proxies.js';

const registry = new Map();
const polyCache = new Map();
const lodCache = new Map();
const partsCache = new Map();
const packed = new Map(); // key -> () => parts (pack.js)
let recorder = null;

/** Offer finished parts for a key of assetParts() (asset packs, pack.js). */
export function setPackedParts(key, decode) { packed.set(key, decode); }

/** Call fn({ key, name, parts }) for every part list assetParts() hands out (null stops): tools/asset-pack.mjs. */
export function recordParts(fn) { recorder = fn; }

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

// ------------------------------------------------------------------ low-detail levels
//
// Level 0 is the model itself. Levels 1, 2 (Scatter: trees from 150 / 420 m, big rocks 130 / 364 m,
// bushes 70 / 196 m) are made by a recipe per level:
//   'decimate'  generic (lod.js): solids welded and collapsed to ratio^level, cards thinned to
//               cards^level and grown at most 1.3x; every level is made from the previous one
//   'crown'     broadleaf crown proxy (proxies.js): L1 = 9 blobs under a coat of leaf cards (<= 900 tris,
//               2 draws), L2 = 10 blobs (<= 250 tris, 1 draw). Tones and sizes are calibrated so that area
//               and brightness stay within ~10 % of the model: check with tools/lod-check.mjs
//   'conifer'   opaque needle sheets as small fans, merged with the trunk (1 draw); not for cut-out sprays:
//               tree.pine / fir / spruce bring their own levels
//   'spire'     conifer proxy: stacked cones fitted to the needles (<= 250 tris, 1 draw)
//               L3 (trees beyond ~1 km, phones ~310 m) = 2 blobs or 2 cones, <= 44 tris
//               L2.5 (desktop, trees beyond ~430 m) = 4 blobs or 5 slim cones and a trunk, <= 112 tris: at 25..40
//               pixels the outline and the trunk still count, single boughs do not
//   'blobs'     leafy mass as a few opaque blobs (bushes, <= 120 tris, 1 draw)
// Defaults: tree.* with a crown and >= 1,000 triangles -> crown / crown (broadleaf) or conifer / spire
// (needles); bush.* with opaque foliage -> decimate / blobs; everything else -> decimate.
// An asset tunes or replaces them with `lod` in its definition:
//   lod: false                                    no low-detail levels
//   lod: { ratio: 0.4, cards: 0.5 }               generic decimation settings
//   lod: { levels: [l1, l2] }                     per level a recipe name, { kind, ...options }, false
//                                                 (default recipe) or (poly, p, rng, ctx) => PolyMesh
//   lod: { between: ... }                         the same for level 2.5
//   lod: { proxy: false }                         generic decimation only (no proxies)
//   lod: { castShadow: [true, true, false] }      per level: does the level cast (L0 keeps its own flags)
//   proxy(level, poly, p, rng) => PolyMesh | null  (top level or inside lod) custom proxies; null = default
// poly is the full-detail mesh (do not modify it), p the params, rng seeded per asset / seed / level.

/** Triangle count from which a tree's crown is worth a proxy (a sapling is cheaper as it is). */
export const PROXY_MIN_TRIS = 1000;

/** Built-in level recipes: (poly, opts, ctx) => PolyMesh. ctx: { name, def, level, prev, lodOpts } */
export const LOD_RECIPES = {
  decimate: (poly, o, ctx) => {
    const { ratio = 0.4, cards = 0.5 } = ctx.lodOpts;
    // Chain from the previous generic level when there is one (cheaper, and L2 stays inside L1).
    if (ctx.level > 1 && ctx.prevRecipe === 'decimate') {
      const grow = cardGrow(cards ** ctx.level) / cardGrow(cards ** (ctx.level - 1));
      return lodMesh(ctx.prev(), { ratio, cards, grow, ...o });
    }
    return lodMesh(poly, { ratio: ratio ** ctx.level, cards: cards ** ctx.level, ...o });
  },
  // The model itself with fewer, larger leaf cards and lighter wood.
  thin: (poly, o) => lodMesh(poly, { ratio: 0.35, cards: 0.5, grow: 1.32, ...o }),
  crown: (poly, o, ctx) => crownProxy(poly, ctx.level >= 3
    ? { k: 2, detail: 0, scale: 2.0, tone: 0.75, wrap: 0.5, rim: 0, wood: 0.02, limbs: false, budget: 44, seed: ctx.seed, ...o }
    : ctx.level > 2
    ? { k: 4, detail: 0, scale: 1.95, quantile: 0.8, tone: 0.82, wrap: 0.5, rim: 0, wood: 0.02, woodShare: 0.35, limbs: false, budget: 112, seed: ctx.seed, ...o }
    : ctx.level <= 1
    ? { k: 9, detail: 0, scale: 1.45, quantile: 0.75, tone: 0.72, wrap: 0.5, rim: 0.3, rimGrow: 1.35, coat: true, detail3: 'leafy', wood: 0.14, budget: 900, seed: ctx.seed, ...o }
    : { k: 10, detail: 0, scale: 1.7, quantile: 0.8, tone: 0.77, wrap: 0.5, rim: 0, wood: 0.05, limbs: false, budget: 250, seed: ctx.seed, ...o }),
  conifer: (poly, o, ctx) => (ctx.level >= 3 ? spireProxy(poly, { tiers: 2, segments: 5, wood: 0, budget: 40, ...o }) : boughProxy(poly, ctx.level <= 1
    ? { under: true, wood: 0.12, budget: 750, ...o }
    : { under: false, kite: true, spread: 1.35, heart: 0.3, wood: 0.06, budget: 250, ...o })),
  spire: (poly, o) => spireProxy(poly, { tiers: 7, segments: 7, budget: 250, ...o }),
  blobs: (poly, o, ctx) => blobProxy(poly, { k: 4, detail: 0, wood: 0, budget: 120, seed: ctx.seed, ...o }),
};

const trisOf = (poly) => poly.faces.reduce((s, f) => s + f.v.length - 2, 0);

/** Default recipe name for a level of an asset (see the table above). */
export function defaultLodRecipe(def, poly, level) {
  const lodOpts = def.lod || {};
  if (lodOpts.proxy === false) return 'decimate';
  if (def.category === 'tree' && trisOf(poly) >= PROXY_MIN_TRIS) {
    const kind = foliageKind(poly);
    if (kind === 'crown') return 'crown';
    if (kind === 'spire') return 'conifer';
  }
  if (def.category === 'bush' && level >= 2 && foliageParts(poly).foliage.length) return 'blobs';
  return 'decimate';
}

function recipeOf(def, poly, level) {
  const levels = def.lod && def.lod.levels;
  if (level < 1) return { kind: 'thin', opts: {} };
  const r = !Number.isInteger(level) ? def.lod && def.lod.between : levels ? levels[Math.min(level, levels.length) - 1] : null;
  if (typeof r === 'function') return { kind: 'custom', fn: r, opts: {} };
  if (typeof r === 'string') return { kind: r, opts: {} };
  if (r && typeof r === 'object') { const { kind = defaultLodRecipe(def, poly, level), ...opts } = r; return { kind, opts }; }
  return { kind: defaultLodRecipe(def, poly, level), opts: {} };
}

/**
 * PolyMesh of an asset at a detail level: 0 = the model (buildAsset), 1, 2, 2.5 (trees), 3 = low-detail
 * versions (recipes above). Cached per (name, opts, level); the model itself is never modified.
 */
export function assetLod(name, opts = {}, level = 0) {
  const def = assetInfo(name);
  if (level <= 0 || def.lod === false) return buildAsset(name, opts);
  const key = `${keyOf(name, opts)}|${level}`;
  let mesh = lodCache.get(key);
  if (mesh) return mesh;
  const poly = buildAsset(name, opts);
  // Trees without a crown proxy (saplings, dead wood) have nothing between levels 2 and 3.
  if (!Number.isInteger(level) && defaultLodRecipe(def, poly, level) === 'decimate') return assetLod(name, opts, Math.floor(level));
  const { seed = 1, ...overrides } = opts;
  const p = { ...def.params, ...overrides };
  const lodRng = () => rng(`${name}:${seed}:lod${level}`);
  const proxy = def.proxy || (def.lod && typeof def.lod.proxy === 'function' ? def.lod.proxy : null);
  if (proxy) mesh = proxy(level, poly, p, lodRng());
  if (!mesh) {
    const recipe = recipeOf(def, poly, level);
    const ctx = {
      name, def, level, seed, lodOpts: def.lod || {},
      prev: () => assetLod(name, opts, Math.ceil(level) - 1),
      prevRecipe: level > 1 ? recipeOf(def, poly, Math.ceil(level) - 1).kind : null,
    };
    if (recipe.kind === 'custom') mesh = recipe.fn(poly, p, lodRng(), ctx);
    else if (LOD_RECIPES[recipe.kind]) mesh = LOD_RECIPES[recipe.kind](poly, recipe.opts, ctx);
    else throw new Error(`Asset "${name}": unknown LOD recipe "${recipe.kind}" (known: ${Object.keys(LOD_RECIPES).join(', ')})`);
    if (!mesh) mesh = LOD_RECIPES.decimate(poly, {}, { ...ctx, prevRecipe: null });
  }
  mesh.name = name;
  lodCache.set(key, mesh);
  return mesh;
}

/**
 * Does a part cast shadows at a level? Level 0 keeps the descriptor's own flag; from level 1 cut-out
 * cards (alpha) stop casting (their shadow is a few dappled texels there); level 2 and beyond cast
 * nothing. `lod.castShadow: [l0, l1, l2, ...]` overrides per level: false = nothing casts, true =
 * every part casts as its descriptor says (cards included).
 */
export function lodCastShadow(name, level, desc = {}) {
  if (desc.castShadow === false) return false;
  if (level <= 0) return true;
  const def = assetInfo(name);
  const table = def.lod && def.lod.castShadow;
  if (Array.isArray(table) && level < table.length && typeof table[level] === 'boolean') return table[level];
  return level < 2 && !desc.alpha;
}

/**
 * Renderable parts ([{ geometry, material, desc }]) for an asset, cached and shared.
 * lod = 1, 2 give the low-detail versions for distant instances (assetLod). Their desc carries the
 * per-level metadata (castShadow false where the level does not cast; see lodCastShadow); the
 * materials are the same as the descriptors' own (desc.casts = the part casts at level 0: shadow-only
 * batches in Scatter pick their own level).
 */
export function assetParts(name, opts = {}, lod = 0) {
  const def = assetInfo(name);
  if (lod && def.lod === false) lod = 0;
  const key = `${keyOf(name, opts)}|${lod}`;
  let parts = partsCache.get(key) ?? packed.get(key)?.();
  if (parts) partsCache.set(key, parts);
  else {
    parts = polyToParts(assetLod(name, opts, lod));
    if (lod) {
      parts = parts.map((part) => (lodCastShadow(name, lod, part.desc) || part.desc.castShadow === false
        ? part : { ...part, desc: { ...part.desc, castShadow: false, casts: true } }));
    }
    partsCache.set(key, parts);
  }
  recorder?.({ key, name, parts });
  return parts;
}

/**
 * Drop the cached PolyMeshes (models and low-detail levels) once the parts are built: the parts
 * (GPU-ready geometry) stay cached, buildAsset / assetLod rebuild on demand. { parts: true } also
 * forgets the parts (their geometries stay valid for whoever holds them). Returns the entries freed.
 */
export function releaseAssetCaches({ parts = false } = {}) {
  const freed = polyCache.size + lodCache.size + (parts ? partsCache.size : 0);
  polyCache.clear();
  lodCache.clear();
  if (parts) partsCache.clear();
  return freed;
}

/** Number of cached entries: { polys, lods, parts } (diagnostics, tests). */
export function assetCacheStats() {
  return { polys: polyCache.size, lods: lodCache.size, parts: partsCache.size };
}
