# Modeler —— 导入 / 导出与 UV 展开

`src/modeler/io.js` 负责与外部工具（主要是 Blender）交换模型：glTF 2.0（GLB / .gltf）、OBJ、PLY、STL；
`src/modeler/ops/uv.js` 提供 Blender「UV > 展开」菜单里的各种 UV 工具。全部是纯 JavaScript，
在 Node 中无需 DOM 即可运行（不依赖 three 的 GLTFExporter）。

```js
import * as M from './src/modeler/index.js';

const bytes = tree.toGLB();                         // Uint8Array，写成 .glb 即可拖进 Blender
const mesh = M.fromGLB(readFileSync('suzanne.glb'), { quads: true });
const m2 = M.fromOBJ(objText, { mtl: mtlText });
rock.markEdges({ seam: true }, { angle: 60 }).uvUnwrap();   // 缝合线 -> 展开 -> 打包
```

坐标约定：glTF、Blender 默认导出的 OBJ 和我们的网格都是 **Y 轴向上、单位米**，因此不做任何轴变换。
颜色约定：PolyMesh 中的顶点色和材质色都是**线性**值（three.js `Color`）；glTF 存线性值，OBJ / MTL / PLY 存显示用 sRGB 值，导入导出时自动换算。

## 导出

| 函数 | 说明 |
| --- | --- |
| `toGLB(input, { name, yUp: true, extras })` → `Uint8Array` | 二进制 glTF 2.0。`input` 可以是 `PolyMesh`、`PolyMesh[]` 或 `[{ name, mesh, matrix }]`（多个命名节点，`matrix` 为 `Matrix4`）；同一个网格被多个节点引用时只存一份。`yUp: false` 表示输入是 Z 向上，会加一个旋转根节点 |
| `mesh.toGLB(opts)` | 同上，单个网格 |
| `toGLTF(input, opts)` → JSON 对象 | `.gltf` 文本格式，缓冲区以 base64 data URI 内嵌 |
| `toPLY(mesh, { binary: true, uv: true, colors: true, normals: false })` | PLY：`binary` 为小端二进制（`Uint8Array`），`false` 为 ASCII 字符串。保留 n 边形（`list uchar int`），顶点色为 uchar sRGB `red green blue alpha`，UV 为 `s t`。只在 UV / 面颜色不连续处拆分顶点 |
| `toSTL(mesh)` → `Uint8Array` | 二进制 STL（三角形 + 面法线），用于 3D 打印 / 体积检查 |
| `mesh.toPLY()` / `mesh.toSTL()` | 原型方法版本 |
| `mesh.toOBJ(name)` | 已有，见 `docs/modeler.md` |

GLB 的内容：

- **每个材质槽一个 primitive**，属性 `POSITION`（带 min/max）、`NORMAL`、`TEXCOORD_0`、`COLOR_0`（线性 RGB，顶点色或面颜色）、`_WIND`（风动权重，Blender 导入后是同名属性）。
- 法线取自 `toGeometry()`，即已经烘焙了平滑 / 平直、自动平滑角、`sharp` 锐边与自定义法线，与 viewer 中看到的一致。
- glTF 的 UV 原点在左上角，导出时写 `v' = 1 - v`（Blender 导入时会翻回来）。
- 材质描述符 → `pbrMetallicRoughness`：`color` → `baseColorFactor`，`opacity` → alpha + `alphaMode: 'BLEND'`，
  `alpha`（镂空）→ `alphaMode: 'MASK'` + `alphaCutoff`，`emissive * emissiveIntensity` → `emissiveFactor`（超过 1 时用 `KHR_materials_emissive_strength`），
  `side: 'double'` / `alpha` / `foliage` → `doubleSided`。原始描述符完整保存在 `material.extras.openmap`，`fromGLB` 会原样恢复。
  程序化镂空贴图本身**不会**写入文件（没有图片）。

命令行：

