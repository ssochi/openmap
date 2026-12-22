// Pure-JS parts of the renderer: time of day, preset blending, material settings, cascades.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../src/render/presets.js';
import {
  applyWeather, fogDensityScale, hexToLinear, keyframes, lerpHex, lerpLook, lerpSun, linearToHex, lookAtTime, moonAngles, sunAngles,
} from '../src/render/timeofday.js';
import { litSettings } from '../src/render/materials.js';
import { cascadeSplits } from '../src/render/shadows.js';
import { directionFromAngles, sceneUniforms } from '../src/render/scene.js';

const close = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

test('hex <-> linear round trip and linear-light blending', () => {
  for (const hex of ['#000000', '#ffffff', '#8aa2d6', '#ff9d5c', '#123456']) assert.equal(linearToHex(hexToLinear(hex)), hex);
  assert.equal(lerpHex('#ff0000', '#0000ff', 0), '#ff0000');
  assert.equal(lerpHex('#ff0000', '#0000ff', 1), '#0000ff');
  // Linear-light midpoint of black and white is brighter than sRGB 50 %.
  assert.equal(lerpHex('#000000', '#ffffff', 0.5), '#bcbcbc');
});

test('lerpLook blends numbers, colours, arrays and nested objects', () => {
  const a = { n: 0, c: '#000000', arr: [0, 10], o: { x: 1 }, s: 'a' };
  const b = { n: 10, c: '#ffffff', arr: [10, 20], o: { x: 3 }, s: 'b' };
  const m = lerpLook(a, b, 0.5);
  assert.equal(m.n, 5);
  assert.deepEqual(m.arr, [5, 15]);
  assert.equal(m.o.x, 2);
  assert.equal(m.s, 'b');
  assert.equal(lerpLook(a, b, 0).c, '#000000');
});

test('keyframes are the presets with an hour, sorted', () => {
  const k = keyframes();
  assert.deepEqual(k.map((x) => x.name), ['night', 'lateNight', 'dawn', 'morning', 'day', 'afternoon', 'goldenHour', 'sunset', 'dusk', 'nightfall']);
  assert.ok(!k.some((x) => x.name === 'overcast'));
});

test('lookAtTime reproduces each keyframe at its hour', () => {
  for (const { name, hour } of keyframes()) {
    const look = lookAtTime(hour);
    const p = PRESETS[name];
    assert.equal(look.sky.zenith, p.sky.zenith, name);
    assert.equal(look.fog.color, p.fog.color, name);
    assert.ok(close(look.ambient.intensity, p.ambient.intensity, 1e-9), name);
    if ((p.sky.stars ?? 0) < 0.5) { // day keyframes: the sun arc passes through them (at night the moon is the key light)
      assert.ok(close(look.sun.elevation, p.sun.elevation, 1e-6), `${name} elevation`);
      assert.ok(close(look.sun.azimuth, p.sun.azimuth, 1e-6), `${name} azimuth`);
    }
  }
});

test('the sun rises in the east, peaks around noon, sets in the west; the moon rules the night', () => {
  const rise = sunAngles(5.5), noon = sunAngles(12), set = sunAngles(19);
  assert.ok(Math.abs(rise.elevation) < 5, `sunrise elevation ${rise.elevation}`);
  assert.ok(rise.azimuth > 45 && rise.azimuth < 135, `sunrise azimuth ${rise.azimuth}`);
  assert.ok(noon.elevation > 40);
  assert.ok(set.azimuth > 225 && set.azimuth < 315, `sunset azimuth ${set.azimuth}`);
  assert.ok(sunAngles(2).elevation < -10);
  // Elevation is continuous over the whole day.
  let prev = sunAngles(0).elevation;
  for (let h = 0.05; h <= 24; h += 0.05) {
    const e = sunAngles(h).elevation;
    assert.ok(Math.abs(e - prev) < 2, `jump at ${h.toFixed(2)}: ${prev} -> ${e}`);
    prev = e;
  }
  const night = lookAtTime(1);
  const m = moonAngles(1);
  assert.ok(night.sun.elevation > 10 && close(night.sun.elevation, m.elevation));
  assert.ok(night.daylight === 0 && lookAtTime(12).daylight === 1);
});

test('key light fades through twilight instead of popping', () => {
  let prev = lookAtTime(17).sun.intensity;
  for (let h = 17.05; h < 23; h += 0.05) {
    const i = lookAtTime(h).sun.intensity;
    assert.ok(Math.abs(i - prev) < 0.25, `intensity jump at ${h.toFixed(2)}: ${prev} -> ${i}`);
    prev = i;
  }
  // At the moment the key light switches from sun to moon, it is (almost) off.
  const minI = Math.min(...Array.from({ length: 200 }, (_, i) => lookAtTime(19 + i * 0.01).sun.intensity));
  assert.ok(minI < 0.05);
});

