// The first yaoguai of the party walks along: at the hero's side and a little behind, stopping and catching up by turns,
// out of his way; it sits down when he stands about and comes hopping when it was left behind.
import { actorDef } from '../actors.js';
import { bodyState, clamp, damp, moveBody, turnTo, wrap } from './steer.js';
import { WADE } from './ground.js';

const NEAR = 1.9, GO = 2.9; // m from the hero: it stops within NEAR of its place, starts again beyond GO
const SIDE = 1.3, SIDE_PORTRAIT = 0.95, BACK = 0.1; // its place beside him (m); closer in where the picture is narrow
const LOST = 17; // m: comes hopping from outside the picture
const _p = { x: 0, z: 0 };
const HOP = 0.55; // s a hop takes
const SIT = 6, SLEEP = 26; // s of standing about
const CRUMBS = 24, CRUMB = 0.8; // the hero's trail: number and spacing (m)
const TREAD = 1.1, TREAD_DEEP = 0.62, LAWN_DEEP = 0.85; // m, share
const LEGS = { turn: 8, accel: 16, depth: WADE + 0.05, slope: 1.3, arrive: 0.5 };

export class Companion {
  constructor(game) {
    this.game = game;
    this.actor = null;
    this.body = bodyState(0, 0);
    this.trail = new Float32Array(CRUMBS * 2);
    this.crumb = 0;
    this.side = 1;
    this.patch = { x: 0, z: 0, r: 0, k: 0 }; // of grass that lies down
    this.moving = false;
    this.idle = 0;
    this.hop = null;
    this.jump = { x0: 0, z0: 0, y0: 0, x1: 0, z1: 0, t: 0 };
    this.shown = true;
    this.size = 1;
    this.rides = false; // sits in the basket or the sidecar: ride.js moves it
    this.refresh();
  }

  get visible() { return this.shown; }
  set visible(on) {
    on = !!on;
    if (on === this.shown) return;
    this.shown = on;
    if (on && this.actor) this.snap();
  }

  /** After the party changed: the first of it is the one who walks along. */
  refresh() {
    const { game } = this, id = game.state?.party?.[0]?.id ?? null;
    if (id === (this.actor?.kind ?? null)) return;
    if (this.actor) { game.puffs?.pop(this.actor.x, this.actor.y, this.actor.z, 0.5); game.actors.remove(this.actor); }
    this.actor = id && actorDef(id) ? game.actors.add(id, { x: game.player.x, y: game.player.y, z: game.player.z }) : null;
    if (this.rides) { this.rides = false; if (game.ride?.kind) game.ride.seat(); }
    this.snap();
  }

  /** Right next to the hero, at once. */
  snap() {
    if (this.rides) return;
    const { actor: a, body: b, game } = this, { player: p } = game;
    this.trail.fill(NaN);
    if (!a) return;
    this.place(p.yaw, this.jump);
    b.x = this.jump.x1; b.z = this.jump.z1; b.yaw = p.yaw; b.speed = 0; b.stuck = 0;
    this.hop = null;
    this.idle = 0;
    this.moving = false;
    this.size = 0.2;
    this.write(game.ground.heightAt(b.x, b.z));
    a.speed = 0;
  }

  /** Into the basket or the sidecar, with the animation `anim`; carry() puts it there. */
  seat(anim) {
    const { actor: a } = this;
    if (!a) return;
    this.rides = true;
    this.hop = null;
    this.idle = 0;
    this.from = { x: a.x, y: a.y, z: a.z };
    a.look.yaw = a.look.pitch = 0;
    a.speed = 0;
    a.mood = 'calm';
    a.play(anim);
  }
  /** `sit(vehicle, actor)` puts it in its seat (models/vehicles.js); t: 0..1 of the hop into it. */
  carry(vehicle, sit, t) {
    const { actor: a, body: b, from: f } = this;
    if (!a) return;
    sit(vehicle, a);
    if (t < 1) {
      const e = t * t * (3 - 2 * t);
      a.x = f.x + (a.x - f.x) * e; a.z = f.z + (a.z - f.z) * e; a.y = f.y + (a.y - f.y) * e + Math.sin(Math.PI * t) * 0.9;
      a.scale = 1 + (a.scale - 1) * e;
    }
    b.x = this.wx = a.x; b.z = this.wz = a.z; b.yaw = a.yaw; b.speed = 0; b.stuck = 0;
    a.speed = 0;
  }
  /** Out again: hops to its place beside him. */
  unseat(quick = false) {
    const { actor: a, jump: j, body: b, game } = this;
    this.rides = false;
    if (!a) return;
    a.scale = 1;
    a.ride = null;
    a.mood = 'calm';
    a.play('idle');
    if (quick) { this.snap(); return; }
    this.place(game.player.yaw, j);
    j.x0 = b.x; j.z0 = b.z; j.y0 = a.y; j.t = 0;
    this.hop = j;
    this.wx = a.x; this.wz = a.z;
  }

