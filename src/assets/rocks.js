// Rocks and woodland props: boulders, slabs, spires, cliff chunks, logs,
// stumps and twigs. Every generator returns a PolyMesh standing on y = 0 at
// the origin (rocks are sunk a little below 0 so they sit on slopes).
//
// Rock recipe ("hand-sculpted" stylised stone): a convex polytope cut out of
// an ellipsoid by random planes (big confident facets) -> chamfer by extra
// edge/corner planes (softened edges that can never fold over, unlike a mesh
// bevel) -> gentle low-frequency bend/taper/lean (breaks the convex look) ->
// auto-smooth so facets stay crisp -> vertex colours (cool dark base ->
// warm light top, dirt for edge wear, top-facing tint for lichen / moss).
import { Color, Vector3 } from 'three';
import { PolyMesh, Vert, loft, merge } from '../modeler/index.js';
import { Noise, TAU, clamp, colorRamp, lerp, smoothstep } from '../modeler/math.js';
import { defineAsset } from './registry.js';
import { growPath, limb } from './parts.js';

const STONE = { color: '#ffffff' };
const WOOD = { color: '#ffffff' };
const _v = new Vector3();

// ------------------------------------------------------------------ helpers

/** Clip a convex polygon (Vector3[]) against the half-space n.p <= d. Returns [kept, newPointsOnPlane]. */
function clipPoly(poly, n, d) {
  const out = [], cut = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = a.dot(n) - d, db = b.dot(n) - d;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const q = a.clone().lerp(b, da / (da - db));
      out.push(q);
      cut.push(q);
    }
  }
  return [out, cut];
}

/** Sort points of a convex planar polygon counter-clockwise around normal n. */
function orderOnPlane(items, n, pos) {
  const ctr = new Vector3();
  for (const it of items) ctr.add(pos(it));
  ctr.multiplyScalar(1 / Math.max(items.length, 1));
  const u = new Vector3(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0).cross(n).normalize();
  const w = new Vector3().crossVectors(n, u);
  const ang = items.map((it) => {
    _v.subVectors(pos(it), ctr);
    return Math.atan2(_v.dot(w), _v.dot(u));
  });
  return items.map((it, i) => [ang[i], it]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
}

/**
 * Convex polytope: the box [-a,a]x[-b,b]x[-c,c] cut by planes {n, d} (keeps n.p <= d).
 * Planes may instead carry `chip` (metres to shave off the current extreme
 * point in direction n). Faces are rebuilt from plane membership after the
 * clipping, so vertices are shared exactly (watertight, no T-junctions) and
 * corners closer than `weldDist` are merged. Returns a PolyMesh with
 * `.planes` = the planes that ended up as faces.
 */
function hull(half, planes, weldDist) {
  const [a, b, c] = half;
  const P = (x, y, z) => new Vector3(x * a, y * b, z * c);
  const boxPlane = (x, y, z, d) => ({ n: new Vector3(x, y, z), d });
  let polys = [
    { pl: boxPlane(1, 0, 0, a), v: [P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1)] },
    { pl: boxPlane(-1, 0, 0, a), v: [P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), P(-1, -1, -1)] },
    { pl: boxPlane(0, 1, 0, b), v: [P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)] },
    { pl: boxPlane(0, -1, 0, b), v: [P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)] },
    { pl: boxPlane(0, 0, 1, c), v: [P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)] },
    { pl: boxPlane(0, 0, -1, c), v: [P(-1, 1, -1), P(1, 1, -1), P(1, -1, -1), P(-1, -1, -1)] },
  ];
  for (const src of planes) {
    const n = src.n.clone().normalize();
    let d = src.d;
    if (src.chip !== undefined) {
      let mx = -Infinity;
      for (const poly of polys) for (const q of poly.v) mx = Math.max(mx, q.dot(n));
      d = mx - src.chip;
    }
    const next = [], pts = [];
    for (const poly of polys) {
      const [kept, cut] = clipPoly(poly.v, n, d);
      if (kept.length >= 3) next.push({ pl: poly.pl, v: kept });
      pts.push(...cut);
    }
    const cap = orderOnPlane(pts.filter((q, i) => pts.findIndex((o) => o.distanceToSquared(q) < 1e-12) === i), n, (q) => q);
    if (cap.length >= 3) next.push({ pl: { n, d }, v: cap });
    polys = next;
  }
  // Weld all corners (greedy clustering), then rebuild every face from the
  // welded vertices lying on its plane, ordered counter-clockwise around n.
  const verts = [];
  const eps = 1e-6 * Math.max(a, b, c);
  const w2 = eps * eps;
  for (const poly of polys) {
    for (const q of poly.v) {
      let hit = null;
      for (const v of verts) if (v.p.distanceToSquared(q) <= w2) { hit = v; break; }
      if (!hit) verts.push(new Vert(q.clone()));
    }
  }
  const m = new PolyMesh();
  m.planes = [];
  const tol = eps * 4;
  for (const { pl } of polys) {
    const { n, d } = pl;
    const on = verts.filter((v) => Math.abs(v.p.dot(n) - d) <= tol);
    if (on.length < 3) continue;
    const f = m.addFace(orderOnPlane(on, n, (v) => v.p));
    if (f.area() < 1e-8) { m.faces.pop(); continue; }
    m.planes.push({ n, d });
  }
  if (weldDist > eps) {
    // Collapse tiny edges (Merge by Distance); keep plane list in step with faces.
    const keep = new Map(m.faces.map((f, i) => [f, m.planes[i]]));
    m.weld(weldDist);
    m.planes = m.faces.map((f) => keep.get(f));
  }
  return m;
}

