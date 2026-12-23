import { access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  CAPABILITY_KEYS,
  DEFAULT_CONCURRENCY,
  DEFAULT_RATE_LIMIT_PER_MINUTE,
  XG_PROVIDER_DEFINITIONS,
} from '../../src/lib/providerRegistry.mjs';
import { PROVIDER_IDS } from './config.mjs';

export const PROVIDER_DEFINITIONS = Object.freeze(
  Object.fromEntries(
    PROVIDER_IDS.map((providerId) => {
      const definition = XG_PROVIDER_DEFINITIONS[providerId];
      return [
        providerId,
        Object.freeze({
          providerId,
          name: definition.displayName,
          attribution: Object.freeze({
            text: definition.attribution.label,
            url: definition.attribution.url,
          }),
        }),
      ];
    }),
  ),
);

const RECORD_ARRAY_KEYS = ['teams', 'games', 'skaters', 'goalies', 'shots'];

function normalizeAttribution(input, fallback) {
  const value = input ?? fallback;
  if (!value || typeof value !== 'object') {
    throw new Error('Provider attribution must include text and url.');
  }
  const text = String(value.text ?? '').trim();
  const url = String(value.url ?? '').trim();
  if (!text || !url) {
    throw new Error('Provider attribution must include non-empty text and url.');
  }
  return { text, url };
}

function normalizeCapabilities(input, providerId) {
  if (input !== undefined && (input === null || typeof input !== 'object')) {
    throw new Error(`Provider ${providerId} capabilities must be an object.`);
  }
  const capabilities = {};
  for (const key of CAPABILITY_KEYS) {
    const value = input?.[key];
    if (value !== undefined && typeof value !== 'boolean') {
      throw new Error(`Provider ${providerId} capability "${key}" must be a boolean.`);
    }
    capabilities[key] = value === true;
  }
  return capabilities;
}

function sameAttribution(left, right) {
  return left?.text === right.text && left?.url === right.url;
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cloneTableContextValue(value, context) {
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item, index) =>
      cloneTableContextValue(item, `${context}[${index}]`),
    );
  }
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        cloneTableContextValue(item, `${context}.${key}`),
      ]),
    );
  }
  throw new Error(`${context} must contain only JSON values.`);
}

function normalizeTableContext(input, providerId) {
  if (input === undefined || input === null) {
    return undefined;
  }
  if (!isObject(input)) {
    throw new Error(`Provider ${providerId} tableContext must be an object.`);
  }
  const tableType = String(input.tableType ?? '').trim();
  if (!tableType) {
    throw new Error(`Provider ${providerId} tableContext is missing tableType.`);
  }
  const normalized = cloneTableContextValue(input, `Provider ${providerId} tableContext`);
  normalized.tableType = tableType;
  return normalized;
}

function stampRecord(record, metadata, context) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error(`${context} must be an object.`);
  }
  for (const field of ['providerId', 'modelVersion', 'syncedAt']) {
    if (record[field] !== undefined && record[field] !== metadata[field]) {
      throw new Error(
        `${context} has mismatched ${field} "${record[field]}" (expected "${metadata[field]}").`,
      );
    }
  }
  if (record.attribution !== undefined && !sameAttribution(record.attribution, metadata.attribution)) {
    throw new Error(`${context} has mismatched attribution.`);
  }
  return {
    ...record,
    providerId: metadata.providerId,
    modelVersion: metadata.modelVersion,
    syncedAt: metadata.syncedAt,
    attribution: { ...metadata.attribution },
  };
}

export function normalizeProviderSnapshot(input, { providerId, season, now = () => new Date() }) {
  const definition = PROVIDER_DEFINITIONS[providerId];
  if (!definition) {
    throw new Error(`Unknown provider "${providerId}".`);
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error(`Provider ${providerId} adapter must return a snapshot object.`);
  }
  if (input.providerId !== undefined && input.providerId !== providerId) {
    throw new Error(
      `Provider ${providerId} adapter returned snapshot for "${input.providerId}".`,
    );
  }
  const modelVersion = String(input.modelVersion ?? '').trim();
  if (!modelVersion) {
    throw new Error(`Provider ${providerId} snapshot is missing modelVersion.`);
  }
  const rawSyncedAt = input.syncedAt ?? now().toISOString();
  const parsedSyncedAt = new Date(rawSyncedAt);
  if (Number.isNaN(parsedSyncedAt.getTime())) {
    throw new Error(`Provider ${providerId} snapshot has invalid syncedAt "${rawSyncedAt}".`);
  }
  const syncedAt = parsedSyncedAt.toISOString();
  const attribution = normalizeAttribution(input.attribution, definition.attribution);
  const capabilities = normalizeCapabilities(input.capabilities, providerId);
  const tableContext = normalizeTableContext(input.tableContext, providerId);
  const metadata = { providerId, modelVersion, syncedAt, attribution };

  const snapshot = {
    schemaVersion: 1,
    season,
    providerId,
    modelVersion,
    syncedAt,
    capabilities,
    attribution,
  };
  if (tableContext) {
    snapshot.tableContext = tableContext;
  }

  for (const key of RECORD_ARRAY_KEYS) {
    const records = input[key] ?? [];
    if (!Array.isArray(records)) {
      throw new Error(`Provider ${providerId} snapshot field "${key}" must be an array.`);
    }
    snapshot[key] = records.map((record, index) =>
      stampRecord(record, metadata, `Provider ${providerId} ${key}[${index}]`),
    );
  }

  return snapshot;
}

