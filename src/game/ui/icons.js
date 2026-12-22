// The signs of the interface, all in one hand: thin line glyphs with round ends on a 24 grid, one small gap in each where the
// brush lifts; filled glyphs only for the five elements and the marks in the world. Everything takes `currentColor`.
// Creatures and people are never drawn here: their portraits come from art.js.
import { portraitHtml } from './art.js';
import { element } from './data.js';

const svg = (box, body, cls = 'ico', more = '') => `<svg class="${cls}" viewBox="${box}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"${more}>${body}</svg>`;

// ------------------------------------------------------------------------------------------------ elements

/** 木 a sprout, 火 a flame, 土 a hill on its ground, 金 a coin with its square hole, 水 two waves, none: a spark. */
const SHAPES = {
  mu: '<path d="M11 21V13.5C6 13.8 3 10.5 2.700 5.200 8 5 11.300 7.600 12 12 12.600 6.500 16 3.200 21.400 3c.2 6-3.200 10-8.200 10.300V21z"/>',
  huo: '<path d="M12.800 1.800c.3 4.300 6.700 7 6.700 13a7.500 7.500 0 0 1-15 .2c0-3.400 1.800-5.400 3.200-7.700 1 .9 1.600 1.900 1.900 3.100 2-2.200 3.200-4.800 3.200-8.600zM12.300 13.200c-.4 1.700-2.500 2.700-2.500 4.700a2.500 2.500 0 0 0 5 0c0-1.900-1.200-3-2.500-4.700z" fill-rule="evenodd"/>',
  tu: '<path d="M2.500 15.400L9.200 5.200q1-1.300 2 0l3.200 4.900 1.100-1.500q.9-1.100 1.800 0l4.200 6.800zM2.500 17.800h19v2.700h-19z"/>',
  jin: '<path d="M12 2.400a9.600 9.600 0 1 0 0 19.200 9.600 9.600 0 0 0 0-19.200zM8.600 8.600h6.800v6.800H8.600z" fill-rule="evenodd"/>',
  shui: '<path d="M2 9.800C4.600 5.600 8 5.600 11 7.800c3 2.200 6.200 2 9.400-2.200L22 8.200c-3.600 5-8 5.200-11.600 2.600C7.800 9 5.800 9.400 3.800 12.400zM2 17c2.600-4.200 6-4.200 9-2 3 2.200 6.200 2 9.400-2.200l1.600 2.600c-3.600 5-8 5.200-11.600 2.600-2.600-1.800-4.600-1.400-6.600 1.600z"/>',
  none: '<path d="M12 1.800l2.300 7.900 7.900 2.300-7.900 2.300L12 22.200l-2.300-7.900L1.800 12l7.900-2.300z"/>',
};
/** The glyph of an element alone, filled with the current colour. */
export const glyph = (id) => `<svg class="ico glyph" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${SHAPES[id] ?? SHAPES.none}</svg>`;
/** The disc of an element: its colour, its glyph in ivory. */
export const badge = (id) => `<svg class="ico badge" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15.2" fill="${element(id).bg}"/><circle cx="16" cy="16" r="14.5" fill="none" stroke="#fbf4e2" stroke-opacity=".34" stroke-width="1.2"/><g transform="translate(6.400 6.400) scale(.8)" fill="#fbf4e2">${SHAPES[id] ?? SHAPES.none}</g></svg>`;

// ------------------------------------------------------------------------------------------------ signs

