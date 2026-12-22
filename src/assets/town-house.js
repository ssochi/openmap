// Houses of the modern mountain town, one parametric model: tall narrow family houses with flat roofs and tiled fronts
// (style 'tile'), older ones with grey tiled roofs, white plaster and dark timber (style 'old'), and the small mountain
// temple. The front looks towards +Z, the ground is y = 0, the foot reaches 0.7 m below. The ground floor is a list of
// bays (shopBays): recesses whose back wall is painted by the sign layer (houseSigns), so every shop has goods in it.
import {
  BRASS, CLAY, CONCRETE, GLASS, GLAZE, LEAF, LEAVES, METAL, PAINT, PANE, RUBBER, SLATE, STEEL, STONE, STRAW, TAU, WALL, WOOD,
  belt, bricks, clamp, col, corner, cushion, define, drum, frame, lerp, mix, mul, panel, plan, rect, rich, run, shadeRows, skin, tiles, wall, walls, weathered, wrap,
} from './town-kit.js';
import { Vector3 } from 'three';
import { awning, balustrade, flowerBox, indoors, lantern, pane, pipe, potted, railing, reveal, ribbed, shrub, shutter, swanLamp, tileRun, tiledRoof, vent, vine, washing, window_ } from './town-parts.js';

export const HOUSE = {
  w: 8, d: 9, floors: 3, style: 'tile', // 'tile' | 'old'
  shop: 'none', // 'parcel' | 'breakfast' | 'milktea' | 'inn' | 'repair' | 'store' | 'barber' | 'tea' | 'granny' | 'none'
  sign: '', // text of the sign board (src/game/town/signs.js), '' = none
  wall: '#f6ead2', side: '#f3e9d8', accent: '#d9634a', second: '#f3d9c4', trim: '#fffaf0', // front, other walls, tiles (two tones), mouldings
  frame: '#f1ede0', board: '#c8452f', awning: '', awning2: '#fbf4e4', shutter: '#a9bfc4',
  bays: 'bw', // upper floors from left to right: w window, d wide window, b balcony, v vent block; mirrored on every other floor
  heater: 1, laundry: 1, garden: 1, tank: 1, cap: '', stairs: 0, mural: '', // on the roof; cap: colour of a glazed tile hat; stairs: outer flight on this side; mural: id of a picture painted on the wall of +X instead of windows
  timber: '#6d4a36', roofTiles: SLATE, gable: 'timber', gallery: 0, // style 'old'
};

/**
 * What gives the flat-roofed houses different heads and faces. crest: shape of the parapet over the front ('step', 'arch',
 * 'horns', 'eave' = a strip of tiles, 'low'); hut: roof of the stair house ('flat', 'gable', 'shed'); sash: window frames;
 * rail: steel rails on the balconies; shed: a steel roof over a part of the terrace; shutters: beside the windows.
 */
const FACES = {
  parcel: { crest: 'step', hut: 'shed', sash: '#fbf6e8', rail: 1 },
  breakfast: { crest: 'eave', hut: 'gable', sash: '#4f8a80', shutters: '#5f9c90' },
  milktea: { crest: 'arch', hut: 'flat', sash: '#fdf8ea', shutters: '#f6ecd2' },
  inn: { life: 2.1, crest: 'low', hut: 'flat', sash: '#7a4c38' },
  repair: { life: 1.85, crest: 'low', hut: 'flat', sash: '#f4f1e4', rail: 1, shed: 1 },
  store: { crest: 'horns', hut: 'gable', sash: '#3f8a66', rail: 1 },
  barber: { crest: 'arch', hut: 'shed', sash: '#fdf8ea', shutters: '#5b93c2' },
  none: { crest: 'step', hut: 'flat', sash: '#f6f1e2' },
};
const ROUND = 0.09, OVER = 0.13; // radius of the corners of a house; how far the upper floors stand out over the shop

/** Upper floors lean in a little, more to the sides than to the front: no house is quite a box. */
function leaning(p, G) {
  const tilt = p.mural ? 0 : 0.006 * Math.sin(p.w * 3.1 + p.d + p.floors * 2); // a painted wall stays upright
  return (v) => { const t = v.y - G; if (t > 0) { if (!p.mural || v.x < 0) v.x *= 1 - 0.011 * t; v.x += tilt * t; v.z *= 1 - 0.007 * t; } return v; };
}

/** Heights and bays that follow from the parameters: shared by the model and its signs. */
export function houseShape(params) {
  const p = { ...HOUSE, ...params }, old = p.style === 'old';
  const G = old ? 3 : 3.75, U = old ? 2.75 : 3.05, top = G + (p.floors - 1) * U;
  return { p, old, G, U, top, parapet: old ? 0 : 0.95, bays: shopBays(p), face: FACES[p.shop] ?? FACES.none, warp: old ? null : leaning(p, G), board: old ? null : { v0: 2.74, v1: 3.72, o: 0.24 } };
}

/** Ground floor openings: { x, w, v0, v1, kind, deep, pic }; pic names the painting on the back wall. */
function shopBays(p) {
  const e = p.w / 2, bay = (x, w, kind, o = {}) => ({ x, w, v0: 0, v1: 2.62, kind, deep: kind === 'open' ? 0.7 : kind === 'glass' && o.pic ? 0.55 : 0.16, ...o }); // behind a big shop window one looks into the shop
  switch (p.shop) {
    case 'parcel': return [bay(-1.75, 6.2, 'open', { pic: 'in-parcel' }), bay(3.35, 2.9, 'locker')];
    case 'breakfast': return [bay(-e + 1.15, 1.1, 'door'), bay(0.75, 5.4, 'open', { pic: 'in-breakfast' })];
    case 'milktea': return [bay(-e + 0.98, 0.95, 'door'), bay(0.68, 3.5, 'open', { v0: 1.02, pic: 'in-milktea' })];
    case 'inn': return [bay(-3.6, 2.2, 'glass', { v0: 0.75 }), bay(0, 2.5, 'glass', { pic: 'in-inn', door: 1 }), bay(3.6, 2.2, 'glass', { v0: 0.75 })];
    case 'repair': return [bay(-1.75, 5.3, 'open', { pic: 'in-repair' }), bay(3.1, 2.5, 'shutter')];
    case 'store': return [bay(0, 11.6, 'glass', { pic: 'in-store', door: 1 })];
    case 'barber': return [bay(-0.85, 4.8, 'glass', { v0: 0.42, pic: 'in-barber' }), bay(2.75, 1.15, 'door')];
    default: return p.style === 'old' ? [] : [bay(0, 1.7, 'door'), bay(-e + 1.5, 1.4, 'glass', { v0: 0.95, v1: 2.3 }), bay(e - 1.5, 1.4, 'glass', { v0: 0.95, v1: 2.3 })];
  }
}

/** Painted panels of a house in its own frame (see town-kit.js). */
export function houseSigns(params) {
  const S = houseShape(params), { p, old, G, U, bays, board } = S, z = p.d / 2, out = [];
  for (const b of bays) if (b.pic) out.push({ id: b.pic, at: [b.x, (b.v0 + b.v1) / 2, z - b.deep + 0.025], w: b.w, h: b.v1 - b.v0, glow: 1 });
  if (p.sign && board) out.push({ id: p.sign, at: [0, (board.v0 + board.v1) / 2, z + board.o + 0.02], w: p.w - 0.7, h: board.v1 - board.v0 - 0.1, glow: 1 });
  const blade = (id) => {
    const s = bladeAt(p, U, G), q = S.warp(new Vector3(s.x, s.y, z + s.o));
    s.x = q.x; s.y = q.y; s.o = q.z - z;
    for (const side of [1, -1]) out.push({ id, at: [s.x + side * (s.t / 2 + 0.015), s.y, z + s.o], ry: side * Math.PI / 2, w: s.w, h: s.h, glow: 1 });
  };
  const flat = (id, x, y, w, h, o = 0.03, glow = 0) => out.push({ id, at: [x, y, z + o], w, h, glow });
  if (p.shop === 'parcel') { flat('locker', 3.35, 1.31, 2.9, 2.62, -0.1, 0.5); blade('blade-parcel'); }
  if (p.shop === 'breakfast') { flat('menu-breakfast', -p.w / 2 + 2.02, 1.72, 0.5, 1.0, 0.1); blade('blade-breakfast'); }
  if (p.shop === 'milktea') flat('menu-milktea', -p.w / 2 + 1.66, 1.6, 0.42, 0.9, 0.03, 0.3);
  if (p.shop === 'inn') { flat('notice-inn', 1.75, 1.72, 0.56, 0.76, 0.03); blade('blade-inn'); }
  if (p.shop === 'repair') flat('notice-repair', 1.36, 1.6, 0.52, 0.8, 0.03);
  if (p.shop === 'barber') { flat('poster-barber', -p.w / 2 + 0.42, 1.55, 0.5, 0.72, 0.05); }
  if (p.shop === 'store') { blade('blade-store'); flat('vending', 4.2, 1.0, 0.88, 1.62, 0.74, 1); }
  if (p.mural) out.push({ id: p.mural, at: [p.w / 2 + 0.03, 1.5 + (S.top - 1.1) / 2, 0], ry: Math.PI / 2, w: p.d - 1.2, h: S.top - 1.1, glow: 0.12 });
  if (p.shop === 'tea') { out.push({ id: 'plaque-tea', at: [0, G - 0.44, z + 1.1], w: 2.6, h: 0.72, glow: 0.35 }); out.push({ id: 'flag-tea', at: [p.w / 2 - 0.9, 2.05, z + 1.28], w: 0.6, h: 1.1, glow: 0 }); }
  if (p.shop === 'granny') flat('notice-granny', 1.6, 1.62, 0.6, 0.46, 0.06);
  if (old && p.shop !== 'tea') { flat('couplet-l', -1.02, 1.35, 0.26, 1.7, 0.1); flat('couplet-r', 1.02, 1.35, 0.26, 1.7, 0.1); }
  if (!old && p.shop === 'none') { flat('couplet-l', -1.1, 1.4, 0.28, 1.8); flat('couplet-r', 1.1, 1.4, 0.28, 1.8); }
  return out;
}
/** Upright light box standing out from the front, readable from both ends of the street. */
const bladeAt = (p, U, G) => ({ x: -p.w / 2 + 0.2, y: G + U * 0.55, o: 0.75, w: 0.8, h: U * 1.05 - 0.4, t: 0.18 });
const BLADES = { parcel: 1, breakfast: 1, inn: 1, store: 1 };

/** Lamps (halo, light pools) and steam of a house. */
export function houseAnchors(params) {
  const { p, G } = houseShape(params), z = p.d / 2;
  if (p.shop === 'tea') return { glow: [[-3.6, 2.2, z + 1.2, 1.1, 0.8], [3.2, 2.2, z + 1.2, 1.1, 0.8]] };
  if (p.shop === 'inn') return { glow: [[-1.05, 2.2, z + 0.62, 1.1, 0.8], [1.05, 2.2, z + 0.62, 1.1, 0.8]] };
  if (p.shop === 'none' || p.style === 'old') return { glow: [[0, G - 0.6, z + 0.35, 0.9, 0.7]] };
  return { glow: [[0, 2, z + 0.8, 1.5, 0.45]] };
}
export const houseSteam = (p) => (p.shop === 'breakfast' ? [{ at: [-0.6, 1.75, p.d / 2 + 0.45], height: 1.1, width: 0.16, strength: 0.4 }, { at: [0.5, 1.6, p.d / 2 + 0.45], height: 1.0, width: 0.14, strength: 0.32 }] : []);

// ------------------------------------------------------------------ family houses with flat roofs

/** Openings of the side and back walls: { u, v, w, h, floor }; the ground floor has a low transom at the sides. */
function sideWindows(S, W, at) {
  const { p, G, U } = S, out = [], h = at.half, back = at === W.back;
  if (p.mural && at === W.right) return out;
  for (let i = 0; i < p.floors; i++) {
    const y = i ? G + (i - 1) * U : 0, f = at === W.left ? 1 : -1; // towards the front
    if (back) for (const u of [-h * 0.5, h * 0.5]) out.push({ u, v: y + 1.72, w: 1.2, h: 1.2, floor: i, hood: i === 1 });
    else if (i) out.push({ u: f * h * 0.42, v: y + 1.72, w: 1.4, h: 1.36, floor: i, hood: 1 }, { u: -f * h * 0.38, v: y + 1.72, w: 0.92, h: 1.36, floor: i, hood: i % 2 });
    else if (at === W.right || !p.stairs) out.push({ u: f * h * 0.42, v: 2.35, w: 1.4, h: 0.72, floor: 0, transom: 1 });
  }
  return out;
}
const hole = (q) => [q.u - q.w / 2, q.u + q.w / 2, q.v - q.h / 2, q.v + q.h / 2];
const DADO = 1.1; // height of the painted foot of the side walls

function tileHouse(k, params) {
  const S = houseShape(params), { p, G, U, top, parapet, face } = S, L = k.level, crown = top + parapet;
  const ov = p.mural || p.stairs ? 0 : OVER, W = walls(p.w, p.d), Wu = walls(p.w + ov * 2, p.d + OVER * 2), e = p.w / 2, z = p.d / 2, eu = e + ov, zu = z + OVER, r = L ? 0 : ROUND;
  p.trim = '#' + mix(p.trim, '#ffcf86', 0.36).getHexString(); // white in the shade turns blue: a drop of ochre in it
  Object.assign(S, { W, Wu, eu, zu, crown });
  const side = col(p.side), foot = mix(p.accent, p.side, 0.4), front = col(p.wall), pale = mix(p.trim, p.side, 0.25);
  k.warp = S.warp;
  const floors = Array.from({ length: p.floors - 1 }, (_, i) => G + i * U).slice(1), under = [{ v: G - 0.2, reach: 0.95, dark: 0.34 }, { v: DADO - 0.05, reach: 0.34, dark: 0.22 }];
  const high = [...floors.map((v) => ({ v: v - 0.1, reach: 0.6, dark: 0.24 })), { v: crown - 0.36, reach: 1.1, dark: 0.32 }];

  // Side and back walls: a painted foot, pale plaster, windows that sit deep in it.
  const tones = {};
  ['left', 'right', 'back'].forEach((name, n) => {
    const at = W[name], up = Wu[name], q = sideWindows(S, W, at), sills = (l) => l.map((s) => ({ u0: s.u - s.w / 2 - 0.13, u1: s.u + s.w / 2 + 0.13, v: s.v - s.h / 2 - 0.12, reach: 0.55, dark: 0.2 }));
    const g = q.filter((s) => !s.floor), f = q.filter((s) => s.floor), hg = [...under, ...sills(g)], hu = [...high, ...sills(f)];
    const life = n === 2 ? 2.1 : 1.6, low = weathered(foot, { top: 1.6, seed: n + 1, foot: 0.8, hang: hg, life: 1 }), mid = weathered(side, { top: crown * 0.8, seed: n + 4, foot: 0, hang: hg, life }), hi = weathered(side, { top: crown, seed: n + 4, foot: 0, hang: hu, life }), step = L || p.floors > 2 ? 2.2 : name === 'back' ? 1.9 : 1.7;
    tones[name] = [(u, v) => (v < DADO ? low : mid)(u, v), hi];
    if (L > 1) { skin(k, WALL, at, -at.half, at.half, -0.7, G, (u, v) => (v < 1 ? mul(mix(foot, side, 0.5), 0.88) : mid(u, v - 0.4))); skin(k, WALL, up, -up.half, up.half, G, crown, (u, v) => hi(u, v)); return; }
    skin(k, WALL, at, -at.half + r, at.half - r, -0.7, G - 0.04, (u, v) => (v < DADO ? low : mid)(u, v), { holes: g.map(hole), vs: [0, 0.8, DADO - 0.05, DADO + 0.05, ...shadeRows(hg.slice(0, 1))], step });
    skin(k, WALL, up, -up.half + r, up.half - r, G, crown, hi, { holes: f.map(hole), vs: shadeRows(high), step });
    if (!L && n === 2) for (const s of [-1, 1]) for (const [f, w, h, v0, v1, vs] of [[0, e, z, -0.7, G - 0.04, [0, 0.8, DADO - 0.05, DADO + 0.05, G - 0.6]], [1, eu, zu, G, crown, shadeRows(high)]]) {
      const back = (v) => tones.back[f](-s * w, v), flank = (v) => tones[s > 0 ? 'right' : 'left'][f](s * h, v);
      corner(k, WALL, s * (w - r), -h + r, r, s > 0 ? -Math.PI / 2 : -Math.PI, v0, v1, (v, i) => (i === 1 ? mix(back(v), flank(v), 0.5) : (i === 0) === (s > 0) ? back(v) : flank(v)), vs);
    }
    plainSide(k, S, name, q);
  });
  // Front above the shop.
  const doors = Array.from({ length: p.floors - 1 }, (_, i) => upperBays(S, i + 1)).flat(), hf = [...high, ...doors.filter((d) => !d.door && d.w).map((d) => ({ u0: d.u - d.w / 2 - 0.13, u1: d.u + d.w / 2 + 0.13, v: d.v - d.h / 2 - 0.12, reach: 0.5, dark: 0.2 }))];
  skin(k, WALL, Wu.front, -eu + r, eu - r, G, crown, weathered(front, { top: crown, seed: 9, foot: 0, hang: hf, life: face.life ?? 1.2 }), { holes: doors.filter((d) => d.w).map(hole), vs: shadeRows(high), step: 1.7 });
  groundFront(k, S, W);
  // Pilasters folded round the front corners, in the colour of the house; glazed tiles where one can touch them.
  const pil = weathered(p.accent, { top: crown, seed: 5, foot: 0.5, hang: high }), cap = 1.5;
  for (const s of [-1, 1]) {
    if (L > 1) { rect(k, WALL, W.front, s < 0 ? -e : e - 0.44, s < 0 ? -e + 0.44 : e, 0, G, 0.05, mul(p.accent, 0.8), mul(p.accent, 0.95)); rect(k, WALL, Wu.front, s < 0 ? -eu : eu - 0.44, s < 0 ? -eu + 0.44 : eu, G, crown, 0.05, mul(p.accent, 0.95), mul(p.accent, 1.05)); continue; }
    wrap(k, WALL, e, z, ROUND, s, 0.05, 0.44, L ? 0.35 : cap, G - 0.12, (v) => pil(s * e, v), [G - 0.6]);
    wrap(k, WALL, eu, zu, ROUND, s, 0.05, 0.44, G, crown - 0.3, (v) => pil(s * eu, v), shadeRows(high));
    if (L) continue;
    wrap(k, WALL, e, z, ROUND, s, 0.045, 0.44, 0.3, cap, () => mul(p.accent, 0.8));
    const a = s < 0 ? -e + 0.03 : e - 0.44, F = W[s < 0 ? 'left' : 'right'], b = s < 0 ? z - 0.44 : -z + 0.03;
    tiles(k, W.front, a, a + 0.41, 0.42, cap - 0.03, 0.062, p.accent, { size: [0.205, 0.21], second: p.second });
    tiles(k, F, b, b + 0.41, 0.42, cap - 0.03, 0.062, p.accent, { size: [0.205, 0.21], second: p.second });
    const c = [{ p: [s * (e - 0.46), z], n: [0, 1] }, ...plan(e, z, ROUND).slice(s > 0 ? 0 : 9, s > 0 ? 3 : 12).sort((i, j) => s * (i.p[0] - j.p[0])), { p: [s * e, z - 0.46], n: [s, 0] }];
    belt(k, WALL, c, cap, [[0.04, -0.06], [0.1, -0.02], [0.1, 0.05], [0.04, 0.09]], p.trim);
  }
  // Mouldings that run round the whole house: plinth, chair rail, the nose of the floors that stand out, string courses.
  if (L < 2) {
    const ring = plan(e, z, r), ringU = plan(eu, zu, r), o = { closed: true };
    const flank = [{ p: [e, z - 0.43], n: [1, 0] }, ...(L ? ring.slice(1, 3) : ring.slice(3, 9)), { p: [-e, z - 0.43], n: [-1, 0] }]; // from pilaster to pilaster
    belt(k, WALL, flank, DADO, L ? [[0, -0.07], [0.05, 0.05]] : [[0, -0.07], [0.045, -0.06], [0.06, -0.035], [0.055, 0.03], [0, 0.06]], p.trim, { caps: !L });
    belt(k, WALL, ringU, G, L ? [[-OVER, -0.2], [0.07, -0.05], [0, 0.09]] : [[-OVER - 0.02, -0.26], [-0.04, -0.2], [0.04, -0.17], [0.075, -0.13], [0.075, 0.03], [0.045, 0.07], [0, 0.085]], p.trim, o);
    for (const v of floors) belt(k, WALL, ringU, v, L ? [[0, -0.1], [0.06, 0.05]] : [[0, -0.12], [0.05, -0.1], [0.07, -0.06], [0.065, 0.02], [0, 0.06]], p.trim, o);
    belt(k, WALL, ringU, crown, L ? [[0, -0.34], [0.16, 0]] : [[0, -0.36], [0.055, -0.3], [0.06, -0.2], [0.15, -0.1], [0.16, 0]], pale, o);
    belt(k, STONE, ring, 0, L ? [[0.09, -0.7], [0.09, 0.36]] : [[0.11, -0.7], [0.11, 0.26], [0.08, 0.35], [0, 0.38]], '#b3a998');
  }
  for (let i = 1; i < p.floors; i++) upperFloor(k, S, i);
  roofTerrace(k, S);
  if (p.stairs) outerStairs(k, S);
  k.warp = null;
}

