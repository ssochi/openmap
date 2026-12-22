// The kept shadow cascades (phones: the far one, desktop: all three): how often they are drawn again and what
// they cover, over a camera path driven through the real Environment on a hilly, terraced ground.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { Environment } from '../src/render/environment.js';
import { sceneUniforms } from '../src/render/scene.js';
import * as clock from '../src/render/timeofday.js';
import { FAR_REFIT, MOBILE_SHADOWS, NEAR_END, NEAR_REFIT, nearShadow, shadowUniforms } from '../src/render/shadows.js';
import { resetShaderTier, setShaderTier } from '../src/render/tier.js';

const RAD = Math.PI / 180, FPS = 30;
/** Rolling hills with 14 m terrace steps. */
const ground = (x, z) => {
  const h = 26 + 16 * Math.sin(x * 0.011 + 1) * Math.cos(z * 0.009) + 5 * Math.sin(x * 0.037) * Math.sin(z * 0.031 + 2);
  return h + (Math.sin(x * 0.02 - z * 0.013) > 0.4 ? 14 : 0);
};

/** A phone world: step(pose) runs one frame and returns true when the far cascade was drawn. */
function phone({ time = 10, aspect = 390 / 844, fov = 70, shadowFar = 602, ...options } = {}) {
  setShaderTier('mobile');
  const env = new Environment(new Scene(), { time, shadowFar, ...options });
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
  const n = shadow.count, data = shadow._cascadeData.slice(0, n), last = data[n - 1], eye = camera.position, p = new Vector3(), q = new Vector3();
  const forward = camera.getWorldDirection(new Vector3());
  let points = 0, covered = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const ray = new Vector3((i / (nx - 1)) * 1.98 - 0.99, (j / (ny - 1)) * 1.98 - 0.99, 0.5).unproject(camera).sub(eye).normalize();
    let t = 0;
    for (let step = 0.5; t < last.y; t += step, step = Math.min(4, 0.5 + t * 0.02)) {
      p.copy(eye).addScaledVector(ray, t);
      if (p.y < ground(p.x, p.z)) break;
    }
    const depth = t * ray.dot(forward);
    if (t >= last.y || depth >= last.y) continue;
    points++;
    // As lighting.js reads them: each cascade counts where its blend weight is not zero.
    let ok = true;
    data.forEach((c, k) => {
      if (depth >= c.y || (k && depth < data[k - 1].z)) return;
      q.copy(p).applyMatrix4(shadow.getMatrix(k));
      const side = Math.max(Math.abs((q.x * n - k) * 2 - 1), Math.abs(q.y * 2 - 1));
      ok &&= k < n - 1 ? side <= 1 && q.z <= 1 : side < 0.985 && q.z >= 0 && q.z < 1;
    });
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

test('far phone cascade: when the clock stops the shadows catch up with the sun, once', () => {
  for (const hour of [6.2, 8, 12, 17.8]) {
    const s = phone({ time: hour }), lag = () => s.shadow._farPose.sun.angleTo(s.env.sun.position);
    // The slider moves less than the tolerance, then the hand and the camera stay still.
    let h = hour, moving = 0;
    for (let i = 0; i < 4; i++) { s.env.setTime((h += 0.01)); if (s.step()) moving++; }
    assert.equal(moving, 0, `${hour} h: within the tolerance while it moves`);
    assert.ok(lag() > FAR_REFIT.sunRest && lag() < FAR_REFIT.sun);
    const rest = s.count(() => { for (let i = 0; i < 60; i++) s.step(); });
    assert.equal(rest.far, 1, `${hour} h: redrawn once`);
    assert.ok(lag() < 1e-6, `${hour} h: ${lag()} rad behind`);
    // The same while walking a few steps.
    s.env.setTime((h += 0.01));
    const walk = s.count(() => { for (let i = 0; i < 60; i++) s.step({ x: s.eye.x + 0.05 }); });
    assert.equal(walk.far, 1);
    assert.ok(lag() < 1e-6);
  }
});

/** As maps/bench-vista.js and maps/bench-night.js. */
const AUTHORED = {
  vista: { time: 9.2, sun: { elevation: 36, azimuth: 82 }, look: { fog: { color: '#7fabdd', density: 0.0011 } } },
  night: { time: 22.5, look: { sun: { elevation: 9, azimuth: 318 }, sky: { zenith: '#06202e' } } },
};

test('an authored sun gives way to the clock without racing', () => {
  const dir = new Vector3(), last = new Vector3();
  for (const [name, options] of Object.entries(AUTHORED)) {
    const env = new Environment(new Scene(), options), { elevation, azimuth } = options.sun ?? options.look.sun;
    assert.ok(Math.abs(env.look.sun.elevation - elevation) + Math.abs(env.look.sun.azimuth - azimuth) < 1e-9, `${name}: exact at its hour`);
    let lit = 0, top = 0, passes = 0;
    for (let h = 0; h <= 24; h += 0.05) {
      env.setTime(h);
      dir.copy(sceneUniforms.uSunDir.value);
      const { sun } = env.look;
      // The sun itself never needs more than 0.32 rad an hour.
      if (lit > 0.05 && sun.intensity > 0.05 && h > 0) { top = Math.max(top, dir.angleTo(last) / 0.05); passes++; }
      assert.ok(sun.elevation >= Math.min(elevation, clock.lookAtTime(h).sun.elevation) - 1e-9, `${name} ${h.toFixed(2)} h: not below the authored height`);
      last.copy(dir);
      lit = sun.intensity;
    }
    assert.ok(passes > 300 && top < 0.42, `${name}: ${top.toFixed(2)} rad per hour`);
  }
});

test('far phone cascade: time flow on a map with an authored sun', () => {
  for (const [name, options] of Object.entries(AUTHORED)) {
    const s = phone(options);
    for (let from = 0; from < 24; from += 1) {
      const key = clock.sunIsKey(from);
      if (key !== clock.sunIsKey(from + 1)) continue; // sun and moon change over
      s.env.setTime(from);
      for (let i = 0; i < 12; i++) s.step();
      let h = from;
      const flow = s.count(() => { for (let i = 0; i < 150; i++) { s.env.setTime((h += 0.2 / FPS)); s.step(); } });
      assert.ok(flow.far <= 150 / 7 + 1, `${name} from ${from} h: ${flow.far} / ${flow.frames}`);
    }
  }
});

/** A desktop world: step(pose) runs one frame and returns the cascades that were drawn. */
function desktop({ time = 10, aspect = 16 / 9, fov = 58, ...options } = {}) {
  const env = new Environment(new Scene(), { time, shadowFar: 602, ...options }), { sun } = env, { shadow } = sun;
  const camera = new PerspectiveCamera(fov, aspect, 0.12, 8000);
  const s = { env, shadow, camera, eye: { x: 0, z: 0, yaw: 0, pitch: 0, up: 1.7 }, drawn: [0, 0, 0], frames: 0, busiest: 0 };
  sceneUniforms.uTime.value = 0;
  s.step = (d = {}) => {
    Object.assign(s.eye, d);
    const { x, z, yaw, pitch, up } = s.eye, dir = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    camera.position.set(x, ground(x, z) + up, z);
    camera.lookAt(camera.position.clone().add(dir));
    camera.updateMatrixWorld();
    sceneUniforms.uTime.value += 1 / 60;
    env.update(camera, null, { dir, altitude: up });
    s.frames++;
    if (!shadow.needsUpdate) return [];
    // As the renderer: the count is read before the matrices, the faces during the pass, the atlas is made with it.
    const n = shadow.getViewportCount();
    shadow.updateMatrices(sun, camera);
    shadow.map ||= { width: shadow.mapSize.x * 3, scissor: { set(x, y, w) { this.x = x; this.w = w; } } };
    const drawn = Array.from({ length: n }, (_, face) => shadow._cameras.indexOf(shadow.getCamera(face)));
    shadow.needsUpdate = false;
    for (const i of drawn) s.drawn[i]++;
    s.busiest = Math.max(s.busiest, n);
    return drawn;
  };
  /** Frames and redraws of each cascade during fn(). */
  s.count = (fn) => { const f = s.frames, d = [...s.drawn]; fn(); return { frames: s.frames - f, drawn: s.drawn.map((n, i) => n - d[i]) }; };
  for (let i = 0; i < 12; i++) s.step();
  return s;
}

/** Every point of the view up to the shadow distance finds its cascade in the kept atlas, filter included. */
function assertServed({ camera, shadow }, label) {
  const p = new Vector3(), q = new Vector3();
  for (let i = 0; i < 2; i++) {
    const { x: from, y: to, w: texel } = shadow._cascadeData[i];
    for (let k = 0; k < 60; k++) {
      const depth = Math.max(camera.near, from) + (to - Math.max(camera.near, from)) * ((k * 0.7548776662) % 1);
      p.set(((k * 0.6180339887) % 1) * 2 - 1, ((k * 0.5698402909) % 1) * 2 - 1, 0.5).applyMatrix4(camera.projectionMatrixInverse);
      p.multiplyScalar(-depth / p.z).applyMatrix4(camera.matrixWorld);
      q.copy(p).applyMatrix4(shadow._cameras[i].matrixWorldInverse);
      const half = shadow._cameras[i].right - 3 * texel;
      assert.ok(Math.abs(q.x) < half && Math.abs(q.y) < half, `${label}: cascade ${i} at depth ${depth.toFixed(1)}`);
      for (const plane of shadow._volumes[i].planes) assert.ok(plane.distanceToPoint(p) > 0, `${label}: casters of cascade ${i}`);
    }
  }
}

test('desktop: walking draws less than one cascade a frame, and never everything at once', () => {
  const s = desktop();
  s.busiest = 0;
  const walk = s.count(() => { for (let i = 0; i < 1800; i++) { s.step({ z: s.eye.z - 4.2 / 60, yaw: 0.4 * Math.sin(i / 150) }); if (i % 7 === 0) assertServed(s, `walk ${i}`); } });
  assert.ok(walk.drawn[0] <= walk.frames * 0.55 && walk.drawn[1] <= walk.frames * 0.3 && walk.drawn[2] <= 12, walk.drawn.join());
  assert.ok(walk.drawn[0] >= walk.frames / NEAR_REFIT.every[0] - 1, 'the wind keeps moving in the shadows');
  assert.ok(s.busiest < 3);
});

test('desktop: the kept cascades hold the view while turning, running, flying and jumping', () => {
  const s = desktop();
  for (let i = 0; i < 240; i++) { s.step({ yaw: s.eye.yaw + 0.05 }); assertServed(s, `turn ${i}`); } // 170 degrees a second
  for (let i = 0; i < 240; i++) { s.step({ x: s.eye.x + 0.5, yaw: 1.2, up: 1.7 + i * 0.5, pitch: -i * 0.003 }); assertServed(s, `fly ${i}`); }
  s.step({ x: -300, z: 200, up: 1.7, pitch: 0 });
  assertServed(s, 'jump');
  s.camera.fov = 30; s.camera.updateProjectionMatrix(); s.step();
  assertServed(s, 'zoom');
  for (let i = 0; i < 200; i++) { s.step({ x: s.eye.x + 0.2 }); if (i % 5 === 0) assertCovered(s, `run ${i}`); }
});

test('desktop: the clock turns every shadow in time, a new world redraws them all', () => {
  const s = desktop();
  let h = 10;
  for (let i = 0; i < 300; i++) {
    s.env.setTime((h += 0.2 / 60));
    s.step();
    for (const sun of s.shadow._near.suns) assert.ok(sun.angleTo(s.env.sun.position) <= NEAR_REFIT.sun);
    assert.ok(s.shadow._farPose.sun.angleTo(s.env.sun.position) <= FAR_REFIT.sun * 1.5);
  }
  s.shadow.refreshFar();
  const seen = new Set();
  for (let i = 0; i < 4; i++) for (const c of s.step({ x: s.eye.x + 0.01 })) seen.add(c);
  assert.deepEqual([...seen].sort(), [0, 1, 2]);
});

test('texel grid: a point of the world keeps its place between the texels while the camera moves (no swimming)', () => {
  for (const s of [desktop(), phone()]) {
    const p = new Vector3(4, ground(4, -9) + 1, -9), q = new Vector3(), n = s.shadow.count, size = s.shadow.mapSize.x;
    const place = (i) => { q.copy(p).applyMatrix4(s.shadow.getMatrix(i)); return [(q.x * n * size) % 1, (q.y * size) % 1]; };
    for (let i = 0; i < n; i++) {
      const at = place(i);
      for (let k = 0; k < 90; k++) {
        s.step({ x: s.eye.x + 0.031, z: s.eye.z - 0.017, yaw: s.eye.yaw + 0.004 });
        place(i).forEach((v, a) => { const d = Math.abs(v - at[a]); assert.ok(Math.min(d, 1 - d) < 0.02, `${n} cascades, ${i}: moved by ${d.toFixed(3)} texels in frame ${k}`); });
      }
      s.step({ x: 0, z: 0, yaw: 0 });
    }
  }
});

test('the first cascade is fine enough for a face: under 2 cm on the desktop, under 3.5 cm on a phone', () => {
  const s = desktop({ fov: 50 }), [data] = s.shadow._cascadeData;
  assert.ok(data.y <= NEAR_END && data.w < 0.02, `${data.y} m, ${data.w} m a texel`);
  const [near] = phone({ fov: 68 }).shadow._cascadeData;
  assert.ok(near.y === MOBILE_SHADOWS.near && near.w < 0.035, `${near.y} m, ${near.w} m a texel`);
});

test('desktop: somebody who moves close by gets a fresh first cascade with the next frame', () => {
  const s = desktop();
  const still = s.count(() => { for (let i = 0; i < 40; i++) s.step({ x: s.eye.x + 0.01 }); });
  const lively = s.count(() => { for (let i = 0; i < 40; i++) { nearShadow.stale = true; s.step({ x: s.eye.x + 0.01 }); } });
  assert.ok(still.drawn[0] <= 21 && lively.drawn[0] === 40 && lively.drawn[1] <= still.drawn[1] + 1, `${still.drawn} / ${lively.drawn}`);
  assert.equal(nearShadow.stale, false);
});

test('desktop: a pass nobody scheduled draws every cascade', () => {
  const s = desktop();
  for (let i = 0; i < 5; i++) s.step({ x: s.eye.x + 0.07 });
  assert.equal(s.shadow.getViewportCount(), 3);
  assert.equal(s.shadow.getCamera(2), s.shadow._cameras[2]);
});

test('casters: a cascade asks for everything that shades its view slice, and little else', () => {
  for (const mobile of [true, false]) for (const time of [6.4, 9, 12]) {
    if (mobile) setShaderTier('mobile');
    const env = new Environment(new Scene(), { time });
    resetShaderTier();
    const { shadow } = env.sun, camera = new PerspectiveCamera(70, 390 / 844, 0.12, 8000), volumes = [];
    shadow.casters.push((i, volume) => volumes.push([i, volume, shadow._frustums[i]]));
    camera.position.set(3, 20, 5);
    camera.lookAt(40, 16, -20);
    env.update(camera, null, { dir: camera.getWorldDirection(new Vector3()), altitude: 1.7 });
    shadow.updateMatrices(env.sun, camera);
    const inside = (planes, p) => planes.every((q) => q.distanceToPoint(p) >= 0), p = new Vector3(), sun = env.sunDir;
    for (const [i, volume, box] of volumes) {
      if (i === (mobile ? 1 : 2)) { assert.equal(volume, box, 'the kept cascade serves every direction'); continue; }
      const start = i ? shadow._cascadeData[i - 1].z : camera.near, end = shadow._cascadeData[i].y;
      let kept = 0, all = 0;
      for (let k = 0; k < 4000; k++) {
        const u = (k * 0.6180339887) % 1, v = (k * 0.7548776662) % 1, w = (k * 0.5698402909) % 1, up = (k * 0.8191725134) % 1;
        // A receiver in the slice and a caster above it on the ray to the sun.
        p.set(u * 2 - 1, v * 2 - 1, 0.5).applyMatrix4(camera.projectionMatrixInverse);
        p.multiplyScalar(-(start + (end - start) * w) / p.z).applyMatrix4(camera.matrixWorld).addScaledVector(sun, up * 60);
        assert.ok(inside(volume.planes, p), `${time} h, cascade ${i}: caster at ${p.toArray().map((x) => x.toFixed(1))}`);
        // Anywhere in the box.
        p.set(u * 2 - 1, v * 2 - 1, w * 2 - 1).applyMatrix4(shadow._cameras[i].projectionMatrixInverse).applyMatrix4(shadow._cameras[i].matrixWorld);
        if (inside(box.planes, p)) { all++; if (inside(volume.planes, p)) kept++; }
      }
      assert.ok(kept / all < 0.75, `${time} h, cascade ${i}: ${(100 * kept / all).toFixed(0)} % of the box`);
    }
  }
});

test('openAt: the clock, with the authored colours faded as the explorer does', () => {
  for (const options of Object.values(AUTHORED)) for (const weather of [null, 'overcast']) for (let h = 0; h < 24; h += 1.5) {
    const a = new Environment(new Scene(), { ...options, weather }).openAt(h);
    const b = new Environment(new Scene(), options);
    if (weather) b.setLookColorWeight(0).setWeather(weather).setTime(h);
    else {
      const d = Math.abs(h - options.time), t = Math.min(1, Math.max(0, (Math.min(d, 24 - d) - 1.5) / 2.5));
      b.setLookColorWeight(1 - t * t * (3 - 2 * t)).setTime(h);
    }
    assert.deepEqual(a.look, b.look, `${h} h`);
  }
  // A weather preset on a map without a clock stays the weather when the clock starts.
  const env = new Environment(new Scene(), { preset: 'overcast' }).openAt(9);
  assert.deepEqual(env.look, new Environment(new Scene(), { preset: 'overcast', time: 9 }).look);
});

test('the viewer opens a map at ?tod= as the explorer sets its clock', async () => {
  // The real page module (it needs Vite for import.meta.glob), on a small map.
  const { createServer } = await import('vite');
  const server = await createServer({ configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null, ws: false }, optimizeDeps: { noDiscovery: true } });
  const before = { window: globalThis.window, addEventListener: globalThis.addEventListener };
  globalThis.window = globalThis;
  globalThis.addEventListener = () => {};
  try {
    const { showMap } = await server.ssrLoadModule('/src/viewer/mapView.js');
    const { WorldMap } = await server.ssrLoadModule('/src/world/WorldMap.js');
    const { authoredColorWeight } = await server.ssrLoadModule('/src/render/timeofday.js');
    const build = await server.ssrLoadModule('/maps/bench-night.js');
    const ctx = { scene: new Scene(), camera: new PerspectiveCamera(), controls: { target: new Vector3() }, params: new URLSearchParams('tod=1'), hud: {} };
    await showMap(ctx, 'bench-night');
    const shot = ctx.world.env;
    const map = new WorldMap(build.config);
    await build.default(map);
    const { env } = map.build(new Scene());
    assert.ok(Math.abs(shot.look.sun.azimuth - 318) > 5, 'not frozen');
    env.setLookColorWeight(authoredColorWeight(1, 22.5)).setTime(1); // src/explore/main.js applyHour()
    assert.deepEqual(shot.look, env.look);
  } finally {
    await server.close();
    Object.assign(globalThis, before);
  }
});

test('the lookup steps off a plane exactly as far as the filter reaches behind it, whatever the light', () => {
  // The same sum as olShadowPoint (lighting.js), in light space: x, y across the map, z towards the sun; lengths in texels.
  const { x: first, y: others } = shadowUniforms.uOmShadowBias.value;
  for (const [reach, half] of [[first, 3], [others, 2]]) for (let a = 0; a < 6.3; a += 0.37) for (const lean of [0.05, 0.3, 0.8, 1.3, 1.5]) {
    const n = new Vector3(Math.cos(a) * Math.sin(lean), Math.sin(a) * Math.sin(lean), Math.cos(lean));
    const off = reach * (Math.abs(n.x) + Math.abs(n.y)), p = n.clone().multiplyScalar(off);
    // Height of the plane under the corners of the filter around the shifted point: nowhere above the point itself.
    for (const x of [-half, half]) for (const y of [-half, half]) assert.ok(-((p.x + x) * n.x + (p.y + y) * n.y) / n.z <= p.z + 1e-9);
    assert.ok(off <= half * 1.15 * Math.SQRT2, 'and hardly further than needed: ledges keep their shadow');
  }
});
