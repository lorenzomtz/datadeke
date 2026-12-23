import { describe, expect, it } from 'vitest';
import { XG_PROVIDER_DEFINITIONS } from './modelRegistry';
import {
  ACTIVE_MODEL_STORAGE_KEY,
  MODEL_QUERY_PARAM,
  buildModelOptions,
  findCapabilitySwitchOptions,
  formatAccessTier,
  formatModelSyncDate,
  formatTableContext,
  modelSelectionUrl,
  readQueryModel,
  readStoredActiveModel,
  resolveDefaultModelId,
  resolveModelSelection,
  writeStoredActiveModel,
} from './modelSelection';
import type { ProviderMeta } from '../types/data';

function meta(overrides: Partial<ProviderMeta> & Pick<ProviderMeta, 'providerId' | 'name'>): ProviderMeta {
  return {
    status: 'available',
    reason: null,
    modelVersion: 'model-2026.1',
    syncedAt: '2026-12-22T12:00:00.000Z',
    capabilities: { ...XG_PROVIDER_DEFINITIONS[overrides.providerId].capabilities },
    attribution: {
      text: XG_PROVIDER_DEFINITIONS[overrides.providerId].attribution.label,
      url: XG_PROVIDER_DEFINITIONS[overrides.providerId].attribution.url,
    },
    href: `providers/${overrides.providerId}.json`,
    ...overrides,
  };
}

const moneyPuck = meta({ providerId: 'moneypuck', name: 'MoneyPuck' });
const naturalStatTrick = meta({
  providerId: 'naturalstattrick',
  name: 'Natural Stat Trick',
  capabilities: {
    shotLevel: false,
    team: true,
    skater: true,
    goalie: true,
    gameLog: true,
    situation: true,
    periodSplits: false,
  },
});
const puckNightly = meta({ providerId: 'pucknightly', name: 'Puck Nightly' });
const oniceUnconfigured = meta({
  providerId: 'onice',
  name: 'onice.dev',
  status: 'unavailable',
  reason: 'Missing ONICE_API_KEY (or ONICE_API_KEY_FILE).',
  modelVersion: null,
  syncedAt: null,
  capabilities: null,
  href: null,
});

const memoryStorage = (initial: Record<string, string> = {}): Storage => {
  const values = new Map(Object.entries(initial));
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => {
      values.delete(key);
    },
    setItem: (key, value) => {
      values.set(key, String(value));
    },
  };
};

describe('model catalog options', () => {
  it('combines registry metadata with delivered provider status', () => {
    const options = buildModelOptions([moneyPuck, naturalStatTrick, oniceUnconfigured]);

    expect(options.map((option) => option.providerId)).toEqual([
      'moneypuck',
      'naturalstattrick',
      'onice',
      'pucknightly',
    ]);
    expect(options[0]).toMatchObject({
      providerId: 'moneypuck',
      name: 'MoneyPuck',
      status: 'enabled',
      selectable: true,
      accessTier: 'public-download',
      modelVersion: 'model-2026.1',
      syncedAt: '2026-12-22T12:00:00.000Z',
      isDefault: true,
    });
    expect(options[1]).toMatchObject({
      providerId: 'naturalstattrick',
      status: 'configured',
      selectable: true,
      accessTier: 'key-required',
    });
    expect(options[1].capabilities.shotLevel).toBe(false);
    expect(options[2]).toMatchObject({
      providerId: 'onice',
      status: 'unconfigured',
      selectable: false,
      reason: 'Missing ONICE_API_KEY (or ONICE_API_KEY_FILE).',
    });
    expect(options[3]).toMatchObject({
      providerId: 'pucknightly',
      status: 'disabled',
      selectable: false,
      reason: expect.stringMatching(/not enabled/i),
    });
  });

  it('marks malformed available provider metadata as unavailable instead of throwing', () => {
    const options = buildModelOptions([
      meta({
        providerId: 'moneypuck',
        name: 'MoneyPuck',
        capabilities: null,
        href: null,
      }),
    ]);

    expect(options[0]).toMatchObject({
      providerId: 'moneypuck',
      selectable: false,
      status: 'unavailable',
      reason: expect.stringMatching(/validation/i),
    });
  });

  it('prefers delivered registry config status over free-text reasoning', () => {
    const configuredFailure = meta({
      providerId: 'onice',
      name: 'onice.dev',
      status: 'unavailable',
      configStatus: 'configured',
      reason: 'API key quota exceeded.',
      modelVersion: null,
      syncedAt: null,
      capabilities: null,
      href: null,
    });
    const unconfiguredQuietReason = meta({
      providerId: 'naturalstattrick',
      name: 'Natural Stat Trick',
      status: 'unavailable',
      configStatus: 'unconfigured',
      reason: 'NATURALSTATTRICK_KEY is not set.',
      modelVersion: null,
      syncedAt: null,
      capabilities: null,
      href: null,
    });
    const options = buildModelOptions([configuredFailure, unconfiguredQuietReason]);

    expect(options.find((option) => option.providerId === 'onice')?.status).toBe('unavailable');
    expect(options.find((option) => option.providerId === 'naturalstattrick')?.status).toBe(
      'unconfigured',
    );
  });

  it('uses the configured default model for fallback when it is selectable', () => {
    const options = buildModelOptions(
      [moneyPuck, naturalStatTrick, oniceUnconfigured, puckNightly],
      { defaultModelId: 'pucknightly' },
    );

    expect(resolveDefaultModelId(options)).toBe('pucknightly');
    expect(resolveModelSelection(options, { queryModel: 'onice' })).toMatchObject({
      modelId: 'pucknightly',
      fallbackNotice: expect.stringMatching(/Puck Nightly/),
    });
  });

  it('finds selectable models that support a capability and formats access metadata', () => {
    const options = buildModelOptions([moneyPuck, naturalStatTrick, oniceUnconfigured]);

    expect(findCapabilitySwitchOptions(options, 'shotLevel').map((option) => option.providerId)).toEqual([
      'moneypuck',
    ]);
    expect(resolveDefaultModelId(options)).toBe('moneypuck');
    expect(
      resolveDefaultModelId(
        buildModelOptions([naturalStatTrick], { defaultModelId: 'naturalstattrick' }),
      ),
    ).toBe('naturalstattrick');
    expect(formatAccessTier('public-download')).toBe('Public download');
    expect(formatAccessTier('key-required')).toBe('Free key');
    expect(formatModelSyncDate('2026-12-22T12:00:00.000Z')).toBe('Dec 22');
    expect(formatTableContext(null)).toBeNull();
    expect(
      formatTableContext({
        tableType: 'aggregate-tables',
        strengthState: 'all',
        scoreState: 'all',
        venue: 'both',
        settings: { sit: 'all', rate: 'n' },
        tables: {
          team: { tableType: 'Team Season Totals' },
          gameLog: { tableType: 'Team Game Log' },
        },
      }),
    ).toBe(
      'tables: Team Season Totals, Team Game Log · All strengths · All scores · Home & away · settings: sit=all, rate=n',
    );
    expect(formatModelSyncDate(null)).toBe('Not synced');
  });
});

