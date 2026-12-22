// Everything people say in chapter one, and every other word the story puts on the screen.
// A line is 'who|text'; who is a key of NAMES, or empty for what one sees. At most 24 characters a line and three lines
// in a row for one speaker (tests/game-story.test.js checks both). {name} is the hero, {n} a number.
export const NAMES = {
  chu: '师父', dingxiaohe: '丁小鹤', xiaoyu: '小鱼', laoni: '老倪', luoshen: '罗婶', gaoliang: '高粱', tiansui: '田穗', luxiaoman: '陆小满',
  mashangdao: '马尚道', zhuyunshou: '祝云手', monainai: '墨奶奶', xiaozhou: '小周', tianapo: '田阿婆', qingji: '庆忌',
};
export const HEROES = { mang: '阿芒', dong: '阿冬' };

/** Scenes in the order of the chapter. */
export const SCENES = {
  call: ['chu|喂，是我。收音机坏了。', 'chu|你下山一趟，找老倪修一修。', 'chu|顺便，把行山证考了。'],
  callBehind: ['chu|我看得见。走过去要八步呢。', 'chu|电话里说，清楚。'],
  callYes: ['chu|不急。先把鞋带系上。'],
  stove: ['|厨房里叮叮当当，滚出来一口锅盖。', 'chu|是灶蹦。在我灶上住了六年。', 'chu|它比你会过日子，让它跟着吧。'],
  stoveAfter: ['chu|锅盖别弄丢，就那一口。', 'chu|不认路，就跟着纸鹤。我折的。'],
  thief: ['|草丛里有谁，在闻你的包。', '|包里是师父塞的一把花生。'],
  thiefLate: ['|身后有脚步声，很轻，直奔你的包。', '|包里是师父塞的一把花生。'],
  thiefWon: ['|它跑了，还是顺走了一颗花生。'],
  again: ['chu|不急。歇口气，再来。'],
  pact: ['chu|前面还有一只，没跑，在等你。', 'chu|这只性子好，拿黄符问它就行。', 'chu|描一笔，落个印。它点头才算。'],
  pactMeet: ['|它抱着花生壳，看看你，又看看包。'],
  pactWon: ['|它坐下歇了歇，自己凑了过来。', '|然后咬走了半张黄符。'],
  pactDone: ['chu|它叼一半，你留一半，这叫约。'],

  hail_dingxiaohe: ['dingxiaohe|站住！你是道士吧？我也是。', 'dingxiaohe|我就剩最后一道题了，先切磋！', 'dingxiaohe|快点，我五点半要回家。'],
  late_dingxiaohe: ['dingxiaohe|你怎么自己走了！', 'dingxiaohe|我题都写完了！来，切磋！'],
  after_dingxiaohe: ['dingxiaohe|火不克木哦，金才砍木。', 'dingxiaohe|书上画了圈的，我背了三遍。', 'dingxiaohe|亭子里有热水，它们爱泡脚。'],

  parcel: ['xiaoyu|取件？报个名字就行。', 'xiaoyu|褚师父的……寄了三回，总算来人了。', 'xiaoyu|庆忌，十六号架，最上面那个！'],
  parcelBox: ['qingji|来了来了！别拿尺子量我。', 'qingji|书上说我四寸，那是谣传。'],
  parcelOpen: ['|一本行山证，十张黄符。', '|证里除了名字，全是空白页。', 'xiaoyu|印要自己去盖，镇东满仓馆就有。', 'xiaoyu|签这儿。……你写的这是符吧？'],
  radio: ['laoni|放这儿。这天线，比我还老。', '|他拧开四颗螺丝，又拧了回去。', 'laoni|没坏。它在收一个声音。'],
  radioHum: ['|嗡——', 'laoni|是山里有东西在响，南边竹林那头。', 'laoni|拿着走，越近它越响。', 'laoni|钱？没修，不收。'],

  bike: ['laoni|哎，道士！你师父的车，修好了。', '|他从抽屉里，抽出一张叠好的黄符。'],
  bikeHere: ['laoni|二十年前推来的，今天刚修好。', 'laoni|铃响，闸灵。别的地方，也响。'],
  bikePaper: ['laoni|骑完叠起来，揣袖子里，不占地方。'],
  moto: ['|突突突——有人一路按着喇叭来了。', 'laoni|道士！路远，这个借你。……给你吧。'],
  motoHere: ['laoni|三辆坏的，拼出一辆好的。', 'laoni|头盔打了个洞，给你的发髻留的。'],
  motoPaper: ['laoni|斗里能坐一位。别让它按喇叭。', '|……它已经按了。'],

  hum: ['|一台灰盒子，对着竹林嗡嗡地响。', '|三只妖怪围着它，谁也不理谁。'],
  humMeet: ['luoshen|哎，别碰！花了三百八呢！', 'luoshen|客人说，夜里有东西唱歌。', 'luoshen|装上它，歌是没了，就是嗡。'],
  humAsk: ['luoshen|问？……还能用问的啊？'],
  humSleep: ['luoshen|睡不着。我还当是我老了。'],
  humAngry: ['|三只一起回过头。', '|憋了三天，正没处撒气。'],
  humAgain: ['|它们还没消气。', 'luoshen|要不……你再陪它们玩会儿？'],
  humOver: ['|打完了。它们坐成一排，气顺了。', 'luoshen|原来是它们在唱。唱得……还行。', 'luoshen|那你说，这东西怎么办？'],
  deal_move: ['luoshen|停车场好，那儿只有车。', '|三只点点头。它们不会开车。', 'luoshen|壳子太沉先放着，芯子我搬走。'],
  deal_timer: ['luoshen|九点就下班？比我还早。', '|三只点点头，开始清嗓子。', 'luoshen|行，我给它装个闹钟。'],
  deal_song: ['luoshen|只唱到九点？那我坐第一排。', '|三只商量了一下，点了头。', 'luoshen|机器我关了，退不了就当花架。'],
  humThanks: ['luoshen|这张定身符送你，我贴冰箱用的。', 'luoshen|贴上它，冰箱门就不自己开了。'],
  tune: ['|嗡声停了。收音机咳了一下。'],
  tuneEnd: ['|……唱到一半，没了。'],

  hail_luxiaoman: ['luxiaoman|你就是{name}？我走错三条路才到。', 'luxiaoman|前两条，通的是同一个鸡窝。', 'luxiaoman|结果还是比你早到十一分钟。'],
  late_luxiaoman: ['luxiaoman|等等！馆里先别进。', 'luxiaoman|我绕了一圈，就为在这儿等你。'],
  after_luxiaoman: ['luxiaoman|你换得真快，每回都在点子上。', 'luxiaoman|田老师那边三只，压阵的十级。', 'luxiaoman|你带三只，都练到九级，够用。'],
  pass_luxiaoman: ['luxiaoman|两回了。我的数据够用了。', 'luxiaoman|你去馆里吧，田老师比我会教。'],
  leave_luxiaoman: ['luxiaoman|我先走一步，抄近路。', '|她走反了。'],

  hall: ['gaoliang|来盖印的？先过两个小院。', 'gaoliang|西边是谁怕谁，东边是谁帮谁。', 'gaoliang|牌子随便拿，拿错了也不扣分。'],
  hallWest: ['gaoliang|对，水管火，火管金，木管土。', 'gaoliang|我背了三年，还留着小抄。'],
  hallEast: ['gaoliang|木生火，火生土，转着圈帮忙。', 'gaoliang|切磋也一样，上一招帮下一招。', 'gaoliang|挑对了顺序，会更有劲。'],
  hallBoth: ['gaoliang|两院都亮了，那该我了。'],
  hail_gaoliang: ['gaoliang|我热过身了。你呢？'],
  after_gaoliang: ['gaoliang|热水在这儿，先让它们歇歇。', 'gaoliang|田老师在里头，说话要凑近听。'],
  hail_tiansui: ['tiansui|……你来了。热身做了吗？', '|她声音很小，全场都凑近了一点。', 'tiansui|不用快，站稳就行。'],
  retry_tiansui: ['gaoliang|先喝水。她等得起，她是老师。', 'gaoliang|小抄上写着：土怕木。换着上。'],
  retry_gaoliang: ['gaoliang|歇好了再来。小抄借你看一眼？'],
  after_tiansui: [],

  seal: ['tiansui|证给我。……先别说话。', '|她屏住呼吸，把印按了下去。'],
  sealed: ['tiansui|没歪。……没歪吧？', 'tiansui|这张回春符也给你，有太阳味。', '|有虫飞过。她躲到了高粱身后。'],
  silos: ['tiansui|天黑了。你看，粮仓。'],
  grow: ['|灶蹦的锅盖，自己跳了起来。', '|咕嘟，咕嘟——'],
  grown: ['|灶蹦长大了。锅盖再也盖不严了。', '|以后叫它掀盖蹦。它说它同意。'],
  notYet: ['|灶蹦的锅盖响了一声，又盖上了。', '|好像还差一点点火候。'],
  home: ['chu|我在山上看见灯了。', 'chu|顺便，收音机响了没有？'],
  longer: ['|这回多了一句。唱完，又停了。'],
  end: ['chu|……这歌，我八岁那年听过。', 'chu|不急，明天再说。先吃饭。'],
};

