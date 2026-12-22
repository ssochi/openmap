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
  // What the hero rides: a roadster with a basket, a motorcycle behind its sidecar, the slip both come out of.
  bike: `<g stroke-width="1.700"><circle cx="5.600" cy="16.200" r="4.400" fill="${PAPER}"/><circle cx="18.400" cy="16.200" r="4.400" fill="${PAPER}"/><path d="M5.600 16.200L8.600 9.400l6.900-.5M8.600 9.400l2.800 6.800H5.600M11.400 16.200l4.100-7.300M18.400 16.200L14.900 5.400l-3-.4"/><path d="M16.600 4.800l6-.2-1.100 4.900-4 .1z" fill="#e8b56a"/><path d="M6.300 8.200q2.300-1.100 4.400 0" stroke="#a8622f" stroke-width="2.600"/></g>`,
  moto: `<g stroke-width="1.700"><circle cx="19" cy="16.800" r="3.900" fill="${PAPER}"/><path d="M19 16.800L16.300 5.600l-3.300-.8"/><path d="M10.200 8.200q3.600-2 6.700.4l-.8 3-5.900.2z" fill="#e23c2c"/><path d="M4.400 9.700q2.600-1.300 5.200-.1" stroke="#a8622f" stroke-width="2.600"/><path d="M1.700 12.200q7.500-1.500 14.400 1 .2 5.700-6.300 6.100-6.900.3-8.100-7.100z" fill="#f3e6c4"/><circle cx="5.900" cy="17.700" r="3.700" fill="${PAPER}"/><circle cx="19" cy="7.400" r="1.900" fill="#ffe9a8"/></g>`,
  ride: `<path d="M5.500 2.900l13.200.4-.4 18-3-1.300-3.200 1.600-3-1.600-3.200 1.300z" fill="${SLIP}"/><g stroke="#b8361f" stroke-width="1.700"><circle cx="9" cy="13.400" r="2.100"/><circle cx="15.200" cy="13.400" r="2.100"/><path d="M9 13.400l1.500-3.600h3.300l1.400 3.600M12.900 7.600l.9 2.200M10.400 6h3.200"/></g>`,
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
  zaobeng: `<path d="M13 46Q1 40 7 26q6 4 9 14M51 46q12-6 6-20-6 4-9 14" fill="#b04a2a"/><path d="M11 38Q11 24 32 24t21 14q0 18-21 18T11 38z" fill="#e4713a"/><path d="M20 47q12 8 24 0 0 9-12 9t-12-9z" fill="#f7d9a0" stroke="none"/><path d="M12 29.500q20 7 40 0" stroke="#ffd35a" stroke-width="4.500"/><path d="M8.500 27Q10 12 32 12t23.500 15Q32 33 8.500 27z" fill="#4e5058"/><path d="M15 21q4-5 11-6" stroke="#8b8e98"/><path d="M27.500 11.500q0-5 4.500-5t4.500 5z" fill="#b9793f"/>${eye(23, 40)}${eye(41, 40)}${blush(16.500, 45)}${blush(47.500, 45)}${smile(32, 45, 3.500)}`,
  zaobeng2: `<path d="M12 48Q-1 42 5 27q8 4 10 14M52 48q13-6 7-21-8 4-10 14" fill="#b9532a"/><path d="M32 6c1 7 11 10 11 19 0 5-5 8-11 8s-11-3-11-8c0-4 2.500-6 4-9 1.500 1 2.500 2 3 3.500C30.500 16 32 12 32 6z" fill="#ffb02e"/><path d="M32 17c3 3 5 5 5 8.500s-2 5.500-5 5.500-5-2-5-5.500 2-5.500 5-8.500z" fill="#fff2c4" stroke="none"/><path d="M10 42Q10 29 32 29t22 13q0 16-22 16T10 42z" fill="#dc6f35"/><path d="M19 50q13 8 26 0 0 8-13 8t-13-8z" fill="#f7d9a0" stroke="none"/><path d="M41 8.500L60 15q1 5-4 7L36 17q0-7 5-8.500z" fill="#4e5058"/><path d="M48 10l2.500-5 5 2-2 5z" fill="#b9793f"/>${eye(23, 42)}${eye(41, 42)}${blush(16.500, 47)}${blush(47.500, 47)}${smile(32, 49, 4.500)}`,
  weishan: `<path d="M35 52Q28 24 44 8q17 6 17 23T35 52z" fill="#6cae4f"/><path d="M37 49Q42 28 47 13M40 38l13-7M41 31l9-9M39 44l15-4" stroke="#3d7a35"/><path d="M15 28Q8 10 13 5q6 1 8 20M27 25Q27 7 33 6q5 4 1 21" fill="#f3e2c2"/><path d="M15.500 22q-2-8-.5-12M29.500 21q0-7 2-10" stroke="#e79a80" stroke-width="3"/><path d="M6 42Q6 26 23 26t17 16-17 16T6 42z" fill="#f3e2c2"/>${eye(16, 41)}${eye(30, 41)}${blush(10.500, 47)}${blush(35.500, 47)}<path d="M21 45.500h4l-2 2.500z" fill="${INK}"/><path d="M23 48v2q-3 2-4.500 0M23 50q3 2 4.500 0"/>`,
  jieke: `<path d="M19 14l33 3-4 32-30-4z" fill="#fdfaf0"/><path d="M19 14l33 3-.7 5-32.700-3z" fill="#2f77b5"/><path d="M52 24q11 1 9 10t-11 8" stroke-width="6"/><path d="M52 24q11 1 9 10t-11 8" stroke="#fdfaf0" stroke-width="2.400"/><path d="M43 24l2 3.500 4 0-2.500 3.500 1.500 4-4.500-1.500-3.500 2.500v-4.500l-3-2.500 4-1.500z" fill="#d9482f" stroke="none"/><circle cx="43.500" cy="30" r="1.500" fill="#ffd35a" stroke="none"/><path d="M46 38l4 1-2 3zM35 24l-4-1 1 3z" fill="#4f9a48" stroke="none"/><path d="M9 52Q5 38 24 37t23 11q-1 11-19 11T9 52z" fill="#3fa9bf"/><path d="M8 44q-7-3-5-11 6-1 7 4M47 50q9 1 11-7-5-5-10-1" fill="#ef8a6c"/><path d="M18 38v-6M30 38v-6"/><circle cx="18" cy="31" r="4.600" fill="#fff"/><circle cx="30" cy="31" r="4.600" fill="#fff"/><circle cx="18.800" cy="31.500" r="2.200" fill="${INK}" stroke="none"/><circle cx="29.200" cy="31.500" r="2.200" fill="${INK}" stroke="none"/>${blush(14, 49)}${blush(37, 50)}${smile(25, 49, 3.500)}`,
  wulian: `<path d="M5 38Q5 14 28 12.500q3-1 4-5.500 1 4.500 4 5.500 23 1.500 23 25.500-1 20-27 20T5 38z" fill="#dda566"/><path d="M27 16l5-5 5 5" stroke="#a9743f"/><path d="M14 25q3-5 9-7" stroke="#f3cf9c" stroke-width="3"/>${eye(24, 35, 3.400)}${eye(40, 35, 3.400)}${blush(32, 43, '#d9714c')}<path d="M29 49q3 2.500 6 0"/><path d="M4 50q-2-8 3-10l3 3-1-9q2-4 5 0l2 8 0-11q3-4 6 0l1 10 2-7q4-2 5 2-1 14-12 18-9 2-14-4z" fill="#8f4a30"/><path d="M60 50q2-8-3-10l-3 3 1-9q-2-4-5 0l-2 8 0-11q-3-4-6 0l-1 10-2-7q-4-2-5 2 1 14 12 18 9 2 14-4z" fill="#8f4a30"/>`,
  dingdang: `<path d="M30 12Q3 10 4 36q2 20 24 20z" fill="#c3cde0"/><path d="M34 12q27-2 26 24-2 20-24 20z" fill="#c3cde0"/><path d="M29 15l-5 6 4 5-6 6 4 6-5 6 5 9M35 15l5 6-4 5 6 6-4 6 5 6-5 9" stroke="#efc45a" stroke-width="3.500"/><path d="M10 25l3 3M8 38l4 1M54 25l-3 3M56 38l-4 1M15 17l2 3M49 17l-2 3" stroke="#6b7da3" stroke-width="3"/><path d="M16 38Q16 18 32 18t16 20-16 20-16-20z" fill="#fbf8f0"/><path d="M17 32Q18 18 32 18t15 14q-5-4-10-2l-5 3-5-3q-5-2-10 2z" fill="#47608f"/><path d="M31 18q-5-6-10-6M32 18q-1-8 3-11M33 18q4-5 8-4" stroke="#47608f" stroke-width="3"/>${eye(25, 40)}${eye(39, 40)}<path d="M29 43h6l-3 5z" fill="${FIRE}"/>${blush(21, 47)}${blush(43, 47)}<path d="M27 59h-3M37 59h3" stroke="#e8a63a" stroke-width="3.500"/>`,
  juedun: `<path d="M9 23Q-1 20 4 8q4 6 12 7M55 23q10-3 5-15-4 6-12 7" fill="#f3e2c2"/><path d="M5 40Q3 14 32 14t27 26q0 18-27 18T5 40z" fill="#8c5a35"/><path d="M20 15q12-9 24 0-3 9-12 9t-12-9z" fill="#5d3a22"/><path d="M14 47q0-11 18-11t18 11-18 11-18-11z" fill="#e6bd8f"/><path d="M24 46v2.500M40 46v2.500" stroke-width="4"/><path d="M14 27l11 5M50 27l-11 5" stroke-width="3.400"/>${eye(21, 34, 2.800)}${eye(43, 34, 2.800)}<path d="M27 54q5-3 10 0"/>`,
  dengdengta: `<path d="M54 18v36" stroke="#3d7a35" stroke-width="4"/><path d="M18 18Q28 3 48 5q15 3 15 13-22 8-45 0z" fill="#6cc24f"/><path d="M44 6q-2 7 1 14M44 6Q34 9 28 20M44 6q10 3 15 13" stroke="#3d7a35"/><path d="M6 27q-3-6 3-8 5 1 5 6M35 24q4-5 8-1 2 5-3 8" fill="#44727a"/><path d="M4 40Q4 21 24 21t20 19-20 17T4 40z" fill="#5f97a0"/><path d="M9 52l4 7 5-4 5 5 5-5 6 4 4-8q-14 6-29 1z" fill="#9bd65a"/><path d="M12 44q0-8 12-8t12 8-12 9-12-9z" fill="#eef0e2"/><path d="M20.500 38q3.500-2 7 0-1 4-3.500 4t-3.500-4z" fill="${INK}"/>${eye(14, 35)}${eye(34, 35)}${blush(10, 42)}${blush(38, 42)}<path d="M20 46q4 4 8 0"/><path d="M42 47q8 0 12-5" stroke-width="7"/><path d="M42 47q8 0 12-5" stroke="#5f97a0" stroke-width="3"/>`,
  dudeng: `<path d="M32 54v6M27 61.500h10" stroke="#8a5a35" stroke-width="3.500"/><path d="M14 45q-8 0-9 9 8 1 13-3M50 45q8 0 9 9-8 1-13-3" fill="#e0604a"/><path d="M13 44Q13 28 32 28t19 16q-2 12-19 12T13 44z" fill="#2f7f9c"/><path d="M17 38q0-10 15-10t15 10q0 10-15 10T17 38z" fill="#fbf0cf"/><path d="M29 40h6l-3 6z" fill="${FIRE}"/>${eye(23.500, 37)}${eye(40.500, 37)}${blush(20, 43)}${blush(44, 43)}<path d="M20 9q12-4 24 0l12 19q-24 8-48 0z" fill="#ffb95a"/><path d="M8 28q24 8 48 0l-2-4q-22 7-44 0z" fill="#d9482f"/><path d="M20 9q12-4 24 0l2.500 4q-14-4-29 0z" fill="#d9482f"/><path d="M27 13l-5 14M37 13l5 14" stroke="#e08a35"/><path d="M29 7q0-4 3-4t3 4" fill="#e8c05a"/><path d="M54 30v5" stroke="#d9482f"/><circle cx="54" cy="37" r="2.400" fill="#d9482f"/>`,
  suisui: `<path d="M20 20Q14 11 9 9q10 0 14 9Q22 8 18 3q8 4 10 14 0-9 4-15 4 6 4 15 2-10 10-14-4 5-5 15 4-9 14-9-5 2-11 11z" fill="#62ab45"/><path d="M8 28q-7-3-4-13 9 0 13 7M56 28q7-3 4-13-9 0-13 7" fill="#d98a72"/><path d="M6 39Q6 19 32 19t26 20q0 19-26 19T6 39z" fill="#ecb27c"/><path d="M16 22q16-7 32 0-4 5-8 2-4 4-8 0-4 4-8 0-4 3-8-2z" fill="#7a4d30"/><path d="M21 43q0-7 11-7t11 7-11 7-11-7z" fill="#ec8d80"/><path d="M28 42v2M36 42v2" stroke-width="3.400"/><path d="M24 50l1.500 4 2.500-3.500M40 50l-1.500 4-2.500-3.500" fill="#fff" stroke-width="1.800"/>${eye(18, 36)}${eye(46, 36)}${blush(12, 44)}${blush(52, 44)}`,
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
