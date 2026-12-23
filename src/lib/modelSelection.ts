import {
  CAPABILITY_LABELS,
  DEFAULT_MODEL_ID,
  PROVIDER_IDS,
  XG_PROVIDER_DEFINITIONS,
  type AccessTier,
  type ProviderCapabilities,
  type ProviderId,
} from './modelRegistry';
import type { ProviderAttribution, ProviderMeta, ProviderTableContext } from '../types/data';

export const ACTIVE_MODEL_STORAGE_KEY = 'datadeke:active-model';
export const MODEL_QUERY_PARAM = 'model';

export type ModelOptionStatus =
  | 'enabled'
  | 'configured'
  | 'unconfigured'
  | 'disabled'
  | 'unavailable';

export interface ModelOption {
  providerId: ProviderId;
  name: string;
  accessTier: AccessTier;
  modelVersion: string;
  syncedAt: string | null;
  capabilities: ProviderCapabilities;
  attribution: ProviderAttribution;
  status: ModelOptionStatus;
  selectable: boolean;
  reason: string | null;
  isDefault: boolean;
  methodologyUrl: string;
  termsUrl: string;
  setupUrl: string | null;
  tableContext: ProviderTableContext | null;
}

export interface ModelSelectionInput {
  queryModel?: string | null;
  storedModel?: string | null;
}

export interface ModelSelectionResolution {
  modelId: ProviderId | null;
  requestedId: string | null;
  fallbackNotice: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isAttribution(value: unknown): value is ProviderAttribution {
  return (
    isRecord(value) &&
    isNonEmptyString(value.text) &&
    isNonEmptyString(value.url)
  );
}

function isCapabilities(value: unknown): value is ProviderCapabilities {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.shotLevel === 'boolean' &&
    typeof value.team === 'boolean' &&
    typeof value.skater === 'boolean' &&
    typeof value.goalie === 'boolean' &&
    typeof value.gameLog === 'boolean' &&
    typeof value.situation === 'boolean' &&
    typeof value.periodSplits === 'boolean'
  );
}

function isProviderId(value: unknown): value is ProviderId {
  return typeof value === 'string' && (PROVIDER_IDS as readonly string[]).includes(value);
}

function isTableContext(value: unknown): value is ProviderTableContext {
  return isRecord(value) && isNonEmptyString(value.tableType);
}

function isMissingCredentialReason(reason: string): boolean {
  return /(unconfigured|not (?:set|configured|provided|found)|missing|requires?|credential|_[a-z0-9]*key\b)/i.test(
    reason,
  );
}

function optionFor(
  providerId: ProviderId,
  meta: ProviderMeta | undefined,
  defaultModelId: string,
): ModelOption {
  const definition = XG_PROVIDER_DEFINITIONS[providerId];
  const base = {
    providerId,
    name: definition.displayName,
    accessTier: definition.accessTier,
    modelVersion: definition.modelVersion,
    syncedAt: null as string | null,
    capabilities: { ...definition.capabilities },
    attribution: {
      text: definition.attribution.label,
      url: definition.attribution.url,
    },
    isDefault: providerId === defaultModelId,
    methodologyUrl: definition.methodology.url,
    termsUrl: definition.attribution.termsUrl,
    setupUrl: definition.credentials?.setupUrl ?? null,
    tableContext: null as ProviderTableContext | null,
  };

  if (!meta) {
    return {
      ...base,
      status: 'disabled',
      selectable: false,
      reason: `${definition.displayName} is not enabled in this sync configuration.`,
    };
  }

  if (!isRecord(meta) || meta.providerId !== providerId) {
    return {
      ...base,
      status: 'unavailable',
      selectable: false,
      reason: 'Provider metadata failed validation.',
    };
  }

  const metaAttribution = isAttribution(meta.attribution)
    ? { text: meta.attribution.text, url: meta.attribution.url }
    : base.attribution;

  if (meta.status === 'unavailable') {
    const reason = isNonEmptyString(meta.reason)
      ? meta.reason.trim()
      : 'Provider is unavailable for this sync.';
    let status: ModelOptionStatus = 'unavailable';
    if (definition.accessTier === 'key-required') {
      if (meta.configStatus === 'unconfigured') {
        status = 'unconfigured';
      } else if (meta.configStatus === 'disabled') {
        status = 'disabled';
      } else if (meta.configStatus === undefined && isMissingCredentialReason(reason)) {
        status = 'unconfigured';
      }
    } else if (meta.configStatus === 'disabled') {
      status = 'disabled';
    }
    return {
      ...base,
      attribution: metaAttribution,
      tableContext: isTableContext(meta.tableContext) ? meta.tableContext : null,
      status,
      selectable: false,
      reason,
    };
  }

  if (meta.status !== 'available') {
    return {
      ...base,
      attribution: metaAttribution,
      tableContext: isTableContext(meta.tableContext) ? meta.tableContext : null,
      status: 'unavailable',
      selectable: false,
      reason: 'Provider status failed validation.',
    };
  }

  const validSnapshotMeta =
    isNonEmptyString(meta.modelVersion) &&
    isNonEmptyString(meta.syncedAt) &&
    isNonEmptyString(meta.href) &&
    isCapabilities(meta.capabilities) &&
    isAttribution(meta.attribution);

  if (!validSnapshotMeta) {
    return {
      ...base,
      attribution: metaAttribution,
      status: 'unavailable',
      selectable: false,
      reason: 'Provider metadata failed validation.',
    };
  }

  return {
    ...base,
    modelVersion: meta.modelVersion!,
    syncedAt: meta.syncedAt,
    capabilities: { ...meta.capabilities! },
    attribution: metaAttribution,
    tableContext: isTableContext(meta.tableContext) ? meta.tableContext : null,
    status: definition.accessTier === 'key-required' ? 'configured' : 'enabled',
    selectable: true,
    reason: null,
  };
}

