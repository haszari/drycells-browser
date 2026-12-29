import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent, WheelEvent } from 'react';

// Flat rotary knob: one surface (white) circle with a thin mid-grey border; a
// small ink dot marks the position. No % ring, no needle.
// Ergonomics: vertical drag (up=+, down=−), wheel, arrow keys, Home/End,
// double-click the dial resets to defaultValue; double-click the caption types
// a value (Enter commits, Escape/blur cancels). Shift = fine drag.
// log: exponential mapping (for frequency-style ranges).
// value is live via onChange on every move; onChangeEnd fires once when an
// interaction finishes (pointer release, or each discrete keyboard/wheel/typed
// change) for consumers that persist the final value.

interface KnobProps {
  value: number;
  onChange: (v: number) => void;
  onChangeEnd?: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: number;
  size?: number;
  label?: string;
  unit?: string;
  log?: boolean;
  decimals?: number;
  format?: (v: number) => string;
  editable?: boolean;
  disabled?: boolean;
  // caption mode: 'label' shows the name and flashes the value while
  // adjusting (default); 'value' shows the formatted value permanently
  mode?: 'label' | 'value';
}

const START_ANGLE = -135;
const SWEEP = 270;
const FULL_RANGE_PX = 200;
const FLASH_MS = 700;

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

