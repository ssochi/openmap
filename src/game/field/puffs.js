// Little clouds under running feet and drops of water: one pool, one draw call, no texture.
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Points, ShaderMaterial, Vector2 } from 'three';
import { rng } from '../../modeler/math.js';
import { RENDER_ORDER } from '../../render/order.js';
import { SCENE_GLSL, sceneUniforms } from '../../render/scene.js';

const COUNT = 110;
const EARTH = new Color('#d9c9a0'), GRASS = new Color('#cfd99a'), STONE = new Color('#e2dccb'), WATER = new Color('#e6f6f6'), SMOKE = new Color('#d8dbdc'), GOLD = new Color('#ffd873').multiplyScalar(1.5);
const _size = new Vector2();

export class Puffs {
  constructor(scene) {
    this.r = rng('puffs');
    this.at = 0;
    this.alive = 0;
    this.pos = new Float32Array(COUNT * 3); // where
    this.vel = new Float32Array(COUNT * 4); // speed, fall
    this.age = new Float32Array(COUNT * 2).fill(9); // age, life
    this.look = new Float32Array(COUNT * 2); // size (m), opacity
    this.tint = new Float32Array(COUNT * 3);
    this.soft = new Float32Array(COUNT); // 0 a crisp little cloud, 1 a haze without an edge
    this.base = new Float32Array(COUNT);
    const g = new BufferGeometry(), attr = (name, array, n) => { const a = new BufferAttribute(array, n); a.setUsage(DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.attrs = [attr('position', this.pos, 3), attr('aLook', this.look, 2), attr('aTint', this.tint, 3), attr('aSoft', this.soft, 1)];
    this.uniforms = { ...sceneUniforms, uPixels: { value: 600 } };
    this.object = new Points(g, new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.uniforms,
      vertexShader: `${SCENE_GLSL}
uniform float uPixels;
attribute vec2 aLook;
attribute vec3 aTint;
attribute float aSoft;
varying vec4 vTint;
varying float vEdge;
void main() {
  vec4 mv = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vEdge = 0.72 * (1.0 - aSoft);
  gl_PointSize = aLook.y > 0.0 ? min(aLook.x * uPixels / max(-mv.z, 0.1), 160.0) : 0.0;
  vTint = vec4(aTint * (uAmbientSky * 0.42 + uSunColor * max(uSunDir.y, 0.0) * 0.3), aLook.y * smoothstep(1.0, 3.4, -mv.z)); // nothing on the glass of the lens
}`,
      fragmentShader: `varying vec4 vTint;
varying float vEdge;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  float a = vTint.a * smoothstep(1.0, vEdge, r);
  if (a < 0.01) discard;
  gl_FragColor = vec4(vTint.rgb * (1.06 - 0.22 * gl_PointCoord.y), a);
  #include <colorspace_fragment>
}`,
    }));
    this.object.name = 'puffs';
    this.object.frustumCulled = false;
    this.object.renderOrder = RENDER_ORDER.particles;
    this.object.visible = false;
    this.object.onBeforeRender = (renderer, s, camera) => {
      const h = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(_size).y;
      this.uniforms.uPixels.value = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
      this.object.material.uniformsNeedUpdate = true;
    };
    scene.add(this.object);
  }

