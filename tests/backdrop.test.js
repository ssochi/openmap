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
