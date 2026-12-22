import test from 'node:test';
import assert from 'node:assert/strict';
import { BackSide, DoubleSide, Frustum, Matrix4, OrthographicCamera, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { assetParts } from '../src/assets/index.js';
import { ScatterBatches, detailRules } from '../src/world/scatterBatches.js';
import { SHADOW_LAYERS } from '../src/render/order.js';
import { casterMaterial, casterParts } from '../src/render/casters.js';
import { CascadedSunShadow, createSun, MOBILE_SHADOWS } from '../src/render/shadows.js';
import { rng } from '../src/modeler/math.js';

const UP = new Vector3(0, 1, 0);
function field(n = 900, size = 900, names = ['tree.oak', 'tree.pine', 'bush.round', 'flower.poppy', 'rock.small', 'rock.boulder']) {
  const r = rng('batch-test');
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
      const farOf = new Map(s.groups.map((g) => [`${g.name}|${g.variant}`, g.far]));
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

/** A light frustum (straight down) around everything within `half` metres of the origin. */
function overhead(half = 700) {
  const light = new OrthographicCamera(-half, half, half, -half, 1, 2000);
  light.position.set(0, 1000, 0);
  light.lookAt(0, 0, 0);
  light.updateMatrixWorld();
  return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse));
}

test('phones: the seeds of a kind share draw distance, fade and levels, so nothing pops while opaque', () => {
  const s = new ScatterBatches(field(600, 500, ['grass.tuft', 'fern', 'bush.round', 'flower.foxglove', 'flower.wild']), { mobile: true });
  for (const g of s.groups) {
    for (const b of g.batches) assert.equal(b.fadeFar, g.far, `${g.name} seed ${g.variant}`);
    for (const o of s.groups) if (o.kind === g.kind) assert.deepEqual([o.far, o.levels, o.size], [g.far, g.levels, g.size]);
  }
});

for (const mobile of [false, true]) {
  test(`casters are depth-only: no colour material, no more triangles or draws than the model (${mobile ? 'mobile' : 'full'})`, () => {
    const s = new ScatterBatches(field(300), { mobile }), materials = new Set();
    for (const list of s.casters) for (const b of list) {
      assert.ok(b.meshes.length <= 2, `${b.meshes[0].name}: ${b.meshes.length} draws`); // solid, cut-out
      for (const m of b.meshes) {
        materials.add(m.material);
        assert.ok(m.material.isRawShaderMaterial && m.material.name === 'om-caster');
        assert.equal(m.customDepthMaterial, m.material, 'compile() and the shadow pass use the same program');
        assert.ok(m.material.shadowSide === m.material.side && [BackSide, DoubleSide].includes(m.material.side));
        assert.equal(m.instanceColor, null);
        assert.ok(!m.geometry.attributes.normal && !m.geometry.attributes.color);
        assert.equal(!!m.geometry.attributes.wind, 'OM_CASTER_WIND' in m.material.defines);
        assert.equal(!!m.geometry.attributes.uv, 'OM_CASTER_CUTOUT' in m.material.defines);
      }
    }
    assert.ok(materials.size <= 6, `${materials.size} materials`);
  });
}

