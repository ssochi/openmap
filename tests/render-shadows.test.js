// The kept far shadow cascade of the phones: how often it is drawn again and what it covers, over a camera
// path driven through the real Environment on a hilly, terraced ground.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { Environment } from '../src/render/environment.js';
import { sceneUniforms } from '../src/render/scene.js';
import { MOBILE_SHADOWS } from '../src/render/shadows.js';
import { resetShaderTier, setShaderTier } from '../src/render/tier.js';

const RAD = Math.PI / 180, FPS = 30;
/** Rolling hills with 14 m terrace steps. */
const ground = (x, z) => {
  const h = 26 + 16 * Math.sin(x * 0.011 + 1) * Math.cos(z * 0.009) + 5 * Math.sin(x * 0.037) * Math.sin(z * 0.031 + 2);
  return h + (Math.sin(x * 0.02 - z * 0.013) > 0.4 ? 14 : 0);
};

/** A phone world: step(pose) runs one frame and returns true when the far cascade was drawn. */
function phone({ time = 10, aspect = 390 / 844, fov = 70, shadowFar = 602 } = {}) {
  setShaderTier('mobile');
  const env = new Environment(new Scene(), { time, shadowFar });
  resetShaderTier();
  const { sun } = env, { shadow } = sun, camera = new PerspectiveCamera(fov, aspect, 0.12, 8000);
  const s = { env, shadow, camera, eye: { x: 0, z: 0, yaw: 0, pitch: 0, up: 1.7 }, far: 0, frames: 0 };
  sceneUniforms.uTime.value = 0;
  s.step = (d = {}) => {
    Object.assign(s.eye, d);
    const { x, z, yaw, pitch, up } = s.eye, dir = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    camera.position.set(x, ground(x, z) + up, z);
    if (s.eye.y !== undefined) camera.position.y = s.eye.y;
    camera.lookAt(camera.position.clone().add(dir));
    sceneUniforms.uTime.value += 1 / FPS;
    env.update(camera, null, { dir, altitude: camera.position.y - ground(x, z) });
    if (!shadow.needsUpdate) return false;
    shadow.needsUpdate = false;
    const redrawn = shadow.getViewportCount() === 2;
    shadow.updateMatrices(sun, camera);
    shadow.map ||= { width: shadow.mapSize.x * 2, scissor: { set() {} } };
    s.frames++;
    if (redrawn) s.far++;
    return redrawn;
  };
  /** Frames and far redraws of fn(). */
  s.count = (fn) => { const f = s.frames, n = s.far; fn(); return { frames: s.frames - f, far: s.far - n }; };
  for (let i = 0; i < 12; i++) s.step(); // the first pass creates the atlas, the second one keeps it
  return s;
}

/** Visible ground points inside the shadow distance: { points, covered (0..1), lost: what is missing }. */
function coverage({ camera, shadow }, nx = 15, ny = 24) {
  const [c0, c1] = shadow._cascadeData, eye = camera.position, p = new Vector3(), q = new Vector3();
  const forward = camera.getWorldDirection(new Vector3());
  let points = 0, covered = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const ray = new Vector3((i / (nx - 1)) * 1.98 - 0.99, (j / (ny - 1)) * 1.98 - 0.99, 0.5).unproject(camera).sub(eye).normalize();
    let t = 0;
    for (let step = 0.5; t < c1.y; t += step, step = Math.min(4, 0.5 + t * 0.02)) {
      p.copy(eye).addScaledVector(ray, t);
      if (p.y < ground(p.x, p.z)) break;
    }
    const depth = t * ray.dot(forward);
    if (t >= c1.y || depth >= c1.y) continue;
    points++;
    // As lighting.js reads them: each cascade counts where its blend weight is not zero.
    let ok = true;
    if (depth < c0.y) {
      q.copy(p).applyMatrix4(shadow.getMatrix(0));
      ok &&= q.x >= 0 && q.x <= 0.5 && q.y >= 0 && q.y <= 1 && q.z <= 1;
    }
    if (depth >= c0.z) {
      q.copy(p).applyMatrix4(shadow.getMatrix(1));
      ok &&= Math.max(Math.abs(q.x * 4 - 3), Math.abs(q.y * 2 - 1)) < 0.985 && q.z >= 0 && q.z < 1;
    }
    if (ok) covered++;
  }
  return { points, covered: points ? covered / points : 1 };
}
const assertCovered = (s, what) => {
  const c = coverage(s);
  assert.equal(c.covered, 1, `${what}: ${(c.covered * 100).toFixed(1)} % of ${c.points} visible ground points covered`);
  return c.points;
};

