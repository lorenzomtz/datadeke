import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { DELIVERY_FILES } from './delivery.mjs';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SEED_PATH = path.join(REPO_ROOT, 'fixtures', 'snapshot-seed.json.gz');

const FIXTURE_SEASON = '20262027';
const FIXTURE_SNAPSHOT_DATE = '2026-12-24';
const FIXTURE_GENERATED_AT = '2026-12-24T18:41:23.248Z';
const FIXTURE_SNAPSHOT_ID = '20261224T184123Z';
const SYNTHETIC_GAME_ROUNDS = 84;
const SYNTHETIC_COMPLETED_ROUNDS = 39;
const SYNTHETIC_GAME_ID_START = 2026900001;
const SYNTHETIC_SCHEDULE_START = '2026-10-02T00:00:00Z';

let cachedSeed = null;

function loadSeed() {
  if (!cachedSeed) {
    const compressed = readFileSync(SEED_PATH);
    cachedSeed = JSON.parse(zlib.gunzipSync(compressed).toString('utf8'));
  }
  return cachedSeed;
}

function compactJson(value) {
  return `${JSON.stringify(value)}\n`;
}

function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex');
}

function sliceHeader(meta, season) {
  return {
    schemaVersion: 1,
    season,
    providerId: meta.providerId,
    modelVersion: meta.modelVersion,
    syncedAt: meta.syncedAt,
    capabilities: meta.capabilities,
    attribution: meta.attribution,
  };
}


function buildSyntheticTeamGames(teams, season) {
  const teamGamesByAbbrev = new Map(teams.map((team) => [team.abbrev, []]));
  const startMs = Date.parse(SYNTHETIC_SCHEDULE_START);
  const rotation = [...teams];
  let gameIndex = 0;
  for (let round = 0; round < SYNTHETIC_GAME_ROUNDS; round += 1) {
    const completed = round < SYNTHETIC_COMPLETED_ROUNDS;
    const pairCount = Math.floor(rotation.length / 2);
    for (let pairIndex = 0; pairIndex < pairCount; pairIndex += 1) {
      const first = rotation[pairIndex];
      const second = rotation[rotation.length - 1 - pairIndex];
      const swapped = (round + pairIndex) % 2 === 1;
      const home = swapped ? second : first;
      const away = swapped ? first : second;
      const gameIndexId = SYNTHETIC_GAME_ID_START + gameIndex;
      const gameDate = new Date(startMs + round * 2.3 * 86400000).toISOString().slice(0, 10);
      const homeScore = completed ? ((gameIndex * 3 + round) % 5) + 1 : null;
      let awayScore = completed ? (gameIndex * 5 + round * 2) % 5 : null;
      if (awayScore !== null && awayScore === homeScore) {
        awayScore = (awayScore + 1) % 6;
      }
      const makeGameTeam = (team, score) => ({
        id: team.id,
        abbrev: team.abbrev,
        commonName: team.commonName,
        placeName: team.placeName,
        score,
        logo: team.logos?.light ?? null,
        darkLogo: team.logos?.dark ?? null,
      });
      const homeTeam = makeGameTeam(home, homeScore);
      const awayTeam = makeGameTeam(away, awayScore);
      const base = {
        id: gameIndexId,
        season,
        gameType: 2,
        gameDate,
        startTimeUTC: `${gameDate}T${String(17 + (gameIndex % 4)).padStart(2, '0')}:${String(
          (gameIndex * 7) % 60,
        ).padStart(2, '0')}:00Z`,
        venue: 'Fixture Arena',
        neutralSite: false,
        state: completed ? 'OFF' : 'FUT',
        scheduleState: 'OK',
        homeTeam,
        awayTeam,
        period: completed ? 3 : null,
        lastPeriodType: completed ? 'REG' : null,
        winningGoalie: null,
        winningGoalScorer: null,
      };
      const addTeamGame = (team, isHome, teamScore, opponentScore) => {
        teamGamesByAbbrev.get(team.abbrev).push({
          ...structuredClone(base),
          perspective: {
            isHome,
            opponentAbbrev: (isHome ? away : home).abbrev,
            teamScore,
            opponentScore,
            result: completed ? (teamScore > opponentScore ? 'W' : 'L') : null,
          },
        });
      };
      addTeamGame(home, true, homeScore, awayScore);
      addTeamGame(away, false, awayScore, homeScore);
      gameIndex += 1;
    }
    if (rotation.length > 2) {
      const last = rotation.pop();
      rotation.splice(1, 0, last);
    }
  }
  return teamGamesByAbbrev;
}

function providerStamp(meta) {
  return {
    providerId: meta.providerId,
    modelVersion: meta.modelVersion,
    syncedAt: meta.syncedAt,
    attribution: meta.attribution,
  };
}