/** Messages: read while one walks on. */
export const NOTES = {
  peanuts: ['碰上尾扇鼠了？花生是给它备的。'], pine: ['松径随你走。碰不碰它们，也随你。'], pavilion: ['顺便，去亭子里歇个脚。'],
  town: ['到镇上了吧。顺便，驿站有我一个件。'], licence: ['证是空的，别慌。我的空了好多年。', '顺便，把收音机拿给老倪。'], radio: ['没坏就好。顺便，去看看谁在响。'],
  fierce: ['低头刨地的那种，别站着看，跑。', '走是走不掉的，跑可以。'], tune: ['刚才那句，我好像在哪儿听过。', '不急。顺便，再认识个伙伴。'],
  three: ['三位了？家里的碗要不够了。', '球场边有个姑娘，问了你三回。'], hall: ['满仓馆到了吧。站稳就行。'], paper: ['黄符用完了？去找墨奶奶，不收钱。'],
  free: ['想下山就下山，想回来就回来。'], home: ['随行的位置满了，它先上山陪我。'], tired: ['有伙伴累了。找个亭子，歇个脚。'],
};

/** Matches: said before, after the player's win, after the player's loss. */
export const FIGHTS = {
  dingxiaohe: { start: '我这只可厉害了，它会写字！', win: '输了……这个不算作业吧？', lose: '赢了！我要写进日记里！' },
  mashangdao: { start: '速战速决，我的汤要洒了！', win: '五星，谢谢。……也给我打一个？', lose: '准时送达，承让承让。' },
  zhuyunshou: { start: '慢慢来。我这只，比我还慢。', win: '好，比我那音箱有后劲。', lose: '不急着起来，地上凉快。' },
  luxiaoman: { start: '我算过了，我有六成七。', win: '另外三成三……原来长这样。', lose: '六成七。数据没骗我。' },
  gaoliang: { start: '看清楚再出手。田老师说的。', win: '土怕木，金怕火。我每次都记反。', lose: '咦，我赢了？等等，我看看小抄。' },
  tiansui: { start: '请多指教。……场上没有虫吧？', win: '站得很稳。比我头一回稳多了。', lose: '刚才那一下，你急了。再来。' },
};
export const SULKING = '生闷气的三位';

