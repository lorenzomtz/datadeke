import { describe, expect, it } from 'vitest';
import leagueJson from '../../public/data/league.json';
import {
  buildComparisonChart,
  buildComparisonCsv,
  buildComparisonEntities,
  buildProviderCoverage,
  compareEntityMetric,
  createComparisonSnapshotIndex,
  evaluateComparisonMetric,
  getComparisonMetric,
  getComparisonMetrics,
} from './modelComparison';
import type { ModelOption } from './modelSelection';
import type {
  LeagueIndex,
  ProviderId,
  ProviderSnapshot,
  Shot,
  Team,
} from '../types/data';

const league = leagueJson as unknown as LeagueIndex;
const teams = league.teams as Team[];

function option(
  providerId: ProviderId,
  overrides: Partial<ModelOption> = {},
): ModelOption {
  const capabilities = {
    shotLevel: true,
    team: true,
    skater: true,
    goalie: true,
    gameLog: true,
    situation: true,
    periodSplits: true,
    ...(overrides.capabilities ?? {}),
  };
  return {
    providerId,
    name:
      providerId === 'moneypuck'
        ? 'MoneyPuck'
        : providerId === 'naturalstattrick'
          ? 'Natural Stat Trick'
          : providerId === 'onice'
            ? 'onice.dev'
            : 'Puck Nightly',
    accessTier: providerId === 'moneypuck' || providerId === 'pucknightly' ? 'public-download' : 'key-required',
    modelVersion: `${providerId}-v1`,
    syncedAt: '2026-12-22T12:00:00.000Z',
    capabilities,
    attribution: {
      text: `Credit ${providerId}`,
      url: `https://example.com/${providerId}`,
    },
    status: 'enabled',
    selectable: true,
    reason: null,
    isDefault: providerId === 'moneypuck',
    methodologyUrl: `https://example.com/${providerId}/methodology`,
    termsUrl: `https://example.com/${providerId}/terms`,
    setupUrl: null,
    tableContext: null,
    ...overrides,
  };
}

function snapshot(
  providerId: ProviderId,
  overrides: Partial<ProviderSnapshot> = {},
): ProviderSnapshot {
  return {
    schemaVersion: 1,
    season: league.season,
    providerId,
    modelVersion: `${providerId}-v1`,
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
    attribution: {
      text: `Credit ${providerId}`,
      url: `https://example.com/${providerId}`,
    },
    teams: [],
    games: [],
    skaters: [],
    goalies: [],
    shots: [],
    ...overrides,
  };
}

const teamRecord = (providerId: ProviderId, teamAbbrev: string, xgFor: number, xgAgainst: number) => ({
  providerId,
  modelVersion: `${providerId}-v1`,
  syncedAt: '2026-12-22T12:00:00.000Z',
  attribution: { text: `Credit ${providerId}`, url: `https://example.com/${providerId}` },
  teamAbbrev,
  xgFor,
  xgAgainst,
  goalsFor: 12,
  goalsAgainst: 9,
  toiSeconds: 3600,
  shotsOnGoal: 40,
});

