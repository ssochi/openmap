// Moving air and water life: everything in the air and on the water that shows a place is alive.
//
//   map.atmosphere();                                  // picks by terrain, water, trees and hour
//   map.atmosphere({ mist: 1.5, streaks: 0.5, leaves: 0, falls: [{ x, z, y, width, drop, dx, dz }] });
//
// Two shader programs, three or four draws, no per-frame allocation, all motion in the vertex shaders:
//
//   drift    instanced quads in a box that wraps around the camera: pollen, parachute seeds, leaves falling
//            from the trees near the player, fireflies
//   rain     the same material, only drawn while a storm blows
//   anchored instanced quads fixed to the world: mist pockets over water and hollows, spray, drops and churned
//            foam at the foot of falls, foam collars and wakes around stones in the water, rings and
//            sparkles on lakes. The nearest ones are copied into one buffer when the camera has moved on
//   streaks  thin ribbons of wind over the grass, running with the gusts
//
// The pure parts (findFalls, waterStones, mistSpots, waterSpots, airState) run in Node and are tested there.
import {
  AddEquation, BufferAttribute, CustomBlending, DataTexture, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  LinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, RGBAFormat, ShaderMaterial, UnsignedByteType, Vector2, Vector3, Vector4, Color,
} from 'three';
import { clamp, rng, smoothstep } from '../modeler/math.js';
import { assetInfo, assetParts } from '../assets/index.js';
import { SCENE_GLSL, sceneUniforms } from '../render/scene.js';
import { defineBlock } from '../render/tier.js';
import { createHeightTexture } from './terrainMaterial.js';

/** Card kinds (aData.x). */
export const CARD = Object.freeze({
  pollen: 0, seed: 1, leaf: 2, firefly: 3, rain: 4, mist: 5, spray: 6, drop: 7, wake: 8, ring: 9, glint: 10, churn: 11,
});

/** Every key is a multiplier (0 = off, 1 = the default for this map). falls: extra waterfalls. */
export const ATMOSPHERE_DEFAULTS = {
  pollen: 1, seeds: 1, leaves: 1, fireflies: 1, streaks: 1, mist: 1, spray: 1, foam: 1, rings: 1, sparkles: 1, rain: 1, falls: null, seed: 1,
};

// Instances per kind: [desktop, phone].
const DRIFT = { pollen: [260, 110], seed: [70, 34], leaf: [320, 140], firefly: [170, 120] };
const RAIN = [1500, 700];
const STREAKS = [40, 20];
const STREAK_SEGMENTS = 30;
// Anchored cards: capacity [desktop, phone] and range (m).
const ANCHORED = {
  mist: { cap: [56, 24], range: 230 },
  spray: { cap: [90, 44], range: 420 },
  drop: { cap: [90, 36], range: 90 },
  churn: { cap: [6, 3], range: 260 },
  wake: { cap: [48, 24], range: 90 },
  ring: { cap: [36, 18], range: 75 },
  glint: { cap: [110, 50], range: 130 },
};
/** The anchored buffer is refilled when the camera has moved this far (m). */
const REFILL = 9;

// ------------------------------------------------------------------------------------ shaders

const AIR_GLSL = /* glsl */ `
uniform sampler2D uHeightMap;
uniform float uTerrainSize, uTerrainRes;
float airGround(vec2 xz) {
  vec2 uv = (xz / uTerrainSize + 0.5) * (uTerrainRes - 1.0) / uTerrainRes + 0.5 / uTerrainRes;
  return textureLod(uHeightMap, clamp(uv, 0.0, 1.0), 0.0).r;
}
/** The gust that rolls over the grass (Grass.js), 0..1. */
float airGust(vec2 xz) {
  float ph = dot(xz, uWindDir) * 0.19;
  float cr = dot(xz, vec2(-uWindDir.y, uWindDir.x)) * 0.07;
  float g = sin(uTime * 1.5 - ph + sin(cr + uTime * 0.3) * 1.7) * 0.5 + 0.5;
  return g * g;
}
float airHash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
`;

