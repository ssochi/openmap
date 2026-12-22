// Small vegetation: budgets, part counts, far levels, determinism, variety of the bushes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { assetInfo, assetLod, buildAsset, listAssets, releaseAssetCaches } from '../src/assets/index.js';

const SMALL = ['flower.daisy', 'flower.poppy', 'flower.bluebell', 'flower.wild', 'flower.foxglove', 'flower.lavender', 'fern', 'grass.tuft', 'grass.pampas',
  'reed.cattail', 'plant.clover', 'plant.broadleaf', 'plant.thistle', 'plant.tallgrass', 'mushroom.red', 'mushroom.brown', 'mushroom.glow', 'lily.pad'];
const BUSHES = ['bush.round', 'bush.berry', 'bush.flowering', 'bush.hedge', 'bush.heather', 'bush.thorn', 'bush.jungle'];
const SEEDS = [1, 2, 3, 4, 5, 6];
const tris = (m) => m.faces.reduce((s, f) => s + f.v.length - 2, 0);
const parts = (m) => new Set(m.faces.map((f) => f.mat)).size;

test('small plants: about 150 triangles, at most two materials, a far level of a few triangles', () => {
  const names = new Set(listAssets().map((a) => a.name));
  for (const name of SMALL) {
    assert.ok(names.has(name), name);
    const info = assetInfo(name);
    assert.ok(info.lodDistance >= 20 && info.lodDistance <= 40, `${name} lodDistance`);
    for (const seed of SEEDS) {
      const m = buildAsset(name, { seed }), far = assetLod(name, { seed }, 1);
      assert.ok(tris(m) >= 40 && tris(m) <= 175, `${name} #${seed}: ${tris(m)} triangles`);
      assert.ok(parts(m) <= 2, `${name}: ${parts(m)} parts`);
      assert.ok(tris(far) >= 8 && tris(far) <= (name === 'plant.tallgrass' ? 40 : 28), `${name} #${seed} far: ${tris(far)} triangles`);
      assert.equal(parts(far), 1, `${name} far parts`);
    }
  }
});

test('bushes: within budget, two materials near and one far, different silhouettes per seed', () => {
  for (const name of BUSHES) {
    for (const seed of SEEDS) {
      const m = buildAsset(name, { seed });
      assert.ok(tris(m) <= 1500 && tris(m) >= 250, `${name} #${seed}: ${tris(m)}`);
      assert.ok(parts(m) <= 2);
      const l1 = assetLod(name, { seed }, 1), l2 = assetLod(name, { seed }, 2);
      assert.ok(tris(l1) < tris(m) * 0.55 && tris(l2) < tris(l1), `${name} #${seed}: ${tris(m)} > ${tris(l1)} > ${tris(l2)}`);
      assert.equal(parts(l2), 1);
    }
  }
  const heights = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => buildAsset('bush.round', { seed }).bounds().max.y);
  assert.ok(Math.max(...heights) / Math.min(...heights) > 1.6, heights.map((h) => h.toFixed(2)).join(' '));
});

test('every plant stands on the ground, is finite, coloured and reproducible', () => {
  const all = listAssets().map((a) => a.name).filter((n) => /^(bush|flower|fern|grass|reed|plant|mushroom|lily|ground|vine)/.test(n));
  assert.ok(all.length >= 25);
  for (const name of all) {
    for (const level of [0, 1]) {
      const build = () => assetLod(name, { seed: 3 }, level);
      const verts = build().verts().map((v) => [v.p.x, v.p.y, v.p.z, v.col?.r, v.col?.g, v.col?.b]).flat();
      assert.ok(verts.every(Number.isFinite), `${name} L${level}: finite positions and colours`);
      let low = Infinity;
      for (let i = 1; i < verts.length; i += 6) low = Math.min(low, verts[i]);
      assert.ok(low > -0.011 && low < (name.startsWith('vine') ? 0.3 : 0.12), `${name} L${level}: lowest point ${low}`);
      releaseAssetCaches();
      assert.deepEqual(build().verts().map((v) => [v.p.x, v.p.y, v.p.z, v.col?.r, v.col?.g, v.col?.b]).flat(), verts, `${name} L${level} is deterministic`);
    }
  }
});

test('leaf cards of bushes face outwards (they are drawn one-sided)', () => {
  const m = buildAsset('bush.round', { seed: 2 });
  const n = new Vector3(), c = new Vector3(), centre = new Vector3(0, 0.4, 0);
  let out = 0, all = 0;
  for (const f of m.faces) {
    if (!m.materials[f.mat].alpha) continue;
    assert.notEqual(m.materials[f.mat].side, 'double');
    n.crossVectors(f.v[1].p.clone().sub(f.v[0].p), f.v[2].p.clone().sub(f.v[0].p));
    c.set(0, 0, 0);
    for (const v of f.v) c.addScaledVector(v.p, 1 / f.v.length);
    all++;
    if (n.dot(c.sub(centre)) > 0) out++;
  }
  assert.ok(all > 50 && out / all > 0.85, `${out} of ${all}`);
});
