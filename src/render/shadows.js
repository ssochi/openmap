// Cascaded sun shadows, built on three's native SunLight (WebGLRenderer renders one atlas with
// a viewport per cascade and culls each cascade separately). We use THREE cascades instead of
// the stock two, with our own split scheme, texel snapping and per-cascade texel sizes that the
// lighting shader (lighting.js: olSunShadow) uses for bias and softness.
//
//   cascade 0  ~0 .. 28 m    crisp contact shadows (grass, flowers, trunks)
//   cascade 1  ~28 .. 105 m  trees and rocks around the player
//   cascade 2  ~105 .. far   tree and mountain shadows out to `far` (default 600 m), faded out at the end
import { Matrix4, OrthographicCamera, PCFShadowMap, Vector3, Vector4, Frustum } from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';

export const CASCADES = 3;

/** Shadow settings read by every lit material (see lighting.js). */
export const shadowUniforms = {
  // x: normal offset (texels), y: offset towards the light (texels), z: penumbra (m), w: cascade blend (0..1 of cascade depth)
  uOmShadowBias: { value: new Vector4(1.6, 1.4, 0.07, 0.12) },
};

const _lightOrientation = new Matrix4();
const _viewToLight = new Matrix4();
const _lightDir = new Vector3();
const _up = new Vector3();
const _center = new Vector3();
const _near = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
const _far = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
const _corners = Array.from({ length: 8 }, () => new Vector3());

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

/** SunLightShadow with three cascades; cascade data .w carries the texel size in metres. */
export class CascadedSunShadow extends SunLightShadow {
  constructor() {
    super();
    while (this._cameras.length < CASCADES) {
      this._cameras.push(new OrthographicCamera());
      this._matrices.push(new Matrix4());
      this._frustums.push(new Frustum());
      this._cascadeData.push(new Vector4());
    }
    while (this._viewports.length < CASCADES) this._viewports.push(new Vector4());
    this._cascadeSplits = new Array(CASCADES + 1).fill(0);
    this._viewportCount = CASCADES;
    this._frameExtents.set(CASCADES, 1);
    this.lambda = 0.9;
    this.blend = 0.12; // fraction of a cascade that cross-fades into the next one
    this.fadeOut = 0.22; // fraction of the last cascade over which shadows fade out
    this.depthStart = 0; // view depth where the first cascade starts (> near for cameras high above the ground)
  }

  updateMatrices(light, viewCamera) {
    if (viewCamera === undefined) return;
    const pad = Math.ceil(Math.max(this.radius, 3)) + 1;
    const insetX = Math.min(0.25, pad / this.mapSize.x), insetY = Math.min(0.25, pad / this.mapSize.y);
    for (let i = 0; i < CASCADES; i++) this._viewports[i].set(i + insetX, insetY, 1 - 2 * insetX, 1 - 2 * insetY);
    const resX = this.mapSize.x * (1 - 2 * insetX), resY = this.mapSize.y * (1 - 2 * insetY);
    const res = Math.min(resX, resY);

    const camera = this.camera;
    const camNear = viewCamera.near;
    const camFar = Math.max(camNear + 1e-6, Math.min(camera.far, viewCamera.far));
    const start = Math.min(Math.max(camNear, this.depthStart), camFar * 0.9);
    const splits = cascadeSplits(start, camFar, CASCADES, this.lambda);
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
      const last = i === CASCADES - 1;
      const cNear = i === 0 ? splits[0] : this._cascadeData[i - 1].z;
      const cFar = splits[i + 1];
      const fadeStart = cFar - (last ? this.fadeOut : this.blend) * (cFar - splits[i]);
      const a0 = (cNear - camNear) / (camFar - camNear), a1 = (cFar - camNear) / (camFar - camNear);
      _center.set(0, 0, 0);
      for (let j = 0; j < 4; j++) {
        _corners[j * 2].lerpVectors(_near[j], _far[j], a0);
        _corners[j * 2 + 1].lerpVectors(_near[j], _far[j], a1);
        _center.add(_corners[j * 2]).add(_corners[j * 2 + 1]);
      }
      _center.multiplyScalar(1 / 8);
      let r2 = 0, minZ = Infinity;
      for (let j = 0; j < 8; j++) {
        r2 = Math.max(r2, _corners[j].distanceToSquared(_center));
        minZ = Math.min(minZ, _corners[j].z);
      }
      // Bounding sphere -> rotation-stable extent; snap the centre to whole texels (no swimming).
      let radius = Math.sqrt(r2);
      // Round the radius up a little so it does not jitter with tiny FOV / aspect changes.
      radius = Math.ceil(radius / (1 - 1 / res) * 4) / 4;
      const texel = (2 * radius) / res;
      _center.x = Math.round(_center.x / ((2 * radius) / resX)) * ((2 * radius) / resX);
      _center.y = Math.round(_center.y / ((2 * radius) / resY)) * ((2 * radius) / resY);
      this._cascadeData[i].set(i === 0 ? -1e10 : cNear, cFar, fadeStart, texel);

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
    }
  }
}

/**
 * The key light (sun by day, moon by night) with cascaded shadows.
 *   far      shadow distance from the camera in metres (>= 500 for full maps)
 *   mapSize  texels per cascade (the atlas is 3 x mapSize wide)
 */
export function createSun({ far = 600, mapSize = 2048, castShadow = true } = {}) {
  const sun = new SunLight(0xffffff, 0);
  sun.name = 'sun';
  sun.shadow.dispose();
  sun.shadow = new CascadedSunShadow();
  sun.shadow.mapSize.set(mapSize, mapSize);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = far;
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
