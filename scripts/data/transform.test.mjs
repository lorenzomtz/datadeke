// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildDeliveryFiles } from './delivery.mjs';
import { createNhlFixture } from './test-fixtures.mjs';
import { normalizeLeagueData } from './transform.mjs';
import { validateLeagueSnapshot } from './validate.mjs';

const NOW = new Date('2026-12-22T18:00:00Z');

function normalizeFixture(fixture) {
  return normalizeLeagueData({
    season: fixture.season,
    standingsPayload: fixture.standings,
    teamPayloads: fixture.teams.map((team) => ({
      abbrev: team.abbrev,
      roster: team.roster,
      schedule: team.schedule,
      clubStats: team.clubStats,
    })),
    providerMetas: [],
    providerSnapshots: {},
    now: () => NOW,
  });
}

function teamPayload(fixture, abbrev) {
  return fixture.byAbbrev.get(abbrev);
}

function playerInSnapshot(snapshot, playerId) {
  const matches = snapshot.players.filter((player) => player.id === playerId);
  expect(matches).toHaveLength(1);
  return matches[0];
}

describe('normalizeLeagueData roster deduplication', () => {
  it('replaces a stats-less duplicate with the stats-bearing team when the stats team sorts later', () => {
    const fixture = createNhlFixture({ season: '20252026' });
    const sourcePlayer = teamPayload(fixture, 'BOS').roster.forwards[0];
    teamPayload(fixture, 'ANA').roster.forwards.push({ ...sourcePlayer });

    const snapshot = normalizeFixture(fixture);
    const player = playerInSnapshot(snapshot, sourcePlayer.id);

    expect(player.teamAbbrev).toBe('BOS');
    expect(player.seasonStats).toMatchObject({
      playerId: sourcePlayer.id,
      teamAbbrev: 'BOS',
    });
    // The fixture has 32 teams with four players each; duplicating a roster entry adds no player.
    expect(snapshot.players).toHaveLength(128);
  });

  it('keeps the stats-bearing team when a stat-less duplicate appears on a later-sorted team', () => {
    const fixture = createNhlFixture({ season: '20252026' });
    const sourcePlayer = teamPayload(fixture, 'FLA').roster.forwards[0];
    teamPayload(fixture, 'SEA').roster.forwards.push({ ...sourcePlayer });

    const snapshot = normalizeFixture(fixture);
    const player = playerInSnapshot(snapshot, sourcePlayer.id);

    expect(player.teamAbbrev).toBe('FLA');
    expect(player.seasonStats).toMatchObject({
      playerId: sourcePlayer.id,
      teamAbbrev: 'FLA',
    });
  });

  it('prefers the team with more games played when both rosters have season stats', () => {
    const fixture = createNhlFixture({ season: '20252026' });
    const sourcePlayer = teamPayload(fixture, 'BOS').roster.forwards[0];
    const sourceStats = teamPayload(fixture, 'BOS').clubStats.skaters.find(
      (row) => row.playerId === sourcePlayer.id,
    );
    expect(sourceStats).toBeTruthy();
    teamPayload(fixture, 'ANA').roster.forwards.push({ ...sourcePlayer });
    teamPayload(fixture, 'ANA').clubStats.skaters.push({
      ...sourceStats,
      gamesPlayed: sourceStats.gamesPlayed - 5,
    });

    const snapshot = normalizeFixture(fixture);
    const player = playerInSnapshot(snapshot, sourcePlayer.id);

    expect(player.teamAbbrev).toBe('BOS');
    expect(player.seasonStats?.gamesPlayed).toBe(sourceStats.gamesPlayed);
  });

  it('breaks equal-games duplicates deterministically by team abbreviation', () => {
    const fixture = createNhlFixture({ season: '20252026' });
    const sourcePlayer = teamPayload(fixture, 'BOS').roster.forwards[0];
    const sourceStats = teamPayload(fixture, 'BOS').clubStats.skaters.find(
      (row) => row.playerId === sourcePlayer.id,
    );
    expect(sourceStats).toBeTruthy();
    teamPayload(fixture, 'ANA').roster.forwards.push({ ...sourcePlayer });
    teamPayload(fixture, 'ANA').clubStats.skaters.push({ ...sourceStats });

    const snapshot = normalizeFixture(fixture);
    const player = playerInSnapshot(snapshot, sourcePlayer.id);

    expect(player.teamAbbrev).toBe('ANA');
    expect(player.seasonStats).toMatchObject({
      playerId: sourcePlayer.id,
      teamAbbrev: 'ANA',
      gamesPlayed: sourceStats.gamesPlayed,
    });
  });
});

