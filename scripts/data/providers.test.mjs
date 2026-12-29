// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  PROVIDER_DEFINITIONS,
  loadProviderSnapshots,
  normalizeProviderSnapshot,
} from './providers.mjs';

const NOW = new Date('2026-12-22T17:00:00Z');
const silentLogger = { info() {}, warn() {}, error() {} };

describe('PROVIDER_DEFINITIONS', () => {
  it('has attribution for all four allowed providers', () => {
    expect(Object.keys(PROVIDER_DEFINITIONS).sort()).toEqual([
      'moneypuck',
      'naturalstattrick',
      'onice',
      'pucknightly',
    ]);
    expect(PROVIDER_DEFINITIONS.onice.attribution.text).toBe('Data: onice.dev');
    expect(PROVIDER_DEFINITIONS.pucknightly.attribution.text).toBe(
      'Source: Puck Nightly (pucknightly.com)',
    );
  });
});

describe('normalizeProviderSnapshot', () => {
  it('stamps provider metadata onto every record without blending', () => {
    const snapshot = normalizeProviderSnapshot(
      {
        modelVersion: '2026.12',
        syncedAt: '2026-12-22T12:00:00Z',
        capabilities: { team: true, gameLog: true, skater: true, goalie: false },
        tableContext: {
          tableType: 'aggregate-tables',
          strengthState: 'all',
          scoreState: 'all',
          venue: 'both',
          settings: { sit: 'all', rate: 'n' },
        },
        teams: [{ teamAbbrev: 'EDM', xgFor: 101.2, xgAgainst: 88.4 }],
        games: [{ gameId: 2026010003, xgHome: 3.1, xgAway: 2.2 }],
        skaters: [{ playerId: 8478402, teamAbbrev: 'EDM', xg: 18.5 }],
      },
      { providerId: 'moneypuck', season: '20262027', now: () => NOW },
    );

    expect(snapshot).toMatchObject({
      schemaVersion: 1,
      season: '20262027',
      providerId: 'moneypuck',
      modelVersion: '2026.12',
      syncedAt: '2026-12-22T12:00:00.000Z',
      capabilities: {
        shotLevel: false,
        team: true,
        skater: true,
        goalie: false,
        gameLog: true,
        situation: false,
        periodSplits: false,
      },
      tableContext: {
        tableType: 'aggregate-tables',
        strengthState: 'all',
        scoreState: 'all',
        venue: 'both',
        settings: { sit: 'all', rate: 'n' },
      },
    });
    for (const record of [...snapshot.teams, ...snapshot.games, ...snapshot.skaters]) {
      expect(record.providerId).toBe('moneypuck');
      expect(record.modelVersion).toBe('2026.12');
      expect(record.syncedAt).toBe('2026-12-22T12:00:00.000Z');
      expect(record.attribution).toEqual(PROVIDER_DEFINITIONS.moneypuck.attribution);
    }
  });

  it('rejects missing model versions and mismatched provider metadata', () => {
    expect(() =>
      normalizeProviderSnapshot({}, { providerId: 'onice', season: '20262027', now: () => NOW }),
    ).toThrow(/modelVersion/);

    expect(() =>
      normalizeProviderSnapshot(
        {
          providerId: 'pucknightly',
          modelVersion: '1.0',
          capabilities: {},
          teams: [{ teamAbbrev: 'EDM', providerId: 'moneypuck' }],
        },
        { providerId: 'pucknightly', season: '20262027', now: () => NOW },
      ),
    ).toThrow(/providerId/);

    expect(() =>
      normalizeProviderSnapshot(
        {
          modelVersion: '1.0',
          capabilities: { team: true },
          tableContext: { settings: { sit: 'all' } },
        },
        { providerId: 'naturalstattrick', season: '20262027', now: () => NOW },
      ),
    ).toThrow(/tableContext.*tableType/i);
  });
});

describe('loadProviderSnapshots', () => {
  it('reports unavailable metadata when no adapter module exists', async () => {
    const result = await loadProviderSnapshots({
      providerIds: ['moneypuck', 'onice'],
      season: '20262027',
      cacheDir: '/tmp',
      refreshMode: 'auto',
      logger: silentLogger,
      providerAdapters: {},
      now: () => NOW,
      discoverAdapters: false,
    });

    expect(result.snapshots).toEqual({});
    expect(result.metas).toHaveLength(2);
    for (const meta of result.metas) {
      expect(meta.status).toBe('unavailable');
      expect(meta.reason).toMatch(/adapter/i);
      expect(meta.href).toBeNull();
    }
  });

  it('loads available adapter output and marks explicit unavailable results', async () => {
    const result = await loadProviderSnapshots({
      providerIds: ['moneypuck', 'pucknightly'],
      season: '20262027',
      cacheDir: '/tmp',
      refreshMode: 'offline',
      logger: silentLogger,
      now: () => NOW,
      discoverAdapters: false,
      providerAdapters: {
        moneypuck: {
          async fetchSnapshot() {
            return {
              modelVersion: 'v1',
              capabilities: { team: true },
              teams: [{ teamAbbrev: 'EDM', xgFor: 10 }],
            };
          },
        },
        pucknightly: async () => ({ status: 'unavailable', reason: 'DD_PUCK_NIGHTLY_URL not set' }),
      },
    });

    expect(result.metas.find((meta) => meta.providerId === 'moneypuck')).toMatchObject({
      status: 'available',
      modelVersion: 'v1',
      syncedAt: NOW.toISOString(),
      href: 'providers/moneypuck/meta.json',
    });
    expect(result.snapshots.moneypuck.teams[0]).toMatchObject({
      providerId: 'moneypuck',
      xgFor: 10,
    });
    expect(result.metas.find((meta) => meta.providerId === 'pucknightly')).toMatchObject({
      status: 'unavailable',
      reason: 'DD_PUCK_NIGHTLY_URL not set',
      href: null,
    });
  });

  it('propagates adapter failures with provider context', async () => {
    await expect(
      loadProviderSnapshots({
        providerIds: ['onice'],
        season: '20262027',
        cacheDir: '/tmp',
        refreshMode: 'auto',
        logger: silentLogger,
        now: () => NOW,
        discoverAdapters: false,
        providerAdapters: {
          onice: async () => {
            throw new Error('bad key');
          },
        },
      }),
    ).rejects.toThrow(/onice.*bad key/);
  });

  it('invokes adapters through the typed XgProvider sync contract with configured limits', async () => {
    let receivedConfig = null;
    const result = await loadProviderSnapshots({
      providerIds: ['onice'],
      season: '20262027',
      cacheDir: '/tmp',
      refreshMode: 'offline',
      credentialPaths: { onice: '/keys/onice.key' },
      concurrency: 3,
      rateLimitPerMinute: 45,
      logger: silentLogger,
      now: () => NOW,
      discoverAdapters: false,
      providerAdapters: {
        onice: {
          async sync(config) {
            receivedConfig = config;
            return {
              modelVersion: 'sync-v1',
              capabilities: { team: true },
              teams: [{ teamAbbrev: 'EDM', xgFor: 12 }],
            };
          },
        },
      },
    });

    expect(receivedConfig).toMatchObject({
      providerId: 'onice',
      season: '20262027',
      credentialPath: '/keys/onice.key',
      concurrency: 3,
      rateLimitPerMinute: 45,
    });
    expect(result.snapshots.onice).toMatchObject({
      modelVersion: 'sync-v1',
      capabilities: { team: true, shotLevel: false },
    });
  });
});
