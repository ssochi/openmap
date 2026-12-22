// Houses of the modern mountain town, one parametric model: tall narrow family houses with flat roofs and tiled fronts
// (style 'tile'), older ones with grey tiled roofs, white plaster and dark timber (style 'old'), and the small mountain
// temple. The front looks towards +Z, the ground is y = 0, the foot reaches 0.7 m below. The ground floor is a list of
// bays (shopBays): recesses whose back wall is painted by the sign layer (houseSigns), so every shop has goods in it.
import {
  CLAY, CONCRETE, GLASS, LEAF, LEAVES, METAL, PAINT, PANE, RUBBER, SLATE, STEEL, STONE, TAU, WOOD,
  col, define, drum, flowerBox, lantern, lerp, mix, mul, panel, potted, railing, rect, ribbed, tiledRoof, tiles, walls, washing, window_,
} from './town-kit.js';

export const HOUSE = {
  w: 8, d: 9, floors: 3, style: 'tile', // 'tile' | 'old'
  shop: 'none', // 'parcel' | 'breakfast' | 'milktea' | 'inn' | 'repair' | 'store' | 'barber' | 'tea' | 'granny' | 'none'
  sign: '', // text of the sign board (src/game/town/signs.js), '' = none
  wall: '#f6ead2', side: '#f3e9d8', accent: '#d9634a', second: '#f3d9c4', trim: '#fffaf0', // front, other walls, tiles (two tones), mouldings
  frame: STEEL, board: '#c8452f', awning: '', awning2: '#fbf4e4', shutter: '#a9bfc4',
  bays: 'bw', // upper floors from left to right: w window, d wide window, b balcony, v vent block; mirrored on every other floor
  heater: 1, laundry: 1, garden: 1, tank: 1, cap: '', stairs: 0, mural: '', // on the roof; cap: colour of a glazed tile hat; stairs: outer flight on this side; mural: id of a picture painted on the wall of +X instead of windows
  timber: '#6d4a36', roofTiles: SLATE, gable: 'timber', gallery: 0, // style 'old'
};

/** Heights and bays that follow from the parameters: shared by the model and its signs. */
export function houseShape(params) {
  const p = { ...HOUSE, ...params }, old = p.style === 'old';
  const G = old ? 3 : 3.75, U = old ? 2.75 : 3.05, top = G + (p.floors - 1) * U;
  return { p, old, G, U, top, parapet: old ? 0 : 0.95, bays: shopBays(p), board: old ? null : { v0: 2.74, v1: 3.72, o: 0.24 } };
}

/** Ground floor openings: { x, w, v0, v1, kind, deep, pic }; pic names the painting on the back wall. */
function shopBays(p) {
  const e = p.w / 2, bay = (x, w, kind, o = {}) => ({ x, w, v0: 0, v1: 2.62, kind, deep: kind === 'open' ? 0.7 : 0.16, ...o });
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
    const s = bladeAt(p, U, G);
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
  if (p.shop === 'inn') return { glow: [[-1.9, 2.35, z + 0.9, 1.1, 0.8], [1.9, 2.35, z + 0.9, 1.1, 0.8]] };
  if (p.shop === 'none' || p.style === 'old') return { glow: [[0, G - 0.6, z + 0.35, 0.9, 0.7]] };
  return { glow: [[0, 2, z + 0.8, 1.5, 0.45]] };
}
export const houseSteam = (p) => (p.shop === 'breakfast' ? [{ at: [-0.6, 1.75, p.d / 2 + 0.45], height: 1.1, width: 0.16, strength: 0.4 }, { at: [0.5, 1.6, p.d / 2 + 0.45], height: 1.0, width: 0.14, strength: 0.32 }] : []);

// ------------------------------------------------------------------ family houses with flat roofs

function tileHouse(k, params) {
  const S = houseShape(params), { p, G, U, top, parapet, bays } = S, L = k.level, W = walls(p.w, p.d), F = W.front, e = p.w / 2, z = p.d / 2, crown = top + parapet;
  const side = col(p.side), foot = mix(p.accent, p.side, 0.45), front = col(p.wall), lev = [-0.7, G, ...Array.from({ length: p.floors - 1 }, (_, i) => G + (i + 1) * U)];
  lev[lev.length - 1] = crown;

  // Side and back walls: pale plaster over a painted foot in the colour of the house, a thin line of it at each floor.
  for (const at of [W.left, W.right, W.back]) {
    if (L > 1) rect(k, PAINT, at, -at.half, at.half, -0.7, crown, 0, mul(side, 0.9), mul(side, 1.02));
    else for (let i = 0; i + 1 < lev.length; i++) rect(k, PAINT, at, -at.half, at.half, i ? lev[i] : 1.1, lev[i + 1], 0, mul(side, 0.97), mul(side, 1.02));
    if (L > 1) continue;
    rect(k, PAINT, at, -at.half, at.half, -0.7, 1.1, 0, mul(foot, 0.86), foot);
    panel(k, PAINT, at, -at.half, at.half, 1.06, 1.16, 0, 0.04, p.trim, 'fu');
    if (p.mural && at === W.right) continue;
    for (let i = 1; i < p.floors; i++) { const v = G + (i - 1) * U; panel(k, PAINT, at, -at.half, at.half, v - 0.09, v + 0.07, 0, 0.05, p.trim, 'fud'); if (!L) rect(k, PAINT, at, -at.half, at.half, v - 0.3, v - 0.17, 0.012, mix(p.accent, side, 0.25)); }
  }
  // Front above the shop.
  if (p.floors > 1 || parapet) rect(k, PAINT, F, -e, e, G, crown, 0, mul(front, 0.96), mul(front, 1.03));
  groundFront(k, S, W);
  // Tiled strips up both edges, mouldings at the floors.
  for (const s of [-1, 1]) {
    const u0 = s < 0 ? -e : e - 0.44;
    if (L > 1) { rect(k, PAINT, F, u0, u0 + 0.44, 0, crown, 0.05, p.accent); continue; }
    tiles(k, F, u0, u0 + 0.44, 0.35, crown, 0.07, p.accent, { size: [0.22, 0.4], second: p.second, share: 0.22 });
    const c = mul(p.accent, 0.8);
    k.face(PAINT, [F(u0 + (s < 0 ? 0.44 : 0), 0.35, s < 0 ? 0.07 : 0), F(u0 + (s < 0 ? 0.44 : 0), 0.35, s < 0 ? 0 : 0.07), F(u0 + (s < 0 ? 0.44 : 0), crown, s < 0 ? 0 : 0.07), F(u0 + (s < 0 ? 0.44 : 0), crown, s < 0 ? 0.07 : 0)], c);
  }
  if (L < 2) for (const at of [F, W.left, W.right]) panel(k, STONE, at, -at.half - 0.05, at === F ? -at.half + 0.5 : at.half + 0.05, -0.7, 0.35, 0, 0.09, '#a39b8c', 'fulr');
  if (L < 2) panel(k, STONE, F, e - 0.5, e + 0.05, -0.7, 0.35, 0, 0.09, '#a39b8c', 'ful');
  for (let i = 1; i < p.floors; i++) upperFloor(k, S, W, i);
  sideWalls(k, S, W);
  roofTerrace(k, S, W, crown);
  if (p.stairs) outerStairs(k, S);
}

/** The wall of the ground floor around its bays, the bays themselves, sign board, awning and what stands in front. */
function groundFront(k, S, W) {
  const { p, G, bays, board } = S, F = W.front, L = k.level, e = p.w / 2, c = mul(p.wall, 0.96), lo = mul(p.wall, 0.86);
  const list = [...bays].sort((a, b) => a.x - b.x), head = 2.62;
  let u = -e;
  for (const b of [...list, null]) {
    const u1 = b ? b.x - b.w / 2 : e;
    if (u1 > u) rect(k, PAINT, F, u, u1, -0.7, head, 0, lo, c);
    if (b) {
      if (b.v0 > 0) rect(k, PAINT, F, b.x - b.w / 2, b.x + b.w / 2, -0.7, b.v0, 0, lo, c); else rect(k, PAINT, F, b.x - b.w / 2, b.x + b.w / 2, -0.7, 0, 0, lo);
      if (b.v1 < head) rect(k, PAINT, F, b.x - b.w / 2, b.x + b.w / 2, b.v1, head, 0, c);
      u = b.x + b.w / 2;
      bay(k, S, F, b);
    }
  }
  rect(k, PAINT, F, -e, e, head, G, 0, mul(p.wall, 0.8), c);
  if (p.sign) {
    panel(k, METAL, F, -e + 0.28, e - 0.28, board.v0, board.v1, 0, board.o, mul(p.board, 0.92), L > 1 ? 'fu' : 'fudlr');
    if (BLADES[p.shop] && p.floors > 1) {
      const s = bladeAt(p, S.U, G), h = s.h / 2 + 0.06, w = s.w / 2 + 0.05;
      k.box(METAL, [s.x, s.y, p.d / 2 + s.o], [s.t, h * 2, w * 2], mul(p.board, 0.9), { vary: 0.02 });
      if (!L) for (const v of [-0.7, 0.7]) k.beam(METAL, [s.x, s.y + v * h, p.d / 2], [s.x, s.y + v * h, p.d / 2 + s.o - w], 0.06, 0.06, { colors: [STEEL, STEEL], end: null });
    }
  }
  shopFront(k, S, F);
}

