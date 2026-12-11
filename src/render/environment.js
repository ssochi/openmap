// The "look" of the world: time of day, weather, key light with cascaded shadows, point
// lights, sky. The Environment owns sceneUniforms (scene.js) and writes them every frame;
// every material reads lighting / fog / clouds from there.
//
//   const env = new Environment(scene, { preset: 'day', time: 9.5, shadowRange: 140 });
//   env.setTime(18.5);  env.setPreset('overcast');  env.addLight({ position: [x, y, z], color: '#ffa040', intensity: 8, distance: 12 });
//   env.update(camera)  // every frame
import {
  BackSide, Color, Fog, Mesh, PointLight, ShaderMaterial, SphereGeometry, Vector2, Vector3,
} from 'three';
import { PRESETS } from './presets.js';
import { SCENE_GLSL, directionFromAngles, sceneUniforms, setSceneFromPreset } from './scene.js';
import { applyWeather, clonePreset, fogDensityScale, lerpLook, lookAtTime } from './timeofday.js';
import { createSun } from './shadows.js';
import { adoptMaterials } from './materials.js';

export { PRESETS };

const _dir = new Vector3();

// ------------------------------------------------------------------------------- inline sky
// Minimal sky dome on the shared uniforms. SKY SEAM: the sky/water work package replaces this
// with its Sky class - swap createSky() below; everything else reads sceneUniforms.

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = modelViewMatrix * vec4(position, 0.0);
  gl_Position = (projectionMatrix * vec4(p.xyz, 1.0)).xyww;
}`;

const SKY_FRAG = /* glsl */ `
${SCENE_GLSL}
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uSkyHorizon, uSkyZenith, pow(clamp(h, 0.0, 1.0), 0.55));
  col = mix(col, uSkyGround, smoothstep(0.0, -0.25, h));

  // Stars.
  if (uStars > 0.0 && h > 0.0) {
    vec3 g = floor(d * 260.0);
    float s = scHash(g.xy + g.z * 17.13);
    float tw = 0.6 + 0.4 * sin(uTime * 2.0 + s * 60.0);
    col += vec3(0.9, 0.95, 1.0) * step(0.9975, s) * tw * uStars * smoothstep(0.0, 0.25, h);
  }

  // Key light disc: the sun, or a crisp moon at night.
  float sd = max(dot(d, uSunDir), 0.0);
  float glow = mix(pow(sd, 24.0) * 0.22 + pow(sd, 4.0) * 0.1, pow(sd, 60.0) * 0.12, uStars);
  float disc = mix(smoothstep(0.9993, 0.9996, sd) * 2.0, smoothstep(0.99965, 0.9998, sd) * 1.2, uStars);
  col += uSunDisc * disc + uSunColor * glow * 0.4;

  // Clouds: the same density field that shades the ground (omCloudField), on a plane at altitude.
  if (h > 0.0) {
    float t = (uCloudParams.w - cameraPosition.y) / max(h, 0.02);
    vec2 xz = cameraPosition.xz + d.xz * t;
    float n = omCloudField(xz);
    float n2 = omCloudField(xz + uSunDir.xz * uCloudParams.x * 0.06);
    float lit = clamp(0.6 + (n - n2) * 3.0, 0.0, 1.0);
    vec3 cloud = mix(uCloudShade, uCloudColor, lit);
    float fade = smoothstep(0.02, 0.25, h);
    col = mix(col, cloud, n * fade * 0.95);
  }

  // Blend into the fog colour at the horizon so distant terrain meets the sky without a seam.
  float haze = (1.0 - smoothstep(-0.02, 0.18, abs(h))) * uFogParams.w;
  col = mix(col, omFogColor(d), haze * 0.85);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

function createSky() {
  const material = new ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: sceneUniforms,
  });
  const sky = new Mesh(new SphereGeometry(1, 32, 16), material);
  sky.name = 'sky';
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  return {
    object: sky,
    material,
    update(camera) {
      sky.position.copy(camera.position);
      sky.scale.setScalar(camera.far * 0.95);
    },
  };
}

