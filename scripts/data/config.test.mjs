// @vitest-environment node
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PROVIDER_IDS,
  PROVIDER_IDS,
  defaultSeason,
  formatHelp,
  loadEnvFiles,
  parseConfig,
} from './config.mjs';

const tempDirs = [];
afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('defaultSeason', () => {
  it('uses the starting year from July onward and the previous year before July', () => {
    expect(defaultSeason(new Date('2026-12-22T12:00:00Z'))).toBe('20262027');
    expect(defaultSeason(new Date('2026-06-30T12:00:00Z'))).toBe('20252026');
  });
});

describe('loadEnvFiles', () => {
  it('loads ignored .env files without overriding existing environment values', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'datadeke-env-'));
    tempDirs.push(dir);
    await writeFile(
      path.join(dir, '.env'),
      [
        '# comment',
        'DD_SEASON=20252026',
        'DD_REFRESH=force',
        'QUOTED="value with spaces"',
        'export DD_OUTPUT_DIR=from-env',
      ].join('\n'),
    );
    await writeFile(
      path.join(dir, '.env.local'),
      ['DD_REFRESH=offline', 'ONICE_API_KEY=local-secret'].join('\n'),
    );
    const env = { DD_SEASON: '20242025' };

    loadEnvFiles({ cwd: dir, env });

    expect(env).toEqual({
      DD_SEASON: '20242025',
      DD_REFRESH: 'offline',
      QUOTED: 'value with spaces',
      DD_OUTPUT_DIR: 'from-env',
      ONICE_API_KEY: 'local-secret',
    });
  });
});