/** Roughly even directions on the sphere (Fibonacci), jittered. */
function directions(count, rng, jitter = 0.35) {
  const out = [];
  const off = rng() * TAU;
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(1 - y * y);
    const a = off + i * 2.39996323;
    out.push(new Vector3(Math.cos(a) * r + rng.range(-jitter, jitter), y + rng.range(-jitter, jitter), Math.sin(a) * r + rng.range(-jitter, jitter)).normalize());
  }
  return out;
}

/**
 * A chiselled stone: ellipsoid with semi-axes `half` faceted by `cuts` planes.
 * depth = [min, max] fraction of the ellipsoid support distance (lower = deeper cuts).
 * flatBottom/flatTop add near-horizontal planes (bedding planes, slabs).
 */
function stone(rng, { half = [1, 0.7, 0.9], cuts = 16, depth = [0.78, 0.97], jitter = 0.35, extra = [], chips = 0, chipDepth = [0.05, 0.15], weld = null, bevel = 0, bevelAngle = 25, corners = true } = {}) {
  const [a, b, c] = half;
  const planes = directions(cuts, rng, jitter).map((n) => {
    const h = Math.sqrt(a * a * n.x * n.x + b * b * n.y * n.y + c * c * n.z * n.z);
    // Downward-facing planes cut shallow so the stone keeps a full, grounded base.
    const k = n.y < -0.25 ? lerp(depth[1], 1, 0.5) + rng.range(0, 0.04) : rng.range(depth[0], depth[1]);
    return { n, d: h * k };
  });
  for (const e of extra) planes.push({ n: e.n.clone().normalize(), d: e.d });
  // Shuffle so caps are not biased towards the Fibonacci order.
  for (let i = planes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [planes[i], planes[j]] = [planes[j], planes[i]];
  }
  // Small chips knocked off the corners after the big planes (secondary facets).
  const sz = Math.min(a, b, c);
  for (let i = 0; i < chips; i++) {
    const n = new Vector3(rng.range(-1, 1), rng.range(-0.4, 1), rng.range(-1, 1)).normalize();
    planes.push({ n, chip: sz * rng.range(chipDepth[0], chipDepth[1]) });
  }
  const box = [a * 1.02, b * 1.02, c * 1.02];
  const m = hull(box, planes, weld ?? sz * 0.08);
  return bevel > 0 ? chamferHull(m, box, planes, bevel, bevelAngle, corners) : m;
}

/**
 * Bevel a convex hull by intersecting it with extra planes: one per sharp edge
 * (normal = bisector of the two faces) and optionally one per corner. Unlike a
 * mesh bevel this can never fold over, whatever the edge lengths. `width` is the
 * approximate strip width on each face.
 */
function chamferHull(m, box, planes, width, angle, corners) {
  const cos = Math.cos((angle * Math.PI) / 180);
  const fn = new Map(m.faces.map((f, i) => [f, m.planes[i].n]));
  const extra = [];
  for (const e of m.edges().values()) {
    if (e.faces.length !== 2) continue;
    const n0 = fn.get(e.faces[0].f), n1 = fn.get(e.faces[1].f);
    const dot = n0.dot(n1);
    if (dot > cos) continue;
    const n = n0.clone().add(n1).normalize();
    const half = Math.acos(clamp(dot, -1, 1)) / 2;
    const mid = e.a.p.clone().add(e.b.p).multiplyScalar(0.5);
    extra.push({ n, d: n.dot(mid) - width * Math.sin(half) });
  }
  if (corners) {
    const verts = m.verts();
    const acc = verts.map(() => new Vector3());
    for (const f of m.faces) for (const v of f.v) acc[v.i].add(fn.get(f));
    verts.forEach((v, i) => {
      const n = acc[i].normalize();
      extra.push({ n, d: n.dot(v.p) - width * 0.9 });
    });
  }
  return hull(box, [...m.planes, ...extra], width * 0.3);
}

/**
 * Organic, non-convex deformation: smooth vector-noise bend, base flare/taper,
 * lean (shear) and twist. Keeps facets mostly planar because it is low frequency.
 */
