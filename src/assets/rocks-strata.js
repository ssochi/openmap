// Eroded bedrock: outcrops, cliff walls, plateaus, pillars and arches.
//
// All of them are one continuous mass (see rocks-sdf.js): battered buttresses with broad planes are
// united into a body, every surface point is then moved in or out by the bed it lies in (irregular
// thick beds with thin soft ones between them, wavering bedding planes), erosion grooves run down
// the faces, and turf grows over the tops and hangs over the lips. Broken blocks lie at the foot.
// Every generator returns a PolyMesh standing on y = 0 at the origin, buried a little below it.
import { Noise, TAU, clamp, lerp, smoothstep } from '../modeler/math.js';
import { merge } from '../modeler/index.js';
import { defineAsset } from './registry.js';
import { bakeRock, boulderField, smax, smin, strataBeds, turfField } from './rocks-sdf.js';

/** Unit plane [nx, ny, nz, d]. */
const plane = (x, y, z, d) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l, d / l]; };

/**
 * A convex buttress: facet planes around (x, z), each with a batter, below a tilted top plane.
 *   angles: facet directions; radii: distance of each facet from the axis at y = 0
 */
function buttress({ x, z, top, tilt = [0, 0], angles, radii, batter }) {
  const planes = angles.map((a, i) => plane(Math.cos(a), batter[i], Math.sin(a), radii[i]));
  const t = plane(tilt[0], 1, tilt[1], top);
  return { x, z, top, planes, t, r: Math.max(...radii) };
}

/** Distance to a buttress: sharp vertical edges with a worn bevel k, rounded top edge. */
function buttressDist(b, X, Y, Z, k) {
  const x = X - b.x, z = Z - b.z;
  let d = -Infinity;
  for (const p of b.planes) { const e = x * p[0] + Y * p[1] + z * p[2] - p[3]; d = d === -Infinity ? e : smax(d, e, k); }
  return smax(d, x * b.t[0] + Y * b.t[1] + z * b.t[2] - b.t[3], k * 1.2);
}

/** Buttress with an irregular polygon plan. */
export function polyButtress(rng, { x = 0, z = 0, a, c, top, sides = 7, batter = [0.03, 0.14], tilt = 0.06, uneven = 0.12, spin = rng() * TAU }) {
  const angles = [], radii = [], bat = [];
  for (let i = 0; i < sides; i++) {
    const t = spin + ((i + rng.range(-0.28, 0.28)) / sides) * TAU;
    angles.push(t);
    radii.push(Math.hypot(a * Math.cos(t), c * Math.sin(t)) * rng.range(1 - uneven, 1 + uneven * 0.4));
    bat.push(rng.range(batter[0], batter[1]));
  }
  return buttress({ x, z, top, tilt: [rng.range(-tilt, tilt), rng.range(-tilt, tilt)], angles, radii, batter: bat });
}

/**
 * Weathered rock mass from buttresses.
 *   beds: strataBeds(); dip: slope of the bedding [x, z]; wave: height of its undulation (m)
 *   grooves: [{ x, z, dx, dz, w, deep }] vertical runnels (lines through (x, z) along the view (dx, dz))
 *   shape(y): extra inward offset by height (notches, waists)
 */
