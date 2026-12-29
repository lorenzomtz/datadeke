import { CAPABILITY_KEYS, PROVIDER_STATUSES } from '../../src/lib/providerRegistry.mjs';
import { PROVIDER_IDS } from './config.mjs';
import { tableContextErrors } from './tableContext.mjs';

export const EXPECTED_TEAM_COUNT = 32;
export const MIN_GAMES_PER_TEAM = 82;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const SEASON_PATTERN = /^(\d{4})(\d{4})$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const RECORD_ARRAYS = [
  ['teams', 'team'],
  ['games', 'gameLog'],
  ['skaters', 'skater'],
  ['goalies', 'goalie'],
  ['shots', 'shotLevel'],
];
const XG_METRIC_KEY = /xg|expectedGoals/i;
const SIGNED_HOCKEY_METRIC_KEY = /goalsAboveExpected|goalsSavedAboveExpected|gsaa|gsax/i;

export class DataValidationError extends Error {
  constructor(errors) {
    super(`Invalid DataDeke league snapshot:\n- ${errors.join('\n- ')}`);
    this.name = 'DataValidationError';
    this.errors = errors;
  }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isInteger(value) {
  return Number.isInteger(value);
}

function isValidUrl(value) {
  if (!isNonEmptyString(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function isValidDate(value) {
  return typeof value === 'string' && DATE_PATTERN.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function isValidTimestamp(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function sameAttribution(left, right) {
  return (
    isObject(left) &&
    isObject(right) &&
    left.text === right.text &&
    left.url === right.url
  );
}

function sameCapabilities(left, right) {
  return (
    isObject(left) &&
    isObject(right) &&
    CAPABILITY_KEYS.every((key) => left[key] === right[key])
  );
}

function validateTableContext(errors, path, value) {
  if (value === undefined || value === null) {
    return;
  }
  errors.push(...tableContextErrors(value, path));
}

function sameJsonValue(left, right) {
  if (left === right) {
    return true;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, index) => sameJsonValue(item, right[index]))
    );
  }
  if (isObject(left) && isObject(right)) {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    return (
      leftKeys.length === rightKeys.length &&
      leftKeys.every(
        (key) =>
          Object.prototype.hasOwnProperty.call(right, key) &&
          sameJsonValue(left[key], right[key]),
      )
    );
  }
  return false;
}

function checkFiniteFields(errors, path, object, fields) {
  if (!isObject(object)) {
    errors.push(`${path} must be an object.`);
    return;
  }
  for (const field of fields) {
    if (!isFiniteNumber(object[field])) {
      errors.push(`${path}.${field} must be a finite number.`);
    }
  }
}

function validateTeam(errors, team, index) {
  const path = `teams[${index}]`;
  if (!isObject(team)) {
    errors.push(`${path} must be an object.`);
    return null;
  }
  if (!isInteger(team.id) || team.id <= 0) {
    errors.push(`${path}.id must be a positive integer.`);
  }
  if (!isNonEmptyString(team.abbrev) || !/^[A-Z]{3}$/.test(team.abbrev)) {
    errors.push(`${path}.abbrev must be a three-letter uppercase abbreviation.`);
  }
  for (const field of ['name', 'commonName', 'placeName']) {
    if (!isNonEmptyString(team[field])) {
      errors.push(`${path}.${field} is required.`);
    }
  }
  for (const side of ['conference', 'division']) {
    if (!isObject(team[side]) || !isNonEmptyString(team[side].abbrev) || !isNonEmptyString(team[side].name)) {
      errors.push(`${path}.${side} must include abbrev and name.`);
    }
  }
  if (!isObject(team.colors)) {
    errors.push(`${path}.colors is required.`);
  } else {
    for (const token of ['primary', 'secondary', 'accent']) {
      if (!HEX_COLOR.test(String(team.colors[token] ?? ''))) {
        errors.push(`${path}.colors.${token} must be a six-digit hex colour.`);
      }
    }
  }
  if (!isObject(team.logos) || !isValidUrl(team.logos.light) || !isValidUrl(team.logos.dark)) {
    errors.push(`${path}.logos must include light and dark URLs.`);
  }
  return team.abbrev;
}

function validateStandings(errors, standings, snapshotDate, teamByAbbrev) {
  if (standings.length !== EXPECTED_TEAM_COUNT) {
    errors.push(`standings: expected ${EXPECTED_TEAM_COUNT} rows, found ${standings.length}.`);
  }
  const seen = new Set();
  standings.forEach((row, index) => {
    const path = `standings[${index}]`;
    if (!isObject(row)) {
      errors.push(`${path} must be an object.`);
      return;
    }
    if (!teamByAbbrev.has(row.teamAbbrev)) {
      errors.push(`${path}.teamAbbrev references unknown team "${row.teamAbbrev}".`);
    }
    if (seen.has(row.teamAbbrev)) {
      errors.push(`${path}.teamAbbrev duplicates team "${row.teamAbbrev}".`);
    }
    seen.add(row.teamAbbrev);
    if (!isValidDate(row.date)) {
      errors.push(`${path}.date must be a YYYY-MM-DD date.`);
    } else if (snapshotDate && row.date !== snapshotDate) {
      errors.push(`${path}.date ${row.date} does not match snapshotDate ${snapshotDate}.`);
    }
    if (!isNonEmptyString(row.conferenceAbbrev) || !isNonEmptyString(row.divisionAbbrev)) {
      errors.push(`${path} must include conference and division abbreviations.`);
    }
    checkFiniteFields(errors, path, row, [
      'gamesPlayed',
      'wins',
      'losses',
      'otLosses',
      'points',
      'pointPctg',
      'regulationWins',
      'regulationPlusOtWins',
      'goalsFor',
      'goalsAgainst',
      'goalDifferential',
      'leagueSequence',
      'conferenceSequence',
      'divisionSequence',
      'wildcardSequence',
    ]);
    for (const section of ['home', 'road', 'last10']) {
      checkFiniteFields(errors, `${path}.${section}`, row[section], [
        'gamesPlayed',
        'wins',
        'losses',
        'otLosses',
        'points',
        'goalsFor',
        'goalsAgainst',
        'goalDifferential',
      ]);
    }
  });
}

function validateGames(errors, games, season, teamsById, teamByAbbrev) {
  if (games.length === 0) {
    errors.push('games: expected at least one regular-season game.');
  }
  const seenGames = new Set();
  const teamGameCounts = new Map([...teamByAbbrev.keys()].map((abbrev) => [abbrev, 0]));
  games.forEach((game, index) => {
    const path = `games[${index}]`;
    if (!isObject(game)) {
      errors.push(`${path} must be an object.`);
      return;
    }
    if (!isInteger(game.id)) {
      errors.push(`${path}.id must be an integer.`);
    } else if (seenGames.has(game.id)) {
      errors.push(`${path}.id duplicates game ${game.id}.`);
    } else {
      seenGames.add(game.id);
    }
    if (game.season !== season) {
      errors.push(`${path}.season must match snapshot season ${season}.`);
    }
    if (game.gameType !== 2) {
      errors.push(`${path}.gameType must be 2 (regular season).`);
    }
    if (!isValidDate(game.gameDate)) {
      errors.push(`${path}.gameDate must be a YYYY-MM-DD date.`);
    }
    if (!isValidTimestamp(game.startTimeUTC)) {
      errors.push(`${path}.startTimeUTC must be a valid timestamp.`);
    }
    if (!isNonEmptyString(game.state)) {
      errors.push(`${path}.state is required.`);
    }
    for (const side of ['homeTeam', 'awayTeam']) {
      const team = game[side];
      if (!isObject(team) || !isNonEmptyString(team.abbrev)) {
        errors.push(`${path}.${side} must include a team abbreviation.`);
        continue;
      }
      if (!teamByAbbrev.has(team.abbrev)) {
        errors.push(`${path}.${side} references unknown team "${team.abbrev}".`);
        continue;
      }
      const canonicalTeam = teamByAbbrev.get(team.abbrev);
      if (!isInteger(team.id) || team.id !== canonicalTeam.id) {
        errors.push(`${path}.${side}.id must match team ${team.abbrev} id ${canonicalTeam.id}.`);
      }
      if (team.score !== null && (!isInteger(team.score) || team.score < 0)) {
        errors.push(`${path}.${side}.score must be null or a non-negative integer.`);
      }
    }
    if (game.homeTeam?.abbrev && game.homeTeam.abbrev === game.awayTeam?.abbrev) {
      errors.push(`${path} cannot have the same home and away team.`);
    }
    for (const abbrev of [game.homeTeam?.abbrev, game.awayTeam?.abbrev]) {
      if (teamGameCounts.has(abbrev)) {
        teamGameCounts.set(abbrev, teamGameCounts.get(abbrev) + 1);
      }
    }
  });
  for (const [abbrev, count] of teamGameCounts) {
    if (count === 0) {
      errors.push(`games: team ${abbrev} has no regular-season schedule/results.`);
    } else if (count < MIN_GAMES_PER_TEAM) {
      errors.push(
        `games: team ${abbrev} has only ${count} regular-season games (expected at least ${MIN_GAMES_PER_TEAM}).`,
      );
    }
  }
}

function validatePlayers(errors, players, season, teamByAbbrev) {
  const seenPlayers = new Set();
  const playersById = new Map();
  const teamCounts = new Map([...teamByAbbrev.keys()].map((abbrev) => [abbrev, 0]));
  const teamPositionCounts = new Map(
    [...teamByAbbrev.keys()].map((abbrev) => [abbrev, { skater: 0, goalie: 0 }]),
  );
  players.forEach((player, index) => {
    const path = `players[${index}]`;
    if (!isObject(player)) {
      errors.push(`${path} must be an object.`);
      return;
    }
    if (!isInteger(player.id) || player.id <= 0) {
      errors.push(`${path}.id must be a positive integer.`);
    } else if (seenPlayers.has(player.id)) {
      errors.push(`${path}.id duplicates player ${player.id}.`);
    } else {
      seenPlayers.add(player.id);
      playersById.set(player.id, player);
    }
    if (!teamByAbbrev.has(player.teamAbbrev)) {
      errors.push(`${path}.teamAbbrev references unknown team "${player.teamAbbrev}".`);
    } else {
      teamCounts.set(player.teamAbbrev, teamCounts.get(player.teamAbbrev) + 1);
      const groupKey = player.positionGroup === 'goalie' ? 'goalie' : 'skater';
      const positionCounts = teamPositionCounts.get(player.teamAbbrev);
      positionCounts[groupKey] += 1;
    }
    for (const field of ['name', 'firstName', 'lastName', 'initials']) {
      if (!isNonEmptyString(player[field])) {
        errors.push(`${path}.${field} is required.`);
      }
    }
    if (!['forward', 'defense', 'goalie'].includes(player.positionGroup)) {
      errors.push(`${path}.positionGroup must be forward, defense, or goalie.`);
    }
    if (player.headshotUrl !== null && !isValidUrl(player.headshotUrl)) {
      errors.push(`${path}.headshotUrl must be null or a valid URL.`);
    }
    if (player.active !== true) {
      errors.push(`${path}.active must be true.`);
    }
    if (player.seasonStats !== null) {
      if (!isObject(player.seasonStats)) {
        errors.push(`${path}.seasonStats must be null or an object.`);
      } else {
        if (player.seasonStats.playerId !== player.id) {
          errors.push(`${path}.seasonStats.playerId must match player id.`);
        }
        if (player.seasonStats.teamAbbrev !== player.teamAbbrev) {
          errors.push(`${path}.seasonStats.teamAbbrev must match player team.`);
        }
        if (player.seasonStats.season !== season || player.seasonStats.gameType !== 2) {
          errors.push(`${path}.seasonStats must target the regular season.`);
        }
        if (!isFiniteNumber(player.seasonStats.gamesPlayed)) {
          errors.push(`${path}.seasonStats.gamesPlayed must be a finite number.`);
        }
      }
    }
  });
  for (const [abbrev, count] of teamCounts) {
    if (count === 0) {
      errors.push(`players: team ${abbrev} has no active roster players.`);
    }
    const positionCounts = teamPositionCounts.get(abbrev);
    if (positionCounts.skater === 0) {
      errors.push(`players: team ${abbrev} has no active skaters.`);
    }
    if (positionCounts.goalie === 0) {
      errors.push(`players: team ${abbrev} has no active goalies.`);
    }
  }
  return playersById;
}

function validateSeasonStats(errors, stats, label, { season, playersById, goalie }) {
  const seen = new Set();
  const required = goalie
    ? ['gamesPlayed', 'wins', 'losses', 'overtimeLosses', 'shotsAgainst', 'saves', 'goalsAgainst', 'shutouts']
    : ['gamesPlayed', 'goals', 'assists', 'points', 'shots'];
  stats.forEach((row, index) => {
    const path = `${label}[${index}]`;
    if (!isObject(row)) {
      errors.push(`${path} must be an object.`);
      return;
    }
    if (!isInteger(row.playerId)) {
      errors.push(`${path}.playerId must be an integer.`);
    } else if (seen.has(row.playerId)) {
      errors.push(`${path}.playerId duplicates player ${row.playerId}.`);
    } else {
      seen.add(row.playerId);
    }
    const player = playersById.get(row.playerId);
    if (!player) {
      errors.push(`${path}.playerId references unknown player ${row.playerId}.`);
    } else {
      if (goalie && player.positionGroup !== 'goalie') {
        errors.push(`${path} must reference a goalie.`);
      }
      if (!goalie && player.positionGroup === 'goalie') {
        errors.push(`${path} must reference a skater.`);
      }
      if (row.teamAbbrev !== player.teamAbbrev) {
        errors.push(`${path}.teamAbbrev must match player team.`);
      }
    }
    if (row.season !== season || row.gameType !== 2) {
      errors.push(`${path} must target regular season ${season}.`);
    }
    checkFiniteFields(errors, path, row, required);
  });
}

function validateProviderMetrics(errors, value, path) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => validateProviderMetrics(errors, item, `${path}[${index}]`));
    return;
  }
  if (!isObject(value)) {
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    const childPath = `${path}.${key}`;
    if (XG_METRIC_KEY.test(key)) {
      if (typeof child !== 'number' || !Number.isFinite(child) || child < 0) {
        errors.push(`${childPath} must be a non-negative finite xG value.`);
      }
    } else if (SIGNED_HOCKEY_METRIC_KEY.test(key)) {
      if (typeof child !== 'number' || !Number.isFinite(child)) {
        errors.push(`${childPath} must be a finite number (GSAx/GSAA may be negative).`);
      }
    } else if (typeof child === 'number') {
      if (!Number.isFinite(child)) {
        errors.push(`${childPath} must be finite.`);
      }
    } else if (isObject(child) || Array.isArray(child)) {
      validateProviderMetrics(errors, child, childPath);
    }
  }
}

