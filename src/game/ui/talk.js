// Speech, choices, phone calls and messages. One at a time: what is asked for meanwhile waits its turn.
import { pages } from './data.js';
import { clamp, h } from './dom.js';
import { icon } from './icons.js';
import { key, pic, strip } from './kit.js';
import { piece, rich, whose } from './words.js';

export const TALK_CSS = `
.talk { position: absolute; inset: 0; z-index: 7; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; padding: 0 calc(var(--sr) + 12u) calc(var(--sb) + 20u) calc(var(--sl) + 12u); }
.talk.on { pointer-events: auto; cursor: pointer; }
/* the capsule: low, dark, round ends; the picture stays the picture */
.say { position: relative; width: 100%; max-width: 640u; min-height: 98u; padding: 14u 26u 20u 30u; border-radius: 36u; background: rgba(27,28,32,.8); box-shadow: inset 0 0 0 1px var(--line), 0 0 34u rgba(20,21,26,.28); animation: k-rise .17s var(--out); transition: opacity .13s; }
.say.go { opacity: 0; }
.say .who { display: flex; align-items: baseline; gap: 10u; margin-bottom: 3u; font: 700 17t/1.3 var(--ui-title); color: var(--gold); }
.say p { font-size: 19t; line-height: 1.6; min-height: 2.6em; text-wrap: pretty; } .say .rest { opacity: 0; }
.say b { font-weight: inherit; } .say .gold { color: var(--gold); } .say .mint { color: var(--mint); }
.say .more { position: absolute; left: 50%; bottom: 3u; margin-left: -13u; display: flex; align-items: center; gap: 6u; color: var(--gold); opacity: 0; } .say .more .ico { width: 26u; height: 20u; stroke-width: 2.600; }
.say.full .more { opacity: 1; animation: k-bob .9s ease-in-out infinite; }
/* nobody speaks: words in the lower middle of the picture on a breath of shade */
.say.note { max-width: none; width: calc(100% + 24u); min-height: 0; margin-bottom: 14u; padding: 26u 34u 32u; border-radius: 0; box-shadow: none; text-align: center; background: linear-gradient(transparent, rgba(27,28,32,.72) 24%, rgba(27,28,32,.72) 76%, transparent); } .say.note p { min-height: 0; text-shadow: 0 1u 5u rgba(20,20,24,.8); }
/* a call: the face of the other one, rings when it comes in, a voice that moves while there are words */
.say.call { padding-left: 106u; } .say.call .disc { position: absolute; left: 12u; top: -14u; width: 82u; height: 82u; border-radius: 50%; background: #2c4b48; box-shadow: 0 0 0 2px var(--mint), 0 0 0 5u rgba(27,28,32,.8); } .say.call .disc .pt { width: 100%; height: 100%; }
.say.call .disc::before, .say.call .disc::after { content: ''; position: absolute; inset: 0; border-radius: 50%; border: 2px solid var(--mint); opacity: 0; animation: k-ring .8s 2 var(--out); } .say.call .disc::after { animation-delay: .22s; }
@keyframes k-ring { from { opacity: .9; } to { opacity: 0; transform: scale(1.7); } }
.say.call .who { color: var(--ivory); } .say.call .who small { font: 500 13t/1.4 var(--ui-text); color: var(--mint); }
.wave { display: inline-flex; align-items: center; gap: 2.5u; height: 14u; align-self: center; color: var(--mint); } .wave i { width: 2.5u; height: 100%; border-radius: 2u; background: currentColor; transform: scaleY(.25); animation: k-voice .32s ease-in-out infinite alternate; } .wave i:nth-child(2n) { animation-duration: .23s; } .wave i:nth-child(3n) { animation-duration: .41s; } .say.full .wave i { animation: none; }
@keyframes k-voice { to { transform: scaleY(1); } }
/* answers: dark lines above the capsule, on the side of the thumb */
.opts { display: flex; flex-direction: column; gap: 11u; width: min(290u, 74%); margin: 0 8u 20u auto; cursor: default; }
.talk .opts { max-width: 100%; } .opts .b { animation: k-right .18s var(--out) backwards; min-height: 52u; font-size: 18t; padding: 8u 20u 9u; }
.talk.ask .opts:last-child { margin: 0 auto 8vh; }
/* a message: slides in on top, nobody has to stop */
.sms { position: relative; order: -1; display: flex; align-items: center; gap: 11u; width: max-content; max-width: min(440u, calc(100vw - 24u)); margin: 0 auto 6u; padding: 9u 28u 10u 10u; border-radius: 32u; background: var(--pane); box-shadow: inset 0 0 0 1px var(--line), 0 0 26u rgba(20,21,26,.3); font-size: 16t; line-height: 1.42; animation: k-drop .24s var(--pop); transition: opacity .2s, transform .2s; }
.sms.go { opacity: 0; transform: translateY(-12u); } .talking .sms, .fighting .sms { opacity: 0; pointer-events: none; } .sms .disc { position: relative; width: 48u; height: 48u; border-radius: 50%; background: #2c4b48; box-shadow: 0 0 0 1.5px var(--mint); flex: none; } .sms .disc .pt { width: 100%; height: 100%; }
.sms b { display: block; font: 700 14t/1.4 var(--ui-title); color: var(--mint); }
@keyframes k-drop { from { opacity: 0; transform: translateY(-26u); } }
@media (min-width: 1000px) and (min-height: 600px) { .talk { padding-bottom: 38u; } .say { max-width: 760u; min-height: 116u; padding: 17u 44u 24u; border-radius: 46u; } .say p { font-size: 22t; min-height: 2.1em; } .say .who { font-size: 20t; } .say.call { padding-left: 138u; } .say.call .disc { left: 20u; top: -20u; width: 104u; height: 104u; }
  .opts { width: 340u; margin: 0 calc(50% - 440u) 20u auto; } .say .more { margin-left: -28u; } }
@media (orientation: landscape) and (max-height: 480px) { .talk { padding-bottom: calc(var(--sb) + 10u); } .say { max-width: 600u; min-height: 80u; padding: 9u 28u 16u; border-radius: 32u; } .say p { font-size: 17t; line-height: 1.5; min-height: 2em; } .say .who { font-size: 15t; margin-bottom: 1u; } .say.call { padding-left: 104u; } .say.call .disc { width: 78u; height: 78u; }
  .opts { width: 270u; gap: 9u; margin: 0 max(0px, calc(50% - 370u)) 11u auto; } .opts .b { min-height: 45u; font-size: 16t; padding: 5u 18u 6u; } }
`;

