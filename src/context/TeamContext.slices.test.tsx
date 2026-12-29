import { renderHook, waitFor } from '@testing-library/react';
import { cleanup } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../fixtures/league.json';
import type { LeagueDataSource } from '../lib/leagueData';
import { useTeamProviderData } from '../hooks/useTeamProviderData';
import type {
  LeagueIndex,
  ProviderMeta,
  ProviderShotsSlice,
  ProviderSnapshot,
  ProviderTeamSlice,
  ProviderTeamsSlice,
} from '../types/data';
import { TeamProvider, useTeamContext } from './TeamContext';

const league = leagueJson as unknown as LeagueIndex;
const moneyPuck = league.providers.find((provider) => provider.providerId === 'moneypuck')!;

const CAPABILITIES = {
  shotLevel: true,
  team: true,
  skater: true,
  goalie: true,
  gameLog: true,
  situation: true,
  periodSplits: true,
};

const META: ProviderMeta = {
  ...moneyPuck,
  status: 'available',
  reason: null,
  capabilities: { ...CAPABILITIES },
  modelVersion: 'money-model-1',
  syncedAt: '2026-12-24T10:46:00.000Z',
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
  href: 'providers/moneypuck/meta.json',
};

const HEADER = {
  schemaVersion: 1 as const,
  season: league.season,
  providerId: 'moneypuck' as const,
  modelVersion: 'money-model-1',
  syncedAt: '2026-12-24T10:46:00.000Z',
  capabilities: { ...CAPABILITIES },
  attribution: { ...META.attribution },
};

const TEAM_RECORDS = league.teams.map((team, index) => ({
  teamAbbrev: team.abbrev,
  xgFor: index === 0 ? 30 : 40,
  xgAgainst: index === 0 ? 20 : 50,
  goalsFor: 3,
  gamesPlayed: 10,
  providerId: 'moneypuck' as const,
  modelVersion: 'money-model-1',
  syncedAt: '2026-12-24T10:46:00.000Z',
  attribution: { ...META.attribution },
}));

function buildSliceSource(): LeagueDataSource {
  const teamsSlice: ProviderTeamsSlice = { ...HEADER, teams: TEAM_RECORDS };
  const teamSlice: ProviderTeamSlice = {
    ...HEADER,
    team: TEAM_RECORDS[0],
    games: [],
    skaters: [],
    goalies: [],
  };
  const shot = (shotId: number, opponentTeamAbbrev: string) => ({
    shotId,
    gameId: 1,
    teamAbbrev: 'ANA',
    opponentTeamAbbrev,
    xg: 0.1,
    providerId: 'moneypuck' as const,
    modelVersion: 'money-model-1',
    syncedAt: '2026-12-24T10:46:00.000Z',
    attribution: { ...META.attribution },
  });
  const forShots: ProviderShotsSlice = { ...HEADER, shots: [shot(1, 'BOS')] };
  const againstShots: ProviderShotsSlice = { ...HEADER, shots: [shot(2, 'ANA')] };

  return {
    loadLeague: async () => ({
      ...league,
      providers: league.providers.map((provider) =>
        provider.providerId === 'moneypuck' ? META : provider,
      ),
    }),
    loadPlayerIndex: vi.fn(async () => null as never),
    loadPlayerStats: vi.fn(async () => null as never),
    loadProviderTeams: vi.fn(async () => teamsSlice),
    loadProviderTeam: vi.fn(async () => teamSlice),
    loadProviderTeamShots: vi.fn(async (_providerId, _teamAbbrev, perspective) =>
      perspective === 'for' ? forShots : againstShots,
    ),
    loadProviderSkaters: vi.fn(async () => ({ ...HEADER, skaters: [] })),
    loadProviderGoalies: vi.fn(async () => ({ ...HEADER, goalies: [] })),
  };
}

function wrapperFor(source: LeagueDataSource) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <TeamProvider dataSource={source} activeModelId="moneypuck">
        {children}
      </TeamProvider>
    );
  };
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/?team=ANA&model=moneypuck');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('TeamProvider slice loading', () => {
  it('builds the team directory from the provider teams slice', async () => {
    const source = buildSliceSource();
    const { result } = renderHook(() => useTeamContext(), {
      wrapper: wrapperFor(source),
    });

    await waitFor(() => expect(result.current.leagueStatus).toBe('ready'));
    await waitFor(() => expect(result.current.activeModelStatus).toBe('ready'));
    expect(source.loadProviderTeams).toHaveBeenCalledWith('moneypuck', expect.anything());
    expect(result.current.directory?.activeModel?.valuesAvailable).toBe(true);
    const ana = result.current.directory?.teams.find((entry) => entry.team.abbrev === 'ANA');
    expect(ana?.xgShare).toBeCloseTo(0.6, 5);
    expect('loadProvider' in source).toBe(false);
  });

  it('composes a scoped ProviderSnapshot from bounded slices without loading full snapshots', async () => {
    const source = buildSliceSource();
    const { result } = renderHook(
      () => ({ context: useTeamContext(), data: useTeamProviderData() }),
      { wrapper: wrapperFor(source) },
    );

    await waitFor(() => expect(result.current.context.activeModelStatus).toBe('ready'));
    await waitFor(() => expect(result.current.data.status).toBe('ready'));
    const snapshot = result.current.data.snapshot as ProviderSnapshot;
    expect(snapshot.providerId).toBe('moneypuck');
    expect(snapshot.teams).toHaveLength(32);
    expect(snapshot.shots.map((shotRecord) => shotRecord.shotId)).toEqual([1, 2]);
    expect(source.loadProviderTeam).toHaveBeenCalledWith(
      'moneypuck',
      'ANA',
      expect.anything(),
    );
    expect(source.loadProviderTeamShots).toHaveBeenCalledWith(
      'moneypuck',
      'ANA',
      'for',
      expect.anything(),
    );
    expect(source.loadProviderTeamShots).toHaveBeenCalledWith(
      'moneypuck',
      'ANA',
      'against',
      expect.anything(),
    );

    const scoped = await result.current.context.loadProviderTeamData('moneypuck', 'ANA');
    expect(scoped.shots).toHaveLength(2);
    expect(source.loadProviderTeam).toHaveBeenCalledTimes(1);
  });
});
