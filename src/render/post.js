// Post-processing pipeline: one scene render into a linear HalfFloat target, then a handful of hand-rolled
// full-screen passes. Every effect is subtle by default and can be
// switched off on its own.
//
//   const post = createPost(renderer, scene, camera, { quality: 'high' });
//   post.render(dt)                       // instead of renderer.render(scene, camera)
//   post.setSize(innerWidth, innerHeight) // on resize
//   post.setQuality('medium')             // low | gallery | medium | high | ultra
//   post.setGrade(PRESETS.sunset.grade)   // exposure, contrast, saturation, tint, bloom
//   post.set({ outline: 0.6, ao: 0 })     // per-effect overrides (kept across setQuality)
//
// Frame graph (high):
//   scene ──► sceneRT (HalfFloat, MSAA up to msaaPixels, DepthTexture); the post mask is drawn last, inside the same render
//   depth ──► AO (half res) ──► bilateral blur (half res, stores AO + linear depth)
//   colour ─► bloom prefilter (¼) ──► downsample chain (… 1/32) ──► tent upsample (additive)
//   colour+depth ─► light shafts (¼ res, radial blur from the sun, sky pixels only)
//   colour ─► half-res copy for depth of field (only with ?dof)
//   composite: DOF, AO (tinted), outlines (from depth), bloom, shafts, grade, tone curve,
//              vignette, linear→sRGB ONCE, dither ──► ldrRT (8 bit, already sRGB)
//   FXAA ──► canvas
// Nothing runs that nobody reads: medium (no AO / outlines / shafts) has no depth texture, no stencil and no
// mask, its scene target is R11F_G11F_B10F (half the bytes), and above ~0.35 MP it has no MSAA either. Without
// outlines the composite does the FXAA itself, on the scene colour: scene, 5 bloom passes, composite.
// The drawing buffer never grows with the screen: postPixelRatio() keeps every level within its maxPixels.
// The pipeline never re-renders the scene: depth comes from the DepthTexture of sceneRT.
import {
  AdditiveBlending, AlwaysStencilFunc, BufferAttribute, BufferGeometry, Color, CustomBlending, DepthStencilFormat,
  DepthTexture, EqualStencilFunc, HalfFloatType, KeepStencilOp, LinearFilter, Matrix4, Mesh, NoBlending,
  NotEqualStencilFunc, OneFactor, OrthographicCamera, RGBFormat, RGFormat, RedFormat, ReplaceStencilOp, SRGBColorSpace, ShaderMaterial,
  UnsignedByteType, UnsignedInt101111Type, UnsignedInt248Type, Vector2, Vector3, Vector4, WebGLRenderTarget, ZeroFactor,
} from 'three';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { sceneUniforms, SCENE_GLSL } from './scene.js';

/**
 * Effect settings per quality level. Numbers are strengths (0 = off):
 *   outline  ink strength 0..1        ao       occlusion strength 0..2
 *   bloom    multiplier on grade.bloom shafts   light-shaft strength 0..1
 *   msaa     samples on the scene target (0 = off)   fxaa  true/false
 *   msaaPixels  largest target (pixels) that still gets the level's MSAA (an explicit msaa override always does)
 *   bloomLevels  steps of the bloom pyramid, the first at 1/4 resolution (more = a wider glare)
 *   grade    colour grade + tone curve (false = plain linear→sRGB)
 *   vignette 0..1   dither true/false   dof  focus distance in metres (0 = off)
 *   aoSamples, aoScale (resolution divisor)
 *   pixelRatio, maxPixels  limits of the drawing buffer, applied by whoever owns the renderer: postPixelRatio()
 */
export const QUALITY = {
  low: { post: false, pixelRatio: 1, maxPixels: 2.1e6 },
  gallery: { msaa: 4, fxaa: true, grade: true, bloom: 0, ao: 0, outline: 0, shafts: 0, vignette: 0.1, dither: true, dof: 0, pixelRatio: 2, maxPixels: 4e6 },
  medium: { msaa: 4, msaaPixels: 350000, bloomLevels: 3, fxaa: true, grade: true, bloom: 1, ao: 0, outline: 0, shafts: 0, vignette: 0.14, dither: true, dof: 0, pixelRatio: 1.5, maxPixels: 2.6e6 },
  high: { msaa: 4, msaaPixels: 2.1e6, bloomLevels: 4, fxaa: true, grade: true, bloom: 1, ao: 1, outline: 0.6, shafts: 0.3, vignette: 0.14, dither: true, dof: 0, aoSamples: 12, aoScale: 2, pixelRatio: 2, maxPixels: 4e6 },
  ultra: { msaa: 4, msaaPixels: 8.4e6, bloomLevels: 4, fxaa: true, grade: true, bloom: 1, ao: 1, outline: 0.6, shafts: 0.3, vignette: 0.14, dither: true, dof: 0, aoSamples: 16, aoScale: 2, pixelRatio: 2, maxPixels: 8e6 },
};
QUALITY.shot = QUALITY.high;

/** Below this many buffer pixels per CSS pixel the picture gets visibly soft: very large windows may exceed maxPixels. */
export const MIN_PIXEL_RATIO = 0.7;

/**
 * Pixel ratio of the renderer for a quality level: the device's, within the level's pixelRatio and pixel budget.
 *   level          key of QUALITY
 *   width, height  CSS size of the canvas
 *   deviceRatio    window.devicePixelRatio
 */
export function postPixelRatio(level, width, height, deviceRatio = 1) {
  const { pixelRatio = 2, maxPixels = Infinity } = QUALITY[level] || QUALITY.high;
  const top = Math.min(deviceRatio > 0 ? deviceRatio : 1, pixelRatio);
  const budget = Math.sqrt(maxPixels / Math.max(1, width * height));
  return Math.min(top, Math.max(MIN_PIXEL_RATIO, budget));
}

