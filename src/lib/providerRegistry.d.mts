export type ProviderId = 'moneypuck' | 'naturalstattrick' | 'onice' | 'pucknightly';
export type AccessTier = 'public-download' | 'key-required';
export type ProviderStatus = 'enabled' | 'configured' | 'disabled' | 'unconfigured';
export type RefreshMode = 'auto' | 'force' | 'offline';

export declare const PROVIDER_IDS: readonly ProviderId[];
export declare const CAPABILITY_KEYS: readonly (keyof ProviderCapabilities)[];
export declare const CAPABILITY_LABELS: Readonly<Record<keyof ProviderCapabilities, string>>;
export declare const ACCESS_TIERS: readonly AccessTier[];
export declare const PROVIDER_STATUSES: readonly ProviderStatus[];
export declare const DEFAULT_MODEL_ID: ProviderId;
export declare const DEFAULT_RATE_LIMIT_PER_MINUTE: number;
export declare const DEFAULT_CONCURRENCY: number;

export interface ProviderCapabilities {
  shotLevel: boolean;
  team: boolean;
  skater: boolean;
  goalie: boolean;
  gameLog: boolean;
  situation: boolean;
  periodSplits: boolean;
}

export interface ProviderAttribution {
  label: string;
  url: string;
  termsUrl: string;
}

export interface ProviderMethodology {
  summary: string;
  url: string;
}

export interface ProviderCoverage {
  teams: string;
  seasons: string;
  summary: string;
}

export interface ProviderCredentialRequirement {
  envVar: string;
  fileEnvVar: string;
  setupUrl: string;
}

export interface ProviderConfig {
  providerId: ProviderId;
  season?: string;
  cacheDir?: string;
  refreshMode?: RefreshMode;
  rateLimitPerMinute?: number;
  concurrency?: number;
  credentialPath?: string | null;
  env?: Readonly<Record<string, string | undefined>>;
  fetchImpl?: typeof fetch;
  logger?: Pick<Console, 'info' | 'warn' | 'error'>;
  now?: () => Date;
}

export interface ProviderSnapshot {
  providerId: ProviderId;
  modelVersion: string;
  syncedAt?: string;
  capabilities: ProviderCapabilities;
  attribution?: ProviderAttribution;
  teams?: unknown[];
  games?: unknown[];
  skaters?: unknown[];
  goalies?: unknown[];
  shots?: unknown[];
}

export interface ProviderUnavailable {
  status: 'unavailable';
  reason: string;
}

export type ProviderSyncResult = ProviderSnapshot | ProviderUnavailable;

export interface XgProvider {
  id: ProviderId;
  displayName: string;
  modelVersion: string;
  accessTier: AccessTier;
  methodology: ProviderMethodology;
  attribution: ProviderAttribution;
  capabilities: ProviderCapabilities;
  coverage: ProviderCoverage;
  syncMethods: readonly string[];
  credentials: ProviderCredentialRequirement | null;
  sync(config: ProviderConfig): Promise<ProviderSyncResult>;
}

export type ProviderDefinitions = Readonly<Record<ProviderId, XgProvider>>;

export declare const XG_PROVIDER_DEFINITIONS: ProviderDefinitions;
export declare const BUILTIN_PROVIDERS: readonly XgProvider[];

export interface ProviderRegistryConfig {
  enabledProviders?: readonly string[];
  configuredProviders?: readonly string[];
  defaultModel?: string;
  credentialSources?: Readonly<Record<string, string | null | undefined>>;
  rateLimitPerMinute?: number;
  concurrency?: number;
}

export interface ProviderStatusEntry {
  id: ProviderId;
  displayName: string;
  status: ProviderStatus;
  enabled: boolean;
  configured: boolean;
  isDefault: boolean;
  accessTier: AccessTier;
  modelVersion: string;
  capabilities: ProviderCapabilities;
  coverage: ProviderCoverage;
  attribution: ProviderAttribution;
  methodology: ProviderMethodology;
  credentialSource: string | null;
  credentials: ProviderCredentialRequirement | null;
  provider: XgProvider;
}

export declare class ProviderRegistryError extends Error {
  readonly errors: string[];
  constructor(errors: string[] | string);
}

export declare class ProviderRegistry {
  readonly providers: readonly XgProvider[];
  readonly enabledProviders: readonly XgProvider[];
  readonly configuredProviders: readonly XgProvider[];
  readonly readyProviders: readonly XgProvider[];
  readonly enabledProviderIds: readonly string[];
  readonly configuredProviderIds: readonly string[];
  readonly defaultProvider: XgProvider;
  readonly defaultModel: ProviderId;
  readonly rateLimitPerMinute: number;
  readonly concurrency: number;
  readonly statuses: readonly ProviderStatusEntry[];
  constructor(providers: readonly XgProvider[], config?: ProviderRegistryConfig);
  getProvider(providerId: string): XgProvider | undefined;
  getStatus(providerId: string): ProviderStatusEntry | undefined;
  isEnabled(providerId: string): boolean;
  isConfigured(providerId: string): boolean;
  getEnabledProviders(): readonly XgProvider[];
  getConfiguredProviders(): readonly XgProvider[];
  getDefaultProvider(): XgProvider;
  formatStatus(): string;
}

export interface CapabilityLabel {
  key: keyof ProviderCapabilities;
  label: string;
}

export declare function getEnabledCapabilities(
  capabilities: ProviderCapabilities | null | undefined,
): CapabilityLabel[];
export declare function validateProviderDefinitions(
  providers: readonly XgProvider[],
): readonly XgProvider[];
export declare function createProviderRegistry(
  providers?: readonly XgProvider[],
  config?: ProviderRegistryConfig,
): ProviderRegistry;
export declare function formatProviderStatus(
  registryOrStatuses: ProviderRegistry | readonly ProviderStatusEntry[],
): string;
