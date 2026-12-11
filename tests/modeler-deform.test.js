import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import * as M from '../src/modeler/index.js';
import { Lattice, MeshBVH, curvePath, falloff, keyWeights, meshBVH, trackQuat } from '../src/modeler/ops/deform.js';

const near = (a, b, eps = 1e-6, msg = '') => assert.ok(Math.abs(a - b) < eps, `${msg} expected ${b}, got ${a}`);
const positions = (m) => m.verts().map((v) => v.p.clone());
const maxMove = (a, b) => Math.max(...a.map((p, i) => p.distanceTo(b[i])));
const sameTopology = (a, b) => {
  const s = a.stats(), t = b.stats();
  assert.equal(s.verts, t.verts);
  assert.equal(s.faces, t.faces);
  assert.equal(s.edges, t.edges);
};
const column = () => M.box({ size: [0.5, 2, 0.5], segments: [1, 8, 1] });

test('simpleDeform: twist keeps the origin slice, limits clamp, deformers keep topology', () => {
  const m = column();
  const before = m.clone();
  m.simpleDeform({ mode: 'twist', angle: Math.PI / 2, axis: 'y' });
  sameTopology(m, before);
  // y = 0 is untouched, the top turns by +45 degrees (angle spans the whole height)
  for (const v of m.verts()) {
    if (Math.abs(v.p.y) < 1e-9) near(Math.hypot(v.p.x, v.p.z), Math.hypot(0.25, 0.25));
    if (Math.abs(v.p.y - 1) < 1e-9) near(Math.min(Math.abs(v.p.x), Math.abs(v.p.z)), 0, 1e-9, 'top corner rotated onto an axis');
  }
  // limits [0.5, 1]: the lower half stays put
  const l = column().simpleDeform({ mode: 'twist', angle: 1, axis: 'y', limits: [0.5, 1] });
  for (const [i, v] of l.verts().entries()) if (v.p.y < 0) assert.ok(v.p.distanceTo(column().verts()[i].p) < 1e-9);
});

test('simpleDeform: bend, taper, stretch, lock and group weights', () => {
  const bar = () => M.box({ size: [2, 0.2, 0.2], segments: [10, 1, 1] }).translate(1, 0, 0);
  // bend around z by 90 degrees: the far end ends up pointing along y
  const b = bar().simpleDeform({ mode: 'bend', angle: Math.PI / 2, axis: 'z' });
  const tip = b.verts().reduce((a, v) => (v.p.y > a.p.y ? v : a));
  assert.ok(tip.p.y > 1, 'bent bar rises');
  // taper: cross-section grows with the deform axis
  const t = column().simpleDeform({ mode: 'taper', factor: 1, axis: 'y' });
  const top = t.verts().filter((v) => v.p.y > 0.99)[0];
  near(Math.abs(top.p.x), 0.25 * 1.5);
  // stretch: like Blender the factor is spread over the limit range (here 2 units): 2 * (1 + 0.5 / 2)
  const s = column().stretch(0.5, 'y');
  near(s.bounds().size.y, 2.5);
  // lock x: the twist ignores x (Blender: Lock X), so the result differs from a plain twist
  const lk = column().simpleDeform({ mode: 'twist', angle: 1, axis: 'y', lock: 'x' });
  const tw = column().simpleDeform({ mode: 'twist', angle: 1, axis: 'y' });
  assert.ok(maxMove(positions(lk), positions(tw)) > 0.01);
  // vertex group: weight 0 below y = 0
  const g = column().weight('top', (p) => (p.y > 0 ? 1 : 0)).simpleDeform({ mode: 'twist', angle: 2, axis: 'y', group: 'top' });
  g.verts().forEach((v, i) => { if (v.p.y < 0) assert.ok(v.p.distanceTo(column().verts()[i].p) < 1e-12); });
  // function weights work too, and masked() composes
  const f = column().masked((p) => (p.y > 0 ? 1 : 0), (m) => m.simpleDeform({ mode: 'twist', angle: 2, axis: 'y' }));
  assert.ok(maxMove(positions(f), positions(column())) > 0.1);
});

