// The map of Yunjiao: graded lines and lots, walkable ways, room for people, spots, fights and wild creatures, the first look.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldMap } from '../src/world/WorldMap.js';
import { assetInfo, hasAsset } from '../src/assets/index.js';
import { propCircles } from '../src/explore/props.js';
import { createGround } from '../src/game/field/ground.js';
import { WildSim } from '../src/game/field/wildSim.js';
import build, { config, sightTop } from '../maps/yunjiao.js';
import {
  BARRIERS, BRIDGE, BUILDINGS, BUS_STOP, COLLIDERS, COURT, DECKS, FINDS, FORDS, HALL, LAKES, MARKERS, OLD_LANE, PAPERS, PAVILIONS, PEOPLE, PLAYABLE, REGIONS,
  ROAD, ROAD_BRIDGE, SPOTS, SQUARE, STEPS, TEA_ROAD, TRAILS, TUNNELS, inTown, lineDistance, regionAt,
} from '../src/game/data/places.js';

const map = new WorldMap(config);
await build(map);
const t = map.terrain, circles = propCircles(map);

const WAYS = { ROAD, TEA_ROAD, OLD_LANE, STEPS, ...TRAILS };
const deckAt = (x, z) => DECKS.find((d) => {
  const c = Math.cos(d.rotation), s = Math.sin(d.rotation), dx = x - d.x, dz = z - d.z;
  return Math.abs(dx * c - dz * s) < d.w / 2 + 0.5 && Math.abs(dx * s + dz * c) < d.length / 2 + 1;
});
/** Every metre of a line: fn(x, z, height). */
const along = (line, fn) => {
  for (let i = 1; i < line.length; i++) {
    const [ax, az, ah] = line[i - 1], [bx, bz, bh] = line[i], n = Math.ceil(Math.hypot(bx - ax, bz - az));
    for (let k = 0; k <= n; k++) fn(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, ah + ((bh - ah) * k) / n);
  }
};
/** Room between a place and the nearest solid thing. */
const room = (x, z) => {
  let d = Infinity;
  for (let i = 0; i < circles.length; i += 3) d = Math.min(d, Math.hypot(circles[i] - x, circles[i + 1] - z) - circles[i + 2]);
  for (const b of COLLIDERS) {
    const c = Math.cos(b.rotation), s = Math.sin(b.rotation), dx = x - b.x, dz = z - b.z;
    d = Math.min(d, Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - b.hw), Math.max(0, Math.abs(dx * s + dz * c) - b.hd)));
  }
  return d;
};
const dry = (x, z) => { const w = map.waterLevelAt(x, z); return w == null || w < t.heightAt(x, z); };
const steepest = (x, z, r) => { let s = t.slopeAt(x, z); for (let i = 0; i < 8; i++) s = Math.max(s, t.slopeAt(x + Math.cos(i * 0.785) * r, z + Math.sin(i * 0.785) * r)); return s; };

test('lots lie at the heights of the plan', () => {
  for (const l of [...BUILDINGS, ...PAVILIONS, { id: 'square', ...SQUARE }, { id: 'court', ...COURT }, { id: 'hall', ...HALL }]) {
    assert.ok(Math.abs(t.heightAt(l.x, l.z) - l.y) < 0.3, `${l.id}: ${t.heightAt(l.x, l.z).toFixed(2)} instead of ${l.y}`);
  }
  for (const b of BUILDINGS) { // under the whole house, not only in its middle
    const turned = Math.abs(Math.sin(b.rotation)) > 0.7, w = (turned ? b.d : b.w) / 2, d = (turned ? b.w : b.d) / 2;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) assert.ok(Math.abs(t.heightAt(b.x + i * w, b.z + j * d) - b.y) < 0.35, `corner of ${b.id}`);
  }
});

