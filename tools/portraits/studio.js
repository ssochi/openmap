// The photo studio of tools/portraits.mjs, runs in the browser: one actor of the game at a time, posed, lit by a warm key
// light and a rim from behind, on a transparent ground. take(shot) -> canvas, fit(shot) -> framing.
import { NoToneMapping, PerspectiveCamera, PointLight, SRGBColorSpace, Scene, Vector3, WebGLRenderer } from 'three';
import { ActorLayer, actorDef } from '/src/game/actors.js';
import '/src/game/models/index.js';
import { Environment } from '/src/render/environment.js';
import { sceneUniforms as U, setSceneGrade } from '/src/render/scene.js';
import { configureRenderer } from '/src/render/shadows.js';
import { setShaderFlag } from '/src/render/tier.js';
import { LIGHT, MOODS, PEOPLE, YAO } from './shots.js';

const RAD = Math.PI / 180;
const flat = { heightAt: () => 0, normalAt: (x, z, n) => n.set(0, 1, 0) };

export function openStudio() {
  setShaderFlag('GRADE_FOLD', true);
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  configureRenderer(renderer);
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene(), camera = new PerspectiveCamera(LIGHT.fov, 1, 0.1, 60);
  const env = new Environment(scene, { preset: 'day', shadowFar: 14 });
  env.sky.mesh.visible = false;
  U.uFogParams.value.set(0, 0, 0, 0);
  U.uCloudParams.value.z = 0;
  U.uSunColor.value.set(LIGHT.key.color).multiplyScalar(LIGHT.key.power);
  U.uAmbientSky.value.set(LIGHT.sky.color).multiplyScalar(LIGHT.sky.power);
  U.uAmbientGround.value.set(LIGHT.ground.color).multiplyScalar(LIGHT.ground.power);
  U.uShadowTint.value.set(LIGHT.shade);
  U.uRimColor.value.set(LIGHT.fresnel.color).multiplyScalar(LIGHT.fresnel.power);
  U.uSunDir.value.set(...LIGHT.key.from).normalize();
  setSceneGrade(LIGHT.grade);
  const rims = LIGHT.rims.map((r) => { const l = new PointLight(r.color, r.power, 0, 0); scene.add(l); return l; });
  const layer = new ActorLayer({ terrain: flat, env });
  scene.add(layer.object);
  let w = 0, h = 0;

  /**
   * shot: { kind, yaw, pitch, look: [x, y, z], span (m of height in the picture), anim, at (s into it), duration, mood, gaze: [yaw, pitch], seed, time }
   * yaw 0 faces the lens, positive turns to the right side of the picture. Taken `scale` times larger and brought down.
   */
  function take(shot, cw, ch = cw, scale = 3) {
    if (cw * scale !== w || ch * scale !== h) { w = cw * scale; h = ch * scale; renderer.setSize(w, h, false); }
    const def = actorDef(shot.kind);
    if (!def) throw new Error(`portraits: no actor "${shot.kind}"`);
    const a = layer.add(shot.kind, { x: 0, y: 0, z: 0, yaw: (shot.yaw ?? 0) * RAD });
    a.seed = shot.seed ?? 0.3;
    a.time = shot.time ?? 6;
    a.mood = shot.mood ?? 'calm';
    a.look.yaw = (shot.gaze?.[0] ?? 0) * RAD; a.look.pitch = (shot.gaze?.[1] ?? 0) * RAD;
    camera.aspect = cw / ch;
    camera.updateProjectionMatrix();
    const span = shot.span ?? def.height * 1.2, [x, y, z] = shot.look ?? [0, def.height / 2, 0], d = span / 2 / Math.tan((LIGHT.fov / 2) * RAD), p = (shot.pitch ?? 4) * RAD;
    camera.position.set(x, y + Math.sin(p) * d, z + Math.cos(p) * d);
    camera.lookAt(new Vector3(x, y, z));
    rims.forEach((l, i) => l.position.fromArray(LIGHT.rims[i].from).multiplyScalar(span * 2).add(new Vector3(x, y, z)));
    const dt = 1 / 60;
    if (shot.anim) a.play(shot.anim, { duration: shot.duration ?? Infinity });
    for (let i = 0, n = Math.round((shot.at ?? 1) / dt); i < n; i++) layer.update(camera, dt);
    env.sun.shadow.refreshFar(); env._shadowInit = false; // cascades are kept between frames: this is another scene
    env.update(camera, null, { dir: camera.getWorldDirection(new Vector3()), altitude: 1 });
    renderer.render(scene, camera);
    layer.remove(a);
    return shrink(renderer.domElement, cw, ch);
  }

  /** The framing that shows the whole of `shot`, or all but the share `cut` at its feet -> { look, span }. */
  function fit(shot, cut = 0, margin = 0.05) {
    const { height } = actorDef(shot.kind), n = 200, span = height * 2.4, m = span / n, seen = take({ ...shot, look: [0, height / 2, 0], span }, n, n, 2);
    const all = inked(seen), low = Math.round(all[3] - (all[3] - all[1]) * cut), [x0, y0, x1] = inked(seen, low), up = (py) => height / 2 - (py - n / 2) * m;
    const wide = (x1 - x0) * m * (1 + 2 * margin), tall = (low - y0) * m * (1 + (cut ? 1 : 2) * margin), side = Math.max(wide, tall);
    return { look: [((x0 + x1) / 2 - n / 2) * m, cut ? up(low) + side / 2 : (up(y0) + up(low)) / 2, 0], span: side, top: up(y0) };
  }
  return { take, fit, renderer };
}

