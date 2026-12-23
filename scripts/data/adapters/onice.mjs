import { readFile } from 'node:fs/promises';
import { XG_PROVIDER_DEFINITIONS } from '../../../src/lib/providerRegistry.mjs';
import { TEAM_COLORS } from '../team-colors.mjs';
import { createCache } from '../cache.mjs';

const PROVIDER_ID = 'onice';
const API_ORIGIN = 'https://onice.dev';
const API_BASE = `${API_ORIGIN}/api/v1`;
const PLANS_URL = 'https://onice.dev/developers/plans/';
const TERMS_URL = 'https://onice.dev/terms/';
const EXPECTED_TEAM_COUNT = Object.keys(TEAM_COLORS).length;
const MAX_CALLS_PER_MINUTE = 30;
const MAX_CREDITS_PER_DAY = 100;
const MAX_CREDITS_PER_MONTH = 3000;
const FREE_PLAN_MAX_SEASONS = 2;
const PAGE_LIMIT = 1000;
const MAX_PAGES_PER_TABLE = 10;

const TABLE_META = Object.freeze({
  team: Object.freeze({
    tableType: 'Team table',
    tableId: 'teams',
    path: '/api/v1/tables/teams',
    strengthState: 'all',
    scoreState: 'all',
    venue: 'both',
  }),
  skater: Object.freeze({
    tableType: 'Skaters (individual)',
    tableId: 'skaters',
    path: '/api/v1/tables/skaters',
    strengthState: 'all',
    scoreState: 'all',
    venue: 'both',
  }),
  goalie: Object.freeze({
    tableType: 'Goalies',
    tableId: 'goalies',
    path: '/api/v1/tables/goalies',
    strengthState: 'all',
    scoreState: 'all',
    venue: 'both',
  }),
  gameLog: Object.freeze({
    tableType: 'Team games',
    tableId: 'games',
    path: '/api/v1/tables/games',
    strengthState: 'all',
    scoreState: 'all',
    venue: 'both',
  }),
});

const ALLOWED_PATHS = new Set(Object.values(TABLE_META).map((meta) => meta.path));

function adapterError(message) {
  return new Error(`onice.dev adapter: ${message}`);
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

function recordTableFields(tableKey) {
  const meta = TABLE_META[tableKey];
  return {
    tableType: meta.tableType,
    strengthState: meta.strengthState,
    scoreState: meta.scoreState,
    venue: meta.venue,
  };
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
  if (min !== undefined && min !== null && number < min) {
    throw adapterError(
      `${context}: field "${field}" must be at least ${min} (found "${value}").`,
    );
  }
  return number;
}

function readOptionalNumber(value, field, context, options = {}) {
  return readNumber(value, field, context, { ...options, required: false });
}

function minutesToSeconds(minutes, field, context) {
  const value = readNumber(minutes, field, context, { required: true, min: 0 });
  return Math.round(value * 60);
}

function assertTeamCoverage(source, coveredTeams) {
  const missing = Object.keys(TEAM_COLORS)
    .filter((abbrev) => !coveredTeams.has(abbrev))
    .sort();
  if (missing.length > 0) {
    throw adapterError(
      `${source}: missing aggregate rows for team(s) ${missing.join(', ')} (partial response or schema drift).`,
    );
  }
}

function assertApprovedUrl(url) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'onice.dev') {
    throw adapterError(
      `refused unapproved request host "${parsed.hostname}". Only https://onice.dev/api/v1/ is allowed.`,
    );
  }
  if (!ALLOWED_PATHS.has(parsed.pathname)) {
    throw adapterError(
      `refused unapproved endpoint "${parsed.pathname}". Only free-plan aggregate tables are requested.`,
    );
  }
  if (parsed.searchParams.has('key') || parsed.searchParams.has('api_key')) {
    throw adapterError('refused a URL containing an API key; use the X-API-Key header.');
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
      `onice.dev API key is missing or empty.${fileHint} Set ONICE_API_KEY ` +
      `(or ONICE_API_KEY_FILE / --credentials-dir with onice.key) to a free key from ${PLANS_URL}. ` +
      `The free plan is for non-commercial use and requires a visible "Data: onice.dev" link ` +
      `(${TERMS_URL}).`
    );
  }
  if (kind === 'invalid-key') {
    const detail = details.message ? ` Details: ${details.message}` : '';
    return (
      `onice.dev rejected the configured API key (missing, invalid, or disabled; HTTP 401).${detail} ` +
      `Create or rotate a free key at ${PLANS_URL} and update ONICE_API_KEY ` +
      `(or ONICE_API_KEY_FILE). The free plan is non-commercial and requires a visible ` +
      `"Data: onice.dev" link.`
    );
  }
  if (kind === 'plan-restriction') {
    const detail = details.message ? ` Details: ${details.message}` : '';
    return (
      `onice.dev denied this request under the Free plan (HTTP 403).${detail} The free plan covers only ` +
      `the newest two seasons (${FREE_PLAN_MAX_SEASONS}) and free-plan aggregate tables; paid ` +
      `endpoints such as shots, shifts, and EDGE tracking are never requested. Games become ` +
      `available at 12:00 UTC the next day. The free plan is for non-commercial use and requires ` +
      `a visible "Data: onice.dev" link next to the numbers. See ${PLANS_URL} and ${TERMS_URL}.`
    );
  }
  if (kind === 'rate-limit') {
    const retryAfter = details.retryAfter
      ? ` Retry-After: ${String(details.retryAfter).trim()}.`
      : '';
    return (
      `onice.dev rate or quota limit reached: Free plan limits are ${MAX_CREDITS_PER_MONTH.toLocaleString('en-US')} ` +
      `credits a month, ${MAX_CREDITS_PER_DAY} credits a day, and ${MAX_CALLS_PER_MINUTE} calls a minute ` +
      `(errors cost no credits). Wait for the quota window or Retry-After, or reuse the local cache; ` +
      `the free plan is non-commercial and requires a visible "Data: onice.dev" link.${retryAfter} ` +
      `See ${PLANS_URL}.`
    );
  }
  throw new Error(`Unknown onice.dev unavailable reason kind "${kind}".`);
}

