import test from 'node:test';
import assert from 'node:assert/strict';
import { exporter, importer } from '@coderline/alphatab/core';
import { readImport } from '../src/imports.js';
import {
  editRecordings, hiddenStudies, hideStudy, LIBRARY_FILTERS, markRemoved, noteOpened, openedTimes, recordingRole,
  removedSongs, replaceChart, restoreStudies, selectRange, sortTracks, unmarkRemoved
} from '../src/library.js';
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
  const store = fakeStorage();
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

const fakeStorage = () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };
  return store;
};

test('library filters sort songs by tab, mixes, recordings and origin', () => {
  const a = new File(['a'], 'a.mp3');
  const songs = {
    full: { kind: 'Lead Guitar', recordings: { noGuitar: a, audio: a, guitar: a } },
    mix: { kind: 'ASCII tab', recordings: { noGuitar: a } },
    melody: { kind: 'Vocal melody', recordings: { audio: a } },
    old: { kind: 'Guitar', backing: a },
    study: { kind: 'Fingerstyle study' }
  };
  const keep = (key) => {
    const filter = LIBRARY_FILTERS.find((f) => f.key === key);
    return Object.keys(songs).filter((name) => filter.test(songs[name], name === 'study'));
  };
  assert.deepEqual(keep('all'), ['full', 'mix', 'melody', 'old', 'study']);
  assert.deepEqual(keep('tab'), ['full', 'mix', 'old', 'study']);
  assert.deepEqual(keep('melody'), ['melody']);
  assert.deepEqual(keep('complete'), ['full']);
  assert.deepEqual(keep('noMix'), ['melody', 'old', 'study']);
  assert.deepEqual(keep('silent'), ['study'], 'an older song with an attached backing has a recording');
  assert.deepEqual(keep('imported'), ['full', 'mix', 'melody', 'old']);
  assert.deepEqual(keep('builtIn'), ['study']);
});

test('library sort orders run both ways, ties and missing values go by title', () => {
  const list = [
    { id: 'b', title: 'beta', artist: 'Zed', bpm: 120, duration: 200, added: 2 },
    { id: 'a', title: 'Alpha', artist: 'Zed', bpm: 90, duration: 300 },
    { id: 'c', title: 'Song 10', artist: 'Amy', bpm: 120, duration: 100, added: 5 },
    { id: 'd', title: 'Song 9', artist: 'amy', bpm: 60, duration: 250, added: 1 }
  ];
  const ids = (...args) => sortTracks(list, ...args).map((t) => t.id).join('');
  assert.equal(ids('title'), 'abdc', 'case-insensitive, and Song 9 before Song 10');
  assert.equal(ids('title', true), 'cdba');
  assert.equal(ids('artist'), 'dcab', 'same artist falls back to title');
  assert.equal(ids('tempo'), 'dabc');
  assert.equal(ids('tempo', true), 'bcad', 'reversing keeps ties in title order');
  assert.equal(ids('length', true), 'adbc');
  assert.equal(ids('added'), 'cbda', 'newest first; songs without a date last');
  assert.equal(ids('opened', false, { d: 30, b: 10 }), 'dbac');
  assert.equal(ids('opened', true, { d: 30, b: 10 }), 'acbd');
  assert.equal(list[0].id, 'b', 'the list itself is left alone');
});

test('shift-click selects from the last clicked song, or clears the range when the clicked song was picked', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const pick = (set, anchor, target) => [...selectRange(new Set(set), ids, anchor, target)].sort().join('');
  assert.equal(pick(['b'], 'b', 'e'), 'bcde');
  assert.equal(pick(['e'], 'e', 'b'), 'bcde', 'upward works too');
  assert.equal(pick(['a', 'f'], 'b', 'd'), 'abcdf', 'other picks stay');
  assert.equal(pick(['a', 'b', 'c', 'd', 'e'], 'b', 'd'), 'ae', 'a picked song clears the range');
  assert.equal(pick(['a'], 'gone', 'c'), 'ac', 'an anchor no longer shown picks only the clicked song');
});

test('the Last opened order is remembered in this browser', () => {
  fakeStorage();
  try {
    assert.deepEqual(openedTimes(), {});
    noteOpened('a', 5);
    assert.deepEqual(noteOpened('b', 9), { a: 5, b: 9 });
    assert.deepEqual(openedTimes(), { a: 5, b: 9 });
    localStorage.setItem('guitardrop-opened', 'not json');
    assert.deepEqual(openedTimes(), {});
  } finally {
    delete globalThis.localStorage;
  }
});