/** The wall of the ground floor around its bays, the bays themselves, sign board, awning and what stands in front. */
function groundFront(k, S, W) {
  const { p, G, bays, board } = S, F = W.front, L = k.level, e = p.w / 2, r = L ? 0 : ROUND;
  const hang = [{ v: 2.76, reach: 0.9, dark: p.awning || p.sign ? 0.3 : 0.15 }], paint = weathered(mul(p.wall, 0.97), { top: G + 1.2, seed: 9, foot: 0.75, hang, life: S.face.life ?? 1.2 });
  skin(k, WALL, F, -e + r, e - r, -0.7, G, paint, { holes: bays.map((b) => [b.x - b.w / 2, b.x + b.w / 2, b.v0, b.v1]), vs: L ? [] : [0, 0.6, 2.2], keep: true, step: 3 });
  for (const b of bays) bay(k, S, F, b);
  if (L < 2) { // plinth and a skirting of glazed tiles on the piers between the bays
    const solid = []; let u = -e + 0.46;
    for (const b of [...bays].filter((q) => q.v0 < 0.4).sort((i, j) => i.x - j.x)) { solid.push([u, b.x - b.w / 2 - 0.1]); u = b.x + b.w / 2 + 0.1; }
    solid.push([u, e - 0.46]);
    for (const [a, b] of [...solid, [-e, -e + 0.46], [e - 0.46, e]]) if (b - a > 0.12) belt(k, STONE, run(F, a, b), 0, L ? [[0.09, -0.7], [0.09, 0.36]] : [[0.11, -0.7], [0.11, 0.26], [0.08, 0.35], [0, 0.38]], '#b3a998');
    if (!L) for (const [a, b] of solid) if (b - a > 0.3 && p.shop !== 'none') tiles(k, F, a + 0.02, b - 0.02, 0.4, 0.95, 0.03, mix(p.accent, p.second, 0.25), { size: [0.25, 0.275], second: p.second });
  }
  if (p.sign) { // the board in a raised frame, lamps on swan necks over it
    const u = e - 0.28, dark = mul(p.board, 0.82);
    panel(k, PAINT, F, -u, u, board.v0, board.v1, 0, board.o, dark, L > 1 ? 'fu' : 'fudlr');
    if (!L) {
      frame(k, PAINT, F, -u + 0.03, u - 0.03, board.v0 + 0.03, board.v1 - 0.03, 0.055, board.o - 0.01, board.o + 0.075, mix(p.board, '#ffe9b8', 0.42), { inner: board.o, bevel: 0.022 });
      const n = 2;
      for (let i = 0; i < n; i++) swanLamp(k, F, lerp(-u, u, (i + 0.5) / n), board.v1 - 0.02, { color: '#e2c48a', out: 0.78 });
    }
    if (BLADES[p.shop] && p.floors > 1) {
      const s = bladeAt(p, S.U, G), h = s.h / 2 + 0.06, w = s.w / 2 + 0.05;
      k.rigid([s.x, s.y, p.d / 2 + s.o], () => {
        k.box(PAINT, [s.x, s.y, p.d / 2 + s.o], [s.t, h * 2, w * 2], mul(p.board, 0.86), { r: 0.045 });
        if (!L) for (const v of [-0.7, 0.7]) k.beam(METAL, [s.x, s.y + v * h, p.d / 2 - 0.1], [s.x, s.y + v * h, p.d / 2 + s.o - w], 0.06, 0.06, { colors: [STEEL, STEEL], end: null });
      });
    }
  }
  shopFront(k, S, F);
}

/** One recess of the ground floor. */
function bay(k, S, F, b) {
  const { p } = S, L = k.level, u0 = b.x - b.w / 2, u1 = b.x + b.w / 2, D = -b.deep, open = b.kind === 'open', inner = open ? mix(p.wall, '#eec07c', 0.4) : mix(p.wall, '#f3d9a8', 0.4);
  const back = { open: ['#b98f62', '#e6c998'], glass: [mul(PANE[0], 0.8), PANE[1]], locker: ['#2f8f8a', '#3aa79f'], door: [mul(p.accent, 0.5), mul(p.accent, 0.62)], shutter: [mul(p.shutter, 0.84), p.shutter] }[b.kind];
  rect(k, b.kind === 'shutter' || b.kind === 'locker' || b.kind === 'door' ? PAINT : GLASS, F, u0, u1, b.v0, b.v1, D, back[0], back[1]);
  k.least = 0.62;
  reveal(k, F, u0, u1, b.v0, b.v1, b.deep, inner);
  k.least = 0;
  if (L > 1) return;
  const c = open || b.kind === 'locker' ? p.trim : S.face.sash;
  frame(k, PAINT, F, u0, u1, b.v0, b.v1, 0.12, 0, 0.08, c, { inner: -0.02, bevel: 0.035, foot: b.v0 > 0 });
  if (b.v0 > 0) panel(k, open ? WOOD : WALL, F, u0 - 0.15, u1 + 0.15, b.v0 - 0.12, b.v0 + 0.012, 0, open ? 0.42 : 0.17, open ? '#c99a63' : p.trim);
  if (b.kind === 'open' && p.shop !== 'milktea') { // shutter rolled up under the lintel
    if (L) panel(k, PAINT, F, u0, u1, b.v1 - 0.34, b.v1, D * 0.75, -0.04, p.shutter, 'fd');
    else { k.rod(PAINT, [F(u0, b.v1 - 0.17, -0.26), F(u1, b.v1 - 0.17, -0.26)], 0.18, 0.18, { sides: 9, colors: [mul(p.shutter, 0.7), p.shutter], caps: [false, false] }); panel(k, PAINT, F, u0, u1, b.v1 - 0.44, b.v1 - 0.38, -0.32, -0.26, '#6f7f84', 'fd', 0); }
  } else if (b.kind === 'shutter') {
    if (!L) for (let i = 0; i < 15; i++) { const v = b.v0 + 0.06 + i * 0.165, m = mul(p.shutter, 1.06), q = mul(p.shutter, 0.72); k.face(PAINT, [F(u0, v, D + 0.01), F(u1, v, D + 0.01), F(u1, v + 0.1, D + 0.05), F(u0, v + 0.1, D + 0.05)], [q, q, m, m]); k.face(PAINT, [F(u0, v + 0.1, D + 0.05), F(u1, v + 0.1, D + 0.05), F(u1, v + 0.165, D + 0.01), F(u0, v + 0.165, D + 0.01)], [m, m, mul(m, 1.08), mul(m, 1.08)]); }
    if (!L) panel(k, METAL, F, b.x - 0.16, b.x + 0.16, 0.3, 0.36, D + 0.04, D + 0.1, '#6f7f84');
  } else if (b.kind === 'glass') {
    const D = b.pic ? -0.13 : -b.deep, n = Math.max(1, Math.round(b.w / 1.25)), bar = (x, w = 0.035) => panel(k, PAINT, F, x - w, x + w, b.v0, b.v1, D, D + 0.08, S.face.sash, L ? 'f' : 'flr');
    if (!b.pic && !L) { // sky on the glass, a curtain, plants on the sill
      const hi = col(PANE[1]);
      pane(k, F, u0, u1, b.v0, b.v1, D + 0.004, PANE);
      if (p.shop === 'inn') indoors(k, F, b.x > 0 ? 'cat' : 'shelf', u0, u1, b.v0, 2.16, D, hi, col('#f6d9a6'));
      indoors(k, F, 'curtain', u0, u1, b.v0, 2.16, D + 0.012, hi, col('#f6ead2'));
    }
    for (let i = 1; i < n; i++) if (!b.door || Math.abs(lerp(u0, u1, i / n) - b.x) > 1.3) bar(lerp(u0, u1, i / n));
    if (b.door) { for (const x of [-1.15, 0, 1.15]) bar(b.x + x, x ? 0.05 : 0.03); if (!L) for (const s of [-1, 1]) k.rod(METAL, [F(b.x + s * 0.15, 0.78, D + 0.07), F(b.x + s * 0.15, 0.82, D + 0.14), F(b.x + s * 0.15, 1.5, D + 0.14), F(b.x + s * 0.15, 1.54, D + 0.07)], 0.018, 0.018, { sides: 5, colors: ['#c5cdcd', '#f6f9f9'], caps: [false, false] }); }
    panel(k, PAINT, F, u0, u1, 2.16, 2.23, D, D + 0.07, S.face.sash, L ? 'f' : 'fud');
    if (b.v0 === 0) panel(k, PAINT, F, u0, u1, 0, 0.18, D, D + 0.07, mul(p.board, 0.85), 'fu');
  } else if (b.kind === 'door') {
    const n = b.w > 1.4 ? 2 : 1, q = mul(p.accent, 0.92);
    for (let i = 0; i < n; i++) {
      const a = lerp(u0, u1, i / n) + 0.045, d = lerp(u0, u1, (i + 1) / n) - 0.045;
      panel(k, PAINT, F, a, d, 0.04, 2.2, D, D + 0.06, q, L ? 'f' : 'fulr');
      if (!L) { for (const [v0, v1] of [[0.24, 0.93], [1.14, 2.0]]) { frame(k, PAINT, F, a + 0.17, d - 0.17, v0 + 0.05, v1 - 0.05, 0.05, D + 0.05, D + 0.085, mul(q, 1.1), { inner: D + 0.06, bevel: 0.014 }); rect(k, PAINT, F, a + 0.17, d - 0.17, v0 + 0.05, v1 - 0.05, D + 0.066, mul(q, 0.82), mul(q, 0.96)); } const h = i ? a + 0.09 : d - 0.09; panel(k, BRASS, F, h - 0.028, h + 0.028, 0.92, 1.18, D + 0.05, D + 0.075, '#d9a94f'); k.rod(BRASS, [F(h, 1.03, D + 0.07), F(h, 1.03, D + 0.13), F(h + (i ? 0.1 : -0.1), 1.03, D + 0.13)], 0.014, 0.014, { sides: 5, colors: ['#b98435', '#f0cf7a'], end: '#f0cf7a' }); }
    }
    rect(k, GLASS, F, u0 + 0.05, u1 - 0.05, 2.26, b.v1 - 0.06, D + 0.03, PANE[0], PANE[1]);
    if (!L) panel(k, STRAW, F, b.x - 0.42, b.x + 0.42, 0.05, 0.075, 0.03, 0.3, '#8f5a48', 'fulr', 0);
  }
  if (b.v0 === 0 && !L) panel(k, STONE, F, u0 - 0.12, u1 + 0.12, -0.5, 0.05, 0, 0.34, '#cfc6b4', 'fulr', 0.025);
}

