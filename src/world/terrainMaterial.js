// Terrain shading: procedural ground colours blended from painted layers,
// slope and height, lit with the shared lighting model (src/render/lighting.js).
import {
  ClampToEdgeWrapping, Color, DataTexture, FloatType, LinearFilter, MeshToonMaterial, RGBAFormat, RedFormat,
  UnsignedByteType, Vector2,
} from 'three';
import { applyLighting } from '../render/lighting.js';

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
  forestFloor: '#6f937e', // multiplier for the ground under trees (white = no forest floor shade)
};

/** Uniforms shared by the terrain, the grass blades and anything that must match the ground. */
export function createGroundUniforms(palette = {}) {
  const p = { ...DEFAULT_PALETTE, ...palette };
  return {
    uGrassA: { value: new Color(p.grassA) },
    uGrassB: { value: new Color(p.grassB) },
    uGrassDry: { value: new Color(p.grassDry) },
    uGrassTip: { value: new Color('#c5e07a') }, // set from the grass options (WorldMap)
    uTipBlend: { value: 0.4 },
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
    uRockStyle: { value: new Vector2(0.6, 0.6) }, // strata, blocks (0..1)
    uCanopy: { value: blankCanopy() },
    uForestFloor: { value: new Color(p.forestFloor) },
    uCanopyParams: { value: new Vector2(1 / 512, 1) },
  };
}

/** GLSL shared with the grass shader so blades match the ground they grow from. */
export const GROUND_GLSL = /* glsl */ `
uniform vec3 uGrassA, uGrassB, uGrassDry, uGrassTip;
uniform float uTipBlend;
uniform sampler2D uCanopy;     // tree cover over the ground (R), see createCanopyTexture
uniform vec3 uForestFloor;     // colour multiplier under closed canopy
uniform vec2 uCanopyParams;    // x: 1 / terrain size, y: strength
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
  // Under trees the ground is darker and cooler: forests read as masses, not as dots on a lawn.
  float canopy = texture2D(uCanopy, xz * uCanopyParams.x + 0.5).r;
  c *= mix(vec3(1.0), uForestFloor, smoothstep(0.08, 0.75, canopy) * uCanopyParams.y);
  return c;
}
/** The lawn as the terrain paints it (grass colour + mottling + painterly strokes). Grass blades
 *  blend into exactly this colour at distance, so there is no boundary. */
vec3 omLawnColor(vec2 xz) {
  vec3 c = omGrassColor(xz);
  c = mix(c, uGrassTip, uTipBlend * 0.42);  // the average colour of the blades growing on it
  c *= 0.94 + 0.12 * omNoise(xz * 0.35);
  float stroke = omNoise(vec2(xz.x * 0.9 + xz.y * 0.35, xz.y * 0.9 - xz.x * 0.35) * vec2(1.0, 3.2));
  c *= 0.965 + 0.07 * stroke;
  return c;
}
`;

const TERRAIN_PARS = /* glsl */ `
${GROUND_GLSL}
uniform vec3 uDirt, uDirtDark, uSand, uRockA, uRockB, uSnow;
uniform sampler2D uSplat;
uniform float uRockSlope, uSnowLine;
uniform vec2 uRockStyle;
varying vec3 vOmPos;
varying vec3 vOmNormal;
varying vec2 vOmUv;
float omEdge(float w, float n, float soft) { return smoothstep(0.5 - soft, 0.5 + soft, w + (n - 0.5) * 0.5); }
// Cell pattern: x = distance to the nearest cell border (0 on cracks), y = random value per cell.
vec2 omCells(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float f1 = 8.0, f2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = vec2(omHash(i + g), omHash(i + g + 19.19));
    float d = length(g + o - f);
    if (d < f1) { f2 = f1; f1 = d; id = omHash(i + g + 7.7); } else if (d < f2) { f2 = d; }
  }
  return vec2(f2 - f1, id);
}
`;

