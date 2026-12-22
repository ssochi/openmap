// Scene-wide shader state: ONE set of uniforms shared by every material in the world
// (assets, terrain, grass, water, sky, post-processing), plus the GLSL that reads it.
//
// Rules of the contract:
//   - The Environment owns the values (it writes them every frame); shaders only read them.
//   - Colours are linear RGB already multiplied by their intensity.
//   - Every world-space effect (fog, cloud shadows) goes through the functions in SCENE_GLSL
//     so the ground, the water and the sky always agree.
//   - The cloud density is ONE texture fetch (cloudField.js bakes a tileable field once); the
//     uCloudField sampler is part of sceneUniforms, so every material that merges sceneUniforms
//     (lighting, terrain, grass, water, backdrop, sky, particles, post) gets it without changes.
//   - omGrade() / omDither() fold the post pipeline's colour grade into a material when the
//     OM_GRADE_FOLD flag is on (render/tier.js; phones run without a post pass). Without the flag
//     they are exact no-ops, so desktop frames are unchanged. setSceneGrade() feeds them.
import { Color, Vector2, Vector3, Vector4 } from 'three';
import { CLOUD_PERIOD, cloudFieldTexture } from './cloudField.js';

// Colour grade of the post composite (post.js NEUTRAL_GRADE): exposure x tint, saturation, contrast.
const NEUTRAL_GRADE = { exposure: 1, contrast: 1, saturation: 1, tint: '#ffffff', bloom: 0.15 };
/** Knee of the soft shoulder (post.js softShoulder K); setSceneGrade(false) moves it out of reach. */
export const GRADE_SHOULDER = 0.8;

/** Frequency of the small shadow patches relative to the cloud masses, and their threshold a - b * cover. */
export const CLOUD_PATCH = 5;
export const CLOUD_PATCH_LEVEL = [0.85, 0.72];

// The cloud field texture is baked on first use (the first frame that uploads uniforms, or
// prepareCloudField() during loading), not when this module is imported.
let cloudFieldOverride = null;
const cloudFieldUniform = {
  get value() { return cloudFieldOverride || cloudFieldTexture(); },
  set value(v) { cloudFieldOverride = v || null; },
};

export const sceneUniforms = {
  uTime: { value: 0 }, // seconds, drives wind / water / clouds
  uWindDir: { value: new Vector2(0.8, 0.6) }, // unit vector in XZ
  uWindStrength: { value: 1 },

  // Key light: the sun by day, the moon at night.
  uSunDir: { value: new Vector3(0.5, 0.74, -0.45).normalize() }, // world space, towards the light
  uSunColor: { value: new Color('#fff3d6').multiplyScalar(2.5) },
  // Hemisphere ambient.
  uAmbientSky: { value: new Color('#cfe8ff').multiplyScalar(1.5) },
  uAmbientGround: { value: new Color('#8fa36b').multiplyScalar(1.5) },
  // Stylisation.
  uShadowTint: { value: new Color('#8aa2d6') }, // colour that shaded areas drift towards (white = neutral)
  uRimColor: { value: new Color('#ffffff').multiplyScalar(0.25) },

  // Atmosphere: exponential height fog with sun in-scattering.
  uFogColor: { value: new Color('#bfe0f2') },
  uFogSunColor: { value: new Color('#fff1d0') }, // fog colour when looking towards the sun
  uFogParams: { value: new Vector4(0.0016, 0.012, 0, 0.92) }, // density /m, height falloff /m, base height, max opacity
  uFogStart: { value: 30 }, // metres of clear air in front of the camera before the fog starts

  // Clouds: one density field drives both the sky layer and the shadows on the ground.
  uCloudParams: { value: new Vector4(520, 0.46, 0.35, 900) }, // feature size (m), coverage 0..1, shadow strength 0..1, altitude (m)
  uCloudOffset: { value: new Vector2(0, 0) }, // metres the field has drifted (wind * time, set on the CPU)
  uCloudColor: { value: new Color('#ffffff') },
  uCloudShade: { value: new Color('#9db4d2') },
  uCloudField: cloudFieldUniform, // R8, one period of the raw field (cloudField.js), repeat-wrapped

  // Sky dome.
  uSkyZenith: { value: new Color('#2a7fdc') },
  uSkyHorizon: { value: new Color('#bfe3f6') },
  uSkyGround: { value: new Color('#9fc7d8') },
  uSunDisc: { value: new Color('#fff6dc') },
  uMoonDir: { value: new Vector3(-0.5, -0.74, 0.45).normalize() },
  uStars: { value: 0 }, // 0 = day, 1 = full night sky
  uCloudSoft: { value: 0 }, // 0 = crisp toon cumulus, 1 = soft painterly edges

  // Colour grade folded into materials (only read under OM_GRADE_FOLD; see setSceneGrade).
  uGradeMul: { value: new Color(1, 1, 1) }, // exposure x tint (linear)
  uGrade: { value: new Vector4(1, 1, GRADE_SHOULDER, NEUTRAL_GRADE.bloom) }, // saturation, contrast, shoulder knee, bloom
};