describe('parseConfig', () => {
  it('builds defaults from env and date', () => {
    const config = parseConfig([], {}, '/tmp/datadeke', new Date('2026-12-22T12:00:00Z'));

    expect(config).toMatchObject({
      season: '20262027',
      providers: [...DEFAULT_PROVIDER_IDS],
      defaultModel: 'moneypuck',
      refreshMode: 'auto',
      cacheDir: path.resolve('/tmp/datadeke', '.cache/nhl'),
      outputDir: path.resolve('/tmp/datadeke', 'public/data'),
      concurrency: 6,
      rateLimitPerMinute: 60,
      credentialsFile: null,
      credentialsDir: null,
      credentialPaths: {},
      status: false,
    });
    expect(config.providers).toHaveLength(PROVIDER_IDS.length);
    expect(DEFAULT_PROVIDER_IDS).toEqual(PROVIDER_IDS);
  });

  it('gives CLI flags precedence over env values', () => {
    const config = parseConfig(
      [
        '--season=20252026',
        '--enabled-providers',
        'moneypuck,onice',
        '--default-model=onice',
        '--refresh=offline',
        '--cache-dir',
        'tmp/cache',
        '--output-dir=tmp/data',
        '--concurrency',
        '4',
        '--rate-limit=120',
        '--credentials-file',
        'secrets/providers.env',
        '--credentials-dir=secrets/keys',
      ],
      {
        DD_SEASON: '20242025',
        DD_ENABLED_PROVIDERS: 'pucknightly',
        DD_PROVIDERS: 'naturalstattrick',
        DD_DEFAULT_MODEL: 'naturalstattrick',
        DD_REFRESH: 'force',
        DD_CONCURRENCY: '9',
        DD_RATE_LIMIT: '30',
        DD_CREDENTIALS_FILE: 'ignored.env',
        DD_CREDENTIALS_DIR: 'ignored-keys',
      },
      '/work',
    );

    expect(config).toEqual({
      season: '20252026',
      providers: ['moneypuck', 'onice'],
      defaultModel: 'onice',
      refreshMode: 'offline',
      cacheDir: path.resolve('/work', 'tmp/cache'),
      outputDir: path.resolve('/work', 'tmp/data'),
      concurrency: 4,
      rateLimitPerMinute: 120,
      credentialsFile: path.resolve('/work', 'secrets/providers.env'),
      credentialsDir: path.resolve('/work', 'secrets/keys'),
      credentialPaths: {
        naturalstattrick: path.resolve('/work', 'secrets/keys/naturalstattrick.key'),
        onice: path.resolve('/work', 'secrets/keys/onice.key'),
      },
      status: false,
      publish: false,
      fixtures: false,
      rollbackSnapshotId: null,
      help: false,
    });
  });

  it('reads provider settings from environment variables and credential paths', () => {
    const config = parseConfig(
      [],
      {
        DD_ENABLED_PROVIDERS: 'onice,naturalstattrick',
        DD_DEFAULT_MODEL: 'onice',
        DD_CONCURRENCY: '3',
        DD_RATE_LIMIT: '90',
        DD_CREDENTIALS_DIR: 'secrets/keys',
        ONICE_API_KEY_FILE: 'custom/onice.key',
      },
      '/work',
    );

    expect(config).toMatchObject({
      providers: ['onice', 'naturalstattrick'],
      defaultModel: 'onice',
      concurrency: 3,
      rateLimitPerMinute: 90,
      credentialsDir: path.resolve('/work', 'secrets/keys'),
      credentialPaths: {
        naturalstattrick: path.resolve('/work', 'secrets/keys/naturalstattrick.key'),
        onice: path.resolve('/work', 'custom/onice.key'),
      },
    });
  });

  it('supports the legacy DD_PROVIDERS variable and status flag', () => {
    const config = parseConfig(['--status'], { DD_PROVIDERS: 'pucknightly' }, '/work');

    expect(config.providers).toEqual(['pucknightly']);
    expect(config.defaultModel).toBe('pucknightly');
    expect(config.status).toBe(true);
  });

  it('supports disabling providers through env', () => {
    const config = parseConfig([], { DD_PROVIDERS: '' }, '/work');

    expect(config.providers).toEqual([]);
  });

  it.each([
    [[], { DD_SEASON: '2026' }, /DD_SEASON|season/i],
    [[], { DD_REFRESH: 'sometimes' }, /refresh/i],
    [[], { DD_PROVIDERS: 'moneypuck,nope' }, /provider/i],
    [[], { DD_DEFAULT_MODEL: 'nope' }, /default model/i],
    [[], { DD_PROVIDERS: 'onice', DD_DEFAULT_MODEL: 'moneypuck' }, /must be one of the enabled/i],
    [[], { DD_CONCURRENCY: '0' }, /concurrency/i],
    [[], { DD_CONCURRENCY: '1.5' }, /concurrency/i],
    [[], { DD_RATE_LIMIT: '-2' }, /rate limit/i],
    [['--unknown'], {}, /unknown option/i],
    [['--season'], {}, /season.*value/i],
  ])('rejects invalid configuration %#', (argv, env, pattern) => {
    expect(() => parseConfig(argv, env, '/work')).toThrow(pattern);
  });

  it('parses fixtures, publish, and rollback modes without requiring provider secrets', () => {
    const fixtures = parseConfig(['--fixtures'], {}, '/work');
    expect(fixtures).toMatchObject({
      fixtures: true,
      publish: false,
      rollbackSnapshotId: null,
    });
    const publish = parseConfig(['--publish'], {}, '/work');
    expect(publish).toMatchObject({ fixtures: false, publish: true });
    expect(() => parseConfig(['--fixtures', '--publish'], {}, '/work')).toThrow(
      /cannot be combined/i,
    );

    const rollback = parseConfig(
      ['--rollback', '20261224T184123Z'],
      { DD_SEASON: '20252026' },
      '/work',
    );
    expect(rollback).toMatchObject({
      fixtures: false,
      publish: false,
      rollbackSnapshotId: '20261224T184123Z',
    });

    expect(() => parseConfig(['--rollback', '../bad'], {}, '/work')).toThrow(
      /invalid --rollback/i,
    );
  });

  it('returns help when requested', () => {
    const config = parseConfig(['--help'], {}, '/work');

    expect(config.help).toBe(true);
    const help = formatHelp();
    expect(help).toContain('pnpm data');
    expect(help).toContain('--season');
    expect(help).toContain('--providers');
    expect(help).toContain('--enabled-providers');
    expect(help).toContain('--default-model');
    expect(help).toContain('--refresh');
    expect(help).toContain('--cache-dir');
    expect(help).toContain('--output-dir');
    expect(help).toContain('--concurrency');
    expect(help).toContain('--rate-limit');
    expect(help).toContain('--credentials-file');
    expect(help).toContain('--credentials-dir');
    expect(help).toContain('--status');
    expect(help).toContain('--fixtures');
    expect(help).toContain('--publish');
    expect(help).toContain('--rollback');
  });
});
