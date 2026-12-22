// Building blocks shared by the tree generators (trees.js): skinned wood with root flare,
// and crowns made of flattened leaf clumps (a small dark core carrying many small leaf cards).
import { Color, Quaternion, Vector3 } from 'three';
import { PolyMesh, Vert, icoSphere, skin, sweep, spline } from '../modeler/index.js';
import { Noise, TAU, clamp, colorRamp, lerp, rng as makeRng, smoothstep } from '../modeler/math.js';

const UP = new Vector3(0, 1, 0);
const v3 = (x, y, z) => new Vector3(x, y, z);
const luma = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

// ------------------------------------------------------------------ materials

export const BARK = { color: '#ffffff', detail: 'bark', detailStrength: 1.8, softness: 0.1, noise: 0.1, rim: 0.6, shadowTint: 0.15 };
/** Dark inner volume of a clump: thick, so hardly any light comes through. */
export const LEAF_CORE = { foliage: true, wind: 1, translucency: 0.3, rim: 0.5, shadowTint: 0.35, detail: 'leafy' };
/**
 * Leaf cards (one-sided: they face out of the crown, the far side is hidden by the cores): thin cut-outs
 * that glow when back-lit. The cut-out threshold sits below the mean alpha of the 'leaf' texture (~0.34): far away, where the mip-mapped alpha flattens out, the
 * cards turn solid and keep the crown full instead of dissolving.
 */
export const LEAF_CARD = { foliage: true, alpha: 'leaf', alphaTest: 0.3, wind: 1, translucency: 0.7, rim: 0.7, shadowTint: 0.35 };

// ------------------------------------------------------------------ wood

/** Sway weight shared by wood and leaves so the crown stays on its limbs. */
export const bendWeight = (y, h, sway) => sway * clamp(y / h) ** 2;

/**
 * Root flare: `count` buttress roots leaving skeleton node `from` (the trunk base), running out
 * along the ground and diving just below it.
 */
export function addRoots(s, from, rng, { count = 4, radius = 0.3, reach = 1, phase = null, drop = 0.12 } = {}) {
  const a0 = phase ?? rng() * TAU;
  const base = s.nodes[from].p;
  for (let i = 0; i < count; i++) {
    const a = a0 + ((i + rng.range(-0.28, 0.28)) / count) * TAU;
    const len = reach * rng.range(0.75, 1.25);
    const dx = Math.cos(a), dz = Math.sin(a);
    const bend = rng.range(-0.35, 0.35);
    const ex = Math.cos(a + bend), ez = Math.sin(a + bend);
    s.branch(from, [
      [base[0] + dx * len * 0.5, radius * 0.42, base[2] + dz * len * 0.5],
      [base[0] + dx * len * 0.5 + ex * len * 0.5, -drop, base[2] + dz * len * 0.5 + ez * len * 0.5],
    ], [radius * 0.62, radius * 0.4, radius * 0.12]);
  }
}

/** Skin a skeleton into smooth, closed wood. */
export function skinWood(s, { subsurf = 1 } = {}) {
  return skin(s, { subsurf, subdivide: false, uv: false, smoothShade: true });
}

/**
 * Swept trunk for slender trees: tapered tube along `path` (Vector3[], starting at the ground)
 * with a lobed root flare; the foot continues a little below y = 0.
 */
export function sweepTrunk(path, { r0 = 0.2, r1 = 0.04, flare = 0.6, lobes = 4, sides = 8, rings = 10, phase = 0, power = 1 } = {}) {
  const foot = path[0].clone(); foot.y -= 0.3;
  const pts = [foot, ...spline(path, rings)];
  const m = sweep(pts, { sides, radius: (t) => lerp(r0, r1, clamp((t - 0.02) / 0.98) ** power), caps: false });
  const base = path[0];
  m.warp((q) => {
    const k = Math.exp(-Math.max(q.y, 0) / (r0 * 1.6));
    if (k < 0.02) return;
    const a = Math.atan2(q.z - base.z, q.x - base.x);
    const sc = 1 + flare * k * (0.6 + 0.4 * Math.cos(lobes * a + phase));
    q.x = base.x + (q.x - base.x) * sc; q.z = base.z + (q.z - base.z) * sc;
  });
  return m.shadeSmooth();
}

