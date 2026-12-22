// Trees. Every generator returns a PolyMesh standing on y = 0 at the origin.
//
// Anatomy (helpers in trees-parts.js):
//   wood    skinned skeleton (trunk + root flare + a few real limbs) or a swept trunk for slender
//           species; bark colours with baked occlusion.
//   crown   flattened leaf clumps: a small darker core per clump (it carries the far look) and
//           many leaf cards whose cut-out repeats 2 x 2, so one card shows several small leaf
//           clusters. Normals radiate from each clump (soft, volumetric light), vertex colours
//           go from a cool shade inside / below to warm sunlit tops.
//   wind    one bend weight for wood and leaves (the crown stays on its limbs) plus leaf flutter.
import { Color, Vector3 } from 'three';
import { PolyMesh, Vert, cone, merge, skeleton } from '../modeler/index.js';
import { Noise, TAU, clamp, colorRamp, lerp, rng as makeRng, smoothstep } from '../modeler/math.js';
import { isMobileTier } from '../render/tier.js';
import { spireProxy } from './proxies.js';
import { defineAsset } from './registry.js';
import { growPath, ringDirections } from './parts.js';
import {
  BARK, addRoots, bendWeight, branchTo, buildCrown, clump, domeClumps, finishWood, growLimbs,
  nodePos, skinWood, sweepTrunk, twig, twigTo,
} from './trees-parts.js';

const v3 = (x, y, z) => new Vector3(x, y, z);

// =============================================================== broadleaf trees

/**
 * Shared builder for dome-crowned broadleaf trees. `p` are the asset params
 * (height, spread, trunk, leaves, bark, cards, leafSize, accent, accentAmount), `o` the species:
 *   fork: [a, b] fork height / h          lean: trunk lean          roots: [min, max] count
 *   limbs: [min, max]                     clumps: [min, max]        size / squash / wide / low: see domeClumps
 *   crownBase: crown bottom above the fork (fraction of the crown height)
 *   cardCount: leaf cards at cards = 1    reach / rise: limb shape  crown: extra buildCrown options
 */
function broadleaf(p, rng, o) {
  const h = p.height * rng.range(o.heightK?.[0] ?? 0.88, o.heightK?.[1] ?? 1.14);
  const R = p.trunk * rng.range(0.92, 1.1);
  const S = p.spread * rng.range(o.spreadK?.[0] ?? 1.02, o.spreadK?.[1] ?? 1.16);
  const fork = h * rng.range(o.fork[0], o.fork[1]);

  // --- trunk: curved, leaning, flared into roots
  const s = skeleton();
  const lean = v3(rng.range(-o.lean, o.lean), 1, rng.range(-o.lean, o.lean));
  const y0 = R * 0.6;
  const path = growPath(v3(0, y0, 0), lean, fork - y0, rng, { segments: o.trunkSegments ?? 3, wobble: o.wobble ?? 0.16, lift: 0.14 });
  const n = path.length;
  const trunk = s.chain([v3(0, -0.35, 0), ...path], [R * 1.1, R * 1.22, ...path.slice(1).map((_, i) => R * lerp(0.98, 0.84, i / Math.max(n - 2, 1)))]);
  addRoots(s, trunk[1], rng, { count: rng.int(o.roots[0], o.roots[1]), radius: R * 1.05, reach: R * (o.rootReach ?? 3.2) });
  const top = nodePos(s, trunk[trunk.length - 1]);

  // --- crown: a dome of leaf clumps carried by a few limbs and a leader
  const clumps = domeClumps(rng, {
    center: [top.x, top.z], base: fork + (h - fork) * (o.crownBase ?? 0), top: h, radius: S,
    count: rng.int(o.clumps[0], o.clumps[1]), size: o.size, squash: o.squash, wide: o.wide ?? 0.36, low: o.low ?? -0.85, lopsided: o.lopsided,
  });
  const twigs = growLimbs(s, trunk[trunk.length - 1], trunk[trunk.length - 2], clumps, rng, {
    R, count: rng.int(o.limbs[0], o.limbs[1]), radius: S, top: h, reach: o.reach, rise: o.rise, gnarl: o.gnarl, bow: o.bow,
  });
  const crown = buildCrown(clumps, {
    colors: p.leaves, h, seed: rng.int(1, 99999), cards: Math.round(o.cardCount * p.cards), cardSize: p.leafSize * (o.crown?.tiles ?? 2),
    accent: p.accent, accentAmount: p.accentAmount, ...o.crown,
  });
  const wood = finishWood(merge(skinWood(s), ...twigs).shadeSmooth(), {
    bark: p.bark, h, radius: R, seed: rng.int(1, 999), blockers: crown.core ? [crown.core] : [], moss: p.moss && p.mossAmount > 0 ? p.moss : null, mossAmount: p.mossAmount,
  });
  return merge(wood, crown.core, crown.cards);
}

