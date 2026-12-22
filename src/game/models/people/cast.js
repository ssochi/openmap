// Who is who: the looks of the heroes and the townspeople (docs/daoshi/design.md, section 4).
import { CH } from './rig.js';
import { HEAD } from './body.js';
import { balding, bob, combedBun, crop, heroBoy, heroGirl, perm, ponytail, twinTails } from './hair.js';
import { age, apron, backpack, belt, buttons, cap, crossCollar, flowers, glasses, hood, kerchief, lapped, over, plate, pocket, pouch, sash, shirtCollar, strap, strawHat, towel, whistle, zip } from './wear.js';
import { basket, board, fan, millstone, satchel, scanner, screwdriver, shoppingBag, thermos } from './props.js';

const HERO = {
  hair: '#241814', shine: '#a8704a', pin: '#c07f42', coat: '#eedfc3', teal: '#2a7568', bag: '#f0803c', paper: '#f8d977', trousers: '#565d70', radio: '#d0432f', shoe: '#f6f3ec', brass: '#e9b04c', leather: '#8a4a28', ribbon: '#f2603a', jade: '#4fb696',
};
const hero = (over) => ({
  fine: true, height: 1.5, head: 1.06, skin: '#ffd2ac', blush: '#ee5f48', smile: 1, smirk: 1, mouth: 1.12,
  top: { color: HERO.coat, lining: HERO.bag, trim: HERO.teal, trimH: 0.019, sleeveR: 'wide', sleeveL: 'rolled', hem: 0.545, flare: 1.13, cinch: true, tail: 0.06 },
  legs: { color: HERO.trousers, end: 0.125, cuff: 0.98, wide: 1.06, cargo: true, cuffColor: HERO.teal }, shoes: { color: HERO.shoe, sole: HERO.bag, toe: '#ffffff', heel: HERO.teal, lace: HERO.teal, sock: '#2f6a5f', surface: 'velvet', thick: 1.2, len: 1.04 },
  wear: [crossCollar(HERO.teal, { inner: '#e6cf9f', tee: '#e9e6de' }), lapped(HERO.coat, HERO.teal), sash(HERO.teal), satchel({ bag: HERO.bag, trim: HERO.teal, sign: '#fbf0d6', paper: HERO.paper, radio: HERO.radio, brass: HERO.brass, leather: HERO.leather })],
  ...over,
});

/** Bunches and tails swing sideways with the shoulders: they belong to the head but lag behind the walk. */
const swing = (y, gain = 0.7) => ({ parent: 'head', pivot: [0, y, 0], axis: 'z', channel: CH.twist, gain });

const GREY = '#b9b6b2', SILVER = '#dcd9d2', BLACK = '#2c2625', BROWN = '#4a332a';
const OLD = { h: 0.74, w: 0.92, lid: 0.12, flick: 0.4 };
const sneakers = (color, sole = '#f4f1ea', more = {}) => ({ color, sole, heel: null, surface: 'velvet', ...more });