test('lattice: identity cage is a no-op, moved points deform smoothly', () => {
  const m = M.icoSphere({ radius: 1, subdivisions: 2 });
  const before = positions(m);
  m.lattice({ resolution: [3, 3, 3] });
  assert.ok(maxMove(positions(m), before) < 1e-9, 'identity lattice');
  for (const interpolation of ['bspline', 'linear', 'catmull', 'cardinal']) {
    const d = M.icoSphere({ radius: 1, subdivisions: 2 }).lattice({
      resolution: [3, 3, 3], interpolation,
      deform: (p, [u, v, w], uvw) => { if (v === 2) p.y += 0.5; assert.equal(uvw.length, 3); },
    });
    assert.ok(d.bounds().max.y > 1.2, `${interpolation}: top raised`);
    near(d.bounds().min.y, -1, 0.05, `${interpolation}: bottom stays`);
  }
  // B-spline weights are a partition of unity
  for (const t of [0, 0.3, 0.9]) near(keyWeights(t, 'bspline').reduce((a, b) => a + b), 1, 1e-6);
  // reusable Lattice object
  const lat = new Lattice({ resolution: [2, 2, 2], min: [-1, -1, -1], max: [1, 1, 1], interpolation: 'linear' });
  lat.point(1, 1, 1).add(new Vector3(0.5, 0.5, 0.5));
  const p = lat.deform(new Vector3(1, 1, 1));
  near(p.x, 1.5);
});

test('curveDeform: straight path is identity, bent path follows it', () => {
  const bar = () => M.box({ size: [2, 0.2, 0.2], segments: [8, 1, 1] }).translate(1, 0, 0);
  const straight = bar().curveDeform([[0, 0, 0], [1, 0, 0], [3, 0, 0]], { axis: 'x' });
  assert.ok(maxMove(positions(straight), positions(bar())) < 1e-9, 'straight +x path');
  const arc = M.spline([[0, 0, 0], [1, 0, 0.3], [2, 0, 1.2], [2.5, 0, 2.2]], 24);
  const m = bar().curveDeform(arc, { axis: 'x' });
  sameTopology(m, bar());
  // the centre line lies on the path
  const bvh = meshBVH(M.sweep(arc, { radius: 0.001, sides: 4, caps: false }));
  for (const v of m.verts()) assert.ok(bvh.closestPoint(v.p).distance < 0.16);
  // stretch fits the mesh to the whole path, radius scales the cross-section
  const s = bar().curveDeform(arc, { axis: 'x', stretch: true, radius: 2 });
  assert.ok(s.verts().some((v) => v.p.distanceTo(new Vector3(2.5, 0, 2.2)) < 0.3));
  // frames: minimum twist path data
  const cp = curvePath(arc);
  assert.equal(cp.quats.length, arc.length);
  near(cp.length, cp.accum[cp.accum.length - 1]);
  // Blender's vec_to_quat for a +x tangent
  const q = trackQuat(new Vector3(1, 0, 0), 5, 1);
  near(q.length(), 1);
});

test('meshBVH: closest point and raycast agree with brute force', () => {
  const target = M.icoSphere({ radius: 1, subdivisions: 3, smooth: false }).displace({ noise: 'fbm', scale: 2, strength: 0.2, seed: 2 });
  const bvh = new MeshBVH(target);
  const r = M.rng(5);
  const tris = [];
  for (let t = 0; t < bvh.count; t++) tris.push(t);
  for (let k = 0; k < 40; k++) {
    const p = new Vector3(r.range(-2, 2), r.range(-2, 2), r.range(-2, 2));
    const h = bvh.closestPoint(p);
    // brute force over the triangles' vertices is an upper bound, the hit must be on a triangle
    const best = Math.min(...target.verts().map((v) => v.p.distanceTo(p)));
    assert.ok(h.distance <= best + 1e-9);
    const sum = h.bary[0] + h.bary[1] + h.bary[2];
    near(sum, 1, 1e-9);
    const recon = new Vector3();
    h.verts.forEach((v, i) => recon.addScaledVector(v.p, h.bary[i]));
    assert.ok(recon.distanceTo(h.point) < 1e-9);
  }
  const hit = bvh.raycast(new Vector3(0, 5, 0), new Vector3(0, -1, 0));
  assert.ok(hit && hit.point.y > 0.6 && hit.point.y < 1.4);
  assert.equal(bvh.intersects(new Vector3(0, 5, 0), new Vector3(0, 1, 0)), false);
  assert.equal(bvh.raycast(new Vector3(0, 5, 0), new Vector3(0, -1, 0), { maxDist: 1 }), null);
  assert.ok(bvh.nearestVertex(new Vector3(0, 3, 0)).vert);
});

