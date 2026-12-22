// Where a fight on the spot takes place and how the camera sees it. Pure: no three.js, no DOM (tests/game-stage.test.js).
//
// findPlace() looks for the best circle near the contact: dry, free of trees and houses, at most 15 degrees steep.
// The duel runs along the contour, so that nobody stands above the other. frame() places a camera so that given
// points fill a given part of the picture; pickView() takes the first direction from which nothing is in the way.
const { PI, sin, cos, tan, abs, hypot, min, max, atan2, ceil } = Math;

export const PLACE = {
  radius: 5, small: 3.5, // m: the circle, and the one for tight spots
  slope: tan((15 * PI) / 180), rough: [0.32, 0.45], // steepest plane, and how far the ground may leave it (m)
  gap: 4.4, tight: 3.9, level: 0.6, // m between the two (they are half a metre tall: farther apart the other one is a dot), and the largest difference in height
  reach: 13, cell: 0.7, // m: how far from the contact, and the grid of the search
  bush: 1.6, // m: how high bushes stand in the way of the camera
  hero: [2, 1.5], // the hero stands this far behind the companion and beside it (2.5 m away)
};

const boxHit = (b, x, z, r) => {
  const dx = x - b.x, dz = z - b.z, c = cos(b.rotation ?? 0), s = sin(b.rotation ?? 0);
  return abs(dx * c - dz * s) < b.hw + r && abs(dx * s + dz * c) < b.hd + r;
};

/**
 * The best circle around (x, z) -> { x, y, z, radius, axis: [dx, dz], gap, forced }. axis points from the companion to
 * the foe; `toward` ([dx, dz]) is the direction the player already faces them. boxes: solid boxes
 * { x, z, hw, hd, rotation }; soft(x, z, height): true where a bush or leaves would be in the way
 * (avoided, not forbidden).
 * forced: nothing fits, this is the least bad spot.
 */
export function findPlace(ground, { x, z, toward = [0, 1], boxes = [], soft = null, reach = PLACE.reach }) {
  const S = PLACE.cell, half = ceil((reach + PLACE.radius) / S) + 1, n = half * 2 + 1;
  const height = new Float32Array(n * n), state = new Uint8Array(n * n); // 0 unknown, 1 free, 2 bush, 3 blocked
  const near = boxes.filter((b) => hypot(b.x - x, b.z - z) < reach + PLACE.radius + hypot(b.hw, b.hd));
  const out = { x: 0, z: 0 }, home = ground.heightAt(x, z);
  const look = (k, px, pz) => {
    const h = height[k] = ground.heightAt(px, pz);
    if (!ground.inBounds(px, pz, 4) || ground.waterAt(px, pz) > h - 0.04 || ground.props?.resolve(px, pz, out) || near.some((b) => boxHit(b, px, pz, 0.4))) return 3;
    return soft?.(px, pz) ? 2 : 1;
  };
  const cells = (radius) => {
    const list = [], r = ceil(radius / S);
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (hypot(i, j) * S <= radius) list.push(i, j);
    return list;
  };
  // Cost in metres of walking, Infinity when the circle does not fit; `loose` counts faults instead.
  const judge = (ci, cj, disc, rough, loose) => {
    let sh = 0, sx = 0, sz = 0, sq = 0, bad = 0;
    for (let a = 0; a < disc.length; a += 2) {
      const i = ci + disc[a], j = cj + disc[a + 1], k = (j + half) * n + i + half;
      const s = state[k] || (state[k] = look(k, x + i * S, z + j * S));
      if (s === 3) { if (!loose) return Infinity; bad += 1; } else if (s === 2) bad += 0.6;
      const h = height[k];
      sh += h; sx += h * disc[a]; sz += h * disc[a + 1]; sq += disc[a] * disc[a];
    }
    const mean = sh / (disc.length / 2), gx = sx / sq, gz = sz / sq, slope = hypot(gx, gz) / S;
    if (slope > PLACE.slope && !loose) return Infinity;
    let off = 0;
    for (let a = 0; a < disc.length; a += 2) off = max(off, abs(height[(cj + disc[a + 1] + half) * n + ci + disc[a] + half] - mean - gx * disc[a] - gz * disc[a + 1]));
    if (off > rough && !loose) return Infinity;
    return hypot(ci, cj) * S + slope * 9 + off * 4 + bad * 2 + max(0, abs(mean - home) - 1) * 3 + (loose ? off * 4 + slope * 12 : 0);
  };
  const spots = [], m = ceil(reach / S);
  for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) if (hypot(i, j) * S <= reach) spots.push([hypot(i, j) * S, i, j]);
  spots.sort((a, b) => a[0] - b[0]);
  let best = null, radius = PLACE.radius, forced = false;
  const search = (r, rough, loose = false) => {
    const disc = cells(r);
    let least = Infinity;
    for (const [d, i, j] of spots) {
      if (d >= least) break;
      const cost = judge(i, j, disc, rough, loose);
      if (cost < least) { least = cost; best = [i, j]; }
    }
    radius = r;
    return best;
  };
  if (!search(PLACE.radius, PLACE.rough[0]) && !search(PLACE.small, PLACE.rough[1])) { forced = true; search(PLACE.small, 9, true); }
  const cx = x + best[0] * S, cz = z + best[1] * S;
  return finishPlace(ground, { x: cx, z: cz, radius, forced }, toward, soft);
}

