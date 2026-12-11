import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/modeler/index.js';

const near = (a, b, eps = 1e-6, msg = '') => assert.ok(Math.abs(a - b) < eps, `${msg} expected ${b}, got ${a}`);

/** Every edge used by two faces runs in opposite directions in them (consistent winding). */
function consistent(m, msg = '') {
  const dir = new Map();
  for (const f of m.faces) {
    for (let i = 0; i < f.v.length; i++) {
      const a = f.v[i], b = f.v[(i + 1) % f.v.length];
      const k = `${a.id}>${b.id}`;
      assert.ok(!dir.has(k), `${msg}: edge ${k} used twice in the same direction`);
      dir.set(k, true);
    }
  }
}
function closed(m, msg = '') {
  const s = m.stats();
  assert.equal(s.boundary, 0, `${msg}: boundary edges`);
  assert.equal(s.nonManifold, 0, `${msg}: non-manifold edges`);
  consistent(m, msg);
  assert.ok(m.volume() > 0, `${msg}: volume ${m.volume()} should be positive`);
  return s;
}
const noDegenerate = (m) => { for (const f of m.faces) assert.equal(new Set(f.v).size, f.v.length, 'face repeats a vertex'); };
const P = (x, y, z) => [x, y, z];

test('edge loop / ring / boundary selection', () => {
  const m = M.box({ size: 2, segments: 3 });
  m.selectEdgeLoop(P(-1, 1, -1 / 3), P(-1, 1, 1 / 3)); // on the top-left border: stops at the corners
  assert.equal(m.selectedEdges().length, 3);
  m.selectEdgeLoop(P(-1 / 3, 1, -1 / 3), P(-1 / 3, 1, 1 / 3)); // runs around the box through 4 sides
  assert.equal(m.selectedEdges().length, 12);
  for (const e of m.selectedEdges()) near(e.a.p.x, -1 / 3, 1e-9);
  m.selectEdgeRing(P(-1 / 3, 1, -1 / 3), P(-1 / 3, 1, 1 / 3));
  assert.equal(m.selectedEdges().length, 12); // ring around the box the other way
  // loops through every selected edge, added to the selection
  m.selectEdges({ box: [[-0.5, 0.9, -0.4], [0.5, 1.1, 0.4]], dir: [0, 0, 1] }).selectEdgeLoop();
  assert.equal(m.selectedEdges().length, 2 * 12, 'two parallel loops');
  // open grid: a boundary edge selects the whole boundary
  const g = M.plane({ size: 2, segments: 4 });
  g.selectEdgeLoop(P(-1, 0, -1), P(-0.5, 0, -1));
  assert.equal(g.selectedEdges().length, 16);
  assert.ok(g.selectedEdges().every((e) => e.boundary));
  g.selectEdgeLoop(P(-0.5, 0, -0.5), P(0, 0, -0.5));
  assert.equal(g.selectedEdges().length, 4, 'interior loop stops at the boundary');
  g.selectEdgeRing(P(-0.5, 0, -0.5), P(0, 0, -0.5));
  assert.equal(g.selectedEdges().length, 5);
  // { from } seeds, { add }
  g.selectEdgeLoop({ from: { box: [[-0.1, -1, -1.1], [0.1, 1, -0.4]] } }); // the x = 0 edge leaving the -z border
  assert.equal(g.selectedEdges().length, 4);
  g.selectEdgeLoop(P(-1, 0, 0), P(-1, 0, 0.5), { add: true });
  assert.equal(g.selectedEdges().length, 20);
  // boundary loop of a face selection
  const b = M.box({ size: 2, segments: 2 }).select({ normal: [0, 1, 0] }).selectBoundaryLoop();
  assert.equal(b.selectedEdges().length, 8);
});

test('select linked / shrink / conversions / shortest path', () => {
  const m = M.merge(M.box({ size: 1 }), M.box({ size: 1, segments: 2 }).translate(3, 0, 0));
  m.selectNone();
  m.faces[0].sel = true;
  m.selectLinked();
  assert.equal(m.selected().length, 6);
  const g = M.plane({ size: 4, segments: 4 }).selectAll().shrinkSelection();
  assert.equal(g.selected().length, 4);
  g.shrinkSelection();
  assert.equal(g.selected().length, 0);
  // seams delimit select linked
  const c = M.box({ size: 1 }).select({ normal: [0, 1, 0] }).markEdges({ seam: true }, 'selBoundary');
  c.selectLinked({ delimit: 'seam' });
  assert.equal(c.selected().length, 1);
  c.facesToEdges();
  assert.equal(c.selectedEdges().length, 4);
  c.selectNone().edgesToFaces();
  assert.equal(c.selected().length, 1);
  const p = M.plane({ size: 4, segments: 4 }).selectShortestPath(P(-2, 0, -2), P(2, 0, -2));
  assert.equal(p.selectedEdges().length, 4);
  p.selectShortestPath(P(-2, 0, -2), P(1, 0, 1));
  assert.equal(p.selectedEdges().length, 6);
});

