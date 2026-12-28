import { describe, expect, it } from 'vitest';
import type { SkaterDatasetRow } from './skaterDataset';
import {
  LEADERBOARD_DEFAULT_SORT,
  buildLeaderboardData,
  filterLeaderboardRows,
  nextLeaderboardSort,
  sortLeaderboardRows,
  type LeaderboardSortKey,
} from './skaterLeaderboard';

function row(
  playerId: number,
  overrides: Partial<SkaterDatasetRow> = {},
): SkaterDatasetRow {
  return {
    playerId,
    name: `Player ${playerId}`,
    teamAbbrev: 'ANA',
    sweaterNumber: 10,
    positionCode: 'C',
    positionGroup: 'forward',
    headshotUrl: null,
    gamesPlayed: 20,
    goals: 5,
    assists: 5,
    points: 10,
    xg: 4,
    goalsMinusXg: 1,
    xgPer60: 2,
    finishingPer60: 0.5,
    toiSeconds: 7200,
    attempts: 60,
    shotsOnGoal: 30,
    shootingPct: 0.15,
    ...overrides,
  };
}

describe('skater leaderboard sorting', () => {
  it('defaults to G−xG descending and chooses sensible first directions', () => {
    expect(LEADERBOARD_DEFAULT_SORT).toEqual({
      key: 'goalsMinusXg',
      direction: 'descending',
    });
    expect(nextLeaderboardSort(LEADERBOARD_DEFAULT_SORT, 'player')).toEqual({
      key: 'player',
      direction: 'ascending',
    });
    expect(nextLeaderboardSort(LEADERBOARD_DEFAULT_SORT, 'position')).toEqual({
      key: 'position',
      direction: 'ascending',
    });
    expect(nextLeaderboardSort(LEADERBOARD_DEFAULT_SORT, 'goals')).toEqual({
      key: 'goals',
      direction: 'descending',
    });
    expect(nextLeaderboardSort(LEADERBOARD_DEFAULT_SORT, 'goalsMinusXg')).toEqual({
      key: 'goalsMinusXg',
      direction: 'ascending',
    });
  });

  it('sorts every column with deterministic tie-breaks and nulls last', () => {
    const rows = [
      row(101, { name: 'Zed', teamAbbrev: 'EDM', positionCode: 'C', goals: 5, assists: 2, points: 7, xg: 4, goalsMinusXg: 1, xgPer60: 2.2, shotsOnGoal: 30, shootingPct: 0.2, gamesPlayed: 20 }),
      row(102, { name: 'Amy', teamAbbrev: 'TOR', positionCode: 'D', goals: 5, assists: 1, points: 6, xg: 4, goalsMinusXg: 1, xgPer60: 1.1, shotsOnGoal: 25, shootingPct: 0.1, gamesPlayed: 18 }),
      row(103, { name: 'Bob', teamAbbrev: 'ANA', positionCode: 'L', goals: 3, assists: 8, points: 11, xg: null, goalsMinusXg: null, xgPer60: null, shotsOnGoal: 20, shootingPct: null, gamesPlayed: 22 }),
      row(104, { name: 'Amy', teamAbbrev: 'EDM', positionCode: 'D', goals: 5, assists: 1, points: 6, xg: 4, goalsMinusXg: 1, xgPer60: 1.1, shotsOnGoal: 25, shootingPct: 0.1, gamesPlayed: 18 }),
    ];

    const defaultSorted = sortLeaderboardRows(rows, LEADERBOARD_DEFAULT_SORT);
    expect(defaultSorted.map((entry) => entry.playerId)).toEqual([102, 104, 101, 103]);

    const byName = sortLeaderboardRows(rows, { key: 'player', direction: 'ascending' });
    expect(byName.map((entry) => entry.playerId)).toEqual([102, 104, 103, 101]);
    const byNameDesc = sortLeaderboardRows(rows, { key: 'player', direction: 'descending' });
    expect(byNameDesc.map((entry) => entry.playerId)).toEqual([101, 103, 102, 104]);

    const byPosition = sortLeaderboardRows(rows, { key: 'position', direction: 'ascending' });
    expect(byPosition.map((entry) => entry.playerId)).toEqual([101, 102, 104, 103]);

    const byGoals = sortLeaderboardRows(rows, { key: 'goals', direction: 'descending' });
    expect(byGoals.map((entry) => entry.playerId)).toEqual([102, 104, 101, 103]);
    const byGoalsAsc = sortLeaderboardRows(rows, { key: 'goals', direction: 'ascending' });
    expect(byGoalsAsc[0].playerId).toBe(103);

    const numericKeys: Exclude<LeaderboardSortKey, 'player' | 'position'>[] = [
      'gamesPlayed',
      'goals',
      'assists',
      'points',
      'xg',
      'goalsMinusXg',
      'xgPer60',
      'shotsOnGoal',
      'shootingPct',
    ];
    for (const key of numericKeys) {
      const result = sortLeaderboardRows(rows, { key, direction: 'descending' });
      expect(result, key).toHaveLength(rows.length);
      const values = result.map((entry) => entry[key]);
      const firstNullIndex = values.indexOf(null);
      if (firstNullIndex >= 0) {
        expect(
          values.slice(firstNullIndex).every((value) => value === null),
          `${key} nulls last`,
        ).toBe(true);
      }
    }

    const gMinusXgAsc = sortLeaderboardRows(rows, {
      key: 'goalsMinusXg',
      direction: 'ascending',
    });
    expect(gMinusXgAsc[gMinusXgAsc.length - 1].playerId).toBe(103);
    expect(gMinusXgAsc[0].playerId).toBe(102);
  });
});