/** What makes each shop its own: awnings, counters and goods within 0.8 m of the front, the middle kept free. */
function shopFront(k, S, F) {
  const { p } = S, L = k.level, { rng } = k, e = p.w / 2, z = p.d / 2, at = (x, y, o, fn, ry = 0) => k.at([x, y, z + o], { ry }, fn);
  if (p.awning) awning(k, F, -e + 0.35, e - 0.35, 2.76, 1.35, p.awning, p.awning2);
  if (p.shop === 'parcel') {
    panel(k, PAINT, F, -4.7, -0.9, 0, 0.95, -0.45, -0.12, '#3aa79f', 'fulr'); panel(k, WOOD, F, -4.78, -0.82, 0.95, 1.03, -0.5, -0.03, '#e4c08a', L ? 'fu' : 'fudlr', 0.025);
    if (!L) for (let i = 0; i < 4; i++) { const a = -4.55 + i * 0.93; frame(k, PAINT, F, a + 0.05, a + 0.78, 0.2, 0.78, 0.04, -0.125, -0.095, '#6cc4bb', { inner: -0.12, bevel: 0.012 }); }
    if (L < 2) for (const [x, o, s, y] of [[-5.05, 0.42, 0.62, 0], [-4.98, 0.4, 0.44, 0.62], [1.55, 0.36, 0.5, 0], [1.05, 0.4, 0.4, 0]]) carton(k, [x, y, z + o], [s * 1.15, s, s], rng);
    if (!L) at(1.95, 0, 0.55, () => trolley(k));
  } else if (p.shop === 'breakfast') {
    // A long counter with towers of bamboo steamers and a pot of soy milk.
    panel(k, METAL, F, -1.75, 1.5, 0, 0.86, 0.12, 0.72, '#dfe4e2', 'fulr', 0.03); panel(k, WOOD, F, -1.82, 1.57, 0.86, 0.93, 0.07, 0.8, '#f0e3c6', 'fudlr', 0.025);
    if (!L) for (let i = 0; i < 3; i++) frame(k, METAL, F, -1.6 + i * 1.06, -0.72 + i * 1.06, 0.18, 0.7, 0.03, 0.715, 0.74, '#eef2f0', { inner: 0.72, bevel: 0.01 });
    for (const [x, n] of [[-1.3, 3], [-0.6, 4], [0.1, 2]]) at(x, 0.93, 0.42, () => steamers(k, n));
    if (L < 2) at(0.95, 0.93, 0.42, () => { k.turn(METAL, L ? [[0.27, 0], [0.27, 0.36], [0.05, 0.5]] : [[0.25, 0], [0.275, 0.03], [0.275, 0.34], [0.29, 0.355], [0.29, 0.375], [0.24, 0.42], [0.1, 0.46], [0.03, 0.47], [0.045, 0.5], [0.04, 0.54], [0, 0.55]], k.pick(14, 7), (i) => mul(STEEL, L ? 1 : [0.7, 0.86, 1.02, 1.1, 1.05, 1, 1.08, 0.8, 0.6, 0.7, 0.8][i])); if (!L) for (const s of [-1, 1]) k.rod(PAINT, [[s * 0.27, 0.25, -0.06], [s * 0.34, 0.26, -0.05], [s * 0.34, 0.26, 0.05], [s * 0.27, 0.25, 0.06]], 0.014, 0.014, { sides: 5, colors: ['#3a3b40', '#5a5b60'], caps: [false, false] }); });
  } else if (p.shop === 'milktea') {
    // The house sign: a paper cup as tall as a child on the sign board.
    at(e - 1.25, 3.72, 0.05, () => {
      const prof = L ? [[0.36, 0], [0.5, 1.12], [0.55, 1.18], [0.42, 1.42]] : [[0.33, 0], [0.36, 0.03], [0.5, 1.12], [0.56, 1.13], [0.57, 1.2], [0.5, 1.24], [0.46, 1.35], [0.3, 1.45]];
      k.turn(PAINT, prof, k.pick(18, 9, 5), (i) => (i > (L ? 1 : 2) ? mul('#ffffff', L ? 1 : [0, 0, 0, 0.9, 1, 0.88, 0.98, 1][i]) : mul(i > (L ? 0 : 1) ? '#f6d2a4' : '#e0a56c', 1)));
      k.rod(PAINT, [[0.1, 1.4, 0], [0.24, 1.95, 0]], 0.06, 0.06, { sides: 9, colors: ['#e2634f', '#f08a70'], end: '#5a2f2a' });
      if (!L) { for (let i = 0; i < 10; i++) { const a = i * 0.42 - 2.35, h = i % 2 ? 0.2 : 0.05, r = 0.335 + h * 0.125; k.ball(PAINT, [Math.sin(a) * r, h, Math.cos(a) * r], [0.14, 0.14, 0.14], '#4d2b20', { sides: 8, rows: 2, dark: 0.95, light: 1.3 }); } k.turn(PAINT, [[0.44, 0.55], [0.45, 0.55], [0.492, 0.9], [0.48, 0.9]], 18, (i) => mul('#4fae8c', [0.8, 0.95, 1.05, 1.1][i]), { cap: false }); }
    });
    if (L < 2) for (const x of [-0.6, 0.6, 1.8]) at(x, 0, 0.72, () => stool(k, '#4fae8c'));
  } else if (p.shop === 'inn') {
    // A porch of its own for the door, low enough to leave the sign over it free from every side.
    const P = [[-1.95, 0], [-1.95, 0.6], [-1.7, 0.86], [1.7, 0.86], [1.95, 0.6], [1.95, 0]], path = P.map(([u, o], i) => ({ p: [u, z + o], n: [[-1, 0], [-0.9, 0.4], [-0.4, 0.9], [0.4, 0.9], [0.9, 0.4], [1, 0]][i] })), y = 2.5;
    k.face(WALL, path.map(({ p: q }) => [q[0], y, q[1]]).reverse(), mul(p.trim, 0.62)); k.face(CLAY, path.map(({ p: q }) => [q[0], y + 0.17, q[1]]), mul(p.accent, 1.05));
    belt(k, WALL, path, y, L ? [[0, 0], [0.05, 0.17]] : [[0, 0], [0.05, 0.01], [0.075, 0.045], [0.075, 0.12], [0.03, 0.165], [0, 0.17]], p.trim, { caps: false });
    for (const s of [-1, 1]) {
      at(s * 1.68, 0, 0.6, () => k.turn(WALL, L ? [[0.2, 0], [0.13, 0.28], [0.15, y]] : [[0.22, 0], [0.22, 0.12], [0.18, 0.19], [0.14, 0.27], [0.15, 1.1], [0.125, y - 0.2], [0.18, y - 0.08], [0.19, y]], k.pick(13, 7, 4), (i, _, v) => mul(mix(p.trim, '#ffffff', 0.25), L ? 0.98 : lerp(0.86, 1.03, clamp(v)))));
      lantern(k, [s * 1.05, y + 0.02, z + 0.62], 0.25);
      if (L < 2) potted(k, [s * 2.5, 0, z + 0.5], 'tree', 1.25);
    }
  } else if (p.shop === 'repair') {
    // Blue steel canopy on two posts, a stack of tyres, an old television with a plant on it, a wooden counter.
    ribbed(k, PAINT, F(-e + 0.1, 2.42, 1.75), F(1.4, 2.42, 1.75), F(-e + 0.1, 2.8, 0.12), F(1.4, 2.8, 0.12), '#4a90c0', { step: 0.36 });
    if (L < 2) {
      for (const x of [-e + 0.25, 1.25]) { k.beam(PAINT, [x, 0, z + 1.65], [x, 2.45, z + 1.65], 0.11, 0.11, { colors: ['#e9eeee', STEEL], end: null }); if (!L) k.beam(PAINT, [x, 2.0, z + 1.65], [x, 2.62, z + 0.7], 0.05, 0.05, { colors: ['#e9eeee', STEEL], end: null }); }
      for (let i = 0; i < 4; i++) at(2.35 + (i % 2) * 0.05, i * 0.19, 0.45, () => tyre(k, 0.34, 0.19));
      at(-e + 0.72, 0, 0.42, () => {
        k.box(WOOD, [0, 0.25, 0], [0.8, 0.5, 0.45], '#c98d56', { faces: 'xXYZ' }); k.box(PAINT, [0, 0.78, 0], [0.72, 0.56, 0.42], '#e9dcc0', { faces: 'xXYZ', r: 0.06 });
        const T = (u, v, o) => [u, 0.5 + v, 0.21 + o]; rect(k, GLASS, T, -0.29, 0.17, 0.08, 0.48, 0.006, '#2f5058', '#9ccfd2');
        if (!L) { frame(k, PAINT, T, -0.29, 0.17, 0.08, 0.48, 0.035, 0, 0.03, '#5b4a40', { inner: 0.004 }); for (const v of [0.38, 0.28]) k.at([0.27, 0.5 + v, 0.21], { rx: Math.PI / 2 }, () => k.turn(PAINT, [[0.035, 0], [0.03, 0.03]], 8, '#5b4a40')); }
        potted(k, [0, 1.06, 0], 'pot', 0.7);
      });
      panel(k, WOOD, F, -3.9, -1.5, 0, 0.8, -0.5, -0.05, '#c58c55', 'fulr'); panel(k, WOOD, F, -3.98, -1.42, 0.8, 0.88, -0.55, 0.02, '#eec288', 'fulr', 0.025);
      if (!L) for (let i = 0; i < 3; i++) { const a = -3.78 + i * 0.77; frame(k, WOOD, F, a, a + 0.62, 0.42, 0.68, 0.03, -0.055, -0.03, '#dba66c', { inner: -0.05, bevel: 0.01 }); k.ball(BRASS, F(a + 0.31, 0.52, -0.03), [0.05, 0.05, 0.05], '#d9a94f', { sides: 6, rows: 2 }); }
    }
  } else if (p.shop === 'store') {
    if (L < 2) {
      at(-4.6, 0, 0.5, () => { k.box(PAINT, [0, 0.45, 0], [1.5, 0.9, 0.62], '#f6f7f2', { faces: 'xXYZ', r: 0.05 }); k.box(GLASS, [0, 0.93, 0], [1.42, 0.06, 0.56], PANE[1], { faces: 'xXYZ' }); rect(k, PAINT, (u, v, o) => [u, v, 0.315 + o], -0.72, 0.72, 0.3, 0.62, 0, '#5bb6d0', '#8fd3e2'); });
      at(4.2, 0, 0.42, () => { k.box(PAINT, [0, 0.92, 0], [0.99, 1.84, 0.62], '#1f5a44', { faces: 'xXYZ', r: 0.05 }); });
      if (!L) for (const x of [2.5, 3.1]) at(x, 0, 0.4, () => stool(k, '#c9925a'));
      for (const [x, c, i] of [[-2.5, '#f39a32', 0], [-1.65, '#d9513c', 1]]) at(x, 0, 0.38, () => fruit(k, c, i));
    }
    panel(k, PAINT, F, -e + 0.3, e - 0.3, 2.62, 2.74, 0, 1.05, '#fbf5e2', L > 1 ? 'fu' : 'fudlr', 0.035); // canopy with a lit edge
    if (!L) for (let i = 0; i < 5; i++) panel(k, GLASS, F, lerp(-e + 1, e - 1, i / 4) - 0.5, lerp(-e + 1, e - 1, i / 4) + 0.5, 2.6, 2.63, 0.45, 0.6, '#fff3cf', 'fdlr', 0);
  } else if (p.shop === 'barber') {
    const x = e - 0.62; // the striped pole turns
    at(x, 1.25, 0.24, () => {
      const move = { kind: 'spin', pivot: [x, 1.7, z + 0.24], axis: [0, 1, 0], speed: 1.6 }, C = { ...GLASS, move }, n = k.pick(18, 9), h = k.pick(4, 1, 1), cs = ['#e2452f', '#ffffff', '#3f7fb5'];
      for (let j = 0; j < n; j++) for (let i = 0; i < h; i++) {
        const w = TAU / n, t = (1.2 * TAU) / 9 / h * 5, tw = L ? 0 : t / 5, a0 = j * w + i * tw, a1 = a0 + w, y0 = (i / h) * 0.9, y1 = ((i + 1) / h) * 0.9, q = (a, y) => k.vn([Math.sin(a) * 0.12, y, Math.cos(a) * 0.12], mul(cs[Math.floor((j * 9) / n) % 3], 1), [Math.sin(a), 0, Math.cos(a)]);
        k.out(C, [q(a0, y0), q(a1, y0), q(a1 + tw, y1), q(a0 + tw, y1)]);
      }
      for (const s of [0, 1]) { const y = s ? 0.88 : -0.12; k.turn(BRASS, L ? [[0.16, y], [0.16, y + 0.12]] : s ? [[0.16, y], [0.17, y + 0.03], [0.16, y + 0.1], [0.1, y + 0.16], [0, y + 0.19]] : [[0.03, y - 0.1], [0.12, y - 0.05], [0.17, y + 0.03], [0.17, y + 0.1], [0.14, y + 0.12]], k.pick(14, 5, 4), (i) => mul('#d9b26a', [0.75, 0.95, 1.1, 1.05, 1.1][i] ?? 1), { bottom: true }); }
      if (!L) for (const y of [-0.08, 0.95]) k.box(METAL, [0, y, -0.13], [0.06, 0.05, 0.22], STEEL, { faces: 'xXyY' });
    });
    if (L < 2) { potted(k, [-e + 0.7, 0, z + 0.4], 'tree', 1.1); washing(k, [-2.9, 1.5, z + 0.75], [-1.2, 1.5, z + 0.75], { n: 5, drop: 0.45, colors: ['#ffffff', '#8cc3dc', '#fff4d8', '#5b9fc9', '#ffffff', '#cfe6ee'] }); for (const x of [-2.9, -1.2]) { k.beam(PAINT, [x, 0, z + 0.75], [x, 1.52, z + 0.75], 0.05, 0.05, { colors: [STEEL, STEEL], end: null }); if (!L) k.beam(PAINT, [x, 0.03, z + 0.5], [x, 0.03, z + 1], 0.05, 0.05, { colors: [STEEL, STEEL] }); } }
  }
  if (L > 1) return;
  if (p.shop !== 'inn') { potted(k, [e - 0.35, 0, z + 0.42], 'box'); if (p.shop === 'none') for (const x of [-e + 0.5, e - 1.1]) potted(k, [x, 0, z + 0.4], 'pot', 1.1); }
}

/** Tower of n bamboo steamers under a woven lid. */
export function steamers(k, n, r = 0.3) {
  const L = k.level, sides = k.pick(9, 6, 4), c = '#e0b878';
  if (L) { k.turn(STRAW, [[r, 0], [r, n * 0.15], [r * 0.4, n * 0.15 + 0.08]], sides, (i) => mul(c, [0.75, 1.02, 1.08][i])); return; }
  for (let i = 0; i < n; i++) k.turn(STRAW, [[r * 0.98, 0], [r, 0.115], [r * 0.92, 0.15]].map(([a, b]) => [a, b + i * 0.15]), sides, (q) => mul(c, [0.8, 1.08, 0.66][q]), { cap: false });
  const y = n * 0.15;
  k.turn(STRAW, [[r * 1.0, y], [r * 1.02, y + 0.045], [r * 0.6, y + 0.11], [0, y + 0.125]], sides, (i) => mul('#e8c78c', [0.75, 1.08, 1.04, 1.08][i]), { cap: false });
  k.rod(STRAW, [[-0.06, y + 0.1, 0], [-0.045, y + 0.16, 0], [0.045, y + 0.16, 0], [0.06, y + 0.1, 0]], 0.013, 0.013, { sides: 5, colors: ['#a87c44', '#d9ae6a'], caps: [false, false] });
}

/** Crate of round fruit, tilted towards the customer, on a low trestle. */
function fruit(k, color, seed = 0) {
  const L = k.level, w = 0.74, wood = '#c9975c';
  if (L) { k.box(WOOD, [0, 0.28, 0], [w, 0.56, 0.5], wood, { faces: 'xXZ' }); k.face(CLAY, [[-w / 2, 0.5, 0.25], [w / 2, 0.5, 0.25], [w / 2, 0.72, -0.25], [-w / 2, 0.72, -0.25]], color); return; }
  for (const s of [-1, 1]) for (const z of [-0.18, 0.18]) k.beam(WOOD, [s * 0.3, 0, z], [s * 0.3, 0.42, z], 0.06, 0.06, { colors: [mul(wood, 0.7), mul(wood, 0.9)], end: null, r: 0 });
  k.at([0, 0.4, 0], { rx: 0.42 }, () => {
    k.box(WOOD, [0, 0, 0], [w, 0.04, 0.56], mul(wood, 0.7), { faces: 'yYzZ', r: 0 });
    for (const z of [-0.29, 0.29]) k.box(WOOD, [0, 0.09, z], [w + 0.04, 0.2, 0.035], wood, { r: 0 }); for (const s of [-1, 1]) k.box(WOOD, [s * w / 2, 0.09, 0], [0.035, 0.2, 0.58], mul(wood, 0.92), { r: 0 });
    for (let i = 0; i < 12; i++) { const a = i % 4, b = Math.floor(i / 4); k.ball(CLAY, [(a - 1.5) * 0.175 + (b % 2 ? 0.02 : -0.02), 0.08 + ((i + seed) % 3) * 0.012, (b - 1) * 0.17], [0.19, 0.17, 0.19], mul(color, k.rng.range(0.94, 1.08)), { sides: 5, rows: 1, dark: 0.75, light: 1.15 }); }
  });
}

/** Hand trolley leaning on the wall. */
function trolley(k) {
  const c = ['#c9503a', '#e8705a'];
  for (const s of [-0.2, 0.2]) { k.rod(PAINT, [[s, 0.06, 0], [s, 1.0, -0.3], [s * 0.9, 1.12, -0.36]], 0.018, 0.018, { sides: 5, colors: c }); k.at([s * 1.25, 0.1, -0.04], { rz: Math.PI / 2 }, () => k.turn(PAINT, [[0.09, -0.02], [0.1, 0], [0.09, 0.02]], 10, RUBBER, { bottom: true })); }
  for (const t of [0.3, 0.62, 0.95]) k.rod(PAINT, [[-0.2, 0.06 + t * 0.94, -t * 0.3], [0.2, 0.06 + t * 0.94, -t * 0.3]], 0.014, 0.014, { sides: 5, colors: c, caps: [false, false] });
  k.box(METAL, [0, 0.05, 0.13], [0.42, 0.02, 0.24], '#b9c2c2', { faces: 'xXyYZ', r: 0 });
}

export function carton(k, p, s, rng = k.rng) {
  k.at(p, { ry: rng.range(-0.25, 0.25) }, () => {
    const c = mul(rng.pick(['#d3a066', '#dcae76', '#c89257']), rng.range(0.96, 1.05));
    k.box(WALL, [0, s[1] / 2, 0], s, c, { faces: 'xXYzZ', r: 0.018, tone: [1.08, 0.8] });
    if (k.level) return;
    const x = s[0] / 2, y = s[1], z = s[2] / 2, t = mul('#f0dca8', 1.05), g = 0.004, w = 0.035;
    for (const q of [1, -1]) k.face(PAINT, [[-w * q, y * 0.62, q * (z + g)], [w * q, y * 0.62, q * (z + g)], [w * q, y - 0.02, q * (z + g)], [-w * q, y - 0.02, q * (z + g)]], t);
    k.face(PAINT, [[-w, y + g, z - 0.02], [w, y + g, z - 0.02], [w, y + g, -z + 0.02], [-w, y + g, -z + 0.02]], t);
    for (const q of [1, -1]) k.face(PAINT, [[-w * q, y - 0.02, q * (z + g)], [w * q, y - 0.02, q * (z + g)], [w * q, y + g, q * (z - 0.02)], [-w * q, y + g, q * (z - 0.02)]], mul(t, 1.05));
    rect(k, PAINT, (a, b, o) => [a, b, z + g + o], x * 0.26, x * 0.84, y * 0.18, y * 0.48, 0, '#fffaf0');
    for (const [a, b, h] of [[0.32, 0.72, 0.4], [0.32, 0.6, 0.33], [0.32, 0.78, 0.23]]) rect(k, PAINT, (u, v, o) => [u, v, z + g * 1.8 + o], x * a, x * b, y * h, y * (h + 0.035), 0, '#8a7f74');
  });
}

export function stool(k, color) {
  const L = k.level;
  k.turn(PAINT, L ? [[0.18, 0.4], [0.18, 0.47]] : [[0.15, 0.395], [0.185, 0.415], [0.185, 0.445], [0.155, 0.468], [0, 0.455]], k.pick(10, 5), (i) => mul(color, L ? 1 : [0.62, 0.92, 1.08, 1.12, 0.95][i]), { bottom: L > 0, cap: L > 0 });
  if (L) { k.turn(PAINT, [[0.16, 0], [0.12, 0.4]], 4, mul(color, 0.75), { cap: false }); return; }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.6, x = Math.cos(a), z = Math.sin(a); k.beam(PAINT, [x * 0.2, 0, z * 0.2], [x * 0.125, 0.41, z * 0.125], 0.05, 0.05, { colors: [mul(color, 0.76), mul(color, 1.04)], end: null, taper: 0.8, r: 0 }); }
  const q = (a) => [Math.cos(a) * 0.172, 0.17, Math.sin(a) * 0.172];
  for (let i = 0; i < 4; i++) k.beam(PAINT, q((i / 4) * TAU + 0.6), q(((i + 1) / 4) * TAU + 0.6), 0.022, 0.035, { colors: [mul(color, 0.8), mul(color, 0.95)], end: null, r: 0 });
}

export function tyre(k, r, h) {
  const L = k.level;
  k.turn(PAINT, L ? [[r * 0.9, 0], [r, h * 0.5], [r * 0.9, h], [r * 0.55, h * 0.95]] : [[r * 0.82, 0], [r * 0.98, h * 0.2], [r * 0.98, h * 0.8], [r * 0.82, h], [r * 0.64, h * 0.95], [r * 0.6, h * 0.75]], k.pick(12, 8, 5), (i) => mul(RUBBER, L ? [0.8, 1.2, 1.45, 1][i] : [0.8, 1.1, 1.3, 1.6, 1.3, 0.7][i]), { cap: false });
}