test('subdivideEdges: grids, patterns, smoothing, marks, attributes', () => {
  for (const cuts of [1, 2, 3]) {
    const m = M.box({ size: 2 }).subdivideEdges({ cuts });
    const s = closed(m, `cube cuts ${cuts}`);
    assert.equal(s.faces, 6 * (cuts + 1) ** 2);
    near(m.volume(), 8, 1e-9);
  }
  const ico = M.icoSphere({ subdivisions: 0 }).subdivideEdges({ cuts: 2 });
  assert.equal(closed(ico, 'ico').faces, 20 * 9);
  // partial selection: closed mesh stays closed (n-gons where Blender makes them)
  const part = M.box({ size: 2, segments: 2 }).selectNone().selectEdges({ box: [[-2, 0.5, -2], [0.2, 2, 2]] });
  part.subdivideEdges({ cuts: 2 });
  closed(part, 'partial');
  noDegenerate(part);
  near(part.volume(), 8, 1e-9);
  // smoothing: a cube with smooth 1 lands on the circumscribed sphere
  const sm = M.box({ size: 2 }).subdivideEdges({ cuts: 1, smooth: 1 });
  for (const v of sm.verts()) near(v.p.length(), Math.sqrt(3), 1e-6, 'sphere');
  // edge marks are split; vertex colours and UVs are interpolated
  const g = M.plane({ size: 2 }).colorBy((p) => (p.x > 0 ? '#ffffff' : '#000000'));
  g.markEdges({ crease: 1 }, { dir: [1, 0, 0] });
  g.subdivideEdges({ cuts: 1 });
  assert.equal(g.faces.length, 4);
  assert.equal([...g.edgeData.values()].filter((d) => d.crease === 1).length, 4);
  const mid = g.verts().find((v) => Math.abs(v.p.x) < 1e-9 && Math.abs(v.p.z) < 1e-9);
  near(mid.col.r, 0.5, 1e-6, 'colour');
  for (const f of g.faces) for (let i = 0; i < 4; i++) near(f.uv[i][0], (f.v[i].p.x + 1) / 2, 1e-9, 'uv');
});

test('loopCut', () => {
  const m = M.box({ size: [2, 1, 1] }).loopCut({ edge: [P(-1, 0.5, 0.5), P(1, 0.5, 0.5)], cuts: 3 });
  const s = closed(m, 'loop cut');
  assert.equal(s.faces, 6 + 3 * 4 - 0);
  assert.equal(m.selectedEdges().length, 12); // three new loops of 4 edges
  near(m.volume(), 2, 1e-9);
  const f = M.box({ size: [2, 1, 1] }).loopCut({ edge: [P(-1, 0.5, 0.5), P(1, 0.5, 0.5)], factor: 0.25 });
  const xs = [...new Set(f.verts().map((v) => +v.p.x.toFixed(6)))].sort((a, b) => a - b);
  assert.deepEqual(xs, [-1, -0.5, 1]);
  // through a torus (closed ring) and stopping at an open border of a grid
  const t = M.torus({ segments: 8, tubeSegments: 6 });
  const tv = t.verts().length;
  t.loopCut({ edge: [t.faces[0].v[0], t.faces[0].v[1]] });
  closed(t, 'torus');
  assert.ok(t.verts().length === tv + 8 || t.verts().length === tv + 6);
  const g = M.plane({ segments: 3 }).loopCut({ edge: [P(-0.5, 0, -0.5), P(-0.5, 0, -1 / 6)] });
  assert.equal(g.faces.length, 12);
});

