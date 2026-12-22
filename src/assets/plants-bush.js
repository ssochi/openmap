// Leafy shrubs: a few big rounded clumps with a readable sunlit crown and a cool, deep underside.
//
// A bush is an opaque core (the clumps, painted with the light and shadow masses) and a coat of
// one-sided leaf cards on it, tilted outwards so they fringe the silhouette from every side.
// Blossoms and berries are vertex-coloured geometry in the opaque part, so every bush is two
// materials (two draws) near and one far away. The same layout is rebuilt for the low-detail levels.
import { Vector3 } from 'three';
import { PolyMesh, Vert, icoSphere, merge } from '../modeler/index.js';
import { Noise, TAU, clamp, color as toColor, colorRamp, rng as makeRng, smoothstep } from '../modeler/math.js';
import { defineAsset } from './registry.js';
import { LEAFCARD, UP, card, place, polar, randomUnit, tone, v3 } from './plants-kit.js';

/** Opaque foliage: clump cores, blossoms, berries. */
export const LEAFMASS = { foliage: true, wind: 1, rim: 0.5 };
/** Leaf cards: one-sided (their winding faces out of the bush), no shadows of their own (the cores cast them). */
export const COAT = { ...LEAFCARD, side: undefined, castShadow: false, rim: 0.4 };
delete COAT.side;

// ------------------------------------------------------------------- clumps

/** A clump: centre c, radii r = [x, y, z], turned by yaw; pow > 2 makes it boxy (clipped hedges). */
export function clump(c, rx, ry = rx, rz = rx, { yaw = 0, pow = 2 } = {}) {
  return { c, rx, ry, rz, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw), pow, r: Math.cbrt(rx * ry * rz) };
}

/** Point -> clump space scaled to the unit ball. */
function toUnit(p, k) {
  const x = p.x - k.c.x, z = p.z - k.c.z;
  return v3((x * k.cos + z * k.sin) / k.rx, (p.y - k.c.y) / k.ry, (z * k.cos - x * k.sin) / k.rz);
}

/** 1 on the surface of the clump, less inside. */
export function depthIn(p, k) {
  const u = toUnit(p, k);
  if (k.pow === 2) return u.length();
  return (Math.abs(u.x) ** k.pow + Math.abs(u.y) ** k.pow + Math.abs(u.z) ** k.pow) ** (1 / k.pow);
}

/** Surface point (scale s) and outward normal of a clump along a unit direction in its own space. */
function onClump(k, d, s = 1) {
  const f = k.pow === 2 ? 1 : 1 / (Math.abs(d.x) ** k.pow + Math.abs(d.y) ** k.pow + Math.abs(d.z) ** k.pow) ** (1 / k.pow);
  const x = d.x * k.rx * f * s, y = d.y * k.ry * f * s, z = d.z * k.rz * f * s;
  const q = k.pow - 1, g = (v) => Math.sign(v) * Math.abs(v * f) ** q;
  const nx = g(d.x) / k.rx, ny = g(d.y) / k.ry, nz = g(d.z) / k.rz;
  return {
    p: v3(k.c.x + x * k.cos - z * k.sin, k.c.y + y, k.c.z + z * k.cos + x * k.sin),
    n: v3(nx * k.cos - nz * k.sin, ny, nz * k.cos + nx * k.sin).normalize(),
  };
}

/** Evenly spread unit directions (golden spiral), turned by phase. */
function spiral(n, phase) {
  return Array.from({ length: n }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996 + phase;
    return v3(Math.cos(a) * r, y, Math.sin(a) * r);
  });
}

// ---------------------------------------------------------------- leaf mass

/**
 * The foliage of a bush.
 *   opts: { H (height), leaves: [shade, mid, sunlit], cards (density multiplier), cardSize (metres),
 *           perArea (cards per square metre), sway (wind weight at the top), detail (core subdivisions),
 *           seed (paint noise) }
 * Returns { core, coat (PolyMesh | null), clumps, H, sway(p) }.
 */