defineAsset('tree.oak', {
  description: 'Broadleaf tree: stout leaning trunk with root flare, a few gnarled limbs and a wide, airy crown of leaf clumps.',
  radius: 0.7,
  params: {
    height: 9, // overall height in metres
    spread: 3.6, // canopy radius
    trunk: 0.42, // trunk radius above the root flare
    leaves: ['#33744a', '#67a845', '#b0d968'], // canopy colours: shade (inside / below), mid, sunlit
    bark: ['#8a7862', '#c9b898'], // base, upper trunk and limbs
    moss: '#7f9a56', // moss on the foot and the upper side of the limbs ...
    mossAmount: 0.6, // ... 0 = none
    cards: 1, // leaf-card density multiplier (0 = bare clump cores only)
    leafSize: 0.42, // size of one leaf cluster in metres
    accent: '#d9a23a', // second leaf colour ...
    accentAmount: 0, // ... on this fraction of the leaf cards (autumn tints)
  },
  build(p, rng) {
    return broadleaf(p, rng, {
      // Field tree: a long bare trunk, limbs spreading into a wide, flat-bottomed umbrella of a few big masses.
      fork: [0.38, 0.5], lean: 0.24, roots: [4, 5], limbs: [4, 5], clumps: [8, 10], size: [0.4, 0.56], squash: [0.5, 0.66], wide: 0.3, low: -0.22,
      crownBase: 0.1, reach: 0.66, rise: [0.2, 0.36], lopsided: 0.26, spreadK: [1.12, 1.42], heightK: [0.82, 1.18], cardCount: 640, gnarl: 0.2, bow: 0.26,
    });
  },
});

defineAsset('tree.elder', {
  description: 'Landmark tree: huge old broadleaf with buttress roots, heavy spreading limbs and a wide, flat-topped canopy (~5000 tris, place by hand).',
  radius: 1.8,
  params: {
    height: 17,
    spread: 9, // canopy radius
    trunk: 1,
    leaves: ['#2e6b48', '#5b9b43', '#a2cf60'],
    bark: ['#7d6e5d', '#bcae97'],
    cards: 1,
    leafSize: 0.58,
    accent: '#d9a23a',
    accentAmount: 0,
    moss: '#6e8f3c', // moss on the roots and lower trunk ...
    mossAmount: 1, // ... 0 = none
  },
  build(p, rng) {
    return broadleaf(p, rng, {
      fork: [0.24, 0.3], lean: 0.12, wobble: 0.2, roots: [6, 7], rootReach: 3.6, limbs: [4, 5], clumps: [13, 15], size: [0.3, 0.44],
      squash: [0.55, 0.8], wide: 0.34, low: -0.5, crownBase: 0.16, reach: 0.6, rise: [0.16, 0.34], lopsided: 0.18, cardCount: 900, spreadK: [1, 1.1],
      crown: { tiles: 3 }, gnarl: 0.15, bow: 0.2,
    });
  },
});

defineAsset('tree.blossom', {
  description: 'Small flowering tree: dark sinuous trunk forking low, wide cloud of blossom (pink by default; set leaves for white blossom or autumn colour).',
  radius: 0.5,
  params: {
    height: 6,
    spread: 2.7,
    trunk: 0.24,
    leaves: ['#c05a88', '#f08fb4', '#ffd9e6'], // blossom colours: shade, mid, sunlit
    bark: ['#5a4640', '#8f7466'],
    cards: 1,
    leafSize: 0.34,
    accent: '#8fbc4e', // young green leaves among the blossom ...
    accentAmount: 0.12, // ... on this fraction of the cards
  },
  build(p, rng) {
    return broadleaf(p, rng, {
      fork: [0.22, 0.3], lean: 0.32, wobble: 0.24, roots: [3, 4], rootReach: 2.6, limbs: [3, 4], clumps: [10, 12], size: [0.38, 0.52],
      squash: [0.7, 0.95], wide: 0.42, low: -0.5, crownBase: 0.12, reach: 0.55, rise: [0.3, 0.5], lopsided: 0.22, cardCount: 640,
      crown: { noise: 0.22 },
    });
  },
});

