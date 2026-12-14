// Audio analysis adapted from Singing's js/media/align.js.
// A lower spectral cutoff and interpolated peaks accommodate guitar fundamentals.
import { makeFft } from './fft.js';
export const RATE = 11025;
const N = 2048, HOP = 256;
export const FRAME = HOP / RATE;
export const CENTER = N / (2 * RATE);
const rms = a => {
  let sum = 0;
  for (let i = 0; i < a.length; i += 97) sum += a[i] ** 2;
  return Math.sqrt(sum / Math.max(1, Math.ceil(a.length / 97)));
};
export function toMono(channels) {
  const out = new Float32Array(channels[0].length);
  for (const ch of channels) for (let i = 0; i < out.length; i++) out[i] += ch[i] / channels.length;
  return channels.length > 1 && rms(out) < 0.1 * rms(channels[0]) ? Float32Array.from(channels[0]) : out;
}
export async function decodeMono(blob) {
  const ctx = new OfflineAudioContext(1, 1, RATE);
  const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
  return toMono(Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i)));
}
export function features(samples, rate = RATE) {
  if (rate !== RATE) throw Error(`Expected ${RATE} Hz audio`);
  const frames = Math.max(0, 1 + Math.floor((samples.length - N) / HOP));
  const chroma = new Float32Array(frames * 12), onset = new Float32Array(frames);
  const fft = makeFft(N), re = new Float64Array(N), im = new Float64Array(N);
  const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)));
  const pa = new Float64Array(N / 2), pb = new Float64Array(N / 2);
  const prev = new Float64Array(N / 2), pcs = new Float64Array(12);
  const lo = Math.ceil(65 * N / RATE), hi = Math.floor(3000 * N / RATE);
  function take(f, power) {
    pcs.fill(0);
    let flux = 0;
    for (let k = 1; k < power.length; k++) {
      const p = power[k], m = Math.log1p(Math.sqrt(p) * 10);
      if (k * RATE / N < 5000) flux += Math.max(0, m - prev[k]);
      prev[k] = m;
      if (k < lo || k > hi || p < power[k - 1] || p <= power[k + 1] || p <= 1e-12) continue;
      const a = Math.log(power[k - 1] + 1e-12), b = Math.log(p), c = Math.log(power[k + 1] + 1e-12);
      const denom = a - 2 * b + c;
      const delta = denom < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / denom)) : 0;
      const hz = (k + delta) * RATE / N;
      const pc = ((Math.round(69 + 12 * Math.log2(hz / 440)) % 12) + 12) % 12;
      pcs[pc] += p / Math.sqrt(Math.max(1, hz / 150));
    }
    let sum = 0;
    for (let c = 0; c < 12; c++) { pcs[c] = Math.sqrt(pcs[c]); sum += pcs[c]; }
    for (let c = 0; c < 12; c++) chroma[f * 12 + c] = sum > 1e-5 ? pcs[c] / sum : 1 / 12;
    onset[f] = f ? flux : 0;
  }
  // Singing's two-real-frames-per-complex-FFT optimization.
  for (let f = 0; f < frames; f += 2) {
    const a = f * HOP, b = (f + 1) * HOP, second = f + 1 < frames;
    for (let i = 0; i < N; i++) { re[i] = samples[a + i] * win[i]; im[i] = second ? samples[b + i] * win[i] : 0; }
    fft(re, im);
    for (let k = 1; k < N / 2; k++) {
      const zr = re[k], zi = im[k], wr = re[N - k], wi = im[N - k];
      pa[k] = ((zr + wr) ** 2 + (zi - wi) ** 2) / 4;
      pb[k] = ((zi + wi) ** 2 + (zr - wr) ** 2) / 4;
    }
    take(f, pa);
    if (second) take(f + 1, pb);
  }
  return { frames, chroma, onset };
}
