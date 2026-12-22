// Automatic low-detail versions of assets for distant instances (the generic path; trees and
// bushes get proxies from proxies.js, chosen per asset by registry.js).
//
//   lodMesh(poly, { ratio: 0.4, cards: 0.5 })
//
// Solid parts are welded by position first (colours averaged), so meshes whose facets were split
// for crisp shading (rocks) decimate as one closed surface instead of tearing apart island by
// island; then they are collapsed to `ratio` of their triangles. When the weld closed split seams
// (different normals on either side) the custom normals are dropped and the facets come back from
// the auto-smooth angle (`facetAngle`, degrees): edges sharper than that stay crisp.
// Cut-out cards (materials with `alpha`: leaves, fronds, petals) are thinned to a `cards`
// fraction of the islands and the survivors are enlarged about their centres, at most by
// `maxGrow` (1.3): far crowns keep their outline without growing spiky starbursts.
// The input mesh is never modified.
import { PolyMesh, mixVerts } from '../modeler/index.js';
import { triangulateFace } from '../modeler/PolyMesh.js';

/** Largest enlargement of a thinned-out card (relative to its full-detail size). */
export const MAX_CARD_GROW = 1.3;
/** Weld distance (metres) used to close split seams before decimation. */
export const WELD_DISTANCE = 1e-4;

const DEG = Math.PI / 180;

/** Cut-out card material (alpha-tested leaves, petals, blades). */
export const isCardMaterial = (desc) => !!(desc && desc.alpha);

/** Card enlargement for a kept fraction `cards` (area-preserving, capped at `maxGrow`). */
export const cardGrow = (cards, maxGrow = MAX_CARD_GROW) => Math.min(maxGrow, 1 / Math.sqrt(Math.max(cards, 0.05)));

/** Connected islands (face lists) of `faces`, in first-face order. */
export function faceIslands(faces) {
  const parent = new Map();
  const find = (v) => {
    let r = v;
    while (parent.get(r) !== r) r = parent.get(r);
    for (let c = v; c !== r;) { const n = parent.get(c); parent.set(c, r); c = n; }
    return r;
  };
  for (const f of faces) {
    for (const v of f.v) if (!parent.has(v)) parent.set(v, v);
    for (let i = 1; i < f.v.length; i++) parent.set(find(f.v[i]), find(f.v[0]));
  }
  const islands = new Map();
  for (const f of faces) {
    const r = find(f.v[0]);
    let list = islands.get(r);
    if (!list) islands.set(r, (list = []));
    list.push(f);
  }
  return [...islands.values()];
}

/**
 * Share of vertices that sit on a split seam: co-located with another vertex whose normal differs
 * (rock facets split for crisp shading). Plain duplicates (UV seams, same normal) do not count.
 */
export function seamShare(mesh) {
  const verts = mesh.verts();
  if (!verts.length) return 0;
  const q = 1 / WELD_DISTANCE;
  const first = new Map();
  let seam = 0;
  const seen = new Set();
  for (const v of verts) {
    const key = `${Math.round(v.p.x * q)},${Math.round(v.p.y * q)},${Math.round(v.p.z * q)}`;
    const o = first.get(key);
    if (!o) { first.set(key, v); continue; }
    const differs = (o.n && v.n) ? o.n.dot(v.n) < 0.999 : !!o.n !== !!v.n;
    if (!differs) continue;
    if (!seen.has(o)) { seen.add(o); seam++; }
    seam++;
  }
  return seam / verts.length;
}

/**
 * Replace every n-gon that the ear clipper cannot fully triangulate (warped or self-overlapping
 * in its own plane: it would render with missing triangles) by a fan around its centre, so a closed
 * surface stays closed through decimation. In place; returns the number of faces fixed.
 */