class OniceAccessFailure extends Error {
  constructor(kind, message) {
    super(message);
    this.name = 'OniceAccessFailure';
    this.kind = kind;
  }
}

class OniceRateBudgetError extends Error {
  constructor(kind = 'rate-limit', details = {}) {
    super(unavailableReason(kind, details));
    this.name = 'OniceRateBudgetError';
    this.nonRetryable = true;
  }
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
    if (item instanceof OniceRateBudgetError) {
      return item.message;
    }
    if (item instanceof OniceAccessFailure) {
      return unavailableReason(item.kind, { message: item.message });
    }
  }
  for (const item of chain) {
    const status = item?.status;
    const message = String(item?.message ?? '');
    if (status === 401 || /\bHTTP 401\b/.test(message)) {
      return unavailableReason('invalid-key');
    }
    if (status === 403 || /\bHTTP 403\b/.test(message)) {
      return unavailableReason('plan-restriction');
    }
    if (status === 429 || /\bHTTP 429\b/.test(message)) {
      return unavailableReason('rate-limit', { retryAfter: item.retryAfter });
    }
    if (/invalid api key|api key (?:missing|disabled|invalid)|unauthorized/i.test(message)) {
      return unavailableReason('invalid-key');
    }
    if (/quota|rate limit|too many requests/i.test(message) && /HTTP \d{3}/i.test(message)) {
      return unavailableReason('rate-limit', { retryAfter: item.retryAfter });
    }
    if (/plan|season.*not included|forbidden/i.test(message) && /HTTP 403/i.test(message)) {
      return unavailableReason('plan-restriction');
    }
  }
  return null;
}

