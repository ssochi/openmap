import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldMap } from '../src/world/WorldMap.js';
import { createLightShafts, shaftFeet } from '../src/world/LightShafts.js';

const flat = () => { const m = new WorldMap({ size: 64, seed: 1 }); m.terrain.fill(3); return m; };

test('shaft feet are seeded, spaced, on the ground, inside the area and follow the mask', () => {
  const { terrain } = flat();
  const o = { area: { x: 4, z: -2, radius: 14 }, count: 9, spacing: 3, seed: 5, mask: (x) => (x > 4 ? 1 : 0) };
  const a = shaftFeet(terrain, o);
  assert.deepEqual(a, shaftFeet(terrain, o));
  assert.equal(a.length, 9);
  for (const [i, f] of a.entries()) {
    assert.ok(f.x > 4 && Math.hypot(f.x - 4, f.z + 2) <= 14);
    assert.ok(Math.abs(f.y - 3) < 1e-4);
    for (const g of a.slice(0, i)) assert.ok(Math.hypot(f.x - g.x, f.z - g.z) >= 3);
  }
  assert.notDeepEqual(a, shaftFeet(terrain, { ...o, seed: 6 }));
});

test('all beams are one instanced draw whose bounds hold every beam; no room means no mesh', () => {
  const { terrain } = flat();
  const mesh = createLightShafts(terrain, { count: 8, area: { radius: 12 } });
  assert.equal(mesh.geometry.instanceCount, 8);
  const { center, radius } = mesh.geometry.boundingSphere, foot = mesh.geometry.attributes.aFoot, size = mesh.geometry.attributes.aSize;
  for (let i = 0; i < 8; i++) assert.ok(Math.hypot(foot.getX(i) - center.x, foot.getY(i) - center.y, foot.getZ(i) - center.z) + size.getX(i) <= radius + 1e-3);
  assert.equal(mesh.material.depthWrite, false);
  assert.equal(createLightShafts(terrain, { mask: () => 0 }), null);
});

test('map.lightShafts can be called several times and gives each group its own seed', () => {
  const m = flat();
  m.lightShafts({ count: 3 }).lightShafts({ count: 4 }).lightShafts({ seed: 9 });
  assert.deepEqual(m.shaftOptions.map((o) => o.seed), [1, 2, 9]);
});
