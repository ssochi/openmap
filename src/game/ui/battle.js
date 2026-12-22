// The battle screen: name plates, the foe's intent, qi, talismans, moves, numbers, the card at the end.
// It keeps its own copy of what is on show: the rules have already played the whole round when the first blow lands.
import { effect, feederOf } from '../data/elements.js';
import { habit, legal, threat } from '../battle/rules.js';
import { need } from '../team.js';
import { element, move, percent, range, reason, species, status, talisman, xpSteps, yaoName } from './data.js';
import { clamp, h } from './dom.js';
import { P, hpClass, project } from './hud.js';
import { badge, brush, face, icon, seal, slip } from './icons.js';
import { Trace } from './trace.js';

const QI = 6;
const bar = (cls = '', lag = null) => { const fill = h('i'); return { el: h(`div.bar${cls}`, {}, lag, fill), fill, lag }; };
const setBar = (b, k) => { for (const e of [b.fill, b.lag]) if (e) e.style.transform = `scaleX(${clamp(k).toFixed(3)})`; };

/** Name, element, level, health and state of whoever stands in front. */
class Plate {
  constructor(foe) {
    this.pic = h('span'); this.name = h('span.cut'); this.el5 = h('span'); this.level = h('small'); this.tag = h('span.chip.state', { hidden: true });
    this.bar = bar('', h('i.lag')); this.hp = h('span');
    this.el = h('div.plate.card', {}, this.pic, h('div.grow', {}, h('div.nm', {}, this.el5, this.name, this.level, this.tag), h('div.hp', {}, this.bar.el, foe ? null : this.hp)));
  }

  set(y) {
    if (this.id !== y.id) { this.id = y.id; this.pic.innerHTML = face(y.id); this.el5.innerHTML = badge(species(y.id).element); }
    this.name.textContent = yaoName(y);
    this.level.textContent = `${y.level} 级`;
    this.health(y);
    this.state(y.status?.kind);
  }

  health(y) {
    const k = y.hp / (y.maxHp || 1);
    setBar(this.bar, k);
    this.bar.el.className = `bar ${hpClass(k)}`;
    this.hp.textContent = `${Math.max(0, Math.round(y.hp))}/${y.maxHp}`;
  }

  /** It was hit: the plate jumps with it. */
  jolt(k = 1) { this.el.animate?.([0, -7, 6, -4, 2, 0].map((x) => ({ transform: `translateX(${x * k}px)` })), { duration: 280, easing: 'ease-out' }); }

  state(kind) {
    this.tag.hidden = !kind;
    if (!kind) return;
    const s = status(kind);
    this.tag.textContent = s.name;
    this.tag.style.background = element(s.element).bg;
  }
}

export class BattleUI {
  constructor(ctx) {
    this.ctx = ctx;
    this.isOpen = false;
    this.known = new Set(); // slips explained since the page was opened
    this.speedNow = ctx.setting('speed') === 2 ? 2 : 1;
    this.tracer = new Trace(ctx);
    /** Optional: (side) => { x, y, z } above the head of the one in front; numbers then rise there. */
    this.locate = null;
    ctx.layers.global = (code) => { if (!this.isOpen || (code !== 'Tab' && code !== 'KeyQ')) return false; this.speed = this.speed === 2 ? 1 : 2; return true; };
  }

  get speed() { return this.speedNow; }
  set speed(v) {
    this.speedNow = v === 2 ? 2 : 1;
    this.ctx.set('speed', this.speedNow);
    if (this.fast) { this.fast.classList.toggle('on', v === 2); this.fastText.textContent = `${this.speedNow}×`; }
  }

  // ---------------------------------------------------------------- opening and closing

