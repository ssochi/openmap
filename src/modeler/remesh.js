// Volume-based modelling: Remesh modifier (voxel / blocks / smooth / sharp), signed-distance
// modelling (sdfMesh + sdf helpers) and Blender-style metaballs.
//
// Every path samples a scalar field on a regular grid (negative = inside) and polygonises it
// with manifold surface nets: one vertex per connected surface sheet of a cell, one quad per
// grid edge that crosses the surface. The output is all quads, watertight and manifold (the
// shared-face ambiguities are resolved with the asymptotic decider, so neighbouring cells
// always agree), with outward normals.
import { Color, Vector3 } from 'three';
import { Face, PolyMesh, Vert, triangulateFace } from './PolyMesh.js';
import { color as toColor } from './math.js';

const MAX_CELLS = 2 ** 24; // ~16.7 M cells (256^3)

// --------------------------------------------------------------- cell tables
// Corner c = dx + 2 dy + 4 dz. Edges: x edges 0..3 (dy + 2 dz), y edges 4..7 (dx + 2 dz),
// z edges 8..11 (dx + 2 dy).
const EDGE_C = [];
for (let e = 0; e < 12; e++) {
  const axis = e >> 2, m = e & 3;
  let c0;
  if (axis === 0) c0 = 2 * (m & 1) + 4 * (m >> 1);
  else if (axis === 1) c0 = (m & 1) + 4 * (m >> 1);
  else c0 = (m & 1) + 2 * (m >> 1);
  EDGE_C.push([c0, c0 + (1 << axis)]);
}
const EDGE_OF = {};
EDGE_C.forEach(([a, b], e) => { EDGE_OF[`${a}_${b}`] = e; EDGE_OF[`${b}_${a}`] = e; });
const FACE_C = [], FACE_E = [];
for (let A = 0; A < 3; A++) {
  for (let s = 0; s < 2; s++) {
    const B = (A + 1) % 3, C = (A + 2) % 3;
    const cs = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([b, c]) => (s << A) | (b << B) | (c << C));
    FACE_C.push(cs);
    FACE_E.push(cs.map((c, m) => EDGE_OF[`${c}_${cs[(m + 1) % 4]}`]));
  }
}
// Quad emission: for the three "far" edges of a cell (3, 7, 11), the four cells around the edge
// in counter-clockwise order about +axis as [di, dj, dk, localEdge], and the edge's start corner.
const QUAD = [
  { e: 3, start: 6, cells: [[0, 0, 0, 3], [0, 1, 0, 2], [0, 1, 1, 0], [0, 0, 1, 1]] },
  { e: 7, start: 5, cells: [[0, 0, 0, 7], [0, 0, 1, 5], [1, 0, 1, 4], [1, 0, 0, 6]] },
  { e: 11, start: 3, cells: [[0, 0, 0, 11], [1, 0, 0, 10], [1, 1, 0, 8], [0, 1, 0, 9]] },
];

// ---------------------------------------------------------------------- grid

function normBounds(b) {
  if (!b) return null;
  if (Array.isArray(b)) return { min: [...b[0]], max: [...b[1]] };
  const arr = (v) => (Array.isArray(v) ? [...v] : [v.x, v.y, v.z]);
  return { min: arr(b.min), max: arr(b.max) };
}

/** Grid aligned to multiples of h covering [min, max] plus `pad` cells. */
function makeGrid(min, max, h, pad = 2) {
  const lo = [0, 1, 2].map((a) => Math.floor(min[a] / h - 1e-9) - pad);
  const hi = [0, 1, 2].map((a) => Math.ceil(max[a] / h + 1e-9) + pad);
  const n = [0, 1, 2].map((a) => hi[a] - lo[a]);
  const cells = n[0] * n[1] * n[2];
  if (cells > MAX_CELLS) {
    throw new Error(`remesh: grid of ${n.join('x')} cells is too fine (max ${MAX_CELLS}); use a larger voxel size`);
  }
  const sx = n[0] + 1, sy = n[1] + 1, sz = n[2] + 1;
  return {
    h, nx: n[0], ny: n[1], nz: n[2], sx, sy, sz, sxy: sx * sy,
    o: [lo[0] * h, lo[1] * h, lo[2] * h],
    f: new Float32Array(sx * sy * sz),
  };
}

/** Make every point on the outer layer of the grid "outside" so the surface is closed. */
function closeBorder(g) {
  const { sx, sy, sz, f } = g;
  const eps = g.h * 1e-3;
  for (let k = 0; k < sz; k++) {
    for (let j = 0; j < sy; j++) {
      for (let i = 0; i < sx; i++) {
        if (i > 0 && j > 0 && k > 0 && i < sx - 1 && j < sy - 1 && k < sz - 1) { i = sx - 2; continue; }
        const id = i + sx * (j + sy * k);
        if (!(f[id] >= eps)) f[id] = eps;
      }
    }
  }
}

/** Trilinear sample of the grid field (clamped to the grid). */
function sampleGrid(g, x, y, z) {
  const fx = Math.min(Math.max((x - g.o[0]) / g.h, 0), g.nx - 1e-6);
  const fy = Math.min(Math.max((y - g.o[1]) / g.h, 0), g.ny - 1e-6);
  const fz = Math.min(Math.max((z - g.o[2]) / g.h, 0), g.nz - 1e-6);
  const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
  const u = fx - i, v = fy - j, w = fz - k;
  const { f, sx, sxy } = g;
  const id = i + sx * j + sxy * k;
  const c00 = f[id] + (f[id + 1] - f[id]) * u;
  const c10 = f[id + sx] + (f[id + sx + 1] - f[id + sx]) * u;
  const c01 = f[id + sxy] + (f[id + sxy + 1] - f[id + sxy]) * u;
  const c11 = f[id + sxy + sx] + (f[id + sxy + sx + 1] - f[id + sxy + sx]) * u;
  const c0 = c00 + (c10 - c00) * v, c1 = c01 + (c11 - c01) * v;
  return c0 + (c1 - c0) * w;
}

// ---------------------------------------------------------- surface extractor

