import type { PublicModelProvider } from '../content/providers';
import { CAPABILITY_KEYS, CAPABILITY_LABELS } from '../lib/modelRegistry';
import type { ModelOption } from '../lib/modelSelection';
import {
  Badge,
  DataTable,
  ModelStatusBadge,
  type DataTableColumn,
} from './ui';

export interface ProviderCapabilityRow {
  provider: PublicModelProvider;
  option: ModelOption;
  active: boolean;
}

interface ProviderCapabilityMatrixProps {
  rows: readonly ProviderCapabilityRow[];
  className?: string;
}

export default function ProviderCapabilityMatrix({
  rows,
  className,
}: ProviderCapabilityMatrixProps) {
  const columns: DataTableColumn<ProviderCapabilityRow>[] = [
    {
      key: 'provider',
      header: 'Provider',
      render: (row) => (
        <span className="provider-matrix__provider">
          <span>{row.provider.name}</span>
          <ModelStatusBadge status={row.option.status} />
          {row.active && <Badge tone="success">Active</Badge>}
          {!row.provider.capabilities.shotLevel && (
            <Badge tone="warning">Aggregate-only</Badge>
          )}
        </span>
      ),
    },
    ...CAPABILITY_KEYS.map<DataTableColumn<ProviderCapabilityRow>>((key) => ({
      key,
      header: CAPABILITY_LABELS[key],
      align: 'center',
      render: (row) => {
        const supported = row.provider.capabilities[key];
        return (
          <Badge
            tone={supported ? 'success' : 'unavailable'}
            aria-label={`${row.provider.name} ${CAPABILITY_LABELS[key]}: ${
              supported ? 'supported' : 'not published'
            }`}
          >
            {supported ? 'Supported' : 'Not published'}
          </Badge>
        );
      },
    })),
  ];

  return (
    <div className={className}>
      <DataTable
        caption="Capability matrix across public model providers"
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.provider.id}
      />
      <p className="provider-matrix__note">
        Capability flags come from the Provider registry. Aggregate-only providers such as
        Natural Stat Trick and onice.dev do not publish shot-level xG or period splits; missing
        Capabilities never fall back to another provider&rsquo;s values.
      </p>
    </div>
  );
}