function sculpt(mesh, rng, { amount = 0.08, freq = 0.7, taper = 0.15, lean = 0, leanDir = 0, height = null } = {}) {
  const nz = new Noise(rng.int(1, 1e6));
  const bb = mesh.bounds();
  const y0 = bb.min.y, h = height ?? (bb.max.y - bb.min.y);
  const s = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z);
  const lx = Math.cos(leanDir) * lean, lz = Math.sin(leanDir) * lean;
  mesh.warp((p) => {
    const t = clamp((p.y - y0) / h);
    const k = 1 + taper * (0.5 - t) * 2;
    p.x *= k; p.z *= k;
    const f = freq / s;
    p.x += nz.noise3(p.x * f, p.y * f, p.z * f + 11) * amount * s;
    p.y += nz.noise3(p.x * f + 23, p.y * f, p.z * f) * amount * s * 0.6;
    p.z += nz.noise3(p.x * f, p.y * f + 37, p.z * f) * amount * s;
    p.x += lx * t * t * h; p.z += lz * t * t * h;
  });
  return mesh;
}

/** Sink a mesh so `bury` of its height is below y = 0 (and centre it in XZ). */
function sink(mesh, bury = 0.15) {
  const bb = mesh.bounds();
  const h = bb.max.y - bb.min.y;
  mesh.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y - h * bury, -(bb.min.z + bb.max.z) / 2);
  return mesh;
}

const col = (c) => new Color(c);

/**
 * Rock colouring: vertical ramp base -> top with noise, edge wear (dirt),
 * colour noise and a tint on top-facing surfaces (lichen / bleaching / moss).
 */
function paintRock(mesh, rng, { base, top, tint = null, tintAmount = 0, tintEdge = 0.12, tintScale = 1, strata = 0, strataColor = null, dirt = 0.4 }) {
  const seed = rng.int(1, 1e6);
  const bb = mesh.bounds();
  const h = Math.max(bb.max.y, 1e-3); // visible height (the model is sunk below y = 0)
  const ramp = colorRamp([[-0.15, col(base).multiplyScalar(0.8)], [0, base], [0.45, col(base).lerp(col(top), 0.6)], [1, top]]);
  const gn = new Noise(seed + 3);
  mesh.colorBy((q) => ramp(q.y / h + gn.fbm(q.x * 0.5, q.y * 0.5, q.z * 0.5, { octaves: 2 }) * 0.22));
  // Per-facet tone shift: hand-painted planes catch slightly different colours.
  const fr = rng.fork('facets');
  const seen = new Set();
  const big = [...mesh.faces].sort((a, b) => b.area() - a.area());
  for (const f of big) {
    const k = fr.range(0.9, 1.07), warm = fr.range(-0.025, 0.025);
    for (const v of f.v) {
      if (seen.has(v)) continue;
      seen.add(v);
      v.col.multiplyScalar(k);
      v.col.r += warm; v.col.b -= warm;
    }
  }
  if (strata > 0) {
    const nz = new Noise(seed + 7);
    const sc = col(strataColor || base);
    const period = rng.range(0.28, 0.4);
    mesh.colorBy((p, v) => {
      const y = p.y + nz.noise3(p.x * 0.4, 0, p.z * 0.4) * 0.25;
      const band = Math.abs(Math.sin((y / period) * Math.PI + seed));
      const k = smoothstep(0.75, 0.95, band) * strata;
      return v.col.clone().lerp(sc, k);
    });
  }
  mesh.dirt({ strength: dirt, highlight: dirt * 0.6, blur: 1 });
  mesh.colorNoise({ amount: 0.1, scale: 0.9, seed: seed + 1 });
  if (tint && tintAmount > 0) {
    const nz = new Noise(seed + 2);
    const tc = col(tint);
    mesh.colorBy((p, v, n) => {
      const up = n.y + nz.fbm(p.x * tintScale, p.y * tintScale, p.z * tintScale, { octaves: 3 }) * 0.45;
      const thr = 1 - tintAmount * 1.1;
      const k = smoothstep(thr - tintEdge, thr + tintEdge, up) * smoothstep(0.1, 0.45, p.y / h);
      return v.col.clone().lerp(tc, k);
    });
  }
  return mesh;
}

// -------------------------------------------------------------------- rocks

/** Shared boulder body (used by rock.boulder and rock.mossy). Returns an unpainted, sunk mesh. */
function boulderBody(s, rng) {
  const half = [s * rng.range(0.95, 1.2), s * rng.range(0.58, 0.8), s * rng.range(0.75, 1.0)];
  const extra = [
    // A broad, slightly tilted top plane and one or two bold side cleaves.
    { n: new Vector3(rng.range(-0.35, 0.35), 1, rng.range(-0.35, 0.35)), d: half[1] * rng.range(0.7, 0.85) },
  ];
  for (let i = rng.int(1, 2); i > 0; i--) {
    const a = rng() * TAU;
    extra.push({ n: new Vector3(Math.cos(a), rng.range(-0.1, 0.45), Math.sin(a)), d: half[0] * rng.range(0.66, 0.8) });
  }
  const m = stone(rng, { half, cuts: rng.int(9, 12), depth: [0.68, 0.93], extra, chips: rng.int(4, 7), chipDepth: [0.06, 0.16], weld: s * 0.03, bevel: s * 0.05 });
  m.rotateY(rng() * TAU);
  sculpt(m, rng, { amount: 0.05, taper: rng.range(0.1, 0.22), lean: rng.range(0, 0.12), leanDir: rng() * TAU });
  return sink(m, rng.range(0.12, 0.2)).shadeSmooth(38);
}

