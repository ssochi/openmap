// Shared math helpers for the modeler: seeded RNG, coherent noise, color ramps.
import { Color, Vector3 } from 'three';

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, x) => (x - a) / (b - a);
export const remap = (x, a, b, c, d) => c + ((x - a) / (b - a)) * (d - c);
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Accepts a Vector3, [x,y,z], or a number (uniform) and returns a Vector3. */
export function vec3(v, fallback = 0) {
  if (v === undefined || v === null) return new Vector3(fallback, fallback, fallback);
  if (v.isVector3) return v;
  if (typeof v === 'number') return new Vector3(v, v, v);
  return new Vector3(v[0], v[1], v[2]);
}

export function axisVector(axis) {
  if (typeof axis !== 'string') return vec3(axis).clone().normalize();
  const sign = axis.startsWith('-') ? -1 : 1;
  const a = axis.replace(/[+-]/, '');
  return new Vector3(a === 'x' ? sign : 0, a === 'y' ? sign : 0, a === 'z' ? sign : 0);
}

/** Turn any seed (number or string) into a 32-bit integer. */
export function hashSeed(seed) {
  if (typeof seed === 'number') return (Math.imul(seed | 0, 0x9e3779b1) ^ (seed * 1e6)) >>> 0;
  let h = 2166136261;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Seeded random generator (mulberry32). The returned function yields floats
 * in [0,1) and carries convenience helpers:
 *   r.range(a,b)  r.int(a,b)  r.pick(arr)  r.sign()  r.gauss()  r.chance(p)  r.fork(label)
 */
export function rng(seed = 1) {
  let a = hashSeed(seed) || 1;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (lo = 0, hi = 1) => lo + (hi - lo) * r();
  r.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * r());
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.sign = () => (r() < 0.5 ? -1 : 1);
  r.chance = (p) => r() < p;
  r.gauss = () => {
    const u = Math.max(r(), 1e-9);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * r());
  };
  /** Random value from a [min,max] pair, or the value itself when a number. */
  r.of = (v) => (Array.isArray(v) ? r.range(v[0], v[1]) : v);
  r.fork = (label = '') => rng(hashSeed(`${a}:${label}:${r()}`));
  return r;
}

// The 12 (16 with repeats) edge directions of improved Perlin noise, as tables: no branches in noise3().
const GX = new Float64Array(16), GY = new Float64Array(16), GZ = new Float64Array(16);
for (let g = 0; g < 16; g++) {
  const u = (g & 1) === 0 ? 1 : -1, v = (g & 2) === 0 ? 1 : -1;
  if (g < 8) GX[g] += u; else GY[g] += u;
  if (g < 4) GY[g] += v; else if (g === 12 || g === 14) GX[g] += v; else GZ[g] += v;
}

/**
 * Seeded coherent noise (improved Perlin). All outputs are roughly in [-1,1]
 * unless stated otherwise.  Equivalent in spirit to Blender's Noise / Musgrave
 * / Voronoi texture nodes.
 */
export class Noise {
  constructor(seed = 1) {
    const r = rng(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const t = p[i];
      p[i] = p[j];
      p[j] = t;
    }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    this.ox = r() * 256;
    this.oy = r() * 256;
    this.oz = r() * 256;
  }

  /** Perlin noise, 3D. ~[-1,1] */
  noise3(x, y = 0, z = 0) {
    x += this.ox;
    y += this.oy;
    z += this.oz;
    const p = this.perm;
    const xf = Math.floor(x), yf = Math.floor(y), zf = Math.floor(z);
    const X = xf & 255, Y = yf & 255, Z = zf & 255;
    x -= xf; y -= yf; z -= zf;
    const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
    const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z;
    const B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z;
    const x1 = x - 1, y1 = y - 1, z1 = z - 1;
    let g = p[AA] & 15, h = p[BA] & 15, c = GX[g] * x + GY[g] * y + GZ[g] * z;
    const a00 = c + (GX[h] * x1 + GY[h] * y + GZ[h] * z - c) * u;
    g = p[AB] & 15; h = p[BB] & 15; c = GX[g] * x + GY[g] * y1 + GZ[g] * z;
    const a10 = c + (GX[h] * x1 + GY[h] * y1 + GZ[h] * z - c) * u;
    g = p[AA + 1] & 15; h = p[BA + 1] & 15; c = GX[g] * x + GY[g] * y + GZ[g] * z1;
    const a01 = c + (GX[h] * x1 + GY[h] * y + GZ[h] * z1 - c) * u;
    g = p[AB + 1] & 15; h = p[BB + 1] & 15; c = GX[g] * x + GY[g] * y1 + GZ[g] * z1;
    const a11 = c + (GX[h] * x1 + GY[h] * y1 + GZ[h] * z1 - c) * u;
    const b0 = a00 + (a10 - a00) * v;
    return b0 + (a01 + (a11 - a01) * v - b0) * w;
  }

