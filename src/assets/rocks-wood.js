// Woodland props: fallen logs, hollow trunks, driftwood, stumps, twigs. Every generator returns
// a PolyMesh standing on y = 0 at the origin (logs are sunk a little into the ground).
import { Vector3 } from 'three';
import { PolyMesh, Vert, loft, merge } from '../modeler/index.js';
import { Noise, TAU, clamp, lerp, smoothstep } from '../modeler/math.js';
import { defineAsset } from './registry.js';
import { growPath, limb } from './parts.js';
import { col } from './rocks-sdf.js';

const WOOD = { color: '#ffffff' };
// Lying logs: the bark detail runs along local Y, i.e. around their girth, so they take the undirected one.
const LOG = { color: '#ffffff', detail: 'painterly' };
const BARE = { color: '#ffffff', detail: 'wood' };
const UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0);

const centroid = (ring) => ring.reduce((s, q) => s.add(q), new Vector3()).multiplyScalar(1 / ring.length);

/**
 * A filled disc capping a tube end, made of concentric rings so it can carry
 * tree-ring colours. ring: Vert positions (Vector3[]) of the tube end in order,
 * center: Vector3; returns a PolyMesh whose faces face away from `inward`.
 */
function ringCap(ring, center, { rings = 5, colors = ['#4b3626', '#d9b98a', '#bf9663', '#a87b4c'], seed = 1, outward = null } = {}) {
  const m = new PolyMesh();
  const nz = new Noise(seed);
  const levels = [];
  for (let k = 0; k <= rings; k++) {
    const t = k === 0 ? 1 : 0.9 * (1 - (k - 1) / (rings - 1)); // 1 = rim; the bark ring is thin
    if (k === rings) { levels.push([new Vert(center.clone())]); break; }
    levels.push(ring.map((q, j) => {
      const wob = k === 0 ? 0 : nz.noise3(j * 0.7, k * 1.3, 0) * 0.08;
      return new Vert(center.clone().lerp(q, t * (1 + wob)));
    }));
  }
  // Orientation: the cap normal must point along `outward`.
  const a = ring[0].clone().sub(center), b = ring[1].clone().sub(center);
  const flip = outward && a.cross(b).dot(outward) < 0;
  const add = (vs, c) => { m.addFace(flip ? [...vs].reverse() : vs, { col: c }); };
  const bandCol = (k) => (k === 0 ? colors[0] : k === rings - 1 ? colors[3] : k % 2 ? colors[1] : colors[2]);
  const crack = nz.noise3(3, 1, 4) * 0.5 + 0.5; // a drying crack darkens one wedge of the face
  const nr = ring.length;
  const shade = (k, j) => col(bandCol(k)).multiplyScalar(k > 0 && j === Math.floor(crack * nr) ? 0.7 : 1 + nz.noise3(j * 0.9, k, 8) * 0.12);
  for (let k = 0; k < rings; k++) {
    const A = levels[k], B = levels[k + 1];
    for (let j = 0; j < nr; j++) {
      const j1 = (j + 1) % nr;
      if (B.length === 1) add([A[j], A[j1], B[0]], shade(k, j));
      else add([A[j], A[j1], B[j1], B[j]], shade(k, j));
    }
  }
  return m;
}

/**
 * Bark colouring: long streaky grooves along `axis` ('x' log, 'y' stump), lighter ridges, baked
 * light (dark underside and ground contact, sky-lit top) and an optional film of moss creeping
 * over the top-facing side. radius: trunk radius (scale of the ground shadow), ground: y of the soil.
 */
