// Battle effects, painted: two instanced draws for everything (docs/daoshi/contract.md, "battle/stage.js").
//
//   Specks   billboards that fly on their own in the vertex shader (dust, leaves, sparks, clods, shards, drops, rings ...)
//   Strokes  brush strokes along cubic curves (vines, flames, water, blades, lightning, ribbons, chalk, paper slips)
//
// Both are ring buffers: spawning writes one record, nothing runs per frame on the CPU except emitters. Everything
// lives on the clock of the stage (update(dt)), so that hit stop, double speed and skipping work by themselves.
// The effects of the five elements, the five talismans and the states are at the end of the file.
import { AddEquation, BufferAttribute, Color, CustomBlending, DoubleSide, DynamicDrawUsage, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three';
import { rng } from '../../modeler/math.js';
import { RENDER_ORDER } from '../../render/order.js';
import { SCENE_GLSL, sceneUniforms } from '../../render/scene.js';
import { defineBlock } from '../../render/tier.js';

/** Painter's palette of the five elements: deep, body, light. */
export const TINT = {
  mu: ['#2f7d46', '#6cc24a', '#dff59a'], huo: ['#d8361c', '#ff8a2a', '#ffe27a'], tu: ['#7a4e2c', '#c08a4a', '#f0cf8e'],
  jin: ['#7f8da6', '#ccd8ea', '#ffe9a0'], shui: ['#1f6fc4', '#4fc0ea', '#e2fbff'], none: ['#a8977c', '#f3e7cc', '#ffffff'],
};
export const ELEMENT_IDS = ['mu', 'huo', 'tu', 'jin', 'shui'];
const PAPER = '#f6d77a', INK = '#a8321e', DUST = '#d8c39a';

export const SPECK = { puff: 0, leaf: 1, spark: 2, clod: 3, shard: 4, drop: 5, ring: 6, star: 7, flame: 8, bubble: 9, heart: 10, glow: 11, scrap: 12, flake: 13, shock: 14, petal: 15 };
export const STROKE = { ink: 0, vine: 1, flame: 2, water: 3, blade: 4, bolt: 5, silk: 6, chalk: 7, slip: 8, rope: 9 };

// Phones blend in sRGB, where adding light burns out sooner.
const GLOW = /* glsl */ `
#ifdef OM_MOBILE
#define GLOW(g) (0.5 * clamp(g, 0.0, 1.0))
#else
#define GLOW(g) clamp(g, 0.0, 1.0)
#endif
`;
const COMMON = /* glsl */ `
float h1(float n) { return fract(sin(n * 78.233) * 43758.5453); }
vec3 paintLight(float lit) { return uAmbientSky * 0.36 + uSunColor * (0.1 + 0.24 * lit) * smoothstep(-0.05, 0.12, uSunDir.y); }
`;
const OUT = /* glsl */ `
  col = omGrade(omFog(col, vWorld, cameraPosition));
  gl_FragColor = vec4(linearToOutputTexel(vec4(col, 1.0)).rgb * a, a * (1.0 - vAdd));
}`;

const SPECK_VERT = /* glsl */ `
${SCENE_GLSL}
${GLOW}
uniform float uClock;
uniform vec3 uPlane; // normal of the ground of the fight
attribute vec4 aPos;  // xyz, birth
attribute vec4 aVel;  // xyz, life
attribute vec4 aLook; // size at birth, size at death, kind, random
attribute vec4 aTone; // rgb, glow (> 0 lights itself, adds to the picture)
attribute vec4 aMove; // gravity, drag, spin, floor
varying vec4 vUv;     // quad, age 0..1, random
varying vec4 vTone;
varying vec3 vWorld;
varying float vAdd;
varying float vFoot;
flat varying int vKind;
void main() {
  float age = uClock - aPos.w, k = age / aVel.w, rnd = aLook.w, d = aMove.y;
  vKind = int(aLook.z + 0.5);
  if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float e = d > 0.01 ? (1.0 - exp(-d * age)) / d : age, slow = exp(-d * age);
  vec3 p = aPos.xyz + aVel.xyz * e, v = aVel.xyz * slow;
  p.y -= aMove.x * age * age * 0.5; v.y -= aMove.x * age;
  float size = mix(aLook.x, aLook.y, vKind == 9 ? smoothstep(0.0, 0.16, k) : 1.0 - (1.0 - k) * (1.0 - k)), rest = aMove.w + size * (vKind == 0 ? 0.8 : 0.45);
  if (p.y < rest) { p.y = rest; v *= vec3(0.2, 0.0, 0.2); }
  vec2 q = position.xy;
  vec3 eye = cameraPosition - p;
  float dist = length(eye);
  vec4 mv;
  if (vKind < 6 || vKind == 8 || vKind == 12 || vKind == 13 || vKind == 15) size = min(size, dist * 0.075); // what flies past the lens does not fill the picture
  if (vKind == 14) { // lies on the ground
    vec3 n = normalize(uPlane), s = normalize(cross(n, vec3(0.0, 0.0, 1.0))), t = cross(s, n);
    p += (s * q.x + t * q.y) * size + n * 0.07;
    mv = viewMatrix * vec4(p, 1.0);
  } else {
    float turn = rnd * 6.2832 + aMove.z * age, sx = 1.0, sy = 1.0;
    vec2 along = vec2(0.0, 1.0);
    vec2 vv = (viewMatrix * vec4(v, 0.0)).xy;
    float speed = length(vv);
    if (vKind == 2 || vKind == 5 || (vKind == 4 && aMove.z == 0.0)) { along = speed > 0.05 ? vv / speed : along; sy = 1.0 + speed * (vKind == 2 ? 0.16 : 0.07); sx = vKind == 2 ? 0.34 : 0.62; }
    else if (vKind == 8) { along = normalize(vec2(sin(rnd * 40.0 + age * 5.0) * 0.25, 1.0) + vv * 0.05); sy = 1.35; }
    else if (vKind == 6 || vKind == 9 || vKind == 10 || vKind == 11 || vKind == 7) { along = vKind == 10 ? vec2(sin(age * 5.0 + rnd * 6.0) * 0.25, 1.0) : along; along = normalize(along); }
    else along = vec2(sin(turn), cos(turn));
    if (vKind == 1 || vKind == 12 || vKind == 15) sx = 0.35 + 0.65 * abs(cos(age * (4.0 + rnd * 5.0) + rnd * 6.0)); // flutters
    p += eye / max(dist, 1e-3) * min(size * 0.35, dist * 0.4);
    mv = viewMatrix * vec4(p, 1.0);
    mv.xy += (vec2(along.y, -along.x) * q.x * sx + along * q.y * sy) * size;
  }
  vUv = vec4(q, k, rnd);
  vFoot = 1.0;
  if (vKind == 6 || vKind == 11) vFoot = (p.y + (transpose(mat3(viewMatrix)) * vec3(q * size, 0.0)).y - aMove.z) / (0.4 * size); // rings and glows fade towards the ground, whose height is in aMove.z
  vTone = aTone;
  vAdd = GLOW(aTone.w);
  vWorld = p;
  gl_Position = projectionMatrix * mv;
  if (vKind == 6 || vKind == 7 || vKind == 9 || vKind == 11) { // big flat things do not cut into the ground: they count as nearer
    vec2 c = (projectionMatrix * (mv + vec4(0.0, 0.0, min(size, dist * 0.4), 0.0))).zw;
    gl_Position.z = c.x / c.y * gl_Position.w;
  }
}`;

const SPECK_FRAG = /* glsl */ `
${SCENE_GLSL}
${COMMON}
varying vec4 vUv;
varying vec4 vTone;
varying vec3 vWorld;
varying float vAdd;
varying float vFoot;
flat varying int vKind;
void main() {
  vec2 p = vUv.xy;
  float k = vUv.z, rnd = vUv.w, r = length(p), a = 0.0, lit = 0.6, out1 = 1.0 - smoothstep(0.6, 1.0, k);
  vec3 col = vTone.rgb;
  bool own = vTone.w > 0.0;
  if (vKind == 0) { // puff: a cauliflower of paint that is eaten from inside
    float ang = atan(p.y, p.x), w = rnd * 30.0;
    float edge = r * (1.0 + 0.12 * sin(ang * 3.0 + w) + 0.08 * sin(ang * 5.0 - w * 1.7));
    a = 1.0 - smoothstep(0.62, 0.86, edge);
    float hole = scNoise(p * 2.6 + rnd * 50.0) * 0.65 + scNoise(p * 6.0 + rnd * 90.0) * 0.35;
    a *= smoothstep(k * 1.15 - 0.2, k * 1.15 + 0.12, hole + 0.12) * 0.74;
    lit = smoothstep(-0.25, 0.3, dot(p, vec2(-0.4, 0.8)) + (hole - 0.5) * 0.5);
  } else if (vKind == 1 || vKind == 15) { // leaf, petal
    float w = (1.0 - p.y * p.y) * (vKind == 1 ? 0.44 - 0.16 * p.y : 0.5 + 0.22 * p.y);
    a = smoothstep(0.0, 0.06, w - abs(p.x));
    lit = p.x > 0.0 ? 0.95 : 0.45;
    if (vKind == 1) col *= 1.0 - 0.4 * smoothstep(0.07, 0.02, abs(p.x));
    a *= out1;
  } else if (vKind == 2) { // spark
    float w = (1.0 - abs(p.y)) * 0.8;
    a = smoothstep(0.0, 0.5, w - abs(p.x));
    col = mix(col, vec3(1.0, 0.96, 0.8), smoothstep(0.35, 0.9, a) * (1.0 - k * 0.7));
    a *= 1.0 - k * k;
  } else if (vKind == 3) { // clod
    float ang = atan(p.y, p.x) + rnd * 6.0, f = floor(ang * 0.9549), c = fract(ang * 0.9549) - 0.5;
    a = smoothstep(0.0, 0.05, (0.66 + 0.26 * h1(f + rnd * 17.0)) - r * (0.9 + 0.3 * c * c));
    lit = h1(f * 3.1 + rnd * 7.0) * 0.5 + 0.55 * step(-0.1, p.y);
    a *= 1.0 - smoothstep(0.85, 1.0, k);
  } else if (vKind == 4) { // shard
    float w = 0.3 * (1.0 - abs(p.y + 0.15) / 1.12);
    a = smoothstep(0.0, 0.05, w - abs(p.x));
    lit = p.x > 0.03 ? 1.5 : 0.5;
    col += vec3(1.0) * smoothstep(0.06, 0.0, abs(p.x)) * 0.5;
    a *= out1;
  } else if (vKind == 5) { // drop
    float w = 0.62 * sqrt(max(0.0, 1.0 - p.y * p.y)) * smoothstep(1.0, -0.8, p.y);
    a = smoothstep(0.0, 0.08, w - abs(p.x));
    lit = 0.7 + 0.7 * smoothstep(0.3, 0.05, length(p - vec2(-0.12, -0.35)));
    col = mix(col, vec3(0.95, 1.0, 1.0), smoothstep(0.2, 0.1, length(p - vec2(-0.12, -0.35))));
    a *= 0.92 * out1;
  } else if (vKind == 6 || vKind == 14) { // ring in the air, shock on the ground: a dry brush circle
    float ang = atan(p.y, p.x), n = scNoise(vec2(ang * 2.2 + rnd * 20.0, r * 9.0)), w = mix(0.2, 0.015, k);
    a = smoothstep(0.0, 0.05, w * (0.55 + 0.75 * n) - abs(r - 0.84 + w * 0.5));
    if (vKind == 6) a *= smoothstep(0.18, 0.34, scNoise(vec2(ang * 1.1 + rnd * 40.0, 3.0)) + 0.12) * smoothstep(0.0, 1.0, vFoot);
    a *= 1.0 - k * k;
  } else if (vKind == 7) { // star
    float s = sqrt(abs(p.x)) + sqrt(abs(p.y));
    a = smoothstep(1.0, 0.72, s) * sin(3.1416 * min(1.0, k * 1.25 + 0.2));
    col = mix(col, vec3(1.0), smoothstep(0.75, 0.4, s));
  } else if (vKind == 8) { // flame lick
    float y = p.y * 0.5 + 0.5, n = scNoise(vec2(p.x * 2.2 + rnd * 30.0, y * 2.4 - k * 4.0 + rnd * 9.0));
    float w = 0.72 * sqrt(max(y, 0.0)) * pow(max(1.0 - y, 0.0), 0.75) * 1.35 + (n - 0.5) * 0.3 * y;
    float in1 = w - abs(p.x + (n - 0.5) * 0.35 * y) - k * k * 0.34;
    a = smoothstep(0.0, 0.05, in1);
    col = mix(col * vec3(0.95, 0.4, 0.22), mix(col, vec3(1.0, 0.93, 0.55), smoothstep(0.16, 0.3, in1)), smoothstep(0.03, 0.12, in1));
    a *= 0.95;
  } else if (vKind == 9) { // bubble
    float n = scNoise(p * 3.0 + vec2(k * 3.0, rnd * 9.0)), rim = smoothstep(0.62, 0.97, r) * (1.0 - smoothstep(0.965, 1.0, r));
    float glint = smoothstep(0.1, 0.0, abs(r - 0.78 - 0.03 * n)) * smoothstep(0.75, 0.95, dot(normalize(p + 1e-4), normalize(vec2(-0.6, 0.75))));
    a = (rim * (0.65 + 0.5 * n) + 0.1 * (1.0 - smoothstep(0.9, 1.0, r)) + glint * 0.9);
    col = mix(col, vec3(1.0), glint);
    a *= smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.78, 1.0, k));
  } else if (vKind == 10) { // heart
    vec2 q = vec2(abs(p.x) * 1.15, p.y * 1.1 + 0.1);
    float d = length(q - vec2(0.32, 0.28)) - 0.4, tri = max(q.x + (0.12 - q.y) * 0.0 - (q.y + 0.72) * 0.9, q.y - 0.24);
    a = smoothstep(0.05, 0.0, min(d, tri)) * smoothstep(0.0, 0.15, k) * out1;
    lit = 0.7 + 0.5 * p.y;
  } else if (vKind == 11) { // glow
    float g = max(0.0, 1.0 - r);
    a = g * g * (1.0 - k) * smoothstep(0.0, 0.1, k);
    a *= smoothstep(0.0, 1.0, vFoot);
  } else if (vKind == 12) { // scrap of paper
    vec2 q = abs(p + vec2(0.0, 0.1 * sin(p.x * 9.0 + rnd * 20.0)));
    a = smoothstep(0.0, 0.05, 0.6 - max(q.x, q.y * 1.2)) * out1;
    lit = 0.8 + 0.3 * sin(rnd * 40.0 + k * 9.0);
    col = mix(col, vec3(0.6, 0.1, 0.05), smoothstep(0.12, 0.05, abs(p.x - p.y * 0.4)) * step(0.5, rnd));
  } else if (vKind == 13) { // snowflake
    float ang = atan(p.y, p.x), c = abs(fract(ang * 0.95493 + 0.5) - 0.5) / 0.95493 * r;
    a = max(smoothstep(0.1, 0.04, c), smoothstep(0.09, 0.03, abs(c - (r - 0.45) * 0.6)) * step(0.45, r) * step(r, 0.75)) * (1.0 - smoothstep(0.85, 0.95, r)) * out1;
  }
  if (a < 0.01) discard;
  col = own ? col * (1.0 + vTone.w * 0.6) : col * paintLight(lit);
${OUT}`;

const STROKE_VERT = /* glsl */ `
${SCENE_GLSL}
${GLOW}
uniform float uClock;
uniform vec3 uPlane;
attribute vec4 aP0; // xyz, half width (m)
attribute vec4 aP1; // xyz, style
attribute vec4 aP2; // xyz, random
attribute vec4 aP3; // xyz, glow
attribute vec4 aTime; // birth, seconds to draw it, seconds it lives, seconds to vanish (tail first)
attribute vec4 aInk; // rgb, extra (slip: which picture; -1..: torn)
attribute vec4 aInk2; // rgb, second extra
varying vec4 vUv; // along 0..1 of the whole curve, across -1..1, along the visible part, width / length
varying vec3 vInk;
varying vec3 vInk2;
varying vec4 vEx; // age 0..1 of vanishing, random, extra, extra2
varying vec3 vWorld;
varying float vAdd;
flat varying int vKind;
vec3 curve(float s) { float i = 1.0 - s; return aP0.xyz * (i * i * i) + aP1.xyz * (3.0 * i * i * s) + aP2.xyz * (3.0 * i * s * s) + aP3.xyz * (s * s * s); }
vec3 slope(float s) { float i = 1.0 - s; return (aP1.xyz - aP0.xyz) * (i * i) + (aP2.xyz - aP1.xyz) * (2.0 * i * s) + (aP3.xyz - aP2.xyz) * (s * s); }
void main() {
  vKind = int(aP1.w + 0.5);
  float age = uClock - aTime.x, rnd = aP2.w;
  if (age < 0.0 || age >= aTime.z) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float h = clamp(age / max(aTime.y, 1e-3), 0.0, 1.0), gone = clamp((age - (aTime.z - aTime.w)) / max(aTime.w, 1e-3), 0.0, 1.0);
  h = 1.0 - (1.0 - h) * (1.0 - h) * (1.0 - h * 0.5);
  bool wipes = vKind != 7 && vKind != 8 && vKind != 9;
  float tail = wipes ? gone * gone * 0.96 : 0.0, s = mix(tail, max(h, tail + 0.02), position.x), w = aP0.w, t = position.x;
  vec3 p = curve(s), dir = slope(s) + vec3(1e-5);
  float len = length(aP3.xyz - aP0.xyz) + 1e-3;
  dir = normalize(dir);
  if (vKind == 5) { // lightning jumps
    float j = floor(uClock * 24.0) + rnd * 91.0, i = floor(s * 9.0), f = fract(s * 9.0);
    vec3 n0 = vec3(fract(sin(i * 12.9 + j) * 437.5), fract(sin(i * 78.2 + j) * 437.5), fract(sin(i * 37.7 + j) * 437.5)) - 0.5;
    vec3 n1 = vec3(fract(sin(i * 12.9 + 12.9 + j) * 437.5), fract(sin(i * 78.2 + 78.2 + j) * 437.5), fract(sin(i * 37.7 + 37.7 + j) * 437.5)) - 0.5;
    p += mix(n0, n1, f) * len * 0.2 * (4.0 * s * (1.0 - s));
  } else if (vKind == 2) p += vec3(sin(s * 13.0 + uClock * 9.0 + rnd * 9.0), cos(s * 11.0 - uClock * 11.0 + rnd * 5.0), 0.0) * w * 0.5 * s;
  else if (vKind == 6) p.y += sin(s * 9.0 - uClock * 7.0 + rnd * 9.0) * w * 0.8;
  vec3 eye = normalize(cameraPosition - p), side = (vKind == 7 || vKind == 9) ? normalize(cross(dir, normalize(uPlane))) : normalize(cross(dir, eye) + vec3(1e-5));
  if (vKind == 9) side = normalize(mix(side, vec3(0.0, 1.0, 0.0), 0.8));
  float shape = vKind == 7 || vKind == 8 || vKind == 9 ? 1.0 : vKind == 4 ? sin(3.1416 * t) : vKind == 1 ? (1.0 - 0.75 * t) : smoothstep(0.0, 0.25, t) * sqrt(max(0.0, 1.0 - pow(t, 5.0)));
  p += side * (position.y * w * shape);
  if (vKind == 8) p += eye * (0.03 + sin(s * 3.0 + uClock * 6.0 + rnd * 9.0) * w * 0.25);
  else if (vKind != 7) p += eye * w * 0.4;
  vUv = vec4(s, position.y, t, w / len);
  vInk = aInk.rgb; vInk2 = aInk2.rgb;
  vEx = vec4(gone, rnd, aInk.w, aInk2.w);
  vAdd = GLOW(aP3.w);
  vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  if (vKind == 7) gl_Position.z -= 0.0006 * gl_Position.w; // chalk lies on the ground
}`;

const STROKE_FRAG = /* glsl */ `
${SCENE_GLSL}
${COMMON}
uniform float uClock;
varying vec4 vUv;
varying vec3 vInk;
varying vec3 vInk2;
varying vec4 vEx;
varying vec3 vWorld;
varying float vAdd;
flat varying int vKind;
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }
// The picture on a slip, never writing: a hill for the pact, a shield, a bolt, a knot, a leaf, a spiral.
float picture(vec2 q, int n) {
  float r = length(q), a = atan(q.y, q.x);
  if (n == 1) return min(abs(r - 0.5), abs(max(abs(q.x), abs(q.y)) - 0.2));
  if (n == 2) return min(min(seg(q, vec2(0.25, 0.7), vec2(-0.3, 0.05)), seg(q, vec2(-0.3, 0.05), vec2(0.25, 0.05))), seg(q, vec2(0.25, 0.05), vec2(-0.25, -0.7)));
  if (n == 3) return min(min(abs(length(q - vec2(0.0, 0.3)) - 0.28), abs(length(q + vec2(0.0, 0.3)) - 0.28)), abs(max(abs(q.x), abs(q.y) * 0.72) - 0.52));
  if (n == 4) return min(abs(abs(q.x) - 0.42 * (1.0 - q.y * q.y * 2.0)) + step(0.7, abs(q.y)), seg(q, vec2(0.0, -0.8), vec2(0.0, 0.4)));
  if (n == 5) return abs(fract(r * 2.1 - a / 6.2832) - 0.5) * 0.4 + smoothstep(0.62, 0.8, r);
  return min(min(seg(q, vec2(-0.55, -0.3), vec2(-0.15, 0.3)), seg(q, vec2(-0.15, 0.3), vec2(0.1, -0.05))), min(min(seg(q, vec2(0.1, -0.05), vec2(0.25, 0.15)), seg(q, vec2(0.25, 0.15), vec2(0.55, -0.3))), abs(length(q - vec2(0.3, 0.5)) - 0.13)));
}
void main() {
  float s = vUv.x, x = vUv.y, t = vUv.z, rnd = vEx.y, a = 1.0, ax = abs(x);
  vec3 col = vInk;
  bool own = vAdd > 0.0;
  float grain = scNoise(vec2(s * 0.9 / max(vUv.w, 0.004) + rnd * 30.0, x * 3.0 + rnd * 7.0));
  if (vKind == 0) { // glowing ink: dry brush
    a = smoothstep(0.0, 0.35, 1.0 - ax - 0.35 * grain) * mix(1.0, smoothstep(0.25, 0.6, scNoise(vec2(s * 7.0, x * 6.0 + rnd * 20.0)) + t), 0.7);
    col = mix(vInk, vInk2, smoothstep(0.55, 0.0, ax));
  } else if (vKind == 1) { // vine with leaves along it
    float n = s * 9.0, f = fract(n), sidey = mod(floor(n), 2.0) * 2.0 - 1.0;
    float stem = 0.2 - ax;
    vec2 q = vec2((f - 0.5) * 1.9, x * sidey - 0.45);
    float leaf = 0.5 * (1.0 - q.x * q.x) - abs(q.y);
    a = smoothstep(0.0, 0.09, max(stem, leaf));
    col = stem > 0.0 ? vInk : mix(vInk, vInk2, 0.45 + 0.55 * step(0.0, q.y));
    col *= paintLight(0.4 + 0.6 * step(0.0, x));
    own = true;
  } else if (vKind == 2) { // flame ribbon
    float n = scNoise(vec2(s * 7.0 - uClock * 6.0, x * 2.0 + rnd * 40.0)) * 0.6 + scNoise(vec2(s * 17.0 - uClock * 11.0, x * 4.0)) * 0.4;
    float in1 = 1.0 - ax - n * (0.35 + 0.65 * (1.0 - t)) - vEx.x * 0.6;
    a = smoothstep(0.0, 0.08, in1);
    col = mix(vInk, mix(vInk2, vec3(1.0, 0.95, 0.65), smoothstep(0.35, 0.6, in1)), smoothstep(0.06, 0.22, in1));
  } else if (vKind == 3) { // water
    float n = scNoise(vec2(s * 5.0 - uClock * 5.0, x * 2.5 + rnd * 20.0)), foam = smoothstep(0.62, 0.72, ax + n * 0.3);
    a = smoothstep(0.0, 0.1, 1.0 - ax - n * 0.22 - vEx.x * 0.5) * mix(0.82, 1.0, foam);
    col = mix(mix(vInk, vInk2, smoothstep(-0.4, 0.8, x + (n - 0.5))), vec3(0.93, 1.0, 1.0), max(foam, smoothstep(0.7, 0.76, scNoise(vec2(s * 9.0 - uClock * 7.0, x * 5.0)))));
    col *= paintLight(1.0) * 1.05;
    own = true;
  } else if (vKind == 4) { // blade of light
    a = smoothstep(0.0, 0.15, 1.0 - ax) * smoothstep(-1.0, -0.2, x + 0.5 * grain);
    col = mix(vInk, vec3(1.0), smoothstep(0.1, 0.85, x));
  } else if (vKind == 5) { // lightning
    a = smoothstep(1.0, 0.1, ax);
    a *= a;
    col = mix(vInk, vec3(1.0, 1.0, 0.94), smoothstep(0.6, 0.2, ax));
    a *= 0.6 + 0.4 * step(0.3, fract(uClock * 13.0 + rnd));
  } else if (vKind == 6) { // silk: from one colour to the next
    float fold = sin(s * 22.0 - uClock * 9.0 + x * 1.6 + rnd * 6.0) * 0.5 + 0.5;
    a = smoothstep(0.0, 0.14, 1.0 - ax);
    col = mix(vInk, vInk2, smoothstep(0.3, 0.7, s)) * (0.78 + 0.34 * fold) + vec3(0.35) * smoothstep(0.16, 0.0, abs(ax - 0.72));
  } else if (vKind == 7) { // chalk
    a = smoothstep(0.0, 0.5, 1.0 - ax) * smoothstep(0.3, 0.56, scNoise(vWorld.xz * 26.0) * 0.6 + scNoise(vWorld.xz * 8.0) * 0.5) * 0.92 * (1.0 - vEx.x);
    if (!own) col *= paintLight(1.0) * 1.1;
  } else if (vKind == 9) { // rope of light, twisted
    a = smoothstep(0.0, 0.25, 1.0 - ax);
    col = mix(vInk, vInk2, step(0.5, fract(s * 9.0 + x * 0.5 + rnd))) * (1.0 - 0.3 * ax);
    a *= 1.0 - vEx.x;
  } else { // slip of paper: u across, v along; extra2 < 0: only the part beyond the bite is left, > 0: the bitten-off part
    vec2 q = vec2(x, (s * 2.0 - 1.0) * 2.1);
    int n = int(vEx.z + 0.5);
    col = vInk * (0.94 + 0.12 * scNoise(q * 5.0 + rnd * 20.0));
    float ink = min(picture(vec2(q.x, q.y - 0.35) * 1.15, n), max(abs(max(abs(q.x) - 0.78, abs(q.y) - 1.88)), 0.0));
    col = mix(col, vInk2, smoothstep(0.13, 0.06, ink) * 0.95);
    col = mix(col, vec3(0.78, 0.07, 0.04), smoothstep(0.04, 0.0, max(abs(q.x), abs(q.y + 1.25)) - 0.34) * (0.75 + 0.25 * grain));
    float tear = 0.1 * sin(x * 9.0) + 0.07 * sin(x * 21.0 + 1.0);
    if (vEx.w < 0.0) a = step(0.0, q.y - tear); else if (vEx.w > 0.0) a = step(q.y - tear, 0.0);
    a *= 1.0 - smoothstep(0.5, 1.0, vEx.x + 0.5 * grain * step(0.01, vEx.x));
    if (!own) col *= paintLight(0.9) * 1.1; else col *= 1.15;
  }
  if (a < 0.01) discard;
  if (own && vKind != 1 && vKind != 3 && vKind != 8) col *= 1.35;
${OUT.replace('(1.0 - vAdd)', '(vKind == 8 ? 1.0 : 1.0 - vAdd)')}`;

/**
 * Presses the grass down inside a circle (x, z, radius) by k 0..1, and along a lane from its centre by (dx, dz) to the
 * camera, so that no blade stands in front of the lens. Adds two lines to the grass shader, so call it before
 * the first frame compiles it. Without grass, or when the shader has changed, nothing happens.
 */
export function pressGrass(grass) {
  const u = { value: { x: 0, y: 0, z: 1, w: 0 } }, lane = { value: { x: 0, y: 0 } }, end = 'transformed = p;';
  for (const m of [grass?.material, grass?.near?.material]) {
    if (!m) continue;
    const build = m.onBeforeCompile, key = m.customProgramCacheKey;
    m.onBeforeCompile = (shader, renderer) => {
      build.call(m, shader, renderer);
      if (!shader.vertexShader.includes(end)) return;
      shader.uniforms.uPressed = u;
      shader.uniforms.uLane = lane;
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'uniform vec4 uPressed;\nuniform vec2 uLane;\nvoid main() {')
        .replace(end, `{ vec2 g = iPos.xz - uPressed.xy; float away = min(length(g) - uPressed.z, length(g - uLane * clamp(dot(g, uLane) / max(dot(uLane, uLane), 0.01), 0.0, 1.0)) - 2.0); float q = uPressed.w * (1.0 - smoothstep(-0.7, 0.25, away)); p = mix(p, iPos + (p - iPos) * vec3(0.8, 0.13, 0.8), q); }\n${end}`);
    };
    m.customProgramCacheKey = () => `${key.call(m)}|pressed`;
  }
  return (x, z, radius, k, dx = 0, dz = 0) => { const v = u.value; v.x = x; v.y = z; v.z = radius; v.w = k; lane.value.x = dx; lane.value.y = dz; };
}

