// Terrain shading: procedural ground colours blended from painted layers,
// slope and height, lit with the shared lighting model (src/render/lighting.js).
//
// Cost (P4): the four low-frequency fbm fields (lawn colour, dry patches, dirt tone / snow line, dirt edges)
// are baked once per terrain into an RGBA8 texture (terrainBake.js) and read with omGroundFields(xz); dirt,
// sand, rock and snow are evaluated only where their weight is above zero, and each rock projection only
// where it shows (lossless: the skipped work was multiplied by 0). The mobile shader tier (OM_MOBILE, see
// render/tier.js) has no dirt pebbles, one rock projection (the dominant axis) and no terminator wobble.
import {
  ClampToEdgeWrapping, Color, DataTexture, HalfFloatType, LinearFilter, MeshToonMaterial, RGBAFormat, RedFormat,
  UnsignedByteType, Vector2, Vector4,
} from 'three';
import { applyLighting } from '../render/lighting.js';
import { shaderDefines, shaderKey } from '../render/tier.js';
import {
  STRATA_WARP_RANGE, createGroundFieldsTexture, createRockFieldsTexture, groundFieldsParams, groundHashMode,
} from './terrainBake.js';

export const DEFAULT_PALETTE = {
  grassA: '#7fb53c', // sunny meadow green
  grassB: '#5d9a35', // deeper green patches
  grassDry: '#a9bd4e', // yellowish dry patches
  dirt: '#b09a6c',
  dirtDark: '#8f7a52',
  sand: '#dccb96',
  rockA: '#8b867a', // rock light
  rockB: '#68635a', // rock dark / strata
  snow: '#f3f7fb',
  forestFloor: '#6f937e', // multiplier for the ground under trees (white = no forest floor shade)
  straw: null, // ripe tall grass (default: from grassDry)
  lush: null, // grass in damp hollows and along water (default: from grassB)
  litter: '#8f6a42', // fallen leaves under trees
};

/** Uniforms shared by the terrain, the grass blades and anything that must match the ground. */
export function createGroundUniforms(palette = {}) {
  const p = { ...DEFAULT_PALETTE, ...palette };
  const straw = p.straw ? new Color(p.straw) : new Color(p.grassDry).lerp(new Color('#e0bd6c'), 0.62);
  const lush = p.lush ? new Color(p.lush) : new Color(p.grassB).multiply(new Color('#b4dcc4'));
  return {
    uGrassA: { value: new Color(p.grassA) },
    uGrassB: { value: new Color(p.grassB) },
    uGrassDry: { value: new Color(p.grassDry) },
    uGrassTip: { value: new Color('#c5e07a') }, // set from the grass options (WorldMap)
    uTipBlend: { value: 0.4 },
    uGrassStraw: { value: straw },
    uGrassLush: { value: lush },
    uLitter: { value: new Color(p.litter) },
    uSward: { value: evenSward() }, // height, tone, bare earth, litter (ecology.js createSwardTexture)
    uBloom: { value: noBloom() }, // flower drifts (ecology.js createBloomTexture)
    uSwardParams: { value: new Vector2(1 / 512, 0.5) }, // uv per metre, offset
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
    // Baked fbm fields (n1, n2, mid, patch; terrainBake.js), filled by ensureGroundFields / createTerrainMaterial.
    uGroundFields: { value: null },
    uGroundFieldsParams: { value: groundFieldsParams(512, 513) },
    uRockFields: { value: null }, // baked strata warp (terrain only)
  };
}

/**
 * The baked ground fields: omGroundFields(xz) -> vec4(n1, n2, mid, patch), each 0..1, at map-local xz.
 * Usable in the vertex and the fragment stage (one bilinear fetch). Needs the uniforms uGroundFields and
 * uGroundFieldsParams of createGroundUniforms (filled by ensureGroundFields).
 */
export const GROUND_FIELDS_GLSL = /* glsl */ `
#ifndef OM_GROUND_FIELDS_GLSL
#define OM_GROUND_FIELDS_GLSL
uniform sampler2D uGroundFields;   // RGBA8 n1, n2, mid, patch at the terrain's grid vertices
uniform vec4 uGroundFieldsParams;  // x: uv per metre, y: uv offset, z: terrain size, w: texels per side
vec4 omGroundFields(vec2 xz) { return texture(uGroundFields, xz * uGroundFieldsParams.x + uGroundFieldsParams.y); }
#endif
`;