/** Effect keys that can be overridden individually (URL params use the same names). */
export const EFFECT_KEYS = ['outline', 'ao', 'bloom', 'shafts', 'msaa', 'fxaa', 'grade', 'vignette', 'dither', 'dof', 'aoSamples', 'aoScale', 'debug'];

// Glare: grade.bloom (0.05 storm .. 0.4 night) x this is the share of the bright parts added back at every
// level; each wider level counts BLOOM_SPREAD of the one below it.
const BLOOM_GAIN = 1.4, BLOOM_SPREAD = 0.85;
const BLOOM_DOWN = Array.from({ length: 8 }, (_, i) => `bloomDown${i}`), BLOOM_UP = Array.from({ length: 8 }, (_, i) => `bloomUp${i}`);

const NEUTRAL_GRADE = { exposure: 1, contrast: 1, saturation: 1, tint: '#ffffff', bloom: 0.15 };

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const DEPTH_GLSL = /* glsl */ `
uniform sampler2D tDepth;
uniform float uNear, uFar;
uniform mat4 uProjInv;
float rawDepth(vec2 uv) { return texture2D(tDepth, uv).x; }
float linZ(float raw) { return uNear * uFar / (uFar - raw * (uFar - uNear)); }
vec3 viewPos(vec2 uv, float raw) { vec4 p = uProjInv * vec4(vec3(uv, raw) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
`;

// ---------------------------------------------------------------- ambient occlusion
const AO_FRAG = /* glsl */ `
${DEPTH_GLSL}
uniform sampler2D tColor; // alpha = post mask (0 on grass / small plants)
uniform vec2 uTexel;      // full-res depth texel
uniform vec2 uProjScale;  // projection[0][0], projection[1][1]
uniform float uRadius, uMaxUv;
varying vec2 vUv;
#ifndef SAMPLES
#define SAMPLES 12
#endif
// The depth texture is point-sampled: reconstruct positions at full-res texel centres, or the
// half-texel mismatch tilts grazing surfaces and paints bands.
vec2 snapUv(vec2 uv) { return (floor(uv / uTexel) + 0.5) * uTexel; }
void main() {
  vec2 uv0 = snapUv(vUv);
  float raw = rawDepth(uv0);
  if (raw >= 1.0) { gl_FragColor = vec4(1.0); return; }
  vec3 p = viewPos(uv0, raw);
  vec3 pl = viewPos(uv0 - vec2(uTexel.x, 0.0), rawDepth(uv0 - vec2(uTexel.x, 0.0)));
  vec3 pr = viewPos(uv0 + vec2(uTexel.x, 0.0), rawDepth(uv0 + vec2(uTexel.x, 0.0)));
  vec3 pd = viewPos(uv0 - vec2(0.0, uTexel.y), rawDepth(uv0 - vec2(0.0, uTexel.y)));
  vec3 pu = viewPos(uv0 + vec2(0.0, uTexel.y), rawDepth(uv0 + vec2(0.0, uTexel.y)));
  // Normal from the smoother side on each axis (keeps silhouettes clean).
  vec3 dx = abs(pr.z - p.z) < abs(p.z - pl.z) ? pr - p : p - pl;
  vec3 dy = abs(pu.z - p.z) < abs(p.z - pd.z) ? pu - p : p - pd;
  vec3 n = normalize(cross(dx, dy));
  if (dot(n, p) > 0.0) n = -n;
  // Depth roughness: alpha-cut foliage and grass give noisy depth; AO there only flickers.
  float z = -p.z;
  float rough = (abs(pl.z + pr.z - 2.0 * p.z) + abs(pu.z + pd.z - 2.0 * p.z)) / (z * 0.004 * max(1.0, z * 0.05) + 0.02);
  float conf = 1.0 - smoothstep(1.0, 6.0, rough);

  vec2 rUv = min(vec2(uRadius) * uProjScale * 0.5 / z, vec2(uMaxUv));
  // Far away the radius shrinks below a few pixels: AO turns into noise there, fade it out.
  conf *= smoothstep(3.0, 8.0, rUv.y / uTexel.y) * (1.0 - smoothstep(250.0, 500.0, z));
  // 4x4 interleaved rotation pattern; the blur pass averages it away.
  vec2 fc = mod(floor(gl_FragCoord.xy), 4.0);
  float idx = fc.x + fc.y * 4.0;
  float ang = idx * 2.399963;
  float jit = fract(idx * 0.618034 + 0.31);
  float occ = 0.0;
  float r2 = uRadius * uRadius;
  for (int i = 0; i < SAMPLES; i++) {
    float t = (float(i) + jit) / float(SAMPLES);
    float a = ang + float(i) * 2.399963;
    vec2 uv = snapUv(uv0 + vec2(cos(a), sin(a)) * rUv * (0.1 + 0.9 * t));
    float sraw = rawDepth(uv);
    vec3 v = viewPos(uv, sraw) - p;
    float d2 = dot(v, v);
    float fall = max(0.0, 1.0 - d2 / r2);
    float solid = texture2D(tColor, uv).a; // grass blades do not occlude
    // The z-scaled height bias ignores depth-quantisation terraces on far, flat ground.
    occ += max((dot(n, v) - 0.001 * z) * inversesqrt(d2 + 1e-4) - 0.2, 0.0) * fall * solid;
  }
  occ = clamp(occ / float(SAMPLES) * 2.4 * conf, 0.0, 1.0) * mix(0.35, 1.0, texture2D(tColor, vUv).a);
  gl_FragColor = vec4(1.0 - occ, 0.0, 0.0, 1.0);
}`;

