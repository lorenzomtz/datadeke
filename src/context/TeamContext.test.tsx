import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import leagueJson from '../fixtures/league.json';
import type {
  LeagueIndex,
  PlayerPayload,
  ProviderMeta,
  ProviderSnapshot,
  ProviderTeamRecord,
  TeamPayload,
} from '../types/data';
import type { LeagueDataSource } from '../lib/leagueData';
import { TEAM_STORAGE_KEY } from '../lib/teamSelection';
import {
  ACTIVE_MODEL_STORAGE_KEY,
  TeamProvider,
  useTeamContext,
  useTeamScopedState,
} from './TeamContext';

const baseLeague = leagueJson as unknown as LeagueIndex;

const moneypuckMeta: ProviderMeta = {
  providerId: 'moneypuck',
  name: 'MoneyPuck',
  status: 'available',
  reason: null,
  modelVersion: 'money-model-1',
  syncedAt: '2026-12-22T12:00:00.000Z',
  capabilities: {
    shotLevel: true,
    team: true,
    skater: true,
    goalie: true,
    gameLog: true,
    situation: true,
    periodSplits: true,
  },
  attribution: { text: 'xG data: MoneyPuck.com', url: 'https://moneypuck.com/' },
  href: 'providers/moneypuck.json',
};

const pucknightlyMeta: ProviderMeta = {
  ...moneypuckMeta,
  providerId: 'pucknightly',
  name: 'Puck Nightly',
  modelVersion: 'nightly-model-2',
  attribution: { text: 'Source: Puck Nightly (pucknightly.com)', url: 'https://pucknightly.com/' },
  href: 'providers/pucknightly.json',
};

function teamRecord(
  meta: ProviderMeta,
  teamAbbrev: string,
  xgFor: number,
  xgAgainst: number,
): ProviderTeamRecord {
  return {
    providerId: meta.providerId,
    modelVersion: meta.modelVersion ?? 'unknown',
    syncedAt: meta.syncedAt ?? '2026-12-22T12:00:00.000Z',
    attribution: meta.attribution,
    teamAbbrev,
    xgFor,
    xgAgainst,
  };
}

function snapshotFor(meta: ProviderMeta, records: ProviderTeamRecord[]): ProviderSnapshot {
  return {
    schemaVersion: 1,
    season: baseLeague.season,
    providerId: meta.providerId,
    modelVersion: meta.modelVersion ?? 'unknown',
    syncedAt: meta.syncedAt ?? '2026-12-22T12:00:00.000Z',
    capabilities: meta.capabilities!,
    attribution: meta.attribution,
    teams: records,
    games: [],
    skaters: [],
    goalies: [],
    shots: [],
  };
}

const leagueWithProviders: LeagueIndex = {
  ...baseLeague,
  providers: [moneypuckMeta, pucknightlyMeta],
};

const snapshots = {
  moneypuck: snapshotFor(moneypuckMeta, [teamRecord(moneypuckMeta, 'EDM', 60, 40)]),
  pucknightly: snapshotFor(pucknightlyMeta, [teamRecord(pucknightlyMeta, 'EDM', 30, 70)]),
};

function createDataSource(overrides: Partial<LeagueDataSource> = {}): LeagueDataSource {
  return {
    loadLeague: vi.fn(async () => leagueWithProviders),
    loadProvider: vi.fn(async (meta: ProviderMeta) => snapshots[meta.providerId as keyof typeof snapshots]),
    ...overrides,
  };
}