function solve3(A, b, out) {
  const [a, b1, c, d, e, f] = A; // symmetric: [xx, xy, xz, yy, yz, zz]
  const c00 = d * f - e * e, c01 = c * e - b1 * f, c02 = b1 * e - c * d;
  const det = a * c00 + b1 * c01 + c * c02;
  if (Math.abs(det) < 1e-18) return false;
  const c11 = a * f - c * c, c12 = b1 * c - a * e, c22 = a * d - b1 * b1;
  out[0] = (c00 * b[0] + c01 * b[1] + c02 * b[2]) / det;
  out[1] = (c01 * b[0] + c11 * b[1] + c12 * b[2]) / det;
  out[2] = (c02 * b[0] + c12 * b[1] + c22 * b[2]) / det;
  return true;
}

/**
 * Polygonise grid.f (negative inside) with manifold surface nets.
 * opts: { mode: 'voxel' | 'smooth' | 'sharp', sample(x,y,z) -> value (for projection),
 *         normal(x,y,z, out) (sharp mode), relax: iterations (smooth mode) }
 * Returns { pos: number[] (xyz), quads: number[] (4 per quad), cell: number[] (cell index per vertex) }.
 */
function extract(g, opts = {}) {
  const { mode = 'voxel', sample = null, normal = null } = opts;
  const { nx, ny, nz, sx, sxy, f, h, o } = g;
  const ncells = nx * ny * nz;
  const slot = new Int32Array(ncells).fill(-1);
  let edgeVert = [];
  let cellIds = [];
  let pos = [], cellOf = [];
  const cellStride = [1, nx, nx * ny];
  const v = new Float64Array(8);
  const parent = new Int8Array(12);
  const find = (x) => { while (parent[x] !== x) x = parent[x] = parent[parent[x]]; return x; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  const cross = new Uint8Array(12);
  const cp = new Float64Array(36); // crossing points
  const acc = new Float64Array(12 * 4);
  const rootId = new Int32Array(12);
  const nrm = [0, 0, 0];
  const qef = new Float64Array(6), qb = new Float64Array(3), qs = new Float64Array(3);
  const cOff = [0, 1, sx, sx + 1, sxy, sxy + 1, sxy + sx, sxy + sx + 1];

  // One pass over all cells. `flip` holds ambiguous faces whose decider result is inverted;
  // returns the faces where both neighbouring cells join the two crossings of an ambiguous
  // face into one sheet (that would give a dual edge with four quads).
  const build = (flip) => {
  for (const c of cellIds) slot[c] = -1;
  edgeVert = []; cellIds = []; pos = []; cellOf = [];
  const doubles = new Map();
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      let id = sx * j + sxy * k;
      for (let i = 0; i < nx; i++, id++) {
        const ci = i + nx * (j + ny * k);
        let mask = 0;
        for (let c = 0; c < 8; c++) { v[c] = f[id + cOff[c]]; if (v[c] < 0) mask |= 1 << c; }
        if (mask === 0 || mask === 255) continue;
        for (let e = 0; e < 12; e++) {
          parent[e] = e;
          const [c0, c1] = EDGE_C[e];
          cross[e] = ((mask >> c0) & 1) !== ((mask >> c1) & 1) ? 1 : 0;
        }
        for (let fc = 0; fc < 6; fc++) {
          const fe = FACE_E[fc];
          let n = 0;
          for (let m = 0; m < 4; m++) n += cross[fe[m]];
          if (n === 2) {
            let a = -1;
            for (let m = 0; m < 4; m++) if (cross[fe[m]]) { if (a < 0) a = fe[m]; else union(a, fe[m]); }
          } else if (n === 4) {
            const cs = FACE_C[fc];
            const a = v[cs[0]], b = v[cs[1]], c = v[cs[2]], d = v[cs[3]];
            const den = a + c - b - d;
            const saddle = Math.abs(den) > 1e-30 ? (a * c - b * d) / den : (a + b + c + d) / 4;
            let join = (saddle < 0) === (a < 0);
            if (flip && flip.has(3 * ((fc & 1) ? ci : ci - cellStride[fc >> 1]) + (fc >> 1))) join = !join;
            if (join) { union(fe[0], fe[1]); union(fe[2], fe[3]); } else { union(fe[3], fe[0]); union(fe[1], fe[2]); }
          }
        }
        for (let fc = 0; fc < 6; fc++) {
          const fe = FACE_E[fc];
          if (cross[fe[0]] && cross[fe[1]] && cross[fe[2]] && cross[fe[3]] && find(fe[0]) === find(fe[2])) {
            const fid = 3 * ((fc & 1) ? ci : ci - cellStride[fc >> 1]) + (fc >> 1);
            doubles.set(fid, (doubles.get(fid) || 0) + 1);
          }
        }
        const s = cellIds.length;
        slot[ci] = s;
        cellIds.push(ci);
        for (let e = 0; e < 12; e++) rootId[e] = -1;
        acc.fill(0);
        const x0 = o[0] + i * h, y0 = o[1] + j * h, z0 = o[2] + k * h;
        for (let e = 0; e < 12; e++) {
          if (!cross[e]) { edgeVert.push(-1); continue; }
          const [c0, c1] = EDGE_C[e];
          const t = v[c0] / (v[c0] - v[c1]);
          const px = x0 + h * ((c0 & 1) + (e >> 2 === 0 ? t : 0));
          const py = y0 + h * (((c0 >> 1) & 1) + (e >> 2 === 1 ? t : 0));
          const pz = z0 + h * (((c0 >> 2) & 1) + (e >> 2 === 2 ? t : 0));
          cp[3 * e] = px; cp[3 * e + 1] = py; cp[3 * e + 2] = pz;
          const r = find(e);
          if (rootId[r] < 0) { rootId[r] = pos.length / 3; pos.push(0, 0, 0); cellOf.push(ci); }
          edgeVert.push(rootId[r]);
          acc[4 * r] += px; acc[4 * r + 1] += py; acc[4 * r + 2] += pz; acc[4 * r + 3]++;
        }
        for (let r = 0; r < 12; r++) {
          if (rootId[r] < 0) continue;
          const vi = rootId[r];
          let px = acc[4 * r] / acc[4 * r + 3], py = acc[4 * r + 1] / acc[4 * r + 3], pz = acc[4 * r + 2] / acc[4 * r + 3];
          if (mode === 'sharp' && normal) {
            // dual contouring: minimise sum (n . (x - p))^2 + w |x - mass|^2
            const w = 0.05;
            qef[0] = qef[3] = qef[5] = w; qef[1] = qef[2] = qef[4] = 0;
            qb[0] = w * px; qb[1] = w * py; qb[2] = w * pz;
            for (let e = 0; e < 12; e++) {
              if (!cross[e] || find(e) !== r) continue;
              normal(cp[3 * e], cp[3 * e + 1], cp[3 * e + 2], nrm);
              const d = nrm[0] * cp[3 * e] + nrm[1] * cp[3 * e + 1] + nrm[2] * cp[3 * e + 2];
              qef[0] += nrm[0] * nrm[0]; qef[1] += nrm[0] * nrm[1]; qef[2] += nrm[0] * nrm[2];
              qef[3] += nrm[1] * nrm[1]; qef[4] += nrm[1] * nrm[2]; qef[5] += nrm[2] * nrm[2];
              qb[0] += nrm[0] * d; qb[1] += nrm[1] * d; qb[2] += nrm[2] * d;
            }
            if (solve3(qef, qb, qs)) {
              const m = h * 0.02;
              px = Math.min(Math.max(qs[0], x0 - m), x0 + h + m);
              py = Math.min(Math.max(qs[1], y0 - m), y0 + h + m);
              pz = Math.min(Math.max(qs[2], z0 - m), z0 + h + m);
            }
          }
          pos[3 * vi] = px; pos[3 * vi + 1] = py; pos[3 * vi + 2] = pz;
        }
      }
    }
  }
  return doubles;
  };

  // Resolve "tunnel" ambiguities: flipping such a face splits the sheet on both sides.
  // Faces sharing a cell are flipped in separate rounds (flips of one cell interact).
  const flip = new Set();
  for (let round = 0; round < 16; round++) {
    const doubles = build(flip);
    const busy = new Set();
    let added = 0;
    for (const [fid, n] of doubles) {
      if (n < 2) continue;
      const lower = Math.floor(fid / 3), upper = lower + cellStride[fid % 3];
      if (busy.has(lower) || busy.has(upper)) continue;
      busy.add(lower); busy.add(upper);
      if (flip.has(fid)) flip.delete(fid); else flip.add(fid);
      added++;
    }
    if (!added) break;
  }

  // quads: one per crossing grid edge, emitted from the cell that has it as edge 3 / 7 / 11
  const quads = [];
  for (let s = 0; s < cellIds.length; s++) {
    const ci = cellIds[s];
    const i = ci % nx, j = Math.floor(ci / nx) % ny, k = Math.floor(ci / (nx * ny));
    for (const qd of QUAD) {
      if (edgeVert[12 * s + qd.e] < 0) continue;
      const q = [];
      for (const [di, dj, dk, le] of qd.cells) {
        const ii = i + di, jj = j + dj, kk = k + dk;
        if (ii >= nx || jj >= ny || kk >= nz) { q.length = 0; break; }
        const sl = slot[ii + nx * (jj + ny * kk)];
        if (sl < 0) { q.length = 0; break; }
        q.push(edgeVert[12 * sl + le]);
      }
      if (q.length !== 4) continue;
      const pid = i + sx * j + sxy * k + cOff[qd.start];
      if (f[pid] < 0) quads.push(q[0], q[1], q[2], q[3]);
      else quads.push(q[3], q[2], q[1], q[0]);
    }
  }

  const nv = pos.length / 3;
  const project = (iters) => {
    if (!sample) return;
    const e = h * 0.25;
    for (let vi = 0; vi < nv; vi++) {
      let x = pos[3 * vi], y = pos[3 * vi + 1], z = pos[3 * vi + 2];
      const ox = x, oy = y, oz = z;
      for (let it = 0; it < iters; it++) {
        const val = sample(x, y, z);
        const gx = (sample(x + e, y, z) - sample(x - e, y, z)) / (2 * e);
        const gy = (sample(x, y + e, z) - sample(x, y - e, z)) / (2 * e);
        const gz = (sample(x, y, z + e) - sample(x, y, z - e)) / (2 * e);
        const g2 = gx * gx + gy * gy + gz * gz;
        if (!(g2 > 1e-20)) break;
        let sx_ = -val * gx / g2, sy_ = -val * gy / g2, sz_ = -val * gz / g2;
        const len = Math.hypot(sx_, sy_, sz_);
        if (len > h * 0.5) { const sc = (h * 0.5) / len; sx_ *= sc; sy_ *= sc; sz_ *= sc; }
        x += sx_; y += sy_; z += sz_;
      }
      // never move further than ~one voxel from the surface-nets position (no fold-overs)
      const dx = x - ox, dy = y - oy, dz = z - oz, dl = Math.hypot(dx, dy, dz);
      const lim = h * 0.75;
      if (dl > lim) { const sc = lim / dl; x = ox + dx * sc; y = oy + dy * sc; z = oz + dz * sc; }
      pos[3 * vi] = x; pos[3 * vi + 1] = y; pos[3 * vi + 2] = z;
    }
  };

  if (mode === 'voxel') project(2);
  if (mode === 'smooth') {
    // tangential relaxation + re-projection gives evenly spaced, round quads
    const nb = Array.from({ length: nv }, () => new Set());
    for (let q = 0; q < quads.length; q += 4) {
      for (let m = 0; m < 4; m++) { const a = quads[q + m], b = quads[q + (m + 1) % 4]; nb[a].add(b); nb[b].add(a); }
    }
    const tmp = new Float64Array(nv * 3);
    project(2);
    for (let it = 0; it < (opts.relax ?? 3); it++) {
      for (let vi = 0; vi < nv; vi++) {
        let x = 0, y = 0, z = 0;
        for (const w of nb[vi]) { x += pos[3 * w]; y += pos[3 * w + 1]; z += pos[3 * w + 2]; }
        const n = nb[vi].size || 1;
        tmp[3 * vi] = pos[3 * vi] * 0.5 + (x / n) * 0.5;
        tmp[3 * vi + 1] = pos[3 * vi + 1] * 0.5 + (y / n) * 0.5;
        tmp[3 * vi + 2] = pos[3 * vi + 2] * 0.5 + (z / n) * 0.5;
      }
      for (let m = 0; m < nv * 3; m++) pos[m] = tmp[m];
      project(2);
    }
  }
  return { pos, quads, cell: cellOf };
}

