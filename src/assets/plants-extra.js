// More small vegetation: plume grass, foxglove spires, clover ground cover, a dry thorn bush
// and a big-leaved jungle shrub. Same rules as plants.js (y = 0, origin-centred, low budgets).
import { Vector3 } from 'three';
import { PolyMesh, Vert, lathe, merge } from '../modeler/index.js';
import { TAU, clamp, color as toColor, colorRamp, lerp } from '../modeler/math.js';
import { defineAsset } from './registry.js';
import {
  BLADECARD, GLOSSY, GREEN, LEAFCARD, SILK, SOLID, UP, arc, basalLeaves, blade, bowedStem, broadBlade, card, count, grounded,
  place, pointAlong, polar, randomUnit, ribbon, stem, tone, v3, vary, windOut, windUp,
} from './plants-kit.js';

// =================================================================== plume grass

defineAsset('grass.pampas', {
  description: 'Tall plume grass (~1.8 m): a fountain of long arching blades under feathery cream plumes that glow when back-lit.',
  radius: 0.6,
  params: {
    height: 1.8, // to the top of the tallest plume
    blades: [14, 16],
    colors: ['#31592a', '#7a9f45', '#d3d08a'], // base, mid, tips
    plumes: [3, 4],
    plume: ['#cfa97c', '#f6e2b4'], // base -> tip of the plumes
  },
  build(p, rng) {
    const H = p.height;
    const ramp = colorRamp([[0, p.colors[0]], [0.4, p.colors[1]], [1, p.colors[2]]]);
    const n = count(rng, p.blades);
    const a0 = rng() * TAU;
    const blades = [];
    for (let i = 0; i < n; i++) {
      const a = a0 + i * 2.4 + rng.range(-0.3, 0.3);
      const outer = i % 2 === 0;
      blades.push(blade(rng, a, {
        length: H * (outer ? rng.range(0.5, 0.66) : rng.range(0.55, 0.74)),
        lean: outer ? rng.range(0.45, 0.8) : rng.range(0.12, 0.42),
        bend: outer ? rng.range(1.3, 1.8) : rng.range(0.8, 1.3),
        width: rng.range(0.045, 0.065), steps: 3, r0: rng.range(0.02, 0.07), ramp,
      }));
    }
    const green = [merge(blades).setNormals([0, 1, 0], { blend: 0.65 })];
    const feathers = [];
    const k = count(rng, p.plumes);
    const pale = tone(toColor(p.plume[1]).clone(), 0, -0.04, 0.05);
    const plumeRamp = colorRamp([[0, p.plume[0]], [0.45, p.plume[1]], [1, pale]]);
    for (let i = 0; i < k; i++) {
      const a = a0 + 1.3 + (i / k) * TAU + rng.range(-0.5, 0.5);
      const lean = i === 0 ? rng.range(0.02, 0.08) : rng.range(0.08, 0.26);
      const h = H * (i === 0 ? 1 : rng.range(0.74, 0.96));
      const PL = H * rng.range(0.3, 0.38);
      const dir = v3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean));
      const base = v3(Math.cos(a) * 0.02, 0, Math.sin(a) * 0.02);
      const neck = base.clone().addScaledVector(dir, h - PL);
      const sideA = v3(-Math.sin(a), 0, Math.cos(a));
      const sideB = new Vector3().crossVectors(dir, sideA).normalize();
      green.push(ribbon([base, neck], { width: 0.011, side: sideA, color: (t) => ramp(0.3 + t * 0.5) }));
      // Plume: a solid spindle (keeps its colour far away) crossed by a wide card of fine fibres.
      const droop = rng.range(0.08, 0.2);
      const core = arc(neck, dir, PL, 3, { droop, curl: (t) => 0.4 + t * 1.6 });
      green.push(ribbon(core, {
        width: (t) => (t >= 0.999 ? 0 : 0.018 + PL * 0.13 * Math.sin(Math.PI * clamp(0.1 + t * 0.9)) ** 0.8),
        side: sideA, color: (t) => plumeRamp(t),
      }).setNormals([0, 1, 0], { blend: 0.8 }));
      const fibre = arc(neck.clone().addScaledVector(dir, -PL * 0.04), dir, PL * 1.08, 2, { droop: droop * 1.5 });
      for (const sd of [sideB, sideA]) feathers.push(ribbon(fibre, { width: PL * 0.62, side: sd, color: (t) => plumeRamp(clamp(t * 1.1)) }));
    }
    const fm = merge(feathers).setNormals([0, 1, 0], { blend: 0.8 }).material({ ...BLADECARD, translucency: 1, rim: 0.3 });
    return windOut(merge(merge(green).material(GREEN), fm), H, 0.2, 1.7);
  },
});

