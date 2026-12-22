// Meadow flowers. Every plant is one vertex-coloured material (one draw) of a few dozen triangles:
// petals are small curved sheets, stems twisting ribbons, and a plant mixes open heads, half-open ones
// and buds on stems of different heights. From ~30 m a level of 8-24 triangles with the same colour
// mass takes over (Posy builds both from the same random numbers, so the heads stay where they are).
import { PolyMesh, Vert, lathe, merge } from '../modeler/index.js';
import { TAU, clamp, color as toColor, colorRamp, lerp, rng as makeRng } from '../modeler/math.js';
import { defineAsset } from './registry.js';
import {
  GREEN, SILK, UP, arc, count, place, pointAlong, polar, ribbon, tone, v3, vary, windUp,
} from './plants-kit.js';

/** Distance (m) from which the far level of small plants is used. */
export const FAR = 30;
/** Flower plants: stems, leaves and petals in one material; light glows through the petals. */
export const FLORA = { ...GREEN, translucency: 0.8 };

/** `lod` entry for a small plant whose build function takes the level as its third argument. */
export const farLevel = (build) => ({
  lod: { levels: [(poly, p, r, ctx) => build(p, makeRng(`${ctx.name}:${ctx.seed}`), 1)] },
  lodDistance: FAR,
  build: (p, rng) => build(p, rng, 0),
});

/**
 * Collects the pieces of a flowering plant at a detail level. Level 1 replaces every piece by a stand-in
 * of one to three triangles in the average colour, a little larger (thin things fade when minified).
 */
export class Posy {
  constructor(rng, level = 0) {
    this.rng = rng;
    this.far = level > 0;
    this.green = [];
    this.heads = [];
  }

