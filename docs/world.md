# World —— 地图搭建工具箱（第一步：地形 / 水体 / 草地 / 植被）

`src/world` 提供 agent 搭建地图用的高层 API。一张地图就是 `maps/` 目录下的一个 JS 脚本：

```js
// maps/my-valley.js
export const config = { size: 512, seed: 7 };      // 512 m 见方，1 m 一格；seed 决定所有随机

export default function build(map) {
  const t = map.terrain;
  t.fill(6).noise({ amplitude: 10, scale: 220 });   // 1. 地形
  t.mountain({ x: -150, z: -150, radius: 160, height: 90 });
  t.island({ margin: 70, depth: 8 });
  map.sea(0);                                        // 2. 水体
  map.lake({ x: 10, z: 40, radius: 50, depth: 5 });
  t.path({ points: [[-40, 200], [-70, 60]], width: 3 });
  map.scatter('tree.oak', { density: 0.01, spacing: 6, grass: true });   // 3. 植被
  map.grass({ density: 16 });                        // 4. 草地（默认开启）
  map.view({ position: [-70, 34, 150], target: [10, 6, 30] });
}
```

预览：`node tools/shot.mjs out/a.png "?map=my-valley"`（俯视图加 `&view=top`），或 `npm run dev` 后打开 `http://localhost:5173/?map=my-valley`。

## 坐标与单位

- Y 轴向上，1 单位 = 1 米；地图以原点为中心，x / z ∈ [-size/2, size/2]。
- **北 = -Z**（俯视图里朝上），东 = +X。
- 调用顺序即执行顺序：先雕地形，再放水，再散布物体（散布时读取的是**当时**的地形和水）。

## 区域（笔刷）

所有地形工具和 `scatter` 都接受同一种「区域」描述：

| 写法 | 含义 |
| --- | --- |
| 省略 | 整张地图 |
| `{ x, z, radius, falloff = 0.5 }` | 圆；`falloff` 是半径中用于柔和过渡的比例 |
| `{ rect: [x0, z0, x1, z1], falloff = 0 }` | 矩形；`falloff` 单位为米 |
| `{ points: [[x,z]…], width, falloff = 0.5 }` | 沿折线的带状区域 |
| `{ polygon: [[x,z]…], falloff = 0 }` | 多边形内部；`falloff` 单位为米 |
| `(x, z) => 0..1` | 自定义权重函数 |

对象写法都可以再加 `noise: { scale, amount, seed }` 让边缘变得不规则。

## 地形 `map.terrain`

雕刻（全部可链式调用）：

| 方法 | 说明 |
| --- | --- |
| `fill(height, area?)` | 设为固定高度 |
| `noise({ amplitude, scale, octaves, ridged, billow, seed, area })` | 分形噪声起伏；`scale` 是地貌特征的尺度（米） |
| `hill({ x, z, radius, height })` | 平滑的小山（`height` 为负即洼地） |
| `mountain({ x, z, radius, height, roughness, peaks = 3, stretch = 1.5, angle, blunt = 0.6, benches = 0.35, mesa = 0, stack, seed })` | 山体（圆包型）：沿山脊排布 `peaks` 个圆顶主峰，由一团团圆顶山包叠成，顶部平缓、侧面陡，山包之间是冲沟——宽而鼓，不是尖锥。`stretch` 沿 `angle`（弧度，0 = 东西向）拉长；`benches` 加山肩和崖壁带；`mesa`（0..1）把山顶削成平顶台地；`blunt: 0` 退回尖脊型山峰。重叠的山会融合成一条山脉（`stack: true` 则叠高）。远山要好看：`height / radius` 保持 0.25–0.45，前低后高排两三层，`rockSlope` 调到 38–40 |
| `plateau({ height, ...area })` | 抬升 / 压低到一个平顶（台地、悬崖）；`falloff` 越小崖壁越陡 |
| `flatten({ height?, strength, ...area })` | 压平（建筑地基、营地） |
| `raise(amount, area)` | 区域内相对抬升 / 降低 |
| `ridge({ points, width, height })` | 沿折线的山脊；`height` 为负即沟谷 / 河床 |
| `path({ points, width, paint: 'dirt' })` | 沿折线修路：去掉横向倾斜并涂上泥土 |
| `smooth({ iterations, strength, area })` | 平滑 |
| `terrace({ step, sharpness, area })` | 梯田 / 阶地 |
| `crags({ amplitude, scale, slope: [22, 50], ledges, seed, area })` | 只在陡坡上加岩脊 / 冲沟 / 岩架，把光滑的崖壁打碎；平地不受影响 |
| `erode({ droplets, strength, seed, area })` | 水滴侵蚀，刻出冲沟 |
| `island({ margin, depth })` | 让地图边缘沉入海中 |
| `apply((x, z, h) => newH, area)` | 自定义 |