```bash
node tools/export.mjs tree.oak                                   # out/tree.oak.obj + .mtl（默认 obj）
node tools/export.mjs tree.oak --format glb --params '{"height":12}' --seed 3
node tools/export.mjs --all --format glb --out exports/          # 导出注册表里的所有素材
node tools/export.mjs rock.boulder --format ply --ascii          # obj | glb | gltf | ply | stl
node tools/import.mjs suzanne.glb --quads --obj out/suzanne.obj  # 查看 / 转换外部模型
```

## 导入

| 函数 | 说明 |
| --- | --- |
| `fromGLB(data, { quads, weld, normals, merge, resources })` | `data` 可以是 GLB 字节（`ArrayBuffer` / `Uint8Array` / Buffer）、`.gltf` 文本或已解析的 JSON。场景里只有一个网格节点时返回 `PolyMesh`（已应用节点变换）；有多个时返回 `{ meshes: [{ name, mesh, matrix }], merged() }`（网格在局部空间，`matrix` 为世界矩阵，`merged()` 合并成一个）。`merge: true` 总是返回合并后的单个网格 |
| `fromOBJ(text, { mtl, normals, weld, quads })` | 保留 n 边形；`v x y z r g b` 顶点色；`vt` → 每角 UV；`usemtl` → 材质槽（给了 `mtl` 文本时解析 `Kd` → `color`、`d`/`Tr` → `opacity`、`Ke` → `emissive`，否则只有 `{ name }`）；`s` 平滑组 → `Face.smooth`；`o` / `g` 名称 → 面标签（可 `select('名字')`）；支持负索引 |
| `fromPLY(data, { weld })` | ASCII / 二进制（大小端）PLY：位置、多边形、顶点色（uchar 或 float）、UV（`s t` / `u v` / `texture_u texture_v`） |
| `fromSTL(data, { weld, quads })` | 二进制或 ASCII STL |
| `parseMTL(text)` | MTL → `{ 名称: 描述符 }` |
| `trisToQuadsSimple(mesh, { faceAngle: 40, shapeAngle: 40 })` | 简化版「三角面转四边面」（`quads: true` 用的就是它）：两三角形共享一条流形、非锐边、非缝合线的边，材质 / 平滑 / 面颜色相同、共享边上 UV 连续、拼成的四边形是凸的、法线夹角 < `faceAngle`、四个角都在 90° ± `shapeAngle` 内，按代价贪心合并 |

导入细节：

- **焊接**：glTF / PLY / STL 会在 UV 缝、法线拆分处复制顶点。`weld: true`（glTF/PLY/STL 默认）按位置（1e-6）焊接回共享顶点，UV 回到每个面角上，拓扑恢复成连通网格。注意 Blender 的 Suzanne 本身有 2 对重合顶点，也会被焊上（507 → 505）；需要保持原样时用 `weld: false`。OBJ 默认不焊接（文件本身就是共享顶点）。
- **顶点色**：各个角颜色一致时成为顶点色；同一顶点各角颜色不同（面颜色被拍平）时，颜色一致的面会恢复成面颜色。
- **法线**（`normals: 'auto' | 'custom' | 'none'`）：根据文件中的每角法线恢复 Blender 式着色数据——所有角法线相同的面为平直，其余为平滑；两个平滑面在共享边上的角法线不同则把该边标记为 `sharp`。`'auto'` 还会在文件法线与我们计算的法线相差 > 10° 时保存为自定义法线 `Vert.n`（例如球化法线的树冠、或 Blender 按角度加权得到的明显不同的法线）；`'custom'` 对所有逐顶点一致的法线都保存；`'none'` 忽略法线。
- **材质**：有 `extras.openmap` 时原样恢复描述符；否则 `baseColorFactor` → `color`（sRGB 十六进制）、`BLEND` + alpha → `opacity`、`doubleSided` → `side: 'double'`、`emissiveFactor`（及强度扩展）→ `emissive` / `emissiveIntensity`，并带上 `name`。
- 支持索引 / 非索引的 TRIANGLES、TRIANGLE_STRIP、TRIANGLE_FAN，归一化 / 量化属性（`KHR_mesh_quantization`）、稀疏访问器、RGB / RGBA 的 `COLOR_0`。
  **不支持**：Draco / meshopt 压缩、蒙皮、形变目标、贴图（图片被忽略）、外部 `.bin`（可通过 `resources: { uri: bytes }` 传入）。