// =============================================================== slender trees (swept trunk)

/** Point on a path (Vector3[]) at height y (linear search; trunks only go up). */
function atHeight(path, y) {
  for (let i = 1; i < path.length; i++) {
    if (path[i].y >= y) return path[i - 1].clone().lerp(path[i], clamp((y - path[i - 1].y) / Math.max(path[i].y - path[i - 1].y, 1e-6)));
  }
  return path[path.length - 1].clone();
}

/** Thin branches from a swept trunk up into each clump. */
function trunkTwigs(path, clumps, rng, { r0, climb = 0.5, minY = 0 }) {
  const out = [];
  for (const cl of clumps) {
    const tip = v3(cl.c.x, cl.c.y - cl.r * cl.squash * cl.flat * 0.2, cl.c.z);
    const axis = atHeight(path, tip.y);
    const d = Math.hypot(tip.x - axis.x, tip.z - axis.z);
    if (d < cl.r * 0.35) continue;
    const from = atHeight(path, Math.max(minY, tip.y - d * climb));
    out.push(twigTo(from, tip, r0 * clamp(1.1 - from.y / path[path.length - 1].y, 0.35, 1), r0 * 0.2, rng, 0.08));
  }
  return out;
}

defineAsset('tree.birch', {
  description: 'Slender birch: pale trunk with dark marks, thin ascending branches and a light, airy crown of small drooping leaves.',
  radius: 0.4,
  params: {
    height: 10,
    spread: 2.1,
    trunk: 0.17,
    leaves: ['#4d8f4c', '#87bd55', '#cfe57a'],
    bark: ['#cfcabd', '#f3f0e6'], // trunk colours (base, top)
    marks: '#3a3330', // dark birch marks and the rough base
    cards: 1,
    leafSize: 0.32,
    accent: '#e3c53c',
    accentAmount: 0, // yellow autumn leaves
  },
  build(p, rng) {
    const h = p.height * rng.range(0.9, 1.12);
    const R = p.trunk * rng.range(0.9, 1.1);
    const S = p.spread * rng.range(0.95, 1.12);
    const lean = v3(rng.range(-0.12, 0.12), 1, rng.range(-0.12, 0.12));
    const path = growPath(v3(0, 0, 0), lean, h * 0.93, rng, { segments: 6, wobble: 0.08, lift: 0.14 });
    const trunk = sweepTrunk(path, { r0: R, r1: R * 0.16, flare: 0.5, lobes: 3, rings: 20, phase: rng() * TAU, power: 0.9 });

    // Crown: a tall, loose oval of small clumps around the upper trunk.
    const base = h * rng.range(0.3, 0.36);
    const mid = atHeight(path, lerp(base, h, 0.5));
    const clumps = domeClumps(rng, {
      center: [mid.x, mid.z], base, top: h, radius: S, count: rng.int(13, 15), size: [0.34, 0.48], squash: [0.85, 1.1], flat: 0.6,
      wide: 0.45, low: -1, lopsided: 0.22, rim: false,
    });
    // Keep every clump on the (curved) trunk axis side it was laid out on.
    for (const cl of clumps) { const ax = atHeight(path, cl.c.y); cl.c.x += ax.x - mid.x; cl.c.z += ax.z - mid.z; }
    const twigs = trunkTwigs(path, clumps, rng, { r0: R * 0.34, climb: 0.7, minY: base * 0.8 });
    const crown = buildCrown(clumps, {
      colors: p.leaves, h, seed: rng.int(1, 99999), cards: Math.round(780 * p.cards), cardSize: p.leafSize * 2, hang: 0.55, sway: 0.2, flutter: 0.07,
      core: 0.7, under: 0.6, accent: p.accent, accentAmount: p.accentAmount,
    });

    const wood = finishWood(merge(trunk, ...twigs), {
      bark: p.bark, h, radius: R, sway: 0.2, seed: rng.int(1, 999), blockers: crown.core ? [crown.core] : [], lumps: 0, ao: 0.35, fade: 0.9,
      material: { ...BARK, detail: 'painterly', detailStrength: 0.6 },
    });
    // Rough dark foot, and crisp dark marks: thin pointed patches hugging the trunk.
    const nz = new Noise(rng.int(1, 999));
    const marksC = new Color(p.marks);
    for (const v of wood.verts()) {
      const q = v.p;
      const foot = smoothstep(R * 7, R * 2, q.y + nz.noise3(Math.atan2(q.z, q.x) * 2, q.y, 7) * R * 3);
      if (foot > 0) v.col.lerp(marksC, foot * 0.85);
    }
    const marks = new PolyMesh();
    const topY = path[path.length - 1].y;
    const count = Math.round(h * 3);
    for (let i = 0; i < count; i++) {
      const y = lerp(R * 4, topY * 0.8, ((i + rng()) / count) ** 1.5);
      const ax = atHeight(path, y);
      const r = lerp(R, R * 0.16, clamp(y / topY) ** 0.9) * 1.04;
      const a = rng() * TAU, span = rng.range(0.8, 2.1), th = r * rng.range(0.3, 0.65) + 0.015;
      const at = (ang, rr, dy) => {
        const v = new Vert(v3(ax.x + Math.cos(ang) * rr, y + dy, ax.z + Math.sin(ang) * rr));
        v.col = marksC.clone();
        v.n = v3(Math.cos(ang), 0, Math.sin(ang));
        v.wind = bendWeight(y, h, 0.2);
        return v;
      };
      const L = at(a - span / 2, r, 0), Rt = at(a + span / 2, r, 0), T = at(a, r * 1.05, th), B = at(a, r * 1.05, -th);
      marks.addFace([L, T, B], { smooth: true });
      marks.addFace([B, T, Rt], { smooth: true });
    }
    marks.material(wood.materials[0]);
    return merge(wood, marks, crown.core, crown.cards);
  },
});