export function leafMass(rng, clumps, { H, leaves, cards = 1, cardSize = 0.36, perArea = 33, sway = 0.08, detail = 1, tilt = 0.75, seed = 1, swell = 1, lt = 0 } = {}) {
  const [shade, mid, lit] = leaves.map((c) => toColor(c));
  const cool = tone(shade.clone(), 0.035, -0.04, -0.035);
  const ramp = colorRamp([[0, cool], [0.28, shade], [0.62, mid], [1, lit]]);
  const nz = new Noise(seed);
  const C = v3(0, 0, 0);
  let area = 0;
  for (const k of clumps) { C.addScaledVector(k.c, k.r * k.r); area += k.r * k.r; }
  C.multiplyScalar(1 / area).setY(H * 0.2);
  const swayAt = (p) => sway * clamp(p.y / H) ** 1.3;

  /** Shading normal and painted light at a point of clump k (n: surface normal there). */
  const shadeAt = (p, n, k) => {
    const g = p.clone().sub(C).normalize();
    const N = n.clone().multiplyScalar(0.72).addScaledVector(g, 0.28).addScaledVector(UP, 0.1).normalize();
    let occ = 0;
    for (const o of clumps) {
      if (o === k) continue;
      occ = Math.max(occ, clamp((1.32 - depthIn(p, o)) / 0.5) * (o.c.y + o.ry > p.y ? 1 : 0.4));
    }
    const wob = nz.noise3(p.x * 2.2, p.y * 2.2, p.z * 2.2) * 0.1;
    // Two broad masses: crowns in the light, undersides in shade, a soft but clear edge between.
    const t = 0.16 + 0.6 * smoothstep(-0.5, 0.75, n.y * 0.8 + (clamp(p.y / H) - 0.45) * 0.75 + wob) + 0.24 * clamp(p.y / H) * clamp(n.y * 0.6 + 0.5);
    return { N, t: clamp(t - occ * 0.3 + wob * 0.5) };
  };

  const cores = [];
  for (const k of clumps) {
    const m = icoSphere({ radius: 1, subdivisions: detail }).rotateY(rng() * TAU).rotateX(rng() * TAU);
    for (const v of m.verts()) {
      const d = v.p.clone().normalize();
      const wob = 1 + nz.noise3(d.x * 1.4 + k.c.x * 5, d.y * 1.4, d.z * 1.4 + k.c.z * 5) * 0.12;
      const s = onClump(k, d, 0.9 * wob * swell * (d.y < -0.1 ? 1 + d.y * 0.18 : 1));
      const { N, t } = shadeAt(s.p, s.n, k);
      v.p.copy(s.p);
      if (v.p.y < 0) v.p.y = 0;
      v.n = N;
      v.col = tone(ramp(clamp(t - 0.05)), 0, 0, lt).multiplyScalar(cards > 0 ? 0.8 : 0.85); // behind the leaves; the average tone of the leaves when bare
      v.wind = swayAt(v.p);
    }
    m.faces = m.faces.filter((f) => {
      if (f.v.every((v) => v.p.y < 0.02)) return false;
      return !clumps.some((o) => o !== k && f.v.every((v) => depthIn(v.p, o) < 0.8 * swell));
    });
    cores.push(m);
  }

  // Coat of leaf cards, evenly spread, each leaning its own way out of the surface.
  const coat = [];
  if (cards > 0) {
    for (const k of clumps) {
      const surface = 4 * Math.PI * ((((k.rx * k.ry) ** 1.6 + (k.rx * k.rz) ** 1.6 + (k.ry * k.rz) ** 1.6) / 3) ** (1 / 1.6));
      for (const d0 of spiral(Math.max(8, Math.round(surface * perArea * cards)), rng() * TAU)) {
        const d = d0.addScaledVector(randomUnit(rng), 0.16).normalize();
        const size = cardSize * rng.range(0.82, 1.2);
        const s = onClump(k, d, 0.97);
        const jitter = randomUnit(rng), spin = rng() * TAU, tint = rng.range(-1, 1);
        if (d.y < -0.55 || s.p.y < size * 0.16) continue;
        if (clumps.some((o) => o !== k && depthIn(s.p, o) < 0.86)) continue;
        // Lean along the surface: seen edge-on at the outline, some cards still face the viewer.
        const lean = jitter.addScaledVector(s.n, -jitter.dot(s.n)).normalize();
        const face = s.n.clone().addScaledVector(lean, tilt * rng.range(0.6, 1.25) * (s.n.y > 0.75 ? 0.6 : 1)).addScaledVector(UP, 0.15).normalize();
        const q = card(s.p, face, size, spin);
        let low = 0.01;
        for (const v of q.verts()) low = Math.min(low, v.p.y);
        for (const v of q.verts()) {
          v.p.y += 0.01 - low;
          const { N, t } = shadeAt(v.p, s.n, k);
          // Every tuft is lit from its own top as well, so overlapping tufts separate.
          const own = (v.p.y - s.p.y) / size;
          v.col = tone(ramp(clamp(t + own * 0.26 + tint * 0.035)), tint * 0.008, 0, tint * 0.012).multiplyScalar(1.1); // the leaf mask darkens a little
          v.n = N.addScaledVector(face, 0.28).normalize();
          v.wind = swayAt(v.p) * 1.25;
        }
        coat.push(q);
      }
    }
  }
  return { core: merge(cores).shadeSmooth(), coat: coat.length ? merge(coat) : null, clumps, H, sway: swayAt, centre: C };
}

