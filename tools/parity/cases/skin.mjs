// Parity cases for skin(), wireframe() and bezier()/nurbs() curve evaluation.
// Topology differs from Blender's Skin modifier (different joint triangulation), so these
// compare surfaces (`counts: false`) with a tolerance relative to the bounding-box diagonal.
import * as M from '../../../src/modeler/index.js';

const dummy = () => M.box({ size: 0.01 });

/** Python that builds `graph` as an edge-only mesh with a Skin modifier (result = new object). */
function blenderSkin(graph, { subsurf = 0 } = {}) {
  const verts = graph.nodes.map((n) => n.p);
  const radii = graph.nodes.map((n) => (Array.isArray(n.r) ? n.r : [n.r, n.r]));
  const edges = graph.edges.map((e) => [e[0], e[1]]);
  return `
me2 = bpy.data.meshes.new('skel')
me2.from_pydata(${JSON.stringify(verts)}, ${JSON.stringify(edges)}, [])
obj2 = bpy.data.objects.new('skel', me2)
bpy.context.scene.collection.objects.link(obj2)
mod = obj2.modifiers.new('Skin', 'SKIN')
for i, r in enumerate(${JSON.stringify(radii)}):
    me2.skin_vertices[0].data[i].radius = r
${subsurf ? `m2 = obj2.modifiers.new('Sub', 'SUBSURF'); m2.levels = ${subsurf}; m2.use_limit_surface = False` : ''}
result = obj2`;
}

const skinCase = (name, build, { subsurf = 0, dist = 0.06, volume = 0.3 } = {}) => {
  const g = build();
  return {
    name: `skin.${name}${subsurf ? `.sub${subsurf}` : ''}`,
    input: dummy,
    ours: () => M.skin(g, { subsurf, jointRadius: 'node' }),
    blender: blenderSkin(g, { subsurf }),
    counts: false, dist, volume,
  };
};

const edgeGraph = () => { const s = M.skeleton(); s.chain([[0, 0, 0], [0, 1, 0]], 0.2); return s; };
const yGraph = () => {
  const s = M.skeleton();
  const a = s.node([0, 0, 0], 0.2), b = s.node([0, 1, 0], 0.2);
  s.link(a, b);
  s.branch(b, [[0.7, 1.7, 0]], 0.15);
  s.branch(b, [[-0.7, 1.7, 0.1]], 0.15);
  return s;
};
const bentGraph = () => { const s = M.skeleton(); s.chain([[0, 0, 0], [0.2, 1, 0], [0.7, 1.8, 0.2], [1.5, 2.3, 0.5]], [0.25, 0.2, 0.15, 0.1]); return s; };
const crossGraph = () => {
  const s = M.skeleton();
  const c = s.node([0, 1, 0], 0.2);
  for (const d of [[1, 1, 0], [-1, 1, 0], [0, 2, 0], [0, 0, 0], [0, 1, 1]]) s.branch(c, [d], 0.15);
  return s;
};
const treeGraph = () => {
  const s = M.skeleton();
  const trunk = s.chain([[0, 0, 0], [0, 0.8, 0], [0.1, 1.6, 0]], [0.3, 0.25, 0.2]);
  s.branch(trunk[1], [[0.6, 1.3, 0.1], [1.1, 1.6, 0.2]], [0.12, 0.08]);
  s.branch(trunk[2], [[-0.5, 2.2, 0], [-0.8, 2.7, -0.2]], [0.12, 0.07]);
  s.branch(trunk[2], [[0.3, 2.4, 0.3]], 0.1);
  return s;
};

const curveCase = (name, ours, blender, dist = 2e-3) => ({
  name, input: dummy, counts: false, dist, volume: false,
  // Both sides become a strip of triangles (i, i+1, i+2) over the evaluated points, so equal
  // sample counts compare point by point.
  ours: () => { const pts = ours(); return M.PolyMesh.fromData(pts.map((p) => [p.x, p.y, p.z]), pts.slice(2).map((_, i) => [i, i + 1, i + 2])); },
  blender: `${blender}
dg = bpy.context.evaluated_depsgraph_get()
ev = obj2.evaluated_get(dg).to_mesh()
pts = [tuple(v.co) for v in ev.vertices]
me3 = bpy.data.meshes.new('pts')
me3.from_pydata(pts, [], [(i, i + 1, i + 2) for i in range(len(pts) - 2)])
obj3 = bpy.data.objects.new('pts', me3); bpy.context.scene.collection.objects.link(obj3)
result = obj3`,
});

const bezierPts = [[0, 0, 0], [1, 0.5, 0], [2, 0, 0.5], [3, 1, 0]];
const bezierPy = (cyclic) => `
cu = bpy.data.curves.new('c', 'CURVE'); cu.dimensions = '3D'; cu.resolution_u = 12
sp = cu.splines.new('BEZIER'); sp.bezier_points.add(${bezierPts.length - 1}); sp.use_cyclic_u = ${cyclic ? 'True' : 'False'}
for bp, p in zip(sp.bezier_points, ${JSON.stringify(bezierPts)}):
    bp.co = p; bp.handle_left_type = 'AUTO'; bp.handle_right_type = 'AUTO'
obj2 = bpy.data.objects.new('c', cu); bpy.context.scene.collection.objects.link(obj2)`;
const nurbsPts = [[0, 0, 0], [1, 1, 0], [2, -0.5, 0.5], [3, 0.5, 1], [4, 0, 0]];
const nurbsPy = (order, endpoint, cyclic, weights = null) => `
cu = bpy.data.curves.new('c', 'CURVE'); cu.dimensions = '3D'; cu.resolution_u = 12
sp = cu.splines.new('NURBS'); sp.points.add(${nurbsPts.length - 1})
for pt, p, w in zip(sp.points, ${JSON.stringify(nurbsPts)}, ${JSON.stringify(weights || nurbsPts.map(() => 1))}):
    pt.co = (p[0], p[1], p[2], w)
sp.order_u = ${order}; sp.use_endpoint_u = ${endpoint ? 'True' : 'False'}; sp.use_cyclic_u = ${cyclic ? 'True' : 'False'}
obj2 = bpy.data.objects.new('c', cu); bpy.context.scene.collection.objects.link(obj2)`;