test('weather blends colours by daylight but cloud cover always', () => {
  const day = applyWeather(lookAtTime(12), PRESETS.overcast, 1);
  assert.equal(day.sky.zenith, PRESETS.overcast.sky.zenith);
  assert.equal(day.clouds.cover, PRESETS.overcast.clouds.cover);
  assert.equal(day.sun.azimuth, lookAtTime(12).sun.azimuth); // keeps the sun position
  const night = applyWeather(lookAtTime(0), PRESETS.overcast, 1);
  assert.equal(night.sky.zenith, PRESETS.night.sky.zenith);
  assert.equal(night.clouds.cover, PRESETS.overcast.clouds.cover);
});

test('legacy fog near / far maps onto the preset density', () => {
  assert.ok(close(fogDensityScale(30, 849), 1, 1e-3));
  assert.ok(fogDensityScale(200, 2000) < 0.5);
  assert.ok(fogDensityScale(1e5, 2e5) < 0.01);
});

test('material descriptor defaults', () => {
  const plain = litSettings({});
  assert.equal(plain.bands, 2);
  assert.equal(plain.translucency, 0);
  assert.equal(plain.detail, 'painterly');
  assert.equal(plain.fadeFar, 0);
  const leaf = litSettings({ foliage: true, alpha: 'leaf' });
  assert.ok(leaf.translucency > 0 && leaf.softness > plain.softness);
  assert.equal(litSettings({}, { category: 'rock' }).detail, 'rock');
  assert.equal(litSettings({}, { category: 'tree' }).detail, 'bark');
  assert.equal(litSettings({ foliage: true }, { category: 'tree' }).detail, 'painterly');
  assert.equal(litSettings({ detail: 'fabric' }, { category: 'rock' }).detail, 'fabric');
  assert.equal(litSettings({}, { fadeFar: 170 }).fadeFar, 170);
  assert.equal(litSettings({ fade: false }, { fadeFar: 170 }).fadeFar, 0);
  assert.equal(litSettings({ shadowTint: '#ff0000' }).tintColor, '#ff0000');
  assert.equal(litSettings({ pulse: { amount: 0.5, speed: 3 } }).pulseSpeed, 3);
});

test('cascade splits are increasing, start at near and end at far', () => {
  const s = cascadeSplits(0.3, 600);
  assert.equal(s.length, 4);
  assert.equal(s[0], 0.3);
  assert.equal(s[3], 600);
  for (let i = 1; i < s.length; i++) assert.ok(s[i] > s[i - 1]);
  assert.ok(s[1] < 40, `first cascade should be short for crisp near shadows (${s[1]})`);
});

test('Environment API drives sceneUniforms (no WebGL needed)', async () => {
  const { Scene, PerspectiveCamera, Vector3 } = await import('three');
  const { Environment } = await import('../src/render/environment.js');
  const { sceneUniforms: u } = await import('../src/render/scene.js');
  const scene = new Scene();
  const env = new Environment(scene, { preset: 'day', fogNear: 30, fogFar: 849, shadowRange: 140 });
  assert.ok(close(u.uFogParams.value.x, PRESETS.day.fog.density, 1e-5));
  assert.equal(env.shadowFar, 602);
  const cam = new PerspectiveCamera(50, 16 / 9, 0.3, 4000);
  cam.position.set(0, 20, 50);
  cam.lookAt(0, 0, 0);
  env.update(cam, new Vector3(0, 0, 0));
  assert.ok(env.sun.position.clone().normalize().distanceTo(u.uSunDir.value) < 1e-6);

  env.setTime(0);
  assert.equal(u.uStars.value, 1);
  assert.ok(u.uSunDir.value.y > 0, 'the moon is up at midnight');
  env.setTime(12);
  assert.ok(u.uSunDir.value.y > 0.6);
  env.setPreset('overcast'); // weather over the time of day
  assert.equal(env.weather, 'overcast');
  assert.ok(close(u.uCloudParams.value.y, PRESETS.overcast.clouds.cover));
  env.setPreset('sunset');
  assert.equal(env.time, 18.5);
  assert.equal(env.weather, null);

  const light = env.addLight({ position: [1, 2, 3], color: '#ff8800', intensity: 5, distance: 10, flicker: 0.2 });
  assert.ok(scene.children.includes(light));
  u.uTime.value = 1.3;
  env.update(cam);
  assert.ok(light.intensity < 5 && light.intensity > 0);
  env.removeLight(light);
  assert.ok(!scene.children.includes(light));

  // A high camera looking down (top view) stretches the cascades to the ground.
  cam.position.set(0, 1600, 0.01);
  cam.lookAt(0, 0, 0);
  env.update(cam, new Vector3(0, 0, 0));
  assert.ok(env.sun.shadow.camera.far > 1600 && env.sun.shadow.depthStart > 1000);
});

