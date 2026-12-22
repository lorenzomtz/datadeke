import { inflateRawSync } from 'node:zlib';
import { XG_PROVIDER_DEFINITIONS } from '../../../src/lib/providerRegistry.mjs';
import { createCache } from '../cache.mjs';

const PROVIDER_ID = 'moneypuck';
const EXPECTED_TEAM_COUNT = 32;
const SHOT_OUTCOMES = Object.freeze({
  GOAL: 'goal',
  SHOT: 'shot-on-goal',
  MISS: 'miss',
});
const BLOCKED_EVENT = 'BLOCKED';
const SITUATION_KEYS = Object.freeze(['5on5', '5on4', '4on5', 'other']);
const SITUATION_KEY_SET = new Set(SITUATION_KEYS);

const TEAM_COLUMNS = Object.freeze([
  'team',
  'season',
  'situation',
  'games_played',
  'iceTime',
  'xGoalsFor',
  'xGoalsAgainst',
  'goalsFor',
  'goalsAgainst',
  'shotAttemptsFor',
  'shotsOnGoalFor',
]);

const SKATER_COLUMNS = Object.freeze([
  'playerId',
  'season',
  'team',
  'position',
  'situation',
  'icetime',
  'I_F_xGoals',
  'I_F_goals',
  'I_F_shotsOnGoal',
  'I_F_shotAttempts',
]);

const GOALIE_COLUMNS = Object.freeze([
  'playerId',
  'season',
  'team',
  'position',
  'situation',
  'icetime',
  'xGoals',
  'goals',
  'unblocked_shot_attempts',
  'ongoal',
]);

const GAME_COLUMNS = Object.freeze([
  'team',
  'season',
  'gameId',
  'playerTeam',
  'opposingTeam',
  'home_or_away',
  'position',
  'situation',
  'xGoalsFor',
  'xGoalsAgainst',
  'goalsFor',
  'goalsAgainst',
  'shotsOnGoalFor',
  'shotAttemptsFor',
  'iceTime',
  'playoffGame',
]);

const SHOT_COLUMNS = Object.freeze([
  'shotID',
  'event',
  'game_id',
  'season',
  'isPlayoffGame',
  'team',
  'teamCode',
  'homeTeamCode',
  'awayTeamCode',
  'homeSkatersOnIce',
  'awaySkatersOnIce',
  'period',
  'time',
  'shotType',
  'shotOnEmptyNet',
  'shotWasOnGoal',
  'xGoal',
  'goal',
  'goalieIdForShot',
  'shooterPlayerId',
  'xCord',
  'yCord',
  'xCordAdjusted',
  'yCordAdjusted',
  'arenaAdjustedXCord',
  'arenaAdjustedYCord',
  'arenaAdjustedShotDistance',
  'shotDistance',
]);

function adapterError(message) {
  return new Error(`MoneyPuck adapter: ${message}`);
}

function seasonInfo(season) {
  const raw = String(season ?? '').trim();
  const match = /^(\d{4})(\d{4})$/.exec(raw);
  if (!match || Number(match[2]) !== Number(match[1]) + 1) {
    throw adapterError(
      `invalid season "${season}". Use an eight-digit NHL season such as 20262027.`,
    );
  }
  return {
    season: raw,
    startYear: match[1],
    endYear: match[2],
    modelVersion: `moneypuck-xg-${match[1]}-${match[2]}`,
  };
}

function moneypuckUrls(season) {
  const { startYear } = seasonInfo(season);
  return Object.freeze({
    teams: `https://moneypuck.com/moneypuck/playerData/seasonSummary/${startYear}/regular/teams.csv`,
    skaters: `https://moneypuck.com/moneypuck/playerData/seasonSummary/${startYear}/regular/skaters.csv`,
    goalies: `https://moneypuck.com/moneypuck/playerData/seasonSummary/${startYear}/regular/goalies.csv`,
    games:
      'https://moneypuck.com/moneypuck/playerData/careers/gameByGame/all_teams.csv',
    shots: `https://peter-tanner.com/moneypuck/downloads/shots_${startYear}.zip`,
  });
}

