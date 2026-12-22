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
  attribution: { text: 'MoneyPuck (moneypuck.com)', url: 'https://moneypuck.com/' },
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
  });
});
