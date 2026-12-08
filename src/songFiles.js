import { AUDIO_FILE, LYRICS_FILE, describeFile, filePath } from './stems.js';
import { decodeText } from './text.js';

const scoreFile = /\.(gp[345x]?|musicxml|xml|mxl|tab)$/i;
const lyricFormats = ['txt', 'lrc', 'vtt', 'srt'];
const normalize = name => name.normalize('NFC').toLowerCase();
const basename = name => name.replace(/\.[^.]+$/, '');
const extension = name => name.split('.').pop().toLowerCase();

// Each index covers one directory, even when two subfolders contain the same song.
export function mediaIndex(entries) {
  const groups = new Map(), names = new Map();
  for (const file of entries) {
    if (!AUDIO_FILE.test(file.name) && !LYRICS_FILE.test(file.name)) continue;
    const { key, role } = describeFile({ name: file.name });
    names.set(normalize(file.name), file);
    if (!groups.has(key)) groups.set(key, {});
    const roles = groups.get(key);
    if (!roles[role] || (role === 'lyrics' &&
        lyricFormats.indexOf(extension(file.name)) < lyricFormats.indexOf(extension(roles.lyrics.name))))
      roles[role] = file;
  }
  return { groups, names };
}

export async function songsInDirectory(entries, readHeader) {
  const { groups, names } = mediaIndex(entries);
  const scores = entries.filter(file => scoreFile.test(file.name));
  const scoreNames = new Set(scores.map(file => normalize(basename(file.name))));
  const headers = new Map();
  for (const file of entries.filter(f => /\.txt$/i.test(f.name))) {
    const header = await readHeader(file);
    headers.set(file, header);
    if (!scoreNames.has(normalize(basename(file.name))) &&
        (/^#BPM\s*:/im.test(header) || /^\s*(?:[a-g][#b]?)?\s*\|\s*[-0-9x<>]/im.test(header)))
      scores.push(file);
  }
  return scores.map(score => {
    const files = { ...groups.get(normalize(basename(score.name))) };
    const header = headers.get(files.lyrics);
    if (header) {
      for (const [role, tag] of [['audio', 'AUDIO|MP3'], ['karaoke', 'INSTRUMENTAL'], ['vocals', 'VOCALS']]) {
        const name = new RegExp('^#(?:' + tag + '):(.+)$', 'im').exec(header)?.[1].trim().replace(/^\.\//, '');
        if (name && AUDIO_FILE.test(name) && names.has(normalize(name))) files[role] = names.get(normalize(name));
      }
    }
    if (files.lyrics === score) delete files.lyrics;
    const kind = /^#BPM\s*:/im.test(headers.get(score) || '') ? 'Vocal melody' : 'Guitar tab';
    return { score, files, kind };
  });
}

// Song list filters: every chart, guitar tabs only, or complete songs whose
// tab comes with the No Guitar, Original and Guitar Only recordings.
const COMPLETE = ['noGuitar', 'audio', 'guitar'];
export const showsRow = (row, filter) =>
  filter === 'all' || (row.kind === 'Guitar tab' && (filter === 'tab' || COMPLETE.every(role => row.files[role])));

export async function songsFromSelection(files) {
  const directories = new Map();
  for (const file of files) {
    const path = filePath(file);
    const directory = path.slice(0, path.lastIndexOf('/') + 1);
    if (!directories.has(directory)) directories.set(directory, []);
    directories.get(directory).push(file);
  }
  const songs = [];
  for (const [directory, entries] of directories) {
    const rows = await songsInDirectory(entries, async file => decodeText(await file.slice(0, 16384).arrayBuffer()));
    songs.push(...rows.map(row => ({ ...row, id: filePath(row.score), directory: directory.split('/').slice(1, -1).join('/') })));
  }
  return songs;
}