/** Spots on the outside of the mass: [{ p, n }], at least `minDistance` apart, preferring sunny flanks. */
export function massSpots(rng, mass, n, { minUp = -0.1, lift = 0.05, minDistance = 0.2, up = 0.25 } = {}) {
  const spots = [];
  const total = mass.clumps.reduce((s, k) => s + k.r * k.r, 0);
  for (let guard = 0; spots.length < n && guard < n * 60; guard++) {
    let pick = rng() * total, k = mass.clumps[0];
    for (const o of mass.clumps) { pick -= o.r * o.r; if (pick <= 0) { k = o; break; } }
    const d = randomUnit(rng).addScaledVector(UP, up).normalize();
    const s = onClump(k, d, 1);
    s.p.addScaledVector(s.n, lift);
    if (d.y < minUp || s.p.y < 0.12) continue;
    if (mass.clumps.some((o) => o !== k && depthIn(s.p, o) < 1.08)) continue;
    if (spots.some((o) => o.p.distanceTo(s.p) < minDistance)) continue;
    spots.push(s);
  }
  return spots;
}

/** Slide a point sideways along the mass by (a, b) in the tangent plane of a spot and drop it back onto the surface. */
function besideSpot(mass, spot, a, b, lift) {
  const T = new Vector3().crossVectors(Math.abs(spot.n.y) > 0.9 ? v3(1, 0, 0) : UP, spot.n).normalize();
  const B = new Vector3().crossVectors(spot.n, T);
  const p = spot.p.clone().addScaledVector(T, a).addScaledVector(B, b);
  let best = null, dist = Infinity;
  for (const k of mass.clumps) { const d = depthIn(p, k); if (d < dist) { dist = d; best = k; } }
  const s = onClump(best, toUnit(p, best).normalize(), 1);
  s.p.addScaledVector(s.n, lift);
  return s;
}

// ------------------------------------------------------------------ layouts

/**
 * Clumps of a free-growing shrub: 3-7 big overlapping masses. The seed picks the habit (domed, wide,
 * tall, lopsided, twin-headed), so neighbours differ in outline and in height (about 0.6 to 1.6 times
 * the nominal height).
 */
