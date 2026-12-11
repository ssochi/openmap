// Small vegetation: bushes, flowers, ferns, grass, reeds, mushrooms, lily pads.
// Every generator returns a PolyMesh standing on y = 0, centred on the origin.
// These are scattered by the thousands (GPU instancing), so triangle counts are
// kept deliberately low: thin parts are single ribbons / cut-out cards, stems are
// 3-sided tubes, round parts are coarse lathes with smooth shading.
import { Color, Matrix4, Quaternion, Vector3 } from 'three';
import { PolyMesh, Vert, icoSphere, lathe, merge, spline, sweep } from '../modeler/index.js';
import { TAU, clamp, color as toColor, colorRamp, lerp } from '../modeler/math.js';
import { defineAsset } from './registry.js';
import { blob, leafCards } from './parts.js';

const UP = new Vector3(0, 1, 0);
const v3 = (x, y, z) => new Vector3(x, y, z);

// ---------------------------------------------------------------- materials

const STEM = { foliage: true, wind: 1 };
const LEAF = { foliage: true, side: 'double', wind: 1 };
const PETAL = { foliage: true, side: 'double', alpha: 'petal', wind: 1 };
const SOLID = { wind: 1 };

// ---------------------------------------------------------------- helpers

/** Colour with a small random HSL shift (lively but coherent variation). */
function vary(c, rng, h = 0.02, s = 0.06, l = 0.05) {
  return toColor(c).clone().offsetHSL(rng.range(-h, h), rng.range(-s, s), rng.range(-l, l));
}

/** Rotate a part built around the origin (facing +Y) so +Y points along dir, spin about it, then move to pos. */
function place(mesh, pos, dir = UP, spin = 0, scale = 1) {
  const q = new Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
  q.multiply(new Quaternion().setFromAxisAngle(UP, spin));
  return mesh.applyMatrix(new Matrix4().compose(pos, q, new Vector3(scale, scale, scale)));
}

/** Count range helper: number or [min, max]. */
const count = (rng, c) => (Array.isArray(c) ? rng.int(c[0], c[1]) : c);

/**
 * A flat strip along a spine (grass blade, leaf, petal, frond card).
 *   width:  t => metres (0 at an end collapses it to a point)
 *   side:   Vector3 hint for the across direction (default: horizontal, perpendicular to the spine)
 *   cols:   1 (two edges) or 2 (edge / midrib / edge, the midrib lifted by `fold` * width)
 *   color:  (t, u) => colour (u = 0..1 across)
 * UVs: u across 0..1, v along the spine 0..1 (cut-out textures grow from v = 0).
 */
function ribbon(spine, { width = 0.05, side = null, cols = 1, fold = 0, color = null, mat = 0 } = {}) {
  const n = spine.length;
  const len = [0];
  for (let i = 1; i < n; i++) len.push(len[i - 1] + spine[i].distanceTo(spine[i - 1]));
  const total = len[n - 1] || 1;
  const wf = typeof width === 'function' ? width : () => width;
  const rows = [];
  for (let i = 0; i < n; i++) {
    const t = len[i] / total;
    const T = new Vector3().subVectors(spine[Math.min(i + 1, n - 1)], spine[Math.max(i - 1, 0)]).normalize();
    const S = side ? (typeof side === 'function' ? side(t, i) : side.clone()) : new Vector3().crossVectors(T, UP);
    S.addScaledVector(T, -S.dot(T));
    if (S.lengthSq() < 1e-10) S.set(1, 0, 0).addScaledVector(T, -T.x);
    S.normalize();
    const N = new Vector3().crossVectors(S, T).normalize();
    const w = wf(t);
    const P = spine[i];
    let row;
    if (w < 1e-5) row = [{ v: new Vert(P.clone()), u: 0.5 }];
    else if (cols === 2) {
      row = [
        { v: new Vert(P.clone().addScaledVector(S, -w / 2).addScaledVector(N, fold * w)), u: 0 },
        { v: new Vert(P.clone()), u: 0.5 },
        { v: new Vert(P.clone().addScaledVector(S, w / 2).addScaledVector(N, fold * w)), u: 1 },
      ];
    } else {
      row = [
        { v: new Vert(P.clone().addScaledVector(S, -w / 2)), u: 0 },
        { v: new Vert(P.clone().addScaledVector(S, w / 2)), u: 1 },
      ];
    }
    if (color) for (const c of row) c.v.col = toColor(color(t, c.u)).clone();
    rows.push({ row, t });
  }
  const m = new PolyMesh();
  for (let i = 0; i < n - 1; i++) {
    const A = rows[i].row, B = rows[i + 1].row, ta = rows[i].t, tb = rows[i + 1].t;
    if (A.length === 1 && B.length === 1) continue;
    if (A.length === 1) {
      for (let j = 0; j < B.length - 1; j++) m.addFace([A[0].v, B[j + 1].v, B[j].v], { mat, uv: [[0.5, ta], [B[j + 1].u, tb], [B[j].u, tb]] });
    } else if (B.length === 1) {
      for (let j = 0; j < A.length - 1; j++) m.addFace([A[j].v, A[j + 1].v, B[0].v], { mat, uv: [[A[j].u, ta], [A[j + 1].u, ta], [0.5, tb]] });
    } else {
      for (let j = 0; j < A.length - 1; j++) {
        m.addFace([A[j].v, A[j + 1].v, B[j + 1].v, B[j].v], { mat, uv: [[A[j].u, ta], [A[j + 1].u, ta], [B[j + 1].u, tb], [B[j].u, tb]] });
      }
    }
  }
  return m;
}

/** Points along a curving path: start, initial direction, length, per-step pitch change (negative = droops). */
function arc(start, dir, length, steps, { droop = 0, curl = null } = {}) {
  const pts = [start.clone()];
  const d = dir.clone().normalize();
  const p = start.clone();
  const step = length / steps;
  const axis = new Vector3();
  for (let i = 0; i < steps; i++) {
    p.addScaledVector(d, step);
    pts.push(p.clone());
    // Pitch the direction downward around the horizontal axis perpendicular to it.
    axis.crossVectors(d, UP);
    if (axis.lengthSq() < 1e-8) axis.set(1, 0, 0);
    axis.normalize();
    const k = typeof curl === 'function' ? curl(i / steps) : 1;
    d.applyAxisAngle(axis, -droop * k).normalize();
  }
  return pts;
}

/** Thin stem tube (3 sides, open) through points. */
function stem(pts, r0, r1, colors, sides = 3) {
  const m = sweep(pts, { radius: (t) => lerp(r0, r1, t), sides, caps: false });
  if (colors) {
    const ramp = colorRamp([[0, colors[0]], [1, colors[1]]]);
    const y0 = pts[0].y, y1 = pts[pts.length - 1].y;
    m.colorBy((p) => ramp(clamp((p.y - y0) / Math.max(y1 - y0, 1e-4))));
  }
  return m.shadeSmooth();
}

