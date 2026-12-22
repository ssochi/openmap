# 天空、大气与水（render-sky）

本文介绍 `src/render/sky.js`（天空穹顶）、`src/render/presets.js`（外观预设 / 昼夜关键帧）、
`src/world/Water.js`（水面）和 `src/render/particles.js`（环境粒子）。它们都只读取
`src/render/scene.js` 里的共享 uniform（`sceneUniforms`）与 GLSL（`SCENE_GLSL`），
所以地面、草、水和天空在雾、云影、光照上永远一致。

## 共享约定（scene.js）

- 环境（Environment）每帧写入 `sceneUniforms`，着色器只读。
- 颜色都是线性 RGB，已乘以强度。
- 世界空间效果一律走 `SCENE_GLSL` 的函数：
  - `omCloudField(xz)`：云密度场（0..1），随 `uCloudOffset` 漂移；
  - `omCloudShadow(worldPos)`：云影（沿太阳方向投影到云高度 `uCloudParams.w`）；
  - `omFog(color, worldPos, camPos)` / `omFogAmount` / `omFogColor(viewDir)`：高度雾。
- `setSceneFromPreset(preset)` 把一个预设写进 `sceneUniforms`。

## 天空：`Sky`

```js
import { Sky } from './render/sky.js';
const sky = new Sky();
scene.add(sky.mesh);
sky.update(camera, dt);   // 每帧：穹顶跟随相机（着色器把它投到远裁剪面）
```

一个 draw call，所有参数来自 `sceneUniforms`，没有自己的状态：

- **渐变**：`uSkyZenith` → `uSkyHorizon`，地平线以下 `uSkyGround`。靠近地平线时颜色
  过渡为 `omFogColor(视线)`——与远处地形被雾染成的颜色完全相同，所以天地交界无缝。
- **太阳 / 月亮**：`uSunDir` 处画风格化日轮 + 光晕 + 淡光环（颜色 `uSunDisc`）。
  夜里主光是月亮（预设的 `sun` 在夜间代表月亮），此时同一位置画成较小、带月海的月轮
  （按 `uStars` 过渡）。另外若 `uMoonDir` 在地平线上，也会画一个月亮（白天为淡白色）。
- **星空**：随 `uStars` 淡入；稳定的球面抖动网格，像素大小自适应（不闪烁），轻微闪烁，
  并有一条银河带（星更密 + 淡淡星云）。云会完全遮挡星星和日月轮。
- **积云**：全部来自一张小的预烘焙噪声图（`skyNoise.js`），每朵云只需几次采样。云团位置取自平滑后的共享云场，
  所以地面上的云影就落在画出来的云下面；每朵云是一层平的暗底加一到两层受光云体，底平顶蓬。
  覆盖率 `uCloudParams.y` > ~0.8 时切换为连续云毯（阴天 / 暴风雨）。
- **地平线云墙**：远处成排的积云立在地平线上，有体积和受光面。
- **卷云**：高处少量柔和的丝状云。
- **夜空**：偏青蓝而非紫色，星星少而清楚。
- **漂移**：云的位移是 `uCloudOffset`（米），由环境在 CPU 上设置，通常为
  `preset.clouds.speed × uTime`。

`SKY_GLSL`（需先包含 `SCENE_GLSL`，并合并 `skyUniforms`）导出：

- `omSky(dir, origin, detail)`：`detail = 1` 与穹顶完全相同，`0` 去掉星星、云墙和卷云；
- `omSkyReflect(dir, origin)`：给水面用的便宜版（渐变、日光、一次云采样），不用导数，可以放在循环里。

手机档（`OM_MOBILE`）少一层云切片、一排云墙和一层星网；没有后期时（`OM_GRADE_FOLD`）穹顶自己调色、抖动，
太阳周围用解析光晕代替泛光。噪声图约 50 ms，在第一次上传时烘焙，想避免首帧卡顿可在加载阶段先调用 `skyNoiseTexture()`。

## 外观预设（presets.js）

每个预设结构完全相同：`hour`（天气预设没有）、`sun`、`ambient`、`shade`、`sky`、`fog`、
`clouds`、`grade`（字段含义见文件头注释）。

昼夜关键帧：

| 名称 | 时刻 | 说明 |
| --- | --- | --- |
| `night` | 0 | 青蓝月夜，星星清楚，地面仍然看得清 |
| `lateNight` | 4 | 月亮西沉 |
| `dawn` | 5.5 | 桃粉色黎明，残星 |
| `morning` | 7.5 | 暖金色晨光 |
| `day` | 12 | 晴朗钴蓝天空 + 白色积云 |
| `afternoon` | 15.5 | 稍暖的午后 |
| `goldenHour` | 17.5 | 金色时刻 |
| `sunset` | 18.5 | 品红-橙色晚霞 |
| `dusk` | 19.5 | 紫色暮光，月亮升起，星星出现 |
| `nightfall` | 21 | 入夜 |

