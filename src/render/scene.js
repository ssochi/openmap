// Scene-wide shader state: ONE set of uniforms shared by every material in the world
// (assets, terrain, grass, water, sky, post-processing), plus the GLSL that reads it.
//
// Rules of the contract:
//   - The Environment owns the values (it writes them every frame); shaders only read them.
//   - Colours are linear RGB already multiplied by their intensity.
//   - Every world-space effect (fog, cloud shadows) goes through the functions in SCENE_GLSL
//     so the ground, the water and the sky always agree.
import { Color, Vector2, Vector3, Vector4 } from 'three';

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

  // Sky dome.
  uSkyZenith: { value: new Color('#2a7fdc') },
  uSkyHorizon: { value: new Color('#bfe3f6') },
  uSkyGround: { value: new Color('#9fc7d8') },
  uSunDisc: { value: new Color('#fff6dc') },
  uMoonDir: { value: new Vector3(-0.5, -0.74, 0.45).normalize() },
  uStars: { value: 0 }, // 0 = day, 1 = full night sky
  uCloudSoft: { value: 0 }, // 0 = crisp toon cumulus, 1 = soft painterly edges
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
uniform vec3 uSkyZenith, uSkyHorizon, uSkyGround, uSunDisc, uMoonDir;
uniform float uStars, uCloudSoft;

float scHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float scNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(scHash(i), scHash(i + vec2(1.0, 0.0)), f.x), mix(scHash(i + vec2(0.0, 1.0)), scHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float scFbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * scNoise(p); p = p * 2.03 + vec2(17.3, 9.1); a *= 0.5; }
  return s;
}

/** Cloud density 0..1 above the world position xz (the field drifts with uCloudOffset). */
float omCloudField(vec2 xz) {
  vec2 p = (xz + uCloudOffset) / uCloudParams.x;
  float n = scFbm(p) * 0.75 + scFbm(p * 0.37 + 5.0) * 0.5;
  return smoothstep(1.0 - uCloudParams.y - 0.12, 1.0 - uCloudParams.y + 0.18, n / 1.17 + 0.02);
}

/** Sunlight multiplier from drifting cloud shadows: 1 = clear, 1 - strength = under a cloud. */
float omCloudShadow(vec3 worldPos) {
  // Shift along the sun direction so the shadow of a cloud lies where the sun would cast it.
  vec2 xz = worldPos.xz + uSunDir.xz * ((uCloudParams.w - worldPos.y) / max(uSunDir.y, 0.15));
  return 1.0 - uCloudParams.z * omCloudField(xz);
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
  return u;
}