/** Bays of an upper floor: { kind, x, span, y } and for windows and doors { u, v, w, h, door }. */
function upperBays({ p, G, U }, i) {
  const y = G + (i - 1) * U, e = p.w / 2 - 0.5, kinds = [...p.bays]; if (i % 2 === 0) kinds.reverse();
  const wide = kinds.map((b) => (b === 'b' ? 1.35 : b === 'v' ? 0.45 : 1)), sum = wide.reduce((a, b) => a + b, 0);
  let u = -e;
  return kinds.map((kind, j) => {
    const span = (wide[j] / sum) * 2 * e, x = u + span / 2; u += span;
    if (kind === 'v') return { kind, x, span, y };
    if (kind === 'b') return { kind, x, span, y, u: x, v: y + 1.2, w: Math.min(2.1, span * 0.62), h: 2.24, door: 1 };
    return { kind, x, span, y, u: x, v: y + 1.68, w: Math.min(span - 0.7, kind === 'd' ? 2.5 : 1.7), h: 1.42 };
  });
}

const INSIDE = ['curtain', 'open', 'shelf', 'half', 'blind', 'cafe', 'lamp'];
function upperFloor(k, S, i) {
  const { p, face, Wu } = S, L = k.level, { rng } = k, F = Wu.front, bays = upperBays(S, i);
  bays.forEach((b, j) => {
    const { kind, x, y } = b;
    if (kind === 'v') { if (L < 2) for (let q = 0; q < 4; q++) panel(k, WALL, F, x - 0.17, x + 0.17, y + 0.75 + q * 0.42, y + 1.03 + q * 0.42, 0, 0.05, p.accent, L ? 'f' : 'fudlr'); return; }
    if (kind === 'b') { balcony(k, S, F, b, i); return; }
    // A shallow panel under the window, a hood over it, now and then flowers or shutters.
    const q = rng(), room = (b.span - b.w) / 2 > 0.56, flowers = q < 0.5, inside = q > 0.93 ? 'cat' : INSIDE[Math.floor(rng() * INSIDE.length + i + j) % INSIDE.length];
    if (!L) { const a = x - b.w / 2 + 0.05, c = x + b.w / 2 - 0.05; rect(k, WALL, F, a, c, y + 0.24, y + 0.76, 0.006, mul(mix(p.accent, '#ffffff', 0.3), 0.93), mix(p.accent, '#ffffff', 0.34)); frame(k, WALL, F, a, c, y + 0.24, y + 0.76, 0.05, 0, 0.04, p.trim, { inner: 0.008, bevel: 0.02 }); } else if (L < 2) rect(k, WALL, F, x - b.w / 2, x + b.w / 2, y + 0.2, y + 0.78, 0.02, mix(p.accent, '#ffffff', 0.32));
    window_(k, F, b.u, b.v, b.w, b.h, { frame: face.sash, set: 0.15, wall: p.wall, bars: [b.w > 1.9 ? 2 : 1, 1], hood: p.trim, flowers, sill: p.trim, inside, shutters: room && face.shutters });
  });
}

function balcony(k, S, F, b, floor) {
  const { p, U, face } = S, L = k.level, { rng } = k, { x } = b, y = b.y + (floor < 2 ? 0.1 : 0), w = b.span - 0.3, out = 1.05, a0 = x - w / 2, a1 = x + w / 2, near = k.level;
  window_(k, F, b.u, b.v, b.w, b.h, { frame: face.sash, bars: [1, 1], door: true, set: 0.15, wall: p.wall, inside: rng() < 0.6 ? 'curtain' : 'half' });
  k.rigid(F(x, y, 0), () => {
    balustrade(k, F, a0, a1, y, out, { color: mul(p.accent, 1.02), trim: p.trim, inner: mix(p.accent, p.wall, 0.4), rail: face.rail ? STEEL : null });
    if (L > 1) return;
    if (!L && floor > 1) for (const s of [-1, 1]) { // two corbels carry it, where no sign is in the way
      const u = x + s * (w / 2 - 0.42), P = [[0, -0.62], [0.1, -0.6], [0.2, -0.42], [0.42, -0.2], [0.62, -0.17], [0, -0.17]];
      for (const q of [-1, 1]) { const f = P.map(([o, v]) => F(u + q * 0.09, y + v, o)); k.face(WALL, q > 0 ? f : f.reverse(), mul(p.trim, 0.82)); }
      for (let i = 0; i < 4; i++) k.face(WALL, [F(u - 0.09, y + P[i][1], P[i][0]), F(u + 0.09, y + P[i][1], P[i][0]), F(u + 0.09, y + P[i + 1][1], P[i + 1][0]), F(u - 0.09, y + P[i + 1][1], P[i + 1][0])], mul(p.trim, [0.78, 0.9, 0.86, 0.74][i]));
    }
    const what = (floor + (rng() < 0.5 ? 1 : 0)) % 3;
    if (floor > 1) k.level = Math.max(1, near); // nobody stands close to these
    if ((what < 2 || p.shop === 'inn') && (floor < 2 || !near)) washing(k, F(a0 + 0.15, y + U - 0.5, 0.75), F(a1 - 0.15, y + U - 0.5, 0.75), { n: k.pick(4, 2, 1), drop: 0.8 });
    if (what > 0) (floor < 2 || !near) && flowerBox(k, (u, v, o) => F(u, v, o + out - 0.02), x - w * 0.3, x + w * 0.3, y + (face.rail ? 0.2 : 0.42), 0.3);
    else potted(k, F(a1 - 0.45, y + 0.06, 0.5), 'tree', 0.95);
    k.level = near;
  });
}

/** Air conditioner on a wall: a fan behind a ring, a hose, two brackets. */
export function aircon(k, at, u, v) {
  panel(k, PAINT, at, u - 0.43, u + 0.43, v, v + 0.6, 0.08, 0.42, '#f1efe6', k.level ? 'fu' : 'fudlr', 0.04);
  if (k.level) return;
  const disc = (r, o, c, n = 10) => k.face(PAINT, Array.from({ length: n }, (_, i) => at(u - 0.12 + Math.cos((i / n) * TAU) * r, v + 0.3 + Math.sin((i / n) * TAU) * r, o)), mul(c, 1));
  disc(0.25, 0.423, '#dfe3df'); disc(0.225, 0.427, '#4f6066');
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + 0.3, q = (r, t) => at(u - 0.12 + Math.cos(a + t) * r, v + 0.3 + Math.sin(a + t) * r, 0.431); k.face(PAINT, [q(0.05, 0), q(0.21, -0.12), q(0.21, 0.42), q(0.05, 0.7)], [mul('#8f9ea3', 1), mul('#8f9ea3', 1), mul('#6d7d83', 1), mul('#6d7d83', 1)]); }
  disc(0.06, 0.436, '#dfe5e4', 8);
  for (let i = 0; i < 4; i++) rect(k, PAINT, at, u + 0.2, u + 0.37, v + 0.14 + i * 0.09, v + 0.17 + i * 0.09, 0.423, '#c2c6c0');
  for (const s of [-0.3, 0.3]) panel(k, METAL, at, u + s - 0.03, u + s + 0.03, v - 0.07, v, 0, 0.44, '#9aa5a6', 'fdlr', 0);
  k.rod(PAINT, [at(u + 0.42, v + 0.12, 0.2), at(u + 0.5, v + 0.05, 0.16), at(u + 0.52, v - 0.25, 0.05), at(u + 0.5, v - 1.1, 0.05)], 0.03, 0.03, { sides: 4, caps: [false, false], colors: ['#cfc9ba', '#f3efe4'] });
}

/** Everything on a side or back wall: windows, pipes, boxes, patches, creepers. */
function plainSide(k, S, name, list) {
  const { p, W, Wu, G, top, face } = S, at = W[name], up = Wu[name], L = k.level, { rng } = k, h = at.half, back = name === 'back', f = name === 'left' ? 1 : -1;
  if (p.mural && name === 'right') return;
  list.forEach((q, i) => {
    const inside = q.transom ? '' : INSIDE[(i * 3 + (back ? 1 : 0) + p.floors + Math.floor(rng() * 2)) % INSIDE.length], plain = back || q.floor > 1;
    window_(k, q.floor ? up : at, q.u, q.v, q.w, q.h, { frame: face.sash, set: 0.15, wall: p.side, inside, sill: p.trim, hood: q.hood ? p.trim : null, bars: [1, q.transom ? 0 : 1], ...(plain && inside === 'open' ? { inside: 'curtain' } : {}), shutters: !back && q.floor === 1 && q.w > 1 ? face.shutters : null });
    if (back && q.floor === 1 && q.u > 0 && p.floors === 2) aircon(k, up, q.u - 0.1, q.v - 1.68);
    if (q.floor && !back && q.w > 1 && (p.floors !== 3 || q.floor < 2) && (q.floor + (f > 0 ? 1 : 0)) % 2) aircon(k, up, q.u - Math.sign(q.u) * 0.15, q.v - 1.68);
  });
  if (L > 1) return;
  // Down pipe with a funnel at the back corner.
  const u = back ? h - 0.42 : -f * (h - 0.34);
  if (!L) {
    k.rod(PAINT, [up(u, S.crown - 0.42, 0.1), up(u, G + 0.2, 0.1), at(u, G - 0.35, 0.1), at(u, 0.3, 0.1), at(u, 0.14, 0.26)], 0.062, 0.062, { sides: 6, colors: [mul(p.trim, 0.78), mul(p.trim, 0.98)], caps: [false, false] });
    for (const v of [0.75, 2.6]) panel(k, METAL, at, u - 0.09, u + 0.09, v, v + 0.07, 0, 0.18, '#aeb8b8', 'fulr', 0);
    panel(k, PAINT, up, u - 0.14, u + 0.14, S.crown - 0.55, S.crown - 0.37, 0, 0.24, mul(p.trim, 0.95), 'fudlr', 0.04);
  }
  if (back) {
    backDoor(k, S, at, h > 5 ? -h * 0.02 : 0);
    if (!L && h > 3.9) { panel(k, PAINT, at, 0.72, 1.14, 1.35, 1.95, 0, 0.16, '#c9d2cf'); rect(k, GLASS, at, 0.8, 1.06, 1.62, 1.82, 0.165, PANE[0], PANE[1]); }
    if (p.floors !== 3 && (p.shop === 'store' || p.floors > 2)) vine(k, at, -h + 1.3, 0.1, top * 0.7, 1.2, { avoid: list.map((q) => { const [a, b, c, d] = hole(q); return [a - 0.12, b + 0.12, c - 0.2, d + 0.08]; }), size: 0.36 });
    return;
  }
  // Between the pipe and the front: a meter box with its conduit, bricks where the plaster fell, a mended place.
  const flip = f > 0 ? 1 : -1, stairs = p.stairs === (name === 'left' ? -1 : 1);
  if (!stairs) {
    if (p.floors < 3 || f > 0) bricks(k, at, -flip * h * 0.4, DADO + 0.04, 2.3, 0.86, p.side, f > 0 ? 0 : 1);
    if (!L) {
      const x = -flip * h * 0.02;
      panel(k, PAINT, at, x - 0.24, x + 0.24, 1.4, 2.05, 0, 0.17, '#dfe3dc', 'fudlr', 0.035); rect(k, GLASS, at, x - 0.13, x + 0.13, 1.72, 1.92, 0.174, PANE[0], PANE[1]); panel(k, PAINT, at, x - 0.13, x + 0.13, 1.5, 1.58, 0.17, 0.185, p.accent, 'fud', 0);
      k.rod(PAINT, [at(x, 2.05, 0.06), at(x, G - 0.2, 0.06)], 0.025, 0.025, { sides: 5, colors: ['#b9c0bb', '#e6e9e2'], caps: [false, false] });
    }
  }
  if (!L && p.floors === 2) { vent(k, up, flip * h * 0.8, G + 2.45, 0.42, 0.32); }
  if (name === 'right' && p.floors === 2 && p.shop !== 'store') vine(k, at, h * 0.68, 0.05, G + 1.5, 1.25, { bloom: '#f3b6c6', avoid: list.map((q) => { const [a, b, c, d] = hole(q); return [a - 0.12, b + 0.12, c - 0.2, d + 0.3]; }) }); // the open side of the row
}

/** Kitchen door at the back in a surround of its own, a little steel roof on brackets, a step, a gas bottle and a bucket. */
function backDoor(k, S, at, x) {
  const { p } = S, L = k.level, { rng } = k, c = mul(rich(p.accent, 1.05), 0.92), w = 0.46, o = 0.13;
  if (L) { rect(k, PAINT, at, x - w - 0.1, x + w + 0.1, 0, 2.2, 0.13, p.trim); rect(k, PAINT, at, x - w, x + w, 0, 2.08, 0.15, mul(c, 0.8), c); }
  else {
    panel(k, WALL, at, x - w - 0.14, x + w + 0.14, -0.2, 2.24, 0, o, p.trim, 'fulr', 0.03);
    rect(k, PAINT, at, x - w, x + w, 0.12, 2.08, o + 0.004, mul(c, 0.5));
    for (let i = 0; i < 4; i++) cushion(k, PAINT, at, lerp(x - w, x + w, i / 4) + 0.01, lerp(x - w, x + w, (i + 1) / 4) - 0.01, 0.14, 2.06, o + 0.022, mul(c, rng.range(0.92, 1.1)), { lean: 0.4 });
    for (const v of [0.45, 1.62]) panel(k, PAINT, at, x - w + 0.03, x + w - 0.03, v, v + 0.12, o + 0.02, o + 0.05, mul(c, 1.05), 'fud', 0);
    k.ball(PAINT, at(x + w - 0.11, 1.06, o + 0.06), [0.07, 0.07, 0.07], '#d9a94f', { sides: 6, rows: 1 });
    panel(k, STONE, at, x - w - 0.3, x + w + 0.3, -0.4, 0.12, 0, 0.62, '#cfc6b4', 'fulr', 0.03);
    k.at(at(x - w - 0.52, 0, 0.36), {}, () => { k.turn(PAINT, [[0.15, 0], [0.17, 0.06], [0.17, 0.46], [0.13, 0.56], [0.06, 0.6], [0.06, 0.7], [0, 0.71]], 8, (i) => mul('#4f8fb8', [0.7, 0.9, 1.05, 1.12, 0.9, 0.8, 1][i])); });
    k.at(at(x + w + 0.5, 0, 0.36), {}, () => { k.turn(PAINT, [[0.13, 0], [0.19, 0.31], [0.16, 0.29], [0.13, 0.1]], 8, (i) => mul('#e06a4c', [0.75, 1.12, 0.7, 0.45][i]), { cap: false }); });
  }
  ribbed(k, PAINT, at(x - 0.95, 2.36, 0.95), at(x + 0.95, 2.36, 0.95), at(x - 0.95, 2.66, 0.02), at(x + 0.95, 2.66, 0.02), mix(p.accent, p.trim, 0.12), { step: 0.38, rib: 0.04, thick: 0.05 });
  if (!L) for (const s of [-0.75, 0.75]) k.beam(PAINT, at(x + s, 2.02, 0.03), at(x + s, 2.38, 0.8), 0.045, 0.045, { colors: ['#aeb8b8', STEEL], end: null });
}

