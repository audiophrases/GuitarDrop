// Songhaven's title and artist matcher, preserving version labels.
const tidy = (value) =>
  String(value || '')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim();
const normalize = (value) => tidy(value).toLowerCase();
// Folds spellings that differ between catalogs: accents, curly vs straight apostrophes, "&" vs "and", stray punctuation.
const fold = (value) => {
  const text = normalize(value);
  return (
    text
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/['’‘`´]/g, '')
      .replace(/&/g, ' and ')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim() || text
  );
};
const FEATURED = /\s+(?:feat\.?|ft\.?|featuring)\s+/i;
const CREDITS = /\s+(?:feat\.?|ft\.?|featuring|and)\s+|\s*[,&+]\s*/i;
const BRACKET_CREDIT = /\s*[\[(]\s*(?:feat\.?|ft\.?|featuring|with)\s+([^\])]*)[\])]/gi;
const REMASTER =
  '(?:\\d{4}\\s+)?(?:digital(?:ly)?\\s+)?remaster(?:ed)?(?:\\s+\\d{4})?(?:\\s+(?:version|edition))?';
const UPLOAD_LABEL = new RegExp(
  `\\s*[\\[(](?:official\\s+(?:audio|video|music video)|${REMASTER}|explicit|clean)[\\])]\\s*`,
  'gi'
);
const REMASTER_SUFFIX = new RegExp(`\\s+-\\s+${REMASTER}$`, 'i');
const leadArtist = (value) => normalize(value).split(FEATURED)[0];
const artistCredits = ({ artist, title }) =>
  [artist, ...[...tidy(title).matchAll(BRACKET_CREDIT)].map((m) => m[1])]
    .flatMap((v) => normalize(v).split(CREDITS))
    .map(fold)
    .filter(Boolean)
    .sort()
    .join('|');
// Removes credits and upload labels; version labels such as live/remix stay.
const withoutLabels = (title) =>
  title
    .replace(BRACKET_CREDIT, ' ')
    .replace(UPLOAD_LABEL, ' ')
    .replace(REMASTER_SUFFIX, '')
    .split(FEATURED)[0]
    .trim();
const firstArtist = (value) => leadArtist(value).split(/,\s*/)[0];
const afterArtist = (title, artist) =>
  artist && title.toLowerCase().startsWith(artist + ' - ') ? title.slice(artist.length + 3) : title;
// Ignore credits and upload labels, but preserve version labels such as live/remix.
export function matchingTrack(track) {
  const artist = firstArtist(track.artist);
  return { title: fold(withoutLabels(afterArtist(normalize(track.title), artist))), artist: fold(artist) };
}
export function chartMatches(chart, track) {
  const a = matchingTrack(chart),
    b = matchingTrack(track);
  const sameArtist =
    fold(leadArtist(chart.artist)) === fold(leadArtist(track.artist)) ||
    artistCredits(chart) === artistCredits(track);
  return !!a.title && !!a.artist && !!b.artist && a.title === b.title && sameArtist;
}
