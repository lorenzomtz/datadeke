import { createCache } from './cache.mjs';
import { writeLeagueSnapshot } from './delivery.mjs';
import { createNhlClient } from './nhl-client.mjs';
import { loadProviderSnapshots } from './providers.mjs';
import { normalizeLeagueData } from './transform.mjs';
import { validateLeagueSnapshot } from './validate.mjs';
import {
  DEFAULT_CONCURRENCY,
  DEFAULT_MODEL_ID,
  DEFAULT_RATE_LIMIT_PER_MINUTE,
} from '../../src/lib/providerRegistry.mjs';

export async function syncLeagueData({
  season,
  providers,
  defaultModel = DEFAULT_MODEL_ID,
  refreshMode = 'auto',
  cacheDir,
  outputDir,
  credentialPaths = {},
  configuredProviderIds,
  fetchImpl = fetch,
  providerAdapters = {},
  env = process.env,
  logger = console,
  now = () => new Date(),
  concurrency = DEFAULT_CONCURRENCY,
  rateLimitPerMinute = DEFAULT_RATE_LIMIT_PER_MINUTE,
  retryAttempts = 3,
  retryDelayMs = 250,
  discoverAdapters = true,
}) {
  const cache = createCache({
    dir: cacheDir,
    refreshMode,
    fetchImpl,
    logger,
    retryAttempts,
    retryDelayMs,
    now,
  });
  const nhl = createNhlClient({ season, cache, concurrency });

  logger.info?.(`Syncing NHL league data for season ${season} (${refreshMode})...`);
  const taskResults = await Promise.allSettled([
    nhl.fetchLeagueData(),
    loadProviderSnapshots({
      providerIds: providers,
      season,
      cacheDir,
      refreshMode,
      credentialPaths,
      configuredProviderIds,
      concurrency,
      rateLimitPerMinute,
      logger,
      providerAdapters,
      env,
      now,
      fetchImpl,
      discoverAdapters,
    }),
  ]);
  const failedTask = taskResults.find((result) => result.status === 'rejected');
  if (failedTask) {
    // Let sibling requests settle before surfacing the first error so callers
    // never observe cache writes completing after a sync failure.
    throw failedTask.reason;
  }
  const leagueRaw = taskResults[0].value;
  const providerResult = taskResults[1].value;

  const snapshot = normalizeLeagueData({
    season,
    defaultModel,
    standingsPayload: leagueRaw.standings,
    teamPayloads: leagueRaw.teams,
    providerMetas: providerResult.metas,
    providerSnapshots: providerResult.snapshots,
    now,
  });
  validateLeagueSnapshot(snapshot);
  const delivery = await writeLeagueSnapshot(snapshot, { outputDir });
  logger.info?.(
    `Wrote ${delivery.filesWritten} files to ${outputDir}: ${snapshot.counts.teams} teams, ${snapshot.counts.games} games, ${snapshot.counts.players} players.`,
  );
  return { snapshot, delivery };
}
