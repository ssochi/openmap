// What grows where: facts about the finished terrain (SiteFacts) and the sward derived from them (growSward).
//
// The sward is the living cover of the open ground as four fields on one grid: height, tone (straw .. lush), bare
// earth and litter, plus the drifts of flowers. The terrain shader paints it, the grass blades follow it in the
// vertex stage (Grass.js), tiles thin out where it is worn (grassFields.js) and map.dress() places its plants by
// it, so a stand of tall grass is the same stand close up, on the far slope and in the recipe.
//
// Everything is read from terrain facts (height, slope, hollows, distance to water / paths / rocks / trees) plus
// seeded noise. Pure JS: runs in Node.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three';
import { assetInfo, assetParts } from '../assets/index.js';
import { isMobileTier } from '../render/tier.js';
import { Noise, clamp, lerp, smoothstep } from '../modeler/math.js';

/** map.grass({ patches: { ... } }): how varied the sward is. patches: false = one even lawn. */
export const PATCH_DEFAULTS = Object.freeze({
  scale: 1, // size of the patches (1: tall stands some 20-60 m across)
  tall: 0.26, // share of the open ground under waist-high stands
  short: 0.3, // share under short cropped turf
  dry: 0.5, // 0 = everything green .. 1 = much straw
  bloom: 0.26, // share of the open ground with flowers in the grass
  bare: 0.5, // bare earth in worn places
  moss: 1, // moss at the foot of rocks and under trees
  flowers: null, // colours of the drifts (default: a few picked by the seed)
});

/** Colours of the flower drifts that maps pick from. */
const BLOOMS = ['#f7f3e2', '#f4cf45', '#c79be0', '#f08a5c', '#f3b3c4'];

/** Flowers of placed assets as they colour the field from afar. */
const ASSET_BLOOM = {
  'flower.daisy': '#f7f3e2', 'flower.poppy': '#ee6a42', 'flower.bluebell': '#9a90ea', 'flower.wild': '#efdf9a',
  'flower.foxglove': '#cf84ba', 'flower.lavender': '#a188d8', 'bush.heather': '#b878a8',
};

/** Cells a side at most (phones: coarser, the bake is a noticeable part of their loading time). */
export const SWARD_MAX_RES = 513, SWARD_MOBILE_RES = 321;
/** Texture value of blade height factor 1 (the byte / this = factor, up to 3). */
const HEIGHT_ONE = 85;

const _crowns = new Map();
/** Radius (m) of an asset's crown shade at scale 1; 0 for anything but leafy trees. */
export function crownRadius(name) {
  if (!name.startsWith('tree.') || name === 'tree.dead') return 0;
  if (!_crowns.has(name)) {
    let x0 = 0, x1 = 0, z0 = 0, z1 = 0;
    for (const { geometry } of assetParts(name, { seed: 1 })) {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox;
      x0 = Math.min(x0, min.x); x1 = Math.max(x1, max.x); z0 = Math.min(z0, min.z); z1 = Math.max(z1, max.z);
    }
    _crowns.set(name, Math.max(x1 - x0, z1 - z0) * 0.42);
  }
  return _crowns.get(name);
}

/** Two-pass chamfer distance (m) to the cells where d is 0; d must hold 0 or Infinity. In place. */
export function distanceField(d, res, cell) {
  const a = cell, b = cell * Math.SQRT2;
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const k = j * res + i;
      let v = d[k];
      if (v === 0) continue;
      if (i > 0 && d[k - 1] + a < v) v = d[k - 1] + a;
      if (j > 0) {
        if (d[k - res] + a < v) v = d[k - res] + a;
        if (i > 0 && d[k - res - 1] + b < v) v = d[k - res - 1] + b;
        if (i < res - 1 && d[k - res + 1] + b < v) v = d[k - res + 1] + b;
      }
      d[k] = v;
    }
  }
  for (let j = res - 1; j >= 0; j--) {
    for (let i = res - 1; i >= 0; i--) {
      const k = j * res + i;
      let v = d[k];
      if (v === 0) continue;
      if (i < res - 1 && d[k + 1] + a < v) v = d[k + 1] + a;
      if (j < res - 1) {
        if (d[k + res] + a < v) v = d[k + res] + a;
        if (i < res - 1 && d[k + res + 1] + b < v) v = d[k + res + 1] + b;
        if (i > 0 && d[k + res - 1] + b < v) v = d[k + res - 1] + b;
      }
      d[k] = v;
    }
  }
  return d;
}

