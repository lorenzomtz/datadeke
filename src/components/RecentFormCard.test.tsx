import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../../public/data/league.json';
import { TeamProvider } from '../context/TeamContext';
import type { LeagueDataSource } from '../lib/leagueData';
import type {
  LeagueIndex,
  ProviderGameRecord,
  ProviderMeta,
  ProviderSnapshot,
  TeamGame,
  TeamPayload,
} from '../types/data';
import RecentFormCard from './RecentFormCard';

const league = leagueJson as unknown as LeagueIndex;
const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'recent-form-model-1',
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

function providerMeta(overrides: Partial<ProviderMeta> = {}): ProviderMeta {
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
): ProviderGameRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    gameId,
    homeTeamAbbrev,
    awayTeamAbbrev,
    xgHome,
    xgAway,
  };
}

function officialGame(
  id: number,
  date: string,
  homeAbbrev: string,
  awayAbbrev: string,
  homeScore: number,
  awayScore: number,
  options: {
    state?: 'OFF' | 'FUT';
    lastPeriodType?: 'REG' | 'OT' | 'SO';
    opponentCommonName?: string;
    opponentPlaceName?: string;
    opponentLogo?: string;
  } = {},
): TeamGame {
  const isHome = homeAbbrev === 'ANA';
  const opponentAbbrev = isHome ? awayAbbrev : homeAbbrev;
  const teamScore = isHome ? homeScore : awayScore;
  const opponentScore = isHome ? awayScore : homeScore;
  const result =
    teamScore > opponentScore ? 'W' : teamScore < opponentScore ? 'L' : 'T';
  const side = (abbrev: string) => ({
    id: abbrev === 'ANA' ? 24 : 99,
    abbrev,
    commonName:
      abbrev === 'ANA'
        ? 'Ducks'
        : abbrev === opponentAbbrev
          ? options.opponentCommonName ?? `${abbrev} Common`
          : `${abbrev} Common`,
    placeName:
      abbrev === 'ANA'
        ? 'Anaheim'
        : abbrev === opponentAbbrev
          ? options.opponentPlaceName ?? `${abbrev} Place`
          : `${abbrev} Place`,
    score: abbrev === homeAbbrev ? homeScore : awayScore,
    logo:
      abbrev === opponentAbbrev && options.opponentLogo
        ? options.opponentLogo
        : null,
    darkLogo: null,
  });
  const lastPeriodType = options.lastPeriodType ?? 'REG';
  return {
    id,
    season: '20262027',
    gameType: 2,
    gameDate: date,
    startTimeUTC: `${date}T02:00:00Z`,
    venue: null,
    neutralSite: false,
    state: options.state ?? 'OFF',
    scheduleState: 'OK',
    homeTeam: side(homeAbbrev),
    awayTeam: side(awayAbbrev),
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
  };
}

function recentGames(): TeamGame[] {
  return [
    officialGame(106, '2026-12-28', 'ANA', 'SEA', 4, 2, { state: 'FUT' }),
    officialGame(105, '2026-12-22', 'ANA', 'VGK', 3, 1, {
      opponentCommonName: 'Golden Knights',
      opponentLogo: 'https://example.test/VGK.svg',
    }),
    officialGame(104, '2026-12-20', 'EDM', 'ANA', 3, 2, {
      opponentCommonName: 'Oilers',
    }),
    officialGame(103, '2026-12-18', 'MIN', 'ANA', 3, 2, {
      lastPeriodType: 'SO',
      opponentCommonName: 'Wild',
    }),
    officialGame(102, '2026-12-16', 'ANA', 'VAN', 4, 2, {
      opponentCommonName: 'Canucks',
    }),
    officialGame(101, '2026-12-13', 'TOR', 'ANA', 3, 4, {
      lastPeriodType: 'OT',
      opponentCommonName: 'Maple Leafs',
    }),
  ];
}

function teamPayload(games = recentGames()): TeamPayload {
  const team = league.teams.find((entry) => entry.abbrev === 'ANA');
  const standings = league.standings.find((entry) => entry.teamAbbrev === 'ANA');
  if (!team || !standings) {
    throw new Error('ANA league data missing');
  }
  return {
    schemaVersion: 1,
    season: league.season,
    generatedAt: META.syncedAt,
    snapshotDate: '2026-12-24',
    team,
    standings,
    roster: [],
    games,
    providers: {},
  };
}

function snapshot(options: { gameLog?: boolean; games?: ProviderGameRecord[] } = {}): ProviderSnapshot {
  return {
    schemaVersion: 1,
    season: league.season,
    providerId: 'moneypuck',
    modelVersion: META.modelVersion,
    syncedAt: META.syncedAt,
    capabilities: { ...CAPABILITIES, gameLog: options.gameLog ?? true },
    attribution: { ...META.attribution },
    teams: [],
    games: options.games ?? [
      providerGame(101, 'TOR', 'ANA', 2.7, 3.33),
      providerGame(102, 'ANA', 'VAN', 3.08, 1.01),
      providerGame(103, 'MIN', 'ANA', 2.52, 1.97),
      providerGame(104, 'EDM', 'ANA', 4.02, 4.85),
      providerGame(105, 'ANA', 'VGK', 4.38, 2.77),
    ],
    skaters: [],
    goalies: [],
    shots: [],
  };
}

function dataSource(options: {
  snapshot?: ProviderSnapshot;
  teamPayload?: TeamPayload;
  meta?: ProviderMeta;
  teamError?: Error;
} = {}): LeagueDataSource {
  const meta = options.meta ?? providerMeta();
  const providerSnapshot = options.snapshot ?? snapshot();
  const payload = options.teamPayload ?? teamPayload();
  return {
    loadLeague: async () => ({
      ...league,
      providers: [meta, ...league.providers.filter((provider) => provider.providerId !== 'moneypuck')],
    }),
    loadProvider: async () => providerSnapshot,
    loadTeam: async () => {
      if (options.teamError) {
        throw options.teamError;
      }
      return payload;
    },
  };
}

