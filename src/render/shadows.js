// Cascaded sun shadows, built on three's native SunLight (WebGLRenderer renders one atlas with
// a viewport per cascade and culls each cascade separately). We use THREE cascades instead of
// the stock two, with our own split scheme, texel snapping and per-cascade texel sizes that the
// lighting shader (lighting.js: olSunShadow) uses for bias and softness.
//
//   cascade 0  0 .. 14 m     the hero, faces, doors and what stands around (NEAR_END; ~1.4 cm a texel)
//   cascade 1  14 .. ~105 m  trees, houses and rocks around the player
//   cascade 2  ~105 .. far   tree and mountain shadows out to `far` (default 600 m), faded out at the end
//
// Phones (shader tier 'mobile') get two cascades of 1536 texels, a near one fitted to the first 28 m and a far one.
//
// The far cascade is kept between frames. Its box holds the disc of ground around the camera's foot point
// that the shadow distance reaches, plus the drift it tolerates, so turning never leaves it. Its size moves in
// coarse steps (grows at once, shrinks after a while). It is redrawn when the camera drifted off, the disc no
// longer fits, the sun moved or came to rest, or something asks for it (refreshFar).
// On the desktop the near cascades are kept for a few frames too (NEAR_REFIT): each is fitted with some room around
// its view slice, and drawn again when it is that old or as soon as the view leaves the room. They take turns, so
// no frame draws everything. A figure that moves close by asks for a fresh first cascade (nearShadow), or it would
// be shaded by where it stood a frame ago. schedule() decides all of it. The atlas region of a cascade that is not redrawn is
// kept by scissoring the clear; its matrix stays the one it was drawn with.
//
// Each cascade renders layer 0 plus its own caster layer (order.js SHADOW_LAYERS); `casters` callbacks fill
// those lists (Scatter) right after a cascade is fitted.
import { Matrix4, OrthographicCamera, PCFShadowMap, Plane, Vector3, Vector4, Frustum } from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';
import { isMobileTier } from './tier.js';

export const CASCADES = 3;
export const MOBILE_CASCADES = 2;
/** Desktop: end of the first cascade in m (never further than the split scheme says). It holds the hero and what stands around. */
export const NEAR_END = 14;
/** Cascades of the current shader tier (the lit shaders are compiled for this count). */
export const cascadeCount = () => (isMobileTier() ? MOBILE_CASCADES : CASCADES);
/**
 * Phones: end of the near cascade, longest shadow distance at walking height (m), texels per cascade; for
 * cameras high above the ground the distance grows to at most `highFar` times the configured one (shadowSpan).
 */
export const MOBILE_SHADOWS = Object.freeze({ near: 28, far: 220, mapSize: 1536, highFar: 1.5 });

/** When the kept far cascade is fitted again. Lengths are fractions of the fitted reach. */
export const FAR_REFIT = Object.freeze({
  drift: 0.06, // horizontal distance of the camera from the box centre
  lead: 0.03, // a box refitted because of drift is centred this far ahead of the movement
  climb: 0.12, // change of the ground height under the camera
  radius: 1.08, // half size of the box: reach + drift, inside the 0.985 of the box the shader reads
  step: 1.25, // the reach is the configured distance times a power of this
  minReach: 40, // m
  shrinkAfter: 90, // shadow passes a smaller reach must have been enough
  sun: 0.016, // rad while the sun moves: about one texel at the tip of a 20 m tree's shadow under a high sun
  sunRest: 0.001, // rad once it stands still: under a low sun the larger tolerance is metres at the tip
  settle: 3, // shadow passes without any change of the sun that count as standing still
});

/** Desktop: the kept cascades 0 and 1. */
export const NEAR_REFIT = Object.freeze({
  every: [2, 4], // drawn again after this many frames (while the camera stands still: 1 and 2 shadow passes)
  room: 0.055, // margin around the view slice, fraction of its radius
  hold: 0.04, // the split depths of a high camera follow in steps of this fraction
  sun: 0.004, // rad the sun may turn meanwhile
  patience: 8, // passes a due far cascade waits for a frame of its own
});