const CROWNS = { // [from this height up, radius] of the leaves at scale 1: nothing solid, but a curtain in front of the lens
  bamboo: [[0, 0.95], [2, 2.4]], pine: [[0, 2.5]], blossom: [[2, 2.6], [2.8, 3.5]], birch: [[3, 2.1]], elder: [[0, 1.4], [2.8, 3]], oak: [[2.2, 1.6], [3.8, 4.8]],
};

/**
 * What one walks through but does not see through, among the instances of a map: [x, z, radius, from, to] with heights
 * above the ground. Rows (hedges, tea, crops) lie along their local x axis.
 */
export function covers(instances = []) {
  const list = [], top = PLACE.bush;
  for (const i of instances) {
    const s = i.scale ?? 1, c = cos(i.rotation ?? 0), n = -sin(i.rotation ?? 0), crown = i.name.startsWith('tree.') && CROWNS[i.name.slice(5)];
    if (crown) for (const [from, r] of crown) list.push([i.x, i.z, r * s, from * s, Infinity]);
    else if (/hedge|tealeaf|croprow/.test(i.name)) for (const u of [-0.8, 0, 0.8]) list.push([i.x + c * u * s, i.z + n * u * s, 0.45 * s + 0.35, 0, top]);
    else if (/^(bush|reed|grass\.pampas)/.test(i.name)) list.push([i.x, i.z, 0.7 * s + 0.35, 0, top]);
  }
  return list;
}

/** covers() -> soft(x, z, height above the ground = 0.3): is something in the way there? */
export function hides(list) {
  if (!list.length) return null;
  const S = 4, cells = new Map(), key = (i, j) => i * 4096 + j;
  for (const c of list) for (let i = Math.floor((c[0] - c[2]) / S); i <= Math.floor((c[0] + c[2]) / S); i++) for (let j = Math.floor((c[1] - c[2]) / S); j <= Math.floor((c[1] + c[2]) / S); j++) { const k = key(i, j); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(c); }
  return (x, z, h = 0.3) => !!cells.get(key(Math.floor(x / S), Math.floor(z / S)))?.some((c) => h >= c[3] && h < c[4] && (x - c[0]) ** 2 + (z - c[1]) ** 2 < c[2] * c[2]);
}

/**
 * How well b sees a, 0..1: ground, houses, rocks, bushes and leaves hide it, tree trunks in between spoil the picture.
 * ground.trunk() is optional.
 */
const clearness = (ground, soft, ax, ay, az, bx, by, bz) => {
  let open = ground.sight ? ground.sight(ax, ay, az, bx, by, bz) : 1;
  const trunk = ground.trunk ? ground.trunk(ax, az, bx, bz) : 1;
  if (trunk < 1) open = min(open, 0.35 + 0.4 * trunk);
  if (soft) for (let n = ceil(hypot(bx - ax, bz - az) / 0.35), i = 2; i <= n; i++) { // the first steps are the fighter's own place
    const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    if (soft(x, z, max(0.3, ay + (by - ay) * t - ground.heightAt(x, z)))) return min(open, 0.6 * t);
  }
  return open;
};

