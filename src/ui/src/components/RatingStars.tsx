import { Star } from 'lucide-react';

interface RatingStarsProps {
  value: number;
  size?: number;
  // interactive only when onChange is provided
  onChange?: (n: number) => void;
  hover?: number | null;
  onHover?: (n: number | null) => void;
  ariaLabel?: string;
}

// Five stars, filled up to `value` (pale-grey after). Static without onChange;
// with onChange each star is a button with hover preview.
export default function RatingStars({
  value,
  size = 14,
  onChange,
  hover = null,
  onHover,
  ariaLabel = 'rating',
}: RatingStarsProps) {
  return (
    <span
      className="Drycell-rating"
      aria-label={ariaLabel}
      onMouseLeave={onHover ? () => onHover(null) : undefined}
    >
      {[1, 2, 3, 4, 5].map((n) => {
        const off = n > value;
        const preview = !!onChange && hover !== null && n > value && n <= hover;
        const cls = preview ? ' RatingStar--preview' : off ? ' RatingStar--off' : '';
        if (!onChange) {
          return (
            <span key={n} className={`RatingStar RatingStar--static${cls}`} aria-hidden="true">
              <Star size={size} fill="currentColor" />
            </span>
          );
        }
        return (
          <button
            key={n}
            type="button"
            className={`RatingStar${cls}`}
            aria-label={`${n} stars`}
            aria-pressed={n === value}
            title={`${n} stars`}
            onMouseEnter={() => onHover?.(n)}
            onClick={() => onChange(n === value ? 0 : n)}
          >
            <Star size={size} fill="currentColor" />
          </button>
        );
      })}
    </span>
  );
}
