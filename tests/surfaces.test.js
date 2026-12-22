import assert from 'node:assert/strict';
import test from 'node:test';
import { SphereGeometry } from 'three';
import { SURFACES, SURFACE_NAMES, occlusion, surfaceId, surfaceUniforms } from '../src/render/surfaces.js';
import { box, merge, uvSphere } from '../src/modeler/index.js';
import { makeMaterial } from '../src/render/materials.js';
import { creatureGeometry } from '../src/world/wildlifeRender.js';

test('surfaces have numbers, unknown names are refused', () => {
  assert.equal(surfaceId(undefined), 0);
  assert.equal(SURFACE_NAMES[surfaceId('enamel')], 'enamel');
  assert.throws(() => surfaceId('velvetine'), /unknown surface/);
  assert.equal(surfaceUniforms.uOmSurfaces.value.length, 96);
  assert.equal(surfaceUniforms.uOmSurfaces.value[surfaceId('iron') * 3].x, SURFACES.iron.spec);
});

test('a material with a surface has its own program, one without stays as it was', () => {
  const plain = makeMaterial({ color: '#ffffff' }, { vertexColors: true }), iron = makeMaterial({ color: '#ffffff', surface: 'iron' }, { vertexColors: true }), clay = makeMaterial({ color: '#ffffff', surface: 'clay' }, { vertexColors: true });
  assert.equal(plain.userData.lit.uOmSurface, undefined);
  assert.equal(iron.userData.lit.uOmSurface.value, surfaceId('iron'));
  assert.notEqual(plain.customProgramCacheKey(), iron.customProgramCacheKey());
  assert.equal(clay.customProgramCacheKey(), iron.customProgramCacheKey());
});

test('occlusion: an open ball is light on top and dark where it meets the ground', () => {
  const g = new SphereGeometry(0.5, 24, 16).translate(0, 0.5, 0), P = g.attributes.position.array, ao = occlusion({ position: P, normal: g.attributes.normal.array, index: g.index.array });
  let top = 0, low = 0;
  ao.forEach((v, i) => { assert.ok(v >= 0 && v <= 1); if (P[i * 3 + 1] > 0.99) top = v; if (P[i * 3 + 1] < 0.01) low = v; });
  assert.ok(top > 0.97, `top ${top}`);
  assert.ok(low < 0.75, `low ${low}`);
});

test('creature geometry carries the surface of every face and splits corners between two', () => {
  const m = merge([box({ size: 0.4 }).material({ surface: 'iron' }), uvSphere({ radius: 0.2, segments: 8, rings: 6 }).translate(0, 0.6, 0).material({ surface: 'fur' })]);
  const rig = creatureGeometry(m).getAttribute('aRig'), seen = new Set();
  for (let i = 0; i < rig.count; i++) seen.add(rig.getZ(i));
  assert.deepEqual([...seen].sort((a, b) => a - b), [surfaceId('fur'), surfaceId('iron')].sort((a, b) => a - b));
  assert.equal(creatureGeometry(box()).userData.surfaces, false);
});