  open(state, { foeName = '', canFlee = true, tutorial = null, locate = null } = {}) {
    if (this.isOpen) this.close();
    const { ctx } = this;
    Object.assign(this, { isOpen: true, foeName, canFlee, tutorial, locate, turns: 0, chosen: null, foeIndex: null });
    ctx.root.classList?.add('fighting');
    this.me = new Plate(false); this.foe = new Plate(true);
    this.intent = h('div.chip.intent', { hidden: true });
    this.own = h('div.own.chip', { hidden: true });
    this.habit = h('div.habit', { hidden: true });
    this.beads = Array.from({ length: QI }, () => h('i'));
    this.link = h('span', { title: '上一招的五行' });
    this.fastText = h('span');
    this.fast = h('button.b.fast', { type: 'button', 'aria-label': '战斗速度', onclick: () => { ctx.sfx('ui-move'); this.speed = this.speed === 2 ? 1 : 2; } }, h('span', { html: icon('fast') }), this.fastText);
    this.speed = this.speedNow;
    this.cmd = h('div.cmd');
    this.base = h('div.base.idle', {}, h('div.mine', {}, this.me.el, h('div.qi.card', { title: '炁' }, h('b', {}, '炁', this.link), this.beads)), this.cmd);
    this.cap = h('div.cap.card.go');
    this.nums = h('div.nums');
    this.pool = Array.from({ length: 6 }, () => h('div.num'));
    this.nums.append(...this.pool);
    this.el = h('div.bt.old', {}, h('div.foeside', {}, this.own, this.foe.el, this.habit, this.intent), this.fast, this.base, this.cap, this.nums);
    ctx.root.append(this.el);
    this.sync(state);
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.ctx.root.classList?.remove('fighting');
    this.answer?.({ action: { type: 'move', id: this.view.me.team[this.view.me.active]?.moves?.[0] } }); // nobody may wait for a screen that is gone
    this.tracer.finish?.('ok');
    this.capStop?.();
    this.el.remove();
    this.el = this.fast = null;
  }

  /** Takes over what the rules say now. */
  sync(state) {
    const side = (s) => ({ active: s.active, qi: s.qi, link: s.link, team: s.team.map((y) => ({ ...y })) });
    this.view = { me: side(state.me), foe: side(state.foe) };
    this.me.set(this.front('me')); this.foe.set(this.front('foe'));
    this.showQi(); this.showOwn(); this.showHabit(state); this.showIntent(state.intent, threat(state));
  }

  /** What is special about the one opposite; bright while it is at work. */
  showHabit(state) {
    const { name, text, on, count } = habit(state, 'foe');
    this.habit.hidden = false;
    this.habit.classList.toggle('on', on);
    this.habit.replaceChildren(h('b', { text: count ? `${name} ×${count}` : name }), text);
  }

  front(side) { const s = this.view[side]; return s.team[s.active] ?? s.team[0]; }

  showQi(use = 0) {
    const { qi, link } = this.view.me;
    this.beads.forEach((b, i) => { b.className = i < qi ? (i >= qi - use ? 'on use' : 'on') : ''; });
    if (this.linkNow !== link) { this.linkNow = link; this.link.innerHTML = link ? badge(link) : ''; }
  }

  showOwn() {
    const { team } = this.view.foe;
    this.own.hidden = !this.foeName || (team.length < 2 && this.foeName === species(team[0]?.id).name); // a wild one has its name on the plate already
    this.own.replaceChildren(...[this.foeName, ...(team.length > 1 ? team.map((y) => h(y.hp > 0 ? 'i' : 'i.gone')) : [])].filter(Boolean));
  }

  /** What it is up to, and how much that would hurt: [min, max] or null. */
  showIntent(intent, hurts = null) {
    this.intent.hidden = !intent;
    if (!intent) return;
    const { tells } = species(this.front('foe').id), heavy = intent.weight === 'heavy', about = hurts && Math.round((hurts[0] + hurts[1]) / 2);
    const words = intent.switch ? '想换一只上来' : tells?.[['hit', 'small', 'big', 'change'].indexOf(intent.kind)] ?? (heavy ? '憋着一记大招' : intent.weight === 'change' ? '在打别的主意' : '要扑过来');
    this.intent.className = `chip intent ${heavy ? 'heavy' : ''}`;
    this.intent.replaceChildren(...[intent.element && h('span', { html: badge(intent.element) }), heavy && h('b', { text: '大招' }), h('span', { text: words }), hurts && h('em', { text: about ? `约疼 ${about}` : '动不了' }), intent.talisman && h('span', { html: slip(intent.talisman) }), intent.talisman && h('span', { text: talisman(intent.talisman).name })].filter(Boolean));
  }

