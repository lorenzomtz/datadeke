// @vitest-environment node
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const dataDir = path.join(repoRoot, 'public/data');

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

describe('delivered all-32-team snapshot', () => {
  it('contains valid league, team, player, and provider files matching manifest metadata', async () => {
    const league = await readJson(path.join(dataDir, 'league.json'));
    const manifest = await readJson(path.join(dataDir, 'manifest.json'));

    expect(league.schemaVersion).toBe(1);
    expect(league.counts.teams).toBe(32);
    expect(league.teams).toHaveLength(32);
    expect(league.standings).toHaveLength(32);
    expect(new Set(league.teams.map((team) => team.abbrev)).size).toBe(32);
    expect(new Set(league.standings.map((row) => row.teamAbbrev)).size).toBe(32);
    expect(manifest.snapshotDate).toBe(league.snapshotDate);
    expect(manifest.counts).toEqual(league.counts);
    expect(manifest.providers).toHaveLength(4);

    for (const team of league.teams) {
      const standing = league.standings.find((row) => row.teamAbbrev === team.abbrev);
      expect(standing, `standings row for ${team.abbrev}`).toBeTruthy();
      expect(standing.gamesPlayed).toBeGreaterThan(0);
      expect(await exists(path.join(dataDir, team.href))).toBe(true);
    }

    const playerIndex = await readJson(path.join(dataDir, 'players/index.json'));
    expect(playerIndex.count).toBe(league.counts.players);
    expect(playerIndex.players).toHaveLength(league.counts.players);
    expect(playerIndex.players.length).toBeGreaterThanOrEqual(32);

    for (const provider of league.providers) {
      if (provider.status === 'available') {
        expect(provider.href, `${provider.providerId} href`).toBeTruthy();
        expect(provider.modelVersion).toBeTruthy();
        expect(provider.syncedAt).toBeTruthy();
        expect(provider.capabilities).toBeTruthy();
        expect(provider.attribution.text).toBeTruthy();
        expect(await exists(path.join(dataDir, provider.href))).toBe(true);
      } else {
        expect(provider.reason).toBeTruthy();
      }
    }

    const manifestSources = manifest.sources.providers.map((provider) => provider.providerId).sort();
    expect(manifestSources).toEqual(
      league.providers
        .filter((provider) => provider.status === 'available')
        .map((provider) => provider.providerId)
        .sort(),
    );
  });
});
