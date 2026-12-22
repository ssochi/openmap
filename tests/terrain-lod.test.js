// Terrain level of detail (src/world/TerrainChunks.js), checked with TerrainLod.vertexAt, the JS twin of the
// vertex shader: watertight, pop-free, inside its bounds, deterministic, within the triangle budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BackSide, OrthographicCamera, PerspectiveCamera, Scene, ShaderLib, Vector3 } from 'three';
import { Terrain } from '../src/world/Terrain.js';
import { WorldMap } from '../src/world/WorldMap.js';
import {
  MAX_PIECES, PATCH, PLAIN_ERROR, TERRAIN_LOD_GLSL, TerrainLod, createNormalTexture, heightLevels, patchGeometry, plainPatchGeometry,
} from '../src/world/TerrainChunks.js';
import { createGroundUniforms, createTerrainMaterial } from '../src/world/terrainMaterial.js';
import { createSun } from '../src/render/shadows.js';
import { RENDER_ORDER } from '../src/render/order.js';
import { resetShaderTier, setShaderTier } from '../src/render/tier.js';
import { rng } from '../src/modeler/math.js';

/** Mountains, a cliff and small bumps: every level has something to simplify. */
function hills(size, resolution, seed = 5) {
  const t = new Terrain({ size, resolution, seed });
  t.noise({ amplitude: size * 0.02, scale: size * 0.2, octaves: 5 });
  t.mountain({ x: -size * 0.2, z: -size * 0.15, radius: size * 0.2, height: size * 0.14 });
  t.plateau({ x: size * 0.22, z: size * 0.2, radius: size * 0.1, height: size * 0.05, falloff: 0.1 });
  return t;
}

function cameraAt(x, y, z, target = [0, 0, 0], fov = 58, aspect = 390 / 844) {
  const cam = new PerspectiveCamera(fov, aspect, 0.3, 8000);
  cam.position.set(x, y, z);
  cam.lookAt(...target);
  cam.updateMatrixWorld();
  return cam;
}

const { ranges, ...GRID } = (() => {
  const g = patchGeometry();
  return { ranges: g.userData.ranges, index: g.index.array, position: g.attributes.position };
})();

const levelOf = (lod, p) => lod.pieces.code[p] >> 18;

test('shared piece: 16-bit indices, full grid, alternating diagonals, a coarse variant', () => {
  const g = patchGeometry();
  assert.ok(g.index.array instanceof Uint16Array);
  assert.equal(g.attributes.position.array.BYTES_PER_ELEMENT, 1);
  for (const step of [1, 2]) {
    const [start, count] = ranges[step];
    assert.equal(count, ((PATCH / step) ** 2) * 6);
    let area = 0;
    for (let k = start; k < start + count; k += 3) {
      const [a, b, c] = [0, 1, 2].map((q) => { const v = GRID.index[k + q]; return [GRID.position.getX(v), GRID.position.getZ(v)]; });
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      assert.equal(cross, -step * step, 'faces up, half a quad each');
      area -= cross / 2;
    }
    assert.equal(area, PATCH * PATCH);
  }
  // The first quads split like Terrain.toGeometry().
  const flat = new Terrain({ size: PATCH, resolution: PATCH + 1 }).toGeometry().index.array;
  const key = (idx, from, n) => { const s = new Set(); for (let k = from; k < from + n; k += 3) s.add([idx[k], idx[k + 1], idx[k + 2]].sort((a, b) => a - b).join()); return s; };
  assert.deepEqual([...key(GRID.index, 0, PATCH * PATCH * 6)].sort(), [...key(flat, 0, flat.length)].sort());
});

