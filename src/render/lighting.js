// The stylised lighting model - the ONE place where lit shaders are patched.
//
// Every lit surface (instanced assets, terrain, grass, adopted stock toon materials) is a
// MeshToonMaterial whose light accumulation, fog and a few hooks are replaced here:
//
//   ambient      hemisphere light from uAmbientSky / uAmbientGround (by world normal)
//   key light    banded diffuse (bands / softness / mid level per material) with a slightly
//                noisy terminator, times cascaded shadows (olSunShadow) and drifting cloud
//                shadows (omCloudShadow)
//   shade        where the key light does not reach, the ambient drifts towards uShadowTint
//                (hue shift at constant brightness) instead of only getting darker
//   rim          fresnel rim in uRimColor, stronger on the side facing the sun
//   specular     optional hard-edged toon highlight (specular amount, gloss exponent)
//   translucency light through leaves / petals / blades when looking towards the sun
//   point lights three's PointLights (campfires, lanterns) with a stepped toon falloff
//   atmosphere   omFog (scene.js) instead of three's fog chunks
//
// Per-material state lives in a few vec4 uniforms, so the number of shader programs stays small:
// one per (base shader, wind, foliage, screen-door fade, three's own feature flags). The only
// define of our own is OM_FADE: the fade's `discard` is compiled into faded programs only, every
// other program stays free of it (a discard anywhere in a program costs early depth testing).
// Programs also carry the shader tier and flags of tier.js (defineBlock / shaderKey).
import { Color, ShaderChunk, Vector2, Vector4 } from 'three';
import { SCENE_GLSL, sceneUniforms } from './scene.js';
import { cascadeCount, shadowUniforms } from './shadows.js';
import { SURFACE_BUMP, SURFACE_LIGHT, SURFACE_PARS, SURFACE_SHADOW_AT, SURFACE_VERTEX_PARS, surfaceUniforms, surfaceVertex } from './surfaces.js';
import { defineBlock, shaderKey } from './tier.js';

export const DETAIL_MODES = { none: 0, painterly: 1, rock: 2, bark: 3, wood: 4, fabric: 5, leafy: 6 };

/** Default per-material lighting settings (see makeMaterial in materials.js for the descriptor). */
export const LIT_DEFAULTS = {
  bands: 2, // key-light bands: 0 = smooth, 1 = two-tone, 2 = two-tone + highlight band, 3+ ...
  softness: 0.04, // half-width of a band edge in N.L units
  mid: 0.72, // brightness of the lowest lit band (0..1)
  noise: 0.08, // terminator wobble
  shadowTint: 0.25, // how far shaded areas drift towards the scene's shadow tint (0..1)
  tintColor: null, // per-material shadow tint colour override
  rim: 1, // rim light multiplier
  specular: 0, // toon highlight strength
  gloss: 24, // highlight exponent (higher = smaller)
  translucency: 0, // light through the surface when back-lit
  detail: 'none',
  detailStrength: 1,
  unlit: false,
  pulse: 0, // emissive pulse amount 0..1
  pulseSpeed: 2, // radians per second
  fadeFar: 0, // screen-door fade distance in m (0 = off)
  fadeBand: 0,
};

/** Uniform objects for one material. update with setLitUniforms(). */
export function createLitUniforms(opts = {}) {
  const u = {
    uOmShade: { value: new Vector4() }, // bands, softness, mid, noise
    uOmLight: { value: new Vector4() }, // rim, translucency, specular, gloss
    uOmSurf: { value: new Vector4() }, // detail mode, detail strength, unlit, shadow tint amount
    uOmTint: { value: new Vector4(1, 1, 1, 0) }, // rgb tint override, w = use override
    uOmFade: { value: new Vector2() }, // far, band
    uOmPulse: { value: new Vector2() }, // amount, speed
  };
  setLitUniforms(u, opts);
  return u;
}

export function setLitUniforms(u, opts = {}) {
  const o = { ...LIT_DEFAULTS, ...opts };
  u.uOmShade.value.set(o.bands, o.softness, o.mid, o.noise);
  u.uOmLight.value.set(o.rim, o.translucency, o.specular, o.gloss);
  u.uOmSurf.value.set(DETAIL_MODES[o.detail] ?? 0, o.detailStrength, o.unlit ? 1 : 0, o.shadowTint);
  if (o.tintColor) {
    const c = new Color(o.tintColor);
    u.uOmTint.value.set(c.r, c.g, c.b, 1);
  } else u.uOmTint.value.set(1, 1, 1, 0);
  u.uOmFade.value.set(o.fadeFar || 0, o.fadeBand || Math.max(8, (o.fadeFar || 0) * 0.15));
  u.uOmPulse.value.set(o.pulse, o.pulseSpeed);
  return u;
}