function buildSyntheticProviderGames(meta, teamGames) {
  const providerOffset = [...meta.providerId].reduce(
    (sum, character) => sum + character.charCodeAt(0),
    0,
  );
  const completed = teamGames.filter(
    (game) =>
      game.state === 'OFF' &&
      Number.isFinite(game.homeTeam?.score) &&
      Number.isFinite(game.awayTeam?.score),
  );
  return completed.map((game) => {
    const offset = game.id % 97;
    const xgHome = Math.round((1.2 + ((offset * 7 + providerOffset) % 30) / 10) * 100) / 100;
    const xgAway = Math.round((1.2 + ((offset * 11 + providerOffset + 3) % 30) / 10) * 100) / 100;
    return {
      gameId: game.id,
      homeTeamAbbrev: game.homeTeam.abbrev,
      awayTeamAbbrev: game.awayTeam.abbrev,
      xgHome,
      xgAway,
      goalsHome: game.homeTeam.score,
      goalsAway: game.awayTeam.score,
      shotsOnGoalHome: 22 + (offset % 16),
      shotsOnGoalAway: 22 + ((offset * 3) % 16),
      ...providerStamp(meta),
    };
  });
}

function buildSyntheticShots(
  meta,
  season,
  team,
  opponentAbbrev,
  skaters,
  opponentGoalieId,
  teamGameIds,
) {
  const shots = [];
  const cols = 14;
  const rows = 12;
  const count = 1100;
  for (let index = 0; index < count; index += 1) {
    const col = index % cols;
    const row = Math.floor(index / cols) % rows;
    const x = 27 + col * 4.4;
    const y = -36 + row * 6.4;
    const distance = Math.round(Math.hypot(89 - x, y) * 10) / 10;
    const period = 1 + (index % 3);
    const situation = ['5on5', '5on4', '4on5', 'other'][index % 4];
    const strength =
      situation === '5on5'
        ? '5v5'
        : situation === '5on4'
          ? '5v4'
          : situation === '4on5'
            ? '4v5'
            : 'other';
    const goal = index % 13 === 0;
    const onGoal = goal || index % 3 !== 2;
    const skater = skaters[index % skaters.length];
    shots.push({
      shotId: 900000 + index,
      gameId: teamGameIds[index % teamGameIds.length],
      teamAbbrev: team,
      opponentTeamAbbrev: opponentAbbrev,
      ...(skater ? { playerId: skater.playerId } : {}),
      period,
      timeSeconds: (index * 7) % 1200,
      xg: Math.round((0.04 + ((index * 17) % 70) / 400) * 1000) / 1000,
      distanceFeet: distance,
      shotDistance: distance,
      onGoal,
      goal,
      outcome: goal ? 'goal' : onGoal ? 'shot-on-goal' : 'miss',
      shotType: ['wrist', 'slap', 'snap', 'backhand', 'tip-in'][index % 5],
      strength,
      situation,
      emptyNet: false,
      ...(opponentGoalieId ? { goalieId: opponentGoalieId } : {}),
      goalieInNet: true,
      xCord: Math.round(x * 10) / 10,
      yCord: Math.round(y * 10) / 10,
      xCordAdjusted: Math.round(x * 10) / 10,
      yCordAdjusted: Math.round(y * 10) / 10,
      ...providerStamp(meta),
    });
  }
  return shots;
}