/** Every non-degenerate edge on the rim of a piece must be there exactly twice (once on the border of the map). */
function assertWatertight(lod, step, label) {
  const edges = new Map();
  const id = (v) => `${v.x},${v.y},${v.z}`;
  const half = lod.half;
  for (let p = 0; p < lod.pieces.count; p++) {
    for (let side = 0; side < 4; side++) {
      let prev = null;
      for (let i = 0; i <= PATCH; i += step) {
        const v = side === 0 ? lod.vertexAt(p, i, 0, step) : side === 1 ? lod.vertexAt(p, i, PATCH, step) : side === 2 ? lod.vertexAt(p, 0, i, step) : lod.vertexAt(p, PATCH, i, step);
        if (prev && (prev.x !== v.x || prev.z !== v.z)) {
          const k = [id(prev), id(v)].sort().join(' | ');
          const border = (prev.x === v.x && Math.abs(Math.abs(v.x) - half) < 1e-9) || (prev.z === v.z && Math.abs(Math.abs(v.z) - half) < 1e-9);
          const e = edges.get(k) ?? { n: 0, border, p };
          e.n++;
          edges.set(k, e);
        } else if (prev) assert.equal(prev.y, v.y, `${label}: merged vertices share their height`);
        prev = v;
      }
    }
  }
  let single = 0;
  for (const [k, e] of edges) {
    if (e.border) continue;
    if (e.n !== 2) { single++; if (single === 1) console.error(label, k, e, 'level', levelOf(lod, e.p)); }
  }
  assert.equal(single, 0, `${label}: open edges between pieces`);
}

test('neighbouring pieces share every edge exactly, at every pair of levels', () => {
  for (const [size, res] of [[1536, 1025], [512, 513], [200, 201], [300, 334]]) {
    const t = hills(size, res);
    const lod = new TerrainLod(t, { range: 1 }); // the smallest allowed range: most level changes
    const pairs = new Set();
    const r = rng(res);
    for (let c = 0; c < 6; c++) {
      const x = (r() - 0.5) * size * 1.1, z = (r() - 0.5) * size * 1.1;
      const y = t.heightAt(x, z) + [1.7, 1.7, 20, 60, 200, 700][c];
      lod.update(cameraAt(x, y, z));
      for (let p = 0; p < lod.pieces.count; p++) pairs.add(levelOf(lod, p));
      for (const step of [1, 2]) assertWatertight(lod, step, `${size}/${res} camera ${c} step ${step}`);
    }
    if (size === 1536) assert.ok(pairs.size >= 4, `levels seen: ${[...pairs]}`);
  }
});

test('pieces cover the map once, front to back, and contain their vertices', () => {
  const t = hills(768, 513);
  const lod = new TerrainLod(t, { range: 1 });
  const cam = cameraAt(100, t.heightAt(100, 40) + 5, 40);
  lod.update(cam);
  const { count, box } = lod.pieces;
  let area = 0, inversions = 0, last = 0;
  for (let p = 0; p < count; p++) {
    const b = box.subarray(p * 6, p * 6 + 6);
    area += (b[3] - b[0]) * (b[5] - b[2]);
    for (let j = 0; j <= PATCH; j++) {
      for (let i = 0; i <= PATCH; i++) {
        const q = lod.vertexAt(p, i, j);
        assert.ok(q.x >= b[0] - 1e-9 && q.x <= b[3] + 1e-9 && q.z >= b[2] - 1e-9 && q.z <= b[5] + 1e-9, 'inside in xz');
        assert.ok(q.y >= b[1] - 1e-4 && q.y <= b[4] + 1e-4, 'inside in y');
      }
    }
    const d = Math.max(b[0] - cam.position.x, 0, cam.position.x - b[3]) + Math.max(b[2] - cam.position.z, 0, cam.position.z - b[5]);
    if (d < last) inversions++;
    last = d;
  }
  assert.ok(Math.abs(area - 768 * 768) < 1e-6, 'no gaps, no overlaps');
  assert.ok(inversions < count * 0.45, `${inversions} of ${count} out of order`);
  assert.ok(box[0] <= 100 && box[3] >= 100 && box[2] <= 40 && box[5] >= 40, 'the piece under the camera comes first');
});

