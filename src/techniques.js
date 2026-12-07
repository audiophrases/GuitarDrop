// Guitar techniques kept on each note, and how they move over time. The
// fretboard animation, the scrolling tab and the synthesized guide all read
// these, so what you see and what you hear stay in step.
//
// Times are chart seconds; pitch offsets are semitones.
//   bend      [[time, semitones], …]  the bend curve (a pre-bend starts above 0)
//   slide     { type: 'shift' | 'legato', semis } to the next note on the string,
//             or { type: 'up' | 'down' } off the end of the note
//   slideIn   'below' | 'above'
//   legato    'hammer' | 'pull' | 'slide': sounded by the fretting hand, not picked
//   vibrato   1 slight, 2 wide
//   palmMute, dead, tap   true
//   harmonic  { type: 'natural' | 'artificial' | 'pinch' | 'tap' | 'semi' | 'feedback', midi }
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

export const TECHNIQUES = ['bend', 'slide', 'slideIn', 'legato', 'vibrato', 'palmMute', 'dead', 'harmonic', 'tap'];
export function techniques(note) {
  const kept = {};
  for (const key of TECHNIQUES) if (note[key] !== undefined && note[key] !== null && note[key] !== false) kept[key] = note[key];
  return kept;
}

const SLIDE_IN = 3; // frets travelled sliding into a note
const SLIDE_OFF = 4; // frets travelled sliding off a note
export const VIBRATO_RATE = 5.5; // per second of chart time
export const VIBRATO_DEPTH = [0, 0.35, 0.7]; // semitones: slight, wide
const slideOutSpan = (n) => clamp((n.end - n.start) * 0.4, 0.06, 0.3);
const slideInSpan = (n) => clamp((n.end - n.start) * 0.3, 0.05, 0.16);
export const vibratoStart = (n) => n.start + Math.min(0.15, (n.end - n.start) * 0.25);

// A written bend as a curve: bend up quickly, then hold or release.
export function bendCurve(start, end, semis, { release = false, pre = false } = {}) {
  const span = end - start,
    move = Math.min(0.25, span * 0.3);
  if (pre && release) {
    const at = start + span * 0.3;
    return [[start, semis], [at, semis], [at + move, 0], [end, 0]];
  }
  if (pre) return [[start, semis], [end, semis]];
  if (release) return [[start, 0], [start + move, semis], [end - move, semis], [end, 0]];
  return [[start, 0], [start + move, semis], [end, semis]];
}

export function bendAt(n, t) {
  const p = n.bend;
  if (!p?.length) return 0;
  if (t <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) {
    if (t <= p[i][0]) {
      const [t0, v0] = p[i - 1],
        [t1, v1] = p[i];
      return t1 > t0 ? v0 + ((v1 - v0) * (t - t0)) / (t1 - t0) : v1;
    }
  }
  return p.at(-1)[1];
}
export const maxBend = (n) => (n.bend?.length ? Math.max(...n.bend.map((p) => p[1])) : 0);

// Where the finger is along the string, in frets from the written fret.
export function slideAt(n, t) {
  let shift = 0;
  if (n.slideIn) {
    const p = clamp((t - n.start) / slideInSpan(n), 0, 1);
    shift += (n.slideIn === 'above' ? SLIDE_IN : -SLIDE_IN) * (1 - p);
  }
  if (n.slide) {
    const span = slideOutSpan(n),
      p = clamp((t - (n.end - span)) / span, 0, 1);
    const reach = n.slide.type === 'up' ? SLIDE_OFF : n.slide.type === 'down' ? -SLIDE_OFF : n.slide.semis || 0;
    shift += reach * p;
  }
  return shift;
}
export const slideReach = (n) =>
  n.slide ? (n.slide.type === 'up' ? SLIDE_OFF : n.slide.type === 'down' ? -SLIDE_OFF : n.slide.semis || 0) : 0;
export const slideInFrom = (n) => (n.slideIn ? (n.slideIn === 'above' ? SLIDE_IN : -SLIDE_IN) : 0);

// Vibrato pushes the string like a small, repeated bend (0 to its depth).
export function vibratoAt(n, t) {
  if (!n.vibrato) return 0;
  const from = vibratoStart(n);
  if (t <= from || t >= n.end) return 0;
  const fade = clamp((t - from) / 0.12, 0, 1);
  return VIBRATO_DEPTH[n.vibrato] * fade * (0.5 + 0.5 * Math.sin(2 * Math.PI * VIBRATO_RATE * (t - from)));
}

// Pitch above the written fret from bends and slides, for the guide synth.
export const pitchAt = (n, t) => bendAt(n, t) + slideAt(n, t);
// Breakpoints of that pitch between two times; null when it never moves.
export function pitchCurve(n, from, to) {
  if (!n.bend && !n.slide && !n.slideIn) return null;
  const times = new Set([from, to]);
  for (const [t] of n.bend || []) times.add(t);
  if (n.slideIn) times.add(n.start + slideInSpan(n));
  if (n.slide) times.add(n.end - slideOutSpan(n)).add(n.end);
  return [...times]
    .filter((t) => t >= from && t <= to)
    .sort((a, b) => a - b)
    .map((t) => [t, pitchAt(n, t)]);
}

