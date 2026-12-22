#!/usr/bin/env node
// Packages the game (src/game/main.js) as ONE self-contained page: our code inlined, three.js from jsDelivr through an
// import map, finished models as an asset pack.
//   node tools/game-artifact.mjs [--out out/daoshi] [--no-assets]
// Check it in a sandboxed frame with node tools/game-artifact-check.mjs.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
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
  args.includes('--no-assets') ? null : buildAssetPack(['yunjiao'], { maps: [{ id: 'yunjiao', load: () => import('../maps/yunjiao.js') }] }),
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
const pack = packed && (({ left, ...p }) => p)(packed);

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
#om-boot { position: fixed; inset: 0; z-index: 50; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; background: #fbf3df; color: #2a2523; }
#om-boot b { font-size: 40px; letter-spacing: .24em; margin-right: -.24em; }
#om-boot span { font-size: 14px; opacity: .7; max-width: 80vw; text-align: center; line-height: 1.6; }
#om-boot i { width: 160px; height: 4px; border-radius: 4px; background: #e9dcc0; overflow: hidden; }
#om-boot i::after { content: ""; display: block; width: 40%; height: 100%; background: #f0803c; animation: b 1.3s ease-in-out infinite; }
@keyframes b { from { transform: translateX(-100%); } to { transform: translateX(260%); } }
#om-boot button { height: 44px; padding: 0 28px; border: 0; border-radius: 22px; background: #1f4f4a; color: #fff; font: 600 15px ${FONT}; }
</style>
<script type="importmap">${JSON.stringify({ imports: { three: `${cdn}build/three.module.js`, 'three/addons/': `${cdn}examples/jsm/` } })}</script>
</head>
<body>
<div id="om-boot"><b>道士下山</b><i></i><span>正在请妖怪们起床…</span></div>
<script>
(function () {
  function fail(why) {
    var boot = document.getElementById('om-boot');
    if (!boot || boot.dataset.failed) return;
    boot.dataset.failed = 1;
    boot.querySelector('i').remove();
    boot.querySelector('span').textContent = why;
    var b = document.createElement('button');
    b.textContent = '再试一次';
    b.onclick = function () { location.reload(); };
    boot.append(b);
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
