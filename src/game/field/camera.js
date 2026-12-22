// The camera: hangs behind the hero, swings round slowly by itself, gives way to walls and hills; or shows what a
// story or the battle stage wants to be seen (shot, track, release).
//
// yaw: heading of the view like an actor's (0 looks along +Z, growing towards +X); pitch: up is positive.
import { clamp, damp, wrap } from './steer.js';

export const VIEW = Object.freeze({
  dist: 5, distPortrait: 5.8, near: 2.6, far: 8.5, // m behind the hero; the mouse wheel changes it
  head: 1.3, // height of the point it turns about (m above the feet)
  raise: 0.08, raisePortrait: 0.045, // rad the view is tilted up, so that the hero stands below the middle
  pitch: -0.26, pitchMin: -1.15, pitchMax: 0.62,
  follow: 0.075, followY: 0.16, lagMax: 0.75, // time constants (s) and largest lag (m) of the turning point
  align: 1.15, alignTouch: 1.7, // rad/s at most when it swings behind the hero by itself
  hands: 1.1, handsTouch: 0.7, // s after the last look until it does so
  size: 0.24, // half width of the space it keeps free around itself (m)
  out: 0.55, wait: 0.15, // s time constant of going out again, and the pause before
  runFov: 3.5,
  ride: { back: 1.06, far: 0.3, fov: 6.5, lead: 1.5, pitch: 0.05 }, // on wheels: how far it hangs back, share more at full speed, degrees wider, m ahead, rad flatter
});
const RAYS = [[0, 0], [1, 0.3], [-1, 0.3], [0, 1], [0, -0.8]]; // offsets of the feelers in units of VIEW.size
const WHISKERS = [0.3, -0.3]; // rad: walls that are about to come in between are met softly

const ASIDE = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.9, -1.9]; // rad: where to look for room when a wall is right behind

const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);

export class CameraRig {
  constructor(game) {
    this.game = game;
    this.yaw = game.player?.yaw ?? 0;
    this.pitch = VIEW.pitch;
    this.zoom = 1;
    this.dist = VIEW.dist; // how far it is now
    this.reach = VIEW.dist; // ... and would be with nothing in the way
    this.lift = 0; // rad it rises over ground behind the hero
    this.tight = 0; // 0..1 how much walls press it
    this.side = 1; // which way it slides along a wall
    this.behind = false; // a trunk right behind the hero hides him
    this.hold = 0; // s since the last look by hand
    this.clear = 0; // s since something last pressed
    this.px = this.py = this.pz = 0; // the point it turns about
    this.fov0 = game.engine?.fov ?? 50;
    this.fov = 0; // widening while running
    this.dipV = this.dipY = 0;
    this.shakeK = this.time = 0;
    this.view = { from: [0, 0, 0], at: [0, 0, 0], fov: this.fov0 }; // the follow view of this frame
    this.now = { from: [0, 0, 0], at: [0, 0, 0], fov: this.fov0 }; // what is shown
    this.old = { from: [0, 0, 0], at: [0, 0, 0], fov: this.fov0 }; // where a blend started
    this.aim = { from: [0, 0, 0], at: [0, 0, 0], fov: this.fov0 }; // what shot() asked for
    this.source = null; // null: follow | 'shot' | function of track()
    this.t = 1; this.seconds = 0; this.done = null;
    this.snap(this.yaw);
  }

  /** True while the camera belongs to a story or a battle. */
  get busy() { return this.source !== null; }

  /** Straight behind the hero, or where there is room for it, without a blend: after a teleport or a cut. */
  snap(yaw = this.game.player.yaw) {
    const p = this.game.player;
    this.pitch = VIEW.pitch;
    this.px = p.x; this.py = p.y + VIEW.head; this.pz = p.z;
    this.yaw = this.roomy(yaw);
    this.hold = 9;
    this.lift = this.tight = this.fov = this.dipY = this.dipV = 0;
    this.snapped = true;
    if (this.source === null) { this.t = 1; this.finish(); }
  }

