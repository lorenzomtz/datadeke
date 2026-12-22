import { XG_PROVIDER_DEFINITIONS } from './providerRegistry.mjs';

export const PROVIDER_FIXTURE_KINDS = Object.freeze([
  'full',
  'partial',
  'aggregate-only',
  'unconfigured',
]);

function cloneBuiltin(providerId) {
  const provider = XG_PROVIDER_DEFINITIONS[providerId];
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

function snapshotFor(provider) {
  const capabilities = { ...provider.capabilities };
  return {
    providerId: provider.id,
    modelVersion: provider.modelVersion,
    syncedAt: '2026-12-22T12:00:00.000Z',
    capabilities,
    attribution: { ...provider.attribution },
    teams: capabilities.team
      ? [{ teamAbbrev: 'ANA', xgFor: 10, xgAgainst: 8 }]
      : [],
    games: capabilities.gameLog
      ? [
          {
            gameId: 2026020001,
            homeTeamAbbrev: 'ANA',
            awayTeamAbbrev: 'BOS',
            xgHome: 2.5,
            xgAway: 1.9,
          },
        ]
      : [],
    skaters: capabilities.skater
      ? [{ playerId: 8000001, teamAbbrev: 'ANA', xg: 3.2 }]
      : [],
    goalies: capabilities.goalie
      ? [{ playerId: 8000004, teamAbbrev: 'ANA', goalsSavedAboveExpected: 1.4 }]
      : [],
    shots: capabilities.shotLevel
      ? [
          {
            gameId: 2026020001,
            teamAbbrev: 'ANA',
            playerId: 8000001,
            xg: 0.14,
          },
        ]
      : [],
  };
}

function createFullFixture() {
  const provider = cloneBuiltin('moneypuck');
  provider.sync = async () => snapshotFor(provider);
  return provider;
}

function createPartialFixture() {
  const provider = cloneBuiltin('pucknightly');
  provider.capabilities = {
    shotLevel: true,
    team: true,
    skater: false,
    goalie: false,
    gameLog: false,
    situation: false,
    periodSplits: false,
  };
  provider.coverage = {
    ...provider.coverage,
    summary: 'Partial shot-level and team coverage without skater, goalie, or game-log records.',
  };
  provider.sync = async () => snapshotFor(provider);
  return provider;
}

function createAggregateOnlyFixture() {
  const provider = cloneBuiltin('naturalstattrick');
  provider.capabilities = {
    shotLevel: false,
    team: true,
    skater: true,
    goalie: true,
    gameLog: true,
    situation: true,
    periodSplits: false,
  };
  provider.sync = async () => snapshotFor(provider);
  return provider;
}

function createUnconfiguredFixture() {
  const provider = cloneBuiltin('onice');
  provider.sync = async () => ({
    status: 'unavailable',
    reason: `Missing ${provider.credentials?.envVar ?? 'provider credential'} (or ${provider.credentials?.fileEnvVar ?? 'credential file'}).`,
  });
  return provider;
}

const BUILDERS = {
  full: createFullFixture,
  partial: createPartialFixture,
  'aggregate-only': createAggregateOnlyFixture,
  unconfigured: createUnconfiguredFixture,
};

export function createProviderFixture(kind) {
  const builder = BUILDERS[kind];
  if (!builder) {
    throw new Error(
      `Unknown provider fixture "${kind}". Expected one of: ${PROVIDER_FIXTURE_KINDS.join(', ')}.`,
    );
  }
  return builder();
}

export const PROVIDER_FIXTURES = Object.freeze(
  Object.fromEntries(
    PROVIDER_FIXTURE_KINDS.map((kind) => [kind, createProviderFixture(kind)]),
  ),
);
