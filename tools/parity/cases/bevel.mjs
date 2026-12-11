// Parity cases for bevel(): our port against Blender's Bevel modifier / bmesh.ops.bevel over a
// matrix of meshes x segments x profiles. Run with `node tools/parity.mjs bevel`.
import * as M from '../../../src/modeler/index.js';

const cube = () => M.box({ size: 2 });
const slab = () => M.box({ size: [2, 1, 1.5], segments: 2 }); // flat subdivisions: in-line welds
const cyl = () => M.cylinder({ radius: 1, height: 2, segments: 16 }); // rim edges only (22.5 deg sides)
const pyramid = () => M.cone({ radius: 1, height: 1.5, segments: 4 }); // valence-4 apex
const ico = () => M.icoSphere({ radius: 1, subdivisions: 0, smooth: false }); // valence-5 corners
const prism = (pts, h) => {
  // Extruded polygon (pts counter-clockwise seen from +Y), y in [0, h].
  const n = pts.length;
  const pos = [...pts.map(([x, z]) => [x, h, z]), ...pts.map(([x, z]) => [x, 0, z])];
  const top = [...pts.keys()];
  const faces = [top, top.map((i) => i + n).reverse()];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push([j, i, i + n, j + n]); }
  return M.PolyMesh.fromData(pos, faces);
};
// L-shaped prism: one reflex (concave) vertical edge.
const lShape = () => prism([[0, 0], [0, 2], [2, 2], [2, 1], [1, 1], [1, 0]], 1);

const mod = (o) => {
  const props = [`width=${o.width}`, `segments=${o.segments ?? 1}`, `profile=${o.profile ?? 0.5}`,
    `limit_method='${o.limit ?? 'ANGLE'}'`, `affect='${o.affect ?? 'EDGES'}'`, `offset_type='${o.type ?? 'OFFSET'}'`];
  if (o.miter) props.push(`miter_outer='${o.miter}'`, `miter_inner='${o.miterInner ?? 'MITER_SHARP'}'`);
  return `modifier('BEVEL', ${props.join(', ')})`;
};
/**
 * bmesh.ops.bevel on an edge selection (Blender's Ctrl+B). Every edge starts selected on the
 * Blender side, so the selection travels as a bevel weight too (see selEdges).
 */
const opSelected = (o) => `
def op(bm):
    w = bm.edges.layers.float.get('bevel_weight_edge')
    edges = [e for e in bm.edges if e[w] > 0]
    verts = list({v for e in edges for v in e.verts})
    bmesh.ops.bevel(bm, geom=edges + verts, offset=${o.width}, offset_type='${o.type ?? 'OFFSET'}', segments=${o.segments ?? 1},
                    profile=${o.profile ?? 0.5}, affect='EDGES', clamp_overlap=True, loop_slide=True)
edit(op)`;

const cases = [];
const add = (name, input, ours, blender, extra = {}) => cases.push({ name: `bevel.${name}`, input, ours, blender, ...extra });

// Keep the original single-segment cube case name.
add('cube.1seg', cube, (m) => m.bevel({ width: 0.2 }), mod({ width: 0.2 }));

const shapes = [
  ['cube', cube, 0.2],
  ['slab', slab, 0.15],
  ['cyl', cyl, 0.1],
  ['lshape', lShape, 0.15],
  ['pyramid', pyramid, 0.12],
  ['ico', ico, 0.1],
];
for (const [label, input, width] of shapes) {
  for (const seg of [1, 2, 3, 4]) {
    for (const profile of [0.5, 0.7]) {
      if (seg === 1 && profile !== 0.5) continue;
      if (label === 'cube' && seg === 1) continue;
      const limit = label === 'ico' ? 'all' : 'angle';
      add(`${label}.s${seg}.p${profile}`, input, (m) => m.bevel({ width, segments: seg, profile, limit }),
        mod({ width, segments: seg, profile, limit: limit === 'all' ? 'NONE' : 'ANGLE' }));
    }
  }
}

// Profiles at the special exponents.
for (const profile of [0.25, 1, 0.15, 0]) {
  add(`cube.s3.p${profile}`, cube, (m) => m.bevel({ width: 0.2, segments: 3, profile }), mod({ width: 0.2, segments: 3, profile }));
  add(`cube.s4.p${profile}`, cube, (m) => m.bevel({ width: 0.2, segments: 4, profile }), mod({ width: 0.2, segments: 4, profile }));
}
add('cube.s6', cube, (m) => m.bevel({ width: 0.3, segments: 6 }), mod({ width: 0.3, segments: 6 }));
add('cube.s5.p0.6', cube, (m) => m.bevel({ width: 0.3, segments: 5, profile: 0.6 }), mod({ width: 0.3, segments: 5, profile: 0.6 }));

