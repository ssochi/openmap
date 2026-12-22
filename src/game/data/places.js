// Where everything is on the map of Yunjiao town: x east, z south, y up, metres. One source for the map script, the
// story, the wild creatures and the tests. rotation: 0 = front looks south (+Z), growing towards east (+X).
const H = Math.PI / 2;

export const SIZE = 512;
export const PLAYABLE = 246; // nobody walks further than this from the centre, in x or z

/** Lines on the ground: [x, z, height]. Heights are what the terrain is graded to. */
export const ROAD = [[-238, 70.3, 12.5], [-185, 58, 12.2], [-131, 46, 12.4], [-90, 42, 12.6], [0, 40, 13.2], [80, 38, 14.4], [130, 30, 15.6], [180, 8, 18.5], [226, -20.8, 21.4]]; // asphalt, 6 m, marked; a tunnel at both ends
export const TEA_ROAD = [[10, 40, 13.2], [13, 62, 13.6], [22, 98, 16], [16, 130, 22], [48, 150, 28], [24, 174, 33.5], [62, 196, 39], [96, 190, 41]]; // concrete, 3.5 m
export const OLD_LANE = [[10, 40, 13.2], [8, 12, 13.2], [2, -14, 13.1], [-20, -36, 13.4], [-36, -44, 14.2]]; // slabs, 3 m
export const RIVER = [[200, -174, 33], [196, -164, 33], [194, -160, 27.6], [189, -148, 27.2], [176, -131, 25.6], [140, -104, 20.5], [92, -80, 16], [34, -66, 12.6], [-24, -58, 11.2], [-80, -44, 10], [-116, -10, 9.4], [-131, 46, 8.8], [-128, 104, 8.2], [-148, 164, 7.4], [-168, 206, 6.8]]; // height = water, 8 m wide; the map script lets it fall in steps
export const LAKES = [{ id: 'reservoir', x: 201, z: -199, radius: 28, level: 33 }, { id: 'pond', x: -178, z: 220, radius: 17, level: 6.8 }]; // both ends of the river
export const STEPS = [[-95, -182, 58], [-62, -168, 50.4], [-62, -164.5, 48.9], [-62, -153.5, 48.5], [-64, -149, 47], [-122, -140, 40.5], [-124, -122, 37], [-68, -114, 31], [-66, -98, 27], [-112, -88, 22], [-104, -72, 18.5], [-62, -72, 15], [-46, -62, 14.4]]; // stone steps down from the temple, 2.4 m
export const TRAILS = {
  bamboo: [[16, 130, 22], [-30, 142, 23], [-74, 146, 21], [-96, 160, 18.5], [-108, 162, 16], [-112, 132, 12], [-112, 96, 11.5], [-114, 58, 12]],
  grove: [[-30, 142, 23], [-22, 170, 27], [-44, 198, 28], [-72, 188, 24], [-84, 168, 20.6]],
  meadow: [[-155, 51, 12.3], [-190, 86, 12], [-206, 128, 13], [-172, 122, 10.5], [-150, 109, 9.6], [-142, 117, 8.8]],
  ford: [[-142, 117, 8.8], [-122, 119, 8.8], [-112, 120, 11.6]],
  pond: [[-108, 162, 16], [-126, 182, 11.5], [-146, 198, 8.4], [-176, 193, 8], [-200, 170, 10.5], [-206, 128, 13]],
  tea: [[48, 150, 28], [72, 162, 33], [86, 184, 40], [96, 190, 41]],
  quarry: [[96, 190, 41], [140, 176, 43], [176, 150, 40], [190, 112, 34], [176, 70, 26], [160, 18, 17.2]],
  upstream: [[134, 28, 15.7], [146, -20, 18], [152, -62, 21], [168, -98, 25.4], [165.5, -112.5, 24.8], [156.5, -124.5, 24.8], [148, -140, 28], [160, -157, 32.4], [167, -171, 34.2]],
  north: [[148, -140, 28], [112, -134, 26.5], [66, -122, 23], [20, -112, 20.5], [-22, -98, 18], [-46, -78, 15], [-48, -63.5, 14.5]],
  west: [[-124, -122, 37], [-136, -112, 36.5], [-152, -92, 30.5], [-168, -62, 23], [-184, -28, 16], [-190, 10, 13.4], [-186, 57, 12.2]],
}; // trodden earth, 1.8 m; pond, ford and upstream wade through the stream on stepping stones
/** Where trails wade through the stream: [x, z, direction of the crossing (rotation: 0 = along x)]. */
export const FORDS = [[-132.6, 118, 0], [-163.5, 195.2, -0.16], [161.3, -118.2, -0.88]];