export function massField(rng, { parts, beds, dip = [0, 0], wave = 0.25, scale = 1, k = 0.25, join = 0.3, grooves = [], rough = 0.12, shape = null, carve = null }) {
  const nz = new Noise(rng.int(1, 1e6));
  const f = 0.32 / scale;
  const waver = (x, z) => x * dip[0] + z * dip[1] + nz.noise3(x * f, 3, z * f) * wave;
  const bedOf = (i, x, yy, z) => { const q = parts[i]; return beds.offset(yy, i, clamp(((x - q.x) + (z - q.z) * 0.6) / q.r, -1.2, 1.2)); };
  const field = (x, y, z) => {
    let d = Infinity, cell = 0, best = Infinity, cell2 = 0, best2 = Infinity;
    for (let i = 0; i < parts.length; i++) {
      const e = buttressDist(parts[i], x, y, z, k);
      if (e < best) { best2 = best; cell2 = cell; best = e; cell = i; } else if (e < best2) { best2 = e; cell2 = i; }
      d = d === Infinity ? e : smin(d, e, join);
    }
    if (d > 1.6 * scale || d < -1.8 * scale) return d;
    if (carve) d = carve(d, x, y, z);
    // Beds step in and out (each buttress a little differently), the faces undulate gently.
    const yy = y + waver(x, z);
    let o = bedOf(cell, x, yy, z);
    const near = (best2 - best) / (0.22 * scale);
    if (near < 1) o = lerp(o, bedOf(cell2, x, yy, z), 0.5 * (1 - near)); // worn joints between buttresses
    d -= o;
    d += nz.fbm(x * f * 1.5, y * f * 0.8 + 11, z * f * 1.5, { octaves: 2 }) * rough;
    for (const g of grooves) {
      const u = Math.abs((x - g.x) * g.dz - (z - g.z) * g.dx + nz.noise3(g.x, y * f * 1.3, g.z) * g.w * 1.6) / g.w;
      if (u < 1 && (x - g.x) * g.dx + (z - g.z) * g.dz > 0) d += (1 - u) ** 2 * (1 + 2 * u) * g.deep * lerp(0.45, 1, smoothstep(0, g.y1, y));
    }
    if (shape) d += shape(y, x, z);
    return d;
  };
  return { field, waver };
}

/** Broken blocks at the foot: positions in front of the mass along `spots` [{ x, z, r }]. */
export function talus(rng, spots, paint) {
  return spots.map(({ x, z, r, tris = 46 }) => {
    const b = boulderField(rng, {
      half: [r, r * rng.range(0.6, 0.85), r * rng.range(0.7, 0.95)], lobes: 1, cuts: 6, bevel: 0.14, depth: [0.54, 0.76], rough: 0.04, bury: 0.3, flat: 0.5, lean: 0.3,
    });
    return bakeRock(b.field, { bounds: b.bounds, voxel: r / 5.5, tris, crease: 60, paint: { ...paint, seed: rng.int(1, 1e6), beds: null, size: r, height: r * 1.2, ao: 0.6 } }).translate(x, 0, z);
  });
}

export const PARAMS = { base: '#6f6a60', top: '#b9b2a2', strata: '#5e5850', grass: '#84a84a' };

/** Turf options from `grassAmount`: how far it hangs and how much of the ledges it takes. */
export function grassLayer(rng, field, p, { height, thickness = 0.2, hang = 0.7, root = 0.4, ledges = 0.15, f = 0.55 }) {
  const amount = clamp(p.grassAmount);
  if (amount <= 0) return null;
  const nz = new Noise(rng.int(1, 1e6));
  return turfField(field, {
    thickness, root, eps: 0.06, taper: 0.4,
    // Ragged tongues: broad lobes with finer teeth on them; ledges below the top stay mostly bare.
    drape: (x, y, z) => {
      const e = nz.noise3(x * f, 0, z * f) * 0.55 + nz.noise3(x * f * 3.3, 5, z * f * 3.3) * 0.75;
      const high = smoothstep(height * 0.45, height * 0.72, y);
      return hang * Math.max(0.2 * high, 0.25 + amount * 1.1 + e * 0.75) - hang * (1 - high) * (1.6 - ledges * 2 - amount * 0.4);
    },
  });
}

export const paintOf = (rng, p, o) => ({
  seed: rng.int(1, 1e6), base: p.base, top: p.top, strata: p.strata, grass: p.grass, tint: p.grass, tintAmount: 0.18 + (p.grassAmount ?? 0) * 0.3,
  tintMinY: 0.1, drift: rng.range(-1, 1), ...o,
});