// ------------------------------------------------------------------------------------- GLSL

const LIT_VERTEX_PARS = /* glsl */ `
varying vec3 vOmWorld;
varying vec3 vOmLocal;
varying vec3 vOmOrigin;
varying float vOmCloud;
varying float vOmScale;
`;

// After project_vertex: world position of the (wind-displaced) vertex and of the instance origin.
const LIT_VERTEX = /* glsl */ `
#include <project_vertex>
{
  vec4 olP = vec4(transformed, 1.0);
  vec4 olO = vec4(0.0, 0.0, 0.0, 1.0);
  #ifdef USE_INSTANCING
    olP = instanceMatrix * olP;
    olO = instanceMatrix * olO;
  #endif
  vOmWorld = (modelMatrix * olP).xyz;
  vOmOrigin = (modelMatrix * olO).xyz;
  // Cloud shadows are hundreds of metres across: per vertex is plenty (and much cheaper).
  vOmCloud = omCloudShadow(vOmWorld);
  vOmScale = length(modelMatrix[0].xyz);
  #ifdef USE_INSTANCING
  vOmScale *= length(instanceMatrix[0].xyz);
  #endif
}
`;

export const LIT_FRAGMENT_PARS = /* glsl */ `
${SCENE_GLSL}
uniform vec4 uOmShade, uOmLight, uOmSurf, uOmTint, uOmShadowBias;
uniform vec2 uOmFade, uOmPulse;
varying vec3 vOmWorld;
varying vec3 vOmLocal;
varying vec3 vOmOrigin;
varying float vOmCloud;
varying float vOmScale; // instance scale: relief heights grow with their pattern

// Integer lattice hash, uniform in [0, 1): no sin(), so it is the same on every GPU and stays random far
// from the origin. olLat takes a lattice point already multiplied by OL_K (noise corners then only add).
#define OL_K uvec3(1597334673u, 3812015801u, 2798796415u)
float olLat(highp uvec3 q) { return float(((q.x ^ q.y ^ q.z) * 1597334673u) >> 8u) * (1.0 / 16777216.0); }
/** Hash of an integer-valued point (a lattice cell). */
float olHash3(vec3 p) { return olLat(uvec3(ivec3(p)) * OL_K); }
float olNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  highp uvec3 a = uvec3(ivec3(i)) * OL_K;
  highp uvec3 b = a + OL_K;
  return mix(
    mix(mix(olLat(a), olLat(uvec3(b.x, a.y, a.z)), f.x), mix(olLat(uvec3(a.x, b.y, a.z)), olLat(uvec3(b.x, b.y, a.z)), f.x), f.y),
    mix(mix(olLat(uvec3(a.x, a.y, b.z)), olLat(uvec3(b.x, a.y, b.z)), f.x), mix(olLat(uvec3(a.x, b.y, b.z)), olLat(b), f.x), f.y),
    f.z);
}
float olLuma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

/** Banded key-light response. ndl in -1..1. */
float olDiffuse(float ndl, float bands, float soft, float mid) {
  float lit = smoothstep(-soft, soft, ndl);
  float y = clamp(ndl, 0.0, 1.0);
  if (bands < 0.5) return lit * mix(mid, 1.0, y);
  if (bands < 1.5) return lit;
  float n = bands - 1.0;
  float s = clamp(soft * n, 0.01, 0.49);
  float q = (floor(y * n) + smoothstep(0.5 - s, 0.5 + s, fract(y * n))) / n;
  return lit * mix(mid, 1.0, q);
}

/** Toon distance falloff for point lights: three soft steps down to 0 at the light's distance. */
float olPointFalloff(float d, float range) {
  float f = range > 0.0 ? clamp(1.0 - d / range, 0.0, 1.0) : 1.0 / (1.0 + 0.2 * d * d);
  f *= f;
  return smoothstep(0.0, 0.06, f) * 0.3 + smoothstep(0.18, 0.26, f) * 0.3 + smoothstep(0.45, 0.55, f) * 0.4;
}

/** One point light (view space vector to the light), wrapped for translucent surfaces. */
vec3 olPointLight(vec3 lv, vec3 color, float range, vec3 n) {
  float d = length(lv);
  float pd = max(smoothstep(-0.1, 0.3, dot(n, lv / max(d, 1e-4))), uOmLight.y * 0.6);
  return color * (olPointFalloff(d, range) * pd * 0.3);
}

#define OL_NEAR_DETAIL 26.0 // m: phones draw the full painted detail and relief up to here
/** Surface relief of the last olDetail() call in metres (rock, bark, wood): bends the normal up close. */
float olRelief = 0.0;
/** Normal bent by a height field, from screen derivatives (view space, unit normal). */
vec3 olBump(vec3 n, vec3 viewPos, float h) {
  vec3 sx = dFdx(viewPos), sy = dFdy(viewPos);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}
/** Procedural albedo variation so vertex-coloured models look hand-painted. */
vec3 olDetail(vec3 albedo, vec3 p, vec3 n, float mode, float k) {
  if (mode < 0.5 || k <= 0.0) return albedo;
#ifdef OM_MOBILE
  // Phones: beyond a few metres one noise per pixel, stretched per material (bark along the trunk, wood across the grain).
  float near = 1.0 - smoothstep(OL_NEAR_DETAIL * 0.7, OL_NEAR_DETAIL, vViewPosition.z);
  vec3 plain = albedo;
  if (near < 1.0) {
  vec3 m = mode < 1.5 ? vec3(2.2) : mode < 2.5 ? vec3(1.7) : mode < 3.5 ? vec3(7.0, 1.2, 7.0) : mode < 5.5 ? vec3(3.0, 12.0, 3.0) : vec3(6.0);
  float b = olNoise3(p * m) - 0.5;
  if (mode > 5.5) b = clamp(b * 5.0, -0.9, 0.9) * (1.0 - smoothstep(50.0, 130.0, vViewPosition.z));
  plain = albedo * mix(vec3(1.0), (1.0 + b * 0.2) * (vec3(1.0) + b * vec3(0.05, 0.0, -0.05)), k);
  if (near <= 0.0) return plain;
  }
#endif
  float v = 0.0;
  vec3 hue = vec3(1.0);
  if (mode < 1.5) {
    // painterly: soft blotches + directional brush strokes, warm / cool hue drift
    float b = olNoise3(p * 1.6);
    float stroke = olNoise3(vec3(p.x * 9.0 + p.z * 3.0, p.y * 2.2, p.z * 9.0 - p.x * 3.0));
    v = (b - 0.5) * 0.14 + (stroke - 0.5) * 0.08;
    hue = mix(vec3(1.05, 1.02, 0.9), vec3(0.94, 1.0, 0.97), olNoise3(p * 0.7 + 7.0));
  } else if (mode < 2.5) {
    // rock: broad weathered patches, lichen, worn chips and a few long cracks
    float b = olNoise3(p * 0.9);
    float grain = olNoise3(p * 11.0), chip = olNoise3(p * 3.4 + 5.0);
    // Cracks: jagged contour lines, only here and there and fading out along their run.
    float line = abs(olNoise3(p * vec3(0.8, 1.5, 0.8) + 31.0) + (chip - 0.5) * 0.22 + (grain - 0.5) * 0.05 - 0.5);
    float crack = (1.0 - smoothstep(0.0, 0.016, line)) * smoothstep(0.55, 0.72, olNoise3(p * 0.7 + 3.0));
    float worn = smoothstep(0.3, 0.75, chip);
    float lichen = smoothstep(0.66, 0.74, olNoise3(p * 2.1 + 17.0)) * smoothstep(0.35, 0.6, grain);
    v = (b - 0.5) * 0.22 + (worn - 0.5) * 0.07 + (grain - 0.5) * 0.07 - crack * 0.14;
    hue = mix(vec3(1.03, 1.0, 0.96), vec3(0.96, 1.0, 1.04), b) * mix(vec3(1.0), vec3(1.06, 1.08, 0.92), lichen);
    olRelief = chip * 0.02 + grain * 0.006 - crack * 0.015;
  } else if (mode < 3.5) {
    // bark: long plates between deep, broken furrows
    float warp = olNoise3(p * vec3(2.2, 0.9, 2.2)) * 1.5;
    float ridge = abs(olNoise3(vec3(p.x * 7.0 + warp, p.y * 1.0, p.z * 7.0 - warp)) - 0.5) * 2.0;
    float furrow = 1.0 - smoothstep(0.04, 0.26, ridge);
    // The plates run along the trunk; where the surface turns up or down (limbs, forks) they would smear.
    furrow *= 1.0 - smoothstep(0.25, 0.6, abs(n.y));
    float fib = olNoise3(vec3(p.x * 26.0, p.y * 3.2, p.z * 26.0));
    v = (fib - 0.5) * 0.12 - furrow * 0.17 + (warp / 1.5 - 0.5) * 0.1;
    hue = mix(vec3(1.02, 1.0, 0.97), vec3(0.97, 1.0, 1.0), furrow);
    olRelief = -furrow * 0.022 + fib * 0.004;
  } else if (mode < 4.5) {
    // wood: fine grain lines
    float g = sin((p.y + p.x * 0.3) * 38.0 + olNoise3(p * 3.0) * 7.0) * 0.5 + 0.5;
    v = (g - 0.5) * 0.12 + (olNoise3(p * 1.5) - 0.5) * 0.1;
  } else if (mode > 5.5) {
    // leafy: overlapping dabs, the inside of a crown seen between its leaf cards
    float a = smoothstep(0.36, 0.64, olNoise3(p * 5.5)), c = smoothstep(0.4, 0.6, olNoise3(p * 11.0 + 9.0));
    v = ((a - 0.5) * 0.34 + (c - 0.5) * 0.26) * (1.0 - smoothstep(70.0, 220.0, vViewPosition.z)); // finer than a pixel beyond
    hue = mix(vec3(0.95, 1.0, 1.02), vec3(1.05, 1.02, 0.88), a);
    olRelief = a * 0.05 + c * 0.03;
  } else {
    // fabric: soft weave
    vec3 q = p * 140.0;
    float w = (sin(q.x + q.z) * sin(q.y)) * 0.5 + 0.5;
    v = (w - 0.5) * 0.08 + (olNoise3(p * 3.0) - 0.5) * 0.08;
  }
  vec3 painted = albedo * mix(vec3(1.0), hue * (1.0 + v), k);
#ifdef OM_MOBILE
  painted = mix(plain, painted, near);
#endif
  return painted;
}

#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
  #if defined( SHADOWMAP_TYPE_PCF )
    float olShadowTap(vec3 c) { return texture(sunShadowMap[0], c); }
  #else
    float olShadowTap(vec3 c) { return step(c.z, texture2D(sunShadowMap[0], c.xy).r); }
  #endif
  /**
   * Shadow lookup with a tent over 4 x 4 texels: four hardware 2x2 compares, placed so that their own weights add up
   * to it exactly. The edge moves smoothly between the texels: no steps, no noise. st: atlas position in texels.
   */
  float olShadowTent4(vec2 st, float z, vec2 texel) {
    vec2 b = floor(st + 0.5), s = st + 0.5 - b;
    b -= 0.5;
    vec2 w0 = 3.0 - 2.0 * s, w1 = 1.0 + 2.0 * s;
    vec2 p0 = (b + (2.0 - s) / w0 - 1.0) * texel, p1 = (b + s / w1 + 1.0) * texel;
    return (w0.y * (w0.x * olShadowTap(vec3(p0, z)) + w1.x * olShadowTap(vec3(p1.x, p0.y, z)))
      + w1.y * (w0.x * olShadowTap(vec3(p0.x, p1.y, z)) + w1.x * olShadowTap(vec3(p1, z)))) / 16.0;
  }
  #ifndef OM_MOBILE
  /** The same over 6 x 6 texels with nine compares: for what stands right before the eye. */
  float olShadowTent6(vec2 st, float z, vec2 texel) {
    vec2 b = floor(st + 0.5), s = st + 0.5 - b;
    b -= 0.5;
    vec2 w0 = 4.0 - 3.0 * s, w2 = 1.0 + 3.0 * s;
    vec2 p0 = (b + (3.0 - 2.0 * s) / w0 - 2.0) * texel, p1 = (b + (3.0 + s) / 7.0) * texel, p2 = (b + s / w2 + 2.0) * texel;
    return (w0.y * (w0.x * olShadowTap(vec3(p0, z)) + 7.0 * olShadowTap(vec3(p1.x, p0.y, z)) + w2.x * olShadowTap(vec3(p2.x, p0.y, z)))
      + 7.0 * (w0.x * olShadowTap(vec3(p0.x, p1.y, z)) + 7.0 * olShadowTap(vec3(p1, z)) + w2.x * olShadowTap(vec3(p2.x, p1.y, z)))
      + w2.y * (w0.x * olShadowTap(vec3(p0.x, p2.y, z)) + 7.0 * olShadowTap(vec3(p1.x, p2.y, z)) + w2.x * olShadowTap(vec3(p2, z)))) / 144.0;
  }
  #endif
  /** Plane of the triangle under this pixel, on the side of the shading normal. */
  vec3 olFacet(vec3 wn) {
    vec3 f = inverseTransformDirection(cross(dFdx(vViewPosition), dFdy(vViewPosition)), viewMatrix);
    return dot(f, wn) < 0.0 ? -f : f; // unit length: three normalizes it
  }
  /**
   * Where cascade i is read for a point: xy atlas texels, z depth. The point steps off the plane of its triangle just as
   * far as the filter reaches down behind that plane: half its width, measured along both axes of the map. Then the
   * triangle never shades itself, however flat the light comes in. A depth bias big enough for that would open a gap
   * under every ledge.
   */
  vec3 olShadowPoint(int i, vec3 wp, vec3 n, float ndl, bool leafy, float texel, vec2 size) {
    float off;
    if (leafy) off = 1.6 * (0.4 + 0.6 * (1.0 - abs(ndl))) * (smoothstep(-0.4, -0.2, ndl) * 2.0 - 1.0); // loose leaves shade each other from all sides: a fixed distance, towards the light once they have turned away
    else {
      vec2 lean = abs((sunShadowMatrix[i] * vec4(n, 0.0)).xy) * size * texel; // the normal in the axes of the map
      off = (i == 0 ? uOmShadowBias.x : uOmShadowBias.y) * (lean.x + lean.y);
    }
    // Past the edge of the light a round body would throw the facets of its own back over the soft shade.
    float back = leafy ? texel * 1.4 : texel * (i == 0 ? 0.5 : 1.4) + (uOmShadowBias.z + 2.0 * texel) * smoothstep(0.04, -0.12, ndl);
    vec3 c = (sunShadowMatrix[i] * vec4(wp + n * (texel * off) + uSunDir * back, 1.0)).xyz;
    return vec3(c.xy * size, c.z);
  }
  /**
   * Cascaded sun shadow at wp: 1 = lit. wn is the shading normal. Desktop: 9 compares in the first cascade, 4 in the
   * others; phones: 4 in the near one, 1 in the far one.
   */
  float olSunShadow(vec3 wp, vec3 wn, float viewDepth) {
    if (!receiveShadow) return 1.0;
    // Loose leaves and grass have no plane worth following: their shading normal stands for the whole crown.
    bool leafy = uOmLight.y > 0.0;
    vec3 n = leafy ? wn : olFacet(wn);
    // Turned to the sun: as shaded, or as the triangle lies if that is less; the facets must not show in a soft shade.
    // (The furrows of bark and rock must not either: there the triangle alone counts.)
    float ndl = dot(n, uSunDir), turned = olRelief != 0.0 ? ndl : dot(wn, uSunDir);
    ndl = min(turned, ndl);
    // What faces away from the sun lies in the shade of its own body; the map need not be asked (and would only answer
    // with the ghosts of what stands behind a wall).
    float facing = leafy ? 1.0 : smoothstep(-0.5, -0.25, turned);
    if (facing <= 0.0) return 0.0;
    vec2 size = sunLightShadows[0].shadowMapSize, texel = 1.0 / size;
#ifdef OM_MOBILE
    vec4 c0 = sunShadowCascade[0], c1 = sunShadowCascade[1];
    float s0 = 1.0, s1 = 1.0;
    if (viewDepth < c0.y) {
      vec3 p = olShadowPoint(0, wp, n, ndl, leafy, c0.w, size);
      s0 = olShadowTent4(p.xy, p.z, texel);
    }
    if (viewDepth >= c0.z && viewDepth < c1.y) {
      vec3 p = olShadowPoint(1, wp, n, ndl, leafy, c1.w, size);
      p.xy *= texel;
      // The far box is the right half of the atlas; fade out towards its edge and the shadow distance.
      vec2 e = abs(vec2(p.x * 4.0 - 3.0, p.y * 2.0 - 1.0));
      float edge = max(e.x, e.y);
      if (edge < 0.985 && p.z < 1.0) s1 = mix(olShadowTap(p), 1.0, max(smoothstep(0.85, 0.98, edge), smoothstep(c1.z, c1.y, viewDepth)));
    }
    float shadow = mix(s0, s1, smoothstep(c0.z, c0.y, viewDepth));
#else
    float shadow = 1.0;
    // Back to front so each cascade's blend band can fade into the one behind it.
    for (int i = SUN_LIGHT_CASCADES - 1; i >= 0; i--) {
      vec4 c = sunShadowCascade[i];
      if (viewDepth >= c.x && viewDepth < c.y) {
        vec3 p = olShadowPoint(i, wp, n, ndl, leafy, c.w, size);
        float s = 1.0;
        vec2 e = abs(vec2((p.x * texel.x - float(i) / float(SUN_LIGHT_CASCADES)) * float(SUN_LIGHT_CASCADES) * 2.0 - 1.0, p.y * texel.y * 2.0 - 1.0));
        float edge = max(e.x, e.y);
        if (edge < 1.0 && p.z < 1.0) s = i == 0 && !leafy ? olShadowTent6(p.xy, p.z, texel) : olShadowTent4(p.xy, p.z, texel);
        // The kept far box surrounds the camera; wide corners of the view reach beyond it.
        if (i == SUN_LIGHT_CASCADES - 1) s = mix(s, 1.0, smoothstep(0.9, 0.98, edge));
        shadow = mix(s, shadow, smoothstep(c.z, c.y, viewDepth));
      }
    }
#endif
    // Toon: tighten the filtered edge a little so penumbrae read as soft lines, not blur. Flat light draws every step of
    // the map out along the wall, where a tight edge looks like the teeth of a comb: there it stays as soft as it is.
    return mix(shadow, smoothstep(0.1, 0.9, shadow), smoothstep(0.15, 0.5, ndl)) * facing;
  }
#else
  float olSunShadow(vec3 wp, vec3 wn, float viewDepth) { return 1.0; }
#endif

// Results of the key light, readable by material hooks after the light block.
float olSunVis;   // shadow x cloud, 0..1
float olKey;      // banded diffuse x visibility
vec3 olN;         // world normal
vec3 olV;         // world direction to the camera
`;

