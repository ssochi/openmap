// Export a PolyMesh to Wavefront OBJ - n-gons and quads are kept as-is, so the
// model opens in Blender with the same topology. Vertex colours use the common
// "v x y z r g b" extension (Blender, MeshLab).
import { PolyMesh } from './PolyMesh.js';

/** Returns { obj, mtl } strings. */
PolyMesh.prototype.toOBJ = function toOBJ(name = this.name || 'model') {
  const verts = this.verts();
  const hasCol = verts.some((v) => v.col);
  const f6 = (n) => Number(n.toFixed(6));
  const lines = [`# openmap modeler export`, `mtllib ${name}.mtl`, `o ${name}`];
  for (const v of verts) {
    // Vertex colours are stored linear; OBJ expects display (sRGB) values.
    const c = hasCol ? (v.col ? ` ${f6(v.col.clone().convertLinearToSRGB().r)} ${f6(v.col.clone().convertLinearToSRGB().g)} ${f6(v.col.clone().convertLinearToSRGB().b)}` : ' 1 1 1') : '';
    lines.push(`v ${f6(v.p.x)} ${f6(v.p.y)} ${f6(v.p.z)}${c}`);
  }
  const uvIndex = new Map();
  let uvCount = 0;
  for (const f of this.faces) {
    if (!f.uv) continue;
    const ids = f.uv.map((u) => { lines.push(`vt ${f6(u[0])} ${f6(u[1])}`); return ++uvCount; });
    uvIndex.set(f, ids);
  }
  const faces = [...this.faces].sort((a, b) => a.mat - b.mat);
  let mat = -1, smooth = null;
  for (const f of faces) {
    if (f.mat !== mat) { mat = f.mat; lines.push(`usemtl mat${mat}`); }
    if (f.smooth !== smooth) { smooth = f.smooth; lines.push(`s ${smooth ? 1 : 'off'}`); }
    const uv = uvIndex.get(f);
    lines.push('f ' + f.v.map((v, i) => (uv ? `${v.i + 1}/${uv[i]}` : `${v.i + 1}`)).join(' '));
  }
  const mtl = this.materials.map((d, i) => {
    const hex = (d.color || '#ffffff').replace('#', '');
    const full = hex.length === 3 ? hex.split('').map((ch) => ch + ch).join('') : hex;
    const rgb = [0, 2, 4].map((k) => f6(parseInt(full.slice(k, k + 2), 16) / 255));
    return `newmtl mat${i}\nKd ${rgb.join(' ')}\nd ${d.opacity ?? 1}`;
  }).join('\n\n');
  return { obj: lines.join('\n') + '\n', mtl: mtl + '\n' };
};
