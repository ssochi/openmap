// Automatic low-detail versions of assets for distant instances.
//   lodMesh(poly, { ratio: 0.4, cards: 0.5 })
// Solid parts are decimated (collapse) to `ratio` of their triangles; cut-out cards (materials
// with `alpha`: leaves, fronds, petals) are thinned to a `cards` fraction and the survivors are
// enlarged so the crown keeps its coverage and silhouette.
import { PolyMesh } from '../modeler/index.js';

export function lodMesh(poly, { ratio = 0.4, cards = 0.5 } = {}) {
  const src = poly.clone();
  const isCard = src.materials.map((d) => !!(d && d.alpha));
  const cardFaces = src.faces.filter((f) => isCard[f.mat]);
  const solidFaces = src.faces.filter((f) => !isCard[f.mat]);

  // --- cards: keep an even subset of the islands, scaled up about their centres ---------------
  const parent = new Map();
  const find = (v) => {
    let r = v;
    while (parent.get(r) !== r) r = parent.get(r);
    for (let c = v; c !== r;) { const n = parent.get(c); parent.set(c, r); c = n; }
    return r;
  };
  for (const f of cardFaces) {
    for (const v of f.v) if (!parent.has(v)) parent.set(v, v);
    for (let i = 1; i < f.v.length; i++) parent.set(find(f.v[i]), find(f.v[0]));
  }
  const islands = new Map();
  for (const f of cardFaces) {
    const r = find(f.v[0]);
    let list = islands.get(r);
    if (!list) islands.set(r, (list = []));
    list.push(f);
  }
  const kept = [];
  const grow = 1 / Math.sqrt(Math.max(cards, 0.05));
  let i = 0;
  for (const faces of islands.values()) {
    const keep = Math.floor((i + 1) * cards) > Math.floor(i * cards);
    i++;
    if (!keep) continue;
    const verts = new Set();
    for (const f of faces) for (const v of f.v) verts.add(v);
    let cx = 0, cy = 0, cz = 0;
    for (const v of verts) { cx += v.p.x; cy += v.p.y; cz += v.p.z; }
    cx /= verts.size; cy /= verts.size; cz /= verts.size;
    for (const v of verts) v.p.set(cx + (v.p.x - cx) * grow, cy + (v.p.y - cy) * grow, cz + (v.p.z - cz) * grow);
    kept.push(...faces);
  }

  // --- solids: collapse decimation --------------------------------------------------------------
  const out = new PolyMesh();
  out.materials = src.materials;
  out.autoSmoothAngle = src.autoSmoothAngle;
  out.edgeData = src.edgeData;
  out.faces = solidFaces;
  out.name = poly.name;
  let tris = 0;
  for (const f of solidFaces) tris += f.v.length - 2;
  if (tris > 80 && ratio < 1) {
    try {
      out.decimate({ ratio });
    } catch {
      out.faces = solidFaces; // keep the full-detail solids rather than fail the build
    }
  }
  out.faces.push(...kept);
  return out;
}
