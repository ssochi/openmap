// Render core contracts (no WebGL): program variants and cache keys, draw order, shadow range heuristic,
// material adoption without per-frame traversals, static world matrices, integer hashes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BoxGeometry, LessDepth, LessEqualDepth, Mesh, MeshToonMaterial, Object3D, PerspectiveCamera, Scene, ShaderLib,
  UniformsUtils, Vector3,
} from 'three';
import { fadedMaterial, makeMaterial } from '../src/render/materials.js';
import { applyLighting } from '../src/render/lighting.js';
import { Environment, shadowSpan } from '../src/render/environment.js';
import { SKY_GLSL, Sky } from '../src/render/sky.js';
import { createBackdrop } from '../src/world/Backdrop.js';
import { WorldMap } from '../src/world/WorldMap.js';
import { RENDER_ORDER } from '../src/render/order.js';
import { resetShaderTier, setShaderFlag, setShaderTier, shaderKey } from '../src/render/tier.js';
import { defineAsset } from '../src/assets/index.js';
import { box } from '../src/modeler/index.js';

defineAsset('test.core.box', { radius: 1, build: () => box({ size: 1 }).toGround() });

/** What three hands to onBeforeCompile for a MeshToonMaterial. */
const toonShader = () => ({
  vertexShader: ShaderLib.toon.vertexShader,
  fragmentShader: ShaderLib.toon.fragmentShader,
  uniforms: UniformsUtils.clone(ShaderLib.toon.uniforms),
});
const compiled = (material) => {
  const s = toonShader();
  material.onBeforeCompile(s);
  return s;
};
const FADE_DISCARD = 'olIgn) discard';