/** Flat fan polygon (centre + rim) with a centre colour and a rim colour, facing +Y. */
function fan(rim, { centerY = 0, center = '#fff', edge = '#fff', mat = 0 } = {}) {
  const m = new PolyMesh();
  const c = new Vert(v3(0, centerY, 0));
  c.col = toColor(center).clone();
  const verts = rim.map(([x, y, z]) => {
    const v = new Vert(v3(x, y, z));
    v.col = toColor(edge).clone();
    return v;
  });
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i], b = verts[(i + 1) % verts.length];
    // rim is counter-clockwise seen from above (+Y) -> [c, a, b] faces up
    m.addFace([c, a, b], { mat });
  }
  return m;
}

/** Rim points of a regular polygon in the XZ plane, counter-clockwise from above. */
function ring(r, k, y = 0, phase = 0) {
  return Array.from({ length: k }, (_, i) => {
    const a = phase - (i / k) * TAU; // decreasing angle in (x, z) = CCW from +Y
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
}

/** Snap anything that dipped below the ground (stem rings, tilted cards) back onto y = 0. */
const grounded = (mesh) => mesh.warp((p) => { if (p.y < 0) p.y = 0; });

/** Wind weights rising with height: w = tip * (y / h) ^ pow (also grounds the mesh). */
const windUp = (mesh, h, tip, pow = 1.5) => grounded(mesh).wind((p) => tip * clamp(p.y / h) ** pow);

/** Basal leaves fanned around the origin (cheap strap/lance leaves). */
function basalLeaves(rng, n, { length, width, rise = [0.5, 0.9], droop = 0.35, colors, steps = 2, fold = 0 }) {
  const out = [];
  const a0 = rng() * TAU;
  const ramp = colorRamp([[0, colors[0]], [1, colors[1]]]);
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * TAU + rng.range(-0.4, 0.4);
    const e = rng.range(rise[0], rise[1]);
    const dir = v3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    const L = length * rng.range(0.75, 1.15);
    const pts = arc(v3(Math.cos(a) * 0.01, 0, Math.sin(a) * 0.01), dir, L, steps, { droop: droop / steps * 2 });
    const W = width * rng.range(0.8, 1.2);
    const tint = rng.range(-0.04, 0.04);
    out.push(ribbon(pts, {
      width: (t) => W * Math.sin(Math.PI * clamp(0.18 + t * 0.82)) ** 0.7 * (t >= 1 ? 0 : 1),
      cols: fold ? 2 : 1,
      fold,
      color: (t) => ramp(t).offsetHSL(tint, 0, tint),
    }));
  }
  return merge(out).setNormals([0, 1, 0], { blend: 0.6 });
}

// =================================================================== bushes

/** Leafy shrub core + leaf cards. Returns { parts, blobs, h, top } so variants can decorate it. */
function shrub(p, rng) {
  const h = p.height * rng.range(0.88, 1.12);
  const R = p.spread * rng.range(0.9, 1.1);
  const blobs = [];
  // Main mass plus satellite lobes for a lumpy, hand-sculpted silhouette.
  const main = blob({ radius: R * 0.82, squash: (h * 0.55) / (R * 0.82), detail: 2, noise: 0.22, seed: rng.int(1, 999) })
    .rotateY(rng() * TAU).translate(0, h * 0.5, 0);
  blobs.push(main);
  const lobes = rng.int(2, 4);
  const a0 = rng() * TAU;
  for (let i = 0; i < lobes; i++) {
    const a = a0 + (i / lobes) * TAU + rng.range(-0.5, 0.5);
    const r = R * rng.range(0.42, 0.56);
    const d = R * rng.range(0.42, 0.6);
    blobs.push(blob({ radius: r, squash: rng.range(0.75, 0.95), detail: 1, noise: 0.25, seed: rng.int(1, 999) })
      .translate(Math.cos(a) * d, r * 0.75 + rng.range(0, h * 0.12), Math.sin(a) * d));
  }
  const core = merge(blobs);
  // Flatten the bottom onto the ground (a shrub sits, it does not balance on a point).
  core.warp((q) => { if (q.y < h * 0.08) q.y = h * 0.08 - (h * 0.08 - q.y) * 0.25; });
  const b0 = core.bounds();
  core.translate(0, -b0.min.y, 0);
  const cards = p.cards > 0
    ? leafCards(core, { count: Math.round(130 * p.cards), size: R * 0.6, sizeJitter: 0.3, tilt: 1.0, lift: 0.07, seed: rng.int(1, 999), minY: h * 0.12 })
    : null;
  const b = core.bounds();
  const center = v3(0, b.max.y * 0.42, 0);
  const seed = rng.int(1, 999);
  const ramp = colorRamp([[0, p.leaves[0]], [0.55, p.leaves[1]], [1, p.leaves[2]]]);
  const shade = (m, k = 1) => {
    m.spherizeNormals({ center, blend: 0.8 });
    m.colorBy((q) => ramp(clamp(q.y / b.max.y)).multiplyScalar(k));
    m.colorNoise({ amount: 0.1, scale: 2.2, seed });
    m.wind((q) => p.sway * clamp(q.y / b.max.y) ** 1.2);
    return m;
  };
  // The core reads as the shadowed interior; the cards carry the lit silhouette.
  const parts = [shade(core, p.cards > 0 ? 0.8 : 1).material({ foliage: true, wind: 1 })];
  if (cards) {
    cards.warp((q) => { if (q.y < 0.01) q.y = 0.01; });
    parts.push(shade(cards).material({ foliage: true, alpha: 'leaf', side: 'double', wind: 1 }));
  }
  return { parts, core, h: b.max.y, R, center };
}

const BUSH_PARAMS = {
  height: 1.15, // metres
  spread: 0.62, // radius of the main mass
  leaves: ['#2c6127', '#4f9a35', '#a3d158'], // shade, mid, sunlit
  cards: 1, // leaf-card density (0 = smooth blobs only)
  sway: 0.08, // wind weight at the top
};

defineAsset('bush.round', {
  description: 'Dense, rounded leafy shrub (~1.2 m) with a fluffy leaf-card silhouette.',
  radius: 0.8,
  params: { ...BUSH_PARAMS },
  build(p, rng) {
    return merge(shrub(p, rng).parts);
  },
});

/** Points on the outside of the shrub where decorations (berries, blossoms) can sit. */
function shrubSpots(core, rng, n, { minY = 0.2, lift = 0.06, minDistance = 0.08 } = {}) {
  const b = core.bounds();
  const c = v3(0, b.max.y * 0.4, 0);
  // Candidate faces: outward-facing ones above minY (hidden overlaps between lobes are skipped).
  const cands = [];
  for (const f of core.faces) {
    const fc = f.center(new Vector3());
    if (fc.y < b.max.y * minY) continue;
    const nrm = f.normal(new Vector3());
    const out = fc.clone().sub(c).normalize();
    if (nrm.dot(out) < 0.3) continue;
    cands.push({ p: fc, n: out.lerp(nrm, 0.5).normalize() });
  }
  const spots = [];
  for (let guard = 0; spots.length < n && guard < n * 40 && cands.length; guard++) {
    const s = cands[Math.floor(rng() * cands.length)];
    const p = s.p.clone().addScaledVector(s.n, lift);
    if (spots.some((o) => o.p.distanceTo(p) < minDistance)) continue;
    spots.push({ p, n: s.n });
  }
  return spots;
}

defineAsset('bush.berry', {
  description: 'Rounded shrub dotted with clusters of glossy berries (berry colour is a param).',
  radius: 0.8,
  params: { ...BUSH_PARAMS, height: 1.0, leaves: ['#24522a', '#3f8236', '#86bd4e'], cards: 0.85, berry: '#e0263f', berries: 12, berrySize: 0.04 },
  build(p, rng) {
    const s = shrub(p, rng);
    const spots = shrubSpots(s.core, rng, p.berries, { minY: 0.22, lift: 0.08 + p.berrySize, minDistance: p.spread * 0.2 });
    const berries = [];
    const base = toColor(p.berry);
    for (const sp of spots) {
      const k = rng.int(2, 3);
      for (let i = 0; i < k; i++) {
        const r = p.berrySize * rng.range(0.8, 1.15);
        const off = new Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize().multiplyScalar(p.berrySize * 1.1);
        const c = base.clone().offsetHSL(rng.range(-0.015, 0.015), 0, rng.range(-0.08, 0.04));
        const hi = c.clone().offsetHSL(0, -0.05, 0.18);
        const lo = c.clone().multiplyScalar(0.55);
        const m = icoSphere({ radius: r, subdivisions: 0 }).rotateY(rng() * TAU).shadeSmooth()
          .colorBy((q) => (q.y > 0 ? c.clone().lerp(hi, q.y / r) : c.clone().lerp(lo, -q.y / r)))
          .translate(sp.p.x + off.x, sp.p.y + off.y, sp.p.z + off.z);
        berries.push(m);
      }
    }
    const bm = merge(berries);
    bm.wind((q) => p.sway * clamp(q.y / s.h) ** 1.2).material({ wind: 1 });
    return merge(...s.parts, bm);
  },
});

/** Blossom of petal cut-out cards radiating from the centre, facing +Y, radius 1. */
function blossom(petals, eye, petal, rng, cup = 0.15) {
  // only two rows of vertices per petal: the base row carries a hint of the eye colour
  const ramp = colorRamp([[0, toColor(petal).clone().lerp(toColor(eye), 0.4)], [1, toColor(petal).clone().offsetHSL(0, 0, 0.03)]]);
  const out = [];
  const a0 = rng() * TAU;
  for (let k = 0; k < petals; k++) {
    const a = a0 + (k / petals) * TAU;
    const dir = v3(Math.cos(a), 0, Math.sin(a));
    out.push(ribbon([v3(0, 0.02, 0), dir.clone().setY(cup)], { width: 0.95, side: v3(-dir.z, 0, dir.x), color: (t) => ramp(t) }));
  }
  return merge(out);
}

defineAsset('bush.flowering', {
  description: 'Rounded shrub covered in five-petal blossoms (blossom colour is a param).',
  radius: 0.8,
  params: { ...BUSH_PARAMS, leaves: ['#2a5e2c', '#4b9238', '#98c955'], blossom: '#ff5aa5', eye: '#ffe9a8', blossoms: 30, blossomSize: 0.08 },
  build(p, rng) {
    const s = shrub(p, rng);
    const spots = shrubSpots(s.core, rng, p.blossoms, { minY: 0.2, lift: 0.1, minDistance: p.blossomSize * 1.8 });
    const parts = spots.map((sp) => {
      const c = vary(p.blossom, rng, 0.015, 0.05, 0.06);
      const m = blossom(5, p.eye, c, rng);
      return place(m, sp.p, sp.n.clone().lerp(UP, 0.35), 0, p.blossomSize * rng.range(0.8, 1.2));
    });
    const bm = merge(parts).setNormals([0, 1, 0], { blend: 0.5 });
    bm.wind((q) => p.sway * clamp(q.y / s.h) ** 1.2).material(PETAL);
    return merge(...s.parts, bm);
  },
});

// =================================================================== flowers

/** A stem that leans out and curves up toward `top`. */
function flowerStemPath(base, top, rng, bow = 0.25) {
  const mid = base.clone().lerp(top, 0.55);
  const side = v3(rng.range(-1, 1), 0, rng.range(-1, 1)).normalize().multiplyScalar(base.distanceTo(top) * bow * rng.range(-0.3, 0.3));
  mid.add(side);
  return [base, mid, top];
}

defineAsset('flower.daisy', {
  description: 'Clump of white daisies with golden centres (~0.35 m).',
  radius: 0.15,
  params: {
    height: 0.35,
    flowers: [3, 4],
    petals: 11,
    petal: '#fdfdf6',
    petalTip: '#ffffff',
    petalBase: '#e9e6c8',
    center: '#f6b81c',
    head: 0.115, // flower-head diameter (a little exaggerated so it reads from afar)
    stem: ['#4f8a32', '#86b84c'],
    leaf: ['#3a752a', '#6fa843'],
  },
  build(p, rng) {
    const parts = [];
    const n = count(rng, p.flowers);
    const a0 = rng() * TAU;
    const H = p.height;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU + rng.range(-0.5, 0.5);
      const d = i === 0 ? 0 : rng.range(0.03, 0.08);
      const base = v3(Math.cos(a) * d * 0.4, 0, Math.sin(a) * d * 0.4);
      const h = H * (i === 0 ? 1 : rng.range(0.65, 0.95));
      const top = v3(Math.cos(a) * (d + h * 0.18), h, Math.sin(a) * (d + h * 0.18));
      const path = [base, base.clone().lerp(top, 0.5), top];
      parts.push(stem([base, top], 0.0045, 0.003, p.stem).material(STEM));
      // Head: slim petals radiating from a domed golden centre, facing up and out.
      const D = p.head * rng.range(0.85, 1.15);
      const pc = p.petals;
      const petals = [];
      const ramp = colorRamp([[0, p.petalBase], [0.35, p.petal], [1, p.petalTip]]);
      for (let k = 0; k < pc; k++) {
        const pa = (k / pc) * TAU + rng.range(-0.1, 0.1);
        const dir = v3(Math.cos(pa), 0, Math.sin(pa));
        const droop = rng.range(-0.05, 0.12) * D;
        const spine = [dir.clone().multiplyScalar(D * 0.02).setY(D * 0.02), dir.clone().multiplyScalar(D * 0.55).setY(-droop)];
        petals.push(ribbon(spine, { width: D * 0.38, side: v3(-Math.sin(pa), 0, Math.cos(pa)), color: (t) => ramp(t) }));
      }
      const head = merge(petals).setNormals([0, 1, 0], { blend: 0.8 }).material(PETAL);
      const disc = fan(ring(D * 0.17, 5, D * 0.03), { centerY: D * 0.11, center: toColor(p.center).clone().offsetHSL(-0.02, 0, -0.06), edge: p.center })
        .shadeSmooth().material({ foliage: true, wind: 1 });
      const dir = top.clone().sub(path[1]).normalize().lerp(UP, 0.45).normalize();
      parts.push(place(merge(head, disc), top, dir, rng() * TAU));
    }
    parts.push(basalLeaves(rng, 3, { length: H * 0.28, width: 0.04, rise: [0.3, 0.6], droop: 0.5, colors: p.leaf, steps: 3 }).material(LEAF));
    return windUp(merge(parts), H, 0.1);
  },
});

