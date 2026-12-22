# 《道士下山》接口约定

设计见 [design.md](design.md)，地点与坐标见 `src/game/data/places.js`（只有一份，任何模块都从那里取）。
代码在 `src/game/`，地图脚本 `maps/yunjiao.js`，开发页 `game.html`。`node tools/game-shot.mjs --help` 式用法见该文件头部注释。

规矩：逐帧推进只用 `update(dt)` 和 `game.wait()`，不用 `setTimeout`、`Date.now()`；随机只用 `rng(seed)`；没有 fetch、没有外部文件、没有第三方库；页面跑在严格 CSP 的沙箱 iframe 里（`localStorage` 会抛错）。屏幕文字一律简体中文，遵守 design.md 第 3 节的用词。数据与规则写成不碰 three.js 和 DOM 的纯模块，用 `tests/game-*.test.js` 测。

## game 对象（main.js）

`game.isTouch, mobile, mode, time, hour, engine, scene, camera, map, world, env, actors, ground, ui, figure, audio, input, player, ride, rig, companion, wild, wind, beam, stage, story, store`；`on(type, fn)`, `emit(type, data)`, `wait(秒)`, `setMode(mode)`, `setHour(时, 秒)`。
每帧顺序：input → player → ride（骑着时由它移动主角）→ wild → companion → stage → story → rig（写相机）→ ui → audio。
mode：`field` 时玩家能走、野怪会来；`talk | battle | menu | cut` 时玩家停住、野怪不接触。谁改了 mode 谁负责改回。
`menu` 时世界完全停住：不推进也不画，`game.time`、`game.wait()` 都不走，只更新 input、ui、audio（`engine.onStill`）；菜单里要等一会儿，用界面自己的 `update(dt)`。

## 角色 Actors（actors.js，已完成，只有整合者能改）

`game.actors.add(kind, { x, y, z, yaw, scale }) -> Actor`，`remove(actor)`，`prepare(kind)`。
Actor：`x y z yaw heading speed scale visible fade flash mood look{yaw,pitch} seed`，`play(anim, { duration, then, speed, restart }) -> Promise`，`faceTo(x, z)`。y 由持有者每帧设为 `game.ground.heightAt(x, z)`。模型朝 +Z；yaw 0 朝 +Z（南），正方向转向 +X（东）。
层上还有：`ground`（桥面的法线）、`dark` 0..1 与 `lamp(x, z)`（夜里提亮、灯下染黄，由 story 写）、`soft(x, z, 高)`（树叶，由 stage 写）。白天逆光或在荫里的人由 `fill()` 补一层暖光，脸不发灰。
定义：`defineActor({ id, size, height, radius, far, stride, lean, capacity, model(level 0..2) -> { mesh, rig }, pose(out, a) })`；pose 每帧先得到全 0 的 16 个通道，读 `a.anim, a.animTime, a.speed, a.phase, a.time, a.seed, a.look, a.mood, a.duration`，写通道与 `BODY.lift/pitch/roll/squash`。骨架与建模件：`src/assets/animals-kit.js`。最多 20 根骨头。顶点色，合并成一个网格；材质统一。
三角面：主角 L0 ≤ 3500，其余人 ≤ 2600，妖怪 ≤ 2200；L1 约 40%，L2 约 12%。

- 人的 anim：`idle`（speed>0 时自动走、跑）`talk wave point phone think draw`（右手持笔画符）`stamp`（落印）`call`（扬手叫妖怪上）`cheer sad sit stretch`（压腿）`write`（伏案写字）`bow`。mood：`calm happy angry sad closed`。
- 妖怪的 anim：`idle`（speed>0 时按自己的方式移动）`alert`（发现）`paw`（刨地预警）`attack`（近身一击，前冲由 stage 移动）`cast`（原地放招）`guard hurt down`（累了坐下）`happy sleep eat shy bite`（咬走半张符）。mood：`calm happy angry hurt closed`。
- kind 列表：`hero-mang hero-dong` 与 design.md 第 4、5 节的 id，另有 `folk1`…`folk6`。
- 车（`models/vehicles.js`）：kind `bike moto ride-helmet ride-slip`。车每帧读 `a.roll steer lean pitch susp pedal bump fold`（`fold` 0 是一张符，1 或不写是打开的车）；座位、车把、踏板的位置在 `VEHICLES`。先写车的状态，再 `mount(车, 主角)`，主角播 `ride-bike` 或 `ride-moto`（读 `actor.ride`：`speed brake bump`，其余由 `mount` 填）；`seatGuest(车, 妖怪)` 把它放进车筐或边斗，播 `ride`，坐不下时返回 false（`VEHICLES[kind].guests`）。`ride-helmet` 要在主角之后加入，设 `a.on = 主角`。

