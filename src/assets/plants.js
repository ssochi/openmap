// Small vegetation: ferns, grass, reeds, mushrooms, lily pads, broad leaves (bushes: plants-bush.js,
// flowers: plants-flowers.js, more: plants-extra.js).
// Every generator returns a PolyMesh standing on y = 0, centred on the origin. These are scattered by the
// thousands (GPU instancing): thin parts are single ribbons, round parts coarse lathes with smooth shading,
// everything is vertex-coloured geometry in one material (one draw), and a level of 8-24 triangles takes
// over at about 30 m (farLevel: the build function gets the level as its third argument).
import { PolyMesh, Vert, lathe, merge } from '../modeler/index.js';
import { TAU, clamp, color as toColor, colorRamp, lerp } from '../modeler/math.js';
import { defineAsset } from './registry.js';
import {
  GREEN, GLOSSY, arc, blade, broadBlade, count, fan, frond, place, polar, ribbon, ring, tone, v3, vary, windOut, windUp,
} from './plants-kit.js';
import { eyeDome, farLevel, petals } from './plants-flowers.js';
import './plants-bush.js';
import './plants-extra.js';

// =================================================================== ferns, grass, reeds

defineAsset('fern', {
  description: 'Rosette of arching fern fronds: paired leaflets tapering to the tip, fresh upright shoots in the middle (~0.6 m).',
  radius: 0.45,
  params: {
    height: 0.62, // the seed varies it by about a fifth
    fronds: [7, 7],
    colors: ['#417f48', '#72ac4e', '#b5d66c'], // base, mid, tips
  },
  ...farLevel((p, rng, level) => {
    const H = p.height * rng.range(0.82, 1.2), n = count(rng, p.fronds), young = 2, a0 = rng() * TAU, fronds = [];
    const ramp = colorRamp([[0, p.colors[0]], [0.5, p.colors[1]], [1, p.colors[2]]]);
    for (let i = 0; i < n; i++) {
      const inner = i < young;
      const a = a0 + (inner ? i * 2.4 + 1 : ((i - young) / (n - young)) * TAU) + rng.range(-0.25, 0.25);
      const L = H * (inner ? rng.range(1.0, 1.25) : rng.range(1.3, 1.7));
      const tint = rng.range(-1, 1), side = v3(-Math.sin(a), rng.range(-0.2, 0.2), Math.cos(a));
      const color = (u, tip) => tone(ramp(clamp(u * 0.72 + tip * 0.24 + (inner ? 0.18 : 0))), tint * 0.012, 0, tint * 0.025);
      const pts = arc(v3(Math.cos(a) * 0.025, 0.01, Math.sin(a) * 0.025), polar(a, inner ? rng.range(1.15, 1.35) : rng.range(0.9, 1.15)), L, 5,
        { droop: inner ? 0.2 : rng.range(0.34, 0.42), curl: (t) => 0.35 + t * 1.4 });
      if (level) fronds.push(ribbon([pts[0], pts[2], pts[5]], { width: (t) => (t > 0.2 && t < 0.8 ? L * 0.26 : 0), side, color: (t) => ramp(0.35 + t * 0.5) }));
      else fronds.push(frond(pts, { pairs: 9, width: L * (inner ? 0.17 : 0.22), side, color }));
    }
    const m = merge(fronds).setNormals([0, 1, 0], { blend: 0.35 });
    // Normals also fan out from the heart: the sunny side lights up, the far side stays in (tinted) shade.
    m.spherizeNormals({ center: [0, H * 0.05, 0], blend: 0.45 });
    return windOut(m, H * 1.6, 0.13, 1.5).material(GREEN);
  }),
});

