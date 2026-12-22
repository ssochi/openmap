import test from 'node:test';
import assert from 'node:assert/strict';
import { BackSide, DoubleSide, Frustum, Matrix4, OrthographicCamera, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { assetInfo, assetParts } from '../src/assets/index.js';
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

test('desktop levels: near trees are the model, every step is lighter, far ones share one variant', () => {
  const s = new ScatterBatches(field(), {}), size = (b) => b.meshes.reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0);
  for (const g of s.groups) {
    const r = detailRules(assetInfo(g.name), g.size, false);
    assert.deepEqual(r.levels.length, r.lods.length);
    assert.equal(g.batches.length, r.lods.length + 1);
    for (let i = 1; i < r.lods.length; i++) assert.ok(r.lods[i] > r.lods[i - 1] * 1.2, `${g.name}: ${r.lods}`);
    // Small plants change little in size, but share batches (another seed may be a few triangles heavier).
    if (g.size > 1.2) for (let i = 1; i < g.batches.length; i++) assert.ok(size(g.batches[i]) < size(g.batches[i - 1]), `${g.name}, batch ${i}`);
    if (g.name.startsWith('tree.')) {
      assert.deepEqual(r.levels, [0.5, 1, 2, 2.5, 3]);
      assert.ok(r.lods[0] >= 35, 'the full model as far as its leaves can be told apart');
      assert.ok(size(g.batches[4]) <= 112 && size(g.batches[5]) <= 40);
    }
  }
  const oaks = s.groups.filter((g) => g.name === 'tree.oak');
  assert.ok(oaks.length > 1);
  for (const i of [3, 4, 5]) assert.equal(new Set(oaks.map((g) => g.batches[i])).size, 1);
  assert.equal(new Set(oaks.map((g) => g.batches[1])).size, oaks.length);
});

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

/** What every instance casts with / is drawn with: position -> [{ seed, level }]; the kinds of `list` with seeds 1..4. */
function models(list, batches, shadow) {
  const of = new Map(), out = new Map();
  const id = ({ index, attributes: { position: p } }) => [index?.count, ...[0, 1, 2, 5, 9].flatMap((i) => [p.getX(i), p.getY(i), p.getZ(i)]).map((v) => v.toFixed(5))].join();
  for (const name of new Set(list.map((i) => i.name))) for (const seed of [1, 2, 3, 4]) for (const level of [0, 1, 2, 3]) {
    const parts = assetParts(name, { seed }, level);
    for (const p of shadow ? casterParts(parts, (q) => q.desc.casts ?? q.desc.castShadow !== false) : parts) if (!of.has(id(p.geometry))) of.set(id(p.geometry), { seed, level });
  }
  for (const b of batches) for (let i = 0; i < b.n; i++) {
    const k = key(b.matrix.array, i);
    out.set(k, [...(out.get(k) || []), of.get(id(b.meshes[0].geometry))]);
  }
  return out;
}

for (const mobile of [true, false]) {
  test(`things without view levels cast their own seed in every cascade (${mobile ? 'mobile' : 'full'})`, () => {
    const names = ['stump', 'branch.twigs', 'camp.fire', 'camp.firewood', 'marker.cairn', 'log.fallen', 'fence.wood'];
    const list = field(250, 60, names), s = new ScatterBatches(list, { mobile }), cam = camera(0, 12, 0, [0, 0, 1]);
    for (const [c, casters] of s.casters.slice(0, mobile ? 2 : 3).entries()) {
      s.cullCasters(c, overhead(), cam, 0.05);
      const cast = models(list, casters, true);
      assert.ok(cast.size > 40, `cascade ${c}: ${cast.size}`);
      for (const g of s.groups) for (const e of s.cells.flatMap((q) => q.entries.filter((x) => x.g === g))) for (let i = e.start; i < e.end; i++) {
        for (const m of cast.get(key(s.src, i)) || []) assert.equal(m.seed, g.seed(0), `${g.name} in cascade ${c}`);
      }
    }
  });
}

