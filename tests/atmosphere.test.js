import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { WorldMap } from '../src/world/WorldMap.js';
import { CLOUD_PATCH, CLOUD_PATCH_LEVEL, sceneUniforms, SCENE_GLSL } from '../src/render/scene.js';
import { cloudFieldAt } from '../src/render/cloudField.js';
import { PRESETS } from '../src/render/presets.js';
import { CARD, airState, createAtmosphere, findFalls, leafMap, mistSpots, waterSpots, waterStones } from '../src/world/Atmosphere.js';

/** High ground with a brook that falls over its edge into a lake, a wood beside it. */
function valley() {
  const map = new WorldMap({ size: 256, seed: 3 });
  const t = map.terrain;
  t.fill(6);
  t.plateau({ x: 0, z: -80, radius: 55, height: 26, falloff: 0.2 });
  map.lake({ x: 0, z: 60, radius: 26, depth: 3 });
  map.river({ points: [[0, -100], [0, -40], [0, 0], [0, 40]], width: 6 });
  map.scatter('tree.oak', { count: 30, area: { x: -70, z: 30, radius: 30 }, spacing: 5, seed: 1 });
  map.scatter('tree.pine', { count: 12, area: { x: 80, z: 30, radius: 20 }, spacing: 5, seed: 2 });
  return map;
}
const ctxOf = (map, mobile = false, env = null) => ({ map, terrain: map.terrain, env, mobile });
const camera = (x, y, z) => { const c = new PerspectiveCamera(); c.position.set(x, y, z); c.updateMatrixWorld(); return c; };
const world = valley();

test('falls are found where the river drops: foot, height and direction', () => {
  const river = world.waters.find((w) => w.kind === 'river');
  const falls = findFalls(river.samples);
  assert.equal(falls.length, 1);
  const [f] = falls;
  assert.ok(f.drop > 14 && f.top > f.y);
  assert.ok(f.dz > 0.9 && Math.abs(f.dx) < 0.3, 'it runs south');
  assert.ok(Math.abs(f.y - world.waterLevelAt(f.x, f.z)) < 1.5, 'the foot lies at the lower water');
  assert.ok(f.pool > 1, 'level water for the foam to lie on');
  const steps = findFalls([[0, 20], [1, 12], [2, 4], [3, 3.6], [4, 3.2], [5, 2.8], [6, 2.4]].map(([x, y]) => ({ x, z: 0, y, dx: 1, dz: 0, half: 3 })));
  assert.ok(steps[0].pool < 0.5, 'none on a slope');
  const flat = Array.from({ length: 30 }, (_, i) => ({ x: i, z: 0, y: 5 - i * 0.05, dx: 1, dz: 0, half: 3 }));
  assert.deepEqual(findFalls(flat), []);
});

test('stones standing in water get foam at their waterline; sunk and dry ones do not', () => {
  const map = valley();
  const s = map.waters.find((w) => w.kind === 'river').samples[90];
  const y = map.waterLevelAt(s.x, s.z);
  map.place('rock.boulder', { x: s.x, z: s.z, y: y - 0.4, scale: 0.8, seed: 2 });
  map.place('rock.boulder', { x: s.x, z: s.z + 12, y: y - 9, scale: 0.8, seed: 2 });
  map.place('rock.boulder', { x: 60, z: -20, scale: 1, seed: 2 });
  const stones = waterStones(map);
  assert.equal(stones.length, 1);
  const [a] = stones;
  assert.ok(Math.hypot(a.x - s.x, a.z - s.z) < 1 && a.radius > 0.2 && a.radius < 2);
  assert.ok(Math.abs(a.y - y) < 1e-6 && a.fz > 0.5, 'with the flow of the river');
});

