import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackdrop, disposeBackdrop, hazeRadius } from '../src/world/Backdrop.js';
import { resetShaderTier, setShaderTier } from '../src/render/tier.js';

const range = (g, i) => g.children.find((m) => m.name === `backdrop-range-${i}`);

test('ranges sink under the horizon once the camera climbs past their crests', () => {
  const g = createBackdrop({ size: 384, level: 2, hasSea: true }, { layers: 3 });
  let last = 0;
  for (let i = 0; i < 3; i++) {
    const m = range(g, i), [from, to, floor, on] = m.material.uniforms.uSink.value.toArray();
    m.geometry.computeBoundingBox();
    assert.equal(on, 1);
    assert.ok(from < to && floor < 2 - 30, 'the floor lies below the rolling ground ring');
    assert.ok(from > last, 'farther (higher) ranges sink later');
    // Eye level and low flights keep the whole range.
    assert.ok(from > g.userData.layers[i].height, `range ${i} starts at ${from}`);
    last = from;
  }
  disposeBackdrop(g);
});

test('the foot of a range dips under the sea without a vertical step', () => {
  const g = createBackdrop({ size: 384, level: 0, hasSea: true }, { layers: 1, seed: 3 });
  const p = range(g, 0).geometry.attributes.position;
  let flat = 0;
  for (let k = 0; k < p.count; k++) {
    const y = p.getY(k);
    assert.ok(y >= -6.001);
    if (y > 0 && y < 3) flat++; // near-flat land hardly above the water would draw spikes on the shoreline
  }
  assert.ok(flat / p.count < 0.02, `${flat} of ${p.count}`);
  disposeBackdrop(g);
});

test('the haze closes around the map before the nearest range', () => {
  for (const size of [384, 1024, 1536]) {
    const [a, b] = hazeRadius(size);
    assert.ok(a > size / 2 && b > a && b < Math.max(size * 0.95, 900));
  }
});

test('phones get lighter backdrop meshes', () => {
  const tris = () => { const g = createBackdrop({ size: 512 }, {}); let n = 0; for (const m of g.children) n += m.geometry.index.count / 3; disposeBackdrop(g); return n; };
  const full = tris();
  try {
    setShaderTier('mobile');
    assert.ok(tris() < 32000 && tris() < full * 0.6, `${tris()} of ${full}`);
  } finally { resetShaderTier(); }
});

test('ground beyond the map: starts beneath the border and stays under it, so no sky shows between the two', () => {
  const size = 512, edgeHeight = (x, z) => 10 + 6 * Math.sin(x * 0.21) * Math.cos(z * 0.17);
  const g = createBackdrop({ size, level: 0, edgeHeight }, { ranges: false, layers: 1 });
  assert.deepEqual(g.children.map((c) => c.name), ['backdrop-ground']);
  const p = g.children[0].geometry.attributes.position;
  let inside = 0;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), m = Math.max(Math.abs(x), Math.abs(z));
    if (m > size / 2 + 0.01) continue;
    if (m < size / 2 - 1) inside++;
    assert.ok(p.getY(i) <= edgeHeight(x * (size / 2) / m, z * (size / 2) / m) + 0.1, `above the border at ${x}, ${z}`);
  }
  assert.ok(inside > 90, 'one row lies under the map');
  disposeBackdrop(g);
});
