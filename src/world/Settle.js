// Settlement recipes: hamlet() and farm() put the village kit (src/assets/village.js) on the terrain as it is.
//
// First the layout is worked out on the finished terrain (sites on ground that is dry, not too steep and free),
// then the ground is worked (levelled pads, a lane, worn paths from door to door), then everything is placed.
// Call them after sculpting and water, before the vegetation: the houses, yards and lanes are entered in the
// occupancy grid, so trees and bushes scattered later keep clear of them.
import { Quaternion, Vector3 } from 'three';
import { TAU, clamp, lerp, rng } from '../modeler/math.js';
import { hasAsset } from '../assets/index.js';
import { houseAnchors } from '../assets/village-house.js';

/** Local (lx, lz) of a frame { x, z, rotation } (+Z = its front) in world coordinates. */
export function toWorld({ x, z, rotation }, lx, lz) {
  const c = Math.cos(rotation), s = Math.sin(rotation);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
}
const heading = (dx, dz) => Math.atan2(dx, dz); // rotation whose +Z points along (dx, dz)

/** Height range of the ground under a disc. */
function relief(t, x, z, r) {
  let lo = Infinity, hi = -Infinity, sum = 0, n = 0;
  for (const k of [0, 0.55, 1]) for (let i = 0; i < (k ? 10 : 1); i++) {
    const h = t.heightAt(x + Math.cos((i / 10) * TAU) * r * k, z + Math.sin((i / 10) * TAU) * r * k);
    lo = Math.min(lo, h); hi = Math.max(hi, h); sum += h; n++;
  }
  return { lo, hi, mean: sum / n, range: hi - lo };
}

/** Can people build here: on the map, dry, not too steep, not on top of something. */
function buildable(map, x, z, r, { drop = 3, water = 2.5 } = {}) {
  const t = map.terrain;
  if (!t.inBounds(x, z, r + 2) || relief(t, x, z, r).range > drop || map.waterDistanceAt(x, z) < r + water) return false;
  return map.scatterer.isFree(x, z, r * 0.85);
}

const near = (list, x, z, r) => list.some((o) => Math.hypot(o.x - x, o.z - z) < r + o.r);

function distToLine(line, x, z) {
  let best = Infinity, at = null;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], dx = bx - ax, dz = bz - az;
    const k = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9)), px = ax + dx * k, pz = az + dz * k, d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; at = [px, pz]; }
  }
  return { d: best, at };
}

// Discs [x, z, radius] in the frame of an asset where no plant may stand.
const CLEARING = {
  'village.cottage': [[-1.9, 0, 2.7], [1.9, 0, 2.7], [0, 2, 1.8]], 'village.barn': [[-2.2, 0, 3.4], [2.2, 0, 3.4]], 'village.windmill': [[0, 0, 2.7]],
  'village.well': [[0, 0, 1.1]], 'village.stall': [[-0.7, 0.2, 1.1], [0.7, 0.2, 1.1]], 'village.bed': [[-0.65, 0, 0.8], [0.65, 0, 0.8]],
  'village.haystack': [[0, 0, 1.3]], 'village.hives': [[0, 0, 0.9]], 'village.goods': [[0, 0.1, 0.8]], 'village.cart': [[0, 0, 0.9]],
  'bridge.jetty': [[0, -2.4, 1.1], [0, -1, 1.1], [0, 0.4, 1.1], [0, 1.8, 1.1], [1.6, 0.4, 1.3], [1.6, 2.2, 1.3]],
};

// Low things lean with the ground (Scatter `align`), so none of their corners floats.
const LEAN = { 'village.goods': 0.5, 'village.cart': 0.9, 'village.bench': 0.9, 'village.bed': 0.9, 'village.hives': 0.7, 'village.haystack': 0.8, 'village.stall': 0.6, 'camp.fire': 1, 'camp.firewood': 0.9 };

/** Places things and keeps the scatter clear of them. */
class Yard {
  constructor(map, seed) { this.map = map; this.rng = rng(`settle:${map.terrain.seed}:${seed}`); this.n = 0; }