function parseCsvLine(line, sourceLabel, lineNumber) {
  if (!line.includes('"')) {
    return line.split(',');
  }
  const fields = [];
  let field = '';
  let inQuotes = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (inQuotes) {
      if (char === '"') {
        if (line[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      if (field.length > 0) {
        throw new Error(
          `MoneyPuck ${sourceLabel} row ${lineNumber}: unexpected quote inside a CSV field.`,
        );
      }
      inQuotes = true;
    } else if (char === ',') {
      fields.push(field);
      field = '';
    } else {
      field += char;
    }
  }
  if (inQuotes) {
    throw new Error(`MoneyPuck ${sourceLabel} row ${lineNumber}: unterminated CSV quote.`);
  }
  fields.push(field);
  return fields;
}

function createCsvReader(text, sourceLabel, requiredColumns) {
  if (typeof text !== 'string' || text.length === 0) {
    throw new Error(`MoneyPuck ${sourceLabel}: file is empty.`);
  }
  const normalized = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  let position = 0;
  let lineNumber = 0;

  function nextLine() {
    if (position >= normalized.length) {
      return null;
    }
    const newlineIndex = normalized.indexOf('\n', position);
    const end = newlineIndex === -1 ? normalized.length : newlineIndex;
    const line = normalized.slice(position, end).replace(/\r$/, '');
    position = newlineIndex === -1 ? normalized.length : newlineIndex + 1;
    lineNumber += 1;
    return line;
  }

  const headerLine = nextLine();
  if (headerLine === null) {
    throw new Error(`MoneyPuck ${sourceLabel}: missing CSV header.`);
  }
  const headerFields = parseCsvLine(headerLine, sourceLabel, 1).map((value) =>
    value.trim(),
  );
  const columnIndex = new Map();
  headerFields.forEach((name, index) => {
    if (!columnIndex.has(name)) {
      columnIndex.set(name, index);
    }
  });
  const missing = requiredColumns.filter((column) => !columnIndex.has(column));
  if (missing.length > 0) {
    const label = missing.length === 1 ? 'column' : 'columns';
    throw new Error(
      `MoneyPuck ${sourceLabel}: missing required ${label} ${missing
        .map((column) => `"${column}"`)
        .join(', ')}.`,
    );
  }

  function* rows() {
    let line;
    while ((line = nextLine()) !== null) {
      if (line.trim() === '') {
        continue;
      }
      const fields = parseCsvLine(line, sourceLabel, lineNumber);
      if (fields.length !== headerFields.length) {
        throw new Error(
          `MoneyPuck ${sourceLabel} row ${lineNumber}: expected ${headerFields.length} columns, found ${fields.length}.`,
        );
      }
      const record = {};
      for (const [name, index] of columnIndex) {
        record[name] = (fields[index] ?? '').trim();
      }
      yield { record, lineNumber };
    }
  }

  return { rows };
}

function readNumber(record, column, context, { integer = false, min = null } = {}) {
  const raw = record[column];
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new Error(`${context}: column "${column}" is missing or empty.`);
  }
  const value = Number(raw.trim());
  if (!Number.isFinite(value)) {
    throw new Error(
      `${context}: column "${column}" must be numeric (found "${raw.trim()}").`,
    );
  }
  if (integer && !Number.isInteger(value)) {
    throw new Error(
      `${context}: column "${column}" must be an integer (found "${raw.trim()}").`,
    );
  }
  if (min !== null && value < min) {
    throw new Error(
      `${context}: column "${column}" must be at least ${min} (found "${raw.trim()}").`,
    );
  }
  return value;
}

function readBinary(record, column, context) {
  const value = readNumber(record, column, context, { integer: true });
  if (value !== 0 && value !== 1) {
    throw new Error(
      `${context}: column "${column}" must be 0 or 1 (found "${record[column]}").`,
    );
  }
  return value === 1;
}

function readTeamAbbrev(value, context, column) {
  const abbrev = String(value ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(abbrev)) {
    throw new Error(
      `${context}: column "${column}" must be a three-letter team abbreviation (found "${value ?? ''}").`,
    );
  }
  return abbrev;
}

function readText(value, context, column) {
  const text = String(value ?? '').trim();
  if (!text) {
    return null;
  }
  return text;
}

function readSituation(record, context) {
  const situation = record.situation.trim();
  if (situation !== 'all' && !SITUATION_KEY_SET.has(situation)) {
    throw new Error(
      `${context}: unsupported situation "${record.situation}" (expected all, 5on5, 5on4, 4on5, or other).`,
    );
  }
  return situation;
}

function assertKnownTeam(teamAbbrev, teamAbbrevs, context) {
  if (!teamAbbrevs.has(teamAbbrev)) {
    throw new Error(
      `${context}: team "${teamAbbrev}" is missing from the current-season team summary.`,
    );
  }
}

function assertTeamCoverage({
  source,
  seasonYear,
  teamAbbrevs,
  coveredTeamAbbrevs,
  rowLabel,
}) {
  const missingTeams = [...teamAbbrevs]
    .filter((abbrev) => !coveredTeamAbbrevs.has(abbrev))
    .sort();
  if (missingTeams.length > 0) {
    throw new Error(
      `MoneyPuck ${source}: missing ${rowLabel} for team(s) ${missingTeams.join(', ')} in season ${seasonYear} (partial season).`,
    );
  }
}

function assignSituation(entry, situation, values, context) {
  if (situation === 'all') {
    if (entry.all) {
      throw new Error(`${context}: duplicates "all" situation row.`);
    }
    entry.all = values;
    return;
  }
  if (entry.situations[situation]) {
    throw new Error(`${context}: duplicates "${situation}" situation row.`);
  }
  entry.situations[situation] = values;
}

function teamValues(record, context) {
  return {
    xgFor: readNumber(record, 'xGoalsFor', context, { min: 0 }),
    xgAgainst: readNumber(record, 'xGoalsAgainst', context, { min: 0 }),
    goalsFor: readNumber(record, 'goalsFor', context, { min: 0 }),
    goalsAgainst: readNumber(record, 'goalsAgainst', context, { min: 0 }),
    toiSeconds: readNumber(record, 'iceTime', context, { min: 0 }),
    attempts: readNumber(record, 'shotAttemptsFor', context, { min: 0 }),
    shotsOnGoal: readNumber(record, 'shotsOnGoalFor', context, { min: 0 }),
  };
}

function parseTeamsCsv(text, info) {
  const source = 'teams.csv';
  const reader = createCsvReader(text, source, TEAM_COLUMNS);
  const teamsByAbbrev = new Map();
  for (const { record, lineNumber } of reader.rows()) {
    const context = `MoneyPuck ${source} row ${lineNumber}`;
    if (record.season.trim() !== info.startYear) {
      throw new Error(
        `${context}: season "${record.season}" does not match expected ${info.startYear}.`,
      );
    }
    const teamAbbrev = readTeamAbbrev(record.team, context, 'team');
    const situation = readSituation(record, context);
    let entry = teamsByAbbrev.get(teamAbbrev);
    if (!entry) {
      entry = { teamAbbrev, all: null, situations: {}, gamesPlayed: null };
      teamsByAbbrev.set(teamAbbrev, entry);
    }
    const values = teamValues(record, context);
    if (situation === 'all') {
      assignSituation(entry, situation, values, context);
      entry.gamesPlayed = readNumber(record, 'games_played', context, {
        integer: true,
        min: 0,
      });
    } else {
      assignSituation(entry, situation, values, context);
    }
  }
  if (teamsByAbbrev.size !== EXPECTED_TEAM_COUNT) {
    throw new Error(
      `MoneyPuck ${source}: expected ${EXPECTED_TEAM_COUNT} teams for ${info.startYear}, found ${teamsByAbbrev.size}.`,
    );
  }
  return [...teamsByAbbrev.values()]
    .map((entry) => {
      if (!entry.all) {
        throw new Error(
          `MoneyPuck ${source}: team "${entry.teamAbbrev}" is missing an "all" situation row.`,
        );
      }
      return {
        teamAbbrev: entry.teamAbbrev,
        ...entry.all,
        gamesPlayed: entry.gamesPlayed,
        situations: entry.situations,
      };
    })
    .sort((left, right) => left.teamAbbrev.localeCompare(right.teamAbbrev));
}

function parsePlayerSummaryCsv(
  text,
  info,
  teamAbbrevs,
  { source, columns, rowLabel, idLabel, readValues },
) {
  const reader = createCsvReader(text, source, columns);
  const entriesByPlayerId = new Map();
  for (const { record, lineNumber } of reader.rows()) {
    const context = `MoneyPuck ${source} row ${lineNumber}`;
    if (record.season.trim() !== info.startYear) {
      throw new Error(
        `${context}: season "${record.season}" does not match expected ${info.startYear}.`,
      );
    }
    const playerId = readNumber(record, 'playerId', context, {
      integer: true,
      min: 1,
    });
    const teamAbbrev = readTeamAbbrev(record.team, context, 'team');
    assertKnownTeam(teamAbbrev, teamAbbrevs, context);
    const situation = readSituation(record, context);
    let entry = entriesByPlayerId.get(playerId);
    if (!entry) {
      entry = { playerId, teamAbbrev, all: null, situations: {} };
      entriesByPlayerId.set(playerId, entry);
    } else if (entry.teamAbbrev !== teamAbbrev) {
      throw new Error(
        `${context}: ${idLabel} playerId ${playerId} has conflicting teams "${entry.teamAbbrev}" and "${teamAbbrev}".`,
      );
    }
    assignSituation(entry, situation, readValues(record, context), context);
  }
  if (entriesByPlayerId.size === 0) {
    throw new Error(
      `MoneyPuck ${source}: no ${idLabel} rows found for season ${info.startYear}.`,
    );
  }
  const coveredTeamAbbrevs = new Set();
  const records = [...entriesByPlayerId.values()].map((entry) => {
    if (!entry.all) {
      throw new Error(
        `MoneyPuck ${source}: ${idLabel} ${entry.playerId} is missing an "all" situation row.`,
      );
    }
    coveredTeamAbbrevs.add(entry.teamAbbrev);
    return {
      playerId: entry.playerId,
      teamAbbrev: entry.teamAbbrev,
      ...entry.all,
      situations: entry.situations,
    };
  });
  assertTeamCoverage({
    source,
    seasonYear: info.startYear,
    teamAbbrevs,
    coveredTeamAbbrevs,
    rowLabel,
  });
  return records.sort((left, right) => left.playerId - right.playerId);
}

function parseSkatersCsv(text, info, teamAbbrevs) {
  return parsePlayerSummaryCsv(text, info, teamAbbrevs, {
    source: 'skaters.csv',
    columns: SKATER_COLUMNS,
    rowLabel: 'skater rows',
    idLabel: 'skater',
    readValues: (record, context) => ({
      xg: readNumber(record, 'I_F_xGoals', context, { min: 0 }),
      goals: readNumber(record, 'I_F_goals', context, { min: 0 }),
      toiSeconds: readNumber(record, 'icetime', context, { min: 0 }),
      attempts: readNumber(record, 'I_F_shotAttempts', context, { min: 0 }),
      shotsOnGoal: readNumber(record, 'I_F_shotsOnGoal', context, { min: 0 }),
    }),
  });
}

function parseGoaliesCsv(text, info, teamAbbrevs) {
  return parsePlayerSummaryCsv(text, info, teamAbbrevs, {
    source: 'goalies.csv',
    columns: GOALIE_COLUMNS,
    rowLabel: 'goalie rows',
    idLabel: 'goalie',
    readValues: (record, context) => ({
      xg: readNumber(record, 'xGoals', context, { min: 0 }),
      goals: readNumber(record, 'goals', context, { min: 0 }),
      toiSeconds: readNumber(record, 'icetime', context, { min: 0 }),
      attempts: readNumber(record, 'unblocked_shot_attempts', context, { min: 0 }),
      shotsOnGoal: readNumber(record, 'ongoal', context, { min: 0 }),
    }),
  });
}

function parseGamesCsv(text, info, teams) {
  const source = 'all_teams.csv';
  const teamAbbrevs = new Set(teams.map((team) => team.teamAbbrev));
  const expectedGamesByTeam = new Map(
    teams.map((team) => [team.teamAbbrev, team.gamesPlayed]),
  );
  const reader = createCsvReader(text, source, GAME_COLUMNS);
  const gamesById = new Map();
  for (const { record, lineNumber } of reader.rows()) {
    const context = `MoneyPuck ${source} row ${lineNumber}`;
    if (record.season !== info.startYear) {
      continue;
    }
    if (record.position !== 'Team Level') {
      continue;
    }
    if (readBinary(record, 'playoffGame', context)) {
      continue;
    }
    const situation = readSituation(record, context);
    const gameId = readNumber(record, 'gameId', context, {
      integer: true,
      min: 1,
    });
    const teamAbbrev = readTeamAbbrev(
      record.playerTeam || record.team,
      context,
      'playerTeam',
    );
    assertKnownTeam(teamAbbrev, teamAbbrevs, context);
    const side = record.home_or_away.trim().toUpperCase();
    if (side !== 'HOME' && side !== 'AWAY') {
      throw new Error(
        `${context}: column "home_or_away" must be HOME or AWAY (found "${record.home_or_away}").`,
      );
    }
    let game = gamesById.get(gameId);
    if (!game) {
      game = {
        gameId,
        sides: {
          home: { teamAbbrev: null, all: null, situations: {} },
          away: { teamAbbrev: null, all: null, situations: {} },
        },
      };
      gamesById.set(gameId, game);
    }
    const sideKey = side === 'HOME' ? 'home' : 'away';
    const sideEntry = game.sides[sideKey];
    if (sideEntry.teamAbbrev && sideEntry.teamAbbrev !== teamAbbrev) {
      throw new Error(
        `${context}: ${side} team for game ${gameId} conflicts with earlier team "${sideEntry.teamAbbrev}".`,
      );
    }
    sideEntry.teamAbbrev = teamAbbrev;
    assignSituation(
      sideEntry,
      situation,
      {
        xgFor: readNumber(record, 'xGoalsFor', context, { min: 0 }),
        xgAgainst: readNumber(record, 'xGoalsAgainst', context, { min: 0 }),
        goalsFor: readNumber(record, 'goalsFor', context, { min: 0 }),
        goalsAgainst: readNumber(record, 'goalsAgainst', context, { min: 0 }),
        shotsOnGoal: readNumber(record, 'shotsOnGoalFor', context, { min: 0 }),
      },
      context,
    );
  }
  if (gamesById.size === 0) {
    throw new Error(
      `MoneyPuck ${source}: no game-level rows found for season ${info.startYear} (partial season or missing file).`,
    );
  }
  const teamsWithGames = new Set();
  const gameCountsByTeam = new Map();
  const games = [...gamesById.values()].sort((left, right) => left.gameId - right.gameId);
  const records = games.map((game) => {
    const { home, away } = game.sides;
    if (!home.teamAbbrev || !home.all) {
      throw new Error(
        `MoneyPuck ${source}: game ${game.gameId} must include a HOME Team Level "all" row.`,
      );
    }
    if (!away.teamAbbrev || !away.all) {
      throw new Error(
        `MoneyPuck ${source}: game ${game.gameId} must include an AWAY Team Level "all" row.`,
      );
    }
    if (home.teamAbbrev === away.teamAbbrev) {
      throw new Error(
        `MoneyPuck ${source}: game ${game.gameId} cannot have the same home and away team.`,
      );
    }
    const situations = {};
    for (const situation of SITUATION_KEYS) {
      const homeSituation = home.situations[situation];
      const awaySituation = away.situations[situation];
      if (!homeSituation && !awaySituation) {
        continue;
      }
      if (!homeSituation || !awaySituation) {
        throw new Error(
          `MoneyPuck ${source}: game ${game.gameId} situation "${situation}" must include both HOME and AWAY rows.`,
        );
      }
      situations[situation] = {
        xgHome: homeSituation.xgFor,
        xgAway: awaySituation.xgFor,
        goalsHome: homeSituation.goalsFor,
        goalsAway: awaySituation.goalsFor,
        shotsOnGoalHome: homeSituation.shotsOnGoal,
        shotsOnGoalAway: awaySituation.shotsOnGoal,
      };
    }
    teamsWithGames.add(home.teamAbbrev);
    teamsWithGames.add(away.teamAbbrev);
    gameCountsByTeam.set(
      home.teamAbbrev,
      (gameCountsByTeam.get(home.teamAbbrev) ?? 0) + 1,
    );
    gameCountsByTeam.set(
      away.teamAbbrev,
      (gameCountsByTeam.get(away.teamAbbrev) ?? 0) + 1,
    );
    return {
      gameId: game.gameId,
      homeTeamAbbrev: home.teamAbbrev,
      awayTeamAbbrev: away.teamAbbrev,
      xgHome: home.all.xgFor,
      xgAway: away.all.xgFor,
      goalsHome: home.all.goalsFor,
      goalsAway: away.all.goalsFor,
      shotsOnGoalHome: home.all.shotsOnGoal,
      shotsOnGoalAway: away.all.shotsOnGoal,
      situations,
    };
  });
  assertTeamCoverage({
    source,
    seasonYear: info.startYear,
    teamAbbrevs,
    coveredTeamAbbrevs: teamsWithGames,
    rowLabel: 'game-level rows',
  });
  for (const [teamAbbrev, expectedGames] of expectedGamesByTeam) {
    const actualGames = gameCountsByTeam.get(teamAbbrev) ?? 0;
    if (actualGames !== expectedGames) {
      throw new Error(
        `MoneyPuck ${source}: team ${teamAbbrev} has ${actualGames} game-level row(s) but teams.csv reports games_played ${expectedGames} (partial season).`,
      );
    }
  }
  return records;
}

function extractCsvFromZip(buffer, source) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error(`MoneyPuck ${source}: downloaded zip is empty or not binary.`);
  }
  let eocdOffset = -1;
  const minimum = Math.max(0, buffer.length - 65557);
  for (let offset = buffer.length - 22; offset >= minimum; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) {
      eocdOffset = offset;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error(`MoneyPuck ${source}: zip end-of-central-directory record was not found.`);
  }
  const entryCount = buffer.readUInt16LE(eocdOffset + 10);
  const centralOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (centralOffset >= buffer.length) {
    throw new Error(`MoneyPuck ${source}: zip central directory offset is invalid.`);
  }
  const csvEntries = [];
  let offset = centralOffset;
  for (let entryIndex = 0; entryIndex < entryCount; entryIndex += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error(`MoneyPuck ${source}: zip central directory entry is malformed.`);
    }
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLength;
    if (nameEnd > buffer.length) {
      throw new Error(`MoneyPuck ${source}: zip entry name is truncated.`);
    }
    const name = buffer.toString('utf8', nameStart, nameEnd);
    if (name.toLowerCase().endsWith('.csv')) {
      csvEntries.push({
        name,
        method,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
      });
    }
    offset = nameEnd + extraLength + commentLength;
  }
  if (csvEntries.length !== 1) {
    throw new Error(
      `MoneyPuck ${source}: expected exactly one CSV entry in zip, found ${csvEntries.length}.`,
    );
  }
  const entry = csvEntries[0];
  const localOffset = entry.localHeaderOffset;
  if (
    localOffset + 30 > buffer.length ||
    buffer.readUInt32LE(localOffset) !== 0x04034b50
  ) {
    throw new Error(`MoneyPuck ${source}: zip local header for "${entry.name}" is malformed.`);
  }
  const localNameLength = buffer.readUInt16LE(localOffset + 26);
  const localExtraLength = buffer.readUInt16LE(localOffset + 28);
  const dataStart = localOffset + 30 + localNameLength + localExtraLength;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > buffer.length) {
    throw new Error(`MoneyPuck ${source}: zip entry "${entry.name}" data is truncated.`);
  }
  const compressed = buffer.subarray(dataStart, dataEnd);
  let data;
  if (entry.method === 0) {
    data = compressed;
  } else if (entry.method === 8) {
    try {
      data = inflateRawSync(compressed);
    } catch (error) {
      throw new Error(
        `MoneyPuck ${source}: could not decompress zip entry "${entry.name}": ${error.message}`,
        { cause: error },
      );
    }
  } else {
    throw new Error(
      `MoneyPuck ${source}: unsupported zip compression method ${entry.method} for "${entry.name}".`,
    );
  }
  if (data.length !== entry.uncompressedSize) {
    throw new Error(
      `MoneyPuck ${source}: zip entry "${entry.name}" size mismatch (expected ${entry.uncompressedSize}, found ${data.length}).`,
    );
  }
  return { name: entry.name, text: data.toString('utf8') };
}

