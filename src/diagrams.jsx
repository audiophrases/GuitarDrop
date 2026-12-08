import React, { useEffect, useRef, useState } from 'react';
import { Activity, ChevronDown, ListMusic } from 'lucide-react';
import { after, AHEAD_CHOICES, aheadOpacity, aheadSteps, atTime, noteName, clamp } from './music.js';
import {
  bendAt,
  bendSide,
  describe,
  maxBend,
  picked,
  previousOnString,
  ringAt,
  slideAt,
  slideInFrom,
  slideReach,
  sounding,
  stepsText,
  VIBRATO_RATE,
  vibratoAt
} from './techniques.js';

function useWidth() {
  const ref = useRef(null);
  const [width, set] = useState(730);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => set(Math.max(250, entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}
// Animation time: the player's clock on every frame while playing, and the
// transport position otherwise (paused, seeking or stepping).
function useFrameTime(time, running, clock) {
  const [frame, setFrame] = useState(time);
  useEffect(() => {
    if (!running) return;
    let id;
    const tick = () => {
      setFrame(clock());
      id = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, [running, clock]);
  return running ? frame : time;
}
function useReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduce, setReduce] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    const change = () => setReduce(list.matches);
    list.addEventListener('change', change);
    return () => list.removeEventListener('change', change);
  }, []);
  return reduce;
}
const stringLabel = (tuning, i) => {
  const pitch = noteName(tuning[i]).replace(/\d/g, '');
  return i === 0 ? pitch.toLowerCase() : pitch;
};
// An arrowhead pointing along `angle` (degrees, 0 = right, 90 = down).
const Head = ({ x, y, angle, size = 6, fill }) => (
  <path
    d={'M 0 0 L ' + -size + ' ' + -size * 0.6 + ' L ' + -size + ' ' + size * 0.6 + ' Z'}
    transform={'translate(' + x + ' ' + y + ') rotate(' + angle + ')'}
    fill={fill}
  />
);

const BEND_PX = 11; // string travel per semitone: a full-step bend moves about one string
const LIFT = 0.18; // seconds a lifted finger takes to fade
const HINT = '#ffb18b';

