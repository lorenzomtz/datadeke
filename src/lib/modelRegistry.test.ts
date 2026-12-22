import { describe, expect, it } from 'vitest';
import {
  CAPABILITY_KEYS,
  CAPABILITY_LABELS,
  DEFAULT_MODEL_ID,
  XG_PROVIDER_DEFINITIONS,
  createProviderRegistry,
  formatProviderStatus,
  getEnabledCapabilities,
  validateProviderDefinitions,
  type XgProvider,
} from './modelRegistry';

function cloneProvider(provider: XgProvider): XgProvider {
  return {
    ...provider,
    methodology: { ...provider.methodology },
    attribution: { ...provider.attribution },
    capabilities: { ...provider.capabilities },
    coverage: { ...provider.coverage },
    credentials: provider.credentials ? { ...provider.credentials } : null,
    syncMethods: [...provider.syncMethods],
  };
}

describe('public model provider definitions', () => {
  it('publishes all four providers with attribution, terms, methodology, coverage, and access tiers', () => {
    expect(Object.keys(XG_PROVIDER_DEFINITIONS)).toEqual([
      'moneypuck',
      'naturalstattrick',
      'onice',
      'pucknightly',
    ]);
    expect(DEFAULT_MODEL_ID).toBe('moneypuck');

    expect(XG_PROVIDER_DEFINITIONS.moneypuck).toMatchObject({
      id: 'moneypuck',
      displayName: 'MoneyPuck',
      accessTier: 'public-download',
      attribution: {
        label: 'MoneyPuck (moneypuck.com)',
        url: 'https://moneypuck.com/',
        termsUrl: 'https://moneypuck.com/about.htm',
      },
      methodology: { url: 'https://moneypuck.com/about.htm' },
    });
    expect(XG_PROVIDER_DEFINITIONS.naturalstattrick).toMatchObject({
      id: 'naturalstattrick',
      displayName: 'Natural Stat Trick',
      accessTier: 'key-required',
      attribution: {
        label: 'Natural Stat Trick (naturalstattrick.com)',
        url: 'https://www.naturalstattrick.com/',
        termsUrl: 'https://www.naturalstattrick.com/scraping.php',
      },
    });
    expect(XG_PROVIDER_DEFINITIONS.onice).toMatchObject({
      id: 'onice',
      displayName: 'onice.dev',
      accessTier: 'key-required',
      attribution: {
        label: 'Data: onice.dev',
        url: 'https://onice.dev/',
        termsUrl: 'https://onice.dev/terms/',
      },
    });
    expect(XG_PROVIDER_DEFINITIONS.pucknightly).toMatchObject({
      id: 'pucknightly',
      displayName: 'Puck Nightly',
      accessTier: 'public-download',
      attribution: {
        label: 'Source: Puck Nightly (pucknightly.com)',
        url: 'https://pucknightly.com/',
        termsUrl: 'https://pucknightly.com/terms/',
      },
      methodology: { url: 'https://pucknightly.com/methodology/' },
    });

    for (const definition of Object.values(XG_PROVIDER_DEFINITIONS)) {
      expect(definition.modelVersion.trim()).not.toBe('');
      expect(definition.methodology.summary.trim()).not.toBe('');
      expect(definition.coverage.summary.trim()).not.toBe('');
      expect(definition.syncMethods.length).toBeGreaterThan(0);
      expect(typeof definition.sync).toBe('function');
      expect(Object.keys(definition.capabilities).sort()).toEqual([...CAPABILITY_KEYS].sort());
    }

    expect(XG_PROVIDER_DEFINITIONS.moneypuck.capabilities).toEqual({
      shotLevel: true,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: true,
    });
    expect(XG_PROVIDER_DEFINITIONS.naturalstattrick.capabilities).toEqual({
      shotLevel: false,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: false,
    });
    expect(XG_PROVIDER_DEFINITIONS.onice.capabilities.shotLevel).toBe(false);
    expect(XG_PROVIDER_DEFINITIONS.pucknightly.capabilities).toEqual({
      shotLevel: true,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: true,
    });

    expect(CAPABILITY_LABELS.shotLevel).toBe('Shot-level xG');
    expect(
      getEnabledCapabilities(XG_PROVIDER_DEFINITIONS.naturalstattrick.capabilities).map(
        ({ key, label }) => `${key}: ${label}`,
      ),
    ).toEqual([
      'team: Team',
      'skater: Skater',
      'goalie: Goalie',
      'gameLog: Game log',
      'situation: Situation splits',
    ]);
  });
});