/** Halves until the last step: smoother than one big jump. */
function shrink(from, w, h) {
  let src = from, cw = from.width, ch = from.height;
  for (;;) {
    const last = cw <= w * 2, nw = last ? w : cw / 2, nh = last ? h : ch / 2, out = new OffscreenCanvas(nw, nh), c = out.getContext('2d', { willReadFrequently: last });
    c.imageSmoothingQuality = 'high';
    c.drawImage(src, 0, 0, nw, nh);
    if (last) return out;
    src = out; cw = nw; ch = nh;
  }
}

/** A thin soft edge of charcoal around a figure, so that it stands on a bright sky as well as on a dark plate. */
export function edge(canvas, px, alpha) {
  const out = new OffscreenCanvas(canvas.width, canvas.height), c = out.getContext('2d', { willReadFrequently: true });
  for (const r of [px * 0.6, px * 1.6]) { c.filter = `drop-shadow(0 0 ${r}px rgba(27, 28, 32, ${alpha}))`; c.drawImage(canvas, 0, 0); }
  c.filter = 'none';
  c.drawImage(canvas, 0, 0);
  return out;
}

/** Transparency in 28 steps instead of 256: WebP keeps it without loss, and this is half of the file otherwise. */
function steps(canvas, n = 27) {
  const c = canvas.getContext('2d'), img = c.getImageData(0, 0, canvas.width, canvas.height), { data } = img;
  for (let i = 3; i < data.length; i += 4) data[i] = Math.round((Math.round((data[i] / 255) * n) / n) * 255);
  c.putImageData(img, 0, 0);
  return canvas;
}

/** Lets the lowest part fade away: a bust has no hard end. */
export function fade(canvas, share) {
  const c = canvas.getContext('2d'), { width: w, height: h } = canvas, g = c.createLinearGradient(0, h * (1 - share), 0, h);
  g.addColorStop(0, '#000'); g.addColorStop(0.5, '#000a'); g.addColorStop(1, '#0000');
  c.globalCompositeOperation = 'destination-in'; c.fillStyle = g; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'source-over';
  return canvas;
}

/** Rectangle with something in it, above the line `low`: [x0, y0, x1, y1] in pixels. */
export function inked(canvas, low = canvas.height) {
  const { width: w } = canvas, h = low, d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return [x0, y0, x1 + 1, y1 + 1];
}

export async function base64(canvas, type, quality) {
  const b = new Uint8Array(await (await canvas.convertToBlob({ type, quality })).arrayBuffer());
  let s = '';
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  return btoa(s);
}

