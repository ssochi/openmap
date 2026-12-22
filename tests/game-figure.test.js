// The living picture behind menus (src/game/ui/figure.js) with a renderer that only counts: who stands there, when the world
// stands still and when it is asked for a new picture. How it looks is judged from pictures (tools/game-shot.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Color } from 'three';
import '../src/game/models/index.js';
import { ActorLayer } from '../src/game/actors.js';
import { YAO } from '../src/game/data/yao.js';
import { Engine } from '../src/game/engine.js';
import { Turn, arrive, cover, createFigure, defaultRect, restOf, viewHeight } from '../src/game/ui/figure.js';

const listeners = {};
globalThis.addEventListener ??= (type, fn) => { listeners[type] = fn; };

/** A game with an engine whose picture() and renderer count instead of drawing. */
function world({ w = 390, h = 844 } = {}) {
  const log = { taken: 0, world: 0, sim: 0, still: 0, draws: 0 }, canvas = { width: w, height: h };
  const renderer = {
    domElement: canvas, autoClear: true, capabilities: { maxSamples: 4 }, info: { reset() { log.draws = 0; }, render: { calls: 0, triangles: 0 } },
    getClearColor: (c) => c.set('#123456'), getClearAlpha: () => 1, setClearColor(c, a) { this.color = `#${new Color(c).getHexString()}`; this.alpha = a; }, clear() {}, compile() {},
    setRenderTarget(t) { this.target = t; }, getDrawingBufferSize: (v) => v.set(canvas.width, canvas.height), copyFramebufferToTexture() { log.taken++; },
    render() { log.draws++; }, setDrawingBufferSize(a, b, k) { canvas.width = a * k; canvas.height = b * k; }, setSize(a, b) { canvas.width = a; canvas.height = b; },
  };
  const app = { clientWidth: w, clientHeight: h };
  const engine = Object.assign(Object.create(Engine.prototype), {
    app, renderer, quality: 'mobile', mobile: true, guest: null, camera: { aspect: w / h, fov: 50, updateProjectionMatrix() {} }, fov: 50, sizeKey: null, dirty: true,
    drs: { scale: 1, detail: 1, range() {}, hold() {} }, level: { hold() {} }, world: { update() { log.world++; } }, detail() {}, picture() {}, pixelRatio: () => 2,
    onFrame() { log.sim++; }, onStill() { log.still++; },
  });
  const actors = new ActorLayer({ terrain: { heightAt: () => 0, normalAt: (x, z, v) => v.set(0, 1, 0) } });
  const game = { app, engine, actors, audio: { sfx() {} }, store: { setting: () => null } };
  game.figure = createFigure(game);
  return { game, figure: game.figure, engine, log, app, canvas, run: (s, dt = 1 / 30) => { for (let i = 0; i < Math.round(s / dt); i++) engine.frame(dt); } };
}

test('without a renderer nothing happens, quietly', () => {
  for (const game of [{}, { engine: null }, { engine: { app: {} } }]) {
    const f = createFigure(game);
    f.open({ backdrop: true }); f.show({ species: 'zaobeng', level: 3 }, { x: 0, y: 0, w: 10, h: 10 }); f.place(null); f.hop(); f.turn(1); f.prepare(); f.warm(); f.update(0.1); f.draw(0.1); f.hide();
    assert.equal(f.active, true);
    assert.equal(f.still, false);
    f.close(); f.close();
    assert.equal(f.active, false);
  }
});

test('the world is photographed once and stands still until the menu closes', () => {
  const { figure, log, run, canvas } = world();
  run(0.2);
  const sim = log.sim;
  figure.open({ backdrop: true });
  run(1);
  assert.equal(log.taken, 1);
  assert.equal(log.sim, sim + 1, 'one more frame, the one that is kept');
  assert.equal(log.world, sim + 1);
  assert.ok(log.still > 20, 'the interface goes on');
  assert.equal(canvas.width, 780, 'every pixel of the screen while nothing else is drawn');
  assert.equal(figure.needs(), false, 'without a figure nothing is drawn any more');
  figure.open({ backdrop: true });
  run(0.2);
  assert.equal(log.taken, 1, 'opening twice is opening once');
  figure.close();
  assert.equal(figure.active, false);
  run(0.5);
  assert.ok(log.sim > sim + 10);
  assert.equal(canvas.width, 390);
  assert.equal(figure.gone, 0, 'faded out and at rest');
});

test('turning the phone and losing the graphics ask for one new picture, without time passing', () => {
  const { figure, log, run, app } = world();
  figure.open(); figure.show({ species: 'weishan' });
  run(0.6);
  const sim = log.sim;
  [app.clientWidth, app.clientHeight] = [844, 390];
  figure.engine.dirty = true;
  run(1);
  assert.equal(log.taken, 2);
  assert.equal(log.sim, sim);
  assert.ok(figure.rect.x > 400, 'a figure without a rectangle finds the new place');
  figure.restored();
  run(0.3);
  assert.equal(log.taken, 3);
  assert.equal(log.sim, sim);
});