test('phones: a near shadow changes only together with the object that casts it', () => {
  const list = field(500, 420, ['tree.oak', 'tree.pine', 'tree.sapling', 'rock.boulder', 'bush.round', 'stump']);
  const s = new ScatterBatches(list, { mobile: true }), fr = overhead();
  for (const detail of [1, 0.6]) {
    s.setDetailScale(detail);
    let last = null, changes = 0;
    for (let x = -40; x <= 40; x += 0.25) {
      const cam = camera(x, 12, 0, [x, 12, 100]);
      cam.fov = 170; cam.aspect = 8; cam.updateProjectionMatrix(); // half the field is in view
      s.cull(cam);
      s.cullCasters(0, fr, cam, 0.06);
      const seen = models(list, s.batches, false), cast = models(list, s.casters[0], true);
      for (const [k, [m]] of seen) {
        const c = cast.get(k);
        if (!c) continue; // too small, or beyond its draw distance
        assert.equal(c.length, 1);
        assert.equal(c[0].seed, m.seed, `${k} at x = ${x}`);
        const before = last?.get(k);
        if (before && (before.c.seed !== c[0].seed || before.c.level !== c[0].level)) { changes++; assert.notEqual(before.m.level, m.level); }
      }
      last = new Map([...seen].filter(([k]) => cast.has(k)).map(([k, [m]]) => [k, { m, c: cast.get(k)[0] }]));
    }
    assert.ok(changes > 20, `${changes} changes`);
  }
});

test('light casters keep the leaf cards of a sapling', () => {
  const s = new ScatterBatches(field(60, 40, ['tree.sapling']), { mobile: true }), tris = (list) => list.reduce((n, p) => n + p.geometry.index.count / 3, 0);
  for (const level of [2, 3]) {
    const batches = s.casters.flat().filter((b) => b.meshes[0].name === `tree.sapling:${level}`);
    assert.ok(batches.length);
    for (const b of batches) {
      assert.ok(b.meshes.some((m) => 'OM_CASTER_CUTOUT' in m.material.defines), `level ${level}`);
      assert.ok([1, 2, 3, 4].some((seed) => tris(assetParts('tree.sapling', { seed }, level)) === tris(b.meshes)));
    }
  }
});

test('the sphere a caster is culled by holds all its vertices', () => {
  for (const mobile of [true, false]) {
    const s = new ScatterBatches(field(80, 60, ['tree.pine', 'tree.sapling', 'rock.boulder', 'stump', 'log.fallen']), { mobile }), m = new Matrix4(), p = new Vector3(), c = new Vector3();
    for (const { entries } of s.cells) for (const { g, start, end } of entries) for (let i = start; i < end; i++) {
      c.fromArray(s.casts, i * 4);
      m.fromArray(s.src, i * 16);
      for (const { batch } of g.casters.flatMap((list) => list || [])) for (const { geometry: { attributes: { position } } } of batch.meshes) {
        for (let v = 0; v < position.count; v += 3) assert.ok(p.fromBufferAttribute(position, v).applyMatrix4(m).distanceTo(c) <= s.casts[i * 4 + 3] + 1e-3, g.name);
      }
    }
  }
});

test('phone shadow budget: both cascades of bench-forest', async () => {
  const { setShaderTier, resetShaderTier } = await import('../src/render/tier.js');
  const { WorldMap } = await import('../src/world/WorldMap.js');
  const forest = await import('../maps/bench-forest.js');
  setShaderTier('mobile');
  try {
    const map = new WorldMap(forest.config);
    forest.default(map);
    const world = map.grass(false).environment({ shadowMapSize: 1024 }).build(new Scene()), { shadow } = world.env.sun;
    const { position: [px, , pz], target: [tx, , tz] } = map.viewOptions, view = Math.atan2(tz - pz, tx - px);
    for (const [fov, aspect] of [[70, 390 / 844], [42.3, 844 / 390]]) for (const hour of [8.6, 6.5, 17.5, 18.4]) for (const [dx, dz] of [[0, 0], [40, 0], [-30, 30], [0, -50]]) for (const turn of [0, 2, 4]) {
      const x = px + dx, z = pz + dz, y = map.terrain.heightAt(x, z) + 1.7;
      const cam = new PerspectiveCamera(fov, aspect, 0.12, 8000);
      cam.position.set(x, y, z);
      cam.lookAt(x + Math.cos(view + turn), y, z + Math.sin(view + turn));
      world.env.setTime(hour);
      shadow.refreshFar();
      world.update(cam, 0);
      shadow.updateMatrices(world.env.sun, cam);
      let draws = 2, tris = (2 * world.terrainMesh.geometry.index.count * (world.terrainMesh.count ?? 1)) / 3;
      for (const list of map.scatterer.batches.casters) for (const b of list) for (const m of b.meshes) if (m.visible) { draws++; tris += (m.count * m.geometry.index.count) / 3; }
      assert.ok(tris <= 250e3 && draws <= 100, `fov ${fov}, ${hour} h at ${dx}, ${dz}, turned ${turn}: ${Math.round(tris)} triangles, ${draws} draws`);
    }
  } finally {
    resetShaderTier();
  }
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
