# 质感：材质表、遮蔽与造型

## 一个模型，多种材质
`src/render/surfaces.js` 有一张材质表：fur 毛、feather 羽、skin 皮肤、hair 头发、cloth 布、silk 绸、leather 皮革、iron 铁、
brass 铜、enamel 搪瓷、clay 陶土、horn 角、shell 甲壳、leaf 叶、wood 木、straw 稻草、rubber 橡胶、wet 湿润（眼睛、鼻头）、
stone 石、paint 烤漆、plaster 墙面、glass 玻璃、glow 自发光。

- 妖怪和人物：给零件写上材质 `made('enamel', mesh)`（即 `mesh.material({ surface: 'enamel' })`），整个角色仍然只画一次。
  材质编号和环境遮蔽放在顶点属性 `aRig` 的第 3、4 个字节。花纹跟着静止姿势走，走路时不会滑动。
- 房子、道具：材质描述里写 `surface: 'paint'`。每种材质描述仍是一次绘制，材质之间共用一个着色程序。
- 环境遮蔽 `occlusion()` 在建模时算好（体素网格，几毫秒），关节、领口、贴地处自然压暗。

## 看效果
`node tools/shot.mjs out/x.png "?actors=jieke,zaobeng&yaw=25,200"`，参数：`&anim=`、`&t=`、`&mood=`、`&level=0|1|2`、
`&tod=17.5`、`&quality=mobile`、`&cam=`、`&look=`；`?actors=hero*` 可用星号。

## 预算（三角面，近／中／远）
妖怪 4800／1500／450，主角 7000／3200／1200，其他人 5000／2300／870。
