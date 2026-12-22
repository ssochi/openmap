// Rocks: weathered boulders, mossy boulders, pebbles, slabs, spires and scree. Cliffs, plateaus,
// pillars and arches live in rocks-strata.js, logs and stumps in rocks-wood.js (both imported below
// so that importing rocks.js registers every built-in rock).
//
// Every generator returns a PolyMesh standing on y = 0 at the origin; stones reach a little below 0
// so they sit in uneven ground without gaps. See rocks-sdf.js for the recipe.
import { Noise, TAU, clamp, lerp, smoothstep } from '../modeler/math.js';
import { merge } from '../modeler/index.js';
import { defineAsset } from './registry.js';
import { bakeRock, boulderField, col, smax, smin, strataBeds, turfField } from './rocks-sdf.js';
import './rocks-strata.js';
import './rocks-wood.js';

const MOSS = { color: '#ffffff', detail: 'painterly', soft: true, rim: 0.6 };

/** Boulder silhouettes: [radii relative to the size, options]. */
const STYLES = {
  lump: (r) => ({ half: [1, r.range(0.66, 0.8), r.range(0.78, 0.95)], lobes: 2, cuts: 6 }),
  block: (r) => ({ half: [1, r.range(0.62, 0.78), r.range(0.7, 0.85)], lobes: 1, cuts: 7, depth: [0.55, 0.72], flat: 0.85, bevel: 0.09 }),
  low: (r) => ({ half: [1.1, r.range(0.46, 0.56), r.range(0.75, 0.95)], lobes: 2, cuts: 6, flat: 0.7 }),
  tall: (r) => ({ half: [0.78, r.range(0.95, 1.15), r.range(0.66, 0.8)], lobes: 2, cuts: 6, flat: 0.2, lean: 0.3, depth: [0.58, 0.8] }),
  wedge: (r) => ({ half: [1.05, r.range(0.7, 0.85), r.range(0.72, 0.85)], lobes: 1, cuts: 6, flat: 0, lean: 0.3, depth: [0.58, 0.82] }),
};

/** A painted boulder of about `size` metres radius. */
export function boulder(rng, size, { style = null, tris = 420, cells = 15, paint = {}, crease = 50, turf = null, ...over } = {}) {
  const s = style || rng.pick(['lump', 'lump', 'block', 'low', 'tall', 'wedge']);
  const o = { ...STYLES[s](rng), ...over };
  o.half = o.half.map((v) => v * size);
  const b = boulderField(rng, o);
  const m = bakeRock(b.field, {
    bounds: b.bounds, voxel: size / cells, tris, crease, turf: turf ? turf(b) : null, turfMaterial: MOSS,
    paint: { seed: rng.int(1, 1e6), size: size * 0.8, height: b.height, drift: rng.range(-1, 1), ...paint },
  });
  m.userHeight = b.height;
  return m;
}

/** A small stone for spills and pebble beds (few triangles, no cracks). */
export function pebble(rng, r, { tris = 40, paint = {}, ...over } = {}) {
  return boulder(rng, r, {
    style: rng.pick(['lump', 'low', 'block', 'lump']), tris, cells: 5, cuts: 5, lobes: 1, bevel: 0.22, rough: 0.05, bury: 0.24, crease: 62,
    paint: { ao: 0.5, ...paint }, ...over,
  });
}

defineAsset('rock.boulder', {
  description: 'Weathered field boulder: calm planed faces, worn round edges, a crack or two - the workhorse rock. Seeds vary between lumps, blocks, low, tall and wedge shapes.',
  radius: 1.3,
  params: {
    size: 1.4, // approx. radius in metres
    base: '#6f6a60', // shadowed / lower colour
    top: '#b9b2a2', // sunlit upper colour
    lichen: '#9aa070', // tint on top-facing surfaces
    lichenAmount: 0.25, // 0 = clean stone
  },
  build(p, rng) {
    return boulder(rng, p.size * rng.range(0.88, 1.08), {
      tris: 430, cracks: rng.chance(0.35) ? 1 : 0, chips: rng.int(0, 2), paint: { base: p.base, top: p.top, tint: p.lichen, tintAmount: p.lichenAmount },
    });
  },
});

