# Modeler —— 用 JS 写的「Blender 式」建模库

`src/modeler` 提供一套与 Blender 建模流程一一对应的程序化建模能力：n 边形网格（BMesh）、
编辑模式算子（挤出 / 内插 / 倒角…）、修改器（细分曲面 / 镜像 / 阵列 / 实体化 / 置换 / 布尔…）、
曲线（扫掠 / 车削 / 放样）、几何节点式散布与实例化、顶点色与法线编辑。
最终通过 `toGeometry()` 烘焙成 three.js 的 `BufferGeometry`。

```js
import * as M from './src/modeler/index.js';

const pillar = M.cylinder({ radius: 0.5, height: 3, segments: 12, origin: 'base' })
  .select({ normal: [0, 1, 0] })      // 选中顶面
  .inset(0.1).extrude(0.3)            // 内插 + 挤出
  .selectAll()
  .bevel({ width: 0.04, angle: 40 })  // 倒角
  .shadeSmooth(35)                    // 自动平滑 35°
  .gradient('y', [[0, '#77736a'], [1, '#c9c3b4']])
  .material({ color: '#ffffff' });
```

## 模块索引与 Blender 对照

本页是核心参考；各功能块有独立文档。「对照用例」是 `node tools/parity.mjs` 里与真实 Blender（`bpy` 5.3）逐顶点比较的用例数，目前 **347 个全部吻合**。

| 功能块 | Blender 对应 | 文档 | 对照用例 |
| --- | --- | --- | --- |
| 核心：网格、选择、细分、镜像、实体化、挤出、内插 | Edit Mode / Modifiers | 本页 | 10 |
| 基本体、编辑算子、修改器、布尔的 Blender 选项 | Add Mesh / Modifiers / Boolean | [modeler-audit.md](./modeler-audit.md) | 97 |
| 倒角：多段、轮廓、顶点倒角、权重 / 选择限制 | Bevel（Ctrl+B） | [modeler-bevel.md](./modeler-bevel.md) | 112 |
| 拓扑：环切、细分边、溶解、三角转四边、填充、桥接、重算法线、对称化、旋绕 | Loop Cut / Dissolve / Fill / Bridge / Spin | [modeler-topology.md](./modeler-topology.md) | 44 |
| 变形：简单变形、晶格、曲线、缩裹、拉普拉斯平滑、波浪、衰减编辑、加权法线、AO 烘焙 | Deform Modifiers / Proportional Editing | [modeler-deform.md](./modeler-deform.md) | 55 |
| 减面、反细分、体素重构、融球、SDF 建模 | Decimate / Remesh / Metaball | [modeler-decimate.md](./modeler-decimate.md) | 11 |
| Skin、贝塞尔 / NURBS 曲线、线框、沿曲线阵列、螺旋 | Skin / Curve / Wireframe / Screw | [modeler-skin.md](./modeler-skin.md) | 19 |
| 导入导出（GLB / OBJ / PLY / STL）、UV 展开 | Import-Export / UV Unwrap | [modeler-io.md](./modeler-io.md) | 往返测试 |

各功能块的示例画廊：`node tools/shot.mjs out/x.png "?example=bevel"`（`modeler / audit / bevel / topology / deform / decimate / skin / uv`）。

对照工具：`python3 -m venv .venv-bpy && .venv-bpy/bin/pip install bpy` 之后运行 `node tools/parity.mjs [关键词…]`。
新增或修改有 Blender 对应物的算子时，在 `tools/parity/cases/` 里加用例。

## 约定

- **坐标系**：three.js 约定，**Y 轴向上**，1 单位 = 1 米。面的顶点**逆时针**为正面。
- **链式调用**：所有方法原地修改网格并返回 `this`；需要副本时用 `.clone()`。
- **选择集**：和 Blender 编辑模式一样，网格有「面选择集」。新建的基本体默认**全选**。
  编辑算子（`extrude / inset / moveSel / scaleSel / rotateSel / deleteSel / poke …`）作用于选择集；
  修改器（`subsurf / bevel / mirror …`）作用于整个网格。
  着色类方法（`material / color / colorBy / gradient / wind …`）默认作用于**整个网格**，传 `{ sel: true }` 才只作用于选择集。
- **确定性**：所有随机都必须来自带种子的 `rng(seed)` / `new Noise(seed)`，禁止使用 `Math.random()`。

## 数据结构

| 类 | 说明 |
| --- | --- |
| `PolyMesh` | `faces: Face[]`、`materials: 描述符[]`、`autoSmoothAngle` |
| `Face` | `v: Vert[]`（逆时针）、`mat` 材质槽、`smooth`、`uv: [u,v][] \| null`、`col`（面颜色，覆盖顶点色）、`sel`、`tags`。方法：`normal()`、`center()`、`area()`、`hasTag(name)` |
| `Vert` | `p: Vector3` 位置、`col: Color \| null` 顶点色、`wind: number` 风动权重、`n: Vector3 \| null` 自定义法线 |

