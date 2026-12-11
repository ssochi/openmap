// UV tools showcase: every model is shown with a checker baked from its UVs (left) and its UV
// layout drawn as flat geometry on the unit square (right, one colour per island).
//   node tools/shot.mjs out/uv-1.png "?example=uv"
import { Vector3 } from 'three';
import * as M from '../src/modeler/index.js';
import { buildAsset } from '../src/assets/index.js';

const mid = (e) => e.a.p.clone().add(e.b.p).multiplyScalar(0.5);
const HUES = ['#e0644f', '#e8b04a', '#8cc25a', '#4fb3a8', '#5b8fd9', '#9a6fd6', '#d66fae', '#c9c26b'];

/** Copy of the mesh, subdivided (UVs interpolate) and coloured by a UV checker. */
function checker(mesh, { cells = 12, levels = 2 } = {}) {
  const m = mesh.clone().subsurf(levels, { simple: true });
  return m.faceColorBy((f) => {
    let u = 0, v = 0;
    for (const t of f.uv) { u += t[0]; v += t[1]; }
    u /= f.uv.length; v /= f.uv.length;
    const odd = (Math.floor(u * cells) + Math.floor(v * cells)) % 2;
    return odd ? '#f2efe6' : '#3d4a5c';
  }).material({});
}

/** The UV layout as geometry: an upright unit-square plate (size s) facing +Z with the islands on it. */
function layout(mesh, s = 1.6) {
  const out = M.box({ size: [s * 1.04, s * 1.04, 0.02] }).translate(s / 2, s / 2, -0.012).faceColor('#20242b');
  const islands = mesh.uvIslands();
  islands.forEach((isl, i) => {
    const flat = new M.PolyMesh();
    for (const f of isl.faces) {
      const verts = f.uv.map((t) => new M.Vert(new Vector3(t[0] * s, t[1] * s, 0.001 * (i % 3))));
      flat.addFace(verts, { col: HUES[i % HUES.length] });
    }
    out.join(flat);
  });
  return out.material({ side: 'double' });
}

export default function () {
  const items = [];
  const add = (label, mesh, opts) => {
    const model = checker(mesh, opts).toGround(true);
    const b = model.bounds();
    const plate = layout(mesh).translate(b.max.x + 0.4, 0, b.max.z);
    items.push({ label, mesh: M.merge(model, plate).toGround() });
  };

  // Cube cut into a cross (Blender's default seams) - conformal unwrap.
  const cube = M.box({ size: 1.2 }).markEdges({ seam: true }, (e) => {
    const c = mid(e);
    return (Math.abs(Math.abs(c.y) - 0.6) < 1e-6 && c.z > -0.59) || (Math.abs(c.y) < 1e-6 && c.x > 0.59 && c.z > 0.59);
  });
  add('cube: seams > unwrap', cube.uvUnwrap({ method: 'conformal' }));

  // Cylinder: caps cut by angle, one vertical seam.
  const cyl = M.cylinder({ radius: 0.5, height: 1.6, segments: 20, rings: 3 }).markEdges({ seam: true }, { angle: 60 })
    .markEdges({ seam: true }, (e) => e.faces.length === 2 && e.a.p.x > 0 && e.b.p.x > 0 && Math.abs(e.a.p.z) < 1e-6 && Math.abs(e.b.p.z) < 1e-6);
  add('cylinder: unwrap', cyl.uvUnwrap());

  // Sphere with one meridian seam: LSCM (conformal) and LSCM + ARAP ('angle').
  const sphere = () => M.uvSphere({ radius: 0.7, segments: 24, rings: 12 }).markEdges({ seam: true }, (e) =>
    Math.abs(e.a.p.z) < 1e-6 && e.a.p.x >= -1e-9 && Math.abs(e.b.p.z) < 1e-6 && e.b.p.x >= -1e-9);
  add('sphere: conformal', sphere().uvUnwrap({ method: 'conformal' }));
  add('sphere: angle (arap)', sphere().uvUnwrap({ method: 'angle' }));
  add('sphere projection', M.uvSphere({ radius: 0.7, segments: 24, rings: 12 }).uvSphere());

  // Smart UV project on organic shapes.
  add('torus: smart project', M.torus({ radius: 0.6, tube: 0.25 }).uvSmartProject());
  add('rock: smart project', buildAsset('rock.boulder', { seed: 2 }).clone().uvSmartProject({ angle: 50 }), { levels: 3, cells: 16 });
  add('box: cube proj + pack', M.box({ size: [1.4, 0.8, 0.8] }).bevel(0.1).uvCube(1).uvPack({ margin: 0.03 }));
  return items;
}
