// Everybody who moves in the game: the hero, townspeople and yaoguai (docs/daoshi/contract.md, "Actors").
//
// A kind of actor is a definition: { id, size, height, radius, far, model(level) -> { mesh, rig }, pose(out, a) }.
// The model is a PolyMesh whose vertices sit on bones (src/assets/animals-kit.js: makeRig, onBone); pose() writes
// the 16 channels of the rig for the state `a` of an actor and may set BODY (lift, pitch, roll).
// All kinds share one lit program and one shadow program; every kind costs one draw per detail level in use.
import { Frustum, Group, Matrix4, Vector3 } from 'three';
import { CHANNELS } from '../assets/animals-kit.js';
import { SHADOW_LAYERS } from '../render/order.js';
import { sceneUniforms } from '../render/scene.js';
import { CreatureSpecies, outside } from '../world/wildlifeRender.js';
import { writeTransform } from '../world/wildlifePoses.js';

/** Whole-body motion a pose may add: metres up, radians nose up, radians to its left, and squash (1 = none). */
export const BODY = { lift: 0, pitch: 0, roll: 0, squash: 1 };

const DEFS = new Map();
/** Registers a kind of actor; models/index.js imports every file that does so. */
export function defineActor(def) {
  for (const k of ['id', 'size', 'height', 'radius', 'model', 'pose']) if (def[k] === undefined) throw new Error(`defineActor: "${def.id}" has no ${k}`);
  DEFS.set(def.id, { far: 90, ...def });
  return def;
}
export const actorDef = (id) => DEFS.get(id);
export const actorIds = () => [...DEFS.keys()];

let serial = 0;
const BLEND = 0.16; // s, cross-fade between animations
const TURN = 12; // 1/s, how quickly an actor turns to its heading

/** One actor. Set x, y, z, heading and speed; play() starts an animation. Everything else is upkeep. */
export class Actor {
  constructor(def, { x = 0, y = 0, z = 0, yaw = 0, scale = 1 } = {}) {
    this.def = def;
    this.kind = def.id;
    this.id = ++serial;
    this.x = x; this.y = y; this.z = z;
    this.yaw = this.heading = yaw; // 0 looks along +Z, growing towards +X
    this.scale = scale;
    this.visible = true;
    this.castShadow = true;
    this.speed = 0; // m/s along the heading: drives the gait
    this.phase = 0; // gait cycles since the start (pose() decides what a cycle is: def.stride metres)
    this.seed = (this.id * 0.61803) % 1;
    this.look = { yaw: 0, pitch: 0 }; // where the head turns, relative to the body
    this.mood = 'calm'; // face: calm | happy | angry | hurt | closed
    this.flash = 0; // 1 = white, fades by itself
    this.fade = 1; // size factor for appearing and leaving (0..1)
    this.anim = 'idle';
    this.animTime = 0;
    this.animSpeed = 1;
    this.after = 'idle';
    this.duration = Infinity;
    this.onDone = null;
    this.pose = new Float32Array(CHANNELS);
    this.from = new Float32Array(CHANNELS);
    this.blend = 1;
    this.time = this.seed * 20;
    this.body = { lift: 0, pitch: 0, roll: 0, squash: 1 };
    this.bodyFrom = { ...this.body };
  }

  /** play('attack', { duration: 0.6, then: 'idle' }) -> Promise that resolves when it is over (loops: at once). */
  play(anim, { duration = Infinity, then = 'idle', speed = 1, restart = true } = {}) {
    if (this.anim === anim && !restart) return Promise.resolve();
    this.onDone?.();
    this.onDone = null;
    this.from.set(this.pose);
    Object.assign(this.bodyFrom, this.body);
    this.blend = 0;
    this.anim = anim; this.animTime = 0; this.animSpeed = speed; this.duration = duration; this.after = then;
    return duration === Infinity ? Promise.resolve() : new Promise((done) => { this.onDone = done; });
  }