describe('provider registry validation', () => {
  it('rejects duplicate provider ids', () => {
    const provider = cloneProvider(XG_PROVIDER_DEFINITIONS.moneypuck);
    expect(() =>
      createProviderRegistry([provider, cloneProvider(XG_PROVIDER_DEFINITIONS.moneypuck)]),
    ).toThrow(/duplicate provider id/i);
  });

  it('rejects missing ids and duplicate ids collected from invalid definitions', () => {
    const missingId = cloneProvider(XG_PROVIDER_DEFINITIONS.moneypuck);
    delete (missingId as Partial<XgProvider>).id;
    const duplicate = cloneProvider(XG_PROVIDER_DEFINITIONS.onice);

    expect(() =>
      createProviderRegistry([missingId, duplicate, cloneProvider(duplicate)]),
    ).toThrow(/id.*required/i);
    expect(() => validateProviderDefinitions([missingId])).toThrow(/id.*required/i);
  });

  it('rejects missing capability flags and non-boolean capability values', () => {
    const missingCapability = cloneProvider(XG_PROVIDER_DEFINITIONS.moneypuck);
    delete (missingCapability.capabilities as Partial<XgProvider['capabilities']>).shotLevel;
    expect(() => createProviderRegistry([missingCapability])).toThrow(
      /capabilit.*shotLevel/i,
    );

    const nonBoolean = cloneProvider(XG_PROVIDER_DEFINITIONS.moneypuck) as unknown as {
      capabilities: Record<string, unknown>;
    };
    nonBoolean.capabilities.periodSplits = 'yes';
    expect(() =>
      createProviderRegistry([nonBoolean as unknown as XgProvider]),
    ).toThrow(/capabilit.*periodSplits.*boolean/i);
  });

  it('rejects missing attribution, terms links, methodology, coverage, and sync methods', () => {
    const missingAttribution = cloneProvider(XG_PROVIDER_DEFINITIONS.moneypuck);
    delete (missingAttribution as Partial<XgProvider>).attribution;
    expect(() => createProviderRegistry([missingAttribution])).toThrow(/attribution/i);

    const missingTerms = cloneProvider(XG_PROVIDER_DEFINITIONS.moneypuck);
    missingTerms.attribution.termsUrl = '';
    expect(() => createProviderRegistry([missingTerms])).toThrow(/terms/i);

    const invalidTerms = cloneProvider(XG_PROVIDER_DEFINITIONS.moneypuck);
    invalidTerms.attribution.termsUrl = 'not-a-url';
    expect(() => createProviderRegistry([invalidTerms])).toThrow(/terms/i);

    const missingMethodology = cloneProvider(XG_PROVIDER_DEFINITIONS.moneypuck);
    delete (missingMethodology as Partial<XgProvider>).methodology;
    expect(() => createProviderRegistry([missingMethodology])).toThrow(/methodology/i);

    const missingCoverage = cloneProvider(XG_PROVIDER_DEFINITIONS.moneypuck);
    missingCoverage.coverage = {} as XgProvider['coverage'];
    expect(() => createProviderRegistry([missingCoverage])).toThrow(/coverage/i);

    const missingSyncMethods = cloneProvider(XG_PROVIDER_DEFINITIONS.moneypuck);
    missingSyncMethods.syncMethods = [];
    expect(() => createProviderRegistry([missingSyncMethods])).toThrow(/syncMethods/i);

    const missingSync = cloneProvider(XG_PROVIDER_DEFINITIONS.moneypuck);
    delete (missingSync as Partial<XgProvider>).sync;
    expect(() => createProviderRegistry([missingSync])).toThrow(/sync.*function/i);
  });

  it('rejects unsupported provider ids', () => {
    const unsupported = cloneProvider(XG_PROVIDER_DEFINITIONS.moneypuck);
    (unsupported as unknown as { id: string }).id = 'unknown-provider';
    expect(() => createProviderRegistry([unsupported])).toThrow(/supported provider/i);
  });

  it('requires key-based providers to document their credential requirement', () => {
    const keyProvider = cloneProvider(XG_PROVIDER_DEFINITIONS.onice);
    keyProvider.credentials = null;
    expect(() => createProviderRegistry([keyProvider])).toThrow(/credential/i);
  });
});