/** Join the pieces and centre them on the origin. */
export function assemble(parts, centre = true) {
  const m = parts.length > 1 ? merge(parts) : parts[0];
  if (!centre) return m;
  const bb = m.bounds();
  return m.translate(-(bb.min.x + bb.max.x) / 2, 0, -(bb.min.z + bb.max.z) / 2);
}

defineAsset('rock.cliff', {
  description: 'Weathered bedrock outcrop (~5x4 m): one mass of irregular beds with worn ledges, an overhanging turf cap and broken blocks at the foot; overlap several along a slope.',
  radius: 2.6,
  params: { width: 5, height: 4, ...PARAMS, grassAmount: 0.25 },
  build(p, rng) {
    const W = p.width * rng.range(0.92, 1.08), H = p.height * rng.range(0.9, 1.1);
    const c = W * rng.range(0.3, 0.38), s = W / 5;
    const parts = [polyButtress(rng, { a: W * 0.36, c, top: H * 0.94, sides: rng.int(6, 7), x: rng.range(-0.1, 0.1) * W })];
    const side = rng.sign(), n = rng.int(1, 2);
    for (let i = 0; i < n; i++) {
      const q = i ? -side : side;
      parts.push(polyButtress(rng, { x: q * W * rng.range(0.26, 0.34), z: rng.range(-0.3, 0.6) * c, a: W * rng.range(0.2, 0.27), c: c * rng.range(0.6, 0.8), top: H * rng.range(0.42, 0.74), sides: 6 }));
    }
    const beds = strataBeds(rng, { y0: -0.5, y1: H * 0.95, beds: Math.max(2.4, H / 1.15), ledge: 0.34 * s, recess: 0.2 * s, blend: 0.16 * s });
    const mass = massField(rng, { parts, beds, dip: [rng.range(-0.12, 0.12), rng.range(-0.1, 0.1)], wave: 0.3 * s, scale: s, k: 0.16 * s, join: 0.25 * s, rough: 0.12 * s });
    const paint = paintOf(rng, p, { size: 1.1 * s, height: H, beds, waver: mass.waver });
    const m = bakeRock(mass.field, {
      bounds: [[-W * 0.72, -0.55, -c * 1.75], [W * 0.72, H * 1.15 + 0.2, c * 1.75]], voxel: 0.18 * s, mode: 'sharp', tris: 640, paint,
      turf: grassLayer(rng, mass.field, p, { height: H, thickness: 0.17 * s, hang: 0.6 * s, root: 0.32 * s, f: 0.8 / s }),
    });
    const spots = [];
    for (let i = 0, k = rng.int(1, 2); i < k; i++) spots.push({ x: rng.range(-0.4, 0.4) * W, z: c * rng.range(1.15, 1.4), r: 0.4 * s * rng.range(0.6, 1.1), tris: 34 });
    return assemble([m, ...talus(rng, spots, paint)]);
  },
});

/**
 * Cliff wall facing +Z: a row of buttresses of different width, set-back and height in front of a
 * plain core. Shared by rock.cliffFace and rock.bluff.
 */