/** GLSL shared with the grass shader so blades match the ground they grow from. */
export const GROUND_GLSL = /* glsl */ `
#ifndef OM_GROUND_GLSL
#define OM_GROUND_GLSL
uniform vec3 uGrassA, uGrassB, uGrassDry, uGrassTip, uGrassStraw, uGrassLush;
uniform float uTipBlend;
uniform sampler2D uCanopy;     // tree cover over the ground (R), see createCanopyTexture
uniform vec3 uForestFloor;     // colour multiplier under closed canopy
uniform vec2 uCanopyParams;    // x: 1 / terrain size, y: strength
uniform sampler2D uSward;      // blade height / 3, tone (0 straw .. 0.5 .. 1 lush), bare earth, litter
uniform sampler2D uBloom;      // flower drifts: sqrt colour, amount
uniform vec2 uSwardParams;     // uv per metre, offset
${GROUND_FIELDS_GLSL}
// The sward where the shader stands: omReadSward(xz) once, then the colour functions below use it.
vec4 omSward = vec4(1.0, 0.5, 0.0, 0.0); // blade height factor, tone, bare, litter
vec4 omBloom = vec4(0.0);                // linear colour, amount
void omReadSward(vec2 xz) {
  vec2 uv = xz * uSwardParams.x + uSwardParams.y;
  omSward = textureLod(uSward, uv, 0.0) * vec4(3.0, 1.0, 1.0, 1.0);
  omBloom = textureLod(uBloom, uv, 0.0);
  omBloom.rgb *= omBloom.rgb;
}
float omStraw() { return clamp(1.0 - omSward.y * 2.0, 0.0, 1.0); }
float omLush() { return clamp(omSward.y * 2.0 - 1.02, 0.0, 1.0); }
/** Waist-high stands: 0 lawn .. 1 stand. */
float omStand() { return smoothstep(1.3, 1.9, omSward.x); }
/** Colour of the blade tips: straw stands ripen, lush grass stays green. */
vec3 omTipColor() { return mix(uGrassTip, uGrassStraw * 1.12, omStraw() * 0.85); }
#ifdef OM_INT_HASH
// Integer hash of the lattice cell plus 8 fractional bits (lowbias32): exact at any distance from the map
// centre. Maps reaching beyond ~1 km use it (see groundDefines); terrainBake.js mirrors it bit for bit.
float omHash(vec2 p) {
  vec2 c = floor(p);
  uvec2 fr = uvec2(floor((p - c) * 256.0));
  uint h = uint(int(c.x)) * 0x8da6b343u ^ uint(int(c.y)) * 0xd8163841u ^ ((fr.x << 8u) | fr.y) * 0xcb1ab31fu;
  h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; h ^= h >> 16u;
  return float(h >> 8u) * (1.0 / 16777216.0);
}
#else
float omHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
#endif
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
/** Grass colour from the fields n1 = omFbm(xz * 0.035), n2 = omFbm(xz * 0.011 + 31.0) (baked: omGroundFields(xz).xy). */
vec3 omGrassColorFields(vec2 xz, vec2 n12) {
  vec3 c = mix(uGrassB, uGrassA, smoothstep(0.34, 0.62, n12.x));
  c = mix(c, uGrassDry, smoothstep(0.52, 0.72, n12.y) * 0.65);
  c = mix(c, uGrassStraw, omStraw() * 0.85);
  c = mix(c, uGrassLush, omLush() * 0.8);
  // Under trees the ground is darker and cooler: forests read as masses, not as dots on a lawn.
  float canopy = texture2D(uCanopy, xz * uCanopyParams.x + 0.5).r;
  c *= mix(vec3(1.0), uForestFloor, smoothstep(0.08, 0.75, canopy) * uCanopyParams.y);
  return c;
}
vec3 omGrassColor(vec2 xz) { omReadSward(xz); return omGrassColorFields(xz, vec2(omFbm(xz * 0.035), omFbm(xz * 0.011 + 31.0))); }
/** The lawn as the terrain paints it (grass colour + mottling + painterly strokes). Grass blades
 *  blend into exactly this colour at distance, so there is no boundary. */
vec3 omLawnColorFields(vec2 xz, vec2 n12) {
  vec3 c = omGrassColorFields(xz, n12);
  c = mix(c, omTipColor(), uTipBlend * 0.42);  // the average colour of the blades growing on it
  c = mix(c, omBloom.rgb, omBloom.a * 0.14);   // and of the flowers among them
  c *= 0.94 + 0.12 * omNoise(xz * 0.35) + (omSward.x - 1.0) * 0.12 * (omNoise(xz * 0.35) - 0.7);
  float stroke = omNoise(vec2(xz.x * 0.9 + xz.y * 0.35, xz.y * 0.9 - xz.x * 0.35) * vec2(1.0, 3.2));
  c *= 0.965 + 0.07 * stroke;
  return c;
}
/** Clumps and tussocks a few metres across: light and dark on any slope, near and far. */
float omClumps(vec4 gf) { return 1.0 + (smoothstep(0.32, 0.68, gf.w) - 0.5) * 0.2 + (gf.z - 0.5) * 0.24; }
vec3 omLawnColor(vec2 xz) { omReadSward(xz); return omLawnColorFields(xz, vec2(omFbm(xz * 0.035), omFbm(xz * 0.011 + 31.0))); }
#endif
`;