function paintBark(m, rng, { bark, moss = null, mossAmount = 0, axis = 'x', radius = 0.3, ground = 0, low = 0 }) {
  const nz = new Noise(rng.int(1, 1e6));
  const dark = col(bark[0]), light = col(bark[1]);
  const st = (q) => (axis === 'x' ? nz.noise3(q.x * 0.9, q.y * 14, q.z * 14) : nz.noise3(q.x * 14, q.y * 0.9, q.z * 14));
  m.colorBy((q, v, n) => {
    const ridge = v.ridge ?? 0.5;
    const streak = st(q);
    const blotch = nz.fbm(q.x * 1.2 + 5, q.y * 1.2, q.z * 1.2, { octaves: 2 });
    const c = dark.clone().lerp(light, clamp(0.06 + ridge * 0.72 + streak * 0.35 + blotch * 0.35));
    const sky = 0.74 + 0.32 * smoothstep(-0.7, 0.9, n.y);
    const contact = 0.58 + 0.42 * smoothstep(0, radius * 0.9, q.y - ground);
    return c.multiplyScalar(sky * contact);
  });
  if (moss && mossAmount > 0) {
    const mc = col(moss), ml = mc.clone().lerp(col('#b7c47c'), 0.45), md = mc.clone().multiplyScalar(0.6);
    const f = 0.55 / radius;
    const swell = [];
    m.colorBy((q, v, n) => {
      const e = nz.fbm(q.x * f + 9, q.y * f, q.z * f, { octaves: 2 });
      // `low` > 0: the moss also climbs up from the ground (stumps, root flares).
      const cover = n.y * 0.75 + e * 1.1 + low * (1 - smoothstep(0, radius * 1.6, q.y - ground)) - (1 - mossAmount) * 0.85;
      const k = smoothstep(-0.02, 0.16, cover);
      if (k > 0) swell.push([v, n.clone(), k]);
      return v.col.clone().lerp(md.clone().lerp(mc, clamp(k * 1.4 - 0.4)).lerp(ml, clamp(cover * 0.9 + e * 0.6) * (0.4 + 0.6 * smoothstep(0, 0.9, n.y))), k * 0.95);
    });
    for (const [v, n, k] of swell) v.p.addScaledVector(n, k * radius * 0.09); // a cushion, not paint
  }
  return m;
}

/** Mark ridge / groove vertices of a lofted tube (loft clones positions, so match by value). */
function tagRidges(mesh, rings) {
  const key = (q) => `${q.x},${q.y},${q.z}`;
  const map = new Map();
  for (const ring of rings) ring.forEach((q, j) => map.set(key(q), j % 2 ? 0 : 1));
  for (const v of mesh.verts()) v.ridge = map.get(key(v.p)) ?? 0.5;
  return mesh;
}

/**
 * Bark tube along a path (Vector3[]) with a grooved, lumpy cross-section.
 *   twist       the grooves spiral by this many radians from end to end
 *   jag0 / jag1 (j, angle) => metres the first / last ring vertex sticks out along the axis
 *               (splintered, broken ends)
 * Returns { mesh, rings, first, last, at(t, angle, scale, add) } where at() is a point on (scale
 * = 1, add = 0) or relative to the bark surface; angle PI/2 is the top of a lying trunk.
 */
function barkTube(path, radiusAt, rng, { sides = 10, groove = 0.08, lump = 0.12, twist = 0, jag0 = null, jag1 = null } = {}) {
  const nz = new Noise(rng.int(1, 1e6));
  const ph = rng() * TAU;
  const n = path.length;
  const fr = path.map((c, i) => {
    const tan = path[Math.min(i + 1, n - 1)].clone().sub(path[Math.max(i - 1, 0)]).normalize();
    const u = new Vector3().crossVectors(Math.abs(tan.y) < 0.9 ? UP : X, tan).normalize();
    return { c, tan, u, w: new Vector3().crossVectors(tan, u) };
  });
  const surf = (t, a) => radiusAt(t) * (1 + nz.noise3(Math.cos(a) * 1.5 + ph, Math.sin(a) * 1.5, t * 3) * lump);
  const rings = fr.map((f, i) => {
    const t = i / (n - 1);
    const jag = i === 0 ? jag0 : i === n - 1 ? jag1 : null;
    const ring = [];
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * TAU + twist * t;
      const rr = surf(t, a) * (1 - groove * (j % 2 ? 1.1 + nz.noise3(j * 3.7, t * 5, ph) * 0.9 : nz.noise3(j * 2.3, t * 4, 7) * 0.35));
      const q = f.c.clone().addScaledVector(f.u, Math.cos(a) * rr).addScaledVector(f.w, Math.sin(a) * rr);
      if (jag) q.addScaledVector(f.tan, (i === 0 ? -1 : 1) * jag(j, a));
      ring.push(q);
    }
    return ring;
  });
  const m = tagRidges(loft(rings, { closed: true, caps: false }), rings);
  // loft winding depends on the frame handedness: make sure normals face out.
  const f = m.faces[0];
  if (f.normal().dot(f.center().sub(path[0])) < 0) m.flip(true);
  const at = (t, a, scale = 1, add = 0) => {
    const x = clamp(t) * (n - 1), i = Math.min(Math.floor(x), n - 2), k = x - i;
    const A = fr[i], B = fr[i + 1];
    const dir = A.u.clone().lerp(B.u, k).multiplyScalar(Math.cos(a)).add(A.w.clone().lerp(B.w, k).multiplyScalar(Math.sin(a))).normalize();
    return A.c.clone().lerp(B.c, k).addScaledVector(dir, surf(t, a) * scale + add);
  };
  return { mesh: m, rings, first: rings[0], last: rings[n - 1], at };
}

