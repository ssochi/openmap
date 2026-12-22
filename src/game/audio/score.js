// The music of the game as notes: seven original pieces and the tune of the little red radio. Pure data and arithmetic;
// synth.js turns the notes into sound.
//
// Tunes are written in numbered notation, one token per eighth: 1..7 a degree of the major scale, ' an octave up, , an
// octave down, - hold, 0 rest, (5 6) two notes in one eighth, | for the eye. Chords are one per bar, a/b two in a bar.
// Patterns have 16 steps to the bar. compose(name, pass) gives the notes of one time through the piece; the passes differ
// (other instruments for some lines, other figures, small ornaments), so a loop does not sound like one.
import { rng } from '../../modeler/math.js';

const SCALE = [0, 2, 4, 5, 7, 9, 11];
const rest = (bars) => '0 0 0 0 0 0 0 0 | '.repeat(bars);

/** Semitones above the key: [root of the bass, six strings to pluck]. Sixths and ninths keep them soft; ii and Vs have no third,
 *  so that nearly every note of a five-tone tune sits well on them. */
export const CHORDS = {
  I: [0, [0, 7, 12, 16, 19, 21]], ii: [2, [2, 9, 12, 14, 19, 24]], iii: [4, [4, 11, 14, 19, 23, 26]],
  IV: [5, [5, 12, 16, 19, 21, 24]], V: [7, [7, 14, 19, 23, 26, 31]], Vs: [7, [7, 12, 14, 21, 24, 26]],
  vi: [9, [9, 16, 19, 24, 28, 31]], VII: [10, [10, 17, 22, 26, 29, 34]],
};

/** The tune in the radio, phrase by phrase, in F. The town hums it as well (part C of `town`), the night remembers it. */
export const TUNE = {
  key: 65, bpm: 92,
  phrases: ['3 5 - 6 5 - 3 - | 2 - 3 5 2 - - -', '3 5 - 6 1\' - 6 - | 5 - - - - - 0 0', '6 - 1\' 6 5 - 3 - | 2 3 5 3 2 - 1 -', '6, 1 - 2 3 - 5 - | 2 - 3 2 1 - - -'],
};
const tune = TUNE.phrases.join(' | ');