  // ---------------------------------------------------------------- choosing

  /** -> choice of the rules. While a fallen one must be replaced only that is asked. */
  choose(state, can) {
    this.answer?.({ action: { type: 'move', id: can.moves[0]?.id } });
    this.sync(state);
    this.turns++;
    const { ctx } = this;
    return new Promise((resolve) => {
      let picked = null, now = can, leaving = null, told = null;
      const layer = { el: this.el };
      const finish = (action) => {
        if (this.answer !== answer) return;
        ctx.sfx('ui-ok');
        answer({ ...(picked && action.type !== 'replace' ? { talisman: picked, ...(picked === 'yin' && action.type === 'move' && move(action.id).element ? { element: feederOf(move(action.id).element) } : {}) } : {}), action });
      };
      const answer = this.answer = (choice) => {
        this.answer = null;
        this.closeSheet?.();
        leaving?.();
        told?.();
        ctx.layers.remove(layer);
        this.base.classList.add('idle');
        this.intent.hidden = true;
        this.showQi();
        resolve(choice);
      };
      if (state.needReplace) {
        this.members(state, can.switches, { title: '谁来接上？', forced: true, pick: (index) => finish({ type: 'replace', index }) });
        return;
      }
      const deny = (why) => { ctx.sfx('bump'); ctx.toast(reason(why), { kind: 'bad', seconds: 1.5 }); };
      const slips = now.talismans.slice(0, 3).map((t, i) => h('button.b', { type: 'button', onclick: () => {
        const at = can.talismans.find((x) => x.id === t.id);
        if (!at.ok) { deny(at.why); return; }
        picked = picked === t.id ? null : t.id;
        ctx.sfx('paw');
        told?.();
        told = null;
        if (picked && !this.known.has(picked)) { this.known.add(picked); told = ctx.toast(talisman(picked).text, { seconds: 2 }); }
        refresh();
      } }, h('span', { html: slip(t.id) }), h('span', {}, talisman(t.id).name.replace(/符$/, ''), ' ', h('span.cost', { text: `${talisman(t.id).qi}炁` })), h('span.kbd', { text: 'ZXC'[i] })));
      const moves = now.moves.map((m, i) => h('button.b', { type: 'button', onclick: () => { const x = now.moves[i]; if (x.ok) finish({ type: 'move', id: x.id }); else deny(x.why); },
        onpointerenter: () => preview(now.moves[i]), onpointerleave: () => preview(null), onfocus: () => preview(now.moves[i]), onblur: () => preview(null) }));
      const preview = (m) => this.showQi((picked ? talisman(picked).qi : 0) + (m?.ok ? m.qi : 0));
      const swap = h('button.b', { type: 'button', onclick: () => {
        if (!now.switches.length) { deny(this.view.me.team.filter((y) => y.hp > 0).length < 2 ? '没有别的伙伴能上' : '被缠住了，换不下来'); return; }
        ctx.sfx('ui-move');
        this.members(state, now.switches, { title: '换谁上？', pick: (index) => finish({ type: 'switch', index }) });
      } }, h('span', { html: icon('swap') }), '换', h('span.kbd', { text: 'R' }));
      const wild = state.kind === 'wild', pct = h('span.pc');
      const pact = wild && h('button.b', { type: 'button', onclick: () => { if (now.catch.ok) finish({ type: 'catch' }); else deny(now.catch.why); } }, h('span', { html: icon('pact') }), '立约', pct, h('span.kbd', { text: 'F' }));
      const leaveText = h('span'), leave = this.canFlee !== false && h('button.b', { type: 'button', onclick: () => {
        if (!now.flee.ok) { deny(now.flee.why); return; }
        if (leaving) { finish({ type: 'flee' }); return; }
        ctx.sfx('ui-move');
        leaveText.textContent = wild ? (now.flee.cost ? '挨一下就走' : '真的走') : '真的认输';
        leave.classList.add('sure');
        const stop = ctx.clock.after(2.4, () => leaving?.());
        leaving = () => { stop(); leaving = null; leave.classList.remove('sure'); leaveText.textContent = wild ? '离开' : '认输'; };
      } }, h('span', { html: icon('leave') }), leaveText, h('span.kbd', { text: 'Esc' }));
      leaveText.textContent = wild ? '离开' : '认输';
      const refresh = () => {
        if (picked) { try { now = legal(state, { talisman: picked }); } catch { now = can; } for (const k of ['catch', 'flee']) if (!can[k].ok) now[k] = can[k]; } else now = can;
        slips.forEach((b, i) => { const t = can.talismans[i]; b.setAttribute('aria-pressed', String(picked === t.id)); b.setAttribute('aria-disabled', String(!t.ok)); });
        moves.forEach((b, i) => {
          const m = now.moves[i], d = move(m.id), dmg = range(m.damage), up = m.effect > 1, down = m.effect < 1;
          b.className = `b${dmg && up ? ' hot' : ''}${tip === 'move' && !picked && i === tipAt ? ' tip' : ''}`;
          b.setAttribute('aria-disabled', String(!m.ok));
          b.title = d.text ?? '';
          b.replaceChildren(h('span', { html: badge(d.element), style: 'display:contents' }), h('span.grow', {},
            h('span.nm', {}, h('span.cut', { text: d.name }), h('span.cost', { 'aria-label': `${m.qi} 炁` }, m.qi ? Array.from({ length: m.qi }, () => h('i')) : h('em', { text: '免炁' }))),
            h('span.dm', {}, dmg ? h('span', { text: dmg }) : h('span.dim', { text: hint(d) }), dmg && up && h('span.up', { text: '克 ▲' }), dmg && down && h('span.down', { text: '被克 ▼' }), dmg && m.link && h('span.fed', { title: '相生，多两成半' }, h('span', { html: icon('link') }), '相生'))),
            h('span.kbd', { text: i + 1 }));
        });
        if (pact) { pact.setAttribute('aria-disabled', String(!now.catch.ok)); pct.textContent = now.catch.chance >= 0.995 ? '必成' : percent(now.catch.chance); pact.classList.toggle('main', now.catch.ok && (tip === 'pact' || now.catch.chance >= 0.5)); pact.classList.toggle('tip', tip === 'pact' && now.catch.ok); }
        swap.setAttribute('aria-disabled', String(!now.switches.length));
        leave && leave.setAttribute('aria-disabled', String(!now.flee.ok));
        this.showIntent(state.intent, threat(state, { talisman: picked }));
        preview(null);
      };
      const tip = this.tutorial === 'pact' ? (can.catch.ok ? 'pact' : 'move') : this.tutorial === 'fight' && this.turns <= 3 ? 'move' : null;
      const tipAt = Math.max(0, can.moves.findIndex((m) => m.ok && m.qi === 1));
      const coach = tip === 'pact' ? '点“立约”，递一道符，问它愿不愿意同行。' : tip === 'move' ? ['点一招就出手。圆点是要花的炁，每回合回两点。', '左上角写着它想干什么、大约多疼。', '记住：▲ 是克，打得重；▼ 是被克，打得轻。'][Math.min(2, this.turns - 1)] : this.turns > 1 ? '' : state.opening === 'chased' ? '被它追上了：头一回合它先动手。' : state.opening === 'ambush' ? '从背后贴上的：你先动手，还多两点炁。' : '';
      const acts = [swap, pact, leave].filter(Boolean);
      this.cmd.replaceChildren(...[slips.length && h('div.slips', {}, slips), h(`div.deck${acts.length === 2 ? '.two' : acts.length === 1 ? '.one' : ''}`, {}, h('div.moves', {}, moves), h('div.acts', {}, acts)), coach && h('div.coach.card', { text: coach })].filter(Boolean));
      refresh();
      this.caption('');
      this.base.classList.remove('idle');
      layer.first = tip === 'pact' ? pact : moves[tipAt];
      layer.back = () => leave && leave.click();
      layer.key = (code) => {
        const n = /^(?:Digit|Numpad)([1-4])$/.exec(code), b = n ? moves[n[1] - 1] : code === 'KeyR' ? swap : code === 'KeyF' ? pact : { KeyZ: slips[0], KeyX: slips[1], KeyC: slips[2] }[code];
        if (b) b.click();
        return !!b;
      };
      ctx.layers.push(layer);
    });
  }

