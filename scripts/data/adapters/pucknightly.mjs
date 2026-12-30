import { XG_PROVIDER_DEFINITIONS } from '../../../src/lib/providerRegistry.mjs';
import { TEAM_COLORS } from '../team-colors.mjs';
import { createCache } from '../cache.mjs';

const PROVIDER_ID = 'pucknightly';
const OPEN_ENDPOINT = 'https://pucknightly.com/api/open';
const LICENSE_URL = 'https://pucknightly.com/data-license';
const EXPECTED_TEAM_COUNT = Object.keys(TEAM_COLORS).length;
const REQUIRED_PARTS = Object.freeze(['teams', 'skaters', 'goalies', 'games', 'shots']);
const OPTIONAL_PARTS = Object.freeze([
  'players',
  'team-games',
  'team-strength-splits',
  'team-score-states',
  'team-period-splits',
  'skater-games',
  'goalie-games',
  'xg-model',
]);
const ALLOWED_PARTS = new Set([...REQUIRED_PARTS, ...OPTIONAL_PARTS]);
const NOTE =
  'Puck Nightly open data is provided under CC BY 4.0 and covers the current season only. ' +
  'Shot-level records include unblocked shots only (blocked attempts and shootouts are excluded); ' +
  'values are Puck Nightly expected-goals calculations from public NHL feeds.';

const SHOT_OUTCOME_MAP = Object.freeze({
  goal: 'goal',
  'shot-on-goal': 'shot-on-goal',
  'missed-shot': 'miss',
  miss: 'miss',
});
const BLOCKED_EVENTS = new Set(['blocked-shot', 'blocked', 'block']);
const SHOOTOUT_PERIOD = 5;

const OPEN_TABLES = Object.freeze({
  teams: { name: 'teams', tableType: 'Team season metrics' },
  skaters: { name: 'skaters', tableType: 'Skater season stats' },
  goalies: { name: 'goalies', tableType: 'Goalie season stats' },
  games: { name: 'games', tableType: 'Game results and expected goals' },
  shots: { name: 'shots', tableType: 'Shot-level expected goals (unblocked shots)' },
  splits: { name: 'splits', tableType: 'Team strength/score/period splits' },
});

function adapterError(message) {
  return new Error(`Puck Nightly adapter: ${message}`);
}

function seasonInfo(season) {
  const raw = String(season ?? '').trim();
  const match = /^(\d{4})(\d{4})$/.exec(raw);
  if (!match || Number(match[2]) !== Number(match[1]) + 1) {
    throw adapterError(
      `invalid season "${season}". Use an eight-digit NHL season such as 20262027.`,
    );
  }
  return { season: raw };
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function readTeamAbbrev(value, context) {
  const abbrev = String(value ?? '').trim().toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(TEAM_COLORS, abbrev)) {
    throw adapterError(`${context}: unknown team abbreviation "${value ?? ''}".`);
  }
  return abbrev;
}

function readNumber(value, field, context, { required = false, min = null, integer = false } = {}) {
  if (value === null || value === undefined || value === '') {
    if (required) {
      throw adapterError(`${context}: missing required numeric field "${field}".`);
    }
    return null;
  }
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(number)) {
    throw adapterError(`${context}: field "${field}" must be numeric (found "${value}").`);
  }
  if (integer && !Number.isInteger(number)) {
    throw adapterError(`${context}: field "${field}" must be an integer (found "${value}").`);
  }
  if (min !== null && min !== undefined && number < min) {
    throw adapterError(
      `${context}: field "${field}" must be at least ${min} (found "${value}").`,
    );
  }
  return number;
}

function readOptionalNumber(value, field, context, options = {}) {
  return readNumber(value, field, context, { ...options, required: false });
}

function readBoolean(value, field, context, { required = false } = {}) {
  if (typeof value === 'boolean') {
    return value;
  }
  if (value === null || value === undefined) {
    if (required) {
      throw adapterError(`${context}: missing required boolean field "${field}".`);
    }
    return null;
  }
  throw adapterError(`${context}: field "${field}" must be a boolean (found "${value}").`);
}

function recordTableFields(tableType) {
  return {
    tableType,
    strengthState: 'all',
    scoreState: 'all',
    venue: 'both',
  };
}

function assertTeamCoverage(source, coveredTeams, label = 'rows') {
  const missing = Object.keys(TEAM_COLORS)
    .filter((abbrev) => !coveredTeams.has(abbrev))
    .sort();
  if (missing.length > 0) {
    throw adapterError(
      `${source}: missing ${label} for team(s) ${missing.join(', ')} (partial response or schema drift).`,
    );
  }
}

function assertApprovedUrl(url) {
  const parsed = new URL(url);
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== 'pucknightly.com' ||
    (parsed.port && parsed.port !== '443') ||
    parsed.pathname !== '/api/open'
  ) {
    throw adapterError(
      `refused unapproved request URL "${url}". Only https://pucknightly.com/api/open?part=<table> is allowed.`,
    );
  }
  const parts = parsed.searchParams.getAll('part');
  if (parts.length !== 1 || !ALLOWED_PARTS.has(parts[0])) {
    throw adapterError(
      `refused unapproved open-data part "${parts.join(',')}". Allowed parts: ${[...ALLOWED_PARTS].join(', ')}.`,
    );
  }
  if (parsed.searchParams.has('key')) {
    throw adapterError('refused a URL containing a key parameter.');
  }
  return url;
}

function openUrl(part) {
  if (!ALLOWED_PARTS.has(part)) {
    throw adapterError(`unapproved open-data part "${part}".`);
  }
  const url = `${OPEN_ENDPOINT}?${new URLSearchParams({ part }).toString()}`;
  return assertApprovedUrl(url);
}