const AO_BLUR_FRAG = /* glsl */ `
${DEPTH_GLSL}
uniform sampler2D tAO;
uniform vec2 uAOTexel;
varying vec2 vUv;
void main() {
  float zc = linZ(rawDepth(vUv));
  float sum = 0.0, wsum = 0.0;
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    vec2 uv = vUv + (vec2(float(i), float(j)) - 1.5) * uAOTexel;
    float z = linZ(rawDepth(uv));
    float w = max(0.0, 1.0 - abs(z - zc) / (zc * 0.04 + 0.05));
    sum += texture2D(tAO, uv).r * w;
    wsum += w;
  }
  gl_FragColor = vec4(wsum > 0.0 ? sum / wsum : 1.0, zc, 0.0, 1.0);
}`;

// ---------------------------------------------------------------- bloom
const BLOOM_PRE_FRAG = /* glsl */ `
uniform sampler2D tColor;
uniform vec2 uTexel;      // source texel
uniform float uThreshold, uKnee;
varying vec2 vUv;
vec3 tap(vec2 o) { return min(texture2D(tColor, vUv + o * uTexel).rgb, vec3(16.0)); }
void main() {
  vec3 c = (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.25;
  float br = max(max(c.r, c.g), c.b);
  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 1e-4);
  float w = max(soft, br - uThreshold) / max(br, 1e-4);
  gl_FragColor = vec4(c * w, 1.0);
}`;

const DOWN_FRAG = /* glsl */ `
uniform sampler2D tColor;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tColor, vUv).rgb * 4.0;
  c += texture2D(tColor, vUv + vec2(-1.0, -1.0) * uTexel).rgb;
  c += texture2D(tColor, vUv + vec2(1.0, -1.0) * uTexel).rgb;
  c += texture2D(tColor, vUv + vec2(-1.0, 1.0) * uTexel).rgb;
  c += texture2D(tColor, vUv + vec2(1.0, 1.0) * uTexel).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;

const UP_FRAG = /* glsl */ `
uniform sampler2D tColor;
uniform vec2 uTexel;
uniform float uWeight;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tColor, vUv).rgb * 4.0;
  c += (texture2D(tColor, vUv + vec2(-1.0, 0.0) * uTexel).rgb + texture2D(tColor, vUv + vec2(1.0, 0.0) * uTexel).rgb
      + texture2D(tColor, vUv + vec2(0.0, -1.0) * uTexel).rgb + texture2D(tColor, vUv + vec2(0.0, 1.0) * uTexel).rgb) * 2.0;
  c += texture2D(tColor, vUv + vec2(-1.0, -1.0) * uTexel).rgb + texture2D(tColor, vUv + vec2(1.0, -1.0) * uTexel).rgb
     + texture2D(tColor, vUv + vec2(-1.0, 1.0) * uTexel).rgb + texture2D(tColor, vUv + vec2(1.0, 1.0) * uTexel).rgb;
  gl_FragColor = vec4(c / 16.0 * uWeight, 1.0);
}`;

// ---------------------------------------------------------------- light shafts
const SHAFT_FRAG = /* glsl */ `
uniform sampler2D tColor, tDepth;
uniform vec2 uSunUv;
uniform float uAspect, uThreshold;
varying vec2 vUv;
#define STEPS 24
void main() {
  vec2 delta = (uSunUv - vUv) * (0.85 / float(STEPS));
  // Each ray starts at its own fraction of a step: small gaps in foliage are found instead of stepped over.
  vec2 uv = vUv - delta * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 sum = vec3(0.0);
  float decay = 1.0;
  for (int i = 0; i < STEPS; i++) {
    uv += delta;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
    float sky = step(0.99999, texture2D(tDepth, uv).x);
    vec3 c = texture2D(tColor, uv).rgb;
    float br = max(max(c.r, c.g), c.b);
    sum += max(c - uThreshold, 0.0) * (sky * decay);
    decay *= 0.947;
  }
  vec2 d = (vUv - uSunUv) * vec2(uAspect, 1.0);
  float glow = exp(-dot(d, d) * 5.0);
  gl_FragColor = vec4(sum / float(STEPS) * glow, 1.0);
}`;

// ---------------------------------------------------------------- composite + grade
const COMPOSITE_FRAG = /* glsl */ `
${SCENE_GLSL}
${DEPTH_GLSL}
uniform sampler2D tColor, tAO, tBloom, tShafts, tHalf;
uniform vec2 uTexel, uAOTexel;
uniform mat4 uCamWorld;
uniform vec3 uCamPos;
uniform float uAO, uOutline, uBloom, uShafts, uVignette, uDither, uAspect, uOutlineFar;
uniform float uDofFocus, uDofRange;
uniform float uExposure, uContrast, uSaturation;
uniform vec3 uTint;
uniform float uFrame;
varying vec2 vUv;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

vec3 softShoulder(vec3 c) {
  // Identity below K; above it the brightest channel is compressed and the colour scaled
  // with it (keeps hue and saturation), very hot values drift towards white.
  const float K = 0.8;
  float m = max(max(c.r, c.g), c.b);
  if (m <= K) return c;
  float mm = K + (1.0 - K) * (1.0 - exp(-(m - K) / (1.0 - K)));
  vec3 hue = c * (mm / m);
  vec3 per = K + (1.0 - K) * (1.0 - exp(-max(c - K, 0.0) / (1.0 - K)));
  per = mix(c, per, step(K, c));
  return mix(hue, per, smoothstep(0.85, 1.25, m));
}

