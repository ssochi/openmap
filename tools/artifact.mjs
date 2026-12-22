#!/usr/bin/env node
// Packages the explorer (src/explore/main.js) as ONE self-contained index.html for a claude.ai artifact:
// a boot splash, an import map that loads three.js from jsDelivr, the map thumbnails as data URIs and
// our own code (src/ + maps/) bundled by Vite into a single inline <script type="module">.
//
//   node tools/artifact.mjs                       build out/explore/index.html (renders missing thumbnails)
//   node tools/artifact.mjs --thumbs              re-render every thumbnail first (--thumbs=demo,hello: only these)
//   node tools/artifact.mjs --check               then run tools/artifact-check.mjs on the result
//   node tools/artifact.mjs --check -- --smoke    arguments after -- go to artifact-check
//   options: --out <dir>          output directory (default out/explore)
//            --entry <file>       bundle entry (default src/explore/main.js)
//            --thumbs-dir <dir>   thumbnail cache, shared by every --out (default out/explore/thumbs)
//            --no-thumbs          embed no thumbnails (and render none)
//            --no-assets          embed no asset pack (tools/asset-pack.mjs): the page generates every model
//
// Thumbnails: each map of MAPS (src/explore/catalog.js) at the viewer's default view, rendered by
// tools/shot.mjs at 640x360 as JPEG ('?map=<id>&quality=high'). A heavy map takes 15-30 s on SwiftShader,
// so cached ones are reused; the build names those that the map or the renderer has outrun since.
// The bundle may only contain modules from src/, maps/ and the entry (plus the bundler's runtime
// helper): three.js and three/addons stay external and come from the CDN through the import map.
// The boot splash (#om-boot) is rendered with ui.js's splashCSS / splashMarkup, so it looks exactly
// like the UI's loading overlay that main.js swaps in; it turns into an error message if the module
// script cannot start (e.g. the CDN is unreachable).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { markThumb, staleThumbs, thumbStamp } from './artifact-thumbs.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const THUMB_SIZE = '640x360';
const THUMB_QUALITY = 72;
const MAX_BYTES = 16 * 1024 * 1024; // claude.ai artifact limit
const TITLE = 'openmap 地图漫游';
const SEARCH = 'openmap 地图漫游：用 three.js 实时渲染的 3D 风格化地形漫游页面。'
  + '可以步行、飞行或环绕观察，在手绘卡通风格的草甸、湖泊、山脉和森林之间自由穿行，并调节时间、天气和粒子效果。'
  + '也可称为 3D 地图漫游、第一人称探索或风格化地形演示（real-time 3D stylised landscape explorer）。';
const SOURCE_URL = 'https://github.com/ssochi/openmap';
const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif';

const rel = (p) => relative(process.cwd(), p) || '.';
const kib = (n) => (n >= 1 << 20 ? `${(n / (1 << 20)).toFixed(2)} MiB` : `${(n / 1024).toFixed(1)} KiB`);
function die(msg) {
  console.error(`artifact: ${msg}`);
  process.exit(1);
}

// ------------------------------------------------------------------ options

const argv = process.argv.slice(2);
const dashDash = argv.indexOf('--');
const args = dashDash < 0 ? argv : argv.slice(0, dashDash);
const checkArgs = dashDash < 0 ? [] : argv.slice(dashDash + 1);
const VALUES = new Set(['out', 'entry', 'thumbs-dir']);
const FLAGS = new Set(['thumbs', 'no-thumbs', 'no-assets', 'check', 'help']);
const opt = {
  out: join(repo, 'out/explore'),
  entry: join(repo, 'src/explore/main.js'),
  'thumbs-dir': join(repo, 'out/explore/thumbs'),
  thumbs: false, 'no-thumbs': false, 'no-assets': false, check: false, help: false,
};
for (let i = 0; i < args.length; i++) {
  const m = /^--([a-z-]+)(?:=(.*))?$/s.exec(args[i]);
  if (!m || !(VALUES.has(m[1]) || FLAGS.has(m[1]))) die(`unknown argument "${args[i]}" (try --help)`);
  const [, key, value] = m;
  if (VALUES.has(key)) {
    const v = value ?? args[++i];
    if (!v) die(`--${key} needs a value`);
    opt[key] = resolve(v);
  } else {
    opt[key] = key === 'thumbs' && value ? value.split(',').filter(Boolean) : true;
  }
}
if (opt.help) {
  const lines = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1);
  console.log(lines.slice(0, lines.findIndex((l) => !l.startsWith('//'))).map((l) => l.slice(3)).join('\n'));
  process.exit(0);
}
if (!existsSync(opt.entry)) die(`entry ${rel(opt.entry)} does not exist`);

