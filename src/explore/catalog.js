// Maps offered by the explorer (src/explore/main.js), with Chinese titles and extra viewpoints.
// Importable in Node: nothing here touches the DOM until a map's load() is called.
//
// heavy: true marks the 1.5 km maps (slow to build, a lot of memory) - phones get a warning badge.
// Viewpoints: { name, position: [x, y, z], target: [x, y, z], mode: 'walk' | 'fly' | 'orbit' }.
// A null height means "from the ground": position -> ground + eye height (walk) or + 40 m (fly),
// target -> ground + 1.5 m. A map with its own map.view() gets it as the first viewpoint ("默认机位");
// the first viewpoint is where the page starts. Maps without map.view() start at their first entry here
// and get a generated overview ("全景") at the end.

export const MAPS = [
  {
    id: 'bench-vista',
    title: '远眺',
    subtitle: '台地、树林与地图外的三层远山 · 1.5 km',
    heavy: true,
    load: () => import('../../maps/bench-vista.js'),
    viewpoints: [
      { name: '高空俯瞰', position: [-60, 260, 700], target: [0, 120, -400], mode: 'fly' },
      { name: '松林山腰', position: [-80, 150, -80], target: [-430, 130, -660], mode: 'fly' },
      { name: '湖畔', position: [95, null, 0], target: [40, null, 60], mode: 'walk' },
      { name: '谷底树林', position: [-300, null, 60], target: [-300, null, -200], mode: 'walk' },
    ],
  },
  {
    id: 'bench-lake',
    title: '湖景',
    subtitle: '午后逆光，木桥、岛上石门与天然石拱 · 1.5 km',
    heavy: true,
    load: () => import('../../maps/bench-lake.js'),
    viewpoints: [
      { name: '对岸群山', position: [-140, 36, 490], target: [-60, 34, -400], mode: 'fly' },
      { name: '湖上低飞', position: [276, 9, 249], target: [208, 12, 284], mode: 'fly' },
      { name: '西岸树林', position: [-550, null, 445], target: [-400, null, 380], mode: 'walk' },
      { name: '岸边营地', position: [324, null, 202], target: [288, null, 214], mode: 'walk' },
      { name: '岛上石门', position: [258, null, 237.5], target: [236, 17, 242.5], mode: 'walk' },
    ],
  },
  {
    id: 'bench-meadow',
    title: '花甸',
    subtitle: '正午的高草与野花，岩丘环绕 · 1 km',
    load: () => import('../../maps/bench-meadow.js'),
    viewpoints: [
      { name: '花甸上空', position: [-6, 70, 200], target: [60, 10, 20], mode: 'fly' },
    ],
  },
  {
    id: 'demo',
    title: '湖谷',
    subtitle: '雪山、瀑布、湖泊和台地 · 512 m',
    load: () => import('../../maps/demo.js'),
    viewpoints: [
      { name: '雪山瀑布', position: [-40, 30, 60], target: [-150, 60, -150], mode: 'fly' },
      { name: '湖边', position: [120, 28, 95], target: [40, 8, 10], mode: 'fly' },
      { name: '林间小路', position: [-40, null, 205], target: [-75, null, 120], mode: 'walk' },
      { name: '台地顶上', position: [150, null, -40], target: [0, null, 40], mode: 'walk' },
    ],
  },
  {
    id: 'bench-night',
    title: '夜晚草坡',
    subtitle: '月下孤树、水塘废墟与一堆篝火 · 768 m',
    load: () => import('../../maps/bench-night.js'),
    viewpoints: [
      { name: '月下水塘', position: [58.5, null, 117.5], target: [8, 12.5, 69], mode: 'walk' },
      { name: '废墟篝火', position: [24, null, 79.5], target: [6, 11.2, 66], mode: 'walk' },
      { name: '夜谷全景', position: [84, 34, 150], target: [-8, 14, 74], mode: 'fly' },
    ],
  },
  {
    id: 'bench-forest',
    title: '林间',
    subtitle: '清晨的橡树林与光尘 · 512 m',
    note: '草稿',
    load: () => import('../../maps/bench-forest.js'),
    viewpoints: [],
  },
  {
    id: 'hello',
    title: '小岛',
    subtitle: '最简单的示例地图 · 384 m',
    load: () => import('../../maps/hello.js'),
    viewpoints: [
      { name: '湖边', position: [45, null, 30], target: [0, null, 0], mode: 'walk' },
    ],
  },
];

/** Desktop default and a lighter default for phones / tablets. */
export const DEFAULT_MAP = 'bench-vista';
export const DEFAULT_MAP_TOUCH = 'demo';

export const mapById = (id) => MAPS.find((m) => m.id === id) || null;
