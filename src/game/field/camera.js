// Placeholder camera: hangs behind the player.
export class CameraRig {
  constructor(game) { this.game = game; this.yaw = 0; this.pitch = -0.2; this.dist = 5; }
  update() {
    const { player: p, camera: c } = this.game;
    c.position.set(p.x - Math.sin(this.yaw) * this.dist, p.y + 2.6, p.z - Math.cos(this.yaw) * this.dist);
    c.lookAt(p.x, p.y + 1.2, p.z);
  }
  shot() { return Promise.resolve(); }
  release() { return Promise.resolve(); }
}
