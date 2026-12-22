import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { WorldMap } from '../src/world/WorldMap.js';
import { MAX_MOVERS, bakeSettlement, lampLight, lampsAndSmoke, settleLayer } from '../src/world/settleLayer.js';
import { createSmoke } from '../src/world/smoke.js';

function village(opts = {}, hills = 7) {
  const map = new WorldMap({ size: 300, seed: 5 });
  map.terrain.noise({ amplitude: hills, scale: 110 });
  map.lake({ x: 62, z: 34, radius: 26, depth: 3.5 });
  const info = map.hamlet({ x: 0, z: 10, houses: 6, seed: 2, ...opts });
  return { map, info };
}
const wet = (map, o, r) => { for (let i = 0; i < 12; i++) if (map.waterLevelAt(o.x + Math.cos(i) * r, o.z + Math.sin(i) * r) > -Infinity) return true; return false; };

test('hamlet: houses stand apart, dry, near the ground, and look at the lane or the common', () => {
  const { map, info } = village();
  assert.equal(info.houses.length, 6);
  assert.ok(info.mill && info.farm && info.farm.barn && info.jetty, 'mill, farm and jetty found a place');
  const solid = [...info.houses, info.mill, info.farm.barn];
  for (const a of solid) {
    assert.ok(!wet(map, a, 3), 'dry');
    for (const b of solid) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 7.5, 'apart');
    // The foot of a house reaches 0.7 m below its floor: the ground must stay above that and below the sills.
    for (const [dx, dz] of [[2.6, 2], [-2.6, 2], [2.6, -2], [-2.6, -2]]) {
      const c = Math.cos(a.rotation), s = Math.sin(a.rotation), d = map.terrain.heightAt(a.x + dx * c + dz * s, a.z - dx * s + dz * c) - a.y;
      assert.ok(d > -0.65 && d < 0.75, `ground ${d.toFixed(2)} m off the floor`);
    }
  }
  for (const h of info.houses) {
    const goals = [[0, 10], ...info.lane], f = [Math.sin(h.rotation), Math.cos(h.rotation)];
    assert.ok(goals.some(([x, z]) => { const dx = x - h.x, dz = z - h.z, l = Math.hypot(dx, dz); return l < 18 && (dx * f[0] + dz * f[1]) / l > 0.8; }), 'faces the lane');
  }
});

test('hamlet: the same seed builds the same place, works on steep and wet ground, small and large', () => {
  const list = (m) => m.map.scatterer.instances.map((i) => [i.name, i.x, i.y, i.z, i.rotation, i.variant]);
  assert.deepEqual(list(village()), list(village()));
  assert.notDeepEqual(list(village()), list(village({ seed: 3 })));
  assert.equal(village({ houses: 1 }).info.houses.length, 1);
  assert.ok(village({ houses: 9, radius: 48 }).info.houses.length >= 6);
  assert.doesNotThrow(() => village({}, 40));
  assert.doesNotThrow(() => village({ x: 62, z: 34 }));
});

test('hamlet: nothing scattered later grows inside houses, beds or fields', () => {
  const { map, info } = village();
  map.scatter('flower.daisy', { density: 0.6, area: { x: 0, z: 10, radius: 60 } });
  map.scatter('tree.oak', { density: 0.05, area: { x: 0, z: 10, radius: 60 } });
  for (const i of map.scatterer.instances) {
    if (i.settle) continue;
    for (const h of info.houses) assert.ok(Math.hypot(i.x - h.x, i.z - h.z) > (i.name === 'tree.oak' ? 3.5 : 1.9), `${i.name} in a house`);
  }
  const { x, z } = info.farm;
  assert.equal(map.scatterer.instances.filter((i) => !i.settle && Math.hypot(i.x - x, i.z - z) < 4).length, 0);
});

