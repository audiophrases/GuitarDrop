import { chart } from './music.js';
import { bendCurve } from './techniques.js';

// Each step is [string, fret, beats] with optional techniques: { bend: 2 }
// (semitones), release, prebend, slide ('legato' | 'shift' to the next note on
// the string, or 'up' | 'down' off it), slideIn, legato, vibrato, palmMute,
// dead and harmonic. See techniques.js.
function study(info, phrases) {
  const notes = [];
  let beat = 0;
  const sec = 60 / info.bpm;
  for (const phrase of phrases) {
    for (const [string, fret, beats, how = {}] of phrase) {
      if (string) {
        const { bend, prebend, release, slide, harmonic, ...rest } = how;
        const n = { ...rest, string, fret, start: beat * sec, end: (beat + beats) * sec };
        if (bend || prebend)
          n.bend = bendCurve(n.start, n.end, bend || prebend, { release, pre: !!prebend });
        if (slide) n.slide = { type: slide };
        if (harmonic) n.harmonic = { type: harmonic };
        notes.push(n);
      }
      beat += beats;
    }
  }
  // A slide to the next note on the string knows how far it travels.
  notes.forEach((n, i) => {
    if (n.slide?.type !== 'legato' && n.slide?.type !== 'shift') return;
    const next = notes.slice(i + 1).find((m) => m.string === n.string);
    n.slide.semis = next.fret - n.fret;
    if (n.slide.type === 'legato') next.legato = 'slide';
  });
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

// Slow Burn: an A minor pentatonic lick that uses every animated technique.
const cry = [
  [3, 7, 1, { bend: 2 }],
  [3, 7, 1, { bend: 2, release: true }],
  [3, 5, 1, { legato: 'pull' }],
  [4, 7, 2, { vibrato: 1 }]
];
const rise = [
  [4, 5, 0.5],
  [4, 7, 0.5, { legato: 'hammer' }],
  [3, 5, 0.5, { slide: 'legato' }],
  [3, 7, 0.5],
  [2, 8, 1, { bend: 2 }],
  [1, 5, 2, { vibrato: 2 }]
];
const chug = [
  [6, 5, 0.5, { palmMute: true }],
  [6, 5, 0.5, { palmMute: true }],
  [6, 5, 0.5, { dead: true }],
  [6, 8, 0.5],
  [5, 5, 0.5, { palmMute: true }],
  [5, 5, 0.5, { dead: true }],
  [5, 7, 1, { slideIn: 'below' }]
];
const reply = [
  [2, 8, 1, { prebend: 2, release: true }],
  [2, 5, 1],
  [3, 7, 1, { vibrato: 1 }],
  [4, 7, 1, { slide: 'down' }]
];
const chime = [
  [3, 12, 1, { harmonic: 'natural' }],
  [2, 12, 1, { harmonic: 'natural' }],
  [1, 12, 2, { harmonic: 'natural' }]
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
      id: 'burn',
      title: 'Slow Burn',
      artist: 'GuitarDrop originals',
      kind: 'Technique study',
      key: 'A minor',
      bpm: 76,
      position: 5,
      art: 'burn'
    },
    [cry, rise, chug, reply, cry, rise, chug, chime]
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
