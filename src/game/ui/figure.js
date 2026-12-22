// The living picture behind menus: the last frame of the game, blurred and darkened once, and in front of it a real
// figure (a yaoguai or a hero) under studio light, turned with a finger. Drawn by the renderer of the game.
//
//   game.figure.open({ backdrop: true })            the world stands still behind the menu; { backdrop: false }: over the live world
//   game.figure.show({ species: 'zaobeng', level: 7, mood: 'happy' }, { x, y, w, h })     CSS pixels of the game's element
//             or { hero: 'mang' } / { hero: 'dong' };  unseen: true = a dark silhouette;  from: -1 | 1 the side it comes in from
//             moods: calm happy angry hurt sleepy out (no health left);  without a rectangle it takes a sensible place
//             floor: false leaves out the round floor and the glow behind it (for bands across the live picture)
//   .place(rect)  .hop()  .turn(radians)  .hide()  .close()  .active  .shown (what was asked for last)
//   .wash('#96641c', rect?)     one broad dry stroke of the brush behind whoever stands there; show() does it by itself in the
//             colour of the element. Another colour is painted over the first. null: none
//
// Without a renderer (demo.html, tests) all of it does nothing. The engine knows this module as its `guest`:
//   still     the world is neither simulated nor drawn           update(dt), needs(), draw(dt)
//   stale     the picture has to be taken again (another shape of the screen, graphics lost and back)
// Cost while a menu is open: 7 draws of small things with a figure, none at all without one once the picture has settled.
import {
  Box3, BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, FramebufferTexture, LinearFilter, Matrix4, Mesh, MeshToonMaterial, NoBlending, OneFactor, OneMinusSrcAlphaFactor,
  OrthographicCamera, PerspectiveCamera, RGBAFormat, SRGBColorSpace, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { PELT } from '../../assets/animals.js';
import { applyLighting } from '../../render/lighting.js';
import { litSettings } from '../../render/materials.js';
import { writeTransform } from '../../world/wildlifePoses.js';
import { MAX_BONES, RIG_GLSL } from '../../world/wildlifeRender.js';
import { Actor, actorDef } from '../actors.js';
import { element, species as speciesOf } from './data.js';

const { abs, exp, max, min, sin, cos, tan, atan, sqrt, ceil, round, PI } = Math;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v));
const mix = (a, b, k) => a + (b - a) * k;

// ------------------------------------------------------------------ pure parts (tests/game-figure.test.js)

const FADE = 0.2, LEAVE = 0.16; // s: the blur comes, the picture goes
const OUT = 0.07, IN = 0.24; // s: one figure leaves, the next arrives
const PAD = 1.24; // the picture of the figure is this much larger than its rectangle: ears, tails and hops
const LENS = (20 * PI) / 180; // of the rectangle's height
const DOWN = (9 * PI) / 180; // the lens looks down a little
const SHARE = 0.76, TALL = 0.83; // of the height of the rectangle is figure: round ones, upright ones
const PIXELS = 1.7e6; // at most, for the figure
const SWEEP = 0.34; // s: the stroke behind the figure is drawn
const SETTLE = 0.12; // s: a window that is being dragged is not photographed again and again

/** A place for the figure when nobody named one: upper part of an upright phone, right side of everything wide. */
export function defaultRect(w, h) {
  if (w < h) return { x: 0, y: round(h * 0.09), w, h: round(h * 0.4) };
  return { x: round(w * 0.56), y: round(h * 0.1), w: round(w * 0.42), h: round(h * 0.78) };
}

/** What a mood asks of the animation: { anim it rests in, face, hops: may it be made to hop }. */
export function restOf(kind, mood = 'calm') {
  const person = kind.startsWith('hero') || kind.startsWith('folk');
  if (mood === 'out') return person ? { anim: 'sad', face: 'sad', hops: false } : { anim: 'down', face: 'calm', hops: false };
  if (mood === 'sleepy') return person ? { anim: 'idle', face: 'closed', hops: false } : { anim: 'sleep', face: 'closed', hops: false };
  if (mood === 'hurt') return { anim: 'idle', face: person ? 'sad' : 'hurt', slump: 1, hops: false };
  return { anim: 'idle', face: mood === 'happy' || mood === 'angry' ? mood : 'calm', hops: true };
}

/** Metres the rectangle is high for a figure of this height and width: small ones stay a little smaller than big ones. */
export function viewHeight(height, width, aspect) {
  return max((height * (0.85 / height) ** 0.1) / mix(SHARE, TALL, clamp((height / width - 1.1) / 1.2)), width / (0.8 * aspect));
}

/** The part [x, y, w, h] of a picture that fills a screen of another shape without being squeezed. */
export function cover(from, to) {
  const w = min(1, to / from), h = min(1, from / to);
  return [(1 - w) / 2, (1 - h) / 2, w, h];
}

/** Arrives a little beyond 1 and settles. */
export const arrive = (k) => 1 + 2.1 * (k - 1) ** 3 + 1.1 * (k - 1) ** 2;
const ease = (k) => k * k * (3 - 2 * k);

/** Turning by hand: follows the finger, swings on, and after a while looks to the front again. */
export class Turn {
  constructor(rest = 0) { this.rest = rest; this.at = rest; this.speed = 0; this.idle = 9; this.held = false; }
  by(radians, dt = 1 / 60) { this.at += radians; this.speed = mix(this.speed, radians / max(dt, 1 / 240), 0.4); this.idle = 0; }
  update(dt) {
    this.idle += dt;
    if (this.held) { this.speed *= exp(-dt * 9); return; }
    this.speed = clamp(this.speed, -9, 9) * exp(-dt * 3.2);
    this.at += this.speed * dt;
    if (this.idle < 2.6) return;
    let d = (this.rest - this.at) % (PI * 2); // the short way round
    if (d > PI) d -= PI * 2; else if (d < -PI) d += PI * 2;
    this.at += d * (1 - exp(-dt * 3.4 * min(1, (this.idle - 2.6) * 2)));
  }
  get moving() { return this.held || abs(this.speed) > 0.02 || (this.idle > 2.6 && this.idle < 5); }
}

// ------------------------------------------------------------------ shaders

