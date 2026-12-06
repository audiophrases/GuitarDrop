import path from 'node:path';
import { readFile, realpath, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { chartMatches } from './chartMatching.js';

const root = fileURLToPath(new URL('../../songhaven/', import.meta.url));
const types = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.webm': 'audio/webm'
};
export function pairedJobs(charts, jobs) {
  const result = new Map();
  for (const job of jobs) {
    if (job.status !== 'completed' || job.archived || !job.authorized || !job.filename) continue;
    const match =
      charts.find((c) => c.id === job.chartId) ||
      (!job.chartOptOut && charts.find((c) => chartMatches(c, job)));
    if (match) result.set(match.id, job);
  }
  return result;
}
const json = (res, code, body) => {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
};
async function route(req, res) {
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
  if (req.method !== 'GET' || req.headers['x-guitardrop'] !== 'library')
    return json(res, 403, { error: 'Open the Songhaven picker in GuitarDrop.' });
  let library;
  try {
    library = JSON.parse(await readFile(path.join(root, 'data', 'library.json'), 'utf8'));
  } catch {
    return json(res, 404, {
      error: 'Songhaven’s local library is unavailable. Use Choose files to import an exported chart.'
    });
  }
  const charts = library.charts || [];
  const paired = pairedJobs(charts, library.jobs || []);
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/')
    return json(
      res,
      200,
      charts.map((c) => ({ id: c.id, title: c.title, artist: c.artist, paired: paired.has(c.id) }))
    );
  const match = /^\/([\w-]+)\/(chart|audio)$/.exec(url.pathname);
  const c = match && charts.find((c) => c.id === match[1]);
  if (!c) return json(res, 404, { error: 'Chart unavailable.' });
  if (match[2] === 'chart') return json(res, 200, { text: c.text });
  const filename = paired.get(c.id)?.filename;
  if (!filename || path.basename(filename) !== filename || !types[path.extname(filename).toLowerCase()])
    return json(res, 404, { error: 'Paired audio unavailable.' });
  const dir = await realpath(path.join(root, 'downloads'));
  const file = await realpath(path.join(dir, filename));
  if (path.dirname(file) !== dir) return json(res, 404, { error: 'Paired audio unavailable.' });
  const info = await stat(file);
  if (!info.isFile()) return json(res, 404, { error: 'Recording unavailable.' });
  res.setHeader('Content-Type', types[path.extname(file).toLowerCase()]);
  res.setHeader('Content-Length', info.size);
  res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(filename));
  await pipeline(createReadStream(file), res);
}
export function localLibrary(server) {
  server.middlewares.use('/api/songhaven', (req, res) => {
    route(req, res).catch(() => {
      if (!res.headersSent)
        json(res, 404, {
          error: 'Recording unavailable. Import the chart on its own or select a local backing file.'
        });
      else res.destroy();
    });
  });
}
