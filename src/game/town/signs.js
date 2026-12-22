// Painted signs: shop boards, light boxes, posters, price boards, the bus stop, the names of the hall, and the goods seen
// in the shops. Everything is painted once, at the start, into one canvas atlas with system fonts, and drawn in one draw;
// lit from within at night. Where the panels hang comes from the models themselves (signPanels in buildings.js).
//
// Adding a sign: a painter in ART (ctx, w, h) => void drawing into a box of w x h pixels, PX[id] pixels per metre.
import { BufferAttribute, BufferGeometry, CanvasTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshToonMaterial, SRGBColorSpace, Sphere, Vector3 } from 'three';
import { ARENA_ELEMENTS } from '../../assets/town-hall.js';
import { rng } from '../../modeler/math.js';
import { applyLighting } from '../../render/lighting.js';
import { RENDER_ORDER } from '../../render/order.js';
import { lampLight } from '../../world/settleLayer.js';
import { createSmoke } from '../../world/smoke.js';
import { GUIDES } from '../data/places.js';
import { signPanels, steamOf } from './buildings.js';

const SANS = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","Noto Sans SC","Source Han Sans SC","WenQuanYi Zen Hei",sans-serif';
const BRUSH = '"Kaiti SC","STKaiti","KaiTi","BiauKai","Noto Serif CJK SC","Songti SC",SANS'.replace('SANS', SANS);
export const ATLAS = 2048;

// ------------------------------------------------------------------ painting tools

const box = (c, color, x, y, w, h, r = 0) => { c.fillStyle = color; c.beginPath(); if (r && c.roundRect) c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); else c.rect(x, y, w, h); c.fill(); };
const disc = (c, color, x, y, rx, ry = rx) => { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill(); };
const fade = (c, a, b, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, 0, w, h); };

/** One line of text centred in a box, as large as fits; heavy: extra weight as a share of the size, the same whatever the font. */
function word(c, text, x, y, w, h, { color = '#fffdf2', font = SANS, heavy = 0.05, align = 'center', shadow = null, outline = null, gap = 0 } = {}) {
  let size = h;
  const set = () => { c.font = `900 ${size}px ${font}`; if ('letterSpacing' in c) c.letterSpacing = `${size * gap}px`; };
  set();
  const wide = c.measureText(text).width + size * heavy;
  if (wide > w) { size *= w / wide; set(); }
  c.textAlign = align; c.textBaseline = 'middle'; c.lineJoin = 'round';
  const px = (align === 'left' ? x : align === 'right' ? x + w : x + w / 2) + (align === 'center' ? size * gap * 0.5 : 0), py = y + h / 2 + size * 0.03;
  const draw = (col, dx, dy, extra) => { c.fillStyle = c.strokeStyle = col; c.lineWidth = size * (heavy + extra); if (c.lineWidth > 0.2) c.strokeText(text, px + dx, py + dy); c.fillText(text, px + dx, py + dy); };
  if (outline) draw(outline, 0, 0, 0.14);
  if (shadow) draw(shadow, size * 0.045, size * 0.055, 0);
  draw(color, 0, 0, 0);
  if ('letterSpacing' in c) c.letterSpacing = '0px';
  return size;
}
/** The characters of a text one below the other. */
function column(c, text, x, y, w, h, o = {}) {
  const n = [...text].length, s = h / n;
  [...text].forEach((ch, i) => word(c, ch, x, y + i * s, w, s * 0.92, o));
}
const lines = (c, list, x, y, w, step, o = {}) => list.forEach((t, i) => word(c, t, x, y + i * step, w, step * 0.72, { heavy: 0.02, align: 'left', ...o }));

/** Light board with a frame: the ground of most shop signs. */
function board(c, w, h, a, b, { frame = null, edge = 0.05 } = {}) {
  fade(c, a, b, w, h);
  if (frame) { const e = h * edge; c.strokeStyle = frame; c.lineWidth = e; c.strokeRect(e, e, w - 2 * e, h - 2 * e); }
}

/** Name in the middle, two small texts at the sides. */
const shop = (a, b, name, left, right, { ink = '#fffdf2', side = ink, shadow = null, frame = null, share = 0.5, font = SANS, extra = null } = {}) => (c, w, h) => {
  board(c, w, h, a, b, { frame });
  const m = w * share, x = (w - m) / 2;
  word(c, name, x, h * 0.13, m, h * 0.76, { color: ink, shadow, font, gap: 0.08 });
  left?.forEach((t, i) => word(c, t, w * 0.035, h * (0.2 + i * 0.33), x - w * 0.07, h * 0.27, { color: side, heavy: 0.02 }));
  right?.forEach((t, i) => word(c, t, x + m + w * 0.035, h * (0.2 + i * 0.33), x - w * 0.07, h * 0.27, { color: side, heavy: 0.02 }));
  extra?.(c, w, h);
};
const blade = (a, b, text, { ink = '#fffdf2', top = null } = {}) => (c, w, h) => { fade(c, a, b, w, h); c.strokeStyle = ink; c.lineWidth = w * 0.045; c.strokeRect(w * 0.07, w * 0.07, w * 0.86, h - w * 0.14); const y = top ? h * 0.26 : h * 0.07; top?.(c, w, h); column(c, text, w * 0.14, y, w * 0.72, h * 0.93 - y, { color: ink }); };

