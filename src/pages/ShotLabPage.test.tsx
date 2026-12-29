import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../fixtures/league.json';
import { TeamProvider, useTeamContext } from '../context/TeamContext';
import type { LeagueDataSource } from '../lib/leagueData';
import type {
  LeagueIndex,
  PlayerIndex,
  PlayerRef,
  ProviderMeta,
  ProviderSnapshot,
  Shot,
  TeamGame,
  TeamPayload,
} from '../types/data';
import ShotLabPage from './ShotLabPage';

const league = leagueJson as unknown as LeagueIndex;
const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'shot-lab-model-1',
  syncedAt: '2026-12-24T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};
const CAPABILITIES = {
  shotLevel: true,
  team: true,
  skater: true,
  goalie: true,
  gameLog: true,
  situation: true,
  periodSplits: true,
};

function playerRef(playerId: number, name: string, teamAbbrev: string): PlayerRef {
  return {
    playerId,
    name,
    initials: name
      .split(' ')
      .map((part) => part[0])
      .join(''),
    teamAbbrev,
    sweaterNumber: null,
    positionCode: 'C',
    positionGroup: 'forward',
    headshotUrl: null,
    active: true,
    href: `players/${playerId}.json`,
  };
}

const PLAYERS: PlayerRef[] = [
  playerRef(101, 'Alex Shooter', 'ANA'),
  playerRef(102, 'Second Shooter', 'ANA'),
  playerRef(103, 'Third Shooter', 'ANA'),
  ...Array.from({ length: 12 }, (_, index) =>
    playerRef(104 + index, `Depth Shooter ${index + 1}`, 'ANA'),
  ),
  playerRef(201, 'Connor Opponent', 'EDM'),
  playerRef(202, 'Vegas Shooter', 'VGK'),
  ...Array.from({ length: 11 }, (_, index) =>
    playerRef(203 + index, `Opponent Depth ${index + 1}`, 'EDM'),
  ),
];

const PLAYER_INDEX: PlayerIndex = {
  schemaVersion: 1,
  season: league.season,
  generatedAt: META.syncedAt,
  snapshotDate: league.snapshotDate,
  count: PLAYERS.length,
  players: PLAYERS,
};

function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    ...META,
    attribution: { ...META.attribution },
    shotId: 1,
    gameId: 2026020001,
    teamAbbrev: 'ANA',
    opponentTeamAbbrev: 'EDM',
    playerId: 101,
    period: 1,
    xg: 0.1,
    distanceFeet: 18,
    shotDistance: 18.4,
    onGoal: true,
    goal: false,
    shotType: 'WRIST',
    situation: '5on5',
    emptyNet: false,
    xCordAdjusted: 70,
    yCordAdjusted: 0,
    ...overrides,
  };
}

const SHOTS: Shot[] = [
  shot({ shotId: 1, playerId: 101, situation: '5on5', period: 1, xg: 0.4, goal: true }),
  shot({ shotId: 2, playerId: 101, situation: '5on5', period: 2, xg: 0.3 }),
  shot({ shotId: 3, playerId: 102, situation: '5on4', period: 3, xg: 0.2 }),
  shot({ shotId: 4, playerId: 103, situation: '4on5', period: 4, xg: 0.1, emptyNet: true }),
  ...Array.from({ length: 12 }, (_, index) =>
    shot({
      shotId: 5 + index,
      playerId: 104 + index,
      situation: '5on5',
      period: 1,
      xg: 0.05,
    }),
  ),
  shot({
    shotId: 17,
    teamAbbrev: 'EDM',
    opponentTeamAbbrev: 'ANA',
    playerId: 201,
    situation: '5on5',
    period: 2,
    xg: 0.25,
  }),
  shot({
    shotId: 18,
    teamAbbrev: 'EDM',
    opponentTeamAbbrev: 'ANA',
    playerId: 201,
    situation: '5on4',
    period: 3,
    xg: 0.15,
  }),
  shot({
    shotId: 19,
    teamAbbrev: 'VGK',
    opponentTeamAbbrev: 'ANA',
    playerId: 202,
    situation: 'other',
    period: 4,
    xg: 0.2,
    emptyNet: true,
  }),
  ...Array.from({ length: 11 }, (_, index) =>
    shot({
      shotId: 20 + index,
      teamAbbrev: 'EDM',
      opponentTeamAbbrev: 'ANA',
      playerId: 203 + index,
      situation: '5on5',
      period: 1,
      xg: 0.05,
    }),
  ),
  shot({
    shotId: 31,
    teamAbbrev: 'EDM',
    opponentTeamAbbrev: 'VGK',
    playerId: 201,
    situation: '5on5',
    period: 1,
    xg: 0.5,
  }),
];