/** The paper crane that leads the way: the sign of "this is what you are after", in the corner and in the world. */
const CRANE = ['M1 8.8L5.2 6 11.2 14.4 9 16.4 4.6 8.6z', 'M10.2 12.2L12 1.6 17.4 12.8 12.6 15.4z', 'M8.8 17.4L13 16.2 18.8 14.2 23 7.4 20 16.6 12.4 21z'];
const SIGNS = {
  menu: '<path d="M5.6 8.200L15.800 2.900q3-.6 3.200 2.200v3.300M4.800 8.400h14.400l1.200 10.200q0 2-2 2H5.600q-2 0-2-2zM4.700 9.200q-.3 5.600 3 5.600h8.600q3.300 0 3-5.600M12 13.400v3"/>',
  close: '<path d="M5.500 5.500l13 13M18.500 5.500l-5 5M10.500 13.500l-5 5"/>',
  back: '<path d="M10 5.500L3.800 12l6.200 6.500M4.400 12h10.400M18 12h2.400"/>',
  next: '<path d="M6 9l6 6.200L18 9"/>',
  right: '<path d="M9 5.500L15.500 12 9 18.500"/>',
  left: '<path d="M15 5.500L8.500 12l6.500 6.500"/>',
  goal: `<g fill="currentColor" stroke-width=".9">${CRANE.map((d) => `<path d="${d}"/>`).join('')}</g>`,
  paper: '<path d="M7.200 3h9.900l-.3 17.400-2.300-1.300-2.300 1.800-2.500-1.800-2.300 1.300z"/><path d="M12.100 6.200v2.200M9.800 10.200q2.300-1.900 4.600 0T12 13.400t.2 2.600"/>',
  party: '<path d="M4.200 15.400c0-4.600 3.200-7.600 7.800-7.600s7.800 3 7.800 7.600c0 3.300-2.800 5-7.800 5s-7.800-1.700-7.800-5zM6.400 9.300L5 4.200l4.500 3.300M17.600 9.300L19 4.200l-3.300 2.400M9.400 13.600v.9M14.600 13.600v.9M10.800 16.900q1.200.9 2.400 0"/>',
  book: '<path d="M12 6.600C9.600 4.900 6.700 4.500 3.600 5v13.600c3.100-.5 6-.1 8.400 1.600 2.400-1.700 5.300-2.100 8.400-1.600V5c-2.400-.4-4.700-.2-6.700.7M12 6.600v10"/>',
  mirror: '<path d="M17.300 6.200a7.300 7.300 0 1 0 1 6.600M15.500 15.600l5 5.100M7.800 10.400q.4-2.700 3-3.400"/>',
  gear: '<path d="M21.300 10.400v3.200l-2.500.1-.8 1.900 1.700 1.800-2.300 2.300-1.800-1.700-1.900.8-.1 2.500h-3.200l-.1-2.500-1.900-.8-1.800 1.700-2.300-2.300L6 15.600l-.8-1.900-2.500-.1v-3.200l2.500-.1.8-1.900-1.700-1.800 2.300-2.300L8.400 6l1.900-.8.1-2.500h3.200l.1 2.500 1.900.8 1.800-1.700 2.300 2.300L18 8.400"/><circle cx="12" cy="12" r="2.900"/>',
  swap: '<path d="M4 8.200h12.500M13.600 4.600l4.200 3.600-4.200 3.600M20 15.800H9M10.400 12.200l-4.200 3.600 4.200 3.600"/>',
  leave: '<path d="M12.500 4H5.200v16h7.300M9.600 12h7M16.400 7.600L20.800 12l-4.400 4.400"/>',
  pact: '<path d="M4.500 4.500h15v15h-12M4.500 16.500v-12"/><path d="M8 15.500v-4.300M12 15.500V8.300M16 15.500v-4.300M8 15.500h8"/>',
  phone: '<path d="M8.300 3.800L10.200 8 8 10.200c1.200 2.600 3.200 4.600 5.800 5.800l2.200-2.200 4.200 1.900c.3 3.200-1.700 5-4.300 4.600C9.500 19.200 4.800 14.500 3.700 8.100"/><path d="M14 4.200a6.200 6.200 0 0 1 5.800 5.800M13.700 7.600a3 3 0 0 1 2.700 2.700"/>',
  mail: '<path d="M9 18.500H3.500v-13h17v13H13M4 6.200l8 6.600 8-6.600"/>',
  link: '<path d="M10 14.200q-2.400-2.600 0-5l3-3q2.600-2.300 5 .1t.2 4.900l-1.700 1.700M14 9.800q2.400 2.600 0 5l-3 3q-2.600 2.300-5-.1t-.2-4.900l1.700-1.700"/>',
  fast: '<path d="M4.500 6l6.500 6-6.500 6M12.500 6l6.500 6-6.500 6"/>',
  lock: '<path d="M8 10.800H5.800v9.400h12.400v-9.400H11M8.200 10.600V8q0-4.200 3.800-4.200T15.800 8v2.600M12 14.200v2.400"/>',
  check: '<path d="M4.800 12.800l4.600 4.700L19.400 6.600"/>',
  up: '<path d="M12 20V9M12 5.800V4.600M5.800 10.600L12 4.200l6.200 6.400"/>',
  jump: '<path d="M6 11.400l6-6.200 6 6.200M12 6v8.600M7 19.400q5 2.200 10 0"/>',
  home: '<path d="M2.800 11.200Q7.600 9.800 12 4.400q4.400 5.400 9.200 6.800M5.600 11v8.800h3.900v-5.200h5v5.200h3.900V13"/>',
  shield: '<path d="M12 3.200q4 2.300 7.800 2.300 0 10.700-7.800 15.300Q4.200 16.200 4.200 5.500 6.500 5.500 8.600 4.800"/>',
  star: '<path d="M12 3.600l2.400 5.700 6.200.5-4.700 4 1.400 6-5.300-3.200-5.300 3.200 1.400-6-4.700-4 5-.4"/>',
  talk: '<path d="M8 17.800l-3.600 2.600.6-4.400a7 7 0 0 1-1.600-4.400c0-4.200 3.800-7 8.600-7s8.600 2.800 8.600 7-3.800 6.900-8.600 6.900M8.400 11.700v.1M12 11.700v.1M15.600 11.700v.1"/>',
  eye: '<path d="M2.800 12.400Q7 6.200 12 6.200t9.200 6.200Q17 18.200 12 18.200q-3.500 0-6.500-2.800"/><circle cx="12" cy="12.2" r="2.7"/>',
  hand: '<path d="M7.200 13.500V7.200a1.400 1.400 0 0 1 2.800 0v4.200V4.800a1.400 1.400 0 0 1 2.800 0v6.400V6a1.400 1.400 0 0 1 2.800 0v6.200V8.800a1.400 1.400 0 0 1 2.800 0v5.400c0 4-2.400 6.400-5.900 6.400-3.200 0-4.500-1.600-6-4.200L4.600 13a1.400 1.400 0 0 1 2.300-1.500"/>',
  rest: '<path d="M4.500 10.500h12v4.200a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM16.600 11.600h1.600a2.300 2.300 0 0 1 0 4.600h-1.900M8.300 7.600q-1.200-1.600 0-3.200M12.600 7.600q-1.200-1.600 0-3.200"/>',
  bell: '<path d="M4.500 15.800h15a7.500 7.500 0 0 0-15 0zM12 8.200V5.600M10 5.400h4M8.300 13.600q.6-1.700 2.200-2.500M3.600 18.800h13M19.400 18.800h1"/>',
  bike: '<circle cx="5.8" cy="16" r="4.1"/><circle cx="18.2" cy="16" r="4.1"/><path d="M5.800 16l2.900-6h7.100M8.700 10l2.700 6H5.800M11.400 16l4.400-6M18.200 16L15 6.600h-2.300M7.200 8.200h3.200M16.300 5.200h5l-.9 3.700h-3.400"/>',
  moto: '<circle cx="5.7" cy="16.9" r="3.5"/><circle cx="18.6" cy="16.9" r="3.5"/><path d="M4 11.400h7.200q1.900-2.700 4.600-.9l1 3.300-3 3.100H9.500q-.6-3.500-5.500-5.500zM18.600 16.900L15 6.600h-2.500M16.300 8.800h2.900"/>',
  save: '<path d="M4 20h16M12 4v10.500M7.400 10.200L12 14.800l4.600-4.600"/>',
  note: '<path d="M9 17.500V5.300l9-1.800v10.600"/><circle cx="6.6" cy="17.5" r="2.4"/><circle cx="15.6" cy="14.3" r="2.4"/>',
};
SIGNS.flag = SIGNS.goal;
export const icon = (name) => svg('0 0 24 24', SIGNS[name] ?? SIGNS.star);