// ------------------------------------------------------------------------------ environment

const DEFAULTS = {
  preset: 'day',
  time: null, // hours; null = use the preset as is
  weather: null, // a preset without `hour` blended over the time of day
  weatherAmount: 1,
  shadowRange: 140, // legacy: shadow distance = shadowRange * 4.3 (140 -> 600 m)
  shadowFar: null,
  shadowMapSize: 2048,
  fogScale: 1, // multiplies the preset fog density
  legacyFog: true, // also set scene.fog (for materials not on omFog yet, e.g. water)
  timeScale: 0, // in-game hours per real second
};

/**
 * Sets up the key light (sun / moon with cascaded shadows), sky and atmosphere on a scene.
 * Options: { preset, time, weather, elevation, azimuth, fogNear, fogFar, fogDensity, fogScale,
 *            cloudCover, shadowRange, shadowFar, shadowMapSize, shadows, lights: [...], timeScale }
 */
export class Environment {
  constructor(scene, opts = {}) {
    this.scene = scene;
    const o = { ...DEFAULTS, ...opts };
    this.opts = o;
    this.time = o.time ?? null;
    this.presetName = o.preset;
    this.weather = o.weather ?? null;
    this.weatherAmount = o.weatherAmount;
    this.timeScale = o.timeScale;
    if (this.time !== null && PRESETS[o.preset] && PRESETS[o.preset].hour === undefined && !o.weather) this.weather = o.preset;
    this.sunOverride = o.elevation !== undefined || o.azimuth !== undefined ? { elevation: o.elevation, azimuth: o.azimuth } : null;
    this.fogScale = o.fogScale * (o.fogNear !== undefined || o.fogFar !== undefined ? fogDensityScale(o.fogNear, o.fogFar) : 1);
    this.fogDensity = o.fogDensity ?? null;
    this.cloudCover = o.cloudCover ?? null;

    this.sunDir = sceneUniforms.uSunDir.value; // live reference (water reads it)
    this.sun = createSun({ far: o.shadowFar ?? o.shadowRange * 4.3, mapSize: o.shadowMapSize, castShadow: o.shadows !== false });
    scene.add(this.sun);

    this.sky = createSky();
    scene.add(this.sky.object);
    this.skyMaterial = this.sky.material;

    this.shadowInterval = o.shadowInterval ?? 4; // frames between shadow refreshes for a still camera

    this.lights = [];
    for (const l of o.lights || []) this.addLight(l);

    this._cloudSpeed = new Vector2();
    this._lastTime = null;
    this._transition = null;
    this.look = null;
    this.options = {};
    this._apply();
    this.setShadowRange(o.shadowRange, o.shadowFar);
  }

  // ------------------------------------------------------------------ look

  /** The look the current settings ask for (before any transition). */
  targetLook() {
    let look;
    if (this.time !== null) look = lookAtTime(this.time);
    else {
      const p = PRESETS[this.presetName] || PRESETS.day;
      look = clonePreset(p);
      look.daylight = (p.sky?.stars ?? 0) >= 0.5 ? 0 : 1;
    }
    if (this.weather && PRESETS[this.weather]) look = applyWeather(look, PRESETS[this.weather], this.weatherAmount);
    if (this.sunOverride && this.time === null) {
      if (this.sunOverride.elevation !== undefined) look.sun.elevation = this.sunOverride.elevation;
      if (this.sunOverride.azimuth !== undefined) look.sun.azimuth = this.sunOverride.azimuth;
    }
    if (this.cloudCover !== null) look.clouds.cover = this.cloudCover;
    look.fog.density = (this.fogDensity ?? look.fog.density) * this.fogScale;
    return look;
  }

