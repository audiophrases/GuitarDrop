import { importer, midi, Settings } from '@coderline/alphatab/core';
import { after, chart, STANDARD } from './music.js';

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
        (track.name || 'Part ' + (track.index + 1)) +
        (track.staves.length > 1 ? ' · staff ' + (staff.index + 1) : '');
      parts.push({
        name,
        build() {
          const tuning = staff.tuning.length ? staff.tuning.map((n) => n + staff.capo) : STANDARD;
          const notes = [];
          const tied = new Map();
          for (const occurrence of bars) {
            const bar = staff.bars[occurrence.masterBar.index];
            for (const voice of bar?.voices || []) {
              for (const beat of voice.beats) {
                const tick = Math.max(0, occurrence.start + beat.playbackStart);
                const start = seconds(tick),
                  end = seconds(tick + beat.playbackDuration);
                if (end <= start) continue;
                for (const note of beat.notes) {
                  if (note.isDead || note.isPercussion) continue;
                  const origin = note.isTieDestination && tied.get(note.tieOrigin?.id);
                  if (origin && Math.abs(origin.end - start) < 0.002) {
                    origin.end = end;
                    tied.set(note.id, origin);
                    continue;
                  }
                  const entry = {
                    start,
                    end,
                    midi: note.realValue,
                    finger: note.leftHandFinger > 0 ? note.leftHandFinger : undefined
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
  return { title, artist: score.artist, parts };
}
