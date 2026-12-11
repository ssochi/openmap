// Shared building blocks for the small-vegetation assets (plants.js, plants-extra.js):
// ribbons / arcs / stems for thin parts, single-triangle cut-out petals, and the clumped
// leaf mass used by every bush. Everything here is pure geometry + vertex attributes.
import { Color, Matrix4, Quaternion, SRGBColorSpace, Vector3 } from 'three';
import { PolyMesh, Vert, icoSphere, merge, sweep } from '../modeler/index.js';
import { Noise, TAU, clamp, color as toColor, colorRamp, lerp, smoothstep } from '../modeler/math.js';

export const UP = new Vector3(0, 1, 0);
export const v3 = (x, y, z) => new Vector3(x, y, z);

// ---------------------------------------------------------------- materials
// Each distinct descriptor is one draw call per asset variant, so assets share these few.
// Flat cards and ribbons carry up-turned shading normals (so they light like the lawn); seen from
// eye level those normals are edge-on to the view and the fresnel rim would wash over the whole
// surface, so the rim is kept low on everything that is not a rounded volume.

/** Stems, strap leaves, blades: double-sided, light shines through. */
export const GREEN = { foliage: true, side: 'double', wind: 1, translucency: 0.6, rim: 0.2 };
/**
 * Broad waxy leaves (hosta, lily pads, jungle leaves): only a faint sheen. The toon highlight is
 * evaluated on interpolated vertex normals, so on a low-poly leaf a strong one floods half the blade.
 */
export const GLOSSY = { foliage: true, side: 'double', wind: 1, translucency: 0.45, rim: 0.2 };
/** Petals as cut-out cards: glow when back-lit. */
export const PETAL = { foliage: true, side: 'double', alpha: 'petal', alphaTest: 0.4, wind: 1, translucency: 1, rim: 0.3 };
/** Petals modelled as real geometry (cups, bells). */
export const SILK = { foliage: true, side: 'double', wind: 1, translucency: 1, rim: 0.4 };
/** Leaf-rosette cut-out cards (bush foliage, star blossoms). */
// (alphaTest below 0.5 keeps more of the leaves when the texture is minified far away)
export const LEAFCARD = { foliage: true, side: 'double', alpha: 'leaf', alphaTest: 0.36, wind: 1, translucency: 0.7 };
/** Star blossoms: the leaf rosette read as a many-petalled flower. */
export const BLOOMCARD = { foliage: true, side: 'double', alpha: 'leaf', alphaTest: 0.36, wind: 1, translucency: 1, rim: 0.3, castShadow: false };
/** Tufts of thin blades on one card (dense hearts of grass clumps). */
export const BLADECARD = { foliage: true, side: 'double', alpha: 'blade', alphaTest: 0.3, wind: 1, translucency: 0.6, rim: 0.2, castShadow: false };
/** Opaque, hard-shaded bits (seed heads, pods, twigs). */
export const SOLID = { wind: 1 };

// ---------------------------------------------------------------- small helpers

const _hsl = { h: 0, s: 0, l: 0 };
/**
 * Shift a colour's hue / saturation / lightness in sRGB (perceptual) terms, in place.
 * (Color.offsetHSL works on the linear working values: there a -0.04 lightness step turns a dark
 * green black and a +0.04 step barely touches a light one.)
 */
export function tone(c, h = 0, s = 0, l = 0) {
  c.getHSL(_hsl, SRGBColorSpace);
  return c.setHSL(_hsl.h + h, clamp(_hsl.s + s), clamp(_hsl.l + l), SRGBColorSpace);
}

/** Colour with a small random HSL shift (lively but coherent variation). */
export function vary(c, rng, h = 0.02, s = 0.06, l = 0.05) {
  return tone(toColor(c).clone(), rng.range(-h, h), rng.range(-s, s), rng.range(-l, l));
}

/** Rotate a part built around the origin (facing +Y) so +Y points along dir, spin about it, then move to pos. */
export function place(mesh, pos, dir = UP, spin = 0, scale = 1) {
  const q = new Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
  q.multiply(new Quaternion().setFromAxisAngle(UP, spin));
  return mesh.applyMatrix(new Matrix4().compose(pos, q, new Vector3(scale, scale, scale)));
}

/** Count range helper: number or [min, max]. */
export const count = (rng, c) => (Array.isArray(c) ? rng.int(c[0], c[1]) : c);