export function shrubLayout(p, rng) {
  const size = rng.range(0.88, 1.12);
  const habit = rng.pick(['dome', 'twin', 'tall', 'wide', 'lopsided']);
  const R = p.spread * size;
  const yaw = rng() * TAU;
  const dir = polar(yaw);
  const clumps = [];
  let H = p.height * size;
  // top: height of the clump's crown. Clumps reach (almost) down to the ground unless a radius is given.
  const add = (a, d, rx, top, ry = Math.max(rx * rng.range(0.8, 0.95), top * rng.range(0.44, 0.54)), rz = rx * rng.range(0.9, 1.05)) => {
    const c = v3(Math.cos(a) * d, Math.max(top - ry, ry * 0.45), Math.sin(a) * d);
    clumps.push(clump(c, rx, ry, rz, { yaw: a }));
  };
  if (habit === 'dome') {
    H *= rng.range(0.85, 1.05);
    add(yaw, R * 0.08, R * 0.78, H, H * 0.52);
    const n = rng.int(3, 4);
    for (let i = 0; i < n; i++) add(yaw + ((i + rng.range(-0.2, 0.2)) / n) * TAU, R * rng.range(0.58, 0.72), R * rng.range(0.42, 0.56), H * rng.range(0.42, 0.68));
  } else if (habit === 'wide') {
    H *= rng.range(0.55, 0.72);
    const n = rng.int(4, 5), L = R * rng.range(1.0, 1.25);
    for (let i = 0; i < n; i++) {
      const f = (i / (n - 1)) * 2 - 1, r = R * rng.range(0.48, 0.62) * (1 - 0.2 * Math.abs(f));
      const at = dir.clone().multiplyScalar(f * L).add(polar(yaw + Math.PI / 2).multiplyScalar(rng.range(-0.26, 0.26) * R));
      const top = H * (i === 1 ? 1 : rng.range(0.62, 0.9));
      const ry = Math.min(r * 0.9, top * 0.62);
      clumps.push(clump(v3(at.x, top - ry, at.z), r, ry, r * rng.range(0.85, 1), { yaw }));
    }
  } else if (habit === 'tall') {
    H *= rng.range(1.2, 1.5);
    const w = R * rng.range(0.6, 0.68);
    add(yaw, R * 0.1, w, H * 0.86, H * 0.46);
    add(yaw + rng.range(-0.5, 0.5), R * rng.range(0.24, 0.34), w * 0.78, H, H * 0.3);
    add(yaw + 2.4 + rng.range(-0.3, 0.3), R * 0.5, w * 0.8, H * rng.range(0.64, 0.76), H * 0.3);
    add(yaw + 4.3 + rng.range(-0.3, 0.3), R * 0.52, w * 0.78, H * rng.range(0.42, 0.54));
    if (rng.chance(0.6)) add(yaw + 0.9, R * 0.62, w * 0.66, H * rng.range(0.3, 0.38));
  } else if (habit === 'lopsided') {
    H *= rng.range(1.0, 1.25);
    add(yaw, R * 0.32, R * 0.64, H, H * 0.44);
    add(yaw + Math.PI + rng.range(-0.4, 0.4), R * rng.range(0.5, 0.62), R * 0.56, H * rng.range(0.5, 0.6));
    add(yaw + Math.PI + rng.range(0.8, 1.2), R * 0.55, R * 0.44, H * rng.range(0.34, 0.44));
    add(yaw + rng.range(0.9, 1.4), R * 0.75, R * 0.42, H * rng.range(0.5, 0.62));
  } else {
    H *= rng.range(0.85, 1.05);
    const d = R * rng.range(0.55, 0.68);
    add(yaw, d, R * 0.6, H, H * 0.46);
    add(yaw + Math.PI, d, R * 0.54, H * rng.range(0.72, 0.84), H * 0.38);
    add(yaw + Math.PI / 2, R * 0.42, R * 0.48, H * rng.range(0.42, 0.55));
    add(yaw - Math.PI / 2, R * 0.45, R * 0.46, H * rng.range(0.36, 0.5));
    if (rng.chance(0.5)) add(yaw + 0.8, R * 0.95, R * 0.34, H * 0.34);
  }
  // Centre the footprint on the origin.
  let cx = 0, cz = 0, w = 0;
  for (const k of clumps) { cx += k.c.x * k.r ** 2; cz += k.c.z * k.r ** 2; w += k.r ** 2; }
  for (const k of clumps) { k.c.x -= cx / w; k.c.z -= cz / w; }
  return { clumps, H };
}

/** Clipped hedge: boxy clumps shoulder to shoulder along X, trimmed level with only slight bulges. */
function hedgeLayout(p, rng) {
  const n = Math.max(2, Math.round(p.width / 0.62));
  const w = p.width / n, clumps = [];
  for (let i = 0; i < n; i++) {
    const top = p.height * rng.range(0.94, 1.02), ry = top * 0.52;
    clumps.push(clump(v3((i + 0.5) * w - p.width / 2, top - ry, rng.range(-0.03, 0.03)), w * 0.62, ry, p.depth * rng.range(0.47, 0.53), { pow: 3.4 }));
  }
  return { clumps, H: p.height };
}

// ------------------------------------------------------- blossoms and berries

/**
 * An open five-petalled blossom facing +Y: centre in the eye colour, notched rim (10 triangles), or a
 * plain diamond (2) for the far levels.
 */
