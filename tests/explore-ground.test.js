// Explorer: what the walker meets on a map (src/explore/collision.js, ground.js and the parts of physics.js
// that use them), the catalog viewpoints on the real maps, and the automatic desktop level.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, mapById } from '../src/explore/catalog.js';
import { PropGrid, WALKER_RADIUS, instanceCircles } from '../src/explore/collision.js';
import { groundOf, hasCutEdge, isDry, nearestDry } from '../src/explore/ground.js';
import { AutoLevel } from '../src/explore/perf.js';
import {
  FLY, WALK, createFlyState, createWalkState, flyRadius, orbitPivot, placeWalker, stepFly, stepWalk,
} from '../src/explore/physics.js';
import { modeKeys } from '../src/explore/ui.js';
import { WorldMap } from '../src/world/WorldMap.js';

const DT = 1 / 60;
const EAST = -Math.PI / 2;
const flat = (size = 200, extra = {}) => ({
  size, heightAt: () => 0, waterAt: () => -Infinity,
  inBounds: (x, z, m = 0) => Math.abs(x) <= size / 2 - m && Math.abs(z) <= size / 2 - m, ...extra,
});
const tree = (x, z, radius = 0.7) => ({ name: 'tree.oak', x, y: 0, z, scale: 1, radius });
const circlesOf = (inst) => { const out = []; instanceCircles(inst, (x, z, r) => out.push([x, z, r])); return out; };

test('instanceCircles: trunks, rocks and arches collide; plants and low props do not', () => {
  assert.ok(circlesOf(tree(0, 0))[0][2] < 0.7, 'the trunk is thinner than the footprint');
  assert.equal(circlesOf({ name: 'rock.boulder', x: 0, z: 0, scale: 1, radius: 1.2 }).length, 1);
  for (const name of ['bush.round', 'flower.daisy', 'grass.tuft', 'rock.small', 'rock.slab', 'log.fallen']) {
    assert.equal(circlesOf({ name, x: 0, z: 0, scale: 1, radius: 1 }).length, 0, name);
  }
  assert.equal(circlesOf({ name: 'rock.boulder', x: 0, z: 0, scale: 0.3, radius: 0.35 }).length, 0, 'stepped over');
  const legs = circlesOf({ name: 'rock.arch', x: 10, z: 0, scale: 2, radius: 9, rotation: Math.PI / 2 });
  assert.equal(legs.length, 2);
  assert.ok(Math.abs(legs[0][1] - 7.4) < 0.01 && Math.abs(legs[1][1] + 7.4) < 0.01, 'turned with the instance');
});

test('walk: stops at a trunk, slides around it, never ends up inside', () => {
  const props = new PropGrid([tree(10, 0), tree(20, 0.3)], 200);
  assert.equal(props.count, 2);
  const g = flat(200, { props });
  const s = placeWalker(createWalkState(), g, 0, 0.05);
  let closest = Infinity;
  for (let i = 0; i < 60 * 8; i++) {
    stepWalk(s, { forward: 1, run: true, yaw: EAST }, DT, g);
    closest = Math.min(closest, Math.hypot(s.x - 10, s.z), Math.hypot(s.x - 20, s.z - 0.3));
  }
  assert.ok(closest >= 0.7 * 0.65 + WALKER_RADIUS - 1e-3, `closest ${closest}`);
  assert.ok(s.x > 25, `went around both trees: x = ${s.x}`);
  // Slow frames do not tunnel through.
  const t = placeWalker(createWalkState(), g, 8, 0);
  for (let i = 0; i < 4; i++) {
    stepWalk(t, { forward: 1, run: true, yaw: EAST }, 0.2, g);
    assert.ok(Math.hypot(t.x - 10, t.z) > 0.7);
  }
  // Starting inside a rock frees the walker.
  const boulder = flat(200, { props: new PropGrid([{ name: 'rock.boulder', x: 0, z: 0, scale: 1, radius: 3 }], 200) });
  const inside = placeWalker(createWalkState(), boulder, 0.5, 0);
  assert.ok(Math.hypot(inside.x, inside.z) >= 3 * 0.8);
});

