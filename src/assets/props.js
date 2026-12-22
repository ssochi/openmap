// Original props and ruins kit: weathered masonry, a small camp, fences, signs, a bridge, markers.
//
// Masonry is laid block by block: every stone has worn, bevelled faces (only the visible ones are
// modelled), chipped corners and its own shade, and stands in front of a recessed dark core, so the
// joints are real grooves. Shading comes from the same block field (rocks-sdf.js). The ornament of
// the ruins is a plain upright frond in low relief, repeated along the string courses.
// Timber props are bent planks and poles with pale cut ends. Everything stands on y = 0.
import { Vector3 } from 'three';
import { PolyMesh, Vert, merge } from '../modeler/index.js';
import { Noise, TAU, clamp, lerp, rng as makeRng, smoothstep } from '../modeler/math.js';
import { defineAsset } from './registry.js';
import { pebble } from './rocks.js';
import { STONE, bakeRock, boulderField, col, hash2, paintStone, smax, stoneNormals } from './rocks-sdf.js';

const WOOD = { color: '#ffffff', detail: 'wood', softness: 0.09 };
const STONE_PARAMS = { base: '#7f7b72', top: '#cbc7bc', moss: '#71854a', mossAmount: 0.35 };
const V = (x, y, z) => new Vector3(x, y, z);

// ------------------------------------------------------------------ masonry

/** Distance to a rounded box centred at the origin. */
const box = (x, y, z, hx, hy, hz, r) => {
  const a = Math.abs(x) - hx + r, b = Math.abs(y) - hy + r, c = Math.abs(z) - hz + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r;
};

/**
 * One dressed block: { x, y, z, hx, hy, hz } plus wear drawn from rng: a chipped corner or two, a
 * slightly tilted face, a small set-back. `wear` 0..1.
 */
function dressed(rng, b, wear = 0.5) {
  const chips = [];
  const n = rng.chance(wear) ? (rng.chance(wear * 0.5) ? 2 : 1) : 0;
  for (let i = 0; i < n; i++) {
    const s = [rng.sign(), rng.chance(0.75) ? 1 : -1, rng.sign()];
    const w = [rng.range(0.4, 1), rng.range(0.4, 1), rng.range(0.4, 1)];
    const l = Math.hypot(...w);
    const q = s.map((v, k) => (v * w[k]) / l);
    const reach = Math.abs(q[0]) * b.hx + Math.abs(q[1]) * b.hy + Math.abs(q[2]) * b.hz;
    chips.push([...q, reach - Math.min(b.hx, b.hy, b.hz) * rng.range(0.3, 0.85)]);
  }
  return { ...b, chips, yaw: rng.range(-0.03, 0.03) * wear * 2, roll: rng.range(-0.02, 0.02) * wear * 2, dz: rng.range(-0.02, 0.025) * wear };
}

function blockDist(b, X, Y, Z, gap, round) {
  let x = X - b.x, y = Y - b.y, z = Z - b.z - b.dz;
  const c = b.ca ?? 1, s = b.sa ?? 0;
  if (s) { const t = x * c + y * s; y = -x * s + y * c; x = t; }
  z += x * b.yaw; y += x * b.roll;
  let d = box(x, y, z, b.hx - gap, b.hy - gap, b.hz, round);
  for (const q of b.chips) d = smax(d, x * q[0] + y * q[1] + z * q[2] - q[3], 0.02);
  return d;
}

/**
 * Field of a set of blocks. gap: half joint width; recess: how far the core behind the joints lies
 * back; rough: surface waviness. Blocks are looked up through a coarse grid.
 */
function masonryField(rng, blocks, { gap = 0.014, round = 0.035, recess = 0.05, rough = 0.02, extra = null }) {
  const nz = new Noise(rng.int(1, 1e6));
  const cell = 0.5, grid = new Map();
  blocks.forEach((b, i) => {
    const r = 0.16, c = Math.abs(b.ca ?? 1), s = Math.abs(b.sa ?? 0);
    const ex = b.hx * c + b.hy * s + r, ey = b.hx * s + b.hy * c + r;
    for (let u = Math.floor((b.x - ex) / cell); u <= Math.floor((b.x + ex) / cell); u++) {
      for (let v = Math.floor((b.y - ey) / cell); v <= Math.floor((b.y + ey) / cell); v++) {
        const k = u * 4096 + v;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(i);
      }
    }
  });
  const nearest = (x, y, z) => {
    const list = grid.get(Math.floor(x / cell) * 4096 + Math.floor(y / cell));
    let d = 0.16, id = -1;
    if (list) for (const i of list) { const e = blockDist(blocks[i], x, y, z, gap, round); if (e < d) { d = e; id = i; } }
    return [d, id, list];
  };
  const field = (x, y, z) => {
    let [d, , list] = nearest(x, y, z);
    if (list) {
      // Core: the same cells without joints, set back from the faces.
      for (const i of list) {
        const b = blocks[i];
        if (b.solo) continue;
        d = Math.min(d, blockDist({ ...CORE, x: b.x, y: b.y, z: b.z, hx: b.hx + 0.005, hy: b.hy + 0.005, hz: b.hz - recess, ca: b.ca, sa: b.sa }, x, y, z, 0, 0.01));
      }
    }
    if (extra) d = extra(d, x, y, z);
    return d + nz.fbm(x * 2.2, y * 2.2, z * 2.2, { octaves: 2 }) * rough;
  };
  field.blockAt = (x, y, z) => nearest(x, y, z)[1];
  return field;
}
const CORE = { chips: [], yaw: 0, roll: 0, dz: 0 };

const FACES = { x0: [0, -1], x1: [0, 1], y0: [1, -1], y1: [1, 1], z0: [2, -1], z1: [2, 1] };

/**
 * A block of dressed stone as a mesh: every visible face is a slightly proud panel inside a worn
 * bevel. vis: names of the visible faces ('x0' 'x1' 'y0' 'y1' 'z0' 'z1'); chip: probability of a
 * knocked-off corner; flat: faces drawn as one plain quad (backs, undersides). b.ca / b.sa turn it in the XY plane (arch stones).
 */
function layBlock(rng, b, vis, { bevel = 0.032, chip = 0.35, gap = 0.006, flat = [] } = {}) {
  const m = new PolyMesh(), h = [b.hx - gap, b.hy - gap, b.hz], bv = Math.min(bevel, h[0] * 0.4, h[1] * 0.4);
  const c = b.ca ?? 1, s = b.sa ?? 0;
  const world = (q) => {
    const z = q[2] + b.dz - q[0] * b.yaw, y = q[1] - q[0] * b.roll, x = q[0];
    return V(b.x + x * c - y * s, b.y + x * s + y * c, b.z + z);
  };
  // Corners: bevelled, uneven, some knocked off (more along one axis than the others).
  const knock = Array.from({ length: 8 }, () => {
    if (!rng.chance(chip * 0.4)) return null;
    const k = Math.min(0.2, ...h) * rng.range(0.25, 0.6);
    return [k * rng.range(0.5, 1.5), k * rng.range(0.5, 1.3), k * rng.range(0.5, 1.1)];
  });
  const outer = [];
  for (let i = 0; i < 8; i++) {
    const g = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1], k = knock[i];
    outer.push(new Vert(world(g.map((v, a) => v * (h[a] - bv * rng.range(0.35, 0.75) - (k ? k[a] * 0.55 : 0))))));
  }
  for (const name of vis) {
    const [ax, sg] = FACES[name], u = (ax + 1) % 3, w = (ax + 2) % 3;
    const order = sg > 0 ? [[-1, -1], [1, -1], [1, 1], [-1, 1]] : [[-1, -1], [-1, 1], [1, 1], [1, -1]];
    const ids = order.map(([p, q]) => { const g = []; g[ax] = sg; g[u] = p; g[w] = q; return (g[0] > 0 ? 1 : 0) | (g[1] > 0 ? 2 : 0) | (g[2] > 0 ? 4 : 0); });
    if (flat.includes(name)) { m.addFace(ids.map((i) => outer[i])); continue; }
    const inner = order.map(([p, q], i) => {
      const k = knock[ids[i]], v = [];
      v[ax] = sg * h[ax] * 1; v[u] = p * (h[u] - bv * rng.range(0.85, 1.3) - (k ? k[u] : 0)); v[w] = q * (h[w] - bv * rng.range(0.85, 1.3) - (k ? k[w] : 0));
      return new Vert(world(v));
    });
    m.addFace(inner);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.addFace([outer[ids[i]], outer[ids[j]], inner[j], inner[i]]); }
  }
  return m;
}

/** Plain dark box between the joints: [x0, x1, y0, y1, hz], only the faces listed. */
function coreBox([x0, x1, y0, y1, hz], faces = ['z0', 'z1', 'x0', 'x1', 'y1']) {
  const m = new PolyMesh(), P = [], lo = [x0, y0, -hz], hi = [x1, y1, hz];
  for (let i = 0; i < 8; i++) P.push(new Vert(V(i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2])));
  const Q = { x0: [0, 4, 6, 2], x1: [1, 3, 7, 5], y0: [0, 1, 5, 4], y1: [2, 6, 7, 3], z0: [0, 2, 3, 1], z1: [4, 5, 7, 6] };
  for (const f of faces) m.addFace(Q[f].map((i) => P[i]));
  return m;
}

/**
 * Moss lying on an exposed top edge along X (x0..x1 at height y, from z0 forward to the face at z1)
 * and hanging raggedly over the front.
 */
function mossDrape(rng, x0, x1, y, z0, z1, { hang = 0.18, thick = 0.035, color }) {
  const m = new PolyMesh(), n = Math.max(3, Math.round((x1 - x0) / 0.16)), c = col(color), rows = [], ph = rng() * TAU;
  const light = c.clone().lerp(col('#c3c98c'), 0.14), dark = c.clone().multiplyScalar(0.6);
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0, x1, i / n), end = i === 0 || i === n, t = end ? 0 : thick * rng.range(0.8, 1.3), d = end ? 0.02 : hang * clamp(0.62 + Math.sin(i * 1.15 + ph) * 0.42 + rng.range(-0.12, 0.12), 0.15, 1.2);
    const pts = [[y - 0.01, lerp(z0, z1, rng.range(0, 0.35)), dark], [y + t, lerp(z0, z1, 0.62), light], [y + t * 0.7, z1 + t * 0.4, light], [y - d * 0.45, z1 + t * 0.9, c], [y - d, z1 + 0.004, dark]];
    rows.push(pts.map(([yy, z, k], j) => { const v = new Vert(V(x + (j > 2 ? rng.range(-0.02, 0.02) : 0), yy, z)); v.col = k.clone().multiplyScalar(rng.range(0.92, 1.08)); return v; }));
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) m.addFace([rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]]);
  return m.shadeSmooth(180);
}

