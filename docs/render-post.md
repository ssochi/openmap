# 后期处理、查看器控制与性能工具

`src/render/post.js` 是查看器的后期管线：场景只渲染**一次**，写进一张线性 HalfFloat 渲染目标（带 MSAA 与
DepthTexture），之后是几道手写的全屏 pass。所有效果默认都很克制（旷野之息式：线条淡、AO 柔、泛光只在高光处），
每个效果都能单独开关和调强弱。

## 帧流程

```
scene ──► sceneRT（HalfFloat 线性、MSAA、DepthTexture + stencil）
          └─ mask：被 setMask 标记的材质（草、小花草）写 stencil=1，在同一次渲染的末尾写进 alpha（1 = 普通，0 = 草），MSAA 只解析一次
depth ──► AO（半分辨率，深度重建法线，12 采样，4×4 交错旋转）──► 双边模糊（存 AO + 线性深度）
colour ─► 泛光：预过滤（阈值 0.75，¼）──► 降采样链（… 1/32）──► tent 升采样叠加
colour + depth ─► 光束（¼ 分辨率，从太阳屏幕位置径向模糊，只取天空像素；太阳不在画面内时整个跳过）
colour ─► 半分辨率副本（仅开启景深时）
composite：景深 → AO（朝 uShadowTint 着色相乘，随雾淡出）→ 描边 → 泛光 → 光束 → 调色
           （曝光、色调、饱和度、对比度、软肩曲线、暗角）→ 线性转 sRGB（全管线只转一次）→ 抖动 ──► ldrRT（8 bit）
FXAA（调低了子像素混合，保住卡通贴图的清晰）──► 画布
没有描边和景深时（medium、gallery）FXAA 直接在 composite 里做（只对中心像素调色一次），省掉 ldrRT 和一次全屏 pass
```

目标格式（设备支持 `EXT_color_buffer_float` 时；否则全部退回 HalfFloat RGBA）：泛光和光束不读 alpha，
用 `R11F_G11F_B10F`（每像素 4 字节而不是 8）；AO 用 R8，模糊后的 AO + 深度用 RG16F。sceneRT 即使不需要 alpha 也保持 HalfFloat：
11/10 位浮点只有 6/5 位尾数，晴空的渐变上会出现色带。

要点：

- 深度只来自 sceneRT 的 DepthTexture，不会二次渲染场景。天空穹顶不写深度，深度 = 1 的像素被当作天空：
  不画描边、不加 AO，光束只从这里取样。
- 颜色空间：场景渲染进线性目标，调色在线性空间完成，最后在 composite 里 `toSRGB` 一次；FXAA 处理已编码的 8 bit 图像并原样输出。
  中性调色（`grade=0` 或中性 preset）下与 `post=0` 的亮度一致（见“已知问题”中的雾）。
- 软肩曲线：最亮通道 ≤ 0.8 时完全不动（保护饱和的卡通色）；超过后按最亮通道压缩并等比缩放颜色（不偏色），
  更亮（> 1.25）时逐渐过渡到逐通道压缩，太阳等过曝处自然发白。不使用 ACES（会洗淡颜色）。
- 描边：深度不连续（当前像素在邻居前方 → 线条落在物体上，永远不在天空上）+ 1/z 二阶差分找折痕；
  只在找到边缘的像素上再取一圈 8 个采样判断“杂乱度”（干净的轮廓只有两段弧，草和叶片卡会来回跳），杂乱处、1 像素细物体处、
  被 mask 的草上都会淡掉；随距离（260 m）和雾淡出。线条颜色 = 原色 × 暗化的 `uShadowTint`（偏蓝而非纯黑）。
- AO：半径 2.2 m；深度噪声大的地方（叶片、草）置信度降低；投影半径小于几个像素或距离超过 250–500 m 时淡出；
  草不作为遮挡物，草本身只保留 35% AO。
- 只读共享 `sceneUniforms`（`uShadowTint`、雾参数、`uSunDir`）。

## API

```js
import { createPost, postPixelRatio, QUALITY } from './src/render/post.js';
const post = createPost(renderer, scene, camera, { quality: 'high', getSunDir: () => env.sunDir });
post.render(dt);                       // 代替 renderer.render(scene, camera)
post.setSize(innerWidth, innerHeight); // 窗口变化时（按 renderer 的像素比分配目标）
post.setQuality('medium');             // low | gallery | medium | high | ultra（shot = high）
post.setGrade(PRESETS.sunset.grade);   // { exposure, contrast, saturation, tint, bloom }
post.set({ outline: 0.8, ao: 0 });     // 单个效果覆盖，切换画质后仍保留；传 null 取消覆盖
post.setMask([grass.material]);        // 这些材质不画描边、AO 很淡、也不遮挡别人
post.enabled = false;                  // 直接渲染到画布
post.passes / post.stats               // 上一帧跑过的 pass、场景 draw call / 三角形数
```

