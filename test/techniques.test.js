import test from 'node:test';
import assert from 'node:assert/strict';
import { importer, exporter } from '@coderline/alphatab/core';
import { readScore } from '../src/score.js';
import { parseAscii } from '../src/imports.js';
import { arrange } from '../src/music.js';
import { studies } from '../src/studies.js';
import {
  bendAt,
  bendCurve,
  describe,
  mark,
  maxBend,
  pitchCurve,
  previousOnString,
  ringAt,
  slideAt,
  sounding,
  stepsText,
  vibratoAt,
  VIBRATO_DEPTH
} from '../src/techniques.js';

const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, (msg || '') + ` ${a} ≠ ${b}`);
const tab = (e) => ['e|' + e + '|', 'B|----------|', 'G|----------|', 'D|----------|', 'A|----------|', 'E|----------|'].join('\n');
const strip = (notes) => notes.map(({ fret, bend, slide, slideIn, legato, vibrato, dead, harmonic }) =>
  Object.fromEntries(Object.entries({ fret, bend: !!bend, slide, slideIn, legato, vibrato, dead, harmonic }).filter(([, v]) => v)));

test('bend curves rise, hold, release and pre-bend; bendAt follows them', () => {
  const up = { start: 0, end: 1, bend: bendCurve(0, 1, 2) };
  close(bendAt(up, 0), 0);
  close(bendAt(up, 0.125), 1, 'halfway up the rise');
  close(bendAt(up, 0.9), 2, 'held');
  const back = { start: 0, end: 2, bend: bendCurve(0, 2, 2, { release: true }) };
  close(bendAt(back, 1), 2);
  close(bendAt(back, 2), 0, 'released');
  const pre = { start: 0, end: 1, bend: bendCurve(0, 1, 1, { pre: true, release: true }) };
  close(bendAt(pre, 0), 1, 'starts bent');
  close(bendAt(pre, 1), 0);
  assert.equal(maxBend(back), 2);
  assert.deepEqual([0.5, 1, 2, 3, 4].map(stepsText), ['¼', '½', 'full', '1½', '2']);
});

test('slides travel along the string at the end of the note, slide-ins at the start', () => {
  const shift = { start: 0, end: 1, fret: 5, slide: { type: 'legato', semis: 2 } };
  close(slideAt(shift, 0.5), 0, 'still at the written fret');
  close(slideAt(shift, 1), 2, 'arrives at the target');
  assert.ok(slideAt(shift, 0.85) > 0 && slideAt(shift, 0.85) < 2);
  const off = { start: 0, end: 1, fret: 7, slide: { type: 'down' } };
  assert.ok(slideAt(off, 1) < -3);
  const into = { start: 0, end: 1, fret: 7, slideIn: 'below' };
  close(slideAt(into, 0), -3);
  close(slideAt(into, 0.5), 0);
  // The synth glides through the same curve.
  const curve = pitchCurve(shift, 0, 1);
  close(curve[0][1], 0);
  close(curve.at(-1)[1], 2);
  assert.equal(pitchCurve({ start: 0, end: 1 }, 0, 1), null);
});

test('vibrato waits for the attack, stays within its depth and stops with the note', () => {
  const n = { start: 0, end: 2, vibrato: 2 };
  assert.equal(vibratoAt(n, 0.05), 0);
  let top = 0;
  for (let t = 0.2; t < 2; t += 0.01) {
    const v = vibratoAt(n, t);
    assert.ok(v >= 0 && v <= VIBRATO_DEPTH[2] + 1e-9);
    top = Math.max(top, v);
  }
  assert.ok(top > VIBRATO_DEPTH[2] * 0.9, 'reaches its depth');
  assert.equal(vibratoAt(n, 2), 0);
});

test('a string rings hardest when picked, softer for legato, and palm mutes and dead notes die fast', () => {
  const at = (n) => ringAt({ start: 0, end: 2, ...n }, 0.2);
  assert.ok(at({}) > at({ legato: 'hammer' }));
  assert.ok(at({ legato: 'hammer' }) > at({ palmMute: true }));
  assert.ok(at({ dead: true }) < 0.05);
  assert.equal(ringAt({ start: 0, end: 1 }, 1), 0, 'silent once the note ends');
});