// =================================================================== foxglove

defineAsset('flower.foxglove', {
  description: 'Tall foxglove spire (~1.15 m): a one-sided column of hanging magenta bells with pale lips, over a leaf rosette.',
  radius: 0.22,
  params: {
    height: 1.15,
    spires: [1, 2],
    bells: 7, // shared between the spires
    bell: ['#a3187a', '#ee62b8'], // crown -> flare
    lip: '#ffc4e6',
    stem: ['#3d6f30', '#8cab62'],
    leaf: ['#2d652b', '#6ea445'],
  },
  build(p, rng) {
    const H = p.height;
    const n = Math.min(count(rng, p.spires), p.bells);
    const green = [], bells = [];
    const a0 = rng() * TAU;
    const ramp = colorRamp([[0, p.bell[0]], [0.5, p.bell[1]], [1, p.lip]]);
    let left = p.bells;
    for (let i = 0; i < n; i++) {
      const a = a0 + i * 2.6 + rng.range(-0.4, 0.4);
      const out = v3(Math.cos(a), 0, Math.sin(a));
      const h = H * (i === 0 ? 1 : rng.range(0.6, 0.8));
      const lean = i === 0 ? rng.range(0.02, 0.07) : rng.range(0.12, 0.22);
      const top = out.clone().multiplyScalar(h * lean).setY(h);
      const path = bowedStem(out.clone().multiplyScalar(0.012), top, rng, 0.05);
      green.push(stem(path, 0.008, 0.003, p.stem));
      const nb = i === n - 1 ? left : Math.ceil(left * 0.65);
      left -= nb;
      // The bells hang to one side of the spire, largest at the bottom, shrinking to buds at the tip.
      const faceA = i === 0 ? rng() * TAU : a + rng.range(-0.6, 0.6);
      const tint = rng.range(-0.015, 0.015);
      for (let k = 0; k < nb; k++) {
        const f = nb === 1 ? 0.5 : k / (nb - 1);
        const at = pointAlong(path, lerp(nb > 3 ? 0.46 : 0.62, 0.93, f));
        const sz = lerp(1.25, 0.6, f) * rng.range(0.92, 1.08) * (h / 1.15) ** 0.5 * (H / 1.15);
        const L = 0.125 * sz, R = 0.034 * sz;
        const bell = lathe([[R * 1.45, -L], [R * 1.0, -L * 0.45], [0, 0]], { segments: 5 }).shadeSmooth()
          .colorBy((q) => tone(ramp(clamp(-q.y / L)), tint, 0, 0));
        bell.spherizeNormals({ center: [0, -L * 0.6, 0], blend: 0.5 });
        const ba = faceA + (k % 2 ? 1 : -1) * rng.range(0.25, 0.95);
        const hang = polar(ba, -rng.range(0.45, 0.8));
        bells.push(place(bell, at.clone().addScaledVector(polar(ba), 0.008), hang.negate(), rng() * TAU));
      }
      // Tight buds at the very tip.
      for (let k = 0; k < 2; k++) {
        const at = pointAlong(path, 0.95 + k * 0.05);
        const d = polar(faceA + rng.range(-0.8, 0.8), 0.9 - k * 0.3);
        green.push(ribbon([at, at.clone().addScaledVector(d, 0.035)], { width: (t) => (t >= 0.999 ? 0 : 0.016), color: (t) => toColor(p.stem[1]).clone().lerp(toColor(p.bell[1]), t) }));
      }
    }
    green.push(basalLeaves(rng, 4, { length: H * 0.3, width: 0.11, rise: [0.25, 0.7], droop: 0.6, colors: p.leaf, steps: 2 }));
    return windUp(merge(merge(green).material(GREEN), merge(bells).material(SILK)), H, 0.14, 1.6);
  },
});

