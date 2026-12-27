import { useMemo } from 'react';
import {
  SHOT_SUMMARY_DEFINITIONS,
  type MetricResult,
} from '../lib/derivedAnalytics';
import {
  EMPTY_VALUE,
  formatDecimal,
  formatDistanceFeet,
  formatInteger,
  formatPercent,
  formatSignedNumber,
} from '../lib/numberFormat';
import {
  buildShotSummary,
  describeShotSummarySelection,
  type ShotSummarySelection,
} from '../lib/shotSummary';
import { formatShotLabAttemptCount } from '../lib/shotLabFilters';
import type { ProviderValueMetadata, Shot } from '../types/data';
import {
  Card,
  Chip,
  Disclosure,
  InlineAlert,
  ProvenanceBadge,
  SectionHeader,
  StatGrid,
  type StatGridItem,
} from './ui';

export interface ShotSummaryPanelProps {
  shots: readonly Shot[];
  metadata: ProviderValueMetadata;
  selection: ShotSummarySelection;
}

function formatSummaryXg(value: number): string {
  return formatDecimal(value, 2);
}

function formatSummarySigned(value: number): string {
  return formatSignedNumber(value, 2);
}

function formatSummaryPercent(value: number): string {
  return formatPercent(value, 1);
}

function formatSummaryDistance(value: number): string {
  return formatDistanceFeet(value, 1);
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
    unavailableLabel: EMPTY_VALUE,
    unavailableReason: isEmpty ? null : result.reason,
  };
}

export default function ShotSummaryPanel({
  shots,
  metadata,
  selection,
}: ShotSummaryPanelProps) {
  const summary = useMemo(() => buildShotSummary(shots, metadata), [metadata, shots]);
  const { subjectLabel, chipLabel, summaryLine } = describeShotSummarySelection(selection);
  const items: StatGridItem[] = [
    summaryItem(
      'attempts',
      'Attempts',
      summary.metrics.attempts,
      formatInteger,
      summary.isEmpty,
    ),
    summaryItem(
      'shots-on-goal',
      'Shots on goal',
      summary.metrics.shotsOnGoal,
      formatInteger,
      summary.isEmpty,
    ),
    summaryItem(
      'goals',
      'Goals',
      summary.metrics.goals,
      formatInteger,
      summary.isEmpty,
    ),
    summaryItem(
      'expected-goals',
      'Expected goals',
      summary.metrics.expectedGoals,
      formatSummaryXg,
      summary.isEmpty,
    ),
    summaryItem(
      'goals-minus-xg',
      'Goals − xG',
      summary.metrics.goalsMinusXg,
      formatSummarySigned,
      summary.isEmpty,
    ),
    summaryItem(
      'shooting-percentage',
      'Shooting %',
      summary.metrics.shootingPercentage,
      formatSummaryPercent,
      summary.isEmpty,
    ),
    summaryItem(
      'average-distance',
      'Average distance',
      summary.metrics.averageShotDistanceFeet,
      formatSummaryDistance,
      summary.isEmpty,
    ),
    summaryItem(
      'high-danger',
      'High-danger attempts',
      summary.metrics.highDangerAttempts,
      formatInteger,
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
  const attemptPhrase = formatShotLabAttemptCount(summary.attemptCount);
  const derivedNote = summary.isEmpty
    ? `Metrics are derived by DataDeke from active-model shot records (model ${summary.metadata.modelVersion}).`
    : `Metrics are derived by DataDeke from ${attemptPhrase} of active-model shot records (model ${summary.metadata.modelVersion}).`;
  const definitionScope = summary.isEmpty ? 'the filtered attempts' : attemptPhrase;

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
        description={summaryLine}
        actions={
          <Chip dot tone="accent">
            {chipLabel}
          </Chip>
        }
      />
      <div className="shot-summary__body">
        {summary.isEmpty ? (
          <InlineAlert tone="warning" role="status" title="No shot attempts match these filters">
            Summary metrics show dashes until the selection includes at least one shot
            attempt.
          </InlineAlert>
        ) : (
          unavailableReasons.length > 0 && (
            <InlineAlert tone="warning" role="status" title="Some metrics are unavailable">
              {unavailableReasons.join(' ')}
            </InlineAlert>
          )
        )}
        <StatGrid
          className="shot-summary__metrics"
          label={`Shot summary metrics for ${subjectLabel}`}
          size="display"
          items={items}
        />
        <div className="shot-summary__notes">
          <p className="dd-provenance-note shot-summary__note">
            <ProvenanceBadge provenance="derived" variant="text" />
            <span>{derivedNote}</span>
          </p>
          <p className="shot-summary__definitions">
            {SHOT_SUMMARY_DEFINITIONS.goalsMinusXg} In this summary, expected goals is the
            sum of shot xG across {definitionScope}. {SHOT_SUMMARY_DEFINITIONS.shootingPercentage}{' '}
            Shown as {EMPTY_VALUE} when shots on goal is zero. {SHOT_SUMMARY_DEFINITIONS.highDangerAttempts}
          </p>
          <Disclosure
            variant="plain"
            className="shot-summary__definitions-more"
            summary="More metric definitions"
          >
            <div className="shot-summary__definition-list">
              <p>{SHOT_SUMMARY_DEFINITIONS.attempts}</p>
              <p>{SHOT_SUMMARY_DEFINITIONS.shotsOnGoal}</p>
              <p>{SHOT_SUMMARY_DEFINITIONS.goals}</p>
              <p>{SHOT_SUMMARY_DEFINITIONS.expectedGoals}</p>
              <p>{SHOT_SUMMARY_DEFINITIONS.averageShotDistance}</p>
            </div>
          </Disclosure>
        </div>
      </div>
    </Card>
  );
}
