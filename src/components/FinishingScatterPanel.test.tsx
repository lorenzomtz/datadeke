import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import leagueJson from '../../public/data/league.json';
import { PlayersDataProvider } from '../context/PlayersDataContext';
import { TeamProvider, useTeamContext } from '../context/TeamContext';
import type { LeagueDataSource } from '../lib/leagueData';
import {
  buildScatterDomains,
  createScatterGeometry,
  scatterPointPosition,
} from '../lib/finishingScatter';
import type {
  LeagueIndex,
  PlayerIndex,
  PlayerPayload,
  PlayerRef,
  ProviderMeta,
  ProviderPlayerRecord,
  ProviderSnapshot,
} from '../types/data';
import FinishingScatterPanel from './FinishingScatterPanel';

const league = leagueJson as unknown as LeagueIndex;
const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'scatter-model-1',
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
  playerRef(101, 'Alex Forward', 'ANA', { positionCode: 'C' }),
  playerRef(102, 'Blake Defense', 'ANA', {
    positionCode: 'D',
    positionGroup: 'defense',
    sweaterNumber: 44,
  }),
  playerRef(103, 'Casey Depth', 'ANA', { positionCode: 'L' }),
  playerRef(201, 'Connor Forward', 'EDM', { positionCode: 'C' }),
  playerRef(202, 'Evan Defense', 'TOR', {
    positionCode: 'D',
    positionGroup: 'defense',
  }),
  playerRef(301, 'Alex Goalie', 'ANA', {
    positionCode: 'G',
    positionGroup: 'goalie',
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
  xg: number,
  goals: number,
  toiSeconds: number,
): ProviderPlayerRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    playerId,
    teamAbbrev,
    xg,
    goals,
    toiSeconds,
    attempts: 80,
    shotsOnGoal: 50,
  };
}

const SKATERS = [
  skater(101, 'ANA', 15, 12, 18000),
  skater(102, 'ANA', 6, 2, 16000),
  skater(103, 'ANA', 1, 1, 3000),
  skater(201, 'EDM', 18, 20, 20000),
  skater(202, 'TOR', 4, 5, 12000),
];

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
  201: { gamesPlayed: 20, goals: 20, assists: 10, points: 30, shots: 80, avgTimeOnIcePerGame: 1000 },
  202: { gamesPlayed: 15, goals: 5, assists: 5, points: 10, shots: 30, avgTimeOnIcePerGame: 800 },
};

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

function renderScatter(source = dataSource()) {
  return render(
    <TeamProvider dataSource={source} activeModelId="moneypuck">
      <PlayersDataProvider>
        <FinishingScatterPanel />
        <SelectionProbe />
      </PlayersDataProvider>
    </TeamProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/?team=ANA#/players');
});

afterEach(() => {
  cleanup();
});