  /** `yaw`, or the nearest heading that has room for the lens behind the hero: no wall, no trunk, no leaves. */
  roomy(yaw) {
    let best = 0, to = yaw;
    for (const off of ASIDE) {
      const a = yaw + off, free = this.open(a, -VIEW.pitch, this.want()) * (this.leafy(a, -VIEW.pitch) ? 0.55 : 1);
      if (free > best + 0.6) { best = free; to = yaw + off; }
      if (best > 3.4) break;
    }
    return to;
  }

  /** Would the lens hang among leaves there? Bushes and crowns, as the fights know them (battle/place.js: hides). */
  leafy(yaw, e) {
    const { game: { actors, ground }, px, py, pz } = this, s = Math.sin(yaw) * Math.cos(e), c = Math.cos(yaw) * Math.cos(e);
    return !!actors?.soft && [1, 0.7].some((k) => { const d = this.want() * k, x = px - s * d, z = pz - c * d; return actors.soft(x, z, py + Math.sin(e) * d - ground.heightAt(x, z)); });
  }

  /** Goes to a place and looks at a point: { from: [x, y, z], at: [x, y, z], fov, seconds } -> Promise when it is there. */
  shot({ from, at, fov = this.fov0, seconds = 0.8, words = this.game.mode === 'talk' || this.game.mode === 'cut' }) {
    for (let i = 0; i < 3; i++) { this.aim.from[i] = from[i]; this.aim.at[i] = at[i]; }
    this.aim.fov = fov;
    // Words lie over the lower part of a wide picture: what it is about moves up, most of all on a phone held sideways.
    const { camera, isTouch } = this.game;
    if (words && camera.aspect > 1.2) this.aim.at[1] -= Math.hypot(at[0] - from[0], at[1] - from[1], at[2] - from[2]) * Math.tan((fov * Math.PI) / 360) * (isTouch ? 0.3 : 0.13);
    return this.blend('shot', seconds);
  }

  /** Every frame fn(dt) -> { from, at, fov }, until shot() or release(). */
  track(fn, { seconds = 0.6 } = {}) { return this.blend(fn, seconds); }

  /** Back behind the hero -> Promise. yaw: look that way from now on (default: about where it looks now). */
  release(seconds = 0.8, { yaw } = {}) {
    const { now } = this, p = this.game.player;
    if (this.source === null && yaw === undefined) return Promise.resolve();
    this.yaw = yaw ?? Math.atan2(now.at[0] - now.from[0], now.at[2] - now.from[2]);
    this.pitch = VIEW.pitch;
    this.px = p.x; this.py = p.y + VIEW.head; this.pz = p.z;
    this.yaw = this.roomy(this.yaw);
    this.hold = 0;
    this.dist = this.reach = this.want();
    return this.blend(null, seconds);
  }

  shake(k = 1) { this.shakeK = Math.max(this.shakeK, k); }

  /** The hero landed at `speed` m/s. */
  dip(speed) { this.dipV -= Math.min(1.4, speed * 0.16); }

  blend(source, seconds) {
    this.finish();
    const { now, old } = this;
    for (let i = 0; i < 3; i++) { old.from[i] = now.from[i]; old.at[i] = now.at[i]; }
    old.fov = now.fov;
    this.source = source;
    this.t = seconds > 0 ? 0 : 1;
    this.seconds = seconds;
    if (this.t === 1) return Promise.resolve();
    return new Promise((done) => { this.done = done; });
  }

  finish() { const d = this.done; this.done = null; d?.(); }

  get portrait() { return this.game.camera.aspect < 1; }
  want() { return (this.portrait ? VIEW.distPortrait : VIEW.dist) * this.zoom; }