/** One recess of the ground floor. */
function bay(k, S, F, b) {
  const { p } = S, L = k.level, u0 = b.x - b.w / 2, u1 = b.x + b.w / 2, D = -b.deep, open = b.kind === 'open', wall = open ? '#e9dcc0' : p.frame;
  const back = { open: ['#b98f62', '#e6c998'], glass: PANE, locker: ['#2f8f8a', '#3aa79f'], door: [mul(p.accent, 0.72), mul(p.accent, 0.9)], shutter: [mul(p.shutter, 0.92), p.shutter] }[b.kind];
  rect(k, b.kind === 'shutter' || b.kind === 'locker' || b.kind === 'door' ? METAL : GLASS, F, u0, u1, b.v0, b.v1, D, back[0], back[1]);
  const dark = mul(wall, 0.72);
  k.face(PAINT, [F(u0, b.v0, 0), F(u0, b.v0, D), F(u0, b.v1, D), F(u0, b.v1, 0)], dark);
  k.face(PAINT, [F(u1, b.v0, D), F(u1, b.v0, 0), F(u1, b.v1, 0), F(u1, b.v1, D)], dark);
  k.face(PAINT, [F(u0, b.v1, D), F(u1, b.v1, D), F(u1, b.v1, 0), F(u0, b.v1, 0)], mul(wall, 0.6));
  k.face(PAINT, [F(u0, b.v0, 0), F(u1, b.v0, 0), F(u1, b.v0, D), F(u0, b.v0, D)], mul(CONCRETE, 0.86));
  if (L > 1) return;
  // Frame round the opening.
  const f = 0.09, c = open ? p.trim : p.frame, bars = L ? 'f' : 'fudlr';
  panel(k, METAL, F, u0 - f, u0, b.v0, b.v1, 0, 0.05, c, bars); panel(k, METAL, F, u1, u1 + f, b.v0, b.v1, 0, 0.05, c, bars);
  if (b.v0 > 0) panel(k, PAINT, F, u0 - 0.12, u1 + 0.12, b.v0 - 0.1, b.v0, 0, open ? 0.42 : 0.14, open ? '#c99a63' : p.trim);
  if (b.kind === 'open' && p.shop !== 'milktea') { // shutter rolled up under the lintel
    panel(k, METAL, F, u0, u1, b.v1 - 0.34, b.v1, D * 0.75, -0.04, p.shutter, 'fd');
    if (!L) for (let i = 1; i < 4; i++) rect(k, METAL, F, u0, u1, b.v1 - 0.34 + i * 0.085, b.v1 - 0.32 + i * 0.085, -0.035, mul(p.shutter, 0.8));
  } else if (b.kind === 'shutter') {
    if (!L) for (let i = 0; i < 15; i++) { const v = b.v0 + 0.1 + i * 0.165; rect(k, METAL, F, u0, u1, v, v + 0.06, D + 0.02, mul(p.shutter, 0.84), mul(p.shutter, 1.12)); }
  } else if (b.kind === 'glass') {
    const n = Math.max(1, Math.round(b.w / 1.25)), bar = (x, w = 0.035) => panel(k, METAL, F, x - w, x + w, b.v0, b.v1, D, D + 0.07, p.frame, L ? 'f' : 'flr');
    if (!b.pic) rect(k, GLASS, F, b.x - b.w * 0.1, b.x + b.w * 0.16, b.v0 + 0.1, b.v1 - 0.1, D + 0.01, mul(PANE[1], 0.95), mul(PANE[1], 1.15));
    for (let i = 1; i < n; i++) if (!b.door || Math.abs(lerp(u0, u1, i / n) - b.x) > 1.3) bar(lerp(u0, u1, i / n));
    if (b.door) { for (const x of [-1.15, 0, 1.15]) bar(b.x + x, x ? 0.05 : 0.03); if (!L) for (const s of [-1, 1]) panel(k, METAL, F, b.x + s * 0.14 - 0.02, b.x + s * 0.14 + 0.02, 0.8, 1.5, D + 0.07, D + 0.12, '#f3f6f6', 'flr'); }
    panel(k, METAL, F, u0, u1, 2.16, 2.23, D, D + 0.06, p.frame, L ? 'f' : 'fud');
    if (b.v0 === 0) panel(k, METAL, F, u0, u1, 0, 0.16, D, D + 0.06, mul(p.board, 0.85), 'fu');
  } else if (b.kind === 'door') {
    const n = b.w > 1.4 ? 2 : 1, q = mul(p.accent, 0.92);
    for (let i = 0; i < n; i++) {
      const a = lerp(u0, u1, i / n) + 0.05, d = lerp(u0, u1, (i + 1) / n) - 0.05;
      panel(k, PAINT, F, a, d, 0.04, 2.2, D, D + 0.05, q, L ? 'f' : 'fulr');
      if (!L) { for (const [v0, v1] of [[0.22, 0.95], [1.12, 2.02]]) panel(k, PAINT, F, a + 0.13, d - 0.13, v0, v1, D + 0.05, D + 0.075, mul(q, 1.18)); const h = i ? a + 0.09 : d - 0.09; panel(k, METAL, F, h - 0.03, h + 0.03, 0.96, 1.16, D + 0.05, D + 0.11, '#f0cf7a'); }
    }
    rect(k, GLASS, F, u0 + 0.05, u1 - 0.05, 2.26, b.v1 - 0.06, D + 0.03, PANE[0], PANE[1]);
  }
  if (b.v0 === 0 && !L) panel(k, STONE, F, u0 - 0.1, u1 + 0.1, -0.5, 0.05, 0, 0.32, '#cfc6b4', 'fulr');
}

/** Striped or plain cloth awning over a stretch of the front. */
function awning(k, F, u0, u1, v, out, a, b) {
  const drop = 0.42, L = k.level;
  ribbed(k, PAINT, F(u0, v - drop, out), F(u1, v - drop, out), F(u0, v, 0.2), F(u1, v, 0.2), a, { second: b, step: 0.42, rib: 0, under: L < 2 });
  if (L > 1) return;
  const n = L ? 4 : Math.round((u1 - u0) / 0.42);
  for (let i = 0; i < n; i++) { // scalloped edge
    const x0 = lerp(u0, u1, i / n), x1 = lerp(u0, u1, (i + 1) / n), c = mul(b && i % 2 ? b : a, 0.96), m = (x0 + x1) / 2, y = v - drop;
    k.face(PAINT, L ? [F(x0, y - 0.2, out), F(x1, y - 0.2, out), F(x1, y, out), F(x0, y, out)] : [F(x0, y - 0.15, out), F(m, y - 0.26, out), F(x1, y - 0.15, out), F(x1, y, out), F(x0, y, out)], c);
    if (!L) k.face(PAINT, [F(x0, y - 0.15, out - 0.01), F(x0, y, out - 0.01), F(x1, y, out - 0.01), F(x1, y - 0.15, out - 0.01)], mul(c, 0.7));
  }
  for (const [x, s] of [[u0, -1], [u1, 1]]) { const f = [F(x, v - drop, 0.2), F(x, v - drop, out), F(x, v, 0.2)]; k.face(PAINT, s < 0 ? f : f.reverse(), mul(a, 0.85)); }
}