/** Splintered end: every other fibre sticks out, optionally with one long tongue towards `dir`. */
function splinters(rng, sides, r, { long = 0.5, dir = null, tongue = 1 } = {}) {
  const k = Array.from({ length: sides }, () => rng() ** 2);
  return (j, a) => r * (0.08 + k[j] * long + (dir === null ? 0 : Math.max(0, Math.cos(a - dir)) ** 2 * tongue));
}

/** Close a tube end: sawn (flat, growth rings) or broken (dished, splintered wood). */
function endCap(ring, outward, rng, { bark, wood, broken = false, radius = 0.3, rings = 4 }) {
  const c = centroid(ring);
  if (!broken) return ringCap(ring, c, { rings, colors: [bark[0], ...wood].map(col), seed: rng.int(1, 999), outward });
  c.addScaledVector(outward.clone().normalize(), -radius * 0.3);
  const w1 = col(wood[1]).multiplyScalar(0.82), w2 = col(wood[2]).multiplyScalar(0.62);
  return ringCap(ring, c, { rings: 2, colors: [w1, w1, w2, w2], seed: rng.int(1, 999), outward });
}

/** Broken branch stub growing out of a trunk point. */
function branchStub(at, dir, r, len, rng, { bark, wood }) {
  const sp = [at.clone(), at.clone().addScaledVector(dir, len * 0.6), at.clone().addScaledVector(dir, len).add(new Vector3(rng.range(-0.1, 0.1), rng.range(-0.05, 0.1), rng.range(-0.1, 0.1)).multiplyScalar(len))];
  const stub = barkTube(sp, (t) => r * lerp(1.15, 0.72, t), rng, { sides: 6, groove: 0.05, jag1: splinters(rng, 6, r, { long: 0.7 }) });
  stub.mesh.shadeSmooth(50);
  paintBark(stub.mesh, rng, { bark, axis: 'y', radius: r * 3, ground: -1 });
  return [stub.mesh, endCap(stub.last, dir, rng, { bark, wood, broken: true, radius: r })];
}

