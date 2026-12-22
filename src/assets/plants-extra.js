// More vegetation: plume grass, clover, thorn bush, jungle shrub, heather, a tall-grass patch, leaf litter,
// a hanging vine, thistle and lavender. Same rules as plants.js (y = 0, origin-centred, low budgets,
// vertex-coloured geometry in one material wherever possible, a far level for small plants).
import { PolyMesh, Vert, lathe, merge } from '../modeler/index.js';
import { TAU, clamp, color as toColor, colorRamp, lerp, rng as makeRng } from '../modeler/math.js';
import { defineAsset } from './registry.js';
import {
  BLADECARD, GLOSSY, GREEN, UP, arc, blade, broadBlade, count, frond, grounded, polar, randomUnit,
  ribbon, stem, tone, v3, vary, windOut, windUp,
} from './plants-kit.js';
import { FLORA, Posy, eyeDome, farLevel, outward, petals, stand } from './plants-flowers.js';
import { clump, depthIn, leafMass } from './plants-bush.js';

/** `lod` entries (levels 1 and 2) of an asset whose build function takes the level as third argument. */
const levels = (build) => ({
  build: (p, rng) => build(p, rng, 0),
  lod: { levels: [1, 2].map((l) => (poly, p, r, ctx) => build(p, makeRng(`${ctx.name}:${ctx.seed}`), l)) },
});

// =================================================================== plume grass

defineAsset('grass.pampas', {
  description: 'Tall plume grass (~1.8 m): a fountain of long arching blades under feathery cream plumes that glow when back-lit.',
  radius: 0.6,
  params: {
    height: 1.8, // to the top of the tallest plume; the seed varies it by about a sixth
    blades: [12, 14],
    colors: ['#4c7450', '#8ba862', '#d0cf98'], // base, mid, tips
    plumes: [3, 4],
    plume: ['#c9ad86', '#f1e4c4'], // base -> tip of the plumes
  },
  ...farLevel((p, rng, level) => {
    const H = p.height * rng.range(0.85, 1.16), n = count(rng, p.blades), a0 = rng() * TAU, blades = [], heads = [];
    const ramp = colorRamp([[0, p.colors[0]], [0.4, p.colors[1]], [1, p.colors[2]]]);
    for (let i = 0; i < n; i++) {
      const outer = i % 2 === 0;
      const b = blade(rng, a0 + i * 2.4 + rng.range(-0.3, 0.3), {
        length: H * (outer ? rng.range(0.5, 0.66) : rng.range(0.55, 0.74)), lean: outer ? rng.range(0.45, 0.8) : rng.range(0.12, 0.42),
        bend: outer ? rng.range(1.3, 1.8) : rng.range(0.8, 1.3), width: rng.range(0.04, 0.06) * (level ? 2 : 1), steps: level || !outer ? 2 : 3, r0: rng.range(0.02, 0.09), ramp,
      });
      if (!level || i < 5) blades.push(b);
    }
    const k = count(rng, p.plumes), feather = colorRamp([[0, p.plume[0]], [0.5, p.plume[1]], [1, tone(toColor(p.plume[1]).clone(), 0, -0.03, 0.03)]]);
    for (let i = 0; i < k; i++) {
      const a = a0 + 1.3 + (i / k) * TAU + rng.range(-0.5, 0.5), lean = i === 0 ? rng.range(0.02, 0.1) : rng.range(0.08, 0.28);
      const h = H * (i === 0 ? 1 : rng.range(0.72, 0.96)), L = H * rng.range(0.27, 0.34), droop = rng.range(0.1, 0.24);
      const dir = v3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean)), base = polar(a).multiplyScalar(0.02).setY(0);
      const neck = base.clone().addScaledVector(dir, h - L), turn = rng() * TAU;
      blades.push(ribbon([base, neck], { width: (t) => (level && t > 0.5 ? 0 : 0.013), side: polar(turn), color: (t) => ramp(0.3 + t * 0.5) }));
      const spine = arc(neck, dir, L, 5, { droop, curl: (t) => t * 2 });
      const shade = rng.range(-0.02, 0.02), color = (u, tip) => tone(feather(clamp(u * 0.8 + tip * 0.2)), 0, 0, shade - (tip ? 0 : 0.03));
      if (level) { heads.push(ribbon([spine[0], spine[2], spine[5]], { width: (t) => (t > 0.2 && t < 0.8 ? L * 0.24 : 0), side: polar(turn), color: (t) => color(t, 0.6) })); continue; }
      // Plume: two crossed feathers of long barbs swept up the stalk over a solid spindle.
      heads.push(ribbon([spine[0], spine[1], spine[3], spine[5]], { width: (t) => (t < 0.1 || t > 0.95 ? 0 : L * (t < 0.4 ? 0.17 : 0.12)), side: polar(turn + 0.8), color: (t) => color(t, 0.6) }));
      for (const q of [0, 1.57]) heads.push(frond(spine, { pairs: q ? 4 : 5, width: L * rng.range(0.12, 0.15), side: polar(turn + q), color, sag: 0, sweep: 1.7, bare: 0.02 }));
    }
    const m = merge(merge(blades).setNormals([0, 1, 0], { blend: 0.6 }), merge(heads).setNormals([0, 1, 0], { blend: 0.85 }));
    return windOut(m, H, 0.2, 1.7).material(FLORA);
  }),
});

// =================================================================== clover