describe('active model selection resolution', () => {
  const options = buildModelOptions([
    moneyPuck,
    naturalStatTrick,
    oniceUnconfigured,
    puckNightly,
  ]);
  const withoutPuckNightly = buildModelOptions([moneyPuck, naturalStatTrick, oniceUnconfigured]);

  it('prefers a valid URL query over storage and falls back to the default when unset', () => {
    expect(
      resolveModelSelection(options, { queryModel: 'pucknightly', storedModel: 'moneypuck' }),
    ).toEqual({
      modelId: 'pucknightly',
      requestedId: 'pucknightly',
      fallbackNotice: null,
    });

    expect(
      resolveModelSelection(options, { queryModel: null, storedModel: 'naturalstattrick' }),
    ).toEqual({
      modelId: 'naturalstattrick',
      requestedId: 'naturalstattrick',
      fallbackNotice: null,
    });

    expect(resolveModelSelection(options, {})).toEqual({
      modelId: 'moneypuck',
      requestedId: null,
      fallbackNotice: null,
    });
  });

  it('falls back to the configured default with a visible notice for invalid, disabled, or unconfigured values', () => {
    const unknown = resolveModelSelection(options, { queryModel: 'missing-model' });
    expect(unknown.modelId).toBe('moneypuck');
    expect(unknown.fallbackNotice).toMatch(/missing-model/);
    expect(unknown.fallbackNotice).toMatch(/MoneyPuck/);

    const disabled = resolveModelSelection(withoutPuckNightly, { queryModel: 'pucknightly' });
    expect(disabled.modelId).toBe('moneypuck');
    expect(disabled.fallbackNotice).toMatch(/Puck Nightly.*disabled/i);
    expect(disabled.fallbackNotice).toMatch(/MoneyPuck/);

    const unconfigured = resolveModelSelection(options, { storedModel: 'onice' });
    expect(unconfigured.modelId).toBe('moneypuck');
    expect(unconfigured.fallbackNotice).toMatch(/onice\.dev is unconfigured/i);
    expect(unconfigured.fallbackNotice).toMatch(/Missing ONICE_API_KEY/);
  });

  it('reports when no enabled model can be selected', () => {
    const unavailableOptions = buildModelOptions([
      meta({
        providerId: 'moneypuck',
        name: 'MoneyPuck',
        status: 'unavailable',
        reason: 'Provider adapter is not implemented yet.',
        modelVersion: null,
        syncedAt: null,
        capabilities: null,
        href: null,
      }),
    ]);

    const resolution = resolveModelSelection(unavailableOptions, { queryModel: 'moneypuck' });
    expect(resolution.modelId).toBeNull();
    expect(resolution.fallbackNotice).toMatch(/no enabled public model is available/i);
  });
});

describe('model persistence helpers', () => {
  it('reads and writes the stored active model safely', () => {
    const storage = memoryStorage({ [ACTIVE_MODEL_STORAGE_KEY]: '  onice ' });
    expect(readStoredActiveModel(storage)).toBe('onice');

    writeStoredActiveModel(storage, 'pucknightly');
    expect(storage.getItem(ACTIVE_MODEL_STORAGE_KEY)).toBe('pucknightly');

    const broken = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      },
    } as unknown as Storage;
    expect(readStoredActiveModel(broken)).toBeNull();
    expect(() => writeStoredActiveModel(broken, 'moneypuck')).not.toThrow();
    expect(readStoredActiveModel(null)).toBeNull();
  });

  it('reads the query model and updates the URL while preserving team and hash', () => {
    expect(readQueryModel('?team=EDM&model=onice#/models')).toBe('onice');
    expect(readQueryModel('?team=EDM')).toBeNull();

    expect(
      modelSelectionUrl(
        { pathname: '/', search: '?team=EDM', hash: '#/shot-lab' },
        'pucknightly',
      ),
    ).toBe(`/?team=EDM&${MODEL_QUERY_PARAM}=pucknightly#/shot-lab`);
    expect(
      modelSelectionUrl(
        { pathname: '/app', search: '?model=onice&team=TOR', hash: '#/players' },
        null,
      ),
    ).toBe('/app?team=TOR#/players');
  });
});
