// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { normalizeProviderSnapshot } from './providers.mjs';
import {
  createFixtureProviderSnapshot,
  createNhlFixture,
} from './test-fixtures.mjs';
import { normalizeLeagueData } from './transform.mjs';
import { validateLeagueSnapshot } from './validate.mjs';

const NOW = new Date('2026-12-22T18:00:00Z');

function createValidSnapshot() {
  const fixture = createNhlFixture();
  const provider = normalizeProviderSnapshot(createFixtureProviderSnapshot(fixture), {
    providerId: 'moneypuck',
    season: '20262027',
    now: () => NOW,
  });
  return normalizeLeagueData({
    season: '20262027',
    standingsPayload: fixture.standings,
    teamPayloads: fixture.teams.map((team) => ({
      abbrev: team.abbrev,
      roster: team.roster,
      schedule: team.schedule,
      clubStats: team.clubStats,
    })),
    providerMetas: [
      {
        providerId: 'moneypuck',
        name: 'MoneyPuck',
        status: 'available',
        reason: null,
        modelVersion: provider.modelVersion,
        syncedAt: provider.syncedAt,
        capabilities: provider.capabilities,
        attribution: provider.attribution,
        href: 'providers/moneypuck/meta.json',
      },
    ],
    providerSnapshots: { moneypuck: provider },
    now: () => NOW,
  });
}

describe('validateLeagueSnapshot', () => {
  it('accepts a complete valid snapshot', () => {
    const snapshot = createValidSnapshot();
    expect(validateLeagueSnapshot(snapshot)).toBe(snapshot);
  });

  it('rejects duplicate game ids', () => {
    const snapshot = createValidSnapshot();
    snapshot.games.push({ ...snapshot.games[0] });
    expect(() => validateLeagueSnapshot(snapshot)).toThrow(/duplicates game/);
  });

  it('rejects fewer than 32 teams', () => {
    const snapshot = createValidSnapshot();
    snapshot.teams.pop();
    expect(() => validateLeagueSnapshot(snapshot)).toThrow(/expected 32 teams/);
  });

  it('rejects incomplete player fallback data', () => {
    const snapshot = createValidSnapshot();
    const headshotless = snapshot.players.find((player) => player.headshotUrl === null);
    expect(headshotless).toBeTruthy();
    headshotless.initials = '';
    expect(() => validateLeagueSnapshot(snapshot)).toThrow(/initials is required/);
  });

  it('rejects provider metadata mismatch and capability violations', () => {
    const snapshot = createValidSnapshot();
    snapshot.providerSnapshots.moneypuck.skaters[0].providerId = 'onice';
    expect(() => validateLeagueSnapshot(snapshot)).toThrow(/providerId must match provider snapshot/);

    const capabilitySnapshot = createValidSnapshot();
    capabilitySnapshot.providers[0].capabilities.shotLevel = false;
    capabilitySnapshot.providerSnapshots.moneypuck.capabilities.shotLevel = false;
    expect(() => validateLeagueSnapshot(capabilitySnapshot)).toThrow(/capability "shotLevel" is false/);
  });

  it('rejects providers that are available without a snapshot', () => {
    const snapshot = createValidSnapshot();
    delete snapshot.providerSnapshots.moneypuck;
    expect(() => validateLeagueSnapshot(snapshot)).toThrow(/providerSnapshots\.moneypuck is missing/);
  });

  it('rejects empty available providers, duplicate provider game ids, and nested/negative xG metrics', () => {
    const emptyProvider = createValidSnapshot();
    const emptyCapabilities = {
      shotLevel: false,
      team: false,
      skater: false,
      goalie: false,
      gameLog: false,
      situation: false,
      periodSplits: false,
    };
    emptyProvider.providers[0].capabilities = emptyCapabilities;
    Object.assign(emptyProvider.providerSnapshots.moneypuck, {
      capabilities: emptyCapabilities,
      teams: [],
      games: [],
      skaters: [],
      goalies: [],
      shots: [],
    });
    expect(() => validateLeagueSnapshot(emptyProvider)).toThrow(/must enable at least one capability/);

    const duplicateProviderGames = createValidSnapshot();
    duplicateProviderGames.providerSnapshots.moneypuck.games.push({
      ...duplicateProviderGames.providerSnapshots.moneypuck.games[0],
    });
    expect(() => validateLeagueSnapshot(duplicateProviderGames)).toThrow(/gameId duplicates game/);

    const badMetric = createValidSnapshot();
    badMetric.providerSnapshots.moneypuck.teams[0].expectedGoalsPer60 = -5;
    expect(() => validateLeagueSnapshot(badMetric)).toThrow(
      /expectedGoalsPer60 must be a non-negative finite xG value/,
    );

    const signedHockeyMetrics = createValidSnapshot();
    signedHockeyMetrics.providerSnapshots.moneypuck.goalies[0].goalsSavedAboveExpected = -2.5;
    signedHockeyMetrics.providerSnapshots.moneypuck.skaters[0].goalsAboveExpected = -1.2;
    expect(validateLeagueSnapshot(signedHockeyMetrics)).toBe(signedHockeyMetrics);

    const badSignedMetric = createValidSnapshot();
    badSignedMetric.providerSnapshots.moneypuck.goalies[0].gsax = Number.NaN;
    expect(() => validateLeagueSnapshot(badSignedMetric)).toThrow(
      /gsax must be a finite number \(GSAx\/GSAA may be negative\)/,
    );
  });

  it('accepts provider season participants beyond the current active roster', () => {
    const snapshot = createValidSnapshot();
    const provider = snapshot.providerSnapshots.moneypuck;
    provider.skaters.push({
      ...provider.skaters[0],
      playerId: 99_999_999,
      teamAbbrev: 'EDM',
    });
    provider.goalies.push({
      ...provider.goalies[0],
      playerId: 99_999_998,
      teamAbbrev: 'EDM',
    });
    provider.shots.push({
      ...provider.shots[0],
      playerId: 99_999_999,
    });
    // Traded players can carry a different season summary team than their current roster team.
    provider.skaters[0].teamAbbrev = 'EDM';

    expect(validateLeagueSnapshot(snapshot)).toBe(snapshot);
  });

  it('rejects truncated regular-season schedules', () => {
    const snapshot = createValidSnapshot();
    const gameIndex = snapshot.games.findIndex(
      (game) => game.homeTeam.abbrev === 'ANA' || game.awayTeam.abbrev === 'ANA',
    );
    snapshot.games.splice(gameIndex, 1);
    expect(() => validateLeagueSnapshot(snapshot)).toThrow(
      /team ANA has only 81 regular-season games/,
    );
  });

  it('omits fixture records for capabilities marked false', () => {
    const fixture = createNhlFixture();
    const partial = createFixtureProviderSnapshot(fixture, {
      capabilities: {
        shotLevel: false,
        team: true,
        skater: false,
        goalie: false,
        gameLog: true,
        situation: false,
        periodSplits: false,
      },
    });

    expect(partial.teams).toHaveLength(32);
    expect(partial.games.length).toBeGreaterThan(0);
    expect(partial.skaters).toEqual([]);
    expect(partial.goalies).toEqual([]);
    expect(partial.shots).toEqual([]);
  });
});