test('look override colours fade with setLookColorWeight, numbers keep applying', async () => {
  const { Scene } = await import('three');
  const { Environment } = await import('../src/render/environment.js');
  const env = new Environment(new Scene(), { time: 12, look: { fog: { color: '#ff0000', density: 0.0042 } } });
  const full = env.look.fog.color;
  env.setLookColorWeight(0);
  const none = env.look.fog.color;
  env.setLookColorWeight(0.5);
  const half = env.look.fog.color;
  assert.equal(full.toLowerCase(), '#ff0000');
  assert.notEqual(none.toLowerCase(), '#ff0000');
  assert.notEqual(half, full);
  assert.notEqual(half, none);
  // The density is a number: it applies at every weight (times the fog scale).
  assert.equal(env.look.fog.density, 0.0042 * env.fogScale);
  env.setLookColorWeight(1);
  assert.equal(env.look.fog.color.toLowerCase(), '#ff0000');
});

const angleTo = (u, elevation, azimuth) => Math.acos(Math.min(1, u.uSunDir.value.dot(directionFromAngles(elevation, azimuth)))) * (180 / Math.PI);

test('an authored key-light direction holds around its hour and gives way to the clock', async () => {
  const { Scene } = await import('three');
  const { Environment } = await import('../src/render/environment.js');
  // As maps/bench-night.js: a low moon in front of the camera at 22:30.
  const env = new Environment(new Scene(), { time: 22.5, look: { sun: { elevation: 9, azimuth: 318 } } });
  assert.ok(angleTo(sceneUniforms, 9, 318) < 0.01);
  env.setLookColorWeight(0); // weather switched on at the authored hour: the moon stays
  assert.ok(angleTo(sceneUniforms, 9, 318) < 0.01);
  for (const h of [8, 12, 15]) {
    env.setTime(h);
    const { elevation, azimuth } = sunAngles(h);
    assert.ok(angleTo(sceneUniforms, elevation, azimuth) < 0.01, `${h} h follows the sun`);
  }
  // The light never jumps while it shines: small steps on the clock turn it by small angles.
  let last = null;
  for (let h = 0; h < 24; h += 0.05) {
    env.setTime(h);
    const now = { dir: sceneUniforms.uSunDir.value.clone(), lit: env.look.sun.intensity };
    if (last && Math.min(last.lit, now.lit) > 0.02) assert.ok(now.dir.angleTo(last.dir) * (180 / Math.PI) < 8, `${h.toFixed(2)} h`);
    last = now;
  }
});

test('environment({ sun }) sets the key light at the authored hour; look.sun wins', async () => {
  const { Scene } = await import('three');
  const { Environment } = await import('../src/render/environment.js');
  const sun = { elevation: 36, azimuth: 82 };
  const env = new Environment(new Scene(), { time: 9.2, sun, look: { fog: { density: 0.001 } } });
  assert.ok(angleTo(sceneUniforms, 36, 82) < 0.01);
  assert.equal(env.look.fog.density, 0.001 * env.fogScale);
  env.setTime(16);
  assert.ok(angleTo(sceneUniforms, sunAngles(16).elevation, sunAngles(16).azimuth) < 0.01);
  new Environment(new Scene(), { time: 9.2, sun, look: { sun: { azimuth: 200 } } });
  assert.ok(angleTo(sceneUniforms, 36, 200) < 0.01);
  // Opened at another hour than the one it was made for (?tod= over a map script).
  new Environment(new Scene(), { time: 17, lookTime: 9.2, sun });
  assert.ok(angleTo(sceneUniforms, sunAngles(17).elevation, sunAngles(17).azimuth) < 0.01);
  // Without a clock the direction is fixed.
  new Environment(new Scene(), { preset: 'day', sun });
  assert.ok(angleTo(sceneUniforms, 36, 82) < 0.01);
  assert.deepEqual(lerpSun({ elevation: 0, azimuth: 350 }, { elevation: 10, azimuth: 10 }, 0.5), { elevation: 5, azimuth: 0 });
});