defineAsset('grass.tuft', {
  description: 'Clump of tall wild grass: arching blades fading to straw at the tips, with nodding seed plumes (~0.85 m).',
  radius: 0.22,
  params: {
    height: 0.85, // the seed varies it by about a fifth
    blades: [22, 26],
    colors: ['#4c7746', '#86a95a', '#cbcf8e'], // base, mid, tips
    seedHeads: [2, 3],
    seedColor: '#dccb98', // seed heads (not called 'seed': that name is reserved for the build seed)
  },
  ...farLevel((p, rng, level) => {
    const H = p.height * rng.range(0.82, 1.2), n = count(rng, p.blades), a0 = rng() * TAU, straw = toColor(p.seedColor);
    const ramp0 = colorRamp([[0, p.colors[0]], [0.45, p.colors[1]], [1, p.colors[2]]]);
    const parts = [], shown = level ? 5 : n;
    for (let i = 0; i < n; i++) {
      const a = a0 + i * 2.4 + rng.range(-0.3, 0.3); // golden-angle spread
      const outer = i % 3 === 0, dry = rng.chance(0.25) ? rng.range(0.35, 0.7) : 0;
      const o = {
        length: H * (outer ? rng.range(0.6, 0.85) : rng.range(0.65, 1.0)),
        lean: outer ? rng.range(0.4, 0.75) : rng.range(0.05, 0.36), bend: outer ? rng.range(1.1, 1.7) : rng.range(0.5, 1.2),
        width: rng.range(0.026, 0.04) * (level ? 3 : 1), steps: level ? 2 : i % 2 ? 2 : 3, r0: rng.range(0, 0.04), ramp: (t) => ramp0(t).lerp(straw, dry * t),
      };
      const b = blade(rng, a, o);
      if (i < shown) parts.push(b);
    }
    // Seed plumes on thin stalks that overtop the blades and nod over.
    const heads = count(rng, p.seedHeads);
    const plume = colorRamp([[0, tone(straw.clone(), 0, 0, -0.12)], [0.5, straw], [1, tone(straw.clone(), 0, -0.03, 0.06)]]);
    for (let i = 0; i < heads; i++) {
      const a = rng() * TAU, lean = rng.range(0.05, 0.25), h = H * rng.range(1.0, 1.22);
      const pts = arc(v3(0, 0, 0), v3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean)), h, 6, { droop: 0.16, curl: (t) => t * t * 3 });
      const side = polar(rng() * TAU);
      if (!level) parts.push(ribbon([pts[0], pts[2], pts[4]], { width: 0.006, side, color: (t) => toColor(p.colors[1]).clone().lerp(straw, t) }));
      parts.push(ribbon(level ? [pts[3], pts[5], pts[6]] : pts.slice(3), { width: (t) => (t < 0.01 || t > 0.99 ? 0 : 0.03 * (level ? 1.5 : 1.15 - t * 0.5)), side, color: (t) => plume(t) }));
    }
    return windOut(merge(parts).setNormals([0, 1, 0], { blend: 0.7 }).material(GREEN), H * 1.1, 0.17, 1.6);
  }),
});