/** Marks above heads and in the world: filled, a dark edge around them so that they read on a white sky and on grass. */
const MARKS = {
  goal: CRANE.map((d) => `<path d="${d}"/>`).join(''),
  '!': '<path d="M10.600 1.600L16.800 1 13.700 15.200 10.800 15.500zM11.900 17.400a2.600 2.600 0 1 1 0 5.200 2.600 2.600 0 0 1 0-5.200z"/>',
  '?': '<path d="M6.400 7.800C6.600 3.700 9.300 1.500 12.700 1.500c3.600 0 6 2.200 6 5.400 0 4.400-4.700 4.700-4.900 8.300h-3.500c0-4.600 4.300-5.200 4.300-8.100 0-1.500-1-2.300-2.300-2.300-1.500 0-2.400 1.100-2.500 3.200zM11.900 17.600a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5z"/>',
  '…': '<path d="M4.600 9.800a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5zM12 9.800a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5zM19.400 9.800a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5z"/>',
  zzz: '<path d="M2 12.600h8.200l-.4 2.300-4.600 5h4.500l-.5 2.600H.8l.4-2.300 4.700-5.100H1.600zM12.600 2h10.200l-.5 2.800-6 6.400h5.800l-.5 2.900H10.900l.5-2.800 6.100-6.400h-5.400z"/>',
  '♪': '<path d="M9 5.200L20.600 2v13.200a3.500 3 0 1 1-2.600-2.900V7l-6.400 1.700v9.700A3.500 3 0 1 1 9 15.500z"/>',
};
export const mark = (kind) => `<svg class="ico" viewBox="-2 -2 28 28" aria-hidden="true" fill="currentColor" stroke="#1b1c20" stroke-width="3.4" stroke-linejoin="round" paint-order="stroke">${MARKS[kind] ?? MARKS['!']}</svg>`;

