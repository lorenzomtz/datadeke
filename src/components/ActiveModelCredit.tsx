import type { ProviderAttribution } from '../types/data';
import { ModelCredit } from './ui';
import { cx } from './ui/cx';

export interface ActiveModelCreditProps {
  name: string;
  attribution: ProviderAttribution;
  modelVersion: string;
  syncedAt: string | null;
  status?: 'ready' | 'loading' | 'error';
  className?: string;
}

export default function ActiveModelCredit({
  name,
  attribution,
  modelVersion,
  syncedAt,
  status = 'ready',
  className,
}: ActiveModelCreditProps) {
  return (
    <p className={cx('dd-active-model', className)}>
      <span>
        Active model: <strong>{name}</strong>
      </span>{' '}
      <ModelCredit
        attribution={attribution}
        modelVersion={modelVersion}
        syncedAt={syncedAt ?? ''}
        status={status}
      />
    </p>
  );
}
