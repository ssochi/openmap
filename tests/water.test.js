import test from 'node:test';
import assert from 'node:assert/strict';
import { SHORE_RANGE, bakeRipples, bakeShore, RIPPLE_SIZE } from '../src/world/waterBake.js';
import { createWaterMaterial, createWaterMesh, seaGeometry, waterGeometry } from '../src/world/Water.js';
import { resetShaderTier, setShaderFlag, setShaderTier } from '../src/render/tier.js';

/** A round lake basin: ground = r - R (metres above the water level 0). */
function basin(res = 65, cell = 0.5, R = 10) {
  const heights = new Float32Array(res * res), half = ((res - 1) * cell) / 2;
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) heights[j * res + i] = (Math.hypot(i * cell - half, j * cell - half) - R) * 0.4;
  return { res, cell, size: (res - 1) * cell, heights };
}

test('the shore map holds the distance to dry land', () => {
  const t = basin();
  const mask = Uint8Array.from(t.heights, (h) => (h < 0 ? 1 : 0));
  for (const body of [{ level: 0, mask }, { level: 0, mask: null }]) {
    const d = bakeShore(t, [body]);
    const half = t.size / 2;
    let worst = 0;
    for (let j = 0; j < t.res; j++) {
      for (let i = 0; i < t.res; i++) {
        const r = Math.hypot(i * t.cell - half, j * t.cell - half), got = (d[j * t.res + i] / 255) * SHORE_RANGE;
        worst = Math.max(worst, Math.abs(got - Math.max(0, 10 - r)));
      }
    }
    assert.ok(worst < 0.95, `worst error ${worst} m`); // chamfer metric: within 8 %
  }
});

test('flat shallows far from land keep their distance (no foam blobs)', () => {
  const t = basin(65, 0.5, 14);
  for (let k = 0; k < t.heights.length; k++) if (t.heights[k] < -0.02) t.heights[k] = -0.02; // 2 cm of water everywhere
  const d = bakeShore(t, [{ level: 0, mask: null }]), c = (t.res >> 1) * t.res + (t.res >> 1);
  assert.ok((d[c] / 255) * SHORE_RANGE > 12);
});

test('ripples tile and are flat on average', () => {
  const a = bakeRipples(), N = RIPPLE_SIZE;
  assert.deepEqual(a, bakeRipples());
  for (const c of [0, 1]) {
    let sum = 0, seam = 0, inside = 0;
    for (let y = 0; y < N; y++) {
      seam = Math.max(seam, Math.abs(a[(y * N) * 4 + c] - a[(y * N + N - 1) * 4 + c]));
      for (let x = 0; x < N; x++) { sum += a[(y * N + x) * 4 + c]; if (x) inside = Math.max(inside, Math.abs(a[(y * N + x) * 4 + c] - a[(y * N + x - 1) * 4 + c])); }
    }
    assert.ok(Math.abs(sum / (N * N) - 127.5) < 1.5, `mean ${sum / (N * N)}`);
    assert.ok(seam <= inside + 1);
  }
});

test('water meshes feed one shore map, baked on first use', () => {
  const ground = { uHeightMap: { value: null }, uTerrainSize: { value: 32 }, uTerrainRes: { value: 65 } };
  const mat = createWaterMaterial(ground, null);
  const open = mat.uniforms.uShoreMap.value;
  assert.equal(open.image.data[0], 255); // nothing registered: open water
  const t = basin();
  const mask = Uint8Array.from(t.heights, (h) => (h < 0 ? 1 : 0));
  createWaterMesh(waterGeometry(t, mask, 0), mat);
  createWaterMesh(seaGeometry(t, -2), mat);
  const tex = mat.uniforms.uShoreMap.value;
  assert.equal(tex.image.width, 65);
  assert.equal(mat.uniforms.uShoreMap.value, tex);
  assert.equal(mat.userData.shore.bodies.length, 2);
});

test('the water program follows the shader tier', () => {
  const ground = { uHeightMap: { value: null }, uTerrainSize: { value: 32 }, uTerrainRes: { value: 65 } };
  const mat = createWaterMaterial(ground, null);
  const full = mat.customProgramCacheKey();
  try {
    setShaderTier('mobile');
    setShaderFlag('GRADE_FOLD', true);
    assert.notEqual(mat.customProgramCacheKey(), full);
    const shader = { vertexShader: mat.vertexShader, fragmentShader: mat.fragmentShader };
    mat.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /^#define OM_MOBILE\n#define OM_GRADE_FOLD\n/);
  } finally { resetShaderTier(); }
});
