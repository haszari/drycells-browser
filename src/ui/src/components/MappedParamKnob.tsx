import type { CSSProperties } from 'react';
import { START_ANGLE, SWEEP, knobGeometry, polar } from './knobMath';
import { useKnobInteraction } from './knobInteraction';
import { KnobValue } from './Knob';

// Effect parameter knob owned by a macro mapping: separate from Knob because
// it shows a dim mapped-range arc and the live effective value, and its
// interactions redirect to the controlling macro. Shares dial geometry,
// interaction logic and CSS classes with Knob.

interface MappedParamKnobProps {
  label: string;
  unit?: string;
  value: number; // effective param value (raw units, before scale)
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  size: number;
  scale?: number;
  log?: boolean;
  decimals?: number;
  format?: (v: number) => string;
  // normalized 0–1 interval of the mapped value range on the dial
  arc: [number, number];
  // 'label' shows the name and flashes the value while adjusting (default);
  // 'value' shows the formatted value permanently
  mode?: 'label' | 'value';
  onChange: (v: number) => void;
  onChangeEnd?: (v: number) => void;
}

export default function MappedParamKnob({
  label,
  unit,
  value,
  defaultValue,
  min,
  max,
  step,
  size,
  scale = 1,
  log = false,
  decimals = 2,
  format,
  arc,
  mode = 'label',
  onChange,
  onChangeEnd,
}: MappedParamKnobProps) {
  const { displayed, ratio, active, editing, draft, setDraft, startEdit, commitEdit, cancelEdit, handlers } =
    useKnobInteraction({
      value: value * scale,
      min: min * scale,
      max: max * scale,
      step: step * scale,
      log,
      disabled: false,
      editable: true,
      localDrag: false,
      defaultValue: defaultValue * scale,
      onChange: (v) => onChange(v / scale),
      onChangeEnd: onChangeEnd ? (v) => onChangeEnd(v / scale) : undefined,
    });

  const { scale: knobScale, bodyR, cx, cy, dotR, dotPathR } = knobGeometry(size);
  const currentAngle = START_ANGLE + ratio * SWEEP;
  const dot = polar(cx, cy, dotPathR, currentAngle);
  const shown = format ? format(displayed) : displayed.toFixed(decimals);
  const ariaShown = format ? format(value * scale) : (value * scale).toFixed(decimals);
  const rootStyle = { '--knob-size': `${size}px`, '--knob-scale': String(knobScale) } as CSSProperties;

  // Draw the range arc as a centered circle dash on the dot path: radius comes
  // straight from the known knob size, so it is always concentric with the body
  // and never depends on SVG arc-path endpoint rounding or mount timing.
  const a0 = Math.max(0, Math.min(1, Math.min(arc[0], arc[1])));
  const a1 = Math.max(0, Math.min(1, Math.max(arc[0], arc[1])));
  const arcSpan = a1 - a0;
  const circumference = 2 * Math.PI * dotPathR;
  const arcDash = arcSpan * (SWEEP / 360) * circumference;
  const arcRotation = START_ANGLE - 90 + a0 * SWEEP;

  return (
    <div
      className={`Knob Knob--mapped Knob--${mode}${active ? ' Knob--active' : ''}${editing ? ' Knob--editing' : ''}`}
      style={rootStyle}
      title={label}
    >
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min * scale}
        aria-valuemax={max * scale}
        aria-valuenow={value * scale}
        aria-valuetext={`${ariaShown}${unit ? ` ${unit}` : ''}`}
        className="Knob-dial"
        style={{ width: size, height: size }}
        {...handlers}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle cx={cx} cy={cy} r={bodyR} className="Knob-body" />
          {arcSpan > 0.002 && (
            <circle
              cx={cx}
              cy={cy}
              r={dotPathR}
              className="Knob-arc"
              strokeWidth={dotR * 2 - 2}
              strokeDasharray={`${arcDash} ${circumference}`}
              transform={`rotate(${arcRotation} ${cx} ${cy})`}
            />
          )}
          <circle cx={dot.x} cy={dot.y} r={dotR} className="Knob-dot" />
        </svg>
      </div>
      <div
        className={`Knob-caption${editing ? ' Knob-caption--editing' : ''}`}
        onDoubleClick={!editing ? startEdit : undefined}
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
    </div>
  );
}
