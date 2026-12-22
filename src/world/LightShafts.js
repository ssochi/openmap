// Light shafts: soft beams that stand between the trees along the sun direction. World geometry (one
// instanced draw, no texture, no post pass), so they also work on phones. Each beam is a card that starts
// at a point on the ground, leans towards the sun and turns about its own axis to face the camera. The beams
// follow the time of day (colour, lean) and disappear at night, under a very low sun and close to the camera.
import {
  AddEquation, BufferAttribute, CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcColorFactor, ShaderMaterial, Sphere, Vector3,
} from 'three';
import { rng } from '../modeler/math.js';
import { RENDER_ORDER } from '../render/order.js';
import { SCENE_GLSL, sceneUniforms } from '../render/scene.js';
import { defineBlock } from '../render/tier.js';

export const SHAFT_DEFAULTS = {
  count: 14, // beams (each is two triangles; they overlap, so keep it below ~30 on screen)
  length: [14, 22], // metres along the sun direction
  width: [1.2, 3.6], // metres across
  strength: 0.5, // brightness, 0..1
  spacing: 4, // metres between the feet
  seed: 1,
};

// The beam is screen-blended: over a linear target (desktop, graded later by the post pass) with its linear
// colour s, straight onto an sRGB canvas (phones) with LIFT[0] s / (1 + LIFT[1] s). That curve makes the
// result on the canvas match the encoded desktop result over backgrounds from dark leaves to bright haze
// (encoding s itself would lift mid tones two to four times too much).
const LIFT = [2.5, 1.9];
/** What a beam of linear colour `s` adds with on an sRGB canvas (the shader's twin, for tests). */
export const shaftDisplayLift = (s) => (LIFT[0] * s) / (1 + LIFT[1] * s);

const VERT = /* glsl */ `
${SCENE_GLSL}
attribute vec4 aFoot; // foot on the ground, random 0..1
attribute vec2 aSize; // length, width
varying vec3 vShaft; // across -1..1, along 0..1, random
varying float vShaftFade;
varying vec3 vToCam;
void main() {
  // Lean with the sun, but never flatter than ~20 degrees: beams come down through the canopy.
  vec3 axis = normalize(vec3(uSunDir.x, max(uSunDir.y, 0.36), uSunDir.z));
  vec3 p = aFoot.xyz + axis * (aSize.x * position.y);
  vec3 toCam = cameraPosition - p;
  vec3 side = cross(axis, toCam);
  side /= max(length(side), 1e-3);
  p += side * (aSize.y * 0.5 * position.x * (0.75 + 0.5 * position.y));
  vShaft = vec3(position.x, position.y, aFoot.w);
  vToCam = cameraPosition - p;
  // Fade out into the distance; brighter towards the sun.
  float dist = length(toCam);
  float toward = max(dot(-toCam / max(dist, 1e-3), uSunDir), 0.0);
  vShaftFade = (1.0 - smoothstep(70.0, 130.0, dist)) * (0.35 + 0.95 * toward * toward);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAG = /* glsl */ `
${SCENE_GLSL}
uniform float uStrength;
varying vec3 vShaft;
varying float vShaftFade;
varying vec3 vToCam;
void main() {
  float across = 1.0 - vShaft.x * vShaft.x;
  // Finer rays inside the beam, drifting slowly as the leaves above move.
  float rays = 0.65 + 0.35 * sin(vShaft.x * 7.0 + vShaft.z * 40.0 + uTime * 0.23) * sin(vShaft.x * 3.1 - uTime * 0.17 + vShaft.z * 17.0);
  float along = smoothstep(0.0, 0.22, vShaft.y) * (1.0 - smoothstep(0.5, 1.0, vShaft.y));
  float day = smoothstep(0.03, 0.16, uSunDir.y) * (1.0 - smoothstep(0.1, 0.5, uStars)) * (1.0 - smoothstep(0.6, 0.9, uCloudParams.y));
  float breathe = 0.75 + 0.25 * sin(uTime * 0.21 + vShaft.z * 50.0);
  // No card in the face. Per fragment: a beam is longer than the fade, its corners can all be far away.
  float near = smoothstep(2.5, 9.0, length(vToCam));
  float a = across * across * rays * along * day * breathe * near * vShaftFade * uStrength;
  if (a < 0.002) discard;
  vec3 beam = mix(uSunColor * 0.34, uFogSunColor, 0.5) * a * 0.5;
#ifdef OM_GRADE_FOLD
  beam *= uGradeMul;
#endif
  // Constant per program: does this target store encoded colours?
  if (linearToOutputTexel(vec4(0.25)).r > 0.3) beam = min(beam * ${LIFT[0].toFixed(2)} / (1.0 + ${LIFT[1].toFixed(2)} * beam), 1.0);
  gl_FragColor = vec4(beam, 1.0);
}`;

/**
 * Feet of the beams: seeded points in the disc `area` ({ x, z, radius }), at least `spacing` apart, where
 * `mask(x, z)` (0..1, optional) allows it. Returns [{ x, y, z, w, length, width }].
 */
export function shaftFeet(terrain, options = {}) {
  const o = { ...SHAFT_DEFAULTS, ...options };
  const { x = 0, z = 0, radius = 30 } = o.area || {};
  const r = rng(`shafts:${o.seed}`), out = [];
  for (let tries = 0; tries < o.count * 30 && out.length < o.count; tries++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * radius, keep = r();
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (!terrain.inBounds(px, pz) || (o.mask && keep >= o.mask(px, pz))) continue;
    if (out.some((q) => Math.hypot(q.x - px, q.z - pz) < o.spacing)) continue;
    out.push({ x: px, y: terrain.heightAt(px, pz), z: pz, w: r(), length: r.range(...o.length), width: r.range(...o.width) });
  }
  return out;
}

/** One mesh with all beams of `options` (see SHAFT_DEFAULTS), or null when no foot found a place. */
export function createLightShafts(terrain, options = {}) {
  const o = { ...SHAFT_DEFAULTS, ...options };
  const feet = shaftFeet(terrain, o);
  if (!feet.length) return null;
  const geo = new InstancedBufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('aFoot', new InstancedBufferAttribute(new Float32Array(feet.flatMap((f) => [f.x, f.y, f.z, f.w])), 4));
  geo.setAttribute('aSize', new InstancedBufferAttribute(new Float32Array(feet.flatMap((f) => [f.length, f.width])), 2));
  geo.instanceCount = feet.length;
  const centre = feet.reduce((c, f) => c.add(new Vector3(f.x, f.y, f.z)), new Vector3()).multiplyScalar(1 / feet.length);
  const reach = Math.max(...feet.map((f) => Math.hypot(f.x - centre.x, f.y - centre.y, f.z - centre.z) + f.length + f.width));
  geo.boundingSphere = new Sphere(centre, reach);
  const material = new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: defineBlock() + FRAG,
    uniforms: { ...sceneUniforms, uStrength: { value: o.strength } },
    transparent: true, depthWrite: false, side: 2,
    // Screen blending: beams lighten what is dark behind them and never burn out bright haze, with or without a post pass.
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcColorFactor,
  });
  const mesh = new Mesh(geo, material);
  mesh.name = 'light-shafts';
  mesh.renderOrder = RENDER_ORDER.particles;
  return mesh;
}
