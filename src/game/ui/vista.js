// The living world behind the title: the temple above the valley with the camera drifting, and for the choice of a hero the
// two of them in front of the gate. Nothing of it exists without a renderer (tests, demo.html): then `live` is false.
import { P, project } from './hud.js';

/** from, at in metres of the map (data/places.js), fov as the rig wants it; drift: how far the lens wanders (right, up, seconds). */
export const TITLE = {
  wide: { from: [-111, 71, -214], at: [-80, 56.6, -150], fov: 51, drift: [2.4, 0.8, 64] },
  tall: { from: [-104, 72, -216], at: [-85, 57, -150], fov: 54, drift: [1.5, 0.6, 56] },
};
export const DAWN = 6.5, MORNING = 8; // o'clock, valley and gate; story.js sets its own when the game goes on
/**
 * In front of the gate, from between the feet of the two: back: how far the lens is, right: [lens, middle of the picture], up: height of
 * the middle, rise: how much higher the lens is. The master, who sweeps behind them, is seen beside them on wide screens.
 */
const GATE = { wide: { back: 5.9, right: [-0.1, -0.74], up: 0.88, rise: 0.4, fov: 31 }, land: { back: 5.7, right: [-0.1, -0.76], up: 0.78, rise: 0.4, fov: 31 }, tall: { back: 6.4, right: [0, 0], up: 0.6, rise: 0.7, fov: 31 } };
const STAND = { x: -94, z: -186.6, apart: 0.64 };

export class Vista {
  constructor(game) { this.game = game; this.pair = []; this.time = 0; this.slow = false; }
  get live() { return !!(this.game.rig?.track && this.game.actors?.add && this.game.camera); }
  get shape() { const { camera, app } = this.game; return camera.aspect < 1 ? 'tall' : (app?.clientHeight ?? 999) < 480 ? 'land' : 'wide'; }

  /** The temple and the valley. saved: whoever waits behind 继续 stands on the terrace. */
  valley(saved = null) {
    if (!this.live) return;
    const { game } = this, view = { from: [0, 0, 0], at: [0, 0, 0], fov: 46 }, start = game.time;
    this.part();
    if (saved?.hero) game.player?.setHero?.(saved.hero);
    game.setHour?.(DAWN);
    game.rig.track(() => {
      const v = TITLE[this.shape === 'tall' ? 'tall' : 'wide'], [side, up, seconds] = v.drift, t = this.slow ? 0 : ((game.time - start) / seconds) * Math.PI * 2;
      const dx = v.at[0] - v.from[0], dz = v.at[2] - v.from[2], l = Math.hypot(dx, dz), k = ((1 - Math.cos(t)) / 2) * side; // out and back, only towards the side without trees
      view.from[0] = v.from[0] - (dz / l) * k; view.from[2] = v.from[2] + (dx / l) * k; view.from[1] = v.from[1] + Math.sin(t) ** 2 * up;
      for (let i = 0; i < 3; i++) view.at[i] = v.at[i];
      view.fov = v.fov;
      return view;
    }, { seconds: 0 });
  }

  /** Both heroes at the gate, looking at whoever chooses. */
  gate(ids) {
    if (!this.live) return;
    const { game } = this, { actors } = game, view = { from: [0, 0, 0], at: [0, 0, 0], fov: 31 }, y = game.ground?.heightAt?.(STAND.x, STAND.z) ?? 58;
    this.part();
    if (game.player?.actor) game.player.actor.visible = false;
    game.setHour?.(MORNING);
    this.pair = ids.map((id, i) => { const a = actors.add(`hero-${id}`, { x: STAND.x + (i * 2 - 1) * STAND.apart, y: game.ground?.heightAt?.(STAND.x + (i * 2 - 1) * STAND.apart, STAND.z) ?? y, z: STAND.z, yaw: -(i * 2 - 1) * 0.1 }); a.id2 = id; return a; });
    game.rig.track(() => {
      const v = GATE[this.shape], { from, at } = view;
      from[0] = STAND.x + v.right[0]; at[0] = STAND.x + v.right[1]; at[1] = y + v.up; from[1] = at[1] + v.rise; at[2] = STAND.z; from[2] = STAND.z + v.back;
      view.fov = v.fov;
      return view;
    }, { seconds: 0 });
  }

  /** The chosen one waves, the other looks over. */
  choose(id) {
    for (const [i, a] of this.pair.entries()) {
      const me = a.id2 === id;
      a.mood = me ? 'happy' : 'calm';
      a.look.yaw = me ? 0 : (0.5 - i) * 1.1;
      if (me) a.play('wave', { duration: 1.6 }); else if (a.anim !== 'idle') a.play('idle');
    }
  }

  /** Off they go: the chosen one is glad. */
  cheer(id) { this.pair.find((a) => a.id2 === id)?.play('cheer', { duration: 1.5 }); }

  /** The figure on the screen, CSS px: { x (middle), top, feet, half }, or null when nobody stands there. */
  spot(i, w, h) {
    const a = this.pair[i], { camera } = this.game;
    if (!a || !project(camera, a.x, a.y, a.z, w, h)) return null;
    const { x, y: feet } = P;
    if (!project(camera, a.x, a.y + a.def.height * 1.06, a.z, w, h)) return null;
    return { x, top: P.y, feet, half: (feet - P.y) * 0.27 };
  }

  /** The two at the gate go, the player is there again. */
  part() {
    const { game } = this;
    for (const a of this.pair.splice(0)) game.actors.remove(a);
    if (game.player?.actor) game.player.actor.visible = true;
  }
}