function renderCard(source: LeagueDataSource) {
  return render(
    <TeamProvider dataSource={source} activeModelId="moneypuck">
      <RecentFormCard />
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

describe('RecentFormCard', () => {
  it('renders the last five games newest first with record chip, scores, xG, and standings footer', async () => {
    renderCard(dataSource());

    expect(await screen.findByRole('heading', { level: 2, name: 'Recent form' })).toBeTruthy();
    expect(await screen.findByText('Last 5 · 3-1-1')).toBeTruthy();
    const list = await screen.findByRole('list', {
      name: 'Last five completed games for Anaheim Ducks',
    });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(5);

    const first = rows[0];
    expect(within(first).getByText('W')).toBeTruthy();
    expect(within(first).getByText('Dec 22, 2026')).toBeTruthy();
    expect(within(first).getByText('vs')).toBeTruthy();
    expect(within(first).getByText('Golden Knights')).toBeTruthy();
    expect(within(first).getByRole('img', { name: 'Golden Knights logo' })).toBeTruthy();
    expect(within(first).getByText('3–1')).toBeTruthy();
    expect(within(first).getByText('xGF 4.38')).toBeTruthy();
    expect(within(first).getByText('xGA 2.77')).toBeTruthy();

    const second = rows[1];
    expect(within(second).getByText('L')).toBeTruthy();
    expect(within(second).getByText('@')).toBeTruthy();
    expect(within(second).getByText('Oilers')).toBeTruthy();
    expect(within(second).getByText('2–3')).toBeTruthy();
    expect(within(second).getByText('xGF 4.85')).toBeTruthy();
    expect(within(second).getByText('xGA 4.02')).toBeTruthy();

    const third = rows[2];
    expect(within(third).getByText('OTL')).toBeTruthy();
    expect(within(third).getByText('Wild')).toBeTruthy();
    expect(within(third).getByText('2–3')).toBeTruthy();

    const footer = screen.getByLabelText('Recent form standings for Anaheim Ducks');
    expect(within(footer).getByText('Current streak')).toBeTruthy();
    expect(within(footer).getByText('W1')).toBeTruthy();
    expect(within(footer).getByText('Last 10')).toBeTruthy();
    expect(within(footer).getByText('6-3-1')).toBeTruthy();
    expect(within(footer).getByText('Division rank')).toBeTruthy();
    expect(within(footer).getByText('4th in Pacific')).toBeTruthy();

    expect(
      screen.getByText(
        /Official results, dates, and standings: NHL snapshot · 2026-12-24\. xGF–xGA: active model game log\./,
      ),
    ).toBeTruthy();
    expect(
      screen.getAllByRole('link', { name: 'xG data: MoneyPuck.com' }).length,
    ).toBeGreaterThan(0);
  });

  it('keeps scores and results and shows a note when active-model xG is unavailable', async () => {
    const meta = providerMeta({
      capabilities: { ...CAPABILITIES, gameLog: false },
    });
    renderCard(
      dataSource({
        meta,
        snapshot: snapshot({ gameLog: false, games: [] }),
      }),
    );

    const list = await screen.findByRole('list', {
      name: 'Last five completed games for Anaheim Ducks',
    });
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    expect(within(list).getByText('3–1')).toBeTruthy();
    expect(within(list).getAllByText('xG unavailable')).toHaveLength(5);

    const alert = screen.getByRole('status');
    expect(within(alert).getByText('xG unavailable for this model')).toBeTruthy();
    expect(within(alert).getByText(/gameLog capability unavailable/i)).toBeTruthy();
    expect(within(alert).getByText(/Official results and scores are still shown/i)).toBeTruthy();
    expect(
      within(alert).getByRole('link', { name: 'View supported models' }).getAttribute('href'),
    ).toBe('#/models');
    expect(screen.getByText(/xG unavailable for this model\./)).toBeTruthy();
    expect(screen.queryByText(/xGF /)).toBeNull();
    expect(screen.queryByText('0.00')).toBeNull();
  });

  it('shows a partial-xG notice when one recent game lacks game-log values', async () => {
    const partial = snapshot().games.filter((game) => game.gameId !== 103);
    renderCard(dataSource({ snapshot: snapshot({ games: partial }) }));

    const list = await screen.findByRole('list', {
      name: 'Last five completed games for Anaheim Ducks',
    });
    const rows = within(list).getAllByRole('listitem');
    expect(within(rows[2]).getByText('xG unavailable')).toBeTruthy();
    expect(within(rows[0]).getByText('xGF 4.38')).toBeTruthy();
    const alert = screen.getByRole('status');
    expect(within(alert).getByText('xG unavailable for some games')).toBeTruthy();
  });

  it('shows an error state with retry when team results fail to load', async () => {
    renderCard(dataSource({ teamError: new Error('Schedule endpoint unavailable') }));

    expect(await screen.findByText('Schedule endpoint unavailable')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry game results' })).toBeTruthy();
  });

  it('shows an unavailable state when the team has no completed games', async () => {
    renderCard(
      dataSource({
        teamPayload: teamPayload([
          officialGame(106, '2026-12-28', 'ANA', 'SEA', 4, 2, { state: 'FUT' }),
        ]),
      }),
    );

    expect(
      await screen.findByText('No completed games are available for ANA.'),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'View supported models' })).toBeTruthy();
  });
});
