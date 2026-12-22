// Grass streaming (P5a): blades bit-identical to the original per-blade code on every path (main thread,
// worker source run in isolation, worker failure fallback), streaming with integer keys, prioritised
// builds, an LRU of hidden tiles, the detail scale and the per-layer segment LOD.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { PerspectiveCamera, Vector3 } from 'three';
import { WorldMap } from '../src/world/WorldMap.js';
import { GRASS_DEFAULTS, Grass, MOBILE_GRASS, grassSettings } from '../src/world/Grass.js';
import { ShaderLib } from 'three';
import { resetShaderTier, setShaderTier } from '../src/render/tier.js';
import { GrassFields, fieldBytes } from '../src/world/grassFields.js';
import { GrassWorkerClient, grassKernel, grassWorkerSource } from '../src/world/grassWorker.js';
import { createGroundUniforms } from '../src/world/terrainMaterial.js';
import { rng } from '../src/modeler/math.js';

// ------------------------------------------------------------------ fixtures

/** A small map with everything the grass test reads: slopes up to cliffs, painted layers, sea, lake, river, a bald patch. */
function testMap() {
  const map = new WorldMap({ size: 200, resolution: 161, seed: 5 }); // cell 1.25 m
  const t = map.terrain;
  t.fill(5).noise({ amplitude: 6, scale: 60 });
  t.hill({ x: 45, z: -40, radius: 22, height: 28 });
  t.crags({ area: { x: 45, z: -40, radius: 30 } });
  t.island({ margin: 30, depth: 6 });
  map.sea(0);
  map.lake({ x: -40, z: 35, radius: 18, depth: 3 });
  map.river({ points: [[70, 70], [30, 45], [-20, 38]], width: 5 });
  t.paint('dirt', { x: 0, z: 0, radius: 12 }, 0.5);
  t.paint('rock', { x: -10, z: -50, radius: 10 }, 0.4);
  t.paint('snow', { x: 20, z: -20, radius: 9 }, 0.3);
  t.paint('grass', { rect: [-85, -25, -50, 10] }, -1);
  return map;
}

let shared = null;
const fixture = () => shared || (shared = testMap());
const hooksFor = (map, extra = {}) => ({ groundUniforms: createGroundUniforms({}), isWet: (x, z) => map.waterLevelAt(x, z) > -Infinity, ...extra });
const opts = (o = {}) => ({ density: 6, distance: 60, detail: { density: 14, width: 0.034, height: 1.05, distance: 20, tile: 13 }, ...o });
const newGrass = (map, o = {}, hooks = {}) => new Grass(map.terrain, opts(o), hooksFor(map, { worker: null, ...hooks }));

function fnv(arrays) {
  let h = 2166136261 >>> 0;
  for (const a of arrays) {
    const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
const bytesEqual = (a, b) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));

