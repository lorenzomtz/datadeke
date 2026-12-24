import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../../public/data/league.json';
import { TeamProvider } from '../context/TeamContext';
import type { LeagueDataSource } from '../lib/leagueData';
import type {
  GoalieSeason,
  LeagueIndex,
  PlayerPayload,
  PlayerRef,
  ProviderMeta,
  ProviderPlayerRecord,
  ProviderSnapshot,
  Shot,
  TeamPayload,
} from '../types/data';
import GoaltendingCard from './GoaltendingCard';

const league = leagueJson as unknown as LeagueIndex;
const META = {
  providerId: 'moneypuck' as const,
  modelVersion: 'goalie-model-1',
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

function providerMeta(
  providerId: 'moneypuck' | 'pucknightly',
  overrides: Partial<ProviderMeta> = {},
): ProviderMeta {
  const base = league.providers.find((provider) => provider.providerId === providerId);
  if (!base) {
    throw new Error(`${providerId} metadata missing`);
  }
  return {
    ...base,
    providerId,
    capabilities: { ...CAPABILITIES },
    modelVersion: META.modelVersion,
    syncedAt: META.syncedAt,
    ...overrides,
  };
}

function goalieRef(playerId: number, name: string, sweaterNumber: number): PlayerRef {
  return {
    playerId,
    name,
    initials: name
      .split(' ')
      .map((part) => part[0])
      .join(''),
    teamAbbrev: 'ANA',
    sweaterNumber,
    positionCode: 'G',
    positionGroup: 'goalie',
    headshotUrl: null,
    active: true,
    href: `players/${playerId}.json`,
  };
}

function goalieSeason(overrides: Partial<GoalieSeason> = {}): GoalieSeason {
  return {
    playerId: 1,
    teamAbbrev: 'ANA',
    season: '20262027',
    gameType: 2,
    gamesPlayed: 19,
    gamesStarted: 18,
    wins: 6,
    losses: 10,
    overtimeLosses: 1,
    goalsAgainstAverage: 4.001062,
    savePercentage: 0.848416,
    shotsAgainst: 442,
    saves: 375,
    goalsAgainst: 67,
    shutouts: 0,
    goals: 0,
    assists: 2,
    points: 2,
    penaltyMinutes: 0,
    timeOnIce: 60284,
    ...overrides,
  };
}

function goalieRecord(
  playerId: number,
  overrides: Partial<ProviderPlayerRecord> = {},
): ProviderPlayerRecord {
  return {
    ...META,
    attribution: { ...META.attribution },
    playerId,
    teamAbbrev: 'ANA',
    xg: 54.1,
    goals: 67,
    ...overrides,
  };
}

function shot(overrides: Partial<Shot> = {}): Shot {
  return {
    ...META,
    attribution: { ...META.attribution },
    gameId: 2026020001,
    teamAbbrev: 'ANA',
    playerId: 101,
    xg: 0.25,
    goal: false,
    goalieId: 1,
    goalieInNet: true,
    ...overrides,
  };
}

function snapshot(overrides: Partial<ProviderSnapshot> = {}): ProviderSnapshot {
  return {
    schemaVersion: 1,
    season: league.season,
    providerId: 'moneypuck',
    modelVersion: META.modelVersion,
    syncedAt: META.syncedAt,
    capabilities: { ...CAPABILITIES },
    attribution: { ...META.attribution },
    teams: [],
    games: [],
    skaters: [],
    goalies: [
      goalieRecord(1, { xg: 54.1, goals: 67 }),
      goalieRecord(2, { xgAgainst: 39.69, xg: 39.62, goals: 44 }),
    ],
    shots: [
      shot({ goalieId: 1, xg: 0.4, goal: true }),
      shot({ goalieId: 1, xg: 0.1, goal: false }),
      shot({ goalieId: 2, xg: 0.3, goal: false }),
    ],
    ...overrides,
  };
}

const team = league.teams.find((entry) => entry.abbrev === 'ANA');
const standing = league.standings.find((entry) => entry.teamAbbrev === 'ANA');

function teamPayload(overrides: Partial<TeamPayload> = {}): TeamPayload {
  if (!team || !standing) {
    throw new Error('ANA league data missing');
  }
  const roster = [
    goalieRef(1, 'Lukas Dostal', 1),
    goalieRef(2, 'Ville Husso', 33),
    goalieRef(3, 'Laurent Brossoit', 35),
  ];
  return {
    schemaVersion: 1,
    season: league.season,
    generatedAt: META.syncedAt,
    snapshotDate: league.snapshotDate,
    team,
    standings: standing,
    roster,
    games: [],
    providers: {},
    ...overrides,
  };
}

function playerPayload(playerId: number, seasonStats: GoalieSeason | null): PlayerPayload {
  const roster = teamPayload().roster;
  const ref = roster.find((entry) => entry.playerId === playerId);
  if (!ref) {
    throw new Error(`Unknown player ${playerId}`);
  }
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
      teamAbbrev: 'ANA',
      sweaterNumber: ref.sweaterNumber,
      positionCode: ref.positionCode,
      positionGroup: 'goalie',
      shootsCatches: null,
      birthDate: null,
      birthCity: null,
      birthCountry: null,
      heightInInches: null,
      weightInPounds: null,
      headshotUrl: null,
      active: true,
      seasonStats,
    },
    team: {
      id: team!.id,
      abbrev: 'ANA',
      name: team!.name,
      commonName: team!.commonName,
      colors: team!.colors,
      logos: team!.logos,
    },
    providers: {},
  };
}