test('road, trails and steps follow their lines and can be walked', () => {
  for (const [name, line] of Object.entries(WAYS)) along(line, (x, z, h) => {
    if (deckAt(x, z) || Math.max(Math.abs(x), Math.abs(z)) > PLAYABLE) return;
    const ford = FORDS.some(([fx, fz]) => Math.hypot(fx - x, fz - z) < 9), at = `${name} at ${x.toFixed(0)}, ${z.toFixed(0)}`;
    assert.ok(t.slopeAt(x, z) < 35, `${at}: ${t.slopeAt(x, z).toFixed(0)} degrees`);
    if (line === ROAD || line === TEA_ROAD || line === OLD_LANE || line === STEPS) assert.ok(Math.abs(t.heightAt(x, z) - h) < 0.3, `${at}: ${t.heightAt(x, z).toFixed(2)} instead of ${h.toFixed(2)}`);
    assert.ok(ford || dry(x, z), `${at} is under water`);
    if (ford) assert.ok((map.waterLevelAt(x, z) ?? -1e9) - t.heightAt(x, z) < 0.8, `${at} is too deep to wade`);
  });
});

test('nothing solid stands in the way', () => {
  for (const [name, line] of Object.entries(WAYS)) along(line, (x, z) => {
    if (deckAt(x, z) || Math.max(Math.abs(x), Math.abs(z)) > 228 || BARRIERS.some((b) => Math.hypot(b.x - x, b.z - z) < 3)) return; // closed before the tunnels
    assert.ok(room(x, z) > 0.55, `${name} at ${x.toFixed(0)}, ${z.toFixed(0)}: ${room(x, z).toFixed(2)} m`);
  });
});

test('bridges meet the ground at both ends', () => {
  for (const b of [BRIDGE, ROAD_BRIDGE]) for (const s of [-1, 1]) {
    const x = b.x + (Math.sin(b.rotation) * b.length * s) / 2, z = b.z + (Math.cos(b.rotation) * b.length * s) / 2;
    assert.ok(Math.abs(t.heightAt(x, z) - b.y) < 0.6, `${t.heightAt(x, z).toFixed(2)} instead of ${b.y} at ${x.toFixed(0)}, ${z.toFixed(0)}`);
  }
});

test('people and spots stand on dry, level ground with room around them', () => {
  for (const [id, p] of [...Object.entries(PEOPLE), ...Object.entries(SPOTS).filter(([id]) => id !== 'steppingStones'), ['busStop', { x: BUS_STOP.x, z: BUS_STOP.z + 1.6 }]]) {
    assert.ok(dry(p.x, p.z), `${id} stands in water`);
    assert.ok(t.slopeAt(p.x, p.z) < 16, `${id}: ${t.slopeAt(p.x, p.z).toFixed(0)} degrees`);
    if (id !== 'repeller') assert.ok(room(p.x, p.z) > 0.4, `${id}: something solid ${room(p.x, p.z).toFixed(2)} m away`);
  }
  for (const id of ['firstFight', 'firstPact', 'eggs', 'bambooClearing']) {
    const { x, z } = SPOTS[id];
    assert.ok(steepest(x, z, 4) < 15, `${id}: ${steepest(x, z, 4).toFixed(0)} degrees around it`);
  }
  for (const [x, z] of MARKERS) assert.ok(dry(x, z) && t.slopeAt(x, z) < 25);
});

test('at least 45 % of the walkable land is wild', () => {
  let land = 0, wild = 0;
  const seen = new Set();
  for (let z = -PLAYABLE; z <= PLAYABLE; z += 3) for (let x = -PLAYABLE; x <= PLAYABLE; x += 3) {
    if (!dry(x, z) || t.slopeAt(x, z) > 35) continue;
    land++;
    const r = regionAt(x, z);
    if (r) { wild++; seen.add(r.id); }
  }
  assert.equal(seen.size, REGIONS.length);
  assert.ok(wild / land >= 0.45, `${((wild / land) * 100).toFixed(1)} %`);
});