const { MAPS, DEFAULT_MAP, DEFAULT_MAP_TOUCH } = await import(pathToFileURL(join(repo, 'src/explore/catalog.js')).href);
const ids = MAPS.map((m) => m.id);
if (Array.isArray(opt.thumbs)) {
  const unknown = opt.thumbs.filter((id) => !ids.includes(id));
  if (unknown.length) die(`--thumbs: unknown map(s) ${unknown.join(', ')}; known: ${ids.join(', ')}`);
}
const threeDir = join(repo, 'node_modules/three');
const threeVersion = JSON.parse(readFileSync(join(threeDir, 'package.json'), 'utf8')).version;
const CDN = `https://cdn.jsdelivr.net/npm/three@${threeVersion}/`;
const IMPORT_MAP = { imports: { three: `${CDN}build/three.module.js`, 'three/addons/': `${CDN}examples/jsm/` } };

// ------------------------------------------------------------------ 1. bundle

const { build } = await import('vite');
const t0 = Date.now();
const result = await build({
  root: repo,
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  build: {
    write: false,
    minify: false,
    target: 'es2022',
    outDir: join(opt.out, '.vite'), // never written (write: false); keeps Vite away from dist/
    emptyOutDir: false,
    lib: { entry: opt.entry, formats: ['es'], fileName: () => 'explore.js' },
    rollupOptions: {
      external: (id) => id === 'three' || id.startsWith('three/'),
      output: { codeSplitting: false },
    },
  },
});
const bundleSecs = (Date.now() - t0) / 1000;
const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output);
const chunks = outputs.filter((o) => o.type === 'chunk');
const stray = outputs.filter((o) => o.type !== 'chunk').map((o) => o.fileName);
if (chunks.length !== 1 || stray.length) {
  die(`expected exactly one chunk and no assets, got ${chunks.length} chunk(s) [${chunks.map((c) => c.fileName).join(', ')}] and assets [${stray.join(', ')}]`);
}
const chunk = chunks[0];

// Only our own code may be inlined: src/, maps/, the entry itself and the bundler's runtime helper.
const SRC = join(repo, 'src') + sep, MAPS_DIR = join(repo, 'maps') + sep;
const isRuntime = (id) => /^\0(rolldown|vite)\//.test(id);
const foreign = chunk.moduleIds.filter((id) => !(id === opt.entry || id.startsWith(SRC) || id.startsWith(MAPS_DIR) || isRuntime(id)));
if (foreign.length) {
  const helper = foreign.some((id) => id.startsWith('\0@oxc-project+runtime'))
    ? '\n  (an oxc transform helper: some syntax was lowered, e.g. a tagged template containing "</script" - rewrite that code)' : '';
  die(`the bundle would inline code from outside src/ and maps/ (third-party code must stay external):\n  ${foreign.map((id) => JSON.stringify(id)).join('\n  ')}${helper}`);
}

// ------------------------------------------------------------------ 2. inspect + escape the code