/** Minecraft-style blocks: one cube face between every inside and outside grid sample. */
function extractBlocks(g) {
  const { sx, sy: syy, sz, sxy, f, h, o } = g;
  const csx = sx + 1, csxy = (sx + 1) * (syy + 1);
  const map = new Map();
  const pos = [], quads = [];
  const corner = (i, j, k) => {
    const key = i + csx * j + csxy * k;
    let id = map.get(key);
    if (id === undefined) {
      id = pos.length / 3;
      map.set(key, id);
      pos.push(o[0] + (i - 0.5) * h, o[1] + (j - 0.5) * h, o[2] + (k - 0.5) * h);
    }
    return id;
  };
  // faces of the unit cube around a sample, CCW from outside: [axis, sign, corner offsets]
  const FACES = [
    [0, 1, [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]],
    [0, -1, [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]],
    [1, 1, [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]]],
    [1, -1, [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
    [2, 1, [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]],
    [2, -1, [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]]],
  ];
  const step = [1, sx, sxy];
  for (let k = 1; k < sz - 1; k++) {
    for (let j = 1; j < syy - 1; j++) {
      for (let i = 1; i < sx - 1; i++) {
        const id = i + sx * j + sxy * k;
        if (!(f[id] < 0)) continue;
        for (const [axis, sign, cs] of FACES) {
          if (f[id + sign * step[axis]] < 0) continue;
          for (const [a, b, c] of cs) quads.push(corner(i + a, j + b, k + c));
        }
      }
    }
  }
  return { pos, quads, cell: null };
}

