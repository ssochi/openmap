// Proxies: cheap opaque stand-ins for distant trees and bushes, built from the full-detail mesh
// (so they follow every seed and param without extra settings). registry.js picks them per level.
//
//   crownProxy(poly, { k: 9, rim: 0.05 })   broadleaf crown as k soft blobs fitted to the leaf cards
//                                           (seeded k-means), coloured and lit like the cards they
//                                           replace, plus the outermost cards as a leafy rim
//   spireProxy(poly, { tiers: 7, sectors: 1 })   conifer as stacked cones fitted to the needles
//                                           (sectors > 1: an irregular brim that follows the boughs)
//   blobProxy(poly, { k: 4 })               any leafy mass (bushes): crownProxy without rim or wood
//
// Proxies are opaque (no alpha test, so early-Z and hidden-surface removal work on tile GPUs) and use
// one material for the trunk and the foliage (one draw); only the rim cards keep their cut-out material.
import { Color, Vector3 } from 'three';
import { PolyMesh, Vert, icoSphere, uvSphere } from '../modeler/index.js';
import { TAU, rng as makeRng } from '../modeler/math.js';
import { closeNgons, faceIslands, isCardMaterial } from './lod.js';

const isFoliage = (d) => !!(d && d.foliage);
const tris = (faces) => faces.reduce((s, f) => s + f.v.length - 2, 0);

/** Faces of `poly` by role: cards (foliage cut-outs), foliage (opaque leaves / needles), wood (the rest). */
export function foliageParts(poly) {
  const cards = [], foliage = [], wood = [];
  for (const f of poly.faces) {
    const d = poly.materials[f.mat];
    if (isCardMaterial(d)) (isFoliage(d) ? cards : wood).push(f);
    else if (isFoliage(d)) foliage.push(f);
    else wood.push(f);
  }
  return { cards, foliage, wood };
}

/**
 * What kind of crown a model has: 'crown' when leaf cards carry it (broadleaf trees), 'spire' when
 * opaque foliage does (conifers: needles), null without foliage.
 */
export function foliageKind(poly) {
  const { cards, foliage } = foliageParts(poly);
  const c = tris(cards), f = tris(foliage);
  if (c + f === 0) return null;
  return c >= f ? 'crown' : 'spire';
}

/**
 * Opaque material of a proxy, derived from the foliage it replaces: same lighting (translucency,
 * rim, shadow tint), no cut-out, back faces culled unless `double`.
 */
export function proxyMaterial(desc = {}, { double = false } = {}) {
  const { alpha, alphaTest, side, castShadow, ...rest } = desc;
  void alpha; void alphaTest; void castShadow;
  const out = { ...rest, foliage: true };
  if (double && side === 'double') out.side = 'double';
  return out;
}

/** Most common descriptor among `faces` (by triangle count). */
function dominantMaterial(poly, faces) {
  const count = new Map();
  for (const f of faces) count.set(f.mat, (count.get(f.mat) || 0) + f.v.length - 2);
  let best = -1, n = -1;
  for (const [m, c] of count) if (c > n || (c === n && m < best)) { best = m; n = c; }
  return best >= 0 ? poly.materials[best] : null;
}

// ------------------------------------------------------------------ k-means

/**
 * Deterministic k-means (k-means++ seeding from `r`, Lloyd iterations) on a flat xyz array.
 * Returns { centres: Float64Array(k * 3), assign: Int32Array(n), k }.
 */
export function kmeans(pts, k, r, iterations = 14) {
  const n = pts.length / 3;
  k = Math.max(1, Math.min(k, n));
  const centres = new Float64Array(k * 3);
  const d2 = new Float64Array(n).fill(Infinity);
  let pick = Math.floor(r() * n);
  for (let c = 0; c < k; c++) {
    centres[3 * c] = pts[3 * pick]; centres[3 * c + 1] = pts[3 * pick + 1]; centres[3 * c + 2] = pts[3 * pick + 2];
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const dx = pts[3 * i] - centres[3 * c], dy = pts[3 * i + 1] - centres[3 * c + 1], dz = pts[3 * i + 2] - centres[3 * c + 2];
      const d = dx * dx + dy * dy + dz * dz;
      if (d < d2[i]) d2[i] = d;
      sum += d2[i];
    }
    let t = r() * sum;
    pick = n - 1;
    for (let i = 0; i < n; i++) { t -= d2[i]; if (t <= 0) { pick = i; break; } }
  }
  const assign = new Int32Array(n).fill(-1);
  const acc = new Float64Array(k * 4);
  for (let it = 0; it < iterations; it++) {
    let moved = 0;
    for (let i = 0; i < n; i++) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < k; c++) {
        const dx = pts[3 * i] - centres[3 * c], dy = pts[3 * i + 1] - centres[3 * c + 1], dz = pts[3 * i + 2] - centres[3 * c + 2];
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bd) { bd = d; best = c; }
      }
      if (assign[i] !== best) { assign[i] = best; moved++; }
    }
    if (!moved) break;
    acc.fill(0);
    for (let i = 0; i < n; i++) {
      const c = assign[i];
      acc[4 * c] += pts[3 * i]; acc[4 * c + 1] += pts[3 * i + 1]; acc[4 * c + 2] += pts[3 * i + 2]; acc[4 * c + 3]++;
    }
    for (let c = 0; c < k; c++) {
      const m = acc[4 * c + 3];
      if (m) { centres[3 * c] = acc[4 * c] / m; centres[3 * c + 1] = acc[4 * c + 1] / m; centres[3 * c + 2] = acc[4 * c + 2] / m; }
    }
  }
  return { centres, assign, k };
}

