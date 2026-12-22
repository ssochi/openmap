// The way to a place: a field of distances over the whole map (2 m cells), measured from the goal, that prefers steps,
// roads and trails. Whoever stands anywhere on it can be told where to go next. Pure; worked out a little per frame.
import { DECKS, OLD_LANE, ROAD, STEPS, TEA_ROAD, TRAILS, inTown } from '../data/places.js';

const CELL = 2; // m
const CLIMB = 0.95, HARD = 7; // steepest way (tangent), what steepness costs away from the lines
const WET = 0.4; // deepest water (m)
const OFF = 1.75, TOWN = 1.15; // what a metre costs away from the trodden lines: in the wild, in town
/** On which side of the line a-b is p? */
const side = (ax, az, bx, bz, x, z) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
/** Distance of p from the segment a-b. */
const off = (ax, az, bx, bz, x, z) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * t - x, az + dz * t - z); };
const TREAD = 1.7; // half width of a line (m)
const LINES = [STEPS, ROAD, TEA_ROAD, OLD_LANE, ...Object.values(TRAILS)];
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => [i, j, Math.hypot(i, j) * CELL]);

export class Route {
  constructor(ground, { size = ground.size ?? 512, lines = LINES, decks = DECKS, town = inTown } = {}) {
    this.ground = ground;
    this.town = town;
    this.n = Math.ceil(size / CELL);
    this.half = size / 2;
    const cells = this.n * this.n;
    this.left = new Float32Array(cells); // cost to the goal
    this.high = new Float32Array(cells).fill(NaN); // ground of a cell; -Infinity: nobody can stand there
    this.tread = new Uint8Array(cells);
    this.deck = new Uint8Array(cells); // 1: end of a bridge, 2: between its railings
    this.heap = []; this.keys = []; // cells to look at, by their distance
    this.goal = null;
    this._p = { x: 0, z: 0 };
    for (const line of lines) this.lay(line);
    this.tight = new Uint8Array(cells); // a thin fence is near
    this.mid = new Map(); // cell of a bridge -> where one walks on it
    for (const d of decks) this.span(d);
    for (const [ax, az, bx, bz] of ground.rails ?? []) {
      const n = Math.ceil(Math.hypot(bx - ax, bz - az));
      for (let k = 0; k <= n; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const c = this.cell(ax + ((bx - ax) * k) / n + i * CELL, az + ((bz - az) * k) / n + j * CELL); if (c >= 0) this.tight[c] = 1; }
    }
  }

  cell(x, z) {
    const i = Math.floor((x + this.half) / CELL), j = Math.floor((z + this.half) / CELL);
    return i < 1 || j < 1 || i >= this.n - 1 || j >= this.n - 1 ? -1 : j * this.n + i;
  }
  x(c) { return ((c % this.n) + 0.5) * CELL - this.half; }
  z(c) { return (Math.floor(c / this.n) + 0.5) * CELL - this.half; }

  /** Is there a railing or a fence between two neighbours? One gets on a bridge at its ends only. */
  railed(a, b) {
    if (this.aboard(a, b)) return true;
    return this.tight[a] && this.tight[b] && !this.deck[a] && !this.deck[b] ? this.fenced(this.x(a), this.z(a), this.x(b), this.z(b)) : false;
  }
  /** From the ground over the middle of a railing, or back? */
  aboard(a, b) { return this.deck[a] + this.deck[b] === 2 && this.deck[a] !== 1; }
  /** Does a rail come within `room` metres of the way from (x, z) to (u, v)? */
  fenced(x, z, u, v, room = 0) {
    for (const [ax, az, bx, bz] of this.ground.rails) {
      const p = side(ax, az, bx, bz, x, z), q = side(ax, az, bx, bz, u, v), r = side(x, z, u, v, ax, az), s = side(x, z, u, v, bx, bz);
      if (p * q <= 0 && r * s <= 0) return true;
      if (room && Math.min(off(ax, az, bx, bz, u, v), off(x, z, u, v, ax, az), off(x, z, u, v, bx, bz)) < room) return true;
    }
    return false;
  }

  /** Can one walk straight from (x, z) to a cell? */
  straight(x, z, c) {
    const [u, v] = this.mid.get(c) ?? [this.x(c), this.z(c)], dx = u - x, dz = v - z, n = Math.ceil(Math.hypot(dx, dz) / (CELL / 2));
    let was = this.cell(x, z);
    for (let i = 1; i <= n; i++) {
      const o = this.cell(x + (dx * i) / n, z + (dz * i) / n);
      if (o >= 0 && this.tight[o] && this.fenced(x + (dx * (i - 1)) / n, z + (dz * (i - 1)) / n, x + (dx * i) / n, z + (dz * i) / n, 0.45)) return false;
      if (o === was) continue;
      if (o < 0 || this.floor(o) === -Infinity || (this.floor(was) > -Infinity && Math.abs(this.floor(o) - this.floor(was)) > CELL * 1.2 * CLIMB) || this.aboard(was, o)) return false;
      was = o;
    }
    return true;
  }