defineAsset('plant.clover', {
  description: 'Low carpet of clover (~0.15 m): overlapping three-part leaves with pale marks and a few white pompom blossoms.',
  radius: 0.45,
  params: {
    size: 0.4, // radius of the patch
    height: 0.13,
    leaves: [13, 15],
    colors: ['#4f8455', '#8ab968'], // shaded / sunlit leaves
    mark: '#c4dfa2', // pale mark at the heart of each leaf
    blossoms: [2, 3],
    blossom: ['#ecc4d2', '#fdfaf2'], // base -> top of the flower heads
  },
  ...farLevel((p, rng, level) => {
    const leaves = new PolyMesh(), heads = [], n = count(rng, p.leaves);
    const c0 = toColor(p.colors[0]), c1 = toColor(p.colors[1]);
    for (let i = 0; i < n; i++) {
      // Sunflower-seed spread with jitter: even cover, denser and taller in the middle, a ragged rim.
      const f = Math.sqrt((i + 0.5) / n), a = i * 2.39996 + rng.range(-0.3, 0.3), d = p.size * f * rng.range(0.8, 1.08);
      const c = v3(Math.cos(a) * d, p.height * lerp(1, 0.35, f) * rng.range(0.6, 1.1), Math.sin(a) * d);
      const L = p.size * rng.range(0.22, 0.32) * lerp(1.1, 0.85, f);
      const col = vary(c0.clone().lerp(c1, rng() * 0.6 + 0.4 * (1 - f)), rng, 0.012, 0.03, 0.03), a1 = rng() * TAU;
      const tilt = v3(rng.range(-0.3, 0.3), 0, rng.range(-0.3, 0.3)), heart = new Vert(c);
      const rim = (da, r, k) => {
        const q = polar(da), v = new Vert(c.clone().addScaledVector(q, L * r).add(v3(0, L * r * (q.dot(tilt) + 0.12), 0)));
        v.col = col.clone().multiplyScalar(k);
        return v;
      };
      if (level) {
        if (i % 2) continue;
        heart.col = col.clone();
        const tri = [0, 1, 2].map((k) => rim(a1 - (k / 3) * TAU, 1.5, 1));
        leaves.addFace(tri, { smooth: true });
        continue;
      }
      heart.col = toColor(p.mark).clone().lerp(col, 0.25);
      // Three rounded leaflets, each a small fan from the leaf centre (blunt outer edge, pale heart).
      for (let k = 0; k < 3; k++) {
        const la = a1 + (k / 3) * TAU, e = [[0.78, 0.66, 0.9], [0.3, 1, 1.06], [-0.3, 1, 1.06], [-0.78, 0.66, 0.9]].map(([da, r, s]) => rim(la + da, r, s));
        for (let q = 0; q < 3; q++) leaves.addFace([heart, e[q], e[q + 1]], { smooth: true });
      }
    }
    for (let i = count(rng, p.blossoms); i > 0; i--) {
      const a = rng() * TAU, d = p.size * rng.range(0.1, 0.8), h = p.height * rng.range(1.2, 1.8), side = polar(rng() * TAU), r = p.size * rng.range(0.042, 0.058);
      const base = v3(Math.cos(a) * d, 0, Math.sin(a) * d), top = base.clone().add(v3(rng.range(-0.02, 0.02), h, rng.range(-0.02, 0.02)));
      const lo = toColor(p.blossom[0]), hi = toColor(p.blossom[1]);
      if (level) { heads.push(eyeDome(r * 1.3, r * 1.6, 3, hi, hi).translate(top.x, top.y, top.z)); continue; }
      heads.push(ribbon([base, top], { width: (t) => (t > 0.5 ? 0.004 : 0.008), side, color: () => c1 }));
      heads.push(merge(eyeDome(r, r * 1.1, 5, hi, hi.clone().lerp(lo, 0.35)), eyeDome(r, -r * 0.7, 5, lo, hi.clone().lerp(lo, 0.35))).translate(top.x, top.y, top.z));
    }
    leaves.setNormals([0, 1, 0], { blend: 0.7 });
    return windUp(merge(leaves, merge(heads).setNormals([0, 1, 0], { blend: 0.4 })).material(GREEN), p.height * 1.75, 0.05, 1.2);
  }),
});

// =================================================================== thorn bush

