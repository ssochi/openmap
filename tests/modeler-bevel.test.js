// bevel(): multi-segment profiles, limit methods, vertex bevel, width types, clamp, harden.
// Counts marked "Blender" are the vertex / face counts Blender 5.3 produces for the same input
// (see tools/parity/cases/bevel.mjs, which checks positions too).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/modeler/index.js';

const near = (a, b, eps = 1e-6, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} != ${b}`);

function closed(m, label) {
  const s = m.stats();
  assert.equal(s.boundary, 0, `${label}: boundary edges`);
  assert.equal(s.nonManifold, 0, `${label}: non-manifold edges`);
  assert.ok(m.volume() > 0, `${label}: positive volume`);
  for (const v of m.verts()) assert.ok(Number.isFinite(v.p.x + v.p.y + v.p.z), `${label}: finite`);
  return s;
}

const cube = () => M.box({ size: 2 });
const lShape = () => {
  const pts = [[0, 0], [0, 2], [2, 2], [2, 1], [1, 1], [1, 0]];
  const n = pts.length;
  const pos = [...pts.map(([x, z]) => [x, 1, z]), ...pts.map(([x, z]) => [x, 0, z])];
  const top = [...pts.keys()];
  const faces = [top, top.map((i) => i + n).reverse()];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push([j, i, i + n, j + n]); }
  return M.PolyMesh.fromData(pos, faces);
};

test('multi-segment cube matches Blender counts', () => {
  for (const [seg, verts, faces] of [[1, 24, 26], [2, 56, 54], [3, 96, 98], [4, 152, 150], [6, 296, 294]]) {
    const s = closed(cube().bevel({ width: 0.2, segments: seg }), `cube s${seg}`);
    assert.deepEqual([s.verts, s.faces], [verts, faces], `cube s${seg}`);
  }
});

test('circular profile: edges are quarter circles and corners are sphere octants', () => {
  const w = 0.3;
  const m = cube().bevel({ width: w, segments: 4 });
  const c = 1 - w;
  for (const v of m.verts()) {
    const p = v.p;
    // Distance to the rounded "core" box [-c, c]^3 is w for every vertex on the bevel.
    const dx = Math.max(Math.abs(p.x) - c, 0), dy = Math.max(Math.abs(p.y) - c, 0), dz = Math.max(Math.abs(p.z) - c, 0);
    near(Math.hypot(dx, dy, dz), w, 1e-6, 'on rounded box');
  }
  // Volume approaches the rounded box: 8 - (12 edges * (w^2 * 2c)(1 - pi/4)) - corner term.
  const exact = 8 - 12 * 2 * c * w * w * (1 - Math.PI / 4) - 8 * w ** 3 * (1 - Math.PI / 6);
  assert.ok(Math.abs(cube().bevel({ width: w, segments: 8 }).volume() - exact) < 0.01);
});

test('profile shape: 1 keeps the square corner, 0.25 is a flat chamfer, below is concave', () => {
  const square = cube().bevel({ width: 0.2, segments: 4, profile: 1 });
  closed(square, 'square');
  near(square.volume(), 8, 1e-9, 'square profile volume');
  const chamfer = cube().bevel({ width: 0.2 }).volume();
  near(cube().bevel({ width: 0.2, segments: 3, profile: 0.25 }).volume(), chamfer, 1e-9, 'flat profile');
  const round = cube().bevel({ width: 0.2, segments: 3 }).volume();
  const full = cube().bevel({ width: 0.2, segments: 3, profile: 0.7 }).volume();
  const concave = cube().bevel({ width: 0.2, segments: 3, profile: 0.15 }).volume();
  assert.ok(concave < chamfer && chamfer < round && round < full && full < 8, `${concave} ${chamfer} ${round} ${full}`);
  // Inward square (profile 0) on 4 segments welds the profiles (Blender: 56 verts, 54 faces).
  const s = closed(cube().bevel({ width: 0.2, segments: 4, profile: 0 }), 'square-in');
  assert.deepEqual([s.verts, s.faces], [56, 54]);
});

test('closed manifold over shapes x segments x profiles', () => {
  const shapes = {
    cube, lShape,
    cylinder: () => M.cylinder({ radius: 1, height: 2, segments: 16 }),
    pyramid: () => M.cone({ radius: 1, height: 1.5, segments: 4 }),
    ico: () => M.icoSphere({ radius: 1, subdivisions: 1, smooth: false }),
    rock: () => M.icoSphere({ radius: 1, subdivisions: 1 }).displace({ noise: 'ridged', strength: 0.4, seed: 3 }),
    dent: () => M.box({ size: 1 }).select({ normal: [0, 1, 0] }).inset(0.25).extrude(-0.3),
  };
  for (const [name, make] of Object.entries(shapes)) {
    for (const segments of [1, 2, 3, 4]) {
      for (const profile of [0.5, 0.7, 0.25, 1]) {
        for (const limit of ['angle', 'all']) {
          const label = `${name} s${segments} p${profile} ${limit}`;
          const m = make().bevel({ width: 0.06, segments, profile, limit });
          closed(m, label);
          assert.ok(m.volume() <= make().volume() + 1e-9 || profile === 1 || name === 'lShape' || name === 'dent', label);
        }
      }
    }
  }
});

test('reflex edges, n-gon neighbours and terminal edges (Blender counts)', () => {
  const l = closed(lShape().bevel({ width: 0.15, segments: 3 }), 'L');
  assert.deepEqual([l.verts, l.faces], [144, 146]);
  const cyl = closed(M.cylinder({ radius: 1, height: 2, segments: 16 }).bevel({ width: 0.1, segments: 3 }), 'cylinder');
  assert.deepEqual([cyl.verts, cyl.faces], [128, 114]);
  // One selected edge: it ends in triangle fans / profiles on the neighbouring faces.
  const one = cube().selectEdges((e) => e.a.p.y > 0.9 && e.b.p.y > 0.9 && e.a.p.z > 0.9 && e.b.p.z > 0.9);
  const s = closed(one.bevel({ width: 0.25, segments: 3, limit: 'selected' }), 'one edge');
  assert.deepEqual([s.verts, s.faces], [14, 9]);
});

test('limit methods: angle, all, weight, selected, predicate', () => {
  const cyl = () => M.cylinder({ radius: 1, height: 2, segments: 16 });
  assert.equal(cyl().bevel({ width: 0.05 }).faces.filter((f) => f.hasTag('bevel')).length, 32);
  assert.equal(cyl().bevel({ width: 0.05, angle: 20 }).faces.filter((f) => f.hasTag('bevel')).length, 48 + 32);
  assert.equal(cyl().bevel({ width: 0.02, limit: 'all' }).faces.filter((f) => f.hasTag('bevel')).length, 48 + 32);
  // Weights scale the width per edge (Blender: 20 verts, 18 faces).
  const w = cube().markEdges({ bevel: 1 }, (e) => e.a.p.y > 0.9 && e.b.p.y > 0.9).markEdges({ bevel: 0.5 }, { dir: [0, 1, 0] });
  const ws = closed(w.bevel({ width: 0.3, limit: 'weight' }), 'weight');
  assert.deepEqual([ws.verts, ws.faces], [20, 18]);
  assert.ok(w.bounds().max.y === 1);
  // Predicate: bool selects, a number is a weight.
  const p = cube().bevel({ width: 0.4, edges: (e) => (e.a.p.y > 0.9 && e.b.p.y > 0.9 ? 0.5 : 0) });
  closed(p, 'predicate');
  near(Math.max(...p.verts().filter((v) => v.p.y > 0.999).map((v) => v.p.x)), 0.8, 1e-9, 'weighted width 0.2');
  assert.throws(() => cube().bevel({ width: 0.1, limit: 'nope' }), /limit/);
});

test('vertex bevel (Ctrl+Shift+B) with segments', () => {
  for (const [seg, verts, faces] of [[1, 24, 14], [2, 56, 30], [3, 96, 62]]) {
    const s = closed(cube().bevel({ width: 0.3, segments: seg, affect: 'verts' }), `verts s${seg}`);
    assert.deepEqual([s.verts, s.faces], [verts, faces]);
  }
  // Only the verts with a 'bevel' vertex-group weight.
  const m = cube().weight('bevel', (p) => (p.y > 0 ? 1 : 0)).bevel({ width: 0.3, affect: 'verts', limit: 'weight' });
  assert.equal(closed(m, 'weighted verts').verts, 4 + 4 * 3);
});

test('width types', () => {
  const chamferWidth = (m) => {
    const f = m.faces.find((x) => x.hasTag('bevel') && x.v.length === 4);
    const [a, b, c, d] = f.v.map((v) => v.p);
    return Math.min(a.distanceTo(b), b.distanceTo(c), c.distanceTo(d), d.distanceTo(a));
  };
  near(chamferWidth(cube().bevel({ width: 0.2 })), 0.2 * Math.SQRT2, 1e-9, 'offset');
  near(chamferWidth(cube().bevel({ width: 0.2, widthType: 'width' })), 0.2, 1e-9, 'width');
  // Depth: the chamfer face sits 0.1 from the original (top front) edge.
  const depth = cube().bevel({ width: 0.1, widthType: 'depth' });
  const strip = depth.faces.find((f) => f.hasTag('bevel') && f.v.every((v) => v.p.y > 0.8 && v.p.z > 0.8 && Math.abs(v.p.x) < 0.95));
  const c = strip.center();
  near(Math.hypot(1 - c.y, 1 - c.z), 0.1, 1e-9, 'depth');
  near(cube().bevel({ width: 10, widthType: 'percent' }).bounds().max.x, 1, 1e-9);
  near(Math.max(...cube().bevel({ width: 10, widthType: 'percent' }).verts().filter((v) => v.p.y > 0.999).map((v) => v.p.x)), 0.8, 1e-9, 'percent');
  assert.throws(() => cube().bevel({ width: 0.1, widthType: 'nope' }), /widthType/);
});

test('clamp overlap keeps chamfers from crossing', () => {
  const m = cube().bevel({ width: 1.5, segments: 2 });
  closed(m, 'clamped');
  const b = m.bounds();
  assert.ok(b.max.x <= 1 + 1e-9 && b.min.y >= -1 - 1e-9);
  // Clamped to half the edge length: the chamfers meet in the middle of each face.
  near(Math.max(...m.verts().filter((v) => v.p.y > 0.999).map((v) => v.p.x)), 0, 1e-9);
  const thin = M.box({ size: [2, 0.3, 1] }).bevel({ width: 0.5, segments: 3 });
  closed(thin, 'thin slab');
  assert.ok(thin.bounds().size.y <= 0.3 + 1e-9);
});

test('new faces: tag, material slot, UVs, harden normals, determinism', () => {
  const cyl = M.cylinder({ radius: 1, height: 2, segments: 16 });
  const m = cyl.clone().bevel({ width: 0.1, segments: 3, mat: { color: '#c33' }, harden: true });
  const bevelFaces = m.faces.filter((f) => f.hasTag('bevel'));
  assert.equal(bevelFaces.length, 96);
  assert.ok(bevelFaces.every((f) => f.mat === 1) && m.faces.filter((f) => !f.hasTag('bevel')).every((f) => f.mat === 0));
  for (const f of m.faces) {
    assert.ok(f.uv && f.uv.length === f.v.length);
    for (const [u, v] of f.uv) assert.ok(u >= -1e-9 && u <= 1 + 1e-9 && v >= -1e-9 && v <= 1 + 1e-9);
  }
  // Harden: rim verts take the normal of the cap they border.
  const rim = m.verts().filter((v) => Math.abs(v.p.y - 1) < 1e-9 && Math.hypot(v.p.x, v.p.z) > 0.85);
  assert.ok(rim.length === 16 && rim.every((v) => v.n && v.n.y > 0.999));
  // Determinism.
  const a = cyl.clone().bevel({ width: 0.1, segments: 3 }), b = cyl.clone().bevel({ width: 0.1, segments: 3 });
  assert.deepEqual(a.verts().map((v) => v.p.toArray()), b.verts().map((v) => v.p.toArray()));
});

test('edge marks follow the bevel; attributes are carried to new verts', () => {
  const m = cube().markEdges({ crease: 1 }, (e) => e.a.p.y > 0.9 && e.b.p.y > 0.9).markEdges({ sharp: true }, { dir: [0, 1, 0] });
  m.color('#336699').bevel({ width: 0.2, segments: 2, limit: 'all' });
  const blue = M.box().color('#336699').verts()[0].col.b;
  closed(m, 'marked');
  const marks = [...m.edgeData.values()];
  assert.equal(marks.filter((d) => d.crease === 1).length, 8); // both rims of 4 creased edges
  assert.equal(marks.filter((d) => d.sharp).length, 8);
  assert.ok(m.verts().every((v) => v.col && Math.abs(v.col.b - blue) < 1e-9));
  // Subsurf after bevel stays closed and respects the carried creases.
  closed(m.subsurf(1), 'bevel + subsurf');
});

test('arc miters on a reflex corner (Blender: 88 verts, 82 faces)', () => {
  const s = closed(lShape().bevel({ width: 0.15, segments: 2, miter: 'arc' }), 'arc miter');
  assert.deepEqual([s.verts, s.faces], [88, 82]);
});

test('open meshes: boundary edges are never bevelled', () => {
  const m = M.box({ size: 2 }).select({ normal: [0, 1, 0] }).deleteSel();
  const before = m.stats().boundary;
  const r = m.bevel({ width: 0.2, segments: 3, limit: 'all' });
  assert.equal(r.stats().nonManifold, 0);
  // The rim keeps its 4 straight edges; each corner's 3-segment profile adds 3 rim edges.
  assert.equal(before, 4);
  assert.equal(r.stats().boundary, 4 + 4 * 3);
});