  put(name, x, z, rotation, { scale = 1, params = null, y = null, collide = true, sink = 0.02, align = LEAN[name] ?? 0, smoke, seed } = {}) {
    const inst = this.map.place(name, { x, z, y, rotation, scale, params, collide, sink, align, seed: seed ?? 1 + ((this.n++) % 5), tint: 1 + (this.rng() - 0.5) * 0.12 });
    inst.settle = true;
    const own = CLEARING[name];
    if (own) {
      const f = { x, z, rotation };
      for (const [lx, lz, rad] of own) this.clear(...toWorld(f, lx * scale, lz * scale), rad * scale);
      if (!name.startsWith('bridge')) for (const [lx, lz, rad] of own) { const [px, pz] = toWorld(f, lx, lz); this.map.terrain.paint('grass', { x: px, z: pz, radius: rad + 0.5, falloff: 0.6 }, -1); }
    }
    if (smoke !== undefined) inst.smoke = smoke;
    return inst;
  }

  /** Something in the frame of a house or yard. */
  in(f, name, lx, lz, turn = 0, o = {}) {
    const [x, z] = toWorld(f, lx, lz);
    return this.put(name, x, z, f.rotation + turn, o);
  }

  /** Bays of fence, wall or crops from a to b (world XZ) that follow the ground. */
  run(name, a, b, { params = {}, bay = 3, skip = () => false, sink = 0.03, end = false, collide = true, seeds = 4 } = {}) {
    const t = this.map.terrain, d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(d / bay)), out = [];
    for (let i = 0; i < n; i++) {
      if (skip(i, n)) continue;
      const p = [0, 1].map((k) => [lerp(a[0], b[0], (i + k) / n), lerp(a[1], b[1], (i + k) / n)]), h = p.map((q) => t.heightAt(q[0], q[1]));
      const x = (p[0][0] + p[1][0]) / 2, z = (p[0][1] + p[1][1]) / 2, rot = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      const last = end && (i === n - 1 || skip(i + 1, n)) ? { end: 1 } : null;
      const inst = this.put(name, x, z, rot, { y: (h[0] + h[1]) / 2, sink, collide, seed: 1 + ((this.n++) % seeds), params: { ...params, length: Math.round((d / n) * 50) / 50, ...last } });
      inst.quaternion.multiply(_tilt.setFromAxisAngle(_z, Math.atan2(h[1] - h[0], d / n)));
      out.push(inst);
    }
    return out;
  }

  /** Keep later scattering off a disc. */
  block(x, z, radius) { this.map.scatterer._occupy({ x, z, radius }); }

  /** Nothing at all grows or gets scattered on a disc. */
  clear(x, z, r) { this.map.scatterer.clearings.push({ x, z, r }); }
}
const _tilt = new Quaternion(), _z = new Vector3(0, 0, 1);

/** Level the ground under a building and clear the grass from it. */
function pad(t, f, hx, hz, height) {
  const poly = (g) => [[-hx - g, -hz - g], [hx + g, -hz - g], [hx + g, hz + g], [-hx - g, hz + g]].map(([x, z]) => toWorld(f, x, z));
  t.flatten({ polygon: poly(1.6), falloff: 2.6, height });
  t.paint('grass', { polygon: poly(-0.1), falloff: 0.3 }, -1);
  t.paint('dirt', { polygon: poly(0.55), falloff: 1.1, noise: { scale: 2.2, amount: 0.5, seed: 9 } }, 0.7);
}

// Cottages: size, walls, extras. The first ones suit a small hamlet, later ones repeat with other seeds.
const THATCHES = [['#80693f', '#c2a263'], ['#6d6048', '#a8956c'], ['#8a6a3a', '#cda85c'], ['#6f6a42', '#aa9c62']];
const PLASTERS = ['#ead9b8', '#dcc7a2', '#e6cfae', '#d7c9ae'], PAINTS = ['#4f7a76', '#a9563c', '#6b7d46', '#8a6a3c', '#5d6f8c'];
function cottage(r, i) {
  const wide = r.chance(0.45), p = {
    width: wide ? 7.4 : 6.2, depth: wide ? 5.1 : 4.7, doorX: r.pick([-0.9, 0.7, -1.4]), chimney: r.sign(),
    plaster: PLASTERS[(i + 1) % PLASTERS.length], paint: PAINTS[i % PAINTS.length], mossAmount: Math.round(r.range(0.25, 0.65) * 20) / 20, thatch: THATCHES[i % THATCHES.length],
  };
  if (i % 3 === 1) p.walls = 'boards';
  if (wide || i % 2) p.leanTo = -p.chimney;
  return { name: 'village.cottage', params: p };
}

