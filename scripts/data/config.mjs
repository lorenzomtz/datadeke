import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CONCURRENCY,
  DEFAULT_MODEL_ID,
  DEFAULT_RATE_LIMIT_PER_MINUTE,
  PROVIDER_IDS,
  XG_PROVIDER_DEFINITIONS,
} from '../../src/lib/providerRegistry.mjs';

export { PROVIDER_IDS };
export const DEFAULT_PROVIDER_IDS = Object.freeze([...PROVIDER_IDS]);
export const REFRESH_MODES = Object.freeze(['auto', 'force', 'offline']);
export const DEFAULT_CACHE_DIR = '.cache/nhl';
export const DEFAULT_OUTPUT_DIR = 'public/data';

export function defaultSeason(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  return month >= 7 ? `${year}${year + 1}` : `${year - 1}${year}`;
}

export function validateSeason(season, label = 'season') {
  const value = String(season ?? '').trim();
  const match = /^(\d{4})(\d{4})$/.exec(value);
  if (!match || Number(match[2]) !== Number(match[1]) + 1) {
    throw new Error(
      `Invalid ${label} "${season}". Use an eight-digit NHL season such as 20262027.`,
    );
  }
  return value;
}

function parseProviderList(raw, sourceLabel) {
  if (raw === undefined) {
    return [...DEFAULT_PROVIDER_IDS];
  }
  const trimmed = String(raw).trim();
  if (trimmed === '') {
    return [];
  }
  const providers = [];
  const seen = new Set();
  for (const entry of trimmed.split(',')) {
    const providerId = entry.trim().toLowerCase();
    if (!providerId) {
      continue;
    }
    if (!PROVIDER_IDS.includes(providerId)) {
      throw new Error(
        `Unknown provider "${providerId}" in ${sourceLabel}. Expected one of: ${PROVIDER_IDS.join(', ')}.`,
      );
    }
    if (!seen.has(providerId)) {
      seen.add(providerId);
      providers.push(providerId);
    }
  }
  return providers;
}

function parseRefreshMode(raw, sourceLabel) {
  if (raw === undefined) {
    return 'auto';
  }
  const value = String(raw).trim().toLowerCase();
  if (!REFRESH_MODES.includes(value)) {
    throw new Error(
      `Invalid refresh mode "${raw}" in ${sourceLabel}. Expected one of: ${REFRESH_MODES.join(', ')}.`,
    );
  }
  return value;
}

function parsePositiveNumber(raw, label, { integer = false } = {}) {
  const text = String(raw ?? '').trim();
  const value = Number(text);
  if (
    text === '' ||
    !Number.isFinite(value) ||
    value <= 0 ||
    (integer && !Number.isInteger(value))
  ) {
    throw new Error(
      `Invalid ${label} "${raw}". Use a positive ${integer ? 'integer' : 'number'}.`,
    );
  }
  return value;
}

function parseOptionalPath(raw, cwd) {
  if (raw === undefined) {
    return null;
  }
  const trimmed = String(raw).trim();
  return trimmed ? path.resolve(cwd, trimmed) : null;
}

export function loadEnvFiles({
  cwd = process.cwd(),
  files = ['.env.local', '.env'],
  env = process.env,
} = {}) {
  for (const file of files) {
    const fullPath = path.resolve(cwd, file);
    if (!existsSync(fullPath)) {
      continue;
    }
    const contents = readFileSync(fullPath, 'utf8');
    for (const rawLine of contents.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) {
        continue;
      }
      const assignment = line.startsWith('export ') ? line.slice(7).trim() : line;
      const equalsIndex = assignment.indexOf('=');
      if (equalsIndex <= 0) {
        continue;
      }
      const key = assignment.slice(0, equalsIndex).trim();
      if (!key || env[key] !== undefined) {
        continue;
      }
      let value = assignment.slice(equalsIndex + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      env[key] = value;
    }
  }
  return env;
}

export function readEnvFile(file, cwd = process.cwd()) {
  const env = {};
  loadEnvFiles({ cwd, files: [file], env });
  return env;
}

function splitFlag(argv, index) {
  const token = argv[index];
  const equalsIndex = token.indexOf('=');
  if (equalsIndex !== -1) {
    return { name: token.slice(0, equalsIndex), value: token.slice(equalsIndex + 1), nextIndex: index };
  }
  const nextToken = argv[index + 1];
  if (nextToken === undefined || nextToken.startsWith('--')) {
    throw new Error(`Option ${token} requires a value.`);
  }
  return { name: token, value: nextToken, nextIndex: index + 1 };
}

