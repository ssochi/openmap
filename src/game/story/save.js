// Keeps the progress: localStorage where the page may use it, else window.name, which survives a reload of a sandboxed
// frame; and as a code that one can write down. Pure apart from those two places: tests hand in their own.
//
//   store.load() -> state | null   save(state)   clear()   exportCode(state) -> text   importCode(text) -> state | null
//   store.setting(key) -> value | null   set(key, value)
//   store.lasting: true when the progress is still there after the page has been closed
//   store.found: progress from an earlier visit that arrived while a new game was already on; answer(take) settles it
//   store.onArrive: called when progress from an earlier visit has arrived before anything was played
//
// Shown as an artifact the page may own a small private record per player (capabilities `db` and `user`, see keeper()).
// It is asked for once, answers when it likes or never, and nothing waits for it.
import { maxHpAt } from '../battle/rules.js';
import { TALISMANS } from '../data/talismans.js';
import { YAO, movesAt } from '../data/yao.js';
import { PAVILION, STEP } from '../data/story.js';

export const VERSION = 1;
const KEY = 'daoshi', MARK = 'DS1'; // MARK: first letters of a code
const TEAM = 6;

/** A new game: nobody travels along yet (steps.js: start). */
export const newState = (hero = 'mang') => ({
  v: VERSION, hero: hero === 'dong' ? 'dong' : 'mang', step: 'start', flags: {}, party: [], home: [], bag: { paper: 0, peanut: 0 }, talismans: [], loadout: [],
  seen: {}, caught: {}, seals: [], pos: null, hour: 7, rest: null, time: 0,
});

const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
const list = (o) => (Array.isArray(o) ? o : []);
const whole = (v, lo, hi, or = lo) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : or);

function yaoOf(raw, uids) {
  const y = plain(raw);
  if (!Object.hasOwn(YAO, y.id)) return null;
  const level = whole(y.level, 1, 60), maxHp = maxHpAt(y.id, level);
  let uid = typeof y.uid === 'string' && y.uid ? y.uid.slice(0, 40) : `${y.id}-s`;
  while (uids.has(uid)) uid += '+';
  uids.add(uid);
  const name = typeof y.name === 'string' && y.name ? y.name.slice(0, 12) : YAO[y.id].name;
  return { uid, id: y.id, name, level, xp: whole(y.xp, 0, 9999), hp: whole(y.hp, 0, maxHp, maxHp), maxHp, moves: movesAt(y.id, level), status: null };
}

/** Whatever was stored -> a state the game can go on with, or null. Unknown things are dropped, numbers brought into range. */
export function mend(raw) {
  const s = plain(raw);
  if (s.v !== VERSION || !Object.hasOwn(STEP, s.step)) return null;
  const out = newState(s.hero), uids = new Set(), known = (l) => [...new Set(list(l).filter((id) => Object.hasOwn(TALISMANS, id)))];
  const yaos = (l) => list(l).map((y) => yaoOf(y, uids)).filter(Boolean);
  const party = yaos(s.party);
  Object.assign(out, {
    step: s.step, flags: { ...plain(s.flags) }, party: party.slice(0, TEAM), home: [...party.slice(TEAM), ...yaos(s.home)],
    bag: { paper: whole(plain(s.bag).paper, 0, 999), peanut: whole(plain(s.bag).peanut, 0, 99) }, talismans: known(s.talismans),
    seen: { ...plain(s.seen) }, caught: { ...plain(s.caught) }, seals: list(s.seals).filter((x) => typeof x === 'string'),
    pos: list(s.pos).length === 3 && s.pos.every(Number.isFinite) ? [...s.pos] : null,
    hour: Number.isFinite(s.hour) ? Math.min(24, Math.max(0, s.hour)) : STEP[s.step].hour, rest: Object.hasOwn(PAVILION, s.rest ?? '') ? s.rest : null, time: Number.isFinite(s.time) ? Math.max(0, s.time) : 0,
  });
  // Games from before there was anything to ride: whoever is past the place where it is given has it.
  for (const [kind, step] of [['bike', 'radio'], ['moto', 'hall']]) if (STEP[out.step].index >= STEP[step].index) out.flags[kind] ??= true;
  out.loadout = known(s.loadout).filter((id) => out.talismans.includes(id)).slice(0, 3);
  return out.party.length || out.step === 'start' ? out : null;
}

const sum = (text) => { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0; return h.toString(36); };

