// Rocks: boulders, slabs, pebbles, spires. Cliffs / plateaus / pillars / arches live in
// rocks-strata.js, logs and stumps in rocks-wood.js (both imported below so that importing
// this file registers every rock and wood prop).
//
// Every generator returns a PolyMesh standing on y = 0 at the origin; rocks are sunk a little
// below 0 so they sit in uneven ground without gaps. See rocks-core.js for the recipe.
import { Matrix4, Vector3 } from 'three';
import { merge } from '../modeler/index.js';
import { Noise, TAU } from '../modeler/math.js';
import { defineAsset } from './registry.js';
import { blanket, chamferHull, col, finishRock, fuse, hull, sculpt, sink, stone } from './rocks-core.js';
import './rocks-strata.js';
import './rocks-wood.js';

const STONE = { color: '#ffffff' };
const MOSS = { color: '#ffffff', detail: 'painterly', soft: true, rim: 0.6 };
/** Give blanket faces (tag and tag + 'Rim') their own soft material. */
const softMaterial = (m, tag = 'moss') => m.select((f) => f.hasTag(tag) || f.hasTag(tag + 'Rim')).material(MOSS, { sel: true }).selectAll();
const V = (x, y, z) => new Vector3(x, y, z);

/** Vertical-ish planes around a block: `count` faces with a little lean and uneven spacing. */
function ringPlanes(rng, half, count, { lean = [-0.08, 0.22], depth = [0.8, 0.97], jitter = 0.25, tag = null } = {}) {
  const [a, , c] = half;
  const out = [];
  const a0 = rng() * TAU;
  for (let i = 0; i < count; i++) {
    const ang = a0 + (i / count) * TAU + rng.range(-jitter, jitter);
    const n = V(Math.cos(ang), rng.range(lean[0], lean[1]), Math.sin(ang)).normalize();
    const h = Math.sqrt(a * a * n.x * n.x + c * c * n.z * n.z);
    out.push({ n, d: h * rng.range(depth[0], depth[1]), tag });
  }
  return out;
}

const noBottom = (t0, t1) => (t0 === 'bottom' || t1 === 'bottom' ? 0 : 1);

/**
 * Shared boulder body (rock.boulder, rock.mossy, rock.scree): one main chiselled mass in one of
 * several styles plus a few fused companions. Returns a welded, sunk, unpainted mesh.
 */
