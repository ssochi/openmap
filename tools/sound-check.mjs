#!/usr/bin/env node
// Listens to the synthesised ambience: renders a few seconds of typical places with an OfflineAudioContext in headless
// Chromium and prints level, peak, spectrum and clicks. Fails when a scene clips or leaves its range.
//
//   node tools/sound-check.mjs                      all scenes
//   node tools/sound-check.mjs forest,storm --seconds 12 --wav out/sound     also writes <scene>.wav
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const opt = { seconds: '10', wav: null };
let only = null;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i]; else only = args[i].split(',');

const DAY = { hour: 11, sunY: 0.8, stars: 0 }, NIGHT = { hour: 23, sunY: 0.6, stars: 1 };
// Listener (x, y, altitude), air, wind strength; the test site below has a wood at the origin, a river at z = 60, a fall at
// (0, 120), a lake shore at x = 150 and a camp fire at (-120, 0).
const SCENES = {
  meadow: { L: [-70, -50], air: DAY, wind: 1 },
  forest: { L: [0, 0], air: DAY, wind: 1 },
  dawn: { L: [10, 5], air: { hour: 6.5, sunY: 0.15, stars: 0 }, wind: 0.6 },
  river: { L: [0, 56], air: DAY, wind: 0.8 },
  fall: { L: [6, 112], air: DAY, wind: 1 },
  lake: { L: [146, 0], air: DAY, wind: 1 },
  night: { L: [20, 10], air: NIGHT, wind: 0.6 },
  fire: { L: [-118, 1], air: NIGHT, wind: 0.5 },
  summit: { L: [-60, -60], altitude: 60, y: 200, air: DAY, wind: 1.4 },
  storm: { L: [5, 5], air: { hour: 14, sunY: 0.6, stars: 0, weather: 'storm' }, wind: 2.2 },
  steps: { L: [-70, -50], air: DAY, wind: 0.4, steps: true },
};

