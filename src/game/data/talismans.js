// The talismans a Taoist throws in battle, one per turn at most. They cost qi and are never used up; only the yellow
// paper of a pact (PAPER) is. limit: uses per battle, null = any number. pause: rests for a turn after use.
export const TALISMANS = {
  hu: { id: 'hu', name: '护身符', qi: 1, limit: null, pause: true, text: '这一回合挨打只疼一半。不能连着两回合用。' },
  lei: { id: 'lei', name: '雷符', qi: 2, limit: null, power: 10, text: '一小团云，劈一下就散。不看五行，也不看它皮厚不厚。' },
  ding: { id: 'ding', name: '定身符', qi: 3, limit: 2, text: '贴住就动不了，歇一回合。下一回合立约也更容易。' },
  chun: { id: 'chun', name: '回春符', qi: 2, limit: 2, heal: 0.3, text: '闻起来像晒过的被子。回复三成气血。' },
  yin: { id: 'yin', name: '引气符', qi: 1, limit: null, text: '请一种气来帮忙，被它所生的那一招更有劲。' },
};
export const PAPER = { name: '黄符', qi: 1, text: '立约用的黄纸符，一张只写一个名字。它咬走一半，你留一半。' };