describe('model comparison metrics and coverage', () => {
  it('defines entity metrics with formatting and capability requirements', () => {
    expect(getComparisonMetrics('team').map((metric) => metric.key)).toEqual([
      'xgFor',
      'xgAgainst',
      'xgShare',
      'xgForPer60',
      'goalsMinusXgFor',
      'finishingPer60',
      'shootingPercentage',
    ]);
    expect(getComparisonMetrics('skater').map((metric) => metric.key)).toEqual([
      'xg',
      'xgPer60',
      'goalsMinusXg',
      'finishingPer60',
      'shootingPercentage',
    ]);
    expect(getComparisonMetrics('goalie').map((metric) => metric.key)).toEqual(['gsax']);

    expect(getComparisonMetric('team', 'xgShare').format(0.5678)).toBe('56.8%');
    expect(getComparisonMetric('team', 'xgShare').formatDifference(0.034)).toBe('+3.4 pp');
    expect(getComparisonMetric('team', 'goalsMinusXgFor').format(-4.125)).toBe('−4.13');
    expect(getComparisonMetric('team', 'goalsMinusXgFor').formatDifference(2)).toBe('+2.00');
    expect(getComparisonMetric('goalie', 'gsax').capability).toBe('goalie');
  });

  it('includes only enabled, configured, capable providers and explains exclusions', () => {
    const options = [
      option('moneypuck', { status: 'enabled' }),
      option('naturalstattrick', { status: 'configured' }),
      option('onice', {
        status: 'unconfigured',
        selectable: false,
        reason: 'Missing ONICE_API_KEY (or ONICE_API_KEY_FILE).',
      }),
      option('pucknightly', {
        status: 'disabled',
        selectable: false,
        reason: 'Puck Nightly is disabled in this sync configuration.',
      }),
    ];

    const coverage = buildProviderCoverage(options, getComparisonMetric('team', 'xgFor'));
    expect(coverage.included.map((entry) => entry.providerId)).toEqual([
      'moneypuck',
      'naturalstattrick',
    ]);
    expect(coverage.excluded).toMatchObject([
      {
        option: { providerId: 'onice' },
        reason: 'Missing ONICE_API_KEY (or ONICE_API_KEY_FILE).',
      },
      {
        option: { providerId: 'pucknightly' },
        reason: 'Puck Nightly is disabled in this sync configuration.',
      },
    ]);

    const aggregateOnly = option('naturalstattrick', {
      status: 'configured',
      capabilities: { shotLevel: false, team: false } as ModelOption['capabilities'],
    });
    const capabilityCoverage = buildProviderCoverage(
      [aggregateOnly],
      getComparisonMetric('team', 'xgFor'),
    );
    expect(capabilityCoverage.included).toEqual([]);
    expect(capabilityCoverage.excluded[0].reason).toBe(
      'Natural Stat Trick does not publish Team (aggregate-only provider) and cannot provide xG for.',
    );

    const unavailable = option('moneypuck', {
      status: 'unavailable',
      selectable: false,
      reason: 'Provider metadata failed validation.',
    });
    const unavailableCoverage = buildProviderCoverage(
      [unavailable],
      getComparisonMetric('team', 'xgFor'),
    );
    expect(unavailableCoverage.excluded[0].reason).toBe('Provider metadata failed validation.');
  });
});