test('the screen-door fade is compiled only into faded programs', () => {
  const desc = { color: '#ffffff', detail: 'rock' };
  const plain = makeMaterial(desc, { vertexColors: true });
  const faded = fadedMaterial(plain, 170);
  assert.notEqual(plain, faded);
  assert.equal(plain.defines?.OM_FADE, undefined);
  assert.equal(faded.defines.OM_FADE, '');
  assert.ok(faded.customProgramCacheKey().includes('-fade'));
  assert.ok(!plain.customProgramCacheKey().includes('-fade'));
  // Same base program name, so the two variants only differ by the fade.
  assert.equal(faded.customProgramCacheKey().replace('-fade', ''), plain.customProgramCacheKey());
  const p = compiled(plain), f = compiled(faded);
  assert.ok(!p.fragmentShader.includes(FADE_DISCARD), 'non-faded program has no fade discard');
  assert.ok(!/\bdiscard\b/.test(p.fragmentShader.replace(/#include <[^>]+>/g, '')), 'no discard injected at all');
  assert.ok(f.fragmentShader.includes(FADE_DISCARD));
  assert.ok(/#ifdef OM_FADE[\s\S]*olIgn\) discard[\s\S]*#endif/.test(f.fragmentShader), 'fade code is guarded by OM_FADE');
  // The fade uniforms still carry the distance; fade: false and no distance keep the shared material.
  assert.equal(faded.userData.lit.uOmFade.value.x, 170);
  assert.equal(fadedMaterial(plain, 0), plain);
  const noFade = makeMaterial({ color: '#ffffff', fade: false }, {});
  assert.equal(fadedMaterial(noFade, 170), noFade);
  // Wind + foliage cards keep their own program names (and their own faded variants).
  const leaf = makeMaterial({ foliage: true, alpha: 'leaf', side: 'double' }, { vertexColors: true, wind: true });
  const leafFaded = fadedMaterial(leaf, 120);
  assert.match(leaf.customProgramCacheKey(), /^om-lit-w-f-c\|/);
  assert.match(leafFaded.customProgramCacheKey(), /^om-lit-w-f-c-fade\|/);
  assert.equal(leafFaded.userData.depthMaterial, leaf.userData.depthMaterial);
});

test('lit programs follow the shader tier: defines in the source, tier in the cache key', () => {
  try {
    const m = applyLighting(new MeshToonMaterial(), { key: 'om-test' });
    assert.equal(m.customProgramCacheKey(), `om-test|${shaderKey()}`);
    const full = compiled(m);
    assert.ok(!full.vertexShader.includes('#define OM_MOBILE'));
    setShaderTier('mobile');
    setShaderFlag('GRADE_FOLD', true);
    assert.equal(m.customProgramCacheKey(), `om-test|${shaderKey()}`);
    assert.ok(m.customProgramCacheKey().includes('t:mobile'));
    const mobile = compiled(m);
    for (const src of [mobile.vertexShader, mobile.fragmentShader]) {
      assert.ok(src.startsWith('#define OM_MOBILE\n'), 'defines come first');
      assert.ok(src.includes('#define OM_GRADE_FOLD\n'));
    }
    // Wind depth materials are keyed by the tier too.
    const w = makeMaterial({ color: '#fff' }, { wind: true });
    assert.ok(w.userData.depthMaterial.customProgramCacheKey().endsWith(shaderKey()));
  } finally {
    resetShaderTier();
  }
});

test('sky and backdrop draw last, near to far, and follow the tier', () => {
  const sky = new Sky();
  assert.equal(sky.mesh.renderOrder, RENDER_ORDER.sky);
  assert.equal(sky.material.depthTest, true);
  assert.equal(sky.material.depthWrite, false);
  assert.ok(sky.material.vertexShader.includes('.xyww'));
  assert.ok(sky.material.customProgramCacheKey().endsWith(shaderKey()));
  try {
    setShaderTier('mobile');
    const s = { vertexShader: sky.material.vertexShader, fragmentShader: sky.material.fragmentShader, uniforms: {} };
    sky.material.onBeforeCompile(s);
    assert.ok(s.fragmentShader.startsWith('#define OM_MOBILE\n') && s.vertexShader.startsWith('#define OM_MOBILE\n'));
    assert.ok(sky.material.customProgramCacheKey().includes('t:mobile'));
  } finally {
    resetShaderTier();
  }

  const g = createBackdrop({ size: 512, level: 2, hasSea: false, edgeHeight: () => 12 }, { layers: 3, seed: 4 });
  const byName = Object.fromEntries(g.children.map((m) => [m.name, m]));
  const order = ['backdrop-ground', 'backdrop-range-0', 'backdrop-range-1', 'backdrop-range-2'].map((n) => byName[n].renderOrder);
  for (let i = 1; i < order.length; i++) assert.ok(order[i] > order[i - 1], `near to far: ${order}`);
  assert.ok(order[0] >= RENDER_ORDER.backdrop && order[order.length - 1] < RENDER_ORDER.sky);
  assert.ok(RENDER_ORDER.terrain < order[0]);
  for (const m of g.children) {
    // Strict depth test + reversed triangle order: ties (far geometry clamped to the same depth) resolve
    // exactly as before, when the layers were drawn far to near with LEQUAL.
    assert.equal(m.material.depthFunc, LessDepth);
    assert.equal(m.matrixAutoUpdate, false);
    assert.ok(m.material.customProgramCacheKey().endsWith(shaderKey()));
    const idx = m.geometry.index.array, pos = m.geometry.attributes.position;
    const r = (k) => Math.hypot(pos.getX(idx[k]), pos.getZ(idx[k]));
    const first = (r(0) + r(1) + r(2)) / 3, last = (r(idx.length - 3) + r(idx.length - 2) + r(idx.length - 1)) / 3;
    assert.ok(first < last, `${m.name}: inner rows first (${first.toFixed(0)} < ${last.toFixed(0)})`);
  }
  // Every other material keeps three's default.
  assert.equal(new MeshToonMaterial().depthFunc, LessEqualDepth);
});

test('shadow span: walking and low flying start at the camera, high cameras skip the air', () => {
  // Standing on a hill top, looking down into a valley 50 m lower: was "high" before (cascades from ~170 m).
  const walk = shadowSpan({ altitude: 1.8, dirY: -0.11, groundDepth: 3, shadowFar: 320, cameraFar: 8000 });
  assert.deepEqual([walk.high, walk.depthStart, walk.far], [false, 0, 320]);
  assert.equal(shadowSpan({ altitude: 39, dirY: -0.05, groundDepth: 70, shadowFar: 320, cameraFar: 8000 }).depthStart, 0);
  // Top view: the ground is 1600 m below.
  const top = shadowSpan({ altitude: 1600, dirY: -1, groundDepth: 1600, shadowFar: 602, cameraFar: 8000 });
  assert.ok(top.high && top.far > 1600 && top.depthStart > 1000 && top.depthStart <= 3200);
  // Flying 100 m up, looking at the horizon: the nearest visible ground decides, never beyond 2 x altitude.
  const fly = shadowSpan({ altitude: 100, dirY: 0, groundDepth: 180, shadowFar: 320, cameraFar: 8000 });
  assert.ok(fly.high && fly.depthStart <= 0.8 * 180 + 1e-9 && fly.depthStart <= 200);
  const up = shadowSpan({ altitude: 100, dirY: 0.5, groundDepth: Infinity, shadowFar: 320, cameraFar: 8000 });
  assert.ok(up.depthStart <= 200);
});

test('Environment.update: no scene traversal per frame; added objects are adopted once', () => {
  const scene = new Scene();
  const ground = new Mesh(new BoxGeometry(), new MeshToonMaterial());
  scene.add(ground); // before the environment exists
  const env = new Environment(scene, { preset: 'day' });
  const cam = new PerspectiveCamera(58, 0.5, 0.3, 4000);
  cam.position.set(0, 2, 10);
  cam.lookAt(0, 1, 0);
  const real = Object3D.prototype.traverse;
  let traversals = 0;
  Object3D.prototype.traverse = function (cb) { traversals++; return real.call(this, cb); };
  try {
    env.update(cam);
    assert.equal(ground.material.userData.omLit, true, 'existing stock material adopted on the first update');
    const late = new Mesh(new BoxGeometry(), new MeshToonMaterial());
    scene.add(late);
    traversals = 0;
    env.update(cam);
    assert.equal(late.material.userData.omLit, true, 'objects added later are adopted on the next update');
    assert.ok(traversals <= 1);
    traversals = 0;
    for (let i = 0; i < 5; i++) env.update(cam);
    assert.equal(traversals, 0, 'steady state: no traversal');
    // Deeper additions can be adopted explicitly.
    const group = scene.children.find((o) => o === late);
    const child = new Mesh(new BoxGeometry(), new MeshToonMaterial());
    group.add(child);
    env.adopt(child);
    assert.equal(child.material.userData.omLit, true);
  } finally {
    Object3D.prototype.traverse = real;
  }
  // The view passed by the world (direction + altitude) drives the cascades; walking on a hill top starts at 0.
  cam.position.set(0, 51.8, 0);
  cam.lookAt(0, 6, -400);
  env.setShadowRange(140, 320);
  env.update(cam, new Vector3(0, 0, -105), { dir: cam.getWorldDirection(new Vector3()), altitude: 1.8 });
  assert.equal(env.sun.shadow.depthStart, 0);
  assert.equal(env.sun.shadow.camera.far, 320);
});

test('WorldMap: static world matrices, terrain order, view handed to the environment', () => {
  const map = new WorldMap({ size: 96, seed: 2 });
  map.terrain.fill(4).noise({ amplitude: 3, scale: 40 }).hill({ x: 20, z: -20, radius: 25, height: 30 });
  map.scatter('test.core.box', { count: 30, seed: 1 });
  map.grass({ density: 2, distance: 30, tile: 12, detail: false });
  map.horizon({ layers: 2 });
  const scene = new Scene();
  const world = map.build(scene);
  assert.equal(world.terrainMesh.renderOrder, RENDER_ORDER.terrain);
  let objects = 0, auto = 0;
  world.group.traverse((o) => { objects++; if (o.matrixAutoUpdate) auto++; });
  assert.ok(objects > 4);
  assert.equal(auto, 0, 'nothing in the world group recomposes its matrix every frame');
  const cam = new PerspectiveCamera(58, 0.5, 0.3, 4000);
  const h = map.terrain.heightAt(20, -20);
  cam.position.set(20, h + 1.7, -20);
  cam.lookAt(-40, h - 20, 30);
  world.settle(cam); // streams grass tiles in
  assert.ok(world.grass.tiles.size > 0);
  let tiles = 0;
  world.grass.object.traverse((o) => { if (o.isMesh) { tiles++; assert.equal(o.matrixAutoUpdate, false); } });
  assert.ok(tiles > 0, 'streamed grass tiles are static too');
  // Standing on the hill top: the cascades start at the camera.
  assert.equal(world.env.sun.shadow.depthStart, 0);
  // High above: they start below, near the ground.
  cam.position.set(0, h + 600, 0.01);
  cam.lookAt(0, 0, 0);
  world.update(cam, 0);
  assert.ok(world.env.sun.shadow.depthStart > 300);
});

// JS mirror of the GLSL lattice hash (olHash3 / omSkyHash3): uint32 arithmetic, top 24 bits.
const K0 = 1597334673, K1 = 3812015801 | 0, K2 = 2798796415 | 0;
const hash3 = (x, y, z) => (Math.imul(Math.imul(x, K0) ^ Math.imul(y, K1) ^ Math.imul(z, K2), K0) >>> 8) / 16777216;

test('integer lattice hash: uniform, uncorrelated, stable far from the origin', () => {
  for (const [ox, oz] of [[0, 0], [-40000, 25000]]) {
    const bins = new Array(16).fill(0);
    let n = 0, sum = 0, sxy = 0;
    for (let z = 0; z < 48; z++) for (let y = -8; y < 8; y++) for (let x = 0; x < 48; x++) {
      const v = hash3(x + ox, y, z + oz), w = hash3(x + ox + 1, y, z + oz);
      assert.ok(v >= 0 && v < 1);
      bins[Math.floor(v * 16)]++;
      n++; sum += v; sxy += (v - 0.5) * (w - 0.5);
    }
    const mean = sum / n, corr = sxy / n / (1 / 12);
    const chi2 = bins.reduce((s, b) => s + (b - n / 16) ** 2 / (n / 16), 0);
    assert.ok(Math.abs(mean - 0.5) < 0.01, `mean ${mean}`);
    assert.ok(Math.abs(corr) < 0.03, `neighbour correlation ${corr}`);
    assert.ok(chi2 < 40, `chi2 ${chi2} (15 dof)`); // p ~ 0.0005
  }
  // The shaders use exactly these constants, and no sin() hash is left in the sky.
  assert.ok(SKY_GLSL.includes('1597334673u') && SKY_GLSL.includes('3812015801u') && SKY_GLSL.includes('2798796415u'));
  assert.ok(!/Hash[^\n]*sin\(/.test(SKY_GLSL));
});
