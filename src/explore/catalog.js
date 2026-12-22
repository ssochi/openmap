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
    subtitle: '断拱长渠、石冠孤丘与地图外的三层远山 · 1.5 km',
    heavy: true,
    load: () => import('../../maps/bench-vista.js'),
    viewpoints: [
      { name: '高空俯瞰', position: [10, 125, 560], target: [0, 30, 100], mode: 'fly' },
      { name: '松林山腰', position: [-118, 117, -252], target: [40, 34, 100], mode: 'fly' },
      { name: '湖畔', position: [95, null, 362], target: [44, 44, 122], mode: 'walk' },
      { name: '谷底树林', position: [-88, null, 384], target: [-100, null, 340], mode: 'walk' },
      { name: '断拱渡河', position: [-140, null, 214], target: [20, 46, 130], mode: 'walk' },
      { name: '石冠之内', position: [65, null, 132], target: [-60, 72, 10], mode: 'walk' },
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
    subtitle: '雪山瀑布下的湖谷，湖岬上立着古门 · 512 m',
    load: () => import('../../maps/demo.js'),
    viewpoints: [
      { name: '湖岬古门', position: [40, 40, 22], target: [84, 35, -34], mode: 'fly' },
      { name: '瀑布下的营地', position: [5, null, -18], target: [-20, 17, -54], mode: 'walk' },
      { name: '林间小路', position: [-54, null, 80], target: [-66, null, 36], mode: 'walk' },
      { name: '踏石渡口', position: [47, 17, 121], target: [67, 12, 78], mode: 'fly' },
      { name: '门下远眺', position: [78, 39.5, -21], target: [42, 10, 50], mode: 'fly' },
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
    subtitle: '最简单的示例地图：瀑布、小湖和山丘上的石门 · 384 m',
    load: () => import('../../maps/hello.js'),
    viewpoints: [
      { name: '湖边', position: [27, null, 33], target: [-14, 14, -40], mode: 'walk' },
      { name: '石门小丘', position: [58, null, 14], target: [49, 14, -30], mode: 'walk' },
    ],
  },
];

/** Desktop default and a lighter default for phones / tablets. */
export const DEFAULT_MAP = 'bench-vista';
export const DEFAULT_MAP_TOUCH = 'demo';

export const mapById = (id) => MAPS.find((m) => m.id === id) || null;