// ------------------------------------------------------------------ helpers

function uniqueVerts(faces) {
  const set = new Set();
  for (const f of faces) for (const v of f.v) set.add(v);
  return [...set];
}

/** Mean colour / normal / wind of the `count` source verts nearest to `p` (brute force over `src`). */
function sampleNearest(p, src, count, outCol, outN) {
  const best = [];
  for (const v of src) {
    const d = v.p.distanceToSquared(p);
    if (best.length < count) { best.push([d, v]); if (best.length === count) best.sort((a, b) => a[0] - b[0]); continue; }
    if (d >= best[count - 1][0]) continue;
    let i = count - 1;
    while (i > 0 && best[i - 1][0] > d) { best[i] = best[i - 1]; i--; }
    best[i] = [d, v];
  }
  outCol.setRGB(0, 0, 0);
  outN.set(0, 0, 0);
  let nc = 0, wind = 0;
  for (const [, v] of best) {
    if (v.col) { outCol.r += v.col.r; outCol.g += v.col.g; outCol.b += v.col.b; nc++; }
    if (v.n) outN.add(v.n);
    wind += v.wind;
  }
  if (nc) outCol.multiplyScalar(1 / nc); else outCol.setRGB(0.3, 0.5, 0.2);
  return best.length ? wind / best.length : 0;
}

/**
 * Decimated copy of `faces` (wood) as a standalone mesh, `ratio` of the triangles kept (relative to
 * `of`, default all of them); null when nothing is left. Callers pass only the visible wood.
 */
function reducedWood(poly, faces, ratio, of = null) {
  if (!faces.length || ratio <= 0) return null;
  const m = new PolyMesh();
  m.materials = poly.materials;
  m.autoSmoothAngle = poly.autoSmoothAngle;
  m.faces = faces;
  const w = m.clone();
  w.weld(1e-4, { keep: 'mean' });
  closeNgons(w);
  const n = tris(w.faces);
  const target = Math.round((of ?? n) * ratio);
  if (n > 24 && target < n) {
    try { w.decimate({ count: Math.max(target, 12), preserveMaterials: false }); } catch { /* keep the welded wood */ }
  }
  return w;
}

// ------------------------------------------------------------------ blobs

/**
 * Unit sphere for a blob: detail 2 = icosphere (80 tris), 1 = 8 x 4 sphere (48), 0 = icosahedron (20),
 * scaled so its mean silhouette (surface area / 4, Cauchy) equals the round sphere's: a coarse blob
 * would otherwise sit inside the shape it was fitted to.
 */
function unitBlob(detail) {
  const m = detail >= 2 ? icoSphere({ radius: 1, subdivisions: 1 })
    : detail === 1 ? uvSphere({ radius: 1, segments: 8, rings: 4 }) : icoSphere({ radius: 1, subdivisions: 0 });
  let area = 0;
  for (const f of m.faces) area += f.area();
  const k = Math.sqrt((4 * Math.PI) / area);
  for (const v of m.verts()) v.p.multiplyScalar(k);
  return m;
}