/** Height of the drawn surface at (x, z): the triangle of the piece over that point. */
function surfaceAt(lod, x, z) {
  const { count, box } = lod.pieces, cell = lod.terrain.cell;
  for (let p = 0; p < count; p++) {
    const o = p * 6;
    if (x < box[o] || x > box[o + 3] || z < box[o + 2] || z > box[o + 5]) continue;
    const s = cell * 2 ** levelOf(lod, p);
    const i = Math.min(PATCH - 1, Math.floor((x - box[o]) / s)), j = Math.min(PATCH - 1, Math.floor((z - box[o + 2]) / s));
    // Merged vertices move along an edge, so look at the triangles around the quad too.
    for (const [di, dj] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= PATCH || b >= PATCH) continue;
      const q = [lod.vertexAt(p, a, b), lod.vertexAt(p, a + 1, b), lod.vertexAt(p, a, b + 1), lod.vertexAt(p, a + 1, b + 1)];
      for (const [A, B, C] of (a + b) & 1 ? [[q[0], q[2], q[1]], [q[1], q[2], q[3]]] : [[q[0], q[2], q[3]], [q[0], q[3], q[1]]]) {
        const det = (B.z - C.z) * (A.x - C.x) + (C.x - B.x) * (A.z - C.z);
        if (Math.abs(det) < 1e-9) continue;
        const u = ((B.z - C.z) * (x - C.x) + (C.x - B.x) * (z - C.z)) / det, w = ((C.z - A.z) * (x - C.x) + (A.x - C.x) * (z - C.z)) / det;
        if (u < -1e-7 || w < -1e-7 || u + w > 1 + 1e-7) continue;
        return u * A.y + w * B.y + (1 - u - w) * C.y;
      }
    }
  }
  return NaN;
}

test('no pops: the surface moves continuously with the camera and with the detail scale', () => {
  const t = hills(768, 513);
  const lod = new TerrainLod(t, { range: 200 });
  const r = rng(3);
  const points = Array.from({ length: 700 }, () => [(r() - 0.5) * 760, (r() - 0.5) * 760]);
  const sample = () => points.map(([x, z]) => surfaceAt(lod, x, z));
  let changed = 0;
  let before = null, codes = '';
  const run = (move, steps) => {
    before = null;
    for (let k = 0; k < steps; k++) {
      move(k);
      const now = sample(), list = Array.from(lod.pieces.code.subarray(0, lod.pieces.count)).join();
      if (before) {
        if (list !== codes) changed++;
        for (let q = 0; q < now.length; q++) {
          assert.ok(Number.isFinite(now[q]));
          assert.ok(Math.abs(now[q] - before[q]) < 0.25, `jump of ${Math.abs(now[q] - before[q])} m at ${points[q]}, step ${k}`);
        }
      }
      before = now;
      codes = list;
    }
  };
  run((k) => lod.update(cameraAt(-200 + k * 0.5, 60, 100)), 24);
  run((k) => lod.setDetailScale(1 - k * 0.002).update(cameraAt(-200, 60, 100)), 12);
  assert.ok(changed > 3, `the piece list changed ${changed} times on the way`);
});

test('near the camera the surface is exactly the terrain', () => {
  const t = hills(768, 513);
  const lod = new TerrainLod(t);
  const cam = cameraAt(30, t.heightAt(30, 20) + 1.7, 20);
  lod.update(cam);
  const g = t.toGeometry().attributes.position;
  let n = 0;
  for (let p = 0; p < lod.pieces.count; p++) {
    for (let j = 0; j <= PATCH; j += 5) {
      for (let i = 0; i <= PATCH; i += 5) {
        const v = lod.vertexAt(p, i, j);
        if (Math.hypot(v.x - 30, v.z - 20) > lod.range * 0.6) continue;
        const k = v.texel[1] * t.res + v.texel[0];
        assert.equal(v.y, g.getY(k));
        assert.ok(Math.abs(v.x - g.getX(k)) < 1e-4 && Math.abs(v.z - g.getZ(k)) < 1e-4);
        n++;
      }
    }
  }
  assert.ok(n > 500);
});