const CARD_VERT = /* glsl */ `
${SCENE_GLSL}
${AIR_GLSL}
uniform sampler2D uLeafMap;
uniform vec3 uCamPos;
uniform vec4 uAirA; // mist, night, day, rain
uniform float uSeaY; // drifting things stay above it
uniform vec2 uDrift; // metres the wind has blown so far
attribute vec4 aPos;  // drift: unit seeds; anchored: world position, random
attribute vec4 aData; // kind, size, two kind-specific numbers
varying vec2 vUv;
varying vec4 vCard; // kind, opacity, two kind-specific numbers
varying vec3 vTint;
varying vec3 vWorld;

void main() {
  float kind = aData.x, size = aData.y, rnd = aPos.w;
  vec2 q = position.xy; // -1..1
  vUv = q;
  vTint = vec3(1.0);
  vCard = vec4(kind, 1.0, rnd, 0.0);
  vec3 wind = vec3(uWindDir.x, 0.0, uWindDir.y) * uWindStrength;
  vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 p;
  float a = 1.0;

  if (kind < 4.5) {
    // ---- drifting in a box around the camera
    float box = kind < 0.5 ? 30.0 : kind < 1.5 ? 34.0 : kind < 2.5 ? 34.0 : kind < 3.5 ? 40.0 : 24.0;
    float blown = kind < 0.5 ? 0.35 : kind < 1.5 ? 1.15 : kind < 2.5 ? 0.9 : kind < 3.5 ? 0.0 : 2.6;
    float top = kind < 0.5 ? 5.0 : kind < 1.5 ? 4.2 : kind < 2.5 ? 7.5 : kind < 3.5 ? 2.2 : 13.0;
    float fall = kind < 0.5 ? 0.02 : kind < 1.5 ? 0.07 : kind < 2.5 ? 0.85 + 0.5 * rnd : kind < 3.5 ? 0.0 : 17.0;
    p.xz = aPos.xz * box + uDrift * blown;
    float t = uTime + rnd * 71.0;
    float sway = kind < 0.5 ? 0.3 : kind < 1.5 ? 0.55 : kind < 2.5 ? 0.65 : kind < 3.5 ? 1.1 : 0.0;
    p.xz += vec2(sin(t * 0.9 + rnd * 40.0), cos(t * 0.73 + rnd * 23.0)) * sway;
    vec2 c = uCamPos.xz - box * 0.5;
    p.xz = c + mod(p.xz - c, box);
    float h01 = fract(aPos.y - fall * uTime / top);
    float ground = max(airGround(p.xz), uSeaY);
    vec2 e = abs(p.xz - uCamPos.xz) / (box * 0.5);
    a = (1.0 - smoothstep(0.72, 1.0, max(e.x, e.y))) * smoothstep(0.0, 0.05, h01) * (1.0 - smoothstep(0.93, 1.0, h01));
    if (kind < 3.5) p.y = ground + 0.15 + h01 * top;
    else p.y = max(ground, uCamPos.y - 5.0) + h01 * top;
    vec3 v = p - uCamPos;
    float dist = length(v);

    if (kind < 0.5) {
      // Pollen: specks that light up against the sun.
      float toward = max(dot(v / dist, uSunDir), 0.0);
      a *= uAirA.z * (0.3 + 1.5 * toward * toward * toward) * smoothstep(0.4, 1.2, dist);
      p += (camR * q.x + camU * q.y) * size;
    } else if (kind < 1.5) {
      // Parachute seeds: they hang and rock under their tuft; gusts lift them.
      p.y += airGust(p.xz) * 0.5 + sin(t * 0.8) * 0.25;
      float tilt = sin(t * 1.1 + rnd * 9.0) * 0.35 - 0.25;
      vec2 r = vec2(q.x * cos(tilt) - q.y * sin(tilt), q.x * sin(tilt) + q.y * cos(tilt));
      a *= (uAirA.z * 0.95 + uAirA.y * 0.12) * smoothstep(1.4, 3.2, dist) * (1.0 - uAirA.w);
      p += (camR * r.x + camU * r.y) * size;
    } else if (kind < 2.5) {
      // Leaves: only under and downwind of trees (uLeafMap: colour, density), tumbling as they fall.
      vec4 leaf = textureLod(uLeafMap, (p.xz - wind.xz * 2.0) / uTerrainSize + 0.5, 0.0);
      a *= step(rnd * 0.8 + 0.03, leaf.a * 1.5) * smoothstep(1.3, 3.0, dist);
      float sp = t * (1.6 + rnd * 1.8), yaw = rnd * 40.0 + t * 0.7;
      vec3 ax = vec3(cos(yaw), sin(sp) * 0.7, sin(yaw));
      vec3 ay = normalize(cross(ax, vec3(sin(sp * 0.7) * 0.6, 1.0, cos(sp * 0.9) * 0.6)));
      ax = normalize(ax);
      p += (ax * q.x + ay * q.y * 0.62) * size;
      vec3 n = cross(ay, ax);
      float lit = 0.55 + 0.45 * abs(dot(n, uSunDir));
      vTint = leaf.rgb * (0.82 + 0.4 * fract(rnd * 7.3)) * lit;
    } else if (kind < 3.5) {
      // Fireflies: small swarms, slow loops, each with its own pulse.
      float swarm = smoothstep(0.4, 0.52, textureLod(uCloudField, p.xz * 0.0021 + 0.17, 0.0).r);
      p += vec3(sin(t * 0.61 + rnd * 9.0), sin(t * 0.9 + rnd * 31.0) * 0.35, cos(t * 0.53 + rnd * 17.0)) * 0.9;
      float pulse = smoothstep(0.1, 0.9, sin(t * (1.1 + rnd) + rnd * 60.0) * 0.5 + 0.5);
      a *= uAirA.y * swarm * (0.12 + 0.88 * pulse) * (1.0 - uAirA.w) * smoothstep(1.5, 5.0, dist);
      p += (camR * q.x + camU * q.y) * size;
    } else {
      // Rain: long thin drops along their path.
      vec3 dir = normalize(vec3(wind.x * blown, -fall, wind.z * blown));
      vec3 side = normalize(cross(dir, v));
      a *= uAirA.w * smoothstep(1.5, 6.0, dist);
      p += side * (q.x * (size + dist * 0.0007)) + dir * (q.y * 0.5);
    }
  } else if (kind < 5.5) {
    // ---- mist: an upright bank of haze, aData.zw = height, floor of its strength
    float t = uTime * 0.05 + rnd * 30.0;
    p = aPos.xyz + vec3(sin(t), 0.0, cos(t * 0.8)) * 5.0;
    vec3 v = p - uCamPos;
    float dist = length(v.xz);
    vec3 side = vec3(-v.z, 0.0, v.x) / max(dist, 0.1);
    a = max(uAirA.x, aData.w) * smoothstep(7.0, 24.0, dist) * (1.0 - smoothstep(170.0, 230.0, dist));
    vCard.w = aPos.y;
    p += side * (q.x * size);
    p.y += aData.z * (q.y * 0.5 + 0.42);
    vUv = vec2(q.x, q.y);
  } else if (kind < 6.5) {
    // ---- spray: puffs thrown out from the foot of a fall, aData.zw = way out (x, z), length = reach
    float life = 1.5 + rnd * 1.5, t = fract(uTime / life + rnd * 13.7);
    vec2 out2 = aData.zw;
    float reach = length(out2);
    float jitter = airHash(rnd * 91.0 + floor(uTime / life + rnd * 13.7));
    p = aPos.xyz;
    p.xz += out2 * (0.12 + t * (0.5 + 0.6 * jitter)) + wind.xz * t * t * 1.2;
    p.y += reach * (1.5 * t - 1.05 * t * t) * (0.5 + 0.7 * jitter) + size * 0.2;
    float s = size * (0.45 + 1.25 * sqrt(t));
    a = smoothstep(0.0, 0.12, t) * (1.0 - t) * (1.0 - t);
    vCard.w = t;
    a *= smoothstep(1.5, 7.0, distance(p, uCamPos));
    p += (camR * q.x + camU * q.y) * s;
  } else if (kind < 7.5) {
    // ---- drops: thrown up in short arcs
    float life = 0.7 + rnd * 0.6, k = uTime / life + rnd * 5.3, t = fract(k), jitter = airHash(rnd * 57.0 + floor(k));
    vec2 out2 = aData.zw * (0.35 + 0.9 * jitter);
    float up = length(aData.zw) * (0.9 + 0.9 * jitter);
    p = aPos.xyz + vec3(out2.x * t, up * t * 1.9 - up * 1.9 * t * t, out2.y * t);
    a = 1.0 - t * t;
    p += (camR * q.x + camU * q.y) * size * (0.7 + 0.6 * jitter);
  } else if (kind < 8.5 || kind > 10.5) {
    // ---- foam collar with a wake, and the churned water under a fall: flat, aData.zw = flow
    p = aPos.xyz;
    vec2 f = aData.zw;
    float speed = length(f);
    vec2 d = speed > 0.01 ? f / speed : vec2(0.0, 1.0);
    vec2 m = kind < 8.5 ? vec2(q.x * 2.6, 1.5 + q.y * 3.7) : q; // in stone radii: a longer tail downstream
    if (kind < 8.5 && speed < 0.05) m = q * 2.0;
    vUv = m;
    vCard.w = speed;
    p.xz += (d * m.y + vec2(-d.y, d.x) * m.x) * size;
    a = 1.0 - smoothstep(60.0, 90.0, distance(p, uCamPos)) * step(kind, 8.5);
  } else if (kind < 9.5) {
    // ---- rings: something touched the water. A new place every time
    float period = mix(5.0 + 7.0 * rnd, 0.9 + 0.5 * rnd, uAirA.w);
    float life = mix(3.2, 0.8, uAirA.w), k = uTime / period + rnd * 17.0, t = fract(k) * period / life;
    float n = floor(k) + rnd * 100.0;
    p = aPos.xyz + vec3(airHash(n) - 0.5, 0.0, airHash(n + 3.1) - 0.5) * 5.0;
    float dist = distance(p, uCamPos);
    a = step(t, 1.0) * (1.0 - t) * (1.0 - smoothstep(40.0, 75.0, dist)) * smoothstep(-0.05, 0.15, p.y - airGround(p.xz));
    vCard.w = t;
    p.xz += q * size * mix(1.0, 0.45, uAirA.w);
  } else {
    // ---- sparkles: four-pointed glints where the water mirrors the sun
    p = aPos.xyz + vec3(sin(uTime * 0.3 + rnd * 50.0), 0.0, cos(uTime * 0.23 + rnd * 70.0)) * 1.5;
    vec3 v = uCamPos - p;
    float dist = length(v);
    vec3 h = normalize(uSunDir + v / dist);
    float path = smoothstep(0.86, 0.985, h.y) * step(0.0, uSunDir.y);
    float k = uTime * (0.7 + rnd * 0.8) + rnd * 37.0;
    float tw = sin(fract(k) * 3.14159);
    a = path * pow(tw, 6.0) * step(0.45, airHash(floor(k) + rnd * 11.0)) * (1.0 - smoothstep(90.0, 130.0, dist)) * smoothstep(4.0, 9.0, dist) * (1.0 - uAirA.w);
    a *= step(0.05, p.y - airGround(p.xz));
    float turn = 0.25;
    vec2 r = vec2(q.x * cos(turn) - q.y * sin(turn), q.x * sin(turn) + q.y * cos(turn));
    p += (camR * r.x + camU * r.y) * size * (0.35 + 0.65 * min(dist / 30.0, 1.6)) * (0.6 + 0.4 * tw);
  }

  vWorld = p;
  vCard.y = a;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = a > 0.004 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0); // nothing to draw: outside the clip space
}`;