// Width types.
for (const [type, w] of [['width', 0.2], ['depth', 0.1], ['percent', 10], ['absolute', 0.2]]) {
  add(`cube.${type}.s2`, cube, (m) => m.bevel({ width: w, segments: 2, widthType: type }), mod({ width: w, segments: 2, type: type.toUpperCase() }));
  add(`lshape.${type}`, lShape, (m) => m.bevel({ width: w, widthType: type }), mod({ width: w, type: type.toUpperCase() }));
}

// Clamp overlap: a width larger than half the shortest edge.
add('cube.clamp', cube, (m) => m.bevel({ width: 1.5, segments: 2 }), mod({ width: 1.5, segments: 2 }));
add('slab.clamp', () => M.box({ size: [2, 0.3, 1] }), (m) => m.bevel({ width: 0.5, segments: 3 }), mod({ width: 0.5, segments: 3 }));

// Selected edges that end mid-mesh (terminal edges) and chains.
const selEdges = (m, pred) => m.selectEdges(pred).markEdges({ bevel: 1 }, 'selected');
const selCube = (pred) => () => selEdges(cube(), pred);
const oneEdge = (e) => e.a.p.y > 0.9 && e.b.p.y > 0.9 && e.a.p.z > 0.9 && e.b.p.z > 0.9;
const twoEdges = (e) => e.a.p.y > 0.9 && e.b.p.y > 0.9 && (e.a.p.z > 0.9 && e.b.p.z > 0.9 || e.a.p.x > 0.9 && e.b.p.x > 0.9);
const topRing = (e) => e.a.p.y > 0.9 && e.b.p.y > 0.9;
for (const [label, pred] of [['one', oneEdge], ['two', twoEdges], ['ring', topRing]]) {
  for (const seg of [1, 3]) {
    add(`sel.${label}.s${seg}`, selCube(pred), (m) => m.bevel({ width: 0.25, segments: seg, limit: 'selected' }), opSelected({ width: 0.25, segments: seg }));
  }
}
// A terminal edge on a subdivided box: the edge ends at a valence-4 vertex.
add('sel.slab-terminal.s2', () => selEdges(slab(), (e) => e.a.p.y > 0.4 && e.b.p.y > 0.4 && e.a.p.z > 0.7 && e.b.p.z > 0.7 && Math.max(e.a.p.x, e.b.p.x) > 0.5),
  (m) => m.bevel({ width: 0.2, segments: 2, limit: 'selected' }), opSelected({ width: 0.2, segments: 2 }));

// Bevel weights.
const weighted = () => cube().markEdges({ bevel: 1 }, (e) => e.a.p.y > 0.9 && e.b.p.y > 0.9).markEdges({ bevel: 0.5 }, { dir: [0, 1, 0] });
add('weight.s1', weighted, (m) => m.bevel({ width: 0.3, limit: 'weight' }), mod({ width: 0.3, limit: 'WEIGHT' }));
add('weight.s3', weighted, (m) => m.bevel({ width: 0.3, segments: 3, limit: 'weight' }), mod({ width: 0.3, segments: 3, limit: 'WEIGHT' }));

// Vertex bevel.
for (const seg of [1, 2, 3]) {
  add(`verts.cube.s${seg}`, cube, (m) => m.bevel({ width: 0.3, segments: seg, affect: 'verts' }), mod({ width: 0.3, segments: seg, affect: 'VERTICES' }));
}
add('verts.pyramid.s2', pyramid, (m) => m.bevel({ width: 0.2, segments: 2, affect: 'verts' }), mod({ width: 0.2, segments: 2, affect: 'VERTICES' }));
add('verts.cube.p0.7', cube, (m) => m.bevel({ width: 0.3, segments: 3, profile: 0.7, affect: 'verts' }), mod({ width: 0.3, segments: 3, profile: 0.7, affect: 'VERTICES' }));

// Arc miters on the reflex corner of the L shape.
add('lshape.miter-arc.s2', lShape, (m) => m.bevel({ width: 0.15, segments: 2, miter: 'arc' }), mod({ width: 0.15, segments: 2, miter: 'MITER_ARC' }));

