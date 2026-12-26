import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../../public/data/league.json';
import { TeamProvider } from '../context/TeamContext';
import type { LeagueDataSource } from '../lib/leagueData';
import type {
  LeagueIndex,
  ProviderId,
  ProviderMeta,
  ProviderSnapshot,
  ProviderTeamRecord,
  Team,
} from '../types/data';
import ModelComparison from './ModelComparison';

const baseLeague = leagueJson as unknown as LeagueIndex;
const teams = baseLeague.teams as Team[];

const allCapabilities = {
  shotLevel: true,
  team: true,
  skater: true,
  goalie: true,
  gameLog: true,
  situation: true,
  periodSplits: true,
} as const;

const aggregateCapabilities = {
  ...allCapabilities,
  shotLevel: false,
  periodSplits: false,
} as const;

const moneyPuckMeta: ProviderMeta = {
  providerId: 'moneypuck',
  name: 'MoneyPuck',
  status: 'available',
  reason: null,
  modelVersion: 'money-model-1',
  syncedAt: '2026-12-22T12:00:00.000Z',
  capabilities: { ...allCapabilities },
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
  href: 'providers/moneypuck.json',
};

const nstMeta: ProviderMeta = {
  providerId: 'naturalstattrick',
  name: 'Natural Stat Trick',
  status: 'available',
  reason: null,
  modelVersion: 'nst-model-2',
  syncedAt: '2026-12-21T12:00:00.000Z',
  capabilities: { ...aggregateCapabilities },
  attribution: {
    text: 'Natural Stat Trick (naturalstattrick.com)',
    url: 'https://www.naturalstattrick.com/',
  },
  href: 'providers/naturalstattrick.json',
};

const oniceMeta: ProviderMeta = {
  providerId: 'onice',
  name: 'onice.dev',
  status: 'unavailable',
  reason: 'Missing ONICE_API_KEY (or ONICE_API_KEY_FILE).',
  modelVersion: null,
  syncedAt: null,
  capabilities: null,
  attribution: { text: 'Data: onice.dev', url: 'https://onice.dev/' },
  configStatus: 'unconfigured',
  href: null,
};

const puckNightlyMeta: ProviderMeta = {
  providerId: 'pucknightly',
  name: 'Puck Nightly',
  status: 'unavailable',
  reason: 'Puck Nightly is disabled in this sync configuration.',
  modelVersion: null,
  syncedAt: null,
  capabilities: null,
  attribution: {
    text: 'Source: Puck Nightly (pucknightly.com)',
    url: 'https://pucknightly.com/',
  },
  configStatus: 'disabled',
  href: null,
};

const defaultLeague: LeagueIndex = {
  ...baseLeague,
  providers: [moneyPuckMeta, nstMeta, oniceMeta, puckNightlyMeta],
};

function teamRecord(
  providerId: ProviderId,
  teamAbbrev: string,
  xgFor: number,
  xgAgainst: number,
): ProviderTeamRecord {
  const meta = providerId === 'moneypuck' ? moneyPuckMeta : nstMeta;
  return {
    providerId,
    modelVersion: meta.modelVersion ?? 'unknown',
    syncedAt: meta.syncedAt ?? '2026-12-22T12:00:00.000Z',
    attribution: { ...meta.attribution },
    teamAbbrev,
    xgFor,
    xgAgainst,
    goalsFor: 12,
    goalsAgainst: 9,
    toiSeconds: 3600,
    shotsOnGoal: 40,
  };
}

function snapshotFor(meta: ProviderMeta): ProviderSnapshot {
  const providerId = meta.providerId;
  const teamRecords = teams
    .filter((team) => !(providerId === 'naturalstattrick' && team.abbrev === 'BOS'))
    .map((team, index) => {
      if (team.abbrev === 'ANA') {
        return teamRecord(providerId, team.abbrev, providerId === 'moneypuck' ? 60 : 54, 40);
      }
      if (team.abbrev === 'BOS') {
        return teamRecord(providerId, team.abbrev, 50, 30);
      }
      return teamRecord(providerId, team.abbrev, 40 + index, 30 + index);
    });

  const playerIds = Array.from({ length: 30 }, (_, index) => 1000 + index);
  const skaters = playerIds.map((playerId, index) => ({
    providerId,
    modelVersion: meta.modelVersion ?? 'unknown',
    syncedAt: meta.syncedAt ?? '2026-12-22T12:00:00.000Z',
    attribution: { ...meta.attribution },
    playerId,
    teamAbbrev: index === 0 ? 'EDM' : 'ANA',
    playerName: `Skater ${String(index).padStart(2, '0')}`,
    xg: (providerId === 'moneypuck' ? 3 : 2.5) + index * 0.1,
    goals: 4,
    toiSeconds: 1200,
    shotsOnGoal: 16,
    attempts: 20,
  }));
  const goalies = [
    {
      playerId: 2000,
      playerName: 'Goalie Alpha',
      goalsSavedAboveExpected: providerId === 'moneypuck' ? 1.4 : 1.1,
    },
    {
      playerId: 2001,
      playerName: 'Goalie Beta',
      goalsSavedAboveExpected: providerId === 'moneypuck' ? 0.2 : 0.3,
    },
  ].map((goalie) => ({
    providerId,
    modelVersion: meta.modelVersion ?? 'unknown',
    syncedAt: meta.syncedAt ?? '2026-12-22T12:00:00.000Z',
    attribution: { ...meta.attribution },
    teamAbbrev: 'ANA',
    ...goalie,
  }));

  return {
    schemaVersion: 1,
    season: baseLeague.season,
    providerId,
    modelVersion: meta.modelVersion ?? 'unknown',
    syncedAt: meta.syncedAt ?? '2026-12-22T12:00:00.000Z',
    capabilities: { ...meta.capabilities! },
    attribution: { ...meta.attribution },
    teams: teamRecords,
    games: [],
    skaters,
    goalies,
    shots: [],
  };
}

