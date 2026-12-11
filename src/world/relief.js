// Relief shapes shared by Terrain.mountain() and the far backdrop.
//
// Stylised mountains are *convex*: rounded lobes stacked into a massif, gentle or flat on top and
// steep at the sides, with gullies in the creases between the lobes. That is the opposite of ridged
// noise (sharp crests, concave flanks), which reads as rows of spikes from a distance.
import { clamp, lerp, smoothstep } from '../modeler/math.js';

/**
 * Lobed (billowy) relief in [0, 1]: smooth rounded tops, creased valleys.
 *   lobes(noise, x, z, { octaves: 4, gain: 0.45, lacunarity: 2.3, round: 0.6, offset: 0 })
 * `round` flattens the tops and steepens the sides of every lobe.
 */
export function lobes(nz, x, z, { octaves = 4, gain = 0.45, lacunarity = 2.3, round = 0.6, offset = 0 } = {}) {
  let amp = 1, freq = 1, sum = 0, norm = 0, prev = 1;
  for (let i = 0; i < octaves; i++) {
    const n = nz.noise3(x * freq, z * freq, offset + i * 7.3);
    let b = Math.min(1, Math.abs(n) * 1.7);
    b = lerp(b, 1 - (1 - b) * (1 - b), round);
    // Detail sits on the lobes, the creases stay clean.
    sum += amp * b * (i === 0 ? 1 : 0.4 + 0.6 * prev);
    norm += amp;
    prev = b;
    amp *= gain;
    freq *= lacunarity;
  }
  return sum / norm;
}

/**
 * Soft terracing of v in [0, 1]: `levels` benches with steep risers between them.
 * sharpness 0 leaves v unchanged, 1 gives flat benches and near-vertical cliffs.
 */
export function benches(v, levels = 3, sharpness = 0.5) {
  if (sharpness <= 0) return v;
  const t = clamp(v) * levels;
  const i = Math.min(Math.floor(t), levels - 1);
  const f = t - i;
  // The summit stays a rounded dome: benches fade out towards the top.
  const k = clamp(sharpness) * (1 - 0.85 * smoothstep(0.6, 0.9, v));
  const w = 0.5 - 0.44 * k;
  const s = smoothstep(0.5 - w, 0.5 + w, f);
  return lerp(v, (i + s) / levels, clamp(k * 1.4));
}

/** Convex dome profile of p in [0, 1] (0 = foot, 1 = top): eased foot, steep side, broad top. */
export function dome(p, flat = 0.5) {
  const q = clamp(p);
  const convex = 1 - Math.pow(1 - q, 1.5 + flat * 1.4);
  return lerp(q, convex, 0.35 + 0.5 * flat) * (0.25 + 0.75 * smoothstep(0, 0.3, q));
}
