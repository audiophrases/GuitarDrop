import test from 'node:test';
import assert from 'node:assert/strict';
import { aheadOpacity, aheadSteps, arrange, atTime, handFingers, makeIndex } from '../src/music.js';
import { parseAscii, partFields, readImport, switchPart, ultraStar } from '../src/imports.js';
import { yin } from '../src/yin.js';
import { guideOn, Player } from '../src/player.js';
import { automaticMix, selectedBacking } from '../src/stems.js';
import { studies } from '../src/studies.js';
import { pairedJobs } from '../server/songhaven.js';
import { readScore } from '../src/score.js';
import { importer, exporter } from '@coderline/alphatab/core';

test('ASCII spacing preserves partial-bar rests, chords and two-digit frets', () => {
  const song = parseAscii(
    'e|--10----|----|\nB|--8-----|----|\nG|--------|----|\nD|--------|----|\nA|--------|----|\nE|--------|0---|',
    60
  );
  assert.deepEqual(
    song.notes.map((n) => [n.start, n.end, n.string, n.fret]),
    [
      [1, 4, 1, 10],
      [1, 4, 2, 8],
      [4, 8, 6, 0]
    ]
  );
  assert.throws(() => parseAscii('not a tab'), /six aligned/);
  assert.throws(() => parseAscii('e|30-|\nB|---|\nG|---|\nD|---|\nA|---|\nE|---|'), /frets/);
});
test('Songhaven pair keeps the GAP, relative breaks, pitches and Karaoke Studio instrumental', async () => {
  const text =
    '#TITLE:Sample\n#ARTIST:Tester\n#BPM:120\n#GAP:500\n#RELATIVE:YES\n#MP3:sample.wav\n: 0 4 0 test\n- 0 8\n: 0 4 2 next\nF 4 4 12 talk\nE';
  const file = (n) => new File([''], n, { type: 'audio/wav' });
  const selected = await readImport([
    new File([text], 'sample.txt'),
    file('sample.wav'),
    file('sample (Karaoke).wav'),
    file('sample (Vocals).wav')
  ]);
  assert.equal(selected.recordings.karaoke.name, 'sample (Karaoke).wav');
  assert.equal(selected.backing.name, 'sample.wav');
  const chart = selected.parts[0].build();
  assert.deepEqual(
    chart.notes.map((n) => [n.midi, n.start, n.end]),
    [
      [60, 0.5, 1],
      [62, 1.5, 2]
    ]
  );
});
test('out-of-range melody is shifted as a whole; duet shared part appears in both voices', () => {
  const data = ultraStar('#BPM:60\nP1\n: 0 4 35 hi\nP2\n: 0 4 5 lo\nP3\n: 4 4 14 all\nE', 'Duet');
  assert.equal(data.parts[0].octaves, -1);
  assert.deepEqual(
    data.parts[0].build().notes.map((n) => n.midi),
    [83, 62]
  );
  assert.deepEqual(
    data.parts[1].build().notes.map((n) => n.midi),
    [65, 74]
  );
});
test('a rest clears active notes while a sustained chord tone stays active', () => {
  const raw = [
    { string: 5, fret: 5, start: 0, end: 2 },
    { string: 3, fret: 4, start: 0, end: 0.5 },
    { string: 3, fret: 6, start: 1, end: 1.5 },
    { string: 2, fret: 6, start: 3, end: 4 }
  ];
  const index = makeIndex(arrange(raw));
  assert.deepEqual(
    atTime(index, 0).active.map((n) => n.id),
    [0, 1]
  );
  assert.deepEqual(
    atTime(index, 1).active.map((n) => n.id),
    [0, 2]
  );
  assert.deepEqual(atTime(index, 2).active, []);
  assert.equal(atTime(index, 2, 1).upcoming[0].start, 3);
  assert.equal(atTime(index, 3, 0).upcoming.length, 0);
});
test('look-ahead fades by onset: chord notes match, the next is solid, the furthest is faint', () => {
  const upcoming = [
    { id: 'a', start: 1 },
    { id: 'b', start: 1 }, // same chord
    { id: 'c', start: 1.5 },
    { id: 'd', start: 2 }
  ];
  const steps = aheadSteps(upcoming);
  assert.deepEqual([...steps.values()], [0, 0, 1, 2]);
  const fade = (id, ahead) => aheadOpacity(steps.get(id), ahead);
  assert.equal(fade('a', 4), fade('b', 4));
  assert.ok(fade('a', 4) > 0.9);
  assert.ok(fade('a', 6) > fade('c', 6) && fade('c', 6) > fade('d', 6));
  assert.ok(Math.abs(aheadOpacity(5, 6) - 0.2) < 1e-9, 'the sixth onset is the faintest');
  assert.ok(Math.abs(aheadOpacity(1, 2) - 0.2) < 1e-9, 'two ahead: the second is faint');
  assert.equal(aheadOpacity(0, 1), aheadOpacity(0, 6), 'the next onset looks the same at every setting');
  assert.ok(Math.abs(aheadOpacity(9, 6) - 0.2) < 1e-9, 'never fainter than the floor');
});
test('the synthesized guide is off while a recording is attached unless the track turns it on', () => {
  const recording = new Blob(['audio']);
  assert.equal(guideOn({}), true);
  assert.equal(guideOn({ backing: recording }), false);
  assert.equal(guideOn({ backing: recording, guide: true }), true);
  assert.equal(guideOn({ guide: false }), false);
});
test('Guitar Pro binary conversion retains physical strings, imported tempo and rests', () => {
  const s = importer.ScoreLoader.loadAlphaTex('5.1 3.2 | 4.3 0.6');
  s.masterBars[0].isRepeatStart = true;
  s.masterBars[1].repeatCount = 2;
  const chart = readScore(new exporter.Gp7Exporter().export(s), 'Practice').parts[0].build();
  assert.equal(chart.bpm, 120);
  assert.deepEqual(
    chart.notes.map((n) => [n.string, n.fret, n.start]),
    [
      [1, 5, 0],
      [2, 3, 0.5],
      [3, 4, 2],
      [6, 0, 2.5],
      [1, 5, 4],
      [2, 3, 4.5],
      [3, 4, 6],
      [6, 0, 6.5]
    ]
  );
});
test('MusicXML notation maps to the right concert pitch and honors tempo changes', () => {
  const xml =
    '<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><direction><sound tempo="60"/></direction><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure><measure number="2"><direction><sound tempo="120"/></direction><note><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part></score-partwise>';
  const song = readScore(new TextEncoder().encode(xml), 'MusicXML test').parts[0].build();
  assert.deepEqual(
    song.notes.map((n) => [n.midi, n.start, n.end]),
    [
      [60, 0, 4],
      [64, 4, 6]
    ]
  );
});
test('transport retains its score position across speed changes and loops exactly to A', () => {
  const p = new Player({ ...studies[0], guide: false });
  p.ctx = { currentTime: 3 };
  p.playing = true;
  p.resetClock(1);
  p.ctx.currentTime = 4;
  assert.equal(p.time, 2);
  p.setSpeed(0.5);
  p.ctx.currentTime = 5;
  assert.equal(p.time, 2.5);
  p.loop = { a: 1, b: 2.5 };
  p.tick();
  assert.equal(p.time, 1);
  p.pause();
  p.ctx.currentTime = 10;
  assert.equal(p.time, 1);
});
test('Songhaven pairing preserves explicit choices and opt-outs', () => {
  const c = { id: 'a', title: 'Friday I’m In Love', artist: 'The Cure' };
  const j = {
    id: 'j',
    status: 'completed',
    authorized: true,
    filename: 'f.mp3',
    title: "Friday I'm In Love",
    artist: 'The Cure'
  };
  assert.equal(pairedJobs([c], [j]).get('a'), j);
  assert.equal(pairedJobs([c], [{ ...j, chartOptOut: true }]).size, 0);
  assert.equal(pairedJobs([c], [{ ...j, archived: true }]).size, 0);
  assert.equal(pairedJobs([c], [{ ...j, title: 'Other', chartId: 'a' }]).size, 1);
});
test('a song plays its original by default, then the no-guitar mix, and can audition the isolated stem alone', async () => {
  const file = name => new File([''], name, { type: 'audio/wav' });
  const score = new File(['e|-0-|\nB|---|\nG|---|\nD|---|\nA|---|\nE|---|'], 'Study.tab');
  const guitar = file('Study (Guitar).wav');
  const backing = file('Study (No Guitar).wav');
  const original = file('Study.mp3');
  const stems = [score, guitar, file('Study (Karaoke).mp3'), backing];
  assert.equal((await readImport([...stems, original])).backing, original);
  assert.equal((await readImport(stems)).backing, backing);
  assert.equal((await readImport([score, guitar])).backing, guitar);
  // A chosen recording is kept per song, and "none" plays only the guide.
  const recordings = { audio: original, noGuitar: backing };
  assert.equal(selectedBacking(recordings, 'noGuitar'), backing);
  assert.equal(selectedBacking(recordings, 'none'), null);
  assert.equal(automaticMix({ custom: original }), 'custom');
});

