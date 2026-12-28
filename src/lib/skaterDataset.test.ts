import { describe, expect, it } from 'vitest';
import type {
  PlayerRef,
  ProviderPlayerRecord,
  ProviderSnapshot,
  ProviderValueMetadata,
} from '../types/data';
import {
  ALL_LEAGUE_MIN_GAMES_PLAYED,
  buildSkaterDataset,
  createEmptySkaterOfficialStats,
  parseSkaterOfficialStats,
  type SkaterOfficialStats,
} from './skaterDataset';

const META: ProviderValueMetadata = {
  providerId: 'moneypuck',
  modelVersion: 'skater-dataset-model-1',
  syncedAt: '2026-12-24T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

const ALL_CAPABILITIES = {
  shotLevel: true,
  team: true,
  skater: true,
  goalie: true,
  gameLog: true,
  situation: true,
  periodSplits: true,
};

function snapshot(
  skaters: ProviderPlayerRecord[],
  capabilities = ALL_CAPABILITIES,
): ProviderSnapshot {
  return {
    schemaVersion: 1,
    season: '20262027',
    providerId: META.providerId,
    modelVersion: META.modelVersion,
    syncedAt: META.syncedAt,
    capabilities,
    attribution: { ...META.attribution },
    teams: [],
    games: [],
    skaters,
    goalies: [],
    shots: [],
  };
}

function skater(
  playerId: number,
  teamAbbrev: string,
  overrides: Partial<ProviderPlayerRecord> = {},
): ProviderPlayerRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    playerId,
    teamAbbrev,
    xg: 10,
    goals: 8,
    toiSeconds: 12000,
    attempts: 100,
    shotsOnGoal: 50,
    ...overrides,
  };
}

function player(
  playerId: number,
  name: string,
  teamAbbrev: string,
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
    sweaterNumber: 12,
    positionCode: 'C',
    positionGroup: 'forward',
    headshotUrl: null,
    active: true,
    href: `players/${playerId}.json`,
    ...overrides,
  };
}

function official(overrides: Partial<SkaterOfficialStats> = {}): SkaterOfficialStats {
  return {
    ...createEmptySkaterOfficialStats(),
    gamesPlayed: 20,
    goals: 9,
    assists: 11,
    points: 20,
    shotsOnGoal: 55,
    shootingPct: 9 / 55,
    avgTimeOnIceSeconds: 900,
    ...overrides,
  };
}

describe('parseSkaterOfficialStats', () => {
  it('parses official skater season stats and ignores goalie stats', () => {
    expect(
      parseSkaterOfficialStats({
        playerId: 101,
        teamAbbrev: 'ANA',
        season: '20262027',
        gameType: 2,
        gamesPlayed: 22,
        goals: 4,
        assists: 3,
        points: 7,
        plusMinus: -3,
        penaltyMinutes: 49,
        powerPlayGoals: 0,
        shorthandedGoals: 0,
        gameWinningGoals: 0,
        overtimeGoals: 0,
        shots: 35,
        shootingPctg: 0.114286,
        avgTimeOnIcePerGame: 711,
        avgShiftsPerGame: 15.68,
        faceoffWinPctg: 0.75,
      }),
    ).toEqual({
      gamesPlayed: 22,
      goals: 4,
      assists: 3,
      points: 7,
      shotsOnGoal: 35,
      shootingPct: 0.114286,
      avgTimeOnIceSeconds: 711,
    });

    expect(parseSkaterOfficialStats(null)).toEqual(createEmptySkaterOfficialStats());
    expect(
      parseSkaterOfficialStats({
        playerId: 1,
        teamAbbrev: 'ANA',
        season: '20262027',
        gameType: 2,
        gamesPlayed: 3,
        goalsAgainstAverage: 2.5,
        savePercentage: 0.91,
        shotsAgainst: 100,
        saves: 91,
        goalsAgainst: 9,
        shutouts: 0,
        timeOnIce: 5400,
      } as never),
    ).toEqual(createEmptySkaterOfficialStats());
  });
});

