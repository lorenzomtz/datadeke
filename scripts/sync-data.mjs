#!/usr/bin/env node
import { formatHelp, loadEnvFiles, parseConfig } from './data/config.mjs';
import { writeFixtureSnapshot } from './data/fixtureSnapshot.mjs';
import { syncLeagueData } from './data/pipeline.mjs';
import {
  buildProviderStatusOutput,
  resolveProviderRuntime,
} from './data/providerConfig.mjs';
import { createR2StoreFromEnv, publishSnapshot, rollbackSnapshot } from './data/publish.mjs';

function emitUnavailableProviderWarnings(snapshot) {
  const isGitHubActions = process.env.GITHUB_ACTIONS === 'true';
  for (const meta of snapshot.providers ?? []) {
    if (meta.status === 'available') {
      continue;
    }
    const name = meta.name ?? meta.providerId;
    const reason = meta.reason ?? meta.status;
    if (isGitHubActions) {
      console.log(
        `::warning title=Provider unavailable::${name} (${meta.providerId}) is unavailable: ${reason}`,
      );
    } else {
      console.warn(`Warning: ${name} (${meta.providerId}) is unavailable: ${reason}`);
    }
  }
}

async function main() {
  loadEnvFiles({ cwd: process.cwd(), env: process.env });
  const config = parseConfig(process.argv.slice(2), process.env, process.cwd());
  if (config.help) {
    console.log(formatHelp());
    return;
  }

  if (config.status) {
    console.log(buildProviderStatusOutput(config, process.env));
    return;
  }

  if (config.rollbackSnapshotId) {
    const store = createR2StoreFromEnv(process.env);
    const result = await rollbackSnapshot({
      store,
      snapshotId: config.rollbackSnapshotId,
      logger: console,
    });
    console.log(`Rolled back current pointer to snapshot ${result.snapshotId}.`);
    return;
  }

  let snapshot;
  let delivery;
  if (config.fixtures) {
    ({ snapshot, delivery } = await writeFixtureSnapshot({
      outputDir: config.outputDir,
      season: config.season,
      logger: console,
    }));
    console.log(
      `Wrote fixture Published snapshot ${delivery.snapshotId} to ${delivery.outputDir} ` +
        `(${delivery.filesWritten} files; ${snapshot.counts.teams} teams, ${snapshot.counts.players} players, ` +
        `${snapshot.counts.providerSnapshots}/${snapshot.counts.providersConfigured} provider snapshots available).`,
    );
  } else {
    const { env: providerEnv, configuredProviders } = resolveProviderRuntime(config, process.env);
    ({ snapshot, delivery } = await syncLeagueData({
      ...config,
      env: providerEnv,
      configuredProviderIds: configuredProviders,
      logger: console,
    }));
    emitUnavailableProviderWarnings(snapshot);
    const { counts } = snapshot;
    console.log(
      `Synced ${counts.teams} teams, ${counts.games} games, ${counts.players} players ` +
        `(${counts.skaters} skaters, ${counts.goalies} goalies) to ${delivery.outputDir} ` +
        `as snapshot ${delivery.snapshotId}. ` +
        `Providers: ${counts.providerSnapshots}/${counts.providersConfigured} available.`,
    );
  }

  if (config.publish) {
    const store = createR2StoreFromEnv(process.env);
    const result = await publishSnapshot({
      outputDir: delivery.outputDir,
      store,
      logger: console,
    });
    if (result.published) {
      console.log(
        `Published snapshot ${result.snapshotId} (${result.objectsUploaded} objects` +
          `${result.prunedSnapshots?.length ? `; pruned ${result.prunedSnapshots.join(', ')}` : ''}).`,
      );
    } else {
      console.log(
        `Skipped publish: snapshot content is unchanged from current (${result.snapshotId}).`,
      );
    }
  }
}

main().catch((error) => {
  if (error?.errors?.length) {
    console.error(error.message);
  } else {
    console.error(`Data sync failed: ${error?.message ?? error}`);
  }
  process.exitCode = 1;
});