const blend = { transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor };

/** A ring buffer of instance records and the mesh that draws it. */
class Records {
  constructor({ name, geometry, attributes, capacity, keep = 0, vertexShader, fragmentShader, uniforms }) {
    this.stride = attributes.length * 4;
    this.capacity = capacity; // the last `keep` records are not part of the ring: handles own them
    this.ring = capacity - keep;
    this.data = new Float32Array(capacity * this.stride);
    this.buffer = new InstancedInterleavedBuffer(this.data, this.stride);
    this.buffer.setUsage(DynamicDrawUsage);
    attributes.forEach((a, i) => geometry.setAttribute(a, new InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    geometry.instanceCount = capacity;
    this.material = new ShaderMaterial({ name, vertexShader: defineBlock() + vertexShader, fragmentShader: defineBlock() + fragmentShader, uniforms, ...blend });
    this.mesh = new Mesh(geometry, this.material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = RENDER_ORDER.particles + 1;
    this.next = 0;
    this.until = 0; // clock at which the last record ends
    this.end = capacity * 2;
  }

  /** Offset of the next record in `data`. */
  take() { const i = this.next; this.next = (i + 1) % this.ring; return i * this.stride; }
  touch() { this.buffer.needsUpdate = true; }
}

const quad = () => {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};
const strip = (n) => {
  const g = new InstancedBufferGeometry(), pos = [], index = [];
  for (let i = 0; i <= n; i++) pos.push(i / n, -1, 0, i / n, 1, 0);
  for (let i = 0; i < n; i++) { const k = i * 2; index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(index);
  return g;
};

const _c = new Color(), palette = new Map();
/** Linear [r, g, b] of a CSS colour, cached. */
const linear = (hex) => { let c = palette.get(hex); if (!c) { _c.set(hex); palette.set(hex, (c = [_c.r, _c.g, _c.b])); } return c; };
const { PI, sin, cos, max, min, hypot } = Math, TAU = PI * 2;

export class BattleFx {
  constructor({ scene, ground, mobile = false, seed = 'battle-fx' }) {
    this.ground = ground;
    this.mobile = mobile;
    this.rate = mobile ? 0.55 : 1; // share of the specks that phones draw
    this.r = rng(seed);
    this.clock = 0;
    this.floor = -1e3; // ground height of the fight: specks come to rest there
    this.plane = { value: { x: 0, y: 1, z: 0 } };
    this.emitters = [];
    const uniforms = { ...sceneUniforms, uClock: { value: 0 }, uPlane: this.plane };
    this.uClock = uniforms.uClock;
    this.specks = new Records({ name: 'fx:specks', geometry: quad(), attributes: ['aPos', 'aVel', 'aLook', 'aTone', 'aMove'], capacity: mobile ? 420 : 900, vertexShader: SPECK_VERT, fragmentShader: SPECK_FRAG, uniforms });
    this.strokes = new Records({ name: 'fx:strokes', geometry: strip(mobile ? 18 : 28), attributes: ['aP0', 'aP1', 'aP2', 'aP3', 'aTime', 'aInk', 'aInk2'], capacity: 112, keep: 40, vertexShader: STROKE_VERT, fragmentShader: STROKE_FRAG, uniforms });
    this.object = new Group();
    this.object.name = 'battle-fx';
    this.object.add(this.specks.mesh, this.strokes.mesh);
    this.object.matrixAutoUpdate = false;
    scene.add(this.object);
    this.free = Array.from({ length: 40 }, (_, i) => 72 + i); // records for chalk and slips
    this.clear();
  }

  /** Nothing in the air any more. */
  clear() {
    this.emitters.length = 0;
    for (const b of [this.specks, this.strokes]) { b.data.fill(0); b.until = 0; b.touch(); }
    this.specks.data.forEach((_, i, d) => { if (i % 20 === 7) d[i] = 1; }); // life
    this.free = Array.from({ length: 40 }, (_, i) => 72 + i);
    this.held = 0;
    this.specks.mesh.visible = this.strokes.mesh.visible = false;
  }

  /** Both programs compile while loading, not at the first spark. */
  warm() { this.specks.mesh.visible = this.strokes.mesh.visible = true; }

  update(dt) {
    this.clock += dt;
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i];
      e.t += dt;
      if (e.t < 0) continue;
      const k = min(1, e.t / e.seconds), due = Math.floor(k * e.count);
      while (e.done < due) e.fn((e.done++ + 0.5) / e.count, e.done);
      if (k >= 1) this.emitters.splice(i, 1);
    }
    // Clock near zero again whenever the air is empty: 32-bit floats stay exact.
    if (this.clock > 300 && this.clock > this.specks.until && this.clock > this.strokes.until && !this.held) this.clock = this.specks.until = this.strokes.until = 0, this.clear();
    this.uClock.value = this.clock;
    this.specks.mesh.visible = this.clock <= this.specks.until;
    this.strokes.mesh.visible = this.held > 0 || this.clock <= this.strokes.until;
  }

  /** fn(k, n) `count` times over `seconds`, starting after `delay`. */
  emit(seconds, count, fn, delay = 0) { this.emitters.push({ t: -delay, seconds: max(seconds, 1e-3), count: max(1, Math.round(count)), fn, done: 0 }); }
  /** fn once after `delay`. */
  after(delay, fn) { this.emit(0.001, 1, fn, delay); }
  n(count) { return max(1, Math.round(count * this.rate)); }

  /** One speck. o: { life, size, end, color, glow, gravity, drag, spin, floor, delay }. */
  speck(kind, x, y, z, vx, vy, vz, o) {
    const b = this.specks, d = b.data, i = b.take(), c = linear(o.color), birth = this.clock + (o.delay ?? 0), size = o.size ?? 0.1;
    d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = birth;
    d[i + 4] = vx; d[i + 5] = vy; d[i + 6] = vz; d[i + 7] = o.life;
    d[i + 8] = size; d[i + 9] = o.end ?? size; d[i + 10] = SPECK[kind]; d[i + 11] = this.r();
    d[i + 12] = c[0]; d[i + 13] = c[1]; d[i + 14] = c[2]; d[i + 15] = o.glow ?? 0;
    d[i + 16] = o.gravity ?? 0; d[i + 17] = o.drag ?? 0; d[i + 18] = o.spin ?? 0; d[i + 19] = o.floor ?? this.floor;
    b.until = max(b.until, birth + o.life);
    b.touch();
  }

  /** `count` specks out of a ball at p: speed [from, to], up = extra upward speed, spread of the start (m). */
  burst(kind, p, count, { speed = [1, 3], up = 0.6, spread = 0.1, flat = 1, colors, size = [0.05, 0.1], life = [0.4, 0.8], grow = 1, ...o }) {
    const r = this.r;
    for (let i = this.n(count); i > 0; i--) {
      const a = r() * TAU, u = r() * 2 - 1, h = Math.sqrt(1 - u * u), v = speed[0] + (speed[1] - speed[0]) * r(), s = size[0] + (size[1] - size[0]) * r();
      const nx = cos(a) * h, ny = u * flat, nz = sin(a) * h;
      o.color = colors[(r() * colors.length) | 0]; o.size = s; o.end = s * grow; o.life = life[0] + (life[1] - life[0]) * r();
      this.speck(kind, p.x + nx * spread, p.y + ny * spread, p.z + nz * spread, nx * v, ny * v + up, nz * v, o);
    }
  }

  write(k, kind, p0, p1, p2, p3, { width = 0.1, colors = ['#ffffff', '#ffffff'], glow = 0, draw = 0.2, life = 0.6, fade = 0.3, delay = 0, extra = 0, extra2 = 0, random = this.r() }) {
    const b = this.strokes, d = b.data, a = linear(colors[0]), c = linear(colors[1] ?? colors[0]), birth = this.clock + delay;
    d[k] = p0.x; d[k + 1] = p0.y; d[k + 2] = p0.z; d[k + 3] = width;
    d[k + 4] = p1.x; d[k + 5] = p1.y; d[k + 6] = p1.z; d[k + 7] = STROKE[kind];
    d[k + 8] = p2.x; d[k + 9] = p2.y; d[k + 10] = p2.z; d[k + 11] = random;
    d[k + 12] = p3.x; d[k + 13] = p3.y; d[k + 14] = p3.z; d[k + 15] = glow;
    d[k + 16] = birth; d[k + 17] = draw; d[k + 18] = life; d[k + 19] = fade;
    d[k + 20] = a[0]; d[k + 21] = a[1]; d[k + 22] = a[2]; d[k + 23] = extra;
    d[k + 24] = c[0]; d[k + 25] = c[1]; d[k + 26] = c[2]; d[k + 27] = extra2;
    b.touch();
    return birth + life;
  }

  /** A brush stroke along the cubic curve p0..p3 ({ x, y, z }): drawn in `draw` s, gone after `life` s. */
  stroke(kind, p0, p1, p2, p3, o = {}) {
    const b = this.strokes;
    b.until = max(b.until, this.write(b.take(), kind, p0, p1, p2, p3, o));
  }

  /** A stroke from a to b that bows by `lift` metres up and `side` metres across. */
  arc(kind, a, b, { lift = 0.8, side = 0, ...o } = {}) {
    const dx = b.x - a.x, dz = b.z - a.z, l = hypot(dx, dz) || 1, sx = (dz / l) * side, sz = (-dx / l) * side;
    this.stroke(kind, a, { x: a.x + dx * 0.33 + sx, y: a.y + (b.y - a.y) * 0.33 + lift, z: a.z + dz * 0.33 + sz }, { x: a.x + dx * 0.7 + sx, y: a.y + (b.y - a.y) * 0.7 + lift, z: a.z + dz * 0.7 + sz }, b, o);
  }

  // -------------------------------------------------------------------------------- things that stay

  /** The chalk circle on the ground, drawn within `seconds`. -> { set(color, glow), fade(seconds) } */
  circle({ x, z, radius }, seconds = 0.6) {
    const n = 18, keys = [], g = this.ground, step = TAU / n, start = this.r() * TAU;
    const at = (a, r) => { const px = x + cos(a) * r, pz = z + sin(a) * r; return { x: px, y: g.heightAt(px, pz) + 0.035, z: pz }; };
    const arc = (a0, a1, r, o) => {
      const k = this.free.pop();
      if (k === undefined) return;
      const p0 = at(a0, r), p3 = at(a1, r), l = (4 / 3) * Math.tan((a1 - a0) / 4) * r;
      const p1 = { x: p0.x - sin(a0) * l, z: p0.z + cos(a0) * l }, p2 = { x: p3.x + sin(a1) * l, z: p3.z - cos(a1) * l };
      p1.y = p2.y = 0;
      // Heights through the thirds of the arc, so that the curve stays on the ground.
      const h1 = at(a0 + (a1 - a0) / 3, r).y, h2 = at(a0 + ((a1 - a0) * 2) / 3, r).y;
      p1.y = (-5 * p0.y + 18 * h1 - 9 * h2 + 2 * p3.y) / 6; p2.y = (2 * p0.y - 9 * h1 + 18 * h2 - 5 * p3.y) / 6;
      this.write(k * this.strokes.stride, 'chalk', p0, p1, p2, p3, { life: 1e6, fade: 0.01, ...o });
      this.held++;
      keys.push(k);
    };
    for (let i = 0; i < n; i++) arc(start + i * step, start + (i + 1.06) * step, radius, { width: 0.075, draw: seconds / n + 0.03, delay: (i / n) * seconds, colors: ['#fffaf0', '#fffaf0'] });
    for (let i = 0; i < 9; i++) arc(start + 0.4 + i * step * 2, start + 0.4 + (i * 2 + 1.35) * step, radius - 0.24, { width: 0.032, draw: 0.08, delay: seconds * (0.35 + i / 14), colors: ['#fffaf0', '#fffaf0'] });
    const { data, stride } = this.strokes;
    let gone = false;
    return {
      set: (color, glow = 0) => { const c = linear(color); for (const k of keys) { data.set(c, k * stride + 20); data[k * stride + 15] = glow; } this.strokes.touch(); },
      fade: (s = 0.5) => {
        if (gone) return;
        gone = true;
        for (const k of keys) { data[k * stride + 18] = this.clock - data[k * stride + 16] + s; data[k * stride + 19] = s; }
        this.strokes.touch();
        this.after(s, () => { for (const k of keys) { this.free.push(k); this.held--; } });
      },
    };
  }

  /** A paper slip that is moved by hand: set(p, { roll, size, dir }) each frame, picture 0 (pact) .. 5, part 0 | 1 | -1 (halves). */
  slip({ picture = 0, part = 0, glow = 0 } = {}) {
    const own = this.free.pop(), k = own ?? 72, a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 }, c = { x: 0, y: 0, z: 0 }, e = { x: 0, y: 0, z: 0 }, { data, stride } = this.strokes, o = k * stride;
    this.held++;
    const life = 1e6;
    this.write(o, 'slip', a, b, c, e, { width: 0.09, draw: 0, life, fade: 0.01, extra: picture, extra2: part, colors: [PAPER, INK], glow });
    let gone = false;
    const h = {
      x: 0, y: 0, z: 0,
      /** Centre, lean to the side (radians, in the picture plane towards dx, dz), length. */
      set: (x, y, z, { roll = 0, size = 0.42, dx = 1, dz = 0, tilt = 0 } = {}) => {
        h.x = x; h.y = y; h.z = z;
        const s = sin(roll) * size * 0.5, u = cos(roll) * size * 0.5;
        const ux = dx * s + dz * tilt * size * 0.5, uz = dz * s - dx * tilt * size * 0.5;
        for (const [i, q] of [[0, -1], [4, -0.333], [8, 0.333], [12, 1]]) { data[o + i] = x + ux * q; data[o + i + 1] = y + u * q; data[o + i + 2] = z + uz * q; }
        data[o + 3] = size * 0.24;
        this.strokes.touch();
        return h;
      },
      tear: (part) => { data[o + 27] = part; this.strokes.touch(); },
      glow: (g) => { data[o + 15] = g; this.strokes.touch(); },
      drop: (s = 0.3) => {
        if (gone) return;
        gone = true;
        data[o + 18] = this.clock - data[o + 16] + s; data[o + 19] = s;
        this.strokes.touch();
        this.after(s, () => { if (own !== undefined) this.free.push(k); this.held--; });
      },
    };
    return h;
  }

  // -------------------------------------------------------------------------------- small vocabulary

  dust(p, amount = 1, color = DUST) {
    this.burst('puff', p, 8 * amount, { speed: [0.8, 2.2 * Math.sqrt(amount)], up: 0.35, flat: 0.2, spread: 0.2, colors: [color, '#efe2c4'], size: [0.07, 0.13], grow: 2.3, life: [0.4, 0.8], drag: 3, spin: 0.6 });
  }
  shock(p, size = 1, color = '#fff6dc', life = 0.4, glow = 0.7) { this.speck('shock', p.x, p.y, p.z, 0, 0, 0, { life, size: size * 0.2, end: size, color, glow, floor: -1e3 }); }
  ring(p, size = 0.8, color = '#ffffff', life = 0.35, glow = 0.8) { this.speck('ring', p.x, p.y, p.z, 0, 0, 0, { life, size: size * 0.25, end: size, color, glow, spin: this.ground.heightAt(p.x, p.z), floor: -1e3 }); }
  glow(p, size, color, life = 0.4, glow = 1) { this.speck('glow', p.x, p.y, p.z, 0, 0, 0, { life, size, end: size * 1.15, color, glow, spin: this.ground.heightAt(p.x, p.z), floor: -1e3 }); }
  stars(p, count, colors = ['#fff2b0', '#ffd86a'], spread = 0.4) { this.burst('star', p, count, { speed: [0.3, 1.1], up: 0.5, spread, colors, glow: 0.8, size: [0.06, 0.15], grow: 0.5, life: [0.45, 0.9], drag: 2, floor: -1e3 }); }

  /** Where a blow lands: a star of brush strokes, a ring, a few specks. k: 0.6 light .. 1.6 heavy. */
  hit(p, element = 'none', k = 1) {
    const [, body, light] = TINT[element] ?? TINT.none, n = Math.round(6 + 3 * k), r = this.r, twist = r() * TAU;
    p = { x: p.x + this.eye.x * 0.55, y: p.y + this.eye.y * 0.55, z: p.z + this.eye.z * 0.55 }; // in front of the body
    this.glow(p, 1.15 * k, body, 0.26, 1);
    this.ring(p, 1.05 * k, body, 0.34, 0.6);
    this.speck('star', p.x, p.y, p.z, 0, 0, 0, { life: 0.2, size: 0.45 * k, end: 0.85 * k, color: light, glow: 0.8, floor: -1e3 });
    for (let i = 0; i < n; i++) {
      const a = twist + ((i + r() * 0.5) / n) * TAU, l = (0.45 + 0.6 * r()) * k, up = sin(a), across = cos(a), s = 0.26 * k;
      const q = (d) => ({ x: p.x + across * this.right.x * d, y: p.y + up * d, z: p.z + across * this.right.z * d });
      this.stroke('ink', q(s), q(s + l * 0.33), q(s + l * 0.66), q(s + l), { width: 0.085 * k, colors: [body, '#fffdf0'], glow: 0.8, draw: 0.07, life: 0.26, fade: 0.17 });
    }
  }
  /** Unit vector to the right of the picture, on the ground (the stage keeps it up to date). */
  right = { x: 1, z: 0 };
  /** Unit vector from the fight towards the camera. */
  eye = { x: 0, y: 0, z: 1 };
}

// ------------------------------------------------------------------------------------ the five elements
// cast(fx, a, b, big) starts the effect at a (the caster, { x, y, z, h }) towards b and returns the seconds until it
// arrives; land(fx, b, k) is what happens there. y is the ground, h the height of the creature.

const mid = (f, k = 0.55) => ({ x: f.x, y: f.y + f.h * k, z: f.z });
const between = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });
const around = (p, a, r, y = 0) => ({ x: p.x + cos(a) * r, y: p.y + y, z: p.z + sin(a) * r });

