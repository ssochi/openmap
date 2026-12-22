// Who sits for a portrait, how, and in which light (tools/portraits.mjs). Lengths in metres, angles in degrees.
//
// Everybody is taken twice: `big` shows the whole figure (creatures) or head and shoulders (people) and is never cut at the
// sides or on top, so that it can stand free on any ground; `small` is the face alone, close, for discs of 28 to 56 px.

export const LIGHT = {
  fov: 20, // a long lens: faces keep their shape
  key: { color: '#ffecce', power: 2.75, from: [-0.5, 0.62, 1.15] }, // warm, from the upper left of the picture, almost frontal
  sky: { color: '#d9e6f2', power: 1.5 }, ground: { color: '#d8b48c', power: 1.4 },
  shade: '#b58fae', // shadows drift to a warm mauve
  fresnel: { color: '#fff0d0', power: 0.45 },
  rims: [{ color: '#ffd9a0', power: 5, from: [0.95, 0.5, -0.9] }, { color: '#bfe6ea', power: 2.2, from: [-1.1, 0.25, -0.8] }],
  grade: { exposure: 1.04, contrast: 1.04, saturation: 1.1, tint: '#fffaf2', bloom: 0 },
};

/** The pose of a mood: animation, seconds into it, its length, face. */
export const MOODS = {
  calm: { at: 1.2 },
  hurt: { anim: 'hurt', at: 0.3, duration: 0.7, mood: 'hurt' },
  happy: { anim: 'happy', at: 1.22, mood: 'happy' },
};

// big: { yaw, pitch, cut: share of the figure left out at the feet }, `moods` changes any of it for one mood. small: [right, up, height of the picture] in shares of the height.
const yao = (id, height, small, { yaw = 28, time = 6, seed = 0.3, cut = 0, moods = {} } = {}) => ({ id, height, small, yaw, time, seed, cut, moods });
export const YAO = [
  yao('zaobeng', 0.5, [0.03, 0.56, 0.98], { cut: 0.17, moods: { happy: { cut: 0.27 } } }),
  yao('zaobeng2', 0.75, [0.02, 0.6, 1.02], { cut: 0.15, moods: { happy: { cut: 0.24 } } }),
  yao('weishan', 0.6, [-0.02, 0.6, 0.86], { time: 2, cut: 0.14 }),
  yao('jieke', 0.46, [0.05, 0.62, 0.86], { time: 1 }),
  yao('wulian', 0.54, [0, 0.52, 0.98], { time: 2, cut: 0.07 }),
  yao('dingdang', 0.46, [0.06, 0.53, 0.88], { time: 6, cut: 0.1 }),
  yao('juedun', 0.98, [0.03, 0.56, 0.98], { cut: 0.18 }),
  yao('dengdengta', 0.97, [0.07, 0.6, 0.45], { cut: 0.28, moods: { hurt: { small: [0.03, 0.59, 0.45] } } }),
  yao('dudeng', 0.71, [0.01, 0.66, 0.72], { time: 0, cut: 0.3 }),
  yao('suisui', 0.95, [0.07, 0.5, 0.86], { cut: 0.17 }),
];

// big: [right, height of the middle, height of the picture], small: the same for the face.
const man = (id, height, big = [0, 0.23, 0.66], small = [-0.01, 0.17, 0.42], more = {}) => ({ id, height, yaw: 15, time: 6, seed: 0.3, big: [big[0], height - big[1], big[2]], small: [small[0], height - small[1], small[2]], ...more });
export const PEOPLE = [
  man('hero-mang', 1.5, [-0.02, 0.18, 0.72], [-0.01, 0.15, 0.46]), man('hero-dong', 1.5, [-0.01, 0.18, 0.72], [-0.01, 0.15, 0.46]),
  man('chu', 1.56, [0.02, 0.24, 0.64], [-0.03, 0.19, 0.42]), man('dingxiaohe', 1.285, [-0.03, 0.22, 0.66], [-0.02, 0.18, 0.4]),
  man('xiaoyu', 1.64, [0, 0.23, 0.64], [-0.02, 0.18, 0.42]), man('laoni', 1.67, [0, 0.24, 0.62], [-0.03, 0.2, 0.4]),
  man('luoshen', 1.61, [0, 0.21, 0.68], [-0.02, 0.17, 0.46]), man('gaoliang', 1.82, [0, 0.21, 0.68], [-0.02, 0.18, 0.44]),
  man('tiansui', 1.86, [0, 0.24, 0.66], [-0.01, 0.2, 0.42]), man('luxiaoman', 1.6, [-0.03, 0.24, 0.6], [-0.02, 0.19, 0.4]),
  man('mashangdao', 1.73, [-0.06, 0.24, 0.62], [-0.02, 0.22, 0.46]), man('zhuyunshou', 1.58, [0, 0.23, 0.64], [-0.02, 0.2, 0.44]),
  man('monainai', 1.5, [0, 0.23, 0.64], [-0.02, 0.18, 0.42]), man('xiaozhou', 1.72, [0, 0.23, 0.64], [-0.02, 0.18, 0.42]),
  man('tianapo', 1.42, [0, 0.23, 0.62], [-0.02, 0.18, 0.4]),
  man('qingji', 0.51, [0, 0.23, 0.58], [0, 0.18, 0.36], { yaw: 28 }),
];