const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch();
let failed = false;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => { failed = true; console.log(`[pageerror] ${e.message}`); });
  await page.route('**/sound-check-blank', (r) => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>sound</title>' }));
  await page.goto(`${base}sound-check-blank`);
  for (const [name, scene] of Object.entries(SCENES)) {
    if (only && !only.includes(name)) continue;
    const res = await page.evaluate(async ({ scene, seconds, wav }) => {
      const S = await import('/src/world/Soundscape.js');
      const rows = (n, f) => new Float32Array(Array.from({ length: n }, (_, i) => f(i)).flat());
      const sites = {
        trees: rows(160, (i) => { const a = i * 2.4, d = 4 + Math.sqrt(i) * 3.4; return [Math.cos(a) * d, Math.sin(a) * d, 1, 6]; }),
        rivers: rows(60, (i) => [(i - 30) * 5, 0, 60, 0.5]),
        falls: new Float32Array([0, 0, 120, 14]),
        shores: rows(60, (i) => [150, 0, (i - 30) * 5, 0]),
        fires: new Float32Array([-120, 0.3, 0, 1]),
        top: 120,
      };
      const rate = 44100, ctx = new OfflineAudioContext(2, rate * seconds, rate);
      const t0 = performance.now();
      const engine = new S.SoundEngine(ctx, { seed: 3 });
      const setupMs = performance.now() - t0;
      engine.setVolume(1, 0, 0.02);
      const L = { x: scene.L[0], y: scene.y ?? 1.7, z: scene.L[1], rx: 1, rz: 0, altitude: scene.altitude ?? 1.7 };
      const air = S.airState(scene.air), mix = {}, wind = { strength: scene.wind, gust: 0 };
      const events = [];
      let stepMs = 0, steps = 0;
      const step = (t) => {
        wind.gust = S.gustAt(t, L.x, L.z, 0.8, 0.6) * (0.62 + 0.38 * Math.sin(t * 0.11 + 1) * Math.sin(t * 0.047));
        const a = performance.now();
        S.soundMix(sites, L, air, wind, mix);
        engine.step(t, mix, L, sites.trees);
        stepMs += performance.now() - a; steps++;
        if (scene.steps && steps % 5 === 0) { const names = Object.keys(S.STEP_SOUNDS), n = names[Math.floor(steps / 15) % names.length]; engine.footstep(n, 4, t + 0.02); events.push(n); }
      };
      step(0);
      for (let k = 1; k < seconds * 10; k++) ctx.suspend(k * 0.1).then(() => { step(ctx.currentTime); return ctx.resume(); });
      const buf = await ctx.startRendering();
      const l = buf.getChannelData(0), r = buf.getChannelData(1), n = l.length, from = rate; // skip the fade-in
      let sum = 0, peak = 0, jump = 0, sl = 0, sr = 0;
      for (let i = from; i < n; i++) {
        sum += (l[i] * l[i] + r[i] * r[i]) / 2; sl += l[i] * l[i]; sr += r[i] * r[i];
        peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
        jump = Math.max(jump, Math.abs(l[i] - l[i - 1]), Math.abs(r[i] - r[i - 1]));
      }
      // Spectrum: naive DFT at log-spaced frequencies over a few windows.
      const bands = [60, 125, 250, 500, 1000, 2000, 4000, 8000, 14000], power = bands.map(() => 0);
      const N = 4096;
      for (let w = 0; w < 24; w++) {
        const o = from + Math.floor(((n - from - N) * w) / 23);
        for (let b = 0; b < bands.length; b++) for (const f of [0.84, 1, 1.19]) {
          let re = 0, im = 0;
          const k = (2 * Math.PI * bands[b] * f) / rate;
          for (let i = 0; i < N; i++) { const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N), v = l[o + i] * h; re += v * Math.cos(k * i); im += v * Math.sin(k * i); }
          power[b] += (re * re + im * im) * bands[b]; // per octave
        }
      }
      const top = Math.max(...power);
      const db = (x) => 10 * Math.log10(Math.max(x, 1e-12));
      // Short-term level: quietest and loudest 400 ms.
      let lo = 99, hi = -99;
      for (let i = from; i + rate * 0.4 < n; i += rate * 0.2) { let s = 0; for (let k = 0; k < rate * 0.4; k++) s += l[i + k] ** 2 + r[i + k] ** 2; const v = db(s / (rate * 0.8)); lo = Math.min(lo, v); hi = Math.max(hi, v); }
      let pcm = null;
      if (wav) { pcm = []; for (let i = 0; i < n; i++) pcm.push(Math.round(Math.max(-1, Math.min(1, l[i])) * 32767), Math.round(Math.max(-1, Math.min(1, r[i])) * 32767)); }
      return { rms: db(sum / (n - from)), peak, jump, lo, hi, balance: db(sr / Math.max(1e-12, sl)), bands: power.map((p) => Math.round(db(p / top))), mix, setupMs, stepMs: stepMs / steps, pcm };
    }, { scene, seconds: Number(opt.seconds), wav: !!opt.wav });
    const ok = res.rms > -40 && res.rms < -18 && res.peak < 0.9 && res.jump < 0.35;
    if (!ok) failed = true;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(7)} rms ${res.rms.toFixed(1)} dBFS (${res.lo.toFixed(0)} .. ${res.hi.toFixed(0)})  peak ${res.peak.toFixed(3)}  step ${res.jump.toFixed(3)}  R-L ${res.balance.toFixed(1)} dB  octaves 60..14k: ${res.bands.join(' ')}  setup ${res.setupMs.toFixed(0)} ms, step ${res.stepMs.toFixed(2)} ms`);
    if (opt.wav) {
      mkdirSync(resolve(opt.wav), { recursive: true });
      const data = Buffer.from(Int16Array.from(res.pcm).buffer), h = Buffer.alloc(44);
      h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
      h.writeUInt32LE(44100, 24); h.writeUInt32LE(176400, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
      writeFileSync(resolve(opt.wav, `${name}.wav`), Buffer.concat([h, data]));
    }
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