function snapshotFor(meta: ProviderMeta): ProviderSnapshot {
  return {
    schemaVersion: 1,
    season: league.season,
    providerId: meta.providerId,
    modelVersion: meta.modelVersion ?? META.modelVersion,
    syncedAt: meta.syncedAt ?? META.syncedAt,
    capabilities: meta.capabilities ? { ...meta.capabilities } : { ...CAPABILITIES },
    attribution: meta.attribution ? { ...meta.attribution } : { ...META.attribution },
    teams: [],
    games: [],
    skaters: [],
    goalies: [],
    shots: SHOTS,
  };
}

function teamPayload(teamAbbrev: string): TeamPayload {
  const team = league.teams.find((entry) => entry.abbrev === teamAbbrev) ?? league.teams[0];
  const gameDate = teamAbbrev === 'EDM' ? '2026-10-04' : '2026-10-02';
  return {
    schemaVersion: 1,
    season: league.season,
    generatedAt: META.syncedAt,
    snapshotDate: league.snapshotDate,
    team,
    standings:
      league.standings.find((row) => row.teamAbbrev === teamAbbrev) ?? null,
    roster: [],
    games: [{ id: 2026020001, gameDate } as unknown as TeamGame],
  };
}

function dataSource(
  overrides: Partial<LeagueDataSource> = {},
): LeagueDataSource {
  return {
    loadLeague: async () => league,
    loadProvider: async (meta) => snapshotFor(meta),
    loadPlayerIndex: async () => PLAYER_INDEX,
    loadTeam: async (teamAbbrev) => teamPayload(teamAbbrev),
    ...overrides,
  };
}

function optionTexts(select: HTMLElement): string[] {
  return Array.from((select as HTMLSelectElement).options).map(
    (option) => option.textContent ?? '',
  );
}

function TeamSwitchButton() {
  const { selectTeam } = useTeamContext();
  return (
    <button type="button" onClick={() => selectTeam('EDM')}>
      Test switch team
    </button>
  );
}