function createRateLimitedFetch(fetchImpl, config, quotaState) {
  const nowMs = config.nowMs ?? (() => Date.now());
  const perMinute = Math.max(
    1,
    Math.min(
      isFiniteNumber(config.rateLimitPerMinute) && config.rateLimitPerMinute > 0
        ? config.rateLimitPerMinute
        : 60,
      MAX_CALLS_PER_MINUTE,
    ),
  );
  const maxConcurrent = Math.max(
    1,
    Math.min(
      Math.floor(isFiniteNumber(config.concurrency) && config.concurrency > 0 ? config.concurrency : 1),
      2,
    ),
  );
  const timestamps = [];
  let active = 0;
  const waiters = [];

  function readHeader(headers, name) {
    if (!headers) {
      return null;
    }
    if (typeof headers.get === 'function') {
      return headers.get(name);
    }
    const lower = name.toLowerCase();
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === lower) {
        return value;
      }
    }
    return null;
  }

  function reserveSlot() {
    if (quotaState && quotaState.remaining !== null && quotaState.remaining <= 0) {
      throw new OniceRateBudgetError('rate-limit', {
        retryAfter: quotaState.reset ?? undefined,
      });
    }
    const now = nowMs();
    while (timestamps.length > 0 && now - timestamps[0] >= 60 * 1000) {
      timestamps.shift();
    }
    if (timestamps.length >= perMinute) {
      throw new OniceRateBudgetError('rate-limit');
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
          throw new OniceAccessFailure(
            'invalid-key',
            'redirect from onice.dev was blocked as a possible key/login rejection.',
          );
        }
        throw error;
      }
      if (response?.url) {
        try {
          const finalHost = new URL(response.url).hostname;
          if (finalHost !== 'onice.dev') {
            throw new OniceAccessFailure(
              'plan-restriction',
              `response from unapproved host "${finalHost}" was blocked.`,
            );
          }
        } catch (error) {
          if (error instanceof OniceAccessFailure) {
            throw error;
          }
        }
      }
      if (quotaState) {
        const remaining = Number(readHeader(response.headers, 'X-Quota-Remaining'));
        if (
          readHeader(response.headers, 'X-Quota-Remaining') !== null &&
          Number.isFinite(remaining)
        ) {
          quotaState.remaining = remaining;
        }
        const reset = readHeader(response.headers, 'X-Quota-Reset');
        if (reset !== null) {
          quotaState.reset = reset;
        }
        const limit = Number(readHeader(response.headers, 'X-Quota-Limit'));
        if (
          readHeader(response.headers, 'X-Quota-Limit') !== null &&
          Number.isFinite(limit)
        ) {
          quotaState.limit = limit;
        }
      }
      return response;
    } finally {
      release();
    }
  };
}

async function readAccessKey(config) {
  const envKey = config.env?.ONICE_API_KEY;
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

function buildRequestPlan(season) {
  const baseQuery = {
    seasons: season,
    stype: '2',
    sit: 'all',
    score: 'all',
    rate: 'n',
    loc: 'B',
  };
  const queries = {
    team: { ...baseQuery, sort: 'team_id', order: 'asc' },
    skater: { ...baseQuery, kind: 'std', split: 'true', sort: 'player_id', order: 'asc' },
    goalie: { ...baseQuery, split: 'true', sort: 'player_id', order: 'asc' },
    gameLog: { ...baseQuery, sort: 'game_id', order: 'asc' },
  };
  const tableSettings = {
    ...baseQuery,
    plan: 'free',
    nonCommercial: true,
    note: 'onice.dev calculations from public NHL data, not official NHL statistics',
  };
  const tables = {};
  for (const [key, meta] of Object.entries(TABLE_META)) {
    tables[key] = {
      tableType: meta.tableType,
      tableId: meta.tableId,
      path: meta.path,
      strengthState: meta.strengthState,
      scoreState: meta.scoreState,
      venue: meta.venue,
      settings: { ...tableSettings, ...queries[key] },
    };
  }
  return { queries, baseSettings: tableSettings, tables };
}

function tableUrl(tableKey, query, offset = 0) {
  const meta = TABLE_META[tableKey];
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    params.set(name, String(value));
  }
  params.set('limit', String(PAGE_LIMIT));
  params.set('offset', String(offset));
  return assertApprovedUrl(`${API_ORIGIN}${meta.path}?${params.toString()}`);
}

const ONICE_FREE_PLAN_NOTE =
  'onice.dev calculations from public NHL data, not official NHL statistics. Free plan data is for non-commercial use and requires a visible "Data: onice.dev" link.';