defineAsset('flower.poppy', {
  description: 'Red field poppies: cup-shaped flowers with dark hearts on wiry stems (~0.45 m).',
  radius: 0.15,
  params: {
    height: 0.45,
    flowers: [2, 3],
    petal: ['#9e0c26', '#e81636'], // base -> rim
    heart: '#1c1412',
    pod: '#5d6e3a',
    head: 0.1,
    stem: ['#4a7a30', '#7fa850'],
    leaf: ['#4b7a3a', '#7ca35a'],
  },
  build(p, rng) {
    const parts = [];
    const n = count(rng, p.flowers);
    const a0 = rng() * TAU;
    const H = p.height;
    const petalRamp = colorRamp([[0, p.heart], [0.14, p.heart], [0.3, p.petal[0]], [1, p.petal[1]]]);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU + rng.range(-0.4, 0.4);
      const d = i === 0 ? 0 : rng.range(0.03, 0.07);
      const base = v3(Math.cos(a) * d * 0.3, 0, Math.sin(a) * d * 0.3);
      const h = H * (i === 0 ? 1 : rng.range(0.7, 0.92));
      const top = v3(Math.cos(a) * (d + h * 0.15), h, Math.sin(a) * (d + h * 0.15));
      const path = flowerStemPath(base, top, rng, 0.12);
      parts.push(stem(path, 0.004, 0.003, p.stem).material(STEM));
      const D = p.head * rng.range(0.85, 1.15);
      const open = rng.range(0.85, 1.15);
      const petals = [];
      const pa0 = rng() * TAU;
      const tint = rng.range(0, 0.012);
      for (let k = 0; k < 4; k++) {
        const pa = pa0 + (k / 4) * TAU;
        const r = k % 2 ? 1 : 0.94; // alternate layers so overlaps do not z-fight
        const dir = v3(Math.cos(pa), 0, Math.sin(pa));
        const at = (rr, y) => dir.clone().multiplyScalar(rr * D * r * open).setY(y * D);
        const spine = [at(0.03, 0), at(0.25, 0.15), at(0.46, 0.42), at(0.5 + 0.05 * open, 0.62)];
        const wProfile = [0.14, 0.58, 0.82, 0.5];
        petals.push(ribbon(spine, {
          width: (t) => D * r * wProfile[Math.min(3, Math.round(t * 3))],
          side: v3(-Math.sin(pa), 0, Math.cos(pa)),
          color: (t) => petalRamp(t).offsetHSL(tint, 0, 0),
        }));
      }
      const cup = merge(petals).shadeSmooth();
      cup.spherizeNormals({ center: [0, -D * 0.2, 0], blend: 0.55 });
      const heart = fan(ring(D * 0.07, 5, D * 0.08), { centerY: D * 0.14, center: p.pod, edge: p.heart }).material({ foliage: true, wind: 1 });
      const dir = top.clone().sub(path[1]).normalize().lerp(UP, 0.6).normalize();
      parts.push(place(merge(cup.material(LEAF), heart), top, dir, rng() * TAU));
    }
    if (n < 3) {
      // A nodding bud on its own stem.
      const a = a0 + rng.range(2, 4);
      const h = H * rng.range(0.55, 0.75);
      const top = v3(Math.cos(a) * h * 0.22, h, Math.sin(a) * h * 0.22);
      const tip = top.clone().add(v3(Math.cos(a) * 0.025, -0.03, Math.sin(a) * 0.025));
      const path = [v3(0, 0, 0), v3(Math.cos(a) * h * 0.08, h * 0.6, Math.sin(a) * h * 0.08), top, tip];
      parts.push(stem(path, 0.0035, 0.0025, p.stem).material(STEM));
      const bud = lathe([[0.0, -0.035], [0.014, -0.022], [0.012, -0.006], [0, 0]], { segments: 5 })
        .colorBy((q) => (q.y < -0.026 ? '#a83a2a' : p.stem[1])).shadeSmooth();
      parts.push(place(bud, tip, v3(Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6), 0).material({ foliage: true, wind: 1 }));
    }
    parts.push(basalLeaves(rng, 3, { length: H * 0.3, width: 0.03, rise: [0.4, 0.8], droop: 0.6, colors: p.leaf, fold: 0.12 }).material(LEAF));
    return windUp(merge(parts), H, 0.11);
  },
});

