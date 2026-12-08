import { after, chart, STANDARD } from './music.js';
import { bendCurve } from './techniques.js';
import { decodeText } from './text.js';
import { AUDIO_FILE, LYRICS_FILE, selectAudioFiles, selectedBacking } from './stems.js';
import { readLyrics } from './lyrics.js';

export const chartAccept = '.gp,.gp3,.gp4,.gp5,.gpx,.musicxml,.xml,.mxl,.tab,.txt';
const baseName = (name) => name.replace(/\.[^.]+$/, '');
const audioFile = (f) => AUDIO_FILE.test(f.name) || f.type?.startsWith('audio/');

// One string of one bar: its notes (with their column) and the tab symbols
// around them. 7b9 bends (r7 releases), 5h7 hammers on, 7p5 pulls off, 5/7 and
// 7\5 slide, a lone / or \ slides in or off, ~ adds vibrato, x is a dead note
// and <12> a natural harmonic. Bend targets are not new notes.
function readLane(text, string) {
  const notes = [];
  let prev = null,
    pending = null,
    lastEnd = -1;
  const settle = () => {
    // A slide symbol right after a note, with no note after it, slides off.
    if (pending && pending.touching && prev && (pending.sym === '/' || pending.sym === '\\'))
      prev.slide = { type: pending.sym === '/' ? 'up' : 'down' };
    pending = null;
  };
  for (const m of text.matchAll(/<\d+>|\d+|[xX]|[hpbr/\\~]/g)) {
    const token = m[0],
      col = m.index,
      touching = col === lastEnd;
    lastEnd = col + token.length;
    if (token === '~') {
      if (prev) prev.vibrato = 1;
      continue;
    }
    if (/^[hpbr/\\]$/.test(token)) {
      settle();
      pending = { sym: token, col, touching: touching && !!prev };
      continue;
    }
    const linked = pending && pending.touching && col === pending.col + 1;
    if (/^[xX]$/.test(token)) {
      settle();
      notes.push((prev = { col, string, fret: 0, dead: true }));
      continue;
    }
    const fret = Number(token.replace(/[<>]/g, ''));
    if (linked && pending.sym === 'b') {
      prev.bendTo = fret;
      pending = null;
      continue;
    }
    if (linked && pending.sym === 'r') {
      prev.release = true;
      pending = null;
      continue;
    }
    const note = { col, string, fret };
    if (token.startsWith('<')) note.harmonic = { type: 'natural' };
    if (pending) {
      if (linked && (pending.sym === 'h' || pending.sym === 'p'))
        note.legato = fret > prev.fret ? 'hammer' : 'pull';
      else if (linked && (pending.sym === '/' || pending.sym === '\\')) {
        prev.slide = { type: 'legato', semis: fret - prev.fret };
        note.legato = 'slide';
      } else if (!pending.touching && col === pending.col + 1 && (pending.sym === '/' || pending.sym === '\\'))
        note.slideIn = pending.sym === '/' ? 'below' : 'above';
      else settle();
      pending = null;
    }
    notes.push((prev = note));
  }
  settle();
  return notes;
}

