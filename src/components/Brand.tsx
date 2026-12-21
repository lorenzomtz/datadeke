import { useId } from 'react';
import { SITE_TAGLINE } from '../lib/pageMeta';

interface BrandMarkProps {
  size?: number;
  className?: string;
  /**
   * Accessible label for standalone use. Omit when the mark sits beside the
   * visible DataDeke wordmark so it remains decorative.
   */
  label?: string;
}

/** DataDeke brand mark in the Glacier palette: a teal deke route around a possession node on a deep teal tile. */
export function BrandMark({ size = 40, className, label }: BrandMarkProps) {
  const gradientId = useId().replace(/:/g, '');
  const a11y = label
    ? { role: 'img' as const, 'aria-label': label }
    : { 'aria-hidden': true as const };

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 40 40"
      className={className}
      focusable="false"
      {...a11y}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--dd-tile-from)' }} />
          <stop offset="1" style={{ stopColor: 'var(--dd-tile-to)' }} />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill={`url(#${gradientId})`} />
      <rect x="0.7" y="0.7" width="38.6" height="38.6" rx="10.4" fill="none" stroke="#FFFFFF" strokeOpacity="0.18" />
      <circle cx="20.2" cy="19.3" r="4.4" fill="none" style={{ stroke: 'var(--dd-mark-node)' }} strokeOpacity="0.88" strokeWidth="1.7" />
      <path
        d="M10 29.6 C13.4 27 15.4 23.4 17.8 22.7 C19.8 22.1 21.2 23.2 22 24.9 C22.9 26.8 24.9 27.2 26.5 25.3 C27.7 23.9 28.4 21.2 29.2 18 L31.3 11.8"
        fill="none"
        style={{ stroke: 'var(--dd-mark-route)' }}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="9.8" cy="29.8" r="2.5" style={{ fill: 'var(--dd-mark-puck)' }} />
      <circle cx="31" cy="11.8" r="2.7" style={{ fill: 'var(--dd-mark-end)' }} />
    </svg>
  );
}

interface BrandProps {
  compact?: boolean;
  onDark?: boolean;
  className?: string;
}

/** DataDeke wordmark and optional tagline. The mark is decorative beside the visible name. */
export function Brand({ compact = false, onDark = false, className }: BrandProps) {
  return (
    <span
      className={['brand', compact ? 'brand--compact' : '', onDark ? 'brand--on-dark' : '', className ?? '']
        .filter(Boolean)
        .join(' ')}
    >
      <BrandMark size={compact ? 34 : 40} className="brand-mark" />
      <span className="brand-copy">
        <span className="brand-word">
          Data<span className="brand-deke">Deke</span>
        </span>
        {!compact && <span className="brand-tagline">{SITE_TAGLINE}</span>}
      </span>
    </span>
  );
}