function boulderBody(size, rng, { styles = ['lump', 'lump', 'block', 'wedge', 'tall', 'split'], companions = null, vary = [0.8, 1.2] } = {}) {
  const style = rng.pick(styles);
  const s = size * rng.range(vary[0], vary[1]);
  const bevel = s * 0.04;
  let half, main;
  const side = () => { const a = rng() * TAU; return V(Math.cos(a), rng.range(-0.1, 0.45), Math.sin(a)); };
  if (style === 'block') {
    half = [s * rng.range(0.9, 1.15), s * rng.range(0.6, 0.85), s * rng.range(0.7, 0.95)];
    const extra = [
      { n: V(rng.range(-0.25, 0.25), 1, rng.range(-0.25, 0.25)), d: half[1] * rng.range(0.8, 0.95) },
      ...ringPlanes(rng, half, rng.int(5, 6), { lean: [-0.05, 0.3], depth: [0.74, 0.92] }),
    ];
    for (let i = rng.int(1, 2); i > 0; i--) { const n = side(); n.y = rng.range(0.6, 1.1); extra.push({ n, d: Math.hypot(half[0] * n.x, half[2] * n.z) * 0.5 + half[1] * rng.range(0.45, 0.6) }); }
    main = stone(rng, { half, cuts: 0, extra, chips: rng.int(3, 5), chipDepth: [0.08, 0.2], });
  } else if (style === 'wedge') {
    half = [s * rng.range(1.0, 1.25), s * rng.range(0.7, 0.9), s * rng.range(0.75, 0.95)];
    const a = rng() * TAU, k = rng.range(0.5, 0.85);
    const extra = [
      { n: V(Math.cos(a) * k, 1, Math.sin(a) * k), d: half[1] * rng.range(0.3, 0.5) },
      { n: V(-Math.cos(a), rng.range(0.0, 0.25), -Math.sin(a)), d: half[0] * rng.range(0.6, 0.78) },
    ];
    main = stone(rng, { half, cuts: rng.int(8, 10), depth: [0.72, 0.95], extra, chips: rng.int(2, 4), chipDepth: [0.06, 0.16], });
  } else if (style === 'tall') {
    half = [s * rng.range(0.68, 0.85), s * rng.range(0.95, 1.2), s * rng.range(0.6, 0.8)];
    const extra = [
      { n: V(rng.range(-0.7, 0.7), 1, rng.range(-0.7, 0.7)), d: half[1] * rng.range(0.6, 0.8) },
      ...ringPlanes(rng, half, 3, { lean: [0.05, 0.3], depth: [0.7, 0.9], jitter: 0.5 }),
    ];
    main = stone(rng, { half, cuts: rng.int(7, 9), depth: [0.75, 0.95], jitter: 0.3, extra, chips: rng.int(3, 4), chipDepth: [0.08, 0.2], });
  } else {
    half = [s * rng.range(0.95, 1.2), s * rng.range(0.58, 0.8), s * rng.range(0.75, 1.0)];
    // A broad, slightly tilted top plane and one or two bold side cleaves.
    const extra = [{ n: V(rng.range(-0.35, 0.35), 1, rng.range(-0.35, 0.35)), d: half[1] * rng.range(0.7, 0.85) }];
    for (let i = rng.int(1, 2); i > 0; i--) extra.push({ n: side(), d: half[0] * rng.range(0.62, 0.8) });
    main = stone(rng, { half, cuts: rng.int(8, 11), depth: [0.68, 0.93], extra, chips: rng.int(3, 5), chipDepth: [0.06, 0.16], });
  }
  const chamfer = (m, w, corners = true) => chamferHull(m, main.box, w, { corners, rng, jitter: 0.4, filter: noBottom });
  const parts = [];
  if (style === 'split') {
    // Cleave the mass in two along a steep plane; the smaller part slumps away.
    const a = rng() * TAU;
    const n = V(Math.cos(a), rng.range(-0.25, 0.25), Math.sin(a)).normalize();
    const d = rng.range(-0.25, 0.25) * half[2];
    const gap = s * rng.range(0.03, 0.07);
    const A = chamfer(hull(main.box, [...main.planes, { n, d: d - gap }]), bevel);
    const B = chamfer(hull(main.box, [...main.planes, { n: n.clone().negate(), d: -d - gap }]), bevel);
    const drop = d > 0 ? A : B; // the smaller side
    const c = drop.bounds().center;
    const axis = V(-n.z, 0, n.x).normalize();
    drop.translate(-c.x, -c.y, -c.z).rotate(axis, rng.range(0.08, 0.22) * (d > 0 ? -1 : 1)).rotateY(rng.range(-0.12, 0.12))
      .translate(c.x, c.y - s * rng.range(0.03, 0.1), c.z).translate(n.clone().multiplyScalar((d > 0 ? -1 : 1) * s * rng.range(0.04, 0.12)));
    parts.push(A, B);
  } else {
    parts.push(chamfer(main, bevel));
  }
  // Companions: smaller chunks fused low on the flanks.
  const count = companions ?? (style === 'tall' ? rng.int(1, 2) : style === 'split' ? rng.int(0, 1) : rng.int(0, 2));
  const a0 = rng() * TAU;
  for (let i = 0; i < count; i++) {
    const cs = s * rng.range(0.32, 0.55) * (i ? 0.8 : 1);
    const ch = [cs * rng.range(0.9, 1.2), cs * rng.range(0.6, 0.85), cs * rng.range(0.75, 1)];
    const c = stone(rng, { half: ch, cuts: rng.int(7, 8), depth: [0.72, 0.95], chips: rng.int(1, 2), bevel: bevel * 0.75, corners: false, filter: noBottom });
    const ang = a0 + (i / Math.max(count, 1)) * TAU + rng.range(-0.5, 0.5);
    const reach = Math.hypot(half[0] * Math.cos(ang), half[2] * Math.sin(ang)) * rng.range(0.72, 0.95);
    c.rotateY(rng() * TAU).rotateX(rng.range(-0.2, 0.2));
    c.translate(Math.cos(ang) * reach, -half[1] + ch[1] * rng.range(0.55, 0.9), Math.sin(ang) * reach);
    parts.push(c);
  }
  const m = fuse(parts, { weld: s * 0.03 });
  m.rotateY(rng() * TAU);
  sculpt(m, rng, { amount: 0.045, taper: rng.range(0.08, 0.2), lean: style === 'tall' ? rng.range(0.03, 0.14) : rng.range(0, 0.1), leanDir: rng() * TAU });
  return sink(m, rng.range(0.1, 0.17));
}