test('ASCII tab reads bends, hammer-ons, pull-offs, slides, vibrato, dead notes and harmonics', () => {
  const read = (e) => strip(parseAscii(tab(e), 60).notes);
  assert.deepEqual(read('--7b9-----'), [{ fret: 7, bend: true }], 'the bend target is not a note');
  const bend = parseAscii(tab('--7b9r7---'), 60).notes[0];
  assert.equal(maxBend(bend), 2);
  close(bendAt(bend, bend.end), 0, 'released');
  assert.deepEqual(read('--5h7-----'), [{ fret: 5 }, { fret: 7, legato: 'hammer' }]);
  assert.deepEqual(read('--7p5-----'), [{ fret: 7 }, { fret: 5, legato: 'pull' }]);
  assert.deepEqual(read('--5/7-----'), [{ fret: 5, slide: { type: 'legato', semis: 2 } }, { fret: 7, legato: 'slide' }]);
  assert.deepEqual(read(String.raw`--7\5-----`), [{ fret: 7, slide: { type: 'legato', semis: -2 } }, { fret: 5, legato: 'slide' }]);
  assert.deepEqual(read('-/7-------'), [{ fret: 7, slideIn: 'below' }]);
  assert.deepEqual(read(String.raw`--7\------`), [{ fret: 7, slide: { type: 'down' } }]);
  assert.deepEqual(read('--7~~-5---'), [{ fret: 7, vibrato: 1 }, { fret: 5 }]);
  assert.deepEqual(read('--x-5-----'), [{ dead: true }, { fret: 5 }]);
  const [harmonic] = parseAscii(tab('-<12>-----'), 60).notes;
  assert.equal(harmonic.fret, 12);
  assert.equal(sounding(harmonic), 76, 'an octave above the open high E');
  const [seven] = parseAscii(['e|----------|', 'B|----------|', 'G|----------|', 'D|-<7>------|', 'A|----------|', 'E|----------|'].join('\n'), 60).notes;
  assert.equal(sounding(seven), 50 + 19, 'fret 7 rings an octave and a fifth above the open D');
});

test('Guitar Pro import keeps bends, slides, hammer-ons, pull-offs, vibrato, mutes, dead notes and harmonics', () => {
  const tex = String.raw`\tempo 60 . :2 7.3{b (0 4)} -.3 :4 5.4{ss} 7.4 5.4{h} 7.4{h} 5.4 7.2{v} 12.1{nh} 7.6{x} 5.5{pm} 7.3{sl} 9.3 7.4{nh} r`;
  const bytes = new exporter.Gp7Exporter().export(importer.ScoreLoader.loadAlphaTex(tex));
  const notes = readScore(bytes, 'Techniques').parts[0].build().notes;
  const [bend, shift, target, h1, h2, p, vib, nh, dead, pm, legato, arrive, nh7] = notes;
  assert.equal(bend.end, 4, 'the tie holds the bent note on');
  close(bendAt(bend, 3.5), 2, 'and keeps it bent');
  assert.deepEqual(shift.slide, { type: 'shift', semis: 2 });
  assert.equal(target.legato, undefined, 'a shift slide picks the next note');
  assert.equal(h1.legato, undefined);
  assert.equal(h2.legato, 'hammer');
  assert.equal(p.legato, 'pull');
  assert.equal(vib.vibrato, 1);
  assert.deepEqual(nh.harmonic, { type: 'natural', midi: 76 });
  assert.ok(dead.dead, 'dead notes are kept, not dropped');
  assert.ok(pm.palmMute);
  assert.deepEqual(legato.slide, { type: 'legato', semis: 2 });
  assert.equal(arrive.legato, 'slide', 'a legato slide does not pick the note it reaches');
  assert.equal(nh7.midi, 57, 'fingering uses the fretted pitch');
  assert.equal(sounding(nh7), 69, 'the guide plays the harmonic');
});

test('arranging and fingering edits keep techniques', () => {
  const [a, b] = arrange([
    { string: 3, fret: 7, start: 0, end: 1, bend: [[0, 0], [0.2, 2]], vibrato: 1 },
    { string: 3, fret: 5, start: 1, end: 2, legato: 'pull' }
  ]);
  assert.deepEqual(a.bend, [[0, 0], [0.2, 2]]);
  assert.equal(a.vibrato, 1);
  assert.equal(b.legato, 'pull');
  assert.equal(previousOnString([a, b], b), a);
});

test('Slow Burn demonstrates every technique, and the guide explains each one', () => {
  const burn = studies.find((s) => s.id === 'burn');
  const has = (key) => burn.notes.some((n) => n[key]);
  for (const key of ['bend', 'slide', 'slideIn', 'legato', 'vibrato', 'palmMute', 'dead', 'harmonic']) assert.ok(has(key), key);
  const slide = burn.notes.find((n) => n.slide?.type === 'legato');
  const next = burn.notes.find((n) => n.start >= slide.end - 1e-9 && n.string === slide.string);
  assert.equal(slide.fret + slide.slide.semis, next.fret);
  assert.equal(next.legato, 'slide');
  const bend = burn.notes.find((n) => n.bend);
  assert.deepEqual(describe(bend), ['Bend a full step']);
  assert.equal(mark(bend), 'b');
  assert.match(describe(burn.notes.find((n) => n.harmonic)).join(), /touch the string right above fret 12/);
  assert.match(describe(burn.notes.find((n) => n.legato === 'pull')).join(), /Pull-off/);
});
