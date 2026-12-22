// The one texture behind the clouds that sky.js draws: a tileable RGBA8 256 x 256 noise atlas, baked on
// the CPU the first time a frame needs it (about 30 ms), with mipmaps so far clouds never alias.
//
//   R  billows     inverted Worley noise, 3 octaves: round cauliflower bumps (cloud outlines, sun-side light)
//   G  wisps       value-noise fbm (cirrus, the overcast blanket, the milky way)
//   B  masses      the shared cloud field (cloudField.js), box-filtered to ~100 m: the same clouds that
//                  drop shadows on the ground, without the ragged small octaves
//
// R and G repeat every SKY_NOISE_CELLS billows; B covers one CLOUD_PERIOD, like the field itself.
// Pure JS (bakeSkyNoise runs in Node); hashes are integer, so the bytes are the same everywhere.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three';
import { cloudFieldTexture, hash2 } from './cloudField.js';

export const SKY_NOISE_SIZE = 256;
/** Largest billows per texture side. */
export const SKY_NOISE_CELLS = 8;

const wrap = (i, m) => ((i % m) + m) % m;

/** Adds one octave of rounded bumps (cells per side) into out (float, size * size). */
function addBillows(out, size, cells, amp, seed) {
  const px = size / cells;
  const best = new Float32Array(size * size);
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const cx = (i + 0.5 + 0.8 * (hash2(i, j, seed) - 0.5)) * px, cy = (j + 0.5 + 0.8 * (hash2(i, j, seed + 1) - 0.5)) * px;
      const r = px * (0.72 + 0.42 * hash2(i, j, seed + 2));
      const r2 = 1 / (r * r);
      for (let y = Math.floor(cy - r); y <= cy + r; y++) {
        const dy = y + 0.5 - cy, row = wrap(y, size) * size;
        for (let x = Math.floor(cx - r); x <= cx + r; x++) {
          const dx = x + 0.5 - cx, d = 1 - (dx * dx + dy * dy) * r2;
          if (d <= 0) continue;
          const k = row + wrap(x, size), b = Math.sqrt(d);
          if (b > best[k]) best[k] = b;
        }
      }
    }
  }
  for (let k = 0; k < best.length; k++) out[k] += best[k] * amp;
}

/** Adds one octave of value noise (cells per side). */
function addValue(out, size, cells, amp, seed) {
  const lat = new Float32Array(cells * cells);
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) lat[j * cells + i] = hash2(i, j, seed);
  for (let y = 0; y < size; y++) {
    const v = ((y + 0.5) / size) * cells, j = Math.floor(v), fv = v - j, sv = fv * fv * (3 - 2 * fv);
    const r0 = j * cells, r1 = ((j + 1) % cells) * cells;
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * cells, i = Math.floor(u), fu = u - i, su = fu * fu * (3 - 2 * fu), i1 = (i + 1) % cells;
      const lo = lat[r0 + i] + (lat[r0 + i1] - lat[r0 + i]) * su, hi = lat[r1 + i] + (lat[r1 + i1] - lat[r1 + i]) * su;
      out[y * size + x] += amp * (lo + (hi - lo) * sv);
    }
  }
}

/** One period of the cloud field (Uint8 src, n * n) averaged down to size * size and smoothed (wrapping). */
function masses(src, n, size) {
  const f = n / size;
  let a = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let s = 0;
      for (let j = 0; j < f; j++) { const row = (y * f + j) * n; for (let i = 0; i < f; i++) s += src[row + x * f + i]; }
      a[y * size + x] = s / (f * f * 255);
    }
  }
  // Separable [1 2 3 2 1] / 9 along x, then y.
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const b = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const at = (o) => a[wrap(y + o * dy, size) * size + wrap(x + o * dx, size)];
        b[y * size + x] = (at(-2) + at(2) + 2 * (at(-1) + at(1)) + 3 * at(0)) / 9;
      }
    }
    a = b;
  }
  return a;
}

/** The atlas bytes. field: { data, size } of the baked cloud field (default: the shared texture's). */
export function bakeSkyNoise({ size = SKY_NOISE_SIZE, field = null } = {}) {
  const src = field || { data: cloudFieldTexture().image.data, size: cloudFieldTexture().image.width };
  const n = size * size;
  const R = new Float32Array(n), G = new Float32Array(n);
  addBillows(R, size, SKY_NOISE_CELLS, 0.6, 11);
  addBillows(R, size, SKY_NOISE_CELLS * 2, 0.27, 21);
  addBillows(R, size, SKY_NOISE_CELLS * 4, 0.13, 31);
  for (let o = 0; o < 5; o++) addValue(G, size, 4 << o, 0.5 ** (o + 1) / 0.96875, 41 + o);
  const B = masses(src.data, src.size, size);
  const out = new Uint8Array(n * 4);
  for (let k = 0; k < n; k++) {
    out[k * 4] = Math.min(255, Math.round(R[k] * 255));
    out[k * 4 + 1] = Math.min(255, Math.round(G[k] * 255));
    out[k * 4 + 2] = Math.min(255, Math.round(B[k] * 255));
    out[k * 4 + 3] = 255;
  }
  return out;
}

let texture = null;

/** The shared atlas (baked on first use). */
export function skyNoiseTexture() {
  if (texture) return texture;
  const tex = new DataTexture(bakeSkyNoise(), SKY_NOISE_SIZE, SKY_NOISE_SIZE, RGBAFormat, UnsignedByteType);
  tex.name = 'om-sky-noise';
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  texture = tex;
  return tex;
}
