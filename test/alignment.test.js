import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RATE, features } from '../src/audioFeatures.js';
import { elasticAlign } from '../src/elasticAlignment.js';
import { alignChart, mapTime, recordingTime, chartTime, referenceAudio } from '../src/alignment.js';

function passage(seed = 7) {
  let t = 0.4, state = seed;
  const random = () => (state = (1664525 * state + 1013904223) >>> 0) / 2 ** 32;
  const notes = [];
  for (let i = 0; i < 50; i++) {
    const duration = 0.22 + random() * 0.34;
    const midi = 40 + Math.floor(random() * 33);
    notes.push({ start: t, end: t + duration, midi });
    if (i % 5 === 0) notes.push({ start: t, end: t + duration, midi: midi + 7 });
    t += duration + 0.04 + random() * 0.15;
  }
  return notes;
}
function render(notes, mapping = t => t) {
  const end = mapping(Math.max(...notes.map(n => n.end)));
  const samples = new Float32Array(Math.ceil((end + 3) * RATE));
  for (const n of notes) {
    const a = Math.max(0, Math.round(mapping(n.start) * RATE));
    const b = Math.min(samples.length, Math.round(mapping(n.end) * RATE));
    const hz = 440 * 2 ** ((n.midi - 69) / 12);
    for (let i = a; i < b; i++) {
      const p = (i - a) * 2 * Math.PI * hz / RATE;
      const env = Math.min(1, (i - a) / 120, (b - i) / 180) * Math.exp(-1.6 * (i - a) / RATE);
      samples[i] += 0.2 * env * (Math.sin(p) + 0.45 * Math.sin(2 * p) + 0.2 * Math.sin(3 * p));
    }
  }
  return samples;
}
test('finds recording offset and tempo difference in a guitar passage', () => {
  const notes = passage();
  const mapping = t => 2.35 + t * 1.07;
  const result = alignChart(features(render(notes, mapping)), notes, { range: 6 });

  assert.ok(result.confident, JSON.stringify(result));
  assert.ok(Math.abs(result.offset - 2.35) < 0.12, JSON.stringify(result));
  assert.ok(Math.abs(result.scale - 1.07) < 0.015, JSON.stringify(result));
  for (const t of [1, 10, 20]) assert.ok(Math.abs(mapTime(result.anchors, t) + result.offset - mapping(t)) < 0.18);
});
test('rejects silence and a different guitar passage', () => {
  const notes = passage();
  assert.equal(alignChart(features(new Float32Array(35 * RATE)), notes, { range: 5 }).confident, false);
  const unrelated = alignChart(features(render(passage(99))), notes, { range: 5 });
  assert.equal(unrelated.confident, false, JSON.stringify(unrelated));
});
test('elastic alignment recovers nonlinear timing and rejects unrelated music', () => {
  const notes = passage();
  const duration = Math.max(...notes.map(n => n.end));
  const mapping = t => 1.6 + t + 0.65 * Math.sin(t / 4);
  const result = elasticAlign(features(render(notes, mapping)), notes, { duration, range: 6 });
  const wrong = elasticAlign(features(render(passage(99))), notes, { duration, range: 6 });
  console.log('Elastic match:', JSON.stringify(result));
  console.log('Elastic unrelated:', JSON.stringify(wrong));
  assert.ok(result.confident, JSON.stringify(result));
  for (const t of [3, 8, 13, 18, 23]) {
    assert.ok(Math.abs(mapTime(result.anchors, t) + result.offset - mapping(t)) < 0.3, `Incorrect alignment at ${t}s`);
  }
  assert.equal(wrong.confident, false, JSON.stringify(wrong));
});
test('piecewise timing map is reversible even outside its anchor range', () => {
  const track = { offset: 2.3, alignment: { anchors: [[0, 0], [10, 10.6], [20, 19.8]] } };
  for (const t of [-1, 0, 3.2, 10, 15, 20, 25]) {
    assert.ok(Math.abs(chartTime(track, recordingTime(track, t)) - t) < 1e-8);
  }
  assert.ok(Math.abs(recordingTime(track, 10) - 12.9) < 1e-8);
  assert.equal(recordingTime({ offset: 2 }, 3), 5);
});
test('uses the relevant isolated stem independently of the selected playback mix', () => {
  const recordings = { guitar: {}, audio: {}, noGuitar: {}, vocals: {} };
  assert.equal(referenceAudio({ recordings, mix: 'noGuitar' }).role, 'guitar');
  assert.equal(referenceAudio({ recordings, kind: 'Vocal melody' }).role, 'vocals');
  assert.equal(referenceAudio({ recordings: { noGuitar: {} } }), null);
});