/** Uniform declarations + shared functions. Include once per shader stage that needs them. */
export const SCENE_GLSL = /* glsl */ `
uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;
uniform vec3 uSunDir, uSunColor, uAmbientSky, uAmbientGround, uShadowTint, uRimColor;
uniform vec3 uFogColor, uFogSunColor;
uniform vec4 uFogParams;
uniform float uFogStart;
uniform vec4 uCloudParams;
uniform vec2 uCloudOffset;
uniform vec3 uCloudColor, uCloudShade;
uniform sampler2D uCloudField;
uniform vec3 uSkyZenith, uSkyHorizon, uSkyGround, uSunDisc, uMoonDir;
uniform float uStars, uCloudSoft;
uniform vec3 uGradeMul;
uniform vec4 uGrade;

/** PCG integer hash (exact on every GPU, unlike sin hashes; cloudField.js pcg() is its twin). */
uint omPcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
/** Hash of a lattice key (x + y * 1597334677, wrapping) to [0, 1) with 24 bits. */
float scHashKey(uint k) { return float(omPcg(k) >> 8u) * (1.0 / 16777216.0); }
/** Hash of an integer lattice point p (whole numbers) to [0, 1). */
float scHash(vec2 p) {
  uvec2 q = uvec2(ivec2(p));
  return scHashKey(q.x + q.y * 1597334677u);
}
/** Value noise on the integer lattice (smoothstep interpolation); the 4 corner keys share one product. */
float scNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  uvec2 q = uvec2(ivec2(i));
  uint k = q.x + q.y * 1597334677u;
  return mix(mix(scHashKey(k), scHashKey(k + 1u), f.x), mix(scHashKey(k + 1597334677u), scHashKey(k + 1597334678u), f.x), f.y);
}
float scFbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * scNoise(p); p = p * 2.03 + vec2(17.3, 9.1); a *= 0.5; }
  return s;
}

const float OM_CLOUD_PERIOD = ${CLOUD_PERIOD.toFixed(1)}; // feature sizes per texture period

/** Raw cloud density above xz (0..1, before the coverage threshold): ONE fetch from the baked field.
 *  The drift offset is wrapped to one period here, so hours of wind never cost float precision. */
float omCloudRaw(vec2 xz) {
  float k = 1.0 / (uCloudParams.x * OM_CLOUD_PERIOD);
  return textureLod(uCloudField, xz * k + fract(uCloudOffset * k), 0.0).r;
}

/** Cloud density 0..1 above the world position xz (the field drifts with uCloudOffset). */
float omCloudField(vec2 xz) {
  return smoothstep(0.86 - uCloudParams.y, 1.16 - uCloudParams.y, omCloudRaw(xz));
}

/** Shadow patches of single clouds, 0..1: the same field at ${CLOUD_PATCH.toFixed(1)} times the frequency with firm edges, denser below the
 *  big masses, so a view over the land always holds sunlit and shaded ground. */
float omCloudPatches(vec2 xz, float mass) {
  float k = ${CLOUD_PATCH.toFixed(1)} / (uCloudParams.x * OM_CLOUD_PERIOD);
  float c = ${CLOUD_PATCH_LEVEL[0].toFixed(3)} - ${CLOUD_PATCH_LEVEL[1].toFixed(3)} * uCloudParams.y - 0.07 * mass;
  return smoothstep(c - 0.035, c + 0.045, textureLod(uCloudField, xz * k + fract(uCloudOffset * k), 0.0).r);
}

/** Sunlight multiplier from drifting cloud shadows: 1 = clear, 1 - strength = under a cloud. */
float omCloudShadow(vec3 worldPos) {
  // Shift along the sun direction so the shadow of a cloud lies where the sun would cast it.
  vec2 xz = worldPos.xz + uSunDir.xz * ((uCloudParams.w - worldPos.y) / max(uSunDir.y, 0.15));
  return 1.0 - uCloudParams.z * omCloudPatches(xz, omCloudField(xz));
}

/** Fog amount 0..1 between the camera and a world position (exponential height fog). */
float omFogAmount(vec3 worldPos, vec3 camPos) {
  vec3 d = worldPos - camPos;
  float dist = max(length(d) - uFogStart, 0.0);
  float k = uFogParams.y;
  float h0 = camPos.y - uFogParams.z;
  float dy = d.y;
  // Integral of exp(-k * height) along the ray.
  float t = k * dy;
  float integral = abs(t) > 1e-4 ? (1.0 - exp(-t)) / t : 1.0;
  float optical = uFogParams.x * dist * exp(-k * h0) * integral;
  return min(uFogParams.w, 1.0 - exp(-optical));
}

/** Fog colour for a view direction (unit, camera -> point): warmer towards the sun. */
vec3 omFogColor(vec3 viewDir) {
  float s = max(dot(viewDir, uSunDir), 0.0);
  return mix(uFogColor, uFogSunColor, s * s * s * 0.7);
}

/** Apply the atmosphere to a lit colour (linear in, linear out). The blend happens in a
 *  perceptual (gamma 2) space, like painted haze: dark saturated colours do not wash out first. */
vec3 omFog(vec3 color, vec3 worldPos, vec3 camPos) {
  vec3 d = worldPos - camPos;
  vec3 c = mix(sqrt(max(color, vec3(0.0))), sqrt(omFogColor(normalize(d))), omFogAmount(worldPos, camPos));
  return c * c;
}

/** Soft shoulder of the post composite (post.js softShoulder) with the knee K as a parameter. */
vec3 omSoftShoulder(vec3 c, float K) {
  float m = max(max(c.r, c.g), c.b);
  if (m <= K) return c;
  float mm = K + (1.0 - K) * (1.0 - exp(-(m - K) / (1.0 - K)));
  vec3 hue = c * (mm / m);
  vec3 per = K + (1.0 - K) * (1.0 - exp(-max(c - K, 0.0) / (1.0 - K)));
  per = mix(c, per, step(K, c));
  return mix(hue, per, smoothstep(0.85, 1.25, m));
}

/** The post composite's colour grade (exposure x tint, saturation, contrast, soft shoulder) folded
 *  into a material: linear in, linear out, call it last before the sRGB conversion. Identity unless
 *  OM_GRADE_FOLD is defined (then post must be off). Values come from setSceneGrade(). */
vec3 omGrade(vec3 col) {
#ifdef OM_GRADE_FOLD
  col *= uGradeMul;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = max(mix(vec3(l), col, uGrade.x), 0.0);
  col = 0.18 * pow(col / 0.18 + 1e-6, vec3(uGrade.y));
  col = omSoftShoulder(col, uGrade.z);
#endif
  return col;
}

/** The folded grade's triangular dither (+-1 LSB of an 8-bit target, as the post composite adds):
 *  add it after the sRGB conversion, e.g. gl_FragColor.rgb += omDither(gl_FragCoord.xy).
 *  0 unless OM_GRADE_FOLD is defined. */
float omDither(vec2 fragCoord) {
#ifdef OM_GRADE_FOLD
  float a = fract(52.9829189 * fract(dot(fragCoord, vec2(0.06711056, 0.00583715))));
  float b = fract(52.9829189 * fract(dot(fragCoord.yx * 1.37 + 17.0, vec2(0.06711056, 0.00583715))));
  return (a + b - 1.0) / 255.0;
#else
  return 0.0;
#endif
}
`;