const bevelPy = `
cu = bpy.data.curves.new('c', 'CURVE'); cu.dimensions = '3D'; cu.resolution_u = 12
sp = cu.splines.new('BEZIER'); sp.bezier_points.add(${bezierPts.length - 1})
for bp, p in zip(sp.bezier_points, ${JSON.stringify(bezierPts)}):
    bp.co = p; bp.handle_left_type = 'AUTO'; bp.handle_right_type = 'AUTO'
cu.bevel_depth = 0.1; cu.bevel_resolution = 2; cu.use_fill_caps = True
obj2 = bpy.data.objects.new('c', cu); bpy.context.scene.collection.objects.link(obj2)
result = obj2`;
const vectorPts = [{ p: [0, 0, 0], type: 'vector' }, { p: [1, 1, 0], type: 'vector' }, [2, 0, 0.5], { p: [3, 1, 0], left: [2.5, 1.5, 0], right: [3.5, 0.5, 0] }];
const vectorPy = `
cu = bpy.data.curves.new('c', 'CURVE'); cu.dimensions = '3D'; cu.resolution_u = 8
sp = cu.splines.new('BEZIER'); sp.bezier_points.add(3)
b = sp.bezier_points
b[0].co = (0, 0, 0); b[0].handle_left_type = 'VECTOR'; b[0].handle_right_type = 'VECTOR'
b[1].co = (1, 1, 0); b[1].handle_left_type = 'VECTOR'; b[1].handle_right_type = 'VECTOR'
b[2].co = (2, 0, 0.5); b[2].handle_left_type = 'AUTO'; b[2].handle_right_type = 'AUTO'
b[3].co = (3, 1, 0); b[3].handle_left_type = 'FREE'; b[3].handle_right_type = 'FREE'
b[3].handle_left = (2.5, 1.5, 0); b[3].handle_right = (3.5, 0.5, 0)
obj2 = bpy.data.objects.new('c', cu); bpy.context.scene.collection.objects.link(obj2)`;

export default [
  skinCase('edge', edgeGraph),
  skinCase('y', yGraph),
  skinCase('y', yGraph, { subsurf: 2 }),
  skinCase('bent', bentGraph),
  skinCase('bent', bentGraph, { subsurf: 2 }),
  skinCase('cross5', crossGraph),
  skinCase('tree', treeGraph),
  skinCase('tree', treeGraph, { subsurf: 2 }),
  {
    name: 'wireframe.cube', input: () => M.box({ size: 2 }),
    ours: (m) => m.wireframe({ thickness: 0.2 }),
    blender: `modifier('WIREFRAME', thickness=0.2, use_even_offset=True, use_boundary=True, use_replace=True)`,
    dist: 1e-3, volume: 0.01,
  },
  {
    name: 'wireframe.grid-boundary', input: () => M.plane({ size: 2, segments: 3 }).warp((p) => { p.y = 0.2 * p.x * p.z; }),
    ours: (m) => m.wireframe({ thickness: 0.1 }),
    blender: `modifier('WIREFRAME', thickness=0.1, use_even_offset=True, use_boundary=True, use_replace=True)`,
    dist: 0.01, volume: 0.02,
  },
  {
    name: 'wireframe.ico', input: () => M.icoSphere({ radius: 1, subdivisions: 1 }),
    ours: (m) => m.wireframe({ thickness: 0.08, offset: -1 }),
    blender: `modifier('WIREFRAME', thickness=0.08, offset=-1, use_even_offset=True, use_boundary=True, use_replace=True)`,
    dist: 0.01, volume: 0.02,
  },
  curveCase('bezier.auto.open', () => M.bezier(bezierPts, { resolution: 12 }), bezierPy(false)),
  curveCase('bezier.auto.cyclic', () => M.bezier(bezierPts, { resolution: 12, closed: true }), bezierPy(true)),
  curveCase('bezier.vector+free', () => M.bezier(vectorPts, { resolution: 8 }), vectorPy),
  {
    name: 'curveMesh.bevel', input: dummy, counts: false, dist: 0.01, volume: 0.02,
    ours: () => M.curveMesh(M.bezier(bezierPts, { resolution: 12 }), { radius: 0.1, sides: 8 }),
    blender: bevelPy,
  },
  curveCase('nurbs.o4', () => M.nurbs(nurbsPts, { order: 4, resolution: 12 }), nurbsPy(4, false, false)),
  curveCase('nurbs.o3.endpoint', () => M.nurbs(nurbsPts, { order: 3, resolution: 12, endpoint: true }), nurbsPy(3, true, false)),
  curveCase('nurbs.o4.cyclic', () => M.nurbs(nurbsPts, { order: 4, resolution: 12, closed: true }), nurbsPy(4, false, true)),
  curveCase('nurbs.o4.endpoint.weights', () => M.nurbs(nurbsPts, { order: 4, resolution: 12, endpoint: true, weights: [1, 3, 0.5, 2, 1] }), nurbsPy(4, true, false, [1, 3, 0.5, 2, 1])),
];