const SPEED = 38; // characters a second
const PAUSE = { '，': 4, '、': 3, '。': 9, '！': 9, '？': 9, '…': 5, '；': 6, '：': 4 }; // in characters

/** The face of whoever is on the phone, or a receiver for a stranger. */
const disc = (name) => { const id = whose(name); return h('span.disc', {}, id ? pic(id, 82) : h('span', { html: icon('phone') })); };

export class Talk {
  constructor(ctx) {
    this.ctx = ctx;
    this.el = h('div.talk', { onclick: () => this.tap() });
    ctx.root.append(this.el);
    this.queue = Promise.resolve();
    this.box = null; // the speech box on screen, kept for a moment so that the next line does not blink
    this.live = null; // { full, shown, wait, done } while letters appear
  }

  get busy() { return this.el.classList.contains('on'); }

  show(on, ask = false) { this.el.classList.toggle('on', on); this.el.classList.toggle('ask', ask); this.ctx.root.classList.toggle('talking', on); }

  /** Runs `job` when everything before it is over; a job that fails does not stop the ones behind it. */
  line(job) {
    const run = this.queue.then(job);
    this.queue = run.catch(() => {});
    return run;
  }

  say({ name = '', text = '', side = 'left' } = {}) {
    return this.line(async () => { for (const page of this.pages(text)) await this.speak({ name, text: page, side }); });
  }

  phone({ from = '', text = '', kind } = {}) {
    if ((kind ?? (this.ctx.game.mode === 'field' ? 'message' : 'call')) === 'message') return this.message({ from, text });
    return this.line(async () => {
      this.ctx.sfx('phone');
      for (const page of this.pages(text)) await this.speak({ name: from, text: page, call: true });
    });
  }

  pages(text) { return pages(text, innerWidth < innerHeight && innerWidth < 600 ? 66 : 88); }

  /** Puts the box up (or takes over the one that is still there) and starts the letters. */
  open({ name, text, side, call }) {
    this.cancelClose?.();
    this.cancelClose = null;
    const kind = `say${call ? ' call' : ''}${side === 'right' || side === 'me' ? ' right' : ''}${name ? '' : ' note'}`, id = `${kind}|${name}`;
    if (this.box?.key !== id) {
      this.box?.el.remove();
      const shown = h('span'), rest = h('span.rest'), more = h('span.more', {}, h('span', { html: icon('next') }), key('E'));
      const el = h('div', { class: kind, role: 'dialog', 'aria-live': 'polite' }, call && disc(name),
        name && h('span.who', {}, name, call && [h('small', { text: '通话中' }), h('span.wave', {}, Array.from({ length: 7 }, () => h('i')))]), h('p', {}, shown, rest), more);
      this.box = { key: id, el, shown, rest };
      this.el.append(el);
    }
    const { box } = this;
    box.el.classList.remove('go', 'full');
    box.shown.replaceChildren();
    box.rest.textContent = text;
    this.live = { text, rich: rich(text), n: 0, at: 0, wait: 0, tick: 0 };
    return box;
  }

  /** The letters from..to go on the end of what is there, the words that matter in their colour. */
  write(from, to) {
    const { live: { rich: list }, box: { shown } } = this;
    for (const p of piece(list, from, to)) {
      if (!p.tone) shown.append(p.text);
      else if (shown.lastChild?.className === p.tone && !this.fresh(from, list)) shown.lastChild.append(p.text);
      else shown.append(h(`b.${p.tone}`, { text: p.text }));
    }
  }
  /** Does one of the pieces begin at this letter? */
  fresh(at, list) { let n = 0; for (const p of list) { if (n === at) return true; n += p.text.length; } return false; }