function validateProviderRecord(
  errors,
  record,
  path,
  snapshot,
  { teamByAbbrev, gamesById, playersById },
) {
  if (!isObject(record)) {
    errors.push(`${path} must be an object.`);
    return;
  }
  for (const field of ['providerId', 'modelVersion', 'syncedAt']) {
    if (record[field] !== snapshot[field]) {
      errors.push(`${path}.${field} must match provider snapshot ${field}.`);
    }
  }
  if (!sameAttribution(record.attribution, snapshot.attribution)) {
    errors.push(`${path}.attribution must match provider snapshot attribution.`);
  }
  validateProviderMetrics(errors, record, path);
}

function validateProviderSnapshots(errors, providers, providerSnapshots, context) {
  const { teamByAbbrev, gamesById, playersById } = context;
  const availableIds = new Set();
  const providerIdsSeen = new Set();
  providers.forEach((meta, index) => {
    const path = `providers[${index}]`;
    if (!isObject(meta)) {
      errors.push(`${path} must be an object.`);
      return;
    }
    if (!PROVIDER_IDS.includes(meta.providerId)) {
      errors.push(`${path}.providerId "${meta.providerId}" is not a supported provider.`);
    }
    if (providerIdsSeen.has(meta.providerId)) {
      errors.push(`${path}.providerId duplicates "${meta.providerId}".`);
    }
    providerIdsSeen.add(meta.providerId);
    if (!isNonEmptyString(meta.name) || !isNonEmptyString(meta.attribution?.text) || !isValidUrl(meta.attribution?.url)) {
      errors.push(`${path} must include a name and attribution text/url.`);
    }
    validateTableContext(errors, `${path}.tableContext`, meta.tableContext);
    if (meta.dataAsOf !== undefined && meta.dataAsOf !== null && !isValidTimestamp(meta.dataAsOf)) {
      errors.push(`${path}.dataAsOf must be a valid timestamp when present.`);
    }
    if (!['available', 'unavailable'].includes(meta.status)) {
      errors.push(`${path}.status must be available or unavailable.`);
      return;
    }
    if (meta.status === 'unavailable') {
      if (!isNonEmptyString(meta.reason)) {
        errors.push(`${path}.reason is required when a provider is unavailable.`);
      }
      if (meta.href !== null) {
        errors.push(`${path}.href must be null when unavailable.`);
      }
      return;
    }
    availableIds.add(meta.providerId);
    if (!isNonEmptyString(meta.modelVersion)) {
      errors.push(`${path}.modelVersion is required for an available provider.`);
    }
    if (!isValidTimestamp(meta.syncedAt)) {
      errors.push(`${path}.syncedAt must be a valid timestamp.`);
    }
    if (!isObject(meta.capabilities) || !CAPABILITY_KEYS.every((key) => typeof meta.capabilities[key] === 'boolean')) {
      errors.push(`${path}.capabilities must include boolean values for ${CAPABILITY_KEYS.join(', ')}.`);
    } else if (!CAPABILITY_KEYS.some((key) => meta.capabilities[key] === true)) {
      errors.push(`${path}.capabilities must enable at least one capability.`);
    }
    if (meta.href !== `providers/${meta.providerId}/meta.json`) {
      errors.push(`${path}.href must be providers/${meta.providerId}/meta.json.`);
    }
  });

  if (!isObject(providerSnapshots)) {
    errors.push('providerSnapshots must be an object keyed by providerId.');
    return;
  }
  for (const key of Object.keys(providerSnapshots)) {
    if (!availableIds.has(key)) {
      errors.push(`providerSnapshots.${key} does not match an available provider.`);
    }
  }
  for (const providerId of availableIds) {
    const snapshot = providerSnapshots[providerId];
    const path = `providerSnapshots.${providerId}`;
    if (!isObject(snapshot)) {
      errors.push(`${path} is missing.`);
      continue;
    }
    const meta = providers.find((entry) => entry.providerId === providerId);
    if (snapshot.schemaVersion !== 1) {
      errors.push(`${path}.schemaVersion must be 1.`);
    }
    if (snapshot.season !== context.season) {
      errors.push(`${path}.season must match snapshot season ${context.season}.`);
    }
    if (snapshot.providerId !== providerId) {
      errors.push(`${path}.providerId must match its key "${providerId}".`);
    }
    if (snapshot.modelVersion !== meta.modelVersion) {
      errors.push(`${path}.modelVersion must match provider metadata.`);
    }
    if (snapshot.syncedAt !== meta.syncedAt) {
      errors.push(`${path}.syncedAt must match provider metadata.`);
    }
    if (!sameAttribution(snapshot.attribution, meta.attribution)) {
      errors.push(`${path}.attribution must match provider metadata.`);
    }
    if (!sameCapabilities(snapshot.capabilities, meta.capabilities)) {
      errors.push(`${path}.capabilities must match provider metadata.`);
    }
    validateTableContext(errors, `${path}.tableContext`, snapshot.tableContext);
    if (
      snapshot.dataAsOf !== undefined &&
      snapshot.dataAsOf !== null &&
      !isValidTimestamp(snapshot.dataAsOf)
    ) {
      errors.push(`${path}.dataAsOf must be a valid timestamp when present.`);
    }
    const snapshotHasDataAsOf = snapshot.dataAsOf !== undefined && snapshot.dataAsOf !== null;
    const metaHasDataAsOf = meta.dataAsOf !== undefined && meta.dataAsOf !== null;
    if (
      snapshotHasDataAsOf !== metaHasDataAsOf ||
      (snapshotHasDataAsOf && snapshot.dataAsOf !== meta.dataAsOf)
    ) {
      errors.push(`${path}.dataAsOf must match provider metadata.`);
    }
    if (
      meta.tableContext !== undefined &&
      meta.tableContext !== null &&
      snapshot.tableContext !== undefined &&
      snapshot.tableContext !== null &&
      !sameJsonValue(meta.tableContext, snapshot.tableContext)
    ) {
      errors.push(`${path}.tableContext must match provider metadata.`);
    }
    for (const [arrayKey, capability] of RECORD_ARRAYS) {
      const records = snapshot[arrayKey];
      if (!Array.isArray(records)) {
        errors.push(`${path}.${arrayKey} must be an array.`);
        continue;
      }
      if (records.length > 0 && snapshot.capabilities?.[capability] !== true) {
        errors.push(`${path}.${arrayKey} has records but capability "${capability}" is false.`);
      }
      if (records.length === 0 && snapshot.capabilities?.[capability] === true) {
        errors.push(`${path}.${arrayKey} is empty but capability "${capability}" is true.`);
      }
      const seenIds = new Set();
      records.forEach((record, index) => {
        const recordPath = `${path}.${arrayKey}[${index}]`;
        validateProviderRecord(errors, record, recordPath, snapshot, context);
        if (!isObject(record)) {
          return;
        }
        if (arrayKey === 'teams') {
          if (!teamByAbbrev.has(record.teamAbbrev)) {
            errors.push(`${recordPath}.teamAbbrev references unknown team "${record.teamAbbrev}".`);
          }
          if (seenIds.has(record.teamAbbrev)) {
            errors.push(`${recordPath}.teamAbbrev duplicates team "${record.teamAbbrev}".`);
          }
          seenIds.add(record.teamAbbrev);
        } else if (arrayKey === 'games') {
          if (!isInteger(record.gameId) || !gamesById.has(record.gameId)) {
            errors.push(`${recordPath}.gameId must reference a canonical game.`);
          }
          if (seenIds.has(record.gameId)) {
            errors.push(`${recordPath}.gameId duplicates game ${record.gameId}.`);
          }
          seenIds.add(record.gameId);
          if (record.teamAbbrev !== undefined && !teamByAbbrev.has(record.teamAbbrev)) {
            errors.push(`${recordPath}.teamAbbrev references unknown team "${record.teamAbbrev}".`);
          }
        } else if (arrayKey === 'skaters' || arrayKey === 'goalies') {
          if (!isInteger(record.playerId) || record.playerId <= 0) {
            errors.push(`${recordPath}.playerId must be a positive integer.`);
          } else if (seenIds.has(record.playerId)) {
            errors.push(`${recordPath}.playerId duplicates player ${record.playerId}.`);
          } else {
            seenIds.add(record.playerId);
          }
          if (!teamByAbbrev.has(record.teamAbbrev)) {
            errors.push(`${recordPath}.teamAbbrev references unknown team "${record.teamAbbrev}".`);
          }
          // Provider season summaries can include participants beyond the current
          // active NHL roster (call-ups, traded players) and a player's season
          // summary team can differ from their current roster team.
          const player = playersById.get(record.playerId);
          if (player) {
            if (arrayKey === 'skaters' && player.positionGroup === 'goalie') {
              errors.push(`${recordPath}.playerId must reference a skater.`);
            }
            if (arrayKey === 'goalies' && player.positionGroup !== 'goalie') {
              errors.push(`${recordPath}.playerId must reference a goalie.`);
            }
          }
        } else if (arrayKey === 'shots') {
          if (!isInteger(record.gameId) || !gamesById.has(record.gameId)) {
            errors.push(`${recordPath}.gameId must reference a canonical game.`);
          }
          if (!teamByAbbrev.has(record.teamAbbrev)) {
            errors.push(`${recordPath}.teamAbbrev references unknown team "${record.teamAbbrev}".`);
          }
          if (!isFiniteNumber(record.xg) || record.xg < 0) {
            errors.push(`${recordPath}.xg must be a non-negative finite number.`);
          }
          if (
            record.playerId !== undefined &&
            (!isInteger(record.playerId) || record.playerId <= 0)
          ) {
            errors.push(`${recordPath}.playerId must be a positive integer when present.`);
          }
        }
      });
    }
  }
}

