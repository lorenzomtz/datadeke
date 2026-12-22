import { DERIVED_FORMULAS, HIGH_DANGER_DISTANCE_FEET } from '../lib/derivedAnalytics';
import { formatSyncedDate, type TeamModelSummary } from '../lib/teamDirectory';
import {
  DataTable,
  ProviderNotice,
  ProvenanceBadge,
  SectionHeader,
  type DataTableColumn,
} from './ui';
import { cx } from './ui/cx';
import type { DerivedFormula } from '../lib/derivedAnalytics';

interface DerivedFormulaReferenceProps {
  activeModel?: TeamModelSummary | null;
  className?: string;
}

const COLUMNS: DataTableColumn<DerivedFormula>[] = [
  {
    key: 'metric',
    header: 'Metric',
    render: (entry) => entry.metric,
  },
  {
    key: 'formula',
    header: 'Formula',
    render: (entry) => <code className="derived-reference__formula">{entry.formula}</code>,
  },
  {
    key: 'provenance',
    header: 'Provenance',
    render: (entry) => (
      <span className="derived-reference__provenance">
        {entry.provenance.map((provenance) => (
          <ProvenanceBadge key={provenance} provenance={provenance} />
        ))}
      </span>
    ),
  },
  {
    key: 'assumptions',
    header: 'Assumptions & missing data',
    render: (entry) => entry.assumptions,
  },
];

export default function DerivedFormulaReference({
  activeModel = null,
  className,
}: DerivedFormulaReferenceProps) {
  return (
    <section
      className={cx('derived-reference', className)}
      aria-labelledby="derived-reference-title"
    >
      <SectionHeader
        eyebrow="Provenance & formulas"
        title="How DataDeke derives comparison metrics"
        titleId="derived-reference-title"
        description="Every output is labeled provider, derived, or unavailable. DataDeke only computes transparent arithmetic over provider-published values; it never fits, trains, tunes, calibrates, or blends an xG model."
      />

      <div className="derived-reference__legend" aria-label="Provenance labels">
        <span>
          <ProvenanceBadge provenance="provider" /> Provider-published value passed through
          unchanged.
        </span>
        <span>
          <ProvenanceBadge provenance="derived" /> DataDeke arithmetic over provider outputs.
        </span>
        <span>
          <ProvenanceBadge provenance="unavailable" /> Missing field or Capability; null with a
          reason.
        </span>
      </div>

      <DataTable
        caption="Derived analytics formulas and provenance"
        columns={COLUMNS}
        rows={DERIVED_FORMULAS}
        getRowKey={(entry) => entry.key}
      />

      <ProviderNotice provider={activeModel?.name ?? 'Active model'}>
        {activeModel ? (
          <>
            Active model: {activeModel.name} · model {activeModel.modelVersion} · synced{' '}
            {formatSyncedDate(activeModel.syncedAt)} ·{' '}
            <a href={activeModel.attribution.url} target="_blank" rel="noreferrer">
              {activeModel.attribution.text} <span aria-hidden="true">↗</span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            .{' '}
          </>
        ) : (
          <>Attribution, model version, and sync date accompany every provider-published or derived value. </>
        )}
        High-danger attempts use DataDeke&rsquo;s documented distance rule: {HIGH_DANGER_DISTANCE_FEET}{' '}
        feet or closer (inclusive), a transparent proxy rather than a provider&rsquo;s zone
        classification. Missing fields or Capabilities return unavailable with a reason, never zero
        or another model&rsquo;s values.
      </ProviderNotice>
    </section>
  );
}