defineAsset('flower.bluebell', {
  description: 'Arched stems hung with drooping blue bells that glow softly (~0.4 m).',
  radius: 0.15,
  params: {
    height: 0.4,
    stems: [2, 3],
    bell: ['#2f3fb8', '#7d8cff'], // inside/top -> flared rim
    glow: '#3f56ff',
    glowIntensity: 0.35, // 0 = no glow
    stem: ['#3f7a35', '#6d9e4a'],
    leaf: ['#2f6a2e', '#5d9a45'],
  },
  build(p, rng) {
    const parts = [];
    const n = count(rng, p.stems);
    const H = p.height;
    const a0 = rng() * TAU;
    const bellsTotal = n >= 3 ? 4 : 6;
    let left = bellsTotal;
    const bellMat = { foliage: true, side: 'double', wind: 1 };
    if (p.glowIntensity > 0) Object.assign(bellMat, { emissive: p.glow, emissiveIntensity: p.glowIntensity });
    const bellRamp = colorRamp([[0, p.bell[0]], [1, p.bell[1]]]);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU + rng.range(-0.4, 0.4);
      const h = H * (i === 0 ? 1 : rng.range(0.7, 0.9));
      const out = v3(Math.cos(a), 0, Math.sin(a));
      const reach = h * rng.range(0.32, 0.45);
      // Rises, arches over and nods at the tip.
      const ctrl = [
        v3(0, 0, 0),
        out.clone().multiplyScalar(reach * 0.12).setY(h * 0.55),
        out.clone().multiplyScalar(reach * 0.55).setY(h * 0.95),
        out.clone().multiplyScalar(reach).setY(h * 0.8),
      ];
      const path = spline(ctrl, 6);
      parts.push(stem(path, 0.0035, 0.002, p.stem).material(STEM));
      // Bells hang along the arch, largest at the bottom of the run.
      const nb = i === n - 1 ? left : Math.max(1, Math.min(left - (n - 1 - i), Math.ceil(left / (n - i)) + rng.int(0, 1)));
      left -= nb;
      for (let k = 0; k < nb; k++) {
        const t = lerp(0.55, 1, nb === 1 ? 1 : k / (nb - 1));
        const at = pointAlong(path, t);
        const sz = lerp(1.15, 0.75, k / Math.max(1, nb - 1)) * rng.range(0.9, 1.1);
        const L = 0.04 * sz, R = 0.021 * sz;
        const bell = lathe([[R * 1.3, -L], [R * 0.86, -L * 0.34], [0, 0]], { segments: 5 }).shadeSmooth()
          .colorBy((q) => bellRamp(clamp(-q.y / L)));
        bell.spherizeNormals({ center: [0, -L * 0.6, 0], blend: 0.5 });
        const side = v3(-out.z, 0, out.x).multiplyScalar(rng.sign() * 0.25);
        const hang = v3(0, -1, 0).add(out.clone().multiplyScalar(0.2)).add(side);
        // the bell is built hanging from its top; orient its +Y (attachment) against the hang direction
        parts.push(place(bell, at.clone().add(v3(0, -0.004, 0)), hang.clone().negate(), rng() * TAU).material(bellMat));
      }
    }
    parts.push(basalLeaves(rng, 2, { length: H * 0.6, width: 0.018, rise: [0.8, 1.15], droop: 0.8, colors: p.leaf }).material(LEAF));
    return windUp(merge(parts), H, 0.1);
  },
});