const QUAD = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// Copies are made in the colours of the screen (sRGB numbers), no conversion anywhere.
const DOWN_FRAG = `uniform sampler2D tPic; uniform vec2 uTexel; varying vec2 vUv;
void main() {
  vec3 c = texture2D(tPic, vUv).rgb * 4.0;
  c += texture2D(tPic, vUv + uTexel).rgb + texture2D(tPic, vUv - uTexel).rgb + texture2D(tPic, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture2D(tPic, vUv + vec2(-uTexel.x, uTexel.y)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;
const UP_FRAG = `uniform sampler2D tPic; uniform vec2 uTexel; varying vec2 vUv;
void main() {
  vec2 t = uTexel;
  vec3 c = (texture2D(tPic, vUv + vec2(t.x, 0.0)).rgb + texture2D(tPic, vUv - vec2(t.x, 0.0)).rgb + texture2D(tPic, vUv + vec2(0.0, t.y)).rgb + texture2D(tPic, vUv - vec2(0.0, t.y)).rgb) * 2.0;
  c += texture2D(tPic, vUv + t * 0.5).rgb * 2.0 + texture2D(tPic, vUv - t * 0.5).rgb * 2.0 + texture2D(tPic, vUv + vec2(t.x, -t.y) * 0.5).rgb * 2.0 + texture2D(tPic, vUv + vec2(-t.x, t.y) * 0.5).rgb * 2.0;
#ifdef LAST
  c /= 16.0;
  // Charcoal glass over the picture: the brightest sky stays below what ivory letters need, the night above black.
  c = max(mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 1.06), 0.0);
  c = vec3(0.03, 0.033, 0.044) + c / (c + 0.95) * vec3(0.8, 0.79, 0.77);
  gl_FragColor = vec4(c, 1.0);
#else
  gl_FragColor = vec4(c / 16.0, 1.0);
