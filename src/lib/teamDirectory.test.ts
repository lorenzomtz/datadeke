import { describe, expect, it } from 'vitest';
import leagueJson from '../../public/data/league.json';
import type { LeagueIndex, ProviderMeta, ProviderSnapshot, ProviderTeamRecord } from '../types/data';
import {
  buildTeamDirectory,
  computeXgShare,
  filterTeamGroups,
  filterTeams,
  formatTeamPoints,
  formatTeamRecord,
  formatXgShare,
  selectActiveProviderMeta,
} from './teamDirectory';

const league = leagueJson as unknown as LeagueIndex;

function providerMeta(overrides: Partial<ProviderMeta> = {}): ProviderMeta {
  return {
    providerId: 'moneypuck',
    name: 'MoneyPuck',
    status: 'available',
    reason: null,
    modelVersion: 'test-model-1.0',
    syncedAt: '2026-12-22T12:00:00.000Z',
    capabilities: {
      shotLevel: true,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: true,
    },
    attribution: { text: 'MoneyPuck (moneypuck.com)', url: 'https://moneypuck.com/' },
    href: 'providers/moneypuck.json',
    ...overrides,
  };
}

function providerSnapshot(records: ProviderTeamRecord[]): ProviderSnapshot {
  return {
    schemaVersion: 1,
    season: league.season,
    providerId: 'moneypuck',
    modelVersion: 'test-model-1.0',
    syncedAt: '2026-12-22T12:00:00.000Z',
    capabilities: {
      shotLevel: true,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: true,
    },
    attribution: { text: 'MoneyPuck (moneypuck.com)', url: 'https://moneypuck.com/' },
    teams: records,
    games: [],
    skaters: [],
    goalies: [],
    shots: [],
  };
}

