// Every move of the first chapter. kind: hit (free, no element) | small | big (from level 6) | change (no damage).
//   power   see battle/rules.js      status, chance   put on the other side        self   put on oneself
//   heal    share of full health that comes back, and washes off a bad state
const hit = (id, name, text, more) => ({ id, name, element: null, kind: 'hit', qi: 0, power: 9, status: null, text, ...more });
const small = (id, name, element, status, text, more) => ({ id, name, element, kind: 'small', qi: 1, power: 13, status, chance: 0.25, text, ...more });
const big = (id, name, element, text, more) => ({ id, name, element, kind: 'big', qi: 3, power: 23, status: null, text, ...more });
const change = (id, name, element, qi, text, more) => ({ id, name, element, kind: 'change', qi, power: 0, status: null, text, ...more });

export const MOVES = Object.fromEntries([
  // 灶蹦, 掀盖蹦
  hit('guogai', '一锅盖', '拿锅盖拍你一下。拍完还要擦一擦。'),
  small('huoxing', '蹦火星', 'huo', '灼', '一跳，锅缝里崩出几粒火星。小心袖子。'),
  big('shouzhi', '大火收汁', 'huo', '火开到最大，收的是对面的汁。'),
  change('tianchai', '添把柴', 'huo', 1, '往肚子里塞一根小树枝，越烧越来劲。', { self: '旺' }),
  big('kaiguo', '开锅啦', 'huo', '盖子一掀，热气先到，香味后到。', { status: '灼', chance: 0.25 }),
  // 尾扇鼠
  hit('paipai', '尾巴拍拍', '用大尾巴拍你。不疼，就是有点没面子。'),
  small('luoye', '落叶糊脸', 'mu', '缠', '扇来一堆落叶糊你一脸。扫地的大爷要生气了。'),
  big('manshan', '满山风', 'mu', '跟整座山借来的风，说好傍晚就还。'),
  change('liangkuai', '扇个凉快', 'mu', 2, '先停一停，给自己扇扇风，烦恼少三成。', { heal: 0.2 }),
  // 借壳蟹
  hit('jia', '夹一下', '就夹一下。它也不知道为什么，夹了再说。'),
  small('gecha', '泼隔夜茶', 'shui', '寒', '杯里泡的是昨天的茶，已经没味道了。'),
  big('duanxi', '端来一条溪', 'shui', '它坚持说，这是用杯子一趟一趟端来的。'),
  change('lengshui', '泼盆冷水', 'shui', 1, '不是打击你的意思。是真的冷水。', { status: '寒', chance: 1 }),
  // 捂脸团
  hit('ditougun', '低头滚', '捂着脸滚过来，撞到谁算谁。'),
  small('yangtu', '扬把土', 'tu', '沉', '怕你盯着它看，先扬一把土再说。'),
  big('difeng', '找地缝钻', 'tu', '羞得钻进地里，出来时刚好在你脚下。'),
  change('wulian', '捂紧一点', 'tu', 1, '只要我看不见你，你就打不疼我。', { self: '稳' }),
  // 叮当雀
  hit('naomen', '脑门一磕', '用自己的蛋壳磕你的脑门。谁硬，一听就知道。'),
  small('ding', '叮一声', 'jin', '裂', '声音不大，就是牙根有点酸。'),
  big('dang', '当头一响', 'jin', '先听见“当”的一声，过一会儿才想起来疼。'),
  change('qiaoda', '敲敲打打', 'jin', 1, '东敲敲，西敲敲，总能找到有缝的地方。', { status: '裂', chance: 1 }),
  // 犟墩牛
  hit('dingniu', '顶牛', '讲道理讲不过，就顶。'),
  small('paoni', '刨一身泥', 'tu', '沉', '刨地是热身，泥是顺便的。'),
  big('nanqiang', '撞了南墙', 'tu', '撞了也不回头。南墙表示很委屈。'),
  change('jiangjin', '犟劲上来', 'tu', 1, '别劝。越劝越犟。', { self: '旺' }),
  // 等等獭
  hit('zhuai', '拽袖子', '拽住袖子不撒手，也不说有什么事。'),
  small('shuai', '甩一身水', 'shui', '寒', '刚上岸都要这样甩一甩，站远点就好。'),
  big('shaoyu', '捎来一场雨', 'shui', '跑得太急，把后山的雨也捎来了。'),
  change('dengwo', '等等我', 'shui', 1, '喊得太可怜，你的脚步不由得慢了下来。', { status: '沉', chance: 1 }),
  // 独灯鸟
  hit('danjiao', '单脚蹬', '只有一只脚，所以每一脚都很认真。'),
  small('dengxia', '灯下一啄', 'huo', '灼', '灯照到哪儿，就啄到哪儿。'),
  big('baiwa', '百瓦大灯', 'huo', '把自己拧到最亮。这个月的电费它自己出。'),
  change('huangyan', '晃你的眼', 'huo', 1, '半夜突然开灯。谁都受不了这个。', { status: '灼', chance: 1 }),
  // 穗穗猪
  hit('gong', '拱一拱', '鼻子一拱，田里的萝卜和你都得让一让。'),
  small('sagu', '撒把谷', 'tu', '沉', '颗颗饱满，打在身上像下小冰雹。'),
  big('fengshou', '大丰收', 'tu', '粮食堆成了山，然后山塌了。'),
  change('zhangshi', '长势喜人', 'tu', 2, '背上的青苗又高了一寸，它自己也很满意。', { heal: 0.2 }),
].map((m) => [m.id, m]));