/** What makes each shop its own: awnings, counters and goods within 0.8 m of the front, the middle kept free. */
function shopFront(k, S, F) {
  const { p, bays } = S, L = k.level, { rng } = k, e = p.w / 2, z = p.d / 2, at = (x, y, o, fn, ry = 0) => k.at([x, y, z + o], { ry }, fn);
  if (p.awning) awning(k, F, -e + 0.35, e - 0.35, 2.76, 1.35, p.awning, p.awning2);
  if (p.shop === 'parcel') {
    panel(k, PAINT, F, -4.7, -0.9, 0, 0.95, -0.45, -0.12, '#3aa79f', 'fulr'); panel(k, WOOD, F, -4.75, -0.85, 0.95, 1.02, -0.5, -0.05, '#e4c08a', L ? 'fu' : 'fudlr');
    if (L < 2) for (const [x, o, s, y] of [[-5.05, 0.42, 0.62, 0], [-4.98, 0.4, 0.44, 0.62], [1.55, 0.36, 0.5, 0], [1.05, 0.4, 0.4, 0]]) carton(k, [x, y, z + o], [s * 1.15, s, s], rng);
  } else if (p.shop === 'breakfast') {
    // A long counter with towers of bamboo steamers and a pot of soy milk.
    panel(k, METAL, F, -1.75, 1.5, 0, 0.86, 0.12, 0.72, '#e3e7e6', 'fulr'); panel(k, WOOD, F, -1.8, 1.55, 0.86, 0.92, 0.08, 0.78, '#f3eee0', 'fulr');
    for (const [x, n] of [[-1.3, 3], [-0.6, 4], [0.1, 2]]) at(x, 0.92, 0.42, () => { for (let i = 0; i < (L ? 1 : n); i++) k.turn(WOOD, [[0.29, i * 0.15], [0.3, i * 0.15 + 0.02], [0.29, L ? n * 0.15 : i * 0.15 + 0.13], ...(L ? [] : [[0.265, i * 0.15 + 0.15]])], k.pick(8, 6, 4), (r, j) => mul('#e0b878', [0.72, 1, 1.05, 0.7][r] * (j % 2 ? 0.96 : 1.04)), { cap: L || i === n - 1 }); });
    if (L < 2) at(0.95, 0.92, 0.42, () => k.turn(METAL, [[0.27, 0], [0.27, 0.36], [0.24, 0.42], [0.06, 0.48], [0.05, 0.54]], k.pick(9, 6), (i, j) => mul(STEEL, j % 3 ? 0.95 : 1.12)));
  } else if (p.shop === 'milktea') {
    // The house sign: a paper cup as tall as a child on the sign board.
    at(e - 1.25, 3.72, 0.05, () => {
      k.turn(PAINT, [[0.36, 0], [0.5, 1.12], [0.55, 1.13], [0.55, 1.24], [0.5, 1.25], [0.42, 1.42]], k.pick(12, 8, 5), (i, j) => (i > 1 ? col('#ffffff') : mul(i ? '#e9b98a' : '#d79a68', 1 + (j % 2) * 0.05)));
      k.rod(PAINT, [[0.1, 1.4, 0], [0.24, 1.95, 0]], 0.06, 0.06, { sides: 6, colors: ['#e2634f', '#f08a70'], end: '#5a2f2a' });
      if (!L) { for (let i = 0; i < 13; i++) { const a = i * 2.4 + 0.3, h = 0.05 + (i % 4) * 0.1, r = 0.34 + h * 0.12; k.cobble(CLAY, [Math.sin(a) * r, h, Math.cos(a) * r], [0.12, 0.12, 0.12], '#6b4334', { sides: 6 }); } k.turn(PAINT, [[0.445, 0.55], [0.485, 0.9]], 12, '#4fae8c', { cap: false }); }
    });
    if (L < 2) for (const x of [-0.6, 0.6, 1.8]) at(x, 0, 0.72, () => stool(k, '#4fae8c'));
  } else if (p.shop === 'inn') {
    for (const s of [-1, 1]) { // round columns carry the balcony
      at(s * 1.75, 0, 0.95, () => k.turn(PAINT, [[0.27, 0], [0.27, 0.22], [0.19, 0.28], [0.17, 3.2], [0.25, 3.3], [0.25, S.G - 0.12]], k.pick(10, 7, 4), (i, j) => mul('#fffaf0', j % 2 ? 0.94 : 1.03)));
      lantern(k, [s * 1.15, 2.7, z + 0.8], 0.3);
      if (L < 2) potted(k, [s * 2.35, 0, z + 0.5], 'tree', 1.25);
    }
  } else if (p.shop === 'repair') {
    // Blue steel canopy on two posts, a stack of tyres, an old television with a plant on it, a fan.
    ribbed(k, METAL, F(-e + 0.1, 2.42, 1.75), F(1.4, 2.42, 1.75), F(-e + 0.1, 2.8, 0.12), F(1.4, 2.8, 0.12), '#4a90c0', { step: 0.36 });
    if (L < 2) {
      for (const x of [-e + 0.25, 1.25]) k.beam(METAL, [x, 0, z + 1.65], [x, 2.45, z + 1.65], 0.08, 0.08, { colors: ['#e9eeee', STEEL], end: null });
      for (let i = 0; i < 4; i++) at(2.35 + (i % 2) * 0.05, i * 0.19, 0.45, () => tyre(k, 0.34, 0.19));
      at(-e + 0.72, 0, 0.42, () => { k.box(WOOD, [0, 0.25, 0], [0.8, 0.5, 0.45], '#c98d56', { faces: 'xXYZ' }); k.box(PAINT, [0, 0.78, 0], [0.72, 0.56, 0.42], '#e9dcc0', { faces: 'xXYZ' }); k.face(GLASS, [[-0.29, 0.58, 0.215], [0.17, 0.58, 0.215], [0.17, 0.98, 0.215], [-0.29, 0.98, 0.215]], [mul('#3f6a72', 1), mul('#3f6a72', 1), mul('#8fc1c4', 1), mul('#8fc1c4', 1)]); potted(k, [0, 1.06, 0], 'pot', 0.7); });
      panel(k, WOOD, F, -3.9, -1.5, 0, 0.8, -0.5, -0.05, '#a9764a', 'fulr'); panel(k, WOOD, F, -3.95, -1.45, 0.8, 0.88, -0.55, 0, '#e0b47c', 'fulr');
    }
  } else if (p.shop === 'store') {
    if (L < 2) {
      at(-4.6, 0, 0.5, () => { k.box(METAL, [0, 0.45, 0], [1.5, 0.9, 0.62], '#f6f7f2', { faces: 'xXYZ' }); k.box(GLASS, [0, 0.93, 0], [1.42, 0.06, 0.56], PANE[1], { faces: 'xXYZ' }); rect(k, METAL, (u, v, o) => [u, v, 0.315 + o], -0.72, 0.72, 0.3, 0.62, 0, '#5bb6d0', '#8fd3e2'); });
      at(4.2, 0, 0.42, () => { k.box(METAL, [0, 0.92, 0], [0.95, 1.84, 0.62], '#1f5a44', { faces: 'xXYZ' }); });
      if (!L) for (const x of [2.5, 3.1]) at(x, 0, 0.4, () => stool(k, '#c9925a'));
    }
    panel(k, METAL, F, -e + 0.3, e - 0.3, 2.62, 2.74, 0, 1.05, '#fbf5e2', L > 1 ? 'fu' : 'fudlr'); // canopy with a lit edge
  } else if (p.shop === 'barber') {
    const x = e - 0.62; // the striped pole turns
    at(x, 1.25, 0.24, () => {
      const move = { kind: 'spin', pivot: [x, 1.7, z + 0.24], axis: [0, 1, 0], speed: 1.6 }, C = { ...GLASS, move }, n = 9, h = k.pick(5, 1, 1), cs = ['#e2452f', '#ffffff', '#3f7fb5'];
      for (let j = 0; j < n; j++) for (let i = 0; i < h; i++) { const a0 = ((j + i * 0.6) / n) * TAU, a1 = a0 + TAU / n, t = (0.6 / n) * TAU, y0 = (i / h) * 0.9, y1 = ((i + 1) / h) * 0.9, q = (a, y) => [Math.sin(a) * 0.12, y, Math.cos(a) * 0.12]; k.face(C, [q(a0, y0), q(a1, y0), q(a1 + (L ? 0 : t), y1), q(a0 + (L ? 0 : t), y1)], mul(cs[j % 3], 1)); }
      for (const y of [-0.1, 0.9]) k.turn(METAL, [[0.16, y], [0.16, y + 0.1]], k.pick(8, 5, 4), STEEL, { bottom: true });
    });
    if (L < 2) { potted(k, [-e + 0.7, 0, z + 0.4], 'tree', 1.1); washing(k, [-2.9, 1.5, z + 0.75], [-1.2, 1.5, z + 0.75], { n: 5, drop: 0.45, colors: ['#ffffff', '#8cc3dc', '#fff4d8', '#5b9fc9', '#ffffff', '#cfe6ee'] }); for (const x of [-2.9, -1.2]) k.beam(METAL, [x, 0, z + 0.75], [x, 1.52, z + 0.75], 0.05, 0.05, { colors: [STEEL, STEEL], end: null }); }
  }
  if (L > 1) return;
  if (p.shop !== 'inn') { potted(k, [e - 0.35, 0, z + 0.42], 'box'); if (p.shop === 'none') for (const x of [-e + 0.5, e - 1.1]) potted(k, [x, 0, z + 0.4], 'pot', 1.1); }
}

