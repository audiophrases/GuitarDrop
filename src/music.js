import { naturalHarmonic, techniques } from './techniques.js';

export const STANDARD = [64, 59, 55, 50, 45, 40]; // String 1 (high E) first.
export const FINGERS = ['Open', 'Index', 'Middle', 'Ring', 'Pinky'];
export const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
export const noteName = (midi) =>
  ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'][midi % 12] + (Math.floor(midi / 12) - 1);
export const frequency = (midi) => 440 * 2 ** ((midi - 69) / 12);
export function formatTime(seconds) {
  // Songhaven's player clock, in chart seconds.
  const s = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

export function stringChoices(midi, tuning) {
  return tuning
    .map((open, i) => ({ string: i + 1, fret: midi - open }))
    .filter((n) => n.fret >= 0 && n.fret <= 24);
}

// Reserve written strings and sustained notes first. For a pitch-only chord,
// backtrack if a comfortable choice would leave a later note without a string.
function placeChord(group, tuning, held, position) {
  const cost = (p) => (p.fret === 0 ? 0.6 : Math.abs(p.fret - (position + 1))) + p.fret * 0.05;
  const used = new Set(held);
  const pending = [];
  for (const note of group) {
    if (note.string !== undefined) {
      if (
        !Number.isInteger(note.string) ||
        !tuning[note.string - 1] ||
        !Number.isInteger(note.fret) ||
        note.fret < 0 ||
        note.fret > 24
      )
        throw Error('This arrangement uses frets or strings outside the supported six-string neck.');
      used.add(note.string);
    } else {
      pending.push({ note, choices: stringChoices(note.midi, tuning).sort((a, b) => cost(a) - cost(b)) });
    }
  }
  pending.sort((a, b) => a.choices.length - b.choices.length);
  function place(i) {
    if (i === pending.length) return true;
    for (const choice of pending[i].choices) {
      if (used.has(choice.string)) continue;
      used.add(choice.string);
      if (place(i + 1)) {
        Object.assign(pending[i].note, choice);
        return true;
      }
      used.delete(choice.string);
    }
    return false;
  }
  if (!place(0))
    throw Error('This passage needs pitches or simultaneous strings outside the six-string guitar range.');
}

export function arrange(raw, tuning = STANDARD, initialPosition = 1) {
  const ordered = raw.map((n) => ({ ...n })).sort((a, b) => a.start - b.start);
  let position = initialPosition;
  const busyUntil = Array(7).fill(-1);
  const arranged = [];
  for (let i = 0; i < ordered.length; ) {
    const first = i++;
    while (i < ordered.length && ordered[i].start === ordered[first].start) i++;
    const group = ordered.slice(first, i);
    const held = tuning.map((_, s) => s + 1).filter((s) => busyUntil[s] > group[0].start + 0.000001);
    placeChord(group, tuning, held, position);
    const frets = group.map((n) => n.fret).filter(Boolean);
    const marked = group.find((n) => n.fret && n.finger > 0);
    if (marked) position = Math.max(1, marked.fret - marked.finger + 1);
    else if (frets.length) {
      const lowest = Math.min(...frets);
      position = clamp(position, Math.min(lowest, Math.max(1, Math.max(...frets) - 3)), lowest);
    }
    for (const n of group) {
      busyUntil[n.string] = n.end;
      const finger = n.fret ? n.finger || clamp(n.fret - position + 1, 1, 4) : 0;
      const kept = techniques(n);
      if (kept.harmonic && kept.harmonic.midi === undefined)
        kept.harmonic = { ...kept.harmonic, midi: naturalHarmonic(tuning[n.string - 1], n.fret) };
      arranged.push({
        ...kept,
        id: arranged.length,
        start: n.start,
        end: n.end,
        string: n.string,
        fret: n.fret,
        finger,
        position,
        midi: tuning[n.string - 1] + n.fret
      });
    }
  }
  return arranged;
}

export function chart({ notes, tuning = STANDARD, position = 1, duration = 0, ...info }) {
  if (!notes.length) throw Error('This part has no playable pitched notes.');
  if (
    notes.some((n) => !Number.isFinite(n.start) || !Number.isFinite(n.end) || n.start < 0 || n.end <= n.start)
  )
    throw Error('The chart contains invalid note times.');
  const arranged = arrange(notes, tuning, position);
  const end = arranged.reduce((max, n) => Math.max(max, n.end), duration);
  return { ...info, tuning, duration: end, notes: arranged };
}

// Upper bound on an ordered timeline. Equal onsets (chords) are consumed together.
export function after(items, time, key = (n) => n.start) {
  let lo = 0,
    hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (key(items[mid]) <= time + 0.000001) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function makeIndex(notes) {
  let max = 0;
  const ends = notes.map((n) => (max = Math.max(max, n.end)));
  const onsets = [...new Set(notes.map((n) => n.start))];
  return { notes, ends, onsets };
}
// Fretting-hand fingers in use: those pressing the sounding notes, and the
// ones the next notes need while the hand stays in this position. Open
// strings and picking-hand taps use no fretting finger.
export function handFingers(active, upcoming) {
  const fretted = (n) => n.fret > 0 && n.finger >= 1 && n.finger <= 4 && !n.tap;
  const fingers = (notes) => [...new Set(notes.filter(fretted).map((n) => n.finger))].sort((a, b) => a - b);
  const pressing = fingers(active);
  const position = (active.find(fretted) || active[0] || upcoming.find(fretted))?.position;
  const shift = upcoming.findIndex((n) => n.fret > 0 && n.position !== position);
  const next = fingers(shift < 0 ? upcoming : upcoming.slice(0, shift)).filter((f) => !pressing.includes(f));
  return { pressing, next };
}
// The look-ahead choices on the fretboard, remembered between sessions.
export const AHEAD_CHOICES = [0, 1, 2, 3, 4, 6];
export function atTime(index, time, ahead = 3) {
  const { notes, ends } = index;
  const next = after(notes, time);
  const first = after(ends, time, (n) => n);
  const active = notes.slice(first, next).filter((n) => n.end > time + 0.000001);
  return { active, upcoming: notes.slice(next, next + ahead), next };
}
// Look-ahead fade. Upcoming notes are numbered by onset (chord notes share a
// step); the next onset is nearly solid and each later one fades, down to FAR
// at the furthest step the setting can show, so a note brightens as it nears.
const NEAR = 0.95,
  FAR = 0.2;
export function aheadSteps(upcoming) {
  const steps = new Map();
  let step = -1,
    last = -Infinity;
  for (const n of upcoming) {
    if (n.start - last > 0.000001) step++;
    last = n.start;
    steps.set(n.id, step);
  }
  return steps;
}
export const aheadOpacity = (step, ahead) =>
  ahead > 1 ? NEAR - (NEAR - FAR) * Math.min(1, step / (ahead - 1)) : NEAR;