export default function Knob({
  value,
  onChange,
  onChangeEnd,
  min = 0,
  max = 1,
  step,
  defaultValue,
  size = 46,
  label,
  unit,
  log = false,
  decimals = 2,
  format,
  editable = true,
  disabled = false,
  mode = 'label',
}: KnobProps) {
  const dragRef = useRef<{ id: number; startY: number; startNorm: number; value: number; changed: boolean } | null>(null);
  const flashTimer = useRef<number | null>(null);
  const [active, setActive] = useState(false);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const displayed = dragValue ?? value;
  const ratio = toNorm(displayed, min, max, log);
  const currentAngle = START_ANGLE + ratio * SWEEP;

  function set(v: number): number {
    const next = snap(clamp(v, min, max), step);
    onChange(next);
    return next;
  }

  // show the value briefly, then fade back to the label
  function flash() {
    setActive(true);
    if (flashTimer.current != null) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setActive(false), FLASH_MS);
  }

  useEffect(
    () => () => {
      if (flashTimer.current != null) window.clearTimeout(flashTimer.current);
    },
    []
  );

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.focus();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // pointer capture can fail (e.g. pointer already released); drag still works
    }
    dragRef.current = {
      id: e.pointerId,
      startY: e.clientY,
      startNorm: toNorm(displayed, min, max, log),
      value: displayed,
      changed: false,
    };
    setDragValue(displayed);
    setActive(true);
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.id) return;
    const dy = d.startY - e.clientY; // up = +
    const fine = e.shiftKey ? 0.25 : 1;
    const n = clamp(d.startNorm + (dy / FULL_RANGE_PX) * fine, 0, 1);
    const next = set(fromNorm(n, min, max, log));
    d.value = next;
    d.changed = true;
    setDragValue(next);
  }

  function endDrag(e: PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.id) return;
    dragRef.current = null;
    if (d.changed) onChangeEnd?.(d.value);
    setDragValue(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // noop
    }
    flash(); // fade back to label after release
  }

  function onWheel(e: WheelEvent<HTMLDivElement>) {
    if (disabled) return;
    const dir = e.deltaY < 0 ? 1 : -1;
    const inc = step ?? (max - min) / 100;
    const prev = displayed;
    const next = set(displayed + dir * inc * (e.shiftKey ? 0.25 : 1));
    if (next !== prev) onChangeEnd?.(next);
    flash();
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const inc = step ?? (max - min) / 100;
    const prev = displayed;
    let next = prev;
    let handled = true;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      next = set(displayed + inc);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      next = set(displayed - inc);
    } else if (e.key === 'Home') {
      next = set(min);
    } else if (e.key === 'End') {
      next = set(max);
    } else {
      handled = false;
    }
    if (handled) {
      e.preventDefault();
      if (next !== prev) onChangeEnd?.(next);
      flash();
    }
  }

  function resetDefault() {
    if (disabled) return;
    const prev = displayed;
    const next = set(defaultValue ?? min);
    if (next !== prev) onChangeEnd?.(next);
  }

  function startEdit() {
    if (disabled) return;
    setDraft(String(displayed));
    setEditing(true);
  }

  function commitEdit() {
    const parsed = Number(draft);
    if (Number.isFinite(parsed)) {
      const prev = displayed;
      const next = set(parsed);
      if (next !== prev) onChangeEnd?.(next);
    }
    setEditing(false);
  }

  function cancelEdit() {
    setEditing(false);
  }

  // geometry: one surface circle, ink dot near the rim; body radius scales
  // with knob size (~80% for small knobs) while border stroke/dot stay standard.
  const scale = size / 46;
  const bodyR = size / 2 - 5 * scale;
  const cx = size / 2;
  const cy = size / 2;
  const dotR = 3.4;
  const dot = polar(cx, cy, bodyR - 3 * scale - dotR, currentAngle);
  const shown = format ? format(displayed) : displayed.toFixed(decimals);
  const rootStyle = { '--knob-size': `${size}px`, '--knob-scale': String(scale) } as CSSProperties;

  return (
    <div
      className={`Knob${active ? ' Knob--active' : ''}${editable && !disabled ? '' : ' Knob--readonly'}${
        disabled ? ' Knob--disabled' : ''
      } Knob--${mode}`}
      style={rootStyle}
    >
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-disabled={disabled || undefined}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={displayed}
        aria-valuetext={format ? format(displayed) : undefined}
        className="Knob-dial"
        style={{ width: size, height: size }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onWheel={onWheel}
        onKeyDown={onKeyDown}
        onDoubleClick={resetDefault}
      >
        <svg width={size} height={size}>
          <circle cx={cx} cy={cy} r={bodyR} className="Knob-body" />
          <circle cx={dot.x} cy={dot.y} r={dotR} className="Knob-dot" />
        </svg>
      </div>
      {(label || mode === 'value') && (
        <div
          className={`Knob-caption${editing ? ' Knob-caption--editing' : ''}`}
          onDoubleClick={editable && !disabled && !editing ? startEdit : undefined}
        >
          <span className="Knob-caption-label">
            {mode === 'value' ? `${shown}${unit ? ` ${unit}` : ''}` : label}
          </span>
          {mode === 'label' && (
            <span className="Knob-caption-value">
              {shown}
              {unit ? ` ${unit}` : ''}
            </span>
          )}
          {editing && (
            <input
              className="Knob-input"
              value={draft}
              autoFocus
              inputMode="decimal"
              aria-label={`${label} value`}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitEdit();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  cancelEdit();
                }
              }}
              onBlur={cancelEdit}
            />
          )}
        </div>
      )}
    </div>
  );
}

// Discrete knob: same look as Knob, but quantised to a fixed set of options.
// The caption always shows the current option label (the value), never a param name.

export interface KnobOption<T extends number | string = number | string> {
  value: T;
  label: string;
}

interface EnumKnobProps<T extends number | string> {
  value: T;
  onChange: (v: T) => void;
  options: KnobOption<T>[];
  size?: number;
  defaultValue?: T;
  disabled?: boolean;
}

export function EnumKnob<T extends number | string>({
  value,
  onChange,
  options,
  size,
  defaultValue,
  disabled = false,
}: EnumKnobProps<T>) {
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const optionLabel = options[index]?.label ?? '';
  const defIndex =
    defaultValue !== undefined ? Math.max(0, options.findIndex((o) => o.value === defaultValue)) : undefined;

  return (
    <Knob
      label={optionLabel}
      value={index}
      min={0}
      max={options.length - 1}
      step={1}
      defaultValue={defIndex}
      size={size}
      decimals={0}
      editable={false}
      disabled={disabled}
      format={(i) => options[Math.round(i)]?.label ?? ''}
      onChange={(i) => {
        const o = options[Math.round(i)];
        if (o) onChange(o.value);
      }}
    />
  );
}
