// Parity cases for the deform modifiers and transform tools (src/modeler/ops/deform.js).
// Coordinates pass through unchanged, so Blender's Z is our Z.
import * as M from '../../../src/modeler/index.js';

const column = () => M.box({ size: [0.6, 0.8, 2], segments: [2, 2, 8] }).translate(0.1, 0.05, 0.3);
const bar = () => M.box({ size: [2, 0.4, 0.6], segments: [10, 2, 2] }).translate(0.2, 0.1, -0.1);
const grid = (n = 8, size = 2) => M.plane({ size, segments: n }).rotateX(Math.PI / 2); // XY plane facing -Z/+Z
const sd = (mode, axis, extra = '') => `modifier('SIMPLE_DEFORM', deform_method='${mode}', deform_axis='${axis}'${extra})`;

// Lattice: a 3x2x4 cage over the mesh bounds with a few moved points (same on both sides).
const latRes = [3, 2, 4];
const latMove = (p, [u, v, w]) => {
  if (w === 3) { p.x += 0.3 * (u - 1); p.z += 0.2; }
  if (u === 2 && v === 1) p.y += 0.25;
  if (w === 1 && u === 0) p.x -= 0.2;
};
const latSnippet = (interp) => `
b_min = Vector((min(v.co.x for v in mesh.vertices), min(v.co.y for v in mesh.vertices), min(v.co.z for v in mesh.vertices)))
b_max = Vector((max(v.co.x for v in mesh.vertices), max(v.co.y for v in mesh.vertices), max(v.co.z for v in mesh.vertices)))
size = b_max - b_min
center = (b_min + b_max) / 2
lat = bpy.data.lattices.new('Lat')
lat.points_u, lat.points_v, lat.points_w = ${latRes.join(', ')}
lat.interpolation_type_u = lat.interpolation_type_v = lat.interpolation_type_w = '${interp}'
lo = bpy.data.objects.new('Lat', lat)
bpy.context.scene.collection.objects.link(lo)
nu, nv, nw = ${latRes.join(', ')}
# Blender's rest grid spans (n - 1) units per axis (LT_GRID), so scale the object to fit the bounds.
scale = Vector((size.x / max(nu - 1, 1), size.y / max(nv - 1, 1), size.z / max(nw - 1, 1)))
lo.location = center
lo.scale = scale
for w in range(nw):
    for v in range(nv):
        for u in range(nu):
            p = lat.points[(w * nv + v) * nu + u]
            world = center + Vector((p.co.x * scale.x, p.co.y * scale.y, p.co.z * scale.z))
            d = Vector((0, 0, 0))
            if w == 3:
                d.x += 0.3 * (u - 1); d.z += 0.2
            if u == 2 and v == 1:
                d.y += 0.25
            if w == 1 and u == 0:
                d.x -= 0.2
            world = world + d
            p.co_deform = Vector(((world.x - center.x) / scale.x, (world.y - center.y) / scale.y, (world.z - center.z) / scale.z))
modifier('LATTICE', object=lo)`;

// Curve: a poly curve through these points.
const path = [[0, 0, 0], [1, 0.2, 0.1], [2, 1, 0.3], [2.6, 2, 0.2], [2.8, 3, -0.4]];
const curveSnippet = (axis, extra = '') => `
cu = bpy.data.curves.new('Path', 'CURVE')
cu.dimensions = '3D'
sp = cu.splines.new('POLY')
pts = ${JSON.stringify(path)}
sp.points.add(len(pts) - 1)
for p, c in zip(sp.points, pts):
    p.co = (c[0], c[1], c[2], 1)
co = bpy.data.objects.new('Path', cu)
bpy.context.scene.collection.objects.link(co)
${extra}
modifier('CURVE', object=co, deform_axis='${axis}')`;

// Shrinkwrap target: a bumpy icosphere (triangles) below / around the source.
const target = () => M.icoSphere({ radius: 1, subdivisions: 2, smooth: false }).displace({ noise: 'fbm', scale: 1.3, strength: 0.25, seed: 3 });
const targetData = () => {
  const t = target();
  const verts = t.verts();
  return { v: verts.map((v) => [v.p.x, v.p.y, v.p.z]), f: t.faces.map((f) => f.v.map((v) => v.i)) };
};
const swSnippet = (props) => {
  const d = targetData();
  return `
tm = bpy.data.meshes.new('Target')
tm.from_pydata(${JSON.stringify(d.v)}, [], ${JSON.stringify(d.f)})
tm.update()
to = bpy.data.objects.new('Target', tm)
bpy.context.scene.collection.objects.link(to)
modifier('SHRINKWRAP', target=to, ${props})`;
};