const GOODS = ['#e2583c', '#f2b63f', '#4fae8c', '#4a92c4', '#f3efe0', '#c98ab0', '#8ab84f', '#ef8f4a'];
/** Shelves full of things: thing(c, x, y, w, h, i) paints one that stands on y + h. */
function shelves(c, x, y, w, h, rows, n, thing, { plank = '#b98455', back = 'rgba(90,60,30,.16)' } = {}) {
  box(c, back, x, y, w, h);
  const step = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < n; i++) thing(c, x + (i + 0.08) * (w / n), y + r * step + step * 0.12, (w / n) * 0.84, step * 0.76, r * n + i);
    box(c, plank, x, y + (r + 1) * step - step * 0.12, w, step * 0.12); box(c, 'rgba(60,35,15,.25)', x, y + (r + 1) * step, w, step * 0.07);
  }
}
const bottles = (r) => (c, x, y, w, h, i) => { const col = GOODS[(i * 5 + (i >> 2)) % 8], k = r.range(0.72, 1); box(c, col, x + w * 0.12, y + h * (1 - k * 0.78), w * 0.76, h * k * 0.78, w * 0.2); box(c, col, x + w * 0.32, y + h * (1 - k), w * 0.36, h * 0.3, w * 0.1); box(c, 'rgba(255,255,255,.75)', x + w * 0.2, y + h * 0.58, w * 0.6, h * 0.2); };
const packs = (r) => (c, x, y, w, h, i) => { const k = r.range(0.6, 0.98); box(c, GOODS[(i * 3 + (i >> 3)) % 8], x, y + h * (1 - k), w, h * k, w * 0.08); box(c, 'rgba(255,255,255,.7)', x + w * 0.16, y + h * (1 - k * 0.72), w * 0.68, h * k * 0.26, w * 0.08); };
const cartons = (r) => (c, x, y, w, h, i) => { const k = r.range(0.55, 0.98), q = r.range(0.75, 1); box(c, i % 7 === 3 ? '#5fb3a6' : i % 11 === 5 ? '#ee9a80' : ['#d6a468', '#e0b47c', '#c89459'][i % 3], x, y + h * (1 - k), w * q, h * k); box(c, 'rgba(255,240,205,.85)', x + w * q * 0.43, y + h * (1 - k), w * q * 0.14, h * k); box(c, '#fffdf4', x + w * q * 0.6, y + h * (1 - k * 0.5), w * q * 0.32, h * k * 0.3); };
/** Lamp light from above and dusk in the corners: turns flat paint into a room. */
function room(c, w, h, k = 0.34) {
  const g = c.createRadialGradient(w / 2, h * 0.32, h * 0.2, w / 2, h * 0.4, w * 0.62);
  g.addColorStop(0, 'rgba(255,240,200,.18)'); g.addColorStop(0.55, 'rgba(120,70,30,0)'); g.addColorStop(1, `rgba(70,40,25,${k})`);
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  const s = c.createLinearGradient(0, 0, 0, h * 0.2); s.addColorStop(0, `rgba(50,30,20,${k})`); s.addColorStop(1, 'rgba(50,30,20,0)'); c.fillStyle = s; c.fillRect(0, 0, w, h * 0.2);
}
const lampRow = (c, w, h, n, y = 0.13) => { for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n) * w; box(c, '#fffbe6', x - w * 0.05, h * y, w * 0.1, h * 0.03, h); disc(c, 'rgba(255,248,214,.25)', x, h * (y + 0.02), w * 0.09, h * 0.09); } };
const leaf = (c, x, y, s, col = '#5c9a45') => { for (let i = 0; i < 7; i++) { c.save(); c.translate(x, y); c.rotate(-1.4 + i * 0.47); disc(c, i % 2 ? col : '#7fb450', 0, -s * 0.55, s * 0.17, s * 0.5); c.restore(); } box(c, '#c9704a', x - s * 0.28, y, s * 0.56, s * 0.5, s * 0.08); };

// ------------------------------------------------------------------ the signs

const paper = (c, w, h, col = '#fffaf0') => { box(c, col, 0, 0, w, h, w * 0.03); c.strokeStyle = 'rgba(120,90,60,.35)'; c.lineWidth = Math.max(1, w * 0.012); c.strokeRect(w * 0.02, w * 0.02, w * 0.96, h - w * 0.04); };
const couplet = (text) => (c, w, h) => { fade(c, '#d8402c', '#c23223', w, h); column(c, text, w * 0.1, h * 0.04, w * 0.8, h * 0.92, { color: '#2a1a14', font: BRUSH, heavy: 0.03 }); };
const plaque = (text, ink = '#f6d27a') => (c, w, h) => { fade(c, '#4a3027', '#38231c', w, h); c.strokeStyle = '#a9743c'; c.lineWidth = h * 0.05; c.strokeRect(h * 0.07, h * 0.07, w - h * 0.14, h * 0.86); word(c, text, w * 0.08, h * 0.12, w * 0.84, h * 0.76, { color: ink, font: BRUSH, gap: 0.1 }); };
const ear = (c, x, y, s, col) => { c.strokeStyle = col; c.lineWidth = s * 0.07; c.beginPath(); c.moveTo(x, y + s); c.lineTo(x, y - s * 0.2); c.stroke(); for (let i = 0; i < 7; i++) { c.save(); c.translate(x, y + s * 0.35 - (i >> 1) * s * 0.33); c.rotate(i === 6 ? 0 : i % 2 ? 0.65 : -0.65); disc(c, col, 0, -s * 0.24, s * 0.12, s * 0.26); c.restore(); } };

