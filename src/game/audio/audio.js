// All sound of the game (docs/daoshi/contract.md, "声音"), synthesised with WebAudio: no files, no fetch, no worklets.
//   score.js  the pieces as notes      synth.js  the instruments      sfx.js  the effects      audio.js  what plays when
// Nothing here throws: without an AudioContext, blocked or broken, the game is silent. The context sleeps while the page
// is hidden. Notes are scheduled from update(), a moment ahead.
import { compose, radioTune } from './score.js';
import { playSfx } from './sfx.js';
import { Synth } from './synth.js';

const AHEAD = 0.45, LATE = 0.06; // s: how far ahead notes are set, and how late one may still come in
/** Loudness of the two halves at full volume: music sits about 13 dB below the blows. */
export const MIX = { music: 0.4, sfx: 1 };
const HEAR = 70; // m, nothing is heard from further away
const RESUMES = { mountain: true, town: true, night: true }; // pieces that go on where a battle interrupted them

const defaultContext = () => { const C = globalThis.AudioContext ?? globalThis.webkitAudioContext; return C ? new C({ latencyHint: 'interactive' }) : null; };
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, Number(v) || 0));

/** Moves a bus (Synth.bus) to a level. */
const glide = (bus, v, t, k) => { for (const g of [bus, bus.hall]) if (g) g.gain.setTargetAtTime(v, t, Math.max(0.01, k)); };

/** One piece that plays: its own fader, and the place it has reached. */
class Track {
  constructor(synth, name, bus, { from = 0, fade = 1.5 } = {}) {
    const { ctx } = synth, t = ctx.currentTime;
    Object.assign(this, { synth, name, pass: 0, index: 0, ends: Infinity });
    this.fader = synth.bus(0, bus);
    this.piece = compose(name, 0);
    this.start = t + 0.08 - from; // the moment of the first note of this pass
    while (this.index < this.piece.notes.length && this.piece.notes[this.index].t < from) this.index++;
    this.ramp(1, fade);
  }
  ramp(v, seconds) {
    glide(this.fader, v, this.synth.ctx.currentTime, seconds / 4);
  }
  /** Where it is, at the beginning of a bar, to go on later. */
  get place() { const bar = this.piece.seconds / this.piece.bars; return Math.max(0, Math.floor((this.synth.ctx.currentTime - this.start) / bar) * bar) % this.piece.seconds; }
  fadeOut(seconds) { if (this.ends === Infinity) { this.ends = this.synth.ctx.currentTime + seconds * 1.6; this.ramp(0, seconds); } }
  /** Sets the notes up to `until`; false once it has faded away. */
  step(now) {
    if (now > this.ends) { this.fader.disconnect(); this.fader.hall?.disconnect(); return false; }
    const until = Math.min(this.ends, now + AHEAD);
    for (;;) {
      const { notes, seconds } = this.piece;
      if (this.index >= notes.length) {
        if (this.start + seconds > until) return true;
        this.start += seconds; this.index = 0;
        this.piece = compose(this.name, ++this.pass);
        if (this.start + seconds < now) this.start = now; // the page stood still for long
        continue;
      }
      const n = notes[this.index], t = this.start + n.t;
      if (t > until) return true;
      this.index++;
      if (t > now - LATE) this.synth.note(n, Math.max(now, t), this.fader);
    }
  }
}

