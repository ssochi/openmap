// Skin modifier, curve objects (bezier / nurbs / curveMesh / extrudeShape) and the
// wireframe / arrayOnCurve / screw generators.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/modeler/index.js';

const closed = (m, label = '') => {
  const s = m.stats();
  assert.equal(s.boundary, 0, `${label} boundary edges`);
  assert.equal(s.nonManifold, 0, `${label} non-manifold edges`);
  assert.ok(m.volume() > 0, `${label} positive volume (${m.volume()})`);
  return s;
};
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);
const positions = (m) => m.verts().flatMap((v) => [v.p.x, v.p.y, v.p.z]);

// ------------------------------------------------------------------- skin

/** Adversarial random graph: random parents / directions, tiny edges, wild radii, cycles. */
function randomGraph(seed, cycles) {
  const r = M.rng(seed);
  const s = M.skeleton();
  const n = r.int(2, 30);
  s.node([0, 0, 0], r.range(0.05, 0.5));
  for (let i = 1; i < n; i++) {
    const par = r.int(0, i - 1);
    const p = s.nodes[par].p;
    const len = r.chance(0.2) ? r.range(0.001, 0.05) : r.range(0.05, 1.5);
    const d = [r.gauss(), r.gauss(), r.gauss()];
    const l = Math.hypot(...d) || 1;
    s.node([p[0] + (d[0] / l) * len, p[1] + (d[1] / l) * len, p[2] + (d[2] / l) * len], r.chance(0.2) ? r.range(0.005, 1) : r.range(0.05, 0.4));
    s.link(par, i);
  }
  if (cycles) for (let k = 0; k < 3; k++) { const a = r.int(0, n - 1), b = r.int(0, n - 1); if (a !== b) s.link(a, b); }
  return s;
}

/** Plausible random tree: tapering limbs, forks of 20..70 degrees, nested branches. */
function randomTree(seed) {
  const r = M.rng(seed);
  const s = M.skeleton();
  s.node([0, 0, 0], r.range(0.15, 0.4));
  const grow = (from, p, dir, rad, depth) => {
    const pts = [], radii = [];
    let q = p.slice(), d = dir.slice();
    for (let k = r.int(1, 4); k > 0; k--) {
      d = d.map((x) => x + r.range(-0.3, 0.3));
      const l = Math.hypot(...d);
      d = d.map((x) => x / l);
      q = q.map((x, i) => x + d[i] * rad * r.range(1.5, 5));
      pts.push(q.slice());
      rad *= r.range(0.7, 0.95);
      radii.push(rad);
    }
    const ids = s.branch(from, pts, radii);
    if (depth === 0) return;
    for (let c = r.int(1, 3); c > 0; c--) {
      const at = r.pick(ids), a = r.range(0, Math.PI * 2), tilt = r.range(0.35, 1.2);
      const nd = d.map((x, i) => x * Math.cos(tilt) + [Math.cos(a), 0, Math.sin(a)][i] * Math.sin(tilt));
      const l = Math.hypot(...nd);
      grow(at, s.nodes[at].p, nd.map((x) => x / l), s.nodes[at].r * r.range(0.4, 0.8), depth - 1);
    }
  };
  grow(0, [0, 0, 0], [0, 1, 0], s.nodes[0].r, 3);
  return s;
}

test('skin: single edge matches Blender (square frames, subdivided, capped)', () => {
  const s = M.skeleton();
  s.chain([[0, 0, 0], [0, 1, 0]], 0.2);
  const m = M.skin(s);
  const st = closed(m);
  assert.equal(st.verts, 16);
  assert.equal(st.faces, 14);
  near(m.volume(), 0.4 * 0.4 * 1, 1e-9);
  assert.ok(m.faces.every((f) => f.v.length === 4));
  const b = m.bounds();
  near(b.size.x, 0.4); near(b.size.z, 0.4); near(b.size.y, 1);
});

