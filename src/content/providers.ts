import {
  PROVIDER_IDS,
  XG_PROVIDER_DEFINITIONS,
  type AccessTier,
  type ProviderAttribution,
  type ProviderCapabilities,
  type ProviderCoverage,
  type ProviderId,
  type ProviderMethodology,
} from '../lib/modelRegistry';

export type { ProviderId } from '../lib/modelRegistry';

export interface PublicModelProvider {
  id: ProviderId;
  name: string;
  url: string;
  summary: string;
  modelVersion: string;
  accessTier: AccessTier;
  capabilities: ProviderCapabilities;
  attribution: ProviderAttribution;
  methodology: ProviderMethodology;
  coverage: ProviderCoverage;
  syncMethods: readonly string[];
}

/**
 * Free, non-paid public xG models DataDeke is designed to support. Provider
 * names and marks belong to their respective owners and are listed separately
 * from DataDeke branding.
 */
export const PUBLIC_MODEL_PROVIDERS: readonly PublicModelProvider[] = PROVIDER_IDS.map(
  (id) => {
    const definition = XG_PROVIDER_DEFINITIONS[id];
    return {
      id,
      name: definition.displayName,
      url: definition.attribution.url,
      summary: definition.methodology.summary,
      modelVersion: definition.modelVersion,
      accessTier: definition.accessTier,
      capabilities: definition.capabilities,
      attribution: definition.attribution,
      methodology: definition.methodology,
      coverage: definition.coverage,
      syncMethods: definition.syncMethods,
    };
  },
);
