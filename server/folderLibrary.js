import path from 'node:path';
import { createHash } from 'node:crypto';
import { open, readdir, realpath, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { AUDIO_FILE } from '../src/stems.js';
import { decodeText } from '../src/text.js';
import { mediaIndex, songsInDirectory } from '../src/songFiles.js';
import { songsFolder } from './songsFolder.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const normalize = name => name.normalize('NFC').toLowerCase();
const base = name => name.slice(0, -path.extname(name).length);
const stamp = info => info.size + '-' + info.mtimeMs;

// Only advertise companions of a score or a completed Songhaven recording.
// The browser uses opaque IDs. No request accepts a filesystem path.
export function folderLibrary(libraryRoot, defaultFolder, audioTypes, preferences) {
  const songFolder = path.join(libraryRoot, 'downloads');
  const folders = songsFolder(defaultFolder, preferences);
  let published = new Map(), browsed = new Map();
  let revision = 0, chooserOpen = false;
  const picked = new Map();
  return async function handle(route, jobs, unavailable, res, json) {
    const single = /^\/watch\/song\/([\w-]+)$/.exec(route);
    const change = route === '/watch/folder/choose';
    const browse = route === '/watch/folder' || change;
    if (change) {
      if (!folders.canChoose) return json(res, 400, { error: 'Use the browser folder picker on this device.' });
      if (chooserOpen) return json(res, 409, { error: 'The songs folder picker is already open.' });
      chooserOpen = true;
      try {
        if (!await folders.choose()) return json(res, 200, { cancelled: true });
      } catch {
        return json(res, 500, { error: 'Could not change the songs folder. Check that the folder is accessible and try again.' });
      } finally {
        chooserOpen = false;
      }
      revision++;
      published.clear();
      browsed.clear();
    }
    if (route !== '/watch' && !single && !browse) {
      const local = route.startsWith('/watch/folder/');
      const id = route.slice(local ? '/watch/folder/'.length : '/watch/'.length);
      const item = local ? browsed.get(id) : published.get(id) || picked.get(id);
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

    const started = revision;
    const tabFolder = single ? null : await folders.current();
    const files = new Map(), tabs = [], songs = [], warnings = [], folderWarnings = [];
    if (unavailable) warnings.push('SongHaven library unavailable. Tabs can still be imported.');
    async function asset(root, directory, entry, job) {
      const filename = path.join(directory, entry.name);
      const info = await stat(filename);
      const version = stamp(info);
      const id = hash([filename, job?.id, version].join('|'));
      files.set(id, { root, path: filename, stamp: version, jobId: job?.id, original: job?.filename });
      return { id, name: entry.name, size: info.size };
    }
    async function companions(root, directory, roles, job) {
      const found = {};
      for (const [role, entry] of Object.entries(roles)) {
        found[role] = await asset(root, directory, entry, job);
      }
      return found;
    }

    async function scan(directory) {
      const entries = (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
      const rows = await songsInDirectory(entries.filter(entry => entry.isFile()), async entry => {
        try {
          const handle = await open(path.join(directory, entry.name), 'r');
          try {
            const buffer = Buffer.alloc(16384);
            const { bytesRead } = await handle.read(buffer);
            return decodeText(buffer.subarray(0, bytesRead));
          } finally { await handle.close(); }
        } catch {
          folderWarnings.push('Could not read ' + entry.name);
          return '';
        }
      });
      for (const row of rows) {
        try {
          const score = await asset(tabFolder, directory, row.score);
          const media = await companions(tabFolder, directory, row.files);
          tabs.push({ id: hash(path.join(directory, score.name)), score, files: media,
            kind: row.kind, directory: path.relative(tabFolder, directory) });
        } catch {
          folderWarnings.push('Could not read the files for ' + row.score.name);
        }
      }
      for (const entry of entries.filter(entry => entry.isDirectory())) {
        const sub = path.join(directory, entry.name);
        await scan(sub).catch(() => folderWarnings.push('Could not read ' + path.relative(tabFolder, sub)));
      }
    }
    if (single) {
      jobs = jobs.filter(j => j.id === single[1]);
      if (!jobs.length) return json(res, 404, { error: 'SongHaven recording unavailable.' });
    } else await scan(tabFolder).catch(() => folderWarnings.push('Could not open ' + tabFolder + '. Choose another folder or select files.'));
    if (browse) {
      if (started !== revision) return json(res, 409, { error: 'The songs folder changed. Reopen Import song.' });
      browsed = files;
      return json(res, 200, { folder: tabFolder, tabs, warnings: folderWarnings, canChooseFolder: folders.canChoose });
    }
    const entries = await readdir(songFolder, { withFileTypes: true }).catch(() => []);
    const index = mediaIndex(entries.filter(entry => entry.isFile()));
    for (const job of jobs) {
      let media;
      try {
        const roles = { ...index.groups.get(normalize(base(job.filename))) };
        delete roles.audio;
        const original = index.names.get(normalize(job.filename));
        if (original && AUDIO_FILE.test(original.name)) roles.audio = original;
        media = await companions(songFolder, songFolder, roles, job);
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
    if (started !== revision) return json(res, 409, { error: 'The songs folder changed. Scan again.' });
    published = files;
    return json(res, 200, { folder: tabFolder, tabs, songs, warnings: [...folderWarnings, ...warnings] });
  };
}