export function validateLeagueSnapshot(snapshot) {
  if (!isObject(snapshot)) {
    throw new DataValidationError(['snapshot must be an object.']);
  }
  const errors = [];
  if (snapshot.schemaVersion !== 1) {
    errors.push('schemaVersion must be 1.');
  }
  const seasonMatch = SEASON_PATTERN.exec(String(snapshot.season ?? ''));
  if (!seasonMatch || Number(seasonMatch[2]) !== Number(seasonMatch[1]) + 1) {
    errors.push('season must be an eight-digit NHL season such as 20262027.');
  }
  if (!isValidTimestamp(snapshot.generatedAt)) {
    errors.push('generatedAt must be a valid timestamp.');
  }
  if (!isValidDate(snapshot.snapshotDate)) {
    errors.push('snapshotDate must be a YYYY-MM-DD date.');
  }
  if (!isObject(snapshot.sources?.nhl) || !Array.isArray(snapshot.sources.nhl.endpoints) || snapshot.sources.nhl.endpoints.length === 0) {
    errors.push('sources.nhl.endpoints must document the NHL endpoints used.');
  }

  const teams = Array.isArray(snapshot.teams) ? snapshot.teams : [];
  if (teams.length !== EXPECTED_TEAM_COUNT) {
    errors.push(`teams: expected ${EXPECTED_TEAM_COUNT} teams, found ${teams.length}.`);
  }
  const teamByAbbrev = new Map();
  const teamsById = new Map();
  teams.forEach((team, index) => {
    const abbrev = validateTeam(errors, team, index);
    if (abbrev) {
      if (teamByAbbrev.has(abbrev)) {
        errors.push(`teams[${index}].abbrev duplicates team ${abbrev}.`);
      }
      teamByAbbrev.set(abbrev, team);
    }
    if (isObject(team) && isInteger(team.id)) {
      if (teamsById.has(team.id)) {
        errors.push(`teams[${index}].id duplicates team id ${team.id}.`);
      }
      teamsById.set(team.id, team);
    }
  });

  const standings = Array.isArray(snapshot.standings) ? snapshot.standings : [];
  validateStandings(errors, standings, snapshot.snapshotDate, teamByAbbrev);

  const games = Array.isArray(snapshot.games) ? snapshot.games : [];
  validateGames(errors, games, snapshot.season, teamsById, teamByAbbrev);
  const gamesById = new Map(games.filter(isObject).map((game) => [game.id, game]));

  const players = Array.isArray(snapshot.players) ? snapshot.players : [];
  const playersById = validatePlayers(errors, players, snapshot.season, teamByAbbrev);

  const skaters = Array.isArray(snapshot.skaters) ? snapshot.skaters : [];
  const goalies = Array.isArray(snapshot.goalies) ? snapshot.goalies : [];
  validateSeasonStats(errors, skaters, 'skaters', {
    season: snapshot.season,
    playersById,
    goalie: false,
  });
  validateSeasonStats(errors, goalies, 'goalies', {
    season: snapshot.season,
    playersById,
    goalie: true,
  });
  const skaterStatTeams = new Set(skaters.filter(isObject).map((row) => row.teamAbbrev));
  const goalieStatTeams = new Set(goalies.filter(isObject).map((row) => row.teamAbbrev));
  for (const abbrev of teamByAbbrev.keys()) {
    if (!skaterStatTeams.has(abbrev)) {
      errors.push(`skaters: team ${abbrev} has no skater season stats.`);
    }
    if (!goalieStatTeams.has(abbrev)) {
      errors.push(`goalies: team ${abbrev} has no goalie season stats.`);
    }
  }

  const providers = Array.isArray(snapshot.providers) ? snapshot.providers : [];
  validateProviderSnapshots(errors, providers, snapshot.providerSnapshots, {
    season: snapshot.season,
    teamByAbbrev,
    gamesById,
    playersById,
  });

  if (snapshot.defaultModel !== undefined && !PROVIDER_IDS.includes(snapshot.defaultModel)) {
    errors.push(`defaultModel must be one of: ${PROVIDER_IDS.join(', ')}.`);
  }
  providers.forEach((meta, index) => {
    if (
      isObject(meta) &&
      meta.configStatus !== undefined &&
      !PROVIDER_STATUSES.includes(meta.configStatus)
    ) {
      errors.push(`providers[${index}].configStatus must be one of: ${PROVIDER_STATUSES.join(', ')}.`);
    }
  });

  if (isObject(snapshot.counts)) {
    const expectedCounts = {
      teams: teams.length,
      standings: standings.length,
      games: games.length,
      players: players.length,
      skaters: skaters.length,
      goalies: goalies.length,
      providersConfigured: providers.length,
      providerSnapshots: isObject(snapshot.providerSnapshots)
        ? Object.keys(snapshot.providerSnapshots).length
        : 0,
    };
    for (const [key, expected] of Object.entries(expectedCounts)) {
      if (snapshot.counts[key] !== expected) {
        errors.push(`counts.${key} must equal ${expected}, found ${snapshot.counts[key]}.`);
      }
    }
  }

  if (errors.length > 0) {
    throw new DataValidationError(errors);
  }
  return snapshot;
}
