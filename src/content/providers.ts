export type ProviderId = 'moneypuck' | 'naturalstattrick' | 'onice' | 'pucknightly';

export interface PublicModelProvider {
  id: ProviderId;
  name: string;
  url: string;
  summary: string;
}

/**
 * Free, non-paid public xG models DataDeke is designed to support. Provider
 * names and marks belong to their respective owners and are listed separately
 * from DataDeke branding.
 */
export const PUBLIC_MODEL_PROVIDERS: readonly PublicModelProvider[] = [
  {
    id: 'moneypuck',
    name: 'MoneyPuck',
    url: 'https://moneypuck.com/',
    summary: 'Gradient-boosted expected goals with publicly available shot-level data.',
  },
  {
    id: 'naturalstattrick',
    name: 'Natural Stat Trick',
    url: 'https://www.naturalstattrick.com/',
    summary: 'Widely cited public xG and advanced-stat tables via approved free key-based access.',
  },
  {
    id: 'onice',
    name: 'onice.dev',
    url: 'https://onice.dev/',
    summary: 'Independent xG and advanced-stat tables via a free API key plan; aggregate-only.',
  },
  {
    id: 'pucknightly',
    name: 'Puck Nightly',
    url: 'https://pucknightly.com/',
    summary: 'Open-data logistic xG model with shot-level coordinates and game logs under CC BY 4.0.',
  },
];
