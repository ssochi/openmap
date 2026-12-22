import test from 'node:test';
import assert from 'node:assert/strict';
import { Frustum, Matrix4, OrthographicCamera, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { ScatterBatches, detailRules } from '../src/world/scatterBatches.js';
import { SHADOW_LAYERS } from '../src/render/order.js';
import { CascadedSunShadow, createSun, MOBILE_SHADOWS } from '../src/render/shadows.js';
import { rng } from '../src/modeler/math.js';

const UP = new Vector3(0, 1, 0);
function field(n = 900, size = 900) {
  const r = rng('batch-test'), names = ['tree.oak', 'tree.pine', 'bush.round', 'flower.poppy', 'rock.small', 'rock.boulder'];
  return Array.from({ length: n }, () => {
    const rotation = r() * 6;
    return {
      name: names[Math.floor(r() * names.length)], variant: 1 + Math.floor(r() * 4), params: null,
      x: (r() - 0.5) * size, y: r() * 20, z: (r() - 0.5) * size, scale: 0.8 + r() * 0.5, tint: r() < 0.5 ? null : 1.05,
      quaternion: new Quaternion().setFromAxisAngle(UP, rotation), rotation, radius: 1,
    };
  });
}
function camera(x = 0, y = 12, z = 0, look = [100, 8, 20]) {
  const c = new PerspectiveCamera(60, 1.6, 0.1, 5000);
  c.position.set(x, y, z);
  c.lookAt(...look);
  c.updateMatrixWorld();
  return c;
}
const key = (a, i) => [a[i * 16 + 12], a[i * 16 + 13], a[i * 16 + 14]].map((v) => v.toFixed(3)).join();
function drawn(list) {
  const out = new Map();
  for (const b of list) for (let i = 0; i < b.n; i++) { const k = key(b.matrix.array, i); out.set(k, (out.get(k) || 0) + 1); }
  return out;
}

for (const mobile of [false, true]) {
  test(`culling keeps everything in view within its draw distance, once (${mobile ? 'mobile' : 'full'})`, () => {
    const list = field(), s = new ScatterBatches(list, { mobile });
    for (const cam of [camera(), camera(-200, 30, 100, [0, 0, 0]), camera(0, 400, 0, [1, 0, 1])]) {
      s.cull(cam);
      const seen = drawn(s.batches);
      const fr = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      const farOf = new Map(s.groups.map((g) => [`${g.name}|${g.variant}`, g.far])); // sized by variant
      let must = 0;
      for (const i of list) {
        const p = new Vector3(i.x, i.y, i.z), k = [i.x, i.y, i.z].map((v) => Math.fround(v).toFixed(3)).join();
        if (fr.containsPoint(p) && p.distanceTo(cam.position) < farOf.get(`${i.name}|${i.variant}`)) { must++; assert.equal(seen.get(k), 1, `${i.name} at ${k}`); }
        else assert.ok((seen.get(k) || 0) <= 1);
      }
      assert.ok(must > 5);
    }
  });
}

test('a still or barely moving camera culls and uploads nothing; the result is deterministic', () => {
  const s = new ScatterBatches(field(), { mobile: true }), cam = camera();
  assert.equal(s.cull(cam), true);
  assert.equal(s.cull(cam), false);
  cam.position.x += 0.3;
  assert.equal(s.cull(cam), false);
  cam.position.x -= 0.3;
  const versions = s.batches.map((b) => b.matrix.version);
  s.setDetailScale(0.999999);
  assert.equal(s.cull(cam), true); // forced, but the same instances: no upload
  assert.deepEqual(s.batches.map((b) => b.matrix.version), versions);
  const t = new ScatterBatches(field(), { mobile: true });
  t.cull(camera());
  const u = new ScatterBatches(field(), { mobile: true });
  u.cull(camera());
  t.batches.forEach((b, i) => assert.deepEqual(b.matrix.array.slice(0, b.n * 16), u.batches[i].matrix.array.slice(0, b.n * 16)));
});

test('phones: fewer batches, shorter small-plant distances, detail scale reduces the load', () => {
  const list = field(), full = new ScatterBatches(list, { mobile: false }), s = new ScatterBatches(list, { mobile: true });
  assert.ok(s.object.children.length < full.object.children.length * 0.8);
  const flower = { category: 'flower', radius: 0.2 };
  assert.ok(detailRules(flower, 0.4, true).far < detailRules(flower, 0.4, false).far);
  const tris = () => s.batches.reduce((n, b) => n + b.n * b.meshes.reduce((k, m) => k + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0), 0);
  s.cull(camera());
  const before = tris();
  s.setDetailScale(0.6);
  s.cull(camera());
  assert.ok(tris() < before);
});

test('shadow casters: own layers per cascade, never on the camera layer, filled from the cascade frustum', () => {
  const s = new ScatterBatches(field(), { mobile: false }), cam = camera();
  const layers = [SHADOW_LAYERS.near, SHADOW_LAYERS.mid, SHADOW_LAYERS.far];
  s.casters.forEach((list, i) => { for (const b of list) for (const m of b.meshes) { assert.equal(m.layers.mask, 1 << layers[i]); assert.ok(m.castShadow); } });
  for (const b of s.batches) for (const m of b.meshes) assert.equal(m.castShadow, false);
  // A light looking straight down over a point BEHIND the camera still finds casters there.
  const light = new OrthographicCamera(-80, 80, 80, -80, 1, 1000);
  light.position.set(-150, 500, 0);
  light.lookAt(-150, 0, 0);
  light.updateMatrixWorld();
  const fr = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse));
  s.cullCasters(2, fr, cam);
  assert.ok(drawn(s.casters[2]).size > 0);
});

