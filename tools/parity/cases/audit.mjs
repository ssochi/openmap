// Audit parity cases: primitives, edit operators, modifiers, boolean and curves against real
// Blender. Run with `node tools/parity.mjs audit`. Our Y-up frame maps to Blender's Z-up frame as
// Blender (x, y, z) -> ours (x, z, -y): Blender primitives are built and then rotated by -90 degrees
// about X (see `rotated`), so Blender's +Z becomes our +Y and Blender's +Y (north) our -Z.
import * as M from '../../../src/modeler/index.js';

const empty = () => new M.PolyMesh();
const cube = () => M.box({ size: 2 });

/** Python: run a bpy.ops.mesh.primitive_* operator rotated into our frame, return its object. */
const rotated = (call) => `
bpy.ops.mesh.${call}
result = bpy.context.active_object
result.data.transform(mathutils.Matrix.Rotation(-math.pi / 2, 4, 'X'))`;

/** Python: build a second object `B` (e.g. a boolean cutter) from one of our meshes. */
function pyObject(mesh, name = 'B') {
  const verts = mesh.verts().map((v) => [v.p.x, v.p.y, v.p.z].map((x) => +x.toFixed(9)));
  const faces = mesh.faces.map((f) => f.v.map((v) => v.i));
  return `
_m = bpy.data.meshes.new('${name}')
_m.from_pydata(${JSON.stringify(verts)}, [], ${JSON.stringify(faces)})
_m.update()
${name} = bpy.data.objects.new('${name}', _m)
bpy.context.scene.collection.objects.link(${name})`;
}

/** Deterministic pseudo-random warp (no Math.random): moves every vertex by up to `amount`. */
const wobble = (amount) => (p) => {
  const h = (x) => { const s = Math.sin(x) * 43758.5453; return s - Math.floor(s) - 0.5; };
  const k = p.x * 12.9898 + p.y * 78.233 + p.z * 37.719;
  p.x += amount * h(k); p.y += amount * h(k + 1.7); p.z += amount * h(k + 3.1);
};

const primitives = [
  { name: 'prim.cube', input: empty, ours: () => M.box({ size: 2 }), blender: rotated('primitive_cube_add(size=2)') },
  { name: 'prim.cube.segmented', input: empty, ours: () => M.box({ size: 2, segments: 3 }),
    blender: `${rotated('primitive_cube_add(size=2)')}\nmodifier_obj = result\nimport bmesh as _b\n_bm = _b.new(); _bm.from_mesh(result.data)\n_b.ops.subdivide_edges(_bm, edges=_bm.edges[:], cuts=2, use_grid_fill=True)\n_bm.to_mesh(result.data); _bm.free()` },
  { name: 'prim.grid', input: empty, ours: () => M.grid({ size: 2, segments: [4, 3] }), blender: rotated('primitive_grid_add(x_subdivisions=4, y_subdivisions=3, size=2)'), volume: false },
  { name: 'prim.circle.ngon', input: empty, ours: () => M.circle({ segments: 7, blender: true }), blender: rotated("primitive_circle_add(vertices=7, fill_type='NGON')"), volume: false },
  { name: 'prim.circle.fan', input: empty, ours: () => M.circle({ segments: 7, fill: 'fan', blender: true }), blender: rotated("primitive_circle_add(vertices=7, fill_type='TRIFAN')"), volume: false },
  { name: 'prim.cylinder', input: empty, ours: () => M.cylinder({ segments: 7, blender: true }), blender: rotated('primitive_cylinder_add(vertices=7)') },
  { name: 'prim.cylinder.fan', input: empty, ours: () => M.cylinder({ vertices: 9, radius: 0.5, depth: 3, endFill: 'TRIFAN', blender: true }), blender: rotated("primitive_cylinder_add(vertices=9, radius=0.5, depth=3, end_fill_type='TRIFAN')") },
  { name: 'prim.cylinder.open', input: empty, ours: () => M.cylinder({ segments: 8, caps: 'none' }), blender: rotated("primitive_cylinder_add(vertices=8, end_fill_type='NOTHING')"), volume: false },
  { name: 'prim.cone', input: empty, ours: () => M.cone({ segments: 7, blender: true }), blender: rotated('primitive_cone_add(vertices=7)') },
  { name: 'prim.cone.frustum', input: empty, ours: () => M.cone({ segments: 7, radius: 1, radiusTop: 0.4, height: 1.5, blender: true }), blender: rotated('primitive_cone_add(vertices=7, radius1=1, radius2=0.4, depth=1.5)') },
  { name: 'prim.cone.fan', input: empty, ours: () => M.cone({ segments: 6, caps: 'fan', blender: true }), blender: rotated("primitive_cone_add(vertices=6, end_fill_type='TRIFAN')") },
  { name: 'prim.uvsphere', input: empty, ours: () => M.uvSphere({ segments: 9, rings: 5, blender: true }), blender: rotated('primitive_uv_sphere_add(segments=9, ring_count=5)') },
  { name: 'prim.uvsphere.default', input: empty, ours: () => M.uvSphere({ segments: 32, rings: 16 }), blender: rotated('primitive_uv_sphere_add()') },
  { name: 'prim.icosphere.0', input: empty, ours: () => M.icoSphere({ subdivisions: 0, blender: true }), blender: rotated('primitive_ico_sphere_add(subdivisions=1)') },
  { name: 'prim.icosphere.2', input: empty, ours: () => M.icoSphere({ subdivisions: 2, blender: true }), blender: rotated('primitive_ico_sphere_add(subdivisions=3)') },
  { name: 'prim.torus', input: empty, ours: () => M.torus({ majorSegments: 12, minorSegments: 6, majorRadius: 1, minorRadius: 0.3 }), blender: rotated('primitive_torus_add(major_segments=12, minor_segments=6, major_radius=1, minor_radius=0.3)') },
  { name: 'prim.torus.exterior', input: empty, ours: () => M.torus({ segments: 10, tubeSegments: 5, exteriorRadius: 1.5, interiorRadius: 0.75 }), blender: rotated("primitive_torus_add(major_segments=10, minor_segments=5, mode='EXT_INT', abso_major_rad=1.5, abso_minor_rad=0.75)") },
];

