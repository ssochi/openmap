#!/usr/bin/env node
// Frame-time benchmark: flies a fixed camera path over a map at each quality level and reports
// mean / p95 frame time (GPU included), draw calls, triangles and shader programs.
//
//   node tools/perf.mjs demo
//   node tools/perf.mjs demo --quality low,medium,high,ultra --frames 40 --size 1280x720 --json out/perf.json
//
// Headless Chromium renders with SwiftShader (software GL): absolute numbers say nothing about a
// real GPU, they are only comparable with other runs on the same machine. Use them to spot
// regressions (a pass that doubles the frame time, an exploding draw-call count).
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const opt = { quality: 'low,medium,high', frames: '40', size: '1280x720', timeout: '600', json: null, gpu: false };
const FLAGS = new Set(['gpu']);
let map = null;
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) { const k = args[i].slice(2); opt[k] = FLAGS.has(k) ? true : args[++i]; } else map = args[i];
}
if (!map) {
  console.error('usage: node tools/perf.mjs <map> [--quality low,medium,high,ultra] [--frames 40] [--size 1280x720] [--json out.json] [--gpu]');
  process.exit(1);
}
const [width, height] = opt.size.split('x').map(Number);
const levels = opt.quality.split(',');

const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  args: opt.gpu ? ['--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
});
const results = [];
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => { failed = true; console.log(`[pageerror] ${e.message}`); });
  page.on('console', (m) => { if (m.type() === 'error') console.log(`[error] ${m.text()}`); });
  const renderer = await (async () => {
    await page.goto("about:blank");
    return page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      return gl ? (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : 'no webgl2';
    });
  })();
  console.log(`map=${map}  ${width}x${height}  ${opt.frames} frames per level  renderer: ${renderer}`);
  if (/swiftshader/i.test(renderer)) console.log('NOTE: SwiftShader (software GL) - numbers are only comparable with other SwiftShader runs on this machine.');
  for (const q of levels) {
    const t0 = Date.now();
    await page.goto(`${base}?map=${encodeURIComponent(map)}&quality=${q}&perf=${opt.frames}&panel=0`);
    try {
      await page.waitForFunction(() => window.__ready === true, null, { timeout: Number(opt.timeout) * 1000, polling: 500 });
    } catch (e) {
      failed = true;
      console.log(`[timeout] ${q}: ${e.message.split('\n')[0]}`);
      continue;
    }
    const r = await page.evaluate(() => window.__perf || null);
    if (!r) { failed = true; console.log(`[failed] ${q}: no result`); continue; }
    r.requested = q;
    r.seconds = Number(((Date.now() - t0) / 1000).toFixed(1));
    results.push(r);
  }
} finally {
  await browser.close();
  await server.close();
}

const pad = (v, n) => String(v).padStart(n);
console.log(`\n${'quality'.padEnd(8)} ${pad('mean ms', 8)} ${pad('p95 ms', 8)} ${pad('max ms', 8)} ${pad('calls', 7)} ${pad('triangles', 10)} ${pad('programs', 8)} ${pad('passes', 6)}`);
for (const r of results) {
  console.log(`${r.requested.padEnd(8)} ${pad(r.meanMs, 8)} ${pad(r.p95Ms, 8)} ${pad(r.maxMs, 8)} ${pad(r.calls, 7)} ${pad(r.triangles, 10)} ${pad(r.programs, 8)} ${pad(r.postPasses, 6)}`);
}
if (opt.json) {
  mkdirSync(dirname(resolve(opt.json)), { recursive: true });
  writeFileSync(opt.json, JSON.stringify({ map, size: opt.size, frames: Number(opt.frames), results }, null, 2));
}
process.exit(failed ? 1 : 0);