const _c = new Color();
const lin = (hex, k = 1) => _c.set(hex).clone().multiplyScalar(k);

/** Unit direction towards a light from elevation above the horizon / azimuth clockwise from north (-Z), degrees. */
export function directionFromAngles(elevation, azimuth, target = new Vector3()) {
  const e = (elevation * Math.PI) / 180, a = (azimuth * Math.PI) / 180;
  return target.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize();
}

/**
 * Write a preset (see presets.js) into sceneUniforms. Sun direction: elevation above the
 * horizon and azimuth clockwise from north (-Z), both in degrees. An optional `p.moon`
 * ({ elevation, azimuth }, set by timeofday.js) places the moon; otherwise it is opposite the sun.
 * The preset's `grade` feeds the folded grade (setSceneGrade), the same grade post.setGrade(env.grade)
 * applies, so the fold follows the time of day without extra wiring.
 */
export function setSceneFromPreset(p) {
  const u = sceneUniforms;
  directionFromAngles(p.sun.elevation, p.sun.azimuth, u.uSunDir.value);
  u.uSunColor.value.copy(lin(p.sun.color, p.sun.intensity));
  u.uAmbientSky.value.copy(lin(p.ambient.sky, p.ambient.intensity));
  u.uAmbientGround.value.copy(lin(p.ambient.ground, p.ambient.intensity));
  u.uShadowTint.value.set(p.shade.tint);
  u.uRimColor.value.copy(lin(p.shade.rim, p.shade.rimStrength));
  u.uFogColor.value.set(p.fog.color);
  u.uFogSunColor.value.set(p.fog.sunColor);
  u.uFogParams.value.set(p.fog.density, p.fog.heightFalloff, p.fog.base, p.fog.max);
  u.uCloudParams.value.set(p.clouds.scale, p.clouds.cover, p.clouds.shadow, p.clouds.altitude);
  u.uCloudColor.value.set(p.clouds.color);
  u.uCloudShade.value.set(p.clouds.shade);
  u.uSkyZenith.value.set(p.sky.zenith);
  u.uSkyHorizon.value.set(p.sky.horizon);
  u.uSkyGround.value.set(p.sky.ground);
  u.uSunDisc.value.set(p.sky.sunDisc);
  u.uStars.value = p.sky.stars;
  u.uCloudSoft.value = p.clouds.soft ?? 0;
  if (p.moon) directionFromAngles(p.moon.elevation, p.moon.azimuth, u.uMoonDir.value);
  else u.uMoonDir.value.copy(u.uSunDir.value).negate();
  setSceneGrade(p.grade);
  return u;
}