// ------------------------------------------------------------------------------------------------ paper, seal, brush

const SLIPS = {
  hu: '<path d="M20 15q6 3.600 11.500 3.600Q31.500 34 20 41 8.500 34 8.500 18.600 14 18.600 20 15zM20 22v11M14.500 27h11"/>',
  lei: '<path d="M24.500 12L12 28.500l8.500-.5-4.500 15L29 25l-8.500.4z"/>',
  ding: '<circle cx="20" cy="28" r="12"/><circle cx="20" cy="28" r="6"/><path d="M20 10v36"/>',
  chun: '<path d="M20 44V26M20 31q-1-9-11-10 .5 9.500 11 10zM20 26q0-9 10.500-11 .6 9.500-10.500 11zM11 44.500q9-2 18 0"/>',
  yin: '<path d="M20 29q3.500-1.500 1.600-4.500t-6-1-3.600 7.500 8 6.500 10-8-5.500-14.500T12 13M12 13l5-2.500M12 13l2 5"/>',
};
/** A talisman: a slip of yellow paper, torn off below, with a picture in cinnabar (no writing). */
export const slip = (id) => `<svg class="slip" viewBox="0 0 40 56" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M3.500 1.500h33l-.4 48.800-3.200-1.600-2.700 3.300-3.400-2.500-3 4-3.600-3.400-3.200 2.600-3.300-3-3.300 3.800-3-3.400-3.700 1.500z" fill="#f3cf6f"/><path d="M3.500 1.500h33l-.2 21Q22 14 3.700 26z" fill="#fff3c4" opacity=".5"/><path d="M7 5.200h26M7 7.800h26" stroke="#c43a22" stroke-opacity=".55" stroke-width="1"/><g stroke="#b8301c" stroke-width="2.7">${SLIPS[id] ?? '<path d="M20 12v4M14 21q6-5 12 0t-6 8 .5 9M15 44h10"/>'}</g></svg>`;

