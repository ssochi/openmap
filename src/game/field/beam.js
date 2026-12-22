// The light of the lamp on the road at night: a fan that lies on the ground before the wheels and multiplies what is
// already drawn there, so asphalt stays asphalt and grass stays green. One draw call, none by day, no light in three.js
// (that would compile every material anew).
import { AddEquation, BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, DstColorFactor, DynamicDrawUsage, Mesh, OneFactor, ShaderMaterial } from 'three';
import { RENDER_ORDER } from '../../render/order.js';

const ACROSS = 7, ALONG = 10; // points
const NEAR = 0.9, FAR = 15; // m before the middle of the vehicle
const { sin, cos } = Math;

export class Beam {
  constructor(scene) {
    const n = ACROSS * ALONG, at = new Float32Array(n * 2), index = [];
    this.pos = new Float32Array(n * 3);
    for (let j = 0; j < ALONG; j++) for (let i = 0; i < ACROSS; i++) {
      const o = j * ACROSS + i;
      at[o * 2] = (i / (ACROSS - 1)) * 2 - 1; at[o * 2 + 1] = j / (ALONG - 1);
      if (i < ACROSS - 1 && j < ALONG - 1) index.push(o, o + 1, o + ACROSS, o + 1, o + ACROSS + 1, o + ACROSS);
    }
    this.at = at;
    const g = new BufferGeometry(), p = this.attr = new BufferAttribute(this.pos, 3);
    p.setUsage(DynamicDrawUsage);
    g.setAttribute('position', p); g.setAttribute('aAt', new BufferAttribute(at, 2)); g.setIndex(index);
    this.k = { value: 0 };
    this.object = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: DstColorFactor, blendDst: OneFactor, uniforms: { uK: this.k },
      vertexShader: `attribute vec2 aAt;
varying vec2 vAt;
void main() { vAt = aAt; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uK;
varying vec2 vAt;
void main() {
  float side = smoothstep(1.0, 0.15, abs(vAt.x)), way = smoothstep(0.0, 0.42, vAt.y) * pow(1.0 - vAt.y, 0.7);
  gl_FragColor = vec4(vec3(1.0, 0.7, 0.34) * (side * way * uK), 1.0);
}`,
    }));
    this.object.name = 'beam';
    this.object.frustumCulled = false;
    this.object.renderOrder = RENDER_ORDER.water + 1;
    this.object.visible = false;
    scene.add(this.object);
  }

  /** k: 0 .. 1 how bright; from (x, z) along yaw over `ground`; wide: half width at its end (m). */
  update(k, ground, x, z, yaw, wide = 4) {
    this.object.visible = k > 0.02;
    if (k <= 0.02) return;
    this.k.value = k * 9;
    const { pos, at } = this, s = sin(yaw), c = cos(yaw);
    for (let o = 0; o < at.length / 2; o++) {
      const t = at[o * 2 + 1], d = NEAR + (FAR - NEAR) * t * t, u = at[o * 2] * (0.6 + (wide - 0.6) * t), X = x + s * d + c * u, Z = z + c * d - s * u;
      pos[o * 3] = X; pos[o * 3 + 1] = Math.max(ground.heightAt(X, Z), ground.waterAt(X, Z)) + 0.05; pos[o * 3 + 2] = Z;
    }
    this.attr.needsUpdate = true;
  }
}
