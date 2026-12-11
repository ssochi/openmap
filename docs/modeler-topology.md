# Modeler —— 拓扑 / 编辑模式工具

`src/modeler/ops/topology.js` 补齐了 Blender 编辑模式里与**网格拓扑**相关的工具：循环边 / 并排边选择、
环切、细分、融并、有限融并、三角转四边、填充 / 栅格填充 / 桥接、重算法线、按松散块分离、塌陷 / 合并、
边拆分、连接顶点、对称、旋绕（Spin）。全部是 `PolyMesh` 上的链式方法（原地修改并返回 `this`，`islands()` 除外）。

```js
import * as M from './src/modeler/index.js';

// 环切 3 刀，再把中间一圈挤出
const slab = M.box({ size: [1.6, 0.4, 0.8] })
  .loopCut({ edge: [[-0.8, 0.2, 0.4], [0.8, 0.2, 0.4]], cuts: 3 });
slab.select((f) => Math.abs(f.center().x) < 0.25 && f.normal().y > 0.9).extrude(0.3);

// 低多边形石头：密集噪声球 -> 有限融并 -> 大块平面
const rock = M.icoSphere({ subdivisions: 3 }).displace({ noise: 'ridged', strength: 0.25 }).limitedDissolve({ angle: 20 });
```

示例画廊：`node tools/shot.mjs out/topology.png "?example=topology"`（`examples/topology.js`）。

## 约定

- **边选择**存放在 `mesh.edgeData[..].sel`（见 `docs/modeler.md`「边与顶点组」），与 `selectEdges()` 相同。
  选择类方法默认**替换**边选择，最后一个参数传 `{ add: true }` 则追加。
- **顶点参数**：可以传 `Vert` 对象，也可以传坐标 `[x, y, z]`（取最近的顶点），脚本里直接写坐标即可。
- **顶点集合参数**（`dissolveVerts / mergeVerts / connectVerts`）：`Vert[]` / 坐标数组 / `(p, vert) => bool` / `{ box }`；
  省略时取「选中边的顶点」，没有选中边时取「选中面的顶点」。
- **边集合参数**（`subdivideEdges / dissolveEdges / collapseEdges / splitEdges`）：任何 `selectEdges()` 选择器
  （`'sharp'`、`{ angle: 30 }`、谓词…）或 `[[a, b], ...]`；省略时取选中的边。
- 新顶点一律通过 `mixVerts` 生成（顶点色、风动权重、自定义法线、顶点组都会插值）；新面通过 `face.like()`
  继承材质 / 平滑 / 面颜色 / 选择 / 标签；有 UV 的面会插值 UV（填充 / 桥接新建的面没有 UV）。
- 被切开的边，两段都继承原来的边标记（折痕、锐边、缝合线、倒角权重、选择）；被删掉的边的记录会被清理。
- 产生新面的工具（`fill / fillHoles / gridFill / bridgeLoops`）会把**新面设为面选择集**，方便接着 `extrude()` 等。

## 选择

| 方法 | Blender 对应 | 说明 |
| --- | --- | --- |
| `selectEdgeLoop(a, b)` / `(edgeRecord)` / `({ from: 选择器 })` / `()` | Alt+单击（Select Edge Loops） | 穿过四边形的循环边：在 4 条边的顶点处直行；边界边则选中整条边界环。无参数时以当前选中的每条边为种子 |
| `selectEdgeRing(...)` | Ctrl+Alt+单击（Select Edge Rings） | 并排边：穿过四边形取对边，遇到非四边形 / 边界停止。参数同上 |
| `selectBoundaryLoop()` | Select Boundary Loop | 选中面选择集的边界边 |
| `selectLinked({ delimit })` | Ctrl+L（Select Linked） | 面选择扩展到相连的整块；`delimit: 'seam' \| 'sharp' \| 'material'`（可为数组）在这些边处停止 |
| `shrinkSelection()` | Ctrl −（Select Less） | 去掉选择区域边缘（以及网格边界上）的面 |
| `selectShortestPath(a, b)` | Ctrl+单击（Shortest Path） | 按边长的最短边路径 |
| `edgesToFaces()` / `facesToEdges()` | 选择模式切换 | 边选择 → 所有边都被选中的面；面选择 → 这些面的边 |

## 编辑工具

