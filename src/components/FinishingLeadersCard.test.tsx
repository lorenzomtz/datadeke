import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../../public/data/league.json';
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
  ProviderTeamRecord,
} from '../types/data';
import FinishingLeadersCard from './FinishingLeadersCard';

const league = leagueJson as unknown as LeagueIndex;
const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'finishing-model-1',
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

function moneyPuckMeta(overrides: Partial<ProviderMeta> = {}): ProviderMeta {
  const base = league.providers.find((provider) => provider.providerId === 'moneypuck');
  if (!base) {
    throw new Error('MoneyPuck metadata missing');
  }
  return {
    ...base,
    capabilities: { ...CAPABILITIES },
    modelVersion: META.modelVersion,
    syncedAt: META.syncedAt,
    ...overrides,
  };
}

function skater(
  playerId: number,
  teamAbbrev: string,
  goals: number | undefined,
  xg: number | undefined,
  overrides: Partial<ProviderPlayerRecord> = {},
): ProviderPlayerRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    playerId,
    teamAbbrev,
    goals,
    xg,
    ...overrides,
  };
}

function playerRef(playerId: number, name: string, overrides: Partial<PlayerRef> = {}): PlayerRef {
  return {
    playerId,
    name,
    initials: name
      .split(/\s+/)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase(),
    teamAbbrev: 'ANA',
    sweaterNumber: null,
    positionCode: 'C',
    positionGroup: 'forward',
    headshotUrl: null,
    active: true,
    href: `players/${playerId}.json`,
    ...overrides,
  };
}

function fixtures() {
  const team: ProviderTeamRecord = {
    ...META,
    attribution: { ...META.attribution },
    teamAbbrev: 'ANA',
    xgFor: 40,
    xgAgainst: 30,
    goalsFor: 45,
    goalsAgainst: 25,
    gamesPlayed: 30,
    attempts: 900,
    shotsOnGoal: 500,
  };
  const snapshot: ProviderSnapshot = {
    schemaVersion: 1,
    season: league.season,
    providerId: 'moneypuck',
    modelVersion: META.modelVersion,
    syncedAt: META.syncedAt,
    capabilities: { ...CAPABILITIES },
    attribution: { ...META.attribution },
    teams: [team],
    games: [],
    skaters: [
      skater(101, 'ANA', 10, 5),
      skater(102, 'ANA', 8, 4, { playerName: 'Player Two', gamesPlayed: 31 }),
      skater(108, 'ANA', 6, 2),
      skater(104, 'ANA', 7, 7),
      skater(103, 'ANA', 5, 6),
      skater(105, 'ANA', 4, 8),
      skater(106, 'ANA', 2, 9),
      skater(107, 'ANA', 1, undefined),
      skater(999, 'TOR', 50, 1),
    ],
    goalies: [],
    shots: [],
  };
  const playerIndex: PlayerIndex = {
    schemaVersion: 1,
    season: league.season,
    generatedAt: META.syncedAt,
    snapshotDate: league.snapshotDate,
    count: 5,
    players: [
      playerRef(101, 'Alex One', {
        positionCode: 'D',
        positionGroup: 'defense',
      }),
      playerRef(108, 'Tie Breaker'),
      playerRef(104, 'Zero Diff'),
      playerRef(103, 'Negative Finisher'),
    ],
  };
  const gamesByPlayer: Record<number, number> = {
    101: 30,
    108: 29,
    104: 27,
    103: 26,
  };
  const loadPlayer = vi.fn(async (playerId: number): Promise<PlayerPayload> => {
    return {
      schemaVersion: 1,
      season: league.season,
      generatedAt: META.syncedAt,
      snapshotDate: league.snapshotDate,
      player: {
        id: playerId,
        name: `Player ${playerId}`,
        teamAbbrev: 'ANA',
        seasonStats: gamesByPlayer[playerId] ? { gamesPlayed: gamesByPlayer[playerId] } : null,
      },
      team: league.teams.find((entry) => entry.abbrev === 'ANA')!,
      providers: {},
    } as unknown as PlayerPayload;
  });
  return { snapshot, playerIndex, loadPlayer };
}

function dataSource(options: {
  meta?: ProviderMeta;
  snapshot?: ProviderSnapshot;
  playerIndex?: PlayerIndex;
  loadPlayer?: LeagueDataSource['loadPlayer'];
} = {}): LeagueDataSource {
  const base = fixtures();
  const meta = options.meta ?? moneyPuckMeta();
  return {
    loadLeague: async () => ({
      ...league,
      standings: league.standings.map((row) =>
        row.teamAbbrev === 'ANA' ? { ...row, goalsFor: 45 } : row,
      ),
      providers: [meta, ...league.providers.filter((provider) => provider.providerId !== 'moneypuck')],
    }),
    loadProvider: async () => options.snapshot ?? base.snapshot,
    loadPlayerIndex: async () => options.playerIndex ?? base.playerIndex,
    loadPlayer: options.loadPlayer ?? base.loadPlayer,
  };
}

function SelectionProbe() {
  const { selectedPlayerId } = useTeamContext();
  return <output data-testid="selected-player">{selectedPlayerId ?? ''}</output>;
}

