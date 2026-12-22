// Smoke and lamp halos: one instanced billboard draw for a whole map (chimneys, camp fires, lanterns).
//
// A plume is a handful of soft puffs that leave the source one after the other, swell while they rise and lean
// over with the shared wind; the vertex shader moves them, nothing runs per frame on the CPU. Halos are quads of
// the same draw with an additive output (premultiplied alpha 0): the glow around a lamp in the dark.
import { AddEquation, BufferAttribute, CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three';
import { rng } from '../modeler/math.js';
import { RENDER_ORDER } from '../render/order.js';
import { SCENE_GLSL, sceneUniforms } from '../render/scene.js';
import { defineBlock } from '../render/tier.js';

export const SMOKE_DEFAULTS = {
  height: 9, // metres until a puff has dissolved
  width: 0.42, // radius of a fresh puff (m); it grows about sixfold
  strength: 0.6, // opacity, 0..1
  life: 13, // seconds from the source to the end
  tone: 0.92, // 0 dark .. 1 white
};
export const PUFFS = { mobile: 9, desktop: 15 };

const VERT = /* glsl */ `
${SCENE_GLSL}
uniform float uLamp;
attribute vec4 aFrom; // source, random 0..1
attribute vec4 aRise; // phase, radius, height (0: a halo), strength
attribute vec2 aAir; // life (s), tone
varying vec4 vPuff; // quad -1..1, age, random
varying vec4 vLook; // opacity, tone, light across the puff (xy, view space)
varying vec3 vWorld;
void main() {
  vec3 p = aFrom.xyz;
  float rnd = aFrom.w, age = 0.0, size = aRise.y, a = aRise.w, turn = 0.0;
  vec3 toCam = cameraPosition - p;
  float dist = length(toCam);
  if (aRise.z > 0.0) {
    age = fract(uTime / aAir.x + aRise.x);
    float up = 1.0 - pow(1.0 - age, 1.35), h = aRise.z;
    p.y += h * up;
    p.xz += uWindDir * (uWindStrength * h * 0.62 * age * sqrt(age));
    // The column meanders: neighbours in age move together.
    float bend = sin(age * 7.0 - uTime * 0.42 + aFrom.x) * 0.075 * h * age;
    p.xz += vec2(-uWindDir.y, uWindDir.x) * (bend + (rnd - 0.5) * size * age * 2.4);
    size *= 0.75 + 5.0 * pow(age, 0.8) + rnd * age;
    a *= smoothstep(0.0, 0.07, age) * (1.0 - smoothstep(0.3, 1.0, age));
    turn = rnd * 6.28 + uTime * (rnd - 0.5) * 0.5;
    a *= smoothstep(1.0, 5.0, dist); // no puff in the face
  } else {
    p += toCam / max(dist, 1e-3) * min(size * 0.35, dist * 0.5);
    a *= uLamp * (0.94 + 0.06 * sin(uTime * 7.0 + rnd * 40.0)) * smoothstep(1.0, 7.0, dist);
  }
  vec4 mv = viewMatrix * vec4(p, 1.0);
  mv.xy += position.xy * size;
  vWorld = p;
  float c = cos(turn), s = sin(turn);
  vPuff = vec4(mat2(c, s, -s, c) * position.xy, age, rnd);
  vLook = vec4(a, aAir.y, mat2(c, s, -s, c) * normalize((viewMatrix * vec4(uSunDir + vec3(0.0, 0.5, 0.0), 0.0)).xy + 1e-3));
  // Nothing to see: collapse the quad instead of shading it.
  gl_Position = a < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
${SCENE_GLSL}
varying vec4 vPuff;
varying vec4 vLook;
varying vec3 vWorld;
void main() {
  float r = length(vPuff.xy);
  if (r > 1.0) discard;
  bool encoded = linearToOutputTexel(vec4(0.25)).r > 0.3; // constant per program: an sRGB canvas (phones)
  if (vLook.y < 0.0) {
    // Halo: a small bright core in a wide soft disc.
    float g = (1.0 - r) * (1.0 - r);
    vec3 c = vec3(1.0, 0.5, 0.17) * (g * 0.34 + g * g * g * 0.5) * vLook.x;
    if (encoded) c = c * 1.5 / (1.0 + 1.2 * c);
    gl_FragColor = vec4(c, 0.0);
    return;
  }
  // Lobed edge that differs per puff and softens with age.
  float ang = atan(vPuff.y, vPuff.x), w = vPuff.w * 30.0;
  float lobes = 0.11 * sin(ang * 3.0 + w) + 0.07 * sin(ang * 5.0 - w * 1.7);
  float a = (1.0 - smoothstep(mix(0.42, 0.05, vPuff.z), 1.0, r * (1.0 + lobes + 0.12))) * vLook.x;
  if (a < 0.004) discard;
  float lit = 0.5 + 0.5 * dot(vPuff.xy, vLook.zw);
  vec3 col = vLook.y * (uAmbientSky * 0.4 + uSunColor * (0.1 + 0.26 * smoothstep(0.25, 0.85, lit)) * smoothstep(-0.05, 0.12, uSunDir.y));
  col = omGrade(omFog(col, vWorld, cameraPosition));
  gl_FragColor = vec4(linearToOutputTexel(vec4(col, 1.0)).rgb * a, a);
}`;

/** The shared layer: smokes [{ x, y, z, height, width, strength, life, tone }], halos [{ x, y, z, r, strength }]. */
export function createSmoke(smokes, halos = [], { mobile = false, lamp = { value: 0 } } = {}) {
  const puffs = mobile ? PUFFS.mobile : PUFFS.desktop, n = smokes.length * puffs + halos.length;
  if (!n) return null;
  const from = new Float32Array(n * 4), rise = new Float32Array(n * 4), air = new Float32Array(n * 2);
  const r = rng('smoke');
  let i = 0;
  for (const h of halos) {
    from.set([h.x, h.y, h.z, r()], i * 4); rise.set([0, h.r ?? 1.4, 0, h.strength ?? 1], i * 4); air.set([1, -1], i * 2); i++;
  }
  for (const s of smokes) {
    const o = { ...SMOKE_DEFAULTS, ...s }, phase = r();
    for (let k = 0; k < puffs; k++, i++) {
      from.set([o.x, o.y, o.z, r()], i * 4);
      rise.set([(k + r() * 0.5) / puffs + phase, o.width, o.height, o.strength], i * 4);
      air.set([o.life, o.tone], i * 2);
    }
  }
  const geo = new InstancedBufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('aFrom', new InstancedBufferAttribute(from, 4));
  geo.setAttribute('aRise', new InstancedBufferAttribute(rise, 4));
  geo.setAttribute('aAir', new InstancedBufferAttribute(air, 2));
  geo.instanceCount = n;
  const material = new ShaderMaterial({
    name: 'om-smoke', vertexShader: defineBlock() + VERT, fragmentShader: defineBlock() + FRAG,
    uniforms: { ...sceneUniforms, uLamp: lamp },
    transparent: true, depthWrite: false,
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
  });
  const mesh = new Mesh(geo, material);
  mesh.name = 'smoke';
  mesh.frustumCulled = false;
  mesh.renderOrder = RENDER_ORDER.particles;
  return mesh;
}
