// Terrain shader (P4): baked ground fields, the float / integer hash twins of GROUND_GLSL, the shader
// variants per tier, and the float-safe height texture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HalfFloatType, LinearFilter, RedFormat, ShaderLib, Vector4 } from 'three';
import {
  GROUND_FIELDS, INT_HASH_MIN_SIZE, bakeGroundFields, createGroundFieldsTexture, groundFieldsParams, groundHashMode,
  omFbmRef, omHashFloat, omHashInt, omNoiseRef,
} from '../src/world/terrainBake.js';
import {
  GROUND_FIELDS_GLSL, GROUND_GLSL, createGroundUniforms, createHeightTexture, createTerrainMaterial, ensureGroundFields,
  groundDefines, toHalfBits,
} from '../src/world/terrainMaterial.js';
import { Terrain } from '../src/world/Terrain.js';
import { resetShaderTier, setShaderTier, shaderKey } from '../src/render/tier.js';

const f32 = Math.fround;

// An independent float32 emulation of GROUND_GLSL's float omHash (typed arrays instead of Math.fround).
function hashViaTypedArrays(x, y) {
  const k = Float32Array.of(123.34, 456.21, 45.32); // the shader's constants as the GPU stores them
  const v = new Float32Array(8);
  v[0] = x * k[0]; v[1] = y * k[1]; // rounded on store, as the GPU rounds each multiply
  v[0] = v[0] - Math.floor(v[0]); v[1] = v[1] - Math.floor(v[1]);
  v[2] = v[0] + k[2]; v[3] = v[1] + k[2];
  v[4] = v[0] * v[2]; v[5] = v[1] * v[3];
  v[6] = v[4] + v[5];
  v[0] = v[0] + v[6]; v[1] = v[1] + v[6];
  v[7] = v[0] * v[1];
  return v[7] - Math.floor(v[7]);
}

test('omHashFloat reproduces the float32 GLSL hash and stays in [0, 1)', () => {
  // The constants must be the float32 ones the GPU sees (123.34 is not exactly representable).
  let n = 0;
  for (let y = -40; y <= 40; y += 3) {
    for (let x = -700; x <= 700; x += 13) {
      const h = omHashFloat(x, y);
      assert.ok(h >= 0 && h < 1, `${x},${y}: ${h}`);
      assert.equal(h, hashViaTypedArrays(f32(x), f32(y)), `${x},${y}`);
      n++;
    }
  }
  assert.ok(n > 2000);
});

test('omHashInt: exact uint32 mixing, uniform, no degeneration far from the origin', () => {
  // Golden values: the GLSL twin in GROUND_GLSL must give the same numbers.
  assert.equal(omHashInt(0, 0), 0);
  const golden = [omHashInt(1, 0), omHashInt(0, 1), omHashInt(-1, -1), omHashInt(4000, -3000), omHashInt(2.5, 19.19)];
  for (const g of golden) assert.ok(g > 0 && g < 1);
  assert.equal(new Set(golden).size, golden.length);
  // Fractional inputs are told apart by their first 8 fractional bits.
  assert.notEqual(omHashInt(3, 4), omHashInt(3.5, 4));
  assert.equal(omHashInt(3.5, 4), omHashInt(3.501, 4));
  for (const base of [0, 2500, 9000, -60000]) {
    const hist = new Array(16).fill(0);
    let corr = 0, v2 = 0;
    for (let j = 0; j < 64; j++) {
      for (let i = 0; i < 64; i++) {
        const h = omHashInt(base + i, base - j), h2 = omHashInt(base + i + 1, base - j);
        hist[Math.floor(h * 16)]++;
        corr += (h - 0.5) * (h2 - 0.5);
        v2 += (h - 0.5) ** 2;
      }
    }
    const chi2 = hist.reduce((s, c) => s + (c - 256) ** 2 / 256, 0);
    assert.ok(chi2 < 40, `base ${base}: chi2 ${chi2.toFixed(1)}`); // 15 dof, p ~ 0.0005
    assert.ok(Math.abs(corr / v2) < 0.08, `base ${base}: lag-1 correlation ${(corr / v2).toFixed(3)}`);
  }
  // The float hash collapses to a few hundred values out there: the reason maps that large use the int hash.
  const vals = new Set();
  for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) vals.add(omHashFloat(2500 + i, 2500 + j));
  assert.ok(vals.size < 600, `float hash distinct values ${vals.size}`);
});

