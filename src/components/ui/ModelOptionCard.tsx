import { CAPABILITY_KEYS, CAPABILITY_LABELS } from '../../lib/modelRegistry';
import {
  formatAccessTier,
  formatModelSyncDate,
  type ModelOption,
} from '../../lib/modelSelection';
import { Badge, type BadgeTone } from './Primitives';

const STATUS_LABELS: Record<ModelOption['status'], string> = {
  enabled: 'Enabled',
  configured: 'Configured',
  unconfigured: 'Unconfigured',
  disabled: 'Disabled',
  unavailable: 'Unavailable',
};

const STATUS_TONES: Record<ModelOption['status'], BadgeTone> = {
  enabled: 'success',
  configured: 'success',
  unconfigured: 'warning',
  disabled: 'neutral',
  unavailable: 'unavailable',
};

export function ModelStatusBadge({ status }: { status: ModelOption['status'] }) {
  return <Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>;
}

export function AggregateOnlyBadge() {
  return <Badge tone="warning">Aggregate-only</Badge>;
}

export interface ModelOptionDetailsProps {
  option: ModelOption;
  active: boolean;
}

export function ModelOptionDetails({ option, active }: ModelOptionDetailsProps) {
  return (
    <>
      <span className="dd-option__head">
        <Badge tone={`provider-${option.providerId}`}>{option.name}</Badge>
        <ModelStatusBadge status={option.status} />
        {option.isDefault && <Badge tone="info">Default</Badge>}
        {active && (
          <span className="dd-option__selected" aria-hidden="true">
            Selected
          </span>
        )}
      </span>
      <span className="dd-option__meta">
        <span>model {option.modelVersion}</span>
        <span aria-hidden="true">·</span>
        <span>{formatAccessTier(option.accessTier)}</span>
        <span aria-hidden="true">·</span>
        <span>synced {formatModelSyncDate(option.syncedAt)}</span>
      </span>
      <span className="dd-option__capabilities" aria-label={`${option.name} capabilities`}>
        {CAPABILITY_KEYS.map((key) => {
          const supported = option.capabilities[key];
          return (
            <Badge key={key} tone={supported ? 'neutral' : 'unavailable'}>
              {supported ? CAPABILITY_LABELS[key] : `${CAPABILITY_LABELS[key]} · unavailable`}
            </Badge>
          );
        })}
      </span>
      {option.reason && <span className="dd-option__reason">{option.reason}</span>}
    </>
  );
}