/** Adds height, gap and the duel axis to { x, z, radius, axis? }: level ends first, then the direction they already face. */
export function finishPlace(ground, place, toward = [0, 1], soft = null) {
  const gap = place.radius >= PLACE.radius ? PLACE.gap : PLACE.tight, r = gap / 2, y = ground.heightAt(place.x, place.z);
  let axis = place.axis;
  if (!axis) {
    let least = Infinity;
    const face = atan2(toward[0], toward[1]);
    for (let i = 0; i < 36; i++) {
      const a = face + (i / 36) * PI * 2, dx = sin(a) * r, dz = cos(a) * r;
      const me = ground.heightAt(place.x - dx, place.z - dz), foe = ground.heightAt(place.x + dx, place.z + dz), drop = abs(me - foe);
      const turn = min(i, 36 - i) / 36; // 0 .. 0.5
      // Room for the camera behind the companion: a tree or a wall there costs more than turning around.
      let seen = 0;
      for (const s of [-0.9, 0, 0.9]) seen += clearness(ground, soft, place.x, y + 1.2, place.z, place.x - dx * 2.6 + dz * s, y + 2.4, place.z - dz * 2.6 - dx * s) / 3;
      const cost = drop * 1.4 + (drop > PLACE.level ? 20 + drop * 10 : 0) + turn * 1.6 + (1 - seen) * 6;
      if (cost < least - 1e-9) { least = cost; axis = [sin(a), cos(a)]; }
    }
  }
  const l = hypot(axis[0], axis[1]) || 1;
  return { ...place, y, gap, axis: [axis[0] / l, axis[1] / l], forced: !!place.forced };
}

/** Where everybody stands: { me, foe, hero, npc, side } as { x, z, yaw }. side: +1 when the hero is on the left of the axis. */
export function stations(ground, place) {
  const [ax, az] = place.axis, r = place.gap / 2, [back, beside] = PLACE.hero, yaw = atan2(ax, az), out = { x: 0, z: 0 };
  const at = (along, across, turn) => ({ x: place.x + ax * along + az * across, z: place.z + az * along - ax * across, yaw: turn });
  const free = (p) => !ground.props?.resolve(p.x, p.z, out) && ground.waterAt(p.x, p.z) < ground.heightAt(p.x, p.z) && abs(ground.heightAt(p.x, p.z) - place.y) < 1.6;
  const left = at(-r - back, beside, yaw), right = at(-r - back, -beside, yaw), side = free(left) || !free(right) ? 1 : -1;
  const hero = side > 0 ? left : right, npc = at(r + back, -beside * side, yaw + PI);
  for (const p of [hero, npc]) if (ground.props?.resolve(p.x, p.z, out)) { p.x = out.x; p.z = out.z; }
  return { me: at(-r, 0, yaw), foe: at(r, 0, yaw + PI), hero, npc, side };
}

/**
 * Camera that looks along yaw (0 = +Z, growing towards +X) and pitch (down is positive) and is as close as it can be with
 * all points [x, y, z] inside `rect` = [left, right, bottom, top] of the picture (-1..1).
 * tanV: tangent of half the vertical field of view. -> { from, at, distance }
 */
export function frame(points, { yaw, pitch, tanV, aspect, rect = [-0.7, 0.7, -0.6, 0.6], near = 1.6 }) {
  const f = [sin(yaw) * cos(pitch), -sin(pitch), cos(yaw) * cos(pitch)], r = [-cos(yaw), 0, sin(yaw)];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const lim = [rect[0] * tanV * aspect, rect[1] * tanV * aspect, rect[2] * tanV, rect[3] * tanV];
  // Every edge of the rectangle is a plane; all points lie inside when the camera is far enough back.
  const e = [Infinity, -Infinity, Infinity, -Infinity];
  let front = Infinity, mid = 0;
  for (const p of points) {
    const d = dot(p, f), a = dot(p, r), b = dot(p, u);
    front = min(front, d); mid += d / points.length;
    e[0] = min(e[0], a - lim[0] * d); e[1] = max(e[1], a - lim[1] * d);
    e[2] = min(e[2], b - lim[2] * d); e[3] = max(e[3], b - lim[3] * d);
  }
  const cf = min((e[0] - e[1]) / (lim[1] - lim[0]), (e[2] - e[3]) / (lim[3] - lim[2]), front - near);
  const cr = (e[0] + lim[0] * cf + e[1] + lim[1] * cf) / 2, cu = (e[2] + lim[2] * cf + e[3] + lim[3] * cf) / 2;
  const from = [0, 1, 2].map((i) => r[i] * cr + u[i] * cu + f[i] * cf), distance = max(0.5, mid - cf);
  return { from, at: from.map((v, i) => v + f[i] * distance), distance };
}

