// Pictures of the interface, drawn by hand as SVG: thick ink outlines with round ends and flat colours.
import { element } from './data.js';

const INK = '#2a2523', PAPER = '#fbf3df', FIRE = '#f0803c', PINE = '#1f4f4a', SLIP = '#f6d77a';
const svg = (box, body, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 ${box}" aria-hidden="true" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

// ------------------------------------------------------------------------------------------------ elements

const SHAPES = {
  mu: '<path d="M4.6 19.4C3.4 10 9 4.2 20 4c.6 10.6-5 16.4-13 15.2" fill="#fff"/><path d="M4.4 20.4c3-5 6-8 10-10.4" stroke="BG" stroke-width="1.8"/>',
  huo: '<path d="M12.6 2.6c.4 4.2 6.4 6.4 6.4 12 0 4-3 6.8-7 6.8s-7-2.8-7-6.6c0-3 1.800-4.600 2.800-6.600 1 .8 1.600 1.600 1.900 2.700 1.700-1.900 2.900-4.500 2.900-8.300z" fill="#fff"/><path d="M12.200 14.400c1.500 1.300 2.200 2.200 2.200 3.500a2.400 2.400 0 0 1-4.800 0c0-1.300 1-2.200 2.600-3.500z" fill="BG"/>',
  tu: '<path d="M5 6.200Q4.700 5 6 4.800L18.200 4.600Q19.500 4.700 19.400 6L19.200 18.200Q19 19.500 17.800 19.400L5.800 19.300Q4.700 19.100 4.700 18Z" fill="#fff"/><path d="M8 12.200h8M12 12.200v4" stroke="BG" stroke-width="1.800"/>',
  jin: '<path d="M11 4.200Q12 2.900 13 4.200L21 18.200Q21.600 19.700 20 19.900L4 19.900Q2.400 19.700 3 18.200Z" fill="#fff"/><path d="M12 9.600v5.400" stroke="BG" stroke-width="1.800"/>',
  shui: '<path d="M12 2.800C15 7.200 18.600 10.800 18.600 14.800a6.600 6.600 0 0 1-13.200 0C5.400 10.800 9 7.200 12 2.800z" fill="#fff"/><path d="M8.800 15.200a3.400 3.400 0 0 0 2.800 3" stroke="BG" stroke-width="1.800"/>',
  none: '<path d="M12 3.400l2.300 5.700 6 .5-4.600 3.900 1.500 6L12 16.200l-5.200 3.300 1.500-6L3.700 9.600l6-.5z" fill="#fff"/>',
};
/** Round badge of an element: colour and shape. */
export function badge(id) {
  const el = element(id), key = SHAPES[id] ? id : 'none';
  return `<svg class="ico" viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M16 1.500c8.600-.2 14.600 6 14.500 14.300C30.400 24.600 24.600 30.600 16 30.500 7.200 30.400 1.400 24.400 1.500 15.800 1.600 7.400 7.600 1.700 16 1.500z" fill="${el.bg}"/><g transform="translate(4.600 4.300) scale(.95)">${SHAPES[key].replaceAll('BG', el.bg)}</g></svg>`;
}

// ------------------------------------------------------------------------------------------------ signs

const SIGNS = {
  menu: '<path d="M4 6.500Q12 5.500 20 6.300M4 12.200Q12 11.600 20 12M4 17.900Q12 17.500 20 17.600"/>',
  close: '<path d="M5.500 5.500Q12 11.500 18.600 18.400M18.500 5.600Q12.500 11.500 5.600 18.500"/>',
  back: '<path d="M10.500 5.500L4.500 12l6 6.500M5 12Q14 11.400 20 12.200"/>',
  next: '<path d="M7 9.500L12 14.800 17 9.500"/>',
  flag: '<path d="M6 21.500V3.500"/><path d="M6 4.200c5-2.200 8 2.400 13 .2l-2 5 2 4.800c-5 2.200-8-2-13 0z" fill="#f0803c"/>',
  paper: `<path d="M7 2.800l10.600.5-.4 17.900-3.300-1.500-2.300 1.700-2.200-1.700-2.900 1.400z" fill="${SLIP}"/><path d="M10 7.500q4-1.600 4.500 1t-3.400 3 .5 3.500 3-.6" stroke="#b8361f" stroke-width="1.800"/>`,
  party: `<path d="M4 20c-.6-6 2.500-9.400 8-9.400s8.700 3.400 8 9.400z" fill="${FIRE}"/><circle cx="12" cy="7" r="4.200" fill="${PAPER}"/>`,
  book: `<path d="M12 6.300C9 4 5.500 3.900 3 4.600v14.200c2.500-.7 6-.6 9 1.700 3-2.300 6.500-2.400 9-1.700V4.600c-2.500-.7-6-.6-9 1.700z" fill="${PAPER}"/><path d="M12 6.300v14"/>`,
  mirror: `<circle cx="10.400" cy="10" r="7" fill="#cfe6e3"/><path d="M7 9.600q1-2.600 3.600-3" stroke="#fff"/><path d="M15.600 15.400l5 5.200" stroke-width="3.600"/>`,
  gear: `<path d="M12 2.800l1.700 2.700 3.100-.6.800 3.100 2.900 1.300-1.200 2.900 1.200 2.900-2.900 1.300-.8 3.100-3.100-.6L12 21.600l-1.700-2.700-3.100.6-.8-3.100-2.900-1.300 1.200-2.900-1.200-2.900 2.900-1.300.8-3.100 3.100.6z" fill="${PAPER}"/><circle cx="12" cy="12.200" r="3" fill="${FIRE}"/>`,
  swap: '<path d="M4 8.600Q12 7.600 19.600 8.300M15.800 4.200l4 4.200-4 3.800M20 16Q12 15.400 4.400 16M8.200 12.200l-4 3.900 4 4"/>',
  leave: '<path d="M13 4H5.500v16.300H13M9.500 12.200Q15 11.600 20 12.100M16.300 8l4 4.100-4 4.200"/>',
  pact: '<path d="M4.500 4.600l14.800-.4.300 15.200-15 .4z" fill="#c8402f" stroke="#c8402f"/><path d="M8 16.800V10.500M12 16.800V7.300M16 16.800v-6.300M8 16.800h8" stroke="#fbf3df"/>',
  phone: `<path d="M8.300 3.800L10.200 8 8 10.200c1.200 2.600 3.200 4.600 5.800 5.800L16 13.800l4.200 1.900c.3 3.200-1.700 5-4.300 4.600C9.500 19.200 4.800 14.500 3.700 8.100 3.300 5.500 5.100 3.500 8.300 3.800z" fill="${PAPER}"/>`,
  mail: `<path d="M3 5.800l18-.3.200 12.900-18 .3z" fill="${PAPER}"/><path d="M3.600 6.300l8.500 7 8.500-7.200"/>`,
  link: '<path d="M10 14.200q-2.400-2.600 0-5l3-3q2.600-2.300 5 .1t.2 4.900l-1.700 1.700M14 9.800q2.400 2.600 0 5l-3 3q-2.600 2.300-5-.1t-.2-4.900l1.700-1.700"/>',
  fast: `<path d="M4 6l7 6-7 6zM12.500 6l7 6-7 6z" fill="${INK}"/>`,
  lock: `<path d="M6 11h12.200v9H6z" fill="${INK}"/><path d="M8.300 11V8q0-4 3.800-4t3.800 4v3"/>`,
  check: '<path d="M5 12.600L10 17.600Q14 10.500 19.500 6"/>',
  up: '<path d="M12 19.500V5M6.200 10.500L12 4.700l5.800 5.800"/>',
  home: `<path d="M3.500 11.500L12 4l8.500 7.500M6 10v9.500h12V10" fill="${PAPER}"/><path d="M10.200 19.400v-5h3.600v5" fill="${FIRE}"/>`,
  shield: `<path d="M12 3q4 2.400 8 2.400 0 10.800-8 15.600Q4 16.200 4 5.400 8 5.400 12 3z" fill="#9fcfc4"/>`,
  star: `<path d="M12 3.400l2.500 5.600 6 .6-4.500 4 1.300 6L12 16.500l-5.300 3.100 1.300-6-4.500-4 6-.6z" fill="${FIRE}"/>`,
};
export const icon = (name) => svg('24 24', SIGNS[name] ?? SIGNS.star);

/** Marks above heads and in the world, with a paper rim so that they read on any background. */
const MARKS = {
  '!': ['M12 3.500Q12.500 9 12 13.200', 'M12 19.800v.1'],
  '?': ['M7.600 8.200Q7.800 3.800 12.200 3.800T16.600 8Q16.600 10.400 13.600 11.800 12 12.700 12 14.400', 'M12 20v.1'],
  '…': ['M5 13v.1M12 13v.1M19 13v.1'],
  zzz: ['M3.500 14h5.500l-5.500 6h5.500', 'M13 4h7.500L13 12h7.500'],
  '♪': ['M9 17.500V5.500Q14 6.500 18 4.500V14.500', 'M6.900 17.700h.2M15.900 14.800h.2'],
};
export function mark(kind) {
  const m = MARKS[kind] ?? MARKS['!'], fat = kind === '♪' ? 6.500 : 4.200;
  const lines = m.map((d, i) => `<path d="${d}" stroke-width="W${i && (kind === '!' || kind === '?' || kind === '♪') ? 'F' : ''}"/>`).join('');
  const draw = (w, f, c) => `<g stroke="${c}">${lines.replaceAll('"WF"', `"${f}"`).replaceAll('"W"', `"${w}"`)}</g>`;
  return `<svg class="ico" viewBox="-2 -2 28 28" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">${draw(8.600, fat + 5.200, PAPER)}${draw(3.600, fat + 0.800, 'currentColor')}</svg>`;
}

// ------------------------------------------------------------------------------------------------ talismans

const RED = '#b8361f', SLIPS = {
  hu: '<path d="M20 15q6 3.600 11.500 3.600Q31.500 34 20 41 8.500 34 8.500 18.600 14 18.600 20 15z"/><path d="M20 22v11M14.500 27h11"/>',
  lei: '<path d="M24.500 12L12 28.500l8.500-.5-4.500 15L29 25l-8.500.4z"/>',
  ding: '<circle cx="20" cy="28" r="12"/><circle cx="20" cy="28" r="6"/><path d="M20 10v36"/>',
  chun: '<path d="M20 44V26M20 31q-1-9-11-10 .5 9.500 11 10zM20 26q0-9 10.500-11 .6 9.500-10.500 11zM11 44.500q9-2 18 0"/>',
  yin: '<path d="M20 29q3.500-1.500 1.600-4.500t-6-1-3.600 7.500 8 6.500 10-8-5.500-14.500T12 13"/><path d="M12 13l5-2.500M12 13l2 5"/>',
};
/** A talisman as a slip of yellow paper with a picture (no writing). */
export const slip = (id) => `<svg class="slip" viewBox="0 0 40 56" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M3.500 2.500l33 .6-.6 50.200-6-2-5.500 2.200-5-2.200-5.500 2-4.500-2-6 1.800z" fill="${SLIP}" stroke="${INK}" stroke-width="2"/><g stroke="${RED}" stroke-width="2.800">${SLIPS[id] ?? SLIPS.yin}</g></svg>`;

// ------------------------------------------------------------------------------------------------ creatures

const eye = (x, y, r = 3.200) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 1.2}" fill="${INK}" stroke="none"/><circle cx="${x + r * 0.35}" cy="${y - r * 0.5}" r="${r * 0.38}" fill="#fff" stroke="none"/>`;
const blush = (x, y, c = '#ef8f6a') => `<ellipse cx="${x}" cy="${y}" rx="3.600" ry="2.200" fill="${c}" opacity=".75" stroke="none"/>`;
const smile = (x, y, w = 4) => `<path d="M${x - w} ${y}q${w} ${w * 0.9} ${w * 2} 0"/>`;

