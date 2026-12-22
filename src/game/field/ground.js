// The ground of the game: terrain, water and props of the map (src/explore/ground.js) plus the solid boxes and the
// walkable decks of data/places.js, for walkers, wild creatures and the camera. No three.js, no DOM.
//
//   heightAt(x, z)  waterAt(x, z)  inBounds(x, z, margin)  normalAt(x, z, out)
//   props.resolve(x, z, out)             pushes a walker out of walls, trunks and deep water (physics.js: stepWalk)
//   push(x, z, out, depth)               the same with another wading depth
//   sight(ax, ay, az, bx, by, bz, thin = true) -> 0..1  share of the way from a to b that is free of ground, houses, big
//                                       rocks, roofs one can stand under; and of posts, unless thin is false
//   trunk(ax, az, bx, bz) -> 0..1       the same for tree trunks and posts near the far end: they fill the picture there
//   depthAt(x, z)  isOpen(x, z, depth, slope)  surfaceAt(x, z)
import { assetInfo } from '../../assets/registry.js';
import { PropGrid, WALKER_RADIUS } from '../../explore/collision.js';
import { groundOf } from '../../explore/ground.js';
import { propCircles, solidTriangles } from '../../explore/props.js';
import { BRIDGE, BUILDINGS, COLLIDERS, COURT, DECKS, HALL, OLD_LANE, PAVILIONS, PLAYABLE, ROAD, SQUARE, STEPS, TEA_ROAD, lineDistance } from '../data/places.js';

/** Deepest water people wade through (m). */
export const WADE = 0.55;
/** Placed models that do not stop a walker: walked over or through, or solid already as a box of COLLIDERS. */
const PASS = new Set(['house', 'temple', 'hallFront', 'stand', 'bridge', 'roadBridge', 'step', 'arena', 'tealeaf', 'drying']);
const BIG = 0.75; // circles at least this wide block the view (m); thin trunks do not
const RAMP = 1.2; // a deck meets the ground around its ends over this length (m)
const LENS = 0.28; // room a tree must leave around the lens (m)
const LIMBS = 1.3; // the lens is this far above a walker's body: limbs from 1.65 to 3.25 m (m)
const LOW = { 'tree.blossom': 3.4 }; // crowns that hang down to the lens: radius at that height (m)
const THIN = { 'town.fence': 1.5, 'village.washing': 2.6 }; // too thin for the cells of a route (route.js): half length along x (m)
const RAIL = 0.12; // half thickness of the railings along a deck

const solid = (i) => !(i.name.startsWith('town.') && PASS.has(i.name.slice(5)));
const _p = { x: 0, z: 0 };