test('every yaoguai and both heroes stand there, in every mood, with few draws', () => {
  const { figure, log, run } = world();
  figure.open();
  for (const who of [...Object.keys(YAO).map((species) => ({ species })), { hero: 'mang' }, { hero: 'dong' }]) {
    for (const mood of ['calm', 'happy', 'sleepy', 'out', 'hurt', 'angry']) {
      figure.show({ ...who, mood, level: 8, unseen: mood === 'angry' }, { x: 0, y: 60, w: 390, h: 340 });
      run(0.5);
      const b = figure.body, kind = who.hero ? `hero-${who.hero}` : who.species;
      assert.equal(b.kind, kind);
      assert.ok(b.actor.pose.every(Number.isFinite));
      if (mood !== 'happy') { assert.equal(b.actor.anim, restOf(kind, mood).anim, `${kind} ${mood}`); assert.equal(b.actor.mood, restOf(kind, mood).face, `${kind} ${mood}`); }
      assert.ok(log.draws > 3 && log.draws <= 12, `${log.draws} draws`);
    }
  }
  assert.equal(log.taken, 1);
});

test('somebody else: one leaves, the next comes; a quick change of mind shows only the last', () => {
  const { figure, run } = world();
  figure.open(); figure.show({ species: 'zaobeng' }); run(0.5);
  const first = figure.body;
  figure.show({ species: 'zaobeng', mood: 'hurt' });
  assert.equal(figure.body, first, 'the same one stays');
  figure.show({ species: 'weishan' }); figure.show({ species: 'jieke' });
  run(0.4);
  assert.equal(figure.body.kind, 'jieke');
  figure.show({ hero: 'mang', mood: 'out' }); run(0.5);
  assert.deepEqual([figure.body.actor.anim, figure.body.actor.mood], ['sad', 'sad']);
  figure.show({ species: 'nobody' }); run(0.3);
  assert.equal(figure.body, null, 'an unknown one leaves the place empty');
  figure.show({ species: 'dudeng', unseen: true }); run(0.4);
  assert.equal(figure.body.veil, 1);
  figure.show({ species: 'dudeng' }); run(0.8);
  assert.equal(figure.body.veil, 0, 'comes to light');
});

test('a hop is for those who are well', () => {
  const { figure, run } = world();
  figure.open(); figure.show({ species: 'zaobeng', mood: 'out' }); run(0.5);
  figure.hop(); assert.equal(figure.body.actor.anim, 'down');
  figure.show({ species: 'zaobeng' }); figure.hop();
  assert.equal(figure.body.actor.anim, 'happy');
  run(1.4);
  assert.equal(figure.body.actor.anim, 'idle');
  assert.equal(figure.body.actor.mood, 'calm');
});

test('a hurt one hangs, and does not play about', () => {
  const { figure, run } = world();
  figure.open(); figure.show({ species: 'jieke', mood: 'hurt' });
  for (let i = 0; i < 30; i++) { run(0.4); assert.ok(figure.body.actor.pose.every((v) => Math.abs(v) < 1.2)); assert.equal(figure.body.slump, 1); }
  figure.show({ species: 'jieke' }); run(1.5);
  assert.ok(figure.body.slump < 0.01);
});

test('over the live world the game goes on', () => {
  const { figure, log, run, engine } = world();
  figure.open({ backdrop: false }); figure.show({ species: 'zaobeng', floor: false }, { x: 0, y: 100, w: 390, h: 300 });
  run(1);
  assert.equal(log.taken, 0);
  assert.equal(log.sim, 30);
  assert.equal(figure.still, false);
  assert.equal(engine.renderer.autoClear, true, 'the renderer is handed back as it was');
  assert.equal(engine.renderer.color, '#123456');
  assert.equal(engine.renderer.target, null);
});

test('turning follows the finger, swings on and comes back to the front', () => {
  const t = new Turn(-0.4);
  t.held = true;
  for (let i = 0; i < 10; i++) { t.by(0.2); t.update(1 / 60); }
  const at = t.at;
  assert.ok(Math.abs(at - 1.6) < 1e-6);
  t.held = false;
  t.update(1 / 60);
  assert.ok(t.at > at);
  for (let i = 0; i < 600; i++) t.update(1 / 60);
  assert.ok(Math.abs(t.at + 0.4) < 0.01 || Math.abs(t.at + 0.4 - Math.PI * 2) < 0.01, `${t.at}`);
});

test('places and measures', () => {
  for (const [w, h] of [[390, 844], [844, 390], [1280, 720], [320, 568]]) {
    const r = defaultRect(w, h);
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h);
    if (w < h) assert.ok(r.y + r.h < h * 0.55); else assert.ok(r.x > w / 2);
  }
  assert.deepEqual(cover(0.5, 0.5), [0, 0, 1, 1]);
  const [x, y, w, h] = cover(0.46, 2.16);
  assert.ok(x === 0 && w === 1 && Math.abs(h - 0.46 / 2.16) < 1e-9 && Math.abs(y - (1 - h) / 2) < 1e-9);
  assert.equal(arrive(1), 1);
  assert.ok(Math.abs(arrive(0)) < 1e-9 && Math.max(...Array.from({ length: 50 }, (_, i) => arrive(i / 50))) > 1.02);
  assert.ok(viewHeight(0.5, 0.5, 1) > 0.5 && viewHeight(0.5, 2, 1) > 2);
  assert.ok(0.46 / viewHeight(0.46, 0.4, 1) < 1 / viewHeight(1, 0.87, 1), 'small ones look a little smaller');
});