  update(dt) {
    const { now, old, view } = this;
    this.time += dt;
    let to = view;
    if (this.source === null) this.follow(dt);
    else if (this.source === 'shot') to = this.aim;
    else to = this.source(dt) ?? this.aim;
    if (to !== this.aim && to !== view) { // remember it: a track that returns nothing keeps the last picture
      for (let i = 0; i < 3; i++) { this.aim.from[i] = to.from[i]; this.aim.at[i] = to.at[i]; }
      this.aim.fov = to.fov ?? this.fov0;
      to = this.aim;
    }
    if (this.t < 1) this.t = Math.min(1, this.t + dt / this.seconds);
    const k = ease(this.t);
    for (let i = 0; i < 3; i++) {
      now.from[i] = k < 1 ? old.from[i] + (to.from[i] - old.from[i]) * k : to.from[i];
      now.at[i] = k < 1 ? old.at[i] + (to.at[i] - old.at[i]) * k : to.at[i];
    }
    now.fov = old.fov + (to.fov - old.fov) * k;
    this.write(dt);
    if (this.t >= 1 && this.done) this.finish();
  }

  /** Works out this.view behind the hero. */
  follow(dt) {
    const { game, view } = this, { ground, player: p, input } = game, portrait = this.portrait, touch = game.isTouch;
    // Look by hand; the wheel zooms.
    const lx = game.mode === 'field' || game.mode === 'talk' ? input.look.x : 0, ly = game.mode === 'field' || game.mode === 'talk' ? input.look.y : 0;
    this.yaw = wrap(this.yaw - lx);
    this.pitch = clamp(this.pitch + ly, VIEW.pitchMin, VIEW.pitchMax);
    this.hold = lx || ly || input.looking ? 0 : this.hold + dt;
    if (input.zoom) this.zoom = clamp(this.zoom * (1 + input.zoom), VIEW.near / VIEW.dist, VIEW.far / VIEW.dist);

    // By itself: swings behind a hero who walks across the picture, and looks a little down a slope or up one.
    // On wheels it hangs further back, sees more and looks ahead, the faster the more; swept is how much by now.
    const wheels = !!game.ride?.kind && game.mode === 'field', fast = wheels ? clamp((p.speed - 4) / 12, 0, 1) : 0, soft01 = game.ride?.calm ? 0 : 1;
    this.swept = (this.swept ?? 0) + (fast - (this.swept ?? 0)) * (this.snapped ? 1 : damp(dt, 0.55));
    const speed = p.speed, hands = touch ? VIEW.handsTouch : VIEW.hands;
    if (this.hold > hands && speed > 0.8 && game.mode === 'field') {
      const off = wrap(p.yaw - this.yaw), side = Math.abs(off), in01 = clamp((this.hold - hands) / 0.8, 0, 1);
      const pull = side > 2.5 ? 0 : side > 1.9 ? (2.5 - side) / 0.6 : 1; // someone who walks towards the camera wants to
      const rate = (touch ? VIEW.alignTouch : VIEW.align) * Math.sin(Math.min(side, 1.57)) * pull * in01 * clamp(speed / 4.5, 0.3, wheels ? 1.6 : 1.3);
      this.yaw += Math.sign(off) * Math.min(side, rate * dt);
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw), fall = (ground.heightAt(p.x + s * 5, p.z + c * 5) - p.y) / 5;
      const pitch = VIEW.pitch + VIEW.ride.pitch * this.swept + clamp(fall * 0.55, -0.24, 0.16);
      this.pitch += (pitch - this.pitch) * damp(dt, 1.3) * in01;
    }

    const slide = Math.max(this.tight > 0.25 ? this.tight * 1.4 : 0, this.behind ? 1 : 0);
    if (slide > 0 && this.hold > hands) { // a wall or a tree in its back: it moves round to where there is room
      const e = -this.pitch, a = this.open(this.yaw + 0.5, e, 4), b = this.open(this.yaw - 0.5, e, 4);
      if (Math.abs(a - b) > 0.25) this.side = a > b ? 1 : -1;
      this.yaw += this.side * Math.min(1, slide) * 1.1 * dt;
    }

