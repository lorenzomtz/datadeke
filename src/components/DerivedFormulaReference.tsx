import {
  DERIVED_FORMULAS,
  HIGH_DANGER_DISTANCE_FEET,
  HIGH_DANGER_HALF_ANGLE_DEGREES,
  SHOT_NET_X,
} from '../lib/derivedAnalytics';
import { formatTableContext } from '../lib/modelSelection';
import type { TeamModelSummary } from '../lib/teamDirectory';
import {
  DataTable,
  ModelCredit,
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
    priority: 'secondary',
  },
];

export default function DerivedFormulaReference({
  activeModel = null,
  className,
}: DerivedFormulaReferenceProps) {
  const tableContext = formatTableContext(activeModel?.tableContext ?? null);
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

      <ul className="derived-reference__legend" aria-label="Provenance labels">
        <li>
          <ProvenanceBadge provenance="provider" /> Provider-published value passed through
          unchanged.
        </li>
        <li>
          <ProvenanceBadge provenance="derived" /> DataDeke arithmetic over provider outputs.
        </li>
        <li>
          <ProvenanceBadge provenance="unavailable" /> Missing field or Capability; null with a
          reason.
        </li>
      </ul>

      <DataTable
        caption="Derived analytics formulas and provenance"
        columns={COLUMNS}
        rows={DERIVED_FORMULAS}
        getRowKey={(entry) => entry.key}
      />

      <ProviderNotice provider={activeModel?.name ?? 'Active model'}>
        {activeModel ? (
          <>
            Active model: {activeModel.name} ·{' '}
            <ModelCredit
              attribution={activeModel.attribution}
              modelVersion={activeModel.modelVersion}
              syncedAt={activeModel.syncedAt}
            />
            .{' '}
          </>
        ) : (
          <>Attribution, model version, and sync date accompany every provider-published or derived value. </>
        )}
        {tableContext ? <>Selected table context: {tableContext}. </> : null}
        High-danger attempts use DataDeke&rsquo;s high-danger rule: under {HIGH_DANGER_DISTANCE_FEET}{' '}
        feet from the net and within a {HIGH_DANGER_HALF_ANGLE_DEGREES}° angle to either side of
        the center line, measured from normalized shot coordinates with the net at x ={' '}
        {SHOT_NET_X}. Missing fields or Capabilities return unavailable with a reason, never zero
        or another model&rsquo;s values.
      </ProviderNotice>
    </section>
  );
}