  faceTo(x, z) { this.heading = Math.atan2(x - this.x, z - this.z); return this; }

  step(dt) {
    this.time += dt;
    this.animTime += dt * this.animSpeed;
    this.phase += (this.speed * dt) / (this.def.stride ?? this.def.height);
    this.flash = Math.max(0, this.flash - dt * 4);
    let d = (this.heading - this.yaw) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
    this.yaw += d * (1 - Math.exp(-dt * TURN));
    if (this.animTime >= this.duration) {
      const done = this.onDone;
      this.onDone = null;
      this.play(this.after);
      done?.();
    }
    BODY.lift = BODY.pitch = BODY.roll = 0; BODY.squash = 1;
    this.pose.fill(0);
    this.def.pose(this.pose, this);
    this.blend = Math.min(1, this.blend + dt / BLEND);
    const k = this.blend * this.blend * (3 - 2 * this.blend), b = this.body, f = this.bodyFrom;
    if (k < 1) for (let i = 0; i < CHANNELS; i++) this.pose[i] = this.from[i] + (this.pose[i] - this.from[i]) * k;
    b.lift = f.lift + (BODY.lift - f.lift) * k; b.pitch = f.pitch + (BODY.pitch - f.pitch) * k;
    b.roll = f.roll + (BODY.roll - f.roll) * k; b.squash = f.squash + (BODY.squash - f.squash) * k;
  }
}

const _frustum = new Frustum(), _m = new Matrix4(), _eye = new Vector3(), _n = new Vector3();

const NIGHT = 1.1, LAMP = [2.3, 1.5, 0.5];
const FILL = [0.62, 0.5, 0.36]; // warm light of the bright ground on the side of a figure that is away from the sun, by day
/** The layer (WorldMap.layer) that draws all actors: map.layer((ctx) => (game.actors = new ActorLayer(ctx))). */
export class ActorLayer {
  constructor({ terrain, env = null, mobile = false }) {
    this.name = 'actors';
    this.terrain = terrain;
    this.mobile = mobile;
    this.list = [];
    this.kinds = new Map();
    this.object = new Group();
    this.object.name = 'actors';
    this.object.matrixAutoUpdate = false;
    this.shadow = env?.sun?.shadow ?? null;
    this.casters = this.shadow ? [SHADOW_LAYERS.near, SHADOW_LAYERS.mid].slice(0, mobile ? 1 : 2) : [];
    this.detail = 1;
    this.ground = null; // game.ground: knows the bridges, the terrain does not
    this.dark = 0; // 0 by day .. 1 at night: figures are lifted out of it, in the colour of the lamps where there are any
    this.lamp = null; // (x, z) -> 0..1 how much lamplight there is
    this.shadow?.casters?.push((cascade, { planes }) => {
      for (const s of this.kinds.values()) s.cast(cascade, planes, this.mobile ? 26 : cascade ? 90 : 40);
    });
  }

  /** Builds the models of a kind (tens of ms): do it while loading. */
  prepare(id) {
    let s = this.kinds.get(id);
    if (s) return s;
    const def = DEFS.get(id);
    if (!def) throw new Error(`unknown actor "${id}" (known: ${actorIds().join(', ')})`);
    s = new CreatureSpecies(id, { size: def.size, far: def.far * (this.mobile ? 0.75 : 1), capacity: def.capacity ?? 24, mobile: this.mobile, casters: this.casters, build: def.model });
    s.setDetail(this.detail);
    for (const m of s.meshes) { m.name = `actor:${id}`; this.object.add(m); }
    this.kinds.set(id, s);
    return s;
  }

  add(id, opts = {}) {
    this.prepare(id);
    const a = new Actor(DEFS.get(id), opts);
    if (opts.y === undefined) a.y = this.terrain.heightAt(a.x, a.z);
    this.list.push(a);
    return a;
  }

  remove(actor) {
    const i = this.list.indexOf(actor);
    if (i >= 0) this.list.splice(i, 1);
    actor.onDone?.();
    actor.onDone = null;
  }

