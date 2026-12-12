// Compact vertex format of renderable parts (src/render/build.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BufferAttribute, BufferGeometry, Color, Matrix4, Vector3 } from 'three';
import * as M from '../src/modeler/index.js';
import { compactGeometry, geometryBytes, partMaterial, partsToInstanced, polyToObject, polyToParts } from '../src/render/build.js';
import { fadedMaterial } from '../src/render/materials.js';
import { assetParts } from '../src/assets/index.js';

const LEAF = { foliage: true, alpha: 'leaf', alphaTest: 0.3, side: 'double', wind: 1 };

/** A smooth, painted, swaying, UV-mapped test model (one material). */
function sample(desc = LEAF) {
  return M.icoSphere({ radius: 1.3, subdivisions: 2 })
    .gradient('y', [[0, '#101408'], [0.5, '#3a5a20'], [1, '#dfe8a0']], { noise: 0.3, seed: 2 })
    .wind((p) => Math.max(0, p.y + 1.3) * 0.11)
    .projectUV('box', 0.37)
    .material(desc);
}

const array = (a) => (a.isInterleavedBufferAttribute ? a.data.array : a.array);
const comps = (a, i) => [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)].slice(0, a.itemSize);
/** Half the spacing of IEEE half floats around v: the error bound of round-to-nearest. */
const halfUlp = (v) => 2 ** (Math.max(Math.floor(Math.log2(Math.abs(v) || 2 ** -14)), -14) - 11);

test('polyToParts emits the compact vertex format (28 B with uv, 24 B without)', () => {
  const [part] = polyToParts(sample());
  const g = part.geometry, A = g.attributes;
  assert.ok(A.position.array instanceof Float32Array && A.position.itemSize === 3 && !A.position.normalized);
  assert.ok(A.normal.array instanceof Int8Array && A.normal.itemSize === 4 && A.normal.normalized);
  // Colour and wind share one Uint16 buffer: r, g, b | wind.
  assert.ok(A.color.isInterleavedBufferAttribute && A.wind.isInterleavedBufferAttribute);
  assert.equal(A.color.data, A.wind.data);
  assert.ok(A.color.data.array instanceof Uint16Array);
  assert.equal(A.color.data.stride, 4);
  assert.deepEqual([A.color.itemSize, A.color.offset, A.color.normalized], [3, 0, true]);
  assert.deepEqual([A.wind.itemSize, A.wind.offset, A.wind.normalized], [1, 3, true]);
  assert.ok(A.uv.isFloat16BufferAttribute && A.uv.array instanceof Uint16Array && A.uv.itemSize === 2);
  assert.ok(g.index.array instanceof Uint16Array);
  for (const a of Object.values(A)) {
    assert.equal(a.count, A.position.count);
    // Every per-vertex stride is a multiple of 4 bytes.
    const stride = (a.isInterleavedBufferAttribute ? a.data.stride : a.itemSize) * array(a).BYTES_PER_ELEMENT;
    assert.equal(stride % 4, 0);
  }
  const bytes = geometryBytes(g);
  assert.equal(bytes.perVertex, 28);
  assert.equal(bytes.vertex, 28 * A.position.count);
  assert.equal(bytes.index, g.index.count * 2);
  // Same vertices, triangles and bounds as the Float32 geometry.
  const float = sample().toGeometry();
  assert.equal(A.position.count, float.attributes.position.count);
  assert.deepEqual([...A.position.array], [...float.attributes.position.array]);
  assert.deepEqual([...g.index.array], [...float.index.array]);
  assert.ok(g.boundingSphere.radius > 1.29 && g.boundingSphere.radius < 1.31);

  // A material that samples no texture does not carry uv.
  const [plain] = polyToParts(sample({ wind: 1 }));
  assert.equal(plain.geometry.hasAttribute('uv'), false);
  assert.equal(geometryBytes(plain.geometry).perVertex, 24);
  const [still] = polyToParts(M.box({ size: 1 }).color('#7a5a3a').material({ color: '#ffffff' }));
  assert.equal(geometryBytes(still.geometry).perVertex, 24);
  assert.equal(still.geometry.hasAttribute('wind'), false);
});

test('compact attributes decode to the Float32 data', () => {
  const float = sample().toGeometry();
  const g = compactGeometry(float);
  const F = float.attributes, A = g.attributes;
  const n = F.position.count;
  let maxAngle = 0;
  for (let i = 0; i < n; i++) {
    const a = new Vector3().fromBufferAttribute(F.normal, i), b = new Vector3().fromBufferAttribute(A.normal, i);
    maxAngle = Math.max(maxAngle, a.angleTo(b));
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(comps(A.color, i)[c] - comps(F.color, i)[c]) <= 0.5 / 65535 + 1e-7, 'colour');
    assert.ok(Math.abs(A.wind.getX(i) - F.wind.getX(i)) <= 0.5 / 65535 + 1e-7, 'wind');
    for (const k of ['getX', 'getY']) {
      const v = F.uv[k](i);
      assert.ok(Math.abs(A.uv[k](i) - v) <= halfUlp(v) * 1.0001, `uv ${v} -> ${A.uv[k](i)}`);
    }
  }
  assert.ok(maxAngle < (0.5 * Math.PI) / 180, `normal error ${(maxAngle * 180) / Math.PI}°`);

  // A dark linear ramp (AO in a shaded crown) keeps every step; 8 bits would leave 3 levels.
  const ramp = new BufferGeometry();
  ramp.setAttribute('position', new BufferAttribute(new Float32Array(200 * 3), 3));
  ramp.setAttribute('color', new BufferAttribute(Float32Array.from({ length: 600 }, (_, k) => (Math.floor(k / 3) * 0.01) / 199), 3));
  const c = compactGeometry(ramp).attributes.color;
  for (let i = 1; i < 200; i++) assert.ok(c.getX(i) > c.getX(i - 1), `step ${i}`);
  assert.ok(Math.abs(c.getX(199) - 0.01) < 1e-5);
});

