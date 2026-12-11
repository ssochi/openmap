import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4 } from 'three';
import * as M from '../src/modeler/index.js';

const near = (a, b, eps = 1e-4, msg = '') => assert.ok(Math.abs(a - b) < eps, `${msg} expected ${b}, got ${a}`);
const sameBounds = (a, b, eps = 1e-4) => {
  const x = a.bounds(), y = b.bounds();
  for (const k of ['x', 'y', 'z']) { near(x.min[k], y.min[k], eps, `min.${k}`); near(x.max[k], y.max[k], eps, `max.${k}`); }
};
const area = (m) => m.faces.reduce((s, f) => s + f.area(), 0);

/** A test model with two materials, vertex colours, UVs, wind and auto-smooth. */
function sample() {
  const m = M.box({ size: [1, 2, 3] }).bevel(0.1).shadeSmooth(30)
    .gradient('y', [[0, '#ff0000'], [1, '#0000ff']]).material({ color: '#77aa55' });
  m.select({ normal: [0, 1, 0] }).material({ color: '#ffffff', emissive: '#ff8800' }, { sel: true });
  m.uvSmartProject().wind((p) => Math.max(0, p.y));
  return m;
}

const parseGLB = (bytes) => {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const len = dv.getUint32(12, true);
  return { magic: dv.getUint32(0, true), total: dv.getUint32(8, true), json: JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + len))) };
};

test('toGLB writes a valid glTF 2.0 container', () => {
  const m = sample();
  const bytes = M.toGLB(m);
  const { magic, total, json } = parseGLB(bytes);
  assert.equal(magic, 0x46546c67);
  assert.equal(total, bytes.length);
  assert.equal(bytes.length % 4, 0);
  assert.equal(json.asset.version, '2.0');
  const prims = json.meshes[0].primitives;
  assert.equal(prims.length, 2, 'one primitive per material slot');
  for (const p of prims) {
    for (const k of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'COLOR_0', '_WIND']) assert.ok(p.attributes[k] !== undefined, k);
    const pos = json.accessors[p.attributes.POSITION];
    assert.ok(pos.min && pos.max);
  }
  for (const bv of json.bufferViews) assert.equal(bv.byteOffset % 4, 0);
  assert.equal(json.materials.length, 2);
  assert.deepEqual(json.materials[0].extras.openmap, { color: '#77aa55' });
  assert.ok(json.materials[1].emissiveFactor[0] > 0.9);
  // Triangle count matches the mesh.
  const tris = prims.reduce((s, p) => s + json.accessors[p.indices].count / 3, 0);
  assert.equal(tris, m.stats().tris);
});

test('GLB round trip keeps geometry, materials, colours, uvs and wind', () => {
  const m = sample();
  const back = M.fromGLB(M.toGLB(m));
  const a = m.stats(), b = back.stats();
  assert.equal(b.verts, a.verts, 'welded back to the original vertex count');
  assert.equal(b.tris, a.tris);
  assert.equal(b.boundary, 0);
  sameBounds(m, back);
  near(area(back), area(m), 1e-3);
  assert.deepEqual(back.materials, m.materials);
  const slots = (x) => [0, 1].map((i) => x.faces.filter((f) => f.mat === i).reduce((s, f) => s + f.area(), 0));
  slots(back).forEach((s, i) => near(s, slots(m)[i], 1e-3, `slot ${i} area`));
  // Vertex colours (linear) survive within float precision.
  const top = (x) => x.verts().reduce((p, v) => (v.p.y > p.p.y ? v : p));
  near(top(back).col.b, top(m).col.b, 1e-4);
  near(top(back).wind, top(m).wind, 1e-5);
  assert.ok(back.faces.every((f) => f.uv && f.uv.every((t) => t[0] >= -1e-6 && t[0] <= 1 + 1e-6)));
  // Merging triangles back gives the original face count for this planar-faced model.
  const quads = M.fromGLB(M.toGLB(m), { quads: true });
  assert.equal(quads.stats().faces, m.stats().faces);
});

