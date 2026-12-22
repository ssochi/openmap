// The lamps that light up when the hall is won: rings on both silos and a string of bulbs between them. One draw; each
// lamp has its moment, the shader only knows the time since the switch.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three';
import { HALL } from '../data/places.js';
import { RENDER_ORDER } from '../../render/order.js';

const RINGS = 5, AROUND = 14, STRING = 22, STEP = 0.55; // STEP: seconds between two rings

export class SiloLights {
  constructor(scene, ground) {
    const at = [], when = [];
    const y0 = ground.heightAt(HALL.x, HALL.z);
    for (const [x, z, r, h] of HALL.silos) for (let j = 0; j < RINGS; j++) for (let i = 0; i < AROUND; i++) {
      const a = ((i + (j % 2) / 2) / AROUND) * Math.PI * 2;
      at.push(x + Math.sin(a) * (r + 0.16), y0 + h * (0.12 + 0.19 * j), z + Math.cos(a) * (r + 0.16)); when.push(j * STEP + i * 0.02);
    }
    const [[ax, az, r, h], [bx, bz]] = HALL.silos;
    for (let i = 0; i <= STRING; i++) { const t = i / STRING; at.push(ax + (bx - ax) * t, y0 + h * 0.92 - Math.sin(t * Math.PI) * 2.4, az + (bz - az) * t + r * 0.7); when.push(RINGS * STEP + t * 0.9); }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
    g.setAttribute('aWhen', new BufferAttribute(new Float32Array(when), 1));
    this.material = new ShaderMaterial({
      name: 'silo-lights', transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uT: { value: -1 }, uK: { value: 1 } },
      vertexShader: `attribute float aWhen; uniform float uT, uK; varying float vK;
void main() {
  float t = uT - aWhen, on = clamp(t * 5.0, 0.0, 1.0);
  vK = on * (1.0 + 1.6 * exp(-max(t, 0.0) * 3.0)) * uK;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(projectionMatrix[1][1] * 620.0 / gl_Position.w, 3.0, 90.0) * on;
}`,
      fragmentShader: `varying float vK;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0, core = smoothstep(0.34, 0.16, d), halo = pow(max(0.0, 1.0 - d), 2.6);
  gl_FragColor = vec4((vec3(1.0, 0.86, 0.5) * core * 1.5 + vec3(1.0, 0.56, 0.18) * halo * 0.55) * vK, 1.0);
}`,
    });
    this.object = new Points(g, this.material);
    this.object.frustumCulled = false;
    this.object.renderOrder = RENDER_ORDER.particles;
    this.object.visible = false;
    scene?.add(this.object);
    this.t = -1;
  }

  /** Switches them on one after another, all at once (`now`), or off. */
  set(on, now = false) { this.t = !on ? -1 : now ? 99 : 0; }

  /** dark: 0 by day .. 1 at night. */
  update(dt, dark) {
    const on = this.t >= 0 && dark > 0.02;
    this.object.visible = on;
    if (this.t >= 0) this.t += dt;
    if (!on) return;
    this.material.uniforms.uT.value = this.t;
    this.material.uniforms.uK.value = dark;
  }
}