export const ART = {
  'sign-station': shop('#2ba79d', '#1f8a82', '云脚快递驿站', ['寄件 · 取件'], ['件件有着落'], { share: 0.56, extra(c, w, h) { for (const x of [0.105, 0.895]) { box(c, '#f2c05e', w * x - h * 0.2, h * 0.52, h * 0.4, h * 0.34, h * 0.03); box(c, '#fff3cf', w * x - h * 0.035, h * 0.52, h * 0.07, h * 0.34); } } }),
  'sign-breakfast': shop('#dd4f36', '#c23b27', '老街早餐', ['包子 · 油条', '豆浆 · 米粉'], ['五点半开门', '卖完就收摊'], { ink: '#fff0b8', side: '#fffaf0', shadow: '#8f2417', share: 0.48 }),
  'sign-milktea': shop('#47b18c', '#2f9471', '山泉奶茶', null, null, { share: 0.6, frame: '#eafaf0', extra(c, w, h) { disc(c, '#f7fff9', w * 0.1, h * 0.5, h * 0.3); word(c, '泉', w * 0.1 - h * 0.2, h * 0.3, h * 0.4, h * 0.4, { color: '#2f9471' }); } }),
  'sign-inn': shop('#8f4d31', '#743b26', '听溪民宿', ['看溪 · 看山', '热水管够'], ['一楼有茶', '猫不外借'], { ink: '#ffe7a8', side: '#fbeed6', share: 0.42, font: BRUSH }),
  'sign-repair': shop('#3580b8', '#266394', '老倪修理', ['收音机 · 风扇', '补胎 · 配钥匙'], ['能修就不换', '不能修也说实话'], { share: 0.42, shadow: '#174a74', ink: '#fff6cf', side: '#eef7fb' }),
  'sign-store': shop('#23684f', '#184c39', '子午便利', ['日用 · 零食 · 热饮'], ['半夜请敲窗'], { ink: '#fbf4e2', share: 0.4, extra(c, w, h) { box(c, '#fbf4e2', 0, h * 0.93, w, h * 0.07); box(c, '#fbf4e2', 0, 0, w, h * 0.035); } }),
  'sign-barber': shop('#3a7fb8', '#2a6496', '托尼理发', ['剪 · 吹 · 烫'], ['就修一点点'], { share: 0.5, ink: '#fffdf2', shadow: '#1c4a73' }),
  'blade-parcel': blade('#2ba79d', '#1f8a82', '快递驿站'),
  'blade-breakfast': blade('#dd4f36', '#c23b27', '早餐包子', { ink: '#fff0b8' }),
  'blade-inn': blade('#8f4d31', '#743b26', '民宿有房', { ink: '#ffe7a8' }),
  'blade-store': blade('#23684f', '#184c39', '子午便利', { ink: '#fbf4e2' }),
  'plaque-tea': plaque('云脚茶馆'),
  'plaque-temple': plaque('半山观'),
  'plaque-rest': plaque('歇脚亭'),
  'flag-tea': (c, w, h) => { fade(c, '#f7e3ad', '#efcf86', w, h); c.strokeStyle = '#a8452f'; c.lineWidth = w * 0.05; c.strokeRect(w * 0.06, w * 0.06, w * 0.88, h - w * 0.12); word(c, '茶', w * 0.12, h * 0.2, w * 0.76, h * 0.6, { color: '#8f3526', font: BRUSH }); },
  'couplet-l': couplet('出门见山见水'), 'couplet-r': couplet('回家有饭有茶'),
  'couplet-tl': couplet('慢慢上山不急'), 'couplet-tr': couplet('好好走路有光'),
  'hall-big': (c, w, h) => { fade(c, '#374a52', '#28363d', w, h); c.strokeStyle = '#f2b63f'; c.lineWidth = h * 0.035; c.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h * 0.88); word(c, '满仓馆', w * 0.2, h * 0.1, w * 0.6, h * 0.8, { color: '#ffd873', shadow: '#1b262b', gap: 0.06 }); ear(c, w * 0.11, h * 0.5, h * 0.27, '#f2b63f'); ear(c, w * 0.89, h * 0.5, h * 0.27, '#f2b63f'); },
  'hall-gate': (c, w, h) => { fade(c, '#374a52', '#28363d', w, h); word(c, '满仓馆', w * 0.22, h * 0.08, w * 0.56, h * 0.84, { color: '#ffd873', gap: 0.06 }); ear(c, w * 0.11, h * 0.48, h * 0.27, '#f2b63f'); ear(c, w * 0.89, h * 0.48, h * 0.27, '#f2b63f'); },
  'motto-l': couplet('先把肚子填饱'), 'motto-r': couplet('再把道理讲清'),
  silo: (c, w, h) => { // painted straight on the wall: no ground, a little worn
    column(c, '满仓', w * 0.04, h * 0.0, w * 0.92, h * 0.86, { color: '#c4532f', heavy: 0.035 });
    ear(c, w * 0.5, h * 0.905, h * 0.052, '#dc9a2c'); for (const s of [-1, 1]) box(c, '#dc9a2c', w * (0.5 + s * 0.28) - w * 0.15, h * 0.915, w * 0.3, h * 0.012, 9);
    const r = rng('silo'); c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 90; i++) { c.globalAlpha = r.range(0.15, 0.6); disc(c, '#000', r() * w, r() * h, r.range(1, 5), r.range(1, 3)); } c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  },
  locker: (c, w, h) => { fade(c, '#38a89e', '#2a8f87', w, h); box(c, '#fff3cf', 0, 0, w, h * 0.12); word(c, '自助取件柜', w * 0.1, h * 0.015, w * 0.8, h * 0.09, { color: '#23706a' }); const col = [0.02, 0.27, 0.52, 0.77]; col.forEach((x, i) => { let y = 0.14; const r = rng(`locker${i}`); while (y < 0.96) { const q = Math.min(r.pick([0.1, 0.14, 0.2]), 0.98 - y); if (q < 0.05) break; if (i === 1 && y > 0.3 && y < 0.5) { box(c, '#23434a', w * x, h * y, w * 0.21, h * q); box(c, '#a8e0e2', w * (x + 0.02), h * (y + 0.015), w * 0.17, h * (q - 0.04)); } else { box(c, r() < 0.2 ? '#f2c05e' : '#eef6f1', w * x, h * y, w * 0.21, h * q - h * 0.012, 3); box(c, '#2a8f87', w * (x + 0.165), h * (y + q * 0.4), w * 0.02, h * q * 0.2); } y += q; } }); },
  'in-parcel': (c, w, h) => { const r = rng('parcel'); fade(c, '#f3dfb8', '#e4c890', w, h); shelves(c, w * 0.02, h * 0.14, w * 0.66, h * 0.8, 4, 10, cartons(r), { plank: '#5fa9a0' }); shelves(c, w * 0.71, h * 0.42, w * 0.27, h * 0.52, 2, 4, cartons(r), { plank: '#5fa9a0' }); paper(c, 0, 0); box(c, '#fffaf0', w * 0.73, h * 0.16, w * 0.23, h * 0.2, 4); word(c, '今日到件', w * 0.745, h * 0.17, w * 0.2, h * 0.075, { color: '#23706a', heavy: 0.03 }); lines(c, ['A 山上   B 溪边', 'C 茶山   D 竹林'], w * 0.745, h * 0.25, w * 0.2, h * 0.055, { color: '#6d5a44' }); lampRow(c, w, h, 3, 0.06); room(c, w, h); },
  'in-breakfast': (c, w, h) => { const r = rng('breakfast'); fade(c, '#fff6e2', '#f3ddb6', w, h); for (let y = 0; y < 6; y++) for (let x = 0; x < 22; x++) box(c, (x + y) % 2 ? '#fdf3dd' : '#f7e6c8', (x * w) / 22, h * (0.14 + y * 0.075), w / 22 - 1, h * 0.07); box(c, '#b8432f', w * 0.05, h * 0.16, w * 0.4, h * 0.3, 5); word(c, '今日早点', w * 0.07, h * 0.17, w * 0.36, h * 0.08, { color: '#ffe7a8', heavy: 0.03 }); lines(c, ['鲜肉包   二元', '豆沙包   一元半', '咸豆浆   三元'], w * 0.08, h * 0.265, w * 0.34, h * 0.062, { color: '#fffaf0' }); for (let i = 0; i < 6; i++) { box(c, '#8d9a9c', w * (0.5 + i * 0.05), h * 0.18, w * 0.006, h * 0.16); disc(c, i % 2 ? '#c9d2d2' : '#a9743c', w * (0.503 + i * 0.05), h * 0.37, w * 0.016, h * 0.035); } for (let i = 0; i < 3; i++) { const x = w * (0.55 + i * 0.14); for (let j = 0; j < 4 - (i % 2); j++) { box(c, j % 2 ? '#e4bd80' : '#d6a868', x, h * (0.82 - j * 0.09), w * 0.12, h * 0.085, 6); box(c, '#b98a4c', x, h * (0.885 - j * 0.09), w * 0.12, h * 0.014); } } box(c, '#dfe5e3', w * 0.02, h * 0.7, w * 0.47, h * 0.3); box(c, '#f4f7f5', w * 0.02, h * 0.68, w * 0.47, h * 0.05); disc(c, '#4c5356', w * 0.16, h * 0.68, w * 0.09, h * 0.05); disc(c, '#f0b24a', w * 0.16, h * 0.67, w * 0.07, h * 0.03); lampRow(c, w, h, 3, 0.05); void r; room(c, w, h); },
  'in-milktea': (c, w, h) => { const r = rng('milktea'); fade(c, '#d9f2e4', '#b9dfcb', w, h); for (let i = 0; i < 4; i++) { const x = w * (0.03 + i * 0.24); box(c, ['#fff8e6', '#fdeedd', '#eaf8ee', '#fff4d2'][i], x, h * 0.1, w * 0.22, h * 0.36, 6); disc(c, ['#e9b98a', '#b7d98b', '#f3a7b8', '#f2b63f'][i], x + w * 0.05, h * 0.3, w * 0.03, h * 0.1); word(c, ['桂花乌龙', '山泉绿茶', '桃子冰茶', '柚子蜜茶'][i], x + w * 0.085, h * 0.15, w * 0.125, h * 0.1, { color: '#2f7a5c', heavy: 0.02 }); word(c, ['九元', '七元', '十元', '九元'][i], x + w * 0.1, h * 0.3, w * 0.08, h * 0.09, { color: '#d95f45', heavy: 0.03 }); } shelves(c, w * 0.04, h * 0.52, w * 0.92, h * 0.4, 2, 16, bottles(r), { plank: '#f7fff9', back: 'rgba(40,120,90,.15)' }); lampRow(c, w, h, 3, 0.03); room(c, w, h, 0.25); },
  'in-inn': (c, w, h) => { fade(c, '#f6e2b6', '#dcb882', w, h); box(c, '#a9643f', 0, h * 0.86, w, h * 0.14); box(c, '#7fa4a0', w * 0.27, h * 0.16, w * 0.46, h * 0.28, 4); disc(c, '#5f8d6d', w * 0.4, h * 0.44, w * 0.12, h * 0.17); disc(c, '#6f9f7a', w * 0.6, h * 0.44, w * 0.14, h * 0.12); box(c, '#f6e2b6', w * 0.25, h * 0.44, w * 0.5, h * 0.2); box(c, '#8a4a2f', w * 0.2, h * 0.6, w * 0.6, h * 0.28, 5); box(c, '#d69a5c', w * 0.17, h * 0.57, w * 0.66, h * 0.05, 3); leaf(c, w * 0.1, h * 0.72, h * 0.22); leaf(c, w * 0.9, h * 0.72, h * 0.22); for (let i = 0; i < 8; i++) box(c, '#f2c05e', w * (0.33 + i * 0.045), h * 0.48, w * 0.014, h * 0.05); disc(c, '#fff3c4', w * 0.5, h * 0.1, w * 0.08, h * 0.05); room(c, w, h); },
  'in-repair': (c, w, h) => { const r = rng('repair'); fade(c, '#efdcb4', '#d9bd88', w, h); box(c, '#c79a62', w * 0.03, h * 0.12, w * 0.42, h * 0.42, 4); for (let i = 0; i < 26; i++) { const x = w * (0.055 + (i % 9) * 0.044), y = h * (0.16 + Math.floor(i / 9) * 0.13), col = ['#7d8a8e', '#e2583c', '#3580b8', '#5b4a3c'][i % 4]; box(c, col, x, y, w * 0.01, h * 0.09, 2); box(c, col, x - w * 0.007, y, w * 0.024, h * 0.03, 2); } shelves(c, w * 0.5, h * 0.12, w * 0.47, h * 0.56, 3, 6, (q, x, y, a, b, i) => { const k = r.range(0.6, 0.95); box(q, ['#e2583c', '#8a6a4a', '#5fa9a0', '#e9dcc0', '#3f4a52', '#f2b63f'][i % 6], x, y + b * (1 - k), a, b * k, 4); if (i % 3 === 1) { box(q, '#2f4a50', x + a * 0.1, y + b * (1 - k * 0.85), a * 0.62, b * k * 0.62, 3); box(q, '#a9d4d0', x + a * 0.15, y + b * (1 - k * 0.78), a * 0.3, b * k * 0.3); } else { disc(q, '#3b3230', x + a * 0.3, y + b * (1 - k * 0.45), b * k * 0.26); disc(q, '#d9c9a4', x + a * 0.3, y + b * (1 - k * 0.45), b * k * 0.12); box(q, '#fff3cf', x + a * 0.58, y + b * (1 - k * 0.8), a * 0.3, b * k * 0.22); } }); box(c, '#a8683f', 0, h * 0.74, w, h * 0.26); box(c, '#cf935a', 0, h * 0.72, w, h * 0.05); for (let i = 0; i < 4; i++) { disc(c, '#34363b', w * (0.12 + i * 0.1), h * 0.88, h * 0.1); disc(c, '#c9d0cf', w * (0.12 + i * 0.1), h * 0.88, h * 0.045); } lampRow(c, w, h, 2, 0.05); room(c, w, h); },
  'in-store': (c, w, h) => { const r = rng('store'); fade(c, '#fffbea', '#f3ecd2', w, h); for (let i = 0; i < 4; i++) { const x = w * (0.015 + i * 0.075); box(c, '#dff0f3', x, h * 0.14, w * 0.07, h * 0.72, 3); shelves(c, x + w * 0.004, h * 0.18, w * 0.062, h * 0.66, 4, 4, bottles(r), { plank: '#ffffff', back: 'rgba(80,150,180,.25)' }); } shelves(c, w * 0.33, h * 0.24, w * 0.1, h * 0.6, 4, 4, packs(r), { plank: '#e6e0cc' }); shelves(c, w * 0.57, h * 0.24, w * 0.24, h * 0.6, 4, 10, packs(r), { plank: '#e6e0cc' }); shelves(c, w * 0.83, h * 0.16, w * 0.155, h * 0.34, 2, 9, bottles(r), { plank: '#e6e0cc' }); box(c, '#23684f', w * 0.83, h * 0.6, w * 0.16, h * 0.28, 4); box(c, '#fbf4e2', w * 0.825, h * 0.57, w * 0.17, h * 0.05, 3); box(c, '#eee7d2', 0, h * 0.88, w, h * 0.12); lampRow(c, w, h, 7, 0.05); room(c, w, h, 0.16); c.fillStyle = 'rgba(255,255,255,.2)'; for (const x of [0.09, 0.36, 0.63, 0.88]) { c.beginPath(); c.moveTo(w * x, h); c.lineTo(w * (x + 0.035), h); c.lineTo(w * (x + 0.085), 0); c.lineTo(w * (x + 0.05), 0); c.fill(); } for (const [x, a, b, t] of [[0.255, '#e2583c', '#fff3cf', '热包子'], [0.675, '#f2b63f', '#7a4a1c', '冰汽水']]) { box(c, a, w * x, h * 0.42, w * 0.055, h * 0.36, 4); column(c, t, w * (x + 0.008), h * 0.45, w * 0.039, h * 0.3, { color: b, heavy: 0.03 }); } box(c, '#23684f', 0, h * 0.94, w, h * 0.06); box(c, 'rgba(35,104,79,.9)', 0, 0, w, h * 0.03); },
  'in-barber': (c, w, h) => { fade(c, '#fdf6df', '#eee0b8', w, h); for (let i = 0; i < 3; i++) { const x = w * (0.06 + i * 0.31); box(c, '#3a7fb8', x, h * 0.14, w * 0.24, h * 0.5, 8); fade2(c, x + w * 0.012, h * 0.17, w * 0.216, h * 0.44, '#eaf6f8', '#a9d2dd'); box(c, 'rgba(255,255,255,.55)', x + w * 0.04, h * 0.2, w * 0.03, h * 0.36); box(c, '#c98d56', x - w * 0.01, h * 0.67, w * 0.26, h * 0.045, 3); for (let j = 0; j < 5; j++) box(c, GOODS[(i + j * 3) % 8], x + w * (0.02 + j * 0.042), h * 0.59, w * 0.024, h * 0.08, 3); box(c, '#b8432f', x + w * 0.05, h * 0.74, w * 0.14, h * 0.12, 8); box(c, '#cf5a42', x + w * 0.065, h * 0.6, w * 0.11, h * 0.18, 8); box(c, '#8d9a9c', x + w * 0.105, h * 0.86, w * 0.03, h * 0.14); } lampRow(c, w, h, 3, 0.06); room(c, w, h, 0.22); },
  'menu-breakfast': (c, w, h) => { paper(c, w, h, '#fff3cf'); word(c, '早点', w * 0.1, h * 0.04, w * 0.8, h * 0.16, { color: '#b8432f' }); lines(c, ['鲜肉包 二元', '烧卖 两元半', '油条 一元半', '米粉 六元', '豆浆 甜咸都有'], w * 0.1, h * 0.25, w * 0.8, h * 0.135, { color: '#5a3a28' }); },
  'menu-milktea': (c, w, h) => { box(c, '#2f7a5c', 0, 0, w, h, w * 0.05); word(c, '今日推荐', w * 0.1, h * 0.05, w * 0.8, h * 0.15, { color: '#eafaf0' }); disc(c, '#f3c08e', w * 0.5, h * 0.46, w * 0.2, h * 0.17); box(c, '#fffdf2', w * 0.28, h * 0.27, w * 0.44, h * 0.05, 3); word(c, '桂花乌龙', w * 0.1, h * 0.68, w * 0.8, h * 0.13, { color: '#ffe7a8' }); word(c, '妖怪半糖', w * 0.1, h * 0.83, w * 0.8, h * 0.1, { color: '#eafaf0', heavy: 0.02 }); },
  'notice-inn': (c, w, h) => { paper(c, w, h); word(c, '今晚安静', w * 0.1, h * 0.1, w * 0.8, h * 0.24, { color: '#8a4a2f' }); word(c, '已处理', w * 0.18, h * 0.38, w * 0.64, h * 0.24, { color: '#d95f45' }); word(c, '安心睡觉 罗婶', w * 0.1, h * 0.72, w * 0.8, h * 0.13, { color: '#7a6248', heavy: 0.02 }); },
  'notice-repair': (c, w, h) => { paper(c, w, h, '#fff3cf'); word(c, '价目', w * 0.1, h * 0.05, w * 0.8, h * 0.18, { color: '#266394' }); lines(c, ['收音机 看病情', '风扇 十元起', '补胎 十元', '聊天 免费'], w * 0.1, h * 0.29, w * 0.8, h * 0.16, { color: '#4a4038' }); },
  'poster-barber': (c, w, h) => { fade(c, '#f7c9b4', '#ef9a86', w, h); disc(c, '#ffe9d2', w * 0.5, h * 0.42, w * 0.2, h * 0.16); disc(c, '#5a3a30', w * 0.5, h * 0.29, w * 0.27, h * 0.13); disc(c, '#5a3a30', w * 0.33, h * 0.36, w * 0.09, h * 0.11); word(c, '新发型', w * 0.1, h * 0.68, w * 0.8, h * 0.18, { color: '#fffdf2', shadow: '#b8432f' }); },
  'notice-granny': (c, w, h) => { box(c, '#d6a868', 0, 0, w, h, 4); word(c, '自家腌菜', w * 0.08, h * 0.1, w * 0.84, h * 0.42, { color: '#5a3222', font: BRUSH }); word(c, '尝一尝不要钱', w * 0.1, h * 0.6, w * 0.8, h * 0.24, { color: '#7a4a30', heavy: 0.02 }); },
  'note-pole': (c, w, h) => { paper(c, w, h); word(c, '寻伞', w * 0.12, h * 0.07, w * 0.76, h * 0.26, { color: '#c23b27' }); c.strokeStyle = '#3580b8'; c.lineWidth = w * 0.03; disc(c, '#e2583c', w * 0.5, h * 0.52, w * 0.24, h * 0.09); box(c, '#5a3a28', w * 0.485, h * 0.5, w * 0.03, h * 0.17); word(c, '黄的 有个小缺口', w * 0.1, h * 0.76, w * 0.8, h * 0.12, { color: '#5a4a3a', heavy: 0.02 }); },
  'note-repeller': (c, w, h) => { paper(c, w, h, '#fff3cf'); word(c, '请勿触摸', w * 0.1, h * 0.12, w * 0.8, h * 0.38, { color: '#c23b27' }); word(c, '夜里会响 莫怕', w * 0.1, h * 0.62, w * 0.8, h * 0.22, { color: '#5a4a3a', heavy: 0.02 }); },
  'bus-name': (c, w, h) => { box(c, '#2f8f7f', 0, 0, w, h); word(c, '云脚镇口', w * 0.3, h * 0.08, w * 0.4, h * 0.82, { gap: 0.15 }); },
  'bus-flag': (c, w, h) => { fade(c, '#fffaf0', '#f3ead2', w, h); box(c, '#2f8f7f', 0, 0, w, h * 0.36); word(c, '公交', w * 0.1, h * 0.04, w * 0.8, h * 0.28); word(c, '云脚', w * 0.1, h * 0.42, w * 0.8, h * 0.26, { color: '#2f7a5c' }); word(c, '慢车', w * 0.2, h * 0.74, w * 0.6, h * 0.16, { color: '#d95f45', heavy: 0.02 }); },
  'bus-table': (c, w, h) => { box(c, '#fffdf4', 0, 0, w, h, 6); box(c, '#2f8f7f', 0, 0, w, h * 0.17, 6); word(c, '一天四班', w * 0.1, h * 0.025, w * 0.8, h * 0.12); lines(c, ['七点半 山雾散了', '十点一刻 人齐就走', '两点四十 司机睡醒', '五点整 末班车'], w * 0.08, h * 0.22, w * 0.84, h * 0.115, { color: '#4a4038' }); c.strokeStyle = '#e2583c'; c.lineWidth = w * 0.02; c.beginPath(); c.moveTo(w * 0.1, h * 0.86); c.lineTo(w * 0.9, h * 0.86); c.stroke(); for (let i = 0; i < 5; i++) { disc(c, i === 2 ? '#e2583c' : '#fffdf4', w * (0.1 + i * 0.2), h * 0.86, w * 0.032); c.strokeStyle = '#e2583c'; c.lineWidth = w * 0.012; c.stroke(); } word(c, '等不到就喝口茶', w * 0.1, h * 0.74, w * 0.8, h * 0.07, { color: '#8a7a64', heavy: 0.02 }); },
  'bus-poster': (c, w, h) => { fade(c, '#9fdce8', '#fbe6b0', w, h); disc(c, '#fff6d6', w * 0.74, h * 0.2, w * 0.1); c.fillStyle = '#6fae7f'; c.beginPath(); c.moveTo(0, h * 0.62); c.quadraticCurveTo(w * 0.3, h * 0.3, w * 0.55, h * 0.56); c.quadraticCurveTo(w * 0.8, h * 0.4, w, h * 0.58); c.lineTo(w, h); c.lineTo(0, h); c.fill(); for (let i = 0; i < 5; i++) { c.strokeStyle = i % 2 ? '#8cc04c' : '#5c9a45'; c.lineWidth = h * 0.035; c.beginPath(); c.moveTo(0, h * (0.68 + i * 0.06)); c.quadraticCurveTo(w * 0.5, h * (0.6 + i * 0.07), w, h * (0.7 + i * 0.055)); c.stroke(); } word(c, '云脚新茶', w * 0.08, h * 0.05, w * 0.5, h * 0.13, { color: '#2f7a5c' }); word(c, '山野归妖 路归大家', w * 0.06, h * 0.87, w * 0.88, h * 0.08, { color: '#fffdf2', outline: '#2f6a45', heavy: 0.02 }); },
  pool: (c, w, h) => { // lamp light on the five-coloured floor: its own colours once more, warm, fading outwards
    box(c, '#000000', 0, 0, w, h);
    ARENA_ELEMENTS.forEach(([, color], i) => { const a = ((i - 0.5) / 5) * Math.PI * 2 - Math.PI / 2; c.fillStyle = color; c.beginPath(); c.moveTo(w / 2, h / 2); c.arc(w / 2, h / 2, w * 0.49, a, a + (Math.PI * 2) / 5); c.fill(); });
    c.globalCompositeOperation = 'multiply'; const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.49); g.addColorStop(0, '#b4915f'); g.addColorStop(0.75, '#8a6c45'); g.addColorStop(1, '#4a3a26'); box(c, g, 0, 0, w, h); c.globalCompositeOperation = 'source-over';
  },
  vending: (c, w, h) => { const r = rng('vending'); fade(c, '#eaf6f8', '#cfe6ee', w, h); shelves(c, w * 0.05, h * 0.03, w * 0.9, h * 0.62, 4, 5, bottles(r), { plank: '#ffffff', back: 'rgba(60,140,170,.25)' }); box(c, '#23684f', 0, h * 0.66, w, h * 0.34); word(c, '冰镇汽水', w * 0.08, h * 0.68, w * 0.56, h * 0.09, { color: '#fbf4e2' }); box(c, '#12382c', w * 0.12, h * 0.82, w * 0.76, h * 0.11, 4); box(c, '#f2c05e', w * 0.76, h * 0.69, w * 0.12, h * 0.07, 3); },
  mural: (c, w, h) => { // painted on the side wall of the inn: the valley at sunrise, terraces, a small walker with an umbrella
    const hill = (col, pts) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, h); c.lineTo(0, h * pts[0]); for (let i = 1; i < pts.length; i++) { const x0 = ((i - 1) / (pts.length - 1)) * w, x1 = (i / (pts.length - 1)) * w, m = (x0 + x1) / 2; c.bezierCurveTo(m, h * pts[i - 1], m, h * pts[i], x1, h * pts[i]); } c.lineTo(w, h); c.fill(); };
    c.save(); c.beginPath(); if (c.roundRect) c.roundRect(0, 0, w, h, w * 0.05); else c.rect(0, 0, w, h); c.clip();
    fade(c, '#8fd3e0', '#ffe8b8', w, h * 0.8); disc(c, '#fff6d6', w * 0.7, h * 0.24, w * 0.115); disc(c, '#ffdf94', w * 0.7, h * 0.24, w * 0.088);
    for (const [x, y, s] of [[0.2, 0.12, 0.11], [0.47, 0.07, 0.075], [0.86, 0.42, 0.08]]) for (let i = -2; i < 3; i++) disc(c, '#fffaf0', w * (x + i * s * 0.55), h * y - (2 - Math.abs(i)) * w * s * 0.14, w * s * 0.42, w * s * 0.2);
    hill('#a9d3c8', [0.42, 0.3, 0.44, 0.26, 0.4]); hill('#7fbfa6', [0.36, 0.52, 0.4, 0.5, 0.44, 0.54]); hill('#5fa777', [0.6, 0.5, 0.62, 0.52, 0.6]);
    for (let i = 0; i < 7; i++) { c.strokeStyle = i % 2 ? '#b9d965' : '#86bf58'; c.lineWidth = h * 0.034; c.beginPath(); const y = h * (0.66 + i * 0.052); c.moveTo(-5, y + h * 0.05); c.bezierCurveTo(w * 0.3, y - h * 0.06, w * 0.6, y + h * 0.09, w + 5, y - h * 0.02); c.stroke(); }
    c.strokeStyle = '#f7e6bd'; c.lineWidth = w * 0.035; c.beginPath(); c.moveTo(w * 0.36, h); c.bezierCurveTo(w * 0.5, h * 0.84, w * 0.16, h * 0.76, w * 0.36, h * 0.62); c.stroke();
    disc(c, '#e2583c', w * 0.36, h * 0.83, w * 0.085, h * 0.052); box(c, '#5fa777', w * 0.27, h * 0.832, w * 0.18, h * 0.06); for (let i = 0; i < 1; i++) { box(c, '#86bf58', w * 0.27, h * 0.86, w * 0.18, h * 0.03); } box(c, '#5a3a28', w * 0.356, h * 0.78, w * 0.009, h * 0.13); box(c, '#2f6fa6', w * 0.33, h * 0.872, w * 0.055, h * 0.075, w * 0.02); disc(c, '#ffe0c0', w * 0.358, h * 0.858, w * 0.024, w * 0.024); disc(c, '#f6b04a', w * 0.45, h * 0.925, w * 0.03, w * 0.022); disc(c, '#f6b04a', w * 0.476, h * 0.905, w * 0.017, w * 0.017);
    word(c, '慢慢走', w * 0.07, h * 0.24, w * 0.36, h * 0.12, { color: '#fffdf2', font: BRUSH, shadow: '#5b9d90' }); word(c, '到了就好', w * 0.07, h * 0.37, w * 0.4, h * 0.085, { color: '#fffdf2', font: BRUSH, shadow: '#5b9d90' });
    c.restore();
  },
  'mural-tea': (c, w, h) => { // painted advertisement on the wall that greets those who come down the valley
    c.save(); c.beginPath(); if (c.roundRect) c.roundRect(0, 0, w, h, w * 0.05); else c.rect(0, 0, w, h); c.clip();
    fade(c, '#5fb3a6', '#3f9484', w, h);
    for (let i = 0; i < 5; i++) { c.strokeStyle = i % 2 ? '#8cc97a' : '#6fb56c'; c.lineWidth = h * 0.05; c.beginPath(); c.moveTo(-5, h * (0.8 + i * 0.055)); c.bezierCurveTo(w * 0.3, h * (0.7 + i * 0.05), w * 0.65, h * (0.9 + i * 0.05), w + 5, h * (0.76 + i * 0.055)); c.stroke(); }
    disc(c, 'rgba(255,250,230,.16)', w * 0.5, h * 0.55, w * 0.36);
    c.strokeStyle = '#fff4d8'; c.lineWidth = w * 0.045; c.beginPath(); c.arc(w * 0.72, h * 0.57, w * 0.075, -1.3, 1.5); c.stroke();
    c.fillStyle = '#fff4d8'; c.beginPath(); c.moveTo(w * 0.26, h * 0.47); c.lineTo(w * 0.72, h * 0.47); c.bezierCurveTo(w * 0.72, h * 0.68, w * 0.62, h * 0.73, w * 0.49, h * 0.73); c.bezierCurveTo(w * 0.36, h * 0.73, w * 0.26, h * 0.68, w * 0.26, h * 0.47); c.fill();
    disc(c, '#e6d2a4', w * 0.49, h * 0.47, w * 0.23, h * 0.028); disc(c, '#d59a4a', w * 0.49, h * 0.474, w * 0.2, h * 0.02);
    for (const x of [0.4, 0.58]) { c.strokeStyle = '#3f6a5c'; c.lineWidth = w * 0.013; c.beginPath(); c.arc(w * x, h * 0.58, w * 0.028, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); disc(c, '#f3b19a', w * (x + (x < 0.5 ? -0.035 : 0.035)), h * 0.612, w * 0.022); } c.beginPath(); c.arc(w * 0.49, h * 0.595, w * 0.03, 0.2, Math.PI - 0.2); c.stroke();
    for (const [x, s] of [[0.4, 1], [0.5, 1.25], [0.6, 1]]) { c.strokeStyle = 'rgba(255,250,235,.75)'; c.lineWidth = w * 0.018; c.beginPath(); c.moveTo(w * x, h * 0.43); c.bezierCurveTo(w * (x - 0.04), h * (0.43 - 0.03 * s), w * (x + 0.04), h * (0.43 - 0.06 * s), w * x, h * (0.43 - 0.09 * s)); c.stroke(); }
    word(c, '喝口茶 再赶路', w * 0.08, h * 0.06, w * 0.84, h * 0.17, { color: '#fff8e2', font: BRUSH, shadow: '#2f7468' });
    word(c, '云脚茶馆 过了车站往里走', w * 0.12, h * 0.85, w * 0.76, h * 0.075, { color: '#fffdf2', heavy: 0.03, outline: '#2f7468' });
    c.restore();
  },
  van: (c, w, h) => { word(c, '云脚快递', 0, h * 0.02, w, h * 0.6, { color: '#1f8a82', gap: 0.05 }); word(c, '慢一点 稳一点', w * 0.12, h * 0.68, w * 0.76, h * 0.26, { color: '#e2583c', heavy: 0.02 }); },
};
/** Boards of the wild: way signs (brush strokes on the wood), the closed road, the machine in the bamboo. */
for (const { to } of GUIDES) for (const [text] of to) ART[text] = (c, w, h) => word(c, text, 0, 0, w, h, { color: '#5a3222', heavy: 0.045, gap: 0.04 });
ART['山洞午睡中'] = (c, w, h) => word(c, '山洞午睡中', 0, 0, w, h, { color: '#33302a', heavy: 0.08, gap: 0.06 });
ART['醒了再走，不急'] = (c, w, h) => word(c, '醒了再走，不急', 0, 0, w, h, { color: '#8f4a1c', heavy: 0.03, gap: 0.04 });
ART['竹风汽水'] = (c, w, h) => word(c, '竹风汽水', 0, 0, w, h, { color: '#1f7a72', heavy: 0.06, gap: 0.08 });
function fade2(c, x, y, w, h, a, b) { c.save(); c.translate(x, y); fade(c, a, b, w, h); c.restore(); }

