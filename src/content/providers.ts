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

export interface ProviderValidationReference {
  label: string;
  url: string;
  note: string;
}

export interface ProviderCredentialReference {
  envVar: string;
  fileEnvVar: string;
}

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
  termsUrl: string;
  setupUrl: string | null;
  credentials: ProviderCredentialReference | null;
  setupSteps: readonly string[];
  accessNotes: readonly string[];
  validation: ProviderValidationReference;
}

interface ProviderGuide {
  setupSteps: readonly string[];
  accessNotes: readonly string[];
  validation: ProviderValidationReference;
}

const PROVIDER_GUIDES: Record<ProviderId, ProviderGuide> = {
  moneypuck: {
    setupSteps: [
      'No API key is required. MoneyPuck is a public-download provider and is enabled by default.',
      'Include moneypuck in --providers if you customize the enabled list; an empty list enables none.',
      'Run pnpm data --status to confirm the provider is enabled, then run pnpm data to sync.',
      'Choose MoneyPuck as the active model in the selector above or in the Model Hub list.',
    ],
    accessNotes: [
      'Listed public downloads only: current-season team, skater, goalie, game, and shot files linked from moneypuck.com/data.htm. Do not scrape unlisted pages or files.',
      'Free for non-commercial and ad-hoc journalistic use with clear credit. Paid, subscription, or scraping-gated paths are out of scope.',
      'Full shot-level, team, skater, goalie, game-log, situation, and period-split coverage; public play-by-play still cannot see passes, screens, rush type, or goalie positioning.',
    ],
    validation: {
      label: 'MoneyPuck — About & How It Works',
      url: 'https://moneypuck.com/about.htm',
      note: 'MoneyPuck publishes its model description and validation discussion. Any performance figures are provider-reported; DataDeke cites them and never recalculates them.',
    },
  },
  naturalstattrick: {
    setupSteps: [
      'Request an approved free account access key from Natural Stat Trick. Test links issued on approval do not consume tokens.',
      'Set NATURALSTATTRICK_KEY in .env.local, or point NATURALSTATTRICK_KEY_FILE or --credentials-dir at a local key file (naturalstattrick.key). Never commit keys.',
      'Run pnpm data --status to confirm the provider is configured, then run pnpm data to sync the approved aggregate tables.',
      'Choose Natural Stat Trick as the active model for aggregate-only views; shot-level views stay unavailable.',
    ],
    accessNotes: [
      'Approved free key required. Access only data.naturalstattrick.com — never crawl www.naturalstattrick.com or human-facing subdomains.',
      'Published limits: 80 loads per 5 minutes and 180 loads per hour, using 800 burst and 150 standard tokens that regenerate every 5 minutes (10 of each token per page load).',
      'Aggregate team, skater, goalie, game-log, and situation tables only. There is no documented public shot-level xG feed and no period-split capability.',
    ],
    validation: {
      label: 'Natural Stat Trick — Glossary',
      url: 'https://www.naturalstattrick.com/glossary.php?lines=',
      note: 'Natural Stat Trick publishes metric definitions and methodology notes in its glossary. Provider-reported figures are cited, not recalculated by DataDeke.',
    },
  },
  onice: {
    setupSteps: [
      'Create a free API key on the onice.dev free plan. Paid-plan-only endpoints are out of scope.',
      'Set ONICE_API_KEY in .env.local, or point ONICE_API_KEY_FILE or --credentials-dir at a local key file (onice.key). Never commit keys.',
      'Run pnpm data --status to confirm the provider is configured, then run pnpm data to sync the newest two seasons.',
      'Keep the Data: onice.dev credit and link visible near any onice.dev values. Free-plan use is non-commercial.',
    ],
    accessNotes: [
      'Free API plan only: newest two seasons, 3,000 credits per month, 100 credits per day, and 30 calls per minute. Games become available at 12:00 UTC the next day.',
      'Aggregate-only tables through the free plan; no shots, shifts, EDGE tracking, or other paid-plan endpoints. Free non-commercial CSV downloads are an optional offline fallback only — do not mirror or redistribute files.',
      'Non-commercial use under onice.dev terms. Values are onice.dev calculations from public NHL data, not official NHL statistics.',
    ],
    validation: {
      label: 'onice.dev — API documentation',
      url: 'https://onice.dev/docs/api/',
      note: 'onice.dev documents its API definitions and states that values are calculations from public NHL data, not official NHL statistics. Provider-reported figures are cited, not recalculated by DataDeke.',
    },
  },
  pucknightly: {
    setupSteps: [
      'No API key is required. Puck Nightly publishes current-season open datasets.',
      'Include pucknightly in --providers if you customize the enabled list, then run pnpm data --status to confirm it is enabled.',
      'Run pnpm data to sync the documented open JSON tables; weekly CSV exports are an optional bulk path. Never scrape the website.',
      'Choose Puck Nightly as the active model and retain the Source: Puck Nightly (pucknightly.com) link, model version, and sync date.',
    ],
    accessNotes: [
      'Current-season open tables under CC BY 4.0 only; published hourly open JSON at pucknightly.com/api/open?part=<table> or weekly CSV exports. No website scraping, site mirroring, or reuse of copyrighted visuals.',
      'Full shot-level xG for unblocked shots plus team, skater, goalie, game-log, situation, and period-split tables. Shootouts and blocked attempts are omitted without inventing xG.',
      'Show Source: Puck Nightly (pucknightly.com) with a link, model version, and data-as-of/sync date wherever values appear.',
    ],
    validation: {
      label: 'Puck Nightly — Methodology',
      url: 'https://pucknightly.com/methodology/',
      note: 'Puck Nightly publishes its logistic-regression methodology and open-data notes. Provider-reported figures are cited, not recalculated by DataDeke.',
    },
  },
};

/**
 * Free, non-paid public xG models DataDeke is designed to support. Provider
 * names and marks belong to their respective owners and are listed separately
 * from DataDeke branding.
 */
export const PUBLIC_MODEL_PROVIDERS: readonly PublicModelProvider[] = PROVIDER_IDS.map(
  (id) => {
    const definition = XG_PROVIDER_DEFINITIONS[id];
    const guide = PROVIDER_GUIDES[id];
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
      termsUrl: definition.attribution.termsUrl,
      setupUrl: definition.credentials?.setupUrl ?? null,
      credentials: definition.credentials
        ? {
            envVar: definition.credentials.envVar,
            fileEnvVar: definition.credentials.fileEnvVar,
          }
        : null,
      setupSteps: guide.setupSteps,
      accessNotes: guide.accessNotes,
      validation: guide.validation,
    };
  },
);

export function getPublicModelProvider(
  providerId: ProviderId,
): PublicModelProvider {
  const provider = PUBLIC_MODEL_PROVIDERS.find((entry) => entry.id === providerId);
  if (!provider) {
    throw new Error(`Unknown public model provider "${providerId}".`);
  }
  return provider;
}