  update(camera, dt) {
    camera.updateMatrixWorld();
    _eye.setFromMatrixPosition(camera.matrixWorld);
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_m, camera.coordinateSystem, camera.reversedDepth);
    for (const s of this.kinds.values()) s.begin();
    const sun = sceneUniforms.uSunDir.value, flat = Math.hypot(sun.x, sun.z) || 1, day = 1 - this.dark;
    for (const a of this.list) {
      const s = this.kinds.get(a.kind), far = s.far * s.detail;
      const d = Math.hypot(a.x - _eye.x, a.y - _eye.y, a.z - _eye.z);
      if (d > far && !a.onDone) continue;
      a.step(dt);
      if (!a.visible || a.fade <= 0.01 || d > far || s.n >= s.capacity) continue;
      const k = a.scale * a.fade, r = a.def.height * k * 0.8, y = a.y + a.body.lift * k;
      const seen = !outside(_frustum.planes, a.x, y + r * 0.6, a.z, r);
      if (!seen && (!a.castShadow || d > 45)) continue;
      const o = s.n * 16, q = Math.sqrt(1 / a.body.squash);
      s.pose.set(a.pose, o);
      // People stand upright on a slope, low bodies follow it.
      (this.ground ?? this.terrain).normalAt(a.x, a.z, _n);
      const lean = a.def.lean ?? 0.5;
      _n.x *= lean; _n.z *= lean; _n.normalize();
      writeTransform(s.matrix, o, a.x, y, a.z, a.yaw, _n.x, _n.y, _n.z, a.body.pitch, a.body.roll, k * q, k * a.body.squash, k * q);
      const t = s.n * 3, f = 1 + a.flash * 2.2 + this.dark * NIGHT, l = this.dark > 0 && this.lamp ? this.dark * this.lamp(a.x, a.z) : 0;
      const b = day * this.fill(a, _eye, sun, flat, dt);
      s.tint[t] = f + l * LAMP[0] + b * FILL[0]; s.tint[t + 1] = f + l * LAMP[1] + b * FILL[1]; s.tint[t + 2] = f + l * LAMP[2] + b * FILL[2];
      s.add(a.x, y + r * 0.6, a.z, r, d, seen);
    }
    for (const s of this.kinds.values()) s.commit();
  }

  /** 0..1: how much of what the lens sees of `a` lies in shade: it looks against the sun, or something keeps the sun off. */
  fill(a, eye, sun, flat, dt) {
    const dx = a.x - eye.x, dz = a.z - eye.z, d = Math.hypot(dx, dz) || 1;
    if (d > 26) return 0;
    if (!((a.shadeIn -= dt) > 0)) { // looked at now and then
      a.shadeIn = 0.35 + a.seed * 0.2;
      const y = a.y + a.def.height * a.scale * 0.8, g = this.ground, free = g?.sight ? Math.min(g.sight(a.x, y, a.z, a.x + sun.x * 14, y + sun.y * 14, a.z + sun.z * 14), g.trunk ? g.trunk(a.x, a.z, a.x + (sun.x / flat) * 5, a.z + (sun.z / flat) * 5) : 1) : 1;
      a.shadeTo = free < 1 || this.soft?.(a.x + sun.x * 4, a.z + sun.z * 4, 0.8 + sun.y * 4) ? 1 : 0;
      a.shade ??= a.shadeTo;
    }
    a.shade += (a.shadeTo - a.shade) * Math.min(1, dt * 4);
    const against = ((dx * sun.x + dz * sun.z) / (d * flat)) * 0.75 + 0.25;
    return Math.max(a.shade, Math.min(1, Math.max(0, against)));
  }

  setDetail(d) {
    this.detail = d;
    for (const s of this.kinds.values()) s.setDetail(Math.max(0.8, d));
  }

  dispose() { for (const s of this.kinds.values()) s.dispose(); }
}