/** Townspeople: first = the first meeting, at[step] = while that step lasts, later and after (the hall) = in turn. */
export const PEOPLE_LINES = {
  chu: {
    first: ['我就站这儿看看风景。', '不急，你忙你的。'],
    later: [['粥在锅里。你回来得有点早。', '不急，凉了更好喝。'], ['当年我去盖印，迷路迷了四天。', '顺便，认识了半座山。']],
    after: [['印盖得挺正。田穗憋气了吧？', '她小时候写字也憋气。'], ['头一届问山会，我第二十七。', '奖状在砂锅底下，垫着正好。']],
  },
  dingxiaohe: {
    first: ['我在写作业，你先别跟我说话。'],
    later: [['水浇火，火化金，金砍木！', '木顶土，土挡水！要考的！'], ['五点半前写不完，就得带回家写。', '回家写，就得让我妈看见。']],
    after: [['你有印了？给我看看！不摸！', '我妈说我明年也能考。'], ['我日记写了三页，都是你输那段。', '……好吧，有一页是你赢。']],
    offer: '再切磋一次？快点，五点半呢！',
  },
  xiaoyu: {
    first: ['取件码？报名字就行，都认识。'],
    later: [['庆忌跑得比导航快。', '就是老被当成赠品签收。'], ['有个收件人写的是“桥下那位”。', '没留姓。东西每回都有人取。']],
    after: [['满仓馆的灯，我从窗口就看见了。', '今晚的件，我都多贴了张笑脸。']],
  },
  qingji: {
    first: ['让一让，急件！……不急也让一让！'],
    later: [['这匹马也是正式员工，有工牌。', '工牌比它大，就没挂。'], ['千里之外，一天来回。', '堵车不算。']],
    after: [['你盖印那会儿，我在送第九十单。', '听见欢呼，还当是给我的。']],
  },
  laoni: {
    first: ['修东西？先放那儿，排第三。'],
    later: [['世上没有坏东西，只有累的东西。', '拆开，擦擦，歇一晚，好了。'], ['我这副老花镜，也是自己修的。', '所以看什么都有点歪。']],
    at: { bamboo: ['听着嗡嗡走。越近，它越响。', '声音小了，就是走反了。'] },
    after: [['收音机多了一句？那不是我修的。', '是它自己想起来的。']],
  },
  luoshen: {
    first: ['住店？今晚安静，我处理过了。', '……你听见嗡嗡声没有？就我听见？'],
    later: [['包子刚出锅。给它也拿一个？', '它拿了三个。那你就别拿了。'], ['客人说，昨晚睡得可香了。', '我也是。就是闹钟没叫醒我。']],
    at: { bamboo: ['我去趟竹林，看看那盒子还在不在。'] },
    after: [['筒仓亮那会儿，客人全跑出来了。', '房费照收，看灯不收。']],
    deal_move: [['芯子搬到停车场，对着空车响。', '车没意见。车主也没听出来。']],
    deal_timer: [['九点一到，它“嘀”一声就下班。', '全镇就数它最准时。']],
    deal_song: [['昨晚唱到九点差一分，收工。', '客人问我，明晚唱什么。']],
  },
  xiaozhou: {
    first: ['欢迎光……哦，你好。慢慢看。', '黄符在墨奶奶那边，不归我扫码。'],
    later: [['微波炉里的不是我的。', '是它自己进去的，说里头暖和。'], ['我在备考。题目说：请举一例。', '我举了一晚上，没人理我。']],
    after: [['你盖到印了？那个……合个影？', '不用看镜头，看关东煮。']],
  },
  monainai: {
    first: ['要黄符？坐，我现给你裁。', '纸要晾，手也要晾，急不得。'],
    later: [['复印的不行，它们一眼看得出来。', '眯着眼看你，怪不好意思的。'], ['画歪了不要紧，心诚……', '算了，还是画正一点。']],
    after: [['盖了印，手就稳了？', '来，写一张我瞧瞧。……嗯，还早。']],
    give: ['喏，给你凑够五张。不收钱。'], full: ['你包里还有，用完再来。'], swap: ['哟，田家的花生。换你五张。'],
  },
  zhuyunshou: {
    first: ['小朋友，肩膀放松。', '音箱又没电了，我给自己打拍子。'],
    later: [['吸气，抬手，像推一扇旧门。', '门要是响，说明该上油了。'], ['后头那位跟我学了三个月。', '他一直以为，这是在排队。']],
    after: [['稳多了。肩膀还是有点高。', '不是夸你长个儿。']],
    offer: '来推两下？输了别告诉我儿子。',
  },
  tianapo: {
    first: ['吃了没？没吃也得说吃了。', '不然你走不掉。'],
    later: [['松树上那些小东西，偷我花生。', '土疙瘩见了它们，扭头就跑。'], ['我孙女开的馆，专教打架。', '……是切磋？哦，差不多。']],
    after: [['灯亮的时候，我正剥花生呢。', '一高兴，壳吃了，仁扔了。'], ['田穗那嗓门，随她爷爷。', '他俩说话，全家都得关电视。']],
    give: ['拿一包花生去。别让它们看见。'],
  },
  luxiaoman: {
    first: ['从桥头到这儿，一千二百零四步。', '别说话，我还没数完。'],
    later: [['我今天走了两万一千步。', '其中一万八，是走错的。'], ['你的步子比上次大了一点点。', '我没盯着你，我盯着数据。']],
    at: { explore: ['还不到三只？我等。', '等人这项，我也有记录。'], hall: ['我看过地图，馆在西边。', '……你为什么往东走？'] },
    after: [['满仓印，盖歪零点五度以内。', '我量的。算正。'], ['下一座馆我先到。', '路线查好了，四条，备用三条。']],
    offer: '再来一局？我样本还不够。',
  },
  mashangdao: {
    first: ['让一让！……算了，车没电了。', '道士？我这单还有八分钟。'],
    later: [['收件的住山洞，门牌是个爪印。', '每回都给五星，就是不会打字。'], ['山路我熟，闭着眼都能送。', '说说而已，我睁着呢。']],
    after: [['满仓馆点了十一份面。', '有一份备注：给虫也留一口。']],
    offer: '打一场够了。超时算你的，来不来？',
  },
  gaoliang: {
    first: ['还没开门呢。门？门开着。', '我是说，你还没准备好。'],
    later: [['先出去转转，凑够三只再来。', '一只也能进，就是会很累。'], ['看清楚再出手，田老师说的。', '我没看清楚，所以我是助教。']],
    at: { hall: ['西院找克星，东院排圈圈。', '不急，灯又不会跑。'] },
    after: [['小抄我撕了！', '……抄了一份新的，字大一点。']],
    offer: '要不要再来一场？我改背口诀了。',
  },
  tiansui: {
    first: ['……你好。这里在晒谷子。', '踩的时候，脚跟先着地。'],
    later: [['先把脚踩实了，别的都不急。', '……你鞋带开了。'], ['刚才那边，是不是有虫？', '没有？你再看一眼。']],
    at: { hall: ['两个小院都过了再来。', '……我在这儿，不走。'] },
    after: [['印干了吗？先别合上，会糊。', '……我那本就糊了。'], ['下雨前谷子要收，来帮忙吗？', '帮忙的，也算热身。']],
    offer: '……要再来一次吗？我准备好了。',
  },
};

