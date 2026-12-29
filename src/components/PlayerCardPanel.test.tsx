import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '../fixtures/league.json';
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
  Shot,
} from '../types/data';
import PlayerCardPanel from './PlayerCardPanel';

const league = leagueJson as unknown as LeagueIndex;
const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'player-card-model-1',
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
    sweaterNumber: 12,
    positionCode: 'C',
    positionGroup: 'forward',
    headshotUrl: null,
    active: true,
    href: `players/${playerId}.json`,
    ...overrides,
  };
}

const PLAYERS: PlayerRef[] = [
  playerRef(101, 'Alex Forward', 'ANA', {
    positionCode: 'C',
    sweaterNumber: 12,
    headshotUrl: 'https://assets.nhle.com/mugs/101.png',
  }),
  playerRef(102, 'Blake Defense', 'ANA', {
    positionCode: 'D',
    positionGroup: 'defense',
    sweaterNumber: 44,
  }),
  playerRef(201, 'Connor Forward', 'EDM', { positionCode: 'C', sweaterNumber: 97 }),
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
    xg: 15,
    goals: 12,
    toiSeconds: 18000,
    attempts: 100,
    shotsOnGoal: 60,
    ...overrides,
  };
}

const SKATERS = [
  skater(101, 'ANA', { xg: 15, goals: 12, attempts: 100 }),
  skater(102, 'ANA', { xg: 6, goals: 2, attempts: 50 }),
  skater(201, 'EDM', { xg: 18, goals: 20, attempts: 120 }),
];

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
    timeSeconds: 120,
    xg: 0.2,
    distanceFeet: 18,
    onGoal: true,
    goal: false,
    outcome: 'shot-on-goal',
    shotType: 'WRIST',
    situation: '5on5',
    emptyNet: false,
    xCordAdjusted: 70,
    yCordAdjusted: 5,
    ...overrides,
  };
}

const SHOTS: Shot[] = [
  shot({
    shotId: 1,
    playerId: 101,
    xg: 0.5,
    goal: true,
    onGoal: true,
    outcome: 'goal',
    xCordAdjusted: 80,
    yCordAdjusted: -5,
  }),
  shot({
    shotId: 2,
    playerId: 101,
    xg: 0.2,
    outcome: 'shot-on-goal',
    xCordAdjusted: 70,
    yCordAdjusted: 5,
  }),
  shot({
    shotId: 3,
    playerId: 101,
    xg: 0.1,
    outcome: 'miss',
    onGoal: false,
    xCordAdjusted: undefined,
    yCordAdjusted: undefined,
    xCord: undefined,
    yCord: undefined,
  }),
  shot({
    shotId: 4,
    playerId: 102,
    xg: 0.4,
    goal: true,
    outcome: 'goal',
    xCordAdjusted: 82,
    yCordAdjusted: 0,
  }),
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
  201: { gamesPlayed: 20, goals: 20, assists: 10, points: 30, shots: 80, avgTimeOnIcePerGame: 1000 },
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
    shots: SHOTS,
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
      headshotUrl: ref.headshotUrl,
      active: true,
      seasonStats: stats
        ? {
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
          }
        : null,
    },
    team: league.teams.find((team) => team.abbrev === ref.teamAbbrev)!,
    providers: {
      moneypuck: {
        modelVersion: META.modelVersion,
        syncedAt: META.syncedAt,
        capabilities: { ...CAPABILITIES },
        attribution: { ...META.attribution },
        skater: SKATERS.find((record) => record.playerId === playerId) ?? null,
        goalie: null,
        shots: SHOTS.filter((shotRecord) => shotRecord.playerId === playerId),
      },
    },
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

function SelectPlayerButton({ playerId }: { playerId: number }) {
  const { setSelectedPlayerId } = useTeamContext();
  return (
    <button
      type="button"
      onClick={() => setSelectedPlayerId(playerId)}
    >
      {`Select player ${playerId}`}
    </button>
  );
}

function renderCard(
  source = dataSource(),
  extras?: ReactNode,
) {
  return render(
    <TeamProvider dataSource={source} activeModelId="moneypuck">
      <PlayersDataProvider>
        <PlayerCardPanel />
        <SelectionProbe />
        {extras}
      </PlayersDataProvider>
    </TeamProvider>,
  );
}

function statValue(grid: HTMLElement, label: string): string {
  const item = within(grid).getByText(label).closest('.dd-stat-grid__item');
  const unavailable = item?.querySelector('.dd-stat-grid__unavailable');
  if (unavailable) {
    return unavailable.textContent?.trim() ?? '';
  }
  return item?.querySelector('dd')?.textContent?.trim() ?? '';
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/?team=ANA#/players');
});

afterEach(() => {
  cleanup();
});

