import { features } from './audioFeatures.js';
import { alignChart } from './alignment.js';
import { elasticAlign } from './elasticAlignment.js';
self.onmessage = ({ data: { samples, notes, duration } }) => {
  try {
    self.postMessage({ progress: 'Listening for guitar notes and rhythm…' });
    const feat = features(samples);
    self.postMessage({ progress: 'Aligning musical passages…' });
    const elastic = elasticAlign(feat, notes, { duration });
    if (elastic.confident) {
      self.postMessage({ result: { ...elastic, method: 'elastic' } });
      return;
    }
    const affine = alignChart(feat, notes);
    const confident = affine.confident && affine.score >= 3.5 && affine.score >= affine.second * 1.15;
    self.postMessage({ result: confident ? { ...affine, method: 'affine' } : { confident: false, reason: 'Could not establish a reliable musical match.' } });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