defineAsset('tree.poplar', {
  description: 'Columnar tree (poplar; dark leaves make a cypress): tall narrow spire of upswept foliage for avenues, field edges and gardens.',
  radius: 0.45,
  params: {
    height: 14,
    spread: 1.5, // radius of the column at its widest
    trunk: 0.22,
    leaves: ['#2f6f45', '#5c9c46', '#a4d062'],
    bark: ['#6d6052', '#a89a84'],
    cards: 1,
    leafSize: 0.34,
    accent: '#e0c040',
    accentAmount: 0,
  },
  build(p, rng) {
    const h = p.height * rng.range(0.9, 1.12);
    const R = p.trunk * rng.range(0.9, 1.1);
    const S = p.spread * rng.range(0.92, 1.1);
    const lean = v3(rng.range(-0.04, 0.04), 1, rng.range(-0.04, 0.04));
    const path = growPath(v3(0, 0, 0), lean, h * 0.9, rng, { segments: 5, wobble: 0.035, lift: 0.2 });
    const trunk = sweepTrunk(path, { r0: R, r1: R * 0.2, flare: 0.55, lobes: 4, rings: 9, phase: rng() * TAU });

    // Column: clumps spiral up the trunk; the profile swells low and tapers to a point.
    const base = h * rng.range(0.1, 0.15);
    const n = rng.int(10, 12);
    const clumps = [];
    const a0 = rng() * TAU;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const y = lerp(base + S * 0.9, h - S * 0.9, u ** 0.95);
      const prof = Math.sin(Math.PI * clamp(0.16 + 0.8 * u) ** 0.75) ** 0.8; // widest around a third of the way up
      const r = S * lerp(0.52, 0.8, prof) * rng.range(0.9, 1.08);
      const off = i === n - 1 ? 0 : (S * prof - r * 0.75) * rng.range(0.6, 1.1);
      const a = a0 + i * 2.39996 + rng.range(-0.3, 0.3);
      const ax = atHeight(path, y);
      clumps.push(clump(v3(ax.x + Math.cos(a) * Math.max(off, 0), y + rng.range(-0.15, 0.15), ax.z + Math.sin(a) * Math.max(off, 0)), r, rng.range(1.25, 1.6), 0.75));
    }
    const crown = buildCrown(clumps, {
      colors: p.leaves, h, seed: rng.int(1, 99999), cards: Math.round(860 * p.cards), cardSize: p.leafSize * 2, up: 0.55, sway: 0.24, flutter: 0.05,
      core: 0.82, under: 0.55, globalNormals: 0.3, accent: p.accent, accentAmount: p.accentAmount,
    });
    const wood = finishWood(trunk, { bark: p.bark, h, radius: R, sway: 0.24, seed: rng.int(1, 999), blockers: crown.core ? [crown.core] : [], lumps: 0.06 });
    return merge(wood, crown.core, crown.cards);
  },
});