const TERRAIN_COLOR = /* glsl */ `
{
  vec4 splat = texture2D(uSplat, vOmUv);
  vec3 wp = vOmPos;
  vec3 wn = normalize(vOmNormal);
  float fine = omNoise(wp.xz * 0.9);
  float mid = omFbm(wp.xz * 0.12);

  vec3 col = omLawnColor(wp.xz);

  // Dirt: two tones plus scattered pebbly specks.
  vec3 dirt = mix(uDirtDark, uDirt, smoothstep(0.3, 0.7, mid));
  vec2 peb = omCells(wp.xz * 2.3);
  dirt *= 1.0 - 0.14 * step(0.82, peb.y) * smoothstep(0.0, 0.12, peb.x);
  dirt *= 0.95 + 0.1 * omNoise(wp.xz * 3.1);
  // Patchy boundary: blotches a few metres across, a little fine breakup on their rims.
  float patchN = omFbm(wp.xz * 0.23 + 17.0) * 0.8 + fine * 0.2;
  col = mix(col, dirt, omEdge(splat.r, patchN, 0.1));
  col = mix(col, uSand * (0.95 + 0.1 * mid), omEdge(splat.g, fine, 0.15));

  // Rock: painted, or wherever the ground is steep.
  float slope = 1.0 - wn.y;
  float rockW = smoothstep(uRockSlope - 0.035, uRockSlope + 0.035, slope + (mid - 0.5) * 0.1 + (fine - 0.5) * 0.04);
  rockW = max(rockW, omEdge(splat.b, fine, 0.1));
  // Painterly rock: soft blotches in three tones, fracture streaks running down the face,
  // faint strata with ledge lines, chiselled blocks. uRockStyle = (strata, blocks) strengths.
  float warp = omNoise(wp.xz * 0.045) * 5.0 + omNoise(wp.xz * 0.3) * 0.5;
  float bandPos = wp.y * 0.16 + warp * 0.22 + omNoise(wp.xz * 0.02 + 9.0) * 1.5;
  float band = fract(bandPos);
  float layer = floor(bandPos) * 3.1;
  float thick = 0.3 + 0.4 * omHash(vec2(layer, 3.3));  // every bed has its own thickness
  float strata = smoothstep(thick - 0.04, thick + 0.04, band) - smoothstep(0.9, 0.98, band);
  // Projected along the cliff face; blend the two projections to hide the seam.
  float wz = smoothstep(0.3, 0.7, abs(wn.z) / (abs(wn.x) + abs(wn.z) + 1e-4));
  vec2 bx = omCells(wp.zy * vec2(0.24, 0.5) + layer);
  vec2 bz = omCells(wp.xy * vec2(0.24, 0.5) + layer + 40.0);
  float tone = mix(bx.y, bz.y, wz);
  float crack = mix(1.0 - smoothstep(0.0, 0.06, bx.x), 1.0 - smoothstep(0.0, 0.06, bz.x), wz);
  float steep = smoothstep(0.12, 0.3, slope);
  float blot = mix(omFbm(wp.zy * vec2(0.05, 0.035) + 3.0), omFbm(wp.xy * vec2(0.05, 0.035) + 17.0), wz);
  float streak = mix(omNoise(wp.zy * vec2(0.55, 0.07) + 5.0), omNoise(wp.xy * vec2(0.55, 0.07) + 23.0), wz);
  float tone3 = 0.5 * smoothstep(0.36, 0.44, blot) + 0.5 * smoothstep(0.54, 0.62, blot);
  vec3 rock = mix(uRockB, uRockA, 0.3 + 0.7 * mix(tone3, strata, 0.45 * uRockStyle.x));
  rock *= 1.0 - 0.13 * steep * smoothstep(0.55, 0.3, streak);                       // darker fracture streaks
  rock *= 1.0 + uRockStyle.y * (0.14 * (tone - 0.5) - 0.2 * crack * steep);         // blocks
  rock *= 1.0 - 0.2 * uRockStyle.x * steep * (1.0 - smoothstep(0.0, 0.05, abs(band - thick)));  // ledge shadow lines
  rock = mix(rock, uRockA * 1.1, smoothstep(0.4, 0.08, slope) * 0.55);  // sun-bleached tops
  col = mix(col, rock, rockW);

  // Snow: painted or above the snow line, but it slides off very steep faces.
  float snowAuto = smoothstep(uSnowLine - 5.0, uSnowLine + 8.0, wp.y + (mid - 0.5) * 14.0);
  float snowW = max(omEdge(splat.a, fine, 0.1), snowAuto) * smoothstep(0.62, 0.38, slope);
  col = mix(col, uSnow, snowW);

  diffuseColor.rgb = col;
}
`;

/** Lit material for the terrain mesh. `uniforms` come from createGroundUniforms(). */
export function createTerrainMaterial(uniforms) {
  const mat = new MeshToonMaterial({ color: 0xffffff });
  return applyLighting(mat, {
    key: 'om-terrain',
    uniforms,
    lit: { bands: 2, softness: 0.2, mid: 0.66, noise: 0.05, rim: 0.15, detail: 'none', shadowTint: 0.4 },
    vertex: [
      ['#include <common>', '#include <common>\nvarying vec3 vOmPos;\nvarying vec3 vOmNormal;\nvarying vec2 vOmUv;'],
      ['#include <begin_vertex>', '#include <begin_vertex>\nvOmPos = position;\nvOmNormal = normal;\nvOmUv = uv;'],
    ],
    fragment: [
      ['#include <common>', `#include <common>\n${TERRAIN_PARS}`],
      ['#include <color_fragment>', TERRAIN_COLOR],
    ],
  });
}

let _blank = null;
function blankCanopy() {
  if (!_blank) {
    _blank = new DataTexture(new Uint8Array([0]), 1, 1, RedFormat, UnsignedByteType);
    _blank.needsUpdate = true;
  }
  return _blank;
}

/**
 * R8 texture of tree cover: every instance with a footprint (metres) leaves a soft disc.
 *   createCanopyTexture(terrain, instances, footprintOf(inst) -> radius | 0, res = 512)
 */
export function createCanopyTexture(terrain, instances, footprintOf, res = 512) {
  const cover = new Float32Array(res * res);
  const cell = terrain.size / res, half = terrain.size / 2;
  let any = false;
  for (const inst of instances) {
    const radius = footprintOf(inst);
    if (!(radius > 0)) continue;
    any = true;
    // The shade reaches a little past the crown.
    const R = radius * 1.35;
    const cx = (inst.x + half) / cell - 0.5, cz = (inst.z + half) / cell - 0.5, rc = R / cell;
    const i0 = Math.max(0, Math.floor(cx - rc)), i1 = Math.min(res - 1, Math.ceil(cx + rc));
    const j0 = Math.max(0, Math.floor(cz - rc)), j1 = Math.min(res - 1, Math.ceil(cz + rc));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(i - cx, j - cz) / Math.max(rc, 0.75);
        if (d >= 1) continue;
        const w = 1 - d * d;
        const k = j * res + i;
        // Overlapping crowns add up towards full shade.
        cover[k] = 1 - (1 - cover[k]) * (1 - w * 0.85);
      }
    }
  }
  if (!any) return blankCanopy();
  const data = new Uint8Array(res * res);
  for (let k = 0; k < data.length; k++) data[k] = Math.round(cover[k] * 255);
  const tex = new DataTexture(data, res, res, RedFormat, UnsignedByteType);
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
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