- glTF 只有三角形。`quads: true` 用 `trisToQuadsSimple` 合并回四边形；Blender 导出的 Suzanne（968 个三角形）合并后为 615 个面（Blender 自己的 Tris to Quads 在同一文件上得到 617 个）。
  未合并时，非平面的平直四边形会变成两个各自平直的三角形，着色有细微差别。

## UV 工具（`ops/uv.js`）

UV 存在每个面的角上（`face.uv = [[u, v], ...]`），所以「缝」不需要复制顶点：两个面对同一个顶点给出不同 UV 即可。
与着色类方法一致，所有 UV 算子默认作用于**整个网格**，传 `{ sel: true }` 只作用于选中的面。

| 方法 | Blender 对应 | 说明 |
| --- | --- | --- |
| `uvUnwrap({ method: 'angle', margin: 0.02, rotate: true, angle: 66, pack: true })` | Unwrap | 沿 `markEdges({ seam: true })` 标记的缝（以及开放边界、非流形边）切分岛，逐岛展平，按真实面积统一纹素密度，最后打包到 0..1。见下文 |
| `uvSmartProject({ angle: 66, margin: 0.02, rotate: true })` | Smart UV Project | 按法线聚类：从最大的未分配面开始取投影方向，用夹角 < `angle` 的面的平均法线修正，所有面归到最接近的方向；每簇再按连通性拆岛，平面投影后打包 |
| `uvCube(size)` / `uvCube({ size: 1, center })` | Cube Projection | 每个面按法线主轴投影（不镜像），`uv = (p - center) / size + 0.5`。各面会重叠，需要时接 `uvPack()` |
| `uvCylinder({ axis: 'y', center, aspect: false })` | Cylinder Projection | `u` = 角度 / 2π，`v` = 高度拟合到 0..1；`aspect: true` 保持真实比例（`v` = 高度 / 周长）。跨越接缝的面连续展开（`u` 可能 > 1），轴上的极点取面内平均 `u` |
| `uvSphere({ axis: 'y', center })` | Sphere Projection | 经度 / 纬度投影，同样处理接缝与极点 |
| `uvProjectFromView(dir = [0,0,-1], { up, fit: true, scale })` | Project From View | 正交投影；`dir` 是视线方向（默认看向北方 = 前视图），正上 / 正下看时以北为上。`fit` 等比缩放进 0..1 |
| `uvPack({ margin: 0.02, rotate: true })` | Pack Islands | 打包 UV 岛（见 `uvIslands`）：可旋转到最小外接矩形（凸包旋转卡壳），所有岛统一缩放（保持相对大小），Skyline 左下角装箱，岛与岛、岛与边框之间留 `margin` |
| `uvTransform({ offset: [0,0], scale: 1 \| [su,sv], rotate: 0, pivot: [0.5,0.5] })` | UV 编辑器 G / S / R | 绕 `pivot` 缩放、旋转（弧度），再平移 |
| `uvIslands()` → `[{ faces, min, max, uvArea, area }]` | —— | UV 岛：通过两侧 UV 一致的边相连的面组。`area` 是曲面面积（m²） |
| `markSeamsFromIslands({ clear: true, boundary: false })` | Seams from Islands | 把两侧 UV 不一致的边标记为缝 |
| `uvStats({ res: 256 })` | —— | UV 质量指标，见下 |

### Unwrap 的实现

- `method: 'conformal'`：**LSCM**（最小二乘保角映射，Lévy 2002）。每个三角形的 Cauchy-Riemann 残差按面积加权，固定两个相距最远的点，用带 Jacobi 预条件的共轭梯度解法方程。与 Blender 的 Conformal 基本一致。
- `method: 'angle'`（默认）：LSCM 之后再做 8 轮 **ARAP**（As-Rigid-As-Possible，局部 / 全局交替，cot 权重）松弛。
  这**不是** Blender 的 ABF++：ABF 优化角度、结果接近 LSCM；我们的 ARAP 会以少量角度变形换取明显更小的面积变形（纹素密度更均匀，见下表球体一行）。