test('mist gathers over water and in hollows, rings and sparkles stay on open water', () => {
  const mist = mistSpots(world);
  assert.deepEqual(mist, mistSpots(world), 'seeded');
  assert.ok(mist.length > 8);
  assert.ok(mist.some((m) => world.waterLevelAt(m.x, m.z) > -Infinity));
  assert.ok(!mist.some((m) => m.y > 20 && world.waterDistanceAt(m.x, m.z) > 14), 'none on the dry high ground');
  const spots = waterSpots(world, { count: 60, reach: 20 });
  assert.equal(spots.length, 60);
  for (const p of spots) assert.ok(p.y - world.terrain.heightAt(p.x, p.z) >= 0.35 - 1e-6);
  assert.deepEqual(waterSpots(new WorldMap({ size: 64 }), {}), []);
});

test('leaves fall under broadleaf trees in the colour of their crowns, hardly under pines', () => {
  const { data, res, count } = leafMap(world.terrain, world.scatterer.instances);
  assert.equal(count, world.scatterer.instances.filter((i) => i.name.startsWith('tree.')).length);
  const at = (x, z) => { const i = Math.floor((x / 256 + 0.5) * res), j = Math.floor((z / 256 + 0.5) * res); return data.subarray((j * res + i) * 4, (j * res + i) * 4 + 4); };
  const oak = world.scatterer.instances.find((i) => i.name === 'tree.oak'), pine = world.scatterer.instances.find((i) => i.name === 'tree.pine');
  assert.ok(at(oak.x, oak.z)[3] > 110);
  assert.ok(at(oak.x, oak.z)[1] > at(oak.x, oak.z)[2] * 1.5, 'green to yellow');
  assert.ok(at(pine.x, pine.z)[3] < 60);
  assert.equal(at(0, 100)[3], 0);
});

test('the air follows the hour and the weather', () => {
  const noon = airState({ hour: 12, sunY: 0.8, stars: 0 }), dawn = airState({ hour: 6.3, sunY: 0.1, stars: 0.1 }), night = airState({ hour: 0, sunY: 0.7, stars: 1 });
  assert.ok(noon.mist === 0 && noon.day === 1 && noon.night === 0 && noon.rain === 0);
  assert.ok(dawn.mist > 0.9 && dawn.dawn > 0.9);
  assert.ok(night.night === 1 && night.day === 0 && night.mist > 0.2 && night.mist < 0.6);
  assert.ok(airState({ hour: 12, weather: 'misty' }).mist === 1);
  assert.equal(airState({ hour: 12, weather: 'storm', weatherAmount: 0.5 }).rain, 0.5);
  assert.ok(airState({ hour: null, sunY: 0.12, stars: 0 }).mist > 0.5, 'without a clock the low sun decides');
  assert.ok(airState({ hour: 23.9 }).mist - airState({ hour: 0.1 }).mist < 0.05, 'no jump at midnight');
});

test('the layer stays within its budget and refills only when the camera has moved on', () => {
  for (const mobile of [false, true]) {
    const layer = createAtmosphere(ctxOf(world, mobile));
    const meshes = layer.object.children;
    assert.ok(meshes.length <= 4);
    assert.ok(new Set(meshes.map((m) => m.material)).size <= 2, 'two programs');
    const tris = meshes.reduce((s, m) => s + (m.geometry.index.count / 3) * (m.geometry.instanceCount || m.geometry.attributes.aPos.count), 0);
    assert.ok(tris < (mobile ? 6000 : 12000), `${tris} triangles`);
    const near = meshes.find((m) => m.name === 'air.anchored'), rain = meshes.find((m) => m.name === 'air.rain');
    const cam = camera(0, 10, 10);
    layer.update(cam, 0.016);
    assert.equal(rain.visible, false);
    const v = near.geometry.attributes.aPos.version;
    assert.ok(near.geometry.instanceCount > 20 && near.geometry.instanceCount <= near.geometry.attributes.aPos.count);
    cam.position.x += 2;
    layer.update(cam, 0.016);
    assert.equal(near.geometry.attributes.aPos.version, v);
    cam.position.x += 20;
    layer.update(cam, 0.016);
    assert.ok(near.geometry.attributes.aPos.version > v);
    const n = near.geometry.instanceCount;
    layer.setDetail(0.6);
    layer.update(cam, 0.016);
    assert.ok(near.geometry.instanceCount < n);
    layer.dispose();
  }
});

