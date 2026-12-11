# 精简 / 重构网格 / 元球 / SDF（Decimate · Remesh · Metaballs）

实现位于 `src/modeler/ops/decimate.js`（`decimate`、`unsubdivide`）和 `src/modeler/remesh.js`
（`remesh`、`sdfMesh`、`sdf`、`metaballs`）。示例画廊：`node tools/shot.mjs out/d.png "?example=decimate"`。
与真实 Blender 的对比：`node tools/parity.mjs decimate`。

## 精简（Decimate 修改器）

### `mesh.decimate(ratio | opts)` —— Decimate > Collapse（塌陷）

基于二次误差度量（Garland-Heckbert QEM）的边塌陷，在三角化的副本上进行，然后把未被触及的源四边形重新拼回四边形。

```js
rock.clone().decimate(0.25)                  // 保留 25% 的三角形（等同 Blender 的 Ratio）
rock.clone().decimate({ count: 500 })        // 目标三角形数
rock.clone().decimate({ maxError: 0.01 })    // 执行所有误差 < 1 cm 的塌陷（自适应 LOD）
half.mirror('x').decimate({ ratio: 0.3, symmetry: 'x' })  // 对称精简
```

| 选项 | 默认 | 说明 |
| --- | --- | --- |
| `ratio` / `count` / `maxError` | 0.5 | 三角形比例 / 目标三角形数 / 最大误差（米，面积加权的 RMS 到原平面的距离）。可组合 |
| `preserveBoundary` | `true` | 开放边界只能沿自身滑动，边界轮廓不变 |
| `preserveSharp` | `true` | 保留标记为 `sharp` 的边；给数字（度）时，夹角大于该值的边也保留（硬边盒子会塌成 12 个三角形的盒子） |
| `preserveSeams` | `true` | 保留 UV 缝（相邻三角形 UV 不连续）和标记为 `seam` 的边 |
| `preserveMaterials` | `true` | 保留材质槽 / 面颜色的分界线 |
| `lock` | `false` | 被保留特征上的顶点完全固定（默认只允许沿特征线滑动） |
| `symmetry` | `null` | `'x' \| 'y' \| 'z'`：镜像顶点成对塌陷，结果保持镜像对称（输入需本身对称；对称面上的顶点只能在对称面内移动） |
| `triangulate` | `false` | `true` 时输出全部为三角形 |
| `colorWeight` | 1 | 跨顶点色变化塌陷的惩罚 |
| `boundaryWeight` | 4 | 特征约束平面的权重 |

行为与保证：

- **封闭流形保持封闭流形**：拒绝违反 link condition 的塌陷、会把边界捏在一起的塌陷、会产生背靠背重复三角形（四面体）的塌陷，以及使三角形翻转或退化的塌陷；
  最优位置被拒时依次尝试两个端点和中点。非流形边（3 个以上面）上的顶点会被锁定。
- **属性**：顶点色、风动权重、顶点组、自定义法线沿被塌陷的边按投影参数插值；UV 按角点在同一 UV 岛上重新插值；
  面继承源面的材质 / 平滑 / 标签 / 面颜色；边标记（折痕、锐边、缝合线…）随存活的边保留。
- **确定性**：堆按 (代价, 边键) 排序，没有任何随机。
- **性能**：20 480 个三角形的石头精简到 10%（2 048 个三角形）约 0.3 s，8.2 万个三角形约 1.5 s（Node 22）。

与 Blender 5.3（`modifier('DECIMATE', ratio=…)`）对比，误差为到**原始表面**的距离 / 包围盒对角线：

| 用例 | 三角形 | Hausdorff（我们 / Blender） | 平均距离（我们 / Blender） | 体积变化（我们 / Blender） |
| --- | --- | --- | --- | --- |
| 石头 1280 → 25% | 320 | 1.36e-2 / 1.29e-2 | 2.24e-3 / 2.18e-3 | −0.44% / −0.53% |
| 石头 1280 → 5% | 64 | 4.70e-2 / 3.82e-2 | 7.49e-3 / 7.08e-3 | −4.8% / −4.3% |
| 开放波浪网格 → 20% | 101 / 102 | 8.1e-3 / 9.6e-3 | 1.48e-3 / 1.41e-3 | — |
| 对称椭球 → 30%（symmetry x） | 156 | 1.27e-2 / 1.28e-2 | 2.75e-3 / 2.36e-3 | −2.2% / −1.7% |