// Replaces lights_fragment_begin / maps / end.
const LIT_LIGHTS = /* glsl */ `
{
  vec3 albedo = diffuseColor.rgb;
  olN = normalize(inverseTransformDirection(normal, viewMatrix));
  olV = normalize(cameraPosition - vOmWorld);
  if (uOmSurf.z > 0.5) {
    // unlit: flat albedo (still fogged)
    reflectedLight.indirectDiffuse = albedo;
  } else {
    vec3 L = uSunDir;
    float ndl = dot(olN, L);
    #ifdef OM_MOBILE
    float wobble = 0.0;
    #else
    float wobble = (olNoise3(vOmLocal * 2.3 + vOmOrigin * 0.37) - 0.5) * uOmShade.w * 2.0;
    #endif
    float band = olDiffuse(ndl + wobble, uOmShade.x, OL_SOFTNESS, uOmShade.z);
    float shadow = olSunShadow(vOmWorld, olN, vViewPosition.z);
    float cloud = vOmCloud;
    olSunVis = shadow * cloud;
    olKey = band * olSunVis;

    // Hemisphere ambient with the shadow tint (constant luminance hue drift).
    vec3 hemi = mix(uAmbientGround, uAmbientSky, olN.y * 0.5 + 0.5);
    vec3 tint = mix(uShadowTint, uOmTint.rgb, uOmTint.w);
    vec3 tintN = min(tint / max(olLuma(tint), 1e-3), vec3(2.2));
    vec3 shade = mix(vec3(1.0), tintN, uOmSurf.w * (1.0 - olKey));
    // Leaves pass light around inside a crown: their shade never drops to black.
    if (uOmLight.y > 0.0) hemi *= 1.22;
    reflectedLight.indirectDiffuse += hemi * shade * BRDF_Lambert(albedo);

    vec3 direct = uSunColor * olKey;

    // Translucency: light through thin surfaces when looking towards the key light,
    // and some light on the far side of back-lit leaves. Survives inside canopies a bit.
    if (uOmLight.y > 0.0) {
      float toward = pow(clamp(dot(-olV, L), 0.0, 1.0), 4.0);
      float through = toward * 1.1 + clamp(-ndl, 0.0, 1.0) * 0.12;
      float vis = mix(0.35, 1.0, shadow) * cloud;
      direct += uSunColor * (uOmLight.y * through * vis) * (0.55 + 0.45 * albedo / max(olLuma(albedo), 0.05));
    }
    reflectedLight.directDiffuse += direct * BRDF_Lambert(albedo);

    // Rim: fresnel, biased to the sun side, softened in shadow.
    float fres = 1.0 - clamp(dot(olN, olV), 0.0, 1.0);
    float rim = smoothstep(0.55, 0.85, fres) * (0.3 + 0.7 * clamp(ndl * 0.6 + 0.5, 0.0, 1.0)) * mix(0.2, 1.0, olSunVis);
    reflectedLight.directDiffuse += uRimColor * uOmLight.x * rim * (albedo * 1.2 + 0.02);

    // Toon specular: one crisp highlight.
    if (uOmLight.z > 0.0) {
      vec3 H = normalize(L + olV);
      float sp = pow(clamp(dot(olN, H), 0.0, 1.0), uOmLight.w);
      reflectedLight.directDiffuse += uSunColor * uOmLight.z * smoothstep(0.42, 0.58, sp) * olKey * 0.25;
    }

    // OM_SURFACE

    // Point lights (view space): toon falloff, wrapped for translucent surfaces.
    #if NUM_POINT_LIGHTS > 0
    vec3 olGeo = -vViewPosition;
    vec3 olPoint = vec3(0.0);
    PointLight olPL;
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
      olPL = pointLights[ i ];
      olPoint += olPointLight(olPL.position - olGeo, olPL.color, olPL.distance, normal);
    }
    #pragma unroll_loop_end
    reflectedLight.directDiffuse += olPoint * BRDF_Lambert(albedo);
    #endif

    #ifdef OM_LIGHT_HOOK
    OM_LIGHT_HOOK
    #endif
  }
}
`;

