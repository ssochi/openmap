// Where the animals live: reads the finished map (terrain, water, plants, trees) and picks homes for every group.
// Pure and seeded; planWildlife() returns plain data that wildlifeSim.js brings to life.
import { clamp, rng } from '../modeler/math.js';
import { assetInfo, assetParts, hasAsset } from '../assets/index.js';
import { makeBrush } from './Terrain.js';

/** Placed things an animal walks through or over; it walks around everything else. */
const SOFT = /^(flower|grass|plant|fern|ground|vine|mushroom|lily|reed|branch|animal|bridge|rock\.pebbles|rock\.small|stone\.stepping|ruin\.floor)/;

const CELL = 1.5; // m, walkability grid
const UNKNOWN = 0, FREE = 1, SHUT = 2;

/** What the animals know of the ground: heights, water, and which spots can be walked on. */
export class Ground {
  constructor(map, { maxSlope = 30, margin = 6 } = {}) {
    this.map = map;
    this.terrain = map.terrain;
    this.half = map.size / 2;
    this.maxSlope = maxSlope;
    this.margin = margin;
    this.n = Math.ceil(map.size / CELL);
    this.cells = new Uint8Array(this.n * this.n); // walkability, filled on demand
    this.solids = map.scatterer.instances.filter((i) => !SOFT.test(i.name));
    for (const s of this.solids) this._block(s.x, s.z, Math.max(0.3, s.radius) + 0.35);
  }

  _block(x, z, r) {
    const { n, half } = this, lo = (v) => Math.max(0, Math.floor((v - r + half) / CELL)), hi = (v) => Math.min(n - 1, Math.floor((v + r + half) / CELL));
    for (let j = lo(z); j <= hi(z); j++) {
      for (let i = lo(x); i <= hi(x); i++) {
        // Distance from the cell to the disc.
        const dx = Math.max(Math.abs((i + 0.5) * CELL - half - x) - CELL / 2, 0), dz = Math.max(Math.abs((j + 0.5) * CELL - half - z) - CELL / 2, 0);
        if (dx * dx + dz * dz < r * r) this.cells[j * n + i] = SHUT;
      }
    }
  }

  height(x, z) { return this.terrain.heightAt(x, z); }

  /** Dry, not too steep, inside the map and not inside a tree or a rock. */
  free(x, z) {
    const i = Math.floor((x + this.half) / CELL), j = Math.floor((z + this.half) / CELL);
    if (i < 0 || j < 0 || i >= this.n || j >= this.n) return false;
    const k = j * this.n + i;
    let c = this.cells[k];
    if (c === UNKNOWN) {
      const cx = (i + 0.5) * CELL - this.half, cz = (j + 0.5) * CELL - this.half, t = this.terrain;
      const ok = t.inBounds(cx, cz, this.margin) && this.map.waterLevelAt(cx, cz) === -Infinity && this.map.waterDistanceAt(cx, cz) > 0.8 && t.slopeAt(cx, cz) <= this.maxSlope;
      this.cells[k] = c = ok ? FREE : SHUT;
    }
    return c === FREE;
  }

  /** Metres that can be walked straight from (x, z) along (dx, dz), at most `max`. */
  reach(x, z, dx, dz, max) {
    let d = 0;
    while (d < max && this.free(x + dx * (d + 1.5), z + dz * (d + 1.5))) d += 1.5;
    return Math.min(d, max);
  }

  /** Share of free ground around a point, 0..1. */
  open(x, z, r) {
    let ok = 0;
    for (let i = 0; i < 16; i++) {
      const a = i * 2.399963, d = r * Math.sqrt((i + 0.5) / 16);
      if (this.free(x + Math.cos(a) * d, z + Math.sin(a) * d)) ok++;
    }
    return ok / 16;
  }
}

const KINDS = ['herds', 'hoppers', 'prowlers', 'coveys', 'waders', 'soarers', 'songbirds', 'migration', 'butterflies', 'dragonflies', 'fish'];
const BIRD_KINDS = ['coveys', 'waders', 'soarers', 'songbirds', 'migration'];

