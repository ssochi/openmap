// The way down the mountain: the picture shown while the game loads, and the hills in front of the title.
// Pure strings, no DOM: tools/game-artifact.mjs puts the same picture into the page before any script has arrived, so that
// nothing jumps when the game takes over. What moves by itself is an HTML element with a CSS animation of `transform`:
// such animations go on while the page is busy.
import { brush, logo } from './icons.js';

const INK = '#2a2523', PAPER = '#fbf3df', FIRE = '#f0803c', PINE = '#1f4f4a';
const W = 360, H = 316;

/** The steps, from the temple to the granaries. */
const TURNS = [[118, 90], [214, 122], [226, 130], [214, 139], [92, 168], [80, 177], [92, 186], [246, 214], [257, 223], [246, 232], [130, 254], [122, 262], [134, 270], [286, 287]];
const LEGS = TURNS.slice(1).map((b, i) => Math.hypot(b[0] - TURNS[i][0], b[1] - TURNS[i][1]));
const LENGTH = LEGS.reduce((s, l) => s + l, 0);

/** Place on the way for a share of it: { x, y } as shares of the picture, left: walks towards the left. */
export function wayAt(k) {
  let rest = Math.min(1, Math.max(0, k)) * LENGTH, i = 0;
  while (i < LEGS.length - 1 && rest > LEGS[i]) rest -= LEGS[i++];
  const [ax, ay] = TURNS[i], [bx, by] = TURNS[i + 1], t = Math.min(1, rest / LEGS[i]);
  return { x: (ax + (bx - ax) * t) / W, y: (ay + (by - ay) * t) / H, left: bx < ax };
}

const fir = (x, y, s = 1, c = PINE) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0-30Q7-20 10-17L5-17Q10-9 14-6L7-6Q12 0 15 4L-15 4Q-12 0-7-6L-14-6Q-10-9-5-17L-10-17Q-7-20 0-30ZM-2 4h4v6h-4z" fill="${c}"/>`;
const silo = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-13 0V-34H13V0Z" fill="#f3e4c4"/><path d="M-13-8q13 4 26 0V0q-13 3-26 0z" fill="#c98f58" stroke="none"/><path d="M-16-33Q0-52 16-33 0-29-16-33Z" fill="${FIRE}"/><path d="M0-11V-27M0-20q-7-1-7-8 7 0 7 8 0-8 7-8 0 7-7 8M0-13q-6-1-6-6 6 0 6 6 0-6 6-6 0 5-6 6" stroke="#c8402f" stroke-width="1.8"/></g>`;
const cloud = '<svg viewBox="0 0 90 34"><path d="M8 28Q0 22 10 16q2-10 14-8Q34-2 46 7q12-4 16 6 16-2 20 8 3 7-6 7Z" fill="#fffdf4" stroke="#2a2523" stroke-width="2.2" stroke-linejoin="round" opacity=".92"/></svg>';

const mountain = `<svg class="hill" viewBox="0 0 ${W} ${H}" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<path d="M-6 250Q40 130 84 150 120 96 150 128 200 60 246 140 290 110 322 178 350 190 366 250Z" fill="#d5dfc4" stroke="none"/>
<path d="M-4 306Q10 236 44 214 58 120 96 84 118 62 142 84 166 74 184 104 232 102 262 156 288 172 300 214 344 236 364 306Z" fill="#93bd6e"/>
<path d="M-4 306Q10 236 44 214 58 120 96 84 84 150 96 204 60 250 70 306Z" fill="#6fa25a" stroke="none"/><path d="M262 156Q244 200 262 232 250 270 262 306H364Q344 236 300 214 288 172 262 156Z" fill="#7dad62" stroke="none"/>
<path d="M-4 306Q10 236 44 214 58 120 96 84 118 62 142 84 166 74 184 104 232 102 262 156 288 172 300 214 344 236 364 306"/>
${fir(60, 214, 0.9)}${fir(40, 244, 1.05)}${fir(150, 118, 0.62, '#2b6654')}${fir(172, 116, 0.5, '#2b6654')}${fir(270, 196, 0.86, '#2b6654')}${fir(66, 150, 0.62, '#2b6654')}${fir(168, 206, 0.6, '#2b6654')}${fir(24, 284, 1.15)}${fir(78, 296, 0.86)}${fir(206, 182, 0.52, '#2b6654')}
<path d="M88 82l3-20h42l3 20z" fill="#b5462c"/><path d="M100 82V68h10v14M116 82V68h10v14" stroke-width="2"/><path d="M76 64Q88 61 94 46H128Q134 61 148 64 112 57 76 64Z" fill="#4e5c62"/>
<path class="way" d="M${TURNS.map((p) => p.join(' ')).join('L')}" stroke-width="13"/><path d="M${TURNS.map((p) => p.join(' ')).join('L')}" stroke="#f3e4c4" stroke-width="8.4"/>
<path class="done" pathLength="1" d="M${TURNS.map((p) => p.join(' ')).join('L')}" stroke="${FIRE}" stroke-width="8.4" stroke-dasharray="0 2"/>
<path d="M${TURNS.map((p) => p.join(' ')).join('L')}" stroke="${INK}" stroke-width="8.4" stroke-dasharray="1.1 7.4" stroke-linecap="butt" opacity=".28"/>
${silo(303, 292, 1)}${silo(332, 298, 1.06)}</svg>`;

