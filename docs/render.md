# 渲染：光照模型、材质与阴影

所有受光表面（实例化素材、地形、草叶、被"收编"的普通 `MeshToonMaterial`）共用**同一套风格化光照**，
全部在 `src/render/lighting.js` 的 `applyLighting()` 里完成。场景级状态只来自 `src/render/scene.js` 的
`sceneUniforms` / `SCENE_GLSL`（雾 `omFog`、云影 `omCloudShadow`、太阳方向与颜色……），由 `Environment` 每帧写入。

| 文件 | 内容 |
| --- | --- |
| `src/render/lighting.js` | 光照补丁（唯一入口 `applyLighting`）、每材质参数 `LIT_DEFAULTS` |
| `src/render/materials.js` | 材质描述符 → 缓存的 three 材质（`makeMaterial`）、`fadedMaterial`、`adoptMaterials` |
| `src/render/shadows.js` | 三级联太阳阴影 `CascadedSunShadow`（手机两级）、`createSun`、`configureRenderer(renderer)` |
| `src/render/casters.js` | 只投影用的几何与材质：合并后的位置 / 风 / 镂空 uv + 一个只写深度的程序 |
| `src/render/timeofday.js` | 纯 JS：预设插值、太阳轨迹、月亮、天气混合（有单元测试） |
| `src/render/environment.js` | `Environment`：时间 / 预设 / 天气 / 点光源 / 天空，写 `sceneUniforms` |
| `src/render/presets.js` | 外观预设（关键帧，带 `hour` 的参与昼夜循环） |

## 光照模型

每个片元：

- **环境光**：半球光，按世界法线在 `uAmbientGround` 与 `uAmbientSky` 之间插值。
- **主光**（白天是太阳、夜里是月亮）：分段（band）漫反射，交界线带轻微噪声抖动；乘以级联阴影和漂移的**云影**。
- **彩色阴影**：主光照不到的地方，环境光向 `uShadowTint` 的色相偏移（亮度不变），而不是单纯变暗。
- **边缘光**：菲涅尔边缘光 `uRimColor`，朝太阳一侧更强、在阴影里减弱，并带物体固有色。
- **人物补光**（只在 `om-actor` 程序里，`FIGURE_LIGHT`）：阴影里加一点从受光地面反弹的暖光，皮肤最多（帽檐下的脸、脖子不再发灰）；
  夜里主光和环境光都很弱时，从镜头一侧补一层柔光，让人物轮廓和表情仍然可读；皮肤补得更多、更暖，月光下不会发灰。
- **高光**（可选）：一块硬边卡通高光。
- **透光**：树叶 / 花瓣 / 草叶在逆光时透亮（看向太阳时最明显）。
- **点光源**：three 的 `PointLight`（篝火、灯笼），阶梯状卡通衰减；透光材质会被"包裹"照亮。
- **大气**：`omFog`（指数高度雾 + 太阳方向的暖色散射），在感知空间（gamma 2）混合，近处 `uFogStart`（30 m）内无雾。
  不再需要 `scene.fog`；水面、天空、粒子都读同一套 `omFog`。（`legacyFog: true` 可为没有接入的原生 three 材质保留一个近似的 `scene.fog`。）

每个材质的参数都是 uniform，不是 define：shader 程序只按（基础 shader、风、foliage、three 自身特性）区分，数量很少。

## 材质描述符