  _apply() {
    let look = this.targetLook();
    const tr = this._transition;
    if (tr) {
      const k = Math.min(1, (sceneUniforms.uTime.value - tr.start) / tr.duration);
      const s = k * k * (3 - 2 * k);
      look = lerpLook(tr.from, look, s);
      if (k >= 1) this._transition = null;
    }
    this.look = look;
    setSceneFromPreset(look);
    const u = sceneUniforms;
    this._cloudSpeed.set(...(look.clouds.speed || [0, 0]));
    // Stock three objects (and stock materials before adoption) still see a matching light.
    this.sun.color.copy(u.uSunColor.value).multiplyScalar(1 / Math.max(look.sun.intensity, 1e-3));
    this.sun.intensity = look.sun.intensity;
    // Legacy fields some materials read (water).
    this.options.horizon = look.sky.horizon;
    this.options.sun = look.sun.color;
    this.options.fog = look.fog.color;
    if (this.opts.legacyFog) this._legacyFog();
    else this.scene.fog = null;
  }

  /** Approximate the height fog with three's linear fog for materials that do not use omFog. */
  _legacyFog(cameraY = 10) {
    const [density, falloff, base] = sceneUniforms.uFogParams.value.toArray();
    const eff = density * Math.exp(-falloff * Math.max(0, cameraY - base));
    const far = 1.8 / Math.max(eff, 1e-7);
    if (!this.scene.fog || !this.scene.fog.isFog) this.scene.fog = new Fog(new Color(), 0, far);
    this.scene.fog.color.copy(sceneUniforms.uFogColor.value);
    this.scene.fog.near = 0;
    this.scene.fog.far = far;
  }

  _startTransition(duration) {
    if (duration > 0 && this.look) this._transition = { from: clonePreset(this.look), start: sceneUniforms.uTime.value, duration };
    else this._transition = null;
  }

  /**
   * Switch look preset. Presets with an `hour` (night, morning, day, sunset) set the base look
   * (and the time, if a time of day is active); weather presets (overcast) blend over it.
   */
  setPreset(name, { duration = 0 } = {}) {
    const p = PRESETS[name];
    if (!p) throw new Error(`Unknown preset "${name}". Known: ${Object.keys(PRESETS).join(', ')}`);
    this._startTransition(duration);
    if (p.hour === undefined) {
      if (this.time !== null) this.weather = name, this.weatherAmount = 1;
      else this.presetName = name, this.weather = null;
    } else {
      this.presetName = name;
      this.weather = null;
      if (this.time !== null) this.time = p.hour;
    }
    this._apply();
    return this;
  }

  /** Time of day in hours (0..24): blends the keyframe presets, moves the sun / moon. null = preset only. */
  setTime(hours, { duration = 0 } = {}) {
    this._startTransition(duration);
    this.time = hours === null ? null : ((hours % 24) + 24) % 24;
    this._apply();
    return this;
  }

  /** Blend a weather preset (e.g. 'overcast') over the current look; null clears it. */
  setWeather(name, amount = 1, { duration = 0 } = {}) {
    this._startTransition(duration);
    this.weather = name;
    this.weatherAmount = amount;
    this._apply();
    return this;
  }

  /** Fixed key-light position in degrees (elevation above the horizon, azimuth clockwise from north). */
  setSun(elevation, azimuth) {
    this.sunOverride = { elevation, azimuth };
    if (this.time === null) this._apply();
    else directionFromAngles(elevation, azimuth, sceneUniforms.uSunDir.value);
    return this;
  }

  /** Shadow distance. `range` is the legacy half-size of the old shadow box (far = range * 4.3). */
  setShadowRange(range, far = null) {
    this.shadowRange = range;
    this.shadowFar = far ?? range * 4.3;
    this.sun.shadow.camera.far = this.shadowFar;
    return this;
  }

  // ---------------------------------------------------------------- lights