describe('PlayerCardPanel', () => {
  it('renders the fallback default player hero, tags, stats, and mini shot map', async () => {
    renderCard();

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Player card' }),
    ).toBeTruthy();
    expect(
      await screen.findByRole('heading', { level: 3, name: 'Alex Forward' }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByTestId('selected-player').textContent).toBe('101'),
    );
    const card = screen.getByRole('region', { name: 'Player card' });
    const hero = card.querySelector('.player-card__hero') as HTMLElement;
    expect(hero.style.getPropertyValue('--player-card-team-primary')).toBe('#F47A38');
    expect(hero.textContent).toContain('Anaheim Ducks');
    expect(hero.textContent).toContain('Forward');
    expect(hero.textContent).toContain('#12');
    expect(hero.textContent).toContain('ANA');
    expect(hero.querySelector('.player-card__watermark')?.textContent).toBe('12');
    expect(within(hero).getByRole('img', { name: 'Alex Forward' }).tagName).toBe('IMG');
    expect(
      within(hero).getByRole('img', { name: 'Anaheim Ducks logo' }).tagName,
    ).toBe('IMG');

    const tags = within(hero).getByLabelText('Player summary tags');
    expect(tags.textContent).toContain('GP');
    expect(tags.textContent).toContain('20');
    expect(tags.textContent).toContain('G');
    expect(tags.textContent).toContain('12');
    expect(tags.textContent).toContain('A');
    expect(tags.textContent).toContain('5');
    expect(tags.textContent).toContain('PTS');
    expect(tags.textContent).toContain('17');

    const stats = screen.getByLabelText('Player stats for Alex Forward');
    expect(statValue(stats, 'xG')).toBe('15.00');
    expect(statValue(stats, 'G−xG')).toBe('−3.0');
    expect(statValue(stats, 'xG/60')).toBe('3.00');
    expect(statValue(stats, 'Shooting %')).toBe('20.0%');
    expect(statValue(stats, 'Finishing / 60')).toBe('−0.60');
    expect(statValue(stats, 'Attempts')).toBe('3');
    expect(
      screen.getByText(/combine official NHL games, goals, assists, points, shots, and TOI/i),
    ).toBeTruthy();
    expect(document.body.textContent).toContain('model player-card-model-1');

    const map = await screen.findByRole('img', {
      name: 'Mini shot map for Alex Forward',
    });
    expect(map.querySelectorAll('.player-card__shot')).toHaveLength(2);
    expect(map.querySelector('.shot-map__boards')).not.toBeNull();
    expect(map.querySelector('.player-card__shot--goal')).not.toBeNull();
    expect(screen.getByText(/2 of 3 shot attempts mapped/i)).toBeTruthy();
  });

  it('updates hero, stats, and mini map when another player is selected across teams', async () => {
    renderCard(
      undefined,
      <>
        <SelectPlayerButton playerId={102} />
        <SelectPlayerButton playerId={201} />
      </>,
    );
    await screen.findByRole('heading', { level: 3, name: 'Alex Forward' });

    fireEvent.click(screen.getByRole('button', { name: 'Select player 102' }));
    expect(
      await screen.findByRole('heading', { level: 3, name: 'Blake Defense' }, { timeout: 3000 }),
    ).toBeTruthy();
    expect(screen.getByTestId('selected-player').textContent).toBe('102');
    expect(screen.getByText(/#44 · D · ANA/)).toBeTruthy();
    const map = await screen.findByRole('img', {
      name: 'Mini shot map for Blake Defense',
    });
    expect(map.querySelectorAll('.player-card__shot')).toHaveLength(1);
    const stats = screen.getByLabelText('Player stats for Blake Defense');
    expect(statValue(stats, 'xG')).toBe('6.00');
    expect(statValue(stats, 'G−xG')).toBe('−4.0');

    fireEvent.click(screen.getByRole('button', { name: 'Select player 201' }));
    expect(
      await screen.findByRole('heading', { level: 3, name: 'Connor Forward' }, { timeout: 3000 }),
    ).toBeTruthy();
    expect(screen.getByText(/Edmonton Oilers/)).toBeTruthy();
    expect(screen.getByText(/#97 · C · EDM/)).toBeTruthy();
    expect(screen.getByLabelText('Player summary tags').textContent).toContain('30');
    const zeroMap = await screen.findByText('No shot attempts for this player');
    expect(zeroMap).toBeTruthy();
    expect(
      screen.queryByRole('img', { name: 'Mini shot map for Connor Forward' }),
    ).toBeNull();
  });

  it('falls back to initials and team abbreviation when images fail and handles missing stats', async () => {
    renderCard(
      undefined,
      <SelectPlayerButton playerId={999999} />,
    );
    await screen.findByRole('heading', { level: 3, name: 'Alex Forward' });
    fireEvent.click(screen.getByRole('button', { name: 'Select player 999999' }));
    await waitFor(() =>
      expect(screen.getByTestId('selected-player').textContent).toBe('101'),
    );

    const hero = screen
      .getByRole('region', { name: 'Player card' })
      .querySelector('.player-card__hero') as HTMLElement;
    const headshot = within(hero).getByRole('img', { name: 'Alex Forward' });
    fireEvent.error(headshot);
    expect(within(hero).getByRole('img', { name: 'Alex Forward' }).textContent).toBe('AF');
    const logo = within(hero).getByRole('img', { name: 'Anaheim Ducks logo' });
    fireEvent.error(logo);
    expect(within(hero).getByRole('img', { name: 'Anaheim Ducks logo' }).textContent).toBe(
      'ANA',
    );
  });

  it('shows a capability notice instead of a map for aggregate-only models', async () => {
    renderCard(
      dataSource({
        meta: moneyPuckMeta({
          capabilities: { ...CAPABILITIES, shotLevel: false },
        }),
      }),
    );

    await screen.findByRole('heading', { level: 3, name: 'Alex Forward' });
    expect(await screen.findByText('Mini shot map unavailable')).toBeTruthy();
    expect(screen.getByText(/does not publish shot-level xG/i)).toBeTruthy();
    expect(
      screen.queryByRole('img', { name: 'Mini shot map for Alex Forward' }),
    ).toBeNull();
    // Skater stats remain available because the model still publishes skater xG.
    expect(screen.getByLabelText('Player stats for Alex Forward')).toBeTruthy();
  });
});