test('dissolve edges / verts / faces', () => {
  const m = M.box({ size: 2, segments: 3 });
  m.selectNone().selectEdges((e) => Math.abs(e.a.p.y - 1 / 3) < 1e-9 && Math.abs(e.b.p.y - 1 / 3) < 1e-9).dissolveEdges();
  closed(m, 'dissolved loop');
  near(m.volume(), 8, 1e-9);
  assert.equal(m.verts().length, 56 - 12);
  // vertex dissolve: interior and boundary verts
  const g = M.plane({ size: 2, segments: 2 }).dissolveVerts([P(0, 0, 0), P(1, 0, 0)]);
  assert.equal(g.faces.length, 1);
  assert.equal(g.faces[0].v.length, 7);
  near(g.faces[0].area(), 4, 1e-9);
  const f = M.box({ size: 2, segments: 3 }).select({ normal: [0, 1, 0] }).dissolveFaces();
  closed(f, 'dissolve faces');
  assert.equal(f.faces.length, 46);
  const fv = M.box({ size: 2, segments: 3 }).select({ normal: [0, 1, 0] }).dissolveFaces({ verts: true });
  closed(fv, 'dissolve faces + verts');
  assert.ok(fv.faces.find((x) => x.normal().y > 0.99).v.length === 12);
});

test('limited dissolve and tris to quads', () => {
  const m = M.box({ size: [2, 1, 1], segments: [4, 2, 3] }).limitedDissolve();
  const s = closed(m, 'limited dissolve');
  assert.equal(s.verts, 8);
  assert.equal(s.faces, 6);
  const c = M.cylinder({ segments: 16, rings: 4, caps: 'fan' }).limitedDissolve({ angle: 5 });
  closed(c, 'cylinder');
  assert.equal(c.faces.length, 18);
  // delimit by material
  const mm = M.plane({ size: 2, segments: 2 });
  mm.faces[0].mat = 1;
  assert.equal(mm.limitedDissolve({ delimit: 'material' }).faces.length, 2);
  const t = M.box({ size: 1, segments: 2 }).triangulate().trisToQuads();
  const ts = closed(t, 'tris to quads');
  assert.equal(ts.faces, 24);
  assert.ok(t.faces.every((f) => f.v.length === 4));
  // angle limit: the two halves of a folded quad stay triangles
  const fold = M.PolyMesh.fromData([[0, 0, 0], [1, 0, 0], [1, 1, 1], [0, 1, 0]], [[0, 1, 2], [0, 2, 3]]);
  assert.equal(fold.clone().trisToQuads({ angle: 10 }).faces.length, 2);
  assert.equal(fold.clone().trisToQuads({ angle: 80 }).faces.length, 1);
});

test('fill, fill holes, grid fill', () => {
  const box = M.box({ size: 1 }).select({ normal: [0, 1, 0] }).deleteSel().fillHoles();
  closed(box, 'fill holes');
  near(box.volume(), 1, 1e-9);
  assert.equal(box.selected().length, 1);
  const cyl = M.cylinder({ segments: 10, caps: 'none' });
  assert.equal(cyl.clone().fillHoles({ sides: 4 }).faces.length, 10, 'sides limit');
  closed(cyl.clone().fillHoles({ sides: 0 }), 'cylinder holes');
  const top = cyl.clone().selectEdges((e) => e.boundary && e.a.p.y > 0).fill();
  assert.equal(top.faces.length, 11);
  assert.ok(top.selected()[0].normal().y > 0.99);
  // grid fill a 4x2 hole in a plane
  const g = M.plane({ size: 3, segments: 6 }).select((f) => Math.abs(f.center().x) < 1 && Math.abs(f.center().z) < 0.5).deleteSel();
  g.selectEdges((e) => e.boundary && Math.abs(e.a.p.x) < 1.01 && Math.abs(e.b.p.x) < 1.01 && Math.abs(e.a.p.z) < 0.51 && Math.abs(e.b.p.z) < 0.51);
  g.gridFill();
  assert.equal(g.faces.length, 36);
  assert.equal(g.stats().boundary, 24);
  consistent(g, 'grid fill');
  assert.ok(g.selected().every((f) => f.normal().y > 0.99 && Math.abs(f.area() - 0.25) < 1e-9));
  // a closed cylinder side's open end, filled with a 3 x 3 grid (12 edges)
  const tube = M.cylinder({ segments: 12, caps: 'none' }).selectEdges((e) => e.boundary && e.a.p.y > 0).gridFill();
  assert.equal(tube.selected().length, 9);
  consistent(tube, 'tube grid');
});