defineAsset('rock.boulder', {
  description: 'Field boulder with chiselled facets and worn edges - the workhorse rock. Seeds vary between lumps, blocks, wedges, tall and split stones.',
  radius: 1.3,
  params: {
    size: 1.4, // approx. radius in metres
    base: '#6f6a60', // shadowed / lower colour
    top: '#b9b2a2', // sunlit upper colour
    lichen: '#9aa070', // tint on top-facing surfaces
    lichenAmount: 0.25, // 0 = clean stone
  },
  build(p, rng) {
    const m = boulderBody(p.size, rng);
    finishRock(m, rng, { base: p.base, top: p.top, tint: p.lichen, tintAmount: p.lichenAmount, tintScale: 1.4 / p.size });
    return m.material(STONE);
  },
});

defineAsset('rock.mossy', {
  description: 'Boulder whose top-facing surfaces are blanketed in a thick cushion of green moss.',
  radius: 1.3,
  params: {
    size: 1.3,
    base: '#6f6a60',
    top: '#b9b2a2',
    moss: '#3f6a26', // moss colour
    mossLight: '#6f9c38', // sunlit moss tips
    mossAmount: 0.35, // 0..1 how far down the sides the moss creeps
  },
  build(p, rng) {
    const m = boulderBody(p.size, rng, { styles: ['lump', 'lump', 'block', 'wedge', 'split'], vary: [0.85, 1.15] });
    const nz = new Noise(rng.int(1, 1e6));
    const h = Math.max(m.bounds().max.y, 1e-3);
    const sc = 1.3 / p.size;
    const thr = 0.85 - p.mossAmount * 1.1;
    blanket(m, (f, n, c) => n.y > 0.3 && n.y + nz.fbm(c.x * sc, c.y * sc, c.z * sc, { octaves: 2 }) * 0.4 + (c.y / h - 0.5) * 0.3 > thr,
      { thickness: p.size * 0.05, overhang: p.size * 0.012, dome: p.size * 0.04 });
    finishRock(m, rng, {
      base: p.base, top: p.top, soft: 'moss',
      softColors: [p.moss, p.mossLight, col(p.moss).multiplyScalar(0.62)], softNoise: 2.2 / p.size,
    });
    return softMaterial(m.material(STONE));
  },
});

defineAsset('rock.small', {
  description: 'A small cluster of 2-4 pebbles and stones (~0.3 m) for ground detail.',
  radius: 0.3,
  params: { size: 0.3, base: '#6f6a60', top: '#b9b2a2' },
  build(p, rng) {
    const parts = [];
    const count = rng.int(2, 4);
    const a0 = rng() * TAU;
    for (let i = 0; i < count; i++) {
      const r = p.size * (i === 0 ? rng.range(0.45, 0.6) : rng.range(0.2, 0.38));
      const half = [r * rng.range(0.9, 1.2), r * rng.range(0.5, 0.8), r * rng.range(0.7, 1)];
      const m = stone(rng, { half, cuts: i === 0 ? rng.int(7, 8) : rng.int(5, 6), depth: [0.75, 0.95], weld: r * 0.1 });
      m.faces = m.faces.filter((f) => !f.hasTag('bottom')); // buried
      const a = a0 + (i / count) * TAU + rng.range(-0.4, 0.4);
      const dist = i === 0 ? 0 : p.size * rng.range(0.55, 0.85);
      m.rotateY(rng() * TAU).rotateX(rng.range(-0.2, 0.2));
      sink(m, rng.range(0.15, 0.25));
      m.translate(Math.cos(a) * dist, 0, Math.sin(a) * dist);
      parts.push(m);
    }
    const out = merge(parts);
    out.weld(p.size * 0.03);
    const bb = out.bounds();
    out.translate(-(bb.min.x + bb.max.x) / 2, 0, -(bb.min.z + bb.max.z) / 2);
    finishRock(out, rng, { base: p.base, top: p.top, ao: 0.5, aoDistance: p.size * 0.5, smooth: 36, height: p.size * 0.45 });
    return out.material(STONE);
  },
});