const CHIPPED = 'M4.0 4.1L15.5 3.7L27.0 3.8L38.5 5.4L50.0 3.4L61.5 5.8L73.0 4.9L84.5 6.1L95.1 4.0L96.2 15.5L93.7 27.0L91.8 38.5L95.0 50.0L96.7 61.5L95.2 73.0L95.7 84.5L96.0 95.0L84.5 96.1L73.0 96.5L61.5 95.3L50.0 92.8L38.5 93.2L27.0 95.3L15.5 96.3L4.8 96.0L7.1 84.5L5.4 73.0L6.4 61.5L4.7 50.0L7.3 38.5L3.4 27.0L3.8 15.5z';
/** The square cinnabar seal, for everything final: 'pact' a mountain, 'hall' the two granaries of 满仓馆. */
export const seal = (kind = 'pact') => `<svg class="seal" viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="#fbf4e2" stroke-width="6.5" stroke-linecap="square"><path d="${CHIPPED}" fill="#d8432b" stroke="none"/><path d="M14.500 14.500h71v71h-71z" stroke-width="2.6"/>${kind === 'pact'
  ? '<path d="M27 71V45M50 71V26M73 71V45M27 71h46"/>'
  : '<path d="M29 73V47q0-11 10.500-11T50 47v26M50 73V47q0-11 10.500-11T71 47v26M25 73h50M36 56h7M57 56h7M39.500 36v-9M60.500 36v-9" stroke-width="5.2"/>'}</svg>`;

const DRY = 'M2.0 4.2L22.0 3.9L42.0 4.0L62.0 4.3L82.0 4.9L102.0 5.3L122.0 5.1L142.0 5.0L142.0 6.6L122.0 7.1L102.0 7.5L82.0 8.4L62.0 9.1L42.0 9.5L22.0 9.5L2.0 8.9zM86.2 3.0L93.8 3.1L101.4 3.2L109.0 3.3L116.7 3.3L124.3 3.2L131.9 3.0L139.5 2.7L139.5 3.0L131.9 3.3L124.3 3.6L116.7 4.0L109.0 4.2L101.4 4.2L93.8 4.1L86.2 3.9zM96.8 4.1L107.0 4.1L117.1 4.2L127.3 4.2L137.4 4.2L147.6 4.0L157.8 3.8L167.9 3.5L167.9 3.7L157.8 4.0L147.6 4.3L137.4 4.6L127.3 4.8L117.1 4.8L107.0 4.8L96.8 4.6zM71.9 4.8L86.1 4.9L100.3 5.0L114.5 5.0L128.7 5.0L142.9 4.9L157.1 4.6L171.2 4.3L171.2 4.5L157.1 4.8L142.9 5.1L128.7 5.4L114.5 5.6L100.3 5.6L86.1 5.5L71.9 5.3zM91.2 5.6L105.4 5.6L119.6 5.7L133.8 5.8L148.0 5.8L162.1 5.6L176.3 5.4L190.5 5.1L190.5 5.3L176.3 5.6L162.1 5.9L148.0 6.2L133.8 6.4L119.6 6.4L105.4 6.3L91.2 6.1zM101.4 6.2L115.0 6.3L128.5 6.4L142.1 6.4L155.7 6.4L169.3 6.3L182.9 6.1L196.4 5.8L196.4 6.1L182.9 6.4L169.3 6.7L155.7 7.0L142.1 7.3L128.5 7.4L115.0 7.3L101.4 7.1zM118.8 6.9L123.6 7.0L128.4 7.1L133.2 7.1L137.9 7.2L142.7 7.1L147.5 6.8L152.3 6.5L152.3 6.9L147.5 7.2L142.7 7.5L137.9 7.9L133.2 8.1L128.4 8.2L123.6 8.1L118.8 7.9zM77.2 7.9L88.4 8.0L99.7 8.1L110.9 8.1L122.1 8.0L133.3 7.9L144.5 7.6L155.8 7.3L155.8 7.5L144.5 7.9L133.3 8.2L122.1 8.5L110.9 8.8L99.7 8.9L88.4 8.8L77.2 8.6zM79.0 8.5L93.2 8.6L107.5 8.7L121.7 8.8L135.9 8.8L150.1 8.7L164.3 8.4L178.5 8.1L178.5 8.4L164.3 8.7L150.1 9.1L135.9 9.4L121.7 9.6L107.5 9.7L93.2 9.6L79.0 9.4zM97.4 9.5L103.0 9.6L108.7 9.7L114.3 9.7L120.0 9.7L125.6 9.5L131.2 9.3L136.9 9.0L136.9 9.2L131.2 9.5L125.6 9.8L120.0 10.1L114.3 10.2L108.7 10.3L103.0 10.2L97.4 10.0z';
/** One dry stroke of the brush: the rule under a heading. */
export const brush = (color = 'currentColor') => `<svg class="brush" viewBox="0 0 200 13" preserveAspectRatio="none" aria-hidden="true"><path d="${DRY}" fill="${color}"/></svg>`;

