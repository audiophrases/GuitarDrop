import { importer, midi, Settings } from '@coderline/alphatab/core';
import { after, chart, STANDARD } from './music.js';

// alphaTab's bend points run 0–60 across the note, in quarter tones.
const bendPoints = (note, start, end) =>
  note.bendPoints.map((p) => [start + (p.offset / 60) * (end - start), p.value / 2]);
const HARMONICS = [null, 'natural', 'artificial', 'pinch', 'tap', 'semi', 'feedback'];
// alphaTab's note and beat effects as GuitarDrop techniques (see techniques.js).
// legatoTargets carries "not picked" from a legato slide to the note it reaches.
function techniquesOf(note, beat, start, end, legatoTargets) {
  const t = {};
  if (note.hasBend) t.bend = bendPoints(note, start, end);
  const out = note.slideOutType;
  if ((out === 1 || out === 2) && note.slideTarget) {
    t.slide = { type: out === 1 ? 'shift' : 'legato', semis: note.slideTarget.fret - note.fret };
    if (out === 2) legatoTargets.set(note.slideTarget.id, 'slide');
  } else if (out === 3) t.slide = { type: 'up' };
  else if (out === 4) t.slide = { type: 'down' };
  if (note.slideInType === 1) t.slideIn = 'below';
  else if (note.slideInType === 2) t.slideIn = 'above';
  const from = note.hammerPullOrigin;
  if (from) t.legato = note.realValueWithoutHarmonic >= from.realValueWithoutHarmonic ? 'hammer' : 'pull';
  else if (legatoTargets.has(note.id)) t.legato = legatoTargets.get(note.id);
  const vibrato = note.vibrato || beat.vibrato;
  if (vibrato) t.vibrato = Math.min(2, vibrato);
  if (note.isPalmMute) t.palmMute = true;
  if (note.isDead) t.dead = true;
  if (note.harmonicType) t.harmonic = { type: HARMONICS[note.harmonicType] || 'natural', midi: note.realValue };
  if (beat.tap || note.isLeftHandTapped) t.tap = true;
  return t;
}

// Guitar Pro files often carry vocals, bass or keys on a six-line staff, so a
// part counts as guitar by its name first, then by its instrument and staff.
const BASS = /\bbass|\bbajo\b|\bbaixo\b/i;
const GUITAR = /guit|gtr|gitar|chitarra/i;
const OTHER =
  /\b(vocals?|voices?|vox|voz|sing(?:er|ing)?|choir|lyrics?|drums?|percussion|piano|keys|keyboards?|organ|synth|strings|violins?|viola|cello|sax(?:ophone)?|trumpets?|trombone|horns?|brass|flutes?|clarinet)\b/i;
export function isGuitarPart(name, program, staff) {
  if (BASS.test(name)) return false;
  if (GUITAR.test(name)) return true;
  if (program >= 32 && program <= 39) return false;
  if (OTHER.test(name)) return false;
  return (staff.tuning.length === 6 && staff.showTablature) || (program >= 24 && program <= 31);
}
const noteCount = (staff) =>
  staff.bars.reduce(
    (sum, bar) => sum + bar.voices.reduce((v, voice) => v + voice.beats.reduce((n, beat) => n + beat.notes.length, 0), 0),
    0
  );

export function readScore(bytes, filename) {
  let score;
  try {
    score = importer.ScoreLoader.loadScoreFromBytes(bytes);
  } catch {
    throw Error('Could not read this score. Choose a Guitar Pro or MusicXML file.');
  }
  const generator = new midi.MidiFileGenerator(
    score,
    new Settings(),
    new midi.AlphaSynthMidiFileHandler(new midi.MidiFile())
  );
  generator.generate();
  const bars = generator.tickLookup.masterBars;
  const tempos = [{ tick: 0, tempo: score.tempo || 120, time: 0 }];
  for (const bar of bars) {
    for (const t of bar.tempoChanges) {
      const last = tempos.at(-1);
      tempos.push({
        tick: t.tick,
        tempo: t.tempo,
        time: last.time + ((t.tick - last.tick) * 60) / (last.tempo * 960)
      });
    }
  }
  const seconds = (tick) => {
    const t = tempos[Math.max(0, after(tempos, tick, (item) => item.tick) - 1)];
    return t.time + ((tick - t.tick) * 60) / (t.tempo * 960);
  };
  const title = score.title || filename;
  const parts = [];
  for (const track of score.tracks) {
    for (const staff of track.staves) {
      if (staff.isPercussion || (staff.tuning.length && staff.tuning.length !== 6)) continue;
      const name =
        (track.name.trim() || 'Part ' + (track.index + 1)) +
        (track.staves.length > 1 ? ' · staff ' + (staff.index + 1) : '');
      parts.push({
        name,
        guitar: isGuitarPart(track.name, track.playbackInfo.program, staff),
        notes: noteCount(staff),
        build() {
          const tuning = staff.tuning.length ? staff.tuning.map((n) => n + staff.capo) : STANDARD;
          const notes = [];
          const tied = new Map(),
            legatoTargets = new Map();
          for (const occurrence of bars) {
            const bar = staff.bars[occurrence.masterBar.index];
            for (const voice of bar?.voices || []) {
              for (const beat of voice.beats) {
                const tick = Math.max(0, occurrence.start + beat.playbackStart);
                const start = seconds(tick),
                  end = seconds(tick + beat.playbackDuration);
                if (end <= start) continue;
                for (const note of beat.notes) {
                  if (note.isPercussion) continue;
                  const origin = note.isTieDestination && tied.get(note.tieOrigin?.id);
                  if (origin && Math.abs(origin.end - start) < 0.002) {
                    // A tie holds the note on; its bend (hold or release) and vibrato carry over.
                    origin.end = end;
                    const more = techniquesOf(note, beat, start, end, legatoTargets);
                    if (more.bend) origin.bend = [...(origin.bend || []), ...more.bend];
                    if (more.vibrato) origin.vibrato ||= more.vibrato;
                    if (more.slide) origin.slide = more.slide;
                    tied.set(note.id, origin);
                    continue;
                  }
                  const entry = {
                    start,
                    end,
                    midi: note.harmonicType ? note.realValueWithoutHarmonic : note.realValue,
                    finger: note.leftHandFinger > 0 ? note.leftHandFinger : undefined,
                    ...techniquesOf(note, beat, start, end, legatoTargets)
                  };
                  if (note.isStringed && staff.tuning.length) {
                    entry.string = 7 - note.string; // alphaTab numbers from the lowest string.
                    entry.fret = note.fret;
                  }
                  notes.push(entry);
                  tied.set(note.id, entry);
                }
              }
            }
          }
          return chart({
            title,
            artist: score.artist,
            kind: name,
            bpm: tempos[after(tempos, 0, (t) => t.tick) - 1].tempo,
            tempos: tempos.map((t) => ({ start: t.time, beat: t.tick / 960, bpm: t.tempo })),
            capo: staff.capo,
            notes,
            tuning,
            duration: seconds(bars.at(-1)?.end || 0)
          });
        }
      });
    }
  }
  if (!parts.length) throw Error('This score has no six-string guitar or pitched notation part.');
  // Offer only the guitar parts when there are any. A melody-only score keeps
  // its pitched parts, which get suggested guitar positions.
  const guitars = parts.filter((p) => p.guitar);
  const offered = guitars.length ? guitars : parts;
  // The part with the most notes is usually the one to learn first.
  const main = offered.reduce((best, p, i) => (p.notes > offered[best].notes ? i : best), 0);
  return { title, artist: score.artist, parts: offered, main };
}
