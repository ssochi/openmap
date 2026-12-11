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
const near = (a, b, eps, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} expected ${b} +- ${eps}, got ${a}`);
const rock = (sub = 4) => M.icoSphere({ radius: 1, subdivisions: sub }).displace({ noise: 'ridged', scale: 1.1, strength: 0.4, seed: 4 });
const positions = (m) => m.verts().map((v) => [v.p.x, v.p.y, v.p.z].map((x) => x.toFixed(9)).join()).join(';');

test('decimate hits the triangle target and keeps closed meshes closed', () => {
  const src = rock(4);
  const v0 = src.volume();
  for (const ratio of [0.5, 0.2, 0.05]) {
    const m = src.clone().decimate(ratio);
    const s = closed(m, `ratio ${ratio}`);
    near(s.tris, Math.round(src.stats().tris * ratio), 2, `ratio ${ratio} tris`);
    near(m.volume() / v0, 1, ratio > 0.1 ? 0.01 : 0.05, `ratio ${ratio} volume`);
  }
  const c = src.clone().decimate({ count: 100 });
  closed(c, 'count');
  near(c.stats().tris, 100, 2);
});

test('decimate maxError stops early and is deterministic', () => {
  const src = rock(3);
  const a = src.clone().decimate({ maxError: 0.01 });
  const b = src.clone().decimate({ maxError: 0.01 });
  closed(a, 'maxError');
  assert.ok(a.stats().tris < src.stats().tris && a.stats().tris > 50);
  assert.equal(positions(a), positions(b));
  assert.ok(src.clone().decimate({ maxError: 0.05 }).stats().tris < a.stats().tris);
});

test('decimate preserves boundaries, sharp features and attributes', () => {
  // open grid: the border keeps its outline
  const grid = M.plane({ size: 2, segments: 16 }).warp((p) => { p.y = 0.2 * Math.sin(p.x * 3); });
  const d = grid.clone().decimate(0.1);
  const bb = d.bounds();
  near(bb.size.x, 2, 1e-9); near(bb.size.z, 2, 1e-9);
  assert.equal(d.stats().nonManifold, 0);
  // segmented box with sharp-angle preservation collapses to (almost) the plain box
  const box = M.box({ size: 2, segments: 6 }).decimate({ ratio: 0.02, preserveSharp: 30 });
  closed(box, 'box');
  near(box.volume(), 8, 1e-9);
  assert.ok(box.stats().tris <= 16, `box tris ${box.stats().tris}`);
  // vertex colours, wind and vertex groups are interpolated
  const col = M.icoSphere({ subdivisions: 3 }).gradient('y', [[0, '#ff0000'], [1, '#0000ff']]).wind((p) => p.y + 1).weight('top', (p) => (p.y > 0 ? 1 : 0));
  const dc = col.decimate(0.2);
  for (const v of dc.verts()) {
    assert.ok(v.col && v.col.g < 0.01, 'colour stays on the red-blue ramp');
    near(v.col.b, (v.p.y + 1) / 2, 0.25, 'colour follows height');
    near(v.wind, v.p.y + 1, 0.25, 'wind follows height');
    assert.ok(v.g && v.g.top >= 0 && v.g.top <= 1);
  }
  // material borders stay put
  const two = M.box({ size: 2, segments: 4 }).select((f) => f.center().x > 0).material({ color: '#ff0000' }, { sel: true });
  const mats = two.decimate(0.1);
  closed(mats, 'materials');
  for (const f of mats.faces) {
    const xs = f.v.map((v) => v.p.x);
    assert.ok(xs.every((x) => x >= -1e-9) || xs.every((x) => x <= 1e-9), 'faces do not straddle the material border');
    assert.equal(f.mat === 0, xs.some((x) => x < -1e-9) || xs.every((x) => Math.abs(x) < 1e-9 || x < 0), 'material side');
  }
});

test('decimate keeps UVs on the surface and quads where untouched', () => {
  const g = M.plane({ size: 2, segments: 8 });
  const d = g.clone().decimate(0.25);
  for (const f of d.faces) {
    assert.ok(f.uv);
    f.v.forEach((v, k) => {
      near(f.uv[k][0], (v.p.x + 1) / 2, 1e-6, 'u');
      near(f.uv[k][1], (1 - v.p.z) / 2, 1e-6, 'v');
    });
  }
  const q = M.plane({ size: 2, segments: 8 }).decimate({ ratio: 0.99 });
  assert.ok(q.faces.some((f) => f.v.length === 4), 'untouched quads are re-joined');
  assert.ok(M.plane({ size: 2, segments: 8 }).decimate({ ratio: 0.99, triangulate: true }).faces.every((f) => f.v.length === 3));
});

test('decimate symmetry keeps a mirrored mesh mirrored', () => {
  const half = M.uvSphere({ radius: 1, segments: 24, rings: 12 }).displace({ strength: 0.15, scale: 2, seed: 3 })
    .bisect({ normal: [1, 0, 0], clear: 'below', fill: false }).mirror('x');
  const d = half.decimate({ ratio: 0.3, symmetry: 'x', preserveSeams: false });
  closed(d, 'symmetric');
  const vs = d.verts();
  for (const a of vs) {
    let best = Infinity;
    for (const b of vs) best = Math.min(best, Math.hypot(a.p.x + b.p.x, a.p.y - b.p.y, a.p.z - b.p.z));
    assert.ok(best < 1e-6, 'every vertex has a mirror partner');
  }
});

test('decimate is fast enough: 20k triangles in about a second', () => {
  const src = rock(5); // 20480 triangles
  const t0 = performance.now();
  const m = src.decimate(0.1);
  const ms = performance.now() - t0;
  closed(m, '20k');
  assert.ok(ms < 1500, `took ${ms.toFixed(0)} ms`);
});

test('unsubdivide reverses subdivision', () => {
  const cube = M.box({ size: 2 }).subsurf(2).unsubdivide(2);
  const s = closed(cube, 'unsubdivided cube');
  assert.equal(s.verts, 8);
  assert.equal(s.faces, 6);
  const grid = M.plane({ size: 2, segments: 8 }).unsubdivide(2);
  assert.equal(grid.stats().faces, 4);
  near(grid.bounds().size.x, 2, 1e-9);
  // n-gon / triangle origins come back as n-gons
  const ico = M.icoSphere({ subdivisions: 0 }).subsurf(1).unsubdivide(1);
  assert.equal(ico.stats().faces, 20);
  assert.ok(ico.faces.every((f) => f.v.length === 3));
  // meshes that are not a subdivision pattern are left alone
  const tri = M.icoSphere({ subdivisions: 2 });
  assert.equal(tri.clone().unsubdivide(1).stats().faces, tri.stats().faces);
});

test('remesh builds a watertight quad mesh and unions overlapping shells', () => {
  const sphere = M.uvSphere({ radius: 1, segments: 32, rings: 16 });
  const r = sphere.clone().remesh(0.1);
  closed(r, 'remeshed sphere');
  assert.ok(r.faces.every((f) => f.v.length === 4), 'quads only');
  near(r.volume(), sphere.volume(), sphere.volume() * 0.02, 'volume');
  // two overlapping boxes: the union volume, not the sum
  const a = M.box({ size: 1 }), b = M.box({ size: 1 }).translate(0.5, 0, 0);
  const u = M.merge(a, b).remesh({ voxel: 0.05, mode: 'sharp' });
  closed(u, 'union');
  near(u.volume(), 1.5, 0.03, 'union volume');
  const blocks = sphere.clone().remesh({ voxel: 0.2, mode: 'blocks' });
  assert.equal(blocks.stats().boundary, 0);
  for (const v of blocks.verts()) near(Math.round(v.p.x / 0.2 - 0.5), v.p.x / 0.2 - 0.5, 1e-6, 'block corners on the grid');
  const smooth = sphere.clone().remesh({ voxel: 0.1, mode: 'smooth' });
  closed(smooth, 'smooth');
  assert.ok(smooth.faces[0].smooth);
});

test('remesh transfers colours and is deterministic', () => {
  const src = M.merge(M.icoSphere({ radius: 1, subdivisions: 2 }).color('#ff0000'), M.icoSphere({ radius: 0.7, subdivisions: 2 }).translate(1.2, 0, 0).color('#0000ff'));
  const a = src.clone().remesh(0.08);
  const b = src.clone().remesh(0.08);
  assert.equal(positions(a), positions(b));
  for (const v of a.verts()) {
    if (v.p.x < -0.5) assert.ok(v.col.r > 0.9 && v.col.b < 0.1);
    if (v.p.x > 1.5) assert.ok(v.col.b > 0.9 && v.col.r < 0.1);
  }
  const adaptive = src.clone().remesh({ voxel: 0.05, adaptivity: 0.5 });
  closed(adaptive, 'adaptive');
  assert.ok(adaptive.stats().tris < src.clone().remesh(0.05).stats().tris / 2);
});

test('metaballs follow Blender\'s falloff and blend colours', () => {
  // a lone ball: s (1 - d^2/r^2)^3 = threshold -> d = r sqrt(1 - (t/s)^(1/3))
  const r = 2;
  const ball = M.metaballs([{ p: [0, 0, 0], radius: r }], { resolution: 0.1 });
  closed(ball, 'ball');
  const R = r * Math.sqrt(1 - Math.cbrt(0.3));
  for (const v of ball.verts()) near(v.p.length(), R, 0.01, 'on the iso surface');
  assert.ok(ball.faces.every((f) => f.v.length === 4 && f.smooth));
  const two = M.metaballs([
    { p: [0, 0, 0], radius: 1, color: '#ff0000' },
    { p: [1, 0, 0], radius: 1, color: '#0000ff' },
    { type: 'capsule', a: [0, 0, 0], b: [0, 1.5, 0], radius: 0.6 },
    { type: 'cube', p: [-1, 0, 0], size: [0.3, 0.3, 0.3], radius: 0.5, rotation: [0.3, 0.4, 0] },
    { type: 'ellipsoid', p: [0, 0, 1], size: [1.5, 0.5, 0.5], radius: 0.8 },
    { p: [0.5, 0.4, 0], radius: 0.5, negative: true },
  ], { resolution: 0.06 });
  closed(two, 'mixed elements');
  const vs = two.verts();
  const left = vs.reduce((a, v) => (v.p.x < a.p.x ? v : a));
  const right = vs.reduce((a, v) => (v.p.x > a.p.x ? v : a));
  assert.ok(left.col.r > right.col.r && right.col.b > left.col.b);
});

test('sdfMesh polygonises signed distance functions', () => {
  const { sdf } = M;
  const s = M.sdfMesh(sdf.sphere([0, 0, 0], 1), { voxel: 0.08 });
  closed(s, 'sdf sphere');
  for (const v of s.verts()) near(v.p.length(), 1, 2e-3, 'projected onto the surface');
  near(s.volume(), (4 / 3) * Math.PI, 0.05);
  const box = M.sdfMesh(sdf.box([0, 0, 0], [2, 1, 1]), { voxel: 0.13, mode: 'sharp' });
  closed(box, 'sharp box');
  near(box.volume(), 2, 0.02);
  const shape = sdf.smoothSubtract(0.1, sdf.smoothUnion(0.3, sdf.sphere([0, 0.8, 0], 0.7), sdf.box([0, 0, 0], [2, 0.5, 2], 0.1)), sdf.capsule([-2, 0, 0], [2, 0, 0], 0.2));
  const m = M.sdfMesh(shape, { voxel: 0.06, color: (x, y) => (y > 0.3 ? '#fff' : '#555') });
  closed(m, 'csg');
  assert.ok(m.verts().every((v) => v.col));
  // bounds that cut the shape cap it
  const cut = M.sdfMesh(sdf.sphere([0, 0, 0], 1), { bounds: [[-1.2, 0, -1.2], [1.2, 1.2, 1.2]], voxel: 0.1 });
  closed(cut, 'capped');
  assert.throws(() => M.sdfMesh((x, y, z) => x + y + z), /bounds/);
});

test('surface extractor stays manifold on noisy fields', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const n = new M.Noise(seed);
    const fn = M.sdf.displace(M.sdf.sphere([0, 0, 0], 1), (x, y, z) => 0.5 * n.noise3(x * 4, y * 4, z * 4), 0.5);
    closed(M.sdfMesh(fn, { voxel: 0.1 + seed * 0.004 }), `noisy ${seed}`);
  }
});
