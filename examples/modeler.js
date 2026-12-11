// Modeler showcase: one model per operator family.
import * as M from '../src/modeler/index.js';

export default function () {
  const stone = { color: '#b9b4a6' };
  const items = [];
  const add = (label, mesh) => items.push({ label, mesh: mesh.toGround() });

  add('box > bevel', M.box({ size: [1.2, 0.8, 1] }).bevel(0.08).material(stone));
  add('bevel > subsurf', M.box({ size: 1 }).bevel(0.12).subsurf(2).shadeSmooth().material({ color: '#d98b5f' }));
  add('inset > extrude', M.box({ size: 1 }).select({ normal: [0, 1, 0] }).inset(0.2).extrude(-0.5).material(stone));
  add('extrude individual', M.icoSphere({ radius: 0.6, subdivisions: 1, smooth: false }).extrude({ distance: 0.25, individual: true, scale: 0.4 }).material({ color: '#7fb3d9' }));
  add('poke (crystal)', M.icoSphere({ radius: 0.5, subdivisions: 0, smooth: false }).poke(0.5).material({ color: '#9be0e8', emissive: '#2a7f9a', emissiveIntensity: 0.4 }));
  add('lathe (vase)', M.lathe([[0, 0], [0.35, 0], [0.5, 0.4], [0.3, 0.9], [0.22, 1.1], [0.3, 1.2], [0.24, 1.2], [0.16, 1.1], [0.2, 0.9], [0, 0.9]], { segments: 20 }).shadeSmooth(40).material({ color: '#c9683f' }));
  add('sweep (branch)', M.sweep(M.spline([[0, 0, 0], [0.1, 0.6, 0], [0.5, 1.1, 0.2], [0.4, 1.7, 0.5]], 12), { radius: (t) => 0.16 * (1 - t * 0.85), sides: 8 }).material({ color: '#7a5a3c' }));
  add('twist + taper', M.box({ size: [0.6, 2, 0.6], segments: [1, 10, 1] }).twist(Math.PI).taper(0.4).shadeSmooth(30).material(stone));
  add('bend', M.box({ size: [0.3, 2, 0.6], segments: [1, 12, 1] }).bend(Math.PI * 0.6).material({ color: '#c8a24a' }));
  add('displace (rock)', M.icoSphere({ radius: 0.7, subdivisions: 2 }).displace({ noise: 'ridged', scale: 1.1, strength: 0.5, seed: 4 }).scale(1, 0.7, 1).shadeFlat()
    .gradient('y', [[0, '#6e6a60'], [1, '#b8b2a2']]).dirt({ strength: 0.6 }).material({}));
  add('mirror', M.box({ size: [0.6, 0.3, 1] }).translate(0.3, 0, 0).select({ normal: [1, 0, 0] }).extrude({ distance: 0.5, scale: 0.3 }).mirror('x').material({ color: '#6a8fd0' }));
  add('array', M.box({ size: [0.25, 0.8, 0.25] }).bevel(0.03).array({ count: 4, offset: [0.4, 0, 0] }).material(stone));
  add('radial array', M.box({ size: [0.2, 1.2, 0.2] }).translate(0.7, 0, 0).radialArray({ count: 8 }).material(stone));
  add('solidify (bowl)', M.uvSphere({ radius: 0.6, segments: 16, rings: 8 }).select((f) => f.center().y > 0.05).deleteSel().solidify(0.08).shadeSmooth(50).material({ color: '#e3d6b5' }));
  add('boolean difference', M.box({ size: 1.2 }).boolean(M.uvSphere({ radius: 0.78, segments: 20, rings: 10 }), 'difference').shadeSmooth(35).material(stone));
  const blob = M.icoSphere({ radius: 0.7, subdivisions: 2 });
  const pts = M.scatterOnFaces(blob, { count: 60, seed: 2 });
  add('scatter + instance', M.merge(blob.clone().material({ color: '#5d8f3a' }), M.instanceOnPoints(pts, M.cone({ radius: 0.06, height: 0.3, segments: 5, origin: 'base' }).material({ color: '#e8d26a' }))));
  add('spherized normals', M.merge(...[[0, 0, 0, 0.6], [0.5, 0.2, 0.1, 0.45], [-0.4, 0.3, 0.2, 0.4]].map(([x, y, z, r], i) => M.icoSphere({ radius: r, subdivisions: 2 }).displace({ scale: 2, strength: 0.15, seed: i }).translate(x, y, z)))
    .spherizeNormals({ blend: 0.8 }).gradient('y', [[0, '#3f7a2e'], [1, '#9fd05a']]).material({ foliage: true }));
  add('torus', M.torus({ radius: 0.5, tube: 0.18 }).material({ color: '#d0a53a' }));
  return items;
}