function toMesh(res, { smooth = true } = {}) {
  const m = new PolyMesh();
  const verts = [];
  for (let i = 0; i < res.pos.length; i += 3) verts.push(new Vert(new Vector3(res.pos[i], res.pos[i + 1], res.pos[i + 2])));
  for (let q = 0; q < res.quads.length; q += 4) {
    m.faces.push(new Face([verts[res.quads[q]], verts[res.quads[q + 1]], verts[res.quads[q + 2]], verts[res.quads[q + 3]]], 0, smooth));
  }
  return { mesh: m, verts };
}

// --------------------------------------------------------- triangle helpers

/** Closest point on triangle: returns squared distance, writes barycentrics (u, v, w) to out. */
function closestTri(px, py, pz, T, t, out) {
  const o = 9 * t;
  const ax = T[o], ay = T[o + 1], az = T[o + 2];
  const abx = T[o + 3] - ax, aby = T[o + 4] - ay, abz = T[o + 5] - az;
  const acx = T[o + 6] - ax, acy = T[o + 7] - ay, acz = T[o + 8] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let u, v, w;
  if (d1 <= 0 && d2 <= 0) { u = 1; v = 0; w = 0; } else {
    const bpx = px - T[o + 3], bpy = py - T[o + 4], bpz = pz - T[o + 5];
    const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) { u = 0; v = 1; w = 0; } else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) { const s = d1 / (d1 - d3); u = 1 - s; v = s; w = 0; } else {
        const cpx = px - T[o + 6], cpy = py - T[o + 7], cpz = pz - T[o + 8];
        const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) { u = 0; v = 0; w = 1; } else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) { const s = d2 / (d2 - d6); u = 1 - s; v = 0; w = s; } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              const s = (d4 - d3) / (d4 - d3 + (d5 - d6)); u = 0; v = 1 - s; w = s;
            } else {
              const den = 1 / (va + vb + vc);
              v = vb * den; w = vc * den; u = 1 - v - w;
            }
          }
        }
      }
    }
  }
  const qx = ax + abx * v + acx * w, qy = ay + aby * v + acy * w, qz = az + abz * v + acz * w;
  if (out) { out[0] = u; out[1] = v; out[2] = w; }
  return (px - qx) ** 2 + (py - qy) ** 2 + (pz - qz) ** 2;
}

// ------------------------------------------------------------------- remesh

/**
 * Remesh modifier: rebuild the mesh from its volume on a voxel grid.
 *   remesh(0.05)                                   voxel size in metres (Blender: Voxel Size)
 *   remesh({ voxel, mode: 'voxel' | 'smooth' | 'sharp' | 'blocks', adaptivity: 0, smoothShading, color: true })
 * 'voxel' = Blender's voxel remesh (quads, smooth surface), 'smooth' adds relaxation, 'sharp' uses
 * dual contouring to keep hard edges, 'blocks' gives Minecraft-like cubes. Inside / outside is a
 * winding-number vote along the three axes, so overlapping or intersecting closed shells are
 * united (how Blender users merge blobs) and small holes are tolerated. adaptivity (0..1)
 * decimates flat areas afterwards. color transfers vertex / face colours (and material slots)
 * from the nearest source surface point. Edge marks and UVs are dropped.
 */