test('hash mode by map size', () => {
  assert.equal(groundHashMode(1536), 'float');
  assert.equal(groundHashMode(INT_HASH_MIN_SIZE), 'float');
  assert.equal(groundHashMode(INT_HASH_MIN_SIZE + 1), 'int');
  const u = createGroundUniforms();
  assert.deepEqual(groundDefines(u), {});
  u.uTerrainSize.value = 4096;
  assert.deepEqual(groundDefines(u), { OM_INT_HASH: '' });
});

/** The bake at one vertex, from the reference fbm (aliased octaves -> their mean, as the bake does). */
function refField(c, x, z, cell, hash) {
  const { scale, offset } = GROUND_FIELDS[c];
  let px = x * f32(scale) + f32(offset), pz = z * f32(scale) + f32(offset);
  let s = 0;
  for (let k = 0; k < 4; k++) {
    const a = 0.5 / (1 << k);
    s += a * (scale * f32(2.03) ** k * cell > 2.5 ? 0.5 : omNoiseRef(px, pz, hash));
    px = px * f32(2.03) + f32(11.7);
    pz = pz * f32(2.03) + f32(11.7);
  }
  return s / 0.9375;
}

for (const [size, res, hash] of [[64, 65, 'float'], [96, 33, 'float'], [300, 151, 'int']]) {
  test(`bakeGroundFields ${size} m / ${res} (${hash}) matches the reference fbm at every vertex`, () => {
    const data = bakeGroundFields({ size, res, hash });
    assert.equal(data.length, res * res * 4);
    const cell = size / (res - 1), half = size / 2;
    const hf = hash === 'int' ? omHashInt : omHashFloat;
    let worst = 0;
    for (let j = 0; j < res; j += 3) {
      for (let i = 0; i < res; i += 2) {
        const x = f32(-half + i * cell), z = f32(-half + j * cell);
        for (let c = 0; c < 4; c++) {
          const want = refField(c, x, z, cell, hf);
          const got = data[(j * res + i) * 4 + c] / 255;
          worst = Math.max(worst, Math.abs(want - got));
        }
      }
    }
    assert.ok(worst <= 0.5 / 255 + 1e-6, `max error ${(worst * 255).toFixed(3)} / 255`);
  });
}

test('the bake without aliasing equals omFbmRef, and row bands add up to the whole bake', () => {
  const size = 40, res = 81; // 0.5 m cells: no octave is aliased
  const data = bakeGroundFields({ size, res });
  const half = size / 2, cell = size / (res - 1);
  for (const [i, j] of [[0, 0], [80, 80], [17, 63], [40, 40], [5, 77]]) {
    const x = f32(-half + i * cell), z = f32(-half + j * cell);
    GROUND_FIELDS.forEach(({ scale, offset }, c) => {
      const want = omFbmRef(x * f32(scale) + f32(offset), z * f32(scale) + f32(offset));
      assert.ok(Math.abs(data[(j * res + i) * 4 + c] / 255 - want) <= 0.5 / 255 + 1e-6, `${i},${j} channel ${c}`);
    });
  }
  const parts = new Uint8Array(res * res * 4);
  bakeGroundFields({ size, res }, parts, [0, 30]);
  bakeGroundFields({ size, res }, parts, [30, 31]);
  bakeGroundFields({ size, res }, parts, [31, res]);
  assert.deepEqual(parts, data);
  // Deterministic.
  assert.deepEqual(bakeGroundFields({ size, res }), data);
});

test('ground fields texture and its uv mapping hit the texel centres at the grid vertices', () => {
  const size = 128, res = 65;
  const u = createGroundUniforms();
  u.uTerrainSize.value = size;
  u.uTerrainRes.value = res;
  const tex = ensureGroundFields(u);
  assert.equal(u.uGroundFields.value, tex);
  assert.equal(tex.image.width, res);
  assert.equal(tex.minFilter, LinearFilter);
  assert.equal(tex.generateMipmaps, false);
  assert.deepEqual(tex.userData.groundFields, { size, res, hash: 'float' });
  assert.equal(ensureGroundFields(u), tex, 'baked once');
  const p = u.uGroundFieldsParams.value;
  assert.ok(p instanceof Vector4);
  const cell = size / (res - 1);
  for (const i of [0, 1, 32, 64]) {
    const x = -size / 2 + i * cell;
    assert.ok(Math.abs(x * p.x + p.y - (i + 0.5) / res) < 1e-12, `vertex ${i}`);
  }
  assert.deepEqual(groundFieldsParams(size, res).toArray(), p.toArray());
  // A bigger map gets a new bake with the integer hash.
  u.uTerrainSize.value = 4096;
  const big = ensureGroundFields(u);
  assert.notEqual(big, tex);
  assert.equal(big.userData.groundFields.hash, 'int');
  assert.equal(createGroundFieldsTexture({ size: 64, res: 9 }).image.data.length, 9 * 9 * 4);
});