材质层（`'dirt' | 'sand' | 'rock' | 'snow' | 'grass'`）：

- `paint(layer, area, strength = 1)`：手绘。`grass` 层控制草叶生长（默认处处为 1，涂 `-1` 可清出空地）。
- `paintWhere(layer, { height: [min, max], slope: [min, max], blend, area })`：按高度 / 坡度规则绘制。
- `terrain.rockSlope = 38`：超过该坡度（度）自动露出岩石；`terrain.snowLine = 78`：高于该高度自动积雪。
- `terrain.rockStyle = { strata: 0.6, blocks: 0.6 }`：裸露岩石的层理线 / 块状裂纹强度（0 = 只有柔和的色块和竖向裂隙）。

查询：`heightAt(x, z)`、`slopeAt(x, z)`（度）、`normalAt(x, z)`、`layerAt(layer, x, z)`、`grassAt(x, z)`、`minMax()`、`inBounds(x, z, margin)`。

## 水体

| 方法 | 说明 |
| --- | --- |
| `map.sea(level = 0)` | 海平面：低于 `level` 的地方全部被水覆盖，并延伸到地平线 |
| `map.lake({ x, z, radius, depth, level?, irregularity, shore, sand, seed })` | 挖一个湖盆并注水。`level` 缺省时取湖周围地面的低点；岸带会被整形成缓坡沙滩，保证水不外溢 |
| `map.river({ points, width, depth, banks, sand, speed })` | 沿折线（自源头到河口）刻出河床并生成带流向的水面。水面只降不升，所以路线要顺着下坡走；遇到已有水体（湖 / 海）即汇入结束，也可以从湖里起头作为出水口 |
| `map.water({ x, z, level })` | 只注水：从 (x, z) 起向四周漫水到 `level`（配合自己雕的洼地 / 河床使用） |
| `map.waterLevelAt(x, z)` | 该点的水面高度，陆地返回 `-Infinity` |
| `map.waterDistanceAt(x, z)` | 到最近水体的距离（米） |

水面着色是程序化的：按水深渐变（浅滩青绿 → 深水蓝）、岸边泡沫、卡通焦散纹、太阳闪光。
颜色可用 `map.colors({}, { shallow, deep, foam })` 调整。

## 放置物体

```js
map.place('rock.spire', { x: 30, z: -20, rotation: 0.5, scale: 1.2, seed: 3, sink: 0.2, align: 0.5 });

map.scatter(['tree.oak', { name: 'tree.birch', weight: 0.35 }], {
  area: { x: 0, z: 0, radius: 200 },   // 区域，缺省为全图
  density: 0.012,                      // 每平方米个数；或用 count 指定总数
  spacing: 6,                          // 同一次散布内的最小间距（米）
  scale: [0.8, 1.35],                  // 随机缩放范围
  variants: 4,                         // 每种素材使用多少个不同种子的变体
  params: { leaves: [...] },           // 覆盖素材参数
  seed: 1,
  // —— 生长规则 ——
  slope: [0, 24],                      // 坡度范围（度）
  height: [2, 60],                     // 海拔范围（米）
  grass: true,                         // true: 只长在草地上；false: 只长在非草地上
  layer: { dirt: [0.5, 1] },           // 按材质层权重过滤
  cluster: { scale: 70, threshold: 0.52, seed: 1 },   // 噪声成片（树林、花丛）
  avoidWater: true,                    // 不进水（默认）
  nearWater: [0, 3],                   // 距水体的距离范围（米）——芦苇、岸边石头
  underwater: true, depth: [0.2, 1.5], float: true,   // 只放在水里 / 限定水深 / 浮在水面（睡莲）
  mask: (x, z) => 0..1,                // 自定义概率
  // —— 摆放 ——
  align: 0.6,                          // 0 = 竖直，1 = 完全贴合地面法线
  sink: 0.15,                          // 埋入地面的深度（米，随缩放）
  collide: true,                       // 与已放置的树 / 石头 / 灌木保持占地半径不重叠（这三类默认开启）
  tint: 0.08,                          // 每个实例的明暗随机幅度
});
```

