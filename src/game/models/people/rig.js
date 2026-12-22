// The skeleton that all people share: 20 bones driven by 16 channels (assets/animals-kit.js explains the mechanics).
//
// Two channels carry more than one thing, because 16 are few for a whole person:
//   LID    upper lids, 1 = closed. LID_TURN turns them five times around (their ends, with 0.4 of the weight, twice) and
//          so leaves them where they are - but brings out what the right hand holds: once LID_TURN the brush, twice the
//          phone (PROP). At rest these props are tiny, inside the hand.
//   MOUTH  0.1 = calm smile, 0.5 = open, -0.25 = turned down, 0.9 = shouting, 1 = laughing: eyelids drawn as two arches
//          grow with it out of the head and only surface at the very end. The seal of the heroes scales with it too, so
//          it shows while they shout and stamp, and is hidden in the hand otherwise.
import { makeRig } from '../../../assets/animals-kit.js';

export const CH = {
  lean: 0, // upper body forward
  twist: 1, // shoulders to the person's left
  yaw: 2, nod: 3, // head: to the left, down
  armL: 4, elbowL: 5, armR: 6, outR: 7, elbowR: 8, // arms forward / up, right arm outwards, elbows bent
  legL: 9, kneeL: 10, legR: 11, kneeR: 12, // legs forward, knees bent
  lid: 13, brow: 14, mouth: 15, // brow: 1 angry .. -1 sad
};
export const LID_TURN = 127.5; // = 255 / 2: makes the weights below exact in a byte
export const LID_GAIN = (Math.PI * 10) / LID_TURN;
export const LID_ENDS = 102 / 255;
export const PROP = { none: 0, brush: LID_TURN, phone: LID_TURN * 2 };
/** Model scale of a hidden prop and its weight on the bone `keep`, which makes it vanish at the other's turn. */
export const PROP_FIT = {
  brush: { weight: 1 / 255, size: 1 / (LID_TURN * (1 - LID_TURN / 255)) }, // gone at twice
  phone: { weight: 2 / 255, size: 1 / (LID_TURN * 2 * (1 - (LID_TURN * 4) / 255)) }, // gone at once
};

/** Rig for the measures of measure() in body.js. m.sway: optional bone { parent, pivot, axis, channel, gain }. */
export function personRig(m) {
  const { hip, waist, chest, shoulder, elbow, hand, knee, head, eye } = m;
  const arm = (x) => [x * shoulder.x, shoulder.y, shoulder.z], low = (x) => [x * elbow.x, elbow.y, elbow.z], palm = [-hand.x, hand.y, hand.z];
  const bones = {
    lean: { pivot: [0, hip.y, 0], axis: 'x', channel: CH.lean },
    twist: { parent: 'lean', pivot: [0, chest, 0], axis: 'y', channel: CH.twist },
    yaw: { parent: 'lean', pivot: [0, head.neck, -0.01], axis: 'y', channel: CH.yaw },
    head: { parent: 'yaw', pivot: [0, head.neck, -0.01], axis: 'x', channel: CH.nod },
    armL: { parent: 'twist', pivot: arm(1), axis: 'x', channel: CH.armL, gain: -1 },
    elbowL: { parent: 'armL', pivot: low(1), axis: 'x', channel: CH.elbowL, gain: -1 },
    armR: { parent: 'twist', pivot: arm(-1), axis: 'x', channel: CH.armR, gain: -1 },
    outR: { parent: 'armR', pivot: arm(-1), axis: 'z', channel: CH.outR, gain: -1 },
    elbowR: { parent: 'outR', pivot: low(-1), axis: 'x', channel: CH.elbowR, gain: -1 },
    legL: { pivot: [hip.x, hip.y, 0], axis: 'x', channel: CH.legL, gain: -1 },
    kneeL: { parent: 'legL', pivot: [hip.x, knee, 0], axis: 'x', channel: CH.kneeL },
    legR: { pivot: [-hip.x, hip.y, 0], axis: 'x', channel: CH.legR, gain: -1 },
    kneeR: { parent: 'legR', pivot: [-hip.x, knee, 0], axis: 'x', channel: CH.kneeR },
    lidUp: { parent: 'head', pivot: eye.up, axis: 'x', channel: CH.lid, gain: LID_GAIN },
    laugh: { parent: 'head', pivot: eye.laugh, axis: 'scale', channel: CH.mouth },
    brow: { parent: 'head', pivot: eye.brow, axis: 'hide', channel: CH.brow },
    mouth: { parent: 'head', pivot: eye.mouth, axis: 'scale', channel: CH.mouth },
    grip: { parent: 'elbowR', pivot: palm, axis: 'scale', channel: CH.lid },
    keep: { parent: 'grip', pivot: palm, axis: 'hide', channel: CH.lid },
  };
  if (m.sway === 'seal') bones.seal = { parent: 'elbowR', pivot: palm, axis: 'scale', channel: CH.mouth };
  else if (m.sway) bones.sway = m.sway;
  return makeRig(bones);
}