const FACES = {
  zaobeng: `<path d="M13 46Q1 40 7 26q6 4 9 14M51 46q12-6 6-20-6 4-9 14" fill="#c96a34"/><path d="M11 38Q11 24 32 24t21 14q0 18-21 18T11 38z" fill="#e58a45"/><path d="M20 47q12 8 24 0 0 9-12 9t-12-9z" fill="#f7d9a0" stroke="none"/><path d="M12 29.500q20 7 40 0" stroke="#ffd35a" stroke-width="4.500"/><path d="M8.500 27Q10 12 32 12t23.500 15Q32 33 8.500 27z" fill="#4e5058"/><path d="M15 21q4-5 11-6" stroke="#8b8e98"/><path d="M27.500 11.500q0-5 4.500-5t4.500 5z" fill="#b9793f"/>${eye(23, 40)}${eye(41, 40)}${blush(16.500, 45)}${blush(47.500, 45)}${smile(32, 45, 3.500)}`,
  zaobeng2: `<path d="M12 48Q-1 42 5 27q8 4 10 14M52 48q13-6 7-21-8 4-10 14" fill="#b9532a"/><path d="M32 6c1 7 11 10 11 19 0 5-5 8-11 8s-11-3-11-8c0-4 2.500-6 4-9 1.500 1 2.500 2 3 3.500C30.500 16 32 12 32 6z" fill="#ffb02e"/><path d="M32 17c3 3 5 5 5 8.500s-2 5.500-5 5.500-5-2-5-5.500 2-5.500 5-8.500z" fill="#fff2c4" stroke="none"/><path d="M10 42Q10 29 32 29t22 13q0 16-22 16T10 42z" fill="#dc6f35"/><path d="M19 50q13 8 26 0 0 8-13 8t-13-8z" fill="#f7d9a0" stroke="none"/><path d="M41 8.500L60 15q1 5-4 7L36 17q0-7 5-8.500z" fill="#4e5058"/><path d="M48 10l2.500-5 5 2-2 5z" fill="#b9793f"/>${eye(23, 42)}${eye(41, 42)}${blush(16.500, 47)}${blush(47.500, 47)}${smile(32, 49, 4.500)}`,
  weishan: `<path d="M35 52Q28 24 44 8q17 6 17 23T35 52z" fill="#6cae4f"/><path d="M37 49Q42 28 47 13M40 38l13-7M41 31l9-9M39 44l15-4" stroke="#3d7a35"/><path d="M15 28Q8 10 13 5q6 1 8 20M27 25Q27 7 33 6q5 4 1 21" fill="#f3e2c2"/><path d="M15.500 22q-2-8-.5-12M29.500 21q0-7 2-10" stroke="#e79a80" stroke-width="3"/><path d="M6 42Q6 26 23 26t17 16-17 16T6 42z" fill="#f3e2c2"/>${eye(16, 41)}${eye(30, 41)}${blush(10.500, 47)}${blush(35.500, 47)}<path d="M21 45.500h4l-2 2.500z" fill="${INK}"/><path d="M23 48v2q-3 2-4.500 0M23 50q3 2 4.500 0"/>`,
  jieke: `<path d="M19 14l33 3-4 32-30-4z" fill="#fdfaf0"/><path d="M19 14l33 3-.7 5-32.700-3z" fill="#2f77b5"/><path d="M52 24q11 1 9 10t-11 8" stroke-width="6"/><path d="M52 24q11 1 9 10t-11 8" stroke="#fdfaf0" stroke-width="2.400"/><path d="M39 27l5 2-1 5-4-2zM25 24l3 1-1 3z" fill="#6d6a66" stroke="none"/><path d="M9 52Q5 38 24 37t23 11q-1 11-19 11T9 52z" fill="#5fb3b0"/><path d="M8 44q-7-3-5-11 6-1 7 4M47 50q9 1 11-7-5-5-10-1" fill="#5fb3b0"/><path d="M18 38v-6M30 38v-6"/><circle cx="18" cy="31" r="4.600" fill="#fff"/><circle cx="30" cy="31" r="4.600" fill="#fff"/><circle cx="18.800" cy="31.500" r="2.200" fill="${INK}" stroke="none"/><circle cx="29.200" cy="31.500" r="2.200" fill="${INK}" stroke="none"/>${blush(14, 49)}${blush(37, 50)}${smile(25, 49, 3.500)}`,
  wulian: `<path d="M7 38Q6 12 32 11t26 27q-1 20-26 20T7 38z" fill="#d0a56e"/><path d="M26 12q-2-6 3-8 5 1 5 8" fill="#8a6237"/><path d="M17 21q5-4 11-4.500" stroke="#efd3a6" stroke-width="3"/>${eye(23, 34, 3.400)}${eye(41, 34, 3.400)}<path d="M29 50q3 2.500 6 0"/>${blush(23, 48, '#d9714c')}${blush(41, 48, '#d9714c')}<path d="M7 46Q5 36 10 30q3-4 5 0l1 5 2-10q2.500-4 4.500 0l-.5 9M27 37l2-9q3-3 4 1 0 12-9 19T7 46" fill="#a9743f"/><path d="M57 46q2-10-3-16-3-4-5 0l-1 5-2-10q-2.500-4-4.500 0l.5 9M37 37l-2-9q-3-3-4 1 0 12 9 19t17-2" fill="#a9743f"/><path d="M22 34q1 3 5 3M42 34q-1 3-5 3" stroke="#a9743f" stroke-width="3"/>`,
  dingdang: `<path d="M20 26Q2 22 4 36t18 14zM44 26q18-4 16 10T42 50z" fill="#aab3bf"/><path d="M9 33q5 1 8 5M55 33q-5 1-8 5M9 40q5 0 8 3M55 40q-5 0-8 3" stroke="#6f7988"/><path d="M14 36Q14 8 32 8t18 28-18 22T14 36z" fill="#cfd5dc"/><path d="M21 20q3-6 8-7" stroke="#fff" stroke-width="3.500"/><path d="M15 30l6 4 5-5 6 5 6-5 5 5 6-4" stroke="#5e6876"/><path d="M29 44h6l-3 5z" fill="${FIRE}"/>${eye(24.500, 41)}${eye(39.500, 41)}${blush(19.500, 47)}${blush(44.500, 47)}<path d="M26 58v3M38 58v3"/>`,
  juedun: `<path d="M9 23Q-1 20 4 8q4 6 12 7M55 23q10-3 5-15-4 6-12 7" fill="#f3e2c2"/><path d="M5 40Q3 14 32 14t27 26q0 18-27 18T5 40z" fill="#8c5a35"/><path d="M20 15q12-9 24 0-3 9-12 9t-12-9z" fill="#5d3a22"/><path d="M14 47q0-11 18-11t18 11-18 11-18-11z" fill="#e6bd8f"/><path d="M24 46v2.500M40 46v2.500" stroke-width="4"/><path d="M14 27l11 5M50 27l-11 5" stroke-width="3.400"/>${eye(21, 34, 2.800)}${eye(43, 34, 2.800)}<path d="M27 54q5-3 10 0"/>`,
  dengdengta: `<path d="M54 20v34" stroke="#3d7a35" stroke-width="4"/><path d="M20 18Q30 3 50 6q14 4 13 13-22 8-43-1z" fill="#62a653"/><path d="M45 7q-2 7 1 14M45 7Q35 9 29 20M45 7q9 3 14 13" stroke="#3d7a35"/><path d="M6 24q-3-6 3-8 5 1 5 6M35 22q4-5 8-1 2 5-3 8" fill="#7c5a44"/><path d="M4 40Q4 20 24 20t20 20-20 19T4 40z" fill="#8f6a50"/><path d="M11 45q0-9 13-9t13 9-13 10-13-10z" fill="#f0dcc0"/><path d="M20.500 38.500q3.500-2 7 0-1 4-3.500 4t-3.500-4z" fill="${INK}"/>${eye(14, 34)}${eye(34, 34)}<path d="M18 47q6 9 12 0z" fill="#d9574a"/><path d="M42 46q8 0 12-5" stroke-width="7"/><path d="M42 46q8 0 12-5" stroke="#8f6a50" stroke-width="3"/>`,
  dudeng: `<path d="M32 44v13M26 59l6-4 6 4" stroke-width="3"/><path d="M21 40q11 9 22 0l3 5q-14 9-28 0z" fill="#c8402f"/><path d="M16 38q-12-1-13 9 8 3 15-3M48 38q12-1 13 9-8 3-15-3" fill="#d9574a"/><path d="M18 14h28l9 24q-23 8-46 0z" fill="#ffd773"/><path d="M18 14h28l2.300 6H15.700z" fill="#c8402f"/><path d="M27 21l-4 19M37 21l4 19" stroke="#e8a63a"/><path d="M27 14q0-6 5-6t5 6" fill="#c8402f"/><path d="M29 34h6l-3 5z" fill="${FIRE}"/>${eye(23.500, 30)}${eye(40.500, 30)}`,
  suisui: `<path d="M16 20Q14 8 22 4q3 6 1 13M29 17q-3-10 3-14 6 5 3 14M41 17q-2-8 1-13 8 4 6 16" fill="#7bb44e"/><path d="M8 26q-6-6 0-11 8 1 10 7M56 26q6-6 0-11-8 1-10 7" fill="#e79a80"/><path d="M6 38Q6 17 32 17t26 21q0 20-26 20T6 38z" fill="#f2b49a"/><path d="M12 25q20-11 40 0-3-9-20-9t-20 9z" fill="#8a6237"/><path d="M21 43q0-7 11-7t11 7-11 7-11-7z" fill="#e58f78"/><path d="M28 42v2M36 42v2" stroke-width="3.400"/><path d="M24 50l2 5 2.500-4.500M40 50l-2 5-2.500-4.500" fill="#fff"/>${eye(18, 34)}${eye(46, 34)}${blush(12, 42)}${blush(52, 42)}`,
};
/** Portrait of a species; `cls` 'face' plus what the caller adds (unknown ones are shown as a shadow by CSS). */
export const face = (id) => svg('64 64', FACES[id] ?? `<path d="M10 38Q10 14 32 14t22 24q0 18-22 18T10 38z" fill="#d8c8a6"/>${eye(24, 36)}${eye(40, 36)}`, 'face').replace('stroke-width="2.4"', 'stroke-width="2.600"');