PolyMesh.prototype.remesh = function remesh(opts = {}) {
  if (typeof opts === 'number') opts = { voxel: opts };
  const { mode = 'voxel', adaptivity = 0, smoothShading = mode === 'smooth', color = true } = opts;
  const verts = this.verts();
  if (!verts.length) return this;
  const faces = this.faces;
  const triList = [], triFace = [], triVerts = [];
  faces.forEach((f, fi) => {
    if (f.v.length < 3) return;
    for (const t of triangulateFace(f)) {
      for (const k of t) triList.push(f.v[k].p.x, f.v[k].p.y, f.v[k].p.z);
      triVerts.push(f.v[t[0]].i, f.v[t[1]].i, f.v[t[2]].i);
      triFace.push(fi);
    }
  });
  const T = Float64Array.from(triList);
  const nt = triFace.length;
  const b = this.bounds();
  const size = Math.max(b.size.x, b.size.y, b.size.z);
  const h = opts.voxel ?? size / 48;
  const g = makeGrid(b.min.toArray(), b.max.toArray(), h, 2);
  const { sx, sy: syy, sz, sxy, o } = g;
  const npts = sx * syy * sz;

  // unsigned distance in a narrow band + nearest triangle
  const band = h * 1.5;
  const dist = new Float32Array(npts).fill(Infinity);
  const near = new Int32Array(npts).fill(-1);
  for (let t = 0; t < nt; t++) {
    const p = 9 * t;
    const lo = [0, 1, 2].map((a) => Math.max(0, Math.ceil((Math.min(T[p + a], T[p + 3 + a], T[p + 6 + a]) - band - o[a]) / h)));
    const hi = [0, 1, 2].map((a, ai) => Math.min([sx, syy, sz][ai] - 1, Math.floor((Math.max(T[p + a], T[p + 3 + a], T[p + 6 + a]) + band - o[a]) / h)));
    for (let k = lo[2]; k <= hi[2]; k++) {
      for (let j = lo[1]; j <= hi[1]; j++) {
        for (let i = lo[0]; i <= hi[0]; i++) {
          const id = i + sx * j + sxy * k;
          const d2 = closestTri(o[0] + i * h, o[1] + j * h, o[2] + k * h, T, t, null);
          const d = Math.sqrt(d2);
          if (d < dist[id]) { dist[id] = d; near[id] = t; }
        }
      }
    }
  }

  // inside / outside: winding number along rays parallel to each axis, majority vote
  const votes = new Uint8Array(npts);
  const dims = [sx, syy, sz], strides = [1, sx, sxy];
  const jit = [h * 0.000123457, h * 0.000371231];
  for (let A = 0; A < 3; A++) {
    const B = (A + 1) % 3, C = (A + 2) % 3;
    const nB = dims[B], nC = dims[C];
    const rows = nB * nC;
    const counts = new Int32Array(rows + 1);
    const hitsOf = (cb) => {
      for (let t = 0; t < nt; t++) {
        const p = 9 * t;
        const b0 = T[p + B], c0 = T[p + C], b1 = T[p + 3 + B], c1 = T[p + 3 + C], b2 = T[p + 6 + B], c2 = T[p + 6 + C];
        const den = (b1 - b0) * (c2 - c0) - (b2 - b0) * (c1 - c0);
        if (Math.abs(den) < 1e-30) continue;
        const jb0 = Math.max(0, Math.ceil((Math.min(b0, b1, b2) - o[B] - jit[0]) / h));
        const jb1 = Math.min(nB - 1, Math.floor((Math.max(b0, b1, b2) - o[B] - jit[0]) / h));
        const jc0 = Math.max(0, Math.ceil((Math.min(c0, c1, c2) - o[C] - jit[1]) / h));
        const jc1 = Math.min(nC - 1, Math.floor((Math.max(c0, c1, c2) - o[C] - jit[1]) / h));
        for (let jc = jc0; jc <= jc1; jc++) {
          const yc = o[C] + jc * h + jit[1];
          for (let jb = jb0; jb <= jb1; jb++) {
            const yb = o[B] + jb * h + jit[0];
            const u = ((b1 - yb) * (c2 - yc) - (b2 - yb) * (c1 - yc)) / den;
            const v = ((b2 - yb) * (c0 - yc) - (b0 - yb) * (c2 - yc)) / den;
            const w = 1 - u - v;
            if (u < 0 || v < 0 || w < 0) continue;
            cb(jb + nB * jc, u * T[p + A] + v * T[p + 3 + A] + w * T[p + 6 + A], den > 0 ? -1 : 1);
          }
        }
      }
    };
    hitsOf((row) => { counts[row + 1]++; });
    for (let r = 0; r < rows; r++) counts[r + 1] += counts[r];
    const fill = counts.slice(0, rows);
    const hx = new Float64Array(counts[rows]), hs = new Int8Array(counts[rows]);
    hitsOf((row, x, s) => { const at = fill[row]++; hx[at] = x; hs[at] = s; });
    const order = [];
    for (let jc = 0; jc < nC; jc++) {
      for (let jb = 0; jb < nB; jb++) {
        const row = jb + nB * jc;
        const a0 = counts[row], a1 = counts[row + 1];
        if (a0 === a1) continue;
        order.length = 0;
        for (let m = a0; m < a1; m++) order.push(m);
        order.sort((p, q) => hx[p] - hx[q] || hs[p] - hs[q]);
        let wnd = 0, m = 0;
        const base = jb * strides[B] + jc * strides[C];
        for (let ia = 0; ia < dims[A]; ia++) {
          const x = o[A] + ia * h;
          while (m < order.length && hx[order[m]] < x) wnd += hs[order[m++]];
          if (wnd !== 0) votes[base + ia * strides[A]]++;
        }
      }
    }
  }
  const f = g.f;
  for (let id = 0; id < npts; id++) {
    const d = Math.min(dist[id], h * 2);
    f[id] = votes[id] >= 2 ? -d : d;
  }
  closeBorder(g);

  let res;
  if (mode === 'blocks') res = extractBlocks(g);
  else {
    const triN = new Float64Array(nt * 3);
    for (let t = 0; t < nt; t++) {
      const p = 9 * t;
      const ux = T[p + 3] - T[p], uy = T[p + 4] - T[p + 1], uz = T[p + 5] - T[p + 2];
      const vx = T[p + 6] - T[p], vy = T[p + 7] - T[p + 1], vz = T[p + 8] - T[p + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      triN[3 * t] = nx / l; triN[3 * t + 1] = ny / l; triN[3 * t + 2] = nz / l;
    }
    const normal = (x, y, z, out) => {
      const t = nearestTri(g, near, T, x, y, z);
      if (t < 0) { out[0] = out[1] = out[2] = 0; return; }
      out[0] = triN[3 * t]; out[1] = triN[3 * t + 1]; out[2] = triN[3 * t + 2];
    };
    res = extract(g, { mode, sample: (x, y, z) => sampleGrid(g, x, y, z), normal });
  }

  const { mesh: out, verts: nverts } = toMesh(res, { smooth: smoothShading });
  // attribute transfer from the nearest source surface point
  const wantCol = color && (verts.some((v) => v.col) || faces.some((fc) => fc.col));
  const wantMat = this.materials.length > 1;
  if (wantCol || wantMat || verts.some((v) => v.wind)) {
    const bary = [0, 0, 0];
    const vtri = new Int32Array(nverts.length).fill(-1);
    nverts.forEach((nv, i) => {
      const t = nearestTri(g, near, T, nv.p.x, nv.p.y, nv.p.z);
      vtri[i] = t;
      if (t < 0) return;
      closestTri(nv.p.x, nv.p.y, nv.p.z, T, t, bary);
      const sv = [verts[triVerts[3 * t]], verts[triVerts[3 * t + 1]], verts[triVerts[3 * t + 2]]];
      nv.wind = sv[0].wind * bary[0] + sv[1].wind * bary[1] + sv[2].wind * bary[2];
      if (!wantCol) return;
      const fc = faces[triFace[t]].col;
      if (fc) { nv.col = fc.clone(); return; }
      if (!sv.some((x) => x.col)) return;
      const c = new Color(0, 0, 0);
      sv.forEach((x, m) => { const xc = x.col || WHITE; c.r += xc.r * bary[m]; c.g += xc.g * bary[m]; c.b += xc.b * bary[m]; });
      nv.col = c;
    });
    if (wantMat) {
      const index = new Map(nverts.map((x, i) => [x, i]));
      for (const fc of out.faces) {
        const tally = new Map();
        for (const x of fc.v) { const t = vtri[index.get(x)]; if (t >= 0) { const m = faces[triFace[t]].mat; tally.set(m, (tally.get(m) || 0) + 1); } }
        let best = 0, bc = -1;
        for (const [m, c] of tally) if (c > bc || (c === bc && m < best)) { best = m; bc = c; }
        fc.mat = best;
      }
    }
  }
  this.faces = out.faces;
  this.edgeData = new Map();
  if (adaptivity > 0 && mode !== 'blocks') {
    this.decimate({ maxError: adaptivity * h * 0.25, preserveBoundary: true, colorWeight: 4 });
  }
  return this;
};

const WHITE = new Color(1, 1, 1);

/** Nearest source triangle to a point, from the nearest-triangle ids of the surrounding samples. */
function nearestTri(g, near, T, x, y, z) {
  const i0 = Math.floor((x - g.o[0]) / g.h), j0 = Math.floor((y - g.o[1]) / g.h), k0 = Math.floor((z - g.o[2]) / g.h);
  let best = -1, bd = Infinity;
  for (let dk = -1; dk <= 2; dk++) {
    for (let dj = -1; dj <= 2; dj++) {
      for (let di = -1; di <= 2; di++) {
        const i = i0 + di, j = j0 + dj, k = k0 + dk;
        if (i < 0 || j < 0 || k < 0 || i >= g.sx || j >= g.sy || k >= g.sz) continue;
        const t = near[i + g.sx * j + g.sxy * k];
        if (t < 0 || t === best) continue;
        const d = closestTri(x, y, z, T, t, null);
        if (d < bd) { bd = d; best = t; }
      }
    }
  }
  return best;
}

// ------------------------------------------------------------------- sdfMesh

/**
 * Polygonise a signed distance function fn(x, y, z) -> d (negative inside).
 *   sdfMesh(sdf.smoothUnion(0.3, sdf.sphere([0,1,0], 1), sdf.box([0,0,0], [2,0.5,2])), { voxel: 0.05 })
 * opts: { bounds: [[x0,y0,z0],[x1,y1,z1]] (defaults to fn.bounds, set by the sdf helpers),
 *         voxel (metres) | resolution (cells along the longest side, default 64),
 *         mode: 'voxel' | 'smooth' | 'sharp' | 'blocks', smoothShading: true,
 *         color: (x, y, z) => colour (vertex colours) }
 * The surface is capped where it leaves the bounds.
 */
export function sdfMesh(fn, opts = {}) {
  const { resolution = 64, mode = 'voxel', smoothShading = mode !== 'blocks' && mode !== 'sharp', color = null } = opts;
  const bounds = normBounds(opts.bounds || fn.bounds);
  if (!bounds) throw new Error('sdfMesh: pass { bounds: [[x0,y0,z0],[x1,y1,z1]] }');
  const size = Math.max(...[0, 1, 2].map((a) => bounds.max[a] - bounds.min[a]));
  const h = opts.voxel ?? size / resolution;
  const g = makeGrid(bounds.min, bounds.max, h, 1);
  const { sx, sy: syy, sz, sxy, o, f } = g;
  for (let k = 0; k < sz; k++) {
    const z = o[2] + k * h;
    for (let j = 0; j < syy; j++) {
      const y = o[1] + j * h;
      let id = sx * j + sxy * k;
      for (let i = 0; i < sx; i++, id++) f[id] = fn(o[0] + i * h, y, z);
    }
  }
  closeBorder(g);
  const grad = (x, y, z, out) => {
    const e = h * 0.1;
    out[0] = fn(x + e, y, z) - fn(x - e, y, z);
    out[1] = fn(x, y + e, z) - fn(x, y - e, z);
    out[2] = fn(x, y, z + e) - fn(x, y, z - e);
    const l = Math.hypot(out[0], out[1], out[2]) || 1;
    out[0] /= l; out[1] /= l; out[2] /= l;
  };
  const inBounds = (x, y, z) => x > o[0] + h && y > o[1] + h && z > o[2] + h &&
    x < o[0] + (sx - 2) * h && y < o[1] + (syy - 2) * h && z < o[2] + (sz - 2) * h;
  const sample = (x, y, z) => (inBounds(x, y, z) ? fn(x, y, z) : sampleGrid(g, x, y, z));
  const res = mode === 'blocks' ? extractBlocks(g) : extract(g, { mode, sample, normal: grad });
  const { mesh, verts } = toMesh(res, { smooth: smoothShading });
  if (color) for (const v of verts) v.col = toColor(color(v.p.x, v.p.y, v.p.z));
  return mesh;
}

// ------------------------------------------------------------------ sdf helpers

const v3 = (p) => (Array.isArray(p) ? p : p && p.isVector3 ? [p.x, p.y, p.z] : [p, p, p]);
const withBounds = (fn, min, max) => { fn.bounds = { min, max }; return fn; };
const unionBounds = (fs, pad = 0) => {
  const bs = fs.map((f) => f.bounds).filter(Boolean);
  if (bs.length !== fs.length) return null;
  return {
    min: [0, 1, 2].map((a) => Math.min(...bs.map((b) => b.min[a])) - pad),
    max: [0, 1, 2].map((a) => Math.max(...bs.map((b) => b.max[a])) + pad),
  };
};
const attach = (fn, b) => { if (b) fn.bounds = b; return fn; };
const smin = (a, b, k) => {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k));
  return b + (a - b) * h - k * h * (1 - h);
};