test('GLB keeps smooth shading, sharp edges and custom normals', () => {
  const cyl = M.cylinder({ radius: 1, height: 2, segments: 16 }).shadeSmooth(40);
  const back = M.fromGLB(cyl.toGLB());
  const smooth = back.faces.filter((f) => f.smooth).length;
  assert.ok(smooth >= 16 * 2, `side triangles are smooth (${smooth})`);
  // Normals rebuilt from the imported shading data match the exported ones.
  const n1 = cyl.toGeometry().attributes.normal.count, n2 = back.toGeometry().attributes.normal.count;
  assert.equal(n2, n1, 'same number of split normals');
  const blob = M.box({ size: [3, 1, 1], segments: 2 }).spherizeNormals({ blend: 1 });
  const b2 = M.fromGLB(blob.toGLB());
  assert.ok(b2.verts().filter((v) => v.n).length > b2.verts().length * 0.5, 'spherised normals kept as custom normals');
});

test('GLB scenes with several nodes and shared meshes', () => {
  const rock = M.icoSphere({ radius: 1, subdivisions: 1 }).material({ color: '#888888' });
  const tree = M.cone({ radius: 1, height: 3 }).material({ color: '#228822' });
  const bytes = M.toGLB([
    { name: 'tree', mesh: tree },
    { name: 'rockA', mesh: rock, matrix: new Matrix4().makeTranslation(5, 0, 0) },
    { name: 'rockB', mesh: rock, matrix: new Matrix4().makeTranslation(-5, 0, 0) },
  ]);
  assert.equal(parseGLB(bytes).json.meshes.length, 2, 'shared mesh stored once');
  const back = M.fromGLB(bytes);
  assert.equal(back.meshes.length, 3);
  assert.deepEqual(back.meshes.map((e) => e.name), ['tree', 'rockA', 'rockB']);
  near(back.meshes[1].matrix.elements[12], 5);
  const all = back.merged();
  near(all.bounds().max.x, 6, 1e-4);
  assert.equal(all.materials.length, 2);
  // Z-up input gets a converting root node.
  const z = parseGLB(M.toGLB(rock, { yUp: false })).json;
  assert.equal(z.nodes[0].name, 'Z-up');
  // .gltf with an embedded buffer parses too.
  const g = M.fromGLB(M.toGLTF(rock));
  assert.equal(g.stats().tris, rock.stats().tris);
});

test('OBJ round trip keeps n-gons, uvs, colours, materials and smoothing', () => {
  const m = sample();
  m.faces[0].smooth = false;
  const { obj, mtl } = m.toOBJ('sample');
  const back = M.fromOBJ(obj, { mtl });
  const a = m.stats(), b = back.stats();
  assert.deepEqual([b.verts, b.faces, b.tris, b.edges], [a.verts, a.faces, a.tris, a.edges]);
  sameBounds(m, back, 1e-5);
  assert.equal(back.materials.length, 2);
  assert.equal(back.materials[0].color, '#77aa55');
  assert.equal(back.faces.filter((f) => f.smooth).length, m.faces.filter((f) => f.smooth).length);
  const uvSum = (x) => x.faces.reduce((acc, f) => acc + f.uv.reduce((q, t) => q + t[0] + 2 * t[1], 0), 0);
  near(uvSum(back), uvSum(m), 1e-3, 'uvs');
  const col = (x) => x.verts().map((v) => v.col.r).reduce((s, r) => s + r, 0);
  near(col(back), col(m), 1e-3, 'vertex colours (sRGB in the file, linear in memory)');
  // n-gons stay n-gons
  const ngon = M.ngon([[0, 0, 0], [1, 0, 0], [1.5, 0, 1], [0.5, 0, 1.6], [-0.5, 0, 1]]);
  assert.equal(M.fromOBJ(ngon.toOBJ().obj).faces[0].v.length, 5);
  // Hand-written OBJ with negative indices, vn and groups.
  const text = `o quad\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\nvn 0 0 1\ng front\nusemtl red\ns off\nf -4/-4/1 -3/-3/1 -2/-2/1 -1/-1/1\n`;
  const q = M.fromOBJ(text, { mtl: 'newmtl red\nKd 1 0 0\n' });
  assert.equal(q.faces.length, 1);
  assert.equal(q.materials[0].color, '#ff0000');
  assert.deepEqual(q.faces[0].tags, ['front']);
  assert.deepEqual(q.faces[0].uv[2], [1, 1]);
});