`mesh.verts()` 返回去重后的顶点数组；`mesh.edges()` 返回边邻接表；`mesh.vertexNormals()`、
`mesh.bounds()`、`mesh.volume()`、`mesh.stats()`（顶点 / 面 / 三角形 / 边界边 / 非流形边数量）。

## 基本体（Add > Mesh）

| 函数 | 参数（默认值） |
| --- | --- |
| `plane({ size: 1 \| [w,d], segments: 1 \| [sx,sz] })` | XZ 平面，朝 +Y，带 UV（u 沿 +X，v=1 在 −Z 一侧，镂空贴图的“叶尖”朝 −Z）。别名 `grid` |
| `box({ size: 1 \| [x,y,z], segments })` | 居中的立方体，可分段 |
| `circle({ radius, segments: 16, fill: 'ngon' \| 'fan' })` | XZ 平面圆 |
| `cylinder({ radius, radiusTop, height, segments, rings, caps: 'ngon'\|'fan'\|'none', origin: 'center'\|'base', smooth })` | 圆柱 / 圆台；任一端半径为 0 即圆锥 |
| `cone({ radius, height, segments, rings, caps, origin })` | 圆锥 |
| `uvSphere({ radius, segments, rings })` | 经纬球 |
| `icoSphere({ radius, subdivisions })` | 棱角球（0 级 = 20 面） |
| `quadSphere({ radius, segments })` | 全四边形球，适合再细分 |
| `torus({ radius, tube, segments, tubeSegments })` | 圆环 |
| `ngon(points)` | 由点序列生成单个 n 边形 |
| `convexHull(points)` | 点云的凸包（Convex Hull）—— 做石头的经典起手式 |
| `PolyMesh.fromData(positions, faces)` | 由原始数组构造 |

## 选择

```js
mesh.selectAll() / selectNone() / invertSelection() / growSelection()
mesh.select(f => f.center().y > 1)          // 谓词 (face, index)
mesh.select({ normal: [0,1,0], minDot: 0.9 }) // 朝向
mesh.select({ mat: 1 })                      // 材质槽
mesh.select({ box: [[x0,y0,z0],[x1,y1,z1]] })// 面中心在盒内
mesh.select('sides')                         // 按标签（extrude / inset 会给新生成的侧面打上 'sides' 标签）
mesh.selectMore(...) / deselect(...)         // 加选 / 减选，参数同上
mesh.remember('roof')                        // 给当前选择集打标签，之后 select('roof')
```

## 边与顶点组

除了面选择集，网格还有稀疏的**边数据**（`mesh.edgeData`）：边选择、折痕、锐边、缝合线、倒角权重。
标记跟随边的两个顶点，经过变换 / 挤出 / 内插 / `clone` / `join` / `mirror` / `subsurf`（被切开的两半都继承）后仍然有效。

```js
mesh.selectEdges('all' | 'boundary' | 'faceSel' | 'selBoundary' | 'sharp' | 'seam' | 'crease' | 'bevel')
mesh.selectEdges({ angle: 30 })                    // 夹角大于 30° 的边
mesh.selectEdges({ dir: [0,1,0], minDot: 0.9 })    // 与某方向平行的边
mesh.selectEdges({ box: [[x0,y0,z0],[x1,y1,z1]] }) // 两端都在盒内；多个键为「与」关系
mesh.selectEdges(e => e.length > 1, { add: true }) // 谓词；e = { a, b, faces, angle, length, boundary, data }
mesh.selectedEdges() / deselectEdges(...) / selectNoEdges() / edgeList()

mesh.markEdges({ crease: 1 })                      // 给选中的边设折痕（Shift+E），0..1，subsurf 会遵守
mesh.markEdges({ sharp: true }, { angle: 40 })     // 第二个参数同 selectEdges：直接标记匹配的边（Mark Sharp）
mesh.markEdges({ seam: true }) / markEdges({ bevel: 1 }) / clearEdgeMarks('crease')
```

顶点组（Vertex Groups）：`mesh.weight('top', 1, { sel: true })` 或 `mesh.weight('top', (p, vert) => w)`；
`mesh.masked('top', m => m.twist(1.2))` 让任意变形只按权重生效（相当于修改器的 Vertex Group 字段）。
权重会被所有产生新顶点的算子插值。

## 编辑算子（作用于选择集）

