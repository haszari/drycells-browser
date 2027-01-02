import type { CSSProperties } from 'react';
import { START_ANGLE, SWEEP, knobGeometry, polar } from './knobMath';
import { useKnobInteraction } from './knobInteraction';

// Flat rotary knob: one surface (white) circle with a thin mid-grey border; a
// small ink dot marks the position. No % ring, no needle.
// Ergonomics: vertical drag (up=+, down=−), wheel, arrow keys, Home/End,
// double-click the dial resets to defaultValue; double-click the caption types
// a value (Enter commits, Escape/blur cancels). Shift = fine drag.
// log: exponential mapping (for frequency-style ranges).
// value is live via onChange on every move; onChangeEnd fires once when an
// interaction finishes (pointer release, or each discrete keyboard/wheel/typed
// change) for consumers that persist the final value.

// Caption value with the space + unit rendered smaller (60%) so wide readouts
// fit the fixed knob box without widening it.
export function KnobValue({ shown, unit }: { shown: string; unit?: string }) {
  return (
    <>
      {shown}
      {unit ? <span className="Knob-unit">{` ${unit}`}</span> : null}
    </>
  );
}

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

export default function Knob({
  value,
  onChange,
  onChangeEnd,
  min = 0,
  max = 1,
  step,
  defaultValue,
  size = 48,
  label,
  unit,
  log = false,
  decimals = 2,
  format,
  editable = true,
  disabled = false,
  mode = 'label',
}: KnobProps) {
  const { displayed, ratio, active, editing, draft, setDraft, startEdit, commitEdit, cancelEdit, handlers } =
    useKnobInteraction({
      value,
      min,
      max,
      log,
      step,
      disabled,
      editable,
      defaultValue,
      onChange,
      onChangeEnd,
    });

  // geometry: one surface circle, ink dot near the rim; body radius scales
  // with knob size (~80% for small knobs) while border stroke/dot stay standard.
  const { scale, bodyR, cx, cy, dotR, dotPathR } = knobGeometry(size);
  const currentAngle = START_ANGLE + ratio * SWEEP;
  const dot = polar(cx, cy, dotPathR, currentAngle);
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
        aria-valuetext={`${shown}${unit ? ` ${unit}` : ''}`}
        className="Knob-dial"
        style={{ width: size, height: size }}
        {...handlers}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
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
            {mode === 'value' ? <KnobValue shown={shown} unit={unit} /> : label}
          </span>
          {mode === 'label' && (
            <span className="Knob-caption-value">
              <KnobValue shown={shown} unit={unit} />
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