function renderCard(source: LeagueDataSource) {
  return render(
    <TeamProvider dataSource={source} activeModelId="moneypuck">
      <FinishingLeadersCard />
      <SelectionProbe />
    </TeamProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/?team=ANA#/overview');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('FinishingLeadersCard', () => {
  it('renders top five skaters with derived values, centered bars, identities, footer, and attribution', async () => {
    const source = dataSource();
    renderCard(source);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Finishing leaders' }),
    ).toBeTruthy();
    const allPlayers = screen.getByRole('link', { name: 'All players' });
    expect(allPlayers.getAttribute('href')).toBe('#/players');

    const list = await screen.findByRole('list', { name: 'Top finishing leaders' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(5);

    const first = within(rows[0]).getByRole('link', { name: /Alex One/ });
    const second = within(rows[1]).getByRole('link', { name: /Player Two/ });
    const third = within(rows[2]).getByRole('link', { name: /Tie Breaker/ });
    const fourth = within(rows[3]).getByRole('link', { name: /Zero Diff/ });
    const fifth = within(rows[4]).getByRole('link', { name: /Negative Finisher/ });

    await waitFor(() => expect(first.textContent).toContain('D · 30 GP · 10 G · 5.0 xG'));
    await waitFor(() => expect(third.textContent).toContain('29 GP · 6 G · 2.0 xG'));
    await waitFor(() => expect(fourth.textContent).toContain('27 GP · 7 G · 7.0 xG'));
    await waitFor(() => expect(fifth.textContent).toContain('26 GP · 5 G · 6.0 xG'));

    expect(first.getAttribute('href')).toBe('#/players');
    expect(within(first).getByText('1')).toBeTruthy();
    expect(within(first).getByRole('img', { name: 'Alex One' })).toBeTruthy();
    expect(within(first).getByText('Alex One')).toBeTruthy();
    expect(within(first).getByText('+5.0')).toBeTruthy();
    const firstBar = first.querySelector('.finishing-leader__bar-fill') as HTMLElement;
    expect(firstBar.className).toContain('finishing-leader__bar-fill--positive');
    expect(firstBar.style.left).toBe('50%');
    expect(firstBar.style.width).toBe('50%');

    expect(second.textContent).toContain('31 GP · 8 G · 4.0 xG');
    expect(second.textContent).toContain('+4.0');

    expect(third.textContent).toContain('+4.0');

    expect(fourth.textContent).toContain('0.0');
    const zeroBar = fourth.querySelector('.finishing-leader__bar-fill') as HTMLElement;
    expect(zeroBar.className).toContain('finishing-leader__bar-fill--neutral');
    expect(zeroBar.style.width).toBe('0%');

    expect(fifth.textContent).toContain('-1.0');
    const negativeBar = fifth.querySelector('.finishing-leader__bar-fill') as HTMLElement;
    expect(negativeBar.className).toContain('finishing-leader__bar-fill--negative');
    expect(negativeBar.style.left).toBe('40%');
    expect(negativeBar.style.width).toBe('10%');

    expect(screen.getByText(/1 skater excluded because xG or goals are unavailable/i)).toBeTruthy();
    expect(screen.getByText('Team total')).toBeTruthy();
    expect(screen.getAllByText('+5.0').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('45 goals on 40.0 xG')).toBeTruthy();
    expect(screen.getByText(/G−xG is derived from official goals and active-provider xG/i)).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'xG data: MoneyPuck.com' }).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/model finishing-model-1 · synced 2026-12-24/).length).toBeGreaterThan(0);

    await waitFor(() => expect(source.loadPlayer).toHaveBeenCalled());
    fireEvent.click(first);
    expect(screen.getByTestId('selected-player').textContent).toBe('101');
    expect(window.location.hash).toBe('#/players');
  });

  it('shows an unavailable notice with a model-switch CTA when skater capability is missing', async () => {
    const meta = moneyPuckMeta({ capabilities: { ...CAPABILITIES, skater: false } });
    const puckMeta = moneyPuckMeta({
      providerId: 'pucknightly',
      name: 'Puck Nightly',
      modelVersion: 'nightly-1',
      attribution: { text: 'Source: Puck Nightly (pucknightly.com)', url: 'https://pucknightly.com/' },
      href: 'providers/pucknightly.json',
    });
    const base = fixtures();
    const snapshot = {
      ...base.snapshot,
      capabilities: { ...CAPABILITIES, skater: false },
    };
    const source = dataSource({ meta, snapshot });
    source.loadLeague = async () => ({
      ...league,
      standings: league.standings.map((row) =>
        row.teamAbbrev === 'ANA' ? { ...row, goalsFor: 45 } : row,
      ),
      providers: [meta, puckMeta],
    });
    renderCard(source);

    expect(await screen.findByText(/does not publish the skater Capability/i)).toBeTruthy();
    const switchGroup = screen.getByRole('group', { name: 'Switch to a skater model' });
    expect(within(switchGroup).getByRole('button', { name: 'Puck Nightly' })).toBeTruthy();
    expect(document.querySelector('.finishing-leaders__list')).toBeNull();
  });

  it('shows an informative unavailable state when skater xG values are missing', async () => {
    const base = fixtures();
    const snapshot = {
      ...base.snapshot,
      skaters: [skater(101, 'ANA', 10, undefined), skater(102, 'ANA', 8, undefined)],
    };
    renderCard(dataSource({ snapshot }));

    expect(await screen.findByText(/missing goals or xG values/i)).toBeTruthy();
    expect(document.querySelector('.finishing-leaders__list')).toBeNull();
  });
});