defineAsset('rock.slab', {
  description: 'Flat layered slab / stepping stone, ~1.5 m wide and 0.4 m high, with a level top.',
  radius: 0.9,
  params: { width: 1.5, height: 0.4, base: '#6f6a60', top: '#b9b2a2', lichen: '#9aa070', lichenAmount: 0.2 },
  build(p, rng) {
    const w = p.width / 2, h = p.height;
    const layers = [];
    const n = rng.chance(0.65) ? 2 : rng.chance(0.5) ? 3 : 1;
    let y = 0;
    for (let i = 0; i < n; i++) {
      const s = i === 0 ? 1 : rng.range(0.55, 0.78) ** i;
      const th = (h / (n === 1 ? 1 : n * 0.72)) * rng.range(0.85, 1.15);
      const half = [w * s * rng.range(0.95, 1.1), th * 0.5, w * s * rng.range(0.68, 0.9)];
      const extra = [
        { n: V(rng.range(-0.05, 0.05), 1, rng.range(-0.05, 0.05)), d: th * 0.5, tag: 'top' },
        ...ringPlanes(rng, half, rng.int(5, 7), { lean: [-0.12, 0.3], depth: [0.78, 0.96] }),
      ];
      const m = stone(rng, { half, cuts: 0, extra, chips: rng.int(1, 3), chipDepth: [0.04, 0.1], bevel: Math.min(th * 0.2, w * 0.05), corners: false, filter: noBottom });
      m.rotateY(rng.range(-0.5, 0.5));
      const off = i === 0 ? [0, 0] : [rng.range(-0.25, 0.25) * w, rng.range(-0.2, 0.2) * w];
      m.translate(off[0], y + th * 0.5 - (i ? th * 0.12 : 0), off[1]);
      y = m.bounds().max.y;
      layers.push(m);
    }
    const m = fuse(layers, { weld: w * 0.02 });
    m.rotateY(rng() * TAU);
    sink(m, 0.22);
    finishRock(m, rng, { base: p.base, top: p.top, tint: p.lichen, tintAmount: p.lichenAmount, tintScale: 1.5, tintMinY: -0.5, height: h * 1.4 });
    return m.material(STONE);
  },
});

defineAsset('rock.spire', {
  description: 'Jagged pinnacle / standing rock, ~3.6 m high: a sheaf of leaning, chisel-tipped shards of different heights fused at the foot.',
  radius: 1.0,
  params: { height: 3.6, width: 0.75, base: '#6f6a60', top: '#b9b2a2', lichen: '#9aa070', lichenAmount: 0.2 },
  build(p, rng) {
    const H = p.height * rng.range(0.88, 1.12), W = p.width * rng.range(0.92, 1.08);
    const bevel = W * 0.075;
    // A shard: a flattened blade with steep sides and one dominant slanted cut, so the top is a
    // chisel edge rising to a tip on one side (never a symmetric cone).
    const shard = (w, h, facing) => {
      const half = [w, h * 0.5, w * rng.range(0.55, 0.78)];
      const extra = ringPlanes(rng, half, rng.int(4, 6), { lean: [0.01, 0.1], depth: [0.82, 0.98], jitter: 0.3 });
      const b = facing + rng.range(-0.5, 0.5);
      const cb = Math.cos(b), sb = Math.sin(b);
      const tip = V(-cb * half[0] * rng.range(0.25, 0.6), half[1], -sb * half[2] * rng.range(0.25, 0.6));
      const n = V(cb, rng.range(0.42, 0.85), sb).normalize();
      extra.push({ n, d: n.dot(tip) });
      // A second, smaller cut behind the tip keeps it from ending in a needle.
      const n2 = V(-cb + rng.range(-0.5, 0.5), rng.range(0.9, 1.8), -sb + rng.range(-0.5, 0.5)).normalize();
      extra.push({ n: n2, d: n2.dot(tip) - w * rng.range(0.04, 0.12) });
      const m = stone(rng, { half, cuts: 0, extra, chips: rng.int(1, 3), chipDepth: [0.08, 0.22], bevel: bevel * (w / W) ** 0.5, corners: false, filter: noBottom });
      return m.translate(0, half[1], 0);
    };
    const a0 = rng() * TAU;
    const count = rng.int(3, 4);
    const parts = [];
    for (let i = 0; i < count; i++) {
      // The first shard is the tall one; the others step down around it and lean outwards.
      const k = i === 0 ? 1 : rng.range(0.82, 0.92) * (1 - i / (count + 0.6)) + rng.range(0, 0.08);
      const h = H * (i === 0 ? 1.04 : k) + 0.15;
      const w = W * (i === 0 ? rng.range(0.72, 0.9) : rng.range(0.5, 0.74) * (0.75 + 0.35 * k));
      const ang = a0 + (i === 0 ? 0 : ((i - 1) / (count - 1)) * TAU + rng.range(-0.5, 0.5));
      const r = i === 0 ? W * rng.range(0, 0.15) : W * rng.range(0.62, 0.95);
      const m = shard(w, h, ang + Math.PI * (i === 0 ? rng.range(0, 2) : rng.range(-0.3, 0.3)));
      m.rotateY(rng.range(-0.4, 0.4));
      const tilt = i === 0 ? rng.range(0.02, 0.1) : rng.range(0.08, 0.24);
      m.applyMatrix(new Matrix4().makeRotationAxis(V(-Math.sin(ang), 0, Math.cos(ang)), -tilt));
      m.translate(Math.cos(ang) * r, -0.15, Math.sin(ang) * r);
      parts.push(m);
    }
    // Broken-off blocks around the foot.
    for (let i = rng.int(1, 2); i > 0; i--) {
      const a = a0 + rng() * TAU;
      const bs = W * rng.range(0.4, 0.62);
      const half = [bs * rng.range(0.9, 1.3), bs * rng.range(0.55, 0.9), bs * rng.range(0.75, 1)];
      const b = stone(rng, { half, cuts: rng.int(6, 8), depth: [0.72, 0.95], chips: 1, bevel: bevel * 0.7, corners: false, filter: noBottom });
      b.rotateY(rng() * TAU).translate(Math.cos(a) * W * rng.range(1.1, 1.5), half[1] * 0.5, Math.sin(a) * W * rng.range(1.0, 1.4));
      parts.push(b);
    }
    const m = fuse(parts, { weld: W * 0.035 });
    sculpt(m, rng, { amount: 0.02, taper: 0.04, lean: rng.range(0.02, 0.1), leanDir: rng() * TAU });
    sink(m, 0.06);
    finishRock(m, rng, { base: p.base, top: p.top, tint: p.lichen, tintAmount: p.lichenAmount, tintScale: 1.2, aoDistance: W * 1.3 });
    return m.material(STONE);
  },
});