const { parseSync } = await import('rolldown/utils').catch(() => die('cannot import rolldown/utils (comes with Vite 8) for the bundle checks'));
const parse = (code) => {
  const r = parseSync('explore.js', code, { sourceType: 'module', lang: 'js' });
  if (r.errors.length) die(`the bundle does not parse: ${r.errors.map((e) => e.message).join('; ')}`);
  return r;
};
function walk(node, fn, parent = null) {
  if (Array.isArray(node)) { for (const n of node) walk(n, fn, parent); return; }
  if (!node || typeof node !== 'object' || typeof node.type !== 'string') return;
  fn(node, parent);
  for (const key in node) {
    const v = node[key];
    if (v && typeof v === 'object') walk(v, fn, node);
  }
}
const lineCol = (code, i) => {
  const before = code.slice(0, i);
  const line = before.split('\n').length;
  return `${line}:${i - before.lastIndexOf('\n')}`;
};

const code = chunk.code;
const parsed = parse(code);

// Bare imports: only 'three' and 'three/addons/...' may remain, and every addon must exist in the
// installed three (the CDN serves the same version).
const specifiers = new Set();
walk(parsed.program, (node) => {
  if (/^(ImportDeclaration|ExportNamedDeclaration|ExportAllDeclaration)$/.test(node.type) && node.source) specifiers.add(node.source.value);
  if (node.type === 'ImportExpression') specifiers.add(node.source.type === 'Literal' ? node.source.value : `<non-literal import() at ${lineCol(code, node.start)}>`);
});
for (const s of [...chunk.imports, ...chunk.dynamicImports]) specifiers.add(s);
const badImports = [...specifiers].filter((s) => !(s === 'three' || s.startsWith('three/addons/')));
if (badImports.length) die(`only 'three' and 'three/addons/...' may stay as imports, found: ${badImports.join(', ')}`);
const missingAddons = [...specifiers].filter((s) => s.startsWith('three/addons/') && !existsSync(join(threeDir, 'examples/jsm', s.slice('three/addons/'.length))));
if (missingAddons.length) die(`these addons do not exist in three@${threeVersion} (the CDN would 404): ${missingAddons.join(', ')}`);

// "</script" ends the inline script wherever it appears, and "<!--" (followed later by "<script") can
// make the HTML parser swallow the real end tag. Both may only occur inside string / untagged template
// literals or comments, where "<\/script" and "\x3C!--" mean the same thing.
const safe = parsed.comments.map((c) => [c.start, c.end, 'comment']);
walk(parsed.program, (node, parent) => {
  if (node.type === 'Literal' && typeof node.value === 'string') safe.push([node.start, node.end, 'string']);
  if (node.type === 'TemplateLiteral') {
    const kind = parent && parent.type === 'TaggedTemplateExpression' ? 'tagged template' : 'template';
    for (const q of node.quasis) safe.push([q.start, q.end, kind]);
  }
});
const hits = [...code.matchAll(/<\/script|<!--/gi)].map((m) => m.index);
const unsafe = [];
for (const i of hits) {
  const len = code.startsWith('<!--', i) ? 4 : 8;
  const where = safe.find(([s, e]) => s <= i && i + len <= e);
  if (!where || where[2] === 'tagged template') {
    const line = code.slice(code.lastIndexOf('\n', i) + 1, code.indexOf('\n', i) < 0 ? undefined : code.indexOf('\n', i));
    unsafe.push(`  explore.js:${lineCol(code, i)} (${where ? where[2] : 'code'}): ${line.trim().slice(0, 160)}`);
  }
}
if (unsafe.length) die(`cannot escape "</script" / "<!--" outside string literals and comments:\n${unsafe.join('\n')}`);
let script = code;
for (const i of [...hits].sort((a, b) => b - a)) {
  script = script.startsWith('<!--', i) ? `${script.slice(0, i)}\\x3C${script.slice(i + 1)}` : `${script.slice(0, i + 1)}\\${script.slice(i + 1)}`;
}
if (/<\/script|<!--/i.test(script)) die('internal error: escaping left "</script" or "<!--" behind');
const strings = (program) => {
  const out = [];
  walk(program, (n) => {
    if (n.type === 'Literal' && typeof n.value === 'string') out.push(n.value);
    if (n.type === 'TemplateElement') out.push(n.value.cooked);
  });
  return out;
};
if (hits.length) {
  const a = strings(parsed.program), b = strings(parse(script).program);
  if (a.length !== b.length || a.some((s, i) => s !== b[i])) die('internal error: escaping changed the value of a string literal');
}