/** Shade laid blocks from their field: occlusion in the joints, worn light edges, moss, block tones. */
function paintBlocks(rng, mesh, field, p, { height, size = 0.42, tintAmount = p.mossAmount * 0.75 }) {
  mesh.material(STONE);
  stoneNormals(mesh, { crease: 48 });
  paintStone(mesh, field, { seed: rng.int(1, 1e6), base: p.base, top: p.top, size, height, tint: p.moss, tintAmount, tintScale: 1.6, edge: 0.55, ao: 0.85, drift: rng.range(-0.8, 0.4), north: 0.2 });
  return shadeBlocks(rng, mesh, field);
}

/** Every block gets its own shade; what lies behind the joints is dark. */
function shadeBlocks(rng, mesh, field) {
  const seed = rng.int(1, 1e6);
  return mesh.colorBy((q, v, n) => {
    const i = field.blockAt ? field.blockAt(q.x - n.x * 0.04, q.y - n.y * 0.04, q.z - n.z * 0.04) : -1;
    if (v.dark) return v.col.clone().multiplyScalar(0.45);
    const k = i < 0 ? 1 : 0.86 + hash2(i, 3, seed) * 0.24, w = i < 0 ? 0 : (hash2(i, 4, seed) - 0.5) * 0.07;
    const c = v.col.clone().multiplyScalar(k);
    c.r *= 1 + w; c.b *= 1 - w;
    return c;
  });
}
const darken = (m) => { for (const v of m.verts()) v.dark = true; return m; };

/**
 * The carved motif, low relief on a +Z face: an upright frond - a stem, three pairs of leaflets
 * and a bud. Centred at (x, y, z), height h.
 */
function frond(x, y, z, h, color, { depth = 0.03 } = {}) {
  const m = new PolyMesh(), rim = color.clone().multiplyScalar(0.5);
  const put = (u, v, d, c) => { const q = new Vert(V(x + u, y + v, z + d)); q.col = c.clone(); return q; };
  // A kite with a raised ridge point: four facets.
  const kite = (cx, cy, a, len, wide, at = 0.1) => {
    const c = Math.cos(a), s = Math.sin(a);
    const P = [[-0.5, 0], [at, -0.5], [0.5, 0], [at, 0.5]].map(([u, v]) => put(cx + u * len * c - v * wide * s, cy + u * len * s + v * wide * c, -0.008, rim));
    const top = put(cx + at * len * c, cy + at * len * s, depth, color);
    for (let i = 0; i < 4; i++) m.addFace([P[i], P[(i + 1) % 4], top]);
  };
  const up = Math.PI / 2;
  kite(0, -h * 0.12, up, h * 0.78, h * 0.09, -0.3);
  kite(0, h * 0.38, up, h * 0.27, h * 0.16);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) kite(s * h * (0.175 - i * 0.025), h * (-0.22 + i * 0.2), up - s * 0.85, h * (0.34 - i * 0.045), h * 0.12);
  for (const f of m.faces) f.smooth = false;
  return m;
}

/** Courses of a straight wall: [{ y, h }], irregular heights. */
function courses(rng, H, mean) {
  const out = [];
  let y = 0;
  while (y < H - mean * 0.4) {
    let h = mean * rng.range(0.8, 1.2);
    if (y + h > H - mean * 0.4) h = H - y;
    out.push({ y, h });
    y += h;
  }
  return out;
}

/** Fallen blocks lying around: small independent masonry pieces. */
function rubble(rng, p, spots) {
  return spots.map(({ x, z, s }) => {
    const b = dressed(rng, { x: 0, y: 0, z: 0, hx: s * rng.range(0.9, 1.3), hy: s * rng.range(0.6, 0.8), hz: s * rng.range(0.7, 0.95), solo: true }, 1);
    const f = masonryField(rng, [b], { gap: 0, round: 0.03, rough: 0.03 });
    const a = rng() * TAU, tilt = rng.range(-0.35, 0.35), c = Math.cos(a), n = Math.sin(a), ct = Math.cos(tilt), st = Math.sin(tilt);
    const lift = b.hy * 0.62;
    const g = (X, Y, Z) => { const u = X * c + Z * n, w = -X * n + Z * c, y = Y - lift; return f(u * ct + y * st, -u * st + y * ct, w); };
    const R = s * 1.7;
    return bakeRock(g, {
      bounds: [[-R, -s * 0.5, -R], [R, s * 1.7, R]], voxel: s / 5, tris: 44, mode: 'sharp', crease: 40,
      paint: { seed: rng.int(1, 1e6), base: p.base, top: p.top, size: 0.4, height: s * 1.4, tint: p.moss, tintAmount: p.mossAmount, edge: 0.55, tintScale: 2 },
    }).translate(x, 0, z);
  });
}

const reliefColor = (p) => col(p.top).lerp(col('#fff6e2'), 0.15);

defineAsset('ruin.wall', {
  description: 'Stretch of ruined ashlar wall (~4 x 2.6 m) facing +Z: uneven courses broken away to one side, a string course carved with frond reliefs, chipped blocks, moss on top and fallen stones in front.',
  radius: 2.1,
  lod: { levels: ['decimate', { kind: 'decimate', ratio: 0.62 }] },
  params: { width: 4, height: 2.6, depth: 0.62, ...STONE_PARAMS },
  build(p, rng) {
    const { width: W, height: H, depth: D } = p;
    const rows = courses(rng, H, 0.46);
    const side = rng.sign(), low = rng.range(0.25, 0.45), nz = new Noise(rng.int(1, 1e6));
    const profile = (x) => H * clamp(lerp(1.05, low, smoothstep(-0.1, 0.95, (side * x) / (W / 2))) + nz.noise3(x * 1.3, 0, 0) * 0.16, 0.12, 1.05);
    const band = Math.max(1, rows.length - 3); // the carved string course
    const laid = rows.map((r, i) => {
      const isBand = i === band, out = (i === 0 ? 0.07 : 0) + (isBand ? 0.05 : 0), list = [];
      let x = -W / 2, first = true;
      while (x < W / 2 - 0.05) {
        let w = (isBand ? 0.95 : rng.range(0.68, 1.25)) * (first && i % 2 ? 0.6 : 1);
        if (x + w > W / 2 - 0.4) w = W / 2 - x;
        first = false;
        const cx = x + w / 2, stands = r.y + r.h * 0.6 <= profile(cx) && !(i > 0 && i < rows.length - 1 && !isBand && rng.chance(0.04));
        const b = dressed(rng, { x: cx, y: r.y + r.h / 2 - (i === 0 ? 0.1 : 0), z: 0, hx: w / 2, hy: r.h / 2 + (i === 0 ? 0.1 : 0), hz: D / 2 + out }, 0.7);
        b.chips = []; b.x0 = x; b.x1 = x + w; b.stands = stands; b.band = isBand;
        list.push(b);
        x += w;
      }
      return list;
    });
    // A stone needs support: nothing hangs in the air beside the break.
    laid.forEach((list, i) => { if (i) for (const b of list) if (!laid[i - 1].some((q) => q.stands && q.x0 < b.x && q.x1 > b.x)) b.stands = false; });
    const blocks = laid.flat().filter((b) => b.stands);
    const field = masonryField(rng, blocks, { gap: 0.02, recess: 0.06 });
    const stones = [], cores = [], relief = [], moss = [];
    laid.forEach((list, i) => {
      list.forEach((b, k) => {
        if (!b.stands) return;
        const vis = ['z1', 'z0'];
        const l = list[k - 1], r = list[k + 1];
        if (!l || !l.stands) vis.push('x0');
        if (!r || !r.stands) vis.push('x1');
        const above = (laid[i + 1] || []).filter((q) => q.stands && q.x1 > b.x0 + 0.03 && q.x0 < b.x1 - 0.03);
        const covered = above.reduce((t, q) => t + Math.min(q.x1, b.x1) - Math.max(q.x0, b.x0), 0) / (b.x1 - b.x0);
        if (covered < 0.97 || b.band) vis.push('y1');
        if (i > 0 && laid[i - 1].some((q) => !q.stands && q.x1 > b.x0 + 0.03 && q.x0 < b.x1 - 0.03)) vis.push('y0');
        stones.push(layBlock(rng, b, vis, { flat: ['z0', 'y0'] }));
        if (b.band) relief.push(frond(b.x, b.y, b.hz + b.dz, rows[i].h * 0.72, reliefColor(p)));
        if (covered < 0.5 && p.mossAmount > 0.02 && rng.chance(0.35 + p.mossAmount)) {
          const a = above.length ? Math.max(...above.map((q) => (side > 0 ? q.x1 : -q.x0))) : -Infinity;
          const x0 = side > 0 ? Math.max(b.x0 + 0.06, a) : b.x0 + 0.06, x1 = side > 0 ? b.x1 - 0.05 : Math.min(b.x1 - 0.06, -a);
          if (x1 - x0 > 0.25) moss.push(mossDrape(rng, x0, x1, b.y + b.hy - 0.012, -b.hz * rng.range(0.3, 0.9), b.hz + b.dz - 0.012, { hang: 0.1 + p.mossAmount * 0.35, color: p.moss }));
        }
      });
      // The core follows every unbroken run of stones.
      for (let k = 0; k < list.length; k++) {
        if (!list[k].stands) continue;
        let e = k;
        while (e + 1 < list.length && list[e + 1].stands) e++;
        cores.push(coreBox([list[k].x0 + 0.07, list[e].x1 - 0.07, rows[i].y - 0.12, rows[i].y + rows[i].h - 0.05, D / 2 - 0.04], ['z0', 'z1', 'y0', 'y1'].slice(0, i ? 3 : 2)));
        k = e;
      }
    });
    const m = paintBlocks(rng, merge([...stones, darken(merge(cores))]), field, p, { height: H });
    const spots = [{ x: side * W * rng.range(0.3, 0.42), z: D * rng.range(1.2, 1.7), s: 0.24 }];
    if (rng.chance(0.6)) spots.push({ x: side * W * rng.range(0.05, 0.2), z: D * rng.range(1.1, 1.5), s: 0.16 });
    return merge([m, merge([...relief, ...moss]).material(STONE), ...rubble(rng, p, spots)]);
  },
});

/**
 * Column drum: rings [[y, r] ...] with shallow flutes. jag(x, z) lowers the last ring (broken top),
 * cap / foot close the ends, chip: probability of a bruised rim vertex.
 */