test('skin: branch joints are closed, manifold and (almost) all quads', () => {
  const s = M.skeleton();
  const trunk = s.chain([[0, 0, 0], [0, 0.8, 0], [0.1, 1.6, 0]], [0.3, 0.25, 0.2]);
  s.branch(trunk[1], [[0.6, 1.3, 0.1], [1.1, 1.6, 0.2]], [0.12, 0.08]);
  s.branch(trunk[2], [[-0.5, 2.2, 0], [-0.8, 2.7, -0.2]], [0.12, 0.07]);
  s.branch(trunk[2], [[0.3, 2.4, 0.3]], 0.1);
  for (let i = 0; i < 4; i++) s.branch(trunk[0], [[Math.cos(i * 1.6) * 0.6, -0.05, Math.sin(i * 1.6) * 0.6]], [0.15, 0.06]);
  const info = {};
  const m = M.skin(s, { info });
  closed(m);
  assert.equal(info.joints, 3);
  assert.equal(info.cappedEnds, 0, 'every limb joins its joint hull');
  const tris = m.faces.filter((f) => f.v.length === 3).length;
  assert.ok(tris <= 8, `few triangles at joints (${tris})`);
  assert.ok(m.faces.every((f) => f.v.length <= 4));
  const sub = M.skin(s, { subsurf: 2 });
  closed(sub);
  assert.ok(sub.faces.every((f) => f.v.length === 4), 'subsurf output is all quads');
  assert.ok(sub.faces.every((f) => f.smooth));
  assert.ok(sub.faces.every((f) => f.uv && f.uv.length === 4), 'uvs survive subsurf');
});

test('skin: sides, elliptical radii, open caps, cycles, isolated nodes', () => {
  const s = M.skeleton();
  const a = s.node([0, 0, 0], [0.3, 0.1]), b = s.node([1, 0, 0], [0.3, 0.1]);
  s.link(a, b);
  const m6 = M.skin(s, { sides: 6, subdivide: false });
  closed(m6);
  assert.equal(m6.stats().verts, 12);
  const open = M.skin(s, { caps: false, subdivide: false });
  assert.equal(open.stats().boundary, 8);
  const e = M.skin(s, { subdivide: false }).bounds().size;
  near(e.x, 1); near(Math.max(e.y, e.z), 0.6); near(Math.min(e.y, e.z), 0.2);

  const ring = M.skeleton();
  const ids = Array.from({ length: 8 }, (_, i) => ring.node([Math.cos(i * Math.PI / 4), 0, Math.sin(i * Math.PI / 4)], 0.1));
  ids.forEach((id, i) => ring.link(id, ids[(i + 1) % 8]));
  closed(M.skin(ring), 'pure cycle');
  ring.branch(ids[0], [[1.5, 0.5, 0]], 0.08);
  closed(M.skin(ring), 'cycle with a joint');

  const lone = M.skeleton();
  lone.node([0, 1, 0], 0.25);
  const box = M.skin(lone);
  closed(box);
  near(box.volume(), 0.5 ** 3, 1e-9);
});

test('skin: degenerate input (zero-length edges, duplicates, hairpins, huge radius ratios)', () => {
  const s = M.skeleton();
  const a = s.node([0, 0, 0], 0.2), b = s.node([0, 0, 0], 0.2), c = s.node([0, 1, 0], 0.2);
  s.link(a, b).link(b, c).link(c, b).link(a, a);
  closed(M.skin(s), 'zero-length + duplicate + self loop');
  const hp = M.skeleton();
  hp.chain([[0, 0, 0], [0, 1, 0], [0.05, 0.1, 0], [0.1, 1, 0]], 0.08);
  closed(M.skin(hp), 'hairpin');
  const fat = M.skeleton();
  const hub = fat.node([0, 0, 0], 1);
  for (const d of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-0.3, -1, 0.2]]) fat.branch(hub, [d.map((x) => x * 0.3)], 0.005);
  closed(M.skin(fat), 'thin twigs inside a fat node');
});

test('skin: deterministic', () => {
  const a = M.skin(randomTree(7), { subsurf: 1 });
  const b = M.skin(randomTree(7), { subsurf: 1 });
  assert.deepEqual(positions(a), positions(b));
});

test('skin: robustness sweep over random skeletons (closed, manifold, positive volume)', () => {
  for (let seed = 1; seed <= 120; seed++) {
    for (const cycles of [false, true]) closed(M.skin(randomGraph(seed, cycles)), `graph ${seed}/${cycles}`);
  }
  let ends = 0, capped = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const info = {};
    closed(M.skin(randomTree(seed), { info }), `tree ${seed}`);
    capped += info.cappedEnds;
    ends += info.ends;
  }
  // Limbs that cannot join their joint hull (very short / narrow forks, twigs shorter than the
  // joint) fall back to capped, overlapping tubes. Guard against regressions.
  assert.ok(ends > 500 && capped / ends < 0.35, `capped ${capped} of ${ends}`);
});

test('skeleton: branch radii and junction override', () => {
  const s = M.skeleton();
  const a = s.node([0, 0, 0], 0.3);
  const ids = s.branch(a, [[1, 0, 0], [2, 0, 0]], [0.1, 0.08, 0.05]);
  assert.deepEqual(ids, [1, 2]);
  assert.equal(s.nodes[1].r, 0.08);
  assert.deepEqual(s.edges[0], [0, 1, 0.1, null]);
  const t = s.branch(a, [[0, 1, 0], [0, 2, 0]], (u) => 0.2 * (1 - u));
  near(s.nodes[t[1]].r, 0);
  assert.equal(s.chain([[0, 0, 0], [1, 1, 1], [2, 2, 2]], [0.3, 0.2, 0.1]).length, 3);
});

