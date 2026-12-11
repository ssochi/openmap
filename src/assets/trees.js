// Trees. Every generator returns a PolyMesh standing on y = 0 at the origin.
import { Vector3 } from 'three';
import { PolyMesh, cone, merge } from '../modeler/index.js';
import { TAU, clamp, lerp } from '../modeler/math.js';
import { defineAsset } from './registry.js';
import { blob, growPath, leafCards, limb, ringDirections } from './parts.js';

const BARK = { color: '#ffffff' };
const leafCore = (wind) => ({ foliage: true, wind });
const leafCard = (wind) => ({ foliage: true, alpha: 'leaf', side: 'double', wind });

/** Shade a canopy: bottom-to-top colour ramp, unified normals, wind weights. */
function finishCanopy(mesh, { center, colors, height, sway = 0.22, normalBlend = 0.7, seed = 1 }) {
  const b = mesh.bounds();
  mesh.spherizeNormals({ center: [center.x, lerp(b.min.y, center.y, 0.6), center.z], blend: normalBlend });
  mesh.gradient('y', [[0, colors[0]], [0.55, colors[1]], [1, colors[2]]], { noise: 0.22, scale: 0.35, seed });
  mesh.wind((p) => sway * clamp(p.y / height) * (0.6 + 0.4 * clamp((p.y - b.min.y) / (b.max.y - b.min.y))));
  return mesh;
}

defineAsset('tree.oak', {
  description: 'Broadleaf tree with a wide, rounded, fluffy canopy (Hyrule field tree).',
  radius: 0.6,
  params: {
    height: 9, // overall height in metres
    spread: 3.6, // canopy radius
    trunk: 0.38, // trunk radius at the base
    leaves: ['#3f7d2c', '#63a53a', '#a5cf52'], // canopy colours: shade, mid, sunlit
    bark: ['#4b3626', '#806046'],
    cards: 1, // leaf-card density multiplier (0 = smooth blobs only)
  },
  build(p, rng) {
    const h = p.height * rng.range(0.9, 1.1);
    const trunkTop = h * rng.range(0.4, 0.5);
    const lean = new Vector3(rng.range(-0.12, 0.12), 1, rng.range(-0.12, 0.12));
    const trunkPath = growPath(new Vector3(), lean, trunkTop, rng, { segments: 4, wobble: 0.12, lift: 0.1 });
    const wood = [limb(trunkPath, { radius0: p.trunk, radius1: p.trunk * 0.62, flare: 0.7, sides: 9, colors: p.bark, seed: rng.int(1, 999) })];
    const top = trunkPath[trunkPath.length - 1];

    const crown = [];
    const cardSets = [];
    const count = rng.int(4, 5);
    const dirs = ringDirections(count, rng, { elevation: [0.35, 0.75] });
    dirs.push(new Vector3(rng.range(-0.15, 0.15), 1, rng.range(-0.15, 0.15)));
    dirs.forEach((dir, i) => {
      const isTop = i === dirs.length - 1;
      const len = isTop ? (h - trunkTop) * 0.6 : p.spread * rng.range(0.55, 0.8);
      const from = trunkPath[trunkPath.length - (isTop ? 1 : rng.int(1, 2))];
      const path = growPath(from, dir, len, rng, { segments: 3, wobble: 0.2, lift: 0.12 });
      wood.push(limb(path, { radius0: p.trunk * (isTop ? 0.55 : 0.42), radius1: 0.05, sides: 6, colors: [p.bark[1], p.bark[1]], seed: rng.int(1, 999) }));
      const tip = path[path.length - 1];
      const r = (isTop ? p.spread * 0.62 : p.spread * rng.range(0.42, 0.56));
      const b = blob({ radius: r, squash: rng.range(0.68, 0.82), noise: 0.2, seed: rng.int(1, 999) })
        .rotateY(rng() * TAU)
        .translate(tip.x, tip.y + r * 0.15, tip.z);
      crown.push(b);
      if (p.cards > 0) {
        cardSets.push(leafCards(b, { count: Math.round(34 * p.cards), size: r * 0.95, tilt: 0.7, lift: 0.04, seed: rng.int(1, 999), minY: tip.y - r * 0.45 }));
      }
    });

    const center = new Vector3(top.x, lerp(trunkTop, h, 0.45), top.z);
    const shade = { center, colors: p.leaves, height: h, seed: rng.int(1, 999) };
    const core = finishCanopy(merge(crown), shade).material(leafCore(1));
    const trunk = merge(wood).wind((q) => 0.05 * clamp(q.y / h) ** 2).material(BARK);
    const parts = [trunk, core];
    if (cardSets.length) parts.push(finishCanopy(merge(cardSets), shade).material(leafCard(1)));
    return merge(parts);
  },
});

