import type { ReactNode } from 'react';
import { cx } from './cx';

interface NoticeContentProps {
  label: string;
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}

function NoticeContent({ label, title, action, children }: NoticeContentProps) {
  return (
    <>
      <p className="dd-notice__label">{label}</p>
      {title !== undefined && <p className="dd-notice__title">{title}</p>}
      <p className="dd-notice__body">{children}</p>
      {action !== undefined && <div className="dd-notice__action">{action}</div>}
    </>
  );
}

export interface ProviderNoticeProps {
  provider?: string;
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
      <NoticeContent label="Provider model" title={provider}>
        {children}
      </NoticeContent>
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
      <NoticeContent label="Capability warning" title={title} action={action}>
        {children}
      </NoticeContent>
    </div>
  );
}

export interface InlineAlertProps {
  tone?: 'danger' | 'warning';
  role?: 'alert' | 'status';
  title?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function InlineAlert({
  tone = 'danger',
  role = 'alert',
  title,
  children,
  action,
  className,
}: InlineAlertProps) {
  return (
    <div
      className={cx('dd-inline-alert', `dd-inline-alert--${tone}`, className)}
      role={role}
    >
      <div className="dd-inline-alert__content">
        {title !== undefined && <p className="dd-inline-alert__title">{title}</p>}
        <p className="dd-inline-alert__body">{children}</p>
      </div>
      {action !== undefined && <div className="dd-inline-alert__action">{action}</div>}
    </div>
  );
}