/** Point at fraction t (by arc length) along a polyline. */
function pointAlong(pts, t) {
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const L = len[len.length - 1] * clamp(t);
  for (let i = 1; i < pts.length; i++) {
    if (len[i] >= L) return pts[i - 1].clone().lerp(pts[i], (L - len[i - 1]) / Math.max(len[i] - len[i - 1], 1e-9));
  }
  return pts[pts.length - 1].clone();
}

/** A tiny star blossom: rosette cut-out card as a 4-triangle fan (eye colour in the middle). */
function rosette(size, eye, petal) {
  const m = new PolyMesh();
  const c = new Vert(v3(0, size * 0.08, 0));
  c.col = toColor(petal).clone().lerp(toColor(eye), 0.3);
  const s = size / 2;
  const corners = [[-s, -s, 0, 0], [-s, s, 0, 1], [s, s, 1, 1], [s, -s, 1, 0]].map(([x, z, u, v]) => {
    const vv = new Vert(v3(x, 0, z));
    vv.col = toColor(petal).clone();
    return { v: vv, uv: [u, v] };
  });
  for (let i = 0; i < 4; i++) {
    const a = corners[i], b = corners[(i + 1) % 4];
    m.addFace([c, a.v, b.v], { uv: [[0.5, 0.5], a.uv, b.uv] });
  }
  return m;
}

defineAsset('flower.wild', {
  description: 'Low cushion of tiny mixed-colour wildflowers (~0.25 m).',
  radius: 0.18,
  params: {
    height: 0.25,
    colors: ['#ffd02a', '#ff6a9e', '#ffffff', '#a47aff', '#ff8a2a'],
    eye: '#fff3a0',
    blossoms: [9, 12],
    size: 0.075, // blossom diameter
    stem: ['#4a8a33', '#82b84e'],
    leaf: ['#3a742c', '#78b04a'],
  },
  build(p, rng) {
    const parts = [];
    const H = p.height;
    const n = count(rng, p.blossoms);
    // Colours come in small runs so the patch reads as a few species mingling.
    const palette = [...p.colors];
    let colour = rng.pick(palette);
    const cards = [];
    for (let i = 0; i < n; i++) {
      if (rng.chance(0.45)) colour = rng.pick(palette);
      const a = rng() * TAU;
      const d = Math.sqrt(rng()) * 0.15;
      // dome-shaped cushion: higher in the middle, low at the rim
      const h = H * (1 - 0.55 * (d / 0.15) ** 2) * rng.range(0.75, 1);
      const base = v3(Math.cos(a) * d * 0.3, 0, Math.sin(a) * d * 0.3);
      const top = v3(Math.cos(a) * d, h, Math.sin(a) * d);
      parts.push(stem([base, top], 0.002, 0.0015, p.stem).material(STEM));
      const pc = vary(colour, rng, 0.012, 0.04, 0.04);
      const tilt = v3(Math.cos(a) * 0.6 * d / 0.15, 1, Math.sin(a) * 0.6 * d / 0.15);
      cards.push(place(rosette(p.size * rng.range(0.8, 1.2), p.eye, pc), top, tilt, rng() * TAU));
    }
    parts.push(merge(cards).setNormals([0, 1, 0], { blend: 0.7 }).material({ foliage: true, side: 'double', alpha: 'leaf', wind: 1 }));
    parts.push(basalLeaves(rng, rng.int(6, 7), { length: H * 0.6, width: 0.05, rise: [0.4, 0.95], droop: 0.7, colors: p.leaf, steps: 3 }).material(LEAF));
    return windUp(merge(parts), H, 0.07);
  },
});

// =================================================================== ferns, grass, reeds

defineAsset('fern', {
  description: 'Rosette of arching, feathery fern fronds (~0.6 m).',
  radius: 0.4,
  params: {
    height: 0.6,
    fronds: [7, 10],
    colors: ['#24512a', '#4f8f36', '#95c752'], // base, mid, tips
  },
  build(p, rng) {
    const H = p.height;
    const n = count(rng, p.fronds);
    const a0 = rng() * TAU;
    const fronds = [];
    const ramp = colorRamp([[0, p.colors[0]], [0.45, p.colors[1]], [1, p.colors[2]]]);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU + rng.range(-0.25, 0.25);
      const young = i < 2; // a couple of upright inner fronds
      const e = young ? rng.range(1.2, 1.38) : rng.range(0.85, 1.12);
      const L = H * (young ? rng.range(0.95, 1.1) : rng.range(1.0, 1.25));
      const dir = v3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
      const pts = arc(v3(Math.cos(a) * 0.02, 0.01, Math.sin(a) * 0.02), dir, L, 5, { droop: young ? 0.14 : rng.range(0.24, 0.32) });
      const W = L * rng.range(0.74, 0.84); // the cut-out leaflets fill only ~half the card width
      const tint = rng.range(-0.025, 0.025), lt = rng.range(-0.05, 0.04);
      fronds.push(ribbon(pts, {
        width: (t) => W * (1 - 0.35 * t),
        // keep the leaflets roughly level, with a slight roll for liveliness
        side: v3(-Math.sin(a), rng.range(-0.15, 0.15), Math.cos(a)),
        color: (t) => ramp(t).offsetHSL(tint, 0, lt),
      }));
    }
    const m = merge(fronds);
    m.spherizeNormals({ center: [0, -H * 0.3, 0], blend: 0.75 });
    m.wind((q) => 0.12 * clamp(Math.hypot(q.x, q.z) / (H * 0.9)) ** 1.3 + 0.03 * clamp(q.y / H));
    return grounded(m).material({ foliage: true, side: 'double', alpha: 'fern', wind: 1 });
  },
});

