import React, { useEffect, useState } from 'react';
import { ChevronRight, Headphones } from 'lucide-react';
import { loadAsset } from './folderImport.js';

async function request(path) {
  const res = await fetch('/api/songhaven/' + path, { headers: { 'X-GuitarDrop': 'library' } });
  if (!res.ok) throw Error((await res.json().catch(() => ({}))).error || 'Songhaven library unavailable.');
  return res;
}
export function SonghavenPicker({ choose, initialJob }) {
  const [selectedJob, setSelectedJob] = useState(initialJob);
  const [rows, setRows] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [withAudio, setWithAudio] = useState(true);
  useEffect(() => {
    let live = true;
    request('')
      .then((r) => r.json())
      .then((data) => {
        if (live) setRows(data);
      })
      .catch(() => {
        if (live)
          setError(
            'Open GuitarDrop with its local launcher, or import a Songhaven Audio + TXT export under Choose files.'
          );
      });
    return () => {
      live = false;
    };
  }, []);
  async function pick(row) {
    setBusy(true);
    setError('');
    try {
      const tab = row.kind === 'tab';
      const prefix = (tab ? 'jobs/' : '') + encodeURIComponent(row.id) + '/';
      const response = await request(prefix + (tab ? 'tab' : 'chart'));
      const score = tab ? await response.blob() : (await response.json()).text;
      const files = [new File([score], row.title + (tab ? row.extension : '.txt'))];
      if (row.paired && withAudio) {
        const job = await (await request('watch/song/' + encodeURIComponent(tab ? row.id : row.jobId))).json();
        if (!Object.keys(job.files).some(key => key !== 'lyrics')) throw Error('Paired audio unavailable. You can import the chart on its own.');
        for (const [role, asset] of Object.entries(job.files)) {
          if (role !== 'lyrics' || tab) files.push(await loadAsset(asset));
        }
      }
      await choose(files, row);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <p className="muted">
        Choose a guitar tab or play a vocal melody on guitar. The headphones mark a paired recording.
      </p>
      <label className="pair-check">
        <input type="checkbox" checked={withAudio} onChange={(e) => setWithAudio(e.target.checked)} />
        Include paired recording and available mixes
      </label>
      {selectedJob && rows && <>
        {!rows.some(r => r.kind === 'tab' && r.id === selectedJob) &&
          <p role="status">This tab is unavailable. Check that the download is active and has a tab attached.</p>}
        <button type="button" onClick={() => setSelectedJob(null)}>Show all Songhaven tracks</button>
      </>}
      {rows?.length === 0 && <p className="muted">Songhaven has no saved charts yet.</p>}
      {!rows && !error && <p className="muted">Reading library…</p>}
      {busy && (
        <p role="status" className="muted">
          Loading track…
        </p>
      )}
      <div className="source-list">
        {rows?.filter(row => !selectedJob || (row.kind === 'tab' && row.id === selectedJob)).map((row) => (
          <button key={row.kind + row.id} disabled={busy} onClick={() => pick(row)}>
            <span>
              <b>{row.title}</b>
              <small>{row.artist} · {row.kind === 'tab' ? 'Guitar tab' : 'Vocal melody'}</small>
            </span>
            {row.paired && <Headphones size={14} />}
            <ChevronRight size={14} />
          </button>
        ))}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