function shotGameIdToCanonical(rawGameId, info, context) {
  const raw = rawGameId.trim();
  if (/^\d{10}$/.test(raw)) {
    if (raw.startsWith(`${info.startYear}02`)) {
      return Number(raw);
    }
  } else if (/^\d{5}$/.test(raw) && raw.startsWith('2')) {
    return Number(`${info.startYear}02${raw.slice(1)}`);
  }
  throw new Error(
    `${context}: unsupported MoneyPuck game_id "${raw}". Expected a current-season game id such as 20001.`,
  );
}

function shotSituation(forSkaters, againstSkaters) {
  if (forSkaters === 5 && againstSkaters === 5) {
    return '5on5';
  }
  if (forSkaters === 5 && againstSkaters === 4) {
    return '5on4';
  }
  if (forSkaters === 4 && againstSkaters === 5) {
    return '4on5';
  }
  return 'other';
}

function parseShotsZip(buffer, info, games, teamAbbrevs) {
  const source = `shots_${info.startYear}.csv`;
  const zipName = `shots_${info.startYear}.zip`;
  const { name: entryName, text } = extractCsvFromZip(buffer, zipName);
  if (!entryName.toLowerCase().startsWith(`shots_${info.startYear}`)) {
    throw new Error(
      `MoneyPuck ${zipName}: unexpected CSV entry "${entryName}" (expected shots_${info.startYear}.csv).`,
    );
  }
  const gameById = new Map(games.map((game) => [game.gameId, game]));
  const reader = createCsvReader(text, source, SHOT_COLUMNS);
  const shots = [];
  const seenShotKeys = new Set();
  const teamsWithShots = new Set();
  const gamesWithShots = new Set();
  for (const { record, lineNumber } of reader.rows()) {
    const context = `MoneyPuck ${source} row ${lineNumber}`;
    const rowSeason = record.season.trim();
    if (rowSeason !== info.startYear) {
      throw new Error(
        `${context}: season "${rowSeason}" does not match expected ${info.startYear}.`,
      );
    }
    if (readBinary(record, 'isPlayoffGame', context)) {
      continue;
    }
    const event = record.event.trim().toUpperCase();
    if (event === BLOCKED_EVENT) {
      continue;
    }
    const outcome = SHOT_OUTCOMES[event];
    if (!outcome) {
      throw new Error(
        `${context}: unsupported shot event "${record.event}" (expected SHOT, GOAL, MISS, or BLOCKED).`,
      );
    }
    const rawGameId = record.game_id;
    const gameId = shotGameIdToCanonical(rawGameId, info, context);
    const game = gameById.get(gameId);
    if (!game) {
      throw new Error(
        `${context}: game_id "${rawGameId}" maps to game ${gameId}, which is missing from all_teams.csv.`,
      );
    }
    const homeTeamCode = readTeamAbbrev(record.homeTeamCode, context, 'homeTeamCode');
    const awayTeamCode = readTeamAbbrev(record.awayTeamCode, context, 'awayTeamCode');
    if (
      homeTeamCode !== game.homeTeamAbbrev ||
      awayTeamCode !== game.awayTeamAbbrev
    ) {
      throw new Error(
        `${context}: teams ${homeTeamCode}/${awayTeamCode} do not match game ${gameId} in all_teams.csv.`,
      );
    }
    const shootingSide = record.team.trim().toUpperCase();
    if (shootingSide !== 'HOME' && shootingSide !== 'AWAY') {
      throw new Error(
        `${context}: column "team" must be HOME or AWAY (found "${record.team}").`,
      );
    }
    const teamCode = readTeamAbbrev(record.teamCode, context, 'teamCode');
    const expectedTeamCode = shootingSide === 'HOME' ? homeTeamCode : awayTeamCode;
    if (teamCode !== expectedTeamCode) {
      throw new Error(
        `${context}: teamCode "${teamCode}" does not match the ${shootingSide} team "${expectedTeamCode}" for game ${gameId}.`,
      );
    }
    assertKnownTeam(teamCode, teamAbbrevs, context);
    const opponentTeamAbbrev = shootingSide === 'HOME' ? awayTeamCode : homeTeamCode;
    const homeSkaters = readNumber(record, 'homeSkatersOnIce', context, {
      integer: true,
      min: 0,
    });
    const awaySkaters = readNumber(record, 'awaySkatersOnIce', context, {
      integer: true,
      min: 0,
    });
    const forSkaters = shootingSide === 'HOME' ? homeSkaters : awaySkaters;
    const againstSkaters = shootingSide === 'HOME' ? awaySkaters : homeSkaters;
    const goal = readBinary(record, 'goal', context);
    const onGoal = readBinary(record, 'shotWasOnGoal', context);
    const eventGoal = outcome === 'goal';
    const eventOnGoal = outcome === 'goal' || outcome === 'shot-on-goal';
    if (goal !== eventGoal) {
      throw new Error(
        `${context}: column "goal" (${record.goal}) disagrees with event "${event}".`,
      );
    }
    if (onGoal !== eventOnGoal) {
      throw new Error(
        `${context}: column "shotWasOnGoal" (${record.shotWasOnGoal}) disagrees with event "${event}".`,
      );
    }
    const emptyNet = readBinary(record, 'shotOnEmptyNet', context);
    const goalieId = readNumber(record, 'goalieIdForShot', context, {
      integer: true,
      min: 0,
    });
    const goalieInNet = !emptyNet && goalieId > 0;
    const shotId = readNumber(record, 'shotID', context, {
      integer: true,
      min: 0,
    });
    const shotKey = `${gameId}:${shotId}`;
    if (seenShotKeys.has(shotKey)) {
      throw new Error(`${context}: duplicates shotID ${shotId} in game ${gameId}.`);
    }
    seenShotKeys.add(shotKey);
    const shotType = readText(record.shotType, context, 'shotType');
    const shooterId = readNumber(record, 'shooterPlayerId', context, {
      integer: true,
      min: 0,
    });
    const shot = {
      shotId,
      gameId,
      teamAbbrev: teamCode,
      opponentTeamAbbrev,
      period: readNumber(record, 'period', context, {
        integer: true,
        min: 1,
      }),
      timeSeconds: readNumber(record, 'time', context, {
        integer: true,
        min: 0,
      }),
      xg: readNumber(record, 'xGoal', context, { min: 0 }),
      distanceFeet: readNumber(record, 'arenaAdjustedShotDistance', context, {
        min: 0,
      }),
      shotDistance: readNumber(record, 'shotDistance', context, { min: 0 }),
      onGoal,
      goal: eventGoal,
      outcome,
      shotType: shotType ? shotType.toUpperCase() : null,
      situation: shotSituation(forSkaters, againstSkaters),
      strength: `${forSkaters}v${againstSkaters}`,
      emptyNet,
      goalieInNet,
      xCord: readNumber(record, 'xCord', context),
      yCord: readNumber(record, 'yCord', context),
      xCordAdjusted: readNumber(record, 'xCordAdjusted', context),
      yCordAdjusted: readNumber(record, 'yCordAdjusted', context),
      arenaAdjustedXCord: readNumber(record, 'arenaAdjustedXCord', context),
      arenaAdjustedYCord: readNumber(record, 'arenaAdjustedYCord', context),
    };
    if (shooterId > 0) {
      shot.playerId = shooterId;
    }
    if (goalieInNet) {
      shot.goalieId = goalieId;
    }
    shots.push(shot);
    teamsWithShots.add(teamCode);
    gamesWithShots.add(gameId);
  }
  if (shots.length === 0) {
    throw new Error(
      `MoneyPuck ${source}: no shot records found for season ${info.startYear} (partial season).`,
    );
  }
  assertTeamCoverage({
    source,
    seasonYear: info.startYear,
    teamAbbrevs,
    coveredTeamAbbrevs: teamsWithShots,
    rowLabel: 'shot rows',
  });
  const gamesWithoutShots = games
    .map((game) => game.gameId)
    .filter((gameId) => !gamesWithShots.has(gameId));
  if (gamesWithoutShots.length > 0) {
    throw new Error(
      `MoneyPuck ${source}: no shot rows for game(s) ${gamesWithoutShots.join(', ')} in season ${info.startYear} (partial season).`,
    );
  }
  return shots;
}

