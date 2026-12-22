export const PROVIDER_IDS = Object.freeze([
  'moneypuck',
  'naturalstattrick',
  'onice',
  'pucknightly',
]);

export const CAPABILITY_KEYS = Object.freeze([
  'shotLevel',
  'team',
  'skater',
  'goalie',
  'gameLog',
  'situation',
  'periodSplits',
]);

export const CAPABILITY_LABELS = Object.freeze({
  shotLevel: 'Shot-level xG',
  team: 'Team',
  skater: 'Skater',
  goalie: 'Goalie',
  gameLog: 'Game log',
  situation: 'Situation splits',
  periodSplits: 'Period splits',
});
export const ACCESS_TIERS = Object.freeze(['public-download', 'key-required']);
export const PROVIDER_STATUSES = Object.freeze([
  'enabled',
  'configured',
  'disabled',
  'unconfigured',
]);
export const DEFAULT_MODEL_ID = 'moneypuck';
export const DEFAULT_RATE_LIMIT_PER_MINUTE = 60;
export const DEFAULT_CONCURRENCY = 6;

export class ProviderRegistryError extends Error {
  constructor(errors) {
    const list = Array.isArray(errors) ? errors : [String(errors)];
    super(`Invalid public model provider registry:\n- ${list.join('\n- ')}`);
    this.name = 'ProviderRegistryError';
    this.errors = list;
  }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isHttpUrl(value) {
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

function unavailableSync(providerId) {
  return async () => ({
    status: 'unavailable',
    reason: `Provider adapter for ${providerId} is not implemented yet.`,
  });
}

const PROVIDER_DEFINITIONS = {
  moneypuck: {
    id: 'moneypuck',
    displayName: 'MoneyPuck',
    modelVersion: 'published',
    accessTier: 'public-download',
    methodology: {
      summary:
        'Gradient-boosted expected-goals model built from public NHL play-by-play, with listed shot-, game-, and season-level public downloads. Does not see passes, screens, rush type, or goalie positioning.',
      url: 'https://moneypuck.com/about.htm',
    },
    attribution: {
      label: 'MoneyPuck (moneypuck.com)',
      url: 'https://moneypuck.com/',
      termsUrl: 'https://moneypuck.com/about.htm',
    },
    capabilities: {
      shotLevel: true,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: true,
    },
    coverage: {
      teams: 'All 32 NHL teams',
      seasons: 'Current season and listed historical public downloads',
      summary: 'Full shot-level, team, skater, goalie, game-log, situation, and period coverage.',
    },
    syncMethods: ['listed-public-downloads'],
    credentials: null,
    sync: unavailableSync('moneypuck'),
  },
  naturalstattrick: {
    id: 'naturalstattrick',
    displayName: 'Natural Stat Trick',
    modelVersion: 'published',
    accessTier: 'key-required',
    methodology: {
      summary:
        'Public advanced-stat tables with Natural Stat Trick xG and xGF/xGA metrics. Aggregate tables only; no documented public shot-level xG feed, and no scraping of human-facing pages.',
      url: 'https://www.naturalstattrick.com/glossary.php?lines=',
    },
    attribution: {
      label: 'Natural Stat Trick (naturalstattrick.com)',
      url: 'https://www.naturalstattrick.com/',
      termsUrl: 'https://www.naturalstattrick.com/scraping.php',
    },
    capabilities: {
      shotLevel: false,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: false,
    },
    coverage: {
      teams: 'All 32 NHL teams',
      seasons: 'Current season and supported historical aggregate tables',
      summary: 'Aggregate team, skater, goalie, game-log, and situation tables via approved key access.',
    },
    syncMethods: ['approved-api-key'],
    credentials: {
      envVar: 'NATURALSTATTRICK_KEY',
      fileEnvVar: 'NATURALSTATTRICK_KEY_FILE',
      setupUrl: 'https://www.naturalstattrick.com/scraping.php',
    },
    sync: unavailableSync('naturalstattrick'),
  },
  onice: {
    id: 'onice',
    displayName: 'onice.dev',
    modelVersion: 'published',
    accessTier: 'key-required',
    methodology: {
      summary:
        'Independent xG, Corsi, RAPM, and advanced-stat tables calculated from public NHL data. The free API plan is aggregate-only for the newest two seasons; no shot-level or paid-plan endpoints.',
      url: 'https://onice.dev/docs/api/',
    },
    attribution: {
      label: 'Data: onice.dev',
      url: 'https://onice.dev/',
      termsUrl: 'https://onice.dev/terms/',
    },
    capabilities: {
      shotLevel: false,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: false,
    },
    coverage: {
      teams: 'All 32 NHL teams',
      seasons: 'Newest two seasons on the free API plan',
      summary:
        'Aggregate team, skater, goalie, game-log, and situation tables through the free key plan; non-commercial use with visible credit.',
    },
    syncMethods: ['free-api-key', 'non-commercial-csv-download'],
    credentials: {
      envVar: 'ONICE_API_KEY',
      fileEnvVar: 'ONICE_API_KEY_FILE',
      setupUrl: 'https://onice.dev/developers/plans/',
    },
    sync: unavailableSync('onice'),
  },
  pucknightly: {
    id: 'pucknightly',
    displayName: 'Puck Nightly',
    modelVersion: 'published',
    accessTier: 'public-download',
    methodology: {
      summary:
        'Own logistic-regression xG model published as CC BY 4.0 open datasets for unblocked shots plus team, skater, goalie, game-log, situation, and period-split tables. Current-season open tables only; no website scraping.',
      url: 'https://pucknightly.com/methodology/',
    },
    attribution: {
      label: 'Source: Puck Nightly (pucknightly.com)',
      url: 'https://pucknightly.com/',
      termsUrl: 'https://pucknightly.com/terms/',
    },
    capabilities: {
      shotLevel: true,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: true,
    },
    coverage: {
      teams: 'All 32 NHL teams',
      seasons: 'Current season open tables',
      summary:
        'Shot-level xG plus team, skater, goalie, game-log, situation, and period-split open data under CC BY 4.0.',
    },
    syncMethods: ['open-json-api', 'weekly-csv-export'],
    credentials: null,
    sync: unavailableSync('pucknightly'),
  },
};

function freezeProvider(provider) {
  return Object.freeze({
    ...provider,
    methodology: Object.freeze({ ...provider.methodology }),
    attribution: Object.freeze({ ...provider.attribution }),
    capabilities: Object.freeze({ ...provider.capabilities }),
    coverage: Object.freeze({ ...provider.coverage }),
    credentials: provider.credentials ? Object.freeze({ ...provider.credentials }) : null,
    syncMethods: Object.freeze([...provider.syncMethods]),
  });
}

export const XG_PROVIDER_DEFINITIONS = Object.freeze(
  Object.fromEntries(
    PROVIDER_IDS.map((providerId) => [providerId, freezeProvider(PROVIDER_DEFINITIONS[providerId])]),
  ),
);

export const BUILTIN_PROVIDERS = Object.freeze(
  PROVIDER_IDS.map((providerId) => XG_PROVIDER_DEFINITIONS[providerId]),
);

function validateProvider(provider, context) {
  const errors = [];
  if (!isObject(provider)) {
    return [`${context} must be an object.`];
  }
  if (!isNonEmptyString(provider.id)) {
    errors.push(`${context}.id is required.`);
  } else if (!PROVIDER_IDS.includes(provider.id)) {
    errors.push(`${context}.id "${provider.id}" is not a supported provider.`);
  }
  if (!isNonEmptyString(provider.displayName)) {
    errors.push(`${context}.displayName is required.`);
  }
  if (!isNonEmptyString(provider.modelVersion)) {
    errors.push(`${context}.modelVersion is required.`);
  }
  if (!ACCESS_TIERS.includes(provider.accessTier)) {
    errors.push(
      `${context}.accessTier must be one of: ${ACCESS_TIERS.join(', ')}.`,
    );
  }

  if (!isObject(provider.methodology)) {
    errors.push(`${context}.methodology is required.`);
  } else {
    if (!isNonEmptyString(provider.methodology.summary)) {
      errors.push(`${context}.methodology.summary is required.`);
    }
    if (!isHttpUrl(provider.methodology.url)) {
      errors.push(`${context}.methodology.url must be a valid http(s) URL.`);
    }
  }

  if (!isObject(provider.attribution)) {
    errors.push(`${context}.attribution is required.`);
  } else {
    if (!isNonEmptyString(provider.attribution.label)) {
      errors.push(`${context}.attribution.label is required.`);
    }
    if (!isHttpUrl(provider.attribution.url)) {
      errors.push(`${context}.attribution.url must be a valid http(s) URL.`);
    }
    if (!isHttpUrl(provider.attribution.termsUrl)) {
      errors.push(
        `${context}.attribution.termsUrl must be a valid http(s) URL (terms link is required).`,
      );
    }
  }

  if (!isObject(provider.capabilities)) {
    errors.push(`${context}.capabilities is required.`);
  } else {
    for (const key of CAPABILITY_KEYS) {
      if (!(key in provider.capabilities) || provider.capabilities[key] === undefined) {
        errors.push(
          `${context}.capabilities.${key} is missing (all capability flags are required).`,
        );
      } else if (typeof provider.capabilities[key] !== 'boolean') {
        errors.push(`${context}.capabilities.${key} must be a boolean.`);
      }
    }
  }

  if (!isObject(provider.coverage)) {
    errors.push(`${context}.coverage is required.`);
  } else {
    for (const field of ['teams', 'seasons', 'summary']) {
      if (!isNonEmptyString(provider.coverage[field])) {
        errors.push(`${context}.coverage.${field} is required.`);
      }
    }
  }

  if (
    !Array.isArray(provider.syncMethods) ||
    provider.syncMethods.length === 0 ||
    provider.syncMethods.some((method) => !isNonEmptyString(method))
  ) {
    errors.push(`${context}.syncMethods must be a non-empty array of method names.`);
  }

  if (provider.accessTier === 'key-required') {
    if (!isObject(provider.credentials)) {
      errors.push(`${context}.credentials is required for key-required providers.`);
    }
  }
  if (provider.credentials !== null && provider.credentials !== undefined) {
    if (!isObject(provider.credentials)) {
      errors.push(`${context}.credentials must be an object or null.`);
    } else {
      for (const field of ['envVar', 'fileEnvVar']) {
        if (!isNonEmptyString(provider.credentials[field])) {
          errors.push(`${context}.credentials.${field} is required.`);
        }
      }
      if (!isHttpUrl(provider.credentials.setupUrl)) {
        errors.push(`${context}.credentials.setupUrl must be a valid http(s) URL.`);
      }
    }
  }

  if (typeof provider.sync !== 'function') {
    errors.push(`${context}.sync must be a function.`);
  }

  return errors;
}

export function validateProviderDefinitions(providers) {
  if (!Array.isArray(providers) || providers.length === 0) {
    throw new ProviderRegistryError(['At least one provider definition is required.']);
  }
  const errors = [];
  const seenIds = new Set();
  providers.forEach((provider, index) => {
    const context =
      isObject(provider) && isNonEmptyString(provider.id)
        ? `provider "${provider.id}"`
        : `providers[${index}]`;
    errors.push(...validateProvider(provider, context));
    if (isObject(provider) && isNonEmptyString(provider.id)) {
      if (seenIds.has(provider.id)) {
        errors.push(`${context} has duplicate provider id "${provider.id}".`);
      } else {
        seenIds.add(provider.id);
      }
    }
  });
  if (errors.length > 0) {
    throw new ProviderRegistryError(errors);
  }
  return providers;
}

function validateProviderList(list, label, knownIds) {
  if (list === undefined) {
    return null;
  }
  if (!Array.isArray(list)) {
    throw new ProviderRegistryError([`${label} must be an array of provider ids.`]);
  }
  const ids = [];
  const seen = new Set();
  for (const id of list) {
    if (!isNonEmptyString(id)) {
      throw new ProviderRegistryError([`${label} entries must be non-empty provider ids.`]);
    }
    if (!knownIds.has(id)) {
      throw new ProviderRegistryError([`${label} includes unknown provider "${id}".`]);
    }
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

function validatePositiveNumber(value, label, { integer = false } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new ProviderRegistryError([`${label} must be a positive number.`]);
  }
  if (integer && !Number.isInteger(value)) {
    throw new ProviderRegistryError([`${label} must be a positive integer.`]);
  }
  return value;
}

export class ProviderRegistry {
  constructor(providers, config = {}) {
    const definitions = validateProviderDefinitions(providers);
    if (!isObject(config)) {
      throw new ProviderRegistryError(['Registry configuration must be an object.']);
    }

    const providerById = new Map(definitions.map((provider) => [provider.id, provider]));
    const knownIds = new Set(providerById.keys());
    const enabled =
      validateProviderList(config.enabledProviders, 'enabled provider list', knownIds) ?? [
        ...providerById.keys(),
      ];
    const enabledSet = new Set(enabled);
    const explicitConfigured = validateProviderList(
      config.configuredProviders,
      'configured provider list',
      knownIds,
    );
    let defaultModel;
    if (config.defaultModel !== undefined) {
      defaultModel = config.defaultModel;
      if (!isNonEmptyString(defaultModel) || !providerById.has(defaultModel)) {
        throw new ProviderRegistryError([
          `Default model "${defaultModel}" is not a registered provider.`,
        ]);
      }
      if (enabled.length > 0 && !enabledSet.has(defaultModel)) {
        throw new ProviderRegistryError([
          `Default model "${defaultModel}" must be enabled.`,
        ]);
      }
    } else if (enabledSet.has(DEFAULT_MODEL_ID)) {
      defaultModel = DEFAULT_MODEL_ID;
    } else {
      defaultModel = enabled[0] ?? definitions[0].id;
    }
    const rateLimitPerMinute = validatePositiveNumber(
      config.rateLimitPerMinute ?? DEFAULT_RATE_LIMIT_PER_MINUTE,
      'rateLimitPerMinute',
    );
    const concurrency = validatePositiveNumber(
      config.concurrency ?? DEFAULT_CONCURRENCY,
      'concurrency',
      { integer: true },
    );
    if (config.credentialSources !== undefined && !isObject(config.credentialSources)) {
      throw new ProviderRegistryError(['credentialSources must be an object.']);
    }
    const credentialSources = config.credentialSources ?? {};

    const configuredSet = new Set(
      definitions
        .filter((provider) => provider.accessTier === 'public-download')
        .map((provider) => provider.id),
    );
    for (const providerId of explicitConfigured ?? []) {
      if (providerById.get(providerId)?.accessTier === 'key-required') {
        configuredSet.add(providerId);
      }
    }

    this.providers = Object.freeze([...definitions]);
    this.providerById = providerById;
    this.enabledProviderIds = Object.freeze([...enabledSet]);
    this.configuredProviderIds = Object.freeze(
      definitions
        .filter((provider) => configuredSet.has(provider.id))
        .map((provider) => provider.id),
    );
    this.defaultProvider = providerById.get(defaultModel);
    this.defaultModel = defaultModel;
    this.rateLimitPerMinute = rateLimitPerMinute;
    this.concurrency = concurrency;
    this.enabledProviders = Object.freeze(
      definitions.filter((provider) => enabledSet.has(provider.id)),
    );
    this.configuredProviders = Object.freeze(
      definitions.filter((provider) => configuredSet.has(provider.id)),
    );
    this.readyProviders = Object.freeze(
      definitions.filter(
        (provider) => enabledSet.has(provider.id) && configuredSet.has(provider.id),
      ),
    );

    const statuses = definitions.map((provider) => {
      const isEnabled = enabledSet.has(provider.id);
      const isConfigured = configuredSet.has(provider.id);
      let status;
      if (!isEnabled) {
        status = 'disabled';
      } else if (!isConfigured) {
        status = 'unconfigured';
      } else if (provider.accessTier === 'public-download') {
        status = 'enabled';
      } else {
        status = 'configured';
      }
      return Object.freeze({
        id: provider.id,
        displayName: provider.displayName,
        status,
        enabled: isEnabled,
        configured: isConfigured,
        isDefault: provider.id === defaultModel,
        accessTier: provider.accessTier,
        modelVersion: provider.modelVersion,
        capabilities: provider.capabilities,
        coverage: provider.coverage,
        attribution: provider.attribution,
        methodology: provider.methodology,
        credentialSource:
          typeof credentialSources[provider.id] === 'string'
            ? credentialSources[provider.id]
            : null,
        credentials: provider.credentials,
        provider,
      });
    });
    this.statuses = Object.freeze(statuses);
    this.statusById = new Map(statuses.map((status) => [status.id, status]));
  }

  getProvider(providerId) {
    return this.providerById.get(providerId);
  }

  getStatus(providerId) {
    return this.statusById.get(providerId);
  }

  isEnabled(providerId) {
    return this.statusById.get(providerId)?.enabled === true;
  }

  isConfigured(providerId) {
    return this.statusById.get(providerId)?.configured === true;
  }

  getEnabledProviders() {
    return this.enabledProviders;
  }

  getConfiguredProviders() {
    return this.configuredProviders;
  }

  getDefaultProvider() {
    return this.defaultProvider;
  }

  formatStatus() {
    return formatProviderStatus(this);
  }
}

export function getEnabledCapabilities(capabilities) {
  if (!isObject(capabilities)) {
    return [];
  }
  return CAPABILITY_KEYS.filter((key) => capabilities[key] === true).map((key) => ({
    key,
    label: CAPABILITY_LABELS[key],
  }));
}

export function createProviderRegistry(providers = BUILTIN_PROVIDERS, config = {}) {
  return new ProviderRegistry(providers, config);
}

export function formatProviderStatus(registryOrStatuses) {
  const statuses = Array.isArray(registryOrStatuses)
    ? registryOrStatuses
    : registryOrStatuses?.statuses;
  if (!Array.isArray(statuses) || statuses.length === 0) {
    throw new Error('Provider status requires at least one provider.');
  }
  const defaultEntry = statuses.find((entry) => entry.isDefault) ?? statuses[0];
  const lines = [
    `Default model: ${defaultEntry.displayName} (${defaultEntry.id}) · ${defaultEntry.status}`,
    'Providers:',
  ];

  for (const entry of statuses) {
    const tags = [entry.status, entry.accessTier];
    if (entry.isDefault) {
      tags.push('default');
    }
    lines.push(`- ${entry.displayName} (${entry.id}): ${tags.join(' · ')}`);

    const enabledCapabilities = getEnabledCapabilities(entry.capabilities).map(
      ({ label }) => label,
    );
    lines.push(
      `  capabilities: ${enabledCapabilities.length > 0 ? enabledCapabilities.join(', ') : 'none'}`,
    );
    lines.push(`  attribution: ${entry.attribution.label}`);

    if (entry.accessTier === 'key-required') {
      if (entry.configured) {
        lines.push(`  credential: ${entry.credentialSource ?? 'configured'}`);
      } else {
        const credential = entry.credentials;
        lines.push(
          `  credential: missing ${credential?.envVar ?? 'API key'} (or ${credential?.fileEnvVar ?? 'credential file'})`,
        );
      }
    } else {
      lines.push('  credential: not required');
    }
  }

  return lines.join('\n');
}