function dataSource(options: {
  snapshot?: ProviderSnapshot;
  puckSnapshot?: ProviderSnapshot;
  teamPayload?: TeamPayload;
  playerPayloads?: ReadonlyMap<number, PlayerPayload | null>;
  meta?: ProviderMeta;
  puckMeta?: ProviderMeta;
  teamError?: Error;
  playerErrorId?: number;
} = {}): LeagueDataSource {
  const mpMeta = options.meta ?? providerMeta('moneypuck');
  const pnMeta =
    options.puckMeta ??
    providerMeta('pucknightly', {
      name: 'Puck Nightly',
      href: 'providers/pucknightly.json',
      attribution: { text: 'Source: Puck Nightly (pucknightly.com)', url: 'https://pucknightly.com/' },
    });
  const mpSnapshot = options.snapshot ?? snapshot();
  const pnSnapshot =
    options.puckSnapshot ??
    snapshot({
      providerId: 'pucknightly',
      modelVersion: 'nightly-1',
      syncedAt: META.syncedAt,
      goalies: [
        goalieRecord(1, { xgAgainst: 53.05, xg: 53.05, goals: 67, gsax: -13.95 }),
        goalieRecord(2, { xgAgainst: 39.66, xg: 39.66, goals: 43, gsax: -3.34 }),
      ],
    });
  const defaultTeam = options.teamPayload ?? teamPayload();
  const defaultPlayers = new Map<number, PlayerPayload | null>([
    [1, playerPayload(1, goalieSeason())],
    [
      2,
      playerPayload(
        2,
        goalieSeason({
          playerId: 2,
          gamesPlayed: 16,
          goalsAgainstAverage: 3.083235,
          savePercentage: 0.874636,
          goalsAgainst: 43,
          saves: 300,
          shotsAgainst: 343,
          timeOnIce: 50234,
        }),
      ),
    ],
    [
      3,
      playerPayload(
        3,
        goalieSeason({
          playerId: 3,
          gamesPlayed: 8,
          goalsAgainstAverage: 3.284441,
          savePercentage: 0.87,
          goalsAgainst: 26,
          saves: 174,
          shotsAgainst: 200,
          shutouts: 1,
          timeOnIce: 28498,
        }),
      ),
    ],
  ]);
  const players = options.playerPayloads ?? defaultPlayers;

  return {
    loadLeague: async () => ({
      ...league,
      providers: [mpMeta, pnMeta],
    }),
    loadProvider: async (meta) =>
      meta.providerId === 'pucknightly' ? pnSnapshot : mpSnapshot,
    loadTeam: async () => {
      if (options.teamError) {
        throw options.teamError;
      }
      return defaultTeam;
    },
    loadPlayer: async (playerId) => {
      if (options.playerErrorId === playerId) {
        throw new Error('Player stats endpoint unavailable');
      }
      const payload = players.get(playerId);
      if (!payload) {
        throw new Error(`Player ${playerId} unavailable`);
      }
      return payload;
    },
  };
}

