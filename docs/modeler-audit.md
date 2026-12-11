# 建模库与 Blender 的对照审计

本文记录 `src/modeler/` 中图元、编辑操作、修改器、布尔和曲线工具与 Blender 5.3 的逐项对照结果，以及审计时新增的选项。
对照用例在 `tools/parity/cases/audit.mjs`，运行 `node tools/parity.mjs audit`（需要 `.venv-bpy`）。
判定标准：顶点数和面数相同，并且顶点位置差 ≤ 1e-4（以包围盒对角线为单位）；数量不同时比较表面距离。
回归测试：`tests/modeler-audit.test.js`。示例：`?example=audit`。

坐标约定：Blender 的 (x, y, z) 对应本库的 (x, z, -y)。用例先在 Blender 中建好物体，再绕 X 轴转 -90°。

**所有默认值保持不变**（`src/assets` 依赖它们）。与 Blender 完全一致的行为都放在新选项后面，见文末的“建议修改的默认值”。

## 对照表

状态：**一致** = 数量与位置都相同；**近似** = 在容差内但不逐点相同；**有意不同** = 设计上故意与 Blender 不同。

### 图元

| 本库 | Blender | 状态 | 说明 |
|---|---|---|---|
| `box({size, segments})` | Cube（+ 细分网格） | 一致 | |
| `plane` / `grid` | Plane / Grid | 一致 | |
| `circle({vertices, fill, blender})` | Circle（N-Gon / Triangle Fan） | 一致 | 需要 `blender:true`（首点在 Blender 的 +Y） |
| `cylinder({vertices, depth, endFill, blender})` | Cylinder（NGON / TRIFAN / NOTHING） | 一致 | |
| `cone({radius1, radius2, ...})` | Cone（含截锥） | 一致 | |
| `uvSphere({segments, ringCount, blender})` | UV Sphere | 一致 | |
| `icoSphere({subdivisions, blender:true})` | Ico Sphere | 一致 | 默认模式的方向和细分方式不同（保持兼容）；`blender:true` 时极点在轴上，采用测地细分 |
| `torus({majorRadius, minorRadius, ...})` | Torus（Major/Minor 与 Exterior/Interior） | 一致 | 顶点布局本来就相同 |
| `tube`（新） | Cylinder + Solidify / Screw | — | 新增的便捷图元 |

### 编辑操作

| 本库 | Blender | 状态 | 说明 |
|---|---|---|---|
| `extrude(d)`（区域） | Extrude Region + Move | 一致 | |
| `extrude({alongNormals})` | Extrude Region Shrink/Fatten | 一致 | 改用角度加权法线，与 Blender 相同 |
| `extrude({alongNormals, even})` | 同上，Offset Even | 一致 | |
| `extrude({individual})` | Extrude Individual Faces | 一致 | |
| `inset({thickness, depth})` | Inset Faces（区域） | 一致 | 深度方向：边界点用原面法线的不加权平均，内部点用角度加权法线 |
| `inset({even:false})` | Offset Even 关闭 | 一致 | |
| `inset({individual})` | Individual | 一致 | |
| `inset({outset})` | Outset | 一致 | |
| `inset({boundary:false})` | Boundary 关闭 | 一致 | |
| `inset` 的 `relative` | Offset Relative | 未实现 | |
| `poke({offset, center})` | Poke Faces（Mean / Weighted / Bounds，Use Relative Offset） | 一致 | |
| `triangulate({quad, ngon, minVertices})` | Triangulate 修改器的全部 Quad/N-gon 方法 | 一致 | `beauty` 采用 Blender 的面积/周长判据加翻边 |
| `weld(d)` | Merge by Distance | 近似 | 每对点保留哪一个由 Blender 的 kd 树顺序决定（任意） |
| `weld(d, {keep:'mean'})` | Weld 修改器（All / Connected） | 一致 | |
| `bisect` | Bisect（Fill / Clear Inner / Clear Outer） | 一致 | |
| `duplicateSel` / `deleteSel` / `separate` | Duplicate / Delete / Separate | 一致 | 现在会复制或保留边标记和标签 |

### 修改器

| 本库 | Blender | 状态 | 说明 |
|---|---|---|---|
| `solidify({normals:'angle'})` | Solidify（Simple） | 一致 | 默认 `'area'` 为面积加权（旧行为） |
| `solidify({even})` | Even Thickness | 一致 | 角点按转角（π − 内角）加权 |
| `solidify({normals:'hq'})` | High Quality Normals | 一致 | |
| `solidify({rim:false / rimOnly / clamp / flip})` | Fill Rim / Only Rim / Clamp / Flip | 一致 | |
| `mirror(axes, {bisect, flip, merge})` | Mirror | 一致 | `merge` 按 Blender 的含义（\|x\| < merge/2） |
| `array({relative, offset, merge, fitLength, start, end, matrix})` | Array（Relative / Constant / Object Offset，Fit Length，Caps） | 一致 | |
| `displace({noise:'none', direction, ...})` | Displace（无纹理，Normal / X/Y/Z） | 一致 | |
| `cast({type, factor, radius, size, axes, center})` | Cast（Sphere / Cylinder / Cuboid） | 一致 | 必须用对象写法；旧的位置参数写法保持原行为 |
| `smooth({factor, repeat, axes, group})` | Smooth | 一致 | 旧写法 `smooth(n, f)` 等于 Blender factor = 2f |
| `twist` / `taper` / `bend` | Simple Deform | 有意不同 | 参数化方式不同，未做逐点对照 |

### 曲线

