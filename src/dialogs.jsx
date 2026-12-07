import React, { useEffect, useRef, useState } from 'react';
import { X, Upload, FileMusic, Music2, Headphones } from 'lucide-react';
import { readImport, chartAccept } from './imports.js';
import { FINGERS, noteName, stringChoices } from './music.js';
import { SonghavenPicker } from './songhaven.jsx';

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
export function ImportDialog({ close, save, initialJob }) {
  const [parsed, setParsed] = useState(null),
    [part, setPart] = useState(0),
    [title, setTitle] = useState(''),
    [bpm, setBpm] = useState(90);
  const [backing, setBacking] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [mode, setMode] = useState(initialJob ? 'songhaven' : 'file'),
    [paste, setPaste] = useState(''),
    [drag, setDrag] = useState(false);
  const file = useRef(null);
  async function read(files, songhavenTrack) {
    if (!files.length || busy) return;
    setError('');
    setBusy(true);
    try {
      const result = await readImport([...files]);
      setParsed({ ...result, artist: result.artist || songhavenTrack?.artist });
      setPart(0);
      setBacking(result.backing);
      setTitle(result.title);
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
      await save({
        ...track,
        id: crypto.randomUUID(),
        title: title.trim() || parsed.title,
        artist: track.artist || parsed.artist || 'Imported track',
        art: 'import',
        recordings: backing && backing !== parsed.backing ? { ...parsed.recordings, custom: backing } : parsed.recordings,
        mix: backing !== parsed.backing ? 'custom' : 'auto',
        lyrics: parsed.lyrics,
        backing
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
      title="Import a track"
      close={() => {
        if (!busy) close();
      }}
    >
      {!parsed ? (
        <>
          <div className="seg">
            {[
              ['file', 'Choose files'],
              ['paste', 'Paste tab'],
              ['songhaven', 'Songhaven']
            ].map(([value, label]) => (
              <button
                key={value}
                className={mode === value ? 'selected' : ''}
                onClick={() => {
                  setMode(value);
                  setError('');
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {mode === 'file' ? (
            <>
              <input
                hidden
                ref={file}
                type="file"
                multiple
                accept={chartAccept + ',' + audioAccept + ',.lrc,.srt,.vtt'}
                aria-label="Chart and optional audio files"
                onChange={(e) => read(e.target.files)}
              />
              <button
                disabled={busy}
                className={'drop-zone ' + (drag ? 'drag' : '')}
                onClick={() => file.current.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDrag(true);
                }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDrag(false);
                  read(e.dataTransfer.files);
                }}
              >
                <Upload size={27} />
                <strong>{busy ? 'Reading score…' : 'Choose a chart or drop files here'}</strong>
                <span>Guitar Pro, MusicXML, ASCII tab or UltraStar TXT</span>
              </button>
              <p className="hint">
                <Headphones size={17} /> Include the original, guitar mixes and lyrics in the same selection.
              </p>
            </>
          ) : mode === 'songhaven' ? (
            <SonghavenPicker choose={read} initialJob={initialJob} />
          ) : (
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
          <label className="field">
            Backing track <span className="subtle">Optional</span>
            <span className="file-pick">
              <Music2 size={16} />
              {backing?.name || 'Choose audio'}
              <input
                type="file"
                aria-label="Import backing track"
                accept={audioAccept}
                onChange={(e) => setBacking(e.target.files[0] || backing)}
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
            Back to source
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