材质是 `PolyMesh.materials` 里的纯对象，`makeMaterial(desc, features)` 转成缓存的材质。所有字段都可省略：

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `color` | `'#ffffff'` | 基色，与顶点色相乘（一般保持白色，用顶点色上色） |
| `wind` | `1` | 风动倍率（网格需要 wind 权重）；阴影深度材质会同步风动 |
| `side` | 单面 | `'double'` 双面 |
| `foliage` | `false` | 背面不翻转法线（配合 spherizeNormals）；默认软光、透光 |
| `alpha` | — | `'leaf' \| 'spray' \| 'fern' \| 'petal' \| 'blade'` 程序化镂空贴图（`leaf` 散叶、`spray` 针叶枝），`alphaTest` 默认 0.5（阴影同样镂空）。与 `foliage` 同用时，几乎侧对镜头的面片会溶解（夹角小于约 10°），不会露出细刺 |
| `opacity` | `1` | 小于 1 时半透明 |
| `soft` | foliage / alpha 为 `true` | 柔和交界线（`softness` 0.22、`mid` 0.62） |
| `bands` | `2` | 主光分段：`0` 平滑、`1` 明暗两段、`2` 两段 + 高光段、`3+` 更多 |
| `softness` | `0.04`（软：`0.22`） | 分段边缘半宽（N·L 单位） |
| `mid` | `0.72`（软：`0.62`） | 最暗受光段的亮度 |
| `noise` | `0.06`（叶：`0.14`） | 交界线抖动 |
| `rim` | `1`（叶：`0.8`） | 边缘光倍率，`0` 关闭 |
| `specular` / `gloss` | `0` / `24` | 卡通高光强度 / 指数（越大越小），适合浆果、湿石头、金属 |
| `translucency` | `0`（叶 / 镂空：`0.6`） | 逆光透光 |
| `shadowTint` | `0.25` | 阴影向场景阴影色偏移的程度 0..1；也可写颜色字符串作为本材质的阴影色 |
| `detail` | 按类别 | `'none' \| 'painterly' \| 'rock' \| 'bark' \| 'wood' \| 'fabric' \| 'leafy'`：片元里的程序化固有色变化（物体空间，随实例变化）；`rock`、`bark`、`leafy` 在电脑档近处（约 34 m 内）还会弯曲法线，形成凹凸，手机档只有固有色。`bark` 的沟壑沿物体的 Y 轴，躺倒的原木请用 `painterly`。默认：`rock.*` → rock，树干 → bark，其余 → painterly |
| `detailStrength` | `1` | 细节强度 |
| `emissive` / `emissiveIntensity` | — / `1` | 自发光 |
| `pulse` | `0` | 自发光呼吸：数字（幅度 0..1）或 `{ amount, speed }`（弧度/秒），每个实例相位不同 |
| `fade` | `true` | 接近可见距离时用屏幕门（screen-door）溶解，避免突然消失（由 `Scatter` 按素材可见距离启用）；`false` 关闭，数字 = 溶解带宽度（米） |
| `unlit` | `false` | 不受光的纯色（仍然有雾） |
| `castShadow` | `true` | 是否投射阴影 |

## 阴影

three r187 原生 `SunLight` 的级联阴影（一张图集、每级单独裁剪），我们把它扩成**三级**：

| 级联 | 范围（默认 600 m） | 用途 |
| --- | --- | --- |
| 0 | 0 – 14 m（`NEAR_END`） | 主角、脸、门窗、脚边的接触阴影；视角 50° 时每纹素约 1.4 cm |
| 1 | 14 – ~105 m | 周围的房子、树和石头 |
| 2 | ~105 – 600 m | 远处树木与山体，末端 22 % 渐隐 |

- 每级用视锥切片的**最小**外接球（旋转不变）并对齐到整数纹素，移动相机时阴影不"游动"。
- **边缘**：帐篷形滤波，由硬件 2×2 比较按精确权重拼成（`olShadowTent6` / `olShadowTent4`），边缘在纹素之间连续移动，
  没有台阶、毛边和噪点；最后略微收紧成卡通的软边。每级的比较次数：桌面近级 9、中级和远级 4；手机近级 4、远级 1。
- **偏移**：查询点沿**三角形真实平面**的法线（`olFacet`，由屏幕导数得到）离开表面，距离 = 滤波半宽 × (|nx| + |ny|)，
  nx、ny 是法线在阴影图两个轴上的分量（半宽见 `uOmShadowBias.x / .y`，单位纹素）。这正好是滤波方块在平面后面够到的深度：
  任何角度的光都不会让三角形遮住自己（阳台底面的网纹、墙上的锯齿由此消失），屋檐、窗台、脚底也不漏光。
  背光处另外朝光源移动（`uOmShadowBias.z`，米），以着色法线和三角形法线中较背光的一个为准，圆润的身体不会露出自己的面片。
  树叶和草没有可用的平面（着色法线代表整个树冠），继续用固定偏移和 4 次比较。