// ------------------------------------------------------------------------------------------------ creatures and people

/** For the screens that still ask for a drawing: the portrait of the model, as large as the class `face` or `bust` says. */
export const face = (id) => portraitHtml(id, { size: '100%', kind: 'face' }).replace('class="', 'class="face ');
export const hero = (id) => portraitHtml(id, { size: '100%', kind: 'bust' }).replace('class="', 'class="bust ');

// ------------------------------------------------------------------------------------------------ lettering

// 道士下山 as brush strokes: four boxes of 100 x 100.
const TITLE = [
  'M50 8q5 5 6 12M83 6q-3 8-9 14M36 27q28-4 58-3M64 28q-2 7-7 11M47 41l1 42M47 41q18-2 36-1l-1 43M49 55h32M49 69h32M49 83h32M13 14q7 5 10 11M6 42q9-3 20-3-1 12-11 22 9 4 10 16-6 6-17 12M9 88q14-9 26 1t60 5',
  'M10 40q38-6 81-4M50 9q3 40 1 76M22 87q28-5 57-3',
  'M8 20q42-6 85-3M47 19q3 38 1 74M55 41q15 7 24 21',
  'M51 9q-3 40-1 74M16 42q2 22 1 43 34-3 67-1 2-22 1-43',
];
/**
 * The name of the game as a brush logo; two rows (`stacked`) for tall screens. `rim`: with an edge, for use over the 3D picture.
 * tone 'ink' (dark strokes, paper edge) or 'ivory' (light strokes, dark edge).
 */
export function logo({ rim = false, stacked = false, tone = 'ink' } = {}) {
  const [front, back] = tone === 'ink' ? ['#2a2523', '#fbf3df'] : ['#fbf4e2', '#1b1c20'];
  const at = stacked ? [[0, 0], [104, 8], [30, 112], [134, 106]] : [[0, 0], [104, 6], [206, 0], [310, 4]];
  const [w, hgt] = stacked ? [250, 218] : [418, 112];
  const layer = (stroke, width, o = 1) => `<g stroke="${stroke}" stroke-width="${width}" opacity="${o}">${TITLE.map((d, i) => `<path transform="translate(${at[i]})" d="${d}"/>`).join('')}</g>`;
  const sun = stacked ? '<circle cx="222" cy="28" r="17"' : '<circle cx="398" cy="14" r="13"';
  const edge = tone === 'ink' ? `${sun} fill="${back}" stroke="${back}" stroke-width="11"/>${layer(back, 21)}` : `${layer(back, 21, 0.24)}${layer(back, 15, 0.6)}`;
  return `<svg class="logo" viewBox="-12 -10 ${w + 22} ${hgt + 16}" role="img" aria-label="道士下山" fill="none" stroke-linecap="round" stroke-linejoin="round">${rim ? edge : ''}${sun} fill="${tone === 'ink' ? '#f0803c' : '#d8432b'}"/>${layer(front, 9.5)}</svg>`;
}