#endif
}`;
// uStroke: middle (in heights of the screen, from below), half the breadth and where it begins, left of the middle.
const BACK_FRAG = `uniform sampler2D tSharp, tSoft; uniform float uBlur, uAlpha, uSweep, uSweepOld, uAspect; uniform vec4 uPart, uStroke; uniform vec3 uInk, uInkOld; varying vec2 vUv;
float h2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 4373.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
// Wet where it is set down, streaks of bristles further on; sweep: how far the hand has come.
float stroke(vec2 q, float sweep) {
  float along = (q.x + uStroke.w) / uStroke.z, across = q.y / uStroke.z, reach = mix(-0.6, 2.0 * uAspect / uStroke.z, sweep);
  float edge = 1.0 + 0.05 * (n2(vec2(along * 1.7, across > 0.0 ? 3.0 : 9.0)) - 0.5) + 0.07 * (n2(vec2(along * 0.6, across * 34.0)) - 0.5);
  float body = smoothstep(edge, edge - 0.035, abs(across));
  float hair = n2(vec2(along * 1.1 + 5.0, across * 46.0)) * 0.62 + n2(vec2(along * 3.1, across * 17.0)) * 0.38, dry = smoothstep(0.9, 4.2, along) * 0.62 + smoothstep(0.55, 1.0, abs(across)) * 0.2;
  float head = along - 0.22 * across * across - 0.16 * n2(vec2(2.0, across * 30.0)), tail = reach - 0.5 * n2(vec2(7.0, across * 26.0));
  return body * smoothstep(0.0, 0.06, head) * smoothstep(0.0, 0.05, tail - along) * (1.0 - smoothstep(hair - 0.05, hair + 0.06, dry));
}
void main() {
  vec2 uv = uPart.xy + vUv * uPart.zw;
  vec3 c = texture2D(tSoft, uv).rgb;
  // A little darker where tabs and key hints lie, and towards the corners.
  vec2 d = vUv - 0.5;
  c *= (1.0 - 0.2 * smoothstep(0.84, 1.0, vUv.y) - 0.24 * smoothstep(0.14, 0.0, vUv.y)) * (1.0 - 0.45 * dot(d, d));
  if (uSweep > 0.0) {
    vec2 q = vec2(vUv.x * uAspect, vUv.y) - uStroke.xy;
    q = vec2(q.x * 0.978 + q.y * 0.208, q.y * 0.978 - q.x * 0.208); // it rises by 12 degrees
    if (abs(q.y) < uStroke.z * 1.1) {
      float shade = 1.04 - 0.2 * (q.y / uStroke.z) * 0.5 - 0.16 * n2(vec2(q.x * 2.0, q.y / uStroke.z * 22.0));
      if (uSweepOld > 0.0) c = mix(c, uInkOld * shade, stroke(q, uSweepOld));
      c = mix(c, uInk * shade, stroke(q, uSweep));
    }
  }
  if (uBlur < 1.0) c = mix(texture2D(tSharp, uv).rgb, c, uBlur);
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  gl_FragColor = vec4(c * uAlpha, uAlpha);
}`;
// The finished figure (light, premultiplied, linear) onto the screen, with a glow of its element behind it.
const SHOW_VERT = 'uniform vec4 uBox;\nvarying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(uBox.xy + position.xy * uBox.zw, 0.0, 1.0); }';
const SHOW_FRAG = `uniform sampler2D tPic; uniform vec2 uPart; uniform float uAlpha, uGlow, uAspect; uniform vec3 uHue; varying vec2 vUv;
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  vec4 p = texture2D(tPic, vUv * uPart);
  vec3 c = p.a > 0.0 ? toSRGB(clamp(p.rgb / p.a, 0.0, 1.0)) * p.a : vec3(0.0);
  vec2 d = (vUv - vec2(0.5, 0.52)) * vec2(uAspect, 1.0);
  float g = exp(-dot(d, d) * 11.0) * (1.0 - smoothstep(0.36, 0.5, max(abs(vUv.x - 0.5), abs(vUv.y - 0.5))));
  c += uHue * (g * uGlow * (1.0 - p.a));
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0 * step(0.002, g + p.a);
  gl_FragColor = vec4(max(c, 0.0), p.a) * uAlpha;
}`;

const POSED = RIG_GLSL.replace('attribute mat4 aPose;', 'uniform mat4 aPose;');
// Seen from below the floor: how near to it every part is.
const FOOT_VERT = `${POSED}
uniform vec3 uLean; // drift of the shade per metre of height (xz), metres of half the picture
varying float vHigh;
void main() {
  vec3 p = position, n = vec3(0.0);
  omRig(p, n);
  vec3 w = (modelMatrix * vec4(p, 1.0)).xyz;
  vHigh = w.y;
  gl_Position = vec4((w.xz - uLean.xy * w.y) / uLean.z, clamp(w.y * 0.4, 0.0, 1.0) * 1.8 - 0.9, 1.0);
}`;
const FOOT_FRAG = `uniform float uReach; varying float vHigh;
void main() { gl_FragColor = vec4(vec3(exp(-max(vHigh, 0.0) / uReach)), 1.0); }`;
const SOFT_FRAG = `uniform sampler2D tPic; uniform vec2 uTexel; varying vec2 vUv;
void main() {
  float s = texture2D(tPic, vUv).r * 0.1964;
  s += (texture2D(tPic, vUv + uTexel * 1.411).r + texture2D(tPic, vUv - uTexel * 1.411).r) * 0.2969;
  s += (texture2D(tPic, vUv + uTexel * 3.294).r + texture2D(tPic, vUv - uTexel * 3.294).r) * 0.0945;
  s += (texture2D(tPic, vUv + uTexel * 5.176).r + texture2D(tPic, vUv - uTexel * 5.176).r) * 0.0104;
  gl_FragColor = vec4(vec3(s), 1.0);
}`;
const FLOOR_VERT = 'varying vec2 vAt;\nuniform float uSize;\nvoid main() { vAt = position.xz; gl_Position = projectionMatrix * viewMatrix * vec4(position.x * uSize, 0.0, position.z * uSize, 1.0); }';
const FLOOR_FRAG = `uniform sampler2D tShade; uniform vec3 uHue; uniform float uPool; varying vec2 vAt;
float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(fract(sin(i * 91.7) * 437.5), fract(sin((i + 1.0) * 91.7) * 437.5), f); }
void main() {
  float r = length(vAt), a = atan(vAt.y, vAt.x);
  // A pool of light, and around it one turn of a brush that runs dry.
  float pool = (1.0 - smoothstep(0.1, 0.98, r)) * 0.36;
  float turn = fract(a / 6.2831853 + 0.32), dry = 1.0 - smoothstep(0.55, 0.96, turn), wide = 0.014 + 0.016 * n1(turn * 9.0 + 3.0) * dry;
  float hair = n1(r * 420.0) * 0.6 + n1(turn * 60.0 + r * 160.0) * 0.6;
  float px = fwidth(r), stroke = (1.0 - smoothstep(wide - px, wide + px, abs(r - 0.9 + 0.012 * sin(turn * 5.0)))) * smoothstep(0.0, 0.02, turn) * mix(smoothstep(0.35, 0.75, hair), 1.0, smoothstep(0.1, 0.8, dry)) * smoothstep(0.98, 0.8, turn);
  float shade = texture2D(tShade, vAt * 0.5 + 0.5).r * (1.0 - smoothstep(0.75, 1.0, r));
  shade = 1.0 - (1.0 - 0.96 * smoothstep(0.0, 0.7, shade)) * (1.0 - 0.2 * exp(-r * r * 9.0));
  vec3 light = uHue * pool + vec3(0.9, 0.83, 0.66) * (stroke * 0.34);
  float lit = max(pool * 0.55, stroke * 0.34) * uPool;
  gl_FragColor = vec4(light * uPool * (1.0 - shade), lit * (1.0 - shade) + shade * 0.72 * mix(0.6, 1.0, uPool));
}`;

/** Studio light, in the terms of render/scene.js: a warm key from the upper left, a pale sky, bounce from a warm floor. */
const KEY = new Vector3(-0.52, 0.66, 0.62).normalize();
const lin = (hex, k = 1) => new Color(hex).multiplyScalar(k);
const studioLight = () => ({
  uTime: { value: 0 }, uSunDir: { value: KEY }, uSunColor: { value: lin('#ffedcf', 2.5) },
  uAmbientSky: { value: lin('#c4d3f0', 1.12) }, uAmbientGround: { value: lin('#b08d6d', 0.9) }, uShadowTint: { value: lin('#8d92cf') }, uRimColor: { value: lin('#ffffff', 0.12) },
  uFogParams: { value: new Vector4(0, 0.01, 0, 0) }, uCloudParams: { value: new Vector4(520, 0, 0, 900) }, uCloudOffset: { value: new Vector2() },
  uSkyZenith: { value: lin('#4a5a86') }, uSkyHorizon: { value: lin('#ffeed2') },
  uGradeMul: { value: new Color(1, 1, 1) }, uGrade: { value: new Vector4(1, 1, 1e4, 0) }, // the grade of the hour stays outside
});

// Two cool lights from behind draw the outline; hollows get a little of the floor's warmth.
const RIM = `{
  float f = 1.0 - clamp(dot(olN, olV), 0.0, 1.0), edge = f * f * smoothstep(0.35, 0.95, f);
  float back = (smoothstep(-0.15, 0.75, dot(olN, uRimA)) + 0.55 * smoothstep(0.0, 0.8, dot(olN, uRimB))) * smoothstep(-0.45, 0.15, olN.y);
  reflectedLight.directDiffuse += vec3(0.5, 0.72, 1.0) * (edge * back * mix(0.35, 1.0, vOmAo)) * (albedo * 0.8 + 0.3) * 2.2;
}`;
// Just past the outline of a closed body its far side shows for a pixel: it keeps the shade it belongs to instead of
// being turned to the light like the back of a leaf.
const EDGE = `#include <normal_fragment_begin>
if (!gl_FrontFacing && abs(dot(normal, normalize(vViewPosition))) < 0.4) normal = -normal;`;
const LAST = `gl_FragColor.rgb = omSoftShoulder(gl_FragColor.rgb * 1.08, 0.78);
if (uUnseen > 0.0) {
  // Not met yet: ink, with just enough light behind it to read the outline.
  float line = 1.0 - clamp(abs(dot(olN, olV)), 0.0, 1.0);
  vec3 ink = vec3(0.0062, 0.0068, 0.0105) + vec3(0.075, 0.115, 0.19) * (line * line * line * (0.35 + 0.65 * smoothstep(-0.6, 0.7, olN.y))) + vec3(0.004, 0.0052, 0.0085) * max(olN.y, 0.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, ink, uUnseen);
}`;

const OVER = { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor };
const plain = (vertexShader, fragmentShader, uniforms, more = {}) => new ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: NoBlending, ...more });

// ------------------------------------------------------------------ the figure

/** Everything on the graphics card; made on first use or by prepare() while loading. */
class Studio {
  constructor() {
    this.light = studioLight();
    this.pose = new Matrix4();
    this.rig = { uBoneA: { value: null }, uBoneB: { value: null }, aPose: { value: this.pose } };
    this.unseen = { value: 0 };
    const own = { ...this.light, ...this.rig, uUnseen: this.unseen, uRimA: { value: new Vector3(0.78, 0.3, -0.62).normalize() }, uRimB: { value: new Vector3(-0.85, 0.12, -0.55).normalize() } };
    this.skin = applyLighting(new MeshToonMaterial({ color: '#ffffff', vertexColors: true, side: DoubleSide }), {
      key: 'om-figure', surface: 'vertex', lit: litSettings({ ...PELT, rim: 0.4, softness: 0.14 }, { category: 'animal' }), uniforms: own, lightHook: RIM,
      vertex: [
        ['#include <common>', `#include <common>\n${POSED}`],
        ['#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 omPosed = position;\nomRig(omPosed, objectNormal);'],
        ['#include <begin_vertex>', 'vec3 transformed = omPosed;'],
      ],
      fragment: [
        ['#include <common>', '#include <common>\nuniform vec3 uRimA, uRimB;\nuniform float uUnseen;'],
        ['#include <normal_fragment_begin>', EDGE],
        ['#include <dithering_fragment>', LAST],
      ],
    });
    this.foot = plain(FOOT_VERT, FOOT_FRAG, { ...this.rig, uLean: { value: new Vector3() }, uReach: { value: 0.1 } }, { depthTest: true, depthWrite: true, side: DoubleSide });
    // Holds what the shared vertex buffers need until the first figure stands.
    const none = new BufferGeometry(), v = (n, size) => new BufferAttribute(new Float32Array(n), size);
    for (const [k, size] of [['position', 3], ['normal', 3], ['color', 3], ['aRig', 4]]) none.setAttribute(k, v(size * 3, size));
    this.body = new Mesh(none, this.skin);
    this.body.matrixAutoUpdate = false;
    this.body.frustumCulled = false;
    const disc = new BufferGeometry();
    disc.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]), 3));
    disc.setIndex([0, 1, 2, 0, 2, 3]);
    this.floor = new Mesh(disc, plain(FLOOR_VERT, FLOOR_FRAG, { tShade: { value: null }, uHue: { value: new Color() }, uPool: { value: 1 }, uSize: { value: 1 } }, { side: DoubleSide, ...OVER }));
    this.floor.frustumCulled = false;
    this.floor.renderOrder = -1;
    this.scene = new Scene();
    this.scene.add(this.floor, this.body);
    this.under = new Scene(); // the same figure, seen from below
    this.sole = new Mesh(none, this.foot);
    this.sole.matrixAutoUpdate = false;
    this.sole.frustumCulled = false;
    this.under.add(this.sole);
    this.camera = new PerspectiveCamera(20, 1, 0.05, 60);

    const tri = new BufferGeometry();
    tri.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    tri.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    const quad = new BufferGeometry();
    quad.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    quad.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    this.tri = new Mesh(tri);
    this.card = new Mesh(quad, plain(SHOW_VERT, SHOW_FRAG, { tPic: { value: null }, uPart: { value: new Vector2(1, 1) }, uBox: { value: new Vector4() }, uAlpha: { value: 1 }, uGlow: { value: 0 }, uAspect: { value: 1 }, uHue: { value: new Vector3() } }, OVER));
    this.tri.frustumCulled = this.card.frustumCulled = false;
    this.flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const pass = (frag, defines = {}) => plain(QUAD, frag, { tPic: { value: null }, uTexel: { value: new Vector2() } }, { defines });
    this.down = pass(DOWN_FRAG); this.up = pass(UP_FRAG); this.last = pass(UP_FRAG, { LAST: '' }); this.soft = pass(SOFT_FRAG);
    this.back = plain(QUAD, BACK_FRAG, { tSharp: { value: null }, tSoft: { value: null }, uBlur: { value: 1 }, uAlpha: { value: 1 }, uPart: { value: new Vector4(0, 0, 1, 1) },
      uSweep: { value: 0 }, uSweepOld: { value: 0 }, uAspect: { value: 1 }, uStroke: { value: new Vector4() }, uInk: { value: new Vector3() }, uInkOld: { value: new Vector3() } }, OVER);
    this.sharp = null; this.blur = null; this.pic = null;
    const shade = () => target(128, 128);
    this.shade = [shade(), shade()];
    this.shade[0].depthBuffer = true;
  }

  /** Runs one full-screen pass. */
  pass(renderer, material, to, from, step = null) {
    const u = material.uniforms;
    if (from) { u.tPic.value = from.texture ?? from; if (step) u.uTexel.value.set(...step); else u.uTexel.value.set(1 / (from.width ?? from.image.width), 1 / (from.height ?? from.image.height)); }
    this.tri.material = material;
    renderer.setRenderTarget(to);
    renderer.render(this.tri, this.flat);
  }

  /** What stands on the canvas now becomes the backdrop. */
  take(renderer) {
    const size = renderer.getDrawingBufferSize(new Vector2()), w = max(1, size.x), h = max(1, size.y);
    if (this.sharp?.image.width !== w || this.sharp.image.height !== h) {
      this.sharp?.dispose();
      this.sharp = new FramebufferTexture(w, h);
      this.sharp.format = RGBAFormat;
      this.sharp.minFilter = this.sharp.magFilter = LinearFilter;
      this.sharp.generateMipmaps = false;
    }
    renderer.setRenderTarget(null);
    renderer.copyFramebufferToTexture(this.sharp);
    // Halved until about 50 lines are left, then up again to a quarter: the blur is the same share of every screen.
    const chain = [];
    for (let k = 4; chain.length < 2 || min(w, h) / k > 44; k *= 2) chain.push([max(2, ceil(w / k)), max(2, ceil(h / k))]);
    const key = chain.join();
    if (this.blur?.key !== key) {
      this.blur?.list.forEach((t) => t.dispose());
      this.blur = { key, list: [...chain.map(([a, b]) => target(a, b)), target(...chain[0])] };
    }
    const { list } = this.blur, n = chain.length;
    this.pass(renderer, this.down, list[0], this.sharp);
    for (let i = 1; i < n; i++) this.pass(renderer, this.down, list[i], list[i - 1]);
    for (let i = n - 1; i > 1; i--) this.pass(renderer, this.up, list[i - 1], list[i]);
    this.pass(renderer, this.last, list[n], list[1]);
    renderer.setRenderTarget(null);
    this.aspect = w / h;
  }

  /** The sharp copy is only needed until the blur has come. */
  drop() { this.sharp?.dispose(); this.sharp = null; }

  /** ink: { hue, old, sweep, had } or null; rect of the figure in shares of the screen's height, y from below. */
  backdrop(renderer, blur, alpha, aspect, ink = null, at = null) {
    const u = this.back.uniforms;
    u.uSweep.value = ink && at ? ink.sweep : 0;
    if (ink && at) {
      u.uSweepOld.value = ink.had && ink.sweep < 1 ? 1 : 0; u.uAspect.value = aspect;
      u.uInk.value.set(...ink.hue); if (ink.had) u.uInkOld.value.set(...ink.had);
      u.uStroke.value.set(at.x, at.y, at.h, at.w);
    }
    u.tSharp.value = this.sharp; u.tSoft.value = this.blur.list.at(-1).texture;
    u.uBlur.value = this.sharp ? blur : 1; u.uAlpha.value = alpha;
    const [x, y, w, h] = cover(this.aspect, aspect), near = 1 - 0.03 * ease(clamp(blur));
    u.uPart.value.set(x + (w * (1 - near)) / 2, y + (h * (1 - near)) / 2, w * near, h * near);
    this.pass(renderer, this.back, null, null);
  }

  /** Puts another figure in front of the lens; species: the CreatureSpecies of game.actors. */
  dress(species) {
    const { geometry } = species.levels[0].mesh;
    this.dressed?.dispose();
    const g = this.dressed = new BufferGeometry(); // shares the vertex buffers, without the poses of the instances
    g.setIndex(geometry.index);
    for (const [k, a] of Object.entries(geometry.attributes)) if (k !== 'aPose') g.setAttribute(k, a);
    this.body.geometry = this.sole.geometry = g;
    this.rig.uBoneA.value = species.rig.uBoneA.value;
    this.rig.uBoneB.value = species.rig.uBoneB.value;
  }

  /** Draws the figure into its own picture. w, h: pixels; f: { view: metres high, mid: metres above the floor, floor: radius } */
  portrait(renderer, w, h, f) {
    const pw = ceil(w / 32) * 32, ph = ceil(h / 32) * 32;
    if (!this.pic || this.pic.width < w || this.pic.height < h || this.pic.width > pw * 1.6 || this.pic.height > ph * 1.6) {
      this.pic?.dispose();
      this.pic = new WebGLRenderTarget(pw, ph, { minFilter: LinearFilter, magFilter: LinearFilter, samples: min(4, renderer.capabilities.maxSamples), depthBuffer: true, resolveDepthBuffer: false, colorSpace: SRGBColorSpace });
      this.pic.texture.generateMipmaps = false;
    }
    const { camera, pic, floor, foot, soft, shade } = this;
    if (f.pool > 0) {
      const { x, y, z } = KEY, half = f.floor;
      foot.uniforms.uLean.value.set((x / y) * 0.3, (z / y) * 0.3, half);
      foot.uniforms.uReach.value = f.high * 0.2;
      this.sole.matrix.copy(this.body.matrix);
      this.sole.matrixWorld.copy(this.body.matrix);
      renderer.setRenderTarget(shade[0]);
      renderer.clear();
      renderer.render(this.under, this.flat);
      this.pass(renderer, soft, shade[1], shade[0], [1.15 / 128, 0]);
      this.pass(renderer, soft, shade[0], shade[1], [0, 1.15 / 128]);
      floor.material.uniforms.tShade.value = shade[0].texture;
      floor.material.uniforms.uSize.value = half;
      floor.material.uniforms.uPool.value = f.pool;
    }
    floor.visible = f.pool > 0;
    const away = f.view / (2 * tan(LENS / 2));
    camera.fov = (2 * atan(PAD * tan(LENS / 2)) * 180) / PI;
    camera.aspect = w / h;
    camera.near = away * 0.4; camera.far = away * 2;
    camera.position.set(0, f.mid + away * sin(DOWN), away * cos(DOWN));
    camera.lookAt(0, f.mid, 0);
    camera.updateProjectionMatrix();
    pic.viewport.set(0, 0, w, h);
    pic.scissor.set(0, 0, w, h);
    pic.scissorTest = true;
    renderer.setRenderTarget(pic);
    renderer.clear();
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(null);
    this.card.material.uniforms.tPic.value = pic.texture;
    this.card.material.uniforms.uPart.value.set(w / pic.width, h / pic.height);
    this.card.material.uniforms.uAspect.value = w / h;
  }

  /** Memory goes back when the menu closes: phones have none to spare. */
  rest() {
    this.drop();
    this.pic?.dispose(); this.pic = null;
    this.blur?.list.forEach((t) => t.dispose()); this.blur = null;
  }
}