/** Cheap tapered twig / branch along a path (for wood too thin to be worth skinning). */
export function twig(path, r0, r1, sides = 4) {
  return sweep(path, { sides, radius: (t) => lerp(r0, r1, t), caps: false });
}

export const nodePos = (s, i) => new Vector3(...s.nodes[i].p);

/** Skeleton nodes from `from` to `target`, bowed and slightly gnarled. Returns the new node ids. */
export function branchTo(s, from, target, radii, rng, { mids = 1, bow = 0.12, gnarl = 0.08 } = {}) {
  const a = nodePos(s, from);
  const len = a.distanceTo(target);
  const pts = [];
  for (let i = 1; i <= mids; i++) {
    const t = i / (mids + 1);
    const q = a.clone().lerp(target, t);
    // Limbs leave low and curve up into the crown: sag below the chord, plus random kinks.
    q.y -= Math.sin(Math.PI * t) * bow * len;
    q.x += rng.range(-gnarl, gnarl) * len; q.y += rng.range(-gnarl, gnarl) * len * 0.5; q.z += rng.range(-gnarl, gnarl) * len;
    pts.push(q);
  }
  pts.push(target.clone());
  return s.branch(from, pts, radii);
}

/** Thin kinked sweep between two points. */
export function twigTo(from, target, r0, r1, rng, gnarl = 0.1) {
  const len = from.distanceTo(target);
  const mid = from.clone().lerp(target, 0.5);
  mid.x += rng.range(-gnarl, gnarl) * len; mid.y -= 0.05 * len; mid.z += rng.range(-gnarl, gnarl) * len;
  return twig([from, mid, target], r0, r1);
}

/**
 * Main limbs + leader for a dome crown, grown from the trunk's fork node into the clumps.
 * Adds skinned limbs to skeleton `s` and returns thin twigs (PolyMesh[]) that reach every clump.
 *   fork / below: skeleton node ids (top of the trunk and the node under it)
 *   R: trunk radius, count: number of main limbs, radius: crown radius, top: crown top (y)
 */
export function growLimbs(s, fork, below, clumps, rng, { R, count = 3, radius, top, reach = 0.5, rise = [0.2, 0.36], leader = 0.46, twigs: twigR = 0.2, gnarl = 0.13, bow = 0.2 } = {}) {
  const f = nodePos(s, fork);
  const H = top - f.y;
  const anchors = []; // { p, r } wood points twigs can start from
  // Leader: up through the middle of the crown.
  const hubP = v3(f.x + rng.range(-0.06, 0.06) * radius, f.y + H * leader, f.z + rng.range(-0.06, 0.06) * radius);
  const hub = branchTo(s, fork, hubP, [R * 0.72, R * 0.5], rng, { mids: 0 });
  const tipP = v3(hubP.x + rng.range(-0.1, 0.1) * radius, f.y + H * 0.8, hubP.z + rng.range(-0.1, 0.1) * radius);
  branchTo(s, hub[0], tipP, [R * 0.36, R * 0.12], rng, { mids: 0 });
  anchors.push({ p: hubP, r: R * 0.42 }, { p: tipP, r: R * 0.12 }, { p: hubP.clone().lerp(tipP, 0.5), r: R * 0.25 });
  // Main limbs: leave the trunk at staggered heights, run out and curve up into the crown.
  const a0 = rng() * TAU;
  const lowOnes = below === null ? [] : count > 3 ? [rng.int(0, 1), rng.int(2, 3)] : [rng.int(0, count - 1)];
  for (let i = 0; i < count; i++) {
    const a = a0 + ((i + rng.range(-0.25, 0.25)) / count) * TAU;
    const d = radius * reach * rng.range(0.8, 1.2);
    const from = lowOnes.includes(i) ? below : fork;
    const end = v3(f.x + Math.cos(a) * d, f.y + H * rng.range(rise[0], rise[1]), f.z + Math.sin(a) * d);
    const k = rng.range(0.85, 1.1);
    const ids = branchTo(s, from, end, [R * 0.5 * k, R * 0.42 * k, R * 0.3 * k, R * 0.15 * k], rng, { mids: 2, bow, gnarl });
    anchors.push({ p: end, r: R * 0.15 }, { p: nodePos(s, ids[1]), r: R * 0.28 }, { p: nodePos(s, ids[0]), r: R * 0.4 });
  }
  // Twigs: every clump hangs on the nearest piece of wood that is not above it.
  const out = [];
  for (const cl of clumps) {
    const tip = v3(cl.c.x, cl.c.y - cl.r * cl.squash * cl.flat * 0.25, cl.c.z);
    let best = null, bd = Infinity;
    for (const an of anchors) {
      const dist = an.p.distanceTo(tip) + Math.max(0, an.p.y - tip.y) * 2.5;
      if (dist < bd) { bd = dist; best = an; }
    }
    if (best.p.distanceTo(tip) < cl.r * 0.25) continue; // the limb already ends inside this clump
    out.push(twigTo(best.p, tip, Math.min(best.r * 0.9, R * twigR), R * 0.05, rng));
  }
  return out;
}