function createLimitedFetch(fetchImpl, config) {
  const nowMs = config.nowMs ?? (() => Date.now());
  const perMinute = Math.max(
    1,
    isFiniteNumber(config.rateLimitPerMinute) && config.rateLimitPerMinute > 0
      ? config.rateLimitPerMinute
      : 60,
  );
  const maxConcurrent = Math.max(
    1,
    Math.floor(
      isFiniteNumber(config.concurrency) && config.concurrency > 0 ? config.concurrency : 1,
    ),
  );
  const timestamps = [];
  let active = 0;
  const waiters = [];

  function reserveSlot() {
    const now = nowMs();
    while (timestamps.length > 0 && now - timestamps[0] >= 60 * 1000) {
      timestamps.shift();
    }
    if (timestamps.length >= perMinute) {
      throw adapterError(
        `configured rate limit reached (${perMinute} requests per minute); reuse the cache or retry later.`,
      );
    }
    timestamps.push(now);
  }

  async function acquire() {
    while (active >= maxConcurrent) {
      await new Promise((resolve) => waiters.push(resolve));
    }
    active += 1;
  }

  function release() {
    active -= 1;
    if (waiters.length > 0 && active < maxConcurrent) {
      waiters.shift()();
    }
  }

  return async function limitedFetch(url, init) {
    await acquire();
    try {
      reserveSlot();
      let response;
      try {
        response = await fetchImpl(url, { ...init, redirect: 'error' });
      } catch (error) {
        if (/redirect/i.test(String(error?.message ?? ''))) {
          throw adapterError(`redirect from ${url} was blocked; only approved open-data URLs are allowed.`);
        }
        throw error;
      }
      if (response?.url) {
        try {
          const finalUrl = new URL(response.url);
          if (finalUrl.hostname !== 'pucknightly.com' || finalUrl.pathname !== '/api/open') {
            throw adapterError(`response from unapproved URL "${response.url}" was blocked.`);
          }
        } catch (error) {
          if (error?.message?.startsWith('Puck Nightly adapter:')) {
            throw error;
          }
        }
      }
      return response;
    } finally {
      release();
    }
  };
}

async function fetchPart(cache, part, info, state, logger, { required }) {
  const url = openUrl(part);
  let payload;
  try {
    payload = await cache.fetchJson(url);
  } catch (error) {
    if (!required) {
      logger.warn?.(`Optional Puck Nightly part "${part}" unavailable: ${error.message}`);
      return null;
    }
    throw error;
  }
  if (!isObject(payload)) {
    throw adapterError(`part "${part}": response must be a JSON object.`);
  }
  if (!Object.prototype.hasOwnProperty.call(payload, 'data')) {
    throw adapterError(`part "${part}": response is missing data.`);
  }
  if (payload.part !== undefined && payload.part !== part) {
    throw adapterError(`part "${part}": response is for part "${payload.part}".`);
  }
  if (payload.season === undefined || payload.season === null || String(payload.season) !== info.season) {
    throw adapterError(
      `part "${part}": payload season "${payload.season ?? ''}" does not match requested season ${info.season} (current season only).`,
    );
  }
  const modelVersion = isNonEmptyString(payload.model_version)
    ? payload.model_version.trim()
    : null;
  if (!modelVersion) {
    throw adapterError(`part "${part}": response is missing model_version.`);
  }
  const dataAsOfRaw = payload.data_as_of ?? payload.dataAsOf;
  if (!isNonEmptyString(dataAsOfRaw) || Number.isNaN(Date.parse(dataAsOfRaw))) {
    throw adapterError(`part "${part}": response is missing a valid data_as_of timestamp.`);
  }
  if (payload.license !== undefined && payload.license !== null) {
    if (!isNonEmptyString(payload.license) || !/CC BY 4\.0/i.test(payload.license)) {
      throw adapterError(`part "${part}": unexpected license "${payload.license}" (expected CC BY 4.0).`);
    }
  }
  if (required && !Array.isArray(payload.data)) {
    throw adapterError(`part "${part}": data must be an array.`);
  }
  if (state.modelVersion === null) {
    state.modelVersion = modelVersion;
  } else if (state.modelVersion !== modelVersion) {
    throw adapterError(
      `part "${part}": model_version "${modelVersion}" differs from earlier "${state.modelVersion}".`,
    );
  }
  const dataAsOf = dataAsOfRaw.trim();
  if (state.dataAsOf === null || Date.parse(dataAsOf) > Date.parse(state.dataAsOf)) {
    state.dataAsOf = dataAsOf;
  }
  const payloadXgModel = payload.point_in_time?.model_versions?.xg;
  if (isNonEmptyString(payloadXgModel) && state.xgModelVersion === null) {
    state.xgModelVersion = payloadXgModel.trim();
  }
  return payload.data;
}

function parsePlayerDirectory(rows) {
  const map = new Map();
  if (!rows) {
    return map;
  }
  rows.forEach((row, index) => {
    const context = `players row ${index + 1}`;
    if (!isObject(row)) {
      throw adapterError(`${context}: row must be an object.`);
    }
    const playerId = readNumber(row.player_id, 'player_id', context, {
      required: true,
      min: 1,
      integer: true,
    });
    if (map.has(playerId)) {
      throw adapterError(`${context}: duplicates player_id ${playerId}.`);
    }
    map.set(playerId, {
      playerId,
      name: isNonEmptyString(row.name) ? row.name.trim() : null,
      position: isNonEmptyString(row.position) ? row.position.trim() : null,
      team: isNonEmptyString(row.team) ? row.team.trim().toUpperCase() : null,
      active: typeof row.active === 'boolean' ? row.active : null,
    });
  });
  return map;
}

