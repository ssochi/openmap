// Ambient particles that follow the camera: sun-lit dust motes / pollen by day, fireflies at
// night, drifting petals or leaves. Purely additive decoration, off unless you add them:
//
//   import { AmbientParticles } from './render/particles.js';
//   const motes = new AmbientParticles({ kind: 'motes', terrain: map.terrain });
//   scene.add(motes.object);
//   motes.update(camera, dt);          // every frame
//
// Each system is one THREE.Points draw call. Particles live in a box around the camera and wrap
// around it in the vertex shader (no CPU work per particle). With `terrain` they hover at a
// height above the ground (fireflies over the grass); otherwise around the camera height.
// Visibility follows the time of day through sceneUniforms: motes and petals fade out at night,
// fireflies only glow when the stars are out.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, NormalBlending, Points, ShaderMaterial, Vector2, Vector3,
} from 'three';
import { rng } from '../modeler/math.js';
import { SCENE_GLSL, sceneUniforms } from './scene.js';
import { createHeightTexture } from '../world/terrainMaterial.js';

export const PARTICLE_KINDS = {
  // count, box size (m), height band above the ground (m), size (m), colour, drift (m/s), blending
  motes: { count: 700, box: 40, band: [0.3, 9], size: 0.07, color: '#fff3c8', drift: [0.25, 0.05, 0.15], flutter: 0.35, glow: 0.8, additive: true, show: 'day' },
  fireflies: { count: 220, box: 46, band: [0.25, 2.4], size: 0.16, color: '#d8ff6a', drift: [0.05, 0, 0.05], flutter: 0.8, glow: 1.8, additive: true, show: 'night', blink: true },
  petals: { count: 260, box: 44, band: [0.2, 12], size: 0.14, color: '#ffc3d6', drift: [1.1, -0.45, 0.6], flutter: 1.2, glow: 0, additive: false, show: 'day' },
  leaves: { count: 160, box: 44, band: [0.2, 12], size: 0.2, color: '#d9a640', drift: [1.4, -0.6, 0.8], flutter: 1.5, glow: 0, additive: false, show: 'always' },
};

/** Density presets: multipliers on each kind's count. */
export const PARTICLE_DENSITY = { off: 0, low: 0.4, medium: 1, high: 2 };

const VERT = /* glsl */ `
${SCENE_GLSL}
uniform sampler2D uHeightMap;
uniform float uHasGround, uTerrainSize, uTerrainRes, uBox, uSize, uFlutter, uPixelScale, uMaxPixels;
uniform vec2 uBand;
uniform vec3 uDrift, uCamPos;
uniform float uShow;
attribute vec4 aSeed; // xyz = position in the unit box, w = random
varying float vSeed;
varying float vFade;
void main() {
  vec3 p = aSeed.xyz * uBox + uDrift * uTime;
  float w = aSeed.w;
  p += vec3(sin(uTime * 0.7 + w * 40.0), sin(uTime * 0.9 + w * 23.0) * 0.6, cos(uTime * 0.6 + w * 31.0)) * uFlutter;
  // Wrap into the box centred on the camera.
  vec3 c = uCamPos - uBox * 0.5;
  p.xz = c.xz + mod(p.xz - c.xz, uBox);
  float y01 = fract(aSeed.y + uDrift.y * uTime / max(uBand.y - uBand.x, 0.1));
  float ground = uCamPos.y - 1.7;
  if (uHasGround > 0.5) {
    vec2 uv = (p.xz / uTerrainSize + 0.5) * (uTerrainRes - 1.0) / uTerrainRes + 0.5 / uTerrainRes;
    ground = texture(uHeightMap, clamp(uv, 0.0, 1.0)).r;
  }
  p.y = ground + mix(uBand.x, uBand.y, y01) + sin(uTime * 0.5 + w * 17.0) * 0.15 * uFlutter;
  // Fade at the box edges so wrapping never pops.
  vec3 q = abs(p - uCamPos) / (uBox * 0.5);
  vFade = 1.0 - smoothstep(0.7, 1.0, max(q.x, q.z));
  vFade *= smoothstep(0.0, 0.08, y01) * (1.0 - smoothstep(0.92, 1.0, y01));
  vSeed = w;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = uSize * uPixelScale / max(-mv.z, 0.1);
  gl_PointSize = clamp(px, 1.0, uMaxPixels);
  // Sub-pixel particles fade instead of staying one bright pixel.
  vFade *= min(1.0, px * px);
  // Dust motes catch the light: bright when looking towards the sun, faint otherwise.
  if (uShow < 0.5) vFade *= 0.2 + 1.6 * pow(max(dot(normalize(p - uCamPos), uSunDir), 0.0), 3.0);
}`;