/** Python: run edit-mode operators on our face selection (face select mode). */
const inEdit = (ops) => `
_sel = [p.select for p in mesh.polygons]
bpy.ops.object.mode_set(mode='EDIT')
bpy.context.tool_settings.mesh_select_mode = (False, False, True)
bpy.ops.mesh.select_all(action='DESELECT')
_bm = bmesh.from_edit_mesh(mesh)
_bm.faces.ensure_lookup_table()
for _f, _s in zip(_bm.faces, _sel):
    if _s: _f.select_set(True)
_bm.select_flush_mode()
bmesh.update_edit_mesh(mesh)
${ops.trim()}
bpy.ops.object.mode_set(mode='OBJECT')`;

const dome = () => M.uvSphere({ segments: 8, rings: 6 }).warp(wobble(0.05)).select((f) => f.center().y > 0.3);
const grid3 = () => M.grid({ size: 3, segments: 3 }).warp((p) => { p.y = 0.1 * p.x * p.z; });
const warpedBox = () => M.box({ size: 2, segments: 2 }).warp(wobble(0.25));
const shrinkFatten = (d, even) => `bpy.ops.mesh.extrude_region_shrink_fatten(TRANSFORM_OT_shrink_fatten={"value": ${d}, "use_even_offset": ${even ? 'True' : 'False'}})`;

