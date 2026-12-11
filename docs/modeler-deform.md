# Modeler —— 变形修改器与变换工具

`src/modeler/ops/deform.js` 补齐了 Blender 里常用的**变形类修改器**（晶格、曲线、缩裹、拉普拉斯平滑、
简易形变、波浪、加权法线、数据传递）和**编辑模式变换工具**（切变、球形化、法向缩放、推拉、衰减编辑……）。
所有方法都挂在 `PolyMesh` 上，原地修改并返回 `this`，可以链式调用。

```js
import * as M from './src/modeler/index.js';

const fence = planks
  .curveDeform(M.spline(pts, 32), { axis: 'x' })                 // 沿曲线排布
  .lattice({ resolution: [3, 2, 2], deform: (p, [u]) => { if (u === 1) p.y += 0.2; } });
const cloth = M.plane({ size: 1.5, segments: 60 }).translate(0, 2, 0)
  .shrinkwrap(rock, { mode: 'project', axis: '-y', offset: 0.05 })  // 盖在石头上
  .laplacianSmooth({ iterations: 3, lambda: 2 });
rock.vertexColorFromAO({ samples: 64, distance: 0.8, ground: 0 });   // 烘焙 AO 到顶点色
```

## 通用约定

- **不改拓扑**：所有变形器只移动顶点，顶点 / 面数不变，可以放进 `masked(group, fn)` 里。
- **顶点组**：每个变形器都接受 `{ group }`——顶点组名，或 `(p, vert) => 权重` 函数，等同于 Blender 修改器的
  Vertex Group 字段（权重 0 的点不动，0..1 之间线性插值；拉普拉斯平滑与 Blender 一样把权重乘进 λ）。
- **确定性**：带随机的工具（`randomize`、`vertexColorFromAO`、`falloff: 'random'`）都用 `seed`。
- **坐标轴**：参数里的轴与 Blender 一一对应（我们的 Y 就是 Blender 的 Y），所以和 Blender 对照时
  直接用相同的轴名即可；Blender 默认「Z 向上」的修改器（Wave）提供 `up` 参数，默认 `up: 'y'`。
- **数值一致**：标注「与 Blender 一致」的功能都在 `node tools/parity.mjs deform` 中和真实 Blender（bpy 5.3）
  逐顶点比对，误差 < 1e-4（相对包围盒对角线）。

## 修改器

