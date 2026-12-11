// Decimate / Remesh / Metaballs / SDF showcase.
import * as M from '../src/modeler/index.js';

export default function () {
  const items = [];
  const add = (label, mesh) => items.push({ label, mesh: mesh.toGround() });
  const stone = (m) => m.gradient('y', [[0, '#5f5b53'], [1, '#bdb6a5']], { noise: 0.15, scale: 2, seed: 3 }).dirt({ strength: 0.6 }).material({});

  // a detailed rock decimated to LODs (flat shading shows the triangles)
  const rock = stone(M.icoSphere({ radius: 0.7, subdivisions: 5 })
    .displace({ noise: 'ridged', scale: 1.3, strength: 0.35, seed: 7 }).scale(1, 0.7, 1));
  for (const r of [1, 0.25, 0.06, 0.015]) {
    const m = r === 1 ? rock.clone() : rock.clone().decimate(r);
    add(`rock LOD ${m.stats().tris} tris`, m.shadeFlat());
  }

  // remesh: overlapping shells merged into one watertight quad mesh
  const parts = () => M.merge(
    M.box({ size: [1, 0.6, 0.8] }),
    M.uvSphere({ radius: 0.45, segments: 20, rings: 10 }).translate(0.45, 0.35, 0),
    M.cylinder({ radius: 0.15, height: 1.6, segments: 12 }).rotateZ(1.1).translate(-0.2, 0.3, 0.1),
  ).material({ color: '#d9a066' });
  add('shells (overlapping)', parts());
  add('remesh voxel', parts().remesh({ voxel: 0.04 }).shadeSmooth(50));
  add('remesh sharp', parts().remesh({ voxel: 0.06, mode: 'sharp' }));
  add('remesh blocks', M.icoSphere({ radius: 0.6, subdivisions: 3 }).displace({ strength: 0.2, scale: 2, seed: 1 })
    .gradient('y', [[0, '#5a8f3c'], [1, '#a5d46a']]).remesh({ voxel: 0.1, mode: 'blocks' }).material({}));
  add('remesh adaptive', parts().remesh({ voxel: 0.03, adaptivity: 0.5 }).shadeFlat());

  // metaballs: a cloud and a little creature
  const puffs = [[0, 0, 0, 0.9], [0.7, 0.1, 0.1, 0.75], [-0.7, 0.05, -0.1, 0.7], [0.3, 0.4, -0.2, 0.7], [-0.25, 0.35, 0.25, 0.65], [1.2, -0.05, -0.1, 0.5], [-1.15, -0.05, 0.1, 0.5]];
  add('metaball cloud', M.metaballs(puffs.map(([x, y, z, r]) => ({ p: [x, y, z], radius: r * 1.4, color: y > 0.2 ? '#ffffff' : '#c9d6ea' })), { resolution: 0.05 })
    .material({ soft: true }));
  const legs = [[0.35, 0.3], [-0.35, 0.3], [0.35, -0.3], [-0.35, -0.3]].map(([x, z]) => ({ type: 'capsule', a: [x, 0.45, z], b: [x * 1.1, 0.02, z * 1.1], radius: 0.28, color: '#6b8f3a' }));
  add('metaball creature', M.metaballs([
    { type: 'ellipsoid', p: [0, 0.6, 0], radius: 0.75, size: [1.3, 0.8, 0.9], color: '#8fbf4a' },
    { p: [0.75, 0.95, 0], radius: 0.6, color: '#a6d65a' },
    { p: [1.0, 0.95, 0], radius: 0.25, negative: true, stiffness: 1.5 },
    { type: 'capsule', a: [-0.6, 0.7, 0], b: [-1.1, 0.95, 0], radius: 0.3, color: '#6b8f3a' },
    ...legs,
  ], { resolution: 0.035 }).material({}));

  // SDF modelling: smooth union / subtraction
  const { sdf } = M;
  const shroom = sdf.smoothUnion(0.15,
    sdf.capsule([0, 0, 0], [0.05, 0.6, 0], [0.16, 0.12]),
    sdf.smoothSubtract(0.1, sdf.sphere([0, 0.65, 0], 0.5), sdf.sphere([0, 0.3, 0], 0.55)));
  add('sdf mushroom', M.sdfMesh(shroom, { voxel: 0.025, color: (x, y) => (y > 0.68 ? '#c8463c' : '#efe6d2') }).material({}));
  const n = new M.Noise(5);
  const pebble = sdf.displace(sdf.box([0, 0, 0], [1.2, 0.5, 0.8], 0.22), (x, y, z) => 0.05 * n.fbm(x * 3, y * 3, z * 3), 0.06);
  add('sdf pebble', stone(M.sdfMesh(pebble, { voxel: 0.04 })));

  // un-subdivide: subsurf then undo one level
  add('subsurf(2)', M.box({ size: 0.8 }).subsurf(2).material({ color: '#7fb3d9' }));
  add('unsubdivide(1)', M.box({ size: 0.8 }).subsurf(2).unsubdivide(1).material({ color: '#7fb3d9' }));
  return items;
}