/**
 * Gusts crossing the fields: omGust(xz) 0..1, long fronts across the wind, 15-40 m apart, running with it. One
 * fetch of the (tiling) cloud field. Needs SCENE_GLSL. omGustLight(gust) is the light on grass bowing under it:
 * taller grass shows it more.
 */
export const GUST_GLSL = /* glsl */ `
float omGust(vec2 xz) {
  vec2 w = vec2(dot(xz, uWindDir), dot(xz, vec2(-uWindDir.y, uWindDir.x)));
  float n = textureLod(uCloudField, vec2(w.x * 0.0042 - fract(uTime * 0.0272), w.y * 0.0016), 0.0).r;
  return smoothstep(0.42, 0.66, n) * min(uWindStrength, 1.4);
}
float omGustLight(float gust) { return 1.0 + (gust - 0.35) * mix(0.1, 0.36, omStand()); }
`;

const TERRAIN_PARS = /* glsl */ `
${GROUND_GLSL}
uniform vec3 uLitter;
uniform vec3 uDirt, uDirtDark, uSand, uRockA, uRockB, uSnow;
uniform sampler2D uSplat;
uniform float uRockSlope, uSnowLine;
uniform vec2 uRockStyle;
uniform sampler2D uRockFields; // RG: strata warp (16 bits), B: fine strata warp (terrainBake.js)
varying vec3 vOmPos;
varying vec2 vOmUv;
#ifndef OM_TERRAIN_NORMALMAP
varying vec3 vOmNormal;
#endif
#ifdef OM_TERRAIN_NORMALMAP
// Terrain LOD (TerrainChunks.js): shading normals from a texture, as detailed on far coarse pieces as near.
uniform sampler2D uTerrainNormalMap;  // RG16F normal.xz at map-local xz
uniform vec4 uTerrainNormalParams;    // x: uv per metre, y: uv offset (as uGroundFieldsParams)
varying float vOmCoarse;              // 0: drawn at full resolution, 1: coarser
/** 1 - cos(slope) averaged over about three grid cells each way. */
float omWideSlope(vec2 xz) {
  vec2 uv = xz * uTerrainNormalParams.x + uTerrainNormalParams.y, d = 1.1 / vec2(textureSize(uTerrainNormalMap, 0));
  vec2 a = textureLod(uTerrainNormalMap, uv + d, 0.0).rg, b = textureLod(uTerrainNormalMap, uv - d, 0.0).rg;
  vec2 c = textureLod(uTerrainNormalMap, uv + vec2(d.x, -d.y), 0.0).rg, e = textureLod(uTerrainNormalMap, uv - vec2(d.x, -d.y), 0.0).rg;
  return 1.0 - dot(sqrt(max(vec4(0.0), 1.0 - vec4(dot(a, a), dot(b, b), dot(c, c), dot(e, e)))), vec4(0.25));
}
vec3 omTerrainNormal(vec3 p) {
  vec2 xz = texture(uTerrainNormalMap, p.xz * uTerrainNormalParams.x + uTerrainNormalParams.y).rg;
  vec3 n = normalize(vec3(xz.x, sqrt(max(0.0, 1.0 - dot(xz, xz))), xz.y));
  vec3 g = cross(dFdy(p), dFdx(p)); // outside the branch: derivatives are undefined inside
  if (vOmCoarse > 0.0) {
    // A coarse cliff is wider than the real one, so part of its face lies over texels of the flat ground
    // next to it (grass on the cliff): where the surface is much steeper than the texture says, use its own.
    g = normalize(g.y < 0.0 ? -g : g);
    float side = smoothstep(0.8, 0.4, (cameraPosition.y - p.y) / distance(cameraPosition, p)); // from above xz is exact
    n = normalize(mix(n, g, vOmCoarse * side * smoothstep(0.06, 0.2, n.y - g.y)));
  }
  return n;
}
vec3 omTerrainN; // written by the colour block, read after normal_fragment_maps
#endif
float omEdge(float w, float n, float soft) { return smoothstep(0.5 - soft, 0.5 + soft, w + (n - 0.5) * 0.5); }
// Cell pattern: x = distance to the nearest cell border (0 on cracks), y = random value per cell.
vec2 omCells(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float f1 = 64.0, f2 = 64.0; // squared distances
  vec2 near = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 c = i + g;
    vec2 r = g + vec2(omHash(c), omHash(c + 19.19)) - f;
    float d = dot(r, r);
    if (d < f1) { f2 = f1; f1 = d; near = g; } else if (d < f2) { f2 = d; }
  }
  return vec2(sqrt(f2) - sqrt(f1), omHash(i + near + 7.7)); // the nearest cell's id, hashed once
}
`;

