import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { validateLeagueSnapshot } from './validate.mjs';

const DELIVERY_FILES = Object.freeze({
  manifest: 'manifest.json',
  league: 'league.json',
  teams: 'teams/{abbrev}.json',
  playerIndex: 'players/index.json',
  player: 'players/{playerId}.json',
  providers: 'providers/{providerId}.json',
});

function compactJson(value) {
  return `${JSON.stringify(value)}\n`;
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
    .map((player) => ({
      playerId: player.id,
      name: player.name,
      initials: player.initials,
      sweaterNumber: player.sweaterNumber,
      positionCode: player.positionCode,
      positionGroup: player.positionGroup,
      headshotUrl: player.headshotUrl,
      active: player.active,
      href: `players/${player.id}.json`,
    }));
}

function providerSlicesForTeam(snapshot, teamAbbrev) {
  const slices = {};
  for (const meta of snapshot.providers) {
    if (meta.status !== 'available') {
      continue;
    }
    const provider = snapshot.providerSnapshots[meta.providerId];
    if (!provider) {
      continue;
    }
    slices[meta.providerId] = {
      modelVersion: provider.modelVersion,
      syncedAt: provider.syncedAt,
      capabilities: provider.capabilities,
      attribution: provider.attribution,
      team: provider.teams.find((record) => record.teamAbbrev === teamAbbrev) ?? null,
      games: provider.games.filter(
        (record) =>
          record.teamAbbrev === teamAbbrev ||
          record.homeTeamAbbrev === teamAbbrev ||
          record.awayTeamAbbrev === teamAbbrev,
      ),
      skaters: provider.skaters.filter((record) => record.teamAbbrev === teamAbbrev),
      goalies: provider.goalies.filter((record) => record.teamAbbrev === teamAbbrev),
    };
  }
  return slices;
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
      modelVersion: provider.modelVersion,
      syncedAt: provider.syncedAt,
      capabilities: provider.capabilities,
      attribution: provider.attribution,
      skater,
      goalie,
      shots,
    };
  }
  return slices;
}

export function buildDeliveryFiles(snapshot) {
  const files = new Map();
  const games = snapshot.games;
  const teamsByAbbrev = new Map(snapshot.teams.map((team) => [team.abbrev, team]));

  files.set(DELIVERY_FILES.manifest, {
    schemaVersion: snapshot.schemaVersion,
    season: snapshot.season,
    generatedAt: snapshot.generatedAt,
    snapshotDate: snapshot.snapshotDate,
    counts: snapshot.counts,
    files: { ...DELIVERY_FILES },
    providers: snapshot.providers,
    sources: snapshot.sources,
  });

  files.set(DELIVERY_FILES.league, {
    schemaVersion: snapshot.schemaVersion,
    season: snapshot.season,
    generatedAt: snapshot.generatedAt,
    snapshotDate: snapshot.snapshotDate,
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
      schemaVersion: snapshot.schemaVersion,
      season: snapshot.season,
      generatedAt: snapshot.generatedAt,
      snapshotDate: snapshot.snapshotDate,
      team,
      standings: snapshot.standings.find((row) => row.teamAbbrev === team.abbrev) ?? null,
      roster: teamRosterRefs(snapshot.players, team.abbrev),
      games: teamGames,
      providers: providerSlicesForTeam(snapshot, team.abbrev),
    });
  }

  files.set(DELIVERY_FILES.playerIndex, {
    schemaVersion: snapshot.schemaVersion,
    season: snapshot.season,
    generatedAt: snapshot.generatedAt,
    snapshotDate: snapshot.snapshotDate,
    count: snapshot.players.length,
    players: snapshot.players.map((player) => ({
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
    })),
  });

  for (const player of snapshot.players) {
    const team = teamsByAbbrev.get(player.teamAbbrev);
    files.set(`players/${player.id}.json`, {
      schemaVersion: snapshot.schemaVersion,
      season: snapshot.season,
      generatedAt: snapshot.generatedAt,
      snapshotDate: snapshot.snapshotDate,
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
    if (provider) {
      files.set(`providers/${meta.providerId}.json`, provider);
    }
  }

  return files;
}

export async function writeLeagueSnapshot(snapshot, { outputDir }) {
  validateLeagueSnapshot(snapshot);
  const files = buildDeliveryFiles(snapshot);
  const parentDir = path.dirname(outputDir);
  await mkdir(parentDir, { recursive: true });
  const suffix = `${process.pid}-${Date.now()}`;
  const stagingDir = `${outputDir}.tmp-${suffix}`;
  const backupDir = `${outputDir}.bak-${suffix}`;

  try {
    await rm(stagingDir, { recursive: true, force: true });
    for (const [relativePath, contents] of files) {
      const fullPath = path.join(stagingDir, relativePath);
      await mkdir(path.dirname(fullPath), { recursive: true });
      await writeFile(fullPath, compactJson(contents), 'utf8');
    }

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
    filesWritten: files.size,
    counts: snapshot.counts,
  };
}