// =================================================================== clover

defineAsset('plant.clover', {
  description: 'Low carpet of clover (~0.15 m): overlapping three-part leaves with pale marks and a few white pompom blossoms.',
  radius: 0.45,
  params: {
    size: 0.42, // radius of the patch
    height: 0.13,
    leaves: [12, 14],
    colors: ['#2f7a2e', '#66b83f'], // shaded / sunlit leaves
    mark: '#c9f09a', // pale mark at the heart of each leaf
    blossoms: [1, 2],
    blossom: ['#f1c6dc', '#fffdf6'], // base -> top of the flower heads
  },
  build(p, rng) {
    const leaves = new PolyMesh(), green = [];
    const n = count(rng, p.leaves);
    for (let i = 0; i < n; i++) {
      // Sunflower-seed spread with jitter: even cover, denser and taller in the middle.
      const f = Math.sqrt((i + 0.5) / n);
      const a = i * 2.39996 + rng.range(-0.3, 0.3);
      const d = p.size * f * rng.range(0.85, 1.05);
      const y = p.height * lerp(1, 0.35, f) * rng.range(0.6, 1);
      const c = v3(Math.cos(a) * d, y, Math.sin(a) * d);
      const L = p.size * rng.range(0.26, 0.34) * lerp(1.1, 0.85, f);
      const col = vary(toColor(p.colors[0]).clone().lerp(toColor(p.colors[1]), rng() * 0.6 + 0.4 * (1 - f)), rng, 0.015, 0.05, 0.03);
      const a1 = rng() * TAU;
      const tilt = v3(rng.range(-0.25, 0.25), 0, rng.range(-0.25, 0.25));
      const heart = new Vert(c);
      heart.col = toColor(p.mark).clone().lerp(col, 0.3);
      // Three rounded leaflets, each a small fan from the leaf centre (blunt outer edge, pale heart).
      for (let k = 0; k < 3; k++) {
        const la = a1 + (k / 3) * TAU;
        const fanV = [[0.82, 0.6, 0.86], [0.3, 1, 1.06], [-0.3, 1, 1.06], [-0.82, 0.6, 0.86]].map(([da, r, shade]) => {
          const d = v3(Math.cos(la + da), 0, Math.sin(la + da));
          const v = new Vert(c.clone().addScaledVector(d, L * r).add(v3(0, L * r * (d.dot(tilt) + 0.12), 0)));
          v.col = col.clone().multiplyScalar(shade);
          return v;
        });
        for (let q = 0; q < 3; q++) leaves.addFace([heart, fanV[q], fanV[q + 1]], { smooth: true });
      }
    }
    const k = count(rng, p.blossoms);
    for (let i = 0; i < k; i++) {
      const a = rng() * TAU, d = p.size * rng.range(0.1, 0.75);
      const h = p.height * rng.range(1.25, 1.75);
      const base = v3(Math.cos(a) * d, 0, Math.sin(a) * d);
      const top = base.clone().add(v3(rng.range(-0.02, 0.02), h, rng.range(-0.02, 0.02)));
      green.push(ribbon([base, top], { width: 0.006, color: () => p.colors[1] }));
      const r = p.size * rng.range(0.045, 0.06);
      const head = lathe([[0, -r * 0.8], [r, 0], [0, r]], { segments: 4 }).shadeSmooth()
        .colorBy((q) => toColor(p.blossom[0]).clone().lerp(toColor(p.blossom[1]), clamp(q.y / r * 0.7 + 0.5)));
      green.push(head.rotateY(rng() * TAU).translate(top.x, top.y, top.z));
    }
    leaves.setNormals([0, 1, 0], { blend: 0.7 });
    const m = merge(leaves, ...green).material(GREEN);
    return windUp(m, p.height * 1.75, 0.05, 1.2);
  },
});

