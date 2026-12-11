// Blender-parity audit showcase: the options added by the audit (docs/modeler-audit.md).
import * as M from '../src/modeler/index.js';

export default function () {
  const stone = { color: '#b9b4a6' };
  const items = [];
  const add = (label, mesh) => items.push({ label, mesh: mesh.toGround(true) });

  add('boolean cube - sphere', M.box({ size: 1.2 }).boolean(M.uvSphere({ radius: 0.78, segments: 20, rings: 10 }), 'difference')
    .faceColorBy((f) => (f.hasTag('cut') ? '#d98b5f' : '#b9b4a6')).material({}));
  add('boolean union (n-gons)', M.box({ size: 1 }).boolean(M.cylinder({ radius: 0.35, height: 1.6, segments: 16 }).rotateX(Math.PI / 2), 'union')
    .faceColorBy((f) => (f.hasTag('cut') ? '#7fb3d9' : '#b9b4a6')).material({}));
  add('boolean sheet - box', M.grid({ size: 1.4, segments: 4 }).boolean(M.box({ size: 0.6 }).rotateY(0.4), 'difference').solidify(0.05).material(stone));
  add('inset outset', M.box({ size: 1 }).select({ normal: [0, 1, 0] }).inset({ thickness: 0.2, outset: true }).extrude(0.3).material({ color: '#c8a24a' }));
  add('extrude even', M.uvSphere({ radius: 0.5, segments: 12, rings: 8 }).select((f) => f.center().y > 0.2).extrude({ distance: 0.15, even: true }).material({ color: '#6a8fd0' }));
  add('solidify even + rim mat', M.uvSphere({ radius: 0.6, segments: 16, rings: 8 }).select((f) => f.center().y > 0.05).deleteSel()
    .material({ color: '#e3d6b5' }).solidify({ thickness: 0.08, even: true, rimMat: 1 }).shadeSmooth(50));
  add('mirror bisect', M.icoSphere({ radius: 0.5, subdivisions: 2 }).translate(0.2, 0, 0).mirror('x', { bisect: true, merge: 0.001 }).material({ color: '#9be0e8' }));
  add('array caps', M.box({ size: [0.3, 0.3, 0.3] }).array({ count: 4, relative: [1.2, 0, 0], start: M.cone({ radius: 0.15, height: 0.3, segments: 8 }).rotateZ(Math.PI / 2), end: M.uvSphere({ radius: 0.15, segments: 8, rings: 6 }) }).material(stone));
  add('cast cuboid', M.uvSphere({ radius: 0.6, segments: 16, rings: 8 }).cast({ type: 'cuboid', factor: 0.7 }).material({ color: '#d0a53a' }));
  add('cast cylinder', M.box({ size: [1, 1.2, 1], segments: 4 }).cast({ type: 'cylinder', factor: 1 }).material({ color: '#7a5a3c' }));
  add('tube', M.tube({ outerRadius: 0.5, innerRadius: 0.35, height: 0.8, segments: 20 }).material({ color: '#c9683f' }));
  add('torus ext/int', M.torus({ exteriorRadius: 0.6, interiorRadius: 0.3, majorSegments: 24, minorSegments: 10 }).material({ color: '#5d8f3a' }));
  add('triangulate beauty', M.circle({ radius: 0.6, segments: 11 }).triangulate({ ngon: 'beauty' }).faceColorBy((f, i) => (i % 2 ? '#b9b4a6' : '#8d8a80')).solidify(0.05).material({}));
  return items;
}