function wrapperFor(
  source: LeagueDataSource,
  activeModelId?: string | null,
): ({ children }: { children: ReactNode }) => ReactNode {
  return function Wrapper({ children }) {
    return (
      <TeamProvider dataSource={source} activeModelId={activeModelId}>
        {children}
      </TeamProvider>
    );
  };
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('TeamProvider', () => {
  it('loads all 32 teams, groups them, and selects a persisted default', async () => {
    const source = createDataSource();
    const { result } = renderHook(() => useTeamContext(), { wrapper: wrapperFor(source) });

    expect(result.current.leagueStatus).toBe('loading');
    await waitFor(() => expect(result.current.leagueStatus).toBe('ready'));

    expect(source.loadLeague).toHaveBeenCalledTimes(1);
    expect(result.current.directory?.teams).toHaveLength(32);
    await waitFor(() => expect(result.current.activeModelStatus).toBe('ready'));
    expect(result.current.directory?.activeModel?.valuesAvailable).toBe(true);
    expect(result.current.directory?.groups).toHaveLength(4);
    expect(result.current.selectedTeamAbbrev).toBe('ANA');
    expect(result.current.selectedTeam?.team.name).toBe('Anaheim Ducks');
    expect(result.current.directory?.snapshotDate).toBe(baseLeague.snapshotDate);
    await waitFor(() => {
      const params = new URLSearchParams(window.location.search);
      expect(params.get('team')).toBe('ANA');
      expect(params.get('model')).toBe('moneypuck');
    });
    expect(window.localStorage.getItem(TEAM_STORAGE_KEY)).toBe('ANA');
    expect(window.localStorage.getItem(ACTIVE_MODEL_STORAGE_KEY)).toBe('moneypuck');
  });

  it('restores selection from URL query over localStorage and persists on change', async () => {
    window.localStorage.setItem(TEAM_STORAGE_KEY, 'TOR');
    window.history.replaceState(null, '', '/?team=EDM#/shot-lab');
    const source = createDataSource();
    const { result, unmount } = renderHook(() => useTeamContext(), {
      wrapper: wrapperFor(source),
    });

    await waitFor(() => expect(result.current.leagueStatus).toBe('ready'));
    expect(result.current.selectedTeamAbbrev).toBe('EDM');
    expect(window.localStorage.getItem(TEAM_STORAGE_KEY)).toBe('EDM');

    act(() => result.current.selectTeam('PIT'));
    expect(result.current.selectedTeamAbbrev).toBe('PIT');
    expect(result.current.selectedTeam?.team.name).toBe('Pittsburgh Penguins');
    expect(new URLSearchParams(window.location.search).get('team')).toBe('PIT');
    expect(new URLSearchParams(window.location.search).get('model')).toBe('moneypuck');
    expect(window.location.hash).toBe('#/shot-lab');
    expect(window.localStorage.getItem(TEAM_STORAGE_KEY)).toBe('PIT');

    unmount();
    const reloaded = renderHook(() => useTeamContext(), { wrapper: wrapperFor(source) });
    await waitFor(() => expect(reloaded.result.current.leagueStatus).toBe('ready'));
    expect(reloaded.result.current.selectedTeamAbbrev).toBe('PIT');
  });

  it('resets player selection and team-scoped state when the team changes', async () => {
    const source = createDataSource();
    const { result } = renderHook(
      () => ({
        team: useTeamContext(),
        filter: useTeamScopedState('default-filter'),
        player: useTeamScopedState<number | null>(null),
      }),
      { wrapper: wrapperFor(source) },
    );

    await waitFor(() => expect(result.current.team.leagueStatus).toBe('ready'));
    act(() => {
      result.current.team.setSelectedPlayerId(8478402);
      result.current.filter[1]('oilers-filter');
      result.current.player[1](8478402);
    });
    expect(result.current.team.selectedPlayerId).toBe(8478402);
    expect(result.current.filter[0]).toBe('oilers-filter');
    expect(result.current.player[0]).toBe(8478402);

    act(() => result.current.team.selectTeam('EDM'));
    expect(result.current.team.selectedPlayerId).toBeNull();
    expect(result.current.filter[0]).toBe('default-filter');
    expect(result.current.player[0]).toBeNull();
    expect(result.current.team.teamChangeVersion).toBeGreaterThan(0);
  });

  it('loads active-model xG shares and updates when the active model changes or is missing', async () => {
    const source = createDataSource();
    let model: string | null = 'moneypuck';
    function Wrapper({ children }: { children: ReactNode }) {
      return (
        <TeamProvider dataSource={source} activeModelId={model}>
          {children}
        </TeamProvider>
      );
    }
    const { result, rerender } = renderHook(() => useTeamContext(), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.activeModelStatus).toBe('ready'));
    expect(result.current.activeModel).toMatchObject({
      providerId: 'moneypuck',
      modelVersion: 'money-model-1',
      valuesAvailable: true,
    });
    expect(
      result.current.directory?.teams.find((entry) => entry.team.abbrev === 'EDM')?.xgShare,
    ).toBe(0.6);

    model = 'pucknightly';
    rerender();
    await waitFor(() =>
      expect(result.current.activeModel?.providerId).toBe('pucknightly'),
    );
    await waitFor(() => expect(result.current.activeModelStatus).toBe('ready'));
    expect(result.current.activeModel?.modelVersion).toBe('nightly-model-2');
    expect(
      result.current.directory?.teams.find((entry) => entry.team.abbrev === 'EDM')?.xgShare,
    ).toBe(0.3);

    model = null;
    rerender();
    await waitFor(() => expect(result.current.activeModelStatus).toBe('unavailable'));
    expect(result.current.activeModel).toBeNull();
    expect(
      result.current.directory?.teams.find((entry) => entry.team.abbrev === 'EDM')?.xgShare,
    ).toBeNull();

    model = 'missing-provider';
    rerender();
    await waitFor(() => expect(result.current.activeModelStatus).toBe('unavailable'));
    expect(result.current.activeModel).toBeNull();
  });

  it('resolves the active model from the URL query or stored preference before the default', async () => {
    window.history.replaceState(null, '', '/?team=ANA&model=pucknightly#/overview');
    const source = createDataSource();
    const queried = renderHook(() => useTeamContext(), { wrapper: wrapperFor(source) });

    await waitFor(() => expect(queried.result.current.leagueStatus).toBe('ready'));
    await waitFor(() => expect(queried.result.current.activeModel?.providerId).toBe('pucknightly'));
    expect(
      queried.result.current.directory?.teams.find((entry) => entry.team.abbrev === 'EDM')?.xgShare,
    ).toBe(0.3);
    queried.unmount();

    window.history.replaceState(null, '', '/?team=ANA#/overview');
    window.localStorage.setItem(ACTIVE_MODEL_STORAGE_KEY, 'moneypuck');
    const stored = renderHook(() => useTeamContext(), { wrapper: wrapperFor(source) });
    await waitFor(() => expect(stored.result.current.activeModel?.providerId).toBe('moneypuck'));
    await waitFor(() => expect(stored.result.current.activeModelStatus).toBe('ready'));
  });

  it('does not fetch provider data for a model without team capability', async () => {
    const noTeamMeta: ProviderMeta = {
      ...moneypuckMeta,
      capabilities: { ...moneypuckMeta.capabilities!, team: false },
    };
    const source = createDataSource({
      loadLeague: vi.fn(async () => ({ ...leagueWithProviders, providers: [noTeamMeta] })),
    });
    const { result } = renderHook(() => useTeamContext(), {
      wrapper: wrapperFor(source, 'moneypuck'),
    });

    await waitFor(() => expect(result.current.leagueStatus).toBe('ready'));
    await waitFor(() => expect(result.current.activeModelStatus).toBe('unavailable'));
    expect(source.loadProvider).not.toHaveBeenCalled();
    expect(result.current.directory?.activeModel?.valuesAvailable).toBe(false);
    expect(result.current.activeModel).toMatchObject({
      providerId: 'moneypuck',
      supportsTeamXg: false,
      valuesAvailable: false,
    });
    expect(
      result.current.directory?.teams.find((entry) => entry.team.abbrev === 'EDM')?.xgShare,
    ).toBeNull();
  });

  it('surfaces league load errors and can retry', async () => {
    const loadLeague = vi
      .fn<LeagueDataSource['loadLeague']>()
      .mockRejectedValueOnce(new Error('snapshot offline'))
      .mockResolvedValueOnce(leagueWithProviders);
    const source = createDataSource({ loadLeague });
    const { result } = renderHook(() => useTeamContext(), { wrapper: wrapperFor(source) });

    await waitFor(() => expect(result.current.leagueStatus).toBe('error'));
    expect(result.current.leagueError).toBe('snapshot offline');

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.leagueStatus).toBe('ready'));
    expect(result.current.selectedTeamAbbrev).toBe('ANA');
  });

  it('persists the selected model in the URL and storage, refreshes xG values, and resets transient state while keeping the team', async () => {
    window.history.replaceState(null, '', '/?team=ANA#/overview');
    const source = createDataSource();
    const { result } = renderHook(
      () => ({
        team: useTeamContext(),
        filter: useTeamScopedState('default-filter'),
      }),
      { wrapper: wrapperFor(source) },
    );

    await waitFor(() => expect(result.current.team.activeModelStatus).toBe('ready'));
    expect(result.current.team.activeModelId).toBe('moneypuck');
    act(() => {
      result.current.team.setSelectedPlayerId(8478402);
      result.current.filter[1]('oilers-filter');
    });

    act(() => {
      expect(result.current.team.selectModel('pucknightly')).toBe(true);
    });

    await waitFor(() => expect(result.current.team.activeModelStatus).toBe('ready'));
    expect(result.current.team.activeModelId).toBe('pucknightly');
    expect(result.current.team.activeModel?.providerId).toBe('pucknightly');
    expect(result.current.team.activeModelOption?.capabilities.shotLevel).toBe(true);
    expect(
      result.current.team.directory?.teams.find((entry) => entry.team.abbrev === 'EDM')?.xgShare,
    ).toBe(0.3);
    expect(result.current.team.selectedTeamAbbrev).toBe('ANA');
    expect(result.current.team.selectedPlayerId).toBeNull();
    expect(result.current.filter[0]).toBe('default-filter');
    expect(window.localStorage.getItem(ACTIVE_MODEL_STORAGE_KEY)).toBe('pucknightly');
    expect(new URLSearchParams(window.location.search).get('team')).toBe('ANA');
    expect(new URLSearchParams(window.location.search).get('model')).toBe('pucknightly');
    expect(window.location.hash).toBe('#/overview');
    expect(result.current.team.modelNotice).toBeNull();
  });

  it('falls back to the configured default with a visible notice for invalid or unconfigured URL models', async () => {
    const oniceMeta: ProviderMeta = {
      ...moneypuckMeta,
      providerId: 'onice',
      name: 'onice.dev',
      status: 'unavailable',
      reason: 'Missing ONICE_API_KEY (or ONICE_API_KEY_FILE).',
      modelVersion: null,
      syncedAt: null,
      capabilities: null,
      attribution: { text: 'Data: onice.dev', url: 'https://onice.dev/' },
      href: null,
    };
    const source = createDataSource({
      loadLeague: vi.fn(async () => ({
        ...leagueWithProviders,
        providers: [moneypuckMeta, oniceMeta],
      })),
    });
    window.history.replaceState(null, '', '/?team=ANA&model=onice#/overview');
    const { result } = renderHook(() => useTeamContext(), { wrapper: wrapperFor(source) });

    await waitFor(() => expect(result.current.activeModelStatus).toBe('ready'));
    expect(result.current.activeModelId).toBe('moneypuck');
    expect(result.current.activeModel?.providerId).toBe('moneypuck');
    expect(result.current.modelNotice).toMatch(/onice\.dev is unconfigured/i);
    expect(result.current.modelNotice).toMatch(/MoneyPuck/);
    expect(
      result.current.modelOptions.find((option) => option.providerId === 'onice'),
    ).toMatchObject({ status: 'unconfigured', selectable: false });
    expect(window.localStorage.getItem(ACTIVE_MODEL_STORAGE_KEY)).toBe('moneypuck');
    expect(new URLSearchParams(window.location.search).get('model')).toBe('moneypuck');
  });

  it('uses the delivered configured default model for fallback when a query value is invalid', async () => {
    const source = createDataSource({
      loadLeague: vi.fn(async () => ({
        ...leagueWithProviders,
        defaultModel: 'pucknightly' as const,
      })),
    });
    window.history.replaceState(null, '', '/?team=ANA&model=missing#/overview');
    const { result } = renderHook(() => useTeamContext(), { wrapper: wrapperFor(source) });

    await waitFor(() => expect(result.current.activeModelStatus).toBe('ready'));
    expect(result.current.activeModelId).toBe('pucknightly');
    expect(result.current.modelNotice).toMatch(/Puck Nightly is now the active model/);
    expect(new URLSearchParams(window.location.search).get('model')).toBe('pucknightly');
    expect(result.current.modelOptions.find((option) => option.providerId === 'pucknightly')?.isDefault).toBe(
      true,
    );
  });

  it('keeps transient selection when retrying the same active model', async () => {
    const source = createDataSource();
    const { result } = renderHook(
      () => ({
        team: useTeamContext(),
        filter: useTeamScopedState('default-filter'),
      }),
      { wrapper: wrapperFor(source) },
    );

    await waitFor(() => expect(result.current.team.activeModelStatus).toBe('ready'));
    const modelVersion = result.current.team.modelChangeVersion;
    act(() => {
      result.current.team.setSelectedPlayerId(8478402);
      result.current.filter[1]('oilers-filter');
    });

    act(() => result.current.team.retry());
    await waitFor(() => expect(result.current.team.leagueStatus).toBe('ready'));
    await waitFor(() => expect(result.current.team.activeModelStatus).toBe('ready'));
    expect(result.current.team.activeModelId).toBe('moneypuck');
    expect(result.current.team.selectedPlayerId).toBe(8478402);
    expect(result.current.filter[0]).toBe('oilers-filter');
    expect(result.current.team.modelChangeVersion).toBe(modelVersion);
  });

  it('surfaces malformed provider snapshot errors and can recover by switching models', async () => {
    const source = createDataSource({
      loadProvider: vi.fn(async (meta: ProviderMeta) => {
        if (meta.providerId === 'moneypuck') {
          throw new Error('The MoneyPuck provider snapshot payload is malformed.');
        }
        return snapshots.pucknightly;
      }),
    });
    window.history.replaceState(null, '', '/?team=ANA&model=moneypuck#/overview');
    const { result } = renderHook(() => useTeamContext(), { wrapper: wrapperFor(source) });

    await waitFor(() => expect(result.current.activeModelStatus).toBe('error'));
    expect(result.current.activeModelError).toMatch(/malformed/i);
    expect(result.current.activeModelId).toBe('moneypuck');

    act(() => {
      expect(result.current.selectModel('pucknightly')).toBe(true);
    });
    await waitFor(() => expect(result.current.activeModelStatus).toBe('ready'));
    expect(result.current.activeModelId).toBe('pucknightly');
    expect(result.current.activeModelError).toBeNull();
  });

  it('aborts an in-flight provider load when switching models before it resolves', async () => {
    let resolveMoneyPuck!: (snapshot: ProviderSnapshot) => void;
    let rejectMoneyPuck!: (error: Error) => void;
    const pendingMoneyPuck = new Promise<ProviderSnapshot>((resolve, reject) => {
      resolveMoneyPuck = resolve;
      rejectMoneyPuck = reject;
    });
    const source = createDataSource({
      loadProvider: vi.fn(async (meta: ProviderMeta, signal?: AbortSignal) => {
        if (meta.providerId === 'moneypuck') {
          signal?.addEventListener('abort', () => rejectMoneyPuck(new Error('aborted')));
          return pendingMoneyPuck;
        }
        return snapshots.pucknightly;
      }),
    });
    const { result } = renderHook(() => useTeamContext(), {
      wrapper: wrapperFor(source, 'moneypuck'),
    });

    await waitFor(() => expect(result.current.activeModelStatus).toBe('loading'));
    let selected = false;
    act(() => {
      selected = result.current.selectModel('pucknightly');
    });
    expect(selected).toBe(true);
    await waitFor(() => expect(result.current.activeModel?.providerId).toBe('pucknightly'));
    await waitFor(() => expect(result.current.activeModelStatus).toBe('ready'));
    expect(result.current.activeModelError).toBeNull();
    resolveMoneyPuck(snapshots.moneypuck);
  });

  it('reports a visible notice when no enabled model is available for a requested selection', async () => {
    const source = createDataSource({
      loadLeague: vi.fn(async () => ({
        ...leagueWithProviders,
        providers: [
          {
            ...moneypuckMeta,
            status: 'unavailable' as const,
            reason: 'Provider adapter is not implemented yet.',
            modelVersion: null,
            syncedAt: null,
            capabilities: null,
            href: null,
          },
        ],
      })),
    });
    window.history.replaceState(null, '', '/?team=ANA&model=moneypuck#/overview');
    const { result } = renderHook(() => useTeamContext(), { wrapper: wrapperFor(source) });

    await waitFor(() => expect(result.current.leagueStatus).toBe('ready'));
    await waitFor(() => expect(result.current.activeModelStatus).toBe('unavailable'));
    expect(result.current.activeModelId).toBeNull();
    expect(result.current.modelNotice).toMatch(/no enabled public model is available/i);
    expect(result.current.modelOptions[0]).toMatchObject({
      providerId: 'moneypuck',
      status: 'unavailable',
      selectable: false,
    });
    expect(new URLSearchParams(window.location.search).get('model')).toBeNull();
  });

  it('loads a team payload and optional player payload through the data source', async () => {
    const teamPayload = {
      schemaVersion: 1,
      season: '20262027',
      generatedAt: '2026-12-22T12:00:00.000Z',
      snapshotDate: '2026-12-21',
      team: baseLeague.teams.find((team) => team.abbrev === 'ANA'),
      standings: baseLeague.standings.find((row) => row.teamAbbrev === 'ANA') ?? null,
      roster: [],
      games: [],
      providers: {},
    } as unknown as TeamPayload;
    const playerPayload = {
      schemaVersion: 1,
      season: '20262027',
      generatedAt: '2026-12-22T12:00:00.000Z',
      snapshotDate: '2026-12-21',
      player: { id: 8478402, name: 'Connor McDavid', teamAbbrev: 'EDM' },
      team: baseLeague.teams.find((team) => team.abbrev === 'EDM'),
      providers: {},
    } as unknown as PlayerPayload;
    const loadTeam = vi.fn(async () => teamPayload);
    const loadPlayer = vi.fn(async () => playerPayload);
    const source = createDataSource({ loadTeam, loadPlayer });
    const { result } = renderHook(() => useTeamContext(), { wrapper: wrapperFor(source) });
    await waitFor(() => expect(result.current.leagueStatus).toBe('ready'));

    await expect(result.current.loadTeamPayload(' ana ')).resolves.toBe(teamPayload);
    expect(loadTeam).toHaveBeenCalledWith('ANA', undefined);
    await expect(result.current.loadPlayerPayload(8478402)).resolves.toBe(playerPayload);
    expect(loadPlayer).toHaveBeenCalledWith(8478402, undefined);

    const unsupported = createDataSource();
    const second = renderHook(() => useTeamContext(), { wrapper: wrapperFor(unsupported) });
    await waitFor(() => expect(second.result.current.leagueStatus).toBe('ready'));
    await expect(second.result.current.loadTeamPayload('ANA')).resolves.toBeNull();
    await expect(second.result.current.loadPlayerPayload(8478402)).resolves.toBeNull();
  });
});
