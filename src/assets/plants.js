// Small vegetation: bushes, flowers, ferns, grass, reeds, mushrooms, lily pads.
// Every generator returns a PolyMesh standing on y = 0, centred on the origin.
// These are scattered by the thousands (GPU instancing), so triangle counts are
// kept deliberately low: thin parts are single ribbons / cut-out cards, stems are
// 3-sided tubes, round parts are coarse lathes with smooth shading.
import { Color, Vector3 } from 'three';
import { PolyMesh, Vert, lathe, merge } from '../modeler/index.js';
import { TAU, clamp, color as toColor, colorRamp, lerp } from '../modeler/math.js';
import { defineAsset } from './registry.js';

import {
  BLADECARD, GREEN, GLOSSY, PETAL, SOLID, UP, arc, blade, broadBlade, count, fan, petalTri, place, polar,
  ribbon, ring, stem, tone, v3, vary, windOut, windUp,
} from './plants-kit.js';
import './plants-bush.js';
import './plants-flowers.js';
import './plants-extra.js';

// =================================================================== ferns, grass, reeds

defineAsset('fern', {
  description: 'Rosette of arching, feathery fern fronds with fresh upright shoots in the middle (~0.7 m).',
  radius: 0.45,
  params: {
    height: 0.7,
    fronds: [9, 12],
    colors: ['#153c26', '#2f7d31', '#8ac646'], // base, mid, tips
  },
  build(p, rng) {
    const H = p.height;
    const n = count(rng, p.fronds);
    const young = n >= 10 ? 3 : 2; // upright inner fronds
    const a0 = rng() * TAU;
    const fronds = [];
    const ramp = colorRamp([[0, p.colors[0]], [0.5, p.colors[1]], [1, p.colors[2]]]);
    const rib = tone(toColor(p.colors[2]).clone(), 0.02, 0, 0.04);
    for (let i = 0; i < n; i++) {
      const inner = i < young;
      const a = a0 + (inner ? i * 2.4 + 1 : ((i - young) / (n - young)) * TAU) + rng.range(-0.22, 0.22);
      const L = H * (inner ? rng.range(0.85, 1.0) : rng.range(1.05, 1.3));
      const tint = rng.range(-0.02, 0.02), lt = rng.range(-0.04, 0.04) + (inner ? 0.05 : 0);
      const side = v3(-Math.sin(a), rng.range(-0.18, 0.18), Math.cos(a));
      const col = (t, u) => {
        const c = tone(ramp(clamp(t * 1.05 + (inner ? 0.25 : 0))), tint, 0, lt);
        return u === 0.5 ? c.lerp(rib, 0.3) : c.multiplyScalar(0.88);
      };
      if (inner) {
        // Young frond: nearly upright, tip just starting to nod.
        const pts = arc(v3(Math.cos(a) * 0.015, 0.01, Math.sin(a) * 0.015), polar(a, rng.range(1.2, 1.38)), L, 3, { droop: 0.2, curl: (t) => 0.3 + t * 1.6 });
        fronds.push(ribbon(pts, { width: (t) => L * 0.55 * (1 - 0.3 * t), side, color: col }));
      } else {
        // Mature frond: rises steeply, arches over and hangs its tip (two columns: the pinnae droop
        // a little either side of the midrib, more so towards the tip).
        const e = rng.range(0.95, 1.2);
        const pts = arc(v3(Math.cos(a) * 0.03, 0.01, Math.sin(a) * 0.03), polar(a, e), L, 3, { droop: rng.range(0.42, 0.56), curl: (t) => 0.4 + t * 1.35 });
        const W = L * rng.range(0.8, 0.92); // the cut-out pinnae fill about half the card width
        fronds.push(ribbon(pts, { width: (t) => W * (1 - 0.25 * t), cols: 2, fold: (t) => 0.06 - 0.2 * t, side, color: col }));
      }
    }
    const m = merge(fronds);
    // Normals fan outwards from the heart: fronds on the sun side light up, the far side stays in
    // (tinted) shade, which is what gives the rosette its depth.
    m.spherizeNormals({ center: [0, H * 0.05, 0], blend: 0.65 });
    return windOut(m, H * 1.2, 0.15, 1.5).material({ foliage: true, side: 'double', alpha: 'fern', alphaTest: 0.4, wind: 1, translucency: 0.6, rim: 0.2 });
  },
});

