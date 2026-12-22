// Wind-swept grass: instanced blades streamed in tiles around the camera.
//
// Tiles are built off the main thread when the page can start a Web Worker from a blob: URL
// (grassWorker.js; the main thread only gathers the terrain data a tile reads, grassFields.js, and
// attaches the result), otherwise on the main thread within a time budget. Both paths run the same
// kernel, so the blades of a tile are bit-identical whichever builds them. Missing tiles are built in
// order of urgency: nearest first, tiles ahead of the camera (view direction and motion) before the ones
// behind, and the tiles around where the camera will be shortly are fetched before it gets there.
// Tiles that leave the view radius are kept (hidden) in a small LRU and come back without a rebuild.
// Tile keys are integers (a slot per tile of the map); a streaming update allocates no strings or sets.
//
// Shading: grass covers most of the screen, several blades deep, so everything except the sun shadow is
// computed per vertex. The shared lighting model is linear in the sun's visibility, so the vertex stage hands
// over two colours - the blade in shade and what the sun adds to it, both fogged - and the fragment stage only
// adds shadow * sun. The ground colour comes from the baked fields the terrain uses (omGroundFields).
//
// The sward (ecology.js) gives the lawn its structure. Every blade reads it at its root: how tall it grows here,
// straw or lush, and what it is - a blade, a seed head of a tall stand, a flower of a drift, a broad leaf in the
// turf or a fallen leaf under the trees. All of them are the same instanced blade, bent into shape in the vertex
// stage, so the variety costs no draws, triangles or programs. Without a sward every blade is plain grass.
//
// On the mobile shader tier MOBILE_GRASS replaces the defaults (fewer, wider blades, a shorter reach).
import {
  BufferAttribute, Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshToonMaterial, Sphere,
  Uint16BufferAttribute, Vector3, Vector4,
} from 'three';
import { windUniforms } from '../render/materials.js';
import { applyLighting } from '../render/lighting.js';
import { isMobileTier } from '../render/tier.js';
import { Noise } from '../modeler/math.js';
import { RENDER_ORDER } from '../render/order.js';
import { GROUND_GLSL, GUST_GLSL, groundDefines } from './terrainMaterial.js';
import { GrassFields, fieldBytes } from './grassFields.js';
import { grassKernel, grassWorker } from './grassWorker.js';

export const GRASS_DEFAULTS = {
  density: 20, // blades per square metre at full coverage
  height: 0.52, // average blade height (m) of the knee-high meadow; the sward scales it (0.35 turf .. 2.2 stands)
  patches: {}, // structure of the sward (PATCH_DEFAULTS in ecology.js); false = one even lawn
  width: 0.062, // blade base width (m)
  distance: 110, // draw distance (m)
  tile: 22, // tile size (m)
  tip: '#c9e27c', // tip colour (blended over the ground colour; the terrain's lawn picks it up too)
  tipBlend: 0.42,
  tipPower: 0.75, // how the tip colour climbs the blade: < 1 reaches lower
  rootDarken: 0.5, // brightness at the root (blades shade each other down there)
  rootTint: '#cfeef2', // multiplier at the root: cooler, bluer shade
  variation: 0.14, // brightness spread between blades (+-)
  hues: 1, // strength of the three hue families blades fall into: fresh, warm straw, cool blue-green
  tilt: 0.7, // how far each blade's own direction turns its light (0 = lit like a flat lawn)
  nearHeight: 0.6, // tallest blade right at the camera (m), so the grass never blocks the view
  bend: 0.26,
  translucency: 0.55, // light through the blades when looking towards the sun
  sheen: 1, // strength of the bright sheen that rolls over the field with the wind gusts
  // A second layer of fine blades right around the camera (false = off). Its density adds to `density`.
  // It takes density / width / height (x the base height) / distance / tile / segments / segmentsFar /
  // segmentsFarFrom of its own.
  detail: { density: 46, width: 0.034, height: 1.05, distance: 26, tile: 13, segmentsFar: 3, segmentsFarFrom: 7 },
  colorFar: null, // distance over which blades take the terrain colour (default: distance)
  widen: 2.2, // how much blades widen towards the draw distance (hides the thinning)
  segments: 3, // quads along a blade (the detail layer uses 5 for a smooth arc)
  segmentsFar: 2, // quads along a blade in tiles farther than segmentsFarFrom (null = always `segments`)
  segmentsFarFrom: 16, // distance (m) from the camera to a tile's nearest point beyond which segmentsFar applies
  segmentsEnd: 1, // the same for the far tiles, where a blade is a few pixels tall: one triangle (null = off)
  segmentsEndFrom: 42,
  // Streaming
  cache: 32, // built tiles kept (hidden) per layer after they leave the view radius; they return without a rebuild
  worker: true, // build tiles in a Web Worker when the page can start one, else on the main thread
  budgetMs: 2, // main-thread tile building per update when there is no worker (at least one tile per update)
};

/**
 * What the mobile shader tier uses instead of the defaults above, except for options the map sets itself
 * (map.grass(...)). At most ~60k blades / 200k triangles in view; the lawn takes over at the end of the reach.
 */
export const MOBILE_GRASS = Object.freeze({
  density: 11,
  maxDensity: 14, // a map's own density is honoured up to here
  width: 0.085,
  distance: 60,
  colorFar: 57,
  widen: 1.9,
  segments: 3,
  segmentsFar: 2,
  segmentsFarFrom: 8,
  segmentsEndFrom: 32,
  detail: Object.freeze({ density: 46, width: 0.05, height: 1.05, distance: 10.5, tile: 11, segments: 3 }),
  rootDarken: 0.55, // the lawn shows between the blades: a softer step
  cache: 24,
});

/** The options a grass field runs with: defaults (of the shader tier), then the map's own. */
export function grassSettings(options = {}, mobile = isMobileTier()) {
  if (!mobile) return { ...GRASS_DEFAULTS, ...options };
  const o = { ...GRASS_DEFAULTS, ...MOBILE_GRASS, ...options };
  o.density = Math.min(o.density, o.maxDensity);
  return o;
}

const EMPTY = 0, PENDING = 1, READY = 2;
const MAX_IN_FLIGHT = 8; // worker builds queued at a time (enough to keep it busy through a slow frame)
const MAX_ATTACH = 8; // worker results attached per update and layer
const LOOK_SECONDS = 0.75; // prefetch around where the camera will be this far ahead in time
const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);

