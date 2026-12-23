import { NHL_ENDPOINT_TEMPLATES } from './nhl-client.mjs';
import { TEAM_COLORS } from './team-colors.mjs';
import { DEFAULT_MODEL_ID } from '../../src/lib/providerRegistry.mjs';

export function localized(value) {
  if (typeof value === 'string') {
    return value;
  }
  if (value && typeof value === 'object' && typeof value.default === 'string') {
    return value.default;
  }
  return null;
}

function requiredText(value, context) {
  const text = localized(value)?.trim();
  if (!text) {
    throw new Error(`${context} is missing.`);
  }
  return text;
}

function initialsFor(firstName, lastName, fallbackName) {
  const first = firstName.trim();
  const last = lastName.trim();
  if (first && last) {
    return `${first[0]}${last[0]}`.toUpperCase();
  }
  const parts = fallbackName.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return fallbackName.trim().slice(0, 2).toUpperCase();
}

function optionalNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function normalizeStandingsRow(row) {
  const teamAbbrev = requiredText(row.teamAbbrev, 'Standings team abbreviation');
  return {
    teamAbbrev,
    date: row.date ?? null,
    gameTypeId: row.gameTypeId ?? 2,
    conferenceAbbrev: row.conferenceAbbrev ?? null,
    conferenceName: row.conferenceName ?? null,
    divisionAbbrev: row.divisionAbbrev ?? null,
    divisionName: row.divisionName ?? null,
    gamesPlayed: row.gamesPlayed,
    wins: row.wins,
    losses: row.losses,
    otLosses: row.otLosses,
    ties: row.ties ?? 0,
    points: row.points,
    pointPctg: row.pointPctg,
    winPctg: row.winPctg ?? null,
    regulationWins: row.regulationWins,
    regulationPlusOtWins: row.regulationPlusOtWins,
    shootoutWins: row.shootoutWins,
    shootoutLosses: row.shootoutLosses,
    goalsFor: row.goalFor,
    goalsAgainst: row.goalAgainst,
    goalDifferential: row.goalDifferential,
    goalsForPctg: row.goalsForPctg ?? null,
    goalDifferentialPctg: row.goalDifferentialPctg ?? null,
    streakCode: row.streakCode ?? null,
    streakCount: row.streakCount ?? null,
    leagueSequence: row.leagueSequence,
    conferenceSequence: row.conferenceSequence,
    divisionSequence: row.divisionSequence,
    wildcardSequence: row.wildcardSequence,
    home: {
      gamesPlayed: row.homeGamesPlayed,
      wins: row.homeWins,
      losses: row.homeLosses,
      otLosses: row.homeOtLosses,
      points: row.homePoints,
      goalsFor: row.homeGoalsFor,
      goalsAgainst: row.homeGoalsAgainst,
      goalDifferential: row.homeGoalDifferential,
    },
    road: {
      gamesPlayed: row.roadGamesPlayed,
      wins: row.roadWins,
      losses: row.roadLosses,
      otLosses: row.roadOtLosses,
      points: row.roadPoints,
      goalsFor: row.roadGoalsFor,
      goalsAgainst: row.roadGoalsAgainst,
      goalDifferential: row.roadGoalDifferential,
    },
    last10: {
      gamesPlayed: row.l10GamesPlayed,
      wins: row.l10Wins,
      losses: row.l10Losses,
      otLosses: row.l10OtLosses,
      points: row.l10Points,
      goalsFor: row.l10GoalsFor,
      goalsAgainst: row.l10GoalsAgainst,
      goalDifferential: row.l10GoalDifferential,
    },
  };
}

function normalizeGameTeam(rawTeam, context) {
  const abbrev = requiredText(rawTeam?.abbrev, `${context} abbreviation`);
  const id = Number.isInteger(rawTeam?.id) ? rawTeam.id : null;
  return {
    id,
    abbrev,
    commonName: localized(rawTeam?.commonName),
    placeName: localized(rawTeam?.placeName),
    score: Number.isInteger(rawTeam?.score) ? rawTeam.score : null,
    logo: rawTeam?.logo ?? null,
    darkLogo: rawTeam?.darkLogo ?? null,
  };
}

function normalizePersonRef(raw, context) {
  if (!raw) {
    return null;
  }
  const firstName = localized(raw.firstName) ?? localized(raw.firstInitial) ?? '';
  const lastName = localized(raw.lastName) ?? '';
  const name = `${firstName} ${lastName}`.trim();
  if (!name || !Number.isInteger(raw.playerId)) {
    throw new Error(`${context} is incomplete.`);
  }
  return { playerId: raw.playerId, name };
}