test('merged casters keep every triangle, the wind sway and the cut-out of the parts', () => {
  const verts = (list) => list.reduce((n, p) => n + p.geometry.attributes.position.count, 0);
  const log = assetParts('log.fallen', { seed: 1 }, 1);
  assert.ok(verts(casterParts(log)) < verts(log) * 0.7, `hard edges share vertices: ${verts(log)} -> ${verts(casterParts(log))}`);
  const parts = assetParts('tree.oak', { seed: 1 }, 1).filter((p) => p.desc.casts ?? p.desc.castShadow !== false);
  assert.ok(parts.length > 1);
  const merged = casterParts(parts);
  assert.equal(merged, casterParts(parts), 'cached');
  const corners = (list) => list.reduce((n, p) => n + p.geometry.index.count, 0);
  assert.equal(corners(merged), corners(parts));
  // Corner by corner: position and wind x multiplier of the part it came from.
  for (const cut of [false, true]) {
    const from = parts.filter((p) => !!p.desc.alpha === cut), to = merged.filter((p) => ('OM_CASTER_CUTOUT' in p.material.defines) === cut);
    if (!from.length) continue;
    assert.equal(to.length, new Set(from.map((p) => `${p.desc.side}`)).size);
    if (to.length > 1) continue;
    const g = to[0].geometry;
    let k = 0;
    for (const p of from) for (let i = 0; i < p.geometry.index.count; i++, k++) {
      const a = p.geometry.index.getX(i), b = g.index.getX(k), A = p.geometry.attributes, B = g.attributes;
      assert.deepEqual([B.position.getX(b), B.position.getY(b), B.position.getZ(b)], [A.position.getX(a) + 0, A.position.getY(a) + 0, A.position.getZ(a) + 0]);
      if (B.wind) assert.ok(Math.abs(B.wind.getX(b) - (A.wind ? A.wind.getX(a) * p.material.userData.windScale : 0)) < 1e-6);
      if (cut) assert.equal(B.uv.getX(b), A.uv.getX(a));
    }
  }
  assert.equal(casterMaterial({ alpha: 'leaf', wind: true }), casterMaterial({ alpha: 'leaf', wind: true }));
});

test('phones: near casters of trees and rocks are the models the eye sees; far ones are light', () => {
  const s = new ScatterBatches(field(), { mobile: true }), cam = camera(0, 12, 0), fr = overhead();
  s.cullCasters(0, fr, cam, 0.06);
  s.cullCasters(1, fr, cam, 0.47);
  for (const list of s.casters.slice(0, 2)) for (const b of list) assert.ok(b.n <= b.total && b.n * 16 <= b.matrix.array.length, 'fits its buffer');
  const big = /^(tree|rock.boulder)/;
  const cast = s.casters[0].filter((b) => big.test(b.meshes[0].name)).reduce((n, b) => n + b.n, 0);
  assert.equal(cast, s.cells.reduce((n, c) => n + c.entries.reduce((k, e) => k + (big.test(e.g.name) ? e.end - e.start : 0), 0), 0), 'each casts once');
  for (const g of s.groups) {
    if (!big.test(g.name)) continue;
    for (const o of s.groups) if (o.kind === g.kind) assert.equal(o.casters[0][0].batch === g.casters[0][0].batch, o.seed(0) === g.seed(0), `${g.name} ${g.variant} / ${o.variant}`);
  }
  // Trees far from the eye: a few dozen triangles each.
  const tris = (b) => b.meshes.reduce((n, m) => n + m.geometry.index.count / 3, 0);
  const oaks = s.casters[1].filter((b) => b.meshes[0].name.startsWith('tree.oak'));
  const n = oaks.reduce((k, b) => k + b.n, 0), total = oaks.reduce((k, b) => k + b.n * tris(b), 0);
  assert.ok(n > 100 && total / n < 60, `${(total / n).toFixed(0)} triangles per oak`);
  // A coarse box (high camera) takes light trees everywhere and drops what is smaller than three texels.
  s.cullCasters(0, fr, cam, 0.4);
  assert.ok(s.casters[0].filter((b) => b.n && b.meshes[0].name.startsWith('tree')).every((b) => tris(b) < 60));
  const rocks = () => s.casters[1].filter((b) => b.meshes[0].name.startsWith('rock')).reduce((k, b) => k + b.n, 0);
  assert.ok(rocks() > 0);
  s.cullCasters(1, fr, cam, 1.2);
  assert.equal(rocks(), 0);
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
  cam.position.x += 5; cam.updateMatrixWorld();
  assert.equal(pass(cam), 1);
  // Points 60..180 m ahead stay inside the far box although it was fitted 5 m away.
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
