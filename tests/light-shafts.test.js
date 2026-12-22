import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldMap } from '../src/world/WorldMap.js';
import { createLightShafts, shaftDisplayLift, shaftFeet } from '../src/world/LightShafts.js';
import { resetShaderTier, setShaderFlag, setShaderTier } from '../src/render/tier.js';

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

test('beams are as strong on a phone canvas as after the desktop post pass', () => {
  const enc = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  const dec = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const screen = (s, d) => s + d * (1 - s);
  for (const bg of [48, 89, 137, 180]) for (const s of [0.01, 0.03, 0.07, 0.14, 0.3]) {
    const desktop = enc(screen(s, dec(bg / 255))) * 255, phone = screen(shaftDisplayLift(s), bg / 255) * 255;
    assert.ok(Math.abs(phone - desktop) < 12, `background ${bg}, beam ${s}: ${phone.toFixed(0)} vs ${desktop.toFixed(0)}`);
  }
  assert.ok(shaftDisplayLift(1) <= 1);
});

test('the beam shader follows the grade fold and fades near the camera per fragment', () => {
  const { terrain } = flat();
  const full = createLightShafts(terrain).material;
  setShaderTier('mobile');
  setShaderFlag('GRADE_FOLD', true);
  const phone = createLightShafts(terrain).material;
  resetShaderTier();
  assert.ok(phone.fragmentShader.includes('#define OM_GRADE_FOLD') && !full.fragmentShader.includes('#define OM_GRADE_FOLD'));
  assert.ok(!/colorspace_fragment/.test(phone.fragmentShader), 'the beam colour itself is never encoded');
  assert.match(full.fragmentShader, /length\(vToCam\)/);
  assert.ok(!/smoothstep\(2\.5/.test(full.vertexShader));
});