function drum(rng, rings, { sides = 16, flute = 0.09, cap = false, foot = false, jag = null, chip = 0 } = {}) {
  const m = new PolyMesh(), ph = rng() * 0.3, rows = rings.map(([y, r], i) => Array.from({ length: sides }, (_, j) => {
    const a = ph + (j / sides) * TAU, k = r * (1 - (j % 2 ? flute : 0)) * (1 + rng.range(-0.012, 0.012)) * (rng.chance(chip) ? 0.9 : 1);
    const v = V(Math.cos(a) * k, y, Math.sin(a) * k);
    if (jag && i >= rings.length - 2) v.y += jag(v.x, v.z);
    return new Vert(v);
  }));
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < sides; j++) { const q = (j + 1) % sides; m.addFace([rows[i][q], rows[i][j], rows[i + 1][j], rows[i + 1][q]]); }
  const close = (row, up) => {
    const c = row.reduce((t, v) => t.add(v.p), V(0, 0, 0)).multiplyScalar(1 / sides);
    if (jag) c.y -= 0.06;
    const top = new Vert(c);
    for (let j = 0; j < sides; j++) { const q = (j + 1) % sides; m.addFace(up ? [row[q], row[j], top] : [row[j], row[q], top]); }
  };
  if (cap) close(rows[rows.length - 1], true);
  if (foot) close(rows[0], false);
  return m;
}

defineAsset('ruin.column', {
  description: 'Weathered fluted column (~3.6 m) on a square plinth: drums slightly out of line, either broken off at a slant with a fallen drum beside it or still carrying its flared capital.',
  radius: 0.8,
  params: { height: 3.6, radius: 0.36, ...STONE_PARAMS },
  build(p, rng) {
    const R = p.radius, whole = rng.chance(0.4), H = p.height * (whole ? 1 : rng.range(0.42, 0.85));
    const nz = new Noise(rng.int(1, 1e6)), slant = [rng.range(-1, 1) * 0.6, rng.range(-1, 1) * 0.6];
    const taper = (y) => R * (1.02 - 0.16 * clamp(y / p.height));
    const stones = [], relief = [];
    const plinth = dressed(rng, { x: 0, y: 0.06, z: 0, hx: R * 1.5, hy: 0.22, hz: R * 1.5 }, 1);
    plinth.chips = [];
    stones.push(layBlock(rng, plinth, ['x0', 'x1', 'y1', 'z0', 'z1'], { chip: 1.2, bevel: 0.05 }));
    stones.push(drum(rng, [[0.27, R * 1.26], [0.33, R * 1.33], [0.4, R * 1.3], [0.45, R * 1.08]], { flute: 0 })); // base roll
    const end = whole ? H - 0.5 : H;
    let y = 0.44;
    while (y < end - 0.02) {
      let h = rng.range(0.6, 0.85);
      if (y + h > end - 0.3) h = end - y;
      const last = y + h >= end - 0.02, r0 = taper(y), r1 = taper(y + h), b = 0.022;
      const m = drum(rng, [[y, r0 - b], [y + b, r0], ...(last && !whole ? [[y + h * 0.55, (r0 + r1) / 2]] : []), [y + h - b, r1], [y + h, r1 - b]], {
        cap: last && !whole, chip: last ? 0 : 0.12,
        jag: last && !whole ? (x, z) => Math.min(0, (x * slant[0] + z * slant[1]) * 1.2 - 0.12) + nz.noise3(x * 6, 0, z * 6) * 0.16 : null,
      });
      stones.push(m.translate(rng.range(-0.02, 0.02), 0, rng.range(-0.02, 0.02)));
      y += h;
    }
    if (whole) {
      const r = taper(end);
      stones.push(drum(rng, [[end - 0.02, r - 0.01], [end + 0.03, r * 1.12], [end + 0.08, r * 1.05], [end + 0.3, r * 1.5]], { flute: 0, cap: false }));
      const cap = dressed(rng, { x: 0, y: H - 0.1, z: 0, hx: R * 1.42, hy: 0.12, hz: R * 1.42 }, 1);
      cap.chips = [];
      stones.push(layBlock(rng, cap, ['x0', 'x1', 'y0', 'y1', 'z0', 'z1'], { chip: 1, bevel: 0.04 }));
      if (p.mossAmount > 0.02) relief.push(mossDrape(rng, -R * 1.25, R * rng.range(0, 1.2), H + 0.008, -R * 0.8, R * 1.42 + cap.dz - 0.012, { hang: 0.1 + p.mossAmount * 0.2, color: p.moss }));
      for (let i = 0; i < 4; i++) {
        // Bend the relief around the flaring bell.
        const m = frond(0, end + 0.19, 0, 0.27, reliefColor(p), { depth: 0.035 });
        for (const v of m.verts()) {
          const rr = r * lerp(1.05, 1.5, clamp((v.p.y - end - 0.08) / 0.22)) + v.p.z - 0.005, a = v.p.x / r / 1.2;
          v.p.x = Math.sin(a) * rr; v.p.z = Math.cos(a) * rr;
        }
        relief.push(m.rotateY((i * Math.PI) / 2));
      }
    }
    const f = 5.2;
    const field = (x, yy, z) => {
      const r = Math.hypot(x, z);
      let d = Math.max(r - taper(yy) + 0.02, yy - H);
      d = Math.min(d, box(x, yy - 0.06, z, R * 1.5, 0.22, R * 1.5, 0.03));
      if (whole) d = Math.min(d, box(x, yy - H + 0.1, z, R * 1.42, 0.12, R * 1.42, 0.03));
      return d + nz.noise3(x * f, yy * f, z * f) * 0.004;
    };
    const parts = [paintBlocks(rng, merge(stones), field, p, { height: p.height, size: 0.4, tintAmount: p.mossAmount * 0.7 })];
    if (relief.length) parts.push(merge(relief).material(STONE));
    if (!whole) {
      // The missing drum lies next to the stump.
      const a = rng() * TAU, L = rng.range(0.55, 0.75), r = R * 0.92, sink = r * 0.18;
      const m = drum(rng, [[-L / 2, r - 0.022], [-L / 2 + 0.022, r], [L / 2 - 0.022, r], [L / 2, r - 0.022]], { cap: true, foot: true, chip: 0.2 }).rotateZ(Math.PI / 2 + rng.range(-0.04, 0.04)).translate(0, r - sink, 0);
      const g = (x, yy, z) => Math.max(Math.hypot(yy - r + sink, z) - r, Math.abs(x) - L / 2);
      parts.push(paintBlocks(rng, m, g, p, { height: r * 2, size: 0.4, tintAmount: p.mossAmount }).rotateY(a).translate(Math.cos(a + 1.2) * R * 3, 0, Math.sin(a + 1.2) * R * 3));
    }
    return merge(parts);
  },
});

defineAsset('ruin.steps', {
  description: 'Flight of five worn stone steps (~2.6 m wide, rising 1.1 m towards -Z) between low cheek walls: hollowed treads, chipped nosings, a broken end block. The back is meant to run into a bank.',
  radius: 1.8,
  lod: { levels: ['decimate', { kind: 'decimate', ratio: 0.62 }] },
  params: { width: 2.6, height: 1.1, steps: 5, tread: 0.42, ...STONE_PARAMS },
  build(p, rng) {
    const n = Math.max(2, Math.round(p.steps)), rise = p.height / n, W = p.width, run = p.tread, L = n * run;
    const laid = [], stones = [], moss = [], ends = [];
    for (let i = 0; i < n; i++) {
      const z1 = L / 2 - i * run, d = i === n - 1 ? run + 0.05 : run * 1.25, list = [];
      let x = -W / 2;
      while (x < W / 2 - 0.05) {
        let w = rng.range(0.75, 1.3);
        if (x + w > W / 2 - 0.5) w = W / 2 - x;
        const gone = i === n - 1 && x > W * 0.1 && rng.chance(0.4);
        const b = dressed(rng, { x: x + w / 2, y: (i + 0.5) * rise - 0.06, z: z1 - d / 2, hx: w / 2, hy: rise / 2 + 0.06, hz: d / 2 }, 0.9);
        b.chips = []; b.roll += rng.range(-0.012, 0.012);
        if (!gone) list.push(b);
        x += w;
      }
      laid.push(...list);
      ends.push(list.map((b) => b.x + b.hx));
      list.forEach((b, k) => {
        // Centuries of feet: treads are hollowed towards the middle of the flight.
        const m = layBlock(rng, b, ['z1', 'y1', ...(k === list.length - 1 ? ['x1'] : []), ...(i === n - 1 ? ['z0'] : [])], { chip: 0.6, bevel: 0.05 });
        for (const v of m.verts()) if (v.p.y > (i + 0.6) * rise) v.p.y -= 0.045 * Math.exp(-((v.p.x / (W * 0.24)) ** 2));
        stones.push(m);
        if (p.mossAmount > 0.02 && Math.abs(b.x) > W * 0.2 && rng.chance(p.mossAmount * 0.7)) moss.push(mossDrape(rng, b.x - b.hx * 0.85, b.x + b.hx * 0.85, b.y + b.hy - 0.012, z1 - run * 0.9, z1 + b.dz - 0.02, { hang: 0.1, thick: 0.03, color: p.moss }));
      });
    }
    const tall = rng.sign();
    for (const s of [-1, 1]) {
      const x = s * (W / 2 + 0.21), top = p.height * (s === tall ? 1.12 : rng.range(0.55, 0.8));
      const front = dressed(rng, { x, y: p.height * 0.28 - 0.08, z: L * 0.2, hx: 0.2, hy: p.height * 0.28 + 0.14, hz: L * 0.24 }, 1);
      const back = dressed(rng, { x, y: top / 2 - 0.08, z: -L * 0.26, hx: 0.21, hy: top / 2 + 0.08, hz: L * 0.215 }, 1);
      for (const b of [front, back]) { b.chips = []; laid.push(b); stones.push(layBlock(rng, b, ['x0', 'x1', 'y1', 'z0', 'z1'], { chip: 0.9, bevel: 0.055 })); }
      if (s === tall) moss.push(frond(x, top - 0.36, -L * 0.045 + back.dz + 0.002, 0.42, reliefColor(p)));
      else if (p.mossAmount > 0.02) moss.push(mossDrape(rng, x - 0.15, x + 0.16, front.y + front.hy - 0.012, front.z - front.hz * 0.6, front.z + front.hz + front.dz - 0.015, { hang: 0.16, color: p.moss }));
    }
    // Rubble fill behind the joints: a plain dark wedge of steps.
    const cores = [];
    for (let i = 0; i < n; i++) cores.push(coreBox([-W / 2 + 0.06, Math.max(...ends[i]) - 0.06, -0.1, (i + 1) * rise - 0.09, 0.5], ['z1', 'y1', ...(i === n - 1 ? ['z0'] : [])]).scale(1, 1, run * 1.1).translate(0, 0, L / 2 - i * run - run * 0.55 - 0.06));
    const field = masonryField(rng, laid.map((b) => ({ ...b, solo: true })), { gap: 0.015 });
    const m = paintBlocks(rng, merge([...stones, darken(merge(cores))]), field, p, { height: p.height, size: 0.36, tintAmount: p.mossAmount * 0.55 });
    return merge([m, merge(moss).material(STONE)]);
  },
});

