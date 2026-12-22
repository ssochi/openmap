// Cloud field texture (render/cloudField.js) and the folded colour grade (render/scene.js).
// Runs in Node: the field is baked on the CPU, the GLSL is checked as text, and the grade is checked
// with JS ports of the two shaders (post.js composite and scene.js omGrade).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Color } from 'three';
import {
  CLOUD_PERIOD, CLOUD_TEXTURE_SIZE, bakeCloudField, cloudDensity, cloudFieldAt, cloudFieldReady, cloudFieldTexture,
  createCloudFieldBaker, hash2, pcg, prepareCloudField,
} from '../src/render/cloudField.js';
import { GRADE_SHOULDER, SCENE_GLSL, sceneUniforms, setSceneFromPreset, setSceneGrade } from '../src/render/scene.js';
import { PRESETS } from '../src/render/presets.js';
import { rng } from '../src/modeler/math.js';

const S = CLOUD_TEXTURE_SIZE, P = CLOUD_PERIOD;
let baked = null;
const field = () => (baked ||= bakeCloudField());

function fnv1a(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

test('pcg / hash2 are 32-bit integer hashes with a uniform spread', () => {
  // Reference values of the PCG hash (pcg_hash of Jarzynski & Olano 2020).
  assert.equal(pcg(0), 129708002);
  assert.equal(pcg(1), 2831084092);
  assert.equal(pcg(0xffffffff), pcg(-1 >>> 0));
  const buckets = new Array(10).fill(0);
  for (let j = -50; j < 50; j++) for (let i = -50; i < 50; i++) {
    const h = hash2(i, j);
    assert.ok(h >= 0 && h < 1);
    buckets[Math.floor(h * 10)]++;
  }
  for (const b of buckets) assert.ok(Math.abs(b - 1000) < 120, `hash buckets ${buckets}`);
  assert.equal(hash2(-3, 7), hash2(-3 >>> 0, 7), 'negative lattice indices wrap like GLSL uint(int)');
});

test('the analytic field is periodic and shaped like the old one', () => {
  const r = rng(7);
  for (let k = 0; k < 200; k++) {
    const x = r.range(-40, 40), y = r.range(-40, 40);
    const v = cloudFieldAt(x, y);
    assert.ok(Math.abs(cloudFieldAt(x + P, y) - v) < 1e-9 && Math.abs(cloudFieldAt(x, y - P) - v) < 1e-9, 'periodic');
    assert.ok(v >= 0 && v <= 1.002);
  }
  // Statistics: the coverage curve of the shader threshold matches the old sin-hash field (its mean
  // density at cover 0.36 / 0.44 / 0.5 over 300 x 300 feature sizes, float64: 0.104 / 0.283 / 0.471).
  const want = { 0.36: 0.104, 0.44: 0.283, 0.5: 0.471 };
  let n = 0;
  const sums = { 0.36: 0, 0.44: 0, 0.5: 0 };
  for (let k = 0; k < 40000; k++) {
    const x = (k * 0.7548776662) % 1 * P, y = (k * 0.569840291) % 1 * P;
    const v = cloudFieldAt(x, y);
    for (const c of Object.keys(sums)) sums[c] += cloudDensity(v, Number(c));
    n++;
  }
  for (const c of Object.keys(sums)) assert.ok(Math.abs(sums[c] / n - want[c]) < 0.03, `cover ${c}: ${sums[c] / n}`);
});

test('bake: deterministic, equal to the analytic field, tileable, fast enough', () => {
  const t0 = performance.now();
  const d = field();
  const ms = performance.now() - t0;
  assert.equal(d.length, S * S);
  // The bytes are a pure function of the code: same on every machine (integer hashes, float64 bake).
  assert.equal(fnv1a(d), fnv1a(bakeCloudField()));
  assert.equal(fnv1a(d), '0307168a', 'field bytes changed: update this checksum only for an intended change');
  // Texel (x, y) = field at the texel centre, within half a quantisation step.
  const r = rng(3);
  for (let k = 0; k < 2000; k++) {
    const x = r.int(0, S - 1), y = r.int(0, S - 1);
    const a = cloudFieldAt(((x + 0.5) / S) * P, ((y + 0.5) / S) * P);
    assert.ok(Math.abs(Math.min(1, a) * 255 - d[y * S + x]) <= 0.5 + 1e-9);
  }
  // Seamless: the step across the wrap is no bigger than any step inside the texture.
  let inside = 0, seam = 0;
  for (let y = 0; y < S; y++) {
    seam = Math.max(seam, Math.abs(d[y * S] - d[y * S + S - 1]), Math.abs(d[y] - d[(S - 1) * S + y]));
    for (let x = 1; x < S; x++) inside = Math.max(inside, Math.abs(d[y * S + x] - d[y * S + x - 1]));
  }
  assert.ok(seam <= inside, `seam step ${seam} > largest inner step ${inside}`);
  assert.ok(inside <= 6, `neighbouring texels differ by ${inside}/255: too coarse for one fetch`);
  // 1024^2 in <= 150 ms at 1x is the budget (measured ~90 ms); generous here for loaded CI machines.
  assert.ok(ms < 1500, `bake took ${ms.toFixed(0)} ms`);
});

test('sliced bake equals the one-shot bake; the texture is built once', async () => {
  const b = createCloudFieldBaker();
  let slices = 0;
  while (!b.step(37)) slices++;
  assert.ok(slices > 20);
  assert.equal(fnv1a(b.data), fnv1a(field()));
  const small = createCloudFieldBaker({ size: 64 });
  small.step(64);
  assert.equal(small.data[0], Math.round(Math.min(1, cloudFieldAt((0.5 / 64) * P, (0.5 / 64) * P)) * 255));

  assert.equal(cloudFieldReady(), false, 'importing scene.js does not bake anything');
  let yields = 0;
  const tex = await prepareCloudField({ sliceMs: 4, yieldFn: async () => { yields++; } });
  assert.ok(yields >= 1, 'the async bake yields between slices');
  assert.equal(cloudFieldReady(), true);
  assert.equal(cloudFieldTexture(), tex);
  assert.equal(sceneUniforms.uCloudField.value, tex, 'the shared uniform serves the texture');
  assert.equal(fnv1a(tex.image.data), fnv1a(field()));
  assert.equal(tex.image.width, S);
  assert.equal(tex.generateMipmaps, false);
  assert.equal(tex.wrapS, tex.wrapT);
  // An explicit value overrides the shared texture; clearing it restores it.
  const fake = { isTexture: true };
  sceneUniforms.uCloudField.value = fake;
  assert.equal(sceneUniforms.uCloudField.value, fake);
  sceneUniforms.uCloudField.value = null;
  assert.equal(sceneUniforms.uCloudField.value, tex);
});

// GPU sampling of the field as SCENE_GLSL does it, in float32: uv = xz * k + fract(offset * k), bilinear,
// repeat wrap. offset is what the Environment uploads (float64 accumulation, float32 on the GPU).
function sampleLikeShader(d, x, z, ox, oz, scale) {
  const f = Math.fround;
  const k = f(1 / f(scale * P));
  const fr = (v) => f(v - Math.floor(v));
  const u = f(f(f(x) * k) + fr(f(f(ox) * k)));
  const v = f(f(f(z) * k) + fr(f(f(oz) * k)));
  const tx = u * S - 0.5, ty = v * S - 0.5;
  const ix = Math.floor(tx), iy = Math.floor(ty), fx = tx - ix, fy = ty - iy;
  const at = (i, j) => d[(((j % S) + S) % S) * S + (((i % S) + S) % S)] / 255;
  const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
  const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
  return a + (b - a) * fy;
}

test('field after 10 simulated hours of drift: continuous and exact (storm wind, 30 fps)', () => {
  const d = field();
  const scale = 480, speed = [16, 7], dt = 1 / 30; // the fastest preset (storm)
  const points = [[0, 0], [-700, 350], [2600, -1900]];
  const frames = Math.round((10 * 3600) / dt);
  const ox = [0, 0];
  const prev = points.map(([x, z]) => sampleLikeShader(d, x, z, 0, 0, scale));
  let maxStep = 0, wraps = 0, lastWrap = 0;
  const k = 1 / (scale * P);
  for (let i = 1; i <= frames; i++) {
    ox[0] += speed[0] * dt; ox[1] += speed[1] * dt; // Environment: uCloudOffset.addScaledVector(speed, dt)
    const w = Math.floor(ox[0] * k);
    if (w !== lastWrap) { wraps++; lastWrap = w; }
    for (let p = 0; p < points.length; p++) {
      const v = sampleLikeShader(d, points[p][0], points[p][1], ox[0], ox[1], scale);
      maxStep = Math.max(maxStep, Math.abs(v - prev[p]));
      prev[p] = v;
    }
  }
  assert.ok(wraps >= 70, `the offset wrapped ${wraps} times`);
  // 0.6 m of drift per frame moves the field by < 0.1 texel: a step of a few 1/255 at most, never a jump.
  assert.ok(maxStep < 4 / 255, `largest per-frame change ${(maxStep * 255).toFixed(2)}/255`);
  // After 10 h the sampled value still equals the exact field at the drifted position (no precision loss).
  for (const [x, z] of points) {
    const exact = Math.min(1, cloudFieldAt(((x + ox[0]) / scale) % P, ((z + ox[1]) / scale) % P));
    const got = sampleLikeShader(d, x, z, ox[0], ox[1], scale);
    assert.ok(Math.abs(got - exact) < 3 / 255, `at ${x},${z}: ${got} vs ${exact}`);
  }
  // ... and it still varies like a cloud field over the next minute (not frozen, not blocky noise).
  let lo = 1, hi = 0;
  for (let s = 0; s < 1800; s++) {
    const v = sampleLikeShader(d, 0, 0, ox[0] + speed[0] * s * dt * 10, ox[1] + speed[1] * s * dt * 10, scale);
    lo = Math.min(lo, v); hi = Math.max(hi, v);
  }
  assert.ok(hi - lo > 0.1, `range ${lo}..${hi}`);
});

test('SCENE_GLSL: one fetch for the cloud field, integer hash, wrapped offset', () => {
  const fn = (name) => {
    const i = SCENE_GLSL.indexOf(name);
    assert.ok(i >= 0, `${name} missing`);
    return SCENE_GLSL.slice(i, SCENE_GLSL.indexOf('\n}', i) + 2);
  };
  const raw = fn('float omCloudRaw(');
  assert.equal((raw.match(/texture/g) || []).length, 1);
  assert.match(raw, /fract\(uCloudOffset \* k\)/);
  assert.match(fn('float omCloudField('), /omCloudRaw\(xz\)/);
  assert.match(fn('float omCloudShadow('), /omCloudField\(xz\)/);
  assert.match(fn('float scNoise('), /scHashKey\(k \+ 1597334678u\)/);
  assert.match(SCENE_GLSL, /uniform sampler2D uCloudField;/);
  assert.match(SCENE_GLSL, new RegExp(`OM_CLOUD_PERIOD = ${P}\\.0`));
  const code = SCENE_GLSL.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  assert.doesNotMatch(code, /gl_FragCoord|dFdx|dFdy|fwidth/, 'SCENE_GLSL is included in vertex shaders too');
  assert.doesNotMatch(code, /\bsin\(/, 'no sin hashes (they degenerate on large coordinates and differ between GPUs)');
  // omGrade / omDither are exact no-ops without OM_GRADE_FOLD.
  for (const name of ['vec3 omGrade(', 'float omDither(']) {
    const body = fn(name).replace(/#ifdef OM_GRADE_FOLD[\s\S]*?#(else|endif)/, '');
    assert.match(body, name.startsWith('vec3') ? /return col;\s*}$/ : /return 0\.0;\s*#endif\s*}$/);
  }
  for (const k of ['uCloudField', 'uGradeMul', 'uGrade']) assert.ok(k in sceneUniforms, k);
});

// ---------------------------------------------------------------- folded grade vs post composite

const LUMA = [0.2126, 0.7152, 0.0722];
const smoothstep = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
function softShoulder(c, K) { // post.js softShoulder (K = 0.8 there), per the GLSL
  const m = Math.max(...c);
  if (m <= K) return c.slice();
  const mm = K + (1 - K) * (1 - Math.exp(-(m - K) / (1 - K)));
  const hue = c.map((v) => v * (mm / m));
  const per = c.map((v) => (v >= K ? K + (1 - K) * (1 - Math.exp(-Math.max(v - K, 0) / (1 - K))) : v));
  const t = smoothstep(0.85, 1.25, m);
  return hue.map((h, i) => h + (per[i] - h) * t);
}
const toSRGB = (c) => c.map((v) => { v = Math.min(1, Math.max(0, v)); return v < 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055; });

/** post.js COMPOSITE_FRAG with USE_GRADE (no bloom / AO / outline / vignette / dither), sRGB out. */
function postComposite(col, g) {
  const tint = new Color(g.tint ?? '#ffffff');
  const ex = g.exposure ?? 1;
  let c = [col[0] * ex * tint.r, col[1] * ex * tint.g, col[2] * ex * tint.b];
  const l = c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];
  const sat = g.saturation ?? 1, con = g.contrast ?? 1;
  c = c.map((v) => Math.max(l + (v - l) * sat, 0));
  c = c.map((v) => 0.18 * (v / 0.18 + 1e-6) ** con);
  return toSRGB(softShoulder(c, 0.8));
}

/** scene.js omGrade under OM_GRADE_FOLD, reading the uniforms setSceneGrade wrote; then three's sRGB OETF. */
function foldedGrade(col) {
  const m = sceneUniforms.uGradeMul.value, gr = sceneUniforms.uGrade.value;
  let c = [col[0] * m.r, col[1] * m.g, col[2] * m.b];
  const l = c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];
  c = c.map((v) => Math.max(l + (v - l) * gr.x, 0));
  c = c.map((v) => 0.18 * (v / 0.18 + 1e-6) ** gr.y);
  c = softShoulder(c, gr.z);
  return c.map((v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** 0.41666 - 0.055)); // linearToOutputTexel (no clamp: the 8-bit target clamps)
}

test('setSceneGrade mirrors the post composite grade on 64 random colours within 1/255', () => {
  const grades = [
    {}, // neutral
    { exposure: 1.05, contrast: 1.04, saturation: 0.95, tint: '#e2eaff', bloom: 0.4 }, // night
    { exposure: 1, contrast: 1.04, saturation: 1.1, tint: '#ffeee0', bloom: 0.35 }, // golden hour
    { exposure: 0.95, contrast: 1.05, saturation: 0.8, tint: '#e8eef8', bloom: 0.05 }, // storm
    { exposure: 1.3, contrast: 1.2, saturation: 1.3, tint: '#ffd0a0' }, // extreme
  ];
  const r = rng(64);
  const colours = Array.from({ length: 64 }, (_, i) => {
    const hdr = i % 4 === 0 ? 2.5 : 1.05; // some over-bright colours exercise the shoulder
    return [r() * hdr, r() * hdr, r() * hdr];
  });
  for (const g of grades) {
    setSceneGrade(g);
    let worst = 0;
    for (const c of colours) {
      const a = postComposite(c, g), b = foldedGrade(c).map((v) => Math.min(1, Math.max(0, v)));
      for (let i = 0; i < 3; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]) * 255);
    }
    assert.ok(worst <= 1, `grade ${JSON.stringify(g)}: worst ${worst.toFixed(3)}/255`);
  }
  // Uniform packing and the cheap path.
  setSceneGrade({ exposure: 2, tint: '#ffffff', saturation: 0.5, contrast: 1.5, bloom: 0.3 });
  assert.deepEqual(sceneUniforms.uGradeMul.value.toArray(), [2, 2, 2]);
  assert.deepEqual(sceneUniforms.uGrade.value.toArray(), [0.5, 1.5, GRADE_SHOULDER, 0.3]);
  setSceneGrade(false);
  assert.deepEqual(sceneUniforms.uGradeMul.value.toArray(), [1, 1, 1]);
  assert.ok(sceneUniforms.uGrade.value.z > 100, 'no grade: the shoulder is out of reach');
  const big = foldedGrade([3, 0.5, 0.2]);
  assert.ok(Math.abs(big[0] - (1.055 * 3 ** 0.41666 - 0.055)) < 1e-6, 'no grade: colours pass through');
  setSceneGrade(undefined);
  assert.deepEqual(sceneUniforms.uGrade.value.toArray(), [1, 1, GRADE_SHOULDER, 0.15]);
});