/**
 * Clump layout for a dome-shaped crown: `count` leaf clumps spiralling up the surface of an
 * ellipsoidal envelope (widest a bit below the middle), each just inside it.
 *   center: [x, z], base / top: crown extent in y, radius: crown radius
 *   size: clump radius range as a fraction of `radius`, squash / flat: see clump()
 *   low: sine of the lowest clump elevation (negative = hanging below the widest level)
 *   rim: low clumps stay out at the crown's rim (false = they tuck in towards the trunk)
 */
export function domeClumps(rng, { center = [0, 0], base, top, radius, count = 11, size = [0.3, 0.47], squash = [0.7, 0.92], flat = 0.45, low = -0.25, wide = 0.4, jitter = 1, lopsided = 0.14, rim = true } = {}) {
  const out = [];
  const cy = lerp(base, top, wide);
  const a0 = rng() * TAU;
  // A lopsided envelope (longer one way, shorter the other) keeps the silhouette from being a ball.
  const la = rng() * TAU, lk = rng.range(0.4, 1) * lopsided;
  for (let i = 0; i < count; i++) {
    const u = (i + 0.5) / count;
    const sinE = clamp(lerp(low, 1, u ** 1.15) + rng.range(-0.08, 0.08) * jitter, -1, 1);
    // Below the widest level the clumps stay out at the rim: the fork and limbs remain visible.
    const cosE = Math.sqrt(1 - sinE * sinE * (sinE < 0 && rim ? 0.3 : 1));
    const a = a0 + i * 2.39996 + rng.range(-0.3, 0.3) * jitter;
    const r = radius * rng.range(size[0], size[1]) * (1 - 0.1 * u) * 0.96;
    const sq = rng.range(squash[0], squash[1]);
    const stretch = 1 + lk * Math.cos(a - la) + lk * 0.6 * Math.cos(2 * (a - la) + 1.3);
    const ex = Math.max(radius * stretch - r * 0.8, 0) * rng.range(0.84, 1.1);
    // Lower clumps hang to ragged depths (no flat crown bottom).
    const ey = sinE >= 0 ? Math.max(top - cy - r * sq * 0.95, 0) : Math.max(cy - base - r * sq * flat, 0) * rng.range(0.75, 1.3);
    out.push(clump(v3(center[0] + Math.cos(a) * cosE * ex, cy + sinE * ey, center[1] + Math.sin(a) * cosE * ex), r, sq, flat, { tint: rng.range(0.9, 1.07) }));
  }
  return out;
}

/**
 * Bark colours, baked occlusion (ground contact, forks, under the crown), lumps and wind.
 *   bark: [dark, light]   h: tree height   radius: trunk radius
 *   blockers: meshes that shade the wood (the crown cores)
 */