defineAsset('grass.tuft', {
  description: 'Tall wild-grass clump: arching blades fading to straw at the tips, with nodding seed plumes (~0.9 m).',
  radius: 0.22,
  params: {
    height: 0.9,
    blades: [14, 18],
    colors: ['#2a5c22', '#6aa23a', '#d2dc7a'], // base, mid, tips
    seedHeads: [2, 3],
    seedColor: '#e2d193', // seed heads (not called 'seed': that name is reserved for the build seed)
  },
  build(p, rng) {
    const H = p.height;
    const blades = [];
    const n = count(rng, p.blades);
    const a0 = rng() * TAU;
    const straw = toColor(p.seedColor);
    for (let i = 0; i < n; i++) {
      const a = a0 + i * 2.4 + rng.range(-0.3, 0.3); // golden-angle spread
      const outer = i % 3 === 0;
      const lean = outer ? rng.range(0.45, 0.8) : rng.range(0.06, 0.4);
      const dry = rng.chance(0.22) ? rng.range(0.35, 0.7) : 0;
      const ramp0 = colorRamp([[0, p.colors[0]], [0.45, p.colors[1]], [1, p.colors[2]]]);
      blades.push(blade(rng, a, {
        length: H * (outer ? rng.range(0.6, 0.85) : rng.range(0.7, 1.0)),
        lean, bend: outer ? rng.range(1.1, 1.7) : rng.range(0.6, 1.3),
        width: rng.range(0.026, 0.04), r0: rng.range(0, 0.035),
        ramp: (t) => ramp0(t).lerp(straw, dry * t),
      }));
    }
    const parts = [merge(blades).setNormals([0, 1, 0], { blend: 0.7 })];
    // Dense heart: a few cut-out cards of fine blades leaning out of the middle.
    const fine = [];
    const fineRamp = colorRamp([[0, p.colors[0]], [0.5, p.colors[1]], [1, toColor(p.colors[1]).clone().lerp(toColor(p.colors[2]), 0.6)]]);
    for (let i = 0; i < 5; i++) {
      const a = a0 + 1 + (i / 5) * TAU + rng.range(-0.3, 0.3);
      const lean = rng.range(0.12, 0.42);
      const L = H * rng.range(0.55, 0.72);
      const pts = arc(v3(Math.cos(a) * 0.01, 0, Math.sin(a) * 0.01), v3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean)), L, 2, { droop: 0.3 });
      fine.push(ribbon(pts, { width: L * 0.62, side: v3(-Math.sin(a), 0, Math.cos(a)), color: (t) => fineRamp(t) }));
    }
    const heart = merge(fine).setNormals([0, 1, 0], { blend: 0.7 });
    // Seed plumes on thin stalks that overtop the blades and nod over.
    const heads = count(rng, p.seedHeads);
    const plumeRamp = colorRamp([[0, straw.clone().multiplyScalar(0.72)], [0.5, straw], [1, tone(straw.clone(), 0, -0.05, 0.08)]]);
    for (let i = 0; i < heads; i++) {
      const a = rng() * TAU;
      const lean = rng.range(0.05, 0.22);
      const h = H * rng.range(1.0, 1.2);
      const dir = v3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean));
      const stalk = arc(v3(0, 0, 0), dir, h, 3, { droop: 0.22, curl: (t) => t * 2 });
      parts.push(ribbon(stalk.slice(0, 3), { width: 0.007, color: (t) => toColor(p.colors[1]).clone().lerp(straw, t) }));
      const plume = stalk.slice(2);
      const d2 = plume[1].clone().sub(plume[0]).normalize();
      plume.push(plume[1].clone().addScaledVector(d2.add(v3(0, -0.35, 0)).normalize(), h * 0.09));
      const sd = new Vector3().crossVectors(d2, UP).normalize();
      for (const s2 of [sd, new Vector3().crossVectors(sd, d2).normalize()]) {
        parts.push(ribbon(plume, { width: (t) => (t >= 0.999 ? 0 : 0.008 + 0.034 * Math.sin(Math.PI * clamp(t * 1.1)) ** 0.8), side: s2, color: (t) => plumeRamp(t) })
          .setNormals([0, 1, 0], { blend: 0.6 }));
      }
    }
    return windOut(merge(merge(parts).material(GREEN), heart.material(BLADECARD)), H * 1.1, 0.17, 1.6);
  },
});