// ----------------------------------------------------------------- curves

test('bezier: auto handles interpolate the points, sample counts follow Blender', () => {
  const pts = [[0, 0, 0], [1, 0.5, 0], [2, 0, 0.5], [3, 1, 0]];
  const c = M.bezier(pts, { resolution: 12 });
  assert.equal(c.length, 3 * 12 + 1);
  pts.forEach((p, i) => assert.ok(c[i * 12].distanceTo(M.vec3(p)) < 1e-12));
  assert.equal(M.bezier(pts, { resolution: 12, closed: true }).length, 48);
  // two vector points: straight segment, a single sample
  const v = M.bezier([{ p: [0, 0, 0], type: 'vector' }, { p: [1, 1, 0], type: 'vector' }], { resolution: 8 });
  assert.equal(v.length, 2);
  // explicit handles
  const h = M.bezier([{ p: [0, 0, 0], right: [0, 1, 0] }, { p: [1, 0, 0], left: [1, 1, 0] }], { resolution: 4 });
  near(h[2].y, 0.75);
  // per-point radius / tilt
  const r = M.bezier([{ p: [0, 0, 0], radius: 1, tilt: 0 }, { p: [1, 0, 0], radius: 0, tilt: 1 }], { resolution: 4 });
  near(r[2].radius, 0.5); near(r[2].tilt, 0.5);
});

test('nurbs: endpoint clamps, weights pull, cyclic closes', () => {
  const pts = [[0, 0, 0], [1, 1, 0], [2, -0.5, 0.5], [3, 0.5, 1], [4, 0, 0]];
  const open = M.nurbs(pts, { order: 4, resolution: 12 });
  assert.equal(open.length, 12 * 2 + 1);
  assert.ok(open[0].distanceTo(M.vec3(pts[0])) > 0.1, 'uniform knots do not reach the end point');
  const clamped = M.nurbs(pts, { order: 4, resolution: 12, endpoint: true });
  assert.ok(clamped[0].distanceTo(M.vec3(pts[0])) < 1e-9);
  assert.ok(clamped[clamped.length - 1].distanceTo(M.vec3(pts[4])) < 1e-9);
  const heavy = M.nurbs(pts, { order: 4, resolution: 12, endpoint: true, weights: [1, 10, 1, 1, 1] });
  const dist = (curve) => Math.min(...curve.map((p) => p.distanceTo(M.vec3(pts[1]))));
  assert.ok(dist(heavy) < dist(clamped));
  assert.equal(M.nurbs(pts, { order: 4, resolution: 12, closed: true }).length, 60);
});

test('polyline helpers: length, resample, pointAt, tangentAt, offsetCurve2D', () => {
  const line = [[0, 0, 0], [3, 0, 0], [3, 4, 0]];
  near(M.curveLength(line), 7);
  near(M.curveLength(line, true), 12);
  const rs = M.resample(line, 8);
  assert.equal(rs.length, 8);
  rs.slice(1).forEach((p, i) => near(p.distanceTo(rs[i]) > 0 ? 1 : 0, 1));
  near(M.curveLength(rs), 7, 0.6);
  assert.equal(M.resample(line, { spacing: 0.5 }).length, 15);
  const mid = M.pointAt(line, 0.5);
  near(mid.x, 3); near(mid.y, 0.5);
  const t = M.tangentAt(line, 0.25);
  near(t.x, 1, 1e-6);
  const sq = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const grown = M.offsetCurve2D(sq, 0.1);
  near(grown[0][0], -0.1); near(grown[0][1], -0.1); near(grown[2][0], 1.1);
});

test('curveMesh: bevel + taper + tilt, fill modes, closed paths, poles', () => {
  const path = M.bezier([[0, 0, 0], [0.5, 1, 0], [1.5, 1.2, 0.3]], { resolution: 8 });
  const tube = M.curveMesh(path, { radius: 0.1, sides: 8 });
  closed(tube, 'tube');
  const horn = M.curveMesh(path, { radius: 0.2, taper: (t) => 1 - t, tilt: 2 });
  closed(horn, 'horn with a pole');
  const tapered = M.curveMesh(path, { profile: [[1, 0], [0, 1], [-1, 0], [0, -1]], radius: 0.2, taper: [[0, 1], [0.5, 0.3], [1, 1]] });
  closed(tapered, 'taper points');
  const half = M.curveMesh(path, { radius: 0.2, fill: 'half', sides: 8 });
  assert.ok(half.stats().boundary > 0);
  const none = M.curveMesh(path, { radius: 0.2, fill: 'none' });
  assert.equal(none.stats().boundary, 16);
  const loop = M.curveMesh(M.bezier([[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]], { closed: true, resolution: 6 }), { radius: 0.1, closed: true });
  const ls = loop.stats();
  assert.equal(ls.boundary, 0);
  assert.equal(ls.nonManifold, 0);
  assert.ok(tube.faces.every((f) => f.uv));
});