export function createGround(map, { colliders = COLLIDERS, decks = DECKS, reach = PLAYABLE } = {}) {
  const instances = (map.scatterer?.instances ?? []).filter(solid);
  const seen = only(map, instances);
  const base = groundOf(seen), { props } = base, land = base.heightAt;

  const spans = decks.map((d) => ({ ...d, cos: Math.cos(d.rotation), sin: Math.sin(d.rotation), half: d.length / 2 }));
  /** Height of the deck over (x, z), or -Infinity. */
  const deckAt = (x, z) => {
    for (let i = 0; i < spans.length; i++) {
      const d = spans[i], dx = x - d.x, dz = z - d.z, u = dx * d.cos - dz * d.sin, v = Math.abs(dx * d.sin + dz * d.cos);
      if (Math.abs(u) > d.w / 2 || v > d.half + RAMP) continue;
      if (v > d.half) { const k = (v - d.half) / RAMP; return d.y + (land(x, z) - d.y) * k; }
      const t = v / d.half;
      return d.y + d.rise * (1 - t * t);
    }
    return -Infinity;
  };
  const heightAt = (x, z) => { const h = land(x, z), d = deckAt(x, z); return d > h ? d : h; };
  const waterAt = (x, z) => { const w = base.waterAt(x, z); return w === -Infinity || deckAt(x, z) > w ? -Infinity : w; };
  const depthAt = (x, z) => { const w = waterAt(x, z); return w === -Infinity ? 0 : w - land(x, z); };

  // Boxes: houses, then the railings of the decks (rail: they do not block the view).
  const boxes = colliders.map((c) => box(c, land(c.x, c.z) + heightOf(c)));
  for (const d of spans) for (const side of [-1, 1]) {
    const u = side * (d.w / 2 - RAIL);
    boxes.push(box({ x: d.x + u * d.cos, z: d.z - u * d.sin, hw: RAIL, hd: d.half, rotation: d.rotation }, -Infinity));
  }

  /** Out of the boxes; round corners. */
  const unbox = (x, z, out) => {
    let moved = false;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i], dx = x - b.x, dz = z - b.z;
      if (dx * dx + dz * dz > b.reach) continue;
      const u = dx * b.cos - dz * b.sin, v = dx * b.sin + dz * b.cos;
      let cu = u < -b.hw ? -b.hw : u > b.hw ? b.hw : u, cv = v < -b.hd ? -b.hd : v > b.hd ? b.hd : v;
      let nu = u - cu, nv = v - cv, d = Math.sqrt(nu * nu + nv * nv);
      if (d >= WALKER_RADIUS - 1e-6) continue;
      if (d < 1e-6) { // the centre is inside: out through the nearest face
        if (b.hw - Math.abs(u) < b.hd - Math.abs(v)) { nu = u < 0 ? -1 : 1; nv = 0; cu = nu * b.hw; } else { nv = v < 0 ? -1 : 1; nu = 0; cv = nv * b.hd; }
        d = 1;
      }
      cu += (nu / d) * WALKER_RADIUS; cv += (nv / d) * WALKER_RADIUS;
      x = b.x + cu * b.cos + cv * b.sin;
      z = b.z - cu * b.sin + cv * b.cos;
      moved = true;
    }
    out.x = x; out.z = z;
    return moved;
  };

  /** Back to where the water is at most `depth` deep: up the slope of the bed. */
  const unwater = (x, z, out, depth) => {
    let moved = false;
    for (let i = 0; i < 5; i++) {
      const d = depthAt(x, z) - depth;
      if (d <= 0) break;
      const gx = land(x + 0.6, z) - land(x - 0.6, z), gz = land(x, z + 0.6) - land(x, z - 0.6), g = Math.sqrt(gx * gx + gz * gz);
      if (g < 0.01) break;
      const k = Math.min(1, (d * 1.2) / g + 0.02) / g;
      x += gx * k; z += gz * k;
      moved = true;
    }
    out.x = x; out.z = z;
    return moved;
  };

  const push = (x, z, out, depth = WADE) => {
    let moved = false;
    for (let pass = 0; pass < 4; pass++) {
      let hit = props.resolve(x, z, out);
      hit = unbox(out.x, out.z, out) || hit;
      hit = unwater(out.x, out.z, out, depth) || hit;
      if (!hit) break;
      moved = true;
      x = out.x; z = out.z;
    }
    return moved;
  };

  const line = (x, z, along, rotation, u = 0) => { const c = Math.cos(rotation), s = Math.sin(rotation); return [x + u * c - along * s, z - u * s - along * c, x + u * c + along * s, z - u * s + along * c]; };
  const rails = instances.filter((i) => THIN[i.name]).map((i) => line(i.x, i.z, THIN[i.name] * (i.scale ?? 1), (i.rotation ?? 0) + Math.PI / 2))
    .concat(spans.flatMap((d) => [-1, 1].map((side) => line(d.x, d.z, d.half, d.rotation, side * (d.w / 2 - RAIL)))));

  const rocks = viewBlockers(seen, instances, land), { roofs, posts } = shelters(map.scatterer?.instances ?? [], land);

  /** Entry of the segment into a box that hangs in the air (low .. top), or 1. */
  const slabHit = (b, ax, ay, az, dx, dy, dz) => {
    const px = ax - b.x, pz = az - b.z;
    let t0 = 0, t1 = 1;
    for (let k = 0; k < 3; k++) {
      const o = k === 0 ? px * b.cos - pz * b.sin : k === 1 ? px * b.sin + pz * b.cos : ay - (b.low + b.top) / 2, d = k === 0 ? dx * b.cos - dz * b.sin : k === 1 ? dx * b.sin + dz * b.cos : dy;
      const h = k === 0 ? b.hw : k === 1 ? b.hd : (b.top - b.low) / 2;
      if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) return 1; continue; }
      const p = (-h - o) / d, q = (h - o) / d;
      t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
      if (t0 > t1) return 1;
    }
    return t0;
  };

  /** Entry of the segment a + t d into the box, or 1. */
  const boxHit = (b, ax, ay, az, dx, dy, dz) => {
    const px = ax - b.x, pz = az - b.z;
    const ou = px * b.cos - pz * b.sin, ov = px * b.sin + pz * b.cos, du = dx * b.cos - dz * b.sin, dv = dx * b.sin + dz * b.cos;
    let t0 = 0, t1 = 1;
    for (let k = 0; k < 2; k++) {
      const o = k ? ov : ou, d = k ? dv : du, h = (k ? b.hd : b.hw) + 0.08;
      if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) return 1; continue; }
      const p = (-h - o) / d, q = (h - o) / d;
      t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
      if (t0 > t1) return 1;
    }
    return ay + dy * t0 < b.top || ay + dy * t1 < b.top ? t0 : 1;
  };

  const sight = (ax, ay, az, bx, by, bz, thin = true) => {
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-6) return 1;
    let best = 1;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.top === -Infinity) continue;
      const mx = ax - b.x, mz = az - b.z, r = Math.sqrt(b.reach) + len;
      if (mx * mx + mz * mz < r * r) best = Math.min(best, boxHit(b, ax, ay, az, dx, dy, dz));
    }
    for (const list of thin ? [roofs, posts] : [roofs]) for (let i = 0; i < list.length; i++) {
      const b = list[i], mx = ax - b.x, mz = az - b.z, r = b.wide + len;
      if (mx * mx + mz * mz < r * r) best = Math.min(best, slabHit(b, ax, ay, az, dx, dy, dz));
    }
    const flat = dx * dx + dz * dz;
    if (flat > 1e-6) for (let i = 0; i < rocks.length; i += 4) {
      const px = ax - rocks[i], pz = az - rocks[i + 1], r = rocks[i + 2];
      if (px > len + r || px < -len - r || pz > len + r || pz < -len - r) continue;
      const b = px * dx + pz * dz, c = px * px + pz * pz - r * r, q = b * b - flat * c;
      if (q <= 0 || c < 0) continue;
      const t = (-b - Math.sqrt(q)) / flat;
      if (t > 0 && t < best && ay + dy * t < rocks[i + 3]) best = t;
    }
    // Ground: steps of 0.4 m (longer for far looks), then refined.
    const n = Math.min(120, Math.ceil((len * best) / 0.4));
    let free = 0;
    for (let i = 1; i <= n; i++) {
      const t = (i / n) * best;
      if (ay + dy * t > heightAt(ax + dx * t, az + dz * t) + 0.05) { free = t; continue; }
      let a = free, b = t;
      for (let k = 0; k < 6; k++) { const m = (a + b) / 2; if (ay + dy * m > heightAt(ax + dx * m, az + dz * m) + 0.05) a = m; else b = m; }
      return a;
    }
    return best;
  };

  // Near the hero only trunks hide him; further out also limbs at the height of the lens.
  const pillars = posts.flatMap((b) => [b.x, b.z, b.hw]);
  const trees = instances.filter((i) => i.name.startsWith('tree.'));
  const stems = new PropGrid(trees.flatMap((i) => { const r = (i.params?.trunk ?? assetInfo(i.name).params.trunk ?? 0) * (i.scale ?? 1); return r > 0.1 ? [i.x, i.z, r * 1.1] : []; }).concat(pillars), base.size, { body: LENS });
  const limbs = new PropGrid(wide(propCircles(only(map, trees.map((i) => ({ ...i, y: i.y - LIMBS })))), 0.11).concat(pillars), base.size, { body: LENS });
  const crowns = new PropGrid(trees.flatMap((i) => (LOW[i.name] ? [i.x, i.z, LOW[i.name] * (i.scale ?? 1)] : [])), base.size, { body: LENS });
  const trunk = (ax, az, bx, bz) => {
    const dx = bx - ax, dz = bz - az, len = Math.sqrt(dx * dx + dz * dz);
    if (len > 1.7 && !within(crowns, ax + (dx / len) * 1.5, az + (dz / len) * 1.5)) for (let d = 1.7; d < len; d += 0.25) if (within(crowns, ax + (dx / len) * d, az + (dz / len) * d)) return Math.min(trunks(ax, az, dx, dz, len), d / len);
    return trunks(ax, az, dx, dz, len);
  };
  const trunks = (ax, az, dx, dz, len) => {
    for (let d = 0.5; d < len + LENS; d += 0.25) if (within(d < 1.7 ? stems : limbs, ax + (dx / len) * d, az + (dz / len) * d)) return Math.min(1, d / len);
    return 1;
  };

  const normalAt = (x, z, out = { x: 0, y: 1, z: 0 }, e = 0.5) => {
    const nx = heightAt(x - e, z) - heightAt(x + e, z), nz = heightAt(x, z - e) - heightAt(x, z + e), ny = 2 * e, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    out.x = nx / l; out.y = ny / l; out.z = nz / l;
    return out;
  };

  /** Room to stand: nothing solid, water at most `depth` m, ground no steeper than `slope` (tangent). */
  const isOpen = (x, z, depth = 0.08, slope = 0.7) => {
    if (!base.inBounds(x, z, base.size / 2 - reach + 1) || push(x, z, _p, depth)) return false;
    return Math.max(Math.abs(land(x + 0.8, z) - land(x - 0.8, z)), Math.abs(land(x, z + 0.8) - land(x, z - 0.8))) < slope * 1.6;
  };

  return {
    rails, // thin things one cannot cross, easily overlooked: [ax, az, bx, bz]
    ...base, heightAt, waterAt, depthAt, normalAt, push, sight, trunk, isOpen, surfaceAt, land,
    margin: Math.max(2, base.size / 2 - reach),
    props: { count: props.count, resolve: (x, z, out) => push(x, z, out, WADE) },
  };
}