/** Triangles of the plain grid as [[x, z] * 3]. */
const PLAIN = (() => {
  const { array } = plainPatchGeometry().index, out = [];
  for (let k = 0; k < array.length; k += 3) out.push([...array.subarray(k, k + 3)].map((v) => [v % (PATCH + 1), Math.floor(v / (PATCH + 1))]));
  return out;
})();

test('plain piece: covers the square once, faces up and keeps every vertex of the border', () => {
  let area = 0;
  const edges = new Map();
  for (const t of PLAIN) {
    const [a, b, c] = t, cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    assert.ok(cross < 0);
    area -= cross / 2;
    for (let k = 0; k < 3; k++) { const e = [t[k], t[(k + 1) % 3]].map(String).sort().join('|'); edges.set(e, (edges.get(e) || 0) + 1); }
  }
  assert.equal(area, PATCH * PATCH);
  assert.equal([...edges.values()].filter((n) => n === 1).length, PATCH * 4); // the rim, in steps of one cell
  assert.ok(PLAIN.length * 8 < PATCH * PATCH * 2);
});

test('plain pieces: chosen only where nobody can see the difference, never where water would show it', () => {
  const map = new WorldMap({ size: 512, resolution: 513, seed: 4 });
  map.terrain.noise({ amplitude: 3, scale: 240, octaves: 3 }).apply((x, z, h) => h + 14 + Math.max(0, x - 80) * 0.3);
  map.lake({ x: -120, z: 40, radius: 40, depth: 1.5 });
  const { terrain: t, waters } = map, lod = new TerrainLod(t, { waters });
  const cam = cameraAt(0, t.heightAt(0, 0) + 1.7, 0, [-100, 8, 30], 58, 1.78);
  lod.update(cam);
  let even = 0, compared = 0;
  for (let p = 0; p < lod.pieces.count; p++) {
    if (!lod.pieces.plain[p]) continue;
    even++;
    for (const tri of PLAIN) {
      const [a, b, c] = tri.map(([i, j]) => lod.vertexAt(p, i, j));
      // The middle of the longest edge is a vertex of the fine grid.
      for (const [q, w, i, j] of [[a, b, (tri[0][0] + tri[1][0]) / 2, (tri[0][1] + tri[1][1]) / 2], [b, c, (tri[1][0] + tri[2][0]) / 2, (tri[1][1] + tri[2][1]) / 2]]) {
        if (i % 1 || j % 1) continue;
        const fine = lod.vertexAt(p, i, j);
        if (Math.abs(fine.x - (q.x + w.x) / 2) + Math.abs(fine.z - (q.z + w.z) / 2) > 1e-6) continue; // morphed sideways
        const y = (q.y + w.y) / 2, distance = Math.hypot(fine.x, fine.y - cam.position.y, fine.z);
        assert.ok(Math.abs(y - fine.y) <= distance * PLAIN_ERROR * 1.5 + 1e-3, `${Math.abs(y - fine.y)} m at ${distance} m`);
        compared++;
        const water = waters[0], v = fine.texel[1] * t.res + fine.texel[0];
        if (water.mask[v] && Math.abs(fine.y - water.level) > 0.02 && Math.abs(y - fine.y) > 0.02) assert.equal(y < water.level, fine.y < water.level);
      }
    }
  }
  assert.ok(even > 20 && compared > 1000, `${even} plain pieces, ${compared} vertices`);
  // The camera list: fine pieces from the front, plain ones from the back, nothing lost.
  const both = new Float32Array(MAX_PIECES), all = new Float32Array(MAX_PIECES);
  const n = lod.cull(cam, both, null, true), split = lod.plainCount;
  assert.equal(lod.cull(cam, all), n);
  assert.ok(split > 0 && split < n);
  assert.deepEqual([...both.subarray(0, n - split), ...both.subarray(MAX_PIECES - split)].sort((x, y) => x - y), [...all.subarray(0, n)].sort((x, y) => x - y));
});