defineAsset('log.fallen', {
  description: 'Fallen tree trunk lying on its side (~3 m): sawn or splintered ends with growth rings, branch stubs, cushions of moss on top.',
  radius: 1.6,
  params: {
    length: 3,
    radius: 0.3,
    bark: ['#4f453a', '#a08e77'],
    wood: ['#e9dab8', '#cdb68c', '#a98c62'], // cut-end ring colours: light, mid, heart
    moss: '#66803a',
    mossAmount: 0.3,
  },
  build(p, rng) {
    const L = p.length * rng.range(0.85, 1.15), R = p.radius * rng.range(0.85, 1.15);
    const seg = 9, sides = 16;
    const bend = rng.range(-0.18, 0.18), sag = rng.range(-0.05, 0.05);
    const path = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      path.push(new Vector3((t - 0.5) * L, R * 0.85 + Math.sin(t * Math.PI) * sag, Math.sin(t * Math.PI) * bend * L * 0.3));
    }
    const taper = rng.range(0.68, 0.85);
    // Knots: the trunk swells where a branch used to grow.
    const knots = Array.from({ length: rng.int(1, 2) }, (_, k) => (k + rng.range(0.25, 0.75)) / 2 * 0.7 + 0.15);
    const radius = (t) => R * lerp(1, taper, t) * (1 + 0.28 * Math.exp(-t * 12)) * (1 + knots.reduce((s, k) => s + 0.1 * Math.exp(-(((t - k) / 0.07) ** 2)), 0));
    const brokenA = rng.chance(0.3), brokenB = rng.chance(0.65);
    const tube = barkTube(path, radius, rng, {
      sides, groove: 0.13, twist: rng.range(-0.7, 0.7),
      jag0: brokenA ? splinters(rng, sides, R, { long: 0.5 }) : null,
      jag1: brokenB ? splinters(rng, sides, R * taper, { long: 0.7, dir: rng() * TAU, tongue: rng.range(0.4, 1.3) }) : null,
    });
    const ground = R * 0.2; // sunk this deep
    tube.mesh.shadeSmooth(50);
    paintBark(tube.mesh, rng, { bark: p.bark, moss: p.moss, mossAmount: 0.15 + p.mossAmount * 1.2, radius: R, ground });
    const parts = [
      tube.mesh,
      endCap(tube.first, path[0].clone().sub(path[1]), rng, { bark: p.bark, wood: p.wood, broken: brokenA, radius: R }),
      endCap(tube.last, path[seg].clone().sub(path[seg - 1]), rng, { bark: p.bark, wood: p.wood, broken: brokenB, radius: R * taper }),
    ];
    for (const k of knots) {
      const a = Math.PI / 2 + rng.range(0.5, 1.5) * rng.sign();
      const from = tube.at(k, a, 0.6);
      const dir = tube.at(k, a, 1.6).sub(from).normalize().add(new Vector3(rng.range(-0.35, 0.35), 0.15, 0)).normalize();
      parts.push(...branchStub(from, dir, R * rng.range(0.24, 0.34), R * rng.range(1.0, 2.0), rng, p));
    }
    const m = merge(parts);
    m.rotateY(rng() * TAU).translate(0, -ground, 0);
    return m.material(LOG);
  },
});

defineAsset('log.hollow', {
  description: 'Big hollow fallen trunk (~4.5 m long, 1.2 m across), half sunk into the ground: dark hollow you can look through, one splintered end, thick moss cushions on top.',
  radius: 2.4,
  params: {
    length: 4.5,
    radius: 0.6,
    bark: ['#4b4238', '#988771'],
    wood: ['#dcc9a2', '#b69e78', '#8b7455'], // broken rim / inner wall colours: light, mid, dark
    moss: '#66803a',
    mossAmount: 0.5,
  },
  build(p, rng) {
    const L = p.length * rng.range(0.9, 1.1), R = p.radius * rng.range(0.9, 1.1);
    const seg = 9, sides = 18;
    const bend = rng.range(-0.14, 0.14);
    const path = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      path.push(new Vector3((t - 0.5) * L, R * 0.78 - t * R * 0.08, Math.sin(t * Math.PI) * bend * L * 0.3));
    }
    const taper = rng.range(0.78, 0.9);
    const radius = (t) => R * lerp(1, taper, t) * (1 + 0.3 * Math.exp(-t * 9));
    const low = -Math.PI / 2 + rng.range(-0.5, 0.5); // the long tongue of the broken end lies on the ground
    const tube = barkTube(path, radius, rng, {
      sides, groove: 0.12, lump: 0.15, twist: rng.range(-0.5, 0.5),
      jag0: splinters(rng, sides, R, { long: 0.22 }),
      jag1: splinters(rng, sides, R, { long: 0.5, dir: low, tongue: rng.range(0.9, 1.6) }),
    });
    const ground = R * 0.24;
    tube.mesh.shadeSmooth(50);
    paintBark(tube.mesh, rng, { bark: p.bark, moss: p.moss, mossAmount: 0.15 + p.mossAmount * 0.9, radius: R, ground });
    // Inner wall: the outer rings pulled towards the axis; nearly black deep inside.
    const nz = new Noise(rng.int(1, 1e6));
    const wall = rng.range(0.15, 0.2);
    const inner = tube.rings.map((ring, i) => ring.map((q, j) => path[i].clone().lerp(q, 1 - wall * (1 + nz.noise3(i * 0.9, j * 0.8, 0) * 0.35))));
    const hole = loft(inner, { closed: true, caps: false });
    const hf = hole.faces[0];
    if (hf.normal().dot(hf.center().sub(path[0])) > 0) hole.flip(true);
    hole.shadeSmooth(60);
    const deep = col('#17100b'), shallow = col(p.wood[2]).multiplyScalar(0.6);
    hole.colorBy((q) => shallow.clone().lerp(deep, smoothstep(0.02, 0.3, Math.min(q.distanceTo(path[0]), q.distanceTo(path[seg])) / L)));
    // Broken rims between bark and hollow.
    const rim = (outer, innerRing, outward) => {
      const m = new PolyMesh();
      const w0 = col(p.wood[0]), w1 = col(p.wood[1]);
      for (let j = 0; j < sides; j++) {
        const j1 = (j + 1) % sides;
        const vs = [outer[j], outer[j1], innerRing[j1], innerRing[j]].map((q) => new Vert(q.clone()));
        const a = vs[1].p.clone().sub(vs[0].p), b = vs[3].p.clone().sub(vs[0].p);
        m.addFace(a.cross(b).dot(outward) < 0 ? vs.reverse() : vs, { col: w1.clone().lerp(w0, rng()).multiplyScalar(rng.range(0.8, 1)) });
      }
      return m;
    };
    const parts = [
      tube.mesh, hole,
      rim(tube.first, inner[0], path[0].clone().sub(path[1])),
      rim(tube.last, inner[seg], path[seg].clone().sub(path[seg - 1])),
    ];
    if (rng.chance(0.75)) {
      const k = rng.range(0.25, 0.7), a = Math.PI / 2 + rng.range(0.4, 1.1) * rng.sign();
      const from = tube.at(k, a, 0.85);
      const dir = tube.at(k, a, 1.6).sub(from).normalize().add(new Vector3(rng.range(-0.3, 0.3), 0.2, 0)).normalize();
      parts.push(...branchStub(from, dir, R * rng.range(0.2, 0.28), R * rng.range(1.0, 1.6), rng, p));
    }
    const m = merge(parts);
    m.rotateY(rng() * TAU).translate(0, -ground, 0);
    return m.material(LOG);
  },
});