/** The head of the front: a shaped parapet, or a strip of roof tiles over the top windows. */
function crest(k, S) {
  const { p, face, eu, zu, crown } = S, L = k.level, t = 0.24, F = S.Wu.front, kind = p.cap ? 'low' : face.crest;
  if (kind === 'low') return;
  if (kind === 'eave') { // short roof on the parapet, a little higher at its ends
    const out = 0.62, w = eu + 0.3, y = (u, s) => crown + 0.16 + 0.42 * (1 - s) + 0.14 * Math.abs(u / w) ** 3, P = (u, s, up = 0) => F(u, y(u, s) + up, lerp(-0.42, out, s)), c = [mul(p.accent, 0.72), mul(p.accent, 0.98)], n = k.pick(4, 2, 1);
    for (let i = 0; i < n; i++) { const a = lerp(-w, w, i / n), b = lerp(-w, w, (i + 1) / n); k.face(CLAY, [P(a, 1), P(b, 1), P(b, 0), P(a, 0)], [c[1], c[1], c[0], c[0]]); if (L < 2) { k.face(WALL, [P(a, 0.1, -0.16), P(b, 0.1, -0.16), P(b, 1, -0.1), P(a, 1, -0.1)], mul(p.trim, 0.62)); k.face(WALL, [P(a, 1, -0.1), P(b, 1, -0.1), P(b, 1, 0), P(a, 1, 0)], mul(p.trim, 0.94)); } k.face(CLAY, [P(b, 0, -0.5), P(a, 0, -0.5), P(a, 0), P(b, 0)], c[0]); }
    if (L > 1) return;
    const m = k.pick(Math.round((w * 2) / 0.5), 9);
    for (let i = 0; i <= m; i++) { const u = lerp(-w + 0.08, w - 0.08, i / m); tileRun(k, [P(u, 1.03, 0.02), P(u, 0, 0.02)], [1, 0, 0], k.pick(0.09, 0.13), mul(p.accent, k.rng.range(0.9, 1.08)), { disc: 1 }); }
    for (let i = 0; i < k.pick(4, 2); i++) { const N = k.pick(4, 2), a = lerp(-w, w, i / N), b = lerp(-w, w, (i + 1) / N); k.beam(CLAY, P(a, 0, 0.08), P(b, 0, 0.08), 0.2, 0.22, { colors: c, end: c[1], r: 0.05 }); }
    for (const s of [-1, 1]) { const f = [P(s * w, 1, -0.1), P(s * w, 0.1, -0.16), P(s * w, 0, 0.1), P(s * w, 1, 0.02)]; k.face(WALL, s > 0 ? f : f.reverse(), mul(p.trim, 0.9)); }
    return;
  }
  // Outline over the coping, from left to right.
  const q = eu * 0.62, arch = (w, h, n) => Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * (1 - i / n); return [Math.cos(a) * w, Math.sin(a) ** 0.8 * h]; });
  const line = { step: [[-q, 0], [-q, 0.36], [-q * 0.5, 0.36], [-q * 0.5, 0.78], [q * 0.5, 0.78], [q * 0.5, 0.36], [q, 0.36], [q, 0]], arch: arch(q, 0.86, k.pick(10, 5, 3)), horns: [[-eu, 0], [-eu, 0.62], [-eu * 0.78, 0.62], [-eu * 0.6, 0.3], [-eu * 0.3, 0.3], [-eu * 0.22, 0.84], [eu * 0.22, 0.84], [eu * 0.3, 0.3], [eu * 0.6, 0.3], [eu * 0.78, 0.62], [eu, 0.62], [eu, 0]] }[kind];
  const y0 = crown + 0.12, paint = weathered(p.wall, { top: crown + 0.6, seed: 9, foot: 0 });
  for (let i = 0; i + 1 < line.length; i++) { // front and back in strips down to the coping, a fat rim on top
    const [a, b] = [line[i], line[i + 1]];
    if (Math.abs(a[0] - b[0]) > 1e-3) for (const s of [1, -1]) { const o = s > 0 ? 0 : -t, f = [F(a[0], y0, o), F(b[0], y0, o), F(b[0], y0 + b[1], o), F(a[0], y0 + a[1], o)], c = f.map(([x, y]) => mul(paint(x, y), s > 0 ? 1 : 0.8)); k.face(WALL, s > 0 ? f : f.reverse(), s > 0 ? c : c.reverse()); }
    if (L > 1) { k.face(WALL, [F(a[0], y0 + a[1], 0.05), F(b[0], y0 + b[1], 0.05), F(b[0], y0 + b[1], -t), F(a[0], y0 + a[1], -t)], p.accent); continue; }
    const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d), n = [-d[1] / l, d[0] / l], prof = L ? [[0.07, -0.02, 0, 1], [0.07, 0.1, 0.5, 0.6], [-t - 0.05, 0.1, 0, -1]] : [[0.02, -0.06, -0.5, 0.6], [0.08, 0, 0, 1], [0.08, 0.08, 0.7, 0.7], [0.01, 0.13, 1, 0.1], [-t - 0.05, 0.13, 1, -0.2], [-t - 0.05, -0.02, 0, -1]];
    const row = [a, b].map(([x, y], e) => { const g = line[e ? i + 2 : i - 1], along = (e ? 1 : -1) * 0.06 * (!g || Math.abs((g[0] - x) * d[1] - (g[1] - y) * d[0]) > 0.02 ? 1 : 0); return prof.map(([o, up, nu, no]) => k.vn(F(x + n[0] * up + (d[0] / l) * along, y0 + y + n[1] * up + (d[1] / l) * along, o), mul(p.accent, 1 + 0.12 * nu * n[1]), F(n[0] * nu, n[1] * nu, no).map((v, j) => v - F(0, 0, 0)[j]))); });
    for (let j = 0; j + 1 < prof.length; j++) k.out(WALL, [row[0][j], row[1][j], row[1][j + 1], row[0][j + 1]]);
  }
  if (L < 2) { const y = y0 + (kind === 'step' ? 0.4 : 0.42); k.at(F(0, y, 0.01), { rx: Math.PI / 2 }, () => k.turn(PAINT, L ? [[0.27, 0], [0.25, 0.05]] : [[0.29, 0], [0.29, 0.03], [0.25, 0.06], [0.21, 0.05], [0.2, 0.025]], k.pick(16, 7), (i) => mul(L ? p.accent : i > 3 ? p.second : p.accent, [0.85, 1, 1.12, 0.9, 1][i]))); }
}

/** Life on the flat roof: parapet, stair house, solar water heater, tank, washing, vegetables. */
function roofTerrace(k, S) {
  const { p, top, crown, face, eu: e, zu: z, Wu: W } = S, L = k.level, { rng } = k, t = 0.2, floor = '#d79a76', fl = mul(L ? mix(floor, p.side, 0.3) : floor, 0.95), inn = mul(p.side, 0.86), cheap = Math.max(1, L);
  k.sheet(CLAY, k.pick(3, 2, 1), k.pick(3, 2, 1), (u, v) => ({ p: [lerp(-e, e, u), top, lerp(z, -z, v)], c: fl }), { smooth: false });
  for (const at of [W.front, W.back, W.left, W.right]) { const h = at.half - (L > 1 ? 0 : t), o = L > 1 ? -0.02 : -t; k.face(WALL, [at(h, top, o), at(-h, top, o), at(-h, crown + 0.02, o), at(h, crown + 0.02, o)], [mul(inn, 0.8), mul(inn, 0.8), inn, inn]); }
  if (L < 2) belt(k, WALL, plan(e, z, L ? 0 : ROUND), crown, L ? [[0.18, 0], [0.18, 0.14], [-0.24, 0.16]] : [[0.13, -0.02], [0.2, 0.03], [0.19, 0.12], [0.1, 0.17], [-0.25, 0.17], [-0.25, 0.02]], mix(p.accent, p.trim, 0.1), { closed: true });
  crest(k, S);
  // Stair house at the back, with a coloured roof of its own.
  const sw = Math.min(3, p.w * 0.42), sd = 2.9, sx = -e + sw / 2 + 0.05, sz = -z + sd / 2 + 0.05, sh = 2.45, hut = walls(sw, sd), H = (f) => (u, v, o) => { const q = f(u, v, o); return [q[0] + sx, q[1] + top, q[2] + sz]; };
  for (const n of ['front', 'right', 'left', 'back']) skin(k, WALL, H(hut[n]), -hut[n].half, hut[n].half, 0, sh, weathered(p.wall, { top: sh, foot: 0, hang: [{ v: sh, reach: 0.8, dark: 0.3 }] }), { vs: L ? [] : [sh - 0.5], step: 3 });
  const roof = mul(p.accent, 0.96), g = 0.34, w = sw / 2 + g, d = sd / 2 + g, y = top + sh;
  if (face.hut === 'flat') k.box(WALL, [sx, y + 0.1, sz], [sw + 0.6, 0.22, sd + 0.6], roof, { faces: L > 1 ? 'xXYZz' : 'xXyYzZ', r: L ? 0 : 0.07 });
  else if (face.hut === 'shed') { ribbed(k, PAINT, [sx - w, y - 0.02, sz + d], [sx + w, y - 0.02, sz + d], [sx - w, y + 0.75, sz - d], [sx + w, y + 0.75, sz - d], roof, { step: 0.6 }); k.face(WALL, [[sx + sw / 2, y, sz - sd / 2], [sx - sw / 2, y, sz - sd / 2], [sx - sw / 2, y + 0.62, sz - sd / 2], [sx + sw / 2, y + 0.62, sz - sd / 2]], p.wall); for (const s of [-1, 1]) { const f = [[sx + s * sw / 2, y, sz + sd / 2], [sx + s * sw / 2, y, sz - sd / 2], [sx + s * sw / 2, y + 0.62, sz - sd / 2]]; k.face(WALL, s > 0 ? f : f.reverse(), mul(p.wall, 0.95)); } } else {
    for (const s of [-1, 1]) ribbed(k, CLAY, s > 0 ? [sx + w, y - 0.12, sz + d] : [sx - w, y - 0.12, sz - d], s > 0 ? [sx + w, y - 0.12, sz - d] : [sx - w, y - 0.12, sz + d], s > 0 ? [sx, y + 0.85, sz + d] : [sx, y + 0.85, sz - d], s > 0 ? [sx, y + 0.85, sz - d] : [sx, y + 0.85, sz + d], roof, { step: 0.5, rib: 0.07 });
    for (const s of [-1, 1]) { const f = [[sx - sw / 2, y, sz + s * sd / 2], [sx + sw / 2, y, sz + s * sd / 2], [sx, y + 0.75, sz + s * sd / 2]]; k.face(WALL, s > 0 ? f : f.reverse(), p.wall); }
    if (L < 2) k.beam(CLAY, [sx, y + 0.88, sz + d + 0.05], [sx, y + 0.88, sz - d - 0.05], 0.2, 0.16, { colors: [mul(roof, 0.8), roof], end: roof, r: 0.05 });
  }
  if (L < 2) { const D = H(hut.front); rect(k, PAINT, D, -0.42, 0.42, 0, 2, 0.02, mul(p.accent, 0.6), mul(p.accent, 0.85)); if (!L) frame(k, PAINT, D, -0.42, 0.42, 0, 2, 0.07, 0, 0.06, p.trim, { inner: 0.02, foot: false }); }
  k.level = cheap; // from here on seen from below or from far away
  if (p.heater) k.rigid([e * 0.3, top, -z + 1], () => heater(k, [sx + sw / 2 + 1.35, top + (p.garden > 1 ? 0 : 0.45), -z + 1.15], p.w > 9.5 ? 2 : 1));
  if (p.tank) { const f = face.hut === 'flat', c = f ? [sx, y + 0.2, sz] : [e - 1.1, top + 0.9, -z + 1.3]; k.rigid(c, () => k.at(c, {}, () => { // steel tank on the hut or on a stand of its own
    k.turn(METAL, L > 1 ? [[0.62, 0.12], [0.66, 1.05], [0.14, 1.32]] : [[0.62, 0.1], [0.67, 0.18], [0.67, 1.0], [0.62, 1.12], [0.45, 1.24], [0.18, 1.3], [0.16, 1.38]], L ? k.pick(12, 8, 5) : 12, (i) => mul(STEEL, [0.78, 0.95, 1.04, 1.1, 1.12, 0.95, 1.05][i]));
    if (!f && L < 2) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.beam(METAL, [a * 0.45, -0.9, b * 0.45], [a * 0.4, 0.14, b * 0.4], 0.07, 0.07, { colors: ['#8d9a9c', '#b9c4c4'], end: null });
  })); }
  if (face.shed) { // blue steel roof over half of the terrace
    const x0 = -e + 0.5, x1 = e * 0.25, z0 = z - 0.45, z1 = -0.4, a = top + 2.35, b = top + 2.95; k.level = L;
    ribbed(k, PAINT, [x0 - 0.3, a, z0 + 0.3], [x1 + 0.3, a, z0 + 0.3], [x0 - 0.3, b, z1 - 0.2], [x1 + 0.3, b, z1 - 0.2], '#4a90c0', { step: 0.7, rib: 0.07 });
    if (L < 2) for (const x of [x0, x1]) for (const [q, y1] of [[z0, a], [z1, b]]) k.beam(PAINT, [x, top, q], [x, y1 + 0.02, q], 0.09, 0.09, { colors: [STEEL, '#f3f6f5'], end: null });
    k.level = cheap;
  }
  if (p.laundry && L < 2 && face.crest !== 'eave') {
    const a = [e * 0.3, top + 2.15, z - 0.8], b = [e - 0.4, top + 2.15, z - 1.2]; k.level = L;
    for (const q of [a, b]) { k.beam(PAINT, [q[0], top, q[2]], [q[0], q[1] + 0.05, q[2]], 0.055, 0.055, { colors: [STEEL, '#f3f6f5'], end: null }); k.beam(PAINT, [q[0], q[1], q[2] - 0.4], [q[0], q[1], q[2] + 0.4], 0.05, 0.05, { colors: [STEEL, '#f3f6f5'] }); }
    k.level = cheap; washing(k, a, b, { n: 3, drop: 1.1, colors: ['#fdf8ea', '#f4b9a8', '#8cc3dc', '#f6d97e', '#b7dba4', '#fdf8ea'] });
  }
  if (p.garden) {
    if (L < 2 && p.floors < 3) for (let i = 0; i < 2; i++) potted(k, [lerp(-e + 0.75, e * 0.1, i), top, z - 0.55], i % 2 ? 'tree' : 'box', 1.1);
    if (p.garden > 1) { // pergola with a gourd vine
      const x0 = -e + 0.6, x1 = e * 0.05, z0 = z - 3, z1 = z - 0.5, y = top + 2.15;
      if (L < 2) for (const x of [x0, x1]) for (const q of [z0, z1]) k.beam(WOOD, [x, top, q], [x, y, q], 0.1, 0.1, { colors: ['#a9764a', '#c99a63'], end: null });
      for (let i = 0; i < k.pick(4, 1, 1); i++) { const s = L > 1 ? [x1 - x0, 0.5, z1 - z0] : [rng.range(1.1, 1.6), rng.range(0.4, 0.55), rng.range(0.9, 1.3)]; shrub(k, L > 1 ? [(x0 + x1) / 2, y - 0.1, (z0 + z1) / 2] : [lerp(x0, x1, rng()), y - 0.14, lerp(z0, z1, rng())], s, LEAVES[i % 3], { leaves: 9, size: 0.3, sides: 8 }); }
    }
  }
  k.level = L;
  if (p.cap) { // hat of glazed tiles over the parapet
    const out = 0.75, y0 = crown - 0.1, y1 = crown + 0.62, c = { step: 0.9, rib: 0.12, under: true, thick: 0.09 };
    for (const at of [W.front, W.left, W.right, W.back]) ribbed(k, CLAY, at(-at.half - out, y0, out), at(at.half + out, y0, out), at(-at.half + 0.1, y1, -0.1), at(at.half - 0.1, y1, -0.1), p.cap, c);
    if (L < 2) for (const at of [W.front, W.left, W.right, W.back]) k.beam(CLAY, at(-at.half + 0.1, y1 + 0.04, -0.1), at(at.half - 0.1, y1 + 0.02, -0.1), 0.3, 0.34, { colors: [mul(p.cap, 0.8), p.cap], end: null, r: 0.08 });
    if (!L) for (const [s, q] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.rod(CLAY, [[s * (e + out), y0 + 0.06, q * (z + out)], [s * (e - 0.1), y1 + 0.08, q * (z - 0.1)]], 0.11, 0.11, { sides: 8, colors: [mul(p.cap, 0.8), mul(p.cap, 1.08)], end: mul(p.cap, 1.15) });
  }
}

/** Solar water heater: n sets of dark glass tubes under a steel drum. */
export function heater(k, p, n = 1) {
  const L = k.level;
  k.at(p, {}, () => {
    for (let s = 0; s < n; s++) {
      const x = s * 2.05, w = 1.75, y0 = 0.28, y1 = 1.28, z0 = 0.75, z1 = -0.35, P = (u, t, o = 0) => [x + (u - 0.5) * w, lerp(y0, y1, t) + o * 0.74, lerp(z0, z1, t) + o * 0.67];
      k.face(PAINT, [P(0, 0), P(1, 0), P(1, 1), P(0, 1)], [mul('#22384f', 1), mul('#22384f', 1), mul('#3d6186', 1), mul('#3d6186', 1)]);
      if (!L) for (let i = 0; i < 7; i++) k.rod(GLAZE, [P((i + 0.5) / 7, 0, 0.03), P((i + 0.5) / 7, 1, 0.03)], 0.08, 0.08, { sides: 5, colors: ['#1f3a5c', '#5f8fc0'], caps: [false, false] });
      drum(k, METAL, [x - w * 0.54, y1 + 0.2, z1 - 0.02], [x + w * 0.54, y1 + 0.2, z1 - 0.02], 0.27, '#e9efef', k.pick(12, 6, 4));
      if (L > 1) continue;
      for (const u of [0.04, 0.96]) { k.beam(METAL, [P(u, 0)[0], 0, z0], P(u, 0), 0.05, 0.05, { colors: [STEEL, STEEL], end: null }); k.beam(METAL, [P(u, 0)[0], 0, z1 - 0.1], P(u, 1), 0.05, 0.05, { colors: [STEEL, STEEL], end: null }); if (!L) k.beam(METAL, P(u, 0, -0.03), P(u, 1, -0.03), 0.06, 0.05, { colors: [STEEL, STEEL], end: null }); }
    }
  });
}

/** Flight of concrete steps up the side of the house to the first floor. */
function outerStairs(k, S) {
  const { p, G } = S, L = k.level, x = p.stairs * (p.w / 2 + 0.62), z0 = p.d / 2 - 0.6, run = 5.6, n = k.pick(14, 6, 1), c = mul(CONCRETE, 1.04);
  for (let i = 0; i < n; i++) {
    const y = ((i + 1) / n) * G, z = z0 - (i / n) * run, b = run / n, low = Math.max(-0.7, y - 1.1);
    if (L > 1) { const P = (q, w, v) => [x + q * 0.6, w, v]; k.face(WALL, [P(-1, 0, z0), P(1, 0, z0), P(1, G, z0 - run), P(-1, G, z0 - run)], c); for (const s of [-1, 1]) { const f = [P(s, -0.7, z0), P(s, 0, z0), P(s, G, z0 - run), P(s, G - 1.2, z0 - run)]; k.face(WALL, s < 0 ? f : f.reverse(), mul(c, 0.86)); } continue; }
k.box(WALL, [x, (y + low) / 2, z - b / 2], [1.2, y - low, b * 1.02], c, { faces: 'Y', tone: [1.06, 0.84], vary: 0.01, r: 0 });
    k.face(WALL, [[x - 0.6, y - G / n, z], [x + 0.6, y - G / n, z], [x + 0.6, y, z], [x - 0.6, y, z]], [mul(c, 0.78), mul(c, 0.78), c, c]);
    const foot = (t) => Math.max(-0.7, t * G - 0.55), q0 = foot(i / n), q1 = foot((i + 1) / n), dark = mul(c, 0.8), lit = mul(c, 0.96); // solid sides over a straight slope
    for (const s of [-1, 1]) { const f = [[x + s * 0.6, q0, z], [x + s * 0.6, q1, z - b], [x + s * 0.6, y, z - b], [x + s * 0.6, y, z]]; k.face(WALL, s > 0 ? f : f.reverse(), s > 0 ? [dark, dark, lit, lit] : [lit, lit, dark, dark]); }
    if (q1 > 0) k.face(WALL, [[x - 0.6, q1, z - b], [x + 0.6, q1, z - b], [x + 0.6, q0, z], [x - 0.6, q0, z]], mul(c, 0.6));
  }
  if (L > 1) return;
  k.box(WALL, [x, G - 0.12, z0 - run - 0.65], [1.2, 0.24, 1.3], c, { faces: 'xXyYzZ' });
  const o = x + p.stairs * 0.55; // rail on the outer side
  const m = k.pick(8, 1);
  for (let i = 0; i < m; i++) { const a = [o, (i / m) * G, z0 - (i / m) * run], b = [o, ((i + 1) / m) * G, z0 - ((i + 1) / m) * run]; k.beam(PAINT, [a[0], a[1] + 1.05, a[2]], [b[0], b[1] + 1.05, b[2]], 0.07, 0.07, { colors: [mul(p.accent, 0.9), p.accent], end: null }); if (!L) k.beam(PAINT, [a[0], a[1], a[2]], [a[0], a[1] + 1.05, a[2]], 0.046, 0.046, { colors: [STEEL, STEEL], end: null }); }
}

// ------------------------------------------------------------------ old houses: plaster, timber, grey tiles

const TIMBER = (p) => [mul(p.timber, 0.8), mul(p.timber, 1.2)];

/** Leaf of a lattice door or window: a raised frame, pale paper behind crossed bars, a carved panel at the foot. */
export function lattice(k, at, u0, u1, v0, v1, o, color, { foot = 0.32, cells = [3, 5] } = {}) {
  const f = 0.055, m = lerp(v0, v1, foot), c = col(color), L = k.level, low = foot > 0.1 ? m + f : v0 + f;
  rect(k, WOOD, at, u0, u1, v0, v1, o, mul(c, 0.82), mul(c, 0.96));
  rect(k, GLASS, at, u0 + f, u1 - f, low, v1 - f, o + 0.012, mul('#eec680', 0.95), mul('#fff0cc', 1));
  if (L) return;
  const b = (a0, a1, b0, b1) => rect(k, WOOD, at, a0, a1, b0, b1, o + 0.03, mul(c, 1), mul(c, 1.1));
  for (let i = 1; i < cells[0]; i++) { const u = lerp(u0 + f, u1 - f, i / cells[0]); b(u - 0.011, u + 0.011, low, v1 - f); }
  for (let i = 1; i < cells[1]; i++) { const v = lerp(low, v1 - f, i / cells[1]); b(u0 + f, u1 - f, v - 0.011, v + 0.011); }
  { const y = low, q = 0.02, F0 = (e, w) => [at(u0 + f + e, y + e, o + w), at(u1 - f - e, y + e, o + w), at(u1 - f - e, v1 - f - e, o + w), at(u0 + f + e, v1 - f - e, o + w)], A = F0(-f, 0.05), B = F0(0, 0.055), C = F0(q, 0.012); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; k.face(WOOD, [A[i], A[j], B[j], B[i]], mul(c, [0.98, 1.04, 1.1, 1.04][i])); k.face(WOOD, [B[i], B[j], C[j], C[i]], mul(c, [1.05, 0.7, 0.6, 0.7][i])); } }
  if (foot > 0.1) { { rect(k, WOOD, at, u0 + f * 1.3, u1 - f * 1.3, v0 + f * 1.3, m - f * 0.4, o + 0.006, mul(c, 0.7)); rect(k, WOOD, at, u0 + f * 1.8, u1 - f * 1.8, v0 + f * 1.8, m - f * 0.9, o + 0.02, mul(c, 1.05), mul(c, 1.2)); }; }
}