/** Unit vector at azimuth a, elevation e (radians). */
export const polar = (a, e = 0) => v3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));

/** Random unit vector. */
export function randomUnit(rng) {
  const y = rng.range(-1, 1), a = rng() * TAU, r = Math.sqrt(1 - y * y);
  return v3(Math.cos(a) * r, y, Math.sin(a) * r);
}

/**
 * A flat strip along a spine (grass blade, leaf, petal, frond card).
 *   width:  number | t => metres (0 at an end collapses it to a point)
 *   side:   Vector3 | (t, i) => Vector3 hint for the across direction (default: horizontal, perpendicular to the spine)
 *   cols:   1 (two edges) or 2 (edge / midrib / edge, the edges lifted by `fold` * width: + = V, - = drooping)
 *   color:  (t, u) => colour (u = 0..1 across)
 * UVs: u across 0..1, v along the spine 0..1 (cut-out textures grow from v = 0).
 */
export function ribbon(spine, { width = 0.05, side = null, cols = 1, fold = 0, color = null, mat = 0 } = {}) {
  const n = spine.length;
  const len = [0];
  for (let i = 1; i < n; i++) len.push(len[i - 1] + spine[i].distanceTo(spine[i - 1]));
  const total = len[n - 1] || 1;
  const wf = typeof width === 'function' ? width : () => width;
  const ff = typeof fold === 'function' ? fold : () => fold;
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
      const f = ff(t);
      row = [
        { v: new Vert(P.clone().addScaledVector(S, -w / 2).addScaledVector(N, f * w)), u: 0 },
        { v: new Vert(P.clone()), u: 0.5 },
        { v: new Vert(P.clone().addScaledVector(S, w / 2).addScaledVector(N, f * w)), u: 1 },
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
      for (let j = 0; j < B.length - 1; j++) m.addFace([A[0].v, B[j + 1].v, B[j].v], { mat, smooth: true, uv: [[0.5, ta], [B[j + 1].u, tb], [B[j].u, tb]] });
    } else if (B.length === 1) {
      for (let j = 0; j < A.length - 1; j++) m.addFace([A[j].v, A[j + 1].v, B[0].v], { mat, smooth: true, uv: [[A[j].u, ta], [A[j + 1].u, ta], [0.5, tb]] });
    } else {
      for (let j = 0; j < A.length - 1; j++) {
        m.addFace([A[j].v, A[j + 1].v, B[j + 1].v, B[j].v], { mat, smooth: true, uv: [[A[j].u, ta], [A[j + 1].u, ta], [B[j + 1].u, tb], [B[j].u, tb]] });
      }
    }
  }
  return m;
}

/**
 * Points along a curving path: start, initial direction, length, steps.
 *   droop: pitch change per step (radians, positive = bends towards the ground);
 *   curl:  t => multiplier of the droop (e.g. t => t * 2 keeps the base straight and bends the tip).
 */
export function arc(start, dir, length, steps, { droop = 0, curl = null } = {}) {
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
    const k = typeof curl === 'function' ? curl((i + 0.5) / steps) : 1;
    d.applyAxisAngle(axis, -droop * k).normalize();
  }
  return pts;
}

/** Thin stem tube (3 sides, open) through points; colours [base, tip] run along the path. */
export function stem(pts, r0, r1, colors, sides = 3) {
  const m = sweep(pts, { radius: (t) => lerp(r0, r1, t), sides, caps: false });
  if (colors) {
    const ramp = colorRamp([[0, colors[0]], [1, colors[1]]]);
    const y0 = pts[0].y, y1 = pts[pts.length - 1].y;
    m.colorBy((p) => ramp(clamp((p.y - y0) / Math.max(y1 - y0, 1e-4))));
  }
  return m.shadeSmooth();
}

/** Flat fan polygon (centre + rim) with a centre colour and a rim colour, facing +Y. */
export function fan(rim, { centerY = 0, center = '#fff', edge = '#fff', mat = 0 } = {}) {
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
    m.addFace([c, a, b], { mat, smooth: true });
  }
  return m;
}

