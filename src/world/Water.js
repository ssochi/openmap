// Stylised water: lakes and ponds (flood-filled to a level) and an optional sea.
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, Vector3,
} from 'three';
import { windUniforms } from '../render/materials.js';

const WATER_VERT = /* glsl */ `
attribute vec2 aFlow;
varying vec3 vWorld;
varying vec2 vFlow;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vFlow = aFlow;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const WATER_FRAG = /* glsl */ `
uniform sampler2D uHeightMap;
uniform float uTerrainSize, uTerrainRes, uTime, uOutsideDepth;
uniform vec3 uShallow, uDeep, uFoam, uSkyColor, uSunDir, uSunColor;
varying vec3 vWorld;
varying vec2 vFlow;
#include <common>
#include <fog_pars_fragment>

float wHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float wavesAt(vec2 p) {
  float t = uTime;
  return wNoise(p * 0.22 + vec2(t * 0.20, t * 0.13)) * 0.6
       + wNoise(p * 0.55 - vec2(t * 0.24, -t * 0.17)) * 0.3
       + wNoise(p * 1.7 + vec2(-t * 0.31, t * 0.4)) * 0.1;
}
float waves(vec2 p) {
  if (dot(vFlow, vFlow) < 0.0001) return wavesAt(p);
  // Rivers: advect the pattern along the flow with two blended phases.
  float ph = fract(uTime * 0.22);
  float a = wavesAt(p * 1.6 - vFlow * ph * 7.0);
  float b = wavesAt(p * 1.6 - vFlow * fract(ph + 0.5) * 7.0 + 3.7);
  return mix(a, b, abs(1.0 - 2.0 * ph));
}
// Cell pattern used for the toon caustic lines.
float cells(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d = 1.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = vec2(wHash(i + g), wHash(i + g + 17.3));
    o = 0.5 + 0.5 * sin(uTime * 0.7 + 6.2831 * o);
    d = min(d, length(g + o - f));
  }
  return d;
}

void main() {
  vec2 uv = (vWorld.xz / uTerrainSize + 0.5) * (uTerrainRes - 1.0) / uTerrainRes + 0.5 / uTerrainRes;
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  float ground = texture2D(uHeightMap, clamp(uv, 0.0, 1.0)).r;
  float depth = mix(uOutsideDepth, vWorld.y - ground, inside);
  if (depth < -0.05) discard;
  depth = max(depth, 0.0);

  vec2 p = vWorld.xz;
  float e = 0.35;
  float h0 = waves(p);
  vec3 n = normalize(vec3(h0 - waves(p + vec2(e, 0.0)), 0.55, h0 - waves(p + vec2(0.0, e))));
  vec3 v = normalize(cameraPosition - vWorld);

  float deepness = smoothstep(0.0, 3.2, depth);
  vec3 col = mix(uShallow, uDeep, deepness);
  float alpha = mix(0.42, 1.0, smoothstep(0.0, 4.5, depth));

  // Sky reflection grows at grazing angles.
  float fres = pow(1.0 - max(dot(v, n), 0.0), 3.0);
  col = mix(col, uSkyColor, fres * 0.65);
  alpha = max(alpha, fres * 0.9);

  // Toon caustic lines drifting over the surface (stronger in the shallows).
  float c = cells(p * 0.55 + n.xz * 0.8);
  float lines = smoothstep(0.80, 0.93, c + (h0 - 0.5) * 0.12);
  col += lines * mix(0.16, 0.05, deepness);

  // Sun glitter: hard-edged sparkles.
  vec3 r = reflect(-uSunDir, n);
  float spec = pow(max(dot(r, v), 0.0), 180.0);
  col += uSunColor * step(0.35, spec) * 0.55;

  // Shore foam: a solid rim plus a pulsing band that drifts outwards.
  float fn = wNoise(p * 1.3 + uTime * 0.15);
  float rim = 1.0 - smoothstep(0.05, 0.26 + fn * 0.14, depth);
  float band = smoothstep(0.42, 0.5, fract(depth * 1.6 - uTime * 0.18 + fn * 0.35)) * (1.0 - smoothstep(0.3, 1.0, depth)) * step(0.55, fn + 0.25);
  float foam = clamp(max(rim, band * 0.7), 0.0, 1.0);
  col = mix(col, uFoam, foam);
  alpha = max(alpha, foam * 0.95);

  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export const WATER_PALETTE = { shallow: '#58c9c1', deep: '#1f6fa5', foam: '#ffffff' };

export function createWaterMaterial(groundUniforms, env, palette = {}) {
  const p = { ...WATER_PALETTE, ...palette };
  return new ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    transparent: true,
    depthWrite: false,
    fog: true,
    side: DoubleSide,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      uHeightMap: groundUniforms.uHeightMap,
      uTerrainSize: groundUniforms.uTerrainSize,
      uTerrainRes: groundUniforms.uTerrainRes,
      uTime: windUniforms.uTime,
      uOutsideDepth: { value: 30 },
      uShallow: { value: new Color(p.shallow) },
      uDeep: { value: new Color(p.deep) },
      uFoam: { value: new Color(p.foam) },
      uSkyColor: { value: new Color(env ? env.options.horizon : '#bfe3f6') },
      uSunDir: { value: env ? env.sunDir : new Vector3(0.5, 0.7, 0.3).normalize() },
      uSunColor: { value: new Color(env ? env.options.sun : '#fff3d6') },
    },
  });
}