test('bridgeLoops', () => {
  const tubes = (r2 = 0.5) => M.merge(
    M.cylinder({ radius: 0.5, height: 1, segments: 8 }).translate(0, -1, 0),
    M.cylinder({ radius: r2, height: 1, segments: 8 }).rotateY(0.4).translate(0, 1, 0),
  ).select((f) => Math.abs(Math.abs(f.center().y) - 0.5) < 1e-6).deleteSel().selectEdges('boundary');
  const a = tubes().bridgeLoops();
  closed(a, 'bridge');
  assert.equal(a.selected().length, 8);
  const b = tubes().bridgeLoops({ segments: 3 });
  closed(b, 'bridge segments');
  assert.equal(b.selected().length, 24);
  const tw = tubes().bridgeLoops({ twist: 2 });
  closed(tw, 'twist');
  assert.ok(tw.volume() < a.volume());
  // loops of different length: triangles
  const c = M.merge(
    M.cylinder({ radius: 0.5, height: 1, segments: 8 }).translate(0, -1, 0),
    M.cylinder({ radius: 0.5, height: 1, segments: 5 }).translate(0, 1, 0),
  ).select((f) => Math.abs(Math.abs(f.center().y) - 0.5) < 1e-6).deleteSel().selectEdges('boundary').bridgeLoops();
  closed(c, 'unequal');
  // two face regions on one box: a tunnel (genus 1)
  const d = M.box({ size: 2, segments: 3 }).select((f) => Math.abs(f.center().x) < 0.4 && Math.abs(f.center().z) < 0.4 && Math.abs(f.center().y) > 0.9);
  d.selectNoEdges().bridgeLoops();
  const s = closed(d, 'tunnel');
  assert.equal(s.verts - s.edges + s.faces, 0, 'Euler characteristic of a torus');
  // open chains
  const e = M.merge(M.plane({ size: 1, segments: [3, 1] }), M.plane({ size: 1, segments: [3, 1] }).translate(0, 0, 2))
    .selectEdges((x) => x.boundary && Math.abs(x.a.p.z - 0.5) < 1e-9 && Math.abs(x.b.p.z - 0.5) < 1e-9)
    .selectEdges((x) => x.boundary && Math.abs(x.a.p.z - 1.5) < 1e-9 && Math.abs(x.b.p.z - 1.5) < 1e-9, { add: true })
    .bridgeLoops();
  assert.equal(e.faces.length, 9);
  consistent(e, 'open chains');
  assert.equal(e.stats().boundary, 2 * 8 - 6 + 2);
});

test('recalcNormals', () => {
  const m = M.box({ size: 2, segments: 2 }).select((f, i) => i % 3 === 0).flip().selectAll().recalcNormals();
  closed(m, 'recalc');
  near(m.volume(), 8, 1e-9);
  const inside = M.uvSphere({ segments: 8, rings: 5 }).recalcNormals({ inside: true });
  assert.ok(inside.volume() < 0);
  consistent(inside);
  // open surface (hemisphere): consistent and facing away from its centre
  const h = M.uvSphere({ segments: 12, rings: 6 }).select((f) => f.center().y < -0.01).deleteSel();
  h.select((f, i) => i % 2 === 0).flip().selectAll().recalcNormals();
  consistent(h, 'hemisphere');
  assert.ok(h.faces.every((f) => f.normal().dot(f.center()) > 0));
  // two islands, one inside out
  const two = M.merge(M.box({ size: 1 }), M.box({ size: 1 }).translate(3, 0, 0).flip(true)).recalcNormals();
  for (const part of two.islands()) closed(part, 'island');
});