const ROLES = ['garden', 'washing', 'bees', 'store', 'garden'];

/**
 * A hamlet: hamlet(map, { x, z, radius: 34, houses: 5, rotation, mill, farm, jetty, fire, seed }).
 *   rotation  direction of the lane (radians, 0 = along Z); default: the flattest way through
 *   mill / farm / jetty   true = where there is room, false = none; default: mill from 4 houses, farm from 5, a jetty at near water
 * Returns { x, z, lane, houses, lamps, mill, farm, jetty, common }: records of what found a place.
 */
export function hamlet(map, { x = 0, z = 0, radius = 34, houses = 5, rotation = null, mill = houses >= 4, farm: field = houses >= 5, jetty = true, fire = true, seed = 1 } = {}) {
  const t = map.terrain, yard = new Yard(map, `hamlet:${seed}`), r = yard.rng;
  const common = { x, z, r: 6.5 };

  // ---- the lane: the flattest way through the common place
  const along = (a, s, side = 0) => [x + Math.sin(a) * s + Math.cos(a) * side, z + Math.cos(a) * s - Math.sin(a) * side];
  let dir = rotation;
  if (dir === null) {
    let best = Infinity;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI;
      let cost = 0;
      for (let s = -radius; s < radius; s += 4) {
        const p = along(a, s), q = along(a, s + 4);
        cost += Math.abs(t.heightAt(...q) - t.heightAt(...p)) + (map.waterDistanceAt(...p) < 3 ? 6 : 0) + (t.inBounds(p[0], p[1], 4) ? 0 : 6);
      }
      if (cost < best - 1e-6) { best = cost; dir = a; }
    }
  }
  const sway = r.range(2.5, 4.5) * r.sign(), lane = [];
  for (let s = -radius; s <= radius + 1e-6; s += radius / 8) {
    const p = along(dir, s, sway * Math.sin((s / radius) * 2.6));
    if (t.inBounds(p[0], p[1], 2) && map.waterDistanceAt(...p) > 1.5) lane.push(p); else if (s > 0) break; else lane.length = 0;
  }

  // ---- sites: round the common first, then along the lane, alternating sides
  const spots = [];
  for (const [a, d] of [[0.95, 13.5], [Math.PI + 0.95, 13.5], [-1.0, 13.8], [Math.PI - 1.0, 13.8]]) spots.push({ a: dir + a, d });
  if (r.chance(0.5)) spots.reverse();
  const sites = [], taken = [];
  const trySite = (sx, sz, face, r0 = 4.6, gap = 0) => {
    if (!buildable(map, sx, sz, r0) || near(taken, sx, sz, r0 + gap) || distToLine(lane, sx, sz).d < r0 + 0.6) return null;
    const s = { x: sx, z: sz, rotation: face, r: r0 };
    taken.push(s);
    return s;
  };
  for (const { a, d } of spots) {
    if (sites.length >= houses) break;
    for (const k of [0, 0.18, -0.18]) {
      const sx = x + Math.sin(a + k) * d, sz = z + Math.cos(a + k) * d, s = trySite(sx, sz, heading(x - sx, z - sz) + r.range(-0.22, 0.22), 4.6, 1.2);
      if (s) { sites.push(s); break; }
    }
  }
  for (let step = 0; step < 24 && sites.length < houses; step++) {
    const s = (22 + (step >> 2) * 6 + r.range(-1.5, 1.5)) * (step & 1 ? -1 : 1), side = step & 2 ? 1 : -1;
    if (Math.abs(s) > radius + 4) break;
    const [lx, lz] = along(dir, s, sway * Math.sin((clamp(s / radius, -1, 1)) * 2.6)), sx = lx + Math.cos(dir) * side * 8, sz = lz - Math.sin(dir) * side * 8;
    const site = trySite(sx, sz, heading(lx - sx, lz - sz) + r.range(-0.2, 0.2), 4.6, 1.2);
    if (site) sites.push(site);
  }

  // ---- mill and field a little outside
  let millSite = null, farmSite = null;
  if (mill) {
    let best = -Infinity;
    for (let i = 0; i < 40; i++) {
      const a = r() * TAU, d = r.range(20, radius + 8), mx = x + Math.sin(a) * d, mz = z + Math.cos(a) * d;
      const score = t.heightAt(mx, mz) - d * 0.05;
      if (score > best && buildable(map, mx, mz, 3.4, { drop: 3.5 }) && !near(taken, mx, mz, 7) && distToLine(lane, mx, mz).d > 6) { best = score; millSite = { x: mx, z: mz, r: 5, rotation: heading(x - mx, z - mz) + r.range(-0.5, 0.5) }; }
    }
    if (millSite) taken.push(millSite);
  }
  if (field) {
    let best = Infinity;
    for (let i = 0; i < 60; i++) {
      const a = r() * TAU, d = r.range(26, radius + 16), fx = x + Math.sin(a) * d, fz = z + Math.cos(a) * d, e = relief(t, fx, fz, 13).range;
      if (e < best && buildable(map, fx, fz, 13, { drop: 6, water: 1 }) && !near(taken, fx, fz, 13.5) && distToLine(lane, fx, fz).d > 11.5) { best = e; farmSite = { x: fx, z: fz, r: 13, rotation: heading(x - fx, z - fz) }; }
    }
    if (farmSite) taken.push(farmSite);
  }

  // ---- ground: common, lane, pads, paths
  t.flatten({ x, z, radius: 13, falloff: 0.7, strength: 0.9, height: relief(t, x, z, 7).mean });
  if (lane.length > 1) t.path({ points: lane, width: 2.8, smooth: 0.75 });
  t.paint('dirt', { x, z, radius: 7.2, falloff: 0.7, noise: { scale: 5, amount: 0.6, seed } }, 0.85);
  const list = sites.map((s, i) => {
    const h = cottage(r, i), a = houseAnchors(h.params), w = h.params.leanTo ? 1.2 : 0;
    // Built into the slope: a little below the mean on the uphill side, so the foot never floats.
    const e = relief(t, s.x, s.z, 3.6);
    pad(t, s, a.half[0] - 0.3 + w * 0.5, a.half[1] - 0.4, lerp(e.lo, e.mean, 0.75));
    return { ...s, ...h, anchors: a, role: ROLES[(i + Math.floor(seed)) % ROLES.length] };
  });
  if (millSite) pad(t, millSite, 2.3, 2.3, relief(t, millSite.x, millSite.z, 2.6).mean);
  for (const h of list) {
    const door = toWorld(h, h.anchors.door[0], h.anchors.door[1] + 0.5), nearLane = distToLine(lane, ...door).at, toCommon = Math.hypot(door[0] - x, door[1] - z) < 13;
    const goal = toCommon || !nearLane ? [x + (door[0] - x) * 0.35, z + (door[1] - z) * 0.35] : nearLane;
    const mid = [lerp(door[0], goal[0], 0.5) + r.range(-0.7, 0.7), lerp(door[1], goal[1], 0.5) + r.range(-0.7, 0.7)];
    t.path({ points: [door, mid, goal], width: 1.5, smooth: 0.4 });
  }
  if (millSite) {
    const to = distToLine(lane, millSite.x, millSite.z).at;
    if (to) t.path({ points: [toWorld(millSite, 0, 2.6), toWorld(millSite, 0, 5), to], width: 1.5, smooth: 0.5 });
  }

  // Trodden ground: short thin grass round the common and in the yards.
  t.paint('grass', { x, z, radius: 17, falloff: 0.5, noise: { scale: 6, amount: 0.5, seed: 3 } }, -0.62);
  for (const h of list) {
    const [px, pz] = toWorld(h, 0, -(h.anchors.half[1] + 3.2));
    t.paint('grass', { x: px, z: pz, radius: 5.4, falloff: 0.35, noise: { scale: 4, amount: 0.4, seed: 4 } }, -0.7);
    t.paint('dirt', { x: px, z: pz, radius: 4.2, falloff: 0.9, noise: { scale: 3, amount: 0.9, seed: 5 } }, 0.45);
  }

  // ---- buildings and yards
  const out = { x, z, common, lane, houses: [], lamps: [], mill: null, farm: null, jetty: null };
  list.forEach((h, i) => {
    out.houses.push(yard.put(h.name, h.x, h.z, h.rotation, { params: h.params, sink: 0.05, seed: 1 + i, smoke: i % 3 !== 2 }));
    furnish(yard, h, taken, lane);
  });
  if (millSite) {
    out.mill = yard.put('village.windmill', millSite.x, millSite.z, millSite.rotation, { sink: 0.05, seed: 1 });
    yard.in(millSite, 'village.goods', 2.5, 1.9, 0.5);
    yard.in(millSite, 'village.cart', -3.2, 2.6, 1.9, { params: { load: 0 } });
  }

  // ---- the common place
  const c = { x, z, rotation: dir }, spot = (lx, lz) => toWorld(c, lx, lz);
  yard.in(c, 'village.well', 3.6, -1.6, 0.3);
  const side = r.sign();
  const stallAt = spot(-4.6, 2.6 * side);
  yard.put('village.stall', ...stallAt, heading(x - stallAt[0], z - stallAt[1]) + 0.2, { params: { stripes: ['#b7523c', '#ead9b4'] } });
  if (houses >= 4) { const q = spot(-4.9, -2.4 * side); yard.put('village.stall', ...q, heading(x - q[0], z - q[1]) - 0.15, { params: { stripes: ['#50807c', '#e8dcc0'], width: 2.2 }, seed: 3 }); }
  yard.in(c, 'village.banner', 4.9, 3.2, r.range(-0.4, 0.4), { params: { cloth: PAINTS[seed % PAINTS.length] } });
  yard.in(c, 'village.bunting', -1.4, 7.0, 0.12, { sink: 0 });
  if (houses >= 4) yard.in(c, 'village.bunting', 1.2, -6.9, -0.1, { sink: 0, seed: 2, params: { length: 7 } });
  yard.in(c, 'village.goods', -2.6, -5.0 * side, 1, { sink: 0.06 });
  yard.in(c, 'village.cart', 5.2, -5.2, 0.6);
  if (fire && hasAsset('camp.fire')) {
    const f = { x: spot(1.4, 3.4)[0], z: spot(1.4, 3.4)[1], rotation: dir };
    yard.put('camp.fire', f.x, f.z, 0.4, { scale: 1.05 });
    for (const a of [0.5, 2.5, 4.4]) yard.put('village.bench', f.x + Math.sin(dir + a) * 1.9, f.z + Math.cos(dir + a) * 1.9, dir + a, { seed: a < 1 ? 2 : 1 });
    t.paint('dirt', { x: f.x, z: f.z, radius: 2.4, falloff: 0.5 }, 0.8);
    map.smoke({ x: f.x, z: f.z, above: 0.7, height: 6.5, width: 0.26, strength: 0.3, life: 9 });
    map.light({ x: f.x, z: f.z, height: 0.9, intensity: 4.5, range: 12 });
  }

  // ---- lanterns: at the common and along the lane
  const lamp = (px, pz, tx, tz, light) => {
    if (near(taken, px, pz, -1.2) || map.waterDistanceAt(px, pz) < 0.8) return;
    const inst = yard.put('village.lantern', px, pz, heading(tx - px, tz - pz) - Math.PI / 2, { sink: 0 });
    out.lamps.push(inst);
    if (light) map.light({ x: px, z: pz, height: 2, intensity: 5, range: 13, flicker: 0.06, color: '#ffa552', night: true });
  };
  lamp(...spot(-1.9, 0.6 + 4.6 * -side), x, z, true);
  let run = 0;
  for (let i = 1; i < lane.length; i++) {
    run += Math.hypot(lane[i][0] - lane[i - 1][0], lane[i][1] - lane[i - 1][1]);
    if (run < 11 || Math.hypot(lane[i][0] - x, lane[i][1] - z) < 9) continue;
    run = 0;
    const s = out.lamps.length % 2 ? 1 : -1, px = lane[i][0] + Math.cos(dir) * 2.3 * s, pz = lane[i][1] - Math.sin(dir) * 2.3 * s;
    lamp(px, pz, lane[i][0], lane[i][1], out.lamps.length === 1); // two real lights are enough, the others are halos
  }

  // ---- occupancy for the vegetation that comes later
  yard.block(x, z, 8);
  yard.clear(x, z, 5.6);
  for (let i = 0; i < lane.length; i++) for (const k of [0, 0.5]) {
    const p = lane[i], q = lane[Math.min(i + 1, lane.length - 1)], px = lerp(p[0], q[0], k), pz = lerp(p[1], q[1], k);
    yard.block(px, pz, 2.4);
    yard.clear(px, pz, 1.4);
  }

  if (farmSite) out.farm = farm(map, { x: farmSite.x, z: farmSite.z, rotation: farmSite.rotation, size: [21, 11], barn: true, seed: `${seed}-farm`, access: distToLine(lane, farmSite.x, farmSite.z).at });
  if (jetty) out.jetty = landing(map, yard, { x, z, reach: radius + 22, lane, taken });
  return out;
}