defineAsset('rock.mossy', {
  description: 'Boulder whose top-facing surfaces are blanketed in a thick, ragged cushion of green moss.',
  radius: 1.3,
  params: {
    size: 1.3,
    base: '#6f6a60',
    top: '#b9b2a2',
    moss: '#4a6632', // moss colour
    mossLight: '#839c50', // sunlit moss tips
    mossAmount: 0.35, // 0..1 how far down the sides the moss creeps
  },
  build(p, rng) {
    const s = p.size * rng.range(0.88, 1.08);
    const nz = new Noise(rng.int(1, 1e6));
    const amount = clamp(p.mossAmount);
    const mossy = (b) => turfField(b.field, {
      thickness: s * 0.065, root: s * 0.16, eps: s * 0.02, taper: 0.35,
      drape: (x, y, z) => s * (amount * 1.3 - 0.08 + nz.fbm(x * 2.2 / s, y * 0.7 / s, z * 2.2 / s, { octaves: 2 }) * 0.75 - z * 0.12 / s),
    });
    return boulder(rng, s, {
      style: rng.pick(['lump', 'lump', 'block', 'low', 'wedge', 'tall']), tris: 620, cells: 15, chips: rng.int(0, 1), turf: amount > 0 ? mossy : null,
      paint: { base: p.base, top: p.top, tint: p.moss, tintAmount: amount * 1.1, grass: col(p.moss).lerp(col(p.mossLight), 0.55), grassDark: col(p.moss).multiplyScalar(0.7) },
    });
  },
});

defineAsset('rock.small', {
  description: 'A small cluster of 2-4 pebbles and stones (~0.3 m) for ground detail.',
  radius: 0.3,
  params: { size: 0.3, base: '#6f6a60', top: '#b9b2a2' },
  build(p, rng) {
    const parts = [];
    const count = rng.int(2, 4);
    const a0 = rng() * TAU, drift = rng.range(-1, 1);
    for (let i = 0; i < count; i++) {
      const r = p.size * (i === 0 ? rng.range(0.45, 0.6) : rng.range(0.2, 0.36));
      const m = pebble(rng, r, { tris: i === 0 ? 56 : 30, cells: i === 0 ? 6 : 4, paint: { base: p.base, top: p.top, drift } });
      const a = a0 + (i / count) * TAU + rng.range(-0.4, 0.4);
      const dist = i === 0 ? 0 : p.size * rng.range(0.55, 0.85);
      parts.push(m.translate(Math.cos(a) * dist, 0, Math.sin(a) * dist));
    }
    return merge(parts);
  },
});