/** stale: somebody close by has moved since the first cascade was drawn; it is then drawn with the next frame (desktop). */
export const nearShadow = { stale: false };

/** Shadow settings read by every lit material (see lighting.js). */
export const shadowUniforms = {
  // Step off the surface before the map is read, texels: x in the first cascade, y in the others (a little more than the
  // half width of their filters, see olShadowPoint); z: towards the light on what is turned away from it (m); w: free.
  uOmShadowBias: { value: new Vector4(3.2, 2.2, 0.1, 0) },
};

const _lightOrientation = new Matrix4();
const _viewToLight = new Matrix4();
const _lightDir = new Vector3();
const _up = new Vector3();
const _center = new Vector3();
const _foot = new Vector3();
const _near = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
const _far = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
const _corners = Array.from({ length: 8 }, () => new Vector3());
const _world = new Vector3();

/** Practical split scheme (log / uniform mix) with a strong log bias: crisp near cascades. */
export function cascadeSplits(near, far, count = CASCADES, lambda = 0.9) {
  const n = Math.max(near, 0.5), out = [near];
  for (let i = 1; i < count; i++) {
    const f = i / count;
    out.push(lambda * n * Math.pow(far / n, f) + (1 - lambda) * (n + (far - n) * f));
  }
  out.push(far);
  return out;
}

const _ray = new Vector3();

/** Longest horizontal distance at which the corners of the view reach a plane `altitude` below the camera (Infinity: a corner misses it). */
function footprint(camera, altitude) {
  if (!camera.isPerspectiveCamera) return Infinity;
  let reach = 0;
  for (let i = 0; i < 4; i++) {
    _ray.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, 0.5).applyMatrix4(camera.projectionMatrixInverse).transformDirection(camera.matrixWorld);
    if (_ray.y > -1e-3) return Infinity;
    reach = Math.max(reach, (Math.hypot(_ray.x, _ray.z) / -_ray.y) * altitude);
  }
  return reach;
}

/** Metres around a view slice whose casters still matter: filter width, sway. */
const CASTER_MARGIN = 0.75;

/** What can cast into a view slice: its outline as the light sees it, extruded along the light. Tighter than the cascade's box. */
class CasterVolume {
  constructor() {
    this.planes = []; // inward: outline edges, then the far and near plane of the box
    this._pool = Array.from({ length: 8 }, () => new Plane());
    this._hull = [];
  }

  /** corners: the slice in light space; orientation: light space -> world; margin (m) around the slice. */
  fit(corners, orientation, box, margin = CASTER_MARGIN) {
    // Convex outline in the light's xy plane, counter-clockwise (monotone chain).
    const h = this._hull, turn = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    corners.sort((a, b) => a.x - b.x || a.y - b.y);
    h.length = 0;
    for (let i = 0; i < 8; i++) {
      while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], corners[i]) <= 0) h.pop();
      h.push(corners[i]);
    }
    for (let i = 6, lower = h.length; i >= 0; i--) {
      while (h.length > lower && turn(h[h.length - 2], h[h.length - 1], corners[i]) <= 0) h.pop();
      h.push(corners[i]);
    }
    this.planes.length = 0;
    for (let i = 0; i + 1 < h.length; i++) {
      const a = h[i], b = h[i + 1], x = a.y - b.y, y = b.x - a.x, l = Math.hypot(x, y);
      if (l < 1e-6) continue;
      const plane = this._pool[this.planes.length];
      plane.constant = -(a.x * x + a.y * y) / l + margin;
      plane.normal.set(x / l, y / l, 0).transformDirection(orientation);
      this.planes.push(plane);
    }
    this.planes.push(box.planes[4], box.planes[5]);
    return this;
  }
}