vec3 toSRGB(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

#ifdef USE_FXAA
/** Perceived brightness of a scene colour, close enough to the graded one for finding edges. */
float SampleLuminance(sampler2D tex, vec2 uv) { return sqrt(min(dot(texture2D(tex, uv).rgb, vec3(0.3, 0.59, 0.11)) * uExposure, 1.0)); }
//FXAA
#endif

void main() {
#ifdef USE_FXAA
  vec4 src = ApplyFXAA(tColor, uTexel, vUv);
#else
  vec4 src = texture2D(tColor, vUv);
#endif
  vec3 col = src.rgb;
  float mask = src.a; // 1 = normal surface, 0 = masked (grass, small plants): no outlines
#ifdef USE_DEPTH
  float raw = rawDepth(vUv);
  bool sky = raw >= 1.0;
  float z = linZ(raw);
  float fogAmt = 1.0;
  float dbgAO = 1.0, dbgEdge = 0.0;
  if (!sky) {
    vec3 wp = (uCamWorld * vec4(viewPos(vUv, raw), 1.0)).xyz;
    fogAmt = omFogAmount(wp, uCamPos);
  }
#else
  float dbgAO = 1.0, dbgEdge = 0.0;
#endif

#ifdef USE_DOF
  {
    float coc = sky ? 1.0 : smoothstep(0.0, 1.0, abs(z - uDofFocus) / (uDofFocus * uDofRange));
    vec3 b = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398 + 0.4;
      b += texture2D(tHalf, vUv + vec2(cos(a), sin(a)) * uTexel * 2.5 * vec2(1.0, 1.0)).rgb;
    }
    b = mix(texture2D(tHalf, vUv).rgb, b / 8.0, 0.6);
    col = mix(col, b, coc);
  }
#endif

#ifdef USE_AO
  if (!sky) {
    // Depth-aware upsample of the half-res AO (no halos across silhouettes).
    vec2 st = vUv / uAOTexel - 0.5;
    vec2 f = fract(st);
    vec2 base = (floor(st) + 0.5) * uAOTexel;
    float ao = 0.0, wsum = 0.0;
    for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
      vec2 o = vec2(float(i), float(j));
      vec2 s = texture2D(tAO, base + o * uAOTexel).rg;
      vec2 bw = mix(1.0 - f, f, o);
      float w = bw.x * bw.y * max(1e-3, 1.0 - abs(s.g - z) / (z * 0.03 + 0.03));
      ao += s.r * w;
      wsum += w;
    }
    ao = ao / wsum;
    float k = clamp((1.0 - ao) * uAO * 1.25, 0.0, 1.0) * (1.0 - fogAmt);
    dbgAO = 1.0 - k;
    // Multiply towards the scene's shadow tint (darkened) instead of grey.
    vec3 tint = uShadowTint * 0.55;
    col *= mix(vec3(1.0), tint, k);
  }
#endif

#ifdef USE_OUTLINE
  if (!sky) {
    vec2 t = uTexel * max(1.0, 1.0 / (uTexel.y * 900.0));
    float zl = linZ(rawDepth(vUv - vec2(t.x, 0.0)));
    float zr = linZ(rawDepth(vUv + vec2(t.x, 0.0)));
    float zd = linZ(rawDepth(vUv - vec2(0.0, t.y)));
    float zu = linZ(rawDepth(vUv + vec2(0.0, t.y)));
    // Silhouette: this pixel is in front of a neighbour (lines sit on the object, never on the sky).
    float gap = max(max(zl, zr), max(zd, zu)) - z;
    float sil = smoothstep(0.12, 0.45, gap / z) * smoothstep(0.4, 2.0, gap);
    // Crease: 1/z is linear across a plane, so its second difference marks folds.
    float iz = 1.0 / z;
    float lap = max(abs(1.0 / zl + 1.0 / zr - 2.0 * iz), abs(1.0 / zd + 1.0 / zu - 2.0 * iz)) / iz;
    float crease = smoothstep(0.02, 0.06, lap) * 0.4;
    float edge = max(sil, crease) * mask * mask * (1.0 - smoothstep(uOutlineFar * 0.25, uOutlineFar, z)) * (1.0 - fogAmt * 0.8);
    if (edge > 0.004) { // few pixels
    // Busy-ness: a ring of 8 taps 3 px out, classified nearer / same / farther. A clean edge
    // splits the ring into two arcs (2 transitions); grass, leaf cards and thin reeds give many
    // transitions -> fade lines there so they never sparkle or blacken thin blades.
    float st[8];
    float trans = 0.0, nearer = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398;
      float zz = linZ(rawDepth(vUv + vec2(cos(a), sin(a)) * t * 3.0));
      float rel = (zz - z) / z;
      st[i] = rel < -0.04 ? -1.0 : rel > 0.04 ? 1.0 : 0.0;
      nearer += step(rel, -0.04);
    }
    for (int i = 0; i < 8; i++) trans += step(0.5, abs(st[i] - st[(i + 1) - 8 * ((i + 1) / 8)]));
    float busy = max(smoothstep(2.5, 4.5, trans), smoothstep(0.5, 2.5, nearer));
    // 1 px thin features (both opposite neighbours behind): keep only a hint.
    float thin = max(step(0.04, (zl - z) / z) * step(0.04, (zr - z) / z), step(0.04, (zu - z) / z) * step(0.04, (zd - z) / z));
    busy = max(busy, thin * 0.7);
    edge *= 1.0 - busy;
    }
    dbgEdge = edge * uOutline;
    vec3 ink = uShadowTint * vec3(0.32, 0.34, 0.42);
    col = mix(col, col * ink, clamp(edge * uOutline, 0.0, 1.0));
  }
#endif

#ifdef USE_BLOOM
  col += texture2D(tBloom, vUv).rgb * uBloom;
