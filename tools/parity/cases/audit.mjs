// Audit parity cases: primitives, edit operators, modifiers, boolean and curves against real
// Blender. Run with `node tools/parity.mjs audit`. Our Y-up frame maps to Blender's Z-up frame as
// Blender (x, y, z) -> ours (x, z, -y): Blender primitives are built and then rotated by -90 degrees
// about X (see `rotated`), so Blender's +Z becomes our +Y and Blender's +Y (north) our -Z.
import { Matrix4 } from 'three';
import * as M from '../../../src/modeler/index.js';

const empty = () => new M.PolyMesh();
const rotY = (a) => new Matrix4().makeRotationY(a);
/** Python: run a modifier on the mesh turned so our Y axis is Blender's Z (cylinder-type axes). */
const yUp = (code) => `mesh.transform(mathutils.Matrix.Rotation(math.pi / 2, 4, 'X'))\n${code}\nobj.rotation_euler = (-math.pi / 2, 0, 0)\nbpy.context.view_layer.update()`;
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

const bowl = () => M.uvSphere({ segments: 10, rings: 6 }).warp(wobble(0.08)).select((f) => f.center().y > 0.4).deleteSel();
const blob = () => M.icoSphere({ subdivisions: 2 }).warp(wobble(0.15)).translate(0.1, 0.05, -0.1);
const withWeights = (m) => m.weight('w', (p) => 0.5 + 0.5 * Math.sin(p.x * 3 + p.y * 2));