test('extrudeShape: shape with a hole is closed and has the right volume', () => {
  const sq = (s, cx = 0, cy = 0) => [[cx - s, cy - s], [cx + s, cy - s], [cx + s, cy + s], [cx - s, cy + s]];
  const plate = M.extrudeShape([sq(1), sq(0.4).reverse()], { depth: 0.2 });
  closed(plate);
  near(plate.volume(), (4 - 0.64) * 0.2, 1e-9);
  const b = plate.bounds();
  near(b.min.z, -0.1); near(b.max.z, 0.1);
  const bev = M.extrudeShape([sq(1), sq(0.4)], { depth: 0.2, bevel: 0.05, bevelSegments: 3 });
  closed(bev, 'bevelled');
  assert.ok(bev.volume() < plate.volume());
  near(bev.bounds().size.x, 2);
});

// ------------------------------------------------------------- generators

test('wireframe: closed struts (cube matches Blender counts), boundary rims', () => {
  const cube = M.box({ size: 2 }).wireframe({ thickness: 0.2 });
  const st = closed(cube);
  assert.equal(st.verts, 40);
  assert.equal(st.faces, 48);
  const grid = M.plane({ size: 2, segments: 3 }).wireframe({ thickness: 0.1 });
  closed(grid, 'grid with boundary');
  assert.ok(M.plane({ size: 2, segments: 3 }).wireframe({ thickness: 0.1, boundary: false }).stats().boundary > 0);
  const keep = M.box({ size: 2 }).wireframe({ thickness: 0.1, replace: false });
  assert.equal(keep.faces.length, 48 + 6);
});

test('arrayOnCurve: fits copies along the path and bends them', () => {
  const path = M.bezier([[0, 0, 0], [2, 0, 1], [4, 0, 0]], { resolution: 16 });
  const L = M.curveLength(path);
  const seg = M.box({ size: [0.5, 0.2, 0.2], segments: [4, 1, 1] }).translate(0.25, 0.1, 0);
  const fence = seg.clone().arrayOnCurve(path);
  const count = Math.floor(L / 0.5);
  assert.equal(fence.faces.length, seg.faces.length * count);
  closed(fence, 'bent copies');
  // every vertex stays within the profile distance of the path
  for (const v of fence.verts()) {
    const d = Math.min(...path.map((p) => p.distanceTo(v.p)));
    assert.ok(d < 0.35, `vertex ${d} away from path`);
  }
  const stretched = seg.clone().arrayOnCurve(path, { stretch: true });
  const last = Math.max(...stretched.verts().map((v) => v.p.x));
  near(last, 4, 0.06); // end tangent is slanted, so the box corner pokes out slightly
  const chain = M.torus({ radius: 0.1, tube: 0.02 }).arrayOnCurve(path, { deform: false, count: 10, alternate: Math.PI / 2 });
  assert.equal(chain.faces.length, M.torus({ radius: 0.1, tube: 0.02 }).faces.length * 10);
});

test('screw: arbitrary axis, closed profile springs, poles', () => {
  const ring = Array.from({ length: 8 }, (_, i) => [0.4 + 0.05 * Math.cos(i * Math.PI / 4), 0.05 * Math.sin(i * Math.PI / 4), 0]);
  const spring = M.screw(ring, { closedProfile: true, steps: 16, offset: 0.3, iterations: 3 });
  closed(spring, 'spring');
  const torus = M.screw(ring, { closedProfile: true, steps: 16 });
  const ts = closed(torus, 'torus');
  assert.equal(ts.verts, 8 * 16);
  const bowl = M.screw([[0, 0, 0], [0, 0, 0.5], [0, 0.4, 0.6]], { axis: 'y', steps: 12 });
  assert.equal(bowl.stats().nonManifold, 0);
  const sideways = M.screw([[0, 0.3, 0], [1, 0.3, 0]], { axis: 'x', steps: 12, closedProfile: false });
  near(sideways.bounds().size.x, 1);
  near(sideways.bounds().size.y, 0.6, 1e-6);
});
