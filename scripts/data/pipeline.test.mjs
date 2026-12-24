// @vitest-environment node
import { access, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { syncLeagueData } from './pipeline.mjs';
import { TEAM_COLORS } from './team-colors.mjs';
import {
  createFixtureFetch,
  createFixtureProviderSnapshot,
  createNhlFixture,
} from './test-fixtures.mjs';

const NOW = new Date('2026-12-22T18:00:00Z');
const silentLogger = { info() {}, warn() {}, error() {} };
const tempDirs = [];

async function makeTempDir() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'datadeke-pipeline-'));
  tempDirs.push(dir);
  return dir;
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('syncLeagueData', () => {
  it('produces a validated all-32-team split snapshot with separated provider records', async () => {
    const workDir = await makeTempDir();
    const cacheDir = path.join(workDir, 'cache');
    const outputDir = path.join(workDir, 'public/data');
    const fixture = createNhlFixture();
    const fixtureFetch = createFixtureFetch(fixture);

    const { snapshot, delivery } = await syncLeagueData({
      season: '20262027',
      providers: ['moneypuck', 'onice'],
      defaultModel: 'onice',
      configuredProviderIds: ['onice'],
      refreshMode: 'auto',
      cacheDir,
      outputDir,
      fetchImpl: fixtureFetch.fetchImpl,
      providerAdapters: {
        moneypuck: async () => createFixtureProviderSnapshot(fixture),
        onice: async () => ({
          status: 'unavailable',
          reason: 'DD_ONICE_API_KEY not configured',
        }),
      },
      env: { ONICE_API_KEY: 'super-secret-value' },
      logger: silentLogger,
      now: () => NOW,
      discoverAdapters: false,
    });

    expect(snapshot.counts).toEqual({
      teams: 32,
      standings: 32,
      games: 1312,
      players: 128,
      skaters: 96,
      goalies: 32,
      providersConfigured: 2,
      providerSnapshots: 1,
    });
    expect(delivery.filesWritten).toBe(1 + 1 + 32 + 1 + 128 + 1);
    expect(await readdir(cacheDir)).toHaveLength(97);
    expect(fixtureFetch.requests).toHaveLength(97);

    const leagueRaw = await readFile(path.join(outputDir, 'league.json'), 'utf8');
    expect(leagueRaw.startsWith('{\n  "schemaVersion": 1,')).toBe(true);
    expect(leagueRaw.endsWith('\n')).toBe(true);
    const manifest = await readJson(path.join(outputDir, 'manifest.json'));
    expect(manifest).toMatchObject({
      schemaVersion: 1,
      season: '20262027',
      defaultModel: 'onice',
      snapshotDate: '2026-12-21',
      counts: snapshot.counts,
      files: {
        manifest: 'manifest.json',
        league: 'league.json',
        teams: 'teams/{abbrev}.json',
        playerIndex: 'players/index.json',
        player: 'players/{playerId}.json',
        providers: 'providers/{providerId}.json',
      },
    });
    expect(manifest.sources.nhl.endpoints).toEqual([
      'https://api-web.nhle.com/v1/standings/now',
      'https://api-web.nhle.com/v1/roster/{teamAbbrev}/{season}',
      'https://api-web.nhle.com/v1/club-schedule-season/{teamAbbrev}/{season}',
      'https://api-web.nhle.com/v1/club-stats/{teamAbbrev}/{season}/2',
    ]);
    expect(manifest.providers.find((provider) => provider.providerId === 'moneypuck')).toMatchObject({
      status: 'available',
      configStatus: 'enabled',
      modelVersion: 'test-model-1.0',
      href: 'providers/moneypuck.json',
    });
    expect(manifest.providers.find((provider) => provider.providerId === 'onice')).toMatchObject({
      status: 'unavailable',
      configStatus: 'configured',
      reason: 'DD_ONICE_API_KEY not configured',
      href: null,
    });

    const league = await readJson(path.join(outputDir, 'league.json'));
    expect(league.defaultModel).toBe('onice');
    expect(league.teams).toHaveLength(32);
    expect(league.standings).toHaveLength(32);
    expect(Object.keys(TEAM_COLORS)).toHaveLength(32);
    for (const team of league.teams) {
      expect(team.href).toBe(`teams/${team.abbrev}.json`);
      expect(await exists(path.join(outputDir, team.href))).toBe(true);
    }

    const team = await readJson(path.join(outputDir, 'teams', 'ANA.json'));
    expect(team.team).toMatchObject({
      abbrev: 'ANA',
      name: 'ANA Test Club',
      conference: { abbrev: 'E', name: 'Eastern' },
      division: { abbrev: 'A', name: 'Atlantic' },
      colors: TEAM_COLORS.ANA,
      logos: {
        light: 'https://assets.example.test/logos/ANA_light.svg',
        dark: 'https://assets.example.test/logos/ANA_dark.svg',
      },
    });
    expect(team.standings.teamAbbrev).toBe('ANA');
    expect(team.roster).toHaveLength(4);
    expect(team.games).toHaveLength(82);
    expect(team.games[0].perspective).toMatchObject({
      isHome: true,
      opponentAbbrev: 'BOS',
      teamScore: 3,
      opponentScore: 2,
      result: 'W',
    });
    expect(team.providers.moneypuck).toMatchObject({
      modelVersion: 'test-model-1.0',
      syncedAt: '2026-12-22T12:00:00.000Z',
      team: { teamAbbrev: 'ANA', xgFor: 50 },
    });
    expect(team.providers.onice).toBeUndefined();

    const playerIndex = await readJson(path.join(outputDir, 'players', 'index.json'));
    expect(playerIndex.count).toBe(128);
    expect(playerIndex.players).toHaveLength(128);
    expect(playerIndex.players.every((player) => player.href === `players/${player.playerId}.json`)).toBe(
      true,
    );

    const fallbackHeadshotPlayer = playerIndex.players.find((player) => player.headshotUrl === null);
    expect(fallbackHeadshotPlayer).toBeTruthy();
    const playerPayload = await readJson(
      path.join(outputDir, 'players', `${fallbackHeadshotPlayer.playerId}.json`),
    );
    expect(playerPayload.player.initials).toMatch(/^[A-Z]{2}$/);
    expect(playerPayload.player.headshotUrl).toBeNull();
    expect(playerPayload.player.seasonStats).toMatchObject({
      playerId: fallbackHeadshotPlayer.playerId,
      gamesPlayed: 20,
      goals: 5,
    });
    expect(playerPayload.team.abbrev).toBe(fallbackHeadshotPlayer.teamAbbrev);

    const firstSkater = fixture.teams[0].roster.forwards[0];
    const skaterPayload = await readJson(
      path.join(outputDir, 'players', `${firstSkater.id}.json`),
    );
    expect(skaterPayload.providers.moneypuck).toMatchObject({
      modelVersion: 'test-model-1.0',
      skater: { playerId: firstSkater.id, xg: 8.2 },
      shots: [{ playerId: firstSkater.id, xg: 0.14 }],
    });

    const goalie = fixture.teams[0].roster.goalies[0];
    const goaliePayload = await readJson(
      path.join(outputDir, 'players', `${goalie.id}.json`),
    );
    expect(goaliePayload.player.positionGroup).toBe('goalie');
    expect(goaliePayload.player.seasonStats).toMatchObject({
      playerId: goalie.id,
      wins: 9,
      savePercentage: 0.921,
    });
    expect(goaliePayload.providers.moneypuck.goalie.goalsSavedAboveExpected).toBe(2.1);

    const providerSnapshot = await readJson(
      path.join(outputDir, 'providers', 'moneypuck.json'),
    );
    expect(providerSnapshot).toMatchObject({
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
        periodSplits: true,
      },
      attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
    });
    for (const record of [
      ...providerSnapshot.teams,
      ...providerSnapshot.games,
      ...providerSnapshot.skaters,
      ...providerSnapshot.goalies,
      ...providerSnapshot.shots,
    ]) {
      expect(record).toMatchObject({
        providerId: 'moneypuck',
        modelVersion: 'test-model-1.0',
        syncedAt: '2026-12-22T12:00:00.000Z',
        attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
      });
    }
    expect(await exists(path.join(outputDir, 'providers', 'onice.json'))).toBe(false);

    for (const relativePath of [
      'manifest.json',
      'league.json',
      'teams/ANA.json',
      'players/index.json',
      'providers/moneypuck.json',
    ]) {
      const raw = await readFile(path.join(outputDir, relativePath), 'utf8');
      expect(raw).not.toContain('super-secret-value');
    }
  });

  it('reuses cache offline, conditional requests stay safe, and force mode updates changed data', async () => {
    const workDir = await makeTempDir();
    const cacheDir = path.join(workDir, 'cache');
    const outputDir = path.join(workDir, 'public/data');
    const fixture = createNhlFixture();
    const providerOptions = {
      season: '20262027',
      providers: ['moneypuck'],
      cacheDir,
      outputDir,
      providerAdapters: {
        moneypuck: async () => createFixtureProviderSnapshot(fixture),
      },
      logger: silentLogger,
      now: () => NOW,
      discoverAdapters: false,
    };

    const firstFetch = createFixtureFetch(fixture);
    await syncLeagueData({
      ...providerOptions,
      refreshMode: 'auto',
      fetchImpl: firstFetch.fetchImpl,
    });
    expect(firstFetch.requests).toHaveLength(97);

    const secondFetch = createFixtureFetch(fixture);
    await syncLeagueData({
      ...providerOptions,
      refreshMode: 'auto',
      fetchImpl: secondFetch.fetchImpl,
    });
    expect(secondFetch.requests).toHaveLength(97);
    expect(secondFetch.requests.every((request) => request.headers['If-None-Match'])).toBe(true);

    const offlineResult = await syncLeagueData({
      ...providerOptions,
      refreshMode: 'offline',
      fetchImpl: async () => {
        throw new Error('offline mode should not call fetch');
      },
    });
    expect(offlineResult.snapshot.counts.teams).toBe(32);

    fixture.standings.standings[0].points = 999;
    const forcedFetch = createFixtureFetch(fixture);
    await syncLeagueData({
      ...providerOptions,
      refreshMode: 'force',
      fetchImpl: forcedFetch.fetchImpl,
      providerAdapters: {
        moneypuck: async () =>
          createFixtureProviderSnapshot(fixture, { modelVersion: 'test-model-2.0' }),
      },
    });
    expect(forcedFetch.requests.every((request) => !request.headers['If-None-Match'])).toBe(true);
    const league = await readJson(path.join(outputDir, 'league.json'));
    expect(league.standings[0].points).toBe(999);
    const provider = await readJson(path.join(outputDir, 'providers', 'moneypuck.json'));
    expect(provider.modelVersion).toBe('test-model-2.0');
  });

  it('fails with actionable validation errors and writes no partial output for an incomplete league', async () => {
    const workDir = await makeTempDir();
    const cacheDir = path.join(workDir, 'cache');
    const outputDir = path.join(workDir, 'public/data');
    const fixture = createNhlFixture({
      teamAbbreviations: Object.keys(TEAM_COLORS).sort().slice(0, 31),
    });
    const fixtureFetch = createFixtureFetch(fixture);

    await expect(
      syncLeagueData({
        season: '20262027',
        providers: [],
        refreshMode: 'auto',
        cacheDir,
        outputDir,
        fetchImpl: fixtureFetch.fetchImpl,
        logger: silentLogger,
        now: () => NOW,
        discoverAdapters: false,
      }),
    ).rejects.toMatchObject({ name: 'DataValidationError' });
    await expect(
      syncLeagueData({
        season: '20262027',
        providers: [],
        refreshMode: 'auto',
        cacheDir,
        outputDir,
        fetchImpl: fixtureFetch.fetchImpl,
        logger: silentLogger,
        now: () => NOW,
        discoverAdapters: false,
      }),
    ).rejects.toThrow(/expected 32 teams/);
    expect(await exists(outputDir)).toBe(false);
  });

  it('fails when duplicate game entries disagree in metadata', async () => {
    const workDir = await makeTempDir();
    const fixture = createNhlFixture();
    fixture.byAbbrev.get('BOS').schedule.games[0].venue.default = 'Conflicting Arena';
    const fixtureFetch = createFixtureFetch(fixture);

    await expect(
      syncLeagueData({
        season: '20262027',
        providers: [],
        refreshMode: 'auto',
        cacheDir: path.join(workDir, 'cache'),
        outputDir: path.join(workDir, 'public/data'),
        fetchImpl: fixtureFetch.fetchImpl,
        logger: silentLogger,
        now: () => NOW,
        discoverAdapters: false,
      }),
    ).rejects.toThrow(/Conflicting duplicate game/);
  });

  it('fails before delivery when a provider adapter throws', async () => {
    const workDir = await makeTempDir();
    const outputDir = path.join(workDir, 'public/data');
    const fixture = createNhlFixture();
    const fixtureFetch = createFixtureFetch(fixture);

    await expect(
      syncLeagueData({
        season: '20262027',
        providers: ['onice'],
        refreshMode: 'auto',
        cacheDir: path.join(workDir, 'cache'),
        outputDir,
        fetchImpl: fixtureFetch.fetchImpl,
        providerAdapters: {
          onice: async () => {
            throw new Error('missing API key');
          },
        },
        logger: silentLogger,
        now: () => NOW,
        discoverAdapters: false,
      }),
    ).rejects.toThrow(/onice.*missing API key/);
    expect(await exists(outputDir)).toBe(false);
  });
});