function parseTeams(rows) {
  const source = 'teams';
  const records = [];
  const covered = new Set();
  rows.forEach((row, index) => {
    const context = `Puck Nightly ${source} row ${index + 1}`;
    if (!isObject(row)) {
      throw adapterError(`${context}: row must be an object.`);
    }
    const teamAbbrev = readTeamAbbrev(row.team, context);
    if (covered.has(teamAbbrev)) {
      throw adapterError(`${context}: duplicates team "${teamAbbrev}".`);
    }
    covered.add(teamAbbrev);
    const xgShare = readNumber(row.xg_share, 'xg_share', context, {
      required: true,
      min: 0,
    });
    const record = {
      teamAbbrev,
      xgFor: readNumber(row.xgf, 'xgf', context, { required: true, min: 0 }),
      xgAgainst: readNumber(row.xga, 'xga', context, { required: true, min: 0 }),
      xgShare,
      xgPct: Number((xgShare * 100).toFixed(2)),
      goalsFor: readNumber(row.gf, 'gf', context, { required: true, min: 0 }),
      goalsAgainst: readNumber(row.ga, 'ga', context, { required: true, min: 0 }),
      gamesPlayed: readNumber(row.gp, 'gp', context, { required: true, min: 0, integer: true }),
      shotsOnGoal: readNumber(row.shots_for, 'shots_for', context, { required: true, min: 0 }),
      ...recordTableFields(OPEN_TABLES.teams.tableType),
    };
    const optionalFields = [
      ['shots_for', 'shotsFor', { min: 0 }],
      ['shots_against', 'shotsAgainst', { min: 0 }],
      ['xgf_5v5', 'xgFor5v5', { min: 0 }],
      ['xga_5v5', 'xgAgainst5v5', { min: 0 }],
      ['cf_5v5', 'corsiFor5v5', { min: 0 }],
      ['ca_5v5', 'corsiAgainst5v5', { min: 0 }],
      ['w', 'wins', { min: 0 }],
      ['l', 'losses', { min: 0 }],
      ['otl', 'otLosses', { min: 0 }],
      ['pts', 'points', { min: 0 }],
      ['goals_minus_xg', 'goalsAboveExpected', {}],
    ];
    for (const [field, key, options] of optionalFields) {
      const value = readOptionalNumber(row[field], field, context, options);
      if (value !== null) {
        record[key] = value;
      }
    }
    records.push(record);
  });
  assertTeamCoverage(source, covered);
  if (records.length !== EXPECTED_TEAM_COUNT) {
    throw adapterError(
      `${source}: expected ${EXPECTED_TEAM_COUNT} team rows, found ${records.length}.`,
    );
  }
  return records.sort((left, right) => left.teamAbbrev.localeCompare(right.teamAbbrev));
}

function parseSkaters(rows, players) {
  const source = 'skaters';
  const records = [];
  const covered = new Set();
  const seenIds = new Set();
  rows.forEach((row, index) => {
    const context = `Puck Nightly ${source} row ${index + 1}`;
    if (!isObject(row)) {
      throw adapterError(`${context}: row must be an object.`);
    }
    const playerId = readNumber(row.player_id, 'player_id', context, {
      required: true,
      min: 1,
      integer: true,
    });
    if (seenIds.has(playerId)) {
      throw adapterError(`${context}: duplicates player_id ${playerId}.`);
    }
    seenIds.add(playerId);
    const directoryEntry = players.get(playerId);
    const teamAbbrev = readTeamAbbrev(row.team ?? directoryEntry?.team, context);
    covered.add(teamAbbrev);
    const gamesPlayed = readNumber(row.gp, 'gp', context, {
      required: true,
      min: 0,
      integer: true,
    });
    const toiPerGameSeconds = readOptionalNumber(
      row.toi_per_game_sec,
      'toi_per_game_sec',
      context,
      { min: 0 },
    );
    const record = {
      playerId,
      teamAbbrev,
      xg: readNumber(row.ixg, 'ixg', context, { required: true, min: 0 }),
      goals: readNumber(row.goals, 'goals', context, { required: true, min: 0 }),
      gamesPlayed,
      ...recordTableFields(OPEN_TABLES.skaters.tableType),
    };
    const playerName = isNonEmptyString(row.name) ? row.name.trim() : directoryEntry?.name;
    if (playerName) {
      record.playerName = playerName;
    }
    const position = isNonEmptyString(row.position) ? row.position.trim() : directoryEntry?.position;
    if (position) {
      record.position = position;
    }
    if (toiPerGameSeconds !== null) {
      record.toiPerGameSeconds = toiPerGameSeconds;
      record.toiSeconds = Math.round(toiPerGameSeconds * gamesPlayed);
    }
    const optionalFields = [
      ['assists', 'assists', { min: 0 }],
      ['points', 'points', { min: 0 }],
      ['shots', 'shotsOnGoal', { min: 0 }],
      ['goals_minus_ixg', 'goalsAboveExpected', {}],
      ['pp_goals', 'powerPlayGoals', { min: 0 }],
      ['hits', 'hits', { min: 0 }],
      ['blocks', 'blocks', { min: 0 }],
      ['pim', 'penaltyMinutes', { min: 0 }],
      ['plus_minus', 'plusMinus', {}],
    ];
    for (const [field, key, options] of optionalFields) {
      const value = readOptionalNumber(row[field], field, context, options);
      if (value !== null) {
        record[key] = value;
      }
    }
    records.push(record);
  });
  assertTeamCoverage(source, covered, 'skater rows');
  if (records.length === 0) {
    throw adapterError(`${source}: no skater rows found for the current season.`);
  }
  return records.sort((left, right) => left.playerId - right.playerId);
}

