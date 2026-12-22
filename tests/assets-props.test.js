import test from 'node:test';
import assert from 'node:assert/strict';
import { assetLod, buildAsset, listAssets } from '../src/assets/index.js';

const PROPS = {
  'ruin.wall': 900, 'ruin.column': 900, 'ruin.steps': 900, 'ruin.arch': 900, 'ruin.floor': 900,
  'camp.fire': 700, 'camp.leanto': 700, 'camp.firewood': 700, 'fence.wood': 400, 'sign.post': 350,
  'bridge.plank': 950, 'marker.cairn': 800, 'stone.stepping': 500,
};
const tris = (m) => m.faces.reduce((n, f) => n + f.v.length - 2, 0);

test('props are registered, inside their budget, on the ground and deterministic', () => {
  const names = new Set(listAssets().map((a) => a.name));
  for (const [name, max] of Object.entries(PROPS)) {
    assert.ok(names.has(name), name);
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const m = buildAsset(name, { seed }), n = tris(m), b = m.bounds();
      assert.ok(n >= 150 && n <= max, `${name} #${seed}: ${n} triangles`);
      assert.ok(b.min.y <= 0.02 && b.min.y >= -0.65 && b.max.y > 0.1, `${name} #${seed}: y ${b.min.y}..${b.max.y}`);
      for (const v of m.verts()) assert.ok(Number.isFinite(v.p.x + v.p.y + v.p.z), `${name} #${seed}: bad vertex`);
    }
    const sig = (seed) => buildAsset(name, { seed }).verts().map((v) => `${v.p.x.toFixed(5)},${v.p.y.toFixed(5)},${v.p.z.toFixed(5)}`).join(';');
    assert.equal(sig(3), sig(3), `${name} is not deterministic`);
    assert.notEqual(sig(3), sig(4), `${name} ignores its seed`);
  }
});

test('props get lighter with every detail level and keep their size', () => {
  for (const name of Object.keys(PROPS)) {
    const [a, b, c] = [0, 1, 2].map((l) => (l ? assetLod(name, { seed: 2 }, l) : buildAsset(name, { seed: 2 })));
    assert.ok(tris(b) < tris(a) * 0.72 && tris(c) < tris(b), `${name}: ${tris(a)}/${tris(b)}/${tris(c)}`);
    const h = (m) => m.bounds().max.y;
    assert.ok(Math.abs(h(b) - h(a)) < 0.12 * h(a) + 0.03, `${name}: height ${h(a)} -> ${h(b)}`);
  }
});

test('the camp fire glows and pulses, a cold hearth does not', () => {
  const glowing = (m) => m.materials.filter((x) => x.pulse && x.emissive);
  const lit = buildAsset('camp.fire', { seed: 1 }), cold = buildAsset('camp.fire', { seed: 1, lit: 0 });
  assert.ok(glowing(lit).length >= 2);
  assert.equal(glowing(cold).length, 0);
  assert.ok(tris(cold) < tris(lit));
});