/**
 * Flood-fill the terrain from a seed point up to `level`.
 * Returns a Uint8Array mask (1 = under water) or null when the seed is dry.
 */
export function floodFill(terrain, x, z, level) {
  const { res, cell, size, heights } = terrain;
  const i0 = Math.round((x + size / 2) / cell), j0 = Math.round((z + size / 2) / cell);
  if (i0 < 0 || j0 < 0 || i0 >= res || j0 >= res) return null;
  const start = j0 * res + i0;
  if (heights[start] >= level) return null;
  const mask = new Uint8Array(res * res);
  const stack = [start];
  mask[start] = 1;
  let count = 0, touchesEdge = false;
  while (stack.length) {
    const k = stack.pop();
    count++;
    const i = k % res, j = (k / res) | 0;
    if (i === 0 || j === 0 || i === res - 1 || j === res - 1) touchesEdge = true;
    if (i > 0 && !mask[k - 1] && heights[k - 1] < level) { mask[k - 1] = 1; stack.push(k - 1); }
    if (i < res - 1 && !mask[k + 1] && heights[k + 1] < level) { mask[k + 1] = 1; stack.push(k + 1); }
    if (j > 0 && !mask[k - res] && heights[k - res] < level) { mask[k - res] = 1; stack.push(k - res); }
    if (j < res - 1 && !mask[k + res] && heights[k + res] < level) { mask[k + res] = 1; stack.push(k + res); }
  }
  return { mask, cells: count, area: count * cell * cell, touchesEdge };
}

/** Flat mesh covering the flooded cells (plus a one-cell skirt under the shore). */
export function waterGeometry(terrain, mask, level) {
  const { res, cell, size } = terrain;
  const half = size / 2;
  const ids = new Int32Array(res * res).fill(-1);
  const pos = [];
  const index = [];
  const vert = (i, j) => {
    const k = j * res + i;
    if (ids[k] < 0) { ids[k] = pos.length / 3; pos.push(-half + i * cell, level, -half + j * cell); }
    return ids[k];
  };
  const wet = (i, j) => i >= 0 && j >= 0 && i < res && j < res && mask[j * res + i] === 1;
  for (let j = 0; j < res - 1; j++) {
    for (let i = 0; i < res - 1; i++) {
      // Keep the quad if any corner (or neighbour of a corner) is wet.
      let keep = false;
      for (let dj = -1; dj <= 2 && !keep; dj++) for (let di = -1; di <= 2 && !keep; di++) keep = wet(i + di, j + dj);
      if (!keep) continue;
      const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
      index.push(a, c, d, a, d, b);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(new BufferAttribute(new Uint32Array(index), 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/** One big quad for the sea, reaching far past the terrain edge. */
export function seaGeometry(terrain, level, extent = 12) {
  const s = terrain.size * extent * 0.5;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-s, level, -s, s, level, -s, -s, level, s, s, level, s]), 3));
  g.setIndex([0, 2, 3, 0, 3, 1]);
  g.computeBoundingSphere();
  return g;
}

export function createWaterMesh(geometry, material) {
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 5;
  mesh.frustumCulled = true;
  return mesh;
}

/**
 * Ribbon mesh for a river: `samples` is [{ x, z, y, nx, nz, half, dx, dz }] along
 * the centre line (n = unit normal to the flow, d = flow direction, half = half width).
 */
export function riverGeometry(samples, speed = 1) {
  const pos = [], flow = [], index = [];
  samples.forEach((s, i) => {
    pos.push(s.x - s.nx * s.half, s.y, s.z - s.nz * s.half, s.x + s.nx * s.half, s.y, s.z + s.nz * s.half);
    flow.push(s.dx * speed, s.dz * speed, s.dx * speed, s.dz * speed);
    if (i > 0) {
      const a = (i - 1) * 2, b = a + 1, c = a + 2, d = a + 3;
      index.push(a, c, b, b, c, d);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aFlow', new BufferAttribute(new Float32Array(flow), 2));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}