function parseGoalies(rows, players) {
  const source = 'goalies';
  const records = [];
  const covered = new Set();
  const seenIds = new Set();
  rows.forEach((row, index) => {
    const context = `Puck Nightly ${source} row ${index + 1}`;
    if (!isObject(row)) {
      throw adapterError(`${context}: row must be an object.`);
    }
    const playerId = readNumber(row.player_id, 'player_id', context, {
      required: true,
      min: 1,
      integer: true,
    });
    if (seenIds.has(playerId)) {
      throw adapterError(`${context}: duplicates player_id ${playerId}.`);
    }
    seenIds.add(playerId);
    const directoryEntry = players.get(playerId);
    const teamAbbrev = readTeamAbbrev(row.team ?? directoryEntry?.team, context);
    covered.add(teamAbbrev);
    const xg = readNumber(row.xga, 'xga', context, { required: true, min: 0 });
    const record = {
      playerId,
      teamAbbrev,
      xg,
      xgAgainst: xg,
      goals: readNumber(row.goals_against, 'goals_against', context, {
        required: true,
        min: 0,
      }),
      shotsOnGoal: readNumber(row.shots_against, 'shots_against', context, {
        required: true,
        min: 0,
      }),
      gamesPlayed: readNumber(row.gp, 'gp', context, { required: true, min: 0, integer: true }),
      gsax: readNumber(row.gsax, 'gsax', context, { required: true }),
      ...recordTableFields(OPEN_TABLES.goalies.tableType),
    };
    const playerName = isNonEmptyString(row.name) ? row.name.trim() : directoryEntry?.name;
    if (playerName) {
      record.playerName = playerName;
    }
    const position = isNonEmptyString(row.position)
      ? row.position.trim()
      : directoryEntry?.position ?? 'G';
    if (position) {
      record.position = position;
    }
    const optionalFields = [
      ['saves', 'saves', { min: 0 }],
      ['save_pct', 'savePct', { min: 0 }],
      ['wins', 'wins', { min: 0 }],
    ];
    for (const [field, key, options] of optionalFields) {
      const value = readOptionalNumber(row[field], field, context, options);
      if (value !== null) {
        record[key] = value;
      }
    }
    records.push(record);
  });
  assertTeamCoverage(source, covered, 'goalie rows');
  if (records.length === 0) {
    throw adapterError(`${source}: no goalie rows found for the current season.`);
  }
  return records.sort((left, right) => left.playerId - right.playerId);
}

function parseGames(rows) {
  const source = 'games';
  const games = [];
  const gameById = new Map();
  const covered = new Set();
  rows.forEach((row, index) => {
    const context = `Puck Nightly ${source} row ${index + 1}`;
    if (!isObject(row)) {
      throw adapterError(`${context}: row must be an object.`);
    }
    if (row.game_type !== undefined && row.game_type !== null && Number(row.game_type) !== 2) {
      return;
    }
    const gameId = readNumber(row.game_id, 'game_id', context, {
      required: true,
      min: 1,
      integer: true,
    });
    if (gameById.has(gameId)) {
      throw adapterError(`${context}: duplicates game_id ${gameId}.`);
    }
    const away = readTeamAbbrev(row.away, `${context} away`);
    const home = readTeamAbbrev(row.home, `${context} home`);
    if (away === home) {
      throw adapterError(`${context}: home and away cannot both be ${home}.`);
    }
    covered.add(away);
    covered.add(home);
    const record = {
      gameId,
      awayTeamAbbrev: away,
      homeTeamAbbrev: home,
      xgAway: readNumber(row.away_xg, 'away_xg', context, { required: true, min: 0 }),
      xgHome: readNumber(row.home_xg, 'home_xg', context, { required: true, min: 0 }),
      goalsAway: readNumber(row.away_score, 'away_score', context, { required: true, min: 0 }),
      goalsHome: readNumber(row.home_score, 'home_score', context, { required: true, min: 0 }),
      shotsOnGoalAway: readNumber(row.away_sog, 'away_sog', context, { required: true, min: 0 }),
      shotsOnGoalHome: readNumber(row.home_sog, 'home_sog', context, { required: true, min: 0 }),
      ...recordTableFields(OPEN_TABLES.games.tableType),
    };
    const gameDate = isNonEmptyString(row.date) ? row.date.trim() : null;
    if (gameDate) {
      record.gameDate = gameDate;
    }
    if (isNonEmptyString(row.ending)) {
      record.ending = row.ending.trim();
    }
    games.push(record);
    gameById.set(gameId, record);
  });
  assertTeamCoverage(source, covered, 'game rows');
  if (games.length === 0) {
    throw adapterError(`${source}: no regular-season games found for the current season.`);
  }
  games.sort((left, right) => left.gameId - right.gameId);
  return { games, gameById };
}

function parseTeamGames(rows, gameById) {
  if (!rows) {
    return;
  }
  const sidesSeen = new Set();
  const coveredTeams = new Set();
  rows.forEach((row, index) => {
    const context = `Puck Nightly team-games row ${index + 1}`;
    if (!isObject(row)) {
      throw adapterError(`${context}: row must be an object.`);
    }
    if (row.game_type !== undefined && row.game_type !== null && Number(row.game_type) !== 2) {
      return;
    }
    const gameId = readNumber(row.game_id, 'game_id', context, {
      required: true,
      min: 1,
      integer: true,
    });
    const game = gameById.get(gameId);
    if (!game) {
      throw adapterError(`${context}: game_id ${gameId} is missing from the regular-season games table.`);
    }
    const teamAbbrev = readTeamAbbrev(row.team, context);
    if (teamAbbrev !== game.homeTeamAbbrev && teamAbbrev !== game.awayTeamAbbrev) {
      throw adapterError(`${context}: team "${teamAbbrev}" does not belong to game ${gameId}.`);
    }
    const home = readBoolean(row.home, 'home', context, { required: true });
    if (home !== (teamAbbrev === game.homeTeamAbbrev)) {
      throw adapterError(`${context}: home flag disagrees with team "${teamAbbrev}" in game ${gameId}.`);
    }
    const sideKey = `${gameId}:${teamAbbrev}`;
    if (sidesSeen.has(sideKey)) {
      throw adapterError(`${context}: duplicates team-game row for game ${gameId} team ${teamAbbrev}.`);
    }
    sidesSeen.add(sideKey);
    coveredTeams.add(teamAbbrev);
    const prefix = home ? 'Home' : 'Away';
    const mapping = [
      ['attempts_for', `attempts${prefix}`, { min: 0 }],
      ['attempts_against', `attemptsAgainst${prefix}`, { min: 0 }],
      ['xgf_5v5', `xgFor5v5${prefix}`, { min: 0 }],
      ['xga_5v5', `xgAgainst5v5${prefix}`, { min: 0 }],
      ['xg_share', `xgShare${prefix}`, { min: 0 }],
      ['goals_for_5v5', `goalsFor5v5${prefix}`, { min: 0 }],
      ['goals_against_5v5', `goalsAgainst5v5${prefix}`, { min: 0 }],
      ['hits', `hits${prefix}`, { min: 0 }],
      ['blocked_shots', `blockedShots${prefix}`, { min: 0 }],
      ['penalty_minutes', `penaltyMinutes${prefix}`, { min: 0 }],
    ];
    for (const [field, key, options] of mapping) {
      const value = readOptionalNumber(row[field], field, context, options);
      if (value !== null) {
        game[key] = value;
      }
    }
  });
  assertTeamCoverage('team-games', coveredTeams, 'team-game rows');
  if (sidesSeen.size !== gameById.size * 2) {
    throw adapterError(
      `team-games: expected ${gameById.size * 2} team-game rows for ${gameById.size} games, found ${sidesSeen.size}.`,
    );
  }
}

