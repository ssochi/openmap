// Shared contracts between the render / world packages: shader tier + flags, render order, shadow layers,
// and the asset stub modules that later packages fill in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SHADER_TIERS, defineBlock, getShaderFlag, getShaderTier, isMobileTier, refreshMaterials, resetShaderTier,
  setShaderFlag, setShaderTier, shaderDefines, shaderFlags, shaderKey, shaderRevision,
} from '../src/render/tier.js';
import { RENDER_ORDER, SHADOW_LAYERS } from '../src/render/order.js';

test('tier: defaults, tier switch and flags change the defines and the program key', () => {
  resetShaderTier();
  assert.deepEqual(SHADER_TIERS, ['full', 'mobile']);
  assert.equal(getShaderTier(), 'full');
  assert.equal(isMobileTier(), false);
  assert.deepEqual(shaderDefines(), {});
  assert.equal(defineBlock(), '');
  const k0 = shaderKey();
  const r0 = shaderRevision();

  assert.equal(setShaderTier('mobile'), true);
  assert.equal(setShaderTier('mobile'), false, 'no change reported for the same tier');
  assert.equal(isMobileTier(), true);
  assert.deepEqual(shaderDefines(), { OM_MOBILE: '' });
  const k1 = shaderKey();
  assert.notEqual(k1, k0);

  assert.equal(setShaderFlag('GRADE_FOLD', true), true);
  assert.equal(setShaderFlag('om_grade_fold', true), false, 'prefix and case are normalised');
  assert.equal(getShaderFlag('GRADE_FOLD'), true);
  assert.deepEqual(shaderDefines(), { OM_MOBILE: '', OM_GRADE_FOLD: '' });
  assert.equal(defineBlock(), '#define OM_MOBILE\n#define OM_GRADE_FOLD\n');
  const k2 = shaderKey();
  assert.notEqual(k2, k1);

  // Flag order never changes the key.
  setShaderFlag('ZED', true);
  const kA = shaderKey();
  setShaderFlag('ZED', false);
  setShaderFlag('GRADE_FOLD', false);
  setShaderFlag('ZED', true);
  setShaderFlag('GRADE_FOLD', true);
  assert.equal(shaderKey(), kA);
  assert.deepEqual(shaderFlags(), ['GRADE_FOLD', 'ZED']);
  assert.ok(shaderRevision() > r0);

  assert.throws(() => setShaderTier('ultra'));
  assert.throws(() => setShaderFlag('bad name', true));
  resetShaderTier();
  assert.equal(shaderKey(), k0);
  assert.deepEqual(shaderDefines(), {});
});

test('tier: refreshMaterials marks every distinct material once', () => {
  const m1 = { needsUpdate: false };
  const m2 = { needsUpdate: false };
  const depth = { needsUpdate: false };
  const objects = [{ material: m1 }, { material: [m1, m2] }, { material: m2, customDepthMaterial: depth }];
  const root = { traverse: (fn) => objects.forEach(fn) };
  assert.equal(refreshMaterials(root), 3);
  assert.equal(m1.needsUpdate, true);
  assert.equal(m2.needsUpdate, true);
  assert.equal(depth.needsUpdate, true);
  assert.equal(refreshMaterials([null, { material: null }]), 0);
});

test('render order: dense geometry first, full-screen shaders last, transparent after opaque', () => {
  const o = RENDER_ORDER;
  assert.ok(Object.isFrozen(o));
  assert.ok(o.grass <= o.terrain && o.scatter <= o.terrain);
  assert.ok(o.terrain < o.backdrop && o.backdrop < o.sky);
  assert.ok(o.sky < o.water && o.water < o.particles);
  for (const v of Object.values(o)) assert.ok(Number.isInteger(v));
});

test('shadow layers: distinct, non-zero (layer 0 stays the main camera layer), within three layer range', () => {
  const v = Object.values(SHADOW_LAYERS);
  assert.ok(Object.isFrozen(SHADOW_LAYERS));
  assert.equal(new Set(v).size, v.length);
  for (const l of v) assert.ok(Number.isInteger(l) && l > 0 && l < 32);
  assert.ok('near' in SHADOW_LAYERS && 'far' in SHADOW_LAYERS);
});

test('asset stub modules import and the library still registers its assets', async () => {
  await import('../src/assets/trees-extra.js');
  await import('../src/assets/rocks-extra.js');
  await import('../src/assets/props.js');
  const lib = await import('../src/assets/index.js');
  const names = lib.listAssets().map((a) => (typeof a === 'string' ? a : a.name));
  assert.ok(names.length > 20, `expected the built-in assets, got ${names.length}`);
  assert.ok(names.some((n) => n.startsWith('tree.')));
  assert.ok(names.some((n) => n.startsWith('rock.')));
});
