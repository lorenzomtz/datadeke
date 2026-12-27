import { describe, expect, it } from 'vitest';
import type { ProviderValueMetadata, Shot } from '../types/data';
import {
  buildShotSummary,
  formatShotSummaryCount,
  formatShotSummaryDistance,
  formatShotSummaryPercent,
  formatShotSummarySigned,
  formatShotSummaryXg,
} from './shotSummary';

const METADATA: ProviderValueMetadata = {
  providerId: 'moneypuck',
  modelVersion: 'shot-summary-model-1',
  syncedAt: '2026-12-24T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    ...METADATA,
    attribution: { ...METADATA.attribution },
    shotId: 1,
    gameId: 2026020001,
    teamAbbrev: 'ANA',
    opponentTeamAbbrev: 'EDM',
    playerId: 101,
    period: 1,
    xg: 0.1,
    distanceFeet: 18,
    onGoal: true,
    goal: false,
    xCordAdjusted: 70,
    yCordAdjusted: 0,
    ...overrides,
  };
}

describe('buildShotSummary', () => {
  it('derives the eight summary metrics from the filtered shots', () => {
    const summary = buildShotSummary(
      [
        shot({ shotId: 1, goal: true, onGoal: true, xg: 0.4, distanceFeet: 10, xCordAdjusted: 80, yCordAdjusted: 0 }),
        shot({ shotId: 2, goal: false, onGoal: true, xg: 0.3, distanceFeet: 20, xCordAdjusted: 70, yCordAdjusted: 10 }),
        shot({ shotId: 3, goal: false, onGoal: false, xg: 0.1, distanceFeet: 40, xCordAdjusted: 60, yCordAdjusted: 20 }),
        shot({ shotId: 4, goal: false, onGoal: false, xg: 0.2, distanceFeet: 25, xCordAdjusted: 70, yCordAdjusted: 0 }),
      ],
      METADATA,
    );

    expect(summary.isEmpty).toBe(false);
    expect(summary.attemptCount).toBe(4);
    expect(summary.metrics.attempts.value).toBe(4);
    expect(summary.metrics.shotsOnGoal.value).toBe(2);
    expect(summary.metrics.goals.value).toBe(1);
    expect(summary.metrics.expectedGoals.value).toBeCloseTo(1);
    expect(summary.metrics.goalsMinusXg.value).toBeCloseTo(0);
    expect(summary.metrics.shootingPercentage.value).toBeCloseTo(0.5);
    expect(summary.metrics.averageShotDistanceFeet.value).toBeCloseTo(23.75);
    expect(summary.metrics.highDangerAttempts.value).toBe(2);

    for (const metric of Object.values(summary.metrics)) {
      expect(metric.provenance).toBe('derived');
      expect(metric.metadata).toEqual(METADATA);
    }
  });

  it('returns dash-ready unavailable metrics for a zero-attempt selection', () => {
    const summary = buildShotSummary([], METADATA);
    expect(summary.isEmpty).toBe(true);
    expect(summary.attemptCount).toBe(0);
    for (const metric of Object.values(summary.metrics)) {
      expect(metric.value).toBeNull();
      expect(metric.provenance).toBe('unavailable');
      expect(metric.reason).toMatch(/No shot attempts match/i);
    }
  });

  it('leaves shooting percentage unavailable when no attempts reach the net', () => {
    const summary = buildShotSummary(
      [
        shot({ shotId: 1, goal: false, onGoal: false, xg: 0.2 }),
        shot({ shotId: 2, goal: false, onGoal: false, xg: 0.3 }),
      ],
      METADATA,
    );

    expect(summary.metrics.attempts.value).toBe(2);
    expect(summary.metrics.shotsOnGoal.value).toBe(0);
    expect(summary.metrics.goals.value).toBe(0);
    expect(summary.metrics.shootingPercentage.value).toBeNull();
    expect(summary.metrics.shootingPercentage.provenance).toBe('unavailable');
    expect(summary.metrics.shootingPercentage.reason).toMatch(/shots on goal is zero/i);
    expect(summary.metrics.goalsMinusXg.value).toBeCloseTo(-0.5);
  });

  it('returns null plus reasons for missing shot fields without substituting zero', () => {
    const missingXg = buildShotSummary(
      [
        shot({ shotId: 1, xg: 0.3 }),
        shot({ shotId: 2, xg: undefined }),
      ],
      METADATA,
    );
    expect(missingXg.metrics.attempts.value).toBe(2);
    expect(missingXg.metrics.expectedGoals.value).toBeNull();
    expect(missingXg.metrics.expectedGoals.reason).toMatch(/xg/);
    expect(missingXg.metrics.goalsMinusXg.value).toBeNull();
    expect(missingXg.metrics.shotsOnGoal.value).toBe(2);

    const missingGoal = buildShotSummary(
      [shot({ shotId: 1, goal: undefined })],
      METADATA,
    );
    expect(missingGoal.metrics.goals.value).toBeNull();
    expect(missingGoal.metrics.goals.reason).toMatch(/goal/);
    expect(missingGoal.metrics.goalsMinusXg.value).toBeNull();
    expect(missingGoal.metrics.shootingPercentage.value).toBeNull();

    const missingOnGoal = buildShotSummary(
      [shot({ shotId: 1, onGoal: undefined })],
      METADATA,
    );
    expect(missingOnGoal.metrics.shotsOnGoal.value).toBeNull();
    expect(missingOnGoal.metrics.shootingPercentage.value).toBeNull();
    expect(missingOnGoal.metrics.shootingPercentage.reason).toMatch(/shots on goal/i);

    const missingDistance = buildShotSummary(
      [shot({ shotId: 1, distanceFeet: undefined })],
      METADATA,
    );
    expect(missingDistance.metrics.averageShotDistanceFeet.value).toBeNull();
    expect(missingDistance.metrics.highDangerAttempts.value).toBeNull();
  });

  it('formats summary metrics with locale separators and a true minus sign', () => {
    expect(formatShotSummaryCount(1624)).toBe('1,624');
    expect(formatShotSummaryXg(1234.5)).toBe('1,234.50');
    expect(formatShotSummarySigned(18.2454)).toBe('+18.25');
    expect(formatShotSummarySigned(-1234.5)).toBe('−1,234.50');
    expect(formatShotSummarySigned(-0.0001)).toBe('0.00');
    expect(formatShotSummaryPercent(0.133843)).toBe('13.4%');
    expect(formatShotSummaryDistance(32.4815)).toBe('32.5 ft');
  });
});