export function carton(k, p, s, rng = k.rng) {
  k.at(p, { ry: rng.range(-0.25, 0.25) }, () => {
    const c = mul(rng.pick(['#d3a066', '#dcae76', '#c89257']), rng.range(0.94, 1.08));
    k.box(PAINT, [0, s[1] / 2, 0], s, c, { faces: 'xXYzZ' });
    if (k.level) return;
    const x = s[0] / 2, y = s[1], z = s[2] / 2, t = mul('#f0dca8', 1.05);
    k.face(PAINT, [[-0.04, y * 0.55, z + 0.006], [0.04, y * 0.55, z + 0.006], [0.04, y, z + 0.006], [-0.04, y, z + 0.006]], t);
    k.face(PAINT, [[-0.04, y + 0.006, z], [0.04, y + 0.006, z], [0.04, y + 0.006, -z], [-0.04, y + 0.006, -z]], t);
    k.face(PAINT, [[x * 0.3, y * 0.2, z + 0.007], [x * 0.85, y * 0.2, z + 0.007], [x * 0.85, y * 0.5, z + 0.007], [x * 0.3, y * 0.5, z + 0.007]], mul('#fffaf0', 1));
  });
}

export function stool(k, color) {
  k.turn(PAINT, [[0.17, 0.4], [0.19, 0.43], [0.18, 0.47]], k.pick(8, 5), color, { bottom: true });
  if (!k.level) for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.6; k.beam(PAINT, [Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], [Math.cos(a) * 0.13, 0.41, Math.sin(a) * 0.13], 0.04, 0.04, { colors: [mul(color, 0.8), color], end: null }); }
  else k.turn(PAINT, [[0.16, 0], [0.12, 0.4]], 4, mul(color, 0.75), { cap: false });
}

export function tyre(k, r, h) {
  k.turn(PAINT, [[r * 0.86, 0], [r, h * 0.25], [r, h * 0.75], [r * 0.86, h], [r * 0.5, h]], k.pick(11, 7, 5), (i, j) => mul(RUBBER, [0.8, 1.15, 1.3, 1.5, 1][i] * (j % 2 ? 1 : 1.12)), { cap: false });
}

function upperFloor(k, S, W, i) {
  const { p, G, U } = S, L = k.level, { rng } = k, F = W.front, y = G + (i - 1) * U, e = p.w / 2 - 0.5;
  const kinds = [...p.bays]; if (i % 2 === 0) kinds.reverse();
  const wide = kinds.map((b) => (b === 'b' ? 1.35 : b === 'v' ? 0.45 : 1)), sum = wide.reduce((a, b) => a + b, 0);
  if (L < 2) panel(k, PAINT, F, -e - 0.5, e + 0.5, y - 0.1, y + 0.08, 0, 0.13, p.trim, 'fudlr');
  let u = -e;
  kinds.forEach((b, j) => {
    const w = (wide[j] / sum) * 2 * e, x = u + w / 2; u += w;
    if (b === 'v') { if (L < 2) for (let q = 0; q < 4; q++) panel(k, PAINT, F, x - 0.17, x + 0.17, y + 0.75 + q * 0.42, y + 1.03 + q * 0.42, 0, 0.04, p.accent, 'f'); return; }
    if (b === 'b') { balcony(k, S, F, x, w - 0.3, y, i); return; }
    const ww = Math.min(w - 0.7, b === 'd' ? 2.6 : 1.75);
    if (L < 2) tiles(k, F, x - ww / 2 - 0.12, x + ww / 2 + 0.12, y + 0.16, y + 0.78, 0.03, p.accent, { size: [0.31, 0.31], second: p.second });
    else rect(k, PAINT, F, x - ww / 2, x + ww / 2, y + 0.1, y + 0.78, 0.03, mix(p.accent, p.second, 0.5));
    window_(k, F, x, y + 1.68, ww, 1.45, { frame: p.frame, bars: [ww > 1.9 ? 2 : 1, 1], hood: p.trim, flowers: rng() < 0.45, sill: p.trim });
  });
}

function balcony(k, S, F, x, w, y, floor) {
  const { p, U } = S, L = k.level, { rng } = k, out = 1.05, z = p.d / 2;
  window_(k, F, x, y + 1.2, Math.min(2.2, w * 0.7), 2.2, { frame: p.frame, bars: [1, 1], door: true });
  panel(k, PAINT, F, x - w / 2, x + w / 2, y - 0.14, y + 0.06, 0, out, p.trim, L > 1 ? 'fud' : 'fudlr');
  // Low tiled wall with a steel rail above it.
  if (L > 1) { rect(k, PAINT, F, x - w / 2, x + w / 2, y, y + 0.95, out, p.accent); return; }
  panel(k, PAINT, F, x - w / 2, x + w / 2, y + 0.06, y + 0.5, out - 0.1, out - 0.01, p.second, 'ulr');
  tiles(k, F, x - w / 2, x + w / 2, y + 0.06, y + 0.5, out, p.accent, { size: [0.4, 0.44], second: p.second, share: 0.3 });
  rect(k, PAINT, (u, v, o) => F(-u + 2 * x, v, o), x - w / 2, x + w / 2, y + 0.06, y + 0.5, out - 0.11, mul(p.second, 0.8));
  for (const s of [-1, 1]) panel(k, PAINT, F, s < 0 ? x - w / 2 : x + w / 2 - 0.1, s < 0 ? x - w / 2 + 0.1 : x + w / 2, y + 0.06, y + 0.5, 0, out - 0.05, p.accent, 'ulr');
  const P = (u, o) => F(u, y + 0.5, o), h = 0.55, a = P(x - w / 2 + 0.05, 0), b = P(x - w / 2 + 0.05, out - 0.05), c = P(x + w / 2 - 0.05, out - 0.05), d = P(x + w / 2 - 0.05, 0);
  if (L) railing(k, b, c, h, { fill: '#b8cdd0' });
  else { railing(k, b, c, h, { step: 0.4 }); railing(k, a, b, h, { step: 0.6 }); railing(k, c, d, h, { step: 0.6 }); }
  const what = (floor + (rng() < 0.5 ? 1 : 0)) % 3;
  if (what < 2 || p.shop === 'inn') washing(k, F(x - w / 2 + 0.1, y + U - 0.5, 0.8), F(x + w / 2 - 0.1, y + U - 0.5, 0.8), { n: k.pick(5, 3, 1), drop: 0.85 });
  if (what > 0) flowerBox(k, (u, v, o) => F(u, v, o + out - 0.05), x - w * 0.36, x + w * 0.36, y + 0.62, 0.3);
  else if (!L) potted(k, [x + w / 2 - 0.38, y + 0.06, z + 0.55], 'tree', 0.95);
}

/** Air conditioner on a wall, its fan as a dark disc. */
export function aircon(k, at, u, v) {
  panel(k, METAL, at, u - 0.43, u + 0.43, v, v + 0.6, 0.08, 0.42, '#f4f3ec', k.level ? 'fu' : 'fudlr');
  if (k.level) return;
  const disc = (r, o, c) => k.face(METAL, Array.from({ length: 9 }, (_, i) => at(u - 0.12 + Math.cos((i / 9) * TAU) * r, v + 0.3 + Math.sin((i / 9) * TAU) * r, o)), mul(c, 1));
  disc(0.25, 0.43, '#8e9ca0'); disc(0.08, 0.436, '#dfe5e4');
  for (const s of [-0.3, 0.3]) panel(k, METAL, at, u + s - 0.03, u + s + 0.03, v - 0.08, v, 0, 0.44, '#9aa5a6', 'fdlr');
  panel(k, METAL, at, u + 0.45, u + 0.5, v - 1.1, v + 0.2, 0, 0.05, '#ece8dc', 'flr');
}

function sideWalls(k, S, W) {
  const { p, G, U, top } = S, L = k.level, { rng } = k;
  for (const at of [W.left, W.right, W.back]) {
    const h = at.half, n = at === W.back ? 2 : 1;
    if ((L > 1 && at !== W.back && p.floors < 2) || (p.mural && at === W.right)) continue;
    for (let i = 0; i < p.floors; i++) {
      const y = i ? G + (i - 1) * U : 0;
      if (!i && at !== W.back) continue;
      for (let j = 0; j < n; j++) window_(k, at, n > 1 ? lerp(-h * 0.5, h * 0.5, j) : (at === W.left ? 1 : -1) * h * 0.28, y + 1.7, 1.1, 1.15, { frame: p.frame, curtain: rng() < 0.6 ? '#f6ead2' : null, sill: p.trim });
      if (L < 2 && i && at !== W.back && rng() < 0.8) aircon(k, at, (at === W.left ? -1 : 1) * h * 0.3, y + 0.55);
    }
    if (L < 1) k.rod(METAL, [at(at.half - 0.28, 0, 0.1), at(at.half - 0.28, top + 0.1, 0.1)], 0.06, 0.06, { sides: 5, colors: ['#e9e4d6', '#fbf8ee'], caps: [false, false] });
  }
}