/**
 * Signed distance helpers for sdfMesh. Every helper returns fn(x, y, z) with a .bounds
 * property, so sdfMesh(fn) needs no explicit bounds.
 */
export const sdf = {
  sphere(center = [0, 0, 0], radius = 1) {
    const [cx, cy, cz] = v3(center);
    return withBounds((x, y, z) => Math.hypot(x - cx, y - cy, z - cz) - radius,
      [cx - radius, cy - radius, cz - radius], [cx + radius, cy + radius, cz + radius]);
  },
  /** Axis-aligned box of full size [w, h, d]; round > 0 rounds the edges (same outer size). */
  box(center = [0, 0, 0], size = 1, round = 0) {
    const [cx, cy, cz] = v3(center);
    const [hx, hy, hz] = v3(size).map((s) => s / 2 - round);
    return withBounds((x, y, z) => {
      const qx = Math.abs(x - cx) - hx, qy = Math.abs(y - cy) - hy, qz = Math.abs(z - cz) - hz;
      const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0));
      return out + Math.min(Math.max(qx, qy, qz), 0) - round;
    }, [cx - hx - round, cy - hy - round, cz - hz - round], [cx + hx + round, cy + hy + round, cz + hz + round]);
  },
  /** Capsule between a and b; radius may differ at the two ends ([ra, rb]). */
  capsule(a, b, radius = 0.5) {
    const [ax, ay, az] = v3(a), [bx, by, bz] = v3(b);
    const [ra, rb] = Array.isArray(radius) ? radius : [radius, radius];
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const L2 = dx * dx + dy * dy + dz * dz || 1e-12;
    const r = Math.max(ra, rb);
    return withBounds((x, y, z) => {
      let t = ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      return Math.hypot(x - ax - dx * t, y - ay - dy * t, z - az - dz * t) - (ra + (rb - ra) * t);
    }, [Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.min(az, bz) - r], [Math.max(ax, bx) + r, Math.max(ay, by) + r, Math.max(az, bz) + r]);
  },
  /** Torus in the XZ plane. */
  torus(center = [0, 0, 0], radius = 1, tube = 0.25) {
    const [cx, cy, cz] = v3(center);
    const R = radius + tube;
    return withBounds((x, y, z) => Math.hypot(Math.hypot(x - cx, z - cz) - radius, y - cy) - tube,
      [cx - R, cy - tube, cz - R], [cx + R, cy + tube, cz + R]);
  },
  /** Vertical cylinder (Y axis) of full height, centred at center. */
  cylinder(center = [0, 0, 0], radius = 0.5, height = 1) {
    const [cx, cy, cz] = v3(center);
    return withBounds((x, y, z) => {
      const dx = Math.hypot(x - cx, z - cz) - radius, dy = Math.abs(y - cy) - height / 2;
      return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
    }, [cx - radius, cy - height / 2, cz - radius], [cx + radius, cy + height / 2, cz + radius]);
  },
  union(...fs) { return attach((x, y, z) => { let d = Infinity; for (const f of fs) d = Math.min(d, f(x, y, z)); return d; }, unionBounds(fs)); },
  intersect(...fs) { return attach((x, y, z) => { let d = -Infinity; for (const f of fs) d = Math.max(d, f(x, y, z)); return d; }, fs[0].bounds); },
  subtract(a, ...bs) { return attach((x, y, z) => { let d = a(x, y, z); for (const f of bs) d = Math.max(d, -f(x, y, z)); return d; }, a.bounds); },
  /** Smooth union with blend radius k (polynomial smooth min). */
  smoothUnion(k, ...fs) {
    return attach((x, y, z) => { let d = fs[0](x, y, z); for (let i = 1; i < fs.length; i++) d = smin(d, fs[i](x, y, z), k); return d; }, unionBounds(fs, k * 0.25));
  },
  smoothSubtract(k, a, b) { return attach((x, y, z) => -smin(-a(x, y, z), b(x, y, z), k), a.bounds); },
  smoothIntersect(k, a, b) { return attach((x, y, z) => -smin(-a(x, y, z), -b(x, y, z), k), a.bounds); },
  /** Grow (r > 0) or shrink the shape. */
  offset(f, r) {
    const b = f.bounds && { min: f.bounds.min.map((v) => v - Math.max(r, 0)), max: f.bounds.max.map((v) => v + Math.max(r, 0)) };
    return attach((x, y, z) => f(x, y, z) - r, b);
  },
  translate(f, offset) {
    const [ox, oy, oz] = v3(offset);
    const b = f.bounds && { min: [f.bounds.min[0] + ox, f.bounds.min[1] + oy, f.bounds.min[2] + oz], max: [f.bounds.max[0] + ox, f.bounds.max[1] + oy, f.bounds.max[2] + oz] };
    return attach((x, y, z) => f(x - ox, y - oy, z - oz), b);
  },
  /** Displace the surface by noise / any function (x, y, z) => offset; pad grows the bounds. */
  displace(f, fn, pad = 0) {
    const b = f.bounds && { min: f.bounds.min.map((v) => v - pad), max: f.bounds.max.map((v) => v + pad) };
    return attach((x, y, z) => f(x, y, z) + fn(x, y, z), b);
  },
};