// Only injected into faded programs (material.defines.OM_FADE, see applyLighting's `fade`).
const LIT_FADE = /* glsl */ `
#include <clipping_planes_fragment>
#ifdef OM_FADE
if (uOmFade.x > 0.0) {
  // Screen-door fade near the draw distance (per instance, so whole plants dissolve together).
  float olDist = distance(cameraPosition, vOmOrigin);
  float olA = 1.0 - smoothstep(uOmFade.x - uOmFade.y, uOmFade.x, olDist);
  float olIgn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (olA < 0.999 && olA <= olIgn) discard;
}
#endif
`;

const LIT_EMISSIVE = /* glsl */ `
#include <emissivemap_fragment>
if (uOmPulse.x > 0.0) totalEmissiveRadiance *= 1.0 + uOmPulse.x * sin(uTime * uOmPulse.y + olHash3(floor(vOmOrigin * 4.0)) * 6.2832);
`;

const LIT_PAINT = 'diffuseColor.rgb = olDetail(diffuseColor.rgb, vOmLocal + vOmOrigin * 0.37, inverseTransformDirection(normal, viewMatrix), uOmSurf.x, uOmSurf.y);';
const LIT_DETAIL = /* glsl */ `
${LIT_PAINT}
if (olRelief != 0.0) {
#ifdef OM_MOBILE
  float olNear = 1.0 - smoothstep(8.0, OL_NEAR_DETAIL * 0.7, vViewPosition.z);
#else
  float olNear = 1.0 - smoothstep(12.0, 34.0, vViewPosition.z);
#endif
  if (olNear > 0.0) normal = olBump(normal, -vViewPosition, olRelief * olNear * OL_RELIEF_SCALE);
}
#include <lights_toon_fragment>
`;
// Patterns of a surface stay on the resting model: they must not slide over somebody who walks. A creature may have
// parts without a surface: those take the painted detail of everything else.
const surfaceDetail = (perVertex) => /* glsl */ `
${perVertex ? `if (vOmSurface == 0) {
  ${LIT_PAINT.replace(' + vOmOrigin * 0.37', '')}
  olSurfA = olSurfB = olSurfC = vec4(0.0);
} else ` : ''}diffuseColor.rgb = olSurfacePaint(diffuseColor.rgb, vOmLocal * OL_PATTERN_SCALE);
${SURFACE_BUMP}
#include <lights_toon_fragment>
`;

