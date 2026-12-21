import type { ReactNode } from 'react';
import { cx } from './cx';

export interface ChartTooltipItem {
  key?: string | number;
  label: ReactNode;
  value: ReactNode;
  color?: string;
}

export interface ChartTooltipProps {
  title: ReactNode;
  items: readonly ChartTooltipItem[];
  className?: string;
}

export function ChartTooltip({ title, items, className }: ChartTooltipProps) {
  return (
    <div className={cx('dd-chart-tooltip', className)} role="tooltip">
      <p className="dd-chart-tooltip__title">{title}</p>
      <ul className="dd-chart-tooltip__items">
        {items.map((item, index) => (
          <li className="dd-chart-tooltip__item" key={item.key ?? index}>
            {item.color && (
              <span
                className="dd-chart-tooltip__swatch"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
            )}
            <span className="dd-chart-tooltip__label">{item.label}</span>
            <span className="dd-chart-tooltip__value">{item.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
