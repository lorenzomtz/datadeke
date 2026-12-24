import { describe, expect, it } from 'vitest';
import leagueJson from '../../public/data/league.json';
import type {
  LeagueIndex,
  ProviderGameRecord,
  ProviderSnapshot,
  ProviderTeamRecord,
} from '../types/data';
import { buildTeamDirectory, type TeamOption } from './teamDirectory';
import {
  buildTeamOverview,
  formatFinishing,
  formatLeagueRank,
  formatPerGame,
  formatSignedValue,
  formatXgTotal,
} from './teamOverview';

const league = leagueJson as unknown as LeagueIndex;
const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'test-model-1',
  syncedAt: '2026-12-23T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

function teamRecord(
  teamAbbrev: string,
  overrides: Partial<ProviderTeamRecord> = {},
): ProviderTeamRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    teamAbbrev,
    xgFor: 100,
    xgAgainst: 70,
    goalsFor: 100,
    goalsAgainst: 70,
    gamesPlayed: 50,
    ...overrides,
  };
}

function gameRecord(
  gameId: number,
  overrides: Partial<ProviderGameRecord> = {},
): ProviderGameRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    gameId,
    homeTeamAbbrev: 'ANA',
    awayTeamAbbrev: 'BOS',
    xgHome: 1,
    xgAway: 0.5,
    goalsHome: 2,
    goalsAway: 0,
    ...overrides,
  };
}

function snapshot(overrides: Partial<ProviderSnapshot> = {}): ProviderSnapshot {
  return {
    schemaVersion: 1,
    season: league.season,
    providerId: 'moneypuck',
    modelVersion: META.modelVersion,
    syncedAt: META.syncedAt,
    capabilities: {
      shotLevel: true,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: true,
    },
    attribution: { ...META.attribution },
    teams: league.teams.map((team) => teamRecord(team.abbrev)),
    games: [],
    skaters: [],
    goalies: [],
    shots: [],
    ...overrides,
  };
}

function selectedTeam(abbrev: string): TeamOption {
  const directory = buildTeamDirectory(league, { activeProviderMeta: null });
  const team = directory.teams.find((entry) => entry.team.abbrev === abbrev);
  if (!team) {
    throw new Error(`Missing team ${abbrev}`);
  }
  return team;
}

describe('team overview model', () => {
  it('builds the selected team header identity, record, points, rank, and snapshot date', () => {
    const overview = buildTeamOverview(league, selectedTeam('ANA'), snapshot());

    expect(overview.team.name).toBe('Anaheim Ducks');
    expect(overview.record).toBe('18-18-3');
    expect(overview.points).toBe('39 pts');
    expect(overview.leagueRank).toEqual({ rank: 21, total: 32 });
    expect(overview.snapshotDate).toBe(league.snapshotDate);
  });

  it('derives xG share, totals, per-game values, league deltas, and official-goals finishing', () => {
    const bases = snapshot({
      teams: league.teams.map((team) =>
        team.abbrev === 'ANA'
          ? teamRecord('ANA', {
              xgFor: 120,
              xgAgainst: 80,
              goalsFor: 130,
              gamesPlayed: 40,
            })
          : teamRecord(team.abbrev),
      ),
      games: [1, 2, 3, 4, 5, 6].map((index) =>
        gameRecord(2026020000 + index, {
          xgHome: index,
          xgAway: index * 0.5,
          goalsHome: index * 2,
        }),
      ),
    });
    const overview = buildTeamOverview(league, selectedTeam('ANA'), bases);

    expect(overview.metrics.xgFor).toMatchObject({ value: 120, provenance: 'provider' });
    expect(overview.metrics.xgAgainst).toMatchObject({ value: 80, provenance: 'provider' });
    expect(overview.metrics.xgShare.value).toBeCloseTo(0.6);
    expect(overview.metrics.xgForPerGame.value).toBeCloseTo(3);
    expect(overview.metrics.xgAgainstPerGame.value).toBeCloseTo(2);
    expect(overview.leagueAverages.xgForPerGame.value).toBeCloseTo(65 / 32);
    expect(overview.leagueAverages.xgForPerGame.denominator).toMatchObject({
      covered: 32,
      expected: 32,
      complete: true,
    });
    expect(overview.metrics.xgForPerGameDelta.value).toBeCloseTo(3 - 65 / 32);
    expect(overview.metrics.xgAgainstPerGameDelta.value).toBeCloseTo(2 - 45.4 / 32);
    // Official standings goals (140) minus provider xG (120), not provider goalsFor (130).
    expect(overview.metrics.finishing.value).toBe(20);
    expect(overview.metrics.finishing.provenance).toBe('derived');
    expect(overview.trends.gameCount).toBe(6);
    expect(overview.trends.xgForRolling.value).toEqual([1, 1.5, 2, 2.5, 3, 4]);
    expect(overview.trends.finishingCumulative.value).toEqual([1, 3, 6, 10, 15, 21]);
  });

  it('discloses partial league-average coverage and keeps missing teams explicit', () => {
    const partial = snapshot({
      teams: league.teams.map((team) =>
        team.abbrev === 'BOS'
          ? teamRecord('BOS', { gamesPlayed: undefined })
          : teamRecord(team.abbrev),
      ),
    });
    const overview = buildTeamOverview(league, selectedTeam('ANA'), partial);

    expect(overview.leagueAverages.xgForPerGame.denominator).toMatchObject({
      covered: 31,
      expected: 32,
      complete: false,
      missingTeamAbbrevs: ['BOS'],
    });
    expect(overview.leagueAverages.xgForPerGame.reason).toMatch(/31 of 32 teams/);
    expect(overview.metrics.xgForPerGameDelta.value).not.toBeNull();
  });

  it('keeps missing capabilities and missing records unavailable with reasons', () => {
    const noTeam = snapshot({
      capabilities: {
        shotLevel: true,
        team: false,
        skater: true,
        goalie: true,
        gameLog: false,
        situation: true,
        periodSplits: true,
      },
      teams: [],
    });
    const overview = buildTeamOverview(league, selectedTeam('ANA'), noTeam);

    expect(overview.metrics.xgShare.value).toBeNull();
    expect(overview.metrics.xgShare.reason).toMatch(/team capability unavailable/);
    expect(overview.metrics.xgForPerGameDelta.value).toBeNull();
    expect(overview.metrics.finishing.value).toBeNull();
    expect(overview.trends.xgForRolling.value).toBeNull();
    expect(overview.trends.xgForRolling.reason).toMatch(/gameLog capability/);
  });

  it('formats totals, per-game values, signed deltas, and ranks consistently', () => {
    expect(formatXgTotal(120.75)).toBe('120.8');
    expect(formatPerGame(3.1)).toBe('3.10');
    expect(formatSignedValue(0.96875, 2)).toBe('+0.97');
    expect(formatSignedValue(-1.5, 1)).toBe('-1.5');
    expect(formatSignedValue(-0.0001, 2)).toBe('0.00');
    expect(formatFinishing(20)).toBe('+20.0');
    expect(formatFinishing(-3.25)).toBe('-3.3');
    expect(formatLeagueRank(21, 32)).toBe('#21 of 32');
  });
});
