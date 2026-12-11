# Modeler —— 蒙皮、曲线对象与生成式修改器

本文档补充 `docs/modeler.md`，介绍 `src/modeler/skin.js` 与 `src/modeler/bezier.js`：

| 功能 | Blender 对应 | 函数 |
| --- | --- | --- |
| 骨架蒙皮 | Skin 修改器 | `skeleton()`、`skin(graph, opts)` |
| 贝塞尔 / NURBS 曲线 | Add > Curve > Bezier / Nurbs | `bezier()`、`nurbs()` |
| 折线工具 | —— | `curveLength`、`resample`、`pointAt`、`tangentAt`、`sampleCurve`、`offsetCurve2D` |
| 曲线转网格 | 曲线的 Bevel 物体 + Taper 物体 + 半径 / 倾斜 + 填充模式 | `curveMesh(path, opts)` |
| 2D 形状挤出 | 2D 曲线 Fill + Extrude + Bevel | `extrudeShape(shape, opts)` |
| 线框 | Wireframe 修改器 | `mesh.wireframe(opts)` |
| 沿曲线阵列 | Array（Fit Curve）+ Curve 修改器 | `mesh.arrayOnCurve(path, opts)` |
| 螺旋 | Screw 修改器 | `screw(profile, opts)` |

所有函数都通过 `src/modeler/index.js` 导出（`import * as M from './src/modeler/index.js'`）。

## 骨架蒙皮 `skin()`

蒙皮把「点 + 边」构成的骨架变成一个**封闭、流形、几乎全是四边形**的基础网格，再接 `subsurf`
就是光滑的有机体。它是树干（带分叉和树根）、鹿角、珊瑚、仙人掌、动物、藤蔓、蘑菇柄的主力工具。

```js
const s = M.skeleton();
const trunk = s.chain([[0, 0, 0], [0, 0.8, 0], [0.1, 1.6, 0]], [0.3, 0.25, 0.2]); // 主干，返回节点编号
s.branch(trunk[1], [[0.6, 1.3, 0.1], [1.1, 1.6, 0.2]], [0.12, 0.08]);            // 从节点长出分枝
s.branch(trunk[0], [[0.5, -0.05, 0], [0.9, -0.1, 0]], [0.15, 0.1, 0.05]);        // 树根：多给一个半径 = 连接处半径
const mesh = M.skin(s, { subsurf: 2 }).displace({ noise: 'fbm', scale: 4, strength: 0.03 });
```

### 骨架

| 方法 | 说明 |
| --- | --- |
| `s.node(p, r)` | 新节点，返回编号。`r` 为半径，或 `[rx, ry]` 椭圆截面 |
| `s.link(i, j, ra?, rb?)` | 连边；`ra / rb` 可覆盖该边在**分叉处**两端的半径 |
| `s.chain(points, radii)` | 新建一条相连的路径，返回节点编号数组 |
| `s.branch(from, points, radii)` | 从已有节点 `from` 长出一串新节点，返回新节点编号。`radii`：数字、`t => r`、或数组（长度 = 点数；多一个时第一个是分枝在 `from` 处的起始半径） |
| `s.skin(opts)` | 等同 `M.skin(s, opts)` |

也可以直接传纯对象：`{ nodes: [{ p: [x,y,z], r, root? }], edges: [[i, j, ra?, rb?]] }`。
`root: true` 的节点是 UV 的 v 坐标起点（默认每个连通块的第一个节点）。

### 选项

| 选项（默认值） | 说明 |
| --- | --- |
| `subsurf: 0` | 结果再做几级 Catmull-Clark 细分（全四边形） |
| `sides: 4` | 截面边数（Blender 固定为 4；6、8 适合仙人掌等棱柱状物体） |
| `smoothShade: true` | 平滑着色 |
| `caps: true` | 封住叶子端；`false` 留开口 |
| `uv: true`、`uvScale: 1` | u 绕截面一圈 0..1，v = 到根节点的距离（米）× uvScale |
| `subdivide: true` | 像 Blender 一样把长边切成多段：段数 = ⌊长度 / (两端平均半径之和)⌋ |
| `bendLimit: 75` | 两条边的节点转角超过该角度（°）时按分叉节点处理（凸包关节） |
| `jointRadius: 'limb'` | 细枝从粗节点出发时，起始半径不超过其下一节点半径的 1.5 倍；`'node'` 则用分叉节点半径（Blender 行为，枝条根部和主干一样粗） |
| `absorbReach: 3` | 分叉关节最多吞并距离不超过「关节半径 × 该值」的邻近节点 |
| `info: {}` | 传入对象会被填充统计：`{ joints, jointNodes, ends, cappedEnds, boxes, triangles }` |

