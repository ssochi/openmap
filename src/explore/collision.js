// What the walker bumps into: tree trunks, big rocks and placed landmarks as circles on the ground.
// Pure (no three.js, no DOM). main.js builds one PropGrid from the scatterer's instances after the map
// script ran and hands it to the walking physics as `ground.props` (physics.js: stepWalk).
//
// Everything low enough to step over (pebbles, slabs, scree, logs, plants, bushes) is left out.

/** Radius of the walker's body (m). */
export const WALKER_RADIUS = 0.35;

const TRUNK = 0.65; // trunk radius / footprint radius of the tree and stump assets
const SOLID = 0.8; // body radius / footprint radius of rocks and landmark props
const MIN_ROCK = 0.6; // rocks whose footprint is smaller than this (m) are stepped over

/** Circles [x, z, radius] in model space for shapes one circle does not fit (measured 0.5-1.8 m above their foot). */
const SHAPES = {
  'rock.arch': [[-3.7, 0, 1.3], [3.7, 0.4, 1.2]], // the two legs: you can walk through the opening
  'rock.cliffFace': [[-4.4, 0.6, 1.9], [-1.5, 0.4, 2.1], [1.5, 0.4, 2.1], [4.4, 0.2, 1.8]],
  'log.hollow': [[-0.3, -1.6, 0.7], [0, -0.5, 0.75], [0, 0.6, 0.75], [0.4, 1.7, 0.7]],
};
const LOW = new Set(['rock.small', 'rock.slab', 'rock.scree', 'log.fallen', 'log.driftwood', 'tree.sapling']);
const SOFT = new Set(['bush', 'flower', 'grass', 'plant', 'fern', 'reed', 'mushroom', 'lily', 'branch']);

/** Calls add(x, z, radius) for every circle of an instance { name, x, z, scale, radius, rotation? }. */
export function instanceCircles(inst, add) {
  const { name, x, z } = inst;
  const category = name.split('.')[0];
  if (LOW.has(name) || SOFT.has(category)) return;
  const shape = SHAPES[name];
  if (shape) {
    const s = inst.scale ?? 1, a = inst.rotation ?? 0, c = Math.cos(a), n = Math.sin(a);
    for (const [lx, lz, r] of shape) add(x + (lx * c + lz * n) * s, z + (lz * c - lx * n) * s, r * s);
    return;
  }
  const radius = inst.radius ?? 0;
  if (category === 'tree' || category === 'stump') add(x, z, radius * TRUNK);
  else if (category !== 'rock' || radius >= MIN_ROCK) add(x, z, radius * SOLID);
}

/** Circles in a uniform grid of flat arrays: a query reads one cell and allocates nothing. */
export class PropGrid {
  /**
   * @param {Array} instances  { name, x, z, scale, radius, rotation? }
   * @param {number} size      side of the square map (m), centred on the origin
   */
  constructor(instances, size, { cell = 4, body = WALKER_RADIUS } = {}) {
    this.cell = cell;
    this.half = size / 2;
    this.n = Math.max(1, Math.ceil(size / cell));
    const circles = [];
    for (const inst of instances) instanceCircles(inst, (x, z, r) => { if (r > 0) circles.push(x, z, r + body); });
    this.count = circles.length / 3;
    this.circles = Float32Array.from(circles);
    // Each circle is listed in every cell it touches: count, prefix sum, fill.
    this.start = new Uint32Array(this.n * this.n + 1);
    this._cells((k) => { this.start[k + 1]++; });
    for (let k = 0; k < this.n * this.n; k++) this.start[k + 1] += this.start[k];
    this.items = new Uint32Array(this.start[this.n * this.n]);
    const next = this.start.slice();
    this._cells((k, i) => { this.items[next[k]++] = i; });
  }

  _cells(visit) {
    const { circles, cell, half, n } = this;
    const at = (v) => Math.min(n - 1, Math.max(0, Math.floor((v + half) / cell)));
    for (let i = 0; i < circles.length; i += 3) {
      const x = circles[i], z = circles[i + 1], r = circles[i + 2];
      for (let j = at(z - r); j <= at(z + r); j++) for (let k = at(x - r); k <= at(x + r); k++) visit(j * n + k, i);
    }
  }

  /**
   * Pushes the point (x, z) out of the circles it is in. Writes out.x, out.z (the free point, or the best
   * found between props that touch) and returns true when it had to move.
   */
  resolve(x, z, out) {
    const { circles, start, items, cell, half, n } = this;
    let moved = false;
    for (let pass = 0; pass < 4; pass++) {
      const ci = Math.floor((x + half) / cell), cj = Math.floor((z + half) / cell);
      if (ci < 0 || cj < 0 || ci >= n || cj >= n) break;
      const k = cj * n + ci;
      let hit = false;
      for (let a = start[k]; a < start[k + 1]; a++) {
        const i = items[a];
        const r = circles[i + 2];
        let dx = x - circles[i], dz = z - circles[i + 1];
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r - 1e-9) continue;
        let d = Math.sqrt(d2);
        if (d < 1e-6) { dx = 1; dz = 0; d = 1; }
        x = circles[i] + (dx / d) * r;
        z = circles[i + 1] + (dz / d) * r;
        hit = true;
      }
      if (!hit) break;
      moved = true;
    }
    out.x = x;
    out.z = z;
    return moved;
  }
}