function target(w, h) {
  const t = new WebGLRenderTarget(w, h, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  t.texture.generateMipmaps = false;
  return t;
}

export class Figure {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.still = false; // the world stands still: read by the engine
    this.stale = false;
    this.studio = null;
    this.shown = null;
    this.reset();
  }

  reset() {
    this.want = false; // a picture of the world is to be taken after its next frame
    this.blur = 0; // 0 sharp .. 1 blurred
    this.gone = 0; // s since close()
    this.time = 0;
    this.body = null; // { kind, actor, def, rest, hue, side, unseen }
    this.next = null; // comes in when the one before has left
    this.move = 1; // 0..1 arriving
    this.leave = 0; // 0..1 leaving
    this.rect = null; // where it is, slides to .goal
    this.goal = null;
    this.turning = new Turn();
    this.finger = null;
    this.ink = null; // the stroke behind it: { hex, hue, had: the colour below, sweep 0..1 }
    this.fresh = 0; // s until frames may be fewer again
    this.settle = 0;
    this.drawn = null; // size of the canvas at the last frame
  }

  get engine() { const e = this.game?.engine; return e?.renderer ? e : null; }
  get reduced() { const set = this.game.store?.setting; return set?.('calm') === true || set?.('motion') === false || !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; }

  /** Programs and buffers ahead of time, while loading: the first menu opens without a pause. */
  prepare() {
    const { engine } = this;
    if (!engine) return;
    this.listen();
    const s = this.studio ??= new Studio(), { renderer } = engine;
    engine.guest = this;
    renderer.setRenderTarget(s.shade[0]);
    renderer.compile(s.scene, s.camera);
    renderer.compile(s.under, s.flat);
    for (const m of [s.down, s.up, s.last, s.soft]) { s.tri.material = m; renderer.compile(s.tri, s.flat); }
    renderer.setRenderTarget(null);
    s.tri.material = s.back; renderer.compile(s.tri, s.flat);
    renderer.compile(s.card, s.flat);
  }

  /** Everything once, small, below the loading screen. */
  warm() {
    const { engine, studio: s, game } = this, kind = game.actors?.kinds.keys().next().value;
    if (!engine || !s || !kind) return;
    this.begin(engine.renderer);
    try {
      s.dress(game.actors.prepare(kind));
      s.take(engine.renderer);
      s.portrait(engine.renderer, 32, 32, { view: 1, mid: 0.4, floor: 0.6, high: 0.5, pool: 1 });
      this.card(engine.renderer, { x: 0, y: 0, w: 4, h: 4 }, 1, 1, 0, [0, 0, 0], 100, 100);
      s.backdrop(engine.renderer, 0.5, 1, 1);
    } finally { this.end(engine.renderer); s.rest(); }
  }

  open({ backdrop = true } = {}) {
    const { engine } = this;
    this.active = true;
    if (!engine) return this;
    if (!this.studio) this.prepare();
    engine.guest = this;
    if (this.gone > 0) { const { still } = this; this.reset(); this.still = still; }
    this.backdrop = backdrop;
    if (backdrop && !this.still) this.want = true;
    if (!backdrop && this.still) this.thaw();
    this.fresh = 0.5;
    return this;
  }

  /** Who stands there. The same one again only changes its mood, its veil and its place. */
  show(who, rect = null) {
    this.shown = who ?? null;
    if (!who) { this.hide(); return this; }
    const { engine, game } = this, kind = who.hero ? `hero-${who.hero}` : who.species ?? who.kind, def = kind && actorDef(kind);
    if (!engine || !game.actors) return this;
    if (!def) { this.hide(); return this; }
    if (!this.active || this.gone > 0) this.open({ backdrop: false });
    this.place(rect, { jump: !this.body && !this.next });
    const now = this.next ?? (this.leave ? null : this.body), rest = restOf(kind, who.mood), look = { rest, unseen: who.unseen ? 1 : 0, floor: who.floor !== false, size: 0.95 + 0.006 * clamp(who.level ?? 5, 1, 20) };
    this.fresh = 1;
    if (now?.kind === kind) {
      const old = now.rest;
      Object.assign(now, look);
      if (!(now.hopping && rest.hops)) {
        now.hopping = 0;
        if (now.actor.anim !== rest.anim) now.actor.play(rest.anim);
        now.actor.mood = rest.face;
      }
      if (who.mood === 'happy' && old.face !== 'happy') this.hop();
      return this;
    }
    const s = game.actors.prepare(kind), g = s.levels[0].mesh.geometry, box = (g.boundingBox ??= new Box3().setFromBufferAttribute(g.attributes.position)), actor = new Actor(def, {});
    const hue = who.hero || !kind ? null : element(speciesOf(kind).element).bg;
    this.wash(who.wash ?? (who.unseen ? '#3d4048' : hue ?? '#35564f'));
    actor.mood = rest.face;
    if (rest.anim !== 'idle') { actor.play(rest.anim); actor.blend = 1; actor.animTime = 3; } // already down, not falling down
    this.next = {
      kind, def, actor, species: s, ...look, veil: look.unseen, high: box.max.y - max(0, box.min.y), wide: max(box.max.x, -box.min.x, 0.8 * box.max.z, -0.8 * box.min.z) * 2, hue: new Color(hue ?? '#e9b65c'), side: Math.sign(who.from ?? 1) || 1,
      greet: who.mood === 'happy',
    };
    if (this.body) this.leave ||= 1e-4; else this.enter();
    return this;
  }

  /** The stroke behind the figure, in a colour of its own; over another one it is painted on top. */
  wash(hex, rect = null) {
    if (!this.engine || !this.backdrop) return this;
    if (rect) this.place(rect);
    if (this.ink?.hex === hex) return this;
    if (!hex) { this.ink = null; this.fresh = 1; return this; }
    const c = new Color(hex).getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);
    this.ink = { hex, hue: [c.r, c.g, c.b], had: this.ink && this.ink.sweep > 0.4 ? this.ink.hue : null, sweep: 0 };
    this.fresh = 1;
    return this;
  }

  /** The one that waits comes in. */
  enter() {
    const b = this.body = this.next, turn = (this.turning = new Turn(this.front()));
    this.next = null;
    this.leave = 0; this.move = 0;
    this.finger = null;
    b.actor.yaw = b.actor.heading = turn.at;
    b.actor.step(0);
    b.actor.blend = 1;
    this.studio.dress(b.species);
    if (b.greet) b.hopIn = 0.12;
  }

  /** It looks towards the words, which are on the wider side of it. */
  front() { const { w } = this.screen(), r = this.goal; return r && r.x + r.w / 2 < w * 0.42 ? 0.4 : -0.4; }

  hide() { this.next = null; if (this.body) this.leave ||= 1e-4; this.fresh = 1; }

  /** Moves it to another rectangle, gliding; without one it finds a place by itself, also after the screen has turned. */
  place(rect, { jump = false } = {}) {
    if (!this.engine) return this;
    this.auto = !rect;
    const { w, h } = this.screen(), r = rect ?? defaultRect(w, h);
    this.goal = { x: r.x, y: r.y, w: max(8, r.w), h: max(8, r.h) };
    if (jump || !this.rect) this.rect = { ...this.goal };
    this.turning.rest = this.front();
    this.fresh = 1;
    return this;
  }

  /** A happy hop, when it is in the mood for one. */
  hop() {
    const b = this.body;
    if (!b || this.leave) return this;
    this.fresh = 2;
    if (!b.rest.hops) { b.nudge = 1; return this; } // stirs, and rests on
    const person = b.kind.startsWith('hero');
    b.hopping = person ? 1.5 : 1.053;
    b.actor.mood = 'happy';
    b.actor.play(person ? 'cheer' : 'happy', { duration: b.hopping });
    this.game.audio?.sfx?.('jump', { gain: 0.5, pitch: 1.25 });
    return this;
  }

  turn(radians) { this.turning.by(radians); this.fresh = 1; return this; }

  close() {
    if (!this.active) return this;
    this.active = false;
    this.shown = null;
    if (!this.engine) return this;
    this.want = false;
    this.gone = 1e-4;
    this.next = null;
    this.finger = null;
    this.thaw();
    return this;
  }

  /** The world goes on; the picture fades over it. */
  thaw() {
    if (!this.still) return;
    this.still = this.stale = false;
    this.engine.dirty = true;
    this.engine.calm?.(800);
  }

  // ---------------------------------------------------------------- called by the engine

  screen() { const { app } = this.engine ?? this.game; return { w: max(1, app?.clientWidth || 1), h: max(1, app?.clientHeight || 1) }; }

  /** The graphics were lost and are back: every picture is empty. */
  restored() { if (this.still) { this.stale = true; this.fresh = 1; } else if (this.active && this.backdrop) this.want = true; }

  update(dt) {
    if (!this.engine || (!this.active && !this.gone)) return;
    this.time += dt;
    this.fresh = max(0, this.fresh - dt);
    if (this.gone) {
      this.gone += dt;
      if (this.gone > LEAVE) { this.reset(); this.studio?.rest(); return; }
    }
    if (this.still) this.blur = min(1, this.blur + dt / (this.reduced ? 0.01 : FADE));
    if (this.ink && this.ink.sweep < 1) this.ink.sweep = min(1, this.ink.sweep + dt / (this.reduced ? 0.01 : SWEEP));
    const b = this.body, { w, h } = this.screen();
    // Another shape of the screen: once it stays, the world is asked for a new picture.
    if (this.shape !== `${w}x${h}`) {
      const first = !this.shape;
      this.shape = `${w}x${h}`;
      if (!first) { this.settle = SETTLE; this.fresh = 1; if (this.auto) this.place(null, { jump: true }); else if (this.goal) this.rect = { ...this.goal }; }
    }
    if (this.settle > 0 && (this.settle -= dt) <= 0 && this.still && abs(w / h / this.studio.aspect - 1) > 0.02) this.stale = true;
    if (!b && this.rect && !this.next) this.rect = { ...this.goal };
    if (!b) { if (this.next) this.enter(); return; }
    if (this.leave) {
      this.leave = min(1, this.leave + dt / OUT);
      if (this.leave >= 1) { this.body = null; if (this.next) this.enter(); else this.leave = 0; return; }
    }
    this.move = min(1, this.move + dt / IN);
    b.veil += clamp(b.unseen - b.veil, -dt * 2.2, dt * 5);
    if (this.rect) for (const k of ['x', 'y', 'w', 'h']) this.rect[k] = abs(this.goal[k] - this.rect[k]) < 0.3 ? this.goal[k] : mix(this.rect[k], this.goal[k], 1 - exp(-dt * 18));
    const t = this.turning, a = b.actor;
    t.update(dt);
    if (b.hopIn && (b.hopIn -= dt) <= 0) { b.hopIn = 0; this.hop(); }
    if (b.hopping && (b.hopping -= dt) <= 0) { b.hopping = 0; a.mood = b.rest.face; }
    b.slump = mix(b.slump ?? b.rest.slump ?? 0, b.rest.slump ?? 0, 1 - exp(-dt * 7));
    b.nudge = max(0, (b.nudge ?? 0) - dt * 1.8);
    a.yaw = a.heading = t.at + sin(b.nudge * 14) * b.nudge * 0.1;
    // The eyes stay with whoever looks at it, as far as a neck goes.
    let off = (0 - t.at) % (PI * 2);
    if (off > PI) off -= PI * 2; else if (off < -PI) off += PI * 2;
    const back = clamp((PI - abs(off)) / 1.2);
    a.look.yaw += (clamp(off * 0.8, -0.75, 0.75) * back - a.look.yaw) * (1 - exp(-dt * 6));
    a.look.pitch += (0.06 - a.look.pitch) * (1 - exp(-dt * 6));
    a.step(dt);
  }

  /** Whether a frame has to be drawn while the world stands still. */
  needs() { return this.stale || !!this.body || !!this.next || this.fresh > 0 || this.settle > 0 || this.drawn !== this.canvasKey(); }
  canvasKey() { const c = this.engine.renderer.domElement; return `${c.width}x${c.height}@${this.blur}`; }
  /** Full frame rate while something is going on; an idle figure on a phone gets by with half of it. */
  get lively() { return this.fresh > 0 || this.blur < 1 || !!this.finger || this.turning.moving || this.move < 1 || this.leave > 0; }

  begin(renderer) {
    this.was = { auto: renderer.autoClear, color: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha() };
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
  }
  end(renderer) {
    renderer.setRenderTarget(null);
    renderer.autoClear = this.was.auto;
    renderer.setClearColor(this.was.color, this.was.alpha);
  }

  /** After the world, or in its place. */
  draw() {
    const { engine, studio: s } = this;
    if (!engine || !s || (!this.active && !this.gone)) return;
    const { renderer } = engine;
    this.begin(renderer);
    try {
      if (this.want || (this.still && this.stale)) {
        s.take(renderer);
        if (this.want) this.blur = 0;
        this.want = this.stale = false;
        this.still = true;
        engine.dirty = true; // the next frame has as many pixels as the screen
      }
      const { w, h } = this.screen(), out = this.gone ? clamp(1 - this.gone / LEAVE) : 1;
      if (s.blur && (this.still || this.gone)) s.backdrop(renderer, ease(this.blur), this.still ? 1 : out, w / h, this.ink && { ...this.ink, sweep: 1 - (1 - this.ink.sweep) ** 2 }, this.stroke(w, h));
      if (this.still && this.blur >= 1) s.drop();
      if (this.body) this.figure(renderer, out, w, h);
      this.drawn = this.canvasKey();
    } finally { this.end(renderer); }
  }

  /** Where the stroke lies: behind the body, on wide screens from the left of it to the edge, on upright ones right across. */
  stroke(w, h) {
    const r = this.goal;
    if (!r) return null;
    const tall = w < h, thick = tall ? min(r.h * 0.34, w * 0.36) : min(r.h * 0.37, r.w * 0.42);
    return { x: (r.x + r.w / 2) / h, y: 1 - (r.y + r.h * 0.55) / h, h: thick / h, w: (tall ? r.w * 0.62 : min(r.w * 0.56, thick * 1.75)) / h };
  }

  figure(renderer, out, w, h) {
    const b = this.body, a = b.actor, s = this.studio, r = this.rect, scale = renderer.domElement.width / w;
    // A hurt one hangs a little and breathes hard.
    const slump = b.slump ?? 0, flat = a.body.squash * (1 - slump * (b.kind.startsWith('hero') ? 0 : 0.06 + 0.018 * sin(this.time * 7)));
    const k = b.size * a.fade, q = sqrt(1 / flat), m = s.body.matrix.elements;
    s.pose.fromArray(a.pose);
    writeTransform(m, 0, 0, a.body.lift * k, 0, a.yaw, 0, 1, 0, a.body.pitch + slump * 0.05, a.body.roll, k * q, k * flat, k * q);
    s.unseen.value = ease(b.veil);
    s.light.uTime.value = this.time;
    const aspect = r.w / r.h, view = viewHeight(b.high, b.wide, aspect);
    const fit = min(1, sqrt(PIXELS / (r.w * r.h * PAD * PAD * scale * scale)));
    const pw = max(2, round(r.w * PAD * scale * fit)), ph = max(2, round(r.h * PAD * scale * fit));
    const pool = b.floor ? 1 : 0;
    s.floor.material.uniforms.uHue.value.copy(b.hue).lerp(WARM, 0.45).lerp(GREY, b.veil * 0.7);
    s.portrait(renderer, pw, ph, { view, mid: max(b.high * 0.47, view * 0.32), floor: clamp(b.wide * 0.62, view * 0.24, view * min(0.5, 0.46 * aspect)), high: b.high, pool });
    const calm = this.reduced, slide = calm ? 0 : (1 - arrive(this.move)) * 0.2 * r.w * b.side - ease(this.leave) * 0.14 * r.w * (this.next?.side ?? b.side);
    const alpha = clamp(this.move * 2.4) * (1 - ease(this.leave)) * out, glow = b.floor ? 0.3 * (1 - 0.6 * b.veil) : 0;
    this.card(renderer, r, PAD, alpha, slide + (this.gone && !calm ? (1 - out) * 0.1 * r.w * b.side : 0), [b.hue.r, b.hue.g, b.hue.b].map((v) => glow * v ** 0.6), w, h);
  }

  card(renderer, r, pad, alpha, slide, hue, w, h) {
    const { card, flat } = this.studio, u = card.material.uniforms;
    u.uBox.value.set(((r.x + r.w / 2 + slide) / w) * 2 - 1, 1 - ((r.y + r.h / 2) / h) * 2, (r.w * pad) / w, (r.h * pad) / h);
    u.uAlpha.value = alpha; u.uHue.value.set(...hue); u.uGlow.value = 1;
    renderer.setRenderTarget(null);
    renderer.render(card, flat);
  }

  // ---------------------------------------------------------------- fingers

  /** Listens on the window: whatever lies over the figure without being a button lets the finger through to it. */
  listen() {
    if (this.listening || !globalThis.addEventListener) return;
    this.listening = true;
    const at = (e) => { const b = this.game.app?.getBoundingClientRect?.() ?? { left: 0, top: 0 }; return [e.clientX - b.left, e.clientY - b.top]; };
    addEventListener('pointerdown', (e) => {
      const r = this.rect;
      if (!this.still || !this.body || !r || this.finger || e.button > 0 || e.target?.closest?.('button,a,input,textarea,select,[role=button],[data-solid],.b,.k-scroll,.scroll')) return;
      const [x, y] = at(e);
      if (x < r.x || y < r.y || x > r.x + r.w || y > r.y + r.h) return;
      this.finger = { id: e.pointerId, x, y, far: 0, since: this.time, last: this.time };
      this.turning.held = true; this.turning.speed = 0; this.turning.idle = 0;
    }, true);
    addEventListener('pointermove', (e) => {
      const f = this.finger;
      if (!f || f.id !== e.pointerId) return;
      const [x] = at(e), d = x - f.x;
      f.x = x; f.far += abs(d);
      if (f.far > 5) this.turning.by(d * 0.011, max(1 / 120, this.time - f.last));
      f.last = this.time;
      this.fresh = 1;
    }, true);
    const up = (e) => {
      const f = this.finger;
      if (!f || f.id !== e.pointerId) return;
      this.finger = null;
      this.turning.held = false;
      this.fresh = 1;
      if (e.type === 'pointerup' && f.far <= 8 && this.time - f.since < 0.5) this.hop();
    };
    addEventListener('pointerup', up, true);
    addEventListener('pointercancel', up, true);
  }
}

const WARM = new Color('#ffdf9e'), GREY = new Color('#8d95a8');

export const createFigure = (game) => new Figure(game);
if (MAX_BONES !== 20) throw new Error('figure: the rig has changed');
