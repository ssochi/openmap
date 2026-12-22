// The "look" of the world: time of day, weather, key light with cascaded shadows, point
// lights, sky. The Environment owns sceneUniforms (scene.js) and writes them every frame;
// every material reads lighting / fog / clouds from there.
//
//   const env = new Environment(scene, { preset: 'day', time: 9.5, shadowRange: 140 });
//   env.setTime(18.5);  env.setPreset('overcast');  env.addLight({ position: [x, y, z], color: '#ffa040', intensity: 8, distance: 12 });
//   env.update(camera)  // every frame; the world passes (camera, focus, { dir, altitude })
//
// update() never walks the scene: stock toon materials are adopted (openmap lighting) once for what
// is in the scene when the environment is created and for what is added to the scene later.
import { Color, Fog, PointLight, Vector2, Vector3 } from 'three';
import { PRESETS } from './presets.js';
import { directionFromAngles, sceneUniforms, setSceneFromPreset } from './scene.js';
import { Sky } from './sky.js';
import { AmbientParticles } from './particles.js';
import { applyWeather, authoredColorWeight, authoredSun, clonePreset, fogDensityScale, lerpLook, lookAtTime } from './timeofday.js';
import { createSun, MOBILE_SHADOWS } from './shadows.js';
import { adoptMaterials } from './materials.js';

export { PRESETS };

const _dir = new Vector3();

/** Metres above the ground (terrain or water) under the camera below which the camera is never "high". */
export const HIGH_CAMERA = 40;

/**
 * Shadow distance and cascade start for the camera (pure; Environment.update feeds it every frame).
 *   altitude     metres above the ground (terrain or water) right under the camera
 *   dirY         y of the unit view direction
 *   groundDepth  nearest view depth at which the view frustum reaches the ground plane under the camera
 *                (Infinity when it cannot, e.g. looking up)
 * A camera high above the ground (top views, high flights) needs the cascades to reach the ground
 * (far) and wastes nothing on the air in front of it (depthStart); anything at walking or low flying
 * height starts them at the camera. depthStart never exceeds 2 x altitude or the nearest visible ground.
 * `capped` (phones): far stays within MOBILE_SHADOWS.highFar x shadowFar, or 1.5 x the nearest visible ground
 * when even that is farther (ground first seen beyond 4 x altitude, almost edge-on, does not count).
 */
export function shadowSpan({ altitude, dirY, groundDepth = Infinity, shadowFar, cameraFar = Infinity, capped = false }) {
  const alt = Math.max(0, altitude);
  const groundDist = alt / Math.max(-dirY, 0.15);
  const high = alt > HIGH_CAMERA && groundDist > shadowFar * 0.6;
  if (!high) return { high, far: shadowFar, depthStart: 0 };
  const cap = capped ? Math.max(shadowFar * MOBILE_SHADOWS.highFar, Math.min(groundDepth * 1.5, alt * 4)) : Infinity;
  return { high, far: Math.min(groundDist * 1.3, cameraFar, cap), depthStart: Math.min(groundDist * 0.8, groundDepth * 0.8, alt * 2) };
}

/** Nearest view depth at which a perspective camera's frustum reaches the plane `altitude` below it. */
function groundDepth(camera, altitude) {
  if (!camera.isPerspectiveCamera) return Infinity;
  const e = camera.matrixWorld.elements; // world y of the right (e[1]), up (e[5]) and backward (e[9]) axes
  const tanV = Math.tan((camera.fov * Math.PI) / 360) / (camera.zoom || 1);
  const drop = e[9] + Math.abs(e[1]) * tanV * camera.aspect + Math.abs(e[5]) * tanV; // per metre of view depth
  return drop > 1e-4 ? Math.max(0, altitude) / drop : Infinity;
}

/** Deep-assign a partial look (same shape as a preset) onto a look. */
const _ca = new Color(), _cb = new Color();
const isHex = (v) => typeof v === 'string' && v[0] === '#';