/** Specks of a kind that travel from a to b and arrive after about `seconds`. */
function fly(fx, kind, a, b, count, seconds, { spread = 0.3, lift = 1, ...o }) {
  const r = fx.r;
  for (let i = fx.n(count); i > 0; i--) {
    const life = seconds * (0.85 + 0.35 * r()), g = lift * 8, s = o.size0 * (0.7 + 0.6 * r());
    const sx = a.x + (r() - 0.5) * spread, sy = a.y + (r() - 0.5) * spread, sz = a.z + (r() - 0.5) * spread;
    const ex = b.x + (r() - 0.5) * spread, ey = b.y + (r() - 0.5) * spread, ez = b.z + (r() - 0.5) * spread;
    o.life = life; o.gravity = g; o.color = o.colors[(r() * o.colors.length) | 0]; o.size = s; o.end = s; o.delay = r() * 0.06; o.floor = -1e3;
    fx.speck(kind, sx, sy, sz, (ex - sx) / life, (ey - sy) / life + g * life * 0.5, (ez - sz) / life, o);
  }
}

export const CAST = {
  mu(fx, a, b, big) {
    const [deep, body, light] = TINT.mu, from = mid(a, 0.6), to = mid(b);
    if (!big) {
      fly(fx, 'leaf', from, to, 18, 0.3, { size0: 0.2, colors: [body, light, deep], spin: 9, lift: 0.7, spread: 0.45 });
      fx.arc('ink', from, to, { lift: 0.45, side: 0.35, width: 0.15, colors: [body, light], glow: 0.3, draw: 0.24, life: 0.42, fade: 0.26 });
      fx.arc('ink', from, to, { lift: 0.25, side: -0.4, width: 0.06, colors: [deep, body], glow: 0.2, draw: 0.28, life: 0.42, fade: 0.22 });
      return 0.28;
    }
    // Vines run through the ground and rise around the target.
    for (let i = 0; i < 3; i++) fx.arc('vine', { ...a, y: a.y + 0.05 }, { ...b, y: b.y + 0.05 }, { lift: 0.12, side: (i - 1) * 0.7, width: 0.16, colors: [deep, body], draw: 0.3, life: 0.85, fade: 0.25 });
    for (let i = 0; i < 7; i++) {
      const w = (i / 7) * TAU, r0 = 0.65 + b.h * 0.35, H = b.h + 0.7;
      fx.stroke('vine', around(b, w, r0), around(b, w + 0.5, r0 * 1.3, H * 0.5), around(b, w + 1.5, r0 * 0.9, H * 1.15), around(b, w + 2.7, r0 * 0.25, H * 0.7), { width: 0.17, colors: [deep, body], draw: 0.26, life: 0.95, fade: 0.3, delay: 0.24 + i * 0.018 });
    }
    fx.emit(0.4, fx.n(26), (k) => { const p = around(b, k * 14, 0.9 - 0.3 * k, k * (b.h + 0.6)); fx.speck('leaf', p.x, p.y, p.z, -sin(k * 14) * 2, 1.4, cos(k * 14) * 2, { life: 0.7, size: 0.13, color: k * 20 % 2 < 1 ? body : light, spin: 7, drag: 1.5, gravity: 1.5 }); }, 0.2);
    return 0.5;
  },
  huo(fx, a, b, big) {
    const [deep, body, light] = TINT.huo, from = mid(a, 0.6), to = mid(b);
    fx.glow(from, 0.6, body, 0.25);
    const n = big ? 3 : 1, T = big ? 0.32 : 0.24;
    for (let i = 0; i < n; i++) fx.arc('flame', from, to, { lift: 0.4 + (i === 1 ? 0.5 : 0), side: n > 1 ? (i - 1) * 0.95 : 0.25, width: big ? 0.32 : 0.24, colors: [deep, body], glow: 0.6, draw: T, life: T + 0.26, fade: 0.24, delay: i * 0.03 });
    fx.emit(T, fx.n(big ? 26 : 12), (k) => { const p = between(from, to, k), r = fx.r; fx.speck('spark', p.x, p.y + 1.2 * k * (1 - k), p.z, (r() - 0.5) * 2.4, r() * 2.2, (r() - 0.5) * 2.4, { life: 0.35 + r() * 0.3, size: 0.07, end: 0.02, color: light, glow: 1, gravity: 3 }); });
    return T;
  },
  tu(fx, a, b, big) {
    const [deep, body] = TINT.tu, from = mid(a, 0.3), to = mid(b);
    fx.dust(a, 0.8, '#cfae7c');
    if (!big) { fly(fx, 'clod', from, to, 8, 0.34, { size0: 0.2, colors: [deep, body], lift: 2.4, spread: 0.4, spin: 8 }); fly(fx, 'puff', from, to, 4, 0.34, { size0: 0.13, colors: [DUST], lift: 2.2, spread: 0.3 }); return 0.33; }
    // A furrow runs to the target and bursts.
    fx.emit(0.4, 9, (k) => {
      const p = between(a, b, k * 0.95);
      p.y = fx.ground.heightAt(p.x, p.z);
      fx.burst('clod', p, 4, { speed: [0.6, 1.6], up: 2.4 + 1.5 * k, flat: 0.3, spread: 0.2, colors: [deep, body, '#8f6238'], size: [0.08, 0.17], life: [0.5, 0.8], gravity: 9, spin: 6 });
      fx.dust(p, 0.4, '#cfae7c');
    });
    return 0.42;
  },
  jin(fx, a, b, big) {
    const [deep, body, light] = TINT.jin, from = mid(a, 0.65), to = mid(b);
    fx.ring(from, 0.55, light, 0.25);
    fly(fx, 'shard', from, to, big ? 16 : 9, 0.22, { size0: 0.26, colors: [body, '#ffffff', deep], lift: 0.15, spread: 0.7 });
    if (big) for (let i = 0; i < 3; i++) { const p = between(from, to, 0.25 + i * 0.25); fx.after(0.05 + i * 0.05, () => fx.ring(p, 0.5 + i * 0.2, i % 2 ? '#b9cdf2' : light, 0.3, 0.3)); }
    return big ? 0.26 : 0.22;
  },
  shui(fx, a, b, big) {
    const [deep, body, light] = TINT.shui, from = mid(a, 0.6), to = mid(b, 0.5), T = big ? 0.4 : 0.3;
    for (let i = 0; i < (big ? 3 : 1); i++) fx.arc('water', from, to, { lift: big ? 1.7 : 1, side: big ? (i - 1) * 0.8 : 0, width: big ? 0.3 : 0.22, colors: [deep, body], draw: T, life: T + 0.3, fade: 0.28, delay: i * 0.03 });
    fx.emit(T, fx.n(big ? 24 : 12), (k) => { const p = between(from, to, k), r = fx.r; fx.speck('drop', p.x, p.y + (big ? 5 : 3) * k * (1 - k), p.z, (r() - 0.5) * 2, 0.6 + r(), (r() - 0.5) * 2, { life: 0.5, size: 0.09 + 0.06 * r(), color: r() < 0.5 ? light : body, gravity: 9 }); });
    return T;
  },
};
CAST.none = (fx, a) => { fx.dust(a, 0.4); return 0.05; };