/** Rim points of a regular polygon in the XZ plane, counter-clockwise from above. */
export function ring(r, k, y = 0, phase = 0) {
  return Array.from({ length: k }, (_, i) => {
    const a = phase - (i / k) * TAU; // decreasing angle in (x, z) = CCW from +Y
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
}

/**
 * One cut-out petal as a single triangle: apex at `base`, far edge centred on `tip`.
 * With the 'petal' texture this reads as a wedge that widens and ends in a rounded point.
 */
export function petalTri(base, tip, side, width, colBase, colTip) {
  const S = side.clone().normalize().multiplyScalar(width / 2);
  const a = new Vert(base.clone()), b = new Vert(tip.clone().sub(S)), c = new Vert(tip.clone().add(S));
  a.col = toColor(colBase).clone();
  b.col = toColor(colTip).clone();
  c.col = toColor(colTip).clone();
  const m = new PolyMesh();
  m.addFace([a, c, b], { smooth: true, uv: [[0.5, 0], [1, 1], [0, 1]] });
  return m;
}

/** A square cut-out card as a 4-triangle fan (centre colour / corner colour), facing +Y, UV 0..1. */
export function rosette(size, center, corner, lift = 0.08) {
  const m = new PolyMesh();
  const c = new Vert(v3(0, size * lift, 0));
  c.col = toColor(center).clone();
  const s = size / 2;
  const corners = [[-s, -s, 0, 0], [-s, s, 0, 1], [s, s, 1, 1], [s, -s, 1, 0]].map(([x, z, u, v]) => {
    const vv = new Vert(v3(x, 0, z));
    vv.col = toColor(corner).clone();
    return { v: vv, uv: [u, v] };
  });
  for (let i = 0; i < 4; i++) {
    const a = corners[i], b = corners[(i + 1) % 4];
    m.addFace([c, a.v, b.v], { smooth: true, uv: [[0.5, 0.5], a.uv, b.uv] });
  }
  return m;
}

/**
 * A many-petalled star blossom facing +Y: a cupped rosette cut-out (4 triangles) over a small
 * solid heart (2 triangles). Cut-outs thin out and vanish when minified; the heart keeps the
 * colour readable from far away. Returns { petals, heart } (give them an alpha / a solid material).
 */
export function starBloom(size, eye, petal, cup = 0.14) {
  const pc = toColor(petal);
  const centre = pc.clone().lerp(toColor(eye), 0.55);
  // corners lie beyond the petal tips, so they carry a deeper tone than the one that shows
  const petals = rosette(size, centre, tone(pc.clone(), -0.01, 0.08, -0.08), -cup);
  const r = size * 0.27;
  const heart = new PolyMesh();
  const vs = [[r, 0], [0, r], [-r, 0], [0, -r]].map(([x, z]) => {
    const v = new Vert(v3(x, -size * cup * 0.45 - size * 0.012, z));
    v.col = pc.clone().lerp(centre, 0.35);
    return v;
  });
  heart.addFace([vs[0], vs[3], vs[2], vs[1]], { smooth: true });
  return { petals, heart };
}

/** A single quad card centred on `pos` facing `normal`, UV 0..1, with per-corner colours from color(corner Vector3). */
export function card(pos, normal, size, spin = 0, color = null) {
  const N = normal.clone().normalize();
  const T = new Vector3().crossVectors(Math.abs(N.y) > 0.95 ? v3(1, 0, 0) : UP, N).normalize();
  T.applyAxisAngle(N, spin);
  const B = new Vector3().crossVectors(N, T);
  const h = size / 2;
  const m = new PolyMesh();
  const vs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const v = new Vert(pos.clone().addScaledVector(T, a * h).addScaledVector(B, b * h));
    if (color) v.col = toColor(color(v.p)).clone();
    return v;
  });
  m.addFace(vs, { smooth: true, uv: [[0, 0], [1, 0], [1, 1], [0, 1]] });
  return m;
}

/** Snap anything that dipped below the ground (stem rings, tilted cards) back onto y = 0. */
export const grounded = (mesh) => mesh.warp((p) => { if (p.y < 0) p.y = 0; });

/** Wind weights rising with height: w = tip * (y / h) ^ pow (also grounds the mesh). */
export const windUp = (mesh, h, tip, pow = 1.5) => grounded(mesh).wind((p) => tip * clamp(p.y / h) ** pow);

/**
 * Wind weights rising with the distance from the root (the origin): arching blades and fronds
 * sway most at their tips even when those hang lower than the middle. Also grounds the mesh.
 */