/** The yards: names, the three right answers, the wrong ones. */
export const YARDS = {
  cards: { shui: '水牌', huo: '火牌', mu: '木牌' }, stones: { mu: '木石', huo: '火石', tu: '土石', jin: '金石', shui: '水石' },
  obstacles: { stove: '旺火炉', shutter: '锈铁门', heap: '土堆' },
  askCard: '{thing}挡着路。用哪张牌？', askNext: '{a}的下一格空着。放哪块？', askBefore: '{a}的前一格空着。放哪块？', leave: '再看看',
  stove: { shui: '嗤——炉子打了个嗝，灭了。', huo: '火更旺了。它以为你来添柴。', mu: '炉子把木牌当零食，嘎嘣脆。' },
  shutter: { huo: '铁皮烤软了，哗啦卷了上去。', shui: '又多了一层锈。门表示感谢。', mu: '木牌弹了回来，门纹丝不动。' },
  heap: { mu: '根须一顶，土堆开成了花坛。', shui: '和成了泥，咕嘟冒了个泡。', huo: '烤得很结实，快能当砖卖了。' },
  right: { huo: '木生火，火石坐稳了，暖烘烘的。', tu: '火生土，土石打了个满意的嗝。', shui: '金生水，水石亮晶晶地坐好了。' },
  wrong: { huo: '火石滚了出来，自己回了架子。', tu: '土石打了个喷嚏，不肯坐这儿。', shui: '水石漏了一地，假装没事。' },
  doneWest: '西院亮了', doneEast: '东院亮了',
};