describe('normalizeLeagueData roster and club-stats union', () => {
  it('synthesizes a canonical goalie from club-stats when the roster has no matching goalie', () => {
    const fixture = createNhlFixture({ season: '20252026' });
    const fla = teamPayload(fixture, 'FLA');
    const rosterGoalie = fla.roster.goalies[0];
    const existingStats = fla.clubStats.goalies[0];
    fla.clubStats.goalies = [
      {
        ...existingStats,
        playerId: 9_000_001,
        firstName: { default: 'Sergei' },
        lastName: { default: 'Replacement' },
        headshot: 'https://assets.example.test/mugs/9000001.png',
      },
    ];

    const snapshot = normalizeFixture(fixture);
    const rosterOnly = playerInSnapshot(snapshot, rosterGoalie.id);
    expect(rosterOnly).toMatchObject({
      teamAbbrev: 'FLA',
      positionGroup: 'goalie',
      seasonStats: null,
    });

    const synthesized = playerInSnapshot(snapshot, 9_000_001);
    expect(synthesized).toMatchObject({
      id: 9_000_001,
      name: 'Sergei Replacement',
      firstName: 'Sergei',
      lastName: 'Replacement',
      initials: 'SR',
      teamAbbrev: 'FLA',
      positionGroup: 'goalie',
      positionCode: null,
      headshotUrl: 'https://assets.example.test/mugs/9000001.png',
      active: true,
      seasonStats: {
        playerId: 9_000_001,
        teamAbbrev: 'FLA',
        season: '20252026',
        gameType: 2,
        gamesPlayed: 16,
        wins: 9,
      },
    });
    expect(snapshot.players).toHaveLength(129);
    expect(snapshot.goalies).toContainEqual(synthesized.seasonStats);

    const files = buildDeliveryFiles(snapshot);
    const flaFile = files.get('teams/FLA.json');
    expect(flaFile.roster.some((ref) => ref.playerId === 9_000_001)).toBe(true);
    expect(files.has('players/9000001.json')).toBe(true);
    expect(() => validateLeagueSnapshot(snapshot)).not.toThrow();
  });

  it('merges roster bio fields when the stats-bearing club-stats entry is on another team', () => {
    const fixture = createNhlFixture({ season: '20252026' });
    const fla = teamPayload(fixture, 'FLA');
    const bos = teamPayload(fixture, 'BOS');
    const rosterPlayer = fla.roster.forwards[0];
    const originalStats = fla.clubStats.skaters.find(
      (row) => row.playerId === rosterPlayer.id,
    );
    expect(originalStats).toBeTruthy();
    fla.clubStats.skaters = fla.clubStats.skaters.filter(
      (row) => row.playerId !== rosterPlayer.id,
    );
    bos.clubStats.skaters.push({
      ...originalStats,
      firstName: { default: rosterPlayer.firstName.default },
      lastName: { default: rosterPlayer.lastName.default },
      positionCode: rosterPlayer.positionCode,
      headshot: null,
    });

    const snapshot = normalizeFixture(fixture);
    const player = playerInSnapshot(snapshot, rosterPlayer.id);

    expect(player).toMatchObject({
      id: rosterPlayer.id,
      name: `${rosterPlayer.firstName.default} ${rosterPlayer.lastName.default}`,
      teamAbbrev: 'BOS',
      positionGroup: 'forward',
      sweaterNumber: 11,
      positionCode: 'C',
      shootsCatches: 'R',
      birthDate: '1995-01-01',
      birthCity: 'Test City',
      birthCountry: 'CAN',
      heightInInches: 73,
      weightInPounds: 195,
      headshotUrl: rosterPlayer.headshot,
      seasonStats: {
        playerId: rosterPlayer.id,
        teamAbbrev: 'BOS',
        season: '20252026',
        gameType: 2,
        gamesPlayed: 20,
      },
    });
    expect(() => validateLeagueSnapshot(snapshot)).not.toThrow();
  });

  it('synthesizes skater players with position groups inferred from club-stats position codes', () => {
    const fixture = createNhlFixture({ season: '20252026' });
    const fla = teamPayload(fixture, 'FLA');
    const existingStats = fla.clubStats.skaters[0];
    fla.clubStats.skaters.push(
      {
        ...existingStats,
        playerId: 9_000_002,
        firstName: { default: 'New' },
        lastName: { default: 'Defender' },
        positionCode: 'D',
        headshot: null,
      },
      {
        ...existingStats,
        playerId: 9_000_003,
        firstName: { default: 'New' },
        lastName: { default: 'Center' },
        positionCode: 'C',
        headshot: 'https://assets.example.test/mugs/9000003.png',
      },
    );

    const snapshot = normalizeFixture(fixture);
    const defender = playerInSnapshot(snapshot, 9_000_002);
    expect(defender).toMatchObject({
      name: 'New Defender',
      teamAbbrev: 'FLA',
      positionGroup: 'defense',
      positionCode: 'D',
      headshotUrl: null,
      seasonStats: {
        playerId: 9_000_002,
        teamAbbrev: 'FLA',
        season: '20252026',
        gameType: 2,
      },
    });
    const center = playerInSnapshot(snapshot, 9_000_003);
    expect(center).toMatchObject({
      name: 'New Center',
      teamAbbrev: 'FLA',
      positionGroup: 'forward',
      positionCode: 'C',
      headshotUrl: 'https://assets.example.test/mugs/9000003.png',
    });
    expect(snapshot.players).toHaveLength(130);
    expect(snapshot.skaters).toEqual(
      expect.arrayContaining([defender.seasonStats, center.seasonStats]),
    );
    expect(() => validateLeagueSnapshot(snapshot)).not.toThrow();
  });
});
