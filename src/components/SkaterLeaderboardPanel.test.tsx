import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '../../public/data/league.json';
import { PlayersDataProvider } from '../context/PlayersDataContext';
import { TeamProvider, useTeamContext } from '../context/TeamContext';
import type { LeagueDataSource } from '../lib/leagueData';
import type {
  LeagueIndex,
  PlayerIndex,
  PlayerPayload,
  PlayerRef,
  ProviderMeta,
  ProviderPlayerRecord,
  ProviderSnapshot,
} from '../types/data';
import SkaterLeaderboardPanel from './SkaterLeaderboardPanel';

const league = leagueJson as unknown as LeagueIndex;
const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'leaderboard-model-1',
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

function playerRef(
  playerId: number,
  name: string,
  teamAbbrev: string,
  overrides: Partial<PlayerRef> = {},
): PlayerRef {
  return {
    playerId,
    name,
    initials: name
      .split(' ')
      .map((part) => part[0])
      .join(''),
    teamAbbrev,
    sweaterNumber: 10,
    positionCode: 'C',
    positionGroup: 'forward',
    headshotUrl: null,
    active: true,
    href: `players/${playerId}.json`,
    ...overrides,
  };
}

const PLAYERS: PlayerRef[] = [
  playerRef(101, 'Alex Forward', 'ANA', { positionCode: 'C', sweaterNumber: 12 }),
  playerRef(102, 'Blake Defense', 'ANA', {
    positionCode: 'D',
    positionGroup: 'defense',
    sweaterNumber: 44,
  }),
  playerRef(103, 'Casey Depth', 'ANA', { positionCode: 'L', sweaterNumber: 10 }),
  playerRef(104, 'Missing Xg', 'ANA', { positionCode: 'R', sweaterNumber: 17 }),
  playerRef(201, 'Connor Forward', 'EDM', { positionCode: 'C', sweaterNumber: 97 }),
  playerRef(202, 'Evan Defense', 'TOR', {
    positionCode: 'D',
    positionGroup: 'defense',
    sweaterNumber: 8,
  }),
  playerRef(204, 'Depth Star', 'EDM', { positionCode: 'L', sweaterNumber: 22 }),
  playerRef(301, 'Alex Goalie', 'ANA', {
    positionCode: 'G',
    positionGroup: 'goalie',
    sweaterNumber: 1,
  }),
];

const PLAYER_INDEX: PlayerIndex = {
  schemaVersion: 1,
  season: league.season,
  generatedAt: META.syncedAt,
  snapshotDate: league.snapshotDate,
  count: PLAYERS.length,
  players: PLAYERS,
};

function skater(
  playerId: number,
  teamAbbrev: string,
  overrides: Partial<ProviderPlayerRecord> = {},
): ProviderPlayerRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    playerId,
    teamAbbrev,
    xg: 10,
    goals: 8,
    toiSeconds: 12000,
    attempts: 100,
    shotsOnGoal: 50,
    ...overrides,
  };
}

const SKATERS = [
  skater(101, 'ANA', { xg: 15, goals: 12, shotsOnGoal: 60 }),
  skater(102, 'ANA', { xg: 6, goals: 2, shotsOnGoal: 40 }),
  skater(103, 'ANA', { xg: 1, goals: 1, shotsOnGoal: 10 }),
  skater(104, 'ANA', { xg: undefined, goals: 3, shotsOnGoal: 20 }),
  skater(201, 'EDM', { xg: 18, goals: 20, shotsOnGoal: 80 }),
  skater(202, 'TOR', { xg: 4, goals: 5, shotsOnGoal: 30 }),
  skater(204, 'EDM', { xg: 5, goals: 10, shotsOnGoal: 25 }),
];

interface OfficialFixture {
  gamesPlayed: number;
  goals: number;
  assists: number;
  points: number;
  shots: number;
  avgTimeOnIcePerGame: number;
}

