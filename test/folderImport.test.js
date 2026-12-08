import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { exporter, importer } from '@coderline/alphatab/core';
import { localLibrary } from '../server/songhaven.js';
import { FolderImporter } from '../src/folderImport.js';
import { readImport } from '../src/imports.js';
import { readLyrics } from '../src/lyrics.js';
import { showsRow, songsFromSelection } from '../src/songFiles.js';

const karaoke = '#TITLE:Song (Live)\n#ARTIST:Band\n#BPM:120\n#GAP:500\n#MP3:take.mp3\n: 0 4 2 Hello\nE';
function guitarPro() {
  const score = importer.ScoreLoader.loadAlphaTex('5.1 3.2 | 4.3 0.6');
  score.title = 'Song (Live)';
  score.artist = 'Band';
  return new exporter.Gp7Exporter().export(score);
}
async function serveLibrary(t, root, tabs, pick) {
  let handler;
  localLibrary({ middlewares: { use(prefix, fn) { handler = fn; } } }, root, tabs, {
    preferenceFile: path.join(root, 'settings', 'songs-folder.txt'), pick
  });
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return (route, headers = { 'X-GuitarDrop': 'library' }, method = 'GET') =>
    fetch('http://127.0.0.1:' + server.address().port + route, { headers, method });
}
async function fixture(t, pick) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'guitardrop-watch-'));
  const tabs = path.join(root, 'browser-downloads');
  const audio = path.join(root, 'downloads');
  await Promise.all([tabs, audio, path.join(root, 'data')].map(p => mkdir(p)));
  t.after(() => rm(root, { force: true, recursive: true }));
  const get = await serveLibrary(t, root, tabs, pick);
  const catalog = async () => (await get('/watch')).json();
  const reads = [];
  const load = async asset => {
    reads.push(asset.name);
    const res = await get('/watch/' + asset.id);
    assert.equal(res.status, 200);
    return new File([await res.blob()], asset.name);
  };
  const scanner = new FolderImporter({ load });
  const tracks = new Map(), choices = new Map();
  const scan = async () => scanner.scan(await catalog(), tracks, choices, async (id, apply) => {
    const saved = apply(tracks.get(id));
    tracks.set(id, saved);
    return saved;
  });
  const library = jobs => writeFile(path.join(root, 'data/library.json'), JSON.stringify({ jobs, charts: [{ id: 'lyrics', title: 'Song (Live)', artist: 'Band', text: karaoke }] }));
  return { root, tabs, audio, get, catalog, scan, tracks, reads, choices, library };
}
const job = { id: 'live', title: 'Song (Live)', artist: 'Band', filename: 'Band - Song (Live)-live.m4a',
  status: 'completed', authorized: true };

test('tab first, SongHaven audio and lyrics later, then both guitar mixes update one edited entry', async t => {
  const f = await fixture(t);
  await f.library([{ ...job, id: 'studio', title: 'Song', filename: 'studio.m4a' }]);
  await writeFile(path.join(f.tabs, 'download.gp'), guitarPro());
  assert.equal((await f.scan()).changed.length, 0);
  const first = (await f.scan()).changed[0];
  assert.equal(first.title, 'Song (Live)');
  assert.equal(first.backing, null);
  first.notes[0].finger = 4;
  first.offset = 0.27;
  await f.library([job]);
  await writeFile(path.join(f.audio, job.filename), 'original');
  assert.equal((await f.scan()).changed.length, 0);
  const paired = (await f.scan()).changed[0];
  assert.equal(await paired.backing.text(), 'original');
  assert.equal(paired.lyrics.lines[0].start, 0.5);
  assert.equal(paired.lyrics.lines[0].text, 'Hello');
  await rm(path.join(f.tabs, 'download.gp'));
  for (const role of ['No Guitar', 'Guitar'])
    await writeFile(path.join(f.audio, 'Band - Song (Live)-live (' + role + ').mp3'), role);
  await f.scan();
  const mixed = (await f.scan()).changed[0];
  assert.equal(mixed.id, first.id);
  assert.equal(mixed.notes[0].finger, 4);
  assert.equal(mixed.offset, 0.27);
  assert.deepEqual(Object.keys(mixed.recordings).sort(), ['audio', 'guitar', 'noGuitar']);
  assert.equal(await mixed.backing.text(), 'original');
  assert.equal(f.tracks.size, 1);
  const count = f.reads.length;
  assert.equal((await f.scan()).changed.length, 0);
  assert.equal(f.reads.length, count);
  mixed.mix = 'guitar';
  await writeFile(path.join(f.audio, 'Band - Song (Live)-live (No Guitar).mp3'), 'new backing');
  await f.scan();
  assert.equal(await (await f.scan()).changed[0].backing.text(), 'Guitar');
});

