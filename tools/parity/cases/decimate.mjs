// Parity cases for decimate / unsubdivide / remesh / metaballs. Decimation and remeshing are
// not vertex-exact algorithms, so most cases compare surfaces (counts: false) with a distance
// tolerance relative to the bounding-box diagonal, plus the relative volume.
// Note: when the vertex and face counts happen to agree (decimate hits the same triangle target
// as Blender) tools/parity.mjs compares nearest *vertices* instead of surfaces, which measures
// vertex placement differences rather than shape error; the decimate tolerances allow for that.
// Errors against the input surface (ours vs Blender) are in docs/modeler-decimate.md.
import * as M from '../../../src/modeler/index.js';

const rock = () => M.icoSphere({ radius: 1, subdivisions: 3 }).displace({ noise: 'ridged', scale: 1.1, strength: 0.4, seed: 4 });
const wavyGrid = () => M.plane({ size: 2, segments: 16 }).warp((p) => { p.y = 0.25 * Math.sin(p.x * 3) * Math.cos(p.z * 2); });
const noUV = (m) => { for (const f of m.faces) f.uv = null; return m; }; // Blender's side gets no UVs (no seams)
const blobs = () => M.merge(
  M.uvSphere({ radius: 0.8, segments: 24, rings: 12 }),
  M.uvSphere({ radius: 0.6, segments: 24, rings: 12 }).translate(0.9, 0.3, 0),
  M.box({ size: [0.5, 1.6, 0.5] }).translate(-0.5, 0.4, 0.2),
);

// Metaballs: Blender builds them from a metaball object converted to a mesh.
const metaBlender = (elements, res) => `
for o in list(bpy.context.scene.objects):
    o.select_set(False)
mb = bpy.data.metaballs.new('mb')
mb.resolution = ${res}
mb.render_resolution = ${res}
mb.threshold = 0.6
for (kind, co, r, extra) in ${JSON.stringify(elements.map((e) => [e.type.toUpperCase(), e.p, e.radius, e.size || null])).replace(/null/g, 'None')}:
    el = mb.elements.new()
    el.type = 'BALL' if kind == 'BALL' else ('CAPSULE' if kind == 'CAPSULE' else ('ELLIPSOID' if kind == 'ELLIPSOID' else 'CUBE'))
    el.co = co
    el.radius = r
    el.stiffness = 2
    if extra:
        el.size_x, el.size_y, el.size_z = extra
mo = bpy.data.objects.new('meta', mb)
bpy.context.scene.collection.objects.link(mo)
bpy.context.view_layer.objects.active = mo
mo.select_set(True)
bpy.ops.object.convert(target='MESH')
result = bpy.context.view_layer.objects.active`;

const metaElements = [
  { type: 'ball', p: [0, 0, 0], radius: 1 },
  { type: 'ball', p: [0.9, 0.2, 0], radius: 0.8 },
  { type: 'ellipsoid', p: [-0.6, 0, 0.3], radius: 0.8, size: [1.4, 0.6, 1] },
];

export default [
  {
    name: 'decimate.rock.ratio-0.25',
    input: rock,
    ours: (m) => m.decimate(0.25),
    blender: `modifier('DECIMATE', ratio=0.25)`,
    counts: false, dist: 0.08, volume: 0.02,
  },
  {
    name: 'decimate.rock.ratio-0.05',
    input: rock,
    ours: (m) => m.decimate(0.05),
    blender: `modifier('DECIMATE', ratio=0.05)`,
    counts: false, dist: 0.2, volume: 0.03,
  },
  {
    name: 'decimate.open-grid.ratio-0.2',
    input: wavyGrid,
    ours: (m) => m.decimate(0.2),
    blender: `modifier('DECIMATE', ratio=0.2)`,
    counts: false, dist: 0.03, volume: false,
  },
  {
    name: 'decimate.symmetric.ratio-0.3',
    input: () => noUV(M.uvSphere({ radius: 1, segments: 24, rings: 12 }).scale(1.4, 0.8, 1).displace({ strength: 0.1, scale: 2, seed: 2 })
      .bisect({ normal: [1, 0, 0], clear: 'below', fill: false }).mirror('x')),
    ours: (m) => m.decimate({ ratio: 0.3, symmetry: 'x' }),
    blender: `modifier('DECIMATE', ratio=0.3, use_symmetry=True, symmetry_axis='X')`,
    counts: false, dist: 0.08, volume: 0.03,
  },
  // Blender's Un-Subdivide needs two iterations per subdivision level; ours undoes one level per
  // iteration. (On open grids Blender's pattern search differs, so only closed meshes are compared.)
  {
    name: 'unsubdivide.cube.cc2-1level',
    input: () => M.box({ size: 2 }).subsurf(2),
    ours: (m) => m.unsubdivide(1),
    blender: `modifier('DECIMATE', decimate_type='UNSUBDIV', iterations=2)`,
    dist: 1e-4, volume: 1e-3,
  },
  {
    name: 'unsubdivide.cube.cc2-2levels',
    input: () => M.box({ size: 2 }).subsurf(2),
    ours: (m) => m.unsubdivide(2),
    blender: `modifier('DECIMATE', decimate_type='UNSUBDIV', iterations=4)`,
    dist: 1e-4, volume: 1e-3,
  },
  {
    name: 'remesh.voxel.sphere',
    input: () => M.uvSphere({ radius: 1, segments: 32, rings: 16 }),
    ours: (m) => m.remesh({ voxel: 0.1 }),
    blender: `modifier('REMESH', mode='VOXEL', voxel_size=0.1)`,
    counts: false, dist: 0.02, volume: 0.01,
  },
  {
    name: 'remesh.voxel.union-of-shells',
    input: blobs,
    ours: (m) => m.remesh({ voxel: 0.06 }),
    blender: `modifier('REMESH', mode='VOXEL', voxel_size=0.06)`,
    counts: false, dist: 0.02, volume: 0.01,
  },
  {
    name: 'remesh.voxel.rock-coarse',
    input: rock,
    ours: (m) => m.remesh({ voxel: 0.15 }),
    blender: `modifier('REMESH', mode='VOXEL', voxel_size=0.15)`,
    counts: false, dist: 0.04, volume: 0.03,
  },
  {
    name: 'metaballs.three-elements',
    input: () => M.box({ size: 0.1 }),
    ours: () => M.metaballs(metaElements, { resolution: 0.1 }),
    blender: metaBlender(metaElements, 0.1),
    counts: false, dist: 0.03, volume: 0.03,
  },
  {
    name: 'metaballs.single-ball',
    input: () => M.box({ size: 0.1 }),
    ours: () => M.metaballs([{ type: 'ball', p: [0, 0, 0], radius: 2 }], { resolution: 0.2 }),
    blender: metaBlender([{ type: 'ball', p: [0, 0, 0], radius: 2 }], 0.2),
    counts: false, dist: 0.02, volume: 0.02,
  },
];