  one(x, y, z, vx, vy, vz, fall, size, life, color, alpha, soft = 0) {
    const i = this.at = (this.at + 1) % COUNT;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 4] = vx; this.vel[i * 4 + 1] = vy; this.vel[i * 4 + 2] = vz; this.vel[i * 4 + 3] = fall;
    this.age[i * 2] = 0; this.age[i * 2 + 1] = life;
    this.look[i * 2] = this.base[i] = size; this.look[i * 2 + 1] = alpha; this.soft[i] = soft;
    color.toArray(this.tint, i * 3);
    this.alive = Math.max(this.alive, life);
  }

  dust(x, y, z, n, kind = 'grass') {
    const { r } = this, color = kind === 'grass' ? GRASS : kind === 'stone' ? STONE : EARTH;
    for (let i = 0; i < n; i++) this.one(x + r.range(-0.1, 0.1), y + 0.06, z + r.range(-0.1, 0.1), r.range(-0.4, 0.4), r.range(0.3, 0.7), r.range(-0.4, 0.4), 0.8, r.range(0.14, 0.24), r.range(0.35, 0.55), color, 0.5);
  }

  /** Behind a wheel: k = how much of it. */
  tyre(x, y, z, vx, vz, k, kind) {
    const { r } = this, color = kind === 'grass' ? GRASS : kind === 'stone' ? STONE : EARTH;
    this.one(x + r.range(-0.12, 0.12), y + (kind === 'grass' ? 0.3 : 0.08), z + r.range(-0.12, 0.12), vx + r.range(-0.5, 0.5), r.range(0.5, 1) * k, vz + r.range(-0.5, 0.5), 0.5, r.range(0.34, 0.56) * k, r.range(0.5, 0.8), color, kind === 'stone' ? 0.24 : 0.42, 1);
  }

  /** Out of an exhaust. */
  smoke(x, y, z, vx, vz, works) { const { r } = this; this.one(x, y, z, vx + r.range(-0.1, 0.1), r.range(0.15, 0.35), vz + r.range(-0.1, 0.1), -0.25, works ? r.range(0.2, 0.3) : 0.15, r.range(0.4, 0.6), SMOKE, works ? 0.5 : 0.35, 1); }

  splash(x, y, z, n) {
    const { r } = this;
    for (let i = 0; i < n; i++) {
      const a = r.range(0, 6.283), v = r.range(0.5, 1.5);
      this.one(x, y + 0.03, z, Math.sin(a) * v, r.range(1.2, 2.5), Math.cos(a) * v, 9, r.range(0.05, 0.11), r.range(0.3, 0.5), WATER, 0.85);
    }
  }

  land(x, y, z, depth = 0) {
    if (depth > 0.06) return this.splash(x, y + depth, z, 12);
    const { r } = this;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.283 + r();
      this.one(x + Math.sin(a) * 0.2, y + 0.07, z + Math.cos(a) * 0.2, Math.sin(a) * 1.5, 0.35, Math.cos(a) * 1.5, 0.5, r.range(0.16, 0.26), 0.45, EARTH, 0.5);
    }
  }

  /** Somebody appears or vanishes; soft 1: a haze. */
  pop(x, y, z, size = 0.5, soft = 0) {
    const { r } = this;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.283 + r();
      this.one(x + Math.sin(a) * size * 0.4, y + size * r.range(0.2, 1), z + Math.cos(a) * size * 0.4, Math.sin(a) * 1.1, r.range(0.2, 0.9), Math.cos(a) * 1.1, 0.4, size * r.range(0.4, 0.7), r.range(0.35, 0.55), STONE, 0.65, soft);
    }
  }

  /** One grain of the trail behind something that flies. */
  grain(x, y, z) { const { r } = this; this.one(x, y, z, r.range(-0.12, 0.12), r.range(-0.05, 0.1), r.range(-0.12, 0.12), 0.1, r.range(0.14, 0.2), r.range(1.6, 2.1), GOLD, 0.95); }

  update(dt) {
    this.alive -= dt;
    const on = this.object.visible = this.alive > -0.1;
    if (!on) return;
    const { pos, vel, age, look, base } = this, drag = Math.exp(-dt * 2.6);
    for (let i = 0; i < COUNT; i++) {
      const life = age[i * 2 + 1], t = (age[i * 2] += dt) / life;
      if (t >= 1) { look[i * 2 + 1] = 0; continue; }
      const water = vel[i * 4 + 3] > 5;
      vel[i * 4] *= drag; vel[i * 4 + 2] *= drag; vel[i * 4 + 1] -= vel[i * 4 + 3] * dt;
      for (let k = 0; k < 3; k++) pos[i * 3 + k] += vel[i * 4 + k] * dt;
      if (!water) look[i * 2] = base[i] * (0.6 + 1.1 * t);
      look[i * 2 + 1] *= t > 0.4 ? Math.exp(-dt * (water ? 3 : 7)) : 1;
    }
    for (const a of this.attrs) a.needsUpdate = true;
  }
}