export function finishWood(mesh, { bark, h, radius, sway = 0.12, seed = 1, blockers = [], lumps = 0.1, fade = 0.6, ao = 0.45, moss = null, mossAmount = 1, material = BARK } = {}) {
  const nz = new Noise(seed);
  if (lumps > 0) {
    // Lumpy only where the wood is thick (low on the trunk): twigs must not wobble apart.
    mesh.displace((p) => nz.fbm(p.x * 1.6 / radius * 0.3, p.y * 0.5 / radius * 0.3, p.z * 1.6 / radius * 0.3, { octaves: 2 }) * lumps * radius * clamp(1.15 - p.y / (h * 0.5)));
  }
  const ramp = colorRamp([[0, bark[0]], [0.35, new Color(bark[0]).lerp(new Color(bark[1]), 0.6)], [1, bark[1]]]);
  const mossC = moss ? new Color(moss) : null;
  mesh.colorBy((p, v, n) => {
    const t = clamp(p.y / (h * fade)) + nz.noise3(p.x * 2.1, p.y * 0.7, p.z * 2.1) * 0.22;
    const c = ramp(clamp(t));
    // Undersides of limbs sit in the crown's shade.
    c.multiplyScalar(1 - 0.16 * clamp(-n.y));
    if (mossC) {
      const m = smoothstep(0.1, 0.5, nz.noise3(p.x * 1.3 + 9, p.y * 0.9, p.z * 1.3) + 0.35 * n.y + 0.3 - p.y / (h * 0.22));
      c.lerp(mossC, m * 0.8 * clamp(mossAmount));
    }
    return c;
  });
  if (ao > 0) mesh.vertexColorFromAO({ samples: 10, distance: Math.max(radius * 3.2, 0.5), strength: ao, ground: 0, blockers, seed, tint: '#241d2b' });
  mesh.wind((p) => bendWeight(p.y, h, sway));
  return mesh.material(material);
}

// ------------------------------------------------------------------ crown

/**
 * One leaf clump: a flattened ellipsoid around `c`. { c: Vector3, r, squash (height / radius of
 * the upper half), flat (the underside is `flat` times shallower still), tint (brightness) }.
 */
export const clump = (c, r, squash = 0.55, flat = 0.45, extra = {}) => ({ c, r, squash, flat, ...extra });

/** Position relative to a clump in its unit-sphere space (|l| = 1 on the clump surface). */
function rel(p, cl, out = new Vector3()) {
  out.subVectors(p, cl.c).divideScalar(cl.r);
  out.y /= out.y >= 0 ? cl.squash : cl.squash * cl.flat;
  return out;
}

/**
 * Build a crown from clumps. Returns { core, cards } (cards may be null), both shaded and with
 * wind weights and materials. Options:
 *   colors: [shade, mid, sunlit]   h: tree height (wind)   seed
 *   cards: total number of leaf cards   cardSize: metres (edge of a card)
 *   sway / flutter: wind weights (whole-tree bend at the top / extra leaf flutter)
 *   hang: 0..1 cards hang vertically (drooping foliage)   up: 0..1 cards lean upward (columnar trees)
 *   core: relative size of the dark inner volume (0 = none)   coreShade: its brightness
 *   detail: icosphere subdivisions of a core   under: card density on the underside (0..1)
 *   accent / accentAmount: a second leaf colour on a fraction of the cards (blossom, autumn)
 *   globalNormals: 0..1 how much normals radiate from the whole crown instead of each clump
 */