  noise2(x, y) {
    return this.noise3(x, y, 0.37);
  }

  /** Fractal Brownian motion. ~[-1,1] */
  fbm(x, y = 0, z = 0, { octaves = 4, lacunarity = 2, gain = 0.5 } = {}) {
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.noise3(x * freq, y * freq, z * freq);
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }

  /** Ridged multifractal, [0,1]; sharp crests - good for mountains and bark. */
  ridged(x, y = 0, z = 0, { octaves = 4, lacunarity = 2, gain = 0.5 } = {}) {
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      const n = 1 - Math.abs(this.noise3(x * freq, y * freq, z * freq));
      sum += amp * n * n;
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }

  /** Billowy (puffy) noise, [0,1]. */
  billow(x, y = 0, z = 0, opts) {
    return Math.abs(this.fbm(x, y, z, opts));
  }

  /**
   * Worley / Voronoi noise. Returns { f1, f2, id } where f1/f2 are the
   * distances to the nearest two feature points and id is a per-cell random.
   */
  worley(x, y = 0, z = 0) {
    x += this.ox; y += this.oy; z += this.oz;
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const p = this.perm;
    let f1 = Infinity, f2 = Infinity, id = 0;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cx = xi + dx, cy = yi + dy, cz = zi + dz;
          const h = p[(p[(p[cx & 255] + cy) & 255] + cz) & 255];
          const fx = cx + p[h] / 255, fy = cy + p[h + 1] / 255, fz = cz + p[h + 2] / 255;
          const d = (fx - x) ** 2 + (fy - y) ** 2 + (fz - z) ** 2;
          if (d < f1) { f2 = f1; f1 = d; id = h / 255; } else if (d < f2) f2 = d;
        }
      }
    }
    return { f1: Math.sqrt(f1), f2: Math.sqrt(f2), id };
  }
}

/** Parse anything color-like into a THREE.Color (hex string, number, [r,g,b], Color). */
export function color(c) {
  if (c && c.isColor) return c;
  if (Array.isArray(c)) return new Color(c[0], c[1], c[2]);
  return new Color(c);
}

/**
 * Color ramp, like Blender's ColorRamp node.
 *   const ramp = colorRamp([[0, '#234'], [0.5, '#8a6'], [1, '#fff']]);
 *   ramp(0.3) -> THREE.Color
 * mode: 'linear' | 'smooth' | 'constant'
 */
export function colorRamp(stops, mode = 'linear') {
  const s = stops.map(([t, c]) => [t, color(c).clone()]).sort((a, b) => a[0] - b[0]);
  return (t, target = new Color()) => {
    if (t <= s[0][0]) return target.copy(s[0][1]);
    for (let i = 1; i < s.length; i++) {
      if (t <= s[i][0]) {
        if (mode === 'constant') return target.copy(s[i - 1][1]);
        let k = (t - s[i - 1][0]) / (s[i][0] - s[i - 1][0] || 1);
        if (mode === 'smooth') k = k * k * (3 - 2 * k);
        return target.copy(s[i - 1][1]).lerp(s[i][1], k);
      }
    }
    return target.copy(s[s.length - 1][1]);
  };
}

/** Scalar ramp: piecewise-linear curve through [t, value] stops (Blender's Float Curve). */
export function curve(stops, mode = 'linear') {
  const s = [...stops].sort((a, b) => a[0] - b[0]);
  return (t) => {
    if (t <= s[0][0]) return s[0][1];
    for (let i = 1; i < s.length; i++) {
      if (t <= s[i][0]) {
        let k = (t - s[i - 1][0]) / (s[i][0] - s[i - 1][0] || 1);
        if (mode === 'smooth') k = k * k * (3 - 2 * k);
        return lerp(s[i - 1][1], s[i][1], k);
      }
    }
    return s[s.length - 1][1];
  };
}