/** Options of one kind -> { scale } or { count } with optional size; null = none. */
function amount(options, kind) {
  let v = options[kind];
  if (options.birds !== undefined && BIRD_KINDS.includes(kind) && v === undefined) v = options.birds === true || options.birds === false ? options.birds : { scale: options.birds };
  if (v === false || v === 0) return null;
  if (typeof v === 'number') return { count: v };
  return { scale: 1, ...(typeof v === 'object' ? v : null) };
}

/**
 * planWildlife(map, options) -> { herds, hoppers, prowlers, coveys, waders, soarers, songbirds, migration,
 * butterflies, dragonflies, fish }: lists of groups. Options as in map.wildlife().
 */
export function planWildlife(map, options = {}, { ground = new Ground(map), mobile = false } = {}) {
  for (const k of Object.keys(options)) if (!KINDS.includes(k) && !['birds', 'density', 'area', 'seed', 'shy', 'view'].includes(k)) throw new Error(`wildlife: unknown option "${k}" (known: ${KINDS.join(', ')}, birds, density, area, seed, shy, view)`);
  const { density = 1, area = null, seed = map.seed } = options;
  const t = map.terrain, half = map.size / 2, plan = Object.fromEntries(KINDS.map((k) => [k, []]));
  const brush = makeBrush(area, map.size);
  const minX = Math.max(brush.minX, -half + 8), maxX = Math.min(brush.maxX, half - 8), minZ = Math.max(brush.minZ, -half + 8), maxZ = Math.min(brush.maxZ, half - 8);
  if (maxX <= minX || maxZ <= minZ) return plan;
  const hectares = ((maxX - minX) * (maxZ - minZ)) / 1e4;
  const inside = (x, z) => x > minX && x < maxX && z > minZ && z < maxZ && brush.weight(x, z) > 0.3;
  const want = (o, perHectare, lo, hi) => o.count ?? clamp(Math.round(hectares * perHectare * density * o.scale), Math.min(lo, Math.ceil(lo * density * o.scale)), hi);
  const count = (r, o, lo, hi) => { const [a, b] = Array.isArray(o.size) ? o.size : o.size ? [o.size, o.size] : [lo, hi]; return r.int(a, b); };

  // The place the player sees first: some of every kind should be in that picture.
  const v = options.view === false ? null : options.view ?? map.viewOptions;
  const eye = v && { x: v.position[0], y: v.position[1], z: v.position[2], yaw: Math.atan2(v.target[0] - v.position[0], v.target[2] - v.position[2]) };
  // From high up the picture starts farther away.
  const lift = eye ? Math.max(0, eye.y - t.heightAt(eye.x, eye.z) - 3) * 1.6 : 0;
  const visible = (x, z, above = 1) => {
    if (!eye) return false;
    const y = t.heightAt(x, z) + above;
    for (let i = 1; i < 14; i++) {
      const f = i / 14;
      if (t.heightAt(eye.x + (x - eye.x) * f, eye.z + (z - eye.z) * f) > eye.y + (y - eye.y) * f - 0.1) return false;
    }
    // A crown or a rock in the line of sight.
    const L = Math.hypot(x - eye.x, z - eye.z), dx = (x - eye.x) / L, dz = (z - eye.z) / L;
    for (const s of ground.solids) {
      const u = (s.x - eye.x) * dx + (s.z - eye.z) * dz;
      if (u < 2 || u > L - 1) continue;
      const { r, top } = extent(s.name);
      if (Math.abs((s.x - eye.x) * dz - (s.z - eye.z) * dx) < r * s.scale * 0.9 && s.y + top * s.scale > eye.y + ((y - eye.y) * u) / L) return false;
    }
    return true;
  };

  /**
   * Homes for `n` groups: seeded random spots with score(x, z) > 0, at least `apart` metres from each other;
   * the first ones inside the opening view, near..far metres away, if a spot there scores.
   */
  const taken = []; // groups already in the opening view: the others keep a little away from them
  const homes = (label, n, apart, score, { near = 0, far = 0, first = 1, above = 1, side = 0.42 } = {}) => {
    const r = rng(`wildlife:${seed}:${label}`), out = [];
    const clear = (x, z) => out.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > apart * apart);
    if (eye && far) {
      for (let k = 0; k < first && out.length < n; k++) {
        let best = null, top = 0;
        for (let i = 0; i < 160; i++) {
          const a = eye.yaw + r.range(-side, side), d = lift + r.range(near, far), x = eye.x + Math.sin(a) * d, z = eye.z + Math.cos(a) * d;
          if (!inside(x, z) || !out.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > apart * apart * 0.2) || !taken.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > 130)) continue;
          const s = score(x, z);
          if (s <= top || !visible(x, z, above)) continue;
          top = s;
          best = { x, z };
        }
        if (best) { out.push(best); taken.push(best); }
      }
    }
    for (let i = 0; i < n * 60 && out.length < n; i++) {
      const x = r.range(minX, maxX), z = r.range(minZ, maxZ);
      if (inside(x, z) && clear(x, z) && r() < score(x, z)) out.push({ x, z });
    }
    return { r, out };
  };

  const put = (kind, fn) => { const o = amount(options, kind); if (o) fn(o, plan[kind]); };

  put('herds', (o, list) => {
    const { r, out } = homes('herds', want(o, 0.11, 1, 16), 70, (x, z) => {
      const s = t.slopeAt(x, z);
      if (s > 23 || !ground.free(x, z)) return 0;
      const open = ground.open(x, z, 16);
      return open < 0.75 ? 0 : (open - 0.5) * 2 * (0.2 + 0.8 * t.grassAt(x, z)) * (1 - s / 26);
    }, { near: 20, far: 46, first: 2 });
    for (const p of out) list.push({ ...p, size: count(r, o, mobile ? 5 : 6, mobile ? 8 : 11), seed: r.int(1, 1e6) });
  });
  // Small ones: where the grass is short enough to see them (paths, banks, thin grass) if the map has such places.
  const low = (x, z) => { const s = t.slopeAt(x, z); return s > 24 || !ground.free(x, z) || ground.open(x, z, 6) < 0.6 ? 0 : 0.15 + 0.85 * (1 - t.grassAt(x, z)); };
  put('hoppers', (o, list) => {
    const { r, out } = homes('hoppers', want(o, 0.32, 2, 40), 26, low, { near: 11, far: 24, first: 2, above: 0.4 });
    for (const p of out) list.push({ ...p, size: count(r, o, 1, 3), seed: r.int(1, 1e6) });
  });
  put('prowlers', (o, list) => {
    const { r, out } = homes('prowlers', want(o, 0.05, 1, 8), 90, low, { near: 22, far: 48, above: 0.5 });
    for (const p of out) list.push({ ...p, size: 1, seed: r.int(1, 1e6) });
  });
  put('coveys', (o, list) => {
    const { r, out } = homes('coveys', want(o, 0.26, 2, 36), 30, low, { near: 9, far: 20, above: 0.3 });
    for (const p of out) list.push({ ...p, size: count(r, o, 4, mobile ? 6 : 8), seed: r.int(1, 1e6) });
  });

  // Water: shallows for the waders, reeds and banks for dragonflies, deeper water near the shore for fish.
  if (map.waters.length) {
    const step = Math.max(1, Math.round(2.4 / t.cell)), shallow = [], deep = [], r = rng(`wildlife:${seed}:water`);
    for (let j = 2; j < t.res - 2; j += step) {
      for (let i = 2; i < t.res - 2; i += step) {
        const k = j * t.res + i;
        if (!map.waters.some((w) => w.mask[k])) continue;
        const x = -half + i * t.cell, z = -half + j * t.cell;
        if (!inside(x, z)) continue;
        const level = map.waterLevelAt(x, z), depth = level - t.heightAt(x, z);
        if (depth > 0.04 && depth < 0.34 && t.slopeAt(x, z) < 20) shallow.push({ x, z });
        else if (depth > 0.9 && level > -Infinity && !riverAt(map, k)) deep.push({ x, z, y: level });
      }
    }
    const seen = (p) => (eye ? clamp(1.4 - Math.hypot(p.x - eye.x, p.z - eye.z) / 220) + (Math.cos(Math.atan2(p.x - eye.x, p.z - eye.z) - eye.yaw) > 0.86 && visible(p.x, p.z, 0.8) ? 1 : 0) : 0);
    const spread = (cells, n, apart, ahead) => {
      const out = [], pool = cells.map((p) => ({ p, w: r() }));
      // The best ones in the opening view first, the rest at random.
      if (eye && ahead) for (const q of pool) { const d = Math.hypot(q.p.x - eye.x, q.p.z - eye.z); if (d > ahead[0] && d < ahead[1]) q.w -= seen(q.p); }
      pool.sort((a, b) => a.w - b.w);
      for (const { p } of pool) { if (out.length >= n) break; if (out.every((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 > apart * apart)) out.push(p); }
      return out;
    };
    put('waders', (o, list) => {
      const spots = spread(shallow, 160, 7, null);
      for (const p of spread(shallow, want({ ...o, scale: o.scale * Math.min(1, shallow.length / 200) }, 0.12, shallow.length > 12 ? 2 : 0, 18), 34, [12, 70])) {
        list.push({ ...p, size: count(r, o, 2, 4), seed: r.int(1, 1e6), spots: spots.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 130) });
      }
    });
    put('dragonflies', (o, list) => {
      const reeds = map.scatterer.instances.filter((i) => /^(reed|lily)/.test(i.name) && inside(i.x, i.z));
      const places = [...reeds.map((i) => ({ x: i.x, z: i.z })), ...shallow.filter((_, i) => i % 6 === 0)];
      for (const p of spread(places, want(o, 0.5, places.length ? 3 : 0, 60), 9, [3, 30])) list.push({ ...p, size: count(r, o, 2, 4), seed: r.int(1, 1e6), y: Math.max(map.waterLevelAt(p.x, p.z), t.heightAt(p.x, p.z)) });
    });
    put('fish', (o, list) => {
      const near = deep.filter((p) => shoreWithin(map, p, 26));
      for (const p of spread(near, want(o, 0.3, near.length ? 2 : 0, 40), 22, [5, 45])) list.push({ ...p, size: count(r, o, 4, 6), seed: r.int(1, 1e6) });
    });
  }

  // Trees with a crown: perches of the songbirds.
  const crowns = map.scatterer.instances.filter((i) => i.name.startsWith('tree.') && i.name !== 'tree.sapling' && inside(i.x, i.z));
  if (crowns.length > 3) {
    put('songbirds', (o, list) => {
      const r = rng(`wildlife:${seed}:songbirds`), n = want(o, 0.22, 2, 26), pool = crowns.map((c) => ({ c, w: r() }));
      if (eye) for (const q of pool) { const d = Math.hypot(q.c.x - eye.x, q.c.z - eye.z); if (d > 14 && d < 130 && Math.cos(Math.atan2(q.c.x - eye.x, q.c.z - eye.z) - eye.yaw) > 0.84) q.w -= 2 - d / 130; }
      pool.sort((a, b) => a.w - b.w);
      for (const { c } of pool) {
        if (list.length >= n) break;
        if (list.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < 55)) continue;
        const trees = crowns.filter((q) => { const d = Math.hypot(q.x - c.x, q.z - c.z); return d > 0 && d < 60; }).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z)).filter((_, i, all) => i % Math.max(1, Math.floor(all.length / 5)) === 0).slice(0, 5);
        list.push({ x: c.x, z: c.z, size: count(r, o, mobile ? 9 : 12, mobile ? 12 : 20), seed: r.int(1, 1e6), color: r.int(0, 3), first: !!eye && list.length === 0, trees: [c, ...trees].map(perch) });
      }
    });
  }

  put('soarers', (o, list) => {
    const n = want(o, 0.035, 1, 8);
    // High ground that stands out; one pair in the opening view.
    const { r, out } = homes('soarers', n, 170, (x, z) => { const h = t.heightAt(x, z), m = (t.heightAt(x + 60, z) + t.heightAt(x - 60, z) + t.heightAt(x, z + 60) + t.heightAt(x, z - 60)) / 4; return clamp(0.06 + (h - m) / 22); }, { near: 70, far: 125, above: 60, side: 0.3 });
    for (const p of out) {
      const radius = r.range(20, 34);
      let top = -Infinity;
      for (let i = 0; i < 12; i++) top = Math.max(top, t.heightAt(p.x + Math.cos(i) * radius * (i % 3) * 0.6, p.z + Math.sin(i) * radius * (i % 3) * 0.6));
      // The first ones not above the upper edge of the opening picture.
      const y = eye && list.length === 0 ? Math.max(top + 12, eye.y + 0.2 * Math.hypot(p.x - eye.x, p.z - eye.z)) : top + r.range(20, 30);
      list.push({ ...p, y, radius, size: count(r, o, 2, 3), seed: r.int(1, 1e6) });
    }
  });
  put('migration', (o, list) => {
    const r = rng(`wildlife:${seed}:migration`);
    const n = o.count ?? (o.scale > 0 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      // Across the opening view, far enough to be seen whole.
      const yaw = (eye ? eye.yaw : r.range(0, 6.28)) + r.sign() * r.range(0.95, 1.2), d = r.range(95, 125) + i * 60;
      const x = eye ? eye.x + Math.sin(eye.yaw) * d : 0, z = eye ? eye.z + Math.cos(eye.yaw) * d : 0;
      let ground = -Infinity;
      for (let q = -5; q <= 5; q++) ground = Math.max(ground, t.heightAt(x + Math.sin(yaw) * q * 50, z + Math.cos(yaw) * q * 50));
      const y = Math.max(ground + 24, eye ? eye.y + d * 0.2 : 0);
      list.push({ x, z, y, yaw, lap: map.size + 700, size: count(r, o, 9, 13), seed: r.int(1, 1e6) });
    }
  });

  put('butterflies', (o, list) => {
    const r = rng(`wildlife:${seed}:butterflies`), cells = new Map();
    for (const i of map.scatterer.instances) {
      if (!/^(flower|plant\.clover|bush\.(flowering|heather))/.test(i.name) || !inside(i.x, i.z)) continue;
      const key = Math.floor(i.x / 12) + 4096 * Math.floor(i.z / 12);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(i);
    }
    const patches = [...cells.values()].filter((c) => c.length >= 6);
    for (const c of patches) {
      const stops = [];
      for (let k = 0; k < Math.min(12, c.length); k++) { const i = c[Math.floor(((k + r() * 0.9) / Math.min(12, c.length)) * c.length) % c.length]; stops.push(i.x, i.y + bloom(i.name) * i.scale, i.z); }
      const x = c.reduce((s, i) => s + i.x, 0) / c.length, z = c.reduce((s, i) => s + i.z, 0) / c.length;
      if (o.count === undefined && r() > 1.6 * density * o.scale) continue;
      // More of them where the player starts: they are only visible close by.
      const lively = eye && Math.hypot(x - eye.x, z - eye.z) < 34 ? 2 : 1;
      list.push({ x, z, stops, size: count(r, o, 3, clamp(Math.round(c.length / 6), 4, 9)) * (o.size ? 1 : lively), seed: r.int(1, 1e6) });
      if (o.count !== undefined && list.length >= o.count) break;
    }
  });
  return plan;
}

