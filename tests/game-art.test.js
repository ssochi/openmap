// The art of the interface: the typefaces hold every character of the game, the portraits everybody who has a face, and
// all of it is small enough and works without a document.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { YAO } from '../src/game/data/yao.js';
import { PEOPLE } from '../src/game/data/places.js';
import { characters } from '../tools/ui-fonts.mjs';
import { FACE_UP_TO, FONT, MOODS, hasPortrait, loadFonts, loadPortraits, portrait, portraitCell, portraitHtml, portraitIds } from '../src/game/ui/art.js';

const file = (n) => new URL(`../src/game/ui/art/${n}`, import.meta.url), size = (n) => statSync(file(n)).size;

test('the typefaces hold every character used under src/game', () => {
  const have = new Set(readFileSync(file('characters.txt'), 'utf8')), missing = characters(new URL('../src/game', import.meta.url).pathname).filter((c) => !have.has(c));
  assert.equal(missing.join(''), '', 'run: node tools/ui-fonts.mjs');
  for (let c = 0x20; c < 0x7f; c++) assert.ok(have.has(String.fromCharCode(c)) || c === 0x20, String.fromCharCode(c));
});

test('characters.txt says what is in the files, and the licence lies beside them', () => {
  for (const n of ['title.woff2', 'text.woff2']) {
    const b = readFileSync(file(n));
    assert.equal(b.toString('latin1', 0, 4), 'wOF2');
    assert.equal(b.readUInt32BE(4), 0x00010000, 'TrueType outlines');
    assert.equal(b.readUInt32BE(8), b.length);
  }
  assert.match(readFileSync(file('OFL.txt'), 'utf8'), /SIL OPEN FONT LICENSE Version 1\.1/);
});

test('fonts and pictures stay within what the packed page allows', () => {
  const fonts = size('title.woff2') + size('text.woff2'), pictures = size('busts.webp') + size('faces.webp') + size('portraits.json'), loading = size('walk.webp') + size('still-tall.webp') + size('still-wide.webp');
  assert.ok(fonts <= 600 * 1024, `fonts ${fonts}`);
  assert.ok(pictures <= 460 * 1024, `pictures ${pictures}`);
  assert.ok((fonts + pictures + loading) * (4 / 3) <= 1.4 * 1048576, 'as text in the page');
});

test('every creature in every mood, both heroes and everybody who speaks has a portrait of their own', () => {
  const seen = new Set();
  for (const id of Object.keys(YAO)) for (const mood of MOODS) { const { cell } = portraitCell(id, { mood }); assert.ok(!seen.has(cell), `${id} ${mood}`); seen.add(cell); }
  for (const id of ['mang', 'dong', ...Object.keys(PEOPLE)]) { assert.ok(hasPortrait(id), id); const { cell } = portraitCell(id); assert.ok(!seen.has(cell), id); seen.add(cell); }
  assert.equal(portraitCell('laoni', { mood: 'hurt' }).cell, portraitCell('laoni').cell);
  assert.ok(portraitIds().includes('zaobeng') && !portraitIds().some((k) => k.includes('/')));
});

test('portraits as markup and without a document', async () => {
  assert.equal(portrait('zaobeng'), null);
  assert.match(portraitHtml('zaobeng', { size: FACE_UP_TO }), /class="pt faces round".*--pt:56px.*aria-hidden="true"/);
  assert.match(portraitHtml('zaobeng', { size: 120, mood: 'hurt', label: '灶"蹦' }), /class="pt busts".*aria-label="灶&#34;蹦"/);
  assert.match(portraitHtml('nobody', { size: '4em', state: 'shadow' }), /class="pt busts none shadow"/);
  assert.ok(FONT.title.includes('Xiashan Title') && FONT.text.includes('PingFang SC'));
  assert.equal(await loadFonts(), false);
  assert.equal(await loadPortraits(), false);
});

test('portrait() makes an element and brings its rules along once', () => {
  const head = [], make = (tag) => ({ tag, attributes: {}, setAttribute(k, v) { this.attributes[k] = v; } });
  globalThis.document = { createElement: make, head: { append: (e) => head.push(e) } };
  try {
    const e = portrait('hero-dong', { size: 36 });
    portrait('weishan', { size: 120 });
    assert.equal(e.className, 'pt faces round');
    assert.match(e.attributes.style, /background-position:[\d.]+% [\d.]+%/);
    assert.equal(head.length, 1);
    assert.match(head[0].textContent, /faces\.webp/);
  } finally { delete globalThis.document; }
});
