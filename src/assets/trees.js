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
import { Noise, TAU, clamp, colorRamp, lerp, smoothstep } from '../modeler/math.js';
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
  const h = p.height * rng.range(0.92, 1.1);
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
    leaves: ['#2f7040', '#62a53a', '#aed455'], // canopy colours: shade (inside / below), mid, sunlit
    bark: ['#7a6450', '#c4b08f'], // base, upper trunk and limbs
    cards: 1, // leaf-card density multiplier (0 = bare clump cores only)
    leafSize: 0.42, // size of one leaf cluster in metres
    accent: '#d9a23a', // second leaf colour ...
    accentAmount: 0, // ... on this fraction of the leaf cards (autumn tints)
  },
  build(p, rng) {
    return broadleaf(p, rng, { fork: [0.3, 0.36], lean: 0.2, roots: [4, 5], limbs: [3, 4], clumps: [12, 14], cardCount: 1050 });
  },
});

defineAsset('tree.elder', {
  description: 'Landmark tree: huge old broadleaf with buttress roots, heavy spreading limbs and a wide, flat-topped canopy (~5000 tris, place by hand).',
  radius: 1.8,
  params: {
    height: 17,
    spread: 9, // canopy radius
    trunk: 1,
    leaves: ['#255f3c', '#4f9636', '#9cc94c'],
    bark: ['#6b5a4b', '#b3a48c'],
    cards: 1,
    leafSize: 0.52,
    accent: '#d9a23a',
    accentAmount: 0,
    moss: '#6e8f3c', // moss on the roots and lower trunk ...
    mossAmount: 1, // ... 0 = none
  },
  build(p, rng) {
    return broadleaf(p, rng, {
      fork: [0.24, 0.3], lean: 0.12, wobble: 0.2, roots: [6, 7], rootReach: 3.6, limbs: [4, 5], clumps: [16, 18], size: [0.26, 0.4],
      squash: [0.55, 0.8], wide: 0.34, low: -0.5, crownBase: 0.16, reach: 0.6, rise: [0.16, 0.34], lopsided: 0.18, cardCount: 1350, spreadK: [1, 1.1],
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
    bark: ['#3d2e2b', '#7a5d52'],
    cards: 1,
    leafSize: 0.34,
    accent: '#8fbc4e', // young green leaves among the blossom ...
    accentAmount: 0.12, // ... on this fraction of the cards
  },
  build(p, rng) {
    return broadleaf(p, rng, {
      fork: [0.22, 0.3], lean: 0.32, wobble: 0.24, roots: [3, 4], rootReach: 2.6, limbs: [3, 4], clumps: [10, 12], size: [0.38, 0.52],
      squash: [0.7, 0.95], wide: 0.42, low: -0.5, crownBase: 0.12, reach: 0.55, rise: [0.3, 0.5], lopsided: 0.22, cardCount: 800,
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
    leaves: ['#4f8f3a', '#86bb45', '#cfe26a'],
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
      colors: p.leaves, h, seed: rng.int(1, 99999), cards: Math.round(820 * p.cards), cardSize: p.leafSize * 2, hang: 0.55, sway: 0.2, flutter: 0.07,
      core: 0.58, under: 0.6, accent: p.accent, accentAmount: p.accentAmount,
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
    leaves: ['#2c6b3a', '#5a9c38', '#a4cc4c'],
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
      colors: p.leaves, h, seed: rng.int(1, 99999), cards: Math.round(880 * p.cards), cardSize: p.leafSize * 2, up: 0.55, sway: 0.24, flutter: 0.05,
      core: 0.78, under: 0.55, globalNormals: 0.2, accent: p.accent, accentAmount: p.accentAmount,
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
    leaves: ['#3c7f3a', '#72b03c', '#bfdc5a'],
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
      colors: p.leaves, h, seed: rng.int(1, 99999), cards: Math.round(150 * p.cards), cardSize: p.leafSize * 2, sway: 0.1, flutter: 0.05, core: 0.62, detail: 0, under: 0.5,
    });
    const wood = finishWood(merge(trunk, ...twigs), { bark: p.bark, h, radius: R, sway: 0.1, seed: rng.int(1, 999), lumps: 0, ao: 0.3, blockers: crown.core ? [crown.core] : [] });
    return merge(wood, crown.core, crown.cards);
  },
});

// =============================================================== conifer

const NEEDLES = { foliage: true, side: 'double', wind: 1, translucency: 0.35, rim: 0.7, shadowTint: 0.4 };
const NEEDLE_FRINGE = { foliage: true, alpha: 'blade', side: 'double', wind: 1, translucency: 0.5, rim: 0.7, shadowTint: 0.4, castShadow: false };
const NEEDLES_UNDER = { foliage: true, wind: 1, translucency: 0.15, rim: 0.2, shadowTint: 0.5, detailStrength: 0.4 };

/**
 * One conifer bough in its own frame (root at the origin, growing along +X, +Y up): a drooping
 * ridge with a serrated needle edge on both sides, and a dark flat underside.
 *   shade(t, edge) -> Color for the top surface (t along the bough, edge 0 ridge .. 1 teeth)
 */
function bough(len, width, { segs = 4, rise = 0.3, droop = 0.5, tip = 0.1, shade, under }) {
  const top = new PolyMesh(), bottom = new PolyMesh();
  const prof = (t) => Math.sin(Math.PI * (0.22 + 0.78 * t)) ** 0.75;
  const yAt = (t) => len * (rise * t - droop * t * t + tip * smoothstep(0.72, 1, t));
  const slope = (t) => rise - 2 * droop * t;
  const mk = (x, y, z, t, edge, side) => {
    const v = new Vert(v3(x, y, z));
    v.col = shade(t, edge);
    // Roof-shaped normal: up and out along the bough, leaning to its side at the edges.
    v.n = v3(-slope(t) * 0.8 + 0.15, 1, side * (0.3 + 0.6 * edge)).normalize();
    v.g = { t };
    return v;
  };
  const ridge = [], valley = [[], []], tooth = [[], []];
  for (let k = 0; k <= segs; k++) {
    const t = k / segs;
    const w = width * prof(t);
    ridge.push(mk(len * t, yAt(t), 0, t, 0, 0));
    if (k === segs) break;
    for (const side of [0, 1]) {
      const sg = side ? 1 : -1;
      valley[side].push(mk(len * t, yAt(t) - w * 0.34, sg * w * 0.72, t, 0.55, sg));
      const tt = (k + 0.6) / segs, wt = width * prof(Math.min(tt, 0.9)) * (k === segs - 1 ? 0.85 : 1);
      tooth[side].push(mk(len * (tt + 0.1), yAt(tt + 0.1) - wt * 0.6, sg * wt * 1.14, tt, 1, sg));
    }
  }
  const dn = (v) => { const u = new Vert(v.p.clone()); u.p.y -= 0.03; u.col = under.clone(); u.n = v3(0.3, -1, 0).normalize(); u.g = v.g; return u; };
  for (let k = 0; k < segs; k++) {
    const last = k === segs - 1;
    for (const side of [0, 1]) {
      const va = valley[side][k], vb = last ? ridge[segs] : valley[side][k + 1];
      const quad = last ? [ridge[k], va, vb] : [ridge[k], va, vb, ridge[k + 1]];
      const tri = [va, tooth[side][k], vb];
      top.addFace(side ? quad : [...quad].reverse(), { smooth: true });
      top.addFace(side ? tri : [...tri].reverse(), { smooth: true });
    }
    // Underside between the valleys.
    const quad = last ? [valley[0][k], ridge[segs], valley[1][k]] : [valley[0][k], valley[0][k + 1], valley[1][k + 1], valley[1][k]];
    bottom.addFace(quad.map(dn).reverse(), { smooth: true });
  }
  // Where needle fringes can hang: [edge start, edge end, outward tip] triples.
  const fringes = [];
  const sN = segs - 1;
  fringes.push([valley[0][sN].p.clone(), valley[1][sN].p.clone(), ridge[segs].p.clone().add(v3(len * 0.16, len * (slope(1) + tip) * 0.16, 0))]);
  for (const side of [0, 1]) {
    const k = Math.max(0, segs - 3 + side);
    const a = valley[side][k].p.clone(), b = valley[side][k + 1].p.clone(), tp = tooth[side][k].p;
    fringes.push([a, b, tp.clone().add(tp.clone().sub(a.clone().lerp(b, 0.5)).multiplyScalar(0.9))]);
  }
  return { top, bottom, fringes };
}

defineAsset('tree.pine', {
  description: 'Conifer: straight reddish trunk, tiers of drooping boughs with a serrated needle edge and lighter tips.',
  radius: 0.5,
  params: {
    height: 13,
    spread: 2.6, // radius of the lowest tier
    trunk: 0.3,
    tiers: 7,
    leaves: ['#143c33', '#27604a', '#70ab60'], // needles: inside / underside, mid, tips
    bark: ['#4d3024', '#93603f'],
  },
  build(p, rng) {
    const h = p.height * rng.range(0.88, 1.12);
    const R = p.trunk * rng.range(0.92, 1.08);
    const S = p.spread * rng.range(0.92, 1.08);
    const lean = v3(rng.range(-0.04, 0.04), 1, rng.range(-0.04, 0.04));
    const path = growPath(v3(0, 0, 0), lean, h * 0.97, rng, { segments: 5, wobble: 0.035, lift: 0.2 });
    const trunk = sweepTrunk(path, { r0: R, r1: R * 0.1, flare: 0.55, lobes: 5, rings: 8, phase: rng() * TAU });
    const ramp = colorRamp([[0, p.leaves[0]], [0.5, p.leaves[1]], [1, p.leaves[2]]]);
    const underC = new Color(p.leaves[0]).multiplyScalar(0.62);
    const tops = [], bottoms = [];
    const fringe = new PolyMesh();
    const tiers = Math.max(2, Math.round(p.tiers));
    const place = (b, at, a, tierT, fringed = false) => {
      const c = Math.cos(a), sn = Math.sin(a);
      for (const m of [b.top, b.bottom]) {
        m.rotateY(-a).translate(at.x, at.y, at.z);
        for (const v of m.verts()) {
          v.n = v3(v.n.x * c - v.n.z * sn, v.n.y, v.n.x * sn + v.n.z * c).normalize();
          v.wind = bendWeight(v.p.y, h, 0.2) + 0.08 * (v.g?.t ?? 0) ** 1.5 * (1 - 0.5 * tierT);
          v.g = null;
        }
      }
      tops.push(b.top); bottoms.push(b.bottom);
      // Needle fringe: cut-out cards continuing the bough past its edge (close-up silhouette).
      for (const [e0, e1, out] of fringed === true ? b.fringes : fringed ? b.fringes.slice(0, 1) : []) {
        const tf = (q) => v3(q.x * c - q.z * sn + at.x, q.y + at.y, q.x * sn + q.z * c + at.z);
        const A = tf(e0), B = tf(e1), O = tf(out);
        const mid = A.clone().lerp(B, 0.5), d = O.clone().sub(mid);
        const half = B.clone().sub(A).multiplyScalar(0.75);
        const pts = [mid.clone().sub(half), mid.clone().add(half), mid.clone().add(half).add(d).addScaledVector(half, 0.5), mid.clone().sub(half).add(d).addScaledVector(half, -0.5)];
        const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]]; // blades fan out from v = 0 (the bough edge)
        const nrm = half.clone().cross(d).normalize();
        const flip = nrm.y < 0;
        if (flip) { nrm.negate(); pts.reverse(); uvs.reverse(); }
        const verts = pts.map((q, i) => {
          const v = new Vert(q);
          const outer = uvs[i][1];
          v.n = nrm.clone().lerp(v3(0, 1, 0), 0.4).normalize();
          v.col = ramp(outer ? 0.95 : 0.6);
          v.wind = bendWeight(q.y, h, 0.2) + (outer ? 0.1 : 0.06) * (1 - 0.5 * tierT);
          return v;
        });
        fringe.addFace(verts, { smooth: true, uv: uvs });
      }
    };
    // Tier radii shrink towards the top; tiers sit closer together as they get smaller.
    const start = h * rng.range(0.25, 0.3), end = h * 0.9;
    const radii = [], ys = [];
    let acc = 0;
    for (let i = 0; i < tiers; i++) { radii.push(S * (1 - 0.8 * (i / (tiers - 1))) * rng.range(0.92, 1.08)); ys.push(acc); acc += radii[i]; }
    acc -= radii[tiers - 1];
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const y = lerp(start, end, ys[i] / acc);
      // Vertical room below the tier (capped, so a tree with very few tiers keeps sane boughs).
      const gap = Math.min(i + 1 < tiers ? ((ys[i + 1] - ys[i]) / acc) * (end - start) : radii[i] * 0.7, radii[i] * 0.95);
      const r = radii[i];
      // Two interleaved rings per tier: long outer boughs, shorter ones above them to fill in.
      for (const ring of [0, 1]) {
        const count = Math.round(lerp(7, 4, t)) - ring;
        if (count < 3) continue;
        const a0 = rng() * TAU;
        for (let k = 0; k < count; k++) {
          const a = a0 + ((k + rng.range(-0.2, 0.2)) / count) * TAU;
          const len = r * 1.08 * (ring ? 0.66 : 1) * rng.range(0.88, 1.12);
          const width = Math.min(len * 0.46, ((Math.PI * r * (ring ? 0.5 : 0.62)) / count) * 1.5) * rng.range(0.9, 1.1);
          const tone = rng.range(0.9, 1.08) * (ring ? 1.06 : 1);
          // Hang so the tip ends about one tier lower (steeper for the upper ring).
          const fall = (gap * (ring ? 0.5 : 0.78)) / len;
          const rise = lerp(0.22, 0.4, t) + rng.range(-0.06, 0.06);
          const b = bough(len, width, {
            segs: ring || t > 0.6 ? 3 : 4, rise, droop: rise + fall * rng.range(0.85, 1.15), tip: lerp(0.12, 0.05, t),
            shade: (bt, edge) => ramp(clamp(0.1 + 0.4 * bt + 0.62 * edge * (0.35 + 0.65 * bt) + 0.1 * t + ring * 0.06)).multiplyScalar(tone * (0.62 + 0.38 * clamp(bt * 2 + edge * 0.5))),
            under: underC,
          });
          place(b, atHeight(path, y + ring * gap * 0.38 + rng.range(-0.1, 0.1) * gap), a, t, ring === 0 ? true : 'tip');
        }
      }
    }
    // Spire: a slim pointed cone of needles around the leader.
    const tipY = h * 0.9;
    const a1 = rng() * TAU;
    for (let k = 0; k < 4; k++) {
      const len = (h - tipY) * 1.05;
      const b = bough(len, len * 0.15, { segs: 3, rise: 0.2, droop: 0.05, tip: 0, shade: (bt, edge) => ramp(clamp(0.5 + 0.3 * bt + 0.3 * edge)), under: underC });
      for (const m of [b.top, b.bottom]) m.rotateZ(1.32);
      place(b, atHeight(path, tipY), a1 + (k / 4) * TAU, 1);
    }
    // Dark heart of the upper crown, so the top is not a bare pole between small tiers.
    const coreY = lerp(start, end, 0.3);
    const core = cone({ radius: S * 0.27, height: h * 0.95 - coreY, segments: 7, rings: 1, origin: 'base', caps: 'none' }).shadeSmooth();
    core.warp((q) => { const ax = atHeight(path, q.y + coreY); q.x += ax.x; q.y += coreY; q.z += ax.z; });
    core.colorBy((q) => underC.clone().multiplyScalar(1.25)).wind((q) => bendWeight(q.y, h, 0.2));
    bottoms.push(core);
    const top = merge(tops).material(NEEDLES);
    const bottom = merge(bottoms).material(NEEDLES_UNDER);
    const wood = finishWood(trunk, { bark: p.bark, h, radius: R, sway: 0.2, seed: rng.int(1, 999), blockers: [bottom], lumps: 0.08, fade: 0.5 });
    return merge(wood, bottom, top, fringe.faces.length ? fringe.material(NEEDLE_FRINGE) : null);
  },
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