| 方法 | Blender 对应 | 说明 |
| --- | --- | --- |
| `simpleDeform({ mode, angle \| factor, axis, limits, origin, lock, length, group })` | Simple Deform | 与 Blender 一致。`mode: 'twist' \| 'bend' \| 'taper' \| 'stretch'`；效果以 `origin`（默认原点）为中心，`angle/factor` 分布在 `limits`（沿限制轴的包围盒比例，默认 `[0, 1]`）范围内，范围外的部分刚性延续；`lock: 'x' \| 'xz'` 锁定轴 |
| `stretch(factor, axis, opts)` | Simple Deform > Stretch | `simpleDeform({ mode: 'stretch' })` 的简写。注意与 Blender 相同，factor 会除以限制范围的长度 |
| `lattice({ resolution: [u,v,w], bounds, padding, interpolation, deform, points, group })` | Lattice | 与 Blender 一致。在网格包围盒（或 `bounds: [[min],[max]]`）上建控制笼，`deform(point, [iu,iv,iw], [u,v,w])` 逐个修改控制点（世界坐标，改 `point` 或返回新位置）；也可传 `points` 数组（u 最快）或现成的 `Lattice` 对象。`interpolation: 'bspline'`（默认）`\| 'linear' \| 'catmull' \| 'cardinal'`，可按轴给数组 |
| `curveDeform(path, { axis, stretch, bounds, radius, twist, closed, group })` | Curve | 与 Blender 一致（等价于 Poly 曲线、最小扭转）。`path` 为网格空间中的折线（平滑曲线请传 `spline(...)` 采样点）；`axis: 'x' \| 'y' \| 'z' \| '-x' …`。和 Blender 一样，沿轴坐标 0 对应曲线起点、按弧长排布，超出两端的部分沿端点切线直线延伸（闭合曲线则绕回）；`bounds: true` 改为从网格最小值开始；`stretch: true` 把网格长度拉伸到整条曲线；`radius`（数 / 数组 / `(t, i) => r`）缩放截面；`twist`（总弧度或 `(t, i) => 倾斜`）对应曲线点的 Tilt |
| `shrinkwrap(target, { mode, axis, both, offset, keepAbove, wrap, limit, cull, group })` | Shrinkwrap | 与 Blender 一致。`mode: 'nearest'`（最近表面点）`\| 'vertex'`（最近顶点）`\| 'project'`（沿 `axis` 投射，如 `'-y'`）`\| 'normal'`（沿顶点法线投射）；`both` 同时试反方向；射线没打中的点不动；`offset` 保持距离；`keepAbove` = Outside Surface；`wrap: 'onSurface' \| 'outsideSurface' \| 'outside' \| 'inside' \| 'above'`；`target` 可以是 PolyMesh 或复用的 `MeshBVH` |
| `laplacianSmooth({ iterations, lambda, lambdaBorder, preserveVolume, normalized, axes, weights, group })` | Laplacian Smooth | 与 Blender 一致（隐式余切权重求解）。默认值同 Blender：`lambda 0.01, lambdaBorder 0.01, preserveVolume true, normalized true`；λ 取 1..20 强力平滑而几乎不缩小，负值则夸大细节。`weights: 'uniform'` 为扩展（均匀权重） |
| `relax({ iterations, factor, boundary, sel, group })` | Relax / Smooth Vertices（保体积） | 切平面内向邻点平均移动：把四边形拉均匀而不缩小；开放边界默认固定，`boundary: true` 时沿边界滑动 |
| `wave({ height, width, narrowness, speed, time, offset, axis, up, start, cyclic, falloff, normals, lifetime, damping, group })` | Wave | `up: 'z'` 时与 Blender 一致（Blender 的帧号即 `time`）。默认 `up: 'y'`：在 XZ 平面传播、沿 Y 抬起；`axis: 'both'` 为同心圆波，单轴为直线波；`normals: true \| 'xz'` 沿顶点法线位移。与 Blender 相同，`cyclic` 的重复波纹只出现在波前（半径 `time × speed`）以内，想要满屏涟漪就把 `time` 调大 |
| `cast(factor, radius?)` | Cast（球形） | 在 `modifiers.js` 中实现；对居中的网格与 Blender 一致 |

## 法线与数据

| 方法 | Blender 对应 | 说明 |
| --- | --- | --- |
| `weightedNormals({ mode, weight, threshold, keepSharp })` | Weighted Normal | `mode: 'area' \| 'angle' \| 'both'`，`weight`（默认 50）与 `threshold` 含义同 Blender。写入自定义法线 `vert.n`。与 Blender 对比误差 ≤ 2e-4（Blender 以 16 位压缩存储自定义法线）。**限制**：本库自定义法线是逐顶点而非逐角，`keepSharp: true` 时位于锐边（标记 sharp、平直着色面、超过自动平滑角）上的顶点不写自定义法线，交给渲染器的拆分法线保持锐利 |
| `transferColors(source, { mode, mix, sel })` | Data Transfer（顶点色） | `mode: 'interpolated'`（最近面重心插值，默认）`\| 'nearest'`（最近顶点）；源网格的面颜色优先于顶点色 |
| `transferNormals(source, { mix, sel })` | Data Transfer（自定义法线） | 从代理形状拷贝平滑法线（树冠 / 灌木的经典技巧） |
| `vertexColorFromAO({ samples, distance, strength, seed, ground, blockers, bias, tint })` | 烘焙 AO 到顶点色 | 余弦加权半球射线（分层采样，带种子）。`distance` 遮蔽半径；`ground: y` 加一块无限地面参与遮蔽；`blockers` 额外的遮挡网格；结果乘进已有顶点色（`tint` 为全遮蔽时的颜色，默认黑） |

## 编辑模式变换（作用于选择集）

选择集 = 选中面的顶点。轴心 `pivot` 可为 `'median'`（选中顶点的平均值）、`'bounds'`（包围盒中心）或 `[x,y,z]`。