defineAsset('tree.pine', {
  description: 'Conifer: tall straight trunk with tiers of drooping needle skirts.',
  radius: 0.5,
  params: {
    height: 13,
    spread: 2.6,
    trunk: 0.3,
    tiers: 7,
    leaves: ['#1f4d33', '#2f6b3d', '#5f9a4a'],
    bark: ['#3d2a1f', '#6b4a36'],
  },
  build(p, rng) {
    const h = p.height * rng.range(0.88, 1.12);
    const lean = new Vector3(rng.range(-0.05, 0.05), 1, rng.range(-0.05, 0.05));
    const path = growPath(new Vector3(), lean, h * 0.97, rng, { segments: 5, wobble: 0.04, lift: 0.1 });
    const trunk = limb(path, { radius0: p.trunk, radius1: 0.04, flare: 0.5, sides: 8, colors: p.bark, seed: rng.int(1, 999) });
    const tiers = [];
    const start = h * rng.range(0.2, 0.28);
    for (let i = 0; i < p.tiers; i++) {
      const t = i / (p.tiers - 1);
      const y = lerp(start, h * 0.86, t);
      const r = lerp(p.spread, p.spread * 0.22, t) * rng.range(0.9, 1.1);
      const tierH = lerp(h * 0.24, h * 0.17, t);
      const segs = 9;
      // A cone whose rim is pulled into drooping points.
      const tier = cone({ radius: r, height: tierH, segments: segs * 2, rings: 3, origin: 'base', caps: 'none' });
      const phase = rng() * TAU;
      tier.warp((q) => {
        const k = clamp(1 - q.y / tierH); // 1 at rim, 0 at apex
        const a = Math.atan2(q.z, q.x);
        const lobe = 0.5 + 0.5 * Math.cos(a * segs + phase);
        const s = 1 + (lobe - 0.5) * 0.5 * k;
        q.x *= s; q.z *= s;
        q.y -= k * k * tierH * (0.4 + 0.3 * lobe);
      });
      tier.jitter(r * 0.03, rng.int(1, 999)).rotateY(rng() * TAU);
      const at = path[Math.min(path.length - 1, Math.round((y / h) * (path.length - 1)))];
      tier.translate(at.x, y, at.z);
      tiers.push(tier);
    }
    const crown = merge(tiers).shadeSmooth();
    const b = crown.bounds();
    crown.gradient('y', [[0, p.leaves[0]], [0.5, p.leaves[1]], [1, p.leaves[2]]], { noise: 0.12, scale: 0.6, seed: rng.int(1, 999) });
    // Darken the underside of each skirt: colour by how far from the axis vs. height band.
    crown.dirt({ strength: 0.45, highlight: 0.2, blur: 2 });
    crown.spherizeNormals({ center: [0, b.min.y - h * 0.4, 0], blend: 0.35 });
    crown.wind((q) => 0.16 * clamp(q.y / h) ** 1.5 + 0.03 * Math.hypot(q.x, q.z));
    crown.material({ foliage: true, side: 'double', wind: 1 });
    return merge(trunk.wind((q) => 0.14 * clamp(q.y / h) ** 2).material(BARK), crown);
  },
});