/** Life on the flat roof: parapet, stair house, solar water heater, tank, washing, vegetables. */
function roofTerrace(k, S, W, crown) {
  const { p, top } = S, L = k.level, { rng } = k, e = p.w / 2, z = p.d / 2, t = 0.2, floor = '#d79a76';
  k.face(PAINT, [[-e, top, z], [e, top, z], [e, top, -z], [-e, top, -z]], mul(L ? mix(floor, p.side, 0.3) : floor, 0.95));
  const inn = mul(p.side, 0.86);
  if (L < 2) for (const at of [W.front, W.back, W.left, W.right]) {
    const h = at.half;
    k.face(PAINT, [at(h - t, top, -t), at(-h + t, top, -t), at(-h + t, crown, -t), at(h - t, crown, -t)], inn);
    panel(k, PAINT, at, -h - 0.06, h + 0.06, crown, crown + 0.12, -t - 0.05, 0.1, at === W.front ? p.accent : p.trim, L ? 'fud' : 'fudlr');
    if (!L) k.face(PAINT, [at(h, crown, -t - 0.05), at(-h, crown, -t - 0.05), at(-h, crown + 0.12, -t - 0.05), at(h, crown + 0.12, -t - 0.05)], inn);
  }
  // Stair house at the back, with a coloured roof.
  const sw = Math.min(3, p.w * 0.42), sd = 2.9, sx = -e + sw / 2 + 0.02, sz = -z + sd / 2 + 0.02, sh = 2.45, hut = walls(sw, sd), H = (f) => (u, v, o) => { const q = f(u, v, o); return [q[0] + sx, q[1] + top, q[2] + sz]; };
  for (const n of ['front', 'right', 'left', 'back']) rect(k, PAINT, H(hut[n]), -hut[n].half, hut[n].half, 0, sh, 0, mul(p.wall, 0.94), p.wall);
  k.box(PAINT, [sx, top + sh + 0.1, sz], [sw + 0.6, 0.2, sd + 0.6], p.accent, { vary: 0.03, faces: L > 1 ? 'xXYZz' : 'xXyYzZ' });
  if (L < 2) { rect(k, METAL, H(hut.front), -0.42, 0.42, 0, 2, 0.02, mul(p.accent, 0.7), mul(p.accent, 0.85)); }
  if (p.heater) heater(k, [sx + sw / 2 + 1.35, top, -z + 1.15], p.w > 9.5 ? 2 : 1);
  if (p.tank) k.at([sx, top + sh + 0.2, sz], {}, () => { k.turn(METAL, [[0.62, 0.12], [0.66, 0.2], [0.66, 1.05], [0.5, 1.25], [0.14, 1.32]], k.pick(12, 7, 5), (i, j) => mul(STEEL, [0.8, 1, 1.05, 1.12, 1.15][i] * (j % 3 ? 0.96 : 1.1))); if (!L) for (let q = 0; q < 3; q++) k.turn(METAL, [[0.665, 0.36 + q * 0.24], [0.69, 0.39 + q * 0.24], [0.665, 0.42 + q * 0.24]], 12, mul(STEEL, 1.1), { cap: false }); });
  if (p.laundry && L < 2) {
    const a = [e * 0.18, top + 1.95, z - 0.9], b = [e - 0.5, top + 1.95, z - 1.5];
    for (const q of [a, b]) k.beam(METAL, [q[0], top, q[2]], [q[0], q[1] + 0.05, q[2]], 0.055, 0.055, { colors: [STEEL, '#f3f6f5'], end: null });
    washing(k, a, b, { n: k.pick(4, 3), drop: 1.25, colors: ['#fdf8ea', '#f4b9a8', '#8cc3dc', '#f6d97e', '#b7dba4', '#fdf8ea'] });
  }
  if (p.garden) {
    if (L < 2) for (let i = 0; i < k.pick(4, 2); i++) potted(k, [lerp(-e + 0.75, e * 0.1, i / 3), top, z - 0.55], i % 2 ? 'tree' : 'box', 1.05);
    if (p.garden > 1) { // pergola with a gourd vine
      const x0 = -e + 0.6, x1 = e * 0.05, z0 = z - 3, z1 = z - 0.5, y = top + 2.15;
      if (L < 2) for (const x of [x0, x1]) for (const q of [z0, z1]) k.beam(WOOD, [x, top, q], [x, y, q], 0.1, 0.1, { colors: ['#a9764a', '#c99a63'], end: null });
      for (let i = 0; i < k.pick(9, 4, 1); i++) k.cobble(LEAF, L > 1 ? [(x0 + x1) / 2, y - 0.1, (z0 + z1) / 2] : [lerp(x0, x1, rng()), y - 0.12, lerp(z0, z1, rng())], L > 1 ? [x1 - x0, 0.5, z1 - z0] : [rng.range(1.1, 1.6), rng.range(0.34, 0.5), rng.range(0.9, 1.3)], LEAVES[i % 3], { sides: 6 });
      if (!L) for (let i = 0; i < 4; i++) { const q = [lerp(x0 + 0.3, x1 - 0.3, i / 3), y - 0.55, z1 + rng.range(-0.3, 0.1)]; k.cobble(CLAY, q, [0.24, 0.42, 0.24], '#e8a13c', { sides: 6 }); }
    }
  }
  if (p.cap) { // hat of glazed tiles over the parapet
    const out = 0.75, y0 = crown - 0.1, y1 = crown + 0.62, c = { step: 0.62, rib: 0.08, under: true };
    for (const at of [W.front, W.left, W.right, W.back]) ribbed(k, CLAY, at(-at.half - out, y0, out), at(at.half + out, y0, out), at(-at.half + 0.1, y1, -0.1), at(at.half - 0.1, y1, -0.1), p.cap, c);
    if (L < 2) for (const at of [W.front, W.left, W.right, W.back]) k.beam(CLAY, at(-at.half + 0.1, y1 + 0.04, -0.1), at(at.half - 0.1, y1 + 0.02, -0.1), 0.3, 0.34, { colors: [mul(p.cap, 0.85), p.cap], end: null });
  }
}

/** Solar water heater: n sets of dark glass tubes under a steel drum. */
export function heater(k, p, n = 1) {
  const L = k.level;
  k.at(p, {}, () => {
    for (let s = 0; s < n; s++) {
      const x = s * 2.05, w = 1.75, y0 = 0.28, y1 = 1.28, z0 = 0.75, z1 = -0.35, P = (u, t, o = 0) => [x + (u - 0.5) * w, lerp(y0, y1, t) + o * 0.74, lerp(z0, z1, t) + o * 0.67];
      k.face(METAL, [P(0, 0), P(1, 0), P(1, 1), P(0, 1)], [mul('#2a4668', 1), mul('#2a4668', 1), mul('#49719a', 1), mul('#49719a', 1)]);
      if (!L) for (let i = 0; i < 8; i++) { const u = (i + 0.5) / 8; k.face(METAL, [P(u - 0.032, 0, 0.03), P(u + 0.008, 0, 0.05), P(u + 0.008, 1, 0.05), P(u - 0.032, 1, 0.03)], [mul('#5f8db8', 1), mul('#5f8db8', 1), mul('#a7cbe4', 1), mul('#a7cbe4', 1)]); }
      drum(k, METAL, [x - w * 0.54, y1 + 0.2, z1 - 0.02], [x + w * 0.54, y1 + 0.2, z1 - 0.02], 0.27, '#e9efef', k.pick(9, 6, 4));
      if (L > 1) continue;
      for (const u of [0.04, 0.96]) { k.beam(METAL, [P(u, 0)[0], 0, z0], P(u, 0), 0.05, 0.05, { colors: [STEEL, STEEL], end: null }); k.beam(METAL, [P(u, 0)[0], 0, z1 - 0.1], P(u, 1), 0.05, 0.05, { colors: [STEEL, STEEL], end: null }); if (!L) k.beam(METAL, P(u, 0, -0.03), P(u, 1, -0.03), 0.06, 0.05, { colors: [STEEL, STEEL], end: null }); }
    }
  });
}