  /** Marks the cells under a line that people have trodden. */
  lay(line) {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i], d = Math.hypot(bx - ax, bz - az), steps = Math.ceil(d);
      for (let k = 0; k <= steps; k++) for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const c = this.cell(ax + ((bx - ax) * k) / steps + u * TREAD * 0.6, az + ((bz - az) * k) / steps + v * TREAD * 0.6); if (c >= 0) this.tread[c] = 1; }
    }
  }

  /** A bridge is narrow, its railings touch the cells: down its middle one always gets across. */
  span({ x, z, length, rotation }) {
    const s = Math.sin(rotation), c = Math.cos(rotation), half = length / 2 + 2;
    for (let v = -half; v <= half; v += 0.5) for (const u of [-0.8, 0, 0.8]) {
      const o = this.cell(x + s * v + c * u, z + c * v - s * u);
      if (o < 0) continue;
      this.tread[o] = 1;
      this.high[o] = this.ground.heightAt(x + s * v, z + c * v);
      this.deck[o] = Math.abs(v) > half - 3.2 ? 1 : 2;
      const a = this.x(o) - x, b = this.z(o) - z, t = a * s + b * c;
      this.mid.set(o, [x + s * t, z + c * t]);
    }
  }

  /** Height of the ground in a cell, -Infinity where one cannot stand. */
  floor(c) {
    const h = this.high[c];
    if (h === h) return h;
    const x = this.x(c), z = this.z(c), { ground, _p: p } = this, hit = ground.push(x, z, p, WET) && Math.hypot(p.x - x, p.z - z) > 0.55;
    return (this.high[c] = hit ? -Infinity : ground.heightAt(x, z));
  }

  /** Measures from here from now on; work() does it. */
  aim(x, z) {
    this.goal = { x, z };
    this.left.fill(Infinity);
    this.heap.length = this.keys.length = 0;
    let c = this.cell(x, z);
    if (c < 0) return;
    if (this.floor(c) === -Infinity) { // somebody stands close to a wall
      let least = Infinity;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const o = c + i + j * this.n, d = Math.hypot(i, j); if (d < least && this.floor(o) > -Infinity) { least = d; this.near = o; } }
      if (least < Infinity) c = this.near;
    }
    this.left[c] = 0;
    this.push(c, 0);
  }

  /** Looks at up to `cells` more cells -> true when everything is measured. */
  work(cells = 600) {
    const { left, tread, n } = this;
    while (cells-- > 0 && this.heap.length) {
      const key = this.keys[0], c = this.pop();
      if (key > left[c] + 1e-3) continue; // 32 bits round
      const h = this.floor(c), row = Math.floor(c / n), col = c % n;
      if (h === -Infinity && key > 0) continue;
      for (const [i, j, d] of AROUND) {
        const u = col + i, v = row + j, o = c + i + j * n;
        if (u < 1 || v < 1 || u >= n - 1 || v >= n - 1) continue;
        const g = this.floor(o);
        if (g === -Infinity || Math.abs(g - h) > d * CLIMB || this.railed(c, o)) continue;
        if (i && j && (this.floor(c + i) === -Infinity || this.floor(c + j * n) === -Infinity)) continue; // not across a corner
        const s = Math.abs(g - h) / d, cost = tread[o] && tread[c] ? 1 + s * 0.4 : (this.town(this.x(o), this.z(o)) ? TOWN : OFF) + s * s * HARD, sum = key + d * cost;
        if (sum < left[o] - 1e-4) { left[o] = sum; this.push(o, sum); }
      }
    }
    return !this.heap.length;
  }

  /** The way still to go from (x, z): about metres; Infinity while it is not known. */
  way(x, z) {
    const c = this.cell(x, z);
    if (c < 0) return Infinity;
    let best = this.left[c];
    if (best === Infinity) for (const [i, j, d] of AROUND) best = Math.min(best, this.left[c + i + j * this.n] + d);
    return best;
  }

  /** The point up to `ahead` metres further along the way from (x, z), as far as one can go straight -> out { x, z, left }, or null while it is not known. */
  next(x, z, ahead, out = { x: 0, z: 0, left: 0 }) {
    let c = this.cell(x, z), gone = 0;
    if (c < 0 || !this.goal) return null;
    if (this.tight[c]) { // the cell may lie on both sides of a fence
      let least = Infinity, to = -1;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const o = c + i + j * this.n, [u, v] = this.mid.get(o) ?? [this.x(o), this.z(o)], sum = this.left[o] + Math.hypot(u - x, v - z);
        if (sum < least && this.straight(x, z, o)) { least = sum; to = o; }
      }
      if (to >= 0) { c = to; gone = 1; }
    }
    if (this.left[c] === Infinity) { let least = Infinity, to = -1; for (const [i, j] of AROUND) { const o = c + i + j * this.n; if (this.left[o] < least) { least = this.left[o]; to = o; } } if (to < 0) return null; c = to; }
    while (gone < ahead) {
      let to = -1, least = this.left[c], step = 0;
      for (const [i, j, d] of AROUND) { const o = c + i + j * this.n; if (this.left[o] < least - 1e-6 && !this.railed(c, o)) { least = this.left[o]; to = o; step = d; } }
      if (to < 0 || (gone > (this.tight[to] ? 0 : CELL * 1.5) && !this.straight(x, z, to))) break;
      c = to; gone += step;
    }
    const end = this.left[c] < CELL * 1.5;
    const [px, pz] = this.mid.get(c) ?? [this.x(c), this.z(c)];
    out.x = end ? this.goal.x : px; out.z = end ? this.goal.z : pz; out.left = this.left[c];
    return out;
  }

  // a binary heap of cells
  push(c, k) {
    const { heap, keys } = this;
    let i = heap.length;
    while (i > 0) { const up = (i - 1) >> 1; if (keys[up] <= k) break; heap[i] = heap[up]; keys[i] = keys[up]; i = up; }
    heap[i] = c; keys[i] = k;
  }
  pop() {
    const { heap, keys } = this, top = heap[0], c = heap.pop(), k = keys.pop(), n = heap.length;
    if (!n) return top;
    let i = 0;
    for (;;) {
      let l = i * 2 + 1;
      if (l >= n) break;
      if (l + 1 < n && keys[l + 1] < keys[l]) l++;
      if (keys[l] >= k) break;
      heap[i] = heap[l]; keys[i] = keys[l]; i = l;
    }
    heap[i] = c; keys[i] = k;
    return top;
  }
}