describe('provider registry configuration and status', () => {
  it('distinguishes enabled, configured, disabled, and unconfigured providers', () => {
    const registry = createProviderRegistry(
      Object.values(XG_PROVIDER_DEFINITIONS),
      {
        enabledProviders: ['moneypuck', 'onice', 'naturalstattrick'],
        configuredProviders: ['onice'],
        defaultModel: 'moneypuck',
        credentialSources: {
          onice: 'env:ONICE_API_KEY',
          naturalstattrick: 'env:NATURALSTATTRICK_KEY',
        },
      },
    );

    expect(registry.statuses.map(({ id, status }) => ({ id, status }))).toEqual([
      { id: 'moneypuck', status: 'enabled' },
      { id: 'naturalstattrick', status: 'unconfigured' },
      { id: 'onice', status: 'configured' },
      { id: 'pucknightly', status: 'disabled' },
    ]);
    expect(registry.enabledProviders.map((provider) => provider.id)).toEqual([
      'moneypuck',
      'naturalstattrick',
      'onice',
    ]);
    expect(registry.configuredProviders.map((provider) => provider.id)).toEqual([
      'moneypuck',
      'onice',
      'pucknightly',
    ]);
    expect(registry.readyProviders.map((provider) => provider.id)).toEqual([
      'moneypuck',
      'onice',
    ]);
    expect(registry.defaultProvider.id).toBe('moneypuck');
    expect(registry.getStatus('onice')).toMatchObject({
      status: 'configured',
      enabled: true,
      configured: true,
      isDefault: false,
      credentialSource: 'env:ONICE_API_KEY',
    });
    expect(registry.getStatus('pucknightly')).toMatchObject({
      status: 'disabled',
      enabled: false,
      configured: true,
    });
  });

  it('rejects unknown default models and unknown provider ids in configuration', () => {
    expect(() =>
      createProviderRegistry(Object.values(XG_PROVIDER_DEFINITIONS), {
        defaultModel: 'missing-model',
      }),
    ).toThrow(/default model.*missing-model/i);

    expect(() =>
      createProviderRegistry(Object.values(XG_PROVIDER_DEFINITIONS), {
        enabledProviders: ['moneypuck', 'missing-model'],
      }),
    ).toThrow(/enabled provider.*missing-model/i);

    expect(() =>
      createProviderRegistry(Object.values(XG_PROVIDER_DEFINITIONS), {
        configuredProviders: ['moneypuck', 'missing-model'],
      }),
    ).toThrow(/configured provider.*missing-model/i);
  });

  it('rejects a disabled default model and chooses an enabled default when unset', () => {
    expect(() =>
      createProviderRegistry(Object.values(XG_PROVIDER_DEFINITIONS), {
        enabledProviders: ['onice'],
        defaultModel: 'moneypuck',
      }),
    ).toThrow(/default model.*must be enabled/i);

    const registry = createProviderRegistry(Object.values(XG_PROVIDER_DEFINITIONS), {
      enabledProviders: ['naturalstattrick', 'onice'],
    });
    expect(registry.defaultProvider.id).toBe('naturalstattrick');
    expect(registry.getStatus('naturalstattrick')?.isDefault).toBe(true);
  });

  it('formats status without exposing credential values', () => {
    const registry = createProviderRegistry(Object.values(XG_PROVIDER_DEFINITIONS), {
      enabledProviders: ['moneypuck', 'onice', 'naturalstattrick'],
      configuredProviders: ['onice'],
      defaultModel: 'onice',
      credentialSources: { onice: 'env:ONICE_API_KEY' },
    });

    const output = formatProviderStatus(registry);

    expect(output).toContain('Default model: onice.dev (onice) · configured');
    expect(output).toContain('MoneyPuck (moneypuck): enabled');
    expect(output).toContain('Natural Stat Trick (naturalstattrick): unconfigured');
    expect(output).toContain('onice.dev (onice): configured');
    expect(output).toContain('Puck Nightly (pucknightly): disabled');
    expect(output).toContain('Situation splits');
    expect(output).toContain('env:ONICE_API_KEY');
    expect(output).not.toMatch(/super-secret-value/);
  });
});