describe('buildSkaterDataset', () => {
  it('joins active-provider xG with official identity, goals, stats, and derived TOI', () => {
    const result = buildSkaterDataset(
      snapshot([skater(101, 'ANA', { xg: 10, goals: 7, toiSeconds: 12000 })]),
      [player(101, 'Alex Shooter', 'ANA', { positionCode: 'L' })],
      new Map([[101, official({ gamesPlayed: 20, goals: 9, assists: 11, points: 20, avgTimeOnIceSeconds: 900 })]]),
      { scope: 'selected', selectedTeamAbbrev: 'ANA' },
    );

    expect(result.provenance).toBe('derived');
    expect(result.value).not.toBeNull();
    const row = result.value!.rows[0];
    expect(row).toMatchObject({
      playerId: 101,
      name: 'Alex Shooter',
      teamAbbrev: 'ANA',
      sweaterNumber: 12,
      positionCode: 'L',
      positionGroup: 'forward',
      gamesPlayed: 20,
      goals: 9,
      assists: 11,
      points: 20,
      xg: 10,
      toiSeconds: 18000,
      shotsOnGoal: 55,
      attempts: 100,
    });
    // xG/60 = 10 / (18000 / 3600) = 2.00
    expect(row.xgPer60).toBeCloseTo(2);
    // finishing/60 = (9 - 10) / (18000 / 3600) = -0.20
    expect(row.finishingPer60).toBeCloseTo(-0.2);
    expect(row.goalsMinusXg).toBeCloseTo(-1);
    expect(row.shootingPct).toBeCloseTo(9 / 55);
  });

  it('falls back to provider goals, TOI, and stats when official data is unavailable', () => {
    const result = buildSkaterDataset(
      snapshot([
        skater(101, 'ANA', {
          xg: 6,
          goals: 4,
          toiSeconds: 3600,
          gamesPlayed: 12,
          assists: 5,
          points: 9,
          shotsOnGoal: 20,
        }),
      ]),
      [player(101, 'Alex Shooter', 'ANA')],
      new Map(),
      { scope: 'selected', selectedTeamAbbrev: 'ANA' },
    );
    const row = result.value!.rows[0];
    expect(row.gamesPlayed).toBe(12);
    expect(row.goals).toBe(4);
    expect(row.assists).toBe(5);
    expect(row.points).toBe(9);
    expect(row.toiSeconds).toBe(3600);
    expect(row.xgPer60).toBeCloseTo(6);
    expect(row.finishingPer60).toBeCloseTo(-2);
    expect(row.shootingPct).toBeCloseTo(4 / 20);
  });

  it('scopes to the selected team and applies minimum GP only in all-team scope', () => {
    const skaters = [
      skater(101, 'EDM', { goals: 14 }),
      skater(102, 'TOR', { goals: 13 }),
    ];
    const players = [
      player(101, 'Connor McDavid', 'EDM'),
      player(102, 'Auston Matthews', 'TOR'),
      player(103, 'Depth Forward', 'EDM'),
    ];
    const stats = new Map<number, SkaterOfficialStats>([
      [101, official({ gamesPlayed: ALL_LEAGUE_MIN_GAMES_PLAYED + 5 })],
      [102, official({ gamesPlayed: ALL_LEAGUE_MIN_GAMES_PLAYED })],
      [103, official({ gamesPlayed: ALL_LEAGUE_MIN_GAMES_PLAYED - 1 })],
    ]);

    const selected = buildSkaterDataset(
      snapshot(skaters),
      players,
      stats,
      { scope: 'selected', selectedTeamAbbrev: 'TOR' },
    );
    expect(selected.value!.rows.map((row) => row.playerId)).toEqual([102]);
    expect(selected.value!.minimumGamesPlayed).toBeNull();

    const all = buildSkaterDataset(
      snapshot(skaters),
      players,
      stats,
      { scope: 'all', selectedTeamAbbrev: 'TOR' },
    );
    expect(all.value!.rows.map((row) => row.playerId).sort((a, b) => a - b)).toEqual([
      101,
      102,
    ]);
    expect(all.value!.minimumGamesPlayed).toBe(ALL_LEAGUE_MIN_GAMES_PLAYED);
    expect(all.value!.excludedByMinimumGamesPlayed).toBe(1);
    expect(all.value!.teamCount).toBe(2);
  });

  it('never zero-fills missing xG or zero-TOI rates and excludes goalies', () => {
    const result = buildSkaterDataset(
      snapshot([
        skater(101, 'ANA', { xg: undefined }),
        skater(102, 'ANA', { xg: 5, toiSeconds: 0 }),
        skater(103, 'ANA', { xg: 3, toiSeconds: 3600 }),
      ]),
      [
        player(101, 'Missing Xg', 'ANA'),
        player(102, 'Zero Toi', 'ANA'),
        player(103, 'Valid Skater', 'ANA'),
        player(104, 'Goalie', 'ANA', {
          positionCode: 'G',
          positionGroup: 'goalie',
        }),
      ],
      new Map(),
      { scope: 'selected', selectedTeamAbbrev: 'ANA' },
    );

    expect(result.value!.rows.map((row) => row.playerId).sort((a, b) => a - b)).toEqual([
      101,
      102,
      103,
    ]);
    const missingXg = result.value!.rows.find((row) => row.playerId === 101)!;
    expect(missingXg.xg).toBeNull();
    expect(missingXg.goalsMinusXg).toBeNull();
    expect(missingXg.xgPer60).toBeNull();
    expect(missingXg.finishingPer60).toBeNull();
    const zeroToi = result.value!.rows.find((row) => row.playerId === 102)!;
    expect(zeroToi.xg).toBe(5);
    expect(zeroToi.xgPer60).toBeNull();
    expect(zeroToi.finishingPer60).toBeNull();
    expect(result.value!.excludedMissingXgCount).toBe(1);
    expect(result.value!.excludedMissingToiCount).toBe(1);
  });

  it('returns unavailable when the active model lacks the skater capability', () => {
    const result = buildSkaterDataset(
      snapshot([], { ...ALL_CAPABILITIES, skater: false }),
      [player(101, 'Alex Shooter', 'ANA')],
      new Map(),
      { scope: 'selected', selectedTeamAbbrev: 'ANA' },
    );
    expect(result.value).toBeNull();
    expect(result.provenance).toBe('unavailable');
    expect(result.reason).toMatch(/skater/i);
  });

  it('handles an empty scope without NaN or invented values', () => {
    const result = buildSkaterDataset(
      snapshot([]),
      [],
      new Map(),
      { scope: 'selected', selectedTeamAbbrev: 'ANA' },
    );
    expect(result.value).toMatchObject({
      rows: [],
      teamCount: 0,
      excludedByMinimumGamesPlayed: 0,
      excludedMissingXgCount: 0,
      excludedMissingToiCount: 0,
    });
    expect(formatNumberFinite(result.value!.rows.length)).toBe(true);
  });
});

function formatNumberFinite(value: number): boolean {
  return Number.isFinite(value);
}
