// The course of chapter one as data (docs/daoshi/design.md, section 8): steps, the matches of the people, the two small
// yards, walks of the townspeople. What is said is in lines.js, what happens in story/steps.js.
import { HALL, PAVILIONS, PEOPLE, SPOTS, SQUARE } from './places.js';

const H = Math.PI / 2;
const at = (p, dx = 0, dz = 0, yaw = p.yaw ?? 0) => [p.x + dx, p.z + dz, yaw];

/**
 * The steps in order. goal: objective on screen, or { flag: text, …, or: text }: the first whose flag is not set yet.
 * hour: light when the step begins. hints: messages of the master after 90 s without progress. from: how jump() starts
 * the step: place [x, z, yaw], party [[species, level], …], and what one has by then on top of the steps before.
 */
export const STEPS = [
  { id: 'start', hour: 7, goal: '出门看看', hints: ['不急。门就在你前面。'],
    from: { pos: at(SPOTS.start), party: [['zaobeng', 5]], paper: 3, talismans: ['hu', 'lei'] } },
  { id: 'firstFight', hour: 7.3, goal: '沿石阶下山', hints: ['石阶只有一条，往下就是。', '不急。走累了就看看山。'], from: { pos: at(SPOTS.start) } },
  { id: 'firstPact', hour: 7.8, goal: '接着往下走', hints: ['它就在石阶边上，抱着花生壳。', '不急。它跑得没你想的快。'], from: { pos: at(SPOTS.firstFight, -2, 7, -H) } },
  { id: 'bridge', hour: 8.6, goal: '下到石桥，见见丁小鹤', hints: ['桥头那个孩子，等你切磋呢。', '石阶走到底，就是桥。', '顺便，亭子里的热水可以泡脚。'],
    from: { pos: at(SPOTS.firstPact, -4, 3, -H), party: [['zaobeng', 6], ['weishan', 4]] } },
  { id: 'parcel', hour: 10, goal: '去快递驿站取件', hints: ['驿站在主街西头，蓝招牌。', '取件报我名字，别报我电话。'],
    from: { pos: at(PEOPLE.dingxiaohe, 3, 3, 0.7), party: [['zaobeng', 7], ['weishan', 5]], flags: { duel_dingxiaohe: 'win' }, rest: 'bridge' } },
  { id: 'radio', hour: 12, goal: '把收音机拿给老倪', hints: ['老倪的铺子，在驿站斜对面。', '他要是说没坏，那就是没坏。'],
    from: { pos: at(PEOPLE.xiaoyu, 3, 3, H), paper: 12, flags: { licence: true, bike: true, ride: 'bike' } } },
  { id: 'bamboo', hour: 14.4, goal: '跟着嗡嗡声，找到它', hints: ['声音在镇子南边，竹林里。', '出镇子往南，过了草坡就是。', '越近越响。不响就回头。'],
    from: { pos: at(PEOPLE.laoni, 4, -4, 0.6), party: [['zaobeng', 7], ['weishan', 6]], flags: { radio: true } } },
  { id: 'explore', hour: 16.2, goal: { three: '再认识一位伙伴，凑满三位', or: '去篮球场边找陆小满' },
    hints: { three: ['溪滩草甸有水里的，茶山有土里的。', '采石场的石头，敲一敲再捡。', '黄符没了，就去便利店门口。'], or: ['球场在主街东边，她在边上数格子。', '切磋前先歇脚，顺便吃点东西。'] },
    from: { pos: at(SPOTS.bambooClearing, 3, -3, 2.6), party: [['zaobeng', 8], ['weishan', 7]], talismans: ['hu', 'lei', 'ding'], flags: { deal: 'song', moto: true, ride: 'moto' } } },
  { id: 'hall', hour: 17.7, goal: { hallMet: '去满仓馆，有大粮仓的那边', west: '西院：给三样东西找克星', east: '东院：把五块石头排成圈', duel_gaoliang: '和高粱切磋', or: '和田老师切磋' },
    hints: {
      hallMet: ['满仓馆在镇子东头，看见粮仓就到了。', '进门先跟高粱打个招呼。'], west: ['水浇火，火化铁，根破土。顺便，别搞反。', '西院在进门的左手边。'], east: ['木生火，火生土，土生金，金生水。', '东院在进门的右手边。'],
      duel_gaoliang: ['土怕木，金怕火。换着上。'], or: ['田老师压阵的也是土。土怕木。', '打不过就歇歇。她等得起，她是老师。'],
    },
    from: { pos: [HALL.gate.x, HALL.gate.z + 3.5, Math.PI], party: [['zaobeng', 9], ['weishan', 9], ['jieke', 9]], paper: 8, flags: { three: true, duel_luxiaoman: 'win' }, rest: 'square' } },
  { id: 'seal', hour: 18.3, goal: '请田老师盖印', hints: ['证递过去就行。她手很稳。'],
    from: { pos: [HALL.arena.x - 4, HALL.arena.z + 2, H], party: [['zaobeng', 10], ['weishan', 10], ['jieke', 9]], flags: { west: true, east: true, duel_gaoliang: 'win', duel_tiansui: 'win' } } },
  { id: 'free', hour: 19.8, goal: '想去哪儿，就去哪儿', hints: null,
    from: { pos: [HALL.gate.x, HALL.gate.z + 4, 0], party: [['zaobeng2', 11], ['weishan', 10], ['jieke', 10]], talismans: ['hu', 'lei', 'ding', 'chun'], flags: { mancang: true, end: true }, seals: ['mancang'] } },
];
export const STEP = Object.fromEntries(STEPS.map((s, i) => [s.id, { ...s, index: i }]));

