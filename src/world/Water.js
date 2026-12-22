// Stylised water: lakes and ponds (flood-filled to a level), rivers and an optional sea.
//
// Shading runs on the shared scene contract (render/scene.js): sun / ambient light, cloud
// shadows (omCloudShadow) and atmosphere (omFog) come from sceneUniforms, and the reflection
// shows the same sky as the dome (omSkyReflect from render/sky.js), clouds included.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial, Vector2 } from 'three';
import { SCENE_GLSL, sceneUniforms } from '../render/scene.js';
import { SKY_GLSL, skyUniforms } from '../render/sky.js';
import { hazeRadius } from './Backdrop.js';

const WATER_COMMON = /* glsl */ `
uniform sampler2D uHeightMap;
uniform float uTerrainSize, uTerrainRes, uOutsideDepth;
vec2 wTerrainUv(vec2 xz) { return (xz / uTerrainSize + 0.5) * (uTerrainRes - 1.0) / uTerrainRes + 0.5 / uTerrainRes; }
/** Water depth below a surface at height y (uOutsideDepth beyond the terrain). */
float wDepth(vec2 xz, float y) {
  vec2 uv = wTerrainUv(xz);
  // Blend towards uOutsideDepth over the outer 6% of the terrain so the sea has no seam there.
  float edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float inside = smoothstep(0.0, 0.06, edge);
  float ground = texture(uHeightMap, clamp(uv, 0.0, 1.0)).r;
  return mix(uOutsideDepth, y - ground, inside);
}
`;

const WATER_VERT = /* glsl */ `
${SCENE_GLSL}
${WATER_COMMON}
uniform float uWaveHeight;
attribute vec2 aFlow;
attribute vec2 aRiver;
varying vec3 vWorld;
varying vec2 vFlow;
varying vec2 vRiver;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  // Gentle swell on still water; it dies out in the shallows so the shoreline never moves.
  if (dot(aFlow, aFlow) < 1e-4) {
    float depth = wDepth(wp.xz, wp.y);
    float t = uTime;
    float s = sin(dot(wp.xz, vec2(0.071, 0.043)) + t * 0.9) * 0.5
            + sin(dot(wp.xz, vec2(-0.037, 0.089)) + t * 0.7) * 0.32
            + sin(dot(wp.xz, vec2(0.13, -0.09)) + t * 1.4) * 0.18;
    wp.y += s * uWaveHeight * smoothstep(0.4, 3.0, depth);
  }
  vWorld = wp.xyz;
  vFlow = aFlow;
  vRiver = aRiver;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const WATER_FRAG = /* glsl */ `
${SCENE_GLSL}
${SKY_GLSL}
${WATER_COMMON}
uniform vec3 uShallow, uDeep, uFoam;
uniform vec2 uSeaHaze; // the open sea fades into the haze between these distances from the map centre
varying vec3 vWorld;
varying vec2 vFlow;
varying vec2 vRiver;

float wHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Ripple field (height, ~0..1): domain-warped wavelets travelling roughly downwind.
float wRipples(vec2 p) {
  float t = uTime;
  float warp = wNoise(p * 0.06 + t * 0.03) * 3.0 + wNoise(p * 0.19 - t * 0.05) * 1.2;
  float h = 0.5;
  h += 0.2 * sin(dot(p, vec2(0.52, 0.26)) + t * 1.25 + warp);
  h += 0.15 * sin(dot(p, vec2(-0.21, 0.58)) + t * 1.0 + warp * 0.7);
  h += 0.1 * sin(dot(p, vec2(0.95, -0.48)) + t * 1.9 + warp * 1.3);
  h += 0.06 * sin(dot(p, vec2(1.3, 1.1)) + t * 2.4 + warp * 1.7);
  return h;
}
float wHeight(vec2 p) {
  if (dot(vFlow, vFlow) < 1e-4) return wRipples(p);
  // Rivers: advect the pattern downstream with two blended phases.
  float ph = fract(uTime * 0.2);
  vec2 adv = vFlow * 6.0;
  float a = wRipples(p * 1.7 - adv * ph);
  float b = wRipples(p * 1.7 - adv * fract(ph + 0.5) + 3.7);
  return mix(a, b, abs(1.0 - 2.0 * ph));
}
// Cell pattern for the toon caustic lines on the bottom of the shallows.
float wCells(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d = 1.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = vec2(wHash(i + g), wHash(i + g + 17.3));
    o = 0.5 + 0.45 * sin(uTime * 0.6 + 6.2831 * o);
    d = min(d, length(g + o - f));
  }
  return d;
}