// busy: the left hand holds something; hat: no hair above the forehead; hang: a bone for what hangs from the hand.
export const CAST = {
  'hero-mang': hero({ earless: true, hair: heroGirl(HERO.hair, HERO.shine, HERO.pin, HERO.ribbon), eyes: { color: '#7d4a24', flick: 1.7, h: 1.02 }, brows: { h: 1.15, w: 0.92, raised: 1 }, smirk: 1.8, habit: 'bounce' }),
  'hero-dong': hero({ hair: heroBoy(HERO.hair, HERO.shine, HERO.pin, HERO.jade), eyes: { color: '#5c4a2c', flick: 0.5, h: 0.96 }, brows: { h: 1.6, w: 1.0, raised: 1.2 }, jaw: 1.06, shoulder: 1.05, habit: 'scratch' }),

  // Master of the temple: robe, down vest, clogs, thermos.
  chu: {
    busy: true, height: 1.56, head: 1.05, skin: '#f3cfae', hair: combedBun(GREY, { light: '#e9e6df', up: 0.1, back: 0.15, r: 0.056, pin: '#7a5230' }), eyes: { ...OLD, color: '#5a4a3c' }, brows: { color: '#9a958f', h: 0.9, at: 2.2 },
    top: { color: '#8093ab', lining: '#5f7189', sleeve: 'wide', hem: 0.24, flare: 1.3 }, legs: { color: '#5c6570', end: 0.12, wide: 0.78, cuff: 1.25 }, shoes: { color: '#7fc4a2', sole: '#5aa584', clog: true, sock: '#f2ede2', wide: 1.08 },
    wear: [crossCollar('#3f4c60', { width: 0.03, to: 0.71 }), over('#8e3a5c', { gap: 0.42, hem: 0.56, lift: 0.027, puff: 0.014, trim: '#74294a' }), thermos('#3f8f86'), age(1)],
    posture: { lean: 0.05, nod: 0.02, elbowL: 1.05, armL: 0.12 }, gait: { stride: 0.85, arms: 0.5 }, habit: 'sip', habitEvery: 9, spry: 0.6,
  },
  // Fourth grader: bunches, school jacket, yellow satchel on the back.
  dingxiaohe: {
    height: 1.285, head: 1.0, cheek: 1.05, jaw: 0.98, skin: '#ffe0c6', blush: '#f2705a', smile: 1.2, hair: twinTails('#33272a', { tie: '#f2c230' }), sway: null, eyes: { color: '#5a3c2c', h: 1.06, w: 1.04, flick: 0.9 }, brows: { w: 0.82, h: 0.9 }, girth: 1.04,
    top: { color: '#ebe8df', sleeveColor: '#3f7fc4', cuff: '#ebe8df', hem: 0.54, flare: 1.02, rib: '#3f7fc4', breaks: [0.8], paint: ({ y }) => (y > 0.8 ? '#3f7fc4' : '#ebe8df') }, legs: { color: '#2f4a72', stripe: '#ebe8df', end: 0.1 }, shoes: sneakers('#f6f6f4', '#e8604c', { len: 0.95 }),
    wear: [shirtCollar('#3f7fc4', { drop: 0.035 }), zip('#dfe6ec', { from: 0.93 }), backpack('#f5c52e', { size: [0.25, 0.29, 0.13], y: 0.79, trim: '#d99a1e', pocket: '#ffd95a', charm: '#e8604c' })],
    habit: 'bounce', habitEvery: 7, spry: 1.35, gait: { arms: 1.2 },
  },
  // Parcel station: blue work clothes, cap, bar-code scanner.
  xiaoyu: {
    busy: true, hat: true, height: 1.64, head: 1.06, skin: '#fbd6b6', smile: 0.9, smirk: 0.5, hair: ponytail('#3a2a26', { tie: '#f0a03c', fringed: false, y: 0.48, len: 0.17 }), eyes: { color: '#4f3a2c', flick: 1.2 }, brows: { w: 0.9, h: 0.85 },
    top: { color: '#4a86cc', sleeveColor: '#2f5f9e', hem: 0.54, cuff: '#f0a03c', rib: '#2d5a94' }, legs: { color: '#2c3a55', end: 0.095 }, shoes: sneakers('#e9e6de', '#3f78bd'),
    wear: [shirtCollar('#2d5a94'), zip('#d9e4ee'), strap('#f0a03c', 1, { w: 0.017, end: 1.75, lift: 0.024 }), pouch('#f0a03c', -1.05, 0.61, { trim: '#c9741c' }), cap('#3f78bd', { edge: 0.73, back: 0.55, lift: 0.028, trim: '#2d5a94', brim: 0.09, badge: '#f0a03c' }), scanner()],
    posture: { elbowL: 1.1, armL: 0.1 }, habit: 'wrist',
  },
  // Repair shop: grey overall coat, reading glasses on the tip of the nose, screwdriver.
  laoni: {
    busy: true, height: 1.67, head: 1.07, smile: 0.4, smirk: 1, skin: '#eec49e', hair: balding('#a8a49e', { light: '#d8d4cc' }), eyes: { ...OLD, color: '#4a3c32' }, brows: { color: '#8f8a84', h: 1.7, w: 1.05, at: 2.05 }, jaw: 1.12, nose: 1.35, girth: 1.1, belly: 1.14,
    top: { color: '#8793a0', hem: 0.45, flare: 1.08, sleeve: 'rolled', lining: '#d9d5ca' }, legs: { color: '#4a4f58', end: 0.09 }, shoes: { color: '#4c3a30', sole: '#2c2826' },
    wear: [apron('#8a5636', { hem: 0.4, top: 0.84, tie: '#5e3822', pocket: '#75452a' }), shirtCollar('#747f8c', { drop: 0.06 }), plate('#d9542f', 1, { y: 0.8, w: 0.014, h: 0.06, a: 0.2, lift: 0.032 }), glasses('#5a4632', { slip: 0.026, r: 0.027, round: 3 }), screwdriver(), age(1)],
    posture: { lean: 0.07, nod: 0.06, elbowL: 0.85 }, gait: { stride: 0.92 }, habit: 'scratch', spry: 0.6,
  },
  // Guest house: purple flowered apron, a perm.
  luoshen: {
    smile: 1.3, height: 1.61, head: 1.07, skin: '#f8d2b0', hair: perm('#5a3a2c', { light: '#a86a44' }), eyes: { color: '#5a3e2e', h: 0.92, flick: 1.3 }, brows: { w: 0.92, h: 0.8, arch: 1.5 }, cheek: 1.06, girth: 1.12, mouth: 1.1,
    top: { color: '#e8d4b0', hem: 0.54, sleeve: 'rolled', lining: '#e4cfa8' }, legs: { color: '#5b4a66', end: 0.12, wide: 1.05 }, shoes: { color: '#a9485a', sole: '#f0e6d6', h: 0.8 },
    wear: [apron('#8a5aa0', { dots: '#f3d7ee', tie: '#6a4180', pocket: '#7a4b90', hem: 0.4 }), shirtCollar('#e6d2ac', { drop: 0.035 })],
    posture: { elbow: 0.15 }, habit: 'wrist', gait: { arms: 1.1, sway: 1.5 },
  },
  // Assistant of the hall: tall, thin, brick red track suit.
  gaoliang: {
    busy: true, height: 1.82, head: 1.1, smile: 0.6, skin: '#eebf96', hair: crop('#2e2625', { spiky: 0.75 }), eyes: { color: '#4a3628', h: 0.86, flick: 0.5 }, brows: { h: 1.4, arch: 0.6 }, jaw: 1.0, cheek: 0.96, girth: 0.87, shoulder: 1.02, nose: 1.15,
    top: { color: '#b8452f', hem: 0.54, cuff: '#8f3222', rib: '#8f3222', stripe: '#f4ead8', breaks: [0.775, 0.81], paint: ({ y }) => (y > 0.775 && y < 0.81 ? '#f4ead8' : y > 0.8 ? '#8f3222' : '#b8452f') }, legs: { color: '#b8452f', stripe: '#f4ead8', end: 0.09, wide: 0.98 }, shoes: sneakers('#f4f1ea', '#8f3222'),
    wear: [shirtCollar('#8f3222', { drop: 0.03, spread: 0.32 }), zip('#f4ead8', { w: 0.008 }), towel('#f6f1e4', '#4f8fb0'), board('#8a6a48', '#fbf6e8', { clip: '#b9bdc0' })],
    posture: { elbowL: 1.2, armL: 0.1, lean: 0.03 }, habit: 'roll', gait: { stride: 1.08 },
  },
  // Master of the hall and PE teacher: the biggest person in town with the smallest voice.
  tiansui: {
    height: 1.86, head: 1.12, skin: '#dfa878', blush: '#d9583e', hair: crop('#3a2a22', { sweep: 0.75, light: '#96603a', long: 0.03, lift: 0.021 }), eyes: { color: '#6a4426', h: 0.94, flick: 1.1 }, brows: { h: 1.45, w: 1.0 }, jaw: 1.08, cheek: 1.03, girth: 1.2, shoulder: 1.24, chest: 1.04, arms: 1.2, hands: 1.1, hips: 1.1,
    top: { color: '#ebdfc4', hem: 0.55, sleeveColor: '#b5643c', cuff: '#8a4526', stripe: '#f2dcae' }, legs: { color: '#5a4236', stripe: '#b5643c', dust: '#a8784e', end: 0.1, wide: 1.04 }, shoes: sneakers('#ead9bc', '#7a5a42', { toe: '#c9ab84', wide: 1.05 }),
    wear: [over('#b5643c', { gap: 0.5, hem: 0.535, lift: 0.017, trim: '#8a4526', collar: 0.034, bands: [[0.565, '#8a4526', 0.014]] }), whistle('#2f6f5a', '#f0c040')],
    posture: { elbow: 0.05 }, gait: { sway: 1.3, stride: 1.04 }, habit: 'roll',
  },
  // Rival: plum coat, short hair, always looking at the figures.
  luxiaoman: {
    busy: true, height: 1.6, head: 1.06, skin: '#ffe0c8', smile: 0.4, smirk: -1.8, hair: bob('#4a2536', { light: '#a85a72', len: 0.1, part: 0.42, short: 0.7 }), eyes: { color: '#7a3a58', flick: 2, h: 0.96 }, brows: { w: 0.94, h: 1.1, arch: 0.7, raised: 1.3 },
    top: { color: '#3a3440', hem: 0.55, sleeveColor: '#8e2f4f', cuff: '#6c2039' }, legs: { color: '#f2ede6', end: 0.105 }, shoes: sneakers('#5a2036', '#f4f1ea'),
    wear: [over('#8e2f4f', { gap: 0.4, hem: 0.3, lift: 0.016, trim: '#6c2039', collar: 0, flare: 0.1 }), hood('#8e2f4f', '#e8b8a0'), belt('#6c2039', { h: 0.016, buckle: '#e0b860', at: 0 }), board('#2c3038', '#8fd8e8', { w: 0.16, h: 0.2 })],
    posture: { elbowL: 1.25, armL: 0.12, nod: 0.02 }, habit: 'wrist', habitEvery: 6, gait: { stride: 1.06 },
  },
  // Food courier: helmet, bright vest with a light strip, box on the back.
  mashangdao: {
    hat: true, hatLow: 0.16, height: 1.73, head: 1.07, skin: '#ecbd92', hair: crop('#2c2625', { sweep: 0.1 }), eyes: { color: '#4a382c', h: 0.88, flick: 0.4 }, brows: { h: 1.3 }, jaw: 1.08, nose: 1.15,
    top: { color: '#4a525e', hem: 0.545, cuff: '#343a44' }, legs: { color: '#343a44', end: 0.092 }, shoes: sneakers('#3a3f48', '#f2c81e'),
    wear: [over('#f4cf1c', { gap: 0.12, hem: 0.56, lift: 0.016, trim: '#d9a80e', collar: 0, bands: [[0.63, '#f1f3f0', 0.018], [0.8, '#f1f3f0', 0.018]] }), cap('#f7f4ea', { edge: 0.69, back: 0.24, lift: 0.054, trim: '#e0572f', stripe: '#e0572f', brim: 0.035, shell: true, chinStrap: '#343a44' }), backpack('#2f8f86', { size: [0.34, 0.34, 0.24], y: 0.82, lift: 0.032, trim: '#23685f', box: true, pocket: '#f4cf1c' }), whistle('#343a44', null, { card: '#f7f4ea' })],
    habit: 'wrist', habitEvery: 5, gait: { arms: 1.15 },
  },
  // Retired, does tai chi on the square: white silk, cloth knots, red cloth shoes.
  zhuyunshou: {
    height: 1.58, head: 1.05, skin: '#f3cdaa', hair: perm(SILVER, { light: '#fffaf0', r: 0.068, low: 0.34 }), eyes: { ...OLD, color: '#4a4038', h: 0.8 }, brows: { color: '#a8a39b', h: 0.9, arch: 1.3 },
    top: { color: '#ebe6da', lining: '#e9e6dc', sleeve: 'wide', hem: 0.47, flare: 1.3, trim: '#cdb98c', trimH: 0.012 }, legs: { color: '#d8d1c0', end: 0.1, wide: 1.05, cuff: 0.85 }, shoes: { color: '#c23b34', sole: '#f6f1e4', h: 0.7, flat: true, surface: 'velvet', sock: '#f4efe4' },
    wear: [shirtCollar('#ebe6da', { drop: 0.01, spread: 0.3 }), buttons('#c9a24a', { from: 0.9, to: 0.58, n: 5, knot: true }), age(0.8)],
    habit: 'taiji', gait: { stride: 0.95, arms: 0.7 }, spry: 0.7,
  },
  // Sells talisman paper in the corner of the shop: indigo apron and kerchief, a little mill.
  monainai: {
    busy: true, hat: true, hatLow: 0.26, height: 1.5, head: 1.04, skin: '#eec7a2', hair: combedBun('#a39f9a', { up: -0.02, r: 0 }), eyes: { ...OLD, color: '#4a3f38' }, brows: { color: '#98938c', h: 1 }, girth: 1.06,
    top: { color: '#c9c0ae', hem: 0.5, sleeve: 'rolled', lining: '#b5ab98' }, legs: { color: '#4a4650', end: 0.1 }, shoes: { color: '#2f3f66', sole: '#efe8da', h: 0.75, flat: true, surface: 'velvet', sock: '#e8e2d2' },
    wear: [apron('#2f3f66', { hem: 0.34, top: 0.87, tie: '#22304f', pocket: '#3a4c78', dots: '#5a6c98' }), kerchief('#2f3f66', '#e8e2d2'), millstone(), age(1.1)],
    posture: { lean: 0.13, nod: -0.06, elbowL: 1.15, armL: 0.1, knee: 0.006 }, gait: { stride: 0.75, arms: 0.4 }, habit: 'back', spry: 0.5,
  },
  // Shop clerk: green vest over a white shirt, round glasses.
  xiaozhou: {
    height: 1.72, head: 1.09, skin: '#fad6b6', hair: crop('#2f2a2c', { sweep: -0.15, long: 0.045, lift: 0.024 }), eyes: { color: '#4a3c34', h: 0.86, flick: 0.2 }, brows: { h: 1.0, w: 0.95 }, girth: 0.95,
    top: { color: '#e9e5da', hem: 0.545, cuff: '#e2e0d8' }, legs: { color: '#5a5f68', end: 0.09 }, shoes: sneakers('#2f5a48', '#f4f1ea'),
    wear: [over('#2f6a50', { gap: 0.3, hem: 0.56, lift: 0.014, trim: '#234f3c', collar: 0, up: 0.006 }), shirtCollar('#efece2', { drop: 0.04, lift: 0.021 }), plate('#f2c84a', 1, { lift: 0.022 }), glasses('#46607c', { r: 0.034, round: 4 })],
    habit: 'scratch', posture: { nod: 0.03 },
  },
  // The master's grandmother: small, bent, a basket of peanuts.
  tianapo: {
    busy: true, hang: true, height: 1.42, head: 1.03, skin: '#e8bd96', hair: combedBun('#c4c0ba', { light: '#eeebe4', up: -0.03, back: 0.15, r: 0.05, pin: '#6a8f7a' }), eyes: { ...OLD, h: 0.66, color: '#4a3c34', lid: 0.2 }, brows: { color: '#b0aba3', h: 0.9 }, girth: 1.1, mouth: 0.95,
    top: { color: '#7d5a5e', hem: 0.5, flare: 1.06, cuff: '#5f4246' }, legs: { color: '#3f4250', end: 0.1 }, shoes: { color: '#33343c', sole: '#efe8da', h: 0.7, flat: true, surface: 'velvet', sock: '#d9cdb8' },
    wear: [flowers('#d9a09a', { n: 16, r: 0.016 }), shirtCollar('#5f4246', { drop: 0.015, spread: 0.25 }), buttons('#e8c07a', { from: 0.88, to: 0.56, n: 4, knot: true, x: -0.25 }), basket('#c79a5a', '#d9a766'), age(1.3)],
    posture: { lean: 0.42, nod: -0.34, knee: 0.012, elbow: 0.12, arm: 0.34 }, gait: { stride: 0.62, arms: 0.35, sway: 1.6 }, habit: 'back', habitEvery: 8, spry: 0.4,
  },

  // Six more who say nothing: farmer, housewife, pupil, pensioner, visitor, aunt.
  folk1: {
    hat: true, height: 1.7, head: 1.07, skin: '#e3b187', hair: crop('#3a3230', { sweep: 0.1 }), eyes: { ...OLD, color: '#4a382c' }, brows: { h: 1.4 }, jaw: 1.1, girth: 1.02,
    top: { color: '#c9b99a', hem: 0.55, sleeve: 'rolled', lining: '#b3a27f' }, legs: { color: '#6b5f50', end: 0.13, wide: 1.1, dust: '#8f7a58' }, shoes: { color: '#5a7a4a', sole: '#3a4a34', h: 1.1 },
    wear: [over('#8b8458', { gap: 0.26, hem: 0.57, lift: 0.012, collar: 0, trim: '#6d6741' }), strawHat('#dcc08a', { ribbon: '#c2a468', r: 0.232 }), pocket('#7a7349', 0.75, 0.66, { lift: 0.016 })], habit: 'roll',
  },
  folk2: {
    busy: true, hang: true, height: 1.62, head: 1.05, skin: '#f8d2b0', hair: ponytail('#4a3028', { light: '#a06a48', tie: '#6fae8a', y: 0.36, len: 0.26 }), eyes: { color: '#5a4030', flick: 1.2 }, brows: { w: 0.9, h: 0.8 },
    top: { color: '#ebe1ca', hem: 0.38, flare: 1.25, sleeveColor: '#d99a5c', cuff: '#c08448', breaks: [0.715], paint: ({ y }) => (y < 0.715 ? '#7fa58a' : '#ebe1ca') }, legs: { color: '#e6d8bf', end: 0.43, wide: 0.85 }, shoes: { color: '#c98a5a', sole: '#8a5a3a', h: 0.8 },
    wear: [over('#d99a5c', { gap: 0.5, hem: 0.55, lift: 0.012, collar: 0, trim: '#c08448' }), shoppingBag('#f2f0e6', { leek: true })], habit: 'wrist',
  },
  folk3: {
    height: 1.52, head: 1.05, skin: '#fbd8b8', hair: crop('#2f2624', { spiky: 0.35 }), eyes: { color: '#4f3a2c', h: 1.0, flick: 0.3 }, brows: { h: 1.1 }, cheek: 1.02,
    top: { color: '#8fb35a', hem: 0.53, sleeve: 'short', flare: 1.17, neck: '#6f9440' }, legs: { color: '#3f5878', end: 0.34, wide: 1.08 }, shoes: sneakers('#f4f1ea', '#e0683c', { sock: '#f7f5ee' }),
    wear: [backpack('#e0683c', { size: [0.25, 0.3, 0.12], trim: '#b94e28', pocket: '#f08a5a' })], habit: 'bounce', spry: 1.3,
  },
  folk4: {
    busy: true, hat: true, height: 1.66, head: 1.07, skin: '#eabf98', hair: crop('#cfccc6', { light: '#f4f1ea', sweep: 0.2 }), eyes: { ...OLD, color: '#4a4038' }, brows: { color: '#b5b0a8', h: 1.5 }, girth: 1.12, belly: 1.2, jaw: 1.1,
    top: { color: '#ece7da', hem: 0.535, sleeve: 'short', flare: 1.1, neck: '#e6e2d6' }, legs: { color: '#7a7468', end: 0.33, wide: 1.08 }, shoes: { color: '#5a4a3c', sole: '#3c332c', clog: true },
    wear: [fan('#e8d3a0', '#a87a48'), age(1), cap('#8a8f86', { edge: 0.72, back: 0.6, lift: 0.03, brim: 0.055 })], posture: { elbowL: 1.3, armL: 0.15 }, habit: 'back', spry: 0.5,
  },
  folk5: {
    hat: true, height: 1.66, head: 1.06, skin: '#ffdcc0', hair: bob('#6a4632', { light: '#c08a5a', len: -0.12, part: -0.2 }), eyes: { color: '#5a6a4a', flick: 1.6 }, brows: { w: 0.88, h: 0.8 },
    top: { color: '#a9c6dc', hem: 0.3, flare: 1.4, sleeve: 'short', breaks: [0.7, 0.735], paint: ({ y }) => (y > 0.7 && y < 0.735 ? '#f6efe0' : '#a9c6dc') }, legs: { color: '#e6ded0', end: 0.36, wide: 0.8 }, shoes: { color: '#f4efe4', sole: '#d9b98a', h: 0.8 },
    wear: [flowers('#f4f7fa', { n: 22, r: 0.0165 }), strawHat('#f0dcae', { r: 0.215, ribbon: '#4f7fa8', tilt: 0.12 })], habit: 'strap',
  },
  folk6: {
    busy: true, hang: true, height: 1.57, head: 1.05, skin: '#f0c6a0', hair: perm('#2f2827', { light: '#7a5a4a', r: 0.062 }), eyes: { color: '#4a3830', h: 0.84, flick: 0.8, lid: 0.06 }, brows: { w: 0.9, h: 0.8, arch: 1.4 }, cheek: 1.07, girth: 1.16,
    top: { color: '#c8504a', hem: 0.51, flare: 1.05, cuff: '#a03a36' }, legs: { color: '#3c3a48', end: 0.095, wide: 1.05 }, shoes: { color: '#3c3a48', sole: '#e8e0d0', h: 0.8 },
    wear: [flowers('#f6c878', { n: 17, r: 0.021 }), shirtCollar('#a03a36', { drop: 0.03 }), shoppingBag('#e86a8a')], habit: 'wrist', gait: { sway: 1.4 },
  },
};
{ // bones that depend on the finished measures
  const top = (s, t) => s.height - 0.028 - 0.295 * HEAD * (s.head ?? 1) * (1 - t);
  CAST.dingxiaohe.sway = swing(top(CAST.dingxiaohe, 0.75));
  for (const id of ['hero-mang', 'hero-dong']) CAST[id].sway = swing(top(CAST[id], 0.98), 1.7); // ribbon and hair
  CAST.xiaoyu.sway = swing(top(CAST.xiaoyu, 0.48), 0.35);
}
