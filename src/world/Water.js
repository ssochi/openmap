// Stylised water: lakes and ponds (flood-filled to a level), rivers and an optional sea.
//
// Shading runs on the shared scene contract (render/scene.js): sun / ambient light, cloud
// shadows (omCloudShadow) and atmosphere (omFog) come from sceneUniforms, and the reflection
// shows the same sky as the dome (omSkyReflect from render/sky.js), clouds included.
//
// Baked once (waterBake.js): the ripple pattern (normals, foam breakup) and the distance to the shore.
// The reflection also marches a few steps over the terrain's height map: banks, cliffs and woods put dark
// bands on the water below them, which is what makes a lake sit in its landscape.
//
// OM_MOBILE: fewer reflection steps, no caustics, one ripple phase on rivers. Under OM_GRADE_FOLD the
// material grades itself (omGrade / omDither).
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial, Vector2 } from 'three';
import { SCENE_GLSL, sceneUniforms } from '../render/scene.js';
import { SKY_GLSL, skyUniforms } from '../render/sky.js';
import { defineBlock, shaderKey } from '../render/tier.js';
import { hazeRadius } from './Backdrop.js';
import { RIPPLE_SLOPE, SHORE_RANGE, openWaterTexture, rippleTexture, shoreTexture } from './waterBake.js';

