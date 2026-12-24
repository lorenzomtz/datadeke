import type { ReactNode } from 'react';
import { cx } from './cx';

export interface StatGridItem {
  key: string;
  label: ReactNode;
  value: number | string | null;
  format?: (value: number) => string;
}

export interface StatGridProps {
  label: string;
  items: readonly StatGridItem[];
  className?: string;
}

export function StatGrid({ label, items, className }: StatGridProps) {
  return (
    <dl className={cx('dd-stat-grid', className)} aria-label={label}>
      {items.map((item) => (
        <div className="dd-stat-grid__item" key={item.key}>
          <dt className="dd-stat-label">{item.label}</dt>
          <dd>
            {item.value === null ? (
              <span className="dd-stat-grid__unavailable">Unavailable</span>
            ) : typeof item.value === 'number' ? (
              (item.format ?? ((value) => String(value)))(item.value)
            ) : (
              item.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
