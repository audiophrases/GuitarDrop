// Library maintenance: replace a song's tab, add or remove its recordings,
// and remember deleted folder songs so the folder watcher leaves them out.
// Also the Library's filters, sort orders and range selection.
import { partFields } from './imports.js';
import { describeFile, selectedBacking } from './stems.js';
import { readPref, writePref } from './prefs.js';

// Fields that come from the chart rather than from the library entry.
const CHART = ['kind', 'bpm', 'tempos', 'capo', 'octaves', 'key', 'notes', 'tuning', 'duration', 'part', 'parts', 'source'];

// Swap in a read chart on its main part. The title, artist, recordings, mix,
// offset and lyrics stay. Old chart fields the new chart lacks are cleared,
// so a tab that replaces a vocal melody drops its octave shift.
export function replaceChart(track, parsed, bpm = 90) {
  const { artist, ...fields } = partFields(parsed, parsed.main ?? 0, bpm);
  const next = { ...track };
  for (const key of CHART) next[key] = undefined;
  Object.assign(next, fields);
  next.lyrics = track.lyrics || parsed.lyrics || null;
  // A folder song keeps this tab when the folder's own chart changes later.
  if (track.folder) next.folder = { ...track.folder, keepTab: true };
  return next;
}

export const recordingsOf = (track) => track.recordings || (track.backing ? { custom: track.backing } : {});
// The role a new audio file takes from its name, as the folder picker does.
export function recordingRole(file) {
  const { role } = describeFile(file);
  return role === 'lyrics' ? 'custom' : role;
}
// Remove roles, then add files by role. A chosen mix that is gone falls back to Automatic.
export function editRecordings(track, added = [], dropped = []) {
  const recordings = { ...recordingsOf(track) };
  for (const role of dropped) delete recordings[role];
  for (const { file, role } of added) recordings[role] = file;
  const mix = track.mix || 'auto';
  const kept = mix === 'auto' || mix === 'none' || recordings[mix] ? mix : 'auto';
  return { ...track, recordings, mix: kept, backing: selectedBacking(recordings, kept) };
}

function readSet(key) {
  try {
    return new Set(JSON.parse(localStorage.getItem(key) || '[]'));
  } catch {
    return new Set();
  }
}
function writeSet(key, set) {
  try {
    if (set.size) localStorage.setItem(key, JSON.stringify([...set]));
    else localStorage.removeItem(key);
  } catch {}
}

// Folder songs deleted from the library, by folder tab id.
const REMOVED = 'guitardrop-removed-songs';
export const removedSongs = () => readSet(REMOVED);
export function markRemoved(tabId) {
  const set = removedSongs();
  set.add(tabId);
  writeSet(REMOVED, set);
}
export function unmarkRemoved(tabId) {
  const set = removedSongs();
  if (set.delete(tabId)) writeSet(REMOVED, set);
}

// Built-in songs ship with the app, so deleting one hides it in this browser
// until Restore built-in songs brings them back.
const HIDDEN = 'guitardrop-hidden-studies';
export const hiddenStudies = () => readSet(HIDDEN);
export function hideStudy(id) {
  const set = hiddenStudies();
  set.add(id);
  writeSet(HIDDEN, set);
}
export const restoreStudies = () => writeSet(HIDDEN, new Set());

// Library filters. `builtIn` says whether the song ships with the app.
const has = (track, role) => !!recordingsOf(track)[role];
const isTab = (track) => track.kind !== 'Vocal melody';
const COMPLETE = ['noGuitar', 'audio', 'guitar'];
export const LIBRARY_FILTERS = [
  { key: 'all', label: 'All songs', test: () => true },
  { key: 'tab', label: 'Has guitar tab', test: isTab },
  { key: 'melody', label: 'Vocal melody only', test: (t) => !isTab(t) },
  { key: 'complete', label: 'Complete: tab + 3 mixes', test: (t) => isTab(t) && COMPLETE.every((role) => has(t, role)) },
  { key: 'noMix', label: 'Missing No Guitar mix', test: (t) => !has(t, 'noGuitar') },
  { key: 'silent', label: 'No recordings', test: (t) => !Object.keys(recordingsOf(t)).length },
  { key: 'imported', label: 'Imported', test: (t, builtIn) => !builtIn },
  { key: 'builtIn', label: 'Built-in', test: (t, builtIn) => builtIn }
];

// Sort orders, each with its two directions. Ties go by title.
const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
const text = (key) => (a, b) => collator.compare(a[key] || '', b[key] || '');
const number = (read) => (a, b) => read(a) - read(b);
export const LIBRARY_SORTS = [
  { key: 'opened', label: 'Last opened', ways: ['Newest first', 'Oldest first'] },
  { key: 'added', label: 'Date added', ways: ['Newest first', 'Oldest first'] },
  { key: 'title', label: 'Title', ways: ['A to Z', 'Z to A'] },
  { key: 'artist', label: 'Artist', ways: ['A to Z', 'Z to A'] },
  { key: 'tempo', label: 'Tempo', ways: ['Slowest first', 'Fastest first'] },
  { key: 'length', label: 'Length', ways: ['Shortest first', 'Longest first'] }
];
export function sortTracks(list, by, reversed = false, opened = {}) {
  const compare = {
    opened: number((t) => -(opened[t.id] || 0)),
    added: number((t) => -(t.added || 0)),
    title: text('title'),
    artist: text('artist'),
    tempo: number((t) => t.bpm || 0),
    length: number((t) => t.duration || 0)
  }[by];
  const sign = reversed ? -1 : 1;
  return [...list].sort((a, b) => (compare ? sign * compare(a, b) : 0) || text('title')(a, b));
}

// Shift-click selection: the songs from the anchor to the clicked one all
// take the clicked song's new state, so a range can be selected or cleared.
export function selectRange(selected, ids, anchor, target) {
  const next = new Set(selected);
  const on = !selected.has(target);
  const from = ids.indexOf(anchor),
    to = ids.indexOf(target);
  const span = from < 0 || to < 0 ? [target] : ids.slice(Math.min(from, to), Math.max(from, to) + 1);
  for (const id of span) on ? next.add(id) : next.delete(id);
  return next;
}

// When each song was last opened, for the Last opened order.
const OPENED = 'guitardrop-opened';
export function openedTimes() {
  try {
    const times = JSON.parse(readPref(OPENED, '{}'));
    return times && typeof times === 'object' ? times : {};
  } catch {
    return {};
  }
}
export function noteOpened(id, at = Date.now()) {
  const times = { ...openedTimes(), [id]: at };
  writePref(OPENED, JSON.stringify(times));
  return times;
}
