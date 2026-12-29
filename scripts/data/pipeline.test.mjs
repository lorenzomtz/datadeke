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
    expect(delivery.filesWritten).toBe(265);
    expect(await readdir(cacheDir)).toHaveLength(97);
    expect(fixtureFetch.requests).toHaveLength(97);

    const current = await readJson(path.join(outputDir, 'current.json'));
    expect(current).toMatchObject({
      schemaVersion: 1,
      snapshotId: '20261222T180000Z',
      season: '20262027',
    });
    const snapshotDir = path.join(outputDir, 'snapshots', current.snapshotId);
    const leagueRaw = await readFile(path.join(snapshotDir, 'league.json'), 'utf8');
    expect(leagueRaw.startsWith('{"schemaVersion":1,')).toBe(true);
    expect(leagueRaw.endsWith('\n')).toBe(true);
    const manifest = await readJson(path.join(snapshotDir, 'manifest.json'));
    expect(manifest).toMatchObject({
      schemaVersion: 1,
      snapshotId: '20261222T180000Z',
      season: '20262027',
      defaultModel: 'onice',
      snapshotDate: '2026-12-21',
      counts: snapshot.counts,
      files: {
        current: 'current.json',
        manifest: 'manifest.json',
        league: 'league.json',
        teams: 'teams/{abbrev}.json',
        playerIndex: 'players/index.json',
        playerStats: 'players/stats.json',
        player: 'players/{playerId}.json',
        providerMeta: 'providers/{providerId}/meta.json',
        providerTeams: 'providers/{providerId}/teams.json',
        providerSkaters: 'providers/{providerId}/skaters.json',
        providerGoalies: 'providers/{providerId}/goalies.json',
        providerTeam: 'providers/{providerId}/teams/{abbrev}.json',
        providerTeamShotsFor: 'providers/{providerId}/teams/{abbrev}/shots-for.json',
        providerTeamShotsAgainst: 'providers/{providerId}/teams/{abbrev}/shots-against.json',
      },
    });
    expect(Object.keys(manifest.slices).length).toBeGreaterThan(200);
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
      href: 'providers/moneypuck/meta.json',
    });
    expect(manifest.providers.find((provider) => provider.providerId === 'onice')).toMatchObject({
      status: 'unavailable',
      configStatus: 'configured',
      reason: 'DD_ONICE_API_KEY not configured',
      href: null,
    });

    const league = await readJson(path.join(snapshotDir, 'league.json'));
    expect(league.defaultModel).toBe('onice');
    expect(league.teams).toHaveLength(32);
    expect(league.standings).toHaveLength(32);
    expect(Object.keys(TEAM_COLORS)).toHaveLength(32);
    for (const team of league.teams) {
      expect(team.href).toBe(`teams/${team.abbrev}.json`);
      expect(await exists(path.join(snapshotDir, team.href))).toBe(true);
    }

    const team = await readJson(path.join(snapshotDir, 'teams', 'ANA.json'));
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
    expect(team.providers).toBeUndefined();
    const providerTeam = await readJson(
      path.join(snapshotDir, 'providers', 'moneypuck', 'teams', 'ANA.json'),
    );
    expect(providerTeam).toMatchObject({
      modelVersion: 'test-model-1.0',
      syncedAt: '2026-12-22T12:00:00.000Z',
      team: { teamAbbrev: 'ANA', xgFor: 50 },
    });
    expect(await exists(path.join(snapshotDir, 'providers', 'onice'))).toBe(false);

    const playerIndex = await readJson(path.join(snapshotDir, 'players', 'index.json'));
    expect(playerIndex.count).toBe(128);
    expect(playerIndex.players).toHaveLength(128);
    expect(playerIndex.players.every((player) => player.href === `players/${player.playerId}.json`)).toBe(
      true,
    );

    const fallbackHeadshotPlayer = playerIndex.players.find((player) => player.headshotUrl === null);
    expect(fallbackHeadshotPlayer).toBeTruthy();
    const playerPayload = await readJson(
      path.join(snapshotDir, 'players', `${fallbackHeadshotPlayer.playerId}.json`),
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
      path.join(snapshotDir, 'players', `${firstSkater.id}.json`),
    );
    expect(skaterPayload.providers.moneypuck).toMatchObject({
      modelVersion: 'test-model-1.0',
      skater: { playerId: firstSkater.id, xg: 8.2 },
      shots: [{ playerId: firstSkater.id, xg: 0.14 }],
    });

    const goalie = fixture.teams[0].roster.goalies[0];
    const goaliePayload = await readJson(
      path.join(snapshotDir, 'players', `${goalie.id}.json`),
    );
    expect(goaliePayload.player.positionGroup).toBe('goalie');
    expect(goaliePayload.player.seasonStats).toMatchObject({
      playerId: goalie.id,
      wins: 9,
      savePercentage: 0.921,
    });
    expect(goaliePayload.providers.moneypuck.goalie.goalsSavedAboveExpected).toBe(2.1);

    const providerMeta = await readJson(
      path.join(snapshotDir, 'providers', 'moneypuck', 'meta.json'),
    );
    expect(providerMeta).toMatchObject({
      schemaVersion: 1,
      season: '20262027',
      providerId: 'moneypuck',
      status: 'available',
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
    const providerTeams = await readJson(
      path.join(snapshotDir, 'providers', 'moneypuck', 'teams.json'),
    );
    const providerSkaters = await readJson(
      path.join(snapshotDir, 'providers', 'moneypuck', 'skaters.json'),
    );
    const providerGoalies = await readJson(
      path.join(snapshotDir, 'providers', 'moneypuck', 'goalies.json'),
    );
    const providerShots = await readJson(
      path.join(snapshotDir, 'providers', 'moneypuck', 'teams', 'ANA', 'shots-for.json'),
    );
    for (const record of [
      ...providerTeams.teams,
      ...providerTeam.games,
      ...providerSkaters.skaters,
      ...providerGoalies.goalies,
      ...providerShots.shots,
    ]) {
      expect(record).toMatchObject({
        providerId: 'moneypuck',
        modelVersion: 'test-model-1.0',
        syncedAt: '2026-12-22T12:00:00.000Z',
        attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
      });
    }

    for (const relativePath of [
      'manifest.json',
      'league.json',
      'teams/ANA.json',
      'players/index.json',
      'providers/moneypuck/meta.json',
      'providers/moneypuck/skaters.json',
      'providers/moneypuck/teams/ANA/shots-for.json',
    ]) {
      const raw = await readFile(path.join(snapshotDir, relativePath), 'utf8');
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
    const current = await readJson(path.join(outputDir, 'current.json'));
    const snapshotDir = path.join(outputDir, 'snapshots', current.snapshotId);
    const league = await readJson(path.join(snapshotDir, 'league.json'));
    expect(league.standings[0].points).toBe(999);
    const provider = await readJson(
      path.join(snapshotDir, 'providers', 'moneypuck', 'meta.json'),
    );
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