defineAsset('reed.cattail', {
  description: 'Lakeside reeds: long arching strap leaves around velvety brown cattail spikes (~1.7 m).',
  radius: 0.25,
  params: {
    height: 1.7, // the seed varies it by about a seventh
    leaves: [7, 9],
    stems: [2, 3],
    colors: ['#48724a', '#7fa45c', '#c3cb8a'], // base, mid, tips
    head: ['#5a4030', '#a07a56'],
  },
  ...farLevel((p, rng, level) => {
    const H = p.height * rng.range(0.86, 1.14), n = count(rng, p.leaves), a0 = rng() * TAU;
    const ramp = colorRamp([[0, p.colors[0]], [0.5, p.colors[1]], [1, p.colors[2]]]);
    const leaves = [], spikes = [];
    for (let i = 0; i < n; i++) {
      const a = a0 + i * 2.4 + rng.range(-0.3, 0.3), flop = rng.chance(0.35);
      const b = blade(rng, a, {
        length: H * rng.range(0.55, 0.95), lean: rng.range(0.04, 0.3), bend: flop ? rng.range(1.2, 2.0) : rng.range(0.2, 0.6),
        width: rng.range(0.032, 0.048) * (level ? 1.8 : 1), steps: level ? 2 : flop ? 4 : 3, r0: rng.range(0.01, 0.07), ramp,
      });
      if (!level || i < 4) leaves.push(b);
    }
    const k = count(rng, p.stems), warm = colorRamp([[0, p.head[0]], [1, p.head[1]]]);
    for (let i = 0; i < k; i++) {
      const a = a0 + rng.range(0, TAU), lean = rng.range(0.02, 0.12), h = H * (i === 0 ? 1 : rng.range(0.74, 0.94));
      const dir = v3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean)), r0 = rng.range(0, 0.05);
      const base = v3(Math.cos(a) * r0, 0, Math.sin(a) * r0), hh = H * rng.range(0.1, 0.135), hr = 0.024 * rng.range(0.9, 1.15), spin = rng() * TAU;
      const headAt = base.clone().addScaledVector(dir, h - hh * 1.6), top = base.clone().addScaledVector(dir, h);
      if (level) {
        leaves.push(ribbon([base, headAt], { width: (t) => (t < 0.5 ? 0.03 : 0), side: polar(spin), color: (t) => ramp(0.2 + t * 0.4) }));
        spikes.push(ribbon([headAt, headAt.clone().addScaledVector(dir, hh)], { width: hr * 2.2, side: polar(spin), color: () => warm(0.5) }));
        continue;
      }
      leaves.push(ribbon([base, headAt], { width: 0.012, side: polar(spin), color: (t) => ramp(t * 0.6) }));
      // Sausage-shaped seed head with rounded shoulders under a thin dry tip.
      const head = lathe([[0, 0], [hr, hh * 0.12], [hr * 0.96, hh * 0.86], [0, hh]], { segments: 5 }).shadeSmooth()
        .colorBy((q) => warm(clamp(0.45 + (q.y / hh - 0.5) * 0.7)));
      spikes.push(place(head, headAt, dir, spin));
      spikes.push(ribbon([headAt.clone().addScaledVector(dir, hh * 0.95), top], { width: (t) => (t > 0.5 ? 0 : 0.009), side: polar(spin), color: (t) => ramp(0.6 + t * 0.4) }));
    }
    const m = merge(merge(leaves).setNormals([0, 1, 0], { blend: 0.5 }), merge(spikes).setNormals([0, 1, 0], { blend: 0.25 }));
    return windUp(m.material(GREEN), H, 0.15, 1.8);
  }),
});

// =================================================================== mushrooms

const CAPS = { // cap profiles from the rim up to the crown: [radius, height]
  dome: [[1, 0.06], [0.9, 0.48], [0.56, 0.86], [0, 1]],
  flat: [[1, 0.16], [0.86, 0.56], [0.48, 0.84], [0, 0.92]],
  cone: [[1, 0.0], [0.66, 0.42], [0.28, 0.86], [0, 1.05]],
  bell: [[1, 0], [0.87, 0.42], [0.55, 0.84], [0, 1]],
};

/**
 * One mushroom: a stem (optionally with a bulbous foot), a rounded cap and its gill underside. The cap is
 * shaded with the normals of the smooth profile, so few segments still look round.
 * rings: 2 (rim + shoulder) | 3 (also the crown ring and a rim curling under).
 */
function mushroom({ h, R, stemR, capH, segs, stemSegs = 4, shape = 'dome', rings = 3, capColors, under, stemColor, bulb = false }) {
  const capY = h - capH, prof = CAPS[shape], full = rings >= 3;
  const foot = tone(toColor(stemColor).clone(), 0, 0, -0.14);
  const stemM = lathe(bulb ? [[stemR * 1.75, 0], [stemR * 1.2, h * 0.2], [stemR * 0.85, capY + capH * 0.3]] : [[stemR * 1.3, 0], [stemR * 0.85, capY + capH * 0.3]], { segments: stemSegs })
    .shadeSmooth().colorBy((q) => foot.clone().lerp(toColor(stemColor), clamp(q.y / Math.max(capY * 0.7, 1e-3))));
  const at = ([r, y]) => [r * R, capY + y * capH];
  const top = (full ? prof : [prof[0], prof[1], prof[3]]).map(at);
  if (full) top.unshift([R * 0.92, capY - capH * 0.03]); // the rim curls under
  const ramp = colorRamp([[0, capColors[0]], [0.3, capColors[0]], [1, capColors[1]]]);
  const cap = lathe(top, { segments: segs }).shadeSmooth().colorBy((q) => ramp(clamp((q.y - capY) / capH)));
  const lift = capY + capH * (shape === 'flat' ? -0.9 : -0.1);
  for (const v of cap.verts()) v.n = v3(v.p.x / R, Math.max(0.12, (v.p.y - lift) / (R * 1.1)), v.p.z / R).normalize();
  const rim = top[0];
  const gills = lathe([[0, capY + capH * 0.2], [rim[0] * 0.99, rim[1] + 0.0004]], { segments: segs }).shadeSmooth()
    .colorBy((q) => tone(toColor(under).clone(), 0, 0, Math.hypot(q.x, q.z) > R * 0.5 ? 0 : -0.16));
  /** Point and outward normal on the cap at u (0 = crown .. 1 = rim), azimuth a. */
  const onCap = (u, a) => {
    const f = clamp(1 - u) * (prof.length - 1), i = Math.min(prof.length - 2, Math.floor(f)), t = f - i;
    const r = lerp(prof[i][0], prof[i + 1][0], t) * R, y = capY + lerp(prof[i][1], prof[i + 1][1], t) * capH;
    const dr = (prof[i + 1][0] - prof[i][0]) * R, dy = (prof[i + 1][1] - prof[i][1]) * capH;
    return { p: v3(Math.cos(a) * r, y, Math.sin(a) * r), n: v3(Math.cos(a) * dy, -dr, Math.sin(a) * dy).normalize() };
  };
  return { mesh: merge(stemM, cap, gills), capY, onCap };
}