defineAsset('ruin.arch', {
  description: 'Ruined gateway (~3.8 m wide, 3.8 m high) facing +Z: two block piers and a ring of wedge stones with a carved keystone; on some seeds one side of the ring has fallen.',
  radius: 2,
  lod: { levels: ['decimate', { kind: 'decimate', ratio: 0.62 }] },
  params: { span: 2.1, height: 3.7, depth: 0.7, ...STONE_PARAMS },
  build(p, rng) {
    const S = p.span / 2, D = p.depth, ring = 0.52, spring = p.height - S - ring - 0.16, pw = 0.8;
    const fallen = rng.chance(0.5) ? rng.sign() : 0;
    const blocks = [], stones = [], cores = [], extras = [];
    const lay = (b, vis, o) => { b.chips = []; blocks.push(b); stones.push(layBlock(rng, b, vis, o)); return b; };
    for (const s of [-1, 1]) {
      const rows = courses(rng, spring, 0.62);
      rows.forEach((r, i) => {
        const imp = i === rows.length - 1, base = i === 0, hw = pw / 2 + (imp || base ? 0.07 : 0), cx = s * (S + pw / 2);
        const dim = { y: r.y + r.h / 2 - (base ? 0.1 : 0), z: 0, hy: r.h / 2 + (base ? 0.1 : 0), hz: D / 2 + (imp || base ? 0.07 : 0) };
        const proud = imp || base ? ['y1'] : [], under = imp ? ['y0'] : [];
        if (i % 2 && !imp) {
          const k = rng.range(0.4, 0.6) * hw * 2;
          lay(dressed(rng, { ...dim, x: cx - hw + k / 2, hx: k / 2 }, 0.6), ['x0', 'z0', 'z1']);
          lay(dressed(rng, { ...dim, x: cx + k / 2, hx: hw - k / 2 }, 0.6), ['x1', 'z0', 'z1']);
        } else lay(dressed(rng, { ...dim, x: cx, hx: hw }, 0.6), ['x0', 'x1', 'z0', 'z1', ...proud, ...under], { chip: 0.6 });
      });
      cores.push(coreBox([s * (S + pw / 2) - pw / 2 + 0.05, s * (S + pw / 2) + pw / 2 - 0.05, -0.1, spring - 0.03, D / 2 - 0.05], ['x0', 'x1', 'z0', 'z1']));
      if (s === fallen && p.mossAmount > 0.02) extras.push(mossDrape(rng, s * (S + pw / 2) - pw * 0.36, s * (S + pw / 2) + pw * 0.36, spring - 0.012, -D * 0.3, D / 2 + 0.05, { hang: 0.12 + p.mossAmount * 0.3, color: p.moss }));
    }
    // Ring of wedge stones, counted from the standing side.
    const N = 9, keep = fallen ? rng.int(4, 5) : N;
    for (let i = 0; i < N; i++) {
      const k = fallen > 0 ? N - 1 - i : i;
      if (k >= keep) continue;
      const a = Math.PI * (1 - (i + 0.5) / N), key = i === (N - 1) / 2;
      const r0 = S + (key ? -0.05 : 0), r1 = S + ring + (key ? 0.12 : rng.range(-0.02, 0.05)), rm = (r0 + r1) / 2;
      const b = dressed(rng, { x: Math.cos(a) * rm, y: spring + Math.sin(a) * rm, z: 0, hx: (rm * Math.PI) / N / 2, hy: (r1 - r0) / 2, hz: D / 2 + (key ? 0.05 : 0) }, 0.5);
      b.ca = Math.cos(a - Math.PI / 2); b.sa = Math.sin(a - Math.PI / 2);
      const m = layBlock(rng, { ...b, x: 0, y: 0, ca: 1, sa: 0 }, ['y0', 'y1', 'z0', 'z1', ...(k === keep - 1 && fallen ? ['x0', 'x1'] : [])], { chip: key ? 0 : 0.4, flat: ['y0', 'y1'] });
      // Wedge: narrower at the inner edge.
      for (const v of m.verts()) { v.p.x *= (rm + v.p.y) / rm; const { x, y } = v.p; v.p.x = b.x + x * b.ca - y * b.sa; v.p.y = b.y + x * b.sa + y * b.ca; }
      b.chips = [];
      blocks.push(b);
      stones.push(m);
      if (key) extras.push(frond(b.x, b.y, b.hz + b.dz, 0.46, reliefColor(p)));
      if (!key && k > 0 && i > 1 && i < N - 2 && Math.abs(i - (N - 1) / 2) > 1 && p.mossAmount > 0.02 && rng.chance(p.mossAmount)) {
        const d = mossDrape(rng, -b.hx * 1.1, b.hx * 1.1, b.hy - 0.012, -b.hz * 0.6, b.hz + b.dz - 0.012, { hang: 0.1 + p.mossAmount * 0.3, color: p.moss });
        for (const v of d.verts()) { const { x, y } = v.p; v.p.x = b.x + x * b.ca - y * b.sa; v.p.y = b.y + x * b.sa + y * b.ca; }
        extras.push(d);
      }
    }
    const arc = new PolyMesh(), M = 8, a0 = fallen > 0 ? 0 : fallen < 0 ? Math.PI * (1 - (keep - 0.4) / N) : 0, a1 = fallen > 0 ? Math.PI * ((keep - 0.4) / N) : Math.PI;
    const band = Array.from({ length: M + 1 }, (_, i) => { const a = lerp(a0, a1, i / M); return [[S + 0.05, D / 2 - 0.05], [S + ring - 0.05, D / 2 - 0.05], [S + ring - 0.05, 0.05 - D / 2], [S + 0.05, 0.05 - D / 2]].map(([r, z]) => new Vert(V(Math.cos(a) * r, spring + Math.sin(a) * r, z))); });
    for (let i = 0; i < M; i++) for (let j = 0; j < 4; j++) { const q = (j + 1) % 4; arc.addFace([band[i][j], band[i][q], band[i + 1][q], band[i + 1][j]]); }
    cores.push(arc);
    if (!fallen) for (const s of [-1, 1]) if (rng.chance(0.8)) lay(dressed(rng, { x: s * (S + pw * 0.66), y: spring + 0.235, z: 0, hx: pw * 0.3, hy: 0.235, hz: D * 0.42 }, 0.9), ['x0', 'x1', 'y1', 'z0', 'z1'], { chip: 0.9 }); // remains of the wall
    const field = masonryField(rng, blocks, { gap: 0.018, recess: 0.06 });
    const m = paintBlocks(rng, merge([...stones, darken(merge(cores))]), field, p, { height: p.height });
    const spots = fallen ? [{ x: fallen * S * 0.5, z: D * 1.1, s: 0.26 }, { x: fallen * S * 1.3, z: D * 1.35, s: 0.2 }] : [{ x: rng.sign() * S * 1.5, z: D * 1.2, s: 0.2 }];
    return merge([m, merge(extras).material(STONE), ...rubble(rng, p, spots)]);
  },
});

/** Low slab: polygon (counter-clockwise [x, z] list seen from above) with a chamfered top edge. */
function slabMesh(poly, y0, y1, bevel, tilt, colorAt) {
  const m = new PolyMesh();
  const n = poly.length;
  const cx = poly.reduce((s, q) => s + q[0], 0) / n, cz = poly.reduce((s, q) => s + q[1], 0) / n;
  const top = [], mid = [], bot = [];
  for (const [x, z] of poly) {
    const dx = cx - x, dz = cz - z, l = Math.hypot(dx, dz) || 1, k = Math.min(bevel / l, 0.4);
    const h = (x - cx) * tilt[0] + (z - cz) * tilt[1];
    const mk = (px, py, pz, edge) => { const v = new Vert(V(px, py, pz)); v.col = colorAt(px, pz, edge); return v; };
    top.push(mk(x + dx * k, y1 + h, z + dz * k, 0));
    mid.push(mk(x, y1 - bevel * 0.7 + h, z, 1));
    bot.push(mk(x, y0, z, 2));
  }
  m.addFace(top);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; m.addFace([mid[i], mid[j], top[j], top[i]]); m.addFace([bot[i], bot[j], mid[j], mid[i]]); }
  if (m.faces[0].normal().y < 0) m.flip(true);
  for (const f of m.faces) f.smooth = false;
  return m;
}