defineAsset('rock.boulder', {
  description: 'Rounded-angular field boulder with chiselled facets - the workhorse rock.',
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
    paintRock(m, rng, { base: p.base, top: p.top, tint: p.lichen, tintAmount: p.lichenAmount, tintScale: 1.4 / p.size });
    return m.material(STONE);
  },
});

defineAsset('rock.mossy', {
  description: 'Boulder whose top-facing surfaces are blanketed in green moss.',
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
    const m = boulderBody(p.size, rng);
    paintRock(m, rng, { base: p.base, top: p.top });
    // Moss blanket: the up-facing facets (noisy threshold) are duplicated as a
    // thin raised layer, which gives a crisp, slightly overhanging moss edge
    // that the coarse vertex colours alone cannot draw.
    const nz = new Noise(rng.int(1, 1e6));
    const h = Math.max(m.bounds().max.y, 1e-3);
    const mc = col(p.moss), ml = col(p.mossLight);
    const sc = 1.3 / p.size;
    const thr = 0.85 - p.mossAmount * 1.1;
    m.verts(); // refresh Vert.i for vertexNormals()
    const vn = m.vertexNormals();
    const chosen = m.faces.filter((f) => {
      const c = f.center(), n = f.normal();
      return n.y + nz.fbm(c.x * sc, c.y * sc, c.z * sc, { octaves: 2 }) * 0.6 + (c.y / h - 0.5) * 0.3 > thr;
    });
    const cap = new PolyMesh();
    const map = new Map();
    const th = p.size * 0.035;
    for (const f of chosen) {
      cap.addFace(f.v.map((v) => {
        let o = map.get(v);
        if (!o) {
          o = new Vert(v.p.clone().addScaledVector(vn[v.i], th));
          const e = nz.fbm(v.p.x * sc * 2, v.p.y * sc * 2, v.p.z * sc * 2, { octaves: 2 });
          o.col = mc.clone().lerp(ml, clamp(vn[v.i].y * 0.7 + e * 0.8 - 0.1));
          map.set(v, o);
          v.col.lerp(mc, 0.6).multiplyScalar(0.8); // stained rock under the moss edge
        }
        return o;
      }), { smooth: true });
    }
    return merge(m.material(STONE), cap.material(STONE));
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
      const m = stone(rng, { half, cuts: rng.int(6, 8), depth: [0.75, 0.95], weld: r * 0.15 });
      const a = a0 + (i / count) * TAU + rng.range(-0.4, 0.4);
      const dist = i === 0 ? 0 : p.size * rng.range(0.55, 0.85);
      m.rotateY(rng() * TAU).rotateX(rng.range(-0.2, 0.2));
      sink(m, rng.range(0.15, 0.25));
      m.translate(Math.cos(a) * dist, 0, Math.sin(a) * dist);
      parts.push(m);
    }
    const out = merge(parts);
    const bb = out.bounds();
    out.translate(-(bb.min.x + bb.max.x) / 2, 0, -(bb.min.z + bb.max.z) / 2).shadeSmooth(50);
    paintRock(out, rng, { base: p.base, top: p.top, dirt: 0.3 });
    return out.material(STONE);
  },
});

defineAsset('rock.slab', {
  description: 'Flat layered slab / stepping stone, ~1.5 m wide and 0.4 m high.',
  radius: 0.9,
  params: { width: 1.5, height: 0.4, base: '#6f6a60', top: '#b9b2a2', lichen: '#9aa070', lichenAmount: 0.2 },
  build(p, rng) {
    const w = p.width / 2, h = p.height;
    const layers = [];
    const n = rng.chance(0.6) ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const s = i === 0 ? 1 : rng.range(0.55, 0.75);
      const th = (i === 0 ? h * (n === 1 ? 0.75 : 0.5) : h * 0.4) * rng.range(0.9, 1.1);
      const half = [w * s * rng.range(0.95, 1.1), th, w * s * rng.range(0.65, 0.85)];
      const extra = [
        { n: new Vector3(rng.range(-0.08, 0.08), 1, rng.range(-0.08, 0.08)), d: th * 0.6 },
        { n: new Vector3(0, -1, 0), d: th * 0.6 },
      ];
      const m = stone(rng, { half, cuts: rng.int(8, 10), depth: [0.75, 0.95], jitter: 0.2, extra, chips: 3, chipDepth: [0.05, 0.12], weld: w * 0.03, bevel: th * 0.18, corners: false });
      m.rotateY(rng.range(-0.4, 0.4));
      const bb = m.bounds();
      const y = i === 0 ? -bb.min.y : layers[0].bounds().max.y - (bb.max.y - bb.min.y) * 0.45 - bb.min.y;
      const off = i === 0 ? [0, 0] : [rng.range(-0.25, 0.25) * w, rng.range(-0.2, 0.2) * w];
      m.translate(off[0], y, off[1]);
      layers.push(m);
    }
    const m = merge(layers);
    m.rotateY(rng() * TAU);
    sink(m, 0.2).shadeSmooth(38);
    paintRock(m, rng, { base: p.base, top: p.top, tint: p.lichen, tintAmount: p.lichenAmount, tintScale: 1.5 });
    return m.material(STONE);
  },
});