defineAsset('grass.tuft', {
  description: 'Tall wild-grass clump with arching blades and a few seed heads (~0.7 m).',
  radius: 0.2,
  params: {
    height: 0.7,
    blades: [14, 18],
    colors: ['#2f6324', '#6aa23a', '#c8d873'], // base, mid, tips
    seedHeads: [2, 3],
    seedColor: '#d9c98a', // seed heads (not called 'seed': that name is reserved for the build seed)
  },
  build(p, rng) {
    const H = p.height;
    const blades = [];
    const n = count(rng, p.blades);
    const a0 = rng() * TAU;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU * 2.0 + rng.range(-0.3, 0.3);
      const lean = rng.range(0.08, 0.55) * (i % 3 === 0 ? 1.4 : 1);
      const L = H * rng.range(0.55, 1) * (1 - lean * 0.35);
      const dir = v3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean));
      const r0 = rng.range(0, 0.035);
      const pts = arc(v3(Math.cos(a) * r0, 0, Math.sin(a) * r0), dir, L, 3, { droop: lean * 0.55 + 0.06 });
      const W = rng.range(0.016, 0.026);
      const dry = rng.chance(0.2) ? rng.range(0.1, 0.25) : 0;
      const ramp = colorRamp([[0, p.colors[0]], [0.5, p.colors[1]], [1, p.colors[2]]]);
      const tint = rng.range(-0.02, 0.02);
      blades.push(ribbon(pts, {
        width: (t) => (t >= 0.999 ? 0 : W * (1 - t * 0.55)),
        side: v3(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(UP, rng.range(-0.5, 0.5)),
        color: (t) => ramp(t).lerp(toColor(p.seedColor), dry * t).offsetHSL(tint, 0, 0),
      }));
    }
    const grass = merge(blades).setNormals([0, 1, 0], { blend: 0.7 }).material(LEAF);
    const parts = [grass];
    const heads = count(rng, p.seedHeads);
    for (let i = 0; i < heads; i++) {
      const a = rng() * TAU;
      const lean = rng.range(0.05, 0.25);
      const h = H * rng.range(1.0, 1.2);
      const top = v3(Math.cos(a) * h * Math.sin(lean), h * Math.cos(lean), Math.sin(a) * h * Math.sin(lean));
      parts.push(stem([v3(0, 0, 0), top], 0.003, 0.0015, [p.colors[1], p.seedColor]).material(STEM));
      const dir = top.clone().normalize();
      const len = H * rng.range(0.14, 0.2);
      const hp = [top.clone().addScaledVector(dir, -len * 0.1), top.clone().addScaledVector(dir, len * 0.5), top.clone().addScaledVector(dir, len)];
      const ramp = colorRamp([[0, toColor(p.seedColor).clone().multiplyScalar(0.8)], [1, p.seedColor]]);
      for (const rot of [0, Math.PI / 2]) {
        const sd = v3(-Math.sin(a + rot), 0, Math.cos(a + rot));
        parts.push(ribbon(hp, { width: (t) => (t >= 0.999 ? 0 : 0.022 * Math.sin(Math.PI * (0.25 + t * 0.6))), side: sd, color: (t) => ramp(t) })
          .setNormals([0, 1, 0], { blend: 0.6 }).material(LEAF));
      }
    }
    return windUp(merge(parts), H, 0.12, 1.6);
  },
});

defineAsset('reed.cattail', {
  description: 'Lakeside reeds: long strap leaves with brown cattail spikes (~1.6 m).',
  radius: 0.25,
  params: {
    height: 1.6,
    leaves: [5, 7],
    stems: [2, 3],
    colors: ['#3b6a2c', '#6b9a3e', '#b7c46a'], // base, mid, tips
    head: ['#4a2f1c', '#7a4f2e'],
  },
  build(p, rng) {
    const H = p.height;
    const parts = [];
    const ramp = colorRamp([[0, p.colors[0]], [0.55, p.colors[1]], [1, p.colors[2]]]);
    const n = count(rng, p.leaves);
    const a0 = rng() * TAU;
    const leaves = [];
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU + rng.range(-0.3, 0.3);
      const lean = rng.range(0.05, 0.3);
      const L = H * rng.range(0.6, 0.95);
      const dir = v3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean));
      const r0 = rng.range(0.01, 0.05);
      const flop = rng.chance(0.35) ? rng.range(0.14, 0.26) : rng.range(0.02, 0.08);
      const pts = arc(v3(Math.cos(a) * r0, 0, Math.sin(a) * r0), dir, L, 4, { droop: flop, curl: (t) => t * 2 });
      const W = rng.range(0.022, 0.032);
      leaves.push(ribbon(pts, {
        width: (t) => (t >= 0.999 ? 0 : W * (1 - t * 0.4)),
        side: v3(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(UP, rng.range(-0.6, 0.6)),
        color: (t) => ramp(t),
      }));
    }
    parts.push(merge(leaves).setNormals([0, 1, 0], { blend: 0.55 }).material(LEAF));
    const k = count(rng, p.stems);
    const headRamp = colorRamp([[0, p.head[0]], [1, p.head[1]]]);
    for (let i = 0; i < k; i++) {
      const a = a0 + rng.range(0, TAU);
      const lean = rng.range(0.02, 0.1);
      const h = H * (i === 0 ? 1 : rng.range(0.8, 0.95));
      const dir = v3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean));
      const r0 = rng.range(0, 0.03);
      const base = v3(Math.cos(a) * r0, 0, Math.sin(a) * r0);
      const hh = H * 0.13, hr = 0.022;
      const headAt = base.clone().addScaledVector(dir, h - hh * 1.6);
      parts.push(stem([base, headAt], 0.006, 0.005, [p.colors[0], p.colors[1]]).material(STEM));
      const head = lathe([[0, 0], [hr, hh * 0.1], [hr * 0.92, hh * 0.9], [0, hh]], { segments: 6 }).shadeSmooth()
        .colorBy((q) => headRamp(clamp(q.y / hh) * 0.6 + 0.2 + (q.x > 0 ? 0.15 : 0)));
      parts.push(place(head, headAt, dir, rng() * TAU).material(SOLID));
      const spikeBase = headAt.clone().addScaledVector(dir, hh * 0.95);
      parts.push(stem([spikeBase, spikeBase.clone().addScaledVector(dir, hh * 0.6)], 0.003, 0.0004, [p.colors[1], p.colors[2]]).material(STEM));
    }
    return windUp(merge(parts), H, 0.13, 1.8);
  },
});

// =================================================================== mushrooms

/**
 * One mushroom: stem + cap (lathes). cap shape: 'dome' | 'cone' | 'flat'.
 * The gill underside is a separate lathe so the cap colour stays crisp right up to the rim.
 * stemPts 2 | 3 (3 adds a gentle bulge), capPts 2 (cone) | 3 (rounded).
 */
function mushroom({ h, R, stemR, capH, segs, shape = 'dome', capColors, under, stemColor, stemPts = 3, capPts = 3 }) {
  const capY = h - capH;
  const sp = stemPts === 3
    ? [[stemR * 1.3, 0], [stemR, h * 0.45], [stemR * 0.85, capY + capH * 0.3]]
    : [[stemR * 1.2, 0], [stemR * 0.85, capY + capH * 0.3]];
  const stemM = lathe(sp, { segments: Math.max(5, segs - 2) })
    .colorBy((q) => toColor(stemColor).clone().multiplyScalar(lerp(0.75, 1, clamp(q.y / capY))))
    .shadeSmooth();
  const k = shape === 'cone' ? [0.42, 0.78] : shape === 'flat' ? [0.8, 0.75] : [0.74, 0.7];
  const rimY = shape === 'flat' ? capY + capH * 0.08 : capY;
  const top = capPts === 3 ? [[R, rimY], [R * k[0], capY + capH * k[1]], [0, h]] : [[R, rimY], [0, h]];
  const ramp = colorRamp([[0, capColors[0]], [1, capColors[1]]]);
  const cap = lathe(top, { segments: segs }).shadeSmooth()
    .colorBy((q) => ramp(clamp((q.y - capY) / capH)));
  const gills = lathe([[stemR * 0.7, capY + capH * 0.18], [R * 0.995, rimY - 0.0005]], { segments: segs }).shadeSmooth().color(under);
  return { mesh: merge(stemM, cap, gills), capY };
}