| 方法 | Blender 对应 | 说明 |
| --- | --- | --- |
| `shear(factor, axis, along, { pivot })` | Shear | `p[along] += factor * (p[axis] - pivot[axis])` |
| `toSphere(factor, { pivot = 'bounds' })` | To Sphere（Shift+Alt+S） | 与 Blender 一致：向平均半径的球靠拢 |
| `shrinkFatten(distance, { even })` | Shrink/Fatten（Alt+S） | 与 Blender 一致：沿顶点法线移动；`even: true` 按选中面的 shell factor 保持等厚 |
| `pushPull(distance, { pivot = 'bounds' })` | Push/Pull | 与 Blender 一致：正值向轴心靠拢 |
| `flatten(axis \| normal \| null, { pivot })`（别名 `alignToPlane`） | S + 轴 + 0 | 压平到过轴心的平面；不给参数时用选中面的平均法线 |
| `snapToGrid(step, { sel })` | Snap to Grid | 坐标吸附到网格（`step` 可为 `[x,y,z]`） |
| `randomize(amount, { seed, normal, uniform })` | Randomize Vertices | 带种子的随机偏移（随机序列与 Blender 不同） |
| `proportional({ radius, falloff, connected, center, pivot }, transform)` | 衰减编辑（O） | 见下 |

### 衰减编辑（Proportional Editing）

```js
// 1) 描述式变换：逐顶点按衰减因子施加，与 Blender 一致（旋转角 × 因子）
mesh.select(...).proportional({ radius: 1.5, falloff: 'smooth' }, { translate: [0, 1, 0] });
mesh.proportional({ radius: 2 }, { rotate: ['y', 0.5] });   // 或 { scale: 1.5 }，绕选择集中心
// 2) 回调：先对选择集执行，再把运动按最佳拟合仿射变换扩展到邻域（平移 / 缩放精确，旋转近似）
mesh.proportional({ radius: 1.2, falloff: 'sphere' }, (m) => m.moveSel([0, 0.7, 0]));
// 3) 软笔刷：以点为中心、不需要选择集
terrain.proportional({ center: [0, 0, 0], radius: 5 }, { translate: [0, 3, 0] });
```

`falloff`：`'smooth' | 'sphere' | 'root' | 'linear' | 'sharp' | 'constant' | 'inverseSquare' | 'random'`（公式同 Blender）。
`connected: true` 按沿边的最短路径距离计算（Dijkstra，与 Blender 的近似算法略有差别）。

## 可复用的工具（`src/modeler/ops/deform.js` 导出）

| 名称 | 说明 |
| --- | --- |
| `meshBVH(mesh)` / `new MeshBVH(mesh)` | 三角形 BVH。`closestPoint(p, maxDist?)` → `{ point, distance, normal, face, verts, bary, tri }`；`raycast(origin, dir, { maxDist, near, cull })` → 同上或 `null`；`intersects(origin, dir, maxDist)` → 布尔（任意命中，更快）；`nearestVertex(p)` → `{ vert, distance }`。四边形按 Blender 的方式三角化。BVH 是位置快照，网格移动后需重建。1 万顶点对 2 万三角形的缩裹在 1 秒内完成 |
| `Lattice` | 晶格对象：`new Lattice({ resolution, min, max, interpolation })`，`point(u,v,w)` 取控制点，`deform(p, weight)` 变形单点 |
| `curvePath(points, { closed, radius, tilt })` | 带 Blender 最小扭转标架的路径：`at(fac)` → `{ loc, quat, radius }` |
| `angleNormals(mesh, faceFilter?)` | 角度加权顶点法线（Blender 的顶点法线），按 `Vert.i` 索引 |
| `falloff(kind)` | 衰减曲线 `f(d)`，`d = 1 - 距离 / 半径` |
| `keyWeights(t, type)` | Blender 的 `key_curve_position_weights`（B 样条 / Catmull-Rom / 基数 / 线性） |
| `trackQuat(vec, axis, up)` | Blender 的 `vec_to_quat` |

## 示例

`examples/deform.js`：晶格弯曲的木箱、沿曲线的栅栏、缩裹在石头上的布、拉普拉斯平滑 / 松弛的团块、
衰减编辑的小山、AO 烘焙前后的石头、扭转 + 弯曲、波浪。

```
node tools/shot.mjs out/deform.png "?example=deform"
node tools/shot.mjs out/deform-cloth.png "?example=deform&only=cloth"   # only= 按标签筛选，方便特写
```