## 数据与规则（纯模块）

`data/yao.js`：`YAO = { id: { id, name, element: 'mu|huo|tu|jin|shui', hp, atk, def, agi, catch, moves: [[level, moveId], …], temper: 'shy|curious|fierce', evolve: { level, flag, to } | null, book: [三句图鉴], source: 典籍出处 } }`；`data/moves.js`：`MOVES = { id: { id, name, element, kind: 'hit|small|big|change', qi, power, status, text } }`；`data/talismans.js`：`TALISMANS = { hu, lei, ding, chun, yin }`（护身、雷、定身、回春、引气）`{ id, name, qi, limit, text }`；`data/elements.js`：`ELEMENTS`（名、颜色、形状字）、`effect(招, 目标) -> 1.5|1|0.7`、`feeds(a, b)`。

`battle/rules.js`：
```js
startBattle({ kind: 'wild'|'duel', me: { team: Yao[], talismans: id[], paper }, foe: { name, team: Yao[], talismans: id[], ai }, opening: 'normal'|'ambush'|'chased', seed, sure }) -> state
// state: { kind, turn, over: null|'win'|'lost'|'caught'|'fled', me: side, foe: side, needReplace: bool, intent }
// side:  { team, active, qi, link: element|null, talismans: [{ id, left, ready }], paper }     state.intent: { element, weight: 'light|heavy|change', talisman }
legal(state) -> { moves: [{ id, qi, ok, why, damage: [min, max], effect: 1.5|1|0.7, link: bool }], talismans: [{ id, ok, why }], switches: [index], catch: { ok, why, chance }, flee: { ok, why, cost } }
act(state, choice) -> Event[]    // 改写 state
// choice: { talisman?: id, element?: 引气的五行, action: { type: 'move', id } | { type: 'switch', index } | { type: 'catch', grade: 'ok'|'good'|'perfect' } | { type: 'flee' } | { type: 'replace', index } }
```
Yao（可存档的普通对象）：`{ uid, id, name, level, xp, hp, maxHp, moves: id[], status: { kind, turns }|null }`，由 `createYao(id, level, { rng, uid })`、`heal(yao)` 产生。
Event：`{ type, side: 'me'|'foe', … }`，type：`turn, talisman{id}, move{id, kind, element}, damage{amount, effect, link, hp, maxHp}, heal{amount, hp}, status{kind}, statusEnd, tick{amount, hp}, stunned, guard, link{element}, qi{me, foe}, switch{index}, faint, next{index}, catchTry{chance, grade, ok}, caught{yao}, flee{ok}, over{outcome}, text{text}`。伤害类事件的 side 是**挨打的一方**。另有 `habit{kind, side, text}`（脾气发作）；`damage` 可带 `soft` / `hard`（被脾气减轻或加重时，脾气的名字）。
`threat(state, { talisman, index }) -> 这一回合约挨多少`，`habit(state, side) -> { kind, on, … }`，`legal().threat`。剧情旗标 `lost_<npc>`：连输几次，第三次起对手放轻。

`team.js`：`gainXp(team, foes, { fought: index[], kind, flags }) -> [{ uid, gained, from, to, learned: moveId[] }]`，`need(level)`，`canEvolve(yao, flags)`，`evolve(yao)`，`restore(team)`，`addToTeam(state, yao) -> 'team'|'home'`（随行上限 6）。

## 战斗演出 `battle/stage.js`