#endif
#ifdef USE_SHAFTS
  col += texture2D(tShafts, vUv).rgb * uShafts;
#endif

#ifdef USE_GRADE
  col *= uExposure * uTint;
  float l = dot(col, LUMA);
  col = max(mix(vec3(l), col, uSaturation), 0.0);
  col = 0.18 * pow(col / 0.18 + 1e-6, vec3(uContrast));
  col = softShoulder(col);
  vec2 vd = (vUv - 0.5) * vec2(uAspect, 1.0);
  col *= 1.0 - uVignette * smoothstep(0.25, 1.0, dot(vd, vd) * 1.6);
#endif

#if DEBUG == 1
  col = vec3(dbgAO);
#elif DEBUG == 2
  col = vec3(1.0 - dbgEdge);
#elif DEBUG == 3
  col = texture2D(tBloom, vUv).rgb * uBloom * 4.0;
#elif DEBUG == 4
  col = texture2D(tShafts, vUv).rgb * uShafts * 4.0;
#endif
  vec3 outc = toSRGB(col);
  // Triangular dither of +-1 LSB kills banding in the sky gradient.
  float n = ign(gl_FragCoord.xy + uFrame * 5.588238) + ign(gl_FragCoord.yx * 1.37 + 17.0) - 1.0;
  outc += n * uDither / 255.0;
  gl_FragColor = vec4(outc, 1.0);
}`;

const MASK_FRAG = /* glsl */ `
uniform float uValue;
void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, uValue); }`;

// Gentler FXAA than the stock settings: skip low-contrast texture detail (grass, foliage
// paint strokes) and halve sub-pixel blending so the toon textures stay crisp.
const FXAA_FRAG = FXAAShader.fragmentShader
  .replace('_ContrastThreshold = 0.0312', '_ContrastThreshold = 0.05')
  .replace('_RelativeThreshold = 0.063', '_RelativeThreshold = 0.125')
  .replace('_SubpixelBlending = 1.0', '_SubpixelBlending = 0.5');
/** Its functions without the inputs, the luminance and main(), for the composite. */
const FXAA_FUNCTIONS = (() => {
  const a = FXAA_FRAG.indexOf('#define EDGE_STEP_COUNT'), b = FXAA_FRAG.indexOf('float SampleLuminance('), c = FXAA_FRAG.indexOf('float SampleLuminance(', b + 1);
  return `${FXAA_FRAG.slice(a, b)}\n${FXAA_FRAG.slice(c, FXAA_FRAG.indexOf('void main()'))}`;
})();

function fullScreenTriangle() {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  return g;
}

function passMaterial(fragmentShader, uniforms, extra = {}) {
  return new ShaderMaterial({
    vertexShader: VERT, fragmentShader, uniforms,
    depthTest: false, depthWrite: false, toneMapped: false, blending: NoBlending, ...extra,
  });
}

function target(w, h, type = HalfFloatType, extra = {}) {
  const rt = new WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, ...extra });
  rt.texture.generateMipmaps = false;
  return rt;
}

/**
 * Create the post pipeline.
 * options: { quality: 'high', grade: {...}, getSunDir: () => Vector3 (world, towards the sun), ...effect overrides }
 * Returns { render(dt), setSize(w, h), setQuality(level), setGrade(grade), set(overrides), enabled, passes, settings, stats }.
 */
export function createPost(renderer, scene, camera, options = {}) {
  const gl = renderer.getContext();
  const maxSamples = renderer.capabilities.maxSamples || 0;
  const quad = new Mesh(fullScreenTriangle());
  quad.frustumCulled = false;
  const quadCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new Vector2(1, 1);
  const getSunDir = options.getSunDir || (() => sceneUniforms.uSunDir.value);

  const overrides = {};
  for (const k of EFFECT_KEYS) if (options[k] !== undefined && options[k] !== null) overrides[k] = options[k];
  let level = options.quality || 'high';
  let s = {}; // effective settings
  const grade = { ...NEUTRAL_GRADE };
  let tintSet = null;

  // --- render targets (allocated lazily by setSize / configure)
  let sceneRT = null, aoRT = null, aoBlurRT = null, shaftRT = null, ldrRT = null, halfRT = null;
  let bloomRTs = [];
  let targetKey = ''; // what the current targets were allocated for
  let needDepth = false, needMask = false, foldFxaa = false;
  // Three channels in 32 bits where nobody reads alpha; the extension that makes half floats renderable includes it.
  const packed = renderer.extensions?.has('EXT_color_buffer_float') ? { type: UnsignedInt101111Type, format: RGBFormat } : { type: HalfFloatType };

  const depthU = () => ({ tDepth: { value: null }, uNear: { value: 0.1 }, uFar: { value: 1000 }, uProjInv: { value: new Matrix4() } });
  const aoMat = passMaterial(AO_FRAG, { ...depthU(), tColor: { value: null }, uTexel: { value: new Vector2() }, uProjScale: { value: new Vector2() }, uRadius: { value: 2.2 }, uMaxUv: { value: 0.08 } });
  const aoBlurMat = passMaterial(AO_BLUR_FRAG, { ...depthU(), tAO: { value: null }, uAOTexel: { value: new Vector2() } });
  const preMat = passMaterial(BLOOM_PRE_FRAG, { tColor: { value: null }, uTexel: { value: new Vector2() }, uThreshold: { value: 0.75 }, uKnee: { value: 0.35 } });
  const downMat = passMaterial(DOWN_FRAG, { tColor: { value: null }, uTexel: { value: new Vector2() } });
  const upMat = passMaterial(UP_FRAG, { tColor: { value: null }, uTexel: { value: new Vector2() }, uWeight: { value: 1 } }, { blending: AdditiveBlending });
  const shaftMat = passMaterial(SHAFT_FRAG, { tColor: { value: null }, tDepth: { value: null }, uSunUv: { value: new Vector2() }, uAspect: { value: 1 }, uThreshold: { value: 0.8 } });
  const copyMat = passMaterial(DOWN_FRAG, { tColor: { value: null }, uTexel: { value: new Vector2() } });
  // Mask: masked materials write stencil 1; two full-screen draws then store the mask in the
  // alpha channel of the scene target (rgb untouched), so MSAA resolves it to soft edges.
  const maskMat = (value, func) => passMaterial(MASK_FRAG, { uValue: { value } }, {
    blending: CustomBlending, blendSrc: ZeroFactor, blendDst: OneFactor, blendSrcAlpha: OneFactor, blendDstAlpha: ZeroFactor,
    stencilWrite: true, stencilRef: 1, stencilFunc: func, stencilFail: KeepStencilOp, stencilZFail: KeepStencilOp, stencilZPass: KeepStencilOp,
    transparent: true, // sorted after everything else (see drawScene)
  });
  const maskOn = maskMat(1, NotEqualStencilFunc), maskOff = maskMat(0, EqualStencilFunc);
  const maskQuads = [maskOn, maskOff].map((m, i) => {
    const q = new Mesh(quad.geometry, m);
    q.name = `post-mask-${i}`;
    q.frustumCulled = false;
    q.matrixAutoUpdate = false;
    q.renderOrder = 1e9 + i;
    return q;
  });
  let maskCount = 0;
  const compUniforms = {
    ...sceneUniforms,
    ...depthU(),
    tColor: { value: null }, tAO: { value: null }, tBloom: { value: null }, tShafts: { value: null }, tHalf: { value: null },
    uTexel: { value: new Vector2() }, uAOTexel: { value: new Vector2() },
    uCamWorld: { value: new Matrix4() }, uCamPos: { value: new Vector3() },
    uAO: { value: 1 }, uOutline: { value: 0 }, uBloom: { value: 0 }, uShafts: { value: 0 }, uVignette: { value: 0 }, uDither: { value: 1 },
    uAspect: { value: 1 }, uOutlineFar: { value: 260 }, uDofFocus: { value: 20 }, uDofRange: { value: 0.6 },
    uExposure: { value: 1 }, uContrast: { value: 1 }, uSaturation: { value: 1 }, uTint: { value: new Color(1, 1, 1) }, uFrame: { value: 0 },
  };
  const compMat = passMaterial(COMPOSITE_FRAG.replace('//FXAA', () => FXAA_FUNCTIONS), compUniforms);
  const fxaaMat = passMaterial(FXAA_FRAG, { tDiffuse: { value: null }, resolution: { value: new Vector2() } });

  const post = {
    enabled: true,
    passes: [], // names of the passes run in the last frame
    settings: s,
    level,
    stats: { sceneCalls: 0, sceneTriangles: 0, passes: 0 },
    render, setSize, setQuality, setGrade, set, setMask,
    get sceneTarget() { return sceneRT; },
    dispose,
  };

  function run(material, rt, name) {
    quad.material = material;
    renderer.setRenderTarget(rt);
    renderer.render(quad, quadCam);
    post.passes.push(name);
  }

  /** The scene, with the mask quads drawn last inside the same render: one MSAA resolve instead of three. */
  function drawScene() {
    renderer.setRenderTarget(sceneRT);
    const kids = scene.children, n = needMask ? (maskCount ? 2 : 1) : 0;
    // Pushed and popped directly: no add / remove events, nothing else ever sees the quads.
    for (let i = 0; i < n; i++) kids.push(maskQuads[i]);
    try {
      renderer.render(scene, camera);
    } finally {
      if (n) kids.length -= n;
    }
    return n;
  }

  function disposeTargets() {
    for (const rt of [sceneRT, aoRT, aoBlurRT, shaftRT, ldrRT, halfRT, ...bloomRTs]) if (rt) { rt.depthTexture?.dispose(); rt.dispose(); }
    targetKey = '';
    sceneRT = aoRT = aoBlurRT = shaftRT = ldrRT = halfRT = null;
    bloomRTs = [];
  }

  function allocate() {
    const w = size.x, h = size.y;
    needDepth = s.ao > 0 || s.outline > 0 || s.shafts > 0 || s.dof > 0;
    needMask = s.ao > 0 || s.outline > 0;
    foldFxaa = !!s.fxaa && !(s.outline > 0 || s.dof > 0 || s.debug); // outlines need it after they are drawn
    const allowed = overrides.msaa !== undefined || !s.msaaPixels || w * h <= s.msaaPixels;
    const samples = allowed ? Math.min(s.msaa | 0, maxSamples) : 0;
    // 8 bits (sRGB-encoded by the GPU) are enough only when nothing reads values above 1.
    const hdr = s.bloom > 0 || s.shafts > 0 || s.dof > 0 || !!s.grade;
    const levels = s.bloom > 0 ? s.bloomLevels || 4 : 0;
    const key = !s.post ? 'off' : [w, h, samples, hdr, needDepth, needMask, s.ao > 0 ? s.aoScale || 2 : 0, levels, s.shafts > 0, s.dof > 0, !!s.fxaa, foldFxaa].join();
    if (key === targetKey) {
      if (s.post) configureComposite();
      return;
    }
    disposeTargets();
    targetKey = key;
    if (!s.post) return;
    // Not the packed format, even where the alpha is free: its 5 and 6 bit mantissas draw bands into a clear sky.
    sceneRT = new WebGLRenderTarget(w, h, {
      type: hdr ? HalfFloatType : UnsignedByteType, samples, minFilter: LinearFilter, magFilter: LinearFilter,
      depthBuffer: true, stencilBuffer: needMask, resolveDepthBuffer: needDepth, resolveStencilBuffer: false,
      depthTexture: needDepth ? new DepthTexture(w, h, UnsignedInt248Type) : null,
    });
    if (needDepth) {
      sceneRT.depthTexture.format = DepthStencilFormat;
      sceneRT.stencilBuffer = true; // the depth texture's format has one
    }
    if (!hdr) sceneRT.texture.colorSpace = SRGBColorSpace;
    sceneRT.texture.generateMipmaps = false;
    if (s.ao > 0) {
      const d = s.aoScale || 2;
      aoRT = target(Math.ceil(w / d), Math.ceil(h / d), UnsignedByteType, { format: RedFormat });
      aoBlurRT = target(Math.ceil(w / d), Math.ceil(h / d), HalfFloatType, { format: RGFormat });
      aoRT.texture.minFilter = aoRT.texture.magFilter = LinearFilter;
    }
    for (let i = 0; i < levels; i++) bloomRTs.push(target(Math.ceil(w / 2 ** (i + 2)), Math.ceil(h / 2 ** (i + 2)), packed.type, packed));
    if (s.shafts > 0) shaftRT = target(Math.ceil(w / 4), Math.ceil(h / 4), packed.type, packed);
    if (s.dof > 0) halfRT = target(Math.ceil(w / 2), Math.ceil(h / 2), HalfFloatType);
    if (s.fxaa && !foldFxaa) ldrRT = target(w, h, UnsignedByteType);
    configureComposite();
  }

  function configureComposite() {
    const defines = {};
    if (needDepth) defines.USE_DEPTH = '';
    if (s.ao > 0) defines.USE_AO = '';
    if (s.outline > 0) defines.USE_OUTLINE = '';
    if (s.bloom > 0) defines.USE_BLOOM = '';
    if (s.shafts > 0) defines.USE_SHAFTS = '';
    if (s.dof > 0) defines.USE_DOF = '';
    if (s.grade) defines.USE_GRADE = '';
    if (foldFxaa) defines.USE_FXAA = '';
    defines.DEBUG = { ao: 1, outline: 2, bloom: 3, shafts: 4 }[s.debug] || 0;
    const changed = (m, d) => { if (JSON.stringify(m.defines) !== JSON.stringify(d)) { m.defines = d; m.needsUpdate = true; } };
    changed(compMat, defines);
    changed(aoMat, { SAMPLES: s.aoSamples || 12 });
  }

  function resolveSettings() {
    const base = QUALITY[level] || QUALITY.high;
    const next = { ...base, ...overrides, post: base.post !== false };
    for (const k of Object.keys(s)) delete s[k];
    Object.assign(s, next);
    post.level = level;
    post.enabled = s.post !== false;
  }

  function setQuality(q) {
    if (!QUALITY[q]) throw new Error(`Unknown quality "${q}". Use ${Object.keys(QUALITY).join(' | ')}`);
    level = q;
    resolveSettings();
    allocate();
    return post;
  }

  /** Per-effect overrides; pass null to drop an override (back to the quality default). */
  function set(values) {
    for (const [k, v] of Object.entries(values)) {
      if (v === null || v === undefined) delete overrides[k]; else overrides[k] = v;
    }
    resolveSettings();
    allocate();
    return post;
  }

  /**
   * Materials whose pixels get no outlines and only faint AO, and never occlude others in the AO
   * pass (grass blades, small plants: their depth is too noisy). Sets stencil state on them.
   */
  function setMask(materials) {
    maskCount = 0;
    for (const m of new Set(materials.filter(Boolean))) {
      Object.assign(m, { stencilWrite: true, stencilRef: 1, stencilFunc: AlwaysStencilFunc, stencilZPass: ReplaceStencilOp });
      maskCount++;
    }
    return post;
  }

  function setGrade(g = {}) {
    Object.assign(grade, NEUTRAL_GRADE, g);
    compUniforms.uExposure.value = grade.exposure;
    compUniforms.uContrast.value = grade.contrast;
    compUniforms.uSaturation.value = grade.saturation;
    if (grade.tint !== tintSet) compUniforms.uTint.value.set(tintSet = grade.tint); // hex is sRGB -> Color stores linear
    return post;
  }

  function setSize(w, h) {
    const pr = renderer.getPixelRatio();
    size.set(Math.max(1, Math.floor(w * pr)), Math.max(1, Math.floor(h * pr)));
    allocate();
    return post;
  }

  const projInv = new Matrix4();
  const sunNdc = new Vector4();
  const tmp = new Vector3();
  function updateDepthUniforms(u) {
    u.tDepth.value = sceneRT.depthTexture || null;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uProjInv.value.copy(projInv);
  }

  function setStats(calls, triangles, passes) {
    const st = post.stats;
    st.sceneCalls = calls;
    st.sceneTriangles = triangles;
    st.passes = passes;
  }

  function render(dt = 0) {
    post.passes.length = 0;
    const info = renderer.info;
    if (!post.enabled || !sceneRT) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      setStats(info.render.calls, info.render.triangles, 0);
      return;
    }
    const c0 = info.render.calls, t0 = info.render.triangles;
    const extra = drawScene();
    post.passes.push('scene');
    const sceneCalls = info.render.calls - c0 - extra, sceneTriangles = info.render.triangles - t0 - extra;

    camera.updateMatrixWorld();
    projInv.copy(camera.projectionMatrixInverse);
    const w = size.x, h = size.y;
    const colorTex = sceneRT.texture;

    if (s.ao > 0) {
      updateDepthUniforms(aoMat.uniforms);
      aoMat.uniforms.tColor.value = colorTex;
      aoMat.uniforms.uTexel.value.set(1 / w, 1 / h);
      aoMat.uniforms.uProjScale.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
      run(aoMat, aoRT, 'ao');
      updateDepthUniforms(aoBlurMat.uniforms);
      aoBlurMat.uniforms.tAO.value = aoRT.texture;
      aoBlurMat.uniforms.uAOTexel.value.set(1 / aoRT.width, 1 / aoRT.height);
      run(aoBlurMat, aoBlurRT, 'aoBlur');
    }

    if (s.bloom > 0) {
      preMat.uniforms.tColor.value = colorTex;
      preMat.uniforms.uTexel.value.set(1 / w, 1 / h);
      run(preMat, bloomRTs[0], 'bloomPre');
      for (let i = 1; i < bloomRTs.length; i++) {
        downMat.uniforms.tColor.value = bloomRTs[i - 1].texture;
        downMat.uniforms.uTexel.value.set(1 / bloomRTs[i - 1].width, 1 / bloomRTs[i - 1].height);
        run(downMat, bloomRTs[i], BLOOM_DOWN[i]);
      }
      for (let i = bloomRTs.length - 1; i > 0; i--) {
        upMat.uniforms.tColor.value = bloomRTs[i].texture;
        upMat.uniforms.uTexel.value.set(1 / bloomRTs[i].width, 1 / bloomRTs[i].height);
        upMat.uniforms.uWeight.value = BLOOM_SPREAD;
        run(upMat, bloomRTs[i - 1], BLOOM_UP[i]);
      }
    }

    // Sun on screen? (clip space w > 0 and not too far outside the frame)
    let shaftK = 0;
    if (s.shafts > 0) {
      const sd = getSunDir();
      tmp.copy(camera.position).addScaledVector(sd, camera.far * 0.5);
      sunNdc.set(tmp.x, tmp.y, tmp.z, 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
      if (sunNdc.w > 0 && sd.y > -0.05) {
        const sx = sunNdc.x / sunNdc.w, sy = sunNdc.y / sunNdc.w;
        const out = Math.max(Math.abs(sx), Math.abs(sy));
        shaftK = 1 - Math.min(1, Math.max(0, (out - 1) / 0.6));
        shaftK *= Math.min(1, Math.max(0, (sd.y + 0.05) / 0.1));
        shaftMat.uniforms.uSunUv.value.set(sx * 0.5 + 0.5, sy * 0.5 + 0.5);
      }
      if (shaftK > 0) {
        shaftMat.uniforms.tColor.value = colorTex;
        shaftMat.uniforms.tDepth.value = sceneRT.depthTexture;
        shaftMat.uniforms.uAspect.value = w / h;
        run(shaftMat, shaftRT, 'shafts');
      }
    }

    if (s.dof > 0) {
      copyMat.uniforms.tColor.value = colorTex;
      copyMat.uniforms.uTexel.value.set(1 / w, 1 / h);
      run(copyMat, halfRT, 'dofHalf');
    }

    const u = compUniforms;
    updateDepthUniforms(u);
    u.tColor.value = colorTex;
    u.tAO.value = aoBlurRT ? aoBlurRT.texture : null;
    u.uAOTexel.value.set(aoBlurRT ? 1 / aoBlurRT.width : 0, aoBlurRT ? 1 / aoBlurRT.height : 0);
    u.tBloom.value = bloomRTs.length ? bloomRTs[0].texture : null;
    u.tShafts.value = shaftRT ? shaftRT.texture : null;
    u.tHalf.value = halfRT ? halfRT.texture : null;
    u.uTexel.value.set(1 / w, 1 / h);
    u.uCamWorld.value.copy(camera.matrixWorld);
    u.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    u.uAO.value = s.ao;
    u.uOutline.value = s.outline;
    u.uBloom.value = grade.bloom * s.bloom * BLOOM_GAIN;
    u.uShafts.value = s.shafts * shaftK;
    u.uVignette.value = s.vignette || 0;
    u.uDither.value = s.dither ? 1 : 0;
    u.uAspect.value = w / h;
    u.uDofFocus.value = s.dof || 20;
    u.uFrame.value = (u.uFrame.value + 1) % 64;
    run(compMat, ldrRT, 'composite');

    if (ldrRT) {
      fxaaMat.uniforms.tDiffuse.value = ldrRT.texture;
      fxaaMat.uniforms.resolution.value.set(1 / w, 1 / h);
      run(fxaaMat, null, 'fxaa');
    }
    renderer.setRenderTarget(null);
    setStats(sceneCalls, sceneTriangles, post.passes.length - 1);
  }

  function dispose() {
    disposeTargets();
    for (const m of [maskOn, maskOff, aoMat, aoBlurMat, preMat, downMat, upMat, shaftMat, copyMat, compMat, fxaaMat]) m.dispose();
    quad.geometry.dispose();
  }

  if (options.grade) setGrade(options.grade); else setGrade(NEUTRAL_GRADE);
  resolveSettings();
  const v = renderer.getSize(new Vector2());
  setSize(v.x, v.y);
  void gl;
  return post;
}

/** Parse post-processing URL params: quality, post=0, and per-effect overrides. */
export function postParamsFromURL(params) {
  const o = {};
  for (const k of EFFECT_KEYS) {
    if (!params.has(k)) continue;
    const v = params.get(k);
    if (k === 'debug') o[k] = v; // ao | outline | bloom | shafts: show one effect's contribution
    else if (k === 'fxaa' || k === 'grade' || k === 'dither') o[k] = !(v === '0' || v === 'false' || v === 'off');
    else o[k] = Number(v);
  }
  return o;
}
