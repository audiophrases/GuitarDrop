// YIN detector adapted from Singing's js/mic.js for the six-string guitar range.
export function yin(buf, rate, threshold = 0.15) {
  let rms = 0;
  for (let i = 0; i < buf.length; i += 1) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.01) return null;
  const minTau = Math.floor(rate / 1500);
  const maxTau = Math.min(Math.floor(rate / 60), Math.floor(buf.length / 2));
  const size = maxTau + 1;
  const d = new Float32Array(size);
  const W = buf.length - maxTau;
  for (let tau = 1; tau < size; tau += 1) {
    let s = 0;
    for (let i = 0; i < W; i += 1) {
      const diff = buf[i] - buf[i + tau];
      s += diff * diff;
    }
    d[tau] = s;
  }
  // Cumulative mean normalised difference.
  let running = 0;
  d[0] = 1;
  for (let tau = 1; tau < size; tau += 1) {
    running += d[tau];
    d[tau] = running ? (d[tau] * tau) / running : 1;
  }
  let tau = -1;
  for (let t = minTau; t < size; t += 1) {
    if (d[t] < threshold) {
      while (t + 1 < size && d[t + 1] < d[t]) t += 1;
      tau = t;
      break;
    }
  }
  if (tau < 0) return null;
  // Parabolic interpolation for sub-sample accuracy.
  const x0 = tau > 1 ? d[tau - 1] : d[tau];
  const x2 = tau + 1 < size ? d[tau + 1] : d[tau];
  const denom = x0 + x2 - 2 * d[tau];
  const better = denom ? tau + (x0 - x2) / (2 * denom) : tau;
  return { freq: rate / better, clarity: 1 - d[tau], rms };
}