  /** Smooth curve from base to top bowing sideways; returns the points. */
  curve(base, top, bow = 0.1, steps = 3) {
    const a = this.rng() * TAU, b = base.distanceTo(top) * bow * this.rng.range(0.4, 1);
    const mid = base.clone().lerp(top, 0.5).add(v3(Math.cos(a) * b, 0, Math.sin(a) * b));
    return Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps, u = 1 - t;
      return v3(0, 0, 0).addScaledVector(base, u * u).addScaledVector(mid, 2 * u * t).addScaledVector(top, t * t);
    });
  }

  /** Thin stem along points: a ribbon that turns a quarter, so it never disappears edge-on. */
  stem(pts, width, colors) {
    const a = this.rng() * TAU;
    const c0 = toColor(colors[0]), c1 = toColor(colors[1]);
    const col = (t) => c0.clone().lerp(c1, t);
    this.green.push(this.far
      ? ribbon([pts[0], pts[pts.length - 1]], { width: (t) => (t < 0.5 ? width * 2.6 : 0), side: polar(a), color: col })
      : ribbon(pts, { width: (t) => width * (1 - 0.35 * t), side: (t) => polar(a + t * 1.7), color: col }));
  }

  /** A flower head: near() builds it facing +Y, col / shape ('disc' | 'cup' | 'spike') describe the far one. */
  head(pos, face, r, near, col, shape = 'disc') {
    const spin = this.rng() * TAU;
    if (!this.far) { this.heads.push(place(near(), pos, face, spin)); return; }
    const m = new PolyMesh(), c = toColor(col);
    const at = (a, d, y, k = 1) => { const v = new Vert(v3(Math.cos(a) * d, y, Math.sin(a) * d)); v.col = c.clone().multiplyScalar(k); return v; };
    if (shape === 'cup') {
      const rim = [0, 1, 2].map((i) => at(-(i / 3) * TAU, r * 1.5, r * 0.85)), foot = at(0, 0, -r * 0.2, 0.8);
      for (let i = 0; i < 3; i++) m.addFace([foot, rim[(i + 1) % 3], rim[i]], { smooth: true });
    } else m.addFace([0, 3, 2, 1].map((i) => at((i / 4) * TAU, r * 1.6, 0)), { smooth: true });
    this.heads.push(place(m, pos, face, spin));
  }

  /** Leaves fanned around the foot. */
  leaves(n, { length, width, rise = [0.6, 1.1], droop = 0.9, colors, steps = 2 }) {
    const { rng } = this, a0 = rng() * TAU;
    const ramp = colorRamp([[0, colors[0]], [1, colors[1]]]);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU + rng.range(-0.4, 0.4), L = length * rng.range(0.75, 1.15);
      const W = width * rng.range(0.85, 1.2), tint = rng.range(-1, 1), e = rng.range(rise[0], rise[1]);
      if (this.far) {
        if (i < 4) this.green.push(ribbon(arc(v3(0, 0, 0), polar(a, e - droop * 0.4), L * 0.9, 1), { width: (t) => (t < 0.5 ? 0 : W * 1.5), color: (t) => ramp(0.35 + t * 0.5) }));
        continue;
      }
      const pts = arc(v3(Math.cos(a) * 0.008, 0, Math.sin(a) * 0.008), polar(a, e), L, steps, { droop: droop / steps });
      this.green.push(ribbon(pts, { width: (t) => (t >= 0.999 ? 0 : W * (0.55 + Math.sin(Math.PI * clamp(t * 1.1 + 0.05)) * 0.45)), color: (t) => tone(ramp(t), tint * 0.015, 0, tint * 0.025) }));
    }
  }

  /** A leaf on the stem (one or two triangles). */
  leaf(at, dir, length, width, col) {
    if (this.far) return;
    this.green.push(ribbon([at, at.clone().addScaledVector(dir, length * 0.5), at.clone().addScaledVector(dir, length).add(v3(0, -length * 0.25, 0))], { width: (t) => (t > 0.2 && t < 0.8 ? width : 0), color: () => col }));
  }

  /** The finished plant. headMat: separate material for the heads (glowing bells); default one material. */
  done(H, tip, { mat = FLORA, headMat = null, up = 0.55 } = {}) {
    const parts = [];
    if (this.green.length) parts.push(merge(this.green).setNormals([0, 1, 0], { blend: 0.65 }));
    if (this.heads.length) parts.push(merge(this.heads).setNormals([0, 1, 0], { blend: this.far ? 0.75 : up }));
    if (headMat && parts.length > 1) { parts[0].material(mat); parts[1].material(headMat); return windUp(merge(parts), H, tip); }
    return windUp(merge(parts).material(mat), H, tip);
  }
}

/**
 * A whorl of petals facing +Y. Each petal is a strip of rows [u, half width, mid] along a curved line:
 * u and the widths are fractions of the petal length r, the line rises from pitch phi[0] (at the
 * centre) to phi[1] (at the tip; 0 = flat, PI / 2 = upright). `mid` (optional) adds a middle vertex
 * pushed that far out: rounded, cupped petals. color(u, side): side 0 on the middle line, 1 on the edges.
 */
export function petals(n, { r, phi = [0.1, 0.3], rows, color, start = 0, spread = 0, spin = 0, jitter = 0, twist = 0, rng = null }) {
  const m = new PolyMesh();
  const j = (s) => (rng ? rng.range(-s, s) : 0);
  const along = (u) => { // point of the curved line at arc length u
    let x = 0, y = 0;
    for (let i = 0; i < 6; i++) { const f = lerp(phi[0], phi[1], ((i + 0.5) / 6) * u); x += (Math.cos(f) * u) / 6; y += (Math.sin(f) * u) / 6; }
    return [x, y];
  };
  for (let i = 0; i < n; i++) {
    const a = spin - (i / n) * TAU + j(jitter * 1.2), len = r * (1 + j(jitter));
    const O = v3(Math.cos(a), 0, Math.sin(a)), S = v3(Math.sin(a), 0, -Math.cos(a));
    const vert = (u, w, side) => {
      const [x, y] = along(u);
      const v = new Vert(O.clone().multiplyScalar(start * r + x * len).addScaledVector(S, w * len).add(v3(0, y * len + w * twist * len + (side && u > 0.6 ? j(jitter * 0.35) * r : 0) + (i % 2) * spread * r, 0)));
      v.col = toColor(color(u, side)).clone();
      return v;
    };
    let prev = null;
    for (const [u, w, mid] of rows) {
      const row = w === 0 ? [vert(u, 0, 0)] : mid === undefined ? [vert(u, -w, 1), vert(u, w, 1)] : [vert(u, -w, 1), vert(u + mid, 0, 0), vert(u, w, 1)];
      if (prev) {
        // Strip between two rows of 1-3 vertices.
        let a0 = 0, b0 = 0;
        while (a0 < prev.length - 1 || b0 < row.length - 1) {
          const fa = prev.length > 1 ? (a0 + 1) / (prev.length - 1) : Infinity, fb = row.length > 1 ? (b0 + 1) / (row.length - 1) : Infinity;
          if (b0 < row.length - 1 && (fb <= fa || a0 >= prev.length - 1)) { m.addFace([prev[a0], row[b0 + 1], row[b0]], { smooth: true }); b0++; }
          else { m.addFace([prev[a0], prev[a0 + 1], row[b0]], { smooth: true }); a0++; }
        }
      }
      prev = row;
    }
  }
  return m;
}