// Edit-mode helper: flush the face selection to verts, enter edit mode, run an operator.
const editOp = (op) => `
for v in mesh.vertices: v.select = False
for p in mesh.polygons:
    if p.select:
        for i in p.vertices: mesh.vertices[i].select = True
for e in mesh.edges: e.select = all(mesh.vertices[i].select for i in e.vertices)
bpy.context.scene.tool_settings.transform_pivot_point = 'MEDIAN_POINT'
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_mode(type='VERT')
${op}
bpy.ops.object.mode_set(mode='OBJECT')`;

const blob = () => M.icoSphere({ radius: 1, subdivisions: 3 }).displace({ noise: 'fbm', scale: 1.5, strength: 0.4, seed: 7 });

export default [
  // ---------------------------------------------------------------- SIMPLE_DEFORM
  { name: 'simple.twist.z', input: column, ours: (m) => m.simpleDeform({ mode: 'twist', angle: 1.2, axis: 'z' }), blender: sd('TWIST', 'Z', ', angle=1.2') },
  { name: 'simple.twist.y.limits', input: column, ours: (m) => m.simpleDeform({ mode: 'twist', angle: 2, axis: 'y', limits: [0.2, 0.7] }), blender: sd('TWIST', 'Y', ', angle=2, limits=(0.2, 0.7)') },
  { name: 'simple.twist.x.lock', input: bar, ours: (m) => m.simpleDeform({ mode: 'twist', angle: 1.5, axis: 'x', lock: 'y' }), blender: sd('TWIST', 'X', ', angle=1.5, lock_y=True') },
  { name: 'simple.bend.x', input: column, ours: (m) => m.simpleDeform({ mode: 'bend', angle: 1.4, axis: 'x' }), blender: sd('BEND', 'X', ', angle=1.4') },
  { name: 'simple.bend.y.limits', input: column, ours: (m) => m.simpleDeform({ mode: 'bend', angle: -2.2, axis: 'y', limits: [0.3, 0.8] }), blender: sd('BEND', 'Y', ', angle=-2.2, limits=(0.3, 0.8)') },
  { name: 'simple.bend.z', input: bar, ours: (m) => m.simpleDeform({ mode: 'bend', angle: 2.5, axis: 'z', limits: [0.1, 1] }), blender: sd('BEND', 'Z', ', angle=2.5, limits=(0.1, 1.0)') },
  { name: 'simple.taper.z.limits', input: column, ours: (m) => m.simpleDeform({ mode: 'taper', factor: 0.8, axis: 'z', limits: [0.25, 0.75] }), blender: sd('TAPER', 'Z', ', factor=0.8, limits=(0.25, 0.75)') },
  { name: 'simple.taper.x', input: bar, ours: (m) => m.simpleDeform({ mode: 'taper', factor: -0.6, axis: 'x' }), blender: sd('TAPER', 'X', ', factor=-0.6') },
  { name: 'simple.stretch.y', input: () => column().rotateX(Math.PI / 2), ours: (m) => m.stretch(0.5, 'y', { limits: [0, 0.6] }), blender: sd('STRETCH', 'Y', ', factor=0.5, limits=(0.0, 0.6)') },
  { name: 'simple.stretch.z.lock', input: column, ours: (m) => m.simpleDeform({ mode: 'stretch', factor: -0.3, axis: 'z', lock: 'x' }), blender: sd('STRETCH', 'Z', ', factor=-0.3, lock_x=True') },
  {
    name: 'simple.twist.origin+group',
    input: () => column().weight('w', (p) => Math.min(1, Math.max(0, p.z + 0.5))),
    ours: (m) => m.simpleDeform({ mode: 'twist', angle: 1, axis: 'z', origin: [0.3, -0.2, 0.5], group: 'w' }),
    blender: `
e = bpy.data.objects.new('Origin', None)
bpy.context.scene.collection.objects.link(e)
e.location = (0.3, -0.2, 0.5)
${sd('TWIST', 'Z', ", angle=1, origin=e, vertex_group='w'")}`,
  },
  // ---------------------------------------------------------------------- LATTICE
  { name: 'lattice.bspline', input: column, ours: (m) => m.lattice({ resolution: latRes, deform: latMove }), blender: latSnippet('KEY_BSPLINE') },
  { name: 'lattice.linear', input: column, ours: (m) => m.lattice({ resolution: latRes, deform: latMove, interpolation: 'linear' }), blender: latSnippet('KEY_LINEAR') },
  { name: 'lattice.catmull', input: column, ours: (m) => m.lattice({ resolution: latRes, deform: latMove, interpolation: 'catmull' }), blender: latSnippet('KEY_CATMULL_ROM') },
  { name: 'lattice.cardinal', input: column, ours: (m) => m.lattice({ resolution: latRes, deform: latMove, interpolation: 'cardinal' }), blender: latSnippet('KEY_CARDINAL') },
  // ------------------------------------------------------------------------ CURVE
  { name: 'curve.x', input: bar, ours: (m) => m.curveDeform(path, { axis: 'x' }), blender: curveSnippet('POS_X') },
  { name: 'curve.y', input: () => bar().rotateZ(Math.PI / 2), ours: (m) => m.curveDeform(path, { axis: 'y' }), blender: curveSnippet('POS_Y') },
  { name: 'curve.z', input: column, ours: (m) => m.curveDeform(path, { axis: 'z' }), blender: curveSnippet('POS_Z') },
  { name: 'curve.-x', input: bar, ours: (m) => m.curveDeform(path, { axis: '-x' }), blender: curveSnippet('NEG_X') },
  { name: 'curve.-y', input: () => bar().rotateZ(Math.PI / 2), ours: (m) => m.curveDeform(path, { axis: '-y' }), blender: curveSnippet('NEG_Y') },
  { name: 'curve.-z', input: column, ours: (m) => m.curveDeform(path, { axis: '-z' }), blender: curveSnippet('NEG_Z') },
  { name: 'curve.x.bounds', input: bar, ours: (m) => m.curveDeform(path, { axis: 'x', bounds: true }), blender: curveSnippet('POS_X', 'cu.use_deform_bounds = True') },
  { name: 'curve.x.stretch', input: bar, ours: (m) => m.curveDeform(path, { axis: 'x', stretch: true }), blender: curveSnippet('POS_X', 'cu.use_stretch = True\ncu.use_deform_bounds = True') },
  { name: 'curve.x.cyclic', input: bar, ours: (m) => m.curveDeform(path, { axis: 'x', closed: true }), blender: curveSnippet('POS_X', 'sp.use_cyclic_u = True') },
  { name: 'curve.x.radius', input: bar, ours: (m) => m.curveDeform(path, { axis: 'x', radius: (t, i) => 1 - 0.15 * i }), blender: curveSnippet('POS_X', 'for i, p in enumerate(sp.points):\n    p.radius = 1 - 0.15 * i') },
  { name: 'curve.x.tilt', input: bar, ours: (m) => m.curveDeform(path, { axis: 'x', twist: (t, i) => 0.3 * i }), blender: curveSnippet('POS_X', 'for i, p in enumerate(sp.points):\n    p.tilt = 0.3 * i') },
  {
    name: 'curve.x.radius+tilt',
    input: bar,
    ours: (m) => m.curveDeform(path, { axis: 'x', radius: (t, i) => 1 - 0.15 * i, twist: (t, i) => 0.3 * i }),
    blender: curveSnippet('POS_X', 'for i, p in enumerate(sp.points):\n    p.radius = 1 - 0.15 * i\n    p.tilt = 0.3 * i'),
  },
  // ------------------------------------------------------------------- SHRINKWRAP
  { name: 'shrinkwrap.nearest', input: () => M.icoSphere({ radius: 1.5, subdivisions: 2 }), ours: (m) => m.shrinkwrap(target()), blender: swSnippet("wrap_method='NEAREST_SURFACEPOINT'"), volume: false },
  { name: 'shrinkwrap.nearest.offset', input: () => M.icoSphere({ radius: 1.5, subdivisions: 2 }), ours: (m) => m.shrinkwrap(target(), { offset: 0.1 }), blender: swSnippet("wrap_method='NEAREST_SURFACEPOINT', offset=0.1"), volume: false },
  { name: 'shrinkwrap.nearest.outside', input: () => M.icoSphere({ radius: 0.9, subdivisions: 2 }), ours: (m) => m.shrinkwrap(target(), { offset: 0.05, keepAbove: true }), blender: swSnippet("wrap_method='NEAREST_SURFACEPOINT', offset=0.05, wrap_mode='OUTSIDE_SURFACE'"), volume: false },
  { name: 'shrinkwrap.vertex', input: () => M.icoSphere({ radius: 1.4, subdivisions: 1 }), ours: (m) => m.shrinkwrap(target(), { mode: 'vertex' }), blender: swSnippet("wrap_method='NEAREST_VERTEX'"), volume: false },
  { name: 'shrinkwrap.project.-z', input: () => grid(10, 1.6).translate(0, 0, 2), ours: (m) => m.shrinkwrap(target(), { mode: 'project', axis: '-z' }), blender: swSnippet("wrap_method='PROJECT', use_project_z=True, use_negative_direction=True, use_positive_direction=False"), volume: false },
  { name: 'shrinkwrap.project.z.both', input: () => grid(10, 1.6).translate(0, 0, 0.2), ours: (m) => m.shrinkwrap(target(), { mode: 'project', axis: 'z', both: true }), blender: swSnippet("wrap_method='PROJECT', use_project_z=True, use_negative_direction=True, use_positive_direction=True"), volume: false },
  { name: 'shrinkwrap.project.normal', input: () => M.icoSphere({ radius: 0.5, subdivisions: 2 }), ours: (m) => m.shrinkwrap(target(), { mode: 'normal' }), blender: swSnippet("wrap_method='PROJECT'"), volume: false },
  // ------------------------------------------------------------- LAPLACIANSMOOTH
  { name: 'laplacian.blob', input: blob, ours: (m) => m.laplacianSmooth({ iterations: 3, lambda: 1.5 }), blender: `modifier('LAPLACIANSMOOTH', iterations=3, lambda_factor=1.5)` },
  { name: 'laplacian.blob.novol', input: blob, ours: (m) => m.laplacianSmooth({ iterations: 3, lambda: 1.5, preserveVolume: false }), blender: `modifier('LAPLACIANSMOOTH', iterations=3, lambda_factor=1.5, use_volume_preserve=False)`, volume: false },
  { name: 'laplacian.blob.1', input: blob, ours: (m) => m.laplacianSmooth({ iterations: 1, lambda: 1.5 }), blender: `modifier('LAPLACIANSMOOTH', iterations=1, lambda_factor=1.5)` },
  { name: 'laplacian.blob.raw', input: blob, ours: (m) => m.laplacianSmooth({ iterations: 2, lambda: 0.8, normalized: false, preserveVolume: false }), blender: `modifier('LAPLACIANSMOOTH', iterations=2, lambda_factor=0.8, use_normalized=False, use_volume_preserve=False)` },
  { name: 'laplacian.quads.open', input: () => grid(8).warp((p) => { p.z = 0.3 * Math.sin(p.x * 3) * Math.cos(p.y * 2); }), ours: (m) => m.laplacianSmooth({ iterations: 2, lambda: 2, lambdaBorder: 0.5, preserveVolume: false }), blender: `modifier('LAPLACIANSMOOTH', iterations=2, lambda_factor=2, lambda_border=0.5, use_volume_preserve=False)`, volume: false },
  { name: 'laplacian.negative.xy', input: blob, ours: (m) => m.laplacianSmooth({ iterations: 1, lambda: -0.5, axes: 'xy', preserveVolume: false }), blender: `modifier('LAPLACIANSMOOTH', iterations=1, lambda_factor=-0.5, use_z=False, use_volume_preserve=False)` },
  // ------------------------------------------------------------------------- CAST
  { name: 'cast.sphere', input: () => M.box({ size: 2, segments: 4 }), ours: (m) => m.cast(0.7), blender: `modifier('CAST', cast_type='SPHERE', factor=0.7)` },
  // ------------------------------------------------------------------------- WAVE
  { name: 'wave.both', input: () => grid(16, 6), ours: (m) => m.wave({ up: 'z', time: 1 }), blender: `modifier('WAVE')`, volume: false },
  { name: 'wave.x.falloff', input: () => grid(16, 6), ours: (m) => m.wave({ up: 'z', axis: 'x', time: 1, height: 0.8, width: 0.7, narrowness: 2, speed: -0.4, falloff: 2.5, start: [0.5, -0.3], cyclic: false }), blender: `modifier('WAVE', use_y=False, height=0.8, width=0.7, narrowness=2, speed=-0.4, falloff_radius=2.5, start_position_x=0.5, start_position_y=-0.3, use_cyclic=False)`, volume: false },
  { name: 'wave.normals', input: () => M.icoSphere({ radius: 1, subdivisions: 3 }), ours: (m) => m.wave({ up: 'z', time: 1, normals: true, height: 0.2 }), blender: `modifier('WAVE', use_normal=True, height=0.2)` },
  // -------------------------------------------------------------- edit transforms
  {
    name: 'shear.top', input: () => M.box({ size: 2, segments: 2 }).select((f) => f.center().z > 0),
    ours: (m) => m.shear(0.4, 'z', 'x'),
    blender: `
def op(bm):
    vs = list({v for f in bm.faces if f.select for v in f.verts})
    c = sum((v.co for v in vs), Vector()) / len(vs)
    bmesh.ops.transform(bm, matrix=mathutils.Matrix.Shear('XY', 4, (0.4, 0)), verts=vs, space=mathutils.Matrix.Translation(-c))
edit(op)`,
  },
  { name: 'tosphere.box', input: () => M.box({ size: [2, 1.4, 1], segments: 3 }), ours: (m) => m.toSphere(0.6), blender: editOp('bpy.ops.transform.tosphere(value=0.6)') },
  { name: 'tosphere.partial', input: () => M.box({ size: 2, segments: 3 }).select((f) => f.center().x > 0.3), ours: (m) => m.toSphere(0.8), blender: editOp('bpy.ops.transform.tosphere(value=0.8)') },
  { name: 'shrinkfatten.blob', input: blob, ours: (m) => m.shrinkFatten(0.15), blender: editOp('bpy.ops.transform.shrink_fatten(value=0.15)') },
  { name: 'shrinkfatten.even', input: () => M.box({ size: 2, segments: 2 }).select((f) => f.center().z > 0.5 || f.center().x > 0.5), ours: (m) => m.shrinkFatten(0.3, { even: true }), blender: editOp('bpy.ops.transform.shrink_fatten(value=0.3, use_even_offset=True)') },
  { name: 'pushpull.partial', input: () => M.box({ size: 2, segments: 3 }).select((f) => f.center().x > 0.3), ours: (m) => m.pushPull(-0.3), blender: editOp('bpy.ops.transform.push_pull(value=-0.3)') },
  { name: 'shrinkfatten.partial', input: () => M.box({ size: 2, segments: 3 }).select((f) => f.center().x > 0.3), ours: (m) => m.shrinkFatten(0.2), blender: editOp('bpy.ops.transform.shrink_fatten(value=0.2)') },
  { name: 'pushpull.box', input: () => M.box({ size: [2, 1, 1.5], segments: 2 }), ours: (m) => m.pushPull(0.25), blender: editOp('bpy.ops.transform.push_pull(value=0.25)') },
  {
    name: 'proportional.smooth', input: () => grid(12, 4).select((f) => f.center().distanceTo(M.vec3([0.2, 0.2, 0])) < 0.3),
    ours: (m) => m.proportional({ radius: 1.5, falloff: 'smooth' }, { translate: [0, 0, 1] }),
    blender: editOp("bpy.ops.transform.translate(value=(0, 0, 1), use_proportional_edit=True, proportional_edit_falloff='SMOOTH', proportional_size=1.5)"), volume: false,
  },
  {
    name: 'proportional.sphere.cb', input: () => grid(12, 4).select((f) => f.center().distanceTo(M.vec3([0.2, 0.2, 0])) < 0.3),
    ours: (m) => m.proportional({ radius: 1.2, falloff: 'sphere' }, (s) => s.moveSel([0.2, 0, 0.7])),
    blender: editOp("bpy.ops.transform.translate(value=(0.2, 0, 0.7), use_proportional_edit=True, proportional_edit_falloff='SPHERE', proportional_size=1.2)"), volume: false,
  },
  {
    name: 'proportional.rotate', input: () => grid(12, 4).select((f) => f.center().distanceTo(M.vec3([0.2, 0.2, 0])) < 0.3),
    ours: (m) => m.proportional({ radius: 1.5, falloff: 'linear' }, { rotate: ['x', 0.8] }),
    blender: editOp("bpy.ops.transform.rotate(value=0.8, orient_axis='X', orient_type='GLOBAL', use_proportional_edit=True, proportional_edit_falloff='LINEAR', proportional_size=1.5)"), volume: false,
  },
];
