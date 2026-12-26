import type { CSSProperties, ReactNode } from 'react';
import { X } from 'lucide-react';

export type TagVariant = 'display' | 'filter' | 'removable';

interface TagProps {
  // behaviour: what the tag does (look comes from the shared `.Tag` base)
  variant?: TagVariant;
  children: ReactNode;
  // filter
  selected?: boolean;
  onClick?: () => void;
  // removable
  onRemove?: () => void;
  removeLabel?: string;
  // data-driven size: CSS custom property `--tag-size` (the index tag cloud
  // sets it per tag count); layout and colour never go inline
  style?: CSSProperties;
}

// One tag look for the whole UI. Shape, typography and the standard token fill
// (accent background, page-colour text) are shared; `variant` is the behaviour.
// Filter is the neutral/off state (pale grey); selected matches the standard.
export default function Tag({
  variant = 'display',
  children,
  selected = false,
  onClick,
  onRemove,
  removeLabel,
  style,
}: TagProps) {
  if (variant === 'display') {
    return (
      <span className="Tag" style={style}>
        {children}
      </span>
    );
  }
  if (variant === 'filter') {
    return (
      <button
        type="button"
        className={`Tag Tag--filter${selected ? ' Tag--selected' : ''}`}
        aria-pressed={selected}
        style={style}
        onClick={onClick}
      >
        {children}
      </button>
    );
  }
  // removable
  return (
    <button
      type="button"
      className="Tag Tag--removable"
      style={style}
      aria-label={removeLabel}
      onClick={onRemove}
    >
      <X size={12} />
      {children}
    </button>
  );
}