defineAsset('reed.cattail', {
  description: 'Lakeside reeds: long arching strap leaves around velvety brown cattail spikes (~1.7 m).',
  radius: 0.25,
  params: {
    height: 1.7,
    leaves: [5, 7],
    stems: [2, 3],
    colors: ['#2f5f2a', '#6b9e3e', '#c3cd70'], // base, mid, tips
    head: ['#3f2616', '#8a5a34'],
  },
  build(p, rng) {
    const H = p.height;
    const green = [], solid = [];
    const ramp = colorRamp([[0, p.colors[0]], [0.5, p.colors[1]], [1, p.colors[2]]]);
    const n = count(rng, p.leaves);
    const a0 = rng() * TAU;
    const leaves = [];
    for (let i = 0; i < n; i++) {
      const a = a0 + i * 2.4 + rng.range(-0.3, 0.3);
      const flop = rng.chance(0.35);
      leaves.push(blade(rng, a, {
        length: H * rng.range(0.62, 0.95), lean: rng.range(0.05, 0.3), bend: flop ? rng.range(1.2, 2.0) : rng.range(0.2, 0.6),
        width: rng.range(0.04, 0.056), steps: 4, r0: rng.range(0.01, 0.05), ramp,
      }));
    }
    green.push(merge(leaves).setNormals([0, 1, 0], { blend: 0.5 }));
    const k = count(rng, p.stems);
    const headRamp = colorRamp([[0, p.head[0]], [0.5, p.head[1]], [1, p.head[0]]]);
    for (let i = 0; i < k; i++) {
      const a = a0 + rng.range(0, TAU);
      const lean = rng.range(0.02, 0.1);
      const h = H * (i === 0 ? 1 : rng.range(0.78, 0.95));
      const dir = v3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean));
      const r0 = rng.range(0, 0.03);
      const base = v3(Math.cos(a) * r0, 0, Math.sin(a) * r0);
      const hh = H * rng.range(0.11, 0.14), hr = 0.03;
      const headAt = base.clone().addScaledVector(dir, h - hh * 1.6);
      green.push(stem([base, headAt], 0.007, 0.0055, [p.colors[0], p.colors[1]]));
      // Sausage-shaped seed head, lit side a little warmer.
      const head = lathe([[0, 0], [hr, hh * 0.08], [hr * 0.95, hh * 0.92], [0, hh]], { segments: 5 }).shadeSmooth()
        .colorBy((q) => headRamp(clamp(0.5 + q.x / hr * 0.3 + (q.y / hh - 0.5) * 0.25)));
      solid.push(place(head, headAt, dir, rng() * TAU));
      const spikeBase = headAt.clone().addScaledVector(dir, hh * 0.95);
      green.push(stem([spikeBase, spikeBase.clone().addScaledVector(dir, hh * 0.7)], 0.0035, 0.0004, [p.colors[1], p.colors[2]]));
    }
    return windUp(merge(merge(green).material(GREEN), merge(solid).material({ ...SOLID, rim: 1.4, detail: 'none' })), H, 0.15, 1.8);
  },
});

// =================================================================== mushrooms

/**
 * One mushroom from lathes: stem (optionally with a bulbous foot), cap and gill underside.
 *   shape: 'dome' | 'cone' | 'flat' | 'bell';  rings: 2 (simple) | 3 (rounded, curled rim)
 * The gills are a separate lathe so the cap colour stays crisp right up to the rim.
 */