/** Flight of concrete steps up the side of the house to the first floor. */
function outerStairs(k, S) {
  const { p, G } = S, L = k.level, x = p.stairs * (p.w / 2 + 0.62), z0 = p.d / 2 - 0.6, run = 5.6, n = k.pick(16, 6, 1), c = mul(CONCRETE, 1.04);
  for (let i = 0; i < n; i++) {
    const y = ((i + 1) / n) * G, z = z0 - (i / n) * run, b = run / n, low = Math.max(-0.7, y - 1.1);
    if (L > 1) { const P = (q, w, v) => [x + q * 0.6, w, v]; k.face(PAINT, [P(-1, 0, z0), P(1, 0, z0), P(1, G, z0 - run), P(-1, G, z0 - run)], c); for (const s of [-1, 1]) { const f = [P(s, -0.7, z0), P(s, 0, z0), P(s, G, z0 - run), P(s, G - 1.2, z0 - run)]; k.face(PAINT, s < 0 ? f : f.reverse(), mul(c, 0.86)); } continue; }
    k.box(PAINT, [x, (y + low) / 2, z - b / 2], [1.2, y - low, b * 1.02], c, { faces: 'xXYZ', tone: [1.04, 0.86], vary: 0.02 });
  }
  if (L > 1) return;
  k.box(PAINT, [x, G - 0.12, z0 - run - 0.65], [1.2, 0.24, 1.3], c, { faces: 'xXyYzZ' });
  const o = x + p.stairs * 0.55; // rail on the outer side
  const m = k.pick(8, 1);
  for (let i = 0; i < m; i++) { const a = [o, (i / m) * G, z0 - (i / m) * run], b = [o, ((i + 1) / m) * G, z0 - ((i + 1) / m) * run]; k.beam(METAL, [a[0], a[1] + 1.05, a[2]], [b[0], b[1] + 1.05, b[2]], 0.07, 0.07, { colors: [p.accent, p.accent], end: null }); if (!L) k.beam(METAL, [a[0], a[1], a[2]], [a[0], a[1] + 1.05, a[2]], 0.045, 0.045, { colors: [STEEL, STEEL], end: null }); }
}

// ------------------------------------------------------------------ old houses: plaster, timber, grey tiles

const TIMBER = (p) => [mul(p.timber, 0.85), mul(p.timber, 1.2)];

/** Leaf of a lattice door or window: a pale paper or glass field behind crossed bars. */
export function lattice(k, at, u0, u1, v0, v1, o, color, { foot = 0.32, cells = [3, 5] } = {}) {
  const f = 0.05, m = lerp(v0, v1, foot), c = col(color), L = k.level;
  rect(k, WOOD, at, u0, u1, v0, v1, o, mul(c, 0.9), c);
  rect(k, GLASS, at, u0 + f, u1 - f, m + f, v1 - f, o + 0.015, mul('#e3cf9e', 0.9), mul('#f7ead0', 1));
  if (L) return;
  const b = (a0, a1, b0, b1) => rect(k, WOOD, at, a0, a1, b0, b1, o + 0.04, mul(c, 1.08));
  for (let i = 1; i < cells[0]; i++) { const u = lerp(u0 + f, u1 - f, i / cells[0]); b(u - 0.013, u + 0.013, m + f, v1 - f); }
  for (let i = 1; i < cells[1]; i++) { const v = lerp(m + f, v1 - f, i / cells[1]); b(u0 + f, u1 - f, v - 0.013, v + 0.013); }
  if (foot > 0.1) rect(k, WOOD, at, u0 + f * 1.6, u1 - f * 1.6, v0 + f * 1.6, m - f * 0.5, o + 0.02, mul(c, 1.16));
}

function oldHouse(k, params) {
  const S = houseShape(params), { p, G, U, top } = S, L = k.level, { rng } = k, e = p.w / 2, z = p.d / 2, W = walls(p.w, p.d), F = W.front;
  const over = 0.85, eave = top + 0.08, rise = (z + over) * 0.56, ridge = eave + rise, white = col(p.wall), c = TIMBER(p), stepped = p.gable === 'stepped';
  const gableY = (q) => ridge - rise * (Math.abs(q) / (z + over)) - 0.12;
  // Plaster box with gables.
  for (const [at, n] of [[F, 'front'], [W.back, 'back']]) {
    const upper = p.floors > 1 && n === 'front' && p.gallery;
    const head = gableY(z) + 0.05; // up to the roof behind the eaves
    rect(k, PAINT, at, -e, e, -0.7, upper ? G : head, 0, mul(white, 0.82), white);
    if (upper) rect(k, WOOD, at, -e, e, G, head, 0, mul(p.timber, 1.1), mul(p.timber, 1.35));
  }
  for (const at of [W.left, W.right]) k.face(PAINT, [at(-z, -0.7), at(z, -0.7), at(z, gableY(z)), at(0, gableY(0)), at(-z, gableY(z))], [mul(white, 0.82), mul(white, 0.82), white, mul(white, 1.03), white]);
  for (const at of [F, W.back, W.left, W.right]) { if (L < 2) panel(k, STONE, at, -at.half - 0.06, at.half + 0.06, -0.7, 0.42, 0, 0.08, '#9b978c', 'fulr'); }
  tiledRoof(k, { hx: e + (stepped ? -0.1 : 0.6), hz: z + over, eave, ridge, colors: p.roofTiles, ends: !stepped, lift: stepped ? 0 : 0.28 });
  if (stepped) steppedGables(k, p, { e, z, ridge, rise, over, white });
  else if (L < 2) for (const at of [W.left, W.right]) { // exposed frame in the gable
    const post = (u) => k.beam(WOOD, at(u, 0.42, 0.03), at(u, gableY(u) - 0.05, 0.03), 0.17, 0.08, { colors: c, end: null, up: at(0, 0, 1).map((a, i) => a - at(0, 0, 0)[i]), back: false });
    for (const u of [-z + 0.1, -z * 0.45, 0, z * 0.45, z - 0.1]) post(u);
    for (const v of [G, top - (p.floors > 1 ? 0.05 : 0.6), top + rise * 0.42]) { const h = Math.min(z - 0.05, (1 - (v - eave) / rise) * (z + over) - 0.1); k.beam(WOOD, at(-h, v, 0.035), at(h, v, 0.035), 0.15, 0.08, { colors: c, end: null, up: at(0, 0, 1).map((a, i) => a - at(0, 0, 0)[i]), back: false }); }
  }
  // Front: posts, doors, windows.
  const n = Math.max(3, Math.round(p.w / 2.9)) | 1, step = p.w / n, tea = p.shop === 'tea', red = tea ? '#a8452f' : mul(p.timber, 1.25);
  if (L < 2) for (let i = 0; i <= n; i++) k.beam(WOOD, F(lerp(-e + 0.12, e - 0.12, i / n), 0, 0.07), F(lerp(-e + 0.12, e - 0.12, i / n), top, 0.07), 0.22, 0.16, { colors: c, end: null, up: [0, 0, 1], back: false });
  if (L < 2) for (let f = 1; f <= p.floors; f++) k.beam(WOOD, F(-e, G + (f - 1) * U - 0.12, 0.09), F(e, G + (f - 1) * U - 0.12, 0.09), 0.26, 0.16, { colors: c, end: null, up: [0, 0, 1], back: false });
  for (let f = 0; f < p.floors; f++) for (let i = 0; i < n; i++) {
    const x = -e + (i + 0.5) * step, y = f ? G + (f - 1) * U : 0, mid = i === n >> 1, w = step - 0.5;
    if ((tea && !f) || (p.gallery && f)) { const m = f ? 3 : 4, a = x - w / 2; for (let q = 0; q < m; q++) lattice(k, F, a + (q / m) * w + 0.02, a + ((q + 1) / m) * w - 0.02, y + (f ? 0.75 : 0.12), y + (f ? 2.3 : 2.5), 0.04, red, { foot: f ? 0 : 0.34, cells: [2, f ? 4 : 5] }); } else if (mid && !f) {
      for (const s of [0, 1]) { const a = x - 0.8 + s * 0.8; panel(k, WOOD, F, a + 0.02, a + 0.78, 0.1, 2.3, 0, 0.07, p.accent, L ? 'f' : 'fulr'); if (!L) { for (const v of [0.55, 1.15, 1.75]) panel(k, WOOD, F, a + 0.1, a + 0.7, v, v + 0.42, 0.07, 0.09, mul(p.accent, 1.15), 'fu'); panel(k, METAL, F, a + (s ? 0.06 : 0.64), a + (s ? 0.14 : 0.72), 1.15, 1.27, 0.09, 0.14, '#e8c06a'); } }
      if (L < 2) panel(k, WOOD, F, x - 0.95, x + 0.95, 2.3, 2.48, 0, 0.13, p.timber, 'fudlr');
    } else window_(k, F, x, y + 1.62, Math.min(1.5, w - 0.3), 1.2, { frame: p.accent, sill: '#c9a878', bars: [2, 1], flowers: rng() < 0.55, curtain: '#f6ead2' });
  }
  for (let j = 0; j < 2; j++) for (let f = 0; f < p.floors; f++) window_(k, W.back, (j - 0.5) * p.w * 0.5, (f ? G + (f - 1) * U : 0) + 1.65, 1.1, 1.05, { frame: p.accent, curtain: null, sill: '#c9a878' });
  if (L < 2) panel(k, STONE, F, -1.3, 1.3, -0.5, 0.1, 0, 0.75, '#b5b0a4', 'fulr');
  if (p.gallery) gallery(k, S, F, step, n);
  oldYard(k, S, F);
}

