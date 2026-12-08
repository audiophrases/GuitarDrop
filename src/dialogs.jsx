import React, { useEffect, useRef, useState } from 'react';
import { X, FileMusic, Music2 } from 'lucide-react';
import { readImport } from './imports.js';
import { FINGERS, noteName, stringChoices } from './music.js';
import { SonghavenPicker } from './songhaven.jsx';
import { SongFolderPicker } from './songFolderPicker.jsx';
import { folderIdentity } from './folderImport.js';
import { automaticMix, mixLabels, selectedBacking } from './stems.js';

export function Dialog({ title, children, close }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialog-content">
        <div className="dialog-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={close} aria-label="Close dialog">
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export const audioAccept = 'audio/*,.wav,.mp3,.flac,.ogg,.m4a,.webm,.aac,.opus,.mp4';
export function ImportDialog({ close, save, initialJob, tracks, openTrack }) {
  const [parsed, setParsed] = useState(null),
    [part, setPart] = useState(0),
    [title, setTitle] = useState(''),
    [bpm, setBpm] = useState(90);
  const [mix, setMix] = useState('auto'),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [mode, setMode] = useState(initialJob ? 'songhaven' : 'folder'),
    [paste, setPaste] = useState('');
  async function read(source, { artist, row, fromDefault } = {}) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const files = typeof source === 'function' ? await source() : source;
      const result = await readImport(files);
      const identity = row ? folderIdentity(result, row.score.name) :
        { title: result.title, artist: result.artist || artist };
      setParsed({ ...result, ...identity, sourceRow: fromDefault ? row : null });
      setPart(0);
      setMix('auto');
      setBpm(90);
      setTitle(identity.title);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const track = parsed.parts[part].build(Number(bpm));
      const row = parsed.sourceRow;
      const folder = row && { tabId: row.id, name: row.score.name, scoreId: row.score.id,
        identity: { title: parsed.title, artist: parsed.artist }, part, partName: parsed.parts[part].name,
        jobId: null, stamps: Object.fromEntries(Object.entries(row.files).map(([role, file]) => [role, file.id])) };
      await save({
        ...track,
        id: folder ? 'folder-' + row.id : crypto.randomUUID(),
        title: title.trim() || parsed.title,
        artist: track.artist || parsed.artist || 'Imported track',
        art: 'import',
        recordings: parsed.recordings,
        mix,
        lyrics: parsed.lyrics,
        backing: selectedBacking(parsed.recordings, mix),
        ...(folder && { folder })
      });
      close();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="Import a song"
      close={() => {
        if (!busy) close();
      }}
    >
      {mode === 'folder' && <div hidden={!!parsed}>
        <SongFolderPicker read={read} busy={busy} audioAccept={audioAccept} tracks={tracks} openTrack={track => { openTrack(track); close(); }} />
      </div>}
      {!parsed ? (
        <>
          {mode === 'songhaven' ? (
            <SonghavenPicker choose={read} initialJob={initialJob} />
          ) : mode === 'paste' && (
            <>
              <label className="field">
                Six-line ASCII tab
                <textarea
                  rows="8"
                  value={paste}
                  onChange={(e) => setPaste(e.target.value)}
                  placeholder={'e|--------|\nB|--------|\nG|--------|\nD|----2---|\nA|0-------|\nE|--------|'}
                />
              </label>
              <button
                className="primary full"
                disabled={!paste.trim() || busy}
                onClick={() => read([new File([paste], 'Pasted tab.tab')])}
              >
                Read tab
              </button>
            </>
          )}
          <div className="import-sources">
            {(mode === 'folder' ? [['paste', 'Paste tab'], ['songhaven', 'SongHaven library']] : [['folder', 'Back to songs folder']]).map(([value, label]) =>
              <button key={value} className="text-btn" disabled={busy} onClick={() => { setMode(value); setError(''); }}>{label}</button>)}
          </div>
        </>
      ) : (
        <form onSubmit={submit}>
          <label className="field">
            Track title
            <input value={title} required onChange={(e) => setTitle(e.target.value)} />
          </label>
          {parsed.parts.length > 1 && (
            <label className="field">
              Instrument or voice
              <select value={part} onChange={(e) => setPart(+e.target.value)}>
                {parsed.parts.map((p, i) => (
                  <option key={i} value={i}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!!parsed.parts[part].octaves && (
            <p className="muted">
              Guitar arrangement shifts the melody {Math.abs(parsed.parts[part].octaves)} octave(s){' '}
              {parsed.parts[part].octaves > 0 ? 'up' : 'down'} to fit the neck.
            </p>
          )}
          {parsed.ascii && (
            <>
              <label className="field">
                Tempo (BPM)
                <input
                  type="number"
                  min="20"
                  max="400"
                  value={bpm}
                  required
                  onChange={(e) => setBpm(e.target.value)}
                />
              </label>
              <p className="muted">Each bar spans four beats. Spacing sets the approximate rhythm.</p>
            </>
          )}
          {Object.keys(parsed.recordings).length > 0 && <label className="field">
            Practice mix
            <select value={mix} onChange={e => setMix(e.target.value)}>
              <option value="auto">Automatic ({mixLabels[automaticMix(parsed.recordings)] || 'Guitar guide'})</option>
              {Object.entries(mixLabels).filter(([role]) => parsed.recordings[role]).map(([role, label]) =>
                <option key={role} value={role}>{label}</option>)}
            </select>
          </label>}
          <label className="field">
            <span className="file-pick">
              <Music2 size={16} />
              {parsed.recordings.custom?.name || 'Attach recording'}
              <input
                type="file"
                aria-label="Import backing track"
                accept={audioAccept}
                onChange={e => {
                  const custom = e.target.files[0];
                  if (custom) { setParsed({ ...parsed, recordings: { ...parsed.recordings, custom } }); setMix('custom'); }
                }}
              />
            </span>
          </label>
          <button className="primary full" disabled={busy}>
            <FileMusic size={17} />
            {busy ? 'Saving…' : 'Add to library'}
          </button>
          <button
            className="text-btn import-back"
            type="button"
            disabled={busy}
            onClick={() => {
              setParsed(null);
              setError('');
            }}
          >
            Back to songs
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </Dialog>
  );
}

export function EditDialog({ note, track, close, save }) {
  const [string, setString] = useState(note.string),
    [finger, setFinger] = useState(note.finger),
    [error, setError] = useState('');
  const choices = stringChoices(note.midi, track.tuning);
  const chosen = choices.find((p) => p.string === string);
  const occupied = track.notes.some(
    (n) =>
      n.id !== note.id &&
      n.string === string &&
      n.start < note.end - 0.000001 &&
      n.end > note.start + 0.000001
  );
  return (
    <Dialog title="Edit fingering" close={close}>
      <p className="muted">
        {noteName(note.midi)} at {note.start.toFixed(2)} s
      </p>
      <label className="field">
        String and fret
        <select
          value={string}
          onChange={(e) => {
            setString(+e.target.value);
            setFinger(finger || 1);
          }}
        >
          {choices.map((p) => (
            <option key={p.string} value={p.string}>
              String {p.string} · {p.fret ? 'fret ' + p.fret : 'open'}
            </option>
          ))}
        </select>
      </label>
      {chosen.fret > 0 && (
        <label className="field">
          Left-hand finger
          <select value={finger || 1} onChange={(e) => setFinger(+e.target.value)}>
            {FINGERS.slice(1).map((f, i) => (
              <option key={f} value={i + 1}>
                {i + 1} · {f}
              </option>
            ))}
          </select>
        </label>
      )}
      {occupied && <p className="error">Another note is already using this string.</p>}
      <button
        className="primary full"
        disabled={occupied}
        onClick={async () => {
          try {
            const f = chosen.fret ? finger || 1 : 0;
            const edited = {
              ...note,
              ...chosen,
              finger: f,
              position: chosen.fret ? Math.max(1, chosen.fret - f + 1) : note.position
            };
            await save({ ...track, notes: track.notes.map((n) => (n.id === note.id ? edited : n)) });
            close();
          } catch (e) {
            setError(e.message);
          }
        }}
      >
        Save fingering
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </Dialog>
  );
}