export const LAND = {
  mu(fx, b, k) {
    const p = mid(b), [deep, body, light] = TINT.mu;
    fx.hit(p, 'mu', k);
    fx.burst('leaf', p, 16 * k, { speed: [1.6, 4.4], up: 1.2, colors: [deep, body, light], size: [0.13, 0.24], life: [0.6, 1.1], drag: 2.6, gravity: 2.5, spin: 6 });
  },
  huo(fx, b, k) {
    const p = mid(b), [, body, light] = TINT.huo;
    fx.hit(p, 'huo', k);
    fx.emit(0.22 * k, fx.n(11 * k), () => { const q = around(b, fx.r() * TAU, fx.r() * 0.5 * k, fx.r() * b.h * 0.5), s = 0.2 + 0.16 * fx.r(); fx.speck('flame', q.x, q.y + s, q.z, 0, 1.2 + fx.r() * k, 0, { life: 0.35 + 0.25 * fx.r(), size: s * 0.8 * k, end: s * 1.3 * k, color: fx.r() < 0.5 ? body : '#ffab38', glow: 0.35 }); });
    fx.burst('spark', p, 16 * k, { speed: [2, 5.5], up: 1.4, colors: [body, light], glow: 1, size: [0.05, 0.09], grow: 0.4, life: [0.35, 0.7], gravity: 6, drag: 1.2 });
    fx.emit(0.2, fx.n(4 * k), () => fx.speck('puff', p.x + (fx.r() - 0.5) * 0.5, p.y + 0.3, p.z + (fx.r() - 0.5) * 0.5, 0, 1.3, 0, { life: 0.9, size: 0.16 * k, end: 0.42 * k, color: '#6b5a58', drag: 1 }), 0.12);
  },
  tu(fx, b, k) {
    const p = mid(b, 0.4), [deep, body, light] = TINT.tu;
    fx.hit(p, 'tu', k);
    fx.shock(b, 1.7 * k, light, 0.45, 0.35);
    fx.burst('clod', p, 13 * k, { speed: [1.2, 3.4], up: 2.4, colors: [deep, body, '#8f6238'], size: [0.07, 0.17], life: [0.6, 1], gravity: 10, spin: 7 });
    fx.dust(b, 1.4 * k, '#d2b07c');
  },
  jin(fx, b, k) {
    const p = mid(b), [, body, light] = TINT.jin, R = fx.right, s = 0.95 * k;
    // One or two crescents of light, and the ringing after them.
    for (let i = 0; i < (k > 1.1 ? 3 : 1); i++) {
      const d = i % 2 ? -1 : 1, q = (x, y) => ({ x: p.x + R.x * x * s * d, y: p.y + y * s, z: p.z + R.z * x * s * d });
      fx.stroke('blade', q(-0.95, 0.75), q(0.1, 0.75), q(0.75, 0.1), q(0.8, -0.8), { width: 0.26 * k, colors: ['#9db8e6', light], glow: 0.45, draw: 0.08, life: 0.34, fade: 0.24, delay: i * 0.08 });
    }
    fx.hit(p, 'jin', k * 0.9);
    for (let i = 0; i < 3; i++) fx.after(0.05 + i * 0.09, () => fx.ring(p, (0.8 + i * 0.35) * k, i % 2 ? '#b9cdf2' : light, 0.4, 0.3));
    fx.burst('shard', p, 9 * k, { speed: [2, 4.4], up: 1, colors: [body, '#ffffff', '#9fb0ca'], size: [0.08, 0.16], life: [0.4, 0.75], gravity: 7, spin: 9 });
    fx.stars(p, 5 * k, [light, '#ffffff'], 0.5);
  },
  shui(fx, b, k) {
    const p = mid(b), [deep, body, light] = TINT.shui;
    fx.hit(p, 'shui', k);
    fx.shock(b, 1.5 * k, light, 0.5, 0.3);
    // A crown of water.
    for (let i = 0; i < 8; i++) { const w = (i / 8) * TAU + 0.4, r0 = (0.3 + b.h * 0.2) * k, H = 0.9 + 0.5 * fx.r(); fx.stroke('water', around(b, w, r0, 0.05), around(b, w, r0 * 1.5, H * k), around(b, w + 0.1, r0 * 2.3, 1.25 * H * k), around(b, w + 0.15, r0 * 3, 0.3), { width: 0.13 * k, colors: [deep, body], draw: 0.16, life: 0.5, fade: 0.3 }); }
    fx.burst('drop', p, 26 * k, { speed: [1.4, 3.8], up: 2.8, colors: [body, light, '#ffffff'], size: [0.08, 0.16], life: [0.5, 0.9], gravity: 10 });
  },
  none(fx, b, k) { const p = mid(b); fx.hit(p, 'none', k); fx.dust(b, 0.6 * k); },
};