// The strata warp is stored as q = 256 * R + G bytes (16 bits over 0..STRATA_WARP_RANGE): weights for dot(rf.xy, w).
const WARP_HI = ((255 * 256 * STRATA_WARP_RANGE) / 65535).toFixed(9);
const WARP_LO = ((255 * STRATA_WARP_RANGE) / 65535).toFixed(9);

// Colour of the ground. Every layer below is skipped where its weight is exactly zero: omEdge() moves a
// painted weight by at most +-0.25, so dirt (soft 0.1) needs splat.r > 0.15, sand (0.15) splat.g > 0.1.
const TERRAIN_COLOR = /* glsl */ `
{
  vec4 splat = texture2D(uSplat, vOmUv);
  vec3 wp = vOmPos;
#ifdef OM_TERRAIN_NORMALMAP
  omTerrainN = omTerrainNormal(wp);
  vec3 wn = omTerrainN;
#else
  vec3 wn = normalize(vOmNormal);
#endif
  vec4 gf = omGroundFields(wp.xz); // n1, n2, mid, patch
  float fine = omNoise(wp.xz * 0.9);
  float mid = gf.z;

  omReadSward(wp.xz);
  vec3 col = omLawnColorFields(wp.xz, gf.xy);
  col *= omClumps(gf) * omGustLight(omGust(wp.xz));
  float eye = distance(cameraPosition, wp);
  // The mat of the turf between the blades.
  if (eye < 22.0) col *= 1.0 + (omNoise(vec2(wp.x * 11.0 + wp.z * 4.0, wp.z * 11.0 - wp.x * 4.0)) - 0.62) * 0.5 * smoothstep(22.0, 5.0, eye);
  // and the shade under standing grass.
  col *= 1.0 - 0.3 * smoothstep(24.0, 7.0, eye) * smoothstep(0.35, 1.1, omSward.x) * smoothstep(0.86, 0.94, wn.y) * (1.0 - omSward.z);

  // Moss (stored as very lush and very short): soft cushions at rock feet and in the shade of trees.
  float moss = smoothstep(0.9, 0.98, omSward.y) * smoothstep(0.62, 0.42, omSward.x);
  if (moss > 0.0) {
    float cushion = eye < 30.0 ? mix(0.5, omNoise(wp.xz * 5.3 + fine), smoothstep(30.0, 14.0, eye)) : 0.5;
    col = mix(col, mix(vec3(0.085, 0.125, 0.03), vec3(0.2, 0.27, 0.07), cushion), moss * 0.92);
  }

  // Fallen leaves under the trees: drifts of russet, single leaves up close.
  float litter = omSward.w * smoothstep(0.3, 0.6, gf.w * 0.7 + fine * 0.3);
  if (litter > 0.02) {
    vec2 lp = mat2(0.8, 0.6, -0.6, 0.8) * wp.xz * 7.0;
    vec2 lc = floor(lp), lf = fract(lp) - 0.5;
    float lh = omHash(lc);
    lf = mat2(0.6, 0.8, -0.8, 0.6) * (lf + (vec2(lh, fract(lh * 7.7)) - 0.5) * 0.4);
    float leaf = step(fract(lh * 13.1), litter * 0.85) * (1.0 - smoothstep(0.24, 0.3, length(lf * vec2(1.0, 1.9)))) * (1.0 - smoothstep(14.0, 34.0, eye));
    col = mix(col, uLitter * 0.62, litter * 0.5);
    col = mix(col, uLitter * (0.75 + 0.8 * fract(lh * 31.7)) * mix(vec3(1.0), vec3(1.25, 1.02, 0.55), fract(lh * 5.3)), leaf * 0.85);
  }
  // Bare earth where the turf is worn through, cracked where it lies dry.
  float bare = smoothstep(0.34, 0.6, omSward.z + (gf.w - 0.5) * 0.7 + (fine - 0.5) * 0.3) * step(0.04, omSward.z);
  if (bare > 0.0) {
    vec3 earth = mix(uDirtDark, uDirt, smoothstep(0.25, 0.65, mid)) * (0.93 + 0.14 * fine);
    if (eye < 26.0) {
      vec2 cr = omCells(wp.xz * 2.6 + (fine - 0.5) * 0.7);
      earth *= 1.0 + (cr.y - 0.5) * 0.14 - 0.42 * (1.0 - smoothstep(0.015, 0.075, cr.x)) * smoothstep(26.0, 12.0, eye) * smoothstep(0.55, 0.95, bare) * (1.0 - omSward.w);
    }
    col = mix(col, earth, bare * mix(0.92, 0.5, smoothstep(40.0, 150.0, eye)));
  }

  if (splat.r > 0.15) {
    // Dirt: two tones, trodden paler towards the middle of a path, with a few small stones pressed into it.
    vec3 dirt = mix(uDirtDark, uDirt, smoothstep(0.3, 0.7, mid)) * (0.94 + 0.12 * smoothstep(0.55, 1.0, splat.r));
#ifdef OM_MOBILE
    if (vViewPosition.z < 40.0) { // beyond, the stones are smaller than a pixel
#else
    {
#endif
    vec2 peb = omCells(wp.xz * 8.5 + (fine - 0.5) * 0.5);
    float stone = step(0.88, peb.y) * smoothstep(0.12, 0.3, peb.x), rimS = step(0.88, peb.y) * smoothstep(0.0, 0.14, peb.x) - stone;
    dirt = mix(dirt, vec3(dot(dirt, vec3(0.34))) * 1.18, stone * 0.55) * (1.0 - 0.16 * rimS);
    dirt *= 0.95 + 0.1 * omNoise(wp.xz * 3.1);
    }
    // Patchy boundary: blotches a few metres across, a little fine breakup on their rims.
    float patchN = gf.w * 0.8 + fine * 0.2;
    col = mix(col, dirt, omEdge(splat.r, patchN, 0.1));
  }
  if (splat.g > 0.1) col = mix(col, uSand * (0.95 + 0.1 * mid), omEdge(splat.g, fine, 0.15));

  // Rock: painted, or wherever the ground is steep.
  float slope = 1.0 - wn.y;
  #ifdef OM_TERRAIN_NORMALMAP
  // Near the threshold average over the neighbouring grid cells: a narrow step running diagonally across the
  // grid would otherwise show its cells as a zigzag of bare patches.
  if (abs(slope - uRockSlope) < 0.16) slope = mix(slope, omWideSlope(wp.xz), 0.85);
  #endif
  float rockW = smoothstep(uRockSlope - 0.035, uRockSlope + 0.035, slope + (mid - 0.5) * 0.1 + (fine - 0.5) * 0.04);
  rockW = max(rockW, omEdge(splat.b, fine, 0.1));
  if (rockW > 0.0) {
    // Painterly rock: soft blotches in three tones, fracture streaks running down the face,
    // faint strata with ledge lines, chiselled blocks. uRockStyle = (strata, blocks) strengths.
    // Strata warp: 1.1 * omNoise(xz * 0.045) + 1.5 * omNoise(xz * 0.02 + 9.0) baked (16 bits in R, G), plus
    // 0.11 * omNoise(xz * 0.3) (baked too on mobile).
    vec4 rf = texture(uRockFields, wp.xz * uGroundFieldsParams.x + uGroundFieldsParams.y);
#ifdef OM_MOBILE
    float bandPos = wp.y * 0.16 + dot(rf.xy, vec2(${WARP_HI}, ${WARP_LO})) + rf.z * 0.11;
#else
    float bandPos = wp.y * 0.16 + dot(rf.xy, vec2(${WARP_HI}, ${WARP_LO})) + omNoise(wp.xz * 0.3) * 0.11;
#endif
    float band = fract(bandPos);
    float layer = floor(bandPos) * 3.1;
    float thick = 0.3 + 0.4 * omHash(vec2(layer, 3.3));  // every bed has its own thickness
    float strata = smoothstep(thick - 0.04, thick + 0.04, band) - smoothstep(0.9, 0.98, band);
    // Projected along the cliff face; blend the two projections to hide the seam.
    float wz = smoothstep(0.3, 0.7, abs(wn.z) / (abs(wn.x) + abs(wn.z) + 1e-4));
#ifdef OM_MOBILE
    // One projection: the dominant horizontal axis of the normal.
    bool alongZ = wz > 0.5;
    vec2 pr = alongZ ? wp.xy : wp.zy;
    vec2 cl = omCells(pr * vec2(0.24, 0.5) + layer + (alongZ ? 40.0 : 0.0));
    float tone = cl.y;
    float crack = 1.0 - smoothstep(0.0, 0.06, cl.x);
    float blot = omFbm(pr * vec2(0.05, 0.035) + (alongZ ? 17.0 : 3.0));
    float streak = omNoise(pr * vec2(0.55, 0.07) + (alongZ ? 23.0 : 5.0));
#else
    // Each projection only where it shows (wz 0: along x only, 1: along z only); the skipped one enters
    // mix() as 0, which gives exactly the other.
    vec2 bx = vec2(0.0), bz = vec2(0.0);
    float blotX = 0.0, blotZ = 0.0, streakX = 0.0, streakZ = 0.0;
    if (wz < 1.0) {
      bx = omCells(wp.zy * vec2(0.24, 0.5) + layer);
      blotX = omFbm(wp.zy * vec2(0.05, 0.035) + 3.0);
      streakX = omNoise(wp.zy * vec2(0.55, 0.07) + 5.0);
    }
    if (wz > 0.0) {
      bz = omCells(wp.xy * vec2(0.24, 0.5) + layer + 40.0);
      blotZ = omFbm(wp.xy * vec2(0.05, 0.035) + 17.0);
      streakZ = omNoise(wp.xy * vec2(0.55, 0.07) + 23.0);
    }
    float tone = mix(bx.y, bz.y, wz);
    float crack = mix(1.0 - smoothstep(0.0, 0.06, bx.x), 1.0 - smoothstep(0.0, 0.06, bz.x), wz);
    float blot = mix(blotX, blotZ, wz);
    float streak = mix(streakX, streakZ, wz);
#endif
    float steep = smoothstep(0.12, 0.3, slope);
    float tone3 = 0.5 * smoothstep(0.36, 0.44, blot) + 0.5 * smoothstep(0.54, 0.62, blot);
    vec3 rock = mix(uRockB, uRockA, 0.3 + 0.7 * mix(tone3, strata, 0.45 * uRockStyle.x));
    rock *= 1.0 - 0.13 * steep * smoothstep(0.55, 0.3, streak);                       // darker fracture streaks
    rock *= 1.0 + uRockStyle.y * (0.14 * (tone - 0.5) - 0.2 * crack * steep);         // blocks
    rock *= 1.0 - 0.2 * uRockStyle.x * steep * (1.0 - smoothstep(0.0, 0.05, abs(band - thick)));  // ledge shadow lines
    rock = mix(rock, uRockA * 1.1, smoothstep(0.4, 0.08, slope) * 0.55);  // sun-bleached tops
    col = mix(col, rock, rockW);
  }

  // Snow: painted or above the snow line, but it slides off very steep faces.
  float snowAuto = smoothstep(uSnowLine - 5.0, uSnowLine + 8.0, wp.y + (mid - 0.5) * 14.0);
  float snowW = max(omEdge(splat.a, fine, 0.1), snowAuto) * smoothstep(0.62, 0.38, slope);
  if (snowW > 0.0) col = mix(col, uSnow, snowW);

  diffuseColor.rgb = col;
}
`;