const FRAG = /* glsl */ `
${SCENE_GLSL}
uniform vec3 uColor;
uniform float uGlow, uShow, uBlink, uAdditive;
varying float vSeed;
varying float vFade;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  if (r > 1.0) discard;
  // Visibility by time of day: 0 = day only, 1 = night only, 2 = always.
  float night = smoothstep(0.25, 0.8, uStars);
  float sunUp = smoothstep(-0.02, 0.15, uSunDir.y);
  float vis = uShow < 0.5 ? sunUp * (1.0 - night) : (uShow < 1.5 ? night : 1.0);
  float blink = uBlink > 0.5 ? smoothstep(0.35, 0.9, sin(uTime * (1.2 + vSeed * 1.7) + vSeed * 60.0) * 0.5 + 0.5) : 1.0;
  float a = vFade * vis * blink;
  if (a < 0.003) discard;
  if (uAdditive > 0.5) {
    // Soft glowing dot: sunlit motes take the sun colour, fireflies emit their own.
    float core = exp(-r * r * 6.0);
    vec3 light = uShow < 1.5 && uShow > 0.5 ? vec3(1.0) : uSunColor * 0.45;
    gl_FragColor = vec4(uColor * light * core * uGlow * a, 1.0);
  } else {
    // Small flat cut-out (petal / leaf), lit like foliage.
    float shape = smoothstep(1.0, 0.8, r + abs(d.x - d.y) * 0.8);
    vec3 col = uColor * (uAmbientSky * 0.45 + uSunColor * max(uSunDir.y, 0.0) * 0.4);
    gl_FragColor = vec4(col, shape * a);
  }
  #include <colorspace_fragment>
}`;

const MAX_SIZE = 0.035; // largest particle, as a share of the picture's height
const _size = new Vector2();

export class AmbientParticles {
  /**
   * opts: { kind: 'motes' | 'fireflies' | 'petals' | 'leaves', density: 'medium' or a number,
   *         terrain (optional, to hover above the ground), seed, color, size, count, box }
   */
  constructor(opts = {}) {
    const kind = PARTICLE_KINDS[opts.kind || 'motes'];
    if (!kind) throw new Error(`AmbientParticles: unknown kind "${opts.kind}"`);
    const k = { ...kind, ...opts };
    const dens = typeof opts.density === 'number' ? opts.density : PARTICLE_DENSITY[opts.density || 'medium'];
    const count = Math.max(0, Math.round((opts.count ?? kind.count) * dens));
    const r = rng(`particles:${opts.kind || 'motes'}:${opts.seed ?? 1}`);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = r();
    const geo = new BufferGeometry();
    geo.setAttribute('aSeed', new BufferAttribute(seeds, 4));
    // Positions are computed in the shader; a dummy attribute keeps three happy.
    geo.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
    geo.boundingSphere = null;

    const heightTex = opts.terrain ? createHeightTexture(opts.terrain) : null;
    this.uniforms = {
      ...sceneUniforms,
      uHeightMap: { value: heightTex },
      uHasGround: { value: heightTex ? 1 : 0 },
      uTerrainSize: { value: opts.terrain ? opts.terrain.size : 1 },
      uTerrainRes: { value: opts.terrain ? opts.terrain.res : 2 },
      uBox: { value: k.box },
      uBand: { value: new Vector2(k.band[0], k.band[1]) },
      uSize: { value: k.size },
      uFlutter: { value: k.flutter },
      uDrift: { value: new Vector3(...k.drift) },
      uCamPos: { value: new Vector3() },
      uPixelScale: { value: 600 }, // see _fitPixels
      uMaxPixels: { value: 28 },
      uColor: { value: new Color(k.color) },
      uGlow: { value: k.glow },
      uShow: { value: { day: 0, night: 1, always: 2 }[k.show] ?? 2 },
      uBlink: { value: k.blink ? 1 : 0 },
      uAdditive: { value: k.additive ? 1 : 0 },
    };
    this.material = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: k.additive ? AdditiveBlending : NormalBlending,
    });
    this.object = new Points(geo, this.material);
    this.object.name = `particles.${opts.kind || 'motes'}`;
    this.object.frustumCulled = false;
    this.object.renderOrder = 6;
    this.object.onBeforeRender = (renderer, scene, camera) => this._fitPixels(renderer, camera);
  }

  /** Follow the camera; call every frame. */
  update(camera, dt = 0) {
    this.uniforms.uCamPos.value.copy(camera.position);
    return this;
  }

  /** Point sizes are in pixels of the target being drawn into: its height changes with the render scale. */
  _fitPixels(renderer, camera) {
    const h = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(_size).y;
    // Pixels of 1 m at 1 m distance.
    this.uniforms.uPixelScale.value = h / (2 * Math.tan(((camera.fov || 50) * Math.PI) / 360));
    this.uniforms.uMaxPixels.value = h * MAX_SIZE;
  }

  dispose() {
    this.object.geometry.dispose();
    this.material.dispose();
    if (this.uniforms.uHeightMap.value) this.uniforms.uHeightMap.value.dispose();
  }
}
