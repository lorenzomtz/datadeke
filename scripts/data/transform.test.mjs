// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createNhlFixture } from './test-fixtures.mjs';
import { normalizeLeagueData } from './transform.mjs';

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
    const baseline = normalizeFixture(createNhlFixture({ season: '20252026' }));
    const sourcePlayer = teamPayload(fixture, 'BOS').roster.forwards[0];
    teamPayload(fixture, 'ANA').roster.forwards.push({ ...sourcePlayer });

    const snapshot = normalizeFixture(fixture);
    const player = playerInSnapshot(snapshot, sourcePlayer.id);

    expect(player.teamAbbrev).toBe('BOS');
    expect(player.seasonStats).toMatchObject({
      playerId: sourcePlayer.id,
      teamAbbrev: 'BOS',
    });
    expect(snapshot.players).toHaveLength(baseline.players.length);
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
