// Bevel showcase: profiles, segment counts, limit methods, vertex bevel, miters and the usual
// asset recipes (crates, stones, pillars, bevel + subsurf). View: ?example=bevel
import * as M from '../src/modeler/index.js';

export default function () {
  const wood = { color: '#ffffff' };
  const items = [];
  const add = (label, mesh) => items.push({ label, mesh: mesh.toGround(true) });

  // Profiles on a 4-segment cube bevel.
  for (const profile of [0.1, 0.25, 0.5, 0.7, 1]) {
    add(`profile ${profile}`, M.box({ size: 1 }).bevel({ width: 0.2, segments: 4, profile }).color('#c9b48a').material(wood));
  }
  add('segments 1', M.box({ size: 1 }).bevel({ width: 0.2 }).color('#d98b5f').material(wood));
  add('segments 3', M.box({ size: 1 }).bevel({ width: 0.2, segments: 3 }).color('#d98b5f').material(wood));
  add('segments 6, smooth', M.box({ size: 1 }).bevel({ width: 0.25, segments: 6 }).shadeSmooth().color('#d98b5f').material(wood));

  // Crate: rounded frame, the bevel faces painted darker through their 'bevel' tag.
  // Crate: the bevel strips go to their own material slot (Blender's material_offset / Ctrl+B "Material").
  add('crate (harden, mat)', M.box({ size: [1.2, 0.8, 0.9] }).material({ color: '#b07a45' })
    .bevel({ width: 0.06, segments: 3, harden: true, mat: { color: '#6b4524' } }).shadeSmooth());

  // Weighted edges: only the top rim, plus a thinner bevel on the vertical edges.
  add('weights', M.box({ size: [1, 0.7, 0.8] })
    .markEdges({ bevel: 1 }, (e) => e.a.p.y > 0.3 && e.b.p.y > 0.3)
    .markEdges({ bevel: 0.3 }, { dir: [0, 1, 0] })
    .bevel({ width: 0.25, segments: 4, limit: 'weight' }).shadeSmooth(40).color('#8fb7d9').material(wood));

  // One selected edge: the bevel terminates on the neighbouring faces.
  add('terminal edge', M.box({ size: 1 }).selectEdges((e) => e.a.p.y > 0.4 && e.b.p.y > 0.4 && e.a.p.z > 0.4 && e.b.p.z > 0.4)
    .bevel({ width: 0.3, segments: 5, limit: 'selected' }).shadeSmooth(40).color('#e0c35a').material(wood));

  // Reflex edge (L-shaped block), sharp vs arc miter.
  const L = () => {
    const pts = [[0, 0], [0, 1], [1, 1], [1, 0.5], [0.5, 0.5], [0.5, 0]];
    const n = pts.length;
    const pos = [...pts.map(([x, z]) => [x, 0.5, z]), ...pts.map(([x, z]) => [x, 0, z])];
    const top = [...pts.keys()];
    const faces = [top, top.map((i) => i + n).reverse()];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push([j, i, i + n, j + n]); }
    return M.PolyMesh.fromData(pos, faces);
  };
  add('reflex, sharp miter', L().bevel({ width: 0.08, segments: 4 }).shadeSmooth(40).color('#9ad07f').material(wood));
  add('reflex, arc miter', L().bevel({ width: 0.08, segments: 4, miter: 'arc', miterInner: 'arc' }).shadeSmooth(40).color('#9ad07f').material(wood));

  // Vertex bevel (Ctrl+Shift+B).
  add('vertex bevel', M.box({ size: 1 }).bevel({ width: 0.3, segments: 3, affect: 'verts' }).color('#c08fd9').material(wood));
  add('vertex bevel p0.25', M.icoSphere({ radius: 0.6, subdivisions: 0, smooth: false }).bevel({ width: 0.2, segments: 2, profile: 0.25, affect: 'verts' })
    .color('#c08fd9').material(wood));

  // Stones: low-poly rock with every edge rounded.
  for (const seed of [2, 5]) {
    add(`stone ${seed}`, M.icoSphere({ radius: 0.6, subdivisions: 1, smooth: false })
      .displace({ noise: 'ridged', scale: 1.2, strength: 0.35, seed }).scale(1, 0.7, 1)
      .bevel({ width: 0.04, segments: 2, limit: 'all' }).shadeSmooth(50)
      .gradient('y', [[0, '#6e6a60'], [1, '#b8b2a2']]).dirt({ strength: 0.5 }).material({}));
  }

  // Pillar: n-gon caps, inset + extrude rings, rounded rims.
  add('pillar', M.cylinder({ radius: 0.35, height: 1.8, segments: 16, origin: 'base' })
    .select({ normal: [0, 1, 0] }).inset(0.08).extrude(0.12).select({ normal: [0, 1, 0] }).inset(0.06).extrude(-0.06)
    .selectAll().bevel({ width: 0.03, segments: 3, angle: 40, harden: true }).shadeSmooth(30)
    .gradient('y', [[0, '#77736a'], [1, '#d6d0c0']]).material({}));

  // Bevel, then subdivide: the classic "support loops" workflow.
  add('bevel > subsurf', M.box({ size: [1, 0.6, 0.8] }).bevel({ width: 0.08, segments: 2, profile: 0.7 }).subsurf(2).shadeSmooth()
    .color('#5f9ed9').material(wood));
  add('subsurf only', M.box({ size: [1, 0.6, 0.8] }).subsurf(2).shadeSmooth().color('#5f9ed9').material(wood));

  // Bevel material slot on a cylinder rim.
  add('mat slot', M.cylinder({ radius: 0.45, height: 0.6, segments: 24 }).material({ color: '#7a5a3c' })
    .bevel({ width: 0.06, segments: 3, mat: { color: '#e8d26a' }, harden: true }).shadeSmooth(40));
  return items;
}
