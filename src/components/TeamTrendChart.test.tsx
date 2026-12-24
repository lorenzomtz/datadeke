import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../../public/data/league.json';
import { TeamProvider } from '../context/TeamContext';
import type { LeagueDataSource } from '../lib/leagueData';
import type {
  LeagueIndex,
  ProviderGameRecord,
  ProviderMeta,
  ProviderSnapshot,
  ProviderTeamRecord,
  TeamGame,
  TeamPayload,
} from '../types/data';
import TeamTrendChart from './TeamTrendChart';

const league = leagueJson as unknown as LeagueIndex;
const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'trend-model-1',
  syncedAt: '2026-12-23T12:00:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
};
const CAPABILITIES = {
  shotLevel: false,
  team: true,
  skater: true,
  goalie: true,
  gameLog: true,
  situation: true,
  periodSplits: true,
};

const TEAM_NAMES: Record<string, { placeName: string; commonName: string }> = {
  ANA: { placeName: 'Anaheim', commonName: 'Ducks' },
  BOS: { placeName: 'Boston', commonName: 'Bruins' },
  TOR: { placeName: 'Toronto', commonName: 'Maple Leafs' },
  EDM: { placeName: 'Edmonton', commonName: 'Oilers' },
  CGY: { placeName: 'Calgary', commonName: 'Flames' },
  WPG: { placeName: 'Winnipeg', commonName: 'Jets' },
  VGK: { placeName: 'Vegas', commonName: 'Golden Knights' },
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

function providerGame(
  gameId: number,
  homeTeamAbbrev: string,
  awayTeamAbbrev: string,
  xgHome: number,
  xgAway: number,
  goalsHome: number,
  goalsAway: number,
): ProviderGameRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    gameId,
    homeTeamAbbrev,
    awayTeamAbbrev,
    xgHome,
    xgAway,
    goalsHome,
    goalsAway,
  };
}

function officialGame(
  id: number,
  gameDate: string,
  homeTeamAbbrev: string,
  awayTeamAbbrev: string,
  teamAbbrev: string,
  homeScore: number,
  awayScore: number,
  lastPeriodType: 'REG' | 'OT' | 'SO' = 'REG',
): TeamGame {
  const isHome = homeTeamAbbrev === teamAbbrev;
  const opponentAbbrev = isHome ? awayTeamAbbrev : homeTeamAbbrev;
  const teamScore = isHome ? homeScore : awayScore;
  const opponentScore = isHome ? awayScore : homeScore;
  const result = teamScore > opponentScore ? 'W' : teamScore < opponentScore ? 'L' : 'T';
  const teamSide = (abbrev: string) => ({
    id: abbrev === 'ANA' ? 24 : 99,
    abbrev,
    commonName: TEAM_NAMES[abbrev]?.commonName ?? 'Opponent',
    placeName: TEAM_NAMES[abbrev]?.placeName ?? 'Test',
    score: abbrev === homeTeamAbbrev ? homeScore : awayScore,
    logo: null,
    darkLogo: null,
  });
  return {
    id,
    season: '20262027',
    gameType: 2,
    gameDate,
    startTimeUTC: `${gameDate}T02:00:00Z`,
    venue: null,
    neutralSite: false,
    state: 'OFF',
    scheduleState: 'OK',
    homeTeam: teamSide(homeTeamAbbrev),
    awayTeam: teamSide(awayTeamAbbrev),
    period: lastPeriodType === 'REG' ? 3 : 4,
    lastPeriodType,
    winningGoalie: null,
    winningGoalScorer: null,
    perspective: {
      isHome,
      opponentAbbrev,
      teamScore,
      opponentScore,
      result,
    },
  } as TeamGame;
}