function normalizeGame(raw) {
  const homeTeam = normalizeGameTeam(raw.homeTeam, `Game ${raw.id} home team`);
  const awayTeam = normalizeGameTeam(raw.awayTeam, `Game ${raw.id} away team`);
  return {
    id: raw.id,
    season: String(raw.season),
    gameType: raw.gameType,
    gameDate: raw.gameDate,
    startTimeUTC: raw.startTimeUTC,
    venue: localized(raw.venue),
    neutralSite: raw.neutralSite === true,
    state: raw.gameState ?? null,
    scheduleState: raw.gameScheduleState ?? null,
    homeTeam,
    awayTeam,
    period: raw.periodDescriptor?.number ?? null,
    lastPeriodType: raw.gameOutcome?.lastPeriodType ?? raw.periodDescriptor?.periodType ?? null,
    winningGoalie: normalizePersonRef(raw.winningGoalie, `Game ${raw.id} winning goalie`),
    winningGoalScorer: normalizePersonRef(
      raw.winningGoalScorer,
      `Game ${raw.id} winning goal scorer`,
    ),
  };
}

function gameSignature(game) {
  return JSON.stringify(game);
}

function normalizeSkaterStats(raw, { playerId, teamAbbrev, season }) {
  return {
    playerId,
    teamAbbrev,
    season,
    gameType: 2,
    gamesPlayed: raw.gamesPlayed,
    goals: raw.goals,
    assists: raw.assists,
    points: raw.points,
    plusMinus: raw.plusMinus,
    penaltyMinutes: raw.penaltyMinutes,
    powerPlayGoals: raw.powerPlayGoals,
    shorthandedGoals: raw.shorthandedGoals,
    gameWinningGoals: raw.gameWinningGoals,
    overtimeGoals: raw.overtimeGoals,
    shots: raw.shots,
    shootingPctg: raw.shootingPctg,
    avgTimeOnIcePerGame: raw.avgTimeOnIcePerGame,
    avgShiftsPerGame: raw.avgShiftsPerGame,
    faceoffWinPctg: raw.faceoffWinPctg,
  };
}

function normalizeGoalieStats(raw, { playerId, teamAbbrev, season }) {
  return {
    playerId,
    teamAbbrev,
    season,
    gameType: 2,
    gamesPlayed: raw.gamesPlayed,
    gamesStarted: raw.gamesStarted,
    wins: raw.wins,
    losses: raw.losses,
    overtimeLosses: raw.overtimeLosses,
    goalsAgainstAverage: raw.goalsAgainstAverage,
    savePercentage: raw.savePercentage,
    shotsAgainst: raw.shotsAgainst,
    saves: raw.saves,
    goalsAgainst: raw.goalsAgainst,
    shutouts: raw.shutouts,
    goals: raw.goals,
    assists: raw.assists,
    points: raw.points,
    penaltyMinutes: raw.penaltyMinutes,
    timeOnIce: raw.timeOnIce,
  };
}

function seasonStatsGamesPlayed(player) {
  const gamesPlayed = player.seasonStats?.gamesPlayed;
  return typeof gamesPlayed === 'number' && Number.isFinite(gamesPlayed) ? gamesPlayed : null;
}

function isBetterCanonicalPlayer(candidate, existing) {
  const candidateHasStats = candidate.seasonStats !== null;
  const existingHasStats = existing.seasonStats !== null;
  if (candidateHasStats !== existingHasStats) {
    return candidateHasStats;
  }
  if (candidateHasStats && existingHasStats) {
    const candidateGames = seasonStatsGamesPlayed(candidate) ?? Number.NEGATIVE_INFINITY;
    const existingGames = seasonStatsGamesPlayed(existing) ?? Number.NEGATIVE_INFINITY;
    if (candidateGames !== existingGames) {
      return candidateGames > existingGames;
    }
  }
  return candidate.teamAbbrev.localeCompare(existing.teamAbbrev) < 0;
}

function mergeCanonicalPlayer(existing, candidate) {
  const candidateWins = isBetterCanonicalPlayer(candidate, existing);
  const primary = candidateWins ? candidate : existing;
  const secondary = candidateWins ? existing : candidate;
  return {
    ...primary,
    sweaterNumber: primary.sweaterNumber ?? secondary.sweaterNumber,
    positionCode: primary.positionCode ?? secondary.positionCode,
    shootsCatches: primary.shootsCatches ?? secondary.shootsCatches,
    birthDate: primary.birthDate ?? secondary.birthDate,
    birthCity: primary.birthCity ?? secondary.birthCity,
    birthCountry: primary.birthCountry ?? secondary.birthCountry,
    heightInInches: primary.heightInInches ?? secondary.heightInInches,
    weightInPounds: primary.weightInPounds ?? secondary.weightInPounds,
    headshotUrl: primary.headshotUrl ?? secondary.headshotUrl,
  };
}

function preferCanonicalPlayer(existing, candidate) {
  if (!existing) {
    return candidate;
  }
  return mergeCanonicalPlayer(existing, candidate);
}