test('swapping recordings mid-song keeps the old one playing until the new one starts', async () => {
  const made = [];
  class FakeAudio extends EventTarget {
    constructor(src) {
      super();
      this.src = src;
      this.paused = true;
      this.currentTime = 0;
      this.duration = 100;
      made.push(this);
    }
    async play() { this.paused = false; }
    pause() { this.paused = true; }
    removeAttribute() { this.src = null; }
    load() {}
  }
  const saved = { Audio: globalThis.Audio, url: URL.createObjectURL, revoke: URL.revokeObjectURL };
  globalThis.Audio = FakeAudio;
  URL.createObjectURL = (file) => 'blob:' + file.name;
  URL.revokeObjectURL = () => {};
  const player = new Player({ ...studies[0], backing: new File([''], 'original.mp3') });
  try {
    player.ctx = { currentTime: 0, state: 'running', resume: async () => {} };
    player.voice = () => {};
    await player.play();
    const [original] = made;
    assert.equal(original.paused, false);
    player.setBacking(new File([''], 'no-guitar.mp3'), 0);
    assert.equal(original.paused, false, 'the original still sounds while the new file loads');
    // The player's next tick starts the new recording.
    await new Promise((resolve) => setTimeout(resolve, 60));
    const next = made[1];
    assert.equal(next.paused, false);
    assert.equal(original.paused, false);
    next.dispatchEvent(new Event('playing'));
    assert.equal(original.paused, true);
    assert.equal(original.src, null);
    // Pausing during a handover stops both.
    player.setBacking(new File([''], 'guitar.mp3'), 0);
    await new Promise((resolve) => setTimeout(resolve, 60));
    player.pause();
    assert.equal(next.paused, true);
    assert.equal(made[2].paused, true);
  } finally {
    player.pause();
    globalThis.Audio = saved.Audio;
    URL.createObjectURL = saved.url;
    URL.revokeObjectURL = saved.revoke;
  }
});
test('the microphone detector resolves low E and rejects silence', () => {
  const samples = Float32Array.from(
    { length: 2048 },
    (_, i) => 0.3 * Math.sin((2 * Math.PI * 82.4069 * i) / 48000)
  );
  assert.ok(Math.abs(yin(samples, 48000).freq - 82.4069) < 0.5);
  assert.equal(yin(new Float32Array(2048), 48000), null);
});