/** Mean of `src` over a (2 r + 1)^2 window (running sums, edges clamped). */
function boxBlur(src, res, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  const pass = (from, to, step, line) => {
    const n = 2 * r + 1;
    for (let l = 0; l < res; l++) {
      const o = l * line, at = (i) => from[o + (i < 0 ? 0 : i >= res ? res - 1 : i) * step];
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < res; i++) {
        to[o + i * step] = sum / n;
        sum += at(i + r + 1) - at(i - r);
      }
    }
  };
  pass(src, tmp, 1, res);
  pass(tmp, out, res, 1);
  return out;
}

/** Terrain facts on a grid over the whole map (at most maxRes cells a side). */
export class SiteFacts {
  constructor(map, maxRes = isMobileTier() ? SWARD_MOBILE_RES : SWARD_MAX_RES) {
    const t = map.terrain;
    this.map = map;
    this.size = t.size;
    this.res = Math.min(maxRes, t.res);
    this.cell = t.size / (this.res - 1);
    const { res, cell, size } = this, n = res * res, half = size / 2;
    const ratio = (t.res - 1) / (res - 1);
    this.height = new Float32Array(n);
    this.slope = new Float32Array(n); // degrees
    this.grass = new Float32Array(n); // the painted grass layer
    this.path = new Float32Array(n).fill(Infinity); // m to trodden ground
    this.fresh = new Float32Array(n).fill(Infinity); // m to a lake or river
    this.sea = new Float32Array(n).fill(Infinity); // m to the sea
    this.rock = new Float32Array(n).fill(Infinity); // m to a rock or a cliff
    this.props = new Float32Array(n).fill(Infinity); // m to something people built
    this.wood = new Float32Array(n).fill(Infinity); // m to the edge of the nearest crown
    this.canopy = new Float32Array(n); // tree cover 0..1
    const { dirt, rock, grass } = t.layers;
    const near = new Int32Array(res);
    for (let i = 0; i < res; i++) near[i] = Math.round(i * ratio);
    const e = t.cell;
    for (let j = 0; j < res; j++) {
      const z = -half + j * cell;
      for (let i = 0; i < res; i++) {
        const k = j * res + i, s = near[j] * t.res + near[i];
        const x = -half + i * cell;
        this.height[k] = t.heights[s];
        this.grass[k] = grass[s];
        const dx = t.heightAt(x + e, z) - t.heightAt(x - e, z), dz = t.heightAt(x, z + e) - t.heightAt(x, z - e);
        this.slope[k] = Math.atan(Math.sqrt(dx * dx + dz * dz) / (2 * e)) * (180 / Math.PI);
        if (dirt[s] > 0.6) this.path[k] = 0;
        if (rock[s] > 0.5 || this.slope[k] > t.rockSlope) this.rock[k] = 0;
        for (const w of map.waters) if (w.mask[s]) (w.kind === 'sea' ? this.sea : this.fresh)[k] = 0;
      }
    }
    for (const inst of map.scatterer.instances) {
      const crown = crownRadius(inst.name) * inst.scale;
      if (crown > 0) {
        this._disc(inst.x, inst.z, crown * 1.15, (k, d) => {
          this.canopy[k] = 1 - (1 - this.canopy[k]) * (1 - 0.85 * (1 - d * d));
          this.wood[k] = 0;
        });
        continue;
      }
      const { category, radius } = assetInfo(inst.name);
      const r = radius * inst.scale;
      if (category === 'rock' && r > 0.7) this._disc(inst.x, inst.z, r, (k) => { this.rock[k] = 0; });
      else if (/^(ruin|camp|sign|marker|fence|bridge)\./.test(inst.name)) this._disc(inst.x, inst.z, r, (k) => { this.props[k] = 0; });
    }
    for (const d of [this.path, this.fresh, this.sea, this.rock, this.props, this.wood]) distanceField(d, res, cell);
    // > 0: in a hollow (m below the mean ground around), < 0: on a knoll.
    const mean = boxBlur(boxBlur(this.height, res, Math.max(1, Math.round(7 / cell))), res, Math.max(1, Math.round(5 / cell)));
    this.hollow = mean.map((h, k) => h - this.height[k]);
  }