// A part: { chords, lines: [[voices, octave, loudness, tune]], arp: [voice, octave, loudness, figures], bass, drums, pad }.
// voices: 'flute' or 'flute|pluck' (taken in turn, pass by pass). figures: strings of string numbers, taken in turn as well.
export const PIECES = {
  title: { key: 62, bpm: 74, swing: 0, parts: [
    { chords: 'I vi IV Vs I vi ii Vs', pad: 0.5, bass: 'r.......5.......',
      arp: ['pluck', 0, 0.5, ['0.1.2.3.4.3.2.3.', '0.2.1.3.2.4.3.5.']],
      lines: [['flute', 1, 0.8, "5, - - 6, 1 - 6, - | 5, - - - 3, - 2, - | 3, - - 5, 6, - 5, 3, | 2, - - - - - 0 0 | 5, - - 6, 1 - 2 - | 3 - - 2 1 - 6, - | 5, - 6, - 3, - 2, 1, | 2, - - - - - 0 0"]] },
    { chords: 'IV I ii vi IV I Vs I', pad: 0.6, bass: 'r.......5...r...', drums: { shaker: '....x.......x...' },
      arp: ['pluck', 0, 0.5, ['0.1.2.3.4.3.2.3.', '0.3.2.4.3.5.4.2.']],
      lines: [['flute|pluck', 0, 0.8, "6 - - 5 6 - 1' - | 5 - - 3 5 - - - | 2 - - 3 5 - 3 2 | 3 - - - 6, - - - | 6 - - 5 6 - 1' - | 2' - 1' 6 5 - 3 - | 2 - 3 - 5 - 2 - | 1 - - - - - 0 0"],
        ['bell', 1, 0.35, rest(3) + '0 0 0 0 3 5 6 - | ' + rest(3) + "0 0 5 6 1' - - -"]] },
  ] },

  mountain: { key: 67, bpm: 98, swing: 0.06, parts: [
    { chords: 'I vi IV Vs I iii ii vi', bass: 'r.....r.5.......', drums: { shaker: '..x...x...x...x.', wood: '........x.......' },
      arp: ['pluck', -1, 0.42, ['0...2.3...2.3...', '0.....2.3...2...']],
      lines: [['pluck|flute', 0, 0.85, "3 - 5 - 6 - 5 3 | 5 - - - - - 2 3 | 5 - 6 - 1' - 6 5 | 3 - - - - - 2 3 | 5 - 3 - 2 - 1 2 | 3 - 5 - 2 - - - | 1 - 2 - 3 - 2 1 | 6, - - - - - 0 0"],
        ['bell', 0, 0.3, "0 0 0 0 0 0 0 0 | 0 0 0 5 3 5 - - | 0 0 0 0 0 0 0 0 | 0 0 0 5 6 1' - - | " + rest(3) + "0 0 0 3 5 6 - - |"]] },
    { chords: 'vi IV I iii vi ii Vs I', pad: 0.4, bass: 'r.....r.5...r...', drums: { shaker: '..x...x...x...x.', kick: 'x.........x.....', wood: '............x...' },
      arp: ['pluck', 0, 0.42, ['0.2.3.2.4.3.2.3.', '0.2.4.3.2.3.4.2.']],
      lines: [['flute', 0, 0.8, "6 - - 5 6 - 1' - | 2' - - 1' 6 - - - | 5 - - 3 5 - 6 - | 3 - - - - - 0 0 | 6 - - 5 6 - 1' - | 2' - 3' - 2' - 1' 6 | 1' - - 6 5 - 3 2 | 1 - - - - - 0 0"]] },
    { chords: 'I vi IV V I iii ii/V I', pad: 0.3, bass: 'r..r..r.5...5...', drums: { shaker: 'x.x.x.x.x.x.x.x.', kick: 'x.........x.....', wood: '....x.......x..x' }, fill: true,
      arp: ['pluck', -1, 0.42, ['0.2.3.2.3.2.3.4.', '0.2.3.4.3.2.3.2.']],
      lines: [['pluck', 0, 0.8, "3 - 5 - 6 - 5 3 | 5 - - 6 5 3 2 3 | 5 - 6 - 1' - 6 5 | 3 - - 5 3 2 1 2 | 5 - 3 - 2 - 1 2 | 3 - 5 - 6 - 5 - | 3 - 2 - 5, - 6, - | 1 - - - - - 0 0"],
        ['flute|bell', 1, 0.4, "0 0 0 0 0 0 0 0 | 1 - - - 6, - - - | 0 0 0 0 0 0 0 0 | 5, - - - 2 - - - | 0 0 0 0 0 0 0 0 | 2 - - - 5, - - - | 6, - - - 7, - - - | 1 - - - - - 0 0"]] },
  ] },

  town: { key: TUNE.key, bpm: 106, swing: 0.17, parts: [
    { chords: 'I V ii V I vi ii/V I', bass: 'r...5...r...5...', drums: { wood: '....x.......x.x.', shaker: '..x...x...x...x.', kick: 'x.......x.......' },
      arp: ['pluck', 0, 0.36, ['..2...3...2...3.', '..3...2...4...2.']],
      lines: [['flute', 0, 0.8, "5 3 5 6 - 5 3 0 | 2 3 5 - 3 2 1 0 | 2 2 3 5 - 6 5 3 | 2 - - 0 5, 6, 1 2 | 5 3 5 6 - 1' 6 0 | 5 6 5 3 - 2 3 0 | 2 3 2 1 6, - 1 2 | 1 - - 0 0 0 0 0"],
        ['pluck', -1, 0.6, rest(3) + '0 0 5, 0 0 0 0 0 | ' + rest(3) + '0 0 0 0 5, 0 1 0']] },
    { chords: 'vi iii IV I ii V/iii vi/ii V', bass: 'r...r...5...r...', drums: { wood: 'x.....x...x.....', shaker: 'x.x.x.x.x.x.x.x.', kick: 'x.......x.......', gong: '................' }, fill: true,
      arp: ['pluck', 0, 0.36, ['..2.3.4...2.3.4.', '0.2...3.0.2...4.']],
      lines: [['pluck|bell', 0, 0.8, "6 5 6 1' - 6 5 0 | 3 5 3 2 3 - - 0 | 6 5 6 1' - 2' 1' 6 | 5 - - 3 5 - - 0 | 2 3 2 5 - 3 2 0 | 7, - 2 - 3 - 7, - | 1 - 6, - 2 - 1 - | 2 - 3 - 5 - - 0"],
        ['flute', 1, 0.4, rest(1) + '0 0 0 0 0 2 1 7, | ' + rest(1) + '0 0 0 0 0 3 2 1 | ' + rest(4)]] },
    // The radio's tune, hidden under a chatty flute.
    { chords: 'I Vs I V vi ii vi/I V/I', pad: 0.4, bass: 'r.....r.5.....5.', drums: { shaker: '..x...x...x...x.', wood: '......x.......x.' },
      arp: ['pluck', 0, 0.3, ['0.2.3.2.4.2.3.2.', '0.3.2.3.0.3.2.4.']],
      lines: [['bell|pluck', 0, 0.62, tune],
        ['flute', 1, 0.4, "0 0 0 0 0 0 0 0 | 0 0 0 0 0 (5, 6,) 5, 0 | 0 0 0 0 0 0 0 0 | 0 0 5, 0 5, 6, 1 0 | 0 0 0 0 0 0 0 0 | 0 0 0 0 0 (6, 1) 6, 0 | 0 0 0 0 0 0 0 0 | 0 0 0 0 3 0 1 0"]] },
    { chords: 'I V ii V I vi ii/V I', bass: 'r...5...r...5.5.', drums: { wood: '....x..x....x.x.', shaker: 'x.x.x.x.x.x.x.x.', kick: 'x.......x.......', rim: '....x.......x...' }, fill: true, gongEnd: true,
      arp: ['pluck', 0, 0.36, ['..2...3...2...3.', '..2.3...4...3.2.']],
      lines: [['flute|flute', 0, 0.8, "5 3 5 6 - 5 3 0 | 2 3 5 - 3 2 1 0 | 2 2 3 5 - 6 5 3 | 2 - - 0 5 6 1' 2' | 3' 2' 1' 6 - 1' 6 0 | 5 6 5 3 - 2 3 0 | 2 3 2 1 6, - 7, - | 1 - - 0 5, 0 1 0"],
        ['pluck', 0, 0.45, "3 0 3 0 0 0 1 0 | 7, 0 7, 0 0 0 5, 0 | 6, 0 1 0 0 0 1 0 | 7, 0 0 0 0 0 0 0 | 3 0 3 0 0 0 1 0 | 3 0 1 0 0 0 1 0 | 0 0 0 0 0 0 0 0 | 3 0 0 0 0 0 0 0"]] },
  ] },

  battle: { key: 60, bpm: 150, swing: 0, parts: [
    { chords: 'vi vi IV V', bass: 'r.r.r.r.r.r.5.5.', drums: { kick: 'x.....x.x.......', clap: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.' }, fill: true,
      arp: ['pluck', 0, 0.6, ['0.02.03.02.03.2.', '0.0.2.0.3.0.2.4.']], lines: [] },
    { chords: 'vi vi IV V vi vi IV/V vi', bass: 'r.r.r.r.5.r.r.5.', drums: { kick: 'x.....x.x.......', clap: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.', wood: '..x..x....x..x..' }, fill: true,
      arp: ['pluck', 0, 0.42, ['0.23.23.0.23.2.3', '0.2.3.2.0.2.4.2.']],
      lines: [['reed|flute', 0, 0.8, "6 - - 5 6 1' - 6 | 5 3 5 6 - - - 0 | 6 - - 5 6 1' - 2' | 3' - 2' 1' 7 - - - | 6 - - 5 6 1' - 6 | 5 3 5 6 - - 5 6 | 1' - 6 - 5 - 3 5 | 6 - - - - - 0 0"]] },
    { chords: 'IV V iii vi IV V vi vi', pad: 0.4, bass: 'r..r..r.r..r..5.', drums: { kick: 'x..x..x.x..x....', clap: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.' }, fill: true,
      arp: ['pluck', 0, 0.42, ['0.23.2.40.23.2.3', '0.2.3.4.0.2.3.4.']],
      lines: [['flute|reed', 0, 0.8, "1' - 6 1' - 6 1' - | 2' - 7 2' - 7 6 - | 5 - 3 5 - 3 5 - | 6 5 6 1' 6 - - 0 | 1' - 6 1' - 2' 3' - | 2' - 1' 6 - 5 7 - | 3' - 2' 1' 2' 1' 6 5 | 6 - - - - 0 0 0"],
        ['bell', 1, 0.3, rest(3) + "0 0 0 0 0 3 2 1 | " + rest(3) + "0 0 0 0 3 2 1 6,"]] },
    { chords: 'vi vi vi V', bass: 'r.......r.....5.', drums: { taiko: 'x..x..x.x.x.x...', wood: '..x...x...x.x.x.', gong: 'x...............' }, fill: true,
      arp: ['pluck', 0, 0.5, ['0..0..0.3..2..0.', '0.....2.....3...']],
      lines: [['pluck', 1, 0.6, "0 0 0 0 0 0 0 0 | 6, 1 2 3 5 3 2 1 | 0 0 0 0 0 0 0 0 | 2 3 5 6 5 3 2 7,"]] },
    { chords: 'vi vi IV V vi vi IV/V vi', pad: 0.4, bass: 'r.r.r.r.5.r.r.5.', drums: { kick: 'x.....x.x.x.....', clap: '....x.......x...', shaker: 'xxx.xxx.xxx.xxx.', wood: '..x..x....x..x..' }, fill: true,
      arp: ['pluck', 0, 0.42, ['0.23.23.0.23.2.3', '0.24.24.0.23.2.4']],
      lines: [['flute', 0, 0.8, "6 - - 5 6 1' - 6 | 5 3 5 6 - - 1' 2' | 3' - - 2' 1' 6 - 5 | 7 - 5 7 2' - - - | 6 - - 5 6 1' - 6 | 5 3 5 6 - - 1' 2' | 3' - 2' 1' 2' - 7 - | 6 - - - - - 0 0"],
        ['reed', -1, 0.45, "0 0 0 0 0 0 0 0 | 0 0 0 0 3 - 1 - | 1' - - - 6 - - - | 5 - - - 2' - - - | 0 0 0 0 0 0 0 0 | 0 0 0 0 3 - 1 - | 6 - - - 5 - - - | 6 - - - - - 0 0"]] },
    { chords: 'IV V vi vi', bass: 'r.r.r.r.r.r.r.r.', drums: { kick: 'x.....x.x.......', clap: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.' }, gongEnd: true,
      arp: ['pluck', 0, 0.5, ['0.23.23.0.23.2.3']],
      lines: [['reed|flute', 0, 0.75, "6 1' - 6 1' - 6 1' | 7 2' - 7 2' - 1' 2' | 3' - 2' 1' 6 - 5 - | 6 - - - - 0 0 0"]] },
  ] },

  duel: { key: 62, bpm: 134, swing: 0.08, parts: [
    { chords: 'I I IV I ii V vi/IV V', bass: 'r..r..r.5...5...', drums: { kick: 'x.....x.x.......', rim: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.' }, fill: true,
      arp: ['pluck', 0, 0.4, ['..2...3...2...3.', '0...2...3...2...']],
      lines: [['reed', 0, 0.78, "5 5 0 5 6 5 3 0 | 5 - 1' - 6 - 5 0 | " + rest(2) + "2 2 0 2 3 2 1 0 | 2 - 5 - 3 - 2 0 | " + rest(2)],
        ['flute', 0, 0.8, rest(2) + "6 6 0 6 1' 6 5 0 | 3 5 6 5 3 - - 0 | " + rest(2) + '6, 1 2 3 5 3 5 6 | 5 - - - - 0 0 0']] },
    { chords: 'vi iii IV I vi iii IV V', pad: 0.35, bass: 'r.r...r.r.r...5.', drums: { kick: 'x.....x.x.......', clap: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.', wood: '..x..x....x.....' }, fill: true,
      arp: ['pluck', 0, 0.4, ['0.2.3.2.0.2.4.2.', '0.23.2.30.23.2.3']],
      lines: [['flute|pluck', 0, 0.8, "6 - 1' - 6 5 3 - | 5 - 3 2 3 - - 0 | 6 - 1' - 2' 1' 6 - | 5 - 6 3 5 - - 0 | 6 - 1' - 6 5 3 - | 5 - 7 - 2' - 7 - | 1' - 6 - 5 6 1' 3' | 2' - - - - 0 0 0"]] },
    { chords: 'I I V V', bass: 'r.......5.......', drums: { wood: 'x.x..x.x..x.x...', rim: '....x.......x...', gong: 'x...............' }, fill: true,
      arp: ['pluck', 0, 0.42, ['0...3...2...3...']],
      lines: [['reed', 0, 0.7, "1 0 3 0 5 0 0 0 | " + rest(1) + "7, 0 2 0 5 0 0 0 | " + rest(1)], ['flute', 0, 0.75, rest(1) + "1' 0 5 0 3 0 0 0 | " + rest(1) + '2 3 5 6 7 0 0 0']] },
    { chords: 'I I IV I ii V IV/V I', pad: 0.3, bass: 'r..r..r.5..5..5.', drums: { kick: 'x.....x.x.......', clap: '....x.......x...', shaker: 'xxx.xxx.xxx.xxx.', wood: '..x..x....x..x..' }, fill: true, gongEnd: true,
      arp: ['pluck', 0, 0.4, ['0.2.3.2.4.2.3.2.', '..2.3...2.3.4...']],
      lines: [['reed', 0, 0.6, "5 5 0 5 6 5 3 0 | 5 - 1' - 6 - 5 0 | 1 1 0 1 1 4 1 0 | 1 3 3 3 1 - - 0 | 2 2 0 2 3 2 1 0 | 2 - 5 - 3 - 2 0 | 4 - 6 - 5 - 7 - | 5 - - - 3 0 1 0"],
        ['flute', 0, 0.75, "0 0 0 0 0 0 5 6 | 1' - 3' - 2' - 1' 0 | 6 6 0 6 1' 6 5 0 | 3 5 6 5 3 - - 0 | 0 0 0 0 0 0 5 6 | 7 - 2' - 7 - 5 0 | 6 - 1' - 2' - 5' - | 1' - - - 5 0 1' 0"]] },
    { chords: 'vi IV ii V', bass: 'r.r.r.r.5.5.5.5.', drums: { kick: 'x.......x.......', shaker: 'x.x.x.x.x.x.x.x.', rim: '....x.......x.x.' }, fill: true,
      arp: ['pluck', 0, 0.48, ['0.23.2.30.23.2.4']],
      lines: [['pluck|reed', 0, 0.7, "6 - 6 5 6 1' 6 0 | 4 - 6 - 1' - 6 0 | 2' - 1' 6 5 - 4 0 | 5 - 7 - 2' - 0 0"]] },
  ] },

  master: { key: 65, bpm: 158, swing: 0, parts: [
    { chords: 'vi vi vi vi', bass: 'r...r...r...r.5.', drums: { taiko: 'x..x..x.x.......', wood: '............x.x.', gong: 'x...............' }, fill: true,
      arp: ['pluck', -1, 0.6, ['0.0.3.0.2.0.3.0.', '0..0..2.0..0..3.']], lines: [] },
    { chords: 'vi iii V vi vi iii IV/V vi', bass: 'r.r.r.r.r.r.5.5.', drums: { taiko: 'x..x..x.x.......', clap: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.' }, fill: true,
      arp: ['pluck', 0, 0.4, ['0.23.23.0.23.2.3', '0.2.3.2.0.2.3.2.']],
      lines: [['reed', 0, 0.8, "6, - - - 1 - 2 - | 3 - - 2 3 5 3 - | 2 - - 1 2 - 7, - | 1 - 2 - 6, - - - | 6, - - - 1 - 2 - | 3 - - 5 6 - 5 - | 4 - 3 1 2 - 7, - | 6, - - - - - 0 0"]] },
    { chords: 'vi iii V vi vi iii IV/V vi', pad: 0.4, bass: 'r.r.r.r.5.r.r.5.', drums: { taiko: 'x..x..x.x..x..x.', clap: '....x.......x...', shaker: 'xxx.xxx.xxx.xxx.', wood: '..x..x....x..x..' }, fill: true,
      arp: ['pluck', 0, 0.4, ['0.23.23.0.23.2.3', '0.24.23.0.24.2.3']],
      lines: [['flute', 0, 0.8, "6 - - - 1' - 2' - | 3' - - 2' 3' 5' 3' - | 2' - - 1' 2' - 7 - | 1' - 2' - 6 - - - | 6 - - - 1' - 2' - | 3' - - 5' 3' - 2' - | 1' 2' 1' 6 7 - 2' - | 6 - - - - - 0 0"],
        ['reed', -1, 0.45, "0 0 0 0 0 0 0 0 | 7 - - - 5 - - - | 7 - - - 5 - - - | 6 - - - 3 - - - | 0 0 0 0 0 0 0 0 | 7 - - - 5 - - - | 6 - - - 5 - - - | 6 - - - - - 0 0"]] },
    // The harvest: the same drums, but the sun comes out.
    { chords: 'I iii ii V IV I V I', pad: 0.55, bass: 'r..r..r.5..5..5.', drums: { taiko: 'x.....x.x.......', clap: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.' }, fill: true,
      arp: ['pluck', 0, 0.42, ['0.2.3.4.3.2.3.4.', '0.23.2.40.23.2.4']],
      lines: [['reed|flute', 0, 0.8, "5 - - - 6 - 5 - | 3 - 5 - 7 - - - | 2' - - - 1' - 6 - | 5 - - - - - 3 5 | 6 - - - 1' - 6 - | 5 - 3 - 2 - 3 - | 5 - - - 6 - 7 - | 1' - - - - - 0 0"],
        ['bell', 1, 0.3, rest(3) + "0 0 2 0 5 0 0 0 | " + rest(3) + "0 0 3 0 5 0 1' 0"]] },
    { chords: 'vi vi IV V', bass: 'r.......r.......', drums: { taiko: 'x.x..x.xx.x..xx.', clap: 'x...x...x...x.x.', gong: 'x...............' }, fill: true,
      arp: ['pluck', -1, 0.55, ['0..0..0.3..2..0.']], lines: [['pluck', 1, 0.6, "0 0 0 0 0 0 0 0 | 6, 1 2 3 2 1 6, 0 | 0 0 0 0 0 0 0 0 | 2 5 2 7, 5, - - 0"]] },
    { chords: 'vi iii V vi vi iii IV/V vi', pad: 0.45, bass: 'r.r.r.r.5.r.r.5.', drums: { taiko: 'x..x..x.x..x..x.', clap: '....x.......x...', shaker: 'xxx.xxx.xxx.xxx.' }, fill: true, gongEnd: true,
      arp: ['pluck', 0, 0.4, ['0.23.23.0.23.2.3', '0.24.23.0.24.2.3']],
      lines: [['reed', 0, 0.75, "6, - - - 1 - 2 - | 3 - - 2 3 5 3 - | 2 - - 1 2 - 7, - | 1 - 2 - 6, - - - | 6, - - - 1 - 2 - | 3 - - 5 6 - 5 - | 4 - 3 1 2 - 5 - | 6 - - - - - 0 0"],
        ['flute', 1, 0.5, rest(1) + "0 0 0 0 7, 1 7, 5, | " + rest(1) + "0 0 0 0 3, 5, 6, 1 | " + rest(1) + "0 0 0 0 3 - 2 - | 1 - 6, - 7, - 2 - | 1 - - - - - 0 0"]] },
  ] },

  night: { key: 60, bpm: 66, swing: 0, parts: [
    { chords: 'I IV vi iii ii IV Vs I', pad: 0.6, bass: 'r...............',
      arp: ['pluck', 0, 0.34, ['0...2...4...3...', '0...3...2...4...']],
      lines: [['bell', 1, 0.5, "5, - - - 3, - 5, - | 6, - - - 5, - - - | 1 - - - 6, - 5, - | 3, - - - - - 0 0 | 2, - - - 3, - 5, - | 6, - 5, - 3, - - - | 2, - - - 1, - 5, - | 1, - - - - - 0 0"]] },
    { chords: 'vi iii IV I IV I ii/Vs I', pad: 0.7, bass: 'r.......5.......',
      arp: ['pluck', 0, 0.34, ['0...2.3.4...3.2.', '0...3...4...2...']],
      lines: [['flute', 0, 0.6, "3 - - - 6 - 5 - | 5 - 3 - 2 - - - | 1 - - 2 3 - 5 - | 3 - - - - - 0 0 | 6 - - - 5 - 3 - | 2 - 3 - 1 - - - | 2 - - - 5, - - - | 1 - - - - - 0 0"],
        ['bell', 0, 0.32, rest(6) + "0 0 0 0 0 0 0 0 | 3' 5' - 6' 5' - 3' -"]] },
  ] },
};

/** Splits a tune into { at, long, n } in eighths; n in semitones above the key, at counted from the start. */
export function readTune(text) {
  const out = [];
  let at = 0, last = null, group = null;
  for (const token of text.replaceAll('|', ' ').replace(/([()])/g, ' $1 ').trim().split(/\s+/)) {
    if (token === '(') { group = []; continue; }
    if (token === ')') {
      group.forEach((n, i) => out.push((last = { at: at + i / group.length, long: 1 / group.length, n })));
      at++; group = null; continue;
    }
    if (token === '-') { if (last) last.long++; at++; continue; }
    const m = /^([0-7])([',]*)$/.exec(token);
    if (!m) throw new Error(`score: "${token}" is not a note`);
    const n = m[1] === '0' ? null : SCALE[m[1] - 1] + 12 * [...m[2]].reduce((k, c) => k + (c === "'" ? 1 : -1), 0);
    if (group) { group.push(n); continue; }
    if (n === null) last = null; else out.push((last = { at, long: 1, n }));
    at++;
  }
  out.length8 = at;
  return out;
}

const FILLS = [{ taiko: '........x.x.xxx.' }, { wood: '........x..x..x.', taiko: '............x.x.' }, { rim: '........x.xxx.x.' }];

/**
 * The notes of one pass: { seconds, bars, notes: [{ t, d, m, v, i }] } sorted by time. t start and d length in seconds, m
 * the MIDI pitch (drums: 0), v loudness 0..1, i the instrument (synth.js, VOICES).
 */
export function compose(name, pass = 0) {
  const piece = PIECES[name], r = rng(`${name}:${pass}`), eighth = 30 / piece.bpm, bar = eighth * 8, notes = [];
  const time = (e) => { const k = Math.floor(e + 1e-6), f = e - k; return (k + (k % 2 ? piece.swing * (1 - f) : piece.swing * f) + f) * eighth; }; // e in eighths
  const put = (e, long, m, v, i, loose = 1) => notes.push({ t: Math.max(0, time(e) + (r() - 0.5) * 0.012 * loose), d: long * eighth, m, v: v * (0.92 + 0.16 * r()), i });
  let at = 0; // bars
  piece.parts.forEach((part, index) => {
    const chords = part.chords.split(/\s+/).map((c) => { const [a, b = a] = c.split('/'); return [CHORDS[a], CHORDS[b]]; }), bars = chords.length;
    for (const [voices, octave, loud, text] of part.lines) {
      const list = voices.split('|'), i = list[pass % list.length], line = readTune(text);
      for (const q of line) {
        const strong = q.at % 8 === 0 ? 1.08 : q.at % 2 === 0 ? 1 : 0.88, m = piece.key + 12 * octave + q.n;
        put(at * 8 + q.at, q.long, m, loud * strong, i);
        if (pass && loud > 0.6 && q.long >= 2 && r.chance(0.14) && i !== 'reed') put(at * 8 + q.at - 0.25, 0.25, m + (r.chance(0.6) ? -2 : 3), loud * 0.5, i === 'flute' ? 'pluck' : i); // a grace note
      }
    }
    const [voice, octave, loud, figures] = part.arp, figure = figures[(pass + index) % figures.length], root = piece.key - 12;
    chords.forEach((pair, b) => {
      const start = (at + b) * 8;
      for (let k = 0; k < 16; k++) {
        const [bass, strings] = pair[k < 8 ? 0 : 1], split = pair[0] !== pair[1] && k === 8;
        if (figure[k] !== '.') put(start + k / 2, 1.6, root + 12 * octave + strings[+figure[k]], loud * (k % 4 ? 0.85 : 1), voice);
        const step = part.bass[k];
        if (step !== '.' || split) {
          let low = root - 12 + bass + (step === '5' && !split ? 7 : 0);
          while (low > 50) low -= 12;
          while (low < 33) low += 12;
          put(start + k / 2, 1.5, low, k % 8 ? 0.6 : 0.78, 'bass', 0.4);
        }
      }
      if (part.pad) for (const [half, chord] of pair[0] === pair[1] ? [[0, pair[0]]] : [[0, pair[0]], [4, pair[1]]]) for (const s of [1, 2, 3]) put(start + half, pair[0] === pair[1] ? 8 : 4, root + chord[1][s], part.pad * 0.5, 'pad', 0);
      const last = part.fill && b === bars - 1 ? FILLS[(pass + index) % FILLS.length] : null;
      for (const [drum, line] of Object.entries({ ...part.drums, ...last })) for (let k = 0; k < 16; k++) if (line[k] === 'x') put(start + k / 2, 0.5, 0, k % 8 === 0 ? 0.8 : k % 4 === 0 ? 0.7 : k % 2 === 0 ? 0.55 : 0.4, drum, 0.5);
    });
    if (part.gongEnd) put((at + bars) * 8 - 4, 2, 0, 0.6, 'gong');
    at += bars;
  });
  notes.sort((a, b) => a.t - b.t);
  return { seconds: at * bar, bars: at, notes };
}

/** The first n phrases of the radio's tune (n may be 0.5: half a phrase): { seconds, notes }. */
export function radioTune(n = 4) {
  const eighth = 30 / TUNE.bpm, notes = [], end = Math.min(TUNE.phrases.length, Math.max(0, n)) * 16;
  TUNE.phrases.forEach((text, k) => { for (const q of readTune(text)) if (k * 16 + q.at < end) notes.push({ t: (k * 16 + q.at) * eighth, d: q.long * eighth, m: TUNE.key + q.n, v: q.at % 4 ? 0.7 : 0.85, i: 'radio' }); });
  return { seconds: end * eighth, notes };
}