defineAsset('ruin.floor', {
  description: 'Patch of ancient paving (~4 x 4 m), ragged at the edges: worn square flags, some cracked, sunken or missing, around a round centre stone carved with four frond reliefs. Lies nearly flush with the ground; put it on level terrain.',
  radius: 2.2,
  // Far away only the flat tops of the slabs are left.
  lod: { levels: ['decimate', (poly) => { const m = poly.clone(); m.faces = m.faces.filter((f) => f.v.length > 3 && f.normal().y > 0.95); return m; }] },
  params: { size: 4, thickness: 0.12, ...STONE_PARAMS },
  build(p, rng) {
    const n = 5, s = p.size / n, nz = new Noise(rng.int(1, 1e6)), parts = [];
    const cb = col(p.base), ct = col(p.top), cm = col(p.moss);
    const paint = (tone) => (x, z, e) => {
      const q = nz.fbm(x * 0.8, z * 0.8, 3, { octaves: 2 });
      const c = cb.clone().lerp(ct, clamp(0.62 + q * 0.5 + tone * 0.3 + (e === 1 ? 0.2 : 0))).multiplyScalar(e === 2 ? 0.5 : 1);
      const mo = smoothstep(0.62, 0.8, nz.fbm(x * 1.1 + 20, z * 1.1, 0, { octaves: 2 }) + p.mossAmount * 0.9 + (e ? 0.12 : 0));
      return c.lerp(cm.clone().multiplyScalar(e === 2 ? 0.5 : 0.9), mo * 0.8);
    };
    const rc = s * 1.18; // centre stone
    const flag = (poly, sink = 0) => parts.push(slabMesh(poly, -0.12, p.thickness * rng.range(0.75, 1) - sink, 0.035, [rng.range(-0.025, 0.025), rng.range(-0.025, 0.025)], paint(rng.range(-1, 1))));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const x0 = (i - n / 2) * s, z0 = (j - n / 2) * s, mx = x0 + s / 2, mz = z0 + s / 2;
        const ring = Math.max(Math.abs(i - 2), Math.abs(j - 2));
        if (ring === 0) continue;
        if (ring === 2 && rng.chance(Math.abs(i - 2) === Math.abs(j - 2) ? 0.6 : 0.24)) continue;
        const g = 0.03, j1 = () => rng.range(-0.02, 0.02);
        // Corners, counter-clockwise from above; inner flags are cut back around the centre stone.
        let poly = [[x0 + g + j1(), z0 + g + j1()], [x0 + g + j1(), z0 + s - g + j1()], [x0 + s - g + j1(), z0 + s - g + j1()], [x0 + s - g + j1(), z0 + g + j1()]];
        if (ring === 1) {
          const out = [];
          for (let k = 0; k < 4; k++) {
            const a = poly[k], b = poly[(k + 1) % 4], ia = Math.hypot(...a) > rc, ib = Math.hypot(...b) > rc;
            if (ia) out.push(a);
            if (ia !== ib) { let lo = 0, hi = 1; for (let q = 0; q < 16; q++) { const t = (lo + hi) / 2, inside = Math.hypot(lerp(a[0], b[0], t), lerp(a[1], b[1], t)) > rc; if (inside === ia) lo = t; else hi = t; } out.push([lerp(a[0], b[0], lo), lerp(a[1], b[1], lo)]); }
          }
          poly = out;
          if (poly.length < 3) continue;
        } else if (rng.chance(0.5)) {
          // A broken outer corner.
          const k = rng.int(0, 3), a = poly[k], b = poly[(k + 1) % 4], c = poly[(k + 3) % 4], t = rng.range(0.25, 0.5), u = rng.range(0.25, 0.5);
          poly.splice(k, 1, [lerp(a[0], c[0], u), lerp(a[1], c[1], u)], [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
        }
        const sink = rng.chance(0.2) ? 0.045 : 0;
        if (poly.length >= 4 && rng.chance(0.22)) {
          // Cracked in two.
          const h = poly.length >> 1, a = poly[0], b = poly[h], mid = (t) => [lerp(a[0], b[0], t) + (mz - lerp(a[1], b[1], t)) * 0.1, lerp(a[1], b[1], t)];
          const m1 = mid(0.5), shift = 0.02, d = Math.hypot(b[0] - a[0], b[1] - a[1]), ox = (-(b[1] - a[1]) / d) * shift, oz = ((b[0] - a[0]) / d) * shift;
          flag([...poly.slice(0, h + 1), m1].map(([x, z], k) => (k === 0 || k >= h ? [x - ox, z - oz] : [x, z])), sink);
          flag([...poly.slice(h), a, m1].map(([x, z], k, l) => (k === 0 || k >= l.length - 2 ? [x + ox, z + oz] : [x, z])), sink + 0.03);
        } else flag(poly, sink);
      }
    }
    const round = [];
    for (let k = 0; k < 14; k++) { const a = -(k / 14) * TAU; round.push([Math.cos(a) * (rc - 0.05), Math.sin(a) * (rc - 0.05)]); }
    const topY = p.thickness * 1.05;
    parts.push(slabMesh(round, -0.12, topY, 0.045, [0, 0], paint(0.5)));
    const turn = rng() * TAU;
    for (let k = 0; k < 4; k++) parts.push(frond(0, rc * 0.52, 0, rc * 0.72, reliefColor(p), { depth: 0.035 }).rotateX(-Math.PI / 2).translate(0, topY, 0).rotateY(turn + (k * Math.PI) / 2));
    return merge(parts).material({ color: '#ffffff', softness: 0.09, detail: 'rock' });
  },
});

// ------------------------------------------------------------------ timber

/**
 * A sawn or split board along +X, centred: bent a little, uneven ends, pale end grain.
 * colors [dark, light], end: colour of the cut ends; seg: bends along the length.
 */
function board(rng, L, w, t, { colors, end = '#d9c49a', seg = 2, bend = 0.02, skew = 0.03, taper = 0 } = {}) {
  const m = new PolyMesh(), nz = new Noise(rng.int(1, 1e6));
  const d = col(colors[0]), l = col(colors[1]), e = col(end), tone = rng.range(-0.18, 0.18);
  const by = rng.range(-bend, bend) * L, bz = rng.range(-bend, bend) * L, s0 = rng.range(-skew, skew), s1 = rng.range(-skew, skew);
  const rows = [];
  for (let i = 0; i <= seg; i++) {
    const u = i / seg, k = 1 - (2 * u - 1) ** 2, x = (u - 0.5) * L, hw = (w / 2) * (1 - taper * u) * (1 + nz.noise3(u * 3, 1, 0) * 0.12), ht = t / 2;
    const row = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b], j) => {
      const sk = i === 0 ? s0 : i === seg ? s1 : 0;
      const v = new Vert(V(x + a * sk, b * ht * (1 + nz.noise3(j, i, 2) * 0.15) + by * k, a * hw + bz * k));
      v.col = d.clone().lerp(l, clamp(0.5 + tone + (b > 0 ? 0.28 : -0.25) + nz.noise3(u * 2.5, j * 1.7, 4) * 0.45));
      return v;
    });
    rows.push(row);
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < 4; j++) { const k = (j + 1) % 4; m.addFace([rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]]); }
  m.addFace([...rows[0]].reverse(), { col: e.clone().multiplyScalar(0.9) });
  m.addFace([...rows[seg]], { col: e.clone() });
  if (m.faces[0].normal().dot(m.faces[0].center().sub(V(0, by, bz))) < 0) m.flip(true);
  for (const f of m.faces) f.smooth = false;
  return m;
}

/**
 * Round pole through `pts` (Vector3[]), radius r0 -> r1, slightly knobbly, with pale cut ends.
 */
function pole(rng, pts, r0, r1 = r0, { sides = 6, colors, end = '#d9c49a', caps = [true, true], shade = 0 } = {}) {
  const m = new PolyMesh(), nz = new Noise(rng.int(1, 1e6)), n = pts.length;
  const d = col(colors[0]), l = col(colors[1]), ph = rng() * TAU, rings = [];
  for (let i = 0; i < n; i++) {
    const tan = pts[Math.min(i + 1, n - 1)].clone().sub(pts[Math.max(i - 1, 0)]).normalize();
    const u = V(0, 1, 0).cross(tan);
    if (u.lengthSq() < 1e-3) u.set(1, 0, 0).cross(tan);
    u.normalize();
    const w = tan.clone().cross(u), r = lerp(r0, r1, i / (n - 1)), ring = [];
    for (let j = 0; j < sides; j++) {
      const a = ph + (j / sides) * TAU, k = r * (1 + nz.noise3(j * 1.3, i * 0.9, 0) * 0.22);
      const v = new Vert(pts[i].clone().addScaledVector(u, Math.cos(a) * k).addScaledVector(w, Math.sin(a) * k));
      const up = Math.cos(a) * u.y + Math.sin(a) * w.y;
      v.col = d.clone().lerp(l, clamp(0.48 + nz.noise3(j * 1.9, i * 0.5, 5) * 0.6 + up * 0.22)).multiplyScalar(shade ? lerp(1 - shade, 1, smoothstep(0, 0.35, v.p.y)) : 1);
      ring.push(v);
    }
    rings.push(ring);
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) { const k = (j + 1) % sides; m.addFace([rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]]); }
  for (const f of m.faces) f.smooth = true;
  const e = col(end);
  if (caps[0]) m.addFace([...rings[0]].reverse(), { col: e.clone().multiplyScalar(0.85) });
  if (caps[1]) m.addFace([...rings[n - 1]], { col: e.clone() });
  return m.shadeSmooth(50);
}

/** Two or three turns of rope around a pole: a short collar. */
function lashing(at, dir, r, h, color) {
  const m = new PolyMesh(), t = dir.clone().normalize(), u = V(0, 1, 0).cross(t);
  if (u.lengthSq() < 1e-3) u.set(1, 0, 0);
  u.normalize();
  const w = t.clone().cross(u), c = col(color), rows = [];
  [[-0.5, 0.86], [-0.2, 1.12], [0.2, 1.08], [0.5, 0.86]].forEach(([k, s], i) => rows.push(Array.from({ length: 6 }, (_, j) => {
    const a = (j / 6) * TAU, v = new Vert(at.clone().addScaledVector(t, k * h).addScaledVector(u, Math.cos(a) * r * s).addScaledVector(w, Math.sin(a) * r * s));
    v.col = c.clone().multiplyScalar(i % 2 ? 1.05 : 0.7);
    return v;
  })));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) { const k = (j + 1) % 6; m.addFace([rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]]); }
  return m.shadeSmooth(60);
}

const TIMBER = ['#6b5f50', '#b3a288'];
const ROPE = '#b9a67c';

defineAsset('fence.wood', {
  description: 'Rustic fence bay (3 m along X): split rails lashed to two rough posts, one rail sagging or broken on some seeds. Bays join end to end every `length` metres; set end: 1 for the closing post.',
  radius: 1.5,
  params: { length: 3, height: 1.15, rails: 2, end: 0, wood: TIMBER },
  build(p, rng) {
    const parts = [], L = p.length, H = p.height, colors = p.wood;
    const posts = [0, 0.5, ...(p.end ? [1] : [])];
    const at = posts.map((u) => {
      const lean = V(rng.range(-0.05, 0.05), 0, rng.range(-0.07, 0.07)), x = (u - 0.5) * L, h = H * rng.range(0.98, 1.12);
      parts.push(pole(rng, [V(x, -0.35, 0), V(x + lean.x * 0.4, h * 0.45, lean.z * 0.4), V(x + lean.x, h, lean.z)], 0.085, 0.07, { sides: 7, colors, shade: 0.35 }));
      return lean;
    });
    const n = Math.max(1, Math.round(p.rails)), bad = rng.chance(0.35) ? rng.int(0, n - 1) : -1;
    for (let i = 0; i < n; i++) {
      const y = H * lerp(0.4, 0.84, n === 1 ? 1 : i / (n - 1)), z = 0.085;
      for (let k = 0; k < 2; k++) {
        // Rails run post to post and overlap a hand's width past them.
        const a = V((k * 0.5 - 0.5) * L - 0.12, y + rng.range(-0.03, 0.03), z), b = V((k * 0.5) * L + 0.12, y + rng.range(-0.03, 0.03), z);
        if (i === bad && k === 1) b.set(L * 0.42, 0.06, z + 0.12); // slipped off its lashing
        const mid = a.clone().lerp(b, 0.5).add(V(0, -rng.range(0.01, 0.05), rng.range(-0.02, 0.03)));
        parts.push(pole(rng, [a, mid, b], 0.05, 0.042, { sides: 5, colors }));
      }
      for (let k = 0; k < posts.length; k++) parts.push(lashing(V((posts[k] - 0.5) * L + at[k].x * (y / H), y, 0.045 + at[k].z * (y / H)), V(0, 1, 0), 0.115, 0.1, ROPE));
    }
    return merge(parts).material(WOOD);
  },
});