// Lighting normal from the terrain normal map (terrain LOD; the mesh is never rotated).
const TERRAIN_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
#ifdef OM_TERRAIN_NORMALMAP
normal = normalize((viewMatrix * vec4(omTerrainN, 0.0)).xyz);
#endif
`;

/** #define lines that only define what is not defined yet (the lighting patch may add the tier defines too). */
function defineLines(defs) {
  return Object.keys(defs).map((k) => `#ifndef ${k}\n#define ${k}\n#endif\n`).join('');
}

/**
 * Extra #defines for shaders that include GROUND_GLSL with these ground uniforms: { OM_INT_HASH: '' } on maps
 * larger than INT_HASH_MIN_SIZE (terrainBake.js), so their noise matches the terrain's.
 */
export function groundDefines(uniforms) {
  return groundHashMode(uniforms.uTerrainSize.value) === 'int' ? { OM_INT_HASH: '' } : {};
}

/**
 * Fills uGroundFields / uGroundFieldsParams for the terrain of these uniforms (size and resolution from
 * `terrain`, else from uTerrainSize / uTerrainRes). Bakes once; returns the texture.
 */
export function ensureGroundFields(uniforms, terrain = null) {
  const size = terrain ? terrain.size : uniforms.uTerrainSize.value;
  const res = terrain ? terrain.res : uniforms.uTerrainRes.value;
  const hash = groundHashMode(size);
  if (!uniforms.uGroundFields) uniforms.uGroundFields = { value: null };
  if (!uniforms.uGroundFieldsParams) uniforms.uGroundFieldsParams = { value: new Vector4() };
  const meta = uniforms.uGroundFields.value?.userData?.groundFields;
  if (!meta || meta.size !== size || meta.res !== res || meta.hash !== hash) {
    uniforms.uGroundFields.value = createGroundFieldsTexture({ size, res, hash });
  }
  groundFieldsParams(size, res, uniforms.uGroundFieldsParams.value);
  return uniforms.uGroundFields.value;
}

