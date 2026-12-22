// Small construction kit for the village assets (village.js): timber, laid stone, thatch, turned and woven
// things, all written straight into one PolyMesh per material with vertex colours.
//
//   const k = new Kit(rng, level);                 // level 0 = close, 1 = middle distance, 2 = far
//   k.beam(WOOD, [0, 0, 0], [0, 2, 0], 0.2, 0.2, { colors: TIMBER });
//   k.at([2, 0, 1], { ry: 0.4 }, () => k.box(WOOD, ...));   // nested frames
//   return k.done();
//
// A material may carry fields only the settlement layer reads (world/settleLayer.js):
//   glow: 'night'                      lamp or window: lit when it gets dark (the vertex colour stays its day look)
//   strands: 1                         thatch and straw: fine stalks running down the slope (2 = on a round body)
//   move: { kind: 'spin' | 'rock', pivot, axis, speed | amp }   turning sails, a rocking boat (the vertex shader moves it)
import { Color, Matrix4, Quaternion, Euler, Vector3 } from 'three';
import { PolyMesh, Vert } from '../modeler/index.js';
import { Noise, TAU, clamp, lerp } from '../modeler/math.js';

export const WOOD = { color: '#ffffff', detail: 'wood', softness: 0.09 };
export const STONE = { color: '#ffffff', detail: 'rock', softness: 0.09 };
export const PLASTER = { color: '#ffffff', detail: 'painterly', softness: 0.09 };
export const THATCH = { color: '#ffffff', detail: 'painterly', softness: 0.12, strands: 1 };
export const ROUND = { ...THATCH, strands: 2 }; // the same on cones and domes
export const CLOTH = { color: '#ffffff', detail: 'fabric', softness: 0.12, side: 'double', wind: 1 };
export const LEAF = { color: '#ffffff', detail: 'leafy', softness: 0.12, side: 'double', wind: 1 };
export const CLAY = { color: '#ffffff', detail: 'painterly', softness: 0.09 };
export const GLASS = { color: '#ffffff', detail: 'none', softness: 0.09, glow: 'night' };

export const TIMBER = ['#5a4938', '#86705a'];
export const PLANK = ['#75614b', '#a48d70'];
export const CUT = '#cdb389';
export const ROPE = ['#8f7d58', '#c0ab7c'];
export const STONES = ['#77736a', '#a9a497', '#8f8d80', '#988c78'];
export const STRAW = ['#97763c', '#d2b06a'];

export const col = (c) => (c instanceof Color ? c.clone() : new Color(c));
export const mul = (c, k) => col(c).multiplyScalar(k);
export const mix = (a, b, t) => col(a).lerp(col(b), clamp(t));

const _e = new Euler(), _q = new Quaternion(), _s = new Vector3(1, 1, 1), _t = new Vector3();
const V = (a) => (a.isVector3 ? a.clone() : new Vector3(a[0], a[1], a[2]));

export class Kit {
  constructor(rng, level = 0) {
    this.rng = rng;
    this.level = level;
    this.slots = new Map();
    this.m = null; // current frame
  }

  /** Value for the current level: pick(near, middle, far). */
  pick(...values) { return values[Math.min(this.level, values.length - 1)]; }

  mesh(desc) {
    let m = this.slots.get(desc);
    if (!m) this.slots.set(desc, (m = new PolyMesh()));
    return m;
  }

  /** Run fn in a frame at `pos` turned by ry (then rx, rz) and scaled. */
  at(pos, { rx = 0, ry = 0, rz = 0, s = 1 } = {}, fn) {
    const old = this.m;
    const m = new Matrix4().compose(_t.set(pos[0], pos[1], pos[2]), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.setScalar(s));
    this.m = old ? old.clone().multiply(m) : m;
    fn();
    this.m = old;
    return this;
  }

  vert(p, c, wind = 0) {
    const v = new Vert(V(p));
    if (this.m) v.p.applyMatrix4(this.m);
    v.col = c;
    v.wind = wind;
    return v;
  }

  /** One flat polygon, counter-clockwise from outside. cols: one colour or one per corner. */
  face(desc, pts, cols, wind = 0) {
    const vs = pts.map((p, i) => this.vert(p, Array.isArray(cols) ? cols[i] : cols, Array.isArray(wind) ? wind[i] : wind));
    return this.mesh(desc).addFace(vs);
  }