function mushroom({ h, R, stemR, capH, segs, stemSegs = segs - 1, shape = 'dome', rings = 3, capColors, under, stemColor, bulb = false }) {
  const capY = h - capH;
  const sp = bulb
    ? [[stemR * 1.7, 0], [stemR * 1.25, h * 0.2], [stemR * 0.85, capY + capH * 0.3]]
    : [[stemR * 1.3, 0], [stemR * 0.85, capY + capH * 0.3]];
  const stemM = lathe(sp, { segments: Math.max(3, stemSegs) })
    .colorBy((q) => toColor(stemColor).clone().multiplyScalar(lerp(0.72, 1, clamp(q.y / Math.max(capY, 1e-3)))))
    .shadeSmooth();
  // Cap profile from the rim up to the crown.
  const prof = {
    dome: [[1, 0], [0.8, 0.62], [0.42, 0.92], [0, 1]],
    flat: [[1, 0.1], [0.86, 0.6], [0.45, 0.88], [0, 0.94]],
    cone: [[1, 0], [0.5, 0.52], [0.16, 0.9], [0, 1.08]],
    bell: [[1, 0], [0.82, 0.3], [0.5, 0.82], [0, 1]],
  }[shape];
  const pts = rings >= 3 ? prof : [prof[0], prof[1], prof[3]];
  const top = pts.map(([r, y]) => [r * R, capY + y * capH]);
  if (rings >= 3) top.unshift([R * 0.9, capY - capH * 0.07]); // rim curls under
  const ramp = colorRamp([[0, capColors[0]], [0.35, capColors[0]], [1, capColors[1]]]);
  const cap = lathe(top, { segments: segs }).shadeSmooth()
    .colorBy((q) => ramp(clamp((q.y - capY) / capH)));
  const rimY = top[0][1];
  const gills = lathe([[stemR * 0.8, capY + capH * 0.22], [top[0][0] * 0.99, rimY + 0.0005]], { segments: segs }).shadeSmooth()
    .colorBy((q) => toColor(under).clone().multiplyScalar(Math.hypot(q.x, q.z) > R * 0.5 ? 1 : 0.7));
  /** Point and outward normal on the cap at u (0 = crown .. 1 = rim), azimuth a. */
  const onCap = (u, a) => {
    const f = clamp(1 - u) * (prof.length - 1);
    const i = Math.min(prof.length - 2, Math.floor(f)), t = f - i;
    const r = lerp(prof[i][0], prof[i + 1][0], t) * R, y = capY + lerp(prof[i][1], prof[i + 1][1], t) * capH;
    const dr = (prof[i + 1][0] - prof[i][0]) * R, dy = (prof[i + 1][1] - prof[i][1]) * capH;
    const nrm = v3(Math.cos(a) * dy, -dr, Math.sin(a) * dy).normalize();
    return { p: v3(Math.cos(a) * r, y, Math.sin(a) * r), n: nrm };
  };
  return { mesh: merge(stemM, cap, gills), capY, onCap };
}

/** Lean a mushroom away from the cluster centre and move it out to distance d at azimuth a. */
function settle(mesh, a, lean, d) {
  mesh.rotate([-Math.sin(a), 0, Math.cos(a)], -lean);
  return mesh.translate(Math.cos(a) * d, 0, Math.sin(a) * d);
}

/** Finish a mushroom cluster: on the ground, centred on its footprint. */
function cluster(parts, mat) {
  const m = merge(parts).toGround().material(mat);
  const b = m.bounds();
  return m.translate(-b.center.x, 0, -b.center.z);
}

const CAP = { specular: 1, gloss: 80, rim: 1.2, wind: 0 };

defineAsset('mushroom.red', {
  description: 'Plump red toadstool with white warts, a bulbous foot and a youngster or two at its side.',
  radius: 0.15,
  params: {
    size: 0.26, // height of the largest toadstool
    cap: ['#b3121a', '#ff4530'], // rim -> crown
    spots: '#fff8ea',
    stem: '#f6eeda',
    gills: '#eadcbc',
    count: [1, 2], // small ones beside the main one
  },
  build(p, rng) {
    const parts = [];
    const extra = count(rng, p.count);
    const a0 = rng() * TAU;
    for (let i = 0; i <= extra; i++) {
      const big = i === 0;
      const s = big ? p.size * rng.range(0.9, 1.1) : p.size * rng.range(0.36, 0.58);
      const a = a0 + i * rng.range(2, 2.6);
      const R = s * (big ? rng.range(0.5, 0.6) : rng.range(0.4, 0.5));
      const capH = s * (big ? rng.range(0.36, 0.44) : rng.range(0.42, 0.55)); // youngsters are still button-shaped
      const m = mushroom({
        h: s, R, stemR: s * (big ? 0.13 : 0.15), capH, segs: big ? 6 : 5, stemSegs: big ? 4 : 3, rings: big ? 3 : 2,
        shape: big ? 'dome' : 'bell', capColors: p.cap.map((c) => vary(c, rng, 0.008, 0.03, 0.03)),
        under: p.gills, stemColor: p.stem, bulb: big,
      });
      // White warts hugging the cap: a crown patch and a loose ring or two.
      const nSpots = big ? rng.int(6, 7) : 2;
      const spots = [];
      for (let k = 0; k < nSpots; k++) {
        const crown = big && k === 0;
        const sa = (k / nSpots) * TAU + rng.range(-0.3, 0.3);
        const at = m.onCap(crown ? 0.04 : rng.range(0.32, 0.72), sa);
        if (crown) at.n.set(0, 1, 0);
        const sr = R * rng.range(0.1, 0.15) * (crown ? 1.25 : 1);
        const q = PolyMesh.fromData(ring(sr, crown ? 5 : 4, 0, rng() * TAU), [crown ? [0, 1, 2, 3, 4] : [0, 1, 2, 3]]).color(p.spots);
        spots.push(place(q, at.p.addScaledVector(at.n, 0.004), at.n, 0));
      }
      const one = merge(m.mesh, ...spots);
      parts.push(settle(one, a, big ? rng.range(0, 0.1) : rng.range(0.15, 0.35), big ? 0 : (p.size * 0.42 + s * 0.3) * rng.range(0.85, 1)));
    }
    return cluster(parts, CAP);
  },
});