/** Deep-assign a partial look. Colours are blended towards the patch by `colorWeight` (0..1). */
function mergeLook(target, patch, colorWeight = 1) {
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object') mergeLook(target[k], v, colorWeight);
    else if (colorWeight < 1 && isHex(v) && isHex(target[k])) target[k] = `#${_ca.set(target[k]).lerp(_cb.set(v), colorWeight).getHexString()}`;
    else target[k] = v;
  }
  return target;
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
  legacyFog: false, // also set scene.fog, for stock three materials that are not on omFog
  particles: null, // ambient particles: 'motes' | 'fireflies' | 'petals' | 'leaves', a list, or [{ kind, density, ... }]
  timeScale: 0, // in-game hours per real second
  // sun: { elevation, azimuth }   key light direction at `time` (short for look: { sun }); the clock moves it on from there (authoredSun)
  // lookTime                      hour `look` and `sun` were made for, when it is not `time`
};

/**
 * Sets up the key light (sun / moon with cascaded shadows), sky and atmosphere on a scene.
 * Options: { preset, time, weather, sun: { elevation, azimuth }, lookTime, elevation, azimuth, fogNear, fogFar, fogDensity, fogScale,
 *            cloudCover, look: { fog: {...}, sky: {...}, ... }, shadowRange, shadowFar, shadowMapSize, shadows,
 *            lights: [...], particles, timeScale }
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
    // Partial preset laid over whatever the time of day gives; `sun` is short for `look.sun`.
    this.lookOverride = o.sun ? { ...o.look, sun: { ...o.sun, ...o.look?.sun } } : o.look ?? null;
    this.lookColorWeight = 1; // how strongly the override's colours apply (numbers always apply)
    this.lookTime = o.lookTime ?? this._hour(); // the hour the override was made for: its sun direction fades out elsewhere

    this.sunDir = sceneUniforms.uSunDir.value; // live reference (water reads it)
    this.sun = createSun({ far: o.shadowFar ?? o.shadowRange * 4.3, mapSize: o.shadowMapSize, castShadow: o.shadows !== false });
    scene.add(this.sun);

    this.sky = new Sky();
    scene.add(this.sky.mesh);
    this.skyMaterial = this.sky.material;

    this.particles = [];
    const kinds = typeof o.particles === 'string' ? o.particles.split(',') : o.particles || [];
    for (const k of kinds) if (k) this.addParticles(typeof k === 'string' ? { kind: k.trim() } : k);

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

    // Stock toon materials get the openmap lighting: what the scene holds now, then whatever is added to it
    // (adopted on the next update). Objects added deeper in the graph later: env.adopt(object).
    this._adopt = [...scene.children];
    this._onChildAdded = (e) => this._adopt.push(e.child);
    scene.addEventListener('childadded', this._onChildAdded);
  }

  /** Give stock MeshToonMaterials under `root` (default: the whole scene) the openmap lighting now. */
  adopt(root = this.scene) {
    adoptMaterials(root);
    return this;
  }

  // ------------------------------------------------------------------ look

  /** Colour grade of the current look (feed it to the post pipeline: post.setGrade(env.grade)). */
  get grade() {
    return this.look?.grade;
  }

  /** The hour on the clock: the time of day, else the preset's own (null for weather presets). */
  _hour() {
    return this.time ?? PRESETS[this.presetName]?.hour ?? null;
  }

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
    if (this.lookOverride) {
      const { elevation, azimuth } = look.sun;
      mergeLook(look, this.lookOverride, this.lookColorWeight);
      // The key light's direction belongs to one hour: from there the clock moves it on.
      const { sun } = this.lookOverride;
      if (sun && this.time !== null) Object.assign(look.sun, authoredSun({ elevation, azimuth }, sun, this.time, this.lookTime));
    }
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
    // A weather preset without a clock turns into weather over the time of day (as in the constructor).
    if (hours !== null && this.time === null && !this.weather && PRESETS[this.presetName]?.hour === undefined) this.weather = this.presetName;
    this.time = hours === null ? null : ((hours % 24) + 24) % 24;
    this._apply();
    return this;
  }

  /**
   * Open the look at another hour than the one it was made for, as the explorer's clock does: setTime(), and the
   * art-directed colours fade out away from their hour and under a weather the viewer chose.
   */
  openAt(hours) {
    const authored = this.opts.time == null ? null : this.lookTime;
    this.lookColorWeight = this.weather ? 0 : authoredColorWeight(hours, authored);
    return this.setTime(hours);
  }

  /** Blend a weather preset (e.g. 'overcast') over the current look; null clears it. */
  setWeather(name, amount = 1, { duration = 0 } = {}) {
    this._startTransition(duration);
    this.weather = name;
    this.weatherAmount = amount;
    this._apply();
    return this;
  }

  /**
   * Art-direct the look: a partial preset laid over the time of day / preset / weather, e.g.
   * setLook({ fog: { color: '#cfe8f2', density: 0.004 }, clouds: { cover: 0.3 } }). null clears it.
   * A sun direction in it is meant for the current hour and fades out when the clock moves on.
   */
  setLook(patch) {
    this.lookOverride = patch;
    this.lookTime = this._hour();
    this._apply();
    return this;
  }

  /**
   * How strongly the colours of the look override apply, 0..1 (numbers such as fog density always
   * apply). Art-directed colours are tuned for one time of day: fade them out elsewhere, e.g. when the
   * viewer scrubs the clock or switches on weather.
   */
  setLookColorWeight(weight) {
    this.lookColorWeight = Math.min(1, Math.max(0, weight));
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
    if (this.sun.shadow.mobile) this.shadowFar = Math.min(this.shadowFar, MOBILE_SHADOWS.far);
    this.sun.shadow.camera.far = this.sun.shadow.range = this.shadowFar;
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

  /**
   * Ambient particles that follow the camera: addParticles({ kind: 'motes' | 'fireflies' | 'petals' | 'leaves',
   * density: 'low' | 'medium' | 'high', terrain }). Returns the AmbientParticles (remove with removeParticles).
   */
  addParticles(opts = {}) {
    const p = new AmbientParticles({ terrain: this.opts.terrain, ...opts });
    this.scene.add(p.object);
    this.particles.push(p);
    return p;
  }

  removeParticles(p) {
    this.scene.remove(p.object);
    this.particles = this.particles.filter((q) => q !== p);
    p.dispose?.();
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
      sh.schedule(this.sun, camera);
      key.frame = 0;
      key.m.copy(camera.matrixWorld);
      key.p.copy(camera.projectionMatrix);
      key.l.copy(this.sun.position);
      key.far = sh.camera.far;
      key.start = sh.depthStart;
      this._shadowInit = true;
    }
  }

  /**
   * Every frame: time of day, cloud drift, lights, sky, shadow range; adopts stock materials added since
   * the last call. `view` = { dir, altitude } from the world: the camera's unit view direction and its
   * height above the ground (terrain or water) under it. Without it: the camera's own direction and the
   * height above focus.y (or y = 0).
   */
  update(camera, focus = null, view = null) {
    const u = sceneUniforms;
    if (this._adopt.length) {
      for (const o of this._adopt) if (o.parent) adoptMaterials(o);
      this._adopt.length = 0;
    }
    // Cascades follow the camera; a camera high above the ground (top view) needs them to reach further.
    let dir = view?.dir;
    if (dir) camera.updateMatrixWorld();
    else dir = camera.getWorldDirection(_dir); // also brings camera.matrixWorld up to date
    const sh = this.sun.shadow;
    const altitude = view?.altitude ?? camera.position.y - (focus ? focus.y : 0);
    const span = shadowSpan({ altitude, dirY: dir.y, groundDepth: groundDepth(camera, altitude), shadowFar: this.shadowFar, cameraFar: camera.far, capped: sh.mobile });
    sh.depthStart = span.depthStart;
    sh.camera.far = span.far;
    sh.altitude = Math.max(0, altitude);
    sh.high = span.high;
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
    this.sky.update(camera, dt);
    for (const p of this.particles) p.update(camera, dt);
  }
}