describe('skater leaderboard filtering and bars', () => {
  it('searches by player, team, and position with normalized matching', () => {
    const rows = [
      row(101, { name: 'Alex Shooter', teamAbbrev: 'ANA', positionCode: 'L' }),
      row(102, { name: 'Blake Defense', teamAbbrev: 'EDM', positionCode: 'D' }),
      row(103, { name: 'Aatu Räty', teamAbbrev: 'VAN', positionCode: 'C' }),
    ];
    expect(filterLeaderboardRows(rows, 'alex').map((entry) => entry.playerId)).toEqual([101]);
    expect(filterLeaderboardRows(rows, ' EDM ').map((entry) => entry.playerId)).toEqual([102]);
    expect(filterLeaderboardRows(rows, 'd').map((entry) => entry.playerId)).toEqual([102]);
    expect(filterLeaderboardRows(rows, 'raty').map((entry) => entry.playerId)).toEqual([103]);
    expect(filterLeaderboardRows(rows, '')).toEqual(rows);
  });

  it('builds zero-centred G−xG bars scaled to the displayed list and counts filtered rows', () => {
    const data = buildLeaderboardData(
      [
        row(101, { name: 'Plus', goalsMinusXg: 10 }),
        row(102, { name: 'Minus', goalsMinusXg: -5 }),
        row(103, { name: 'Zero', goalsMinusXg: 0 }),
        row(104, { name: 'Missing', goalsMinusXg: null, xg: null }),
      ],
      { query: '', sort: LEADERBOARD_DEFAULT_SORT },
    );

    expect(data.totalCount).toBe(4);
    expect(data.filteredCount).toBe(4);
    expect(data.maxAbsGoalsMinusXg).toBe(10);
    expect(data.rows.map((entry) => entry.playerId)).toEqual([101, 103, 102, 104]);
    expect(data.rows[0].bar).toEqual({ side: 'positive', leftPct: 50, widthPct: 50 });
    expect(data.rows[1].bar).toEqual({ side: 'neutral', leftPct: 50, widthPct: 0 });
    expect(data.rows[2].bar).toEqual({ side: 'negative', leftPct: 25, widthPct: 25 });
    expect(data.rows[3].bar).toEqual({ side: 'neutral', leftPct: 50, widthPct: 0 });

    const filtered = buildLeaderboardData(
      [
        row(101, { name: 'Plus', goalsMinusXg: 10 }),
        row(102, { name: 'Minus', goalsMinusXg: -5 }),
      ],
      { query: 'minus', sort: LEADERBOARD_DEFAULT_SORT },
    );
    expect(filtered.totalCount).toBe(2);
    expect(filtered.filteredCount).toBe(1);
    expect(filtered.rows[0].playerId).toBe(102);
    expect(filtered.maxAbsGoalsMinusXg).toBe(5);
    expect(filtered.rows[0].bar).toEqual({ side: 'negative', leftPct: 0, widthPct: 50 });
  });

  it('handles an empty dataset or no search matches without NaN', () => {
    const empty = buildLeaderboardData([], {
      query: '',
      sort: LEADERBOARD_DEFAULT_SORT,
    });
    expect(empty.rows).toEqual([]);
    expect(empty.totalCount).toBe(0);
    expect(empty.filteredCount).toBe(0);
    expect(empty.maxAbsGoalsMinusXg).toBe(0);
  });
});
