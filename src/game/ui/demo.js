// Every screen of the interface without the game: /src/game/ui/demo.html?screen=<name>[&touch] (development only).
import { PerspectiveCamera } from 'three';
import { act, createYao, legal, startBattle } from '../battle/rules.js';
import { gainXp } from '../team.js';
import { portrait } from './art.js';
import { sketch, sketches } from './sketch.js';
import { createUI } from './ui.js';

const query = new URLSearchParams(location.search), settings = { quality: 'auto' }, camera = new PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 100);
camera.position.set(0, 2, 8);
const party = ['zaobeng', 'weishan', 'jieke', 'dingdang', 'dengdengta', 'juedun'].map((id, i) => createYao(id, 9 - (i % 4), { uid: `u${i}` }));
party[1].hp = 9; party[2].hp = 22; party[4].hp = 0; party[0].xp = 30; party[2].status = { kind: '灼', turns: 2 };
const state = {
  v: 1, hero: 'mang', party, home: [createYao('dudeng', 7, { uid: 'h0' })], bag: { paper: 7 }, talismans: ['hu', 'lei', 'ding', 'chun'], loadout: ['hu', 'lei', 'ding'],
  seen: { zaobeng: 1, weishan: 1, jieke: 1, dingdang: 1, juedun: 1, dengdengta: 1, dudeng: 1, suisui: 1 }, caught: { zaobeng: 1, weishan: 1, jieke: 1, dingdang: 1, dengdengta: 1, juedun: 1, dudeng: 1 }, seals: [],
};
const game = window.__game = {
  mode: 'field', state, camera, mobile: query.has('touch'), log: [],
  setMode(m) { this.mode = m; }, emit() {}, input: { pressed: () => false },
  store: { setting: (k) => settings[k] ?? null, set: (k, v) => { settings[k] = v; }, exportCode: (s) => btoa(encodeURIComponent(JSON.stringify(s))).slice(0, 900), importCode: () => null, save() {}, clear() {} },
};
// Without a renderer the portrait stands where the living figure would.
const stand = document.createElement('div');
stand.style.cssText = 'position:absolute;z-index:7;display:grid;place-items:center;pointer-events:none';
game.figure = {
  open() { return this; }, hop() { return this; }, turn() {}, hide() { stand.remove(); }, close() { stand.remove(); },
  show(who, r) { stand.replaceChildren(portrait(who.hero ?? who.species, { size: Math.min(r.w, r.h), mood: who.mood === 'happy' ? 'happy' : who.mood === 'calm' ? 'calm' : 'hurt', state: who.unseen ? 'shadow' : '' })); document.querySelector('.dsu').append(stand); this.place(r); },
  place(r) { Object.assign(stand.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` }); },
};
if (query.has('text')) settings.text = Number(query.get('text'));
if (query.has('nogesture')) settings.gesture = false;
const ui = game.ui = createUI({ root: document.getElementById('ui'), isTouch: query.has('touch'), game });
let last = null;
requestAnimationFrame(function tick(t) { requestAnimationFrame(tick); if (!game.manual) ui.update(Math.min(0.1, (t - (last ?? t)) / 1000), camera); last = t; });
const hud = () => ui.hud({ visible: true, objective: '去修理铺找老倪，看看收音机到底哪里坏了', paper: 7, party });
const said = (name) => (v) => { game.log.push([name, v]); return v; };

const foe = (id, level, hp = 1) => { const y = createYao(id, level); y.hp = Math.round(y.maxHp * hp); return y; };
const wild = (id = 'weishan', level = 5, o = {}) => startBattle({ kind: 'wild', me: { team: party, talismans: ['hu', 'lei', 'ding'], paper: 7 }, foe: { team: [foe(id, level, o.hp)] }, seed: 3, sure: o.sure });
const duel = () => startBattle({ kind: 'duel', me: { team: party.slice(0, 4), talismans: ['hu', 'yin', 'ding'], paper: 7 }, foe: { name: '丁小鹤', team: [foe('weishan', 5), foe('dengdengta', 6)], talismans: ['hu'] }, seed: 5 });
async function fight(s, o = {}) {
  game.mode = 'battle';
  ui.battle.open(s, o);
  while (!s.over) {
    let choice = await ui.battle.choose(s, legal(s));
    said('choice')(choice);
    if (choice.action.type === 'catch') { const { grade } = await ui.battle.trace({ chance: legal(s).catch.chance }); choice = { ...choice, action: { type: 'catch', grade } }; said('grade')(grade); }
    for (const e of act(s, choice)) { ui.battle.show(e); await new Promise((r) => setTimeout(r, (['move', 'talisman', 'damage', 'catchTry', 'faint'].includes(e.type) ? 700 : 60) / ui.battle.speed)); }
  }
  await ui.battle.result({ outcome: s.over, xp: s.over === 'lost' ? [] : gainXp(party, s.foe.team, { fought: [0] }), caught: s.over === 'caught' ? s.foe.team[0] : null }).then(said('result'));
  ui.battle.close();
  game.mode = 'field';
}
const long = '收音机没坏。我听了一上午，沙沙声是从山里来的，一阵一阵，像有人在竹林那头按着一只大蚊子不让它飞。你去看看，顺便帮我捎两根竹子回来。';

const screens = {
  loading: () => ui.loading('种下松林、竹林和茶树…', 0.55),
  title: () => { game.mode = 'title'; ui.title({ hasSave: false }).then(said('title')); },
  titleSave: () => { game.mode = 'title'; ui.title({ hasSave: true }).then(said('title')); },
  heroes: () => { game.mode = 'title'; ui.title({ hasSave: true }).then(said('title')); [...document.querySelectorAll('.title .line')].find((b) => /从头开始/.test(b.textContent)).click(); },
  paste: () => { game.mode = 'title'; ui.title({ hasSave: false }).then(said('title')); [...document.querySelectorAll('.title .line')].pop().click(); },
  chapter: () => { game.mode = 'cut'; ui.banner('第一章 完', '云脚镇，今晚睡得很安静'); },
  credits: () => { game.mode = 'cut'; ui.banner('道士下山', '掌勺：灶蹦　配乐：一台没坏的收音机'); },
  nap: () => { game.engine = {}; ui.loading('磨墨…', 1); ui.hideLoading(); game.engine.onSleep(true); },
  fatal: () => ui.fatal(new Error('画面中断了（显存不足或显卡重置）。进度已经保存，请重新打开页面。')),
  hud: () => { hud(); ui.toast('得到黄符 5 张', { kind: 'item', seconds: 60 }); ui.toast('灶蹦学会了大火收汁', { kind: 'good', seconds: 60 }); ui.banner('旧采石场', '叮当雀 · 犟墩牛'); ui.anchor('a', { x: -1.2, y: 1.6, z: 0 }, { icon: '!', tone: 'alert', text: '犟墩牛 7 级' }); ui.anchor('b', { x: 1.3, y: 1.2, z: 0 }, { icon: '?', text: '老倪' }); ui.anchor('c', { x: 0.2, y: 2.6, z: -6 }, { icon: 'zzz', tone: 'quiet' }); ui.anchor('d', { x: 0, y: 0.4, z: 2 }, { icon: '♪', tone: 'calm' }); ui.anchor('e', { x: 0, y: 2, z: 20 }, { icon: '!' }); },
  say: () => { hud(); game.mode = 'talk'; ui.say({ name: '老倪', text: long }).then(said('say')); },
  call: () => { hud(); game.mode = 'talk'; ui.phone({ from: '师父', text: '收音机坏了，下山修一下。不急。顺便，把行山证考了。' }).then(said('phone')); },
  sms: () => { hud(); ui.phone({ from: '师父', text: '竹林在镇子南边，过了草坡就是。看见牛别招惹它。' }).then(said('phone')); },
  choose: () => { game.mode = 'talk'; ui.choose({ name: '罗婶', prompt: '机器是我装的，可我也没想到会吵成这样……你说怎么办？', options: [{ label: '先关掉，大家坐下来说', note: '听一听妖怪们怎么讲' }, { label: '换个地方装，离竹林远一点' }, { label: '交给我处理', note: '还没有学会定身符', disabled: true }] }).then(said('choose')); },
  pick: () => { game.mode = 'talk'; ui.pick({ party, count: 3, foe: { name: '田穗', team: [foe('wulian', 8), foe('dingdang', 8), foe('suisui', 10)] }, title: '馆主战：选三只上场' }).then(said('pick')); },
  party: () => ui.menu.open('party').then(said('menu')),
  book: () => ui.menu.open('book').then(said('menu')),
  talismans: () => ui.menu.open('talismans').then(said('menu')),
  settings: () => ui.menu.open('settings').then(said('menu')),
  member: () => { ui.menu.open('party').then(said('menu')); ui.menu.enter(); },
  swap: () => { ui.menu.open('party').then(said('menu')); ui.menu.lift(); },
  leaf: () => { ui.menu.open('book').then(said('menu')); ui.menu.unfold(); },
  unseen: () => { ui.menu.at.book = 'wulian'; ui.menu.open('book').then(said('menu')); },
  nobody: () => { state.party = []; state.home = []; ui.menu.open('party').then(said('menu')); },
  code: () => { ui.menu.open('settings').then(said('menu')); ui.menu.saving = 'out'; ui.menu.draw(); },
  clear: () => { ui.menu.open('settings').then(said('menu')); ui.menu.saving = 'clear'; ui.menu.draw(); },
  fight: () => fight(wild('weishan', 5), { tutorial: 'fight' }),
  pact: () => fight(wild('weishan', 4, { sure: true, hp: 0.4 }), { tutorial: 'pact' }),
  battle: () => fight(wild('juedun', 7)),
  long: () => { const s = wild('juedun', 9, { hp: 0.7 }), y = s.me.team[0]; s.me.team[0] = { ...foe('jieke', 12), uid: y.uid, moves: ['duanxi', 'shaoyu'] }; s.me.qi = 2; s.me.link = '木'; s.me.team[0].status = { kind: '灼', turns: 2 }; s.foe.team[0].status = { kind: '沉', turns: 2 }; return fight(s); },
  duel: () => fight(duel(), { foeName: '丁小鹤', canFlee: true }),
  replace: () => { const s = wild(); party[0].hp = 0; s.needReplace = true; ui.battle.open(s); ui.battle.choose(s, { ...legal(s) }).then(said('replace')); },
  trace: () => { ui.battle.open(wild()); ui.battle.trace({ chance: 0.62 }).then(said('trace')); },
  won: () => { ui.battle.open(wild()); ui.battle.result({ outcome: 'caught', xp: gainXp(party, [foe('juedun', 9), foe('juedun', 9)], { fought: [0, 1] }), caught: foe('weishan', 5) }).then(said('result')); },
  learned: () => { ui.battle.open(wild()); ui.battle.result({ outcome: 'won', xp: gainXp(party.slice(0, 3), [foe('juedun', 9), foe('juedun', 9)], { fought: [0, 1] }).map((l, i) => (i ? l : { ...l, learned: ['shaoyu'] })) }).then(said('result')); },
  lost: () => { ui.battle.open(wild()); ui.battle.result({ outcome: 'lost', tip: '犟墩牛怕木。让尾扇鼠上去试试。' }).then(said('result')); },
  seal: () => ui.stamp({ name: '满仓' }).then(said('seal')),
  numbers: () => { ui.battle.open(wild()); const s = ui.battle; s.show({ type: 'damage', side: 'foe', amount: 38, effect: 1.5, link: true, hp: 5, maxHp: 40 }); s.show({ type: 'damage', side: 'me', amount: 7, effect: 0.7, hp: 20, maxHp: 57 }); s.show({ type: 'heal', side: 'me', amount: 17, hp: 37 }); s.show({ type: 'status', side: 'foe', kind: '缠' }); },
};
for (const name of sketches) screens[`x-${name}`] = () => sketch(name); // the design of what is not rebuilt yet
export const names = Object.keys(screens);
window.__screens = names;
screens[query.get('screen') ?? 'hud']?.();
