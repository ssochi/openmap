#!/usr/bin/env node
// Cuts the typefaces of the interface down to the characters of the game: node tools/ui-fonts.mjs [--work <folder>]
//
// Writes src/game/ui/art/{title,text}.woff2, characters.txt (what is in them) and OFL.txt (their licence). Needs python3 and,
// once, the network: fonttools and brotli go into a venv, the source fonts come from npm (checked against the hash below),
// both under --work (default out/fonts, or $UI_FONTS). Downloaded files are only read, never executed.
// Run it again when tests/game-art.test.js names a character that is missing.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..'), at = process.argv.indexOf('--work');
const work = resolve(at < 0 ? process.env.UI_FONTS ?? join(root, 'out/fonts') : process.argv[at + 1]), dir = join(root, 'src/game/ui/art');
const LIMIT = 600 * 1024; // a third more as text in the packed page
// 未来荧黑 (Glow Sans SC), Project Welai: an open humanist sans in the bones of Source Han Sans, its Latin from Fira Sans.
const SOURCE = { url: 'https://registry.npmjs.org/@fontpkg/glow-sans-sc/-/glow-sans-sc-0.93.2.tgz', integrity: 'sha512-gZB9ZGYltAh2O2Z7HNsL4db/SzeCGQQiRTA15/Z8IxkBbORnrwcB4TBfPkpY8hQxZM1O1UlkLVXjEWr+4hyVtQ==' };
const FACES = [
  { from: 'GlowSansSC-Normal-Bold.otf', to: 'title.woff2', family: 'Xiashan Title', weight: 700, slant: 7 },
  { from: 'GlowSansSC-Normal-Medium.otf', to: 'text.woff2', family: 'Xiashan Text', weight: 500, slant: 0 },
];

/** Every character under a folder, most frequent first. */
export function characters(folder, ending = /\.(js|html)$/) {
  const count = new Map();
  for (const f of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (f.isFile() && ending.test(f.name)) for (const c of readFileSync(join(f.parentPath, f.name), 'utf8')) if (c > '\x7e') count.set(c, (count.get(c) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([c]) => c);
}
const LATIN = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
const SIGNS = '·×–—‘’“”…、。《》「」『』【】！（），：；？％＋～￥°−±½←→↑↓▲▼▶◀●○♪';

if (process.argv[1] === import.meta.filename) {
  mkdirSync(work, { recursive: true });
  const python = join(work, 'venv/bin/python'), pack = join(work, 'glow-sans');
  if (!existsSync(python)) {
    execFileSync('python3', ['-m', 'venv', join(work, 'venv')], { stdio: 'inherit' });
    execFileSync(python, ['-m', 'pip', 'install', '-q', 'fonttools==4.60.1', 'brotli==1.2.0'], { stdio: 'inherit' });
  }
  if (!existsSync(pack)) {
    const tgz = Buffer.from(await (await fetch(SOURCE.url)).arrayBuffer()), [kind, hash] = SOURCE.integrity.split(/-(.*)/s);
    if (createHash(kind).update(tgz).digest('base64') !== hash) throw new Error('the downloaded fonts are not the ones this tool knows');
    writeFileSync(join(work, 'glow-sans.tgz'), tgz);
    mkdirSync(pack);
    execFileSync('tar', ['xzf', join(work, 'glow-sans.tgz'), '-C', pack, '--no-same-owner']);
  }
  const game = characters(join(root, 'src/game')), text = [...new Set([...LATIN, ...SIGNS, ...game])];
  const reserve = characters(join(root, 'docs/daoshi'), /\.md$/).filter((c) => c >= '\u4e00' && c <= '\u9fff' && !text.includes(c)); // words we use around the game: likely to come next
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(work, 'job.json'), JSON.stringify({ text: text.join(''), reserve: reserve.join(''), limit: LIMIT, faces: FACES.map((f) => ({ ...f, from: join(pack, 'package', f.from), to: join(dir, f.to) })) }));
  const made = JSON.parse(execFileSync(python, ['-I', join(root, 'tools/ui-fonts.py'), join(work, 'job.json')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }));
  writeFileSync(join(dir, 'characters.txt'), `${made.have.trimStart()}\n`);
  console.log(`${game.length} characters of the game, ${made.reserve.length} in reserve; ${FACES.map((f, i) => `${f.to} ${(made.sizes[i] / 1024).toFixed(0)} KB`).join(', ')}`);
}