/** Houses: w along the front, d deep. `use` 'shell' has no function. Models: src/game/town/buildings.js HOUSES[id]. */
export const BUILDINGS = [
  { id: 'station', name: '云脚快递驿站', x: -80, z: 31.5, w: 11, d: 9, floors: 2, y: 12.6, rotation: 0, use: 'story' },
  { id: 'breakfast', name: '老街早餐', x: -66.5, z: 31, w: 8, d: 10, floors: 3, y: 12.8, rotation: 0, use: 'shell' },
  { id: 'milktea', name: '山泉奶茶', x: -56, z: 31.2, w: 6, d: 9, floors: 2, y: 13.0, rotation: 0, use: 'shell' },
  { id: 'inn', name: '听溪民宿', x: -66, z: 54, w: 11, d: 11, floors: 4, y: 12.7, rotation: 2 * H, use: 'story' },
  { id: 'repair', name: '老倪修理', x: -46, z: 53, w: 10, d: 9, floors: 2, y: 13.0, rotation: 2 * H, use: 'story' },
  { id: 'oldhouse', name: '', x: -24, z: 53, w: 14, d: 9, floors: 1, y: 13.4, rotation: 2 * H, use: 'shell' },
  { id: 'store', name: '子午便利', x: 24, z: 29, w: 13, d: 10, floors: 2, y: 13.3, rotation: 0, use: 'shop' },
  { id: 'barber', name: '托尼理发', x: 39, z: 29, w: 8, d: 9, floors: 3, y: 13.7, rotation: 0, use: 'shell' },
  { id: 'lanehouse', name: '', x: 24, z: 2, w: 11, d: 8, floors: 1, y: 13.5, rotation: -H, use: 'shell' },
  { id: 'granny', name: '', x: 18, z: -20, w: 9, d: 8, floors: 2, y: 13.4, rotation: -H, use: 'story' },
  { id: 'teahouse', name: '云脚茶馆', x: -22, z: -20, w: 13, d: 8, floors: 2, y: 13.5, rotation: H, use: 'shell' },
  { id: 'temple', name: '半山观', x: -95, z: -202, w: 16, d: 9, floors: 1, y: 58, rotation: 0, use: 'story' },
];

/** The hall on the threshing yard: an open roof over a round floor, two small yards in front, the gate on the street. */
export const HALL = {
  name: '满仓馆', y: 15.6, x: 112, z: -2, w: 40, d: 50, // graded lot
  arena: { x: 112, z: -4, radius: 8.5, axis: [1, 0] }, // the fight runs along `axis`: player west, master east
  roof: { x: 112, z: -4, w: 30, d: 24, h: 9 },
  silos: [[101, -31, 5.5, 17], [123, -31, 5.5, 17]], // x, z, radius, height
  front: { x: 112, z: -20, w: 26, d: 5 }, // old granary behind the arena
  stands: [[94.5, -4, 14, H], [129.5, -4, 14, -H]], // x, z, length, rotation: tiers looking at the arena
  west: { x: 101, z: 14, w: 14, d: 10 }, east: { x: 123, z: 14, w: 14, d: 10 }, // yards: 相克 | 相生
  gate: { x: 112, z: 22.5, w: 6 },
};
export const SQUARE = { x: -20, z: 12, w: 38, d: 34, y: 13.1 };
export const COURT = { x: 74, z: 11, w: 28, d: 16, y: 14.8 }; // basketball
export const BRIDGE = { x: -41, z: -53, length: 17, w: 3.2, y: 14.3, rise: 1.6, rotation: 0.42 }; // stone arch between steps and lane; length runs along local z
export const ROAD_BRIDGE = { x: -131, z: 46, length: 18, w: 8, y: 12.4, rotation: 1.74 };
export const PAVILIONS = [ // free tea and hot water: heals the party, sets the place to wake up
  { id: 'bridge', name: '桥头歇脚亭', x: -58, z: -78, y: 15.2 },
  { id: 'square', name: '广场歇脚亭', x: -6, z: 26, y: 13.2 },
  { id: 'tea', name: '茶山歇脚亭', x: 92, z: 200, y: 41.5 },
];
export const BUS_STOP = { x: 2, z: 35.4, rotation: 0 };
/** Stone markers at the edge of town: yaoguai stop here. The town is the polygon. */
export const TOWN = [[-40, -46], [-100, 20], [-118, 38], [-108, 68], [30, 72], [100, 52], [142, 34], [142, -44], [60, -52]];
export const MARKERS = [[-34, -42], [-124, 48], [-107, 64], [19, 72], [140, 32], [146, 18]];

/** Spots of the story. */
export const SPOTS = {
  start: { x: -94, z: -184.8, yaw: 0.55 }, // on the edge of the temple terrace, looking over the whole town to the silos
  firstFight: { x: -62, z: -159 }, firstPact: { x: -92, z: -145 },
  lookout: { x: -136, z: -108 }, // old lookout rock on the pine path
  steppingStones: { x: -140, z: 118 }, teaTop: { x: 92, z: 200 }, eggs: { x: 196, z: 146 }, reservoir: { x: 167, z: -171 },
  repeller: { x: -79.5, z: 164.5 }, bambooClearing: { x: -84, z: 158, radius: 9 }, pond: { x: -150, z: 206 },
};

