import type { ProviderAttribution } from '../../types/data';
import { formatSyncedDate } from '../../lib/teamDirectory';
import { cx } from './cx';

export interface ModelCreditProps {
  attribution: ProviderAttribution;
  modelVersion: string;
  syncedAt: string;
  className?: string;
  status?: 'ready' | 'loading' | 'error';
  formatSyncedAt?: (value: string) => string;
}

export function ModelCredit({
  attribution,
  modelVersion,
  syncedAt,
  className,
  status = 'ready',
  formatSyncedAt = formatSyncedDate,
}: ModelCreditProps) {
  const syncText =
    status === 'loading'
      ? 'loading…'
      : status === 'error'
        ? `sync failed, synced ${formatSyncedAt(syncedAt)}`
        : `synced ${formatSyncedAt(syncedAt)}`;
  return (
    <span className={cx('dd-model-credit', className)}>
      <a href={attribution.url} target="_blank" rel="noreferrer">
        {attribution.text}
      </a>{' '}
      <span>model {modelVersion}</span>{' '}
      <span>{syncText}</span>
    </span>
  );
}
