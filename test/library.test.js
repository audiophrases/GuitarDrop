import test from 'node:test';
import assert from 'node:assert/strict';
import { exporter, importer } from '@coderline/alphatab/core';
import { readImport } from '../src/imports.js';
import { editRecordings, hiddenStudies, hideStudy, markRemoved, recordingRole, removedSongs, replaceChart, restoreStudies, unmarkRemoved } from '../src/library.js';
import { FolderImporter } from '../src/folderImport.js';

const gp = (tex, name) => new File([new exporter.Gp7Exporter().export(importer.ScoreLoader.loadAlphaTex(tex))], name);
const twoGuitars = String.raw`\title "Song"
\track "Rhythm Guitar"
\staff {tabs}
:4 0.6 2.5 2.4 1.3 |
\track "Lead Guitar"
\staff {tabs}
:4 5.1 r r r |`;

test('a new tab replaces a vocal melody and keeps the title, recordings, mix, offset and lyrics', async () => {
  const melody = await readImport([new File(['#TITLE:Song\n#ARTIST:Band\n#BPM:60\n#GAP:0\n: 0 4 30 La\nE'], 'Band - Song.txt')]);
  const noGuitar = new File(['x'], 'Band - Song (No Guitar).mp3');
  const track = {
    ...melody.parts[0].build(), id: 't', title: 'My Song', artist: 'Band', art: 'import', recordings: { noGuitar },
    mix: 'noGuitar', offset: 0.4, lyrics: melody.lyrics, folder: { tabId: 'tab', scoreId: 'old' }
  };
  assert.equal(track.kind, 'Vocal melody');
  assert.ok(track.octaves);
  const tab = await readImport([gp(twoGuitars, 'Band - Song.gp')]);
  const next = replaceChart(track, tab);
  assert.deepEqual([next.kind, next.part, next.parts, next.source.name], ['Rhythm Guitar', 0, ['Rhythm Guitar', 'Lead Guitar'], 'Band - Song.gp']);
  assert.deepEqual([next.title, next.artist, next.recordings, next.mix, next.offset, next.lyrics], ['My Song', 'Band', { noGuitar }, 'noGuitar', 0.4, melody.lyrics]);
  assert.equal(next.octaves, undefined);
  assert.ok('octaves' in next, 'cleared fields are written so a saved patch removes them');
  assert.deepEqual(next.notes.map((n) => n.fret), [0, 2, 2, 1]);
  assert.deepEqual(next.folder, { tabId: 'tab', scoreId: 'old', keepTab: true });
});

test('recordings: roles come from file names, removals and additions apply together, a lost mix returns to Automatic', () => {
  assert.deepEqual(
    ['Song (No Guitar).mp3', 'Song (Guitar).mp3', 'Song.m4a', 'Song (Karaoke).mp3', 'Song (Vocals).mp3'].map((name) => recordingRole({ name })),
    ['noGuitar', 'guitar', 'audio', 'karaoke', 'vocals']
  );
  const audio = new File(['a'], 'Song.m4a'), guitar = new File(['g'], 'Song (Guitar).mp3');
  const noGuitar = new File(['n'], 'Mine.mp3');
  const track = { recordings: { audio, guitar }, mix: 'guitar' };
  const edited = editRecordings(track, [{ file: noGuitar, role: 'noGuitar' }], ['guitar']);
  assert.deepEqual(edited.recordings, { audio, noGuitar });
  assert.equal(edited.mix, 'auto');
  assert.equal(edited.backing, audio, 'Automatic plays the original');
  // A kept mix stays, and an older track with only a backing file keeps it as Attached recording.
  assert.equal(editRecordings({ recordings: { audio }, mix: 'audio' }, [{ file: guitar, role: 'guitar' }]).mix, 'audio');
  assert.deepEqual(editRecordings({ backing: audio }, [{ file: guitar, role: 'guitar' }]).recordings, { custom: audio, guitar });
});

test('the folder watcher keeps a hand-added tab when the folder chart changes, and still updates recordings', async () => {
  const tracks = new Map(), choices = new Map();
  let reads = 0;
  const scanner = new FolderImporter({
    load: async (asset) => new File([asset.id], asset.name),
    read: async () => { reads++; return { artist: 'Band', title: 'Song', parts: [{ name: 'Folder Guitar', build: () => ({ notes: [], kind: 'Folder Guitar' }) }] }; }
  });
  const score = { name: 'Band - Song.gp', size: 3, id: 'one' };
  const tab = { id: 'tab', score, files: {} };
  const scan = () => scanner.scan({ tabs: [tab], songs: [] }, tracks, choices, (id, apply) => {
    const saved = apply(tracks.get(id));
    tracks.set(id, saved);
    return saved;
  });
  await scan();
  await scan();
  const first = tracks.get('folder-tab');
  tracks.set('folder-tab', { ...first, kind: 'My Tab', folder: { ...first.folder, keepTab: true } });
  score.id = 'two';
  tab.files = { noGuitar: { id: 'mix', name: 'Band - Song (No Guitar).mp3', size: 3 } };
  await scan();
  await scan();
  const kept = tracks.get('folder-tab');
  assert.equal(reads, 1);
  assert.equal(kept.kind, 'My Tab');
  assert.equal(kept.recordings.noGuitar.name, 'Band - Song (No Guitar).mp3');
  assert.equal(kept.folder.keepTab, true);
});

test('deleted built-in songs stay hidden until restored, apart from deleted folder songs', () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };
  try {
    hideStudy('copper');
    hideStudy('burn');
    hideStudy('burn');
    markRemoved('tab');
    assert.deepEqual([...hiddenStudies()], ['copper', 'burn']);
    assert.deepEqual([...removedSongs()], ['tab']);
    restoreStudies();
    assert.equal(hiddenStudies().size, 0);
    assert.equal(store.has('guitardrop-hidden-studies'), false);
    unmarkRemoved('tab');
    assert.equal(removedSongs().size, 0);
  } finally {
    delete globalThis.localStorage;
  }
});