test('GLSL contracts: omGroundFields, include guards, float and integer hash', () => {
  assert.match(GROUND_FIELDS_GLSL, /vec4 omGroundFields\(vec2 xz\)/);
  assert.match(GROUND_FIELDS_GLSL, /#ifndef OM_GROUND_FIELDS_GLSL/);
  assert.ok(GROUND_GLSL.includes(GROUND_FIELDS_GLSL), 'GROUND_GLSL brings the fields along');
  assert.match(GROUND_GLSL, /#ifndef OM_GROUND_GLSL/);
  assert.match(GROUND_GLSL, /#ifdef OM_INT_HASH[\s\S]*float omHash\(vec2 p\)[\s\S]*#else[\s\S]*float omHash\(vec2 p\) \{ p = fract\(p \* vec2\(123\.34, 456\.21\)\);/);
  // The grass still finds the in-shader colour functions (and the baked variants).
  for (const fn of ['vec3 omGrassColor(vec2 xz)', 'vec3 omLawnColor(vec2 xz)', 'vec3 omGrassColorFields(vec2 xz, vec2 n12)', 'vec3 omLawnColorFields(vec2 xz, vec2 n12)']) {
    assert.ok(GROUND_GLSL.includes(fn), fn);
  }
  // The GLSL integer hash uses the JS twin's constants.
  for (const c of ['0x8da6b343u', '0xd8163841u', '0xcb1ab31fu', '0x7feb352du', '0x846ca68bu']) assert.ok(GROUND_GLSL.includes(c), c);
});

/** Runs the material's onBeforeCompile on three's toon shader, as WebGLRenderer does. */
function compileSource(mat) {
  const shader = { uniforms: {}, vertexShader: ShaderLib.toon.vertexShader, fragmentShader: ShaderLib.toon.fragmentShader };
  mat.onBeforeCompile(shader, null);
  return shader;
}

test('terrain program: baked fields, gated layers, tier variants and hooks', () => {
  resetShaderTier();
  try {
    const u = createGroundUniforms();
    u.uTerrainSize.value = 64;
    u.uTerrainRes.value = 33;
    const mat = createTerrainMaterial(u);
    assert.ok(u.uGroundFields.value, 'fields baked on creation');
    const full = compileSource(mat);
    const key = mat.customProgramCacheKey();
    assert.ok(key.includes(shaderKey()), key);
    assert.equal(full.uniforms.uGroundFields, u.uGroundFields);
    assert.equal(full.uniforms.uGroundFieldsParams, u.uGroundFieldsParams);
    const fs = full.fragmentShader;
    assert.ok(!/#define OM_MOBILE/.test(fs), 'no mobile define in the full tier');
    assert.match(fs, /vec4 gf = omGroundFields\(wp\.xz\);/);
    assert.match(fs, /vec3 col = omLawnColorFields\(wp\.xz, gf\.xy\);/);
    assert.match(fs, /if \(splat\.r > 0\.15\) \{/);
    assert.match(fs, /if \(rockW > 0\.0\) \{/);
    assert.match(fs, /if \(wz < 1\.0\) \{/);
    assert.match(fs, /if \(wz > 0\.0\) \{/);
    assert.match(fs, /#ifdef OM_MOBILE\s*float wobble = 0\.0;\s*#else\s*float wobble = /, 'mobile terminator without wobble');
    assert.match(fs, /#ifdef OM_TERRAIN_NORMALMAP[\s\S]*uniform sampler2D uTerrainNormalMap;/);
    assert.match(fs, /normal = normalize\(\(viewMatrix \* vec4\(omTerrainN, 0\.0\)\)\.xyz\);/);
    // The colour block no longer evaluates the four baked fbm fields per fragment.
    const color = fs.slice(fs.indexOf('vec4 splat = texture2D(uSplat, vOmUv);'), fs.indexOf('diffuseColor.rgb = col;'));
    assert.ok(color.length > 1000);
    assert.ok(!/omFbm\(wp\.xz/.test(color), 'no omFbm over xz left');
    assert.ok(!/omLawnColor\(/.test(color), 'lawn colour from the fields');

    setShaderTier('mobile');
    const keyMobile = mat.customProgramCacheKey();
    assert.notEqual(keyMobile, key, 'the program key follows the tier');
    const mobile = compileSource(mat);
    assert.match(mobile.fragmentShader, /^#ifndef OM_MOBILE\n#define OM_MOBILE\n#endif\n/);
    assert.match(mobile.vertexShader, /#define OM_MOBILE/);
    // The mobile branch: one omCells for the rock, the dirt pebbles only near the camera.
    const m = mobile.fragmentShader;
    const mob = m.slice(m.indexOf('#ifdef OM_MOBILE\n    // One projection'), m.indexOf('#else', m.indexOf('#ifdef OM_MOBILE\n    // One projection')));
    assert.equal((mob.match(/omCells\(/g) || []).length, 1);
    assert.match(m, /#ifdef OM_MOBILE\s*if \(vViewPosition\.z < 40\.0\) \{[^\n]*\s*#else\s*\{\s*#endif\s*vec2 peb = omCells/);
  } finally {
    resetShaderTier();
  }
});

test('big maps compile the terrain with the integer hash', () => {
  resetShaderTier();
  const u = createGroundUniforms();
  u.uTerrainSize.value = 2600;
  u.uTerrainRes.value = 9; // tiny grid: the bake stays cheap
  const mat = createTerrainMaterial(u);
  assert.match(compileSource(mat).fragmentShader, /^#ifndef OM_INT_HASH\n#define OM_INT_HASH\n#endif\n/);
  assert.ok(mat.customProgramCacheKey().includes('int'));
  assert.equal(u.uGroundFields.value.userData.groundFields.hash, 'int');
});

test('toHalfBits rounds to the nearest half float', () => {
  const back = (h) => {
    const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
    if (e === 0) return s * m * 2 ** -24;
    return s * (1 + m / 1024) * 2 ** (e - 15);
  };
  assert.equal(toHalfBits(0), 0);
  assert.equal(toHalfBits(-0), 0x8000);
  assert.equal(toHalfBits(1), 0x3c00);
  assert.equal(toHalfBits(-2), 0xc000);
  assert.equal(toHalfBits(65504), 0x7bff);
  assert.equal(toHalfBits(1e6), 0x7bff);
  assert.equal(back(toHalfBits(2 ** -20)), 2 ** -20); // denormal
  let seed = 7;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  for (let t = 0; t < 5000; t++) {
    const v = f32((rnd() - 0.3) * 600);
    const h = back(toHalfBits(v));
    const ulp = 2 ** (Math.floor(Math.log2(Math.max(Math.abs(v), 2 ** -14))) - 10);
    assert.ok(Math.abs(h - v) <= ulp / 2 + 1e-12, `${v} -> ${h}`);
  }
});

test('createHeightTexture: filterable R16F everywhere, one per terrain, rebuilt after edits', () => {
  const t = new Terrain({ size: 64, resolution: 33, seed: 2 });
  t.heights.forEach((_, k) => { t.heights[k] = 12 + 40 * Math.sin(k * 0.37) + (k % 7) * 0.01; });
  const tex = createHeightTexture(t);
  assert.equal(tex.type, HalfFloatType);
  assert.equal(tex.format, RedFormat);
  assert.equal(tex.minFilter, LinearFilter);
  assert.equal(tex.magFilter, LinearFilter);
  assert.equal(tex.image.width, 33);
  assert.ok(tex.image.data instanceof Uint16Array);
  assert.equal(createHeightTexture(t), tex, 'shared by every consumer');
  const back = (h) => (h & 0x8000 ? -1 : 1) * (1 + (h & 0x3ff) / 1024) * 2 ** (((h >> 10) & 0x1f) - 15);
  for (let k = 0; k < t.heights.length; k += 17) {
    const v = t.heights[k];
    assert.ok(Math.abs(back(tex.image.data[k]) - v) <= Math.max(Math.abs(v) * 2 ** -11, 2 ** -24), `height ${v}`);
  }
  t.hill({ x: 0, z: 0, radius: 10, height: 3 });
  const again = createHeightTexture(t);
  assert.notEqual(again, tex, 'a sculpted terrain gets a new texture');
  assert.equal(createHeightTexture(t), again);
  assert.notEqual(createHeightTexture(new Terrain({ size: 64, resolution: 33 })), again);
});