/** SunLightShadow with three cascades (two on phones); cascade data .w carries the texel size in metres. */
export class CascadedSunShadow extends SunLightShadow {
  constructor({ mobile = isMobileTier() } = {}) {
    super();
    const CASCADES = mobile ? MOBILE_CASCADES : 3;
    this.mobile = mobile;
    this.count = CASCADES;
    /** (cascade index, { planes } the casters must touch, view camera, texel size in m) => void: fill the caster lists of a cascade about to render. */
    this.casters = [];
    this._first = 0; // cascades redrawn by the next shadow pass: _draw of them from _first on
    this._draw = CASCADES;
    this._offset = 0; // first cascade of the shadow pass being drawn
    this._farPose = null; // how the far cascade was fitted
    this._near = mobile ? null : { ages: [0, 0], suns: [new Vector3(), new Vector3()], view: new Matrix4(), waits: 0, start: 0, far: 0, p0: 0, p5: 0 };
    this._refreshFar = true;
    this.camera.layers.mask = 0b11;
    while (this._cameras.length < CASCADES) {
      this._cameras.push(new OrthographicCamera());
      this._matrices.push(new Matrix4());
      this._frustums.push(new Frustum());
      this._cascadeData.push(new Vector4());
    }
    this._volumes = this._cameras.map(() => null); // CasterVolume of the cascades fitted to a view slice
    while (this._viewports.length < CASCADES) this._viewports.push(new Vector4());
    this._cascadeSplits = new Array(CASCADES + 1).fill(0);
    this._viewportCount = CASCADES;
    this._frameExtents.set(CASCADES, 1);
    this.lambda = 0.9;
    this.blend = 0.12; // fraction of a cascade that cross-fades into the next one
    this.fadeOut = 0.22; // fraction of the last cascade over which shadows fade out
    this.depthStart = 0; // view depth where the first cascade starts (> near for cameras high above the ground)
    this.range = 0; // configured shadow distance (m), the unit of the far reach; 0 = MOBILE_SHADOWS.far
    this.altitude = 0; // camera height above the ground under it
    this.high = false; // the camera is high above the ground: camera.far and depthStart follow the altitude
  }

  /** Redraw every kept cascade with the next pass (new objects, changed detail ...). */
  refreshFar() {
    this._refreshFar = true;
  }

  /** Horizontal radius around the camera's foot point within which visible ground can receive far shadows. */
  _reach(viewCamera) {
    const far = this.camera.far;
    if (!this.high) return far;
    const reach = Math.sqrt(Math.max(0, far * far - this.altitude * this.altitude));
    return Math.max(FAR_REFIT.minReach, Math.min(reach, footprint(viewCamera, this.altitude) * 1.15)); // 15 %: ground lower than the plane
  }

  /** Before each shadow pass: decide which cascades are drawn again (none: needsUpdate is cleared). */
  schedule(light, viewCamera) {
    if (!this.mobile) return this._takeTurns(light, viewCamera);
    nearShadow.stale = false; // drawn every time
    this._draw = this._farDue(light, viewCamera, true) ? 2 : 1;
  }