defineAsset('bush.thorn', {
  description: 'Dry thorn bush for arid ground (~0.9 m): tangled sun-bleached twigs with thorns and a sparse haze of small olive leaves.',
  radius: 0.75,
  params: {
    height: 0.9, // the seed varies it by about a fifth
    spread: 0.7,
    branches: [6, 8],
    bark: ['#75604f', '#bcaa8d'], // base -> bleached twig tips
    thorn: '#ddd0b2',
    leaves: ['#74804f', '#aeb677'], // shaded / sunlit
    leafiness: 1, // 0 = bare dead bush
  },
  ...levels((p, rng, level) => {
    const k0 = rng.range(0.8, 1.22), H = p.height * k0, W = p.spread * rng.range(0.85, 1.15), n = count(rng, p.branches), a0 = rng() * TAU;
    const wood = [], leaves = [], thornCol = toColor(p.thorn), leafRamp = colorRamp([[0, p.leaves[0]], [1, p.leaves[1]]]);
    const spike = (at, d, len) => { if (!level) wood.push(ribbon([at, at.clone().addScaledVector(d, len)], { width: (t) => (t >= 0.5 ? 0 : len * 0.2), color: (t) => thornCol.clone().multiplyScalar(lerp(0.75, 1, t)) })); };
    // A spray of small pointed leaves around a twig end.
    const spray = (at, dir, size, many = 5) => {
      const own = makeRng(rng.int(1, 1e6)), skip = rng() > p.leafiness, shade = rng.range(-0.02, 0.02);
      if (skip) return;
      const num = level === 2 ? 1 : level ? 2 : many, grow = [1, 1.7, 2.6][level];
      for (let i = 0; i < num; i++) {
        const d = dir.clone().multiplyScalar(0.7).addScaledVector(randomUnit(own), 0.8).normalize(), L = size * own.range(0.75, 1.2) * grow;
        const from = at.clone().addScaledVector(dir, -size * 0.7 * own());
        const side = randomUnit(own), lit = leafRamp(clamp(from.y / H * 0.7 + own.range(0, 0.4)));
        leaves.push(ribbon([from, from.clone().addScaledVector(d, L * 0.5), from.clone().addScaledVector(d, L)], { width: (t) => (t > 0.2 && t < 0.8 ? L * 0.42 : 0), side, color: (t) => tone(lit.clone(), 0, 0, shade + (t - 0.5) * 0.06) }));
      }
    };
    const twig = (pts, r0, r1, sides) => {
      if (level === 2) wood.push(ribbon([pts[0], pts[pts.length - 1]], { width: (t) => (t < 0.5 ? r0 * 3 : 0) }));
      else if (level) wood.push(ribbon(pts, { width: (t) => lerp(r0, r1, t) * 2.4 }));
      else wood.push(stem(pts, r0, r1, null, sides));
    };
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU + rng.range(-0.35, 0.35), upright = i % 3 === 0;
      const L = (upright ? H : Math.hypot(H * 0.6, W)) * rng.range(0.85, 1.1);
      // Crooked main branch: an arc with every joint knocked a little out of line.
      const pts = arc(v3(Math.cos(a) * 0.03, 0, Math.sin(a) * 0.03), polar(a, upright ? rng.range(1.0, 1.35) : rng.range(0.45, 0.9)), L, 4, { droop: rng.range(-0.12, 0.2) });
      for (let j = 1; j < pts.length; j++) pts[j].addScaledVector(randomUnit(rng), L * 0.05);
      twig(pts, 0.018, 0.005, 4);
      for (let s = rng.int(2, 3); s > 0; s--) {
        const j = 1 + ((s + i) % 3), from = pts[j].clone().lerp(pts[j + 1], rng.range(0, 0.6));
        const d = pts[j + 1].clone().sub(pts[j]).normalize().addScaledVector(randomUnit(rng), 1.0).addScaledVector(UP, 0.35).normalize(), l2 = L * rng.range(0.28, 0.46);
        const mid = from.clone().addScaledVector(d, l2 * 0.5).addScaledVector(randomUnit(rng), l2 * 0.1);
        const d2 = d.clone().addScaledVector(randomUnit(rng), 0.5).normalize(), end = mid.clone().addScaledVector(d2, l2 * 0.5);
        twig([from, mid, end], 0.008, 0.002, 3);
        spike(mid, randomUnit(rng).addScaledVector(d, 0.3).normalize(), rng.range(0.04, 0.08));
        spray(end, d2, H * 0.1, 6);
        spray(mid, d, H * 0.085, 4);
      }
      spike(pts[2], randomUnit(rng), rng.range(0.04, 0.07));
      spray(pts[4], pts[4].clone().sub(pts[3]).normalize(), H * 0.1, 6);
    }
    const barkRamp = colorRamp([[0, p.bark[0]], [0.35, toColor(p.bark[0]).clone().lerp(toColor(p.bark[1]), 0.45)], [1, p.bark[1]]]), reach = Math.hypot(H, W);
    const parts = [merge(wood)];
    for (const v of parts[0].verts()) if (!v.col) v.col = barkRamp(clamp(v.p.length() / reach));
    if (leaves.length) parts.push(merge(leaves).setNormals([0, 1, 0], { blend: 0.55 }));
    return windOut(grounded(merge(parts)), reach, 0.05, 1.6).material(GREEN);
  }),
});

// =================================================================== jungle shrub