### 算法（与 Blender 相同的思路）

1. 合并零长度边、去掉重复边和自环。
2. 度 ≥ 3 的节点、急转弯节点、孤立节点成为**关节**。关节的每条出边放一个正方形截面（边与半径圆相切，
   与 Blender 一致），沿边向外推，直到每个截面都是所有截面凸包上的一个面；凸包去掉这些截面面以后
   就是关节的外壳，三角形两两合并成四边形。边太短放不下截面时，关节会吞并邻近节点（有上限）。
3. 关节之间、叶子之间的链用平行移动的截面扫掠，扭转误差平均分布到整条链上；转弯处截面位于角平分面并按转角拉宽。
4. 叶子端用一个四边形封口。

### 鲁棒性与局限

- 任何输入（随机图、环、极短边、180° 折返、半径相差 200 倍）都保证输出**封闭、流形、体积为正**（测试中有随机骨架扫描）。
- 无法接入关节凸包的枝条（夹角很小的分叉、比关节半径还短的细枝、平行出发的枝条）会退化为**封口的独立管子**，
  从关节内部伸出、与关节相交（多个壳体，依然各自封闭）。`info.cappedEnds` 报告数量。想要完美关节，
  就让分叉角 ≥ 30°、分叉附近的边长 ≥ 2–3 倍半径。
- 关节附近的面可能有少量三角形；`subsurf ≥ 1` 后全部为四边形。
- 与 Blender（bpy 5.3.1）对比：单边结果逐顶点一致；Y 形、弯曲链、五叉、带分枝的树，表面距离为包围盒对角线的
  1.4–5%，体积相差 0.1–10%（拓扑不同，关节三角化方式不同）。

## 贝塞尔与 NURBS 曲线

```js
M.bezier([[0, 0, 0], [1, 1, 0], [2, 0, 1]], { resolution: 12 })          // 自动手柄（Blender 'AUTO'）
M.bezier([{ p: [0,0,0], right: [0,1,0] }, { p: [1,0,0], left: [1,1,0] }])  // 显式手柄（绝对坐标）
M.bezier([{ p: [0,0,0], type: 'vector' }, { p: [1,1,0], type: 'vector' }]) // 折角（Vector 手柄），直线段只产生一个点
M.bezier(points, { closed: true })                                       // 循环
M.nurbs(points, { order: 4, resolution: 12, endpoint: true, weights: [1, 3, 1, 1] })
```

- 返回 `Vector3[]`，点数与 Blender 求值结果一致：贝塞尔 `段数 × resolution (+1)`；NURBS 每个节点区间 `resolution` 个点
  （开放曲线 `resolution × (点数 − order + 1) + 1`，循环 `resolution × 点数`）。与 Blender 逐点误差 < 1e-6。
- 控制点可以带 `radius`、`tilt`（Blender 的半径 / 倾斜），会插值到采样点上，被 `curveMesh` 使用。
- 结果可以直接给 `sweep()`、`curveMesh()`、`skeleton().chain()`、`arrayOnCurve()`。

### 折线工具

| 函数 | 说明 |
| --- | --- |
| `curveLength(points, closed?)` | 长度 |
| `resample(points, count)` / `resample(points, { spacing, closed })` | 按弧长均匀重采样 |
| `pointAt(points, t)` / `tangentAt(points, t)` | 弧长比例 t（0..1）处的点 / 单位切线 |
| `sampleCurve(points, d)` | 弧长 d（米）处的 `{ p, t, i, f }`，超出两端时沿端点切线外延 |
| `offsetCurve2D(points2D, d, { closed })` | 2D 偏移（斜接），正值向行进方向右侧，即逆时针多边形向外扩 |

## 曲线转网格 `curveMesh()`

```js
M.curveMesh(path, { radius: 0.1, sides: 8 })                                   // 圆管（Bevel Depth）
M.curveMesh(path, { profile: [[1,0],[0.5,0.7],[-0.5,0.7],[-1,0],[-0.5,-0.7],[0.5,-0.7]], radius: 0.2,
                    taper: [[0, 1], [0.6, 0.6], [1, 0]], tilt: Math.PI })       // 牛角：截面 + 锥化 + 扭转
M.curveMesh(path, { radius: 0.2, fill: 'half' })                               // 半管（排水槽、叶片）
```