  /** The party as a list over the commands: to change, or to replace a fallen one. */
  members(state, allowed, { title, forced = false, pick }) {
    this.closeSheet?.();
    const { ctx } = this, foe = species(this.front('foe').id).element;
    const close = this.closeSheet = () => { this.closeSheet = null; ctx.layers.remove(layer); el.remove(); };
    const list = state.me.team.map((y, i) => h(`button.b.mate${y.hp > 0 ? '' : '.out'}`, { type: 'button', 'aria-disabled': allowed.includes(i) ? null : 'true', onclick: () => {
      if (allowed.includes(i)) { close(); pick(i); } else { ctx.sfx('bump'); ctx.toast(y.hp > 0 ? '它已经在场上了' : `${yaoName(y)}累了，让它歇着`, { kind: 'bad', seconds: 1.4 }); }
    } }, ...mateParts(y, versus(species(y.id).element, foe), null, y.hp > 0 && i !== state.me.active && state.intent ? hurtsNow(threat(state, { index: i })) : '')));
    const el = h('div.sheet.card', {}, h('h3', {}, title, !forced && h('button.b.flat.round', { type: 'button', 'aria-label': '返回', onclick: () => { ctx.sfx('ui-back'); close(); }, html: icon('back') })), h('div.cols', {}, list));
    this.el.append(el);
    const layer = ctx.layers.push({ el, first: list[allowed[0]], back: forced ? null : close, key: (code) => { const n = /^(?:Digit|Numpad)(\d)$/.exec(code); if (n) list[n[1] - 1]?.click(); return !!n; } });
  }