const VALUE_FLAGS = [
  '--season',
  '--providers',
  '--enabled-providers',
  '--default-model',
  '--refresh',
  '--cache-dir',
  '--output-dir',
  '--rate-limit',
  '--concurrency',
  '--credentials-file',
  '--credentials-dir',
  '--rollback',
];

export function parseConfig(argv = process.argv.slice(2), env = process.env, cwd = process.cwd(), now = new Date()) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--help' || token === '-h') {
      return { help: true };
    }
    if (token === '--status') {
      options.status = true;
      continue;
    }
    if (token === '--publish') {
      options.publish = true;
      continue;
    }
    if (token === '--fixtures') {
      options.fixtures = true;
      continue;
    }
    if (!token.startsWith('--')) {
      throw new Error(`Unexpected argument "${token}". Use --help for usage.`);
    }
    const flagName = token.includes('=') ? token.slice(0, token.indexOf('=')) : token;
    if (!VALUE_FLAGS.includes(flagName)) {
      throw new Error(`Unknown option "${flagName}". Use --help for usage.`);
    }
    const parsed = splitFlag(argv, index);
    index = parsed.nextIndex;
    switch (parsed.name) {
      case '--season':
        options.season = parsed.value;
        break;
      case '--providers':
      case '--enabled-providers':
        options.providers = parsed.value;
        break;
      case '--default-model':
        options.defaultModel = parsed.value;
        break;
      case '--refresh':
        options.refreshMode = parsed.value;
        break;
      case '--cache-dir':
        options.cacheDir = parsed.value;
        break;
      case '--output-dir':
        options.outputDir = parsed.value;
        break;
      case '--rate-limit':
        options.rateLimit = parsed.value;
        break;
      case '--concurrency':
        options.concurrency = parsed.value;
        break;
      case '--credentials-file':
        options.credentialsFile = parsed.value;
        break;
      case '--credentials-dir':
        options.credentialsDir = parsed.value;
        break;
      case '--rollback':
        options.rollback = parsed.value;
        break;
      default:
        throw new Error(`Unknown option "${parsed.name}". Use --help for usage.`);
    }
  }

  const season = validateSeason(
    options.season ?? env.DD_SEASON ?? defaultSeason(now),
    options.season !== undefined ? '--season' : 'DD_SEASON',
  );
  const rawProviders =
    options.providers ?? env.DD_ENABLED_PROVIDERS ?? env.DD_PROVIDERS;
  const providersSource =
    options.providers !== undefined
      ? '--providers'
      : env.DD_ENABLED_PROVIDERS !== undefined
        ? 'DD_ENABLED_PROVIDERS'
        : 'DD_PROVIDERS';
  const providers = parseProviderList(rawProviders, providersSource);

  const rawDefaultModel = options.defaultModel ?? env.DD_DEFAULT_MODEL;
  let defaultModel;
  if (rawDefaultModel !== undefined) {
    defaultModel = String(rawDefaultModel).trim();
    if (!PROVIDER_IDS.includes(defaultModel)) {
      const source = options.defaultModel !== undefined ? '--default-model' : 'DD_DEFAULT_MODEL';
      throw new Error(
        `Invalid default model "${defaultModel}" in ${source}. Expected one of: ${PROVIDER_IDS.join(', ')}.`,
      );
    }
    if (providers.length > 0 && !providers.includes(defaultModel)) {
      throw new Error(
        `Default model "${defaultModel}" must be one of the enabled providers: ${providers.join(', ')}.`,
      );
    }
  } else if (providers.length === 0 || providers.includes(DEFAULT_MODEL_ID)) {
    defaultModel = DEFAULT_MODEL_ID;
  } else {
    defaultModel = providers[0];
  }

  const refreshMode = parseRefreshMode(
    options.refreshMode ?? env.DD_REFRESH,
    options.refreshMode !== undefined ? '--refresh' : 'DD_REFRESH',
  );
  const concurrencyRaw = options.concurrency ?? env.DD_CONCURRENCY;
  const concurrency =
    concurrencyRaw === undefined
      ? DEFAULT_CONCURRENCY
      : parsePositiveNumber(concurrencyRaw, 'concurrency', { integer: true });
  const rateLimitRaw = options.rateLimit ?? env.DD_RATE_LIMIT;
  const rateLimitPerMinute =
    rateLimitRaw === undefined
      ? DEFAULT_RATE_LIMIT_PER_MINUTE
      : parsePositiveNumber(rateLimitRaw, 'rate limit');

  const cacheDir = path.resolve(cwd, options.cacheDir ?? env.DD_CACHE_DIR ?? DEFAULT_CACHE_DIR);
  const outputDir = path.resolve(cwd, options.outputDir ?? env.DD_OUTPUT_DIR ?? DEFAULT_OUTPUT_DIR);
  const credentialsFile = parseOptionalPath(
    options.credentialsFile ?? env.DD_CREDENTIALS_FILE,
    cwd,
  );
  const credentialsDir = parseOptionalPath(
    options.credentialsDir ?? env.DD_CREDENTIALS_DIR,
    cwd,
  );

  const credentialPaths = {};
  for (const providerId of PROVIDER_IDS) {
    const requirement = XG_PROVIDER_DEFINITIONS[providerId].credentials;
    if (!requirement) {
      continue;
    }
    const credentialFile = env[requirement.fileEnvVar];
    if (typeof credentialFile === 'string' && credentialFile.trim()) {
      credentialPaths[providerId] = path.resolve(cwd, credentialFile.trim());
    } else if (credentialsDir) {
      credentialPaths[providerId] = path.join(credentialsDir, `${providerId}.key`);
    }
  }

  if (options.fixtures && options.publish) {
    throw new Error('--fixtures cannot be combined with --publish; fixture snapshots are for local tests only.');
  }

  let rollbackSnapshotId = null;
  if (options.rollback !== undefined) {
    rollbackSnapshotId = String(options.rollback).trim();
    if (!/^[A-Za-z0-9._-]+$/.test(rollbackSnapshotId)) {
      throw new Error(`Invalid --rollback snapshot id "${options.rollback}".`);
    }
  }

  return {
    season,
    providers,
    defaultModel,
    refreshMode,
    cacheDir,
    outputDir,
    concurrency,
    rateLimitPerMinute,
    credentialsFile,
    credentialsDir,
    credentialPaths,
    status: options.status === true,
    publish: options.publish === true,
    fixtures: options.fixtures === true,
    rollbackSnapshotId,
    help: false,
  };
}