export const windOut = (mesh, reach, tip, pow = 1.5) => grounded(mesh).wind((p) => tip * clamp(p.length() / reach) ** pow);

/** Point at fraction t (by arc length) along a polyline. */
export function pointAlong(pts, t) {
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const L = len[len.length - 1] * clamp(t);
  for (let i = 1; i < pts.length; i++) {
    if (len[i] >= L) return pts[i - 1].clone().lerp(pts[i], (L - len[i - 1]) / Math.max(len[i] - len[i - 1], 1e-9));
  }
  return pts[pts.length - 1].clone();
}

/** Basal leaves fanned around the origin (cheap strap / lance leaves). */
export function basalLeaves(rng, n, { length, width, rise = [0.5, 0.9], droop = 0.35, colors, steps = 2, fold = 0, up = 0.6 }) {
  const out = [];
  const a0 = rng() * TAU;
  const ramp = colorRamp([[0, colors[0]], [1, colors[1]]]);
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * TAU + rng.range(-0.4, 0.4);
    const dir = polar(a, rng.range(rise[0], rise[1]));
    const L = length * rng.range(0.75, 1.15);
    const pts = arc(v3(Math.cos(a) * 0.01, 0, Math.sin(a) * 0.01), dir, L, steps, { droop: droop / steps * 2 });
    const W = width * rng.range(0.8, 1.2);
    const tint = rng.range(-0.04, 0.04);
    out.push(ribbon(pts, {
      width: (t) => W * Math.sin(Math.PI * clamp(0.18 + t * 0.82)) ** 0.7 * (t >= 1 ? 0 : 1),
      cols: fold ? 2 : 1,
      fold,
      color: (t) => tone(ramp(t), tint, 0, tint),
    }));
  }
  return merge(out).setNormals([0, 1, 0], { blend: up });
}

// ---------------------------------------------------------------- stems, blades, broad leaves

/** A stem that rises from `base`, bows sideways and arrives at `top` (3 points). */
export function bowedStem(base, top, rng, bow = 0.12) {
  const mid = base.clone().lerp(top, 0.55);
  const side = v3(rng.range(-1, 1), 0, rng.range(-1, 1)).normalize().multiplyScalar(base.distanceTo(top) * bow * rng.range(0.4, 1));
  return [base, mid.add(side), top];
}

/** Stem leaves: small ribbons sprouting from points along a stem path. */
export function stemLeaves(rng, path, n, { length, width, colors, from = 0.2, to = 0.6 }) {
  const ramp = colorRamp([[0, colors[0]], [1, colors[1]]]);
  const out = [];
  const a0 = rng() * TAU;
  for (let i = 0; i < n; i++) {
    const at = pointAlong(path, lerp(from, to, n === 1 ? 0.5 : i / (n - 1)) + rng.range(-0.05, 0.05));
    const a = a0 + i * 2.4 + rng.range(-0.4, 0.4);
    const L = length * rng.range(0.8, 1.2);
    const pts = arc(at, polar(a, rng.range(0.5, 0.9)), L, 2, { droop: 0.5 });
    out.push(ribbon(pts, { width: (t) => (t >= 0.999 ? 0 : width * Math.sin(Math.PI * (0.2 + t * 0.7))), color: (t) => ramp(t) }));
  }
  return merge(out).setNormals([0, 1, 0], { blend: 0.6 });
}

/** A grass blade: rises along dir, then arches over (the bend grows towards the tip). */
export function blade(rng, a, { length, lean, width, bend, steps = 3, ramp, side = null, r0 = 0.02, tipWidth = 0 }) {
  const dir = v3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean));
  const pts = arc(v3(Math.cos(a) * r0, 0, Math.sin(a) * r0), dir, length, steps, { droop: bend / steps, curl: (t) => 0.25 + t * 1.75 });
  const tint = rng.range(-0.02, 0.02), lt = rng.range(-0.03, 0.03);
  return ribbon(pts, {
    width: (t) => (t >= 0.999 ? tipWidth : width * (1 - t * 0.6)),
    side: side || v3(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(UP, rng.range(-0.5, 0.5)),
    color: (t) => tone(ramp(t), tint, 0, lt),
  });
}

