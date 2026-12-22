// Placeholder input: keyboard only.
export class Input {
  constructor() {
    this.move = { x: 0, y: 0 }; this.look = { x: 0, y: 0 }; this.run = false; this.prompt = null; this.enabled = true;
    const down = this.down = new Set();
    addEventListener('keydown', (e) => down.add(e.code)); addEventListener('keyup', (e) => down.delete(e.code));
  }
  setPrompt(p) { this.prompt = p; }
  pressed() { return false; }
  update() {
    const d = this.down, k = (a, b) => (d.has(a) || d.has(b) ? 1 : 0);
    this.move.x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'); this.move.y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'); this.run = d.has('ShiftLeft');
  }
}