/** createContext, doc, win: for tests and tools/game-sound.mjs. */
export function createAudio({ createContext = defaultContext, doc = globalThis.document, win = globalThis.window } = {}) {
  let ctx = null, synth = null, started = false, errors = 0, hidden = !!doc?.hidden, wanted = null, radio = null, radioEnds = 0;
  let buses = null;
  const volume = { music: 1, sfx: 1 }, tracks = [], places = new Map(), last = new Map(), ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };
  const buzz = { k: 0, at: null, nodes: null }, ride = { k: 0, to: 0, rev: 0, load: 0, at: null, nodes: null };

  /** Runs fn; whatever goes wrong with the sound stays here. */
  const quiet = (fn) => { if (errors > 8) return undefined; try { return fn(); } catch (e) { if (++errors === 1) console.warn('audio:', e?.message ?? e); return undefined; } };
  const awake = () => !hidden && (volume.music > 0 || volume.sfx > 0);
  const sync = () => {
    if (!ctx || ctx.state === 'closed') return;
    if (awake()) { if (ctx.state !== 'running') ctx.resume?.()?.catch?.(() => {}); } else if (ctx.state === 'running') ctx.suspend?.()?.catch?.(() => {});
  };
  const setBuses = (k = 0.04) => {
    glide(buses.music, MIX.music * volume.music ** 1.6 * (buses.duck ? 0.08 : 1), ctx.currentTime, k);
    glide(buses.sfx, MIX.sfx * volume.sfx ** 1.6, ctx.currentTime, k);
  };

  const build = () => {
    ctx = createContext();
    if (!ctx) { errors = 99; return; }
    // Catches pile-ups; a single effect stays below the threshold.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9; limiter.knee.value = 6; limiter.ratio.value = 14; limiter.attack.value = 0.003; limiter.release.value = 0.18;
    synth = new Synth(ctx, limiter);
    limiter.connect(synth.gain(0.62, ctx.destination)); // takes back the loudness that the compressor adds by itself
    buses = { music: synth.bus(0, limiter), sfx: synth.bus(0, limiter), duck: false };
    setBuses();
    if (wanted) play(wanted, 0.8);
  };

  const play = (name, fade) => {
    for (const t of tracks) if (t.ends === Infinity) { places.set(t.name, t.place); t.fadeOut(fade); }
    if (name) tracks.push(new Track(synth, name, buses.music, { from: RESUMES[name] ? places.get(name) ?? 0 : 0, fade: tracks.length ? fade : Math.min(fade, 0.6) }));
  };

  /** Loudness and side of a place, for somebody at the camera. */
  const heard = (p, near = 7) => {
    if (p?.x === undefined || p.z === undefined) return { gain: 1, pan: 0 };
    const dx = p.x - ear.x, dy = (p.y ?? ear.y) - ear.y, dz = p.z - ear.z, d = Math.hypot(dx, dy, dz);
    return d > HEAR ? { gain: 0, pan: 0 } : { gain: 1 / (1 + (d / near) ** 2 * 0.35), pan: clamp((dx * ear.rx + dz * ear.rz) / Math.max(2.5, d), -1, 1) * 0.7 };
  };

  // The thing in the bamboo: a transformer's hum with a thin edge that beats slowly.
  const hummer = () => {
    const out = synth.gain(0), pan = ctx.createStereoPanner?.() ?? synth.gain(1), low = synth.filter('lowpass', 420, 0.8, out), edge = synth.filter('bandpass', 1350, 5, synth.gain(0.16, out)), beat = synth.gain(0.35, out);
    out.connect(pan); pan.connect(buses.sfx);
    const loop = (type, f, to, detune = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune; o.connect(to); o.start(); return o; };
    loop('sawtooth', 98, low); loop('triangle', 196, low, 9); loop('sawtooth', 98, edge, -6); loop('square', 392, edge, 5);
    const depth = synth.gain(0.3, beat.gain); loop('sine', 6.3, depth); loop('triangle', 294, beat, -8);
    return { out, pan };
  };
  const stepHum = () => {
    if (!buzz.nodes) { if (!(buzz.k > 0)) return; buzz.nodes = hummer(); }
    const h = heard(buzz.at, 12), t = ctx.currentTime;
    buzz.nodes.out.gain.setTargetAtTime(0.11 * buzz.k * h.gain, t, 0.12);
    buzz.nodes.pan.pan?.setTargetAtTime(h.pan, t, 0.1);
  };

  // The motorcycle: one pulse per stroke rings three hollow things - barrel, pipe, tin - and the second beat is a little
  // softer than the first: putt-putt.
  const motor = () => {
    const out = synth.gain(0), pan = ctx.createStereoPanner?.() ?? synth.gain(1), soft = synth.filter('lowpass', 900, 0.5, out);
    out.connect(pan); pan.connect(buses.sfx);
    const body = [[88, 3, 0.62], [205, 4, 1], [520, 3.2, 0.85], [1150, 2.5, 0.35]].map(([f, q, v]) => synth.filter('bandpass', f, q, synth.gain(v, soft)));
    const loop = (type, f, v) => { const o = ctx.createOscillator(), g = synth.gain(v); o.type = type; o.frequency.value = f; o.connect(g); for (const b of body) g.connect(b); o.start(); return o; };
    const beat = loop('sawtooth', 12, 1), half = loop('sawtooth', 6, 0.7), breath = synth.gain(0, soft), air = ctx.createBufferSource();
    air.buffer = synth.pink; air.loop = true; air.connect(breath); air.start();
    return { out, pan, body, beat, half, breath, soft };
  };
  const stepMotor = () => {
    const { k, rev, load } = ride, h = heard(ride.at, 9), t = ctx.currentTime;
    if (!ride.nodes) { if (!(k > 0)) return; ride.nodes = motor(); }
    const n = ride.nodes, f = 9.5 + 15 * rev + 2.5 * load;
    ride.k += (ride.to - k) * 0.12;
    n.out.gain.setTargetAtTime((0.62 + 0.3 * rev + 0.32 * load) * k * h.gain * 0.64, t, 0.05);
    n.beat.frequency.setTargetAtTime(f, t, 0.09); n.half.frequency.setTargetAtTime(f / 2, t, 0.09);
    n.body[1].frequency.setTargetAtTime(190 + 90 * rev, t, 0.1); n.body[2].frequency.setTargetAtTime(480 + 420 * rev, t, 0.1);
    n.soft.frequency.setTargetAtTime(950 + 900 * load + 700 * rev, t, 0.1);
    n.breath.gain.setTargetAtTime(0.03 + 0.1 * load + 0.06 * rev, t, 0.1);
    n.pan.pan?.setTargetAtTime(h.pan, t, 0.1);
  };

  const audio = {
    get context() { return ctx; },
    get playing() { return tracks.find((t) => t.ends === Infinity)?.name ?? wanted; },
    /** From a gesture of the player; safe at any time and any number of times. */
    start() {
      started = true;
      quiet(() => { if (!ctx) build(); sync(); });
    },
    /** 0..1 each; what is left out stays. */
    setVolume({ music, sfx } = {}) {
      if (music !== undefined) volume.music = clamp(music);
      if (sfx !== undefined) volume.sfx = clamp(sfx);
      if (buses) quiet(() => { setBuses(); if (started) sync(); });
    },
    /** Cross-fades to a piece (score.js PIECES), or to silence with null. The same piece goes on undisturbed. */
    music(name, { fade = 1.6 } = {}) {
      if (name === wanted) return;
      wanted = name ?? null;
      if (synth) quiet(() => play(wanted, Math.max(0.05, fade)));
    },
    /** An effect, at a place when x and z are given. */
    sfx(name, o = {}) {
      if (!synth || ctx.state !== 'running' || !volume.sfx) return;
      const now = ctx.currentTime;
      if (now - (last.get(name) ?? -1) < 0.035) return;
      quiet(() => {
        const h = heard(o);
        if (h.gain * (o.gain ?? 1) < 0.01) return;
        last.set(name, now);
        let out = buses.sfx;
        if (h.pan && ctx.createStereoPanner) { out = ctx.createStereoPanner(); out.pan.value = h.pan; out.connect(buses.sfx); }
        out.hall = buses.sfx.hall;
        playSfx(synth, name, now + 0.005, out, { gain: h.gain * (o.gain ?? 1), pitch: o.pitch ?? 1 });
      });
    },
    /** The hum in the hills: 0 = off, `at` where it comes from (it also grows softer with the distance by itself). */
    hum(k, at = null) { buzz.k = clamp(k); buzz.at = at && at.x !== undefined ? { x: at.x, y: at.y, z: at.z } : null; },
    /** The motorcycle runs: on 0..1, rev and load 0..1, at a place. It dies away by itself when nobody says so any more. */
    engine(on, { rev = 0, load = 0, x, y, z } = {}) {
      ride.to = clamp(on); ride.rev = clamp(rev); ride.load = clamp(load);
      if (x !== undefined) ride.at = { x, y, z };
      if (on && ride.k < 0.02) ride.k = 0.02;
      ride.left = 0.4;
    },
    /** The radio plays the first n phrases of its tune (0.5: half a phrase; 0: stop). Returns how long it takes, s. */
    melody(n = 1) {
      const { seconds, notes } = radioTune(n);
      if (!synth) return seconds;
      quiet(() => {
        const t = ctx.currentTime;
        if (radio) { radio.gain.setTargetAtTime(0, t, 0.03); radio = null; }
        radioEnds = t;
        if (!notes.length) return;
        radio = synth.gain(0.5, buses.sfx);
        for (const q of notes) synth.note(q, t + 0.25 + q.t, radio);
        // The station itself: a little hiss, on as long as the tune.
        synth.noise(synth.white, t, t + seconds + 0.7, synth.filter('bandpass', 2600, 0.7, synth.env(t, 0.05, 0.12, seconds + 0.4, 0.2, radio)));
        radioEnds = t + seconds + 0.6;
      });
      return seconds;
    },
    update(dt, camera) {
      if (camera) {
        const e = camera.matrixWorld.elements, l = Math.hypot(e[0], e[2]) || 1;
        ear.x = e[12]; ear.y = e[13]; ear.z = e[14]; ear.rx = e[0] / l; ear.rz = e[2] / l;
      }
      if (!synth || ctx.state !== 'running') return;
      quiet(() => {
        const now = ctx.currentTime;
        for (let i = tracks.length - 1; i >= 0; i--) if (!tracks[i].step(now)) tracks.splice(i, 1);
        if (buses.duck !== now < radioEnds) { buses.duck = !buses.duck; setBuses(0.25); } // the band is quiet while the radio plays
        stepHum();
        if ((ride.left -= dt) < 0) ride.to = 0;
        stepMotor();
      });
    },
    dispose() { quiet(() => ctx?.close?.()); for (const e of GESTURES) win?.removeEventListener?.(e, wake, true); doc?.removeEventListener?.('visibilitychange', onVisibility); },
  };

  // Browsers let sound begin only in a gesture, and phones take it away after a call: any gesture brings it back.
  const GESTURES = ['pointerup', 'keydown', 'touchend'];
  const wake = () => { if (!ctx || (ctx.state !== 'running' && awake())) audio.start(); };
  const onVisibility = () => { hidden = !!doc.hidden; if (started) quiet(sync); };
  for (const e of GESTURES) win?.addEventListener?.(e, wake, { capture: true, passive: true });
  doc?.addEventListener?.('visibilitychange', onVisibility);
  return audio;
}