defineAsset('mushroom.brown', {
  description: 'Huddle of small brown woodland mushrooms of one species, caps tilting every which way.',
  radius: 0.12,
  params: {
    size: 0.16, // height of the largest one
    cap: ['#5f351c', '#c08a52'], // rim -> crown
    stem: '#efe3cb',
    gills: '#d8c3a0',
    count: [3, 4],
  },
  build(p, rng) {
    const parts = [];
    const n = count(rng, p.count);
    const a0 = rng() * TAU;
    const shapes = ['dome', 'cone', 'flat', 'bell'];
    const shape0 = rng.pick(shapes);
    for (let i = 0; i < n; i++) {
      const s = p.size * (i === 0 ? 1 : rng.range(0.42, 0.85));
      const a = a0 + (i / n) * TAU + rng.range(-0.4, 0.4);
      const d = i === 0 ? 0 : p.size * rng.range(0.4, 0.66);
      const shape = rng.chance(0.8) ? shape0 : rng.pick(shapes); // mostly one species
      const slim = shape === 'cone' || shape === 'bell';
      const m = mushroom({
        h: s, R: s * (slim ? rng.range(0.3, 0.38) : rng.range(0.4, 0.52)), stemR: s * 0.085,
        capH: s * (slim ? rng.range(0.42, 0.52) : rng.range(0.26, 0.36)), segs: 5, stemSegs: 4, shape, rings: i === 0 ? 3 : 2,
        capColors: [vary(p.cap[0], rng, 0.01, 0.05, 0.04), vary(p.cap[1], rng, 0.01, 0.05, 0.05)], under: p.gills, stemColor: p.stem,
      });
      m.mesh.rotateY(rng() * TAU);
      parts.push(settle(m.mesh, a, i === 0 ? rng.range(0, 0.12) : rng.range(0.12, 0.4), d));
    }
    return cluster(parts, CAP);
  },
});

defineAsset('mushroom.glow', {
  description: 'Cluster of slender bell-capped mushrooms that glow and softly pulse in the dark (night accent, ~0.25 m).',
  radius: 0.14,
  params: {
    size: 0.26, // height of the tallest one
    cap: ['#1f6f86', '#6fd6d0'], // rim -> crown (daylight colours)
    stem: '#a9cfc8',
    gills: '#9fe8de',
    glow: '#25c8c0',
    glowIntensity: 0.45, // 0 = an ordinary pale mushroom
    count: [3, 4],
  },
  build(p, rng) {
    const parts = [];
    const n = count(rng, p.count);
    const a0 = rng() * TAU;
    for (let i = 0; i < n; i++) {
      const s = p.size * (i === 0 ? 1 : rng.range(0.4, 0.9));
      const a = a0 + i * 2.4 + rng.range(-0.3, 0.3);
      const d = i === 0 ? 0 : p.size * rng.range(0.22, 0.52);
      const m = mushroom({
        h: s, R: s * rng.range(0.2, 0.27), stemR: s * 0.04, capH: s * rng.range(0.26, 0.34), segs: 5, stemSegs: 3, shape: 'bell', rings: i === 0 ? 3 : 2,
        capColors: [vary(p.cap[0], rng, 0.01, 0.04, 0.03), vary(p.cap[1], rng, 0.01, 0.04, 0.03)], under: p.gills, stemColor: p.stem,
      });
      parts.push(settle(m.mesh, a, i === 0 ? rng.range(0, 0.1) : rng.range(0.1, 0.38), d));
    }
    const mat = { rim: 1.4, detail: 'none', wind: 0, translucency: 0.6 };
    if (p.glowIntensity > 0) Object.assign(mat, { emissive: p.glow, emissiveIntensity: p.glowIntensity, pulse: { amount: 0.4, speed: 1.6 } });
    return cluster(parts, mat);
  },
});