const box = ({ x, z, hw, hd, rotation }, top) => ({ x, z, hw, hd, top, cos: Math.cos(rotation), sin: Math.sin(rotation), reach: (Math.hypot(hw, hd) + WALKER_RADIUS) ** 2 });

/** Roofs that hang over open floors, and the posts they stand on (assets: town.pavilion, town.hallRoof): boxes { x, z, hw, hd, low, top, wide }. */
function shelters(instances, land) {
  const roofs = [], posts = [];
  for (const i of instances) {
    const of = SHELTERS[i.name];
    if (!of) continue;
    const y = i.y ?? land(i.x, i.z), c = Math.cos(i.rotation ?? 0), s = Math.sin(i.rotation ?? 0);
    const put = (list, u, v, hw, hd, low, top) => list.push({ x: i.x + u * c + v * s, z: i.z - u * s + v * c, hw, hd, low: y + low, top: y + top, wide: Math.hypot(hw, hd), cos: c, sin: s });
    for (const r of of.roofs) put(roofs, ...r);
    for (const [u, v, r, h] of of.posts) put(posts, u, v, r, r, 0, h);
  }
  return { roofs, posts };
}
const SHELTERS = { // [along x, along z, half width, half depth, from, to] and [along x, along z, radius, height]
  'town.pavilion': { roofs: [[0, 0, 3, 3, 2.55, 3.4], [0, 0, 1.7, 1.7, 3.4, 4.4]], posts: [-1.9, 1.9].flatMap((x) => [-1.9, 1.9].map((z) => [x, z, 0.16, 2.9])) },
  'town.hallRoof': { roofs: [-1, 1].flatMap((s) => [[0, s * 8.3, 15.5, 1.6, 7.7, 8.7], [0, s * 11.1, 15.5, 1.4, 6.3, 7.8]]), posts: [-1, 1].flatMap((s) => Array.from({ length: 6 }, (_, i) => [-14.4 + i * 5.76, s * 11.3]).flatMap(([x, z]) => [[x, z, 0.2, 6.5], [x, z, 0.36, 1.75]])) },
};