// How hard the string is ringing (0–1): picked notes start strongest, legato
// notes softer; palm mutes die quickly and dead notes almost at once.
export function ringAt(n, t) {
  const age = t - n.start;
  if (age < 0 || t >= n.end) return 0;
  const decay = n.dead ? 0.05 : n.palmMute ? 0.12 : n.harmonic ? 1.6 : 0.9;
  return (n.dead ? 0.7 : n.legato || n.tap ? 0.55 : 1) * Math.exp(-age / decay);
}
export const picked = (n) => !n.legato && !n.tap;

// Players push the thin strings toward the bass side and pull the low E and A
// toward the treble side: +1 means toward the bass strings.
export const bendSide = (string) => (string <= 4 ? 1 : -1);

// The pitch that sounds: natural harmonics ring above the fretted pitch.
const NATURAL = { 3: 31, 4: 28, 5: 24, 7: 19, 9: 28, 12: 12, 16: 28, 19: 19, 24: 24 };
export const naturalHarmonic = (open, fret) => open + (NATURAL[fret] ?? fret);
export const sounding = (n) => n.harmonic?.midi ?? n.midi;

// The previous note on the same string (ids are positions in the chart).
export function previousOnString(notes, n) {
  const at = notes[n.id] === n ? n.id : notes.indexOf(n);
  for (let i = at - 1; i >= 0 && i >= at - 24; i--) if (notes[i].string === n.string) return notes[i];
  return null;
}

// Bends are counted in whole steps, as in printed tab: ¼, ½, full, 1½, 2.
export function stepsText(semis) {
  const steps = Math.round(semis * 2) / 4;
  if (steps === 1) return 'full';
  const whole = Math.floor(steps),
    part = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[steps - whole] || '';
  return (whole || '') + part || '0';
}
function bendText(n) {
  const peak = maxBend(n),
    pre = n.bend[0][1] > 0.25,
    release = n.bend.at(-1)[1] < peak - 0.25;
  const amount = stepsText(peak) === 'full' ? 'a full step' : stepsText(peak) + ' step';
  if (pre) return release ? 'Pre-bend ' + amount + ', then release' : 'Pre-bend ' + amount;
  return 'Bend ' + amount + (release ? ' and release' : '');
}
const HARMONIC_TEXT = {
  artificial: 'Artificial harmonic',
  pinch: 'Pinch harmonic',
  tap: 'Tapped harmonic',
  semi: 'Semi-harmonic',
  feedback: 'Feedback'
};

// Plain-language steps for the hand guide.
export function describe(n) {
  if (!n) return [];
  const parts = [];
  if (n.dead) parts.push('Dead note: rest the finger on the string and pick');
  if (n.tap) parts.push('Tap the fret with the picking hand');
  else if (n.legato === 'hammer') parts.push('Hammer-on: fret it without picking');
  else if (n.legato === 'pull') parts.push('Pull-off: flick the finger off the string');
  else if (n.legato === 'slide') parts.push('Keep pressing as you arrive');
  if (n.slideIn) parts.push('Slide in from ' + n.slideIn);
  if (n.bend) parts.push(bendText(n));
  if (n.slide?.semis) parts.push('Slide ' + (n.slide.semis > 0 ? 'up' : 'down') + ' to fret ' + (n.fret + n.slide.semis));
  else if (n.slide) parts.push('Slide off ' + n.slide.type);
  if (n.vibrato) parts.push(n.vibrato > 1 ? 'Wide vibrato' : 'Vibrato');
  if (n.palmMute) parts.push('Palm mute: rest the picking hand on the strings by the bridge');
  if (n.harmonic)
    parts.push(
      n.harmonic.type === 'natural'
        ? 'Natural harmonic: touch the string right above fret ' + n.fret + ', don’t press'
        : HARMONIC_TEXT[n.harmonic.type] || 'Harmonic'
    );
  return parts;
}

// A short tab-style mark for lists: b, /, h, p, ~, PM, ◇, ×, T.
export function mark(n) {
  if (n.dead) return '×';
  const marks = [];
  if (n.tap) marks.push('T');
  else if (n.legato === 'hammer') marks.push('h');
  else if (n.legato === 'pull') marks.push('p');
  if (n.slideIn) marks.push(n.slideIn === 'above' ? '\\' : '/');
  if (n.bend) marks.push('b');
  if (n.slide) marks.push(slideReach(n) >= 0 ? '/' : '\\');
  if (n.vibrato) marks.push('~');
  if (n.palmMute) marks.push('PM');
  if (n.harmonic) marks.push('◇');
  return marks.join(' ');
}
