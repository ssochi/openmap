// Terrain shading: procedural ground colours blended from painted layers,
// slope and height, lit with the shared toon ramp.
import {
  ClampToEdgeWrapping, Color, DataTexture, FloatType, LinearFilter, MeshToonMaterial, RGBAFormat, RedFormat,
  UnsignedByteType, Vector2,
} from 'three';
import { ramps } from '../render/materials.js';

export const DEFAULT_PALETTE = {
  grassA: '#7fb53c', // sunny meadow green
  grassB: '#5d9a35', // deeper green patches
  grassDry: '#a9bd4e', // yellowish dry patches
  dirt: '#9b7a50',
  dirtDark: '#7d6040',
  sand: '#dccb96',
  rockA: '#8b867a', // rock light
  rockB: '#68635a', // rock dark / strata
  snow: '#f3f7fb',
};

/** Uniforms shared by the terrain, the grass blades and anything that must match the ground. */
export function createGroundUniforms(palette = {}) {
  const p = { ...DEFAULT_PALETTE, ...palette };
  return {
    uGrassA: { value: new Color(p.grassA) },
    uGrassB: { value: new Color(p.grassB) },
    uGrassDry: { value: new Color(p.grassDry) },
    uDirt: { value: new Color(p.dirt) },
    uDirtDark: { value: new Color(p.dirtDark) },
    uSand: { value: new Color(p.sand) },
    uRockA: { value: new Color(p.rockA) },
    uRockB: { value: new Color(p.rockB) },
    uSnow: { value: new Color(p.snow) },
    uSplat: { value: null },
    uHeightMap: { value: null },
    uTerrainSize: { value: 512 },
    uTerrainRes: { value: 513 },
    uRockSlope: { value: 0.21 }, // 1 - cos(slope)
    uSnowLine: { value: 1e6 },
  };
}

/** GLSL shared with the grass shader so blades match the ground they grow from. */
export const GROUND_GLSL = /* glsl */ `
uniform vec3 uGrassA, uGrassB, uGrassDry;
float omHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float omNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(omHash(i), omHash(i + vec2(1.0, 0.0)), f.x), mix(omHash(i + vec2(0.0, 1.0)), omHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float omFbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * omNoise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return s / 0.9375;
}
vec3 omGrassColor(vec2 xz) {
  float n1 = omFbm(xz * 0.035);
  float n2 = omFbm(xz * 0.011 + 31.0);
  vec3 c = mix(uGrassB, uGrassA, smoothstep(0.34, 0.62, n1));
  c = mix(c, uGrassDry, smoothstep(0.52, 0.72, n2) * 0.65);
  return c;
}
`;

const TERRAIN_PARS = /* glsl */ `
${GROUND_GLSL}
uniform vec3 uDirt, uDirtDark, uSand, uRockA, uRockB, uSnow;
uniform sampler2D uSplat;
uniform float uRockSlope, uSnowLine;
varying vec3 vOmPos;
varying vec3 vOmNormal;
varying vec2 vOmUv;
float omEdge(float w, float n, float soft) { return smoothstep(0.5 - soft, 0.5 + soft, w + (n - 0.5) * 0.5); }
`;

const TERRAIN_COLOR = /* glsl */ `
{
  vec4 splat = texture2D(uSplat, vOmUv);
  vec3 wp = vOmPos;
  vec3 wn = normalize(vOmNormal);
  float fine = omNoise(wp.xz * 0.9);
  float mid = omFbm(wp.xz * 0.12);

  vec3 col = omGrassColor(wp.xz);
  // Subtle mottling so large lawns are not flat colour.
  col *= 0.94 + 0.12 * omNoise(wp.xz * 0.35);

  vec3 dirt = mix(uDirtDark, uDirt, smoothstep(0.3, 0.7, mid));
  col = mix(col, dirt, omEdge(splat.r, fine, 0.12));
  col = mix(col, uSand * (0.95 + 0.1 * mid), omEdge(splat.g, fine, 0.15));

  // Rock: painted, or wherever the ground is steep.
  float slope = 1.0 - wn.y;
  float rockW = smoothstep(uRockSlope - 0.035, uRockSlope + 0.035, slope + (mid - 0.5) * 0.1 + (fine - 0.5) * 0.04);
  rockW = max(rockW, omEdge(splat.b, fine, 0.1));
  float strata = omNoise(vec2(wp.y * 0.55 + omNoise(wp.xz * 0.05) * 6.0, 3.7));
  float cracks = smoothstep(0.55, 0.75, omFbm(vec2(wp.x + wp.z, wp.y * 2.5) * 0.16));
  vec3 rock = mix(uRockB, uRockA, smoothstep(0.3, 0.6, strata));
  rock = mix(rock, uRockB * 0.82, cracks * 0.5);
  rock = mix(rock, uRockA * 1.08, smoothstep(0.35, 0.05, slope) * 0.5);
  col = mix(col, rock, rockW);

  // Snow: painted or above the snow line, but it slides off very steep faces.
  float snowAuto = smoothstep(uSnowLine - 5.0, uSnowLine + 8.0, wp.y + (mid - 0.5) * 14.0);
  float snowW = max(omEdge(splat.a, fine, 0.1), snowAuto) * smoothstep(0.62, 0.38, slope);
  col = mix(col, uSnow, snowW);

  diffuseColor.rgb = col;
}
`;

/** Toon material for the terrain mesh. `uniforms` come from createGroundUniforms(). */
export function createTerrainMaterial(uniforms) {
  const mat = new MeshToonMaterial({ color: 0xffffff, gradientMap: ramps().soft });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOmPos;\nvarying vec3 vOmNormal;\nvarying vec2 vOmUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOmPos = position;\nvOmNormal = normal;\nvOmUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${TERRAIN_PARS}`)
      .replace('#include <color_fragment>', TERRAIN_COLOR);
  };
  mat.customProgramCacheKey = () => 'om-terrain';
  return mat;
}

/** RGBA8 texture of the painted layers: R dirt, G sand, B rock, A snow. */
export function createSplatTexture(terrain) {
  const { res, layers } = terrain;
  const data = new Uint8Array(res * res * 4);
  for (let k = 0; k < res * res; k++) {
    data[k * 4] = layers.dirt[k] * 255;
    data[k * 4 + 1] = layers.sand[k] * 255;
    data[k * 4 + 2] = layers.rock[k] * 255;
    data[k * 4 + 3] = layers.snow[k] * 255;
  }
  const tex = new DataTexture(data, res, res, RGBAFormat, UnsignedByteType);
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** R32F texture of terrain heights (for water depth, etc.). */
export function createHeightTexture(terrain) {
  const tex = new DataTexture(terrain.heights, terrain.res, terrain.res, RedFormat, FloatType);
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export { Vector2 };