/** Fills uRockFields (the baked strata warp of the terrain shader) like ensureGroundFields. */
export function ensureRockFields(uniforms, terrain = null) {
  const size = terrain ? terrain.size : uniforms.uTerrainSize.value;
  const res = terrain ? terrain.res : uniforms.uTerrainRes.value;
  const hash = groundHashMode(size);
  if (!uniforms.uRockFields) uniforms.uRockFields = { value: null };
  const meta = uniforms.uRockFields.value?.userData?.groundFields;
  if (!meta || meta.size !== size || meta.res !== res || meta.hash !== hash) {
    uniforms.uRockFields.value = createRockFieldsTexture({ size, res, hash });
  }
  return uniforms.uRockFields.value;
}

// Vertex stage: a mesh from Terrain.toGeometry(), or the pieces of a TerrainLod.
const VERTEX_MESH = [
  ['#include <common>', '#include <common>\nvarying vec3 vOmPos;\nvarying vec3 vOmNormal;\nvarying vec2 vOmUv;'],
  ['#include <begin_vertex>', '#include <begin_vertex>\nvOmPos = position;\nvOmNormal = normal;\nvOmUv = uv;'],
];
const vertexLod = (lod) => [
  ['#include <common>', `#include <common>\nvarying vec3 vOmPos;\nvarying vec2 vOmUv;\nvarying float vOmCoarse;\n${lod.vertexGLSL}`],
  ['#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0); // the fragment stage reads the normal texture'],
  ['#include <begin_vertex>', `vec2 omTexel;
vec3 transformed = omTerrainVertex(position, omTexel, vOmCoarse);
vOmPos = vOmLocal = transformed;
vOmUv = (omTexel + 0.5) / (uLodGrid.z + 1.0); // texel centres of the data textures`],
];