test('farm: rows of crops follow the ground between walls', () => {
  const map = new WorldMap({ size: 200, seed: 2 });
  map.terrain.noise({ amplitude: 6, scale: 90 });
  const f = map.farm({ x: 10, z: -5, rotation: 0.4 });
  const rows = map.scatterer.instances.filter((i) => i.name === 'plant.croprow');
  assert.ok(f.barn && f.rows >= 12 && rows.length === f.rows * 8);
  for (const r of rows) assert.ok(Math.abs(r.y - map.terrain.heightAt(r.x, r.z)) < 0.35, 'on the ground');
  assert.ok(map.scatterer.instances.filter((i) => i.name === 'village.wall').length >= 6);
});

test('settlement layer: one draw, levels by distance, a new index only after real motion', () => {
  const { map } = village();
  const inst = map.scatterer.instances.filter((i) => i.settle), baked = bakeSettlement(inst);
  assert.equal(baked.objects.length, inst.length);
  assert.ok(baked.movers.length >= 2 && baked.movers.length <= MAX_MOVERS);
  for (const o of baked.objects) {
    assert.equal(o.levels.length, 3);
    for (const l of o.levels) assert.ok(l.solid <= l.count && l.start + l.count <= baked.index.length);
  }
  let top = 0;
  for (const i of baked.index) top = Math.max(top, i);
  assert.equal(top + 1, baked.position.length / 3);

  for (const [mobile, budget] of [[true, 40000], [false, 160000]]) {
    const layer = settleLayer({ map, env: null, mobile });
    const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 2000);
    const look = (x, y, z, tx, ty, tz) => { camera.position.set(x, y, z); camera.lookAt(tx, ty, tz); camera.updateMatrixWorld(); layer.update(camera, 0.016, {}); return layer.view.n / 3; };
    let most = 0;
    for (let a = 0; a < 12; a++) most = Math.max(most, look(Math.cos(a) * 30, 6, 10 + Math.sin(a) * 30, 0, 2, 10), look(0, 3, 10, Math.cos(a) * 9, 3, 10 + Math.sin(a) * 9));
    assert.ok(most > 5000 && most < budget, `${most} triangles in view (mobile ${mobile})`);
    const far = look(0, 40, 260, 0, 0, 0);
    assert.ok(far < 12000 && far > 200, `${far} triangles from afar`);
    const version = layer.view.attribute.version;
    look(0.3, 40, 260, 0, 0, 0);
    assert.equal(layer.view.attribute.version, version, 'small motion keeps the index');
    look(0, 40, 260, 0, 40, 500);
    assert.equal(layer.view.n, 0, 'nothing behind the camera');
    layer.dispose();
  }
});

test('smoke: chimneys, fires and lamps share one mesh; hand-placed houses smoke too', () => {
  const map = new WorldMap({ size: 128 });
  map.place('village.cottage', { x: 0, z: 0 });
  map.place('village.lantern', { x: 6, z: 3 });
  map.smoke({ x: 9, z: 9, above: 0.5, height: 5 });
  const { smokes, halos } = lampsAndSmoke(map, map.scatterer.instances);
  assert.equal(smokes.length, 2);
  assert.equal(halos.length, 2);
  assert.ok(smokes[1].y > 4, 'at the top of the chimney');
  const phone = createSmoke(smokes, halos, { mobile: true }), desk = createSmoke(smokes, halos);
  assert.ok(phone.geometry.instanceCount < desk.geometry.instanceCount && phone.geometry.instanceCount <= 24);
  assert.equal(createSmoke([], []), null);
  assert.equal(settleLayer({ map: new WorldMap({ size: 64 }), env: null, mobile: false }), null);
});

test('lamps: dark by day, lit at night and at dusk', () => {
  const u = (stars, sun, y) => ({ uStars: { value: stars }, uSunColor: { value: { r: sun, g: sun, b: sun } }, uSunDir: { value: { y } } });
  assert.equal(lampLight(u(0, 2.4, 0.7)), 0);
  assert.equal(lampLight(u(1, 0.5, 0.6)), 1);
  assert.ok(lampLight(u(0.55, 0.6, 0.1)) > 0.8);
});