defineAsset('tree.sapling', {
  description: 'Young tree (2-4 m): thin stem with a few small leaf clumps - for forest edges, clearings and regrowth.',
  radius: 0.25,
  params: {
    height: 3.2,
    spread: 0.85,
    trunk: 0.055,
    leaves: ['#418549', '#77b34d', '#bbe070'],
    bark: ['#6a5a48', '#a8997f'],
    cards: 1,
    leafSize: 0.24,
  },
  build(p, rng) {
    const h = p.height * rng.range(0.8, 1.2);
    const R = p.trunk * rng.range(0.9, 1.15);
    const S = p.spread * rng.range(0.9, 1.15);
    const lean = v3(rng.range(-0.15, 0.15), 1, rng.range(-0.15, 0.15));
    const path = growPath(v3(0, 0, 0), lean, h * 0.86, rng, { segments: 4, wobble: 0.12, lift: 0.2 });
    const trunk = sweepTrunk(path, { r0: R, r1: R * 0.3, flare: 0.5, lobes: 3, sides: 6, rings: 6, phase: rng() * TAU });
    const base = h * rng.range(0.4, 0.5);
    const mid = atHeight(path, lerp(base, h, 0.5));
    const clumps = domeClumps(rng, { center: [mid.x, mid.z], base, top: h, radius: S, count: rng.int(4, 5), size: [0.5, 0.66], squash: [0.75, 1], flat: 0.6, wide: 0.4, low: -0.6, lopsided: 0.25 });
    const twigs = trunkTwigs(path, clumps, rng, { r0: R * 0.5, climb: 0.8, minY: base * 0.7 });
    const crown = buildCrown(clumps, {
      colors: p.leaves, h, seed: rng.int(1, 99999), cards: Math.round(150 * p.cards), cardSize: p.leafSize * 2, sway: 0.1, flutter: 0.05, core: 0.72, detail: 0, under: 0.5,
    });
    const wood = finishWood(merge(trunk, ...twigs), { bark: p.bark, h, radius: R, sway: 0.1, seed: rng.int(1, 999), lumps: 0, ao: 0.3, blockers: crown.core ? [crown.core] : [] });
    return merge(wood, crown.core, crown.cards);
  },
});

// =============================================================== conifer

const SPRAY = { foliage: true, alpha: 'spray', alphaTest: 0.32, side: 'double', wind: 1, translucency: 0.45, rim: 0.6, shadowTint: 0.35, detail: 'none' };
const NEEDLE_CORE = { foliage: true, wind: 1, translucency: 0.15, rim: 0.25, shadowTint: 0.4, detail: 'none' };

/**
 * Conifer: a swept trunk, a dark skirted cone per tier that stops the light, and tiers of drooping needle
 * sprays (cut-out strips that follow a bent bough). `low` builds the distant version: the same boughs with
 * one quad each. p: height, spread, trunk, tiers, leaves [inside, mid, tips], bark, snow 0..1.
 */
