import type { ReactNode } from 'react';
import { cx } from './cx';

export interface StatGridItem {
  key: string;
  label: ReactNode;
  value: number | string | null;
  format?: (value: number) => string;
  unavailableLabel?: string;
  unavailableReason?: string | null;
}

export interface StatGridProps {
  label: string;
  items: readonly StatGridItem[];
  className?: string;
  size?: 'default' | 'display';
}

export function StatGrid({ label, items, className, size = 'default' }: StatGridProps) {
  return (
    <dl
      className={cx(
        'dd-stat-grid',
        size === 'display' && 'dd-stat-grid--display',
        className,
      )}
      aria-label={label}
    >
      {items.map((item) => {
        const unavailableLabel = item.unavailableLabel ?? 'Unavailable';
        const unavailableReason =
          typeof item.unavailableReason === 'string' && item.unavailableReason.trim()
            ? item.unavailableReason.trim()
            : null;
        return (
          <div className="dd-stat-grid__item" key={item.key}>
            <dt className="dd-stat-label">{item.label}</dt>
            <dd>
              {item.value === null ? (
                <>
                  <span
                    className="dd-stat-grid__unavailable"
                    title={unavailableReason ?? undefined}
                  >
                    {unavailableLabel}
                  </span>
                  {unavailableReason && (
                    <span className="sr-only"> {unavailableReason}</span>
                  )}
                </>
              ) : typeof item.value === 'number' ? (
                (item.format ?? ((value) => String(value)))(item.value)
              ) : (
                item.value
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
