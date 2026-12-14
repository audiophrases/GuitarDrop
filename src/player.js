import { after, clamp, frequency } from './music.js';
import { mapTime } from './alignment.js';
import { pitchCurve, sounding, VIBRATO_DEPTH, VIBRATO_RATE, vibratoStart } from './techniques.js';

// The synthesized guide plays the written notes unless a recording is attached,
// since the recording already carries the song. A track's own choice wins.
export const guideOn = (track) => track.guide ?? !track.backing;
// Share of the gap to the recording the tab clock closes on each tick. Small
// steps smooth out the jitter of the media clock: about a quarter second to
// settle.
const FOLLOW = 0.1;
// Beyond this gap the recording jumps to the tab instead, after a seek or a stall.
const RESYNC = 0.16;

export class Player {
  constructor(track) {
    this.speed = 1;
    this.click = false;
    this.sources = new Set();
    this.token = 0;
    this.load(track);
  }
  load(track) {
    this.pause();
    this.track = track;
    this.position = 0;
    this.loop = null;
    this.setBacking(track.backing, track.offset || 0);
  }
  async unlock() {
    this.ctx ||= new AudioContext();
    if (this.ctx.state !== 'running') await this.ctx.resume();
    return this.ctx;
  }
  warp(t, inverse = false) {
    return mapTime(this.audio ? this.track.alignment?.anchors : null, t, inverse);
  }
  get time() {
    if (!this.playing) return this.position || 0;
    const elapsed = (this.ctx.currentTime - this.anchor) * this.speed;
    return clamp(this.warp(this.warp(this.position) + elapsed, true), 0, this.track.duration);
  }
  setBacking(file, offset) {
    this.retire();
    const old = this.audio,
      oldUrl = this.url;
    this.audio = null;
    this.url = null;
    this.offset = offset;
    if (file) {
      this.url = URL.createObjectURL(file);
      const el = new Audio(this.url);
      el.preload = 'auto';
      el.preservesPitch = true;
      el.onerror = () => {
        if (this.audio === el) this.onError?.('The browser could not decode this backing track.');
      };
      this.audio = el;
    }
    if (!old) return;
    const leaving = {
      drop: () => {
        if (this.leaving !== leaving) return;
        this.leaving = null;
        clearTimeout(leaving.timer);
        old.pause();
        old.removeAttribute('src');
        old.load();
        URL.revokeObjectURL(oldUrl);
      }
    };
    this.leaving = leaving;
    // Swapping recordings mid-song keeps the old one sounding until the new
    // one starts, so there is no gap while it loads.
    if (this.audio && (this.playing || this.starting) && !old.paused) {
      const next = this.audio;
      // The new recording starts a little late. Once it runs, line it up with
      // the song, then let the old one go.
      const settle = () => {
        const target = this.warp(this.time) + this.offset;
        if (this.audio === next && this.playing && Math.abs(next.currentTime - target) > 0.03 && target < next.duration) {
          next.addEventListener('seeked', leaving.drop, { once: true });
          next.currentTime = target;
        } else leaving.drop();
      };
      next.addEventListener('playing', settle, { once: true });
      next.addEventListener('error', leaving.drop, { once: true });
      leaving.timer = setTimeout(leaving.drop, 2000);
    } else leaving.drop();
  }
  // Stop a recording that is still handing over to its replacement.
  retire() {
    this.leaving?.drop();
  }
  async syncAudio(force = false) {
    const el = this.audio;
    if (!el) return;
    const target = this.warp(this.time) + this.offset;
    el.playbackRate = this.speed;
    if (target < 0 || target >= el.duration) {
      el.pause();
      return;
    }
    const drift = el.currentTime - target;
    if (force || Math.abs(drift) > RESYNC) el.currentTime = target;
    else if (this.playing && !el.paused && !el.seeking) this.follow(drift);
    if (el.paused && (this.playing || this.starting)) await el.play();
  }
  // The recording keeps the beat: the tab clock eases toward where the
  // recording really is, so the song's timing offset alone decides how the
  // two line up, however late the recording started this time.
  follow(drift) {
    this.anchor -= (drift * FOLLOW) / this.speed;
  }
  async play() {
    if (this.playing || this.starting) return;
    const token = ++this.token;
    this.starting = true;
    try {
      await this.unlock();
      if (token !== this.token) return;
      if (this.position >= this.track.duration - 0.001) this.position = 0;
      if (this.loop && (this.position < this.loop.a || this.position >= this.loop.b))
        this.position = this.loop.a;
      await this.syncAudio(true);
      if (token !== this.token) return;
      this.playing = true;
      this.resetClock(this.position);
      this.tick();
      this.timer = setInterval(() => this.tick(), 24);
    } catch (e) {
      if (token === this.token) {
        this.pause();
        this.onError?.(e.message || 'Playback could not start.');
      }
    } finally {
      if (token === this.token) this.starting = false;
    }
  }
  pause() {
    this.position = this.time;
    this.playing = this.starting = false;
    this.token++;
    clearInterval(this.timer);
    this.retire();
    this.audio?.pause();
    this.silence();
  }
  silence() {
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {}
    }
    this.sources.clear();
  }
  resetClock(time) {
    this.silence();
    this.position = time;
    this.anchor = this.ctx?.currentTime || 0;
    this.next = after(this.track.notes, time - 0.00001);
    this.nextClick = time - 0.00001;
    if (this.playing && guideOn(this.track)) {
      // Resume sustained notes when the cursor is inside a chord or held note.
      for (let i = this.next - 1; i >= 0; i--) {
        const n = this.track.notes[i];
        if (n.end > time) this.voice(n, time, Math.min(n.end, this.loop?.b ?? Infinity));
      }
    }
  }
  // Chart time to audio-clock time.
  at(t) {
    return Math.max(this.ctx.currentTime, this.anchor + (this.warp(t) - this.warp(this.position)) / this.speed);
  }
  seek(time) {
    this.resetClock(clamp(time, 0, this.track.duration));
    if (this.playing) this.syncAudio(true).catch((e) => this.audioError(e));
  }
  setSpeed(rate) {
    const t = this.time;
    this.speed = rate;
    this.seek(t);
  }
  audioError(error) {
    if (error.name === 'AbortError') return;
    this.pause();
    this.onError?.(error.message || 'Backing playback failed.');
  }
  tick() {
    if (!this.playing) return;
    let now = this.time;
    if (this.loop && now >= this.loop.b) {
      this.seek(this.loop.a);
      now = this.time;
    } else if (now >= this.track.duration) {
      this.pause();
      this.position = this.track.duration;
      return;
    }
    const limit = this.loop?.b ?? this.track.duration;
    const horizon = Math.min(this.warp(this.warp(now) + 0.12 * this.speed, true), limit);
    const when = (t) => this.at(t);
    const notes = this.track.notes,
      guide = guideOn(this.track);
    while (this.next < notes.length && notes[this.next].start < horizon) {
      const n = notes[this.next++];
      if (guide && n.end > now) this.voice(n, Math.max(now, n.start), Math.min(n.end, limit));
    }
    if (this.click) {
      const tempos = this.track.tempos || [{ start: 0, beat: 0, bpm: this.track.bpm }];
      let i = Math.max(0, after(tempos, Math.max(0, this.nextClick)) - 1);
      for (; i < tempos.length && tempos[i].start < horizon; i++) {
        const segment = tempos[i],
          step = 60 / segment.bpm;
        const from = Math.max(now - 0.03, segment.start, this.nextClick);
        const first = Math.ceil(segment.beat + (from - segment.start) / step - 0.0000001);
        for (let beat = first; ; beat++) {
          const t = segment.start + (beat - segment.beat) * step;
          if (t >= Math.min(horizon, tempos[i + 1]?.start ?? Infinity)) break;
          this.click(beat % 4 === 0 ? 1200 : 850, when(t));
        }
      }
    }
    this.nextClick = horizon;
    if (this.audio && !this.syncing) {
      this.syncing = true;
      this.syncAudio()
        .catch((e) => this.audioError(e))
        .finally(() => {
          this.syncing = false;
        });
    }
  }
  // Keep a scheduled source so pause and seek can stop it.
  keep(source, ...nodes) {
    this.sources.add(source);
    source.onended = () => {
      this.sources.delete(source);
      source.disconnect();
      nodes.forEach((n) => n.disconnect());
    };
  }
  click(hz, when) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(0.09, when + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.056);
    osc.connect(gain).connect(ctx.destination);
    this.keep(osc, gain);
    osc.start(when);
    osc.stop(when + 0.059);
  }
  // The guide sound of one note from chart time `from` to `to`, following its
  // techniques the way the fretboard draws them (see techniques.js).
  voice(n, from, to) {
    if (to <= from) return;
    const ctx = this.ctx;
    const begin = this.at(from);
    if (n.dead) return this.thud(begin);
    const length = Math.min((this.warp(to) - this.warp(from)) / this.speed, n.palmMute ? 0.15 : n.harmonic ? 2.5 : 2);
    const stop = begin + length;
    const osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.type = n.harmonic ? 'sine' : 'triangle';
    const hz = frequency(sounding(n));
    const curve = pitchCurve(n, from, this.warp(this.warp(from) + length * this.speed, true));
    if (curve)
      curve.forEach(([t, semis], i) => {
        const value = hz * 2 ** (semis / 12);
        if (i) osc.frequency.linearRampToValueAtTime(value, this.at(t));
        else osc.frequency.setValueAtTime(value, begin);
      });
    else osc.frequency.value = hz;
    if (n.vibrato) {
      // Pitch swings between the note and its depth, like a repeated small bend.
      const on = this.at(Math.max(from, vibratoStart(n))),
        cents = VIBRATO_DEPTH[n.vibrato] * 50;
      if (on < stop) {
        const lfo = ctx.createOscillator(),
          swing = ctx.createGain();
        lfo.frequency.value = VIBRATO_RATE * this.speed;
        for (const param of [swing.gain, osc.detune]) {
          param.setValueAtTime(0, on);
          param.linearRampToValueAtTime(cents, on + 0.12 / this.speed);
        }
        lfo.connect(swing).connect(osc.detune);
        this.keep(lfo, swing);
        lfo.start(on);
        lfo.stop(stop + 0.02);
      }
    }
    // Hammer-ons, pull-offs, legato slides and taps are not picked: softer onset.
    const soft = n.legato || n.tap;
    gain.gain.setValueAtTime(0.0001, begin);
    gain.gain.exponentialRampToValueAtTime(soft ? 0.1 : n.harmonic ? 0.13 : 0.16, begin + (soft ? 0.012 : 0.004));
    gain.gain.exponentialRampToValueAtTime(0.0001, stop + 0.016);
    osc.connect(gain).connect(ctx.destination);
    this.keep(osc, gain);
    osc.start(begin);
    osc.stop(stop + 0.019);
  }
  // A dead note: a short muted scrape instead of a pitch.
  thud(when) {
    const ctx = this.ctx;
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.05), ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    }
    const src = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    src.buffer = this.noise;
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 0.8;
    gain.gain.value = 0.35;
    src.connect(filter).connect(gain).connect(ctx.destination);
    this.keep(src, filter, gain);
    src.start(when);
  }
}