function createSource(
  league: LeagueIndex = defaultLeague,
  options: { rejectProvider?: ProviderId } = {},
): LeagueDataSource {
  return {
    loadLeague: vi.fn(async () => league),
    loadProvider: vi.fn(async (meta: ProviderMeta) => {
      if (options.rejectProvider === meta.providerId) {
        throw new Error(`${meta.name} snapshot is unavailable.`);
      }
      return snapshotFor(meta);
    }),
  };
}

function renderComparison(
  league: LeagueIndex = defaultLeague,
  options: { rejectProvider?: ProviderId } = {},
): void {
  render(
    <TeamProvider dataSource={createSource(league, options)}>
      <ModelComparison />
    </TeamProvider>,
  );
}

function expectAttribute(element: Element, name: string, value: string): void {
  expect(element.getAttribute(name)).toBe(value);
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/?team=ANA#/models');
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ModelComparison', () => {
  it('compares configured providers with coverage, chart, metadata, and N/A missing values', async () => {
    renderComparison();

    const table = await screen.findByRole('table', {
      name: 'Model comparison for xG for across teams',
    });
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(33));

    expect(within(table).getByRole('link', { name: 'xG data: MoneyPuck.com' })).toBeTruthy();
    expect(
      within(table).getByRole('link', {
        name: 'Natural Stat Trick (naturalstattrick.com)',
      }),
    ).toBeTruthy();
    expect(table.textContent).toContain('money-model-1');
    expect(table.textContent).toContain('nst-model-2');
    expect(table.textContent).toContain('synced 2026-12-22');
    expect(table.textContent).toContain('synced 2026-12-21');

    const anaRow = within(table).getByText('Anaheim Ducks').closest('tr');
    expect(anaRow).not.toBeNull();
    expect(within(anaRow!).getByText('60.00')).toBeTruthy();
    expect(within(anaRow!).getByText('54.00')).toBeTruthy();

    const bostonRow = within(table).getByText('Boston Bruins').closest('tr');
    expect(bostonRow).not.toBeNull();
    expect(within(bostonRow!).getByText('50.00')).toBeTruthy();
    expect(bostonRow!.textContent).toMatch(/N\/A/);
    expect(bostonRow!.textContent).toMatch(/does not include a team record for BOS/);
    expect(bostonRow!.textContent).not.toContain('60.00');

    const coverage = screen.getByRole('region', { name: 'Provider coverage' });
    expect(within(coverage).getAllByText('Included')).toHaveLength(2);
    expect(within(coverage).getAllByText('Excluded')).toHaveLength(2);
    expect(coverage.textContent).toContain('Missing ONICE_API_KEY');
    expect(coverage.textContent).toContain('Puck Nightly is disabled in this sync configuration.');
    expect(coverage.textContent).toContain('nst-model-2');

    await waitFor(() =>
      expect(
        document.querySelector(
          'svg[aria-label*="Provider comparison scatter for xG for"]',
        ),
      ).not.toBeNull(),
    );
    const chartSvg = document.querySelector(
      'svg[aria-label*="Provider comparison scatter for xG for"]',
    );
    expect(chartSvg?.getAttribute('aria-description')).toMatch(/descriptive model differences/);
    expect(document.querySelector('.comparison-legend')?.textContent).toContain(
      'Natural Stat Trick',
    );
    expect(
      screen.getByText(/Differences are descriptive and reflect each model’s methodology/),
    ).toBeTruthy();
    expect(screen.getByText(/never interpolated, blended, or filled/)).toBeTruthy();
    expect(screen.getAllByText(/^(provider|derived)$/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeTruthy();
  });

  it('shows setup guidance instead of an empty chart when fewer than two providers are available', async () => {
    const singleProviderLeague: LeagueIndex = {
      ...baseLeague,
      providers: [
        moneyPuckMeta,
        {
          ...nstMeta,
          status: 'unavailable',
          reason: 'Natural Stat Trick is unconfigured.',
          modelVersion: null,
          syncedAt: null,
          capabilities: null,
          href: null,
          configStatus: 'unconfigured',
        },
        oniceMeta,
        puckNightlyMeta,
      ],
    };
    renderComparison(singleProviderLeague);

    expect(
      await screen.findByText('Add a second public model to compare'),
    ).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('figure')).toBeNull();

    const action = screen.getByRole('link', {
      name: 'Open Model Hub provider setup',
    });
    expectAttribute(action, 'href', '#/models');

    const coverage = screen.getByRole('region', { name: 'Provider coverage' });
    expect(within(coverage).getAllByText('Included')).toHaveLength(1);
    expect(within(coverage).getAllByText('Excluded')).toHaveLength(3);
    expect(coverage.textContent).toContain('Natural Stat Trick is unconfigured.');
  });

  it('excludes a provider whose snapshot fails and explains why', async () => {
    renderComparison(defaultLeague, { rejectProvider: 'naturalstattrick' });

    expect(
      await screen.findByText('Two loaded provider snapshots are needed to compare'),
    ).toBeTruthy();
    const coverage = screen.getByRole('region', { name: 'Provider coverage' });
    expect(coverage.textContent).toContain(
      'Snapshot unavailable: Natural Stat Trick snapshot is unavailable.',
    );
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('supports scope, entity, metric, search, and bounded player rows with show-all and CSV export', async () => {
    renderComparison();

    const teamTable = await screen.findByRole('table', {
      name: 'Model comparison for xG for across teams',
    });
    const scopeGroup = screen.getByRole('group', { name: 'Scope' });
    fireEvent.click(
      within(scopeGroup).getByRole('radio', { name: 'Selected team (ANA)' }),
    );
    await waitFor(() =>
      expect(within(teamTable).getAllByRole('row')).toHaveLength(2),
    );
    expect(screen.getByText('1 of 32 teams shown.')).toBeTruthy();

    fireEvent.click(within(scopeGroup).getByRole('radio', { name: 'All 32 teams' }));
    await waitFor(() =>
      expect(within(teamTable).getAllByRole('row')).toHaveLength(33),
    );

    const entityGroup = screen.getByRole('group', { name: 'Entity' });
    fireEvent.click(within(entityGroup).getByRole('radio', { name: 'Skater' }));
    const skaterTable = await screen.findByRole('table', {
      name: 'Model comparison for xG across skaters',
    });
    expect(screen.getByText('Showing 25 of 30 matching skaters.')).toBeTruthy();
    expect(within(skaterTable).getAllByRole('row')).toHaveLength(26);

    fireEvent.click(screen.getByRole('button', { name: 'Show all 30 skaters' }));
    await waitFor(() =>
      expect(within(skaterTable).getAllByRole('row')).toHaveLength(31),
    );
    expect(screen.getByText('Showing 30 of 30 matching skaters.')).toBeTruthy();

    const metricSelect = screen.getByLabelText('Metric') as HTMLSelectElement;
    expect(metricSelect.value).toBe('xg');
    fireEvent.change(metricSelect, { target: { value: 'goalsMinusXg' } });
    expect(
      await screen.findByRole('table', {
        name: 'Model comparison for Goals − xG across skaters',
      }),
    ).toBeTruthy();

    const search = screen.getByRole('searchbox', { name: 'Search skaters' });
    fireEvent.change(search, { target: { value: 'Skater 07' } });
    await waitFor(() =>
      expect(screen.getByText('Showing 1 of 1 matching skaters.')).toBeTruthy(),
    );
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();

    fireEvent.click(within(entityGroup).getByRole('radio', { name: 'Goalie' }));
    expect(
      await screen.findByRole('table', {
        name: 'Model comparison for GSAx across goalies',
      }),
    ).toBeTruthy();
    const goalieMetricSelect = screen.getByLabelText('Metric') as HTMLSelectElement;
    expect(Array.from(goalieMetricSelect.options).map((option) => option.value)).toEqual([
      'gsax',
    ]);
    expect(screen.getByRole('searchbox', { name: 'Search goalies' })).toBeTruthy();

    const createObjectUrl = vi.fn(() => 'blob:comparison');
    const revokeObjectUrl = vi.fn();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: createObjectUrl,
      revokeObjectURL: revokeObjectUrl,
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(createObjectUrl).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrl).toHaveBeenCalledWith('blob:comparison');
  });
});
