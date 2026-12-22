#!/usr/bin/env node
// Listens to the sound of 道士下山: renders pieces and effects offline in headless Chromium, prints levels, clipping and
// clicks, checks the pitch of the strings, and draws spectrograms.
//
//   node tools/game-sound.mjs [music sfx pitch live] [--only town,battle] [--out out/sound] [--seconds 60] [--pass 0]
//     music  whole pieces: loudness, peak, octaves; <name>.png and <name>.wav in --out
//     sfx    every effect: peak and loudness of its loudest 100 ms, all of them on one sheet
//     ride   the motorcycle standing, pulling away, flat out and rolling out, with the music of the town and without
//     live   the real createAudio() on a fake clock: starts, cross-fades, effects, radio, hum
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const argv = process.argv.slice(2), take = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv.splice(i, 2)[1]; };
const only = take('--only')?.split(','), out = take('--out', 'out/sound'), seconds = Number(take('--seconds', 0)), pass = Number(take('--pass', 0));
const what = argv.length ? argv : ['pitch', 'music', 'sfx', 'live'];

const { chromium } = createRequire(import.meta.url)('playwright');
const server = await createServer({ root: resolve(import.meta.dirname, '..'), logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const browser = await chromium.launch();
let failed = false;
const fail = (text) => { failed = true; console.log('FAIL', text); };
const save = (name, url) => { mkdirSync(out, { recursive: true }); writeFileSync(resolve(out, name), Buffer.from(url.split(',')[1], 'base64')); };
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => fail(e.message));
  page.on('console', (m) => { if (m.type() !== 'debug') console.log('[page]', m.text().slice(0, 300)); });
  await page.route('**/blank', (r) => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>sound</title>' }));
  await page.goto(`${server.resolvedUrls.local[0]}blank`);
  await page.evaluate(async () => {
    const S = await import('/src/game/audio/synth.js'), M = await import('/src/game/audio/score.js'), F = await import('/src/game/audio/sfx.js'), A = await import('/src/game/audio/audio.js');
    const db = (x) => 20 * Math.log10(Math.max(x, 1e-6));
    const stats = (buf, from = 0, to = buf.duration, win = 0.1) => {
      const l = buf.getChannelData(0), r = buf.getChannelData(1), a = Math.floor(from * buf.sampleRate), b = Math.min(l.length, Math.floor(to * buf.sampleRate)), w = Math.floor(win * buf.sampleRate);
      let sum = 0, peak = 0, jump = 0, loud = 0, run = 0;
      for (let i = a; i < b; i++) {
        const e = (l[i] ** 2 + r[i] ** 2) / 2;
        sum += e; run += e; if (i - a >= w) run -= (l[i - w] ** 2 + r[i - w] ** 2) / 2;
        loud = Math.max(loud, run / w); peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
        if (i > a) jump = Math.max(jump, Math.abs(l[i] - l[i - 1]));
      }
      return { rms: db(Math.sqrt(sum / (b - a))), peak: db(peak), loud: db(Math.sqrt(loud)), jump };
    };
    // Spectrogram: log frequency 50 Hz .. 12 kHz upwards, 60 dB of colour, octave lines at every C.
    const fft = (re, im) => {
      const n = re.length;
      for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
      for (let len = 2; len <= n; len <<= 1) { const ang = (-2 * Math.PI) / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(ang * k), s = Math.sin(ang * k), a = i + k, b = a + len / 2, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
    };
    const picture = (buf, { width = 1500, height = 420, marks = [] } = {}) => {
      const c = document.createElement('canvas'); c.width = width; c.height = height + 60;
      const g = c.getContext('2d'), img = g.createImageData(width, height), l = buf.getChannelData(0), N = 4096, re = new Float32Array(N), im = new Float32Array(N), pow = new Float32Array(N / 2);
      for (let x = 0; x < width; x++) {
        const o = Math.floor((x / width) * (l.length - N));
        for (let i = 0; i < N; i++) { re[i] = (l[Math.max(0, o) + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); im[i] = 0; }
        fft(re, im);
        for (let i = 0; i < N / 2; i++) pow[i] = db(Math.hypot(re[i], im[i]) / (N / 4));
        for (let y = 0; y < height; y++) {
          const f = 50 * 240 ** (1 - y / height), b = (f * N) / buf.sampleRate, i = Math.floor(b), v = Math.max(0, Math.min(1, ((pow[i] * (1 - b + i) + (pow[i + 1] ?? -99) * (b - i)) + 85) / 60)), at = (y * width + x) * 4;
          img.data[at] = 255 * Math.min(1, v * 1.7); img.data[at + 1] = 255 * v ** 1.7; img.data[at + 2] = 255 * (0.12 + 0.5 * Math.sin(v * 2.6)); img.data[at + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
      g.fillStyle = '#ffffff50'; g.font = '11px sans-serif';
      for (let k = 2; k < 10; k++) { const f = 16.3516 * 2 ** k, y = height * (1 - Math.log(f / 50) / Math.log(240)); if (y > 0 && y < height) { g.fillRect(0, y, width, 1); g.fillText(`C${k}`, 2, y - 2); } }
      g.fillStyle = '#101418'; g.fillRect(0, height, width, 60); g.fillStyle = '#9fd0ff';
      for (let x = 0; x < width; x++) { let hi = 0; const a = Math.floor((x / width) * l.length), b = Math.floor(((x + 1) / width) * l.length); for (let i = a; i < b; i++) hi = Math.max(hi, Math.abs(l[i])); g.fillRect(x, height + 30 - hi * 30, 1, hi * 60 + 1); }
      g.fillStyle = '#fff'; for (const [t, text] of marks) { const x = (t / buf.duration) * width; g.fillRect(x, 0, 1, height); g.save(); g.translate(x + 3, 6); g.rotate(Math.PI / 2); g.fillText(text, 0, -2); g.restore(); }
      return c.toDataURL('image/png');
    };
    const wav = (buf) => {
      const l = buf.getChannelData(0), r = buf.getChannelData(1), v = new DataView(new ArrayBuffer(44 + l.length * 4)), text = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
      text(0, 'RIFF'); v.setUint32(4, 36 + l.length * 4, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, l.length * 4, true);
      for (let i = 0; i < l.length; i++) { v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, l[i])) * 32767, true); v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, r[i])) * 32767, true); }
      return new Promise((done) => { const f = new FileReader(); f.onload = () => done(f.result); f.readAsDataURL(new Blob([v.buffer])); });
    };
    const rate = 44100;
    window.T = { S, M, F, A, db, stats, picture, wav, rate };
  });

  if (what.includes('pitch')) {
    const res = await page.evaluate(() => {
      const { S, rate } = window.T, out = [];
      for (const m of [40, 50, 60, 68, 76, 84]) { // autocorrelation around the period, with a parabola through the top
        const d = S.pluckString(rate, m, 1.7), p = rate / S.hertz(m), at = 9000, n = 9000, score = (k) => { let s = 0; for (let i = 0; i < n; i++) s += d[at + i] * d[at + i + k]; return s; };
        let best = Math.round(p); for (let k = Math.floor(p * 0.9); k <= p * 1.1 + 1; k++) if (score(k) > score(best)) best = k;
        const [a, b, c] = [score(best - 1), score(best), score(best + 1)], q = best + (a - c) / (2 * (a - 2 * b + c));
        const level = (t) => { let s = 0; for (let i = 0; i < 2000; i++) s += d[Math.floor(t * rate) + i] ** 2; return Math.sqrt(s / 2000); };
        out.push([m, 1200 * Math.log2(p / q), window.T.db(level(1) / level(0.05))]);
      }
      return out;
    });
    for (const [m, cents, fall] of res) { console.log(`string ${m}: ${cents.toFixed(1)} cents off, ${fall.toFixed(0)} dB after a second`); if (Math.abs(cents) > 6) fail('out of tune'); }
  }

  if (what.includes('music')) {
    for (const name of (await page.evaluate(() => Object.keys(window.T.M.PIECES))).filter((n) => !only || only.includes(n))) {
      const r = await page.evaluate(async ([name, pass, limit]) => {
        const { S, M, A, stats, picture, wav, rate } = window.T, piece = M.compose(name, pass), long = limit || piece.seconds + 1.5, ctx = new OfflineAudioContext(2, rate * long, rate);
        const bus = new S.Synth(ctx, ctx.destination), fader = bus.bus(A.MIX.music, ctx.destination), t0 = performance.now(), notes = piece.notes.filter((n) => n.t < long);
        for (const n of notes) bus.note(n, n.t + 0.02, fader);
        const buf = await ctx.startRendering(), bands = {}, ms = performance.now() - t0;
        let quiet = 99, top = -99;
        for (let t = 1; t + 4 < long - 1.5; t += 4) { const v = stats(buf, t, t + 4).rms; quiet = Math.min(quiet, v); top = Math.max(top, v); }
        for (const i of new Set(piece.notes.map((n) => n.i))) { // each instrument alone, to judge the balance
          const c2 = new OfflineAudioContext(2, rate * 20, rate), b2 = new S.Synth(c2, c2.destination), f2 = b2.bus(A.MIX.music, c2.destination), its = piece.notes.filter((n) => n.i === i), from = its[0].t;
          for (const n of its) if (n.t - from < 19) b2.note(n, n.t - from, f2);
          bands[i] = stats(await c2.startRendering()).loud;
        }
        return { ...stats(buf), quiet, top, seconds: piece.seconds, bars: piece.bars, notes: notes.length, bands, ms, png: picture(buf), wav: await wav(buf) };
      }, [name, pass, seconds]);
      save(`${name}${pass || ''}.png`, r.png); save(`${name}${pass || ''}.wav`, r.wav);
      console.log(`${name.padEnd(9)} ${r.seconds.toFixed(1)} s, ${r.bars} bars, ${r.notes} notes   rms ${r.rms.toFixed(1)} (${r.quiet.toFixed(0)} .. ${r.top.toFixed(0)}) dBFS  peak ${r.peak.toFixed(1)}  step ${r.jump.toFixed(2)}  drawn in ${(r.ms / 1000).toFixed(1)} s   ${Object.entries(r.bands).map(([k, v]) => `${k} ${v.toFixed(0)}`).join('  ')}`);
      if (r.peak > -3 || r.rms > -21 || r.rms < -34) fail(`${name}: level`);
    }
  }

  if (what.includes('sfx')) {
    const r = await page.evaluate(async (only) => {
      const { S, F, stats, picture, wav, rate } = window.T, names = Object.keys(F.SFX).filter((n) => !only || only.includes(n)), slot = 1.6, ctx = new OfflineAudioContext(2, rate * slot * names.length, rate), s = new S.Synth(ctx, ctx.destination), bus = s.bus(1, ctx.destination);
      names.forEach((n, i) => F.playSfx(s, n, i * slot + 0.02, bus));
      const buf = await ctx.startRendering(), small = new OfflineAudioContext(2, buf.length, rate), src = small.createBufferSource(); // once more through the speaker of a phone
      src.buffer = buf;
      let node = src; for (let i = 0; i < 2; i++) { const cut = small.createBiquadFilter(); cut.type = 'highpass'; cut.frequency.value = 450; node.connect(cut); node = cut; }
      node.connect(small.destination); src.start();
      const thin = await small.startRendering();
      return { list: names.map((n, i) => ({ n, ...stats(buf, i * slot, (i + 1) * slot), thin: stats(thin, i * slot, (i + 1) * slot).loud })), png: picture(buf, { width: Math.max(500, names.length * 46), marks: names.map((n, i) => [i * slot, n]) }), wav: await wav(buf) };
    }, only);
    save('sfx.png', r.png); save('sfx.wav', r.wav);
    for (const q of r.list) { console.log(`${q.n.padEnd(11)} loudest 100 ms ${q.loud.toFixed(1)}  peak ${q.peak.toFixed(1)}  on a phone ${q.thin.toFixed(1)}`); if (q.peak > -0.5) fail(`${q.n} clips`); }
  }

  if (what.includes('live')) {
    const r = await page.evaluate(async () => {
      const { A, stats, picture, wav, rate } = window.T, long = 34, ctx = new OfflineAudioContext(2, rate * long, rate), camera = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1.7, 0, 1] } }, marks = [];
      Object.defineProperty(ctx, 'state', { value: 'running' });
      const audio = A.createAudio({ createContext: () => ctx, doc: null, win: null });
      const plan = [[0, 'town', () => audio.music('town')], [5, 'alert', () => audio.sfx('alert')], [5.4, 'battle', () => audio.music('battle', { fade: 0.4 })], [8, 'hit-huo', () => audio.sfx('hit-huo')], [9, 'hit-shui', () => audio.sfx('hit-shui')], [10, 'hit-jin', () => audio.sfx('hit-jin')], [11, 'caught', () => audio.sfx('caught')], [12, 'town again', () => audio.music('town')], [17, 'radio 2', () => audio.melody(2)], [29, 'hum right', () => { audio.music(null); audio.hum(1, { x: 8, y: 1, z: -4 }); }]];
      audio.music('title'); audio.start();
      let cost = 0, worst = 0;
      const step = () => { while (plan.length && plan[0][0] <= ctx.currentTime + 1e-6) { const [t, n, fn] = plan.shift(); marks.push([t, n]); fn(); } const a = performance.now(); audio.update(0.05, camera); const d = performance.now() - a; cost += d; worst = Math.max(worst, d); };
      step();
      for (let t = 0.05; t < long; t += 0.05) ctx.suspend(t).then(() => { step(); return ctx.resume(); });
      const buf = await ctx.startRendering();
      return { town: stats(buf, 1.5, 4.9), battle: stats(buf, 6.6, 7.9), hit: stats(buf, 8, 8.4), again: stats(buf, 14, 16.9), radio: stats(buf, 18.5, 28), hum: stats(buf, 32.5, 34), all: stats(buf), worst, cost: cost / (long * 20), png: picture(buf, { marks }), wav: await wav(buf) };
    });
    save('live.png', r.png); save('live.wav', r.wav);
    for (const k of ['town', 'battle', 'hit', 'again', 'radio', 'hum', 'all']) console.log(`live ${k.padEnd(7)} rms ${r[k].rms.toFixed(1)}  loudest ${r[k].loud.toFixed(1)}  peak ${r[k].peak.toFixed(1)}  step ${r[k].jump.toFixed(2)}`);
    console.log(`update ${r.cost.toFixed(2)} ms on average, ${r.worst.toFixed(1)} ms at worst`);
    if (r.all.peak > -0.5) fail('clips');
  }

  if (what.includes('ride')) {
    const r = await page.evaluate(async () => {
      const { A, stats, picture, wav, rate } = window.T, out = {};
      for (const music of [false, true]) {
        const long = 15, ctx = new OfflineAudioContext(2, rate * long, rate), camera = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1.7, 4, 1] } };
        Object.defineProperty(ctx, 'state', { value: 'running' });
        const audio = A.createAudio({ createContext: () => ctx, doc: null, win: null }), rev = (t) => (t < 3 ? 0 : t < 6 ? (t - 3) / 3 : t < 9 ? 1 : Math.max(0, 1 - (t - 9) / 3)), at = { x: 0, y: 0, z: 0 };
        audio.start(); if (music) audio.music('town');
        const step = () => { const t = ctx.currentTime; if (t < 13) audio.engine(1, { ...at, rev: rev(t), load: t < 3 || t > 9 ? 0 : t < 6 ? 0.9 : 0.4 }); audio.update(0.05, camera); };
        step();
        for (let t = 0.05; t < long; t += 0.05) ctx.suspend(t).then(() => { step(); return ctx.resume(); });
        const buf = await ctx.startRendering(), small = new OfflineAudioContext(2, buf.length, rate), src = small.createBufferSource();
        src.buffer = buf;
        let node = src; for (let i = 0; i < 2; i++) { const cut = small.createBiquadFilter(); cut.type = 'highpass'; cut.frequency.value = 450; node.connect(cut); node = cut; }
        node.connect(small.destination); src.start();
        const thin = await small.startRendering(), parts = { stands: [1, 3], pulls: [4, 6], flat: [7, 9], rolls: [10, 12], gone: [14, 15] };
        out[music ? 'with music' : 'alone'] = { parts: Object.entries(parts).map(([n, [a, b]]) => [n, stats(buf, a, b), stats(thin, a, b).rms]), png: picture(buf, { marks: Object.entries(parts).map(([n, [a]]) => [a, n]) }), wav: await wav(buf) };
      }
      return out;
    });
    for (const [k, q] of Object.entries(r)) { save(`ride-${k.split(' ')[0]}.png`, q.png); save(`ride-${k.split(' ')[0]}.wav`, q.wav); for (const [n, m, thin] of q.parts) { console.log(`ride ${k.padEnd(10)} ${n.padEnd(6)} rms ${m.rms.toFixed(1)}  loudest ${m.loud.toFixed(1)}  peak ${m.peak.toFixed(1)}  on a phone ${thin.toFixed(1)}`); if (m.peak > -0.5) fail('clips'); } }
  }
} finally { await browser.close(); await server.close(); }
process.exit(failed ? 1 : 0);
