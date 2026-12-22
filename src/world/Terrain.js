// Heightfield terrain with sculpting and painting tools.
//
// The terrain is a square grid centred on the origin: x and z run from
// -size/2 to +size/2 (metres), heights are metres above y = 0.
// Sculpt tools change `heights`; paint tools change the material layers
// ('dirt' | 'sand' | 'rock' | 'snow' | 'grass'). Everything is chainable.
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { Noise, clamp, lerp, rng, smoothstep } from '../modeler/math.js';
import { benches, dome, lobes } from './relief.js';

/** Values above `cap` are squeezed into a nearly flat top (a small rise keeps water running off). */
const softCap = (m, cap) => (m <= cap ? m : cap + (m - cap) * 0.1);
/** Bench wander fades out at the foot so the ground around a mountain is not lifted. */
const benchFade = (m) => smoothstep(0.02, 0.2, m);

export const LAYERS = ['dirt', 'sand', 'rock', 'snow', 'grass'];

/**
 * Areas ("brushes") are accepted by every tool:
 *   undefined                                   the whole terrain
 *   { x, z, radius, falloff = 0.5 }             circle; falloff = soft fraction of the radius
 *   { rect: [x0, z0, x1, z1], falloff = 0 }     rectangle; falloff in metres
 *   { points: [[x,z]...], width, falloff = 0.5 } band along a polyline
 *   { polygon: [[x,z]...], falloff = 0 }        inside a polygon; falloff in metres
 *   (x, z) => weight                            custom
 * Optional on any object form: noise: { scale, amount, seed } to roughen the edge.
 */
export function makeBrush(area, size) {
  const half = size / 2;
  const all = { minX: -half, maxX: half, minZ: -half, maxZ: half };
  if (!area) return { ...all, weight: () => 1 };
  if (typeof area === 'function') return { ...all, weight: area };
  let brush;
  if (area.radius !== undefined) {
    const { x = 0, z = 0, radius, falloff = 0.5 } = area;
    const inner = radius * (1 - falloff);
    brush = {
      minX: x - radius, maxX: x + radius, minZ: z - radius, maxZ: z + radius,
      weight: (px, pz) => 1 - smoothstep(inner, radius, Math.hypot(px - x, pz - z) + 1e-9),
    };
  } else if (area.rect) {
    const [x0, z0, x1, z1] = area.rect;
    const f = area.falloff ?? 0;
    brush = {
      minX: x0 - f, maxX: x1 + f, minZ: z0 - f, maxZ: z1 + f,
      weight: (px, pz) => {
        const d = Math.max(x0 - px, px - x1, z0 - pz, pz - z1); // > 0 outside
        return f > 0 ? 1 - smoothstep(0, f, d) : d <= 0 ? 1 : 0;
      },
    };
  } else if (area.points) {
    const pts = area.points;
    const w = (area.width ?? 4) / 2;
    const falloff = area.falloff ?? 0.5;
    const inner = w * (1 - falloff);
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    brush = {
      minX: Math.min(...xs) - w, maxX: Math.max(...xs) + w, minZ: Math.min(...zs) - w, maxZ: Math.max(...zs) + w,
      weight: (px, pz) => 1 - smoothstep(inner, w, distToPolyline(px, pz, pts).d + 1e-9),
      along: (px, pz) => distToPolyline(px, pz, pts),
    };
  } else if (area.polygon) {
    const poly = area.polygon;
    const f = area.falloff ?? 0;
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    const closed = [...poly, poly[0]];
    brush = {
      minX: Math.min(...xs) - f, maxX: Math.max(...xs) + f, minZ: Math.min(...zs) - f, maxZ: Math.max(...zs) + f,
      weight: (px, pz) => {
        const inside = pointInPolygon(px, pz, poly);
        if (f <= 0) return inside ? 1 : 0;
        const d = distToPolyline(px, pz, closed).d;
        return inside ? 0.5 + 0.5 * smoothstep(0, f, d) : 0.5 - 0.5 * smoothstep(0, f, d);
      },
    };
  } else {
    throw new Error('Unknown area: ' + JSON.stringify(area));
  }
  if (area.noise) {
    const { scale = 20, amount = 0.3, seed = 1 } = area.noise;
    const nz = new Noise(seed);
    const base = brush.weight;
    brush.weight = (px, pz) => clamp(base(px, pz) + nz.fbm(px / scale, pz / scale, 0, { octaves: 3 }) * amount * (base(px, pz) > 0 ? 1 : 0));
  }
  return brush;
}