defineAsset('mushroom.red', {
  description: 'Red-capped, white-spotted toadstools in a small cluster.',
  radius: 0.15,
  params: {
    size: 0.24, // height of the largest toadstool
    cap: ['#c4161c', '#ff3b2e'], // rim -> crown
    spots: '#fff8ea',
    stem: '#f3ead8',
    gills: '#eadcbc',
    count: [1, 2], // small ones beside the main one
  },
  build(p, rng) {
    const parts = [];
    const extra = count(rng, p.count);
    const a0 = rng() * TAU;
    for (let i = 0; i <= extra; i++) {
      const big = i === 0;
      const s = big ? p.size * rng.range(0.9, 1.1) : p.size * rng.range(0.38, 0.6);
      const a = a0 + i * rng.range(2, 2.6);
      const R = s * (big ? rng.range(0.45, 0.55) : rng.range(0.42, 0.52));
      const capH = s * rng.range(0.34, 0.42);
      const segs = big ? (extra > 1 ? 7 : 8) : extra > 1 ? 5 : 6;
      const { mesh } = mushroom({
        h: s, R, stemR: s * (big ? 0.12 : 0.13), capH, segs, capColors: p.cap.map((c) => vary(c, rng, 0.008, 0.03, 0.03)),
        under: p.gills, stemColor: p.stem, stemPts: big && extra < 2 ? 3 : 2,
      });
      // White spots on the upper cap (small flat pentagons/diamonds hugging the dome).
      const nSpots = big ? rng.int(5, 6) : extra > 1 ? 1 : 2;
      const spots = [];
      const capY = s - capH;
      for (let k = 0; k < nSpots; k++) {
        const crown = big && k === 0;
        const sa = (k / nSpots) * TAU + rng.range(-0.35, 0.35);
        const u = crown ? 0 : rng.range(0.35, 0.75); // 0 = crown, 1 = rim
        // the cap top is a lathe through (R, capY) - (0.74R, capY + 0.7capH) - (0, s): sample that polyline
        const q = u < 0.5 ? [lerp(0, R * 0.74, u * 2), lerp(s, capY + capH * 0.7, u * 2)] : [lerp(R * 0.74, R, (u - 0.5) * 2), lerp(capY + capH * 0.7, capY, (u - 0.5) * 2)];
        const pos = v3(Math.cos(sa) * q[0] * 0.97, q[1], Math.sin(sa) * q[0] * 0.97);
        const slope = u < 0.5 ? [capH * 0.3, R * 0.74] : [capH * 0.7, R * 0.26];
        const nrm = v3(Math.cos(sa) * slope[0], slope[1], Math.sin(sa) * slope[0]).normalize();
        if (crown) nrm.set(0, 1, 0);
        const sr = R * rng.range(0.13, 0.19) * (crown ? 1.25 : 1);
        spots.push(place(fan(ring(sr, big ? 5 : 4, 0, rng() * TAU), { centerY: sr * 0.2, center: p.spots, edge: p.spots }), pos.addScaledVector(nrm, 0.003), nrm, 0));
      }
      const one = merge(mesh, ...spots);
      const lean = big ? rng.range(0, 0.1) : rng.range(0.12, 0.3);
      one.rotate([-Math.sin(a), 0, Math.cos(a)], lean); // lean away from the cluster centre
      const d = big ? 0 : (p.size * 0.5 + s * 0.3) * rng.range(0.85, 1);
      one.translate(Math.cos(a) * d, 0, Math.sin(a) * d);
      parts.push(one);
    }
    const m = merge(parts).toGround().material({});
    const b = m.bounds();
    return m.translate(-b.center.x, 0, -b.center.z);
  },
});

defineAsset('mushroom.brown', {
  description: 'Cluster of small brown woodland mushrooms.',
  radius: 0.12,
  params: {
    size: 0.14, // height of the largest one
    cap: ['#6b3f22', '#b8834f'], // rim -> crown
    stem: '#ece0c8',
    gills: '#d8c3a0',
    count: [3, 4],
  },
  build(p, rng) {
    const parts = [];
    const n = count(rng, p.count);
    const a0 = rng() * TAU;
    const shapes = ['dome', 'cone', 'flat'];
    const shape0 = rng.pick(shapes);
    for (let i = 0; i < n; i++) {
      const s = p.size * (i === 0 ? 1 : rng.range(0.45, 0.85));
      const a = a0 + (i / n) * TAU + rng.range(-0.4, 0.4);
      const d = i === 0 ? 0 : p.size * rng.range(0.42, 0.7);
      const shape = rng.chance(0.7) ? shape0 : rng.pick(shapes); // mostly one species
      const capColors = [vary(p.cap[0], rng, 0.01, 0.05, 0.04), vary(p.cap[1], rng, 0.01, 0.05, 0.05)];
      const { mesh } = mushroom({
        h: s, R: s * rng.range(0.36, 0.48), stemR: s * 0.085, capH: s * rng.range(0.28, 0.4), segs: 6, shape,
        capColors, under: p.gills, stemColor: p.stem, stemPts: 2, capPts: i < 2 ? 3 : 2,
      });
      mesh.rotateY(rng() * TAU);
      mesh.rotate([-Math.sin(a), 0, Math.cos(a)], i === 0 ? rng.range(0, 0.1) : rng.range(0.1, 0.35));
      mesh.translate(Math.cos(a) * d, 0, Math.sin(a) * d);
      parts.push(mesh);
    }
    const m = merge(parts).toGround().material({});
    const b = m.bounds();
    return m.translate(-b.center.x, 0, -b.center.z);
  },
});

// =================================================================== water