const WATER_COMMON = /* glsl */ `
uniform sampler2D uHeightMap;
uniform float uTerrainSize, uTerrainRes, uOutsideDepth;
vec2 wTerrainUv(vec2 xz) { return (xz / uTerrainSize + 0.5) * (uTerrainRes - 1.0) / uTerrainRes + 0.5 / uTerrainRes; }
/** Water depth below a surface at height y (uOutsideDepth beyond the terrain). */
float wDepth(vec2 xz, float y) {
  vec2 uv = wTerrainUv(xz);
  // Beyond the map the sea floor drops from the border's own depth to uOutsideDepth, so the sea shows no
  // square; land that reaches the border sinks below the water over the outer 6% of the terrain.
  float edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float depth = y - texture(uHeightMap, clamp(uv, 0.0, 1.0)).r;
  depth = mix(max(depth, 2.0), depth, smoothstep(0.0, 0.06, edge));
  return edge < 0.0 ? mix(uOutsideDepth, depth, exp(-length(max(abs(xz) - 0.5 * uTerrainSize, 0.0)) * 0.008)) : depth;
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
uniform sampler2D uRipples, uShoreMap, uCanopy;
uniform vec3 uShallow, uDeep, uFoam, uBank;
uniform vec2 uSeaHaze; // the open sea fades into the haze between these distances from the map centre
varying vec3 vWorld;
varying vec2 vFlow;
varying vec2 vRiver;

#ifdef OM_MOBILE
#define BANK_STEPS 4
#else
#define BANK_STEPS 7
#endif

const mat2 W_TURN = mat2(0.809, 0.588, -0.588, 0.809);

/** Slope (xy), height (z) and foam noise (w) of the ripples at p; still water. */
vec4 wRipples(vec2 p) {
  // Two copies of the pattern at different sizes, one turned, drifting roughly downwind.
  mat2 toWind = mat2(uWindDir.x, -uWindDir.y, uWindDir.y, uWindDir.x);
  vec2 q = toWind * p;
  vec4 a = texture(uRipples, q * (1.0 / 31.0) - vec2(uTime * 0.021, uTime * 0.004));
  vec4 b = texture(uRipples, (W_TURN * q) * (1.0 / 12.0) - vec2(uTime * 0.037, -uTime * 0.012));
  vec2 g = (a.xy - 0.5) * (2.0 * ${RIPPLE_SLOPE.toFixed(1)} * 0.55) + ((b.xy - 0.5) * W_TURN) * (2.0 * ${RIPPLE_SLOPE.toFixed(1)} * 0.45);
  return vec4(g * toWind, a.z * 0.6 + b.z * 0.4, a.w * 0.55 + b.w * 0.45);
}
/** The same for running water: the pattern is carried downstream (two blended phases hide the reset). */
vec4 wRunning(vec2 p) {
  float ph = fract(uTime * 0.25);
  vec2 adv = vFlow * 4.0;
  vec4 a = texture(uRipples, (p - adv * ph) * (1.0 / 9.0));
#ifndef OM_MOBILE
  vec4 b = texture(uRipples, (p - adv * fract(ph + 0.5)) * (1.0 / 9.0) + 0.37);
  a = mix(a, b, abs(1.0 - 2.0 * ph));
#else
  a = mix(a, texture(uRipples, (p - adv * fract(ph + 0.5)) * (1.0 / 9.0) + 0.37), abs(1.0 - 2.0 * ph));
#endif
  return vec4((a.xy - 0.5) * (2.0 * ${RIPPLE_SLOPE.toFixed(1)} * 1.1), a.zw);
}

/** How much of the reflected ray (from p, unit direction r) runs into terrain or trees: 0 = open sky. */
float wBank(vec3 p, vec3 r) {
  float hit = 0.0;
#ifdef OM_MOBILE
  float s = 5.0;
#else
  float s = 2.5;
#endif
  for (int i = 0; i < BANK_STEPS; i++) {
    vec2 xz = p.xz + r.xz * s;
    float ground = textureLod(uHeightMap, wTerrainUv(xz), 0.0).r + textureLod(uCanopy, xz / uTerrainSize + 0.5, 0.0).r * 7.0;
    float over = ground - (p.y + r.y * s);
    hit = max(hit, smoothstep(0.0, 0.6 + s * 0.05, over) * (1.0 - 0.03 * float(i)));
#ifdef OM_MOBILE
    s *= 3.3;
#else
    s *= 2.05;
#endif
  }
  // The height map repeats its border outside the map.
  vec2 e = abs(p.xz) / uTerrainSize;
  return hit * (1.0 - smoothstep(0.47, 0.5, max(e.x, e.y)));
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

  // Normal: the mipmaps calm the ripples with distance; a gentle lake swell keeps its calm patches.
  vec4 rp = river ? wRunning(p) : wRipples(p);
  float calm = 0.55 + 0.45 * smoothstep(0.35, 0.65, rp.w);
  vec3 n = normalize(vec3(-rp.xy * (river ? 0.05 : 0.055 * calm), 1.0)).xzy;
  float ndv = max(dot(n, v), 0.0);
  float cs = omCloudShadow(vWorld);
  float sunUp = smoothstep(-0.05, 0.12, uSunDir.y);

  // Body: clear turquoise over the shallows, falling off quickly to a dark, saturated deep.
  float dW = max(depth + (n.x + n.z) * 0.8 * min(depth, 1.0), 0.0);
  float clear = exp(-dW * 0.55);
  vec3 body = mix(uDeep * mix(0.34, 0.72, exp(-dW * 0.16)), uShallow, clear);
  body *= uAmbientSky * 0.45 + uSunColor * (max(uSunDir.y, 0.0) * 0.3 * cs);
#ifndef OM_MOBILE
  // Light through the crests when looking along the waves.
  body += uShallow * uSunColor * (0.05 * smoothstep(0.55, 0.85, rp.z) * (1.0 - ndv) * cs * sunUp);
  // Toon caustic lines on the bottom, only where it is shallow and sunlit.
  float net = abs(texture(uRipples, p * 0.21 + n.xz * 0.3 + uTime * 0.011).z - texture(uRipples, p.yx * 0.17 - uTime * 0.013).z);
  body += uShallow * uSunColor * ((1.0 - smoothstep(0.0, 0.05, net)) * clear * smoothstep(0.05, 0.4, depth) * (1.0 - smoothstep(12.0, 45.0, dist)) * 0.12 * cs * sunUp);
#endif

  // Reflection: the sky, blocked by the banks and woods behind the water.
  vec3 r = reflect(-v, n);
  r.y = abs(r.y) + 0.015;
  r = normalize(r);
  // Banks: the mirror ray of a nearly flat surface, so the dark band holds together; ripples only fray it.
  float bank = wBank(vWorld, normalize(vec3(n.x * 0.5 - v.x, abs(v.y) * 0.9 + 0.01 + (rp.z - 0.5) * 0.09, n.z * 0.5 - v.z)));
  vec3 sky = omSkyReflect(r, vWorld);
  vec3 land = uBank * (uAmbientSky * 0.36 + uSunColor * (0.14 * cs * max(uSunDir.y, 0.1)));
  vec3 refl = mix(sky, land, bank * 0.96);
  // Stronger than Schlick: the far half of a lake is a mirror, the water at one's feet is clear. Water in
  // the shade of its banks also gets less skylight.
  float g1 = 1.0 - ndv, g2 = g1 * g1;
  float fres = min(0.05 + g2 * mix(g1, g2, 0.45), 0.94);
  vec3 col = mix(body * (1.0 - 0.6 * bank), refl, fres);
  float alpha = max(mix(0.42, 1.0, 1.0 - exp(-depth * 0.9)), fres);

  // Sun glitter: hard toon sparkles inside a soft path towards the sun. The pattern scale follows the
  // distance, so sparkles stay a few pixels wide.
  vec3 h = normalize(uSunDir + v);
  float path = pow(max(dot(n, h), 0.0), 220.0);
  float wide = pow(max(h.y, 0.0), 60.0);
  float near = 1.0 - smoothstep(25.0, 90.0, dist);
  float grain = textureLod(uRipples, p * (0.31 / exp2(floor(log2(max(dist, 12.0) * 0.083)))) - uTime * 0.03, 0.5).w;
  float glint = smoothstep(0.55, 0.63, (path * 0.75 + wide * mix(1.05, 0.35, near)) * (0.05 + 1.15 * grain)) * (1.0 - bank);
  col += uSunColor * ((glint * 0.6 + wide * 0.07) * cs * sunUp);
  alpha = max(alpha, glint);

  // Foam. Lakes and seas: a soft rim at the waterline and lines rolling in from a few metres out, all
  // measured on the baked distance to the shore.
  float foam;
  if (river) {
    vec3 gn = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    float steep = smoothstep(0.12, 0.45, 1.0 - abs(gn.y)); // falls and rapids run white
    float speed = length(vFlow);
    vec2 q = vec2(vRiver.x * 0.05 - uTime * speed * 0.11, vRiver.y * 0.35);
    float streak = texture(uRipples, q).w * 0.6 + texture(uRipples, q * vec2(2.3, 1.7) + 0.4).w * 0.4;
    float bankside = smoothstep(0.35, 1.0, abs(vRiver.y));
    // Falling water: pale blue sheets under long white strands.
    float strand = texture(uRipples, vec2(vRiver.x * 0.03 - uTime * speed * 0.09, vRiver.y * 0.85 + 0.2)).w;
    col = mix(col, uFoam * vec3(0.5, 0.74, 0.86) * (uAmbientSky * 0.5 + uSunColor * (max(uSunDir.y, 0.0) * 0.3 * cs)), steep * 0.75);
    alpha = max(alpha, steep * 0.9);
    foam = smoothstep(0.62, 0.68, mix(streak + bankside * 0.1, strand + bankside * 0.14 + 0.1, steep)) * (0.55 + 0.35 * steep);
    foam = max(foam, 1.0 - smoothstep(0.02, 0.05 + 0.08 * rp.w, depth));
  } else {
    float shore = texture(uShoreMap, wTerrainUv(p)).r * ${SHORE_RANGE.toFixed(1)};
    float wob = rp.w - 0.5;
    float rim = 1.0 - smoothstep(0.12, 0.3, shore - 0.32 - wob * 1.5);
    float phase = shore * 0.34 + uTime * 0.11 + wob * 0.9;
    float line = fract(phase);
    float fadeOut = 1.0 - smoothstep(1.2, 5.2, shore);
    // Each line is a crisp front with a lacy tail behind it; it thins out as it dies further from land.
    float front = smoothstep(0.7, 0.76, line) * (1.0 - smoothstep(0.8, 0.97, line + wob * 0.35));
    foam = max(rim, front * smoothstep(0.28, 0.5, rp.w + fadeOut * 0.28 - 0.1) * fadeOut * 0.85);
  }
  vec3 foamCol = uFoam * (uAmbientSky * 0.5 + uSunColor * (max(uSunDir.y, 0.0) * 0.32 + 0.06) * cs);
  col = mix(col, foamCol, foam * 0.94);
  alpha = max(alpha, foam * 0.95);

  // Atmosphere: the water fogs like everything else (and turns opaque in the haze). Beyond the map the sea
  // melts into the haze (from any camera height), so the far ranges never show a foot.
  float fogA = max(omFogAmount(vWorld, cameraPosition), 0.9 * smoothstep(uSeaHaze.x, uSeaHaze.y, length(p)));
  col = mix(col, omFogColor(-v), fogA);
  alpha = mix(alpha, 1.0, fogA);

  gl_FragColor = vec4(omGrade(col), alpha);
  #include <colorspace_fragment>
  gl_FragColor.rgb += omDither(gl_FragCoord.xy);
}`;

