import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/modeler/index.js';

const closed = (m, msg) => {
  const s = m.stats();
  assert.equal(s.boundary, 0, `${msg}: has boundary edges`);
  assert.equal(s.nonManifold, 0, `${msg}: non-manifold`);
  assert.ok(m.volume() > 0, `${msg}: volume ${m.volume()} should be positive (normals outward)`);
  return s;
};
const near = (a, b, eps = 1e-3, msg = '') => assert.ok(Math.abs(a - b) < eps, `${msg} expected ${b}, got ${a}`);

test('primitives are closed and face outward', () => {
  closed(M.box({ size: [1, 2, 3] }), 'box');
  near(M.box({ size: [1, 2, 3] }).volume(), 6);
  closed(M.box({ size: 2, segments: [2, 3, 4] }), 'segmented box');
  closed(M.cylinder({ radius: 1, height: 2, segments: 12, rings: 3 }), 'cylinder');
  closed(M.cylinder({ radius: 1, height: 2, caps: 'fan' }), 'cylinder fan');
  closed(M.cone({ radius: 1, height: 2 }), 'cone');
  closed(M.cylinder({ radius: 0, radiusTop: 1, height: 2 }), 'inverted cone');
  closed(M.uvSphere({ segments: 12, rings: 6 }), 'uvSphere');
  closed(M.icoSphere({ subdivisions: 2 }), 'icoSphere');
  closed(M.quadSphere({ segments: 3 }), 'quadSphere');
  closed(M.torus(), 'torus');
  near(M.icoSphere({ subdivisions: 3 }).volume(), (4 / 3) * Math.PI, 0.1);
  assert.ok(M.plane({ segments: 2 }).faces[0].normal().y > 0.99);
  assert.ok(M.circle().faces[0].normal().y > 0.99);
});

test('extrude and inset', () => {
  const m = M.box({ size: 1 }).select({ normal: [0, 1, 0] }).extrude(1);
  closed(m, 'extruded box');
  near(m.volume(), 2);
  assert.equal(m.selected().length, 1);
  assert.equal(m.faces.filter((f) => f.hasTag('sides')).length, 4);
  const m2 = M.box({ size: 1 }).select({ normal: [0, 1, 0] }).inset(0.25).extrude(1);
  closed(m2, 'inset+extruded box');
  near(m2.volume(), 1 + 0.25);
  const m3 = M.box({ size: 1 }).extrude({ distance: 0.5, individual: true });
  closed(m3, 'individual extrude');
  near(m3.volume(), 1 + 6 * 0.5);
  const m4 = M.box({ size: 1, segments: 2 }).select({ normal: [0, 1, 0] }).inset(0.1);
  closed(m4, 'region inset');
  near(m4.volume(), 1);
  assert.equal(m4.stats().faces, 24 + 8);
});

test('subsurf keeps meshes closed and converges to a smooth shape', () => {
  const m = M.box({ size: 2 }).subsurf(3);
  const s = closed(m, 'subsurf box');
  assert.equal(s.faces, 6 * 64);
  assert.ok(m.volume() < 3 && m.volume() > 2.5);
  const p = M.plane({ size: 2, segments: 2 }).subsurf(1);
  assert.equal(p.stats().faces, 16);
  const simple = M.box({ size: 2 }).subsurf(2, { simple: true });
  near(simple.volume(), 8);
});

test('bevel', () => {
  const m = M.box({ size: 2 }).bevel(0.2);
  const s = closed(m, 'bevel box');
  assert.equal(s.faces, 6 + 12 + 8);
  assert.ok(m.volume() < 8 && m.volume() > 7);
  const c = M.cylinder({ radius: 1, height: 2, segments: 16 }).bevel({ width: 0.1, angle: 40 });
  const cs = closed(c, 'bevel cylinder');
  assert.equal(cs.faces, 16 + 2 + 32);
});

test('mirror, array, solidify, weld', () => {
  const half = M.box({ size: 1 }).translate(0.5, 0, 0).select({ normal: [-1, 0, 0] }).deleteSel().mirror('x');
  closed(half, 'mirrored');
  near(half.volume(), 2);
  const arr = M.box({ size: 1 }).array({ count: 3, relative: [1, 0, 0] });
  near(arr.volume(), 3);
  const merged = M.box({ size: 1 }).array({ count: 3, relative: [1, 0, 0], merge: true });
  assert.equal(merged.stats().verts, 16);
  const shell = M.plane({ size: 2 }).solidify(0.5);
  closed(shell, 'solidified plane');
  near(shell.volume(), 2);
  const radial = M.box({ size: 0.2 }).translate(1, 0, 0).radialArray({ count: 6 });
  near(radial.volume(), 6 * 0.008);
});