  /**
   * Point light with a toon falloff (campfire, lantern):
   *   addLight({ position: [x, y, z], color: '#ffa040', intensity: 6, distance: 12, flicker: 0.15 })
   * Returns the THREE.PointLight (remove with removeLight). Lights do not cast shadows.
   */
  addLight({ position = [0, 2, 0], color = '#ffb060', intensity = 6, distance = 12, decay = 1, flicker = 0 } = {}) {
    const light = new PointLight(new Color(color), intensity, distance, decay);
    if (Array.isArray(position)) light.position.set(...position);
    else light.position.copy(position);
    light.castShadow = false;
    light.userData.om = { intensity, flicker, seed: this.lights.length * 7.31 + 1.7 };
    this.scene.add(light);
    this.lights.push(light);
    return light;
  }

  removeLight(light) {
    this.scene.remove(light);
    this.lights = this.lights.filter((l) => l !== light);
    light.dispose?.();
  }

  // ---------------------------------------------------------------- frame

  /**
   * Re-render the shadow cascades only when they can change: the camera or the light moved,
   * or every `shadowInterval` frames for wind-swayed casters. Shadow passes are the dominant
   * cost in software rendering (3 cascades), so a still frame renders them once.
   */
  _scheduleShadows(camera) {
    const sh = this.sun.shadow;
    sh.autoUpdate = false;
    camera.updateMatrixWorld();
    const key = this._shadowKey || (this._shadowKey = { m: camera.matrixWorld.clone(), p: camera.projectionMatrix.clone(), l: new Vector3(), far: 0, frame: 0 });
    const moved = !key.m.equals(camera.matrixWorld) || !key.p.equals(camera.projectionMatrix)
      || key.l.distanceToSquared(this.sun.position) > 1e-8 || key.far !== sh.camera.far || key.start !== sh.depthStart;
    key.frame++;
    if (moved || key.frame >= this.shadowInterval || !this._shadowInit) {
      sh.needsUpdate = true;
      key.frame = 0;
      key.m.copy(camera.matrixWorld);
      key.p.copy(camera.projectionMatrix);
      key.l.copy(this.sun.position);
      key.far = sh.camera.far;
      key.start = sh.depthStart;
      this._shadowInit = true;
    }
  }

  /** Every frame: time of day, cloud drift, lights, sky, adoption of stock materials. */
  update(camera, focus = null) {
    const u = sceneUniforms;
    // Cascades follow the camera; a camera high above the ground (top view) needs them to reach further.
    camera.getWorldDirection(_dir);
    const groundY = focus ? focus.y : 0;
    const groundDist = Math.max(0, camera.position.y - groundY) / Math.max(-_dir.y, 0.15);
    const high = groundDist > this.shadowFar * 0.6;
    const far = high ? Math.min(groundDist * 1.3, camera.far) : this.shadowFar;
    // Nothing but air in front of a high camera: start the cascades near the ground.
    this.sun.shadow.depthStart = high ? groundDist * 0.8 : 0;
    if (this.sun.shadow.camera.far !== far) this.sun.shadow.camera.far = far;
    const now = u.uTime.value;
    const dt = this._lastTime === null ? 0 : now - this._lastTime;
    if (this._lastTime === null) u.uCloudOffset.value.copy(this._cloudSpeed).multiplyScalar(now);
    this._lastTime = now;
    if (this.timeScale && this.time !== null && dt > 0) this.time = (this.time + dt * this.timeScale) % 24;
    if (this.timeScale || this._transition) this._apply();
    u.uCloudOffset.value.addScaledVector(this._cloudSpeed, dt);
    if (this.opts.legacyFog) this._legacyFog(camera.position.y);

    // Key light direction (SunLight shines from its position towards the origin).
    this.sun.position.copy(u.uSunDir.value).multiplyScalar(100);
    this.sun.updateMatrixWorld();
    this._scheduleShadows(camera);

    for (const l of this.lights) {
      const { intensity, flicker, seed } = l.userData.om;
      l.intensity = flicker ? intensity * (1 - flicker * (0.5 + 0.3 * Math.sin(now * 13.0 + seed) + 0.2 * Math.sin(now * 23.7 + seed * 3.1))) : intensity;
    }
    this.sky.update(camera);
    adoptMaterials(this.scene);
  }
}
