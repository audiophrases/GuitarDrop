// Adapted from Singing Studio's IndexedDB media store. The chart and its paired
// recording commit together so a failed import cannot leave a partial track.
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
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = tx.onerror = () => reject(tx.error || req.error);
  });
}
export const savedTracks = () => transaction('readonly', (s) => s.getAll());
export const saveTrack = (track) => transaction('readwrite', (s) => s.put(track));