`scatter` 返回实际放置的数量。所有实例通过 GPU instancing 绘制，并按素材类别设定可见距离（树很远，花草较近）。
树、灌木和大石头会自动生成两级精简模型（`src/assets/lod.js`：实体部分减面，叶片卡片抽稀并放大），
按 64 m 区块在约 150 m / 420 m（树）处切换；素材定义里可写 `lod: { ratio, cards }` 调整或 `lod: false` 关闭，`?gallery=tree&lod=1` 可并排查看。
可用素材见 [`docs/assets.md`](./assets.md)，或在浏览器里打开 `?gallery=` 浏览。

## 生态配方

配方是对 `scatter` / `paint` 的封装：一行代码铺出一整片有层次的生态（乔木 + 灌木 + 林下植物 + 朽木…），
比例和生长规则已经调好。先用配方铺大面，再用 `scatter` / `place` 补细节。

| 方法 | 说明 |
| --- | --- |
| `map.forest({ area, kind, density: 1, undergrowth: 1, floor: 0, scale, slope, seed, rules })` | 树林。`kind`: `'oak' \| 'birch' \| 'pine' \| 'mixed' \| 'dead'`；`undergrowth` 控制灌木、蕨、蘑菇、树桩、倒木的多少；`floor > 0` 在林下涂一层泥土；`rules` 是追加给乔木的散布规则（如 `{ height: [20, 70] }`） |
| `map.meadow({ area, flowers, density: 1, tufts: 1, slope, seed, rules })` | 花甸：成片的野花（每种花各自成簇）+ 高草丛 |
| `map.shore({ area, reeds: 1, lilies: 1, stones: 1, seed })` | 水岸：岸线芦苇、浅水睡莲、岸边碎石。缺省作用于全图所有淡水岸 |
| `map.rocks({ area, density: 1, big: 1, kinds, slope, seed, rules })` | 乱石：成堆的巨石 / 石板 / 苔石 + 碎石 |

让地图活起来：`map.wildlife()` 按地形、水体、花和树自动安排兽群、小动物、鸟、蝴蝶、蜻蜓和鱼，放在脚本最后一行（选项见 `docs/wildlife.md`）。

`density` 等都是相对倍数；每个配方返回各类素材的放置数量（如 `{ trees, bushes, ferns, … }`）。区域用带 `noise` 的画刷（`{ x, z, radius, noise: { scale, amount, seed } }`）可以得到自然的林缘。

### 一句话把整张图铺活：`map.dress`

`dress` 先读地形事实（坡度、凹凸、离水 / 路 / 岩石 / 树的距离、树冠遮蔽），再按**群落**成组种植，而不是均匀撒点。
放在脚本最后调用（路、水、树林、建筑都就位之后）：

```js
map.dress({
  biome: 'auto',       // 'auto' | 'meadow' | 'forest' | 'alpine' | 'shore'
  density: 1,          // 相对倍数
  seed: 1,
  area: null,          // 只处理这个区域（画刷；缺省全图）
  keep: [{ x: 40, z: -10, radius: 14 }],   // 保持空旷的区域（营地、空地、取景处）
  trees: 'auto',       // 'auto'：图上树太少才补树；false：不种树；true：总是种
  max: 20000,          // 植物总数上限，超出时整张图一起变稀
});                    // 返回 { trees, plants, communities: { edge: 组数, … } }
```

| 群落 | 出现在 | 内容 |
| --- | --- | --- |
| shade | 树冠下 | 落叶堆、枯枝、蘑菇、阔叶草、蕨、苔石 |
| edge | 林缘 | 蕨、毛地黄、灌木、树苗 |
| bank / reeds / lilies | 淡水岸、浅水 | 茂草、卵石、香蒲、睡莲 |
| field / stand / turf | 开阔地 | 孤立灌木与草丛 / 高草丛 / 短草皮上的三叶草和碎石 |
| drift | 开阔地 | 单一花种的花带，夹几株别的花；颜色与草里的花一致 |
| rocks / heath | 岩脚、贫瘠的高处 | 碎石、蓟、蕨、石楠 |
| wayside / dune | 路边 / 海边沙地 | 卵石、三叶草 / 漂流木、稀草 |