- **背光面不查阴影图**（着色 N·L 小于 -0.25 渐变，-0.5 起直接返回阴影）：否则背阴的墙会透出墙后景物的淡影和一圈亮点；手机上整面背阴墙省下全部比较。
- 光线很平时（N·L < 0.5）不再收紧边缘：阴影图的台阶会沿墙拉长，收紧后像梳齿。
- 相机或光源不动时只每 4 帧刷新一次（风动），静帧只渲染一次阴影 —— 软件渲染下阴影 pass 是主要开销。
- 相机很高（俯视图）时，阴影距离自动延长到能覆盖地面。
- `map.environment({ shadowRange })`：旧参数，阴影距离 = `shadowRange × 4.3`（140 → 600 m）；也可直接给 `shadowFar`。
- 渲染器设置：`configureRenderer(renderer)`（PCF 阴影）。

### 桌面：三级轮流重画

三级都会**保留**几帧，由 `schedule()`（`Environment` 每次阴影 pass 前调用）决定这一帧画哪几级，没有要画的就跳过整个 pass：

- 近级每 2 帧（近处有人物在动时每帧，见下）、中级每 4 帧重画一次（`NEAR_REFIT.every`；相机不动时每次 / 每 2 次阴影 pass），风吹的影子因此仍在动。
  每级拟合时在视锥切片外留 5.5 % 的余量；切片（含滤波宽度）一旦要离开余量，当帧就重画，所以急转身、跳转、变焦都不会露出空白。
  太阳转过 0.004 弧度、投影改变、高空相机的分级深度变化超过 4 % 时也立即重画。
- 远级和手机一样是脚下整圈地面的盒子，走约 30 m 才重画一次，并等到没有近级要画的帧；纹素约 0.6 m，与原来贴视锥拟合时接近。
- 走动时平均每帧 0.75 级。bench-vista 沿路走 900 帧，阴影三角形平均从 134 万降到 24 万（最大一帧从 171 万降到 88 万）；
  bench-forest 67 万 → 19 万，demo 14 万 → 2 万。
- 会动的投影物体（动物、人物）在镜头 14 m 以内一动，就通过 `nearShadow.stale` 要求下一次阴影 pass 重画近级，
  否则身体会被自己上一帧的影子压出暗斑；更远的影子最多比本体晚 3 帧（中级）；远级里只在重画时更新，不要指望它跟踪移动的东西。
  加进场景的新物体要立刻有影子时调用 `sun.shadow.refreshFar()`（重画全部保留的级）。

### 手机（`mobile` 着色器档）

两级、各 1536 纹素。近级 0 – 28 m（`MOBILE_SHADOWS.near`，每纹素约 2.8 cm），每次都重画；远级画一次后**保留**，只在需要时重画：

- 远级的盒子装下"相机脚下、阴影距离以内的整圈地面"再加漂移余量，所以原地转身从不重画。相机很高时用地面高度定中心；
  低头看时范围缩小到视锥真正落在地面上的那一圈。
- 盒子大小按 1.25 倍分档：不够时立即放大，连续 90 次阴影 pass 都嫌大才缩小。飞行时阴影距离最多是设定值的 1.5 倍
  （`MOBILE_SHADOWS.highFar`），除非最近的可见地面更远。
- 重画条件（`FAR_REFIT`）：相机水平移动超过范围的 6 %（约 13 m，沿移动方向预留提前量，跑步时约每 20 m 一次）、脚下地面高度变化 12 %、
  太阳转过 0.016 弧度（时间流动时约每 7–10 帧一次）、阴影距离设置改变、或调用 `refreshFar()`。
  太阳停下 3 次阴影 pass 之后，只要还差 0.001 弧度以上就补画一次，低太阳下的长影子不会停在旧位置。
