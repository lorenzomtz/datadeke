// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { parseConfig } from './config.mjs';
import {
  buildProviderStatusOutput,
  createProviderRegistryFromConfig,
  resolveProviderRuntime,
} from './providerConfig.mjs';

const tempDirs = [];
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('provider runtime credentials', () => {
  it('recognizes direct environment keys without losing server-side values', () => {
    const config = parseConfig(
      [],
      { DD_PROVIDERS: 'moneypuck,onice', DD_DEFAULT_MODEL: 'onice' },
      '/work',
    );
    const runtime = resolveProviderRuntime(config, {
      ONICE_API_KEY: 'super-secret-value',
    });

    expect(runtime.configuredProviders).toEqual(['moneypuck', 'onice', 'pucknightly']);
    expect(runtime.credentialSources.onice).toBe('env:ONICE_API_KEY');
    expect(runtime.env.ONICE_API_KEY).toBe('super-secret-value');
  });

  it('loads key files from configured credential paths', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'datadeke-keys-'));
    tempDirs.push(dir);
    const keyFile = path.join(dir, 'naturalstattrick.key');
    await writeFile(keyFile, 'file-secret-value\n', 'utf8');
    const config = parseConfig([], { DD_PROVIDERS: 'naturalstattrick' }, dir);
    config.credentialPaths = { naturalstattrick: keyFile };

    const runtime = resolveProviderRuntime(config, {});
    const { registry } = createProviderRegistryFromConfig(config, {});

    expect(runtime.configuredProviders).toContain('naturalstattrick');
    expect(runtime.credentialSources.naturalstattrick).toBe(`file:${keyFile}`);
    expect(runtime.env.NATURALSTATTRICK_KEY).toBe('file-secret-value');
    expect(registry.getStatus('naturalstattrick')).toMatchObject({
      status: 'configured',
      credentialSource: `file:${keyFile}`,
    });
  });

  it('reports credentials loaded through --credentials-file as file-sourced without secrets', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'datadeke-creds-file-'));
    tempDirs.push(dir);
    const credentialsFile = path.join(dir, 'credentials.env');
    await writeFile(credentialsFile, 'ONICE_API_KEY=super-secret-value\n', 'utf8');
    const config = parseConfig(
      ['--credentials-file', credentialsFile, '--providers', 'onice', '--default-model', 'onice'],
      {},
      dir,
    );
    const output = buildProviderStatusOutput(config, {});

    expect(output).toContain('onice.dev (onice): configured · key-required · default');
    expect(output).toContain(`credential: file:${credentialsFile}`);
    expect(output).not.toContain('super-secret-value');
  });

  it('treats missing or empty credential files as unconfigured', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'datadeke-keys-'));
    tempDirs.push(dir);
    const emptyKeyFile = path.join(dir, 'naturalstattrick.key');
    await writeFile(emptyKeyFile, '  \n', 'utf8');
    const config = parseConfig([], { DD_PROVIDERS: 'naturalstattrick' }, dir);
    config.credentialPaths = { naturalstattrick: emptyKeyFile };

    const runtime = resolveProviderRuntime(config, {});

    expect(runtime.configuredProviders).not.toContain('naturalstattrick');
    expect(runtime.env.NATURALSTATTRICK_KEY).toBeUndefined();
    expect(runtime.credentialSources.naturalstattrick).toMatch(/empty/);
  });
});

describe('provider status output', () => {
  it('distinguishes enabled, configured, unconfigured, and disabled without printing secrets', () => {
    const env = {
      DD_PROVIDERS: 'moneypuck,onice,naturalstattrick',
      DD_DEFAULT_MODEL: 'onice',
      ONICE_API_KEY: 'super-secret-value',
    };
    const config = parseConfig([], env, '/work');
    const output = buildProviderStatusOutput(config, env);

    expect(output).toContain('Default model: onice.dev (onice) · configured');
    expect(output).toContain('MoneyPuck (moneypuck): enabled · public-download');
    expect(output).toContain('Natural Stat Trick (naturalstattrick): unconfigured · key-required');
    expect(output).toContain('onice.dev (onice): configured · key-required');
    expect(output).toContain('Puck Nightly (pucknightly): disabled · public-download');
    expect(output).toContain('env:ONICE_API_KEY');
    expect(output).toContain('missing NATURALSTATTRICK_KEY');
    expect(output).not.toContain('super-secret-value');
  });

  it('reports provider status from the CLI without syncing or exposing secrets', () => {
    const output = execFileSync(process.execPath, ['scripts/sync-data.mjs', '--status'], {
      cwd: repoRoot,
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        DD_PROVIDERS: 'moneypuck,onice,naturalstattrick',
        DD_ENABLED_PROVIDERS: 'moneypuck,onice,naturalstattrick',
        DD_DEFAULT_MODEL: 'onice',
        ONICE_API_KEY: 'super-secret-value',
        NATURALSTATTRICK_KEY: '',
      },
      encoding: 'utf8',
    });

    expect(output).toContain('Default model: onice.dev (onice) · configured');
    expect(output).toContain('MoneyPuck (moneypuck): enabled');
    expect(output).toContain('Natural Stat Trick (naturalstattrick): unconfigured');
    expect(output).toContain('onice.dev (onice): configured');
    expect(output).toContain('Puck Nightly (pucknightly): disabled');
    expect(output).not.toContain('super-secret-value');
  });
});
