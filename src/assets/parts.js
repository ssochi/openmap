// Reusable building blocks for vegetation assets.
import { Vector3 } from 'three';
import {
  PolyMesh, icoSphere, instanceOnPoints, plane, scatterOnFaces, spline, sweep,
} from '../modeler/index.js';
import { Noise, TAU, lerp } from '../modeler/math.js';

/**
 * A wandering path for trunks and branches.
 * Starts at `start` heading along `dir`; bends randomly and is pulled by `lift`
 * (positive = grows upward, negative = droops). Returns Vector3[].
 */
export function growPath(start, dir, length, rng, { segments = 5, wobble = 0.25, lift = 0.15 } = {}) {
  const pts = [start.clone()];
  const d = dir.clone().normalize();
  const p = start.clone();
  const step = length / segments;
  for (let i = 0; i < segments; i++) {
    d.x += rng.range(-wobble, wobble);
    d.y += rng.range(-wobble, wobble) * 0.5 + lift;
    d.z += rng.range(-wobble, wobble);
    d.normalize();
    p.addScaledVector(d, step);
    pts.push(p.clone());
  }
  return pts;
}

/**
 * Tapered tube along a path, smoothed with a spline. radius0 -> radius1, with
 * an optional flare at the base (roots). Bark vertex colours fade base -> tip.
 */
export function limb(path, { radius0 = 0.3, radius1 = 0.05, flare = 0, sides = 7, samples = null, colors = ['#4a3526', '#7a5a3e'], seed = 1 } = {}) {
  const pts = spline(path, samples ?? Math.max(4, path.length * 2));
  const nz = new Noise(seed);
  const m = sweep(pts, {
    sides,
    radius: (t) => lerp(radius0, radius1, t) * (1 + flare * Math.exp(-t * 9)),
    caps: true,
  });
  const lo = pts[0].y, hi = pts[pts.length - 1].y;
  m.gradient('y', [[0, colors[0]], [1, colors[1]]]);
  // Slight lumpy bark.
  m.displace((p) => nz.noise3(p.x * 3, p.y * 1.2, p.z * 3) * 0.12 * lerp(radius0, radius1, (p.y - lo) / Math.max(hi - lo, 1e-3)));
  m.colorNoise({ amount: 0.12, scale: 2.5, seed });
  return m;
}

/**
 * Canopy blob: a noisy, squashed icosphere - the core volume of a tree crown or bush.
 */
export function blob({ radius = 1, squash = 0.8, detail = 2, noise = 0.25, noiseScale = 1.1, seed = 1 } = {}) {
  return icoSphere({ radius, subdivisions: detail })
    .displace({ noise: 'fbm', scale: noiseScale / radius, strength: noise * radius, seed, octaves: 2 })
    .scale(1, squash, 1);
}

/**
 * Leaf cards scattered over a mesh surface: textured quads that break up the
 * silhouette. Returns a new PolyMesh (uses the cut-out texture named by `alpha`).
 */
export function leafCards(surface, { count = 40, size = 1, sizeJitter = 0.3, tilt = 0.9, lift = 0.1, seed = 1, minY = -Infinity } = {}) {
  const pts = scatterOnFaces(surface, { count, seed, filter: (p) => p.y >= minY });
  const card = plane({ size: 1 });
  return instanceOnPoints(pts.map((pt) => ({ p: pt.p.clone().addScaledVector(pt.n, lift * size), n: pt.n })), card, {
    scale: [size * (1 - sizeJitter), size * (1 + sizeJitter)],
    tilt,
    seed,
  });
}

/** Evenly spread directions around the Y axis with jitter; elevation in radians. */
export function ringDirections(count, rng, { elevation = [0.3, 0.7], jitter = 0.5 } = {}) {
  const out = [];
  const a0 = rng() * TAU;
  for (let i = 0; i < count; i++) {
    const a = a0 + ((i + rng.range(-jitter, jitter) * 0.5) / count) * TAU;
    const e = rng.range(elevation[0], elevation[1]);
    out.push(new Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)));
  }
  return out;
}

export { PolyMesh };
