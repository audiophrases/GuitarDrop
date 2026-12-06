import { chart } from './music.js';

function study(info, phrases) {
  const notes = [];
  let beat = 0;
  const sec = 60 / info.bpm;
  for (const phrase of phrases) {
    for (const [string, fret, beats] of phrase) {
      if (string) notes.push({ string, fret, start: beat * sec, end: (beat + beats) * sec });
      beat += beats;
    }
  }
  return chart({ ...info, notes, duration: beat * sec });
}

// Long–short pairs give the riff a shuffle feel.
const riff = [
  [4, 7, 1],
  [3, 5, 2 / 3],
  [3, 7, 1 / 3],
  [2, 5, 1],
  [3, 7, 2 / 3],
  [3, 5, 1 / 3]
];
const answer = [
  [4, 7, 1],
  [4, 5, 2 / 3],
  [5, 7, 1 / 3],
  [5, 5, 1],
  [4, 7, 1]
];
const turn = [
  [2, 10, 2 / 3],
  [2, 8, 1 / 3],
  [3, 9, 1],
  [3, 5, 1],
  [4, 7, 1]
];
const climb = [
  [6, 5, 0.5],
  [6, 8, 0.5],
  [5, 5, 0.5],
  [5, 7, 0.5],
  [4, 5, 0.5],
  [4, 7, 0.5],
  [3, 5, 0.5],
  [3, 7, 0.5]
];
const high = [
  [2, 5, 0.5],
  [2, 8, 0.5],
  [1, 5, 1],
  [1, 8, 0.5],
  [1, 5, 0.5],
  [2, 8, 0.5],
  [2, 5, 0.5]
];
const arp = [
  [5, 0, 0.5],
  [4, 2, 0.5],
  [3, 2, 0.5],
  [2, 1, 0.5],
  [1, 0, 1],
  [2, 1, 0.5],
  [3, 2, 0.5]
];
const arpF = [
  [4, 3, 0.5],
  [3, 2, 0.5],
  [2, 1, 0.5],
  [1, 1, 0.5],
  [1, 0, 1],
  [2, 1, 0.5],
  [3, 2, 0.5]
];

// Opening two phrases from Singing's "Ode to Friends", adapted for guitar.
const ode = [
  [1, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [1, 3, 1],
  [1, 3, 1],
  [1, 1, 1],
  [1, 0, 1],
  [2, 3, 1],
  [2, 1, 1],
  [2, 1, 1],
  [2, 3, 1],
  [1, 0, 1]
];
export const studies = [
  study(
    {
      id: 'copperline',
      title: 'Copperline Shuffle',
      artist: 'GuitarDrop originals',
      kind: 'Blues riff',
      key: 'A minor',
      bpm: 92,
      position: 5,
      art: 'copper'
    },
    [riff, answer, riff, turn, riff, answer, turn, [[4, 7, 4]]]
  ),
  study(
    {
      id: 'midnight',
      title: 'Midnight Run',
      artist: 'GuitarDrop originals',
      kind: 'Scale study',
      key: 'A minor',
      bpm: 108,
      position: 5,
      art: 'midnight'
    },
    [climb, high, climb, high]
  ),
  study(
    {
      id: 'water',
      title: 'Open Water',
      artist: 'GuitarDrop originals',
      kind: 'Arpeggio',
      key: 'A minor',
      bpm: 76,
      art: 'water'
    },
    [arp, arpF, arp, arpF]
  ),
  study(
    {
      id: 'ode',
      title: 'Ode to Joy',
      artist: 'Ludwig van Beethoven',
      kind: 'Melody',
      key: 'C major',
      bpm: 112,
      art: 'ode'
    },
    [
      ode,
      [
        [1, 0, 1.5],
        [2, 3, 0.5],
        [2, 3, 2]
      ],
      ode,
      [
        [2, 3, 1.5],
        [2, 1, 0.5],
        [2, 1, 2]
      ]
    ]
  )
];