export function cliffWall(rng, { W, H, D, s, columns, top = 0.2, weld = 0.35, batter = [0.03, 0.12], k = 0.22, wave = 0.5, terrace = 0 }) {
  const zf = D / 2;
  const parts = [];
  // Core: everything behind the faces; its top follows the buttresses closely.
  parts.push(buttress({ x: 0, z: 0, top: H * 0.86, tilt: [0, -0.03], angles: [Math.PI / 2, 0, Math.PI, -Math.PI / 2], radii: [zf * 0.45, W * 0.46, W * 0.46, zf * 0.96], batter: [0.05, 0.03, 0.03, 0] }));
  let x = -W / 2;
  const list = [];
  const w0 = W / columns;
  while (x < W / 2 - w0 * 0.35) {
    let w = w0 * (rng.chance(0.3) ? rng.range(0.4, 0.65) : rng.range(0.8, 1.6));
    if (x + w > W / 2 - w0 * 0.45) w = W / 2 - x;
    list.push({ x: x + w / 2, w });
    x += w;
  }
  let prev = 0;
  for (const b of list) {
    // Neighbours never share a front plane: alternate proud and set back.
    const out = clamp(prev + rng.range(0.35, 0.85) * (prev > 0 ? -1 : 1) * 1.1, -1, 1);
    prev = out;
    const edge = Math.abs(b.x) / (W / 2);
    const yaw = rng.range(-0.3, 0.3);
    const splay = [rng.range(0.55, 1.15), rng.range(0.55, 1.15)];
    const front = zf * 0.62 + out * D * 0.11;
    const h = H * (1 - top * rng() - edge * edge * top * 0.8) - (out > 0.3 ? terrace * H * rng.range(0, 1) : 0);
    const hw = b.w * 0.5 + 0.28 * s;
    const mid = Math.PI / 2 + yaw;
    parts.push(buttress({
      x: b.x, z: 0, top: h, tilt: [rng.range(-0.08, 0.08), rng.range(-0.02, 0.07)],
      angles: [mid, mid - splay[0], mid + splay[1], -0.12, Math.PI + 0.12, -Math.PI / 2],
      radii: [front, front * Math.cos(splay[0]) + hw * 0.72 * Math.sin(splay[0]), front * Math.cos(splay[1]) + hw * 0.72 * Math.sin(splay[1]), hw * 1.05, hw * 1.05, zf * rng.range(0.7, 0.95)],
      batter: [rng.range(batter[0], batter[1]), rng.range(0.05, 0.2), rng.range(0.05, 0.2), 0.02, 0.02, 0],
    }));
  }
  const grooves = [];
  for (let i = 1; i < list.length; i++) {
    if (rng.chance(0.75)) grooves.push({ x: list[i].x - list[i].w / 2 + rng.range(-0.2, 0.2) * s, z: 0, dx: 0, dz: 1, w: rng.range(0.4, 0.75) * s, deep: rng.range(0.3, 0.65) * s, y1: H * 0.7 });
  }
  const beds = strataBeds(rng, { y0: -0.8 * s, y1: H * 0.93, beds: Math.max(3, H / (1.75 * s)), ledge: 0.55 * s, recess: 0.32 * s, blend: 0.24 * s, softBeds: 0.6, weld });
  const mass = massField(rng, { parts, beds, dip: [rng.range(-0.07, 0.07), rng.range(-0.04, 0.04)], wave: wave * s, scale: 1.6 * s, k: k * s, join: 0.35 * s, grooves, rough: 0.2 * s });
  return { ...mass, beds, list, zf };
}

defineAsset('rock.cliffFace', {
  description: 'Wide cliff wall segment (~12x8 m) facing +Z: buttresses, wavering ledges, erosion grooves, a ragged turf cap; the plain back is meant to be buried in a slope. Place several side by side for long escarpments.',
  radius: 6,
  params: { width: 12, height: 8, depth: 4, ...PARAMS, grassAmount: 0.3 },
  build(p, rng) {
    const W = p.width, H = p.height * rng.range(0.94, 1.06), D = p.depth, s = H / 8;
    const wall = cliffWall(rng, { W, H, D, s, columns: W / (3.1 * s) });
    const paint = paintOf(rng, p, { size: 1.9 * s, height: H, beds: wall.beds, waver: wall.waver });
    const m = bakeRock(wall.field, {
      bounds: [[-W * 0.56, -0.8, -D * 0.52], [W * 0.56, H * 1.08 + 0.3, D * 0.75]], voxel: 0.3 * s, mode: 'sharp', tris: 1400, paint,
      turf: grassLayer(rng, wall.field, p, { height: H, thickness: 0.26 * s, hang: 0.95 * s, root: 0.45 * s, f: 0.5 / s }),
    });
    const spots = [];
    for (let i = 0, k = rng.int(2, 3); i < k; i++) spots.push({ x: rng.range(-0.42, 0.42) * W, z: D * rng.range(0.5, 0.62), r: s * rng.range(0.4, 0.85), tris: 50 });
    return assemble([m, ...talus(rng, spots, paint)], false);
  },
});