test('triangle budget of a desktop view over a 1025 x 1025 mountain map', () => {
  const t = hills(1536, 1025), lod = new TerrainLod(t), out = new Float32Array(MAX_PIECES);
  let sum = 0;
  const views = [[0, 600, 60], [-300, 60, 1.7], [200, 200, 1.7], [500, -500, 120], [0, 0, 1.7]];
  for (const [x, z, y] of views) {
    const cam = cameraAt(x, t.heightAt(x, z) + y, z, [0, 0, 0], 58, 1.78);
    lod.update(cam);
    const n = lod.cull(cam, out, null, true);
    sum += (n - lod.plainCount) * PATCH * PATCH * 2 + lod.plainCount * PLAIN.length;
  }
  assert.ok(sum / views.length <= 220000, `${sum / views.length} triangles`);
});

test('selection is deterministic and skips work for a still camera', () => {
  const t = hills(512, 513);
  const a = new TerrainLod(t), b = new TerrainLod(t);
  const cam = cameraAt(10, 40, 200);
  a.update(cam);
  b.update(cameraAt(-200, 90, 0));
  b.update(cam);
  assert.deepEqual(a.pieces.code.subarray(0, a.pieces.count), b.pieces.code.subarray(0, b.pieces.count));
  const node = a._node;
  a._node = () => assert.fail('selected again');
  a.update(cam);
  a._node = node;
  // The detail scale is a distance: fewer pieces, never below the crack-free minimum.
  const n = a.pieces.count;
  a.setDetailScale(0.6).update(cam);
  assert.ok(a.pieces.count < n);
  a.baseRange = 1;
  assert.equal(a.range, a.minRange);
});

test('triangle budget of a phone view over a 1025 x 1025 mountain map', () => {
  resetShaderTier();
  setShaderTier('mobile');
  try {
    const t = hills(1536, 1025);
    const lod = new TerrainLod(t);
    const out = new Float32Array(MAX_PIECES);
    let worst = 0, worstShadow = 0;
    for (const [x, z, y] of [[0, 600, 60], [-300, 60, 1.7], [200, 200, 1.7], [500, -500, 120], [0, 0, 1.7]]) {
      const cam = cameraAt(x, t.heightAt(x, z) + y, z);
      lod.update(cam);
      worst = Math.max(worst, lod.cull(cam, out) * PATCH * PATCH * 2);
      const sun = createSun({ far: 320, mapSize: 1024 });
      sun.position.set(40, 77, 50);
      sun.updateMatrixWorld();
      sun.shadow.updateMatrices(sun, cam);
      for (let c = 0; c < sun.shadow.count; c++) {
        const sc = sun.shadow.getCamera(c), step = lod.shadowStep(sc);
        worstShadow = Math.max(worstShadow, (lod.cull(sc, out, lod.lightDirection(sc)) * PATCH * PATCH * 2) / step ** 2);
      }
    }
    assert.ok(worst <= 150000, `main pass: ${worst} triangles`);
    assert.ok(worstShadow <= 50000, `shadow pass: ${worstShadow} triangles`);
  } finally {
    resetShaderTier();
  }
});