/** Things round one house, by the trade of its people. Local frame: +Z the front, houses ~3.5 x 3 m half size. */
function furnish(yard, h, taken, lane) {
  const { rng: r } = yard, { map } = yard, [hx, hz] = h.anchors.half, L = h.params.chimney; // chimney side; the lean-to is opposite
  const free = (lx, lz, rad) => { const [px, pz] = toWorld(h, lx, lz); return !taken.some((o) => o !== h && Math.hypot(o.x - px, o.z - pz) < rad + o.r * 0.85) && distToLine(lane, px, pz).d > rad + 1.2 && map.waterDistanceAt(px, pz) > rad + 0.5 && map.terrain.inBounds(px, pz, 2) && Math.abs(map.terrain.heightAt(px, pz) - map.terrain.heightAt(h.x, h.z)) < 1.6; };
  const put = (name, lx, lz, turn, o, rad = 0.8) => (free(lx, lz, rad) ? yard.in(h, name, lx, lz, turn, o) : null);
  // At the front: a bench under the eaves, pots by the door.
  const bx = -h.anchors.door[0] * 0.9 + (h.anchors.door[0] > 0 ? -0.6 : 1.0);
  put('village.bench', bx, hz - 0.1, 0);
  put('village.goods', -L * (hx - 0.6), hz + 0.45, 0.2, { seed: 1 + (h.role.length % 4) });
  if (hasAsset('camp.firewood')) put('camp.firewood', L * (hx + 0.35), -1.7, L * Math.PI / 2, { scale: 1.25 });
  // Behind: a fenced yard, open towards the house.
  const w = 4.6, d0 = hz + 0.6, d1 = hz + 6.2, corner = [[-w, -d0], [-w, -d1], [w, -d1], [w, -d0]];
  let sides = 0;
  for (let i = 0; i < 3; i++) {
    const [a, b] = [corner[i], corner[i + 1]], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (!free(...a, 0.2) || !free(...b, 0.2) || !free(...m, 0.2)) continue;
    sides++;
    const gate = i === (h.role === 'washing' ? 0 : 2) ? 1 : -1;
    yard.run('village.fence', toWorld(h, ...a), toWorld(h, ...b), { skip: (k) => k === gate, end: true, collide: true });
  }
  const mid = (d0 + d1) / 2;
  if (h.role === 'garden') {
    put('village.bed', -1.9, -mid + 1.1, 0.03, {}, 1.2); put('village.bed', -1.8, -mid - 1.2, -0.04, { seed: 2 }, 1.2); put('village.bed', 1.9, -mid + 0.2, Math.PI / 2, { seed: 4 }, 1.2);
    put('village.scarecrow', 0.2, -mid - 0.2, Math.PI + 0.4);
  } else if (h.role === 'washing') {
    put('village.washing', 0.3, -mid, 0.18, {}, 1.8); put('village.bed', -2.6, -mid - 1.7, 0, {}, 1);
  } else if (h.role === 'bees') {
    put('village.hives', -1.7, -d1 + 1.0, 0.1, {}, 1); put('village.hives', 1.7, -d1 + 1.0, -0.1, { params: { count: 2 }, seed: 2 }, 1); put('village.bed', 1.4, -mid + 1.4, 0.05, { seed: 3 }, 1);
  } else {
    put('village.haystack', -2.6, -mid - 0.9, 0, { scale: 0.85 }, 1.2); put('village.cart', 1.6, -mid, 0.7, { params: { load: r.chance(0.5) ? 1 : 0 } }, 1.2); put('village.goods', 3.2, -mid - 1.6, 2);
  }
  if (sides) { const [px, pz] = toWorld(h, 0, -mid); yard.block(px, pz, 4.4); }
}