test('audio first, ambiguous versions are selectable, remembered, and restricted to active jobs', async t => {
  const f = await fixture(t);
  const other = { ...job, id: 'other', filename: 'other.mp3', chartOptOut: true };
  await f.library([job, other, { ...job, id: 'archive', archived: true }]);
  await writeFile(path.join(f.audio, other.filename), 'chosen recording');
  assert.equal((await f.get('/watch', {})).status, 403);
  assert.equal((await f.get('/watch/song/archive')).status, 404);
  await f.scan();
  await writeFile(path.join(f.tabs, 'take.gp'), guitarPro());
  await f.scan();
  const pending = (await f.scan()).pending[0];
  assert.deepEqual(pending.songs.map(s => s.id), ['live', 'other']);
  assert.equal(f.tracks.size, 0);
  f.choices.set(pending.id, { jobId: 'other' });
  const selected = (await f.scan()).changed[0];
  assert.equal(await selected.backing.text(), 'chosen recording');
  assert.equal(selected.lyrics, undefined);
  assert.equal((await f.scan()).pending.length, 0);
  const asset = (await (await f.get('/watch/song/other')).json()).files.audio;
  await writeFile(path.join(f.audio, other.filename), 'replacement');
  assert.equal((await f.get('/watch/' + asset.id)).status, 409);
  await f.library([{ ...other, archived: true }]);
  assert.equal((await f.get('/watch/' + asset.id)).status, 404);
});

test('local companion grouping follows references and keeps unrelated subfolders separate', async t => {
  const f = await fixture(t);
  const sub = path.join(f.tabs, 'Set');
  await mkdir(sub);
  for (const [name, data] of Object.entries({ 'Study.gp': guitarPro(), 'Study.txt': karaoke,
    'take.mp3': 'referenced', 'Study (Guitar).wav': 'guitar', 'Study (No Guitar).wav': 'backing',
    'Study (Karaoke).mp3': 'karaoke', 'Study (Vocals).mp3': 'vocals', 'Study.gp.crdownload': 'partial' }))
    await writeFile(path.join(sub, name), data);
  await writeFile(path.join(f.tabs, 'take.mp3'), 'different folder');
  await f.scan();
  const song = (await f.scan()).changed[0];
  assert.equal(await song.recordings.audio.text(), 'referenced');
  assert.equal(await song.backing.text(), 'referenced');
  assert.equal(song.lyrics.text, karaoke);
  assert.equal(Object.keys(song.recordings).length, 5);
});

test('manual tab bundle retains all recordings and timed lyric formats', async () => {
  const result = await readImport([new File([guitarPro()], 'Study.gp'), new File([karaoke], 'Study.txt'),
    ...['take.mp3', 'Study (No Guitar).mp3', 'Study (Guitar).mp3'].map(n => new File([n], n))]);
  assert.equal(result.recordings.audio.name, 'take.mp3');
  assert.equal(result.recordings.guitar.name, 'Study (Guitar).mp3');
  assert.equal(result.lyrics.lines[0].start, 0.5);
  for (const [name, text] of [['a.lrc', '[00:01.00]Hello'], ['a.srt', '1\n00:00:01,000 --> 00:00:02,000\nHello'],
    ['a.vtt', 'WEBVTT\n\n00:01.000 --> 00:02.000\nHello']]) {
    const { lines } = await readLyrics(new File([text], name));
    assert.equal(lines[0].start, 1);
    assert.equal(lines[0].text, 'Hello');
  }
});

test('a songs folder works independently of the SongHaven database and imports standalone melodies', async t => {
  const f = await fixture(t);
  await writeFile(path.join(f.tabs, 'Band - Song.txt'), karaoke);
  await writeFile(path.join(f.tabs, 'take.mp3'), 'referenced');
  await writeFile(path.join(f.tabs, 'Notes.txt'), 'Set list for rehearsal');
  const { tabs, warnings } = await (await f.get('/watch/folder')).json();
  assert.deepEqual(warnings, []);
  assert.equal(tabs.length, 1);
  assert.equal(tabs[0].kind, 'Vocal melody');
  assert.equal(tabs[0].files.audio.name, 'take.mp3');
  assert.equal(await (await f.get('/watch/folder/' + tabs[0].files.audio.id)).text(), 'referenced');
  await f.scan();
  const imported = (await f.scan()).changed[0];
  assert.equal(await imported.backing.text(), 'referenced');
  assert.equal(imported.lyrics.lines[0].text, 'Hello');
});

