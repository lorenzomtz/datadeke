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
        href: 'providers/moneypuck.json',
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
});