async function discoverAdapterModule(providerId) {
  const adapterUrl = new URL(`./adapters/${providerId}.mjs`, import.meta.url);
  try {
    await access(fileURLToPath(adapterUrl));
  } catch {
    return null;
  }
  return import(adapterUrl.href);
}

function resolveConfigStatus(providerId, configuredProviderIds) {
  const definition = XG_PROVIDER_DEFINITIONS[providerId];
  if (definition.accessTier === 'public-download') {
    return 'enabled';
  }
  if (!Array.isArray(configuredProviderIds)) {
    return undefined;
  }
  return configuredProviderIds.includes(providerId) ? 'configured' : 'unconfigured';
}

function unavailableMeta(definition, reason, configStatus) {
  const meta = {
    providerId: definition.providerId,
    name: definition.name,
    status: 'unavailable',
    reason,
    modelVersion: null,
    syncedAt: null,
    capabilities: null,
    attribution: { ...definition.attribution },
    href: null,
  };
  if (configStatus) {
    meta.configStatus = configStatus;
  }
  return meta;
}

export async function loadProviderSnapshots({
  providerIds = PROVIDER_IDS,
  season,
  cacheDir,
  refreshMode,
  credentialPaths = {},
  configuredProviderIds,
  concurrency = DEFAULT_CONCURRENCY,
  rateLimitPerMinute = DEFAULT_RATE_LIMIT_PER_MINUTE,
  logger = console,
  providerAdapters = {},
  env = process.env,
  now = () => new Date(),
  fetchImpl = fetch,
  discoverAdapters = true,
}) {
  const metas = [];
  const snapshots = {};

  for (const providerId of providerIds) {
    const definition = PROVIDER_DEFINITIONS[providerId];
    if (!definition) {
      throw new Error(`Unknown provider "${providerId}".`);
    }

    let adapter = providerAdapters[providerId] ?? null;
    if (!adapter && discoverAdapters) {
      adapter = await discoverAdapterModule(providerId);
    }
    const registryDefinition = XG_PROVIDER_DEFINITIONS[providerId];
    const configStatus = resolveConfigStatus(providerId, configuredProviderIds);
    const legacyFetch =
      typeof adapter === 'function' ? adapter : adapter?.fetchSnapshot ?? adapter?.default ?? null;
    const directSync =
      adapter && typeof adapter === 'object' && typeof adapter.sync === 'function'
        ? adapter.sync.bind(adapter)
        : null;
    const provider =
      legacyFetch || directSync
        ? {
            ...registryDefinition,
            sync: async (providerConfig) =>
              directSync
                ? directSync(providerConfig)
                : legacyFetch({
                    ...providerConfig,
                    now,
                    fetchImpl,
                    logger,
                    config: providerConfig,
                  }),
          }
        : registryDefinition;

    let result;
    try {
      const providerConfig = {
        providerId,
        season,
        cacheDir,
        refreshMode,
        env,
        concurrency,
        rateLimitPerMinute,
        credentialPath: credentialPaths[providerId] ?? null,
        fetchImpl,
        logger,
        now,
      };
      result = await provider.sync(providerConfig);
    } catch (error) {
      throw new Error(`Provider ${providerId} adapter failed: ${error.message}`, { cause: error });
    }

    if (result?.status === 'unavailable') {
      const reason = String(result.reason ?? '').trim();
      if (!reason) {
        throw new Error(`Provider ${providerId} returned unavailable status without a reason.`);
      }
      metas.push(unavailableMeta(definition, reason, configStatus));
      continue;
    }

    if (!result) {
      throw new Error(
        `Provider ${providerId} adapter returned no snapshot. Return a snapshot or { status: "unavailable", reason }.`,
      );
    }

    const snapshot = normalizeProviderSnapshot(result, { providerId, season, now });
    snapshots[providerId] = snapshot;
    const availableMeta = {
      providerId,
      name: definition.name,
      status: 'available',
      reason: null,
      modelVersion: snapshot.modelVersion,
      syncedAt: snapshot.syncedAt,
      capabilities: snapshot.capabilities,
      attribution: snapshot.attribution,
      href: `providers/${providerId}.json`,
    };
    if (configStatus) {
      availableMeta.configStatus = configStatus;
    }
    if (snapshot.tableContext) {
      availableMeta.tableContext = snapshot.tableContext;
    }
    metas.push(availableMeta);
  }

  return { metas, snapshots };
}