  /**
   * Box around c with sizes s. faces: any of 'xXyYzZ' (capital = positive side). tone: shade of [top, bottom];
   * jitter moves the corners, top scales the upper face, each face varies a little.
   */
  box(desc, c, s, color, { faces = 'xXYzZ', jitter = 0, top = 1, vary = 0.06, tone = [1.08, 0.8] } = {}) {
    const { rng } = this, h = [s[0] / 2, s[1] / 2, s[2] / 2], P = [];
    for (let i = 0; i < 8; i++) {
      const up = i & 2, k = up ? top : 1;
      P.push([
        c[0] + (i & 1 ? h[0] : -h[0]) * k + rng.range(-jitter, jitter),
        c[1] + (up ? h[1] : -h[1]) + rng.range(-jitter, jitter),
        c[2] + (i & 4 ? h[2] : -h[2]) * k + rng.range(-jitter, jitter),
      ]);
    }
    const Q = { x: [0, 4, 6, 2], X: [1, 3, 7, 5], y: [0, 1, 5, 4], Y: [2, 6, 7, 3], z: [0, 2, 3, 1], Z: [4, 5, 7, 6] };
    const base = col(color);
    for (const f of faces) {
      const v = 1 + rng.range(-vary, vary), hi = mul(base, v * tone[0]), lo = mul(base, v * lerp(tone[1], tone[0], f === 'Y' ? 1 : 0));
      this.face(desc, Q[f].map((i) => P[i]), Q[f].map((i) => (i & 2 ? hi : lo)));
    }
    return this;
  }

