import { ActionIcon } from '@mantine/core';
import { X } from 'lucide-react';
import type { DragEvent } from 'react';

// A vocabulary term being defined: inline-editable label + remove. Shared by
// the two config vocabularies (region categories and style tags). `tone` picks
// the colour scheme; `drag` adds group reordering (categories only).
interface VocabPillProps {
  value: string;
  onChange: (v: string) => void;
  onRemove: () => void;
  inputLabel: string;
  removeLabel: string;
  // 'category' (default): neutral surface pill — the colour group carries the colour
  // 'tag': the content-tag colour scheme (accent fill, page text)
  tone?: 'category' | 'tag';
  drag?: {
    onDragStart: (e: DragEvent<HTMLDivElement>) => void;
    onDragEnd: () => void;
  };
}

export default function VocabPill({
  value,
  onChange,
  onRemove,
  inputLabel,
  removeLabel,
  tone = 'category',
  drag,
}: VocabPillProps) {
  return (
    <div
      className={`VocabPill${tone === 'tag' ? ' VocabPill--tag' : ''}${drag ? ' VocabPill--drag' : ''}`}
      draggable={!!drag}
      onDragStart={drag?.onDragStart}
      onDragEnd={drag?.onDragEnd}
    >
      <input
        className="VocabPill-input"
        aria-label={inputLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <ActionIcon size="xs" variant="transparent" onClick={onRemove} aria-label={removeLabel}>
        <X size={12} />
      </ActionIcon>
    </div>
  );
}
