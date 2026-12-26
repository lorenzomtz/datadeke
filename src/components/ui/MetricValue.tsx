import type { MetricResult, Provenance } from '../../lib/derivedAnalytics';
import { formatSyncedDate } from '../../lib/teamDirectory';
import { ModelCredit } from './ModelCredit';
import { Badge, type BadgeTone } from './Primitives';
import { cx } from './cx';

const PROVENANCE_TONES: Record<Provenance, BadgeTone> = {
  provider: 'info',
  derived: 'success',
  unavailable: 'unavailable',
};

export interface ProvenanceBadgeProps {
  provenance: Provenance;
  className?: string;
  variant?: 'badge' | 'text';
}

export function ProvenanceBadge({
  provenance,
  className,
  variant = 'badge',
}: ProvenanceBadgeProps) {
  if (variant === 'text') {
    return (
      <span className={cx('dd-provenance-text', className)} data-provenance={provenance}>
        {provenance}
      </span>
    );
  }
  return (
    <Badge
      tone={PROVENANCE_TONES[provenance]}
      className={cx('dd-provenance-badge', className)}
    >
      {provenance}
    </Badge>
  );
}

export type MetricValueTone = 'default' | 'positive' | 'negative' | 'neutral';

export interface MetricValueProps<T> {
  result: MetricResult<T>;
  format?: (value: T) => string;
  unavailableLabel?: string;
  showReason?: boolean;
  showMetadata?: boolean;
  showProvenance?: boolean;
  size?: 'default' | 'display';
  tone?: MetricValueTone;
  className?: string;
}

export function MetricValue<T>({
  result,
  format = (value) => String(value),
  unavailableLabel = 'Unavailable',
  showReason = true,
  showMetadata = true,
  showProvenance = true,
  size = 'default',
  tone = 'default',
  className,
}: MetricValueProps<T>) {
  const valueText = result.value === null ? unavailableLabel : format(result.value);
  const metadata = result.metadata;
  const syncedDate = formatSyncedDate(metadata.syncedAt);
  const detail = `${metadata.providerId} · model ${metadata.modelVersion} · synced ${syncedDate} · ${metadata.attribution.text}${
    showReason && result.reason ? ` · ${result.reason}` : ''
  }`;

  return (
    <span
      className={cx('dd-metric', size === 'display' && 'dd-metric--display', className)}
      data-provenance={result.provenance}
      data-tone={result.value === null || tone === 'default' ? undefined : tone}
      data-provider-id={metadata.providerId}
      data-model-version={metadata.modelVersion}
      data-synced-at={metadata.syncedAt}
    >
      <span className="dd-metric__value" title={detail}>
        {valueText}
      </span>
      {showProvenance && <ProvenanceBadge provenance={result.provenance} />}
      {showMetadata && (
        <ModelCredit
          attribution={metadata.attribution}
          modelVersion={metadata.modelVersion}
          syncedAt={metadata.syncedAt}
          className="dd-metric__meta"
        />
      )}
      {showReason && result.reason !== null && (
        <span className="dd-metric__reason">{result.reason}</span>
      )}
    </span>
  );
}