test('shrinkwrap: nearest, project, offset and keepAbove', () => {
  const target = M.icoSphere({ radius: 1, subdivisions: 3 });
  const s = M.icoSphere({ radius: 2, subdivisions: 2 }).shrinkwrap(target);
  for (const v of s.verts()) assert.ok(v.p.length() < 1.0001 && v.p.length() > 0.98);
  const o = M.icoSphere({ radius: 2, subdivisions: 2 }).shrinkwrap(target, { offset: 0.1 });
  for (const v of o.verts()) assert.ok(v.p.length() > 1.07);
  // cloth dropped straight down onto a box
  const cloth = M.plane({ size: 1, segments: 6 }).translate(0, 3, 0);
  cloth.shrinkwrap(M.box({ size: 2 }), { mode: 'project', axis: '-y', offset: 0.01 });
  for (const v of cloth.verts()) near(v.p.y, 1.01, 1e-6);
  // keepAbove: points inside stay outside after wrapping
  const inside = M.icoSphere({ radius: 0.5, subdivisions: 1 }).shrinkwrap(target, { keepAbove: true, offset: 0.05 });
  for (const v of inside.verts()) assert.ok(v.p.length() > 0.98);
  // 10k verts onto 10k triangles stays fast
  const big = M.plane({ size: 3, segments: 99 }).translate(0, 2, 0);
  const tgt = M.icoSphere({ radius: 1, subdivisions: 5 });
  const t0 = performance.now();
  big.shrinkwrap(tgt);
  assert.ok(performance.now() - t0 < 5000, 'shrinkwrap 10k x 20k should be fast');
});

test('laplacianSmooth and relax smooth without collapsing', () => {
  const blob = () => M.icoSphere({ radius: 1, subdivisions: 3 }).displace({ noise: 'fbm', scale: 2, strength: 0.3, seed: 1 });
  const rough = (m) => {
    // mean deviation from the neighbour average
    const verts = m.verts();
    const sum = verts.map(() => new Vector3()), n = verts.map(() => 0);
    for (const e of m.edges().values()) { sum[e.a.i].add(e.b.p); n[e.a.i]++; sum[e.b.i].add(e.a.p); n[e.b.i]++; }
    return verts.reduce((a, v, i) => a + v.p.distanceTo(sum[i].multiplyScalar(1 / n[i])), 0) / verts.length;
  };
  const a = blob();
  const vol = a.volume();
  const s = blob().laplacianSmooth({ iterations: 3, lambda: 2 });
  assert.ok(rough(s) < rough(a) * 0.7, 'smoother');
  near(s.volume(), vol, vol * 0.01, 'volume preserved');
  const u = blob().laplacianSmooth({ iterations: 2, lambda: 1, weights: 'uniform', preserveVolume: false });
  assert.ok(rough(u) < rough(a));
  // relax evens out a jittered grid without moving it off its plane
  const g = M.plane({ size: 2, segments: 8 }).warp((p, v, i) => { p.x += 0.04 * Math.sin(i * 1.7); p.z += 0.04 * Math.cos(i * 2.3); });
  const before = rough(g);
  g.relax({ iterations: 10 });
  assert.ok(rough(g) < before);
  for (const v of g.verts()) near(v.p.y, 0, 1e-9);
});

test('wave lifts along up, travels with time', () => {
  const g = () => M.plane({ size: 6, segments: 30 });
  const a = g().wave({ height: 0.5, time: 0 });
  const b = g().wave({ height: 0.5, time: 4 });
  assert.ok(a.bounds().max.y > 0.2);
  assert.ok(maxMove(positions(a), positions(b)) > 0.1);
  const x = g().wave({ axis: 'x', cyclic: false, width: 1, narrowness: 1 });
  // straight waves: constant along z
  for (const v of x.verts()) {
    const twin = x.verts().find((w) => Math.abs(w.p.x - v.p.x) < 1e-9 && Math.abs(w.p.z) < 1e-9);
    near(v.p.y, twin.p.y, 1e-9);
  }
});

test('edit transforms: shear, toSphere, shrinkFatten, pushPull, flatten, snap, randomize', () => {
  const sh = M.box({ size: 2 }).shear(0.5, 'y', 'x');
  for (const v of sh.verts()) near(v.p.x, Math.sign(v.p.x - 0.5 * v.p.y) + 0.5 * v.p.y, 1e-9);
  const ts = M.box({ size: 2, segments: 3 }).toSphere(1);
  const r = ts.verts().map((v) => v.p.length());
  near(Math.max(...r) - Math.min(...r), 0, 1e-9);
  const sf = M.box({ size: 2 }).shrinkFatten(0.5, { even: true });
  near(sf.bounds().size.x, 3, 1e-9);
  const pp = M.box({ size: 2 }).pushPull(0.1);
  near(pp.verts()[0].p.length(), Math.sqrt(3) - 0.1);
  const fl = M.box({ size: 2, segments: 2 }).select((f) => f.center().y > 0).flatten('y');
  for (const v of fl.selectedVerts()) near(v.p.y, fl.selectedVerts().reduce((a, w) => a + w.p.y, 0) / fl.selectedVerts().length);
  const sn = M.icoSphere({ radius: 1 }).snapToGrid(0.25);
  for (const v of sn.verts()) near(v.p.x / 0.25, Math.round(v.p.x / 0.25), 1e-9);
  const ra = M.box({ size: 2, segments: 2 }).randomize(0.1, { seed: 3 });
  const rb = M.box({ size: 2, segments: 2 }).randomize(0.1, { seed: 3 });
  assert.deepEqual(positions(ra).map((p) => p.toArray()), positions(rb).map((p) => p.toArray()), 'deterministic');
  assert.ok(maxMove(positions(ra), positions(M.box({ size: 2, segments: 2 }))) <= 0.1 + 1e-9);
});