const modifiers = [
  { name: 'solidify.angle', input: bowl, ours: (m) => m.solidify({ thickness: 0.15, normals: 'angle' }), blender: `modifier('SOLIDIFY', thickness=0.15, offset=-1)` },
  { name: 'solidify.even', input: bowl, ours: (m) => m.solidify({ thickness: 0.15, even: true }), blender: `modifier('SOLIDIFY', thickness=0.15, offset=-1, use_even_offset=True)` },
  { name: 'solidify.hq', input: bowl, ours: (m) => m.solidify({ thickness: 0.15, normals: 'hq' }), blender: `modifier('SOLIDIFY', thickness=0.15, offset=-1, use_quality_normals=True)` },
  { name: 'solidify.hq.even.offset', input: bowl, ours: (m) => m.solidify({ thickness: 0.2, offset: 0.3, normals: 'hq', even: true }), blender: `modifier('SOLIDIFY', thickness=0.2, offset=0.3, use_quality_normals=True, use_even_offset=True)` },
  { name: 'solidify.norim', input: bowl, ours: (m) => m.solidify({ thickness: 0.1, normals: 'angle', rim: false }), blender: `modifier('SOLIDIFY', thickness=0.1, offset=-1, use_rim=False)`, volume: false },
  { name: 'solidify.rimonly', input: bowl, ours: (m) => m.solidify({ thickness: 0.1, normals: 'angle', rimOnly: true }), blender: `modifier('SOLIDIFY', thickness=0.1, offset=-1, use_rim_only=True)`, volume: false },
  { name: 'solidify.clamp', input: () => M.grid({ size: 2, segments: 4 }).warp((p) => { p.y = 0.3 * p.x * p.x; }), ours: (m) => m.solidify({ thickness: 0.8, normals: 'angle', clamp: 0.5 }), blender: `modifier('SOLIDIFY', thickness=0.8, offset=-1, thickness_clamp=0.5)` },
  { name: 'solidify.flip', input: bowl, ours: (m) => m.solidify({ thickness: 0.1, offset: 1, normals: 'angle', flip: true }), blender: `modifier('SOLIDIFY', thickness=0.1, offset=1, use_flip_normals=True)` },
  { name: 'mirror.bisect', input: () => blob(), ours: (m) => m.mirror('x', { bisect: true, merge: 0.001 }), blender: `modifier('MIRROR', use_axis=(True, False, False), use_bisect_axis=(True, False, False), use_mirror_merge=True, merge_threshold=0.001)` },
  { name: 'mirror.bisect.flip', input: () => blob(), ours: (m) => m.mirror('x', { bisect: true, flip: true, merge: 0.001 }), blender: `modifier('MIRROR', use_axis=(True, False, False), use_bisect_axis=(True, False, False), use_bisect_flip_axis=(True, False, False), use_mirror_merge=True, merge_threshold=0.001)` },
  { name: 'mirror.merge', input: () => M.box({ size: [1, 1, 1], segments: [2, 1, 1] }).translate(0.5, 0, 0).select({ normal: [-1, 0, 0] }).deleteSel().warp((p) => { if (p.x < 0.01) p.x += 0.03; }),
    ours: (m) => m.mirror('x', { merge: 0.1 }), blender: `modifier('MIRROR', use_axis=(True, False, False), merge_threshold=0.1)` },
  { name: 'mirror.nomerge.yz', input: () => blob().translate(1.5, 1.5, 1.5), ours: (m) => m.mirror('yz', { merge: false }), blender: `modifier('MIRROR', use_axis=(False, True, True), use_mirror_merge=False)` },
  { name: 'array.relative+constant', input: () => blob(), ours: (m) => m.array({ count: 3, relative: [1.1, 0, 0], offset: [0, 0.5, 0] }), blender: `modifier('ARRAY', count=3, relative_offset_displace=(1.1, 0, 0), use_constant_offset=True, constant_offset_displace=(0, 0.5, 0))` },
  { name: 'array.merge', input: () => M.box({ size: 1 }), ours: (m) => m.array({ count: 4, relative: [1, 0, 0], merge: 0.01 }), blender: `modifier('ARRAY', count=4, use_merge_vertices=True, merge_threshold=0.01)` },
  { name: 'array.fitlength', input: () => M.box({ size: 1 }), ours: (m) => m.array({ fitLength: 5.5, relative: [1.2, 0, 0] }), blender: `modifier('ARRAY', fit_type='FIT_LENGTH', fit_length=5.5, relative_offset_displace=(1.2, 0, 0))` },
  { name: 'array.caps', input: () => M.box({ size: 1 }), ours: (m) => m.array({ count: 3, relative: [1, 0, 0], start: M.cone({ segments: 6 }).scale(0.4), end: M.uvSphere({ segments: 6, rings: 4 }).scale(0.4) }),
    blender: `${pyObject(M.cone({ segments: 6 }).scale(0.4), 'S')}
${pyObject(M.uvSphere({ segments: 6, rings: 4 }).scale(0.4), 'E')}
modifier('ARRAY', count=3, start_cap=S, end_cap=E)` },
  { name: 'array.object', input: () => M.box({ size: [0.3, 1, 0.3] }).translate(1, 0, 0), ours: (m) => m.array({ count: 6, matrix: rotY(Math.PI / 3), offset: [0, 0.2, 0] }),
    blender: `E = bpy.data.objects.new('E', None)\nbpy.context.scene.collection.objects.link(E)\nE.rotation_euler = (0, math.pi / 3, 0)\nmodifier('ARRAY', count=6, use_relative_offset=False, use_constant_offset=True, constant_offset_displace=(0, 0.2, 0), use_object_offset=True, offset_object=E)` },
  { name: 'displace.normal', input: () => withWeights(blob()), ours: (m) => m.displace({ noise: 'none', strength: 0.4, midlevel: 0.3, group: 'w', normals: 'angle' }),
    blender: `modifier('DISPLACE', strength=0.4, mid_level=0.3, vertex_group='w')` },
  { name: 'displace.axis', input: () => withWeights(blob()), ours: (m) => m.displace({ noise: 'none', strength: -0.3, group: 'w', direction: 'z' }),
    blender: `modifier('DISPLACE', strength=-0.3, mid_level=0, vertex_group='w', direction='Z')` },
  { name: 'cast.sphere', input: () => M.box({ size: 2, segments: 3 }).translate(0.2, 0, 0), ours: (m) => m.cast({ factor: 0.7 }), blender: `modifier('CAST', factor=0.7)` },
  { name: 'cast.sphere.size.radius', input: () => M.box({ size: 2, segments: 3 }), ours: (m) => m.cast({ factor: 1, size: 1.5, radius: 1.3, axes: 'xy' }), blender: `modifier('CAST', factor=1, size=1.5, radius=1.3, use_z=False, use_radius_as_size=False)` },
  { name: 'cast.sphere.size', input: () => M.box({ size: 2, segments: 3 }), ours: (m) => m.cast({ factor: 1, size: 1.5 }), blender: `modifier('CAST', factor=1, size=1.5, use_radius_as_size=False)` },
  { name: 'cast.sphere.radius', input: () => M.box({ size: 2, segments: 3 }), ours: (m) => m.cast({ factor: 1, radius: 1.3 }), blender: `modifier('CAST', factor=1, radius=1.3)` },
  { name: 'cast.sphere.axes', input: () => M.box({ size: 2, segments: 3 }), ours: (m) => m.cast({ factor: 1, axes: 'xy' }), blender: `modifier('CAST', factor=1, use_z=False)` },
  { name: 'cast.cylinder.z', input: () => M.box({ size: [2, 2, 3], segments: 3 }), ours: (m) => m.rotateX(-Math.PI / 2).cast({ type: 'cylinder', factor: 0.8 }).rotateX(Math.PI / 2), blender: `modifier('CAST', cast_type='CYLINDER', factor=0.8)` },
  { name: 'cast.cylinder', input: () => M.box({ size: [2, 3, 2], segments: 3 }), ours: (m) => m.cast({ type: 'cylinder', factor: 0.8 }), blender: yUp(`modifier('CAST', cast_type='CYLINDER', factor=0.8)`) },
  { name: 'cast.cuboid', input: () => M.uvSphere({ segments: 12, rings: 8 }).scale(1, 0.6, 0.8), ours: (m) => m.cast({ type: 'cuboid', factor: 0.9 }), blender: `modifier('CAST', cast_type='CUBOID', factor=0.9)` },
  { name: 'cast.cuboid.size', input: () => M.uvSphere({ segments: 12, rings: 8 }), ours: (m) => m.cast({ type: 'cuboid', factor: 1, size: 0.7 }), blender: `modifier('CAST', cast_type='CUBOID', factor=1, size=0.7, use_radius_as_size=False)` },
  { name: 'smooth.blender', input: blob, ours: (m) => m.smooth({ factor: 0.8, repeat: 3 }), blender: `modifier('SMOOTH', factor=0.8, iterations=3)` },
  { name: 'smooth.axes.group', input: () => withWeights(blob()), ours: (m) => m.smooth({ factor: 1.2, repeat: 2, axes: 'xy', group: 'w' }), blender: `modifier('SMOOTH', factor=1.2, iterations=2, use_z=False, vertex_group='w')` },
  { name: 'smooth.legacy-vs-half', input: blob, ours: (m) => m.smooth(2, 0.3), blender: `modifier('SMOOTH', factor=0.6, iterations=2)`, note: 'legacy smooth(n, f) == Blender factor 2f' },
];