describe('model comparison values', () => {
  it('derives team, skater, and goalie metrics per provider and marks missing records unavailable', () => {
    const moneyPuck = snapshot('moneypuck', {
      teams: [teamRecord('moneypuck', 'ANA', 60, 40)],
      skaters: [
        {
          providerId: 'moneypuck',
          modelVersion: 'moneypuck-v1',
          syncedAt: '2026-12-22T12:00:00.000Z',
          attribution: { text: 'Credit moneypuck', url: 'https://example.com/moneypuck' },
          playerId: 100,
          teamAbbrev: 'ANA',
          playerName: 'Alex Player',
          xg: 3.2,
          goals: 4,
          toiSeconds: 1200,
          shotsOnGoal: 16,
          attempts: 24,
        },
      ],
      goalies: [
        {
          providerId: 'moneypuck',
          modelVersion: 'moneypuck-v1',
          syncedAt: '2026-12-22T12:00:00.000Z',
          attribution: { text: 'Credit moneypuck', url: 'https://example.com/moneypuck' },
          playerId: 200,
          teamAbbrev: 'ANA',
          goalsSavedAboveExpected: 1.4,
        },
      ],
    });
    const nst = snapshot('naturalstattrick', {
      teams: [teamRecord('naturalstattrick', 'ANA', 54, 42)],
    });
    const snapshots = new Map<ProviderId, ProviderSnapshot>([
      ['moneypuck', moneyPuck],
      ['naturalstattrick', nst],
    ]);
    const indexes = new Map<ProviderId, ReturnType<typeof createComparisonSnapshotIndex>>();
    for (const [providerId, entry] of snapshots) {
      indexes.set(providerId, createComparisonSnapshotIndex(entry));
    }

    const anaRow = compareEntityMetric(
      'team',
      'xgShare',
      { key: 'ANA', label: 'Anaheim Ducks', teamAbbrev: 'ANA' },
      snapshots,
      indexes,
    );
    expect(anaRow.moneypuck?.value).toBeCloseTo(0.6);
    expect(anaRow.moneypuck?.provenance).toBe('derived');
    expect(anaRow.moneypuck?.metadata.modelVersion).toBe('moneypuck-v1');
    expect(anaRow.naturalstattrick?.value).toBeCloseTo(54 / 96);

    const missingTeam = evaluateComparisonMetric(
      'team',
      'xgFor',
      { key: 'BOS', label: 'Boston Bruins', teamAbbrev: 'BOS' },
      moneyPuck,
    );
    expect(missingTeam.value).toBeNull();
    expect(missingTeam.provenance).toBe('unavailable');
    expect(missingTeam.reason).toMatch(/does not include a team record for BOS/);

    expect(
      evaluateComparisonMetric(
        'team',
        'xgForPer60',
        { key: 'ANA', label: 'Anaheim Ducks', teamAbbrev: 'ANA' },
        moneyPuck,
      ).value,
    ).toBe(60);
    expect(
      evaluateComparisonMetric(
        'team',
        'goalsMinusXgFor',
        { key: 'ANA', label: 'Anaheim Ducks', teamAbbrev: 'ANA' },
        moneyPuck,
      ).value,
    ).toBe(-48);
    expect(
      evaluateComparisonMetric(
        'team',
        'shootingPercentage',
        { key: 'ANA', label: 'Anaheim Ducks', teamAbbrev: 'ANA' },
        moneyPuck,
      ).value,
    ).toBeCloseTo(0.3);

    const skaterRow = evaluateComparisonMetric(
      'skater',
      'xgPer60',
      { key: '100', label: 'Alex Player', teamAbbrev: 'ANA', playerId: 100 },
      moneyPuck,
    );
    expect(skaterRow.value).toBeCloseTo(9.6);
    expect(
      evaluateComparisonMetric(
        'skater',
        'goalsMinusXg',
        { key: '100', label: 'Alex Player', teamAbbrev: 'ANA', playerId: 100 },
        moneyPuck,
      ).value,
    ).toBeCloseTo(0.8);
    expect(
      evaluateComparisonMetric(
        'skater',
        'shootingPercentage',
        { key: '100', label: 'Alex Player', teamAbbrev: 'ANA', playerId: 100 },
        moneyPuck,
      ).value,
    ).toBeCloseTo(0.25);
    expect(
      evaluateComparisonMetric(
        'skater',
        'xg',
        { key: '999', label: 'Missing Player', teamAbbrev: 'ANA', playerId: 999 },
        moneyPuck,
      ).value,
    ).toBeNull();

    const goalieValue = evaluateComparisonMetric(
      'goalie',
      'gsax',
      { key: '200', label: 'Goalie One', teamAbbrev: 'ANA', playerId: 200 },
      moneyPuck,
    );
    expect(goalieValue.value).toBe(1.4);
    expect(goalieValue.provenance).toBe('provider');
    expect(
      evaluateComparisonMetric(
        'goalie',
        'gsax',
        { key: '201', label: 'Missing Goalie', teamAbbrev: 'ANA', playerId: 201 },
        moneyPuck,
      ).value,
    ).toBeNull();
  });

  it('scopes shot records to each entity without changing missing-context behavior', () => {
    const base = snapshot('moneypuck');
    const shots: Shot[] = [
      {
        providerId: 'moneypuck',
        modelVersion: 'moneypuck-v1',
        syncedAt: '2026-12-22T12:00:00.000Z',
        attribution: { ...base.attribution },
        gameId: 1,
        teamAbbrev: 'ANA',
        playerId: 100,
        period: 1,
        xg: 0.2,
        distanceFeet: 15,
        onGoal: true,
        goal: true,
        goalieId: 200,
        goalieInNet: true,
      },
    ];
    const withShots = snapshot('moneypuck', {
      shots,
      goalies: [
        {
          providerId: 'moneypuck',
          modelVersion: 'moneypuck-v1',
          syncedAt: '2026-12-22T12:00:00.000Z',
          attribution: { text: 'Credit moneypuck', url: 'https://example.com/moneypuck' },
          playerId: 200,
          teamAbbrev: 'ANA',
        },
      ],
    });
    const index = createComparisonSnapshotIndex(withShots);
    const goalie = evaluateComparisonMetric(
      'goalie',
      'gsax',
      { key: '200', label: 'Goalie One', teamAbbrev: 'ANA', playerId: 200 },
      withShots,
      index,
    );
    expect(goalie.value).toBeCloseTo(-0.8);
    expect(goalie.provenance).toBe('derived');
  });
});