/** A move that changes something: rising brush strokes in the element's colour around the one it is for. */
export function aura(fx, f, element = 'none', up = true) {
  const [deep, body, light] = TINT[element] ?? TINT.none, H = f.h + 0.5;
  for (let i = 0; i < 4; i++) {
    const w = (i / 4) * TAU, r = 0.45 + f.h * 0.4, y0 = up ? 0.05 : H, y1 = up ? H : 0.05;
    fx.stroke('ink', around(f, w, r, y0), around(f, w + 0.9, r * 1.15, y0 + (y1 - y0) * 0.33), around(f, w + 1.8, r, y0 + (y1 - y0) * 0.66), around(f, w + 2.7, r * 0.6, y1), { width: 0.07, colors: [i % 2 ? body : deep, light], glow: 0.45, draw: 0.3, life: 0.62, fade: 0.3, delay: i * 0.03 });
  }
  fx.shock(f, 1.1, light, 0.45, 0.5);
}

/** The ribbon that carries one element into the next: around the attacker and on to the target. */
export function ribbon(fx, a, b, from, to) {
  const c = [TINT[from]?.[1] ?? '#ffffff', TINT[to]?.[1] ?? '#ffffff'], p = mid(a, 0.5), r = 0.55 + a.h * 0.35;
  for (let i = 0; i < 2; i++) {
    const w = i * PI;
    fx.stroke('silk', around(p, w, r, -0.3), around(p, w + 1.7, r * 1.9, -0.05), around(p, w + 3.3, r * 1.9, 0.3), around(p, w + 5, r * 0.6, 0.6), { width: 0.1, colors: c, glow: 0.3, draw: 0.22, life: 0.55, fade: 0.25 });
  }
  fx.arc('silk', { ...p, y: p.y + 0.4 }, mid(b), { lift: 0.7, side: 0.5, width: 0.13, colors: c, glow: 0.35, draw: 0.3, life: 0.62, fade: 0.28, delay: 0.14 });
  // A dab of each of the five on the way: the wheel turns.
  ELEMENT_IDS.forEach((e, i) => fx.after(0.12 + i * 0.045, () => { const q = between(p, mid(b), (i + 0.5) / 5); q.y += 0.75; fx.speck('star', q.x, q.y, q.z, 0, 0.5, 0, { life: 0.5, size: 0.13, end: 0.05, color: TINT[e][1], glow: 0.7 }); }));
}

