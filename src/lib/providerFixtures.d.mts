import type { XgProvider } from './providerRegistry.mjs';

export type ProviderFixtureKind = 'full' | 'partial' | 'aggregate-only' | 'unconfigured';

export declare const PROVIDER_FIXTURE_KINDS: readonly ProviderFixtureKind[];
export declare const PROVIDER_FIXTURES: Readonly<Record<ProviderFixtureKind, XgProvider>>;
export declare function createProviderFixture(kind: ProviderFixtureKind): XgProvider;
