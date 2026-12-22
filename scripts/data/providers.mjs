import { access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PROVIDER_IDS } from './config.mjs';

export const PROVIDER_DEFINITIONS = Object.freeze({
  moneypuck: Object.freeze({
    providerId: 'moneypuck',
    name: 'MoneyPuck',
    url: 'https://moneypuck.com/',
    attribution: Object.freeze({ text: 'MoneyPuck (moneypuck.com)', url: 'https://moneypuck.com/' }),
  }),
  naturalstattrick: Object.freeze({
    providerId: 'naturalstattrick',
    name: 'Natural Stat Trick',
    url: 'https://www.naturalstattrick.com/',
    attribution: Object.freeze({
      text: 'Natural Stat Trick (naturalstattrick.com)',
      url: 'https://www.naturalstattrick.com/',
    }),
  }),
  onice: Object.freeze({
    providerId: 'onice',
    name: 'onice.dev',
    url: 'https://onice.dev/',
    attribution: Object.freeze({ text: 'Data: onice.dev', url: 'https://onice.dev/' }),
  }),
  pucknightly: Object.freeze({
    providerId: 'pucknightly',
    name: 'Puck Nightly',
    url: 'https://pucknightly.com/',
    attribution: Object.freeze({
      text: 'Source: Puck Nightly (pucknightly.com)',
      url: 'https://pucknightly.com/',
    }),
  }),
});

const CAPABILITY_KEYS = ['team', 'game', 'skater', 'goalie', 'shotLevel'];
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

export async function loadProviderSnapshots({
  providerIds = PROVIDER_IDS,
  season,
  cacheDir,
  refreshMode,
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
    const fetchSnapshot =
      typeof adapter === 'function' ? adapter : adapter?.fetchSnapshot ?? adapter?.default ?? null;

    if (typeof fetchSnapshot !== 'function') {
      metas.push({
        providerId,
        name: definition.name,
        status: 'unavailable',
        reason: 'Provider adapter is not implemented yet.',
        modelVersion: null,
        syncedAt: null,
        capabilities: null,
        attribution: { ...definition.attribution },
        href: null,
      });
      continue;
    }

    let result;
    try {
      result = await fetchSnapshot({
        providerId,
        season,
        cacheDir,
        refreshMode,
        env,
        now,
        fetchImpl,
        logger,
      });
    } catch (error) {
      throw new Error(`Provider ${providerId} adapter failed: ${error.message}`, { cause: error });
    }

    if (result?.status === 'unavailable') {
      const reason = String(result.reason ?? '').trim();
      if (!reason) {
        throw new Error(`Provider ${providerId} returned unavailable status without a reason.`);
      }
      metas.push({
        providerId,
        name: definition.name,
        status: 'unavailable',
        reason,
        modelVersion: null,
        syncedAt: null,
        capabilities: null,
        attribution: { ...definition.attribution },
        href: null,
      });
      continue;
    }

    if (!result) {
      throw new Error(
        `Provider ${providerId} adapter returned no snapshot. Return a snapshot or { status: "unavailable", reason }.`,
      );
    }

    const snapshot = normalizeProviderSnapshot(result, { providerId, season, now });
    snapshots[providerId] = snapshot;
    metas.push({
      providerId,
      name: definition.name,
      status: 'available',
      reason: null,
      modelVersion: snapshot.modelVersion,
      syncedAt: snapshot.syncedAt,
      capabilities: snapshot.capabilities,
      attribution: snapshot.attribution,
      href: `providers/${providerId}.json`,
    });
  }

  return { metas, snapshots };
}