// ------------------------------------------------------------------ 3. thumbnails

const warnings = [];
const thumbsDir = opt['thumbs-dir'];
function renderThumb(id) {
  const file = join(thumbsDir, `${id}.jpg`);
  const part = join(thumbsDir, `${id}.part.jpg`); // never leave a broken thumbnail in the cache
  rmSync(part, { force: true });
  const stamp = thumbStamp(repo, id);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [
    join(repo, 'tools/shot.mjs'), part, `?map=${encodeURIComponent(id)}&quality=high`,
    `--size=${THUMB_SIZE}`, `--jpeg-quality=${THUMB_QUALITY}`, '--timeout=300',
  ], { cwd: repo, encoding: 'utf8', maxBuffer: 64 << 20 });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  if (r.status === 0 && existsSync(part) && statSync(part).size > 1000) {
    renameSync(part, file);
    markThumb(thumbsDir, id, stamp);
    console.log(`  ${id}: ${secs} s, ${kib(statSync(file).size)}`);
    return;
  }
  rmSync(part, { force: true });
  const tail = `${r.stdout || ''}${r.stderr || ''}${r.error ? r.error.message : ''}`.trim().split('\n').slice(-15).map((l) => `      ${l.slice(0, 300)}`).join('\n');
  console.log(`  ${id}: FAILED after ${secs} s (exit ${r.status ?? r.signal})\n${tail}`);
  warnings.push(`thumbnail of "${id}" failed to render; ${existsSync(file) ? 'kept the previous one' : 'the page shows placeholder art for it'}`);
}

const thumbs = {};
if (!opt['no-thumbs']) {
  mkdirSync(thumbsDir, { recursive: true });
  const todo = ids.filter((id) => (opt.thumbs === true ? true : Array.isArray(opt.thumbs) ? opt.thumbs.includes(id) : !existsSync(join(thumbsDir, `${id}.jpg`))));
  if (todo.length) {
    console.log(`thumbnails -> ${rel(thumbsDir)} (${todo.length} to render, ${THUMB_SIZE}, JPEG q${THUMB_QUALITY})`);
    for (const id of todo) renderThumb(id);
  }
  const stale = staleThumbs(repo, thumbsDir, ids);
  if (stale.length) console.log(`stale thumbnails: ${stale.join(', ')} (the map or the renderer has changed; run with --thumbs=${stale.join(',')})`);
  for (const id of ids) {
    const file = join(thumbsDir, `${id}.jpg`);
    if (existsSync(file)) thumbs[id] = `data:image/jpeg;base64,${readFileSync(file).toString('base64')}`;
  }
}

// ------------------------------------------------------------------ asset pack

let assetsJson = 'null', assetNote = 'none';
if (!opt['no-assets']) {
  const { buildAssetPack } = await import(pathToFileURL(join(repo, 'tools/asset-pack.mjs')).href);
  const t = Date.now(), { left, ...pack } = await buildAssetPack();
  assetsJson = json(pack);
  assetNote = `${kib(assetsJson.length)}  ${Object.keys(pack.assets).length} assets (${left.length} cheap ones are generated by the page), made in ${((Date.now() - t) / 1000).toFixed(0)} s`;
}

// ------------------------------------------------------------------ 4. page

const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
if (SEARCH.length >= 600) die(`claude:search description is ${SEARCH.length} characters (must stay under 600)`);

