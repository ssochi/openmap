// The paper crane that leads the way: it flies some metres ahead along steps and roads (field/route.js) towards what the
// story waits for, comes back to somebody who stands about or looks elsewhere, and is gone when the place is near.
// No three.js, no DOM.
import { Route } from '../field/route.js';

const FAR = 26, NEAR = 13; // m still to go: it comes, it goes
const AHEAD = 7.5, HIGH = 2.2; // m along the way, m above the ground
const LOST = 2.6, FETCH = 2.2; // s out of the picture or without a step until it comes to the hero; s it stays with him
const SPEED = 12, PULL = 4; // m/s at most, how eagerly it corrects
const GRAIN = 0.85; // m between two grains of gold behind it
const CELLS = 500; // of the map looked at per frame
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

export class Guide {
  constructor(game) {
    this.game = game;
    this.route = new Route(game.ground);
    this.actor = game.actors.add('prop-crane', { x: 0, y: 0, z: 0 });
    this.actor.visible = false;
    this.actor.scale = 2;
    this.at = { x: 0, z: 0, left: 0 };
    this.v = { x: 0, y: 0, z: 0 };
    this.reset();
  }

  /** Nowhere to go. */
  reset() {
    this.to = null;
    this.on = false;
    this.size = 0;
    this.best = Infinity; // the shortest way so far
    this.idle = 0; // s without coming nearer
    this.away = 0; // s it was not seen, or he did not move
    this.fetch = 0;
    this.beat = 0;
    this.actor.visible = false;
  }

  /** to: { x, z, late: s without progress until it shows itself } or null. */
  update(dt, to) {
    const { game, route } = this, { player: p } = game, field = game.mode === 'field';
    if (!to) { this.to = null; this.on = false; } else if (!this.to || Math.hypot(this.to.x - to.x, this.to.z - to.z) > 4) {
      this.to = { x: to.x, z: to.z };
      route.aim(to.x, to.z);
      this.best = Infinity;
      this.idle = 0;
    }
    if (this.to) {
      route.work(CELLS);
      const way = this.way = route.way(p.x, p.z);
      if (field) { this.idle += dt; if (way < this.best - 4) { this.best = way; this.idle = 0; } }
      if (this.on ? way < NEAR : way > FAR && way < Infinity && this.idle >= (to.late ?? 0)) this.on = !this.on;
    }
    this.fly(dt, field);
  }

  /** Far enough from the lens: a grain right before it would be a moon. */
  beyond(a) { const c = this.game.camera?.position; return !c || Math.hypot(a.x - c.x, a.z - c.z) > 8.5; }

  fly(dt, field) {
    const { actor: a, game, v } = this, { player: p, ground, rig } = game, want = this.on && field ? 1 : 0;
    if (Math.hypot(a.x - p.x, a.z - p.z) > 34) this.size = 0; // he is somewhere else altogether
    if (want && this.size === 0) { // unfolds beside him
      const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
      a.x = p.x + s * 1.6 + c * 0.8; a.z = p.z + c * 1.6 - s * 0.8; a.y = p.y + 1.2;
      v.x = v.z = 0; v.y = 1.5;
      this.away = 0; this.fetch = 1.2;
    }
    this.size = Math.max(0, Math.min(1, this.size + (want ? dt * 2.5 : -dt * 3)));
    a.visible = this.size > 0;
    a.fade = this.size;
    a.flash = 0.22 + 0.1 * Math.sin(this.beat * 0.4); // paper that lets the light through
    if (!a.visible) return;
    const next = this.on && this.route.next(p.x, p.z, AHEAD + (game.ride?.kind ? p.speed * 0.7 : 0), this.at);
    let gx = next ? next.x : a.x, gz = next ? next.z : a.z, high = HIGH;
    // Where one looks: a little in front of the hero, for a moment, then off it goes again.
    const yaw = rig?.yaw ?? p.yaw, off = Math.abs(wrap(Math.atan2(a.x - p.x, a.z - p.z) - yaw)), far = Math.hypot(a.x - p.x, a.z - p.z);
    this.away = off > 0.75 || p.speed < 0.4 || far > 16 ? this.away + dt : 0;
    if (this.away > LOST) { this.fetch = FETCH; this.away = -4; }
    if (p.speed > 2 && off < 0.75) this.fetch = Math.min(this.fetch, 0.3); // he follows
    if ((this.fetch -= dt) > 0) { gx = p.x + Math.sin(yaw + 0.3) * 3.4; gz = p.z + Math.cos(yaw + 0.3) * 3.4; high = 1.7; }
    const floor = Math.max(ground.heightAt(a.x, a.z), ground.heightAt(gx, gz), ground.waterAt?.(a.x, a.z) ?? -Infinity), gy = floor + high + Math.sin(this.beat * 0.17) * 0.16;
    const dx = gx - a.x, dy = gy - a.y, dz = gz - a.z, d = Math.hypot(dx, dz), pace = Math.min(Math.max(SPEED, p.speed + 6), d * 2.8) / Math.max(d, 1e-3), k = 1 - Math.exp(-dt * PULL);
    v.x += (dx * pace - v.x) * k; v.z += (dz * pace - v.z) * k; v.y += (dy * 2.4 - v.y) * k;
    a.x += v.x * dt; a.y = Math.max(a.y + v.y * dt, ground.heightAt(a.x, a.z) + 0.9); a.z += v.z * dt;
    const speed = Math.hypot(v.x, v.z), was = a.heading;
    if (speed > 0.7) a.heading = Math.atan2(v.x, v.z); else if (next) a.heading = Math.atan2(next.x - a.x, next.z - a.z);
    a.speed = 0;
    if ((this.trail = (this.trail ?? 0) + speed * dt) > GRAIN) { this.trail = 0; if (this.beyond(a)) game.puffs?.grain?.(a.x - Math.sin(a.heading) * 0.8, a.y + 0.45, a.z - Math.cos(a.heading) * 0.8); }
    a.bank = (a.bank ?? 0) + (Math.max(-0.5, Math.min(0.5, -wrap(a.heading - was) / Math.max(dt, 1e-3) * 0.12)) - (a.bank ?? 0)) * k;
    a.nose = Math.max(-0.4, Math.min(0.5, v.y * 0.16));
    a.flap = 0.55 + Math.min(0.45, speed * 0.06 + Math.max(0, v.y) * 0.3);
    a.beat = this.beat += dt * (7 + speed * 0.9);
  }
}