defineAsset('rock.plateau', {
  description: 'Flat-topped mesa block / rock platform (~8 m wide, 2.6 m high): level turf top to stand on with a ragged fringe hanging over worn beds, and a lower step on some sides.',
  radius: 4.2,
  params: { width: 8, height: 2.6, ...PARAMS, grassAmount: 0.5 },
  build(p, rng) {
    const W = p.width * rng.range(0.92, 1.08), H = p.height, s = W / 8;
    const D = W * rng.range(0.68, 0.85);
    const lift = 0.2 * Math.min(1, H / 2.6); // turf thickness; the walking level stays at `height`
    const parts = [polyButtress(rng, { a: W * 0.43, c: D * 0.43, top: H - lift, sides: 9, tilt: 0.01, batter: [0.02, 0.2], uneven: 0.14 })];
    const n = rng.int(2, 3), a0 = rng() * TAU;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU + rng.range(-0.5, 0.5);
      parts.push(polyButtress(rng, { x: Math.cos(a) * W * 0.32, z: Math.sin(a) * D * 0.32, a: W * rng.range(0.15, 0.22), c: W * rng.range(0.13, 0.2), top: i === 0 ? H * rng.range(0.4, 0.6) : H - lift, sides: 6, tilt: 0.03 }));
    }
    const h = Math.min(s, H / 2.6);
    const beds = strataBeds(rng, { y0: -0.5, y1: H * 0.92, beds: Math.max(2, H / 1.05), ledge: 0.32 * h, recess: 0.2 * h, blend: 0.15 * h });
    const mass = massField(rng, { parts, beds, dip: [rng.range(-0.03, 0.03), rng.range(-0.03, 0.03)], wave: 0.28 * h, scale: 1.2 * s, k: 0.15 * h, join: 0.25 * h, rough: 0.14 * h });
    // Keep the top level: the undulation only shapes the sides.
    const level = (x, y, z) => (y > H - lift * 1.4 ? Math.max(mass.field(x, y, z), y - (H - lift)) : mass.field(x, y, z));
    const paint = paintOf(rng, p, { size: 1.3 * h, height: H, beds, waver: mass.waver });
    const m = bakeRock(level, {
      bounds: [[-W * 0.66, -0.55, -D * 0.68], [W * 0.66, H * 1.1 + 0.1, D * 0.68]], voxel: 0.2 * h * Math.sqrt(s / h), mode: 'sharp', tris: 1300, paint,
      turf: grassLayer(rng, level, p, { height: H, thickness: lift, hang: 0.4 * h, root: 0.4 * h, f: 0.7 / h, ledges: 0.3 }),
    });
    const spots = [];
    for (let i = 0, k = rng.int(2, 4); i < k; i++) { const a = rng() * TAU; spots.push({ x: Math.cos(a) * W * 0.54, z: Math.sin(a) * D * 0.56, r: h * rng.range(0.25, 0.5), tris: 36 }); }
    return assemble([m, ...talus(rng, spots, paint)]);
  },
});

