// Overhead wires: createWires(ctx, poles) hangs three wires from pole to pole and one from the nearest pole to every
// house. One draw for the whole town: ribbons that face the camera, never thinner than a pixel and a bit, sagging,
// swaying a little, fading out with distance. The arithmetic per frame is all in the vertex shader.
import { BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Sphere, Vector3, Vector4 } from 'three';
import { WIRE_POINTS } from '../../assets/town-street.js';
import { houseShape } from '../../assets/town-house.js';
import { RENDER_ORDER } from '../../render/order.js';
import { SCENE_GLSL, sceneUniforms } from '../../render/scene.js';
import { defineBlock } from '../../render/tier.js';

const REACH = 60, PIECES = 12; // longest span (m), pieces per span
export const FADE = [70, 150]; // m: the wires dissolve

const VERT = /* glsl */ `
${SCENE_GLSL}
uniform vec4 uView;
attribute vec4 aFrom; // start, sag (m)
attribute vec4 aTo; // end, phase
varying float vAlpha;
varying vec3 vWorld;
vec3 hang(float t) {
  vec3 p = mix(aFrom.xyz, aTo.xyz, t);
  float belly = 4.0 * t * (1.0 - t) * aFrom.w;
  p.y -= belly;
  p.xz += uWindDir * (belly * 0.22 * uWindStrength * sin(uTime * 1.1 + aTo.w));
  return p;
}
void main() {
  float t = position.x;
  vec3 a = hang(max(t - 0.02, 0.0)), b = hang(min(t + 0.02, 1.0)), p = hang(t);
  vec4 ca = projectionMatrix * viewMatrix * vec4(a, 1.0), cb = projectionMatrix * viewMatrix * vec4(b, 1.0), c = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vec2 d = (cb.xy / max(cb.w, 0.05) - ca.xy / max(ca.w, 0.05)) * uView.zw;
  vec2 n = normalize(vec2(-d.y, d.x) + 1e-6);
  float dist = distance(p, cameraPosition);
  float real = 0.045 * projectionMatrix[1][1] * uView.w * 0.5 / max(c.w, 0.05); // true width in pixels
  float width = max(real, 1.5);
  vAlpha = (1.0 - smoothstep(${FADE[0]}.0, ${FADE[1]}.0, dist)) * mix(0.55, 1.0, min(real / width, 1.0));
  vWorld = p;
  c.xy += n * position.y * width / uView.zw * c.w;
  gl_Position = vAlpha < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : c;
}`;
const FRAG = /* glsl */ `
${SCENE_GLSL}
varying float vAlpha;
varying vec3 vWorld;
void main() {
  vec3 col = vec3(0.075, 0.085, 0.1) * (uAmbientSky * 0.5 + uSunColor * 0.45);
  col = omGrade(omFog(col, vWorld, cameraPosition));
  gl_FragColor = linearToOutputTexel(vec4(col, 1.0));
  gl_FragColor.a = vAlpha;
}`;

/** Lines of poles: a list of { x, z, y?, rotation? }, a list of such lists, or nothing = every placed town.pole in order. */
function polesOf(map, poles) {
  const lines = !poles?.length ? [map.scatterer.instances.filter((i) => i.name === 'town.pole')] : Array.isArray(poles[0]) && typeof poles[0][0] !== 'number' ? poles : [poles];
  return lines.map((line) => line.map((p) => {
    const [x, z] = Array.isArray(p) ? p : [p.x, p.z], placed = map.scatterer.instances.find((i) => i.name === 'town.pole' && Math.hypot(i.x - x, i.z - z) < 1);
    return { x, z, y: placed?.y ?? p.y ?? map.terrain.heightAt(x, z), rotation: placed?.rotation ?? p.rotation };
  }));
}

/** Every span as [from, to]: points in world space. */
export function wireSpans(map, poles) {
  const spans = [], all = [];
  const point = (p, i, r, flip) => { const [x, y, z] = WIRE_POINTS[i], c = Math.cos(r), s = Math.sin(r), lx = flip ? -x : x; return [p.x + lx * c + z * s, p.y + y, p.z - lx * s + z * c]; };
  for (const line of polesOf(map, poles)) {
    all.push(...line);
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], run = Math.hypot(b.x - a.x, b.z - a.z);
      if (run > REACH || run < 1) continue;
      const along = Math.atan2(b.x - a.x, b.z - a.z), ra = a.rotation ?? along, rb = b.rotation ?? along;
      for (let w = 0; w < WIRE_POINTS.length; w++) spans.push([point(a, w, ra, Math.cos(ra - along) < 0), point(b, w, rb, Math.cos(rb - along) < 0)]);
    }
  }
  for (const h of map.scatterer.instances) {
    if (h.name !== 'town.house') continue;
    const { p, G, U, old } = houseShape(h.params ?? {}), c = Math.cos(h.rotation), s = Math.sin(h.rotation);
    let best = null, least = 22;
    for (const q of all) { const d = Math.hypot(q.x - h.x, q.z - h.z); if (d < least) { least = d; best = q; } }
    if (!best) continue;
    const r = best.rotation ?? 0, side = (best.x - h.x) * c - (best.z - h.z) * s > 0 ? 1 : -1, lx = side * (p.w / 2 - 0.2), lz = p.d / 2 + 0.05;
    spans.push([point(best, 2, r, false), [h.x + lx * c + lz * s, h.y + (old ? G - 0.3 : p.floors > 1 ? G + U * 0.94 : G), h.z - lx * s + lz * c]]);
  }
  return spans;
}

/** Map layer: map.layer((ctx) => createWires(ctx, poles)). null without poles. */
export function createWires(ctx, poles) {
  const spans = wireSpans(ctx.map, poles), n = spans.length;
  if (!n) return null;
  const from = new Float32Array(n * 4), to = new Float32Array(n * 4);
  spans.forEach(([a, b], i) => { const run = Math.hypot(b[0] - a[0], b[2] - a[2]); from.set([...a, 0.0011 * run * run * (0.85 + (i % 3) * 0.16) + 0.1], i * 4); to.set([...b, i * 1.7], i * 4); });
  const g = new InstancedBufferGeometry(), strip = [], index = [];
  for (let i = 0; i <= PIECES; i++) { strip.push(i / PIECES, -0.5, 0, i / PIECES, 0.5, 0); if (i) { const k = i * 2; index.push(k - 2, k, k - 1, k - 1, k, k + 1); } }
  g.setAttribute('position', new BufferAttribute(new Float32Array(strip), 3));
  g.setAttribute('aFrom', new InstancedBufferAttribute(from, 4));
  g.setAttribute('aTo', new InstancedBufferAttribute(to, 4));
  g.setIndex(index);
  g.instanceCount = n;
  g.boundingSphere = new Sphere(new Vector3(), Infinity);
  const uView = { value: new Vector4() };
  const material = new ShaderMaterial({ name: 'town-wires', vertexShader: defineBlock() + VERT, fragmentShader: defineBlock() + FRAG, uniforms: { ...sceneUniforms, uView }, transparent: true, depthWrite: false, side: DoubleSide });
  const mesh = new Mesh(g, material);
  mesh.name = 'town:wires';
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = RENDER_ORDER.sky + 2; // over the sky, under water and particles
  mesh.onBeforeRender = (renderer) => renderer.getCurrentViewport(uView.value);
  return { name: 'wires', object: mesh, spans, dispose() { g.dispose(); material.dispose(); } };
}