/** What the player can say: prompt and options, [label, note]. */
export const CHOICES = {
  call: { options: [['师父，我就在您身后。'], ['好，这就走。']] },
  duel: { options: [['来吧。'], ['等我准备一下。']] },
  offer: { options: [['来一场。'], ['下次吧。']] },
  humWhy: { options: [['您问过它们吗？'], ['您自己睡得着吗？']] },
  deal: { prompt: '你想了想，说：', options: [['搬去停车场，对着空地响。', '那边只有车，车不怕吵'], ['夜里九点以后关掉。', '机器也该下班'], ['请它们只唱到九点。', '各让一步，还能听歌']] },
  rest: { prompt: '水温正好。', options: [['歇一会儿'], ['歇到天亮'], ['歇到天黑']] },
  shop: { options: [['拿几张黄符'], ['聊两句']] },
};
/** Said when the answer is "not yet". */
export const NOT_YET = {
  dingxiaohe: ['dingxiaohe|亭子就在那边。我看着表呢。'], mashangdao: ['mashangdao|行，那我再等等电。'], zhuyunshou: ['zhuyunshou|也好，肩膀先放松。'],
  luxiaoman: ['luxiaoman|行。准备时间，也计入统计。'], gaoliang: ['gaoliang|好，我再压一遍腿。'], tiansui: ['tiansui|好。……你肩上没有虫吧？'],
};