/** Height of a collider: houses by their floors, the granary, the stands. */
function heightOf(c) {
  if (c.h) return c.h;
  const b = BUILDINGS.find((o) => o.x === c.x && o.z === c.z);
  return b ? b.floors * 3.2 + 1.5 : c.x === HALL.front.x && c.z === HALL.front.z ? 7 : 2.6;
}

/** Wide props that hide the hero from the camera: x, z, radius, top height, ... */
function viewBlockers(map, instances, land) {
  const tops = new Map(), big = [];
  for (const i of instances) {
    const s = i.scale ?? 1, key = `${i.name}|${JSON.stringify(i.params ?? null)}`;
    if (i.name.startsWith('tree.') || i.name.startsWith('bush.') || i.name.startsWith('bamboo')) continue;
    if (!tops.has(key)) {
      let top = 0, wide = 0;
      const tris = solidTriangles(i.name, { seed: i.variant, ...i.params });
      for (let k = 0; k < tris.length; k += 3) { top = Math.max(top, tris[k + 1]); wide = Math.max(wide, Math.abs(tris[k]), Math.abs(tris[k + 2])); }
      tops.set(key, [top, wide]);
    }
    const [top, wide] = tops.get(key);
    if (top * s > 1.2 && wide * s > BIG) big.push({ inst: i, top: (i.y ?? land(i.x, i.z)) + top * s, wide: wide * s * 1.5 });
  }
  if (!big.length) return new Float32Array(0);
  const circles = propCircles(only(map, big.map((b) => b.inst))), out = [];
  for (let k = 0; k < circles.length; k += 3) {
    const x = circles[k], z = circles[k + 1], r = circles[k + 2];
    if (r < BIG) continue;
    let top = -Infinity;
    for (const b of big) if (Math.abs(b.inst.x - x) < b.wide && Math.abs(b.inst.z - z) < b.wide) top = Math.max(top, b.top);
    out.push(x, z, r + 0.1, top);
  }
  return Float32Array.from(out);
}

