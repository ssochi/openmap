// More bedrock and stone sets: a 20-40 m bluff section, boulder clusters, pebble beds, sea stacks.
// Built from the same parts as rocks.js / rocks-strata.js (see rocks-sdf.js for the recipe).
import { Noise, TAU, lerp, smoothstep } from '../modeler/math.js';
import { merge } from '../modeler/index.js';
import { defineAsset } from './registry.js';
import { boulder, pebble } from './rocks.js';
import { assemble, cliffWall, grassLayer, massField, paintOf, polyButtress, talus, PARAMS } from './rocks-strata.js';
import { bakeRock, col, strataBeds } from './rocks-sdf.js';

defineAsset('rock.bluff', {
  description: 'Big cliff section (~34 m wide, 24 m high) facing +Z: tall buttresses and gullies, thick wavering beds, a stepped turf skyline and a fan of fallen blocks; the plain back is meant to be buried in a hillside. Its origin is at the foot of the face (place it where the slope begins). Overlap several (or scale them) for long escarpments.',
  radius: 15,
  params: { width: 34, height: 24, depth: 11, ...PARAMS, grassAmount: 0.35 },
  lod: { ratio: 0.36 },
  build(p, rng) {
    const W = p.width, H = p.height * rng.range(0.94, 1.06), D = p.depth, s = H / 11.5;
    const wall = cliffWall(rng, { W, H, D, s, columns: W / (2.2 * s), top: 0.26, terrace: 0.5, wave: 0.8, weld: 0.55, batter: [0.05, 0.16] });
    const paint = paintOf(rng, p, { size: 2 * s, height: H, beds: wall.beds, waver: wall.waver });
    const m = bakeRock(wall.field, {
      bounds: [[-W * 0.55, -3, -D * 0.52], [W * 0.55, H * 1.08 + 0.5, D * 0.85]], voxel: 0.25 * s, mode: 'sharp', tris: 2600, paint,
      turf: grassLayer(rng, wall.field, p, { height: H, thickness: 0.2 * s, hang: 0.75 * s, root: 0.42 * s, f: 0.55 / s, ledges: 0.42 }),
    });
    const spots = [];
    const fan = rng.range(-0.3, 0.3) * W;
    for (let i = 0, k = rng.int(5, 7); i < k; i++) spots.push({ x: fan + rng.gauss() * W * 0.13, z: D * rng.range(0.42, 0.7), r: s * rng.range(0.3, 0.85) * (i ? 1 : 1.3), tris: 52 });
    // The origin lies just behind the foot of the face, so placing it on the foot line of a slope works.
    return assemble([m, ...talus(rng, spots, paint)], false).translate(0, 0, -D * 0.28);
  },
});

defineAsset('rock.seastack', {
  description: 'Sea stack (~13 m high): a leaning tower of thick beds on a wave-cut foot with a dark wet skirt, a lower companion and a turf cap; stands in shallow water (reaches 1.5 m below y = 0).',
  radius: 3.6,
  params: { height: 13, width: 6, ...PARAMS, wet: '#4b4a45', grassAmount: 0.35 },
  build(p, rng) {
    const H = p.height * rng.range(0.9, 1.1), W = p.width * rng.range(0.92, 1.08), s = W / 5;
    const a = rng() * TAU, ca = Math.cos(a), sa = Math.sin(a);
    const parts = [
      polyButtress(rng, { a: W * 0.4, c: W * 0.32, top: H * 0.95, sides: 7, batter: [0.02, 0.09], tilt: 0.12 }),
      polyButtress(rng, { x: ca * W * 0.36, z: sa * W * 0.36, a: W * 0.26, c: W * 0.24, top: H * rng.range(0.42, 0.62), sides: 6, batter: [0.03, 0.12], tilt: 0.3 }),
      polyButtress(rng, { x: -ca * W * 0.3 + sa * W * 0.2, z: -sa * W * 0.3 - ca * W * 0.2, a: W * 0.24, c: W * 0.24, top: H * rng.range(0.16, 0.36), sides: 6, batter: [0.05, 0.2], tilt: 0.3 }),
    ];
    const beds = strataBeds(rng, { y0: -1.5, y1: H * 0.93, beds: H / (1.9 * s), ledge: 0.4 * s, recess: 0.24 * s, blend: 0.2 * s });
    const grooves = [];
    for (let i = 0; i < 4; i++) { const g = a + 0.8 + i * 1.6 + rng.range(-0.4, 0.4); grooves.push({ x: 0, z: 0, dx: Math.cos(g), dz: Math.sin(g), w: rng.range(0.4, 0.7) * s, deep: rng.range(0.3, 0.55) * s, y1: H * 0.6 }); }
    const lean = [rng.range(-0.07, 0.07), rng.range(-0.07, 0.07)];
    const mass = massField(rng, {
      parts, beds, grooves, dip: [rng.range(-0.2, 0.2), rng.range(-0.2, 0.2)], wave: 0.35 * s, scale: 1.2 * s, k: 0.2 * s, join: 0.3 * s, rough: 0.16 * s,
      // Wave-cut notch just above the water line, spreading foot below it.
      shape: (y) => W * (0.075 * Math.exp(-(((y - 0.9 * s) / (0.65 * s)) ** 2)) - 0.07 * smoothstep(0.2 * s, -1, y)),
    });
    const field = (x, y, z) => mass.field(x - y * lean[0], y, z - y * lean[1]);
    const paint = paintOf(rng, p, { size: 1.6 * s, height: H, beds, waver: mass.waver });
    const R = W * 0.95 + H * 0.04;
    const m = bakeRock(field, {
      bounds: [[-R, -1.5, -R], [R, H * 1.06 + 0.4, R]], voxel: 0.24 * s, mode: 'sharp', tris: 1350, paint,
      turf: grassLayer(rng, field, p, { height: H, thickness: 0.2 * s, hang: 0.8 * s, root: 0.36 * s, f: 0.7 / s, ledges: 0.2 }),
    });
    // Wet, weedy stone around the water line.
    const nz = new Noise(rng.int(1, 1e6)), wet = col(p.wet);
    m.colorBy((q, v) => {
      const k = smoothstep(1.25 * s, 0.7 * s, q.y + nz.noise3(q.x * 0.6, 0, q.z * 0.6) * 0.5 * s);
      return v.col.clone().lerp(wet, k * 0.62);
    });
    return assemble([m]);
  },
});