function buildFixtureSlices() {
  const seed = loadSeed();
  const slices = new Map(Object.entries(seed));
  const league = seed['league.json'];
  const season = league.season ?? FIXTURE_SEASON;
  const playerIndex = seed['players/index.json'];
  const playerStats = seed['players/stats.json'];
  const statsByPlayer = new Map(
    (playerStats?.players ?? []).map((entry) => [entry.playerId, entry]),
  );
  const availableProviders = league.providers.filter(
    (provider) => provider.status === 'available',
  );

  const seedTeamGamesByAbbrev = new Map();
  for (const team of league.teams) {
    const seedTeam = slices.get(`teams/${team.abbrev}.json`);
    const seedGames = Array.isArray(seedTeam?.games) ? seedTeam.games : [];
    if (seedGames.length > 0) {
      seedTeamGamesByAbbrev.set(team.abbrev, seedGames);
    }
  }
  const unseededTeams = league.teams.filter((team) => !seedTeamGamesByAbbrev.has(team.abbrev));
  const syntheticTeamGames = buildSyntheticTeamGames(unseededTeams, season);
  const teamGamesByAbbrev = new Map();
  for (const team of league.teams) {
    teamGamesByAbbrev.set(
      team.abbrev,
      seedTeamGamesByAbbrev.get(team.abbrev) ?? syntheticTeamGames.get(team.abbrev) ?? [],
    );
  }

  for (const meta of availableProviders) {
    const providerId = meta.providerId;
    const metaPath = `providers/${providerId}/meta.json`;
    if (!slices.has(metaPath)) {
      slices.set(metaPath, {
        schemaVersion: 1,
        season,
        providerId,
        name: meta.name,
        status: 'available',
        reason: null,
        modelVersion: meta.modelVersion,
        syncedAt: meta.syncedAt,
        capabilities: meta.capabilities,
        attribution: meta.attribution,
        ...(meta.tableContext ? { tableContext: meta.tableContext } : {}),
        ...(meta.dataAsOf ? { dataAsOf: meta.dataAsOf } : {}),
        ...(meta.configStatus ? { configStatus: meta.configStatus } : {}),
      });
    }
    const header = sliceHeader(
      {
        providerId,
        modelVersion: meta.modelVersion,
        syncedAt: meta.syncedAt,
        capabilities: meta.capabilities,
        attribution: meta.attribution,
      },
      season,
    );
    const teamsPath = `providers/${providerId}/teams.json`;
    if (!slices.has(teamsPath)) {
      slices.set(teamsPath, { ...header, teams: [] });
    }
    const skatersPath = `providers/${providerId}/skaters.json`;
    if (!slices.has(skatersPath)) {
      slices.set(skatersPath, { ...header, skaters: [] });
    }
    const goaliesPath = `providers/${providerId}/goalies.json`;
    if (!slices.has(goaliesPath)) {
      slices.set(goaliesPath, { ...header, goalies: [] });
    }
    const providerTeams = slices.get(teamsPath);
    const providerSkaters = slices.get(skatersPath);
    const providerGoalies = slices.get(goaliesPath);

    for (const [teamIndex, team] of league.teams.entries()) {
      const abbrev = team.abbrev;
      const teamGameIds = (teamGamesByAbbrev.get(abbrev) ?? []).map((game) => game.id);
      const teamPath = `providers/${providerId}/teams/${abbrev}.json`;
      const teamSkaters = (providerSkaters.skaters ?? []).filter(
        (record) => record.teamAbbrev === abbrev,
      );
      const teamGoalies = (providerGoalies.goalies ?? []).filter(
        (record) => record.teamAbbrev === abbrev,
      );
      if (!slices.has(teamPath)) {
        slices.set(teamPath, {
          ...header,
          team:
            (providerTeams.teams ?? []).find((record) => record.teamAbbrev === abbrev) ??
            null,
          games: meta.capabilities?.gameLog
            ? buildSyntheticProviderGames(meta, teamGamesByAbbrev.get(abbrev) ?? [])
            : [],
          skaters: teamSkaters,
          goalies: teamGoalies,
        });
      }
      const opponentAbbrev = league.teams[(teamIndex + 1) % league.teams.length].abbrev;
      const opponentGoalie = (providerGoalies.goalies ?? []).find(
        (record) => record.teamAbbrev === opponentAbbrev,
      );
      for (const perspective of ['for', 'against']) {
        const shotsPath = `providers/${providerId}/teams/${abbrev}/shots-${perspective}.json`;
        if (!slices.has(shotsPath)) {
          const shots =
            providerId === 'moneypuck' && perspective === 'for'
              ? buildSyntheticShots(
                  meta,
                  season,
                  abbrev,
                  opponentAbbrev,
                  teamSkaters,
                  opponentGoalie?.playerId,
                  teamGameIds,
                )
              : [];
          slices.set(shotsPath, { ...header, shots });
        }
      }
    }
  }

  const rosterByTeam = new Map();
  for (const ref of playerIndex.players) {
    const list = rosterByTeam.get(ref.teamAbbrev) ?? [];
    list.push(ref);
    rosterByTeam.set(ref.teamAbbrev, list);
  }

  for (const team of league.teams) {
    const abbrev = team.abbrev;
    const teamPath = `teams/${abbrev}.json`;
    if (!slices.has(teamPath)) {
      const { href: _href, ...teamRecord } = team;
      slices.set(teamPath, {
        schemaVersion: 1,
        season,
        generatedAt: FIXTURE_GENERATED_AT,
        snapshotDate: FIXTURE_SNAPSHOT_DATE,
        team: teamRecord,
        standings:
          league.standings.find((row) => row.teamAbbrev === abbrev) ?? null,
        roster: (rosterByTeam.get(abbrev) ?? []).map((ref) => ({
          ...ref,
          href: `players/${ref.playerId}.json`,
        })),
        games: teamGamesByAbbrev.get(abbrev) ?? [],
      });
    }
  }

  for (const ref of playerIndex.players) {
    const payloadPath = `players/${ref.playerId}.json`;
    if (slices.has(payloadPath)) {
      continue;
    }
    const team = league.teams.find((entry) => entry.abbrev === ref.teamAbbrev);
    const teamRecord = team
      ? {
          id: team.id,
          abbrev: team.abbrev,
          name: team.name,
          commonName: team.commonName,
          colors: team.colors,
          logos: team.logos,
        }
      : {
          id: 0,
          abbrev: ref.teamAbbrev,
          name: ref.teamAbbrev,
          commonName: ref.teamAbbrev,
          colors: { primary: '#000000', secondary: '#ffffff', accent: '#888888' },
          logos: { light: '', dark: '' },
        };
    const [firstName, ...rest] = ref.name.split(' ');
    slices.set(payloadPath, {
      schemaVersion: 1,
      season,
      generatedAt: FIXTURE_GENERATED_AT,
      snapshotDate: FIXTURE_SNAPSHOT_DATE,
      player: {
        id: ref.playerId,
        name: ref.name,
        firstName: firstName ?? ref.name,
        lastName: rest.join(' '),
        initials: ref.initials,
        teamAbbrev: ref.teamAbbrev,
        sweaterNumber: ref.sweaterNumber,
        positionCode: ref.positionCode,
        positionGroup: ref.positionGroup,
        shootsCatches: null,
        birthDate: null,
        birthCity: null,
        birthCountry: null,
        heightInInches: null,
        weightInPounds: null,
        headshotUrl: ref.headshotUrl,
        active: ref.active,
        seasonStats: statsByPlayer.get(ref.playerId)?.seasonStats ?? null,
      },
      team: teamRecord,
      providers: {},
    });
  }

  return { slices, league, season, availableProviders };
}