function conifer(p, rng, { low = false, start = [0.16, 0.24], taper = 1.1, droop = 1, boughs = [9, 5], roots = 5, lean: leanK = 0.04 } = {}) {
  const h = p.height * rng.range(0.82, 1.16);
  const R = p.trunk * rng.range(0.92, 1.08);
  const S = p.spread * rng.range(0.88, 1.1);
  const lean = v3(rng.range(-leanK, leanK), 1, rng.range(-leanK, leanK));
  const path = growPath(v3(0, 0, 0), lean, h * 0.97, rng, { segments: 5, wobble: 0.035, lift: 0.2 });
  const trunk = sweepTrunk(path, { r0: R, r1: R * 0.08, flare: 0.6, lobes: roots, sides: low ? 5 : 8, rings: low ? 3 : 8, phase: rng() * TAU });
  const ramp = colorRamp([[0, p.leaves[0]], [0.5, p.leaves[1]], [1, p.leaves[2]]]);
  const snowC = new Color('#eef4fb'), snow = clamp(p.snow ?? 0);
  const cards = new PolyMesh(), cores = [];
  const tiers = Math.max(3, Math.round(p.tiers));
  const y0 = h * rng.range(start[0], start[1]);
  const gap0 = (h - y0) / tiers;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    // Tiers sit closer together towards the top; radii follow a soft cone, uneven per tier.
    const y = lerp(y0, h * 0.95, 1 - (1 - i / tiers) ** 1.12);
    const r = Math.max(S * (1 - 0.88 * t ** taper) * rng.range(0.86, 1.1), S * 0.13);
    const drop = Math.min(gap0 * 1.05, r * 0.62) * droop;
    const ax = atHeight(path, y);
    // Tier heart: an open cone in the deep needle colour, hidden under the sprays.
    const core = cone({ radius: r * 0.42, height: gap0 * 1.35, segments: low ? 5 : 8, rings: 1, origin: 'base', caps: 'none' }).shadeSmooth();
    core.warp((q) => { q.x += ax.x; q.y += y - drop * 0.42; q.z += ax.z; });
    const deep = ramp(0.16 + 0.14 * t);
    core.colorBy((q) => deep.clone().multiplyScalar(0.8 + 0.3 * clamp((q.y - y) / (gap0 * 1.35)))).wind((q) => bendWeight(q.y, h, 0.2));
    cores.push(core);
    const count = Math.max(5, Math.round(lerp(boughs[0], boughs[1], t)));
    const a0 = rng() * TAU;
    for (const ring of [0, 1]) {
      for (let k = 0; k < count; k++) {
        const a = a0 + ((k + ring * 0.5 + rng.range(-0.22, 0.22)) / count) * TAU;
        const len = r * (ring ? 0.74 : 1.04) * rng.range(0.84, 1.14);
        const width = Math.min(len * 0.78, ((TAU * r) / count) * 0.92) * rng.range(0.9, 1.12);
        const base = y + (ring ? gap0 * 0.36 : 0) + rng.range(-0.08, 0.08) * gap0;
        const rise = rng.range(0.1, 0.22) * (0.6 + t), fall = (drop * (ring ? 0.7 : 1)) / len * rng.range(0.85, 1.2) + rise;
        const tone = rng.range(-0.07, 0.07), roll = rng.range(-0.2, 0.2);
        const c = Math.cos(a), sn = Math.sin(a), root = atHeight(path, base);
        const segs = low ? 1 : len > 1.1 ? 3 : 2;
        // Rows across the bough: left edge, ridge, right edge (the edges hang, so it reads as a volume).
        const at = (u, side) => {
          const x = len * (0.04 + 0.96 * u);
          const w = width * 0.5 * side;
          const yy = len * (rise * u - fall * u * u) - Math.abs(side) * width * 0.2 * (0.4 + 0.6 * u) + roll * w;
          const v = new Vert(v3(root.x + c * x - sn * w, base + yy, root.z + sn * x + c * w));
          const slope = rise - 2 * fall * u;
          const nx = -slope * 0.75 + 0.35 * u, nz = side * 0.55;
          v.n = v3(nx * c - nz * sn, 1, nx * sn + nz * c).normalize();
          const tt = 0.2 + 0.62 * u + 0.08 * Math.abs(side) + 0.14 * t + (ring ? 0.06 : -0.02) + tone;
          v.col = ramp(clamp(tt));
          if (snow > 0) v.col.lerp(snowC, snow * clamp((low ? 0.4 : 0.25) + 0.85 * u) * (side && !low ? 0.8 : 1));
          v.wind = bendWeight(v.p.y, h, 0.2) + 0.07 * u ** 1.5 * (1 - 0.4 * t);
          return v;
        };
        if (low) {
          const row = [at(0, -1), at(0, 1), at(1, 1), at(1, -1)];
          cards.addFace(row.reverse(), { smooth: true, uv: [[0, 1], [1, 1], [1, 0], [0, 0]] });
          continue;
        }
        let prev = [at(0, -1), at(0, 0), at(0, 1)];
        for (let q = 1; q <= segs; q++) {
          const u = q / segs, u0 = (q - 1) / segs, row = [at(u, -1), at(u, 0), at(u, 1)];
          for (const m of [0, 1]) {
            cards.addFace([row[m], row[m + 1], prev[m + 1], prev[m]], { smooth: true, uv: [[m / 2, u], [(m + 1) / 2, u], [(m + 1) / 2, u0], [m / 2, u0]] });
          }
          prev = row;
        }
      }
    }
  }
  // Leader: a slim tuft of three upright sprays.
  const top = atHeight(path, h * 0.95), tl = Math.min(h * 0.075, S * 0.4);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI + 0.3, w = tl * 0.42;
    const mk = (dx, dy) => {
      const v = new Vert(v3(top.x + Math.cos(a) * dx, top.y - tl * 0.45 + dy, top.z + Math.sin(a) * dx));
      v.n = v3(-Math.sin(a) * 0.3, 1, Math.cos(a) * 0.3).normalize();
      v.col = ramp(0.55 + 0.4 * (dy / (tl * 1.5)));
      if (snow > 0) v.col.lerp(snowC, snow * 0.7);
      v.wind = bendWeight(h, h, 0.2);
      return v;
    };
    cards.addFace([mk(-w, 0), mk(w, 0), mk(w, tl * 1.5), mk(-w, tl * 1.5)], { smooth: true, uv: [[0, 0], [1, 0], [1, 1], [0, 1]] });
  }
  const core = merge(cores).material(NEEDLE_CORE);
  const wood = finishWood(trunk, { bark: p.bark, h, radius: R, sway: 0.2, seed: rng.int(1, 999), blockers: low ? [] : [core], lumps: low ? 0 : 0.08, fade: 0.5, ao: low ? 0 : 0.45 });
  return merge(wood, core, cards.material(SPRAY));
}