### `mesh.unsubdivide(iterations = 1)` —— Decimate > Un-Subdivide

把细分（Catmull-Clark 或 simple）产生的全四边形网格还原一级：顶点被分成「原始角点 / 边点 / 面心」三类
（两次二分着色），以面心为中心把一圈四边形合并回原来的面。原始角点位置不动（与 Blender 相同）。
三角形 / n 边形起源的面会还原成三角形 / n 边形。不是细分图案的连通块（含非四边形、着色冲突、面心在边界上…）保持不变。

注意：Blender 的 Un-Subdivide 每 **2 次** iterations 才还原一级细分；这里每次还原一级。
`box().subsurf(2).unsubdivide(1)` 与 Blender `iterations=2` 逐顶点一致（26 顶点 / 24 面），`unsubdivide(2)` 与 `iterations=4` 一致（立方体）。
开放网格上 Blender 的图案搜索结果不同（我们得到规则的粗网格）。

## 重构网格（Remesh 修改器）

### `mesh.remesh(voxel | opts)`

在体素网格上重建网格（体积 → 表面），输出**全四边形**、水密且流形（surface nets 的流形版本：每个单元格每片表面一个顶点，
共享面上的二义性用渐近判别法统一判定，「隧道」配置会自动翻转判定）。

```js
M.merge(body, head, tail).remesh(0.04)                 // 把重叠的壳合并成一个封闭网格（Blender 用户合并 blob 的方式）
mesh.remesh({ voxel: 0.06, mode: 'sharp' })            // 对偶轮廓（QEF），保留硬边
mesh.remesh({ voxel: 0.1, mode: 'blocks' })            // 我的世界风格方块
mesh.remesh({ voxel: 0.03, adaptivity: 0.5 })          // 平坦区域自动减面（输出含三角形）
```

| 选项 | 默认 | 说明 |
| --- | --- | --- |
| `voxel` | 最长边 / 48 | 体素尺寸（米），网格与世界原点对齐（Blender 的 Voxel Size） |
| `mode` | `'voxel'` | `'voxel'`：顶点投影到等值面，类似 Blender Voxel；`'smooth'`：再做切向松弛 + 重投影，四边形更均匀；`'sharp'`：对偶轮廓，用源三角形法线还原棱角；`'blocks'`：方块 |
| `adaptivity` | 0 | 0..1，之后用 `decimate({ maxError: adaptivity·voxel/4 })` 精简平坦处 |
| `smoothShading` | `mode === 'smooth'` | 输出面是否平滑着色 |
| `color` | `true` | 从最近的源表面点传递顶点色 / 面颜色（重心插值）；同时传递风动权重和材质槽 |

内外判定：沿三个轴向发射射线计算**卷绕数**（winding number），三票多数决。因此重叠 / 相交的封闭壳会被**合并**（并集），
反向法线的内壳成为空腔，有小洞的网格也大致可用。边标记和 UV 会被丢弃。网格上限约 1 600 万个单元格（过细会报错）。

与 Blender（`modifier('REMESH', mode='VOXEL', voxel_size=…)`）对比：顶点数几乎相同（球 r=1、体素 0.1：1840 / 1856），
表面距离 2.8e-3（对角线比例）、体积差 0.09%；三个重叠壳的并集：距离 1.6e-2、体积差 0.33%。
性能：20k 三角形的石头以 0.02 m 体素重建（6.1 万个四边形）约 0.5 s。

## 元球（Metaball）

### `metaballs(elements, opts)`

```js
M.metaballs([
  { p: [0, 0.6, 0], radius: 0.8, color: '#8fbf4a' },                          // ball
  { type: 'capsule', a: [0, 0.4, 0], b: [0.3, 0, 0], radius: 0.3 },            // 胶囊：两端点
  { type: 'ellipsoid', p: [0, 1, 0], radius: 0.7, size: [1.4, 0.6, 1] },       // 椭球：size 为各轴缩放
  { type: 'cube', p: [1, 0, 0], size: [0.3, 0.3, 0.3], radius: 0.4, rotation: [0, 0.5, 0] },
  { p: [0.2, 1, 0], radius: 0.4, negative: true },                             // 负元素：挖掉
], { resolution: 0.05, threshold: 0.6 })
```