test('walk: a soft stop well inside a cut edge', () => {
  const g = flat(400, { margin: 40 });
  const s = placeWalker(createWalkState(), g, 120, 0);
  let maxBrake = 0, prev = 0;
  for (let i = 0; i < 60 * 30; i++) {
    stepWalk(s, { forward: 1, run: true, yaw: EAST }, DT, g);
    if (i > 60) maxBrake = Math.max(maxBrake, prev - s.speed);
    prev = s.speed;
  }
  assert.ok(s.x <= 160 && s.x > 155, `x = ${s.x}`);
  assert.ok(maxBrake < 0.3, `no sudden stop: ${maxBrake} m/s in one frame`);
});

test('walk: a stream stepping down cell by cell is waded, without flips or jumps of the eye', () => {
  // 45 degrees, water 1.5 m deep on average, stored in steps of 1 m along x.
  const heightAt = (x) => x;
  const g = { ...flat(200), heightAt, waterAt: (x) => Math.round(x) + 1.5 };
  const s = placeWalker(createWalkState(), g, -20, 0);
  let flips = 0, was = s.swimming, jump = 0, y0 = null, y1 = null;
  for (let i = 0; i < 60 * 6; i++) {
    stepWalk(s, { forward: 1, yaw: EAST }, DT, g);
    if (s.swimming !== was) { flips++; was = s.swimming; }
    const y = s.y + s.viewOffset + s.lift;
    if (y0 !== null && i > 30) jump = Math.max(jump, Math.abs(y - 2 * y1 + y0));
    y0 = y1; y1 = y;
  }
  assert.ok(flips <= 1, `${flips} swim/walk changes`);
  assert.ok(jump < 0.08, `eye accelerates by at most ${jump} m per frame`);
});

test('fly: rises over a hill ahead smoothly; map limits', () => {
  const hill = { ...flat(800), heightAt: (x) => 30 / (1 + Math.exp(-(x - 60) / 8)) };
  const s = createFlyState(0, 2, 0);
  let least = Infinity, acc = 0, y0 = null, y1 = null;
  for (let i = 0; i < 60 * 5; i++) {
    stepFly(s, { forward: 1, yaw: EAST, speed: 25 }, DT, hill);
    least = Math.min(least, s.y - hill.heightAt(s.x));
    if (y0 !== null) acc = Math.max(acc, Math.abs(s.y - 2 * y1 + y0));
    y0 = y1; y1 = s.y;
  }
  assert.ok(least >= FLY.hardClearance && least > 0.9, `least clearance ${least}`);
  assert.ok(acc < 0.06, `no jerk: ${acc} m per frame^2`);
  const small = flat(100, { ceiling: 90, flyRadius: 70 });
  assert.equal(flyRadius(small), 70);
  assert.equal(flyRadius(flat(100)), 100 * FLY.radius);
  const u = createFlyState(0, 20, 0);
  for (let i = 0; i < 600; i++) stepFly(u, { forward: 1, up: 1, speed: 100 }, DT, small);
  assert.equal(u.y, 90);
  assert.ok(Math.hypot(u.x, u.z) <= 70 + 1e-6);
});

test('orbitPivot: always on the view ray, so entering orbit never turns the view', () => {
  const g = flat(800);
  for (const [dy, hit] of [[-0.5, true], [-0.001, false], [0.4, false], [-1, true]]) {
    const len = Math.hypot(dy, 1), d = [0, dy / len, -1 / len];
    const p = orbitPivot(5, 30, 7, ...d, g, 600);
    assert.equal(p.hit, hit, `dy ${dy}`);
    const t = p.distance;
    assert.ok(t >= 1.5 && t <= 600);
    assert.ok(Math.hypot(p.x - 5 - d[0] * t, p.y - 30 - d[1] * t, p.z - 7 - d[2] * t) < 0.05, `on the ray for dy ${dy}`);
  }
});