/** Matches. team: [species, level]; first: steps before this one they do not offer it; choose: how many the player sends. */
export const DUELS = {
  dingxiaohe: { team: [['weishan', 5]], choose: 0, first: 'bridge' },
  mashangdao: { team: [['dingdang', 7]], choose: 3, first: 'parcel' },
  zhuyunshou: { team: [['wulian', 7]], talismans: ['hu'], choose: 3, first: 'parcel' },
  luxiaoman: { team: [['dingdang', 7], ['jieke', 8]], choose: 3, first: 'explore' },
  gaoliang: { team: [['wulian', 8], ['dingdang', 8]], choose: 3, first: 'hall', place: HALL.arena },
  tiansui: { team: [['wulian', 8], ['dingdang', 8], ['suisui', 10]], talismans: ['hu'], choose: 3, first: 'hall', place: HALL.arena, music: 'master' },
};
/** The yaoguai around the repeller, and the two that let off steam. */
export const SULKERS = ['wulian', 'juedun', 'weishan'];
export const SULK = [['wulian', 6], ['juedun', 7]];
/** Three ways to settle it; all of them are right. */
export const DEALS = ['move', 'timer', 'song'];

/** West yard: what stands there and the card it fears. */
export const OBSTACLES = [{ id: 'stove', card: 'shui' }, { id: 'shutter', card: 'huo' }, { id: 'heap', card: 'mu' }].map((o, i) => ({ ...o, x: HALL.west.x - 4 + i * 3.7, z: HALL.west.z - 2.2 }));
export const CARDS = ['shui', 'huo', 'mu'];
/** East yard: five seats in the order in which one element feeds the next, clockwise from the north. */
export const SEATS = ['mu', 'huo', 'tu', 'jin', 'shui'].map((id, i) => ({ id, given: id === 'mu' || id === 'jin', x: HALL.east.x + Math.sin((i / 5) * 2 * Math.PI) * 2.9, z: HALL.east.z - Math.cos((i / 5) * 2 * Math.PI) * 2.9 }));

/** Free paper: Granny Mo fills up to `gift`; peanuts buy `swap` more; an empty bag finds `spare` in a pavilion. */
export const PAPER = { gift: 5, swap: 5, spare: 2, parcel: 10 };

/** What people do when nobody talks to them: [animation, seconds] in turn, or a round to walk. */
export const HABITS = {
  chu: [['idle', 9], ['think', 4], ['stretch', 5]], dingxiaohe: [['write', 60]], xiaoyu: [['idle', 6], ['phone', 6]], qingji: [['idle', 5], ['happy', 1.6]],
  laoni: [['think', 6], ['idle', 5]], luoshen: [['idle', 7], ['think', 4]], xiaozhou: [['idle', 6], ['think', 5], ['stretch', 4]], monainai: [['write', 60]],
  zhuyunshou: [['stretch', 12], ['idle', 3]], tianapo: [['idle', 8], ['talk', 3]], luxiaoman: [['think', 5], ['phone', 6]], mashangdao: [['phone', 6], ['idle', 3], ['stretch', 4]],
  gaoliang: [['stretch', 8], ['idle', 3], ['think', 3]], tiansui: [['stretch', 11], ['idle', 4]],
};
/** Townspeople without words. walk: a line they go up and down; else a place, and whom they face. */
export const FOLK = {
  folk1: { x: SQUARE.x + 8, z: SQUARE.z - 3, yaw: H, habit: [['talk', 5], ['idle', 4]] },
  folk2: { x: SQUARE.x + 9.6, z: SQUARE.z - 3, yaw: -H, habit: [['idle', 4], ['talk', 5]] },
  folk3: { walk: [[-34, 36.6], [6, 36.6]] },
  folk4: { walk: [[8.5, 14], [5, -4], [1, -14]] },
  folk5: { x: 4.6, z: 36.4, yaw: 0, habit: [['phone', 9], ['idle', 3]] },
  folk6: { x: PEOPLE.zhuyunshou.x - 2.4, z: PEOPLE.zhuyunshou.z - 1.2, yaw: 0, habit: [['idle', 3], ['stretch', 12]] },
};

/** Seats in the stands: who, which stand, metres along it, row. */
export const CROWD = [
  ['folk1', 0, -4.6, 0], ['folk2', 0, -3.2, 1], ['folk3', 0, 1, 0], ['folk4', 0, 4, 1], ['tianapo', 0, -0.8, 1], ['dingxiaohe', 0, 2.4, 0],
  ['folk5', 1, -4, 1], ['folk6', 1, -1.4, 0], ['laoni', 1, 1.2, 1], ['luxiaoman', 1, 3, 0], ['zhuyunshou', 1, 4.8, 1], ['luoshen', 1, -2.6, 0],
];
export const PAVILION = Object.fromEntries(PAVILIONS.map((p) => [p.id, p]));