// ------------------------------------------------------------------ metaballs

/**
 * Metaballs (Blender: Add > Metaball). elements:
 *   { type: 'ball' | 'capsule' | 'ellipsoid' | 'cube', p: [x,y,z], radius: 1, stiffness: 2,
 *     negative: false, color, size: [sx,sy,sz] (ellipsoid scale / capsule & cube half extents),
 *     rotation: [rx,ry,rz] (Euler XYZ, radians), a, b (capsule end points instead of p/size) }
 * Field (Blender's): sum of s (1 - d^2/r^2)^3 over the elements, surface where it reaches
 * `threshold` - a lone ball with the default stiffness 2 and threshold 0.6 has radius ~0.575 r,
 * exactly like Blender. opts: { resolution | voxel (cell size; default radius / 6 of the smallest
 * element), threshold: 0.6, smoothShading: true, mode: 'voxel' | 'smooth', colorSharpness: 1 }.
 * Element colours blend into vertex colours.
 */
export function metaballs(elements, opts = {}) {
  const { threshold = 0.6, smoothShading = true, mode = 'voxel', colorSharpness = 1 } = opts;
  const els = elements.map((e) => prepElement(e));
  const pos = els.filter((e) => e.s > 0);
  if (!pos.length) return new PolyMesh();
  const h = opts.voxel ?? opts.resolution ?? Math.min(...pos.map((e) => e.r)) / 6;
  const min = [0, 1, 2].map((a) => Math.min(...pos.map((e) => e.min[a])));
  const max = [0, 1, 2].map((a) => Math.max(...pos.map((e) => e.max[a])));
  const g = makeGrid(min, max, h, 1);
  const { sx, sy: syy, sz, sxy, o, f } = g;
  const sum = new Float32Array(f.length);
  for (const e of els) {
    const lo = [0, 1, 2].map((a) => Math.max(0, Math.ceil((e.min[a] - o[a]) / h)));
    const hi = [0, 1, 2].map((a) => Math.min([sx, syy, sz][a] - 1, Math.floor((e.max[a] - o[a]) / h)));
    for (let k = lo[2]; k <= hi[2]; k++) {
      for (let j = lo[1]; j <= hi[1]; j++) {
        for (let i = lo[0]; i <= hi[0]; i++) {
          sum[i + sx * j + sxy * k] += dens(e, o[0] + i * h, o[1] + j * h, o[2] + k * h);
        }
      }
    }
  }
  for (let i = 0; i < f.length; i++) f[i] = threshold - sum[i];
  closeBorder(g);
  const field = (x, y, z) => {
    let s = 0;
    for (const e of els) {
      if (x < e.min[0] || y < e.min[1] || z < e.min[2] || x > e.max[0] || y > e.max[1] || z > e.max[2]) continue;
      s += dens(e, x, y, z);
    }
    return threshold - s;
  };
  const res = extract(g, { mode, sample: field });
  const { mesh, verts } = toMesh(res, { smooth: smoothShading });
  const coloured = els.filter((e) => e.col && e.s > 0);
  if (coloured.length) {
    for (const v of verts) {
      const c = new Color(0, 0, 0);
      let wsum = 0;
      for (const e of coloured) {
        let w = dens(e, v.p.x, v.p.y, v.p.z);
        if (w <= 0) continue;
        if (colorSharpness !== 1) w **= colorSharpness;
        c.r += e.col.r * w; c.g += e.col.g * w; c.b += e.col.b * w;
        wsum += w;
      }
      if (wsum > 0) v.col = c.multiplyScalar(1 / wsum);
      else v.col = coloured[0].col.clone();
    }
  }
  return mesh;
}

