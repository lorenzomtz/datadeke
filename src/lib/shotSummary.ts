import type { ProviderValueMetadata, Shot } from '../types/data';
import {
  deriveShotMetrics,
  deriveShootingPercentage,
  derivedMetric,
  nonNegativeNumber,
  unavailableMetric,
  type MetricResult,
} from './derivedAnalytics';
import { formatDecimal, formatInteger, formatPercent, formatSignedNumber } from './numberFormat';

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

const EMPTY_REASON = 'No shot attempts match the current selection.';

function shotRecordLabel(shot: Shot, index: number): string {
  return Number.isFinite(shot.gameId) ? `for game ${shot.gameId} (#${index + 1})` : `#${index + 1}`;
}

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
      : derivedMetric(goalsResult.value - expectedGoalsResult.value, metadata);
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

export function formatShotSummaryCount(value: number): string {
  return formatInteger(value);
}

export function formatShotSummaryXg(value: number): string {
  return formatDecimal(value, 2);
}

export function formatShotSummarySigned(value: number): string {
  return formatSignedNumber(value, 2);
}

export function formatShotSummaryPercent(value: number): string {
  return formatPercent(value, 1);
}

export function formatShotSummaryDistance(value: number): string {
  return `${formatDecimal(value, 1)} ft`;
}