`await game.stage.fight(spec) -> { outcome: 'win'|'lost'|'caught'|'fled', caught, report }`
spec：`{ kind, foe: { name, npc?: Actor, team, talismans, lines?: { start, win, lose } }, actor?: 野怪的 Actor, opening, place?: { x, z, axis: [x, z], radius }, canFlee, canCatch, sure, choose: 0|3（切磋选三只）, tutorial?: 'fight'|'pact', music }`。
它负责：选平地（不改地形）、双方滑入站位、镜头（`game.rig.shot`，被地形、房屋、树挡住就换备选机位）、让围着的野怪退开、逐事件演出（动作、数字、粒子、文字并行，单回合 ≤ 2.5 秒，2× 速）、收妖演出、发经验、学招、写回 `game.state.party`、把活着的野怪放走或移除、把镜头还回去。不处理剧情。
机位（`place.js`）：依次试各个方向，绕开地形、房屋、树叶（`pickView`），主角和围观的人不得站在镜头与双方之间（`inTheWay`）；实在绕不开的围观者这一镜先不画，换镜或收场时回来。宽屏上符纸在右、妖怪在左。

## 野外 `field/`

- `ground.js` `createGround(map)`：在 `groundOf` 上加 `COLLIDERS` 方盒与 `DECKS` 桥面：`heightAt, waterAt, inBounds, props.resolve, normalAt, sight(ax, ay, az, bx, by, bz) -> 0..1`（镜头扫掠：第一个遮挡物处的比例；第七个参数 `false`：不算细柱子）；`rails`（跨不过去的细长物：栏杆、篱笆、晾衣绳，`[ax, az, bx, bz]`）。
- `route.js` `Route`：纸鹤带路用的寻路，`next(x, z, ahead)`；`story/guide.js` 让纸鹤飞在前面。`puffs.js`：脚下的尘与草屑。
- `player.js`：`x y z yaw actor control`，`teleport(x, z, yaw)`，`walkTo(x, z, { run }) -> Promise`，`face(x, z)`，`setHero('mang'|'dong')`。走 4.5、跑 7 m/s；能跳；不能游泳，深水边停住；自动沿 `stepWalk`（explore/physics.js，可传参数表）。
- `camera.js` `CameraRig`：第三人称跟随，拖动环视，被挡则拉近；`shot({ from: [x,y,z], at: [x,y,z], fov, seconds }) -> Promise`，`track(fn)`（每帧返回 `{ from, at }`），`release(seconds, { yaw })`（那个方向贴着墙、树干或树叶时，转到最近的空处），`shake(k)`。宽画面上，对话时 `shot` 自动把主体抬高，让开下面的字（`words: false` 关掉）。
- `input.js`：`move{x,y} look{x,y} run enabled`，`setPrompt(文字|null)`，`pressed('act'|'jump'|'menu'|'speed'|'ride'|'swap')`，`setRide('bike'|'moto'|null, 另一辆|null, 骑着吗)`（车的按钮、换车的小圆、键位提示；骑着又没别的事时动作钮变成铃，还是 `act`），`newRide()`（刚得到，按钮闪）；键盘 WASD/方向键/Shift/空格/E/R/T/Esc，鼠标拖动或锁定，手机左半屏摇杆（推到底是跑）、右半屏拖视角、右下情境按钮与跳。不挡住界面按钮。
- `companion.js`：领头的妖怪跟在脚边；`refresh()` 在队伍变化后调用；`visible`。
- `wild.js` `Wild`：按 `REGIONS` 布置野怪，保底数量，近处才模拟；性情见 research/mechanics.md 6.10【核对】后的参数。`enabled`，`list`（`{ species, level, actor, state, region, home }`），`spawn({ species, level, x, z, still })`，`remove(w, { seconds })`（之后在别处补）`release(w)`（战后放走，10 秒不理人），`calm(regionId)`（该区更温和）。碰到时调用 `wild.onContact(w, opening)`（由 story 设置）。头顶标记用 `ui.anchor`。

## 骑车 `field/ride.js`