// =================================================================== water

defineAsset('lily.pad', {
  description: 'A few floating lily pads (notched, veined, glossy) with an optional water-lily blossom; lies on y = 0.',
  radius: 0.5,
  params: {
    pads: [3, 4],
    size: 0.32, // radius of the largest pad
    colors: ['#3f8532', '#86c653'], // centre -> rim
    rim: '#a8574a', // thin reddish edge tint
    flower: 0.7, // chance of a blossom
    petal: ['#fffafc', '#ff8fbd'], // base -> tip
    center: '#ffd34a',
  },
  build(p, rng) {
    const pads = [], blossom = [];
    const n = count(rng, p.pads);
    const placed = [];
    for (let i = 0; i < n; i++) {
      const R = p.size * (i === 0 ? 1 : rng.range(0.5, 0.85));
      let pos = v3(0, 0, 0);
      for (let tries = 0; tries < 30 && i > 0; tries++) {
        const a = rng() * TAU;
        const d = rng.range(0.6, 1.4) * p.size;
        const c = v3(Math.cos(a) * d, 0, Math.sin(a) * d);
        pos = c;
        if (placed.every((o) => o.pos.distanceTo(c) > (o.R + R) * 0.85)) break;
      }
      placed.push({ pos, R });
      const notch = rng.range(0.14, 0.24);
      const k = 9;
      const tint = rng.range(-0.025, 0.025), lt = rng.range(-0.05, 0.04);
      const base = tone(toColor(p.colors[0]).clone(), tint, 0, lt);
      const edge = tone(toColor(p.colors[1]).clone(), tint, 0, lt);
      const lip = edge.clone().lerp(toColor(p.rim), 0.3);
      const pad = new PolyMesh();
      const c = new Vert(v3(0, 0.004, 0));
      c.col = edge.clone().lerp(base, 0.4); // pale spot where the stalk joins
      c.n = v3(0, 1, 0);
      const rimV = [], midV = [];
      for (let j = 0; j <= k; j++) {
        const a = -(notch + (j / k) * (TAU - 2 * notch));
        const vein = j % 2 === 0; // veins run to every other rim vertex
        const wob = (1 + 0.05 * Math.sin(a * 3 + i * 2)) * (vein ? 1.03 : 0.97);
        const dir = v3(Math.cos(a), 0, Math.sin(a));
        const mv = new Vert(dir.clone().multiplyScalar(R * 0.55).setY(0.002));
        mv.col = base.clone().lerp(edge, vein ? 0.55 : 0.15);
        mv.n = v3(dir.x * 0.25, 1, dir.z * 0.25).normalize();
        const rv = new Vert(dir.clone().multiplyScalar(R * wob).setY(0.012)); // rim lifts off the water
        rv.col = (vein ? edge.clone() : edge.clone().lerp(base, 0.3)).lerp(lip, 0.5);
        rv.n = v3(-dir.x * 0.45, 1, -dir.z * 0.45).normalize();
        midV.push(mv);
        rimV.push(rv);
      }
      for (let j = 0; j < k; j++) {
        pad.addFace([c, midV[j + 1], midV[j]], { smooth: true });
        pad.addFace([midV[j], midV[j + 1], rimV[j + 1], rimV[j]], { smooth: true });
      }
      pad.rotateY(rng() * TAU).translate(pos.x, i * 0.002, pos.z);
      pads.push(pad);
    }
    if (rng() < p.flower) {
      const host = placed[rng.int(0, placed.length - 1)];
      const at = host.pos.clone().add(v3(rng.range(-0.3, 0.3) * host.R, 0.02, rng.range(-0.3, 0.3) * host.R));
      const D = p.size * rng.range(0.8, 0.95);
      const petals = [];
      // Three whorls of pointed petals: flat outer ring, half-raised middle, upright heart.
      for (const [cnt, len, rise, ph, mix] of [[8, 1, 0.22, 0, 1], [6, 0.82, 0.72, 0.4, 0.6], [4, 0.6, 1.15, 0.9, 0.25]]) {
        for (let j = 0; j < cnt; j++) {
          const a = ph + (j / cnt) * TAU + rng.range(-0.08, 0.08);
          const dir = polar(a, rise);
          const L = D * 0.5 * len;
          const tipCol = toColor(p.petal[0]).clone().lerp(toColor(p.petal[1]), mix);
          petals.push(petalTri(dir.clone().multiplyScalar(L * 0.06), dir.clone().multiplyScalar(L), v3(-Math.sin(a), 0, Math.cos(a)), L * 0.95, p.petal[0], tipCol));
        }
      }
      blossom.push(merge(petals).setNormals([0, 1, 0], { blend: 0.6 }).translate(at.x, at.y, at.z));
      const heart = fan(ring(D * 0.09, 5, D * 0.06), { centerY: D * 0.13, center: p.center, edge: tone(toColor(p.center).clone(), -0.03, 0, -0.1) });
      // solid collar so the blossom still reads when its cut-out petals are minified away
      const collar = fan(ring(D * 0.3, 6, D * 0.07), { centerY: D * 0.012, center: p.petal[0], edge: toColor(p.petal[0]).clone().lerp(toColor(p.petal[1]), 0.5) })
        .setNormals([0, 1, 0], { blend: 0.6 });
      pads.push(merge(heart, collar).translate(at.x, at.y, at.z));
    }
    // Recentre the cluster on the origin (footprint centre).
    const parts = [merge(pads).material({ ...GLOSSY, wind: 0 })];
    if (blossom.length) parts.push(merge(blossom).material({ ...PETAL, wind: 0 }));
    const m = merge(parts);
    const b = m.bounds();
    m.translate(-b.center.x, -b.min.y, -b.center.z);
    return m;
  },
});

