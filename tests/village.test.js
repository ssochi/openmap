import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assetInfo, assetParts, buildAsset, listAssets } from '../src/assets/index.js';

const KIT = [...listAssets('village.'), ...listAssets('bridge.jetty'), ...listAssets('plant.croprow')].map((a) => a.name);
const BIG = { 'village.cottage': 3500, 'village.barn': 3500, 'village.shed': 3500, 'village.windmill': 3500, 'village.stall': 900 };
const tris = (parts) => parts.reduce((s, { geometry: g }) => s + (g.index ? g.index.count : g.attributes.position.count) / 3, 0);
const bounds = (parts) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { geometry: g } of parts) ['x', 'y', 'z'].forEach((a, i) => { lo[i] = Math.min(lo[i], g.boundingBox.min[a]); hi[i] = Math.max(hi[i], g.boundingBox.max[a]); });
  return { lo, hi };
};

test('village kit: every model is in budget, drops triangles per level and keeps its size', () => {
  assert.ok(KIT.length >= 22);
  for (const name of KIT) for (const seed of [1, 2]) {
    const levels = [0, 1, 2].map((l) => assetParts(name, { seed }, l)), n = levels.map(tris);
    assert.ok(n[0] <= (BIG[name] ?? 750), `${name}: ${n[0]} triangles`);
    assert.ok(n[1] < n[0] && n[2] < n[1], `${name}: levels ${n}`);
    assert.ok(n[2] <= 180, `${name}: level 2 has ${n[2]} triangles`);
    const a = bounds(levels[0]), b = bounds(levels[2]);
    for (const i of [0, 1, 2]) assert.ok(Math.abs(b.hi[i] - a.hi[i]) < 0.85 && Math.abs(b.lo[i] - a.lo[i]) < 0.85, `${name}: level 2 has another size on axis ${i}: ${a.lo[i]}..${a.hi[i]} / ${b.lo[i]}..${b.hi[i]}`);
    assert.ok(assetInfo(name).settle, `${name} belongs to the settlement layer`);
    for (const { geometry: g } of levels[0]) for (const v of g.attributes.position.array) assert.ok(Number.isFinite(v), name);
  }
});

test('village kit: the same seed gives the same model, another seed another one', () => {
  const print = (name, seed) => buildAsset(name, { seed, moss: seed === 1 ? '#6f8440' : '#6f8441' }).verts?.length ?? 0;
  assert.equal(print('village.cottage', 1), print('village.cottage', 1));
  const pos = (seed) => assetParts('village.fence', { seed }, 0)[0].geometry.attributes.position.array;
  assert.notDeepEqual([...pos(1)].slice(0, 60), [...pos(2)].slice(0, 60));
});

test('houses reach below the ground and stand on it', () => {
  for (const name of ['village.cottage', 'village.barn', 'village.shed', 'village.windmill']) {
    const { lo, hi } = bounds(assetParts(name, { seed: 1 }, 0));
    assert.ok(lo[1] < -0.5 && lo[1] > -1.2, `${name} foot ${lo[1]}`);
    assert.ok(hi[1] > 4 && hi[1] < 14, `${name} top ${hi[1]}`);
  }
});
