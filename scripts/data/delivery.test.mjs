// @vitest-environment node
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildDeliveryFiles } from './delivery.mjs';
import { syncLeagueData } from './pipeline.mjs';
import { createFixtureFetch, createFixtureProviderSnapshot, createNhlFixture } from './test-fixtures.mjs';

const NOW = new Date('2026-12-22T18:00:00Z');
const silentLogger = { info() {}, warn() {}, error() {} };
const tempDirs = [];

async function makeTempDir() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'datadeke-delivery-'));
  tempDirs.push(dir);
  return dir;
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function writeSnapshot(workDir) {
  const cacheDir = path.join(workDir, 'cache');
  const outputDir = path.join(workDir, 'public/data');
  const fixture = createNhlFixture();
  const fixtureFetch = createFixtureFetch(fixture);
  const providerSnapshot = createFixtureProviderSnapshot(fixture);
  providerSnapshot.skaters[0].gameLog = [
    { gameId: 2026020001, points: 2 },
  ];

  const { snapshot, delivery } = await syncLeagueData({
    season: '20262027',
    providers: ['moneypuck'],
    refreshMode: 'auto',
    cacheDir,
    outputDir,
    fetchImpl: fixtureFetch.fetchImpl,
    providerAdapters: {
      moneypuck: async () => providerSnapshot,
    },
    logger: silentLogger,
    now: () => NOW,
    discoverAdapters: false,
  });

  return { outputDir, snapshot, delivery };
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('Published snapshot delivery', () => {
  it('writes snapshot-scoped slices, a current pointer, and a checksummed manifest', async () => {
    const workDir = await makeTempDir();
    const { outputDir, delivery } = await writeSnapshot(workDir);

    expect(delivery.snapshotId).toBe('20261222T180000Z');
    expect(delivery.outputDir).toBe(outputDir);

    const current = await readJson(path.join(outputDir, 'current.json'));
    expect(current).toEqual({
      schemaVersion: 1,
      snapshotId: '20261222T180000Z',
      season: '20262027',
      generatedAt: NOW.toISOString(),
    });

    const snapshotDir = path.join(outputDir, 'snapshots', '20261222T180000Z');
    const manifest = await readJson(path.join(snapshotDir, 'manifest.json'));
    expect(manifest).toMatchObject({
      schemaVersion: 1,
      snapshotId: '20261222T180000Z',
      season: '20262027',
      generatedAt: NOW.toISOString(),
      snapshotDate: '2026-12-21',
    });
    expect(manifest.slices).toBeTruthy();
    expect(Object.keys(manifest.slices).length).toBeGreaterThan(30);

    for (const [relativePath, entry] of Object.entries(manifest.slices)) {
      const filePath = path.join(snapshotDir, relativePath);
      const bytes = await readFile(filePath);
      expect(entry.bytes, relativePath).toBe(bytes.length);
      expect(entry.bytes, relativePath).toBe((await stat(filePath)).size);
      expect(entry.sha256, relativePath).toBe(
        createHash('sha256').update(bytes).digest('hex'),
      );
    }

    const league = await readJson(path.join(snapshotDir, 'league.json'));
    expect(league.teams).toHaveLength(32);
    expect(league.teams[0].href).toBe('teams/ANA.json');
    const moneypuck = league.providers.find((provider) => provider.providerId === 'moneypuck');
    expect(moneypuck.href).toBe('providers/moneypuck/meta.json');

    const team = await readJson(path.join(snapshotDir, 'teams', 'ANA.json'));
    expect(team.providers).toBeUndefined();
    expect(team.games).toHaveLength(82);

    const providerMeta = await readJson(
      path.join(snapshotDir, 'providers', 'moneypuck', 'meta.json'),
    );
    expect(providerMeta).toMatchObject({
      providerId: 'moneypuck',
      status: 'available',
      modelVersion: 'test-model-1.0',
      capabilities: { team: true, shotLevel: true },
    });

    const providerTeams = await readJson(
      path.join(snapshotDir, 'providers', 'moneypuck', 'teams.json'),
    );
    expect(providerTeams.teams).toHaveLength(32);
    expect(providerTeams.teams[0]).toMatchObject({ teamAbbrev: 'ANA', xgFor: 50 });

    const providerTeam = await readJson(
      path.join(snapshotDir, 'providers', 'moneypuck', 'teams', 'ANA.json'),
    );
    expect(providerTeam.team).toMatchObject({ teamAbbrev: 'ANA', xgFor: 50 });
    expect(providerTeam.games.length).toBeGreaterThan(0);
    expect(providerTeam.skaters).toHaveLength(1);

    const skaters = await readJson(
      path.join(snapshotDir, 'providers', 'moneypuck', 'skaters.json'),
    );
    expect(skaters.skaters).toHaveLength(1);
    expect(skaters.skaters[0].gameLog).toBeUndefined();

    const shotsFor = await readJson(
      path.join(snapshotDir, 'providers', 'moneypuck', 'teams', 'ANA', 'shots-for.json'),
    );
    expect(shotsFor.shots).toHaveLength(1);
    expect(shotsFor.shots[0]).toMatchObject({ teamAbbrev: 'ANA', xg: 0.14 });

    const shotsAgainst = await readJson(
      path.join(snapshotDir, 'providers', 'moneypuck', 'teams', 'ANA', 'shots-against.json'),
    );
    expect(shotsAgainst.shots).toEqual([]);

    const playerIndex = await readJson(path.join(snapshotDir, 'players', 'index.json'));
    expect(playerIndex.players).toHaveLength(128);
    const playerStats = await readJson(path.join(snapshotDir, 'players', 'stats.json'));
    expect(playerStats.players).toHaveLength(128);
  });

  it('rejects a snapshot whose generatedAt cannot become a snapshot id', async () => {
    const workDir = await makeTempDir();
    const { snapshot } = await writeSnapshot(workDir);
    expect(() =>
      buildDeliveryFiles({ ...snapshot, generatedAt: 'not-a-timestamp' }),
    ).toThrow(/generatedAt/i);
  });
});