function prepElement(e) {
  const type = e.type || 'ball';
  const r = e.radius ?? 1;
  let c = v3(e.p ?? [0, 0, 0]).slice();
  let size = e.size !== undefined ? v3(e.size).slice() : (type === 'ball' ? [0, 0, 0] : type === 'ellipsoid' ? [1, 1, 1] : [0.5, 0.5, 0.5]);
  let rot = e.rotation ? v3(e.rotation) : null;
  let R = null; // rows of the world -> local rotation
  if (type === 'capsule' && e.a && e.b) {
    const a = v3(e.a), b = v3(e.b);
    c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const L = Math.hypot(...d) || 1e-9;
    const ex = d.map((x) => x / L);
    const helper = Math.abs(ex[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let ez = [ex[1] * helper[2] - ex[2] * helper[1], ex[2] * helper[0] - ex[0] * helper[2], ex[0] * helper[1] - ex[1] * helper[0]];
    const lz = Math.hypot(...ez); ez = ez.map((x) => x / lz);
    const ey = [ez[1] * ex[2] - ez[2] * ex[1], ez[2] * ex[0] - ez[0] * ex[2], ez[0] * ex[1] - ez[1] * ex[0]];
    R = [ex, ey, ez];
    size = [L / 2, 0, 0];
    rot = null;
  } else if (rot) {
    const [x, y, z] = rot;
    const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy_ = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
    // local -> world matrix M = Rz Ry Rx (Euler XYZ); rows of M^T are its columns
    const M = [
      [cy * cz, sx * sy_ * cz - cx * sz, cx * sy_ * cz + sx * sz],
      [cy * sz, sx * sy_ * sz + cx * cz, cx * sy_ * sz - sx * cz],
      [-sy_, sx * cy, cx * cy],
    ];
    R = [[M[0][0], M[1][0], M[2][0]], [M[0][1], M[1][1], M[2][1]], [M[0][2], M[1][2], M[2][2]]];
  }
  if (type === 'capsule') size = [size[0], 0, 0];
  const s = (e.stiffness ?? 2) * (e.negative ? -1 : 1);
  // conservative world bounds of the influence region
  let ext;
  if (type === 'ellipsoid') ext = [r * size[0], r * size[1], r * size[2]];
  else ext = [size[0] + r, size[1] + r, size[2] + r];
  if (R) { const m = Math.hypot(...ext); ext = [m, m, m]; }
  return {
    type, c, r, rad2: 1 / (r * r), s, size, R,
    col: e.color !== undefined && e.color !== null ? toColor(e.color) : null,
    min: [c[0] - ext[0], c[1] - ext[1], c[2] - ext[2]], max: [c[0] + ext[0], c[1] + ext[1], c[2] + ext[2]],
  };
}

/** Blender's densfunc: s (1 - |d|^2 / r^2)^3, d in element space. */
function dens(e, x, y, z) {
  let dx = x - e.c[0], dy = y - e.c[1], dz = z - e.c[2];
  if (e.R) {
    const R = e.R;
    const lx = R[0][0] * dx + R[0][1] * dy + R[0][2] * dz;
    const ly = R[1][0] * dx + R[1][1] * dy + R[1][2] * dz;
    const lz = R[2][0] * dx + R[2][1] * dy + R[2][2] * dz;
    dx = lx; dy = ly; dz = lz;
  }
  const s = e.size;
  switch (e.type) {
    case 'cube':
      dz = dz > s[2] ? dz - s[2] : dz < -s[2] ? dz + s[2] : 0;
      dy = dy > s[1] ? dy - s[1] : dy < -s[1] ? dy + s[1] : 0;
    // falls through
    case 'capsule':
      dx = dx > s[0] ? dx - s[0] : dx < -s[0] ? dx + s[0] : 0;
      break;
    case 'ellipsoid':
      dx /= s[0]; dy /= s[1]; dz /= s[2];
      break;
    default:
  }
  const t = 1 - (dx * dx + dy * dy + dz * dz) * e.rad2;
  return t < 0 ? 0 : e.s * t * t * t;
}