test('deformers and displacement preserve topology', () => {
  const m = M.cylinder({ radius: 0.5, height: 4, segments: 8, rings: 8 }).twist(1).taper(0.5).bend(1).displace({ scale: 2, strength: 0.05 }).smooth(1, 0.2);
  closed(m, 'deformed cylinder');
});

test('sweep, lathe, loft', () => {
  const tube = M.sweep([[0, 0, 0], [0, 1, 0], [0.5, 2, 0], [1, 2.5, 0.5]], { radius: 0.2, sides: 6 });
  closed(tube, 'tube');
  const branch = M.sweep(M.spline([[0, 0, 0], [0, 1, 0.2], [0.3, 2, 0]], 8), { radius: (t) => 0.2 * (1 - t), sides: 6 });
  closed(branch, 'tapered branch');
  const vase = M.lathe([[0, 0], [1, 0], [1.2, 1], [0.6, 2], [0, 2]], { segments: 12 });
  closed(vase, 'lathe with poles');
  const pipe = M.lathe([[1, 0], [1, 2]], { segments: 12, caps: true });
  closed(pipe, 'capped lathe');
  near(pipe.volume(), 6, 1e-3); // 12-gon prism
  const lo = M.loft([[[1, 0, 1], [1, 0, -1], [-1, 0, -1], [-1, 0, 1]], [[1, 2, 1], [1, 2, -1], [-1, 2, -1], [-1, 2, 1]]]);
  closed(lo, 'loft');
  near(lo.volume(), 8);
});

test('boolean', () => {
  const a = M.box({ size: 2 });
  const b = M.box({ size: 2 }).translate(1, 1, 1);
  near(a.clone().boolean(b, 'union').volume(), 15, 1e-2);
  near(a.clone().boolean(b, 'difference').volume(), 7, 1e-2);
  near(a.clone().boolean(b, 'intersect').volume(), 1, 1e-2);
});

test('scatter and instancing', () => {
  const ground = M.plane({ size: 10 });
  const pts = M.scatterOnFaces(ground, { count: 50, seed: 3 });
  assert.equal(pts.length, 50);
  assert.ok(pts.every((p) => Math.abs(p.p.y) < 1e-9 && Math.abs(p.p.x) <= 5));
  const inst = M.instanceOnPoints(pts, M.box({ size: 0.1 }), { scale: [0.5, 1] });
  assert.equal(inst.faces.length, 300);
  const again = M.scatterOnFaces(ground, { count: 50, seed: 3 });
  assert.deepEqual(pts.map((p) => p.p.x), again.map((p) => p.p.x));
});

test('geometry baking', () => {
  const m = M.box({ size: 1 }).material({ color: '#f00' });
  m.select({ normal: [0, 1, 0] }).material({ color: '#0f0' }, { sel: true });
  assert.equal(m.materials.length, 2);
  const g = m.toGeometry();
  assert.equal(g.groups.length, 2);
  assert.equal(g.index.count, 36);
  assert.equal(g.attributes.position.count, 24); // flat shading splits corners
  const s = M.icoSphere({ subdivisions: 1 }).shadeSmooth().color('#fff').gradient('y', [[0, '#000'], [1, '#fff']]);
  const gs = s.toGeometry();
  assert.equal(gs.attributes.position.count, s.stats().verts);
  assert.ok(gs.attributes.color);
  const auto = M.cylinder({ segments: 16 }).shadeSmooth(30).toGeometry();
  assert.equal(auto.attributes.position.count, 66); // side + cap copies of each rim vertex, +2 on the UV seam
  const ngonTris = M.circle({ segments: 9 }).toGeometry();
  assert.equal(ngonTris.index.count, 21);
});

test('join merges material slots; clone is deep', () => {
  const a = M.box().material({ color: '#111' });
  const b = M.box().material({ color: '#222' }).translate(3, 0, 0);
  const c = M.merge(a, b, a.clone().translate(0, 3, 0));
  assert.equal(c.materials.length, 2);
  assert.equal(c.faces.length, 18);
  const d = c.clone().translate(1, 0, 0);
  assert.notEqual(d.faces[0].v[0], c.faces[0].v[0]);
});

test('OBJ export keeps quads and vertex colours', () => {
  const { obj, mtl } = M.box({ size: 1 }).color('#ff0000').material({ color: '#336699' }).toOBJ('crate');
  const lines = obj.split('\n');
  assert.equal(lines.filter((l) => l.startsWith('v ')).length, 8);
  assert.equal(lines.filter((l) => l.startsWith('f ')).length, 6);
  assert.ok(lines.filter((l) => l.startsWith('f ')).every((l) => l.trim().split(' ').length === 5));
  assert.ok(lines.find((l) => l.startsWith('v ')).endsWith(' 1 0 0'));
  assert.ok(mtl.includes('Kd 0.2 0.4 0.6'));
});