| 选项 | 说明 |
| --- | --- |
| `profile: 'circle'` | 截面（Bevel 物体）：`[[x, y], …]`，x 沿曲线法线、y 沿副法线 |
| `radius: 0.1`、`sides: 8` | 截面缩放 / 圆截面边数 |
| `taper` | 锥化（Taper 物体）：`t => s`、末端比例数字、`[[t, s], …]` 或 `[s0, s1, …]` |
| `tilt` | 扭转：`t => 弧度` 或数字（从头到尾总扭转）；与点上的 `tilt` 相加 |
| `fill: 'full'` | `'full'` 封闭截面 + 端盖；`'half'` 开放截面（无闭合边）；`'none'` 封闭截面无端盖 |
| `caps`、`closed`、`smooth`、`mat`、`uv`、`uvScale` | 端盖、闭合路径、平滑、材质、UV（u 绕截面、v 沿曲线，米） |

框架采用最小扭转（与 Blender 默认 Twist Method: Minimum 相同），闭合路径会把接缝处的扭转误差分摊到整圈。
任一端半径为 0 时收成尖点。与 Blender 圆形倒角曲线对比，表面误差 0.15%、体积误差 < 0.01%。

## 2D 形状挤出 `extrudeShape()`

```js
const outer = [[-0.6, 0], [0.6, 0], [0.6, 0.6], /* … 拱形 … */ [-0.6, 0.6]];
M.extrudeShape([outer, hole], { depth: 0.25, bevel: 0.04, bevelSegments: 2 });
```

形状位于 XY 平面、朝 +Z，z 从 −depth/2 到 depth/2。第一个轮廓是外轮廓，其余是洞；绕向任意。
`bevel` 把前后边缘向内倒圆（外轮廓尺寸不变）。端盖三角化（earcut），侧面是四边形。
适合招牌、拱门窗洞、齿轮、浮雕装饰。

## 线框 `mesh.wireframe()`

```js
M.icoSphere({ radius: 0.5, subdivisions: 1 }).wireframe({ thickness: 0.05 }).subsurf(1)  // 灯笼笼子
```

每条边变成菱形截面的支柱，在顶点处连接；输入封闭则输出封闭。选项与 Blender 同名：`thickness`、
`offset`（−1 向内 … 0 居中 … 1 向外）、`evenThickness`（锐角处保持宽度）、`boundary`（开放边界加一圈外沿，默认开）、
`replace`（false 时保留原网格）。与 Blender Wireframe 修改器逐顶点一致（立方体、细分二十面体误差 ~1e-8）。

## 沿曲线阵列 `mesh.arrayOnCurve()`

```js
plank.arrayOnCurve(path)                                              // 尽可能多地排满曲线，并弯曲贴合
link.arrayOnCurve(path, { deform: false, relative: 0.72, alternate: Math.PI / 2 })   // 锁链：刚体复制 + 每隔一个转 90°
wall.arrayOnCurve(path, { stretch: true })                            // 拉伸复制体正好填满
```

网格的 `axis`（默认 `'x'`）沿曲线；世界 Y（`axis: 'y'` 时为 Z）保持向上（`frame: 'up'`），
或用最小扭转框架（`frame: 'rmf'`，适合藤蔓、环）。选项：`count`（省略则按长度适配）、`gap`、`relative`（步长 = 网格长度 × 该值）、
`start`、`stretch`、`deform`、`alternate`、`closed`、`merge`（焊接距离）。弯曲是逐顶点的，
想要平滑弯曲就先沿该轴细分网格（如 `box({ segments: [8, 1, 1] })`）。

## 螺旋 `screw()`

`lathe()` 只能绕 Y 轴车削 2D 轮廓；`screw()` 接受任意 3D 折线、任意轴与中心，可以是闭合轮廓：

```js
const ring = Array.from({ length: 8 }, (_, i) => [0.35 + 0.05 * Math.cos(i * Math.PI / 4), 0.05 * Math.sin(i * Math.PI / 4), 0]);
M.screw(ring, { closedProfile: true, steps: 24, offset: 0.25, iterations: 4 })   // 弹簧（两端自动封口）
M.screw(profile3D, { axis: [1, 0, 0], center: [0, 1, 0], angle: Math.PI })      // 任意轴、半圈
```

选项：`axis`（`'x'|'y'|'z'|'-y'|[x,y,z]`）、`center`、`angle`（每次迭代的角度）、`steps`（每整圈步数）、
`offset`（每次迭代沿轴平移）、`iterations`、`closedProfile`、`caps`、`smooth`、`flip`。
位于轴上的点（无平移时）合并为极点；封闭结果若朝内会自动翻转。

## 示例

`node tools/shot.mjs out/skin.png "?example=skin"`（`&only=tree,coral` 只显示标签含这些词的模型），源码见 `examples/skin.js`。
对比 Blender：`node tools/parity.mjs skin`。
