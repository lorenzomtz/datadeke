import { createHash } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { validateLeagueSnapshot } from './validate.mjs';

export const DELIVERY_FILES = Object.freeze({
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
});

function compactJson(value) {
  return `${JSON.stringify(value)}\n`;
}

function stripVolatileMetadata(value) {
  if (Array.isArray(value)) {
    return value.map(stripVolatileMetadata);
  }
  if (value && typeof value === 'object') {
    const result = {};
    for (const [key, entry] of Object.entries(value)) {
      if (key === 'generatedAt' || key === 'syncedAt') {
        continue;
      }
      result[key] = stripVolatileMetadata(entry);
    }
    return result;
  }
  return value;
}

export function contentFingerprint(slices) {
  const hash = createHash('sha256');
  for (const [relativePath, contents] of [...slices.entries()].sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    hash.update(relativePath);
    hash.update('\0');
    hash.update(JSON.stringify(stripVolatileMetadata(contents)));
    hash.update('\n');
  }
  return hash.digest('hex');
}

function snapshotHeader(snapshot) {
  return {
    schemaVersion: snapshot.schemaVersion,
    season: snapshot.season,
    ...(snapshot.defaultModel ? { defaultModel: snapshot.defaultModel } : {}),
    generatedAt: snapshot.generatedAt,
    snapshotDate: snapshot.snapshotDate,
  };
}