test('bisect cuts and caps', () => {
  const m = M.box({ size: 2 }).bisect({ point: [0, 0.5, 0], normal: [0, 1, 0] });
  closed(m, 'bisected box');
  near(m.volume(), 6);
  assert.equal(m.faces.filter((f) => f.hasTag('cap')).length, 1);
  const s = M.icoSphere({ radius: 1, subdivisions: 2 }).bisect({ point: [0.3, 0.2, 0], normal: [1, 1, 0.3] });
  closed(s, 'bisected sphere');
  const both = M.box({ size: 2 }).bisect({ normal: [1, 0, 0], clear: null });
  closed(both, 'cut only');
  assert.equal(both.faces.length, 10);
});

test('subsurf crease keeps hard edges', () => {
  const m = M.box({ size: 2 }).subsurf(2, { crease: 30 });
  closed(m, 'creased box');
  near(m.volume(), 8, 1e-6);
  const cyl = M.cylinder({ radius: 1, height: 2, segments: 8 }).subsurf(2, { crease: 60 });
  closed(cyl, 'creased cylinder');
  assert.ok(cyl.volume() > 4.8 && cyl.volume() < 5.66, `rim smooths inside the octagon, caps stay flat: ${cyl.volume()}`);
});

test('convex hull', () => {
  const r = M.rng(4);
  const hull = M.convexHull(Array.from({ length: 30 }, () => [r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)]));
  closed(hull, 'hull');
  const cube = M.convexHull([[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1], [0, 0, 0]]);
  near(cube.volume(), 8);
});

test('bevel stays bounded on near-straight corners', () => {
  // Pentagonal prism: the cap corner A is almost straight, and the side face below A-B leans
  // out so far that A-B is under the bevel angle while the neighbouring cap edge is not.
  const top = [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [0, 1, 1.02], [-1, 1, 1]];
  const bottom = [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [0, -1, 8], [-1, -1, 8]];
  const faces = [[4, 3, 2, 1, 0], [5, 6, 7, 8, 9]];
  for (let k = 0; k < 5; k++) { const n = (k + 1) % 5; faces.push([k, n, n + 5, k + 5]); }
  const m = M.PolyMesh.fromData([...top, ...bottom], faces);
  assert.ok(m.volume() > 0);
  m.bevel({ width: 0.15, angle: 30 });
  const b = m.bounds();
  assert.ok(b.min.x > -1.2 && b.max.x < 1.2 && b.max.y < 1.2 && b.min.z > -1.2, `no spikes: ${JSON.stringify(b)}`);
});

test('"seed" is reserved in asset params', async () => {
  const { defineAsset } = await import('../src/assets/registry.js');
  assert.throws(() => defineAsset('test.bad', { params: { seed: 1 }, build: () => M.box() }), /reserved/);
});

test('edge selection, marks and vertex groups', () => {
  const m = M.box({ size: 2 });
  assert.equal(m.selectEdges({ angle: 30 }).selectedEdges().length, 12);
  assert.equal(m.selectEdges({ dir: [0, 1, 0] }).selectedEdges().length, 4);
  m.select({ normal: [0, 1, 0] }).selectEdges('faceSel').markEdges({ crease: 1, sharp: true });
  assert.equal(m.selectEdges('crease').selectedEdges().length, 4);
  // Marks survive clone, extrude and subsurf (split edges inherit them).
  const c = m.clone().extrude(0.5);
  assert.equal(c.selectEdges('sharp').selectedEdges().length, 4);
  const s = m.clone().subsurf(2);
  assert.equal(s.selectEdges('crease').selectedEdges().length, 16);
  const b = s.bounds();
  near(b.max.y, 1, 1e-9); // the creased top stays flat (its outline rounds into a curve, as in Blender)
  assert.ok(M.box({ size: 2 }).subsurf(2).bounds().max.y < 0.9);
  // Sharp edges split normals even when everything is smooth shaded.
  const flatTop = M.box({ size: 2 }).shadeSmooth();
  for (const f of flatTop.faces) f.uv = null; // UV seams would split vertices too
  const soft = flatTop.toGeometry().getAttribute('position').count;
  flatTop.markEdges({ sharp: true }, 'all');
  assert.equal(soft, 8);
  assert.equal(flatTop.toGeometry().getAttribute('position').count, 24);
  // Vertex groups limit a deformation.
  const g = M.box({ size: 2, segments: 2 }).weight('top', (p) => (p.y > 0.5 ? 1 : 0));
  g.masked('top', (x) => x.translate(0, 1, 0));
  const gb = g.bounds();
  near(gb.max.y, 2, 1e-9);
  near(gb.min.y, -1, 1e-9);
});