const LOOK = {
  mang: '<path d="M12 27q-3-19 17-19t17 19l-1 9H13z" fill="#3a322f"/>',
  dong: '<path d="M12 25q-3-17 17-17t17 17l-2 4H14z" fill="#3a322f"/>',
};
const FRINGE = { mang: 'M14 25q1-14 15-14t15 14q-6-2-9-7-6 7-21 7z', dong: 'M14 23q2-13 15-13t15 13q-4 0-6-4-4 4-8 3-7 3-16 1z' };
/** The young daoist from head to foot, bag and radio included. */
export const walker = (id = 'mang') => `<svg viewBox="0 0 58 92" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<path d="M22 66l-3 16M36 66l4 15" stroke-width="9.6"/><path d="M22 66l-3 16M36 66l4 15" stroke="#3b3f4a" stroke-width="5.4"/><path d="M13 88q0-5 6-5t7 5zM35 87q0-5 6-5t8 5z" fill="#fff"/>
<path d="M15 45q-8 8-9 17M43 45q8 6 9 14" stroke-width="10"/><path d="M15 45q-8 8-9 17" stroke="#f4ebd6" stroke-width="5.6"/><path d="M43 45q8 6 9 14" stroke="${FIRE}" stroke-width="5.6"/>
<path d="M14 44q15-7 30 0l4 26q-19 5-38 0z" fill="#f4ebd6"/><path d="M23 42l6 12 6-12" stroke="${PINE}" stroke-width="4.6"/><path d="M11 62q18 5 36 0" stroke="${PINE}" stroke-width="4.4"/><path d="M43 45L14 66" stroke="${FIRE}" stroke-width="3.6"/>
<path d="M5 63h14v10H5z" fill="${FIRE}"/><path d="M9 64v6M14 64v6" stroke="#f6d77a" stroke-width="3"/>
<circle cx="30" cy="7" r="5.6" fill="#3a322f"/>${LOOK[id] ?? LOOK.mang}<path d="M14 27q0-14 15-14t15 14-15 15-15-15z" fill="#f6cba6"/><path d="${FRINGE[id] ?? FRINGE.mang}" fill="#3a322f"/>
<path d="M18 9l24-5" stroke-width="4.6"/><path d="M18 9l24-5" stroke="#b9793f" stroke-width="2.2"/><ellipse cx="25" cy="29" rx="2" ry="2.8" fill="${INK}" stroke="none"/><ellipse cx="37" cy="29" rx="2" ry="2.8" fill="${INK}" stroke="none"/><path d="M28 34.500q3 2.600 6 0" stroke-width="2"/>
</svg>`;