/** Level recipes of a conifer: the same tree with one quad per bough, then stacked cones. */
const coniferLod = (name, shape = {}) => ({
  levels: [
    // Phones: opaque stacked cones with a jagged brim (four times less fill for the same outline).
    (poly, p, r, ctx) => (isMobileTier() ? spireProxy(poly, { tiers: 10, segments: 14, sectors: 7, percentile: 0.9, jag: 0.42, budget: 640 })
      : conifer(p, makeRng(`${name}:${ctx.seed}`), { ...shape, low: true })),
    { kind: 'spire', tiers: 7, segments: 7, sectors: 7, percentile: 0.9, budget: 240 },
    { kind: 'spire', tiers: 2, segments: 5, percentile: 0.98, wood: 0, budget: 40 },
  ],
  between: { kind: 'spire', tiers: 5, segments: 4, percentile: 0.96, skirt: 0.4, wood: 0.02, budget: 96 },
});

defineAsset('tree.pine', {
  description: 'Conifer: straight trunk under tiers of drooping, feathery needle boughs with lighter tips.',
  radius: 0.5,
  params: {
    height: 13,
    spread: 2.8, // radius of the lowest tier
    trunk: 0.28,
    tiers: 10,
    leaves: ['#1f4d43', '#35725a', '#82b371'], // needles: inside / underside, mid, tips
    bark: ['#6e5444', '#a07d60'],
    snow: 0, // 0..1 snow lying on the boughs
  },
  lod: coniferLod('tree.pine'),
  build: (p, rng) => conifer(p, rng),
});

const FIR = { start: [0.07, 0.12], taper: 0.85, droop: 0.8, boughs: [10, 5] };
defineAsset('tree.fir', {
  description: 'Broad young fir: boughs down to the ground, blue-green needles; set snow for winter slopes.',
  radius: 0.6,
  params: { height: 7.5, spread: 2.5, trunk: 0.2, tiers: 8, leaves: ['#244f4c', '#3f7a6b', '#94bd96'], bark: ['#665348', '#97795f'], snow: 0 },
  lod: coniferLod('tree.fir', FIR),
  build: (p, rng) => conifer(p, rng, FIR),
});