// ------------------------------------------------------------------------------------------------ heroes

const bust = (hairBack, hairFront, cheek) => svg('160 190', `
<path d="M28 190q-2-44 28-52h48q30 8 28 52z" fill="#f4ebd6"/>
<path d="M56 138q14 26 24 30 10-4 24-30l10 5q-14 32-34 47-20-15-34-47z" fill="${PINE}"/>
<path d="M112 142q-14 30-62 48" stroke="${INK}" stroke-width="13"/><path d="M112 142q-14 30-62 48" stroke="${FIRE}" stroke-width="8"/>
<path d="M66 118v22q14 14 28 0v-22z" fill="#e9b48e"/>
${hairBack}
<path d="M40 84q0-40 40-40t40 40q0 44-40 44T40 84z" fill="#f6cba6"/>
<path d="M38 88q-9-3-8 6t10 9M122 88q9-3 8 6t-10 9" fill="#f6cba6"/>
${hairFront}
<path d="M50 26l62-12" stroke="${INK}" stroke-width="9"/><path d="M50 26l62-12" stroke="#b9793f" stroke-width="5"/>
<ellipse cx="63" cy="92" rx="5.500" ry="7.500" fill="${INK}" stroke="none"/><ellipse cx="97" cy="92" rx="5.500" ry="7.500" fill="${INK}" stroke="none"/>
<circle cx="65" cy="88.500" r="2.200" fill="#fff" stroke="none"/><circle cx="99" cy="88.500" r="2.200" fill="#fff" stroke="none"/>
<ellipse cx="53" cy="104" rx="7" ry="4" fill="${cheek}" opacity=".7" stroke="none"/><ellipse cx="107" cy="104" rx="7" ry="4" fill="${cheek}" opacity=".7" stroke="none"/>
<path d="M73 108q7 7 14 0"/>`, 'bust').replace('stroke-width="2.4"', 'stroke-width="4"');
const HAIR = '#3a322f', KNOT = `<circle cx="82" cy="24" r="17" fill="${HAIR}"/><path d="M73 20q6-8 15-6" stroke="#6b5d57"/>`;
export const hero = (id) => (id === 'dong'
  ? bust(`${KNOT}<path d="M38 84q-4-46 42-46t42 46l-6 14H44z" fill="${HAIR}"/>`, `<path d="M39 82q-2-42 41-42t41 42q-7-4-9-14-6 6-15 7l-3-8q-8 9-21 9l1-9q-9 8-23 6-9 0-12 9z" fill="${HAIR}"/>`, '#e98b62')
  : bust(`${KNOT}<path d="M34 116q-4-78 46-78t46 78q-6 6-12 0l-4-36H50l-4 36q-6 6-12 0z" fill="${HAIR}"/>`, `<path d="M39 88q-3-48 41-48t41 48q-4-2-7-12-16-3-26-19-14 18-37 20-7 3-12 11z" fill="${HAIR}"/><path d="M41 80q-8 24-3 42 8-4 9-18zM119 80q8 24 3 42-8-4-9-18z" fill="${HAIR}"/>`, '#ef7f62'));