const eye = (x) => `<ellipse cx="${x}" cy="40" rx="3.2" ry="3.84" fill="${INK}" stroke="none"/><circle cx="${x + 1.12}" cy="38.4" r="1.2" fill="#fff" stroke="none"/>`;
const blush = (x) => `<ellipse cx="${x}" cy="45" rx="3.6" ry="2.2" fill="#ef8f6a" opacity=".75" stroke="none"/>`;
/** The first companion, drawn like the walker: this page is there before the portraits are. */
const zaobeng = `<svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M13 46Q1 40 7 26q6 4 9 14M51 46q12-6 6-20-6 4-9 14" fill="#b04a2a"/><path d="M11 38Q11 24 32 24t21 14q0 18-21 18T11 38z" fill="#e4713a"/><path d="M20 47q12 8 24 0 0 9-12 9t-12-9z" fill="#f7d9a0" stroke="none"/><path d="M12 29.500q20 7 40 0" stroke="#ffd35a" stroke-width="4.500"/><path d="M8.500 27Q10 12 32 12t23.500 15Q32 33 8.500 27z" fill="#4e5058"/><path d="M15 21q4-5 11-6" stroke="#8b8e98"/><path d="M27.500 11.500q0-5 4.500-5t4.500 5z" fill="#b9793f"/>${eye(23)}${eye(41)}${blush(16.5)}${blush(47.5)}<path d="M28.500 45q3.500 3.150 7 0"/></svg>`;

const pair = (id) => `<div class="pal"><i class="hop b2">${zaobeng}</i></div><div class="kid"><i class="hop">${walker(id)}</i></div>`;

/** The picture; the walkers stand at the temple. */
export const road = () => `<i class="cl c1">${cloud}</i>${mountain}<i class="cl c2">${cloud}</i><div class="at" style="${place(0)}"><div class="duet">${pair('mang')}</div></div>`;
/** The whole loading page, for tools/game-artifact.mjs; title.js builds the same with elements. */
export const roadPage = (word) => `<div class="lg">${logo()}</div><div class="road">${road()}</div><div class="say2"><p class="word">${word}</p><div class="line"><div class="track">${brush(INK)}</div><div class="fill">${brush()}</div></div><p class="tip"></p></div>`;
/** Style that puts the walkers on their place of the way. */
export function place(k) { const p = wayAt(k); return `transform:translate(${(p.x * 100).toFixed(2)}%,${(p.y * 100).toFixed(2)}%)`; }

const spread = [[40, 168, 1.5], [96, 150, 1.9], [150, 168, 1.3], [214, 148, 1.6], [262, 158, 2.2], [330, 172, 1.4], [1070, 150, 2], [1010, 168, 1.4], [940, 158, 1.8], [884, 174, 1.3], [1130, 166, 1.6], [1176, 150, 2.1], [790, 180, 1.1], [420, 182, 1.1]];
/** Hills cut from paper, in front of the picture of the title; middle 400 units: what an upright phone sees. */
export const hills = (id) => `<div class="hills"><svg viewBox="0 0 1200 420" preserveAspectRatio="xMidYMin slice" fill="none" aria-hidden="true">
<path d="M0 96Q180 40 380 92 560 128 700 84 900 26 1200 84V420H0Z" fill="#fbf3df"/><path d="M0 104Q180 48 380 100 560 136 700 92 900 34 1200 92V420H0Z" fill="#5d9a63"/>
${spread.map(([x, y, s]) => fir(x, y - 26, s * 0.8, '#3f7d5c')).join('')}
<path d="M0 172Q240 96 520 158 760 204 1200 128V420H0Z" fill="#fbf3df"/><path d="M0 180Q240 104 520 166 760 212 1200 136V420H0Z" fill="${PINE}"/>
<g class="trail"><path d="M560 176Q660 206 712 240 776 284 758 330 746 372 790 420" stroke="#f3e4c4" stroke-width="15" stroke-linecap="round" opacity=".9"/><path d="M560 176Q660 206 712 240 776 284 758 330 746 372 790 420" stroke="${PINE}" stroke-width="15" stroke-dasharray="2.4 11" opacity=".55"/></g>
${fir(446, 236, 1.7, '#173d39')}${fir(486, 262, 1.2, '#173d39')}${fir(764, 262, 1.8, '#173d39')}${fir(808, 290, 1.3, '#173d39')}${fir(300, 230, 2.2, '#173d39')}${fir(900, 250, 2.4, '#173d39')}${fir(150, 260, 2.6, '#173d39')}${fir(1060, 250, 2.8, '#173d39')}</svg><div class="duet">${pair(id)}</div></div>`;

