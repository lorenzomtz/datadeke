import { describe, expect, it, vi } from 'vitest';
import type { ProviderMeta } from '../types/data';
import { createFetchLeagueDataSource } from './leagueData';

const META: ProviderMeta = {
  providerId: 'moneypuck',
  name: 'MoneyPuck',
  status: 'available',
  reason: null,
  modelVersion: 'test-model-1.0',
  syncedAt: '2026-12-22T12:00:00.000Z',
  capabilities: {
    shotLevel: true,
    team: true,
    skater: true,
    goalie: true,
    gameLog: true,
    situation: true,
    periodSplits: true,
  },
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
  href: 'providers/moneypuck.json',
};

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

const LEAGUE_BODY = {
  schemaVersion: 1,
  season: '20262027',
  generatedAt: '2026-12-22T12:00:00.000Z',
  snapshotDate: '2026-12-21',
  counts: {
    teams: 0,
    standings: 0,
    games: 0,
    players: 0,
    skaters: 0,
    goalies: 0,
    providersConfigured: 0,
    providerSnapshots: 0,
  },
  files: {},
  providers: [],
  teams: [],
  standings: [],
};

const PROVIDER_BODY = {
  schemaVersion: 1,
  season: '20262027',
  providerId: 'moneypuck',
  modelVersion: 'test-model-1.0',
  syncedAt: '2026-12-22T12:00:00.000Z',
  capabilities: META.capabilities,
  attribution: META.attribution,
  teams: [],
  games: [],
  skaters: [],
  goalies: [],
  shots: [],
};

const TEAM_BODY = {
  schemaVersion: 1,
  season: '20262027',
  generatedAt: '2026-12-22T12:00:00.000Z',
  snapshotDate: '2026-12-21',
  team: { id: 24, abbrev: 'ANA', name: 'Anaheim Ducks' },
  standings: null,
  roster: [],
  games: [],
  providers: {},
};

const PLAYER_BODY = {
  schemaVersion: 1,
  season: '20262027',
  generatedAt: '2026-12-22T12:00:00.000Z',
  snapshotDate: '2026-12-21',
  player: { id: 8478402, name: 'Connor McDavid', teamAbbrev: 'EDM' },
  team: { id: 22, abbrev: 'EDM', name: 'Edmonton Oilers' },
  providers: {},
};

describe('league data source', () => {
  it('loads league.json and provider snapshots from the delivered data directory', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(LEAGUE_BODY))
      .mockResolvedValueOnce(jsonResponse(PROVIDER_BODY));
    const source = createFetchLeagueDataSource({ fetchImpl });

    await expect(source.loadLeague()).resolves.toEqual(LEAGUE_BODY);
    await expect(source.loadProvider(META)).resolves.toEqual(PROVIDER_BODY);

    expect(fetchImpl.mock.calls[0][0]).toBe('/data/league.json');
    expect(fetchImpl.mock.calls[1][0]).toBe('/data/providers/moneypuck.json');
  });

  it('loads normalized team snapshots by abbreviation', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(jsonResponse(TEAM_BODY));
    const source = createFetchLeagueDataSource({ fetchImpl });

    await expect(source.loadTeam?.('ana')).resolves.toEqual(TEAM_BODY);
    expect(fetchImpl.mock.calls[0][0]).toBe('/data/teams/ANA.json');
  });

  it('loads player snapshots by numeric id', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(jsonResponse(PLAYER_BODY));
    const source = createFetchLeagueDataSource({ fetchImpl });

    await expect(source.loadPlayer?.(8478402)).resolves.toEqual(PLAYER_BODY);
    expect(fetchImpl.mock.calls[0][0]).toBe('/data/players/8478402.json');
  });

  it('uses a configured base URL and normalizes slashes', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(jsonResponse(LEAGUE_BODY));
    const source = createFetchLeagueDataSource({ fetchImpl, baseUrl: '/snapshot/' });

    await source.loadLeague();
    expect(fetchImpl.mock.calls[0][0]).toBe('/snapshot/league.json');
  });

  it('fails with a clear error on HTTP errors and malformed payloads', async () => {
    const httpError = createFetchLeagueDataSource({
      fetchImpl: vi.fn().mockResolvedValue(jsonResponse({}, 503)),
    });
    await expect(httpError.loadLeague()).rejects.toThrow(/503/);

    const malformedLeague = createFetchLeagueDataSource({
      fetchImpl: vi.fn().mockResolvedValue(jsonResponse({ teams: null })),
    });
    await expect(malformedLeague.loadLeague()).rejects.toThrow(/league snapshot/i);

    const malformedProvider = createFetchLeagueDataSource({
      fetchImpl: vi.fn().mockResolvedValue(jsonResponse({ providerId: 'moneypuck', teams: null })),
    });
    await expect(malformedProvider.loadProvider(META)).rejects.toThrow(/provider snapshot/i);

    const malformedTeam = createFetchLeagueDataSource({
      fetchImpl: vi.fn().mockResolvedValue(jsonResponse({ schemaVersion: 1, team: null, games: [] })),
    });
    await expect(malformedTeam.loadTeam?.('ANA')).rejects.toThrow(/team snapshot/i);

    const malformedPlayer = createFetchLeagueDataSource({
      fetchImpl: vi.fn().mockResolvedValue(jsonResponse({ schemaVersion: 1, player: null })),
    });
    await expect(malformedPlayer.loadPlayer?.(8478402)).rejects.toThrow(/player snapshot/i);
  });
});
