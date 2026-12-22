import { readFileSync } from 'node:fs';
import {
  PROVIDER_IDS,
  XG_PROVIDER_DEFINITIONS,
  createProviderRegistry,
  formatProviderStatus,
} from '../../src/lib/providerRegistry.mjs';
import { readEnvFile } from './config.mjs';

/**
 * Resolve key-required provider credentials for server-side sync. The returned
 * `env` can contain secrets and must only be passed to adapters, never to
 * status output, logs, or client payloads. `credentialSources` contains only
 * labels that are safe to display.
 */
export function resolveProviderRuntime(config, env = process.env) {
  const effectiveEnv = { ...env };
  const credentialsFileValues = config.credentialsFile
    ? readEnvFile(config.credentialsFile)
    : {};
  const configuredProviders = [];
  const credentialSources = {};

  for (const providerId of PROVIDER_IDS) {
    const definition = XG_PROVIDER_DEFINITIONS[providerId];
    if (definition.accessTier !== 'key-required') {
      configuredProviders.push(providerId);
      continue;
    }
    const requirement = definition.credentials;
    const directValue = effectiveEnv[requirement.envVar];
    if (typeof directValue === 'string' && directValue.trim()) {
      configuredProviders.push(providerId);
      credentialSources[providerId] = `env:${requirement.envVar}`;
      continue;
    }

    const credentialsFileValue = credentialsFileValues[requirement.envVar];
    if (typeof credentialsFileValue === 'string' && credentialsFileValue.trim()) {
      effectiveEnv[requirement.envVar] = credentialsFileValue.trim();
      configuredProviders.push(providerId);
      credentialSources[providerId] = `file:${config.credentialsFile}`;
      continue;
    }

    const credentialPath = config.credentialPaths?.[providerId];
    if (!credentialPath) {
      continue;
    }
    try {
      const fileValue = readFileSync(credentialPath, 'utf8').trim();
      if (fileValue) {
        effectiveEnv[requirement.envVar] = fileValue;
        configuredProviders.push(providerId);
        credentialSources[providerId] = `file:${credentialPath}`;
      } else {
        credentialSources[providerId] = `file:${credentialPath} (empty)`;
      }
    } catch {
      credentialSources[providerId] = `file:${credentialPath} (unreadable)`;
    }
  }

  return { env: effectiveEnv, configuredProviders, credentialSources };
}

export function createProviderRegistryFromConfig(config, env = process.env) {
  const runtime = resolveProviderRuntime(config, env);
  const registry = createProviderRegistry(Object.values(XG_PROVIDER_DEFINITIONS), {
    enabledProviders: config.providers,
    configuredProviders: runtime.configuredProviders,
    defaultModel: config.defaultModel,
    credentialSources: runtime.credentialSources,
    rateLimitPerMinute: config.rateLimitPerMinute,
    concurrency: config.concurrency,
  });
  return { registry, env: runtime.env };
}

export function buildProviderStatusOutput(config, env = process.env) {
  const { registry } = createProviderRegistryFromConfig(config, env);
  return formatProviderStatus(registry);
}