const LIT_FOG = /* glsl */ `
outgoingLight = omGrade(omFog(outgoingLight, vOmWorld, cameraPosition));
#include <opaque_fragment>
`;

// three's shadow declarations, with the cascade count of the shader tier (shadows.js).
const shadowPars = () => ShaderChunk.shadowmap_pars_fragment.replace('#define SUN_LIGHT_CASCADES 2', `#define SUN_LIGHT_CASCADES ${cascadeCount()}`);

function replaceOrThrow(src, search, replacement, what) {
  if (!src.includes(search)) throw new Error(`lighting: cannot find ${search} in ${what} shader`);
  return src.replace(search, replacement);
}

const isFaded = (material) => material.defines?.OM_FADE !== undefined;

/**
 * Turn a MeshToonMaterial into an openmap lit material.
 *   key        program cache key (materials with the same key + three features share a program)
 *   lit        LIT_DEFAULTS overrides (bands, softness, rim, translucency, ...)
 *   uniforms   extra uniforms for the hooks
 *   vertex / fragment   [[search, replace], ...] applied BEFORE the lighting patch
 *   lightHook  GLSL run after the key light (can read olSunVis, olKey, olN, olV, albedo)
 *   surface    'vertex' (aRig.z / .w, creatures) or the number of a surface (surfaces.js): what the thing is made of
 *   fade       compile the screen-door fade (defines.OM_FADE, its own program; lit.fadeFar sets the distance)
 * Returns the material; its uniforms are material.userData.lit (see setLitUniforms).
 * The program carries the shader tier / flags (tier.js) that are set when it compiles.
 */
