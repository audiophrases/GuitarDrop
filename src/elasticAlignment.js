// Experimental constrained score-to-audio dynamic time warping.
import { FRAME, CENTER } from './audioFeatures.js';
const STEP = FRAME * 4;
const PC = m => ((Math.round(m) % 12) + 12) % 12;

function normalizeRows(data, count) {
  const mean = new Float64Array(12);
  for (let i = 0; i < count; i++) for (let c = 0; c < 12; c++) mean[c] += data[i * 12 + c] / count;
  for (let i = 0; i < count; i++) {
    let norm = 0;
    for (let c = 0; c < 12; c++) {
      const p = i * 12 + c;
      data[p] -= mean[c];
      norm += data[p] ** 2;
    }
    norm = Math.sqrt(norm);
    if (norm > 0.001) for (let c = 0; c < 12; c++) data[i * 12 + c] /= norm;
  }
}

function scoreFrames(notes) {
  const pitched = notes.filter(n => !n.dead && Number.isFinite(n.harmonic?.midi ?? n.midi) && n.end > n.start);
  if (!pitched.length) return null;
  const start = Math.max(0, Math.floor(Math.min(...pitched.map(n => n.start)) / STEP) * STEP);
  const end = pitched.reduce((max, n) => Math.max(max, n.end), 0);
  const count = Math.ceil((end - start) / STEP) + 1;
  const chroma = new Float32Array(count * 12), attack = new Float32Array(count), active = new Uint8Array(count);
  for (const n of pitched) {
    const a = Math.max(0, Math.floor((n.start - start) / STEP));
    const b = Math.min(count, Math.max(a + 1, Math.ceil((n.end - start) / STEP)));
    const pc = PC(n.harmonic?.midi ?? n.midi);
    for (let i = a; i < b; i++) {
      chroma[i * 12 + pc] += 1;
      active[i] = 1;
    }
    if (!n.legato) attack[a] = 1;
  }
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (let c = 0; c < 12; c++) sum += chroma[i * 12 + c];
    if (sum) for (let c = 0; c < 12; c++) chroma[i * 12 + c] /= sum;
  }
  normalizeRows(chroma, count);
  return { start, count, chroma, attack, active };
}

function audioFrames(feat) {
  const count = Math.ceil(feat.frames / 4);
  const chroma = new Float32Array(count * 12), raw = new Float32Array(count), attack = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const end = Math.min(feat.frames, i * 4 + 4);
    for (let k = i * 4; k < end; k++) {
      for (let c = 0; c < 12; c++) chroma[i * 12 + c] += feat.chroma[k * 12 + c] / (end - i * 4);
      raw[i] = Math.max(raw[i], feat.onset[k]);
    }
  }
  normalizeRows(chroma, count);
  for (let i = 0; i < count; i++) {
    let sum = 0, n = 0;
    for (let k = Math.max(0, i - 5); k <= Math.min(count - 1, i + 5); k++) { sum += raw[k]; n++; }
    attack[i] = Math.min(1, raw[i] / (2 * sum / n + 1e-6));
  }
  return { count, chroma, attack };
}

export function elasticAlign(feat, notes, { duration, range = 12, penalty = 0.45 } = {}) {
  const s = scoreFrames(notes), a = audioFrames(feat);
  if (!s || s.count < 30 || a.count < 30) return { confident: false, reason: 'Too little music to align.' };
  const scale = duration > 0 ? Math.max(0.85, Math.min(1.15, a.count * STEP / duration)) : 1;
  const band = Math.ceil(range / STEP), width = 2 * band + 1;
  const centers = Int32Array.from({ length: s.count }, (_, i) => Math.round((s.start / STEP + i) * scale));
  function run(rotate = 0, trace = false) {
    const dp = new Float32Array(s.count * width).fill(-Infinity);
    const back = trace ? new Uint8Array(dp.length) : null;
    const get = (i, j) => {
      if (i < 0 || j < 0 || j >= a.count) return -Infinity;
      const k = j - centers[i] + band;
      return k < 0 || k >= width ? -Infinity : dp[i * width + k];
    };
    for (let i = 0; i < s.count; i++) {
      const si = (i + rotate) % s.count;
      for (let k = 0; k < width; k++) {
        const j = centers[i] + k - band;
        if (j < 0 || j >= a.count) continue;
        let match = 0;
        if (s.active[si]) {
          for (let c = 0; c < 12; c++) match += s.chroma[si * 12 + c] * a.chroma[j * 12 + c];
        }
        if (s.attack[si]) match += 0.18 * (a.attack[j] - 0.4);
        match -= 0.025 * ((k - band) / band) ** 2;
        const index = i * width + k;
        if (!i) { dp[index] = match; continue; }
        const d = get(i - 1, j - 1);
        const h = get(i - 1, j - 2) - penalty;
        const v = get(i - 1, j) - penalty;
        const best = Math.max(d, h, v);
        if (!Number.isFinite(best)) continue;
        dp[index] = best + match;
        if (back) back[index] = best === d ? 1 : best === h ? 2 : 3;
      }
    }
    const row = s.count - 1;
    let best = -Infinity, j = 0;
    for (let k = 0; k < width; k++) {
      const score = dp[row * width + k];
      if (score > best) { best = score; j = centers[row] + k - band; }
    }
    const count = s.active.reduce((sum, n) => sum + n, 0) || 1;
    if (!trace || !Number.isFinite(best)) return { score: best / count };
    const path = [];
    for (let i = row; i >= 0; i--) {
      path.push([s.start + i * STEP, CENTER + (j * 4 + 1.5) * FRAME]);
      if (!i) break;
      const direction = back[i * width + j - centers[i] + band];
      j -= direction === 1 ? 1 : direction === 2 ? 2 : 0;
    }
    path.reverse();
    return { score: best / count, path };
  }
  const actual = run(0, true);
  const controls = [run(Math.floor(s.count * 0.31)), run(Math.floor(s.count * 0.63))];
  const nullScore = Math.max(...controls.map(r => r.score));
  if (!actual.path) return { confident: false, reason: 'No continuous alignment path.' };
  const anchors = [];
  const interval = Math.max(1, Math.round(3 / STEP));
  for (let i = 0; i < actual.path.length; i += interval) {
    const [x, y] = actual.path[i];
    if (!anchors.length || y > anchors.at(-1)[1] + STEP) anchors.push([x, y]);
  }
  const end = actual.path.at(-1);
  if (end[0] > anchors.at(-1)[0] && end[1] > anchors.at(-1)[1]) anchors.push(end);
  const offset = anchors[0][1] - anchors[0][0];
  const slopes = anchors.slice(1).map(([x,y],i) => (y - anchors[i][1]) / (x - anchors[i][0]));
  const unstable = slopes.filter(v => v < 0.5 || v > 1.6).length / Math.max(1, slopes.length);
  return { confident: anchors.length >= 2 && actual.score > 0.2 && actual.score - nullScore > 0.12 && unstable < 0.1,
    score: actual.score, nullScore, margin: actual.score - nullScore, unstable, offset,
    anchors: anchors.map(([x,y]) => [x,y-offset]), scale, localCount: Math.max(0,anchors.length-2) };
}
