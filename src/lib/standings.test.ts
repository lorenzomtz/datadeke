import { describe, expect, it } from 'vitest';
import leagueJson from '../../public/data/league.json';
import type { LeagueIndex, StandingsRow } from '../types/data';
import {
  buildStandings,
  compareStandings,
  formatDifferentialPerGame,
  formatGoalDifferential,
  formatGoalsPerGame,
  formatLast10,
  formatPointsPercentage,
  formatStreak,
  goalDifferentialBar,
  maxAbsGoalDifferential,
  streakResult,
} from './standings';

const baseLeague = leagueJson as unknown as LeagueIndex;

function withPoints(
  overrides: Record<string, Pick<StandingsRow, 'points' | 'wins' | 'goalDifferential' | 'goalsFor' | 'goalsAgainst'>>,
): LeagueIndex {
  return {
    ...baseLeague,
    standings: baseLeague.standings.map((row) => {
      const override = overrides[row.teamAbbrev];
      return override ? { ...row, ...override } : row;
    }),
  };
}

function rowFor(abbrev: string): StandingsRow {
  const row = baseLeague.standings.find((entry) => entry.teamAbbrev === abbrev);
  if (!row) {
    throw new Error(`Missing standings row for ${abbrev}`);
  }
  return row;
}

describe('standings model', () => {
  it('builds pace rates, records, seeds, and ranks for all 32 teams from the league snapshot', () => {
    const standings = buildStandings(baseLeague);
    expect(standings.teams).toHaveLength(32);
    expect(standings.conferences.map((conference) => conference.conferenceAbbrev)).toEqual([
      'E',
      'W',
    ]);
    for (const conference of standings.conferences) {
      expect(conference.rows).toHaveLength(16);
      expect(conference.rows.map((team) => team.rank)).toEqual(
        Array.from({ length: 16 }, (_, index) => index + 1),
      );
    }

    const edmonton = standings.teams.find((team) => team.teamAbbrev === 'EDM');
    expect(edmonton).toBeDefined();
    expect(edmonton?.gamesPlayed).toBe(39);
    expect(edmonton?.goalsForPerGame).toBeCloseTo(141 / 39, 10);
    expect(edmonton?.goalsAgainstPerGame).toBeCloseTo(105 / 39, 10);
    expect(edmonton?.goalDifferentialPerGame).toBeCloseTo(36 / 39, 10);
    expect(edmonton?.record).toBe('27-8-4');
    expect(edmonton?.seed).toEqual({ label: 'D1', type: 'division' });
    expect(edmonton?.qualified).toBe(true);

    const carolina = standings.teams.find((team) => team.teamAbbrev === 'CAR');
    expect(carolina?.seed).toEqual({ label: 'D1', type: 'division' });

    const vancouver = standings.teams.find((team) => team.teamAbbrev === 'VAN');
    expect(vancouver?.seed).toBeNull();
    expect(vancouver?.qualified).toBe(false);

    const divisionSeeds = standings.teams.filter((team) => team.seed?.type === 'division');
    const wildcardSeeds = standings.teams.filter((team) => team.seed?.type === 'wildcard');
    expect(divisionSeeds).toHaveLength(12);
    expect(wildcardSeeds).toHaveLength(4);
    expect(new Set(wildcardSeeds.map((team) => team.seed?.label))).toEqual(
      new Set(['WC1', 'WC2']),
    );
    expect(standings.teams.filter((team) => team.qualified)).toHaveLength(16);
  });

  it('sorts each conference by points, wins, goal differential, and goals for with division seeds not treated as ahead', () => {
    const standings = buildStandings(baseLeague);
    const eastern = standings.conferences.find(
      (conference) => conference.conferenceAbbrev === 'E',
    )!;
    const western = standings.conferences.find(
      (conference) => conference.conferenceAbbrev === 'W',
    )!;

    const easternPoints = eastern.rows.map((row) => row.row.points);
    expect(easternPoints).toEqual([...easternPoints].sort((left, right) => right - left));
    expect(eastern.rows[0]?.teamAbbrev).toBe('CAR');
    expect(western.rows[0]?.teamAbbrev).toBe('EDM');

    // Buffalo is a wild card with more points than the Islanders' division seed.
    const buffalo = eastern.rows.find((row) => row.teamAbbrev === 'BUF')!;
    const islanders = eastern.rows.find((row) => row.teamAbbrev === 'NYI')!;
    expect(buffalo.seed).toEqual({ label: 'WC2', type: 'wildcard' });
    expect(islanders.seed).toEqual({ label: 'D3', type: 'division' });
    expect(buffalo.row.points).toBe(islanders.row.points);
    expect(buffalo.rank).toBeLessThan(islanders.rank);
  });

  it('assigns top three per division and two wild cards from the remaining teams', () => {
    const league = withPoints({
      BOS: { points: 60, wins: 28, goalDifferential: 40, goalsFor: 160, goalsAgainst: 120 },
      BUF: { points: 59, wins: 27, goalDifferential: 30, goalsFor: 150, goalsAgainst: 120 },
      DET: { points: 10, wins: 5, goalDifferential: -40, goalsFor: 90, goalsAgainst: 130 },
      FLA: { points: 9, wins: 4, goalDifferential: -50, goalsFor: 80, goalsAgainst: 130 },
      MTL: { points: 8, wins: 3, goalDifferential: -55, goalsFor: 75, goalsAgainst: 130 },
      OTT: { points: 7, wins: 2, goalDifferential: -60, goalsFor: 70, goalsAgainst: 130 },
      TBL: { points: 6, wins: 2, goalDifferential: -65, goalsFor: 65, goalsAgainst: 130 },
      TOR: { points: 5, wins: 1, goalDifferential: -70, goalsFor: 60, goalsAgainst: 130 },
      CAR: { points: 50, wins: 24, goalDifferential: 20, goalsFor: 140, goalsAgainst: 120 },
      NJD: { points: 49, wins: 23, goalDifferential: 10, goalsFor: 130, goalsAgainst: 120 },
      NYI: { points: 48, wins: 22, goalDifferential: 0, goalsFor: 120, goalsAgainst: 120 },
      NYR: { points: 47, wins: 21, goalDifferential: -5, goalsFor: 115, goalsAgainst: 120 },
      WSH: { points: 46, wins: 20, goalDifferential: -10, goalsFor: 110, goalsAgainst: 120 },
      CBJ: { points: 45, wins: 19, goalDifferential: -15, goalsFor: 105, goalsAgainst: 120 },
      PHI: { points: 44, wins: 18, goalDifferential: -20, goalsFor: 100, goalsAgainst: 120 },
      PIT: { points: 43, wins: 17, goalDifferential: -25, goalsFor: 95, goalsAgainst: 120 },
    });
    const eastern = buildStandings(league).conferences.find(
      (conference) => conference.conferenceAbbrev === 'E',
    )!;
    const seeds = Object.fromEntries(
      eastern.rows.map((row) => [row.row.teamAbbrev, row.seed?.label ?? null]),
    );
    expect(seeds).toMatchObject({
      BOS: 'D1',
      BUF: 'D2',
      DET: 'D3',
      CAR: 'D1',
      NJD: 'D2',
      NYI: 'D3',
      NYR: 'WC1',
      WSH: 'WC2',
      CBJ: null,
      PIT: null,
    });
    expect(eastern.rows.filter((row) => row.qualified)).toHaveLength(8);
    expect(eastern.rows.find((row) => row.teamAbbrev === 'DET')?.rank).toBe(11);
    expect(eastern.rows.find((row) => row.teamAbbrev === 'WSH')?.rank).toBe(7);
    expect(eastern.rows.find((row) => row.teamAbbrev === 'DET')).toMatchObject({
      qualified: true,
      seed: { label: 'D3', type: 'division' },
    });
  });

  it('orders ties by wins, goal differential, goals for, then abbreviation', () => {
    const make = (
      teamAbbrev: string,
      overrides: Partial<StandingsRow> = {},
    ): StandingsRow => ({
      ...rowFor('ANA'),
      teamAbbrev,
      points: 40,
      wins: 18,
      goalDifferential: 0,
      goalsFor: 100,
      ...overrides,
    });
    expect(compareStandings(make('AAA', { points: 41 }), make('BBB'))).toBeLessThan(0);
    expect(compareStandings(make('AAA', { wins: 19 }), make('BBB'))).toBeLessThan(0);
    expect(
      compareStandings(make('AAA', { goalDifferential: 1 }), make('BBB')),
    ).toBeLessThan(0);
    expect(compareStandings(make('AAA', { goalsFor: 101 }), make('BBB'))).toBeLessThan(0);
    expect(compareStandings(make('AAA'), make('BBB'))).toBeLessThan(0);
    expect(compareStandings(make('AAA'), make('AAA'))).toBe(0);
  });

  it('ignores standings rows without matching team metadata and handles empty standings', () => {
    const orphan = {
      ...baseLeague,
      standings: [
        ...baseLeague.standings,
        {
          ...baseLeague.standings[0],
          teamAbbrev: 'ZZZ',
        },
      ],
    };
    expect(buildStandings(orphan).teams).toHaveLength(32);
    expect(buildStandings({ ...baseLeague, standings: [] }).teams).toEqual([]);
    expect(buildStandings({ ...baseLeague, standings: [] }).conferences).toEqual([]);
  });
});