const OFFICIAL: Record<number, OfficialFixture> = {
  101: { gamesPlayed: 20, goals: 12, assists: 5, points: 17, shots: 60, avgTimeOnIcePerGame: 900 },
  102: { gamesPlayed: 20, goals: 2, assists: 10, points: 12, shots: 40, avgTimeOnIcePerGame: 800 },
  103: { gamesPlayed: 5, goals: 1, assists: 1, points: 2, shots: 10, avgTimeOnIcePerGame: 600 },
  104: { gamesPlayed: 15, goals: 3, assists: 2, points: 5, shots: 20, avgTimeOnIcePerGame: 700 },
  201: { gamesPlayed: 20, goals: 20, assists: 10, points: 30, shots: 80, avgTimeOnIcePerGame: 1000 },
  202: { gamesPlayed: 15, goals: 5, assists: 5, points: 10, shots: 30, avgTimeOnIcePerGame: 800 },
  204: { gamesPlayed: 5, goals: 10, assists: 10, points: 20, shots: 25, avgTimeOnIcePerGame: 700 },
};

function snapshot(meta: ProviderMeta): ProviderSnapshot {
  return {
    schemaVersion: 1,
    season: league.season,
    providerId: 'moneypuck',
    modelVersion: meta.modelVersion ?? META.modelVersion,
    syncedAt: meta.syncedAt ?? META.syncedAt,
    capabilities: meta.capabilities ? { ...meta.capabilities } : { ...CAPABILITIES },
    attribution: meta.attribution ? { ...meta.attribution } : { ...META.attribution },
    teams: [],
    games: [],
    skaters: SKATERS,
    goalies: [],
    shots: [],
  };
}

function playerPayload(playerId: number): PlayerPayload {
  const ref = PLAYERS.find((player) => player.playerId === playerId)!;
  const stats = OFFICIAL[playerId];
  return {
    schemaVersion: 1,
    season: league.season,
    generatedAt: META.syncedAt,
    snapshotDate: league.snapshotDate,
    player: {
      id: ref.playerId,
      name: ref.name,
      firstName: ref.name.split(' ')[0],
      lastName: ref.name.split(' ').slice(1).join(' '),
      initials: ref.initials,
      teamAbbrev: ref.teamAbbrev,
      sweaterNumber: ref.sweaterNumber,
      positionCode: ref.positionCode,
      positionGroup: ref.positionGroup,
      shootsCatches: 'L',
      birthDate: null,
      birthCity: null,
      birthCountry: null,
      heightInInches: null,
      weightInPounds: null,
      headshotUrl: null,
      active: true,
      seasonStats: {
        playerId,
        teamAbbrev: ref.teamAbbrev,
        season: league.season,
        gameType: 2,
        gamesPlayed: stats.gamesPlayed,
        goals: stats.goals,
        assists: stats.assists,
        points: stats.points,
        plusMinus: 0,
        penaltyMinutes: 0,
        powerPlayGoals: 0,
        shorthandedGoals: 0,
        gameWinningGoals: 0,
        overtimeGoals: 0,
        shots: stats.shots,
        shootingPctg: stats.goals / stats.shots,
        avgTimeOnIcePerGame: stats.avgTimeOnIcePerGame,
        avgShiftsPerGame: 20,
        faceoffWinPctg: 0.5,
      },
    },
    team: league.teams.find((team) => team.abbrev === ref.teamAbbrev)!,
    providers: {},
  } as unknown as PlayerPayload;
}

function moneyPuckMeta(overrides: Partial<ProviderMeta> = {}): ProviderMeta {
  const base = league.providers.find((provider) => provider.providerId === 'moneypuck')!;
  return {
    ...base,
    capabilities: { ...CAPABILITIES },
    modelVersion: META.modelVersion,
    syncedAt: META.syncedAt,
    ...overrides,
  };
}

function dataSource(options: { meta?: ProviderMeta } = {}): LeagueDataSource {
  const meta = options.meta ?? moneyPuckMeta();
  return {
    loadLeague: async () => ({
      ...league,
      providers: [
        meta,
        ...league.providers.filter((provider) => provider.providerId !== 'moneypuck'),
      ],
    }),
    loadProvider: async (loadedMeta) => snapshot(loadedMeta),
    loadPlayerIndex: async () => PLAYER_INDEX,
    loadPlayer: async (playerId) => playerPayload(playerId),
  };
}

function SelectionProbe() {
  const { selectedPlayerId } = useTeamContext();
  return <output data-testid="selected-player">{selectedPlayerId ?? ''}</output>;
}