test('there is room for a fight every 25 m in the wild', () => {
  const discs = [...map.glades, ...['firstFight', 'firstPact', 'bambooClearing', 'eggs'].map((id) => [SPOTS[id].x, SPOTS[id].z])]
    .filter(([x, z]) => dry(x, z) && steepest(x, z, 4.6) <= 15 && steepest(x, z, 2.4) <= 15 && room(x, z) > 4.6);
  let all = 0, near = 0;
  for (const r of REGIONS) for (const [cx, cz, radius] of r.land) for (let dz = -radius; dz <= radius; dz += 8) for (let dx = -radius; dx <= radius; dx += 8) {
    const x = cx + dx, z = cz + dz;
    if (Math.hypot(dx, dz) > radius || regionAt(x, z) !== r || !dry(x, z) || t.slopeAt(x, z) > 30 || Math.max(Math.abs(x), Math.abs(z)) > 225) continue;
    all++;
    if (discs.some(([gx, gz]) => Math.hypot(gx - x, gz - z) <= 25)) near++;
  }
  assert.ok(near / all > 0.97, `${near} of ${all} places, ${discs.length} discs`);
});

test('the first look from the temple over the town is free', () => {
  const { start } = SPOTS, eye = [start.x - Math.sin(start.yaw) * 3, start.z - Math.cos(start.yaw) * 3], y = t.heightAt(start.x, start.z) + 2;
  const free = (x, z, h) => {
    const n = Math.ceil(Math.hypot(x - eye[0], z - eye[1]));
    for (let k = 3; k < n - 6; k++) if (t.heightAt(eye[0] + ((x - eye[0]) * k) / n, eye[1] + ((z - eye[1]) * k) / n) > y + ((h - y) * k) / n) return false;
    return true;
  };
  for (const b of BUILDINGS) if (b.id !== 'temple') assert.ok(free(b.x, b.z, b.y + 2.5), `${b.id} is hidden`);
  for (const [x, z, , h] of HALL.silos) assert.ok(free(x, z, HALL.y + h - 6), 'silo is hidden');
  assert.ok(free(BRIDGE.x, BRIDGE.z, BRIDGE.y + 1), 'the bridge is hidden');
  for (const i of map.scatterer.instances) {
    if (!/^(tree|rock|bush)\./.test(i.name)) continue;
    const top = i.y + (assetInfo(i.name).params?.height ?? 1.5) * (i.scale ?? 1);
    assert.ok(top < sightTop(i.x, i.z) + 1.5, `${i.name} at ${i.x.toFixed(0)}, ${i.z.toFixed(0)}`);
  }
});

test('the edge is made of mountains', () => {
  // Along the border the land stands above the valley floor right behind it nearly everywhere.
  let high = 0, n = 0;
  for (let a = 0; a < 360; a += 2) {
    const dx = Math.cos((a * Math.PI) / 180), dz = Math.sin((a * Math.PI) / 180), k = 254 / Math.max(Math.abs(dx), Math.abs(dz)), i = 205 / Math.max(Math.abs(dx), Math.abs(dz));
    n++;
    if (t.heightAt(dx * k, dz * k) > t.heightAt(dx * i, dz * i) + 3) high++;
  }
  assert.ok(high / n > 0.85, `${high} of ${n}`);
  for (const l of LAKES) assert.ok(Math.abs((map.waterLevelAt(l.x, l.z) ?? 0) - l.level) < 0.3, l.id);
});

test('the town keeps its people apart from the wild', () => {
  for (const [id, p] of Object.entries(PEOPLE)) if (!['chu', 'dingxiaohe', 'mashangdao'].includes(id)) assert.ok(inTown(p.x, p.z), id);
  for (const b of BUILDINGS) assert.equal(regionAt(b.x, b.z), null, b.id);
});