describe('model comparison entities and chart data', () => {
  it('supports all 32 teams, selected-team scope, search, and player union across providers', () => {
    const teamsOnly = buildComparisonEntities({
      entity: 'team',
      teams,
      snapshots: new Map(),
      scope: 'all',
      selectedTeamAbbrev: 'EDM',
    });
    expect(teamsOnly).toHaveLength(32);
    expect(teamsOnly.map((entry) => entry.teamAbbrev)).toContain('EDM');

    const selectedTeam = buildComparisonEntities({
      entity: 'team',
      teams,
      snapshots: new Map(),
      scope: 'selected',
      selectedTeamAbbrev: 'EDM',
    });
    expect(selectedTeam).toEqual([
      { key: 'EDM', label: 'Edmonton Oilers', teamAbbrev: 'EDM' },
    ]);

    const snapshots = new Map<ProviderId, ProviderSnapshot>([
      [
        'moneypuck',
        snapshot('moneypuck', {
          skaters: [
            {
              providerId: 'moneypuck',
              modelVersion: 'moneypuck-v1',
              syncedAt: '2026-12-22T12:00:00.000Z',
              attribution: { text: 'Credit moneypuck', url: 'https://example.com/moneypuck' },
              playerId: 10,
              teamAbbrev: 'ANA',
              playerName: 'Zeb Zebra',
              xg: 1,
              goals: 1,
              toiSeconds: 600,
            },
          ],
        }),
      ],
      [
        'naturalstattrick',
        snapshot('naturalstattrick', {
          skaters: [
            {
              providerId: 'naturalstattrick',
              modelVersion: 'naturalstattrick-v1',
              syncedAt: '2026-12-22T12:00:00.000Z',
              attribution: {
                text: 'Credit naturalstattrick',
                url: 'https://example.com/naturalstattrick',
              },
              playerId: 10,
              teamAbbrev: 'ANA',
              xg: 1,
              goals: 1,
              toiSeconds: 600,
            },
            {
              providerId: 'naturalstattrick',
              modelVersion: 'naturalstattrick-v1',
              syncedAt: '2026-12-22T12:00:00.000Z',
              attribution: {
                text: 'Credit naturalstattrick',
                url: 'https://example.com/naturalstattrick',
              },
              playerId: 11,
              teamAbbrev: 'EDM',
              xg: 2,
              goals: 2,
              toiSeconds: 600,
            },
          ],
        }),
      ],
    ]);
    const directory = new Map([
      [10, { name: 'Aaron Aardvark', teamAbbrev: 'ANA' }],
      [11, { name: 'Bobby Bear', teamAbbrev: 'EDM' }],
    ]);
    const players = buildComparisonEntities({
      entity: 'skater',
      teams,
      snapshots,
      playerDirectory: directory,
      scope: 'all',
      selectedTeamAbbrev: 'EDM',
    });
    expect(players.map((entry) => entry.label)).toEqual(['Bobby Bear', 'Zeb Zebra']);
    expect(
      buildComparisonEntities({
        entity: 'skater',
        teams,
        snapshots,
        playerDirectory: directory,
        scope: 'selected',
        selectedTeamAbbrev: 'EDM',
      }).map((entry) => entry.label),
    ).toEqual(['Bobby Bear']);
    expect(
      buildComparisonEntities({
        entity: 'skater',
        teams,
        snapshots,
        playerDirectory: directory,
        scope: 'all',
        selectedTeamAbbrev: 'EDM',
        search: 'edm',
      }).map((entry) => entry.playerId),
    ).toEqual([11]);
  });

  it('builds scatter data only for overlapping values and omits missing pairs', () => {
    const included = [
      option('moneypuck'),
      option('naturalstattrick', { status: 'configured' }),
      option('pucknightly'),
    ];
    const metric = getComparisonMetric('team', 'xgFor');
    const chart = buildComparisonChart(
      [
        {
          entity: { key: 'ANA', label: 'Anaheim Ducks', teamAbbrev: 'ANA' },
          values: {
            moneypuck: {
              value: 60,
              provenance: 'provider',
              reason: null,
              metadata: {
                providerId: 'moneypuck',
                modelVersion: 'moneypuck-v1',
                syncedAt: '2026-12-22T12:00:00.000Z',
                attribution: { text: 'Credit moneypuck', url: 'https://example.com/moneypuck' },
              },
            },
            naturalstattrick: {
              value: 54,
              provenance: 'provider',
              reason: null,
              metadata: {
                providerId: 'naturalstattrick',
                modelVersion: 'naturalstattrick-v1',
                syncedAt: '2026-12-22T12:00:00.000Z',
                attribution: {
                  text: 'Credit naturalstattrick',
                  url: 'https://example.com/naturalstattrick',
                },
              },
            },
            pucknightly: {
              value: null,
              provenance: 'unavailable',
              reason: 'Missing record.',
              metadata: {
                providerId: 'pucknightly',
                modelVersion: 'pucknightly-v1',
                syncedAt: '2026-12-22T12:00:00.000Z',
                attribution: { text: 'Credit pucknightly', url: 'https://example.com/pucknightly' },
              },
            },
          },
        },
        {
          entity: { key: 'BOS', label: 'Boston Bruins', teamAbbrev: 'BOS' },
          values: {
            moneypuck: {
              value: 50,
              provenance: 'provider',
              reason: null,
              metadata: {
                providerId: 'moneypuck',
                modelVersion: 'moneypuck-v1',
                syncedAt: '2026-12-22T12:00:00.000Z',
                attribution: { text: 'Credit moneypuck', url: 'https://example.com/moneypuck' },
              },
            },
          },
        },
      ],
      included,
    );

    expect(chart.baseline?.providerId).toBe('moneypuck');
    expect(chart.series.map((entry) => entry.option.providerId)).toEqual([
      'naturalstattrick',
      'pucknightly',
    ]);
    expect(chart.points).toHaveLength(1);
    expect(chart.points[0]).toMatchObject({
      entityKey: 'ANA',
      providerId: 'naturalstattrick',
      baselineValue: 60,
      value: 54,
      difference: -6,
    });
    expect(chart.domain[0]).toBeLessThan(54);
    expect(chart.domain[1]).toBeGreaterThan(60);
    expect(metric.format(chart.points[0].value)).toBe('54.00');

    expect(buildComparisonChart([], [included[0]])).toMatchObject({
      baseline: { providerId: 'moneypuck' },
      series: [],
      points: [],
    });
  });

  it('exports an accessible CSV with provider metadata and N/A for missing values', () => {
    const included = [
      option('moneypuck'),
      option('naturalstattrick', { status: 'configured' }),
    ];
    const snapshots = new Map<ProviderId, ProviderSnapshot>([
      ['moneypuck', snapshot('moneypuck', { teams: [teamRecord('moneypuck', 'ANA', 60, 40)] })],
      [
        'naturalstattrick',
        snapshot('naturalstattrick', { teams: [teamRecord('naturalstattrick', 'ANA', 54, 42)] }),
      ],
    ]);
    const csv = buildComparisonCsv(
      'team',
      getComparisonMetric('team', 'xgFor'),
      included,
      [
        { key: 'ANA', label: 'Anaheim Ducks', teamAbbrev: 'ANA' },
        { key: 'BOS', label: 'Boston Bruins', teamAbbrev: 'BOS' },
      ],
      snapshots,
    );
    const lines = csv.trim().split('\n');
    expect(lines[0]).toContain(
      'MoneyPuck xG for (moneypuck-v1, synced 2026-12-22, Credit moneypuck)',
    );
    expect(lines[1]).toBe('Anaheim Ducks,ANA,60.00,54.00');
    expect(lines[2]).toBe('Boston Bruins,BOS,N/A,N/A');
  });
});