function sunAt(mobile) {
  const sun = createSun({ far: 600 });
  const shadow = new CascadedSunShadow({ mobile });
  shadow.camera.far = mobile ? MOBILE_SHADOWS.far : 600;
  sun.position.set(40, 80, 30);
  sun.updateMatrixWorld();
  return { sun, shadow };
}

test('phone shadows: the far cascade is only redrawn after a real move, and covers the view ahead', () => {
  const { sun, shadow } = sunAt(true);
  const calls = [];
  shadow.casters.push((i) => calls.push(i));
  const pass = (cam) => {
    calls.length = 0;
    shadow.schedule(sun, cam);
    const n = shadow.getViewportCount();
    shadow.updateMatrices(sun, cam);
    assert.deepEqual(calls, n === 2 ? [0, 1] : [0]);
    assert.equal(shadow.getViewportCount(), 2, 'the lights always see both cascades');
    shadow.map = shadow.map || { width: shadow.mapSize.x * 2, scissor: { set() {} } };
    return n;
  };
  const cam = camera();
  assert.equal(pass(cam), 2);
  assert.equal(pass(cam), 2, 'the atlas was created after the first fit');
  assert.equal(pass(cam), 1);
  cam.position.x += 2; cam.updateMatrixWorld();
  assert.equal(pass(cam), 1);
  // Points 60..180 m ahead stay inside the far box although it was fitted 2 m away.
  for (const d of [60, 120, 180]) {
    const p = new Vector3(0, 0, -d).applyMatrix4(cam.matrixWorld).applyMatrix4(shadow.getMatrix(1));
    assert.ok(p.x > 0.5 && p.x < 1 && p.y > 0 && p.y < 1 && p.z > 0 && p.z < 1, `${d} m: ${p.toArray()}`);
  }
  cam.position.x += 40; cam.updateMatrixWorld();
  assert.equal(pass(cam), 2);
  shadow.refreshFar();
  assert.equal(pass(cam), 2);
  sun.position.set(80, 40, 30); sun.updateMatrixWorld();
  assert.equal(pass(cam), 2);
});

test('each cascade renders layer 0 plus its own caster layer', () => {
  const { shadow } = sunAt(false);
  assert.equal(shadow.getViewportCount(), 3);
  for (const [i, l] of [SHADOW_LAYERS.near, SHADOW_LAYERS.mid, SHADOW_LAYERS.far].entries()) {
    shadow.getCamera(i);
    assert.equal(shadow.camera.layers.mask, 1 | (1 << l));
  }
});