/** State -> text of letters, digits and a few signs. */
export function encode(state) {
  const bytes = new TextEncoder().encode(JSON.stringify(state));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  const body = btoa(s).replace(/=+$/, '');
  return `${MARK}.${body}.${sum(body)}`;
}
/** Text -> state, or null when it is no code or a letter is missing. Spaces and line breaks do not matter. */
export function decode(text) {
  const [mark, body, check] = String(text ?? '').replace(/\s+/g, '').split('.');
  if (mark !== MARK || !body || sum(body) !== check) return null;
  try { return mend(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body), (c) => c.charCodeAt(0))))); } catch { return null; }
}

/** Two slots, `save` and `set`, as text: in localStorage, or together in window.name. */
function drawer(win) {
  let box = null;
  try { box = win.localStorage; box.setItem(`${KEY}.try`, '1'); box.removeItem(`${KEY}.try`); } catch { box = null; } // a sandboxed frame throws on the first word
  if (box) return { lasting: true, get: (k) => box.getItem(`${KEY}.${k}`), put: (k, v) => (v === null ? box.removeItem(`${KEY}.${k}`) : box.setItem(`${KEY}.${k}`, v)) };
  const head = `${KEY}:`;
  let all = {};
  try { if (win.name?.startsWith(head)) all = plain(JSON.parse(win.name.slice(head.length))); } catch { all = {}; }
  return { lasting: false, get: (k) => all[k] ?? null, put(k, v) { if (v === null) delete all[k]; else all[k] = v; win.name = head + JSON.stringify(all); } };
}

const HOLD = 45000; // ms between two writes of the same step

/** The player's own record in the artifact's database -> { read() -> code | null, write(code) }, or null. */
async function keeper(win) {
  const claude = win.claude;
  if (typeof claude?.use !== 'function') return null;
  const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]), id = db && user && (await user.id());
  if (!id) return null;
  const doc = db.doc(`data/users/${id}/${KEY}`);
  return {
    async read() {
      const snap = await doc.get();
      if (!snap.exists && snap.metadata?.fromCache) throw new Error('not known yet'); // no answer is not "nothing there"
      return snap.exists ? snap.data()?.code ?? null : null;
    },
    write: (code) => doc.set({ code }),
  };
}

export function createStore(win = globalThis.window ?? globalThis, now = () => performance.now()) {
  const box = drawer(win), read = (k) => { try { return JSON.parse(box.get(k)); } catch { return null; } };
  const write = (k, v) => { try { box.put(k, v === null ? null : JSON.stringify(v)); return true; } catch { return false; } }; // full: the game goes on
  const settings = plain(read('set'));
  let far = null, played = false, next, busy = false, sent = null, sentStep = null, sentAt = -Infinity;
  /** Sends the latest progress; one write at a time, and not every autosave. */
  const push = async (force = false) => {
    if (!far || store.found || next === undefined || busy) return;
    const step = next?.step ?? null, code = next && encode(next);
    if (code === sent || (!force && step === sentStep && now() - sentAt < HOLD)) return;
    busy = true; sentStep = step; sentAt = now();
    try { await far.write(code); sent = code; } catch { sentStep = null; } // refused or offline: with the next save
    busy = false;
  };
  const store = {
    lasting: box.lasting, found: null, onArrive: null,
    load: () => mend(read('save')),
    save(state) { played = true; const ok = write('save', state); next = JSON.parse(JSON.stringify(state)); push(); return ok; },
    clear() { const ok = write('save', null); next = null; push(true); return ok; },
    /** The page goes out of sight, maybe for good: what waits is sent now. */
    flush: () => push(true),
    answer(take) { const { found } = store; store.found = null; if (take && found) { write('save', found); next = found; } push(true); },
    exportCode: (state) => encode(state),
    importCode: (text) => decode(text),
    setting: (key) => settings[key] ?? null,
    set(key, value) { settings[key] = value; write('set', settings); },
  };
  store.ready = (async () => {
    try {
      const k = await keeper(win);
      if (!k) return;
      const code = await k.read(), old = code && decode(code), here = store.load();
      far = k; sent = code; store.lasting = true;
      if (old && old.time > (here?.time ?? -1)) {
        if (played) store.found = old; else { write('save', old); store.onArrive?.(); }
      } else push(true);
    } catch { /* no record: the other places have to do */ }
  })();
  return store;
}