defineAsset('rock.scree', {
  description: 'Rock fall / scree patch (~4 m across): one bigger block with a spill of smaller stones and pebbles.',
  radius: 2.2,
  params: { radius: 2, size: 0.8, count: 8, base: '#6f6a60', top: '#b9b2a2', lichen: '#9aa070', lichenAmount: 0.15 },
  build(p, rng) {
    const parts = [];
    const dir = rng() * TAU, a0 = rng() * TAU;
    const n = Math.max(2, Math.round(p.count));
    for (let i = 0; i < n; i++) {
      // Sizes fall off along the spill; the spill is stretched along `dir`.
      const t = i / (n - 1);
      const r = p.radius * Math.sqrt(t) * rng.range(0.8, 1.05);
      const ang = a0 + i * 2.4 + rng.range(-0.4, 0.4);
      let x = Math.cos(ang) * r * 1.25, z = Math.sin(ang) * r * 0.75;
      [x, z] = [x * Math.cos(dir) - z * Math.sin(dir), x * Math.sin(dir) + z * Math.cos(dir)];
      let m;
      if (i === 0) {
        m = boulderBody(p.size, rng, { styles: ['lump', 'block', 'wedge'], companions: 0, vary: [0.9, 1.1] });
      } else {
        // Two mid-sized blocks with chamfered edges, then plain pebbles.
        const big = i < 3;
        const s = p.size * (big ? rng.range(0.34, 0.46) : rng.range(0.16, 0.3));
        const half = [s * rng.range(0.9, 1.3), s * rng.range(0.55, 0.85), s * rng.range(0.7, 1)];
        m = stone(rng, big
          ? { half, cuts: rng.int(7, 8), depth: [0.72, 0.95], bevel: s * 0.07, corners: false, filter: noBottom }
          : { half, cuts: rng.int(5, 6), depth: [0.72, 0.95], weld: s * 0.12 });
        m.faces = m.faces.filter((f) => !f.hasTag('bottom')); // buried
        m.rotateY(rng() * TAU).rotateX(rng.range(-0.3, 0.3));
        sink(m, rng.range(0.15, 0.3));
      }
      parts.push(m.translate(x, 0, z));
    }
    const out = merge(parts);
    const bb = out.bounds();
    out.translate(-(bb.min.x + bb.max.x) / 2, 0, -(bb.min.z + bb.max.z) / 2);
    finishRock(out, rng, { base: p.base, top: p.top, tint: p.lichen, tintAmount: p.lichenAmount, tintScale: 1.6, aoDistance: p.size * 0.5, height: p.size * 1.3 });
    return out.material(STONE);
  },
});