/** Gable walls that climb over the roof in steps, each with its own little cap of tiles. */
function steppedGables(k, p, { e, z, ridge, rise, over, white }) {
  const L = k.level;
  for (const s of [-1, 1]) for (const [a, b, up] of [[-1.05, -0.62, 0], [-0.62, -0.24, 1], [-0.24, 0.24, 2], [0.24, 0.62, 1], [0.62, 1.05, 0]]) {
    const y1 = ridge - rise * (up === 2 ? 0 : up ? 0.24 : 0.62) * (z / (z + over)) + 0.45, m = ((a + b) / 2) * z, len = (b - a) * z, x = s * (e + 0.02);
    k.box(PAINT, [x, (y1 + ridge - rise * 1.05) / 2, m], [0.36, y1 - ridge + rise * 1.05, len], white, { faces: L > 1 ? 'xXzZ' : 'xXYzZ', tone: [1, 0.94], vary: 0.02 });
    k.box(CLAY, [x, y1 + 0.07, m], [0.72, 0.13, len + 0.34], p.roofTiles[0], { faces: L > 1 ? 'xXYzZ' : 'xXyYzZ', vary: 0.04 });
    if (L < 2) k.box(CLAY, [x, y1 + 0.2, m], [0.3, 0.16, len + 0.5], p.roofTiles[1], { faces: 'xXYzZ', vary: 0.04 });
  }
}

/** Open wooden gallery along the upper floor, on posts, with lanterns under it. */
function gallery(k, S, F, step, n) {
  const { p, G, top } = S, L = k.level, e = p.w / 2, out = 1.05, c = TIMBER(p), z = p.d / 2;
  panel(k, WOOD, F, -e, e, G - 0.2, G, 0, out, mul(p.timber, 1.25), L > 1 ? 'fud' : 'fudlr');
  const a = F(-e + 0.1, G, out - 0.08), b = F(e - 0.1, G, out - 0.08);
  railing(k, a, b, 0.92, { color: mul(p.timber, 1.45), step: 0.34, thick: 0.06 });
  if (L < 2) for (const s of [-1, 1]) railing(k, F(s * (e - 0.1), G, 0), F(s * (e - 0.1), G, out - 0.08), 0.92, { color: mul(p.timber, 1.45), step: 0.5, thick: 0.06 });
  if (L < 2) for (let i = 0; i <= n; i++) { const x = lerp(-e + 0.12, e - 0.12, i / n); k.beam(WOOD, [x, 0, z + out - 0.1], [x, top + 0.05, z + out - 0.1], 0.18, 0.18, { colors: c, end: null }); if (!L) k.box(STONE, [x, 0.08, z + out - 0.1], [0.34, 0.2, 0.34], '#b5b0a4', { top: 0.8 }); }
  if (p.shop === 'tea') { for (const i of k.pick([0, 1, 3, 4], [0, 4], [])) if (i < n) lantern(k, [lerp(-e, e, (i + 0.5) / n), G - 0.22, z + out - 0.25], 0.27); }
}

/** Things of the people who live in the old houses. */
function oldYard(k, S, F) {
  const { p, G, top } = S, L = k.level, { rng } = k, e = p.w / 2, z = p.d / 2;
  if (L > 1) return;
  if (p.shop === 'granny') {
    // Maize and chillies drying under the eaves, jars of pickles by the door.
    const y = p.gallery ? G - 0.28 : top - 0.35, o = p.gallery ? 0.75 : 0.35;
    for (let i = 0; i < k.pick(7, 3); i++) {
      const x = lerp(-e + 0.7, e - 0.7, i / k.pick(6, 2));
      if (Math.abs(x) < 0.9) continue;
      const chilli = i % 2;
      k.at([x, y, z + o], {}, () => { for (let j = 0; j < k.pick(4, 2); j++) k.cobble(CLAY, [rng.range(-0.04, 0.04), -0.24 - j * 0.17, rng.range(-0.04, 0.04)], [chilli ? 0.2 : 0.26, 0.24, chilli ? 0.2 : 0.26], chilli ? '#d8402c' : '#f2b83a', { sides: 5, simple: true }); });
    }
    for (const [x, s] of [[-2.6, 1], [-2.05, 0.8], [-3.05, 0.75]]) k.at([x, 0, z + 0.5], { s }, () => { k.turn(CLAY, [[0.17, 0], [0.31, 0.24], [0.3, 0.42], [0.18, 0.56], [0.21, 0.6]], k.pick(9, 6), (i, j) => mul('#8a5236', [0.8, 1.05, 1.2, 0.95, 1.15][i] * (j % 2 ? 0.95 : 1.06)), { cap: false }); k.turn(CLAY, [[0.2, 0.58], [0.2, 0.62], [0.06, 0.68]], k.pick(9, 6), '#5d3a2a'); });
    potted(k, [2.7, 0, z + 0.5], 'box', 1.1); potted(k, [3.45, 0, z + 0.45], 'pot', 1.1);
  } else if (p.shop === 'tea') {
    for (const x of [-4.4, 4.3]) k.at([x, 0, z + 1.9], {}, () => { k.turn(WOOD, [[0.08, 0], [0.09, 0.66], [0.48, 0.7], [0.48, 0.76]], k.pick(8, 6), '#b98455'); if (!L) { k.turn(CLAY, [[0.07, 0.76], [0.1, 0.82], [0.06, 0.9]], 6, '#6f9a86'); for (const s of [-1, 1]) k.at([s * 0.75, 0, 0], {}, () => stool(k, '#a9764a')); } });
    potted(k, [-e + 0.4, 0, z + 1.4], 'tree', 1.2); potted(k, [e - 0.4, 0, z + 1.4], 'tree', 1.2);
  } else {
    potted(k, [-e + 0.7, 0, z + 0.45], 'tree', 1.15); potted(k, [e - 0.9, 0, z + 0.45], 'box', 1.1); potted(k, [e - 1.7, 0, z + 0.42], 'pot');
    if (p.laundry) { const a = F(-e + 1, 1.75, 1.1), b = F(-1.7, 1.75, 1.1); for (const q of [a, b]) k.beam(WOOD, [q[0], 0, q[2]], [q[0], 1.8, q[2]], 0.06, 0.06, { colors: ['#a9764a', '#c99a63'], end: null }); washing(k, a, b, { n: 4, drop: 0.95 }); }
  }
  k.cobble(GLASS, [0, G - 0.62, z + (p.gallery ? 0.5 : 0.24)], [0.2, 0.22, 0.2], '#fff3cf', { sides: 6 }); // the bulb over the door
}

const house = (k, p) => (p.style === 'old' ? oldHouse(k, p) : tileHouse(k, p));

define('town.house', {
  description: 'House of the modern mountain town, front towards +Z (w along the front, d deep, foot 0.7 m below y = 0). style "tile": tall and narrow with a flat roof (solar water heater, tank, stair house, washing, vegetables), bands of coloured tiles, balconies, sign board; style "old": grey tiled roof, white plaster, dark timber (gable "timber" or "stepped", gallery: 1). shop picks the ground floor: parcel, breakfast, milktea, inn, repair, store, barber, tea, granny, none. Ready parameter sets: src/game/town/buildings.js. Texts and goods are painted by the sign layer.',
  radius: 5.5, params: HOUSE, build: house, signs: houseSigns, anchors: houseAnchors, steam: houseSteam,
});

// ------------------------------------------------------------------ the temple half-way up the mountain

const TEMPLE = { w: 16, d: 9, wall: '#fbf5e6', timber: '#7d4a34', door: '#a65a38', roofTiles: SLATE };
const HALL_W = (p) => p.w * 0.52;

