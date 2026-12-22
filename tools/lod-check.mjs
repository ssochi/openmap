// Compare the detail levels of assets with the real renderer: silhouette area (m2), mean brightness, triangles
// and draws of every level, relative to the model itself. A step of more than ~10 % is visible when a tree
// changes level while the camera moves.
//   node tools/lod-check.mjs tree.oak,tree.pine [--mobile] [--px 0.11]     (px = metres per pixel)
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const names = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--px') || 'tree.oak,tree.elder,tree.birch,tree.poplar,tree.blossom,tree.pine,tree.fir,tree.spruce';
const tier = args.includes('--mobile') ? 'mobile' : 'full';
const LEVELS = tier === 'mobile' ? [0, 1, 2, 3] : [0, 0.5, 1, 2, 2.5, 3];
const px = args.includes('--px') ? Number(args[args.indexOf('--px') + 1]) : 0.11;
mkdirSync(resolve(root, 'out'), { recursive: true });
writeFileSync(resolve(root, 'out/lod-check.html'), `<body><script type="module">
import * as THREE from 'three'; import { setShaderTier } from '/src/render/tier.js'; import { assetParts } from '/src/assets/index.js'; import { setSceneFromPreset } from '/src/render/scene.js'; import { PRESETS } from '/src/render/presets.js';
if ('${tier}' === 'mobile') setShaderTier('mobile');
setSceneFromPreset({ ...PRESETS.day, fog: { ...PRESETS.day.fog, density: 0 }, clouds: { ...PRESETS.day.clouds, shadow: 0 } });
const r = new THREE.WebGLRenderer({ antialias: false }); r.setSize(256, 256, false); r.setClearColor(0x000000, 0); r.outputColorSpace = THREE.LinearSRGBColorSpace;
const rt = new THREE.WebGLRenderTarget(256, 256, { samples: 4 });
const LEVELS = '${tier}' === 'mobile' ? [0, 1, 2, 3] : [0, 0.5, 1, 2, 2.5, 3];
window.measure = (name, px, seeds = 3) => { const out = [];
  for (const level of LEVELS) { let area = 0, lum = 0, n = 0, tris = 0, parts = 0;
    for (let seed = 1; seed <= seeds; seed++) for (const yaw of [0, 2]) {
      const g = new THREE.Group(); const ps = assetParts(name, { seed }, level); parts = ps.length;
      for (const p of ps) { const m = new THREE.InstancedMesh(p.geometry, p.material, 1); m.setMatrixAt(0, new THREE.Matrix4()); m.frustumCulled = false; g.add(m); if (!yaw) tris += (p.geometry.index ? p.geometry.index.count : p.geometry.attributes.position.count) / 3; }
      const s = new THREE.Scene(); s.add(g); const h = 128 * px; const c = new THREE.OrthographicCamera(-h, h, h, -h, 0.1, 200); c.position.set(Math.sin(yaw) * 60, 20 + 8, Math.cos(yaw) * 60); c.lookAt(0, 8, 0); c.updateMatrixWorld();
      // On black and on white: the difference is what shows through (cut-outs on phones do not write alpha).
      const [b, w] = [0x000000, 0xffffff].map((back) => { r.setClearColor(back, 1); r.setRenderTarget(rt); r.clear(); r.render(s, c); const px = new Uint8Array(256 * 256 * 4); r.readRenderTargetPixels(rt, 0, 0, 256, 256, px); return px; });
      for (let i = 0; i < b.length; i += 4) { const a = 1 - (w[i] - b[i] + w[i + 1] - b[i + 1] + w[i + 2] - b[i + 2]) / 765; if (a > 0) { area += a * px * px; lum += (0.2126 * b[i] + 0.7152 * b[i + 1] + 0.0722 * b[i + 2]) / 255; n += a; } } }
    out.push([+(area / seeds / 2).toFixed(1), +(lum / n).toFixed(3), Math.round(tris / seeds), parts]); }
  return out; };
window.ready = true;<\/script></body>`);
const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } }); await server.listen();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try { const page = await browser.newPage(); page.on('pageerror', (e) => console.log('PAGEERROR', e.message)); page.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 500)));
  await page.goto(`${server.resolvedUrls.local[0]}out/lod-check.html`); await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
  for (const n of names.split(',')) { const m = await page.evaluate(([n, px]) => window.measure(n, px), [n, px]); console.log(n.padEnd(14), m.map((x, i) => `L${LEVELS[i]} ${x[0]}m2 ${(100 * (x[0] / m[0][0] - 1)).toFixed(0)}% lum ${x[1]} ${(100 * (x[1] / m[0][1] - 1)).toFixed(0)}% tris ${x[2]} parts ${x[3]}`).join(' | ')); }
} finally { await browser.close(); await server.close(); }
