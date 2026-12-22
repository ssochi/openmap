// Placeholder player: slides over the ground.
import { SPOTS } from '../data/places.js';
export class Player {
  constructor(game) { this.game = game; this.control = true; this.actor = game.actors.add('hero-mang', SPOTS.start); }
  get x() { return this.actor.x; } get y() { return this.actor.y; } get z() { return this.actor.z; } get yaw() { return this.actor.yaw; }
  teleport(x, z, yaw = 0) { const a = this.actor; a.x = x; a.z = z; a.y = this.game.ground.heightAt(x, z); a.yaw = a.heading = yaw; }
  update(dt) {
    const { input, rig } = this.game, a = this.actor, m = this.control ? input.move : { x: 0, y: 0 }, l = Math.hypot(m.x, m.y);
    a.speed = l ? (input.run ? 7 : 4.5) : 0;
    if (l) { const h = rig.yaw + Math.atan2(-m.x, m.y); a.heading = h; a.x += Math.sin(h) * a.speed * dt; a.z += Math.cos(h) * a.speed * dt; }
    a.y = this.game.ground.heightAt(a.x, a.z);
  }
}
