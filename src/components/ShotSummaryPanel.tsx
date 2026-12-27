import { useMemo } from 'react';
import {
  SHOT_SUMMARY_DEFINITIONS,
  type MetricResult,
} from '../lib/derivedAnalytics';
import {
  buildShotSummary,
  formatShotSummaryCount,
  formatShotSummaryDistance,
  formatShotSummaryPercent,
  formatShotSummarySigned,
  formatShotSummaryXg,
} from '../lib/shotSummary';
import { formatShotLabAttemptCount, type ShotLabPerspective } from '../lib/shotLabFilters';
import type { ProviderValueMetadata, Shot } from '../types/data';
import {
  Card,
  Chip,
  ModelCredit,
  ProvenanceBadge,
  SectionHeader,
  StatGrid,
  type StatGridItem,
} from './ui';

const DASH = '—';
const ALL_SHOOTERS_LABEL = 'All shooters';

export interface ShotSummaryPanelProps {
  shots: readonly Shot[];
  metadata: ProviderValueMetadata;
  teamName: string;
  teamAbbrev: string;
  perspective: ShotLabPerspective;
  perspectiveLabel: string;
  situationLabel: string;
  periodLabel: string;
  shooterLabel?: string;
}

function summaryItem(
  key: string,
  label: string,
  result: MetricResult<number>,
  format: (value: number) => string,
  isEmpty: boolean,
): StatGridItem {
  return {
    key,
    label,
    value: result.value,
    format,
    unavailableLabel: DASH,
    unavailableReason: isEmpty ? null : result.reason,
  };
}

export default function ShotSummaryPanel({
  shots,
  metadata,
  teamName,
  teamAbbrev,
  perspective,
  perspectiveLabel,
  situationLabel,
  periodLabel,
  shooterLabel,
}: ShotSummaryPanelProps) {
  const summary = useMemo(() => buildShotSummary(shots, metadata), [metadata, shots]);
  const subject = perspective === 'for' ? teamName : `${teamName} opponents`;
  const selectionParts = [subject, situationLabel, periodLabel];
  if (shooterLabel && shooterLabel !== ALL_SHOOTERS_LABEL) {
    selectionParts.push(shooterLabel);
  }
  const selectionLine = selectionParts.join(' · ');
  const chipLabel = `${perspective === 'for' ? teamAbbrev : 'OPP'} · ${perspectiveLabel}`;
  const items: StatGridItem[] = [
    summaryItem(
      'attempts',
      'Attempts',
      summary.metrics.attempts,
      formatShotSummaryCount,
      summary.isEmpty,
    ),
    summaryItem(
      'shots-on-goal',
      'Shots on goal',
      summary.metrics.shotsOnGoal,
      formatShotSummaryCount,
      summary.isEmpty,
    ),
    summaryItem(
      'goals',
      'Goals',
      summary.metrics.goals,
      formatShotSummaryCount,
      summary.isEmpty,
    ),
    summaryItem(
      'expected-goals',
      'Expected goals',
      summary.metrics.expectedGoals,
      formatShotSummaryXg,
      summary.isEmpty,
    ),
    summaryItem(
      'goals-minus-xg',
      'Goals − xG',
      summary.metrics.goalsMinusXg,
      formatShotSummarySigned,
      summary.isEmpty,
    ),
    summaryItem(
      'shooting-percentage',
      'Shooting %',
      summary.metrics.shootingPercentage,
      formatShotSummaryPercent,
      summary.isEmpty,
    ),
    summaryItem(
      'average-distance',
      'Average distance',
      summary.metrics.averageShotDistanceFeet,
      formatShotSummaryDistance,
      summary.isEmpty,
    ),
    summaryItem(
      'high-danger',
      'High-danger attempts',
      summary.metrics.highDangerAttempts,
      formatShotSummaryCount,
      summary.isEmpty,
    ),
  ];
  const unavailableReasons = summary.isEmpty
    ? []
    : [
        ...new Set(
          Object.values(summary.metrics)
            .filter((metric) => metric.value === null && metric.reason)
            .map((metric) => metric.reason as string),
        ),
      ];
  const derivedNote = summary.isEmpty
    ? 'Metrics are derived by DataDeke from active-model shot records.'
    : `Metrics are derived by DataDeke from ${formatShotLabAttemptCount(summary.attemptCount)} of active-model shot records.`;

  return (
    <Card
      as="section"
      tone="subtle"
      className="shot-lab__summary-panel"
      aria-labelledby="shot-lab-summary-title"
    >
      <SectionHeader
        className="shot-lab__panel-head"
        title="Shot summary"
        titleId="shot-lab-summary-title"
        description={selectionLine}
        actions={
          <Chip dot tone="accent" className="shot-summary__chip">
            {chipLabel}
          </Chip>
        }
      />
      <div className="shot-summary__body">
        {summary.isEmpty ? (
          <p className="shot-summary__empty" role="status">
            No shot attempts match these filters. Summary metrics show dashes until the
            selection includes at least one shot attempt.
          </p>
        ) : (
          unavailableReasons.length === 0 && (
            <p className="sr-only" role="status">
              Showing summary metrics for {formatShotLabAttemptCount(summary.attemptCount)}.
            </p>
          )
        )}
        <StatGrid
          className="shot-summary__metrics"
          label={`Shot summary metrics for ${subject}`}
          size="display"
          items={items}
        />
        {unavailableReasons.length > 0 && (
          <p className="shot-summary__unavailable" role="status">
            Unavailable: {unavailableReasons.join(' ')}
          </p>
        )}
        <div className="shot-summary__notes">
          <p className="shot-summary__note">
            <ProvenanceBadge provenance="derived" variant="text" />
            <span>{derivedNote}</span>
          </p>
          <p className="shot-summary__definitions">
            {SHOT_SUMMARY_DEFINITIONS.goalsMinusXg}{' '}
            {SHOT_SUMMARY_DEFINITIONS.shootingPercentage}{' '}
            {SHOT_SUMMARY_DEFINITIONS.highDangerAttempts}
          </p>
          <p className="shot-summary__source">
            <ModelCredit
              attribution={summary.metadata.attribution}
              modelVersion={summary.metadata.modelVersion}
              syncedAt={summary.metadata.syncedAt}
            />
          </p>
        </div>
      </div>
    </Card>
  );
}
