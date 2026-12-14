// Score-to-recording alignment. The written chart stays untouched.
// Anchors are [chart seconds, recording-relative seconds], with a separate
// global offset. Both axes must be strictly increasing.
import { FRAME, CENTER } from './audioFeatures.js';

export function mapTime(anchors, t, inverse = false) {
  if (!anchors || anchors.length < 2) return t;
  const x = inverse ? 1 : 0, y = 1 - x;
  let lo = 0, hi = anchors.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (anchors[mid][x] <= t) lo = mid; else hi = mid;
  }
  const a = anchors[lo], b = anchors[hi];
  return a[y] + (t - a[x]) * (b[y] - a[y]) / (b[x] - a[x]);
}
export const recordingTime = (track, t) => mapTime(track.alignment?.anchors, t) + (track.offset || 0);
export const chartTime = (track, t) => mapTime(track.alignment?.anchors, t - (track.offset || 0), true);

export function referenceAudio(track) {
  const r = track.recordings || {};
  const roles = track.kind === 'Vocal melody' ? ['vocals', 'audio', 'custom'] : ['guitar', 'audio', 'karaoke', 'custom'];
  for (const role of roles) if (r[role]) return { role, file: r[role] };
  return !track.recordings && track.backing ? { role: 'custom', file: track.backing } : null;
}

// Chord notes contribute together, rather than counting a six-note chord six times.
function noteGroups(notes) {
  const groups = [];
  for (const n of notes) {
    const midi = n.harmonic?.midi ?? n.midi;
    if (n.dead || !Number.isFinite(midi) || !(n.end > n.start)) continue;
    const pc = ((Math.round(midi) % 12) + 12) % 12;
    let g = groups.at(-1);
    if (!g || Math.abs(g.t - n.start) > 0.001) {
      g = { t: n.start, end: n.end, pcs: [] };
      groups.push(g);
    }
    g.end = Math.min(g.end, n.end);
    if (!g.pcs.includes(pc)) g.pcs.push(pc);
  }
  return groups;
}

function sample(groups, max) {
  if (groups.length <= max) return groups;
  return Array.from({ length: max }, (_, i) => groups[Math.floor(i * (groups.length - 1) / (max - 1))]);
}

export function alignChart(feat, notes, { range = 45, minScale = 0.8, maxScale = 1.2 } = {}) {
  const groups = noteGroups(notes);
  const fail = (reason, score = 0) => ({ confident: false, reason, score });
  if (groups.length < 8 || !feat.frames || new Set(groups.flatMap(g => g.pcs)).size < 3) return fail('Not enough distinctive pitched notes.');
  const first = groups[0].t, last = groups.at(-1).end, span = last - first;
  if (span < 3) return fail('The passage is too short to align reliably.');
  const sums = Array.from({ length: 12 }, () => new Float64Array(feat.frames + 1));
  for (let c = 0; c < 12; c++) for (let i = 0; i < feat.frames; i++) sums[c][i + 1] = sums[c][i] + feat.chroma[i * 12 + c];
  const frame = t => Math.round((t - CENTER) / FRAME);
  function score(list, mapping) {
    let hit = 0, count = 0;
    for (const g of list) {
      const len = g.end - g.t;
      const a = frame(mapping(g.t + 0.2 * len));
      const b = Math.max(a + 1, frame(mapping(g.end - 0.15 * len)));
      if (a < 0 || b > feat.frames) continue;
      let h = 0;
      for (const pc of g.pcs) h += sums[pc][b] - sums[pc][a];
      hit += h / ((b - a) * g.pcs.length);
      count++;
    }
    return count >= list.length * 0.75 ? hit * 12 / count * Math.sqrt(count / list.length) : 0;
  }
  const coarse = sample(groups, 180);
  const candidates = [];
  const scaleStep = Math.max(0.0025, Math.min(0.025, 0.6 / span));
  const offsetStep = 0.25;
  let best = { score: 0, offset: 0, scale: 1 };
  function tryFit(scale, offset, list = coarse) {
    if (scale < minScale - 1e-9 || scale > maxScale + 1e-9 || Math.abs(offset) > range + 1e-9) return null;
    const s = score(list, t => t * scale + offset);
    return { scale, offset, score: s };
  }
  for (let i = 0; i <= Math.ceil((maxScale - minScale) / scaleStep); i++) {
    const scale = Math.min(maxScale, minScale + i * scaleStep);
    for (let o = -range; o <= range + 1e-9; o += offsetStep) {
      const fit = tryFit(scale, o);
      candidates.push(fit);
      if (fit.score > best.score) best = fit;
    }
  }
  const center = best;
  const fine = sample(groups, 600);
  best = { ...center, score: score(fine, t => t * center.scale + center.offset) };
  for (let i = -4; i <= 4; i++) for (let j = -6; j <= 6; j++) {
    const fit = tryFit(center.scale + i * scaleStep / 4, center.offset + j * 0.05, fine);
    if (fit && fit.score > best.score) best = fit;
  }
  const distinct = c => Math.max(Math.abs((c.scale - best.scale) * (first + span * 0.2) + c.offset - best.offset), Math.abs((c.scale - best.scale) * (first + span * 0.8) + c.offset - best.offset)) > 1;
  const second = candidates.filter(distinct).reduce((max, c) => Math.max(max, c.score), 0);
  const comparable = score(coarse, t => t * best.scale + best.offset);
  if (best.score < 2.4 || comparable < second * 1.08) return fail('The recording has no sufficiently clear match to this tab.', best.score);

  // Refine confidently matched phrases without forcing ambiguous repeated riffs.
  // Start with an affine match, then interpolate independently checked anchors.
  const affine = t => best.offset + t * best.scale;
  const absolute = [[0, affine(0)]];
  let localCount = 0;
  for (let t = first + 5; t < last - 4; t += 8) {
    const local = groups.filter(g => Math.abs(g.t - t) <= 5);
    if (local.length < 8 || new Set(local.flatMap(g => g.pcs)).size < 3) continue;
    const options = [];
    for (let k = -30; k <= 30; k++) {
      const delta = k * 0.05;
      options.push({ delta, score: score(local, x => affine(x) + delta) });
    }
    options.sort((a, b) => b.score - a.score);
    const match = options[0];
    const runner = options.find(o => Math.abs(o.delta - match.delta) > 0.35);
    const baseline = score(local, affine);
    if (match.score < 1.45 || match.score < (runner?.score || 0) * 1.04 || match.score < baseline + 0.025) continue;
    const y = affine(t) + match.delta;
    const prev = absolute.at(-1);
    const slope = (y - prev[1]) / (t - prev[0]);
    if (slope < 0.6 || slope > 1.5) continue;
    absolute.push([t, y]);
    localCount++;
  }
  const end = Math.max(last, 0.01);
  const prev = absolute.at(-1);
  const endSlope = (affine(end) - prev[1]) / (end - prev[0]);
  absolute.push([end, endSlope >= 0.6 && endSlope <= 1.5 ? affine(end) : prev[1] + best.scale * (end - prev[0])]);
  const baseline = score(groups, affine);
  let refined = score(groups, t => mapTime(absolute, t));
  if (!localCount || refined < baseline + 0.02) {
    absolute.splice(0, absolute.length, [0, best.offset], [end, affine(end)]);
    refined = baseline;
    localCount = 0;
  }
  return {
    confident: true, offset: best.offset, scale: best.scale, score: refined, second,
    anchors: absolute.map(([x, y]) => [x, y - best.offset]), localCount
  };
}
