// File roles and stem selection from Singing Studio's js/media/song-files.js.
export const AUDIO_FILE = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|weba|webm|mp4)$/i;
export const LYRICS_FILE = /\.(txt|lrc|srt|vtt)$/i;
const KARAOKE =
  /(?:\s*[-_]\s*|\s*[([]\s*|\s+)(karaoke|instrumental|backing(?: track)?|minus[ -]?one|no[ -]?vocals?|without[ -]?vocals?|off[ -]?vocal|inst)\s*[)\]]?$/i;
const VOCALS = /(?:\s*[-_]\s*|\s*[([]\s*|\s+)(vocals?|acapella|a[ -]?cappella)\s*[)\]]?$/i;
const NO_GUITAR = /(?:^|\s*[-_]\s*|\s*[(\[]\s*|\s+)(?:no|minus|without)[ _-]?guitar\s*[)\]]?$/i;
const GUITAR = /(?:^|\s*[-_]\s*|\s*[(\[]\s*)guitar(?:[ -]only)?\s*[)\]]?$/i;
const normal = (s) => s.normalize('NFC').toLowerCase();
export const filePath = (file) => (file.webkitRelativePath || file.name).replace(/\\/g, '/');

export function describeFile(file) {
  const path = filePath(file);
  const slash = path.lastIndexOf('/');
  const directory = path.slice(0, slash + 1);
  let base = path.slice(slash + 1).replace(/\.[^.]+$/, '');
  const role = LYRICS_FILE.test(file.name)
    ? 'lyrics'
    : NO_GUITAR.test(base) ? 'noGuitar'
    : GUITAR.test(base) ? 'guitar'
    : KARAOKE.test(base)
      ? 'karaoke'
      : VOCALS.test(base)
        ? 'vocals'
        : 'audio';
  if (role === 'karaoke') base = base.replace(KARAOKE, '');
  if (role === 'vocals') base = base.replace(VOCALS, '');
  if (role === 'noGuitar') base = base.replace(NO_GUITAR, '');
  if (role === 'guitar') base = base.replace(GUITAR, '');
  return { key: normal(directory + base.trim()), directory, base: base.trim(), role };
}

export function selectAudioFiles(files, meta = {}) {
  const audios = files.filter((f) => AUDIO_FILE.test(f.name) || (f.type || '').startsWith('audio/'));
  const named = (name) =>
    name && audios.find((f) => normal(f.name) === normal(name.replace(/\\/g, '/').split('/').pop()));
  const noGuitar = audios.find(f => NO_GUITAR.test(f.name.replace(/\.[^.]+$/, '')));
  const guitar = audios.find(f => f !== noGuitar && GUITAR.test(f.name.replace(/\.[^.]+$/, '')));
  const karaoke = named(meta.instrumental) || audios.find((f) => describeFile(f).role === 'karaoke') || null;
  const vocals =
    named(meta.vocals) || audios.find((f) => f !== karaoke && describeFile(f).role === 'vocals') || null;
  const preferred = named(meta.audio);
  const audio =
    preferred && preferred !== karaoke && preferred !== vocals && preferred !== noGuitar && preferred !== guitar
      ? preferred
      : audios.find((f) => f !== karaoke && f !== vocals && f !== guitar && f !== noGuitar && describeFile(f).role === 'audio') || null;
  return { audio, karaoke, vocals, guitar, noGuitar };
}

export const mixLabels = {
  noGuitar: 'No Guitar', audio: 'Original', guitar: 'Guitar Only',
  karaoke: 'Karaoke', vocals: 'Vocals', custom: 'Attached recording'
};
// Automatic plays the original song first. Choosing a recording in the player
// saves that choice with the song.
export const MIX_ORDER = ['audio', 'noGuitar', 'guitar', 'karaoke', 'vocals', 'custom'];
export function automaticMix(recordings) {
  return ['audio', 'noGuitar', 'karaoke', 'guitar', 'vocals', 'custom'].find(role => recordings[role]);
}
export function selectedBacking(recordings = {}, mix = 'auto') {
  return recordings[mix === 'auto' ? automaticMix(recordings) : mix] || null;
}
