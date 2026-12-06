import { after, chart, STANDARD } from './music.js';
import { decodeText } from './text.js';
import { AUDIO_FILE, selectAudioFiles } from './stems.js';

export const chartAccept = '.gp,.gp3,.gp4,.gp5,.gpx,.musicxml,.xml,.mxl,.tab,.txt';
const baseName = (name) => name.replace(/\.[^.]+$/, '');
const audioFile = (f) => AUDIO_FILE.test(f.name) || f.type?.startsWith('audio/');

export function parseAscii(text, bpm = 90, name = 'Tab study') {
  if (!Number.isFinite(bpm) || bpm < 20 || bpm > 400) throw Error('Choose a tempo between 20 and 400 BPM.');
  const rows = [];
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const m = /^\s*([A-Ga-g][#b]?)?\s*\|([0-9|\s\-hpbr/\\~xX:.]+)\s*$/.exec(line);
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
      const attacks = [];
      group.forEach((row, s) => {
        for (const match of row.bars[b].matchAll(/\d+/g)) {
          attacks.push({ col: match.index, string: s + 1, fret: Number(match[0]) });
        }
      });
      const columns = [...new Set(attacks.map((n) => n.col))].sort((a, b) => a - b);
      for (const n of attacks) {
        const next = columns[after(columns, n.col, (x) => x)] ?? width;
        notes.push({
          string: n.string,
          fret: n.fret,
          start: (measure + n.col / width) * 4 * sec,
          end: (measure + next / width) * 4 * sec
        });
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
  const scores = files.filter((f) => !audioFile(f));
  if (scores.length !== 1)
    throw Error('Choose one chart. You can include its recording and karaoke stem in the same selection.');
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
  const stems = selectAudioFiles(files, result);
  return { ...result, backing: stems.noGuitar || stems.karaoke || stems.audio || stems.guitar || null };
}
