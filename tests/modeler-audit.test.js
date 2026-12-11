// Tests for the Blender-parity audit options (see docs/modeler-audit.md). The exact Blender
// comparisons live in tools/parity/cases/audit.mjs (needs bpy); these tests pin the behaviour
// without Blender: topology, orientation, attributes and the new options.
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
const near = (a, b, eps = 1e-6, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} expected ${b}, got ${a}`);

test('primitives: Blender layout options and aliases', () => {
  // blender: true puts the first vertex at north (-Z) like Blender's circle / cylinder / UV sphere.
  const c = M.circle({ segments: 6, blender: true });
  near(c.faces[0].v[0].p.z, -1);
  near(M.circle({ segments: 6 }).faces[0].v[0].p.x, 1);
  const cyl = M.cylinder({ vertices: 7, depth: 3, endFill: 'TRIFAN', blender: true });
  assert.equal(closed(cyl, 'trifan cylinder').verts, 16);
  near(cyl.bounds().size.y, 3);
  // Cone with a top radius (Blender radius2) is a frustum; radius1/radius2 are accepted.
  const fr = M.cone({ radius: 1, radiusTop: 0.5, segments: 8 });
  assert.equal(closed(fr, 'frustum').verts, 16);
  assert.equal(M.cone({ radius1: 1, radius2: 0.5, segments: 8 }).stats().verts, 16);
  // Pole-aligned icosphere with Blender's geodesic subdivision.
  const ico = M.icoSphere({ subdivisions: 2, blender: true });
  assert.equal(closed(ico, 'ico blender').verts, 162);
  assert.ok(ico.verts().some((v) => Math.abs(v.p.y - 1) < 1e-9));
  for (const v of ico.verts()) near(v.p.length(), 1, 1e-9);
  // Torus aliases and exterior / interior radii.
  const t = M.torus({ majorSegments: 10, minorSegments: 4, exteriorRadius: 2, interiorRadius: 1 });
  closed(t, 'torus');
  near(t.bounds().size.x, 4, 1e-9);
  near(t.bounds().size.y, 1, 1e-9);
  assert.ok(t.faces.every((f) => f.uv), 'torus has UVs');
  // Tube (pipe).
  const tube = M.tube({ outerRadius: 1, innerRadius: 0.6, height: 2, segments: 12 });
  closed(tube, 'tube');
  assert.ok(tube.volume() < Math.PI * 2 && tube.volume() > Math.PI * 2 * (1 - 0.36) * 0.9);
  // Cylinder caps now carry planar UVs.
  assert.ok(M.cylinder().faces.every((f) => f.uv));
});

test('extrude: along normals, even thickness, UVs and edge marks', () => {
  const dome = M.uvSphere({ segments: 8, rings: 6 }).select((f) => f.center().y > 0.3);
  const plain = dome.clone().extrude({ distance: 0.2, alongNormals: true });
  const even = dome.clone().extrude({ distance: 0.2, even: true });
  closed(plain, 'extruded dome');
  // Even thickness pushes the rim corners further (shell factor >= 1).
  assert.ok(even.bounds().max.y >= plain.bounds().max.y - 1e-9);
  assert.ok(even.volume() > plain.volume());
  // Side walls take the UVs of the edge they grow from.
  const box = M.box({ size: 1 }).select({ normal: [0, 1, 0] }).extrude(0.5);
  const sides = box.faces.filter((f) => f.hasTag('sides'));
  assert.equal(sides.length, 4);
  assert.ok(sides.every((f) => f.uv && f.uv.length === 4));
  // Marks inside the region move with the cap; copyMarks copies the outline marks (Blender).
  const g = M.grid({ size: 2, segments: 2 }).markEdges({ crease: 1 }, 'all');
  const e1 = g.clone().extrude(0.3);
  const e2 = g.clone().extrude({ distance: 0.3, copyMarks: true });
  const count = (m) => m.edgeList().filter((e) => e.data?.crease).length;
  assert.equal(count(e1), 12); // 4 inner edges moved up + 8 outline edges kept at the bottom
  assert.equal(count(e2), 20); // + the 8 outline edges copied to the cap
});

test('inset: even, outset, boundary, depth and UV interpolation', () => {
  const top = () => M.box({ size: 2 }).select({ normal: [0, 1, 0] });
  const even = top().inset({ thickness: 0.3 });
  const noEven = top().inset({ thickness: 0.3, even: false });
  const inner = (m) => m.selected()[0].v.map((v) => v.p);
  near(Math.max(...inner(even).map((p) => p.x)), 0.7, 1e-9);
  near(Math.max(...inner(noEven).map((p) => p.x)), 1 - 0.3 / Math.SQRT2, 1e-9);
  // The inner face's UVs are interpolated (the top face spans 0..1).
  const uv = even.selected()[0].uv;
  for (const [u, v] of uv) assert.ok(u > 0.1 && u < 0.9 && v > 0.1 && v < 0.9, `uv ${u},${v}`);
  // Outset grows the ring into the neighbours: the top face keeps its size.
  const out = top().inset({ thickness: 0.3, outset: true });
  closed(out, 'outset');
  near(Math.max(...inner(out).map((p) => p.x)), 1, 1e-9);
  assert.equal(out.faces.length, 10);
  // boundary: false keeps the open edges of a grid in place.
  const g = M.grid({ size: 3, segments: 3 }).select((f) => f.center().x < 0.4).inset({ thickness: 0.2, boundary: false });
  near(g.bounds().size.x, 3, 1e-9);
  assert.equal(g.stats().boundary, 14); // the two outline edges next to the ring are split
  // depth moves the inner faces along their normals.
  near(top().inset({ thickness: 0.2, depth: 0.25 }).bounds().max.y, 1.25, 1e-9);
});

test('poke centres, triangulate methods, weld modes', () => {
  const quad = M.ngon([[0, 0, 0], [2, 0, 0], [2, 0, -1], [0, 0, -3]]);
  const mean = quad.clone().poke({ center: 'mean' }), bounds = quad.clone().poke({ center: 'bounds' });
  const apex = (m) => m.faces[0].v[2].p;
  near(apex(mean).x, 1); near(apex(mean).z, -1);
  near(apex(bounds).z, -1.5);
  near(quad.clone().poke({ offset: 1, relative: true }).bounds().max.y > 0 ? 1 : 0, 1);
  // Quad methods pick the diagonal; the beauty test prefers the well-shaped split.
  const kite = M.ngon([[0, 0, 0], [1, 0, -0.1], [2, 0, 0], [1, 0, -3]]);
  const diag = (m) => m.faces.map((f) => f.v.length).join();
  assert.equal(diag(kite.clone().triangulate({ quad: 'fixed' })), '3,3');
  const fixed = kite.clone().triangulate({ quad: 'fixed' }).faces[0].v.map((v) => v.p.x).join();
  const alt = kite.clone().triangulate({ quad: 'alternate' }).faces[0].v.map((v) => v.p.x).join();
  assert.notEqual(fixed, alt);
  // n-gon beauty: same triangle count, all valid.
  const ngon = M.circle({ segments: 9 }).triangulate({ ngon: 'beauty' });
  assert.equal(ngon.faces.length, 7);
  near(ngon.faces.reduce((s, f) => s + f.area(), 0), M.circle({ segments: 9 }).faces[0].area(), 1e-9);
  // minVertices / sel.
  assert.equal(M.cylinder({ segments: 7 }).triangulate({ minVertices: 5 }).faces.length, 7 + 10);
  const sel = M.box().select({ normal: [0, 1, 0] }).triangulate({ sel: true });
  assert.equal(sel.faces.length, 7);
  // Weld removes faces that became duplicates; keep: 'mean' averages like the Weld modifier.
  const two = M.box({ size: 2 }).join(M.box({ size: 2 }).translate(0.01, 0, 0));
  const w = two.clone().weld(0.05);
  closed(w, 'welded twins');
  assert.equal(w.faces.length, 6);
  near(two.clone().weld(0.05, { keep: 'mean' }).bounds().max.x, 1.005, 1e-9);
  // Connected mode only merges verts joined by an edge.
  const apart = M.box({ size: 2 }).join(M.box({ size: 2 }).translate(0.01, 0, 0));
  assert.equal(apart.clone().weld(0.05, { mode: 'connected' }).stats().verts, 16);
});

test('bisect, duplicate and separate keep edge marks', () => {
  const m = M.box({ size: 2 }).markEdges({ seam: true }, 'all');
  const cut = m.clone().bisect({ point: [0, 0.2, 0], normal: [0, 1, 0], clear: null });
  // The 4 vertical edges are split in two: both halves keep the seam.
  assert.equal(cut.edgeList().filter((e) => e.data?.seam).length, 16);
  const dup = m.clone().select({ normal: [0, 1, 0] }).duplicateSel();
  assert.equal(dup.edgeList().filter((e) => e.data?.seam).length, 16);
  const part = m.clone().select({ normal: [0, 1, 0] });
  const top = part.separate();
  assert.equal(top.edgeList().filter((e) => e.data?.seam).length, 4);
  assert.equal(part.faces.length, 5);
});

test('modifiers: solidify, mirror, array, displace, cast, smooth', () => {
  const bowl = () => M.uvSphere({ segments: 10, rings: 6 }).select((f) => f.center().y > 0.4).deleteSel();
  const s = bowl().solidify({ thickness: 0.1, even: true });
  closed(s, 'even solidify');
  assert.ok(s.faces.some((f) => f.hasTag('rim')) && s.faces.some((f) => f.hasTag('shell')));
  const hq = bowl().solidify({ thickness: 0.1, normals: 'hq', matOffset: 1, rimMat: 2 });
  closed(hq, 'hq solidify');
  assert.ok(hq.materials.length >= 3 && hq.faces.some((f) => f.mat === 2));
  const rimOnly = bowl().solidify({ thickness: 0.1, rimOnly: true });
  assert.equal(rimOnly.faces.length, bowl().faces.length + 10);
  const clamp = M.grid({ size: 1, segments: 4 }).solidify({ thickness: 2, clamp: 0.5, normals: 'angle' });
  near(clamp.bounds().size.y, 0.5, 1e-9); // 2 x (0.25 / (2 x 0.5))
  // Mirror: bisect drops the half that would be mirrored over; edge marks are mirrored too.
  const blob = M.icoSphere({ subdivisions: 1 }).translate(0.3, 0, 0);
  const mb = blob.clone().mirror('x', { bisect: true, merge: 0.001 });
  closed(mb, 'bisect mirror');
  near(mb.bounds().max.x, 1.3, 1e-9);
  near(mb.bounds().min.x, -1.3, 1e-9);
  const marked = M.box({ size: 1 }).translate(1, 0, 0).markEdges({ sharp: true }, 'all').mirror('x');
  assert.equal(marked.edgeList().filter((e) => e.data?.sharp).length, 24);
  const centred = M.box({ size: 1 }).mirror('x', { center: [1, 0, 0] });
  near(centred.bounds().max.x, 2.5, 1e-9);
  // Array: caps, fit length, combined offsets.
  const arr = M.box({ size: 1 }).array({ count: 3, relative: [1, 0, 0], merge: true, start: M.box({ size: 0.5 }), end: M.box({ size: 0.5 }) });
  near(arr.bounds().min.x, -1.25, 1e-9);
  near(arr.bounds().max.x, 3.25, 1e-9);
  assert.equal(M.box({ size: 1 }).array({ fitLength: 5.5, relative: [1.2, 0, 0] }).faces.length, 30);
  // Displace: texture-less (noise 'none') = (1 - midlevel) * strength * weight along the normals.
  const d = M.box({ size: 2 }).weight('w', 1).displace({ noise: 'none', strength: 0.4, midlevel: 0.5, group: 'w', normals: 'angle' });
  near(d.bounds().max.x, 1 + 0.2 / Math.sqrt(3), 1e-9);
  const rgb = M.box({ size: 2 }).displace({ fn: () => [0, 1, 0], strength: 0.5 });
  near(rgb.bounds().max.y, 1.5, 1e-9);
  // Cast (Blender): sphere of a given size, cylinder keeps the Y extent, cuboid of a sphere.
  for (const v of M.box({ size: 2, segments: 3 }).cast({ factor: 1, size: 1.5 }).verts()) near(v.p.length(), 1.5, 1e-9);
  const cyl = M.box({ size: [2, 3, 2], segments: 3 }).cast({ type: 'cylinder', factor: 1 });
  near(cyl.bounds().size.y, 3, 1e-9);
  const cub = M.uvSphere({ segments: 12, rings: 8 }).cast({ type: 'cuboid', factor: 1 });
  near(cub.bounds().size.x, 2, 1e-9);
  // Smooth: the object form is Blender's (half the step of the legacy form).
  const a = M.icoSphere({ subdivisions: 1 }).warp((p) => { p.y *= 1.5; });
  const legacy = a.clone().smooth(2, 0.3), blender = a.clone().smooth({ factor: 0.6, repeat: 2 });
  const pa = legacy.verts().map((v) => v.p), pb = blender.verts().map((v) => v.p);
  pa.forEach((p, i) => near(p.distanceTo(pb[i]), 0, 1e-12));
  const axes = a.clone().smooth({ factor: 1, repeat: 3, axes: 'xz' });
  near(axes.bounds().size.y, a.bounds().size.y, 1e-12);
});

test('boolean: manifold, merged n-gons, tags, materials and UVs', () => {
  const cube = () => M.box({ size: 2 }).material({ color: '#ff0000' });
  const cutter = M.uvSphere({ radius: 1.3, segments: 16, rings: 8 }).material({ color: '#0000ff' });
  const diff = cube().boolean(cutter, 'difference');
  const s = closed(diff, 'cube - sphere');
  assert.equal(s.verts, 132); // same as Blender's Exact solver
  assert.equal(s.faces, 92);
  assert.equal(diff.materials.length, 2);
  const cut = diff.faces.filter((f) => f.hasTag('cut'));
  assert.equal(cut.length, 80);
  assert.ok(cut.every((f) => f.mat === 1) && diff.faces.filter((f) => !f.hasTag('cut')).every((f) => f.mat === 0));
  // UVs come from the face each piece belongs to.
  assert.ok(diff.faces.every((f) => f.uv && f.uv.every(([u, v]) => u > -1e-9 && u < 1 + 1e-9 && v > -1e-9 && v < 1 + 1e-9)));
  // Union of overlapping cubes: one n-gon per side, 20 verts, exact volume.
  const u = M.box({ size: 2 }).boolean(M.box({ size: 2 }).translate(1, 0.6, 0.4), 'union');
  assert.equal(closed(u, 'union').verts, 20);
  near(u.volume(), 16 - 2.24, 1e-9);
  // Coplanar faces.
  closed(M.box({ size: 2 }).boolean(M.box({ size: [1, 2, 1] }).translate(1, 0, 0.5), 'difference'), 'coplanar difference');
  const touch = M.box({ size: 2 }).boolean(M.box({ size: 2 }).translate(2, 0.5, 0), 'union');
  near(closed(touch, 'touching union').verts, 16);
  // Open operands use winding numbers (Blender's Hole Tolerant).
  const sheet = M.grid({ size: 3, segments: 3 }).boolean(M.box({ size: 1.4 }), 'difference');
  near(sheet.faces.reduce((a, f) => a + f.area(), 0), 9 - 1.96, 1e-9);
  // merge: false keeps the raw (but T-junction free) pieces.
  const raw = cube().boolean(cutter, 'difference', { merge: false });
  closed(raw, 'raw pieces');
  assert.ok(raw.faces.length > 92);
});

test('loft faces outward whatever the ring order', () => {
  const ring = (y, r, dir) => Array.from({ length: 6 }, (_, i) => [Math.cos(dir * i) * r, y, Math.sin(dir * i) * r]);
  for (const dir of [1, -1]) {
    for (const order of [1, -1]) {
      const rings = [ring(0, 1, dir * Math.PI / 3), ring(1, 0.8, dir * Math.PI / 3), ring(2, 0.5, dir * Math.PI / 3)];
      if (order < 0) rings.reverse();
      closed(M.loft(rings), `loft ${dir} ${order}`);
      const open = M.loft(rings, { caps: false });
      assert.ok(open.volume() + 0 !== 0);
    }
  }
  const capped = M.loft([ring(0, 1, 1), ring(1, 1, 1)]);
  assert.equal(capped.faces.filter((f) => f.hasTag('cap')).length, 2);
});

test('sweep: Blender-style bisector tangents and lathe / screw orientation', () => {
  const path = [[0, 0, 0], [0.3, 1, 0.1], [1, 1.6, 0.4], [2, 1.8, 0.2]];
  const a = M.sweep(path, { radius: 0.2, sides: 8 }), b = M.sweep(path, { radius: 0.2, sides: 8, tangents: 'bisector' });
  closed(a, 'sweep'); closed(b, 'bisector sweep');
  assert.equal(a.stats().verts, b.stats().verts);
  // The first ring of a Blender-style sweep has a horizontal vertex (minimum-twist start).
  assert.ok(b.verts().slice(0, 8).some((v) => Math.abs(v.p.y) < 1e-12));
  closed(M.lathe([[0, 0], [0.6, 0], [0.8, 0.5], [0.4, 1.2], [0, 1.6]], { segments: 12 }), 'lathe');
});