  /** Desktop: the cascades take turns; what the view needs now is drawn now. */
  _takeTurns(light, viewCamera) {
    const N = NEAR_REFIT, n = this._near, e = viewCamera.projectionMatrix.elements;
    const start = Math.max(viewCamera.near, this.depthStart), far = this.camera.far;
    const close = (a, b) => Math.abs(a - b) <= N.hold * b;
    const kept = this._isKept() && !this._refreshFar && n.p0 === e[0] && n.p5 === e[5] && close(start, n.start) && close(far, n.far);
    if (!kept) { n.start = start; n.far = far; n.p0 = e[0]; n.p5 = e[5]; }
    const still = n.view.equals(viewCamera.matrixWorld);
    n.view.copy(viewCamera.matrixWorld);
    let first = 3, end = 0;
    for (let i = 0; i < 2; i++) {
      const old = ++n.ages[i] >= N.every[i] >> (still ? 1 : 0) || (!i && nearShadow.stale);
      if (!kept || old || n.suns[i].angleTo(light.position) > N.sun || !this._holds(i, viewCamera)) {
        first = Math.min(first, i);
        end = i + 1;
      }
    }
    // The far cascade waits for a frame without a near one, unless it cannot.
    const due = this._farDue(light, viewCamera, !kept || end === 0 || n.waits >= N.patience);
    n.waits = due && !this._farFitted ? n.waits + 1 : 0;
    if (this._farFitted) {
      if (end) first = 0;
      first = Math.min(first, 2);
      end = 3;
    }
    if (!end) {
      this.needsUpdate = false;
      return;
    }
    this._first = first;
    this._draw = end - first;
    for (let i = first; i < Math.min(end, 2); i++) { if (!i) nearShadow.stale = false; n.ages[i] = 0; n.suns[i].copy(light.position); }
  }

  /** Does the atlas hold what was drawn into it? (It is new or resized otherwise.) */
  _isKept() {
    return !!this.map && this._farPose?.tiles === this.map && this.map.width === this.mapSize.x * this.count;
  }

  /** Is the view slice of a kept cascade still inside what it was fitted to, filter width included? */
  _holds(i, viewCamera) {
    const volume = this._volumes[i], box = this._frustums[i].planes, texel = this._cascadeData[i].w;
    if (!volume) return false;
    const near = viewCamera.near, from = i ? this._cascadeData[i].x : near, to = this._cascadeData[i].y;
    for (let k = 0; k < 8; k++) {
      _world.set(k & 1 ? 1 : -1, k & 2 ? 1 : -1, -1).applyMatrix4(viewCamera.projectionMatrixInverse);
      if (viewCamera.isPerspectiveCamera) _world.multiplyScalar((k & 4 ? to : from) / near);
      else _world.z = -(k & 4 ? to : from);
      _world.applyMatrix4(viewCamera.matrixWorld);
      for (const p of volume.planes) if (p.distanceToPoint(_world) < CASTER_MARGIN) return false;
      for (let q = 0; q < 4; q++) if (box[q].distanceToPoint(_world) < 4 * texel) return false;
    }
    return true;
  }

  /** Must the far cascade be drawn again? With `fit` it is fitted for it (_farFitted). */
  _farDue(light, viewCamera, fit) {
    this._farFitted = false;
    const F = FAR_REFIT, e = viewCamera.matrixWorld.elements;
    const x = e[12], y = e[13] - this.altitude, z = e[14];
    const p = this._farPose || (this._farPose = { x: 0, y: 0, z: 0, eyeX: 0, eyeZ: 0, reach: 0, base: 0, calm: 0, peak: 0, sun: new Vector3(), lastSun: new Vector3(), rest: 0, tiles: null });
    const base = this.range || MOBILE_SHADOWS.far;
    const need = this._reach(viewCamera);
    const step = (r) => base * F.step ** Math.ceil(Math.log(r / base) / Math.log(F.step) - 1e-6);

    // The reach: grows at once, shrinks when a smaller one has been enough for a while.
    let reach = p.reach;
    if (p.base !== base || need > reach * (1 + 1e-6)) reach = step(need);
    else if (step(need) < reach * 0.99) {
      p.peak = p.calm++ ? Math.max(p.peak, need) : need;
      if (p.calm >= F.shrinkAfter) reach = step(p.peak);
    } else p.calm = 0;

    const drifted = Math.hypot(x - p.x, z - p.z) > F.drift * p.reach;
    p.rest = p.lastSun.equals(light.position) ? p.rest + 1 : 0;
    p.lastSun.copy(light.position);
    const turned = p.sun.angleTo(light.position) > (p.rest >= F.settle ? F.sunRest : F.sun);
    if (this._isKept() && !this._refreshFar && reach === p.reach && !drifted && Math.abs(y - p.y) <= F.climb * reach && !turned) return false;
    if (!fit) return true;
    this._farFitted = true;
    this._refreshFar = false;
    const dx = x - p.eyeX, dz = z - p.eyeZ, moved = Math.hypot(dx, dz);
    const lead = drifted && p.reach && moved ? (F.lead * reach) / moved : 0;
    p.x = x + dx * lead; p.y = y; p.z = z + dz * lead;
    p.eyeX = x; p.eyeZ = z;
    p.reach = reach; p.base = base; p.calm = 0;
    p.sun.copy(light.position);
    return true;
  }