  finish() { // all letters at once
    const { live, box } = this;
    if (!live) return;
    this.write(live.n, live.text.length);
    box.rest.textContent = '';
    this.live = null;
    box.el.classList.add('full');
  }

  speak(line) {
    return new Promise((resolve) => {
      const box = this.open(line);
      this.next = () => {
        this.ctx.layers.remove(this.layer);
        this.next = this.layer = null;
        this.show(false);
        this.leave(box);
        resolve();
      };
      this.show(true);
      this.layer = this.ctx.layers.push({ el: this.el, ok: () => this.tap(), back: () => this.tap() });
    });
  }

  /** The box of the line before, if it is still up. */
  keep() {
    if (!this.box) return null;
    this.cancelClose?.();
    this.cancelClose = null;
    this.box.el.classList.remove('go');
    return this.box;
  }

  leave(box) {
    this.cancelClose?.();
    this.cancelClose = this.ctx.clock.after(0.09, () => {
      box.el.classList.add('go');
      this.cancelClose = this.ctx.clock.after(0.14, () => { box.el.remove(); if (this.box === box) this.box = null; });
    });
  }

  /** Drops everything: nobody waits for an answer any more. */
  reset() {
    this.cancelClose?.();
    this.cancelClose = this.next = this.live = this.box = null;
    this.picking = false;
    this.queue = Promise.resolve();
    for (const layer of [...this.ctx.layers.stack]) if (layer.el === this.el) this.ctx.layers.remove(layer);
    this.layer = null;
    this.show(false);
    this.el.replaceChildren();
    this.closeMessage?.();
  }

  tap() {
    if (!this.next) return;
    if (this.live) this.finish(); else { this.ctx.sfx('ui-move'); this.next(); }
  }

  choose({ prompt = '', name = '', options = [] } = {}) {
    if (!options.length) return Promise.resolve(0);
    return this.line(() => new Promise((resolve) => {
      const { ctx } = this, none = options.every((o) => o.disabled); // never a question without an answer
      const box = prompt ? this.open({ name, text: prompt }) : this.keep(); // without words of its own it belongs to what was just said
      if (prompt) this.finish();
      box?.el.classList.remove('full');
      const done = (i) => {
        if (!this.picking) return;
        this.picking = false;
        ctx.sfx('ui-ok');
        ctx.layers.remove(layer);
        list.remove();
        this.show(false);
        if (box) this.leave(box);
        resolve(i);
      };
      const pick = (i) => { const o = options[i]; if (!o) return; if (o.disabled && !none) { ctx.sfx('bump'); ctx.toast(o.why ?? o.note ?? '现在不行', { kind: 'bad', seconds: 1.4 }); } else done(i); };
      const buttons = options.map((o, i) => strip({ label: o.label, note: o.note, hint: i < 9 ? String(i + 1) : '', disabled: o.disabled && !none, style: `animation-delay:${i * 25}ms`, onclick: (e) => { e.stopPropagation(); pick(i); } }));
      const list = h('div.opts', {}, buttons), since = ctx.clock.time;
      this.el.insertBefore(list, box?.el ?? null);
      this.show(true, true);
      this.picking = true;
      const layer = ctx.layers.push({ el: this.el, framed: true, ready: () => ctx.clock.time - since > 0.2, first: buttons[Math.max(0, options.findIndex((o) => !o.disabled))], key: (code) => { const n = /^(?:Digit|Numpad)(\d)$/.exec(code); if (n) pick(Number(n[1]) - 1); return !!n; } });
    }));
  }

  /** A message slides in on top and goes by itself; a tap sends it away sooner. */
  message({ from, text }) {
    const { ctx } = this;
    return new Promise((resolve) => {
      this.closeMessage?.();
      ctx.sfx('phone');
      const close = this.closeMessage = () => {
        if (this.closeMessage === close) this.closeMessage = null;
        stop();
        el.classList.add('go');
        ctx.clock.after(0.25, () => el.remove());
        resolve();
      };
      const el = h('button.b.sms', { type: 'button', onclick: close }, disc(from), h('span.grow', {}, h('b', { text: from }), text));
      let stop;
      const arm = (seconds) => { stop = ctx.clock.after(seconds, () => { if (['in-menu', 'talking', 'fighting'].some((c) => ctx.root.classList.contains(c))) arm(3); else close(); }); }; // nobody reads it below the menu, in a match or while somebody speaks
      arm(clamp(2.5 + text.length * 0.11, 4, 11));
      ctx.notes.prepend(el);
    });
  }

  update(dt) {
    const { live, box } = this;
    if (!live) return;
    live.at += dt * SPEED * (this.ctx.speech ?? 1);
    let n = live.n;
    while (n < live.text.length && live.at >= 1 + live.wait) { live.at -= 1 + live.wait; live.wait = PAUSE[live.text[n]] ?? 0; n++; }
    if (n === live.n) return;
    if (n >= live.text.length) { this.finish(); return; }
    this.write(live.n, n);
    live.n = n;
    box.rest.textContent = live.text.slice(n);
    if (n - live.tick >= 2) { live.tick = n; this.ctx.sfx('type'); }
  }
}
