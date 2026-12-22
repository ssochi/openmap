// The yaoguai of the first chapter. hp, atk, def and agi are what they have at level 10 (battle/rules.js scales them).
//   catch   how readily it agrees to a pact: 0.8 common, 0.6 seldom seen, 0.35 fierce
//   moves   [level, move id]     book   three sentences of the handbook     source   the old text it comes from, word for
//   word in simplified characters (docs/daoshi/research/classics.md has the originals and links)
//   habit   what is special about fighting it, always on: { kind (battle/rules.js: HABITS), name, text }
//   tells   what one sees when it is about to use its hit, small, big and change move
//   yes, no what it does with the talisman when it agrees to a pact, and when it does not
const yao = (id, name, element, [hp, atk, def, agi], more) => ({ id, name, element, hp, atk, def, agi, evolve: null, ...more });

export const YAO = Object.fromEntries([
  yao('zaobeng', '灶蹦', 'huo', [60, 22, 18, 20], {
    catch: 0.6, temper: 'curious', evolve: { level: 10, flag: 'mancang', to: 'zaobeng2' },
    moves: [[1, 'guogai'], [1, 'huoxing'], [6, 'shouzhi'], [7, 'tianchai']],
    habit: { kind: 'ember', name: '余火', text: '气血不到一半，火招更猛' },
    tells: ['抡起了锅盖', '锅缝里直冒火星', '火越烧越旺', '到处找柴火'],
    yes: '以后你做饭，它看火。', no: ['它闻了闻符：没有锅巴味。', '它把符当柴火，差点烧了。'],
    book: ['住在灶台边上，肚子里永远留着一点火。', '锅盖是它自己挑的，别的都嫌不够圆。', '谁家灶上有它，谁家就不会饿着。'],
    source: '《酉阳杂俎》前集卷十七：“灶马，状如促织，稍大，脚长，好穴于灶侧。俗言灶有马，足食之兆。”',
  }),
  yao('zaobeng2', '掀盖蹦', 'huo', [69, 25, 21, 23], {
    catch: 0.35, temper: 'curious',
    moves: [[1, 'guogai'], [1, 'huoxing'], [6, 'kaiguo'], [7, 'tianchai']],
    habit: { kind: 'ember', name: '余火', text: '气血不到一半，火招更猛' },
    tells: ['抡起了大锅盖', '火星子乱蹦', '锅就要开了', '又想添把柴'],
    yes: '以后你做饭，它看火。', no: ['它用符扇了扇火，还给你了。', '锅盖一合，不谈。'],
    book: ['灶蹦长大以后，锅盖就再也盖不严了。', '高兴的时候火苗蹿得老高，请离窗帘远一点。', '它做的饭很香，但从不承认放了多少盐。'],
    source: '《酉阳杂俎》前集卷十七：“灶马，状如促织，稍大，脚长，好穴于灶侧。俗言灶有马，足食之兆。”',
  }),
  yao('weishan', '尾扇鼠', 'mu', [54, 18, 17, 18], {
    catch: 0.8, temper: 'shy',
    moves: [[1, 'paipai'], [1, 'luoye'], [6, 'manshan'], [5, 'liangkuai']],
    habit: { kind: 'float', name: '轻飘飘', text: '扑击打它，只疼六成' },
    tells: ['尾巴甩来甩去', '在扫一堆落叶', '在跟大山借风', '给自己扇着风'],
    yes: '它分了半把花生给你。', no: ['它用尾巴把符扇了回来。', '它剥着花生，没空理你。'],
    book: ['尾巴像一把大蒲扇，扇几下就能飘起来。', '起风的日子它会把自己系在树枝上。', '爱吃花生，剥壳的时候谁叫都不理。'],
    source: '《山海经·北山经》：“其状如鼠，而菟首麋身，其音如獆犬，以其尾飞，名曰耳鼠。”',
  }),
  yao('jieke', '借壳蟹', 'shui', [55, 18, 18, 13], {
    catch: 0.8, temper: 'curious',
    moves: [[1, 'jia'], [1, 'gecha'], [6, 'duanxi'], [5, 'lengshui']],
    habit: { kind: 'shell', name: '有借有还', text: '头一下打在杯子上，只疼一半' },
    tells: ['钳子一张一合', '端起了隔夜茶', '杯里水声哗哗响', '舀了满满一盆水'],
    yes: '它说半张符先借着，不还。', no: ['它把符垫在了杯子底下。', '它钻进杯子，说不在家。'],
    book: ['自己没有壳，看见合适的就借来住。', '眼下住的是一只搪瓷杯，掉漆的地方它很介意。', '说是借，可从来没见它还过。'],
    source: '《酉阳杂俎》续集卷八：“本无壳，入空螺壳中载以行。触之缩足，如螺闭户也。”',
  }),
  yao('wulian', '捂脸团', 'tu', [60, 18, 20, 11], {
    catch: 0.8, temper: 'shy',
    moves: [[1, 'ditougun'], [1, 'yangtu'], [6, 'difeng'], [5, 'wulian']],
    habit: { kind: 'shy', name: '脸皮薄', text: '挨了重的，会把脸捂紧' },
    tells: ['低着头要滚过来', '偷偷抓了一把土', '脚下的地在动', '想把脸捂得更紧'],
    yes: '它从指缝里点了点头。', no: ['它捂着脸，使劲摇头。', '它看了一眼，羞得转过身去。'],
    book: ['一见生人就捂脸，其实指缝留得很宽。', '实在不好意思了，就原地挖个洞待着。', '夸它一句，它能红上一下午。'],
    source: '《酉阳杂俎》前集卷十七：“小类虾蟆，而圆如球，见人以前两脚交覆首，如羞状。能穴地如鼢鼠。”',
  }),
  yao('dingdang', '叮当雀', 'jin', [50, 20, 20, 16], {
    catch: 0.8, temper: 'curious',
    moves: [[1, 'naomen'], [1, 'ding'], [6, 'dang'], [5, 'qiaoda']],
    habit: { kind: 'egg', name: '石头蛋', text: '逢双数回合合上壳，更经打' },
    tells: ['脑门对准了你', '清了清嗓子', '深深吸了口气', '东敲敲西敲敲'],
    yes: '“叮。”这是答应的意思。', no: ['它合上壳，装作是块石头。', '“当。”这是不答应的意思。'],
    book: ['合起来是一颗石蛋，打开来是一只小鸟。', '捡石头的时候先敲一敲，会回一声“叮”的别装进口袋。', '它觉得口袋里很暖和，所以你可能还是会带走一只。'],
    source: '《太平广记》卷三百九十八引《酉阳杂俎》：“得一石子，大如鸡卵，黑润可爱。玩之，行一里，划然而破，有鸟大如巧妇，飞去。”',
  }),
  yao('juedun', '犟墩牛', 'tu', [62, 21, 20, 14], {
    catch: 0.35, temper: 'fierce',
    moves: [[1, 'dingniu'], [1, 'paoni'], [6, 'nanqiang'], [7, 'jiangjin']],
    habit: { kind: 'grit', name: '越打越犟', text: '每挨一下，劲就大一分' },
    tells: ['低头要顶过来', '一下一下刨着地', '往后退了十步', '犟劲快上来了'],
    yes: '谁劝都没用，它跟定你了。', no: ['你越劝，它越不干。', '它把头扭过去，只给你看屁股。'],
    book: ['头缩在肩膀里，不是没有头，是不想抬。', '看见谁都要追一追，追上了又忘了要干什么。', '叫对它的名字，它会愣一下，然后假装在吃草。'],
    source: '《法苑珠林》卷五十八引《白泽图》：“状如牛无头，见人则逐人，以其名呼之则去。”',
  }),
  yao('dengdengta', '等等獭', 'shui', [58, 21, 18, 21], {
    catch: 0.35, temper: 'fierce',
    moves: [[1, 'zhuai'], [1, 'shuai'], [6, 'shaoyu'], [7, 'dengwo']],
    habit: { kind: 'tug', name: '拽住不放', text: '扑击会拽走你一点炁' },
    tells: ['伸手要拽袖子', '浑身是水，要甩了', '后山的雨跟来了', '喊着“等等我”'],
    yes: '“这回不用追了。”', no: ['“等等，让我再想想。”', '它拿荷叶挡住了符。'],
    book: ['举着荷叶追在后面喊“等等我”，声音越喊越委屈。', '真停下来等它，它又不知道该说什么。', '晴天也打伞，它说这叫有备无患。'],
    source: '《搜神记》卷十八：“视之，是大苍獭，衣伞皆荷叶也。”',
  }),
  yao('dudeng', '独灯鸟', 'huo', [50, 22, 17, 22], {
    catch: 0.6, temper: 'curious',
    moves: [[1, 'danjiao'], [1, 'dengxia'], [6, 'baiwa'], [5, 'huangyan']],
    habit: { kind: 'lamp', name: '灯下看清', text: '你状态不好时，它打得更疼' },
    tells: ['抬起了那只脚', '把灯照在你脸上', '灯越拧越亮', '灯一闪一闪的'],
    yes: '它把灯调亮了一格。', no: ['它把灯关了：今天不营业。', '它单脚跳开了，跳得还挺远。'],
    book: ['只有一只脚，站得比谁都稳。', '天黑以后替走夜路的人留一盏灯，从不收钱。', '想睡觉的时候，拉一下它尾巴上的绳子。'],
    source: '《法苑珠林》卷五十八引《白泽图》：“火之精名曰必方，状如鸟，一足，以其名呼之则去。”',
  }),
  yao('suisui', '穗穗猪', 'tu', [66, 23, 18, 14], {
    catch: 0.35, temper: 'shy',
    moves: [[1, 'gong'], [1, 'sagu'], [6, 'fengshou'], [8, 'zhangshi']],
    habit: { kind: 'sprout', name: '护苗', text: '气血不到一半，就要急了' },
    tells: ['鼻子拱着地', '抓了一大把谷', '粮堆越来越高', '回头看青苗'],
    yes: '它在你脚边打了个滚。', no: ['它尝了尝符，不如谷子香。', '“哼。”它是真的在哼。'],
    book: ['背上那垄青苗是自己长的，它每天都要回头看三遍。', '叫声就是自己的名字，点名的时候特别省事。', '它肯在谁家田边打滚，那一年谁家的仓就满。'],
    source: '《山海经·东山经》：“其状如豚而有牙，其名曰当康，其鸣自叫，见则天下大穰。”',
  }),
].map((y) => [y.id, y]));

/** Move ids a yaoguai knows at a level, in the order of the buttons: hit, small, big, change. */
export const movesAt = (id, level) => YAO[id].moves.filter(([l]) => l <= level).map(([, m]) => m);