function attachPlayerGameLogs(rows, teamsByAbbrev, recordsByPlayer, gameById, { source, playerType }) {
  if (!rows) {
    return;
  }
  const logsByPlayer = new Map();
  rows.forEach((row, index) => {
    const context = `Puck Nightly ${source} row ${index + 1}`;
    if (!isObject(row)) {
      throw adapterError(`${context}: row must be an object.`);
    }
    if (row.game_type !== undefined && row.game_type !== null && Number(row.game_type) !== 2) {
      return;
    }
    const playerId = readNumber(row.player_id, 'player_id', context, {
      required: true,
      min: 1,
      integer: true,
    });
    const record = recordsByPlayer.get(playerId);
    if (!record) {
      return;
    }
    const gameId = readNumber(row.game_id, 'game_id', context, {
      required: true,
      min: 1,
      integer: true,
    });
    if (gameById && !gameById.has(gameId)) {
      throw adapterError(`${context}: game_id ${gameId} is missing from the regular-season games table.`);
    }
    const teamAbbrev = readTeamAbbrev(row.team ?? record.teamAbbrev, context);
    if (!teamsByAbbrev.has(teamAbbrev)) {
      throw adapterError(`${context}: team "${teamAbbrev}" is missing from the teams table.`);
    }
    const entry = {
      gameId,
      gameDate: isNonEmptyString(row.date) ? row.date.trim() : null,
      teamAbbrev,
      opponentTeamAbbrev: isNonEmptyString(row.opponent)
        ? row.opponent.trim().toUpperCase()
        : null,
      home: readBoolean(row.home, 'home', context),
    };
    if (playerType === 'goalie') {
      entry.started = readBoolean(row.started, 'started', context);
      entry.decision = isNonEmptyString(row.decision) ? row.decision.trim() : null;
    }
    const numericFields =
      playerType === 'skater'
        ? [
            ['goals', 'goals', { min: 0 }],
            ['assists', 'assists', { min: 0 }],
            ['points', 'points', { min: 0 }],
            ['shots', 'shotsOnGoal', { min: 0 }],
            ['unblocked_attempts', 'attempts', { min: 0 }],
            ['ixg', 'xg', { min: 0 }],
            ['plus_minus', 'plusMinus', {}],
            ['pim', 'penaltyMinutes', { min: 0 }],
            ['hits', 'hits', { min: 0 }],
            ['blocks', 'blocks', { min: 0 }],
            ['giveaways', 'giveaways', { min: 0 }],
            ['takeaways', 'takeaways', { min: 0 }],
            ['pp_goals', 'powerPlayGoals', { min: 0 }],
            ['shifts', 'shifts', { min: 0 }],
            ['toi_sec', 'toiSeconds', { min: 0 }],
            ['faceoff_pct', 'faceoffPct', { min: 0 }],
          ]
        : [
            ['toi_sec', 'toiSeconds', { min: 0 }],
            ['shots_against', 'shotsAgainst', { min: 0 }],
            ['saves', 'saves', { min: 0 }],
            ['goals_against', 'goalsAgainst', { min: 0 }],
            ['save_pct', 'savePct', { min: 0 }],
            ['unblocked_shots_faced', 'unblockedShotsFaced', { min: 0 }],
            ['xga', 'xgAgainst', { min: 0 }],
            ['gsax', 'gsax', {}],
          ];
    for (const [field, key, options] of numericFields) {
      const value = readOptionalNumber(row[field], field, context, options);
      if (value !== null) {
        entry[key] = value;
      }
    }
    const entries = logsByPlayer.get(playerId) ?? [];
    entries.push(entry);
    logsByPlayer.set(playerId, entries);
  });
  for (const [playerId, entries] of logsByPlayer) {
    const record = recordsByPlayer.get(playerId);
    if (!record) {
      continue;
    }
    entries.sort((left, right) => left.gameId - right.gameId);
    record.gameLog = entries;
  }
}

function attachSkaterGameLogs(rows, teamsByAbbrev, skaters, gameById) {
  attachPlayerGameLogs(rows, teamsByAbbrev, new Map(skaters.map((record) => [record.playerId, record])), gameById, {
    source: 'skater-games',
    playerType: 'skater',
  });
}

function attachGoalieGameLogs(rows, teamsByAbbrev, goalies, gameById) {
  attachPlayerGameLogs(rows, teamsByAbbrev, new Map(goalies.map((record) => [record.playerId, record])), gameById, {
    source: 'goalie-games',
    playerType: 'goalie',
  });
}