// ------------------------------------------------------------------------------------------------ lettering

// 道士下山 as brush strokes: four boxes of 100 x 100.
const TITLE = [
  'M50 8q5 5 6 12M83 6q-3 8-9 14M36 27q28-4 58-3M64 28q-2 7-7 11M47 41l1 42M47 41q18-2 36-1l-1 43M49 55h32M49 69h32M49 83h32M13 14q7 5 10 11M6 42q9-3 20-3-1 12-11 22 9 4 10 16-6 6-17 12M9 88q14-9 26 1t60 5',
  'M10 40q38-6 81-4M50 9q3 40 1 76M22 87q28-5 57-3',
  'M8 20q42-6 85-3M47 19q3 38 1 74M55 41q15 7 24 21',
  'M51 9q-3 40-1 74M16 42q2 22 1 43 34-3 67-1 2-22 1-43',
];
/** The name of the game as a brush logo; two rows for tall screens. `rim`: a paper edge, for use over the 3D picture. */
export function logo({ rim = false, stacked = false } = {}) {
  const at = stacked ? [[0, 0], [104, 8], [30, 112], [134, 106]] : [[0, 0], [104, 6], [206, 0], [310, 4]];
  const [w, hgt] = stacked ? [250, 218] : [418, 112];
  const layer = (stroke, width) => `<g stroke="${stroke}" stroke-width="${width}">${TITLE.map((d, i) => `<path transform="translate(${at[i]})" d="${d}"/>`).join('')}</g>`;
  const sun = stacked ? '<circle cx="222" cy="28" r="17"' : '<circle cx="398" cy="14" r="13"';
  return `<svg class="logo" viewBox="-12 -10 ${w + 22} ${hgt + 16}" role="img" aria-label="道士下山" fill="none" stroke-linecap="round" stroke-linejoin="round">${rim ? `${sun} fill="${PAPER}" stroke="${PAPER}" stroke-width="11"/>${layer(PAPER, 21)}` : ''}${sun} fill="${FIRE}"/>${layer(INK, 9.500)}</svg>`;
}

/** The round-cornered red seal with a picture: a granary jar with a sprout for 满仓馆, a mountain for the pact. */
export const seal = (kind = 'pact') => `<svg class="seal" viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="#fbf3df" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 7.500q42-3 84.500 0 2.500 42 0 84.500-42 3-85 0Q5 50 8 7.500z" fill="#c8402f" stroke="none"/><path d="M16.500 16.500q34-2 67 0 1.500 34 0 67-33 2-67 0-1.500-34 0-67z" stroke-width="3"/>${kind === 'pact'
  ? '<path d="M28 72V46M50 72V28M72 72V46M28 72h44"/>'
  : '<path d="M31 72V46q0-10 11-10t11 10v26M53 72V46q0-10 9-10t9 10v26M26 72h49M37 54h10M59 54h7M42 36V26q0-6 7-6M62 36v-6"/>'}</svg>`;

export const brush = (color = FIRE) => `<svg class="brush" viewBox="0 0 200 14" preserveAspectRatio="none" aria-hidden="true"><path d="M3 8Q50 1 104 5T197 4q2 3-1 4-40 1-92 2T4 12q-3-2-1-4z" fill="${color}"/></svg>`;
