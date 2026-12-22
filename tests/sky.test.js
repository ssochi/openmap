import test from 'node:test';
import assert from 'node:assert/strict';
import { KEYFRAMES, PRESETS, mixPresets, presetAtHour, resolvePreset } from '../src/render/presets.js';
import { SKY_GLSL, Sky, skyUniforms } from '../src/render/sky.js';
import { SKY_NOISE_SIZE, bakeSkyNoise } from '../src/render/skyNoise.js';
import { cloudFieldTexture } from '../src/render/cloudField.js';
import { sceneUniforms, setSceneFromPreset } from '../src/render/scene.js';
import { WATER_PALETTE, createWaterMaterial, riverGeometry, seaGeometry } from '../src/world/Water.js';

const shape = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'hour').map(([k, v]) => [k, v && typeof v === 'object' && !Array.isArray(v) ? shape(v) : typeof v]));

test('every preset has the same schema', () => {
  const ref = shape(PRESETS.day);
  for (const [name, p] of Object.entries(PRESETS)) assert.deepEqual(shape(p), ref, `preset ${name}`);
  assert.ok(KEYFRAMES.length >= 8);
  for (const name of KEYFRAMES) assert.equal(typeof PRESETS[name].hour, 'number');
  for (const w of ['overcast', 'misty', 'storm']) assert.equal(PRESETS[w].hour, undefined);
});

test('presetAtHour interpolates the cycle and lands on keyframes', () => {
  for (const name of KEYFRAMES) {
    const p = presetAtHour(PRESETS[name].hour);
    assert.equal(p.sky.zenith, PRESETS[name].sky.zenith, name);
    assert.ok(Math.abs(p.sun.elevation - PRESETS[name].sun.elevation) < 1e-9);
  }
  // Wraps around midnight and stays continuous.
  const a = presetAtHour(23.999), b = presetAtHour(0);
  assert.ok(Math.abs(a.sun.elevation - b.sun.elevation) < 0.1);
  assert.deepEqual(shape(presetAtHour(13.3)), shape(PRESETS.day));
  // Stars are out at night, gone at noon.
  assert.ok(presetAtHour(1).sky.stars > 0.9);
  assert.equal(presetAtHour(12).sky.stars, 0);
  // Weather blend keeps the time-of-day sun position.
  const w = presetAtHour(9, 'overcast', 1);
  assert.equal(w.sun.elevation, presetAtHour(9).sun.elevation);
  assert.ok(w.clouds.cover > 0.85);
});

test('mixPresets blends azimuth along the short arc and colours as hex', () => {
  const m = mixPresets({ sun: { azimuth: 350 }, c: '#000000' }, { sun: { azimuth: 10 }, c: '#ffffff' }, 0.5);
  assert.ok(Math.abs(((m.sun.azimuth % 360) + 360) % 360) < 1e-9 || Math.abs(m.sun.azimuth - 360) < 1e-9);
  assert.match(m.c, /^#[0-9a-f]{6}$/);
});

test('resolvePreset accepts names, hours and objects', () => {
  assert.equal(resolvePreset('sunset'), PRESETS.sunset);
  assert.equal(resolvePreset('nope'), PRESETS.day);
  assert.equal(resolvePreset('12').sky.zenith, PRESETS.day.sky.zenith);
  const u = setSceneFromPreset(resolvePreset(6));
  assert.ok(u.uSunDir.value.y > 0);
});

test('sky and water read the shared uniforms', () => {
  const sky = new Sky();
  for (const k of ['uSunDir', 'uCloudParams', 'uCloudOffset', 'uStars', 'uFogColor']) {
    assert.equal(sky.material.uniforms[k], sceneUniforms[k], k);
  }
  assert.equal(sky.material.uniforms.uSkyNoise, skyUniforms.uSkyNoise);
  assert.match(SKY_GLSL, /vec3 omSkyReflect\(/);
  assert.match(SKY_GLSL, /vec3 omSky\(/);
  const ground = { uHeightMap: { value: null }, uTerrainSize: { value: 512 }, uTerrainRes: { value: 513 } };
  const mat = createWaterMaterial(ground, null, { shallow: '#00ff00' });
  assert.equal(mat.uniforms.uSunColor, sceneUniforms.uSunColor);
  assert.equal(mat.uniforms.uSkyNoise, skyUniforms.uSkyNoise);
  assert.equal(mat.fog, false);
  assert.equal(mat.uniforms.uShallow.value.getHexString(), '00ff00');
  assert.equal(mat.uniforms.uDeep.value.getHexString(), WATER_PALETTE.deep.slice(1));
});

test('water geometry helpers', () => {
  const sea = seaGeometry({ size: 512 }, 0);
  sea.computeBoundingBox();
  assert.ok(sea.boundingBox.max.x >= 512 * 6 - 1e-6);
  assert.ok(sea.attributes.position.count > 1000);
  const samples = [0, 1, 2].map((i) => ({ x: i * 2, z: 0, y: 1, nx: 0, nz: 1, half: 2, dx: 1, dz: 0 }));
  const river = riverGeometry(samples, 1.5);
  assert.equal(river.attributes.aRiver.count, 6);
  assert.equal(river.attributes.aRiver.getX(4), 4); // metres downstream
  assert.equal(river.attributes.aFlow.getX(0), 1.5);
});

test('the sky noise atlas is deterministic, tileable and follows the shared cloud field', () => {
  const a = bakeSkyNoise(), N = SKY_NOISE_SIZE;
  assert.deepEqual(a, bakeSkyNoise());
  assert.equal(a.length, N * N * 4);
  const at = (x, y, c) => a[(((y + N) % N) * N + ((x + N) % N)) * 4 + c];
  // Steps across the wrap-around edges are no bigger than the steps inside.
  for (const c of [0, 1, 2]) {
    let seam = 0, inside = 0;
    for (let i = 0; i < N; i++) {
      seam = Math.max(seam, Math.abs(at(-1, i, c) - at(0, i, c)), Math.abs(at(i, -1, c) - at(i, 0, c)));
      for (let x = 1; x < N; x++) inside = Math.max(inside, Math.abs(at(x, i, c) - at(x - 1, i, c)));
    }
    assert.ok(seam <= inside, `channel ${c}: seam ${seam} inside ${inside}`);
  }
  // The masses are the ground's cloud shadows, smoothed: strongly correlated with the full field.
  const img = cloudFieldTexture().image, f = img.width / N;
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const p = at(x, y, 2), q = img.data[(y * f + f / 2) * img.width + x * f + f / 2];
    sx += p; sy += q; sxx += p * p; syy += q * q; sxy += p * q;
  }
  const n = N * N, corr = (n * sxy - sx * sy) / Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy));
  assert.ok(corr > 0.93, `correlation ${corr}`);
});