describe('FinishingScatterPanel', () => {
  it('renders the selected-team scatter with points, labels, legend, counts, and attribution', async () => {
    renderScatter();

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Finishing scatter' }),
    ).toBeTruthy();
    const chart = await screen.findByRole('img', {
      name: /Finishing scatter for Anaheim Ducks · Selected team/,
    });
    expect(chart.getAttribute('aria-description')).toContain(
      'xG data: MoneyPuck.com · model scatter-model-1',
    );
    expect(chart.querySelectorAll('.finishing-scatter__dot circle')).toHaveLength(3);
    const counts = await screen.findByRole('status', { name: 'Scatter counts' });
    expect(counts.textContent).toContain('3 skaters shown');
    expect(counts.textContent).toContain('2 Fwd');
    expect(counts.textContent).toContain('1 Def');
    expect(screen.getByText('3 skaters')).toBeTruthy();

    const legend = screen.getByRole('group', { name: 'Finishing scatter legend' });
    expect(legend.textContent).toContain('Forwards');
    expect(legend.textContent).toContain('Defense');
    expect(legend.textContent).toContain('Bubble size = total xG');

    expect(chart.textContent).toContain('EXPECTED FINISHING');
    const labels = Array.from(
      chart.querySelectorAll('.finishing-scatter__label text'),
    ).map((node) => node.textContent);
    expect(labels).toEqual(['Blake Defense', 'Alex Forward', 'Casey Depth']);

    const fills = Array.from(
      chart.querySelectorAll('.finishing-scatter__dot circle'),
    ).map((circle) => circle.getAttribute('fill'));
    expect(fills).toEqual([
      'var(--dd-position-forward)',
      'var(--dd-position-defense)',
      'var(--dd-position-forward)',
    ]);
    expect(screen.getByText(/model scatter-model-1/)).toBeTruthy();
    expect(screen.getByText(/synced 2026-12-24/)).toBeTruthy();
  });

  it('filters points, labels, and counts by position and all-team scope with min GP', async () => {
    renderScatter();
    await screen.findByRole('img', { name: /Finishing scatter for Anaheim Ducks/ });

    const position = screen.getByRole('group', { name: 'Position' });
    fireEvent.click(within(position).getByRole('radio', { name: 'Fwd' }));
    await waitFor(() =>
      expect(
        screen.getByRole('status', { name: 'Scatter counts' }).textContent,
      ).toContain('2 skaters shown'),
    );
    expect(
      document.querySelectorAll('.finishing-scatter__dot circle'),
    ).toHaveLength(2);
    const forwardLabels = Array.from(
      document.querySelectorAll('.finishing-scatter__label text'),
    ).map((node) => node.textContent);
    expect(forwardLabels).toEqual(['Alex Forward', 'Casey Depth']);

    const scope = screen.getByRole('group', { name: 'Scope' });
    fireEvent.click(within(scope).getByRole('radio', { name: 'All 32 teams' }));
    await waitFor(() =>
      expect(
        screen.getByRole('status', { name: 'Scatter counts' }).textContent,
      ).toContain('minimum 10 GP'),
    );
    expect(screen.getByText('2 skaters')).toBeTruthy();
    expect(
      document.querySelectorAll('.finishing-scatter__dot circle'),
    ).toHaveLength(2);
    expect(document.querySelector('.finishing-scatter__dot')).not.toBeNull();

    fireEvent.click(within(position).getByRole('radio', { name: 'Def' }));
    await waitFor(() =>
      expect(
        screen.getByRole('status', { name: 'Scatter counts' }).textContent,
      ).toContain('2 skaters shown'),
    );
    expect(
      screen.getByRole('status', { name: 'Scatter counts' }).textContent,
    ).toContain('2 Def');
    const labels = Array.from(
      document.querySelectorAll('.finishing-scatter__label text'),
    ).map((node) => node.textContent);
    expect(labels).toEqual(['Blake Defense', 'Evan Defense']);
  });

  it('shows a hover tooltip with identity and rate details and selects the clicked bubble', async () => {
    renderScatter();
    const chart = await screen.findByRole('img', {
      name: /Finishing scatter for Anaheim Ducks/,
    });
    const surface = screen.getByRole('group', { name: 'Inspect finishing scatter' });
    surface.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 720,
        bottom: 420,
        width: 720,
        height: 420,
        toJSON: () => ({}),
      }) as DOMRect;

    // Compute Alex Forward's exact plot coordinates through the public geometry helpers.
    const points = [
      {
        playerId: 101,
        name: 'Alex Forward',
        teamAbbrev: 'ANA',
        sweaterNumber: 10,
        positionCode: 'C',
        positionGroup: 'forward' as const,
        headshotUrl: null,
        gamesPlayed: 20,
        goals: 12,
        assists: 5,
        points: 17,
        xg: 15,
        goalsMinusXg: -3,
        xgPer60: 3,
        finishingPer60: -0.6,
        toiSeconds: 18000,
        attempts: 80,
        shotsOnGoal: 60,
        shootingPct: 12 / 60,
        x: 3,
        y: -0.6,
        totalXg: 15,
      },
      {
        playerId: 102,
        name: 'Blake Defense',
        teamAbbrev: 'ANA',
        sweaterNumber: 44,
        positionCode: 'D',
        positionGroup: 'defense' as const,
        headshotUrl: null,
        gamesPlayed: 20,
        goals: 2,
        assists: 10,
        points: 12,
        xg: 6,
        goalsMinusXg: -4,
        xgPer60: 1.35,
        finishingPer60: -0.9,
        toiSeconds: 16000,
        attempts: 80,
        shotsOnGoal: 40,
        shootingPct: 2 / 40,
        x: 1.35,
        y: -0.9,
        totalXg: 6,
      },
      {
        playerId: 103,
        name: 'Casey Depth',
        teamAbbrev: 'ANA',
        sweaterNumber: 10,
        positionCode: 'L',
        positionGroup: 'forward' as const,
        headshotUrl: null,
        gamesPlayed: 5,
        goals: 1,
        assists: 1,
        points: 2,
        xg: 1,
        goalsMinusXg: 0,
        xgPer60: 1.2,
        finishingPer60: 0,
        toiSeconds: 3000,
        attempts: 80,
        shotsOnGoal: 10,
        shootingPct: 1 / 10,
        x: 1.2,
        y: 0,
        totalXg: 1,
      },
    ];
    const domains = buildScatterDomains(points);
    const geometry = createScatterGeometry(domains, 720, 420);
    const alex = scatterPointPosition(points[0], geometry);
    fireEvent.pointerMove(surface, { clientX: alex.x, clientY: alex.y });
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toContain('Alex Forward');
    expect(tooltip.textContent).toContain('ANA');
    expect(tooltip.textContent).toContain('GP');
    expect(tooltip.textContent).toContain('20');
    expect(tooltip.textContent).toContain('3.00');
    expect(tooltip.textContent).toContain('−0.60');
    expect(tooltip.textContent).toContain('15.00');
    expect(screen.getByText(/Click a bubble to select/i)).toBeTruthy();
    expect(chart).toBeTruthy();

    fireEvent.click(surface, { clientX: alex.x, clientY: alex.y });
    expect(screen.getByTestId('selected-player').textContent).toBe('101');
    await waitFor(() =>
      expect(document.querySelector('.finishing-scatter__selection-ring')).not.toBeNull(),
    );
    expect(screen.getByRole('tooltip')).toBeTruthy();

    fireEvent.keyDown(surface, { key: 'ArrowLeft' });
    fireEvent.keyDown(surface, { key: 'Enter' });
    expect(screen.getByTestId('selected-player').textContent).not.toBe('101');
  });

  it('shows an unavailable state when the active model lacks skater capability', async () => {
    renderScatter(dataSource({ meta: moneyPuckMeta({ capabilities: { ...CAPABILITIES, skater: false } }) }));
    expect(await screen.findByText(/does not publish skater data/i)).toBeTruthy();
    expect(screen.queryByRole('img', { name: /Finishing scatter/ })).toBeNull();
  });
});