- 场函数与 Blender 完全相同：每个元素贡献 `s·(1 − d²/r²)³`（`s` = stiffness，默认 2，负元素取负），表面在总和 = `threshold`（默认 0.6）处。
  所以单个半径 2 的球看起来半径约 1.15（= 0.575 r），与 Blender 一致。
- 元素：`type: 'ball' | 'capsule' | 'ellipsoid' | 'cube'`，`p` 中心，`radius`，`stiffness`，`negative`，`color`，
  `size`（椭球的缩放 / 胶囊与立方体的半长，与 Blender 的 size_x/y/z 相同），`rotation`（XYZ 欧拉角），胶囊也可用 `a`、`b` 两端点。
- 选项：`resolution`（= `voxel`，单元格尺寸，默认最小半径 / 6，对应 Blender 的 Resolution）、`threshold`、`smoothShading: true`、
  `mode: 'voxel' | 'smooth'`、`colorSharpness: 1`（>1 时颜色分界更硬）。
- 输出：全四边形、平滑着色、顶点投影到精确的等值面；元素颜色按各自的场贡献混合成顶点色。适合云、树冠、圆石头、小动物。

与 Blender 元球转网格（`bpy.ops.object.convert(target='MESH')`，同分辨率）对比：三元素组合表面距离 3.6e-3、体积差 0.22%；
单球 3.2e-3 体积差。

## SDF 建模

### `sdfMesh(fn, opts)` 与 `sdf` 辅助函数

把任意有符号距离函数 `(x, y, z) => d`（内部为负）用同一个表面提取器多边形化。

```js
const { sdf } = M;
const shroom = sdf.smoothUnion(0.15,
  sdf.capsule([0, 0, 0], [0.05, 0.6, 0], [0.16, 0.12]),                  // 两端半径不同的胶囊
  sdf.smoothSubtract(0.1, sdf.sphere([0, 0.65, 0], 0.5), sdf.sphere([0, 0.3, 0], 0.55)));
M.sdfMesh(shroom, { voxel: 0.025, color: (x, y, z) => (y > 0.68 ? '#c8463c' : '#efe6d2') });
```

- 选项：`bounds: [[x0,y0,z0],[x1,y1,z1]]`（辅助函数自动带 `.bounds`，可省略；自定义函数必须提供）、`voxel` 或 `resolution`（最长边的格数，默认 64）、
  `mode: 'voxel' | 'smooth' | 'sharp' | 'blocks'`、`smoothShading`、`color: (x,y,z) => 颜色`。形状超出 bounds 的部分会被封口。
- 基本体：`sdf.sphere(c, r)`、`sdf.box(c, [w,h,d], round)`、`sdf.capsule(a, b, r | [ra, rb])`、`sdf.torus(c, R, r)`（XZ 平面）、`sdf.cylinder(c, r, height)`（Y 轴）。
- 组合：`union(...)`、`intersect(...)`、`subtract(a, ...b)`、`smoothUnion(k, ...)`、`smoothSubtract(k, a, b)`、`smoothIntersect(k, a, b)`、
  `offset(f, r)`、`translate(f, [x,y,z])`、`displace(f, (x,y,z) => 偏移, pad)`（用噪声做凹凸，`pad` 扩大包围盒）。
- 'voxel' 模式下顶点用牛顿迭代精确投影到 `fn = 0`（球的误差 < 1e-9）；'sharp' 用梯度法线做对偶轮廓，盒子的棱角保持锐利。

## 选择建议

- 只想减面、保持形状 → `decimate`；做 LOD 用 `ratio`，自适应用 `maxError`。
- 多个零件拼成一个干净的封闭网格（再 `subsurf` / `displace` / `smooth`）→ `remesh`。
- 柔软有机体（云、灌木团、生物）→ `metaballs`；需要精确的倒圆 / 挖槽 → `sdfMesh` + `sdf`。
- 预算提示：surface nets 的面数约为 表面积 / voxel²，先用粗体素预览，再按 CLAUDE.md 预算选 voxel 或接 `decimate`。