const lastGrade = { exposure: NaN, contrast: NaN, saturation: NaN, tint: null, bloom: NaN, off: null };

/**
 * Colour grade for omGrade() (materials under OM_GRADE_FOLD), the same descriptor post.setGrade()
 * takes: { exposure, contrast, saturation, tint (sRGB hex / CSS colour), bloom }; missing keys are
 * neutral, as in post.js. false / null = no grade at all (no soft shoulder either). Cheap to call
 * every frame: no allocation, and the tint is only parsed when a value changes.
 */
export function setSceneGrade(grade) {
  const u = sceneUniforms;
  const off = grade === false || grade === null;
  const g = off || !grade ? NEUTRAL_GRADE : grade;
  const exposure = g.exposure ?? 1, contrast = g.contrast ?? 1, saturation = g.saturation ?? 1;
  const tint = g.tint ?? NEUTRAL_GRADE.tint, bloom = g.bloom ?? NEUTRAL_GRADE.bloom;
  const L = lastGrade;
  if (L.off === off && L.exposure === exposure && L.contrast === contrast && L.saturation === saturation && L.tint === tint && L.bloom === bloom) return u;
  u.uGradeMul.value.set(tint).multiplyScalar(exposure); // hex is sRGB -> Color stores linear (as post's uTint)
  u.uGrade.value.set(saturation, contrast, off ? 1e4 : GRADE_SHOULDER, off ? 0 : bloom);
  L.off = off; L.exposure = exposure; L.contrast = contrast; L.saturation = saturation; L.tint = tint; L.bloom = bloom;
  return u;
}