function addCanonicalPlayer(playersById, player) {
  playersById.set(
    player.id,
    preferCanonicalPlayer(playersById.get(player.id), player),
  );
}

function groupForSkaterPosition(positionCode) {
  return typeof positionCode === 'string' && positionCode.trim().toUpperCase() === 'D'
    ? 'defense'
    : 'forward';
}

function normalizePlayer(raw, group, { teamAbbrev, season, skaterStatsByPlayerId, goalieStatsByPlayerId }) {
  const playerId = Number.isInteger(raw.id) ? raw.id : raw.playerId;
  if (!Number.isInteger(playerId)) {
    throw new Error(`Player entry for ${teamAbbrev} is missing a player id.`);
  }
  const firstName = localized(raw.firstName) ?? '';
  const lastName = localized(raw.lastName) ?? '';
  const name = `${firstName} ${lastName}`.trim();
  if (!name) {
    throw new Error(`Player ${playerId} for ${teamAbbrev} is missing a name.`);
  }
  const initials = initialsFor(firstName, lastName, name);
  if (!initials) {
    throw new Error(`Player ${playerId} for ${teamAbbrev} is missing initials fallback.`);
  }
  const statsRaw =
    group === 'goalie' ? goalieStatsByPlayerId.get(playerId) : skaterStatsByPlayerId.get(playerId);
  const seasonStats = statsRaw
    ? group === 'goalie'
      ? normalizeGoalieStats(statsRaw, { playerId, teamAbbrev, season })
      : normalizeSkaterStats(statsRaw, { playerId, teamAbbrev, season })
    : null;
  const headshotUrl = raw.headshot || statsRaw?.headshot || null;

  return {
    id: playerId,
    name,
    firstName,
    lastName,
    initials,
    teamAbbrev,
    sweaterNumber: Number.isInteger(raw.sweaterNumber) ? raw.sweaterNumber : null,
    positionCode: raw.positionCode ?? null,
    positionGroup: group,
    shootsCatches: raw.shootsCatches ?? null,
    birthDate: raw.birthDate ?? null,
    birthCity: localized(raw.birthCity),
    birthCountry: raw.birthCountry ?? null,
    heightInInches: optionalNumber(raw.heightInInches),
    weightInPounds: optionalNumber(raw.weightInPounds),
    headshotUrl,
    active: true,
    seasonStats,
  };
}