/**
 * Lit material for the terrain mesh. `uniforms` come from createGroundUniforms() with uTerrainSize /
 * uTerrainRes set (or pass { terrain }). `lod`: the TerrainLod whose pieces it draws (without it: the mesh of
 * Terrain.toGeometry()). The program follows the shader tier of render/tier.js at compile time.
 */
export function createTerrainMaterial(uniforms, { terrain = null, lod = null } = {}) {
  ensureGroundFields(uniforms, terrain);
  ensureRockFields(uniforms, terrain);
  const mat = new MeshToonMaterial({ color: 0xffffff });
  applyLighting(mat, {
    key: 'om-terrain',
    uniforms: lod ? { ...uniforms, ...lod.uniforms } : uniforms,
    lit: { bands: 2, softness: 0.2, mid: 0.66, noise: 0.05, rim: 0.15, detail: 'none', shadowTint: 0.4 },
    vertex: lod ? vertexLod(lod) : VERTEX_MESH,
    fragment: [
      ['#include <common>', `#include <common>\n${TERRAIN_PARS}`],
      ['#include <color_fragment>', TERRAIN_COLOR],
      ['#include <normal_fragment_maps>', TERRAIN_NORMAL],
    ],
  });
  const lit = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    lit(shader, renderer);
    const defs = defineLines({ ...shaderDefines(), ...groundDefines(uniforms), ...(lod ? { OM_TERRAIN_NORMALMAP: '' } : {}) });
    // Mobile: a clean terminator (the light wobble is a 3D value noise per fragment).
    const fs = shader.fragmentShader.replace(/float wobble = [^;]*;/, (s) => `\n#ifdef OM_MOBILE\nfloat wobble = 0.0;\n#else\n${s}\n#endif\n`)
      .replace('void main() {', `${GUST_GLSL}\nvoid main() {`); // after the scene uniforms
    shader.vertexShader = defs + shader.vertexShader;
    shader.fragmentShader = defs + fs;
  };
  mat.customProgramCacheKey = () => `om-terrain|${shaderKey()}|${groundHashMode(uniforms.uTerrainSize.value)}${lod ? '|lod' : ''}`;
  return mat;
}

