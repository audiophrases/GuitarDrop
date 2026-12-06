import React, { useEffect, useRef, useState } from 'react';
import { Activity, ChevronDown, ListMusic } from 'lucide-react';
import { after, aheadOpacity, aheadSteps, noteName, clamp } from './music.js';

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
const stringLabel = (tuning, i) => {
  const pitch = noteName(tuning[i]).replace(/\d/g, '');
  return i === 0 ? pitch.toLowerCase() : pitch;
};
export function Fretboard({ track, active, upcoming, ahead, setAhead }) {
  const [ref, width] = useWidth();
  const current = active[0] || upcoming[0];
  const position = current?.position || 1;
  const held = active.map((n) => n.fret).filter(Boolean);
  const minHeld = held.length ? Math.min(...held) : position;
  const maxHeld = held.length ? Math.max(...held) : position;
  const count = Math.max(width < 500 ? 7 : 12, maxHeld - minHeld + 1);
  const left = 43,
    right = width - 18;
  const visible = [...active, ...upcoming].map((n) => n.fret).filter(Boolean);
  const highest = visible.length ? Math.max(...visible) : position + 3;
  const lowest = visible.length ? Math.min(...visible) : position;
  const desired = Math.min(lowest, Math.max(1, highest - count + 1));
  const base = clamp(desired, Math.max(1, maxHeld - count + 1), Math.min(minHeld, 25 - count));
  const cell = (right - left) / count;
  const x = (fret) => (fret === 0 ? left - 12 : left + (fret - base + 0.5) * cell);
  const y = (string) => 52 + (string - 1) * 24;
  const cols = Array.from({ length: count }, (_, i) => base + i);
  const posStart = Math.max(position, base),
    posEnd = Math.min(position + 3, base + count - 1);
  const startX = left + (posStart - base) * cell,
    endX = left + (posEnd - base + 1) * cell;
  const seen = new Set(active.map((n) => n.string + ':' + n.fret));
  const steps = aheadSteps(upcoming);
  // A spot played again keeps its nearest marker.
  const ghost = upcoming.filter((n) => {
    const key = n.string + ':' + n.fret;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const marker = (n, live) => {
    if (n.fret && !cols.includes(n.fret)) return null;
    const cx = x(n.fret),
      cy = y(n.string);
    return (
      <g
        key={n.id}
        className={live ? 'live-marker' : 'future-marker'}
        style={{ opacity: live ? 1 : aheadOpacity(steps.get(n.id), ahead) }}
      >
        <title>
          {noteName(n.midi)} · string {n.string}, fret {n.fret}, finger {n.finger || 'open'}
        </title>
        {live && <circle cx={cx} cy={cy} r="18" fill="#ff8758" opacity=".14" />}
        <circle
          cx={cx}
          cy={cy}
          r={live ? 12.5 : 10}
          fill={live ? '#ff8b5a' : '#314c48'}
          stroke={live ? '#ffb18b' : '#9bbcb0'}
          strokeWidth={live ? 1.6 : 1.3}
          strokeDasharray={live ? undefined : '3 2'}
        />
        <text
          x={cx}
          y={cy + 4}
          textAnchor="middle"
          fill={live ? '#281911' : '#e0ece4'}
          fontSize={live ? 12 : 10}
          fontWeight="700"
        >
          {n.finger || 'O'}
        </text>
      </g>
    );
  };
  return (
    <section className="fret-stage">
      <div className="stage-head">
        <h2>
          <Activity size={19} /> Live fretboard
        </h2>
        <label className="ahead">
          <select aria-label="Look-ahead notes" value={ahead} onChange={(e) => setAhead(+e.target.value)}>
            {[0, 1, 2, 3, 4, 6].map((n) => (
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
          aria-label="Guitar fretboard with finger numbers and the current hand position"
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
              <line
                x1={left}
                x2={right}
                y1={y(i + 1) + 1.5}
                y2={y(i + 1) + 1.5}
                stroke="#20231d"
                strokeWidth={0.9 + i * 0.35}
              />
              <line
                x1={left}
                x2={right}
                y1={y(i + 1)}
                y2={y(i + 1)}
                stroke={i > 2 ? '#c3ac86' : '#d6d4c5'}
                strokeWidth={0.75 + i * 0.32}
              />
            </g>
          ))}
          {ghost.map((n) => marker(n, false))}
          {active.map((n) => marker(n, true))}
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
            {notes.map((n) => (
              <g key={n.id}>
                <rect
                  x={toX(n.start) - 9}
                  y={y(n.string) - 8}
                  width="18"
                  height="16"
                  rx="4"
                  fill={n.start <= time + 0.000001 && n.end > time ? '#de6a3d' : '#fffefa'}
                />
                <text
                  x={toX(n.start)}
                  y={y(n.string) + 4}
                  fill={n.start <= time + 0.000001 && n.end > time ? 'white' : '#32433a'}
                  fontWeight="700"
                  fontSize="13"
                  textAnchor="middle"
                >
                  {n.fret}
                </text>
              </g>
            ))}
          </g>
        </svg>
      </div>
    </section>
  );
}

const tips = [
  [28, 53],
  [51, 26],
  [77, 15],
  [101, 25],
  [124, 44]
];
export function Hand({ finger }) {
  return (
    <svg
      className="hand"
      viewBox="0 0 151 113"
      role="img"
      aria-label={'Left hand, ' + (finger ? 'finger ' + finger : 'open string')}
    >
      <path
        d="M53 109 C47 92 36 83 29 69 L20 55 Q16 46 23 43 Q28 40 33 47 L45 62 L42 28 Q41 17 49 16 Q57 15 59 25 L64 52 L66 18 Q66 6 76 5 Q85 5 85 16 L85 51 L91 25 Q93 15 102 16 Q110 17 109 26 L104 59 L114 42 Q118 34 125 36 Q133 39 130 47 L118 79 Q115 93 105 109"
        fill="#e1e8dc"
        stroke="#758977"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M51 71 Q64 65 73 66 M76 85 Q82 71 99 68" fill="none" stroke="#acbba8" strokeWidth="1.3" />
      {tips.slice(1).map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={9} fill={i + 1 === finger ? '#d65d31' : '#c3cfbd'} />
          <text
            x={x}
            y={y + 3.4}
            fontFamily="sans-serif"
            fontSize="10"
            fontWeight="700"
            textAnchor="middle"
            fill={i + 1 === finger ? 'white' : '#485c4c'}
          >
            {i + 1}
          </text>
        </g>
      ))}
    </svg>
  );
}