/** True things, said kindly. One per visit to begin with, the next one every few seconds. */
export const TIPS = [
  '追着你跑的妖怪，走路甩不掉，跑起来一定甩得掉。',
  '黄符是请柬，不是抓捕令。妖怪咬走半张，才算答应。',
  '从背后悄悄走近，开战时能多攒两点炁。',
  '谁克谁记不住也没事，按钮上都写着。',
  '师父说“不急”，就是真的不急。说“顺便”，那才是正事。',
  '镇口有石墩，妖怪追到那儿就停。它们比车守规矩。',
  '伙伴不会倒下，只会累。歇脚亭里坐一坐就好。',
  '犟墩牛开始刨地，就是想跟你讲讲道理。用头。',
  '符描歪了也算数。手稳一点，只是更讨喜。',
  '灶蹦的锅盖只有一口。别弄丢，师父记着呢。',
  '对面想做什么，头顶上先写着。看一眼，再动手。',
  '尾扇鼠翻你的包，不是坏，是闻见花生了。',
];

export const ROAD_CSS = `
.load { position: absolute; inset: 0; z-index: 20; background: radial-gradient(circle at 50% 36%, #eaf5f0, #fbf3df 58%, #f0dfba); color: #2a2523; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14u; transition: opacity .4s; pointer-events: auto; padding: env(safe-area-inset-top, 0px) 16u env(safe-area-inset-bottom, 0px); box-sizing: border-box; overflow: hidden; }
.load svg { display: block; width: 100%; height: 100%; } .load p { margin: 0; } .load i { font-style: normal; display: block; }
.load.go { opacity: 0; pointer-events: none; }
.load .lg { width: min(270u, 70vw); }
.road > svg { overflow: visible; } .road { position: relative; width: min(360u, 94vw, 52vh); aspect-ratio: ${W} / ${H}; }
.road .cl { position: absolute; width: 24%; animation: rd-drift 9s ease-in-out infinite alternate; } .road .c1 { left: 3%; top: 8%; } .road .c2 { right: 1%; top: 24%; width: 19%; animation-delay: -5s; }
.road .at { position: absolute; inset: 0; transition: transform .7s cubic-bezier(.3,.1,.5,1); will-change: transform; }
.duet { position: absolute; left: 0; top: 0; width: 15%; aspect-ratio: 58 / 92; margin: -22% 0 0 -7.500%; } .at.left .duet { transform: scaleX(-1); }
.duet .kid { position: absolute; inset: 0; } .duet .pal { position: absolute; width: 66%; right: 84%; bottom: -3%; } .hop svg { display: block; width: 100%; height: auto; }
.hop { display: block; font-style: normal; animation: rd-hop .52s ease-in-out infinite alternate; will-change: transform; transform-origin: 50% 100%; } .hop.b2 { animation-duration: .39s; animation-delay: -.2s; }
.say2 { width: min(340u, 88vw); text-align: center; display: grid; gap: 7u; justify-items: center; }
.load .word { font-size: 16t; font-weight: 700; } .load .line { width: min(230u, 60vw); height: 10u; position: relative; } .load .line > div { position: absolute; inset: 0; } .load .track { opacity: .18; } .load .fill { clip-path: inset(0 100% 0 0); transition: clip-path .7s cubic-bezier(.3,.1,.5,1); } .road .done { transition: stroke-dasharray .7s cubic-bezier(.3,.1,.5,1); }
.load .tip { font-size: 14t; font-weight: 500; line-height: 1.55; color: #675a4e; min-height: 3.100em; text-wrap: balance; }
@keyframes rd-hop { from { transform: translateY(0) rotate(-3deg); } to { transform: translateY(-9%) rotate(3deg); } }
@keyframes rd-drift { from { transform: translateX(-12%); } to { transform: translateX(22%); } }
@media (orientation: landscape) { .load { display: grid; grid-template-columns: auto minmax(0, 340u); grid-template-rows: 1fr auto auto 1fr; justify-content: center; align-items: center; gap: 12u 34u; } .road { grid-column: 1; grid-row: 1 / -1; width: min(440u, 46vw, 92vh); } .load .lg { grid-column: 2; grid-row: 2; width: 100%; } .say2 { grid-column: 2; grid-row: 3; width: 100%; } }
@media (prefers-reduced-motion: reduce) { .hop, .road .cl { animation: none; } }
`;
