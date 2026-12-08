import { chartMatches, matchingTrack } from '../server/chartMatching.js';
import { partFields, readImport } from './imports.js';
import { readLyrics } from './lyrics.js';
import { selectedBacking } from './stems.js';

const api = '/api/songhaven/watch';
async function request(path, method = 'GET') {
  const res = await fetch(path, { method, headers: { 'X-GuitarDrop': 'library' } });
  if (!res.ok) throw Error((await res.json().catch(() => ({}))).error || 'Open GuitarDrop with its local launcher.');
  return res;
}
export async function folderCatalog(folderOnly = false) {
  const response = await request(folderOnly ? api + '/folder' : api);
  if (!response.headers.get('content-type')?.includes('application/json')) throw Error('Open the local GuitarDrop launcher to browse your songs folder, or choose a folder or files below.');
  return response.json();
}
export async function chooseSongsFolder() {
  return (await request(api + '/folder/choose', 'POST')).json();
}
export async function loadAsset(asset, folderOnly = false) {
  const blob = await (await request(api + (folderOnly ? '/folder/' : '/') + asset.id)).blob();
  return new File([blob], asset.name, { type: blob.type });
}
export function folderIdentity(score, name) {
  const filename = name.replace(/\.[^.]+$/, '');
  const split = /^(.+?)\s+-\s+(.+)$/.exec(filename);
  const artist = score.artist?.trim() || split?.[1] || '';
  const fileTitle = split?.[2] || filename;
  let title = score.title && score.title !== filename ? score.title : fileTitle;
  // Some scores omit the recording version that the download filename supplies.
  const written = matchingTrack({ title, artist }).title;
  const named = matchingTrack({ title: fileTitle, artist }).title;
  if (written && named.startsWith(written + ' ') && /\b(live|acoustic|unplugged|remix|demo|edit|version)\b/i.test(named.slice(written.length)))
    title = fileTitle;
  return { title, artist };
}
export function recordingMatches(score, songs) {
  const title = matchingTrack(score).title;
  return songs.filter(song => score.artist ? chartMatches(score, song) : title && matchingTrack(song).title === title);
}