/** Low dome (flower eye) of k triangles. */
export function eyeDome(r, h, k, top, edge) {
  const m = new PolyMesh(), c = new Vert(v3(0, h, 0));
  c.col = toColor(top).clone();
  const rim = Array.from({ length: k }, (_, i) => { const v = new Vert(v3(Math.cos(-(i / k) * TAU) * r, 0, Math.sin(-(i / k) * TAU) * r)); v.col = toColor(edge).clone(); return v; });
  for (let i = 0; i < k; i++) m.addFace([c, rim[i], rim[(i + 1) % k]], { smooth: true });
  return m;
}

/** Bud: a small spindle standing on the origin, green below, showing colour at the tip. */
export function bud(r, len, low, high, sides = 4) {
  return lathe([[0, 0], [r, len * 0.42], [0, len]], { segments: sides }).shadeSmooth()
    .colorBy((q) => toColor(low).clone().lerp(toColor(high), clamp((q.y / len - 0.35) / 0.5)));
}

/** Foot and top of the i-th of n stems: the first upright, the others leaning outwards, all of different heights. */
export function stand(rng, i, n, H, { a0 = 0, low = 0.76, lean = [0.12, 0.3] } = {}) {
  const a = a0 + (i / n) * TAU + rng.range(-0.5, 0.5);
  const h = H * (i === 0 ? 1 : lerp(low, 0.96, rng()));
  const l = i === 0 ? rng.range(0.02, 0.1) : rng.range(lean[0], lean[1]);
  return { a, h, base: v3(Math.cos(a) * 0.012, 0, Math.sin(a) * 0.012), top: v3(Math.cos(a) * h * l, h, Math.sin(a) * h * l) };
}

/** Heads look outwards and up, each a little its own way. */
export const outward = (rng, a, tilt) => { const f = a + rng.range(-0.8, 0.8); return UP.clone().addScaledVector(polar(f), rng.range(tilt[0], tilt[1])).normalize(); };

// ------------------------------------------------------------------- daisy