const GRASS_PARS_VERT = /* glsl */ `
${GROUND_GLSL}
${GUST_GLSL}
attribute vec3 iPos;
attribute vec4 iData; // yaw, height, width, random
attribute vec2 iNrm; // terrain normal xz at the root
uniform float uGrassFar, uGrassBend, uGrassColorFar, uGrassWiden; // uTime / uWind* come from SCENE_GLSL
uniform vec4 uGrassLook;  // brightness spread, hue families, tilt, tip power
uniform vec4 uGrassRoot;  // rgb multiplier at the root, w: tallest blade at the camera
uniform vec3 uGrassLight; // translucency, sheen, distance (m) from which flowers show
uniform vec3 uLitter;
varying vec3 vGrassShade; // the blade without the sun (fogged)
varying vec3 vGrassSun;   // what the sun adds where no shadow falls (fogged)
#if NUM_POINT_LIGHTS > 0
struct PointLight { vec3 position; vec3 color; float distance; float decay; };
uniform PointLight pointLights[NUM_POINT_LIGHTS];
#endif
`;

// Normal: up plus each blade's own tilt near the camera, the terrain's normal at distance so the field
// lights exactly like the ground it fades into.
const GRASS_NORMAL_VERT = /* glsl */ `
float gDist = distance(iPos.xz, cameraPosition.xz);
float gFar = smoothstep(uGrassColorFar * 0.3, uGrassColorFar * 0.8, gDist);
vec2 gSide = vec2(cos(iData.x), sin(iData.x));
vec2 gFwd = vec2(-gSide.y, gSide.x);
vec3 gTerrainN = vec3(iNrm.x, sqrt(max(0.0, 1.0 - dot(iNrm, iNrm))), iNrm.y);
vec3 gBladeN = normalize(mix(vec3(0.0, 1.0, 0.0), gTerrainN, 0.35) + vec3(gFwd.x, 0.0, gFwd.y) * uGrassLook.z);
vec3 objectNormal = normalize(mix(gBladeN, gTerrainN, gFar));
`;

const GRASS_BEGIN_VERT = /* glsl */ `
vec3 transformed;
float gGust, gT, gHead = 0.0; // gHead: 0 on stalks and blades .. 1 on the head
int gKind = 0; // 0 blade, 1 seed head, 2 flower, 3 fallen leaf, 4 broad leaf
vec4 gField = omGroundFields(iPos.xz);
omReadSward(iPos.xz);
{
  float rnd = iData.w;
  float dist = gDist;
  float fade = 1.0 - smoothstep(uGrassFar * 0.72, uGrassFar, dist);
  float widen = 1.0 + dist / uGrassFar * uGrassWiden;
  float stand = omStand();

  // What grows here: one draw of the blade's own random number per kind.
  float pick = fract(rnd * 57.31);
  if (fract(rnd * 91.7) < omSward.w * 0.42) gKind = 3;
  else if (pick < stand * mix(0.12, 0.34, omStraw())) gKind = 1;
  else if (pick > 1.0 - omBloom.a * 0.16) gKind = 2;
  else if (omSward.x < 0.75 && fract(rnd * 33.3) < smoothstep(0.5, 0.62, gField.w) * 0.6) gKind = 4;

  float t = position.y;
  float h = iData.y * omSward.x;
  // Right at the camera the grass stays low enough to look over.
  h = min(mix(min(h, uGrassRoot.w * (1.0 + 0.7 * stand)), h, smoothstep(2.0, 9.0, dist)), 1.7) * fade;
  // Blades widen with distance so thinning them out is not noticeable.
  // Short turf is fine-bladed.
  float x = position.x * iData.z * widen * (0.4 + 0.6 * min(omSward.x, 1.0) + 0.1 * stand) * mix(0.72, 1.0, smoothstep(1.0, 11.0, dist));
  vec2 side = gSide;
  vec3 eyeward = normalize(cameraPosition - iPos), right = normalize(vec3(eyeward.z, 0.0, -eyeward.x) + vec3(1e-4, 0.0, 0.0));
  float lift = 0.0; // flowers: height over the head's centre, across the view
  if (gKind == 4) { x *= 1.7; h = min(h * 0.6, 0.13); }
  else if (gKind == 1 || gKind == 2) {
    // A thin stalk with a spindle of a head: position.z carries the head profile of the template.
    t = position.z;
    float wide = 0.0;
    if (t > 1.5) { // t = 0.8 .. 0.95 plus 8 x width
      wide = t > 8.5 ? 1.0 : t > 7.95 ? 0.9 : t > 7.3 ? 0.85 : t > 6.3 ? 0.75 : 0.6;
      t -= 8.0 * wide;
    }
    if (gKind == 1) {
      t = t < 0.81 ? t * 0.75 : mix(0.6, 1.0, (t - 0.8) * 5.0);
      h *= 1.18;
      gHead = step(0.5, max(wide, step(0.99, t)));
    } else {
      h = max(h, 0.26 * fade) * 1.12;
      gHead = step(0.5, max(wide, step(0.99, t)));
      float size = (0.042 + 0.03 * fract(rnd * 17.9)) * widen * fade * smoothstep(uGrassLight.z, uGrassLight.z + 3.0, dist + 3.0) * mix(0.5, 1.0, smoothstep(2.0, 12.0, dist));
      lift = (max(t, 0.8) - 0.9) * 10.0 * size * 0.5;
      x = sign(position.x) * (wide > 0.5 ? size * 0.5 * wide : 0.0045 * widen);
      t = min(t, 0.9);
    }
    if (gKind == 1) x = sign(position.x) * widen * mix(0.004, 0.013, wide);
    side = right.xz; // heads face the camera
  }

  // Gusts running over the field, plus flutter. Tall stands bow deeper and lag towards the tips.
  float gust = omGust(iPos.xz - uWindDir * (t * h * 1.5));
  float flutter = sin(uTime * 5.3 + rnd * 40.0 + iPos.x * 0.9) * (0.06 + 0.08 * gust);
  vec2 lean = gFwd * (uGrassBend * (0.35 + rnd * 0.65)) + uWindDir * (0.1 + gust * mix(0.5, 0.72, stand) + flutter) * uWindStrength;
  vec2 off = lean * (t * t) * h;
  float drop = dot(off, off) / max(h, 0.001) * 0.45;
  vec3 p = iPos;
  p.xz += side * x + off;
  p.y += t * h - drop * t;
  p += cross(eyeward, right) * lift;
  if (gKind == 3) {
    // Lying on the ground: the blade's length is the leaf's.
    t = position.y;
    vec2 q = gFwd * ((t - 0.5) * (0.1 + 0.07 * rnd)) + gSide * (sign(position.x) * 0.045 * sin(3.1416 * clamp(t * 0.86 + 0.07, 0.0, 1.0)));
    q *= widen * fade;
    p = iPos;
    p.xz += q;
    p.y += 0.045 + 0.05 * fract(rnd * 71.0) * t - dot(q, iNrm) / max(gTerrainN.y, 0.3);
  }
  transformed = p;
  gGust = gust;
  gT = t;
}
`;