/** Build the ordered Public model catalog from registry metadata plus delivered provider metadata. */
export function buildModelOptions(
  providers: readonly ProviderMeta[] | null | undefined,
  { defaultModelId = DEFAULT_MODEL_ID }: { defaultModelId?: string } = {},
): ModelOption[] {
  const providerList = Array.isArray(providers) ? providers : [];
  const metaById = new Map<string, ProviderMeta>();
  for (const provider of providerList) {
    const record = provider as unknown as Record<string, unknown> | null;
    if (!isRecord(record) || !isProviderId(record.providerId)) {
      continue;
    }
    if (!metaById.has(record.providerId)) {
      metaById.set(record.providerId, provider);
    }
  }

  return PROVIDER_IDS.map((providerId) =>
    optionFor(providerId, metaById.get(providerId), defaultModelId),
  );
}

export function resolveDefaultModelId(options: readonly ModelOption[]): ProviderId | null {
  const configuredDefault = options.find(
    (option) => option.isDefault && option.selectable,
  );
  if (configuredDefault) {
    return configuredDefault.providerId;
  }
  const builtInDefault = options.find(
    (option) => option.providerId === DEFAULT_MODEL_ID && option.selectable,
  );
  return builtInDefault?.providerId ?? options.find((option) => option.selectable)?.providerId ?? null;
}

export function formatAccessTier(accessTier: AccessTier): string {
  return accessTier === 'key-required' ? 'Free key' : 'Public download';
}