defineAsset('rock.spire', {
  description: 'Tall standing stone / pinnacle, ~3.5 m high and slightly leaning.',
  radius: 0.9,
  params: { height: 3.6, width: 0.75, base: '#6f6a60', top: '#b9b2a2', lichen: '#9aa070', lichenAmount: 0.2 },
  build(p, rng) {
    const H = p.height * rng.range(0.85, 1.15);
    const half = [p.width * rng.range(0.85, 1.1), H * 0.58, p.width * rng.range(0.65, 0.85)];
    const extra = [
      { n: new Vector3(rng.range(-0.8, 0.8), 1, rng.range(-0.8, 0.8)), d: half[1] * rng.range(0.75, 0.9) },
      { n: new Vector3(rng.range(-1, 1), rng.range(0.6, 1.2), rng.range(-1, 1)), d: half[1] * rng.range(0.5, 0.65) },
    ];
    const m = stone(rng, { half, cuts: rng.int(10, 13), depth: [0.75, 0.95], jitter: 0.25, extra, chips: rng.int(3, 5), chipDepth: [0.08, 0.2], weld: p.width * 0.04, bevel: p.width * 0.07 });
    m.rotateY(rng() * TAU);
    sculpt(m, rng, { amount: 0.035, taper: rng.range(0.25, 0.4), lean: rng.range(0.06, 0.16), leanDir: rng() * TAU });
    sink(m, 0.12).shadeSmooth(38);
    paintRock(m, rng, { base: p.base, top: p.top, tint: p.lichen, tintAmount: p.lichenAmount, tintScale: 1.2, strata: 0.25 });
    return m.material(STONE);
  },
});

/** Planes for a blocky, cliff-like chunk: mostly vertical faces, flat top and bottom. */
function blockPlanes(rng, half, count, { lean = 0.25 } = {}) {
  const [a, , c] = half;
  const out = [];
  const a0 = rng() * TAU;
  for (let i = 0; i < count; i++) {
    const ang = a0 + (i / count) * TAU + rng.range(-0.25, 0.25);
    const n = new Vector3(Math.cos(ang), rng.range(-0.1, lean), Math.sin(ang)).normalize();
    const h = Math.sqrt(a * a * n.x * n.x + c * c * n.z * n.z);
    out.push({ n, d: h * rng.range(0.8, 0.97) });
  }
  return out;
}

defineAsset('rock.cliff', {
  description: 'Large blocky outcrop with horizontal strata (~5x4 m); stack and overlap along slopes to build cliffs.',
  radius: 2.6,
  params: { width: 5, height: 4, base: '#6f6a60', top: '#b9b2a2', strata: '#5e5850', grass: '#7f9a4a', grassAmount: 0.25 },
  build(p, rng) {
    const W = p.width / 2 * rng.range(0.95, 1.1), H = p.height * rng.range(0.9, 1.1) / 0.85;
    const depth = W * rng.range(0.5, 0.65);
    const layers = [];
    const count = rng.int(3, 4);
    // Shared face directions so the layers line up into continuous cliff faces,
    // broken by ledges where a layer steps in or out.
    const dirs = [];
    const a0 = rng() * TAU, nd = rng.int(5, 7);
    for (let k = 0; k < nd; k++) {
      const ang = a0 + (k / nd) * TAU + rng.range(-0.25, 0.25);
      dirs.push({ ang, lean: rng.range(-0.05, 0.2), k: rng.range(0.8, 0.97) });
    }
    const weights = Array.from({ length: count }, () => rng.range(0.6, 1.5));
    const wsum = weights.reduce((x, y) => x + y, 0);
    let y = 0;
    for (let i = 0; i < count; i++) {
      const th = (H * weights[i]) / wsum * 1.12;
      const s = (i === count - 1 ? rng.range(0.78, 0.92) : rng.range(0.9, 1.02)) * (1 - i * 0.03);
      const half = [W * s, th * 0.5, depth * s];
      const extra = [
        { n: new Vector3(rng.range(-0.05, 0.05), 1, rng.range(-0.05, 0.05)), d: th * 0.5 },
        { n: new Vector3(0, -1, 0), d: th * 0.5 },
        ...dirs.map(({ ang, lean, k }) => {
          const n = new Vector3(Math.cos(ang), lean + rng.range(-0.05, 0.05), Math.sin(ang)).normalize();
          const h = Math.sqrt(half[0] ** 2 * n.x * n.x + half[2] ** 2 * n.z * n.z);
          return { n, d: h * k * rng.range(0.94, 1.05) };
        }),
      ];
      const m = stone(rng, { half, cuts: 0, extra, chips: rng.int(2, 3), chipDepth: [0.1, 0.25], weld: W * 0.03, bevel: Math.min(th, 1.2) * 0.07, bevelAngle: 30, corners: false });
      const bb = m.bounds();
      m.translate(rng.range(-0.04, 0.04) * W, y - bb.min.y - (i ? th * 0.1 : 0), rng.range(-0.05, 0.05) * depth);
      y = m.bounds().max.y;
      layers.push(m);
    }
    const m = merge(layers);
    sculpt(m, rng, { amount: 0.04, freq: 0.9, taper: 0.06 });
    m.rotateY(rng() * TAU);
    sink(m, 0.15).shadeSmooth(36);
    paintRock(m, rng, { base: p.base, top: p.top, strata: 0.45, strataColor: p.strata, tint: p.grass, tintAmount: p.grassAmount, tintEdge: 0.06, tintScale: 0.6 });
    return m.material(STONE);
  },
});