defineAsset('sign.post', {
  description: 'Waymarker (~2.1 m): a crooked post with one to three hand-cut arrow boards pointing different ways, each with a worn painted stripe, wedged upright by stones.',
  radius: 0.5,
  lod: { levels: ['decimate', { kind: 'decimate', ratio: 0.62 }] },
  params: { height: 2.1, boards: 2, wood: TIMBER, paint: '#c9b48a', base: '#6f6a60', top: '#b9b2a2' },
  build(p, rng) {
    const H = p.height, colors = p.wood, parts = [], lx = rng.range(-0.08, 0.08), lz = rng.range(-0.06, 0.06);
    parts.push(pole(rng, [V(0, -0.35, 0), V(lx * 0.3, H * 0.4, lz * 0.3), V(lx, H, lz)], 0.085, 0.065, { sides: 7, colors, shade: 0.3 }));
    const n = clamp(Math.round(p.boards + rng.range(-0.6, 0.9)), 1, 3);
    let yaw = rng.range(-0.4, 0.4);
    for (let i = 0; i < n; i++) {
      const y = H * 0.88 - i * 0.34, L = rng.range(0.85, 1.1), h = 0.23, t = 0.045;
      const m = new PolyMesh(), d = col(colors[0]), l = col(colors[1]), e = col('#d9c49a'), s = col(p.paint);
      // Outline of the arrow board, counter-clockwise seen from +Z, with a notched tail.
      const j = () => rng.range(-0.012, 0.012);
      const out = [[-0.28, -h / 2], [L * 0.72, -h / 2 + j()], [L, j()], [L * 0.72, h / 2 + j()], [-0.28 + j(), h / 2], [-0.2 + j(), 0]];
      const mk = ([x, v], z, c) => { const q = new Vert(V(x, v, z)); q.col = c; return q; };
      const tone = (x, v) => d.clone().lerp(l, clamp(0.62 + Math.sin(x * 9 + v * 40 + i) * 0.16 + v * 0.8));
      for (const f of [1, -1]) {
        const ring = out.map((q) => mk(q, f * t / 2, tone(q[0], q[1])));
        m.addFace(f > 0 ? [ring[0], ring[1], ring[2], ring[3], ring[4], ring[5]] : [ring[5], ring[4], ring[3], ring[2], ring[1], ring[0]]);
        // Painted chevron following the point.
        const k = [[L * 0.62, -h * 0.3], [L * 0.8, 0], [L * 0.62, h * 0.3], [L * 0.52, h * 0.3], [L * 0.7, 0], [L * 0.52, -h * 0.3]].map((q) => mk(q, f * (t / 2 + 0.006), s.clone()));
        for (const q of [[0, 1, 4, 5], [1, 2, 3, 4]]) m.addFace(f > 0 ? q.map((u) => k[u]) : q.map((u) => k[u]).reverse());
      }
      for (let k = 0; k < out.length; k++) {
        const a = out[k], b = out[(k + 1) % out.length];
        m.addFace([mk(a, t / 2, e), mk(a, -t / 2, e), mk(b, -t / 2, e), mk(b, t / 2, e)].reverse(), { col: e.clone().multiplyScalar(k > 0 && k < 4 ? 0.95 : 0.75) });
      }
      const f0 = m.faces.find((f) => Math.abs(f.normal().z) < 0.5);
      if (f0 && f0.normal().dot(f0.center().sub(V(L * 0.3, 0, 0)).setZ(0)) < 0) for (const f of m.faces) if (Math.abs(f.normal().z) < 0.5) f.v.reverse();
      for (const f of m.faces) f.smooth = false;
      const k = y / H;
      parts.push(m.translate(0, 0, 0.09).rotateZ(rng.range(-0.05, 0.05)).rotateY(yaw).translate(lx * k, y, lz * k));
      parts.push(lashing(V(lx * k, y, lz * k), V(lx, H, lz), 0.1, 0.09, ROPE));
      yaw += rng.range(1.2, 2.6);
    }
    const m = merge(parts).material(WOOD);
    const stones = [];
    const a0 = rng() * TAU;
    for (let i = 0; i < 4; i++) { const a = a0 + i * 1.6 + rng.range(-0.3, 0.3); stones.push(pebble(rng, rng.range(0.1, 0.17), { tris: 26, cells: 4, paint: { base: p.base, top: p.top } }).translate(Math.cos(a) * 0.19, 0, Math.sin(a) * 0.19)); }
    return merge([m, ...stones]);
  },
});

defineAsset('bridge.plank', {
  description: 'Plank footbridge along X (6 m span, 1.6 m wide): two sagging log beams, uneven boards with a gap or two, rope hand lines on lashed posts. Its ends rest on y = 0; the deck arches 0.35 m above it.',
  radius: 3.2,
  params: { length: 6, width: 1.6, rise: 0.35, rope: ROPE, wood: TIMBER },
  build(p, rng) {
    const { length: L, width: W } = p, colors = p.wood, parts = [];
    const deck = (x) => 0.1 + p.rise * (1 - (x / (L / 2)) ** 2);
    for (const s of [-1, 1]) {
      const pts = Array.from({ length: 6 }, (_, i) => { const x = (i / 5 - 0.5) * (L + 0.5); return V(x, Math.max(deck(clamp(x, -L / 2, L / 2)) - 0.12, -0.04), s * W * 0.32); });
      parts.push(pole(rng, pts, 0.12, 0.1, { sides: 7, colors: colors.map((c) => col(c).multiplyScalar(0.72)) }));
    }
    const n = Math.round(L / 0.29);
    let gone = -3;
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * L;
      if (i > 2 && i < n - 3 && i - gone > 5 && rng.chance(0.09)) { gone = i; continue; }
      const slope = Math.atan2(deck(x + 0.05) - deck(x - 0.05), 0.1);
      parts.push(board(rng, W * rng.range(0.94, 1.1), (L / n) * rng.range(0.84, 0.95), 0.055, { colors, bend: 0.008, skew: 0.02, seg: 1 })
        .rotateY(Math.PI / 2 + rng.range(-0.035, 0.035)).rotateZ(slope).translate(x, deck(x) + 0.03 + rng.range(-0.008, 0.012), rng.range(-0.04, 0.04)));
    }
    const px = [-0.47, 0, 0.47].map((u) => u * L);
    for (const s of [-1, 1]) {
      const tops = px.map((x) => {
        const z = s * W * 0.46, h = 0.95 * rng.range(0.94, 1.06), y = deck(x), a = V(x + rng.range(-0.05, 0.05), y + h, z + s * rng.range(0, 0.1));
        parts.push(pole(rng, [V(x, y - 0.32, z), a], 0.055, 0.045, { sides: 6, colors }), lashing(V(x, y + h * 0.86, z + (a.z - z) * 0.86), V(0, 1, 0), 0.068, 0.08, p.rope));
        return a.clone().lerp(V(x, y, z), 0.14);
      });
      const line = [];
      for (let k = 0; k < tops.length - 1; k++) for (let i = k ? 1 : 0; i <= 5; i++) { const t = i / 5; line.push(tops[k].clone().lerp(tops[k + 1], t).add(V(0, -0.2 * 4 * t * (1 - t) * rng.range(0.92, 1.08), 0))); }
      parts.push(pole(rng, line, 0.018, 0.018, { sides: 4, colors: [p.rope, p.rope], caps: [false, false] }));
    }
    return merge(parts).material(WOOD);
  },
});

// ------------------------------------------------------------------ camp