const CARD_FRAG = /* glsl */ `
${SCENE_GLSL}
${AIR_GLSL}
uniform vec4 uAirA;
varying vec2 vUv;
varying vec4 vCard;
varying vec3 vTint;
varying vec3 vWorld;

float airNoise(vec2 p) { return textureLod(uCloudField, p, 0.0).r; }

void main() {
  float kind = vCard.x, a = vCard.y, r = length(vUv), glow = 0.0;
  vec3 light = uAmbientSky * 0.5 + uSunColor * (max(uSunDir.y, 0.0) * 0.3 + 0.05) * 1.0;
  vec3 col = light;
  if (kind < 0.5) {
    a *= exp(-r * r * 5.0);
    col = uSunColor * 0.5;
    glow = 1.0;
  } else if (kind < 1.5) {
    // A fan of fine hairs on a stalk with the seed at its end.
    vec2 q = vUv - vec2(0.0, -0.1);
    float d = length(q), ang = atan(q.x, q.y);
    float fan = 1.0 - smoothstep(1.0, 1.25, abs(ang));
    float hair = (0.18 + 0.82 * smoothstep(0.3, 1.0, abs(cos(ang * 8.0)))) * smoothstep(0.05, 0.4, d) * (1.0 - smoothstep(0.62, 0.95, d)) * fan;
    float rim = smoothstep(0.5, 0.75, d) * (1.0 - smoothstep(0.78, 1.0, d)) * fan;
    float stalk = (1.0 - smoothstep(0.02, 0.06, abs(vUv.x))) * step(-0.75, vUv.y) * step(vUv.y, 0.0) * 0.7;
    float seed = 1.0 - smoothstep(0.07, 0.13, length((vUv - vec2(0.0, -0.8)) * vec2(1.7, 0.8)));
    a *= max(max(hair * 0.85, rim * 0.3), max(stalk, seed));
    col = mix(light * 1.05, light * vec3(0.42, 0.33, 0.2), seed);
  } else if (kind < 2.5) {
    // Pointed leaf with a pale midrib.
    float half_ = 0.95 * (1.0 - vUv.x * vUv.x) * (1.0 - 0.25 * vUv.x);
    if (abs(vUv.y) > half_) discard;
    col = vTint * (uAmbientSky * 0.42 + uSunColor * (max(uSunDir.y, 0.0) * 0.42 + 0.08));
    col *= 1.0 + 0.25 * (1.0 - smoothstep(0.04, 0.12, abs(vUv.y))) - 0.12 * step(0.0, vUv.y);
  } else if (kind < 3.5) {
    float core = exp(-r * r * 22.0) + 0.28 * exp(-r * r * 4.5) * (1.0 - smoothstep(0.7, 1.0, r));
    col = mix(vec3(0.95, 1.0, 0.35), vec3(1.0, 0.85, 0.3), fract(vCard.z * 5.0)) * 1.7;
#ifdef OM_GRADE_FOLD
    col *= 0.45; // straight onto the canvas: brighter would clip to white
#endif
    a *= core;
    glow = 1.0;
  } else if (kind < 4.5) {
    a *= (1.0 - vUv.x * vUv.x) * (1.0 - vUv.y * vUv.y) * 0.55;
    col = uAmbientSky * 0.95 + uSunColor * 0.1;
  } else if (kind < 5.5) {
    // Mist: slow wisps, thinned out towards the edges, sinking softly into ground and water.
    float n = airNoise(vWorld.xz * 0.0011 + vec2(vWorld.y * 0.004, vCard.z) - uTime * 0.0006) * 0.6
            + airNoise(vec2(vUv.x * 0.035 + vCard.z * 3.0 + uTime * 0.0011, vUv.y * 0.014 + vCard.z)) * 0.6;
    float edge = (1.0 - vUv.x * vUv.x) * smoothstep(1.0, -0.35, vUv.y + (n - 0.55) * 0.9);
    float soft = smoothstep(0.0, 1.3, vWorld.y - max(airGround(vWorld.xz), vCard.w - 0.4));
    a *= edge * soft * smoothstep(0.32, 0.7, n);
    vec3 v = normalize(vWorld - cameraPosition);
    col = mix(omFogColor(v), uAmbientSky * 0.55 + uSunColor * 0.12, 0.4) * 1.04;
  } else if (kind < 6.5) {
    // Spray: a rounded puff that breaks up as it thins, bluish below, white on top.
    float n = airNoise(vUv * 0.016 + vCard.z * 7.0 + vCard.w * 0.012), n2 = airNoise(vUv * 0.041 + vCard.z * 3.0);
    float body = 1.0 - smoothstep(0.42, 0.72, r + (n - 0.5) * 1.5 + (n2 - 0.5) * 0.7 + vCard.w * 0.25);
    a *= body * 0.62 * (1.0 - smoothstep(0.7, 0.98, r)) * smoothstep(-0.1, 0.9, vWorld.y - airGround(vWorld.xz));
    col = light * mix(vec3(0.62, 0.76, 0.86), vec3(0.98), smoothstep(-0.7, 0.5, vUv.y + (n2 - 0.5) * 1.2));
  } else if (kind < 7.5) {
    a *= 1.0 - smoothstep(0.5, 1.0, r);
    col = light * 1.1;
  } else if (kind < 8.5) {
    // Foam around a stone (radius 1 at the origin) and its wake downstream (+y).
    float speed = vCard.w, t = uTime;
    float n = airNoise(vWorld.xz * 0.012 + vec2(0.0, vCard.z));
    float run = airNoise(vec2(vUv.x * 0.02 + vCard.z, vUv.y * 0.012 - t * speed * 0.012));
    float d = length(vUv);
    float width = 0.13 + 0.12 * run + (speed > 0.05 ? 0.16 * smoothstep(0.3, -1.0, vUv.y) : 0.05 * sin(t * 1.3 + vCard.z * 20.0));
    float foam = smoothstep(0.78, 0.86, d) * (1.0 - smoothstep(1.0 + width, 1.08 + width, d));
    if (speed > 0.05 && vUv.y > 0.0) {
      float arm = abs(abs(vUv.x) - (0.95 + vUv.y * 0.22));
      float line_ = (1.0 - smoothstep(0.04, 0.16 + vUv.y * 0.04, arm + (run - 0.5) * 0.9)) * smoothstep(0.47, 0.56, n * 0.5 + run * 0.5 + 0.09 - vUv.y * 0.04);
      float eddy = smoothstep(0.55, 0.62, run + 0.1 - vUv.y * 0.05 - abs(vUv.x) * 0.12) * step(d, 9.0) * smoothstep(0.9, 1.2, d);
      foam = max(foam, max(line_, eddy * 0.8) * (1.0 - smoothstep(2.4, 5.0, vUv.y)));
    }
    a *= foam * 0.92;
    col = light;
  } else if (kind < 9.5) {
    float t = vCard.w, w = 0.05 + 0.03 * t;
    float r1 = sqrt(t) * 0.95, r2 = r1 * 0.55;
    float ring = (1.0 - smoothstep(0.0, w, abs(r - r1))) + 0.6 * (1.0 - smoothstep(0.0, w, abs(r - r2))) * step(0.12, t);
    a *= ring * 0.8;
    col = uAmbientSky * 0.75 + uSunColor * 0.16;
  } else if (kind < 10.5) {
    vec2 q = abs(vUv);
    float star = exp(-r * r * 26.0) + max(0.0, 1.0 - q.x) * exp(-q.y * 26.0) * 0.7 + max(0.0, 1.0 - q.y) * exp(-q.x * 26.0) * 0.7;
    a *= star * (1.0 - smoothstep(0.75, 1.0, r));
    col = uSunColor * 0.55;
    glow = 1.0;
  } else {
    // Churned water at the foot of a fall: patches of foam torn apart and carried downstream (+y).
    float n = airNoise(vUv * vec2(0.085, 0.055) + vec2(vCard.z, -uTime * 0.022));
    float n2 = airNoise(vUv.yx * vec2(0.13, 0.17) - vec2(uTime * 0.04, vCard.z));
    float d = length(vUv * vec2(0.95, 1.0) - vec2(0.0, -0.35));
    float foam = smoothstep(0.47, 0.53, (n * 0.6 + n2 * 0.4) + 0.2 - d * 0.34);
    a *= foam * 0.85 * (1.0 - smoothstep(0.85, 1.0, r));
    col = light * mix(0.86, 1.0, n2);
  }
  if (a < 0.004) discard;
  if (glow < 0.5) {
    if (kind < 4.9 || kind > 5.9) col = omFog(col, vWorld, cameraPosition);
    gl_FragColor = vec4(omGrade(col), 1.0);
  } else {
    a *= 1.0 - omFogAmount(vWorld, cameraPosition);
    gl_FragColor = vec4(col, 1.0);
  }
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - glow)); // premultiplied; glowing cards only add
}`;

