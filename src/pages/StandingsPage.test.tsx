import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../../public/data/league.json';
import { TeamProvider } from '../context/TeamContext';
import type { LeagueDataSource } from '../lib/leagueData';
import type { LeagueIndex, ProviderMeta, ProviderSnapshot } from '../types/data';
import StandingsPage from './StandingsPage';

const baseLeague = leagueJson as unknown as LeagueIndex;

function snapshotFor(meta: ProviderMeta): ProviderSnapshot {
  return {
    schemaVersion: 1,
    season: baseLeague.season,
    providerId: meta.providerId,
    modelVersion: meta.modelVersion ?? 'unknown',
    syncedAt: meta.syncedAt ?? '2026-12-22T12:00:00.000Z',
    capabilities: meta.capabilities ?? {
      shotLevel: false,
      team: true,
      skater: false,
      goalie: false,
      gameLog: false,
      situation: false,
      periodSplits: false,
    },
    attribution: meta.attribution,
    teams: [],
    games: [],
    skaters: [],
    goalies: [],
    shots: [],
  };
}

function renderStandings(source: LeagueDataSource) {
  return render(
    <TeamProvider dataSource={source}>
      <StandingsPage />
    </TeamProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/#/standings');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Standings Page', () => {
  it('renders loading, then the league pace map for all 32 teams with snapshot date and model-agnostic note', async () => {
    let resolveLeague: (league: LeagueIndex) => void = () => undefined;
    const leaguePromise = new Promise<LeagueIndex>((resolve) => {
      resolveLeague = resolve;
    });
    const source: LeagueDataSource = {
      loadLeague: vi.fn(() => leaguePromise),
      loadProvider: vi.fn(async (meta) => snapshotFor(meta)),
    };
    renderStandings(source);

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Standings');
    expect(screen.getByText('Loading league standings')).toBeTruthy();
    expect(screen.getByText('Loading league standings').closest('[data-state]')?.getAttribute('aria-busy')).toBe(
      'true',
    );

    resolveLeague(baseLeague);

    expect(await screen.findByText('NHL standings snapshot · 2026-12-24')).toBeTruthy();
    expect(
      screen.getByText(/model-agnostic and does not change with the active xG provider/i),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 2, name: 'League pace map' }),
    ).toBeTruthy();
    expect(screen.getByText('32 teams')).toBeTruthy();

    const chart = await screen.findByRole('img', {
      name: /League pace map for 32 teams: goals for per game versus goals against per game/i,
    });
    expect(chart.textContent).toContain('CONTENDERS');
    expect(chart.textContent).toContain('DEFENSE FIRST');
    expect(chart.textContent).toContain('RUN & GUN');
    expect(chart.textContent).toContain('STRUGGLING');
    expect(chart.textContent).toContain('EDM');
    const dots = chart.querySelectorAll('.pace-map__dot path');
    expect(dots).toHaveLength(32);
    expect(
      Array.from(dots).filter((dot) => dot.getAttribute('fill') === 'var(--dd-conference-east)'),
    ).toHaveLength(16);
    expect(
      Array.from(dots).filter((dot) => dot.getAttribute('fill') === 'var(--dd-conference-west)'),
    ).toHaveLength(16);
    expect(
      Array.from(dots).filter((dot) => dot.getAttribute('fill-opacity') === '0.9'),
    ).toHaveLength(16);
    expect(
      Array.from(dots).filter((dot) => dot.getAttribute('fill-opacity') === '0.36'),
    ).toHaveLength(16);
    expect(chart.querySelectorAll('.pace-map__average-rule')).toHaveLength(2);
    expect(chart.querySelectorAll('.pace-map__label')).toHaveLength(10);

    const legend = screen.getByRole('group', { name: 'Pace map legend' });
    expect(legend.textContent).toContain('East (orange circles)');
    expect(legend.textContent).toContain('West (blue diamonds)');
    expect(legend.textContent).toContain('Bubble size = points');
    expect(legend.textContent).toContain('Dashed rules = league averages');
    expect(legend.textContent).toContain('seeded playoff team');

    expect(
      screen.getAllByText(/Official NHL standings snapshot · 2026-12-24/i).length,
    ).toBeGreaterThan(0);

    const table = screen.getByRole('table', { name: 'League pace map data' });
    expect(table.querySelectorAll('tbody tr')).toHaveLength(32);
    const firstRow = table.querySelector('tbody tr');
    expect(firstRow?.textContent).toContain('EDM');
    expect(firstRow?.textContent).toContain('3.62');
    expect(firstRow?.textContent).toContain('2.69');
    expect(firstRow?.textContent).toContain('58');
  });

  it('renders both 16-team conference tables with sorting, seeds, goal-diff bars, L10, streaks, and qualified rows', async () => {
    const source: LeagueDataSource = {
      loadLeague: vi.fn(async () => baseLeague),
      loadProvider: vi.fn(async (meta) => snapshotFor(meta)),
    };
    renderStandings(source);

    const east = await screen.findByRole('table', {
      name: 'Eastern Conference standings',
    });
    const west = screen.getByRole('table', { name: 'Western Conference standings' });

    for (const table of [east, west]) {
      const headers = Array.from(table.querySelectorAll('thead th'));
      expect(headers.map((header) => header.textContent)).toEqual([
        '#',
        'Team',
        'GP',
        'W',
        'L',
        'OTL',
        'PTS',
        'Goal diff',
        'L10',
        'Strk',
      ]);
      expect(headers.every((header) => header.getAttribute('scope') === 'col')).toBe(true);
      expect(
        headers
          .filter((header) => header.getAttribute('data-priority') === 'secondary')
          .map((header) => header.textContent),
      ).toEqual(['W', 'L', 'OTL', 'L10']);
      expect(table.querySelectorAll('tbody tr')).toHaveLength(16);
      expect(table.querySelectorAll('tr.standings-row--qualified')).toHaveLength(8);
      expect(table.querySelectorAll('tr.standings-row--outside')).toHaveLength(8);
      expect(table.querySelectorAll('tbody tr')).toHaveLength(16);
    }

    const eastRows = Array.from(east.querySelectorAll('tbody tr'));
    expect(eastRows[0]?.textContent).toContain('CAR');
    expect(eastRows[0]?.textContent).toContain('D1');
    expect(eastRows[0]?.textContent).toContain('L1');
    expect(eastRows[0]?.querySelector('.dd-badge--danger')).not.toBeNull();
    expect(eastRows[0]?.textContent).toContain('7–3–0');
    expect(eastRows[0]?.textContent).toContain('+66');

    const buffalo = eastRows.find((row) => row.textContent?.includes('BUF'));
    const islanders = eastRows.find((row) => row.textContent?.includes('NYI'));
    expect(buffalo?.textContent).toContain('WC2');
    expect(islanders?.textContent).toContain('D3');
    expect(eastRows.indexOf(buffalo!)).toBeLessThan(eastRows.indexOf(islanders!));
    expect(eastRows.indexOf(islanders!)).toBe(7);
    expect(buffalo?.className).toContain('standings-row--qualified');

    const westRows = Array.from(west.querySelectorAll('tbody tr'));
    expect(westRows[0]?.textContent).toContain('EDM');
    expect(westRows[0]?.textContent).toContain('D1');
    expect(westRows[0]?.textContent).toContain('W3');
    expect(westRows[0]?.querySelector('.dd-badge--success')).not.toBeNull();
    expect(westRows[0]?.textContent).toContain('9–1–0');
    expect(westRows[0]?.textContent).toContain('+36');

    const oilersFill = westRows[0]?.querySelector('.standings-goal-diff__fill') as HTMLElement;
    expect(oilersFill.getAttribute('data-sign')).toBe('positive');
    expect(Number.parseFloat(oilersFill.style.left)).toBeCloseTo(50, 6);
    expect(Number.parseFloat(oilersFill.style.width)).toBeCloseTo((36 / 66) * 50, 4);

    const vancouver = westRows.find((row) => row.textContent?.includes('VAN'));
    expect(vancouver?.textContent).toContain('−63');
    expect(
      vancouver?.querySelector('[aria-label^="Division seed"], [aria-label^="Wild card"]'),
    ).toBeNull();
    expect(vancouver?.className).toContain('standings-row--outside');
    const canucksFill = vancouver?.querySelector('.standings-goal-diff__fill') as HTMLElement;
    expect(canucksFill.getAttribute('data-sign')).toBe('negative');
    expect(Number.parseFloat(canucksFill.style.left)).toBeCloseTo(
      50 - (63 / 66) * 50,
      4,
    );
    expect(Number.parseFloat(canucksFill.style.width)).toBeCloseTo((63 / 66) * 50, 4);

    const lightning = eastRows.find((row) => row.textContent?.includes('TBL'));
    expect(lightning?.textContent).toContain('OT1');
    expect(lightning?.querySelector('.dd-badge--warning')).not.toBeNull();
  });

  it('renders the league insights rail with computed leaders, cut lines for both conferences, and format footnote', async () => {
    const source: LeagueDataSource = {
      loadLeague: vi.fn(async () => baseLeague),
      loadProvider: vi.fn(async (meta) => snapshotFor(meta)),
    };
    renderStandings(source);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'League insights' }),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: 'Best offense' })).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Stingiest defense' }),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: 'Top record' })).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Playoff cut line' }),
    ).toBeTruthy();

    const rail = screen.getByRole('region', { name: 'League insights' });
    expect(rail.textContent).toContain('NJD');
    expect(rail.textContent).toContain('New Jersey Devils');
    expect(rail.textContent).toContain('4.00');
    expect(rail.textContent).toContain('152 goals in 38 games');
    expect(rail.textContent).toContain('CAR');
    expect(rail.textContent).toContain('Carolina Hurricanes');
    expect(rail.textContent).toContain('2.14');
    expect(rail.textContent).toContain('77 goals allowed in 36 games');
    expect(rail.textContent).toContain('EDM');
    expect(rail.textContent).toContain('Edmonton Oilers');
    expect(rail.textContent).toContain('58');
    expect(rail.textContent).toContain('74.4% points percentage');

    expect(rail.textContent).toContain(
      'NYI holds the final place by 2 points over NYR (43 to 41 points).',
    );
    expect(rail.textContent).toContain(
      'SJS occupies its division’s third seed with 41 points, while UTA has 45 points and is the top team outside.',
    );
    const cutLines = rail.querySelectorAll('.standings-cutline');
    expect(cutLines).toHaveLength(2);
    expect(cutLines[0]?.getAttribute('data-branch')).toBe('ahead');
    expect(cutLines[1]?.getAttribute('data-branch')).toBe('behind');
    expect(rail.textContent).toContain(
      'top three teams in each division plus two wild cards per conference qualify',
    );
    expect(rail.textContent).toContain(
      'simplified tiebreakers (wins, goal differential, goals for)',
    );
    expect(rail.textContent).toContain('Official NHL standings snapshot · 2026-12-24');
    expect(rail.querySelectorAll('.standings-insight')).toHaveLength(4);
  });

  it('updates league insight wording when standings data changes', async () => {
    const league: LeagueIndex = {
      ...baseLeague,
      standings: baseLeague.standings.map((row) =>
        row.teamAbbrev === 'ANA'
          ? {
              ...row,
              points: 70,
              wins: 32,
              goalsFor: 200,
              goalsAgainst: 100,
              goalDifferential: 100,
              gamesPlayed: 40,
            }
          : row,
      ),
    };
    const source: LeagueDataSource = {
      loadLeague: vi.fn(async () => league),
      loadProvider: vi.fn(async (meta) => snapshotFor(meta)),
    };
    renderStandings(source);
    const rail = await screen.findByRole('region', { name: 'League insights' });
    expect(rail.textContent).toContain('ANA');
    expect(rail.textContent).toContain('Anaheim Ducks');
    expect(rail.textContent).toContain('5.00');
    expect(rail.textContent).toContain('70');
    expect(rail.textContent).not.toContain('Edmonton Oilers');
  });

  it('shows the accessible team tooltip on keyboard inspection and clears it with Escape', async () => {
    const source: LeagueDataSource = {
      loadLeague: vi.fn(async () => baseLeague),
      loadProvider: vi.fn(async (meta) => snapshotFor(meta)),
    };
    renderStandings(source);
    await screen.findByRole('img', { name: /League pace map/ });

    const inspector = screen.getByRole('group', { name: 'Inspect league pace map' });
    fireEvent.focus(inspector);
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toContain('Edmonton Oilers');
    expect(tooltip.textContent).toContain('Western · Pacific');
    expect(tooltip.textContent).toContain('27-8-4');
    expect(tooltip.textContent).toContain('58');
    expect(tooltip.textContent).toContain('D1 · Division seed');
    expect(tooltip.textContent).toContain('3.62');
    expect(tooltip.textContent).toContain('2.69');
    expect(tooltip.textContent).toContain('+0.92');
    expect(tooltip.textContent).toContain('+36');
    expect(inspector.querySelector('.pace-map__hover-ring')).not.toBeNull();

    fireEvent.keyDown(inspector, { key: 'ArrowRight' });
    expect(screen.getByRole('tooltip').textContent).toContain('Carolina Hurricanes');
    expect(screen.getByRole('tooltip').textContent).toContain('D1 · Division seed');

    fireEvent.keyDown(inspector, { key: 'End' });
    expect(screen.getByRole('tooltip').textContent).toContain('Vancouver Canucks');
    expect(screen.getByRole('tooltip').textContent).toContain('Outside playoffs');

    fireEvent.keyDown(inspector, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.keyDown(inspector, { key: 'Home' });
    expect(screen.getByRole('tooltip').textContent).toContain('Edmonton Oilers');
  });

  it('renders an error state with retry when the league snapshot fails', async () => {
    const loadLeague = vi
      .fn<NonNullable<LeagueDataSource['loadLeague']>>()
      .mockRejectedValueOnce(new Error('League snapshot unavailable (HTTP 503).'))
      .mockResolvedValueOnce(baseLeague);
    const source: LeagueDataSource = {
      loadLeague,
      loadProvider: vi.fn(async (meta) => snapshotFor(meta)),
    };
    renderStandings(source);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('League standings unavailable');
    expect(alert.textContent).toContain('HTTP 503');
    fireEvent.click(screen.getByRole('button', { name: 'Retry snapshot' }));

    expect(await screen.findByText('NHL standings snapshot · 2026-12-24')).toBeTruthy();
    await waitFor(() => expect(loadLeague).toHaveBeenCalledTimes(2));
  });

  it('renders an empty state when the snapshot has no standings rows', async () => {
    const source: LeagueDataSource = {
      loadLeague: vi.fn(async () => ({ ...baseLeague, teams: [], standings: [] })),
      loadProvider: vi.fn(async (meta) => snapshotFor(meta)),
    };
    renderStandings(source);

    expect(await screen.findByText('No standings data')).toBeTruthy();
    expect(screen.getByText(/does not contain any standings rows/i)).toBeTruthy();
    expect(screen.queryByRole('img', { name: /League pace map/ })).toBeNull();
  });

  it('keeps standings available when the active provider snapshot fails', async () => {
    const source: LeagueDataSource = {
      loadLeague: vi.fn(async () => baseLeague),
      loadProvider: vi.fn(async () => {
        throw new Error('Provider snapshot failed');
      }),
    };
    renderStandings(source);

    const chart = await screen.findByRole('img', { name: /League pace map/ });
    expect(chart.querySelectorAll('.pace-map__dot path')).toHaveLength(32);
    const table = screen.getByRole('table', { name: 'League pace map data' });
    expect(within(table).getByText('EDM')).toBeTruthy();
  });
});