/** People: where they stand; yaw as rotation. `who` has a model of the same id. */
export const PEOPLE = {
  chu: { x: -91, z: -194, yaw: 0.4 }, dingxiaohe: { x: -52, z: -70, yaw: -1.2 }, xiaoyu: { x: -80, z: 37.6, yaw: 0 },
  qingji: { x: -77.6, z: 38, yaw: 0.2 }, laoni: { x: -46, z: 47, yaw: 2 * H }, luoshen: { x: -63, z: 47, yaw: 2 * H },
  xiaozhou: { x: 21, z: 35.4, yaw: 0 }, monainai: { x: 28.4, z: 35.4, yaw: 0 }, zhuyunshou: { x: -24, z: 10, yaw: 0 },
  tianapo: { x: 11.5, z: -19, yaw: -H }, luxiaoman: { x: 74, z: 22, yaw: 0 }, mashangdao: { x: 20, z: 112, yaw: 3.0 },
  gaoliang: { x: 108, z: 6.5, yaw: 0 }, tiansui: { x: 118, z: -6, yaw: -H },
};

/**
 * Habitats: soft regions of wild land. at: [x, z, radius] cores where most of them are; the region reaches out to
 * `reach` metres beyond a core wherever nobody else is nearer. kinds: [species, share, level from, to].
 */
export const REGIONS = [
  { id: 'pine', name: '松径', at: [[-95, -125, 46], [-150, -90, 34], [-20, -130, 40]], reach: 45, count: 9, kinds: [['weishan', 1, 3, 5]] },
  { id: 'meadow', name: '溪滩草甸', at: [[-190, 95, 46], [-190, 10, 40]], reach: 50, count: 9, kinds: [['jieke', 0.55, 4, 6], ['juedun', 0.25, 5, 7], ['wulian', 0.2, 4, 5]] },
  { id: 'bamboo', name: '竹林', at: [[-78, 152, 44], [-40, 200, 34]], reach: 34, count: 7, kinds: [['weishan', 0.4, 5, 7], ['juedun', 0.35, 6, 7], ['wulian', 0.25, 5, 6]] },
  { id: 'tea', name: '茶山', at: [[52, 172, 52]], reach: 40, count: 8, kinds: [['wulian', 0.7, 5, 7], ['dudeng', 0.3, 6, 8]] },
  { id: 'quarry', name: '旧采石场', at: [[186, 140, 42]], reach: 40, count: 6, kinds: [['dingdang', 0.8, 6, 8], ['juedun', 0.2, 7, 8]] },
  { id: 'upstream', name: '上溪', at: [[158, -128, 44], [60, -120, 40]], reach: 45, count: 7, kinds: [['jieke', 0.55, 6, 8], ['weishan', 0.25, 6, 7], ['dengdengta', 0.2, 7, 8]] },
  { id: 'stream', name: '下溪', at: [[-140, 190, 34]], reach: 26, count: 4, kinds: [['dengdengta', 0.5, 6, 7], ['jieke', 0.5, 5, 7]] },
];

const inside = (poly, x, z) => {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) r = !r;
  }
  return r;
};
export const inTown = (x, z) => inside(TOWN, x, z);

/** Distance to a polyline ([x, z, ...] points). */
export function lineDistance(line, x, z) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], dx = bx - ax, dz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return best;
}

/** The habitat at a place, or null (town, temple yard, roads, too far from any). */
export function regionAt(x, z) {
  if (inTown(x, z) || Math.hypot(x + 95, z + 200) < 20 || Math.max(Math.abs(x), Math.abs(z)) > PLAYABLE) return null;
  if (lineDistance(ROAD, x, z) < 6) return null;
  let best = null, least = Infinity;
  for (const r of REGIONS) for (const [cx, cz, radius] of r.at) {
    const d = Math.hypot(x - cx, z - cz) - radius;
    if (d < r.reach && d < least) { least = d; best = r; }
  }
  return best;
}

/** Solid boxes that people walk around: { x, z, hw, hd, rotation }. */
export const COLLIDERS = [
  ...BUILDINGS.map((b) => ({ x: b.x, z: b.z, hw: b.w / 2 + 0.1, hd: b.d / 2 + 0.1, rotation: b.rotation })),
  { x: HALL.front.x, z: HALL.front.z, hw: HALL.front.w / 2, hd: HALL.front.d / 2, rotation: 0 },
  ...HALL.stands.map(([x, z, l, r]) => ({ x, z, hw: l / 2, hd: 1.6, rotation: r })),
];
/** Walkable decks above the terrain: length along local z, arched by `rise`. */
export const DECKS = [
  { x: BRIDGE.x, z: BRIDGE.z, w: BRIDGE.w, length: BRIDGE.length, rotation: BRIDGE.rotation, y: BRIDGE.y, rise: BRIDGE.rise },
  { x: ROAD_BRIDGE.x, z: ROAD_BRIDGE.z, w: ROAD_BRIDGE.w, length: ROAD_BRIDGE.length, rotation: ROAD_BRIDGE.rotation, y: ROAD_BRIDGE.y, rise: 0 },
];