function attachSplitRows(rows, teamsByAbbrev) {
  if (!rows) {
    return;
  }
  rows.forEach((row, index) => {
    const context = `Puck Nightly team-strength-splits row ${index + 1}`;
    if (!isObject(row)) {
      throw adapterError(`${context}: row must be an object.`);
    }
    const teamAbbrev = readTeamAbbrev(row.team, context);
    const team = teamsByAbbrev.get(teamAbbrev);
    if (!team) {
      throw adapterError(`${context}: team "${teamAbbrev}" is missing from the teams table.`);
    }
    const state = isNonEmptyString(row.state) ? row.state.trim() : null;
    if (!state) {
      throw adapterError(`${context}: missing required field "state".`);
    }
    if (team.situations?.[state]) {
      throw adapterError(`${context}: duplicates state "${state}" for team ${teamAbbrev}.`);
    }
    const entry = {};
    const fields = [
      ['minutes_approx', 'minutesApprox', { min: 0 }],
      ['attempts_for', 'attemptsFor', { min: 0 }],
      ['shots_for', 'shotsFor', { min: 0 }],
      ['goals_for', 'goalsFor', { min: 0 }],
      ['xgf', 'xgFor', { min: 0 }],
      ['attempts_against', 'attemptsAgainst', { min: 0 }],
      ['shots_against', 'shotsAgainst', { min: 0 }],
      ['goals_against', 'goalsAgainst', { min: 0 }],
      ['xga', 'xgAgainst', { min: 0 }],
      ['xg_share', 'xgShare', { min: 0 }],
      ['xgf_per_60', 'xgForPer60', { min: 0 }],
      ['xga_per_60', 'xgAgainstPer60', { min: 0 }],
    ];
    for (const [field, key, options] of fields) {
      const value = readOptionalNumber(row[field], field, context, options);
      if (value !== null) {
        entry[key] = value;
      }
    }
    team.situations = { ...(team.situations ?? {}), [state]: entry };
  });
}

function attachScoreStateRows(rows, teamsByAbbrev) {
  if (!rows) {
    return;
  }
  rows.forEach((row, index) => {
    const context = `Puck Nightly team-score-states row ${index + 1}`;
    if (!isObject(row)) {
      throw adapterError(`${context}: row must be an object.`);
    }
    const teamAbbrev = readTeamAbbrev(row.team, context);
    const team = teamsByAbbrev.get(teamAbbrev);
    if (!team) {
      throw adapterError(`${context}: team "${teamAbbrev}" is missing from the teams table.`);
    }
    const scoreState = isNonEmptyString(row.score_state) ? row.score_state.trim() : null;
    if (!scoreState) {
      throw adapterError(`${context}: missing required field "score_state".`);
    }
    if (team.scoreStates?.[scoreState]) {
      throw adapterError(`${context}: duplicates score_state "${scoreState}" for team ${teamAbbrev}.`);
    }
    const entry = {};
    const fields = [
      ['attempts_for_5v5', 'attemptsFor5v5', { min: 0 }],
      ['shots_for_5v5', 'shotsFor5v5', { min: 0 }],
      ['goals_for_5v5', 'goalsFor5v5', { min: 0 }],
      ['xgf_5v5', 'xgFor5v5', { min: 0 }],
      ['attempts_against_5v5', 'attemptsAgainst5v5', { min: 0 }],
      ['shots_against_5v5', 'shotsAgainst5v5', { min: 0 }],
      ['goals_against_5v5', 'goalsAgainst5v5', { min: 0 }],
      ['xga_5v5', 'xgAgainst5v5', { min: 0 }],
      ['attempt_share', 'attemptShare', { min: 0 }],
      ['xg_share', 'xgShare', { min: 0 }],
    ];
    for (const [field, key, options] of fields) {
      const value = readOptionalNumber(row[field], field, context, options);
      if (value !== null) {
        entry[key] = value;
      }
    }
    team.scoreStates = { ...(team.scoreStates ?? {}), [scoreState]: entry };
  });
}

function attachPeriodSplitRows(rows, teamsByAbbrev) {
  if (!rows) {
    return;
  }
  rows.forEach((row, index) => {
    const context = `Puck Nightly team-period-splits row ${index + 1}`;
    if (!isObject(row)) {
      throw adapterError(`${context}: row must be an object.`);
    }
    const teamAbbrev = readTeamAbbrev(row.team, context);
    const team = teamsByAbbrev.get(teamAbbrev);
    if (!team) {
      throw adapterError(`${context}: team "${teamAbbrev}" is missing from the teams table.`);
    }
    const period = isNonEmptyString(row.period) ? row.period.trim() : null;
    if (!period) {
      throw adapterError(`${context}: missing required field "period".`);
    }
    if (team.periods?.[period]) {
      throw adapterError(`${context}: duplicates period "${period}" for team ${teamAbbrev}.`);
    }
    const entry = {};
    const fields = [
      ['goals_for', 'goalsFor', { min: 0 }],
      ['goals_against', 'goalsAgainst', { min: 0 }],
      ['goal_diff', 'goalDiff', {}],
      ['shots_for', 'shotsFor', { min: 0 }],
      ['shots_against', 'shotsAgainst', { min: 0 }],
      ['attempts_for', 'attemptsFor', { min: 0 }],
      ['attempts_against', 'attemptsAgainst', { min: 0 }],
      ['xgf', 'xgFor', { min: 0 }],
      ['xga', 'xgAgainst', { min: 0 }],
      ['xg_share', 'xgShare', { min: 0 }],
    ];
    for (const [field, key, options] of fields) {
      const value = readOptionalNumber(row[field], field, context, options);
      if (value !== null) {
        entry[key] = value;
      }
    }
    team.periods = { ...(team.periods ?? {}), [period]: entry };
  });
}

function shotSituation(strength) {
  if (strength === '5v5') {
    return '5on5';
  }
  if (strength === '5v4') {
    return '5on4';
  }
  if (strength === '4v5') {
    return '4on5';
  }
  return 'other';
}