defineAsset('flower.daisy', {
  description: 'Clump of white daisies with golden eyes on thin curved stems, some half open (~0.65 m).',
  radius: 0.18,
  params: {
    height: 0.66, // the seed varies it by about a sixth (heads clear meadow grass of 0.5-0.6 m)
    flowers: [2, 3],
    petals: 8,
    petal: '#f6f5ee',
    petalTip: '#fffef8',
    petalBase: '#dfe3c9',
    center: '#eec04a',
    head: 0.115, // flower-head diameter
    stem: ['#4c7a48', '#8bb068'],
    leaf: ['#4a7a4c', '#83ab62'],
  },
  ...farLevel((p, rng, level) => {
    const H = p.height * rng.range(0.86, 1.18), n = count(rng, p.flowers), a0 = rng() * TAU, posy = new Posy(rng, level);
    const eyeEdge = tone(toColor(p.center).clone(), -0.03, 0, -0.16), eyeTop = tone(toColor(p.center).clone(), 0.01, 0, 0.08);
    const base = toColor(p.petalBase), mid = toColor(p.petal), tip = toColor(p.petalTip);
    for (let i = 0; i <= n; i++) {
      const s = stand(rng, i, n + 1, H, { a0 });
      const r = p.head * 0.5 * rng.range(0.85, 1.12), budding = i === n;
      posy.stem(posy.curve(s.base, s.top, 0.12, 2), 0.006, p.stem);
      const face = outward(rng, s.a, budding ? [0.1, 0.4] : [0.6, 1.3]), own = makeRng(rng.int(1, 1e6));
      posy.head(s.top, face, budding ? r * 0.6 : r, () => {
        if (budding) return bud(r * 0.42, r * 1.1, p.stem[1], p.petal);
        const k = Math.max(5, p.petals), w = 2.8 / k;
        return merge(
          petals(k, { r: r * 1.04, phi: [0.1, own.range(0.1, 0.45)], rows: [[0.16, w * 0.5], [0.78, w], [1, w * 0.42]], jitter: 0.07, rng: own, spin: own() * TAU,
            color: (u) => (u < 0.4 ? base : u > 0.9 ? tip : mid) }),
          eyeDome(r * 0.34, r * 0.26, 5, eyeTop, eyeEdge).translate(0, r * 0.05, 0),
        );
      }, mid.clone().lerp(toColor(p.center), 0.12));
    }
    posy.leaves(3, { length: H * 0.34, width: 0.036, rise: [0.5, 1.0], colors: p.leaf });
    return posy.done(H, 0.12, { up: 0.6 });
  }),
});

// ------------------------------------------------------------------- poppy

defineAsset('flower.poppy', {
  description: 'Field poppies: four broad silky petals in a soft orange-red bowl around a dark heart, with half-open flowers and nodding buds (~0.7 m).',
  radius: 0.18,
  params: {
    height: 0.72, // the seed varies it by about a sixth
    flowers: [2, 3],
    petal: ['#cf2f1f', '#f0603a'], // base -> rim
    heart: '#3b2a2c',
    pod: '#a9b77e',
    head: 0.125, // flower diameter
    stem: ['#4f7a4a', '#92b070'],
    leaf: ['#517f52', '#8bb06c'],
  },
  ...farLevel((p, rng, level) => {
    const H = p.height * rng.range(0.86, 1.18), n = count(rng, p.flowers), a0 = rng() * TAU, posy = new Posy(rng, level);
    const c0 = toColor(p.petal[0]), c1 = toColor(p.petal[1]);
    for (let i = 0; i <= n; i++) {
      const s = stand(rng, i, n + 1, H, { a0, low: 0.72 });
      const r = p.head * 0.62 * rng.range(0.88, 1.12), half = i === 1 && n > 2, tint = rng.range(-1, 1);
      const own = makeRng(rng.int(1, 1e6));
      if (i === n) {
        // A nodding bud on a hooked stem.
        const out = polar(s.a), tip = s.top.clone().addScaledVector(out, 0.018).add(v3(0, -0.004, 0));
        posy.stem([...posy.curve(s.base, s.top, 0.1, 2), tip], 0.007, p.stem);
        posy.head(tip, out.clone().multiplyScalar(0.6).setY(-1), 0.016, () => bud(0.014, 0.042, p.stem[1], p.petal[1]), p.stem[1]);
        continue;
      }
      posy.stem(posy.curve(s.base, s.top, 0.12), 0.0055, p.stem);
      const face = outward(rng, s.a, half ? [0.05, 0.3] : [0.25, 0.75]);
      const near = (k) => (u, side) => tone(c0.clone().lerp(c1, clamp((u - 0.15) / 0.75) * (side ? 1 : 0.72)), tint * 0.008, 0, k);
      posy.head(s.top, face, r * 0.72, () => {
        const open = own.range(0.85, 1.12);
        const shape = { r, jitter: 0.09, rng: own, twist: 0.12 };
        if (half) return petals(4, { ...shape, r: r * 0.9, phi: [0.7, 1.45], rows: [[0.03, 0], [0.5, 0.52, 0.05], [0.92, 0.46, 0.1]], color: near(-0.02), spin: own() * TAU });
        // Two broad outer petals under two slightly smaller, steeper ones.
        const spin = own() * TAU, rows = [[0.03, 0], [0.5, 0.58, 0.06], [0.88, 0.56, 0.12]];
        return merge(
          petals(2, { ...shape, phi: [0.0, 0.8 * open], rows, color: near(0.012), spin }),
          petals(2, { ...shape, r: r * 0.92, phi: [0.15, 1.1 * open], rows, color: near(-0.018), spin: spin + TAU / 4 }),
          eyeDome(r * 0.27, r * 0.16, 5, p.heart, p.heart).translate(0, r * 0.04, 0),
          eyeDome(r * 0.12, r * 0.12, 4, p.pod, p.pod).translate(0, r * 0.18, 0),
        );
      }, c0.clone().lerp(c1, 0.55), 'cup');
    }
    posy.leaves(4, { length: H * 0.36, width: 0.03, rise: [0.6, 1.15], colors: p.leaf });
    return posy.done(H, 0.14, { up: 0.72 });
  }),
});

