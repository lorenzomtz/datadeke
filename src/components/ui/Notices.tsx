import type { ReactNode } from 'react';
import { cx } from './cx';

export interface ProviderNoticeProps {
  provider?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function ProviderNotice({ provider, children, className }: ProviderNoticeProps) {
  return (
    <aside
      className={cx('dd-notice', 'dd-notice--provider', className)}
      role="note"
      aria-label={provider ? `${provider} provider notice` : 'Provider model notice'}
    >
      <p className="dd-notice__label">Provider model</p>
      {provider !== undefined && <p className="dd-notice__title">{provider}</p>}
      <p className="dd-notice__body">{children}</p>
    </aside>
  );
}

export interface CapabilityWarningProps {
  title?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function CapabilityWarning({
  title = 'Capability unavailable',
  children,
  action,
  className,
}: CapabilityWarningProps) {
  return (
    <div className={cx('dd-notice', 'dd-notice--warning', className)} role="status">
      <p className="dd-notice__label">Capability warning</p>
      <p className="dd-notice__title">{title}</p>
      <p className="dd-notice__body">{children}</p>
      {action !== undefined && <div className="dd-notice__action">{action}</div>}
    </div>
  );
}