test('culling keeps every visible piece and every piece that can cast', () => {
  const t = hills(768, 513);
  const lod = new TerrainLod(t);
  const cam = cameraAt(50, 40, 150, [-150, 30, -100]);
  lod.update(cam);
  const out = new Float32Array(MAX_PIECES);
  const kept = new Set(out.subarray(0, lod.cull(cam, out)));
  const v = new Vector3();
  let hidden = 0;
  for (let p = 0; p < lod.pieces.count; p++) {
    if (kept.has(lod.pieces.code[p])) continue;
    hidden++;
    for (let j = 0; j <= PATCH; j += 4) {
      for (let i = 0; i <= PATCH; i += 4) {
        const q = lod.vertexAt(p, i, j);
        v.set(q.x, q.y, q.z).project(cam);
        assert.ok(!(Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && Math.abs(v.z) < 1), 'a culled piece has a vertex in view');
      }
    }
  }
  assert.ok(hidden > 0);

  // A shadow camera that sees the whole map: only pieces without any face turned away from the light are left out.
  const sc = new OrthographicCamera(-900, 900, 900, -900, 1, 4000);
  const L = new Vector3(0.5, 0.45, 0.4).normalize();
  sc.position.copy(L).multiplyScalar(1500);
  sc.lookAt(0, 0, 0);
  sc.updateMatrixWorld();
  assert.equal(lod.shadowStep(sc), 2);
  assert.ok(lod.lightDirection(sc).distanceTo(L) < 1e-9);
  const all = lod.cull(sc, out);
  assert.equal(all, lod.pieces.count);
  const casters = new Set(out.subarray(0, lod.cull(sc, out, lod.lightDirection(sc))));
  assert.ok(casters.size > 0 && casters.size < all);
  for (const step of [1, 2]) {
    for (let p = 0; p < lod.pieces.count; p++) {
      if (casters.has(lod.pieces.code[p])) continue;
      const V = [];
      for (let j = 0; j <= PATCH; j++) for (let i = 0; i <= PATCH; i++) V.push(i % step || j % step ? null : lod.vertexAt(p, i, j, step));
      const [start, count] = ranges[step];
      for (let k = start; k < start + count; k += 3) {
        const [a, b, c] = [0, 1, 2].map((q) => V[GRID.index[k + q]]);
        const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, wx = c.x - a.x, wy = c.y - a.y, wz = c.z - a.z;
        const facing = (uy * wz - uz * wy) * L.x + (uz * wx - ux * wz) * L.y + (ux * wy - uy * wx) * L.z;
        assert.ok(facing >= -1e-6, 'a piece left out of the shadow pass has a back face');
      }
    }
  }
});

test('narrow rivers stay under water on coarse levels', () => {
  const map = new WorldMap({ size: 256, resolution: 257, seed: 4 });
  map.terrain.fill(12).apply((x, z, h) => h - z * 0.04);
  map.river({ points: [[-20, -110], [15, -40], [-10, 30], [10, 110]], width: 5, depth: 1 });
  const { terrain: t, waters } = map;
  const levels = heightLevels(t, 4, waters);
  const plain = heightLevels(t, 4);
  const river = waters[0];
  let lowered = 0, wet = 0;
  for (let k = 1; k <= 2; k++) {
    const { data, width } = levels[k], s = 2 ** k;
    const at = (d, i, j) => d[j * width + i];
    for (let v = 0; v < river.mask.length; v++) {
      const i = v % t.res, j = (v / t.res) | 0;
      if (!river.mask[v] || river.levels[v] - t.heights[v] < 0.3 || i % (s / 2) || j % (s / 2) || (i % s && j % s)) continue;
      // Between two vertices of this level (or on one of them): their edge passes below the water.
      const a = [Math.floor(i / s), Math.floor(j / s)], b = [Math.ceil(i / s), Math.ceil(j / s)];
      assert.ok((at(data, ...a) + at(data, ...b)) / 2 <= river.levels[v] - 0.2, `level ${k}`);
      wet++;
    }
    for (let q = 0; q < data.length; q++) { assert.ok(data[q] <= plain[k].data[q]); if (data[q] < plain[k].data[q]) lowered++; }
  }
  assert.ok(wet > 100 && lowered > 10, `${wet} wet, ${lowered} lowered`);
  // The terrain itself and the finest level are untouched, and the lowered vertices are inside the bounds.
  assert.deepEqual(levels[0].data, plain[0].data);
  const lod = new TerrainLod(t, { waters, range: 1 });
  lod.update(cameraAt(120, 30, 120));
  for (let p = 0; p < lod.pieces.count; p++) {
    for (let j = 0; j <= PATCH; j += 2) for (let i = 0; i <= PATCH; i += 2) assert.ok(lod.vertexAt(p, i, j, 2).y >= lod.pieces.box[p * 6 + 1] - 1e-4);
  }
  assertWatertight(lod, 1, 'river');
});