  /** fn(k, distance / radius) for the cells of a disc (at least the nearest cell). */
  _disc(x, z, r, fn) {
    const { res, cell, size } = this;
    const cx = (x + size / 2) / cell, cz = (z + size / 2) / cell, rc = Math.max(r / cell, 0.71);
    const i0 = Math.max(0, Math.ceil(cx - rc)), i1 = Math.min(res - 1, Math.floor(cx + rc));
    const j0 = Math.max(0, Math.ceil(cz - rc)), j1 = Math.min(res - 1, Math.floor(cz + rc));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(i - cx, j - cz) / rc;
      if (d < 1) fn(j * res + i, d);
    }
  }

  /** Bilinear sample of a field of this grid; the last cell row / column clamps. */
  at(field, x, z) {
    const { res, cell, size } = this;
    const fx = clamp((x + size / 2) / cell, 0, res - 1.0001), fz = clamp((z + size / 2) / cell, 0, res - 1.0001);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * res + i;
    const a = field[k], b = field[k + 1], c = field[k + res], d = field[k + res + 1];
    if (a === Infinity || b === Infinity || c === Infinity || d === Infinity) return Math.min(a, b, c, d);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
}

/** Noise over the facts' grid, evaluated on a coarser lattice (features are several steps wide) and interpolated. */
function wideNoise(noise, facts, scale, z, octaves = 2) {
  const { res, cell, size } = facts;
  const step = Math.max(1, Math.floor(scale / 2 ** (octaves - 1) / 5 / cell));
  const n = Math.ceil((res - 1) / step) + 1;
  const lattice = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    lattice[j * n + i] = noise.fbm((-size / 2 + i * step * cell) / scale, (-size / 2 + j * step * cell) / scale, z, { octaves });
  }
  if (step === 1) return lattice;
  const out = new Float32Array(res * res);
  for (let j = 0; j < res; j++) {
    const fz = j / step, b = Math.min(n - 2, fz | 0), v = fz - b;
    for (let i = 0; i < res; i++) {
      const fx = i / step, a = Math.min(n - 2, fx | 0), u = fx - a, k = b * n + a;
      out[j * res + i] = (lattice[k] * (1 - u) + lattice[k + 1] * u) * (1 - v) + (lattice[k + n] * (1 - u) + lattice[k + n + 1] * u) * v;
    }
  }
  return out;
}

/** Value below which the share q of the field lies (from a regular sample of the open ground). */
function quantile(field, open, q) {
  const s = [];
  const step = Math.max(1, Math.floor(field.length / 6000)) | 1;
  for (let k = 0; k < field.length; k += step) if (open[k] > 0.5) s.push(field[k]);
  if (!s.length) return q < 0.5 ? -Infinity : Infinity;
  s.sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * s.length)))];
}

/**
 * The sward of a map: { res, size, height, tone, bare, litter, tall, short, wet, bloom, kinds, cover(x, z) }.
 *   height  blade height factor (1 = the map's grass height), 0.3 .. 2.2
 *   tone    0 straw .. 0.5 the map's own green .. 1 lush dark green
 *   bare    0..1 bare earth, litter 0..1 fallen leaves under trees
 *   bloom   0..1 flowers in the grass, of kind `kinds[k]` (index into `colors`)
 * facts: SiteFacts; options: PATCH_DEFAULTS; seed: of the map.
 */