/** Pixels per metre; boards you walk past get more than pictures behind glass. */
const PX = { pool: 12, silo: 62, mural: 52, 'mural-tea': 50, vending: 180, 'in-store': 100, 'in-parcel': 120, 'in-breakfast': 120, 'in-repair': 120, 'in-milktea': 135, 'in-barber': 110, 'in-inn': 120, locker: 130, 'hall-big': 125, 'hall-gate': 125, van: 160 };
const density = (id) => PX[id] ?? (id.startsWith('sign-') ? 112 : id.startsWith('blade-') ? 150 : id.startsWith('couplet') ? 130 : id.startsWith('motto') ? 100 : 260);

/** Places boxes [{ w, h }] on shelves of a square of `size`; sets x, y. false when they do not fit. */
export function pack(boxes, size, pad = 6) {
  let x = pad, y = pad, row = 0;
  for (const b of [...boxes].sort((a, q) => q.h - a.h)) {
    if (x + b.w + pad > size) { x = pad; y += row + pad; row = 0; }
    if (b.w + pad * 2 > size || y + b.h + pad > size) return false;
    b.x = x; b.y = y; x += b.w + pad; row = Math.max(row, b.h);
  }
  return true;
}

/** The pictures that a list of panels needs, one per id and shape: Map key -> { id, w, h, x, y } in pixels. */
export function layoutAtlas(panels, size = ATLAS) {
  for (let k = 1; k > 0.3; k *= 0.93) {
    const cells = new Map();
    for (const p of panels) { const key = cellKey(p); if (!cells.has(key)) { const d = density(p.id) * k; cells.set(key, { id: p.id, w: Math.max(8, Math.round(p.w * d)), h: Math.max(8, Math.round(p.h * d)) }); } }
    if (pack([...cells.values()], size)) return cells;
  }
  throw new Error('signs: the pictures do not fit into the atlas');
}
const cellKey = (p) => `${p.id}|${(p.w / p.h).toFixed(2)}`;