defineAsset('bush.jungle', {
  description: 'Big-leaved jungle shrub (~1.3 m): broad paddle leaves on arching stalks, young ones upright in the middle.',
  radius: 0.9,
  params: {
    height: 1.3, // the seed varies it by about a fifth
    leaves: [11, 14],
    colors: ['#3a6a52', '#559159', '#97c375'], // base, mid, tip of the blades
    vein: '#bfe09c',
    stalk: ['#4b7650', '#83ab66'],
    margin: null, // e.g. '#e9efb0' for variegated leaves
  },
  ...levels((p, rng, level) => {
    const H = p.height * rng.range(0.8, 1.2), n = count(rng, p.leaves), a0 = rng() * TAU, leaves = [], stalks = [];
    const ramp = colorRamp([[0, p.colors[0]], [0.4, p.colors[1]], [1, p.colors[2]]]), nInner = Math.max(2, Math.round(n * 0.3));
    for (let i = 0; i < n; i++) {
      const inner = i < nInner;
      const a = a0 + (inner ? (i / nInner) * TAU + 0.5 : ((i - nInner) / (n - nInner)) * TAU) + rng.range(-0.3, 0.3);
      const out = polar(a), side = v3(-Math.sin(a), rng.range(-0.25, 0.25), Math.cos(a));
      const sh = H * (inner ? rng.range(0.5, 0.68) : rng.range(0.22, 0.46)), so = H * (inner ? rng.range(0.05, 0.14) : rng.range(0.16, 0.34));
      const s0 = out.clone().multiplyScalar(rng.range(0.02, 0.05)), s1 = out.clone().multiplyScalar(so).setY(sh);
      const sm = s0.clone().lerp(s1, 0.5).add(v3(-out.x * so * 0.18, sh * 0.08, -out.z * so * 0.18));
      const L = H * (inner ? rng.range(0.42, 0.52) : rng.range(0.5, 0.66)), e = inner ? rng.range(0.75, 1.15) : rng.range(0.1, 0.55), droop = rng.range(0.16, 0.3);
      const W = L * rng.range(0.52, 0.66), fold = rng.range(0.1, 0.2), tint = rng.range(-1, 1);
      const pts = arc(s1, polar(a, e), L, level ? 2 : 5, { droop: level ? droop * 2.2 : droop, curl: (t) => 0.4 + t * 1.4 });
      if (level) {
        stalks.push(ribbon([s0, s1], { width: (t) => (t < 0.5 ? 0.04 : 0), side, color: () => p.stalk[0] }));
        if (level === 1) leaves.push(broadBlade(pts, { width: W, ramp, vein: p.vein, side, fold, tint: tint * 0.012, lt: tint * 0.02 }));
        else leaves.push(ribbon([pts[0], pts[1], pts[2]], { width: (t) => (t > 0.2 && t < 0.8 ? W : 0), side, color: (t) => ramp(0.3 + t * 0.5) }));
        continue;
      }
      stalks.push(stem([s0, sm, s1], 0.015, 0.009, p.stalk));
      leaves.push(broadBlade(pts, { width: W, ramp, vein: p.vein, margin: p.margin, side, fold, tint: tint * 0.012, lt: tint * 0.025 + (inner ? 0.025 : 0) }));
    }
    return windOut(merge(merge(leaves).setNormals([0, 1, 0], { blend: 0.4 }), merge(stalks)), H * 1.2, 0.1, 1.5).material(GLOSSY);
  }),
});

// =================================================================== heather

/** Low cushion: 3-5 flattened clumps leaning on each other. */
function cushionLayout(p, rng) {
  const H = p.height * rng.range(0.8, 1.2), R = p.spread * rng.range(0.85, 1.15), n = rng.int(3, 5), yaw = rng() * TAU, clumps = [];
  for (let i = 0; i < n; i++) {
    const a = yaw + (i / (n - 1)) * TAU, d = i === 0 ? 0 : R * rng.range(0.42, 0.62), r = R * (i === 0 ? 0.62 : rng.range(0.36, 0.5)), top = H * (i === 0 ? 0.86 : rng.range(0.5, 0.78));
    clumps.push(clump(v3(Math.cos(a) * d, top * 0.35, Math.sin(a) * d), r, top * 0.65, r * rng.range(0.85, 1.1), { yaw: a }));
  }
  return { clumps, H };
}

defineAsset('bush.heather', {
  description: 'Low cushion of heather (~0.45 m, 1 m wide): dense upright sprigs, green at the foot and crowded with small mauve flowers.',
  radius: 0.55,
  params: {
    height: 0.45, // the seed varies it by about a fifth
    spread: 0.55,
    leaves: ['#4c7356', '#6c945c', '#94b06e'], // shade, mid, sunlit
    bloom: ['#a878ab', '#dcb2d4'], // lower / upper flowers of a sprig
    flowering: 0.85, // share of sprigs in flower
    sprigs: 1, // density
    sway: 0.05,
  },
  drawDistance: 260,
  lodDistance: 45,
  ...levels((p, rng, level) => {
    const shape = makeRng(rng.int(1, 1e9)), own = makeRng(rng.int(1, 1e9)), { clumps, H } = cushionLayout(p, shape);
    const mass = leafMass(own, clumps, { H, leaves: p.leaves, cards: 0, detail: level ? 0 : 1, swell: level ? 1.16 : 1, sway: p.sway, seed: own.int(1, 99999) });
    const lo = toColor(p.bloom[0]), hi = toColor(p.bloom[1]), foot = toColor(p.leaves[1]);
    // The cushion itself takes the colour of the flowers on top, so no level shows bare patches.
    for (const v of mass.core.verts()) v.col.lerp(level === 2 ? hi : lo, clamp(v.n.y * 1.5 - 0.35) * [0, 0.35, 0.7][level] * p.flowering);
    const parts = [mass.core];
    const n = level === 2 ? 0 : Math.round((level ? 60 : 330) * p.sprigs), total = clumps.reduce((s, k) => s + k.rx * k.rx, 0);
    for (const k of clumps) {
      const share = Math.round((n * k.rx * k.rx) / total); // buried sprigs are skipped
      for (let i = 0; i < share; i++) {
        const y = 1 - ((i + 0.5) / share) * 1.2, r = Math.sqrt(1 - y * y), a = i * 2.39996 + own.range(-0.3, 0.3);
        const d = v3(Math.cos(a) * r, y, Math.sin(a) * r), at = v3(k.c.x + d.x * k.rx * 0.9, k.c.y + d.y * k.ry * 0.9, k.c.z + d.z * k.rz * 0.9);
        const L = H * own.range(0.26, 0.46), dir = d.clone().multiplyScalar(0.9).add(UP).addScaledVector(randomUnit(own), 0.25).normalize(), blooming = own() < p.flowering * (y < 0.1 ? 0.45 : 1), tint = own.range(-1, 1);
        if (at.y < 0.01 || clumps.some((o) => o !== k && depthIn(at, o) < 0.98)) continue;
        // One slim kite per sprig: leafy foot, flowers from the middle up.
        const c = (t) => (blooming ? (t < 0.2 ? foot : t < 0.8 ? lo : hi).clone() : foot.clone().multiplyScalar(0.9 + t * 0.3));
        const W = L * (level ? 0.55 : 0.22), color = (t) => tone(c(t), tint * 0.012, 0, tint * 0.025);
        parts.push(ribbon(level ? [at, at.clone().addScaledVector(dir, L)] : [at, at.clone().addScaledVector(dir, L * 0.55), at.clone().addScaledVector(dir, L)],
          { width: level ? (t) => (t < 0.5 ? 0 : W) : (t) => (t > 0.2 && t < 0.8 ? W : 0), side: v3(-d.z, 0, d.x).addScaledVector(randomUnit(own), 0.8), color }).setNormals(d.clone().add(UP).normalize(), { blend: 0.75 }));
      }
    }
    const m = grounded(merge(parts));
    return m.wind((q) => p.sway * clamp(q.y / H) ** 1.2).material(FLORA);
  }),
});