defineAsset('rock.arch', {
  description: 'Natural stone arch spanning ~6 m, built from weathered chiselled blocks.',
  radius: 3.5,
  params: { span: 6, height: 4.5, thickness: 1.1, base: '#6f6a60', top: '#b9b2a2', lichen: '#9aa070', lichenAmount: 0.25 },
  build(p, rng) {
    const R = p.span / 2, H = p.height * rng.range(0.9, 1.1), T = p.thickness;
    const n = 5;
    const parts = [];
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n;
      const a0 = Math.PI * (1 - t0), a1 = Math.PI * (1 - t1);
      // Points on a slightly pointed elliptical arch; legs thicker at the base.
      const P0 = new Vector3(Math.cos(a0) * R, Math.sin(a0) * H, 0);
      const P1 = new Vector3(Math.cos(a1) * R, Math.sin(a1) * H, 0);
      const mid = P0.clone().add(P1).multiplyScalar(0.5);
      const len = P0.distanceTo(P1);
      const leg = Math.abs(t0 + t1 - 1); // 1 at the feet, 0 at the crown
      const th = T * lerp(0.8, 1.35, leg) * rng.range(0.9, 1.1);
      const half = [len * 0.78, th * 0.6, th * rng.range(0.6, 0.72)];
      const m = stone(rng, { half, cuts: rng.int(6, 7), depth: [0.78, 0.95], jitter: 0.3, weld: T * 0.08, bevel: T * 0.07, bevelAngle: 35, corners: false });
      const dir = P1.clone().sub(P0).normalize();
      m.rotateZ(Math.atan2(dir.y, dir.x)).rotateY(rng.range(-0.12, 0.12));
      m.translate(mid.x, mid.y, rng.range(-0.1, 0.1) * T);
      parts.push(m);
    }
    // Feet: chunky blocks anchoring the legs.
    for (const sx of [-1, 1]) {
      const half = [T * rng.range(0.85, 1.05), T * 0.8, T * rng.range(0.75, 0.9)];
      const m = stone(rng, { half, cuts: rng.int(7, 8), depth: [0.75, 0.95], weld: T * 0.08, bevel: T * 0.08, bevelAngle: 35, corners: false });
      m.rotateY(rng() * TAU).translate(sx * R * 0.97, T * 0.3, 0);
      parts.push(m);
    }
    const m = merge(parts);
    m.translate(0, -T * 0.25, 0).shadeSmooth(38);
    paintRock(m, rng, { base: p.base, top: p.top, tint: p.lichen, tintAmount: p.lichenAmount, tintScale: 0.8, strata: 0.2 });
    return m.material(STONE);
  },
});

// -------------------------------------------------------------------- wood

/**
 * A filled disc capping a tube end, made of concentric rings so it can carry
 * tree-ring colours. ring: Vert positions (Vector3[]) of the tube end in order,
 * center: Vector3; returns a PolyMesh whose faces face away from `inward`.
 */