| 本库 | Blender | 状态 | 说明 |
|---|---|---|---|
| `lathe({angle, screw, turns})` | Screw 修改器 | 一致 | Blender 对自下而上的轮廓生成朝内的面，需要开 Flip Normals 才与本库相同 |
| `sweep({tangents:'bisector', caps:false})` | 曲线 Bevel（Round，无端盖） | 一致 | |
| `sweep({caps:true})` | 曲线 Bevel + Fill Caps | 近似 | Blender 的端盖是单独三角化的圆盘，数量不同 |
| `sweep`（默认 `'chord'`） | — | 有意不同 | 弯曲路径上截面略有不同（容差 2e-3） |
| `loft` | Bridge Edge Loops | 一致 | 现在总是朝外，端盖带 `cap` 标签 |

### 布尔

| 本库 | Blender | 状态 | 说明 |
|---|---|---|---|
| `boolean(b, 'difference' / 'union' / 'intersect')`（闭合网格） | Boolean 修改器（Exact） | 一致 | 顶点数和面数与 Blender 相同（如 cube − sphere 为 132 顶点、92 面） |
| 共面并集 | Exact | 近似 | 本库少 4 个多余的共线顶点（16 对 20），结果更干净 |
| 非闭合操作数 | Exact + Hole Tolerant | 一致 | 改用广义环绕数判断内外 |

## 新增选项

### 图元

- `circle`：`vertices`（等于 `segments`）、`phase`（首点角度，弧度）、`blender`（首点相位取 Blender 的值）。
- `cylinder`：Blender 参数名 `radius1`/`radius2`/`depth`/`vertices`，`endFill: 'NGON'|'TRIFAN'|'NOTHING'`，`phase`，`blender`。端盖新增平面 UV。
- `cone`：也接受 `radiusTop`/`radius2`，其余参数传给 `cylinder`。
- `uvSphere`：`ringCount`（等于 `rings`）、`phase`、`blender`。
- `icoSphere({blender:true})`：极点对齐 Blender，采用测地细分（先平面细分再投影到球面）；细分级数与 Blender 相同。
- `torus`：`majorRadius`/`minorRadius`/`majorSegments`/`minorSegments`，`exteriorRadius` + `interiorRadius`；新增 UV。
- `tube({outerRadius, innerRadius, height, segments, origin, smooth, phase, blender})`：管子，闭合流形。

### 编辑操作

- `extrude({distance, even, alongNormals, copyMarks})`：`even` 对应 Offset Even；`copyMarks` 把区域边界上的 sharp/seam 标记复制到挤出后的上沿（Blender 的行为，默认 false 以保持兼容）。侧面现在有 UV。
- `inset({thickness, depth, even=true, outset=false, boundary=true, individual})`：`outset` 向外内插；`boundary:false` 时开放边沿边滑动，不内插。
- `poke(offset)` 或 `poke({offset, center:'mean'|'weighted'|'bounds', relative})`。
- `triangulate({quad:'shortest'|'beauty'|'fixed'|'alternate'|'longest', ngon:'clip'|'beauty', minVertices=4, sel})`。
- `weld(distance, {mode:'all'|'connected', sel, keep:'first'|'mean'})`：`keep:'mean'` 把每簇点合并到平均位置（Weld 修改器的做法）；合并后重复的面会被删除。
- 导出的工具函数：`angleNormals`、`cornerAngle`、`polygonUV`、`pruneEdgeData`、`copyMarks`。

### 修改器

- `mirror(axes, {threshold, merge, bisect, flip, center, mirrorU, mirrorV, uvOffset})`：`merge` 为数字时按 Blender 规则合并，`false` 表示不合并；`bisect`/`flip` 先沿镜像面切开再镜像；会复制边标记，不改变选择。
- `array({count, offset, relative, matrix, merge, mergeFirstLast, start, end, fitLength})`：每一步的变换为 T × matrix；`start`/`end` 是端盖网格。
- `solidify({thickness, offset, rim, rimOnly, even, normals:'area'|'angle'|'hq', clamp, flip, matOffset, rimMat})`：内壳带 `shell` 标签，边缘带 `rim` 标签，边缘有 UV。
- `displace(src, strength, {noise:'none', fn, midlevel, group, normals, direction})`：`fn` 可以返回向量（RGB → XYZ）。
- `smooth({factor, repeat, axes, group})`：与 Blender 完全一致。
- `cast({type:'sphere'|'cylinder'|'cuboid', factor, radius, size, axes, center, group})`：`center` 默认为原点，可设为 `'bounds'` 或某个点。

### 曲线与布尔

- `sweep({tangents:'chord'|'bisector'})`：`bisector` 使用 Blender 的平分切线和最小扭转的起始法线。`frames(points, closed, tangentMode)` 也可以用。
- `loft(rings, {uv})`：生成 UV。
- `boolean(other, op, {merge=true, eps, holeTolerant})`：结果中刀具一侧的面带 `cut` 标签；`merge` 把同一原面上的碎片重新合成 n 边形，并修复 T 形接缝；`holeTolerant` 默认在任一操作数不闭合时开启；UV 在原面的三角形上做重心插值。

## 建议修改的默认值（尚未修改）

- `solidify` / `displace`：`normals` 改为 `'angle'`（Blender 的顶点法线）。
- `extrude`：`copyMarks: true`。
- 图元：默认使用 Blender 的相位（`blender:true`）。
- `sweep`：`tangents: 'bisector'`。
- `cast` / `smooth`：推荐对象写法；旧的位置参数写法以后可以弃用。

## 尚存差异

- Simple Deform（twist/taper/bend）未逐点对照。
- Merge by Distance 保留哪个点与 Blender 不同（Blender 的选择是任意的）。
- `inset` 尚无 Offset Relative。
- `sweep` 端盖的三角化方式不同。
- Screw 的法线方向与 Blender 相反，需开 Flip Normals 才一致。