    // The point it turns about follows softly, up and down more softly still: no jitter on stairs.
    const ty = p.y + VIEW.head, snapped = this.snapped;
    this.snapped = false;
    const k = snapped ? 1 : damp(dt, VIEW.follow), ky = snapped ? 1 : damp(dt, VIEW.followY);
    const lead = VIEW.ride.lead * this.swept * soft01, tx = p.x + Math.sin(p.yaw) * lead, tz = p.z + Math.cos(p.yaw) * lead;
    this.px += (tx - this.px) * k; this.pz += (tz - this.pz) * k;
    this.py = clamp(this.py + (ty - this.py) * ky, ty - VIEW.lagMax, ty + VIEW.lagMax);
    const dx = this.px - tx, dz = this.pz - tz, lag = Math.sqrt(dx * dx + dz * dz);
    if (lag > VIEW.lagMax) { this.px = tx + (dx * VIEW.lagMax) / lag; this.pz = tz + (dz * VIEW.lagMax) / lag; }
    if (lag > 0.05 || lead > 0.05) { // never let the corner of a house come between them
      const f = ground.sight(p.x, ty, p.z, this.px, ty, this.pz, false);
      if (f < 1) { this.px = p.x + (this.px - p.x) * f * 0.8; this.pz = p.z + (this.pz - p.z) * f * 0.8; }
    }

    const wish = this.want() * (wheels ? VIEW.ride.back + VIEW.ride.far * this.swept : 1 + 0.08 * clamp((speed - 4.5) / 2.5, 0, 1)), want = this.reach += (wish - this.reach) * (snapped ? 1 : damp(dt, 0.4));
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    // Ground that rises behind the hero lifts the camera over it instead of pushing it into his neck.
    let up = 0;
    const e0 = -this.pitch;
    for (let i = 1; i <= 5; i++) {
      const s = (want * i) / 5, rise = ground.heightAt(this.px - sy * s, this.pz - cy * s) - p.y;
      if (rise > 0.2) up = Math.max(up, Math.atan2(rise + 1.15 - VIEW.head, s) - Math.max(e0, -0.12));
    }
    up = clamp(up, 0, 0.75);
    this.lift += (up - this.lift) * (snapped ? 1 : damp(dt, up > this.lift ? 0.16 : 0.5));

    // Walls: it rises and looks over the shoulder when there is no room, comes in at once and goes out slowly.
    const e = clamp(e0 + this.lift + this.tight * 0.42, -0.62, 1.25), py = this.py + this.tight * 0.4;
    const free = this.room(this.yaw, e, py, want, true);
    let soft = free;
    for (let i = 0; i < 2; i++) soft = Math.min(soft, Math.max(free * 0.6, this.room(this.yaw + WHISKERS[i], e, py, want, false) + 0.9));
    // A trunk between them: close to the lens it comes in past it; close to the hero it moves round when he stands there.
    const flat = want * Math.cos(e), tree = want * ground.trunk(this.px, this.pz, this.px - sy * flat, this.pz - cy * flat), past = want - tree < 2.6 && tree > 1.7;
    this.behind = tree < want && !past && speed < 1;
    if (tree < want && past) soft = Math.min(soft, tree - 0.35);
    const was = this.dist;
    if (free < this.dist) this.dist = free;
    if (soft < this.dist) { this.dist += Math.max((soft - this.dist) * damp(dt, 0.12), -13 * dt); this.clear = 0; }
    else if ((this.clear += dt) > VIEW.wait || snapped) this.dist += (soft - this.dist) * (snapped ? 1 : damp(dt, VIEW.out));
    if (free < was - 0.02) this.clear = 0;
    const press = clamp((2.6 - free) / 2, 0, 1);
    this.tight += (press - this.tight) * (snapped ? 1 : damp(dt, press > this.tight ? 0.12 : 0.6));

