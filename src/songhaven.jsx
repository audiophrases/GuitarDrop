import React, { useEffect, useState } from 'react';
import { ChevronRight, Headphones } from 'lucide-react';

async function request(path) {
  const res = await fetch('/api/songhaven/' + path, { headers: { 'X-GuitarDrop': 'library' } });
  if (!res.ok) throw Error((await res.json().catch(() => ({}))).error || 'Songhaven library unavailable.');
  return res;
}
export function SonghavenPicker({ choose }) {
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
      const prefix = encodeURIComponent(row.id) + '/';
      const chart = await (await request(prefix + 'chart')).json();
      const files = [new File([chart.text], row.title + '.txt')];
      if (row.paired && withAudio) {
        const res = await request(prefix + 'audio');
        const ext = decodeURIComponent(
          res.headers.get('Content-Disposition')?.split("UTF-8''")[1] || 'recording.mp3'
        )
          .split('.')
          .pop();
        const blob = await res.blob();
        files.push(new File([blob], row.artist + ' - ' + row.title + '.' + ext, { type: blob.type }));
      }
      await choose(files);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <p className="muted">
        Practice a saved vocal melody on guitar. The headphone icon marks charts with a paired recording.
      </p>
      <label className="pair-check">
        <input type="checkbox" checked={withAudio} onChange={(e) => setWithAudio(e.target.checked)} />
        Include paired recording
      </label>
      {rows?.length === 0 && <p className="muted">Songhaven has no saved charts yet.</p>}
      {!rows && !error && <p className="muted">Reading library…</p>}
      {busy && (
        <p role="status" className="muted">
          Loading track…
        </p>
      )}
      <div className="source-list">
        {rows?.map((row) => (
          <button key={row.id} disabled={busy} onClick={() => pick(row)}>
            <span>
              <b>{row.title}</b>
              <small>{row.artist}</small>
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