export function closeNgons(mesh) {
  let fixed = 0;
  const out = [];
  for (const f of mesh.faces) {
    const n = f.v.length;
    if (n <= 3 || triangulateFace(f).length === n - 2) { out.push(f); continue; }
    const c = mixVerts(f.v);
    const cuv = f.uv ? [f.uv.reduce((s, u) => s + u[0], 0) / n, f.uv.reduce((s, u) => s + u[1], 0) / n] : null;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const g = f.like([f.v[i], f.v[j], c], f.uv ? [[...f.uv[i]], [...f.uv[j]], [...cuv]] : null);
      g.tags = f.tags ? [...f.tags] : null;
      out.push(g);
    }
    fixed++;
  }
  mesh.faces = out;
  return fixed;
}

/**
 * Weld the faces of `mesh` by position (in place; colours, wind and groups averaged). Returns true
 * when split seams were closed: the custom normals are then dropped and every face is smooth-shaded
 * up to `facetAngle` degrees, so the decimated surface gets its crisp facets back from the angle.
 */
export function weldSolids(mesh, { facetAngle = 35, seamThreshold = 0.05 } = {}) {
  if (!mesh.faces.length) return false;
  const faceted = seamShare(mesh) >= seamThreshold;
  mesh.weld(WELD_DISTANCE, { keep: 'mean' });
  closeNgons(mesh);
  if (faceted) {
    for (const v of mesh.verts()) v.n = null;
    for (const f of mesh.faces) f.smooth = true;
    mesh.autoSmoothAngle = facetAngle * DEG;
  }
  return faceted;
}

/**
 * Generic low-detail version of a mesh.
 *   ratio       fraction of the solid triangles kept (quadric collapse)
 *   cards       fraction of the card islands kept (an even subset); 0 drops every card
 *   grow        enlargement of the kept cards (default: area-preserving, capped at maxGrow)
 *   weld        weld solids by position before decimating (default true)
 *   facetAngle  auto-smooth angle (degrees) restoring crisp facets on welded split meshes
 *   merge       material descriptor: every solid face is moved to it before decimating (one draw)
 */
export function lodMesh(poly, {
  ratio = 0.4, cards = 0.5, grow = null, maxGrow = MAX_CARD_GROW, weld = true, facetAngle = 35, merge = null,
} = {}) {
  const src = poly.clone();
  const isCard = src.materials.map(isCardMaterial);
  const cardFaces = src.faces.filter((f) => isCard[f.mat]);
  const solidFaces = src.faces.filter((f) => !isCard[f.mat]);

  // --- cards: keep an even subset of the islands, scaled up about their centres ---------------
  const kept = [];
  const k = grow ?? cardGrow(cards, maxGrow);
  let i = 0;
  for (const faces of faceIslands(cardFaces)) {
    const keep = Math.floor((i + 1) * cards) > Math.floor(i * cards);
    i++;
    if (!keep) continue;
    const verts = new Set();
    for (const f of faces) for (const v of f.v) verts.add(v);
    let cx = 0, cy = 0, cz = 0;
    for (const v of verts) { cx += v.p.x; cy += v.p.y; cz += v.p.z; }
    cx /= verts.size; cy /= verts.size; cz /= verts.size;
    if (k !== 1) for (const v of verts) v.p.set(cx + (v.p.x - cx) * k, cy + (v.p.y - cy) * k, cz + (v.p.z - cz) * k);
    kept.push(...faces);
  }

  // --- solids: weld, then collapse decimation ---------------------------------------------------
  const out = new PolyMesh();
  out.materials = src.materials;
  out.autoSmoothAngle = src.autoSmoothAngle;
  out.edgeData = src.edgeData;
  out.faces = solidFaces;
  out.name = poly.name;
  if (weld) weldSolids(out, { facetAngle });
  if (merge) {
    const slot = out.materialSlot(merge);
    for (const f of out.faces) f.mat = slot;
  }
  const welded = out.faces;
  let tris = 0;
  for (const f of welded) tris += f.v.length - 2;
  if (tris > 80 && ratio < 1) {
    try {
      out.decimate({ ratio });
    } catch {
      out.faces = welded; // keep the full-detail solids rather than fail the build
    }
  }
  out.faces.push(...kept);
  return out;
}