describe('team directory', () => {
  it('groups all 32 teams by conference and division', () => {
    const directory = buildTeamDirectory(league);

    expect(directory.teams).toHaveLength(32);
    expect(directory.groups.map((group) => group.label)).toEqual([
      'Eastern · Atlantic',
      'Eastern · Metropolitan',
      'Western · Central',
      'Western · Pacific',
    ]);
    expect(directory.groups.map((group) => group.teams.length)).toEqual([8, 8, 8, 8]);
    expect(directory.groups.flatMap((group) => group.teams).map((entry) => entry.team.abbrev)).toContain(
      'EDM',
    );
  });

  it('filters teams by full name, common name, and abbreviation', () => {
    const directory = buildTeamDirectory(league);

    const byFullName = filterTeams(directory.teams, 'Edmonton Oilers');
    expect(byFullName.map((entry) => entry.team.abbrev)).toEqual(['EDM']);

    const byCommonName = filterTeams(directory.teams, 'Maple Leafs');
    expect(byCommonName.map((entry) => entry.team.abbrev)).toEqual(['TOR']);

    const byAbbreviation = filterTeams(directory.teams, ' mtl ');
    expect(byAbbreviation.map((entry) => entry.team.abbrev)).toEqual(['MTL']);

    expect(filterTeams(directory.teams, 'Montreal')).toHaveLength(1);
    expect(filterTeams(directory.teams, '')).toHaveLength(32);
    expect(filterTeams(directory.teams, 'not a team')).toEqual([]);
  });

  it('drops empty groups when filtering', () => {
    const directory = buildTeamDirectory(league);
    const groups = filterTeamGroups(directory.groups, 'Oilers');

    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBe('Western · Pacific');
    expect(groups[0].teams.map((entry) => entry.team.abbrev)).toEqual(['EDM']);
  });

  it('formats team records, points, and xG share values', () => {
    const oilers = buildTeamDirectory(league).teams.find((entry) => entry.team.abbrev === 'EDM')!;

    expect(formatTeamRecord(oilers.standings)).toBe('27-8-4');
    expect(formatTeamPoints(oilers.standings)).toBe('58 pts');
    expect(formatXgShare(computeXgShare({ providerId: 'moneypuck', modelVersion: '1', syncedAt: '2026-12-22T12:00:00.000Z', attribution: { text: 'x', url: 'https://x.test' }, teamAbbrev: 'EDM', xgFor: 60, xgAgainst: 40 }))).toBe('60%');
    expect(formatXgShare(null)).toBe('—');
  });

  it('returns null xG share when either side is missing, invalid, or empty', () => {
    const base = {
      providerId: 'moneypuck' as const,
      modelVersion: '1',
      syncedAt: '2026-12-22T12:00:00.000Z',
      attribution: { text: 'x', url: 'https://x.test' },
      teamAbbrev: 'EDM',
    };

    expect(computeXgShare(null)).toBeNull();
    expect(computeXgShare({ ...base, xgFor: 60 })).toBeNull();
    expect(computeXgShare({ ...base, xgAgainst: 40 })).toBeNull();
    expect(computeXgShare({ ...base, xgFor: 0, xgAgainst: 0 })).toBeNull();
    expect(computeXgShare({ ...base, xgFor: -1, xgAgainst: 40 })).toBeNull();
  });

  it('attaches xG shares from the active provider only when team values are available', () => {
    const meta = providerMeta();
    const snapshot = providerSnapshot([
      {
        providerId: 'moneypuck',
        modelVersion: 'test-model-1.0',
        syncedAt: '2026-12-22T12:00:00.000Z',
        attribution: meta.attribution,
        teamAbbrev: 'EDM',
        xgFor: 60,
        xgAgainst: 40,
      },
      {
        providerId: 'moneypuck',
        modelVersion: 'test-model-1.0',
        syncedAt: '2026-12-22T12:00:00.000Z',
        attribution: meta.attribution,
        teamAbbrev: 'TOR',
      },
    ]);

    const directory = buildTeamDirectory(league, {
      activeProviderMeta: meta,
      activeProviderSnapshot: snapshot,
    });

    expect(directory.activeModel).toMatchObject({
      providerId: 'moneypuck',
      name: 'MoneyPuck',
      modelVersion: 'test-model-1.0',
      syncedAt: '2026-12-22T12:00:00.000Z',
      attribution: meta.attribution,
      supportsTeamXg: true,
      valuesAvailable: true,
    });
    expect(directory.teams.find((entry) => entry.team.abbrev === 'EDM')?.xgShare).toBe(0.6);
    expect(directory.teams.find((entry) => entry.team.abbrev === 'TOR')?.xgShare).toBeNull();
    expect(directory.teams.find((entry) => entry.team.abbrev === 'ANA')?.xgShare).toBeNull();
  });

  it('marks xG values unavailable when the active provider lacks team capability or data', () => {
    const noTeamCapability = providerMeta({
      capabilities: {
        shotLevel: true,
        team: false,
        skater: true,
        goalie: true,
        gameLog: true,
        situation: true,
        periodSplits: true,
      },
    });
    const directory = buildTeamDirectory(league, {
      activeProviderMeta: noTeamCapability,
      activeProviderSnapshot: providerSnapshot([]),
    });

    expect(directory.activeModel).toMatchObject({
      supportsTeamXg: false,
      valuesAvailable: false,
    });
    expect(directory.teams.every((entry) => entry.xgShare === null)).toBe(true);

    const noModel = buildTeamDirectory(league);
    expect(noModel.activeModel).toBeNull();
    expect(noModel.teams.every((entry) => entry.xgShare === null)).toBe(true);
  });

  it('selects an explicit available active provider or falls back to the default provider', () => {
    const providers = [
      providerMeta({
        providerId: 'pucknightly',
        name: 'Puck Nightly',
        attribution: { text: 'Source: Puck Nightly (pucknightly.com)', url: 'https://pucknightly.com/' },
      }),
      providerMeta({ providerId: 'moneypuck' }),
      providerMeta({ providerId: 'onice', status: 'unavailable', href: null }),
    ];

    expect(selectActiveProviderMeta(providers, 'pucknightly')?.providerId).toBe('pucknightly');
    expect(selectActiveProviderMeta(providers, 'onice')).toBeNull();
    expect(selectActiveProviderMeta(providers, 'missing')).toBeNull();
    expect(selectActiveProviderMeta(providers, null)).toBeNull();
    expect(selectActiveProviderMeta(providers)?.providerId).toBe('moneypuck');
  });
});
