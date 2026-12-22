// Main-thread side of the grass tile builder (see grassWorker.js).
//
// For each tile, fill() copies the terrain nodes the tile reads (heights and the material layers that are
// not all zero there) into one transferable buffer, and adds a wet threshold per node so the builder can
// reproduce the map's isWet(x, z) hook - WorldMap#waterLevelAt: the level of the nearest node's water body
// above the bilinear ground height - without calling it once per blade:
//   dry   the node's water level is at or below the lowest ground in its rounding cell -> never wet
//   wet   it is above the highest ground there -> always wet
//   shore otherwise: the level is found by bisection (to the last bit of a double) between the lowest and
//         the highest point of the cell, and a blade is wet when its ground height is below it.
// The bilinear ground of a cell takes its extremes at the 9 corner / mid points of the cell's four
// quarter cells, so one probe of isWet (two for wet nodes) classifies a node. Classes are cached per node
// (one byte per terrain node) and dropped when the terrain changes (terrain.version).

export const FIELD_WET = 1;
const LAYER_FLAGS = [['dirt', 2], ['sand', 4], ['rock', 8], ['snow', 16]];
const DRY = 1, WET = 2, SHORE = 3;
const INSIDE = 0.5 - 1e-6; // probes stay strictly inside a node's rounding cell [i - 0.5, i + 0.5)
const OFFSETS = [-INSIDE, 0, INSIDE];

/** Bytes of a request buffer for a region of n terrain nodes. */
export const fieldBytes = (n) => 32 * n;

export class GrassFields {
  /**
   * @param terrain Terrain
   * @param isWet   (x, z) => boolean, or null (no water)
   * @param cover   (x, z) => 0..1, share of the blades that stand there (ecology.js), or null
   */
  constructor(terrain, isWet = null, cover = null) {
    this.terrain = terrain;
    this.cover = cover;
    this.isWet = typeof isWet === 'function' ? isWet : null;
    this.version = terrain.version;
    this.classes = null; // Uint8Array(res * res), 0 = not classified yet
    this.shore = new Map(); // node -> wet threshold (blade wet when its ground height < threshold)
    this.probes = 0; // isWet calls so far (statistics)
  }

  /**
   * Node rectangle covering everything a tile at (x0, z0) of the given size reads: candidates inside the
   * tile, their slope / normal samples one cell away and the bilinear neighbours. Also the smaller node
   * rectangle a blade's wet test can read (the node nearest to a point inside the tile). Writes into `out`.
   */
  region(x0, z0, size, out) {
    const { res, cell } = this.terrain;
    const half = this.terrain.size / 2;
    out.i0 = Math.max(0, Math.floor((x0 - cell + half) / cell) - 1);
    out.j0 = Math.max(0, Math.floor((z0 - cell + half) / cell) - 1);
    const i1 = Math.min(res - 1, Math.floor((x0 + size + cell + half) / cell) + 2);
    const j1 = Math.min(res - 1, Math.floor((z0 + size + cell + half) / cell) + 2);
    out.w = Math.max(0, i1 - out.i0 + 1);
    out.h = Math.max(0, j1 - out.j0 + 1);
    // Math.round((x + half) / cell) for x in [x0, x0 + size], one node of slack for rounding.
    out.wi0 = Math.max(out.i0, Math.round((x0 + half) / cell) - 1);
    out.wj0 = Math.max(out.j0, Math.round((z0 + half) / cell) - 1);
    out.wi1 = Math.min(i1, Math.round((x0 + size + half) / cell) + 1);
    out.wj1 = Math.min(j1, Math.round((z0 + size + half) / cell) + 1);
    return out;
  }