test('proportional editing blends moves into the neighbourhood', () => {
  const grid = () => M.plane({ size: 4, segments: 16 }).select((f) => f.center().length() < 0.2);
  const m = grid().proportional({ radius: 1.5, falloff: 'smooth' }, { translate: [0, 1, 0] });
  for (const v of m.verts()) {
    const d = Math.hypot(v.p.x, v.p.z);
    if (d > 1.9) near(v.p.y, 0, 1e-12);
  }
  assert.ok(m.verts().some((v) => v.p.y > 0.2 && v.p.y < 0.8), 'soft falloff');
  // callback form gives the same result for a translation
  const c = grid().proportional({ radius: 1.5, falloff: 'smooth' }, (s) => s.moveSel([0, 1, 0]));
  assert.ok(maxMove(positions(c), positions(m)) < 1e-9);
  // soft brush around a centre, connected distances, every falloff curve is 1 at d = 1 and 0 at 0
  const h = M.plane({ size: 4, segments: 8 }).proportional({ center: [0, 0, 0], radius: 2, falloff: 'sphere' }, { translate: [0, 2, 0] });
  near(h.bounds().max.y, 2);
  grid().proportional({ radius: 1, connected: true }, { scale: 1.5 });
  for (const k of ['smooth', 'sphere', 'root', 'linear', 'sharp', 'constant', 'inverseSquare']) {
    near(falloff(k)(1), 1, 1e-9, k);
    if (k !== 'constant') near(falloff(k)(0), 0, 1e-9, k);
  }
});

test('weightedNormals, transferColors / transferNormals, vertexColorFromAO', () => {
  const cyl = M.cylinder({ radius: 1, height: 0.4, segments: 16 }).shadeSmooth().weightedNormals({ mode: 'area', keepSharp: false });
  // the big caps dominate: rim normals point (nearly) straight up / down
  for (const v of cyl.verts()) assert.ok(Math.abs(v.n.y) > 0.9);
  const sharp = M.box({ size: 1 }).weightedNormals({ keepSharp: true });
  assert.ok(sharp.verts().every((v) => v.n === null), 'flat-shaded box keeps no custom normals');

  const src = M.plane({ size: 2, segments: 4 }).colorBy((p) => (p.x > 0 ? '#ff0000' : '#0000ff'));
  const dst = M.plane({ size: 2, segments: 9 }).translate(0, 0.1, 0).transferColors(src, { mode: 'nearest' });
  for (const v of dst.verts()) if (Math.abs(v.p.x) > 0.6) assert.equal(v.col.r > 0.5, v.p.x > 0);
  const interp = M.plane({ size: 2, segments: 9 }).transferColors(src);
  assert.ok(interp.verts().some((v) => v.col.r > 0.1 && v.col.r < 0.9));
  const bumpy = M.icoSphere({ radius: 1, subdivisions: 2 }).displace({ strength: 0.3, seed: 2 }).transferNormals(M.icoSphere({ radius: 1, subdivisions: 3 }));
  for (const v of bumpy.verts()) assert.ok(v.n.dot(v.p.clone().normalize()) > 0.95);

  // AO: the inside of a cup is darker than its outside, deterministic for a seed
  const cup = () => M.cylinder({ radius: 1, height: 1.5, segments: 16, rings: 3 }).select((f) => f.normal().y > 0.9).deleteSel().solidify(0.1);
  const a = cup().vertexColorFromAO({ samples: 24, distance: 1.5, seed: 4 });
  const b = cup().vertexColorFromAO({ samples: 24, distance: 1.5, seed: 4 });
  assert.deepEqual(a.verts().map((v) => v.col.r), b.verts().map((v) => v.col.r));
  const verts = a.verts();
  const inner = verts.filter((v) => Math.hypot(v.p.x, v.p.z) < 0.95 && v.p.y < 0);
  const outer = verts.filter((v) => Math.hypot(v.p.x, v.p.z) > 0.99 && v.p.y > 0);
  const mean = (l) => l.reduce((s, v) => s + v.col.r, 0) / l.length;
  assert.ok(mean(inner) < mean(outer) - 0.1, `inner ${mean(inner)} outer ${mean(outer)}`);
});
