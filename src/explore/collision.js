// What the walker bumps into: circles on the ground in a uniform grid. Pure (no three.js, no DOM).
// props.js fits the circles to the models of a map; ground.js hands the grid to the walking physics as
// `ground.props` (physics.js: stepWalk).

/** Radius of the walker's body (m). */
export const WALKER_RADIUS = 0.35;

/** Circles in a uniform grid of flat arrays: a query reads one cell and allocates nothing. */
export class PropGrid {
  /**
   * @param {ArrayLike<number>} props  x, z, radius of every circle, flat
   * @param {number} size   side of the square map (m), centred on the origin
   */
  constructor(props, size, { cell = 4, body = WALKER_RADIUS } = {}) {
    this.cell = cell;
    this.half = size / 2;
    this.n = Math.max(1, Math.ceil(size / cell));
    this.count = props.length / 3;
    this.circles = Float32Array.from(props, (v, i) => (i % 3 === 2 ? v + body : v));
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
    for (let pass = 0; pass < 8; pass++) {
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
