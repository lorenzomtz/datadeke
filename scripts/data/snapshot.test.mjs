// @vitest-environment node
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { writeFixtureSnapshot } from './fixtureSnapshot.mjs';
import { deriveTeamGameLog } from '../../src/lib/derivedAnalytics';

const silentLogger = { info() {}, warn() {}, error() {} };
const MAX_SLICE_BYTES = 1_500_000;
let tempDir;
let outputDir;
let snapshotId;

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function exists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

beforeAll(async () => {
  tempDir = await mkdtemp(path.join(os.tmpdir(), 'datadeke-snapshot-test-'));
  outputDir = path.join(tempDir, 'public/data');
  const { delivery } = await writeFixtureSnapshot({
    outputDir,
    logger: silentLogger,
  });
  snapshotId = delivery.snapshotId;
}, 60000);

afterAll(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

describe('fixture Published snapshot', () => {
  it('writes a pointer, checksummed manifest, and bounded snapshot-scoped slices', async () => {
    const current = await readJson(path.join(outputDir, 'current.json'));
    expect(current).toMatchObject({
      schemaVersion: 1,
      snapshotId,
      season: '20262027',
    });
    expect(await exists(path.join(outputDir, 'league.json'))).toBe(false);

    const snapshotDir = path.join(outputDir, 'snapshots', snapshotId);
    const manifest = await readJson(path.join(snapshotDir, 'manifest.json'));
    expect(manifest.snapshotId).toBe(snapshotId);
    expect(manifest.schemaVersion).toBe(1);
    expect(Object.keys(manifest.slices).length).toBeGreaterThan(400);

    for (const [relativePath, entry] of Object.entries(manifest.slices)) {
      const body = await readFile(path.join(snapshotDir, relativePath));
      expect(body.length, relativePath).toBe(entry.bytes);
      expect(entry.bytes, relativePath).toBeLessThanOrEqual(MAX_SLICE_BYTES);
      expect(createHash('sha256').update(body).digest('hex'), relativePath).toBe(
        entry.sha256,
      );
    }
  });

  it('contains a complete 32-team league with all pages/providers and no leakage', async () => {
    const snapshotDir = path.join(outputDir, 'snapshots', snapshotId);
    const league = await readJson(path.join(snapshotDir, 'league.json'));
    expect(league.counts.teams).toBe(32);
    expect(league.teams).toHaveLength(32);
    expect(league.standings).toHaveLength(32);
    expect(new Set(league.teams.map((team) => team.abbrev)).size).toBe(32);
    expect(new Set(league.standings.map((row) => row.teamAbbrev)).size).toBe(32);

    for (const team of league.teams) {
      expect(await exists(path.join(snapshotDir, team.href)), team.href).toBe(true);
    }

    const availableProviders = league.providers.filter(
      (provider) => provider.status === 'available',
    );
    expect(availableProviders.map((provider) => provider.providerId).sort()).toEqual([
      'moneypuck',
      'onice',
      'pucknightly',
    ]);

    for (const provider of league.providers) {
      if (provider.status === 'available') {
        expect(provider.href).toBe(`providers/${provider.providerId}/meta.json`);
        expect(await exists(path.join(snapshotDir, provider.href))).toBe(true);
        for (const team of league.teams) {
          expect(
            await exists(
              path.join(
                snapshotDir,
                'providers',
                provider.providerId,
                'teams',
                `${team.abbrev}.json`,
              ),
            ),
          ).toBe(true);
          expect(
            await exists(
              path.join(
                snapshotDir,
                'providers',
                provider.providerId,
                'teams',
                team.abbrev,
                'shots-for.json',
              ),
            ),
          ).toBe(true);
        }
      } else {
        expect(provider.reason).toBeTruthy();
        expect(provider.href).toBeNull();
      }
    }
    expect(
      await exists(path.join(snapshotDir, 'providers', 'naturalstattrick')),
    ).toBe(false);

    const playerIndex = await readJson(path.join(snapshotDir, 'players', 'index.json'));
    expect(playerIndex.count).toBe(league.counts.players);
   expect(playerIndex.players).toHaveLength(league.counts.players);
    const playerStats = await readJson(path.join(snapshotDir, 'players', 'stats.json'));
    expect(playerStats.players).toHaveLength(league.counts.players);

    const skaters = await readJson(
      path.join(snapshotDir, 'providers', 'moneypuck', 'skaters.json'),
    );
    expect(skaters.skaters.length).toBeGreaterThan(0);
    expect(skaters.skaters[0]).toMatchObject({
      providerId: 'moneypuck',
      modelVersion: expect.any(String),
      syncedAt: expect.any(String),
      attribution: { text: 'xG data: MoneyPuck.com' },
    });
    expect(skaters.skaters[0].gameLog).toBeUndefined();

    const shots = await readJson(
      path.join(snapshotDir, 'providers', 'moneypuck', 'teams', 'ANA', 'shots-for.json'),
    );
    expect(shots.shots.length).toBeGreaterThan(0);
    expect(shots.shots[0]).toMatchObject({
      teamAbbrev: 'ANA',
      providerId: 'moneypuck',
      attribution: expect.any(Object),
    });
  });

  it('synthesizes provider and team game logs for every team', async () => {
    const snapshotDir = path.join(outputDir, 'snapshots', snapshotId);
    const league = await readJson(path.join(snapshotDir, 'league.json'));

    for (const provider of league.providers.filter((entry) => entry.status === 'available')) {
      const expectsGameLog = provider.capabilities?.gameLog === true;
      for (const team of league.teams) {
        const providerTeam = await readJson(
          path.join(
            snapshotDir,
            'providers',
            provider.providerId,
            'teams',
            `${team.abbrev}.json`,
          ),
        );
        const teamPayload = await readJson(path.join(snapshotDir, team.href));
        expect(teamPayload.games.length, `${team.abbrev} team games`).toBeGreaterThan(0);
        const teamGamesById = new Map(teamPayload.games.map((game) => [game.id, game]));
        const providerGameIds = new Set(providerTeam.games.map((game) => game.gameId));

        if (expectsGameLog) {
          expect(
            providerTeam.games.length,
            `${provider.providerId} ${team.abbrev} game logs`,
          ).toBeGreaterThan(0);
        } else {
          expect(providerTeam.games, `${provider.providerId} ${team.abbrev} game logs`).toEqual(
            [],
          );
        }
        for (const game of providerTeam.games) {
          const teamGame = teamGamesById.get(game.gameId);
          expect(teamGame, `${provider.providerId} ${team.abbrev} game ${game.gameId}`).toBeTruthy();
          expect(Number.isFinite(game.xgHome)).toBe(true);
          expect(Number.isFinite(game.xgAway)).toBe(true);
          expect(Number.isFinite(game.goalsHome)).toBe(true);
          expect(Number.isFinite(game.goalsAway)).toBe(true);
        }
        if (expectsGameLog) {
          const gameLog = deriveTeamGameLog(providerTeam, team.abbrev);
          expect(gameLog.value, `${provider.providerId} ${team.abbrev} derived game log`).not.toBeNull();
          expect(gameLog.value.length).toBeGreaterThan(0);
          expect(new Set(gameLog.value.map((row) => row.gameId))).toEqual(providerGameIds);
        }
      }
    }
  });
});