defineAsset('rock.slab', {
  description: 'Flat layered slab / stepping stone, ~1.5 m wide and 0.4 m high, with a level top.',
  radius: 0.9,
  params: { width: 1.5, height: 0.4, base: '#6f6a60', top: '#b9b2a2', lichen: '#9aa070', lichenAmount: 0.2 },
  build(p, rng) {
    const w = p.width / 2, h = p.height;
    const nz = new Noise(rng.int(1, 1e6));
    const layers = [];
    const n = rng.chance(0.65) ? 2 : 1;
    for (let i = 0; i < n; i++) {
      // Lopsided polygon plan, one layer per bed; the upper one sits back from the lower one.
      const s = i === 0 ? 1 : rng.range(0.68, 0.84);
      const sides = rng.int(5, 7), a0 = rng() * TAU;
      const P = [];
      for (let k = 0; k < sides; k++) {
        const a = a0 + ((k + rng.range(-0.25, 0.25)) / sides) * TAU;
        P.push([Math.cos(a), Math.sin(a), w * s * rng.range(0.84, 0.98) * (1 - 0.2 * Math.abs(Math.sin(a)))]);
      }
      const o = i === 0 ? [0, 0] : [rng.range(-0.12, 0.12) * w, rng.range(-0.12, 0.12) * w];
      layers.push({ P, o, y: n === 1 ? h : i === 0 ? h * rng.range(0.5, 0.65) : h, tilt: [rng.range(-0.03, 0.03), rng.range(-0.03, 0.03)] });
    }
    const f = 1.6 / w, k = h * 0.35;
    const field = (x, y, z) => {
      const wob = nz.noise3(x * f, y * f, z * f) * w * 0.07;
      let d = Infinity;
      for (const L of layers) {
        let e = y - L.y + x * L.tilt[0] + z * L.tilt[1] + wob * 0.25;
        for (const q of L.P) e = smax(e, (x - L.o[0]) * q[0] + (z - L.o[1]) * q[1] - q[2] + wob + y * 0.12, k);
        d = Math.min(d, e);
      }
      return d;
    };
    return bakeRock(field, {
      bounds: [[-w * 1.2, -h * 0.55, -w * 1.2], [w * 1.2, h * 1.25, w * 1.2]], voxel: w / 14, tris: 230,
      paint: { seed: rng.int(1, 1e6), base: p.base, top: p.top, size: h * 1.3, height: h, tint: p.lichen, tintAmount: p.lichenAmount, tintScale: 1.6 / w, tintMinY: 0.4, drift: rng.range(-1, 1), ao: 0.6 },
    });
  },
});

defineAsset('rock.spire', {
  description: 'Weathered pinnacle / standing rock, ~3.6 m high: leaning blades of different heights fused at the foot, with slanted worn tips.',
  radius: 1.0,
  params: { height: 3.6, width: 0.75, base: '#6f6a60', top: '#b9b2a2', lichen: '#9aa070', lichenAmount: 0.2 },
  build(p, rng) {
    const H = p.height * rng.range(0.88, 1.12), W = p.width * rng.range(0.95, 1.12);
    const nz = new Noise(rng.int(1, 1e6));
    const a0 = rng() * TAU, count = rng.int(2, 4);
    const blades = [];
    for (let i = 0; i < count; i++) {
      const s = i === 0 ? 1 : rng.range(0.38, 0.72);
      const a = a0 + i * 2.2 + rng.range(-0.4, 0.4);
      const r = i === 0 ? 0 : W * rng.range(0.7, 0.95);
      const facing = a + rng.range(-0.5, 0.5);
      const w = W * lerp(0.62, 1, s) * (i === 0 ? 1 : 0.95), sides = rng.int(5, 6);
      const planes = [];
      for (let k = 0; k < sides; k++) {
        const t = facing + ((k + rng.range(-0.22, 0.22)) / sides) * TAU;
        const flat = 1 - 0.34 * Math.sin(t - facing) ** 2; // blades are flatter one way
        const bat = rng.range(0.05, 0.16);
        planes.push([Math.cos(t), bat, Math.sin(t), w * flat * rng.range(0.9, 1.05) + bat * H * s * 0.35]);
      }
      // The dominant slanted cut makes a chisel tip on one side.
      const tip = facing + rng.range(-0.6, 0.6), sl = rng.range(0.7, 1.15);
      planes.push([Math.cos(tip) * sl, 1, Math.sin(tip) * sl, H * s * 0.9]);
      planes.push([-Math.cos(tip + 0.5) * 0.8, 1, -Math.sin(tip + 0.5) * 0.8, H * s * 0.98]);
      for (const q of planes) { const l = Math.hypot(q[0], q[1], q[2]); for (let j = 0; j < 4; j++) q[j] /= l; }
      blades.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, lx: rng.range(-0.07, 0.07) + Math.cos(a) * r * 0.05, lz: rng.range(-0.07, 0.07) + Math.sin(a) * r * 0.05, planes });
    }
    const f = 0.9 / W, k = W * 0.17;
    const beds = strataBeds(rng, { y0: -0.5, y1: H, beds: 3, ledge: W * 0.13, recess: W * 0.07, softBeds: 0.35, blend: W * 0.12, cap: false });
    const tilt = [rng.range(-0.25, 0.25), rng.range(-0.25, 0.25)];
    const waver = (x, z) => x * tilt[0] + z * tilt[1] + nz.noise3(x * f * 0.6, 7, z * f * 0.6) * W * 0.25;
    const field = (x, y, z) => {
      const wob = nz.fbm(x * f, y * f * 0.6, z * f, { octaves: 2 }) * W * 0.12;
      let d = Infinity;
      for (const b of blades) {
        const px = x - b.x - y * b.lx, pz = z - b.z - y * b.lz;
        let e = -Infinity;
        for (const q of b.planes) e = e === -Infinity ? px * q[0] + y * q[1] + pz * q[2] - q[3] : smax(e, px * q[0] + y * q[1] + pz * q[2] - q[3], k);
        d = smin(d, e, W * 0.12);
      }
      return d + wob - beds.offset(y + waver(x, z)) - smoothstep(0.5, -0.3, y) * W * 0.12;
    };
    const R = W * 2.4;
    const m = bakeRock(field, {
      bounds: [[-R, -0.35, -R], [R, H * 1.12, R]], voxel: W / 6.5, tris: 660,
      paint: { seed: rng.int(1, 1e6), base: p.base, top: p.top, size: W * 1.1, height: H, tint: p.lichen, tintAmount: p.lichenAmount, tintScale: 1.4, beds, waver, strataAmount: 0.4, strata: col(p.base), drift: rng.range(-1, 1) },
    });
    const bb = m.bounds();
    return m.translate(-(bb.min.x + bb.max.x) / 2, 0, -(bb.min.z + bb.max.z) / 2);
  },
});