function parseShots(rows, { gameById, teamsByAbbrev, logger }) {
  const source = 'shots';
  const shots = [];
  const coveredTeams = new Set();
  const seenShotKeys = new Set();
  const skippedMissingGames = new Map();
  rows.forEach((row, index) => {
    const context = `Puck Nightly ${source} row ${index + 1}`;
    if (!isObject(row)) {
      throw adapterError(`${context}: row must be an object.`);
    }
    const rawEvent = isNonEmptyString(row.event) ? row.event.trim().toLowerCase() : '';
    if (BLOCKED_EVENTS.has(rawEvent)) {
      // Puck Nightly publishes unblocked shots only; omit blocked rows without inventing xG.
      return;
    }
    const outcome = SHOT_OUTCOME_MAP[rawEvent];
    if (!outcome) {
      throw adapterError(`${context}: unsupported shot event "${row.event}".`);
    }
    const period = readNumber(row.period, 'period', context, {
      required: true,
      min: 1,
      integer: true,
    });
    if (period >= SHOOTOUT_PERIOD) {
      // Shootouts are excluded from shot-level open data.
      return;
    }
    const gameId = readNumber(row.game_id, 'game_id', context, {
      required: true,
      min: 1,
      integer: true,
    });
    const game = gameById.get(gameId);
    if (!game) {
      skippedMissingGames.set(gameId, (skippedMissingGames.get(gameId) ?? 0) + 1);
      return;
    }
    const teamAbbrev = readTeamAbbrev(row.team, context);
    if (teamAbbrev !== game.homeTeamAbbrev && teamAbbrev !== game.awayTeamAbbrev) {
      throw adapterError(`${context}: team "${teamAbbrev}" does not belong to game ${gameId}.`);
    }
    const opponentTeamAbbrev =
      teamAbbrev === game.homeTeamAbbrev ? game.awayTeamAbbrev : game.homeTeamAbbrev;
    const shotId = readNumber(row.event_id, 'event_id', context, {
      required: true,
      min: 0,
      integer: true,
    });
    const shotKey = `${gameId}:${shotId}`;
    if (seenShotKeys.has(shotKey)) {
      throw adapterError(`${context}: duplicates event_id ${shotId} in game ${gameId}.`);
    }
    seenShotKeys.add(shotKey);
    const eventGoal = outcome === 'goal';
    const goal = readBoolean(row.goal, 'goal', context, { required: true });
    if (goal !== eventGoal) {
      throw adapterError(`${context}: field "goal" (${row.goal}) disagrees with event "${row.event}".`);
    }
    const emptyNet = readBoolean(row.empty_net, 'empty_net', context, { required: true });
    const goalieId = readOptionalNumber(row.goalie_id, 'goalie_id', context, {
      min: 1,
      integer: true,
    });
    const shooterId = readNumber(row.shooter_id, 'shooter_id', context, {
      required: true,
      min: 1,
      integer: true,
    });
    const strength = isNonEmptyString(row.strength) ? row.strength.trim() : null;
    if (!strength) {
      throw adapterError(`${context}: missing required field "strength".`);
    }
    const shotType = row.shot_type === null || row.shot_type === undefined
      ? null
      : String(row.shot_type).trim() || null;
    const x = readNumber(row.x, 'x', context, { required: true });
    const y = readNumber(row.y, 'y', context, { required: true });
    const distanceFeet = readNumber(row.distance_ft, 'distance_ft', context, {
      required: true,
      min: 0,
    });
    const shot = {
      shotId,
      gameId,
      teamAbbrev,
      opponentTeamAbbrev,
      playerId: shooterId,
      timeSeconds: readNumber(row.game_seconds, 'game_seconds', context, {
        required: true,
        min: 0,
        integer: true,
      }),
      xg: readNumber(row.xg, 'xg', context, { required: true, min: 0 }),
      distanceFeet,
      xCord: x,
      yCord: y,
      period,
      onGoal: outcome !== 'miss',
      goal,
      outcome,
      shotType,
      strength,
      situation: shotSituation(strength),
      emptyNet,
      goalieInNet: !emptyNet && goalieId !== null,
      ...recordTableFields(OPEN_TABLES.shots.tableType),
    };
    if (goalieId !== null) {
      shot.goalieId = goalieId;
    }
    shots.push(shot);
    coveredTeams.add(teamAbbrev);
  });
  if (skippedMissingGames.size > 0) {
    const details = [...skippedMissingGames.entries()]
      .sort(([left], [right]) => left - right)
      .map(([missingGameId, count]) => `${missingGameId}${count > 1 ? ` (${count} rows)` : ''}`)
      .join(', ');
    const skippedRows = [...skippedMissingGames.values()].reduce((sum, count) => sum + count, 0);
    const message = `Puck Nightly shots: skipped ${skippedRows} shot row${
      skippedRows === 1 ? '' : 's'
    } referencing ${
      skippedRows === 1 ? 'a game_id' : 'game_ids'
    } missing from the games table: ${details}.`;
    logger.warn?.(
      process.env.GITHUB_ACTIONS === 'true'
        ? `::warning title=Puck Nightly skipped shots::${message}`
        : message,
    );
  }
  assertTeamCoverage(source, coveredTeams, 'shot rows');
  if (shots.length === 0) {
    throw adapterError(`${source}: no unblocked shot rows found for the current season.`);
  }
  const gamesWithShots = new Set(shots.map((shot) => shot.gameId));
  const gamesWithoutShots = [...gameById.keys()]
    .filter((gameId) => !gamesWithShots.has(gameId))
    .sort((left, right) => left - right);
  if (gamesWithoutShots.length > 0) {
    throw adapterError(
      `${source}: no unblocked shot rows for game(s) ${gamesWithoutShots.join(', ')} in the current season.`,
    );
  }
  return shots.sort((left, right) => {
    if (left.gameId !== right.gameId) {
      return left.gameId - right.gameId;
    }
    return (left.shotId ?? 0) - (right.shotId ?? 0);
  });
}

