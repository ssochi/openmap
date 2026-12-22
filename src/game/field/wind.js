// The air one rides through: a few soft streaks and petals that stand in it while the rider passes. One draw call, no
// texture; nothing at all below a brisk pace or where the player wants things calm.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial } from 'three';
import { rng } from '../../modeler/math.js';
import { RENDER_ORDER } from '../../render/order.js';
import { SCENE_GLSL, sceneUniforms } from '../../render/scene.js';

const COUNT = 26, PETALS = 12; // the first PETALS of them
const TINTS = ['#ffe3e6', '#fff4d8', '#dfeab8', '#ffd9a8'].map((c) => new Color(c));
const AIR = new Color('#fffdf4');
const { sin, cos, min, max } = Math;

export class Wind {
  constructor(scene) {
    this.r = rng('wind');
    this.list = Array.from({ length: COUNT }, () => ({ t: 9, life: 1, x: 0, y: 0, z: 0, long: 0, wide: 0, spin: 0, phase: 0, a: 0 }));
    this.pos = new Float32Array(COUNT * 12); this.uv = new Float32Array(COUNT * 12); this.tint = new Float32Array(COUNT * 16);
    const index = [];
    for (let i = 0; i < COUNT; i++) { const a = i * 4; index.push(a, a + 1, a + 2, a, a + 2, a + 3); this.uv.set([-1, -1, i < PETALS ? 1 : 0, 1, -1, i < PETALS ? 1 : 0, 1, 1, i < PETALS ? 1 : 0, -1, 1, i < PETALS ? 1 : 0], i * 12); }
    const g = new BufferGeometry(), attr = (n, d, k) => { const a = new BufferAttribute(d, k); a.setUsage(DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.attrs = [attr('position', this.pos, 3), attr('aTint', this.tint, 4)];
    g.setAttribute('aAt', new BufferAttribute(this.uv, 3));
    g.setIndex(index);
    this.object = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, uniforms: { ...sceneUniforms },
      vertexShader: `${SCENE_GLSL}
attribute vec3 aAt;
attribute vec4 aTint;
varying vec3 vAt;
varying vec4 vTint;
void main() {
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  vAt = aAt;
  vTint = vec4(aTint.rgb * (uAmbientSky * 0.45 + uSunColor * max(uSunDir.y, 0.0) * 0.32), aTint.a);
}`,
      fragmentShader: `varying vec3 vAt;
varying vec4 vTint;
void main() {
  float a = vAt.z > 0.5 ? smoothstep(1.0, 0.8, length(vec2(vAt.x, vAt.y * (1.25 + 0.4 * vAt.x)))) : (1.0 - vAt.y * vAt.y) * (1.0 - vAt.x * vAt.x);
  a *= vTint.a;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vTint.rgb, a);
  #include <colorspace_fragment>
}`,
    }));
    this.object.name = 'wind';
    this.object.frustumCulled = false;
    this.object.renderOrder = RENDER_ORDER.particles;
    this.object.visible = false;
    this.wait = 0;
    this.next = [0, PETALS];
    scene.add(this.object);
  }

  /** k: 0..1 how much of it; (x, y, z), yaw, speed: the rider. */
  update(dt, camera, k, x, y, z, yaw, speed) {
    const { r, list, pos, tint } = this, s = sin(yaw), c = cos(yaw);
    if (k > 0.02 && (this.wait -= dt * (3 + 30 * k)) <= 0) {
      this.wait = 1;
      const petal = r.chance(0.42), slot = petal ? 0 : 1, i = this.next[slot];
      this.next[slot] = petal ? (i + 1) % PETALS : PETALS + ((i + 1 - PETALS) % (COUNT - PETALS));
      const o = list[i], far = r.range(0.35, 0.8) * speed + 3, side = r.range(1.4, 3.6) * (r.chance(0.5) ? 1 : -1);
      o.x = x + s * far + c * side; o.z = z + c * far - s * side; o.y = y + r.range(0.5, petal ? 2.6 : 3.4);
      o.t = 0; o.life = petal ? 1.5 : 0.55; o.long = petal ? 0.045 : r.range(1.1, 2.4); o.wide = petal ? 0.036 : 0.026;
      o.spin = r.range(3, 8); o.phase = r.range(0, 6); o.a = petal ? 0.95 : 0.5 + 0.4 * k; o.s = s; o.c = c;
      const q = petal ? r.pick(TINTS) : AIR;
      for (let n = 0; n < 4; n++) q.toArray(tint, (i * 4 + n) * 4);
    }
    let any = false;
    const e = camera.matrixWorld.elements;
    for (let i = 0; i < COUNT; i++) {
      const o = list[i], petal = i < PETALS;
      o.t += dt;
      const f = o.t / o.life, a = f >= 1 ? 0 : o.a * min(1, f * 5) * min(1, (1 - f) * 3);
      for (let n = 0; n < 4; n++) tint[(i * 4 + n) * 4 + 3] = a;
      if (!a) continue;
      any = true;
      let ux, uy, uz, vx, vy, vz;
      if (petal) { // tumbles down slowly
        o.y -= dt * 0.35; o.x += sin(o.t * 2.3 + o.phase) * dt * 0.5; o.z += cos(o.t * 1.9 + o.phase) * dt * 0.5;
        const p = o.phase + o.t * o.spin; ux = cos(p); uy = sin(p) * 0.7; uz = sin(p * 0.7); vx = -sin(p) * 0.6; vy = cos(p * 1.3); vz = cos(p * 0.8);
      } else { // along the way he goes, as wide as it needs to be seen
        ux = o.s; uy = 0; uz = o.c;
        const dx = e[12] - o.x, dy = e[13] - o.y, dz = e[14] - o.z;
        vx = uy * dz - uz * dy; vy = uz * dx - ux * dz; vz = ux * dy - uy * dx;
        const l = Math.hypot(vx, vy, vz) || 1, w = max(1, Math.hypot(dx, dy, dz) * 0.22) / l; vx *= w; vy *= w; vz *= w;
      }
      const L = o.long, W = o.wide;
      for (let n = 0; n < 4; n++) {
        const p = n === 1 || n === 2 ? L : -L, q = n > 1 ? W : -W, b = (i * 4 + n) * 3;
        pos[b] = o.x + ux * p + vx * q; pos[b + 1] = o.y + uy * p + vy * q; pos[b + 2] = o.z + uz * p + vz * q;
      }
    }
    this.object.visible = any;
    if (any) for (const a of this.attrs) a.needsUpdate = true;
  }
}