路面、水面和 `keep` 内不会长东西；同一参数每次结果相同。已经用 `map.forest({ undergrowth: 0 })` 种好乔木再 `dress`，
就不会和配方自带的林下植物重复。每种植物只用一个变体，一种植物通常只增加 1～3 次绘制。

## 村庄与人烟

一行代码搭出一个小村、一块农田或一缕炊烟。模型在 `village.*`（见 `docs/assets.md`，`src/assets/village.js`），布局在 `src/world/Settle.js`。
**在雕完地形、放好水体之后，种树种花之前调用**：配方按当时的地形选址，并把房屋、院子、小路登记为占用区，之后的 `forest / meadow / scatter` 会自动让开。

```js
const v = map.hamlet({ x: 0, z: 10, houses: 6, radius: 34, seed: 2 });
map.farm({ x: -90, z: 60, size: [24, 14], rotation: 0.6, crops: ['wheat', 'cabbage', 'wheat', 'leek'] });
map.smoke({ x: 12, z: -4, above: 0.7, height: 6 });          // 篝火上的烟；有烟囱的房子自己会冒烟
map.place('village.cottage', { x: 40, z: 40, rotation: 2, params: { walls: 'boards', leanTo: -1 } }); // 单独放一座房子也可以
```

- `map.hamlet({ x, z, radius: 34, houses: 5, rotation, mill, farm, jetty, fire, seed })`：沿最平缓的方向铺一条小路，中间是公共空地（水井、摊位、旗帜、彩旗、篝火、长凳），
  房屋先围着空地、再沿路两侧，门朝空地或小路；每座房子有平整过的地基、门前小径和一个带篱笆的后院（菜畦、晾衣绳、蜂箱或草垛）。
  `mill` 默认 4 户以上才有风车，`farm` 默认 5 户以上才有农田，`jetty` 在附近有够深的水时放一座小码头和一条船；找不到干燥、平缓的位置就少放，不会报错。
  `rotation` 指定小路方向（弧度，0 = 沿 Z）。返回 `{ x, z, common, lane, houses, lamps, mill, farm, jetty }`（放置记录），可用来摆相机、接别的路。
- `map.farm({ x, z, size: [24, 14], rotation, crops, barn: true, access, seed })`：一垄一垄的作物（`wheat / cabbage / leek / soil`）、石墙、木门、篱笆、稻草人和谷仓；`access: [x, z]` 是谷仓小路要接到的点。
- `map.smoke({ x, z, y 或 above, height: 9, width: 0.42, strength: 0.6, life: 13, tone: 0.92 })`：随风弯曲的烟柱。用 `village.cottage` 时不需要；某座房子不想冒烟：`map.place(...).smoke = false`。
- `map.light({ ..., night: true })`：只在天黑后亮的灯。配方只用两盏真正的夜灯加一处篝火，其余灯笼和窗户靠自发光与光晕，不占灯光数量。

**会动的部分全在 GPU 上**：风车叶片、随水起伏的船、旗帜与晾着的衣物、烟。天黑（或黄昏）时窗户、门灯、灯笼自动点亮。

**开销**（`src/world/settleLayer.js`）：资产定义里有 `settle: true` 的实例不进入散布批次，而是全部烘焙进一个顶点缓冲，每帧一次绘制；
三级细节按距离选取，只有相机移动 1.5 m 或转动约 6° 才重拼索引。整个村子：主画面 1 次 + 烟与光晕 1 次 + 阴影（手机 2~3 次、桌面 3~6 次），新增 2 个着色器程序。
给村庄加新模型：在 `src/assets/village.js` 里用 `define(name, { build(kit, params, rng) })`，`kit.level` 是细节级别；材质描述里可以写 `glow: 'night'`（夜里发光）、
`move: { kind: 'spin' | 'rock', pivot, axis, speed | amp }`（转动或摇摆，每张地图最多 16 处），定义里可以写 `anchors(params)`（烟囱口与灯的位置）。