function fixtures() {
  const record: ProviderTeamRecord = {
    ...META,
    attribution: { ...META.attribution },
    teamAbbrev: 'ANA',
    xgFor: 21,
    xgAgainst: 13,
    goalsFor: 17,
    goalsAgainst: 14,
    gamesPlayed: 6,
    attempts: 120,
  };
  const snapshot: ProviderSnapshot = {
    schemaVersion: 1,
    season: league.season,
    providerId: 'moneypuck',
    modelVersion: META.modelVersion,
    syncedAt: META.syncedAt,
    capabilities: { ...CAPABILITIES },
    attribution: { ...META.attribution },
    teams: [record],
    games: [
      providerGame(1, 'ANA', 'BOS', 1, 3, 2, 1),
      providerGame(2, 'TOR', 'ANA', 1, 2, 2, 3),
      providerGame(3, 'ANA', 'EDM', 3, 2, 1, 4),
      providerGame(4, 'CGY', 'ANA', 0.5, 4, 3, 2),
      providerGame(5, 'ANA', 'WPG', 5, 2.5, 4, 2),
      providerGame(6, 'ANA', 'VGK', 6, 4, 5, 4),
    ],
    skaters: [],
    goalies: [],
    shots: [],
  };
  const officialGames = [
    officialGame(1, '2026-10-01', 'ANA', 'BOS', 'ANA', 2, 1),
    officialGame(2, '2026-10-03', 'TOR', 'ANA', 'ANA', 2, 3),
    officialGame(3, '2026-10-05', 'ANA', 'EDM', 'ANA', 1, 4),
    officialGame(4, '2026-10-07', 'CGY', 'ANA', 'ANA', 3, 2, 'OT'),
    officialGame(5, '2026-10-09', 'ANA', 'WPG', 'ANA', 4, 2),
    officialGame(6, '2026-10-11', 'ANA', 'VGK', 'ANA', 5, 4),
  ];
  const teamPayload: TeamPayload = {
    schemaVersion: 1,
    season: league.season,
    generatedAt: '2026-12-23T12:00:00.000Z',
    snapshotDate: '2026-12-23',
    team: league.teams.find((team) => team.abbrev === 'ANA')!,
    standings: league.standings.find((row) => row.teamAbbrev === 'ANA') ?? null,
    roster: [],
    games: officialGames,
    providers: {},
  };
  return { snapshot, teamPayload };
}

function dataSource(options: {
  meta?: ProviderMeta;
  snapshot?: ProviderSnapshot;
  teamPayload?: TeamPayload;
} = {}): LeagueDataSource {
  const meta = options.meta ?? moneyPuckMeta();
  const fallback = fixtures();
  const snapshot = options.snapshot ?? fallback.snapshot;
  const teamPayload = options.teamPayload ?? fallback.teamPayload;
  return {
    loadLeague: async () => ({
      ...league,
      providers: [meta, ...league.providers.filter((provider) => provider.providerId !== 'moneypuck')],
    }),
    loadProvider: async () => snapshot,
    loadTeam: async () => teamPayload,
  };
}