function ringCap(ring, center, { rings = 4, colors = ['#4b3626', '#d9b98a', '#bf9663', '#a87b4c'], seed = 1, outward = null } = {}) {
  const m = new PolyMesh();
  const nz = new Noise(seed);
  const levels = [];
  for (let k = 0; k <= rings; k++) {
    const t = 1 - k / rings; // 1 = rim
    if (k === rings) { levels.push([new Vert(center.clone())]); break; }
    levels.push(ring.map((q, j) => {
      const wob = k === 0 ? 0 : nz.noise3(j * 0.7, k * 1.3, 0) * 0.08;
      return new Vert(center.clone().lerp(q, t * (k === 0 ? 1 : (1 - 0.08) + wob)));
    }));
  }
  // Orientation: the cap normal must point along `outward`.
  const a = ring[0].clone().sub(center), b = ring[1].clone().sub(center);
  const flip = outward && a.cross(b).dot(outward) < 0;
  const add = (vs, c) => { m.addFace(flip ? [...vs].reverse() : vs, { col: c }); };
  const bandCol = (k) => (k === 0 ? colors[0] : k === rings - 1 ? colors[3] : k % 2 ? colors[1] : colors[2]);
  const nr = ring.length;
  for (let k = 0; k < rings; k++) {
    const A = levels[k], B = levels[k + 1];
    for (let j = 0; j < nr; j++) {
      const j1 = (j + 1) % nr;
      if (B.length === 1) add([A[j], A[j1], B[0]], bandCol(k));
      else add([A[j], A[j1], B[j1], B[j]], bandCol(k));
    }
  }
  return m;
}

/**
 * Bark colouring: long streaky grooves along `axis` ('x' log, 'y' stump),
 * lighter ridges, optional moss creeping over the top-facing side.
 */
function paintBark(m, rng, { bark, moss = null, mossAmount = 0, axis = 'x' }) {
  const nz = new Noise(rng.int(1, 1e6));
  const dark = col(bark[0]), light = col(bark[1]);
  const st = (q) => (axis === 'x' ? nz.noise3(q.x * 0.9, q.y * 14, q.z * 14) : nz.noise3(q.x * 14, q.y * 0.9, q.z * 14));
  m.colorBy((q, v) => {
    const ridge = v.ridge ?? 0.5;
    const streak = st(q);
    const blotch = nz.fbm(q.x * 1.2 + 5, q.y * 1.2, q.z * 1.2, { octaves: 2 });
    return dark.clone().lerp(light, clamp(0.2 + ridge * 0.6 + streak * 0.3 + blotch * 0.35));
  });
  if (moss && mossAmount > 0) {
    const mc = col(moss), ml = mc.clone().lerp(col('#a8c860'), 0.35);
    m.colorBy((q, v, n) => {
      const e = nz.fbm(q.x * 2.2 + 9, q.y * 2.2, q.z * 2.2, { octaves: 3 });
      const k = smoothstep(0.0, 0.12, n.y + e * 0.9 - (1 - mossAmount) * 1.05);
      return v.col.clone().lerp(mc.clone().lerp(ml, clamp(e + 0.5)), k);
    });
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
 * Bark tube along a path (Vector3[]), with grooved irregular cross-section.
 * Returns { mesh, first, last } where first/last are the end rings (Vector3[]).
 */
function barkTube(path, radiusAt, rng, { sides = 10, groove = 0.08 } = {}) {
  const nz = new Noise(rng.int(1, 1e6));
  const ph = rng() * TAU;
  const rings = [];
  const n = path.length;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const tan = path[Math.min(i + 1, n - 1)].clone().sub(path[Math.max(i - 1, 0)]).normalize();
    const ref = Math.abs(tan.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
    const u = new Vector3().crossVectors(ref, tan).normalize();
    const w = new Vector3().crossVectors(tan, u);
    const r0 = radiusAt(t);
    const ring = [];
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * TAU;
      const rr = r0 * (1 - groove * (j % 2) + nz.noise3(Math.cos(a) * 1.5 + ph, Math.sin(a) * 1.5, t * 3) * 0.12);
      ring.push(path[i].clone().addScaledVector(u, Math.cos(a) * rr).addScaledVector(w, Math.sin(a) * rr));
    }
    rings.push(ring);
  }
  const m = tagRidges(loft(rings, { closed: true, caps: false }), rings);
  // loft winding depends on the frame handedness: make sure normals face out.
  const f = m.faces[0];
  const out = f.center().sub(path[0]);
  if (f.normal().dot(out) < 0) m.flip(true);
  return { mesh: m, first: rings[0], last: rings[n - 1] };
}

defineAsset('log.fallen', {
  description: 'Fallen tree trunk lying on its side (~3 m) with ring-patterned cut ends, a branch stub and moss.',
  radius: 1.6,
  params: {
    length: 3,
    radius: 0.3,
    bark: ['#4a3628', '#8f6f52'],
    wood: ['#e2c592', '#c9a06c', '#a87c4e'], // cut-end ring colours: light, mid, heart
    moss: '#56852f',
    mossAmount: 0.3,
  },
  build(p, rng) {
    const L = p.length * rng.range(0.85, 1.15), R = p.radius * rng.range(0.85, 1.15);
    const seg = 7;
    const bend = rng.range(-0.15, 0.15), sag = rng.range(-0.05, 0.05);
    const path = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      path.push(new Vector3((t - 0.5) * L, R * 0.85 + Math.sin(t * Math.PI) * sag, Math.sin(t * Math.PI) * bend * L * 0.3));
    }
    const taper = rng.range(0.7, 0.85);
    const { mesh, first, last } = barkTube(path, (t) => R * lerp(1, taper, t) * (1 + 0.25 * Math.exp(-t * 14)), rng, { sides: 12 });
    mesh.shadeSmooth(50);
    paintBark(mesh, rng, { bark: p.bark, moss: p.moss, mossAmount: p.mossAmount });
    const ringCols = (end) => [p.bark[0], ...p.wood].map((c) => col(c).multiplyScalar(end ? 0.95 : 1));
    const c0 = path[0].clone(), c1 = path[seg].clone();
    const capA = ringCap(first, first.reduce((s, q) => s.add(q), new Vector3()).multiplyScalar(1 / first.length), { colors: ringCols(0), seed: rng.int(1, 999), outward: c0.clone().sub(path[1]) });
    const capB = ringCap(last, last.reduce((s, q) => s.add(q), new Vector3()).multiplyScalar(1 / last.length), { colors: ringCols(1), seed: rng.int(1, 999), outward: c1.clone().sub(path[seg - 1]) });
    const parts = [mesh, capA, capB];
    // Broken branch stub.
    if (rng.chance(0.8)) {
      const t = rng.range(0.3, 0.7);
      const at = path[Math.round(t * seg)];
      const a = rng.range(0.4, 1.4) * rng.sign();
      const dir = new Vector3(rng.range(-0.4, 0.4), Math.cos(a), Math.sin(a)).normalize();
      const sp = [at.clone(), at.clone().addScaledVector(dir, R * 1.4), at.clone().addScaledVector(dir, R * 2.2).add(new Vector3(rng.range(-0.1, 0.1), 0, 0))];
      const stub = barkTube(sp, (tt) => R * lerp(0.38, 0.26, tt), rng, { sides: 6, groove: 0.05 });
      stub.mesh.shadeSmooth(50);
      paintBark(stub.mesh, rng, { bark: p.bark, axis: 'y' });
      const ctr = sp[2];
      parts.push(stub.mesh, ringCap(stub.last, ctr, { rings: 2, colors: ringCols(0), seed: 3, outward: dir }));
    }
    const m = merge(parts);
    m.rotateY(rng() * TAU).translate(0, -R * 0.2, 0);
    return m.material(WOOD);
  },
});