`game.ride`（`Ride`，无 three.js、无 DOM）：`kind`（`null|'bike'|'moto'`）`speed yaw x y z`，`owned(kind)`，`choice`（按一下会骑哪辆：上次骑的，否则最新得到的），`mount(kind)`，`dismount(reason)`，`toggle()`，`swap()`，`ring()`（铃或喇叭），`update(dt)`，`calm`（系统设了“减少动态效果”）。手感参数全在 `RIDE`。发 `ride` 事件 `{ kind }`。
- 拥有：`state.flags.bike`、`state.flags.moto`；上次的选择：`state.flags.ride`。给车用 `story.award(kind)`。旧存档过了给车的那一步，由 `save.js` 的 `mend()` 补上。
- 骑着时 `player.update` 不动，`ride` 写 `player.state`、主角 Actor、车 Actor 和 `companion.carry()`；`player.speed`、`player.running` 照常可读。`player.teleport`、`walkTo`、mode 离开 `field`（`menu` 除外，只是停住）都会自动下车。`dismount` 的理由：`key swap walk moved hall water steep narrow` 或新的 mode。
- 模型 `models/vehicles.js`：Actor `bike`、`moto`、`ride-slip`（折起的符），原点在两轮之间的地面，车头 +Z。读 `roll`（轮子转角，按真实路程）`pedal steer(-1..1，正为向左) lean(正为向左倒) pitch(正为抬头) susp(米，正为压下) fold(0 纸片..1 展开)`。`engine(0..1)` 是发动机抖动。导出 `VEHICLES[kind] = { seat, bars, pedals, guest, guestSize, guests, length, wheel, half, exhaust? }`（`guests[id]` 为 `null` 就是坐不下，在后头跟着跑）；`mount(车, 主角)` 把主角放上车座并填 `actor.ride`；`seatGuest(车, 伙伴)` 把伙伴放进筐或斗，坐不下返回 `false`。头盔是单独的 Actor `ride-helmet`，`on` 指向主角，要在主角之后加。`stub: true` 表示还是替身模型：主角用 `sit`、伙伴用 `down` 顶着，否则用 `ride-bike`/`ride-moto` 和 `ride`。
- 主角动作 `ride-bike`、`ride-moto` 读 `actor.ride = { pedal, steer, lean, pitch, susp, bump, brake, speed, helmet }`；下车后 `actor.ride = null`。
- 碰撞：车身是两三个圆，用 `ground.push` 推出来，人用 `folk.keep`；贴着滑、撞上晃一下。想走的方向明明通、却被杆子或墙角别住超过 0.4 秒，`lift()` 找最近一处放得下的位置，`haul()` 用 0.36 秒把车抬过去（小跳一下）；真走不动超过 3 秒才下车。
- 方向：摇杆以镜头为准，但镜头还在追车头时，“往前”就是车头方向（`ahead(rig)`）；玩家自己转过镜头 1 秒内、偏得很多、或速度低于 2 m/s 时仍以镜头为准。
- 对话、战斗刚结束的 0.25 秒里 `act`、`jump` 不响应，`ride`、`swap` 照常响应。
- `models/yao/ride.js` 的 `leanOut(actor, v)`：坐筐里的伙伴每 7 秒往一侧探一次身子，停车时不探。
- `field/beam.js`（`game.beam`）：天黑后车灯照在路上的一片光，贴着地面，把已画好的颜色提亮；不是 three.js 的灯，一次绘制，白天不画。
- 听声音：`node tools/game-sound.mjs ride`，录发动机怠速、起步、全速、滑行、收车，有配乐和无配乐各一份。
- `field/wind.js`：高速时的风丝和花瓣，一次绘制。

## 剧情 `story/`

`Story`：`prepare()`（放人、放队伍）、`begin()`（标题 → 新游戏或继续）、`update(dt)`、`step`、`objective()`；步骤 id 见 design.md 第 8 节。用 `game.state`（存档对象）：
`{ v: 1, hero, step, flags: {}, party: Yao[], home: Yao[], bag: { paper }, talismans: id[], loadout: id[], seen: {}, caught: {}, seals: [], pos: [x, z, yaw], hour, rest: 歇脚亭 id, time }`。
`save.js` `createStore()`：`load() save(state) clear() exportCode(state) importCode(text) setting(key) set(key, value)`；localStorage 不可用时用 `window.name` 留住刷新，再提供导出码。
开发钩子：`game.story.jump(stepId)` 直接到某一步（带合理队伍），`?step=hall` 同效。
`frame(actor)`：越过主角肩头看说话的人；他挪了地方会重新取景。`meet(actor)`：切磋后两人面对面站好。`overtake(id)`：有人跑来搭话，被篱笆挡住就切到这一侧。`lawn`：这一圈草伏倒。`town/finding.js`：野外可看的小物件。

## 界面 `ui/`