test('changing the songs folder persists for the picker and watcher across launcher sessions', async t => {
  let selected;
  const starts = [];
  const pick = async current => { starts.push(current); return selected; };
  const f = await fixture(t, pick);
  const choose = '/watch/folder/choose';
  const browse = '/watch/folder';
  assert.equal((await (await f.get(browse)).json()).folder, f.tabs);
  assert.equal((await f.get(choose)).status, 403);
  assert.equal((await f.get(choose, {}, 'POST')).status, 403);
  assert.deepEqual(starts, []);

  selected = f.audio;
  const names = ['Song.gp', 'Song.m4a', 'Song (Guitar).mp3', 'Song (No Guitar).mp3'];
  await Promise.all(names.map(name => writeFile(path.join(selected, name), name)));
  const changed = await (await f.get(choose, undefined, 'POST')).json();
  assert.equal(changed.folder, selected);
  assert.equal(changed.tabs.length, 1);
  assert.deepEqual(Object.keys(changed.tabs[0].files).sort(), ['audio', 'guitar', 'noGuitar']);
  assert.equal((await f.catalog()).folder, selected);

  const reopened = await serveLibrary(t, f.root, f.tabs, pick);
  assert.equal((await (await reopened(browse)).json()).folder, f.audio);
  selected = null;
  assert.deepEqual(await (await reopened(choose, undefined, 'POST')).json(), { cancelled: true });
  selected = path.join(f.root, 'missing');
  assert.equal((await reopened(choose, undefined, 'POST')).status, 500);
  assert.equal((await (await reopened(browse)).json()).folder, f.audio);
  assert.deepEqual(starts, [f.tabs, f.audio, f.audio]);
});

test('the browser folder picker pairs the score, original and guitar mixes within each subfolder', async () => {
  const files = [];
  const add = (dir, name, contents = name) => {
    const file = new File([contents], name);
    Object.defineProperty(file, 'webkitRelativePath', { value: 'Songs/' + dir + '/' + name });
    files.push(file);
  };
  const title = 'Paco de Lucía - Entre Dos Aguas';
  for (const ext of ['.gp', '.m4a', ' (Guitar).mp3', ' (No Guitar).mp3']) add('Originals', title + ext);
  add('Live', title + '.gp');
  add('Live', title + '.txt', karaoke);
  add('Live', 'take.mp3');
  add('Live', 'Unrelated.mp3');
  const [studio, live] = await songsFromSelection(files);
  assert.notEqual(studio.id, live.id);
  assert.equal(studio.directory, 'Originals');
  assert.deepEqual(Object.keys(studio.files).sort(), ['audio', 'guitar', 'noGuitar']);
  assert.equal(studio.files.audio.name, title + '.m4a');
  assert.equal(live.directory, 'Live');
  assert.deepEqual(Object.keys(live.files).sort(), ['audio', 'lyrics']);
  assert.equal(live.files.audio.name, 'take.mp3');
});

test('multi-part scores start on their main part, keep a switched part by name, and ask when it disappears', async () => {
  const tracks = new Map(), choices = new Map();
  let names = ['Lead', 'Rhythm', 'Solo'];
  const scanner = new FolderImporter({
    load: async () => new File(['tab'], 'Band - Song.gp'),
    read: async () => ({ artist: 'Band', title: 'Song', main: 2, parts: names.map(name => ({
      name, build: () => ({ notes: [], kind: name })
    })) })
  });
  const score = { name: 'Band - Song.gp', size: 3, id: 'one' };
  const catalog = { tabs: [{ id: 'tab', score, files: {} }], songs: [] };
  const scan = () => scanner.scan(catalog, tracks, choices, (id, apply) => {
    const saved = apply(tracks.get(id));
    tracks.set(id, saved);
    return saved;
  });
  await scan();
  const first = (await scan()).changed[0];
  assert.equal(first.kind, 'Solo');
  assert.deepEqual([first.part, first.parts, first.folder.partName], [2, names, 'Solo']);
  // The player switched to Rhythm. A revised score keeps it at its new place.
  tracks.set('folder-tab', { ...first, kind: 'Rhythm', part: 1, folder: { ...first.folder, part: 1, partName: 'Rhythm' } });
  names = ['Rhythm', 'Lead', 'Solo'];
  score.id = 'two';
  await scan();
  const revised = (await scan()).changed[0];
  assert.deepEqual([revised.kind, revised.part, revised.folder.partName], ['Rhythm', 0, 'Rhythm']);
  names = ['Lead', 'Solo'];
  score.id = 'three';
  await scan();
  assert.deepEqual((await scan()).pending[0].parts, names);
  choices.set('tab', { scoreId: 'three', part: 0 });
  assert.equal((await scan()).changed[0].kind, 'Lead');
  assert.equal(tracks.size, 1);
});

test('song filters: guitar tabs, and complete songs with No Guitar, Original and Guitar Only', () => {
  const row = (kind, ...roles) => ({ kind, files: Object.fromEntries(roles.map(role => [role, {}])) });
  const complete = row('Guitar tab', 'noGuitar', 'audio', 'guitar', 'karaoke');
  const partial = row('Guitar tab', 'noGuitar', 'audio');
  const melody = row('Vocal melody', 'noGuitar', 'audio', 'guitar');
  const shown = filter => [complete, partial, melody].filter(r => showsRow(r, filter));
  assert.deepEqual(shown('all'), [complete, partial, melody]);
  assert.deepEqual(shown('tab'), [complete, partial]);
  assert.deepEqual(shown('complete'), [complete]);
});