export function growSward(facts, options = {}, seed = 1) {
  const o = { ...PATCH_DEFAULTS, ...options };
  const { res } = facts, n = res * res;
  const noise = new Noise(`sward:${seed}`);
  const s = Math.max(0.2, o.scale);
  const wide = wideNoise(noise, facts, 72 * s, 0), mid = wideNoise(noise, facts, 24 * s, 5), turf = wideNoise(noise, facts, 48 * s, 9);
  const moist = wideNoise(noise, facts, 150 * s, 13), fine = wideNoise(noise, facts, 7, 17), tiny = wideNoise(noise, facts, 3.4, 21, 1);
  const height = new Float32Array(n), tone = new Float32Array(n), bare = new Float32Array(n), litter = new Float32Array(n);
  const tall = new Float32Array(n), short = new Float32Array(n), wet = new Float32Array(n), bloom = new Float32Array(n), mossy = new Float32Array(n);
  const kinds = new Uint8Array(n), open = new Float32Array(n);
  // Two stand fields: raw noise, then thresholds at the share of the open ground asked for.
  const a = new Float32Array(n), b = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    open[k] = facts.grass[k] * (1 - smoothstep(0.15, 0.5, facts.canopy[k])) * (1 - smoothstep(20, 30, facts.slope[k])) * (facts.fresh[k] > 0 && facts.sea[k] > 0 ? 1 : 0);
    a[k] = wide[k] * 0.6 + mid[k] * 0.62 + fine[k] * 0.14;
    b[k] = turf[k] * 0.75 + mid[k] * 0.3 + fine[k] * 0.16;
  }
  const tT = quantile(a, open, 1 - clamp(o.tall)), tS = quantile(b, open, clamp(o.short));
  // Flower drifts: a few kinds, each with a field of its own; the strongest wins.
  const colors = o.flowers && o.flowers.length ? [...o.flowers] : pickBlooms(seed);
  const drifts = colors.map((_, i) => wideNoise(noise, facts, (38 + 9 * (i % 3)) * s, 31 + i * 7));
  const best = new Float32Array(n).fill(-Infinity);
  drifts.forEach((d, i) => { for (let k = 0; k < n; k++) { const v = d[k] + fine[k] * 0.12; if (v > best[k]) { best[k] = v; kinds[k] = i; } } });
  const tB = quantile(best, open, 1 - clamp(o.bloom));

  for (let k = 0; k < n; k++) {
    const shade = smoothstep(0.12, 0.55, facts.canopy[k]);
    const slope = facts.slope[k], hollow = facts.hollow[k];
    const fresh = facts.fresh[k], sea = facts.sea[k];
    const damp = Math.max(1 - smoothstep(2, 11 + fine[k] * 8, fresh), smoothstep(0.35, 1.5, hollow + moist[k] * 0.8) * (1 - smoothstep(8, 20, slope)));
    const crag = 1 - smoothstep(0.5, 7 + fine[k] * 8, facts.rock[k]);
    const knoll = smoothstep(0.7, 2.4, -hollow - moist[k]) * 0.9;
    const poor = clamp(Math.max(knoll, crag * smoothstep(9, 24, slope), smoothstep(19, 32, slope) * 0.8, 1 - smoothstep(3, 12, sea)));
    // Trodden: next to paths and around buildings; ragged, not a ribbon.
    const tread = 1 - smoothstep(0.3, 2.3 + mid[k] * 2.4 + fine[k] * 2.4, Math.min(facts.path[k], facts.props[k]));
    let T = smoothstep(tT - 0.02, tT + 0.07, a[k]) * (1 - shade) * (1 - tread) * (1 - poor * 0.85) * (1 - smoothstep(18, 30, slope));
    T *= 1 - 0.75 * damp;
    const S = (1 - smoothstep(tS - 0.05, tS + 0.02, b[k])) * (1 - T) * (1 - damp * 0.6);
    let h = lerp(1 + mid[k] * 0.7, 0.4, S);
    h = lerp(h, 2.05 + mid[k] * 0.5, T);
    h = lerp(h, Math.max(h, 1.5 + fine[k] * 0.5), damp * (1 - shade * 0.6));
    h = lerp(h, 0.55, poor);
    h = lerp(h, 0.62, shade);
    // Taller where nothing grazes: along the foot of rocks and walls.
    h *= 1 + 0.6 * (1 - smoothstep(0.4, 1.7, facts.rock[k])) * (1 - smoothstep(12, 24, slope));
    h = lerp(h, 0.48, tread);
    h *= 1 + fine[k] * 0.22 + tiny[k] * 0.12;
    const warm = clamp(o.dry + moist[k] * 0.9);
    let g = 0.5 + moist[k] * -0.35 + mid[k] * 0.22 + fine[k] * 0.12;
    g = lerp(g, lerp(0.62, 0.04, smoothstep(0.2, 0.45, warm)), T);
    g = lerp(g, 0.56, S * 0.6);
    g = lerp(g, lerp(0.42, 0.1, clamp(o.dry * 1.4)), poor * 0.9);
    g = lerp(g, 0.97, damp * 0.9);
    g = lerp(g, 0.8, shade * 0.8);
    g = lerp(g, 0.36, tread * 0.6 * (1 - shade));
    const worn = tread * 0.5 + poor * 0.24 + S * 0.16 + fine[k] * 0.6 + tiny[k] * 0.4;
    bare[k] = clamp(smoothstep(0.42, 0.72, worn) * o.bare * 1.7) * (1 - damp) * (1 - T) * (1 - 0.8 * shade);
    litter[k] = shade * smoothstep(-0.25, 0.2, fine[k] + tiny[k] * 0.4);
    // Moss: cushions at the foot of rocks and in the shade of trees, never on trodden or dry ground. Stored as
    // "very lush and very short"; the terrain shader draws it from that.
    const moss = clamp(o.moss * Math.max((1 - smoothstep(0.7, 2.6, facts.rock[k] + fine[k] * 2.4)) * smoothstep(-0.25, 0.1, tiny[k] + moist[k] * 0.5), shade * smoothstep(0.14, 0.3, mid[k] + tiny[k] * 0.3))
      * (1 - poor * 0.8) * (1 - tread) * (sea > 8 ? 1 : 0));
    h = lerp(h, 0.3, moss);
    g = lerp(g, 1, clamp(moss * 1.2));
    mossy[k] = moss;
    height[k] = clamp(h, 0.2, 2.4);
    tone[k] = clamp(g);
    tall[k] = T; short[k] = S; wet[k] = damp;
    // Drifts, and a few strays anywhere.
    bloom[k] = Math.max(o.bloom > 0 ? 0.07 : 0, smoothstep(tB - 0.02, tB + 0.16, best[k] + tiny[k] * 0.05)) * (1 - shade * 0.85) * (1 - tread * 0.8) * (1 - T * 0.8) * (1 - bare[k]) * (1 - smoothstep(22, 32, slope)) * (sea > 6 ? 1 : 0);
  }
  return {
    res, size: facts.size, facts, height, tone, bare, litter, tall, short, wet, moss: mossy, bloom, kinds, colors,
    /** Share of the blades that stand: fewer on bare earth, moss, under trees and on poor ground. */
    cover: (x, z) => clamp(1 - facts.at(bare, x, z) * 0.95) * (1 - 0.3 * clamp(facts.at(litter, x, z))) * (1 - 0.6 * clamp(facts.at(mossy, x, z))),
  };
}

