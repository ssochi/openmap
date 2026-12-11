# Bevel（倒角）

`mesh.bevel(width)` / `mesh.bevel({...})` 对应 Blender 的 Bevel 修改器与编辑模式 Ctrl+B（边）/ Ctrl+Shift+B（顶点）。
实现按 Blender `bmesh_bevel.cc` 的算法重写（BevVert / EdgeHalf / BoundVert / VMesh），与 Blender 5.3 的修改器输出逐点一致
（`node tools/parity.mjs bevel`，112 个用例全部顶点数、面数和位置相同）。示例：`?example=bevel`。

## 选项

| 选项 | 默认 | Blender 对应 | 说明 |
|---|---|---|---|
| `width` | 0.1 | Amount | 倒角量，含义由 `widthType` 决定 |
| `widthType` | `'offset'` | Width Type | `offset`（新边到原边的距离）、`width`（倒角面宽度）、`depth`（原边到倒角面的垂直距离）、`percent`（相邻边长的百分比，0–100）、`absolute` |
| `segments` | 1 | Segments | 轮廓段数 |
| `profile` | 0.5 | Shape | 超椭圆形状：0.5 圆弧，0.25 直线（切角），1 方角（外凸到原来的角），<0.25 内凹，0 内凹方角 |
| `affect` | `'edges'` | Affect | `'verts'`（或 `'vertices'`）为顶点倒角 |
| `limit` | `'angle'` | Limit Method | `'angle'`、`'weight'`（边数据 `bevel` 权重，乘以 width；顶点模式用顶点组 `v.g.bevel`）、`'selected'`（选中的边：`sel` 边标记，或选中面的边/顶点）、`'all'` |
| `angle` | 30 | Angle | `limit:'angle'` 时，二面角大于该值（度）的边才倒角 |
| `edges` | — | — | 谓词 `(edge) => bool | number`，返回数字作为权重；顶点模式下参数为顶点 |
| `clamp` | true | Clamp Overlap | 限制宽度，避免相邻倒角互相穿插 |
| `loopSlide` | true | Loop Slide | 偏移沿相邻非倒角边滑动 |
| `miter` / `miterInner` | `'sharp'` | Outer / Inner Miter | `'sharp'` 或 `'arc'`；`spread`（默认 0.1）为内侧 arc 的展开量 |
| `harden` | false | Harden Normals | 给顶点写入 `Vert.n`，让平面保持平整着色 |
| `mat` | — | Material Index | 槽位号或材质描述（自动 `materialSlot`），用于所有新生成的面 |

未知的 `limit` / `widthType` 会抛错。

## 角点图案

每个被倒角边触及的顶点生成一圈边界点（BoundVert），中间按情况填充：

- **两条倒角边（weld）**：两条倒角带直接缝合成连续的弯曲带，没有角面。
- **1 段**：边界点围成一个多边形（POLY）；三条边且为 1 段时就是立方体角上的三角形。
- **三角扇（TRI_FAN）**：1 段、边界点很多时从最后一个点扇形三角化。
- **网格填充（ADJ）**：多段时用 Catmull-Clark 式细分 + 插值生成 `segments × segments` 的四边形网格，边缘与各倒角带的轮廓对齐。
- **立方体角（cube corner）**：三条互相垂直、宽度相同的倒角边，网格点投影到超椭球面上，得到与 Blender 完全一致的“圆角立方体”。
- **管道（pipe）**：两条共线的倒角边穿过顶点时，网格沿管道方向保持轮廓不变。
- **方角轮廓**：`profile:1` 为外凸方角（四边形网格拼回原来的角），`profile:0` 为内凹方角。
- **末端边（terminal edge）**：只有一条倒角边的顶点，倒角带在相邻面上收尾，相邻面被切出一条斜边。
- **反向（reflex）边**：凹角处偏移点向内收，`miterInner:'arc'` 时生成额外的圆弧点。

开放网格的边界边不会被倒角。相邻 n 边形会被重建，原面保留其属性（`face.like`）。

## 属性

- 新面由 `face.like(rep)` 继承代表面的颜色、标签、材质，并加上标签 `'bevel'`；给了 `mat` 时覆盖材质槽。
- 新顶点用 `mixVerts` 从原顶点复制属性（颜色、顶点组），只改位置。
- UV：在代表面上用平均值坐标（mean-value coordinates）插值。没有处理 UV 缝（seam），跨缝的倒角带取其中一侧。
- 边数据：触及倒角顶点的旧边数据被删除。重建的原面上沿原边的新边保留原边的全部标记；倒角带的两条外边保留被倒角边的
  `crease` / `sharp` / `seam`；倒角带内部和角点网格的边不带标记。
- `harden`：倒角带边缘的顶点法线取相邻原面法线（平均），内部点取面积加权的平滑法线；写在 `Vert.n`（逐顶点，而不是 Blender 的逐角）。
  通常配合 `shadeSmooth()` 使用。

## 与 Blender 的一致性细节

Blender 的输出依赖边的存储顺序（决定每个顶点一圈边的起点，进而影响立方体角判定）。小网格（<1000 面）上 Blender 按面角
首次出现的顺序建边，这里做了同样的模拟；所以与 Blender 对比时两边要用同样的面顺序。

## 限制

- 没有自定义轮廓（Custom Profile）、`vmesh_method: 'cutoff'`、`miter: 'patch'`。
- 没有 Mark Seam / Mark Sharp、Face Strength、Intersection 类型。
- `harden` 是逐顶点法线；同一顶点在两个平面上时取平均。
- 大网格（≥1000 面）上 Blender 改用另一种建边顺序，极少数非对称角点可能与 Blender 略有差别（形状依然闭合、正确）。
