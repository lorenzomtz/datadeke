import type { ReactNode } from 'react';
import { cx } from './cx';

export type StatePanelState = 'loading' | 'empty' | 'error' | 'unavailable';

const DEFAULT_TITLES: Record<StatePanelState, string> = {
  loading: 'Loading',
  empty: 'Nothing here yet',
  error: 'Something went wrong',
  unavailable: 'Unavailable',
};

const STATE_ICONS: Record<Exclude<StatePanelState, 'loading'>, string> = {
  empty: '–',
  error: '!',
  unavailable: '×',
};

export interface StatePanelProps {
  state: StatePanelState;
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function StatePanel({ state, title, description, action, className }: StatePanelProps) {
  const isError = state === 'error';

  return (
    <div
      className={cx('dd-state', `dd-state--${state}`, className)}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      aria-busy={state === 'loading' ? true : undefined}
      data-state={state}
    >
      <span className="dd-state__icon" aria-hidden="true">
        {state === 'loading' ? null : STATE_ICONS[state]}
      </span>
      <div className="dd-state__content">
        <p className="dd-state__title">{title ?? DEFAULT_TITLES[state]}</p>
        {description !== undefined && <p className="dd-state__description">{description}</p>}
        {action !== undefined && <div className="dd-state__action">{action}</div>}
      </div>
    </div>
  );
}