// ---------------------------------------------------------------- bluebell

defineAsset('flower.bluebell', {
  description: 'Arched stems hung with rows of nodding blue bells that glow softly at dusk, over strap leaves (~0.6 m).',
  radius: 0.18,
  params: {
    height: 0.6, // the seed varies it by about a sixth
    stems: [2, 3],
    bell: ['#5667c4', '#97a8ee'], // crown -> flared rim
    glow: '#3f56ff',
    glowIntensity: 0.22, // 0 = no glow (and one material less)
    stem: ['#4a7a4a', '#83aa66'],
    leaf: ['#48764c', '#7da562'],
  },
  ...farLevel((p, rng, level) => {
    const H = p.height * rng.range(0.86, 1.18), n = count(rng, p.stems), a0 = rng() * TAU, posy = new Posy(rng, level);
    const crown = toColor(p.bell[0]), rim = toColor(p.bell[1]);
    let left = 7;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU + rng.range(-0.4, 0.4), out = polar(a);
      const h = H * (i === 0 ? 1 : rng.range(0.74, 0.94)), reach = h * rng.range(0.3, 0.42);
      // Rises, arches over and nods at the tip.
      const path = [[0.02, 0], [0.12, 0.55], [0.42, 0.93], [0.76, 0.98], [1, 0.86]].map(([d, y]) => out.clone().multiplyScalar(reach * d).setY(h * y));
      posy.stem(path, 0.0055, p.stem);
      const nb = i === n - 1 ? left : Math.min(left - (n - 1 - i), Math.ceil(left / (n - i)) + rng.int(0, 1));
      left -= nb;
      for (let k = 0; k < nb; k++) {
        const f = nb === 1 ? 1 : k / (nb - 1), at = pointAlong(path, lerp(0.56, 1, f));
        const L = 0.05 * lerp(1.12, 0.68, f) * rng.range(0.92, 1.08) * Math.sqrt(H / 0.56), R = L * 0.42;
        const hang = v3(0, -1, 0).addScaledVector(out, 0.3).add(v3(-out.z, 0, out.x).multiplyScalar((k % 2 ? 1 : -1) * rng.range(0.2, 0.5)));
        if (posy.far && k % 2 && nb > 2) { rng(); continue; }
        // Built standing on its crown: a round shoulder and a flared mouth.
        posy.head(at.clone().addScaledVector(hang, 0.006), hang, L * 0.6, () => lathe([[0, 0], [R * 0.9, L * 0.42], [R * 1.3, L]], { segments: 5 })
          .colorBy((q) => crown.clone().lerp(rim, clamp(q.y / L) ** 1.4)).shadeSmooth(), crown.clone().lerp(rim, 0.6), 'cup');
      }
    }
    if (!posy.far) posy.leaves(4, { length: H * 0.72, width: 0.022, rise: [0.95, 1.25], droop: 1.0, colors: p.leaf });
    const glow = p.glowIntensity > 0 ? { ...SILK, emissive: p.glow, emissiveIntensity: p.glowIntensity, pulse: { amount: 0.35, speed: 1.3 } } : null;
    return posy.done(H, 0.12, posy.far && glow ? { mat: glow } : { headMat: glow, up: 0.35 });
  }),
});