    const d = Math.max(0.3, this.dist), ce = Math.cos(e), x = this.px - sy * ce * d, z = this.pz - cy * ce * d;
    let y = py + Math.sin(e) * d;
    const least = Math.max(ground.heightAt(x, z), ground.waterAt(x, z)) + 0.32;
    if (y < least) y = least;
    // Aim: the turning point, tilted up a little so that the hero stands in the lower half and the way ahead shows.
    const tilt = (portrait ? VIEW.raisePortrait : VIEW.raise) * clamp(d / 3, 0, 1), ax = this.px - x, ay = py - y, az = this.pz - z, l = Math.sqrt(ax * ax + az * az) || 1e-3;
    const free01 = 1 - clamp(this.tight * 1.5 - 0.5, 0, 1), over = Math.max(this.pitch, -0.7) - 0.06; // pressed: over his head, not at his feet
    const a = clamp(over + (Math.atan2(ay, l) + tilt - over) * free01, -1.45, 1.45), reach = Math.max(1, Math.sqrt(l * l + ay * ay));
    view.from[0] = x; view.from[1] = y; view.from[2] = z;
    view.at[0] = x + (ax / l) * Math.cos(a) * reach; view.at[1] = y + Math.sin(a) * reach; view.at[2] = z + (az / l) * Math.cos(a) * reach;
    this.fov += ((clamp((speed - 5) / 2, 0, 1) * VIEW.runFov + VIEW.ride.fov * this.swept) * (wheels ? soft01 : 1) - this.fov) * damp(dt, 0.35);
    view.fov = this.fov0 + this.fov;
    const near = Math.sqrt((x - p.x) ** 2 + (y - ty) ** 2 + (z - p.z) ** 2);
    this.shown(this.t < 1 || near > 0.75);
  }

  /** The hero vanishes while the lens would be inside of him. */
  shown(on) {
    const a = this.game.player.actor;
    if (!on && a.visible) { a.visible = false; this.hid = a; } else if (on && this.hid) { this.hid.visible = true; this.hid = null; }
  }

  /** room() with trees. */
  open(yaw, e, want) { return Math.min(this.room(yaw, e, this.py, want, false), want * this.game.ground.trunk(this.px, this.pz, this.px - Math.sin(yaw) * want, this.pz - Math.cos(yaw) * want)); }

  /** Free distance behind the turning point in a direction (m), at most `want`. */
  room(yaw, e, py, want, wide) {
    const { ground } = this.game, { px, pz } = this, r = VIEW.size;
    const s = Math.sin(yaw), c = Math.cos(yaw), ce = Math.cos(e), se = Math.sin(e), reach = want + r;
    let best = 1;
    for (let i = 0; i < (wide ? RAYS.length : 1); i++) {
      const [u, v] = RAYS[i], ox = -c * u * r, oz = s * u * r, oy = v * r;
      best = Math.min(best, ground.sight(px + ox * 0.4, py + oy * 0.4, pz + oz * 0.4, px - s * ce * reach + ox, py + se * reach + oy, pz - c * ce * reach + oz, false)); // a post passes by like a trunk
    }
    return Math.max(0.25, Math.min(want, best * reach - r));
  }

  /** Puts this.now into the camera, with the shake and the dip of a landing. */
  write(dt) {
    const { now, game } = this, { camera, ground } = game;
    if (this.source !== null) this.shown(true);
    this.dipV += (-this.dipY * 190 - this.dipV * 22) * Math.min(dt, 0.03);
    this.dipY += this.dipV * Math.min(dt, 0.03);
    let sx = 0, sy = this.source === null ? this.dipY : 0;
    if (this.shakeK > 0.01) {
      const t = this.time * 34, k = this.shakeK * 0.09;
      sx = (Math.sin(t) + Math.sin(t * 1.7 + 1)) * k * 0.6; sy += (Math.sin(t * 1.3 + 2) + Math.sin(t * 2.1)) * k * 0.5;
      this.shakeK *= Math.exp(-dt * 6);
    } else this.shakeK = 0;
    const [x, y, z] = now.from, fx = now.at[0] - x, fz = now.at[2] - z, l = Math.sqrt(fx * fx + fz * fz) || 1;
    const ox = (-fz / l) * sx, oz = (fx / l) * sx;
    const least = Math.max(ground.heightAt(x, z), ground.waterAt(x, z)) + 0.2;
    camera.position.set(x + ox, Math.max(y, least) + sy, z + oz);
    camera.lookAt(now.at[0] + ox * 0.5, now.at[1] + sy * 0.6, now.at[2] + oz * 0.5);
    game.engine.fov = now.fov;
  }
}