/** White gable wall under a roof line y(u), weathered. */
function gableWall(k, at, half, y, paint, holes = []) {
  const e = y(half), n = k.pick(8, 2, 2), m = k.pick(2, 1);
  if (holes.length) skin(k, WALL, at, -half, half, -0.7, e, paint, { holes, vs: [0, 0.85], step: 2.4 }); else wall(k, WALL, at, -half, half, -0.7, e, paint);
  k.sheet(WALL, n, m, (s, t) => { const u = lerp(-half, half, s), v = lerp(e, y(u), t); return { p: at(u, v, 0), c: paint(u, v) }; }, { smooth: false });
}

function oldHouse(k, params) {
  const S = houseShape(params), { p, G, U, top } = S, L = k.level, { rng } = k, e = p.w / 2, z = p.d / 2, W = walls(p.w, p.d), F = W.front;
  p.timber = '#' + mix(p.timber, '#b8743f', 0.3).getHexString(); // oiled, honey-coloured where the light falls on it
  const over = 0.85, eave = top + 0.08, rise = (z + over) * 0.56, ridge = eave + rise, white = mix(p.wall, '#ffcf86', 0.2), c = TIMBER(p), stepped = p.gable === 'stepped';
  const gableY = (q) => ridge - rise * (Math.abs(q) / (z + over)) - 0.12, head = gableY(z) + 0.05; // up to the roof behind the eaves
  // Plaster box with gables.
  const n = Math.max(3, Math.round(p.w / 2.9)) | 1, step = p.w / n, tea = p.shop === 'tea', red = tea ? '#a8452f' : mul(p.timber, 1.25);
  const wins = []; // windows of the front: between the posts, except the door and the lattice leaves
  for (let f = 0; f < p.floors; f++) for (let i = 0; i < n; i++) if (!((tea && !f) || (p.gallery && f) || (i === n >> 1 && !f))) wins.push({ i, u: -e + (i + 0.5) * step, v: (f ? G + (f - 1) * U : 0) + 1.62, w: Math.min(1.45, step - 0.8), h: 1.24 });
  const rear = [-0.5, 0.5].flatMap((s) => Array.from({ length: p.floors }, (_, f) => ({ u: s * p.w * 0.5, v: (f ? G + (f - 1) * U : 0) + 1.65, w: 1.15, h: 1.1 })));
  for (const [at, side] of [[F, 'front'], [W.back, 'back']]) {
    const list = side === 'front' ? wins : rear, upper = p.floors > 1 && side === 'front' && p.gallery;
    const hang = [{ v: upper ? G - 0.1 : head, reach: 1.0, dark: 0.34 }, ...list.map((q) => ({ u0: q.u - q.w / 2 - 0.1, u1: q.u + q.w / 2 + 0.1, v: q.v - q.h / 2 - 0.12, reach: 0.5, dark: 0.18 }))];
    skin(k, WALL, at, -e, e, -0.7, upper ? G : head, weathered(white, { top: head, seed: 3, hang, life: 1.6 }), { holes: list.map(hole), vs: [0, 0.85, ...shadeRows(hang.slice(0, 1))], step: 2.8 });
    if (upper) rect(k, WOOD, at, -e, e, G, head, 0, mul(p.timber, 1), mul(p.timber, 1.25));
  }
  const gw = { v: p.floors > 1 ? G + (top - G) * 0.52 : 1.78, w: Math.min(1.1, z * 0.45 - 0.55), h: p.floors > 1 ? 1.2 : 1.0 }, sw = [-1, 1].map((s) => ({ u: s * z * 0.45, v: top - 0.9, w: 0.7, h: 0.8 }));
  for (const [i, at] of [W.left, W.right].entries()) gableWall(k, at, z, gableY, weathered(white, { top: ridge, seed: 6 + i, life: 1.6 }), (stepped ? sw : [{ ...gw, u: z * 0.225 * (i ? -1 : 1) }]).map(hole));
  const gap = step / 2 - 0.16; // the skirting stops at the door
  for (const [at, a, b] of [[F, -e - 0.07, -gap], [F, gap, e + 0.07], ...[W.back, W.left, W.right].map((w) => [w, -w.half - 0.07, w.half + 0.07])]) if (L < 2) { if (!L) fieldStones(k, at, a, b, -0.2, at === F ? 0.46 : 0.74, at === W.back ? 3.2 : at !== F ? 2.5 : p.gallery ? 2.3 : 1.5); else panel(k, STONE, at, a, b, -0.7, at === F ? 0.46 : 0.74, 0, 0.1, '#b0a897', 'fulr'); }
  tiledRoof(k, { hx: e + (stepped ? -0.1 : 0.6), hz: z + over, step: p.w > 12 ? 0.62 : 0.58, eave, ridge, colors: p.roofTiles, ends: !stepped, lift: stepped ? 0 : 0.28, timber: mix(p.timber, '#a9764a', 0.35) });
  if (stepped) steppedGables(k, p, { e, z, ridge, rise, over, white });
  else if (L < 2) for (const at of [W.left, W.right]) { // exposed frame in the gable
    const out = at(0, 0, 1).map((a, i) => a - at(0, 0, 0)[i]);
    if (!L) fields(k, at, p, { cols: [-z + 0.1, -z * 0.45, 0, z * 0.45, z - 0.1], rows: [0.66, G, top - (p.floors > 1 ? 0.05 : 0.6), top + rise * 0.42], y: gableY, white, hole: { u: z * 0.225 * (at === W.left ? 1 : -1), v: gw.v } });
    for (const u of [-z + 0.1, -z * 0.45, 0, z * 0.45, z - 0.1]) k.beam(WOOD, at(u, 0.42, 0.05), at(u, gableY(u) - 0.05, 0.05), Math.abs(u) > z - 0.2 ? 0.27 : 0.23, 0.17, { colors: c, end: null, up: out, back: false });
    for (const v of [G, top - (p.floors > 1 ? 0.05 : 0.6), top + rise * 0.42]) { const h = Math.min(z - 0.05, (1 - (v - eave) / rise) * (z + over) - 0.1); k.beam(WOOD, at(-h, v, 0.065), at(h, v, 0.065), 0.21, 0.18, { colors: c, end: null, up: out, back: false }); }
  }
  if (!stepped && L > 1) for (const at of [W.left, W.right]) { // the frame again, painted on
    const t = mul(p.timber, 1.0);
    for (const u of [-z * 0.45, 0, z * 0.45]) rect(k, WOOD, at, u - 0.13, u + 0.13, 0, gableY(u), 0.03, t);
    for (const v of p.floors > 1 ? [G, top] : [top - 0.4]) rect(k, WOOD, at, -z, z, v - 0.12, v + 0.12, 0.035, t);
  }
  if (!stepped && L < 2) for (const at of [W.left, W.right]) window_(k, at, z * 0.225 * (at === W.left ? 1 : -1), gw.v, gw.w, gw.h, { frame: p.accent, sill: '#c9a878', set: 0.12, wall: p.wall, inside: p.floors > 1 ? 'half' : 'curtain' });
  if (stepped && L < 2) for (const at of [W.left, W.right]) for (const q of sw) window_(k, at, q.u, q.v, q.w, q.h, { frame: '#7d4a36', bars: [1, 1], inside: '', sill: '#8f9c9c', hood: '#8f9c9c', set: 0.14, wall: p.wall });
  if (stepped && L < 2) moonWindow(k, W.right, -z * 0.4, 1.95, 0.62, p);
  if (stepped && L < 2) for (const at of [W.left, W.right]) belt(k, WALL, run(at, -z + 0.03, z - 0.03), G, L ? [[0, -0.1], [0.07, 0.05]] : [[0, -0.14], [0.05, -0.11], [0.08, -0.04], [0.07, 0.03], [0, 0.07]], '#93a09e', { caps: false });
  if (stepped) vine(k, W.left, z - 1.5, 0.2, G + 1.0, 1.3, { size: 0.36, avoid: [[z * 0.45 - 0.55, z * 0.45 + 0.55, top - 1.5, top - 0.2]] });
  // Front: posts, doors, windows.
  if (L < 2) for (let i = 0; i <= n; i++) k.beam(WOOD, F(lerp(-e + 0.12, e - 0.12, i / n), 0.02, 0.07), F(lerp(-e + 0.12, e - 0.12, i / n), top, 0.07), 0.22, 0.18, { colors: c, end: null, up: [0, 0, 1], back: false });
  if (!L) for (let i = 0; i <= n; i++) {
    const x = lerp(-e + 0.12, e - 0.12, i / n);
    panel(k, STONE, F, x - 0.17, x + 0.17, -0.1, 0.24, 0, 0.23, '#cbbfa8', 'fulr', 0.035);
    if (!p.gallery) for (const s of [-1, 1]) if (s < 0 ? i : i < n) { // carved bracket between post and beam
      const B = [[0.1, -0.24], [0.52, -0.24], [0.5, -0.33], [0.34, -0.38], [0.28, -0.5], [0.16, -0.58], [0.1, -0.74]].map(([a, b]) => [x + s * a, top + b]), t = mul(p.timber, 1.22), f = B.map(([a, b]) => F(a, b, 0.13));
      k.face(WOOD, s > 0 ? f.reverse() : f, t); for (let j = 1; j + 1 < B.length; j++) { const q = [F(...B[j], 0.13), F(...B[j + 1], 0.13), F(...B[j + 1], 0), F(...B[j], 0)]; k.face(WOOD, s > 0 ? q : q.reverse(), mul(p.timber, 0.75)); }
    }
  }
  if (L < 2) for (let f = 1; f <= p.floors; f++) k.beam(WOOD, F(-e, G + (f - 1) * U - 0.12, 0.09), F(e, G + (f - 1) * U - 0.12, 0.09), 0.26, 0.18, { colors: c, end: null, up: [0, 0, 1], back: false });
  for (let f = 0; f < p.floors; f++) for (let i = 0; i < n; i++) {
    const x = -e + (i + 0.5) * step, y = f ? G + (f - 1) * U : 0, mid = i === n >> 1, w = step - 0.5;
    if ((tea && !f) || (p.gallery && f)) { const m = f ? 3 : 4, a = x - w / 2; if (!f) rect(k, WOOD, F, a, a + w, 0.12, 2.5, 0.012, mul(red, 0.5), mul(red, 0.6)); for (let q = 0; q < m; q++) lattice(k, F, a + (q / m) * w + 0.02, a + ((q + 1) / m) * w - 0.02, y + (f ? 0.75 : 0.12), y + (f ? 2.3 : 2.5), 0.04, red, { foot: f ? 0 : 0.34, cells: [2, f ? 4 : 5] }); } else if (mid && !f) {
      for (const s of [0, 1]) {
        const a = x - 0.8 + s * 0.8; panel(k, WOOD, F, a + 0.012, a + 0.788, 0.1, 2.3, 0, L ? 0.07 : 0.055, L ? p.accent : mul(p.accent, 0.5), L ? 'f' : 'fulr', 0);
        if (L) continue;
        for (let q = 0; q < 4; q++) cushion(k, WOOD, F, a + 0.02 + q * 0.19, a + 0.2 + q * 0.19, 0.12, 2.29, 0.07, mul(p.accent, rng.range(0.93, 1.09)), { lean: 0.4 });
        for (const v of [0.42, 1.9]) panel(k, WOOD, F, a + 0.05, a + 0.75, v, v + 0.13, 0.07, 0.1, mul(p.accent, 0.92), 'fudlr', 0.02);
        const h = a + (s ? 0.12 : 0.68); k.ball(BRASS, F(h, 1.14, 0.075), [0.1, 0.1, 0.06], '#d9a94f', { sides: 9 }); // knocker
        k.rod(BRASS, Array.from({ length: 9 }, (_, q) => F(h + Math.sin((q / 8) * TAU) * 0.055, 1.12 - Math.cos((q / 8) * TAU) * 0.055 - 0.05, 0.115)), 0.011, 0.011, { sides: 4, colors: ['#a9762f', '#f0cf7a'], caps: [false, false] });
      }
      if (L < 2) { panel(k, WOOD, F, x - 0.97, x + 0.97, 2.3, 2.5, 0, 0.15, p.timber, 'fudlr'); for (const s of [-1, 1]) panel(k, WOOD, F, x + s * 0.88 - 0.08, x + s * 0.88 + 0.08, 0.05, 2.3, 0, 0.1, p.timber, L ? 'f' : 'flr'); }
    }
  }
  wins.forEach((q, j) => window_(k, F, q.u, q.v, q.w, q.h, { frame: p.accent, sill: '#c9a878', bars: [1, 1], set: 0.13, wall: p.wall, flowers: (q.i + (p.w > 12 ? 1 : 0)) % 2 === 0, inside: ['open', 'cat', 'curtain', 'shelf', 'half'][(j + Math.round(p.w)) % 5], shutters: step > 2.6 ? mix(p.accent, p.timber, 0.25) : null }));
  for (const [i, q] of rear.entries()) window_(k, W.back, q.u, q.v, q.w, q.h, { frame: p.accent, inside: i % 2 ? 'cafe' : 'shelf', sill: '#c9a878', set: 0.12, wall: p.wall });
  if (L < 2) panel(k, STONE, F, -1.3, 1.3, -0.5, 0.1, 0, 0.75, '#beb8aa', 'fulr', 0.035);
  if (p.gallery) gallery(k, S, F, step, n);
  oldYard(k, S, F);
  oldBack(k, S, W);
}