  getViewportCount() {
    return this._draw;
  }

  // During a shadow pass (needsUpdate) three numbers the cascades it draws from 0 on.
  _cascade(face) {
    return this.needsUpdate ? face + this._offset : face;
  }

  getFrustum(face = 0) {
    return this._frustums[this._cascade(face)];
  }

  getViewport(face = 0) {
    return this._viewports[this._cascade(face)];
  }

  getCamera(face = 0) {
    const cascade = this._cascade(face);
    // three reads this mask per object while it renders the cascade: layer 0 plus the cascade's own casters.
    this.camera.layers.mask = 1 | (2 << cascade);
    return this._cameras[cascade];
  }

  _keepUndrawn() {
    // The atlas is cleared through the target's scissor: cascades that are not redrawn keep their depth.
    if (!this.map) return;
    this.map.scissorTest = true;
    this.map.scissor.set(this.mapSize.x * this._first, 0, this.mapSize.x * this._draw, this.mapSize.y);
    if (this._farPose) this._farPose.tiles = this.map;
  }

  _fillCasters(first, end, viewCamera) {
    for (const fill of this.casters) for (let i = first; i < end; i++) fill(i, this._volumes[i] ?? this._frustums[i], viewCamera, this._cascadeData[i].w);
  }

  updateMatrices(light, viewCamera) {
    if (viewCamera === undefined) return;
    // Without schedule() (a light used on its own) every cascade is drawn.
    if (!this.mobile && !this._farPose) { this._refreshFar = true; this._takeTurns(light, viewCamera); }
    const CASCADES = this.count, first = this._first, end = first + this._draw;
    this._keepUndrawn();
    this._fit(light, viewCamera, CASCADES, first, end);
    this._fillCasters(first, end, viewCamera);
    // Until the next schedule(): the light uniforms see every cascade, and so does a pass nobody scheduled.
    this._offset = first;
    this._first = 0;
    this._draw = CASCADES;
  }