## 草地

草是围绕相机按区块流式生成的实例化草叶，带风浪动画，根部颜色与地面一致。

```js
map.grass({ density: 20, height: 0.52, width: 0.062, distance: 110, tip: '#d3e37a', bend: 0.26,
            detail: { density: 46, width: 0.034, distance: 26 } });   // detail：相机附近的第二层细草（false 关闭）
map.grass(false);    // 关闭草叶
```

### 草被的斑块：`patches`

草不是一块均匀的草坪。构建时由地形事实加多尺度噪声算出一张**草被图**（`map.sward()`，实现见 `src/world/ecology.js`），
草叶和地面着色读同一张图，所以超出草叶绘制距离的远坡也能看到同样的斑块：

- 高度：短草皮、及膝的草甸、齐腰的高草丛（带穗，随阵风起伏）；岩石高处稀薄，凹地和水边茂密，路边被踩矮；
- 色调：麦秆黄 → 普通绿 → 深绿；
- 裸土（近看有裂纹）、树下落叶、岩脚和树荫里的苔藓；
- 草里的小花：每个花带一种颜色，外加零星几朵。附近用 `place` / `scatter` 放的花也会把颜色染进这张图。

```js
map.grass({ patches: {
  scale: 1,       // 斑块大小的倍数
  tall: 0.26,     // 高草丛占开阔地的比例
  short: 0.3,     // 短草皮的比例
  dry: 0.5,       // 0 全绿 .. 1 大片麦秆黄
  bloom: 0.26,    // 草里有花的比例
  bare: 0.5,      // 磨损处露出的裸土
  moss: 1,        // 岩脚、树荫里的苔藓
  flowers: ['#f7f3e2', '#f4cf45'],   // 花带颜色（缺省按种子挑选）
} });
map.grass({ patches: false });       // 恢复成一块均匀的草坪
map.colors({ straw: '#c9b060', lush: '#4f8f3a', litter: '#8f6a42' });   // 对应的颜色；straw / lush 缺省由草色推出
```

这些都不增加草叶数量、绘制次数或着色器：穗、花、落叶都是同一批草叶在顶点着色器里换的形状。
草叶的分段随距离减少（`segments` → `segmentsFar` → `segmentsEnd`，起点 `segmentsFarFrom` / `segmentsEndFrom`；设为 `null` 关闭），
桌面端草地三角形因此减少约 40～60 %，外观不变。

草长在 `terrain.grassAt(x, z) > 0` 的地方：`grass` 层为正、没有被泥土 / 沙 / 岩石 / 雪覆盖、坡度不太陡、且不在水里。

## 环境与配色

```js
map.environment({ preset: 'day', time: 9.5, weather: 'overcast', particles: 'motes', cloudCover: 0.46, shadowRange: 140,
                  lights: [{ position: [x, y, z], color: '#ffa040', intensity: 6, distance: 12 }] });
// preset: night | dawn | morning | day | afternoon | goldenHour | sunset | dusk …；time 为 0..24 小时（昼夜插值）；
// 完整参数见 docs/render.md（光照 / 材质 / 阴影）、docs/render-sky.md（天空 / 水 / 粒子）、docs/render-post.md（后处理）
map.colors({ grassA: '#7fb53c', grassB: '#5d9a35', grassDry: '#a9bd4e', dirt, dirtDark, sand, rockA, rockB, snow, forestFloor }, { shallow, deep, foam });
map.view({ position: [x, y, z], target: [x, y, z] });   // 查看器的默认机位
map.post({ shafts: 1, bloom: 1.3, outline: 0.4 });       // 这张地图想要的后处理强度（URL 参数优先）
```

### 林间光束 `map.lightShafts`

树林、废墟里从树冠缝隙斜射下来的光。它是世界里的几何体（每组一次绘制，不依赖后处理），手机上同样有效；
颜色和倾角跟着太阳走，夜里、阴天和贴近镜头时自动消失。可以多次调用，一处一组：

```js
map.lightShafts({
  area: { x: 5, z: -7, radius: 15 }, // 光束落脚点的范围
  count: 12,                         // 条数；同屏总数最好不超过 30
  length: [14, 22], width: [1.2, 3.6], strength: 0.5,
  mask: (x, z) => 1, seed: 3,        // 可选：0..1，只在允许处落脚
});
```