const _lengths = new WeakMap(); // polyline -> length of its segments up to each point, for `t`
export function distToPolyline(px, pz, pts) {
  let best = Infinity, at = 0, along = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az;
    const u = ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1e-9), t = u < 0 ? 0 : u > 1 ? 1 : u;
    const ex = px - (ax + dx * t), ez = pz - (az + dz * t), q = ex * ex + ez * ez;
    if (q < best) { best = q; at = i; along = t; }
  }
  let sums = _lengths.get(pts);
  if (sums?.length !== pts.length) {
    sums = [0];
    for (let i = 1; i < pts.length; i++) sums.push(sums[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    _lengths.set(pts, sums);
  }
  return { d: Math.sqrt(best), t: (sums[at] + (sums[at + 1] - sums[at]) * along) / (sums[sums.length - 1] || 1) };
}

export function pointInPolygon(px, pz, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export class Terrain {
  constructor({ size = 512, resolution = 513, seed = 1, height = 0 } = {}) {
    this.size = size;
    this.res = resolution;
    this.cell = size / (resolution - 1);
    this.seed = seed;
    this.heights = new Float32Array(resolution * resolution).fill(height);
    this.layers = {};
    for (const l of LAYERS) this.layers[l] = new Float32Array(resolution * resolution);
    this.layers.grass.fill(1);
    this.version = 0;
    /** Slope (degrees) above which bare rock shows through. Used by shader and queries. */
    this.rockSlope = 38;
    this.rockStyle = { strata: 0.6, blocks: 0.6 }; // look of exposed rock: bedding lines / chiselled blocks (0..1)
    /** Height above which snow appears (null = never). */
    this.snowLine = null;
  }

  // ----------------------------------------------------------------- helpers

  _each(area, fn) {
    const b = makeBrush(area, this.size);
    const { res, cell, size } = this;
    const half = size / 2;
    const i0 = Math.max(0, Math.floor((b.minX + half) / cell)), i1 = Math.min(res - 1, Math.ceil((b.maxX + half) / cell));
    const j0 = Math.max(0, Math.floor((b.minZ + half) / cell)), j1 = Math.min(res - 1, Math.ceil((b.maxZ + half) / cell));
    for (let j = j0; j <= j1; j++) {
      const z = -half + j * cell;
      for (let i = i0; i <= i1; i++) {
        const x = -half + i * cell;
        const w = b.weight(x, z);
        if (w > 0) fn(j * res + i, x, z, w, b);
      }
    }
    this.version++;
    return this;
  }

  _noise(seed) {
    return new Noise(`${this.seed}:${seed ?? 0}`);
  }

  // ------------------------------------------------------------------ sculpt

  /** Set every height (inside the area) to a value. */
  fill(height, area) {
    return this._each(area, (k, x, z, w) => { this.heights[k] = lerp(this.heights[k], height, w); });
  }

  /** Custom sculpt: fn(x, z, currentHeight) => newHeight, blended by the area weight. */
  apply(fn, area) {
    return this._each(area, (k, x, z, w) => { this.heights[k] = lerp(this.heights[k], fn(x, z, this.heights[k]), w); });
  }

  /**
   * Add fractal noise - rolling hills, roughness.
   *   noise({ amplitude: 12, scale: 180, octaves: 5, ridged: false, seed, area })
   * scale = feature size in metres. ridged gives sharp crests; billow gives rounded mounds.
   */
  noise({ amplitude = 10, scale = 150, octaves = 5, ridged = false, billow = false, gain = 0.5, seed = 0, area } = {}) {
    const nz = this._noise(seed);
    const o = { octaves, gain };
    return this._each(area, (k, x, z, w) => {
      const n = ridged ? nz.ridged(x / scale, z / scale, 0, o) * 2 - 1 : billow ? nz.billow(x / scale, z / scale, 0, o) * 2 - 0.4 : nz.fbm(x / scale, z / scale, 0, o);
      this.heights[k] += n * amplitude * w;
    });
  }

  /**
   * Break steep faces into buttresses, gullies and ledges; flat ground stays untouched.
   *   crags({ amplitude: 5, scale: 16, slope: [22, 50], ledges: 0.4, seed, area })
   * Run it after the big landforms (plateau / mountain) and before water and scattering.
   */
  crags({ amplitude = 5, scale = 16, slope = [22, 50], ledges = 0.4, seed = 0, area } = {}) {
    const nz = this._noise(`c${seed}`);
    const { res, cell, size } = this;
    // Slopes are read from a snapshot so the result does not depend on the visiting order.
    const steep = new Float32Array(res * res);
    for (let j = 0; j < res; j++) {
      for (let i = 0; i < res; i++) steep[j * res + i] = smoothstep(slope[0], slope[1], this.slopeAt(-size / 2 + i * cell, -size / 2 + j * cell));
    }
    return this._each(area, (k, x, z, w) => {
      const s = steep[k];
      if (s <= 0) return;
      const wx = x + nz.fbm(x / (scale * 2.5), z / (scale * 2.5), 7, { octaves: 2 }) * scale * 0.8;
      const wz = z + nz.fbm(x / (scale * 2.5), z / (scale * 2.5), 13, { octaves: 2 }) * scale * 0.8;
      let d = (nz.ridged(wx / scale, wz / scale, 0, { octaves: 3 }) - 0.55) * amplitude;
      if (ledges > 0) {
        // Snap part of the face to irregular shelves.
        const step = scale * 0.45;
        const h = (this.heights[k] + d) / step + nz.fbm(x / (scale * 3), z / (scale * 3), 21, { octaves: 2 }) * 0.8;
        const f = h - Math.floor(h);
        d += (smoothstep(0.3, 0.7, f) - f) * step * ledges;
      }
      this.heights[k] += d * s * w;
    });
  }

  /** Smooth bump (or pit when height < 0): hill({ x, z, radius, height, falloff = 1 }). */
  hill({ x = 0, z = 0, radius = 40, height = 10, falloff = 1 } = {}) {
    return this._each({ x, z, radius, falloff }, (k, px, pz, w) => { this.heights[k] += height * w; });
  }

  /**
   * Mountain massif in the painterly style: rounded lobes stacked along a spine, gentle or flat on
   * top and steep at the sides, with gullies in the creases - broad and convex, never a spike.
   *   mountain({ x, z, radius: 120, height: 50, roughness: 0.5, peaks: 3, stretch: 1.5, angle,
   *              blunt: 0.6, benches: 0.35, mesa: 0, stack: false, seed })
   * `stretch` elongates the massif along `angle` (radians, 0 = east-west, random by default).
   * `blunt` 0 gives the old sharp ridged peak (with `sharpness`), 1 very round domes.
   * `benches` adds shoulders with cliff bands between them; `mesa` (0..1) cuts the top off flat.
   * Overlapping mountains merge into one range; `stack: true` piles them on top of each other.
   * Keep height / radius around 0.25-0.45 and put lower hills in front of higher ones.
   */
  mountain({ x = 0, z = 0, radius = 100, height = 60, roughness = 0.5, sharpness = 1.3, peaks = 3, stretch = 1.5, angle = null, blunt = 0.6, benches: shelf = 0.35, mesa = 0, stack = false, seed = 0 } = {}) {
    const massif = (this._massif ??= new Float32Array(this.heights.length));
    const blend = Math.max(1, height * 0.25);
    const nz = this._noise(`m${seed}`);
    const r = rng(`mountain:${this.seed}:${seed}`);
    const a = angle ?? r() * Math.PI;
    const ca = Math.cos(a), sa = Math.sin(a);
    // Summits spread along the spine: the main one near the middle, lower shoulders beside it.
    const tops = [];
    const n = Math.max(1, Math.round(peaks));
    const span = radius * Math.max(0, stretch - 1) + (n > 1 ? radius * 0.35 : 0);
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0 : (i / (n - 1) - 0.5) * 2;
      const main = 1 - Math.abs(u) * (0.25 + r() * 0.3);
      tops.push({
        u: u * span * 0.5 + (r() - 0.5) * radius * 0.15,
        v: (r() - 0.5) * radius * 0.3,
        h: n === 1 ? 1 : i === Math.floor(n / 2) ? 1 : main * (0.72 + r() * 0.2),
        r: radius * (n === 1 ? 1 : 0.78 + r() * 0.2 + (i === Math.floor(n / 2) ? 0.1 : 0)),
      });
    }
    const reach = radius + span * 0.5;
    const round = clamp(blunt * 1.6);
    const cut = clamp(roughness * 0.9, 0, 0.8);
    const levels = 2 + Math.round(r() * 2);
    const cap = 1 - 0.45 * clamp(mesa);
    return this._each({ x, z, radius: reach, falloff: 1 }, (k, px, pz) => {
      // Warped coordinates: no circular footprints, no straight spines.
      const ws = radius * 0.8;
      const wx = px + nz.fbm(px / ws, pz / ws, 3, { octaves: 3 }) * radius * 0.3;
      const wz = pz + nz.fbm(px / ws, pz / ws, 9, { octaves: 3 }) * radius * 0.3;
      const lx = (wx - x) * ca + (wz - z) * sa, lz = -(wx - x) * sa + (wz - z) * ca;
      let body = 0;
      for (const t of tops) {
        const p = clamp(1 - Math.hypot(lx - t.u, lz - t.v) / t.r);
        if (p <= 0) continue;
        const f = lerp(Math.pow(p, sharpness), dome(p, blunt), round) * t.h;
        // Smooth maximum: summits merge into one body with saddles between them.
        body = body + f - body * f * (1 - 0.3 * Math.min(body, f));
      }
      if (body <= 0) return;
      body = Math.min(body, 1.05);
      // Relief: rounded lobes with gullies between them (ridged crests only when blunt -> 0).
      const u = wx / (radius * 0.55), v = wz / (radius * 0.55);
      let relief = lobes(nz, u, v, { round: 0.3 + 0.5 * blunt });
      if (round < 1) relief = lerp(nz.ridged(u * 1.1, v * 1.1, 0, { octaves: 5 }), relief, round);
      const depth = cut * smoothstep(0, 0.3, body);
      let m = body * (1 - depth * (1 - relief)) / (1 - cut * 0.3);
      // Shoulders and cliff bands; the bench heights wander so they never look like contour lines.
      if (shelf > 0) {
        const wander = nz.fbm(px / (radius * 0.5), pz / (radius * 0.5), 17, { octaves: 2 }) * 0.09;
        m = benches(m + wander, levels, shelf * round) - wander * benchFade(m);
      }
      // Mesa: the top is cut off flat, the cliffs below it stay.
      if (mesa > 0) m = softCap(m, cap);
      const h = height * Math.max(0, m);
      if (stack) { this.heights[k] += h; return; }
      // Overlapping mountains merge into one range (smooth maximum) instead of piling up.
      const old = massif[k];
      const mm = Math.max(0, blend - Math.abs(h - old)) / blend;
      const merged = Math.max(h, old) + mm * mm * blend * 0.25;
      this.heights[k] += merged - old;
      massif[k] = merged;
    });
  }

  /**
   * Raise (or lower) an area to a flat level with steep sides - mesas, cliffs, terraces.
   *   plateau({ x, z, radius, height, falloff: 0.2, noise }) or plateau({ polygon, height, falloff: 6 })
   * `height` is absolute. Use a small falloff for cliffs.
   */
  plateau({ height = 10, ...area }) {
    if (area.radius !== undefined && area.falloff === undefined) area.falloff = 0.25;
    return this._each(area, (k, x, z, w) => { this.heights[k] = lerp(this.heights[k], height, smoothstep(0, 1, w)); });
  }

  /** Flatten towards a level (default: the height at the centre of the area). */
  flatten({ height = null, strength = 1, ...area }) {
    const h = height ?? this.heightAt(area.x ?? 0, area.z ?? 0);
    return this._each(area, (k, x, z, w) => { this.heights[k] = lerp(this.heights[k], h, w * strength); });
  }

  /** Raise or lower by a relative amount inside an area. */
  raise(amount, area) {
    return this._each(area, (k, x, z, w) => { this.heights[k] += amount * w; });
  }

  /**
   * Ridge or dike along a polyline: ridge({ points, width: 30, height: 15 }).
   * Negative height digs a valley / river bed.
   */
  ridge({ points, width = 30, height = 12, falloff = 1 }) {
    return this._each({ points, width, falloff }, (k, x, z, w) => { this.heights[k] += height * w; });
  }

  /**
   * Level a walkable path along a polyline and paint it.
   *   path({ points, width: 3, paint: 'dirt', smooth: 0.8 })
   * The path follows the terrain's long profile but removes sideways tilt.
   */
  path({ points, width = 3, paint = 'dirt', smooth = 0.8, falloff = 0.6 }) {
    // Sample the centre-line heights first so the path keeps the terrain's profile.
    const n = Math.max(2, Math.ceil(polylineLength(points) / this.cell));
    const profile = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const [px, pz] = pointOnPolyline(points, i / n);
      profile[i] = this.heightAt(px, pz);
    }
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 1; i < n; i++) profile[i] = (profile[i - 1] + profile[i] * 2 + profile[i + 1]) / 4;
    }
    this._each({ points, width: width * 2.2, falloff }, (k, x, z, w, b) => {
      const t = b.along(x, z).t * n;
      const i = Math.min(n - 1, Math.floor(t));
      const h = lerp(profile[i], profile[i + 1], t - i);
      this.heights[k] = lerp(this.heights[k], h, w * smooth);
    });
    if (paint) this.paint(paint, { points, width, falloff: 0.5, noise: { scale: 3, amount: 0.25, seed: 5 } });
    return this;
  }

  /** Blur heights: smooth({ iterations: 2, strength: 1, area }). */
  smooth({ iterations = 1, strength = 1, area } = {}) {
    const { res, heights } = this;
    for (let it = 0; it < iterations; it++) {
      const src = heights.slice();
      this._each(area, (k, x, z, w) => {
        const i = k % res, j = (k / res) | 0;
        const a = src[j * res + Math.max(i - 1, 0)], b = src[j * res + Math.min(i + 1, res - 1)];
        const c = src[Math.max(j - 1, 0) * res + i], d = src[Math.min(j + 1, res - 1) * res + i];
        heights[k] = lerp(src[k], (a + b + c + d + src[k] * 2) / 6, w * strength);
      });
    }
    return this;
  }

  /**
   * Stylised terracing: quantise heights into steps with soft risers.
   *   terrace({ step: 6, sharpness: 0.75, area })
   */
  terrace({ step = 6, sharpness = 0.7, area } = {}) {
    return this._each(area, (k, x, z, w) => {
      const h = this.heights[k] / step;
      const f = h - Math.floor(h);
      const s = smoothstep(0.5 - (1 - sharpness) * 0.5, 0.5 + (1 - sharpness) * 0.5, f);
      this.heights[k] = lerp(this.heights[k], (Math.floor(h) + s) * step, w);
    });
  }

  /**
   * Sink the borders so the map ends in water / haze instead of a cut edge.
   *   island({ margin: 80, depth: 12 })   heights fall to -depth across the outer margin
   */
  island({ margin = 80, depth = 10, noise = 0.35 } = {}) {
    const nz = this._noise('island');
    const half = this.size / 2;
    return this._each(null, (k, x, z) => {
      const edge = half - Math.max(Math.abs(x), Math.abs(z));
      const round = half - Math.hypot(x, z) * 0.92;
      const d = Math.min(edge, round) + nz.fbm(x / 70, z / 70, 0, { octaves: 3 }) * margin * noise;
      const t = smoothstep(0, margin, d);
      this.heights[k] = lerp(-depth, this.heights[k], t);
    });
  }

  /**
   * Hydraulic erosion by simulated droplets - carves gullies and softens slopes.
   *   erode({ droplets: 60000, seed, strength: 1 })
   */
  erode({ droplets = 50000, seed = 0, strength = 1, area } = {}) {
    const { res, heights, size, cell } = this;
    const brush = makeBrush(area, size);
    const half = size / 2;
    const r = this._noise(`e${seed}`);
    let s = 12345 + seed * 977;
    const rand = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296; };
    const inertia = 0.05, capacity = 4, deposit = 0.3, erodeK = 0.3 * strength, evaporate = 0.02, gravity = 4, minSlope = 0.01;
    void r;
    for (let n = 0; n < droplets; n++) {
      let x = rand() * (res - 1.01), z = rand() * (res - 1.01);
      if (brush.weight(-half + x * cell, -half + z * cell) <= 0) continue;
      let dx = 0, dz = 0, speed = 1, water = 1, sediment = 0;
      for (let life = 0; life < 40; life++) {
        const xi = x | 0, zi = z | 0;
        const u = x - xi, v = z - zi;
        const k = zi * res + xi;
        const h00 = heights[k], h10 = heights[k + 1], h01 = heights[k + res], h11 = heights[k + res + 1];
        const gx = (h10 - h00) * (1 - v) + (h11 - h01) * v;
        const gz = (h01 - h00) * (1 - u) + (h11 - h10) * u;
        dx = dx * inertia - gx * (1 - inertia);
        dz = dz * inertia - gz * (1 - inertia);
        const len = Math.hypot(dx, dz);
        if (len < 1e-8) break;
        dx /= len; dz /= len;
        const nx = x + dx, nzp = z + dz;
        if (nx < 0 || nzp < 0 || nx >= res - 1 || nzp >= res - 1) break;
        const h = h00 * (1 - u) * (1 - v) + h10 * u * (1 - v) + h01 * (1 - u) * v + h11 * u * v;
        const xi2 = nx | 0, zi2 = nzp | 0, u2 = nx - xi2, v2 = nzp - zi2, k2 = zi2 * res + xi2;
        const hNew = heights[k2] * (1 - u2) * (1 - v2) + heights[k2 + 1] * u2 * (1 - v2) + heights[k2 + res] * (1 - u2) * v2 + heights[k2 + res + 1] * u2 * v2;
        const dh = (hNew - h) / cell;
        const cap = Math.max(-dh, minSlope) * speed * water * capacity;
        if (sediment > cap || dh > 0) {
          const amount = dh > 0 ? Math.min(dh * cell, sediment) : (sediment - cap) * deposit;
          sediment -= amount;
          heights[k] += amount * (1 - u) * (1 - v); heights[k + 1] += amount * u * (1 - v);
          heights[k + res] += amount * (1 - u) * v; heights[k + res + 1] += amount * u * v;
        } else {
          const amount = Math.min((cap - sediment) * erodeK, -dh * cell);
          sediment += amount;
          heights[k] -= amount * (1 - u) * (1 - v); heights[k + 1] -= amount * u * (1 - v);
          heights[k + res] -= amount * (1 - u) * v; heights[k + res + 1] -= amount * u * v;
        }
        speed = Math.sqrt(Math.max(0, speed * speed - dh * gravity));
        water *= 1 - evaporate;
        x = nx; z = nzp;
      }
    }
    this.version++;
    return this;
  }

  // ------------------------------------------------------------------- paint

  /**
   * Paint a material layer: paint('dirt', area, strength = 1).
   * Layers: 'dirt' | 'sand' | 'rock' | 'snow' are ground materials;
   * 'grass' controls where grass blades grow (1 everywhere by default; paint -1 to clear).
   */
  paint(layer, area, strength = 1) {
    const data = this.layers[layer];
    if (!data) throw new Error(`Unknown layer "${layer}". Layers: ${LAYERS.join(', ')}`);
    return this._each(area, (k, x, z, w) => { data[k] = clamp(data[k] + w * strength); });
  }

  /**
   * Paint by rules instead of by hand:
   *   paintWhere('snow', { height: [60, Infinity], slope: [0, 35], blend: 6 })
   *   paintWhere('sand', { height: [-Infinity, 1.5] })
   */
  paintWhere(layer, { height = null, slope = null, blend = 2, strength = 1, area } = {}) {
    const data = this.layers[layer];
    return this._each(area, (k, x, z, w) => {
      let m = 1;
      if (height) m *= smoothstep(height[0] - blend, height[0] + blend, this.heights[k]) * (1 - smoothstep(height[1] - blend, height[1] + blend, this.heights[k]));
      if (slope) {
        const s = this.slopeAt(x, z);
        m *= smoothstep(slope[0] - 4, slope[0] + 4, s) * (1 - smoothstep(slope[1] - 4, slope[1] + 4, s));
      }
      data[k] = clamp(data[k] + m * w * strength);
    });
  }

  // ----------------------------------------------------------------- queries

  /** Height at world (x, z), bilinear. */
  heightAt(x, z) {
    const { res, cell, size, heights } = this;
    const fx = clamp((x + size / 2) / cell, 0, res - 1.0001), fz = clamp((z + size / 2) / cell, 0, res - 1.0001);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * res + i;
    return heights[k] * (1 - u) * (1 - v) + heights[k + 1] * u * (1 - v) + heights[k + res] * (1 - u) * v + heights[k + res + 1] * u * v;
  }

  layerAt(layer, x, z) {
    const { res, cell, size } = this;
    const data = this.layers[layer];
    const fx = clamp((x + size / 2) / cell, 0, res - 1.0001), fz = clamp((z + size / 2) / cell, 0, res - 1.0001);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * res + i;
    return data[k] * (1 - u) * (1 - v) + data[k + 1] * u * (1 - v) + data[k + res] * (1 - u) * v + data[k + res + 1] * u * v;
  }

  normalAt(x, z, target = new Vector3()) {
    const e = this.cell;
    return target.set(this.heightAt(x - e, z) - this.heightAt(x + e, z), 2 * e, this.heightAt(x, z - e) - this.heightAt(x, z + e)).normalize();
  }

  /** Slope in degrees (0 = flat, 90 = vertical). */
  slopeAt(x, z) {
    const e = this.cell;
    const dx = (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e);
    const dz = (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
    return Math.atan(Math.hypot(dx, dz)) * (180 / Math.PI);
  }

  inBounds(x, z, margin = 0) {
    const h = this.size / 2 - margin;
    return x >= -h && x <= h && z >= -h && z <= h;
  }

  /** How much grass grows at a point, 0..1 (grass layer minus bare materials and steep rock). */
  grassAt(x, z) {
    let g = this.layerAt('grass', x, z);
    if (g <= 0) return 0;
    g *= 1 - clamp(this.layerAt('dirt', x, z) * 1.6) ;
    g *= 1 - clamp(this.layerAt('sand', x, z) * 1.6);
    g *= 1 - clamp(this.layerAt('rock', x, z) * 1.6);
    g *= 1 - clamp(this.layerAt('snow', x, z) * 1.6);
    g *= 1 - smoothstep(this.rockSlope - 10, this.rockSlope - 2, this.slopeAt(x, z));
    return g;
  }

  minMax() {
    let min = Infinity, max = -Infinity;
    for (const h of this.heights) { if (h < min) min = h; if (h > max) max = h; }
    return { min, max };
  }

  // ------------------------------------------------------------------ output

  /** Grid geometry with normals and UVs (uv = position over the terrain, 0..1). */
  toGeometry() {
    const { res, cell, size, heights } = this;
    const pos = new Float32Array(res * res * 3);
    const nrm = new Float32Array(res * res * 3);
    const uv = new Float32Array(res * res * 2);
    const half = size / 2;
    for (let j = 0; j < res; j++) {
      for (let i = 0; i < res; i++) {
        const k = j * res + i;
        pos[k * 3] = -half + i * cell;
        pos[k * 3 + 1] = heights[k];
        pos[k * 3 + 2] = -half + j * cell;
        const hl = heights[j * res + Math.max(i - 1, 0)], hr = heights[j * res + Math.min(i + 1, res - 1)];
        const hd = heights[Math.max(j - 1, 0) * res + i], hu = heights[Math.min(j + 1, res - 1) * res + i];
        const nx = hl - hr, ny = 2 * cell, nz = hd - hu;
        const l = Math.hypot(nx, ny, nz);
        nrm[k * 3] = nx / l; nrm[k * 3 + 1] = ny / l; nrm[k * 3 + 2] = nz / l;
        uv[k * 2] = (i + 0.5) / res; // texel centres of the res x res data textures
        uv[k * 2 + 1] = (j + 0.5) / res;
      }
    }
    const index = new Uint32Array((res - 1) * (res - 1) * 6);
    let n = 0;
    for (let j = 0; j < res - 1; j++) {
      for (let i = 0; i < res - 1; i++) {
        const a = j * res + i, b = a + 1, c = a + res, d = c + 1;
        // Alternate the diagonal for a less directional look.
        if ((i + j) & 1) { index[n++] = a; index[n++] = c; index[n++] = b; index[n++] = b; index[n++] = c; index[n++] = d; }
        else { index[n++] = a; index[n++] = c; index[n++] = d; index[n++] = a; index[n++] = d; index[n++] = b; }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('normal', new BufferAttribute(nrm, 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(new BufferAttribute(index, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

function polylineLength(pts) {
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  return total;
}

export function pointOnPolyline(pts, t) {
  const total = polylineLength(pts);
  let target = clamp(t) * total;
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    if (target <= len || i === pts.length - 2) {
      const k = len ? clamp(target / len) : 0;
      return [lerp(pts[i][0], pts[i + 1][0], k), lerp(pts[i][1], pts[i + 1][1], k)];
    }
    target -= len;
  }
  return pts[pts.length - 1];
}