  // ---------------------------------------------------------------- what happens

  /** Shows one event of the rules. Resolves at once: the stage decides how long things take. */
  show(event) {
    if (!this.isOpen || !event) return Promise.resolve();
    const { type, side } = event, v = this.view[side], y = v && this.front(side), plate = side === 'foe' ? this.foe : this.me, name = y ? yaoName(y) : '';
    const hp = () => { y.hp = event.hp; if (event.maxHp) y.maxHp = event.maxHp; plate.health(y); };
    switch (type) {
      case 'turn': this.intent.hidden = true; break;
      case 'talisman': this.caption(side === 'me' ? `贴一道${talisman(event.id).name}` : `${this.foeName || name}贴了${talisman(event.id).name}`); break;
      case 'move': this.caption(`${name}：${move(event.id).name}！`); break;
      case 'damage': hp(); plate.jolt(event.effect > 1 || event.amount > event.maxHp * 0.3 ? 1.4 : 0.7); this.number(side, `${event.amount}`, event.effect > 1 ? 'hard' : event.effect < 1 ? 'weak' : '', [event.effect > 1 ? '克！' : event.effect < 1 ? '被克' : '', event.link ? '相生' : '', event.hard, event.soft, event.guarded ? '挡住一半' : ''].filter(Boolean).join(' · ')); break;
      case 'tick': hp(); this.number(side, `${event.amount}`, 'weak', y.status ? status(y.status.kind).name : ''); break;
      case 'heal': hp(); if (event.amount > 0) this.number(side, `+${event.amount}`, 'heal'); break;
      case 'status': y.status = { kind: event.kind }; plate.state(event.kind); this.caption(`${name}：${status(event.kind).name}，${status(event.kind).text}`); break;
      case 'statusEnd': y.status = null; plate.state(null); break;
      case 'stunned': this.caption(`${name}动不了`); break;
      case 'link': v.link = event.element; if (side === 'me') this.showQi(); break;
      case 'qi': this.view.me.qi = event.me; this.view.foe.qi = event.foe; this.showQi(); break;
      case 'switch': case 'next': {
        y.status = null;
        v.active = event.index;
        plate.set(this.front(side));
        if (side === 'foe') { this.showOwn(); this.habit.hidden = true; } // its own line comes with the next choice
        this.caption(side === 'me' ? `${yaoName(this.front(side))}，上！` : `${this.foeName ? `${this.foeName}换上` : '又来一只'}${yaoName(this.front(side))}`);
        break;
      }
      case 'faint': y.hp = 0; y.status = null; plate.set(y); if (side === 'foe') this.showOwn(); this.caption(`${name}累了，坐下歇着`); break;
      case 'catchTry': this.caption(`立约 · ${percent(event.chance)}`); break;
      case 'caught': this.caption(`${yaoName(event.yao)}咬走了半张符！`); break;
      case 'flee': this.caption('先走一步'); break;
      case 'habit': case 'text': this.caption(event.text); break;
      default:
    }
    return Promise.resolve();
  }