const STREAK_VERT = /* glsl */ `
${SCENE_GLSL}
${AIR_GLSL}
uniform vec3 uCamPos;
uniform vec4 uAirA;
uniform float uSeaY;
attribute vec4 aPos; // unit seeds
varying vec3 vStreak; // across -1..1, along 0..1, opacity
varying vec3 vWorld;
vec3 path(float u, vec2 start, float len, vec4 s) {
  // Rides over the ground with the wind; the bends grow where the gust is strong.
  vec2 side = vec2(-uWindDir.y, uWindDir.x);
  float along = u * len;
  float g = airGust(start + uWindDir * along);
  float bend = sin(u * 8.0 + s.x * 6.28 + uTime * 0.5) * (1.1 + 1.3 * s.y) + sin(u * 15.0 + s.z * 6.28) * 0.3 * (0.4 + g);
  vec2 xz = start + uWindDir * along + side * bend;
  // A wide mean of the ground: the line must not copy its steps.
  float ground = 0.0;
  for (int i = -2; i <= 2; i++) ground += max(airGround(xz + uWindDir * (float(i) * 4.0)), uSeaY) * 0.2;
  float y = ground + 1.0 + s.w * s.w * 3.4 + sin(u * 9.0 + s.y * 6.28) * (0.55 + 0.7 * s.z) + g * 0.35;
  return vec3(xz.x, y, xz.y);
}
void main() {
  // Each ribbon rests, runs once along a new path, rests again.
  float period = 7.0 + 5.0 * aPos.x, k = uTime / period + aPos.y * 9.0, n = floor(k), run = 3.4;
  float t = fract(k) * period / run;
  vec4 s = vec4(airHash(n + aPos.x * 31.0), airHash(n + aPos.y * 47.0 + 2.0), airHash(n + aPos.z * 53.0 + 5.0), airHash(n + aPos.w * 61.0 + 7.0));
  float blow = clamp(uWindStrength, 0.0, 2.5);
  float len = 26.0 + 20.0 * s.x;
  // Somewhere in the box around the camera (fixed to the world while it runs).
  vec2 c = uCamPos.xz - 38.0;
  vec2 start = c + mod(s.yz * 76.0 - c, 76.0) - uWindDir * len * 0.5;
  // The visible piece slides along the path and stretches in the middle of the run.
  float u = position.y;
  float head = t * 1.45, tail = head - 0.46;
  float at = mix(tail, head, u);
  vec3 p = path(at, start, len, s), p2 = path(at + 0.02, start, len, s);
  vec3 v = p - uCamPos;
  float dist = length(v);
  vec3 side = normalize(cross(p2 - p, v));
  float taper = sin(3.14159 * pow(u, 1.35));
  float w = (0.018 + 0.014 * s.w + dist * 0.0014) * (0.4 + 0.6 * taper); // the ends fade; thinner than a pixel they would break into dashes
  float a = step(t, 1.0) * step(airHash(n * 1.7 + aPos.z * 19.0), 0.3 + 0.32 * blow) * smoothstep(0.0, 0.15, t) * (1.0 - smoothstep(0.8, 1.0, t));
  // Wind lines belong to open ground: none runs up a cliff.
  float g0 = airGround(start), g1 = airGround(start + uWindDir * len * 0.33), g2 = airGround(start + uWindDir * len * 0.67), g3 = airGround(start + uWindDir * len);
  a *= 1.0 - smoothstep(0.3, 0.6, max(abs(g1 - g0), max(abs(g2 - g1), abs(g3 - g2))) / (len * 0.33));
  // One that runs straight at the eye would be a hard line: only those that cross the view are shown.
  float across = length(cross(normalize(p2 - p), v / dist));
  a *= smoothstep(5.0, 13.0, dist) * smoothstep(0.25, 0.65, across) * (1.0 - smoothstep(45.0, 70.0, dist)) * (0.85 * uAirA.z + 0.2) * min(1.0, 0.5 + 0.5 * blow);
  vStreak = vec3(position.x, u, a * taper);
  p += side * (position.x * w);
  vWorld = p;
  gl_Position = a > 0.004 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const STREAK_FRAG = /* glsl */ `