void main() {
  vec2 p = vWorld.xz;
  float depth0 = wDepth(p, vWorld.y);
  if (depth0 < -0.05) discard;
  float depth = max(depth0, 0.0);
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 v = toCam / dist;
  bool river = dot(vFlow, vFlow) > 1e-4;

  // Normal: ripples fade with distance (no shimmering far away, the sea goes glassy).
  float e = 0.3;
  float h0 = wHeight(p);
  float str = mix(0.8, 0.12, smoothstep(20.0, 220.0, dist)) * (river ? 1.3 : 1.0);
  vec3 n = normalize(vec3((h0 - wHeight(p + vec2(e, 0.0))) * str, 0.5, (h0 - wHeight(p + vec2(0.0, e))) * str));
  float ndv = max(dot(n, v), 0.0);
  float cs = omCloudShadow(vWorld);
  float sunUp = smoothstep(-0.05, 0.12, uSunDir.y);

  // Body colour: depth seen through a wobbling surface (fake refraction).
  float dW = max(wDepth(p + n.xz * 0.5, vWorld.y), 0.0);
  float deepness = smoothstep(0.0, 3.0, dW);
  vec3 body = mix(uShallow, uDeep, deepness);
  body *= mix(1.0, 0.75, smoothstep(2.5, 7.0, dW));
  // Light the body: ambient sky plus sunlight (dimmed under cloud shadows).
  vec3 light = uAmbientSky * 0.5 + uSunColor * (max(uSunDir.y, 0.0) * 0.3 * cs);
  body *= light;
  // Toon caustic lines on the bottom, only where it is shallow and sunlit.
  float c = wCells(p * 0.5 + n.xz * 1.2);
  float lines = smoothstep(0.78, 0.9, c) * (1.0 - smoothstep(0.4, 2.6, dW)) * smoothstep(60.0, 20.0, dist);
  body += uSunColor * lines * 0.07 * cs * sunUp;

  // Reflection of the sky (gradient, sun glow, clouds) with Schlick fresnel.
  vec3 r = reflect(-v, n);
  r.y = abs(r.y) + 0.02;
  r = normalize(r);
  vec3 sky = omSkyReflect(r, vWorld);
  float fres = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
  fres = mix(fres, 1.0, smoothstep(150.0, 900.0, dist) * 0.5 * (1.0 - ndv));
  float refl = clamp(fres * 0.9 + 0.05, 0.0, 1.0);
  vec3 col = mix(body, sky, refl);
  float alpha = mix(0.35, 1.0, smoothstep(0.0, 4.5, depth));
  alpha = max(alpha, refl);

  // Sun glitter: a soft path towards the sun broken into hard toon sparkles.
  vec3 rs = reflect(-uSunDir, n);
  float sp = max(dot(rs, v), 0.0);
  float path = pow(sp, 60.0);
  float sparkleN = wNoise(p * 2.2 + n.xz * 6.0 + uTime * 0.6) * wNoise(p * 0.9 - uTime * 0.3);
  float glints = smoothstep(0.22, 0.27, path * (0.4 + 2.2 * sparkleN));
  float core = smoothstep(0.55, 0.62, pow(sp, 600.0));
  col += uSunColor * (glints * 0.55 + core * 0.8 + path * 0.12) * cs * sunUp;
  alpha = max(alpha, glints);

  // Foam, measured in metres from the shore (depth / bottom slope), so gentle beaches and
  // steep banks get the same band: a solid rim plus lines rolling in, broken up by noise.
  float dx = wDepth(p + vec2(1.0, 0.0), vWorld.y) - depth0, dz = wDepth(p + vec2(0.0, 1.0), vWorld.y) - depth0;
  float shore = depth / max(length(vec2(dx, dz)), 0.06);
  float fn = wNoise(p * 0.9 + uTime * 0.1) * 0.6 + wNoise(p * 2.7 - uTime * 0.17) * 0.4;
  float rim = 1.0 - smoothstep(0.08, 0.25 + fn * 0.4, shore);
  rim = max(rim, 1.0 - smoothstep(0.006, 0.02, depth));
  float wave = fract(shore * 0.45 + uTime * 0.16 + fn * 0.25);
  float band = smoothstep(0.8, 0.86, wave) * (1.0 - smoothstep(0.88, 0.96, wave));
  band *= (1.0 - smoothstep(1.0, 4.5, shore)) * smoothstep(0.42, 0.55, fn);
  float foam = max(rim, band * 0.9);
  if (river) {
    // Streaks drifting downstream.
    float speed = length(vFlow);
    vec2 q = vec2(vRiver.x * 0.08 - uTime * speed * 0.32, vRiver.y * 8.0);
    float st = wNoise(q + vec2(0.0, wNoise(q * 0.3) * 1.5)) * wNoise(q * vec2(0.5, 0.35) + 9.0);
    float streak = smoothstep(0.46, 0.54, st) * (0.6 + 0.4 * smoothstep(0.4, 1.0, abs(vRiver.y)));
    foam = max(foam, streak * 0.7);
  }
  float fw = fwidth(foam);
  foam = smoothstep(0.5 - fw - 0.04, 0.5 + fw + 0.04, foam);
  vec3 foamCol = uFoam * (uAmbientSky * 0.55 + uSunColor * max(uSunDir.y, 0.0) * 0.35 * cs);
  col = mix(col, foamCol, foam);
  alpha = max(alpha, foam * 0.95);

  // Atmosphere: the water fogs like everything else (and turns opaque in the haze).
  // Beyond the map the sea melts into the haze (from any camera height), so the far ranges never show a foot.
  float fogA = max(omFogAmount(vWorld, cameraPosition), 0.9 * smoothstep(uSeaHaze.x, uSeaHaze.y, length(p)));
  col = mix(col, omFogColor(-v), fogA);
  alpha = mix(alpha, 1.0, fogA);

  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}`;

export const WATER_PALETTE = { shallow: '#58c9c1', deep: '#1f6fa5', foam: '#ffffff' };

/**
 * Water material for every water mesh of a map. `groundUniforms` provide the terrain height
 * texture (for depth); `env` is accepted for compatibility and no longer used (lighting comes
 * from sceneUniforms). palette: { shallow, deep, foam, waveHeight }.
 */
export function createWaterMaterial(groundUniforms, env, palette = {}) {
  const p = { ...WATER_PALETTE, ...palette };
  return new ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    transparent: true,
    depthWrite: false,
    fog: false,
    side: DoubleSide,
    uniforms: {
      ...sceneUniforms,
      ...skyUniforms,
      uHeightMap: groundUniforms.uHeightMap,
      uTerrainSize: groundUniforms.uTerrainSize,
      uTerrainRes: groundUniforms.uTerrainRes,
      uSeaHaze: { value: new Vector2(...hazeRadius(groundUniforms.uTerrainSize.value)) },
      uOutsideDepth: { value: 30 },
      uWaveHeight: { value: p.waveHeight ?? 0.07 },
      uShallow: { value: new Color(p.shallow) },
      uDeep: { value: new Color(p.deep) },
      uFoam: { value: new Color(p.foam) },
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

/**
 * Sea surface reaching far past the terrain edge: a fine grid over the island (so the
 * vertex swell has something to move) that coarsens towards the horizon.
 */
export function seaGeometry(terrain, level, extent = 12) {
  const s = terrain.size * extent * 0.5;
  const inner = Math.min(terrain.size * 0.75, s);
  const step = Math.max(4, terrain.size / 128);
  const lines = [];
  for (let x = -inner; x <= inner + 1e-6; x += step) lines.push(x);
  const outer = [];
  for (let d = step * 2, x = inner + step * 2; x < s; d *= 1.6, x += d) outer.push(x);
  outer.push(s);
  const coords = [...outer.map((x) => -x).reverse(), ...lines, ...outer];
  const n = coords.length;
  const pos = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pos.set([coords[i], level, coords[j]], (j * n + i) * 3);
  const index = new Uint32Array((n - 1) * (n - 1) * 6);
  let k = 0;
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a0 = j * n + i, b0 = a0 + 1, c0 = a0 + n, d0 = c0 + 1;
      index.set([a0, c0, d0, a0, d0, b0], k);
      k += 6;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setIndex(new BufferAttribute(index, 1));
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
  const pos = [], flow = [], river = [], index = [];
  let along = 0;
  samples.forEach((s, i) => {
    if (i > 0) along += Math.hypot(s.x - samples[i - 1].x, s.z - samples[i - 1].z);
    river.push(along, -1, along, 1);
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
  g.setAttribute('aRiver', new BufferAttribute(new Float32Array(river), 2)); // metres downstream, -1..1 across
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}