for (const [name, view] of [['portrait', {}], ['landscape', { aspect: 844 / 390, fov: 42 }]]) {
  test(`far phone cascade, ${name}: rarely redrawn, and the visible ground stays covered`, () => {
    for (const time of [8, 12, 17]) {
      const s = phone({ time, ...view }), at = (what) => `${what} at ${time} h`;
      let points = 0;
      const watch = (what, i) => { if (i % 15 === 0) points += assertCovered(s, at(what)); };

      // Turning and looking up and down on the spot: never.
      const turn = s.count(() => { for (let i = 0; i < 360; i++) { s.step({ yaw: i * RAD, pitch: Math.sin(i * 0.05) * 1.2 }); watch('turning', i); } });
      assert.deepEqual(turn, { frames: turn.frames, far: 0 }, at('turning'));

      // Running 11 m/s for 20 s in a wide curve: about once per 18 m.
      const run = s.count(() => {
        for (let i = 0; i < 600; i++) {
          const yaw = i * 0.004;
          s.step({ yaw, pitch: -0.1, x: s.eye.x + (Math.sin(yaw) * 11) / FPS, z: s.eye.z - (Math.cos(yaw) * 11) / FPS });
          watch('running', i);
        }
      });
      assert.ok(run.far >= 5 && run.far <= 16, `${at('running')}: ${run.far} / ${run.frames}`);

      // Taking off, flying 25 m/s nearly level at a constant height over the hills, looking around.
      const y0 = ground(s.eye.x, s.eye.z);
      const climb = s.count(() => { for (let i = 0; i < 120; i++) { s.step({ y: y0 + 2 + i * 0.8 }); watch('climbing', i); } });
      assert.ok(climb.far <= 6, `${at('climbing')}: ${climb.far}`);
      const fly = s.count(() => {
        for (let i = 0; i < 600; i++) {
          const yaw = 2.4 + i * 0.002;
          s.step({ yaw, pitch: -0.15 + 0.1 * Math.sin(i * 0.03), x: s.eye.x + (Math.sin(yaw) * 25) / FPS, z: s.eye.z - (Math.cos(yaw) * 25) / FPS });
          watch('flying', i);
        }
      });
      assert.ok(fly.far <= 32, `${at('flying')}: ${fly.far} / ${fly.frames}`);
      const hover = s.count(() => { for (let i = 0; i < 360; i++) { s.step({ yaw: i * RAD }); watch('turning in the air', i); } });
      assert.ok(hover.far <= 2, `${at('turning in the air')}: ${hover.far}`);
      const nod = s.count(() => { for (let i = 0; i < 300; i++) { s.step({ pitch: -0.75 + 0.75 * Math.cos(i * 0.06) }); watch('nodding', i); } });
      assert.ok(nod.far <= 6, `${at('nodding')}: ${nod.far}`);
      assert.ok(points > 5000);

      // Time flow at 0.2 h/s with a still camera: at most every 7th frame.
      s.step({ y: undefined, pitch: 0 });
      let hour = time;
      const flow = s.count(() => { for (let i = 0; i < 300; i++) { s.env.setTime((hour += 0.2 / FPS)); s.step(); watch('time flow', i); } });
      assert.ok(flow.far >= 10 && flow.far <= 300 / 7 + 6, `${at('time flow')}: ${flow.far} / ${flow.frames}`);
    }
  });
}

test('far phone cascade: the ground below a high camera is covered, whichever way it is turned', () => {
  for (const time of [8, 10, 12]) for (const [up, pitch] of [[100, -89], [150, -89], [150, -88], [200, -60], [150, -45], [260, -5], [600, -89]]) {
    const s = phone({ time });
    for (const yaw of [0, 1, 2.4, 4]) {
      s.step({ up, pitch: pitch * RAD, yaw });
      const [a, b, c] = s.shadow._cascadeSplits;
      assert.ok(a < b && b < c, `${up} m, ${pitch} deg: cascades in order (${[a, b, c].map((v) => v.toFixed(1))})`);
      for (const d of s.shadow._cascadeData) assert.ok(d.z < d.y, 'fade starts before the end');
      assert.ok(assertCovered(s, `${up} m, ${pitch} deg, yaw ${yaw}, ${time} h`) > 20);
    }
  }
});

test('far phone cascade: its range is capped, follows the detail knob, and shrinks back after a flight', () => {
  const s = phone(), base = MOBILE_SHADOWS.far, box = () => s.shadow._farPose.reach;
  assert.equal(box(), base);
  s.step({ up: 60, pitch: -0.05 });
  assert.ok(s.shadow.camera.far <= base * MOBILE_SHADOWS.highFar && s.shadow.camera.far > base, `${s.shadow.camera.far}`);
  assert.ok(box() > base);
  const landed = s.count(() => { for (let i = 0; i < 120; i++) s.step({ up: 1.7, x: i * 0.05 }); });
  assert.equal(box(), base, 'back to the walking box');
  assert.ok(landed.far <= 2);
  s.env.setShadowRange(140, 165); // detail knob at its floor
  assert.equal(s.step({ x: 7 }), true);
  assert.equal(box(), 165);
  s.step({ up: 60 });
  assert.ok(s.shadow.camera.far <= 165 * MOBILE_SHADOWS.highFar);
});