// A Guitar Pro file with vocals, bass and three guitars, as many downloaded tabs have.
const band = String.raw`\title "Song"
\track "Singer - Vocals"
\staff {score}
\instrument 66
:4 c4 d4 e4 f4 |
\track "Rhythm Guitar"
\staff {score tabs}
\instrument 25
:4 0.6 2.5 2.4 1.3 | 0.6 2.5 2.4 1.3 |
\track "Lead Guitar"
\staff {tabs}
\instrument 27
:4 5.1 7.1 r r |
\track "Acoustic Bass"
\staff {tabs}
\instrument 32
\tuning (E4 B3 G3 D3 A2 E2)
:4 0.6 r r r |
\track "Pista 4"
\staff {tabs}
\instrument 24
:4 3.2 r r r |`;

test('scores offer only their guitar parts and start on the one with the most notes', () => {
  const read = readScore(new exporter.Gp7Exporter().export(importer.ScoreLoader.loadAlphaTex(band)), 'Song');
  assert.deepEqual(read.parts.map((p) => p.name), ['Rhythm Guitar', 'Lead Guitar', 'Pista 4']);
  assert.equal(read.main, 0);
  // A melody-only score keeps its pitched part.
  const melody = readScore(new exporter.Gp7Exporter().export(importer.ScoreLoader.loadAlphaTex(String.raw`\track "Voice"
\staff {score}
:4 c4 d4 e4 f4 |`)), 'Melody');
  assert.deepEqual(melody.parts.map((p) => p.name), ['Voice']);
});

