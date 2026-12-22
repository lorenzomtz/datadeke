import type { ProviderAttribution } from '../../types/data';
import { formatSyncedDate } from '../../lib/teamDirectory';
import { cx } from './cx';

export interface ModelCreditProps {
  attribution: ProviderAttribution;
  modelVersion: string;
  syncedAt: string;
  className?: string;
}

export function ModelCredit({
  attribution,
  modelVersion,
  syncedAt,
  className,
}: ModelCreditProps) {
  return (
    <span className={cx('dd-model-credit', className)}>
      <a href={attribution.url} target="_blank" rel="noreferrer">
        {attribution.text}
      </a>{' '}
      · model {modelVersion} · synced {formatSyncedDate(syncedAt)}
    </span>
  );
}