${SCENE_GLSL}
varying vec3 vStreak;
varying vec3 vWorld;
void main() {
  float a = vStreak.z * (1.0 - smoothstep(0.35, 1.0, abs(vStreak.x)));
  if (a < 0.004) discard;
  vec3 col = omFog(uAmbientSky * 0.55 + uSunColor * 0.2, vWorld, cameraPosition);
  gl_FragColor = vec4(omGrade(col), 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a);
}`;

// ------------------------------------------------------------------------------- pure helpers

/**
 * Waterfalls of a river: stretches where the surface drops steeply. Returns
 * [{ x, z, y (foot), top, drop, width, pool (level water below, m), dx, dz (unit flow direction), headX, headZ }], highest first.
 */
export function findFalls(samples, { slope = 0.55, minDrop = 1.6 } = {}) {
  const out = [];
  for (let i = 1; i < samples.length; i++) {
    const steep = (k) => {
      const a = samples[k - 1], b = samples[k], d = Math.hypot(b.x - a.x, b.z - a.z);
      return d > 1e-6 && (a.y - b.y) / d > slope;
    };
    if (!steep(i)) continue;
    const from = i - 1;
    // A short ledge does not end a fall.
    let end = i;
    for (let k = i + 1; k < samples.length && k <= end + 3; k++) if (steep(k)) end = k;
    // The foot is where the water has levelled out.
    let foot = end;
    while (foot + 1 < samples.length && foot < end + 8 && (samples[foot].y - samples[foot + 1].y) / Math.max(1e-6, Math.hypot(samples[foot + 1].x - samples[foot].x, samples[foot + 1].z - samples[foot].z)) > 0.1) foot++;
    end = foot;
    const a = samples[from], b = samples[end];
    // Level water below the foot, in metres: foam only lies flat there.
    let pool = 0;
    for (let k = end + 1; k < samples.length && b.y - samples[k].y < 0.12 && pool < b.half * 3; k++) pool = Math.hypot(samples[k].x - b.x, samples[k].z - b.z);
    const drop = a.y - b.y;
    if (drop >= minDrop) out.push({ x: b.x, z: b.z, y: b.y, top: a.y, drop, width: b.half * 1.5, pool, dx: b.dx, dz: b.dz, headX: a.x, headZ: a.z });
    i = end;
  }
  return out.sort((p, q) => q.drop - p.drop);
}

const _v = new Vector3();
/**
 * Where the outline of an instance crosses the height `level`: { x, z, radius } or null (all under or above).
 * `seed`: the geometry variant drawn for it.
 */
export function waterlineOf(inst, level, seed = inst.variant) {
  const parts = assetParts(inst.name, { seed, ...inst.params });
  const local = (level - inst.y) / inst.scale;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity, low = Infinity;
  for (const { geometry } of parts) {
    const box = geometry.boundingBox;
    const band = Math.max(0.12, (box.max.y - box.min.y) * 0.2);
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).applyQuaternion(inst.quaternion);
      if (_v.y > top) top = _v.y;
      if (_v.y < low) low = _v.y;
      if (Math.abs(_v.y - local) > band) continue;
      if (_v.x < x0) x0 = _v.x;
      if (_v.x > x1) x1 = _v.x;
      if (_v.z < z0) z0 = _v.z;
      if (_v.z > z1) z1 = _v.z;
    }
  }
  if (!(top > local + 0.04 / inst.scale) || low > local || x1 <= x0) return null;
  return {
    x: inst.x + ((x0 + x1) / 2) * inst.scale, z: inst.z + ((z0 + z1) / 2) * inst.scale,
    radius: ((x1 - x0 + z1 - z0) / 4) * inst.scale,
  };
}

/** Rocks and logs that stand in the water: [{ x, z, y, radius, fx, fz (flow, m/s; 0 on still water) }]. */
export function waterStones(map, { limit = 600, mobile = false } = {}) {
  const rivers = map.waters.filter((w) => w.samples);
  const out = [];
  // Phones draw two geometry variants per kind (variantLimit in scatterBatches.js): measure those, build no others.
  const variants = new Map(), keyOf = (inst) => `${inst.name}|${JSON.stringify(inst.params ?? null)}`;
  const rocks = map.scatterer.instances.filter((inst) => inst.name.startsWith('rock.'));
  if (mobile) {
    for (const inst of rocks) {
      const key = keyOf(inst), seeds = variants.get(key);
      if (!seeds) variants.set(key, [inst.variant]);
      else if (!seeds.includes(inst.variant)) seeds.push(inst.variant);
    }
    for (const seeds of variants.values()) seeds.sort((x, y) => x - y);
  }
  for (const inst of rocks) {
    const level = map.waterLevelAt(inst.x, inst.z);
    if (level === -Infinity) continue;
    const seeds = variants.get(keyOf(inst));
    const line = waterlineOf(inst, level, seeds ? seeds[seeds.indexOf(inst.variant) % 2] : inst.variant);
    if (!line || line.radius < 0.12 || line.radius > 9) continue;
    let fx = 0, fz = 0;
    for (const w of rivers) {
      let best = Infinity, hit = null;
      for (const s of w.samples) {
        const d = (s.x - line.x) ** 2 + (s.z - line.z) ** 2;
        if (d < best) { best = d; hit = s; }
      }
      if (hit && best < hit.half * hit.half) { fx = hit.dx * w.speed; fz = hit.dz * w.speed; }
    }
    out.push({ ...line, y: level, fx, fz });
    if (out.length >= limit) break;
  }
  return out;
}

/** Seeded places on open water near land: [{ x, y, z }], at least `depth` deep, within `reach` of the shore. */
export function waterSpots(map, { count = 400, reach = 40, depth = 0.35, seed = 1, sea = true, river = false } = {}) {
  const t = map.terrain, out = [];
  const waters = map.waters.filter((w) => (sea || w.kind !== 'sea') && (river || w.kind !== 'river'));
  if (!waters.length || !count) return out;
  // Every flooded cell once, thinned to what the search needs.
  const cells = [];
  let wet = 0;
  for (const w of waters) for (let k = 0; k < w.mask.length; k++) wet += w.mask[k];
  const r = rng(`water-spots:${map.seed}:${seed}`);
  const keep = Math.min(1, (count * 30) / Math.max(1, wet));
  for (const w of waters) for (let k = 0; k < w.mask.length; k++) if (w.mask[k] && r() < keep) cells.push(k);
  const land = landDistance(map);
  for (let tries = 0; tries < cells.length && out.length < count; tries++) {
    const k = cells[Math.floor(r() * cells.length)];
    if (land[k] > reach) continue;
    const x = (k % t.res) * t.cell - t.size / 2 + (r() - 0.5) * t.cell, z = Math.floor(k / t.res) * t.cell - t.size / 2 + (r() - 0.5) * t.cell;
    const y = map.waterLevelAt(x, z);
    if (y - t.heightAt(x, z) < depth) continue;
    out.push({ x, y, z });
  }
  return out;
}

/** Chamfer distance (m) of every grid cell to the nearest dry one, up to ~60 m; cached per set of waters. */
function landDistance(map) {
  if (map._landDist?.n === map.waters.length) return map._landDist.d;
  const { res, cell } = map.terrain;
  const d = new Float32Array(res * res);
  for (const w of map.waters) for (let k = 0; k < d.length; k++) if (w.mask[k]) d[k] = 1e4;
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const k = j * res + i;
    if (i > 0) d[k] = Math.min(d[k], d[k - 1] + cell);
    if (j > 0) d[k] = Math.min(d[k], d[k - res] + cell);
  }
  for (let j = res - 1; j >= 0; j--) for (let i = res - 1; i >= 0; i--) {
    const k = j * res + i;
    if (i < res - 1) d[k] = Math.min(d[k], d[k + 1] + cell);
    if (j < res - 1) d[k] = Math.min(d[k], d[k + res] + cell);
  }
  map._landDist = { n: map.waters.length, d };
  return d;
}

/**
 * Where mist gathers: over water near its shore and in hollows of the land. Returns
 * [{ x, y, z, width, height }], seeded, at least `spacing` metres apart.
 */
export function mistSpots(map, { spacing = 19, limit = 900, seed = 1 } = {}) {
  const t = map.terrain, out = [];
  const r = rng(`mist:${map.seed}:${seed}`);
  const step = Math.max(spacing, t.size / 60), half = t.size / 2 - 6, land = map.waters.length ? landDistance(map) : null;
  for (let z0 = -half; z0 < half; z0 += step) {
    for (let x0 = -half; x0 < half; x0 += step) {
      const x = x0 + r() * step * 0.8, z = z0 + r() * step * 0.8, keep = r(), w = r(), hgt = r();
      if (!t.inBounds(x, z)) continue;
      const water = map.waterLevelAt(x, z), ground = t.heightAt(x, z);
      if (water > -Infinity) {
        const k = Math.round((z + t.size / 2) / t.cell) * t.res + Math.round((x + t.size / 2) / t.cell);
        if (land[k] > 45 || keep > 0.9) continue;
        out.push({ x, y: water, z, width: 12 + 10 * w, height: 3.4 + 3 * hgt });
        continue;
      }
      // Hollow: clearly lower than the ring of ground around it, or a bank close to water.
      let ring = 0;
      for (let a = 0; a < 8; a++) ring += t.heightAt(x + Math.cos(a * 0.785) * 42, z + Math.sin(a * 0.785) * 42);
      const sunk = ring / 8 - ground;
      const near = map.waterDistanceAt(x, z) < 14;
      if ((sunk > 2.2 && keep < 0.75) || (near && sunk > -0.5 && keep < 0.6)) out.push({ x, y: ground, z, width: 13 + 11 * w, height: 3.6 + 3.4 * hgt });
    }
  }
  while (out.length > limit) out.splice(Math.floor(r() * out.length), 1);
  return out;
}

/**
 * RGBA8 map of falling leaves, res x res over the terrain: colour of the nearest broadleaf crowns (their sunlit
 * leaf colours, linear) and how many leaves fall there. `count` is the number of trees that shed.
 */
export function leafMap(terrain, instances, res = 256) {
  const sum = new Float32Array(res * res * 4);
  const cell = terrain.size / res, half = terrain.size / 2;
  const a = new Color(), b = new Color();
  const cache = new Map();
  let count = 0;
  for (const inst of instances) {
    if (!inst.name.startsWith('tree.') || inst.name === 'tree.dead') continue;
    const leaves = inst.params?.leaves ?? assetInfo(inst.name).params?.leaves;
    if (!Array.isArray(leaves) || leaves.length < 2) continue;
    const key = `${inst.name}|${leaves.join()}`;
    if (!cache.has(key)) {
      // A falling leaf is paler and yellower than the crown it left; needles hardly fall.
      a.set(leaves[Math.min(2, leaves.length - 1)]).lerp(b.set('#e8c65a'), inst.name === 'tree.blossom' ? 0 : 0.38);
      cache.set(key, { r: a.r, g: a.g, b: a.b, w: /pine|fir|spruce/.test(inst.name) ? 0.1 : inst.name === 'tree.blossom' ? 1.6 : 0.62 });
    }
    const c = cache.get(key);
    count++;
    const radius = Math.max((inst.radius || 2) * 1, 5.5 * inst.scale) + cell * 0.5;
    const ci = (inst.x + half) / cell - 0.5, cj = (inst.z + half) / cell - 0.5, R = radius / cell;
    for (let j = Math.max(0, Math.ceil(cj - R)); j <= Math.min(res - 1, cj + R); j++) {
      for (let i = Math.max(0, Math.ceil(ci - R)); i <= Math.min(res - 1, ci + R); i++) {
        const w = c.w * (1 - ((i - ci) ** 2 + (j - cj) ** 2) / (R * R)), k = (j * res + i) * 4;
        if (w <= 0) continue;
        sum[k] += c.r * w; sum[k + 1] += c.g * w; sum[k + 2] += c.b * w; sum[k + 3] += w;
      }
    }
  }
  const data = new Uint8Array(res * res * 4);
  for (let k = 0; k < data.length; k += 4) {
    const w = sum[k + 3];
    if (w <= 0) { data[k] = 150; data[k + 1] = 140; data[k + 2] = 50; continue; }
    for (let c = 0; c < 3; c++) data[k + c] = Math.round(255 * clamp(sum[k + c] / w));
    data[k + 3] = Math.round(255 * clamp(w));
  }
  return { data, res, count };
}

/**
 * What the air is doing (pure): amounts 0..1 from the shared scene state.
 *   hour       clock, or null (then the sun's height decides)
 *   sunY       y of the key light direction; stars 0..1
 *   weather / weatherAmount   as in the environment
 * Returns the `out` object: { mist, night, day, rain, dawn, dusk }.
 */
export function airState({ hour = null, sunY = 0.8, stars = 0, weather = null, weatherAmount = 1 }, out = {}) {
  const night = smoothstep(0.25, 0.8, stars);
  const day = smoothstep(-0.02, 0.15, sunY) * (1 - night);
  const w = weather ? weatherAmount : 0;
  const rain = weather === 'storm' ? w : 0;
  let mist;
  if (hour === null) mist = day * (1 - smoothstep(0.1, 0.42, sunY)) + night * 0.45;
  else {
    const near = (c, inner, outer) => { const d = Math.abs(((hour - c + 36) % 24) - 12); return 1 - smoothstep(inner, outer, d); };
    mist = Math.max(near(6.3, 1, 2.9), near(19.6, 0.7, 2.4) * 0.75, night * 0.45);
  }
  if (weather === 'misty') mist = Math.max(mist, w);
  else if (weather === 'overcast') mist = Math.max(mist, w * 0.35);
  out.mist = mist * (1 - rain * 0.6);
  out.night = night;
  out.day = day;
  out.rain = rain;
  out.dusk = smoothstep(0.03, 0.35, stars);
  out.dawn = hour === null ? 0 : 1 - smoothstep(1.2, 3, Math.abs(hour - 6.6));
  return out;
}

const _air = {}, _input = { hour: null, sunY: 0, stars: 0, weather: null, weatherAmount: 1 };
/** airState() of the running scene; the result object is reused. */
export function sceneAir(env, out = _air) {
  _input.hour = env?.time ?? null;
  _input.sunY = sceneUniforms.uSunDir.value.y;
  _input.stars = sceneUniforms.uStars.value;
  _input.weather = env ? env.weather ?? (env.time === null ? env.presetName : null) : null;
  _input.weatherAmount = env?.weatherAmount ?? 1;
  return airState(_input, out);
}

// --------------------------------------------------------------------------------- the layer

function quads(capacity, dynamic = false) {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const name of ['aPos', 'aData']) {
    const attr = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    if (dynamic) attr.setUsage(DynamicDrawUsage);
    g.setAttribute(name, attr);
  }
  g.instanceCount = 0;
  return g;
}

const BLEND = { transparent: true, depthWrite: false, side: 2, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor };
const _size = new Vector2();

/** Builds the atmosphere layer of a finished map (see WorldMap.layer). ctx = { map, terrain, env, mobile }. */
export function createAtmosphere({ map, terrain, env = null, mobile = false }, options = {}) {
  const o = { ...ATMOSPHERE_DEFAULTS, ...options };
  const tier = mobile ? 1 : 0;
  const r = rng(`atmosphere:${map.seed}:${o.seed}`);
  const group = new Group();
  group.name = 'atmosphere';
  const sea = map.waters.find((w) => w.kind === 'sea');
  const has = (kind) => env?.particles?.some((p) => p.object.name === `particles.${kind}`);

  const leaf = leafMap(terrain, o.leaves > 0 ? map.scatterer.instances : []);
  const leafTexture = new DataTexture(leaf.data, leaf.res, leaf.res, RGBAFormat, UnsignedByteType);
  leafTexture.minFilter = leafTexture.magFilter = LinearFilter;
  leafTexture.needsUpdate = true;

  const uniforms = {
    ...sceneUniforms,
    uHeightMap: { value: createHeightTexture(terrain) },
    uTerrainSize: { value: terrain.size },
    uTerrainRes: { value: terrain.res },
    uLeafMap: { value: leafTexture },
    uCamPos: { value: new Vector3() },
    uAirA: { value: new Vector4(0, 0, 1, 0) },
    uSeaY: { value: sea ? sea.level : -1e4 },
    uDrift: { value: new Vector2() },
  };
  const cards = new ShaderMaterial({ vertexShader: defineBlock() + CARD_VERT, fragmentShader: defineBlock() + CARD_FRAG, uniforms, ...BLEND });
  const add = (geometry, name, material = cards) => {
    const mesh = new Mesh(geometry, material);
    mesh.name = `air.${name}`;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 7; // after the water (5) and the ambient particles (6)
    group.add(mesh);
    return mesh;
  };

  // ---- drift: kinds are shuffled together, so a shorter draw thins all of them alike
  const amount = { pollen: has('motes') ? 0 : o.pollen, seed: o.seeds, leaf: leaf.count && !has('leaves') ? o.leaves : 0, firefly: has('fireflies') ? 0 : o.fireflies };
  const sizes = { pollen: [0.018, 0.034], seed: [0.09, 0.14], leaf: [0.085, 0.15], firefly: [0.18, 0.3] };
  const list = [];
  for (const [kind, counts] of Object.entries(DRIFT)) {
    const n = Math.round(counts[tier] * amount[kind]);
    for (let i = 0; i < n; i++) list.push([kind, r()]);
  }
  list.sort((a, b) => a[1] - b[1]);
  let drift = null;
  if (list.length) {
    const g = quads(list.length), pos = g.attributes.aPos.array, data = g.attributes.aData.array;
    list.forEach(([kind], i) => {
      pos.set([r(), r(), r(), r()], i * 4);
      data.set([CARD[kind], r.range(...sizes[kind]), 0, 0], i * 4);
    });
    g.instanceCount = list.length;
    drift = add(g, 'drift');
  }
  let rain = null;
  if (o.rain > 0) {
    const n = Math.round(RAIN[tier] * Math.min(2, o.rain)), g = quads(n);
    for (let i = 0; i < n; i++) {
      g.attributes.aPos.array.set([r(), r(), r(), r()], i * 4);
      g.attributes.aData.array.set([CARD.rain, r.range(0.006, 0.011), 0, 0], i * 4);
    }
    g.instanceCount = n;
    rain = add(g, 'rain');
    rain.visible = false;
  }

  // ---- anchored cards: sources per kind as flat rows of 8 numbers (aPos, aData)
  const sources = Object.fromEntries(Object.keys(ANCHORED).map((k) => [k, []]));
  const push = (kind, x, y, z, size, c = 0, d = 0) => sources[kind].push(x, y, z, r(), CARD[kind], size, c, d);
  const falls = [...map.waters.filter((w) => w.samples).flatMap((w) => findFalls(w.samples)), ...(o.falls || [])];
  if (o.spray > 0) {
    for (const f of falls) {
      const sx = -f.dz, sz = f.dx, reach = clamp(f.drop * 0.16, 0.7, 4.5) * o.spray;
      const n = Math.round(clamp(f.width * 1.6 + f.drop * 0.5, 8, mobile ? 22 : 36));
      for (let i = 0; i < n; i++) {
        const u = ((i + r()) / n - 0.5) * f.width, a = r.range(-0.7, 0.7), c = Math.cos(a), s = Math.sin(a), k = reach * r.range(0.6, 1.3);
        push('spray', f.x + sx * u - f.dx * 1.6, f.y + 0.25, f.z + sz * u - f.dz * 1.6, reach * r.range(0.42, 0.82), (f.dx * c - f.dz * s) * k, (f.dz * c + f.dx * s) * k);
      }
      for (let i = 0; i < n; i++) {
        const u = (r() - 0.5) * f.width, a = r.range(-1, 1), c = Math.cos(a), s = Math.sin(a), k = reach * r.range(0.7, 1.4);
        push('drop', f.x + sx * u - f.dx * 0.3, f.y + 0.05, f.z + sz * u - f.dz * 0.3, r.range(0.03, 0.065), (f.dx * c - f.dz * s) * k, (f.dz * c + f.dx * s) * k);
      }
      const churn = Math.min(f.width * 0.75, (f.pool ?? Infinity) * 0.6);
      if (churn > f.width * 0.3) push('churn', f.x + f.dx * churn * 0.7, f.y + 0.05, f.z + f.dz * churn * 0.7, churn, f.dx, f.dz);
      // A standing veil in front of a high fall, at every hour.
      if (f.drop > 5) for (let i = 0; i < 3; i++) {
        push('mist', f.x + f.dx * (2 + i * 3) + sx * r.range(-3, 3), f.y, f.z + f.dz * (2 + i * 3) + sz * r.range(-3, 3), f.width * 1.1 + 3, clamp(f.drop * 0.3, 2.5, 9), 0.42 * Math.min(1, o.spray));
      }
    }
  }
  if (o.foam > 0) for (const s of waterStones(map, { mobile })) push('wake', s.x, s.y + 0.035, s.z, s.radius, s.fx, s.fz);
  if (o.mist > 0) for (const m of mistSpots(map, { seed: o.seed })) push('mist', m.x, m.y, m.z, m.width, m.height, 0);
  const area = map.waters.reduce((s, w) => s + (w.kind === 'river' ? 0 : w.area), 0);
  if (o.rings > 0) for (const p of waterSpots(map, { count: Math.round(clamp(area * 0.02, 0, 1500) * o.rings), reach: 26, seed: o.seed })) push('ring', p.x, p.y + 0.03, p.z, r.range(0.55, 1.15));
  if (o.sparkles > 0) for (const p of waterSpots(map, { count: Math.round(clamp(area * 0.05, 0, 4000) * o.sparkles), reach: 60, seed: o.seed + 7 })) push('glint', p.x, p.y + 0.06, p.z, r.range(0.16, 0.4));

  const kinds = Object.keys(ANCHORED).filter((k) => sources[k].length).map((k) => ({
    name: k, rows: new Float32Array(sources[k]), n: sources[k].length / 8, cap: Math.min(sources[k].length / 8, ANCHORED[k].cap[tier]), range: ANCHORED[k].range,
  }));
  let anchored = null;
  if (kinds.length) anchored = add(quads(kinds.reduce((s, k) => s + k.cap, 0), true), 'anchored');
  let detail = 1, clock = null;
  const last = new Vector3(Infinity, 0, 0);
  /** Copies the nearest cards of every kind into the draw buffer (no allocation). */
  const refill = (x, z) => {
    const pos = anchored.geometry.attributes.aPos, data = anchored.geometry.attributes.aData;
    let at = 0;
    for (const { rows, n, cap, range } of kinds) {
      const max = Math.max(1, Math.round(cap * detail));
      // Shrink the circle until what is in it fits.
      let r2 = range * range;
      for (let pass = 0; pass < 12; pass++) {
        let inside = 0;
        for (let i = 0; i < n; i++) { const dx = rows[i * 8] - x, dz = rows[i * 8 + 2] - z; if (dx * dx + dz * dz < r2) inside++; }
        if (inside <= max * 1.12) break;
        r2 *= Math.max(0.3, (max / inside) ** 0.8);
      }
      for (let i = 0, used = 0; i < n && used < max; i++) {
        const b = i * 8, dx = rows[b] - x, dz = rows[b + 2] - z;
        if (dx * dx + dz * dz >= r2) continue;
        for (let c = 0; c < 4; c++) { pos.array[at * 4 + c] = rows[b + c]; data.array[at * 4 + c] = rows[b + 4 + c]; }
        at++; used++;
      }
    }
    anchored.geometry.instanceCount = at;
    anchored.visible = at > 0;
    pos.needsUpdate = data.needsUpdate = true;
  };

  // ---- streaks
  let streaks = null;
  if (o.streaks > 0) {
    const g = new InstancedBufferGeometry();
    const pos = [], index = [];
    for (let i = 0; i <= STREAK_SEGMENTS; i++) {
      pos.push(-1, i / STREAK_SEGMENTS, 0, 1, i / STREAK_SEGMENTS, 0);
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(index);
    const n = Math.round(STREAKS[tier] * Math.min(3, o.streaks)), seeds = new Float32Array(n * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = r();
    g.setAttribute('aPos', new InstancedBufferAttribute(seeds, 4));
    g.instanceCount = n;
    streaks = add(g, 'streaks', new ShaderMaterial({ vertexShader: defineBlock() + STREAK_VERT, fragmentShader: defineBlock() + STREAK_FRAG, uniforms, ...BLEND }));
  }

  const full = { drift: drift?.geometry.instanceCount, rain: rain?.geometry.instanceCount };
  const state = {};
  if (!group.children.length) return null;
  return {
    name: 'atmosphere',
    object: group,
    falls,
    state,
    sources: Object.fromEntries(kinds.map((k) => [k.name, k.n])),
    update(camera) {
      const p = camera.position, u = uniforms.uAirA.value;
      uniforms.uCamPos.value.copy(p);
      // The way of the wind adds up, so a change of its strength never makes the air jump.
      const now = sceneUniforms.uTime.value, dir = sceneUniforms.uWindDir.value;
      uniforms.uDrift.value.addScaledVector(dir, sceneUniforms.uWindStrength.value * (clock === null ? now : now - clock));
      clock = now;
      sceneAir(env, state);
      u.x = state.mist * o.mist; u.y = state.night; u.z = state.day; u.w = state.rain;
      if (rain) rain.visible = state.rain > 0.02;
      if (anchored && (p.x - last.x) ** 2 + (p.z - last.z) ** 2 > REFILL * REFILL) { last.copy(p); refill(p.x, p.z); }
    },
    setDetail(d) {
      detail = clamp(d, 0.3, 1);
      if (drift) drift.geometry.instanceCount = Math.round(full.drift * detail);
      if (rain) rain.geometry.instanceCount = Math.round(full.rain * detail);
      last.x = Infinity;
    },
    dispose() {
      group.removeFromParent();
      for (const m of group.children) { m.geometry.dispose(); m.material.dispose(); }
      leafTexture.dispose();
    },
  };
}