export function blossom(r, eye, petal, { petals = 5, cup = 0.3, simple = false } = {}) {
  const m = new PolyMesh();
  const pc = toColor(petal);
  const at = (a, d, y, c) => { const v = new Vert(v3(Math.cos(a) * d, y, Math.sin(a) * d)); v.col = c.clone(); return v; };
  if (simple) {
    m.addFace([0, 3, 2, 1].map((i) => at((i / 4) * TAU, r, 0, pc)), { smooth: true });
    return m;
  }
  const deep = tone(pc.clone(), -0.01, 0.02, -0.09);
  const c = at(0, 0, -r * 0.05, pc.clone().lerp(toColor(eye), 0.75));
  const rim = [];
  for (let i = 0; i < petals * 2; i++) {
    const tip = i % 2 === 0;
    rim.push(at((-i / (petals * 2)) * TAU, tip ? r : r * 0.76, tip ? r * cup : r * cup * 0.4, tip ? pc : deep));
  }
  for (let i = 0; i < rim.length; i++) m.addFace([c, rim[i], rim[(i + 1) % rim.length]], { smooth: true });
  return m;
}

/** A round berry: the half of an icosahedron that shows, with a painted highlight. */
function berry(r, col, face, rng) {
  const hi = tone(col.clone(), 0.012, -0.08, 0.2), lo = tone(col.clone(), -0.02, 0.02, -0.12);
  const m = icoSphere({ radius: 1, subdivisions: 0 }).rotateY(rng() * TAU).rotateZ(rng() * TAU);
  m.faces = m.faces.filter((f) => f.v.reduce((s, v) => s + v.p.dot(face), 0) > -0.35);
  for (const v of m.verts()) {
    const y = v.p.y;
    v.n = v.p.clone();
    v.col = y > 0 ? col.clone().lerp(hi, y * y) : col.clone().lerp(lo, -y);
    v.p.multiplyScalar(r);
  }
  return m.shadeSmooth();
}

const swaying = (mesh, mass) => mesh.wind((q) => mass.sway(q) * 1.25);

function berries(p, rng, mass, level) {
  const out = [], base = toColor(p.berry);
  for (const s of massSpots(rng, mass, p.berries, { minUp: -0.25, lift: 0.01, minDistance: p.spread * 0.3, up: 0.15 })) {
    const k = rng.int(4, 6), tint = rng.range(-1, 1);
    const one = makeRng(rng.int(1, 1e6));
    const cl = tone(base.clone(), tint * 0.012, 0, tint * 0.03);
    if (level >= 1) {
      if (level === 1) out.push(place(blossom(p.berrySize * 2, cl, cl, { simple: true }), s.p, s.n, tint));
      continue;
    }
    // A drooping spray: berries packed side by side, a little lower and further out one after another.
    for (let i = 0; i < k; i++) {
      const a = i * 2.4 + tint * 3, d = p.berrySize * 0.82 * Math.sqrt(i);
      const q = besideSpot(mass, s, Math.cos(a) * d, Math.sin(a) * d - i * p.berrySize * 0.2, 0.015 + one.range(-0.006, 0.012));
      out.push(berry(p.berrySize * 0.5 * one.range(0.85, 1.15), tone(cl.clone(), 0, 0, one.range(-0.04, 0.03)), q.n, one).translate(q.p.x, q.p.y, q.p.z));
    }
  }
  return out.length ? [swaying(merge(out), mass)] : [];
}

function blossoms(p, rng, mass, level) {
  const out = [], hue = toColor(p.blossom), white = toColor('#fffaf2');
  const per = 6, n = Math.max(3, Math.round(p.blossoms / per));
  // Trusses: loose handfuls of blossoms side by side following the surface.
  for (const s of massSpots(rng, mass, n, { minUp: -0.05, lift: 0.02, minDistance: p.blossomSize * 4, up: 0.35 })) {
    const pale = rng() ** 2 * 0.45, tint = rng.range(-1, 1), k = rng.int(per - 3, per + 3), a0 = rng() * TAU;
    const one = makeRng(rng.int(1, 1e6));
    const c0 = tone(hue.clone().lerp(white, pale), tint * 0.01, 0, tint * 0.02);
    if (level >= 1) {
      const flat = c0.clone().lerp(toColor(p.eye), 0.22);
      const big = blossom(p.blossomSize * (level === 1 ? 1.5 : 1.8) * Math.sqrt(k / 3), flat, flat, { simple: true });
      out.push(place(big, s.p.clone().addScaledVector(s.n, 0.05), s.n, a0));
      continue;
    }
    for (let i = 0; i < k; i++) {
      const d = p.blossomSize * (1.25 * Math.sqrt(i) + one.range(-0.2, 0.2)), a = a0 + i * 2.39996;
      const q = besideSpot(mass, s, Math.cos(a) * d, Math.sin(a) * d, 0.025 + one.range(-0.015, 0.02));
      const c = tone(c0.clone().lerp(white, one() * 0.16), 0, 0, one.range(-0.02, 0.02));
      out.push(place(blossom(p.blossomSize * one.range(0.7, 1.12), p.eye, c), q.p, q.n.clone().addScaledVector(randomUnit(one), 0.35), one() * TAU));
    }
  }
  if (!out.length) return [];
  const m = merge(out);
  // Light the trusses like the clump they sit on: shading normals follow the mass, not the petal facets.
  for (const v of m.verts()) v.n = v.p.clone().sub(mass.centre).normalize().addScaledVector(UP, 0.35).normalize();
  return [swaying(m, mass)];
}