export function Fretboard({ track, index, time, clock, running, ahead, setAhead }) {
  const [ref, width] = useWidth();
  const t = useFrameTime(time, running, clock);
  const still = useReducedMotion();
  const { active, upcoming } = atTime(index, t, ahead);
  const current = active[0] || upcoming[0];
  const position = current?.position || 1;
  // A natural harmonic sits on the fret wire, so the next cell must be in view too.
  const reach = (n) => (n.harmonic?.type === 'natural' && n.fret ? [n.fret, n.fret + 1] : [n.fret]);
  const fretted = active.flatMap(reach).filter(Boolean);
  const minHeld = fretted.length ? Math.min(...fretted) : position;
  const maxHeld = fretted.length ? Math.max(...fretted) : position;
  const count = Math.max(width < 500 ? 7 : 12, maxHeld - minHeld + 1);
  const left = 43,
    right = width - 18;
  const visible = [...active, ...upcoming].flatMap(reach).filter(Boolean);
  const highest = visible.length ? Math.max(...visible) : position + 3;
  const lowest = visible.length ? Math.min(...visible) : position;
  const desired = Math.min(lowest, Math.max(1, highest - count + 1));
  const base = clamp(desired, Math.max(1, maxHeld - count + 1), Math.min(minHeld, 25 - count));
  const cell = (right - left) / count;
  const x = (fret) => (fret === 0 ? left - 12 : left + (fret - base + 0.5) * cell);
  // Fractional frets for slides; fret wires for harmonics and the string ends.
  const fx = (fret) => (fret <= 0.001 ? left - 12 : left + (Math.max(fret, 0.5) - base + 0.5) * cell);
  const wire = (fret) => left + (fret - base + 1) * cell;
  const nut = wire(0),
    bridge = wire(Math.max(30, base + count + 8));
  const y = (string) => 52 + (string - 1) * 24;
  const cols = Array.from({ length: count }, (_, i) => base + i);
  const inView = (n) => !n.fret || reach(n).every((f) => cols.includes(f));
  const posStart = Math.max(position, base),
    posEnd = Math.min(position + 3, base + count - 1);
  const startX = left + (posStart - base) * cell,
    endX = left + (posEnd - base + 1) * cell;

  // Where a fingertip is: along the string for slides, across it for bends and vibrato.
  const travel = (n, when = t) =>
    n.fret > 0
      ? clamp((bendAt(n, when) + (still ? 0 : vibratoAt(n, when))) * BEND_PX, -48, 48) * bendSide(n.string)
      : 0;
  const tip = (n, when = t) => ({
    x: n.harmonic?.type === 'natural' ? wire(n.fret) : fx(n.fret + slideAt(n, when)),
    y: y(n.string) + travel(n, when)
  });
  const held = {};
  for (const n of active) held[n.string] = n;

  // A string is pinned at the nut and the bridge, so a bend kinks it at the finger.
  const stringY = (s, px) => {
    const n = held[s],
      lift = n ? travel(n) : 0;
    if (!lift) return y(s);
    const f = tip(n).x;
    return (
      y(s) +
      lift *
        (px <= f
          ? clamp((px - nut) / Math.max(1, f - nut), 0, 1)
          : clamp((bridge - px) / Math.max(1, bridge - f), 0, 1))
    );
  };
  const stringPath = (s, offset = 0) => {
    const n = held[s];
    if (!n || !travel(n)) return 'M ' + left + ' ' + (y(s) + offset) + ' H ' + right;
    const f = tip(n);
    return (
      'M ' + left + ' ' + (stringY(s, left) + offset) +
      ' L ' + f.x + ' ' + (f.y + offset) +
      ' L ' + right + ' ' + (stringY(s, right) + offset)
    );
  };
  // A picked string blurs between the finger and the bridge, then settles.
  const vibration = (n) => {
    const ring = still ? 0 : ringAt(n, t);
    if (ring < 0.03) return null;
    const from = n.fret > 0 ? tip(n).x : nut;
    if (from >= right) return null;
    const amp = 3.4 * ring * (0.82 + 0.18 * Math.sin(t * 190));
    const points = [];
    for (let k = 0; k <= 24; k++) {
      const px = from + ((right - from) * k) / 24;
      points.push([px, stringY(n.string, px), amp * Math.sin((Math.PI * (px - from)) / (bridge - from))]);
    }
    const top = points.map(([px, py, a]) => px + ' ' + (py - a)).join(' L ');
    const bottom = points
      .reverse()
      .map(([px, py, a]) => px + ' ' + (py + a))
      .join(' L ');
    return (
      <path key={'v' + n.id} d={'M ' + top + ' L ' + bottom + ' Z'} fill="#ffe3c9" opacity={0.2 + 0.4 * ring} />
    );
  };

  // Hints that show where a technique goes: slide tracks, bend targets, legato arcs.
  const track_ = (n, a, b, opacity, key) => {
    const x1 = fx(a),
      x2 = fx(b),
      sy = y(n.string),
      dir = x2 >= x1 ? 1 : -1;
    if (Math.abs(x2 - x1) < 4) return null;
    return (
      <g key={key} opacity={opacity}>
        <path
          d={'M ' + x1 + ' ' + sy + ' H ' + (x2 - dir * 12)}
          stroke={HINT}
          strokeWidth="3"
          strokeDasharray="1 5"
          strokeLinecap="round"
        />
        <Head x={x2 - dir * 12} y={sy} angle={dir > 0 ? 0 : 180} fill={HINT} />
      </g>
    );
  };
  const hints = (n, opacity) => {
    if (!inView(n)) return [];
    const out = [];
    if (n.slide) out.push(track_(n, n.fret, n.fret + slideReach(n), opacity * (n.slide.semis ? 0.9 : 0.6), 's' + n.id));
    if (n.slideIn) out.push(track_(n, n.fret + slideInFrom(n), n.fret, opacity * 0.7, 'i' + n.id));
    const peak = maxBend(n);
    if (peak >= 0.2) {
      const x0 = fx(n.fret),
        y0 = y(n.string),
        side = bendSide(n.string);
      const ty = y0 + clamp(peak * BEND_PX, 0, 48) * side;
      out.push(
        <g key={'b' + n.id} opacity={opacity}>
          {Math.abs(ty - y0) > 26 && (
            <>
              <path d={'M ' + x0 + ' ' + (y0 + side * 13) + ' V ' + (ty - side * 17)} stroke={HINT} strokeWidth="2" />
              <Head x={x0} y={ty - side * 12} angle={side > 0 ? 90 : -90} fill={HINT} size={5} />
            </>
          )}
          <circle cx={x0} cy={ty} r="11.5" fill="none" stroke={HINT} strokeWidth="1.6" strokeDasharray="3 3" />
          <text x={x0 + 17} y={ty + 4} fontSize="10.5" fontWeight="750" fill="#ffd2b6">
            {stepsText(peak)}
          </text>
        </g>
      );
    }
    if (n.legato === 'hammer' || n.legato === 'pull') {
      const prev = previousOnString(track.notes, n);
      if (prev && n.start - prev.end < 0.05 && inView(prev)) {
        const x1 = fx(prev.fret),
          x2 = fx(n.fret),
          sy = y(n.string),
          mid = (x1 + x2) / 2;
        out.push(
          <g key={'l' + n.id} opacity={opacity}>
            <path
              d={'M ' + x1 + ' ' + (sy - 12) + ' Q ' + mid + ' ' + (sy - 32) + ' ' + x2 + ' ' + (sy - 12)}
              fill="none"
              stroke="#ffc9a8"
              strokeWidth="1.6"
            />
            <text x={mid} y={sy - 25} textAnchor="middle" fontSize="10" fontWeight="800" fill="#ffe0cc">
              {n.legato === 'hammer' ? 'H' : 'P'}
            </text>
          </g>
        );
      }
    }
    return out;
  };
  // Small marks next to a marker: vibrato waves and palm mutes.
  const squiggle = (n, px, py, opacity, phase) => {
    const amp = n.vibrato > 1 ? 3.4 : 2.4;
    let d = 'M ' + (px + 14) + ' ' + (py - 13);
    for (let k = 1; k <= 12; k++) d += ' L ' + (px + 14 + k * 1.8) + ' ' + (py - 13 + Math.sin(k * 1.05 + phase) * amp);
    return <path key={'w' + n.id} d={d} fill="none" stroke="#ffcfb0" strokeWidth="1.4" opacity={opacity} />;
  };

  const marker = (n, { live, opacity = 1, at, scale = 1, key }) => {
    const { x: mx, y: my } = at;
    const r = live ? 12.5 : 10;
    const tapped = n.tap && !n.dead;
    const fill = live ? (tapped ? '#8fd0ec' : '#ff8b5a') : '#314c48';
    const stroke = live ? (tapped ? '#c7ecfa' : '#ffb18b') : '#9bbcb0';
    const how = describe(n);
    let body;
    if (n.dead)
      body = (
        <path
          d={'M ' + (mx - 7) + ' ' + (my - 7) + ' L ' + (mx + 7) + ' ' + (my + 7) + ' M ' + (mx + 7) + ' ' + (my - 7) + ' L ' + (mx - 7) + ' ' + (my + 7)}
          stroke={live ? '#ff8b5a' : '#9bbcb0'}
          strokeWidth={live ? 3.4 : 2.4}
          strokeLinecap="round"
        />
      );
    else if (n.harmonic)
      body = (
        <rect
          x={mx - r * 0.82}
          y={my - r * 0.82}
          width={r * 1.64}
          height={r * 1.64}
          transform={'rotate(45 ' + mx + ' ' + my + ')'}
          fill={live ? '#ffd27f' : fill}
          stroke={live ? '#ffeecb' : stroke}
          strokeWidth={live ? 1.6 : 1.3}
          strokeDasharray={live ? undefined : '3 2'}
        />
      );
    else
      body = (
        <circle
          cx={mx}
          cy={my}
          r={r}
          fill={fill}
          stroke={stroke}
          strokeWidth={live ? 1.6 : 1.3}
          strokeDasharray={live ? undefined : '3 2'}
        />
      );
    return (
      <g
        key={key ?? n.id}
        className={live ? 'live-marker' : 'future-marker'}
        style={{ opacity }}
        transform={scale !== 1 ? 'translate(' + mx + ' ' + my + ') scale(' + scale + ') translate(' + -mx + ' ' + -my + ')' : undefined}
      >
        <title>
          {noteName(sounding(n))} · string {n.string}, fret {n.fret}, finger {n.finger || 'open'}
          {how.length ? ' · ' + how.join(' · ') : ''}
        </title>
        {live && !n.dead && <circle cx={mx} cy={my} r="18" fill={tapped ? '#8fd0ec' : '#ff8758'} opacity=".14" />}
        {body}
        {!n.dead && (
          <text
            x={mx}
            y={my + 4}
            textAnchor="middle"
            fill={live ? '#281911' : '#e0ece4'}
            fontSize={live ? 12 : 10}
            fontWeight="700"
          >
            {tapped ? 'T' : n.finger || 'O'}
          </text>
        )}
      </g>
    );
  };

  // Upcoming notes, faded by how far ahead they are; a spot played again keeps its nearest marker.
  const steps = aheadSteps(upcoming);
  const seen = new Set(active.map((n) => n.string + ':' + n.fret));
  const ghost = upcoming.filter((n) => {
    const key = n.string + ':' + n.fret;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const fade = (n) => aheadOpacity(steps.get(n.id), ahead);
  // Fingers that just lifted fade out; a pull-off flicks the string toward the floor.
  const lifted = [];
  if (!still) {
    const notes = track.notes,
      next = after(notes, t);
    for (let i = next - 1; i >= 0 && i >= next - 40; i--) {
      const n = notes[i];
      if (n.end > t || t - n.end > LIFT || n.dead || !n.fret || !inView(n)) continue;
      const end = tip(n, n.end - 0.0001),
        now = held[n.string];
      if (now && Math.abs(tip(now).x - end.x) < 2) continue;
      const p = (t - n.end) / LIFT;
      const flick = now?.legato === 'pull' ? -10 * p : 0;
      lifted.push(
        marker(n, { live: true, opacity: 0.55 * (1 - p), at: { x: end.x, y: end.y + flick }, scale: 1 - 0.3 * p, key: 'lift' + n.id })
      );
    }
  }

  return (
    <section className="fret-stage">
      <div className="stage-head">
        <h2>
          <Activity size={19} /> Live fretboard
        </h2>
        <label className="ahead">
          <select aria-label="Look-ahead notes" value={ahead} onChange={(e) => setAhead(+e.target.value)}>
            {AHEAD_CHOICES.map((n) => (
              <option key={n} value={n}>
                {n ? n + ' notes ahead' : 'Look-ahead off'}
              </option>
            ))}
          </select>
          <ChevronDown size={13} />
        </label>
      </div>
      <div className="neck" ref={ref}>
        <svg
          role="img"
          aria-label="Guitar fretboard with finger numbers, techniques and the current hand position"
          viewBox={'0 0 ' + width + ' 218'}
        >
          <defs>
            <linearGradient id="wood" x2="0" y2="1">
              <stop stopColor="#383931" />
              <stop offset=".48" stopColor="#494438" />
              <stop offset="1" stopColor="#30352e" />
            </linearGradient>
            <pattern id="grain" width="211" height="19" patternUnits="userSpaceOnUse">
              <path
                d="M0 5 Q42 0 92 6 T211 4 M0 12 Q31 15 69 11 T143 12 T211 10"
                stroke="#b8996c"
                strokeOpacity=".1"
                strokeWidth=".7"
                fill="none"
              />
            </pattern>
          </defs>
          <rect x={left} y="39" width={right - left} height="147" rx="3" fill="url(#wood)" />
          <rect x={left} y="39" width={right - left} height="147" fill="url(#grain)" />
          {posStart <= posEnd && (
            <rect x={startX} y="39" width={endX - startX} height="147" fill="#f3a570" opacity=".07" />
          )}
          {cols.map((f) => (
            <g key={f}>
              <text
                x={x(f)}
                y="23"
                textAnchor="middle"
                fill={f >= position && f < position + 4 ? '#efc5a5' : '#adb4a9'}
                fontSize="11"
              >
                {f}
              </text>
              <line
                x1={x(f) + cell / 2}
                x2={x(f) + cell / 2}
                y1="39"
                y2="186"
                stroke="#9c9b8a"
                strokeWidth="2"
              />
              <line x1={x(f) + cell / 2 - 1.6} x2={x(f) + cell / 2 - 1.6} y1="39" y2="186" stroke="#5d6055" />
              {[3, 5, 7, 9].includes(f % 12) && (
                <circle cx={x(f)} cy="112" r={4.5} fill="#babea9" opacity=".67" />
              )}
              {f % 12 === 0 &&
                [89, 136].map((c) => (
                  <circle key={c} cx={x(f)} cy={c} r={4.5} fill="#babea9" opacity=".67" />
                ))}
            </g>
          ))}
          <rect
            x={left - 2}
            y="39"
            width={base === 1 ? 5 : 2}
            height="147"
            fill={base === 1 ? '#cec7ae' : '#908e7e'}
          />
          {track.tuning.map((_, i) => (
            <g key={i}>
              <text x="12" y={y(i + 1) + 4} textAnchor="middle" fontSize="12" fill="#c6cec3">
                {stringLabel(track.tuning, i)}
              </text>
              <path d={stringPath(i + 1, 1.5)} fill="none" stroke="#20231d" strokeWidth={0.9 + i * 0.35} />
              <path
                d={stringPath(i + 1)}
                fill="none"
                stroke={i > 2 ? '#c3ac86' : '#d6d4c5'}
                strokeWidth={0.75 + i * 0.32}
              />
            </g>
          ))}
          {active.map(vibration)}
          {ghost.flatMap((n) => hints(n, fade(n) * 0.8))}
          {ghost.map((n) => (
            <React.Fragment key={'g' + n.id}>
              {inView(n) &&
                marker(n, {
                  live: false,
                  opacity: fade(n),
                  at: { x: n.harmonic?.type === 'natural' ? wire(n.fret) : fx(n.fret), y: y(n.string) }
                })}
              {inView(n) && n.vibrato && squiggle(n, fx(n.fret), y(n.string), fade(n) * 0.8, 0)}
              {inView(n) && n.palmMute && (
                <text x={fx(n.fret) + 13} y={y(n.string) - 10} fontSize="8.5" fontWeight="700" fill="#cfe0d6" opacity={fade(n)}>
                  PM
                </text>
              )}
            </React.Fragment>
          ))}
          {active.flatMap((n) => hints(n, 0.9))}
          {active
            .filter((n) => n.palmMute)
            .map((n) => (
              <g key={'pm' + n.id}>
                <rect x={right - 42} y={y(n.string) - 8} width="36" height="16" rx="8" fill="#f3e6d8" opacity=".16" />
                <text x={right - 24} y={y(n.string) + 3.5} textAnchor="middle" fontSize="9" fontWeight="750" fill="#f6d7bf">
                  P.M.
                </text>
              </g>
            ))}
          {lifted}
          {active.map((n) => {
            if (!inView(n)) return null;
            const at = tip(n),
              age = t - n.start;
            const effects = [];
            if (!still && picked(n) && !n.dead && age < 0.28) {
              const p = age / 0.28;
              effects.push(
                <circle key="pick" cx={at.x} cy={at.y} r={13 + 22 * p} fill="none" stroke={HINT} strokeWidth={2.2 * (1 - p)} opacity={0.6 * (1 - p)} />
              );
            }
            if (!still && n.harmonic)
              for (const delay of [0, 0.22]) {
                const p = (age - delay) / 0.7;
                if (p > 0 && p < 1)
                  effects.push(
                    <circle key={'chime' + delay} cx={at.x} cy={at.y} r={14 + 30 * p} fill="none" stroke="#ffe3a3" strokeWidth={1.6 * (1 - p)} opacity={0.7 * (1 - p)} />
                  );
              }
            // Hammer-ons and taps land: the finger comes down hard on the fret.
            const lands = !still && (n.legato === 'hammer' || n.tap) && age < 0.16;
            const scale = lands ? 1 + 0.55 * (1 - age / 0.16) ** 2 : 1;
            return (
              <React.Fragment key={'a' + n.id}>
                {effects}
                {marker(n, { live: true, at, scale })}
                {n.vibrato && squiggle(n, at.x, at.y, 0.95, still ? 0 : -t * 2 * Math.PI * VIBRATO_RATE)}
              </React.Fragment>
            );
          })}
          {posStart <= posEnd && (
            <path
              d={'M ' + (startX + 2) + ' 193 v 4 H ' + (endX - 2) + ' v -4'}
              fill="none"
              stroke="#ed996c"
              strokeWidth="1.5"
            />
          )}
        </svg>
      </div>
      <div className="stage-foot">
        <div className="legend">
          <span>
            <i className="live-dot" />
            Current
          </span>
          <span title="Brighter markers come sooner">
            <b className="ghost-dots">
              {Array.from({ length: clamp(ahead, 1, 3) }, (_, i) => (
                <i key={i} className="ghost-dot" style={{ opacity: aheadOpacity(i, clamp(ahead, 1, 3)) }} />
              ))}
            </b>
            Upcoming
          </span>
        </div>
        <span className="pos-label">
          Position {position} <b>·</b> Frets {position}–{Math.min(24, position + 3)}
        </span>
      </div>
    </section>
  );
}

export function Tablature({ track, index, time, seek }) {
  const [ref, width] = useWidth();
  const left = 34,
    right = width - 12,
    cursor = left + (right - left) * 0.13;
  const scale = (((right - left) / (width < 480 ? 5 : 8)) * track.bpm) / 60;
  const toX = (t) => cursor + (t - time) * scale;
  const from = Math.max(0, time - (cursor - left) / scale),
    to = time + (right - cursor) / scale;
  const first = after(track.notes, from - 0.00001);
  const notes = track.notes.slice(first, after(track.notes, to));
  const onsets = index.onsets;
  const y = (s) => 23 + (s - 1) * 15;
  function click(e) {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    if (x < left) return;
    const target = clamp(time + (x - cursor) / scale, 0, track.duration);
    const i = after(onsets, target);
    const closest = [onsets[i - 1], onsets[i]]
      .filter(Number.isFinite)
      .sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0];
    seek(closest !== undefined && Math.abs(closest - target) * scale < 14 ? closest : target);
  }
  const ink = '#a0674b';
  // Printed-tab marks around a fret number: bend arrows, slide lines, h/p arcs,
  // vibrato waves, PM and T.
  function marks(n) {
    const X = toX(n.start),
      Y = y(n.string),
      out = [];
    const line = (key, d) => <path key={key} d={d} fill="none" stroke={ink} strokeWidth="1.3" />;
    if (n.bend) {
      const peak = maxBend(n),
        pre = n.bend[0][1] > 0.25,
        release = n.bend.at(-1)[1] < peak - 0.25;
      if (!pre) {
        out.push(line('b', 'M ' + (X + 9) + ' ' + (Y - 1) + ' Q ' + (X + 16) + ' ' + (Y - 2) + ' ' + (X + 16) + ' ' + (Y - 10)));
        out.push(<Head key="bh" x={X + 16} y={Y - 13} angle={-90} size={4} fill={ink} />);
      }
      out.push(
        <text key="bt" x={X + 19} y={Y - 10} fontSize="8" fontWeight="700" fill={ink}>
          {(pre ? 'pb ' : '') + stepsText(peak)}
        </text>
      );
      if (release) {
        const xe = Math.max(X + 30, toX(n.end) - 6);
        out.push(line('r', 'M ' + (xe - 6) + ' ' + (Y - 13) + ' Q ' + (xe - 6) + ' ' + (Y - 4) + ' ' + (xe - 1) + ' ' + (Y - 3)));
        out.push(<Head key="rh" x={xe + 2} y={Y - 3} angle={0} size={4} fill={ink} />);
      }
    }
    const reach = slideReach(n);
    if (n.slide?.semis) {
      const up = reach > 0;
      out.push(line('s', 'M ' + (X + 10) + ' ' + (Y + (up ? 4 : -4)) + ' L ' + (toX(n.end) - 10) + ' ' + (Y + (up ? -4 : 4))));
    } else if (n.slide) out.push(line('s', 'M ' + (X + 10) + ' ' + (Y + (reach > 0 ? 3 : -3)) + ' l 12 ' + (reach > 0 ? -6 : 6)));
    if (n.slideIn) {
      const below = n.slideIn === 'below';
      out.push(line('i', 'M ' + (X - 22) + ' ' + (Y + (below ? 4 : -4)) + ' L ' + (X - 10) + ' ' + (Y + (below ? -4 : 4))));
    }
    if (n.legato === 'hammer' || n.legato === 'pull') {
      const prev = previousOnString(track.notes, n);
      if (prev && n.start - prev.end < 0.05) {
        const xp = toX(prev.start),
          mid = (xp + X) / 2;
        out.push(line('l', 'M ' + (xp + 5) + ' ' + (Y - 8) + ' Q ' + mid + ' ' + (Y - 19) + ' ' + (X - 5) + ' ' + (Y - 8)));
        out.push(
          <text key="lt" x={mid} y={Y - 15} textAnchor="middle" fontSize="8" fontWeight="700" fill={ink}>
            {n.legato === 'hammer' ? 'h' : 'p'}
          </text>
        );
      }
    }
    if (n.vibrato) {
      const span = clamp(toX(n.end) - X - 16, 8, 40),
        amp = n.vibrato > 1 ? 3 : 2;
      let d = 'M ' + (X + 11) + ' ' + Y;
      for (let k = 1; k <= span / 2; k++) d += ' L ' + (X + 11 + k * 2) + ' ' + (Y + Math.sin(k * 1.2) * amp);
      out.push(line('v', d));
    }
    if (n.palmMute || n.tap)
      out.push(
        <text key="pm" x={X} y={Y - 10} textAnchor="middle" fontSize="7.5" fontWeight="700" fill={ink}>
          {n.tap ? 'T' : 'PM'}
        </text>
      );
    return out.length ? <g key={'m' + n.id}>{out}</g> : null;
  }
  return (
    <section className="tab-card card">
      <div className="card-title">
        <h2>
          <ListMusic size={19} /> Scrolling tab
        </h2>
        <small>Fret numbers</small>
      </div>
      <div ref={ref}>
        <svg
          className="tab-lanes"
          role="img"
          aria-label="Scrolling tablature. Click a fret number to seek."
          viewBox={'0 0 ' + width + ' 116'}
          onClick={click}
        >
          <defs>
            <clipPath id="tab-clip">
              <rect x={left - 10} y="0" width={right - left + 20} height="116" />
            </clipPath>
          </defs>
          {track.tuning.map((_, i) => (
            <g key={i}>
              <text x="11" y={y(i + 1) + 4} textAnchor="middle" fill="#64726c" fontSize="11">
                {stringLabel(track.tuning, i)}
              </text>
              <line x1={left} x2={right} y1={y(i + 1)} y2={y(i + 1)} stroke="#d8dbd2" />
            </g>
          ))}
          <g clipPath="url(#tab-clip)">
            <rect x={cursor - 10} y="10" width="20" height="100" rx="5" fill="#f9ddcd" />
            <path d={'M ' + cursor + ' 8 v 103'} stroke="#d76237" />
            <path d={'M ' + (cursor - 4) + ' 6 h 8 l -4 5 z'} fill="#d76237" />
            {notes.map(marks)}
            {notes.map((n) => {
              const on = n.start <= time + 0.000001 && n.end > time;
              const label = n.dead ? 'x' : n.harmonic?.type === 'natural' ? '<' + n.fret + '>' : n.fret;
              const w = n.harmonic?.type === 'natural' ? 30 : 18;
              return (
                <g key={n.id}>
                  <rect x={toX(n.start) - w / 2} y={y(n.string) - 8} width={w} height="16" rx="4" fill={on ? '#de6a3d' : '#fffefa'} />
                  <text
                    x={toX(n.start)}
                    y={y(n.string) + 4}
                    fill={on ? 'white' : '#32433a'}
                    fontWeight="700"
                    fontSize="13"
                    textAnchor="middle"
                  >
                    {label}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
    </section>
  );
}

// The fretting (left) hand, palm toward you, as when you hold it up to look
// at it. Proportions follow a real open hand: long slender fingers about as
// long as the palm is wide, the middle finger tallest, the pinky short and set
// lower, and a long thumb branching low on the palm out to the left. Each
// digit grows from its base on the palm at an angle (degrees, positive leans
// right).
const DIGITS = [
  { base: [44, 108], angle: -50, length: 50, width: 15, label: 'T', name: 'Thumb' },
  { base: [45, 72], angle: -5, length: 58, width: 12.5, label: '1', name: 'Index' },
  { base: [64, 70], angle: -0.5, length: 66, width: 13, label: '2', name: 'Middle' },
  { base: [82, 74], angle: 3, length: 59, width: 12.5, label: '3', name: 'Ring' },
  { base: [98, 84], angle: 15, length: 43, width: 10.5, label: '4', name: 'Pinky' }
];
// The thumb tapers from its rounded tip into a wide base whose lower edge
// sweeps down into the wrist, as the ball of the thumb does.
const THUMB =
  'M40 94 L16.2 75 A7.5 7.5 0 0 0 6.6 86.4 C18 98 36 110 45 124 C48 132 50 142 51 152 L70 152 L70 100 Z';
// Palm and wrist: the knuckle line across the top, the thumb's root on the
// lower left, and the wrist running off the bottom.
const PALM =
  'M39 96 C38 86 39 76 42 72 C48 66 70 64 82 68 C92 71 101 77 104 88 C106 100 103 114 98 126 C96 132 94 140 93 152 L51 152 C50 142 48 132 46 124 C43 115 40 106 39 96 Z';
const SKIN = '#e1e8dc',
  OUTLINE = '#758977',
  CREASE = '#acbba8',
  ACTIVE = '#d65d31',
  ACTIVE_SKIN = '#f6c3a5';
// A point `d` along a digit from its base, `side` across it.
function along({ base: [x, y], angle }, d, side = 0) {
  const a = (angle * Math.PI) / 180;
  return [x + Math.sin(a) * d + Math.cos(a) * side, y - Math.cos(a) * d + Math.sin(a) * side];
}
// A rounded digit; its root runs under the palm, which hides it.
const digitShape = (d, props) => (
  <rect
    x={d.base[0] - d.width / 2}
    y={d.base[1] - d.length}
    width={d.width}
    height={d.length + 16}
    rx={d.width / 2}
    transform={'rotate(' + d.angle + ' ' + d.base[0] + ' ' + d.base[1] + ')'}
    {...props}
  />
);
const creaseAt = (d, share) => {
  const [x1, y1] = along(d, d.length * share, -(d.width / 2 - 3));
  const [x2, y2] = along(d, d.length * share, d.width / 2 - 3);
  return 'M' + x1 + ' ' + y1 + ' L' + x2 + ' ' + y2;
};
const fingerNames = (list) => list.map((f) => DIGITS[f].name + ' ' + f).join(', ');
// `pressing` are the fingers down now, `focus` the one on the current note,
// `next` the fingers the coming notes in this position need.
export function Hand({ pressing = [], focus, next = [] }) {
  const lit = (i) => i > 0 && pressing.includes(i);
  const coming = (i) => i > 0 && next.includes(i);
  const label =
    'Left hand, palm toward you. ' +
    (pressing.length ? 'Fingers down: ' + fingerNames(pressing) + '.' : 'No fingers down.') +
    (next.length ? ' Next in this position: ' + fingerNames(next) + '.' : '');
  return (
    <svg className="hand" viewBox="-8 -12 126 150" role="img" aria-label={label}>
      {/* Outline first, then the fills on top, so only the outer edge of
          the hand shows a line. */}
      <g strokeWidth="4" strokeLinejoin="round">
        <path d={THUMB} fill={OUTLINE} stroke={OUTLINE} />
        {DIGITS.slice(1).map((d, i) =>
          digitShape(d, { key: i, fill: lit(i + 1) ? ACTIVE : OUTLINE, stroke: lit(i + 1) ? ACTIVE : OUTLINE })
        )}
        <path d={PALM} fill={OUTLINE} stroke={OUTLINE} />
      </g>
      <path d={THUMB} fill={SKIN} />
      {/* A coming finger gets a dashed edge, like the fretboard's next notes. */}
      {DIGITS.slice(1).map((d, i) =>
        digitShape(d, {
          key: i,
          className: 'digit',
          fill: lit(i + 1) ? ACTIVE_SKIN : SKIN,
          ...(coming(i + 1) && { stroke: ACTIVE, strokeWidth: 1.6, strokeDasharray: '3.5 2.5' })
        })
      )}
      <path d={PALM} fill={SKIN} />
      <g fill="none" strokeWidth="1.2" strokeLinecap="round">
        <path d="M101 93 Q80 84 56 85 M43 98 Q66 96 89 107 M46 93 Q46 116 58 136" stroke={CREASE} />
        {DIGITS.map((d, i) => (
          <path
            key={i}
            d={i ? creaseAt(d, 0.3) + ' ' + creaseAt(d, 0.62) : creaseAt(d, 0.55)}
            stroke={lit(i) ? '#e39370' : CREASE}
          />
        ))}
      </g>
      {/* Labels sit just past each tip, so the fingers can stay slender. With
          several fingers down, a ring marks the one on the current note. */}
      {DIGITS.map((d, i) => {
        const [x, y] = along(d, d.length + 8);
        return (
          <g key={i}>
            {lit(i) && <circle cx={x} cy={y} r="7" fill={ACTIVE} />}
            {lit(i) && i === focus && pressing.length > 1 && (
              <circle cx={x} cy={y} r="9.6" fill="none" stroke={ACTIVE} strokeWidth="1.3" />
            )}
            {coming(i) && (
              <circle cx={x} cy={y} r="7" fill="#fffefa" stroke={ACTIVE} strokeWidth="1.3" strokeDasharray="2.6 2" />
            )}
            <text
              x={x}
              y={y + 3.6}
              fontFamily="sans-serif"
              fontSize="10.5"
              fontWeight="700"
              textAnchor="middle"
              fill={lit(i) ? 'white' : coming(i) ? ACTIVE : '#56695a'}
            >
              {d.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
