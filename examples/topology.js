// Topology / edit-mode tools showcase (src/modeler/ops/topology.js). Faces get alternating
// tints so the resulting topology is visible.
import * as M from '../src/modeler/index.js';

const PALETTE = ['#d9a066', '#c78a52', '#e6b87a', '#b97a45'];
const facets = (m, palette = PALETTE, seed = 1) => {
  const r = M.rng(seed);
  return m.shadeFlat().faceColorBy(() => r.pick(palette)).material({});
};

export default function () {
  const items = [];
  const add = (label, mesh) => items.push({ label, mesh: mesh.toGround() });

  // Loop cut 3 loops around a slab, then extrude the middle band of faces
  const slab = M.box({ size: [1.6, 0.4, 0.8] }).loopCut({ edge: [[-0.8, 0.2, 0.4], [0.8, 0.2, 0.4]], cuts: 3 });
  slab.select((f) => Math.abs(f.center().x) < 0.25 && f.normal().y > 0.9).extrude(0.3);
  add('loopCut + extrude', facets(slab));

  add('subdivide smooth=1', facets(M.box({ size: 1 }).subdivideEdges({ cuts: 3, smooth: 1 }), ['#7fb3d9', '#6a9ec4', '#94c4e4']));

  // Partial subdivide: only edges on one half are cut (Blender's corner / 3-edge patterns)
  const part = M.plane({ size: 1.4, segments: 4 }).selectNone()
    .selectEdges((e) => (e.a.p.x + e.b.p.x) / 2 + (e.a.p.z + e.b.p.z) / 2 > -0.2 && (e.a.p.x + e.b.p.x) / 2 < 0.4)
    .subdivideEdges({ cuts: 2 }).solidify(0.08);
  add('subdivide partial', facets(part, ['#e8d26a', '#d6bd4f', '#f2e08c', '#c9a93a']));

  // Low-poly rock: dense noisy sphere -> limited dissolve -> big flat facets
  const rock = M.icoSphere({ radius: 0.6, subdivisions: 3 }).displace({ noise: 'ridged', scale: 1.4, strength: 0.25, seed: 7 })
    .scale(1, 0.75, 1).limitedDissolve({ angle: 20 });
  add('limitedDissolve (rock)', facets(rock, ['#8d8a80', '#a29e92', '#7a776e', '#b5b0a2'], 3));

  add('trisToQuads (ico)', facets(M.icoSphere({ radius: 0.6, subdivisions: 2 }).trisToQuads(), ['#9be0e8', '#7fcfd9', '#b6ecf1']));

  add('dissolveFaces', facets(M.box({ size: 1, segments: 4 }).select((f) => f.center().y > 0.2 || f.center().x > 0.2).dissolveFaces({ verts: true })));

  // Grid fill the open top of a tube with quads
  const tube = M.cylinder({ radius: 0.5, height: 1, segments: 16, caps: 'none' }).selectEdges((e) => e.boundary && e.a.p.y > 0).gridFill()
    .selectEdges((e) => e.boundary && e.a.p.y < 0).fill();
  add('gridFill (tube top)', facets(tube, ['#a8c97a', '#93b865', '#bdd890']));

  // Bridge two face regions on one block: a tunnel
  const block = M.box({ size: [1.4, 1, 0.8], segments: [5, 3, 1] });
  block.select((f) => Math.abs(f.center().x) < 0.3 && f.center().y < 0.2 && Math.abs(f.normal().z) > 0.9).bridgeLoops({ segments: 3 });
  add('bridgeLoops (tunnel)', facets(block, ['#c9c3b4', '#b7b1a2', '#d8d3c6']));

  // Bridge two tube ends with a twist
  const tubes = M.merge(
    M.cylinder({ radius: 0.3, height: 0.5, segments: 8 }).translate(0, -0.6, 0),
    M.cylinder({ radius: 0.3, height: 0.5, segments: 8 }).translate(0, 0.6, 0),
  ).select((f) => Math.abs(Math.abs(f.center().y) - 0.35) < 1e-6).deleteSel().selectEdges('boundary').bridgeLoops({ segments: 6, twist: 2 });
  add('bridgeLoops twist', facets(tubes, ['#d98b5f', '#c4774c', '#e8a07a']));

  // Spin a profile face around Y: a 270 degree ring
  const prof = M.ngon([[0.35, 0, 0], [0.55, 0, 0], [0.6, 0.25, 0], [0.45, 0.35, 0], [0.35, 0.2, 0]]).rotateX(Math.PI / 2).rotateX(-Math.PI / 2);
  add('spin 270', facets(prof.spin({ axis: 'y', angle: Math.PI * 1.5, steps: 18 }), ['#6a8fd0', '#5a7fc0', '#7f9fdc']));

  // Symmetrize a lumpy blob
  const blob = M.icoSphere({ radius: 0.5, subdivisions: 2 }).displace({ scale: 2, strength: 0.25, seed: 2 }).translate(0.15, 0, 0).symmetrize('+x');
  add('symmetrize +x', facets(blob, ['#d0a53a', '#bf9530', '#e0b84f']));

  // Edge split everything and shrink the pieces: an exploded cube
  const pieces = M.box({ size: 1, segments: 3 }).splitEdges('all').islands()
    .map((p) => {
      const c = p.bounds().center;
      return p.translate(-c.x, -c.y, -c.z).scale(0.85).solidify(0.06).translate(c.x * 1.2, c.y * 1.2, c.z * 1.2);
    });
  add('splitEdges + islands', facets(M.merge(pieces), ['#e3d6b5', '#cfc19e', '#f0e6cc']));

  // Connect verts and merge verts
  const cut = M.box({ size: 1 }).connectVerts([[-0.5, 0.5, -0.5], [0.5, 0.5, 0.5]]).connectVerts([[0.5, 0.5, -0.5], [0.5, -0.5, 0.5]]);
  add('connectVerts', facets(cut, ['#e07a7a', '#c96565', '#f09595']));
  add('mergeVerts (pyramid)', facets(M.box({ size: 1, segments: 2 }).mergeVerts('center', (p) => p.y > 0.4), ['#c8a24a', '#b38f3a', '#d9b862']));
  return items;
}