export async function writeFixtureSnapshot({
  outputDir,
  season = FIXTURE_SEASON,
  logger = console,
} = {}) {
  if (season !== FIXTURE_SEASON) {
    throw new Error(
      `Fixture snapshot only supports season ${FIXTURE_SEASON} (requested ${season}).`,
    );
  }
  const { slices, league, season: fixtureSeason, availableProviders } = buildFixtureSlices();
  const parentDir = path.dirname(outputDir);
  await mkdir(parentDir, { recursive: true });
  const suffix = `${process.pid}-${Date.now()}`;
  const stagingDir = `${outputDir}.tmp-${suffix}`;
  const backupDir = `${outputDir}.bak-${suffix}`;
  const snapshotRoot = path.join('snapshots', FIXTURE_SNAPSHOT_ID);

  try {
    await rm(stagingDir, { recursive: true, force: true });
    await mkdir(path.join(stagingDir, snapshotRoot), { recursive: true });
    const sliceMetadata = {};
    const orderedPaths = [...slices.keys()].sort();
    for (const relativePath of orderedPaths) {
      const content = compactJson(slices.get(relativePath));
      const fullPath = path.join(stagingDir, snapshotRoot, relativePath);
      await mkdir(path.dirname(fullPath), { recursive: true });
      await writeFile(fullPath, content, 'utf8');
      sliceMetadata[relativePath] = {
        sha256: sha256Hex(content),
        bytes: Buffer.byteLength(content, 'utf8'),
      };
    }

    const manifest = {
      schemaVersion: 1,
      snapshotId: FIXTURE_SNAPSHOT_ID,
      season: fixtureSeason,
      defaultModel: league.defaultModel ?? 'moneypuck',
      generatedAt: FIXTURE_GENERATED_AT,
      snapshotDate: FIXTURE_SNAPSHOT_DATE,
      counts: league.counts,
      files: { ...DELIVERY_FILES },
      providers: league.providers,
      sources: {
        nhl: {
          name: 'NHL Web API',
          url: 'https://api-web.nhle.com',
          endpoints: [],
        },
        providers: availableProviders.map((provider) => ({
          providerId: provider.providerId,
          name: provider.name,
          modelVersion: provider.modelVersion,
          syncedAt: provider.syncedAt,
          attribution: provider.attribution,
        })),
      },
      slices: sliceMetadata,
    };
    await writeFile(
      path.join(stagingDir, snapshotRoot, DELIVERY_FILES.manifest),
      `${JSON.stringify(manifest, null, 2)}\n`,
      'utf8',
    );
    const current = {
      schemaVersion: 1,
      snapshotId: FIXTURE_SNAPSHOT_ID,
      season: fixtureSeason,
      generatedAt: FIXTURE_GENERATED_AT,
    };
    await writeFile(
      path.join(stagingDir, DELIVERY_FILES.current),
      `${JSON.stringify(current, null, 2)}\n`,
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

  const snapshot = {
    schemaVersion: 1,
    season: fixtureSeason,
    generatedAt: FIXTURE_GENERATED_AT,
    snapshotDate: FIXTURE_SNAPSHOT_DATE,
    counts: league.counts,
    providers: league.providers,
  };
  const delivery = {
    outputDir,
    snapshotId: FIXTURE_SNAPSHOT_ID,
    filesWritten: slices.size + 2,
    counts: league.counts,
  };
  return { snapshot, delivery };
}
