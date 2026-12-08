import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, FileMusic, FolderOpen, Search, Upload } from 'lucide-react';
import { chooseSongsFolder, folderCatalog, loadAsset } from './folderImport.js';
import { chartAccept } from './imports.js';
import { songsFromSelection } from './songFiles.js';
import { mixLabels } from './stems.js';

export function SongFolderPicker({ read, busy, audioAccept, tracks, openTrack }) {
  const [home, setHome] = useState(null), [selection, setSelection] = useState(null);
  const [error, setError] = useState(''), [indexing, setIndexing] = useState(false);
  const [query, setQuery] = useState(''), [drag, setDrag] = useState(false);
  const folderInput = useRef(), filesInput = useRef();
  useEffect(() => {
    let active = true;
    folderCatalog(true).then(catalog => {
      if (active) setHome(catalog);
    }).catch(() => {
      if (active) setHome({ tabs: [], warnings: ['Choose a folder or files to import from this browser. The saved songs folder is available with the local launcher.'] });
    });
    return () => { active = false; };
  }, []);

  const catalog = selection || (home && { name: home.folder, rows: home.tabs, warnings: home.warnings });
  const working = busy || indexing;
  async function changeFolder() {
    if (!home.canChooseFolder) return folderInput.current.click();
    setIndexing(true);
    setError('');
    try {
      const next = await chooseSongsFolder();
      if (!next.cancelled) {
        setHome(next);
        setSelection(null);
        setQuery('');
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setIndexing(false);
    }
  }
  async function browse(files, fromFolder) {
    if (working) return;
    if (!files.length) {
      if (fromFolder) { setSelection({ name: 'Selected folder', rows: [], warnings: [] }); setQuery(''); setError(''); }
      return;
    }
    setIndexing(true);
    setError('');
    try {
      const rows = await songsFromSelection(files);
      if (!fromFolder && rows.length <= 1) {
        await read(files);
      } else {
        const name = fromFolder ? files[0].webkitRelativePath.split('/')[0] : 'Selected files';
        setSelection({ name, rows, warnings: [] });
        setQuery('');
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setIndexing(false);
    }
  }
  function pick(row) {
    const alreadySaved = !selection && tracks.find(track => track.id === 'folder-' + row.id);
    if (alreadySaved) return openTrack(alreadySaved);
    const files = [row.score, ...new Set(Object.values(row.files))];
    read(() => selection ? files : Promise.all(files.map(file => loadAsset(file, true))), { row, fromDefault: !selection });
  }
  const rows = (catalog?.rows || [])
    .filter(row => (row.score.name + ' ' + row.directory).toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.score.name.localeCompare(b.score.name));

  return <section className={'song-picker' + (drag ? ' drag' : '')}
    onDragOver={e => { e.preventDefault(); setDrag(true); }}
    onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false); }}
    onDrop={e => { e.preventDefault(); setDrag(false); browse([...e.dataTransfer.files], false); }}>
    <div className="folder-path"><FolderOpen size={19} /><strong>{catalog?.name || 'Songs folder'}</strong></div>
    <div className="picker-actions">
      <button className="light-btn" disabled={working || !home} onClick={changeFolder}><FolderOpen size={15} />{home?.canChooseFolder ? 'Change folder' : 'Browse folder'}</button>
      <button className="light-btn" disabled={working} onClick={() => filesInput.current.click()}><Upload size={15} />Choose files</button>
      {selection && <button className="text-btn" disabled={working} onClick={() => { setSelection(null); setQuery(''); setError(''); }}>Back to songs folder</button>}
    </div>
    <input hidden ref={folderInput} aria-label="Choose a songs folder" type="file" webkitdirectory="" multiple
      onChange={e => { const files = [...e.target.files]; e.target.value = ''; browse(files, true); }} />
    <input hidden ref={filesInput} aria-label="Chart and optional audio files" type="file" multiple
      accept={chartAccept + ',' + audioAccept + ',.lrc,.srt,.vtt'}
      onChange={e => { const files = [...e.target.files]; e.target.value = ''; browse(files, false); }} />
    {catalog?.warnings.map(warning => <p role="status" className="muted" key={warning}>{warning}</p>)}
    {catalog?.rows.length > 0 && <>
      <p className="muted song-picker-help">Pick a song to import its chart and matching recordings together.</p>
      <label className="song-search"><Search size={15} /><input type="search" aria-label="Find a song" placeholder="Find a song…" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <div className="source-list" aria-label="Songs to import">
        {rows.map(row => {
          const saved = !selection && tracks.some(track => track.id === 'folder-' + row.id);
          const name = row.score.name.replace(/\.[^.]+$/, '');
          const mixes = Object.keys(mixLabels).filter(role => row.files[role]).map(role => mixLabels[role]);
          return <button key={row.id} disabled={working} onClick={() => pick(row)}>
            <FileMusic size={17} /><span><b>{name}</b>
              <small>{[row.directory, row.kind, ...mixes, saved && 'In library'].filter(Boolean).join(' · ')}</small>
            </span><ChevronRight size={15} />
          </button>;
        })}
      </div>
    </>}
    {working || !catalog ? <p className="muted" role="status">{busy ? 'Reading song…' : 'Reading folder…'}</p> :
      !rows.length && !catalog.warnings.length && <p className="muted" role="status">{query ? 'No matching songs.' : 'No charts found. Choose a folder with Guitar Pro, MusicXML, ASCII tab or UltraStar files.'}</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </section>;
}