function renderLeaderboard(source = dataSource()) {
  return render(
    <TeamProvider dataSource={source} activeModelId="moneypuck">
      <PlayersDataProvider>
        <SkaterLeaderboardPanel />
        <SelectionProbe />
      </PlayersDataProvider>
    </TeamProvider>,
  );
}

function currentTable(): HTMLElement {
  return screen.getByRole('table', { name: 'League-wide skater leaderboard' });
}

function header(name: string): HTMLElement {
  return within(currentTable()).getByRole('columnheader', { name });
}

function bodyRows(): HTMLElement[] {
  const table = screen.queryByRole('table', {
    name: 'League-wide skater leaderboard',
  });
  return table
    ? (Array.from(table.querySelectorAll('tbody tr')) as HTMLElement[])
    : [];
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/?team=ANA#/players');
});

afterEach(() => {
  cleanup();
});

describe('SkaterLeaderboardPanel', () => {
  it('renders a sortable, searchable, selectable leaderboard with the default G−xG sort', async () => {
    renderLeaderboard();

    expect(
      await screen.findByRole('heading', { level: 2, name: 'League-wide skater leaderboard' }),
    ).toBeTruthy();
    const count = await screen.findByRole('status', { name: 'Leaderboard result count' });
    expect(count.textContent).toBe('Showing 4 of 4 skaters');
    expect(screen.getByText(/Anaheim Ducks · All skaters/)).toBeTruthy();
    const table = screen.getByRole('table', { name: 'League-wide skater leaderboard' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent?.replace(/[▲▼↕]/g, '').trim()),
    ).toEqual([
      'Player',
      'Pos',
      'GP',
      'G',
      'A',
      'PTS',
      'xG',
      'G−xG',
      'xG/60',
      'SOG',
      'SH%',
    ]);
    expect(header('G−xG').getAttribute('aria-sort')).toBe('descending');

    let rows = bodyRows();
    expect(rows).toHaveLength(4);
    expect(rows[0].textContent).toContain('Casey Depth');
    expect(rows[0].textContent).toContain('ANA · #10 · L');
    expect(rows[0].textContent).toContain('0.0');
    expect(rows[1].textContent).toContain('Alex Forward');
    expect(rows[1].textContent).toContain('−3.0');
    expect(rows[2].textContent).toContain('Blake Defense');
    expect(rows[2].textContent).toContain('−4.0');
    expect(rows[3].textContent).toContain('Missing Xg');
    expect(rows[3].textContent).toContain('—');
    expect(rows[3].textContent).not.toContain('0.000');
    expect(rows[3].querySelector('.leaderboard-bar__fill')?.className).toContain(
      'leaderboard-bar__fill--neutral',
    );
    expect(rows[0].querySelector('.leaderboard-bar__fill')?.getAttribute('style')).toContain(
      'width: 0%',
    );

    const xgCell = within(rows[1]).getAllByRole('cell')[6];
    expect(xgCell.textContent).toBe('15.00');
    expect(xgCell.className).toContain('dd-table__cell--right');
    expect(within(rows[1]).getAllByRole('cell')[2].textContent).toBe('20');
    expect(within(rows[1]).getAllByRole('cell')[8].textContent).toBe('3.00');
    expect(within(rows[1]).getAllByRole('cell')[10].textContent).toBe('20.0%');

    const mobilePrimary = table.querySelectorAll(
      'th[data-priority="primary"]',
    );
    const mobileSecondary = table.querySelectorAll(
      'th[data-priority="secondary"]',
    );
    expect(Array.from(mobilePrimary).map((cell) => cell.textContent?.replace(/[▲▼↕]/g, '').trim())).toEqual([
      'Player',
      'PTS',
      'xG',
      'G−xG',
    ]);
    expect(mobileSecondary).toHaveLength(7);

    // Row click selects the player and highlights the row.
    fireEvent.click(rows[1]);
    expect(screen.getByTestId('selected-player').textContent).toBe('101');
    await waitFor(() =>
      expect(bodyRows()[1].getAttribute('aria-selected')).toBe('true'),
    );
    expect(bodyRows()[1].className).toContain('is-selected');

    // Keyboard selection via Enter and Space.
    fireEvent.keyDown(bodyRows()[2], { key: 'Enter' });
    expect(screen.getByTestId('selected-player').textContent).toBe('102');
    fireEvent.keyDown(bodyRows()[0], { key: ' ' });
    expect(screen.getByTestId('selected-player').textContent).toBe('103');

    // Sorting: Player first click ascending, second descending; G−xG resets descending.
    fireEvent.click(within(header('Player')).getByRole('button'));
    await waitFor(() =>
      expect(header('Player').getAttribute('aria-sort')).toBe('ascending'),
    );
    await waitFor(() => expect(bodyRows()[0].textContent).toContain('Alex Forward'));
    fireEvent.click(within(header('Player')).getByRole('button'));
    await waitFor(() =>
      expect(header('Player').getAttribute('aria-sort')).toBe('descending'),
    );
    fireEvent.click(within(header('G−xG')).getByRole('button'));
    await waitFor(() =>
      expect(header('G−xG').getAttribute('aria-sort')).toBe('descending'),
    );

    // Search by player/team/position and clear.
    const search = screen.getByRole('searchbox', { name: 'Search skaters' });
    fireEvent.change(search, { target: { value: 'blake' } });
    expect(
      screen.getByRole('status', { name: 'Leaderboard result count' }).textContent,
    ).toBe('Showing 1 of 4 skaters');
    expect(bodyRows()).toHaveLength(1);
    expect(bodyRows()[0].textContent).toContain('Blake Defense');
    fireEvent.change(search, { target: { value: 'def' } });
    expect(
      screen.getByRole('status', { name: 'Leaderboard result count' }).textContent,
    ).toBe('Showing 1 of 4 skaters');
    expect(
      (screen.getByRole('button', { name: 'Clear search' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect((search as HTMLInputElement).value).toBe('');
    expect(
      screen.getByRole('status', { name: 'Leaderboard result count' }).textContent,
    ).toBe('Showing 4 of 4 skaters');
    expect(
      (screen.getByRole('button', { name: 'Clear search' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    fireEvent.change(search, { target: { value: 'zzznomatch' } });
    await waitFor(() => expect(screen.getByText(/No skaters match/i)).toBeTruthy());
    expect(bodyRows()).toHaveLength(0);
    expect(screen.getByText(/xG data: MoneyPuck.com/).textContent).toContain(
      'xG data: MoneyPuck.com',
    );
    expect(screen.getByText(/model leaderboard-model-1/)).toBeTruthy();
  });

  it('switches to all 32 teams with the 10 GP minimum, scrolling, and sticky headers', async () => {
    renderLeaderboard();
    await screen.findByRole('table', { name: 'League-wide skater leaderboard' });
    const scope = screen.getByRole('group', { name: 'Leaderboard scope' });
    fireEvent.click(within(scope).getByRole('radio', { name: 'All 32 teams' }));
    await waitFor(() =>
      expect(
        screen.getByRole('status', { name: 'Leaderboard result count' }).textContent,
      ).toBe('Showing 5 of 5 skaters'),
    );
    expect(screen.getByText(/All 32 teams · minimum 10 GP/)).toBeTruthy();
    const rows = bodyRows();
    expect(rows).toHaveLength(5);
    expect(rows.map((row) => row.textContent).join(' ')).toContain('Connor Forward');
    expect(rows.map((row) => row.textContent).join(' ')).toContain('Evan Defense');
    expect(rows.map((row) => row.textContent).join(' ')).not.toContain('Casey Depth');
    expect(rows.map((row) => row.textContent).join(' ')).not.toContain('Depth Star');
    const wrapper = currentTable().parentElement as HTMLElement;
    expect(wrapper.className).toContain('dd-table-wrap--scroll');
    expect(wrapper.className).toContain('dd-table-wrap--sticky');

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search skaters' }), {
      target: { value: 'edm' },
    });
    expect(
      screen.getByRole('status', { name: 'Leaderboard result count' }).textContent,
    ).toBe('Showing 1 of 5 skaters');
    expect(bodyRows()[0].textContent).toContain('Connor Forward');
  });

  it('shows an unavailable state when the active model lacks skater capability', async () => {
    renderLeaderboard(
      dataSource({ meta: moneyPuckMeta({ capabilities: { ...CAPABILITIES, skater: false } }) }),
    );
    expect(await screen.findByText(/does not publish skater data/i)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