/** Everybody in every mood: [{ key: 'zaobeng/hurt', big, small }] (shots without their size). */
function sitters(studio, { only, times }) {
  const list = [], wanted = (id) => !only || only.includes(id);
  for (const y of YAO.filter((s) => wanted(s.id))) {
    for (const time of times ?? [y.time]) {
      const base = { kind: y.id, yaw: y.yaw, pitch: 6, seed: y.seed, time };
      let calm = null;
      for (const [mood, pose] of Object.entries(MOODS)) {
        const shot = { ...base, ...pose, ...y.moods[mood] }, cut = shot.cut ?? y.cut, own = studio.fit(shot, cut);
        calm ??= own;
        const span = Math.max(own.span, calm.span); // nobody grows or shrinks with the mood
        const [r, up, tall] = shot.small ?? y.small;
        list.push({ key: mood === 'calm' ? y.id : `${y.id}/${mood}`, fade: y.cut ? 0.14 : 0, big: { ...shot, look: y.cut ? [own.look[0], own.look[1] + (span - own.span) / 2, 0] : own.look, span }, small: { ...shot, yaw: y.yaw - 6, look: [r * y.height, up * y.height + (own.top - calm.top), 0], span: tall * y.height } });
      }
    }
  }
  for (const m of PEOPLE.filter((s) => wanted(s.id))) {
    for (const time of times ?? [m.time]) {
      const base = { kind: m.id, yaw: m.yaw, pitch: 2, seed: m.seed, time, at: 1.2, gaze: m.gaze ?? [-6, 0] };
      list.push({ key: m.id, fade: m.id === 'qingji' ? 0 : 0.14, big: { ...base, look: [m.big[0], m.big[1], 0], span: m.big[2] }, small: { ...base, look: [m.small[0], m.small[1], 0], span: m.small[2] } });
    }
  }
  return list;
}

/** One visit of tools/portraits.mjs -> { sheet, notes } or { busts, faces, index }. */
export async function session(o) {
  const studio = openStudio(), list = sitters(studio, o);
  const big = (s) => { const c = edge(studio.take(s.big, o.bust), o.bust / 110, 0.42); return s.fade ? fade(c, s.fade) : c; }, small = (s) => studio.take(s.small, o.face, o.face, 4);
  if (o.sheet) {
    const S = 2, w = 172 * S, h = 128 * S, cols = 9, sheet = new OffscreenCanvas(cols * w, Math.ceil(list.length / cols) * h), g = sheet.getContext('2d'), notes = [];
    g.fillStyle = o.ground; g.fillRect(0, 0, sheet.width, sheet.height);
    g.imageSmoothingQuality = 'high';
    list.forEach((s, i) => {
      const x = (i % cols) * w, y = Math.floor(i / cols) * h, b = big(s), f = small(s), ink = inked(b);
      if (ink[0] < 2 || ink[1] < 2 || ink[2] > o.bust - 2) notes.push(`${s.key} touches the edge ${ink}`);
      g.drawImage(b, x, y + 4 * S, 120 * S, 120 * S);
      [[36, 8, '#3a3f45'], [36, 50, '#e9dcc0'], [28, 94, '#7fa35a']].forEach(([d, at, color]) => {
        g.save(); g.beginPath(); g.arc(x + 146 * S, y + (at + d / 2) * S, (d / 2) * S, 0, 7); g.fillStyle = color; g.fill(); g.clip();
        g.drawImage(f, x + (146 - d / 2) * S, y + at * S, d * S, d * S); g.restore();
      });
    });
    return { sheet: await base64(sheet, 'image/png'), notes };
  }
  const { columns } = o, rows = Math.ceil(list.length / columns), index = { columns, rows, bust: o.bust, face: o.face, cells: {} };
  const sheet = async (cell, paint, quality) => {
    const c = new OffscreenCanvas(columns * cell, rows * cell), g = c.getContext('2d');
    list.forEach((s, i) => g.drawImage(paint(s), (i % columns) * cell, Math.floor(i / columns) * cell));
    return base64(steps(c), 'image/webp', quality);
  };
  list.forEach((s, i) => { index.cells[s.key] = i; });
  return { index, busts: await sheet(o.bust, big, o.quality.busts), faces: await sheet(o.face, small, o.quality.faces) };
}