// =================================================================== tall grass

defineAsset('plant.tallgrass', {
  description: 'A drift of tall wild grass, 2-3 m across: loose ranks of leaning blades fading to straw, with a few seed plumes (place several side by side for a field).',
  radius: 1.1,
  params: {
    height: 0.95, // the seed varies it by about a fifth
    size: 1.25, // radius of the patch
    colors: ['#5b8a50', '#9cbf69', '#d6d699'], // base, mid, tips
    blades: 17, // single blades (the rest are cut-out tufts)
    tufts: 34,
    plumes: [3, 5],
    seedColor: '#dfcf9f',
  },
  drawDistance: 220,
  ...farLevel((p, rng, level) => {
    const H = p.height * rng.range(0.82, 1.2), lean = rng() * TAU, a0 = rng() * TAU, straw = toColor(p.seedColor);
    const ramp = colorRamp([[0, p.colors[0]], [0.5, p.colors[1]], [1, p.colors[2]]]), blades = [], cards = [];
    // An oval patch with an uneven rim; height falls off towards it.
    const long = rng.range(1, 1.25), wob = rng() * TAU;
    const spot = (f, a) => {
      const d = p.size * f * (1 + 0.18 * Math.sin(a * 3 + wob)), x = Math.cos(a) * d * long, z = (Math.sin(a) * d) / long;
      return v3(x * Math.cos(a0) - z * Math.sin(a0), 0, z * Math.cos(a0) + x * Math.sin(a0));
    };
    const tufts = level ? 0 : p.tufts, singles = level ? 9 : p.blades;
    for (let i = 0; i < tufts; i++) {
      const f = Math.sqrt((i + 0.5) / tufts), at = spot(f, i * 2.39996 + rng.range(-0.25, 0.25)), h = H * lerp(1.05, 0.62, f * f) * rng.range(0.85, 1.12), side = polar(rng() * TAU);
      const dir = UP.clone().addScaledVector(polar(lean + rng.range(-0.8, 0.8)), rng.range(0.1, 0.34)).normalize(), tint = rng.range(-1, 1);
      cards.push(ribbon([at, at.clone().addScaledVector(dir, h)], { width: h * rng.range(0.66, 0.9), side, color: (t) => tone(ramp(t * 0.95), tint * 0.01, 0, tint * 0.02) }));
    }
    for (let i = 0; i < singles; i++) {
      const f = Math.sqrt((i + 0.5) / singles), at = spot(f, i * 2.39996 + 1 + rng.range(-0.3, 0.3)), dry = rng.chance(0.3) ? rng.range(0.4, 0.8) : 0;
      const b = blade(rng, lean + rng.range(-1.1, 1.1), {
        length: H * lerp(1.15, 0.75, f) * rng.range(0.85, 1.15), lean: rng.range(0.05, 0.3), bend: rng.range(0.5, 1.5), width: rng.range(0.03, 0.045) * (level ? 9 : 1), steps: 2, r0: 0, ramp: (t) => ramp(t).lerp(straw, dry * t),
      });
      blades.push(b.translate(at.x, 0, at.z));
    }
    for (let i = count(rng, p.plumes); i > 0; i--) {
      const at = spot(Math.sqrt(rng()) * 0.8, rng() * TAU), l = rng.range(0.05, 0.25), a = lean + rng.range(-0.7, 0.7), h = H * rng.range(1.15, 1.4), side = polar(rng() * TAU);
      const pts = arc(at, v3(Math.cos(a) * Math.sin(l), Math.cos(l), Math.sin(a) * Math.sin(l)), h, 5, { droop: 0.18, curl: (t) => t * t * 3 });
      if (!level) blades.push(ribbon([pts[0], pts[3]], { width: (t) => (t < 0.5 ? 0.009 : 0.005), side, color: (t) => ramp(0.4 + t * 0.4) }));
      blades.push(ribbon([pts[3], pts[4], pts[5]], { width: (t) => (t > 0.2 && t < 0.8 ? (level ? 0.07 : 0.045) : 0), side, color: (t) => straw.clone().multiplyScalar(0.92 + t * 0.12) }));
    }
    // Start the cut-out blades above their common root: ranks of grass, not fans.
    for (const c of cards) for (const f of c.faces) for (const uv of f.uv) uv[1] = 0.42 + uv[1] * 0.58;
    const parts = [merge(blades).setNormals([0, 1, 0], { blend: 0.75 }).material(GREEN)];
    if (cards.length) parts.push(merge(cards).setNormals([0, 1, 0], { blend: 0.8 }).material(BLADECARD));
    return windUp(merge(parts), H, 0.17, 1.6);
  }),
});