- **回退**：没有任何缝的封闭岛（例如没标缝的球）无法展平；求解失败或出现 > 2% 翻转三角形的岛也一样。这类岛单独用 Smart UV Project 聚类（`angle` 参数）处理，`mesh.lastUnwrap = { islands, fallback }` 报告回退次数。
- 展平后每个岛按「UV 面积 = 曲面面积」缩放，然后 `pack: true` 时统一打包。

### `uvStats()` 指标

都按三角形的曲面面积加权，并扣除全局 UV 缩放：

| 字段 | 含义 |
| --- | --- |
| `faces` / `missing` | 面数 / 没有 UV 的面数 |
| `islands` | UV 岛数量 |
| `inBounds` | 落在 [0,1]² 内的角的比例 |
| `stretch` | Sander L2 拉伸（UV → 曲面方向），1 = 等距（单三角形上限 10） |
| `conformal` | 平均 σmax / σmin，1 = 保角（单三角形上限 100） |
| `areaDistortion` | 平均 \|log(面积比)\|，0 = 纹素密度均匀 |
| `flipped` | UV 中镜像（翻转）的三角形数 |
| `overlap` | 在 `res × res` 网格上被覆盖多于一次的像素占已覆盖像素的比例 |
| `coverage` | 单位正方形被覆盖的比例（打包效率） |

### 与 Blender 5.3 的对比

同一网格（Blender 生成、导出 OBJ 后用 `fromOBJ` 读入；展开前用 `markSeamsFromIslands()` 复现 Blender 的缝），用同一套 `uvStats()` 计算：

| 网格 / 操作 | 岛数 B / 我们 | stretch B / 我们 | conformal B / 我们 | areaDistortion B / 我们 | coverage B / 我们 |
| --- | --- | --- | --- | --- | --- |
| Suzanne，Smart UV Project 66° | 100 / 104 | 2.57* / 1.07 | 1.30 / 1.30 | 0.13 / 0.15 | 0.36 / 0.32 |
| Suzanne（缝来自上一行），Unwrap 角度 | 100 / 100 | 1.019 / 1.001 | 1.032 / 1.025 | 0.025 / 0.013 | 0.35 / 0.33 |
| Suzanne，Unwrap 保角 | 100 / 100 | 1.020 / 1.008 | 1.030 / 1.022 | 0.037 / 0.044 | 0.35 / 0.31 |
| UV 球 32×16 + 一条经线缝，角度 | 1 / 1 | 1.70 / 1.11 | 1.12 / 1.53 | 1.08 / 0.31 | 0.50 / 0.53 |
| 同上，保角 | 1 / 1 | 1.40 / 1.44 | 1.12 / 1.16 | 0.79 / 0.84 | 0.60 / 0.50 |
| 圆柱 24 段（端盖 + 一条竖缝），两种方法 | 3 / 3 | 1 / 1 | 1 / 1 | 0 / 0 | 0.63 / 0.59 |

\* Blender 的结果里有 2 个退化 / 翻转三角形，拉大了 stretch。

## 与 Blender 的往返验证（摘要）

- 我们导出 → Blender 5.3 导入：GLB / .gltf 的三角形数、包围盒（Y 向上 → Blender Z 向上换算后）、材质数、`Color` 颜色属性（CORNER）、`UVMap`、`_WIND` 属性均正确；
  材质 base color 经顶点色相乘节点接入。OBJ 的顶点 / 面 / 三角形数与原网格完全一致（n 边形保留）。PLY（二进制 / ASCII）面数一致，顶点在 UV 缝处拆分；STL 被 Blender 焊接回原始顶点数。
- Blender 导出 → 我们导入：Suzanne GLB → 968 三角形、包围盒一致、两个材质颜色、顶点色；`quads: true` → 615 面。Suzanne OBJ → 507 顶点 / 500 面 / 968 三角形，250 个平滑面、材质 Kd、顶点色全部一致。
