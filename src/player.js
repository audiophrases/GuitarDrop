import { after, clamp, frequency } from './music.js';

// The synthesized guide plays the written notes unless a recording is attached,
// since the recording already carries the song. A track's own choice wins.
export const guideOn = (track) => track.guide ?? !track.backing;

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
  get time() {
    if (!this.playing) return this.position || 0;
    return clamp(this.position + (this.ctx.currentTime - this.anchor) * this.speed, 0, this.track.duration);
  }
  setBacking(file, offset) {
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
      URL.revokeObjectURL(this.url);
    }
    this.audio = null;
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
  }
  async syncAudio(force = false) {
    const el = this.audio;
    if (!el) return;
    const target = this.time + this.offset;
    el.playbackRate = this.speed;
    if (target < 0 || target >= el.duration) {
      el.pause();
      return;
    }
    if (force || Math.abs(el.currentTime - target) > 0.16) el.currentTime = target;
    if (el.paused && (this.playing || this.starting)) await el.play();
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
        if (n.end > time)
          this.tone(
            frequency(n.midi),
            this.anchor,
            (Math.min(n.end, this.loop?.b ?? Infinity) - time) / this.speed
          );
      }
    }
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
    const horizon = Math.min(now + 0.12 * this.speed, limit);
    const when = (t) => Math.max(this.ctx.currentTime, this.anchor + (t - this.position) / this.speed);
    const notes = this.track.notes,
      guide = guideOn(this.track);
    while (this.next < notes.length && notes[this.next].start < horizon) {
      const n = notes[this.next++];
      if (guide && n.end > now)
        this.tone(
          frequency(n.midi),
          when(n.start),
          (Math.min(n.end, limit) - Math.max(now, n.start)) / this.speed
        );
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
          this.tone(beat % 4 === 0 ? 1200 : 850, when(t), 0.035, true);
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
  tone(hz, when, length, click = false) {
    if (length <= 0) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator(),
      gain = ctx.createGain();
    const lengthSec = Math.min(length, click ? 0.04 : 2);
    osc.type = click ? 'sine' : 'triangle';
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(click ? 0.09 : 0.16, when + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + lengthSec + 0.016);
    osc.connect(gain).connect(ctx.destination);
    this.sources.add(osc);
    osc.onended = () => {
      this.sources.delete(osc);
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(when);
    osc.stop(when + lengthSec + 0.019);
  }
}