defineAsset('rock.pillar', {
  description: 'Free-standing rock pillar (~9 m high, 3 m wide): eroded beds on an undercut foot, a slimmer waist, a heavy overhanging head and a shaggy turf cap.',
  radius: 1.9,
  params: { height: 9, width: 3, ...PARAMS, grassAmount: 0.3 },
  build(p, rng) {
    const H = p.height * rng.range(0.9, 1.1), W = p.width * rng.range(0.95, 1.1), s = W / 3;
    const parts = [polyButtress(rng, { a: W * 0.43, c: W * 0.4, top: H * 0.95, sides: 7, batter: [0, 0.03], tilt: 0.1 })];
    const a = rng() * TAU;
    parts.push(polyButtress(rng, { x: Math.cos(a) * W * 0.3, z: Math.sin(a) * W * 0.3, a: W * 0.27, c: W * 0.26, top: H * rng.range(0.45, 0.82), sides: 6, batter: [0.01, 0.06], tilt: 0.25 }));
    if (rng.chance(0.6)) parts.push(polyButtress(rng, { x: -Math.cos(a) * W * 0.3, z: -Math.sin(a) * W * 0.3, a: W * 0.24, c: W * 0.24, top: H * rng.range(0.16, 0.34), sides: 5, batter: [0.05, 0.15], tilt: 0.25 }));
    const notch = H * rng.range(0.1, 0.17), waist = H * rng.range(0.52, 0.7), lean = [rng.range(-0.05, 0.05), rng.range(-0.05, 0.05)];
    const beds = strataBeds(rng, { y0: -0.8, y1: H * 0.93, beds: H / (2.1 * s), ledge: 0.26 * s, recess: 0.15 * s, blend: 0.16 * s, softBeds: 0.45 });
    const grooves = [];
    for (let i = 0; i < 3; i++) {
      const g = a + 1.2 + i * 2.1 + rng.range(-0.4, 0.4);
      grooves.push({ x: 0, z: 0, dx: Math.cos(g), dz: Math.sin(g), w: rng.range(0.4, 0.6) * s, deep: rng.range(0.25, 0.5) * s, y1: H * 0.6 });
    }
    const mass = massField(rng, {
      parts, beds, grooves, dip: [rng.range(-0.15, 0.15), rng.range(-0.15, 0.15)], wave: 0.3 * s, scale: s, k: 0.17 * s, join: 0.25 * s, rough: 0.13 * s,
      shape: (y) => W * (0.06 * Math.exp(-(((y - notch) / (H * 0.06)) ** 2)) + 0.065 * Math.exp(-(((y - waist) / (H * 0.16)) ** 2)) - 0.02 * smoothstep(0.75, 0.95, y / H) - 0.05 * smoothstep(0.6, -0.4, y)),
    });
    const field = (x, y, z) => mass.field(x - y * lean[0], y, z - y * lean[1]);
    const paint = paintOf(rng, p, { size: 1.2 * s, height: H, beds, waver: mass.waver });
    const R = W * 0.95 + H * 0.05;
    const m = bakeRock(field, {
      bounds: [[-R, -0.8, -R], [R, H * 1.06 + 0.3, R]], voxel: 0.2 * s, mode: 'sharp', tris: 640, paint,
      turf: grassLayer(rng, field, p, { height: H, thickness: 0.2 * s, hang: 0.8 * s, root: 0.34 * s, f: 0.8 / s, ledges: 0 }),
    });
    const spots = [];
    for (let i = 0, k = rng.int(1, 2); i < k; i++) { const b = rng() * TAU; spots.push({ x: Math.cos(b) * W * 0.68, z: Math.sin(b) * W * 0.68, r: s * rng.range(0.28, 0.5), tris: 28 }); }
    return assemble([m, ...talus(rng, spots, paint)]);
  },
});