test('islands, collapse, merge, split, connect', () => {
  const parts = M.merge(M.box({ size: 1 }), M.icoSphere().translate(3, 0, 0), M.torus().translate(-3, 0, 0)).islands();
  assert.equal(parts.length, 3);
  for (const p of parts) closed(p, 'island');
  assert.equal(parts[1].faces.length, 80);
  // collapse a selected edge of a cube: 7 verts, still closed
  const c = M.box({ size: 2 }).selectEdges((e) => e.a.p.y > 0.9 && e.b.p.y > 0.9 && e.a.p.x > 0.9 && e.b.p.x > 0.9).collapseEdges();
  closed(c, 'collapse');
  assert.equal(c.verts().length, 7);
  noDegenerate(c);
  // merge the 4 top verts at the centre: a pyramid
  const p = M.box({ size: 2 }).mergeVerts('center', (q) => q.y > 0.9);
  const ps = closed(p, 'pyramid');
  assert.equal(ps.verts, 5);
  near(p.volume(), 8 / 3, 1e-9);
  const p2 = M.box({ size: 2 }).mergeVerts([0, 3, 0], (q) => q.y > 0.9);
  near(p2.bounds().max.y, 3);
  // edge split: all edges of a cube -> 6 separate quads
  const s = M.box({ size: 1 }).splitEdges('all');
  assert.equal(s.verts().length, 24);
  assert.equal(s.islands().length, 6);
  const sharp = M.cylinder({ segments: 12 }).markEdges({ sharp: true }, { angle: 40 }).splitEdges('sharp');
  assert.equal(sharp.verts().length, 48);
  assert.equal([...sharp.edgeData.values()].filter((d) => d.sharp).length, 48, 'marks on both sides');
  // a single interior edge of a grid does not tear anything; a path to the border does
  const g = M.plane({ size: 2, segments: 2 });
  assert.equal(g.clone().splitEdges([[P(0, 0, 0), P(0, 0, 1)]]).verts().length, 10);
  assert.equal(g.clone().splitEdges([[P(0, 0, -1), P(0, 0, 0)], [P(0, 0, 0), P(0, 0, 1)]]).verts().length, 12);
  // connect: cut a quad across its diagonal, and an n-gon by three verts
  const q = M.plane({ size: 2 }).connectVerts(P(-1, 0, -1), P(1, 0, 1));
  assert.equal(q.faces.length, 2);
  assert.ok(q.faces.every((f) => f.v.length === 3 && f.normal().y > 0.99));
  assert.equal(q.selectedEdges().length, 1);
  const ng = M.circle({ segments: 8 }).connectVerts([0, 2, 5].map((i) => P(Math.cos((i / 8) * Math.PI * 2), 0, Math.sin((i / 8) * Math.PI * 2))));
  assert.equal(ng.faces.length, 4);
  near(ng.faces.reduce((s0, f) => s0 + f.area(), 0), M.circle({ segments: 8 }).faces[0].area(), 1e-9);
});

test('symmetrize and spin', () => {
  const m = M.uvSphere({ segments: 10, rings: 6 }).translate(0.3, 0, 0).symmetrize('+x');
  closed(m, 'symmetrize');
  const b = m.bounds();
  near(b.min.x, -b.max.x, 1e-9);
  near(b.max.x, 1.3, 1e-9);
  const n = M.box({ size: 1 }).translate(0.2, 0, 0).symmetrize('-x');
  closed(n, 'box -x');
  near(n.volume(), 0.6, 1e-9);
  // spin a square profile a full turn: a torus with a square section
  const t = M.plane({ size: 0.5 }).rotateX(-Math.PI / 2).translate(1, 0, 0).spin({ axis: 'y', angle: Math.PI * 2, steps: 32 });
  const ts = closed(t, 'spin full');
  assert.equal(ts.faces, 32 * 4);
  near(t.volume(), 0.25 * 2 * Math.PI * 1 * Math.cos(Math.PI / 32) * (Math.sin(Math.PI / 32) / (Math.PI / 32)), 0.01);
  for (const dir of [1, -1]) {
    const q = M.plane({ size: 0.5 }).rotateX(Math.PI / 2).translate(1, 0, 0).spin({ angle: (dir * Math.PI) / 2, steps: 6 });
    closed(q, `spin quarter ${dir}`);
    assert.equal(q.selected().length, 1);
  }
  // edges: sweep the rim of a disc into a bowl wall
  const e = M.circle({ radius: 0.5, segments: 8 }).selectEdges('boundary').spin({ source: 'edges', axis: [0, 0, 1], center: [0, 0, 0], angle: Math.PI / 2, steps: 2 });
  assert.equal(e.faces.length, 1 + 16);
  consistent(e, 'edge spin');
});

test('topology tools are deterministic and keep edge data valid', () => {
  const run = () => M.box({ size: 2, segments: 2 }).subdivideEdges({ cuts: 2, smooth: 0.3 }).selectEdges({ angle: 30 }).markEdges({ crease: 1 })
    .triangulate().trisToQuads().limitedDissolve({ angle: 3 }).symmetrize('+z');
  const a = run(), b = run();
  assert.deepEqual(a.verts().map((v) => v.p.toArray()), b.verts().map((v) => v.p.toArray()));
  for (const m of [a, M.box({ size: 2, segments: 3 }).selectEdges('all').dissolveEdges()]) {
    const live = new Set(m.edgeList().map((e) => e.key));
    for (const k of m.edgeData.keys()) assert.ok(live.has(k), 'stale edge record');
  }
});