/**
 * Leafy mass as k opaque ellipsoids fitted to the foliage (seeded k-means over the card and leaf
 * vertices). Each blob reaches `scale` standard deviations of its cluster along x / y / z; faces
 * buried in a neighbouring blob are dropped. Blob vertices take the colour, wind and (bent) normal of
 * the nearest leaf cards, so the proxy keeps the crown's painted gradient and lit masses.
 *
 * options:
 *   k, detail        blob count and tessellation: 2 = 80 tris (icosphere), 1 = 48 (8 x 4 sphere), 0 = 20
 *   scale            blob radius in cluster standard deviations
 *   bend             0..1 how much of the cards' own normal replaces the blob's surface normal
 *   tone, crease, desat   colour: overall multiplier, darkening where blobs meet, desaturation
 *   wood, woodShare  fraction of the trunk / limb triangles kept (0 drops them; hidden wood is culled)
 *                    and the largest share of the budget the wood may take; limbs: false keeps only the
 *                    trunk below the crown
 *   rim, rimGrow     fraction of the cards kept as a leafy rim (outermost first) and their enlargement
 *   coat             true: the kept cards are spread evenly over the whole outer crown instead (a leafy coat)
 *   detail3          procedural detail of the opaque material (DETAIL_MODES), e.g. 'leafy'
 *   budget           triangle cap: the wood takes its share, the blobs coarsen to fit, the rim gets the rest
 *   seed             k-means seed
 */