function renderCard(source: LeagueDataSource, activeModelId = 'moneypuck') {
  return render(
    <TeamProvider dataSource={source} activeModelId={activeModelId}>
      <GoaltendingCard />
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

describe('GoaltendingCard', () => {
  it('renders starter and backup rows with derived GSAx, xGA faced, official stats, and notes', async () => {
    renderCard(dataSource());

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Goaltending (GSAx)' }),
    ).toBeTruthy();
    const list = await screen.findByRole('list', { name: 'Goaltenders for Anaheim Ducks' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);

    const dostal = rows[0];
    expect(within(dostal).getByRole('heading', { level: 3, name: 'Lukas Dostal' })).toBeTruthy();
    expect(within(dostal).getByText('Starter')).toBeTruthy();
    expect(within(dostal).getByText('#1 · 19 GP')).toBeTruthy();
    expect(within(dostal).getByText('GSAx')).toBeTruthy();
    expect(within(dostal).getByText('-0.50')).toBeTruthy();
    expect(
      within(dostal).getByText(/DataDeke derived · xG allowed − goals allowed/i),
    ).toBeTruthy();
    expect(within(dostal).getByText('xGA faced')).toBeTruthy();
    expect(within(dostal).getByText('54.1')).toBeTruthy();
    const officialStats = within(dostal).getByLabelText('Official NHL stats for Lukas Dostal');
    expect(within(officialStats).getByText('GAA')).toBeTruthy();
    expect(within(officialStats).getByText('4.00')).toBeTruthy();
    expect(within(officialStats).getByText('SV%')).toBeTruthy();
    expect(within(officialStats).getByText('84.8%')).toBeTruthy();
    expect(within(officialStats).getByText('Goals allowed')).toBeTruthy();
    expect(within(officialStats).getByText('67')).toBeTruthy();
    expect(within(officialStats).getByText('Saves')).toBeTruthy();
    expect(within(officialStats).getByText('375')).toBeTruthy();
    expect(within(officialStats).getByText('Shutouts')).toBeTruthy();
    expect(within(officialStats).getByText('0')).toBeTruthy();

    const husso = rows[1];
    expect(within(husso).getByRole('heading', { level: 3, name: 'Ville Husso' })).toBeTruthy();
    expect(within(husso).getByText('Backup')).toBeTruthy();
    expect(within(husso).getByText('#33 · 16 GP')).toBeTruthy();
    expect(within(husso).getByText('+0.30')).toBeTruthy();
    expect(within(husso).getByText('39.7')).toBeTruthy();

    expect(
      screen.getByText(/Showing the top 2 of 3 active roster goalies by games played/i),
    ).toBeTruthy();
    expect(screen.getByText(/positive is good; negative is below expected/i)).toBeTruthy();
    expect(
      screen.getByText(/gsax, goalsSavedAboveExpected, gsaa fields; DataDeke derived values use/i),
    ).toBeTruthy();
    expect(screen.getByText(/Traditional stats \(GP, GAA, SV%/i)).toBeTruthy();
    expect(
      screen.getAllByRole('link', { name: 'xG data: MoneyPuck.com' }).length,
    ).toBeGreaterThan(0);
  });

  it('updates GSAx and xGA faced when the active model changes to a provider-published source', async () => {
    const source = dataSource();
    const view = renderCard(source, 'moneypuck');

    const list = await screen.findByRole('list', { name: 'Goaltenders for Anaheim Ducks' });
    const dostal = within(list).getAllByRole('listitem')[0];
    expect(within(dostal).getByText('-0.50')).toBeTruthy();

    view.rerender(
      <TeamProvider dataSource={source} activeModelId="pucknightly">
        <GoaltendingCard />
      </TeamProvider>,
    );

    const updatedList = await screen.findByRole('list', {
      name: 'Goaltenders for Anaheim Ducks',
    });
    const updatedDostal = within(updatedList).getAllByRole('listitem')[0];
    expect(await within(updatedDostal).findByText('-13.95')).toBeTruthy();
    expect(within(updatedDostal).getByText('Provider-published GSAx')).toBeTruthy();
    expect(within(updatedDostal).getByText('53.0')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Source: Puck Nightly (pucknightly.com)' }),
    ).toBeTruthy();
  });

  it('shows unavailable labels without zero-filling when GSAx or official stats are missing', async () => {
    const aggregateSnapshot = snapshot({
      capabilities: { ...CAPABILITIES, shotLevel: false, periodSplits: false },
      goalies: [goalieRecord(1, { xgAgainst: 23.1, xg: 23.1, goals: 26 })],
      shots: [],
    });
    const players = new Map<number, PlayerPayload | null>([
      [1, playerPayload(1, null)],
      [2, playerPayload(2, null)],
      [3, playerPayload(3, null)],
    ]);
    const team = teamPayload({ roster: [goalieRef(1, 'Laurent Brossoit', 35)] });
    renderCard(
      dataSource({
        meta: providerMeta('moneypuck', {
          capabilities: { ...CAPABILITIES, shotLevel: false, periodSplits: false },
        }),
        snapshot: aggregateSnapshot,
        teamPayload: team,
        playerPayloads: players,
      }),
    );

    const list = await screen.findByRole('list', { name: 'Goaltenders for Anaheim Ducks' });
    const row = within(list).getAllByRole('listitem')[0];
    expect(within(row).getByText('Laurent Brossoit')).toBeTruthy();
    expect(within(row).getByText('23.1')).toBeTruthy();
    expect(within(row).getByText('GSAx unavailable')).toBeTruthy();
    expect(
      within(row).getByText(/publishes neither a GSAx\/GSAA field nor shot-level xG/i),
    ).toBeTruthy();
    expect(within(row).getAllByText('Unavailable').length).toBeGreaterThanOrEqual(6);
    expect(row.textContent).toContain('GP unavailable');
    expect(within(row).queryByText('0')).toBeNull();
  });

  it('shows a goalie capability notice with a supported-model switch', async () => {
    const meta = providerMeta('moneypuck', {
      capabilities: { ...CAPABILITIES, goalie: false },
    });
    renderCard(
      dataSource({
        meta,
        snapshot: snapshot({
          capabilities: { ...CAPABILITIES, goalie: false },
          goalies: [],
        }),
      }),
    );

    expect(await screen.findByText(/does not publish the goalie Capability/i)).toBeTruthy();
    expect(
      screen.getByRole('group', { name: 'Switch to a goalie model' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Puck Nightly' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Goaltending (GSAx)' })).toBeTruthy();
    expect(screen.queryByRole('list', { name: /Goaltenders for/ })).toBeNull();
  });

  it('shows an error state with retry when the official roster fails to load', async () => {
    renderCard(dataSource({ teamError: new Error('Roster endpoint unavailable') }));

    expect(await screen.findByText('Goalie roster unavailable')).toBeTruthy();
    expect(screen.getByText('Roster endpoint unavailable')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry goalie roster' })).toBeTruthy();
  });

  it('shows an error state with retry when official goalie stats fail to load', async () => {
    renderCard(dataSource({ playerErrorId: 1 }));

    expect(await screen.findByText('Goalie roster unavailable')).toBeTruthy();
    expect(
      screen.getByText(
        'Official stats for Lukas Dostal could not be loaded: Player stats endpoint unavailable',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry goalie roster' })).toBeTruthy();
  });
});