function buildTableContext(fetchedParts, state, xgModelVersion) {
  const fetched = new Set(fetchedParts);
  const tableSettings = {
    license: 'CC BY 4.0',
    licenseUrl: LICENSE_URL,
    coverage: 'current season only',
    source: 'Puck Nightly open data',
    modelVersion: state.modelVersion,
    dataAsOf: state.dataAsOf,
    parts: fetchedParts.join(','),
  };
  if (xgModelVersion) {
    tableSettings.xgModelVersion = xgModelVersion;
  }
  const tables = {};
  const addTable = (key, part, tableType, path = `/api/open?part=${part}`) => {
    tables[key] = {
      tableType,
      path,
      strengthState: 'all',
      scoreState: 'all',
      venue: 'both',
      settings: { part, dataAsOf: state.dataAsOf },
    };
  };
  if (fetched.has('teams')) addTable('team', 'teams', OPEN_TABLES.teams.tableType);
  if (fetched.has('skaters')) addTable('skater', 'skaters', OPEN_TABLES.skaters.tableType);
  if (fetched.has('goalies')) addTable('goalie', 'goalies', OPEN_TABLES.goalies.tableType);
  if (fetched.has('games')) addTable('gameLog', 'games', OPEN_TABLES.games.tableType);
  if (fetched.has('shots')) addTable('shots', 'shots', OPEN_TABLES.shots.tableType);
  if (
    fetched.has('team-strength-splits') ||
    fetched.has('team-score-states') ||
    fetched.has('team-period-splits')
  ) {
    addTable(
      'splits',
      'team-strength-splits,team-score-states,team-period-splits',
      OPEN_TABLES.splits.tableType,
      '/api/open?part=team-strength-splits',
    );
  }
  return {
    tableType: 'open-data',
    strengthState: 'all',
    scoreState: 'all',
    venue: 'both',
    note: NOTE,
    settings: tableSettings,
    tables,
  };
}

/**
 * Puck Nightly CC BY 4.0 open-data adapter. Requests only published open JSON
 * tables from https://pucknightly.com/api/open?part=<table> (never website
 * pages), normalizes all 32 teams' aggregate and shot-level tables for the
 * current season, and preserves the published unblocked-shot xG values.
 */
export async function sync(config) {
  if (!config || typeof config !== 'object') {
    throw adapterError('sync requires a ProviderConfig object.');
  }
  const info = seasonInfo(config.season);
  if (!config.cacheDir) {
    throw adapterError('cacheDir is required.');
  }
  const baseFetch = config.fetchImpl ?? fetch;
  const now = config.now ?? (() => new Date());
  const logger = config.logger ?? console;
  const limitedFetch = createLimitedFetch(baseFetch, {
    concurrency: config.concurrency,
    rateLimitPerMinute: config.rateLimitPerMinute,
    nowMs: () => now().getTime(),
  });
  const cache = createCache({
    dir: config.cacheDir,
    refreshMode: config.refreshMode ?? 'auto',
    fetchImpl: limitedFetch,
    logger,
    now,
    maxRetryDelayMs: 5000,
  });
  const state = { modelVersion: null, dataAsOf: null, xgModelVersion: null };
  const raw = {};
  const fetchedParts = [];

  for (const part of REQUIRED_PARTS) {
    raw[part] = await fetchPart(cache, part, info, state, logger, { required: true });
    fetchedParts.push(part);
  }
  for (const part of OPTIONAL_PARTS) {
    const result = await fetchPart(cache, part, info, state, logger, { required: false });
    if (result !== null && result !== undefined) {
      raw[part] = result;
      fetchedParts.push(part);
    }
  }
  if (!state.modelVersion || !state.dataAsOf) {
    throw adapterError('open-data payload metadata is missing model_version or data_as_of.');
  }

  const players = parsePlayerDirectory(Array.isArray(raw.players) ? raw.players : null);
  const teams = parseTeams(raw.teams);
  const teamsByAbbrev = new Map(teams.map((team) => [team.teamAbbrev, team]));
  const skaters = parseSkaters(raw.skaters, players);
  const goalies = parseGoalies(raw.goalies, players);
  const { games, gameById } = parseGames(raw.games);
  if (raw['team-games']) {
    if (!Array.isArray(raw['team-games'])) {
      throw adapterError('team-games: data must be an array.');
    }
    parseTeamGames(raw['team-games'], gameById);
  }
  if (raw['team-strength-splits']) {
    if (!Array.isArray(raw['team-strength-splits'])) {
      throw adapterError('team-strength-splits: data must be an array.');
    }
    attachSplitRows(raw['team-strength-splits'], teamsByAbbrev);
  }
  if (raw['team-score-states']) {
    if (!Array.isArray(raw['team-score-states'])) {
      throw adapterError('team-score-states: data must be an array.');
    }
    attachScoreStateRows(raw['team-score-states'], teamsByAbbrev);
  }
  if (raw['team-period-splits']) {
    if (!Array.isArray(raw['team-period-splits'])) {
      throw adapterError('team-period-splits: data must be an array.');
    }
    attachPeriodSplitRows(raw['team-period-splits'], teamsByAbbrev);
  }
  if (raw['skater-games']) {
    if (!Array.isArray(raw['skater-games'])) {
      throw adapterError('skater-games: data must be an array.');
    }
    attachSkaterGameLogs(raw['skater-games'], teamsByAbbrev, skaters, gameById);
  }
  if (raw['goalie-games']) {
    if (!Array.isArray(raw['goalie-games'])) {
      throw adapterError('goalie-games: data must be an array.');
    }
    attachGoalieGameLogs(raw['goalie-games'], teamsByAbbrev, goalies, gameById);
  }
  let xgModelVersion = state.xgModelVersion;
  if (raw['xg-model'] !== undefined && raw['xg-model'] !== null) {
    if (!isObject(raw['xg-model'])) {
      throw adapterError('xg-model: data must be an object.');
    }
    if (isNonEmptyString(raw['xg-model'].version)) {
      xgModelVersion = raw['xg-model'].version.trim();
    }
  }
  const shots = parseShots(raw.shots, { gameById, teamsByAbbrev, logger });
  const definition = XG_PROVIDER_DEFINITIONS[PROVIDER_ID];
  const capabilities = {
    ...definition.capabilities,
    situation: fetchedParts.some(
      (part) => part === 'team-strength-splits' || part === 'team-score-states',
    ),
    periodSplits: fetchedParts.includes('team-period-splits'),
  };

  return {
    providerId: PROVIDER_ID,
    modelVersion: state.modelVersion,
    syncedAt: now().toISOString(),
    dataAsOf: state.dataAsOf,
    capabilities,
    attribution: {
      text: definition.attribution.label,
      url: definition.attribution.url,
    },
    tableContext: buildTableContext(fetchedParts, state, xgModelVersion),
    teams,
    games,
    skaters,
    goalies,
    shots,
  };
}

export default { sync };