function pickBlooms(seed) {
  const r = new Noise(`blooms:${seed}`).perm;
  const order = BLOOMS.map((c, i) => [r[i], c]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  return order.slice(0, 4);
}

const srgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function fieldTexture(data, res, name) {
  const tex = new DataTexture(data, res, res, RGBAFormat, UnsignedByteType);
  tex.name = name;
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** RGBA8: R height factor * 85, G tone, B bare, A litter. */
export function createSwardTexture(sward) {
  const { res, height, tone, bare, litter } = sward;
  const data = new Uint8Array(res * res * 4);
  for (let k = 0; k < res * res; k++) {
    data[k * 4] = Math.min(255, Math.round(height[k] * HEIGHT_ONE));
    data[k * 4 + 1] = Math.round(tone[k] * 255);
    data[k * 4 + 2] = Math.round(bare[k] * 255);
    data[k * 4 + 3] = Math.round(litter[k] * 255);
  }
  return fieldTexture(data, res, 'om-sward');
}

/**
 * RGBA8 flower drifts: RGB the colour (square root of linear, so it interpolates softly), A how many flowers.
 * The sward's own drifts plus every flower asset placed on the map: its colour stays on the slope where the
 * models themselves are too far away to be drawn, and the blades between them bloom along.
 */
export function createBloomTexture(sward, instances = []) {
  const { res, bloom, kinds, colors, facts } = sward;
  const n = res * res;
  const amount = new Float32Array(n), rgb = new Float32Array(n * 3);
  const linear = (hex) => srgb(hex).map((v) => (v / 255) ** 2.2);
  const own = colors.map(linear);
  for (let k = 0; k < n; k++) {
    const c = own[kinds[k]], w = bloom[k];
    amount[k] = w;
    for (let i = 0; i < 3; i++) rgb[k * 3 + i] = c[i] * w;
  }
  const byName = new Map();
  for (const inst of instances) {
    const hex = ASSET_BLOOM[inst.name];
    if (!hex) continue;
    if (!byName.has(inst.name)) byName.set(inst.name, linear(hex));
    const c = byName.get(inst.name);
    facts._disc(inst.x, inst.z, 1.7, (k, d) => {
      const w = 0.5 * (1 - d * d) / Math.max(1, facts.cell);
      amount[k] += w;
      for (let i = 0; i < 3; i++) rgb[k * 3 + i] += c[i] * w;
    });
  }
  const data = new Uint8Array(n * 4);
  const grey = [0.8, 0.8, 0.7];
  for (let k = 0; k < n; k++) {
    const w = amount[k];
    for (let i = 0; i < 3; i++) data[k * 4 + i] = Math.round(Math.sqrt(w > 1e-4 ? rgb[k * 3 + i] / w : grey[i]) * 255);
    data[k * 4 + 3] = Math.round(Math.min(1, w) * 255);
  }
  // Colour one cell beyond the drifts, so their rims do not fade to grey.
  for (let j = 1; j < res - 1; j++) for (let i = 1; i < res - 1; i++) {
    const k = j * res + i;
    if (amount[k] > 1e-4) continue;
    for (const q of [k - 1, k + 1, k - res, k + res]) if (amount[q] > 1e-4) { for (let c = 0; c < 3; c++) data[k * 4 + c] = data[q * 4 + c]; break; }
  }
  return fieldTexture(data, res, 'om-bloom');
}
