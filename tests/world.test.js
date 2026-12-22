import test from 'node:test';
import { createBackdrop } from '../src/world/Backdrop.js';
import assert from 'node:assert/strict';
import { WorldMap } from '../src/world/WorldMap.js';
import { Terrain, makeBrush } from '../src/world/Terrain.js';
import { defineAsset } from '../src/assets/index.js';
import { box } from '../src/modeler/index.js';

defineAsset('test.box', { radius: 1, build: () => box({ size: 1 }).toGround() });
defineAsset('tree.testbox', { radius: 1.5, build: () => box({ size: [1, 4, 1] }).toGround() });

const near = (a, b, eps, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} expected ~${b}, got ${a}`);

test('brushes', () => {
  const circle = makeBrush({ x: 10, z: 0, radius: 20, falloff: 0.5 }, 200);
  assert.equal(circle.weight(10, 0), 1);
  assert.equal(circle.weight(10, 9), 1);
  near(circle.weight(10, 15), 0.5, 0.01);
  assert.equal(circle.weight(10, 21), 0);
  const rect = makeBrush({ rect: [0, 0, 10, 10] }, 200);
  assert.equal(rect.weight(5, 5), 1);
  assert.equal(rect.weight(11, 5), 0);
  const line = makeBrush({ points: [[0, 0], [100, 0]], width: 10, falloff: 0 }, 200);
  assert.equal(line.weight(50, 4), 1);
  assert.equal(line.weight(50, 6), 0);
  const poly = makeBrush({ polygon: [[0, 0], [10, 0], [10, 10], [0, 10]] }, 200);
  assert.equal(poly.weight(5, 5), 1);
  assert.equal(poly.weight(15, 5), 0);
});

test('terrain sculpting and queries', () => {
  const t = new Terrain({ size: 100, resolution: 101 });
  t.fill(5);
  near(t.heightAt(12.3, -40.7), 5, 1e-6);
  t.hill({ x: 0, z: 0, radius: 20, height: 10 });
  near(t.heightAt(0, 0), 15, 1e-6);
  near(t.heightAt(30, 0), 5, 1e-6);
  t.apply((x) => x * 0.5, { rect: [-50, -50, 50, 50] }); // 26.57 degree ramp
  near(t.heightAt(10.5, 3.2), 5.25, 1e-4);
  near(t.slopeAt(0, 0), 26.565, 0.01);
  assert.ok(t.normalAt(0, 0).x < 0);
  t.plateau({ x: 20, z: 20, radius: 10, height: 40, falloff: 0.2 });
  near(t.heightAt(20, 20), 40, 1e-6);
  t.paint('dirt', { x: -20, z: -20, radius: 8, falloff: 0 });
  assert.equal(t.layerAt('dirt', -20, -20), 1);
  assert.equal(t.grassAt(-20, -20), 0);
  assert.ok(t.grassAt(-40, 30) > 0.9);
  const g = t.toGeometry();
  assert.equal(g.attributes.position.count, 101 * 101);
  assert.equal(g.index.count, 100 * 100 * 6);
});

test('noise is deterministic per seed', () => {
  const a = new Terrain({ size: 64, resolution: 65, seed: 3 }).noise({ amplitude: 10, scale: 30 });
  const b = new Terrain({ size: 64, resolution: 65, seed: 3 }).noise({ amplitude: 10, scale: 30 });
  const c = new Terrain({ size: 64, resolution: 65, seed: 4 }).noise({ amplitude: 10, scale: 30 });
  assert.deepEqual(a.heights, b.heights);
  assert.notDeepEqual(a.heights, c.heights);
  const { min, max } = a.minMax();
  assert.ok(max > 1 && min < -1 && max < 10.01 && min > -10.01);
});

test('lake digs a basin that holds its water', () => {
  const map = new WorldMap({ size: 200, seed: 5 });
  map.terrain.fill(10).noise({ amplitude: 2, scale: 60 }).apply((x, z, h) => h + x * 0.04);
  const lake = map.lake({ x: 0, z: 0, radius: 30, depth: 4, irregularity: 0.2 });
  assert.ok(lake, 'lake created');
  assert.equal(lake.touchesEdge, false, 'water must not spill to the map edge');
  near(lake.area, Math.PI * 30 * 30, Math.PI * 30 * 30 * 0.45, 'lake area');
  assert.ok(map.waterLevelAt(0, 0) === lake.level);
  assert.ok(map.terrain.heightAt(0, 0) < lake.level - 2, 'centre is deep');
  assert.equal(map.waterLevelAt(80, 80), -Infinity);
  assert.equal(map.waterDistanceAt(0, 0), 0);
  assert.ok(map.waterDistanceAt(80, 0) > 30 && map.waterDistanceAt(80, 0) < 60);
  assert.ok(map.terrain.layerAt('sand', 0, 0) < 0.01);
  const d = map.describe();
  assert.equal(d.waters.length, 1);
});

test('sea and island', () => {
  const map = new WorldMap({ size: 200, seed: 2 });
  map.terrain.fill(6).island({ margin: 40, depth: 5 });
  const sea = map.sea(0);
  assert.ok(sea.area > 2000);
  assert.equal(map.waterLevelAt(0, 0), -Infinity);
  assert.equal(map.waterLevelAt(99, 99), 0);
});

test('scatter obeys rules and is deterministic', () => {
  const make = () => {
    const map = new WorldMap({ size: 200, seed: 9 });
    map.terrain.fill(5).hill({ x: 60, z: 60, radius: 30, height: 40 });
    map.lake({ x: -40, z: -40, radius: 25, depth: 3 });
    map.scatter('tree.testbox', { density: 0.02, spacing: 5, slope: [0, 15], seed: 1 });
    return map;
  };
  const map = make();
  const list = map.scatterer.instances;
  assert.ok(list.length > 200 && list.length < 800, `count ${list.length}`);
  for (const i of list) {
    assert.ok(map.terrain.slopeAt(i.x, i.z) <= 15.01);
    assert.equal(map.waterLevelAt(i.x, i.z), -Infinity);
    near(i.y, map.terrain.heightAt(i.x, i.z), 1e-6);
  }
  for (let a = 0; a < list.length; a++) {
    for (let b = a + 1; b < list.length; b++) {
      assert.ok(Math.hypot(list[a].x - list[b].x, list[a].z - list[b].z) >= 4.999);
    }
  }
  const again = make().scatterer.instances;
  assert.deepEqual(list.map((i) => [i.x, i.z, i.scale]), again.map((i) => [i.x, i.z, i.scale]));

  const n = map.scatter('test.box', { count: 40, nearWater: [0.5, 4], seed: 2 });
  assert.equal(n, 40);
  for (const i of map.scatterer.instances.slice(-40)) {
    const d = map.waterDistanceAt(i.x, i.z);
    assert.ok(d >= 0.5 && d <= 4);
  }
  const floating = map.scatter('test.box', { count: 10, underwater: true, float: true, depth: [0.3, 10], seed: 3 });
  assert.equal(floating, 10);
  for (const i of map.scatterer.instances.slice(-10)) near(i.y, map.waterLevelAt(i.x, i.z), 1e-6);
  const inArea = map.scatter('test.box', { count: 25, area: { x: 50, z: -50, radius: 20 }, seed: 4 });
  assert.equal(inArea, 25);
  for (const i of map.scatterer.instances.slice(-25)) assert.ok(Math.hypot(i.x - 50, i.z + 50) <= 20);
});

test('place aligns and sinks', () => {
  const map = new WorldMap({ size: 100, seed: 1 });
  map.terrain.fill(3);
  const inst = map.place('test.box', { x: 10, z: 10, sink: 0.5, scale: 2 });
  near(inst.y, 2, 1e-6);
  assert.equal(map.scatterer.isFree(10, 10, 0.5), false);
  assert.equal(map.scatterer.isFree(40, 40, 0.5), true);
});

test('recipes populate their area deterministically', () => {
  const make = () => {
    const map = new WorldMap({ size: 300, seed: 3 });
    map.terrain.fill(4);
    map.terrain.noise({ amplitude: 2, scale: 80, seed: 1 });
    map.lake({ x: 60, z: 60, radius: 30, depth: 3 });
    const area = { x: -70, z: -70, radius: 50 };
    return {
      map,
      forest: map.forest({ area, kind: 'mixed', seed: 1 }),
      meadow: map.meadow({ area: { x: 60, z: -60, radius: 40 }, seed: 1 }),
      shore: map.shore({ seed: 1 }),
      rocks: map.rocks({ area: { x: -60, z: 70, radius: 40 }, density: 3, seed: 1 }),
    };
  };
  const a = make(), b = make();
  assert.ok(a.forest.trees > 40, `trees ${a.forest.trees}`);
  assert.ok(a.forest.ferns > 0 && a.forest.bushes > 0);
  assert.ok(Object.values(a.meadow).reduce((s, n) => s + n, 0) > 100);
  assert.ok(a.shore.reeds > 10, `reeds ${a.shore.reeds}`);
  assert.ok(Object.values(a.rocks).reduce((s, n) => s + n, 0) > 10);
  assert.deepEqual(a.map.scatterer.counts(), b.map.scatterer.counts());
  // Trees stay inside the brush and out of the water.
  for (const inst of a.map.scatterer.instances.filter((i) => i.name.startsWith('tree.'))) {
    assert.ok(Math.hypot(inst.x + 70, inst.z + 70) <= 51);
    assert.equal(a.map.waterLevelAt(inst.x, inst.z), -Infinity);
  }
});

test('mountains merge into ranges and stay deterministic', () => {
  const make = (stack) => {
    const t = new Terrain({ size: 512, resolution: 129, seed: 3 });
    t.mountain({ x: -40, z: 0, radius: 120, height: 80, seed: 1, stack });
    t.mountain({ x: 40, z: 0, radius: 120, height: 80, seed: 2, stack });
    return t;
  };
  const a = make(false), b = make(false), c = make(true);
  assert.deepEqual(a.heights, b.heights);
  const max = (t) => t.heights.reduce((m, h) => Math.max(m, h), -Infinity);
  // Merged: about one mountain high. Stacked: clearly higher where they overlap.
  assert.ok(max(a) > 55 && max(a) < 110, `merged height ${max(a)}`);
  assert.ok(max(c) > max(a) + 15, `stacked ${max(c)} vs merged ${max(a)}`);
  assert.ok(a.heights.every(Number.isFinite));
});

test('backdrop builds layered ranges outside the map', () => {
  const build = () => createBackdrop({ size: 512, level: 2, hasSea: false, edgeHeight: () => 12 }, { layers: 3, seed: 4, snowLine: 300 });
  const g = build();
  const ranges = g.children.filter((m) => m.name.startsWith('backdrop-range'));
  assert.equal(ranges.length, 3);
  assert.ok(g.children.some((m) => m.name === 'backdrop-ground'));
  let top = -Infinity;
  for (const m of g.children) {
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      assert.ok(Number.isFinite(p.getX(i)) && Number.isFinite(p.getY(i)) && Number.isFinite(p.getZ(i)));
      // Nothing reaches into the square map, except the first row of the ground: it runs on well below the border.
      const under = m.name === 'backdrop-ground' && p.getY(i) < 12 - 8;
      assert.ok(under || Math.max(Math.abs(p.getX(i)), Math.abs(p.getZ(i))) >= 255.9);
      top = Math.max(top, p.getY(i));
    }
  }
  assert.ok(top > 150, `crest ${top}`);
  // Farther layers are hazier; the build is deterministic.
  const haze = g.userData.layers.map((l) => l.haze);
  assert.ok(haze[0] < haze[1] && haze[1] < haze[2]);
  assert.deepEqual(build().children[0].geometry.attributes.position.array, g.children[0].geometry.attributes.position.array);
  // With a sea there is no land ring.
  const s = createBackdrop({ size: 512, level: 0, hasSea: true }, { layers: 2 });
  assert.ok(!s.children.some((m) => m.name === 'backdrop-ground'));
});

test('map.layer(): built after the world, updated every frame, told about start and detail', async () => {
  const { WorldMap } = await import('../src/world/WorldMap.js');
  const { Object3D, PerspectiveCamera, Scene } = await import('three');
  const map = new WorldMap({ size: 64, seed: 1 }), log = [];
  map.terrain.fill(3);
  map.grass(false);
  map.layer(() => null);
  map.layer((ctx) => {
    assert.ok(Math.abs(ctx.groundAt(0, 0) - 3) < 1e-6 && ctx.waterAt(0, 0) === -Infinity && ctx.mobile === false);
    return { object: new Object3D(), update: (c, dt) => log.push(['update', dt]), start: () => log.push('start'), setDetail: (d) => log.push(d) };
  });
  const world = map.build(new Scene(), { environment: false });
  assert.equal(world.layers.length, 1);
  assert.equal(world.layers[0].object.parent, world.group);
  world.update(new PerspectiveCamera(), 0.016);
  world.start();
  world.setLayerDetail(0.6);
  assert.deepEqual(log, [['update', 0.016], 'start', 0.6]);
});