export function blobProxy(poly, {
  k = 6, detail = 0, scale = 2, wrap = 0, cone = 0.6, quantile = 0.9, bend = 0.6, tone = 0.95, crease = 0.2, desat = 0.03,
  wood = 0, woodShare = 0.2, limbs = true,
  rim = 0, rimGrow = 1.3, coat = false, detail3 = null, budget = Infinity, seed = 1, minPoints = 6,
} = {}) {
  const parts = foliageParts(poly);
  const leafFaces = parts.cards.length ? parts.cards : parts.foliage;
  if (!leafFaces.length) return null;
  const cardVerts = uniqueVerts(leafFaces);
  const allVerts = uniqueVerts([...parts.cards, ...parts.foliage]);
  const opaque = proxyMaterial(dominantMaterial(poly, leafFaces));
  if (detail3) opaque.detail = detail3;
  const r = makeRng(`proxy:${seed}`);

  // Crown frame: a low centre (like the generator's crown shading) for the rim score.
  const lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const v of allVerts) { lo.min(v.p); hi.max(v.p); }
  const C = lo.clone().add(hi).multiplyScalar(0.5);
  C.y = lo.y + (hi.y - lo.y) * 0.15;

  // --- clusters
  const pts = new Float64Array(allVerts.length * 3);
  allVerts.forEach((v, i) => { pts[3 * i] = v.p.x; pts[3 * i + 1] = v.p.y; pts[3 * i + 2] = v.p.z; });
  const km = kmeans(pts, k, r);
  const cardSet = new Set(cardVerts);
  const members = Array.from({ length: km.k }, () => ({ all: [], cards: [] }));
  allVerts.forEach((v, i) => { const m = members[km.assign[i]]; m.all.push(v); if (cardSet.has(v)) m.cards.push(v); });
  const cosCone = Math.cos(cone);
  const blobs = [];
  for (let c = 0; c < km.k; c++) {
    const m = members[c];
    if (m.all.length < minPoints) continue;
    const ext = m.cards.length >= minPoints ? m.cards : m.all;
    const cen = new Vector3();
    for (const v of ext) cen.add(v.p);
    cen.multiplyScalar(1 / ext.length);
    const s = new Vector3();
    for (const v of ext) { s.x += (v.p.x - cen.x) ** 2; s.y += (v.p.y - cen.y) ** 2; s.z += (v.p.z - cen.z) ** 2; }
    const rad = new Vector3(Math.sqrt(s.x / ext.length), Math.sqrt(s.y / ext.length), Math.sqrt(s.z / ext.length)).multiplyScalar(scale);
    const big = Math.max(rad.x, rad.y, rad.z);
    rad.set(Math.max(rad.x, big * 0.3, 1e-3), Math.max(rad.y, big * 0.3, 1e-3), Math.max(rad.z, big * 0.3, 1e-3));
    // Offsets and distances of the cluster points, for the radial fit.
    const off = ext.map((v) => v.p.clone().sub(cen));
    const len = off.map((o) => o.length());
    const b = { c: cen, rad, src: ext, spin: r() * TAU };
    /** Radius of the blob towards unit direction u: the ellipsoid, pulled towards the cards found in a cone around u. */
    b.radiusAt = (u) => {
      const e = 1 / Math.sqrt((u.x / rad.x) ** 2 + (u.y / rad.y) ** 2 + (u.z / rad.z) ** 2);
      if (wrap <= 0) return e;
      const d = [];
      for (let i = 0; i < off.length; i++) {
        const l = len[i];
        if (l > 1e-9 && (off[i].x * u.x + off[i].y * u.y + off[i].z * u.z) >= cosCone * l) d.push(l);
      }
      if (d.length < minPoints) return e * (1 - wrap * 0.25);
      d.sort((x, y) => x - y);
      return e + (d[Math.min(d.length - 1, Math.floor(d.length * quantile))] - e) * wrap;
    };
    blobs.push(b);
  }
  if (!blobs.length) return null;
  // Reference shape of every blob (42 directions) for the "buried" tests.
  const refDirs = icoSphere({ radius: 1, subdivisions: 1 }).verts().map((v) => v.p.clone().normalize());
  for (const b of blobs) {
    const cs = Math.cos(b.spin), ss = Math.sin(b.spin);
    b.dirs = refDirs.map((d) => new Vector3(d.x * cs - d.z * ss, d.y, d.x * ss + d.z * cs));
    b.radii = b.dirs.map((u) => b.radiusAt(u));
  }
  const inside = (p, skip, shrink) => {
    for (const b of blobs) {
      if (b === skip) continue;
      const dx = p.x - b.c.x, dy = p.y - b.c.y, dz = p.z - b.c.z;
      const l = Math.hypot(dx, dy, dz);
      if (l < 1e-9) return true;
      let best = -2, bi = 0;
      for (let i = 0; i < b.dirs.length; i++) {
        const t = (b.dirs[i].x * dx + b.dirs[i].y * dy + b.dirs[i].z * dz) / l;
        if (t > best) { best = t; bi = i; }
      }
      if (l < shrink * b.radii[bi]) return true;
    }
    return false;
  };

  /** 0..1 how deep a point of blob `self` sits in the neighbouring blobs (1 = on their surface). */
  const creaseAt = (p, self) => {
    let occ = 0;
    for (const b of blobs) {
      if (b === self) continue;
      const dx = p.x - b.c.x, dy = p.y - b.c.y, dz = p.z - b.c.z;
      const l = Math.hypot(dx, dy, dz);
      let best = -2, bi = 0;
      for (let i = 0; i < b.dirs.length; i++) {
        const t = (b.dirs[i].x * dx + b.dirs[i].y * dy + b.dirs[i].z * dz) / Math.max(l, 1e-9);
        if (t > best) { best = t; bi = i; }
      }
      const d = l / b.radii[bi];
      if (d < 1.25) occ = Math.max(occ, Math.min(1, (1.25 - d) / 0.35));
    }
    return occ;
  };

  const build = (level) => {
    const faces = [];
    const col = new Color(), nrm = new Vector3(), u = new Vector3(), fc = new Vector3();
    blobs.forEach((b, bi) => {
      const ico = unitBlob(level);
      const cs = Math.cos(b.spin), ss = Math.sin(b.spin);
      const verts = ico.verts();
      for (const v of verts) {
        const k = v.p.length();
        u.set(v.p.x * cs - v.p.z * ss, v.p.y, v.p.x * ss + v.p.z * cs).normalize();
        v.p.copy(u).multiplyScalar(b.radiusAt(u) * k).add(b.c);
      }
      // Geometric normal of the fitted surface, bent towards the normals of the cards it replaces.
      const geo = ico.vertexNormals();
      for (const v of verts) {
        const sn = geo[v.i];
        v.wind = sampleNearest(v.p, b.src, 8, col, nrm);
        // Creases between blobs darken (the cards there sit in their neighbours' shade), and the
        // whole mass a little: a solid surface shows none of the dark gaps between cards.
        const occ = crease > 0 ? creaseAt(v.p, b) : 0;
        const k = tone * (1 - crease * occ);
        const lum = 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b;
        v.col = col.clone().lerp(new Color(lum, lum, lum), desat).multiplyScalar(k);
        if (nrm.lengthSq() > 1e-12) nrm.normalize(); else nrm.copy(sn);
        const n = sn.clone().lerp(nrm, bend);
        if (n.dot(sn) < 0.15) n.copy(sn).lerp(nrm, 0.25);
        v.n = n.normalize();
      }
      for (const f of ico.faces) if (!inside(f.center(fc), b, 0.94)) { f.blob = bi; faces.push(f); }
    });
    return faces;
  };

  // --- assemble within the budget: the wood (trunk silhouette) takes its share, the blobs coarsen
  // until they fit next to it, the rim cards get what is left.
  // Only the wood outside the blobs is kept (trunk, lower limbs; limbs: false keeps just the trunk
  // below the crown); the ratio applies to all the wood.
  const crownBase = lo.y + (hi.y - lo.y) * 0.05;
  const visibleWood = parts.wood.filter((f) => {
    const c = f.center(new Vector3());
    return (limbs || c.y < crownBase) && !inside(c, null, 0.92);
  });
  const allWood = tris(parts.wood);
  const woodAt = (w) => reducedWood(poly, visibleWood, w, allWood);
  let woodMesh = wood > 0 ? woodAt(wood) : null;
  for (let w = wood; woodMesh && tris(woodMesh.faces) > budget * woodShare && w > 0.005;) { w *= 0.7; woodMesh = woodAt(w); }
  let level = Math.max(0, Math.min(2, detail));
  let blobFaces = build(level);
  while (level > 0 && tris(blobFaces) + (woodMesh ? tris(woodMesh.faces) : 0) > budget) blobFaces = build(--level);
  // Still over: the wood gives way (down to nothing), then the smallest blobs go.
  for (let w = wood; woodMesh && tris(blobFaces) + tris(woodMesh.faces) > budget;) {
    w *= 0.7;
    woodMesh = w > 0.003 ? woodAt(w) : null;
  }
  if (tris(blobFaces) > budget) {
    const byBlob = new Map();
    for (const f of blobFaces) { const list = byBlob.get(f.blob) || []; list.push(f); byBlob.set(f.blob, list); }
    const order = [...byBlob.keys()].sort((a, b) => byBlob.get(a).length - byBlob.get(b).length || a - b);
    let n = tris(blobFaces);
    const drop = new Set();
    for (const b of order) { if (n <= budget) break; drop.add(b); n -= tris(byBlob.get(b)); }
    blobFaces = blobFaces.filter((f) => !drop.has(f.blob));
  }
  const out = new PolyMesh();
  out.name = poly.name;
  out.materials = [opaque];
  for (const f of blobFaces) { f.mat = 0; out.faces.push(f); }
  if (woodMesh) for (const f of woodMesh.faces) { const g = f.like(f.v, f.uv); g.mat = 0; out.faces.push(g); }

  if (rim > 0 && parts.cards.length) {
    const left = budget - tris(out.faces);
    const islands = faceIslands(parts.cards).map((faces) => {
      const ctr = new Vector3();
      const vs = uniqueVerts(faces);
      for (const v of vs) ctr.add(v.p);
      ctr.multiplyScalar(1 / vs.length);
      return { faces, ctr, vs, score: Math.hypot(ctr.x - C.x, (ctr.y - C.y) * 0.6, ctr.z - C.z) };
    });
    // Stable order: by score, ties by original order.
    const order = islands.map((x, i) => i).sort((a, b) => islands[b].score - islands[a].score || a - b);
    let want = Math.round(islands.length * rim);
    const perCard = islands.length ? tris(islands[0].faces) : 2;
    if (Number.isFinite(left)) want = Math.max(0, Math.min(want, Math.floor(left / Math.max(perCard, 1))));
    // Coat: every n-th card (in build order, so all clumps get their share) of the outer three quarters.
    const outer = coat ? order.slice(0, Math.round(order.length * 0.75)).sort((a, b) => a - b) : null;
    const keep = outer ? Array.from({ length: Math.min(want, outer.length) }, (_, i) => outer[Math.floor((i * outer.length) / Math.min(want, outer.length))])
      : order.slice(0, want).sort((a, b) => a - b);
    if (keep.length) {
      const cardDesc = dominantMaterial(poly, parts.cards);
      out.materials.push({ ...cardDesc });
      const map = new Map();
      for (const i of keep) {
        const isl = islands[i];
        for (const v of isl.vs) {
          const u = v.clone();
          u.p.sub(isl.ctr).multiplyScalar(rimGrow).add(isl.ctr);
          map.set(v, u);
        }
        for (const f of isl.faces) {
          const g = f.like(f.v.map((v) => map.get(v)), f.uv ? f.uv.map((u) => [u[0], u[1]]) : null);
          g.mat = 1;
          out.faces.push(g);
        }
      }
    }
  }
  return out;
}