/**
 * MoneyPuck public-download adapter. Only the current-season files listed on
 * https://moneypuck.com/data.htm are requested:
 * - season summaries: teams.csv, skaters.csv, goalies.csv
 * - game-by-game team rows: all_teams.csv (filtered to the current season)
 * - shot data: shots_{startYear}.zip
 *
 * MoneyPuck's shot files exclude blocked attempts. If a blocked row appears,
 * it is omitted instead of fabricating xG; unblocked shots preserve MoneyPuck's
 * published xG and shot attributes.
 */
export async function sync(config) {
  if (!config || typeof config !== 'object') {
    throw adapterError('sync requires a ProviderConfig object.');
  }
  const info = seasonInfo(config.season);
  if (!config.cacheDir) {
    throw adapterError('cacheDir is required.');
  }
  const fetchImpl = config.fetchImpl ?? fetch;
  const now = config.now ?? (() => new Date());
  const logger = config.logger ?? console;
  const cache = createCache({
    dir: config.cacheDir,
    refreshMode: config.refreshMode ?? 'auto',
    fetchImpl,
    logger,
    now,
  });
  const urls = moneypuckUrls(info.season);

  const teams = parseTeamsCsv(await cache.fetchText(urls.teams), info);
  const teamAbbrevs = new Set(teams.map((team) => team.teamAbbrev));
  const skaters = parseSkatersCsv(
    await cache.fetchText(urls.skaters),
    info,
    teamAbbrevs,
  );
  const goalies = parseGoaliesCsv(
    await cache.fetchText(urls.goalies),
    info,
    teamAbbrevs,
  );
  const games = parseGamesCsv(
    await cache.fetchText(urls.games),
    info,
    teams,
  );
  const shots = parseShotsZip(
    await cache.fetchBuffer(urls.shots),
    info,
    games,
    teamAbbrevs,
  );
  const definition = XG_PROVIDER_DEFINITIONS[PROVIDER_ID];
  return {
    providerId: PROVIDER_ID,
    modelVersion: info.modelVersion,
    syncedAt: now().toISOString(),
    capabilities: { ...definition.capabilities },
    attribution: {
      text: definition.attribution.label,
      url: definition.attribution.url,
    },
    teams,
    games,
    skaters,
    goalies,
    shots,
  };
}
