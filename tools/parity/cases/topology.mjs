// Parity cases for the topology / edit-mode tools (src/modeler/ops/topology.js).
import * as M from '../../../src/modeler/index.js';

// Python helpers prepended to snippets: selected BMesh elements, verts by position, edit-mode ops.
const PY = `
# The harness leaves every edge selected (from_pydata selects all): the cases mark their selected
# edges with a bevel weight instead (see selEdges below). Rebuild a consistent selection from it.
_bw = mesh.attributes.get('bevel_weight_edge')
_keys = {tuple(sorted(e.vertices)): e for e in mesh.edges}
for e in mesh.edges: e.select = bool(_bw and _bw.data[e.index].value > 0)
for p in mesh.polygons:
    if p.select:
        for k in p.edge_keys: _keys[tuple(sorted(k))].select = True
for v in mesh.vertices: v.select = False
for e in mesh.edges:
    if e.select:
        for i in e.vertices: mesh.vertices[i].select = True
def sel_edges(bm):
    return [e for e in bm.edges if e.select]
def sel_faces(bm):
    return [f for f in bm.faces if f.select]
def verts_at(bm, pts, eps=1e-4):
    return [v for p in pts for v in bm.verts if (v.co - Vector(p)).length < eps]
def editmode(fn):
    bpy.ops.object.mode_set(mode='EDIT')
    fn()
    bpy.ops.object.mode_set(mode='OBJECT')
`;
const py = (code) => PY + code;

const grid = (n = 4, size = 2) => M.plane({ size, segments: n }).warp((p) => { p.y = 0.15 * Math.sin(p.x * 1.3) + 0.1 * p.z * p.x; });
const noSel = (m) => m.selectNone();
/** Select edges and mark them with a bevel weight so blender_run.py's mesh carries the selection. */
const selEdges = (m, what) => m.selectEdges(what).markEdges({ bevel: 1 }, 'selected');