defineAsset('camp.fire', {
  description: 'Camp fire (~1.2 m): a ring of soot-stained stones, charred logs leaning together over glowing embers and pulsing flames (lit: 0 for a cold hearth).',
  radius: 0.65,
  params: { size: 0.6, lit: 1, flame: '#ff9a3c', core: '#ffe08a', wood: ['#3a322b', '#7d6c58'], base: '#6a655c', top: '#aba595' },
  build(p, rng) {
    const R = p.size, stones = [], n = rng.int(8, 9), a0 = rng() * TAU;
    for (let i = 0; i < n; i++) {
      const a = a0 + ((i + rng.range(-0.15, 0.15)) / n) * TAU, r = R * rng.range(0.2, 0.27);
      const s = pebble(rng, r, { tris: 28, cells: 4, paint: { base: p.base, top: p.top } }).translate(Math.cos(a) * R * 0.82, 0.01, Math.sin(a) * R * 0.82);
      // Soot on the inward side.
      s.colorBy((q, v) => v.col.clone().multiplyScalar(lerp(0.38, 1, smoothstep(R * 0.62, R * 0.86, Math.hypot(q.x, q.z)))));
      stones.push(s);
    }
    const logs = [], k = rng.int(4, 5), b0 = rng() * TAU;
    for (let i = 0; i < k; i++) {
      const a = b0 + (i / k) * TAU + rng.range(-0.2, 0.2), d = V(Math.cos(a), 0, Math.sin(a));
      const foot = d.clone().multiplyScalar(R * rng.range(0.56, 0.66)).setY(0.04), tip = d.clone().multiplyScalar(-R * 0.1).setY(R * rng.range(0.62, 0.86));
      const m = pole(rng, [foot, foot.clone().lerp(tip, 0.55), tip], R * 0.085, R * 0.065, { sides: 6, colors: p.wood, end: '#8d7a60' });
      const ch = col('#1d1a18');
      logs.push(m.colorBy((q, v) => v.col.clone().lerp(ch, 0.85 * smoothstep(R * 0.55, R * 0.2, Math.hypot(q.x, q.z)))));
    }
    // Ash and embers: a low mound.
    const nz = new Noise(rng.int(1, 1e6)), mound = new PolyMesh(), rows = [];
    [[0.66, 0.0], [0.42, 0.05], [0.2, 0.09]].forEach(([r, h], i) => rows.push(Array.from({ length: 10 }, (_, j) => {
      const a = (j / 10) * TAU, v = new Vert(V(Math.cos(a) * R * r * (1 + nz.noise3(j * 1.7, i, 0) * 0.2), h * R / 0.6 + 0.01 - (i ? 0 : 0.03), Math.sin(a) * R * r * (1 + nz.noise3(j * 1.7, i, 0) * 0.2)));
      v.col = p.lit ? col(i === 0 ? '#2c2724' : '#5a2c18').lerp(col(p.flame), i ? clamp(0.35 + nz.noise3(j * 1.3, i * 2, 4)) : 0) : col(i ? '#6f6a64' : '#3a3632');
      return v;
    })));
    const top = new Vert(V(0, 0.11 * R / 0.6, 0));
    top.col = p.lit ? col(p.core) : col('#827d76');
    for (let i = 0; i < 2; i++) for (let j = 0; j < 10; j++) { const q = (j + 1) % 10; mound.addFace([rows[i][q], rows[i][j], rows[i + 1][j], rows[i + 1][q]]); }
    for (let j = 0; j < 10; j++) mound.addFace([rows[2][(j + 1) % 10], rows[2][j], top]);
    mound.shadeSmooth(180);
    const solid = merge([merge(stones).material({ color: '#ffffff', detail: 'rock', softness: 0.09 }), merge(logs).material({ color: '#ffffff', detail: 'bark' })]);
    if (!p.lit) return merge([solid, mound.material({ color: '#ffffff' })]);
    mound.material({ color: '#ffffff', emissive: '#ff5a1c', emissiveIntensity: 0.32, pulse: { amount: 0.4, speed: 2.1 }, castShadow: false });
    // Flames: nested twisting tongues, pale at the heart.
    const flames = [];
    const tongue = (x, z, r, h, c0, c1, sides) => {
      const m = new PolyMesh(), lv = [[0.0, 0.62], [0.16, 1], [0.38, 0.86], [0.68, 0.4]], ph = rng() * TAU, lean = V(rng.range(-0.16, 0.16), 0, rng.range(-0.16, 0.16)).multiplyScalar(h), rr = [];
      lv.forEach(([t, s], i) => rr.push(Array.from({ length: sides }, (_, j) => {
        const a = ph + (j / sides) * TAU + t * 1.1, q = r * s * (j % 2 ? 0.86 : 1);
        const v = new Vert(V(x + Math.cos(a) * q + lean.x * t * t, 0.05 + h * t, z + Math.sin(a) * q + lean.z * t * t));
        v.col = c0.clone().lerp(c1, clamp(t * 1.25 - 0.05)); v.wind = 0.02 + t * t * 0.09;
        return v;
      })));
      const tip = new Vert(V(x + lean.x * 1.3, 0.05 + h, z + lean.z * 1.3));
      tip.col = c1.clone(); tip.wind = 0.14;
      for (let i = 0; i < 3; i++) for (let j = 0; j < sides; j++) { const k2 = (j + 1) % sides; m.addFace([rr[i][k2], rr[i][j], rr[i + 1][j], rr[i + 1][k2]]); }
      for (let j = 0; j < sides; j++) m.addFace([rr[3][(j + 1) % sides], rr[3][j], tip]);
      return m.shadeSmooth(180);
    };
    const cf = col(p.flame), cc = col(p.core), red = col('#e8571c');
    flames.push(tongue(0, 0, R * 0.34, R * 1.25, cc, cf, 7));
    for (let i = 0; i < 4; i++) { const a = b0 + 0.6 + (i / 4) * TAU; flames.push(tongue(Math.cos(a) * R * 0.26, Math.sin(a) * R * 0.26, R * rng.range(0.15, 0.21), R * rng.range(0.55, 0.95), cf, red, 5)); }
    const fire = merge(flames).material({ color: '#ffffff', emissive: p.flame, emissiveIntensity: 0.8, pulse: { amount: 0.35, speed: 5.5 }, soft: true, rim: 0, wind: 1, detail: 'none', castShadow: false });
    return merge([solid, mound, fire]);
  },
});

defineAsset('camp.leanto', {
  description: 'Lean-to shelter (~3 m wide, 1.9 m high) open towards +Z: forked posts, a ridge pole and rafters under a patched, sagging cloth held by ropes and pegs, with a bedroll on straw inside.',
  radius: 1.9,
  lod: { cards: 1, levels: ['decimate', { kind: 'decimate', ratio: 0.62 }] }, // the cloth is one sheet, not leaf cards
  params: { width: 2.8, height: 1.85, depth: 2.2, cloth: '#c9b68f', patch: '#8f9a78', blanket: '#8c5f4a', wood: TIMBER },
  build(p, rng) {
    const { width: W, height: H, depth: D } = p, colors = p.wood, wood = [], cloth = new PolyMesh(), nz = new Noise(rng.int(1, 1e6));
    const zf = D * 0.36, zb = -D * 0.56, hx = W / 2 - 0.12;
    for (const s of [-1, 1]) {
      const x = s * hx, lean = s * rng.range(-0.02, 0.06);
      wood.push(pole(rng, [V(x, -0.3, zf + 0.05), V(x + lean * 0.5, H * 0.5, zf + 0.02), V(x + lean, H + 0.02, zf)], 0.062, 0.05, { sides: 6, colors, shade: 0.3 }));
      for (const q of [-1, 1]) wood.push(pole(rng, [V(x + lean, H - 0.1, zf), V(x + lean + s * 0.02, H + 0.15, zf + q * 0.1)], 0.042, 0.03, { sides: 5, colors }));
      wood.push(lashing(V(x + lean, H + 0.03, zf), V(1, 0, 0), 0.078, 0.12, ROPE));
    }
    wood.push(pole(rng, [V(-W / 2 - 0.16, H + 0.07, zf), V(0, H + 0.02, zf), V(W / 2 + 0.16, H + 0.06, zf)], 0.052, 0.045, { sides: 6, colors }));
    for (let i = 0; i < 4; i++) { const x = lerp(-hx, hx, i / 3) + rng.range(-0.05, 0.05); wood.push(pole(rng, [V(x, H + 0.12, zf + 0.16), V(x + rng.range(-0.03, 0.03), H * 0.5, (zf + zb) / 2), V(x, -0.12, zb)], 0.034, 0.03, { sides: 5, colors })); }
    // Cloth: a sagging sheet over the rafters, hem fluttering a little; one patch in another colour.
    const nu = 9, nv = 6, grid = [], cc = col(p.cloth), cp = col(p.patch), pu = rng.int(1, nu - 3), pv = rng.int(1, nv - 3);
    for (let j = 0; j <= nv; j++) {
      const v = j / nv, row = [];
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, bay = Math.sin(u * Math.PI * 3) ** 2, x = (u - 0.5) * (W + 0.12) * (1 + 0.02 * Math.sin(v * 5));
        const y = lerp(H + 0.13, 0.06, v) - bay * 0.075 * Math.sin(v * Math.PI) + 0.045 + (v > 0.99 ? (i % 2) * 0.03 : 0) + (v < 0.01 ? -(i % 2) * 0.05 : 0);
        const z = lerp(zf + 0.12, zb - 0.05, v) + (v < 0.01 ? 0.1 : 0);
        const q = new Vert(V(x, y, z));
        const fold = nz.noise3(u * 7, v * 1.2, 0);
        q.col = cc.clone().multiplyScalar(0.94 + fold * 0.22 - bay * 0.1 * Math.sin(v * Math.PI) - v * 0.14);
        q.wind = (v < 0.01 ? 0.025 : 0) + Math.sin(v * Math.PI) * bay * 0.012;
        row.push(q);
      }
      grid.push(row);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const f = cloth.addFace([grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]);
      const on = i >= pu && i < pu + 2 && j >= pv && j < pv + 2;
      if (on && f) f.col = cp.clone().multiplyScalar(0.9 + rng() * 0.15);
    }
    if (cloth.faces[0].normal().y < 0) cloth.flip(true);
    cloth.shadeSmooth(70);
    // Guy ropes and pegs.
    for (const s of [-1, 1]) {
      const a = V(s * hx, H + 0.02, zf), b = V(s * (W / 2 + 0.28), 0.03, zf + 0.95);
      wood.push(pole(rng, [a, b], 0.012, 0.012, { sides: 3, colors: [ROPE, ROPE], caps: [false, false] }), pole(rng, [b.clone().add(V(0, -0.12, -0.02)), b.clone().add(V(0, 0.12, 0.05))], 0.025, 0.03, { sides: 5, colors }));
    }
    // Straw bed and bedroll.
    const straw = new PolyMesh(), sc = col('#b5a366'), n = 10, ringA = [], ringB = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU, k = 1 + nz.noise3(i * 2.1, 0, 7) * 0.18; const c = Math.cos(a), q = Math.sin(a); const A = new Vert(V(c * W * 0.36 * k, 0.0, q * 0.55 * k - 0.05)), B = new Vert(V(c * W * 0.31 * k, 0.085, q * 0.44 * k - 0.05)); A.col = sc.clone().multiplyScalar(0.6); B.col = sc.clone().multiplyScalar(0.9 + (i % 2) * 0.16); ringA.push(A); ringB.push(B); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; straw.addFace([ringA[j], ringA[i], ringB[i], ringB[j]]); }
    straw.addFace([...ringB].reverse());
    straw.shadeSmooth(40);
    const bk = col(p.blanket), roll = pole(rng, [V(-0.42, 0.21, -0.12), V(0, 0.2, -0.1), V(0.42, 0.21, -0.12)], 0.135, 0.135, { sides: 9, colors: [bk.clone().multiplyScalar(0.8), bk.clone().multiplyScalar(1.15)], end: bk.clone().lerp(col('#e2cfae'), 0.45) }).rotateY(rng.range(-0.3, 0.3));
    const straps = [-0.24, 0.24].map((x) => lashing(V(x, 0.205, -0.11), V(1, 0, 0), 0.145, 0.05, '#5d4a3a'));
    return merge([
      merge(wood).material(WOOD), cloth.material({ color: '#ffffff', side: 'double', detail: 'fabric', soft: true, translucency: 0.45, wind: 1 }),
      merge([straw, roll, ...straps]).material({ color: '#ffffff', detail: 'fabric' }),
    ]);
  },
});

/** Split firewood billet along +X: a wedge of a round log, bark outside, pale split faces.
 * level 1, 2: fewer sides, plain ends. */
