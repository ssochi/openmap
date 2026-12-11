// Parity cases for the core operators. `input` builds the mesh both sides start from,
// `ours` applies our operator, `blender` is the equivalent Python (see ../blender_run.py).
import * as M from '../../../src/modeler/index.js';

const cube = () => M.box({ size: 2 });

export default [
  {
    name: 'subsurf.cube.simple',
    input: cube,
    ours: (m) => m.subsurf(2, { simple: true }),
    blender: `modifier('SUBSURF', subdivision_type='SIMPLE', levels=2)`,
  },
  {
    name: 'subsurf.cube.cc2',
    input: cube,
    ours: (m) => m.subsurf(2),
    blender: `modifier('SUBSURF', levels=2, use_limit_surface=False)`,
  },
  {
    name: 'subsurf.cube.creased-top',
    input: () => cube().select({ normal: [0, 1, 0] }).markEdges({ crease: 1 }, 'faceSel'),
    ours: (m) => m.subsurf(2),
    blender: `modifier('SUBSURF', levels=2, use_limit_surface=False)`,
  },
  {
    name: 'subsurf.cube.crease-0.5',
    input: () => cube().markEdges({ crease: 0.5 }, 'all'),
    ours: (m) => m.subsurf(3),
    blender: `modifier('SUBSURF', levels=3, use_limit_surface=False)`,
    dist: 0.02,
  },
  {
    name: 'subsurf.open-grid',
    input: () => M.plane({ size: 2, segments: 3 }).warp((p) => { p.y = 0.3 * Math.sin(p.x * 2) * Math.cos(p.z * 2); }),
    ours: (m) => m.subsurf(2),
    blender: `modifier('SUBSURF', levels=2, use_limit_surface=False, boundary_smooth='ALL')`,
    volume: false,
  },
  {
    name: 'solidify.grid',
    input: () => M.plane({ size: 2, segments: 2 }).warp((p) => { p.y = 0.2 * p.x * p.x; }),
    ours: (m) => m.solidify({ thickness: 0.2 }),
    blender: `modifier('SOLIDIFY', thickness=0.2, offset=-1)`,
    dist: 0.02,
  },
  {
    name: 'bevel.cube.1seg',
    input: cube,
    ours: (m) => m.bevel({ width: 0.2 }),
    blender: `modifier('BEVEL', width=0.2, segments=1, limit_method='ANGLE', offset_type='OFFSET')`,
  },
  {
    name: 'extrude.top',
    input: () => cube().select({ normal: [0, 1, 0] }),
    ours: (m) => m.extrude(0.5),
    blender: `
def op(bm):
    faces = [f for f in bm.faces if f.select]
    geom = bmesh.ops.extrude_face_region(bm, geom=faces)['geom']
    bmesh.ops.translate(bm, verts=[g for g in geom if isinstance(g, bmesh.types.BMVert)], vec=(0, 0.5, 0))
    bmesh.ops.delete(bm, geom=faces, context='FACES')  # the interior face the E key removes
edit(op)`,
  },
  {
    name: 'inset.top',
    input: () => cube().select({ normal: [0, 1, 0] }),
    ours: (m) => m.inset(0.3),
    blender: `edit(lambda bm: bmesh.ops.inset_region(bm, faces=[f for f in bm.faces if f.select], thickness=0.3, use_even_offset=True))`,
  },
  {
    name: 'mirror.half-box',
    input: () => M.box({ size: [1, 2, 2] }).translate(0.5, 0, 0).select({ normal: [-1, 0, 0] }).deleteSel(),
    ours: (m) => m.mirror('x'),
    blender: `modifier('MIRROR', use_axis=(True, False, False), use_clip=True, merge_threshold=0.001)`,
  },
];
