import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../../public/data/league.json';
import { TeamProvider, useTeamContext } from '../context/TeamContext';
import type { LeagueDataSource } from '../lib/leagueData';
import type {
  LeagueIndex,
  PlayerIndex,
  PlayerRef,
  ProviderMeta,
  ProviderSnapshot,
  Shot,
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
    situation: '5on5',
    emptyNet: false,
    onGoal: true,
    goal: false,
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

function dataSource(): LeagueDataSource {
  return {
    loadLeague: async () => league,
    loadProvider: async (meta) => snapshotFor(meta),
    loadPlayerIndex: async () => PLAYER_INDEX,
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
    expect(
      (within(perspective).getByRole('radio', { name: 'For' }) as HTMLInputElement).checked,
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
    expect(
      (within(perspective).getByRole('radio', { name: 'For' }) as HTMLInputElement).checked,
    ).toBe(true);
    expect((screen.getByLabelText('Situation') as HTMLSelectElement).value).toBe('all');
    expect(
      (screen.getByRole('button', { name: 'Reset filters' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(optionTexts(screen.getByLabelText('Shooter'))).toContain('Connor Opponent (EDM)');
    expect(optionTexts(screen.getByLabelText('Shooter'))).not.toContain('Alex Shooter (ANA)');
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
      await screen.findByText(/does not publish the shotLevel Capability/i),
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