  /** Its place beside the hero: on the side it is on, on open ground. */
  place(yaw, out) {
    const { player: p, ground, rig } = this.game, s = Math.sin(yaw), c = Math.cos(yaw), wide = rig?.portrait ? SIDE_PORTRAIT : SIDE;
    for (let i = 0; i < 3; i++) {
      const side = i === 1 ? -this.side : i === 2 ? 0 : this.side;
      out.x1 = p.x + c * wide * side - s * (i === 2 ? 1.4 : BACK); out.z1 = p.z - s * wide * side - c * (i === 2 ? 1.4 : BACK);
      if (!ground.push(out.x1, out.z1, _p, LEGS.depth) && Math.abs(ground.heightAt(out.x1, out.z1) - p.y) < 1.4) { if (i === 1) this.side = side; return; }
    }
    ground.push(out.x1, out.z1, _p, LEGS.depth);
    out.x1 = _p.x; out.z1 = _p.z;
  }

  write(y) {
    const { actor: a, body: b } = this;
    a.x = this.wx = b.x; a.z = this.wz = b.z; a.y = y;
    a.heading = a.yaw = b.yaw;
  }

  update(dt) {
    const { game, body: b, trail } = this, { player: p, ground } = game;
    if ((game.state?.party?.[0]?.id ?? null) !== (this.actor?.kind ?? null)) this.refresh();
    const a = this.actor;
    if (!a) return;
    a.visible = this.shown;
    if (this.rides) { this.size = a.fade = 1; this.trail.fill(NaN); return; }
    if (!this.shown || game.mode === 'battle') { a.speed = 0; this.moving = false; this.hop = null; return; } // the stage may borrow the actor
    if (a.x !== this.wx || a.z !== this.wz) { b.x = a.x; b.z = a.z; b.yaw = a.yaw; b.speed = 0; }
    this.size += (1 - this.size) * damp(dt, 0.12);
    a.fade = this.size > 0.995 ? 1 : this.size;

    // The hero's trail, for the way around corners.
    const c = this.crumb * 2;
    if (!(Math.hypot(p.x - trail[c], p.z - trail[c + 1]) < CRUMB)) { this.crumb = (this.crumb + 1) % CRUMBS; trail[this.crumb * 2] = p.x; trail[this.crumb * 2 + 1] = p.z; }

    const dx = p.x - b.x, dz = p.z - b.z, d = Math.sqrt(dx * dx + dz * dz);
    if (this.hop) return this.fly(dt);
    if (d > LOST || b.stuck > 1.6 || Math.abs(p.y - a.y) > 9) return this.leap();

    const s = Math.sin(p.yaw), k = Math.cos(p.yaw), walk = p.speed;
    // Which side it is on, looking along his way: changes only when it is clearly on the other one.
    const across = -dx * k + dz * s, ahead = -(dx * s + dz * k);
    if (Math.abs(across) > 0.9) this.side = across > 0 ? 1 : -1;
    this.place(p.yaw, this.jump);
    let gx = this.jump.x1, gz = this.jump.z1, want = 0;
    const off = Math.hypot(gx - b.x, gz - b.z);
    const inWay = walk > 0.5 && ahead > 0 && ahead < 2.8 && Math.abs(across) < 0.85;
    if (inWay) { // he walks towards it: aside, quickly
      gx = p.x + k * 1.7 * this.side + s * (ahead + 0.4); gz = p.z - s * 1.7 * this.side + k * (ahead + 0.4);
      want = Math.max(3.4, walk * 0.9);
      this.moving = true;
    } else {
      if (off > GO || (walk > 0.5 && off > 1.5)) this.moving = true;
      else if (walk < 0.3 && (off < 0.35 || d < NEAR)) this.moving = false;
      if (this.moving) want = clamp(walk * 0.96 + (off - 0.7) * 1.7, 1.2, Math.max(9.4, game.ride?.kind ? 12 : 0)); // behind a rider it gallops
      if (off > 2.5 && ground.sight(b.x, a.y + 0.5, b.z, p.x, p.y + 0.8, p.z, false) < 0.98) { // a house in between: along the trail
        let best = Infinity;
        for (let i = 0; i < CRUMBS; i++) { // the newest crumb it can see
          const j = (this.crumb - i + CRUMBS) % CRUMBS, x = trail[j * 2], z = trail[j * 2 + 1];
          if (!(x === x)) break;
          if (ground.sight(b.x, a.y + 0.5, b.z, x, ground.heightAt(x, z) + 0.6, z, false) < 1) continue;
          best = i; gx = x; gz = z;
          break;
        }
        want = best < Infinity ? 7.6 : want;
      }
    }
    moveBody(b, ground, gx, gz, want, dt, LEGS);
    if (d < 0.62 && d > 1e-3) { b.x -= (dx / d) * (0.62 - d) * 0.4; b.z -= (dz / d) * (0.62 - d) * 0.4; } // never inside of him
    const y = ground.heightAt(b.x, b.z);
    if (b.speed < 0.25) {
      const to = Math.atan2(dx, dz), out = Math.abs(wrap(to - b.yaw));
      if (out > 0.6 || this.turning) { b.yaw = turnTo(b.yaw, to, 4 * dt); this.turning = out > 0.12; }
    }
    this.write(a.y + (y - a.y) * damp(dt, 0.045));
    a.speed = Math.min(b.speed, 9);
    this.pass(dt, walk < 0.3 && b.speed < 0.25);
    this.tread(dt);
    const look = wrap(Math.atan2(dx, dz) - b.yaw), awake = a.anim !== 'sleep' && Math.abs(look) < 1.9;
    a.look.yaw += ((awake ? clamp(look, -1, 1) * (b.speed > 1 ? 0.35 : 1) : 0) - a.look.yaw) * damp(dt, 0.16);
    a.look.pitch += ((awake && b.speed < 1 ? clamp((p.y + 1.35 - y - 0.4) / Math.max(d, 1), -0.2, 0.7) : 0) - a.look.pitch) * damp(dt, 0.16);
    return undefined;
  }

