import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { localLibrary } from '../server/songhaven.js';

test('the picker serves a job’s tab and recording without an UltraStar chart', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'guitardrop-picker-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const tab = '00000000-0000-4000-8000-000000000001.gp';
  const job = { id: 'song', title: 'My song', artist: 'Player', status: 'completed', authorized: true,
    filename: 'audio.mp3', chartOptOut: true, guitarTab: { file: tab } };
  await mkdir(path.join(root, 'downloads', 'guitar-tabs'), { recursive: true });
  await mkdir(path.join(root, 'data'));
  const bytes = Buffer.from([80, 75, 3, 4, 0, 255]);
  await writeFile(path.join(root, 'downloads', 'guitar-tabs', tab), bytes);
  await writeFile(path.join(root, 'downloads', 'audio.mp3'), 'audio');
  await writeFile(path.join(root, 'data', 'library.json'), JSON.stringify({ jobs: [
    job, { ...job, id: 'archived', archived: true }, { ...job, id: 'failed', status: 'failed' },
    { ...job, id: 'unconfirmed', authorized: false }, { ...job, id: 'old', guitarTab: undefined }
  ] }));
  let handler;
  localLibrary({ middlewares: { use(prefix, fn) { handler = fn; } } }, root);
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const get = route => fetch('http://127.0.0.1:' + server.address().port + route, { headers: { 'X-GuitarDrop': 'library' } });
  const rows = await (await get('/')).json();
  assert.deepEqual(rows.map(row => [row.id, row.kind, row.extension, row.paired]), [['song', 'tab', '.gp', true]]);
  assert.deepEqual(Buffer.from(await (await get('/jobs/song/tab')).arrayBuffer()), bytes);
  assert.equal(await (await get('/jobs/song/audio')).text(), 'audio');
  for (const id of ['archived', 'failed', 'unconfirmed', 'old']) {
    assert.equal((await get('/jobs/' + id + '/tab')).status, 404);
    assert.equal((await get('/jobs/' + id + '/audio')).status, 404);
  }
});