| 方法 | Blender 对应 | 说明 |
| --- | --- | --- |
| `extrude(d)` / `extrude({ distance, offset, alongNormals, individual, scale })` | E | 沿区域平均法线挤出；`offset` 指定向量；`individual` 各面独立；`scale` 挤出后缩放顶盖。顶盖保持选中，侧面打 `'sides'` 标签 |
| `inset(t)` / `inset({ thickness, depth, individual })` | I | 内插面 |
| `moveSel(x,y,z)` `scaleSel(s, pivot?)` `rotateSel(axis, angle, pivot?)` | G / S / R | 变换选择集 |
| `deleteSel()` `duplicateSel()` `separate()` | X / Shift+D / P | 删除 / 复制 / 分离成新网格 |
| `poke(offset)` | Poke Faces | 面中心扇形三角化，可沿法线顶起（尖刺、水晶） |
| `flip()` | Flip Normals | 翻转选中面；`flip(true)` 翻转全部 |
| `bisect({ point, normal, clear: 'above' \| 'below' \| null, fill })` | Bisect | 用平面切开整个网格；`clear` 删掉一侧，`fill` 用 n 边形封口（封口面带 `'cap'` 标签）。适合凿出石头的切面、断柱 |

## 修改器（作用于整个网格）

| 方法 | Blender 对应 | 说明 |
| --- | --- | --- |
| `subsurf(levels, { simple, crease })` | Subdivision Surface | Catmull-Clark，结果与 Blender（关闭 Limit Surface）逐顶点一致；顶点色 / UV / 选择集 / 顶点组都会插值。遵守 `markEdges({ crease })` 的边折痕（含 0..1 的半锐折痕）；`crease: 角度` 让夹角大于该角度的边保持硬边 |
| `bevel(w)` / `bevel({ width, segments, profile, limit, affect, … })` | Bevel | 多段倒角，与 Blender 逐顶点一致：分段、超椭圆轮廓、顶点倒角、按夹角 / 权重 / 选中边限制、防重叠。详见 [modeler-bevel.md](./modeler-bevel.md) |
| `mirror('x' \| 'xz' …)` | Mirror | 过原点镜像并焊接接缝 |
| `array({ count, offset \| relative \| matrix, merge })` | Array | 线性 / 相对 / 矩阵累乘阵列 |
| `radialArray({ count, axis, angle })` | Array + Empty | 环形阵列 |
| `solidify(t)` / `solidify({ thickness, offset, rim })` | Solidify | 给曲面加厚度 |
| `displace(fn \| { noise, scale, strength, seed, octaves, direction })` | Displace | 沿法线（或固定方向）置换；`noise: 'fbm' \| 'ridged' \| 'perlin' \| 'worley'` |
| `twist(angle, axis)` `taper(factor \| t=>s, axis)` `bend(angle, axis, towards)` | Simple Deform | 扭转 / 锥化 / 弯曲 |
| `smooth(iterations, factor)` | Smooth | 拉普拉斯平滑 |
| `cast(factor, radius?)` | Cast | 向球形靠拢 |
| `jitter(amount, seed)` | Randomize | 顶点随机抖动 |
| `warp((p, vert, i) => {...})` | —— | 任意逐顶点变形（直接改 `p`） |
| `weld(distance)` | Merge by Distance | 焊接重合顶点 |
| `triangulate()` | Triangulate | 三角化 |
| `boolean(other, 'difference' \| 'union' \| 'intersect')` | Boolean | BSP 布尔，要求两者都是封闭网格 |

整体变换：`translate(x,y,z)`、`rotate(axis, rad)` / `rotateX/Y/Z`、`scale(s | x,y,z)`、`applyMatrix(m4)`、
`toGround(centerXZ?)`（把最低点放到 y=0）。合并：`a.join(b, matrix?)` 或 `M.merge(a, b, c)`（材质槽按值合并）。

## 曲线

| 函数 | 说明 |
| --- | --- |
| `spline(points, samples, { closed })` | 过点的 Catmull-Rom 曲线采样成点列 |
| `sweep(points, { radius: n \| t=>n, sides, profile, twist, closed, caps, uv })` | 沿路径扫掠截面（曲线倒角 + 锥化）。端点半径为 0 时收成尖 |
| `lathe(profile [[r,y]…], { segments, angle, screw, turns, caps })` | 绕 Y 轴车削（Screw / Spin）；`r = 0` 的点成为极点。轮廓要**自下而上** |
| `loft(rings, { closed, caps })` | 多个截面环放样（Bridge Edge Loops）。面的朝向取决于环的绕向与排列顺序，若发现朝内用 `.flip()` 翻转 |

## 散布与实例化（几何节点）

