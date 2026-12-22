# openmap

用 three.js 驱动的**塞尔达（旷野之息）风格地图搭建工具箱**。它不是自动生成器，而是给 agent（和人）准备的一套
工具 + 素材：用几十行 JS 就能搭出带地形、湖泊、草地、树林的风格化场景，并通过无头截图「看到」结果、反复迭代。

```
maps/demo.js  ──►  WorldMap（地形 / 水体 / 散布 / 草）  ──►  three.js 场景  ──►  查看器 / 截图
                       ▲                    ▲
                 src/world            src/assets（素材库：树、灌木、花、石头…）
                                            ▲
                                      src/modeler（JS 版「Blender」建模库）
```

## 快速开始

```bash
npm install
npm run dev                      # 打开 http://localhost:5173/?map=demo
npm test                         # 建模库 + 世界工具的单元测试
node tools/shot.mjs out/demo.png "?map=demo"                 # 无头截图（agent 用它看效果）
node tools/shot.mjs out/top.png "?map=demo&view=top"         # 俯视全图
node tools/shot.mjs out/trees.png "?gallery=tree&n=3"        # 素材画廊
node tools/artifact.mjs                                       # 打包成可交互的单文件页面 out/explore/index.html
node tools/assets.mjs            # 列出全部素材、参数、面数
node tools/parity.mjs            # 把建模算子与真实 Blender（bpy）逐顶点对照，需先 pip install bpy
```

查看器里：拖拽旋转、滚轮缩放、WASD 行走（Shift 加速）。

## 在地图里走动

`src/explore/` 是可以实时操作的漫游页面：步行（跳跃、游泳、掉下悬崖）、飞行、环绕查看，调时间、天气、氛围粒子和画质，切换地图，
手机上有摇杆。开发时打开 `npm run dev` 的 `/explore.html#demo`；`node tools/artifact.mjs` 把它打包成一个独立的 HTML 文件
（three.js 从 jsDelivr 加载），可以作为 claude.ai artifact 发布；`node tools/artifact-check.mjs` 在沙盒 iframe + 严格 CSP 下验证它。
详见 [docs/explore.md](docs/explore.md)。

## 三层结构

| 层 | 目录 | 作用 | 文档 |
| --- | --- | --- | --- |
| 建模库 | `src/modeler` | 用 JS 复刻 Blender 的建模流程，并用真实 Blender 逐顶点对照（347 个用例）：n 边形网格、边 / 顶点组、挤出 / 内插 / 多段倒角、环切 / 溶解 / 桥接、细分曲面、镜像、阵列、实体化、布尔、晶格 / 曲线 / 缩裹等变形、减面 / 体素重构 / 融球、Skin、贝塞尔 / NURBS 曲线、UV 展开、GLB / OBJ 导入导出 | [docs/modeler.md](docs/modeler.md) |
| 素材库 | `src/assets` | 基于建模库的参数化、带种子的素材生成器（树、灌木、花草、蘑菇、岩石、倒木…） | [docs/assets.md](docs/assets.md) |
| 世界工具 | `src/world` | 地形雕刻与绘制、湖泊 / 河流 / 海洋、风吹草地、规则化散布、生态配方、环境光照 | [docs/world.md](docs/world.md) |

渲染统一走 `src/render`：一套共享的风格化光照（分段漫反射、彩色阴影、边缘光、透光、点光源）、三级联阴影、
昼夜循环与天气预设、画笔感积云与云影、高度雾、带倒影 / 泡沫的水面、环境粒子，以及描边 / AO / 泛光 / 体积光 / 调色等后处理。
文档：[docs/render.md](docs/render.md)、[docs/render-sky.md](docs/render-sky.md)、[docs/render-post.md](docs/render-post.md)。

## 写一张地图