defineAsset('log.driftwood', {
  description: 'Sun-bleached driftwood trunk (~2.6 m): barkless, twisted grain, worn root prongs at the thick end; for beaches, river banks and dry ground.',
  radius: 1.5,
  params: { length: 2.6, radius: 0.2, colors: ['#7d7466', '#dcd3c0'] },
  build(p, rng) {
    const L = p.length * rng.range(0.85, 1.15), R = p.radius * rng.range(0.85, 1.15);
    const seg = 7, sides = 8;
    const bend = rng.range(0.1, 0.3) * rng.sign(), lift = rng.range(0, 0.25);
    const path = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      path.push(new Vector3((t - 0.5) * L, R * 0.8 + lift * L * 0.3 * t * t * t, Math.sin(t * 2.6 + 0.3) * bend * L * 0.3));
    }
    const radius = (t) => R * (lerp(1.2, 0.7, t ** 0.9) + 0.3 * Math.exp(-t * 10) - 0.25 * smoothstep(0.88, 1, t));
    const paint = (m, r) => paintBark(m, rng, { bark: p.colors, radius: r * 1.4, ground: R * 0.12 });
    // A worn, rounded tip: a short fan to a point a little beyond the last ring.
    const tip = (ring, outward, r) => ringCap(ring, centroid(ring).addScaledVector(outward.clone().normalize(), r * 0.7), { rings: 1, colors: [p.colors[1], p.colors[1], p.colors[1], p.colors[1]].map((c) => col(c).multiplyScalar(0.9)), seed: 1, outward });
    const tube = barkTube(path, radius, rng, { sides, groove: 0.16, lump: 0.22, twist: rng.range(1.2, 2.8) * rng.sign() });
    tube.mesh.shadeSmooth(50);
    paint(tube.mesh, R);
    const parts = [tube.mesh, tip(tube.first, path[0].clone().sub(path[1]), R), tip(tube.last, path[seg].clone().sub(path[seg - 1]), R * 0.4)];
    // Prongs: worn roots at the thick end and a branch or two further along.
    const prong = (k, a, len, r, back) => {
      const from = tube.at(k, a, 0.5);
      const dir = tube.at(k, a, 1.5).sub(from).normalize().add(new Vector3(back, 0, 0)).normalize();
      const curl = new Vector3(rng.range(-0.3, 0.3), rng.range(-0.1, 0.3), rng.range(-0.3, 0.3));
      const sp = [from, from.clone().addScaledVector(dir, len * 0.5), from.clone().addScaledVector(dir.clone().add(curl).normalize(), len)];
      if (sp[2].y < R * 0.2) sp[2].y = R * 0.2;
      const t = barkTube(sp, (u) => r * lerp(1.15, 0.42, u), rng, { sides: 5, groove: 0.1, lump: 0.15 });
      t.mesh.shadeSmooth(50);
      paint(t.mesh, r);
      parts.push(t.mesh, tip(t.last, sp[2].clone().sub(sp[1]), r * 0.4));
    };
    const a0 = rng() * TAU;
    const roots = rng.int(2, 4);
    for (let i = 0; i < roots; i++) prong(rng.range(0.03, 0.1), a0 + (i / roots) * TAU + rng.range(-0.4, 0.4), R * rng.range(1.8, 3.4), R * rng.range(0.42, 0.6), -rng.range(0.4, 1.1));
    // The thin end forks.
    if (rng.chance(0.7)) prong(rng.range(0.8, 0.9), Math.PI / 2 + rng.range(-1.6, 1.6), R * rng.range(2.5, 4.5), R * rng.range(0.45, 0.58), rng.range(0.9, 1.6));
    for (let i = rng.int(0, 2); i > 0; i--) prong(rng.range(0.35, 0.75), Math.PI / 2 + rng.range(-1.4, 1.4), R * rng.range(1.8, 3.6), R * rng.range(0.3, 0.42), rng.range(0.2, 0.8));
    const m = merge(parts);
    m.rotateY(rng() * TAU).translate(0, -R * 0.12, 0);
    return m.material(BARE);
  },
});

