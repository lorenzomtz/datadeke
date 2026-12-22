// @vitest-environment node
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PROVIDER_IDS,
  PROVIDER_IDS,
  defaultSeason,
  formatHelp,
  parseConfig,
} from './config.mjs';

describe('defaultSeason', () => {
  it('uses the starting year from July onward and the previous year before July', () => {
    expect(defaultSeason(new Date('2026-12-22T12:00:00Z'))).toBe('20262027');
    expect(defaultSeason(new Date('2026-06-30T12:00:00Z'))).toBe('20252026');
  });
});

describe('parseConfig', () => {
  it('builds defaults from env and date', () => {
    const config = parseConfig([], {}, '/tmp/datadeke', new Date('2026-12-22T12:00:00Z'));

    expect(config).toMatchObject({
      season: '20262027',
      providers: [...DEFAULT_PROVIDER_IDS],
      refreshMode: 'auto',
      cacheDir: path.resolve('/tmp/datadeke', '.cache/nhl'),
      outputDir: path.resolve('/tmp/datadeke', 'public/data'),
    });
    expect(config.providers).toHaveLength(PROVIDER_IDS.length);
    expect(DEFAULT_PROVIDER_IDS).toEqual(PROVIDER_IDS);
  });

  it('gives CLI flags precedence over env values', () => {
    const config = parseConfig(
      [
        '--season=20252026',
        '--providers',
        'moneypuck,onice',
        '--refresh=offline',
        '--cache-dir',
        'tmp/cache',
        '--output-dir=tmp/data',
      ],
      { DD_SEASON: '20242025', DD_PROVIDERS: 'pucknightly', DD_REFRESH: 'force' },
      '/work',
    );

    expect(config).toEqual({
      season: '20252026',
      providers: ['moneypuck', 'onice'],
      refreshMode: 'offline',
      cacheDir: path.resolve('/work', 'tmp/cache'),
      outputDir: path.resolve('/work', 'tmp/data'),
      help: false,
    });
  });

  it('supports disabling providers through env', () => {
    const config = parseConfig([], { DD_PROVIDERS: '' }, '/work');

    expect(config.providers).toEqual([]);
  });

  it.each([
    [[], { DD_SEASON: '2026' }, /DD_SEASON|season/i],
    [[], { DD_REFRESH: 'sometimes' }, /refresh/i],
    [[], { DD_PROVIDERS: 'moneypuck,nope' }, /provider/i],
    [['--unknown'], {}, /unknown option/i],
    [['--season'], {}, /season.*value/i],
  ])('rejects invalid configuration %#', (argv, env, pattern) => {
    expect(() => parseConfig(argv, env, '/work')).toThrow(pattern);
  });

  it('returns help when requested', () => {
    const config = parseConfig(['--help'], {}, '/work');

    expect(config.help).toBe(true);
  });

  it('documents the command, configuration, and provider IDs in help', () => {
    const help = formatHelp();

    expect(help).toContain('pnpm data');
    expect(help).toContain('--season');
    expect(help).toContain('--providers');
    expect(help).toContain('--refresh');
    expect(help).toContain('--cache-dir');
    expect(help).toContain('--output-dir');
  });
});