test('the yaoguai live beside the paths, on level lawns where one can see them', () => {
  const lawn = map.sward(), at = (x, z) => lawn.height[Math.round((z + lawn.size / 2) / (lawn.size / lawn.res)) * lawn.res + Math.round((x + lawn.size / 2) / (lawn.size / lawn.res))];
  for (const r of REGIONS) for (const [x, z] of r.at) {
    const id = `${r.id} ${x}, ${z}`, d = Math.min(...Object.values(WAYS).map((line) => lineDistance(line, x, z)));
    assert.equal(regionAt(x, z), r, id);
    assert.ok(d > 7 && d < 16, `${id}: ${d.toFixed(1)} m from a path`);
    assert.ok(dry(x, z) && steepest(x, z, 4) < 16, `${id}: ${steepest(x, z, 4).toFixed(0)} degrees`);
    assert.ok(room(x, z) > 2, `${id}: ${room(x, z).toFixed(1)} m of room`);
    for (let i = 0; i < 8; i++) assert.ok(at(x + Math.cos(i * 0.785) * 5, z + Math.sin(i * 0.785) * 5) < 0.55, `${id}: high grass`);
  }
  for (const id of ['bambooClearing', 'eggs', 'firstFight', 'firstPact']) assert.ok(at(SPOTS[id].x, SPOTS[id].z) < 0.55, id);
});

test('whoever walks a trail meets two of them or more every hundred metres', () => {
  const ground = createGround(map);
  for (const seed of ['a', 'b']) {
    const sim = new WildSim({ ground, seed, density: 1.45 }); // as on phones
    for (const [name, line] of Object.entries(TRAILS)) {
      const walk = [];
      along(line, (x, z) => { if (regionAt(x, z)) walk.push([x, z]); });
      for (let from = 0; from + 100 < walk.length; from += 50) {
        const met = sim.posts.filter((p) => { let d = Infinity; for (let i = from; i < from + 100; i += 4) d = Math.min(d, Math.hypot(p.x - walk[i][0], p.z - walk[i][1])); return d < 20; });
        assert.ok(met.length >= 2, `${seed}, ${name} from ${from} m: ${met.length}`);
      }
    }
  }
});

test('things to find: a model, a text, dry level ground, a little off the path, room to get there', () => {
  const all = [...FINDS, ...PAPERS], ids = new Set(all.map((f) => f.id));
  assert.ok(FINDS.length >= 10 && PAPERS.length >= 6 && ids.size === all.length);
  for (const f of all) {
    const d = Math.min(...Object.values(WAYS).map((line) => lineDistance(line, f.x, f.z)));
    assert.ok(d > 2 && d < 32, `${f.id}: ${d.toFixed(1)} m from a path`);
    if (f.model) assert.ok(hasAsset(f.model), f.id);
    assert.ok(map.scatterer.instances.some((i) => i.x === f.x && i.z === f.z), `${f.id} is not on the map`);
    if (!f.water) assert.ok(dry(f.x, f.z) && steepest(f.x, f.z, 1) < 14, `${f.id}: ${steepest(f.x, f.z, 1).toFixed(0)} degrees`);
    let free = 0; // sides from which one can step up to it
    for (let i = 0; i < 16; i++) { const x = f.x + Math.sin(i * 0.393) * ((f.r ?? 2.7) + 0.4), z = f.z + Math.cos(i * 0.393) * ((f.r ?? 2.7) + 0.4); if (dry(x, z) && room(x, z) > 0.4 && t.slopeAt(x, z) < 34) free++; }
    assert.ok(free >= 3, `${f.id}: ${free} of 16 sides are free`);
  }
  for (const { id, name, text } of FINDS) {
    assert.ok(name && text && [...text].length <= 44, id);
    assert.doesNotMatch(name + text, /人妖|妖人/);
  }
});

test('the road goes on into the tunnels', () => {
  for (const { y, line } of TUNNELS) for (const [x, z] of line.slice(0, 4)) assert.ok(Math.abs(t.heightAt(x, z) - y) < 0.25, `${x.toFixed(0)}, ${z.toFixed(0)}: ${(t.heightAt(x, z) - y).toFixed(2)} m`);
  for (const { x, z } of BARRIERS) assert.ok(lineDistance(ROAD, x, z) < 1);
});