defineAsset('stump', {
  description: 'Tree stump (~0.6 m) with root flares and visible growth rings on the cut top.',
  radius: 0.6,
  params: {
    height: 0.6,
    radius: 0.36,
    bark: ['#4a3628', '#8f6f52'],
    wood: ['#e2c592', '#c9a06c', '#a87c4e'],
    moss: '#56852f',
    mossAmount: 0.2,
  },
  build(p, rng) {
    const H = p.height * rng.range(0.8, 1.2), R = p.radius * rng.range(0.85, 1.15);
    const sides = 14;
    const lobes = rng.int(4, 6), ph = rng() * TAU;
    const nz = new Noise(rng.int(1, 1e6));
    const tilt = new Vector3(rng.range(-0.12, 0.12), 0, rng.range(-0.12, 0.12));
    const levels = [-0.12, 0, 0.06, 0.16, 0.35, 0.65, 1];
    const rings = levels.map((t) => {
      const y = t * H;
      const flare = Math.exp(-Math.max(t, 0) * 6);
      const ring = [];
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * TAU;
        const lobe = Math.pow(Math.max(0, Math.cos((a + ph) * lobes / 2)), 2) ** 1;
        const r = R * (1 + flare * (0.25 + 0.75 * lobe) * 0.9 + nz.noise3(Math.cos(a), Math.sin(a), t * 2) * 0.08 - (j % 2) * 0.04) * (1 - t * 0.08);
        const top = t === 1 ? (Math.cos(a) * tilt.x + Math.sin(a) * tilt.z) * R : 0;
        ring.push(new Vector3(Math.cos(a) * r, y + top, Math.sin(a) * r));
      }
      return ring;
    });
    const body = tagRidges(loft(rings, { closed: true, caps: false }), rings);
    const f0 = body.faces[0];
    if (f0.normal().dot(f0.center().setY(0)) < 0) body.flip(true);
    body.shadeSmooth(55);
    paintBark(body, rng, { bark: p.bark, moss: p.moss, mossAmount: p.mossAmount, axis: 'y' });
    const topRing = rings[rings.length - 1];
    const ctr = topRing.reduce((s, q) => s.add(q), new Vector3()).multiplyScalar(1 / sides);
    ctr.y -= H * 0.03;
    const cap = ringCap(topRing, ctr, { rings: 5, colors: [p.bark[0], ...p.wood], seed: rng.int(1, 999), outward: new Vector3(0, 1, 0) });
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
      paintBark(t.mesh, rng, { bark: p.bark });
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