export function applyLighting(material, { key = 'om-lit', lit = {}, uniforms = {}, vertex = [], fragment = [], lightHook = '', surface = 0, fade = false } = {}) {
  const u = createLitUniforms(lit);
  if (surface) Object.assign(u, surfaceUniforms, { uOmSurface: { value: surface === 'vertex' ? 0 : surface } });
  material.fog = false; // omFog replaces three's fog
  material.userData.lit = u;
  material.userData.omLit = true;
  if (fade) material.defines = { ...material.defines, OM_FADE: '' };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sceneUniforms, shadowUniforms, u, uniforms);
    let vs = shader.vertexShader, fs = shader.fragmentShader;
    for (const [a, b] of vertex) vs = replaceOrThrow(vs, a, b, 'vertex');
    for (const [a, b] of fragment) fs = replaceOrThrow(fs, a, b, 'fragment');
    vs = replaceOrThrow(vs, '#include <common>', `${SCENE_GLSL}\n#include <common>`, 'vertex');
    vs = vs.replace('void main() {', `${LIT_VERTEX_PARS}${surface ? SURFACE_VERTEX_PARS : ''}\nvoid main() {\n  vOmLocal = position;${surface ? surfaceVertex(surface === 'vertex') : ''}`);
    vs = replaceOrThrow(vs, '#include <project_vertex>', LIT_VERTEX, 'vertex');
    fs = fs.replace('#include <shadowmap_pars_fragment>', shadowPars());
    fs = fs.replace('void main() {', `${LIT_FRAGMENT_PARS}\n#define OL_RELIEF_SCALE vOmScale\n#define OL_SOFTNESS ${surface ? 'max(uOmShade.y, olSurfC.w)' : 'uOmShade.y'}\n#define OL_PATTERN_SCALE ${surface === 'vertex' ? '1.0' : 'vOmScale'}\n${surface ? SURFACE_PARS : ''}\nvoid main() {`);
    if (isFaded(material)) fs = replaceOrThrow(fs, '#include <clipping_planes_fragment>', LIT_FADE, 'fragment');
    fs = replaceOrThrow(fs, '#include <emissivemap_fragment>', LIT_EMISSIVE, 'fragment');
    fs = replaceOrThrow(fs, '#include <lights_toon_fragment>', surface ? surfaceDetail(surface === 'vertex') : LIT_DETAIL, 'fragment');
    fs = replaceOrThrow(fs, '#include <lights_fragment_begin>', (surface ? LIT_LIGHTS.replace('olSunShadow(vOmWorld,', `olSunShadow(${SURFACE_SHADOW_AT},`) : LIT_LIGHTS).replace('// OM_SURFACE', surface ? SURFACE_LIGHT : '').replace('#ifdef OM_LIGHT_HOOK\n    OM_LIGHT_HOOK\n    #endif', lightHook), 'fragment');
    fs = fs.replace('#include <lights_fragment_maps>', '').replace('#include <lights_fragment_end>', '');
    fs = replaceOrThrow(fs, '#include <opaque_fragment>', LIT_FOG, 'fragment');
    fs = fs.replace('#include <fog_fragment>', '');
    const defines = defineBlock();
    shader.vertexShader = defines + vs;
    shader.fragmentShader = defines + fs;
  };
  material.customProgramCacheKey = () => `${key}${isFaded(material) ? '-fade' : ''}|${shaderKey()}`;
  material.needsUpdate = true;
  return material;
}