test('nearestDry: the closest shore, from water and from outside the map', () => {
  const lake = flat(400, { heightAt: (x) => (x < 50 ? -5 : 1), waterAt: (x) => (x < 50 ? 0 : -Infinity) });
  const s = nearestDry(lake, 0, 10);
  assert.ok(isDry(lake, s.x, s.z) && s.x > 49 && s.x < 60);
  const o = nearestDry(lake, 900, 0);
  assert.ok(o.x > 180 && o.x <= 197, `x = ${o.x}`);
  assert.equal(nearestDry(flat(100, { heightAt: () => -5, waterAt: () => 0 }), 0, 0), null);
});

test('catalog: walk viewpoints stand on dry, free ground; the camera clears ground and water', async () => {
  for (const m of MAPS) {
    const mod = await mapById(m.id).load();
    const map = new WorldMap(mod.config || {});
    await mod.default(map);
    const g = groundOf(map);
    assert.ok(g.ceiling > map.terrain.minMax().max + 100, m.id);
    assert.equal(g.margin !== undefined, hasCutEdge(map));
    const views = [...(m.viewpoints || [])];
    if (map.viewOptions) views.push({ name: 'default', position: map.viewOptions.position, target: map.viewOptions.target });
    for (const v of views) {
      const [x, y, z] = v.position, label = `${m.id} ${v.name}`;
      const h = g.heightAt(x, z), top = Math.max(h, g.waterAt(x, z));
      if (y !== null) assert.ok(y - top >= 1.5, `${label}: ${(y - top).toFixed(1)} m above ground / water`);
      if (v.mode !== 'walk') continue;
      assert.ok(g.waterAt(x, z) - h < 0.3, `${label}: in the water`);
      assert.ok(g.inBounds(x, z, g.margin ?? WALK.margin), `${label}: outside the walkable area`);
      const free = { x: 0, z: 0 };
      assert.ok(!g.props.resolve(x, z, free) || Math.hypot(free.x - x, free.z - z) < 1, `${label}: inside a tree or rock`);
    }
  }
});

test('AutoLevel: one step down below 27 fps, up only with headroom and never after a step down', () => {
  const run = (a, ms, seconds, gpu = null) => {
    const out = [];
    for (let t = 0; t < seconds * 1000; t += ms) { const l = a.push(ms, gpu); if (l) out.push(l); }
    return out;
  };
  const a = new AutoLevel('medium');
  assert.deepEqual(run(a, 1000 / 30, 20), [], 'a 30 Hz display is not slow');
  assert.deepEqual(run(a, 60, 4), ['low']);
  assert.deepEqual(run(a, 60, 20), [], 'nothing below low');
  assert.deepEqual(run(a, 1000 / 60, 30), [], 'no way back up');
  const b = new AutoLevel('medium');
  assert.deepEqual(run(b, 1000 / 60, 20, 14), [], 'the GPU is nearly full');
  assert.deepEqual(run(b, 1000 / 60, 20, 5), ['high'], 'at most high');
  const c = new AutoLevel('high');
  for (let i = 0; i < 170; i++) assert.equal(c.push(i === 90 ? 900 : 1000 / 60), null, 'one hitch is no reason');
});

test('modeKeys: every mode explains its own controls', () => {
  const text = (mode, touch) => modeKeys(mode, touch).map((r) => `${r.keys.join('')}${r.text}`).join(' ');
  assert.match(text('walk', false), /Shift奔跑.*空格跳跃/);
  assert.match(text('fly', false), /空格上升.*Q下降/);
  assert.match(text('orbit', false), /拖动鼠标旋转.*滚轮缩放/);
  assert.match(text('orbit', true), /单指拖动旋转.*双指缩放/);
  assert.match(text('fly', true), /左侧拖动移动/);
});