// =================================================================== leaf litter

defineAsset('ground.litter', {
  description: 'Fallen leaves and a few twigs lying loosely on the forest floor (~1.2 m patch, casts no shadow).',
  radius: 0.5,
  params: {
    size: 0.58, // radius of the patch
    leaves: [13, 15],
    twigs: [1, 2],
    leafSize: 0.12,
    colors: ['#b48e5f', '#a27a57', '#c4a670', '#8f7f5a', '#99a06c'],
    twig: '#77614d',
  },
  drawDistance: 60,
  lod: false,
  build(p, rng) {
    const parts = [], n = count(rng, p.leaves);
    for (let i = 0; i < n; i++) {
      const f = ((i + 0.5) / n) ** 0.62, a = i * 2.39996 + rng.range(-0.5, 0.5), d = p.size * f * rng.range(0.85, 1.12), L = p.leafSize * rng.range(0.7, 1.3), W = L * rng.range(0.6, 0.78);
      const c = vary(rng.pick(p.colors), rng, 0.012, 0.04, 0.04), curl = L * rng.range(0.08, 0.3), m = new PolyMesh();
      // An ovate leaf, its margin curling off the ground on one side and at the tip.
      const v = [[-0.5, 0, 0, 0.84], [-0.14, 0.48, 0.5, 1], [0.26, 0.36, 0.7, 1.05], [0.52, 0.02, 1, 0.98], [0.02, -0.5, 0.2, 1.02]]
        .map(([x, z, y, k]) => { const q = new Vert(v3(x * L, y * curl, z * W)); q.col = c.clone().multiplyScalar(k); return q; });
      m.addFace([v[0], v[1], v[4]], { smooth: true });
      m.addFace([v[1], v[2], v[4]], { smooth: true });
      m.addFace([v[2], v[3], v[4]], { smooth: true });
      parts.push(m.rotateX(rng.range(-0.25, 0.25)).rotateZ(rng.range(-0.2, 0.2)).rotateY(rng() * TAU).translate(Math.cos(a) * d, 0.012 + rng() * 0.012, Math.sin(a) * d));
    }
    for (let i = count(rng, p.twigs); i > 0; i--) {
      const at = polar(rng() * TAU).multiplyScalar(p.size * rng.range(0.1, 0.7)), a = rng() * TAU, L = p.size * rng.range(0.35, 0.7), w = 0.012, c = vary(p.twig, rng, 0.01, 0.03, 0.04);
      const e = at.clone().addScaledVector(polar(a), L), mid = at.clone().lerp(e, 0.55).add(v3(-Math.sin(a) * L * 0.08, 0.018, Math.cos(a) * L * 0.08)), up = v3(0, 0.014, 0);
      // A bent roof-shaped sliver, plus a side twig.
      parts.push(ribbon([at.setY(0.012), mid, e.setY(0.014)], { width: (t) => w * (1.3 - t), cols: 2, fold: -0.6, color: (t, u) => (u === 0.5 ? c.clone().multiplyScalar(1.12) : c) }).translate(0, up.y, 0));
      parts.push(ribbon([mid.clone().add(up), mid.clone().addScaledVector(polar(a + rng.pick([-0.8, 0.8])), L * 0.35).setY(0.012)], { width: (t) => (t < 0.5 ? w : 0), color: () => c }));
    }
    const m = grounded(merge(parts)).setNormals([0, 1, 0], { blend: 0.55 });
    return m.material({ foliage: true, side: 'double', castShadow: false, translucency: 0.2, rim: 0.1 });
  },
});

// =================================================================== hanging vine