// -------------------------------------------------------------- wildflowers

/** Five-petalled meadow blossom (buttercup, cranesbill, flax ...): 13 triangles, rounded petals. */
export function smallBlossom(r, col, eye, rng, { cup = 0.5 } = {}) {
  const c = toColor(col), base = c.clone().lerp(toColor(eye), 0.5);
  const m = petals(5, { r, phi: [0.05, cup], rows: [[0.02, 0], [0.68, 0.5], [1.02, 0]], spin: rng() * TAU, jitter: 0.05, rng,
    color: (u) => (u < 0.3 ? base : u > 0.9 ? c : tone(c.clone(), 0, 0, -0.03)) });
  return merge(m, eyeDome(r * 0.24, r * 0.14, 3, eye, eye).translate(0, r * 0.03, 0));
}

defineAsset('flower.wild', {
  description: 'Loose spray of small white, yellow, blue and pink wildflowers on thin branching stems (~0.6 m).',
  radius: 0.2,
  params: {
    height: 0.63, // the seed varies it by about a fifth
    colors: ['#f4d25c', '#f7f4ea', '#88a5e4', '#f3a5bf', '#b8a0e2', '#fbf6e2'],
    eye: '#f6dc84',
    blossoms: [7, 8],
    size: 0.082, // blossom diameter
    stem: ['#4d7c48', '#8db169'],
    leaf: ['#4b7b4c', '#86ad63'],
  },
  ...farLevel((p, rng, level) => {
    const H = p.height * rng.range(0.82, 1.22), total = count(rng, p.blossoms), stems = Math.max(2, Math.round(total / 2)), a0 = rng() * TAU;
    const posy = new Posy(rng, level);
    // Two species mingle in one clump; every stem carries one colour.
    const species = [rng.pick(p.colors), rng.pick(p.colors)];
    let left = total;
    const bloom = (at, face, colour, scale) => {
      const c = vary(colour, rng, 0.01, 0.03, 0.03), own = makeRng(rng.int(1, 1e6)), r = p.size * 0.5 * scale * rng.range(0.85, 1.2);
      posy.head(at, face, r * 1.35, () => smallBlossom(r, c, p.eye, own, { cup: own.range(0.3, 0.9) }), c);
      left--;
    };
    for (let i = 0; i < stems && left > 0; i++) {
      const s = stand(rng, i, stems, H, { a0, low: 0.72, lean: [0.14, 0.36] }), colour = species[i % species.length];
      const path = posy.curve(s.base, s.top, 0.14, 2);
      posy.stem(path, 0.0048, p.stem);
      bloom(s.top, outward(rng, s.a, [0.5, 1.1]), colour, 1.1);
      const sides = i === stems - 1 ? left : Math.min(left, 1);
      for (let k = 0; k < sides; k++) {
        const from = pointAlong(path, rng.range(0.55, 0.85)), so = polar(s.a + (k % 2 ? 1 : -1) * rng.range(0.7, 1.6));
        const to = from.clone().addScaledVector(so, H * rng.range(0.1, 0.17)).add(v3(0, H * rng.range(0.08, 0.16), 0));
        if (!posy.far) posy.green.push(ribbon([from, to], { width: (t) => 0.004 * (1 - t), color: () => p.stem[1] }));
        bloom(to, UP.clone().addScaledVector(so, rng.range(0.4, 0.9)), colour, 0.9);
      }
    }
    posy.leaves(4, { length: H * 0.4, width: 0.03, rise: [0.6, 1.15], colors: p.leaf });
    return posy.done(H, 0.12, { up: 0.6 });
  }),
});