/** Firewood under the eaves, a creeper, trays for drying, a flue: the sides nobody poses for. */
function oldBack(k, S, W) {
  const { p, top, G, U } = S, L = k.level, { rng } = k, side = W.right, h = side.half;
  vine(k, W.back, -p.w / 2 + 0.9, 0.2, p.floors > 1 ? G + 1.2 : top * 0.95, 1.2, { bloom: '#f3b6c6', avoid: Array.from({ length: p.floors }, (_, f) => [-p.w * 0.25 - 0.75, -p.w * 0.25 + 0.75, (f ? G + (f - 1) * U : 0) + 0.9, (f ? G + (f - 1) * U : 0) + 2.3]) });
  if (L > 1) return;
  if (!L) { vent(k, W.back, 0, 2.35, 0.5, 0.36, '#b9a58a'); pipe(k, W.back, p.w / 2 - 0.35, 0.1, top - 0.1, { r: 0.055, color: '#9aa7a6' }); }
  // The frame shows on the back too, so that no field of plaster is wider than a room.
  const post = mul(p.timber, 1.1), more = p.floors > 1 && !L, beam = (a, b, c, d) => panel(k, WOOD, W.back, a, b, c, d, 0, 0.07, post, L ? 'f' : more ? 'fulr' : 'flr', more ? 0.025 : 0);
  for (const u of [-p.w * 0.36, p.w * 0.03 + 0.45, p.w * 0.36 + 0.1]) beam(u - 0.1, u + 0.1, 0.74, top - 0.05);
  if (p.floors > 1) beam(-p.w / 2 + 0.05, p.w / 2 - 0.05, G - 0.12, G + 0.1);
  if (p.gable === 'stepped' && !L) bricks(k, side, 0.6, 0.73, 1.9, 0.8, mix(p.wall, '#ffcf86', 0.2), p.w);
  // Stacked logs against the gable.
  const u0 = -h + 0.57, n = 6, r = 0.145;
  if (L) panel(k, WOOD, side, u0 - r, u0 + n * r * 2, 0, 0.8, 0.05, 0.55, '#a07650', 'fulr');
  else for (let j = 0; j < 3; j++) for (let i = 0; i < n - (j % 2); i++) {
    const u = u0 + (i + (j % 2) * 0.5) * r * 2, v = r + j * r * 1.76, q = rng.range(0.44, 0.54), s = r * rng.range(0.9, 1.02);
    k.rod(WOOD, [side(u, v, 0.08), side(u, v, q)], s, s, { sides: 5, colors: ['#6b4a35', '#97704f'], caps: [false, false] });
    const ring = (a, m, o) => Array.from({ length: m }, (_, c) => side(u + Math.cos((c / m) * TAU) * a, v + Math.sin((c / m) * TAU) * a, q + o));
    k.face(WOOD, ring(s, 6, 0.001), mul('#b98a5a', 1)); k.face(WOOD, ring(s * 0.78, 6, 0.004), mul('#e6c08a', rng.range(0.92, 1.06)));
  }
  if (!L) for (const [u, v, q] of [[h - 0.84, 1.98, 0.42], [h - 1.66, 1.46, 0.33]]) { // round trays on the wall
    const at = (a, y, o) => side(u + a, v + y, o), disc = (a, o, c) => k.face(STRAW, Array.from({ length: 16 }, (_, i) => at(Math.cos((i / 16) * TAU) * a, Math.sin((i / 16) * TAU) * a, o)), mul(c, 1));
    disc(q, 0.05, '#d8b074'); disc(q * 0.8, 0.055, '#ecd09a');
    k.rod(STRAW, Array.from({ length: 17 }, (_, i) => at(Math.cos((i / 16) * TAU) * q, Math.sin((i / 16) * TAU) * q, 0.07)), 0.026, 0.026, { sides: 4, colors: ['#a87c44', '#e0b878'], caps: [false, false] });
  }
}

/** Gable walls that climb over the roof in steps, each with its own little cap of tiles. */
function steppedGables(k, p, { e, z, ridge, rise, over, white }) {
  const L = k.level;
  for (const s of [-1, 1]) for (const [a, b, up] of [[-1.05, -0.62, 0], [-0.62, -0.24, 1], [-0.24, 0.24, 2], [0.24, 0.62, 1], [0.62, 1.05, 0]]) {
    const y1 = ridge - rise * (up === 2 ? 0 : up ? 0.24 : 0.62) * (z / (z + over)) + 0.45, m = ((a + b) / 2) * z, len = (b - a) * z, x = s * (e + 0.02), low = ridge - rise * 1.05;
    k.box(WALL, [x - s * 0.17, (y1 + low) / 2, m], [0.36, y1 - low, len], mix(white, '#fff1cf', 0.16), { faces: (L > 1 ? 'xXzZ' : 'xXYzZ').replace(L > 1 ? '' : s > 0 ? 'X' : 'x', ''), tone: [1.04, 1.0], vary: 0, r: 0 });
    if (L < 2) { const f = [[a, low, 0.985], [b, low, 0.985], [b, y1, 1.04], [a, y1, 1.04]].map(([q, v, t]) => { const g = k.vert([s * (e + 0.03), v, q * z], mul(mix(white, '#fff1cf', 0.16), t)); g.open = 1; return g; }); k.mesh(WALL).addFace(s > 0 ? f.reverse() : f); } // one even face, no shade at the joints
    if (L < 2) { const at = (u, v, o) => [x + s * (0.01 + o), v, m - s * u]; rect(k, WALL, at, -len / 2, len / 2, y1 - 0.4, y1 - 0.14, 0.004, '#9aa7a6', '#7f8f92'); if (!L) rect(k, WALL, at, -len / 2, len / 2, y1 - 0.48, y1 - 0.44, 0.004, '#9aa7a6'); } // the painted grey border under the tiles
    // A little saddle roof on the step, its tips lifted.
    const c = [mix(p.roofTiles[0], p.roofTiles[1], 0.12), mix(p.roofTiles[0], p.roofTiles[1], 0.75)], l = len / 2 + 0.2, tip = L ? 0 : 0.09;
    if (L) { k.box(CLAY, [x, y1 + 0.07, m], [0.72, 0.13, len + 0.34], p.roofTiles[0], { faces: L > 1 ? 'xXYzZ' : 'xXyYzZ' }); if (L < 2) k.box(CLAY, [x, y1 + 0.2, m], [0.3, 0.16, len + 0.5], p.roofTiles[1], { faces: 'xXYzZ' }); continue; }
    k.box(WALL, [x, y1 - 0.06, m], [0.5, 0.12, len + 0.12], mul(white, 0.95), { faces: 'xXyzZ', r: 0.03 });
    for (const q of [-1, 1]) k.sheet(CLAY, 3, 1, (u, t) => { const w = u * 2 - 1; return { p: [x + q * lerp(0.4, 0.04, t), y1 + lerp(0.03, 0.24, t) + tip * Math.abs(w) ** 3, m + w * l], c: mix(c[0], c[1], lerp(0.75, 0.25, t)) }; }, { flip: q > 0, smooth: true });
    k.sheet(CLAY, 1, 3, (u, t) => { const w = 1 - t * 2; return { p: [x + (u * 2 - 1) * 0.4, y1 + 0.02 + tip * Math.abs(w) ** 3, m + w * l], c: mul(c[0], 0.85) }; }, { flip: true });
    for (const q of [-1, 1]) { const f = [[x - 0.4, y1 + 0.03 + tip, m + q * l], [x + 0.4, y1 + 0.03 + tip, m + q * l], [x, y1 + 0.27 + tip, m + q * l]]; k.face(CLAY, q > 0 ? f : f.reverse(), mul(c[1], 0.82)); }
    for (let i = 0, n = Math.round(l * 2 / 1.4); i <= n; i++) for (const q of [-1, 1]) { const w = (i / n) * 1.84 - 0.92, y = y1 + tip * Math.abs(w) ** 3; k.rod(CLAY, [[x + q * 0.41, y + 0.045, m + w * l], [x + q * 0.05, y + 0.25, m + w * l]], 0.056, 0.056, { sides: 4, colors: c, caps: [true, false], end: mul(p.roofTiles[1], 1.15) }); }
    k.rod(CLAY, [[-1.05, 0.17], [-0.94, 0.05], [-0.78, 0.01], [0.78, 0.01], [0.94, 0.05], [1.05, 0.17]].map(([w, y]) => [x, y1 + 0.27 + y, m + w * l]), 0.085, 0.085, { sides: 5, colors: c, end: mul(p.roofTiles[1], 1.1) });
  }
}

/** Plaster between the timbers: every field a little pillow of light, warm in the middle, cooler and darker towards the wood. */
function fields(k, at, p, { cols, rows, y, white, hole }) {
  for (let i = 0; i + 1 < cols.length; i++) for (let j = 0; j < rows.length; j++) {
    const a = cols[i] + 0.1, b = cols[i + 1] - 0.1, lo = rows[j] + 0.09, roof = (u) => y(u) - 0.02, top = (u) => Math.min(rows[j + 1] === undefined ? 1e9 : rows[j + 1] - 0.09, roof(u)), e = 0.2;
    if (hole && hole.u > a && hole.u < b && hole.v > lo && hole.v < top(hole.u)) continue; // the wall itself shows round its window
    if (Math.min(top(a), top(b)) < lo + 0.3 || Math.max(top(a), top(b)) < lo + 0.3) continue;
    const tone = k.rng.range(0.985, 1.02), low = j ? 1 : 0.95, pale = rich(white, 1.4), dark = mul(mix(pale, '#b98d68', 0.3), 0.87 * low), lit = mul(mix(pale, '#fff3d4', 0.2), 1.02 * tone), sun = mul(lit, 1.02);
    const O = [[a, lo], [b, lo], [b, top(b)], [a, top(a)]], I = [[a + e, lo + e], [b - e, lo + e], [b - e, Math.max(lo + e, top(b) - e)], [a + e, Math.max(lo + e, top(a) - e)]], c = [mul(lit, 0.95), mul(lit, 0.95), sun, sun], V = (q, o) => at(q[0], q[1], o);
    k.face(WALL, I.map((q) => V(q, 0.012)), c);
    for (let s = 0; s < 4; s++) { const t = (s + 1) % 4; k.face(WALL, [V(O[s], 0.008), V(O[t], 0.008), V(I[t], 0.012), V(I[s], 0.012)], [dark, dark, c[t], c[s]]); }
  }
}

/** Foot of a wall laid of field stones of many sizes, with a dressed course on top. */
function fieldStones(k, at, u0, u1, v0, v1, most = 1.15) {
  const { rng } = k, o = 0.12, tones = ['#c2b398', '#b0a48d', '#cfc0a2', '#a89f8e'];
  rect(k, STONE, at, u0, u1, -0.7, v1 - 0.08, 0.05, '#6f685c', '#7d7567');
  panel(k, STONE, at, u0 - 0.02, u1 + 0.02, v1 - 0.12, v1, 0, o + 0.01, '#d3c7ae', 'fudlr', 0.03);
  k.least = 0.74;
  for (let u = u0; u < u1 - 0.05;) {
    const left = u1 - u, w = left < most + 0.15 ? left : rng.range(most * 0.62, most * 1.05), split = v1 > 0.6 && rng() < 0.5 ? lerp(v0, v1 - 0.12, rng.range(0.42, 0.62)) : null;
    for (const [a, b, l, r] of split === null ? [[v0, v1 - 0.12, 0, 1]] : rng() < 0.4 && w > 0.8 ? [[v0, split, 0, 1], [split, v1 - 0.12, 0, 0.5], [split, v1 - 0.12, 0.5, 1]] : [[v0, split, 0, 1], [split, v1 - 0.12, 0, 1]]) {
      const g = 0.016, x0 = u + l * w + g, x1 = u + r * w - g, c = mul(rng.pick(tones), rng.range(0.95, 1.06)), d = rng.range(0.03, 0.055), t = 0.045, y0 = a + g, y1 = b - g, q = rng.range(-0.03, 0.03);
      const O = [[x0, y0], [x1, y0], [x1, y1 - t + q], [x1 - t, y1], [x0 + t, y1], [x0, y1 - t]], m = [(x0 + x1) / 2, (y0 + y1) / 2], n0 = at(0, 0, 0), dir = (x, y, z) => { const e = at(x, y, z); return [e[0] - n0[0], e[1] - n0[1], e[2] - n0[2]]; };
      const rim = O.map(([x, y]) => k.vn(at(x, y, o - 0.05), mul(c, y > m[1] ? 0.95 : 0.66), dir(Math.sign(x - m[0]) * 0.8, Math.sign(y - m[1]) * 0.8, 0.8))), face = O.map(([x, y]) => k.vn(at(lerp(x, m[0], 0.12), lerp(y, m[1], 0.16), o - 0.05 + d), mul(c, y > m[1] ? 1.1 : 0.94), dir(Math.sign(x - m[0]) * 0.25, Math.sign(y - m[1]) * 0.25, 1)));
      k.out(STONE, face); for (let i = 0; i < 6; i++) if (O[i][1] > v0 + 0.05 || O[(i + 1) % 6][1] > v0 + 0.05) { const j = (i + 1) % 6; k.out(STONE, [rim[i], rim[j], face[j], face[i]]); }
    }
    u += w;
  }
  k.least = 0;
}

/** Open wooden gallery along the upper floor, on posts, with lanterns under it. */
function gallery(k, S, F, step, n) {
  const { p, G, top } = S, L = k.level, e = p.w / 2, out = 1.05, c = TIMBER(p), z = p.d / 2, rail = { color: mul(p.timber, 1.45), desc: WOOD };
  panel(k, WOOD, F, -e, e, G - 0.2, G, 0, out, mul(p.timber, 1.25), L > 1 ? 'fud' : 'fudlr');
  const a = F(-e + 0.1, G, out - 0.08), b = F(e - 0.1, G, out - 0.08);
  railing(k, a, b, 0.92, { ...rail, step: p.w > 12 ? 0.38 : 0.33, thick: 0.06 });
  if (!L) k.beam(WOOD, F(-e + 0.1, G + 0.72, out - 0.08), F(e - 0.1, G + 0.72, out - 0.08), 0.05, 0.05, { colors: [mul(p.timber, 1.2), mul(p.timber, 1.5)], end: null });
  if (L < 2) for (const s of [-1, 1]) railing(k, F(s * (e - 0.1), G, 0), F(s * (e - 0.1), G, out - 0.08), 0.92, { ...rail, step: 0.4, thick: 0.06 });
  if (L < 2) for (let i = 0; i <= n; i++) {
    const x = lerp(-e + 0.12, e - 0.12, i / n), q = z + out - 0.1;
    k.rod(WOOD, [[x, 0.1, q], [x, top + 0.05, q]], 0.11, 0.1, { sides: 7, colors: [c[0], c[1]], caps: [false, false] });
    if (L) continue;
    k.at([x, 0, q], {}, () => k.turn(STONE, [[0.2, -0.1], [0.21, 0.08], [0.17, 0.16], [0.1, 0.18]], 9, (j) => mul('#c4beb0', [0.7, 1.02, 1.1, 0.85][j]), { cap: false }));
    for (const s of [-1, 1]) if ((i || s > 0) && (i < n || s < 0)) k.beam(WOOD, [x, top - 0.5, q], [x + s * 0.42, top - 0.06, q], 0.07, 0.09, { colors: c, end: null }); // braces
  }
  if (L < 2) k.beam(WOOD, [-e, top - 0.04, z + out - 0.1], [e, top - 0.04, z + out - 0.1], 0.14, 0.18, { colors: c, end: mul(p.timber, 1.4) });
  if (p.shop === 'tea') { for (const i of k.pick([0, 1, 3, 4], [0, 4], [])) if (i < n) lantern(k, [lerp(-e, e, (i + 0.5) / n), G - 0.22, z + out - 0.25], 0.27); }
}

/** Round window with a wooden cross lattice in a fat moulded ring, a few tiles over it. */
function moonWindow(k, at, u, v, r, p) {
  const L = k.level, n = k.pick(16, 9), on = (q, o) => Array.from({ length: n }, (_, i) => at(u + Math.cos((i / n) * TAU) * q, v + Math.sin((i / n) * TAU) * q, o)), O = at(0, 0, 0), dir = (a, b, c) => { const q = at(a, b, c); return [q[0] - O[0], q[1] - O[1], q[2] - O[2]]; };
  k.least = 0.7;
  k.face(GLASS, on(r, 0.012), Array.from({ length: n }, (_, i) => mix('#e2ac62', '#fff0cc', 0.5 + 0.5 * Math.sin((i / n) * TAU))));
  const prof = L ? [[r + 0.15, 0.04, 1, 1], [r, 0.04, 0, 0.9]] : [[r + 0.17, 0, 1, 0.8], [r + 0.13, 0.1, 0.5, 1.05], [r + 0.03, 0.1, -0.4, 1.12], [r, 0.015, -1, 0.6]], c = mul(p.timber, 1.25);
  const rows = prof.map(([q, o, s, t]) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, x = Math.cos(a), y = Math.sin(a); return k.vn(at(u + x * q, v + y * q, o), mul(c, t), dir(x * s, y * s, 1 - Math.abs(s) * 0.6)); }));
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < n; i++) k.out(WOOD, [rows[j][i], rows[j][(i + 1) % n], rows[j + 1][(i + 1) % n], rows[j + 1][i]]);
  if (!L) for (const q of [-0.33, 0.33]) { const e = r * Math.sqrt(1 - q * q); panel(k, WOOD, at, u + q * r - 0.022, u + q * r + 0.022, v - e, v + e, 0.012, 0.055, c, 'flr', 0); panel(k, WOOD, at, u - e, u + e, v + q * r - 0.022, v + q * r + 0.022, 0.012, 0.05, c, 'fud', 0); }
  k.least = 0;
}

