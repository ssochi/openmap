// Sky dome, sun, ambient light and fog - the "look" of the world.
import {
  BackSide, Color, DirectionalLight, Fog, HemisphereLight, Mesh, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { DEG } from '../modeler/math.js';
import { windUniforms } from './materials.js';
import { Sky } from './sky.js'; // [sky-preview]
import { resolvePreset } from './presets.js'; // [sky-preview]
import { sceneUniforms, setSceneFromPreset } from './scene.js'; // [sky-preview]
import { AmbientParticles } from './particles.js'; // [sky-preview]

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = modelViewMatrix * vec4(position, 0.0);
  gl_Position = (projectionMatrix * vec4(p.xyz, 1.0)).xyww;
}`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uZenith, uHorizon, uGround, uSunColor, uCloudColor, uCloudShade;
uniform vec3 uSunDir;
uniform float uTime, uCloudCover;
varying vec3 vDir;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return s;
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55));
  col = mix(col, uGround, smoothstep(0.0, -0.25, h));

  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunColor * (pow(sd, 350.0) * 2.0 + pow(sd, 24.0) * 0.22 + pow(sd, 4.0) * 0.1);

  if (h > 0.0) {
    // Flat cloud layer, stylised: soft-stepped fbm with a lit top edge.
    vec2 uv = d.xz / (h + 0.12) * 1.3 + uTime * 0.006;
    float n = fbm(uv);
    float n2 = fbm(uv + uSunDir.xz * 0.12);
    float cover = smoothstep(1.0 - uCloudCover, 1.0 - uCloudCover + 0.11, n);
    float lit = smoothstep(0.02, -0.08, n2 - n);
    vec3 cloud = mix(uCloudShade, uCloudColor, lit * 0.75 + 0.25);
    float fade = smoothstep(0.0, 0.22, h);
    col = mix(col, cloud, cover * fade * 0.95);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export const PRESETS = {
  day: {
    zenith: '#2a7fdc', horizon: '#bfe3f6', ground: '#9fc7d8', fog: '#bfe0f2',
    sun: '#fff3d6', sunIntensity: 2.5, hemiSky: '#cfe8ff', hemiGround: '#8fa36b', hemiIntensity: 1.55,
    elevation: 48, azimuth: 135, cloudCover: 0.46,
  },
  morning: {
    zenith: '#4f93d8', horizon: '#ffe3c2', ground: '#c9c0b2', fog: '#f3dcc6',
    sun: '#ffd9a8', sunIntensity: 2.3, hemiSky: '#d5e4ff', hemiGround: '#9a9a70', hemiIntensity: 1.35,
    elevation: 18, azimuth: 100, cloudCover: 0.42,
  },
  sunset: {
    zenith: '#3d5fa8', horizon: '#ffb37a', ground: '#c08d7a', fog: '#f0b58e',
    sun: '#ff9d5c', sunIntensity: 2.4, hemiSky: '#c9c6ee', hemiGround: '#8a7a5c', hemiIntensity: 1.2,
    elevation: 9, azimuth: 250, cloudCover: 0.5,
  },
  overcast: {
    zenith: '#8fa5b8', horizon: '#d5dde2', ground: '#b5bcc0', fog: '#cfd8dd',
    sun: '#ffffff', sunIntensity: 1.2, hemiSky: '#e6eef5', hemiGround: '#8f987f', hemiIntensity: 2.0,
    elevation: 55, azimuth: 135, cloudCover: 0.8,
  },
};

/**
 * Sets up sky, sun (with shadows), hemisphere light and fog on a scene.
 *   const env = new Environment(scene, { preset: 'day', fogNear: 120, fogFar: 900, shadowRange: 140 });
 *   env.update(camera)   // every frame: keeps sky + shadow frustum around the camera
 */
export class Environment {
  constructor(scene, opts = {}) {
    this.scene = scene;
    const o = { ...PRESETS[opts.preset || 'day'], fogNear: 150, fogFar: 1100, shadowRange: 140, shadowMapSize: 4096, ...opts };
    this.options = o;
    this.look = resolvePreset(opts.preset || 'day'); setSceneFromPreset(this.look); // [sky-preview]
    const su = sceneUniforms; o.elevation = opts.elevation ?? this.look.sun.elevation; o.azimuth = opts.azimuth ?? this.look.sun.azimuth; // [sky-preview]

    this.sunDir = new Vector3();
    this.sun = new DirectionalLight(o.sun, o.sunIntensity);
    this.sun.castShadow = opts.shadows !== false;
    this.sun.shadow.mapSize.set(o.shadowMapSize, o.shadowMapSize);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.06;
    scene.add(this.sun, this.sun.target);

    this.hemi = new HemisphereLight(o.hemiSky, o.hemiGround, o.hemiIntensity);
    scene.add(this.hemi);

    scene.fog = new Fog(new Color(o.fog), o.fogNear, o.fogFar);
    this.sun.color.copy(su.uSunColor.value); this.sun.intensity = 1; this.hemi.color.copy(su.uAmbientSky.value); this.hemi.groundColor.copy(su.uAmbientGround.value); this.hemi.intensity = 1; scene.fog.color.copy(su.uFogColor.value); // [sky-preview]

    this.skyObj = new Sky(); this.sky = this.skyObj.mesh; // [sky-preview]
    this.particles = (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('particles') || '' : '').split(',').filter(Boolean).map((kind) => new AmbientParticles({ kind })); this.particles.forEach((p) => scene.add(p.object)); // [sky-preview]
    scene.add(this.sky);

    this.setSun(o.elevation, o.azimuth);
    this.setShadowRange(o.shadowRange);
  }

  /** Sun position in degrees: elevation above the horizon, azimuth clockwise from north (-Z). */
  setSun(elevation, azimuth) {
    const e = elevation * DEG, a = azimuth * DEG;
    this.sunDir.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize();
    sceneUniforms.uSunDir.value.copy(this.sunDir); // [sky-preview]
    return this;
  }

  /** Half-size in metres of the square area around the focus point that receives shadows. */
  setShadowRange(range) {
    this.shadowRange = range;
    const c = this.sun.shadow.camera;
    c.left = -range; c.right = range; c.top = range; c.bottom = -range;
    c.near = 1; c.far = range * 6;
    c.updateProjectionMatrix();
    return this;
  }

  /** Keep the sky centred on the camera and the shadow frustum around `focus`. */
  update(camera, focus = null) {
    this.skyObj.update(camera); this.particles.forEach((p) => p.update(camera)); sceneUniforms.uCloudOffset.value.fromArray(this.look.clouds.speed).multiplyScalar(sceneUniforms.uTime.value); // [sky-preview]
    const f = focus || _focus.copy(camera.position).addScaledVector(camera.getWorldDirection(_dir), this.shadowRange * 0.6);
    // Snap to shadow texels so the shadows do not swim while moving.
    const texel = (this.shadowRange * 2) / this.sun.shadow.mapSize.x * 4;
    _snap.set(Math.round(f.x / texel) * texel, Math.round(f.y / texel) * texel, Math.round(f.z / texel) * texel);
    this.sun.target.position.copy(_snap);
    this.sun.position.copy(_snap).addScaledVector(this.sunDir, this.shadowRange * 3);
    this.sun.target.updateMatrixWorld();
  }
}

const _focus = new Vector3();
const _dir = new Vector3();
const _snap = new Vector3();
