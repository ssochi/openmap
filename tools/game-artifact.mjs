#!/usr/bin/env node
// Packages the game (src/game/main.js) as ONE self-contained page: our code inlined, three.js from jsDelivr through an
// import map, finished models as an asset pack.
//   node tools/game-artifact.mjs [--out out/daoshi] [--no-assets]
// Check it in a sandboxed frame with node tools/game-artifact-check.mjs.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { ROAD_CSS, roadPage } from '../src/game/ui/road.js';
import { compile, unit } from '../src/game/ui/style.js';
import { buildAssetPack } from './asset-pack.mjs';

const repo = resolve(fileURLToPath(import.meta.url), '../..'), args = process.argv.slice(2), at = args.indexOf('--out');
const out = resolve(at < 0 ? join(repo, 'out/daoshi') : args[at + 1]);
const die = (m) => { console.error(`game-artifact: ${m}`); process.exit(1); };
const { version } = JSON.parse(readFileSync(join(repo, 'node_modules/three/package.json'), 'utf8'));
const cdn = `https://cdn.jsdelivr.net/npm/three@${version}/`;

const entry = join(repo, 'src/game/main.js');
const [result, packed] = await Promise.all([
  build({
    root: repo, configFile: false, logLevel: 'warn', publicDir: false,
    build: {
      write: false, minify: false, target: 'es2022', lib: { entry, formats: ['es'], fileName: () => 'game.js' },
      rollupOptions: { external: (id) => id === 'three' || id.startsWith('three/'), output: { codeSplitting: false } },
    },
  }),
  args.includes('--no-assets') ? null : buildAssetPack(['yunjiao'], { all: true, maps: [{ id: 'yunjiao', load: () => import('../maps/yunjiao.js') }] }),
]);
const files = [result].flat().flatMap((r) => r.output);
if (files.length !== 1 || files[0].type !== 'chunk') die(`expected one chunk, got ${files.map((f) => f.fileName)}`);
const [chunk] = files;
const foreign = chunk.moduleIds.filter((id) => !(id.startsWith(join(repo, 'src') + sep) || id.startsWith(join(repo, 'maps') + sep) || /^\0(rolldown|vite)\//.test(id)));
if (foreign.length) die(`code from outside src/ and maps/: ${foreign.join(', ')}`);
const imports = [...chunk.imports, ...chunk.dynamicImports].filter((s) => s !== 'three' && !s.startsWith('three/addons/'));
if (imports.length) die(`unexpected imports: ${imports}`);
if (/<\/script|<!--/i.test(chunk.code)) die('the code contains "</script" or "<!--": write it differently');
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
// What is worth its bytes goes along finished (ms of generating saved per KiB, on this machine); the names of all parts go
// along in any case, so that the page makes them ahead, a few at a time (engine.js: warmAssets).
const WORTH = 0.15;
const pack = packed && { version: packed.version, assets: {}, plan: { full: [], mobile: [] } };
for (const [name, a] of Object.entries(packed?.assets ?? {})) {
  for (const tier of ['full', 'mobile']) pack.plan[tier].push(...Object.keys(a.keys[tier]));
  if (a.ms >= WORTH * a.kib) pack.assets[name] = a;
}

const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif';
const page = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
<title>道士下山</title>
<meta name="claude:search" content="道士下山：手绘卡通风格的 3D 开放野外收妖冒险游戏。扮演现代小道士，走进山野，用符纸和可爱的妖怪立约，回合制五行对战，挑战满仓馆馆主。电脑和手机都能玩（monster taming RPG, three.js, Chinese folklore）。">
<style>
html, body { margin: 0; height: 100%; overflow: hidden; background: #bfe0ea; font-family: ${FONT}; }
${compile(ROAD_CSS)}
#om-boot { position: fixed; z-index: 50; }
#om-boot button { height: 48px; padding: 0 30px; border: 0; border-radius: 17px 13px 18px 12px; background: #f0803c; box-shadow: 0 3px 0 #b85518; color: #2a2523; font: 700 16px ${FONT}; margin-top: 8px; }
</style>
<script type="importmap">${JSON.stringify({ imports: { three: `${cdn}build/three.module.js`, 'three/addons/': `${cdn}examples/jsm/` } })}</script>
</head>
<body>
<div id="om-boot" class="load">${roadPage('正在请妖怪们起床…')}</div>
<script>
(function () {
  var u = (${unit})(innerWidth, innerHeight), st = document.getElementById('om-boot').style;
  st.setProperty('--u', u + 'px'); st.setProperty('--t', u + 'px');
  function fail(why) {
    var boot = document.getElementById('om-boot');
    if (!boot || boot.dataset.failed) return;
    boot.dataset.failed = 1;
    boot.querySelector('.line').remove();
    boot.querySelector('.word').textContent = why;
    var b = document.createElement('button');
    b.textContent = '再试一次';
    b.onclick = function () { location.reload(); };
    boot.querySelector('.say2').append(b);
  }
  addEventListener('error', function (e) { if (e.target && e.target.tagName === 'SCRIPT') fail('3D 引擎没有下载成功，请检查网络。'); }, true);
  setTimeout(function () { fail('等了很久还没有打开，可能是网络较慢。'); }, 45000);
})();
</script>
<script>globalThis.__OPENMAP_ASSETS = ${json(pack)};</script>
<script type="module">
${chunk.code}
</script>
</body>
</html>
`;
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), page);
const mb = (n) => `${(n / 1048576).toFixed(2)} MB`;
console.log(`${join(out, 'index.html')}  ${mb(Buffer.byteLength(page))} (code ${mb(chunk.code.length)}, models ${mb(json(pack).length)})`);
if (Buffer.byteLength(page) > 15.5 * 1048576) die('over the 16 MB limit');