// Boot splash (#om-boot, shown before any JS runs). ui.js renders it exactly like its own loading
// overlay (splashCSS / splashMarkup / splashBackground), so when main.js swaps #om-boot for that
// overlay nothing visibly changes. Entries without an importable ui.js get a plain look with the
// same structure. While three.js downloads the bar runs indeterminate (BOOT_CSS).
let splash = null, splashNote;
try {
  const ui = await import(pathToFileURL(join(repo, 'src/explore/ui.js')).href);
  if (['splashCSS', 'splashMarkup', 'splashBackground'].every((k) => typeof ui[k] === 'function')) {
    splash = { css: ui.splashCSS('#om-boot'), markup: (o) => ui.splashMarkup(o), art: (title) => ui.splashBackground(null, title) };
    splashNote = 'ui.js splashCSS / splashMarkup';
  } else splashNote = 'built-in (ui.js has no splash helpers)';
} catch (e) {
  splashNote = `built-in (ui.js not importable: ${String(e.message).split('\n')[0]})`;
}
splash ||= {
  css: `#om-boot{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#1b2731;color:#f4efe6;font:13px/1.45 ${FONT};-webkit-user-select:none;user-select:none}
#om-boot .omu-l-bg{position:absolute;inset:0;background-position:center;background-size:cover}
#om-boot .omu-l-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(9,13,17,.3) 0%,rgba(9,13,17,.5) 46%,rgba(9,13,17,.86) 100%)}
#om-boot .omu-l-in{position:relative;width:min(340px,calc(100% - 48px));display:flex;flex-direction:column;align-items:center;text-align:center}
#om-boot .omu-l-kick{font-size:11px;letter-spacing:.32em;color:rgba(244,239,230,.56)}
#om-boot .omu-l-title{margin-top:12px;font-size:clamp(30px,9vw,44px);line-height:1.15;font-weight:600;letter-spacing:.2em}
#om-boot .omu-l-bar{width:100%;height:2px;margin-top:30px;border-radius:2px;background:rgba(244,239,230,.18);overflow:hidden}
#om-boot .omu-l-fill{height:100%;background:#a8d5c1}
#om-boot .omu-l-meta{width:100%;display:flex;margin-top:10px;font-size:12px;color:rgba(244,239,230,.74)}
#om-boot .omu-l-step{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
`,
  markup: ({ title, step }) => `<div class="omu-l-bg"></div><div class="omu-l-shade"></div><div class="omu-l-in"><div class="omu-l-kick">openmap · 地图漫游</div><div class="omu-l-title">${title}</div><div class="omu-l-bar" role="progressbar"><div class="omu-l-fill"></div></div><div class="omu-l-meta"><span class="omu-l-step">${step}</span><span class="omu-l-pct"></span></div></div>`,
  art: () => '',
};
const BOOT_CSS = `
#om-boot .omu-l-fill { width: 36%; animation: om-boot-run 1.4s ease-in-out infinite; }
@keyframes om-boot-run { from { transform: translateX(-100%); } to { transform: translateX(280%); } }
#om-boot .omu-l-pct { visibility: hidden; }
#om-boot.om-boot-failed .omu-l-bar, #om-boot.om-boot-failed .omu-l-pct { display: none; }
#om-boot.om-boot-failed .omu-l-meta { justify-content: center; margin-top: 22px; }
#om-boot.om-boot-failed .omu-l-step { white-space: normal; overflow: visible; color: #ffd9cc; -webkit-user-select: text; user-select: text; }
#om-boot .om-boot-retry { height: 44px; margin-top: 20px; padding: 0 26px; border: 0; border-radius: 999px; background: #e0b66e; color: #1b1f24; font: 600 14px/1 ${FONT}; letter-spacing: .12em; cursor: pointer; }
#om-boot .om-boot-retry:focus-visible { outline: 2px solid #f4efe6; outline-offset: 3px; }
@media (prefers-reduced-motion: reduce) {
  #om-boot .omu-l-fill { animation: none; width: 100%; transform: none !important; opacity: .45; }
}`;
const STYLE = `
html, body { margin: 0; height: 100%; overflow: hidden; background: #9fc7e6; font-family: ${FONT}; }
#app { position: fixed; inset: 0; overflow: hidden; background: #9fc7e6; }
${splash.css.trim()}${BOOT_CSS}`;
// The title is filled in by BOOT (it depends on the hash); an indeterminate bar has no aria-valuenow.
const bootMarkup = splash.markup({ title: ' ', step: '正在加载 3D 引擎…', progress: 0 }).replace(/ aria-valuenow="[^"]*"/, '');
// Per map: [title] or [title, placeholder art] when there is no thumbnail.
const bootMaps = Object.fromEntries(MAPS.map((m) => [m.id, thumbs[m.id] ? [m.title] : [m.title, splash.art(m.title)]]));

