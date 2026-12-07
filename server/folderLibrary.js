import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { open, readdir, realpath, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { AUDIO_FILE, LYRICS_FILE, describeFile } from '../src/stems.js';
import { decodeText } from '../src/text.js';

const scoreFile = /\.(gp[345x]?|musicxml|mxl|tab)$/i;
const hash = value => createHash('sha256').update(value).digest('hex');
const normalize = name => name.normalize('NFC').toLowerCase();
const base = name => name.slice(0, -path.extname(name).length);
const stamp = info => info.size + '-' + info.mtimeMs;
const lyricsOrder = ['.txt', '.lrc', '.vtt', '.srt'];

function mediaIndex(entries) {
  const groups = new Map(), names = new Map();
  for (const entry of entries) {
    if (!entry.isFile() || (!AUDIO_FILE.test(entry.name) && !LYRICS_FILE.test(entry.name))) continue;
    const { key, role } = describeFile(entry);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ entry, role });
    names.set(normalize(entry.name), entry);
  }
  return { groups, names };
}

// Only advertise companions of a score or a completed Songhaven recording.
// The browser uses opaque IDs. No request accepts a filesystem path.
export function folderLibrary(libraryRoot, tabFolder = process.env.GUITARDROP_TABS_DIR || path.join(os.homedir(), 'Downloads'), audioTypes) {
  const songFolder = path.join(libraryRoot, 'downloads');
  let published = new Map();
  const picked = new Map();
  return async function handle(route, jobs, unavailable, res, json) {
    const single = /^\/watch\/song\/([\w-]+)$/.exec(route);
    if (route !== '/watch' && !single) {
      const id = route.slice('/watch/'.length);
      const item = published.get(id) || picked.get(id);
      const job = item?.jobId && jobs.find(j => j.id === item.jobId && j.filename === item.original);
      if (!item || (item.jobId && !job)) return json(res, 404, { error: 'Song file unavailable.' });
      if (item.chartId) {
        if (job.chart?.id !== item.chartId || hash(job.chart.text) !== item.stamp)
          return json(res, 409, { error: 'Lyrics changed. Scan again.' });
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.end(job.chart.text);
      }
      const [directory, actual] = await Promise.all([realpath(item.root), realpath(item.path)]);
      const relative = path.relative(directory, actual);
      if (relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative) ||
          relative !== path.relative(item.root, item.path))
        return json(res, 404, { error: 'Song file unavailable.' });
      const handle = await open(actual, 'r');
      try {
        const info = await handle.stat();
        if (!info.isFile() || stamp(info) !== item.stamp)
          return json(res, 409, { error: 'File changed. Scan again.' });
        res.setHeader('Content-Type', audioTypes[path.extname(actual).toLowerCase()] || 'application/octet-stream');
        res.setHeader('Content-Length', info.size);
        await pipeline(handle.createReadStream({ autoClose: false }), res);
      } finally { await handle.close(); }
      return;
    }

    const files = new Map(), tabs = [], songs = [], warnings = [];
    if (unavailable) warnings.push('SongHaven library unavailable. Tabs can still be imported.');
    async function asset(root, directory, entry, job) {
      const filename = path.join(directory, entry.name);
      const info = await stat(filename);
      const version = stamp(info);
      const id = hash([filename, job?.id, version].join('|'));
      files.set(id, { root, path: filename, stamp: version, jobId: job?.id, original: job?.filename });
      return { id, name: entry.name, size: info.size };
    }
    async function companions(root, directory, index, key, job) {
      const found = {};
      for (const { entry, role } of index.groups.get(key) || []) {
        if (job && role === 'audio' && entry.name !== job.filename) continue;
        if (found[role]) {
          if (role !== 'lyrics' || lyricsOrder.indexOf(path.extname(entry.name).toLowerCase()) >=
              lyricsOrder.indexOf(path.extname(found.lyrics.name).toLowerCase())) continue;
        }
        found[role] = await asset(root, directory, entry, job);
      }
      // UltraStar exports can explicitly name differently titled audio files.
      if (!job && found.lyrics?.name.toLowerCase().endsWith('.txt')) {
        const handle = await open(path.join(directory, found.lyrics.name), 'r');
        let header;
        try {
          const buffer = Buffer.alloc(8192);
          const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
          header = decodeText(buffer.subarray(0, bytesRead));
        } finally { await handle.close(); }
        for (const [role, label] of [['audio', 'AUDIO|MP3'], ['karaoke', 'INSTRUMENTAL'], ['vocals', 'VOCALS']]) {
          const name = new RegExp('^#(?:' + label + '):(.+)$', 'im').exec(header)?.[1].trim().replace(/^\.\//, '');
          const entry = name && AUDIO_FILE.test(name) && index.names.get(normalize(name));
          if (entry) found[role] = await asset(root, directory, entry);
        }
      }
      return found;
    }

    async function scan(directory) {
      const entries = (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
      const index = mediaIndex(entries);
      for (const entry of entries) {
        const filename = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          await scan(filename).catch(() => warnings.push('Could not read ' + path.relative(tabFolder, filename)));
        } else if (entry.isFile() && scoreFile.test(entry.name)) {
          try {
            const score = await asset(tabFolder, directory, entry);
            const media = await companions(tabFolder, directory, index, normalize(base(entry.name)));
            tabs.push({ id: hash(filename), score, files: media });
          } catch {
            warnings.push('Could not read the files for ' + entry.name);
          }
        }
      }
    }
    if (single) {
      jobs = jobs.filter(j => j.id === single[1]);
      if (!jobs.length) return json(res, 404, { error: 'SongHaven recording unavailable.' });
    } else await scan(tabFolder).catch(() => warnings.push('Could not read the tabs folder: ' + tabFolder));
    const entries = await readdir(songFolder, { withFileTypes: true }).catch(() => []);
    const index = mediaIndex(entries);
    for (const job of jobs) {
      let media;
      try {
        media = await companions(songFolder, songFolder, index, normalize(base(job.filename)), job);
        const original = index.names.get(normalize(job.filename));
        if (original && !media.audio && AUDIO_FILE.test(original.name))
          media.audio = await asset(songFolder, songFolder, original, job);
      } catch {
        warnings.push('Could not read the recording for ' + job.title);
        continue;
      }
      if (job.chart?.text) {
        const version = hash(job.chart.text);
        const id = hash([job.id, job.chart.id, version].join('|'));
        files.set(id, { jobId: job.id, original: job.filename, chartId: job.chart.id, stamp: version });
        media.lyrics = { id, name: job.title + '.txt', size: Buffer.byteLength(job.chart.text) };
      }
      songs.push({ id: job.id, artist: job.artist, title: job.title, filename: job.filename, files: media });
    }
    if (single) {
      if (!songs.length) return json(res, 404, { error: 'SongHaven recording unavailable.' });
      for (const [id, file] of picked) if (file.jobId === single[1]) picked.delete(id);
      for (const [id, file] of files) picked.set(id, file);
      return json(res, 200, songs[0]);
    }
    published = files;
    return json(res, 200, { folder: tabFolder, tabs, songs, warnings });
  };
}