test('colours and wind weights above 1 are folded into the material', () => {
  const desc = { foliage: true, wind: 0.5 };
  const mesh = M.box({ size: 1 }).colorBy((p) => new Color(1.6 + p.x * 0.2, 0.2, 0.9)).wind((p) => 3 + p.y).material(desc);
  const float = mesh.toGeometry();
  const [part] = polyToParts(mesh);
  const g = part.geometry;
  assert.equal(g.userData.colorScale, 2);
  assert.equal(g.userData.windScale, 4);
  const m = part.material;
  assert.deepEqual(m.color.toArray(), [2, 2, 2]);
  assert.equal(m.userData.desc.wind, 2);
  for (let i = 0; i < g.attributes.position.count; i++) {
    const c = comps(g.attributes.color, i), f = comps(float.attributes.color, i);
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(c[k] * m.color.toArray()[k] - f[k]) < 2 / 65535);
    assert.ok(Math.abs(g.attributes.wind.getX(i) * 4 - float.attributes.wind.getX(i)) < 4 / 65535);
  }
  // The screen-door variant (Scatter) and a rebuild from the stored geometry keep the scale.
  assert.deepEqual(fadedMaterial(m, 120).color.toArray(), [2, 2, 2]);
  assert.equal(partMaterial(desc, g, null), m);
  // Ordinary parts share the plain cached material (white).
  const [plain] = polyToParts(M.box({ size: 1 }).color('#808080').material(desc));
  assert.equal(plain.geometry.userData.colorScale, undefined);
  assert.deepEqual(plain.material.color.toArray(), [1, 1, 1]);
  assert.equal(partMaterial(desc, plain.geometry, null), plain.material);
  assert.notEqual(plain.material, m);
});

test('indices are 16-bit below 65,536 vertices; compacting is deterministic and idempotent', () => {
  const small = new BufferGeometry();
  small.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  small.setIndex(new BufferAttribute(new Uint32Array([0, 1, 2]), 1));
  assert.ok(compactGeometry(small).index.array instanceof Uint16Array);
  const big = new BufferGeometry();
  big.setAttribute('position', new BufferAttribute(new Float32Array(65536 * 3), 3));
  big.setIndex(new BufferAttribute(new Uint32Array([0, 1, 65535]), 1));
  assert.ok(compactGeometry(big).index.array instanceof Uint32Array);

  const a = polyToParts(sample())[0].geometry, b = polyToParts(sample())[0].geometry;
  for (const k of Object.keys(a.attributes)) assert.deepEqual([...array(a.attributes[k])], [...array(b.attributes[k])], k);
  const again = compactGeometry(a);
  for (const k of Object.keys(a.attributes)) assert.deepEqual([...array(again.attributes[k])], [...array(a.attributes[k])], k);
  const bright = polyToParts(M.box({ size: 1 }).color(new Color(1.2, 1, 1)).material({ foliage: true }))[0].geometry;
  const bright2 = compactGeometry(bright);
  assert.equal(bright2.userData.colorScale, 2);
  assert.deepEqual([...array(bright2.attributes.color)], [...array(bright.attributes.color)]);
});

test('registered assets: every part within 28 bytes per vertex', () => {
  let scaled = 0;
  // Light picks (the suite runs in parallel with timing tests): crown cards, bark, rock, plants, a far LOD.
  const picks = [['tree.blossom', 0], ['bush.round', 0], ['bush.round', 2], ['rock.boulder', 0], ['rock.boulder', 2], ['flower.daisy', 0], ['grass.tuft', 0]];
  for (const [name, lod] of picks) {
    for (const part of assetParts(name, { seed: 1 }, lod)) {
      const g = part.geometry;
      const { perVertex } = geometryBytes(g);
      assert.ok(perVertex <= 28, `${name} L${lod}: ${perVertex} B per vertex`);
      assert.ok(g.attributes.normal.array instanceof Int8Array, name);
      if (g.attributes.color) assert.ok(g.attributes.color.data.array instanceof Uint16Array, name);
      assert.equal(g.hasAttribute('uv'), !!part.material.map, `${name}: uv only with a texture`);
      if (g.userData.colorScale) scaled++;
      const v = new Vector3();
      for (let i = 0; i < g.attributes.normal.count; i += 7) assert.ok(Number.isFinite(v.fromBufferAttribute(g.attributes.normal, i).length()));
    }
  }
  assert.ok(scaled > 0, 'tree.blossom has sunlit vertex colours above 1');
});

test('objects and instanced meshes are built from compact parts', () => {
  const obj = polyToObject(sample());
  const mesh = obj.children[0];
  assert.ok(mesh.isMesh && mesh.geometry.attributes.normal.array instanceof Int8Array);
  assert.ok(mesh.customDepthMaterial, 'swaying parts keep their depth material');
  const parts = polyToParts(sample());
  const mats = [new Matrix4().makeTranslation(5, 0, 0), new Matrix4().makeTranslation(-5, 0, 2)];
  const group = partsToInstanced(parts, mats, { castShadow: false });
  const im = group.children[0];
  assert.ok(im.isInstancedMesh && im.count === 2 && im.castShadow === false);
  assert.ok(im.boundingSphere.radius > 5);
});
