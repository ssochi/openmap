# 漫游器：在地图里实时走动

`src/explore/` 是一个可以实时操作的地图页面：步行、飞行、环绕查看，调时间、天气、氛围粒子和画质，切换地图。
它最终被打包成**一个独立的 HTML 文件**（three.js 通过 import map 从 jsDelivr 加载，其余代码全部内联），
可以作为 claude.ai 的 artifact 发布，在沙盒 iframe 里运行。

## 开发

```bash
npm run dev
```

然后打开 `http://localhost:5173/explore.html#demo`（`#` 后面是地图 id，见下表）。改代码后刷新即可。

## 打包与校验

```bash
node tools/artifact.mjs --thumbs
```

生成 `out/explore/index.html`：打包 `src/explore/main.js`（three.js 保持外部引用），内联每张地图的缩略图，
写入 import map、启动画面和 `<meta name="claude:search">`。不加 `--thumbs` 时复用 `out/explore/thumbs/` 里已有的缩略图。

```bash
node tools/artifact-check.mjs
```

在 Playwright 里复现 artifact 的运行环境：沙盒 iframe（不同源）、严格的 CSP、只允许从 jsDelivr 加载脚本，
然后加载地图、按键走动、切换模式和地图，任何报错或 CSP 违规都算失败。`--all` 检查全部地图（很慢），`--smoke` 只检查能否加载。

## 地图目录

`src/explore/catalog.js` 列出漫游器里的地图：中文标题、副标题、可选的提示（如“草稿”）和额外机位。
地图自己的 `map.view()` 自动成为第一个机位“默认机位”；第一个机位就是打开页面时的位置。没有 `map.view()` 的地图从目录里的第一个机位开始，末尾再加一个自动生成的“全景”。

| id | 标题 | 大小 |
| --- | --- | --- |
| `bench-vista` | 远眺 | 1.5 km |
| `bench-lake` | 湖景 | 1.5 km |
| `bench-meadow` | 花甸 | 1 km |
| `demo` | 湖谷 | 512 m |
| `bench-night` | 夜晚草坡 | 768 m |
| `bench-forest` | 林间（草稿） | 512 m |
| `hello` | 小岛 | 384 m |

机位写法：`{ name, position: [x, y, z], target: [x, y, z], mode: 'walk' | 'fly' }`。高度写 `null` 表示“贴地”：
步行时取地面 + 1.7 m，飞行时取地面 + 40 m；目标点取地面 + 1.5 m。

## 操作

| 操作 | 电脑 | 手机 / 平板 |
| --- | --- | --- |
| 移动 | WASD / 方向键 | 左下拖动 |
| 环顾 | 按住鼠标拖动（可锁定鼠标） | 右侧拖动 |
| 奔跑 / 加速 | Shift | “跑”按钮 |
| 跳跃（步行）/ 上升（飞行） | 空格（飞行时也可用 E） | “跳” / “升”按钮 |
| 下降（飞行） | Q 或 C | “降”按钮 |
| 飞行速度 | 鼠标滚轮 | — |
| 切换模式 | 1 步行 · 2 飞行 · 3 环绕 | 设置面板 |
| 时间 | T 开始 / 暂停流动，[ 和 ] 调 ±半小时 | 设置面板 |
| 隐藏界面 | H | — |
| 全屏 | F | 设置面板 |

## 运行时的细节

- **切换地图**：设置 `location.hash` 后整页重新加载（同时把地图 id 写进 `window.name` 作为备用，防止宿主不保留 hash）。
- **画质**：自动 / 低 / 中 / 高 / 极高。自动模式从“中”开始（手机从“低”开始），每隔几秒测一次帧时间：低于 30 帧就降一级，高于 50 帧且从没降过就升一级（最多到“高”）。
  “低”关闭后处理并缩短阴影距离；在“低”画质下加载的地图草叶更少（草地只在加载时生成）。用户的选择会尽量记住（沙盒里可能存不住）。
- **时间与美术定向**：很多地图用 `environment({ look })` 给某个时刻定了雾色和天空色。拖动时间时，这些颜色在离地图原定时刻
  1.5 小时以外开始淡出、4 小时以外完全回到按时间计算的预设（`env.setLookColorWeight()`）；开启天气时也会淡出。
  雾的浓度等数值始终生效。
- **测试钩子**：`window.__explore`（`ready`、`start()`、`mapId`、`camera`、`controls`、`map`、`env`、`timings` 等），供 `tools/artifact-check.mjs` 使用。
  测试可以在页面加载前设置 `window.__OPENMAP_QUALITY = 'low'` 强制画质（沙盒里 localStorage 不可用）。