  _fit(light, viewCamera, CASCADES, first, end) {
    const pad = Math.ceil(Math.max(this.radius, 3)) + 1;
    const insetX = Math.min(0.25, pad / this.mapSize.x), insetY = Math.min(0.25, pad / this.mapSize.y);
    for (let i = 0; i < CASCADES; i++) this._viewports[i].set(i + insetX, insetY, 1 - 2 * insetX, 1 - 2 * insetY);
    const resX = this.mapSize.x * (1 - 2 * insetX), resY = this.mapSize.y * (1 - 2 * insetY);
    const res = Math.min(resX, resY);

    const camera = this.camera;
    const camNear = viewCamera.near;
    const held = this._near; // desktop: the split depths the near cascades are kept with
    const camFar = Math.max(camNear + 1e-6, Math.min(held ? held.far : camera.far, viewCamera.far));
    const start = Math.min(held ? held.start : Math.max(camNear, this.depthStart), camFar * 0.9);
    // Phones: the near cascade never ends before it starts, however far from the camera the ground is.
    const split = Math.max(Math.min(Math.max(MOBILE_SHADOWS.near, start * 1.35), camFar * 0.6), start * 1.05);
    const splits = this.mobile ? [start, split, camFar] : cascadeSplits(start, camFar, CASCADES, this.lambda);
    if (!this.mobile && start < NEAR_END * 0.5) splits[1] = Math.min(splits[1], NEAR_END);
    this._cascadeSplits = splits;

    _lightDir.setFromMatrixPosition(light.matrixWorld).negate().normalize();
    _up.set(0, 1, 0);
    if (Math.abs(_up.dot(_lightDir)) > 0.99) _up.set(0, 0, 1);
    _lightOrientation.lookAt(_center.set(0, 0, 0), _lightDir, _up);
    _viewToLight.copy(_lightOrientation).transpose().multiply(viewCamera.matrixWorld);

    const invProj = viewCamera.projectionMatrixInverse;
    let maxZ = -Infinity;
    for (let i = 0; i < 4; i++) {
      const x = i === 0 || i === 1 ? 1 : -1, y = i === 0 || i === 3 ? 1 : -1;
      const n = _near[i].set(x, y, -1).applyMatrix4(invProj);
      const f = _far[i];
      if (viewCamera.isPerspectiveCamera) f.copy(n).multiplyScalar(camFar / camNear);
      else f.set(n.x, n.y, -camFar);
      n.applyMatrix4(_viewToLight);
      f.applyMatrix4(_viewToLight);
      maxZ = Math.max(maxZ, n.z, f.z);
    }
    // Casters up to one shadow range towards the sun still cast into the view (mountains behind you).
    maxZ += camFar;
    const shadowNear = camera.near;

    for (let i = 0; i < CASCADES; i++) {
      if (i === CASCADES - 1) {
        this._fitFar(i, splits, camFar, end > i, resX, resY);
        break;
      }
      if (i < first || i >= end) continue; // kept as it was drawn
      const cNear = i === 0 ? splits[0] : this._cascadeData[i - 1].z;
      const cFar = splits[i + 1];
      const fadeStart = cFar - this.blend * (cFar - splits[i]);
      const a0 = (cNear - camNear) / (camFar - camNear), a1 = (cFar - camNear) / (camFar - camNear);
      _foot.set(0, 0, 0);
      _center.set(0, 0, 0);
      for (let j = 0; j < 4; j++) {
        _foot.add(_corners[j * 2].lerpVectors(_near[j], _far[j], a0));
        _center.add(_corners[j * 2 + 1].lerpVectors(_near[j], _far[j], a1));
      }
      // Smallest ball around the slice: its centre lies on the axis, as far from the near corners as from the far ones.
      _foot.multiplyScalar(0.25);
      _center.multiplyScalar(0.25);
      const long = _foot.distanceToSquared(_center);
      _center.lerpVectors(_foot, _center, Math.min(1, Math.max(0, 0.5 + (_corners[1].distanceToSquared(_center) - _corners[0].distanceToSquared(_foot)) / (2 * long))));
      let r2 = 0, minZ = Infinity;
      for (let j = 0; j < 8; j++) {
        r2 = Math.max(r2, _corners[j].distanceToSquared(_center));
        minZ = Math.min(minZ, _corners[j].z);
      }
      // Bounding sphere -> rotation-stable extent; snap the centre to whole texels (no swimming).
      let radius = Math.sqrt(r2);
      // Round the radius up a little so it does not jitter with tiny FOV / aspect changes.
      const room = this.mobile ? 0 : radius * NEAR_REFIT.room; // for the frames it is kept
      radius = Math.ceil((radius + room) / (1 - 1 / res) * 4) / 4;
      minZ -= room;
      const texel = (2 * radius) / res;
      // The first cascade also serves ground that rises above depthStart: keep the whole sphere in depth.
      if (i === 0 && start > camNear) minZ = Math.min(minZ, _center.z - radius);
      _center.x = Math.round(_center.x / ((2 * radius) / resX)) * ((2 * radius) / resX);
      _center.y = Math.round(_center.y / ((2 * radius) / resY)) * ((2 * radius) / resY);
      this._cascadeData[i].set(i === 0 ? -1e10 : cNear, cFar, fadeStart, texel);
      // Everything in front of the first cascade reads it too.
      if (i === 0) for (let j = 0; j < 4; j++) _corners[j * 2].copy(_near[j]);

      _center.z = maxZ + shadowNear;
      _center.applyMatrix4(_lightOrientation);
      const cam = this._cameras[i];
      cam.position.copy(_center);
      cam.quaternion.setFromRotationMatrix(_lightOrientation);
      cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
      cam.near = shadowNear;
      cam.far = maxZ - minZ + 2 * shadowNear;
      cam.coordinateSystem = camera.coordinateSystem;
      cam._reversedDepth = camera.reversedDepth;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      this._updateMatrix(cam, this._matrices[i], this._frustums[i], this._viewports[i]);
      (this._volumes[i] ||= new CasterVolume()).fit(_corners, _lightOrientation, this._frustums[i], CASTER_MARGIN + room);
    }
  }