// Runs before the bundle: shows the title and thumbnail of the map main.js is going to load (same
// rule as main.js: a fresh window.name hand-over from a map switch, else a valid #<mapId>, else the
// touch / desktop default), and turns the splash into an error message with a 重新加载 button if the
// module script cannot start (CDN unreachable or silent, syntax error, ...). main.js removes #om-boot as
// soon as its own loading overlay is up; from then on this does nothing.
const BOOT = `(function () {
  var boot = document.getElementById('om-boot');
  if (!boot) return;
  var maps = ${json(bootMaps)};
  var known = function (id) { return Object.prototype.hasOwnProperty.call(maps, id); };
  var step = boot.querySelector('.omu-l-step');
  var id = '';
  try { // a map picked just before a reload (main.js reads and clears it; only read it here)
    var state = JSON.parse(window.name).openmap; // written by perf.js writeSession()
    if (state && Date.now() - state.at < (state.bench ? 600000 : 20000)) id = String(state.map);
  } catch (e) { id = ''; } // no hand-over: the frame's own name, or none
  if (!id) try { id = decodeURIComponent(location.hash.replace(/^#/, '')); } catch (e) { id = ''; }
  if (!known(id)) {
    var touch = false;
    try { touch = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches); } catch (e) { touch = false; }
    id = touch ? ${json(DEFAULT_MAP_TOUCH)} : ${json(DEFAULT_MAP)};
    if (!known(id)) id = ${json(ids[0])};
  }
  var thumb = (window.__OPENMAP_THUMBS || {})[id];
  var bg = boot.querySelector('.omu-l-bg'), title = boot.querySelector('.omu-l-title');
  if (bg) bg.style.backgroundImage = thumb ? 'url("' + thumb + '")' : maps[id][1] || '';
  if (title) title.textContent = maps[id][0];
  var failed = false;
  function fail(text) {
    if (failed || !document.getElementById('om-boot')) return;
    failed = true;
    boot.className += ' om-boot-failed';
    boot.removeAttribute('aria-busy');
    if (step) step.textContent = text;
    var retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'om-boot-retry';
    retry.textContent = '重新加载';
    retry.onclick = function () { location.reload(); };
    (boot.querySelector('.omu-l-in') || boot).appendChild(retry);
  }
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'SCRIPT') fail('无法加载 3D 引擎（three.js 来自 cdn.jsdelivr.net）。请检查网络后重试。');
    else if (e.message) fail('启动失败：' + String(e.message).replace(/^Uncaught\\s+/, ''));
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    fail('启动失败：' + (r && r.message ? r.message : String(r)));
  });
  setTimeout(function () {
    if (!failed && step && document.getElementById('om-boot')) step.textContent = '正在从 cdn.jsdelivr.net 下载 three.js…';
  }, 12000);
  // A connection that neither answers nor fails never fires 'error'. If the script does arrive later the
  // page starts normally: main.js removes the splash, whatever it says.
  setTimeout(function () {
    fail('three.js 迟迟没有下载完（来自 cdn.jsdelivr.net）。可以继续等待，或检查网络后重试。');
  }, 45000);
})();`;

