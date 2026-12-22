// The one stroke on a talisman and the seal on top of it: paths, tracing, grades. Pure: no DOM.
// The slip is 200 x 280 units; the picture is in the upper part, the seal goes to SEAL.

export const SLIP = { w: 200, h: 280 };
export const SEAL = { x: 100, y: 226, r: 27 };
const REACH = 30; // units: how far from the line a finger still counts
const AHEAD = 46; // units of the path that a finger may skip

// Four pictures, each one stroke that ends above the seal: a sprouting coil, a mountain path, a gourd, a cloud.
const VARIANTS = [
  [[100, 92], [84, 84], [84, 104], [106, 112], [126, 94], [116, 66], [84, 58], [56, 80], [58, 122], [92, 146], [136, 136], [154, 104]],
  [[42, 146], [56, 104], [74, 66], [92, 104], [106, 128], [122, 84], [136, 50], [150, 88], [160, 128], [140, 154], [104, 152]],
  [[100, 48], [76, 60], [80, 84], [104, 94], [136, 112], [138, 148], [100, 166], [62, 148], [64, 112], [96, 94], [122, 82], [124, 58], [100, 48]],
  [[42, 122], [48, 90], [78, 84], [88, 58], [122, 52], [136, 80], [160, 92], [156, 124], [122, 132], [92, 122], [84, 146], [110, 160]],
];
export const VARIANT_COUNT = VARIANTS.length;

/** A smooth line through the points, resampled every `step` units: [x0, y0, x1, y1, ...]. */
export function strokePath(variant, step = 3) {
  const p = VARIANTS[((variant % VARIANTS.length) + VARIANTS.length) % VARIANTS.length], fine = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let k = 0; k < 24; k++) {
      const t = k / 24, u = t * t, v = u * t;
      fine.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * v)));
    }
  }
  fine.push(p[p.length - 1]);
  const out = [...fine[0]];
  let need = step;
  for (let i = 1; i < fine.length; i++) {
    let [x, y] = fine[i - 1];
    const [ex, ey] = fine[i];
    let l = Math.hypot(ex - x, ey - y);
    while (l >= need) {
      x += ((ex - x) * need) / l; y += ((ey - y) * need) / l;
      l -= need;
      need = step;
      out.push(x, y);
    }
    need -= l;
  }
  out.push(...p[p.length - 1]);
  return out;
}

/**
 * Follows a finger along a path. Forgiving: the line may be left and found again, and a scribble that is long enough
 * finishes the stroke as well (with a low score).
 */
export class Tracer {
  constructor(path, step = 3) {
    this.path = path;
    this.count = path.length / 2;
    this.step = step;
    this.reset();
  }

  reset() { this.at = 0; this.off = 0; this.hits = 0; this.length = 0; this.x = this.y = null; this.skipped = 0; }
  get progress() { return this.at / (this.count - 1); }
  get done() { return this.at >= this.count - 1; }
  /** 0..1: how well the line was followed. */
  get score() { return this.hits ? Math.max(0, 1 - this.off / this.hits / REACH) * (1 - this.skipped / this.count) : 0; }

  /** The finger went down here: the next move draws no line from the last place. */
  lift() { this.x = this.y = null; }

  /** The finger is at (x, y), in units of the slip. Returns true when the stroke has moved on. */
  move(x, y) {
    if (this.done) return false;
    const last = this.at;
    if (this.x !== null) {
      const dx = x - this.x, dy = y - this.y, l = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(l / 6));
      this.length += l;
      for (let i = 1; i <= n; i++) this.touch(this.x + (dx * i) / n, this.y + (dy * i) / n); // fast fingers jump far between two events
    } else this.touch(x, y);
    this.x = x; this.y = y;
    const total = (this.count - 1) * this.step;
    if (!this.done && this.length > total * 1.7) { this.skipped += this.count - 1 - this.at; this.at = this.count - 1; } // enough ink on the paper
    return this.at !== last;
  }

  touch(x, y) {
    const { path } = this, end = Math.min(this.count - 1, this.at + Math.ceil(AHEAD / this.step));
    let best = -1, least = REACH;
    for (let i = this.at; i <= end; i++) {
      const d = Math.hypot(path[i * 2] - x, path[i * 2 + 1] - y);
      if (d < least - 0.01) { least = d; best = i; }
    }
    if (best < 0) return;
    this.off += least;
    this.hits++;
    this.at = best >= this.count - 3 ? this.count - 1 : best;
  }
}

export const RING = { from: 2.7, to: 0.55, seconds: 1.45, perfect: 0.17, good: 0.42 };
/** Size of the closing ring (1 = on the edge of the seal) after k = 0..1 of its time. */
export const ringAt = (k) => RING.from + (RING.to - RING.from) * k;

/** 'ok' | 'good' | 'perfect' from the score of the stroke (0..1) and the ring's size when pressed (null = not pressed). */
export function grade(score, ring) {
  if (ring === null) return score >= 0.8 ? 'good' : 'ok';
  const off = Math.abs(ring - 1);
  if (off <= RING.perfect) return score >= 0.5 ? 'perfect' : 'good';
  if (off <= RING.good) return score >= 0.3 ? 'good' : 'ok';
  return score >= 0.85 ? 'good' : 'ok';
}
