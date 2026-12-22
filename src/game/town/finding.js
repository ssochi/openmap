// What happens when somebody looks at the things to find (FINDS and PAPERS in data/places.js): a line of text, a few
// talismans the first time, and a count of the discoveries. Kept in the flags of the saved game as find_<id>.
//
//   story.things.push(...findThings(story))        in Story.prepare(); the entries have the shape of the other `things`
import { FINDS, PAPERS } from '../data/places.js';

const SLIPS = ['石头缝里压着一张黄符，背面画了个笑脸。', '一张黄符。不知谁留的，留得很整齐。', '黄符一张，还热乎。石头晒的。', '压在这儿的符没有被风吹走。石头很负责。'];
const EMPTY = '石头叠得很稳。符已经在你兜里了。';

export const found = (flags) => FINDS.filter((f) => flags[`find_${f.id}`]).length;

/** [{ id, x, z, r, prompt, on, act }] for a story with scene(), say(), save(), flags, state and game. */
export function findThings(story, prompt = '看看') {
  const look = (f, text, again) => async () => {
    const { flags, state, game } = story, key = `find_${f.id}`, first = !flags[key], paper = f.paper ?? 0;
    await story.say([`|${first ? text : again}`]);
    if (!first) return;
    flags[key] = true;
    if (paper) { state.bag.paper += paper; game.audio?.sfx?.('ui-ok', game.player); game.ui.toast(`黄符 +${paper}`, { kind: 'item' }); }
    if (f.name) game.ui.toast(`山里的新鲜事 ${found(flags)} / ${FINDS.length}`, { kind: 'good' });
    story.save();
  };
  const entry = (f, text, again) => { const act = look(f, text, again); return { id: f.id, x: f.x, z: f.z, r: (f.r ?? 2) + 1.7, prompt, on: () => true, act: () => story.scene(act) }; };
  return [...FINDS.map((f) => entry(f, f.text, f.text)), ...PAPERS.map((f, i) => entry({ ...f, r: 1.2, paper: 1 }, SLIPS[i % SLIPS.length], EMPTY))];
}