function billet(rng, L, r, wood, bark, round = false, level = 0) {
  const m = new PolyMesh(), sides = round ? [7, 5, 3][level] : [4, 3, 2][level], span = round ? TAU : rng.range(1.5, 2.3), a0 = Math.PI / 2 - span / 2;
  const cb = bark.map((c) => col(c)), cw = wood.map((c) => col(c));
  const ends = [-0.5, 0.5].map((s) => {
    const x = s * L + rng.range(-0.02, 0.02), ring = [];
    for (let i = 0; i < sides; i++) { const a = a0 + (round ? i / sides : i / (sides - 1)) * span; const v = V(x, Math.sin(a) * r * rng.range(0.93, 1.06), Math.cos(a) * r * rng.range(0.93, 1.06)); ring.push(v); }
    return { ring, core: V(x, round ? 0 : rng.range(-0.02, 0.02), 0) };
  });
  const vert = (q, c) => { const v = new Vert(q.clone()); v.col = c; return v; };
  const [A, B] = ends, n = round ? sides : sides - 1, tone = rng.range(0, 1);
  for (let i = 0; i < n; i++) { const j = (i + 1) % sides, c = cb[0].clone().lerp(cb[1], clamp(0.35 + rng.range(-0.3, 0.5))); m.addFace([vert(A.ring[i], c), vert(A.ring[j], c), vert(B.ring[j], c), vert(B.ring[i], c)]); }
  const face = cw[1].clone().lerp(cw[0], tone);
  if (!round) for (const i of [0, sides - 1]) { const c = face.clone().multiplyScalar(rng.range(0.82, 1)); m.addFace([vert(A.ring[i], c), vert(A.core, c), vert(B.core, c), vert(B.ring[i], c)]); }
  for (const e of ends) {
    if (level) { const c = cw[0].clone().lerp(cw[2], 0.25); m.addFace([...e.ring, ...(round ? [] : [e.core])].map((q) => vert(q, c))); continue; }
    const c = cw[0].clone().multiplyScalar(rng.range(0.92, 1.06)), h = cw[2].clone();
    for (let i = 0; i < n; i++) m.addFace([vert(e.ring[i], c), vert(e.ring[(i + 1) % sides], c), vert(e.core, h)]);
  }
  const mid = V(0, round ? 0 : r * 0.45, 0);
  for (const f of m.faces) { if (f.normal().dot(f.center().sub(mid)) < 0) f.v.reverse(); f.smooth = false; }
  return m;
}

function firewood(p, rng, level = 0) {
  const parts = [], W = p.width, r = 0.115, rows = Math.max(1, Math.round((p.height - 0.05) / 0.145));
  const skip = [rng.int(0, 2), rng.int(0, 2)]; // the top row does not reach the stakes
  for (let j = 0; j < rows; j++) {
    const n = Math.floor((W - 0.06) / 0.215) - (j % 2);
    for (let i = 0; i < n; i++) {
      if (j === rows - 1 && (i < skip[0] || i >= n - skip[1])) continue;
      const x = (i - (n - 1) / 2) * 0.215 + rng.range(-0.015, 0.015), y = 0.1 + j * 0.145;
      const round = rng.chance(0.28), up = j === rows - 1 || rng.chance(0.5);
      parts.push(billet(makeRng(rng.int(1, 1e9)), p.length * rng.range(0.92, 1.08), r * rng.range(0.92, 1.1) * (round ? 0.86 : 1.12), p.wood, p.bark, round, level)
        .rotateX(up ? rng.range(-0.3, 0.3) : Math.PI + rng.range(-0.3, 0.3)).rotateY(Math.PI / 2 + rng.range(-0.05, 0.05)).translate(x, y + (round ? 0 : up ? -0.04 : 0.05), rng.range(-0.03, 0.03)));
    }
  }
  for (const s of [-1, 1]) parts.push(pole(makeRng(rng.int(1, 1e9)), [V(s * (W / 2 + 0.01), -0.2, 0), V(s * (W / 2 + 0.06), p.height + 0.14, rng.range(-0.04, 0.04))], 0.04, 0.032, { sides: level ? 4 : 6, colors: p.bark, end: p.wood[0], shade: 0.3 }));
  for (let i = rng.int(1, 2); i > 0; i--) parts.push(billet(makeRng(rng.int(1, 1e9)), p.length, r, p.wood, p.bark, false, level).rotateX(rng.range(-0.4, 0.4)).rotateY(rng() * TAU).translate(rng.range(-0.5, 0.5) * W, 0.015, p.length * rng.range(0.85, 1.05)));
  return merge(parts).material(WOOD);
}

defineAsset('camp.firewood', {
  description: 'Stack of split firewood (~1.4 m wide, 0.75 m high) held by two stakes, bark up on the top row, a few billets fallen in front.',
  radius: 0.85,
  // Rebuilt from the same seed with simpler billets: collapsing edges would mangle the stack.
  lod: { levels: [1, 2].map((level) => (poly, p, _, ctx) => firewood(p, makeRng(`camp.firewood:${ctx.seed}`), level)) },
  params: { width: 1.4, height: 0.75, length: 0.5, bark: ['#574c40', '#9c8b74'], wood: ['#e6d5b0', '#cdb68c', '#a98c62'] },
  build: (p, rng) => firewood(p, rng),
});

// ------------------------------------------------------------------ markers

defineAsset('marker.cairn', {
  description: 'Wayside cairn (~1.1 m): flat stones balanced in a tapering stack on a rough base, with a weathered cloth strip on a twig that moves in the wind.',
  radius: 0.5,
  lod: { cards: 1 },
  params: { height: 1.1, ribbon: '#b5654a', base: '#6f6a60', top: '#bfb8a8', lichen: '#8f9a62', lichenAmount: 0.3 },
  build(p, rng) {
    const parts = [], paint = { base: p.base, top: p.top, tint: p.lichen, tintAmount: p.lichenAmount };
    let y = -0.04, r = p.height * 0.36, x = 0, z = 0, i = 0;
    while (y < p.height * 0.9 && i < 8) {
      const h = r * rng.range(0.62, 1.05);
      const b = boulderField(rng, { half: [r, h / 2, r * rng.range(0.78, 0.95)], lobes: 1, cuts: 7, flat: 0.95, bevel: 0.1, rough: 0.04, lean: 0.06, depth: [0.66, 0.88], bury: 0.5 });
      const f = (X, Y, Z) => b.field(X, Y, Z);
      const m = bakeRock(f, { bounds: [[-r * 1.4, -h, -r * 1.4], [r * 1.4, h, r * 1.4]], voxel: r / 6, tris: Math.round(lerp(92, 50, i / 6)), crease: 55, paint: { ...paint, seed: rng.int(1, 1e6), size: r, height: h, ground: false, tintMinY: -2, drift: rng.range(-1.4, 1.4) } });
      const bb = m.bounds();
      parts.push(m.translate(x, y - bb.min.y - h * 0.06, z));
      y += (bb.max.y - bb.min.y) * 0.9;
      x += rng.range(-0.2, 0.2) * r; z += rng.range(-0.2, 0.2) * r;
      r *= rng.range(0.62, 0.92);
      i++;
    }
    for (let k = rng.int(3, 4); k > 0; k--) { const a = rng() * TAU; parts.push(pebble(rng, rng.range(0.08, 0.13), { tris: 26, cells: 4, paint }).translate(Math.cos(a) * p.height * 0.42, 0, Math.sin(a) * p.height * 0.42)); }
    const m = merge(parts);
    const side = rng() * TAU, tip = V(x + Math.cos(side) * 0.16, y + 0.24, z + Math.sin(side) * 0.16);
    const twig = pole(rng, [V(x, y - 0.12, z), V(x + 0.02, y + 0.08, z), tip], 0.016, 0.01, { sides: 5, colors: TIMBER }).material(WOOD);
    const rib = new PolyMesh(), c = col(p.ribbon), rowsR = [];
    for (let k = 0; k <= 4; k++) { const t = k / 4, w = 0.035 * (1 + (k % 2) * 0.12); const o = tip.clone().add(V(0.32 * t, -0.03 - 0.12 * t * t, 0.03 * Math.sin(t * 5))); rowsR.push([1, -1].map((s) => { const v = new Vert(o.clone().add(V(0, s * w, 0))); v.col = c.clone().multiplyScalar(0.85 + 0.25 * ((k + (s > 0 ? 1 : 0)) % 2)); v.wind = t * 0.1; return v; })); }
    for (let k = 0; k < 4; k++) rib.addFace([rowsR[k][0], rowsR[k][1], rowsR[k + 1][1], rowsR[k + 1][0]]);
    rib.shadeSmooth(180).material({ color: '#ffffff', side: 'double', detail: 'fabric', soft: true, wind: 1, castShadow: false });
    return merge([m, twig, rib]);
  },
});

defineAsset('stone.stepping', {
  description: 'Row of stepping stones along X (~4 m): five flat-topped stones with dark wet flanks, reaching 0.5 m below y = 0 so they stand in shallow water; tops lie ~0.18 m above it.',
  radius: 2,
  params: { length: 4, count: 5, size: 0.42, top: '#b9b2a2', base: '#6f6a60', wet: '#4f4e48', lichen: '#87965a', lichenAmount: 0.3 },
  build(p, rng) {
    const parts = [], n = Math.max(2, Math.round(p.count)), wet = col(p.wet), sway = rng.sign() * p.size * 0.3;
    for (let i = 0; i < n; i++) {
      const r = p.size * rng.range(0.82, 1.12), nz = new Noise(rng.int(1, 1e6)), sides = 6, a0 = rng() * TAU, h = rng.range(0.15, 0.21);
      const P = Array.from({ length: sides }, (_, k) => { const a = a0 + ((k + rng.range(-0.2, 0.2)) / sides) * TAU; return [Math.cos(a), Math.sin(a), r * rng.range(0.8, 0.97)]; });
      const tilt = [rng.range(-0.04, 0.04), rng.range(-0.04, 0.04)];
      const field = (x, y, z) => {
        const w = nz.noise3(x * 2.4, y * 2.4, z * 2.4) * 0.05;
        let d = y - h + x * tilt[0] + z * tilt[1] + w * 0.25;
        for (const q of P) d = smax(d, (x * q[0] + z * q[1] - q[2]) * 0.94 + y * 0.28 + w, 0.09);
        return d;
      };
      const R = r * 1.5;
      const m = bakeRock(field, { bounds: [[-R, -0.5, -R], [R, h + 0.12, R]], voxel: r / 6.5, tris: 92, paint: { seed: rng.int(1, 1e6), base: p.base, top: p.top, size: 0.35, height: h, tint: p.lichen, tintAmount: p.lichenAmount, tintMinY: 0.7, ground: false, drift: rng.range(-1, 1) } });
      m.colorBy((q, v) => v.col.clone().lerp(wet, 0.8 * smoothstep(0.1, 0.03, q.y)));
      parts.push(m.translate(((i + 0.5) / n - 0.5) * p.length, 0, sway * (i % 2 ? 1 : -1) * rng.range(0.4, 1)));
    }
    return merge(parts);
  },
});
