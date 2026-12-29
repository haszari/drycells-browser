import type { ReactNode } from 'react';

interface PillToggleProps {
  label: ReactNode;
  on: boolean;
  onChange: (on: boolean) => void;
  ariaLabel?: string;
  disabled?: boolean;
}

// Shared flat pill toggle: on = accent fill, off = surface fill.
export default function PillToggle({ label, on, onChange, ariaLabel, disabled }: PillToggleProps) {
  return (
    <button
      type="button"
      className={`PillToggle${on ? ' PillToggle--on' : ''}`}
      aria-pressed={on}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!on)}
    >
      {label}
    </button>
  );
}