defineAsset('lily.pad', {
  description: 'A few floating lily pads (notched discs) with an optional water-lily blossom; lies on y = 0.',
  radius: 0.5,
  params: {
    pads: [3, 4],
    size: 0.32, // radius of the largest pad
    colors: ['#4f9136', '#82c252'], // centre -> rim
    rim: '#a8574a', // thin reddish edge tint
    flower: 0.7, // chance of a blossom
    petal: ['#fff8fb', '#ff8fbd'], // base -> tip
    center: '#ffd34a',
  },
  build(p, rng) {
    const parts = [];
    const n = count(rng, p.pads);
    const placed = [];
    for (let i = 0; i < n; i++) {
      const R = p.size * (i === 0 ? 1 : rng.range(0.5, 0.85));
      let pos = v3(0, 0, 0);
      for (let tries = 0; tries < 30 && i > 0; tries++) {
        const a = rng() * TAU;
        const d = rng.range(0.6, 1.4) * p.size;
        const c = v3(Math.cos(a) * d, 0, Math.sin(a) * d);
        if (placed.every((o) => o.pos.distanceTo(c) > (o.R + R) * 0.82)) { pos = c; break; }
        pos = c;
      }
      placed.push({ pos, R });
      const notch = rng.range(0.12, 0.2);
      const k = 11;
      const rim = [];
      for (let j = 0; j <= k; j++) {
        const a = -(notch + (j / k) * (TAU - 2 * notch));
        const wob = 1 + 0.04 * Math.sin(a * 3 + i);
        rim.push([Math.cos(a) * R * wob, 0.006, Math.sin(a) * R * wob]);
      }
      const ramp = colorRamp([[0, p.colors[0]], [0.8, p.colors[1]], [1, toColor(p.colors[1]).clone().lerp(toColor(p.rim), 0.22)]]);
      const tint = rng.range(-0.025, 0.025), lt = rng.range(-0.05, 0.04);
      const pad = new PolyMesh();
      const c = new Vert(v3(0, 0.002, 0));
      c.col = ramp(0).offsetHSL(tint, 0, lt);
      const vs = rim.map(([x, y, z]) => { const v = new Vert(v3(x, y, z)); v.col = ramp(1).offsetHSL(tint, 0, lt); return v; });
      // mid ring so the colour ramp reads (centre -> rim)
      const mids = rim.map(([x, , z]) => { const v = new Vert(v3(x * 0.55, 0.004, z * 0.55)); v.col = ramp(0.5).offsetHSL(tint, 0, lt); return v; });
      for (let j = 0; j < k; j++) {
        pad.addFace([c, mids[j + 1], mids[j]]);
        pad.addFace([mids[j], mids[j + 1], vs[j + 1], vs[j]]);
      }
      pad.setNormals([0, 1, 0], { blend: 0.85 });
      pad.rotateY(rng() * TAU).translate(pos.x, i * 0.0015, pos.z);
      parts.push(pad.material({ side: 'double', foliage: true }));
    }
    if (rng() < p.flower) {
      const host = placed[rng.int(0, placed.length - 1)];
      const at = host.pos.clone().add(v3(rng.range(-0.3, 0.3) * host.R, 0.012, rng.range(-0.3, 0.3) * host.R));
      const ramp = colorRamp([[0, p.petal[0]], [0.45, p.petal[0]], [1, p.petal[1]]]);
      const petals = [];
      const D = p.size * rng.range(0.75, 0.9);
      for (const [cnt, len, rise, ph] of [[8, 1, 0.25, 0], [7, 0.8, 0.75, 0.4], [5, 0.55, 1.2, 0.9]]) {
        for (let j = 0; j < cnt; j++) {
          const a = ph + (j / cnt) * TAU + rng.range(-0.08, 0.08);
          const dir = v3(Math.cos(a) * Math.cos(rise), Math.sin(rise), Math.sin(a) * Math.cos(rise));
          const L = D * 0.5 * len;
          const spine = [dir.clone().multiplyScalar(L * 0.05), dir.clone().multiplyScalar(L)];
          petals.push(ribbon(spine, { width: L * 0.55, side: v3(-Math.sin(a), 0, Math.cos(a)), color: (t) => ramp(t) }));
        }
      }
      const head = merge(petals).setNormals([0, 1, 0], { blend: 0.6 }).material({ ...PETAL, wind: 0 });
      const heart = fan(ring(D * 0.08, 6, D * 0.08), { centerY: D * 0.12, center: p.center, edge: toColor(p.center).clone().offsetHSL(-0.03, 0, -0.1) }).material({ foliage: true });
      parts.push(merge(head, heart).translate(at.x, at.y, at.z));
    }
    // Recentre the cluster on the origin (footprint centre).
    const m = merge(parts);
    const b = m.bounds();
    m.translate(-b.center.x, -b.min.y, -b.center.z);
    return m;
  },
});

// =================================================================== broadleaf

defineAsset('plant.broadleaf', {
  description: 'Low hosta-like plant with a few big, glossy, folded leaves (~0.5 m).',
  radius: 0.35,
  params: {
    height: 0.5,
    leaves: [5, 7],
    colors: ['#1f4f24', '#3a8433', '#78bd4a'], // base, mid, tip
    vein: '#b9df7a', // midrib highlight
    margin: null, // e.g. '#eef0b0' for variegated (cream-edged) leaves
  },
  build(p, rng) {
    const H = p.height;
    const n = count(rng, p.leaves);
    const a0 = rng() * TAU;
    const ramp = colorRamp([[0, p.colors[0]], [0.45, p.colors[1]], [1, p.colors[2]]]);
    const blades = [], stalks = [];
    for (let i = 0; i < n; i++) {
      const inner = i < Math.ceil(n / 3);
      const a = a0 + (i / n) * TAU * (inner ? 1 : 1) + rng.range(-0.3, 0.3) + (inner ? 0.5 : 0);
      const out = v3(Math.cos(a), 0, Math.sin(a));
      const stalkH = H * (inner ? rng.range(0.45, 0.6) : rng.range(0.22, 0.36));
      const stalkOut = H * (inner ? rng.range(0.06, 0.12) : rng.range(0.14, 0.24));
      const s0 = out.clone().multiplyScalar(rng.range(0.01, 0.035));
      const s1 = out.clone().multiplyScalar(stalkOut).setY(stalkH);
      stalks.push(stem([s0, s1], 0.007, 0.005, [p.colors[0], p.colors[1]]));
      // Blade: arches out from the stalk top and droops at the tip.
      const L = H * (inner ? rng.range(0.6, 0.72) : rng.range(0.72, 0.9));
      const e = inner ? rng.range(0.55, 0.85) : rng.range(0.2, 0.45);
      const dir = v3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
      const pts = arc(s1, dir, L, 5, { droop: rng.range(0.18, 0.28) });
      const W = L * rng.range(0.68, 0.8);
      const prof = [0.4, 0.88, 1, 0.86, 0.52, 0];
      const tint = rng.range(-0.02, 0.02), lt = rng.range(-0.04, 0.04);
      const margin = p.margin ? toColor(p.margin) : null;
      blades.push(ribbon(pts, {
        width: (t) => W * prof[Math.round(t * 5)],
        cols: 2,
        fold: 0.13,
        side: v3(-Math.sin(a), 0, Math.cos(a)),
        color: (t, u) => {
          const c = ramp(t).offsetHSL(tint, 0, lt);
          if (u === 0.5) return c.lerp(toColor(p.vein), 0.45);
          if (margin) return c.lerp(margin, 0.75);
          return c.multiplyScalar(0.92);
        },
      }));
    }
    const leaves = merge(blades).shadeSmooth();
    leaves.setNormals([0, 1, 0], { blend: 0.45 });
    const m = merge(merge(stalks).material(STEM), leaves.material(LEAF));
    return windUp(m, H, 0.07, 1.3);
  },
});

export { PolyMesh, Color };