test('a preset brings its grade along (the fold follows the time of day)', () => {
  setSceneFromPreset(PRESETS.sunset);
  const want = new Color(PRESETS.sunset.grade.tint).multiplyScalar(PRESETS.sunset.grade.exposure);
  assert.ok(sceneUniforms.uGradeMul.value.equals(want));
  const g = PRESETS.sunset.grade;
  assert.deepEqual(sceneUniforms.uGrade.value.toArray(), [g.saturation, g.contrast, GRADE_SHOULDER, g.bloom]);
  setSceneFromPreset(PRESETS.day);
  assert.equal(sceneUniforms.uGrade.value.x, PRESETS.day.grade.saturation);
});

test('post.js still grades the way omGrade mirrors it', () => {
  // If the composite grade changes, omGrade (scene.js) and the JS port above must follow.
  const src = readFileSync(new URL('../src/render/post.js', import.meta.url), 'utf8');
  const block = src.slice(src.indexOf('#ifdef USE_GRADE'), src.indexOf('#endif', src.indexOf('#ifdef USE_GRADE')));
  for (const line of ['col *= uExposure * uTint;', 'float l = dot(col, LUMA);', 'col = max(mix(vec3(l), col, uSaturation), 0.0);',
    'col = 0.18 * pow(col / 0.18 + 1e-6, vec3(uContrast));', 'col = softShoulder(col);']) {
    assert.ok(block.includes(line), `post.js grade changed: ${line}`);
  }
  assert.match(src, /const float K = 0\.8;/);
  assert.match(src, /mix\(hue, per, smoothstep\(0\.85, 1\.25, m\)\)/);
});