export function snapshotIdFromGeneratedAt(generatedAt) {
  const date = new Date(generatedAt);
  if (Number.isNaN(date.getTime())) {
    throw new Error(
      `Cannot derive a snapshot id from generatedAt "${generatedAt}": expected a valid ISO timestamp.`,
    );
  }
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function playerRef(player) {
  return {
    playerId: player.id,
    name: player.name,
    initials: player.initials,
    teamAbbrev: player.teamAbbrev,
    sweaterNumber: player.sweaterNumber,
    positionCode: player.positionCode,
    positionGroup: player.positionGroup,
    headshotUrl: player.headshotUrl,
    active: player.active,
    href: `players/${player.id}.json`,
  };
}

function stripGameLog(record) {
  if (!record || typeof record !== 'object' || !('gameLog' in record)) {
    return record;
  }
  const { gameLog: _gameLog, ...rest } = record;
  return rest;
}

function providerSliceHeader(provider) {
  return {
    modelVersion: provider.modelVersion,
    syncedAt: provider.syncedAt,
    capabilities: provider.capabilities,
    attribution: provider.attribution,
  };
}

function providerMetaDocument(meta, snapshot) {
  return {
    schemaVersion: 1,
    season: snapshot.season,
    providerId: meta.providerId,
    name: meta.name,
    status: meta.status,
    reason: meta.reason,
    modelVersion: meta.modelVersion,
    syncedAt: meta.syncedAt,
    capabilities: meta.capabilities,
    attribution: meta.attribution,
    ...(meta.tableContext ? { tableContext: meta.tableContext } : {}),
    ...(meta.dataAsOf ? { dataAsOf: meta.dataAsOf } : {}),
    ...(meta.configStatus ? { configStatus: meta.configStatus } : {}),
  };
}

function teamRosterRefs(players, teamAbbrev) {
  const groupOrder = { forward: 0, defense: 1, goalie: 2 };
  return players
    .filter((player) => player.teamAbbrev === teamAbbrev)
    .sort(
      (left, right) =>
        (groupOrder[left.positionGroup] ?? 9) - (groupOrder[right.positionGroup] ?? 9) ||
        (left.sweaterNumber ?? 999) - (right.sweaterNumber ?? 999) ||
        left.name.localeCompare(right.name),
    )
    .map(playerRef);
}

function providerTeamSlice(provider, teamAbbrev) {
  const teamRecord = provider.teams.find((record) => record.teamAbbrev === teamAbbrev) ?? null;
  const games = provider.games.filter(
    (record) =>
      record.teamAbbrev === teamAbbrev ||
      record.homeTeamAbbrev === teamAbbrev ||
      record.awayTeamAbbrev === teamAbbrev,
  );
  const skaters = provider.skaters
    .filter((record) => record.teamAbbrev === teamAbbrev)
    .map(stripGameLog);
  const goalies = provider.goalies.filter((record) => record.teamAbbrev === teamAbbrev);
  return {
    schemaVersion: 1,
    season: provider.season,
    providerId: provider.providerId,
    ...providerSliceHeader(provider),
    team: teamRecord,
    games,
    skaters,
    goalies,
  };
}

function providerTeamShotsSlice(provider, shots) {
  return {
    schemaVersion: 1,
    season: provider.season,
    providerId: provider.providerId,
    ...providerSliceHeader(provider),
    shots,
  };
}

function providerSlicesForPlayer(snapshot, player) {
  const slices = {};
  for (const meta of snapshot.providers) {
    if (meta.status !== 'available') {
      continue;
    }
    const provider = snapshot.providerSnapshots[meta.providerId];
    if (!provider) {
      continue;
    }
    const skater = provider.skaters.find((record) => record.playerId === player.id) ?? null;
    const goalie = provider.goalies.find((record) => record.playerId === player.id) ?? null;
    const shots = provider.shots.filter((record) => record.playerId === player.id);
    if (!skater && !goalie && shots.length === 0) {
      continue;
    }
    slices[meta.providerId] = {
      ...providerSliceHeader(provider),
      skater: stripGameLog(skater),
      goalie,
      shots,
    };
  }
  return slices;
}

export function buildDeliveryFiles(snapshot) {
  // Validates that generatedAt is present and convertible before deriving an id.
  snapshotIdFromGeneratedAt(snapshot.generatedAt);
  const files = new Map();
  const games = snapshot.games;
  const teamsByAbbrev = new Map(snapshot.teams.map((team) => [team.abbrev, team]));
  const header = snapshotHeader(snapshot);

  files.set(DELIVERY_FILES.league, {
    ...header,
    counts: snapshot.counts,
    files: { ...DELIVERY_FILES },
    providers: snapshot.providers,
    teams: snapshot.teams.map((team) => ({
      ...team,
      href: `teams/${team.abbrev}.json`,
    })),
    standings: snapshot.standings,
  });

  for (const team of snapshot.teams) {
    const teamGames = games
      .filter(
        (game) =>
          game.homeTeam.abbrev === team.abbrev || game.awayTeam.abbrev === team.abbrev,
      )
      .map((game) => {
        const isHome = game.homeTeam.abbrev === team.abbrev;
        const opponent = isHome ? game.awayTeam : game.homeTeam;
        const teamScore = isHome ? game.homeTeam.score : game.awayTeam.score;
        const opponentScore = isHome ? game.awayTeam.score : game.homeTeam.score;
        let result = null;
        if (Number.isInteger(teamScore) && Number.isInteger(opponentScore)) {
          result =
            teamScore > opponentScore ? 'W' : teamScore < opponentScore ? 'L' : 'T';
        }
        return {
          ...game,
          perspective: {
            isHome,
            opponentAbbrev: opponent.abbrev,
            teamScore,
            opponentScore,
            result,
          },
        };
      });

    files.set(`teams/${team.abbrev}.json`, {
      ...header,
      team,
      standings: snapshot.standings.find((row) => row.teamAbbrev === team.abbrev) ?? null,
      roster: teamRosterRefs(snapshot.players, team.abbrev),
      games: teamGames,
    });
  }

  const playerEntries = snapshot.players.map(playerRef);
  files.set(DELIVERY_FILES.playerIndex, {
    ...header,
    count: snapshot.players.length,
    players: playerEntries,
  });

  files.set(DELIVERY_FILES.playerStats, {
    ...header,
    count: snapshot.players.length,
    players: snapshot.players.map((player) => ({
      playerId: player.id,
      teamAbbrev: player.teamAbbrev,
      positionGroup: player.positionGroup,
      positionCode: player.positionCode,
      seasonStats: player.seasonStats,
    })),
  });

  for (const player of snapshot.players) {
    const team = teamsByAbbrev.get(player.teamAbbrev);
    files.set(`players/${player.id}.json`, {
      ...header,
      player,
      team: {
        id: team.id,
        abbrev: team.abbrev,
        name: team.name,
        commonName: team.commonName,
        colors: team.colors,
        logos: team.logos,
      },
      providers: providerSlicesForPlayer(snapshot, player),
    });
  }

  for (const meta of snapshot.providers) {
    if (meta.status !== 'available') {
      continue;
    }
    const provider = snapshot.providerSnapshots[meta.providerId];
    if (!provider) {
      continue;
    }
    const base = `providers/${meta.providerId}`;
    files.set(`${base}/meta.json`, providerMetaDocument(meta, snapshot));
    files.set(`${base}/teams.json`, {
      schemaVersion: 1,
      season: snapshot.season,
      providerId: provider.providerId,
      ...providerSliceHeader(provider),
      teams: provider.teams,
    });
    files.set(`${base}/skaters.json`, {
      schemaVersion: 1,
      season: snapshot.season,
      providerId: provider.providerId,
      ...providerSliceHeader(provider),
      skaters: provider.skaters.map(stripGameLog),
    });
    files.set(`${base}/goalies.json`, {
      schemaVersion: 1,
      season: snapshot.season,
      providerId: provider.providerId,
      ...providerSliceHeader(provider),
      goalies: provider.goalies,
    });

    for (const team of snapshot.teams) {
      const abbrev = team.abbrev;
      files.set(`${base}/teams/${abbrev}.json`, providerTeamSlice(provider, abbrev));
      files.set(
        `${base}/teams/${abbrev}/shots-for.json`,
        providerTeamShotsSlice(
          provider,
          provider.shots.filter((shot) => shot.teamAbbrev === abbrev),
        ),
      );
      files.set(
        `${base}/teams/${abbrev}/shots-against.json`,
        providerTeamShotsSlice(
          provider,
          provider.shots.filter(
            (shot) => shot.teamAbbrev !== abbrev && shot.opponentTeamAbbrev === abbrev,
          ),
        ),
      );
    }
  }

  return files;
}

export function buildSnapshotBundle(snapshot) {
  const snapshotId = snapshotIdFromGeneratedAt(snapshot.generatedAt);
  const slices = buildDeliveryFiles(snapshot);
  const current = {
    schemaVersion: snapshot.schemaVersion,
    snapshotId,
    season: snapshot.season,
    generatedAt: snapshot.generatedAt,
  };
  return {
    snapshotId,
    current,
    slices,
    manifest: {
      schemaVersion: 1,
      snapshotId,
      season: snapshot.season,
      ...(snapshot.defaultModel ? { defaultModel: snapshot.defaultModel } : {}),
      generatedAt: snapshot.generatedAt,
      snapshotDate: snapshot.snapshotDate,
      counts: snapshot.counts,
      files: { ...DELIVERY_FILES },
      providers: snapshot.providers,
      sources: snapshot.sources,
      contentFingerprint: contentFingerprint(slices),
    },
  };
}

function sha256Hex(content) {
  return createHash('sha256').update(content).digest('hex');
}

export async function writeLeagueSnapshot(snapshot, { outputDir }) {
  validateLeagueSnapshot(snapshot);
  const bundle = buildSnapshotBundle(snapshot);
  const parentDir = path.dirname(outputDir);
  await mkdir(parentDir, { recursive: true });
  const suffix = `${process.pid}-${Date.now()}`;
  const stagingDir = `${outputDir}.tmp-${suffix}`;
  const backupDir = `${outputDir}.bak-${suffix}`;
  const snapshotRoot = path.join('snapshots', bundle.snapshotId);

  try {
    await rm(stagingDir, { recursive: true, force: true });
    await mkdir(path.join(stagingDir, snapshotRoot), { recursive: true });

    const sliceMetadata = {};
    for (const [relativePath, contents] of bundle.slices) {
      const content = compactJson(contents);
      const fullPath = path.join(stagingDir, snapshotRoot, relativePath);
      await mkdir(path.dirname(fullPath), { recursive: true });
      await writeFile(fullPath, content, 'utf8');
      sliceMetadata[relativePath] = {
        sha256: sha256Hex(content),
        bytes: Buffer.byteLength(content, 'utf8'),
      };
    }

    const manifest = {
      ...bundle.manifest,
      slices: Object.fromEntries(
        Object.entries(sliceMetadata).sort(([left], [right]) => left.localeCompare(right)),
      ),
    };
    await writeFile(
      path.join(stagingDir, snapshotRoot, DELIVERY_FILES.manifest),
      `${JSON.stringify(manifest, null, 2)}\n`,
      'utf8',
    );
    await writeFile(
      path.join(stagingDir, DELIVERY_FILES.current),
      `${JSON.stringify(bundle.current, null, 2)}\n`,
      'utf8',
    );

    let hasBackup = false;
    try {
      await rename(outputDir, backupDir);
      hasBackup = true;
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }

    try {
      await rename(stagingDir, outputDir);
    } catch (error) {
      if (hasBackup) {
        await rename(backupDir, outputDir).catch(() => {});
      }
      throw error;
    }

    if (hasBackup) {
      await rm(backupDir, { recursive: true, force: true });
    }
  } catch (error) {
    await rm(stagingDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }

  return {
    outputDir,
    snapshotId: bundle.snapshotId,
    filesWritten: bundle.slices.size + 2,
    counts: snapshot.counts,
  };
}