test('PLY and STL export / import', () => {
  const m = sample();
  for (const binary of [true, false]) {
    const ply = M.toPLY(m, { binary });
    const back = M.fromPLY(ply);
    const a = m.stats(), b = back.stats();
    assert.deepEqual([b.verts, b.faces, b.tris], [a.verts, a.faces, a.tris], `ply binary=${binary}`);
    sameBounds(m, back, 1e-5);
    assert.ok(back.verts().every((v) => v.col), 'vertex colours');
    assert.ok(back.faces.every((f) => f.uv), 'uvs');
  }
  const head = new TextDecoder().decode(M.toPLY(m).subarray(0, 300));
  assert.match(head, /format binary_little_endian 1.0/);
  assert.match(head, /property uchar red/);
  const stl = M.toSTL(m);
  assert.equal(stl.length, 84 + 50 * m.stats().tris);
  const s = M.fromSTL(stl);
  assert.equal(s.stats().verts, m.stats().verts);
  assert.equal(s.stats().boundary, 0);
  sameBounds(m, s, 1e-5);
  near(s.volume(), m.volume(), 1e-3);
});

// ------------------------------------------------------------------ UV tools

const mid = (e) => e.a.p.clone().add(e.b.p).multiplyScalar(0.5);
const uvOK = (m, label) => {
  const s = m.uvStats();
  assert.equal(s.missing, 0, `${label}: every face has UVs`);
  near(s.inBounds, 1, 1e-9, `${label}: UVs inside [0,1]`);
  assert.equal(s.flipped, 0, `${label}: no flipped triangles`);
  assert.ok(s.overlap < 1e-3, `${label}: islands do not overlap (${s.overlap})`);
  return s;
};

test('uvUnwrap with seams: cube, cylinder and sphere', () => {
  // Cube cut into a cross.
  const cube = M.box({ size: 2 }).markEdges({ seam: true }, (e) => {
    const c = mid(e);
    return (Math.abs(Math.abs(c.y) - 1) < 1e-6 && c.z > -0.99) || (Math.abs(c.y) < 1e-6 && c.x > 0.99 && c.z > 0.99);
  });
  for (const method of ['conformal', 'angle']) {
    const s = uvOK(cube.clone().uvUnwrap({ method }), `cube ${method}`);
    assert.equal(s.islands, 1, 'one cross-shaped island');
    near(s.stretch, 1, 1e-3, 'cube is developable');
  }
  // Cylinder: caps cut off + one vertical seam.
  const cyl = M.cylinder({ radius: 1, height: 3, segments: 24, rings: 4 }).markEdges({ seam: true }, { angle: 60 })
    .markEdges({ seam: true }, (e) => e.a.p.x > 0 && e.b.p.x > 0 && Math.abs(e.a.p.z) < 1e-6 && Math.abs(e.b.p.z) < 1e-6 && e.faces.length === 2 && Math.abs(e.a.p.y - e.b.p.y) > 1e-6);
  const c = cyl.clone().uvUnwrap();
  const sc = uvOK(c, 'cylinder');
  assert.equal(sc.islands, 3);
  near(sc.stretch, 1, 1e-3, 'cylinder side is developable');
  // Sphere with one meridian seam.
  const sph = M.uvSphere({ segments: 32, rings: 16 }).markEdges({ seam: true }, (e) =>
    Math.abs(e.a.p.z) < 1e-6 && e.a.p.x >= -1e-9 && Math.abs(e.b.p.z) < 1e-6 && e.b.p.x >= -1e-9);
  const conf = uvOK(sph.clone().uvUnwrap({ method: 'conformal' }), 'sphere lscm');
  assert.equal(conf.islands, 1);
  assert.ok(conf.conformal < 1.25, `LSCM keeps angles (${conf.conformal})`);
  const ang = uvOK(sph.clone().uvUnwrap({ method: 'angle' }), 'sphere angle');
  assert.ok(ang.stretch < 1.3, `ARAP-refined stretch ${ang.stretch}`);
  assert.ok(ang.areaDistortion < conf.areaDistortion, 'ARAP evens out the area');
  // No seams on a closed mesh: falls back to smart projection.
  const closed = M.uvSphere({ segments: 16, rings: 8 }).uvUnwrap();
  uvOK(closed, 'closed sphere');
  assert.equal(closed.lastUnwrap.fallback, 1);
});