defineAsset('rock.scree', {
  description: 'Rock fall / scree patch (~4 m across): one bigger block with a spill of smaller stones and pebbles.',
  radius: 2.2,
  params: { radius: 2, size: 0.8, count: 8, base: '#6f6a60', top: '#b9b2a2', lichen: '#9aa070', lichenAmount: 0.15 },
  build(p, rng) {
    const parts = [];
    const dir = rng() * TAU, a0 = rng() * TAU, drift = rng.range(-1, 1);
    const n = Math.max(2, Math.round(p.count));
    const paint = { base: p.base, top: p.top, tint: p.lichen, tintAmount: p.lichenAmount, drift };
    for (let i = 0; i < n; i++) {
      // Sizes fall off along the spill; the spill is stretched along `dir`.
      const t = i / (n - 1);
      const r = p.radius * Math.sqrt(t) * rng.range(0.8, 1.05);
      const ang = a0 + i * 2.4 + rng.range(-0.4, 0.4);
      let x = Math.cos(ang) * r * 1.25, z = Math.sin(ang) * r * 0.75;
      [x, z] = [x * Math.cos(dir) - z * Math.sin(dir), x * Math.sin(dir) + z * Math.cos(dir)];
      let m;
      if (i === 0) m = boulder(rng, p.size * rng.range(0.9, 1.1), { tris: 260, cells: 12, paint });
      else if (i < 3) m = pebble(rng, p.size * rng.range(0.34, 0.48), { tris: 78, cells: 7, paint });
      else m = pebble(rng, p.size * rng.range(0.15, 0.28), { tris: 34, cells: 4, paint });
      parts.push(m.translate(x, 0, z));
    }
    const out = merge(parts);
    const bb = out.bounds();
    return out.translate(-(bb.min.x + bb.max.x) / 2, 0, -(bb.min.z + bb.max.z) / 2);
  },
});
