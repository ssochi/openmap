// Speech, choices, phone calls and messages. One at a time: what is asked for meanwhile waits its turn.
import { pages } from './data.js';
import { clamp, h } from './dom.js';
import { icon } from './icons.js';

const SPEED = 38; // characters a second
const PAUSE = { '，': 4, '、': 3, '。': 9, '！': 9, '？': 9, '…': 5, '；': 6, '：': 4 }; // in characters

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
    const kind = `say card${call ? ' call' : ''}${side === 'right' || side === 'me' ? ' right' : ''}${name ? '' : ' note'}`, key = `${kind}|${name}`;
    if (this.box?.key !== key) {
      this.box?.el.remove();
      const shown = h('span'), rest = h('span.rest'), more = h('span.more', { html: icon('next') });
      const el = h('div', { class: kind, role: 'dialog', 'aria-live': 'polite' }, call && h('span.disc', { html: icon('phone') }),
        name && h('span.who', {}, name, call && h('small', { text: '通话中' })), h('p', {}, shown, rest), more);
      this.box = { key, el, shown, rest };
      this.el.append(el);
    }
    const { box } = this;
    box.el.classList.remove('go', 'full');
    box.shown.textContent = '';
    box.rest.textContent = text;
    this.live = { text, n: 0, at: 0, wait: 0, tick: 0 };
    return box;
  }

  finish() { // all letters at once
    const { live, box } = this;
    if (!live) return;
    box.shown.textContent = live.text;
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
        this.el.classList.remove('on');
        this.leave(box);
        resolve();
      };
      this.el.classList.add('on');
      this.layer = this.ctx.layers.push({ el: this.el, ok: () => this.tap(), back: () => this.tap() });
    });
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
    this.el.classList.remove('on', 'ask');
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
      const box = prompt ? this.open({ name, text: prompt }) : null;
      if (box) this.finish();
      box?.el.classList.remove('full');
      const done = (i) => {
        if (!this.picking) return;
        this.picking = false;
        ctx.sfx('ui-ok');
        ctx.layers.remove(layer);
        list.remove();
        this.el.classList.remove('on', 'ask');
        if (box) this.leave(box);
        resolve(i);
      };
      const pick = (i) => { const o = options[i]; if (!o) return; if (o.disabled && !none) { ctx.sfx('bump'); ctx.toast(o.why ?? o.note ?? '现在不行', { kind: 'bad', seconds: 1.4 }); } else done(i); };
      const buttons = options.map((o, i) => h('button.b', { type: 'button', style: `animation-delay:${i * 45}ms`, 'aria-disabled': o.disabled && !none ? 'true' : null, onclick: (e) => { e.stopPropagation(); pick(i); } },
        h('span.kbd', { text: i + 1 }), h('span.grow', {}, o.label, o.note && h('small', { text: o.note }))));
      const list = h('div.opts', {}, buttons);
      this.el.insertBefore(list, box?.el ?? null);
      this.el.classList.add('on', 'ask');
      this.picking = true;
      const layer = ctx.layers.push({ el: this.el, first: buttons[Math.max(0, options.findIndex((o) => !o.disabled))], key: (code) => { const n = /^(?:Digit|Numpad)(\d)$/.exec(code); if (n) pick(Number(n[1]) - 1); return !!n; } });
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
      const el = h('button.b.sms', { type: 'button', onclick: close }, h('span', { html: icon('mail') }), h('span.grow', {}, h('b', { text: from }), text));
      let stop;
      const arm = (seconds) => { stop = ctx.clock.after(seconds, () => { if (ctx.root.classList.contains('in-menu')) arm(3); else close(); }); }; // nobody reads it below the menu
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
    live.n = n;
    if (n >= live.text.length) { this.finish(); return; }
    box.shown.textContent = live.text.slice(0, n);
    box.rest.textContent = live.text.slice(n);
    if (n - live.tick >= 2) { live.tick = n; this.ctx.sfx('type'); }
  }
}