defineAsset('vine.hanging', {
  description: 'Curtain of ivy-like vines (2.4 m tall, ~1.4 m wide) hanging down a wall, ledge or branch: its top edge is at `height`, the back is flat at z = 0 and it faces +Z.',
  radius: 0.7,
  params: {
    height: 2.4,
    width: 1.4,
    strands: [6, 7],
    leafSize: 0.17,
    colors: ['#456f56', '#659459', '#9bc073'], // shaded, mid, sunlit
    stem: '#6b7350',
  },
  drawDistance: 260,
  lodDistance: 45,
  ...levels((p, rng, level) => {
    const n = count(rng, p.strands), leaves = [], stems = [], ramp = colorRamp([[0, p.colors[0]], [0.5, p.colors[1]], [1, p.colors[2]]]);
    /** Ovate leaf (3 triangles; 1 far away) hanging from `at`, facing out of the wall. */
    const leaf = (at, L, r) => {
      const face = v3(r.range(-0.55, 0.55), r.range(0.1, 0.7), 1).normalize(), t = clamp(0.25 + (at.y / p.height) * 0.4 + r.range(-0.18, 0.3) + at.z * 1.4), roll = r.range(-0.6, 0.6);
      const m = new PolyMesh(), side = v3(Math.cos(roll), Math.sin(roll), 0), down = v3(Math.sin(roll), -Math.cos(roll), 0);
      for (const q of [side, down]) q.addScaledVector(face, -q.dot(face)).normalize();
      const vert = (x, y, z, k) => { const v = new Vert(at.clone().addScaledVector(side, x * L).addScaledVector(down, y * L).addScaledVector(face, z * L)); v.col = ramp(clamp(t + k)); return v; };
      if (level) m.addFace([vert(-0.4, 0, 0, -0.05), vert(0, 1, 0, 0.1), vert(0.4, 0, 0, -0.05)], { smooth: true });
      else {
        const s = vert(0, -0.04, 0.06, 0.06), a = vert(-0.37, 0.2, 0, -0.06), b = vert(-0.27, 0.62, 0, 0.02), tip = vert(0, 1.06, -0.05, 0.1), c = vert(0.38, 0.32, 0, -0.02);
        for (const f of [[s, a, c], [a, b, c], [b, tip, c]]) m.addFace(f, { smooth: true });
      }
      leaves.push(m.setNormals(face.clone().add(v3(at.x * 0.4, 0.4, 0.2)).normalize(), { blend: 0.6 }));
    };
    for (let i = 0; i < n; i++) {
      const own = makeRng(rng.int(1, 1e9)), x = ((i + 0.5) / n - 0.5) * p.width * 0.86 + own.range(-0.06, 0.06);
      // Strands of very different lengths, the longest off the middle; they sway a little sideways.
      const len = p.height * (i === (n >> 1) ? own.range(0.92, 0.98) : own.range(0.4, 0.86)), drift = own.range(-0.14, 0.14), ph = own() * TAU, bulge = own.range(0.04, 0.12);
      const at = (t) => v3(x + drift * t + Math.sin(t * 4 + ph) * 0.05, p.height * 0.985 - len * t, 0.03 + bulge * Math.sin(Math.PI * Math.min(1, t * 1.3)) ** 0.7);
      stems.push(ribbon((level ? [0, 1] : [0, 0.33, 0.66, 1]).map(at), { width: (t) => 0.018 * (1.2 - t) * (level ? 2 : 1), side: v3(1, 0, 0.3), color: () => p.stem }));
      const count1 = Math.round((len / p.height) * (level === 2 ? 5 : level ? 12 : 19));
      for (let k = 0; k < count1; k++) {
        const t = clamp((k + own.range(0.1, 0.9)) / count1), q = at(t);
        q.x += (k % 2 ? 1 : -1) * own.range(0.01, 0.1); q.z += own.range(0.0, 0.07);
        leaf(q, p.leafSize * lerp(1.12, 0.6, t) * own.range(0.8, 1.2) * [1.06, 1.45, 2.4][level], own);
      }
    }
    // A thicker fringe along the top edge.
    const fringe = [18, 9, 5][level], own = makeRng(rng.int(1, 1e9));
    for (let k = 0; k < fringe; k++) leaf(v3(((k + own.range(0.2, 0.8)) / fringe - 0.5) * p.width, p.height * (0.995 - own() ** 1.5 * 0.14), own.range(0.04, 0.16)), p.leafSize * own.range(0.95, 1.3) * [1.1, 1.45, 2.4][level], own);
    const m = merge(merge(leaves), merge(stems).setNormals([0, 0.3, 1], { blend: 0.8 }));
    const b = m.bounds();
    if (b.min.y < 0) m.translate(0, -b.min.y, 0);
    m.warp((q) => { if (q.z < 0.004) q.z = 0.004; if (q.y > p.height) q.y = p.height; });
    return m.wind((q) => 0.1 * clamp(1 - q.y / p.height) ** 1.3).material({ ...GREEN, translucency: 0.5 });
  }),
});

// =================================================================== thistle