/** The map with these instances only, for src/explore/props.js. */
const only = (map, instances) => Object.create(map, { scatterer: { value: { instances, batches: map.scatterer?.batches } } });

const wide = (circles, least) => circles.filter((_, i) => circles[i - (i % 3) + 2] > least);

function within({ circles, start, items, cell, half, n }, x, z) {
  const i = Math.floor((x + half) / cell), j = Math.floor((z + half) / cell);
  if (i < 0 || j < 0 || i >= n || j >= n) return false;
  for (let a = start[j * n + i]; a < start[j * n + i + 1]; a++) {
    const c = items[a], ex = x - circles[c], ez = z - circles[c + 1];
    if (ex * ex + ez * ez < circles[c + 2] * circles[c + 2]) return true;
  }
  return false;
}

/** What feet sound like here: 'stone' | 'wood' | 'grass'. */
export function surfaceAt(x, z) {
  for (const p of PAVILIONS) if (Math.abs(x - p.x) < 2.6 && Math.abs(z - p.z) < 2.6) return 'wood';
  if (inside(SQUARE, x, z) || inside(COURT, x, z) || Math.hypot(x - HALL.arena.x, z - HALL.arena.z) < HALL.arena.radius + 2 || Math.hypot(x - BRIDGE.x, z - BRIDGE.z) < BRIDGE.length / 2) return 'stone';
  return lineDistance(ROAD, x, z) < 3.2 || lineDistance(STEPS, x, z) < 1.4 || lineDistance(OLD_LANE, x, z) < 1.7 || lineDistance(TEA_ROAD, x, z) < 1.9 ? 'stone' : 'grass';
}
const inside = (r, x, z) => Math.abs(x - r.x) < r.w / 2 && Math.abs(z - r.z) < r.d / 2;