test('normal texture holds the vertex normals of the full mesh', () => {
  const t = hills(256, 257);
  const n = createNormalTexture(t).image.data, g = t.toGeometry().attributes.normal;
  const half = (h) => { const e = (h >> 10) & 31, m = h & 1023, s = h & 0x8000 ? -1 : 1; return e ? s * (1 + m / 1024) * 2 ** (e - 15) : s * m * 2 ** -24; };
  for (let k = 0; k < g.count; k += 7) {
    assert.ok(Math.abs(half(n[k * 2]) - g.getX(k)) < 6e-4 && Math.abs(half(n[k * 2 + 1]) - g.getZ(k)) < 6e-4);
  }
});

test('material and world: one mesh, one draw per pass, morphed shadows', () => {
  const t = hills(128, 129);
  const lod = new TerrainLod(t);
  const u = createGroundUniforms();
  u.uTerrainSize.value = t.size;
  u.uTerrainRes.value = t.res;
  const mat = createTerrainMaterial(u, { lod });
  const shader = { uniforms: {}, vertexShader: ShaderLib.toon.vertexShader, fragmentShader: ShaderLib.toon.fragmentShader };
  mat.onBeforeCompile(shader, null);
  assert.ok(shader.vertexShader.includes(TERRAIN_LOD_GLSL));
  assert.match(shader.fragmentShader, /#define OM_TERRAIN_NORMALMAP/);
  for (const k of ['uLodHeights', 'uLodPieces', 'uTerrainNormalMap']) assert.equal(shader.uniforms[k], lod.uniforms[k], k);
  assert.notEqual(mat.customProgramCacheKey(), createTerrainMaterial(u).customProgramCacheKey());

  const map = new WorldMap({ size: 128, seed: 2 });
  map.terrain.noise({ amplitude: 6, scale: 40 });
  map.grass(false);
  const world = map.build(new Scene());
  const { terrainMesh: mesh, terrainLod } = world;
  assert.equal(mesh.renderOrder, RENDER_ORDER.terrain);
  assert.ok(mesh.castShadow && mesh.receiveShadow);
  const { min, max } = map.terrain.minMax();
  assert.ok(Math.abs(mesh.geometry.boundingBox.min.y - min) < 1e-4 && Math.abs(mesh.geometry.boundingBox.max.y - max) < 1e-4);
  const cam = cameraAt(0, 30, 60);
  world.update(cam);
  assert.ok(terrainLod.pieces.count > 0, 'world.update selects the pieces');
  mesh.onBeforeRender(null, null, cam);
  assert.ok(mesh.geometry.instanceCount > 0 && mesh.geometry.instanceCount <= terrainLod.pieces.count);
  assert.equal(terrainLod.stats.triangles, mesh.geometry.instanceCount * PATCH * PATCH * 2);
  // Main and shadow passes keep their own piece lists; both morph with the same camera.
  const depth = mesh.customDepthMaterial;
  assert.equal(depth.uniforms.uLodCamera, terrainLod.uniforms.uLodCamera);
  assert.notEqual(depth.uniforms.uLodPieces, terrainLod.uniforms.uLodPieces);
  const sc = new OrthographicCamera(-200, 200, 200, -200, 1, 900);
  sc.position.set(300, 60, 0);
  sc.lookAt(0, 0, 0);
  sc.updateMatrixWorld();
  depth.side = BackSide;
  mesh.onBeforeShadow(null, mesh, cam, sc, mesh.geometry, depth);
  assert.equal(depth.uniforms.uLodSkip.value, 1);
  assert.equal(depth.uniformsNeedUpdate, true);
  assert.equal(terrainLod.stats.shadow.length, 1);
});
