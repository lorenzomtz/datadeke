import type { ProviderValueMetadata, Shot } from '../types/data';
import {
  deriveGoalsMinusXg,
  deriveShotMetrics,
  deriveShootingPercentage,
  derivedMetric,
  nonNegativeNumber,
  shotRecordLabel,
  unavailableMetric,
  type MetricResult,
} from './derivedAnalytics';
import type { ShotLabPerspective } from './shotLabFilters';

export interface ShotSummaryMetrics {
  attempts: MetricResult<number>;
  shotsOnGoal: MetricResult<number>;
  goals: MetricResult<number>;
  expectedGoals: MetricResult<number>;
  goalsMinusXg: MetricResult<number>;
  shootingPercentage: MetricResult<number>;
  averageShotDistanceFeet: MetricResult<number>;
  highDangerAttempts: MetricResult<number>;
}

export interface ShotSummaryData {
  metadata: ProviderValueMetadata;
  attemptCount: number;
  isEmpty: boolean;
  metrics: ShotSummaryMetrics;
}

export interface ShotSummarySelection {
  teamName: string;
  teamAbbrev: string;
  perspective: ShotLabPerspective;
  perspectiveLabel: string;
  situationLabel: string;
  periodLabel: string;
  shooterLabel?: string | null;
}

export interface ShotSummarySelectionLabels {
  subjectLabel: string;
  chipLabel: string;
  summaryLine: string;
}

export function describeShotSummarySelection(
  selection: ShotSummarySelection,
): ShotSummarySelectionLabels {
  const subjectLabel =
    selection.perspective === 'for'
      ? selection.teamName
      : `${selection.teamName} opponents`;
  const parts = [subjectLabel, selection.situationLabel, selection.periodLabel];
  if (selection.shooterLabel) {
    parts.push(selection.shooterLabel);
  }
  return {
    subjectLabel,
    chipLabel: `${selection.perspective === 'for' ? selection.teamAbbrev : 'OPP'} · ${selection.perspectiveLabel}`,
    summaryLine: parts.join(' · '),
  };
}

const EMPTY_REASON = 'No shot attempts match the current selection.';

function emptySummary(metadata: ProviderValueMetadata): ShotSummaryData {
  const metric = <T>(): MetricResult<T> => unavailableMetric<T>(EMPTY_REASON, metadata);
  return {
    metadata,
    attemptCount: 0,
    isEmpty: true,
    metrics: {
      attempts: metric(),
      shotsOnGoal: metric(),
      goals: metric(),
      expectedGoals: metric(),
      goalsMinusXg: metric(),
      shootingPercentage: metric(),
      averageShotDistanceFeet: metric(),
      highDangerAttempts: metric(),
    },
  };
}

export function buildShotSummary(
  shots: readonly Shot[],
  metadata: ProviderValueMetadata,
): ShotSummaryData {
  if (shots.length === 0) {
    return emptySummary(metadata);
  }

  const shotMetrics = deriveShotMetrics(shots, metadata);
  let goals = 0;
  let goalsReason: string | null = null;
  let expectedGoals = 0;
  let expectedGoalsReason: string | null = null;

  shots.forEach((shot, index) => {
    const label = shotRecordLabel(shot, index);
    if (typeof shot.goal !== 'boolean') {
      goalsReason ??= `Shot record ${label} is missing a boolean "goal" indicator.`;
    } else if (shot.goal) {
      goals += 1;
    }

    const xg = nonNegativeNumber(shot.xg);
    if (xg === null) {
      expectedGoalsReason ??= `Shot record ${label} is missing a finite non-negative "xg" value.`;
    } else {
      expectedGoals += xg;
    }
  });

  const goalsResult =
    goalsReason === null
      ? derivedMetric(goals, metadata)
      : unavailableMetric<number>(`Goals unavailable: ${goalsReason}`, metadata);
  const expectedGoalsResult =
    expectedGoalsReason === null
      ? derivedMetric(expectedGoals, metadata)
      : unavailableMetric<number>(
          `Expected goals unavailable: ${expectedGoalsReason}`,
          metadata,
        );
  const goalsMinusXg =
    goalsResult.value === null || expectedGoalsResult.value === null
      ? unavailableMetric<number>(
          `Goals minus xG unavailable: ${
            goalsResult.reason ?? expectedGoalsResult.reason ?? 'goals or expected goals are unavailable.'
          }`,
          metadata,
        )
      : deriveGoalsMinusXg(goalsResult.value, expectedGoalsResult.value, metadata);
  const shootingPercentage =
    goalsResult.value === null
      ? unavailableMetric<number>(
          `Shooting percentage unavailable: ${goalsResult.reason ?? 'goals are unavailable.'}`,
          metadata,
        )
      : shotMetrics.shotsOnGoal.value === null
        ? unavailableMetric<number>(
            `Shooting percentage unavailable: shots on goal are unavailable (${
              shotMetrics.shotsOnGoal.reason ?? 'missing'
            }).`,
            metadata,
          )
        : deriveShootingPercentage(goalsResult.value, shotMetrics.shotsOnGoal.value, metadata);

  return {
    metadata,
    attemptCount: shots.length,
    isEmpty: false,
    metrics: {
      attempts: shotMetrics.attempts,
      shotsOnGoal: shotMetrics.shotsOnGoal,
      goals: goalsResult,
      expectedGoals: expectedGoalsResult,
      goalsMinusXg,
      shootingPercentage,
      averageShotDistanceFeet: shotMetrics.averageShotDistanceFeet,
      highDangerAttempts: shotMetrics.highDangerAttempts,
    },
  };
}