| 方法 | Blender 对应 | 说明 |
| --- | --- | --- |
| `loopCut({ edge: [a, b], cuts: 1, factor: 0.5, smooth })` | Ctrl+R（Loop Cut and Slide） | 沿穿过 `edge` 的并排边切出循环边；`cuts` 多刀均分；单刀时 `factor` 是从 a 到 b 的位置（相当于边滑移）。省略 `edge` 时用当前选中的边作为并排边。新的循环边成为边选择 |
| `subdivideEdges({ cuts: 1, smooth: 0, edges })` | Subdivide（`bmesh.ops.subdivide_edges`） | 细分选中的边（无选中边时为选中面的所有边）。完全选中的四边形 → 网格、三角形 → 三角网格；四边形两对边 → 条带；相邻两边 → Straight Cut 角；三条边 → Blender 的 3 边图案；其余部分选中的面（以及 n 边形）只插入新顶点成为 n 边形 —— 与 Blender 完全一致。`smooth`（0..1）按 Blender 的 Smoothness 把新点推到由端点法线确定的圆弧上（立方体 `smooth: 1` 变成外接球） |
| `dissolveEdges({ edges, verts: true, angle: 180 })` | X > Dissolve Edges | 合并每条选中边两侧的面；`verts` 同时融并只剩两条边、且周围都是新合并面的端点（`angle`：弯折超过该角度的保留）。边界边、会产生带洞面的合并会被跳过 |
| `dissolveVerts(verts?)` | X > Dissolve Vertices | 顶点周围的面合并成一个面并去掉该点；边界上的点直接从边界去掉；只有两条边的点直接移除 |
| `dissolveFaces({ verts: false })` | X > Dissolve Faces | 每块相连的选中面合并成一个 n 边形（带洞的区域保持原样） |
| `limitedDissolve({ angle: 5, delimit, verts: true })` | X > Limited Dissolve / Decimate「Planar」 | 按法线夹角从小到大合并选中面（合并后重新计算相邻夹角，同 Blender），再去掉弯折很小的两边顶点（代价 = 弯折 × 两侧面夹角 / 90°，并做 Blender 的退化检查，顺序与代价更新方式都同 Blender）。`delimit: 'seam' \| 'sharp' \| 'material'` |
| `trisToQuads({ angle: 40, shape: 40, seam, sharp, materials })` | Alt+J（Tris to Quads） | 选中的相邻三角形两两合并：两三角形法线夹角 ≤ `angle`，四边形每个角偏离 90° 小于 `shape`；按 Blender 的质量误差从好到差贪心合并 |
| `fill()` | F（Fill） | 用 n 边形封住每条选中的闭合边环，朝向与周围的面一致 |
| `fillHoles({ sides: 4, selected: false })` | Clean Up > Fill Holes | 封住所有边数 ≤ `sides` 的边界洞（0 = 不限）；`selected: true` 只封边全部被选中的洞 |
| `gridFill({ span, offset })` | Grid Fill | 用四边形网格填充选中的闭合边环：环分成 a、b、a、b 四段，`span` 是第一段的边数、`offset` 是起始角在环上的序号；默认取最尖锐的 4 个角（对边相等时），否则从最尖锐的点起 `span = 边数 / 4`。内部点用 Coons 曲面插值 |
| `bridgeLoops({ segments: 1, twist: 0 })` | Bridge Edge Loops | 桥接两条选中的边环（闭合环或开放链）。没有选中边时，桥接两块选中的面区域并先删掉它们（打通隧道 / 做把手）。闭合环自动选最短的对齐方式，`twist` 再错开若干格；`segments` 中间环数（线性插值）；边数不同时用三角形缝合 |
| `recalcNormals({ inside: false })` | Shift+N（Recalculate Outside） | 每个连通块内统一绕向并朝外：封闭块按有向体积，开放块按 Blender 的「最外侧面背离中心」规则；`inside: true` 朝内 |
| `islands()` → `PolyMesh[]` | P > By Loose Parts | 按共享顶点拆成独立网格（返回新网格，原网格不变） |
| `collapseEdges({ edges })` | Merge > Collapse | 每组相连的选中边塌陷到其中心的一个点 |
| `mergeVerts(at = 'center', verts?)` | M（Merge） | 合并为一个点：`'center'` / `'first'` / `'last'`（给定顺序的第一个 / 最后一个）/ `[x,y,z]`（At Cursor）/ `'collapse'`（同 `collapseEdges`）。属性始终取平均 |
| `splitEdges(edges?)` | Edge Split（修改器 / Edge > Edge Split） | 让选中边两侧的面不再共享顶点（网格沿这些边裂开，或法线断开）；例如 `splitEdges('sharp')`、`splitEdges({ angle: 30 })`。边标记两侧都保留 |
| `connectVerts(a, b)` / `connectVerts([a, b, c])` | J（Connect Vertex Path） | 同一面里的这些顶点之间切出新边（相邻点跳过；一面里 3 个以上点按环序切，中间留一块多边形）。新边成为边选择 |
| `symmetrize('+x', { threshold: 1e-4 })` | Mesh > Symmetrize | 在过原点的平面处切开，把 `+x` 一半镜像到 `-x`（`'-x' / '+y' / '-y' / '+z' / '-z'`）；平面附近的点吸附到平面上并共用 |
| `spin({ axis: 'y', angle: 2π, steps: 12, center, source: 'faces' })` | Spin | 把选中的面绕轴旋转挤出 `steps` 次成为实体（两端封口，末端面保持选中）；`source: 'edges'` 改为旋转选中的边（开放曲面）。整圈时首尾焊接、没有封口。法线始终一致朝外 |

## 与 Blender 的一致性

`node tools/parity.mjs topo`（`tools/parity/cases/topology.mjs`）把这些工具和真实 Blender（bpy 5.3）的
`bmesh.ops.subdivide_edges / dissolve_edges / dissolve_verts / dissolve_faces / dissolve_limit / join_triangles /
holes_fill / contextual_create / bridge_loops / recalc_face_normals / split_edges / collapse / pointmerge /
connect_verts / symmetrize / spin`、Edge Split 修改器以及编辑模式算子（`select_edge_loop_multi / select_edge_ring_multi /
fill_grid / bridge_edge_loops`）逐顶点对比，目前全部一致（`trisToQuads` 在高度对称的网格上质量相同的候选很多，Blender 按内部顺序取舍，所以只比较表面）。其他已知差异：

- `bridgeLoops` 的 `twist` 以「最短对齐」为基准；Blender 的基准取决于内部的边顺序，所以同一个 `twist` 值不一定对应同一结果。
- Blender 的 `bmesh.ops.spin` 在面朝向与旋转方向相反时会产生翻转的侧面，整圈旋转面时还会在每一步留下内部截面；我们始终生成干净、朝外的实体。
- `subdivideEdges` 的 `smooth` 对应编辑模式 Subdivide 的 Smoothness（线性衰减）；不支持 fractal。