/**
 * A broad, folded leaf blade along a spine: heart-shaped base, widest a third of the way up,
 * drawn out to a drip tip. Midrib picked out in the vein colour, margins darker (or variegated).
 */
export function broadBlade(pts, { width, ramp, vein, margin = null, fold = 0.14, side, tint = 0, lt = 0 }) {
  const n = pts.length - 1;
  const prof = (t) => (t >= 0.999 ? 0 : Math.sin(Math.PI * clamp(0.16 + 0.84 * t) ** 0.72) ** 0.85 * (1 - 0.25 * t));
  return ribbon(pts, {
    width: (t) => width * prof(t),
    cols: 2,
    fold: (t) => fold * (1 - 0.5 * t) + 0.03 * Math.sin(t * n * Math.PI), // gentle ripple along the margin
    side,
    color: (t, u) => {
      const c = tone(ramp(t), tint, 0, lt);
      if (u === 0.5) return c.lerp(toColor(vein), 0.55);
      if (margin) return c.lerp(toColor(margin), 0.8);
      return tone(c.multiplyScalar(0.74), 0.02, 0, 0);
    },
  });
}

// ---------------------------------------------------------------- clumped leaf mass (bushes)

/**
 * Foliage built from overlapping leaf clumps: each clump is a small dark core wrapped in leaf-rosette
 * cards. Every clump is shaded as its own little sphere (bright crown, cool dark underside) and the
 * creases between clumps are darkened, so the bush reads as layered leaf masses instead of one ball.
 *
 *   clumps: [{ c: Vector3, r, squash = 0.85, big = false }]
 *   opts:   { H (total height), leaves: [shade, mid, sunlit], cards (density multiplier),
 *             cardSize (x clump radius), sway (wind weight at the top), centre (Vector3 for global normals) }
 * Returns { mesh, clumps, H }.
 */
export function leafMass(rng, clumps, { H, leaves, cards = 1, cardSize = 1.15, sway = 0.08, centre = null, perClump = 16, coreShade = 0.6 } = {}) {
  const ramp = colorRamp([[0, leaves[0]], [0.5, leaves[1]], [1, leaves[2]]]);
  // Shadow side drifts towards blue-green (sky light), independent of the palette.
  const cool = tone(toColor(leaves[0]).clone(), 0.07, -0.05, -0.03);
  const nz = new Noise(rng.int(1, 99999));
  const C = centre || v3(0, H * 0.35, 0);
  const rAvg = Math.sqrt(clumps.reduce((s, k) => s + k.r * k.r, 0) / clumps.length);
  for (const k of clumps) k.squash = k.squash ?? 0.85;
  const local = (p, k) => v3((p.x - k.c.x) / k.r, (p.y - k.c.y) / (k.r * k.squash), (p.z - k.c.z) / k.r);

  const paint = (v, k, shade, flutter) => {
    const nd = local(v.p, k).normalize();
    const ng = v.p.clone().sub(C).normalize();
    v.n = nd.clone().multiplyScalar(0.62).addScaledVector(ng, 0.38).addScaledVector(UP, 0.12).normalize();
    const up = nd.y * 0.5 + 0.5;
    const tg = clamp(v.p.y / H);
    // Crease darkening: how deep this point sits inside the neighbouring clumps.
    let occ = 0;
    for (const o of clumps) {
      if (o === k) continue;
      const d = local(v.p, o).length();
      if (d < 1.2) occ = Math.max(occ, (1.2 - d) / 0.6);
    }
    occ = clamp(occ);
    const n = nz.noise3(v.p.x * 2.6, v.p.y * 2.6, v.p.z * 2.6);
    const t = clamp(0.56 * up + 0.6 * tg + n * 0.14 - occ * 0.4);
    const col = ramp(t);
    col.lerp(cool, (1 - up) * 0.4 * (1 - tg * 0.5));
    col.multiplyScalar(shade * (1 - 0.34 * occ));
    v.col = col;
    v.wind = sway * tg ** 1.2 * flutter;
  };

  const parts = [];
  const cores = [], leafCards = [];
  for (const k of clumps) {
    // Core: hidden backstop so the clump is never see-through.
    const core = icoSphere({ radius: 1, subdivisions: k.big ? 1 : 0 });
    core.rotateY(rng() * TAU).rotate([1, 0, 0], rng() * TAU);
    core.scale(k.r * 0.76, k.r * 0.76 * k.squash, k.r * 0.76).translate(k.c.x, k.c.y, k.c.z);
    core.faces = core.faces.filter((f) => {
      const fc = f.center(new Vector3());
      if (fc.y < 0.03) return false;
      for (const o of clumps) if (o !== k && local(fc, o).length() < 0.66) return false;
      return true;
    });
    for (const v of core.verts()) { if (v.p.y < 0) v.p.y = 0; paint(v, k, coreShade, 1); }
    cores.push(core);

    const n = Math.max(4, Math.round(perClump * cards * (k.r / rAvg) ** 1.6));
    let made = 0;
    for (let guard = 0; made < n && guard < n * 12; guard++) {
      const dir = randomUnit(rng);
      if (dir.y < -0.6) continue;
      const pos = v3(k.c.x + dir.x * k.r * 0.8, k.c.y + dir.y * k.r * k.squash * 0.8, k.c.z + dir.z * k.r * 0.8);
      const s = cardSize * k.r * rng.range(0.8, 1.25);
      if (pos.y < s * 0.12) continue;
      let buried = false;
      for (const o of clumps) if (o !== k && local(pos, o).length() < 0.7) { buried = true; break; }
      if (buried) continue;
      // Tilt well away from the surface so cards show their cut-out shape on the silhouette too.
      const nrm = dir.clone().addScaledVector(randomUnit(rng), 0.6).addScaledVector(UP, 0.2);
      const q = card(pos, nrm, s, rng() * TAU);
      // Keep part of the card's own facing in the shading normal: the renderer offsets shadow
      // lookups along the shading normal, and a normal lying in the card's plane gives acne.
      const G = nrm.clone().normalize();
      if (G.dot(dir) < 0) G.negate();
      for (const v of q.verts()) {
        if (v.p.y < 0.01) v.p.y = 0.01;
        paint(v, k, 1, 1.25);
        v.n.addScaledVector(G, 0.55).normalize();
      }
      leafCards.push(q);
      made++;
    }
  }
  parts.push(merge(cores).shadeSmooth().material({ foliage: true, wind: 1 }));
  // Cards do not cast shadows: the cores shade the far side and the ground, and the cards keep
  // their clean painted gradient (card-on-card shadows only add noise at this scale).
  if (leafCards.length) parts.push(merge(leafCards).material({ ...LEAFCARD, castShadow: false }));
  return { mesh: merge(parts), clumps, H, centre: C };
}