放在暗背景（树林、崖壁）前、镜头大致朝着太阳时最好看；参考 `maps/bench-forest.js`。

### 局部灯光 `map.light`

篝火、灯笼这类不投影的暖光，带闪烁；配 `camp.fire` 用在傍晚和夜里最明显。每盏灯都会给所有受光像素加一点开销，
一张地图放几盏就够（手机只启用前两盏）：

```js
map.place('camp.fire', { x: 8, z: -3 });
map.light({ x: 8, z: -3, height: 0.9, color: '#ff9a4c', intensity: 5, range: 13, flicker: 0.22 });
```

### 远景：地图外的山影 `map.horizon`

没有调用 `map.horizon()` 也没有海的地图，边界外会自动接上一圈起伏的平地；`map.horizon(false)` 则什么都不加。

地图只有几百米到一两公里，远眺好不好看取决于地图**外面**有什么。`map.horizon()` 在地图外生成几圈远山
（每圈几千个三角面，不投影、不参与碰撞），越远越蓝越淡；没有海的地图还会把地表从地图边缘（高度对齐）一直铺到第一圈山脚。

```js
map.horizon({
  layers: 3,                 // 山的层数
  distance: [1700, 6500],    // 最近 / 最远一层山脊到地图中心的距离（默认按地图大小推算）
  height: [240, 900],        // 最近 / 最远一层的山脊高度（越远越高才露得出来；默认约为各自距离的 12% / 10%）
  roughness: 0.4,            // 0 = 圆缓丘陵，1 = 沟壑很深的崎岖山体
  benches: 0.4, mesa: 0.35,  // 山肩 / 崖壁带的强度；天际线上平顶台地的比例
  gaps: 0.35,                // 天际线上垭口 / 缺口的比例（0 = 连续的山墙）
  arc: [300, 60],            // 只在这段方位角里有山（度，正北起顺时针）；默认一圈
  snowLine: 520, forest: 0.5, haze: [0.06, 0.4], colors: { grass, forest, rock, rockDark, snow }, seed: 3,
});
```

远景山和 `mountain()` 用同一套"圆包"造型（`src/world/relief.js`），并且会自动削掉又窄又高的尖峰：从地图里看，天际线是平缓的长线、圆丘和平顶，不会出现一根根戳向天空的三角形。

远山要读成"一层层的蓝色剪影"，还要配合空气透视：把雾色设得**比地平线天空更蓝、更暗**
（`look.fog.color`，例如 `#7fabdd`），`max` 降到 0.7–0.8；想要山体有明暗面就用侧光
（`sun: { elevation, azimuth }`）并把 `shadowFar` 拉到整张图的尺度。完整例子见 `maps/bench-vista.js`。

### 林下地面

每棵 `tree.*` 都会在"树冠覆盖图"上留下一块软圆斑，地面和草叶在树冠下乘以 `forestFloor` 色（默认 `#6f937e`，更暗更冷）。
近看是树下的环境遮蔽，远看让成片的树林连成深色块而不是草坡上的一粒粒点。`map.colors({ forestFloor: '#ffffff' })` 可关闭。

## 查看与截图

| 用途 | 命令 / URL |
| --- | --- |
| 交互查看 | `npm run dev` → `http://localhost:5173/?map=<name>` |
| 截图 | `node tools/shot.mjs out/a.png "?map=<name>&cam=x,y,z&look=x,y,z&fov=55"` |
| 俯视全图 | `"?map=<name>&view=top"`（上北下南，自动关闭雾和草） |
| 其它参数 | `preset=sunset`、`tod=18.5`（一天中的时间）、`weather=misty`、`particles=fireflies`、`time=3.5`（风的相位）、`quality=low\|medium\|high\|ultra`、`post=0`、`shadow=300`（阴影范围）、`--size 1920x1080` |
| 素材画廊 | `"?gallery=tree&n=3"`（名称前缀 + 每个素材的种子数；`seeds=4,9` 指定种子，`labels=0` 隐藏标签） |

`tools/shot.mjs` 会在每张图后打印 `map.describe()` 的结果（高度范围、水体、各素材数量、构建耗时），可用来自检。
一次调用可以传多组 `<输出文件> "<查询串>"`。
