import { describe, expect, it } from 'vitest';
import type { PlayerRef, Shot } from '../types/data';
import {
  SHOT_LOG_LIMIT,
  buildShotLog,
  formatShotLogEmptyNetNote,
} from './shotLog';

const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'shot-log-model-1',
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
    timeSeconds: 263,
    xg: 0.1,
    distanceFeet: 18,
    shotDistance: 18.4,
    onGoal: true,
    goal: false,
    shotType: 'wrist',
    situation: '5on5',
    emptyNet: false,
    ...overrides,
  };
}

function player(
  playerId: number,
  name: string,
  teamAbbrev = 'ANA',
  overrides: Partial<PlayerRef> = {},
): PlayerRef {
  return {
    playerId,
    name,
    initials: name
      .split(' ')
      .map((part) => part[0])
      .join(''),
    teamAbbrev,
    sweaterNumber: null,
    positionCode: 'C',
    positionGroup: 'forward',
    headshotUrl: null,
    active: true,
    href: `players/${playerId}.json`,
    ...overrides,
  };
}

describe('buildShotLog', () => {
  it('ranks filtered shots by active-model xG descending and shows the top eight', () => {
    const shots = Array.from({ length: 10 }, (_, index) =>
      shot({
        shotId: index + 1,
        playerId: 101 + index,
        xg: (index + 1) / 100,
        period: (index % 4) + 1,
        timeSeconds: 120 + index,
      }),
    );
    const players = Array.from({ length: 10 }, (_, index) =>
      player(101 + index, `Shooter ${index + 1}`),
    );

    const data = buildShotLog(shots, { players });
    expect(data.rows).toHaveLength(SHOT_LOG_LIMIT);
    expect(data.shownCount).toBe(8);
    expect(data.eligibleCount).toBe(10);
    expect(data.totalAttempts).toBe(10);
    expect(data.excludedEmptyNetCount).toBe(0);
    expect(data.rows.map((row) => row.shotId)).toEqual([10, 9, 8, 7, 6, 5, 4, 3]);
    expect(data.rows.map((row) => row.xgLabel)).toEqual([
      '0.100',
      '0.090',
      '0.080',
      '0.070',
      '0.060',
      '0.050',
      '0.040',
      '0.030',
    ]);
    expect(data.rows[0].shooterName).toBe('Shooter 10');
  });

  it('excludes empty-net attempts only when non-empty-net attempts exist and reports the count', () => {
    const shots = [
      shot({ shotId: 1, xg: 0.5, emptyNet: true }),
      shot({ shotId: 2, xg: 0.4, emptyNet: true }),
      shot({ shotId: 3, xg: 0.3, emptyNet: false }),
      shot({ shotId: 4, xg: 0.2 }),
    ];

    const data = buildShotLog(shots);
    expect(data.excludedEmptyNetCount).toBe(2);
    expect(data.eligibleCount).toBe(2);
    expect(data.rows.map((row) => row.shotId)).toEqual([3, 4]);
    expect(data.rows.some((row) => row.emptyNet)).toBe(false);
    expect(formatShotLogEmptyNetNote(data.excludedEmptyNetCount)).toBe(
      '2 empty-net attempts excluded from the ranking.',
    );

    const single = buildShotLog([shot({ xg: 0.3, emptyNet: true }), shot({ xg: 0.4 })]);
    expect(formatShotLogEmptyNetNote(single.excludedEmptyNetCount)).toBe(
      '1 empty-net attempt excluded from the ranking.',
    );
  });

  it('shows only empty-net attempts without exclusion wording when no other attempts remain', () => {
    const shots = [
      shot({ shotId: 1, xg: 0.4, emptyNet: true }),
      shot({ shotId: 2, xg: 0.2, emptyNet: true }),
    ];
    const data = buildShotLog(shots);

    expect(data.rows.map((row) => row.shotId)).toEqual([1, 2]);
    expect(data.excludedEmptyNetCount).toBe(0);
    expect(data.eligibleCount).toBe(2);
    expect(formatShotLogEmptyNetNote(data.excludedEmptyNetCount)).toBeNull();
  });

  it('formats shooter, period/time, situation, shot type, distance, xG, and result columns', () => {
    const players = [
      player(101, 'Alex Shooter', 'ANA', { positionCode: 'L' }),
      player(201, 'Connor Opponent', 'EDM', { positionCode: 'D' }),
    ];
    const shots = [
      shot({
        shotId: 1,
        playerId: 101,
        period: 3,
        timeSeconds: 3492,
        situation: '5on4',
        shotType: 'snap',
        distanceFeet: 22.5,
        xg: 0.4,
        goal: true,
        onGoal: true,
        outcome: 'goal',
      }),
      shot({
        shotId: 2,
        playerId: 201,
        teamAbbrev: 'EDM',
        opponentTeamAbbrev: 'ANA',
        period: 4,
        timeSeconds: 3604,
        situation: 'other',
        shotType: null,
        distanceFeet: undefined,
        shotDistance: undefined,
        xg: 0.12345,
        goal: false,
        onGoal: false,
        outcome: 'miss',
      }),
    ];

    const data = buildShotLog(shots, { players });
    expect(data.rows).toHaveLength(2);
    const first = data.rows[0];
    expect(first).toMatchObject({
      shotId: 1,
      shooterName: 'Alex Shooter',
      teamAbbrev: 'ANA',
      positionCode: 'L',
      periodLabel: '3rd · 18:12',
      situationLabel: 'Power play',
      shotTypeLabel: 'SNAP',
      distanceLabel: '22.5 ft',
      xgLabel: '0.400',
      result: 'goal',
      resultLabel: 'Goal',
    });
    const second = data.rows[1];
    expect(second).toMatchObject({
      shooterName: 'Connor Opponent',
      teamAbbrev: 'EDM',
      positionCode: 'D',
      periodLabel: 'OT · 0:04',
      situationLabel: 'Other',
      shotTypeLabel: 'Unavailable',
      distanceLabel: 'Unavailable',
      xgLabel: '0.123',
      result: 'miss',
      resultLabel: 'Missed',
    });
  });

  it('labels results as Goal, On goal, Missed, and Blocked', () => {
    const shots = [
      shot({ shotId: 1, xg: 0.4, goal: true, onGoal: true, outcome: 'goal' }),
      shot({ shotId: 2, xg: 0.3, goal: false, onGoal: true, outcome: 'shot-on-goal' }),
      shot({ shotId: 3, xg: 0.2, goal: false, onGoal: false, outcome: 'miss' }),
      shot({ shotId: 4, xg: 0.1, goal: false, onGoal: false, outcome: 'blocked' }),
    ];
    const data = buildShotLog(shots);
    expect(data.rows.map((row) => [row.result, row.resultLabel])).toEqual([
      ['goal', 'Goal'],
      ['shot-on-goal', 'On goal'],
      ['miss', 'Missed'],
      ['blocked', 'Blocked'],
    ]);
  });

  it('handles missing xG and missing player identities without NaN or invented values', () => {
    const data = buildShotLog([
      shot({ shotId: 1, playerId: 101, xg: 0.2 }),
      shot({ shotId: 2, playerId: 102, xg: null }),
      shot({ shotId: 3, playerId: undefined, playerName: 'Same Name', xg: 0.1 }),
    ]);
    expect(data.rows.map((row) => row.shotId)).toEqual([1, 3, 2]);
    expect(data.rows[0].shooterName).toBe('Player 101');
    expect(data.rows[1].shooterName).toBe('Same Name');
    expect(data.rows[2].xgLabel).toBe('—');
    expect(data.rows[2].xg).toBeNull();
  });

  it('handles zero-shot selections and custom limits without NaN or Infinity', () => {
    const empty = buildShotLog([]);
    expect(empty.rows).toEqual([]);
    expect(empty.shownCount).toBe(0);
    expect(empty.eligibleCount).toBe(0);
    expect(empty.excludedEmptyNetCount).toBe(0);
    expect(empty.totalAttempts).toBe(0);

    const limited = buildShotLog(
      Array.from({ length: 4 }, (_, index) => shot({ shotId: index + 1, xg: index + 1 })),
      { limit: 2 },
    );
    expect(limited.rows.map((row) => row.xg)).toEqual([4, 3]);
    expect(limited.shownCount).toBe(2);
    expect(limited.eligibleCount).toBe(4);
  });
});