const thumbsJson = json(thumbs);
// The bundler drops comments, so the licence notice is part of the page itself.
const NOTICE = `<!--
  openmap explorer. SPDX-License-Identifier: GPL-3.0-or-later
  Copyright (C) 2026 the openmap contributors.
  Source code: ${SOURCE_URL}
  Parts of the modelling library re-implement algorithms of Blender (Blender Authors, GPL-2.0-or-later).
  three.js (MIT) is loaded from ${CDN}
  This program is free software: you can redistribute it and/or modify it under the terms of the GNU General
  Public License as published by the Free Software Foundation, either version 3 of the License, or (at your
  option) any later version. It comes with ABSOLUTELY NO WARRANTY. See https://www.gnu.org/licenses/
-->`;
const html = `<!DOCTYPE html>
${NOTICE}
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${TITLE}</title>
<meta name="claude:search" content="${attr(SEARCH)}">
<style>${STYLE}
</style>
</head>
<body>
<div id="om-boot" aria-busy="true">${bootMarkup}</div>
<script type="importmap">${JSON.stringify(IMPORT_MAP)}</script>
<script>window.__OPENMAP_THUMBS=${thumbsJson};
${BOOT}
</script>
<script>window.__OPENMAP_ASSETS=${assetsJson};</script>
<script type="module">
${script}
</script>
</body>
</html>
`;
for (const [name, text] of [['boot script', BOOT], ['thumbnails', thumbsJson], ['asset pack', assetsJson], ['style', STYLE], ['splash markup', bootMarkup]]) {
  if (/<\/script|<!--|<\/style/i.test(text)) die(`internal error: the ${name} contains "</script", "</style" or "<!--"`);
}

const bytes = Buffer.byteLength(html);
if (bytes > MAX_BYTES) die(`page is ${kib(bytes)}, over the ${kib(MAX_BYTES)} artifact limit`);
mkdirSync(opt.out, { recursive: true });
const outFile = join(opt.out, 'index.html');
writeFileSync(outFile, html);

// ------------------------------------------------------------------ summary

const count = (prefix) => chunk.moduleIds.filter((id) => id.startsWith(prefix)).length;
const thumbBytes = Object.values(thumbs).reduce((a, s) => a + s.length, 0);
const missing = ids.filter((id) => !thumbs[id]);
console.log(`${rel(outFile)}  ${kib(bytes)}  (bundled in ${bundleSecs.toFixed(1)} s)`);
console.log(`  bundle  ${kib(Buffer.byteLength(script))}  ${chunk.moduleIds.length} modules: ${count(SRC)} src/, ${count(MAPS_DIR)} maps/, entry ${rel(opt.entry)}${chunk.moduleIds.some(isRuntime) ? ', bundler runtime' : ''}`);
console.log(`  thumbs  ${kib(thumbBytes)}  ${Object.keys(thumbs).length}/${ids.length} maps${missing.length ? ` (missing: ${missing.join(', ')})` : ''}`);
console.log(`  assets  ${assetNote}`);
console.log(`  three   ${threeVersion} from ${CDN} (external: ${[...specifiers].sort().join(', ') || 'none'})`);
console.log(`  splash  ${splashNote}`);
if (hits.length) console.log(`  escaped ${hits.length} "</script" / "<!--" inside strings or comments`);
for (const w of warnings) console.log(`WARNING: ${w}`);

let status = warnings.length ? 1 : 0;
if (opt.check) {
  console.log('');
  const r = spawnSync(process.execPath, [join(repo, 'tools/artifact-check.mjs'), `--dir=${opt.out}`, ...checkArgs], { stdio: 'inherit' });
  if (r.status !== 0) status = 1;
}
process.exit(status);