describe('goal differential bar scale', () => {
  it('finds the league-wide maximum absolute goal differential', () => {
    const standings = buildStandings(baseLeague);
    expect(maxAbsGoalDifferential(standings.teams)).toBe(66);
    expect(maxAbsGoalDifferential([])).toBe(1);
    expect(maxAbsGoalDifferential([{ row: { goalDifferential: 0 } }])).toBe(1);
  });

  it('maps a symmetric domain to 0–100 around zero with clamping', () => {
    const zero = goalDifferentialBar(0, 66);
    expect(zero.zeroPercent).toBeCloseTo(50, 10);
    expect(zero.leftPercent).toBeCloseTo(50, 10);
    expect(zero.widthPercent).toBe(0);
    expect(zero.sign).toBe('zero');

    const positive = goalDifferentialBar(36, 66);
    expect(positive.sign).toBe('positive');
    expect(positive.mappedPercent).toBeCloseTo(50 + (36 / 66) * 50, 10);
    expect(positive.leftPercent).toBeCloseTo(50, 10);
    expect(positive.widthPercent).toBeCloseTo((36 / 66) * 50, 10);

    const negative = goalDifferentialBar(-63, 66);
    expect(negative.sign).toBe('negative');
    expect(negative.leftPercent).toBeCloseTo(50 - (63 / 66) * 50, 10);
    expect(negative.widthPercent).toBeCloseTo((63 / 66) * 50, 10);
    expect(negative.leftPercent + negative.widthPercent).toBeCloseTo(50, 10);

    expect(goalDifferentialBar(100, 66)).toMatchObject({
      leftPercent: 50,
      widthPercent: 50,
      mappedPercent: 100,
    });
    expect(goalDifferentialBar(-100, 66)).toMatchObject({
      leftPercent: 0,
      widthPercent: 50,
      mappedPercent: 0,
    });
  });
});

