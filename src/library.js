// Library maintenance: replace a song's tab, add or remove its recordings,
// and remember deleted folder songs so the folder watcher leaves them out.
import { partFields } from './imports.js';
import { describeFile, selectedBacking } from './stems.js';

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