  caption(text) {
    this.capStop?.();
    if (text) { this.cap.textContent = text; this.capStop = this.ctx.clock.after(2.2, () => this.cap.classList.add('go')); }
    this.cap.classList.toggle('go', !text);
  }

  number(side, text, cls = '', note = '') {
    const e = this.pool.shift(), { width: w, height: hgt } = this.ctx;
    this.pool.push(e);
    let x = w * (side === 'foe' ? 0.63 : 0.34), y = hgt * (side === 'foe' ? 0.33 : 0.47);
    const at = this.locate?.(side), cam = this.ctx.game.camera;
    if (at && cam && project(cam, at.x, at.y, at.z, w, hgt)) { x = clamp(P.x, 50, w - 50); y = clamp(P.y, 90, hgt * 0.7); }
    this.count = ((this.count ?? 0) + 1) % 3;
    const half = Math.max(50, note.length * w * (w < 700 ? 0.027 : 0.009)); // the note stays on the screen
    x = clamp(x + (this.count - 1) * 44, half, w - half);
    e.className = `num ${cls}`;
    e.replaceChildren(...[text, note && h('small', { text: note })].filter(Boolean));
    const at0 = (dy, s) => `translate(${x.toFixed(0)}px,${(y + dy).toFixed(0)}px) translate(-50%,-50%) scale(${s})`;
    e.style.transform = at0(0, 1);
    e.animate?.([{ transform: at0(14, 0.5), opacity: 0 }, { transform: at0(-8, 1.18), opacity: 1, offset: 0.13 }, { transform: at0(-14, 1), opacity: 1, offset: 0.25 }, { transform: at0(-30, 1), opacity: 1, offset: 0.75 }, { transform: at0(-52, 0.95), opacity: 0 }], { duration: 1150 / this.speed, easing: 'ease-out' });
  }

  trace(o) { return this.isOpen ? this.tracer.run(o) : Promise.resolve({ grade: 'ok' }); }
  update(dt) { this.tracer.update(dt); }

  // ---------------------------------------------------------------- afterwards

  /** The card at the end. xp: lines of gainXp(); caught: Yao or { yao, place }; seal: name of a seal to stamp. */
  async result({ outcome, xp = [], caught = null, seal: mark = null, tip = null } = {}) {
    const { ctx } = this, state = ctx.game.state ?? {}, yao = caught?.yao ?? caught;
    if (outcome !== 'fled' && (outcome || xp?.length || yao)) {
      const all = [...(state.party ?? []), ...(state.home ?? [])];
      const lines = (xp ?? []).slice(0, 6).map((line) => {
        const y = all.find((m) => m.uid === line.uid) ?? line.yao, steps = xpSteps(line, y, need), b = bar('.xp'), lv = h('small');
        const put = (level, k) => { lv.textContent = `${level} 级`; setBar(b, k); };
        b.fill.style.transition = 'none';
        put(steps.from.level, steps.from.k);
        const span = steps.to.level - steps.from.level + steps.to.k - steps.from.k;
        const learned = (line.learned ?? []).map((id) => move(id).name);
        const up = steps.to.level > steps.from.level && h('b', { text: '升级！', style: 'visibility:hidden' });
        return { el: h('div.gain', {}, h('span', { html: face(y?.id) }), h('div.grow', {}, h('div.nm', {}, h('span', { text: y ? yaoName(y) : '' }), up, h('span', {}, lv, h('small', { text: ` +${Math.round(line.gained ?? 0)}` }))), b.el, learned.length > 0 && h('p', { text: `学会了：${learned.join('、')}` }))),
          at: (k) => { const p = steps.from.level + steps.from.k + span * k, level = k >= 1 ? steps.to.level : Math.floor(p + 1e-6); put(level, k >= 1 ? steps.to.k : p - level); if (up && level > steps.from.level && up.style.visibility) { up.style.visibility = ''; ctx.sfx('levelup'); } } };
      });
      const title = outcome === 'lost' ? '累了，歇一歇' : yao ? '立约成了' : '赢了';
      this.el?.classList.add('done'); // the plates make room for whoever cheers
      await this.window((close) => {
        if (lines.length) this.stopXp = ctx.clock.run(0.9, (k) => { const e = 1 - (1 - k) ** 2; for (const l of lines) l.at(e); });
        return h('div.result.card', {}, h('h2', { text: title }), h('div', { html: brush() }),
          outcome === 'lost' && h('p', { text: '大家都尽力了。喝口热茶，再来一次。' }),
          tip && h('p.hintline', { text: tip }),
          yao && h('div.newpal', {}, h('span', { html: face(yao.id) }), h('div.grow', {}, h('div.nm', { style: 'display:flex;gap:6px;align-items:center;font-weight:800' }, h('span', { html: badge(species(yao.id).element) }), yaoName(yao), h('span.dim', { text: `${yao.level} 级` })), h('p.dim', { text: (caught?.place ?? ((state.home ?? []).some((m) => m.uid === yao.uid) ? 'home' : 'team')) === 'home' ? '随行的位置满了，它先去半山观等你。' : species(yao.id).yes ?? '半张符它收着，半张你收着。' }))),
          lines.length > 0 && h('div.gains.scroll', {}, lines.map((l) => l.el)),
          h('button.b.main', { type: 'button', onclick: close, text: '好' }));
      }, 'after');
      this.stopXp?.();
    }
    if (mark) await this.stamp(typeof mark === 'string' ? { name: mark } : mark);
  }