defineAsset('stump', {
  description: 'Tree stump (~0.6 m) with buttress roots: sawn flat with growth rings, or snapped with a splintered hinge; moss climbing up from the ground.',
  radius: 0.6,
  params: {
    height: 0.6,
    radius: 0.36,
    bark: ['#4f453a', '#a08e77'],
    wood: ['#e9dab8', '#cdb68c', '#a98c62'],
    moss: '#66803a',
    mossAmount: 0.2,
  },
  build(p, rng) {
    const H = p.height * rng.range(0.8, 1.2), R = p.radius * rng.range(0.85, 1.15);
    const sides = 18;
    const lobes = rng.int(4, 6), ph = rng() * TAU;
    const nz = new Noise(rng.int(1, 1e6));
    const tilt = new Vector3(rng.range(-0.12, 0.12), 0, rng.range(-0.12, 0.12));
    const broken = rng.chance(0.45);
    const hinge = rng() * TAU, spike = rng.range(0.35, 0.75);
    const flareK = rng.range(0.9, 1.35);
    const lobeAt = (a) => Math.max(0, Math.cos(((a + ph) * lobes) / 2)) ** 2;
    const levels = [-0.12, 0, 0.07, 0.18, 0.38, 0.68, 1];
    const rings = levels.map((t) => {
      const y = t * H;
      const flare = Math.exp(-Math.max(t, 0) * 5.5);
      const ring = [];
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * TAU;
        const r = R * (1 + flare * (0.2 + 0.8 * lobeAt(a)) * flareK + nz.noise3(Math.cos(a), Math.sin(a), t * 2) * 0.08 - (j % 2) * (0.075 + nz.noise3(j * 2.1, t * 2, 3) * 0.05)) * (1 - t * 0.08);
        let top = 0;
        if (t === 1) {
          // Sawn: a slightly tilted cut. Snapped: a ragged edge with a tall splintered hinge on one side.
          top = broken ? H * (spike * Math.max(0, Math.cos(a - hinge)) ** 3 * (0.6 + 0.4 * rng()) + rng.range(0, 0.12)) : (Math.cos(a) * tilt.x + Math.sin(a) * tilt.z) * R;
        }
        ring.push(new Vector3(Math.cos(a) * r, y + top, Math.sin(a) * r));
      }
      return ring;
    });
    const body = tagRidges(loft(rings, { closed: true, caps: false }), rings);
    const f0 = body.faces[0];
    if (f0.normal().dot(f0.center().setY(0)) < 0) body.flip(true);
    // Between the buttress roots the bark is in shadow.
    for (const v of body.verts()) {
      const k = 1 - smoothstep(0.1, 0.45, v.p.y / H);
      v.ridge = lerp(v.ridge, lobeAt(Math.atan2(v.p.z, v.p.x)) * 1.1 - 0.15, k * 0.8);
    }
    body.shadeSmooth(55);
    paintBark(body, rng, { bark: p.bark, moss: p.moss, mossAmount: p.mossAmount, axis: 'y', radius: R * 0.55, low: 0.5 });
    const topRing = rings[rings.length - 1];
    let cap;
    if (broken) {
      const ctr = centroid(topRing);
      ctr.y = H * 0.9;
      const w1 = col(p.wood[1]).multiplyScalar(0.85), w2 = col(p.wood[2]).multiplyScalar(0.7);
      cap = ringCap(topRing, ctr, { rings: 3, colors: [w2, w1, w2, w1], seed: rng.int(1, 999), outward: UP });
    } else {
      const ctr = centroid(topRing);
      ctr.y -= H * 0.03;
      cap = ringCap(topRing, ctr, { rings: 5, colors: [p.bark[0], ...p.wood], seed: rng.int(1, 999), outward: UP });
    }
    // A couple of surface roots snaking away into the ground.
    const roots = [];
    for (let i = rng.int(2, 3); i > 0; i--) {
      const a = (rng.int(0, lobes - 1) / lobes) * TAU * 2 / 2 - ph + rng.range(-0.15, 0.15);
      const d = new Vector3(Math.cos(a), 0, Math.sin(a));
      const pts = [
        d.clone().multiplyScalar(R * 0.9).setY(H * 0.12),
        d.clone().multiplyScalar(R * 1.6).setY(0.04).add(new Vector3(rng.range(-0.1, 0.1), 0, rng.range(-0.1, 0.1))),
        d.clone().multiplyScalar(R * 2.4).setY(-0.06).add(new Vector3(rng.range(-0.15, 0.15), 0, rng.range(-0.15, 0.15))),
      ];
      const t = barkTube(pts, (tt) => R * lerp(0.28, 0.08, tt), rng, { sides: 6, groove: 0.05 });
      t.mesh.shadeSmooth(55);
      paintBark(t.mesh, rng, { bark: p.bark, moss: p.moss, mossAmount: p.mossAmount, radius: R * 0.3, low: 0.3 });
      roots.push(t.mesh);
    }
    const m = merge(body, cap, ...roots);
    return m.material(WOOD);
  },
});

