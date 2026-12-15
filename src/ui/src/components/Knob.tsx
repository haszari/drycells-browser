import { useRef } from 'react';
import type { KeyboardEvent, PointerEvent, WheelEvent } from 'react';

// Flat rotary knob (beige/C64 theme). SVG arc + needle, no shadows.
// Ergonomics: vertical drag (up=+, down=−), wheel, arrow keys, Home/End,
// double-click/tap resets to defaultValue. Shift = fine drag.
// log: exponential mapping (for frequency-style ranges).

interface KnobProps {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: number;
  size?: number;
  label?: string;
  unit?: string;
  log?: boolean;
  decimals?: number;
}

const START_ANGLE = -135;
const SWEEP = 270;
const FULL_RANGE_PX = 200;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function snap(v: number, step?: number): number {
  if (!step || step <= 0) return Math.round(v * 1000) / 1000;
  return Math.round(v / step) * step;
}

function toNorm(v: number, min: number, max: number, log: boolean): number {
  if (log && min > 0) {
    return clamp(Math.log(v / min) / Math.log(max / min), 0, 1);
  }
  return clamp((v - min) / (max - min), 0, 1);
}

function fromNorm(n: number, min: number, max: number, log: boolean): number {
  if (log && min > 0) return min * Math.pow(max / min, n);
  return min + n * (max - min);
}

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const a = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const s = polar(cx, cy, r, startDeg);
  const e = polar(cx, cy, r, endDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
}

export default function Knob({
  value,
  onChange,
  min = 0,
  max = 1,
  step,
  defaultValue,
  size = 46,
  label,
  unit,
  log = false,
  decimals = 2,
}: KnobProps) {
  const dragRef = useRef<{ startY: number; startNorm: number } | null>(null);

  const ratio = toNorm(value, min, max, log);
  const currentAngle = START_ANGLE + ratio * SWEEP;

  function set(v: number) {
    onChange(snap(clamp(v, min, max), step));
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, startNorm: toNorm(value, min, max, log) };
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return;
    const dy = dragRef.current.startY - e.clientY; // up = +
    const fine = e.shiftKey ? 0.25 : 1;
    const n = clamp(dragRef.current.startNorm + (dy / FULL_RANGE_PX) * fine, 0, 1);
    set(fromNorm(n, min, max, log));
  }

  function onPointerUp() {
    dragRef.current = null;
  }

  function onWheel(e: WheelEvent<HTMLDivElement>) {
    const dir = e.deltaY < 0 ? 1 : -1;
    const inc = step ?? (max - min) / 100;
    set(value + dir * inc * (e.shiftKey ? 0.25 : 1));
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const inc = step ?? (max - min) / 100;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      set(value + inc);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      set(value - inc);
    } else if (e.key === 'Home') {
      e.preventDefault();
      set(min);
    } else if (e.key === 'End') {
      e.preventDefault();
      set(max);
    }
  }

  const r = size / 2 - 6;
  const cx = size / 2;
  const cy = size / 2;
  const needle = polar(cx, cy, r * 0.8, currentAngle);
  const shown = value.toFixed(decimals);

  return (
    <div className="Knob">
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        className="Knob-dial"
        style={{ width: size, height: size }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        onKeyDown={onKeyDown}
        onDoubleClick={() => set(defaultValue ?? min)}
      >
        <svg width={size} height={size}>
          <circle cx={cx} cy={cy} r={r + 4} className="Knob-body" />
          <path d={arcPath(cx, cy, r, START_ANGLE, START_ANGLE + SWEEP)} className="Knob-track" />
          {ratio > 0 && (
            <path d={arcPath(cx, cy, r, START_ANGLE, currentAngle)} className="Knob-arc" />
          )}
          <line x1={cx} y1={cy} x2={needle.x} y2={needle.y} className="Knob-needle" />
        </svg>
      </div>
      {label && <div className="Knob-label">{label}</div>}
      <div className="Knob-value">
        {shown}
        {unit ? <span className="Knob-unit"> {unit}</span> : null}
      </div>
    </div>
  );
}
