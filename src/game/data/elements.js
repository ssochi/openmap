// The five elements: each move has one (a plain hit has none), each yaoguai has one.
//   mark   the character shown on buttons          shape  a form to tell them apart without colour
//   color  for fills and particles, dark for text and outlines on paper, light for tints
export const ELEMENTS = {
  mu: { id: 'mu', name: '木', mark: '木', shape: 'leaf', color: '#5fa845', dark: '#2f6a2b', light: '#d8efc4' },
  huo: { id: 'huo', name: '火', mark: '火', shape: 'flame', color: '#f0653a', dark: '#a8341a', light: '#ffdcc7' },
  tu: { id: 'tu', name: '土', mark: '土', shape: 'hill', color: '#c98f3c', dark: '#7d5419', light: '#f6e3bd' },
  jin: { id: 'jin', name: '金', mark: '金', shape: 'bell', color: '#93a3b5', dark: '#4c5c70', light: '#e6ecf2' },
  shui: { id: 'shui', name: '水', mark: '水', shape: 'drop', color: '#3b93cf', dark: '#1c5a8c', light: '#cfe8f8' },
};

/** 相克: wood > earth > water > fire > metal > wood.  相生: wood, fire, earth, metal, water feed the next one. */
export const BEATS = { mu: 'tu', tu: 'shui', shui: 'huo', huo: 'jin', jin: 'mu' };
export const FEEDS = { mu: 'huo', huo: 'tu', tu: 'jin', jin: 'shui', shui: 'mu' };

/** How well a move of element `move` (null = plain hit) works on a target: 1.5 | 1 | 0.7. */
export const effect = (move, target) => (!move ? 1 : BEATS[move] === target ? 1.5 : BEATS[target] === move ? 0.7 : 1);
/** Whether `a` generates `b`, so that a move of b after one of a is 25 % stronger. */
export const feeds = (a, b) => !!a && FEEDS[a] === b;
/** The element that generates `b`. */
export const feederOf = (b) => Object.keys(FEEDS).find((a) => FEEDS[a] === b) ?? null;

/**
 * States a yaoguai can be in, one at a time; the key is the character shown on its tag.
 * Factors: atk (damage dealt), taken (damage received), agi, tick (share of full health lost per turn), qi (less per turn),
 * bound (cannot switch or flee), mute (its side's 相生 bonus rests). good: a state one gives oneself.
 */
export const STATUS = {
  灼: { name: '灼', element: 'huo', turns: 3, tick: 0.06, atk: 0.85, text: '每回合掉一点气血，出手轻一些' },
  缠: { name: '缠', element: 'mu', turns: 3, agi: 0.6, bound: true, text: '变慢，换不下去，也跑不掉' },
  沉: { name: '沉', element: 'tu', turns: 3, agi: 0.6, mute: true, text: '变慢，相生的加成也用不上' },
  裂: { name: '裂', element: 'jin', turns: 3, taken: 1.2, text: '挨打更疼' },
  寒: { name: '寒', element: 'shui', turns: 3, qi: 1, text: '每回合少回一点炁' },
  旺: { name: '旺', element: 'huo', turns: 4, atk: 1.35, good: true, text: '出手更重' },
  稳: { name: '稳', element: 'tu', turns: 4, taken: 0.65, good: true, text: '挨打不太疼' },
};