defineAsset('plant.thistle', {
  description: 'Thistle (~0.9 m): a branching stem with jagged grey-green leaves and purple brush heads on round spiny buds.',
  radius: 0.22,
  params: {
    height: 0.86, // the seed varies it by about a fifth
    heads: [3, 3],
    bloom: ['#8d5aa0', '#c993cf'], // base -> tips of the brush
    bud: ['#6b8f66', '#9fb886'],
    head: 0.062, // bud diameter
    stem: ['#557a58', '#9ab389'],
    leaf: ['#557f61', '#a3be8f'],
  },
  ...farLevel((p, rng, level) => {
    const H = p.height * rng.range(0.82, 1.2), n = count(rng, p.heads), a0 = rng() * TAU, posy = new Posy(rng, level);
    const lo = toColor(p.bloom[0]), hi = toColor(p.bloom[1]);
    const main = posy.curve(v3(0, 0, 0), polar(a0).multiplyScalar(H * rng.range(0.02, 0.1)).setY(H), 0.08, 3);
    const jagged = (at, a, L, e, droop) => {
      if (posy.far) { posy.green.push(ribbon([at, at.clone().addScaledVector(polar(a, e - 0.4), L)], { width: (t) => (t < 0.5 ? L * 0.3 : 0), color: (t) => toColor(p.leaf[0]).clone().lerp(toColor(p.leaf[1]), t) })); return; }
      posy.green.push(frond(arc(at, polar(a, e), L, 4, { droop }), { pairs: L > H * 0.24 ? 4 : 3, width: L * 0.36, side: v3(-Math.sin(a), 0, Math.cos(a)), bare: 0.08, sag: -0.25, color: (u, tip) => toColor(p.leaf[0]).clone().lerp(toColor(p.leaf[1]), u * 0.4 + tip * 0.6) }));
    };
    for (let i = 0; i < n; i++) {
      const r = p.head * 0.5 * (i === 0 ? 1.12 : rng.range(0.75, 1)), f = 0.34 + 0.22 * i, a = a0 + 1 + i * 2.5 + rng.range(-0.4, 0.4);
      let top = main[3], dir = main[3].clone().sub(main[2]).normalize();
      if (i > 0) {
        const from = main[1].clone().lerp(main[2], f - 0.3);
        top = from.clone().addScaledVector(polar(a), H * rng.range(0.14, 0.24)).setY(H * rng.range(0.66, 0.9));
        posy.stem([from, from.clone().lerp(top, 0.5).addScaledVector(polar(a), H * 0.03), top], 0.007, [p.stem[1], p.stem[1]]);
        dir = top.clone().sub(from).normalize().add(UP);
      }
      const own = makeRng(rng.int(1, 1e6)), open = own.range(0.8, 1.25);
      if (posy.far) { posy.head(top, UP, r * 1.6, null, lo.clone().lerp(hi, 0.5), 'cup'); continue; }
      posy.head(top, dir, r, () => {
        const ball = lathe([[0, -r * 0.1], [r, r * 0.7], [r * 0.62, r * 1.7]], { segments: 5 }).shadeSmooth().colorBy((q) => toColor(p.bud[0]).clone().lerp(toColor(p.bud[1]), clamp(q.y / r / 1.6)));
        // Brush: a spray of slim florets around a tight heart.
        const tuft = petals(6, { r: r * 2, phi: [1.25, 1.25 - 0.45 * open], start: 0.08, rows: [[0, 0.12], [1, 0.16]], spin: own() * TAU, jitter: 0.12, rng: own, color: (u) => (u < 0.5 ? lo : hi) });
        const core = eyeDome(r * 0.75, r * 0.5, 4, hi.clone().lerp(lo, 0.25), lo).translate(0, r * 2.1, 0);
        return merge(ball, tuft.translate(0, r * 1.35, 0), core);
      });
    }
    posy.stem(main, 0.012, p.stem);
    for (let i = 0; i < 5; i++) {
      const low = i < 3, a = a0 + i * 2.4 + rng.range(-0.3, 0.3), L = H * (low ? rng.range(0.26, 0.36) : rng.range(0.16, 0.22));
      jagged(low ? v3(0, 0.01, 0) : i === 3 ? main[1].clone() : main[1].clone().lerp(main[2], 0.7), a, L, low ? rng.range(0.4, 0.8) : 0.6, 0.22);
    }
    return posy.done(H, 0.1, { up: 0.3 });
  }),
});

// =================================================================== lavender

defineAsset('flower.lavender', {
  description: 'Lavender clump (~0.5 m): a fan of thin stems with slender violet flower spikes over grey-green leaves; plant it in drifts.',
  radius: 0.24,
  params: {
    height: 0.5, // the seed varies it by about a fifth
    spikes: [9, 11],
    bloom: ['#7a6cb8', '#b3a2e0'], // base -> tip of the spikes
    stem: ['#688a68', '#9db58c'],
    leaf: ['#5f8468', '#a0b98c'],
  },
  ...farLevel((p, rng, level) => {
    const H = p.height * rng.range(0.82, 1.2), n = count(rng, p.spikes), a0 = rng() * TAU, posy = new Posy(rng, level);
    const lo = toColor(p.bloom[0]), hi = toColor(p.bloom[1]);
    for (let i = 0; i < n; i++) {
      const s = stand(rng, i, n, H, { a0: a0 + i * 2.4, low: 0.66, lean: [0.1, 0.5] }), L = H * rng.range(0.24, 0.36), tint = rng.range(-1, 1), a = rng() * TAU;
      const dir = s.top.clone().sub(s.base).normalize().addScaledVector(outward(rng, s.a, [0, 0.2]), 0.2).normalize(), foot = s.top.clone().addScaledVector(dir, -L);
      const c = (t) => tone(lo.clone().lerp(hi, t), tint * 0.01, 0, tint * 0.02);
      if (posy.far) {
        if (i < 8) posy.heads.push(ribbon([foot.clone().addScaledVector(dir, -L * 0.3), foot.clone().addScaledVector(dir, L * 0.45), s.top], { width: (t) => (t > 0.1 && t < 0.9 ? 0.034 : 0), side: polar(a), color: (t) => c(t * 0.8) }));
        continue;
      }
      posy.green.push(ribbon([s.base, foot], { width: (t) => 0.006 * (1.2 - t * 0.5), side: polar(a + 0.8), color: (t) => toColor(p.stem[0]).clone().lerp(toColor(p.stem[1]), t) }));
      // Spike: whorls of florets, a notched outline (four short tapering tiers) on two crossed blades.
      const W = 0.026 * rng.range(0.85, 1.15), q = (t) => foot.clone().addScaledVector(dir, L * t);
      for (const k of [0, 1]) {
        const side = polar(a + k * 1.57);
        const m = new PolyMesh(), at = (t, w) => { const v = new Vert(q(t).addScaledVector(side, w * W)); v.col = c(t); return v; };
        const tip = at(1.04, 0), b0 = at(0.02, 0);
        const l = [at(0.2, -0.5), at(0.62, -0.42)], r = [at(0.2, 0.5), at(0.62, 0.42)];
        m.addFace([b0, r[0], l[0]], { smooth: true });
        m.addFace([l[0], r[0], r[1], l[1]], { smooth: true });
        m.addFace([l[1], r[1], tip], { smooth: true });
        posy.heads.push(m);
      }
    }
    posy.leaves(8, { length: H * 0.42, width: 0.014, rise: [0.7, 1.3], droop: 0.6, colors: p.leaf });
    return posy.done(H, 0.12, { up: 0.6 });
  }),
});