define('town.temple', {
  description: 'Small friendly mountain house of the wardens (16 x 9 m, 7 m high), front towards +Z: a hall with a grey tiled roof, a row of wooden lattice doors behind a veranda, two lower wings with round windows, stone base with two steps, a robe on the line, a radio aerial and a solar lamp. No figures.',
  radius: 8, params: TEMPLE,
  signs: (p) => [{ id: 'plaque-temple', at: [0, 3.02, p.d / 2 + 0.33], w: 2.3, h: 0.78, glow: 0.3 }, { id: 'couplet-tl', at: [-2.98, 1.75, p.d / 2 - 0.88], w: 0.3, h: 1.85, glow: 0 }, { id: 'couplet-tr', at: [2.98, 1.75, p.d / 2 - 0.88], w: 0.3, h: 1.85, glow: 0 }],
  anchors: (p) => ({ glow: [[-2.1, 2.45, p.d / 2 - 0.2, 1.2, 0.9], [2.1, 2.45, p.d / 2 - 0.2, 1.2, 0.9]] }),
  build(k, p) {
    const L = k.level, z = p.d / 2, hw = HALL_W(p) / 2, wing = p.w / 2 - hw, base = 0.32, c = [mul(p.timber, 0.88), mul(p.timber, 1.18)], H = 3.45, front = z - 1.35;
    k.box(STONE, [0, base / 2 - 0.5, 0], [p.w + 0.5, base + 1, p.d + 0.3], '#b9b3a4', { faces: 'xXYzZ', vary: 0.03 });
    if (L < 2) for (const i of [0, 1]) k.box(STONE, [0, (0.08 + i * 0.1) / 2 - 0.2, z + 0.75 - i * 0.33], [4.4 - i * 0.5, 0.48 + i * 0.1, 0.4], '#c6c0b1', { faces: 'xXYZ', vary: 0.03 });
    // Hall.
    const F = (u, v, o = 0) => [u, v + base, front + o], ridgeY = 6.65, eave = H + base, hz = z + 0.85;
    rect(k, WOOD, F, -hw, hw, 0, H, 0, mul(p.timber, 0.8), mul(p.timber, 1.05));
    for (const s of [-1, 1]) {
      const g = (q) => ridgeY - (ridgeY - eave) * (Math.abs(q) / hz) - 0.15, P = (q, v) => [s * hw, v, s > 0 ? -q : q];
      k.face(PAINT, [P(-z + 0.25, base), P(z - 0.25, base), P(z - 0.25, g(z)), P(0, g(0)), P(-z + 0.25, g(z))], [mul(p.wall, 0.88), mul(p.wall, 0.88), p.wall, p.wall, p.wall].map(col));
      if (L < 2) for (const q of [-2.2, 0, 2.2]) k.beam(WOOD, [s * (hw + 0.03), H, q], [s * (hw + 0.03), g(q) - 0.05, q], 0.16, 0.08, { colors: c, end: null, up: [s, 0, 0], back: false });
    }
    rect(k, PAINT, (u, v, o) => [-u, v, -z + 0.25 - o], -hw, hw, base, eave + 0.1, 0, mul(p.wall, 0.86), p.wall);
    tiledRoof(k, { hx: hw + 0.55, hz, eave, ridge: ridgeY, colors: p.roofTiles, lift: 0.42 });
    // Doors: six leaves, the middle pair standing open a little.
    const n = 6, dw = (hw * 2 - 1.9) / n;
    for (let i = 0; i < n; i++) lattice(k, F, -hw + 0.95 + i * dw + 0.03, -hw + 0.95 + (i + 1) * dw - 0.03, 0.08, 2.75, 0.05, p.door, { foot: 0.36, cells: [3, 6] });
    if (L < 2) panel(k, WOOD, F, -hw + 0.7, hw - 0.7, 2.75, 3.0, 0, 0.12, p.timber);
    // Veranda: four posts on stone drums, beams, the plaque.
    for (const x of [-hw + 0.3, -hw * 0.42, hw * 0.42, hw - 0.3]) {
      k.rod(WOOD, [[x, base, z - 0.35], [x, eave + 0.2, z - 0.35]], 0.15, 0.14, { sides: 8, colors: [mul(p.door, 0.82), mul(p.door, 1.1)], caps: [false, false] });
      if (L < 2) { k.turn(STONE, [[0.27, base], [0.29, base + 0.1], [0.2, base + 0.24]], k.pick(8, 5), '#d2ccbd', { cap: false }); k.beam(WOOD, [x, H + 0.05, front], [x, H + 0.05, z + 0.25], 0.16, 0.22, { colors: c }); }
    }
    k.beam(WOOD, [-hw, H + 0.12, z - 0.35], [hw, H + 0.12, z - 0.35], 0.18, 0.3, { colors: c });
    k.box(WOOD, [0, 3.02, z + 0.26], [2.5, 0.96, 0.1], '#3b2a22', { faces: 'xXyYzZ', vary: 0.02 });
    if (!L) for (const x of [-1, 1]) k.beam(WOOD, [x, 3.45, z - 0.3], [x, 3.3, z + 0.22], 0.05, 0.05, { colors: c, end: null });
    for (const s of [-1, 1]) lantern(k, [s * 2.1, 2.98, z - 0.1], 0.25, '#f1d9a0');
    // Wings, lower and set back, each with a round window.
    for (const s of [-1, 1]) {
      const x = s * (hw + wing / 2), wz = z - 1.75, W = walls(wing, wz + z - 0.4), D = (at) => (u, v, o = 0) => { const q = at(u, v, o); return [q[0] + x, q[1] + base, q[2] + (wz - z + 0.4) / 2]; }, h = 2.65, half = (wz + z - 0.4) / 2, rh = 1.55;
      const Fw = D(W.front), out = D(s > 0 ? W.right : W.left);
      rect(k, PAINT, Fw, -wing / 2, wing / 2, 0, h, 0, mul(p.wall, 0.88), p.wall); rect(k, PAINT, D(W.back), -wing / 2, wing / 2, 0, h, 0, mul(p.wall, 0.86), p.wall);
      k.face(PAINT, [out(-half, 0), out(half, 0), out(half, h), out(0, h + rh - 0.2), out(-half, h)], [mul(p.wall, 0.86), mul(p.wall, 0.86), p.wall, p.wall, p.wall].map(col));
      tiledRoof(k, { hx: wing / 2 + 0.3, hz: half + 0.65, eave: h + base - 0.05, ridge: h + base + rh, colors: p.roofTiles, x: x + s * 0.2, z: (wz - z + 0.4) / 2, lift: 0.18, ends: L < 1 });
      const m = k.pick(16, 9, 6), R = 0.72, ringAt = (r, o) => Array.from({ length: m }, (_, i) => Fw(Math.cos((i / m) * TAU) * r, 1.5 + Math.sin((i / m) * TAU) * r, o)), a = ringAt(R + 0.13, 0.05), b = ringAt(R, 0.05);
      k.face(GLASS, ringAt(R, 0.02), mul('#f3e2bd', 1));
      for (let i = 0; i < m; i++) { const j = (i + 1) % m; k.face(WOOD, [b[i], a[i], a[j], b[j]], mul(p.timber, 1 + (i % 2) * 0.12)); }
      if (!L) for (const [u0, u1, v0, v1] of [[-0.02, 0.02, -R, R], [-R, R, -0.02, 0.02], [-0.36, -0.32, -0.62, 0.62], [0.32, 0.36, -0.62, 0.62], [-0.62, 0.62, 0.32, 0.36], [-0.62, 0.62, -0.36, -0.32]]) rect(k, WOOD, Fw, u0, u1, 1.5 + v0, 1.5 + v1, 0.04, p.timber);
      if (L < 2) panel(k, STONE, Fw, -wing / 2, wing / 2, 0, 0.35, 0, 0.06, '#a39e92', 'fu');
      if (L < 2) { potted(k, [x - 0.9, base, wz + 0.45], 'tree', 1.2); potted(k, [x + 1, base, wz + 0.4], 'pot', 1.1); }
    }
    if (L < 2) { // the warden's robe on the line, an aerial, a solar lamp
      const a = [hw + 0.5, 2.15, z - 0.75], b = [p.w / 2 - 0.1, 2.15, z - 0.75];
      for (const q of [a, b]) k.beam(WOOD, [q[0], base, q[2]], [q[0], 2.2, q[2]], 0.06, 0.06, { colors: ['#a9764a', '#c99a63'], end: null });
      washing(k, a, b, { n: 3, drop: 1.15, colors: ['#4f7f86', '#f7f2e4', '#7f99a8', '#4f7f86'] });
      k.beam(METAL, [-hw - 1, 4.2, -1.2], [-hw - 1, 4.2 + 1.7, -1.2], 0.05, 0.05, { colors: [STEEL, STEEL], end: null });
      if (!L) for (let i = 0; i < 4; i++) k.beam(METAL, [-hw - 1.35 + i * 0.05, 4.2 + 1 + i * 0.18, -1.2], [-hw - 0.65 - i * 0.05, 4.2 + 1 + i * 0.18, -1.2], 0.03, 0.03, { colors: [STEEL, STEEL], end: null });
    }
  },
});