/** The per-blade tile code of Grass#_buildTile before P5a (Terrain queries + the map's isWet hook per blade). */
function referenceTile(terrain, o, noise, isWet, tx, tz) {
  const size = o.tile;
  const x0 = tx * size, z0 = tz * size;
  const perSide = Math.ceil(size * Math.sqrt(o.density));
  const step = size / perSide;
  const r = rng(`grass:${o.layer || 'base'}:${terrain.seed}:${tx}:${tz}`);
  const pos = [], data = [], nrm = [];
  const n = new Vector3();
  let minY = Infinity, maxY = -Infinity;
  for (let j = 0; j < perSide; j++) {
    for (let i = 0; i < perSide; i++) {
      const x = x0 + (i + r()) * step, z = z0 + (j + r()) * step;
      const keep = r(), yaw = r() * Math.PI * 2, rh = r(), rw = r(), rr = r();
      if (!terrain.inBounds(x, z, 0.5)) continue;
      const g = terrain.grassAt(x, z);
      if (g <= 0.02 || keep > g) continue;
      if (isWet && isWet(x, z)) continue;
      const y = terrain.heightAt(x, z);
      const patch = 0.75 + 0.6 * (noise.fbm(x * 0.06, z * 0.06, 0, { octaves: 2 }) * 0.5 + 0.5);
      const h = o.height * patch * (0.65 + rh * 0.7) * Math.min(1, 0.4 + g);
      pos.push(x, y - 0.02, z);
      data.push(yaw, h, o.width * (0.75 + rw * 0.6), rr);
      terrain.normalAt(x, z, n);
      nrm.push(n.x, n.z);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const count = pos.length / 3;
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    for (let c = 0; c < 3; c++) { const t = pos[i * 3 + c]; pos[i * 3 + c] = pos[j * 3 + c]; pos[j * 3 + c] = t; }
    for (let c = 0; c < 4; c++) { const t = data[i * 4 + c]; data[i * 4 + c] = data[j * 4 + c]; data[j * 4 + c] = t; }
    for (let c = 0; c < 2; c++) { const t = nrm[i * 2 + c]; nrm[i * 2 + c] = nrm[j * 2 + c]; nrm[j * 2 + c] = t; }
  }
  return { count, pos: new Float32Array(pos), data: new Float32Array(data), nrm: new Float32Array(nrm), minY, maxY };
}

/** Every tile of a layer that touches the map. */
function allTiles(layer, terrain) {
  const s = layer.o.tile, half = terrain.size / 2, out = [];
  for (let tz = Math.floor(-half / s) - 1; tz <= Math.floor(half / s); tz++) for (let tx = Math.floor(-half / s) - 1; tx <= Math.floor(half / s); tx++) out.push([tx, tz]);
  return out;
}

const arraysOf = (mesh) => {
  const a = mesh.geometry.attributes;
  return [a.iPos.array, a.iData.array, a.iNrm.array];
};

function cameraAt(map, x, z, { height = 1.7, look = [1, 0] } = {}) {
  const cam = new PerspectiveCamera(60, 1, 0.1, 1000);
  const y = map.terrain.heightAt(x, z) + height;
  cam.position.set(x, y, z);
  cam.lookAt(x + look[0] * 10, y, z + look[1] * 10);
  cam.updateMatrixWorld();
  return cam;
}

// ------------------------------------------------------------------ bit-identical blades

test('every tile of both layers is bit-identical to the original per-blade code (dry land, shores, lake, river, sea, layers, cliffs, edges)', () => {
  const map = fixture();
  const grass = newGrass(map);
  const isWet = (x, z) => map.waterLevelAt(x, z) > -Infinity;
  let tiles = 0, blades = 0, shoreNodes = 0;
  for (const layer of [grass, grass.near]) {
    for (const [tx, tz] of allTiles(layer, map.terrain)) {
      const ref = referenceTile(map.terrain, layer.o, grass.noise, isWet, tx, tz);
      const got = layer._buildTile(tx, tz);
      assert.equal(got.count, ref.count, `tile ${layer.o.layer || 'base'} ${tx},${tz}: blade count`);
      if (!ref.count) { assert.equal(got.mesh, null); continue; }
      const [p, d, n] = arraysOf(got.mesh);
      assert.ok(bytesEqual(p, ref.pos) && bytesEqual(d, ref.data) && bytesEqual(n, ref.nrm), `tile ${layer.o.layer || 'base'} ${tx},${tz}: blades differ`);
      const s = got.mesh.geometry.boundingSphere;
      assert.equal(s.center.y, (ref.minY + ref.maxY) / 2);
      assert.equal(s.radius, Math.hypot(layer.o.tile * 0.71, (ref.maxY - ref.minY) / 2 + 1.5));
      tiles++;
      blades += ref.count;
      got.mesh.geometry.dispose();
    }
  }
  for (const v of grass.fields.shore.values()) if (Number.isFinite(v)) shoreNodes++;
  assert.ok(tiles > 150 && blades > 200000, `coverage: ${tiles} tiles, ${blades} blades`);
  assert.ok(shoreNodes > 50, `the fixture must exercise shore nodes (${shoreNodes})`);
});

test('blade hashes are pinned (default densities, a few tiles of each layer)', () => {
  const map = fixture();
  const grass = new Grass(map.terrain, {}, hooksFor(map, { worker: null }));
  assert.equal(grass.o.density, GRASS_DEFAULTS.density);
  const hashes = [];
  for (const [layer, tiles] of [[grass, [[0, 0], [-2, 1], [1, -2], [-1, 1]]], [grass.near, [[0, 0], [-3, 2], [3, -3], [-2, 2]]]]) {
    for (const [tx, tz] of tiles) {
      const t = layer._buildTile(tx, tz);
      hashes.push(t.mesh ? `${t.count}:${fnv(arraysOf(t.mesh))}` : '0');
    }
  }
  assert.deepEqual(hashes, PINNED);
});
const PINNED = ['8749:4d0a829d', '34:cdd91e4c', '2348:02f9f423', '3995:2ec17cab', '5498:2f8c29be', '0', '549:33de1350', '1288:860d57f0'];

// ------------------------------------------------------------------ fields

test('wet classes reproduce isWet at every candidate and cache per node', () => {
  const map = fixture();
  const t = map.terrain;
  const isWet = (x, z) => map.waterLevelAt(x, z) > -Infinity;
  const fields = new GrassFields(t, isWet);
  const r = rng('probe');
  let wet = 0;
  for (let n = 0; n < 40000; n++) {
    const x = (r() - 0.5) * (t.size - 2), z = (r() - 0.5) * (t.size - 2);
    const i = Math.round((x + t.size / 2) / t.cell), j = Math.round((z + t.size / 2) / t.cell);
    const c = fields.classify(i, j);
    const y = t.heightAt(x, z);
    const T = c === 1 ? -Infinity : c === 2 ? Infinity : fields.shore.get(j * t.res + i);
    assert.equal(y < T, isWet(x, z), `(${x}, ${z}) class ${c}`);
    if (isWet(x, z)) wet++;
  }
  assert.ok(wet > 2000, `the sample must hit water (${wet})`);
  const probes = fields.probes;
  fields.classify(80, 80);
  fields.classify(80, 80);
  assert.ok(fields.probes - probes <= 66, 'a node is classified once');
  t.version++;
  const r2 = { i0: 0, j0: 0, w: 0, h: 0 };
  fields.region(0, 0, 22, r2);
  fields.fill(r2, new ArrayBuffer(fieldBytes(r2.w * r2.h)));
  assert.equal(fields.shore.size + [...fields.classes].filter(Boolean).length > 0, true);
  assert.ok([...fields.classes].filter(Boolean).length <= r2.w * r2.h, 'a terrain edit drops the cache');
});

test('regions that cannot grow grass need no build (bald patch, open water)', () => {
  const map = fixture();
  const grass = newGrass(map);
  const r = grass._reg;
  // The bald rectangle [-85, -25, -50, 10] holds a whole 13 m detail tile at (-6, -1): no grass layer there.
  const q = grass.near._prepare(-6, -1, null);
  assert.equal(q.empty, true);
  // Open sea beyond the island margin.
  const s = grass._prepare(-5, -5, null);
  assert.equal(s.empty, true);
  assert.ok(r.w > 0);
});

// ------------------------------------------------------------------ worker paths

/** A Worker stand-in: runs the worker source in its own vm context, messages cloned (and transferred) asynchronously. */
class VmWorker {
  constructor(src, { failAfter = Infinity, silent = false } = {}) {
    this.onmessage = null;
    this.onerror = null;
    this.onmessageerror = null;
    this.terminated = false;
    this.sent = 0;
    this.failAfter = failAfter;
    this.silent = silent;
    const self = { onmessage: null, postMessage: (m, transfer) => this._reply(m, transfer) };
    this.scope = self;
    if (!silent) vm.runInNewContext(src, { self });
  }

  postMessage(m, transfer = []) {
    if (this.terminated) return;
    const data = structuredClone(m, { transfer });
    if (++this.sent > this.failAfter) {
      setImmediate(() => this.onerror && this.onerror({ message: 'boom', preventDefault() {} }));
      return;
    }
    if (this.silent) return;
    setImmediate(() => !this.terminated && this.scope.onmessage({ data }));
  }

  _reply(m, transfer) {
    const data = structuredClone(m, { transfer });
    setImmediate(() => !this.terminated && this.onmessage && this.onmessage({ data }));
  }

  terminate() {
    this.terminated = true;
  }
}
const tick = () => new Promise((r) => setImmediate(r));

async function streamUntilDone(grass, cam, max = 400) {
  for (let i = 0; i < max; i++) {
    if (grass.update(cam) === 0 && grass.root._done.length === 0 && (!grass.near || grass.near._done.length === 0)) return i;
    await tick();
    await tick();
  }
  throw new Error('streaming did not finish');
}

/** visible tiles of both layers: key -> blade bytes hash. */
function visibleHashes(grass) {
  const out = new Map();
  for (const layer of [grass, grass.near]) for (const [k, t] of layer.tiles) out.set(`${layer.o.layer || 'base'}:${k}`, `${t.count}:${fnv(arraysOf(t.mesh))}`);
  return out;
}

test('the worker source runs in isolation and builds the same tiles as the main thread', async () => {
  const map = fixture();
  const cam = cameraAt(map, 12, 6);
  const client = new GrassWorkerClient(new VmWorker(grassWorkerSource()));
  const viaWorker = newGrass(map, {}, { worker: client });
  // Until the worker answers, tiles are built on the main thread: nothing waits on a worker that may never start.
  assert.equal(client.state, 'starting');
  for (let i = 0; i < 20 && !client.ready; i++) await tick();
  assert.equal(client.state, 'ready');
  await streamUntilDone(viaWorker, cam);
  assert.equal(viaWorker.stats.mode, 'worker');
  assert.ok(viaWorker.stats.workerTiles > 20, `worker tiles: ${viaWorker.stats.workerTiles}`);
  assert.ok(viaWorker.stats.mainTiles <= 1, `only the tile under the camera is built on the main thread (${viaWorker.stats.mainTiles})`);
  const onMain = newGrass(map);
  onMain.update(cam, Infinity);
  const a = visibleHashes(viaWorker), b = visibleHashes(onMain);
  assert.equal(a.size, b.size);
  assert.ok(a.size > 20);
  for (const [k, v] of b) assert.equal(a.get(k), v, `tile ${k}`);
});

test('a worker that fails or never answers falls back to the main thread with the same blades', async () => {
  const map = fixture();
  const cam = cameraAt(map, -20, -25, { look: [0, 1] });
  const ref = newGrass(map);
  ref.update(cam, Infinity);
  const want = visibleHashes(ref);

  const failing = new GrassWorkerClient(new VmWorker(grassWorkerSource(), { failAfter: 4 }));
  const g1 = newGrass(map, {}, { worker: failing });
  await streamUntilDone(g1, cam);
  assert.equal(failing.state, 'failed');
  assert.ok(g1.stats.mainTiles > 0);
  assert.deepEqual(visibleHashes(g1), want);

  const silent = new GrassWorkerClient(new VmWorker('', { silent: true }), null, { startTimeout: 0 });
  const g2 = newGrass(map, {}, { worker: silent });
  g2.update(cam); // queues builds on a worker that never answers
  await tick();
  await streamUntilDone(g2, cam);
  assert.equal(silent.state, 'failed');
  assert.deepEqual(visibleHashes(g2), want);
});

test('the kernel stringifies into a self-contained worker script', () => {
  const src = grassWorkerSource();
  assert.match(src, /^\(function grassKernel\(\) \{/);
  assert.ok(src.endsWith('.serve(self);\n'));
  // No free references to module scope: the script runs in a bare context.
  const posted = [];
  vm.runInNewContext(src, { self: { postMessage: (m) => posted.push(m) } });
  assert.equal(posted[0].type, 'ready');
  assert.equal(typeof grassKernel().buildTile, 'function');
});

// ------------------------------------------------------------------ streaming

test('settled tiles match the original needed set and level of detail', () => {
  const map = fixture();
  const grass = newGrass(map);
  const poses = [[12, 6, 1.7], [-30, -20, 1.7], [60, -50, 30], [-85, 80, 4], [0, 0, 70]];
  for (const [x, z, h] of poses) {
    const cam = cameraAt(map, x, z, { height: h });
    grass.update(cam, Infinity);
    grass.update(cam, Infinity); // the second pass applies the LOD to the tiles built in the first
    for (const layer of [grass, grass.near]) {
      const o = layer.o, size = o.tile;
      const groundY = map.terrain.heightAt(cam.position.x, cam.position.z);
      const alt = Math.max(0, cam.position.y - groundY);
      const reach = Math.sqrt(Math.max(0, o.distance * o.distance - alt * alt));
      const want = new Map();
      if (reach > 0) {
        const t0x = Math.floor((cam.position.x - reach) / size), t1x = Math.floor((cam.position.x + reach) / size);
        const t0z = Math.floor((cam.position.z - reach) / size), t1z = Math.floor((cam.position.z + reach) / size);
        for (let tz = t0z; tz <= t1z; tz++) {
          for (let tx = t0x; tx <= t1x; tx++) {
            const cx = (tx + 0.5) * size, cz = (tz + 0.5) * size;
            const d = Math.hypot(cx - cam.position.x, cz - cam.position.z);
            if (d > reach + size * 0.71 || !map.terrain.inBounds(cx, cz, -size)) continue;
            const ref = referenceTile(map.terrain, o, grass.noise, (px, pz) => map.waterLevelAt(px, pz) > -Infinity, tx, tz);
            if (!ref.count) continue;
            const lod = d < o.distance * 0.3 ? 1 : Math.max(0.28, 1 - ((d - o.distance * 0.3) / (o.distance * 0.7)) * 0.72);
            want.set(`${tx},${tz}`, Math.max(1, Math.floor(ref.count * lod)));
          }
        }
      }
      const got = new Map([...layer.tiles.values()].map((t) => [`${t.tx},${t.tz}`, t.mesh.geometry.instanceCount]));
      assert.deepEqual(got, want, `pose ${x},${z},${h} layer ${o.layer || 'base'}`);
      assert.equal(layer.object.children.filter((c) => c.isMesh).length, want.size);
    }
    assert.equal(grass.pending, 0);
  }
});

test('integer keys, static tile matrices, shared blade template', () => {
  const map = fixture();
  const grass = newGrass(map);
  grass.update(cameraAt(map, 12, 6), Infinity);
  const tiles = [...grass.tiles.values()];
  assert.ok(tiles.length > 5);
  assert.ok([...grass.tiles.keys()].every(Number.isInteger));
  assert.ok(tiles.every((t) => t.mesh.matrixAutoUpdate === false));
  const pos = new Set(tiles.map((t) => t.mesh.geometry.attributes.position));
  const idx = new Set(tiles.map((t) => t.mesh.geometry.index));
  // One template per geometry level (3, 2 and 1 quads per blade), shared by every tile of the level.
  assert.equal(pos.size, new Set(tiles.map((t) => t.segs)).size);
  assert.equal(idx.size, pos.size);
  assert.ok(pos.size <= 3 && tiles.length > pos.size);
});

test('tiles that leave the view are cached and come back without a rebuild', () => {
  const map = fixture();
  const grass = newGrass(map, { cache: 64, detail: false });
  const a = cameraAt(map, -40, -40), b = cameraAt(map, 70, 70);
  grass.update(a, Infinity);
  const built = grass.stats.mainTiles;
  const atA = new Set(grass.tiles.keys());
  grass.update(b, Infinity);
  assert.ok(grass._lruSize > 0, 'tiles out of view are kept');
  const before = grass.stats.mainTiles;
  grass.update(a, Infinity);
  assert.deepEqual(new Set(grass.tiles.keys()), atA);
  assert.ok(grass.stats.cacheHits > 0);
  assert.ok(grass.stats.mainTiles - before < atA.size, `rebuilt ${grass.stats.mainTiles - before} of ${atA.size}`);
  assert.ok(built > 0);
  // A small cache evicts the least recently used tiles (and frees them).
  const small = newGrass(map, { cache: 2, detail: false });
  small.update(a, Infinity);
  small.update(b, Infinity);
  assert.ok(small._lruSize <= 2 && small.stats.evicted > 0);
});

test('missing tiles are built nearest first, ahead of the camera before behind it', () => {
  const map = fixture();
  const grass = newGrass(map, { detail: false, budgetMs: 1e9 });
  const order = [];
  const build = grass._buildTile.bind(grass);
  grass._buildTile = (tx, tz) => { order.push([tx, tz]); return build(tx, tz); };
  const cam = cameraAt(map, 10, 10, { look: [1, 0] });
  for (let i = 0; i < 40; i++) grass.update(cam, 1);
  const size = grass.o.tile;
  const d = ([tx, tz]) => Math.hypot((tx + 0.5) * size - 10, (tz + 0.5) * size - 10);
  const behind = ([tx]) => (tx + 0.5) * size - 10 < -size;
  const score = (t) => d(t) * (behind(t) ? 2 : 1);
  assert.ok(order.length >= 20);
  assert.ok(d(order[0]) <= size * 0.71, 'the tile under the camera comes first');
  for (let i = 1; i < order.length; i++) assert.ok(score(order[i]) >= score(order[i - 1]), `build ${i}: ${JSON.stringify(order.slice(0, i + 1))}`);
  // The view direction matters: some tile behind the camera waits for a farther one ahead.
  const late = order.findIndex((t, i) => behind(t) && order.slice(0, i).some((u) => !behind(u) && d(u) > d(t)));
  assert.ok(late > 0, 'a nearer tile behind the camera is built after a farther one ahead');
});

test('moving fast fetches the tiles where the camera is heading', () => {
  const map = fixture();
  const grass = newGrass(map, { detail: false, budgetMs: 1e9 });
  const cam = cameraAt(map, -60, 0, { look: [1, 0] });
  grass.update(cam, Infinity);
  const built = [];
  const build = grass._buildTile.bind(grass);
  grass._buildTile = (tx, tz) => { built.push({ tx, tz, x: cam.position.x }); return build(tx, tz); };
  const size = grass.o.tile, R = grass.o.distance + size * 0.71;
  for (let i = 0; i < 10; i++) {
    cam.position.x += 3; // 3 m per update, looking and moving along +x
    cam.updateMatrixWorld();
    grass.update(cam, 2);
  }
  assert.ok(built.length > 0);
  for (const b of built) assert.ok((b.tx + 0.5) * size > b.x, `tile ${b.tx},${b.tz} built behind the camera at x=${b.x}`);
  // Some of them are not needed yet: fetched around where the camera will be.
  const early = built.filter((b) => Math.hypot((b.tx + 0.5) * size - b.x, (b.tz + 0.5) * size) > R);
  assert.ok(early.length > 0, 'prefetch ahead');
  assert.ok(grass.root._view.moving && grass.root._view.look > 0);
  assert.equal(grass.pending, 0, 'the tiles needed now came first');
});

test('pending counts the tiles still missing; settle builds them all', () => {
  const map = fixture();
  const grass = newGrass(map);
  const cam = cameraAt(map, 30, 10);
  const p = grass.update(cam, 1);
  assert.ok(p > 0, `pending ${p}`);
  assert.equal(grass.update(cam, Infinity), 0);
  assert.equal(grass.pending, 0);
  assert.ok(grass.bladeCount() > 0);
});

test('detail scale shrinks the grass radius of both layers', () => {
  const map = fixture();
  const grass = newGrass(map);
  const cam = cameraAt(map, 12, 6);
  grass.update(cam, Infinity);
  const full = grass.tiles.size, fullNear = grass.near.tiles.size;
  grass.setDetailScale(0.5);
  grass.update(cam, Infinity);
  assert.ok(grass.tiles.size < full && grass.near.tiles.size <= fullNear);
  assert.equal(grass.uniforms.uGrassFar.value, grass.o.distance * 0.5);
  assert.equal(grass.near.uniforms.uGrassFar.value, grass.near.o.distance * 0.5);
  grass.setDetailScale(1);
  grass.update(cam, Infinity);
  assert.equal(grass.tiles.size, full);
  assert.equal(grass.uniforms.uGrassFar.value, grass.o.distance);
});

test('per-layer segment LOD: fewer quads per blade in far tiles', () => {
  const map = fixture();
  const grass = newGrass(map, { segments: 3, segmentsFar: 2, segmentsFarFrom: 8, segmentsEnd: null, detail: { density: 14, width: 0.034, height: 1.05, distance: 20, tile: 13, segments: 4, segmentsFar: 3, segmentsFarFrom: 5 } });
  const cam = cameraAt(map, 12, 6);
  grass.update(cam, Infinity);
  grass.update(cam, Infinity);
  const verts = (t) => t.mesh.geometry.attributes.position.count;
  const near = [...grass.tiles.values()].filter((t) => verts(t) === 7);
  const far = [...grass.tiles.values()].filter((t) => verts(t) === 5);
  assert.ok(near.length >= 1 && far.length > near.length, `${near.length} near, ${far.length} far`);
  assert.ok([...grass.near.tiles.values()].some((t) => verts(t) === 7));
  // One level each when the options say so.
  const plain = newGrass(map, { segmentsFar: null, segmentsEnd: null });
  plain.update(cam, Infinity);
  plain.update(cam, Infinity);
  assert.ok([...plain.tiles.values()].every((t) => verts(t) === 7));
  assert.ok([...plain.near.tiles.values()].every((t) => verts(t) === 11));
});

test('the desktop defaults draw the same blades with far fewer triangles', () => {
  const map = new WorldMap({ size: 320, seed: 3 });
  map.terrain.fill(4);
  const cam = cameraAt(map, 0, 0);
  const count = (o) => {
    const g = new Grass(map.terrain, o, hooksFor(map, { worker: null }));
    g.update(cam, Infinity);
    g.update(cam, Infinity);
    const out = { blades: g.bladeCount(), triangles: g.triangleCount() };
    g.dispose();
    return out;
  };
  const { detail } = GRASS_DEFAULTS;
  const before = count({ segmentsFar: null, segmentsEnd: null, detail: { ...detail, segmentsFar: null } }), after = count({});
  assert.equal(after.blades, before.blades);
  assert.ok(after.triangles < before.triangles * 0.6, `${after.triangles} of ${before.triangles}`);
});

test('dispose frees every tile', () => {
  const map = fixture();
  const grass = newGrass(map);
  grass.update(cameraAt(map, 12, 6), Infinity);
  grass.dispose();
  assert.equal(grass.tiles.size, 0);
  assert.equal(grass.object.children.filter((c) => c.isMesh).length, 0);
  assert.equal(grass.bladeCount(), 0);
});

test('the mobile tier uses MOBILE_GRASS unless the map set the option', () => {
  assert.deepEqual(grassSettings({ height: 0.4 }, false), { ...GRASS_DEFAULTS, height: 0.4 });
  const m = grassSettings({ height: 0.4, distance: 90 }, true);
  assert.equal(m.density, MOBILE_GRASS.density);
  assert.equal(m.height, 0.4);
  assert.equal(m.distance, 90); // set by the map
  assert.equal(grassSettings({ density: 24 }, true).density, MOBILE_GRASS.maxDensity); // capped
  assert.equal(grassSettings({ density: 5 }, true).density, 5);
  assert.equal(grassSettings({ detail: false }, true).detail, false);
  const map = fixture();
  try {
    setShaderTier('mobile');
    const g = new Grass(map.terrain, {}, hooksFor(map, { worker: null }));
    assert.equal(g.o.segmentsFar, 2);
    assert.equal(g.near.o.segments, 3);
    assert.equal(g.near.o.distance, MOBILE_GRASS.detail.distance);
    const t = g._buildTile(0, 0);
    assert.equal(t.mesh.castShadow, false);
    // A disc of the full reach, thinned by the LOD, seen through a wide view: within the phone budget.
    const o = g.o, cells = 400;
    let n = 0;
    for (let i = 0; i < cells; i++) {
      const d = ((i + 0.5) / cells) * o.distance, f = d / o.distance;
      n += o.maxDensity * 2 * Math.PI * d * (o.distance / cells) * (f < 0.3 ? 1 : 1 - ((f - 0.3) / 0.7) * 0.72);
    }
    assert.ok(n * 0.45 + g.near.o.density * Math.PI * g.near.o.distance ** 2 < 60000, `${n} blades around the camera`);
    g.dispose();
  } finally { resetShaderTier(); }
});

test('the blade program: colour and light in the vertex stage, one shadow lookup per fragment', () => {
  const map = fixture();
  const g = new Grass(map.terrain, {}, hooksFor(map, { worker: null }));
  const shader = { uniforms: {}, vertexShader: ShaderLib.toon.vertexShader, fragmentShader: ShaderLib.toon.fragmentShader };
  g.material.onBeforeCompile(shader, null);
  const vs = shader.vertexShader;
  const main = shader.fragmentShader.slice(shader.fragmentShader.lastIndexOf('void main() {')).replace(/#if 0\n[\s\S]*?\n#endif/g, '');
  assert.match(vs, /omGroundFields\(iPos\.xz\)/);
  assert.match(vs, /vGrassSun = /);
  assert.doesNotMatch(shader.fragmentShader, /omGrassColor/);
  assert.equal(main.split('omGrade(').length - 1, 1); // graded once: the shared fog block, which grades too, is compiled out
  assert.ok(shader.uniforms.uGroundFields && shader.uniforms.uGrassLook);
  // The sward: read once per vertex, before the colour functions that use it.
  assert.equal(vs.split('omReadSward(iPos.xz);').length - 1, 1);
  assert.ok(vs.indexOf('omReadSward(iPos.xz);') < vs.indexOf('omGrassColorFields(iPos.xz'));
  for (const u of ['uSward', 'uBloom', 'uSwardParams', 'uGrassStraw', 'uGrassLush', 'uLitter']) assert.ok(shader.uniforms[u], u);
  g.dispose();
});