/**
 * Broadleaf crown proxy: blobProxy with the trunk and limbs kept (decimated, hidden parts culled)
 * and, near, a leafy rim of the outermost cards. Defaults are the near level (L1, <= 750 tris).
 */
export function crownProxy(poly, { k = 9, detail = 2, wood = 0.1, rim = 0.05, budget = 750, ...rest } = {}) {
  return blobProxy(poly, { k, detail, wood, rim, budget, ...rest });
}

// ------------------------------------------------------------------ spire

/**
 * Conifer proxy: stacked cones fitted to the needles (radius per height band: a high percentile of
 * the needle vertices' distance from the band's axis), coloured from the bough tops (brim) and
 * undersides (inner skirt). sectors > 1 gives every brim its own radius per direction, so the
 * outline keeps the irregular boughs; jag > 0 pulls every other brim vertex in and up by that share, so a tier
 * reads as separate boughs (even `segments`); the trunk below the crown is kept (decimated).
 */
export function spireProxy(poly, { tiers = 7, segments = 7, sectors = 1, percentile = 0.9, wood = 0.06, skirt = 0.35, brim = 0.12, jag = 0, budget = 250 } = {}) {
  const parts = foliageParts(poly);
  const leafFaces = [...parts.foliage, ...parts.cards];
  if (!leafFaces.length) return null;
  const verts = uniqueVerts(leafFaces);
  const normals = new Map(verts.map((v) => [v, v.n]));
  let y0 = Infinity, y1 = -Infinity;
  for (const v of verts) { y0 = Math.min(y0, v.p.y); y1 = Math.max(y1, v.p.y); }
  const band = (y1 - y0) / tiers;
  const S = Math.max(1, sectors);
  const axis = [], rad = [], colTop = [], colLow = [];
  for (let t = 0; t < tiers; t++) {
    const lo = y0 + t * band, hi = lo + band;
    const inBand = verts.filter((v) => v.p.y >= lo && v.p.y <= hi);
    const ax = new Vector3();
    for (const v of inBand) ax.add(v.p);
    if (inBand.length) ax.multiplyScalar(1 / inBand.length); else if (axis.length) ax.copy(axis[t - 1]);
    ax.y = lo;
    axis.push(ax);
    const per = Array.from({ length: S }, () => []);
    const ct = new Color(0, 0, 0), cl = new Color(0, 0, 0);
    let nt = 0, nl = 0;
    for (const v of inBand) {
      const dx = v.p.x - ax.x, dz = v.p.z - ax.z;
      const sct = S === 1 ? 0 : Math.floor(((Math.atan2(dz, dx) / TAU) + 1) * S) % S;
      per[sct].push(Math.hypot(dx, dz));
      if (!v.col) continue;
      const n = normals.get(v);
      if (n && n.y > 0.2) { ct.add(v.col); nt++; } else { cl.add(v.col); nl++; }
    }
    const all = per.flat().sort((a, b) => a - b);
    const fallback = all.length ? all[Math.min(all.length - 1, Math.floor(all.length * percentile))] : (rad.length ? rad[t - 1][0] * 0.8 : 0.3);
    rad.push(per.map((list) => {
      if (list.length < 3) return fallback;
      list.sort((a, b) => a - b);
      return list[Math.min(list.length - 1, Math.floor(list.length * percentile))];
    }));
    colTop.push(nt ? ct.multiplyScalar(1 / nt) : new Color(0.2, 0.4, 0.3));
    colLow.push(nl ? cl.multiplyScalar(1 / nl) : colTop[t].clone().multiplyScalar(0.6));
  }
  // Radius of tier t towards angle a (sectors blended linearly).
  const radiusAt = (t, a) => {
    const row = rad[t];
    if (row.length === 1) return row[0];
    const x = ((a / TAU) % 1 + 1) % 1 * row.length - 0.5;
    const i0 = Math.floor(x), f = x - i0;
    const r0 = row[(i0 + row.length) % row.length], r1 = row[(i0 + 1) % row.length];
    return r0 + (r1 - r0) * f;
  };
  const seg = Math.max(3, S === 1 ? segments : Math.max(segments, S));
  const out = new PolyMesh();
  out.name = poly.name;
  out.materials = [proxyMaterial(dominantMaterial(poly, parts.foliage.length ? parts.foliage : parts.cards))];
  // Rings bottom -> top: per tier an inner skirt ring at the band bottom and the brim just above it.
  const rings = [];
  for (let t = 0; t < tiers; t++) {
    const lo = y0 + t * band;
    rings.push({ t, y: lo, k: skirt }, { t, y: lo + band * brim, k: 1 });
  }
  const ringVerts = rings.map(({ t, y, k }) => {
    const ax = axis[t];
    return Array.from({ length: seg }, (_, i) => {
      const a = ((i + (jag ? t * 0.63 : 0)) / seg) * TAU;
      const gap = jag > 0 && k >= 1 && i % 2 ? jag : 0;
      const rr = radiusAt(t, a) * k * (jag > 0 && k >= 1 && !gap ? 1 + jag * 0.35 : 1 - gap);
      const v = new Vert(new Vector3(ax.x + Math.cos(a) * rr, y + gap * band * 0.9, ax.z + Math.sin(a) * rr));
      v.col = colLow[t].clone().lerp(colTop[t], k >= 1 ? (gap ? 0.8 : jag > 0 ? 1.2 : 1) : 0.15);
      return v;
    });
  });
  const tip = new Vert(new Vector3(axis[tiers - 1].x, y1, axis[tiers - 1].z));
  tip.col = colTop[tiers - 1].clone();
  for (let j = 0; j + 1 < ringVerts.length; j++) {
    const A = ringVerts[j], B = ringVerts[j + 1];
    for (let i = 0; i < seg; i++) {
      const i1 = (i + 1) % seg;
      out.addFace([A[i], A[i1], B[i1], B[i]], { smooth: true });
    }
  }
  const top = ringVerts[ringVerts.length - 1];
  for (let i = 0; i < seg; i++) out.addFace([top[i], top[(i + 1) % seg], tip], { smooth: true });
  // Close the bottom of the lowest skirt (seen from below when the camera is high).
  const bottom = ringVerts[0];
  const hub = new Vert(new Vector3(axis[0].x, y0, axis[0].z));
  hub.col = colLow[0].clone().multiplyScalar(0.8);
  for (let i = 0; i < seg; i++) out.addFace([bottom[(i + 1) % seg], bottom[i], hub], { smooth: true });
  out.flip(true); // lathe winding above runs clockwise seen from outside
  out.autoSmoothAngle = (60 * Math.PI) / 180;
  // Trunk: the part below the crown, decimated.
  if (wood > 0 && parts.wood.length) {
    const below = parts.wood.filter((f) => f.center(new Vector3()).y < y0 + band * 0.5);
    let w = reducedWood(poly, below, wood);
    let ratio = wood;
    while (w && tris(out.faces) + tris(w.faces) > budget && ratio > 0.01) { ratio *= 0.6; w = reducedWood(poly, below, ratio); }
    if (w) for (const f of w.faces) { const g = f.like(f.v, f.uv); g.mat = 0; out.faces.push(g); }
  }
  return out;
}