function renderChart(source: LeagueDataSource = dataSource()) {
  return render(
    <TeamProvider dataSource={source} activeModelId="moneypuck">
      <TeamTrendChart />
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

describe('TeamTrendChart', () => {
  it('renders the rolling five-game Plot chart, footer metrics, attribution, and keyboard tooltip', async () => {
    renderChart();

    expect(await screen.findByRole('heading', { level: 2, name: 'Expected-goals trend' })).toBeTruthy();
    await waitFor(() =>
      expect(
        document.querySelector(
          'svg[aria-label*="Expected-goals trend for Anaheim Ducks: Rolling 5"]',
        ),
      ).not.toBeNull(),
    );
    const rollingChart = document.querySelector(
      'svg[aria-label*="Expected-goals trend for Anaheim Ducks: Rolling 5"]',
    ) as SVGSVGElement;
    expect(rollingChart).toBeTruthy();
    expect(rollingChart.getAttribute('role')).toBe('img');

    const modeGroup = screen.getByRole('group', { name: 'Trend mode' });
    const rollingRadio = within(modeGroup).getByRole('radio', { name: 'Rolling 5' }) as HTMLInputElement;
    const perGameRadio = within(modeGroup).getByRole('radio', { name: 'Per game' }) as HTMLInputElement;
    expect(rollingRadio.checked).toBe(true);
    expect(perGameRadio.checked).toBe(false);

    const summary = screen.getByLabelText('Trend summary');
    expect(within(summary).getByText('Last 5 xGF')).toBeTruthy();
    expect(within(summary).getByText('4.00')).toBeTruthy();
    expect(within(summary).getByText('Last 5 xGA')).toBeTruthy();
    expect(within(summary).getByText('2.00')).toBeTruthy();
    expect(within(summary).getByText('Last 10 xG share')).toBeTruthy();
    expect(within(summary).getByText('62%')).toBeTruthy();
    expect(within(summary).getByText('Attempts / game')).toBeTruthy();
    expect(within(summary).getByText('20.00')).toBeTruthy();
    expect(within(summary).getAllByText('derived')).toHaveLength(4);

    expect(screen.getAllByRole('link', { name: 'xG data: MoneyPuck.com' }).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/model trend-model-1 · synced 2026-12-23/).length).toBeGreaterThan(0);

    const surface = screen.getByRole('group', {
      name: 'Inspect expected-goals trend for Anaheim Ducks',
    });
    expect(surface.getAttribute('tabindex')).toBe('0');
    fireEvent.focus(surface);
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toContain('Oct 11, 2026 · vs Vegas Golden Knights');
    expect(tooltip.textContent).toContain('ResultW');
    expect(tooltip.textContent).toContain('Score5–4');
    expect(tooltip.textContent).toContain('Rolling 5 xGF (derived)4.00');
    expect(tooltip.textContent).toContain('Rolling 5 xGA (derived)2.00');
    expect(surface.textContent).toContain('Oct 11, 2026');

    fireEvent.keyDown(surface, { key: 'ArrowLeft' });
    await waitFor(() => expect(screen.getByRole('tooltip').textContent).toContain('Oct 9, 2026'));
    expect(screen.getByRole('tooltip').textContent).toContain('vs Winnipeg Jets');
    expect(screen.getByRole('tooltip').textContent).toContain('Score4–2');
    expect(screen.getByRole('tooltip').textContent).toContain('Rolling 5 xGF (derived)3.00');
    expect(screen.getByRole('tooltip').textContent).toContain('Rolling 5 xGA (derived)1.80');

    fireEvent.click(perGameRadio);
    await waitFor(() =>
      expect(
        document.querySelector(
          'svg[aria-label*="Expected-goals trend for Anaheim Ducks: Per game"]',
        ),
      ).not.toBeNull(),
    );
    await waitFor(() =>
      expect(screen.getByRole('tooltip').textContent).toContain('Per game xGF (derived)5.00'),
    );
    expect(screen.getByRole('tooltip').textContent).toContain('Per game xGA (derived)2.50');

    fireEvent.keyDown(surface, { key: 'Home' });
    await waitFor(() => expect(screen.getByRole('tooltip').textContent).toContain('Oct 1, 2026'));
    expect(screen.getByRole('tooltip').textContent).toContain('vs Boston Bruins');
    fireEvent.keyDown(surface, { key: 'End' });
    await waitFor(() => expect(screen.getByRole('tooltip').textContent).toContain('Oct 11, 2026'));
  });

  it('shows an unavailable notice with a model-switch CTA when gameLog is missing', async () => {
    const meta = moneyPuckMeta({ capabilities: { ...CAPABILITIES, gameLog: false } });
    const puckMeta = moneyPuckMeta({
      providerId: 'pucknightly',
      name: 'Puck Nightly',
      modelVersion: 'nightly-1',
      attribution: { text: 'Source: Puck Nightly (pucknightly.com)', url: 'https://pucknightly.com/' },
      href: 'providers/pucknightly.json',
    });
    const fallback = fixtures();
    const snapshot = {
      ...fallback.snapshot,
      capabilities: { ...CAPABILITIES, gameLog: false },
    };
    const source = dataSource({ meta, snapshot });
    source.loadLeague = async () => ({
      ...league,
      providers: [meta, puckMeta],
    });
    renderChart(source);

    expect(await screen.findByText(/does not publish the gameLog Capability/i)).toBeTruthy();
    const switchGroup = screen.getByRole('group', { name: 'Switch to a game log model' });
    expect(within(switchGroup).getByRole('button', { name: 'Puck Nightly' })).toBeTruthy();
    expect(document.querySelector('svg[aria-label*="Expected-goals trend for"]')).toBeNull();
  });
});