// Harder inputs: higher valences, pipes, irregular shapes, triangles, open meshes.
const plus = () => prism([[1, 0], [2, 0], [2, 1], [3, 1], [3, 2], [2, 2], [2, 3], [1, 3], [1, 2], [0, 2], [0, 1], [1, 1]], 1);
const jitter = () => M.box({ size: 2 }).warp((p) => { p.x += 0.13 * p.y * p.z; p.y += 0.11 * p.x + 0.05 * p.z * p.x; p.z -= 0.09 * p.x * p.y; });
const ico1 = () => M.icoSphere({ radius: 1, subdivisions: 1, smooth: false });
const sphere = () => M.uvSphere({ radius: 1, segments: 8, rings: 4, smooth: false });
const hexCone = () => M.cone({ radius: 1, height: 1.2, segments: 6 });
const openBox = () => M.box({ size: 2 }).select({ normal: [0, 1, 0] }).deleteSel();
for (const seg of [1, 2, 3]) {
  add(`plus.s${seg}`, plus, (m) => m.bevel({ width: 0.15, segments: seg }), mod({ width: 0.15, segments: seg }));
  add(`jitter.s${seg}`, jitter, (m) => m.bevel({ width: 0.15, segments: seg }), mod({ width: 0.15, segments: seg }));
  add(`ico1.all.s${seg}`, ico1, (m) => m.bevel({ width: 0.06, segments: seg, limit: 'all' }), mod({ width: 0.06, segments: seg, limit: 'NONE' }));
  add(`sphere.all.s${seg}`, sphere, (m) => m.bevel({ width: 0.08, segments: seg, limit: 'all' }), mod({ width: 0.08, segments: seg, limit: 'NONE' }));
  add(`hexcone.all.s${seg}`, hexCone, (m) => m.bevel({ width: 0.1, segments: seg, limit: 'all' }), mod({ width: 0.1, segments: seg, limit: 'NONE' }));
  add(`slab.all.s${seg}`, slab, (m) => m.bevel({ width: 0.1, segments: seg, limit: 'all' }), mod({ width: 0.1, segments: seg, limit: 'NONE' }));
  add(`openbox.s${seg}`, openBox, (m) => m.bevel({ width: 0.2, segments: seg }), mod({ width: 0.2, segments: seg }), { volume: false });
}
add('cyl.all.s2', cyl, (m) => m.bevel({ width: 0.05, segments: 2, limit: 'all' }), mod({ width: 0.05, segments: 2, limit: 'NONE' }));
add('verts.ico1.s2', ico1, (m) => m.bevel({ width: 0.1, segments: 2, affect: 'verts' }), mod({ width: 0.1, segments: 2, affect: 'VERTICES' }));
add('verts.slab.s3', slab, (m) => m.bevel({ width: 0.2, segments: 3, affect: 'verts' }), mod({ width: 0.2, segments: 3, affect: 'VERTICES' }));
add('plus.miter-arc.s3', plus, (m) => m.bevel({ width: 0.15, segments: 3, miter: 'arc', miterInner: 'arc' }), mod({ width: 0.15, segments: 3, miter: 'MITER_ARC', miterInner: 'MITER_ARC' }));
add('lshape.p0.7.percent.s3', lShape, (m) => m.bevel({ width: 12, segments: 3, profile: 0.7, widthType: 'percent' }), mod({ width: 12, segments: 3, profile: 0.7, type: 'PERCENT' }));
add('weight.clamp.s2', weighted, (m) => m.bevel({ width: 3, segments: 2, limit: 'weight' }), mod({ width: 3, segments: 2, limit: 'WEIGHT' }));

// Organic / modelled inputs like the ones the asset generators bevel.
const rock = () => M.icoSphere({ radius: 1, subdivisions: 1, smooth: false }).displace({ noise: 'ridged', scale: 1.1, strength: 0.4, seed: 3 });
const pillar = () => M.cylinder({ radius: 0.5, height: 3, segments: 12, origin: 'base' }).select({ normal: [0, 1, 0] }).inset(0.1).extrude(0.3);
const dent = () => M.box({ size: 1 }).select({ normal: [0, 1, 0] }).inset(0.25).extrude(-0.3);
for (const seg of [1, 3]) {
  add(`rock.s${seg}`, rock, (m) => m.bevel({ width: 0.05, segments: seg }), mod({ width: 0.05, segments: seg }));
  add(`pillar.s${seg}`, pillar, (m) => m.bevel({ width: 0.04, segments: seg, angle: 40 }), mod({ width: 0.04, segments: seg }).replace("limit_method='ANGLE'", "limit_method='ANGLE', angle_limit=math.radians(40)"));
  add(`dent.s${seg}`, dent, (m) => m.bevel({ width: 0.05, segments: seg }), mod({ width: 0.05, segments: seg }));
}
add('rock.all.s2', rock, (m) => m.bevel({ width: 0.04, segments: 2, limit: 'all' }), mod({ width: 0.04, segments: 2, limit: 'NONE' }));

export default cases;