- `tests/render-shadows.test.js` 沿转身、跑步、起飞、飞行、点头、时间流动的路径统计重画次数，并检查可见地面始终在盒子里。

### 投影物体

散布的素材用单独的投影批次（`src/world/scatterBatches.js`），每个级联一份列表，细节等级见 `CASTER_RULES`：

| | 近（0） | 中（1） | 远（最后一级） |
| --- | --- | --- | --- |
| 桌面 | ≥ 1.5 纹素；等级 0，树在画面上换等级时跟着换到 1 / 2 / 3；其它素材换到 1 | ≥ 0.6 m 且 ≥ 3 纹素；树同上，从等级 1 起；其它素材等级 1 → 2 | ≥ 2.2 m 且 ≥ 3 纹素，等级 2；树从 230 m 起等级 3 |
| 手机 | ≥ 0.7 m，等级 1；树在画面上换到等级 1 / 2 的距离（63 / 176 m × 细节系数）换成等级 2 / 3 | — | ≥ 2.2 m 且 ≥ 3 纹素，等级 2；树从 65 m 起等级 3 |

- 没有细节等级的素材（树桩、篝火、石堆、倒木……）在每一级、任何距离都用画面上看到的那个种子投影。
- 桌面的盒子被高空相机拉大时，树直接用更轻的等级（`CASTER_RULES` 里 `steps` 的第三个数：纹素大小）。
- 贴着视锥拟合的级联里的其它素材也跟随画面上的种子，并且只在模型自己换等级的那一刻（同一次剔除、同一个相机位置）换影子，走动时影子不会单独跳变。
- 贴着视锥切片拟合的级联只收集"可能把影子投进这块切片"的物体（切片在光线方向上的轮廓，`CasterVolume`），比级联的盒子小得多；
  保留的远级服务所有朝向，仍用整个盒子。
- **聚落**（房子、街具，`src/world/settleLayer.js`）：桌面上近处的东西用画面上看到的等级 0 投影（近级按画面的换级距离，中级到 40 m），
  其余用等级 1 / 2。用更简单的模型投影，两个模型的差会变成物体自己身上的暗斑，窗台、空调、雨棚的花边也没有影子。手机仍用等级 1 / 2。
  聚落**双面**投影，图里存的是太阳先看到的那一面：只存背面时，墙脚和柱脚会留一条亮线，线脚上会有一排亮点。树、石头仍只用背面。
- **动物和人物**（`src/world/wildlifeRender.js`）：每只按画面上的等级投影（桌面近级从等级 0、中级从等级 1 起；手机的人物从等级 1 起，
  手机的野生动物固定用等级 2）。
- 代价（云角镇街上，桌面）：阴影和画面合计的三角形平均每帧多约 5 %（111 万 → 117 万），最大一帧多 5 % – 16 %；
  没有新的 pass、贴图或着色器程序，阴影图尺寸不变。
- 预算：bench-forest 手机档两级都重画的一帧 ≤ 25 万三角形、≤ 100 次绘制（`tests/scatter-batch.test.js` 检查）。
- 投影网格的 `material` 与 `customDepthMaterial` 是同一个原始深度程序，`renderer.compileAsync()` 不会为它们编译颜色着色器，
  预编译的就是阴影 pass 实际使用的程序。

## 环境 API