test('the nearest cards are kept when there are more than fit', () => {
  const layer = createAtmosphere(ctxOf(world, true)), near = layer.object.children.find((m) => m.name === 'air.anchored');
  layer.update(camera(0, 10, 60), 0.016);
  const pos = near.geometry.attributes.aPos.array, data = near.geometry.attributes.aData.array;
  let rings = 0;
  for (let i = 0; i < near.geometry.instanceCount; i++) if (data[i * 4] === CARD.ring) { rings++; assert.ok(Math.hypot(pos[i * 4], pos[i * 4 + 2] - 60) < 60); }
  assert.ok(rings >= 8 && rings <= 18, `${rings} rings`);
});

test('map.atmosphere() is one layer however often it is called; options switch parts off', () => {
  const map = valley().atmosphere({ mist: 2 }).atmosphere({ leaves: 0 });
  assert.equal(map.layerBuilders.length, valley().layerBuilders.length + 1);
  assert.deepEqual(map.lifeOptions.atmosphere, { mist: 2, leaves: 0 });
  const off = Object.fromEntries(['pollen', 'seeds', 'leaves', 'fireflies', 'streaks', 'mist', 'spray', 'foam', 'rings', 'sparkles', 'rain'].map((k) => [k, 0]));
  assert.equal(createAtmosphere(ctxOf(map), off), null);
});

test('cloud shadows leave light and dark patches on the land at every daytime cover', () => {
  assert.match(SCENE_GLSL, /omCloudPatches\(xz, omCloudField\(xz\)\)/);
  for (const name of ['morning', 'day', 'afternoon', 'goldenHour']) {
    const { cover, shadow, scale } = PRESETS[name].clouds;
    assert.ok(shadow >= 0.5, `${name}: visible`);
    // A 600 m wide view: share of shaded ground, averaged over many places.
    const c = CLOUD_PATCH_LEVEL[0] - CLOUD_PATCH_LEVEL[1] * cover;
    let mixed = 0;
    for (let v = 0; v < 60; v++) {
      let dark = 0;
      for (let i = 0; i < 100; i++) dark += cloudFieldAt((((v * 137.3) % 97) * 90 + (i % 10) * 60) * (CLOUD_PATCH / scale), (((v * 71.7) % 89) * 90 + Math.floor(i / 10) * 60) * (CLOUD_PATCH / scale)) > c;
      if (dark >= 8 && dark <= 92) mixed++;
    }
    assert.ok(mixed >= 50, `${name}: ${mixed} of 60 views hold both`);
  }
});

test('shaders use the shared scene state', () => {
  const layer = createAtmosphere(ctxOf(world));
  for (const m of layer.object.children) {
    assert.equal(m.material.uniforms.uTime, sceneUniforms.uTime);
    assert.match(m.material.fragmentShader, /omGrade\(/);
    assert.match(m.material.fragmentShader, /colorspace_fragment/);
    assert.equal(m.material.depthWrite, false);
  }
});

test('a change of the wind never makes drifting things jump', () => {
  const layer = createAtmosphere(ctxOf(world)), cam = camera(0, 10, 10), d = layer.object.children[0].material.uniforms.uDrift.value;
  const before = [sceneUniforms.uTime.value, sceneUniforms.uWindStrength.value];
  sceneUniforms.uTime.value = 1000;
  sceneUniforms.uWindStrength.value = 1;
  layer.update(cam, 0.016);
  assert.ok(Math.abs(d.length() - 1000) < 1e-6);
  sceneUniforms.uWindStrength.value = 3;
  sceneUniforms.uTime.value = 1000.1;
  layer.update(cam, 0.1);
  assert.ok(Math.abs(d.length() - 1000.3) < 1e-6);
  [sceneUniforms.uTime.value, sceneUniforms.uWindStrength.value] = before;
});
