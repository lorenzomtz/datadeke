#!/usr/bin/env node
import { formatHelp, loadEnvFiles, parseConfig } from './data/config.mjs';
import { syncLeagueData } from './data/pipeline.mjs';
import {
  buildProviderStatusOutput,
  resolveProviderRuntime,
} from './data/providerConfig.mjs';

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

  const { env: providerEnv, configuredProviders } = resolveProviderRuntime(config, process.env);
  const { snapshot, delivery } = await syncLeagueData({
    ...config,
    env: providerEnv,
    configuredProviderIds: configuredProviders,
    logger: console,
  });
  const { counts } = snapshot;
  console.log(
    `Synced ${counts.teams} teams, ${counts.games} games, ${counts.players} players ` +
      `(${counts.skaters} skaters, ${counts.goalies} goalies) to ${delivery.outputDir}. ` +
      `Providers: ${counts.providerSnapshots}/${counts.providersConfigured} available.`,
  );
}

main().catch((error) => {
  if (error?.errors?.length) {
    console.error(error.message);
  } else {
    console.error(`Data sync failed: ${error?.message ?? error}`);
  }
  process.exitCode = 1;
});