// =================================================================== thorn bush

defineAsset('bush.thorn', {
  description: 'Dry thorn bush for arid ground (~0.9 m): tangled sun-bleached twigs with thorns and a sparse haze of small olive leaves.',
  radius: 0.75,
  params: {
    height: 0.9,
    spread: 0.7,
    branches: [7, 9],
    bark: ['#3b2d23', '#a8926f'], // base -> bleached twig tips
    thorn: '#e3d3ad',
    leaves: ['#55632f', '#a3ab57'], // shaded / sunlit
    leafiness: 1, // 0 = bare dead bush
  },
  build(p, rng) {
    const H = p.height;
    const n = count(rng, p.branches);
    const a0 = rng() * TAU;
    const wood = [], thorns = [], cards = [];
    const thornCol = toColor(p.thorn);
    const spike = (at, d, len) => thorns.push(ribbon([at, at.clone().addScaledVector(d, len)], {
      width: (t) => (t >= 0.999 ? 0 : len * 0.22), color: (t) => thornCol.clone().multiplyScalar(lerp(0.7, 1, t)),
    }));
    const leafRamp = colorRamp([[0, p.leaves[0]], [1, p.leaves[1]]]);
    const tuft = (at, size) => {
      if (rng() > p.leafiness) return;
      const nrm = UP.clone().addScaledVector(randomUnit(rng), 0.8);
      const lt = rng.range(-0.04, 0.04);
      cards.push(card(at, nrm, size, rng() * TAU, (q) => tone(leafRamp(clamp((q.y - at.y) / size + 0.5 + (at.y / H - 0.5) * 0.6)), 0, 0, lt)));
    };
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU + rng.range(-0.35, 0.35);
      const upright = i % 3 === 0;
      const e = upright ? rng.range(1.0, 1.35) : rng.range(0.45, 0.9);
      const L = (upright ? H : Math.hypot(H * 0.6, p.spread)) * rng.range(0.85, 1.1);
      // Crooked main branch: an arc with every joint knocked a little out of line.
      const pts = arc(v3(Math.cos(a) * 0.03, 0, Math.sin(a) * 0.03), polar(a, e), L, 4, { droop: rng.range(-0.12, 0.2) });
      for (let j = 1; j < pts.length; j++) pts[j].addScaledVector(randomUnit(rng), L * 0.05);
      wood.push(stem(pts, 0.02, 0.005, null, 4));
      const subs = rng.int(2, 3);
      for (let s = 0; s < subs; s++) {
        const j = 1 + ((s + i) % 3);
        const from = pts[j].clone().lerp(pts[j + 1], rng.range(0, 0.6));
        const along = pts[j + 1].clone().sub(pts[j]).normalize();
        const d = along.clone().addScaledVector(randomUnit(rng), 1.0).addScaledVector(UP, 0.35).normalize();
        const l2 = L * rng.range(0.28, 0.46);
        const mid = from.clone().addScaledVector(d, l2 * 0.5).addScaledVector(randomUnit(rng), l2 * 0.1);
        const end = mid.clone().addScaledVector(d.clone().addScaledVector(randomUnit(rng), 0.5).normalize(), l2 * 0.5);
        wood.push(stem([from, mid, end], 0.008, 0.002, null, 3));
        spike(mid, randomUnit(rng).addScaledVector(d, 0.3).normalize(), rng.range(0.05, 0.09));
        if (rng.chance(0.6)) spike(from.clone().lerp(mid, 0.5), randomUnit(rng), rng.range(0.04, 0.07));
        tuft(end, H * rng.range(0.16, 0.24));
        if (rng.chance(0.5)) tuft(mid, H * rng.range(0.13, 0.2));
      }
      spike(pts[2], randomUnit(rng), rng.range(0.05, 0.08));
      spike(pts[3], randomUnit(rng), rng.range(0.05, 0.08));
      tuft(pts[4], H * rng.range(0.16, 0.24));
    }
    const barkRamp = colorRamp([[0, p.bark[0]], [0.35, toColor(p.bark[0]).clone().lerp(toColor(p.bark[1]), 0.45)], [1, p.bark[1]]]);
    const reach = Math.hypot(H, p.spread);
    const wm = merge(merge(wood).colorBy((q) => barkRamp(clamp(q.length() / reach))), merge(thorns)).material({ ...SOLID, side: 'double' });
    const parts = [wm];
    if (cards.length) parts.push(merge(cards).setNormals([0, 1, 0], { blend: 0.5 }).material({ ...LEAFCARD, castShadow: false }));
    return windOut(grounded(merge(parts)), reach, 0.05, 1.6);
  },
});