const SWAY = 0.07; // the lens of a waiting fight swings this far around it (stage.js, radians)

/** 1 when nothing grows within two metres before the lens, wherever it swings; less the nearer it stands. */
export function elbowRoom(ground, soft, { from: [x, y, z], at }, spread) {
  const fx = at[0] - x, fy = at[1] - y, fz = at[2] - z, l = hypot(fx, fz) || 1;
  for (let d = 0; d <= 2; d += 0.4) for (const s of [0, -0.5, 0.5, -1, 1]) {
    const w = s * (spread * d + SWAY * l), px = x + (fx * d + fz * w) / l, pz = z + (fz * d - fx * w) / l;
    if (soft(px, pz, max(0.3, y + (fy * d) / l - ground.heightAt(px, pz)))) return 0.62 + 0.14 * d;
  }
  return 1;
}

/**
 * Tries views in order: { from, at } with nothing between the camera and any of `see` ([x, y, z]), half a metre above the
 * ground. Returns the first good one, else the best of them; `clear` is 0..1. With `spread`, the tangent of half the width
 * of the picture, stems and leaves right before the lens count too, although they hide nobody: they fill the picture.
 */
export function pickView(ground, views, see, soft = null, spread = 0) {
  let best = null;
  for (const v of views) {
    const [x, y, z] = v.from, floor = ground.heightAt(x, z), water = ground.waterAt(x, z);
    let clear = 1;
    for (const p of see) clear = min(clear, clearness(ground, soft, p[0], p[1], p[2], x, y, z));
    if (y < max(floor, water) + 0.45) clear = min(clear, 0.5);
    if (soft && spread) clear = min(clear, elbowRoom(ground, soft, v, spread));
    if (!best || clear > best.clear + 0.02) best = { ...v, clear };
    if (clear > 0.985) break;
  }
  if (best) best.from = [best.from[0], max(best.from[1], ground.heightAt(best.from[0], best.from[2]) + 0.5), best.from[2]];
  return best;
}

/**
 * Those of `people` ({ x, z, r }) who spoil a view { from, at }: they stand between the lens and one of `see` ({ x, z, r }),
 * or so close before the lens that they fill the picture. spread: tangent of half the width of the picture.
 */
export function inTheWay({ from, at }, see, people, spread = 0.7) {
  const [x, , z] = from, fx = at[0] - x, fz = at[2] - z, fl = hypot(fx, fz) || 1;
  return people.filter((p) => {
    const px = p.x - x, pz = p.z - z, ahead = (px * fx + pz * fz) / fl, aside = abs(px * fz - pz * fx) / fl;
    if (ahead > -p.r && ahead < 3.2 && aside < max(ahead, 0) * spread + p.r + 0.25) return true;
    return see.some((b) => { const dx = b.x - x, dz = b.z - z, l = hypot(dx, dz) || 1, k = (px * dx + pz * dz) / l; return k > 0 && k < l - b.r && abs(px * dz - pz * dx) / l < b.r + p.r + 0.15; });
  });
}

/** Where a point [x, y, z] lies in the picture of a view: [right, up], -1..1 at the edges. */
export function inPicture({ from, at }, p, tanV, aspect) {
  const f = [0, 1, 2].map((i) => at[i] - from[i]), l = hypot(...f) || 1, flat = hypot(f[0], f[2]) || 1, d = [0, 1, 2].map((i) => p[i] - from[i]);
  const ahead = (d[0] * f[0] + d[1] * f[1] + d[2] * f[2]) / l, right = (d[2] * f[0] - d[0] * f[2]) / flat, up = (d[1] * flat - ((d[0] * f[0] + d[2] * f[2]) * f[1]) / flat) / l;
  return ahead > 0 ? [right / ahead / tanV / aspect, up / ahead / tanV] : [NaN, NaN];
}