test('projections, smart project, pack and transform', () => {
  const ico = M.icoSphere({ radius: 1, subdivisions: 2 }).uvSmartProject({ angle: 66, margin: 0.02 });
  const s = uvOK(ico, 'smart project');
  assert.ok(s.islands >= 4 && s.islands < 40, `islands ${s.islands}`);
  assert.ok(s.stretch < 1.1, `stretch ${s.stretch}`);
  assert.ok(s.coverage > 0.3, `coverage ${s.coverage}`);
  // Islands keep the margin between each other.
  const isl = ico.uvIslands();
  assert.equal(isl.length, s.islands);
  // Cube projection: 6 islands, no stretch on a box (overlapping by design), pack fixes overlap.
  const box = M.box({ size: [2, 1, 1] }).uvCube(1);
  const sb = box.uvStats();
  near(sb.stretch, 1, 1e-6);
  assert.ok(sb.overlap > 0.2);
  box.uvPack({ margin: 0.01 });
  uvOK(box, 'packed box');
  // Sphere / cylinder projection wrap continuously across the seam.
  const sp = M.uvSphere({ segments: 16, rings: 8 }).uvSphere();
  for (const f of sp.faces) {
    const us = f.uv.map((t) => t[0]);
    assert.ok(Math.max(...us) - Math.min(...us) < 0.2, 'no face spans the whole texture');
  }
  const cy = M.cylinder({ radius: 1, height: 2, segments: 12, caps: 'none' }).uvCylinder({ aspect: true });
  assert.ok(cy.uvStats().conformal < 1.05, 'aspect-correct cylinder projection');
  const pv = M.plane({ size: [2, 1] }).uvProjectFromView([0, -1, 0]);
  const b = pv.uvIslands()[0];
  near(b.max[0] - b.min[0], 1, 1e-9);
  near(b.max[1] - b.min[1], 0.5, 1e-9);
  // Transform: rotate 90 degrees about the centre, then offset.
  const t = M.plane({ size: 1 }).uvTransform({ rotate: Math.PI / 2, offset: [1, 0] });
  const u0 = t.faces[0].uv;
  assert.ok(u0.every((x) => x[0] >= 1 - 1e-9 && x[0] <= 2 + 1e-9));
  // Seams from islands -> unwrap reproduces the same island count.
  const seamed = ico.clone().markSeamsFromIslands();
  assert.ok([...seamed.edgeData.values()].some((d) => d.seam));
  const re = seamed.uvUnwrap();
  assert.equal(re.uvStats().islands, s.islands);
  uvOK(re, 'unwrap after seams from islands');
});

test('import / export is deterministic', () => {
  const a = M.toGLB(sample()), b = M.toGLB(sample());
  assert.deepEqual(a, b);
  const u1 = sample().uvUnwrap().faces.map((f) => f.uv);
  const u2 = sample().uvUnwrap().faces.map((f) => f.uv);
  assert.deepEqual(u1, u2);
});
