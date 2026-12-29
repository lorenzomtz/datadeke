import { describe, expect, it, vi } from 'vitest';
import { createFetchLeagueDataSource } from './leagueData';

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

const SNAPSHOT_ID = '20261222T120000Z';

const CURRENT = {
  schemaVersion: 1,
  snapshotId: SNAPSHOT_ID,
  season: '20262027',
  generatedAt: '2026-12-22T12:00:00.000Z',
};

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

const TEAM_BODY = {
  schemaVersion: 1,
  season: '20262027',
  generatedAt: '2026-12-22T12:00:00.000Z',
  snapshotDate: '2026-12-21',
  team: { id: 24, abbrev: 'ANA', name: 'Anaheim Ducks' },
  standings: null,
  roster: [],
  games: [],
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

const PROVIDER_HEADER = {
  schemaVersion: 1,
  season: '20262027',
  providerId: 'moneypuck',
  modelVersion: 'test-model-1.0',
  syncedAt: '2026-12-22T12:00:00.000Z',
  capabilities: {
    shotLevel: true,
    team: true,
    skater: true,
    goalie: true,
    gameLog: true,
    situation: true,
    periodPieces: true,
    periodSplits: true,
  },
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};

describe('league data source', () => {
  it('resolves the current pointer once and loads snapshot-scoped slices', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(CURRENT))
      .mockResolvedValueOnce(jsonResponse(LEAGUE_BODY));
    const source = createFetchLeagueDataSource({ fetchImpl });

    await expect(source.loadLeague()).resolves.toEqual(LEAGUE_BODY);
    await expect(source.loadLeague()).resolves.toEqual(LEAGUE_BODY);

    expect(fetchImpl.mock.calls.map((call) => call[0])).toEqual([
      '/data/current.json',
      `/data/snapshots/${SNAPSHOT_ID}/league.json`,
    ]);
  });

  it('loads normalized team and player snapshots by id', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(CURRENT))
      .mockResolvedValueOnce(jsonResponse(TEAM_BODY))
      .mockResolvedValueOnce(jsonResponse(PLAYER_BODY));
    const source = createFetchLeagueDataSource({ fetchImpl });

    await expect(source.loadTeam?.('ana')).resolves.toEqual(TEAM_BODY);
    await expect(source.loadPlayer?.(8478402)).resolves.toEqual(PLAYER_BODY);
    expect(fetchImpl.mock.calls.map((call) => call[0])).toEqual([
      '/data/current.json',
      `/data/snapshots/${SNAPSHOT_ID}/teams/ANA.json`,
      `/data/snapshots/${SNAPSHOT_ID}/players/8478402.json`,
    ]);
  });

  it('loads bounded provider slices without requesting a full provider snapshot', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(CURRENT))
      .mockResolvedValueOnce(
        jsonResponse({ ...PROVIDER_HEADER, teams: [] }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ ...PROVIDER_HEADER, skaters: [] }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ ...PROVIDER_HEADER, goalies: [] }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          ...PROVIDER_HEADER,
          team: null,
          games: [],
          skaters: [],
          goalies: [],
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ ...PROVIDER_HEADER, shots: [] }));
    const source = createFetchLeagueDataSource({ fetchImpl });

    await source.loadProviderTeams?.('moneypuck');
    await source.loadProviderSkaters?.('moneypuck');
    await source.loadProviderGoalies?.('moneypuck');
    await source.loadProviderTeam?.('moneypuck', 'ana');
    await source.loadProviderTeamShots?.('moneypuck', 'ana', 'for');

    expect(fetchImpl.mock.calls.map((call) => call[0])).toEqual([
      '/data/current.json',
      `/data/snapshots/${SNAPSHOT_ID}/providers/moneypuck/teams.json`,
      `/data/snapshots/${SNAPSHOT_ID}/providers/moneypuck/skaters.json`,
      `/data/snapshots/${SNAPSHOT_ID}/providers/moneypuck/goalies.json`,
      `/data/snapshots/${SNAPSHOT_ID}/providers/moneypuck/teams/ANA.json`,
      `/data/snapshots/${SNAPSHOT_ID}/providers/moneypuck/teams/ANA/shots-for.json`,
    ]);
    expect('loadProvider' in source).toBe(false);
  });

  it('uses a configured base URL and normalizes slashes', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(CURRENT))
      .mockResolvedValueOnce(jsonResponse(LEAGUE_BODY));
    const source = createFetchLeagueDataSource({ fetchImpl, baseUrl: '/snapshot/' });

    await source.loadLeague();
    expect(fetchImpl.mock.calls.map((call) => call[0])).toEqual([
      '/snapshot/current.json',
      `/snapshot/snapshots/${SNAPSHOT_ID}/league.json`,
    ]);
  });

  it('re-resolves the current pointer after a missing snapshot slice so retry recovers', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(CURRENT))
      .mockResolvedValueOnce(jsonResponse({}, 404))
      .mockResolvedValueOnce(jsonResponse({ ...CURRENT, snapshotId: '20261224T000000Z' }))
      .mockResolvedValueOnce(jsonResponse(LEAGUE_BODY));
    const source = createFetchLeagueDataSource({ fetchImpl });

    await expect(source.loadLeague()).rejects.toThrow(/404/);
    await expect(source.loadLeague()).resolves.toEqual(LEAGUE_BODY);
    expect(fetchImpl.mock.calls.map((call) => call[0])).toEqual([
      '/data/current.json',
      `/data/snapshots/${SNAPSHOT_ID}/league.json`,
      '/data/current.json',
      '/data/snapshots/20261224T000000Z/league.json',
    ]);
  });

  it('rejects unsupported schema versions and malformed or failed responses', async () => {
    const unsupportedPointer = createFetchLeagueDataSource({
      fetchImpl: vi.fn().mockResolvedValue(jsonResponse({ ...CURRENT, schemaVersion: 2 })),
    });
    await expect(unsupportedPointer.loadLeague()).rejects.toThrow(/unsupported schemaVersion 2/i);

    const httpError = createFetchLeagueDataSource({
      fetchImpl: vi.fn().mockResolvedValue(jsonResponse({}, 503)),
    });
    await expect(httpError.loadLeague()).rejects.toThrow(/503/);

    const malformedLeague = createFetchLeagueDataSource({
      fetchImpl: vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(CURRENT))
        .mockResolvedValueOnce(jsonResponse({ teams: null })),
    });
    await expect(malformedLeague.loadLeague()).rejects.toThrow(/league snapshot/i);

    const malformedTeam = createFetchLeagueDataSource({
      fetchImpl: vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(CURRENT))
        .mockResolvedValueOnce(jsonResponse({ schemaVersion: 1, team: null, games: [] })),
    });
    await expect(malformedTeam.loadTeam?.('ANA')).rejects.toThrow(/team snapshot/i);

    const malformedPlayer = createFetchLeagueDataSource({
      fetchImpl: vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(CURRENT))
        .mockResolvedValueOnce(jsonResponse({ schemaVersion: 1, player: null })),
    });
    await expect(malformedPlayer.loadPlayer?.(8478402)).rejects.toThrow(/player snapshot/i);
  });
});