/** Things of the people who live in the old houses. */
function oldYard(k, S, F) {
  const { p, G, top } = S, L = k.level, { rng } = k, e = p.w / 2, z = p.d / 2;
  if (L > 1) return;
  if (p.shop === 'granny') {
    // Maize and chillies drying under the eaves, jars of pickles by the door.
    const y = p.gallery ? G - 0.28 : top - 0.35, o = p.gallery ? 0.75 : 0.35;
    for (let i = 0; i < k.pick(6, 3); i++) {
      const x = lerp(-e + 0.7, e - 0.7, i / k.pick(5, 2));
      if (Math.abs(x) < 0.9) continue;
      const chilli = i % 2;
      k.at([x, y, z + o], {}, () => {
        if (L) { for (let j = 0; j < 2; j++) k.ball(CLAY, [0, -0.36 - j * 0.28, 0], [0.24, 0.36, 0.24], chilli ? '#d8402c' : '#f2b83a', { sides: 5 }); return; }
        k.rod(STRAW, [[0, 0.05, 0], [0, -0.75, 0]], 0.01, 0.01, { sides: 3, colors: ['#a87c44', '#d9ae6a'], caps: [false, false] });
        for (let j = 0; j < (chilli ? 5 : 4); j++) { // each cob, each pod
          const a = j * 2.4, v = -0.06 - (j / (chilli ? 5 : 4)) * 0.7, r = chilli ? 0.07 : 0.065;
          if (chilli) k.face(LEAF, [[Math.sin(a) * 0.015, v, Math.cos(a) * 0.015], [Math.sin(a + 0.35) * r, v - 0.05, Math.cos(a + 0.35) * r], [Math.sin(a) * r * 1.5, v - 0.19, Math.cos(a) * r * 1.5], [Math.sin(a - 0.35) * r, v - 0.05, Math.cos(a - 0.35) * r]], ['#6f8a3a', '#e8543a', '#c22f20', '#e8543a'].map(col));
          else k.at([Math.sin(a) * r, v - 0.2, Math.cos(a) * r], { rx: Math.cos(a) * -0.25, rz: Math.sin(a) * 0.25 }, () => k.ball(CLAY, [0, 0, 0], [0.09, 0.2, 0.09], '#f0b236', { sides: 4, rows: 2, dark: 0.86 }));
        }
      });
    }
    for (const [x, s] of [[-2.6, 1], [-2.05, 0.8], [-3.05, 0.75]]) k.at([x, 0, z + 0.5], { s }, () => {
      k.turn(GLAZE, L ? [[0.17, 0], [0.31, 0.3], [0.2, 0.6]] : [[0.17, 0], [0.28, 0.13], [0.315, 0.3], [0.27, 0.46], [0.2, 0.6]], k.pick(8, 6), (i) => mix('#5a3524', '#a4633e', L ? 0.5 : [0, 0.4, 1, 0.9, 0.35][i]), { cap: false });
      k.turn(GLAZE, L ? [[0.2, 0.58], [0.06, 0.68]] : [[0.215, 0.6], [0.15, 0.68], [0.045, 0.7], [0, 0.77]], k.pick(8, 6), '#5d3a2a');
    });
    potted(k, [2.7, 0, z + 0.5], 'box', 1.1); potted(k, [3.45, 0, z + 0.45], 'pot', 1.1);
    if (!L) broom(k, [2.05, 0, z + 0.14]);
  } else if (p.shop === 'tea') {
    for (const x of [-4.4, 4.3]) k.at([x, 0, z + 1.9], {}, () => {
      k.turn(WOOD, L ? [[0.08, 0], [0.09, 0.66], [0.48, 0.7], [0.48, 0.76]] : [[0.2, 0], [0.09, 0.1], [0.08, 0.62], [0.47, 0.69], [0.49, 0.72], [0.47, 0.76]], k.pick(16, 6), (i) => mul('#b98455', L ? [0.7, 0.8, 0.8, 1.08][i] : [0.7, 0.8, 0.75, 0.75, 1, 1.12][i]));
      if (!L) {
        k.at([0.05, 0.76, 0], {}, () => { k.turn(GLAZE, [[0.05, 0], [0.1, 0.07], [0.05, 0.135], [0.02, 0.15], [0.024, 0.17], [0, 0.18]], 9, '#6f9a86'); k.rod(GLAZE, [[0.085, 0.05, 0], [0.13, 0.08, 0], [0.155, 0.12, 0]], 0.018, 0.01, { sides: 6, colors: ['#4f7a66', '#7fae98'] }); });
        for (const [a, b] of [[-0.18, 0.12], [-0.12, -0.17], [0.22, 0.2]]) k.at([a, 0.76, b], {}, () => k.turn(GLAZE, [[0.024, 0], [0.04, 0.05], [0.03, 0.03]], 7, '#fbfaf2', { cap: false }));
        for (const s of [-1, 1]) k.at([s * 0.75, 0, 0], {}, () => stool(k, '#a9764a'));
      }
    });
    potted(k, [-e + 0.4, 0, z + 1.4], 'tree', 1.2); potted(k, [e - 0.4, 0, z + 1.4], 'tree', 1.2);
  } else {
    potted(k, [-e + 0.7, 0, z + 0.45], 'tree', 1.15); potted(k, [e - 1.3, 0, z + 0.45], 'box', 1.1);
    if (!L) broom(k, [1.35, 0, z + 0.2]);
    if (p.laundry) { const a = F(-e + 1, 1.75, 1.1), b = F(-1.7, 1.75, 1.1); for (const q of [a, b]) k.rod(WOOD, [[q[0], 0, q[2]], [q[0], 1.8, q[2]]], 0.035, 0.03, { sides: 6, colors: ['#a9764a', '#c99a63'] }); washing(k, a, b, { n: 4, drop: 0.95 }); }
  }
  const y = G - 0.5, o = z + (p.gallery ? 0.5 : 0.24); // the bulb over the door under its shade
  k.ball(GLASS, [0, y - 0.13, o], [0.15, 0.17, 0.15], '#fff3cf', { sides: 8, dark: 1, light: 1 });
  if (!L) { k.at([0, y, o], {}, () => k.turn(PAINT, [[0.19, -0.02], [0.17, 0.02], [0.05, 0.1], [0.02, 0.16]], 12, '#4f7a66')); k.rod(METAL, [[0, y + 0.12, o], [0, G - 0.2, o]], 0.012, 0.012, { sides: 4, colors: ['#3a3b40', '#5a5b60'], caps: [false, false] }); }
}

/** Besom leaning on the wall behind it. */
function broom(k, p) {
  k.at(p, { rx: -0.1, rz: 0.06 }, () => {
    k.rod(WOOD, [[0, 0.3, 0], [0, 1.45, 0]], 0.016, 0.014, { sides: 5, colors: ['#b98455', '#e0b47c'] });
    k.turn(STRAW, [[0.13, 0], [0.12, 0.12], [0.06, 0.4], [0.03, 0.5]], 9, (i) => mul('#d2a862', [0.7, 0.95, 1.05, 0.9][i]));
    k.turn(PAINT, [[0.072, 0.35], [0.066, 0.39]], 9, '#b5432f', { cap: false });
  });
}

const house = (k, p) => (p.style === 'old' ? oldHouse(k, p) : tileHouse(k, p));

define('town.house', {
  close: 4.4,
  description: 'House of the modern mountain town, front towards +Z (w along the front, d deep, foot 0.7 m below y = 0). style "tile": tall and narrow, leaning in a little, with round corners, windows set deep in the wall, mouldings, a shaped parapet and life on the flat roof (solar water heater, tank, stair house, washing, vegetables), glazed tiles at the foot, balconies, framed sign board under swan-neck lamps; style "old": grey tiled roof, white plaster, dark timber (gable "timber" or "stepped", gallery: 1), firewood and creepers at the back. shop picks the ground floor: parcel, breakfast, milktea, inn, repair, store, barber, tea, granny, none. Ready parameter sets: src/game/town/buildings.js. Texts and goods are painted by the sign layer.',
  radius: 5.5, params: HOUSE, build: house, signs: houseSigns, anchors: houseAnchors, steam: houseSteam,
});

// ------------------------------------------------------------------ the temple half-way up the mountain

const TEMPLE = { w: 16, d: 9, wall: '#fbf5e6', timber: '#7d4a34', door: '#a65a38', roofTiles: SLATE };
const HALL_W = (p) => p.w * 0.52;

define('town.temple', {
  close: 4.4,
  description: 'Small friendly mountain house of the wardens (16 x 9 m, 7 m high), front towards +Z: a hall with a grey tiled roof, a row of wooden lattice doors behind a veranda with painted beams, two lower wings with round windows, stone base with two steps, a robe on the line, a radio aerial and a solar lamp. No figures.',
  radius: 8, params: TEMPLE,
  signs: (p) => [{ id: 'plaque-temple', at: [0, 3.02, p.d / 2 + 0.33], w: 2.3, h: 0.78, glow: 0.3 }, { id: 'couplet-tl', at: [-2.98, 1.75, p.d / 2 - 0.88], w: 0.3, h: 1.85, glow: 0 }, { id: 'couplet-tr', at: [2.98, 1.75, p.d / 2 - 0.88], w: 0.3, h: 1.85, glow: 0 }],
  anchors: (p) => ({ glow: [[-2.1, 2.45, p.d / 2 - 0.2, 1.2, 0.9], [2.1, 2.45, p.d / 2 - 0.2, 1.2, 0.9]] }),
  build(k, p) {
    const L = k.level, z = p.d / 2, hw = HALL_W(p) / 2, wing = p.w / 2 - hw, base = 0.32, c = [mul(p.timber, 0.82), mul(p.timber, 1.18)], H = 3.45, front = z - 1.35, white = weathered(p.wall, { top: 4.4, seed: 2, foot: 1 });
    k.box(STONE, [0, base / 2 - 0.5, 0], [p.w + 0.5, base + 1, p.d + 0.3], '#c2bbab', { faces: 'xXYzZ', r: 0.05 });
    if (L < 2) for (const i of [0, 1]) k.box(STONE, [0, (0.08 + i * 0.1) / 2 - 0.2, z + 0.75 - i * 0.33], [4.4 - i * 0.5, 0.48 + i * 0.1, 0.4], '#cdc6b7', { faces: 'xXYZ', r: 0.035 });
    // Hall.
    const F = (u, v, o = 0) => [u, v + base, front + o], ridgeY = 6.65, eave = H + base, hz = z + 0.85, g = (q) => ridgeY - (ridgeY - eave) * (Math.abs(q) / hz) - 0.15;
    rect(k, WOOD, F, -hw, hw, 0, H, 0, mul(p.timber, 0.7), mul(p.timber, 0.95));
    for (const s of [-1, 1]) {
      const P = (q, v, o = 0) => [s * (hw + o), v + base, s > 0 ? -q : q];
      gableWall(k, P, z - 0.25, (q) => g(q) - base, white);
      if (L < 2) { for (const q of [-2.2, 0, 2.2]) k.beam(WOOD, [s * (hw + 0.03), H, q], [s * (hw + 0.03), g(q) - 0.05, q], 0.18, 0.13, { colors: c, end: null, up: [s, 0, 0], back: false }); k.beam(WOOD, [s * (hw + 0.05), H + 0.2, -3.4], [s * (hw + 0.05), H + 0.2, 3.4], 0.2, 0.14, { colors: c, end: null, up: [s, 0, 0], back: false }); }
    }
    wall(k, WALL, (u, v, o) => [-u, v + base, -z + 0.25 - o], -hw, hw, 0, H + 0.1, white);
    tiledRoof(k, { hx: hw + 0.55, hz, eave, ridge: ridgeY, colors: p.roofTiles, lift: 0.42, timber: '#96694a' });
    // Doors: six leaves.
    const n = 6, dw = (hw * 2 - 1.9) / n;
    for (let i = 0; i < n; i++) lattice(k, F, -hw + 0.95 + i * dw + 0.03, -hw + 0.95 + (i + 1) * dw - 0.03, 0.08, 2.75, 0.05, p.door, { foot: 0.36, cells: [3, 6] });
    if (L < 2) panel(k, WOOD, F, -hw + 0.7, hw - 0.7, 2.75, 3.0, 0, 0.12, p.timber);
    // Veranda: four posts on stone drums, painted beams, the plaque.
    for (const x of [-hw + 0.3, -hw * 0.42, hw * 0.42, hw - 0.3]) {
      k.rod(WOOD, [[x, base, z - 0.35], [x, eave + 0.2, z - 0.35]], 0.165, 0.15, { sides: 14, colors: [mul(p.door, 0.72), mul(p.door, 1.12)], caps: [false, false] });
      if (L > 1) continue;
      k.at([x, base, z - 0.35], {}, () => k.turn(STONE, L ? [[0.29, 0], [0.2, 0.24]] : [[0.25, 0], [0.285, 0.05], [0.29, 0.12], [0.24, 0.2], [0.18, 0.22]], k.pick(14, 5), (i) => mul('#d2ccbd', L ? 1 : [0.75, 0.98, 1.08, 1.1, 0.8][i]), { cap: false }));
      k.beam(WOOD, [x, H + 0.05, front], [x, H + 0.05, z + 0.25], 0.16, 0.22, { colors: c });
      if (!L) for (const s of [-1, 1]) if (Math.abs(x + s * 0.5) < hw) k.beam(WOOD, [x + s * 0.12, H - 0.45, z - 0.35], [x + s * 0.55, H - 0.04, z - 0.35], 0.08, 0.12, { colors: ['#3f7f78', '#5fa79c'], end: null });
    }
    k.beam(WOOD, [-hw, H + 0.12, z - 0.35], [hw, H + 0.12, z - 0.35], 0.2, 0.32, { colors: c });
    if (!L) for (let i = 0; i < 3; i++) { const x = [-3.0, 0, 3.0][i], w = i === 1 ? 1.5 : 0.62, at = (u, v, o) => [x + u, H + 0.12 + v, z - 0.25 + o]; if (i !== 1) { panel(k, PAINT, at, -w, w, -0.1, 0.1, 0, 0.02, '#3f7f78', 'fudlr', 0.008); for (const s of [-1, 0, 1]) k.at(at(s * 0.36, -0.045, 0.02), {}, () => k.ball(PAINT, [0, 0, 0], [0.1, 0.09, 0.03], s ? '#efc266' : '#e8705a', { sides: 8, rows: 2 })); } }
    k.box(WOOD, [0, 3.02, z + 0.26], [2.5, 0.96, 0.1], '#4a3027', { faces: 'xXyYzZ' });
    if (!L) { frame(k, WOOD, (u, v, o) => [u, 3.02 + v, z + 0.31 + o], -1.17, 1.17, -0.41, 0.41, 0.09, 0, 0.055, '#b07a3e', { inner: 0.004, bevel: 0.022 }); for (const x of [-1, 1]) k.beam(WOOD, [x, 3.45, z - 0.3], [x, 3.5, z + 0.24], 0.05, 0.05, { colors: c, end: null }); }
    for (const s of [-1, 1]) lantern(k, [s * 2.1, 2.98, z - 0.1], 0.25, '#f1d9a0');
    // Wings, lower and set back, each with a round window.
    for (const s of [-1, 1]) {
      const x = s * (hw + wing / 2), wz = z - 1.75, W = walls(wing, wz + z - 0.4), D = (at) => (u, v, o = 0) => { const q = at(u, v, o); return [q[0] + x, q[1] + base, q[2] + (wz - z + 0.4) / 2]; }, h = 2.65, half = (wz + z - 0.4) / 2, rh = 1.55;
      const Fw = D(W.front), out = D(s > 0 ? W.right : W.left), paint = weathered(p.wall, { top: 3.6, seed: 5 + s, foot: 1 });
      wall(k, WALL, Fw, -wing / 2, wing / 2, 0, h, paint); wall(k, WALL, D(W.back), -wing / 2, wing / 2, 0, h, paint);
      gableWall(k, out, half, (q) => h + (rh - 0.2) * (1 - Math.abs(q) / half) + 0.02, paint);
      tiledRoof(k, { hx: wing / 2 + 0.3, hz: half + 0.65, eave: h + base - 0.05, ridge: h + base + rh, colors: p.roofTiles, x: x + s * 0.2, z: (wz - z + 0.4) / 2, lift: 0.18, ends: L < 1, timber: '#96694a' });
      const m = k.pick(28, 10, 6), R = 0.72, ringAt = (r, o) => Array.from({ length: m }, (_, i) => Fw(Math.cos((i / m) * TAU) * r, 1.5 + Math.sin((i / m) * TAU) * r, o));
      k.face(GLASS, ringAt(R, 0.02), Array.from({ length: m }, (_, i) => mix('#dcc48e', '#fbf0d8', 0.5 + 0.5 * Math.sin((i / m) * TAU))));
      const rows = L ? [[R, 0.05], [R + 0.13, 0.05]] : [[R, 0.02], [R + 0.01, 0.07], [R + 0.04, 0.1], [R + 0.11, 0.1], [R + 0.15, 0.06], [R + 0.16, 0]], T = L ? [1, 1] : [0.6, 0.95, 1.2, 1.15, 0.95, 0.8];
      k.sheet(WOOD, m, rows.length - 1, (u, _, i, j) => { const a = -(i / m) * TAU, [r, o] = rows[j]; return { p: Fw(Math.cos(a) * r, 1.5 + Math.sin(a) * r, o), c: mul(p.timber, T[j]) }; }, { flip: true });
      if (!L) { for (const [u0, u1, v0, v1] of [[-0.02, 0.02, -R, R], [-R, R, -0.02, 0.02], [-0.36, -0.32, -0.62, 0.62], [0.32, 0.36, -0.62, 0.62], [-0.62, 0.62, 0.32, 0.36], [-0.62, 0.62, -0.36, -0.32]]) panel(k, WOOD, Fw, u0, u1, 1.5 + v0, 1.5 + v1, 0.02, 0.055, p.timber, u1 - u0 < 0.1 ? 'flr' : 'fud', 0); }
      if (L < 2) panel(k, STONE, Fw, -wing / 2, wing / 2, 0, 0.35, 0, 0.06, '#a9a498', 'fu');
      vine(k, D(W.back), 0.4, 0.1, 2.5, 0.9);
      if (L < 2) { potted(k, [x - 0.9, base, wz + 0.45], 'tree', 1.2); potted(k, [x + 1, base, wz + 0.4], 'pot', 1.1); }
    }
    if (L < 2) { // the warden's robe on the line, an aerial, a solar lamp
      const a = [hw + 0.5, 2.15, z - 0.75], b = [p.w / 2 - 0.1, 2.15, z - 0.75];
      for (const q of [a, b]) k.rod(WOOD, [[q[0], base, q[2]], [q[0], 2.2, q[2]]], 0.035, 0.03, { sides: 6, colors: ['#a9764a', '#c99a63'] });
      washing(k, a, b, { n: 3, drop: 1.15, colors: ['#4f7f86', '#f7f2e4', '#7f99a8', '#4f7f86'] });
      k.beam(METAL, [-hw - 1, 4.2, -1.2], [-hw - 1, 4.2 + 1.7, -1.2], 0.05, 0.05, { colors: [STEEL, STEEL], end: null });
      if (!L) { for (let i = 0; i < 4; i++) k.beam(METAL, [-hw - 1.35 + i * 0.05, 4.2 + 1 + i * 0.18, -1.2], [-hw - 0.65 - i * 0.05, 4.2 + 1 + i * 0.18, -1.2], 0.03, 0.03, { colors: [STEEL, STEEL], end: null }); broom(k, [-3.55, base, front + 0.2]); }
    }
  },
});