/** Far stand-in of a mushroom: a five-sided cap on one stem triangle. */
function farMushroom({ h, R, capH, stemR, capColors, stemColor }) {
  const c = toColor(capColors[0]).clone().lerp(toColor(capColors[1]), 0.5);
  return merge(
    eyeDome(R, capH, 5, tone(c.clone(), 0, 0, 0.05), c).translate(0, h - capH, 0).setNormals([0, 1, 0], { blend: 0.4 }),
    ribbon([v3(0, 0, 0), v3(0, h - capH * 0.6, 0)], { width: (t) => (t < 0.5 ? stemR * 4 : 0), side: v3(1, 0, 0.4), color: () => stemColor }),
  );
}

/** Lean a mushroom away from the cluster centre and move it out to distance d at azimuth a. */
function settle(mesh, a, lean, d) {
  mesh.rotate([-Math.sin(a), 0, Math.cos(a)], -lean);
  return mesh.translate(Math.cos(a) * d, 0, Math.sin(a) * d);
}

/** Finish a mushroom cluster: on the ground, centred on its footprint. */
function cluster(parts, mat) {
  const m = merge(parts).toGround().material(mat), b = m.bounds();
  return m.translate(-b.center.x, 0, -b.center.z);
}

const CAP = { rim: 0.8, soft: true, detail: 'none', wind: 0 };

defineAsset('mushroom.red', {
  description: 'Plump toadstool with a rounded red cap, pale warts and a bulbous foot, a youngster or two at its side.',
  radius: 0.15,
  params: {
    size: 0.24, // height of the largest toadstool
    cap: ['#ac3329', '#d95a3e'], // rim -> crown
    spots: '#fbf3e2',
    stem: '#f3ead6',
    gills: '#e6dac0',
    count: [1, 2], // small ones beside the main one
  },
  ...farLevel((p, rng, level) => {
    const parts = [], extra = count(rng, p.count), a0 = rng() * TAU;
    for (let i = 0; i <= extra; i++) {
      const big = i === 0, s = p.size * (big ? rng.range(0.82, 1.18) : rng.range(0.34, 0.58));
      const a = a0 + i * rng.range(2, 2.6), R = s * (big ? rng.range(0.48, 0.58) : rng.range(0.36, 0.44));
      const o = {
        h: s, R, stemR: s * (big ? 0.12 : 0.14), capH: s * (big ? rng.range(0.38, 0.46) : rng.range(0.46, 0.56)), // youngsters are still button-shaped
        segs: big ? 9 - extra : 7 - i, stemSegs: big ? 4 : 3, rings: big ? 3 : 2, shape: big ? 'dome' : 'bell',
        capColors: p.cap.map((c) => vary(c, rng, 0.008, 0.02, 0.025)), under: p.gills, stemColor: p.stem, bulb: big,
      };
      const lean = big ? rng.range(0, 0.1) : rng.range(0.12, 0.3), d = big ? 0 : (p.size * 0.42 + s * 0.3) * rng.range(0.85, 1);
      const m = level ? null : mushroom(o), warts = [];
      // Warts hugging the cap: one near the crown, the others in a loose ring.
      for (let k = 0; k < (big ? 5 : 2 - i); k++) {
        const sa = (k / 4) * TAU + rng.range(-0.35, 0.35), u = k === 0 ? 0.12 : rng.range(0.4, 0.74), r = R * rng.range(0.09, 0.15), spin = rng() * TAU;
        if (level) continue;
        const at = m.onCap(u, sa);
        warts.push(place(fan(ring(r, 4, 0, spin), { centerY: r * 0.35, center: p.spots, edge: p.spots }), at.p.addScaledVector(at.n, 0.001), at.n, 0));
      }
      parts.push(settle(level ? farMushroom(o) : merge(m.mesh, ...warts), a, lean, d));
    }
    return cluster(parts, CAP);
  }),
});