/**
 * A field with a barn: farm(map, { x, z, size: [24, 14], rotation: 0, crops: ['wheat', 'cabbage', 'wheat', 'leek'], barn: true, seed }).
 * Rows run along the local X axis, the front (+Z) holds the barn, a wall and a gate. access: [x, z] on a road for the track.
 * Returns { x, z, rotation, size, barn, rows }.
 */
export function farm(map, { x = 0, z = 0, size = [24, 14], rotation = 0, crops = ['wheat', 'cabbage', 'wheat', 'leek'], barn = true, access = null, seed = 1 } = {}) {
  const t = map.terrain, yard = new Yard(map, `farm:${seed}`), r = yard.rng, [W, D] = size, f = { x, z, rotation };
  const rect = (g, x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2) => [[x0 - g, z0 - g], [x1 + g, z0 - g], [x1 + g, z1 + g], [x0 - g, z1 + g]].map(([a, b]) => toWorld(f, a, b));
  const level = relief(t, x, z, Math.min(W, D) / 2).mean;
  t.flatten({ polygon: rect(1), falloff: 5, strength: 0.6, height: level });
  t.smooth({ iterations: 2, area: { polygon: rect(2), falloff: 3 } });
  t.paint('grass', { polygon: rect(0.1), falloff: 0.5 }, -1);
  t.paint('dirt', { polygon: rect(0.3), falloff: 0.8 }, 1);

  // The barn stands beside the front corner, its doors towards the front.
  const out = { x, z, rotation, size, barn: null, rows: 0 };
  let site = null;
  if (barn) for (const s of r.chance(0.5) ? [1, -1] : [-1, 1]) for (const lz of [D / 2 - 1, 0, -D / 2 + 1]) {
    const [bx, bz] = toWorld(f, s * (W / 2 + 6.2), lz);
    if (!site && buildable(map, bx, bz, 4.6, { drop: 4.5 })) site = { x: bx, z: bz, rotation: rotation - s * 0.25, side: s };
  }
  if (site) {
    pad(t, site, 4.2, 3.4, relief(t, site.x, site.z, 4).mean);
    const front = toWorld(site, 0, 4.2), to = access ?? toWorld(f, 0, D / 2 + 2.2);
    t.path({ points: [front, toWorld(site, 0, 6), to], width: 2, smooth: 0.5 });
  }

  // Rows in beds of one crop, a bare furrow between them.
  const pitch = 0.85, n = Math.floor((D - 0.6) / pitch), bed = Math.max(3, Math.round(n / crops.length));
  for (let i = 0; i < n; i++) {
    const lz = -D / 2 + 0.6 + i * pitch, crop = i % bed === bed - 1 ? 'soil' : crops[Math.floor(i / bed) % crops.length];
    yard.run('plant.croprow', toWorld(f, -W / 2, lz), toWorld(f, W / 2, lz), { params: { crop }, sink: 0, collide: false, seeds: 3 });
    out.rows++;
  }
  for (let a = -W / 2 + 1.5; a < W / 2; a += 2.6) for (let b = -D / 2 + 1.5; b < D / 2; b += 2.6) yard.clear(...toWorld(f, a, b), 2);
  yard.block(x, z, Math.min(W, D) / 2);
  yard.in(f, 'village.scarecrow', W * 0.18, -D * 0.12, 0.3);
  if (W > 22) yard.in(f, 'village.scarecrow', -W * 0.3, D * 0.2, -0.5, { params: { coat: '#5f7480', scarf: '#d1a24a' }, seed: 2 });

  // Dry stone wall along the front, fences on the other sides; the gate opens in the middle of the front.
  const g = 1.0, x0 = -W / 2 - g, x1 = W / 2 + g, z0 = -D / 2 - g, z1 = D / 2 + g, wall = (a, b, o) => yard.run('village.wall', toWorld(f, ...a), toWorld(f, ...b), o);
  wall([x0, z1], [-1.35, z1]); wall([1.35, z1], [x1, z1]);
  yard.in(f, 'village.gate', 0, z1, 0);
  yard.run('village.fence', toWorld(f, x0, z0), toWorld(f, x1, z0), { end: true });
  for (const s of [x0, x1]) yard.run('village.fence', toWorld(f, s, z0), toWorld(f, s, z1), { end: true, skip: (k, m) => !!site && Math.sign(s) === site.side && k === m - 1 });

  if (site) {
    out.barn = yard.put('village.barn', site.x, site.z, site.rotation, { sink: 0.05, seed: 1 });
    const put = (name, lx, lz, turn, o) => { const [px, pz] = toWorld(site, lx, lz); if (map.waterDistanceAt(px, pz) > 1.5 && t.inBounds(px, pz, 2)) yard.put(name, px, pz, site.rotation + turn, o); };
    put('village.haystack', -site.side * -6.6, 1.2, 0, { scale: 1.05 });
    put('village.haystack', site.side * 7.6, -1.9, 1, { scale: 0.8, seed: 3 });
    put('village.cart', site.side * 3.6, 5.2, 0.5);
    put('village.goods', -site.side * 3.2, 3.8, 0);
  }
  return out;
}