export function formatModelSyncDate(value: string | null | undefined): string {
  if (!value) {
    return 'Not synced';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'Unknown date';
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function describeOptionStatus(option: ModelOption): string {
  if (option.status === 'disabled') {
    return 'disabled';
  }
  if (option.status === 'unconfigured') {
    return 'unconfigured';
  }
  return 'unavailable';
}

export function resolveModelSelection(
  options: readonly ModelOption[],
  { queryModel, storedModel }: ModelSelectionInput,
): ModelSelectionResolution {
  const effectiveDefault = resolveDefaultModelId(options);
  const defaultName = effectiveDefault
    ? (options.find((option) => option.providerId === effectiveDefault)?.name ?? effectiveDefault)
    : null;

  const queryId = isNonEmptyString(queryModel) ? queryModel.trim() : null;
  const storedId = isNonEmptyString(storedModel) ? storedModel.trim() : null;
  const requestedId = queryId ?? storedId;

  if (requestedId === null) {
    return { modelId: effectiveDefault, requestedId: null, fallbackNotice: null };
  }

  const matchingOption = options.find(
    (option) => option.providerId.toLowerCase() === requestedId.toLowerCase(),
  );
  if (matchingOption?.selectable) {
    return {
      modelId: matchingOption.providerId,
      requestedId,
      fallbackNotice: null,
    };
  }

  let detail: string;
  if (matchingOption) {
    const reason = matchingOption.reason
      ? ` (${matchingOption.reason.replace(/[.!]+\s*$/, '')})`
      : '';
    detail = `${matchingOption.name} is ${describeOptionStatus(matchingOption)}${reason}.`;
  } else {
    detail = `Unknown model “${requestedId}”.`;
  }

  const fallback = effectiveDefault
    ? `${defaultName} is now the active model.`
    : 'No enabled public model is available.';

  return {
    modelId: effectiveDefault,
    requestedId,
    fallbackNotice: `${detail} ${fallback}`,
  };
}

export function readStoredActiveModel(storage: Storage | null | undefined): string | null {
  if (!storage) {
    return null;
  }
  try {
    const value = storage.getItem(ACTIVE_MODEL_STORAGE_KEY)?.trim();
    return value || null;
  } catch {
    return null;
  }
}

export function writeStoredActiveModel(
  storage: Storage | null | undefined,
  modelId: string | null,
): void {
  if (!storage) {
    return;
  }
  try {
    if (modelId) {
      storage.setItem(ACTIVE_MODEL_STORAGE_KEY, modelId);
    } else {
      storage.removeItem(ACTIVE_MODEL_STORAGE_KEY);
    }
  } catch {
    // Storage can be blocked or full; URL persistence still applies.
  }
}

export function readQueryModel(search: string): string | null {
  const queryOnly = search.split('#', 1)[0];
  const value = new URLSearchParams(queryOnly).get(MODEL_QUERY_PARAM)?.trim();
  return value || null;
}

export function modelSelectionUrl(
  location: Pick<Location, 'pathname' | 'search' | 'hash'>,
  modelId: string | null,
): string {
  const params = new URLSearchParams(location.search);
  if (modelId) {
    params.set(MODEL_QUERY_PARAM, modelId);
  } else {
    params.delete(MODEL_QUERY_PARAM);
  }
  const search = params.toString();
  return `${location.pathname}${search ? `?${search}` : ''}${location.hash}`;
}

export function findCapabilitySwitchOptions(
  options: readonly ModelOption[],
  capability: keyof ProviderCapabilities,
): ModelOption[] {
  return options.filter((option) => option.selectable && option.capabilities[capability] === true);
}

export function modelSupportsCapability(
  model: Pick<ModelOption, 'capabilities'> | null | undefined,
  capability: keyof ProviderCapabilities,
): boolean {
  return model?.capabilities[capability] === true;
}

export function capabilityLabel(capability: keyof ProviderCapabilities): string {
  return CAPABILITY_LABELS[capability];
}

function formatContextState(value: string, subject: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  if (trimmed.toLowerCase() === 'all') {
    return `All ${subject}`;
  }
  if (trimmed.toLowerCase() === 'both') {
    return 'Home & away';
  }
  return trimmed.replace(/[-_]+/g, ' ');
}

/**
 * Build a human-readable summary of the selected provider table/view context.
 * Natural Stat Trick views retain table type, strength/score/venue state, and
 * URL/table settings so users can tell which table the numbers came from.
 */
export function formatTableContext(
  context: ProviderTableContext | null | undefined,
): string | null {
  if (!context || !isNonEmptyString(context.tableType)) {
    return null;
  }
  const parts: string[] = [];
  const tableLabels = isRecord(context.tables)
    ? Object.values(context.tables)
        .filter(isTableContext)
        .map((table) => table.tableType)
        .filter(isNonEmptyString)
    : [];
  if (tableLabels.length > 0) {
    parts.push(`tables: ${tableLabels.join(', ')}`);
  } else {
    parts.push(context.tableType.replace(/[-_]+/g, ' '));
  }
  if (isNonEmptyString(context.strengthState)) {
    parts.push(formatContextState(context.strengthState, 'strengths'));
  }
  if (isNonEmptyString(context.scoreState)) {
    parts.push(formatContextState(context.scoreState, 'scores'));
  }
  if (isNonEmptyString(context.venue)) {
    parts.push(formatContextState(context.venue, 'venues'));
  }
  if (isRecord(context.settings)) {
    const settings = Object.entries(context.settings)
      .filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value))
      .map(([key, value]) => `${key}=${String(value)}`);
    if (settings.length > 0) {
      parts.push(`settings: ${settings.join(', ')}`);
    }
  }
  return parts.join(' · ');
}
