import { decodeMono } from './audioFeatures.js';
import { referenceAudio } from './alignment.js';
import { readImport } from './imports.js';

// A separated guitar recording contains every guitar, not just the selected part.
export async function alignmentNotes(track) {
  if (!track.source || (track.parts?.length || 0) < 2 || track.kind === 'Vocal melody') return { notes: track.notes, scope: 'part' };
  try {
    const parsed = await readImport([track.source]);
    const charts = parsed.parts.map(part => part.build(track.bpm));
    if (charts.length < 2 || charts.some(chart => Math.abs(chart.duration - track.duration) > 0.1)) return { notes: track.notes, scope: 'part' };
    return { notes: charts.flatMap(chart => chart.notes).sort((a,b) => a.start-b.start), scope: 'score' };
  } catch {
    return { notes: track.notes, scope: 'part' };
  }
}

// Identify the musical content independently of fingering and playback mix.
export function alignmentKey(track, scope = 'part') {
  const ref = referenceAudio(track);
  const source = track.source;
  const chart = scope === 'score' && source ? [source.name, source.size, source.lastModified, track.folder?.scoreId] :
    [track.part, track.kind, track.notes.map(n => [n.start, n.end, n.midi, n.harmonic?.midi, !!n.dead])];
  return JSON.stringify([chart, track.duration,
    ref && [ref.role, ref.file.name, ref.file.size, ref.file.lastModified, track.folder?.stamps?.[ref.role]],
    track.folder?.jobId]);
}

export async function autoSync(track, onProgress = () => {}) {
  const ref = referenceAudio(track);
  if (!ref) return { confident: false, reason: 'Add a recording that contains the written part.' };
  onProgress('Preparing the score and recording…');
  const { notes, scope } = await alignmentNotes(track);
  const samples = await decodeMono(ref.file);
  const result = await new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./alignment.worker.js', import.meta.url), { type: 'module' });
    function finish(callback, value) { worker.terminate(); callback(value); }
    worker.onmessage = ({ data }) => {
      if (data.progress) onProgress(data.progress);
      else if (data.error) finish(reject, Error(data.error));
      else finish(resolve, data.result);
    };
    worker.onerror = event => finish(reject, Error(event.message || 'Audio analysis failed.'));
    worker.onmessageerror = () => finish(reject, Error('Could not read the analysis result.'));
    try { worker.postMessage({ samples, notes, duration: track.duration }, [samples.buffer]); }
    catch (error) { finish(reject, error); }
  });
  return { ...result, role: ref.role, scope };
}
