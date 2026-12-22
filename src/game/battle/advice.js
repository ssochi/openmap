// One useful sentence after a lost fight: what the player could not have known, or did not see. Pure.
import { BEATS, ELEMENTS, effect } from '../data/elements.js';
import { YAO } from '../data/yao.js';
import { active } from './rules.js';

const beater = (element) => Object.keys(BEATS).find((e) => BEATS[e] === element);

/** state: the battle that is over; party: everybody who travels along. */
export function advice(state, party = state.me.team) {
  const foe = active(state.foe), { element } = YAO[foe.id], fear = beater(element), name = ELEMENTS[fear].name;
  const guard = state.me.talismans.some((t) => t.id === 'hu');
  if (guard && state.bare >= 2 && state.turn % 2) return '看它憋大招，先贴护身符，只疼一半。';
  const friend = party.find((y) => YAO[y.id].element === fear), sent = state.me.team.includes(friend);
  if (friend) return sent && state.foe.team.length > 1 ? `${foe.name}怕${name}。把${friend.name}留到最后，压轴。` : `${foe.name}怕${name}。让${friend.name}上去试试。`;
  if (guard && state.bare) return '看它憋大招，先贴护身符，只疼一半。';
  const poor = state.me.team.filter((y) => effect(element, YAO[y.id].element) > 1)[0];
  return poor ? `${poor.name}怕${ELEMENTS[element].name}，碰上${foe.name}先换下来。` : `${foe.name}怕${name}。山里要是遇见${name}的，记得递张符。`;
}