export function buildCrown(clumps, opts = {}) {
  const {
    colors, h, seed = 1, cards = 600, cardSize = 0.5, sway = 0.14, flutter = 0.05, hang = 0, up = 0,
    core = 0.72, coreShade = 0.8, tiles = 2, openBelow = false, detail = 1, under = 0.75, accent = null, accentAmount = 0,
    globalNormals = 0.55, tilt = 0.6, lift = 0.05, noise = 0.16, cardMaterial = LEAF_CARD, coreMaterial = LEAF_CORE,
  } = opts;
  const r = makeRng(seed);
  const nz = new Noise(seed);
  const ramp = colorRamp([[0.14, colors[0]], [0.55, colors[1]], [0.94, colors[2]]]);
  const accentC = accent && accentAmount > 0 ? new Color(accent) : null;
  const midLuma = luma(ramp(0.52));

  // Crown extents.
  let y0 = Infinity, y1 = -Infinity;
  const C = v3(0, 0, 0);
  let wsum = 0;
  for (const cl of clumps) {
    y0 = Math.min(y0, cl.c.y - cl.r * cl.squash * cl.flat);
    y1 = Math.max(y1, cl.c.y + cl.r * cl.squash);
    const w = cl.r * cl.r;
    C.addScaledVector(cl.c, w); wsum += w;
  }
  C.divideScalar(wsum || 1);
  C.y = lerp(y0, y1, 0.15); // low centre: global normals point up and out

  const l = new Vector3(), g = new Vector3(), t = new Vector3();
  /** Normal + colour of a leaf point `p` that belongs to clump `i` (k = brightness). */
  const shade = (p, i, k, vert, own = null, bias = 0) => {
    const cl = clumps[i];
    rel(p, cl, l);
    const len = l.length() || 1;
    const ly = l.y / len;
    // Normal: out of the clump, biased upward, mixed with the whole crown's radial direction.
    l.multiplyScalar(1 / len); l.y += 0.35; l.normalize();
    g.subVectors(p, C); g.y *= 0.8; g.normalize();
    const n = l.lerp(g, globalNormals);
    if (own) n.lerp(own, 0.2);
    vert.n = n.normalize().clone();
    // Occlusion: buried in / lying under other clumps.
    let occ = 0, shadow = 0;
    for (let j = 0; j < clumps.length; j++) {
      if (j === i) continue;
      const o = clumps[j];
      const q = rel(p, o, t).length();
      if (q < 1.25) occ = Math.max(occ, 1 - q / 1.25);
      const dy = o.c.y - p.y;
      if (dy > 0) {
        const hd = Math.hypot(p.x - o.c.x, p.z - o.c.z) / o.r;
        if (hd < 1.1) shadow = Math.max(shadow, (1 - hd / 1.1) * clamp(dy / (o.r * 0.6)) * clamp(1.6 - dy / (o.r * 2.2)));
      }
    }
    const tl = 0.5 + 0.5 * ly;
    const tg = clamp((p.y - y0) / Math.max(y1 - y0, 1e-3));
    let tt = 0.6 * tl + 0.4 * tg + nz.noise3(p.x * 0.45, p.y * 0.45, p.z * 0.45) * noise;
    // Occlusion walks down the colour ramp (hue shifts to the cool shade colour) instead of darkening twice.
    tt += bias - 0.34 * smoothstep(0, 0.6, occ) - 0.3 * shadow;
    const col = ramp(clamp(tt));
    col.multiplyScalar(k * (cl.tint ?? 1));
    vert.col = col;
    return tt;
  };
  const windAt = (p, i, f) => bendWeight(p.y, h, sway) + flutter * f;

  // --- cores: small dark volumes that stop the crown from being see-through
  const coreMesh = new PolyMesh();
  if (core > 0) {
    clumps.forEach((cl, i) => {
      const k = (cl.core ?? 1) * core;
      if (k <= 0) return;
      const b = icoSphere({ radius: 1, subdivisions: cl.detail ?? detail })
        .displace({ noise: 'fbm', scale: 1.5, strength: 0.2, seed: r.int(1, 9999), octaves: 2 })
        .rotateY(r() * TAU);
      b.warp((q) => {
        // The lower half is drawn up: seen from below the core stays behind the leaves instead of closing them with a disc.
        q.y *= q.y >= 0 ? cl.squash : cl.squash * cl.flat * 0.5;
        q.multiplyScalar(cl.r * k).add(cl.c);
      });
      // Drop faces buried inside other cores, and the underside: from below the crown is open
      // (limbs, gaps and back-lit leaves instead of a closed blob).
      b.faces = b.faces.filter((f) => {
        const fc = f.center(new Vector3());
        if (openBelow && fc.y < cl.c.y - cl.r * cl.squash * cl.flat * k * 0.35) return false;
        for (let j = 0; j < clumps.length; j++) {
          if (j === i) continue;
          const kj = (clumps[j].core ?? 1) * core;
          if (kj > 0 && rel(fc, clumps[j], t).length() < kj * 0.72) return false;
        }
        return true;
      });
      const normals = b.vertexNormals();
      b.verts().forEach((v, vi) => {
        shade(v.p, i, coreShade, v, normals[vi], -0.1);
        v.wind = windAt(v.p, i, 0.3);
      });
      coreMesh.join(b);
    });
    coreMesh.shadeSmooth().material(coreMaterial);
  }

  // --- leaf cards
  let cardMesh = null;
  if (cards > 0) {
    cardMesh = new PolyMesh();
    const total = clumps.reduce((a, cl) => a + cl.r * cl.r * (cl.leaves ?? 1), 0);
    const q = new Quaternion(), q2 = new Quaternion(), axis = new Vector3();
    const d = new Vector3(), p = new Vector3(), nd = new Vector3();
    const corners = [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]];
    const uv = [[0, 0], [tiles, 0], [tiles, tiles], [0, tiles]]; // the cut-out repeats: tiles x tiles leaf clusters per card
    clumps.forEach((cl, i) => {
      const want = Math.round((cards * cl.r * cl.r * (cl.leaves ?? 1)) / total);
      let made = 0;
      // Directions follow a jittered golden spiral, so no patch of the core stays bald; every further round
      // (cards lost to neighbours) starts at another angle.
      const round = Math.max(8, Math.round(want * 1.15)), a0 = r() * TAU;
      for (let guard = 0; made < want && guard < want * 12; guard++) {
        const g0 = guard % round, turn = Math.floor(guard / round);
        // Direction on the unit sphere; the underside is sparse.
        const y = clamp(1 - (2 * (((g0 * 0.618034 + turn * 0.37) % 1) * round + r.range(-0.4, 0.4) + 0.5)) / round, -1, 1);
        const a = a0 + g0 * 0.7548777 * TAU + turn * 1.3 + r.range(-0.25, 0.25), s = Math.sqrt(1 - y * y);
        d.set(Math.cos(a) * s, y, Math.sin(a) * s);
        if (d.y < -0.05 && r() > under) continue;
        const rad = r.range(0.84, 1.1) * (1 + 0.1 * nz.noise3(d.x * 1.7 + i * 7.1, d.y * 1.7, d.z * 1.7));
        p.copy(d).multiplyScalar(rad);
        p.y *= p.y >= 0 ? cl.squash : cl.squash * cl.flat;
        p.multiplyScalar(cl.r).add(cl.c);
        // Skip cards buried inside a neighbouring clump.
        let buried = false;
        for (let j = 0; j < clumps.length && !buried; j++) if (j !== i && rel(p, clumps[j], t).length() < 0.78) buried = true;
        if (buried) continue;
        const size = cardSize * r.range(0.75, 1.3) * (cl.cardScale ?? 1);
        // Orientation: facing out of the clump (rounder than the flattened clump itself).
        nd.copy(d); nd.y = nd.y * 0.75 + 0.12 + up * 0.9;
        if (hang > 0) { nd.y *= 1 - hang; p.y -= hang * size * 0.35; }
        nd.normalize();
        q.setFromUnitVectors(UP, nd);
        const ta = r() * TAU;
        q.multiply(q2.setFromAxisAngle(axis.set(Math.cos(ta), 0, Math.sin(ta)), r() * tilt));
        q.multiply(q2.setFromAxisAngle(UP, r() * TAU));
        p.addScaledVector(nd, lift * cl.r);
        const k = r.range(0.93, 1.07);
        const useAccent = accentC && r() < accentAmount;
        const verts = corners.map(([cx, cz]) => {
          const v = new Vert(v3(cx * size, 0, cz * size).applyQuaternion(q).add(p));
          shade(v.p, i, k, v);
          if (useAccent) v.col.copy(accentC).multiplyScalar(clamp(luma(v.col) / midLuma, 0.5, 1.3));
          v.wind = windAt(v.p, i, r.range(0.6, 1));
          return v;
        });
        cardMesh.addFace(verts, { smooth: true, uv });
        made++;
      }
    });
    cardMesh.material(cardMaterial);
  }
  return { core: core > 0 ? coreMesh : null, cards: cardMesh, center: C, y0, y1 };
}