function onePixel(bytes) {
  const tex = new DataTexture(new Uint8Array(bytes), 1, 1, RGBAFormat, UnsignedByteType);
  tex.needsUpdate = true;
  return tex;
}
let _even = null, _noBloom = null;
/** An even lawn: height factor 1, neutral tone, nothing bare. */
const evenSward = () => (_even ||= onePixel([85, 128, 0, 0]));
const noBloom = () => (_noBloom ||= onePixel([230, 230, 215, 0]));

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

// float32 -> float16 bits, rounded to nearest (three's DataUtils.toHalfFloat truncates, which would bias
// every height down by up to a half-float step).
const _f32 = new Float32Array(1);
const _u32 = new Uint32Array(_f32.buffer);
export function toHalfBits(v) {
  _f32[0] = v;
  const x = _u32[0];
  const sign = (x >>> 16) & 0x8000;
  const e = (x >>> 23) & 0xff;
  if (e < 103) return sign; // |v| < 2^-24 (and +-0)
  if (e > 142) return sign | 0x7bff; // beyond the half range (and Inf / NaN): clamp to 65504
  if (e < 113) { // half denormal
    const shift = 126 - e;
    return sign | ((((x & 0x7fffff) | 0x800000) + (1 << (shift - 1))) >>> shift);
  }
  const h = ((e - 112) << 10) + (((x & 0x7fffff) + 0x1000) >>> 13); // a mantissa carry bumps the exponent
  return sign | Math.min(h, 0x7bff);
}

const _heightTextures = new WeakMap(); // terrain -> { texture, version, heights }

/**
 * Heights of the terrain as a float texture (water depth, particles above the ground, ...): R16F with linear
 * filtering, which every WebGL2 device can filter (R32F needs OES_texture_float_linear, missing on many
 * phones, and then samples as 0). One texture per terrain, shared by every caller until the terrain changes.
 * Half floats keep 11 significant bits: 1/64 m below 32 m, 1/8 m at 128-256 m.
 */
export function createHeightTexture(terrain) {
  const hit = _heightTextures.get(terrain);
  if (hit && hit.version === terrain.version && hit.heights === terrain.heights) return hit.texture;
  const { res, heights } = terrain;
  const data = new Uint16Array(res * res);
  for (let k = 0; k < data.length; k++) data[k] = toHalfBits(heights[k]);
  const tex = new DataTexture(data, res, res, RedFormat, HalfFloatType);
  tex.name = 'om-heights';
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  _heightTextures.set(terrain, { texture: tex, version: terrain.version, heights });
  return tex;
}

export { Vector2 };