样子、零件、动效、每一屏怎么摆：`docs/daoshi/ui.md`。

`createUI({ root, isTouch, game })`：
`loading(文字, 0..1) hideLoading() fatal(e)`；`title({ hasSave }) -> { hero, fresh }`；`fade(0..1, 秒) -> Promise`；`toast(文字, { kind, seconds })`；`banner(标题, 副题)`；`hud({ visible, objective, paper, party })`（只管给，什么时候出现、什么时候收起由它自己定）；`say({ name, text, side }) -> Promise`（点一下继续）；`choose({ prompt, options: [{ label, note, disabled }] }) -> Promise<序号>`（不给 `prompt` 时，刚说完的那句话留在屏幕上）；`phone({ from, text }) -> Promise`（来电或消息）；`anchor(key, { x, y, z }, { icon: '!'|'?'|'…'|'zzz'|'♪', text, tone })` / `unanchor(key)`（世界里的头顶标记，每帧可更新；`tone: 'quest'` 配 `'!'` 画成纸鹤，在画面外时贴着边，带箭头和距离）；`pick({ party, count, foe, title }) -> Promise<序号[]>`；`menu.open(tab)`（`party|book|talismans|settings`，图鉴叫“照一照”）；`update(dt, camera)`。
`battle.open(state, { foeName, canFlee, tutorial })`，`battle.choose(state, legal) -> Promise<choice>`（`needReplace` 时只给换妖），`battle.show(event) -> Promise`（更新血条、炁、数字，不排队等待），`battle.trace({ chance }) -> Promise<{ grade }>`（描一笔 + 落印，3 秒内，乱画也算 ok，可关手势），`battle.result({ outcome, xp, caught, seal }) -> Promise`，`battle.close()`，结算可带 `tip`（输了以后的一句建议），`reset()`（回标题时收掉所有层），`battle.speed`（1 或 2）。

菜单后面的活画面 `game.figure`（`ui/figure.js`，和游戏共用一个渲染器，没有渲染器时什么也不做）：
- `open({ backdrop: true })`：把当前画面拍一张，模糊、压暗，世界停住；mode 变成 `menu` 时自动打开，离开时自动关上。`open({ backdrop: false })`：叠在活的世界上（结契、盖印这类大场面），完了要自己 `close()`。
- `show({ species | hero, level, mood, unseen, from, floor }, { x, y, w, h })`：在这个矩形里（CSS 像素，相对游戏元素）站一个真的模型。mood：`calm happy angry hurt sleepy out`（`out` 是没气血了）；`unseen` 是剪影；`from: -1|1` 从哪边进来；`floor: false` 不要圆台和光晕。同一个再 `show` 一次只换心情、位置和剪影。不给矩形就自己找地方：竖屏在上半部，横屏和电脑在右边。换尺寸后给过矩形的要重新 `place(rect)`。
- `place(rect)` 滑过去，`hop()` 蹦一下，`turn(弧度)`，`hide()`，`close()`，`active`，`shown`。
- 手指在矩形里拖是转身，点一下是蹦；盖在上面的按钮、`[data-solid]`、`.scroll` 不让手指穿过去。
- 背景压到最亮处的天空也够米白字 4.5:1（`#fbf4e2`），菜单不必再铺整屏的暗色；要让它露出来，菜单底色必须是透明的。菜单里 7 次绘制。
- 引擎那头叫 `engine.guest`：`still`（世界停住）`stale`（要重拍）`lively update needs draw restored`。

手机竖屏优先，按钮 ≥ 44 px，单手可打完一场；电脑可全键盘。

### 画出来的东西 `ui/art.js` 与 `ui/art/`