const riverAt = (map, k) => map.waters.some((w) => w.kind === 'river' && w.mask[k]);

function shoreWithin(map, p, d) {
  for (let i = 0; i < 8; i++) { const a = i * 0.785; if (map.waterLevelAt(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d) === -Infinity) return true; }
  return false;
}

const _sizes = new Map();
/** Half width and height of an asset at scale 1. */
function extent(name) {
  if (!_sizes.has(name)) {
    let r = 0.3, top = 0.5;
    if (hasAsset(name)) for (const { geometry } of assetParts(name)) { const b = geometry.boundingBox; r = Math.max(r, (b.max.x - b.min.x) / 2, (b.max.z - b.min.z) / 2); top = Math.max(top, b.max.y); }
    _sizes.set(name, { r, top });
  }
  return _sizes.get(name);
}

/** Crown of a tree: middle and half extents. */
function perch(inst) {
  const { r, top } = extent(inst.name), s = inst.scale;
  return { x: inst.x, y: inst.y + top * 0.62 * s, z: inst.z, r: r * 0.72 * s, h: top * 0.37 * s };
}

const _bloom = new Map();
/** Height of the flower heads of a plant at scale 1. */
function bloom(name) {
  if (!_bloom.has(name)) {
    const h = hasAsset(name) ? assetInfo(name).params.height : null;
    _bloom.set(name, typeof h === 'number' ? h * 0.96 : 0.6);
  }
  return _bloom.get(name);
}