## 画质等级

| 等级 | 内容 | 像素比上限 | 像素上限 `maxPixels` |
| --- | --- | --- | --- |
| `low` | 无后期（画布自带 MSAA） | 1 | 2.1 MP |
| `gallery` | MSAA + FXAA + 调色 + 暗角（画廊 / 示例默认） | 2 | 4 MP |
| `medium` | FXAA + 调色 + 泛光（3 级），无深度贴图 / stencil / mask；画面小于约 0.35 MP 时才开 MSAA | 1.5 | 2.6 MP |
| `high` | 全部：AO、描边、泛光、光束、调色、FXAA；不超过 2.1 MP（1080p）时 4× MSAA | 2 | 4 MP |
| `ultra` | 同 high，4× MSAA 到 8.4 MP、AO 16 采样 | 2 | 8 MP |

渲染器的像素比由 `postPixelRatio(level, cssWidth, cssHeight, devicePixelRatio)` 决定：设备像素比、等级上限、像素上限三者取最小
（不低于 0.7）。查看器在启动、换画质和窗口变化时调用；自己管理 renderer 的页面也应该用它，不要直接写 `Math.min(devicePixelRatio, 2)`：

```js
import { postPixelRatio } from './src/render/post.js';
renderer.setPixelRatio(postPixelRatio('high', innerWidth, innerHeight, devicePixelRatio)); // 1512×860 @2x → 1.75
```

默认：`tools/shot.mjs` 截地图用 `high`，画廊 / 示例用 `gallery`；交互查看地图时先用 `high`，前 60 帧测帧时，
平均超过 25 ms 就降到 `medium`（`?quality=` 指定时不探测）。

## URL 参数

| 参数 | 说明 |
| --- | --- |
| `quality=low\|medium\|high\|ultra` | 画质等级 |
| `post=0` | 关闭后期（与旧版渲染完全相同的路径） |
| `outline=0.6` | 描边强度 0..1（high 默认 0.6；想要更“卡通”可调到 1） |
| `ao=1` | AO 强度 0..2（0 = 关） |
| `bloom=1` | 泛光倍率，乘以 preset 的 `grade.bloom` |
| `shafts=0.3` | 光束强度（太阳在画面内才有效果） |
| `fxaa=0`、`msaa=4`、`grade=0`、`vignette=0.14`、`dither=0` | 其它开关 |
| `dof=<米>` | 景深：对焦距离（默认关），适合特写镜头 |
| `debug=ao\|outline\|bloom\|shafts` | 只显示某个效果的贡献，用来调参 |
| `tod=<小时>` | 一天中的时间（需要新版 Environment 的 `env.setTime`，没有时忽略） |
| `panel=0` | 隐藏控制面板 |

原有参数（`map`、`gallery`、`example`、`cam`、`look`、`fov`、`preset`、`time`、`view`、`shadow`、`cols`、`n`、`seeds`、`labels`、`shot`）不变。

## 控制面板

右上角的小面板（截图模式下隐藏）：FPS / draw call / 三角形 / 着色器程序数 / 当前画质；展开 `settings` 后有
preset 下拉框（有 `env.setPreset` 时即时切换，否则带着当前机位重新加载）、时间滑块（有 `env.setTime` 时可用）、
画质、各效果开关、风力（`sceneUniforms.uWindStrength`），以及 `copy camera`：复制当前 `cam=…&look=…&fov=…`，
直接贴进 `tools/shot.mjs` 的查询串。

## 截图与性能工具

```bash
node tools/shot.mjs out/a.png "?map=demo" --quality high --json   # 额外写 out/a.json（query、耗时、describe、stats）
node tools/perf.mjs demo                                          # 每个画质飞一段固定路线
node tools/perf.mjs demo --quality medium,high --frames 60 --json out/perf.json
```

`shot.mjs` 每张图后打印一行 `stats:`：draw call（场景 / 后期 pass）、三角形、geometry、texture、着色器程序数
（页面上的 `window.__stats`）。`perf.mjs` 输出每个画质的平均 / p95 / 最大帧时（含 GPU，靠 1 像素 readPixels 同步）、
draw call、三角形、程序数。无头 Chromium 用 SwiftShader 软件渲染，数字只能和同一台机器上的 SwiftShader 结果相比较。

## 已知问题

- 旧版 `THREE.Fog` 的 `fog_fragment` 写在 `colorspace_fragment` 之后：直接画到画布时雾在 sRGB 空间混合，
  画进线性目标时在线性空间混合，所以开启后期时远景的雾略浓、略亮。新的环境系统若在 `colorspace_fragment`
  之前（线性空间）用 `omFog` 上雾，两条路径就完全一致。
- 水面不写深度：AO / 描边看到的是水下地形（水是半透明的，影响很小）。水若改为 `depthWrite: true`，效果会落在水面上。