// ------------------------------------------------------------------------------------ talismans

/** Three quick strokes that the hero draws in the air in front of the right hand. */
export function drawInAir(fx, h, yaw, color = '#ffd66a') {
  const fxx = sin(yaw), fzz = cos(yaw), q = (x, y) => ({ x: h.x + fxx * 0.55 - fzz * x, y: h.y + h.h * 0.72 + y, z: h.z + fzz * 0.55 + fxx * x }), c = { width: 0.035, colors: [color, '#fffbe0'], glow: 0.7, draw: 0.09, life: 0.5, fade: 0.2 };
  fx.stroke('ink', q(-0.2, 0.2), q(-0.05, 0.27), q(0.1, 0.24), q(0.24, 0.17), c);
  fx.stroke('ink', q(0.2, 0.12), q(-0.05, 0.1), q(-0.25, 0), q(-0.05, -0.08), { ...c, delay: 0.09 });
  fx.stroke('ink', q(-0.05, -0.08), q(0.25, -0.12), q(0.2, -0.28), q(-0.12, -0.3), { ...c, delay: 0.18 });
  fx.stars(q(0.05, 0), 3, ['#ffe08a'], 0.25);
}

export const PICTURE = { pact: 0, hu: 1, lei: 2, ding: 3, chun: 4, yin: 5 };