function validatePayload(payload, label) {
  if (!isObject(payload)) {
    throw adapterError(`${label}: response must be a JSON object.`);
  }
  if (!isObject(payload.meta)) {
    throw adapterError(`${label}: response is missing meta.`);
  }
  if (!Array.isArray(payload.data)) {
    throw adapterError(`${label}: response data must be an array.`);
  }
  if (payload.meta.api !== undefined && payload.meta.api !== 'v1') {
    throw adapterError(`${label}: unsupported API version "${payload.meta.api}".`);
  }
  const metricsVersion = String(payload.meta.metrics_version ?? '').trim();
  if (!metricsVersion) {
    throw adapterError(`${label}: response meta is missing metrics_version.`);
  }
  return { data: payload.data, meta: payload.meta, metricsVersion };
}

async function fetchTableRows(cache, tableKey, query, headers, state) {
  const meta = TABLE_META[tableKey];
  const label = `tables/${meta.tableId}`;
  const rows = [];
  const seenOffsets = new Set();
  let offset = 0;
  let pages = 0;
  for (;;) {
    pages += 1;
    if (pages > MAX_PAGES_PER_TABLE) {
      throw adapterError(
        `${label}: pagination exceeded ${MAX_PAGES_PER_TABLE} pages; check for a repeating next_offset.`,
      );
    }
    if (state.creditsUsed >= MAX_CREDITS_PER_DAY) {
      throw new OniceRateBudgetError('rate-limit');
    }
    if (seenOffsets.has(offset)) {
      throw adapterError(`${label}: pagination repeated offset ${offset}.`);
    }
    seenOffsets.add(offset);
    const url = tableUrl(tableKey, query, offset);
    const payload = await cache.fetchJson(url, { headers });
    const { data, meta: responseMeta, metricsVersion } = validatePayload(payload, label);
    const estimatedCredits = Math.max(1, Math.ceil(data.length / 100));
    state.creditsUsed += estimatedCredits;
    if (state.creditsUsed > MAX_CREDITS_PER_DAY) {
      throw new OniceRateBudgetError('rate-limit');
    }
    if (state.metricsVersion === null) {
      state.metricsVersion = metricsVersion;
    } else if (state.metricsVersion !== metricsVersion) {
      throw adapterError(
        `${label}: metrics_version changed from ${state.metricsVersion} to ${metricsVersion} during sync.`,
      );
    }
    rows.push(...data);
    const rawNext = responseMeta.next_offset;
    if (rawNext === null || rawNext === undefined) {
      if (
        isFiniteNumber(responseMeta.total) &&
        data.length > 0 &&
        offset + data.length < responseMeta.total
      ) {
        offset += data.length;
        continue;
      }
      break;
    }
    const next = Number(rawNext);
    if (!Number.isInteger(next) || next <= offset) {
      throw adapterError(
        `${label}: invalid meta.next_offset "${rawNext}" after offset ${offset}.`,
      );
    }
    offset = next;
  }
  return rows;
}