/** A jetty with a boat on the nearest shore that a path can reach; null when there is none. */
function landing(map, yard, { x, z, reach, lane, taken }) {
  const t = map.terrain;
  let best = null;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU, dx = Math.sin(a), dz = Math.cos(a);
    for (let d = 8; d < reach; d += 0.5) {
      const px = x + dx * d, pz = z + dz * d;
      if (!t.inBounds(px, pz, 8)) break;
      const level = map.waterLevelAt(px, pz);
      if (level === -Infinity) continue;
      // Open, deep enough water ahead, and not a river to be barred.
      const out = [px + dx * 5, pz + dz * 5], far = [px + dx * 9, pz + dz * 9], deep = map.waterLevelAt(...out);
      if (deep > -Infinity && map.waterLevelAt(...far) > -Infinity && deep - t.heightAt(...out) > 0.7 && !near(taken, px, pz, 1) && Math.abs(t.heightAt(px - dx * 2.5, pz - dz * 2.5) - level) < 1.6 && (!best || d < best.d)) best = { x: px, z: pz, d, level, rotation: a };
      break;
    }
  }
  if (!best) return null;
  const f = best, foot = toWorld(f, 0, -2), from = distToLine(lane, ...foot).at;
  if (from) t.path({ points: [from, toWorld(f, 0, -6), foot], width: 1.6, smooth: 0.4 });
  const c = toWorld(f, 0, 1.9), jetty = yard.put('bridge.jetty', c[0], c[1], f.rotation, { y: f.level, sink: 0, seed: 2 });
  const boat = yard.put('village.boat', ...toWorld(f, 1.65, 3.1), f.rotation + Math.PI / 2 + 0.12, { y: f.level, sink: 0, seed: 1 });
  yard.in(f, 'village.lantern', -1.25, -1.6, 0, { sink: 0 });
  yard.in(f, 'village.goods', 1.9, -2.4, 1, { seed: 4 });
  return { x: f.x, z: f.z, rotation: f.rotation, jetty, boat };
}