```js
const pts = M.scatterOnFaces(mesh, { count: 200, seed: 1, filter: (p, n) => n.y > 0.2, minDistance: 0.1 });
// -> [{ p, n, face }]
const leaves = M.instanceOnPoints(pts, leafMesh, { scale: [0.8, 1.2], align: 'normal', spin: true, tilt: 0.5, seed: 2 });
// source 也可以是函数 (point, index, rng) => PolyMesh | null
```

## 着色 / 顶点属性

| 方法 | 说明 |
| --- | --- |
| `shadeSmooth(angleDeg?)` / `shadeFlat()` | 平滑着色（可带自动平滑角）/ 平直着色。标记为 `sharp` 的边始终断开法线 |
| `material(desc, { sel })` | 指定材质描述符（见下） |
| `color(c)` / `colorBy((p, vert, normal) => color)` | 填充 / 程序化顶点色 |
| `gradient(axis, [[t, color]…], { noise, scale, seed, mode })` | 沿轴的颜色渐变（ColorRamp） |
| `colorNoise({ amount, scale, seed })` | 用噪声打破均匀色块 |
| `dirt({ strength, highlight, blur })` | Dirty Vertex Colors：凹处变暗、凸处提亮（假 AO） |
| `faceColor(c)` / `faceColorBy((face, i) => color)` | 面颜色（低多边形色块） |
| `spherizeNormals({ center, blend, squash })` | 法线从一点向外辐射 —— 蓬松树冠的经典技巧 |
| `setNormals(dir, { blend })` / `clearNormals()` | 统一法线（草、叶片卡片）/ 清除自定义法线 |
| `wind(w \| (p, vert) => w)` | 风动权重：0 = 不动；1 ≈ 摆幅 1 米。树冠约 0.1–0.3，草 / 花尖约 0.05–0.15 |
| `projectUV('box' \| 'planar-x/y/z', scale)` | 简单 UV 投影 |

### 材质描述符

材质是存放在 `mesh.materials` 里的**纯对象**，由 `src/render/materials.js` 的 `makeMaterial()` 转成卡通材质：

```js
{ color: '#ffffff',      // 基色，会与顶点色相乘（通常保持白色，用顶点色上色）
  wind: 1,               // 风动强度倍率（网格需要有 wind 权重）
  side: 'double',        // 双面
  foliage: true,         // 背面不翻转法线 + 柔和光照（配合 spherizeNormals）
  alpha: 'leaf' | 'spray' | 'fern' | 'petal' | 'blade',  // 程序化镂空贴图（使用 UV，plane() 自带 0..1 UV）
  soft: true,            // 柔和的明暗过渡（默认：foliage / alpha 为 true，其余为硬边两段式）
  emissive: '#fff', emissiveIntensity: 1,
  opacity: 0.8 }
```

## 导出

- `mesh.toGeometry()` → three.js `BufferGeometry`（带 `position / normal / uv / color / wind` 属性和材质分组）。
- `mesh.toOBJ(name)` → `{ obj, mtl }` 字符串。四边形 / n 边形原样保留、带顶点色，可直接导入 Blender。
  命令行：`node tools/export.mjs tree.oak --seed 2 --out exports/`。

## 数学工具（`math.js`）

- `rng(seed)` → `r()`，以及 `r.range(a,b)`、`r.int(a,b)`、`r.pick(arr)`、`r.chance(p)`、`r.sign()`、`r.gauss()`、`r.of(numberOr[min,max])`
- `new Noise(seed)` → `noise3(x,y,z)`、`fbm(x,y,z,{octaves})`、`ridged(...)`、`billow(...)`、`worley(x,y,z) → {f1,f2,id}`
- `colorRamp(stops, mode)`、`curve(stops)`、`lerp / clamp / smoothstep / remap`、`TAU`、`DEG`

## 素材注册表（`src/assets`）

```js
import { defineAsset } from './registry.js';

defineAsset('rock.boulder', {
  description: '圆润的大石头',
  radius: 1.2,                       // 占地半径（米），散布时用于间距
  params: { size: 1.5, color: '#8d8a80' },   // 默认参数（即 agent 可覆盖的旋钮）
  build(p, rng) { ...; return polyMesh; },   // 模型必须立在 y=0、以原点为中心
});
```

查看：`node tools/shot.mjs out/x.png "?gallery=rock&n=3"`（`gallery` 是名称前缀，`n` 是每个素材展示的种子数；`seeds=4,9` 指定具体种子，`labels=0` 隐藏标签，`cam=`/`look=` 可拉近特写）。

注意：`seed` 是保留字（用来选择变体），不能作为素材的参数名。
现成的例子见 `examples/modeler.js`、`src/assets/trees.js` 和 `src/assets/parts.js`（`growPath / limb / blob / leafCards`）。
