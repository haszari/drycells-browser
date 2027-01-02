import { useRef } from 'react';
import type { KeyboardEvent } from 'react';

export interface PillRadioOption<T extends string = string> {
  value: T;
  label: string;
}

interface PillRadioProps<T extends string> {
  options: PillRadioOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
  labelSide?: 'left' | 'right';
  size?: 'md' | 'sm';
  ariaLabel?: string;
  disabled?: boolean;
}

// Shared segmented pill radio; label sits beside the group, baseline-aligned
// with option text. Size is a component variant (md default, sm for nested/
// secondary controls such as prefilters).
export default function PillRadio<T extends string>({
  options,
  value,
  onChange,
  label,
  labelSide = 'right',
  size = 'md',
  ariaLabel,
  disabled = false,
}: PillRadioProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const current = Math.max(0, options.findIndex((o) => o.value === value));
    let next = current;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (current + 1) % options.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (current - 1 + options.length) % options.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = options.length - 1;
    else return;
    e.preventDefault();
    const option = options[next];
    if (option) {
      onChange(option.value);
      refs.current[next]?.focus();
    }
  }

  const labelNode = label ? <span className="PillRadio-label">{label}</span> : null;
  return (
    <div className={`PillRadio-group PillRadio-group--${size}`}>
      {labelSide === 'left' && labelNode}
      <div className="PillRadio" role="radiogroup" aria-label={ariaLabel ?? label} aria-disabled={disabled} onKeyDown={onKeyDown}>
        {options.map((o, i) => {
          const selected = o.value === value;
          return (
            <button
              key={o.value}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              tabIndex={selected && !disabled ? 0 : -1}
              className={`PillRadio-option${selected ? ' PillRadio-option--selected' : ''}`}
              onClick={() => onChange(o.value)}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {labelSide === 'right' && labelNode}
    </div>
  );
}
