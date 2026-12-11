// Deform showcase: lattice, curve, shrinkwrap, smoothing, proportional editing, AO bake ...
import * as M from '../src/modeler/index.js';

// Pass &only=<label substring> in the viewer URL to show a subset (handy for close-ups).
export default function () {
  const only = new URLSearchParams(globalThis.location?.search || '').get('only');
  const items = [];
  const add = (label, mesh) => { if (!only || label.includes(only)) items.push({ label, mesh: mesh.toGround(true) }); };
  const wood = (m) => m.gradient('y', [[0, '#7a5434'], [1, '#b0814f']]).colorNoise({ amount: 0.12, scale: 3, seed: 2 });

  // Lattice-bent crate: a slatted crate squeezed at the top and leaning sideways.
  const crate = M.box({ size: 1, segments: 4 }).bevel(0.03).subsurf(1, { simple: true });
  for (const y of [-0.3, 0.3]) crate.join(M.box({ size: [1.06, 0.12, 1.06] }).translate(0, y, 0));
  wood(crate).lattice({
    resolution: [3, 3, 3],
    deform: (p, [u, v, w]) => {
      if (v === 2) { p.x = p.x * 0.8 + 0.25; p.z *= 0.8; p.y += 0.1; }
      if (v === 1) { p.x *= 1.25; p.z *= 1.25; }
    },
  });
  add('lattice (crate)', crate.material({}));

  // Plank fence following a curve (Curve modifier along x).
  const fence = new M.PolyMesh();
  for (let i = 0; i < 14; i++) fence.join(M.box({ size: [0.14, 1, 0.04], segments: [1, 4, 1] }).translate(i * 0.2, 0.5, 0));
  for (const y of [0.3, 0.75]) fence.join(M.box({ size: [2.9, 0.08, 0.05], segments: [30, 1, 1] }).translate(1.35, y, -0.05));
  const path = M.spline([[0, 0, 0], [0.9, 0, 0.5], [1.8, 0, 0.2], [2.6, 0, -0.6]], 32);
  wood(fence).curveDeform(path, { axis: 'x', twist: (t) => 0.15 * Math.sin(t * 6) });
  add('curve (fence)', fence.material({}));

  // Cloth draped over a rock: shrinkwrap projected down, then relaxed.
  const rock = M.icoSphere({ radius: 0.6, subdivisions: 3 }).displace({ noise: 'ridged', scale: 1.3, strength: 0.4, seed: 4 }).scale(1, 0.75, 1)
    .shadeFlat().gradient('y', [[0, '#6e6a60'], [1, '#a8a294']]);
  const cloth = M.plane({ size: 1.5, segments: 60 }).translate(0, 2, 0)
    .shrinkwrap(rock, { mode: 'project', axis: '-y', offset: 0.05 })
    .warp((p) => { if (p.y > 1.9) p.y = -0.45 + 0.1 * Math.hypot(p.x, p.z); })
    .laplacianSmooth({ iterations: 3, lambda: 2, lambdaBorder: 0, preserveVolume: false })
    .shrinkwrap(rock, { wrap: 'outside', offset: 0.05 }) // push the parts that sank into the rock back out
    .shadeSmooth().color('#c44d3f');
  add('shrinkwrap (cloth)', M.merge(rock.material({}), cloth.material({ side: 'double' })));

  // Noisy blob vs Laplacian smoothed vs relaxed.
  const blob = () => M.icoSphere({ radius: 0.45, subdivisions: 3 }).displace({ noise: 'fbm', scale: 3, strength: 0.35, seed: 9 }).shadeSmooth();
  add('noisy blob', blob().color('#7fb3d9').material({}));
  add('laplacian smooth', blob().laplacianSmooth({ iterations: 4, lambda: 3 }).color('#7fb3d9').material({}));
  add('relax (even quads)', M.box({ size: 0.8, segments: 6 }).toSphere(1).randomize(0.03, { seed: 2 }).relax({ iterations: 20 }).shadeFlat().color('#9bd4a2').material({}));

  // Proportional-edit hill on a terrain patch.
  const patch = M.plane({ size: 2.4, segments: 30 })
    .select((f) => f.center().distanceTo(M.vec3([0.3, 0, -0.2])) < 0.12)
    .proportional({ radius: 1.1, falloff: 'smooth' }, { translate: [0, 0.8, 0] })
    .selectAll()
    .proportional({ center: [-0.7, 0, 0.6], radius: 0.6, falloff: 'sphere' }, { translate: [0, 0.35, 0] })
    .shadeSmooth().gradient('y', [[0, '#5d8f3a'], [0.6, '#8fb04f'], [1, '#c9b98a']]);
  add('proportional (hill)', patch.material({}));

  // AO-baked rock: before / after.
  const rock2 = () => M.icoSphere({ radius: 0.55, subdivisions: 3 }).displace({ noise: 'ridged', scale: 1.6, strength: 0.55, seed: 11 }).scale(1, 0.8, 1).toGround().shadeFlat().color('#b9b4a6');
  add('rock (no AO)', rock2().material({}));
  add('rock + vertexColorFromAO', rock2().vertexColorFromAO({ samples: 64, distance: 0.8, strength: 1, ground: 0 }).material({}));

  // Simple Deform family and Wave.
  add('simpleDeform twist+bend', M.box({ size: [0.3, 0.3, 2], segments: [2, 2, 16] })
    .simpleDeform({ mode: 'twist', angle: Math.PI, axis: 'z' })
    .simpleDeform({ mode: 'bend', angle: Math.PI * 0.8, axis: 'x' }).rotateX(-Math.PI / 2).color('#d0a53a').material({}));
  add('wave', M.plane({ size: 2, segments: 48 }).wave({ height: 0.15, width: 0.3, narrowness: 1.5, speed: 0.25, time: 8 }).solidify(0.2)
    .shadeSmooth().gradient('y', [[0, '#2d5f8a'], [1, '#8fd0f0']]).material({}));
  return items;
}
