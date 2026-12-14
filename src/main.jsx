import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDownUp,
  AudioLines,
  Check,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  FileMusic,
  Gauge,
  Hand as HandIcon,
  Headphones,
  Library,
  ListChecks,
  ListMusic,
  Mic,
  Minus,
  Music2,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat2,
  Settings2,
  SkipBack,
  SkipForward,
  Timer,
  SlidersHorizontal,
  Trash2,
  Upload,
  Volume2,
  Waves,
  X
} from 'lucide-react';
import { studies } from './studies.js';
import { AHEAD_CHOICES, atTime, after, FINGERS, formatTime, handFingers, makeIndex, noteName } from './music.js';
import { describe, mark, pitchAt, sounding } from './techniques.js';
import { guideOn, Player } from './player.js';
import { chartTime, referenceAudio } from './alignment.js';
import { alignmentKey, autoSync } from './autoSync.js';
import { deleteTracks, savedTracks, saveTrack, updateTrack } from './storage.js';
import { switchPart } from './imports.js';
import {
  hiddenStudies,
  hideStudy,
  LIBRARY_FILTERS,
  LIBRARY_SORTS,
  markRemoved,
  noteOpened,
  openedTimes,
  selectRange,
  sortTracks
} from './library.js';
import { readPref, writePref } from './prefs.js';
import { BatchDeleteDialog, ManageDialog } from './manage.jsx';
import { automaticMix, MIX_ORDER, mixLabels, selectedBacking } from './stems.js';
import { FolderControls, useFolderLibrary } from './folderLibrary.jsx';
import { yin } from './yin.js';
import { Fretboard, Hand, Tablature } from './diagrams.jsx';
import { audioAccept, Dialog, EditDialog, ImportDialog } from './dialogs.jsx';
import './style.css';

const speeds = [0.5, 0.75, 1, 1.25, 1.5];
// Built-in studies ship with the app. Deleting one hides it in this browser.
const isStudy = (t) => studies.some((s) => s.id === t.id);
const MIX_NAMES = { ...mixLabels, custom: 'Attached', none: 'Off' };
const MIX_HINTS = {
  audio: 'The full song, guitar included',
  noGuitar: 'The song without its guitar, for you to play the part',
  guitar: 'Only the guitar, to hear the part clearly',
  karaoke: 'The instrumental, without vocals',
  vocals: 'Only the vocals',
  custom: 'Your attached recording',
  none: 'No recording. The synthesized guide plays the notes'
};
const speedText = (n) => Number(n.toFixed(2)) + '×';
// The tab's timing against the recording, from the song's audio offset: a
// positive offset skips into the recording, so the tab comes later.
function timingText(offset = 0) {
  const ms = Math.round(offset * 1000);
  if (!ms) return '0 ms';
  const size = Math.abs(ms) < 1000 ? Math.abs(ms) + ' ms' : (Math.abs(ms) / 1000).toFixed(2) + ' s';
  return size + (ms > 0 ? ' later' : ' earlier');
}
const NUDGE = 0.01,
  BIG_NUDGE = 0.1;