/** What a talisman does when it arrives at f ({ x, y, z, h }). */
export const TALISMAN = {
  hu(fx, f) {
    const p = mid(f, 0.5);
    fx.speck('bubble', p.x, p.y, p.z, 0, 0, 0, { life: 1.5, size: 0.3, end: f.h * 0.55 + 0.28, color: '#ffe59a', glow: 0.55, floor: -1e3 });
    fx.shock(f, 1, '#ffe59a', 0.45);
    fx.stars(p, 6, ['#ffe59a', '#ffffff'], f.h * 0.5 + 0.3);
  },
  lei(fx, f) {
    const p = mid(f, 0.4), sky = { x: f.x + fx.right.x * 0.7, y: f.y + 5.2, z: f.z + fx.right.z * 0.7 };
    for (let i = 0; i < 3; i++) fx.arc('bolt', i ? between(sky, p, 0.3 * i) : sky, i ? around(f, i * 2.4, 0.9, 0.05) : p, { lift: 0, side: i ? 0.4 : 0, width: i ? 0.06 : 0.15, colors: ['#8fb4ff'], glow: 1, draw: 0.05, life: 0.34, fade: 0.1, delay: i * 0.05 });
    fx.glow(p, 1.7, '#bcd2ff', 0.3);
    fx.shock(f, 1.7, '#dfe9ff', 0.4, 0.9);
    fx.burst('spark', p, 16, { speed: [2.4, 6], up: 1.2, colors: ['#ffffff', '#a9c6ff', '#ffe98a'], glow: 1, size: [0.05, 0.08], grow: 0.4, life: [0.25, 0.55], gravity: 7 });
  },
  ding(fx, f) {
    for (let i = 0; i < 3; i++) {
      const y = f.h * (0.2 + 0.27 * i), r = 0.3 + f.h * 0.34, w0 = i * 0.9;
      for (const h of [0, PI]) { // two half circles make a rope around the body
        const a = w0 + h, q = (w, s) => around(f, w, r * s, y + 0.05 * sin(w * 2));
        fx.stroke('rope', q(a, 1), q(a + 0.85, 1.42), q(a + PI - 0.85, 1.42), q(a + PI, 1), { width: 0.055, colors: ['#ffd24a', '#fff2b8'], glow: 0.55, draw: 0.16, life: 1.3, fade: 0.3, delay: i * 0.06 + (h ? 0.08 : 0) });
      }
    }
    fx.shock(f, 1.3, '#ffd24a', 0.5);
    fx.after(0.2, () => fx.ring(mid(f), 0.7, '#ffe9a0', 0.3));
  },
  chun(fx, f) {
    aura(fx, f, 'mu');
    fx.emit(0.7, fx.n(20), (k) => { const p = around(f, k * 16, 0.3 + 0.4 * fx.r(), 0.1); fx.speck(k * 20 % 3 < 1 ? 'star' : 'petal', p.x, p.y, p.z, 0, 1 + fx.r(), 0, { life: 0.8, size: 0.09, color: k * 20 % 3 < 1 ? '#c8ff9a' : k * 20 % 3 < 2 ? '#ffc6d8' : '#a8e87a', glow: k * 20 % 3 < 1 ? 0.8 : 0, spin: 4, drag: 0.8 }); });
  },
  yin(fx, f, element = 'mu') {
    const [, body, light] = TINT[element] ?? TINT.mu;
    ELEMENT_IDS.forEach((e, i) => { const w = (i / 5) * TAU, chosen = e === element, r = chosen ? 1.2 : 0.9; fx.stroke('ink', around(f, w, r, 0.15), around(f, w + 0.8, r, 0.5), around(f, w + 1.6, r * 0.7, 0.8), around(f, w + 2.6, 0.1, f.h * 0.6), { width: chosen ? 0.17 : 0.07, colors: [TINT[e][1], chosen ? light : '#ffffff'], glow: 0.5, draw: 0.28, life: 0.6, fade: 0.28 }); });
    fx.after(0.3, () => { fx.ring(mid(f), 0.8, body, 0.4); fx.stars(mid(f), 6, [body, light]); });
  },
};