defineAsset('mushroom.brown', {
  description: 'Huddle of small brown woodland mushrooms of one species with smooth rounded caps, tilting every which way.',
  radius: 0.12,
  params: {
    size: 0.15, // height of the largest one
    cap: ['#85604a', '#cda47a'], // rim -> crown
    stem: '#ece0c9',
    gills: '#d6c4a6',
    count: [3, 4],
  },
  ...farLevel((p, rng, level) => {
    const parts = [], n = count(rng, p.count), a0 = rng() * TAU, shapes = ['dome', 'cone', 'flat', 'bell'], shape0 = rng.pick(shapes);
    for (let i = 0; i < n; i++) {
      const s = p.size * (i === 0 ? rng.range(0.85, 1.15) : rng.range(0.42, 0.85)), a = a0 + (i / n) * TAU + rng.range(-0.4, 0.4);
      const d = i === 0 ? 0 : p.size * rng.range(0.4, 0.66), shape = rng.chance(0.85) ? shape0 : rng.pick(shapes); // mostly one species
      const slim = shape === 'cone' || shape === 'bell';
      const o = {
        h: s, R: s * (slim ? rng.range(0.3, 0.38) : rng.range(0.38, 0.5)), stemR: s * 0.08, capH: s * (slim ? rng.range(0.42, 0.52) : rng.range(0.28, 0.38)),
        segs: i === 0 ? 8 : i === 1 ? 6 : 5, stemSegs: 3, shape, rings: i === 0 ? 3 : 2,
        capColors: [vary(p.cap[0], rng, 0.01, 0.03, 0.035), vary(p.cap[1], rng, 0.01, 0.03, 0.035)], under: p.gills, stemColor: p.stem,
      };
      parts.push(settle((level ? farMushroom(o) : mushroom(o).mesh).rotateY(rng() * TAU), a, i === 0 ? rng.range(0, 0.12) : rng.range(0.12, 0.4), d));
    }
    return cluster(parts, CAP);
  }),
});

defineAsset('mushroom.glow', {
  description: 'Cluster of slender bell-capped mushrooms that glow and softly pulse in the dark (night accent, ~0.25 m).',
  radius: 0.14,
  params: {
    size: 0.25, // height of the tallest one
    cap: ['#6f9aa6', '#c3dcd8'], // rim -> crown (daylight colours)
    stem: '#c6dcd4',
    gills: '#b9e6dc',
    glow: '#25c8c0',
    glowIntensity: 0.2, // 0 = an ordinary pale mushroom
    count: [3, 4],
  },
  ...farLevel((p, rng, level) => {
    const parts = [], n = count(rng, p.count), a0 = rng() * TAU;
    for (let i = 0; i < n; i++) {
      const s = p.size * (i === 0 ? rng.range(0.85, 1.15) : rng.range(0.4, 0.9)), a = a0 + i * 2.4 + rng.range(-0.3, 0.3), d = i === 0 ? 0 : p.size * rng.range(0.22, 0.52);
      const o = {
        h: s, R: s * rng.range(0.2, 0.27), stemR: s * 0.036, capH: s * rng.range(0.26, 0.34), segs: i === 0 ? 8 : i === 1 ? 6 : 5, stemSegs: 3, shape: 'bell', rings: i === 0 ? 3 : 2,
        capColors: [vary(p.cap[0], rng, 0.01, 0.03, 0.03), vary(p.cap[1], rng, 0.01, 0.03, 0.03)], under: p.gills, stemColor: p.stem,
      };
      parts.push(settle(level ? farMushroom(o) : mushroom(o).mesh, a, i === 0 ? rng.range(0, 0.1) : rng.range(0.1, 0.38), d));
    }
    const mat = { rim: 0.9, detail: 'none', wind: 0, soft: true, translucency: 0.6 };
    if (p.glowIntensity > 0) Object.assign(mat, { emissive: p.glow, emissiveIntensity: p.glowIntensity, pulse: { amount: 0.4, speed: 1.6 } });
    return cluster(parts, mat);
  }),
});

