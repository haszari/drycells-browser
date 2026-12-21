import { useState } from 'react';
import { Tag, X } from 'lucide-react';

interface Props {
  value: string[];
  suggestions: string[];
  onChange: (value: string[]) => void;
}

export default function TagField({ value, suggestions, onChange }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const filtered = suggestions.filter(
    (s) => !value.includes(s) && s.toLowerCase().includes(query.trim().toLowerCase())
  );

  function add(tag: string) {
    const next = tag.trim();
    if (!next || value.includes(next)) return;
    onChange([...value, next]);
    setQuery('');
  }

  function remove(tag: string) {
    onChange(value.filter((t) => t !== tag));
  }

  return (
    <div className="TagField">
      <div className="TagField-box">
        <div className="TagField-pills">
          {value.map((tag) => (
            <button
              key={tag}
              type="button"
              className="TagField-pill TagPill"
              onClick={() => remove(tag)}
              aria-label={`remove ${tag}`}
            >
              <X size={12} />
              {tag}
            </button>
          ))}
        </div>
        <input
          className="TagField-input"
          aria-label="style tags"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(query);
            } else if (e.key === 'Backspace' && !query && value.length > 0) {
              remove(value[value.length - 1]);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
        <Tag size={13} className="TagField-hint" aria-hidden="true" />
      </div>
      {open && filtered.length > 0 && (
        <div className="TagField-dropdown">
          {filtered.map((s) => (
            <button
              key={s}
              type="button"
              className="TagField-option"
              onMouseDown={(e) => {
                e.preventDefault();
                add(s);
              }}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