// Keep only file versions between scans. File bytes and parsed scores are read
// on change. Each completed import is a single IndexedDB transaction.
export class FolderImporter {
  constructor({ load = loadAsset, read = readImport } = {}) {
    this.load = load;
    this.read = read;
    this.seen = new Set();
    this.scores = new Map();
  }
  async scan(catalog, tracks, choices, commit, active = () => true) {
    const previous = this.seen;
    const tabs = new Map(catalog.tabs.map(tab => [tab.id, tab]));
    const present = [...catalog.tabs.flatMap(t => [t.score, ...Object.values(t.files)]),
      ...catalog.songs.flatMap(s => Object.values(s.files))];
    this.seen = new Set(present.filter(f => f.size > 0).map(f => f.id));
    for (const id of this.scores.keys()) if (!this.seen.has(id)) this.scores.delete(id);
    // Keep following a paired SongHaven recording if the user tidies Downloads.
    for (const t of tracks.values()) {
      if (t.folder && !tabs.has(t.folder.tabId))
        tabs.set(t.folder.tabId, { id: t.folder.tabId, files: {} });
    }
    const pending = [], errors = [], changed = [];
    for (const tab of tabs.values()) {
      if (!active()) break;
      const id = 'folder-' + tab.id;
      const existing = tracks.get(id);
      const source = existing?.folder;
      const choice = choices.get(tab.id) || {};
      const name = tab.score?.name || source?.name;
      try {
        // A tab added by hand in Manage song outlasts changes to the folder's chart.
        const scoreChanged = tab.score && tab.score.id !== source?.scoreId && !source?.keepTab;
        if (tab.score && !previous.has(tab.score.id)) continue;
        let parsed, who = source?.identity, part = source?.part;
        const row = { id: tab.id, name };
        if (scoreChanged) {
          parsed = this.scores.get(tab.score.id);
          if (!parsed) {
            parsed = await this.read([await this.load(tab.score)]);
            this.scores.set(tab.score.id, parsed);
          }
          who = folderIdentity(parsed, name);
          // A revised score keeps the chosen part by name. A new one starts on
          // its main part, which the player can switch.
          part = parsed.parts.length === 1 ? 0 : source?.partName ?
            parsed.parts.findIndex(p => p.name === source.partName) : parsed.main ?? 0;
          if (choice.scoreId === tab.score.id && Number.isInteger(choice.part)) part = choice.part;
          if (!parsed.parts[part]) {
            row.parts = parsed.parts.map(p => p.name);
            row.scoreId = tab.score.id;
          }
        }
        const sameSong = source && who.title === source.identity.title && who.artist === source.identity.artist;
        const matches = recordingMatches(who, catalog.songs);
        const savedJob = sameSong ? source.jobId : null;
        let jobId = choice.jobId || savedJob;
        const hasLocalRecording = Object.keys(tab.files).some(role => role !== 'lyrics');
        if (!jobId && matches.length === 1 && who.artist) jobId = matches[0].id;
        if (!jobId && !hasLocalRecording && catalog.songs.length) {
          row.songs = matches.length ? matches : catalog.songs;
          row.optional = !matches.length;
        }
        if (row.parts || row.songs) pending.push(row);
        if (row.parts || (row.songs && !row.optional)) continue;
        const job = catalog.songs.find(s => s.id === jobId);
        const files = { ...job?.files, ...tab.files };
        if (Object.values(files).some(f => !previous.has(f.id))) continue;
        let arrangement;
        if (parsed) {
          try { arrangement = partFields(parsed, part, 90); }
          catch (error) {
            if (parsed.parts.length > 1) {
              choices.delete(tab.id);
              row.parts = parsed.parts.map(p => p.name);
              row.scoreId = tab.score.id;
              if (!pending.includes(row)) pending.push(row);
            }
            throw error;
          }
        }
        const switched = source && (!sameSong || (savedJob && savedJob !== jobId));
        const stamps = switched ? {} : { ...source?.stamps };
        const added = {};
        let lyrics = parsed?.lyrics ?? undefined;
        for (const [role, file] of Object.entries(files)) {
          if (stamps[role] === file.id) continue;
          const bytes = await this.load(file);
          if (role === 'lyrics') lyrics = await readLyrics(bytes);
          else added[role] = bytes;
          stamps[role] = file.id;
        }
        if (!scoreChanged && lyrics === undefined && !Object.keys(added).length && jobId === savedJob) continue;
        const folder = { tabId: tab.id, name, identity: who, part, partName: parsed?.parts[part].name || source?.partName,
          scoreId: tab.score?.id || source?.scoreId, jobId: jobId || null, stamps, ...(source?.keepTab && { keepTab: true }) };
        if (!active()) break;
        const saved = await commit(id, current => {
          // A second tab may have imported or revised this score while it was loading.
          if (JSON.stringify(current?.folder) !== JSON.stringify(source)) return current;
          const recordings = { ...(switched ? {} : current?.recordings), ...added };
          const mix = current?.mix || 'auto';
          const score = current?.folder?.scoreId === folder.scoreId ? null : arrangement;
          const title = sameSong && current.title !== source.identity.title ? current.title : who.title;
          return { ...current, ...score, id, art: 'import', added: current?.added ?? Date.now(), title,
            artist: who.artist || job?.artist || 'Imported track',
            recordings, mix, backing: selectedBacking(recordings, mix), lyrics: lyrics ?? (switched ? null : current?.lyrics),
            folder };
        });
        if (saved) {
          changed.push(saved);
          if (saved.folder?.scoreId === folder.scoreId && saved.folder.jobId === folder.jobId) {
            choices.delete(tab.id);
            this.scores.delete(folder.scoreId);
          }
        }
      } catch (error) {
        errors.push(name + ': ' + error.message);
      }
    }
    return { pending, errors, changed };
  }
}