  /**
   * The grass lies down around it and towards the lens, or nobody would see it; in a talk, on the lawn the story wants
   * (story.lawn: { x, z, r }). One patch for all: it rises before it goes elsewhere. The stage has the same for its fights.
   */
  tread(dt) {
    const { stage, camera, ground, story } = this.game, { actor: a, patch: t } = this, lawn = story?.lawn;
    if (!stage?.press) return;
    if (stage.active || stage.pressed.k > 0) { t.k = 0; return; }
    const x = lawn ? lawn.x : a.x, z = lawn ? lawn.z : a.z, r = lawn ? lawn.r : TREAD, there = Math.hypot(x - t.x, z - t.z) < 0.6 + (lawn ? 0 : a.speed * 0.1) && Math.abs(r - t.r) < 0.6;
    if (there || t.k < 0.03) { t.x = x; t.z = z; t.r = r; }
    const to = there && ground.surfaceAt(x, z) === 'grass' ? (lawn ? LAWN_DEEP : TREAD_DEEP) : 0;
    t.k += (to - t.k) * damp(dt, to ? 0.25 : 0.12);
    const dx = camera.position.x - t.x, dz = camera.position.z - t.z, lane = (lawn ? 0.9 : Math.min(1, 1.6 / (Math.hypot(dx, dz) || 1)));
    stage.press(t.x, t.z, t.r, t.k, dx * lane, dz * lane);
  }

  /** Standing about: looks up at him, hops once, sits, falls asleep. */
  pass(dt, rest) {
    const { actor: a } = this, was = this.idle;
    this.idle = rest && this.game.mode === 'field' ? this.idle + dt : 0;
    const at = (t) => was < t && this.idle >= t;
    if (!this.idle) { if (was >= 2.5) { a.play('idle'); a.mood = 'calm'; } return; }
    if (at(2.5)) { a.mood = 'happy'; a.play('happy', { duration: 1.4 }); }
    if (at(SIT)) { a.mood = 'calm'; a.play('down'); }
    if (at(SLEEP)) { a.mood = 'closed'; a.play('sleep'); }
  }

  /** Left behind: comes in an arc from behind the camera's side of the hero. */
  leap() {
    const { game, jump: j, body: b, actor: a } = this, { player: p, rig, ground } = game;
    this.place(p.yaw, j);
    const yaw = (rig?.yaw ?? p.yaw) + Math.PI + this.side * 0.55, far = 5.5;
    j.x0 = p.x + Math.sin(yaw) * far; j.z0 = p.z + Math.cos(yaw) * far;
    j.y0 = Math.max(ground.heightAt(j.x0, j.z0), p.y - 1);
    j.t = 0;
    b.speed = 0; b.stuck = 0;
    if (a.anim !== 'idle') a.play('idle');
    this.hop = j;
    this.fly(0);
  }

  fly(dt) {
    const { jump: j, body: b, actor: a, game } = this, { player: p } = game;
    this.place(p.yaw, j); // he goes on meanwhile
    const t = Math.min(1, (j.t += dt / HOP)), y1 = game.ground.heightAt(j.x1, j.z1);
    b.x = j.x0 + (j.x1 - j.x0) * t; b.z = j.z0 + (j.z1 - j.z0) * t;
    b.yaw = Math.atan2(j.x1 - j.x0, j.z1 - j.z0);
    this.write(j.y0 + (y1 - j.y0) * t + 4 * 1.5 * t * (1 - t));
    a.speed = 4;
    if (t < 1) return;
    this.hop = null;
    b.speed = p.speed;
    game.puffs?.dust(b.x, a.y, b.z, 5);
    game.audio.sfx('land', { x: b.x, y: a.y, z: b.z, gain: 0.5, pitch: 1.5 });
  }
}