天气：`overcast`（阴天云毯）、`misty`（晨雾）、`storm`（暴风雨前的低压乌云）。

辅助函数：

```js
import { PRESETS, presetAtHour, mixPresets, resolvePreset } from './render/presets.js';
presetAtHour(14.25);                 // 在关键帧之间插值（颜色线性空间、方位角走短弧）
presetAtHour(9, 'overcast', 0.6);    // 叠加 60% 阴天，保留该时刻的太阳位置
mixPresets(PRESETS.day, PRESETS.storm, 0.3);
resolvePreset('sunset' | '18.5' | object);   // 名称、小时数或对象
```

主光在黎明 / 黄昏前后从月亮切换到太阳；这些关键帧把主光放得很低、很弱，插值时不会闪。

## 水（Water.js）

`createWaterMesh / createWaterMaterial / floodFill / waterGeometry / seaGeometry / riverGeometry`
签名不变；`map.colors({}, { shallow, deep, foam })` 照常使用（还可以传 `waveHeight`，默认 0.07 m）。

- 光照来自 `sceneUniforms`（`uAmbientSky`、`uSunColor`、`uSunDir`），云影 `omCloudShadow`，
  大气 `omFog`（不再使用 three.js 的雾）。
- **烘焙**：波纹（法线、泡沫碎边）与离岸距离各烘焙成一张贴图（`waterBake.js`），远处靠 mipmap 自然变平静，不闪烁。
- **反射**：用 `omSkyReflect` 反射天空，并沿反射方向在地形高度图上走几步，岸坡和山崖会在水面投下暗色倒影；
  Schlick 菲涅耳，远处更像镜面。
- **深度**：地形高度纹理给出水深；浅→深颜色渐变，浅水透明，看得到水底；用法线扰动
  采样水深，模拟折射的水底晃动；浅水有卡通焦散线。
- **岸边泡沫**：按烘焙的离岸米数绘制，平缓沙滩和陡岸宽度一致：一圈实线 + 向岸推进的断续波纹线。
- **太阳闪光**：朝太阳方向一条柔和的光路，被打碎成硬边卡通闪点；日落时非常明显。
- **波浪**：湖与海有轻微的顶点起伏，在浅水处衰减为 0，所以岸线不会移动；
  海面网格在岛屿范围内较细、向地平线逐渐变粗。
- **河流**：保留沿流向的平流动画，并有顺流漂移的条纹泡沫（`riverGeometry` 新增
  `aRiver` 属性：顺流距离、横向 -1..1）。

已知限制：岩石等散布物体不在高度纹理里，所以不会在其周围生成泡沫；水面反射天空和地形，
不反射树木和建筑。手机档反射步数更少、没有焦散。

## 环境粒子（particles.js，可选）

默认关闭，纯装饰，每个系统一个 `THREE.Points` draw call，粒子在相机周围的盒子里循环，
无 CPU 逐粒子计算：

```js
import { AmbientParticles } from './render/particles.js';
const ff = new AmbientParticles({ kind: 'fireflies', density: 'medium', terrain: map.terrain });
scene.add(ff.object);
ff.update(camera, dt);   // 每帧
```

- `kind`：`motes`（阳光中的尘埃/花粉，白天）、`fireflies`（萤火虫，只在星星出现时发光、
  闪烁）、`petals`（花瓣，白天）、`leaves`（落叶，全天）。
- `density`：`off | low | medium | high` 或数字倍率；也可直接给 `count`、`box`、`size`、`color`。
- 传入 `terrain` 时粒子悬浮在地面之上的高度带内（萤火虫贴着草地），否则围绕相机高度。

预览（仅本工作树的临时集成）：`?particles=motes,petals`、`?particles=fireflies`。

## 预览与检查

```bash
node tools/shot.mjs out/sky.png "?map=demo&cam=-70,12,150&look=10,30,30&fov=80"
node tools/shot.mjs out/n.png "?map=demo&preset=night&cam=0,25,100&look=-34,30,194&fov=100"
node tools/shot.mjs out/h.png "?map=demo&preset=17.2"          # 任意时刻（小时）
node tools/shot.mjs out/a.png "?map=demo&time=0" out/b.png "?map=demo&time=4"   # 云漂移 / 水动画
```

注意：查看器的 OrbitControls 限制了仰角，看天空时用水平视线 + 大 `fov`（80–100）。
