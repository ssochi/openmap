// Stylised sky dome: gradient + horizon haze, sun / moon, stars and two cloud layers.
//
//   const sky = new Sky();
//   scene.add(sky.mesh);
//   sky.update(camera, dt);   // every frame: keeps the dome centred on the camera
//
// Everything is read from sceneUniforms (scene.js), so the sky follows the time of day and
// weather without any state of its own. The cumulus layer is shaped by omCloudField at the
// cloud altitude (uCloudParams.w), the same field omCloudShadow uses on the ground, so the
// shadows drifting over the terrain sit under the clouds drawn here.
//
// SKY_GLSL exposes omSky(dir, origin, detail) so other shaders (the water reflection) can
// evaluate exactly the same sky. It needs SCENE_GLSL included before it.
//
// The dome is drawn after every other opaque object (RENDER_ORDER.sky) at the far plane with the
// depth test on, so its expensive shader only runs on pixels nothing else covers.
import { BackSide, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { SCENE_GLSL, sceneUniforms } from './scene.js';
import { RENDER_ORDER } from './order.js';
import { defineBlock, shaderKey } from './tier.js';

export const SKY_GLSL = /* glsl */ `
// Curved cloud shell: rays hit a sphere of radius R + altitude, so the cloud layer reaches a
// finite horizon (~7 km) instead of stretching to infinity; overhead it is the flat plane
// that omCloudShadow assumes.
const float OM_SKY_R = 30000.0;
float omShellDist(vec3 dir, vec3 origin, float alt) {
  float r0 = OM_SKY_R + origin.y, r1 = OM_SKY_R + alt;
  float b = r0 * dir.y;
  return -b + sqrt(max(b * b - r0 * r0 + r1 * r1, 0.0));
}

// Integer hashes of lattice cells (integer-valued inputs), uniform in [0, 1): exact on every GPU.
float omSkyHash3(vec3 p) {
  highp uvec3 q = uvec3(ivec3(p)) * uvec3(1597334673u, 3812015801u, 2798796415u);
  return float(((q.x ^ q.y ^ q.z) * 1597334673u) >> 8u) * (1.0 / 16777216.0);
}
vec2 omSkyHash2(vec2 p) {
  highp uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u);
  q = (q.x ^ q.y) * uvec2(1597334673u, 3812015801u);
  return vec2(q >> 8u) * (1.0 / 16777216.0);
}
/** Three independent values per cell (pcg3d, Jarzynski & Olano 2020). */
vec3 omSkyHash33(vec3 p) {
  highp uvec3 v = uvec3(ivec3(p)) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v >> 8u) * (1.0 / 16777216.0);
}

/** Gradient dome; near the horizon it becomes the fog colour so far terrain meets it seamlessly. */
vec3 omSkyGradient(vec3 d) {
  float h = d.y;
  vec3 col = mix(uSkyHorizon, uSkyZenith, 1.0 - pow(1.0 - clamp(h, 0.0, 1.0), 2.5));
  vec3 fogc = omFogColor(d);
  col = mix(col, fogc, exp(-max(h, 0.0) * 9.0));
  // Below the horizon: fogged far ground first, the dome's ground colour further down.
  col = mix(col, uSkyGround, smoothstep(-0.04, -0.4, h) * 0.85);
  return col;
}

/** Puffy cells for cumulus edges: x = bulge height 0..1, yz = smoothed bulge normal in xz. */
vec3 omPuffs(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float best = 0.0; vec2 n = vec2(0.0); float wsum = 1e-4;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 h = omSkyHash2(i + g);
    vec2 o = g + 0.5 + 0.85 * (h - 0.5) - f;
    float r = 0.6 + 0.5 * h.y;
    float d2 = dot(o, o) / (r * r);
    float b = sqrt(max(1.0 - d2, 0.0));
    best = max(best, b);
    float w = b * b * b * b;
    n += -o / r * w; wsum += w;
  }
  return vec3(best, n / wsum);
}

// Cumulus body height at a point of the layer, z = height inside the layer 0 (base) .. 1 (top):
// the shared field decides where clouds are, round puffs scallop the outline, and denser parts
// tower higher. x = body height minus threshold (> 0 inside), yz = bulge normal in xz.
vec3 omCumulusBody(vec2 xz, float z, float far, float detail) {
  float f = omCloudField(xz);
  vec2 q = (xz + uCloudOffset) / (uCloudParams.x * 0.2);
  vec3 pa = omPuffs(q + z * 3.7);
  vec3 pb = detail > 0.5 ? omPuffs(q * 2.3 + 7.1 + z * 5.1) : vec3(0.55, 0.0, 0.0);
  float bulge = mix(pa.x * 0.7 + pb.x * 0.3, 0.55, far);
  float H = f * 1.1 + (bulge - 0.55) * 0.62 * (1.0 - far) - z * 0.36;
  return vec3(H - 0.42, mix(pa.yz, pb.yz, 0.35));
}

/**
 * Cumulus layer seen along d from origin: rgb = colour, a = coverage.
 * detail 1 = full (bulges, sun-side lighting, towering sides near the horizon),
 * 0 = cheap (reflections).
 */
vec4 omCumulus(vec3 d, vec3 origin, float detail) {
  if (d.y < -0.01 || origin.y > uCloudParams.w) return vec4(0.0);
  float alt = uCloudParams.w;
  float t = omShellDist(d, origin, alt);
  vec2 xz = origin.xz + d.xz * t;
  // Level of detail from the screen footprint of a puff: fade bulges before they alias.
  vec2 fq = fwidth(xz / (uCloudParams.x * 0.2));
  float far = smoothstep(0.1, 0.45, max(fq.x, fq.y));
  vec2 sunXZ = normalize(uSunDir.xz + vec2(1e-4, 0.0));
  vec3 B = omCumulusBody(xz, 0.0, far, detail);
  float T = B.x;
  float fw = fwidth(T); // taken before any branch (derivatives need uniform flow)
  float soft = max(fw * 1.2, 0.02) + 0.06 * far + 0.12 * (1.0 - detail) + 0.3 * smoothstep(0.7, 0.95, uCloudParams.y) + 0.3 * uCloudSoft;
  float low = 1.0 - smoothstep(0.02, 0.4, d.y); // near the horizon we see the sunlit sides
  float sd = max(dot(d, uSunDir), 0.0);
  float sunUp = smoothstep(-0.05, 0.25, uSunDir.y);
  float hz = 1.0 - exp(-pow(t / 6800.0, 2.0) * 2.6);
  float fade = smoothstep(-0.01, 0.06, d.y);

  // Towering sides: near the horizon the ray crosses the layer's thickness over a long
  // stretch, so two more slices (mid, top) show cloud walls with sunlit tops behind the bases.
  vec4 side = vec4(0.0);
  if (detail > 0.5 && d.y < 0.5) {
    float thick = 320.0;
    for (int k = 2; k >= 1; k--) {
      float z = float(k) * 0.5;
      float tk = omShellDist(d, origin, alt + thick * z);
      vec2 xk = origin.xz + d.xz * tk;
      vec3 Bk = omCumulusBody(xk, z, far, 0.0);
      float ak = smoothstep(-soft, soft, Bk.x) * low;
      float lk = 0.72 + 0.28 * z + 0.25 * dot(Bk.yz, sunXZ) - 0.3 * smoothstep(0.1, 0.5, Bk.x) * (1.0 - z);
      vec3 ck = mix(uCloudShade, uCloudColor, clamp(lk, 0.0, 1.0));
      ck += uSunDisc * pow(sd, 6.0) * 0.5 * sunUp * (1.0 - 0.6 * uStars);
      side = vec4(ck * ak + side.rgb * (1.0 - ak), ak + side.a * (1.0 - ak)); // premultiplied, back to front
    }
  }

  float a = smoothstep(-soft, soft, T);
  vec3 col = vec3(1.0);
  if (a > 0.001) {
    float sideTerm = dot(B.yz, sunXZ) * 0.5;
    float macro = 0.0;
    if (detail > 0.5) {
      float f0 = omCloudField(xz), fs = omCloudField(xz + sunXZ * uCloudParams.x * 0.12);
      macro = clamp((f0 - fs) * 2.5, -0.5, 0.5);
    }
    // Shaded base: a rounded region inset from the outline, pushed away from the sun.
    float inset = T - 0.34 + sideTerm * 0.3 * (1.0 - far) + macro * 0.45 - low * 0.22;
    float blanket = smoothstep(0.7, 0.95, uCloudParams.y);
    float ss = max(fw * 1.8, 0.03) + 0.15 * far + 0.1 * (1.0 - detail) + 0.25 * blanket + 0.3 * uCloudSoft;
    float shadeMask = smoothstep(-ss, ss, inset);
    float deep = smoothstep(0.25, 0.9, T);
    float light = 1.0 - 0.5 * shadeMask - 0.22 * deep * shadeMask + 0.12 * sideTerm * (1.0 - shadeMask);
    // Overcast: a continuous blanket, lighter where it thins, darker billows underneath.
    vec2 bq = (xz + uCloudOffset) / (uCloudParams.x * 0.45);
    float billow = scFbm(bq) * 0.7 + scNoise(bq * 3.1) * 0.3;
    float blanketLight = 0.2 + 0.6 * smoothstep(0.32, 0.7, billow) + 0.25 * low;
    light = mix(light, blanketLight, blanket);
    light = clamp(mix(light, 0.7, far * 0.4), 0.0, 1.0);
    col = mix(uCloudShade, uCloudColor, light);
    // Silver lining towards the sun through the thin edges.
    float rim = (1.0 - smoothstep(0.0, 0.25 + blanket, T)) * (1.0 - 0.7 * blanket) * (pow(sd, 6.0) * 0.9 + pow(sd, 40.0) * 1.2) * sunUp;
    col += uSunDisc * rim * (1.0 - 0.6 * uStars);
  }
  // Bases in front of the walls behind them.
  float outa = a + side.a * (1.0 - a);
  if (outa <= 0.001) return vec4(0.0);
  vec3 outc = (col * a + side.rgb * (1.0 - a)) / outa;
  // Distance haze: clouds melt into the horizon colour.
  outc = mix(outc, omFogColor(d), hz);
  return vec4(outc, outa * fade * (1.0 - hz * 0.35));
}

/** High thin cirrus streaks, stretched along the wind, drifting faster than the cumulus. */
vec4 omCirrus(vec3 d, vec3 origin) {
  if (d.y < 0.0) return vec4(0.0);
  float alt = uCloudParams.w * 3.2;
  float t = omShellDist(d, origin, alt);
  vec2 xz = origin.xz + d.xz * t + uCloudOffset * 1.8;
  vec2 w = normalize(uWindDir + vec2(1e-4, 0.0));
  vec2 s = vec2(dot(xz, w) / 2600.0, dot(xz, vec2(-w.y, w.x)) / 520.0);
  s.x += scNoise(s * vec2(0.6, 0.9)) * 0.8;
  float n = scFbm(s + vec2(31.0, 3.0));
  float band = smoothstep(0.35, 0.6, scNoise(s * 0.3 + 11.0)); // cirrus comes in patches
  float c = smoothstep(0.5, 0.78, n) * band;
  float amount = 0.55 * (1.0 - smoothstep(0.75, 0.95, uCloudParams.y));
  float hz = 1.0 - exp(-pow(t / 14000.0, 2.0) * 2.0);
  vec3 col = mix(mix(uCloudShade, uCloudColor, 0.75), uSkyHorizon, 0.2) + uSunDisc * pow(max(dot(d, uSunDir), 0.0), 8.0) * 0.4;
  col = mix(col, omFogColor(d), hz);
  return vec4(col, c * amount * smoothstep(0.0, 0.12, d.y) * (1.0 - hz * 0.6));
}

/** Stars: a stable jittered grid on the sphere, denser along a milky way band. */
vec3 omStarField(vec3 d, float px) {
  vec3 N = normalize(vec3(0.35, 0.62, 0.7));
  float band = exp(-pow(dot(d, N) / 0.2, 2.0));
  vec3 acc = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float sc = k == 0 ? 90.0 : 190.0;
    vec3 p = d * sc;
    vec3 id = floor(p);
    float h = omSkyHash3(id + float(k) * 17.0);
    float dens = (k == 0 ? 0.035 : 0.025) + band * (k == 0 ? 0.08 : 0.3);
    if (h > dens) continue;
    vec3 o = omSkyHash33(id) * 0.6 + 0.2;
    vec3 v = (id + o) / sc - d;
    v -= d * dot(v, d);
    float r = length(v) / max(px, 1e-5);
    float mag = h / dens; // 0 = brightest
    float size = mix(1.15, 0.55, mag);
    float tw = 0.75 + 0.25 * sin(uTime * (1.3 + 2.0 * fract(h * 91.0)) + h * 400.0);
    vec3 tint = mix(vec3(1.0, 0.86, 0.72), vec3(0.75, 0.85, 1.0), fract(h * 37.0));
    acc += tint * exp(-r * r / (size * size)) * (pow(1.0 - mag, 3.0) * 1.6 + 0.12) * tw * (k == 0 ? 1.0 : 0.55);
  }
  // Faint nebulous glow of the band.
  float neb = scFbm(d.xz / (abs(d.y) + 0.6) * 4.0 + 3.0);
  acc += vec3(0.32, 0.36, 0.55) * band * smoothstep(0.35, 0.75, neb) * 0.22;
  return acc;
}

/** Sun disc (moon disc at night, when the key light is the moon) and the free moon. */
vec3 omSkyLights(vec3 d, float px) {
  vec3 col = vec3(0.0);
  float night = smoothstep(0.3, 0.85, uStars);
  float sd = dot(d, uSunDir);
  float e = 1.0 - sd; // ~ angle^2 / 2
  float rad = mix(0.032, 0.022, night);
  float r2 = rad * rad * 0.5;
  float aa = max(px * rad * 1.5, r2 * 0.08);
  float disc = smoothstep(r2 + aa, r2 - aa, e);
  float ang = sqrt(2.0 * max(e, 0.0));
  float glow = exp(-ang * mix(9.0, 22.0, night)) * mix(0.55, 0.35, night) + exp(-ang * 2.2) * mix(0.18, 0.06, night);
  float halo = exp(-pow((ang - 0.2) / 0.03, 2.0)) * 0.05 * (1.0 - night);
  // Moon surface: a couple of soft maria.
  vec3 tx = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
  vec3 ty = cross(tx, uSunDir);
  vec2 mp = vec2(dot(d, tx), dot(d, ty)) / rad;
  float maria = smoothstep(0.45, 0.7, scNoise(mp * 2.2 + 4.0)) * 0.22 * night;
  col += uSunDisc * (disc * mix(2.4, 1.3, night) * (1.0 - maria) + glow + halo);
  // Second moon direction (uMoonDir) when it is above the horizon: pale by day, bright by night.
  float md = 1.0 - dot(d, uMoonDir);
  float mr2 = 0.022 * 0.022 * 0.5;
  float moon = smoothstep(mr2 * 1.15, mr2 * 0.85, md) * smoothstep(-0.02, 0.05, uMoonDir.y);
  float mglow = exp(-sqrt(2.0 * max(md, 0.0)) * 20.0) * 0.25 * uStars * smoothstep(-0.02, 0.05, uMoonDir.y);
  col += vec3(0.85, 0.9, 1.0) * (moon * mix(0.45, 1.2, uStars) + mglow);
  return col;
}

/**
 * The sky colour along direction d seen from origin.
 * detail: 1 = everything (dome), 0 = cheap version without bulges / stars (reflections).
 */
vec3 omSky(vec3 d, vec3 origin, float detail) {
  vec3 col = omSkyGradient(d);
  float px = 0.002;
  vec4 cu = omCumulus(d, origin, detail);
  vec4 ci = detail > 0.5 ? omCirrus(d, origin) : vec4(0.0);
  // Clouds hide the discs and stars completely, even where they are hazed / translucent.
  float occ = 1.0 - min(cu.a * 1.6, 1.0);
  col += omSkyLights(d, px) * mix(1.0, occ, 0.85);
  if (detail > 0.5 && uStars > 0.003) {
    px = length(fwidth(d));
    float vis = uStars * sqrt(uStars) * smoothstep(-0.02, 0.18, d.y) * (1.0 - min(ci.a * 1.6, 1.0)) * occ;
    col += omStarField(d, px) * vis;
  } else {
    col += vec3(0.04, 0.05, 0.09) * uStars;
  }
  col = mix(col, ci.rgb, ci.a);
  col = mix(col, cu.rgb, cu.a);
  return col;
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
  gl_FragColor = vec4(omSky(d, cameraPosition, 1.0), 1.0);
  #include <colorspace_fragment>
}`;

/** Sky dome mesh driven by sceneUniforms. One draw call, the last opaque one. */
export class Sky {
  constructor({ segments = 32 } = {}) {
    this.material = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { ...sceneUniforms },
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