function parseTeamRows(rows) {
  const source = 'tables/teams';
  const records = [];
  const covered = new Set();
  rows.forEach((row, index) => {
    const context = `${source} row ${index + 1}`;
    if (!isObject(row)) {
      throw adapterError(`${context}: row must be an object.`);
    }
    const teamAbbrev = readTeamAbbrev(row.team, context);
    if (covered.has(teamAbbrev)) {
      throw adapterError(`${context}: duplicates team "${teamAbbrev}".`);
    }
    covered.add(teamAbbrev);
    const record = {
      teamAbbrev,
      xgFor: readNumber(row.xgf, 'xgf', context, { required: true, min: 0 }),
      xgAgainst: readNumber(row.xga, 'xga', context, { required: true, min: 0 }),
      goalsFor: readNumber(row.gf, 'gf', context, { required: true, min: 0 }),
      goalsAgainst: readNumber(row.ga, 'ga', context, { required: true, min: 0 }),
      toiSeconds: minutesToSeconds(row.toi, 'toi', context),
      gamesPlayed: readNumber(row.gp, 'gp', context, { required: true, min: 0, integer: true }),
      ...recordTableFields('team'),
    };
    const optionalFields = [
      ['xgf_pct', 'xgPct', { min: 0 }],
      ['cf', 'attempts', { min: 0 }],
      ['sf', 'shotsOnGoal', { min: 0 }],
      ['ca', 'corsiAgainst', { min: 0 }],
      ['ff', 'fenwickFor', { min: 0 }],
      ['fa', 'fenwickAgainst', { min: 0 }],
      ['scf', 'scoringChancesFor', { min: 0 }],
      ['sca', 'scoringChancesAgainst', { min: 0 }],
      ['hdcf', 'highDangerChancesFor', { min: 0 }],
      ['hdca', 'highDangerChancesAgainst', { min: 0 }],
      ['pdo', 'pdo', {}],
      ['w', 'wins', { min: 0 }],
      ['l', 'losses', { min: 0 }],
      ['otl', 'otLosses', { min: 0 }],
      ['points', 'points', { min: 0 }],
      ['point_pct', 'pointPct', { min: 0 }],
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

function sumRequired(rows, field) {
  return rows.reduce((total, row) => total + row[field], 0);
}

function sumCompleteOptional(rows, field) {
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

function selectCanonicalTeamRow(rows) {
  return [...rows].sort(
    (left, right) =>
      right.gamesPlayed - left.gamesPlayed ||
      right.toiMinutes - left.toiMinutes ||
      left.teamAbbrev.localeCompare(right.teamAbbrev),
  )[0];
}

function groupPlayerRows(rows, source, parseRow) {
  const covered = new Set();
  const groups = new Map();
  rows.forEach((row, index) => {
    const context = `${source} row ${index + 1}`;
    const parsed = parseRow(row, context);
    covered.add(parsed.teamAbbrev);
    let group = groups.get(parsed.playerId);
    if (!group) {
      group = { playerId: parsed.playerId, teams: new Set(), rows: [] };
      groups.set(parsed.playerId, group);
    }
    if (group.teams.has(parsed.teamAbbrev)) {
      throw adapterError(
        `${context}: duplicates player_id ${parsed.playerId} for team "${parsed.teamAbbrev}".`,
      );
    }
    group.teams.add(parsed.teamAbbrev);
    group.rows.push(parsed);
  });
  return { covered, groups };
}

function readPlayerRowIdentity(row, context) {
  if (!isObject(row)) {
    throw adapterError(`${context}: row must be an object.`);
  }
  const playerId = readNumber(row.player_id, 'player_id', context, {
    required: true,
    min: 1,
    integer: true,
  });
  if (!isNonEmptyString(row.team)) {
    throw adapterError(
      `${context}: missing team abbreviation; combined split=false rows are not accepted (request split=true).`,
    );
  }
  const teamAbbrev = readTeamAbbrev(row.team, context);
  return { playerId, teamAbbrev };
}

function readSkaterAssists(row, context) {
  const assists = readOptionalNumber(row.assists, 'assists', context, { min: 0 });
  if (assists !== null) {
    return assists;
  }
  const first = readOptionalNumber(row.assists1, 'assists1', context, { min: 0 });
  const second = readOptionalNumber(row.assists2, 'assists2', context, { min: 0 });
  if (first === null && second === null) {
    return null;
  }
  return (first ?? 0) + (second ?? 0);
}

function groupedPlayerSummary(group) {
  const teamRows = group.rows;
  const canonical = selectCanonicalTeamRow(teamRows);
  const playerName =
    canonical.playerName ?? teamRows.find((row) => row.playerName)?.playerName ?? null;
  const position =
    canonical.position ?? teamRows.find((row) => row.position)?.position ?? null;
  return { teamRows, canonical, playerName, position };
}

function addSummedOptionalFields(record, teamRows, fields) {
  for (const [field, key] of fields) {
    const value = sumCompleteOptional(teamRows, field);
    if (value !== null) {
      record[key] = value;
    }
  }
}

function parseSkaterRow(row, context) {
  const { playerId, teamAbbrev } = readPlayerRowIdentity(row, context);
  const attempts = readOptionalNumber(
    row.icf ?? row.iff,
    row.icf !== undefined && row.icf !== null ? 'icf' : 'iff',
    context,
    { min: 0 },
  );
  const shotsOnGoal = readOptionalNumber(
    row.shots ?? row.isf,
    row.shots !== undefined && row.shots !== null ? 'shots' : 'isf',
    context,
    { min: 0 },
  );
  const assists = readSkaterAssists(row, context);
  return {
    context,
    playerId,
    teamAbbrev,
    playerName: isNonEmptyString(row.player) ? row.player.trim() : null,
    position: isNonEmptyString(row.position) ? row.position.trim() : null,
    xg: readNumber(row.ixg, 'ixg', context, { required: true, min: 0 }),
    goals: readNumber(row.goals, 'goals', context, { required: true, min: 0 }),
    toiMinutes: readNumber(row.toi, 'toi', context, { required: true, min: 0 }),
    gamesPlayed: readNumber(row.gp, 'gp', context, {
      required: true,
      min: 0,
      integer: true,
    }),
    attempts,
    shotsOnGoal,
    assists,
    points: readOptionalNumber(row.points, 'points', context, { min: 0 }),
    goalsAboveExpected: readOptionalNumber(
      row.goals_above_xg,
      'goals_above_xg',
      context,
    ),
  };
}

function parseSkaterRows(rows) {
  const source = 'tables/skaters?kind=std';
  const { covered, groups } = groupPlayerRows(rows, source, parseSkaterRow);
  if (groups.size === 0) {
    throw adapterError(`${source}: no skater rows found for season.`);
  }
  assertTeamCoverage(source, covered);
  const records = [...groups.values()].map((group) => {
    const { teamRows, canonical, playerName, position } = groupedPlayerSummary(group);
    const record = {
      playerId: group.playerId,
      ...(playerName ? { playerName } : {}),
      teamAbbrev: canonical.teamAbbrev,
      xg: sumRequired(teamRows, 'xg'),
      goals: sumRequired(teamRows, 'goals'),
      toiSeconds: Math.round(sumRequired(teamRows, 'toiMinutes') * 60),
      gamesPlayed: sumRequired(teamRows, 'gamesPlayed'),
      ...recordTableFields('skater'),
    };
    if (position) {
      record.position = position;
    }
    addSummedOptionalFields(record, teamRows, [
      ['attempts', 'attempts'],
      ['shotsOnGoal', 'shotsOnGoal'],
      ['assists', 'assists'],
      ['points', 'points'],
      ['goalsAboveExpected', 'goalsAboveExpected'],
    ]);
    return record;
  });
  return records.sort((left, right) => left.playerId - right.playerId);
}

function parseGoalieRow(row, context) {
  const { playerId, teamAbbrev } = readPlayerRowIdentity(row, context);
  return {
    context,
    playerId,
    teamAbbrev,
    playerName: isNonEmptyString(row.player) ? row.player.trim() : null,
    position: isNonEmptyString(row.position) ? row.position.trim() : null,
    xg: readNumber(row.xga, 'xga', context, { required: true, min: 0 }),
    goals: readNumber(row.goals_against, 'goals_against', context, {
      required: true,
      min: 0,
    }),
    shotsAgainst: readNumber(row.shots_against, 'shots_against', context, {
      required: true,
      min: 0,
    }),
    toiMinutes: readNumber(row.toi, 'toi', context, { required: true, min: 0 }),
    gamesPlayed: readNumber(row.gp, 'gp', context, {
      required: true,
      min: 0,
      integer: true,
    }),
    gsax: readOptionalNumber(row.gsax, 'gsax', context),
    gsaa: readOptionalNumber(row.gsaa, 'gsaa', context),
    saves: readOptionalNumber(row.saves, 'saves', context, { min: 0 }),
    savePct: readOptionalNumber(row.sv_pct, 'sv_pct', context, { min: 0 }),
    goalsAgainstAverage: readOptionalNumber(row.gaa, 'gaa', context, { min: 0 }),
  };
}

function parseGoalieRows(rows) {
  const source = 'tables/goalies';
  const { covered, groups } = groupPlayerRows(rows, source, parseGoalieRow);
  if (groups.size === 0) {
    throw adapterError(`${source}: no goalie rows found for season.`);
  }
  assertTeamCoverage(source, covered);
  const records = [...groups.values()].map((group) => {
    const { teamRows, canonical, playerName, position } = groupedPlayerSummary(group);
    const xg = sumRequired(teamRows, 'xg');
    const shotsAgainst = sumRequired(teamRows, 'shotsAgainst');
    const record = {
      playerId: group.playerId,
      ...(playerName ? { playerName } : {}),
      teamAbbrev: canonical.teamAbbrev,
      xg,
      xgAgainst: xg,
      goals: sumRequired(teamRows, 'goals'),
      toiSeconds: Math.round(sumRequired(teamRows, 'toiMinutes') * 60),
      gamesPlayed: sumRequired(teamRows, 'gamesPlayed'),
      attempts: shotsAgainst,
      shotsOnGoal: shotsAgainst,
      ...recordTableFields('goalie'),
    };
    if (position) {
      record.position = position;
    }
    addSummedOptionalFields(record, teamRows, [
      ['gsax', 'gsax'],
      ['gsaa', 'goalsSavedAboveAverage'],
      ['saves', 'saves'],
    ]);
    const savePct = weightedAverage(teamRows, 'savePct', 'shotsAgainst');
    if (savePct !== null) {
      record.savePct = savePct;
    }
    const goalsAgainstAverage = weightedAverage(
      teamRows,
      'goalsAgainstAverage',
      'toiMinutes',
    );
    if (goalsAgainstAverage !== null) {
      record.goalsAgainstAverage = goalsAgainstAverage;
    }
    return record;
  });
  return records.sort((left, right) => left.playerId - right.playerId);
}

function gameOrientation(row, context) {
  const gameText = String(row.game ?? '').trim();
  const match = /\b([A-Z]{3})\s+(@|vs)\s+([A-Z]{3})\b/.exec(gameText);
  if (!match) {
    throw adapterError(
      `${context}: could not parse away/home teams from game "${gameText}".`,
    );
  }
  const firstTeam = readTeamAbbrev(match[1], `${context} game team`);
  const secondTeam = readTeamAbbrev(match[3], `${context} game team`);
  const away = match[2] === '@' ? firstTeam : secondTeam;
  const home = match[2] === '@' ? secondTeam : firstTeam;
  const team = readTeamAbbrev(row.team, context);
  const opponent = readTeamAbbrev(row.opponent, context);
  if (team !== away && team !== home) {
    throw adapterError(`${context}: team "${team}" does not match game "${gameText}".`);
  }
  const expectedOpponent = team === away ? home : away;
  if (opponent !== expectedOpponent) {
    throw adapterError(
      `${context}: opponent "${opponent}" does not match game "${gameText}".`,
    );
  }
  return { awayAbbrev: away, homeAbbrev: home };
}

function parseGameRows(rows) {
  const source = 'tables/games';
  const rowsByGame = new Map();
  const covered = new Set();
  rows.forEach((row, index) => {
    const context = `${source} row ${index + 1}`;
    if (!isObject(row)) {
      throw adapterError(`${context}: row must be an object.`);
    }
    const gameId = readNumber(row.game_id, 'game_id', context, {
      required: true,
      min: 1,
      integer: true,
    });
    const teamAbbrev = readTeamAbbrev(row.team, context);
    covered.add(teamAbbrev);
    const orientation = gameOrientation(row, context);
    const xgFor = readNumber(row.xgf, 'xgf', context, { required: true, min: 0 });
    const xgAgainst = readNumber(row.xga, 'xga', context, { required: true, min: 0 });
    const goalsFor = readNumber(row.gf, 'gf', context, { required: true, min: 0 });
    const goalsAgainst = readNumber(row.ga, 'ga', context, { required: true, min: 0 });
    const shotsOnGoalFor = readOptionalNumber(row.sf, 'sf', context, { min: 0 });
    const xgPct = readOptionalNumber(row.xgf_pct, 'xgf_pct', context, { min: 0 });
    let entry = rowsByGame.get(gameId);
    if (!entry) {
      entry = { gameId, orientation, sides: [] };
      rowsByGame.set(gameId, entry);
    } else if (
      entry.orientation.awayAbbrev !== orientation.awayAbbrev ||
      entry.orientation.homeAbbrev !== orientation.homeAbbrev
    ) {
      throw adapterError(`${context}: game ${gameId} orientation conflicts with an earlier row.`);
    }
    if (entry.sides.some((side) => side.teamAbbrev === teamAbbrev)) {
      throw adapterError(`${context}: duplicates team "${teamAbbrev}" for game ${gameId}.`);
    }
    entry.sides.push({
      teamAbbrev,
      xgFor,
      xgAgainst,
      goalsFor,
      goalsAgainst,
      shotsOnGoalFor,
      xgPct,
    });
  });
  const games = [];
  for (const entry of [...rowsByGame.values()].sort((left, right) => left.gameId - right.gameId)) {
    if (entry.sides.length !== 2) {
      throw adapterError(
        `${source}: game ${entry.gameId} must have two team rows, found ${entry.sides.length}.`,
      );
    }
    const { awayAbbrev, homeAbbrev } = entry.orientation;
    const awaySide = entry.sides.find((side) => side.teamAbbrev === awayAbbrev);
    const homeSide = entry.sides.find((side) => side.teamAbbrev === homeAbbrev);
    if (!awaySide || !homeSide) {
      throw adapterError(
        `${source}: game ${entry.gameId} rows do not match away ${awayAbbrev} / home ${homeAbbrev}.`,
      );
    }
    const record = {
      gameId: entry.gameId,
      homeTeamAbbrev: homeAbbrev,
      awayTeamAbbrev: awayAbbrev,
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
    throw adapterError(`${source}: no game-log rows found for season.`);
  }
  assertTeamCoverage(source, covered);
  return games;
}

function buildTableContext(plan, metricsVersion) {
  const settings = { ...plan.baseSettings, metricsVersion };
  const tables = {};
  for (const [key, table] of Object.entries(plan.tables)) {
    tables[key] = {
      ...table,
      settings: { ...table.settings, metricsVersion },
    };
  }
  return {
    tableType: 'aggregate-tables',
    strengthState: 'all',
    scoreState: 'all',
    venue: 'both',
    note: ONICE_FREE_PLAN_NOTE,
    settings,
    tables,
  };
}

/**
 * onice.dev free-plan aggregate-table adapter. Requests only approved
 * https://onice.dev/api/v1/ aggregate table endpoints, sends the API key in
 * the X-API-Key header, caches/pages all responses, and respects the free plan
 * limits (3,000 credits/month, 100 credits/day, 30 calls/minute, newest two
 * seasons, non-commercial use with a visible Data: onice.dev link).
 */
export async function sync(config) {
  if (!config || typeof config !== 'object') {
    throw adapterError('sync requires a ProviderConfig object.');
  }
  const info = seasonInfo(config.season);
  if (!config.cacheDir) {
    throw adapterError('cacheDir is required.');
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
  const quotaState = { remaining: null, limit: null, reset: null };
  const limitedFetch = createRateLimitedFetch(
    baseFetch,
    {
      rateLimitPerMinute: config.rateLimitPerMinute,
      concurrency: config.concurrency,
      nowMs: () => now().getTime(),
    },
    quotaState,
  );
  const cache = createCache({
    dir: config.cacheDir,
    refreshMode: config.refreshMode ?? 'auto',
    fetchImpl: limitedFetch,
    logger,
    now,
    maxRetryDelayMs: 5000,
  });
  const headers = { 'X-API-Key': accessKey };
  const plan = buildRequestPlan(info.season);
  const state = { metricsVersion: null, creditsUsed: 0 };
  const definition = XG_PROVIDER_DEFINITIONS[PROVIDER_ID];

  try {
    const teamRows = await fetchTableRows(cache, 'team', plan.queries.team, headers, state);
    const teams = parseTeamRows(teamRows);

    const skaterRows = await fetchTableRows(cache, 'skater', plan.queries.skater, headers, state);
    const skaters = parseSkaterRows(skaterRows);

    const goalieRows = await fetchTableRows(cache, 'goalie', plan.queries.goalie, headers, state);
    const goalies = parseGoalieRows(goalieRows);

    const gameRows = await fetchTableRows(cache, 'gameLog', plan.queries.gameLog, headers, state);
    const games = parseGameRows(gameRows);

    const modelVersion = `onice-metrics-${state.metricsVersion}`;
    return {
      providerId: PROVIDER_ID,
      modelVersion,
      syncedAt: now().toISOString(),
      capabilities: { ...definition.capabilities },
      attribution: {
        text: definition.attribution.label,
        url: definition.attribution.url,
      },
      tableContext: buildTableContext(plan, state.metricsVersion),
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