// =================================================================== jungle shrub

defineAsset('bush.jungle', {
  description: 'Big-leaved jungle shrub (~1.3 m): huge glossy paddle leaves on arching stalks, young ones upright in the middle.',
  radius: 0.9,
  params: {
    height: 1.3,
    leaves: [11, 14],
    colors: ['#0f3a26', '#1f7a35', '#63bd45'], // base, mid, tip of the blades
    vein: '#c4ec8e',
    stalk: ['#2c5a2a', '#5f9a3e'],
    margin: null, // e.g. '#e9efb0' for variegated leaves
  },
  build(p, rng) {
    const H = p.height;
    const n = count(rng, p.leaves);
    const a0 = rng() * TAU;
    const ramp = colorRamp([[0, p.colors[0]], [0.4, p.colors[1]], [1, p.colors[2]]]);
    const leaves = [], stalks = [];
    const nInner = Math.max(2, Math.round(n * 0.3));
    for (let i = 0; i < n; i++) {
      const inner = i < nInner;
      const a = a0 + (inner ? (i / nInner) * TAU + 0.5 : ((i - nInner) / (n - nInner)) * TAU) + rng.range(-0.3, 0.3);
      const out = v3(Math.cos(a), 0, Math.sin(a));
      const side = v3(-Math.sin(a), rng.range(-0.25, 0.25), Math.cos(a));
      const sh = H * (inner ? rng.range(0.5, 0.68) : rng.range(0.22, 0.46));
      const so = H * (inner ? rng.range(0.05, 0.14) : rng.range(0.16, 0.34));
      const s0 = out.clone().multiplyScalar(rng.range(0.02, 0.05));
      const s1 = out.clone().multiplyScalar(so).setY(sh);
      const sm = s0.clone().lerp(s1, 0.5).add(v3(-out.x * so * 0.18, sh * 0.08, -out.z * so * 0.18));
      stalks.push(stem([s0, sm, s1], 0.016, 0.009, p.stalk));
      const L = H * (inner ? rng.range(0.42, 0.52) : rng.range(0.5, 0.66));
      const pts = arc(s1, polar(a, inner ? rng.range(0.75, 1.15) : rng.range(0.1, 0.55)), L, 5, { droop: rng.range(0.16, 0.3), curl: (t) => 0.4 + t * 1.4 });
      leaves.push(broadBlade(pts, {
        width: L * rng.range(0.56, 0.7), ramp, vein: p.vein, margin: p.margin, side, fold: rng.range(0.1, 0.2),
        tint: rng.range(-0.02, 0.02), lt: rng.range(-0.04, 0.03) + (inner ? 0.04 : 0),
      }));
    }
    const m = merge(merge(leaves).setNormals([0, 1, 0], { blend: 0.12 }), merge(stalks));
    return windOut(m, H * 1.2, 0.1, 1.5).material(GLOSSY);
  },
});
