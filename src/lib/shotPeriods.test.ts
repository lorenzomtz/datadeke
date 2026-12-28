import { describe, expect, it } from 'vitest';
import type { Shot } from '../types/data';
import {
  buildShotPeriodData,
  formatShotPeriodValue,
} from './shotPeriods';

const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'shot-period-model-1',
  syncedAt: '2026-12-24T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    ...META,
    attribution: { ...META.attribution },
    shotId: 1,
    gameId: 2026020001,
    teamAbbrev: 'ANA',
    opponentTeamAbbrev: 'EDM',
    playerId: 101,
    period: 1,
    timeSeconds: 120,
    xg: 0.1,
    onGoal: true,
    goal: false,
    ...overrides,
  };
}

describe('buildShotPeriodData', () => {
  it('aggregates active-model xG, attempts, and goals by period', () => {
    const data = buildShotPeriodData([
      shot({ shotId: 1, period: 1, xg: 0.4, goal: true }),
      shot({ shotId: 2, period: 1, xg: 0.15, goal: false }),
      shot({ shotId: 3, period: 2, xg: 0.2, goal: true }),
      shot({ shotId: 4, period: 3, xg: 0.3, goal: false }),
    ]);

    expect(data.rows.map((row) => [row.label, row.attempts, row.goals])).toEqual([
      ['1st', 2, 1],
      ['2nd', 1, 1],
      ['3rd', 1, 0],
    ]);
    expect(data.rows[0].xg).toBeCloseTo(0.55);
    expect(data.rows[1].xg).toBeCloseTo(0.2);
    expect(data.rows[2].xg).toBeCloseTo(0.3);
    expect(data.maxXg).toBeCloseTo(0.55);
    expect(data.totalAttempts).toBe(4);
    expect(data.totalGoals).toBe(2);
    expect(data.includesOvertime).toBe(false);
  });

  it('adds OT only when overtime shots exist or the period filter selects OT', () => {
    const withoutOvertime = buildShotPeriodData([
      shot({ shotId: 1, period: 1 }),
      shot({ shotId: 2, period: 3 }),
    ]);
    expect(withoutOvertime.rows.map((row) => row.label)).toEqual(['1st', '2nd', '3rd']);
    expect(withoutOvertime.includesOvertime).toBe(false);

    const withOvertime = buildShotPeriodData([
      shot({ shotId: 1, period: 1 }),
      shot({ shotId: 2, period: 4, xg: 0.5, goal: true }),
    ]);
    expect(withOvertime.rows.map((row) => row.label)).toEqual(['1st', '2nd', '3rd', 'OT']);
    expect(withOvertime.includesOvertime).toBe(true);
    expect(withOvertime.rows[3]).toMatchObject({ attempts: 1, goals: 1 });
    expect(withOvertime.rows[3].xg).toBeCloseTo(0.5);

    const filteredToOvertime = buildShotPeriodData([shot({ period: 1 })], {
      periodFilter: 'ot',
    });
    expect(filteredToOvertime.rows.map((row) => row.label)).toEqual([
      '1st',
      '2nd',
      '3rd',
      'OT',
    ]);
    expect(filteredToOvertime.rows[3]).toMatchObject({ attempts: 0, goals: 0, xg: null });
  });

  it('keeps empty periods as null xG with an em dash value label', () => {
    const data = buildShotPeriodData([shot({ period: 1, xg: 0.25 })]);

    expect(data.rows[1]).toMatchObject({
      label: '2nd',
      attempts: 0,
      goals: 0,
      xg: null,
    });
    expect(formatShotPeriodValue(data.rows[0])).toBe('0.25');
    expect(formatShotPeriodValue(data.rows[1])).toBe('—');
    expect(formatShotPeriodValue(data.rows[2])).toBe('—');
  });

  it('marks a period xG unavailable without substituting zero when an attempt lacks xG', () => {
    const data = buildShotPeriodData([
      shot({ shotId: 1, period: 1, xg: 0.3 }),
      shot({ shotId: 2, period: 1, xg: undefined }),
      shot({ shotId: 3, period: 2, xg: 0.2 }),
    ]);

    expect(data.rows[0].attempts).toBe(2);
    expect(data.rows[0].xg).toBeNull();
    expect(data.rows[0].hasMissingXg).toBe(true);
    expect(formatShotPeriodValue(data.rows[0])).toBe('—');
    expect(data.rows[1].xg).toBeCloseTo(0.2);
    expect(data.maxXg).toBeCloseTo(0.2);
  });

  it('handles zero-shot and zero-xG selections without NaN or Infinity', () => {
    const empty = buildShotPeriodData([]);
    expect(empty.totalAttempts).toBe(0);
    expect(empty.totalGoals).toBe(0);
    expect(empty.maxXg).toBe(0);
    expect(empty.rows).toHaveLength(3);
    expect(empty.rows.every((row) => row.xg === null && row.attempts === 0)).toBe(true);
    expect(empty.rows.every((row) => Number.isFinite(row.goals))).toBe(true);

    const zeroXg = buildShotPeriodData([shot({ shotId: 1, period: 2, xg: 0 })]);
    expect(zeroXg.maxXg).toBe(0);
    expect(zeroXg.rows[1].xg).toBe(0);
    expect(formatShotPeriodValue(zeroXg.rows[1])).toBe('0.00');
    expect(Number.isFinite(zeroXg.maxXg)).toBe(true);
  });

  it('ignores periods outside the 1st/2nd/3rd/OT display set', () => {
    const data = buildShotPeriodData([
      shot({ shotId: 1, period: 1, xg: 0.2 }),
      shot({ shotId: 2, period: 5, xg: 0.9 }),
    ]);
    expect(data.rows.map((row) => row.label)).toEqual(['1st', '2nd', '3rd']);
    expect(data.rows[0].xg).toBeCloseTo(0.2);
    expect(data.maxXg).toBeCloseTo(0.2);
    expect(data.totalAttempts).toBe(1);
  });
});