```js
// maps/hello.js
export const config = { size: 384, seed: 3 };

export default function build(map) {
  const t = map.terrain;
  // 地形：起伏的草地、带山肩的山、东边的小丘，边缘沉入海中
  t.fill(5).noise({ amplitude: 3, scale: 150 });
  t.mountain({ x: -45, z: -105, radius: 85, height: 58, angle: 0, benches: 0.6 }).smooth({ iterations: 2 });
  t.flatten({ x: -40, z: -64, radius: 20, height: 27 }).hill({ x: 56, z: -34, radius: 44, height: 10 });
  t.hill({ x: 112, z: 6, radius: 45, height: 8 }).island({ margin: 60, depth: 6 });

  // 水和小路
  map.sea(0);
  map.lake({ x: 0, z: 0, radius: 36, depth: 4, irregularity: 0.4 });
  map.river({ points: [[-44, -74], [-39, -56], [-33, -44], [-10, -20]], width: 6, depth: 3, banks: 9 });
  t.path({ points: [[14, 150], [6, 100], [22, 62], [48, 36], [58, 4], [50, -16], [55, -30]], width: 2.4 });

  // 生态配方：一行铺一片
  map.forest({ area: { x: -78, z: 26, radius: 46, noise: { scale: 30, amount: 0.7 } }, kind: 'mixed', density: 1.5 });
  map.forest({ area: { x: 112, z: 8, radius: 26 }, kind: 'birch', density: 1.5, seed: 5 });
  map.forest({ area: { x: -45, z: -105, radius: 95, noise: { scale: 28, amount: 0.9 } }, kind: 'pine', density: 1.8, rules: { height: [8, 36], slope: [0, 40] }, seed: 2 });
  map.meadow({ area: { x: 0, z: 80, radius: 22 }, flowers: ['flower.daisy'], density: 8 });
  map.meadow({ area: { x: 34, z: 50, radius: 22 }, flowers: ['flower.poppy'], density: 8, seed: 2 });
  map.shore();
  map.rocks({ density: 0.4, rules: { grass: true } });

  // 地标和细节：单个摆放
  map.place('tree.elder', { x: 58, z: -40, scale: 1.2 });
  map.place('ruin.arch', { x: 50, z: -17, scale: 2.7, seed: 3, rotation: -0.3, sink: 0.1 });
  map.place('ruin.wall', { x: 62, z: -21, scale: 1.3, rotation: -0.5 });
  map.place('tree.oak', { x: 31, z: 72, scale: 1.3 });
  map.place('sign.post', { x: 10, z: 86, rotation: 0.4 });

  // 配色、光线、远山和默认机位
  map.colors({ dirt: '#c9b184', dirtDark: '#a99068', rockA: '#c4bcad', rockB: '#837b6f' });
  map.environment({ time: 15.5, look: { clouds: { cover: 0.36, soft: 0.8 } } });
  map.horizon({ layers: 2, gaps: 0.6, distance: [1500, 4500], height: [150, 460], haze: [0.35, 0.6] });
  map.view({ position: [2, 14, 106], target: [22, 11, 0] });
}
```

然后 `node tools/shot.mjs out/hello.png "?map=hello"`。完整 API 见 [docs/world.md](docs/world.md)。

## 做一个新素材

```js
import { defineAsset } from './registry.js';
import * as M from '../modeler/index.js';

defineAsset('prop.pillar', {
  description: '风化的石柱',
  radius: 0.6,
  params: { height: 3 },
  build(p, rng) {
    return M.cylinder({ radius: 0.45, height: p.height, segments: 10, rings: 4, origin: 'base' })
      .displace({ noise: 'fbm', scale: 1.5, strength: 0.06, seed: rng.int(1, 999) })
      .bevel({ width: 0.05, angle: 40 })
      .shadeSmooth(35)
      .gradient('y', [[0, '#6f6a60'], [1, '#b9b2a2']])
      .dirt({ strength: 0.5 });
  },
});
```

在 `src/assets/index.js` 里 import 一下，就能 `map.scatter('prop.pillar', …)`，也能在 `?gallery=prop` 里看到。

## 素材一览（第一步）

| 类别 | 素材 |
| --- | --- |
| 树 | `tree.oak` `tree.pine` `tree.birch` `tree.dead` |
| 灌木 | `bush.round` `bush.berry` `bush.flowering` |
| 花草 | `flower.daisy` `flower.poppy` `flower.bluebell` `flower.wild` `fern` `grass.tuft` `plant.broadleaf` `mushroom.red` `mushroom.brown` |
| 水边 | `reed.cattail` `lily.pad` |
| 岩石 | `rock.boulder` `rock.mossy` `rock.small` `rock.slab` `rock.spire` `rock.cliff` `rock.arch` |
| 林地小物 | `log.fallen` `stump` `branch.twigs` |

每个素材都是「参数 + 种子」驱动的：`buildAsset('tree.oak', { seed: 3, height: 12, leaves: [...] })`，
换种子得到不同个体，换参数得到不同品种。完整参数表见 [docs/assets.md](docs/assets.md)（由 `node tools/assets.mjs --md` 生成），
也可以 `node tools/export.mjs tree.oak` 导出 OBJ（`out/tree.oak.obj`）到 Blender 里查看。

## 路线图

- [x] 建模库（JS 版 Blender 建模能力）
- [x] 第一步：地形、湖泊 / 河流 / 海、草地、树木花草、岩石，以及生态配方
- [ ] 第二步：废墟、村庄、城市（建筑构件库 + 布局工具）
- [ ] 瀑布、悬崖素材拼接、桥
- [x] 建模库对齐 Blender：多段倒角、拓扑工具、变形修改器、减面 / 重构网格、Skin、UV、glTF 导入导出
- [ ] 地形分块 LOD（更大的地图）

## 许可证

本项目以 **GPL-3.0-or-later** 发布，全文见 [LICENSE](LICENSE)。

建模库中的倒角（`src/modeler/ops/bevel.js`）和部分拓扑工具（`src/modeler/ops/topology.js` 里的有限溶解、三角转四边）
是参照 [Blender](https://www.blender.org)（Blender Authors，GPL-2.0-or-later）的算法用 JavaScript 重新实现的，
因此整个项目采用与之兼容的 GPL。依赖的 three.js 为 MIT 许可。
