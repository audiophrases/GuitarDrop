// Adapted from Singing Studio's IndexedDB media store. The chart and its paired
// recording commit together so a failed import cannot leave a partial track.
import { selectedBacking } from './stems.js';
import { alignmentKey } from './autoSync.js';
let connection;
function open() {
  if (!connection)
    connection = new Promise((resolve, reject) => {
      const req = indexedDB.open('guitardrop-library', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('tracks', { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        connection = null;
        reject(req.error);
      };
    });
  return connection;
}
async function transaction(mode, action) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tracks', mode);
    const req = action(tx.objectStore('tracks'));
    tx.oncomplete = () => resolve(req?.result);
    tx.onabort = tx.onerror = () => reject(tx.error || req.error);
  });
}
function playable(track) {
  if (!track?.recordings) return track;
  return { ...track, backing: selectedBacking(track.recordings, track.mix) };
}
function stored(track) {
  if (!track.recordings) return track;
  const { backing, ...record } = track;
  return record;
}
export const savedTracks = async () => (await transaction('readonly', s => s.getAll())).map(playable);
export const saveTrack = track => transaction('readwrite', s => s.put(stored(track)));
// Several songs go in one transaction, so a batch delete is all or nothing.
export const deleteTracks = ids => transaction('readwrite', s => ids.map(id => s.delete(id)).at(-1));
export const deleteTrack = id => deleteTracks([id]);

// Read and merge in one transaction so a late mix and a fingering edit coexist.
export async function updateTrack(id, apply) {
  let updated;
  await transaction('readwrite', store => {
    const request = store.get(id);
    request.onsuccess = () => {
      const before = playable(request.result);
      updated = playable(apply(before));
      // Do not retain a timing map after replacing its source score or audio.
      if (before?.alignment && updated?.alignment && alignmentKey(before, before.alignment.scope) !== alignmentKey(updated, before.alignment.scope)) {
        updated = { ...updated, alignment: null, offset: updated.offset === before.offset ? before.alignment.previousOffset ?? 0 : updated.offset };
      }
      if (updated) store.put(stored(updated));
    };
    return request;
  });
  return updated;
}