test('a saved track switches to another part of its stored score and keeps its recordings', async () => {
  const source = new File([new exporter.Gp7Exporter().export(importer.ScoreLoader.loadAlphaTex(band))], 'Band - Song.gp');
  const read = await readImport([source, new File(['x'], 'Band - Song (No Guitar).mp3')]);
  assert.equal(read.source, source);
  const track = {
    id: 'folder-x', title: 'My title', artist: 'Band', recordings: read.recordings, mix: 'auto', offset: 0.5,
    ...partFields(read, read.main, 90),
    folder: { part: 0, partName: 'Rhythm Guitar' }
  };
  assert.deepEqual([track.kind, track.part, track.parts.length, track.notes.length], ['Rhythm Guitar', 0, 3, 8]);
  const lead = await switchPart(track, 1);
  assert.deepEqual([lead.kind, lead.part, lead.notes.map((n) => n.fret)], ['Lead Guitar', 1, [5, 7]]);
  assert.deepEqual([lead.title, lead.recordings, lead.offset, lead.source], ['My title', track.recordings, 0.5, source]);
  assert.deepEqual(lead.folder, { part: 1, partName: 'Lead Guitar' });
});

test('the hand guide lights every finger down, and the ones the next notes in this position need', () => {
  const n = (fret, finger, position, extra) => ({ fret, finger, position, ...extra });
  // A double stop with an open string, then notes in the same position before a shift.
  const active = [n(16, 3, 14), n(14, 1, 14), n(0, 0, 14)];
  const upcoming = [n(15, 2, 14), n(14, 1, 14), n(17, 4, 14), n(5, 1, 5)];
  assert.deepEqual(handFingers(active, upcoming), { pressing: [1, 3], next: [2, 4] });
  assert.deepEqual(handFingers([n(0, 0, 3)], [n(2, 2, 3), n(7, 1, 7), n(4, 4, 3)]), { pressing: [], next: [2] },
    'the coming fingers stop at the next shift');
  assert.deepEqual(handFingers([], [n(3, 3, 1)]), { pressing: [], next: [3] }, 'during a rest the coming fingers show');
  assert.deepEqual(handFingers([n(12, 2, 10, { tap: true })], []), { pressing: [], next: [] }, 'a tap is the picking hand');
});

test('while a recording plays the tab clock eases to it; a large gap moves the recording instead', async () => {
  class FakeAudio extends EventTarget {
    constructor() {
      super();
      this.paused = true;
      this.seeking = false;
      this.currentTime = 0;
      this.duration = 100;
    }
    async play() { this.paused = false; }
    pause() { this.paused = true; }
    removeAttribute() {}
    load() {}
  }
  const saved = { Audio: globalThis.Audio, url: URL.createObjectURL, revoke: URL.revokeObjectURL };
  globalThis.Audio = FakeAudio;
  URL.createObjectURL = () => 'blob:song';
  URL.revokeObjectURL = () => {};
  const player = new Player({ ...studies[0], backing: new File([''], 'original.mp3'), offset: 0.2 });
  const ctx = { currentTime: 0, state: 'running', resume: async () => {} };
  const gap = () => player.audio.currentTime - (player.time + player.offset);
  try {
    player.ctx = ctx;
    player.voice = () => {};
    await player.play();
    clearInterval(player.timer);
    const el = player.audio;
    assert.equal(el.currentTime, 0.2, 'playback starts the recording at the offset');
    // This time the recording runs 50 ms behind the tab.
    ctx.currentTime = 1;
    el.currentTime = 1.15;
    for (let i = 0; i < 60; i++) await player.syncAudio();
    assert.ok(Math.abs(gap()) < 0.002, 'the tab caught up with the recording: ' + gap());
    assert.equal(el.currentTime, 1.15, 'without moving the recording');
    // A 10 ms nudge is followed the same way.
    player.offset = 0.21;
    for (let i = 0; i < 60; i++) await player.syncAudio();
    assert.ok(Math.abs(gap()) < 0.002);
    assert.equal(el.currentTime, 1.15);
    // After a stall or a seek the recording jumps to the tab.
    el.currentTime = 5;
    await player.syncAudio();
    assert.ok(Math.abs(gap()) < 1e-9);
  } finally {
    player.pause();
    globalThis.Audio = saved.Audio;
    URL.createObjectURL = saved.url;
    URL.revokeObjectURL = saved.revoke;
  }
});