// ------------------------------------------------------------------- assets

/** Build a bush at a detail level (0 full, 1 light coat, 2 painted core only). */
export function buildBush(p, rng, level = 0, { layout = shrubLayout, deco = null, coat = {} } = {}) {
  // Independent streams: the outline and the decorations are the same at every level.
  const shape = makeRng(rng.int(1, 1e9)), leaf = makeRng(rng.int(1, 1e9)), extra = makeRng(rng.int(1, 1e9));
  const { clumps, H } = layout(p, shape);
  const o = { H, leaves: p.leaves, sway: p.sway, seed: leaf.int(1, 99999), ...coat };
  const cardSize = o.cardSize ?? 0.36;
  const mass = leafMass(leaf, clumps, level === 0 ? { ...o, cards: p.cards, cardSize }
    : level === 1 ? { ...o, cards: p.cards * 0.42, cardSize: cardSize * 1.4, detail: 0, swell: 1.16 }
      : { ...o, cards: 0, detail: 0, swell: 1.22, lt: 0.015 });
  const solid = [mass.core, ...(deco ? deco(p, extra, mass, level) : [])];
  const parts = [merge(solid).material(LEAFMASS)];
  if (mass.coat) parts.push(mass.coat.material(COAT));
  return merge(parts);
}

/** `build` and `lod` entries of a bush definition. */
export function bushAsset(options = {}) {
  const lower = (level) => (poly, p, r, ctx) => buildBush(p, makeRng(`${ctx.name}:${ctx.seed}`), level, options);
  return { build: (p, rng) => buildBush(p, rng, 0, options), lod: { levels: [lower(1), lower(2)] } };
}

const BUSH_PARAMS = {
  height: 1.15, // nominal height in metres (the seed's habit makes it 0.6 to 1.6 times this)
  spread: 0.66, // radius of the main mass
  leaves: ['#4a7656', '#76a259', '#b2d07c'], // shade (underside), mid, sunlit crown
  cards: 1, // leaf-card density (0 = smooth cores only)
  sway: 0.08, // wind weight at the top
};

defineAsset('bush.round', {
  description: 'Leafy shrub of 3-7 big rounded clumps, sunlit on top and cool underneath; the seed picks the habit (domed, wide, tall, lopsided, twin-headed; 0.6-1.8 m).',
  radius: 0.8,
  params: { ...BUSH_PARAMS },
  ...bushAsset(),
});

defineAsset('bush.berry', {
  description: 'Leafy shrub hung with drooping sprays of round berries (berry colour is a param).',
  radius: 0.8,
  params: { ...BUSH_PARAMS, height: 1.05, leaves: ['#416e54', '#669554', '#a3c674'], berry: '#d4453f', berries: 13, berrySize: 0.05 },
  ...bushAsset({ deco: berries }),
});

defineAsset('bush.flowering', {
  description: 'Leafy shrub in bloom: trusses of five-petalled blossoms with pale eyes spread over the sunny side (colour is a param).',
  radius: 0.8,
  params: { ...BUSH_PARAMS, leaves: ['#457257', '#6c9b58', '#aacb7a'], blossom: '#e2709f', eye: '#fff0b8', blossoms: 64, blossomSize: 0.048 },
  ...bushAsset({ deco: blossoms }),
});

defineAsset('bush.hedge', {
  description: 'Clipped, flat-topped hedge block with softly bulging sides (width runs along X; line several up for a hedgerow).',
  radius: 0.9,
  params: { ...BUSH_PARAMS, height: 1.0, width: 1.7, depth: 0.75, leaves: ['#437053', '#699754', '#a7c976'] },
  ...bushAsset({ layout: hedgeLayout, coat: { cardSize: 0.3, tilt: 0.5, perArea: 34 } }),
});