export function normalizeLeagueData({
  season,
  defaultModel = DEFAULT_MODEL_ID,
  standingsPayload,
  teamPayloads,
  providerMetas = [],
  providerSnapshots = {},
  now = () => new Date(),
}) {
  const rawStandings = Array.isArray(standingsPayload?.standings)
    ? standingsPayload.standings
    : [];
  if (rawStandings.length === 0) {
    throw new Error('NHL standings response did not include any team rows.');
  }

  const standings = rawStandings.map(normalizeStandingsRow);
  const teamAbbrevs = standings.map((row) => row.teamAbbrev);
  const teamDataByAbbrev = new Map(teamPayloads.map((payload) => [payload.abbrev, payload]));

  const gameMap = new Map();
  const gameSignatures = new Map();
  const teamIds = new Map();
  const registerGameTeam = (team, gameId) => {
    if (team.id !== null) {
      const existingId = teamIds.get(team.abbrev);
      if (existingId !== undefined && existingId !== team.id) {
        throw new Error(
          `Team ${team.abbrev} has conflicting NHL ids ${existingId} and ${team.id} in game ${gameId}.`,
        );
      }
      teamIds.set(team.abbrev, team.id);
    }
  };

  for (const abbrev of teamAbbrevs) {
    const payload = teamDataByAbbrev.get(abbrev);
    if (!payload) {
      throw new Error(`Missing raw roster, schedule, and stats data for team ${abbrev}.`);
    }
    const games = Array.isArray(payload.schedule?.games) ? payload.schedule.games : [];
    for (const rawGame of games) {
      if (rawGame.gameType !== 2) {
        continue;
      }
      const game = normalizeGame(rawGame);
      registerGameTeam(game.homeTeam, game.id);
      registerGameTeam(game.awayTeam, game.id);
      const signature = gameSignature(game);
      if (gameMap.has(game.id)) {
        if (gameSignatures.get(game.id) !== signature) {
          throw new Error(`Conflicting duplicate game data for game ${game.id}.`);
        }
        continue;
      }
      gameMap.set(game.id, game);
      gameSignatures.set(game.id, signature);
    }
  }

  const games = [...gameMap.values()].sort(
    (left, right) =>
      String(left.startTimeUTC).localeCompare(String(right.startTimeUTC)) || left.id - right.id,
  );

  const teams = standings
    .map((row) => {
      const abbrev = row.teamAbbrev;
      const rawRow = rawStandings.find(
        (raw) => (localized(raw.teamAbbrev) ?? raw.teamAbbrev) === abbrev,
      );
      const colors = TEAM_COLORS[abbrev] ?? null;
      return {
        id: teamIds.get(abbrev) ?? null,
        abbrev,
        name: requiredText(rawRow?.teamName, `Team ${abbrev} name`),
        commonName: requiredText(rawRow?.teamCommonName, `Team ${abbrev} common name`),
        placeName: requiredText(rawRow?.placeName, `Team ${abbrev} place name`),
        conference: {
          abbrev: row.conferenceAbbrev,
          name: row.conferenceName,
        },
        division: {
          abbrev: row.divisionAbbrev,
          name: row.divisionName,
        },
        colors: colors ? { ...colors } : null,
        logos: {
          light: rawRow?.teamLogo ?? null,
          dark: rawRow?.teamLogoDark ?? null,
        },
      };
    })
    .sort((left, right) => left.abbrev.localeCompare(right.abbrev));

  const playersById = new Map();
  for (const abbrev of [...teamAbbrevs].sort()) {
    const payload = teamDataByAbbrev.get(abbrev);
    const roster = payload.roster ?? {};
    const skaterStatsByPlayerId = new Map(
      (payload.clubStats?.skaters ?? []).map((entry) => [entry.playerId, entry]),
    );
    const goalieStatsByPlayerId = new Map(
      (payload.clubStats?.goalies ?? []).map((entry) => [entry.playerId, entry]),
    );
    const groups = [
      { key: 'forwards', aliases: [], group: 'forward' },
      { key: 'defensemen', aliases: ['defenders'], group: 'defense' },
      { key: 'goalies', aliases: [], group: 'goalie' },
    ];

    const playerContext = {
      teamAbbrev: abbrev,
      season,
      skaterStatsByPlayerId,
      goalieStatsByPlayerId,
    };
    const handledPlayerIds = new Set();
    for (const { key, aliases, group } of groups) {
      const entries = roster[key] ?? aliases.map((alias) => roster[alias]).find(Array.isArray) ?? [];
      if (!Array.isArray(entries)) {
        throw new Error(`Roster ${key} for ${abbrev} must be an array.`);
      }
      for (const entry of entries) {
        const player = normalizePlayer(entry, group, playerContext);
        handledPlayerIds.add(player.id);
        addCanonicalPlayer(playersById, player);
      }
    }

    const addClubStatsPlayers = (entries, groupFor) => {
      for (const statsRaw of Array.isArray(entries) ? entries : []) {
        if (Number.isInteger(statsRaw?.playerId) && handledPlayerIds.has(statsRaw.playerId)) {
          continue;
        }
        const player = normalizePlayer(statsRaw, groupFor(statsRaw), playerContext);
        handledPlayerIds.add(player.id);
        addCanonicalPlayer(playersById, player);
      }
    };
    addClubStatsPlayers(payload.clubStats?.skaters, (statsRaw) =>
      groupForSkaterPosition(statsRaw?.positionCode),
    );
    addClubStatsPlayers(payload.clubStats?.goalies, () => 'goalie');
  }

  const players = [...playersById.values()].sort((left, right) =>
    left.name.localeCompare(right.name) || left.id - right.id,
  );
  const skaters = players
    .filter((player) => player.positionGroup !== 'goalie' && player.seasonStats)
    .map((player) => player.seasonStats);
  const goalies = players
    .filter((player) => player.positionGroup === 'goalie' && player.seasonStats)
    .map((player) => player.seasonStats);

  const snapshotDate =
    standings.find((row) => typeof row.date === 'string')?.date ??
    standingsPayload?.standingsDateTimeUtc?.slice(0, 10) ??
    null;

  const snapshot = {
    schemaVersion: 1,
    season,
    defaultModel,
    generatedAt: now().toISOString(),
    snapshotDate,
    teams,
    standings,
    games,
    players,
    skaters,
    goalies,
    providers: providerMetas,
    providerSnapshots,
    sources: {
      nhl: {
        name: 'NHL Web API',
        url: 'https://api-web.nhle.com',
        endpoints: [...NHL_ENDPOINT_TEMPLATES],
      },
      providers: providerMetas
        .filter((meta) => meta.status === 'available')
        .map((meta) => ({
          providerId: meta.providerId,
          name: meta.name,
          modelVersion: meta.modelVersion,
          syncedAt: meta.syncedAt,
          attribution: meta.attribution,
        })),
    },
    counts: {
      teams: teams.length,
      standings: standings.length,
      games: games.length,
      players: players.length,
      skaters: skaters.length,
      goalies: goalies.length,
      providersConfigured: providerMetas.length,
      providerSnapshots: Object.keys(providerSnapshots).length,
    },
  };

  return snapshot;
}