/**
 * Points on the outside of a leaf mass where decorations (berries, blossoms) can sit:
 * [{ p, n, clump }] with n pointing out of the bush.
 */
export function massSpots(rng, mass, n, { minUp = -0.15, lift = 0.02, minDistance = 0.08, upBias = 0.3 } = {}) {
  const { clumps } = mass;
  const total = clumps.reduce((s, k) => s + k.r * k.r, 0);
  const spots = [];
  for (let guard = 0; spots.length < n && guard < n * 60; guard++) {
    let pick = rng() * total, k = clumps[0];
    for (const o of clumps) { pick -= o.r * o.r; if (pick <= 0) { k = o; break; } }
    const dir = randomUnit(rng);
    dir.y = dir.y * (1 - upBias) + upBias;
    dir.normalize();
    if (dir.y < minUp) continue;
    // Prefer the outward-facing side of the clump.
    const out = v3(k.c.x - mass.centre.x, 0, k.c.z - mass.centre.z);
    if (out.lengthSq() > 1e-4 && out.normalize().dot(dir) < -0.2 && dir.y < 0.7) continue;
    const p = v3(k.c.x + dir.x * k.r * (1 + lift), k.c.y + dir.y * k.r * k.squash * (1 + lift), k.c.z + dir.z * k.r * (1 + lift));
    if (p.y < 0.08) continue;
    let buried = false;
    for (const o of clumps) {
      if (o === k) continue;
      const d = v3((p.x - o.c.x) / o.r, (p.y - o.c.y) / (o.r * o.squash), (p.z - o.c.z) / o.r).length();
      if (d < 1.02) { buried = true; break; }
    }
    if (buried) continue;
    if (spots.some((o) => o.p.distanceTo(p) < minDistance)) continue;
    spots.push({ p, n: dir, clump: k });
  }
  return spots;
}

export { Color, smoothstep };