  /**
   * Far cascade: the box around the disc of ground schedule() chose. The view depths it serves
   * follow the camera every frame; the box and its texel size only when it is redrawn.
   */
  _fitFar(i, splits, camFar, redraw, resX, resY) {
    const data = this._cascadeData[i], p = this._farPose;
    const radius = Math.ceil((p ? p.reach : camFar) * FAR_REFIT.radius);
    data.set(this._cascadeData[i - 1].z, camFar, camFar - this.fadeOut * (camFar - splits[i]), (2 * radius) / Math.min(resX, resY));
    if (!redraw) return;
    _center.set(p ? p.x : 0, p ? p.y : 0, p ? p.z : 0).applyMatrix4(_viewToLight.copy(_lightOrientation).transpose());
    const sx = (2 * radius) / resX, sy = (2 * radius) / resY, z = _center.z;
    _center.x = Math.round(_center.x / sx) * sx;
    _center.y = Math.round(_center.y / sy) * sy;
    // Casters up to one box towards the sun still cast into it (mountains behind you).
    const top = z + 2 * radius;
    _center.z = top;
    _center.applyMatrix4(_lightOrientation);
    const cam = this._cameras[i];
    cam.position.copy(_center);
    cam.quaternion.setFromRotationMatrix(_lightOrientation);
    cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
    cam.near = 0;
    cam.far = 3.6 * radius;
    cam.coordinateSystem = this.camera.coordinateSystem;
    cam._reversedDepth = this.camera.reversedDepth;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this._updateMatrix(cam, this._matrices[i], this._frustums[i], this._viewports[i]);
  }
}

/**
 * The key light (sun by day, moon by night) with cascaded shadows.
 *   far      shadow distance from the camera in metres (>= 500 for full maps)
 *   mapSize  texels per cascade (the atlas is 3 x mapSize wide; phones: 2 x at most 1536)
 */
export function createSun({ far = 600, mapSize = 2048, castShadow = true } = {}) {
  const sun = new SunLight(0xffffff, 0);
  sun.name = 'sun';
  sun.shadow.dispose();
  const mobile = isMobileTier();
  const size = mobile ? Math.min(mapSize, MOBILE_SHADOWS.mapSize) : mapSize;
  sun.shadow = new CascadedSunShadow({ mobile });
  sun.shadow.mapSize.set(size, size);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = sun.shadow.range = mobile ? Math.min(far, MOBILE_SHADOWS.far) : far;
  // Biases are applied in the lighting shader in texel units per cascade (shadowUniforms).
  sun.shadow.bias = 0;
  sun.shadow.normalBias = 0;
  sun.shadow.radius = 1;
  sun.castShadow = castShadow;
  return sun;
}

/** Renderer settings the lighting model expects. Call once after creating the WebGLRenderer. */
export function configureRenderer(renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  return renderer;
}