- `portrait(id, { mood, size, kind, round, state, label }) -> Element|null`，`portraitHtml(同上) -> 字符串`：从真模型拍下来的半身像，透明底。id 是妖怪、镇民的 id，主角写 `mang`、`dong`；`mood`：`calm hurt happy`（人只有 `calm`）；`size` 是像素数或任何 CSS 长度。56 px 及以下默认只拍脸、裁成圆片（`kind: 'face'`，`round: false` 不裁圆，自己给底色），再大是整个半身（`kind: 'bust'`，脚下淡出，可以直接放在画面或深色板上）；`state`：`'shadow'` 没见过的黑影，`'out'` 累了。`hasPortrait(id)`，`loadPortraits()` 提前解码。
- `loadFonts()` 在下一帧之后才开始读字体，不挡第一帧，永不失败；字体到之前用系统字。样式里写 `font-family: ${FONT.title}`（标题、名字、数字、按钮：自带 7° 斜度、自带粗细，不要再写 italic 和 bold，浏览器会再加粗一次）和 `${FONT.text}`（正文）。两种字体数字等宽；行框以汉字为中心，不必微调上下。
- 重拍：`node tools/portraits.mjs`（改过模型以后；`--sheet out/a.png` 只看样张）。重切字体：`node tools/ui-fonts.mjs`（`tests/game-art.test.js` 说缺字的时候；多带了七百多个备用字，一般不用）。
- 字体源自未来荧黑（SIL OFL 1.1，`ui/art/OFL.txt`）。字体 ≤ 600 KB，头像 ≤ 460 KB，载入用的三张图 ≤ 18 KB（三样合起来写进页里 ≤ 1.4 MB，现在只剩几 KB）：写进打包页会再大三分之一。

## 声音 `audio/`

`createAudio()`：`start()`（第一次手势）、`setVolume({ music, sfx })`、`music(名|null, { fade })`：`title mountain town battle duel master night`；`sfx(名, { x, y, z, gain, pitch })`：`step-grass step-stone step-wood jump land ui-move ui-ok ui-back type phone alert paw hit-mu hit-huo hit-tu hit-jin hit-shui hit guard heal draw stamp bite caught fail faint levelup evolve seal bump door splash ride-on ride-off bike-bell bike-tick bike-chain moto-horn brake`；`engine(0..1, { rev, load, x, y, z })`（摩托车，没人续就自己熄）；`hum(0..1, { x, y, z })`（山里的嗡嗡声）；`melody(n)`（收音机旋律的前 n 句）；`update(dt, camera)`。全部 WebAudio 合成，旋律原创，五声音阶打底。

## 镇子 `town/` 与地图

- `src/assets/town*.js`：`defineAsset` 注册的 `town.*` 模型（`settle: true`，由聚落层合批）。`src/game/town/buildings.js` 导出 `HOUSES[id]`（`town.house` 的参数，键同 `BUILDINGS`）。
- 其余模型名：`town.temple town.hallRoof town.hallFront town.silo town.stand town.fence town.gate town.arena town.pavilion town.bridge town.pole town.lamp town.busStop town.scooter town.marker town.bench town.bin town.planter town.parcels town.hoop town.rail town.wall town.step town.repeller town.tub town.tealeaf`（茶垄）`town.van town.drying`（晾衣）`town.stall town.mailbox`。
- 地图上的层：`createRoads(ctx)`（柏油、标线、水泥路、石板，读 `ROAD TEA_ROAD OLD_LANE SQUARE COURT`）、`createWires(ctx, poles)`、`createSigns(ctx)`（招牌：一张画布图集、一次绘制）；用 `map.layer(...)` 挂上。
- `maps/yunjiao.js`：地形、水、植被、摆放、环境。没有动物、没有野怪。

## 归属

| 归属 | 文件 |
|---|---|
| 规则与声音 | `battle/rules.js battle/ai.js team.js data/{yao,moves,talismans,elements}.js audio/` `tests/game-rules.test.js tests/game-audio.test.js` |
| 妖怪模型 | `models/yao.js models/yao/` `tests/game-yao.test.js` |
| 人物模型 | `models/people.js models/people/` `tests/game-people.test.js` |
| 镇子模型 | `src/assets/town*.js src/game/town/`，在 `src/assets/index.js` 加一行导入，`docs/assets.md` |
| 地图 | `maps/yunjiao.js src/game/data/places.js` `tests/game-map.test.js` |
| 界面 | `ui/` `tests/game-ui.test.js` |
| 野外 | `field/` `tests/game-field.test.js` |
| 战斗演出 | `battle/stage.js battle/fx.js battle/place.js` `tests/game-stage.test.js` |
| 剧情 | `story/` `data/{story,lines}.js` `tests/game-story.test.js` |
| 整合者 | `main.js engine.js actors.js`、本文件、`tools/game-*.mjs` |

别人的文件只读。接口不够用时，先按约定做，把想改的写进交付说明。