const SPRUCE = { start: [0.24, 0.34], taper: 0.75, droop: 1.5, boughs: [7, 4], lean: 0.03 };
defineAsset('tree.spruce', {
  description: 'Tall, narrow old spruce (~18 m) with a bare foot and hanging boughs, for mountain slopes and skylines.',
  radius: 0.5,
  params: { height: 18, spread: 2.3, trunk: 0.32, tiers: 12, leaves: ['#1d443c', '#336650', '#76a266'], bark: ['#6a5548', '#9a7f68'], snow: 0 },
  lod: coniferLod('tree.spruce', SPRUCE),
  build: (p, rng) => conifer(p, rng, SPRUCE),
});

// =============================================================== dead tree

defineAsset('tree.dead', {
  description: 'Dead tree: thick weathered trunk with root flare, a broken top and heavy gnarled limbs ending in bare twigs.',
  radius: 0.6,
  params: { height: 6.5, trunk: 0.36, bark: ['#55483f', '#a99c8b'] },
  build(p, rng) {
    const h = p.height * rng.range(0.85, 1.15);
    const R = p.trunk * rng.range(0.92, 1.12);
    const s = skeleton();
    const lean = v3(rng.range(-0.25, 0.25), 1, rng.range(-0.25, 0.25));
    const y0 = R * 0.6;
    const trunkH = h * rng.range(0.55, 0.66);
    const path = growPath(v3(0, y0, 0), lean, trunkH - y0, rng, { segments: 4, wobble: 0.2, lift: 0.12 });
    const trunk = s.chain([v3(0, -0.35, 0), ...path], [R * 1.1, R * 1.25, R, R * 0.9, R * 0.78, R * 0.6]);
    addRoots(s, trunk[1], rng, { count: rng.int(4, 5), radius: R * 1.05, reach: R * 3.4 });
    const twigs = [];
    // Bare twigs forking off a point, a couple of generations deep.
    const spray = (from, dir, len, r, depth) => {
      const mid = from.clone().addScaledVector(dir, len * 0.5).add(v3(rng.range(-0.15, 0.15) * len, rng.range(-0.05, 0.15) * len, rng.range(-0.15, 0.15) * len));
      const end = mid.clone().addScaledVector(dir, len * 0.5).add(v3(rng.range(-0.2, 0.2) * len, rng.range(0, 0.25) * len, rng.range(-0.2, 0.2) * len));
      // Keep the twigs near the stated height.
      for (const q of [mid, end]) if (q.y > h * 1.04) q.y = h * 1.04 + (q.y - h * 1.04) * 0.3;
      twigs.push(twig([from, mid, end], r, depth ? r * 0.5 : 0.012));
      if (depth > 0) {
        for (let k = 0; k < 2; k++) {
          const d = dir.clone().add(v3(rng.range(-0.9, 0.9), rng.range(-0.2, 0.8), rng.range(-0.9, 0.9))).normalize();
          spray(k ? end : mid, d, len * rng.range(0.5, 0.75), r * 0.5, depth - 1);
        }
      }
    };
    // Heavy limbs from the upper trunk; the trunk itself ends in a snapped stub.
    const limbs = rng.int(3, 4);
    ringDirections(limbs, rng, { elevation: [0.3, 0.9] }).forEach((d, i) => {
      const from = trunk[trunk.length - 1 - (i % 3)];
      const a = nodePos(s, from);
      const len = h * rng.range(0.3, 0.46);
      const end = a.clone().addScaledVector(d, len);
      end.y = Math.min(end.y + len * 0.2, h * 0.98);
      const k = rng.range(0.8, 1.1);
      const ids = branchTo(s, from, end, [R * 0.5 * k, R * 0.4 * k, R * 0.26 * k, R * 0.14 * k], rng, { mids: 2, bow: 0.14, gnarl: 0.16 });
      const midP = nodePos(s, ids[1]);
      const dir = end.clone().sub(midP).normalize();
      spray(end, dir.clone().add(v3(0, 0.3, 0)).normalize(), len * 0.5, R * 0.12, 1);
      spray(midP, v3(dir.z + rng.range(-0.4, 0.4), rng.range(0.2, 0.8), -dir.x + rng.range(-0.4, 0.4)).normalize(), len * 0.45, R * 0.12, 1);
    });
    const wood = merge(skinWood(s), ...twigs).shadeSmooth();
    finishWood(wood, { bark: p.bark, h, radius: R, sway: 0.05, seed: rng.int(1, 999), lumps: 0.16, fade: 0.55, ao: 0.5 });
    return wood;
  },
});

export { PolyMesh };
