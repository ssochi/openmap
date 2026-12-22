// The painted things of the interface: portraits taken of the models (tools/portraits.mjs) and the two typefaces
// (tools/ui-fonts.mjs), both under art/. Works without a document too (tests), and offline: in the packed page every file
// is part of the code.
//
//   portrait('zaobeng', { mood: 'hurt', size: 36 })  -> an element, `size` CSS px or any CSS length
//   portraitHtml(id, opts)                           -> the same as markup
//   loadFonts() / whenFonts()                        starts loading once / a promise; nothing waits for it
//   FONT.title, FONT.text                            font-family lists for the style sheet
import index from './art/portraits.json' with { type: 'json' };

const FILES = {
  busts: new URL('./art/busts.webp', import.meta.url).href,
  faces: new URL('./art/faces.webp', import.meta.url).href,
  title: new URL('./art/title.woff2', import.meta.url).href,
  text: new URL('./art/text.woff2', import.meta.url).href,
};

const SYSTEM = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif';
/** title leans by itself (never add italic) and is bold by itself; text is one weight a little over regular. Digits are all equally wide. */
export const FONT = { title: `"Xiashan Title",${SYSTEM}`, text: `"Xiashan Text",${SYSTEM}` };

export const MOODS = ['calm', 'hurt', 'happy'];
/** Up to this size the face alone is shown, in a disc; above it the bust, free and with a transparent ground. */
export const FACE_UP_TO = 56;

const canon = (id) => ({ mang: 'hero-mang', dong: 'hero-dong', hero: 'hero-mang' })[id] ?? id;
export const hasPortrait = (id) => canon(id) in index.cells;
export const portraitIds = () => Object.keys(index.cells).filter((k) => !k.includes('/'));

/** Which cell of which atlas, and the style that shows it at any size: { cell, sheet, style }; null for a stranger. */
export function portraitCell(id, { mood = 'calm', kind = 'bust' } = {}) {
  id = canon(id);
  const cell = index.cells[`${id}/${mood}`] ?? index.cells[id];
  if (cell === undefined) return null;
  const { columns, rows } = index, part = (i, n) => (n > 1 ? Math.round((i / (n - 1)) * 1e6) / 1e4 : 0);
  return { cell, sheet: kind === 'face' ? 'faces' : 'busts', style: `background-size:${columns * 100}% ${rows * 100}%;background-position:${part(cell % columns, columns)}% ${part(Math.floor(cell / columns), rows)}%` };
}

const CSS = `.pt{display:inline-block;flex:none;width:var(--pt,1em);height:var(--pt,1em);background-repeat:no-repeat;vertical-align:middle}
.pt.busts{background-image:url("${FILES.busts}")}.pt.faces{background-image:url("${FILES.faces}")}.pt.faces.round{border-radius:50%}
.pt.shadow{filter:brightness(0);opacity:.45}.pt.out{filter:grayscale(1) brightness(.75)}`;
let styled = null;
/** The rules of the portraits, once per document; the pictures are fetched when the first one is shown. */
export function installArt(doc = globalThis.document) {
  if (!doc?.head || styled === doc) return;
  styled = doc;
  const s = doc.createElement('style');
  s.textContent = CSS;
  doc.head.append(s);
}

/**
 * opts: mood 'calm' | 'hurt' | 'happy' (people are always calm); size: number of CSS px, or a length ('4em', 'calc(var(--u) * 36)');
 * kind: 'face' (close, for discs) | 'bust', by default after the size; round: discs, on by default for faces;
 * state: 'shadow' (not met yet) | 'out' (tired); label: spoken name, else it is decoration.
 */
const describe = (id, { mood, size = 48, kind = typeof size === 'number' && size <= FACE_UP_TO ? 'face' : 'bust', round = true, state = '', label = '' } = {}) => {
  const c = portraitCell(id, { mood, kind }), length = typeof size === 'number' ? `${size}px` : size;
  return { className: `pt ${kind === 'face' ? 'faces' : 'busts'}${kind === 'face' && round ? ' round' : ''}${c ? '' : ' none'}${state ? ` ${state}` : ''}`, style: `--pt:${length};${c ? c.style : 'background-image:none'}`, label };
};

export function portrait(id, opts) {
  const doc = globalThis.document;
  if (!doc) return null;
  installArt(doc);
  const d = describe(id, opts), e = doc.createElement('span');
  e.className = d.className;
  e.setAttribute('style', d.style);
  if (d.label) { e.setAttribute('role', 'img'); e.setAttribute('aria-label', d.label); } else e.setAttribute('aria-hidden', 'true');
  return e;
}

export function portraitHtml(id, opts) {
  installArt();
  const d = describe(id, opts), esc = (s) => s.replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<span class="${d.className}" style="${esc(d.style)}" ${d.label ? `role="img" aria-label="${esc(d.label)}"` : 'aria-hidden="true"'}></span>`;
}

let fonts = null;
/**
 * Starts both typefaces and changes over when they are there -> Promise<boolean> that never fails. Call it whenever: the
 * work begins after the next picture, and the words stand in a system font until then (same widths: Chinese is square).
 */
export function loadFonts() {
  return (fonts ??= new Promise((done) => {
    const doc = globalThis.document, Face = globalThis.FontFace;
    if (!doc?.fonts || !Face) { done(false); return; }
    const start = () => Promise.all([['Xiashan Title', FILES.title], ['Xiashan Text', FILES.text]].map(([name, url]) => {
      const f = new Face(name, `url("${url}") format("woff2")`, { display: 'swap' });
      doc.fonts.add(f);
      return f.load();
    })).then(() => done(true), () => done(false));
    const frame = globalThis.requestAnimationFrame;
    if (frame) frame(() => setTimeout(start, 0)); else start();
  }));
}
export const whenFonts = loadFonts;

/** Loads both atlases ahead, so that the first portrait does not pop in: Promise<boolean>. */
export function loadPortraits() {
  if (typeof globalThis.Image !== 'function') return Promise.resolve(false);
  return Promise.all(['faces', 'busts'].map((k) => { const i = new Image(); i.src = FILES[k]; return i.decode(); })).then(() => true, () => false);
}