// Colour and light of the blade at this vertex. The light follows the block in render/lighting.js with this
// material's settings (two bands, softness 0.2, lowest band 0.66, rim 0.15); keep the two in step.
const GRASS_SHADE_VERT = /* glsl */ `
#include <fog_vertex>
{
  float t = gT, near = 1.0 - gFar;
  vec4 gf = gField;

  // Blade colour. Three hue families, mixed blade by blade in patches a few metres wide.
  vec3 base = omGrassColorFields(iPos.xz, gf.xy) * omClumps(gf);
  float pick = fract(iData.w * 7.31) + (gf.w - 0.5) * 0.9, k = uGrassLook.y;
  base *= mix(vec3(1.0), pick > 0.68 ? vec3(1.22, 1.03, 0.72) : pick < 0.3 ? vec3(0.74, 0.97, 1.18) : vec3(1.0), k);
  base *= 1.0 + (fract(iData.w * 23.17) * 2.0 - 1.0) * uGrassLook.x;
  float straw = omStraw();
  if (gKind == 4) base *= vec3(0.72, 0.98, 0.8);
  vec3 tip = mix(base, omTipColor(), uTipBlend * (1.0 + 0.5 * straw));
  // In a tall stand the shade at the foot reaches higher up.
  vec3 albedo = mix(base * uGrassRoot.rgb * (1.0 - 0.25 * omStand()), tip, pow(t, uGrassLook.w * (1.0 + 0.5 * omStand())));
  float own = 0.0; // how much of its own colour it keeps at distance
  if (gKind == 1) {
    vec3 seed = mix(uGrassStraw * 1.4 + 0.05, uGrassStraw * vec3(1.0, 0.76, 0.66), fract(iData.w * 13.7) * 0.6);
    albedo = mix(albedo, seed, gHead);
    own = gHead * 0.45;
  } else if (gKind == 2) {
    vec3 petal = omBloom.rgb * (0.95 + 0.4 * fract(iData.w * 13.7));
    if (fract(iData.w * 211.0) > 0.93) petal = mix(petal.gbr, vec3(0.85, 0.82, 0.7), 0.5); // a stray of another kind
    albedo = mix(albedo, petal, gHead);
    own = gHead * 0.7;
  } else if (gKind == 3) {
    albedo = uLitter * (0.6 + 0.7 * fract(iData.w * 31.7)) * mix(vec3(1.0), vec3(1.25, 1.02, 0.55), fract(iData.w * 5.3));
    own = 0.3;
  }
  // At distance the blades take the terrain's own colour: no visible grass boundary.
  if (gFar > 0.0) albedo = mix(albedo, omLawnColorFields(iPos.xz, gf.xy) * omClumps(gf), gFar * (1.0 - own));
  albedo *= omGustLight(gGust);

  // Light, split into the part without the sun and the part that needs it.
  vec3 V = cameraPosition - vOmWorld;
  float dist = length(V);
  V /= dist;
  vec3 N = objectNormal, L = uSunDir;
  float ndl = dot(N, L);
  float band = smoothstep(-0.2, 0.2, ndl) * mix(0.66, 1.0, smoothstep(0.3, 0.7, ndl)) * vOmCloud;
  vec3 a = albedo * RECIPROCAL_PI;
  vec3 hemi = mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5) * a;
  vec3 tint = min(uShadowTint / max(dot(uShadowTint, vec3(0.2126, 0.7152, 0.0722)), 1e-3), vec3(2.2));
  float tk = mix(0.25, 0.4, gFar);
  vec3 shade = hemi * mix(vec3(1.0), tint, tk);
  vec3 sun = hemi * (1.0 - tint) * (tk * band) + uSunColor * band * a;

  // Light through the upper part of the blades when looking towards the sun.
  float toward = max(-dot(V, L), 0.0);
  toward *= toward;
  float through = (toward * toward * 1.1 + max(-ndl, 0.0) * 0.12) * uGrassLight.x * vOmCloud * mix(0.3 + t, 0.6, gFar);
  vec3 glow = uSunColor * a * through * (0.55 + 0.45 * albedo / max(dot(albedo, vec3(0.2126, 0.7152, 0.0722)), 0.05));
  shade += glow * 0.35;
  sun += glow * 0.65;

  // Rim, and the sheen that rolls over the field with the gusts, brightest when looking along the light.
  float rim = smoothstep(0.55, 0.85, 1.0 - max(dot(N, V), 0.0)) * (0.3 + 0.7 * clamp(ndl * 0.6 + 0.5, 0.0, 1.0)) * 0.15;
  vec3 rimCol = uRimColor * rim * (albedo * 1.2 + 0.02);
  shade += rimCol * 0.2;
  sun += rimCol * (0.8 * vOmCloud);
  float along = 1.0 - max(dot(V, L), 0.0) * 0.6;
  sun += uSunColor * (gGust * t * t * along * near * vOmCloud * uGrassLight.y * 0.2) * (tip * 0.7 + 0.05);

  #if NUM_POINT_LIGHTS > 0
  {
    PointLight gL;
    vec3 gGlow = vec3(0.0), gLv;
    float gD, gF;
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
      gL = pointLights[ i ];
      gLv = gL.position - mvPosition.xyz;
      gD = length(gLv);
      gF = gL.distance > 0.0 ? clamp(1.0 - gD / gL.distance, 0.0, 1.0) : 1.0 / (1.0 + 0.2 * gD * gD);
      gGlow += gL.color * (smoothstep(0.0, 0.5, gF * gF) * 0.25);
    }
    #pragma unroll_loop_end
    shade += gGlow * a;
  }
  #endif

  // omFog of the shaded and of the sunlit blade (it blends in gamma 2), sharing the fog terms.
  float fog = omFogAmount(vOmWorld, cameraPosition);
  vec3 haze = sqrt(omFogColor(-V)) * fog;
  vec3 dark = sqrt(max(shade, 0.0)) * (1.0 - fog) + haze;
  vec3 lit = sqrt(max(shade + sun, 0.0)) * (1.0 - fog) + haze;
  vGrassShade = dark * dark;
  vGrassSun = lit * lit - vGrassShade;
}
`;