export function formatHelp() {
  return `DataDeke league data sync

Usage:
  pnpm data [options]

Options:
  --season <YYYYYYYY>        NHL season to sync (default: current season, env DD_SEASON)
  --providers, --enabled-providers <list>
                             Comma-separated enabled provider IDs or empty for none
                             (default: ${DEFAULT_PROVIDER_IDS.join(',')},
                             env DD_ENABLED_PROVIDERS or DD_PROVIDERS)
  --default-model <id>       Default public model (default: ${DEFAULT_MODEL_ID}, env DD_DEFAULT_MODEL)
  --refresh <mode>           auto | force | offline (default: auto, env DD_REFRESH)
  --cache-dir <path>         Raw response cache directory (default: ${DEFAULT_CACHE_DIR}, env DD_CACHE_DIR)
  --output-dir <path>        Snapshot output directory (default: ${DEFAULT_OUTPUT_DIR}, env DD_OUTPUT_DIR)
  --concurrency <count>      Concurrent sync requests (default: ${DEFAULT_CONCURRENCY}, env DD_CONCURRENCY)
  --rate-limit <per-minute>  Provider request budget per minute
                             (default: ${DEFAULT_RATE_LIMIT_PER_MINUTE}, env DD_RATE_LIMIT)
  --credentials-file <path>  Local env file with provider credentials (env DD_CREDENTIALS_FILE)
  --credentials-dir <path>   Directory of <providerId>.key credential files (env DD_CREDENTIALS_DIR)
  --status                   Print provider status without syncing or printing secrets
  --fixtures                 Write a deterministic offline fixture snapshot instead of syncing
  --publish                  Upload the validated snapshot to R2 and flip the current pointer
                             (requires R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET)
  --rollback <snapshotId>    Verify the stored snapshot and repoint current.json to it (no sync)
  --help, -h                 Show this help

Provider IDs: ${PROVIDER_IDS.join(', ')}

Environment credential paths:
  ONICE_API_KEY_FILE, NATURALSTATTRICK_KEY_FILE

Refresh modes:
  auto     Use conditional requests to reuse unchanged cached responses
  force    Fetch every endpoint and overwrite cache entries
  offline  Read only from the local cache; fail on missing entries
`;
}