function paintAtlas(cells) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS;
  const c = canvas.getContext('2d');
  for (const { id, x, y, w, h } of cells.values()) {
    const paint = ART[id];
    c.save();
    // The edge pixels once more around the picture: no foreign colour bleeds in through the mip levels.
    c.beginPath(); c.rect(x - 3, y - 3, w + 6, h + 6); c.clip();
    c.translate(x, y);
    if (paint) paint(c, w, h); else word(c, id, 0, 0, w, h, { color: '#5a4a3a' });
    c.restore();
  }
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter;
  t.anisotropy = 8;
  t.flipY = false;
  return t;
}

/** Position, normal, uv and glow of all panels: { position, normal, uv, glow, index }. */
export function signGeometry(panels, cells) {
  const position = [], normal = [], uv = [], glow = [], index = [], v = new Vector3();
  // Goods in the shops first, then what hangs in front of them.
  for (const p of [...panels].sort((a, b) => b.id.startsWith('in-') - a.id.startsWith('in-'))) {
    const cell = cells.get(cellKey(p)), n = p.bend ? 14 : 1, base = position.length / 3;
    for (let i = 0; i <= n; i++) for (const t of [0, 1]) {
      const u = i / n, off = (u - 0.5) * p.w, a = p.bend ? off / p.bend : 0;
      v.set(p.bend ? Math.sin(a) * p.bend : off, (t - 0.5) * p.h, p.bend ? Math.cos(a) * p.bend : 0).applyQuaternion(p.q);
      position.push(v.x + p.x, v.y + p.y, v.z + p.z);
      v.set(Math.sin(a), 0, Math.cos(a)).applyQuaternion(p.q);
      normal.push(v.x, v.y, v.z);
      uv.push((cell.x + 0.5 + u * (cell.w - 1)) / ATLAS, (cell.y + 0.5 + (1 - t) * (cell.h - 1)) / ATLAS);
      glow.push(p.glow);
      if (i && t) { const k = base + i * 2; index.push(k - 2, k, k + 1, k - 2, k + 1, k - 1); }
    }
  }
  return { position, normal, uv, glow, index };
}

