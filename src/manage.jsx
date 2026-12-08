import React, { useRef, useState } from 'react';
import { FileMusic, FilePlus2, Plus, Trash2, Undo2, X } from 'lucide-react';
import { audioAccept, Dialog } from './dialogs.jsx';
import { chartAccept, readImport } from './imports.js';
import { mixLabels } from './stems.js';
import { editRecordings, recordingRole, recordingsOf, replaceChart } from './library.js';

const ROLES = Object.keys(mixLabels);
const named = (file) => file?.name || 'Recording';
const partsText = (name, count) => [name, count > 1 && count + ' parts'].filter(Boolean).join(' · ');

// Library maintenance for one imported song: add or replace its tab, add or
// remove recordings, or delete it. Changes apply together on Save.
export function ManageDialog({ track, builtIn = false, close, save, remove }) {
  const [tab, setTab] = useState(null),
    [bpm, setBpm] = useState(90);
  const [added, setAdded] = useState([]),
    [dropped, setDropped] = useState([]);
  const [confirming, setConfirming] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const tabInput = useRef(),
    audioInput = useRef();
  const current = recordingsOf(track);
  const clash = added.some((a, i) => added.findIndex((b) => b.role === a.role) !== i);
  const changed = !!tab || added.length > 0 || dropped.length > 0;

  async function chooseTab(file) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      setTab(await readImport([file]));
      setBpm(90);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function apply(e) {
    e.preventDefault();
    if (busy || !changed || clash) return;
    setBusy(true);
    setError('');
    try {
      let next = tab ? replaceChart(track, tab, Number(bpm)) : track;
      if (added.length || dropped.length) next = editRecordings(next, added, dropped);
      await save(next);
      close();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  async function deleteSong() {
    setBusy(true);
    setError('');
    try {
      await remove(track);
      close();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <Dialog title="Manage song" close={() => !busy && close()}>
      <p className="muted manage-of">
        {track.title} · {track.artist}
      </p>
      <form onSubmit={apply}>
        <section className="manage-section">
          <h3 className="mini-label">Tab</h3>
          <div className={'manage-row' + (tab ? ' gone' : '')}>
            <FileMusic size={17} />
            <span>
              <b>{track.source?.name || 'Current chart'}</b>
              <small>{partsText(track.kind, track.parts?.length)}</small>
            </span>
          </div>
          {tab && (
            <div className="manage-row new">
              <FilePlus2 size={17} />
              <span>
                <b>{named(tab.source)}</b>
                <small>
                  {partsText(tab.parts[tab.main].name, tab.parts.length)} · replaces the current chart
                </small>
              </span>
              <button type="button" className="icon-btn" aria-label="Keep the current tab" title="Keep the current tab" onClick={() => setTab(null)}>
                <Undo2 size={15} />
              </button>
            </div>
          )}
          {tab?.ascii && (
            <label className="field">
              Tempo (BPM)
              <input type="number" min="20" max="400" required value={bpm} onChange={(e) => setBpm(e.target.value)} />
            </label>
          )}
          <button type="button" className="light-btn" disabled={busy} onClick={() => tabInput.current.click()}>
            <FilePlus2 size={15} />
            {track.kind === 'Vocal melody' ? 'Add tab' : 'Replace tab'}
          </button>
          <input
            hidden
            ref={tabInput}
            type="file"
            aria-label="Tab file"
            accept={chartAccept}
            onChange={(e) => {
              const file = e.target.files[0];
              e.target.value = '';
              chooseTab(file);
            }}
          />
          <p className="muted">Guitar Pro, MusicXML or ASCII tab. Recordings, lyrics and the mix stay.</p>
        </section>

        <section className="manage-section">
          <h3 className="mini-label">Recordings</h3>
          {!Object.keys(current).length && !added.length && (
            <p className="muted">No recordings yet. The guitar guide plays the notes.</p>
          )}
          <ul className="recording-list">
            {ROLES.filter((role) => current[role]).map((role) => {
              const gone = dropped.includes(role);
              const replaced = !gone && added.some((a) => a.role === role);
              return (
                <li key={role} className={gone || replaced ? 'gone' : ''}>
                  <span className="role">{mixLabels[role]}</span>
                  <span className="name">
                    {named(current[role])}
                    {replaced && <small>Replaced by a new file</small>}
                  </span>
                  {gone ? (
                    <button type="button" className="icon-btn" aria-label={'Keep ' + mixLabels[role]} title="Keep" onClick={() => setDropped(dropped.filter((r) => r !== role))}>
                      <Undo2 size={15} />
                    </button>
                  ) : (
                    <button type="button" className="icon-btn" aria-label={'Remove ' + mixLabels[role]} title="Remove" onClick={() => setDropped([...dropped, role])}>
                      <Trash2 size={15} />
                    </button>
                  )}
                </li>
              );
            })}
            {added.map((item, i) => (
              <li key={'new' + i} className="new">
                <select
                  aria-label={'Role for ' + item.file.name}
                  value={item.role}
                  onChange={(e) => setAdded(added.map((a, j) => (j === i ? { ...a, role: e.target.value } : a)))}
                >
                  {ROLES.map((role) => (
                    <option key={role} value={role}>
                      {mixLabels[role]}
                    </option>
                  ))}
                </select>
                <span className="name">
                  {item.file.name}
                  <small>New</small>
                </span>
                <button type="button" className="icon-btn" aria-label={'Leave out ' + item.file.name} title="Leave out" onClick={() => setAdded(added.filter((_, j) => j !== i))}>
                  <X size={15} />
                </button>
              </li>
            ))}
          </ul>
          {clash && <p className="error">Two new files have the same role. Choose another role for one of them.</p>}
          <button type="button" className="light-btn" disabled={busy} onClick={() => audioInput.current.click()}>
            <Plus size={15} />
            Add recordings
          </button>
          <input
            hidden
            ref={audioInput}
            type="file"
            multiple
            aria-label="Recording files"
            accept={audioAccept}
            onChange={(e) => {
              const files = [...e.target.files];
              e.target.value = '';
              setAdded([...added, ...files.map((file) => ({ file, role: recordingRole(file) }))]);
            }}
          />
          <p className="muted">Names like “(No Guitar)” or “(Guitar)” set the role. You can change it before saving.</p>
        </section>

        <button className="primary full" disabled={busy || !changed || clash}>
          {busy && !confirming ? 'Saving…' : 'Save changes'}
        </button>
      </form>

      <div className="manage-delete">
        {confirming ? (
          <>
            {builtIn ? (
              <p>
                Delete <b>{track.title}</b> from your library? It’s a built-in song, so{' '}
                <b>Restore the deleted built-in songs</b> at the bottom of the Library brings back the original. Changes
                you made to it here won’t come back.
              </p>
            ) : (
              <p>
                Delete <b>{track.title}</b> from your library? The copies saved in this browser go, and the original
                files stay on your computer.
                {track.folder && ' The folder watcher won’t add it back. To restore it, import it again.'}
              </p>
            )}
            <div className="confirm-actions">
              <button type="button" className="danger-btn" disabled={busy} onClick={deleteSong}>
                <Trash2 size={15} />
                {busy ? 'Deleting…' : 'Delete song'}
              </button>
              <button type="button" className="text-btn" disabled={busy} onClick={() => setConfirming(false)}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <button type="button" className="text-btn danger" disabled={busy} onClick={() => setConfirming(true)}>
            <Trash2 size={14} />
            Delete from library
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </Dialog>
  );
}

// One confirmation for deleting the songs selected in the Library.
export function BatchDeleteDialog({ songs, isBuiltIn, close, remove }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const shown = songs.length > 7 ? songs.slice(0, 6) : songs;
  const builtIns = songs.filter(isBuiltIn).length;
  const folders = songs.some((t) => t.folder);
  const count = songs.length === 1 ? '1 song' : songs.length + ' songs';
  async function deleteAll() {
    setBusy(true);
    setError('');
    try {
      await remove(songs);
      close();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <Dialog title={'Delete ' + count} close={() => !busy && close()}>
      <p>Delete these from your library?</p>
      <ul className="batch-list">
        {shown.map((t) => (
          <li key={t.id}>
            <b>{t.title}</b> <span>{t.artist}</span>
          </li>
        ))}
        {shown.length < songs.length && <li className="muted">and {songs.length - shown.length} more</li>}
      </ul>
      <p className="muted">
        {builtIns < songs.length && 'The copies saved in this browser go, and the original files stay on your computer. '}
        {folders && 'The folder watcher won’t add deleted folder songs back. To restore one, import it again. '}
        {builtIns > 0 &&
          (builtIns === 1 ? 'The built-in song comes' : 'The ' + builtIns + ' built-in songs come') +
            ' back with Restore the deleted built-in songs at the bottom of the Library.'}
      </p>
      <div className="confirm-actions">
        <button type="button" className="danger-btn" disabled={busy} onClick={deleteAll}>
          <Trash2 size={15} />
          {busy ? 'Deleting…' : 'Delete ' + count}
        </button>
        <button type="button" className="text-btn" disabled={busy} onClick={close}>
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </Dialog>
  );
}