describe('standings formatters', () => {
  it('formats rates, differentials, points percentage, last 10, and streaks consistently', () => {
    expect(formatGoalsPerGame(141 / 39)).toBe('3.62');
    expect(formatGoalsPerGame(null)).toBe('—');
    expect(formatDifferentialPerGame(36 / 39)).toBe('+0.92');
    expect(formatDifferentialPerGame(-63 / 39)).toBe('−1.62');
    expect(formatDifferentialPerGame(null)).toBe('—');
    expect(formatGoalDifferential(36)).toBe('+36');
    expect(formatGoalDifferential(-1)).toBe('−1');
    expect(formatGoalDifferential(0)).toBe('0');
    expect(formatPointsPercentage(0.74359)).toBe('74.4% points percentage');
    expect(formatPointsPercentage(null)).toBe('—');
    expect(formatLast10(rowFor('EDM'))).toBe('9–1–0');
    expect(formatStreak(rowFor('EDM'))).toBe('W3');
    expect(formatStreak(rowFor('CAR'))).toBe('L1');
    expect(formatStreak(rowFor('TBL'))).toBe('OT1');
    expect(formatStreak({ ...rowFor('EDM'), streakCode: null, streakCount: null })).toBe('—');
    expect(streakResult(rowFor('EDM'))).toBe('W');
    expect(streakResult(rowFor('CAR'))).toBe('L');
    expect(streakResult(rowFor('TBL'))).toBe('OT');
    expect(streakResult({ ...rowFor('EDM'), streakCode: null })).toBeNull();
  });
});