  /**
   * Squared timber from a to b, w wide (sideways) and h high. chamfer: worn, bevelled edges (28 instead of
   * 12 triangles); bend: sideways bow as a share of the length; end: colour of the cut ends (null = open).
   */
  beam(desc, a, b, w, h, { colors = TIMBER, end = CUT, chamfer = 0, seg = 1, bend = 0, up = null, taper = 1, vary = 0.1, tone = null, back = true } = {}) {
    const { rng } = this, A = V(a), B = V(b), dir = B.clone().sub(A), L = dir.length();
    dir.normalize();
    let U = up ? V(up) : new Vector3(0, 1, 0);
    if (Math.abs(U.dot(dir)) > 0.98) U = new Vector3(0, 0, 1);
    const S = new Vector3().crossVectors(U, dir).normalize();
    U.crossVectors(dir, S);
    const ca = this.level ? 0 : chamfer;
    const c = Math.min(ca, w * 0.35, h * 0.35), x = w / 2, y = h / 2;
    const ring = c ? [[-x, -y + c], [-x + c, -y], [x - c, -y], [x, -y + c], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c]]
      : [[-x, -y], [x, -y], [x, y], [-x, y]];
    const n = ring.length, base = tone ?? rng(), d = col(colors[0]), l = col(colors[1]), bow = rng.range(-1, 1) * bend * L, rows = [];
    const N = Math.max(1, this.level ? 1 : seg);
    for (let i = 0; i <= N; i++) {
      const t = i / N, k = lerp(1, taper, t), q = bow * (1 - (2 * t - 1) ** 2);
      rows.push(ring.map(([p, r]) => A.clone().lerp(B, t).addScaledVector(S, p * k + q).addScaledVector(U, r * k)));
    }
    const shade = d.clone().lerp(l, 0.2 + base * 0.6);
    for (let j = 0; j < n; j++) {
      const q = (j + 1) % n, edge = c && j % 2 === 0;
      if (!back && (c ? j < 3 : j === 0)) continue; // the side against the wall (-up)
      const ny = (ring[j][0] + ring[q][0]) ? 0 : Math.sign(ring[j][1] + ring[q][1]);
      const f = (1 + rng.range(-vary, vary)) * (edge ? 1.22 : 1) * (1 + ny * 0.1);
      for (let i = 0; i < N; i++) {
        const c0 = mul(shade, f * rng.range(0.95, 1.05)), c1 = mul(shade, f * rng.range(0.95, 1.05));
        this.face(desc, [rows[i][j], rows[i][q], rows[i + 1][q], rows[i + 1][j]], [c0, c0, c1, c1]);
      }
    }
    if (end && this.level < 2) {
      const e = mul(end, rng.range(0.85, 1.05));
      this.face(desc, [...rows[0]].reverse(), e);
      this.face(desc, rows[N], e);
    }
    return this;
  }

  /** Round pole through points, radius r0 -> r1. */
  rod(desc, pts, r0, r1 = r0, { sides = 6, colors = PLANK, end = CUT, caps = [true, true], wind = 0 } = {}) {
    const P = pts.map(V), n = P.length, { rng } = this, d = col(colors[0]), l = col(colors[1]), ph = rng() * TAU, rows = [];
    sides = Math.max(3, this.level ? Math.ceil(sides * 0.55) : sides);
    const m = this.mesh(desc);
    for (let i = 0; i < n; i++) {
      const tan = P[Math.min(i + 1, n - 1)].clone().sub(P[Math.max(i - 1, 0)]).normalize();
      const u = new Vector3(0, 1, 0).cross(tan);
      if (u.lengthSq() < 1e-3) u.set(1, 0, 0).cross(tan);
      u.normalize();
      const w = tan.clone().cross(u), r = lerp(r0, r1, i / (n - 1));
      rows.push(Array.from({ length: sides }, (_, j) => {
        const a = ph + (j / sides) * TAU, k = r * rng.range(0.92, 1.08), up = Math.cos(a) * u.y + Math.sin(a) * w.y;
        return this.vert(P[i].clone().addScaledVector(u, Math.cos(a) * k).addScaledVector(w, Math.sin(a) * k), mix(d, l, 0.45 + up * 0.35 + rng.range(-0.2, 0.2)), wind);
      }));
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) {
      const q = (j + 1) % sides;
      m.addFace([rows[i][j], rows[i][q], rows[i + 1][q], rows[i + 1][j]], { smooth: true });
    }
    const e = col(end ?? colors[1]);
    if (caps[0] && this.level < 2) m.addFace([...rows[0]].reverse(), { col: mul(e, 0.85) });
    if (caps[1]) m.addFace([...rows[n - 1]], { col: e });
    return this;
  }

  /** Turned body around y: profile [[r, y], ...] from bottom to top; color(i, j, y) or a colour. */
  turn(desc, profile, sides, color, { smooth = true, cap = true, wobble = 0, bottom = false, phase = null } = {}) {
    const { rng } = this, m = this.mesh(desc), ph = phase ?? rng() * TAU;
    const shade = typeof color === 'function' ? color : () => mul(color, rng.range(0.93, 1.07));
    const rows = profile.map(([r, y], i) => (r <= 1e-4 ? [this.vert([0, y, 0], shade(i, 0, y))] : Array.from({ length: sides }, (_, j) => {
      const a = ph + (j / sides) * TAU, k = r * (1 + rng.range(-wobble, wobble));
      return this.vert([Math.cos(a) * k, y + rng.range(-wobble, wobble) * 0.3 * r, Math.sin(a) * k], shade(i, j, y));
    })));
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < sides; j++) {
      const a = rows[i], b = rows[i + 1], q = (j + 1) % sides;
      if (a.length === 1) m.addFace([a[0], b[j], b[q]], { smooth });
      else if (b.length === 1) m.addFace([a[q], a[j], b[0]], { smooth });
      else m.addFace([a[q], a[j], b[j], b[q]], { smooth });
    }
    const last = rows[rows.length - 1];
    if (cap && last.length > 1) m.addFace([...last].reverse(), { smooth: false });
    if (bottom && rows[0].length > 1) m.addFace([...rows[0]], { smooth: false });
    return this;
  }

  /** Grid surface: fn(u, v) => { p: [x, y, z], c: colour, w: wind }; the front side is du x dv. */
  sheet(desc, nu, nv, fn, { smooth = true, flip = false } = {}) {
    const m = this.mesh(desc), rows = [];
    for (let j = 0; j <= nv; j++) rows.push(Array.from({ length: nu + 1 }, (_, i) => { const q = fn(i / nu, j / nv, i, j); return this.vert(q.p, q.c, q.w ?? 0); }));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const f = [rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]];
      m.addFace(flip ? f.reverse() : f, { smooth });
    }
    return rows;
  }

  /** Rough cobble of size s standing at c (its foot): a worn prism with a domed top. */
  cobble(desc, c, s, color, { sides = 6, simple = false } = {}) {
    const { rng } = this, n = this.pick(sides, Math.max(4, sides - 1), 4), ph = rng() * TAU, base = mul(color, rng.range(0.85, 1.12));
    const ring = (k, y, shade) => Array.from({ length: n }, (_, j) => {
      const a = ph + ((j + rng.range(-0.22, 0.22)) / n) * TAU;
      return [[c[0] + Math.cos(a) * s[0] * 0.5 * k, c[1] + y * s[1] + rng.range(-0.05, 0.05) * s[1], c[2] + Math.sin(a) * s[2] * 0.5 * k], mul(base, shade * rng.range(0.94, 1.06))];
    });
    const rows = simple || this.level > 1 ? [ring(1, simple ? 0.35 : 0, 0.7), ring(0.8, 0.95, 1.1)] : [ring(0.92, 0, 0.62), ring(1, 0.55, 0.95), ring(0.68, 0.98, 1.15)];
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n; j++) {
      const q = (j + 1) % n, f = [rows[i][q], rows[i][j], rows[i + 1][j], rows[i + 1][q]];
      this.face(desc, f.map((v) => v[0]), f.map((v) => v[1]));
    }
    const top = [...rows[rows.length - 1]].reverse();
    this.face(desc, top.map((v) => v[0]), top.map((v) => v[1]));
    return this;
  }

  /**
   * Stones laid in a wall face. at(u, v, d) maps along / up / out of the wall to a point; each stone stands
   * proud with bevelled, uneven edges (8-10 triangles; one quad per stone from level 1 on). split: share of
   * places taken by two flat stones instead of one.
   */
  laid(at, u0, u1, v0, v1, { size = 0.5, rows = 1, split = 0, proud = 0.07, gap = 0.012, colors = STONES, moss = 0, mossColor = '#7d8f4b' } = {}) {
    const { rng } = this, len = u1 - u0;
    if (this.level > 1) { rows = 1; size = 1e9; }
    else if (this.level) size *= 1.8;
    const one = (u, w, y0, y1, low) => {
      const c = mul(mix(rng.pick(colors), mossColor, rng() < moss ? rng.range(0.2, 0.55) : 0), rng.range(0.88, 1.1));
      const p = proud * rng.range(0.75, 1.3), hi = mul(c, 1.1), lo = mul(c, low ? 0.74 : 0.95), dark = mul(c, 0.5);
      if (this.level) { this.face(STONE, [at(u, y0, p), at(u + w, y0, p), at(u + w, y1, p), at(u, y1, p)], [lo, lo, hi, hi]); return; }
      const j = (k) => rng.range(-k, k), bx = Math.min(0.055, w * 0.2), by = Math.min(0.055, (y1 - y0) * 0.2), g = gap / 2;
      const O = [[u + g + j(0.012), y0 + (low ? 0 : g)], [u + w - g + j(0.012), y0 + (low ? 0 : g)], [u + w - g + j(0.012), y1 - g + j(0.012)], [u + g + j(0.012), y1 - g + j(0.012)]];
      const sx = [1, -1, -1, 1], sy = [1, 1, -1, -1];
      const I = O.map(([x, y], i) => [x + sx[i] * bx * rng.range(0.6, 1.5), y + (low && i < 2 ? 0 : sy[i] * by * rng.range(0.6, 1.4))]);
      this.face(STONE, I.map((q) => at(q[0], q[1], p)), [lo, lo, hi, hi]);
      for (let i = low ? 1 : 0; i < 4; i++) {
        const q = (i + 1) % 4, e = mul(c, i === 2 ? 1.22 : 0.85), o = i === 2 ? c : dark;
        this.face(STONE, [at(O[i][0], O[i][1], 0.02), at(O[q][0], O[q][1], 0.02), at(I[q][0], I[q][1], p), at(I[i][0], I[i][1], p)], [o, o, e, e]);
      }
    };
    for (let r = 0; r < rows; r++) {
      let u = u0;
      const y0 = lerp(v0, v1, r / rows), y1 = lerp(v0, v1, (r + 1) / rows);
      while (u < u1 - 1e-3) {
        let w = Math.min(size * rng.range(0.65, 1.35) * (u === u0 && r % 2 ? 0.55 : 1), len);
        if (u + w > u1 - size * 0.45) w = u1 - u;
        // Now and then two flat stones instead of a tall one.
        if (!this.level && rng() < split) { const m = lerp(y0 < 0 ? Math.min(0, y1) : y0, y1, rng.range(0.4, 0.62)); one(u, w, y0, m, !r); one(u, w, m, y1, false); } else one(u, w, y0, y1, !r);
        u += w;
      }
    }
    return this;
  }

  /** The finished mesh; empty materials are left out. */
  done() {
    const out = new PolyMesh();
    out.materials = [];
    for (const [desc, m] of this.slots) {
      if (!m.faces.length) continue;
      const mat = out.materials.length;
      out.materials.push({ ...desc });
      for (const f of m.faces) { f.mat = mat; out.faces.push(f); }
    }
    return out;
  }
}

/** Patches of moss or wear as a 0..1 field. */
export function patches(rng, scale, threshold = 0.1, soft = 0.25) {
  const nz = new Noise(rng.int(1, 1e6));
  return (x, y, z) => clamp((nz.fbm(x / scale, y / scale, z / scale, { octaves: 2 }) - threshold) / soft);
}