/** Map layer: map.layer((ctx) => createSigns(ctx)). Signs, and the steam of the town in a second small draw. */
export function createSigns({ map, mobile }) {
  if (typeof document === 'undefined') return { object: new Group(), update() {}, dispose() {} }; // packing models in Node
  const panels = signPanels(map), group = new Group(), night = { value: 0 }, trash = [];
  group.name = 'town:signs';
  group.matrixAutoUpdate = false;
  if (panels.length) {
    const cells = layoutAtlas(panels), g = signGeometry(panels, cells), geometry = new BufferGeometry(), texture = paintAtlas(cells);
    for (const [name, n] of [['position', 3], ['normal', 3], ['uv', 2], ['glow', 1]]) geometry.setAttribute(name === 'glow' ? 'aGlow' : name, new BufferAttribute(new Float32Array(g[name]), n));
    geometry.setIndex(g.index);
    geometry.boundingSphere = new Sphere(new Vector3(), Infinity);
    const material = new MeshToonMaterial({ map: texture, transparent: true, premultipliedAlpha: true, alphaTest: 0.04, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
    applyLighting(material, {
      key: 'town-signs', uniforms: { uOmNight: night },
      lit: { bands: 2, softness: 0.09, mid: 0.85, noise: 0, shadowTint: 0.15, rim: 0, detail: 'none' },
      vertex: [['#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;']],
      fragment: [['#include <common>', '#include <common>\nvarying float vGlow;\nuniform float uOmNight;'],
        ['#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vGlow > 1.5) { totalEmissiveRadiance = diffuseColor.rgb * uOmNight; diffuseColor.rgb = vec3(0.0); }\nelse { totalEmissiveRadiance += diffuseColor.rgb * vGlow * mix(0.5, 1.05, uOmNight); diffuseColor.rgb *= 1.0 - vGlow * mix(0.15, 0.6, uOmNight); }'],
        ['#include <premultiplied_alpha_fragment>', '#include <premultiplied_alpha_fragment>\nif (vGlow > 1.5) gl_FragColor.a = 0.0; // adds its light, covers nothing']],
    });
    material.name = 'town-signs';
    const mesh = new Mesh(geometry, material);
    mesh.name = 'town:signs';
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = RENDER_ORDER.sky + 1; // blended edges: over the sky, under wires, water and particles
    group.add(mesh);
    trash.push(geometry, material, texture);
  }
  const air = createSmoke(steamOf(map), [], { mobile });
  if (air) { group.add(air); trash.push(air.geometry, air.material); }
  return { name: 'signs', object: group, panels, update() { night.value = lampLight(); }, dispose() { for (const t of trash) t.dispose(); } };
}