/**
 * Python: Blender's Screw modifier on an edge chain built from a lathe profile [[r, y]...]. The
 * profile lies in Blender's XZ plane (our XY), the result is turned back into our frame.
 */
const screw = (profile, props) => `
_pv = ${JSON.stringify(profile.map(([r, y]) => [r, 0, y]))}
_m = bpy.data.meshes.new('P')
_m.from_pydata(_pv, [(i, i + 1) for i in range(len(_pv) - 1)], [])
P = bpy.data.objects.new('P', _m)
bpy.context.scene.collection.objects.link(P)
_s = P.modifiers.new('S', 'SCREW')
for _k, _v in dict(${props}).items(): setattr(_s, _k, _v)
P.rotation_euler = (-math.pi / 2, 0, 0)
bpy.context.view_layer.update()
result = P`;

/** Python: a POLY curve through our points with a round bevel (Blender: Curve > Bevel Depth). */
const bevelCurve = (points, props) => `
_c = bpy.data.curves.new('C', 'CURVE')
_c.dimensions = '3D'
_sp = _c.splines.new('POLY')
_pts = ${JSON.stringify(points)}
_sp.points.add(len(_pts) - 1)
for _p, _q in zip(_sp.points, _pts): _p.co = (_q[0], -_q[2], _q[1], 1)  # our frame -> Blender's (Z up)
for _k, _v in dict(${props}).items(): setattr(_c, _k, _v)
C = bpy.data.objects.new('C', _c)
bpy.context.scene.collection.objects.link(C)
C.rotation_euler = (-math.pi / 2, 0, 0)
bpy.context.view_layer.update()
result = C`;

