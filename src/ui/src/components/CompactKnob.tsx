import { useRef, type PointerEvent } from 'react';
import { useKnobInteraction } from './knobInteraction';
import { KnobValue } from './Knob';
import Knob from './Knob';

// Compact table knob: shows just the formatted value field at rest; dragging
// replaces it with a normal-size Knob overlaid on the field (absolute, no
// layout space); double-click edits the value inline.
interface CompactKnobProps {
  value: number;
  onChange: (v: number) => void;
  onChangeEnd?: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: number;
  label: string;
  unit?: string;
  log?: boolean;
  decimals?: number;
  format?: (v: number) => string;
  disabled?: boolean;
}

export default function CompactKnob({
  value,
  onChange,
  onChangeEnd,
  min = 0,
  max = 1,
  step,
  defaultValue,
  label,
  unit,
  log = false,
  decimals = 2,
  format,
  disabled = false,
}: CompactKnobProps) {
  const {
    displayed,
    dragging,
    editing,
    draft,
    setDraft,
    startEdit,
    commitEdit,
    cancelEdit,
    handlers,
  } = useKnobInteraction({
    value,
    min,
    max,
    log,
    step,
    disabled,
    editable: true,
    defaultValue,
    onChange,
    onChangeEnd,
  });

  const shown = format ? format(displayed) : displayed.toFixed(decimals);
  const lastDownRef = useRef<number | null>(null);
  const { onPointerDown: knobPointerDown, ...fieldHandlers } = handlers;

  // The knob hook prevents default on pointerdown (for drag/selection), which
  // suppresses the native dblclick event; detect the second press directly.
  function onFieldPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (disabled || e.button !== 0) return;
    const now = performance.now();
    if (lastDownRef.current !== null && now - lastDownRef.current < 400) {
      lastDownRef.current = null;
      e.preventDefault();
      startEdit();
      return;
    }
    lastDownRef.current = now;
    knobPointerDown(e);
  }

  return (
    <div className="CompactKnob">
      {editing ? (
        <div className="CompactKnob-field CompactKnob-field--editing">
          <input
            className="CompactKnob-input"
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
        </div>
      ) : (
        <div
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={label}
          aria-disabled={disabled || undefined}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={displayed}
          aria-valuetext={`${shown}${unit ? ` ${unit}` : ''}`}
          className="CompactKnob-field"
          {...fieldHandlers}
          onPointerDown={onFieldPointerDown}
          onDoubleClick={(e) => {
            e.preventDefault();
            startEdit();
          }}
        >
          {!dragging && (
            <span className="CompactKnob-value">
              <KnobValue shown={shown} unit={unit} />
            </span>
          )}
        </div>
      )}
      {dragging && !editing && (
        <div className="CompactKnob-overlay" aria-hidden="true">
          <Knob
            label={label}
            unit={unit}
            value={displayed}
            defaultValue={defaultValue ?? min}
            min={min}
            max={max}
            step={step}
            log={log}
            decimals={decimals}
            format={format}
            mode="value"
            editable={false}
            onChange={() => {}}
          />
        </div>
      )}
    </div>
  );
}