export function parseAscii(text, bpm = 90, name = 'Tab study') {
  if (!Number.isFinite(bpm) || bpm < 20 || bpm > 400) throw Error('Choose a tempo between 20 and 400 BPM.');
  const rows = [];
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const m = /^\s*([A-Ga-g][#b]?)?\s*\|([0-9|\s\-hpbr/\\~xX:.<>]+)\s*$/.exec(line);
    if (m) rows.push({ label: m[1], bars: m[2].trimEnd().replace(/\|+$/, '').split(/\|+/) });
  }
  if (!rows.length || rows.length % 6)
    throw Error('Use six aligned tab lines per system, from high e to low E, with a | before the frets.');
  const notes = [];
  let measure = 0;
  const sec = 60 / bpm;
  for (let i = 0; i < rows.length; i += 6) {
    const group = rows.slice(i, i + 6);
    if (group.some((r, s) => r.label && r.label.toUpperCase() !== ['E', 'B', 'G', 'D', 'A', 'E'][s]))
      throw Error('ASCII tab uses standard tuning in high-e to low-E order.');
    if (group.some((r) => r.bars.length !== group[0].bars.length))
      throw Error('Align the bar lines on all six strings.');
    for (let b = 0; b < group[0].bars.length; b++, measure++) {
      const width = Math.max(...group.map((r) => r.bars[b].length), 1);
      const attacks = group.flatMap((row, s) => readLane(row.bars[b], s + 1));
      const columns = [...new Set(attacks.map((n) => n.col))].sort((a, b) => a - b);
      for (const { col, bendTo, release, ...n } of attacks) {
        const next = columns[after(columns, col, (x) => x)] ?? width;
        const start = (measure + col / width) * 4 * sec,
          end = (measure + next / width) * 4 * sec;
        if (bendTo > n.fret) n.bend = bendCurve(start, end, bendTo - n.fret, { release });
        notes.push({ ...n, start, end });
      }
    }
  }
  return chart({ title: name, bpm, notes, duration: measure * 4 * sec, kind: 'ASCII tab' });
}

// Singing's UltraStar timing convention: quarter-beat ticks, millisecond GAP,
// singer-relative line breaks, and pitch 0 = middle C.
export function ultraStar(text, name) {
  const meta = {};
  const parts = new Map();
  let singer = 1;
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (line === 'E') break;
    if (line.startsWith('#')) {
      const m = /^#([^:]+):(.*)$/.exec(line);
      if (m) meta[m[1].trim().toUpperCase()] = m[2].trim();
      continue;
    }
    const p = /^P\s*([123])$/.exec(line);
    if (p) {
      singer = Number(p[1]);
      continue;
    }
    if (!parts.has(singer)) parts.set(singer, { rel: 0, pitched: [] });
    const part = parts.get(singer);
    const lineBreak = /^-\s+(-?\d+)(?:\s+(-?\d+))?/.exec(line);
    if (lineBreak && /^(yes|true|1)$/i.test(meta.RELATIVE)) part.rel += Number(lineBreak[2] ?? lineBreak[1]);
    const m = /^[:*]\s+(-?\d+)\s+(\d+)\s+(-?\d+)/.exec(line);
    if (m)
      part.pitched.push({ tick: Number(m[1]) + part.rel, length: Number(m[2]), midi: 60 + Number(m[3]) });
  }
  const bpm = Number(meta.BPM?.replace(',', '.'));
  if (!Number.isFinite(bpm) || bpm <= 0) throw Error('This UltraStar chart needs a positive #BPM header.');
  const gap = Number(meta.GAP?.replace(',', '.') || 0) / 1000;
  const sec = (tick) => Math.max(0, gap + (tick * 60) / (4 * bpm));
  const shared = parts.get(3)?.pitched || [];
  const voices = [1, 2].filter((k) => parts.get(k)?.pitched.length);
  if (!voices.length && shared.length) voices.push(3);
  if (!voices.length) throw Error('This chart has no pitched melody notes.');
  return {
    title: meta.TITLE || name,
    artist: meta.ARTIST,
    audio: meta.AUDIO || meta.MP3,
    instrumental: meta.INSTRUMENTAL,
    vocals: meta.VOCALS,
    parts: voices.map((k) => {
      const pitched = [...(parts.get(k)?.pitched || []), ...(k === 3 ? [] : shared)];
      const low = pitched.reduce((v, n) => Math.min(v, n.midi), Infinity);
      const high = pitched.reduce((v, n) => Math.max(v, n.midi), -Infinity);
      const octaves = high > 88 ? Math.floor((88 - high) / 12) : low < 40 ? Math.ceil((40 - low) / 12) : 0;
      return {
        name: meta['DUETSINGERP' + k] || 'Melody ' + k,
        octaves,
        build: () =>
          chart({
            title: meta.TITLE || name,
            artist: meta.ARTIST,
            bpm,
            kind: 'Vocal melody',
            octaves,
            notes: pitched
              .map((n) => ({ start: sec(n.tick), end: sec(n.tick + n.length), midi: n.midi + octaves * 12 }))
              .filter((n) => n.end > n.start)
          })
      };
    })
  };
}

export async function readImport(files) {
  const documents = files.filter((f) => !audioFile(f));
  const explicitScores = documents.filter(f => !LYRICS_FILE.test(f.name));
  const texts = documents.filter(f => /\.txt$/i.test(f.name));
  const asciiScores = [];
  if (documents.length > 1) {
    for (const f of texts) {
      if (/^\s*(?:[a-g][#b]?)?\s*\|[-0-9x<>]/im.test(decodeText(await f.arrayBuffer()))) asciiScores.push(f);
    }
  }
  const scores = explicitScores.length || asciiScores.length ? [...explicitScores, ...asciiScores] : texts;
  if (scores.length !== 1)
    throw Error('Choose one chart together with its recordings and optional lyrics.');
  const file = scores[0];
  const name = baseName(file.name);
  const bytes = new Uint8Array(await file.arrayBuffer());
  let result;
  if (/\.(txt|tab)$/i.test(file.name)) {
    const text = decodeText(bytes);
    if (/^#BPM\s*:/im.test(text)) result = ultraStar(text, name);
    else
      result = {
        title: name,
        ascii: true,
        parts: [{ name: 'Guitar', build: (bpm) => parseAscii(text, bpm, name) }]
      };
  } else {
    const { readScore } = await import('./score.js');
    result = readScore(bytes, name);
  }
  const companion = documents.find(f => f !== file && LYRICS_FILE.test(f.name));
  const lyrics = companion ? await readLyrics(companion) : /\.txt$/i.test(file.name) && !result.ascii ? await readLyrics(file) : null;
  const roles = selectAudioFiles(files, { ...result, ...lyrics?.meta });
  const recordings = Object.fromEntries(Object.entries(roles).filter(([, f]) => f));
  // The score file stays with the track so another part can be built later.
  return { main: 0, ...result, source: file, recordings, backing: selectedBacking(recordings), lyrics };
}

// The track fields that come from one part of a read score. The title is left
// to the caller, which may take it from the filename.
export function partFields(parsed, part, bpm) {
  const { title, ...arrangement } = parsed.parts[part].build(bpm);
  return { ...arrangement, part, parts: parsed.parts.map((p) => p.name), source: parsed.source };
}
// Rebuild a saved track from another part of its stored score. Recordings,
// mix, lyrics and offset stay; fingering edits belong to the old part.
export async function switchPart(track, part) {
  const parsed = await readImport([track.source]);
  if (!parsed.parts[part]) throw Error('This part is no longer in the score.');
  const { artist, ...fields } = partFields(parsed, part, track.bpm);
  return {
    ...track,
    ...fields,
    ...(track.folder && { folder: { ...track.folder, part, partName: parsed.parts[part].name } })
  };
}