defineAsset('branch.twigs', {
  description: 'A few dry fallen branches and sticks lying on the ground (~1 m).',
  radius: 0.6,
  params: { length: 1, colors: ['#5a4636', '#9a8268'], count: 3 },
  build(p, rng) {
    const parts = [];
    const n = Math.max(1, Math.round(p.count + rng.range(-0.5, 1.4)));
    const lay = (pts, r0) => pts.map((q, i) => q.setY(r0 * 0.7 + (i % 2) * r0 * 0.6));
    for (let i = 0; i < n; i++) {
      const L = p.length * rng.range(0.55, 1.1);
      const a = rng() * TAU;
      const start = new Vector3(rng.range(-0.25, 0.25), 0, rng.range(-0.25, 0.25)).multiplyScalar(p.length);
      start.addScaledVector(new Vector3(Math.cos(a), 0, Math.sin(a)), -L / 2);
      const r0 = (0.012 + 0.018 * rng()) * p.length;
      const path = lay(growPath(start, new Vector3(Math.cos(a), 0, Math.sin(a)), L, rng, { segments: 3, wobble: 0.25, lift: 0 }), r0);
      parts.push(limb(path, { radius0: r0, radius1: r0 * 0.45, sides: 5, samples: 6, colors: p.colors, seed: rng.int(1, 999) }));
      // One or two forks.
      for (let k = rng.int(0, 2); k > 0; k--) {
        const at = path[rng.int(1, path.length - 2)].clone();
        const b = a + rng.range(0.4, 0.9) * rng.sign();
        const fp = lay(growPath(at, new Vector3(Math.cos(b), 0, Math.sin(b)), L * rng.range(0.25, 0.45), rng, { segments: 2, wobble: 0.3, lift: 0 }), r0 * 0.6);
        parts.push(limb(fp, { radius0: r0 * 0.6, radius1: r0 * 0.25, sides: 4, samples: 4, colors: p.colors, seed: rng.int(1, 999) }));
      }
    }
    const m = merge(parts).shadeSmooth(60);
    return m.material(WOOD);
  },
});
