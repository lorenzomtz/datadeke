import { readFile } from 'node:fs/promises';
import { XG_PROVIDER_DEFINITIONS } from '../../../src/lib/providerRegistry.mjs';
import { TEAM_COLORS } from '../team-colors.mjs';
import { createCache } from '../cache.mjs';

const PROVIDER_ID = 'naturalstattrick';
const NST_DATA_HOST = 'data.naturalstattrick.com';
const NST_DATA_ORIGIN = `https://${NST_DATA_HOST}`;
const POLICY_URL = 'https://www.naturalstattrick.com/scraping.php';
const EXPECTED_TEAM_COUNT = Object.keys(TEAM_COLORS).length;
const MAX_LOADS_PER_5_MINUTES = 80;
const MAX_LOADS_PER_HOUR = 180;
const CONSERVATIVE_CONCURRENCY = 2;
const MAX_STEADY_LOADS_PER_MINUTE = 16;

const TEAM_NAMES = Object.freeze({
  ANA: 'Anaheim Ducks',
  BOS: 'Boston Bruins',
  BUF: 'Buffalo Sabres',
  CAR: 'Carolina Hurricanes',
  CBJ: 'Columbus Blue Jackets',
  CGY: 'Calgary Flames',
  CHI: 'Chicago Blackhawks',
  COL: 'Colorado Avalanche',
  DAL: 'Dallas Stars',
  DET: 'Detroit Red Wings',
  EDM: 'Edmonton Oilers',
  FLA: 'Florida Panthers',
  LAK: 'Los Angeles Kings',
  MIN: 'Minnesota Wild',
  MTL: 'Montreal Canadiens',
  NJD: 'New Jersey Devils',
  NSH: 'Nashville Predators',
  NYI: 'New York Islanders',
  NYR: 'New York Rangers',
  OTT: 'Ottawa Senators',
  PHI: 'Philadelphia Flyers',
  PIT: 'Pittsburgh Penguins',
  SEA: 'Seattle Kraken',
  SJS: 'San Jose Sharks',
  STL: 'St Louis Blues',
  TBL: 'Tampa Bay Lightning',
  TOR: 'Toronto Maple Leafs',
  UTA: 'Utah Mammoth',
  VAN: 'Vancouver Canucks',
  VGK: 'Vegas Golden Knights',
  WSH: 'Washington Capitals',
  WPG: 'Winnipeg Jets',
});

const TEAM_ALIASES = Object.freeze({
  ducks: 'ANA',
  bruins: 'BOS',
  sabres: 'BUF',
  hurricanes: 'CAR',
  'blue jackets': 'CBJ',
  flames: 'CGY',
  blackhawks: 'CHI',
  avalanche: 'COL',
  stars: 'DAL',
  'red wings': 'DET',
  oilers: 'EDM',
  panthers: 'FLA',
  kings: 'LAK',
  wild: 'MIN',
  canadiens: 'MTL',
  devils: 'NJD',
  predators: 'NSH',
  islanders: 'NYI',
  rangers: 'NYR',
  senators: 'OTT',
  flyers: 'PHI',
  penguins: 'PIT',
  kraken: 'SEA',
  sharks: 'SJS',
  blues: 'STL',
  lightning: 'TBL',
  'maple leafs': 'TOR',
  mammoth: 'UTA',
  canucks: 'VAN',
  'golden knights': 'VGK',
  capitals: 'WSH',
  jets: 'WPG',
});

function adapterError(message) {
  return new Error(`Natural Stat Trick ${message}`);
}

function seasonInfo(season) {
  const raw = String(season ?? '').trim();
  const match = /^(\d{4})(\d{4})$/.exec(raw);
  if (!match || Number(match[2]) !== Number(match[1]) + 1) {
    throw adapterError(
      `adapter: invalid season "${season}". Use an eight-digit NHL season such as 20262027.`,
    );
  }
  return {
    season: raw,
    startYear: match[1],
    endYear: match[2],
    modelVersion: `naturalstattrick-xg-${match[1]}-${match[2]}`,
  };
}

