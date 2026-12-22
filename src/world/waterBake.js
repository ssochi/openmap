// Textures baked for the water shader (Water.js). Pure JS except the DataTexture wrappers.
//
//   ripples   tileable RGBA8, 256 x 256: RG = slope of a wind-sea pattern (0.5 = flat), B = its height,
//             A = fine blotchy noise that breaks up foam and glitter. Shared by every map; mipmapped, so far
//             water calms down by itself instead of shimmering.
//   shore     R8 at terrain resolution: distance from the nearest dry land in metres / SHORE_RANGE for every
//             flooded cell. Foam follows it, so it keeps its width on steep banks and flat shallows alike.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RedFormat, RepeatWrapping, UnsignedByteType } from 'three';
import { hash2 } from '../render/cloudField.js';

export const RIPPLE_SIZE = 256;
/** Slope stored as 255: slope = (texel - 0.5) * 2 * RIPPLE_SLOPE, for a tile of one unit. */
export const RIPPLE_SLOPE = 7;
/** Distance (m) stored as 255 in the shore map. */
export const SHORE_RANGE = 16;

/** The ripple atlas bytes: a sum of sines with whole wave numbers, bent by slow periodic warps. */
export function bakeRipples(size = RIPPLE_SIZE) {
  const TAU = Math.PI * 2, n = size * size;
  const h = new Float32Array(n);
  const waves = [];
  for (let i = 0; i < 16; i++) {
    const k = 2.2 + 11 * (i / 15) ** 1.4; // cycles per tile
    const dir = (hash2(i, 1, 7) - 0.5) * 2.3; // mostly along +x
    const kx = Math.round(k * Math.cos(dir)), ky = Math.round(k * Math.sin(dir));
    const len = Math.hypot(kx, ky) || 1;
    waves.push({ kx: kx || 1, ky, amp: 1 / len ** 1.15, phase: hash2(i, 2, 7) * TAU, bend: 0.5 + hash2(i, 3, 7) });
  }
  const norm = 1 / waves.reduce((s, w) => s + w.amp, 0);
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const w1 = Math.sin(TAU * (u + 2 * v) + 1.3) + 0.7 * Math.sin(TAU * (2 * u - v) + 4.1) + 0.5 * Math.sin(TAU * (3 * u + 3 * v) + 0.4);
      let s = 0;
      for (const w of waves) s += w.amp * Math.sin(TAU * (w.kx * u + w.ky * v) + w.phase + w1 * w.bend);
      h[y * size + x] = s * norm;
    }
  }
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  // Fine value noise (two octaves), tileable.
  const noise = (x, y, c, seed) => {
    const u = ((x + 0.5) / size) * c, v = ((y + 0.5) / size) * c, i = Math.floor(u), j = Math.floor(v);
    let fx = u - i, fy = v - j;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const g = (a, b) => hash2(a % c, b % c, seed);
    const lo = g(i, j) + (g(i + 1, j) - g(i, j)) * fx, hi = g(i, j + 1) + (g(i + 1, j + 1) - g(i, j + 1)) * fx;
    return lo + (hi - lo) * fy;
  };
  const out = new Uint8Array(n * 4);
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = (y * size + x) * 4;
      const gx = (at(x + 1, y) - at(x - 1, y)) * 0.5 * size, gy = (at(x, y + 1) - at(x, y - 1)) * 0.5 * size;
      out[k] = byte(0.5 + (0.5 * gx) / RIPPLE_SLOPE);
      out[k + 1] = byte(0.5 + (0.5 * gy) / RIPPLE_SLOPE);
      out[k + 2] = byte(0.5 + at(x, y) * 0.9);
      out[k + 3] = byte(noise(x, y, 16, 91) * 0.6 + noise(x, y, 40, 92) * 0.4);
    }
  }
  return out;
}

let ripples = null;

/** The shared ripple atlas (baked on first use, about 40 ms). */
export function rippleTexture() {
  if (ripples) return ripples;
  const tex = new DataTexture(bakeRipples(), RIPPLE_SIZE, RIPPLE_SIZE, RGBAFormat, UnsignedByteType);
  tex.name = 'om-ripples';
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  ripples = tex;
  return tex;
}

/**
 * Distance to the nearest dry land for every flooded cell of a grid, as bytes (SHORE_RANGE m = 255; dry
 * cells are 0). bodies: [{ level, mask }] with mask = flooded cells (Uint8Array) or null for a sea (every
 * cell lower than its level).
 */
export function bakeShore({ res, cell, heights }, bodies) {
  const n = res * res;
  const level = new Float32Array(n).fill(-Infinity);
  for (const b of bodies) {
    for (let k = 0; k < n; k++) if ((b.mask ? b.mask[k] === 1 : heights[k] < b.level) && b.level > level[k]) level[k] = b.level;
  }
  const FAR = SHORE_RANGE / cell + 2;
  const d = new Float32Array(n);
  const wet = (k) => level[k] > -Infinity;
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const k = j * res + i;
      if (!wet(k)) continue;
      d[k] = FAR;
      // Cells at the waterline start with the exact crossing between the wet and the dry node.
      const depth = Math.max(level[k] - heights[k], 0);
      const dry = (q) => { const t = depth / Math.max(depth + heights[q] - level[k], 1e-4); if (t < d[k]) d[k] = Math.max(0, Math.min(1, t)); };
      if (i > 0 && !wet(k - 1)) dry(k - 1);
      if (i < res - 1 && !wet(k + 1)) dry(k + 1);
      if (j > 0 && !wet(k - res)) dry(k - res);
      if (j < res - 1 && !wet(k + res)) dry(k + res);
    }
  }
  // Chamfer distance, two sweeps.
  const D = Math.SQRT2;
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const k = j * res + i;
      let v = d[k];
      if (v <= 1) continue;
      if (i > 0) v = Math.min(v, d[k - 1] + 1);
      if (j > 0) {
        v = Math.min(v, d[k - res] + 1);
        if (i > 0) v = Math.min(v, d[k - res - 1] + D);
        if (i < res - 1) v = Math.min(v, d[k - res + 1] + D);
      }
      d[k] = v;
    }
  }
  const out = new Uint8Array(n);
  const s = (cell / SHORE_RANGE) * 255;
  for (let j = res - 1; j >= 0; j--) {
    for (let i = res - 1; i >= 0; i--) {
      const k = j * res + i;
      let v = d[k];
      if (v > 1) {
        if (i < res - 1) v = Math.min(v, d[k + 1] + 1);
        if (j < res - 1) {
          v = Math.min(v, d[k + res] + 1);
          if (i < res - 1) v = Math.min(v, d[k + res + 1] + D);
          if (i > 0) v = Math.min(v, d[k + res - 1] + D);
        }
        d[k] = v;
      }
      out[k] = Math.min(255, Math.round(v * s));
    }
  }
  return out;
}

export function shoreTexture(terrain, bodies) {
  const tex = new DataTexture(bakeShore(terrain, bodies), terrain.res, terrain.res, RedFormat, UnsignedByteType);
  tex.name = 'om-shore';
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.magFilter = tex.minFilter = LinearFilter;
  tex.generateMipmaps = false;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

let open = null;
/** A 1 x 1 shore map: open water everywhere. */
export function openWaterTexture() {
  if (!open) {
    open = new DataTexture(new Uint8Array([255]), 1, 1, RedFormat, UnsignedByteType);
    open.unpackAlignment = 1;
    open.needsUpdate = true;
  }
  return open;
}
