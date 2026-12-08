import path from 'node:path';
import { readFile, realpath, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { chartMatches } from './chartMatching.js';
import { folderLibrary } from './folderLibrary.js';

const root = fileURLToPath(new URL('../../songhaven/', import.meta.url));
const types = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.weba': 'audio/webm',
  '.opus': 'audio/ogg',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.webm': 'audio/webm'
};
export function availableJob(job) {
  return job.status === 'completed' && !job.archived && job.authorized && job.filename;
}
function availableTab(job) {
  return availableJob(job) && /^[a-f\d-]{36}\.(?:gp[345x]?|musicxml|mxl|xml|tab|txt)$/i.test(job.guitarTab?.file || '');
}
export function pairedChart(charts, job) {
  return charts.find(c => c.id === job.chartId) ||
    (!job.chartOptOut && charts.find(c => chartMatches(c, job)));
}
export function pairedJobs(charts, jobs) {
  const result = new Map();
  for (const job of jobs) {
    if (!availableJob(job)) continue;
    const match = pairedChart(charts, job);
    if (match) result.set(match.id, job);
  }
  return result;
}
const json = (res, code, body) => {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
};
async function route(req, res, libraryRoot, watched) {
  res.setHeader('Cache-Control', 'no-store');
  const host = req.headers.host;
  if (
    !/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host || '') ||
    req.headers['sec-fetch-site'] === 'cross-site' ||
    (req.headers.origin &&
      req.headers.origin !== 'http://' + host &&
      req.headers.origin !== 'https://' + host)
  )
    return json(res, 403, { error: 'Open GuitarDrop on localhost to use Songhaven.' });
  const url = new URL(req.url, 'http://localhost');
  const method = url.pathname === '/watch/folder/choose' ? 'POST' : 'GET';
  if (req.method !== method || req.headers['x-guitardrop'] !== 'library')
    return json(res, 403, { error: 'Open the Songhaven picker in GuitarDrop.' });
  if (url.pathname === '/watch/folder' || url.pathname.startsWith('/watch/folder/'))
    return watched(url.pathname, [], false, res, json);
  let library;
  try {
    library = JSON.parse(await readFile(path.join(libraryRoot, 'data', 'library.json'), 'utf8'));
  } catch {
    if (url.pathname.startsWith('/watch')) library = { unavailable: true };
    else return json(res, 404, {
      error: 'Songhaven’s local library is unavailable. Use Choose files to import an exported chart.'
    });
  }
  const charts = library.charts || [];
  const jobs = library.jobs || [];
  const paired = pairedJobs(charts, jobs);
  const tabJobs = jobs.filter(availableTab);
  const downloads = path.join(libraryRoot, 'downloads');
  if (url.pathname === '/watch' || url.pathname.startsWith('/watch/')) {
    const active = jobs.filter(availableJob).map(job => ({ ...job, chart: pairedChart(charts, job) }));
    return watched(url.pathname, active, library.unavailable, res, json);
  }
  if (url.pathname === '/')
    return json(
      res,
      200,
      [
        ...tabJobs.map(j => ({ id: j.id, title: j.title, artist: j.artist, kind: 'tab', paired: true,
          extension: path.extname(j.guitarTab.file) })),
        ...charts.map(c => ({ id: c.id, title: c.title, artist: c.artist, kind: 'melody', paired: paired.has(c.id),
          jobId: paired.get(c.id)?.id }))
      ]
    );
  const jobMatch = /^\/jobs\/([\w-]+)\/(tab|audio)$/.exec(url.pathname);
  if (jobMatch) {
    const job = tabJobs.find(j => j.id === jobMatch[1]);
    if (!job) return json(res, 404, { error: 'Guitar tab unavailable.' });
    if (jobMatch[2] === 'tab') return sendFile(res, path.join(downloads, 'guitar-tabs'), job.guitarTab.file, 'application/octet-stream');
    return sendAudio(res, downloads, job.filename);
  }
  const match = /^\/([\w-]+)\/(chart|audio)$/.exec(url.pathname);
  const c = match && charts.find((c) => c.id === match[1]);
  if (!c) return json(res, 404, { error: 'Chart unavailable.' });
  if (match[2] === 'chart') return json(res, 200, { text: c.text });
  return sendAudio(res, downloads, paired.get(c.id)?.filename);
}
function sendAudio(res, downloads, filename) {
  const type = filename && types[path.extname(filename).toLowerCase()];
  if (!type || path.basename(filename) !== filename)
    return json(res, 404, { error: 'Paired audio unavailable.' });
  return sendFile(res, downloads, filename, type);
}
async function sendFile(res, directory, filename, type) {
  const dir = await realpath(directory);
  const file = await realpath(path.join(dir, filename));
  if (path.dirname(file) !== dir) return json(res, 404, { error: 'Paired audio unavailable.' });
  const info = await stat(file);
  if (!info.isFile()) return json(res, 404, { error: 'Recording unavailable.' });
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Length', info.size);
  res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(filename));
  await pipeline(createReadStream(file), res);
}
export function localLibrary(server, libraryRoot = root, tabFolder, preferences) {
  const watched = folderLibrary(libraryRoot, tabFolder, types, preferences);
  server.middlewares.use('/api/songhaven', (req, res) => {
    route(req, res, libraryRoot, watched).catch(() => {
      if (!res.headersSent)
        json(res, 404, {
          error: 'Recording unavailable. Import the chart on its own or select a local backing file.'
        });
      else res.destroy();
    });
  });
}