const vase = [[0, 0], [0.6, 0], [0.8, 0.5], [0.4, 1.2], [0.5, 1.6], [0, 1.6]];
const curves = [
  { name: 'lathe.screw.poles', input: empty, ours: () => M.lathe(vase, { segments: 12 }),
    blender: screw(vase, "steps=12, render_steps=12, use_merge_vertices=True, merge_threshold=1e-4, use_normal_flip=True"), note: 'Blender faces inward for a bottom-to-top profile: Flip Normals on' },
  { name: 'lathe.screw.open', input: empty, ours: () => M.lathe([[0.5, 0], [1, 0.5], [0.7, 1]], { segments: 16, angle: Math.PI * 0.75 }),
    blender: screw([[0.5, 0], [1, 0.5], [0.7, 1]], "steps=6, render_steps=6, angle=math.pi * 0.75"), volume: false },
  { name: 'lathe.screw.helix', input: empty, ours: () => M.lathe([[0.8, 0], [1, 0.2]], { segments: 10, screw: 0.6, turns: 2 }),
    blender: screw([[0.8, 0], [1, 0.2]], "steps=10, render_steps=10, screw_offset=0.6, iterations=2"), volume: false },
  { name: 'sweep.straight', input: empty, ours: () => M.sweep([[0, 0, 0], [0, 1, 0], [0, 2.5, 0]], { radius: 0.3, sides: 8 }),
    blender: bevelCurve([[0, 0, 0], [0, 1, 0], [0, 2.5, 0]], "bevel_depth=0.3, bevel_resolution=2, use_fill_caps=True"), counts: false, note: 'Blender caps are separate triangulated discs' },
  { name: 'sweep.curved', input: empty, ours: () => M.sweep([[0, 0, 0], [0.3, 1, 0.1], [1, 1.6, 0.4], [2, 1.8, 0.2]], { radius: 0.2, sides: 8, tangents: 'bisector' }),
    blender: bevelCurve([[0, 0, 0], [0.3, 1, 0.1], [1, 1.6, 0.4], [2, 1.8, 0.2]], "bevel_depth=0.2, bevel_resolution=2, use_fill_caps=True"), counts: false, dist: 2e-3, volume: 5e-3,
    note: 'the tube is exact (see .nocaps); Blender fills the end caps from its own profile, slightly off our end rings' },
  { name: 'sweep.curved.nocaps', input: empty, ours: () => M.sweep([[0, 0, 0], [0.3, 1, 0.1], [1, 1.6, 0.4], [2, 1.8, 0.2]], { radius: 0.2, sides: 8, tangents: 'bisector', caps: false }),
    blender: bevelCurve([[0, 0, 0], [0.3, 1, 0.1], [1, 1.6, 0.4], [2, 1.8, 0.2]], "bevel_depth=0.2, bevel_resolution=2"), volume: false },
  { name: 'loft.bridge', input: empty,
    ours: () => M.loft([0, 1, 2.2].map((y, k) => Array.from({ length: 6 }, (_, i) => [Math.cos(i / 6 * Math.PI * 2) * (1 - 0.2 * k), y, -Math.sin(i / 6 * Math.PI * 2) * (1 - 0.2 * k)]))),
    blender: `
_rings = [[(math.cos(i / 6 * math.tau) * (1 - 0.2 * k), y, -math.sin(i / 6 * math.tau) * (1 - 0.2 * k)) for i in range(6)] for k, y in enumerate((0, 1, 2.2))]
def _op(bm):
    bm.clear()
    loops = []
    for r in _rings:
        vs = [bm.verts.new(p) for p in r]
        loops.append([bm.edges.new((vs[i], vs[(i + 1) % 6])) for i in range(6)])
    bmesh.ops.bridge_loops(bm, edges=loops[0] + loops[1])
    bmesh.ops.bridge_loops(bm, edges=loops[1] + loops[2])
    bmesh.ops.holes_fill(bm, edges=bm.edges[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
edit(_op)` },
];