const GRASS_PARS_FRAG = /* glsl */ `
varying vec3 vGrassShade;
varying vec3 vGrassSun;
`;

// The fragment stage: shade + sun * shadow. The shared material's own colour, normal and light blocks (and the
// fog of its LIT_FOG) are compiled out.
const GRASS_OUT_FRAG = /* glsl */ `
#if 0
#include <opaque_fragment>
#endif
gl_FragColor = vec4(omGrade(vGrassShade + vGrassSun * olSunShadow(vOmWorld, vec3(0.0, 1.0, 0.0), vViewPosition.z)), 1.0);
`;
const compiledOut = (chunk) => [chunk, `#if 0\n${chunk}\n#endif`];

function rootShade(o) {
  const c = new Color(o.rootTint);
  return new Vector4(c.r * o.rootDarken, c.g * o.rootDarken, c.b * o.rootDarken, o.nearHeight);
}

/**
 * Template of a blade with `segments` steps: x = half-width factor, y = 0..1 along the blade, z = the profile of
 * a head on a stalk (seed heads, flowers): the height along the stalk + 8 x the share of the head's width there.
 */
const HEADS = {
  1: [[0.8, 1]], // only the head: a stalk is thinner than a pixel out there
  2: [[0.8, 0], [0.9, 1]],
  3: [[0, 0], [0.8, 0], [0.9, 1]],
  4: [[0, 0], [0.8, 0], [0.86, 0.75], [0.94, 0.9]],
  5: [[0, 0], [0.8, 0], [0.84, 0.6], [0.89, 1], [0.95, 0.85]],
};
function bladeGeometry(segments = 3) {
  // Tapered strip with a pointed tip.
  const pos = [], index = [];
  for (let i = 0; i < segments; i++) {
    const y = i / segments;
    let w = 1 - 0.55 * y ** 1.6; // slender taper, widest at the root
    if (segments === 1) w = 1.25; // one triangle: keep the area of the taper
    const [t, wide] = (HEADS[segments] || HEADS[5])[Math.min(i, 4)];
    const z = t + 8 * wide;
    pos.push(-0.5 * w, y, z, 0.5 * w, y, z);
    if (i > 0) { const a = (i - 1) * 2; index.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  }
  pos.push(0, 1, 1);
  const a = (segments - 1) * 2;
  index.push(a, a + 1, a + 2);
  return { position: new Float32Array(pos), index };
}

/** One streaming tile (a slot of the layer's tile grid). */
class Tile {
  constructor(slot, tx, tz) {
    this.slot = slot;
    this.tx = tx;
    this.tz = tz;
    this.state = EMPTY;
    this.mesh = null;
    this.count = 0;
    this.center = null;
    this.seen = -1; // last update that wanted it (in view now or soon)
    this.now = -1; // last update that had it inside the view radius
    this.vis = -1; // index in the visible list (-1: not in the scene)
    this.prev = null; // LRU of hidden built tiles
    this.next = null;
    this.cached = false;
    this.req = 0; // id of the build in flight (0: none)
    this.segs = 0; // blade segments of the attached template
  }
}

export class Grass {
  /**
   * @param terrain  Terrain
   * @param options  see GRASS_DEFAULTS
   * @param hooks    { groundUniforms, isWet(x, z), worker? } (worker: a GrassWorkerClient, or null / false for
   *                 main-thread builds; default: the page's shared worker when options.worker is on)
   * @param parent   the base layer (internal: the detail layer shares its terrain data and worker)
   */
  constructor(terrain, options, hooks = {}, parent = null) {
    this.terrain = terrain;
    this.o = parent ? { ...GRASS_DEFAULTS, ...options } : grassSettings(options);
    this.hooks = hooks || {};
    this.parent = parent;
    this.root = parent ? parent.root : this;
    this.tiles = new Map(); // tiles in the scene, by integer key (slot)
    this.object = new Group();
    this.object.name = 'grass';
    this.noise = parent ? parent.noise : new Noise(`grass:${terrain.seed}`);
    this.blade = bladeGeometry(this.o.segments);
    this.uniforms = {
      uGrassFar: { value: this.o.distance },
      uGrassBend: { value: this.o.bend },
      uGrassColorFar: { value: this.o.colorFar ?? this.o.distance },
      uGrassWiden: { value: this.o.widen },
      uGrassLook: { value: new Vector4(this.o.variation, this.o.hues, this.o.tilt, this.o.tipPower) },
      uGrassRoot: { value: rootShade(this.o) },
      // The fine layer draws the flowers around the camera, with rounder heads.
      uGrassLight: { value: new Vector3(this.o.translucency, this.o.sheen, this.o.detail ? 8 : 0) },
    };
    this.material = this._material();
    this.pending = 0;

    // Streaming state: a slot per tile of the map (plus a ring of one tile around it).
    const size = this.o.tile, half = terrain.size / 2;
    this._half = half;
    this._t0 = Math.floor((-half - size) / size) - 1;
    this._t1 = Math.floor((half + size) / size) + 1;
    this._nt = this._t1 - this._t0 + 1;
    this._slots = new Array(this._nt * this._nt).fill(null);
    this._vis = [];
    this._lruHead = null;
    this._lruTail = null;
    this._lruSize = 0;
    this._cand = new Int32Array(64);
    this._score = new Float64Array(64);
    this._nCand = 0;
    this._missing = 0;
    this._frame = 0;
    this._done = []; // finished worker builds waiting to be attached
    this._templates = new Map();
    // Geometry levels: [quads per blade, from this distance on], near to far.
    this._levels = [[this.o.segments, 0]];
    for (const [n, from] of [[this.o.segmentsFar, this.o.segmentsFarFrom], [this.o.segmentsEnd, this.o.segmentsEndFrom]]) {
      if (n && n < this._levels[this._levels.length - 1][0]) this._levels.push([n, from]);
    }
    this._scale = 1;
    this._reg = { i0: 0, j0: 0, w: 0, h: 0, wi0: 0, wj0: 0, wi1: 0, wj1: 0 };
    this._seed = `grass:${this.o.layer || 'base'}:${terrain.seed}:`;
    const side = Math.ceil(size / terrain.cell) + 7;
    this._bufBytes = fieldBytes(side * side);
    this._pool = [];
    this._disposed = false;

    if (!parent) {
      this.fields = new GrassFields(terrain, this.hooks.isWet, this.hooks.cover || null);
      this._noiseTables = { perm: this.noise.perm, ox: this.noise.ox, oy: this.noise.oy, oz: this.noise.oz };
      this._view = { init: false, t: 0, x: 0, y: 0, z: 0, alt: 0, hasDir: false, dirX: 0, dirZ: 0, vx: 0, vz: 0, moving: false, mx: 0, mz: 0, look: 0, px: 0, pz: 0 };
      this._client = null; // worker client (_connect)
      this._ctxId = 0;
      this._reqSeq = 0;
      this._kern = null;
      this._syncBuf = null;
      /** Streaming statistics (main-thread milliseconds are wall time spent in this module). */
      this.stats = {
        mode: 'main', worker: 'off', workerTiles: 0, mainTiles: 0, emptyTiles: 0, cacheHits: 0, evicted: 0,
        prepMs: 0, buildMs: 0, attachMs: 0, workerMs: 0,
      };
      this._connect();
    }

    // Fine blades close to the camera: same look, denser and thinner, fading out early.
    this.near = null;
    const d = this.o.detail;
    if (d && d.density > 0) {
      this.near = new Grass(terrain, {
        ...this.o, detail: false, density: d.density, width: d.width, height: this.o.height * (d.height ?? 1),
        distance: Math.min(d.distance, this.o.distance), tile: d.tile, colorFar: this.o.distance, widen: 0.5, layer: 'detail', segments: d.segments ?? 5,
        segmentsFar: d.segmentsFar ?? null, segmentsEnd: d.segmentsEnd ?? null, segmentsFarFrom: d.segmentsFarFrom ?? this.o.segmentsFarFrom, cache: d.cache ?? this.o.cache,
      }, this.hooks, this);
      this.object.add(this.near.object);
    }
  }

  _material() {
    const mat = new MeshToonMaterial({ color: 0xffffff, side: DoubleSide });
    const g = this.hooks.groundUniforms;
    const uniforms = { ...windUniforms, ...this.uniforms };
    for (const k of ['uGrassA', 'uGrassB', 'uGrassDry', 'uGrassTip', 'uTipBlend', 'uCanopy', 'uForestFloor', 'uCanopyParams', 'uGroundFields', 'uGroundFieldsParams',
      'uGrassStraw', 'uGrassLush', 'uLitter', 'uSward', 'uBloom', 'uSwardParams']) uniforms[k] = g[k];
    applyLighting(mat, {
      key: 'om-grass',
      uniforms,
      vertex: [
        ['#include <common>', `#include <common>\n${GRASS_PARS_VERT}`],
        ['#include <beginnormal_vertex>', GRASS_NORMAL_VERT],
        ['#include <begin_vertex>', GRASS_BEGIN_VERT],
        ['#include <fog_vertex>', GRASS_SHADE_VERT],
      ],
      fragment: [
        ['#include <common>', `#include <common>\n${GRASS_PARS_FRAG}`],
        compiledOut('#include <normal_fragment_begin>'),
        compiledOut('#include <emissivemap_fragment>'),
        compiledOut('#include <lights_toon_fragment>'),
        compiledOut('#include <lights_fragment_begin>'),
        ['#include <opaque_fragment>', GRASS_OUT_FRAG],
        ['#include <dithering_fragment>', 'gl_FragColor.rgb += omDither(gl_FragCoord.xy);'],
      ],
    });
    // Large maps hash their lattice with integers: the blades must follow the terrain (see groundDefines).
    const lit = mat.onBeforeCompile, key = mat.customProgramCacheKey;
    const defs = () => Object.keys(groundDefines(g)).map((k) => `#define ${k}\n`).join('');
    mat.onBeforeCompile = (shader, renderer) => {
      lit(shader, renderer);
      shader.vertexShader = defs() + shader.vertexShader;
    };
    mat.customProgramCacheKey = () => `${key()}|${defs() ? 'int' : ''}`;
    return mat;
  }

  // ------------------------------------------------------------------ building

  /** Build request for tile (tx, tz) in `buf` (a bigger buffer when it is too small); empty: no blade can grow there. */
  _prepare(tx, tz, buf) {
    const o = this.o, size = o.tile, t = this.terrain;
    const r = this.root.fields.region(tx * size, tz * size, size, this._reg);
    if (!buf || buf.byteLength < fieldBytes(r.w * r.h)) buf = new ArrayBuffer(Math.max(this._bufBytes, fieldBytes(r.w * r.h)));
    const flags = this.root.fields.fill(r, buf);
    if (flags < 0) return { buf, empty: true };
    return {
      seed: this._seed, tx, tz, tile: size, density: o.density, height: o.height, width: o.width,
      half: this._half, cell: t.cell, res: t.res, rockSlope: t.rockSlope,
      i0: r.i0, j0: r.j0, w: r.w, h: r.h, flags, buf, ctx: this.root._ctxId, empty: false,
    };
  }

  _kernel() {
    const root = this.root;
    if (!root._kern) root._kern = grassKernel();
    return root._kern;
  }

  /** Builds tile (tx, tz) on the calling thread: { mesh, count, center } (mesh null when empty). */
  _buildTile(tx, tz) {
    const root = this.root;
    const q = this._prepare(tx, tz, root._syncBuf);
    root._syncBuf = q.buf;
    if (q.empty) return { mesh: null, count: 0 };
    const res = this._kernel().buildTile(q, root._noiseTables);
    return this._mesh(tx, tz, res);
  }

  /** Mesh for a built tile; the blade template (position + index) is shared by every tile of the layer. */
  _mesh(tx, tz, res) {
    const n = res.count;
    if (!n) return { mesh: null, count: 0 };
    const out = res.out;
    const geo = new InstancedBufferGeometry();
    const tpl = this._template(this.o.segments);
    geo.setAttribute('position', tpl.position);
    geo.setIndex(tpl.index);
    geo.setAttribute('iPos', new InstancedBufferAttribute(out.subarray(0, 3 * n), 3));
    geo.setAttribute('iData', new InstancedBufferAttribute(out.subarray(3 * n, 7 * n), 4));
    geo.setAttribute('iNrm', new InstancedBufferAttribute(out.subarray(7 * n, 9 * n), 2));
    geo.instanceCount = n;
    const size = this.o.tile, x0 = tx * size, z0 = tz * size;
    const center = new Vector3(x0 + size / 2, (res.minY + res.maxY) / 2, z0 + size / 2);
    geo.boundingSphere = new Sphere(center, Math.hypot(size * 0.71, (res.maxY - res.minY) / 2 + 1.5));
    const mesh = new Mesh(geo, this.material);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.frustumCulled = true;
    mesh.renderOrder = RENDER_ORDER.grass;
    mesh.matrixAutoUpdate = false; // tiles never move: no per-frame matrix work
    return { mesh, count: n, center };
  }

  _template(segs) {
    let t = this._templates.get(segs);
    if (!t) {
      const b = segs === this.o.segments ? this.blade : bladeGeometry(segs);
      t = { position: new BufferAttribute(b.position, 3), index: new Uint16BufferAttribute(b.index, 1) };
      this._templates.set(segs, t);
    }
    return t;
  }

  _adopt(tile, built) {
    tile.state = READY;
    tile.req = 0;
    tile.mesh = built.mesh;
    tile.count = built.count;
    tile.center = built.center || null;
    tile.segs = this.o.segments;
    if (!tile.mesh) {
      this.root.stats.emptyTiles++;
      return;
    }
    if (this._levels.length > 1) this._segments(tile, this.root._view);
    if (tile.now === this._frame) this._show(tile);
    else this._lruPush(tile);
  }

  /** Builds a tile now, on the main thread. */
  _buildNow(tile) {
    const t0 = now();
    const built = this._buildTile(tile.tx, tile.tz);
    this.root.stats.buildMs += now() - t0;
    this.root.stats.mainTiles++;
    this._adopt(tile, built);
  }

  /** Queues a tile on the worker; false when it could not be queued. */
  _request(tile, client) {
    const root = this.root, stats = root.stats;
    const t0 = now();
    const q = this._prepare(tile.tx, tile.tz, this._pool.pop() || null);
    stats.prepMs += now() - t0;
    if (q.empty) {
      this._pool.push(q.buf);
      this._adopt(tile, { mesh: null, count: 0 });
      return true;
    }
    const req = ++root._reqSeq;
    tile.state = PENDING;
    tile.req = req;
    const ok = client.post(q, [q.buf], (msg, err) => this._result(tile, req, msg, err));
    if (!ok) {
      tile.state = EMPTY;
      tile.req = 0;
    }
    return ok;
  }

  /** Worker callback (between frames): queue the result for the next update. */
  _result(tile, req, msg, err) {
    if (msg && msg.buf && msg.buf.byteLength >= this._bufBytes && this._pool.length < 8) this._pool.push(msg.buf);
    if (this._disposed || tile.req !== req) return;
    if (err || !msg || msg.type !== 'tile') {
      tile.state = EMPTY; // built again (on the main thread if the worker is gone)
      tile.req = 0;
      return;
    }
    this._done.push(tile, req, msg);
  }

  /** Attach finished worker builds (a few per update). */
  _attachDone() {
    const done = this._done;
    if (done.length === 0) return;
    const stats = this.root.stats;
    let n = 0, i = 0;
    for (; i < done.length && n < MAX_ATTACH; i += 3) {
      const tile = done[i], req = done[i + 1], msg = done[i + 2];
      if (tile.req !== req || tile.state !== PENDING) continue;
      const t0 = now();
      this._adopt(tile, this._mesh(tile.tx, tile.tz, msg));
      stats.attachMs += now() - t0;
      stats.workerTiles++;
      stats.workerMs += msg.ms || 0;
      if (tile.now === this._frame) this._missing--;
      n++;
    }
    // Keep the rest for the next update (compacted in place: no allocation).
    let w = 0;
    for (let r = i; r < done.length; r++) done[w++] = done[r];
    done.length = w;
  }

  // ------------------------------------------------------------------ streaming

  /**
   * Stream tiles around the camera. budget = max tiles built on the main thread per call and layer
   * (Infinity: build everything needed right now, e.g. for stills). Returns the number of tiles still missing.
   */
  update(camera, budget = 2) {
    const t0 = now();
    const V = this._viewOf(camera);
    const sync = budget === Infinity;
    const near = this.near;
    this._scan(V, sync);
    if (near) near._scan(V, sync);
    this._attachDone();
    if (near) near._attachDone();
    this._dispatch(budget, sync, t0);
    this._evict();
    if (near) {
      near._evict();
      near.pending = near._missing;
    }
    this.pending = this._missing + (near ? near._missing : 0);
    return this.pending;
  }

  /** Camera state shared by both layers: position, altitude, view direction, motion and where it heads. */
  _viewOf(camera) {
    const root = this.root, V = root._view;
    const p = camera.position;
    const t = now();
    if (V.init) {
      // Velocity in m/s (scheduling only: blades never depend on it). Clamped steps keep a stall or a
      // burst of updates from producing absurd speeds; a jump of more than 60 m is a teleport.
      const dt = Math.min(0.25, Math.max(1 / 120, (t - V.t) / 1000));
      const dx = p.x - V.x, dz = p.z - V.z;
      if (dx * dx + dz * dz > 3600) { V.vx = 0; V.vz = 0; }
      else { V.vx = V.vx * 0.6 + (dx / dt) * 0.4; V.vz = V.vz * 0.6 + (dz / dt) * 0.4; }
    }
    V.init = true;
    V.t = t;
    V.x = p.x; V.y = p.y; V.z = p.z;
    V.alt = Math.max(0, p.y - this.terrain.heightAt(p.x, p.z));
    // View direction (-z of the camera) from its quaternion: no matrix work, no allocation (priority only).
    const q = camera.quaternion;
    const fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
    const l = Math.sqrt(fx * fx + fz * fz);
    V.hasDir = l > 0.2;
    V.dirX = V.hasDir ? fx / l : 0;
    V.dirZ = V.hasDir ? fz / l : 0;
    const sp = Math.sqrt(V.vx * V.vx + V.vz * V.vz);
    V.moving = sp > 1; // m/s
    V.mx = V.moving ? V.vx / sp : 0;
    V.mz = V.moving ? V.vz / sp : 0;
    // Prefetch around where the camera will be in LOOK_SECONDS (at most 0.6 x the grass radius ahead).
    V.look = V.moving ? Math.min(sp * LOOK_SECONDS, root.o.distance * 0.6) : 0;
    V.px = V.x + V.mx * V.look;
    V.pz = V.z + V.mz * V.look;
    return V;
  }

  /** Marks the tiles wanted now and soon, updates LOD and visibility, and collects the missing ones. */
  _scan(V, sync) {
    const o = this.o, size = o.tile;
    const frame = ++this._frame;
    let missing = 0;
    this._nCand = 0;
    const D = o.distance * this._scale;
    // High above the ground the grass is not visible: shrink the radius.
    const reach = Math.sqrt(Math.max(0, D * D - V.alt * V.alt));
    if (reach > 0) {
      const R = reach + size * 0.71;
      const lim = this._half + size; // terrain.inBounds(centre, -size)
      const a0x = Math.floor((V.x - reach) / size), a1x = Math.floor((V.x + reach) / size);
      const a0z = Math.floor((V.z - reach) / size), a1z = Math.floor((V.z + reach) / size);
      const pre = V.moving && !sync;
      let b0x = a0x, b1x = a1x, b0z = a0z, b1z = a1z;
      if (pre) {
        b0x = Math.min(b0x, Math.floor((V.px - reach) / size)); b1x = Math.max(b1x, Math.floor((V.px + reach) / size));
        b0z = Math.min(b0z, Math.floor((V.pz - reach) / size)); b1z = Math.max(b1z, Math.floor((V.pz + reach) / size));
      }
      b0x = Math.max(b0x, this._t0); b0z = Math.max(b0z, this._t0);
      b1x = Math.min(b1x, this._t1); b1z = Math.min(b1z, this._t1);
      const slots = this._slots, nt = this._nt, t0 = this._t0;
      for (let tz = b0z; tz <= b1z; tz++) {
        for (let tx = b0x; tx <= b1x; tx++) {
          const cx = (tx + 0.5) * size, cz = (tz + 0.5) * size;
          if (cx < -lim || cx > lim || cz < -lim || cz > lim) continue;
          let d = Infinity;
          if (tx >= a0x && tx <= a1x && tz >= a0z && tz <= a1z) {
            const qx = cx - V.x, qz = cz - V.z;
            d = Math.sqrt(qx * qx + qz * qz);
            // Math.hypot (as before) settles a tile right at the radius; elsewhere it allocates for nothing.
            if (Math.abs(d - R) < 1e-6 * R) d = Math.hypot(qx, qz);
          }
          const isNow = d <= R;
          let dp = Infinity;
          if (pre) { const qx = cx - V.px, qz = cz - V.pz; dp = Math.sqrt(qx * qx + qz * qz); }
          if (!isNow && !(dp <= R)) continue;
          const slot = tx - t0 + (tz - t0) * nt;
          let tile = slots[slot];
          if (tile === null) tile = slots[slot] = new Tile(slot, tx, tz);
          tile.seen = frame;
          if (isNow) tile.now = frame;
          if (tile.state === READY) {
            if (isNow && tile.mesh) {
              // Thin out far tiles.
              const lod = d < D * 0.3 ? 1 : Math.max(0.28, 1 - ((d - D * 0.3) / (D * 0.7)) * 0.72);
              tile.mesh.geometry.instanceCount = Math.max(1, Math.floor(tile.count * lod));
              if (this._levels.length > 1) this._segments(tile, V);
              if (tile.vis < 0) {
                this.root.stats.cacheHits++;
                this._show(tile);
              }
            }
            continue;
          }
          if (isNow) missing++;
          if (sync ? !isNow : tile.state === PENDING) continue;
          // Urgency: nearest first; tiles behind the view or the motion wait (x2 each); tiles only needed
          // where the camera is heading (prefetch) come after every tile needed now.
          let s;
          if (isNow) {
            s = d;
            const qx = cx - V.x, qz = cz - V.z;
            if (V.hasDir && qx * V.dirX + qz * V.dirZ < -size) s *= 2;
            if (V.moving && qx * V.mx + qz * V.mz < -size) s *= 2;
          } else s = R + dp;
          this._addCandidate(slot, s);
        }
      }
    }
    // Tiles that left the view radius stay built (hidden) for a while.
    const vis = this._vis;
    for (let i = vis.length - 1; i >= 0; i--) if (vis[i].now !== frame) this._hide(vis[i]);
    this._missing = missing;
  }

  _addCandidate(slot, score) {
    if (this._nCand === this._cand.length) {
      const c = new Int32Array(this._cand.length * 2), s = new Float64Array(this._cand.length * 2);
      c.set(this._cand);
      s.set(this._score);
      this._cand = c;
      this._score = s;
    }
    this._cand[this._nCand] = slot;
    this._score[this._nCand] = score;
    this._nCand++;
  }

  /** Index of the most urgent candidate left (-1: none). */
  _best() {
    let best = -1, bs = Infinity;
    const score = this._score;
    for (let i = 0; i < this._nCand; i++) if (score[i] < bs) { bs = score[i]; best = i; }
    return best;
  }

  /** Builds (main thread) or requests (worker) missing tiles, the most urgent first across both layers. */
  _dispatch(budget, sync, t0) {
    const root = this.root, near = this.near;
    const client = sync || budget <= 0 ? null : root._worker();
    root.stats.mode = client ? 'worker' : 'main';
    const cap = client ? MAX_IN_FLIGHT : budget;
    const deadline = sync ? Infinity : t0 + this.o.budgetMs;
    let nA = 0, nB = 0, any = false, urgent = false;
    for (;;) {
      const a = nA < cap ? this._best() : -1;
      const b = near && nB < cap ? near._best() : -1;
      if (a < 0 && b < 0) break;
      const useNear = b >= 0 && (a < 0 || near._score[b] < this._score[a]);
      const layer = useNear ? near : this;
      const k = useNear ? b : a;
      const tile = layer._slots[layer._cand[k]];
      const score = layer._score[k];
      layer._score[k] = Infinity;
      if (useNear) nB++; else nA++;
      if (client) {
        // The tile under the camera (e.g. after a teleport) is built right away rather than after a round trip.
        if (!urgent && score < layer.o.tile * 0.75) {
          urgent = true;
          layer._buildNow(tile);
          if (tile.now === layer._frame) layer._missing--;
          continue;
        }
        if (client.inFlight >= MAX_IN_FLIGHT) break;
        if (layer._request(tile, client)) {
          if (tile.state === READY && tile.now === layer._frame) layer._missing--; // nothing grows there
          continue;
        }
        if (!client.ok) return this._dispatch(budget, sync, t0); // the worker died: build here instead
        continue;
      }
      if (any && now() > deadline) break;
      if (tile.state === PENDING) tile.req = 0; // a still frame cannot wait for the worker
      layer._buildNow(tile);
      if (tile.now === layer._frame) layer._missing--;
      any = true;
    }
  }

  /** The worker client to use now, or null (main thread: no worker, not started yet, or failed). */
  _worker() {
    const root = this.root;
    const c = root._client;
    if (!c) return null;
    c.check(now());
    root.stats.worker = c.state;
    if (!c.ok) {
      root._client = null;
      return null;
    }
    return c.ready ? c : null;
  }

  /** Starts (or joins) the page's grass worker: hooks.worker overrides it, options.worker = false disables it. */
  _connect() {
    const h = this.hooks.worker;
    const c = this.o.worker === false ? null : h === undefined ? grassWorker() : h || null;
    this._client = c;
    if (c) {
      this._ctxId = c.context(this._noiseTables);
      this.stats.worker = c.state;
    }
  }

  /** Geometry LOD: fewer quads per blade in farther tiles (_levels, 1 m hysteresis). */
  _segments(tile, V) {
    const half = this.o.tile / 2;
    const cx = (tile.tx + 0.5) * this.o.tile, cz = (tile.tz + 0.5) * this.o.tile;
    const ex = Math.max(0, Math.abs(cx - V.x) - half), ez = Math.max(0, Math.abs(cz - V.z) - half);
    const dn = Math.sqrt(ex * ex + ez * ez), levels = this._levels;
    let segs = this.o.segments;
    for (let i = 1; i < levels.length; i++) if (dn > levels[i][1] + (tile.segs <= levels[i][0] ? -1 : 1)) segs = levels[i][0];
    if (segs === tile.segs) return;
    const tpl = this._template(segs);
    const geo = tile.mesh.geometry;
    geo.setAttribute('position', tpl.position);
    geo.setIndex(tpl.index);
    tile.segs = segs;
  }

  _show(tile) {
    if (tile.cached) this._lruRemove(tile);
    tile.vis = this._vis.length;
    this._vis.push(tile);
    this.tiles.set(tile.slot, tile);
    this.object.add(tile.mesh);
  }

  _hide(tile) {
    const vis = this._vis, last = vis.pop();
    if (last !== tile) {
      vis[tile.vis] = last;
      last.vis = tile.vis;
    }
    tile.vis = -1;
    this.tiles.delete(tile.slot);
    this.object.remove(tile.mesh);
    this._lruPush(tile);
  }

  _lruPush(tile) {
    tile.cached = true;
    tile.prev = this._lruTail;
    tile.next = null;
    if (this._lruTail) this._lruTail.next = tile;
    else this._lruHead = tile;
    this._lruTail = tile;
    this._lruSize++;
  }

  _lruRemove(tile) {
    if (tile.prev) tile.prev.next = tile.next;
    else this._lruHead = tile.next;
    if (tile.next) tile.next.prev = tile.prev;
    else this._lruTail = tile.prev;
    tile.prev = tile.next = null;
    tile.cached = false;
    this._lruSize--;
  }

  /** Drops the least recently used hidden tiles beyond the cache size (never one wanted this update). */
  _evict() {
    let extra = this._lruSize - Math.max(0, this.o.cache);
    let tile = this._lruHead;
    while (extra > 0 && tile) {
      const next = tile.next;
      if (tile.seen !== this._frame) {
        this._lruRemove(tile);
        this._release(tile);
        this.root.stats.evicted++;
        extra--;
      }
      tile = next;
    }
  }

  /** Frees a tile's GPU buffers (the shared blade template stays). */
  _release(tile) {
    if (!tile.mesh) return; // given back already
    const geo = tile.mesh.geometry;
    geo.deleteAttribute('position');
    geo.index = null;
    geo.dispose();
    tile.mesh = null;
    tile.count = 0;
    tile.center = null;
    tile.state = EMPTY;
    tile.req = 0;
  }

  /**
   * Geometry knob for slow devices: scales the grass radius (both layers) by s (default 1) - tiles beyond
   * it are dropped and blades fade out earlier.
   */
  setDetailScale(s = 1) {
    const v = Math.min(2, Math.max(0.1, Number(s) || 1));
    this._scale = v;
    this.uniforms.uGrassFar.value = this.o.distance * v;
    if (this.near) this.near.setDetailScale(v);
  }

  /** Triangles of the tiles in the scene (before frustum culling). */
  triangleCount() {
    let n = 0;
    for (const t of this._vis) n += t.mesh.geometry.instanceCount * (2 * t.segs - 1);
    return n + (this.near ? this.near.triangleCount() : 0);
  }

  bladeCount() {
    let n = 0;
    for (let i = 0; i < this._vis.length; i++) n += this._vis[i].mesh.geometry.instanceCount;
    return n + (this.near ? this.near.bladeCount() : 0);
  }

  /** Frees every tile, the blade templates and the material. */
  dispose() {
    this._disposed = true;
    for (const tile of this._slots) {
      if (!tile) continue;
      if (tile.vis >= 0) this.object.remove(tile.mesh);
      if (tile.mesh) this._release(tile);
      tile.vis = -1;
      tile.cached = false;
      tile.prev = tile.next = null;
    }
    this._vis.length = 0;
    this._lruHead = this._lruTail = null;
    this._lruSize = 0;
    this.tiles.clear();
    this._done.length = 0;
    for (const t of this._templates.values()) {
      const g = new InstancedBufferGeometry();
      g.setAttribute('position', t.position);
      g.setIndex(t.index);
      g.dispose();
    }
    this._templates.clear();
    this.material.dispose();
    if (this.near) this.near.dispose();
  }
}