function renderShotLab(activeModelId = 'moneypuck') {
  return render(
    <TeamProvider dataSource={dataSource()} activeModelId={activeModelId}>
      <ShotLabPage />
    </TeamProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/?team=ANA#/shot-lab');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ShotLabPage', () => {
  it('renders the filter controls with defaults, For team shooter options, attempt pill, and attribution', async () => {
    renderShotLab();

    expect(await screen.findByRole('heading', { level: 1, name: 'Shot Lab' })).toBeTruthy();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Anaheim Ducks · For' }),
    ).toBeTruthy();
    const attemptPill = screen.getByRole('status', { name: 'Filtered attempt count' });
    expect(attemptPill.textContent).toBe('16 attempts');

    const perspective = screen.getByRole('group', { name: 'Perspective' });
    const currentPerspective = screen.getByRole('group', { name: 'Perspective' });
    expect(
      (within(currentPerspective).getByRole('radio', { name: 'For' }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (within(perspective).getByRole('radio', { name: 'Against' }) as HTMLInputElement).checked,
    ).toBe(false);

    const situation = screen.getByLabelText('Situation') as HTMLSelectElement;
    expect(situation.value).toBe('all');
    expect(optionTexts(situation)).toEqual(['All', '5-on-5', 'Power play', 'Shorthanded']);

    const period = screen.getByLabelText('Period') as HTMLSelectElement;
    expect(period.value).toBe('all');
    expect(optionTexts(period)).toEqual(['All periods', '1st', '2nd', '3rd', 'Overtime']);

    const shooter = screen.getByLabelText('Shooter') as HTMLSelectElement;
    expect(shooter.value).toBe('all');
    expect(optionTexts(shooter)).toContain('All shooters');
    expect(optionTexts(shooter)).toContain('Alex Shooter (ANA)');
    expect(optionTexts(shooter)).toContain('Second Shooter (ANA)');
    expect(optionTexts(shooter)).not.toContain('Connor Opponent (EDM)');
    expect(screen.getByLabelText('Search shooters')).toBeTruthy();

    const view = screen.getByRole('group', { name: 'View' });
    expect(
      (within(view).getByRole('radio', { name: 'Both' }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(screen.getByRole('radio', { name: 'Shots' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'xG heat' })).toBeTruthy();

    const reset = screen.getByRole('button', { name: 'Reset filters' }) as HTMLButtonElement;
    expect(reset.disabled).toBe(true);
    expect(screen.getByLabelText('Current Shot Lab selection').textContent).toBe(
      'Anaheim Ducks · For · All · All periods · All shooters · Both view',
    );
    expect(screen.getByRole('link', { name: 'xG data: MoneyPuck.com' })).toBeTruthy();
    const credit = document.querySelector('.shot-lab__credit');
    expect(credit?.textContent).toContain('Active model: MoneyPuck');
    expect(credit?.textContent).toContain('model moneypuck-xg-2026-2027');
  });

  it('reports shot summary metrics that update with filters, perspective, and zero-attempt state', async () => {
    renderShotLab();
    await screen.findByRole('heading', { level: 2, name: 'Anaheim Ducks · For' });
    const grid = () => screen.getByLabelText('Shot summary metrics for Anaheim Ducks');
    const valueFor = (label: string) => {
      const item = within(grid()).getByText(label).closest('.dd-stat-grid__item');
      const unavailable = item?.querySelector('.dd-stat-grid__unavailable');
      return (unavailable ?? item?.querySelector('dd'))?.textContent?.trim() ?? '';
    };

    expect(screen.getByText('ANA · For')).toBeTruthy();
    expect(screen.getByText('Anaheim Ducks · All situations · All periods')).toBeTruthy();
    expect(valueFor('Attempts')).toBe('16');
    expect(valueFor('Shots on goal')).toBe('16');
    expect(valueFor('Goals')).toBe('1');
    expect(valueFor('Expected goals')).toBe('1.60');
    expect(valueFor('Goals − xG')).toBe('−0.60');
    expect(valueFor('Shooting %')).toBe('6.3%');
    expect(valueFor('Average distance')).toBe('18.0 ft');
    expect(valueFor('High-danger attempts')).toBe('16');

    fireEvent.change(screen.getByLabelText('Situation'), { target: { value: '5on5' } });
    expect(valueFor('Attempts')).toBe('14');
    expect(valueFor('Goals')).toBe('1');
    expect(valueFor('Expected goals')).toBe('1.30');
    expect(valueFor('Goals − xG')).toBe('−0.30');
    expect(valueFor('Shooting %')).toBe('7.1%');
    expect(valueFor('High-danger attempts')).toBe('14');

    const perspective = screen.getByRole('group', { name: 'Perspective' });
    fireEvent.click(within(perspective).getByRole('radio', { name: 'Against' }));
    expect(screen.getByText('OPP · Against')).toBeTruthy();
    const againstGrid = screen.getByLabelText('Shot summary metrics for Anaheim Ducks opponents');
    const againstItem = within(againstGrid)
      .getByText('Attempts')
      .closest('.dd-stat-grid__item');
    expect(againstItem?.querySelector('dd')?.textContent).toBe('12');

    fireEvent.change(screen.getByLabelText('Shooter'), {
      target: { value: 'player:201:EDM' },
    });
    fireEvent.change(screen.getByLabelText('Situation'), { target: { value: 'powerPlay' } });
    fireEvent.change(screen.getByLabelText('Period'), { target: { value: 'ot' } });
    expect(within(againstGrid).getAllByText('—')).toHaveLength(8);
    expect(
      screen.getByText(/No shot attempts match these filters/i).closest(
        '.dd-inline-alert',
      )?.textContent,
    ).toContain('dashes');
  });

  it('updates attempt counts, section title, options, view, and empty state, then resets defaults', async () => {
    renderShotLab();
    await screen.findByRole('heading', { level: 2, name: 'Anaheim Ducks · For' });
    const attemptPill = () => screen.getByRole('status', { name: 'Filtered attempt count' });
    const situation = screen.getByLabelText('Situation');
    const period = screen.getByLabelText('Period');
    const shooter = screen.getByLabelText('Shooter');
    const view = screen.getByRole('group', { name: 'View' });
    const reset = () => screen.getByRole('button', { name: 'Reset filters' }) as HTMLButtonElement;

    fireEvent.change(situation, { target: { value: '5on5' } });
    expect(attemptPill().textContent).toBe('14 attempts');
    expect(reset().disabled).toBe(false);

    fireEvent.change(period, { target: { value: '1' } });
    expect(attemptPill().textContent).toBe('13 attempts');

    fireEvent.click(within(view).getByRole('radio', { name: 'xG heat' }));
    expect(
      (within(view).getByRole('radio', { name: 'xG heat' }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(attemptPill().textContent).toBe('13 attempts');
    expect(screen.getByLabelText('Current Shot Lab selection').textContent).toContain(
      'xG heat view',
    );
    await waitFor(() =>
      expect(
        document.querySelector('.shot-map-panel')?.getAttribute('data-view-mode'),
      ).toBe('xgHeat'),
    );
    expect(screen.getByLabelText('xG heat legend')).toBeTruthy();
    expect(screen.queryByLabelText('Shot map legend')).toBeNull();

    fireEvent.change(shooter, { target: { value: 'player:101:ANA' } });
    expect(attemptPill().textContent).toBe('1 attempt');

    fireEvent.click(reset());
    expect(attemptPill().textContent).toBe('16 attempts');
    expect((situation as HTMLSelectElement).value).toBe('all');
    expect((period as HTMLSelectElement).value).toBe('all');
    expect((shooter as HTMLSelectElement).value).toBe('all');
    expect(
      (within(view).getByRole('radio', { name: 'Both' }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(reset().disabled).toBe(true);
    await waitFor(() =>
      expect(
        document.querySelector('.shot-map-panel')?.getAttribute('data-view-mode'),
      ).toBe('both'),
    );
    expect(screen.getByLabelText('Shot map legend')).toBeTruthy();
    expect(screen.getByLabelText('xG heat legend')).toBeTruthy();

    const perspective = screen.getByRole('group', { name: 'Perspective' });
    fireEvent.click(within(perspective).getByRole('radio', { name: 'Against' }));
    expect(
      screen.getByRole('heading', { level: 2, name: 'Anaheim Ducks · Against' }),
    ).toBeTruthy();
    expect(attemptPill().textContent).toBe('14 attempts');
    expect(optionTexts(shooter)).toContain('All shooters');
    expect(optionTexts(shooter)).toContain('Connor Opponent (EDM)');
    expect(optionTexts(shooter)).toContain('Vegas Shooter (VGK)');
    expect(optionTexts(shooter)).not.toContain('Alex Shooter (ANA)');
    expect((shooter as HTMLSelectElement).value).toBe('all');
    expect(reset().disabled).toBe(false);

    fireEvent.change(shooter, { target: { value: 'player:201:EDM' } });
    expect(attemptPill().textContent).toBe('2 attempts');
    fireEvent.change(situation, { target: { value: 'powerPlay' } });
    expect(attemptPill().textContent).toBe('1 attempt');
    fireEvent.change(period, { target: { value: 'ot' } });
    expect(attemptPill().textContent).toBe('0 attempts');
    expect(screen.getByText('No shots match these filters')).toBeTruthy();

    fireEvent.click(reset());
    expect(attemptPill().textContent).toBe('16 attempts');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Anaheim Ducks · For' }),
    ).toBeTruthy();
    expect(optionTexts(shooter)).toContain('Alex Shooter (ANA)');
    expect(optionTexts(shooter)).not.toContain('Connor Opponent (EDM)');
    expect(reset().disabled).toBe(true);
  });

  it('filters large shooter lists by search and clears the search on reset', async () => {
    renderShotLab();
    await screen.findByRole('heading', { level: 2, name: 'Anaheim Ducks · For' });
    const search = screen.getByLabelText('Search shooters') as HTMLInputElement;
    const shooter = screen.getByLabelText('Shooter') as HTMLSelectElement;
    const reset = screen.getByRole('button', { name: 'Reset filters' }) as HTMLButtonElement;

    fireEvent.change(search, { target: { value: 'alex' } });
    expect(search.value).toBe('alex');
    expect(optionTexts(shooter)).toEqual(['All shooters', 'Alex Shooter (ANA)']);
    expect(reset.disabled).toBe(false);

    fireEvent.click(reset);
    expect(search.value).toBe('');
    expect(optionTexts(shooter).length).toBeGreaterThan(2);
    expect(reset.disabled).toBe(true);

    const perspective = screen.getByRole('group', { name: 'Perspective' });
    fireEvent.click(within(perspective).getByRole('radio', { name: 'Against' }));
    fireEvent.change(search, { target: { value: 'vegas' } });
    expect(optionTexts(shooter)).toEqual(['All shooters', 'Vegas Shooter (VGK)']);
    fireEvent.change(shooter, { target: { value: 'player:202:VGK' } });
    expect(
      screen.getByRole('status', { name: 'Filtered attempt count' }).textContent,
    ).toBe('1 attempt');
  });

  it('resets transient filters when the selected team changes', async () => {
    render(
      <TeamProvider dataSource={dataSource()} activeModelId="moneypuck">
        <TeamSwitchButton />
        <ShotLabPage />
      </TeamProvider>,
    );
    await screen.findByRole('heading', { level: 2, name: 'Anaheim Ducks · For' });
    const perspective = screen.getByRole('group', { name: 'Perspective' });
    fireEvent.click(within(perspective).getByRole('radio', { name: 'Against' }));
    fireEvent.change(screen.getByLabelText('Situation'), { target: { value: 'powerPlay' } });
    expect(
      screen.getByRole('status', { name: 'Filtered attempt count' }).textContent,
    ).toBe('1 attempt');

    fireEvent.click(screen.getByRole('button', { name: 'Test switch team' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Edmonton Oilers · For' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('status', { name: 'Filtered attempt count' }).textContent,
    ).toBe('14 attempts');
    const currentPerspective = screen.getByRole('group', { name: 'Perspective' });
    expect(
      (within(currentPerspective).getByRole('radio', { name: 'For' }) as HTMLInputElement).checked,
    ).toBe(true);
    expect((screen.getByLabelText('Situation') as HTMLSelectElement).value).toBe('all');
    expect(
      (screen.getByRole('button', { name: 'Reset filters' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(optionTexts(screen.getByLabelText('Shooter'))).toContain('Connor Opponent (EDM)');
    expect(optionTexts(screen.getByLabelText('Shooter'))).not.toContain('Alex Shooter (ANA)');
    expect(screen.getByText('EDM · For')).toBeTruthy();
    expect(
      screen.getByText('Edmonton Oilers · All situations · All periods'),
    ).toBeTruthy();
    const edmSummary = screen.getByLabelText('Shot summary metrics for Edmonton Oilers');
    const edmAttempts = within(edmSummary)
      .getByText('Attempts')
      .closest('.dd-stat-grid__item')
      ?.querySelector('dd');
    expect(edmAttempts?.textContent).toBe('14');
  });

  it('resets transient filters when the active model changes', async () => {
    const source = dataSource();
    const view = render(
      <TeamProvider dataSource={source} activeModelId="moneypuck">
        <ShotLabPage />
      </TeamProvider>,
    );
    await screen.findByRole('heading', { level: 2, name: 'Anaheim Ducks · For' });
    const perspective = screen.getByRole('group', { name: 'Perspective' });
    fireEvent.click(within(perspective).getByRole('radio', { name: 'Against' }));
    fireEvent.change(screen.getByLabelText('Situation'), { target: { value: 'powerPlay' } });
    expect(
      screen.getByRole('status', { name: 'Filtered attempt count' }).textContent,
    ).toBe('1 attempt');

    view.rerender(
      <TeamProvider dataSource={source} activeModelId="pucknightly">
        <ShotLabPage />
      </TeamProvider>,
    );

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Anaheim Ducks · For' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('status', { name: 'Filtered attempt count' }).textContent,
    ).toBe('16 attempts');
    const resetPerspective = screen.getByRole('group', { name: 'Perspective' });
    expect(
      (within(resetPerspective).getByRole('radio', { name: 'For' }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect((screen.getByLabelText('Situation') as HTMLSelectElement).value).toBe('all');
    expect(
      (screen.getByRole('button', { name: 'Reset filters' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      screen.getAllByRole('link', { name: 'Source: Puck Nightly (pucknightly.com)' }).length,
    ).toBeGreaterThan(0);
  });

  it('shows a page-level capability state with switch action for aggregate-only models', async () => {
    renderShotLab('onice');

    expect(
      await screen.findByText(/does not publish shot-level xG/i),
    ).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Perspective' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reset filters' })).toBeNull();
    const switchGroup = screen.getByRole('group', { name: 'Switch to a shot-level model' });
    expect(within(switchGroup).getByRole('button', { name: 'MoneyPuck' })).toBeTruthy();

    fireEvent.click(within(switchGroup).getByRole('button', { name: 'MoneyPuck' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Anaheim Ducks · For' }),
    ).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Perspective' })).toBeTruthy();
    expect(
      screen.getByRole('status', { name: 'Filtered attempt count' }).textContent,
    ).toBe('16 attempts');
  });

  it('renders the expected-goals-by-period chart from the filtered active-model shots', async () => {
    renderShotLab();
    await screen.findByRole('heading', { level: 2, name: 'Anaheim Ducks · For' });

    const chartFor = (perspective: 'For' | 'Against') =>
      screen.findByRole('img', {
        name: `Expected goals by period for Anaheim Ducks · ${perspective}`,
      });
    const valuesFor = (chart: HTMLElement) =>
      Array.from(chart.querySelectorAll('.period-chart__value text')).map(
        (node) => node.textContent,
      );

    const initialChart = await chartFor('For');
    expect(initialChart.textContent).toContain('OT');
    expect(valuesFor(initialChart)).toEqual(['1.00', '0.30', '0.20', '0.10']);
    expect(initialChart.querySelectorAll('.period-chart__goal-pip circle')).toHaveLength(1);
    expect(initialChart.querySelector('.period-chart__bar')?.getAttribute('fill')).toBe(
      'var(--dd-perspective-for)',
    );

    fireEvent.change(screen.getByLabelText('Situation'), { target: { value: '5on5' } });
    const situationChart = await chartFor('For');
    expect(situationChart.textContent).not.toContain('OT');
    expect(valuesFor(situationChart)).toEqual(['1.00', '0.30', '—']);

    const perspective = screen.getByRole('group', { name: 'Perspective' });
    fireEvent.click(within(perspective).getByRole('radio', { name: 'Against' }));
    const againstChart = await chartFor('Against');
    expect(valuesFor(againstChart)).toEqual(['0.55', '0.25', '—']);
    expect(againstChart.querySelector('.period-chart__bar')?.getAttribute('fill')).toBe(
      'var(--dd-perspective-against)',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    const resetChart = await chartFor('For');
    expect(valuesFor(resetChart)).toEqual(['1.00', '0.30', '0.20', '0.10']);
  });

  it('renders top shooters for the filtered active-model shots and switches opponent context', async () => {
    renderShotLab();
    await screen.findByRole('heading', { level: 2, name: 'Anaheim Ducks · For' });

    const panel = () => screen.getByRole('region', { name: 'Top shooters' });
    expect(within(panel()).getByText('For · ANA')).toBeTruthy();
    const list = () =>
      within(panel()).getByRole('list', { name: 'Top shooters by expected goals' });
    const initialRows = within(list()).getAllByRole('listitem');
    expect(initialRows).toHaveLength(5);
    expect(initialRows[0].textContent).toContain('Alex Shooter');
    expect(initialRows[0].textContent).toContain('ANA · C');
    expect(initialRows[0].textContent).toContain('2 attempts');
    expect(initialRows[0].textContent).toContain('1 goal');
    expect(initialRows[0].textContent).toContain('0.70 xG');
    expect(initialRows[1].textContent).toContain('Second Shooter');
    expect(initialRows[1].textContent).toContain('0.20 xG');
    expect(initialRows[2].textContent).toContain('Third Shooter');
    expect(initialRows[2].textContent).toContain('0.10 xG');
    expect(initialRows[3].textContent).toContain('Depth Shooter 1');
    expect(initialRows[4].textContent).toContain('Depth Shooter 10');
    expect(initialRows[0].querySelector('.top-shooter__bar-fill')?.getAttribute('style')).toContain(
      'width: 100%',
    );

    const perspective = screen.getByRole('group', { name: 'Perspective' });
    fireEvent.click(within(perspective).getByRole('radio', { name: 'Against' }));
    expect(await screen.findByText('Against · OPP')).toBeTruthy();
    const againstRows = within(list()).getAllByRole('listitem');
    expect(againstRows[0].textContent).toContain('Connor Opponent');
    expect(againstRows[0].textContent).toContain('EDM · C');
    expect(againstRows[0].textContent).toContain('0.40 xG');
    expect(againstRows[1].textContent).toContain('Vegas Shooter');
    expect(againstRows[1].textContent).toContain('VGK · C');
    expect(againstRows[1].textContent).toContain('0.20 xG');
    expect(againstRows[0].querySelector('.top-shooter__bar-fill')?.className).toContain(
      'top-shooter__bar-fill--against',
    );

    fireEvent.click(within(perspective).getByRole('radio', { name: 'For' }));
    fireEvent.change(screen.getByLabelText('Situation'), { target: { value: 'powerPlay' } });
    fireEvent.change(screen.getByLabelText('Period'), { target: { value: 'ot' } });
    expect(within(panel()).getByText('No shooters match these filters')).toBeTruthy();
    expect(
      within(panel()).queryByRole('list', { name: 'Top shooters by expected goals' }),
    ).toBeNull();
  });

  it('renders the shot log ranked by active-model xG with empty-net footnote and empty state', async () => {
    renderShotLab();
    await screen.findByRole('heading', { level: 2, name: 'Anaheim Ducks · For' });

    const panel = () => screen.getByRole('region', { name: 'Shot log' });
    expect(within(panel()).getByText('Top 8 of 15')).toBeTruthy();
    expect(
      within(panel()).getByText('1 empty-net attempt excluded from the ranking.'),
    ).toBeTruthy();
    const table = within(panel()).getByRole('table', {
      name: 'Shot log of the most dangerous filtered attempts',
    });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(8);
    expect(rows[0].textContent).toContain('Alex Shooter');
    expect(rows[0].textContent).toContain('ANA · C');
    expect(rows[0].textContent).toContain('0.400');
    expect(rows[0].textContent).toContain('Goal');
    expect(rows[1].textContent).toContain('Alex Shooter');
    expect(rows[1].textContent).toContain('0.300');
    expect(rows[1].textContent).toContain('On goal');
    expect(rows[2].textContent).toContain('Second Shooter');
    expect(rows[2].textContent).toContain('0.200');
    expect(rows[3].textContent).toContain('Depth Shooter 1');
    expect(rows[7].textContent).toContain('Depth Shooter 5');
    const source = panel().querySelector('.shot-log__source');
    expect(source?.textContent).toContain('xG data: MoneyPuck.com');
    expect(source?.textContent).toContain('model moneypuck-xg-2026-2027');

    const perspective = screen.getByRole('group', { name: 'Perspective' });
    fireEvent.click(within(perspective).getByRole('radio', { name: 'Against' }));
    expect(await within(panel()).findByText('Top 8 of 13')).toBeTruthy();
    expect(
      within(panel()).getByText('1 empty-net attempt excluded from the ranking.'),
    ).toBeTruthy();
    const againstFirst = within(panel())
      .getByRole('table')
      .querySelectorAll('tbody tr')[0];
    expect(againstFirst.textContent).toContain('Connor Opponent');
    expect(againstFirst.textContent).toContain('EDM · C');
    expect(againstFirst.textContent).toContain('0.250');

    fireEvent.click(within(perspective).getByRole('radio', { name: 'For' }));
    fireEvent.change(screen.getByLabelText('Situation'), { target: { value: 'powerPlay' } });
    fireEvent.change(screen.getByLabelText('Period'), { target: { value: 'ot' } });
    expect(within(panel()).getByText('Top 0 of 0')).toBeTruthy();
    expect(within(panel()).getByText('No shot attempts to rank')).toBeTruthy();
    expect(within(panel()).queryByRole('table')).toBeNull();
  });

  it('renders the interactive shot map for the filtered set and keeps it in sync with filters', async () => {
    renderShotLab();
    await screen.findByRole('heading', { level: 2, name: 'Anaheim Ducks · For' });

    const rink = await screen.findByRole('img', {
      name: 'Offensive-zone shot map rink for Anaheim Ducks · For',
    });
    expect(rink.querySelector('.shot-map__boards')).not.toBeNull();
    const markerCount = () =>
      document.querySelectorAll('.shot-map__markers .shot-map__marker').length;
    await waitFor(() => expect(markerCount()).toBe(16));

    const surface = screen.getByRole('group', {
      name: 'Inspect shot map for Anaheim Ducks',
    });
    fireEvent.focus(surface);
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toContain('Alex Shooter · ANA');
    expect(tooltip.textContent).toContain('Oct 2, 2026');
    expect(tooltip.textContent).toContain('xG data: MoneyPuck.com');
    expect(tooltip.textContent).toContain('0.400');
    expect(tooltip.textContent).toContain('Goal');

    fireEvent.change(screen.getByLabelText('Situation'), { target: { value: '5on5' } });
    await waitFor(() => expect(markerCount()).toBe(14));
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());

    fireEvent.change(screen.getByLabelText('Period'), { target: { value: '1' } });
    await waitFor(() => expect(markerCount()).toBe(13));

    const perspective = screen.getByRole('group', { name: 'Perspective' });
    fireEvent.click(within(perspective).getByRole('radio', { name: 'Against' }));
    expect(
      await screen.findByRole('img', {
        name: 'Offensive-zone shot map rink for Anaheim Ducks · Against',
      }),
    ).toBeTruthy();
    await waitFor(() => expect(markerCount()).toBe(11));

    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    await waitFor(() => expect(markerCount()).toBe(16));
    expect(
      screen.getByRole('img', {
        name: 'Offensive-zone shot map rink for Anaheim Ducks · For',
      }),
    ).toBeTruthy();
  });

  it('reloads shot map game dates when the selected team changes', async () => {
    render(
      <TeamProvider dataSource={dataSource()} activeModelId="moneypuck">
        <TeamSwitchButton />
        <ShotLabPage />
      </TeamProvider>,
    );
    await screen.findByRole('heading', { level: 2, name: 'Anaheim Ducks · For' });
    const anaSurface = await screen.findByRole('group', {
      name: 'Inspect shot map for Anaheim Ducks',
    });
    fireEvent.focus(anaSurface);
    await waitFor(() =>
      expect(screen.getByRole('tooltip').textContent).toContain('Oct 2, 2026'),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Test switch team' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Edmonton Oilers · For' }),
    ).toBeTruthy();
    expect(
      await screen.findByRole('img', {
        name: 'Offensive-zone shot map rink for Edmonton Oilers · For',
      }),
    ).toBeTruthy();
    const edmSurface = await screen.findByRole('group', {
      name: 'Inspect shot map for Edmonton Oilers',
    });
    fireEvent.focus(edmSurface);
    await waitFor(() =>
      expect(screen.getByRole('tooltip').textContent).toContain('Oct 4, 2026'),
    );
    expect(screen.getByRole('tooltip').textContent).toContain('Connor Opponent · EDM');
    expect(screen.getByRole('tooltip').textContent).toContain('0.500');
  });

  it('shows a shot map error with retry when team game dates fail to load', async () => {
    let calls = 0;
    render(
      <TeamProvider
        dataSource={dataSource({
          loadTeam: async () => {
            calls += 1;
            throw new Error('Team schedule unavailable.');
          },
        })}
        activeModelId="moneypuck"
      >
        <ShotLabPage />
      </TeamProvider>,
    );

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Shot map unavailable');
    expect(screen.getByText('Team schedule unavailable.')).toBeTruthy();
    expect(
      screen.queryByRole('img', { name: /Offensive-zone shot map rink/ }),
    ).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Retry shot map' }));
    await waitFor(() => expect(calls).toBeGreaterThanOrEqual(2));
    expect(await screen.findByText('Team schedule unavailable.')).toBeTruthy();
  });

  it('shows an effective page-level unavailable state when no active model is selected', async () => {
    render(
      <TeamProvider dataSource={dataSource()} activeModelId={null}>
        <ShotLabPage />
      </TeamProvider>,
    );

    expect(await screen.findByText(/No active model is selected/i)).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Perspective' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Open Model Hub' }).getAttribute('href')).toBe(
      '#/models',
    );
  });
});