```js
map.environment({
  preset: 'day',          // 关键帧：night | lateNight | dawn | morning | day | afternoon | goldenHour | sunset | dusk | nightfall；天气：overcast | misty | storm
  time: 9.5,              // 小时 0..24：在带 hour 的预设之间平滑插值，太阳沿弧线运行，夜里月亮为主光
  weather: 'overcast',    // 无 hour 的预设作为天气叠加（只在白天改变颜色，云量总是生效）
  elevation, azimuth,     // 固定主光方向（度；仅在没有 time 时）
  sun: { elevation, azimuth },  // `time` 这一刻的主光方向（等同 look.sun）。时钟走动时光照常移动，与时钟方向的偏差逐渐淡出：太阳 6 小时，月亮 12 小时
  lookTime,               // look / sun 是为哪个钟点调的（默认就是 time）
  fogNear, fogFar,        // 旧参数：换算成雾密度倍率（30..849 m ≈ 预设密度）
  fogDensity,             // 直接指定雾密度（/m）
  cloudCover,             // 覆盖预设的云量
  look: { fog: { color: '#cfe8f2', density: 0.004 }, sky: { zenith: '#2b7fe0' } },  // 局部覆盖预设里的任何字段（美术定向）
  shadowRange, shadowFar, shadowMapSize,
  lights: [{ position: [x, y, z], color: '#ffa040', intensity: 6, distance: 12, flicker: 0.15 }],
  particles: 'motes',     // 环境粒子：motes | fireflies | petals | leaves，可用逗号 / 数组给多个，或 [{ kind, density }]
});
```

运行时（`world.env`）：

```js
env.setTime(18.5, { duration: 3 });   // 可选过渡秒数
env.openAt(18.5);                     // 同上，并像浏览页那样让美术定向的颜色在离开原定钟点（1.5–4 小时）或换天气后淡出；查看器的 ?tod= 用它
env.setPreset('sunset');              // 有 hour 的预设：设为基础外观（若启用了 time 则跳到该时刻）
env.setPreset('overcast');            // 天气预设：叠加
env.setWeather('overcast', 0.5);
env.timeScale = 0.1;                  // 每秒推进的游戏小时
const fire = env.addLight({ position: [x, y + 1, z], color: '#ff9a3c', intensity: 8, distance: 12, flicker: 0.15 });
env.removeLight(fire);
const flies = env.addParticles({ kind: 'fireflies', density: 'high' });   // env.removeParticles(flies)
post.setGrade(env.grade);             // 当前外观的调色参数（查看器每帧自动同步）
```

云影随预设的 `clouds.speed`（m/s）漂移（写入 `uCloudOffset`）。云影由单朵云的小块阴影（`omCloudPatches`：同一张云场，5 倍频率、
边缘清楚）组成，在大片云团下更密，所以从山坡上望出去总有明有暗；强度是预设的 `clouds.shadow`（白天约 0.6），云量 `cover` 越低块越少。

## 流动的空气、水面与声音

```js
map.atmosphere();                                    // 不带参数：按地形、水体、树木和钟点自己决定
map.atmosphere({ mist: 1.5, streaks: 0.5, leaves: 0 });   // 每一项都是倍率，0 = 关闭；多次调用会合并
map.sound({ volume: 0.7 });                          // 全部合成的环境声，用户第一次操作（world.start()）之后才响
```

`map.atmosphere()`（`src/world/Atmosphere.js`）只有两个着色器程序、三次绘制（暴风雨时加雨四次），全部运动都在顶点着色器里：

| 选项 | 画面 | 什么时候、在哪里 |
| --- | --- | --- |
| `streaks` | 细长的风线，隔一会儿掠过草面，随阵风弯曲 | 始终（夜里很淡），随 `uWindStrength` 增多 |
| `seeds` / `pollen` | 带伞毛的种子 / 逆光发亮的花粉 | 白天，相机周围 |
| `leaves` | 翻滚下落的叶子，颜色取自附近树冠（`params.leaves`） | 阔叶树下和下风处；针叶树几乎没有 |
| `fireflies` | 成群、各自明灭的萤火虫 | 夜里 |
| `mist` | 水面和洼地上的薄雾 | 清晨、黄昏最浓，夜里少量，`misty` 天气全天 |
| `spray` | 瀑布脚下的水花、水珠、泡沫和水汽 | 自动从河流落差找到（`findFalls`）；别的瀑布用 `falls: [{ x, z, y, width, drop, dx, dz }]` |
| `foam` | 露出水面的石头周围的泡沫圈和下游的尾迹 | 任何水体里的 `rock.*` |
| `rings` / `sparkles` | 湖面的涟漪 / 朝太阳方向的星形闪光 | 离岸不远处；下雨时涟漪又密又小 |
| `rain` | 斜落的雨丝 | 只在 `storm` 天气 |