const editOps = [
  { name: 'extrude.normals', input: dome, ours: (m) => m.extrude({ distance: 0.3, alongNormals: true }), blender: inEdit(shrinkFatten(0.3, false)) },
  { name: 'extrude.normals.even', input: dome, ours: (m) => m.extrude({ distance: 0.3, even: true }), blender: inEdit(shrinkFatten(0.3, true)) },
  { name: 'extrude.individual', input: () => cube().select((f) => f.normal().y > 0.5 || f.normal().x > 0.5), ours: (m) => m.extrude({ distance: 0.4, individual: true }),
    blender: inEdit('bpy.ops.mesh.extrude_faces_move(TRANSFORM_OT_shrink_fatten={"value": 0.4})') },
  { name: 'extrude.region.offset', input: () => grid3().select((f) => f.center().x < 0.5), ours: (m) => m.extrude({ offset: [0.1, 0.5, 0.2] }),
    blender: inEdit('bpy.ops.mesh.extrude_region_move(TRANSFORM_OT_translate={"value": (0.1, 0.5, 0.2)})'), volume: false },
  { name: 'inset.region.nonplanar', input: dome, ours: (m) => m.inset({ thickness: 0.1, depth: 0.05 }), blender: inEdit('bpy.ops.mesh.inset(thickness=0.1, depth=0.05)') },
  { name: 'inset.region.noeven', input: dome, ours: (m) => m.inset({ thickness: 0.1, even: false }), blender: inEdit('bpy.ops.mesh.inset(thickness=0.1, use_even_offset=False)') },
  { name: 'inset.individual', input: () => warpedBox().select((f) => f.normal().y > 0.3), ours: (m) => m.inset({ thickness: 0.12, depth: -0.05, individual: true }),
    blender: inEdit('bpy.ops.mesh.inset(thickness=0.12, depth=-0.05, use_individual=True)') },
  { name: 'inset.outset', input: () => cube().select({ normal: [0, 1, 0] }), ours: (m) => m.inset({ thickness: 0.3, outset: true }), blender: inEdit('bpy.ops.mesh.inset(thickness=0.3, use_outset=True)') },
  { name: 'inset.outset.grid', input: () => grid3().select((f) => Math.abs(f.center().x) < 0.4 && f.center().z < 0.4), ours: (m) => m.inset({ thickness: 0.2, outset: true }),
    blender: inEdit('bpy.ops.mesh.inset(thickness=0.2, use_outset=True)'), volume: false },
  { name: 'inset.noboundary', input: () => grid3().select((f) => f.center().x < 0.4), ours: (m) => m.inset({ thickness: 0.2, boundary: false }),
    blender: inEdit('bpy.ops.mesh.inset(thickness=0.2, use_boundary=False)'), volume: false },
  { name: 'poke.mean', input: () => warpedBox(), ours: (m) => m.poke({ offset: 0.1, center: 'mean' }), blender: inEdit("bpy.ops.mesh.poke(offset=0.1, center_mode='MEDIAN')") },
  { name: 'poke.weighted', input: () => warpedBox(), ours: (m) => m.poke({ offset: 0.1, center: 'weighted' }), blender: inEdit("bpy.ops.mesh.poke(offset=0.1, center_mode='MEDIAN_WEIGHTED')") },
  { name: 'poke.bounds.relative', input: () => warpedBox(), ours: (m) => m.poke({ offset: 0.2, center: 'bounds', relative: true }), blender: inEdit("bpy.ops.mesh.poke(offset=0.2, center_mode='BOUNDS', use_relative_offset=True)") },
  { name: 'triangulate.shortest', input: warpedBox, ours: (m) => m.triangulate(), blender: `modifier('TRIANGULATE', quad_method='SHORTEST_DIAGONAL')`, volume: 1e-6 },
  { name: 'triangulate.beauty', input: warpedBox, ours: (m) => m.triangulate({ quad: 'beauty' }), blender: `modifier('TRIANGULATE', quad_method='BEAUTY')`, volume: 1e-6 },
  { name: 'triangulate.fixed', input: warpedBox, ours: (m) => m.triangulate({ quad: 'fixed' }), blender: `modifier('TRIANGULATE', quad_method='FIXED')`, volume: 1e-6 },
  { name: 'triangulate.alternate', input: warpedBox, ours: (m) => m.triangulate({ quad: 'alternate' }), blender: `modifier('TRIANGULATE', quad_method='FIXED_ALTERNATE')`, volume: 1e-6 },
  { name: 'triangulate.longest', input: warpedBox, ours: (m) => m.triangulate({ quad: 'longest' }), blender: `modifier('TRIANGULATE', quad_method='LONGEST_DIAGONAL')`, volume: 1e-6 },
  { name: 'triangulate.ngon.beauty', input: () => M.cylinder({ segments: 9, rings: 2 }).warp(wobble(0.1)), ours: (m) => m.triangulate({ quad: 'beauty', ngon: 'beauty' }), blender: `modifier('TRIANGULATE', quad_method='BEAUTY', ngon_method='BEAUTY')`, volume: 1e-4 },
  { name: 'triangulate.minverts', input: () => M.cylinder({ segments: 7 }), ours: (m) => m.triangulate({ minVertices: 5 }), blender: `modifier('TRIANGULATE', min_vertices=5)` },
  { name: 'weld.remove-doubles', input: () => M.box({ size: 2, segments: 3 }).join(M.box({ size: 2, segments: 3 }).warp(wobble(0.06))), ours: (m) => m.weld(0.05), blender: inEdit('bpy.ops.mesh.select_all(action="SELECT")\nbpy.ops.mesh.remove_doubles(threshold=0.05)'), volume: false, dist: 0.01, note: 'survivor of each pair differs (Blender: kd-tree order)' },
  { name: 'weld.modifier.all', input: () => M.box({ size: 2, segments: 3 }).join(M.box({ size: 2, segments: 3 }).warp(wobble(0.06))), ours: (m) => m.weld(0.05, { keep: 'mean' }), blender: `modifier('WELD', merge_threshold=0.05)`, volume: false },
  { name: 'weld.modifier.connected', input: () => M.box({ size: 2, segments: 3 }).warp(wobble(0.3)), ours: (m) => m.weld(0.25, { mode: 'connected', keep: 'mean' }), blender: `modifier('WELD', merge_threshold=0.25, mode='CONNECTED')`, volume: false },
  { name: 'bisect.fill', input: () => M.icoSphere({ subdivisions: 2 }), ours: (m) => m.bisect({ point: [0.2, 0.1, 0.05], normal: [1, 1, 0.3], fill: true }),
    blender: `edit(lambda bm: (lambda r: bmesh.ops.edgeloop_fill(bm, edges=[e for e in r['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]))(bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0.2, 0.1, 0.05), plane_no=Vector((1, 1, 0.3)).normalized(), clear_outer=True)))` },
  { name: 'bisect.nofill', input: () => M.icoSphere({ subdivisions: 2 }), ours: (m) => m.bisect({ point: [0.2, 0.1, 0.05], normal: [1, 1, 0.3], fill: false }),
    blender: `edit(lambda bm: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0.2, 0.1, 0.05), plane_no=Vector((1, 1, 0.3)).normalized(), clear_outer=True))`, volume: false },
  { name: 'inset.region.nonplanar.nodepth', input: dome, ours: (m) => m.inset({ thickness: 0.1 }), blender: inEdit('bpy.ops.mesh.inset(thickness=0.1)') },
  { name: 'bisect.below', input: () => M.icoSphere({ subdivisions: 2 }), ours: (m) => m.bisect({ point: [0, 0.3, 0], normal: [0, 1, 0], clear: 'below', fill: false }),
    blender: `edit(lambda bm: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0.3, 0), plane_no=(0, 1, 0), clear_inner=True))`, volume: false },
  { name: 'bisect.cut-only', input: () => cube(), ours: (m) => m.bisect({ normal: [1, 0.2, 0], clear: null }),
    blender: `edit(lambda bm: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=Vector((1, 0.2, 0)).normalized()))` },
  { name: 'duplicate.delete', input: () => cube().select({ normal: [0, 1, 0] }), ours: (m) => m.duplicateSel().moveSel(0, 1, 0).selectNone().select({ normal: [0, -1, 0] }).deleteSel(),
    blender: inEdit('bpy.ops.mesh.duplicate_move(TRANSFORM_OT_translate={"value": (0, 1, 0)})\nbpy.ops.mesh.select_all(action="DESELECT")\nfor _f in _bm.faces:\n    _f.select_set(_f.normal.y < -0.9)\nbmesh.update_edit_mesh(mesh)\nbpy.ops.mesh.delete(type="FACE")'), volume: false },
  { name: 'separate', input: () => cube().select((f) => f.normal().y > 0.5 || f.normal().x > 0.5), ours: (m) => m.separate(),
    blender: inEdit("bpy.ops.mesh.separate(type='SELECTED')") + `
result = [o for o in bpy.context.scene.objects if o is not obj][0]`, volume: false },
];

export default [...primitives, ...editOps];
export { empty, cube, rotated, pyObject, wobble };