defineAsset('tree.birch', {
  description: 'Slender birch: pale banded trunk with a light, airy canopy.',
  radius: 0.4,
  params: {
    height: 10,
    spread: 2.1,
    trunk: 0.17,
    leaves: ['#5a9434', '#86bb45', '#bfdc63'],
    bark: ['#d9d6cc', '#f1efe6'],
    cards: 1,
  },
  build(p, rng) {
    const h = p.height * rng.range(0.9, 1.12);
    const lean = new Vector3(rng.range(-0.1, 0.1), 1, rng.range(-0.1, 0.1));
    const path = growPath(new Vector3(), lean, h * 0.9, rng, { segments: 6, wobble: 0.07, lift: 0.12 });
    const trunk = limb(path, { radius0: p.trunk, radius1: 0.04, flare: 0.35, sides: 8, colors: p.bark, samples: 20, seed: rng.int(1, 999) });
    // Dark birch bands.
    const bandSeed = rng() * 100;
    trunk.colorBy((q, v) => {
      const band = Math.sin(q.y * 7 + bandSeed + Math.sin(q.y * 23 + q.x * 9) * 1.5);
      return band > 0.86 ? '#3a3430' : v.col;
    });
    const crown = [], cardSets = [];
    const n = rng.int(6, 8);
    for (let i = 0; i < n; i++) {
      const t = lerp(0.48, 1, i / (n - 1));
      const at = path[Math.min(path.length - 1, Math.round(t * (path.length - 1)))];
      const a = (i / n) * TAU * 2.4 + rng.range(-0.4, 0.4);
      const profile = Math.sin(Math.PI * clamp((t - 0.4) / 0.72)); // widest in the middle of the crown
      const off = i === n - 1 ? 0 : p.spread * rng.range(0.3, 0.5) * profile;
      const r = p.spread * rng.range(0.5, 0.62) * (0.55 + 0.45 * profile);
      const b = blob({ radius: r, squash: rng.range(0.85, 1.05), noise: 0.2, seed: rng.int(1, 999) })
        .translate(at.x + Math.cos(a) * off, at.y + rng.range(-0.2, 0.2), at.z + Math.sin(a) * off);
      crown.push(b);
      if (p.cards > 0) cardSets.push(leafCards(b, { count: Math.round(22 * p.cards), size: r * 0.9, tilt: 0.8, lift: 0.05, seed: rng.int(1, 999) }));
    }
    const top = path[path.length - 1];
    const shade = { center: new Vector3(top.x, h * 0.72, top.z), colors: p.leaves, height: h, sway: 0.3, seed: rng.int(1, 999) };
    const parts = [
      trunk.wind((q) => 0.16 * clamp(q.y / h) ** 2).material(BARK),
      finishCanopy(merge(crown), shade).material(leafCore(1)),
    ];
    if (cardSets.length) parts.push(finishCanopy(merge(cardSets), shade).material(leafCard(1)));
    return merge(parts);
  },
});

defineAsset('tree.dead', {
  description: 'Bare, weathered dead tree with gnarled branches.',
  radius: 0.5,
  params: { height: 6.5, trunk: 0.32, bark: ['#4a4038', '#8f8375'] },
  build(p, rng) {
    const h = p.height * rng.range(0.85, 1.15);
    const lean = new Vector3(rng.range(-0.2, 0.2), 1, rng.range(-0.2, 0.2));
    const path = growPath(new Vector3(), lean, h * 0.75, rng, { segments: 5, wobble: 0.2, lift: 0.1 });
    const wood = [limb(path, { radius0: p.trunk, radius1: p.trunk * 0.3, flare: 0.7, sides: 8, colors: p.bark, seed: rng.int(1, 999) })];
    const grow = (from, dir, len, radius, depth) => {
      const br = growPath(from, dir, len, rng, { segments: 4, wobble: 0.35, lift: 0.08 });
      wood.push(limb(br, { radius0: radius, radius1: depth === 0 ? 0.015 : radius * 0.45, sides: 5, colors: [p.bark[1], p.bark[1]], seed: rng.int(1, 999) }));
      if (depth > 0) {
        for (let k = 0; k < 2; k++) {
          const at = br[rng.int(2, br.length - 1)];
          const d = new Vector3(rng.range(-1, 1), rng.range(0.1, 0.9), rng.range(-1, 1)).normalize();
          grow(at, d, len * rng.range(0.45, 0.7), radius * 0.45, depth - 1);
        }
      }
    };
    ringDirections(rng.int(3, 5), rng, { elevation: [0.2, 0.9] }).forEach((d) => {
      grow(path[rng.int(2, path.length - 1)], d, h * rng.range(0.25, 0.45), p.trunk * 0.4, 1);
    });
    return merge(wood).material(BARK);
  },
});

export { PolyMesh };