/** Waking up after a lost fight. */
export const WAKE = [['|它们累了。你也累了。', '|亭子里水温正好，谁都没说话。'], ['|歇了一觉，花生少了两颗。', '|大家都精神了。'], ['|有谁给你们盖了件外套。', '|口袋里没有名字，只有瓜子。']];
export const WAKE_TEMPLE = ['chu|醒了？粥还热着。', 'chu|不急，它们也刚睡醒。'];

/** Short notices, names of places, prompts of the action button. */
export const WORDS = {
  ride: {
    bike: '得了师父的二八大杠', moto: '得了边三轮', bell: '按铃', horn: '喇叭',
    keys: ['按 R 骑上，再按 R 收回符里', 'T 换一辆，Shift 骑快点'], touch: ['点车子按钮，骑上就走', '旁边的小按钮，换一辆'],
    hall: '馆里推着走', water: '水太深，车不会游泳', steep: '太陡了，走两步吧', narrow: '这儿窄，先下来走',
  },
  keys: ['WASD 走动，拖动鼠标转头', '按住 Shift 跑，E 说话'], touch: ['左边拖动走路，推到底是跑', '右边拖动转头，按钮说话'],
  talk: '说话', rest: '歇脚', look: '看看', use: '用牌', put: '放石头',
  licence: '拿到行山证', paper: '黄符 +{n}', peanut: '花生 +1', ding: '学会定身符', chun: '学会回春符', rested: '大家都精神了', spare: '亭子里压着两张黄符：先用着', met: '{name}来同行了', practice: '没赢，但看懂了几招', grown: '练着练着，长了一级',
  hum: ['嗡', '嗡嗡', '嗡嗡嗡'], count: '（{n}/3）', trouble: '刚才绊了一下，再试一次', edge: '前面是别的山头，归别的道士管',
  places: { town: ['云脚镇', '妖怪到石墩为止，车也请慢行'], pine: ['松径', '花生请拿好'], meadow: ['溪滩草甸', '低头刨地的，请让一让'], bamboo: ['竹林', '夜里有歌'], tea: ['茶山', '捂脸的那位，是害羞'], quarry: ['旧采石场', '石头请先敲一敲'], upstream: ['上溪', '水凉，壳是借的'], stream: ['下溪', '有谁在喊，等等我'], hall: ['满仓馆', '九层之台，起于累土'], temple: ['半山观', '清晨，粥刚好不烫'] },
  seal: '满仓', sealText: '盖上了“满仓”印',
  deals: { move: '芯子搬走了。箱子上压着盆花。', timer: '闹钟调到九点整，走得很准。', song: '小板凳摆好了，第一排有人占座。' },
  repeller: { on: '灰盒子嗡嗡地响，贴着价签。', off: '灰盒子不响了，落了只蜻蜓。' },
  credits: [['第一章 完', '云脚镇，今晚睡得很安静'], ['道士下山', '掌勺：灶蹦　配乐：一台没坏的收音机']],
};