  /** The licence with a new seal pressed into it. */
  stamp({ name = '', text = '' } = {}) {
    this.ctx.clock.after(0.7, () => this.ctx.sfx('seal'));
    return this.window((close) => h('div.passport.card', {}, h('h2', { text: '行山证' }), h('div.page', { html: seal('hall') }), h('b', { text: text || `盖上了“${name}”印` }), h('button.b.main', { type: 'button', onclick: close, text: '收好' })));
  }

  window(make, cls = '') {
    const { ctx } = this;
    return new Promise((resolve) => {
      const close = () => { if (!layer) return; ctx.sfx('ui-ok'); ctx.layers.remove(layer); layer = null; el.remove(); resolve(); };
      const el = h(`div.shade.top${cls && `.${cls}`}`, {}, make(close));
      ctx.root.append(el);
      let layer = ctx.layers.push({ el, ok: close, back: close });
    });
  }
}

const DOES = { 灼: '让它慢慢掉气血', 缠: '缠住它', 沉: '让它变慢', 裂: '让它更怕疼', 寒: '让它少回炁', 旺: '自己出手更重', 稳: '自己更经打' };
const hint = (d) => (d.heal ? '自己回气血' : DOES[d.self ?? d.status] ?? '变化');
const hurtsNow = (r) => (r ? `上来先挨约 ${Math.round((r[0] + r[1]) / 2)}` : '');
/** How the elements of two creatures stand to each other, in a word. */
const versus = (mine, theirs) => (effect(mine, theirs) > 1 ? '克 ▲' : effect(theirs, mine) > 1 ? '怕 ▼' : '');

/** The inside of a party button, used by the battle, the picker and the menu. */
export function mateParts(y, note = '', number = null, more = '') {
  const k = y.hp / (y.maxHp || 1), b = bar(hpClass(k) && `.${hpClass(k)}`);
  setBar(b, k);
  const state = y.status && status(y.status.kind);
  return [
    h('span', { html: face(y.id) }),
    h('span.grow', {}, h('span.nm', {}, h('span', { html: badge(species(y.id).element) }), h('span.cut', { text: yaoName(y) })), b.el, h('small', { text: `${y.level} 级　${Math.max(0, y.hp)}/${y.maxHp}` }), more && h('small', { style: 'display:block', text: more })),
    state && h('span.chip.state', { text: state.name, style: `background:${element(state.element).bg}` }),
    note && h('span.chip.note', { text: note }),
    number !== null && h('span.no', { text: number }),
  ].filter(Boolean);
}