// ---------------------------------------------------------------- foxglove

defineAsset('flower.foxglove', {
  description: 'Foxglove spire (~1.1 m): a one-sided column of hanging bells, large below and shrinking to buds at the tip, over a leaf rosette.',
  radius: 0.22,
  params: {
    height: 1.1, // the seed varies it by about a sixth
    spires: [1, 2],
    bells: 8, // shared between the spires
    bell: ['#a8568f', '#dc93bf'], // crown -> flare
    lip: '#f3cfe0',
    stem: ['#557f4c', '#9cb67a'],
    leaf: ['#4a784c', '#85ab64'],
  },
  ...farLevel((p, rng, level) => {
    const H = p.height * rng.range(0.85, 1.18), n = Math.min(count(rng, p.spires), p.bells), a0 = rng() * TAU, posy = new Posy(rng, level);
    const ramp = colorRamp([[0, p.bell[0]], [0.6, p.bell[1]], [1, p.lip]]), mean = ramp(0.45);
    let left = p.bells;
    for (let i = 0; i < n; i++) {
      const a = a0 + i * 2.6 + rng.range(-0.4, 0.4), h = H * (i === 0 ? 1 : rng.range(0.55, 0.78));
      const top = polar(a).multiplyScalar(h * (i === 0 ? rng.range(0.02, 0.08) : rng.range(0.14, 0.24))).setY(h);
      const path = posy.curve(polar(a).multiplyScalar(0.012).setY(0), top, 0.08, 2);
      posy.stem(path, 0.011, p.stem);
      const nb = i === n - 1 ? left : Math.ceil(left * 0.62);
      left -= nb;
      const faceA = i === 0 ? rng() * TAU : a + rng.range(-0.6, 0.6), tint = rng.range(-1, 1);
      if (posy.far) {
        // The whole spire as two crossed spindles.
        const s0 = pointAlong(path, 0.42), s1 = pointAlong(path, 1), sm = s0.clone().lerp(s1, 0.35);
        for (const q of [0, Math.PI / 2]) posy.heads.push(ribbon([s0, sm, s1], { width: (t) => (t > 0.1 && t < 0.9 ? 0.1 * Math.sqrt(H) : 0), side: polar(faceA + q), color: () => mean }));
      }
      for (let k = 0; k < nb; k++) {
        const f = nb === 1 ? 0.5 : k / (nb - 1), at = pointAlong(path, lerp(nb > 3 ? 0.5 : 0.62, 0.92, f ** 0.9));
        const L = 0.086 * lerp(1.15, 0.5, f) * rng.range(0.92, 1.08) * (H / 1.1), R = L * 0.36;
        const ba = faceA + (k % 2 ? 1 : -1) * rng.range(0.15, 0.85), hang = polar(ba, -rng.range(0.4, 0.75));
        const spin = rng() * TAU;
        if (posy.far) continue;
        posy.heads.push(place(lathe([[0, 0], [R * 0.95, L * 0.4], [R * 1.35, L]], { segments: 5 }).shadeSmooth().colorBy((q) => tone(ramp(clamp(q.y / L)), tint * 0.01, 0, 0)), at.clone().addScaledVector(polar(ba), 0.004), hang, spin));
      }
      if (!posy.far) for (let k = 0; k < 3; k++) { // tight buds at the very tip
        const at = pointAlong(path, 0.92 + k * 0.04), d = polar(faceA + (k - 1) * 1.6, 0.35 + k * 0.4);
        posy.green.push(ribbon([at, at.clone().addScaledVector(d, 0.03 - k * 0.005)], { width: (t) => (t > 0.5 ? 0 : 0.016), color: (t) => toColor(p.stem[1]).clone().lerp(toColor(p.bell[1]), t * 0.7) }));
      }
    }
    posy.leaves(5, { length: H * 0.24, width: 0.075, rise: [0.35, 0.85], droop: 1.0, colors: p.leaf });
    return posy.done(H, 0.13, { up: 0.35 });
  }),
});