function normalizeLookupKey(value) {
  return String(value ?? '')
    .replace(/&nbsp;/gi, ' ')
    .toLowerCase()
    .replace(/[.'\u2019]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const TEAM_LOOKUP = new Map();
for (const [abbrev, fullName] of Object.entries(TEAM_NAMES)) {
  TEAM_LOOKUP.set(normalizeLookupKey(abbrev), abbrev);
  TEAM_LOOKUP.set(normalizeLookupKey(fullName), abbrev);
}
for (const [alias, abbrev] of Object.entries(TEAM_ALIASES)) {
  TEAM_LOOKUP.set(normalizeLookupKey(alias), abbrev);
}
// Natural Stat Trick's historical team abbreviations that drop periods.
TEAM_LOOKUP.set('la', 'LAK');
TEAM_LOOKUP.set('nj', 'NJD');
TEAM_LOOKUP.set('sj', 'SJS');
TEAM_LOOKUP.set('tb', 'TBL');
TEAM_LOOKUP.set('stl', 'STL');

const NST_TEAM_CODES = Object.freeze({
  'L.A': 'LAK',
  'N.J': 'NJD',
  'S.J': 'SJS',
  'T.B': 'TBL',
  'ST.L': 'STL',
});

const TABLE_META = Object.freeze({
  team: Object.freeze({
    tableType: 'Team Season Totals',
    tableId: 'teams',
    path: '/teamtable.php',
    strengthState: 'all',
    scoreState: 'all',
    venue: 'both',
  }),
  skater: Object.freeze({
    tableType: 'Player Season Totals (Individual)',
    tableId: 'player_stats',
    path: '/playerteams.php',
    stdoi: 'std',
    strengthState: 'all',
    scoreState: 'all',
    venue: 'both',
  }),
  goalie: Object.freeze({
    tableType: 'Player Season Totals (Goalies)',
    tableId: 'goalie_stats',
    path: '/playerteams.php',
    stdoi: 'g',
    strengthState: 'all',
    scoreState: 'all',
    venue: 'both',
  }),
  gameLog: Object.freeze({
    tableType: 'Team Game Log',
    tableId: 'games',
    path: '/games.php',
    strengthState: 'all',
    scoreState: 'all',
    venue: 'both',
  }),
});

function recordTableFields(tableKey) {
  const meta = TABLE_META[tableKey];
  return {
    tableType: meta.tableType,
    strengthState: meta.strengthState,
    scoreState: meta.scoreState,
    venue: meta.venue,
  };
}

function resolveTeamAbbrev(raw, context) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    throw new Error(`${context}: team value is empty.`);
  }
  const direct = NST_TEAM_CODES[trimmed.toUpperCase()];
  if (direct) {
    return direct;
  }
  if (Object.prototype.hasOwnProperty.call(TEAM_NAMES, trimmed.toUpperCase())) {
    return trimmed.toUpperCase();
  }
  const whole = TEAM_LOOKUP.get(normalizeLookupKey(trimmed));
  if (whole) {
    return whole;
  }
  const parts = trimmed.split(/[\/,]/).map((part) => part.trim()).filter(Boolean);
  if (parts.length > 1) {
    throw new Error(
      `${context}: multi-team value "${trimmed}" cannot be attributed to one team; request split team rows.`,
    );
  }
  for (const part of parts) {
    const code = NST_TEAM_CODES[part.toUpperCase()];
    if (code) {
      return code;
    }
    const resolved = TEAM_LOOKUP.get(normalizeLookupKey(part));
    if (resolved) {
      return resolved;
    }
  }
  throw new Error(`${context}: unknown team "${trimmed}".`);
}

function decodeHtmlEntities(value) {
  return String(value ?? '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}

function htmlText(fragment) {
  return decodeHtmlEntities(
    String(fragment ?? '')
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function extractLinks(fragment) {
  const links = [];
  const anchorPattern = /<a\b([^>]*)>/gi;
  let match;
  while ((match = anchorPattern.exec(String(fragment ?? ''))) !== null) {
    const attrs = match[1];
    const hrefMatch = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
    if (hrefMatch) {
      links.push(decodeHtmlEntities(hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? ''));
    }
  }
  return links;
}

function parseTablesHtml(html) {
  const tables = [];
  const tablePattern = /<table\b([^>]*)>([\s\S]*?)<\/table>/gi;
  let tableMatch;
  while ((tableMatch = tablePattern.exec(html)) !== null) {
    const attrs = tableMatch[1] ?? '';
    const idMatch = /\bid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
    const id = decodeHtmlEntities(idMatch?.[1] ?? idMatch?.[2] ?? idMatch?.[3] ?? '');
    const rows = [];
    // Natural Stat Trick omits closing </tr> tags on data rows; browsers treat
    // them as optional. Stop each row at its close tag or at the next row/section.
    const rowPattern = /<tr\b[^>]*>([\s\S]*?)(?:<\/tr>|(?=<tr\b|<\/tbody\b|<\/thead\b|$))/gi;
    let rowMatch;
    while ((rowMatch = rowPattern.exec(tableMatch[2])) !== null) {
      const cells = [];
      const cellPattern = /<(t[hd])\b[^>]*>([\s\S]*?)<\/\1>/gi;
      let cellMatch;
      while ((cellMatch = cellPattern.exec(rowMatch[1])) !== null) {
        const rawHtml = cellMatch[2];
        cells.push({
          tag: cellMatch[1].toLowerCase(),
          text: htmlText(rawHtml),
          html: rawHtml,
          links: extractLinks(rawHtml),
        });
      }
      if (cells.length > 0) {
        rows.push(cells);
      }
    }
    if (rows.length > 0) {
      tables.push({ id, rows });
    }
  }
  return tables;
}

function normalizeHeader(value) {
  return String(value ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function headerColumns(headerRow) {
  const columns = [];
  const seen = new Map();
  headerRow.forEach((cell, index) => {
    let name = cell.text.trim();
    if (!name) {
      name = `__blank_${index}`;
    }
    const key = normalizeHeader(name);
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    columns.push({
      index,
      raw: name,
      key: count === 0 ? key : `${key}#${count + 1}`,
    });
  });
  return columns;
}

function findColumn(columns, aliases) {
  for (const alias of aliases) {
    const normalized = normalizeHeader(alias);
    const match = columns.find((column) => column.key === normalized);
    if (match) {
      return match.index;
    }
  }
  return null;
}

function requireColumn(columns, aliases, label, source) {
  const index = findColumn(columns, aliases);
  if (index === null) {
    throw adapterError(`${source}: missing required column "${label}".`);
  }
  return index;
}

function headerScore(columns, requiredHeaders) {
  let matched = 0;
  for (const header of requiredHeaders) {
    if (findColumn(columns, [header]) !== null) {
      matched += 1;
    }
  }
  return matched;
}

function extractTable(html, { source, requiredHeaders }) {
  if (typeof html !== 'string' || html.trim() === '') {
    throw adapterError(`${source}: response is empty.`);
  }
  const tables = parseTablesHtml(html);
  if (tables.length === 0) {
    throw adapterError(`${source}: no HTML data table was found (schema drift).`);
  }
  let best = null;
  for (const table of tables) {
    for (let rowIndex = 0; rowIndex < table.rows.length; rowIndex += 1) {
      const row = table.rows[rowIndex];
      if (row.length < 2) {
        continue;
      }
      const columns = headerColumns(row);
      const score = headerScore(columns, requiredHeaders);
      const isHeader = row.some((cell) => cell.tag === 'th');
      const candidateScore = score + (isHeader ? 0.5 : 0);
      if (
        !best ||
        candidateScore > best.score ||
        (candidateScore === best.score &&
          score === requiredHeaders.length &&
          table.rows.length > best.table.rows.length)
      ) {
        best = { table, rowIndex, columns, score, candidateScore };
      }
    }
  }
  if (!best || best.score === 0) {
    throw adapterError(`${source}: could not locate a data table with the expected columns.`);
  }
  const { table, rowIndex, columns } = best;
  const dataRows = [];
  for (let index = rowIndex + 1; index < table.rows.length; index += 1) {
    const row = table.rows[index];
    const allHeader = row.every((cell) => cell.tag === 'th');
    if (allHeader || row.every((cell) => cell.text === '')) {
      continue;
    }
    dataRows.push({ cells: row, lineNumber: index + 1 });
  }
  if (dataRows.length === 0) {
    throw adapterError(`${source}: data table has no data rows.`);
  }
  return { columns, rows: dataRows, tableId: table.id };
}

function cellAt(columns, row, index, source, lineNumber) {
  if (row.cells.length !== columns.length) {
    throw adapterError(
      `${source} row ${lineNumber}: expected ${columns.length} columns, found ${row.cells.length}.`,
    );
  }
  return row.cells[index];
}

function parseNumericCell(raw, { context, label, integer = false, min, allowText = false }) {
  const text = String(raw ?? '').replace(/,/g, '').replace(/%$/, '').trim();
  if (text === '' || text === '-' || text === '—') {
    return null;
  }
  const value = Number(text);
  if (!Number.isFinite(value)) {
    if (allowText) {
      return null;
    }
    throw adapterError(`${context}: column "${label}" must be numeric (found "${text}").`);
  }
  if (integer && !Number.isInteger(value)) {
    throw adapterError(`${context}: column "${label}" must be an integer (found "${text}").`);
  }
  if (min !== undefined && value < min) {
    throw adapterError(
      `${context}: column "${label}" must be at least ${min} (found "${text}").`,
    );
  }
  return value;
}

function readRequiredNumber(columns, row, aliases, label, source, context, options = {}) {
  const index = requireColumn(columns, aliases, label, source);
  const cell = cellAt(columns, row, index, source, row.lineNumber ?? context);
  const value = parseNumericCell(cell.text, { ...options, context, label });
  if (value === null) {
    throw adapterError(`${context}: column "${label}" is missing or empty.`);
  }
  return value;
}

function readOptionalNumber(columns, row, aliases, context, options = {}) {
  const index = findColumn(columns, aliases);
  if (index === null) {
    return null;
  }
  const cell = cellAt(columns, row, index, context, row.lineNumber ?? 0);
  return parseNumericCell(cell.text, {
    ...options,
    context,
    label: options.label ?? aliases[0],
  });
}

function parseToiToSeconds(raw, context, label = 'TOI') {
  const text = String(raw ?? '').trim();
  if (!text || text === '-') {
    throw adapterError(`${context}: column "${label}" is missing or empty.`);
  }
  let seconds;
  if (/^\d+:\d{1,2}$/.test(text)) {
    const [minutes, secs] = text.split(':').map(Number);
    if (secs >= 60) {
      throw adapterError(`${context}: column "${label}" has invalid seconds (found "${text}").`);
    }
    seconds = minutes * 60 + secs;
  } else if (/^\d+:\d{1,2}:\d{1,2}$/.test(text)) {
    const [hours, minutes, secs] = text.split(':').map(Number);
    if (minutes >= 60 || secs >= 60) {
      throw adapterError(`${context}: column "${label}" has invalid clock value (found "${text}").`);
    }
    seconds = hours * 3600 + minutes * 60 + secs;
  } else {
    const minutes = Number(text.replace(/,/g, ''));
    if (!Number.isFinite(minutes) || minutes < 0) {
      throw adapterError(`${context}: column "${label}" must be a TOI clock or finite minutes.`);
    }
    seconds = Math.round(minutes * 60);
  }
  if (!Number.isFinite(seconds) || seconds < 0) {
    throw adapterError(`${context}: column "${label}" must be non-negative.`);
  }
  return seconds;
}

function readToiSeconds(columns, row, source, context) {
  let index = findColumn(columns, ['toi']);
  if (index !== null) {
    const cell = cellAt(columns, row, index, source, row.lineNumber ?? 0);
    return parseToiToSeconds(cell.text, context, 'TOI');
  }
  index = findColumn(columns, ['toi/gp']);
  if (index !== null) {
    const cell = cellAt(columns, row, index, source, row.lineNumber ?? 0);
    const perGameSeconds = parseToiToSeconds(cell.text, context, 'TOI/GP');
    const gamesIndex = findColumn(columns, ['gp']);
    if (gamesIndex === null) {
      return perGameSeconds;
    }
    const gamesCell = cellAt(columns, row, gamesIndex, source, row.lineNumber ?? 0);
    const games = Number(gamesCell.text.replace(/,/g, '').trim());
    if (!Number.isFinite(games) || !Number.isInteger(games) || games <= 0) {
      throw adapterError(
        `${context}: column "GP" must be a positive integer when TOI/GP is used (found "${gamesCell.text}").`,
      );
    }
    return Math.round(perGameSeconds * games);
  }
  throw adapterError(`${source}: missing required column "TOI".`);
}

function readPlayerId(columns, row, source, context) {
  const index = requireColumn(columns, ['player'], 'Player', source);
  const cell = cellAt(columns, row, index, source, row.lineNumber ?? 0);
  const candidates = [cell.html, ...cell.links];
  for (const candidate of candidates) {
    const match = /(?:[?&]|^)playerid=(\d+)/i.exec(candidate) ?? /playerid[\/=](\d+)/i.exec(candidate);
    if (match) {
      const playerId = Number(match[1]);
      if (Number.isInteger(playerId) && playerId > 0) {
        return { playerId, playerName: cell.text };
      }
    }
  }
  const textMatch = /(\d{4,})/.exec(cell.text);
  if (textMatch) {
    const playerId = Number(textMatch[1]);
    if (Number.isInteger(playerId) && playerId > 0) {
      return { playerId, playerName: cell.text };
    }
  }
  throw adapterError(
    `${context}: column "Player" must link to a numeric playerid (missing in "${cell.text}").`,
  );
}

function readGameId(columns, row, info, source, context) {
  const index = requireColumn(columns, ['game'], 'Game', source);
  const cell = cellAt(columns, row, index, source, row.lineNumber ?? 0);
  let rawId = null;
  const rowCells = Array.isArray(row.cells) ? row.cells : [cell];
  const candidates = [cell.html, ...rowCells.flatMap((candidate) => candidate.links)];
  for (const candidate of candidates) {
    const match = /(?:[?&]|^)game=(\d+)/i.exec(candidate);
    if (match) {
      rawId = match[1];
      break;
    }
  }
  if (!rawId) {
    const textMatch = /\bgame\s*#?\s*(\d{3,})\b/i.exec(cell.text);
    if (textMatch) {
      rawId = textMatch[1];
    }
  }
  if (!rawId) {
    const canonical = /\b(20\d{8})\b/.exec(cell.text);
    if (canonical) {
      rawId = canonical[1];
    }
  }
  if (!rawId) {
    throw adapterError(
      `${context}: column "Game" must link to a game id (missing in "${cell.text}").`,
    );
  }
  if (/^\d{10}$/.test(rawId)) {
    if (!rawId.startsWith(info.startYear)) {
      throw adapterError(
        `${context}: game id "${rawId}" does not belong to season ${info.season}.`,
      );
    }
    return { gameId: Number(rawId), gameText: cell.text };
  }
  if (/^\d{5}$/.test(rawId) && rawId.startsWith('2')) {
    return {
      gameId: Number(`${info.startYear}02${rawId.slice(1)}`),
      gameText: cell.text,
    };
  }
  if (/^\d{4}$/.test(rawId)) {
    return {
      gameId: Number(`${info.startYear}02${rawId.padStart(4, '0')}`),
      gameText: cell.text,
    };
  }
  throw adapterError(`${context}: unsupported Natural Stat Trick game id "${rawId}".`);
}

function splitScoreSide(raw, context) {
  const match = /^(.*?)\s+(\d+)$/.exec(raw.trim());
  if (!match) {
    throw new Error(`${context}: could not parse team and score from "${raw}".`);
  }
  return { teamText: match[1].trim(), score: Number(match[2]) };
}

function parseGameSides(gameText, context) {
  const text = String(gameText ?? '').trim();
  const dashIndex = text.indexOf(' - ');
  const rest = dashIndex === -1 ? text : text.slice(dashIndex + 3).trim();
  const commaIndex = rest.lastIndexOf(',');
  if (commaIndex === -1) {
    throw adapterError(
      `${context}: could not parse away/home teams and scores from "${text}".`,
    );
  }
  const left = rest.slice(0, commaIndex).trim();
  const right = rest.slice(commaIndex + 1).trim();
  const first = splitScoreSide(left, context);
  const second = splitScoreSide(right, context);
  return {
    awayAbbrev: resolveTeamAbbrev(first.teamText, context),
    awayScore: first.score,
    homeAbbrev: resolveTeamAbbrev(second.teamText, context),
    homeScore: second.score,
  };
}

function buildRequestPlan(season) {
  const baseQuery = {
    fromseason: season,
    thruseason: season,
    stype: '2',
    sit: 'all',
    score: 'all',
  };
  const queries = {
    team: {
      ...baseQuery,
      rate: 'n',
      team: 'all',
      loc: 'B',
      gpfilt: 'none',
      fd: '',
      td: '',
      tgp: '410',
    },
    skater: {
      ...baseQuery,
      rate: 'n',
      stdoi: TABLE_META.skater.stdoi,
      team: 'ALL',
      pos: 'S',
      loc: 'B',
      toi: '0',
      gpfilt: 'none',
      fd: '',
      td: '',
      tgp: '410',
      lines: 'multi',
      draftteam: 'ALL',
    },
    goalie: {
      ...baseQuery,
      rate: 'n',
      stdoi: TABLE_META.goalie.stdoi,
      team: 'ALL',
      pos: 'G',
      loc: 'B',
      toi: '0',
      gpfilt: 'none',
      fd: '',
      td: '',
      tgp: '410',
      lines: 'multi',
      draftteam: 'ALL',
    },
    gameLog: {
      ...baseQuery,
      rate: 'n',
      team: 'All',
      loc: 'B',
    },
  };
  const urls = {};
  const tables = {};
  for (const [key, meta] of Object.entries(TABLE_META)) {
    const query = queries[key];
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries(query)) {
      params.set(name, String(value));
    }
    urls[key] = assertApprovedUrl(`${NST_DATA_ORIGIN}${meta.path}?${params.toString()}`);
    tables[key] = {
      tableType: meta.tableType,
      tableId: meta.tableId,
      path: `${meta.path}${meta.stdoi ? `?stdoi=${meta.stdoi}` : ''}`,
      strengthState: meta.strengthState,
      scoreState: meta.scoreState,
      venue: meta.venue,
      settings: { ...query },
    };
  }
  return {
    urls: Object.freeze(urls),
    tableContext: {
      tableType: 'aggregate-tables',
      strengthState: 'all',
      scoreState: 'all',
      venue: 'both',
      settings: { ...baseQuery, rate: 'n' },
      tables,
    },
  };
}

function assertTeamCoverage(source, coveredTeams) {
  const missing = Object.keys(TEAM_COLORS)
    .filter((abbrev) => !coveredTeams.has(abbrev))
    .sort();
  if (missing.length > 0) {
    throw adapterError(
      `${source}: missing aggregate rows for team(s) ${missing.join(', ')} (partial season or schema drift).`,
    );
  }
}

function parseTeamTable(html) {
  const source = 'teamtable.php';
  const table = extractTable(html, {
    source,
    requiredHeaders: ['Team', 'GP', 'TOI', 'GF', 'GA', 'xGF', 'xGA'],
  });
  const columns = table.columns;
  const records = [];
  const coveredTeams = new Set();
  for (const row of table.rows) {
    const context = `Natural Stat Trick ${source} row ${row.lineNumber}`;
    const teamIndex = requireColumn(columns, ['team'], 'Team', source);
    const teamCell = cellAt(columns, row, teamIndex, source, row.lineNumber);
    const teamAbbrev = resolveTeamAbbrev(teamCell.text, context);
    if (coveredTeams.has(teamAbbrev)) {
      throw adapterError(`${context}: duplicates team "${teamAbbrev}".`);
    }
    coveredTeams.add(teamAbbrev);
    const record = {
      teamAbbrev,
      gamesPlayed: readOptionalNumber(columns, row, ['gp'], context, {
        integer: true,
        min: 0,
      }),
      toiSeconds: readToiSeconds(columns, row, source, context),
      goalsFor: readRequiredNumber(columns, row, ['gf'], 'GF', source, context, { min: 0 }),
      goalsAgainst: readRequiredNumber(columns, row, ['ga'], 'GA', source, context, { min: 0 }),
      xgFor: readRequiredNumber(columns, row, ['xgf'], 'xGF', source, context, { min: 0 }),
      xgAgainst: readRequiredNumber(columns, row, ['xga'], 'xGA', source, context, { min: 0 }),
      ...recordTableFields('team'),
    };
    const xgPct = readOptionalNumber(columns, row, ['xgf%', 'xg%'], context, { min: 0 });
    if (xgPct !== null) {
      record.xgPct = xgPct;
    }
    const attempts = readOptionalNumber(columns, row, ['cf'], context, { min: 0 });
    if (attempts !== null) {
      record.attempts = attempts;
    }
    const shotsOnGoal = readOptionalNumber(columns, row, ['sf'], context, { min: 0 });
    if (shotsOnGoal !== null) {
      record.shotsOnGoal = shotsOnGoal;
    }
    const optionalMetrics = [
      ['ca', 'corsiAgainst'],
      ['ff', 'fenwickFor'],
      ['fa', 'fenwickAgainst'],
      ['scf', 'scoringChancesFor'],
      ['sca', 'scoringChancesAgainst'],
      ['hdcf', 'highDangerChancesFor'],
      ['hdca', 'highDangerChancesAgainst'],
      ['w', 'wins'],
      ['l', 'losses'],
      ['otl', 'otLosses'],
      ['points', 'points'],
      ['pts', 'points'],
    ];
    for (const [alias, field] of optionalMetrics) {
      const value = readOptionalNumber(columns, row, [alias], context, { min: 0 });
      if (value !== null) {
        record[field] = value;
      }
    }
    records.push(record);
  }
  assertTeamCoverage(source, coveredTeams);
  if (records.length !== EXPECTED_TEAM_COUNT) {
    throw adapterError(
      `${source}: expected ${EXPECTED_TEAM_COUNT} team rows, found ${records.length}.`,
    );
  }
  return records.sort((left, right) => left.teamAbbrev.localeCompare(right.teamAbbrev));
}

function sumOptionalNumbers(rows, field) {
  let total = 0;
  for (const row of rows) {
    const value = row[field];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return null;
    }
    total += value;
  }
  return total;
}

function weightedAverage(rows, field, weightField) {
  if (rows.length === 1) {
    const value = rows[0][field];
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  }
  let weightedTotal = 0;
  let totalWeight = 0;
  for (const row of rows) {
    const value = row[field];
    const weight = row[weightField];
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      typeof weight !== 'number' ||
      !Number.isFinite(weight)
    ) {
      return null;
    }
    weightedTotal += value * weight;
    totalWeight += weight;
  }
  return totalWeight > 0 ? weightedTotal / totalWeight : null;
}

function parsePlayerTable(html, { source, playerType }) {
  const requiredHeaders =
    playerType === 'goalie'
      ? ['Player', 'Team', 'TOI', 'xG Against', 'Goals Against']
      : ['Player', 'Team', 'TOI', 'Goals', 'ixG'];
  const table = extractTable(html, { source, requiredHeaders });
  const columns = table.columns;
  const groups = new Map();
  const coveredTeams = new Set();
  for (const row of table.rows) {
    const context = `Natural Stat Trick ${source} row ${row.lineNumber}`;
    const { playerId, playerName } = readPlayerId(columns, row, source, context);
    const teamIndex = requireColumn(columns, ['team'], 'Team', source);
    const teamCell = cellAt(columns, row, teamIndex, source, row.lineNumber);
    const teamAbbrev = resolveTeamAbbrev(teamCell.text, context);
    coveredTeams.add(teamAbbrev);
    const teamRow = {
      playerId,
      teamAbbrev,
      playerName,
      toiSeconds: readToiSeconds(columns, row, source, context),
      gamesPlayed: readOptionalNumber(columns, row, ['gp'], context, {
        integer: true,
        min: 0,
      }),
    };
    const positionIndex = findColumn(columns, ['position', 'pos']);
    if (positionIndex !== null) {
      const positionCell = cellAt(columns, row, positionIndex, source, row.lineNumber);
      if (positionCell.text) {
        teamRow.position = positionCell.text;
      }
    }
    if (playerType === 'goalie') {
      teamRow.xg = readRequiredNumber(
        columns,
        row,
        ['xg against', 'xga', 'xgagainst', 'xg'],
        'xG Against',
        source,
        context,
        { min: 0 },
      );
      teamRow.goals = readRequiredNumber(
        columns,
        row,
        ['goals against', 'ga'],
        'Goals Against',
        source,
        context,
        { min: 0 },
      );
      teamRow.shotsAgainst = readOptionalNumber(
        columns,
        row,
        ['shots against', 'sa'],
        context,
        { min: 0 },
      );
      teamRow.gsaa = readOptionalNumber(columns, row, ['gsaa'], context);
      teamRow.saves = readOptionalNumber(columns, row, ['saves'], context, { min: 0 });
      teamRow.savePct = readOptionalNumber(columns, row, ['sv%', 'sv pct'], context, { min: 0 });
      teamRow.goalsAgainstAverage = readOptionalNumber(columns, row, ['gaa'], context, { min: 0 });
    } else {
      teamRow.xg = readRequiredNumber(
        columns,
        row,
        ['ixg', 'individual xg', 'xg'],
        'ixG',
        source,
        context,
        { min: 0 },
      );
      teamRow.goals = readRequiredNumber(
        columns,
        row,
        ['goals', 'g'],
        'Goals',
        source,
        context,
        { min: 0 },
      );
      teamRow.shotsOnGoal = readOptionalNumber(columns, row, ['shots', 'isf'], context, {
        min: 0,
      });
      teamRow.attempts = readOptionalNumber(columns, row, ['icf'], context, { min: 0 });
      teamRow.assists = readOptionalNumber(columns, row, ['assists', 'a'], context, { min: 0 });
      teamRow.points = readOptionalNumber(columns, row, ['total points', 'points', 'pts'], context, {
        min: 0,
      });
    }
    let group = groups.get(playerId);
    if (!group) {
      group = { playerId, rows: [], teams: new Set() };
      groups.set(playerId, group);
    }
    if (group.teams.has(teamAbbrev)) {
      throw adapterError(
        `${context}: duplicates playerId ${playerId} for team "${teamAbbrev}".`,
      );
    }
    group.teams.add(teamAbbrev);
    group.rows.push(teamRow);
  }
  assertTeamCoverage(source, coveredTeams);
  const records = [...groups.values()].map((group) => {
    const rows = group.rows;
    const canonical = [...rows].sort(
      (left, right) =>
        (right.gamesPlayed ?? -1) - (left.gamesPlayed ?? -1) ||
        right.toiSeconds - left.toiSeconds ||
        left.teamAbbrev.localeCompare(right.teamAbbrev),
    )[0];
    const record = {
      playerId: group.playerId,
      teamAbbrev: canonical.teamAbbrev,
      playerName: canonical.playerName ?? rows.find((row) => row.playerName)?.playerName,
      toiSeconds: rows.reduce((total, row) => total + row.toiSeconds, 0),
      ...recordTableFields(playerType === 'goalie' ? 'goalie' : 'skater'),
    };
    if (record.playerName === undefined) {
      delete record.playerName;
    }
    const position = canonical.position ?? rows.find((row) => row.position)?.position;
    if (position) {
      record.position = position;
    }
    const gamesPlayed = sumOptionalNumbers(rows, 'gamesPlayed');
    if (gamesPlayed !== null) {
      record.gamesPlayed = gamesPlayed;
    }
    record.xg = rows.reduce((total, row) => total + row.xg, 0);
    record.goals = rows.reduce((total, row) => total + row.goals, 0);
    if (playerType === 'goalie') {
      const shotsAgainst = sumOptionalNumbers(rows, 'shotsAgainst');
      if (shotsAgainst !== null) {
        record.attempts = shotsAgainst;
        record.shotsOnGoal = shotsAgainst;
      }
      const gsaa = sumOptionalNumbers(rows, 'gsaa');
      if (gsaa !== null) {
        // Natural Stat Trick GSAA is goals saved above average, not xG-based GSAx.
        record.goalsSavedAboveAverage = gsaa;
      }
      const saves = sumOptionalNumbers(rows, 'saves');
      if (saves !== null) {
        record.saves = saves;
      }
      const savePct = weightedAverage(rows, 'savePct', 'shotsAgainst');
      if (savePct !== null) {
        record.savePct = savePct;
      }
      const goalsAgainstAverage = weightedAverage(rows, 'goalsAgainstAverage', 'toiSeconds');
      if (goalsAgainstAverage !== null) {
        record.goalsAgainstAverage = goalsAgainstAverage;
      }
    } else {
      const shotsOnGoal = sumOptionalNumbers(rows, 'shotsOnGoal');
      if (shotsOnGoal !== null) {
        record.shotsOnGoal = shotsOnGoal;
      }
      const attempts = sumOptionalNumbers(rows, 'attempts');
      if (attempts !== null) {
        record.attempts = attempts;
      }
      const assists = sumOptionalNumbers(rows, 'assists');
      if (assists !== null) {
        record.assists = assists;
      }
      const points = sumOptionalNumbers(rows, 'points');
      if (points !== null) {
        record.points = points;
      }
    }
    return record;
  });
  return records.sort((left, right) => left.playerId - right.playerId);
}

function parseGameTable(html, info) {
  const source = 'games.php';
  const table = extractTable(html, {
    source,
    requiredHeaders: ['Game', 'Team', 'TOI', 'GF', 'GA', 'xGF', 'xGA'],
  });
  const columns = table.columns;
  const rowsByGame = new Map();
  const coveredTeams = new Set();
  for (const row of table.rows) {
    const context = `Natural Stat Trick ${source} row ${row.lineNumber}`;
    const { gameId, gameText } = readGameId(columns, row, info, source, context);
    const teamIndex = requireColumn(columns, ['team'], 'Team', source);
    const teamCell = cellAt(columns, row, teamIndex, source, row.lineNumber);
    const teamAbbrev = resolveTeamAbbrev(teamCell.text, context);
    if (!Object.prototype.hasOwnProperty.call(TEAM_COLORS, teamAbbrev)) {
      throw adapterError(`${context}: unknown team abbreviation "${teamAbbrev}".`);
    }
    coveredTeams.add(teamAbbrev);
    const toiSeconds = readToiSeconds(columns, row, source, context);
    const goalsFor = readRequiredNumber(columns, row, ['gf'], 'GF', source, context, { min: 0 });
    const goalsAgainst = readRequiredNumber(columns, row, ['ga'], 'GA', source, context, {
      min: 0,
    });
    const xgFor = readRequiredNumber(columns, row, ['xgf'], 'xGF', source, context, { min: 0 });
    const xgAgainst = readRequiredNumber(columns, row, ['xga'], 'xGA', source, context, {
      min: 0,
    });
    const shotsOnGoalFor = readOptionalNumber(columns, row, ['sf'], context, { min: 0 });
    const xgPct = readOptionalNumber(columns, row, ['xgf%'], context, { min: 0 });
    const sideContext = {
      teamAbbrev,
      toiSeconds,
      goalsFor,
      goalsAgainst,
      xgFor,
      xgAgainst,
      shotsOnGoalFor,
      xgPct,
      gameText,
    };
    let gameEntry = rowsByGame.get(gameId);
    if (!gameEntry) {
      gameEntry = { gameId, sides: [] };
      rowsByGame.set(gameId, gameEntry);
    }
    if (gameEntry.sides.some((side) => side.teamAbbrev === teamAbbrev)) {
      throw adapterError(`${context}: duplicates team "${teamAbbrev}" for game ${gameId}.`);
    }
    gameEntry.sides.push(sideContext);
  }
  const games = [];
  for (const entry of [...rowsByGame.values()].sort((left, right) => left.gameId - right.gameId)) {
    if (entry.sides.length !== 2) {
      throw adapterError(
        `Natural Stat Trick ${source}: game ${entry.gameId} must have two team rows, found ${entry.sides.length}.`,
      );
    }
    const parsed = parseGameSides(entry.sides[0].gameText, `${source} game ${entry.gameId}`);
    const awaySide = entry.sides.find((side) => side.teamAbbrev === parsed.awayAbbrev);
    const homeSide = entry.sides.find((side) => side.teamAbbrev === parsed.homeAbbrev);
    if (!awaySide || !homeSide || awaySide === homeSide) {
      const rowsLabel = entry.sides.map((side) => side.teamAbbrev).join(', ');
      throw adapterError(
        `${source}: game ${entry.gameId} score text "${entry.sides[0].gameText}" does not match team rows ${rowsLabel}.`,
      );
    }
    const record = {
      gameId: entry.gameId,
      homeTeamAbbrev: homeSide.teamAbbrev,
      awayTeamAbbrev: awaySide.teamAbbrev,
      xgHome: homeSide.xgFor,
      xgAway: awaySide.xgFor,
      goalsHome: homeSide.goalsFor,
      goalsAway: awaySide.goalsFor,
      ...recordTableFields('gameLog'),
    };
    if (homeSide.shotsOnGoalFor !== null) {
      record.shotsOnGoalHome = homeSide.shotsOnGoalFor;
    }
    if (awaySide.shotsOnGoalFor !== null) {
      record.shotsOnGoalAway = awaySide.shotsOnGoalFor;
    }
    if (homeSide.xgPct !== null) {
      record.xgPctHome = homeSide.xgPct;
    }
    if (awaySide.xgPct !== null) {
      record.xgPctAway = awaySide.xgPct;
    }
    games.push(record);
  }
  if (games.length === 0) {
    throw adapterError(`${source}: no game-log rows found for season ${info.season}.`);
  }
  assertTeamCoverage(source, coveredTeams);
  return games;
}

function assertApprovedUrl(url) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.hostname !== NST_DATA_HOST) {
    throw adapterError(
      `adapter refused unapproved request host "${parsed.hostname}". Only ${NST_DATA_HOST} paths are allowed.`,
    );
  }
  if (parsed.searchParams.has('key')) {
    throw adapterError('adapter refused a URL containing an access key; use the nst-key header.');
  }
  return url;
}

function unavailableReason(kind, details = {}) {
  if (kind === 'missing-key') {
    const fileHint = details.credentialPath
      ? ` The key file at ${details.credentialPath} was ${
          details.unreadable ? 'unreadable' : 'empty or missing'
        }.`
      : '';
    return (
      `Natural Stat Trick access key is missing or empty.${fileHint} Set NATURALSTATTRICK_KEY ` +
      `(or NATURALSTATTRICK_KEY_FILE / --credentials-dir with naturalstattrick.key) to an ` +
      `approved free key requested at ${POLICY_URL}.`
    );
  }
  if (kind === 'rejected-key') {
    return (
      `Natural Stat Trick rejected the configured access key (or the key is not approved yet). ` +
      `Verify or request an approved free key at ${POLICY_URL} and update NATURALSTATTRICK_KEY ` +
      `(or NATURALSTATTRICK_KEY_FILE).`
    );
  }
  const retryAfter = details.retryAfter
    ? ` Provider Retry-After: ${String(details.retryAfter).trim()}.`
    : '';
  return (
    `Natural Stat Trick rate limit or usage-token budget reached ` +
    `(${MAX_LOADS_PER_5_MINUTES} loads per 5 minutes and ${MAX_LOADS_PER_HOUR} loads per hour; ` +
    `10 burst and 10 standard tokens per load). Wait for tokens to regenerate or reuse the ` +
    `local cache, then retry.${retryAfter} Policy: ${POLICY_URL}.`
  );
}

class NstAccessFailure extends Error {
  constructor(kind, message) {
    super(message);
    this.name = 'NstAccessFailure';
    this.kind = kind;
  }
}

class NstRateBudgetError extends Error {
  constructor() {
    super(unavailableReason('rate-limited'));
    this.name = 'NstRateBudgetError';
    this.nonRetryable = true;
  }
}

function createRateLimitedFetch(fetchImpl, config) {
  const nowMs = config.nowMs ?? (() => Date.now());
  const perMinute = Math.max(
    1,
    Math.min(
      Number.isFinite(config.rateLimitPerMinute) && config.rateLimitPerMinute > 0
        ? config.rateLimitPerMinute
        : 60,
      MAX_STEADY_LOADS_PER_MINUTE,
    ),
  );
  const maxConcurrent = Math.max(
    1,
    Math.min(
      Math.floor(
        Number.isFinite(config.concurrency) && config.concurrency > 0 ? config.concurrency : 1,
      ),
      CONSERVATIVE_CONCURRENCY,
    ),
  );
  const timestamps = [];
  let active = 0;
  const waiters = [];

  function prune(now) {
    while (timestamps.length > 0 && now - timestamps[0] >= 60 * 60 * 1000) {
      timestamps.shift();
    }
  }

  function windowCount(now, windowMs) {
    return timestamps.filter((timestamp) => now - timestamp < windowMs).length;
  }

  function reserveSlot() {
    const now = nowMs();
    prune(now);
    if (
      windowCount(now, 60 * 60 * 1000) >= MAX_LOADS_PER_HOUR ||
      windowCount(now, 5 * 60 * 1000) >= MAX_LOADS_PER_5_MINUTES ||
      windowCount(now, 60 * 1000) >= perMinute
    ) {
      throw new NstRateBudgetError();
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
      const next = waiters.shift();
      next();
    }
  }

  async function limitedFetchWithRedirects(url, init) {
    let response;
    try {
      response = await fetchImpl(url, { ...init, redirect: 'error' });
    } catch (error) {
      if (/redirect/i.test(String(error?.message ?? ''))) {
        throw new NstAccessFailure(
          'rejected-key',
          `redirect from ${NST_DATA_HOST} was blocked as a possible key/login rejection.`,
        );
      }
      throw error;
    }
    if (response?.url) {
      try {
        const finalHost = new URL(response.url).hostname;
        if (finalHost !== NST_DATA_HOST) {
          throw new NstAccessFailure(
            'rejected-key',
            `response from unapproved host "${finalHost}" was blocked.`,
          );
        }
      } catch (error) {
        if (error instanceof NstAccessFailure) {
          throw error;
        }
      }
    }
    return response;
  }

  return async function limitedFetch(url, init) {
    await acquire();
    try {
      reserveSlot();
      return await limitedFetchWithRedirects(url, init);
    } finally {
      release();
    }
  };
}

function errorChain(error) {
  const chain = [];
  const seen = new Set();
  let current = error;
  while (current && !seen.has(current) && chain.length < 8) {
    seen.add(current);
    chain.push(current);
    current = current.cause;
  }
  return chain;
}

function classifyAccessError(error) {
  const chain = errorChain(error);
  for (const item of chain) {
    if (item instanceof NstRateBudgetError) {
      return item.message;
    }
    if (item instanceof NstAccessFailure) {
      return unavailableReason(item.kind);
    }
  }
  for (const item of chain) {
    const status = item?.status;
    const message = String(item?.message ?? '');
    if (status === 401 || status === 403 || /\bHTTP (?:401|403)\b/.test(message)) {
      return unavailableReason('rejected-key');
    }
    if (status === 429 || /\bHTTP 429\b/.test(message)) {
      return unavailableReason('rate-limited', { retryAfter: item.retryAfter });
    }
    if (/too many requests|rate limit|usage token/i.test(message) && /HTTP \d{3}/i.test(message)) {
      return unavailableReason('rate-limited', { retryAfter: item.retryAfter });
    }
    if (/invalid access key|unapproved key|key not approved|access key rejected/i.test(message)) {
      return unavailableReason('rejected-key');
    }
  }
  return null;
}

function detectBlockedPage(html, source) {
  if (typeof html !== 'string') {
    return;
  }
  const text = htmlText(html).slice(0, 4000);
  if (
    /invalid(?: or missing)? access key|access key (?:is )?(?:required|invalid|rejected|missing|expired|not approved)|key not approved|unapproved key|key rejected|unauthorized|forbidden/i.test(
      text,
    ) ||
    (!/<table\b/i.test(html) && /\b(?:log ?in|sign ?in)\b/i.test(text))
  ) {
    throw new NstAccessFailure('rejected-key', `${source}: access key rejected.`);
  }
  if (
    /rate limit|too many requests|usage token|token limit|token budget|quota exceeded/i.test(text)
  ) {
    throw new NstAccessFailure('rate-limited', `${source}: rate limited.`);
  }
}

async function readAccessKey(config) {
  const envKey = config.env?.NATURALSTATTRICK_KEY;
  if (typeof envKey === 'string' && envKey.trim()) {
    return { key: envKey.trim() };
  }
  if (config.credentialPath) {
    try {
      const fileKey = (await readFile(config.credentialPath, 'utf8')).trim();
      if (fileKey) {
        return { key: fileKey };
      }
      return { key: null, unreadable: false };
    } catch {
      return { key: null, unreadable: true };
    }
  }
  return { key: null, unreadable: false };
}

/**
 * Natural Stat Trick aggregate-table adapter. Requests only approved key-based
 * pages on data.naturalstattrick.com (never www.naturalstattrick.com), sends
 * the key in the nst-key header, and respects the provider's published usage
 * token limits (80 loads per 5 minutes, 180 loads per hour).
 */
export async function sync(config) {
  if (!config || typeof config !== 'object') {
    throw adapterError('adapter sync requires a ProviderConfig object.');
  }
  const info = seasonInfo(config.season);
  if (!config.cacheDir) {
    throw adapterError('adapter cacheDir is required.');
  }
  const access = await readAccessKey(config);
  if (!access.key) {
    return {
      status: 'unavailable',
      reason: unavailableReason('missing-key', {
        credentialPath: config.credentialPath,
        unreadable: access.unreadable,
      }),
    };
  }
  const accessKey = access.key;
  const baseFetch = config.fetchImpl ?? fetch;
  const now = config.now ?? (() => new Date());
  const logger = config.logger ?? console;
  const limitedFetch = createRateLimitedFetch(baseFetch, {
    rateLimitPerMinute: config.rateLimitPerMinute,
    concurrency: config.concurrency,
    nowMs: () => now().getTime(),
  });
  const cache = createCache({
    dir: config.cacheDir,
    refreshMode: config.refreshMode ?? 'auto',
    fetchImpl: limitedFetch,
    logger,
    now,
  });
  const plan = buildRequestPlan(info.season);
  const authorization = { headers: { 'nst-key': accessKey } };
  const definition = XG_PROVIDER_DEFINITIONS[PROVIDER_ID];

  try {
    const teamHtml = await cache.fetchText(plan.urls.team, authorization);
    detectBlockedPage(teamHtml, 'teamtable.php');
    const teams = parseTeamTable(teamHtml);

    const skaterHtml = await cache.fetchText(plan.urls.skater, authorization);
    detectBlockedPage(skaterHtml, 'playerteams.php?stdoi=std');
    const skaters = parsePlayerTable(skaterHtml, {
      source: 'playerteams.php?stdoi=std',
      playerType: 'skater',
    });

    const goalieHtml = await cache.fetchText(plan.urls.goalie, authorization);
    detectBlockedPage(goalieHtml, 'playerteams.php?stdoi=g');
    const goalies = parsePlayerTable(goalieHtml, {
      source: 'playerteams.php?stdoi=g',
      playerType: 'goalie',
    });

    const gameHtml = await cache.fetchText(plan.urls.gameLog, authorization);
    detectBlockedPage(gameHtml, 'games.php');
    const games = parseGameTable(gameHtml, info);

    return {
      providerId: PROVIDER_ID,
      modelVersion: info.modelVersion,
      syncedAt: now().toISOString(),
      capabilities: { ...definition.capabilities },
      attribution: {
        text: definition.attribution.label,
        url: definition.attribution.url,
      },
      tableContext: plan.tableContext,
      teams,
      games,
      skaters,
      goalies,
      shots: [],
    };
  } catch (error) {
    const unavailable = classifyAccessError(error);
    if (unavailable) {
      logger.warn?.(unavailable);
      return { status: 'unavailable', reason: unavailable };
    }
    throw error;
  }
}

export default { sync };