defineAsset('rock.arch', {
  description: 'Natural rock arch (~9 m wide, 5 m high): one eroded sweep of bedded rock from foot to foot, thinned by weather at the crown, with turf along the back.',
  radius: 5,
  params: { span: 6, height: 4.5, thickness: 1.1, ...PARAMS, lichen: '#9aa070', lichenAmount: 0.25, grassAmount: 0.3 },
  build(p, rng) {
    const R = p.span * rng.range(0.36, 0.4), C = p.height * rng.range(0.7, 0.8), T = p.thickness, s = T / 1.1;
    const skew = rng.range(-0.35, 0.35) * R;
    // The sweep: a chain of ellipses in (x, y) along a lopsided half ellipse, wide at the feet.
    const N = 11;
    const feet = [rng.range(0.95, 1.4), rng.range(0.95, 1.4)];
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, a = Math.PI * t;
      const foot = Math.max(smoothstep(0.42, 0, t) * feet[0], smoothstep(0.58, 1, t) * feet[1]);
      const r = T * (0.74 + foot * 0.62);
      pts.push([Math.cos(a) * (R + T * 0.7 + foot * T * 0.42) + skew * Math.sin(a) ** 2, (C + T * 0.6) * Math.sin(a) ** 0.82 - 0.5 * (1 - Math.sin(a)), r, T * (0.72 + foot * 0.42)]);
    }
    const nz = new Noise(rng.int(1, 1e6));
    const top = C + T * 1.55;
    const beds = strataBeds(rng, { y0: -0.6, y1: top, beds: top / (1.05 * s), ledge: 0.26 * s, recess: 0.16 * s, blend: 0.14 * s, softBeds: 0.45, cap: false });
    const dip = [rng.range(-0.08, 0.08), rng.range(-0.1, 0.1)];
    const waver = (x, z) => x * dip[0] + z * dip[1] + nz.noise3(x * 0.3 / s, 3, z * 0.3 / s) * 0.35 * s;
    const f = 0.42 / s, bend = rng.range(-0.05, 0.05) / s;
    const field = (x, y, z) => {
      const zz = z - bend * x * x + nz.noise3(x * 0.25 / s, 9, 0) * 0.5 * s;
      let best = Infinity;
      for (let i = 0; i < N; i++) {
        const a = pts[i], b = pts[i + 1];
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy));
        const u = Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t), rr = a[2] + (b[2] - a[2]) * t, rz = a[3] + (b[3] - a[3]) * t;
        // Squarish section: a slab-sided fin rather than a tube.
        const px = Math.abs(u) / rr, pz = Math.abs(zz) / rz;
        const q = Math.sqrt(Math.sqrt(px ** 4 + pz ** 4));
        best = Math.min(best, (q - 1) * Math.min(rr, rz));
      }
      if (best > 1.2 * s) return best;
      let d = best - beds.offset(y + waver(x, z), Math.round(x / (R * 0.8)));
      d += nz.fbm(x * f, y * f * 0.8, z * f, { octaves: 2 }) * 0.42 * s;
      // Broad planed facets: a triangle-wave fold along the sweep.
      const w = (x * 0.55 + y * 0.35) / s + nz.noise3(x * f, y * f, 4) * 0.5;
      return d + (Math.abs((((w % 2) + 2) % 2) - 1) - 0.5) * 0.24 * s * Math.sign(zz || 1);
    };
    const paint = paintOf(rng, p, { size: 1.3 * s, height: top, beds, waver, tint: p.lichen, tintAmount: p.lichenAmount + 0.05 });
    const X = R + T * 3.6 + Math.abs(skew) * 0.2;
    const m = bakeRock(field, {
      bounds: [[-X, -0.6, -T * 2.1], [X, top + T * 0.9, T * 2.1]], voxel: 0.2 * s, mode: 'sharp', tris: 1380, paint,
      turf: grassLayer(rng, field, p, { height: top, thickness: 0.19 * s, hang: 0.6 * s, root: 0.36 * s, f: 0.8 / s, ledges: 0 }),
    });
    const spots = [];
    for (let i = 0, k = rng.int(2, 3); i < k; i++) spots.push({ x: rng.sign() * (R + T * rng.range(0.4, 2.2)), z: rng.sign() * T * rng.range(1.4, 1.8), r: s * rng.range(0.28, 0.5), tris: 40 });
    return assemble([m, ...talus(rng, spots, paint)]);
  },
});
