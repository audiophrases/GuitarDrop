import React, { useEffect, useRef, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import { FolderImporter, folderCatalog } from './folderImport.js';
import { updateTrack } from './storage.js';
import { removedSongs } from './library.js';

const preference = 'guitardrop-watch-downloads';
export function useFolderLibrary(ready, tracks, onTrack) {
  const [enabled, setEnabled] = useState(() => {
    try { return localStorage.getItem(preference) === 'on'; } catch { return false; }
  });
  const [status, setStatus] = useState({ pending: [], errors: [], message: '' });
  const [busy, setBusy] = useState(false);
  const latest = useRef(), scanNow = useRef(), choices = useRef(new Map());
  latest.current = { tracks, onTrack };
  useEffect(() => {
    if (!enabled || !ready) return;
    let active = true, scanning = false;
    const importer = new FolderImporter();
    async function scan() {
      if (!active || scanning) return;
      scanning = true;
      setBusy(true);
      try {
        const catalog = await folderCatalog();
        if (!active) return;
        // Songs deleted from the library stay out until they are imported again.
        const removed = removedSongs();
        catalog.tabs = catalog.tabs.filter(tab => !removed.has(tab.id));
        const byId = new Map(latest.current.tracks.map(t => [t.id, t]));
        const result = await importer.scan(catalog, byId, choices.current, async (id, apply) => {
          const track = await updateTrack(id, apply);
          if (track) latest.current.onTrack(track);
          return track;
        }, () => active);
        if (active) setStatus({ folder: catalog.folder, pending: result.pending, errors: [...catalog.warnings, ...result.errors],
          message: result.changed.length ? `Updated ${result.changed.length} library ${result.changed.length === 1 ? 'entry' : 'entries'}.` :
            `Checking for new charts and mixes every 5 seconds. ${catalog.tabs.length} chart${catalog.tabs.length === 1 ? '' : 's'} found.` });
      } catch (error) {
        if (active) setStatus(s => ({ ...s, errors: [error.message] }));
      } finally {
        scanning = false;
        if (active) setBusy(false);
      }
    }
    scanNow.current = scan;
    scan();
    const timer = setInterval(scan, 5000);
    return () => { active = false; clearInterval(timer); scanNow.current = null; };
  }, [enabled, ready]);
  function toggle() {
    try { localStorage.setItem(preference, enabled ? 'off' : 'on'); } catch {}
    setEnabled(!enabled);
    setBusy(false);
    setStatus({ pending: [], errors: [], message: '' });
  }
  function choose(id, choice) {
    choices.current.set(id, choice);
    scanNow.current?.();
  }
  return { enabled, toggle, busy, status, choose, rescan: () => scanNow.current?.() };
}

function Pairing({ row, choose, busy }) {
  const [part, setPart] = useState('0'), [job, setJob] = useState('');
  return <form className="folder-choice" onSubmit={e => {
    e.preventDefault();
    choose(row.id, { scoreId: row.scoreId, part: row.parts ? Number(part) : undefined, jobId: job || undefined });
  }}>
    <strong>{row.name}</strong>
    {row.parts && <label className="field">Guitar part
      <select value={part} onChange={e => setPart(e.target.value)}>
        {row.parts.map((name, i) => <option key={i} value={i}>{name}</option>)}
      </select></label>}
    {row.songs && <label className="field">SongHaven recording
      <select value={job} onChange={e => setJob(e.target.value)} required={!row.optional || !row.parts}>
        <option value="">{row.optional ? 'Waiting for a matching recording' : 'Choose the recording'}</option>
        {row.songs.map(s => <option key={s.id} value={s.id}>
          {s.artist} – {s.title}{row.songs.filter(other => other.artist === s.artist && other.title === s.title).length > 1 ? ' · ' + s.filename : ''}
        </option>)}
        <option value="tab-only">Keep tab without a SongHaven recording</option>
      </select></label>}
    <button className="light-btn" disabled={busy}>Save choice</button>
  </form>;
}
export function FolderControls({ watcher }) {
  const { enabled, toggle, status, busy, rescan, choose } = watcher;
  return <section className="card folder-controls">
    <div className="card-title"><h2><FolderOpen size={18} /> Automatic folder import</h2>
      <button className="light-btn" onClick={toggle}>{enabled ? 'Pause watching' : 'Watch songs folder'}</button>
    </div>
    {enabled ? <>
      {status.folder && <small>{status.folder}</small>}
      <p role="status">{status.message || 'Checking the folder…'}</p>
      {status.errors.map((error, i) => <p className="error" key={i}>{error}</p>)}
      {status.pending.map(row => <Pairing key={row.id + (row.scoreId || '')} row={row} busy={busy} choose={choose} />)}
      <button className="text-btn" disabled={busy} onClick={rescan}>Scan now</button>
    </> : <p>Add new charts and update their mixes from your songs folder while GuitarDrop is open.</p>}
  </section>;
}