defineAsset('rock.cluster', {
  description: 'Boulder group (~5 m across): two or three big boulders leaning together with smaller stones tucked around them; a ready-made focal point for slopes, shores and clearings.',
  radius: 2.5,
  params: { size: 1.5, base: '#6f6a60', top: '#b9b2a2', lichen: '#8b9a5a', lichenAmount: 0.35 },
  build(p, rng) {
    const drift = rng.range(-1, 1), a = rng() * TAU, s = p.size;
    const paint = { base: p.base, top: p.top, tint: p.lichen, tintAmount: p.lichenAmount, drift };
    const lead = rng.range(1.0, 1.15), n = rng.int(2, 3);
    const parts = [boulder(rng, s * lead, { style: rng.pick(['tall', 'block', 'lump']), tris: 330, cells: 13, chips: 1, paint })];
    for (let i = 1; i < n; i++) {
      const t = a + (i - 1) * rng.range(1.7, 2.5), r = s * rng.range(0.58, 0.8), d = s * lead * 0.66 + r * 0.62;
      parts.push(boulder(rng, r, { style: rng.pick(['low', 'block', 'wedge']), tris: i === 1 ? 210 : 150, cells: 11, chips: i === 1 ? 1 : 0, paint }).translate(Math.cos(t) * d, 0, Math.sin(t) * d));
    }
    for (let i = 0, k = rng.int(3, 5); i < k; i++) {
      const t = a + rng.range(-1, 3.4), d = s * rng.range(1.15, 1.9);
      parts.push(pebble(rng, s * rng.range(0.13, 0.3), { tris: 38, paint }).translate(Math.cos(t) * d, 0, Math.sin(t) * d));
    }
    return assemble(parts);
  },
});

defineAsset('rock.pebbles', {
  description: 'Bed of 6-9 rounded pebbles (~1 m across), sizes falling off outwards; for shores, stream banks and path edges. Casts no shadow.',
  radius: 0.5,
  params: { radius: 0.5, size: 0.11, count: 7, base: '#77746c', top: '#bcb7aa' },
  build(p, rng) {
    const n = Math.max(2, Math.round(p.count + rng.range(-1.4, 1.4)));
    const parts = [], placed = [];
    const a0 = rng() * TAU, squash = rng.range(0.6, 0.9);
    for (let i = 0; i < n; i++) {
      const r = p.size * lerp(1.15, 0.45, i / n) * rng.range(0.85, 1.15);
      let x = 0, z = 0;
      for (let k = 0; k < 8; k++) {
        const t = a0 + rng() * TAU, d = p.radius * Math.sqrt(rng()) * lerp(0.45, 1, i / n);
        x = Math.cos(t) * d; z = Math.sin(t) * d * squash;
        if (placed.every((q) => Math.hypot(q.x - x, q.z - z) > (q.r + r) * 0.8)) break;
      }
      placed.push({ x, z, r });
      parts.push(boulder(rng, r, {
        half: [1, rng.range(0.45, 0.62), rng.range(0.7, 0.9)], lobes: 0, cuts: 2, bevel: 0.3, rough: 0.1, bury: 0.2, lean: 0.12, cells: 3.6, tris: Math.min(26, Math.floor(196 / n)), crease: 80,
        paint: { base: p.base, top: p.top, drift: rng.range(-1.6, 1.6), ao: 0.4, edge: 0.3 },
      }).translate(x, 0, z));
    }
    return merge(parts).material({ color: '#ffffff', softness: 0.12, castShadow: false });
  },
});