// ------------------------------------------------------------------ boughs

/**
 * Conifer proxy that keeps every bough where it is: each island of opaque foliage (a bough's needle
 * sheet, or its dark underside) becomes a small fan through its root, its highest point, its tip and
 * its two side extremes (4 triangles; `kite`: 2), spread a little (`spread`) to make up for the
 * serrated edge it replaces, and carries the original vertices' colours, normals and wind. Tiers, droop
 * and colour gradient survive at a fraction of the triangles. Loose quads (sheets built face by face)
 * are welded into strips first; cut-out fringes are dropped; with `under: false` the undersides go and
 * a dark heart cone (coloured like them) keeps the crown from looking hollow; the trunk below the
 * crown is kept (decimated). One material, derived from the needles.
 */
export function boughProxy(poly, { under = true, kite = false, spread = 1.15, heart = 0.22, wood = 0.12, budget = 750 } = {}) {
  const parts = foliageParts(poly);
  if (!parts.foliage.length) return null;
  const needles = dominantMaterial(poly, parts.foliage);
  const needleSlot = poly.materials.indexOf(needles);
  const out = new PolyMesh();
  out.name = poly.name;
  out.materials = [proxyMaterial(needles, { double: true })];
  let y0 = Infinity, y1 = -Infinity;
  for (const f of parts.foliage) for (const v of f.v) { y0 = Math.min(y0, v.p.y); y1 = Math.max(y1, v.p.y); }
  // Trunk axis per height: mean x / z of the wood near that height (falls back to the origin).
  const woodVerts = uniqueVerts(parts.wood);
  const axisAt = (y) => {
    let x = 0, z = 0, n = 0;
    for (const v of woodVerts) if (Math.abs(v.p.y - y) < 0.6) { x += v.p.x; z += v.p.z; n++; }
    return n ? [x / n, z / n] : [0, 0];
  };
  // Islands: sheets as built; loose single quads are welded by position into strips.
  const own = faceIslands(parts.foliage);
  const loose = new PolyMesh();
  loose.materials = poly.materials;
  loose.faces = own.filter((faces) => tris(faces) <= 2).flat();
  const welded = loose.clone();
  welded.weld(1e-4, { keep: 'mean' });
  const islands = [...own.filter((faces) => tris(faces) > 2), ...faceIslands(welded.faces)];
  const copy = new Map();
  const dup = (v) => { let u = copy.get(v); if (!u) copy.set(v, (u = v.clone())); return u; };
  const underCol = new Color(0, 0, 0);
  let underN = 0;
  for (const faces of islands) {
    const isUnder = faces[0].mat !== needleSlot;
    const vs = uniqueVerts(faces);
    if (isUnder) for (const v of vs) if (v.col) { underCol.add(v.col); underN++; }
    if (isUnder && !under) continue;
    if (tris(faces) <= 2) { for (const f of faces) out.addFace(f.v.map(dup), { smooth: true }); continue; }
    const nrm = new Vector3();
    for (const f of faces) nrm.add(f.areaNormal(new Vector3()));
    const cy = vs.reduce((acc, v) => acc + v.p.y, 0) / vs.length;
    const [ax, az] = axisAt(cy);
    const hd = (v) => Math.hypot(v.p.x - ax, v.p.z - az);
    let root = vs[0], tip = vs[0];
    for (const v of vs) { if (hd(v) < hd(root)) root = v; if (hd(v) > hd(tip)) tip = v; }
    const dir = new Vector3(tip.p.x - root.p.x, 0, tip.p.z - root.p.z);
    if (dir.lengthSq() < 1e-10) { for (const f of faces) out.addFace(f.v.map(dup), { smooth: true }); continue; }
    dir.normalize();
    const side = new Vector3(-dir.z, 0, dir.x);
    const lat = (v) => side.x * (v.p.x - root.p.x) + side.z * (v.p.z - root.p.z);
    let left = vs[0], right = vs[0], mid = vs[0];
    for (const v of vs) {
      if (lat(v) > lat(left)) left = v;
      if (lat(v) < lat(right)) right = v;
      if (v.p.y > mid.p.y) mid = v;
    }
    // Spread the side extremes away from the root-tip line (the teeth between them are cut off).
    const wide = (v) => {
      const u = dup(v);
      if (v === root || v === tip || v === mid) return u;
      const t = lat(v) * (spread - 1);
      u.p.x += side.x * t; u.p.z += side.z * t;
      return u;
    };
    const tri = (a, b, c) => {
      if (a === b || b === c || a === c) return;
      const fn = b.p.clone().sub(a.p).cross(c.p.clone().sub(a.p));
      if (fn.lengthSq() < 1e-14) return;
      const verts = fn.dot(nrm) >= 0 ? [a, b, c] : [a, c, b];
      out.addFace(verts.map(wide), { smooth: true });
    };
    if (kite || isUnder || mid === root || mid === tip || mid === left || mid === right) { tri(root, left, tip); tri(root, tip, right); } else {
      tri(root, left, mid); tri(root, mid, right); tri(mid, left, tip); tri(mid, tip, right);
    }
  }
  // Without the undersides: a dark heart cone inside the crown, so it does not read hollow.
  if (!under && heart > 0 && underN) {
    underCol.multiplyScalar(1 / underN);
    let rMax = 0;
    for (const f of parts.foliage) for (const v of f.v) { const [ax, az] = axisAt(v.p.y); rMax = Math.max(rMax, Math.hypot(v.p.x - ax, v.p.z - az)); }
    const [bx, bz] = axisAt(y0), [tx, tz] = axisAt(y1);
    const base = y0 + (y1 - y0) * 0.05, seg = 6;
    const apex = new Vert(new Vector3(tx, y1 - (y1 - y0) * 0.04, tz));
    apex.col = underCol.clone().multiplyScalar(1.2);
    const ring = Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * TAU;
      const v = new Vert(new Vector3(bx + Math.cos(a) * rMax * heart, base, bz + Math.sin(a) * rMax * heart));
      v.col = underCol.clone();
      return v;
    });
    for (let i = 0; i < seg; i++) out.addFace([ring[(i + 1) % seg], ring[i], apex], { smooth: true });
  }
  for (const f of out.faces) f.mat = 0;
  // Trunk below the crown.
  if (wood > 0 && parts.wood.length) {
    const below = parts.wood.filter((f) => f.center(new Vector3()).y < y0 + (y1 - y0) * 0.08);
    let ratio = wood, w = reducedWood(poly, below, ratio);
    while (w && tris(out.faces) + tris(w.faces) > budget && ratio > 0.01) { ratio *= 0.6; w = reducedWood(poly, below, ratio); }
    if (w) for (const f of w.faces) { const g = f.like(f.v, f.uv); g.mat = 0; out.faces.push(g); }
  }
  return out;
}