// =================================================================== broadleaf

defineAsset('plant.broadleaf', {
  description: 'Low hosta-like plant: a rosette of big, glossy, folded leaves on arching stalks (~0.5 m).',
  radius: 0.35,
  params: {
    height: 0.5,
    leaves: [7, 9],
    colors: ['#143c22', '#2a7a2f', '#6cb843'], // base, mid, tip
    vein: '#c9ea8a', // midrib highlight
    margin: null, // e.g. '#eef0b0' for variegated (cream-edged) leaves
  },
  build(p, rng) {
    const H = p.height;
    const n = count(rng, p.leaves);
    const a0 = rng() * TAU;
    const ramp = colorRamp([[0, p.colors[0]], [0.4, p.colors[1]], [1, p.colors[2]]]);
    const parts = [];
    const nInner = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const inner = i < nInner;
      const a = a0 + (inner ? (i / nInner) * TAU + 0.6 : ((i - nInner) / (n - nInner)) * TAU) + rng.range(-0.3, 0.3);
      const out = v3(Math.cos(a), 0, Math.sin(a));
      const side = v3(-Math.sin(a), rng.range(-0.2, 0.2), Math.cos(a));
      const stalkH = H * (inner ? rng.range(0.42, 0.56) : rng.range(0.2, 0.34));
      const stalkOut = H * (inner ? rng.range(0.05, 0.12) : rng.range(0.14, 0.26));
      const s0 = out.clone().multiplyScalar(rng.range(0.01, 0.03));
      const s1 = out.clone().multiplyScalar(stalkOut).setY(stalkH);
      parts.push(ribbon([s0, s1], { width: 0.016, side, color: (t) => ramp(t * 0.4) }));
      // Blade: lifts off the stalk, arches out and hangs its tip.
      const L = H * (inner ? rng.range(0.62, 0.76) : rng.range(0.76, 0.95));
      const pts = arc(s1, polar(a, inner ? rng.range(0.6, 0.95) : rng.range(0.25, 0.5)), L, 4, { droop: rng.range(0.25, 0.38), curl: (t) => 0.5 + t * 1.2 });
      parts.push(broadBlade(pts, {
        width: L * rng.range(0.66, 0.8), ramp, vein: p.vein, margin: p.margin, side,
        tint: rng.range(-0.02, 0.02), lt: rng.range(-0.04, 0.04) + (inner ? 0.03 : 0),
      }));
    }
    const m = merge(parts);
    m.setNormals([0, 1, 0], { blend: 0.1 });
    return windOut(m, H * 1.3, 0.09, 1.4).material(GLOSSY);
  },
});


export { PolyMesh, Color };