  /**
   * Copies the region into `buf` (at least fieldBytes(w * h) bytes). Returns the request flags
   * (FIELD_WET and the layer bits of grassWorker.js), or -1 when no blade can grow in the region
   * (no grass layer there, or all of it under water).
   */
  fill(r, buf) {
    const t = this.terrain;
    if (t.version !== this.version) this.reset();
    const n = r.w * r.h;
    if (n === 0) return -1;
    const res = t.res, w = r.w;
    const H = new Float32Array(buf, 8 * n, n);
    const G = new Float32Array(buf, 12 * n, n);
    const heights = t.heights, grass = t.layers.grass;
    let anyGrass = false;
    for (let j = 0; j < r.h; j++) {
      const src = (r.j0 + j) * res + r.i0, dst = j * w;
      for (let i = 0; i < w; i++) {
        H[dst + i] = heights[src + i];
        let g = grass[src + i];
        if (g > 0 && this.cover) g *= this.cover((r.i0 + i) * t.cell - t.size / 2, (r.j0 + j) * t.cell - t.size / 2);
        G[dst + i] = g;
        if (g > 0) anyGrass = true;
      }
    }
    if (!anyGrass) return -1;
    let flags = 0;
    for (let l = 0; l < LAYER_FLAGS.length; l++) {
      const data = t.layers[LAYER_FLAGS[l][0]];
      const A = new Float32Array(buf, (16 + 4 * l) * n, n);
      let any = false;
      for (let j = 0; j < r.h; j++) {
        const src = (r.j0 + j) * res + r.i0, dst = j * w;
        for (let i = 0; i < w; i++) {
          const v = data[src + i];
          A[dst + i] = v;
          if (v !== 0) any = true;
        }
      }
      if (any) flags |= LAYER_FLAGS[l][1];
    }
    if (this.isWet) {
      // Only the nodes a blade's wet test can read are classified; the rest of T is never read.
      const T = new Float64Array(buf, 0, n);
      T.fill(-Infinity);
      let wet = 0, dry = 0, all = 0;
      for (let j = r.wj0; j <= r.wj1; j++) {
        for (let i = r.wi0; i <= r.wi1; i++) {
          const c = this.classify(i, j), o = (j - r.j0) * w + (i - r.i0);
          all++;
          if (c === DRY) dry++;
          else if (c === WET) { T[o] = Infinity; wet++; }
          else T[o] = this.shore.get(j * res + i);
        }
      }
      if (wet === all) return -1;
      if (dry < all) flags |= FIELD_WET;
    }
    return flags;
  }

  /** Wet class of terrain node (i, j): DRY, WET or SHORE (cached). */
  classify(i, j) {
    const t = this.terrain;
    const res = t.res;
    if (!this.classes) this.classes = new Uint8Array(res * res);
    const k = j * res + i;
    const known = this.classes[k];
    if (known) return known;
    const half = t.size / 2, cell = t.cell, H = t.heights, maxF = res - 1.0001;
    let lo = Infinity, hi = -Infinity, lx = 0, lz = 0, hx = 0, hz = 0;
    for (let b = 0; b < 3; b++) {
      const z = -half + (j + OFFSETS[b]) * cell;
      for (let a = 0; a < 3; a++) {
        const x = -half + (i + OFFSETS[a]) * cell;
        // Terrain#heightAt(x, z), inline (no call per probe)
        let fx = (x + half) / cell, fz = (z + half) / cell;
        fx = fx < 0 ? 0 : fx > maxF ? maxF : fx;
        fz = fz < 0 ? 0 : fz > maxF ? maxF : fz;
        const ii = fx | 0, jj = fz | 0, u = fx - ii, v = fz - jj, kk = jj * res + ii;
        const h = H[kk] * (1 - u) * (1 - v) + H[kk + 1] * u * (1 - v) + H[kk + res] * (1 - u) * v + H[kk + res + 1] * u * v;
        if (h < lo) { lo = h; lx = x; lz = z; }
        if (h > hi) { hi = h; hx = x; hz = z; }
      }
    }
    let c;
    this.probes++;
    if (!this.isWet(lx, lz)) c = DRY;
    else {
      this.probes++;
      if (this.isWet(hx, hz)) c = WET;
      else {
        c = SHORE;
        this.shore.set(k, this._threshold(lx, lz, hx, hz));
      }
    }
    this.classes[k] = c;
    return c;
  }

  /** Bisects the segment from a wet point to a dry point of one node's cell; returns the dry end's height. */
  _threshold(wx, wz, dx, dz) {
    for (let it = 0; it < 64; it++) {
      const mx = (wx + dx) / 2, mz = (wz + dz) / 2;
      if ((mx === wx && mz === wz) || (mx === dx && mz === dz)) break;
      this.probes++;
      if (this.isWet(mx, mz)) { wx = mx; wz = mz; } else { dx = mx; dz = mz; }
    }
    return this.terrain.heightAt(dx, dz);
  }

  reset() {
    this.version = this.terrain.version;
    if (this.classes) this.classes.fill(0);
    this.shore.clear();
  }
}