/** One tick of a lasting state around f; the stage calls it a few times a second. kind: element or state id. */
export function statusTick(fx, f, kind) {
  const r = fx.r, a = r() * TAU, q = around(f, a, 0.25 + f.h * 0.25 * r(), f.h * (0.2 + 0.7 * r()));
  if (kind === 'huo') { fx.speck('flame', q.x, q.y, q.z, 0, 0.7, 0, { life: 0.55, size: 0.17, end: 0.08, color: '#ff8a2a', glow: 0.4 }); if (r() < 0.4) fx.speck('spark', q.x, q.y, q.z, (r() - 0.5), 1.4, (r() - 0.5), { life: 0.5, size: 0.07, color: '#ffe27a', glow: 1 }); }
  else if (kind === 'mu') { const w = a; fx.stroke('vine', around(f, w, 0.5, 0.02), around(f, w + 0.6, 0.62, 0.15), around(f, w + 1.3, 0.55, 0.32), around(f, w + 2, 0.35, 0.3), { width: 0.1, colors: TINT.mu, draw: 0.3, life: 0.9, fade: 0.3 }); }
  else if (kind === 'tu') fx.speck('clod', q.x, f.y + f.h + 0.25, q.z, 0, 0, 0, { life: 0.6, size: 0.12, color: '#8f6238', gravity: 6, spin: 3 });
  else if (kind === 'jin') fx.speck('shard', q.x, q.y, q.z, cos(a) * 0.5, 0.3, sin(a) * 0.5, { life: 0.5, size: 0.15, color: '#dfe7f4', gravity: 4, spin: 5 });
  else if (kind === 'shui') { fx.speck('flake', q.x, f.y + f.h + 0.2, q.z, (r() - 0.5) * 0.3, -0.35, (r() - 0.5) * 0.3, { life: 1, size: 0.12, color: '#e2fbff', glow: 0.5, spin: 1.5 }); if (r() < 0.3) fx.speck('puff', q.x, q.y, q.z, 0, 0.25, 0, { life: 0.8, size: 0.07, end: 0.16, color: '#dff2ff' }); }
  else if (kind === 'good') { fx.speck('star', q.x, q.y - f.h * 0.3, q.z, 0, 0.9, 0, { life: 0.7, size: 0.1, end: 0.04, color: '#ffe59a', glow: 0.6, floor: -1e3 }); if (r() < 0.35) fx.stroke('ink', around(f, a, 0.4, 0.05), around(f, a + 0.5, 0.42, f.h * 0.35), around(f, a + 1, 0.38, f.h * 0.7), around(f, a + 1.4, 0.3, f.h), { width: 0.05, colors: ['#ffd76a', '#fff6cf'], glow: 0.4, draw: 0.3, life: 0.6, fade: 0.3 }); }
  else if (kind === 'stun') fx.speck('star', f.x + cos(a) * 0.35, f.y + f.h + 0.18, f.z + sin(a) * 0.35, -sin(a), 0, cos(a), { life: 0.6, size: 0.14, color: '#ffe27a', glow: 0.7, drag: 0.6 });
}
