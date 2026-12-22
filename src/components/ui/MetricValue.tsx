import type { MetricResult, Provenance } from '../../lib/derivedAnalytics';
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
}

export function ProvenanceBadge({ provenance, className }: ProvenanceBadgeProps) {
  return (
    <Badge
      tone={PROVENANCE_TONES[provenance]}
      className={cx('dd-provenance-badge', className)}
    >
      {provenance}
    </Badge>
  );
}

export interface MetricValueProps<T> {
  result: MetricResult<T>;
  format?: (value: T) => string;
  unavailableLabel?: string;
  showReason?: boolean;
  className?: string;
}

export function MetricValue<T>({
  result,
  format = (value) => String(value),
  unavailableLabel = 'Unavailable',
  showReason = true,
  className,
}: MetricValueProps<T>) {
  const valueText = result.value === null ? unavailableLabel : format(result.value);
  const metadata = result.metadata;
  const syncedDate = metadata.syncedAt.slice(0, 10);
  const detail = `${metadata.providerId} · model ${metadata.modelVersion} · synced ${syncedDate} · ${metadata.attribution.text}${
    result.reason ? ` · ${result.reason}` : ''
  }`;

  return (
    <span
      className={cx('dd-metric', className)}
      data-provenance={result.provenance}
      data-provider-id={metadata.providerId}
      data-model-version={metadata.modelVersion}
      data-synced-at={metadata.syncedAt}
    >
      <span className="dd-metric__value" title={detail}>
        {valueText}
      </span>
      <ProvenanceBadge provenance={result.provenance} />
      {showReason && result.reason !== null && (
        <span className="dd-metric__reason">{result.reason}</span>
      )}
    </span>
  );
}