/** A boolean case: our `a.boolean(b, op)` against Blender's Exact boolean with the same operands. */
// Both results are triangulated before comparing: the surface distance samples face centres,
// and the centre of a concave n-gon can lie outside the face. Face counts are not comparable.
const bool = (name, a, b, op, extra = {}) => ({
  name: `boolean.${name}`, input: a, ours: (m) => m.boolean(b(), op).triangulate(), counts: false, dist: 1e-4,
  blender: `${pyObject(b())}\nmodifier('BOOLEAN', operation='${op.toUpperCase()}', solver='EXACT', object=B${extra.py || ''})\nmodifier('TRIANGULATE')`, ...extra,
});
const booleans = [
  bool('cube-sphere', cube, () => M.uvSphere({ radius: 1.3, segments: 16, rings: 8 }), 'difference'),
  bool('cube+cube', cube, () => M.box({ size: 2 }).translate(1, 0.6, 0.4), 'union'),
  bool('cube&cylinder', cube, () => M.cylinder({ radius: 0.8, height: 3, segments: 12 }), 'intersect'),
  bool('cube-cylinder.through', cube, () => M.cylinder({ radius: 0.6, height: 3, segments: 10 }).rotateX(0.3), 'difference'),
  bool('coplanar.union', cube, () => M.box({ size: [1, 2, 1] }).translate(1.2, 0, 0.3), 'union'),
  bool('coplanar.difference', cube, () => M.box({ size: [1, 2, 1] }).translate(1, 0, 0.5), 'difference'),
  bool('coplanar.touching', cube, () => M.box({ size: 2 }).translate(2, 0.5, 0), 'union'),
  bool('sphere-sphere', () => M.icoSphere({ subdivisions: 2 }), () => M.icoSphere({ subdivisions: 2, radius: 0.8 }).translate(0.7, 0.3, 0.2), 'difference'),
  bool('open-box-sphere', () => cube().select({ normal: [0, 1, 0] }).deleteSel(), () => M.uvSphere({ radius: 0.9, segments: 12, rings: 6 }).translate(0, 1, 0), 'difference', { volume: false, py: ', use_hole_tolerant=True' }),
  bool('sheet-cube', () => M.grid({ size: 3, segments: 3 }).translate(0, 0.2, 0), () => M.box({ size: 1.4 }).rotateY(0.4), 'difference', { volume: false, py: ', use_hole_tolerant=True' }),
  bool('sheet&cube', () => M.grid({ size: 3, segments: 3 }).translate(0, 0.2, 0), () => M.box({ size: 1.4 }).rotateY(0.4), 'intersect', { volume: false, py: ', use_hole_tolerant=True' }),
  bool('cube-hemisphere', cube, () => M.uvSphere({ radius: 1.2, segments: 12, rings: 6 }).translate(0, 1.1, 0).select((f) => f.center().y > 1.15).deleteSel(), 'difference', { py: ', use_hole_tolerant=True' }),
];

export default [...primitives, ...editOps, ...modifiers, ...curves, ...booleans];
export { empty, cube, rotated, pyObject, wobble };
