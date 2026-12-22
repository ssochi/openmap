// The houses of Yunjiao town: parameters of `town.house` for every building of data/places.js, and the panels,
// lamps and steam that the placed town models bring along (their asset definitions: signs, anchors, steam).
import { Quaternion, Vector3 } from 'three';
import { assetInfo } from '../../assets/index.js';
import { BRIDGE, BUILDINGS, HALL, ROAD_BRIDGE } from '../data/places.js';

const GREEN = '#1f5a44', CREAM = '#fbf4e2';

/** What makes each house itself; footprint and floors come from BUILDINGS. */
const LOOKS = {
  station: { shop: 'parcel', sign: 'sign-station', wall: '#fffaf0', side: '#d9f1e6', accent: '#38a59c', second: '#d9efe8', board: '#23928a', bays: 'dwb', laundry: 0, garden: 1 },
  breakfast: { shop: 'breakfast', sign: 'sign-breakfast', wall: '#f7d3c2', side: '#ffe6d2', accent: '#e0705a', second: '#fbe6d6', board: '#cf4631', awning: '#e0553c', bays: 'bw', garden: 1 },
  milktea: { shop: 'milktea', sign: 'sign-milktea', wall: '#cdebd9', side: '#d9f3de', accent: '#58b896', second: '#f3f8ea', board: '#3b9d7c', awning: '#5cbf9b', bays: 'd', tank: 0, garden: 1 },
  inn: { shop: 'inn', sign: 'sign-inn', wall: '#ffe9ac', side: '#ffeab4', accent: '#c9683f', second: '#f6d9a6', board: '#8a4a2f', bays: 'bdb', cap: '#d0603c', stairs: -1, garden: 2, tank: 0, mural: 'mural' },
  repair: { shop: 'repair', sign: 'sign-repair', wall: '#ffeebf', side: '#d6ecf8', accent: '#4a8fc0', second: '#cfe3ee', board: '#2f73a8', shutter: '#8fb6cc', bays: 'wbw', garden: 0 },
  oldhouse: { style: 'old', wall: '#fff3d6', accent: '#4f8a68', timber: '#7a5540', gable: 'timber' },
  store: { shop: 'store', sign: 'sign-store', wall: '#fffcf2', side: '#e6f3e2', accent: GREEN, second: CREAM, board: GREEN, frame: '#eef1ea', bays: 'wdbw', garden: 1 },
  barber: { shop: 'barber', sign: 'sign-barber', wall: '#ffefb0', side: '#d8ecf6', accent: '#3f86bd', second: '#f8f3e0', mural: 'mural-tea', board: '#2f6fa6', awning: '#4a93c8', bays: 'wb', garden: 1 },
  lanehouse: { style: 'old', wall: '#ffefcf', accent: '#9a5a3c', timber: '#6d4a36', gable: 'timber' },
  granny: { style: 'old', shop: 'granny', wall: '#fdf6e4', accent: '#b0693f', timber: '#85593c', gallery: 1 },
  teahouse: { style: 'old', shop: 'tea', wall: '#fff4dc', accent: '#a8452f', timber: '#7d4a36', gallery: 1, gable: 'stepped' },
};

export const HOUSES = Object.fromEntries(BUILDINGS.map(({ id, w, d, floors }) => [id, id === 'temple' ? { w, d } : { w, d, floors, ...LOOKS[id] }]));

/** Puts all buildings, the hall and both bridges on a map; the heights of the lots must be graded before. */
export function placeBuildings(map) {
  for (const { id, x, z, y, rotation } of BUILDINGS) map.place(id === 'temple' ? 'town.temple' : 'town.house', { x, z, y, rotation, params: HOUSES[id] });
  const { y, roof, arena, front, silos, stands, gate } = HALL, at = (name, x, z, o = {}) => map.place(name, { x, z, y, collide: false, ...o });
  at('town.hallRoof', roof.x, roof.z, { params: { w: roof.w, d: roof.d, h: roof.h } });
  at('town.arena', arena.x, arena.z, { params: { radius: arena.radius } });
  at('town.hallFront', front.x, front.z, { params: { w: front.w, d: front.d } });
  for (const [x, z, radius, height] of silos) at('town.silo', x, z, { params: { radius, height } });
  for (const [x, z, length, rotation] of stands) at('town.stand', x, z, { rotation, params: { length } });
  at('town.gate', gate.x, gate.z, { params: { w: gate.w } });
  for (const [name, b] of [['town.bridge', BRIDGE], ['town.roadBridge', ROAD_BRIDGE]]) {
    map.place(name, { x: b.x, z: b.z, y: b.y, rotation: b.rotation, collide: false, params: { length: b.length, w: b.w, ...(b.rise ? { rise: b.rise } : {}) } });
  }
}

const _p = new Vector3(), _q = new Quaternion(), _y = new Vector3(0, 1, 0), _x = new Vector3(1, 0, 0);

/** Painted panels of all placed models in world space: [{ id, x, y, z, q (turn), w, h, glow, bend }]; glow 2 = a pool of light, only there at night. */
export function signPanels(map) {
  const out = [];
  for (const inst of map.scatterer.instances) {
    const def = assetInfo(inst.name), s = inst.scale;
    for (const { id, at, ry = 0, w, h, glow = 0, bend = 0, flat = 0 } of def.signs?.({ ...def.params, ...inst.params }) ?? []) {
      _p.fromArray(at).multiplyScalar(s).applyQuaternion(inst.quaternion);
      out.push({ id, x: _p.x + inst.x, y: _p.y + inst.y, z: _p.z + inst.z, q: inst.quaternion.clone().multiply(flat ? _q.setFromAxisAngle(_x, -Math.PI / 2) : _q.setFromAxisAngle(_y, ry)), w: w * s, h: h * s, glow, bend: bend * s });
    }
  }
  return out;
}

/** Lamps of all placed models: [{ x, y, z, r, strength }]. */
export function lampsOf(map) {
  return points(map, (def, p) => def.anchors?.(p)?.glow?.map(([x, y, z, r, strength = 1]) => ({ at: [x, y, z], r, strength })));
}
/** Steam of all placed models, ready for createSmoke(). */
export const steamOf = (map) => points(map, (def, p) => def.steam?.(p)).map((s) => ({ life: 5, tone: 1, ...s }));

function points(map, list) {
  const out = [];
  for (const inst of map.scatterer.instances) {
    const def = assetInfo(inst.name);
    for (const { at, ...rest } of list(def, { ...def.params, ...inst.params }) ?? []) {
      _p.fromArray(at).multiplyScalar(inst.scale).applyQuaternion(inst.quaternion);
      out.push({ ...rest, x: _p.x + inst.x, y: _p.y + inst.y, z: _p.z + inst.z });
    }
  }
  return out;
}