地图已有同类环境粒子（`particles: 'motes' | 'leaves' | 'fireflies'`）时，对应的一项自动关闭。固定在世界里的卡片（雾、水花、涟漪……）
在相机移动 9 m 后只把最近的一批拷进缓冲区。

`map.sound()`（`src/world/Soundscape.js`）用 WebAudio 现场合成，没有音频文件、`fetch` 或 AudioWorklet：
风（随阵风、风力和高度）、树叶、流水、湖岸与海浪、瀑布、白天的鸟鸣（七种原创句式，从玩家周围的树上传来）、夜里的蟋蟀和猫头鹰、
雨声、营火噼啪声。选项 `wind / leaves / water / birds / insects / rain / fire / steps` 是倍率。没有音频或被浏览器拦截时保持安静，从不抛错；
页面隐藏或音量为 0 时上下文休眠。

```js
const sound = world.layers.find((l) => l.name === 'sound');
sound.setVolume(0.4);
sound.footstep('grass', speed);   // grass | dirt | sand | stone | gravel | snow | wood | water，每一步调用一次
```

`node tools/sound-check.mjs [场景,...] [--seconds 10] [--wav out/sound]` 在无头浏览器里用 `OfflineAudioContext` 渲染各种典型地点，
检查响度（-40 到 -18 dBFS）、峰值、频谱和爆音。

## 细节等级（桌面）

- 素材：等级从"距离 = `at` × 尺寸"开始（`scatterBatches.js` 的 `LEVELS_AT`，夹在 `min..max` 米之间）。10 m 高的树：
  70 m 起 0.5（叶片留六成并略微放大，木头减面），160 m 起 1（树冠代理 + 部分叶片），280 m 起 2（轮廓），400 m 起 2.5（4 个团块或 5 层锥，带树干，
  ≤ 112 三角形），850 m 起 3（≤ 40 三角形）。0.5 和 2.5 只有桌面使用；手机仍是 60 / 168 / 390 m 换 1 / 2 / 3。
  `node tools/lod-check.mjs` 会一起检查。等级 2 起每种素材只用一个种子的模型。
- 地形：全分辨率范围从 384 格降到 240 格；平坦的块（换成 224 个三角形后，误差在屏幕上不到 1080p 的一个像素，`PLAIN_ERROR`）
  用"平块"网格画，边界顶点全部保留，与邻块没有裂缝；水边会露出或淹没地面的块不用。相机 pass 因此是两次绘制，阴影 pass 仍是一次。

## 地形与草

- 地形保留自己的程序化调色（草地、泥土、沙、岩石层理、雪线），走同一套光照：云影、阴影色、雾、画笔感的草地纹理（`omLawnColor`）。
- 草叶：透光、随阵风滚动的高光（`sheen`）、云影；远处草叶的颜色和法线逐渐变成地形自己的颜色 / 法线（`omLawnColor` + 根部地形法线），
  草与地面之间没有可见边界。`map.grass({ translucency: 0.55, sheen: 1 })`。
- 草叶的颜色和光照在顶点阶段算好，片元里只查一次阴影。`GRASS_SHADE_VERT`（Grass.js）照着 `lighting.js` 的光照写，改光照时两处一起改。
- 手机档自动改用 `MOBILE_GRASS`（更少、更宽、更近的草叶，视野内最多约 6 万片）；地图自己写的值优先，但密度最多 12。

## 调试

查看器参数：`?preset=<名字>`、`?tod=<小时>`（时间）、`?weather=overcast|misty|storm`、`?particles=fireflies,motes`、
`?time=<秒>`（风 / 云的相位）。天空、水面、粒子见 [render-sky.md](render-sky.md)，后处理见 [render-post.md](render-post.md)。

昼夜循环有两套函数：`timeofday.js` 的 `lookAtTime(h)`（`Environment` 用它：太阳沿弧线运行，日月交替时主光先淡出再淡入）
和 `presets.js` 的 `presetAtHour(h)`（关键帧的直接插值，适合只想要一组颜色的场合）。