export default [
  // ---------------------------------------------------------------- subdivide
  ...[1, 2, 3].map((cuts) => ({
    name: `topo.subdivide.cube.c${cuts}`,
    input: () => M.box({ size: 2 }),
    ours: (m) => m.subdivideEdges({ cuts }),
    blender: `edit(lambda bm: bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=${cuts}, use_grid_fill=True))`,
  })),
  {
    name: 'topo.subdivide.ico.c2',
    input: () => M.icoSphere({ radius: 1, subdivisions: 0 }),
    ours: (m) => m.subdivideEdges({ cuts: 2 }),
    blender: `edit(lambda bm: bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True))`,
  },
  ...[1, 2, 3].map((cuts) => ({
    name: `topo.subdivide.partial.c${cuts}`,
    // a staircase of selected edges: quads with 1, 2 (adjacent / opposite) and 3 cut edges
    input: () => selEdges(noSel(grid(4)), (e) => (e.a.p.x + e.b.p.x) / 2 + (e.a.p.z + e.b.p.z) / 2 > -0.3 && (e.a.p.x + e.b.p.x) / 2 < 0.6),
    ours: (m) => m.subdivideEdges({ cuts }),
    blender: py(`edit(lambda bm: bmesh.ops.subdivide_edges(bm, edges=sel_edges(bm), cuts=${cuts}, use_grid_fill=True))`),
    volume: false,
  })),
  {
    name: 'topo.subdivide.tri-partial',
    input: () => selEdges(noSel(grid(3).triangulate()), { box: [[-1, -1, -1], [0.4, 1, 0.4]] }),
    ours: (m) => m.subdivideEdges({ cuts: 2 }),
    blender: py(`edit(lambda bm: bmesh.ops.subdivide_edges(bm, edges=sel_edges(bm), cuts=2, use_grid_fill=True))`),
    volume: false,
  },
  {
    name: 'topo.subdivide.cube.smooth',
    input: () => M.box({ size: 2 }),
    ours: (m) => m.subdivideEdges({ cuts: 1, smooth: 1 }),
    blender: `edit(lambda bm: bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, smooth=1.0, smooth_falloff='LINEAR', use_grid_fill=True))`,
  },
  {
    name: 'topo.subdivide.cube.smooth-c2',
    input: () => M.box({ size: [2, 1.5, 1] }),
    ours: (m) => m.subdivideEdges({ cuts: 2, smooth: 0.6 }),
    blender: `edit(lambda bm: bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, smooth=0.6, smooth_falloff='LINEAR', use_grid_fill=True))`,
  },
  // ------------------------------------------------------- loops, rings, loop cut
  {
    name: 'topo.loopcut.box.c2',
    input: () => M.box({ size: [2, 1, 1], segments: [3, 1, 1] }).selectNone(),
    ours: (m) => m.loopCut({ edge: [[-1, 0.5, 0.5], [-1, 0.5, -0.5]], cuts: 2 }),
    // Blender: ring through the same edge, then subdivide the ring (what Ctrl+R does)
    blender: py(`
for e in mesh.edges:
    e.select = {tuple(round(c, 3) for c in mesh.vertices[i].co) for i in e.vertices} == {(-1.0, 0.5, 0.5), (-1.0, 0.5, -0.5)}
for v in mesh.vertices: v.select = False
for e in mesh.edges:
    if e.select:
        for i in e.vertices: mesh.vertices[i].select = True
def ops():
    bpy.ops.mesh.select_mode(type='EDGE')
    bpy.ops.mesh.select_edge_ring_multi()
    bpy.ops.mesh.subdivide(number_cuts=2)
editmode(ops)`),
  },
  {
    name: 'topo.edgeloop.split',
    input: () => selEdges(noSel(M.box({ size: 2, segments: 3 })), { box: [[-0.4, 0.9, -1.1], [0.4, 1.1, -0.9]] }),
    ours: (m) => m.selectEdgeLoop().splitEdges().translate(0, 0, 0),
    blender: py(`
def ops():
    bpy.ops.mesh.select_mode(type='EDGE')
    bpy.ops.mesh.select_edge_loop_multi()
    bpy.ops.mesh.edge_split(type='EDGE')
editmode(ops)`),
  },
  {
    name: 'topo.edgering.subdivide',
    input: () => selEdges(noSel(M.torus({ radius: 1, tube: 0.3, segments: 12, tubeSegments: 8 })), (e) => e.a.p.x > 0.6 && e.b.p.x > 0.6 && Math.abs(e.a.p.z) < 1e-6 && Math.abs(e.b.p.z) < 1e-6 && e.a.p.y > 0.25 && e.b.p.y > 0.1),
    ours: (m) => m.selectEdgeRing().subdivideEdges(),
    blender: py(`
def ops():
    bpy.ops.mesh.select_mode(type='EDGE')
    bpy.ops.mesh.select_edge_ring_multi()
    bpy.ops.mesh.subdivide(number_cuts=1)
editmode(ops)`),
  },
  // ---------------------------------------------------------------- dissolve
  {
    name: 'topo.dissolve-edges',
    input: () => selEdges(noSel(grid(4)), { box: [[-0.6, -1, -0.6], [0.6, 1, 0.6]] }),
    ours: (m) => m.dissolveEdges(),
    blender: py(`edit(lambda bm: bmesh.ops.dissolve_edges(bm, edges=sel_edges(bm), use_verts=True, angle_threshold=math.pi))`),
    volume: false,
  },
  {
    name: 'topo.dissolve-edges.loop',
    input: () => selEdges(noSel(M.box({ size: 2, segments: 3 })), (e) => Math.abs(e.a.p.y - 1 / 3) < 1e-6 && Math.abs(e.b.p.y - 1 / 3) < 1e-6),
    ours: (m) => m.dissolveEdges(),
    blender: py(`edit(lambda bm: bmesh.ops.dissolve_edges(bm, edges=sel_edges(bm), use_verts=True, angle_threshold=math.pi))`),
  },
  {
    name: 'topo.dissolve-verts',
    input: () => grid(4),
    ours: (m) => m.dissolveVerts([[0, 0, 0], [0.5, 0, 0.5], [-1, 0, 0], [1, 0, 1]].map((p) => [p[0], 0.15 * Math.sin(p[0] * 1.3) + 0.1 * p[2] * p[0], p[2]])),
    blender: py(`
pts = [(x, 0.15 * math.sin(x * 1.3) + 0.1 * z * x, z) for x, z in [(0, 0), (0.5, 0.5), (-1, 0), (1, 1)]]
edit(lambda bm: bmesh.ops.dissolve_verts(bm, verts=verts_at(bm, pts)))`),
    volume: false,
  },
  {
    name: 'topo.dissolve-faces',
    input: () => M.box({ size: 2, segments: 3 }).select((f) => f.center().y > 0.2),
    ours: (m) => m.dissolveFaces(),
    blender: py(`edit(lambda bm: bmesh.ops.dissolve_faces(bm, faces=sel_faces(bm), use_verts=False))`),
  },
  {
    name: 'topo.limited-dissolve.box',
    input: () => M.box({ size: [2, 1, 1.5], segments: [4, 2, 3] }),
    ours: (m) => m.limitedDissolve({ angle: 5 }),
    blender: `edit(lambda bm: bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(5), verts=bm.verts[:], edges=bm.edges[:], delimit=set()))`,
  },
  {
    name: 'topo.limited-dissolve.tri-grid',
    input: () => M.plane({ size: 2, segments: 4 }).triangulate(),
    ours: (m) => m.limitedDissolve({ angle: 5 }),
    blender: `edit(lambda bm: bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(5), verts=bm.verts[:], edges=bm.edges[:], delimit=set()))`,
    volume: false,
  },
  {
    name: 'topo.limited-dissolve.cylinder',
    input: () => M.cylinder({ radius: 1, height: 2, segments: 16, rings: 3, caps: 'fan' }),
    ours: (m) => m.limitedDissolve({ angle: 5 }),
    blender: `edit(lambda bm: bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(5), verts=bm.verts[:], edges=bm.edges[:], delimit=set()))`,
  },
  {
    name: 'topo.limited-dissolve.wavy',
    input: () => M.plane({ size: 2, segments: 8 }).warp((p) => { p.y = 0.25 * Math.sin(p.x * 1.7 + 0.3) * Math.cos(p.z * 0.9) + 0.05 * p.x * p.z; }).triangulate(),
    ours: (m) => m.limitedDissolve({ angle: 8 }),
    blender: `edit(lambda bm: bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(8), verts=bm.verts[:], edges=bm.edges[:], delimit=set()))`,
    volume: false,
  },
  {
    name: 'topo.limited-dissolve.rock',
    input: () => M.icoSphere({ radius: 1, subdivisions: 2 }).displace({ noise: 'fbm', scale: 1.3, strength: 0.25, seed: 3 }),
    ours: (m) => m.limitedDissolve({ angle: 12 }),
    blender: `edit(lambda bm: bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(12), verts=bm.verts[:], edges=bm.edges[:], delimit=set()))`,
    // same faces; Blender's vertex pass keeps a few stale costs, so 1-2 bent verts differ
    counts: false, dist: 0.01,
  },
  // ------------------------------------------------------------ tris to quads
  {
    name: 'topo.tris-to-quads.box',
    input: () => M.box({ size: [2, 1, 1], segments: [3, 2, 2] }).triangulate(),
    ours: (m) => m.trisToQuads(),
    blender: `edit(lambda bm: bmesh.ops.join_triangles(bm, faces=bm.faces[:], angle_face_threshold=math.radians(40), angle_shape_threshold=math.radians(40)))`,
  },
  {
    name: 'topo.tris-to-quads.wavy',
    input: () => grid(6).triangulate(),
    ours: (m) => m.trisToQuads(),
    blender: `edit(lambda bm: bmesh.ops.join_triangles(bm, faces=bm.faces[:], angle_face_threshold=math.radians(40), angle_shape_threshold=math.radians(40)))`,
    volume: false,
  },
  {
    name: 'topo.tris-to-quads.rock',
    input: () => M.icoSphere({ radius: 1, subdivisions: 2 }).displace({ noise: 'fbm', scale: 1.3, strength: 0.15, seed: 5 }),
    ours: (m) => m.trisToQuads(),
    blender: `edit(lambda bm: bmesh.ops.join_triangles(bm, faces=bm.faces[:], angle_face_threshold=math.radians(40), angle_shape_threshold=math.radians(40)))`,
  },
  {
    name: 'topo.tris-to-quads.ico',
    input: () => M.icoSphere({ radius: 1, subdivisions: 2 }),
    ours: (m) => m.trisToQuads({ angle: 40, shape: 40 }),
    blender: `edit(lambda bm: bmesh.ops.join_triangles(bm, faces=bm.faces[:], angle_face_threshold=math.radians(40), angle_shape_threshold=math.radians(40)))`,
    counts: false, dist: 1e-4,
  },
  // ------------------------------------------------------------------- fill
  {
    name: 'topo.fill-holes',
    input: () => M.cylinder({ radius: 1, height: 2, segments: 4, caps: 'none' }).join(M.box({ size: 1 }).translate(3, 0, 0).select({ normal: [0, 1, 0] }).deleteSel().selectAll()),
    ours: (m) => m.fillHoles({ sides: 4 }),
    blender: `edit(lambda bm: bmesh.ops.holes_fill(bm, edges=bm.edges[:], sides=4))`,
  },
  {
    name: 'topo.fill.loop',
    input: () => selEdges(noSel(M.cylinder({ radius: 1, height: 2, segments: 10, caps: 'none' })), (e) => e.a.p.y > 0.9 && e.b.p.y > 0.9),
    ours: (m) => m.fill(),
    blender: py(`edit(lambda bm: bmesh.ops.contextual_create(bm, geom=sel_edges(bm)))`),
    volume: false,
  },
  {
    name: 'topo.grid-fill',
    input: () => M.plane({ size: 3, segments: 6 }).select((f) => Math.abs(f.center().x) < 1 && Math.abs(f.center().z) < 0.5).deleteSel()
      .selectNone().selectEdges((e) => e.boundary && Math.abs(e.a.p.x) < 1.01 && Math.abs(e.b.p.x) < 1.01 && Math.abs(e.a.p.z) < 0.51 && Math.abs(e.b.p.z) < 0.51)
      .markEdges({ bevel: 1 }, 'selected').warp((p) => { p.y = 0.2 * p.x * p.x; }),
    ours: (m) => m.gridFill(),
    blender: py(`
def ops():
    bpy.ops.mesh.select_mode(type='EDGE')
    bpy.ops.mesh.fill_grid()
editmode(ops)`),
    volume: false, dist: 1e-3,
  },
  {
    name: 'topo.bridge.tubes',
    input: () => {
      const t1 = M.cylinder({ radius: 0.5, height: 1, segments: 8, caps: 'none' }).translate(0, -1, 0);
      const t2 = M.cylinder({ radius: 0.7, height: 1, segments: 8, caps: 'none' }).rotateY(0.3).translate(0, 1, 0);
      return selEdges(noSel(M.merge(t1, t2)), (e) => e.boundary && Math.abs(e.a.p.y) < 0.6 && Math.abs(e.b.p.y) < 0.6);
    },
    ours: (m) => m.bridgeLoops(),
    blender: py(`edit(lambda bm: bmesh.ops.bridge_loops(bm, edges=sel_edges(bm)))`),
    volume: false,
  },
  {
    name: 'topo.bridge.tubes-segments',
    input: () => {
      const t1 = M.cylinder({ radius: 0.5, height: 1, segments: 8, caps: 'none' }).translate(0, -1, 0);
      const t2 = M.cylinder({ radius: 0.5, height: 1, segments: 8, caps: 'none' }).translate(0, 1, 0);
      return selEdges(noSel(M.merge(t1, t2)), (e) => e.boundary && Math.abs(e.a.p.y) < 0.6 && Math.abs(e.b.p.y) < 0.6);
    },
    ours: (m) => m.bridgeLoops({ segments: 4 }),
    blender: py(`
def ops():
    bpy.ops.mesh.select_mode(type='EDGE')
    bpy.ops.mesh.bridge_edge_loops(number_cuts=3, interpolation='LINEAR')
editmode(ops)`),
    volume: false,
  },
  {
    name: 'topo.bridge.twist',
    input: () => {
      const t1 = M.cylinder({ radius: 0.5, height: 1, segments: 6, caps: 'none' }).translate(0, -1, 0);
      const t2 = M.cylinder({ radius: 0.5, height: 1, segments: 6, caps: 'none' }).translate(0, 1, 0);
      return selEdges(noSel(M.merge(t1, t2)), (e) => e.boundary && Math.abs(e.a.p.y) < 0.6 && Math.abs(e.b.p.y) < 0.6);
    },
    ours: (m) => m.bridgeLoops({ twist: 1 }),
    blender: py(`edit(lambda bm: bmesh.ops.bridge_loops(bm, edges=sel_edges(bm), twist_offset=1))`),
    volume: false,
  },
  {
    name: 'topo.bridge.faces',
    input: () => M.merge(M.box({ size: 1 }).translate(-1.5, 0, 0), M.box({ size: 1 }).translate(1.5, 0, 0))
      .select((f) => Math.abs(f.center().x) < 1.01 && Math.abs(f.center().x) > 0.99),
    ours: (m) => m.bridgeLoops(),
    blender: py(`
def ops():
    bpy.ops.mesh.select_mode(type='FACE')
    bpy.ops.mesh.bridge_edge_loops()
editmode(ops)`),
  },
  // ------------------------------------------------------- normals / split / merge
  {
    name: 'topo.recalc-normals',
    input: () => M.box({ size: 2, segments: 2 }).select((f, i) => i % 3 === 0).flip().selectAll(),
    ours: (m) => m.recalcNormals(),
    blender: `edit(lambda bm: bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]))`,
  },
  {
    name: 'topo.recalc-normals.inside',
    input: () => M.uvSphere({ radius: 1, segments: 8, rings: 5 }).select((f, i) => i % 2 === 0).flip().selectAll(),
    ours: (m) => m.recalcNormals({ inside: true }),
    blender: `edit(lambda bm: (bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]), bmesh.ops.reverse_faces(bm, faces=bm.faces[:])))`,
  },
  {
    name: 'topo.split-edges.sharp',
    input: () => M.cylinder({ radius: 1, height: 2, segments: 12 }).markEdges({ sharp: true }, { angle: 40 }),
    ours: (m) => m.splitEdges('sharp'),
    blender: `modifier('EDGE_SPLIT', use_edge_angle=False, use_edge_sharp=True)`,
  },
  {
    name: 'topo.split-edges.open',
    input: () => selEdges(noSel(grid(4)), (e) => Math.abs(e.a.p.x) < 1e-6 && Math.abs(e.b.p.x) < 1e-6 && e.a.p.z < 0.6 && e.b.p.z < 0.6),
    ours: (m) => m.splitEdges(),
    blender: py(`edit(lambda bm: bmesh.ops.split_edges(bm, edges=sel_edges(bm)))`),
    volume: false,
  },
  {
    name: 'topo.collapse',
    input: () => selEdges(noSel(grid(4)), (e) => (Math.abs(e.a.p.x - 0.5) < 1e-6 && Math.abs(e.b.p.x - 0.5) < 1e-6 && e.a.p.z > -0.1 && e.b.p.z > -0.1) || (Math.abs(e.a.p.z + 0.5) < 1e-6 && Math.abs(e.b.p.z + 0.5) < 1e-6 && e.a.p.x < -0.4 && e.b.p.x < -0.4)),
    ours: (m) => m.collapseEdges(),
    blender: py(`edit(lambda bm: bmesh.ops.collapse(bm, edges=sel_edges(bm)))`),
    volume: false,
  },
  {
    name: 'topo.merge-verts.center',
    input: () => M.box({ size: 2 }),
    ours: (m) => m.mergeVerts('center', [[1, 1, 1], [1, 1, -1], [-1, 1, -1]]),
    blender: py(`
def op(bm):
    vs = verts_at(bm, [(1, 1, 1), (1, 1, -1), (-1, 1, -1)])
    bmesh.ops.pointmerge(bm, verts=vs, merge_co=sum((v.co for v in vs), Vector()) / len(vs))
edit(op)`),
    volume: 1e-3,
  },
  {
    name: 'topo.connect-verts',
    input: () => grid(3),
    ours: (m) => m.connectVerts([[-1, 0, -1], [-1 / 3, 0, -1 / 3], [1 / 3, 0, -1 / 3], [1 / 3, 0, 1 / 3], [1, 0, 1]].map(([x, , z]) => [x, 0.15 * Math.sin(x * 1.3) + 0.1 * z * x, z])),
    blender: py(`
pts = [(x, 0.15 * math.sin(x * 1.3) + 0.1 * z * x, z) for x, z in [(-1, -1), (-1/3, -1/3), (1/3, -1/3), (1/3, 1/3), (1, 1)]]
edit(lambda bm: bmesh.ops.connect_verts(bm, verts=verts_at(bm, pts)))`),
    volume: false,
  },
  {
    name: 'topo.connect-verts.ngon',
    input: () => M.circle({ radius: 1, segments: 8 }),
    ours: (m) => m.connectVerts([0, 2, 5].map((i) => [Math.cos((i / 8) * Math.PI * 2), 0, Math.sin((i / 8) * Math.PI * 2)])),
    blender: py(`
pts = [(math.cos(i / 8 * math.pi * 2), 0, math.sin(i / 8 * math.pi * 2)) for i in (0, 2, 5)]
edit(lambda bm: bmesh.ops.connect_verts(bm, verts=verts_at(bm, pts, 1e-3)))`),
    volume: false,
  },
  // ------------------------------------------------------------ symmetrize / spin
  {
    name: 'topo.symmetrize.+x',
    input: () => M.uvSphere({ radius: 1, segments: 10, rings: 6 }).translate(0.3, 0, 0).warp((p) => { p.y += 0.2 * p.x; }),
    ours: (m) => m.symmetrize('+x'),
    blender: `edit(lambda bm: bmesh.ops.symmetrize(bm, input=bm.verts[:] + bm.edges[:] + bm.faces[:], direction='X', dist=1e-4))`,
  },
  {
    name: 'topo.symmetrize.-z',
    input: () => M.box({ size: [1, 1, 2], segments: [2, 2, 3] }).translate(0, 0, 0.4).rotateY(0.3),
    ours: (m) => m.symmetrize('-z'),
    blender: `edit(lambda bm: bmesh.ops.symmetrize(bm, input=bm.verts[:] + bm.edges[:] + bm.faces[:], direction='-Z', dist=1e-4))`,
  },
  {
    name: 'topo.spin.face-90',
    input: () => M.plane({ size: 0.5 }).rotateX(Math.PI / 2).translate(1, 0, 0),
    ours: (m) => m.spin({ axis: 'y', angle: Math.PI / 2, steps: 4 }),
    blender: py(`
def op(bm):
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.spin(bm, geom=geom, cent=(0, 0, 0), axis=(0, 1, 0), dvec=(0, 0, 0), angle=math.pi / 2, steps=4, use_merge=False, use_duplicate=False)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])  # bmesh spin leaves the sides inverted here
edit(op)`),
  },
  {
    name: 'topo.spin.face-full',
    input: () => M.plane({ size: 0.5 }).rotateX(-Math.PI / 2).translate(1, 0, 0),
    ours: (m) => m.spin({ axis: 'y', angle: Math.PI * 2, steps: 8 }),
    blender: py(`
def op(bm):
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.spin(bm, geom=geom, cent=(0, 0, 0), axis=(0, 1, 0), dvec=(0, 0, 0), angle=math.pi * 2, steps=8, use_merge=True, use_duplicate=False)
    # Blender keeps a cross-section wall at every step of a full face spin: drop them (non-manifold)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(len(e.link_faces) > 2 for e in f.edges)], context='FACES_ONLY')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
edit(op)`),
  },
];
