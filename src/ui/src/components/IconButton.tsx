import type { ReactNode } from 'react';

interface IconButtonProps {
  children: ReactNode;
  onClick?: () => void;
  label: string;
  className?: string;
}

// Compact icon-only button (raw <button>, flat theme): transparent, inherits
// the surrounding text colour, pointer cursor, hover fill, focus ring.
export default function IconButton({ children, onClick, label, className }: IconButtonProps) {
  return (
    <button
      type="button"
      className={`IconButton${className ? ` ${className}` : ''}`}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