export const WATER_PALETTE = { shallow: '#58c9c1', deep: '#1f6fa5', foam: '#ffffff', bank: '#4c7542' };

/**
 * Water material for every water mesh of a map. `groundUniforms` provide the terrain height
 * texture (for depth); `env` is accepted for compatibility and no longer used (lighting comes
 * from sceneUniforms). palette: { shallow, deep, foam, bank (colour of the land's mirror image), waveHeight }.
 */
export function createWaterMaterial(groundUniforms, env, palette = {}) {
  const p = { ...WATER_PALETTE, ...palette };
  const material = new ShaderMaterial({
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
      uBank: { value: new Color(p.bank) },
      uRipples: { get value() { return rippleTexture(); } },
      uShoreMap: { value: openWaterTexture() }, // filled by createWaterMesh
      uCanopy: groundUniforms.uCanopy || { value: null },
    },
  });
  material.onBeforeCompile = (shader) => {
    const defines = defineBlock();
    shader.vertexShader = defines + shader.vertexShader;
    shader.fragmentShader = defines + shader.fragmentShader;
  };
  material.customProgramCacheKey = () => `om-water|${shaderKey()}`;
  return material;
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
  g.userData.water = { terrain, level, mask };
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
  if (terrain.heights) g.userData.water = { terrain, level, mask: null };
  return g;
}

/** Adds a water body to the material's shore map (rebaked when a frame next uploads it). */
function addShore(material, { terrain, level, mask }) {
  const shore = material.userData.shore || (material.userData.shore = { terrain, bodies: [] });
  shore.bodies.push({ level, mask });
  let texture = null;
  material.uniforms.uShoreMap = { get value() { return texture || (texture = shoreTexture(terrain, shore.bodies)); } };
}

export function createWaterMesh(geometry, material) {
  if (geometry.userData.water && material.uniforms?.uShoreMap) addShore(material, geometry.userData.water);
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