// =================================================================== water

defineAsset('lily.pad', {
  description: 'A few floating lily pads (round, notched, veined) with an optional many-petalled water lily; lies on y = 0.',
  radius: 0.5,
  params: {
    pads: [3, 5],
    size: 0.32, // radius of the largest pad
    colors: ['#4a7f5a', '#8cb972'], // centre -> rim
    rim: '#b07f66', // thin reddish edge tint
    flower: 0.7, // chance of a blossom
    petal: ['#fffaf6', '#f3a9c4'], // base -> tip
    center: '#f2cf62',
  },
  ...farLevel((p, rng, level) => {
    const pads = [], n = count(rng, p.pads), placed = [];
    for (let i = 0; i < n; i++) {
      const R = p.size * (i === 0 ? rng.range(0.88, 1.08) : rng.range(0.42, 0.85));
      let pos = v3(0, 0, 0);
      for (let tries = 0; tries < 30 && i > 0; tries++) {
        pos = polar(rng() * TAU).multiplyScalar(rng.range(0.6, 1.5) * p.size);
        if (placed.every((o) => o.pos.distanceTo(pos) > (o.R + R) * 0.92)) break;
      }
      placed.push({ pos, R });
      const notch = rng.range(0.12, 0.22), k = level ? 4 : 12, tint = rng.range(-1, 1), yaw = rng() * TAU, up = rng.range(0.008, 0.02);
      const base = tone(toColor(p.colors[0]).clone(), tint * 0.015, 0, tint * 0.025), edge = tone(toColor(p.colors[1]).clone(), tint * 0.015, 0, tint * 0.025);
      const lip = edge.clone().lerp(toColor(p.rim), 0.22);
      const pad = new PolyMesh(), c = new Vert(v3(0, 0.003, 0));
      c.col = edge.clone().lerp(base, 0.35); // pale where the stalk joins
      c.n = v3(0, 1, 0);
      const rimV = Array.from({ length: k + 1 }, (_, j) => {
        const a = -(notch + (j / k) * (TAU - 2 * notch)), vein = j % 2 === 0, dir = polar(a);
        const v = new Vert(dir.clone().multiplyScalar(R * (1 + 0.025 * Math.sin(a * 3 + i * 2))).setY(up * (0.6 + 0.4 * Math.sin(a * 2 + i))));
        v.col = level ? edge.clone().lerp(base, 0.3) : vein ? lip.clone() : edge.clone().lerp(base, 0.45); // veins run to every other rim vertex
        v.n = v3(-dir.x * 0.3, 1, -dir.z * 0.3).normalize(); // a shallow dish
        return v;
      });
      for (let j = 0; j < k; j++) pad.addFace([c, rimV[j + 1], rimV[j]], { smooth: true });
      pads.push(pad.rotateY(yaw).translate(pos.x, i * 0.002, pos.z));
    }
    if (rng() < p.flower) {
      const host = placed[0], a = rng() * TAU, at = host.pos.clone().add(polar(a).multiplyScalar(host.R * 1.12)).setY(0.012), D = p.size * rng.range(0.62, 0.8);
      const c0 = toColor(p.petal[0]), c1 = toColor(p.petal[1]), r = D * 0.5, spin = rng() * TAU;
      const m = level
        ? eyeDome(r * 0.9, r * 0.55, 4, c0, c0.clone().lerp(c1, 0.3))
        : merge(...[[8, 1, [0.1, 0.55], 0.62], [6, 0.8, [0.6, 1.1], 0.4], [4, 0.58, [1.0, 1.45], 0.2]].map(([k, len, phi, mix], i) => petals(k, {
          r: r * len, phi, spin: spin + i * 0.4, rows: [[0.05, 0], [0.55, 0.27], [1, 0]], color: (u) => c0.clone().lerp(c1, u > 0.9 ? mix : u * 0.15) })),
        eyeDome(r * 0.2, r * 0.3, 4, p.center, tone(toColor(p.center).clone(), -0.02, 0, -0.1)).translate(0, r * 0.05, 0));
      pads.push(m.setNormals([0, 1, 0], { blend: 0.6 }).translate(at.x, at.y, at.z));
    }
    // Recentre the cluster on the origin (footprint centre).
    const m = merge(pads).material({ ...GLOSSY, wind: 0, translucency: 0.6 }), b = m.bounds();
    return m.translate(-b.center.x, -b.min.y, -b.center.z);
  }),
});