// State kept in this browser between sessions. `parse` turns the stored text,
// or null when there is none, into a valid value.
function useStored(key, parse) {
  const [value, setValue] = useState(() => parse(readPref(key, null)));
  const store = (next) => {
    setValue(next);
    writePref(key, next);
  };
  return [value, store];
}
const oneOf = (keys, fallback) => (raw) => (keys.includes(raw) ? raw : fallback);
const readAhead = (raw) => (raw !== null && AHEAD_CHOICES.includes(Number(raw)) ? Number(raw) : 3);
const toggled = (set, id) => {
  const next = new Set(set);
  next.has(id) ? next.delete(id) : next.add(id);
  return next;
};
function Artwork({ track }) {
  return (
    <div className={'artwork ' + track.art} aria-hidden="true">
      {track.art === 'copper' ? (
        <img src="/copperline.webp" alt="" />
      ) : track.art === 'ode' ? (
        <Music2 />
      ) : track.art === 'import' ? (
        <FileMusic />
      ) : (
        <i />
      )}
    </div>
  );
}
function Toggle({ label, on, change }) {
  return (
    <button
      role="switch"
      aria-label={label}
      aria-checked={on}
      className={'toggle ' + (on ? 'on' : '')}
      onClick={change}
    >
      <span />
    </button>
  );
}
function App() {
  // Built-in songs deleted in this browser stay out of the library.
  const [tracks, setTracks] = useState(() => {
      const hidden = hiddenStudies();
      return studies.filter((s) => !hidden.has(s.id));
    }),
    [id, setId] = useState(() => (tracks[0] || studies[0]).id);
  const track = tracks.find((t) => t.id === id) || tracks[0] || studies[0];
  const [player] = useState(() => new Player(track));
  const [clock] = useState(() => () => player.time);
  const [view, setView] = useState(() => (tracks.length ? 'studio' : 'library')),
    [dialog, setDialog] = useState(() => new URLSearchParams(location.search).get('songhaven') ? 'songhaven' : ''),
    [error, setError] = useState('');
  const [now, setNow] = useState(0),
    [running, setRunning] = useState(false),
    [speed, setSpeed] = useState(1),
    [ahead, setAhead] = useStored('guitardrop-ahead', readAhead);
  const [loop, setLoop] = useState(false),
    [a, setA] = useState(0),
    [b, setB] = useState(track.duration);
  const [click, setClick] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMessage, setSyncMessage] = useState(null);
  const syncLock = useRef(false);
  const [editNote, setEditNote] = useState(null),
    [chosenId, setChosenId] = useState(null);
  const [listening, setListening] = useState(false),
    [micBusy, setMicBusy] = useState(false),
    [heard, setHeard] = useState(null);
  const mic = useRef(null),
    micGeneration = useRef(0);
  const [search, setSearch] = useState(''),
    [managing, setManaging] = useState(null);
  // Library filter and order, remembered in this browser.
  const [show, setShow] = useStored('guitardrop-library-show', oneOf(LIBRARY_FILTERS.map((f) => f.key), 'all')),
    [sort, setSort] = useStored('guitardrop-library-sort', oneOf(LIBRARY_SORTS.map((o) => o.key), 'opened')),
    [reversed, setReversed] = useStored('guitardrop-library-reversed', (raw) => raw === 'true'),
    [opened, setOpened] = useState(openedTimes);
  // Selecting songs in the Library to delete them together.
  const [selecting, setSelecting] = useState(false),
    [selected, setSelected] = useState(() => new Set()),
    [anchor, setAnchor] = useState(null),
    [deleting, setDeleting] = useState(null);
  const managed = managing && tracks.find((t) => t.id === managing);
  // The recordings to play along with, Original first, and the one playing now.
  const mixChoices = track.recordings ? [...MIX_ORDER.filter((r) => track.recordings[r]), 'none'] : [];
  const heardMix =
    track.mix === 'none'
      ? 'none'
      : track.recordings?.[track.mix]
        ? track.mix
        : (track.recordings && automaticMix(track.recordings)) || 'none';
  const index = useMemo(() => makeIndex(track.notes), [track.notes]);
  const { active, upcoming } = atTime(index, now, ahead);
  const focus = active.find((n) => n.id === chosenId) || active[0];
  const selectedAt = useRef(0);
  const [libraryReady, setLibraryReady] = useState(false);
  const watcher = useFolderLibrary(libraryReady, tracks, installTrack);
  function refresh() {
    setNow(player.time);
    setRunning(!!player.playing);
  }
  function stopMic() {
    micGeneration.current++;
    if (mic.current) {
      mic.current.stream.getTracks().forEach((t) => t.stop());
      mic.current.src.disconnect();
    }
    mic.current = null;
    setListening(false);
    setMicBusy(false);
    setHeard(null);
  }
  async function toggleMic() {
    if (listening) {
      stopMic();
      return;
    }
    const token = ++micGeneration.current;
    setMicBusy(true);
    let stream;
    try {
      const ctx = await player.unlock();
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false }
      });
      if (token !== micGeneration.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const src = ctx.createMediaStreamSource(stream),
        analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      src.connect(analyser);
      mic.current = { stream, src, analyser, buf: new Float32Array(analyser.fftSize), rate: ctx.sampleRate };
      setListening(true);
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      setError('Microphone unavailable. ' + e.message);
    } finally {
      if (token === micGeneration.current) setMicBusy(false);
    }
  }
  useEffect(() => {
    if (!listening) return;
    const timer = setInterval(() => {
      const m = mic.current;
      if (!m) return;
      m.analyser.getFloatTimeDomainData(m.buf);
      const p = yin(m.buf, m.rate);
      setHeard(p && p.clarity > 0.8 ? 69 + 12 * Math.log2(p.freq / 440) : null);
    }, 100);
    return () => clearInterval(timer);
  }, [listening]);
  function select(t, show = true) {
    selectedAt.current++;
    player.load(t);
    setId(t.id);
    setA(0);
    setB(t.duration);
    setLoop(false);
    if (show) setView('studio');
    setError('');
    setChosenId(null);
    writePref('guitardrop-current', t.id);
    setOpened(noteOpened(t.id));
    refresh();
  }
  useEffect(() => {
    let live = true;
    player.onError = (msg) => {
      setError(msg);
      refresh();
    };
    const mark = selectedAt.current;
    savedTracks()
      .then((records) => {
        if (!live) return;
        const hidden = hiddenStudies();
        const map = new Map([...studies, ...records].filter((t) => !hidden.has(t.id)).map((t) => [t.id, t]));
        setTracks([...map.values()]);
        setLibraryReady(true);
        let last;
        try {
          last = localStorage.getItem('guitardrop-current');
        } catch {}
        if (selectedAt.current === mark) {
          // Reopen the last song, else the first one in the library.
          const pick = map.get(last) || map.values().next().value;
          if (!pick) setView('library');
          else if (pick !== player.track) select(pick);
        }
      })
      .catch(() => setError('Browser storage is unavailable. The built-in studies are ready to play.'));
    return () => {
      live = false;
      player.pause();
      stopMic();
    };
  }, [player]);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(refresh, 32);
    return () => clearInterval(timer);
  }, [running]);
  function pause() {
    player.pause();
    refresh();
  }
  async function playPause() {
    if (player.playing || player.starting) pause();
    else {
      await player.play();
      refresh();
    }
  }
  function seek(t) {
    if (player.loop && (t < player.loop.a || t >= player.loop.b)) {
      player.loop = null;
      setLoop(false);
    }
    player.seek(t);
    refresh();
  }
  function step(dir) {
    const t = player.time;
    const i = dir < 0 ? after(index.onsets, t - 0.025, (n) => n) - 1 : after(index.onsets, t, (n) => n);
    seek(index.onsets[i] ?? (dir < 0 ? 0 : track.duration));
  }
  function changeRate(n) {
    player.setSpeed(n);
    setSpeed(n);
    refresh();
  }
  function open(type) {
    pause();
    setDialog(type);
  }
  function library() {
    pause();
    stopMic();
    endSelecting();
    setView('library');
  }
  useEffect(() => {
    const key = (e) => {
      if (
        view !== 'studio' ||
        dialog ||
        editNote ||
        managing ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)
      )
        return;
      // R and the timing keys also work right after clicking their buttons.
      if ((e.key === 'r' || e.key === 'R') && mixChoices.length > 1) {
        e.preventDefault();
        chooseMix(mixChoices[(mixChoices.indexOf(heardMix) + 1) % mixChoices.length]);
      }
      const earlier = e.code === 'BracketLeft' || e.key === '[' || e.key === '{',
        later = e.code === 'BracketRight' || e.key === ']' || e.key === '}';
      if ((earlier || later) && track.backing) {
        e.preventDefault();
        nudgeTiming((later ? 1 : -1) * (e.shiftKey ? BIG_NUDGE : NUDGE));
      }
      if (e.target.tagName === 'BUTTON') return;
      if (e.code === 'Space') {
        e.preventDefault();
        playPause();
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        step(e.key === 'ArrowRight' ? 1 : -1);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  function installTrack(t) {
    setTracks((all) =>
      all.some((old) => old.id === t.id) ? all.map((old) => (old.id === t.id ? t : old)) : [...all, t]
    );
    if (t.id !== player.track.id) return;
    const previousTime = player.time;
    if (t.backing !== player.track.backing) player.setBacking(t.backing, t.offset || 0);
    player.offset = t.offset || 0;
    player.track = t;
    if (b > t.duration || player.loop?.b > t.duration) {
      setB(t.duration);
      setLoop(false);
      player.loop = null;
    }
    player.seek(previousTime);
    refresh();
  }
  // Nudge the tab's timing against the recording while practicing. The music
  // keeps playing and the tab eases to the new timing. The song saves it once
  // the nudging pauses, since each save rewrites its record.
  const timingSave = useRef(null);
  function saveTiming() {
    const pending = timingSave.current;
    if (!pending) return Promise.resolve();
    clearTimeout(pending.timer);
    timingSave.current = null;
    return updateTrack(pending.id, (current) => current && { ...current, offset: pending.offset }).catch((e) =>
      setError('The tab timing was not saved. ' + e.message)
    );
  }
  function nudgeTiming(delta) {
    if (!track.backing) return;
    if (timingSave.current && timingSave.current.id !== track.id) saveTiming();
    const offset = Math.round(((track.offset || 0) + delta) * 1000) / 1000;
    const t = { ...track, offset };
    setTracks((all) => all.map((old) => (old.id === t.id ? t : old)));
    player.track = t;
    player.offset = offset;
    clearTimeout(timingSave.current?.timer);
    timingSave.current = { id: t.id, offset, timer: setTimeout(saveTiming, 400) };
  }
  useEffect(() => {
    const hidden = () => document.visibilityState === 'hidden' && saveTiming();
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', saveTiming);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', saveTiming);
    };
  }, []);
  async function runAutoSync() {
    if (syncLock.current || !referenceAudio(track)) return;
    syncLock.current = true;
    setSyncBusy(true);
    const source = player.track;
    const keys = { part: alignmentKey(source), score: alignmentKey(source, 'score') };
    const previousOffset = source.alignment?.previousOffset ?? source.offset ?? 0;
    const report = text => setSyncMessage({ id: source.id, text });
    pause();
    try {
      await saveTiming();
      const result = await autoSync(source, report);
      if (!result.confident) {
        report((result.reason || 'Could not match this tab reliably.') + ' Existing timing kept.');
        return;
      }
      let applied = false;
      const saved = await updateTrack(source.id, current => {
        if (!current || alignmentKey(current, result.scope) !== keys[result.scope] || (current.offset || 0) !== (source.offset || 0) || JSON.stringify(current.alignment) !== JSON.stringify(source.alignment)) return current;
        applied = true;
        return { ...current, offset: Math.round(result.offset * 1000) / 1000,
          alignment: { anchors: result.anchors, scale: result.scale, role: result.role, previousOffset, score: result.score, localCount: result.localCount, method: result.method, scope: result.scope } };
      });
      if (!applied || !saved) { report('The song changed during analysis. Run Auto-sync again.'); return; }
      installTrack(saved);
      report(`Synced using ${mixLabels[result.role] || 'recording'}. ${result.localCount ? 'Local timing corrected.' : 'Offset and tempo checked.'} Play to verify.`);
    } catch (e) {
      report('Auto-sync failed: ' + e.message);
    } finally {
      syncLock.current = false;
      setSyncBusy(false);
    }
  }
  async function resetAutoSync() {
    if (syncLock.current || !track.alignment) return;
    syncLock.current = true;
    setSyncBusy(true);
    const source = track;
    try {
      await saveTiming();
      const saved = await updateTrack(source.id, current => current?.alignment ? { ...current, alignment: null, offset: current.alignment.previousOffset ?? 0 } : current);
      if (saved) installTrack(saved);
      setSyncMessage({ id: source.id, text: 'Original manual timing restored.' });
    } catch (e) { setError(e.message); }
    finally { syncLock.current = false; setSyncBusy(false); }
  }
  // `before` is the version the edit started from: the open track, or the
  // library entry being managed.
  async function persist(t, isNew = false, before = track) {
    // A timing nudge still waiting to save goes first, so this edit keeps it.
    await saveTiming();
    if (isNew) {
      // The folder watcher may have saved this song while its import dialog was open.
      if (t.folder) t = await updateTrack(t.id, current => current || t);
      else await saveTrack(t);
      installTrack(t);
      select(t);
    } else {
      const patch = Object.fromEntries(Object.entries(t).filter(([key, value]) => value !== before[key]));
      const saved = await updateTrack(t.id, current => {
        const base = current || before;
        if (patch.recordings) {
          const merged = { ...base.recordings };
          for (const role of Object.keys(mixLabels)) {
            if (patch.recordings[role] === before.recordings?.[role]) continue;
            if (patch.recordings[role]) merged[role] = patch.recordings[role];
            else delete merged[role];
          }
          patch.recordings = merged;
        }
        return { ...base, ...patch };
      });
      installTrack(saved);
    }
  }
  // Swap the recording at once, keeping the playback position, and remember
  // the choice for this song in its saved record.
  async function chooseMix(mix) {
    if (!track.recordings) return;
    const t = { ...track, mix, backing: selectedBacking(track.recordings, mix) };
    installTrack(t);
    try {
      const saved = await updateTrack(t.id, (current) => current && { ...current, mix });
      // A folder scan may have saved the song with the old choice meanwhile.
      if (saved && player.track.id === t.id && player.track.mix !== mix) installTrack(saved);
    } catch (e) {
      setError('This recording choice was not saved. ' + e.message);
    }
  }
  // Delete library entries. A deleted folder song stays out of the folder
  // watcher until it is imported again. A built-in song is hidden in this
  // browser, and its saved edits go. If the open song goes, the first
  // remaining one opens in its place.
  async function removeTracks(list) {
    const ids = new Set(list.map((t) => t.id));
    await deleteTracks([...ids]);
    for (const t of list) {
      if (isStudy(t)) hideStudy(t.id);
      if (t.folder) markRemoved(t.folder.tabId);
    }
    const rest = tracks.filter((old) => !ids.has(old.id));
    setTracks((all) => all.filter((old) => !ids.has(old.id)));
    setSelected((set) => new Set([...set].filter((id) => !ids.has(id))));
    if (ids.has(player.track.id)) {
      pause();
      stopMic();
      if (rest.length) select(rest[0], view === 'studio');
      else setView('library');
    }
  }
  const removeTrack = (t) => removeTracks([t]);
  function endSelecting() {
    setSelecting(false);
    setSelected(new Set());
    setAnchor(null);
  }
  // A click opens a song. Ctrl-click (Cmd on a Mac) or Shift-click starts
  // selecting; while selecting, a click picks one song and Shift-click picks
  // or clears everything from the last clicked song to this one.
  function clickCard(e, t) {
    const range = e.shiftKey,
      single = e.ctrlKey || e.metaKey;
    if (!selecting && !range && !single) return select(t);
    setSelecting(true);
    setSelected(
      selecting && range && anchor
        ? selectRange(selected, visibleTracks.map((v) => v.id), anchor, t.id)
        : toggled(selecting ? selected : new Set(), t.id)
    );
    setAnchor(t.id);
  }
  const selectAll = () => {
    setSelecting(true);
    setSelected(new Set(visibleTracks.map((t) => t.id)));
  };
  useEffect(() => {
    if (view !== 'library' || dialog || managing || deleting) return;
    const key = (e) => {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'a' && visibleTracks.length) {
        e.preventDefault();
        selectAll();
      } else if (selecting && e.key === 'Escape') {
        e.preventDefault();
        endSelecting();
      } else if (selecting && (e.key === 'Delete' || e.key === 'Backspace') && chosen.length) {
        e.preventDefault();
        setDeleting(chosen);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  function applyLoop(start, end, enable) {
    if (
      !(
        Number.isFinite(start) &&
        Number.isFinite(end) &&
        start >= 0 &&
        end > start &&
        end <= track.duration + 0.000001
      )
    )
      return;
    setA(start);
    setB(end);
    setLoop(enable);
    player.loop = enable ? { a: start, b: end } : null;
    player.seek(enable && (player.time < start || player.time >= end) ? start : player.time);
    refresh();
  }
  // Search first, so each filter shows how many of the matches it keeps.
  const { visibleTracks, counts } = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matches = tracks
      .filter((t) => (t.title + ' ' + t.artist + ' ' + t.kind).toLowerCase().includes(query))
      .map((t) => [t, isStudy(t)]);
    const counts = Object.fromEntries(
      LIBRARY_FILTERS.map((f) => [f.key, matches.filter(([t, builtIn]) => f.test(t, builtIn)).length])
    );
    const filter = LIBRARY_FILTERS.find((f) => f.key === show);
    const kept = matches.filter(([t, builtIn]) => filter.test(t, builtIn)).map(([t]) => t);
    return { visibleTracks: sortTracks(kept, sort, reversed, opened), counts };
  }, [tracks, search, show, sort, reversed, opened]);
  // Only songs on screen are acted on, so a filter never hides a selected song.
  const chosen = selecting ? visibleTracks.filter((t) => selected.has(t.id)) : [];
  const order = LIBRARY_SORTS.find((o) => o.key === sort);
  const currentTempo = track.tempos?.[Math.max(0, after(track.tempos, now) - 1)]?.bpm || track.bpm;
  const nextShift = focus && upcoming.find((n) => n.fret && n.position !== focus.position);
  return (
    <>
      <header className="top">
        <div className="top-inner">
          <button onClick={() => setView('studio')} className="brand">
            <img src="/pick.svg" alt="" />
            Guitar<span>Drop</span>
          </button>
          <nav aria-label="Main">
            <button className={view === 'studio' ? 'active' : ''} onClick={() => setView('studio')}>
              <AudioLines />
              Practice studio
            </button>
            <button className={view === 'library' ? 'active' : ''} onClick={library}>
              <Library />
              Library
            </button>
          </nav>
          <button className="import-btn" onClick={() => open('import')}>
            <Upload size={16} /> Import song
          </button>
        </div>
      </header>
      <main>
        {error && (
          <div role="alert" className="notice">
            {error}
            <button className="icon-btn" onClick={() => setError('')} aria-label="Dismiss message">
              <X size={15} />
            </button>
          </div>
        )}
        {view === 'studio' ? (
          <>
            <div className="track-heading">
              <div className="sleeve">
                <Artwork track={track} />
              </div>
              <div className="track-copy">
                <div className="eyebrow">
                  <span className="line" />{' '}
                  {track.parts?.length > 1 && track.source ? <PartSwitch track={track} save={persist} /> : track.kind}
                </div>
                <h1>{track.title}</h1>
                <p>
                  {track.artist}
                  <i />{' '}
                  {track.key && (
                    <>
                      {track.key}
                      <i />
                    </>
                  )}{' '}
                  {Math.round(currentTempo * speed)} BPM{' '}
                  {!!track.capo && (
                    <>
                      <i /> Capo {track.capo}
                    </>
                  )}
                  {!!track.octaves && (
                    <>
                      <i /> {track.octaves > 0 ? '+' : ''}
                      {track.octaves} oct.
                    </>
                  )}
                </p>
              </div>
              <div className="track-actions">
                <button
                  className="light-btn"
                  onClick={() => {
                    pause();
                    setManaging(track.id);
                  }}
                >
                  <Settings2 size={16} />
                  Manage song
                </button>
                <button className="light-btn switch-track" onClick={library}>
                  <ListMusic size={16} />
                  Change track
                </button>
              </div>
            </div>
            <div className="workspace">
              <div className="primary-col">
                <div className="player-card card">
                  <Fretboard {...{ track, index, time: now, clock, running, ahead, setAhead }} />
                  <div className="transport">
                    <div className="time-row">
                      <span>{formatTime(now)}</span>
                      <input
                        aria-label="Song position"
                        type="range"
                        min="0"
                        max={track.duration}
                        step=".001"
                        value={now}
                        style={{ '--progress': (now / track.duration) * 100 + '%' }}
                        onChange={(e) => seek(+e.target.value)}
                      />
                      <span>{formatTime(track.duration)}</span>
                    </div>
                    <div className="transport-row">
                      <span className="state">
                        <i className={running ? 'playing' : ''} />
                        {running ? 'Playing' : now >= track.duration ? 'Finished' : 'Paused'}
                      </span>
                      <div className="play-group">
                        <button
                          className="icon-btn"
                          title="Previous note (←)"
                          aria-label="Previous note"
                          onClick={() => step(-1)}
                        >
                          <SkipBack />
                        </button>
                        <button
                          className="play-btn"
                          aria-label={running ? 'Pause' : 'Play'}
                          onClick={playPause}
                        >
                          {running ? <Pause size={21} /> : <Play size={21} />}
                        </button>
                        <button
                          className="icon-btn"
                          title="Next note (→)"
                          aria-label="Next note"
                          onClick={() => step(1)}
                        >
                          <SkipForward />
                        </button>
                      </div>
                      <button
                        className="icon-btn mixer"
                        title="Audio settings"
                        aria-label="Audio settings"
                        onClick={() => open('audio')}
                      >
                        <SlidersHorizontal size={19} />
                      </button>
                    </div>
                    {(mixChoices.length > 1 || track.backing) && (
                      <div className="mix-switch">
                        {mixChoices.length > 1 && (
                          <div className="mix-group">
                            <span>
                              <Headphones size={14} /> Play along with
                            </span>
                            <div className="seg" role="group" aria-label="Recording">
                              {mixChoices.map((role) => (
                                <button
                                  key={role}
                                  aria-pressed={heardMix === role}
                                  className={heardMix === role ? 'selected' : ''}
                                  title={MIX_HINTS[role]}
                                  onClick={() => chooseMix(role)}
                                >
                                  {MIX_NAMES[role]}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                        {track.backing && (
                          <div className="mix-group timing" role="group" aria-label="Tab timing">
                            <span title="Line the tab up with the recording. Saved with this song.">
                              <Timer size={14} /> Tab timing
                            </span>
                            {/* A mouse click leaves focus where it was, so Space still plays. */}
                            <span className="nudge" onMouseDown={(e) => e.preventDefault()}>
                              <button
                                aria-label="Tab earlier"
                                title="Move the tab 10 ms earlier, Shift-click 100 ms. Key: ["
                                onClick={(e) => nudgeTiming(e.shiftKey ? -BIG_NUDGE : -NUDGE)}
                              >
                                <Minus size={14} />
                              </button>
                              <output aria-live="polite">{timingText(track.offset)}</output>
                              <button
                                aria-label="Tab later"
                                title="Move the tab 10 ms later, Shift-click 100 ms. Key: ]"
                                onClick={(e) => nudgeTiming(e.shiftKey ? BIG_NUDGE : NUDGE)}
                              >
                                <Plus size={14} />
                              </button>
                            </span>
                            <div className="auto-sync-actions">
                              <button className="light-btn" disabled={syncBusy || !referenceAudio(track)} onClick={runAutoSync} title="Listen to the paired recording and align the tab">{syncBusy ? 'Analysing…' : 'Auto-sync'}</button>
                              {track.alignment && <button className="text-btn" disabled={syncBusy} onClick={resetAutoSync}>Reset sync</button>}
                              {track.alignment && <small className="sync-applied">Auto-synced · {mixLabels[track.alignment.role] || 'Recording'}</small>}
                              {syncMessage?.id === track.id && <small className="sync-message" role="status">{syncMessage.text}</small>}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                <Tablature {...{ track, index, time: now, seek }} />
                {track.lyrics?.lines?.length > 0 && <details className="card lyric-sheet">
                  <summary>Lyrics</summary>
                  {track.lyrics.lines.map((line, i) => <p key={i}>
                    {Number.isFinite(line.start) && <button className="text-btn" onClick={() => seek(Math.max(0, chartTime(track, line.start)))}>
                      {formatTime(line.start)}
                    </button>}{line.text}
                  </p>)}
                </details>}
                <div className="shortcuts">
                  <span>
                    <kbd>Space</kbd> Play / pause
                  </span>
                  <span>
                    <kbd>←</kbd>
                    <kbd>→</kbd> Step through notes
                  </span>
                  {mixChoices.length > 1 && (
                    <span>
                      <kbd>R</kbd> Next recording
                    </span>
                  )}
                  {track.backing && (
                    <span>
                      <kbd>[</kbd>
                      <kbd>]</kbd> Tab timing
                    </span>
                  )}
                </div>
              </div>
              <aside>
                <section className="card guide-card">
                  <div className="card-title">
                    <h2>
                      <HandIcon size={18} /> Hand guide
                    </h2>
                    {focus && (
                      <button
                        className="icon-btn"
                        aria-label="Edit current fingering"
                        title="Edit current fingering"
                        onClick={() => {
                          pause();
                          setEditNote(focus);
                        }}
                      >
                        <Pencil size={15} />
                      </button>
                    )}
                  </div>
                  <div className="hand-display">
                    <div>
                      <div className="mini-label">Current note</div>
                      <strong className="note-name">{focus ? (focus.dead ? 'Muted' : noteName(sounding(focus))) : 'Rest'}</strong>
                      <div className="hand-caption">
                        {focus ? 'String ' + focus.string + ' · Fret ' + focus.fret : 'Let the strings rest'}
                      </div>
                    </div>
                    <Hand {...handFingers(active, upcoming)} focus={focus?.finger} />
                  </div>
                  {active.length > 1 && (
                    <div className="chord-choices">
                      {active.map((n) => (
                        <button key={n.id} aria-pressed={focus === n} onClick={() => setChosenId(n.id)}>
                          {noteName(sounding(n))}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="finger-detail">
                    <b>{focus?.dead ? '×' : focus?.tap ? 'T' : focus?.finger || '○'}</b>
                    <span>
                      {focus
                        ? focus.tap
                          ? 'Picking hand'
                          : focus.finger
                            ? FINGERS[focus.finger] + ' finger'
                            : 'Open string'
                        : 'Rest'}
                    </span>
                  </div>
                  {describe(focus).length > 0 && (
                    <ul className="technique-steps" aria-label="Technique">
                      {describe(focus).map((step) => (
                        <li key={step}>
                          <Waves size={14} />
                          {step}
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="next-group">
                    <div className="mini-label">Up next</div>
                    <div className="next-notes">
                      {upcoming.length ? (
                        upcoming.map((n, i) => (
                          <React.Fragment key={n.id}>
                            {i > 0 && <ChevronRight size={12} />}
                            <button
                              title={
                                'String ' + n.string + ' · fret ' + n.fret +
                                (describe(n).length ? ' · ' + describe(n).join(' · ') : '') + ' · seek'
                              }
                              onClick={() => seek(n.start)}
                            >
                              {n.dead ? 'Mute' : noteName(sounding(n))}
                              {mark(n) && !n.dead && <small>{mark(n)}</small>}
                            </button>
                          </React.Fragment>
                        ))
                      ) : (
                        <span className="subtle">{ahead ? 'End of track' : 'Look-ahead off'}</span>
                      )}
                    </div>
                    {nextShift && (
                      <p className="shift">
                        Shift to position {nextShift.position} for {noteName(sounding(nextShift))}
                      </p>
                    )}
                  </div>
                </section>
                <section className="card controls">
                  <div className="card-title">
                    <h2>
                      <SlidersHorizontal size={18} />
                      Practice controls
                    </h2>
                  </div>
                  <div className="speed-row">
                    <label htmlFor="speed">Playback speed</label>
                    <strong>{speedText(speed)}</strong>
                  </div>
                  <input
                    id="speed"
                    type="range"
                    min=".25"
                    max="1.5"
                    step=".05"
                    value={speed}
                    style={{ '--progress': ((speed - 0.25) / 1.25) * 100 + '%' }}
                    onChange={(e) => changeRate(+e.target.value)}
                  />
                  <div className="presets">
                    {speeds.map((s) => (
                      <button
                        key={s}
                        onClick={() => changeRate(s)}
                        aria-pressed={Math.abs(speed - s) < 0.001}
                      >
                        {speedText(s)}
                      </button>
                    ))}
                  </div>
                  <div className="setting">
                    <span>
                      <Repeat2 />
                      Loop section
                    </span>
                    <Toggle label="Loop section" on={loop} change={() => applyLoop(a, b, !loop)} />
                  </div>
                  {loop && (
                    <LoopRange
                      {...{ a, b, duration: track.duration, apply: (x, y) => applyLoop(x, y, true) }}
                    />
                  )}
                  <div className="setting">
                    <span>
                      <Gauge />
                      Metronome
                    </span>
                    <Toggle
                      label="Metronome"
                      on={click}
                      change={() => {
                        player.click = !click;
                        setClick(!click);
                        player.seek(player.time);
                      }}
                    />
                  </div>
                  <div className="setting">
                    <span>
                      <Mic />
                      Listen to guitar
                    </span>
                    <button
                      className={'toggle ' + (listening ? 'on' : '')}
                      aria-checked={listening}
                      role="switch"
                      aria-label="Listen to guitar"
                      disabled={micBusy}
                      onClick={toggleMic}
                    >
                      <span />
                    </button>
                  </div>
                  {listening && (
                    <div className="mic-readout">
                      {heard === null
                        ? 'Listening for a single note…'
                        : noteName(Math.round(heard)) +
                          ' · ' +
                          (active.some((n) => !n.dead && Math.abs(sounding(n) + pitchAt(n, now) - heard) < 0.5)
                            ? 'On pitch'
                            : active.length
                              ? 'Check pitch'
                              : 'Heard')}
                    </div>
                  )}
                </section>
                <button className="audio-link" onClick={() => open('audio')}>
                  <Headphones size={17} />
                  <span>{track.backing ? 'Backing track attached' : 'Add backing track'}</span>
                  <ChevronRight size={14} />
                </button>
              </aside>
            </div>
          </>
        ) : (
          <section className="library-view">
            <div className="section-heading">
              <div className="eyebrow">
                <span className="line" />
                Practice studio
              </div>
              <h1>Track library</h1>
            </div>
            <div className="library-tools">
              <div className="library-order">
                <label className="pick">
                  <span>Show</span>
                  <select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value)}>
                    {LIBRARY_FILTERS.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label} ({counts[f.key]})
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={13} />
                </label>
                <label className="pick">
                  <span>Sort by</span>
                  <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
                    {LIBRARY_SORTS.map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={13} />
                </label>
                <button
                  className="light-btn order-btn"
                  aria-label={'Reverse order, now ' + order.ways[reversed ? 1 : 0]}
                  title={'Show ' + order.ways[reversed ? 0 : 1].toLowerCase()}
                  onClick={() => setReversed(!reversed)}
                >
                  <ArrowDownUp size={14} />
                  {order.ways[reversed ? 1 : 0]}
                </button>
              </div>
              <div className="library-find">
                <input
                  aria-label="Search tracks"
                  placeholder="Search tracks…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {!selecting && (
                  <button
                    className="light-btn"
                    disabled={!visibleTracks.length}
                    title="Select songs to delete them together. Shift-click selects a range."
                    onClick={() => setSelecting(true)}
                  >
                    <ListChecks size={15} />
                    Select
                  </button>
                )}
              </div>
            </div>
            {selecting && (
              <div className="select-bar" role="toolbar" aria-label="Selected songs">
                <span className="select-count" aria-live="polite">
                  <b>{chosen.length}</b> selected
                </span>
                <span className="select-hint">Click to pick · Shift-click for a range</span>
                <button
                  className="text-btn"
                  disabled={chosen.length === visibleTracks.length}
                  onClick={selectAll}
                >
                  Select all {visibleTracks.length}
                </button>
                <button className="text-btn" disabled={!chosen.length} onClick={() => setSelected(new Set())}>
                  Clear
                </button>
                <button className="danger-btn" disabled={!chosen.length} onClick={() => setDeleting(chosen)}>
                  <Trash2 size={15} />
                  Delete{chosen.length ? ' ' + chosen.length : ''}
                </button>
                <button className="light-btn" onClick={endSelecting}>
                  Done
                </button>
              </div>
            )}
            <FolderControls watcher={watcher} />
            <div className={'library-grid' + (selecting ? ' selecting' : '')}>
              {visibleTracks.map((t) => (
                <div className={'library-item' + (selected.has(t.id) && selecting ? ' chosen' : '')} key={t.id}>
                  <button
                    className="library-track card"
                    aria-pressed={selecting ? selected.has(t.id) : undefined}
                    // Keep Shift-click from selecting the page's text.
                    onMouseDown={(e) => e.shiftKey && e.preventDefault()}
                    onClick={(e) => clickCard(e, t)}
                  >
                    <Artwork track={t} />
                    <div>
                      <span className="mini-label">{t.kind}</span>
                      <h2>{t.title}</h2>
                      <p>{t.artist}</p>
                      <small>
                        {t.bpm} BPM <i>·</i> {formatTime(t.duration)}
                        {!!t.recordings && Object.keys(t.recordings).length > 0 && (
                          <>
                            {' '}
                            <i>·</i> {Object.keys(t.recordings).length} recording
                            {Object.keys(t.recordings).length === 1 ? '' : 's'}
                          </>
                        )}
                      </small>
                    </div>
                    {selecting ? (
                      <span className="pick-mark" aria-hidden="true">
                        {selected.has(t.id) && <Check size={14} strokeWidth={3} />}
                      </span>
                    ) : (
                      <Play size={18} />
                    )}
                  </button>
                  {!selecting && (
                    <button
                      className="icon-btn manage-btn"
                      aria-label={'Manage ' + t.title}
                      title="Manage song: tab, recordings, delete"
                      onClick={() => setManaging(t.id)}
                    >
                      <Ellipsis size={18} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {!visibleTracks.length && (
              <p className="empty">
                {tracks.length ? (
                  <>
                    No songs match.{' '}
                    <button
                      className="text-btn"
                      onClick={() => {
                        setSearch('');
                        setShow('all');
                      }}
                    >
                      Show all songs
                    </button>
                  </>
                ) : (
                  'Import a song to start your library.'
                )}
              </p>
            )}
          </section>
        )}
      </main>
      {deleting && (
        <BatchDeleteDialog
          songs={deleting}
          isBuiltIn={isStudy}
          close={() => setDeleting(null)}
          remove={async (list) => {
            await removeTracks(list);
            endSelecting();
          }}
        />
      )}
      {(dialog === 'import' || dialog === 'songhaven') && <ImportDialog
        tracks={tracks} openTrack={select}
        initialJob={dialog === 'songhaven' ? new URLSearchParams(location.search).get('songhaven') : null}
        close={() => {
          if (dialog === 'songhaven') {
            const url = new URL(location.href);
            url.searchParams.delete('songhaven');
            history.replaceState(history.state, '', url);
          }
          setDialog('');
        }} save={(t) => persist(t, true)} />}
      {dialog === 'audio' && (
        <AudioDialog
          track={track}
          setGuide={(on) => persist({ ...track, guide: on })}
          close={() => setDialog('')}
          save={persist}
        />
      )}
      {editNote && (
        <EditDialog note={editNote} track={track} close={() => setEditNote(null)} save={persist} />
      )}
      {managed && (
        <ManageDialog
          key={managed.id}
          track={managed}
          builtIn={isStudy(managed)}
          close={() => setManaging(null)}
          save={(t) => persist(t, false, managed)}
          remove={removeTrack}
        />
      )}
    </>
  );
}

// Scores with several guitar parts import their main part. This switches to
// another part of the stored score and keeps the recordings and mix.
function PartSwitch({ track, save }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <>
      <label className="part-switch" title="Switch to another part of this score">
        <select
          aria-label="Guitar part"
          value={track.part ?? 0}
          disabled={busy}
          onChange={async (e) => {
            setBusy(true);
            setError('');
            try {
              await save(await switchPart(track, +e.target.value));
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {track.parts.map((name, i) => (
            <option key={i} value={i}>
              {name}
            </option>
          ))}
        </select>
        <ChevronDown size={12} />
      </label>
      {error && (
        <span role="alert" className="error">
          {error}
        </span>
      )}
    </>
  );
}

function LoopRange({ a, b, duration, apply }) {
  const [start, setStart] = useState(+a.toFixed(3)),
    [end, setEnd] = useState(+b.toFixed(3));
  const valid =
    String(start) !== '' && String(end) !== '' && +start >= 0 && +end > +start && +end <= duration + 0.001;
  return (
    <form
      className="loop-range"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) apply(+start, Math.min(+end, duration));
      }}
    >
      <label>
        From (s)
        <input type="number" step="any" min="0" value={start} onChange={(e) => setStart(e.target.value)} />
      </label>
      <label>
        To (s)
        <input type="number" step="any" value={end} onChange={(e) => setEnd(e.target.value)} />
      </label>
      <button aria-label="Apply loop range" title="Apply loop range" disabled={!valid}>
        <Check size={16} />
      </button>
    </form>
  );
}
function AudioDialog({ track, setGuide, close, save }) {
  const [mix, setMix] = useState(track.mix || (track.backing && !track.recordings ? 'custom' : 'auto')),
    [attached, setAttached] = useState(null),
    [detached, setDetached] = useState([]),
    [offset, setOffset] = useState(track.offset || 0),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const recordings = { ...(track.recordings || (track.backing ? { custom: track.backing } : {})) };
  for (const role of detached) delete recordings[role];
  if (attached) recordings.custom = attached;
  const preferred = automaticMix(recordings);
  const file = selectedBacking(recordings, mix);
  const guide = guideOn({ ...track, backing: file });
  return (
    <Dialog title="Audio settings" close={close}>
      <div className="setting">
        <span>
          <Volume2 />
          Guitar guide
        </span>
        <Toggle
          label="Guitar guide"
          on={guide}
          change={() => setGuide(!guide).catch((e) => setError('The guide setting was not saved. ' + e.message))}
        />
      </div>
      <p className="muted guide-note">
        Synthesized notes. Off by default when a recording is attached.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await save({ ...track, recordings, mix, backing: file, offset: +offset });
            close();
          } catch (e) {
            setError(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field">
          Recording
          <select aria-label="Recording" value={mix} onChange={e => setMix(e.target.value)}>
            <option value="auto">Automatic{preferred ? ' · ' + mixLabels[preferred] : ''}</option>
            {Object.entries(mixLabels).filter(([key]) => recordings[key]).map(([key, name]) =>
              <option key={key} value={key}>{name}</option>)}
            <option value="none">No recording</option>
          </select>
        </label>
        <label className="field">
          Attach audio file
          <span className="file-pick">
            <Headphones size={17} />
            {file?.name || 'Choose an audio file'}
            <input
              type="file"
              aria-label="Backing audio file"
              accept={audioAccept}
              onChange={(e) => {
                if (e.target.files[0]) { setAttached(e.target.files[0]); setMix('custom'); }
              }}
            />
          </span>
        </label>
        {file && (
          <>
            <button
              type="button"
              className="text-btn"
              onClick={() => {
                const role = mix === 'auto' ? preferred : mix;
                setDetached([...detached, role]);
                if (role === 'custom') setAttached(null);
                setMix('none');
                setOffset(0);
              }}
            >
              Detach recording
            </button>
            <label className="field">
              Audio offset (seconds)
              <input
                required
                type="number"
                step=".01"
                value={offset}
                onChange={(e) => setOffset(e.target.value)}
              />
            </label>
            <p className="muted">
              Positive values skip into the recording, so the tab comes later. Negative values delay its start.
              Tab timing under the play button nudges this in 10 ms steps.
            </p>
          </>
        )}
        <p className="hint">
          <Headphones size={17} /> Use a Songhaven recording or an instrumental export from Karaoke Studio.
        </p>
        <button disabled={busy} className="primary full">
          {busy ? 'Saving…' : 'Done'}
        </button>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}

createRoot(document.getElementById('root')).render(<App />);
