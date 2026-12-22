// Stylised sky dome: gradient + horizon haze, sun / moon, stars and the clouds.
//
//   const sky = new Sky();
//   scene.add(sky.mesh);
//   sky.update(camera, dt);   // every frame: keeps the dome centred on the camera
//
// Everything is read from sceneUniforms (scene.js), so the sky follows the time of day and weather
// without any state of its own. Clouds come from one small baked atlas (skyNoise.js), a few fetches each:
//   cumulus   a layer at the cloud altitude (uCloudParams.w) whose masses are the smoothed shared cloud
//             field, so the shadows drifting over the terrain (omCloudShadow) sit under them. Each cloud is
//             a flat shaded base plus one or two slices of a sunlit body above it: flat bottoms, billowy tops
//   banks     rows of far cumulus standing on the horizon, on a cylinder around the viewer
//   cirrus    a few soft high wisps
//   blanket   overcast / storm: a closed layer with darker billows instead of the above
//
// SKY_GLSL needs SCENE_GLSL included before it and the uniforms of skyUniforms. It exposes
//   omSky(dir, origin, detail)    exactly the dome (detail 1), or without stars, banks and cirrus (0)
//   omSkyReflect(dir, origin)     the cheap sky for water: gradient, sun glow, one cloud fetch; no derivatives
//
// OM_MOBILE drops the middle cloud slice, the second bank row and the second star grid. Under
// OM_GRADE_FOLD (no post pass) the dome grades and dithers itself, and an analytic glow around the sun
// scaled by the grade's bloom stands in for the bloom pass.
//
// The dome is drawn after every other opaque object (RENDER_ORDER.sky) at the far plane with the
// depth test on, so its shader only runs on pixels nothing else covers.
import { BackSide, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { SCENE_GLSL, sceneUniforms } from './scene.js';
import { CLOUD_PERIOD } from './cloudField.js';
import { skyNoiseTexture } from './skyNoise.js';
import { RENDER_ORDER } from './order.js';
import { defineBlock, shaderKey } from './tier.js';

/** Uniforms SKY_GLSL needs besides sceneUniforms (the atlas is baked when a frame first uploads it). */
export const skyUniforms = { uSkyNoise: { get value() { return skyNoiseTexture(); } } };

export const SKY_GLSL = /* glsl */ `
uniform sampler2D uSkyNoise; // R billows, G wisps, B cloud masses (skyNoise.js)

// Curved cloud shell: rays hit a sphere of radius R + altitude, so the cloud layer reaches a
// finite horizon (~7 km) instead of stretching to infinity; overhead it is the flat plane
// that omCloudShadow assumes.
const float OM_SKY_R = 30000.0;
float omShellDist(vec3 dir, vec3 origin, float alt) {
  float r0 = OM_SKY_R + origin.y, r1 = OM_SKY_R + alt;
  float b = r0 * dir.y;
  return -b + sqrt(max(b * b - r0 * r0 + r1 * r1, 0.0));
}

/** Integer hash of a lattice cell: four independent values in [0, 1), exact on every GPU (pcg3d + mix). */
vec4 omSkyHash34(vec3 p) {
  highp uvec3 v = uvec3(ivec3(p)) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec4(v >> 8u, (v.x ^ (v.y * 1597334673u)) >> 8u) * (1.0 / 16777216.0);
}

/** Night air is teal, not violet: drifts a colour of the night sky towards a teal of the same brightness. */
vec3 omNightTint(vec3 c) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(c, l * vec3(0.3, 1.1, 2.1), 0.55 * uStars);
}

/** Gradient dome; near the horizon it becomes the fog colour so far terrain meets it seamlessly. */
vec3 omSkyGradient(vec3 d) {
  float h = d.y;
  float up = 1.0 - clamp(h, 0.0, 1.0);
  vec3 col = omNightTint(mix(uSkyHorizon, uSkyZenith, 1.0 - up * up * sqrt(up)));
  col = mix(col, omFogColor(d), exp(-max(h, 0.0) * 9.0));
  // Below the horizon: fogged far ground first, the dome's ground colour further down.
  return mix(col, uSkyGround, (1.0 - smoothstep(-0.4, -0.04, h)) * 0.85);
}

// Raw masses above this value carry a cloud (the same threshold omCloudField is centred on).
float omCloudThreshold() { return 1.01 - uCloudParams.y; }
// 0 = scattered cumulus, 1 = closed blanket (overcast, storm).
float omBlanket() { return smoothstep(0.7, 0.9, uCloudParams.y); }

/** Sunlit colour of a cloud: light 0..1 between the shade and the lit colour. */
vec3 omCloudColor(float light) { return omNightTint(mix(uCloudShade, uCloudColor, light)); }

/** Closed layer: lighter where it thins, darker billows underneath. uv = layer position in feature sizes. */
vec4 omBlanketLayer(vec2 uv, float up) {
  float wisp = texture(uSkyNoise, uv * 0.21).g, puff = texture(uSkyNoise, uv * 0.13 + wisp * 0.06).r;
  float light = 0.12 + 0.62 * smoothstep(0.36, 0.66, wisp) - 0.45 * (1.0 - smoothstep(0.68, 0.9, puff)) + 0.25 * (1.0 - up);
  return vec4(omCloudColor(clamp(light, 0.0, 1.0)), 1.0);
}

/**
 * Cumulus layer seen along d from origin: rgb = colour, a = coverage.
 * The base (z = 0) is the cloud mass itself, flat and shaded; the body above it is the same mass at
 * height z, eroded by billows. Seen from below at an angle the body appears above the base on screen.
 */
vec4 omCumulus(vec3 d, vec3 origin) {
  float S = uCloudParams.x, alt = uCloudParams.w;
  if (d.y < 0.005 || origin.y > alt) return vec4(0.0);
  float t = omShellDist(d, origin, alt);
  vec2 hit = origin.xz + d.xz * t + uCloudOffset;
  vec2 p = hit / S;
  const float M = ${(1 / CLOUD_PERIOD).toFixed(5)}; // masses: one texture = CLOUD_PERIOD feature sizes
  float blanket = omBlanket();
  float sd = max(dot(d, uSunDir), 0.0), sd2 = sd * sd, sd6 = sd2 * sd2 * sd2;
  float dayGlow = (1.0 - 0.6 * uStars) * smoothstep(-0.05, 0.25, uSunDir.y);
  // Fewer clouds overhead (open zenith), and only the bigger masses.
  float thr = omCloudThreshold() + 0.012 + 0.05 * smoothstep(0.3, 0.95, d.y);
  float soft = 0.1 + 0.4 * uCloudSoft + 0.25 * (1.0 - smoothstep(0.12, 0.35, d.y));
  vec2 sunXZ = normalize(uSunDir.xz + vec2(1e-4, 0.0));
  // How far (feature sizes) the ray drifts outward while it climbs through the body: about 130 m of height,
  // limited so that the slices of a small cloud never come apart.
  vec2 climb = d.xz * (0.26 / max(d.y, 0.55));

  // Base slice: the flat underside.
  float rag = texture(uSkyNoise, p * 0.47).r - 0.8;
  float m0 = texture(uSkyNoise, p * M).b;
  float T0 = (m0 - thr) * 14.0 + rag * 2.4;
  float a0 = smoothstep(-soft, soft, T0);
  float deep = smoothstep(0.1, 1.4, T0);
  vec3 col = omCloudColor(clamp(0.62 - 0.5 * deep, 0.0, 1.0));
  col += uSunDisc * (sd6 * 0.5 * (1.0 - deep) * dayGlow);
  float a = a0;

  // Body slices behind the base (further along the ray), back to front.
#ifdef OM_MOBILE
  const int SLICES = 1;
#else
  const int SLICES = 2;
#endif
  vec4 body = vec4(0.0); // premultiplied
  for (int k = SLICES; k >= 1; k--) {
    float z = float(k) / float(SLICES);
    vec2 q = p + climb * z;
    vec2 pu = q * 0.52 + z * 0.37;
    float puff = texture(uSkyNoise, pu).r;
    float sunPuff = texture(uSkyNoise, pu + sunXZ * 0.03).r;
    float m = texture(uSkyNoise, q * M).b;
    float T = (m - thr) * 14.0 + (puff - 0.78) * 3.8 - z * 0.5;
    float ak = smoothstep(-soft, soft, T);
    float lit = 0.78 + 0.16 * z + (puff - sunPuff) * 2.2 - 0.2 * (1.0 - smoothstep(0.62, 0.9, puff));
    vec3 ck = omCloudColor(clamp(lit, 0.0, 1.0));
    ck += uSunDisc * ((sd6 * 0.35 + sd6 * sd6 * sd6 * 0.7 * (1.0 - smoothstep(0.0, 0.9, T))) * dayGlow);
    body = vec4(ck * ak + body.rgb * (1.0 - ak), ak + body.a * (1.0 - ak));
  }
  float out_a = a + body.a * (1.0 - a);
  col = (col * a + body.rgb * (1.0 - a)) / max(out_a, 1e-3);

  if (blanket > 0.0) {
    vec4 b = omBlanketLayer(p, smoothstep(0.05, 0.6, d.y));
    col = mix(col, b.rgb, blanket);
    out_a = mix(out_a, 1.0, blanket);
  }
  // Distance haze: clouds melt into the horizon colour; the last degrees belong to the banks.
  float km = t * (1.0 / 6800.0);
  float hz = 1.0 - exp(-km * km * 2.2);
  col = mix(col, omFogColor(d), hz);
  return vec4(col, out_a * smoothstep(0.11, 0.28, d.y + 0.2 * blanket));
}

/**
 * Cumulus banks standing on the horizon: a cylinder around the viewer, so towers keep their upright
 * shape. row 0 = near and tall, 1 = farther, lower and paler.
 */
vec4 omCloudBank(vec3 d, float row) {
  vec2 c = d.xz / max(length(d.xz), 1e-3);
  vec2 side = vec2(-c.y, c.x);
  // The ring drifts very slowly through the noise, so the banks grow and dissolve.
  vec2 drift = uCloudOffset / uCloudParams.x * 0.004 + row * vec2(0.31, 0.57);
  float mass = texture(uSkyNoise, c * (0.17 + 0.05 * row) + drift).b;
  float grow = smoothstep(omCloudThreshold() - 0.13, omCloudThreshold() + 0.06, mass);
  float base = 0.032 + 0.018 * (1.0 - row) + 0.006 * mass;
  float height = (0.21 - 0.1 * row) * grow; // at most ~0.33 of elevation (see omSky)
  float h = d.y - base;
  float R = 1.75 + 0.9 * row;
  vec2 uv = c * R * (1.0 + d.y) + drift * 2.0;
  float puff = texture(uSkyNoise, uv).r;
  vec2 toSun = side * dot(side, uSunDir.xz) + c * max(uSunDir.y, 0.15);
  float sunPuff = texture(uSkyNoise, uv + toSun * 0.03).r;
  float T = (height - h) * 22.0 + (puff - 0.8) * 5.0 - 0.6;
  float edge = 0.12 + 0.4 * uCloudSoft;
  float a = smoothstep(-edge, edge, T) * smoothstep(-0.003, 0.004, h + (puff - 0.8) * 0.006) * smoothstep(0.0, 0.1, grow);
  float rise = clamp(h / max(height, 0.02), 0.0, 1.0);
  float lit = 0.3 + 0.6 * rise + (puff - sunPuff) * 1.6 - 0.12 * (1.0 - smoothstep(0.6, 0.85, puff));
  vec3 col = omCloudColor(clamp(lit, 0.0, 1.0));
  float sd = max(dot(d, uSunDir), 0.0), sd4 = sd * sd * sd * sd;
  col += uSunDisc * (sd4 * sd4 * (0.25 + 0.5 * (1.0 - smoothstep(0.0, 0.8, T))) * (1.0 - 0.7 * uStars) * smoothstep(-0.05, 0.1, uSunDir.y));
  // Paler towards the horizon and in the far row.
  col = mix(col, omFogColor(d), clamp(0.3 + 0.22 * row + 0.5 * exp(-max(d.y, 0.0) * 22.0), 0.0, 1.0));
  return vec4(col, a * (1.0 - omBlanket()) * 0.96);
}

/** High thin cirrus wisps, combed along the wind, drifting faster than the cumulus. */
vec4 omCirrus(vec3 d, vec3 origin) {
  float t = omShellDist(d, origin, uCloudParams.w * 3.2);
  vec2 xz = (origin.xz + d.xz * t + uCloudOffset * 1.8) * (1.0 / 15000.0);
  vec2 w = normalize(uWindDir + vec2(1e-4, 0.0));
  vec2 s = vec2(dot(xz, w), dot(xz, vec2(-w.y, w.x)));
  float patches = texture(uSkyNoise, s * 0.5 + 0.37).g;
  float n = texture(uSkyNoise, s * vec2(0.75, 2.4) + vec2(0.0, patches * 0.5)).g;
  float c = smoothstep(0.42, 0.74, n) * smoothstep(0.44, 0.62, patches);
  float amount = 0.42 * (1.0 - smoothstep(0.7, 0.85, uCloudParams.y));
  float km = t * (1.0 / 14000.0), hz = 1.0 - exp(-km * km * 2.0);
  float sd = max(dot(d, uSunDir), 0.0), sd4 = sd * sd * sd * sd;
  vec3 col = mix(omCloudColor(0.8), uSkyHorizon, 0.2) + uSunDisc * (sd4 * sd4 * 0.35);
  return vec4(mix(col, omFogColor(d), hz), c * amount * smoothstep(0.02, 0.2, d.y) * (1.0 - hz * 0.6));
}

/** One jittered star grid on the sphere: sc cells per unit, dens = share of cells with a star. */
float omStarGrid(vec3 d, float sc, float dens, float px, float size) {
  vec3 id = floor(d * sc);
  vec4 h = omSkyHash34(id);
  if (h.w > dens) return 0.0;
  vec3 v = (id + 0.25 + 0.5 * h.xyz) / sc - d;
  v -= d * dot(v, d);
  float mag = h.w / dens; // 0 = brightest
  float faint = (1.0 - mag) * (1.0 - mag);
  // Never wider than a pixel or two: a point of light, not a flake.
  float r2 = dot(v, v) / (px * px * size * (0.55 + 0.6 * faint * faint));
  float tw = 0.8 + 0.2 * sin(uTime * (0.8 + 1.7 * h.x) + h.y * 40.0);
  return exp(-r2) * (faint * faint * 1.1 + 0.16) * tw;
}

/** A calm starry sky: few points, most of them faint, and a soft milky way band. */
vec3 omStarField(vec3 d, float px) {
  float b = dot(d, vec3(0.3536, 0.6263, 0.6942)) * 4.0;
  float band = exp(-b * b);
  px = clamp(px, 1e-4, 0.0035);
  vec3 acc = vec3(0.86, 0.95, 1.0) * omStarGrid(d, 60.0, 0.02 + 0.02 * band, px, 0.8);
#ifndef OM_MOBILE
  acc += vec3(0.7, 0.86, 1.0) * (0.5 * omStarGrid(d, 130.0, 0.012 + 0.05 * band, px, 0.55));
#endif
  float neb = texture(uSkyNoise, d.xz / (abs(d.y) + 0.8) * 0.45).g;
  return acc + vec3(0.1, 0.24, 0.34) * (band * smoothstep(0.32, 0.72, neb) * 0.14);
}

/** Sun disc (moon disc at night, when the key light is the moon) and the free moon. */
vec3 omSkyLights(vec3 d, float px) {
  float night = smoothstep(0.3, 0.85, uStars);
  float e = 1.0 - dot(d, uSunDir); // ~ angle^2 / 2
  float rad = mix(0.032, 0.022, night);
  float r2 = rad * rad * 0.5;
  float aa = max(px * rad * 1.5, r2 * 0.08);
  float disc = (1.0 - smoothstep(r2 - aa, r2 + aa, e));
  float ang = sqrt(2.0 * max(e, 0.0));
  float glow = exp(-ang * mix(9.0, 22.0, night)) * mix(0.55, 0.35, night) + exp(-ang * 2.2) * mix(0.18, 0.06, night);
#ifdef OM_GRADE_FOLD
  // Stands in for the bloom pass: a soft veil around the disc, wide and warm at low sun.
  glow += (exp(-ang * 5.0) * 0.5 + exp(-ang * 1.6) * 0.16) * uGrade.w * (1.0 - 0.75 * night);
#else
  float ring = (ang - 0.2) / 0.03;
  glow += exp(-ring * ring) * 0.05 * (1.0 - night);
#endif
  // Moon surface: a couple of soft maria.
  vec2 mp = (d.xz - uSunDir.xz) / rad;
  float maria = smoothstep(0.45, 0.62, textureLod(uSkyNoise, mp * 0.07 + 0.2, 0.0).g) * 0.22 * night;
  vec3 col = uSunDisc * (disc * mix(2.4, 1.3, night) * (1.0 - maria) + glow);
  // Second moon direction (uMoonDir) when it is above the horizon: pale by day, bright by night.
  float md = 1.0 - dot(d, uMoonDir);
  const float MR2 = 0.022 * 0.022 * 0.5;
  float up = smoothstep(-0.02, 0.05, uMoonDir.y);
  float moon = (1.0 - smoothstep(MR2 * 0.85, MR2 * 1.15, md)) * mix(0.45, 1.2, uStars);
  float mglow = exp(-sqrt(2.0 * max(md, 0.0)) * 20.0) * 0.25 * uStars;
  return col + vec3(0.85, 0.9, 1.0) * ((moon + mglow) * up);
}

/**
 * The sky colour along direction d seen from origin.
 * detail: 1 = everything (dome), 0 = without banks, cirrus and stars.
 */
vec3 omSky(vec3 d, vec3 origin, float detail) {
  float px = length(fwidth(d));
  vec3 col = omSkyGradient(d);
  if (d.y < -0.03) return col + omSkyLights(d, 0.002) * 0.6;
  // Each layer only runs where it can be seen (it is fully transparent at both limits, so the undefined
  // mip level of the pixels next to a limit never shows).
  vec4 cu = vec4(0.0);
  if (d.y > 0.11 || omBlanket() > 0.0) cu = omCumulus(d, origin);
  // Clouds hide the discs and stars completely, even where they are hazed / translucent.
  float occ = 1.0 - min(cu.a * 1.6, 1.0);
  vec4 far = vec4(0.0);
  if (detail > 0.5 && d.y < 0.36) {
    far = omCloudBank(d, 0.0);
#ifndef OM_MOBILE
    vec4 far1 = omCloudBank(d, 1.0);
    float fa = far.a + far1.a * (1.0 - far.a);
    far = vec4((far.rgb * far.a + far1.rgb * far1.a * (1.0 - far.a)) / max(fa, 1e-3), fa);
#endif
    occ *= 1.0 - far.a;
  }
  col += omSkyLights(d, 0.002) * mix(1.0, occ, 0.85);
  if (detail > 0.5) {
    vec4 ci = d.y > 0.02 ? omCirrus(d, origin) : vec4(0.0);
    if (uStars > 0.003) {
      float vis = uStars * sqrt(uStars) * smoothstep(0.02, 0.3, d.y) * (1.0 - min(ci.a * 1.6, 1.0)) * occ;
      col += omStarField(d, px) * vis;
    }
    col = mix(col, ci.rgb, ci.a);
    col = mix(col, far.rgb, far.a);
  } else {
    col += vec3(0.012, 0.03, 0.045) * uStars;
  }
  return mix(col, cu.rgb, cu.a);
}

/**
 * The sky as still water shows it: gradient, sun / moon glow and the cloud masses, one fetch and no
 * derivatives (usable anywhere). The disc itself is left to the caller's sun glitter.
 */
vec3 omSkyReflect(vec3 d, vec3 origin) {
  vec3 col = omSkyGradient(d);
  float ang = sqrt(2.0 * max(1.0 - dot(d, uSunDir), 0.0));
  float glow = exp(-ang * 2.2), g3 = glow * glow * glow;
  col += uSunDisc * ((g3 * 0.5 + glow * 0.16) * (1.0 - 0.75 * uStars));
  float dy = max(d.y, 0.06);
  vec2 p = (origin.xz + d.xz * ((uCloudParams.w - origin.y) / dy) + uCloudOffset) / uCloudParams.x;
  vec2 n = textureLod(uSkyNoise, p * ${(1 / CLOUD_PERIOD).toFixed(5)}, 0.0).bg;
  float T = (n.x - omCloudThreshold()) * 12.0;
  float a = max(smoothstep(-0.7, 0.9, T), omBlanket()) * smoothstep(0.04, 0.22, d.y);
  vec3 cloud = omCloudColor(clamp(0.95 - 0.45 * smoothstep(0.2, 1.6, T) - 0.4 * omBlanket(), 0.0, 1.0));
  return mix(col, mix(cloud, omFogColor(d), 0.25), a * 0.7);
}
`;

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = modelViewMatrix * vec4(position, 0.0);
  gl_Position = (projectionMatrix * vec4(p.xyz, 1.0)).xyww;
}`;

const FRAG = /* glsl */ `
${SCENE_GLSL}
${SKY_GLSL}
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  gl_FragColor = vec4(omGrade(omSky(d, cameraPosition, 1.0)), 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += omDither(gl_FragCoord.xy);
}`;

/** Sky dome mesh driven by sceneUniforms. One draw call, the last opaque one. */
export class Sky {
  constructor({ segments = 32 } = {}) {
    this.material = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { ...sceneUniforms, ...skyUniforms },
      side: BackSide,
      depthTest: true, // z = w: passes only where nothing was drawn (LEQUAL against the cleared depth)
      depthWrite: false,
      fog: false,
    });
    this.material.onBeforeCompile = (shader) => {
      const defines = defineBlock();
      shader.vertexShader = defines + shader.vertexShader;
      shader.fragmentShader = defines + shader.fragmentShader;
    };
    this.material.customProgramCacheKey = () => `om-sky|${shaderKey()}`;
    this.mesh = new Mesh(new SphereGeometry(1, segments, segments / 2), this.material);
    this.mesh.name = 'sky';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = RENDER_ORDER.sky;
  }

  /** Keep the dome centred on the camera (the shader projects it onto the far plane). */
  update(camera, dt = 0) {
    this.mesh.position.copy(camera.position);
    this.mesh.scale.setScalar(Math.max(camera.near * 10, camera.far * 0.5));
    return this;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