// =================================================================== broadleaf

defineAsset('plant.broadleaf', {
  description: 'Low hosta-like plant: a rosette of broad, folded, softly veined leaves on arching stalks (~0.45 m).',
  radius: 0.35,
  params: {
    height: 0.46, // the seed varies it by about a fifth
    leaves: [8, 9],
    colors: ['#4c7d56', '#70a35a', '#aece7b'], // base, mid, tip
    vein: '#c3dc9c', // midrib highlight
    margin: null, // e.g. '#eef0b0' for variegated (cream-edged) leaves
  },
  ...farLevel((p, rng, level) => {
    const H = p.height * rng.range(0.82, 1.2), n = count(rng, p.leaves), a0 = rng() * TAU, parts = [], nInner = Math.ceil(n / 3);
    const ramp = colorRamp([[0, p.colors[0]], [0.4, p.colors[1]], [1, p.colors[2]]]);
    for (let i = 0; i < n; i++) {
      const inner = i < nInner;
      const a = a0 + (inner ? (i / nInner) * TAU + 0.6 : ((i - nInner) / (n - nInner)) * TAU) + rng.range(-0.3, 0.3);
      const out = polar(a), side = v3(-Math.sin(a), rng.range(-0.2, 0.2), Math.cos(a));
      const stalkH = H * (inner ? rng.range(0.42, 0.6) : rng.range(0.18, 0.34)), stalkOut = H * (inner ? rng.range(0.05, 0.12) : rng.range(0.14, 0.26));
      const s0 = out.clone().multiplyScalar(rng.range(0.01, 0.03)), s1 = out.clone().multiplyScalar(stalkOut).setY(stalkH);
      const L = H * (inner ? rng.range(0.6, 0.78) : rng.range(0.76, 0.98)), e = inner ? rng.range(0.6, 0.95) : rng.range(0.25, 0.55), droop = rng.range(0.26, 0.4);
      const W = L * rng.range(0.6, 0.74), tint = rng.range(-1, 1);
      if (level) {
        if (i < 7) parts.push(ribbon([s0, s1.clone().addScaledVector(polar(a, e), L * 0.4), s1.clone().addScaledVector(polar(a, e - 0.6), L * 0.9)], { width: (t) => (t > 0.1 && t < 0.9 ? W * 0.9 : 0), side, color: (t) => ramp(0.2 + t * 0.6) }));
        continue;
      }
      parts.push(ribbon([s0, s1], { width: (t) => (t < 0.5 ? 0 : 0.02), side, color: (t) => ramp(t * 0.4) }));
      // Blade: lifts off the stalk, arches out and hangs its tip.
      const pts = arc(s1, polar(a, e), L, 4, { droop, curl: (t) => 0.5 + t * 1.2 });
      parts.push(broadBlade(pts, { width: W, ramp, vein: p.vein, margin: p.margin, side, tint: tint * 0.012, lt: tint * 0.025 + (inner ? 0.02 : 0) }));
    }
    const m = merge(parts).setNormals([0, 1, 0], { blend: 0.45 });
    return windOut(m, H * 1.3, 0.09, 1.4).material(GLOSSY);
  }),
});
