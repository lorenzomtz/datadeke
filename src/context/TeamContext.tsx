import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { createFetchLeagueDataSource, type LeagueDataSource } from '../lib/leagueData';
import {
  buildTeamDirectory,
  selectActiveProviderMeta,
  type TeamDirectory,
  type TeamModelSummary,
  type TeamOption,
} from '../lib/teamDirectory';
import {
  buildModelOptions,
  modelSelectionUrl,
  readQueryModel,
  readStoredActiveModel,
  resolveModelSelection,
  writeStoredActiveModel,
  type ModelOption,
} from '../lib/modelSelection';
import {
  readStoredTeam,
  resolveTeamSelection,
  teamSelectionUrl,
  writeStoredTeam,
} from '../lib/teamSelection';
import type {
  LeagueIndex,
  PlayerIndex,
  PlayerPayload,
  PlayerStatsIndex,
  ProviderId,
  ProviderMeta,
  ProviderSnapshot,
  ProviderTeamRecord,
  TeamPayload,
} from '../types/data';

export { ACTIVE_MODEL_STORAGE_KEY } from '../lib/modelSelection';

export type LeagueLoadingStatus = 'loading' | 'ready' | 'error';
export type ActiveModelStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error';

export interface TeamContextValue {
  leagueStatus: LeagueLoadingStatus;
  leagueError: string | null;
  league: LeagueIndex | null;
  directory: TeamDirectory | null;
  selectedTeamAbbrev: string | null;
  selectedTeam: TeamOption | null;
  selectTeam: (abbrev: string) => void;
  activeModel: TeamModelSummary | null;
  activeModelId: string | null;
  activeModelOption: ModelOption | null;
  activeProviderMeta: ProviderMeta | null;
  activeModelStatus: ActiveModelStatus;
  activeModelError: string | null;
  modelOptions: ModelOption[];
  modelNotice: string | null;
  selectModel: (modelId: string) => boolean;
  loadPlayerIndex: (signal?: AbortSignal) => Promise<PlayerIndex | null>;
  loadPlayerStats: (signal?: AbortSignal) => Promise<PlayerStatsIndex | null>;
  loadTeamPayload: (
    teamAbbrev: string,
    signal?: AbortSignal,
  ) => Promise<TeamPayload | null>;
  loadPlayerPayload: (
    playerId: number,
    signal?: AbortSignal,
  ) => Promise<PlayerPayload | null>;
  loadProviderTeamData: (
    providerId: ProviderId,
    teamAbbrev: string,
    signal?: AbortSignal,
  ) => Promise<ProviderSnapshot>;
  loadProviderSkaterSnapshot: (
    providerId: ProviderId,
    signal?: AbortSignal,
  ) => Promise<ProviderSnapshot>;
  loadProviderComparisonSnapshot: (
    providerId: ProviderId,
    signal?: AbortSignal,
  ) => Promise<ProviderSnapshot>;
  selectedPlayerId: number | null;
  setSelectedPlayerId: Dispatch<SetStateAction<number | null>>;
  teamChangeVersion: number;
  modelChangeVersion: number;
  retry: () => void;
}

const TeamContext = createContext<TeamContextValue | null>(null);

interface TeamProviderProps {
  children: ReactNode;
  dataSource?: LeagueDataSource;
  activeModelId?: string | null;
  storage?: Storage | null;
}

function defaultStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function TeamProvider({
  children,
  dataSource,
  activeModelId,
  storage = defaultStorage(),
}: TeamProviderProps) {
  const fetchSource = useMemo(() => createFetchLeagueDataSource(), []);
  const source = dataSource ?? fetchSource;
  const [reloadVersion, setReloadVersion] = useState(0);
  const [leagueStatus, setLeagueStatus] = useState<LeagueLoadingStatus>('loading');
  const [leagueError, setLeagueError] = useState<string | null>(null);
  const [league, setLeague] = useState<LeagueIndex | null>(null);
  const [selectedTeamAbbrev, setSelectedTeamAbbrev] = useState<string | null>(null);
  const selectedTeamAbbrevRef = useRef<string | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<number | null>(null);
  const [teamChangeVersion, setTeamChangeVersion] = useState(0);
  const [modelChangeVersion, setModelChangeVersion] = useState(0);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(() => {
    if (activeModelId !== undefined) {
      return activeModelId;
    }
    if (typeof window !== 'undefined') {
      const queryModel = readQueryModel(window.location.search);
      if (queryModel) {
        return queryModel;
      }
    }
    return readStoredActiveModel(storage);
  });
  const controlledModelPropRef = useRef<string | null | undefined>(activeModelId);
  if (controlledModelPropRef.current !== activeModelId) {
    controlledModelPropRef.current = activeModelId;
    if (activeModelId !== undefined) {
      setSelectedModelId(activeModelId);
    }
  }
  const controlledModel = activeModelId !== undefined;
  const [activeProviderTeams, setActiveProviderTeams] = useState<ProviderTeamRecord[] | null>(
    null,
  );
  const [activeModelStatus, setActiveModelStatus] = useState<ActiveModelStatus>('idle');
  const [activeModelError, setActiveModelError] = useState<string | null>(null);
  const legacySnapshotsRef = useRef(new Map<ProviderId, ProviderSnapshot>());
  const sliceCachesRef = useRef({
    team: new Map<string, Promise<ProviderSnapshot>>(),
    skaters: new Map<string, Promise<ProviderSnapshot>>(),
    comparison: new Map<string, Promise<ProviderSnapshot>>(),
  });

  useEffect(() => {
    const controller = new AbortController();
    setLeagueStatus('loading');
    setLeagueError(null);

    source
      .loadLeague(controller.signal)
      .then((loadedLeague) => {
        if (controller.signal.aborted) {
          return;
        }
        setLeague(loadedLeague);
        setLeagueStatus('ready');
      })
      .catch((loadError: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setLeague(null);
        setLeagueError(errorMessage(loadError));
        setLeagueStatus('error');
      });

    return () => controller.abort();
  }, [source, reloadVersion]);

  const replaceUrl = useCallback((nextUrl: string) => {
    if (typeof window === 'undefined') {
      return;
    }
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(window.history.state, '', nextUrl);
    }
  }, []);

  const applyTeamSelection = useCallback(
    (abbrev: string) => {
      const normalized = abbrev.trim().toUpperCase();
      if (!normalized || selectedTeamAbbrevRef.current === normalized) {
        return;
      }

      selectedTeamAbbrevRef.current = normalized;
      setSelectedTeamAbbrev(normalized);
      setSelectedPlayerId(null);
      setTeamChangeVersion((version) => version + 1);
      writeStoredTeam(storage, normalized);

      if (typeof window !== 'undefined') {
        replaceUrl(teamSelectionUrl(window.location, normalized));
      }
    },
    [storage, replaceUrl],
  );

  useEffect(() => {
    if (!league) {
      return;
    }
    const selection = resolveTeamSelection(
      league.teams,
      window.location.search,
      readStoredTeam(storage),
    );
    if (selection) {
      applyTeamSelection(selection);
    }
  }, [league, storage, applyTeamSelection]);

  useEffect(() => {
    if (!league) {
      return;
    }
    const handlePopState = () => {
      const selection = resolveTeamSelection(
        league.teams,
        window.location.search,
        readStoredTeam(storage),
      );
      if (selection) {
        applyTeamSelection(selection);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [league, storage, applyTeamSelection]);

  const selectTeam = useCallback(
    (abbrev: string) => {
      if (!league) {
        return;
      }
      const normalized = abbrev.trim().toUpperCase();
      if (!league.teams.some((team) => team.abbrev.toUpperCase() === normalized)) {
        return;
      }
      applyTeamSelection(normalized);
    },
    [league, applyTeamSelection],
  );

  const modelOptions = useMemo(
    () =>
      league
        ? buildModelOptions(
            league.providers ?? [],
            league.defaultModel ? { defaultModelId: league.defaultModel } : undefined,
          )
        : [],
    [league],
  );

  const internalModelResolution = useMemo(() => {
    if (controlledModel) {
      return { modelId: selectedModelId, requestedId: selectedModelId, fallbackNotice: null };
    }
    if (leagueStatus !== 'ready' || !league) {
      return { modelId: null, requestedId: selectedModelId, fallbackNotice: null };
    }
    return resolveModelSelection(modelOptions, { queryModel: selectedModelId });
  }, [controlledModel, leagueStatus, league, modelOptions, selectedModelId]);

  const activeModelIdValue = internalModelResolution.modelId;
  const modelNotice =
    !controlledModel && leagueStatus === 'ready'
      ? internalModelResolution.fallbackNotice
      : null;

  useEffect(() => {
    if (controlledModel || leagueStatus !== 'ready' || !league) {
      return;
    }
    const resolvedId = internalModelResolution.modelId;
    if (resolvedId) {
      if (readStoredActiveModel(storage) !== resolvedId) {
        writeStoredActiveModel(storage, resolvedId);
      }
    } else {
      writeStoredActiveModel(storage, null);
    }
    if (typeof window !== 'undefined') {
      replaceUrl(modelSelectionUrl(window.location, resolvedId));
    }
  }, [
    controlledModel,
    leagueStatus,
    league,
    internalModelResolution.modelId,
    replaceUrl,
    storage,
  ]);

  useEffect(() => {
    if (controlledModel || typeof window === 'undefined') {
      return;
    }
    const handleModelPopState = () => {
      const queryModel = readQueryModel(window.location.search);
      setSelectedModelId(queryModel ?? readStoredActiveModel(storage) ?? null);
    };
    window.addEventListener('popstate', handleModelPopState);
    return () => window.removeEventListener('popstate', handleModelPopState);
  }, [controlledModel, storage]);

  const previousEffectiveModelRef = useRef<string | null>(null);
  useEffect(() => {
    if (activeModelIdValue === null) {
      return;
    }
    if (previousEffectiveModelRef.current === activeModelIdValue) {
      return;
    }
    const previous = previousEffectiveModelRef.current;
    previousEffectiveModelRef.current = activeModelIdValue;
    if (previous !== null) {
      setSelectedPlayerId(null);
      setModelChangeVersion((version) => version + 1);
    }
  }, [activeModelIdValue]);

  const activeProviderMeta: ProviderMeta | null = useMemo(
    () => selectActiveProviderMeta(league?.providers ?? [], activeModelIdValue),
    [league, activeModelIdValue],
  );

  const activeModelOption: ModelOption | null = useMemo(() => {
    const providerId = activeProviderMeta?.providerId ?? activeModelIdValue;
    if (!providerId) {
      return null;
    }
    return modelOptions.find((option) => option.providerId === providerId) ?? null;
  }, [activeProviderMeta, activeModelIdValue, modelOptions]);

  useEffect(() => {
    if (!league) {
      setActiveProviderTeams(null);
      setActiveModelStatus('idle');
      setActiveModelError(null);
      return;
    }
    if (
      !activeProviderMeta ||
      activeProviderMeta.status !== 'available' ||
      !activeProviderMeta.capabilities?.team
    ) {
      setActiveProviderTeams(null);
      setActiveModelStatus('unavailable');
      setActiveModelError(null);
      return;
    }

    const controller = new AbortController();
    setActiveProviderTeams(null);
    setActiveModelStatus('loading');
    setActiveModelError(null);

    const loadTeams = async (): Promise<ProviderTeamRecord[]> => {
      if (source.loadProviderTeams) {
        const slice = await source.loadProviderTeams(
          activeProviderMeta.providerId,
          controller.signal,
        );
        if (slice.providerId !== activeProviderMeta.providerId) {
          throw new Error(
            `Provider teams ${slice.providerId} do not match active model ${activeProviderMeta.providerId}.`,
          );
        }
        return slice.teams;
      }
      if (source.loadProvider) {
        const snapshot = await source.loadProvider(activeProviderMeta, controller.signal);
        if (snapshot.providerId !== activeProviderMeta.providerId) {
          throw new Error(
            `Provider snapshot ${snapshot.providerId} does not match active model ${activeProviderMeta.providerId}.`,
          );
        }
        legacySnapshotsRef.current.set(activeProviderMeta.providerId, snapshot);
        return snapshot.teams;
      }
      throw new Error('The data source does not provide provider team data.');
    };

    loadTeams()
      .then((teams) => {
        if (controller.signal.aborted) {
          return;
        }
        setActiveProviderTeams(teams);
        setActiveModelStatus('ready');
      })
      .catch((providerError: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setActiveProviderTeams(null);
        setActiveModelError(errorMessage(providerError));
        setActiveModelStatus('error');
      });

    return () => controller.abort();
  }, [league, activeProviderMeta, source, reloadVersion]);

  const resolveProviderMeta = useCallback(
    (providerId: ProviderId): ProviderMeta => {
      if (!league) {
        throw new Error('The league snapshot is not loaded.');
      }
      const meta = league.providers?.find((provider) => provider.providerId === providerId);
      if (!meta) {
        throw new Error(`Provider ${providerId} is missing from the league snapshot.`);
      }
      if (meta.status !== 'available') {
        throw new Error(meta.reason ?? `Provider ${providerId} is unavailable for this sync.`);
      }
      return meta;
    },
    [league],
  );

  const getLegacySnapshot = useCallback(
    async (meta: ProviderMeta, signal?: AbortSignal): Promise<ProviderSnapshot> => {
      const cached = legacySnapshotsRef.current.get(meta.providerId);
      if (cached) {
        return cached;
      }
      if (!source.loadProvider) {
        throw new Error('The data source does not provide provider data.');
      }
      const snapshot = await source.loadProvider(meta, signal);
      if (snapshot.providerId !== meta.providerId) {
        throw new Error(
          `Provider snapshot ${snapshot.providerId} does not match requested model ${meta.providerId}.`,
        );
      }
      legacySnapshotsRef.current.set(meta.providerId, snapshot);
      return snapshot;
    },
    [source],
  );

  const loadProviderTeamData = useCallback(
    (providerId: ProviderId, teamAbbrev: string, signal?: AbortSignal): Promise<ProviderSnapshot> => {
      const normalized = teamAbbrev.trim().toUpperCase();
      let meta: ProviderMeta;
      try {
        meta = resolveProviderMeta(providerId);
      } catch (error) {
        return Promise.reject(error);
      }
      if (!normalized) {
        return Promise.reject(
          new Error('A team abbreviation is required to load provider team data.'),
        );
      }
      const key = `${providerId}:${normalized}`;
      const cached = sliceCachesRef.current.team.get(key);
      if (cached) {
        return cached;
      }

      const promise = (async () => {
        if (
          source.loadProviderTeam &&
          source.loadProviderTeamShots &&
          source.loadProviderTeams &&
          source.loadProviderSkaters
        ) {
          const needsShots = meta.capabilities?.shotLevel === true;
          const [teamsSlice, teamSlice, forShots, againstShots] = await Promise.all([
            source.loadProviderTeams(providerId, signal),
            source.loadProviderTeam(providerId, normalized, signal),
            needsShots
              ? source.loadProviderTeamShots(providerId, normalized, 'for', signal)
              : Promise.resolve(null),
            needsShots
              ? source.loadProviderTeamShots(providerId, normalized, 'against', signal)
              : Promise.resolve(null),
          ]);
          if (teamSlice.providerId !== providerId || teamsSlice.providerId !== providerId) {
            throw new Error(`Provider slices do not match requested model ${providerId}.`);
          }
          return {
            schemaVersion: 1,
            season: league?.season ?? teamSlice.season,
            providerId,
            modelVersion: teamSlice.modelVersion,
            syncedAt: teamSlice.syncedAt,
            capabilities: teamSlice.capabilities,
            attribution: teamSlice.attribution,
            teams: teamsSlice.teams,
            games: teamSlice.games,
            skaters: teamSlice.skaters,
            goalies: teamSlice.goalies,
            shots: [...(forShots?.shots ?? []), ...(againstShots?.shots ?? [])],
          } satisfies ProviderSnapshot;
        }
        if (source.loadProvider) {
          return getLegacySnapshot(meta, signal);
        }
        throw new Error('The data source does not provide provider team slices.');
      })().catch((error) => {
        sliceCachesRef.current.team.delete(key);
        throw error;
      });

      sliceCachesRef.current.team.set(key, promise);
      return promise;
    },
    [getLegacySnapshot, league?.season, resolveProviderMeta, source],
  );

  const loadProviderSkaterSnapshot = useCallback(
    (providerId: ProviderId, signal?: AbortSignal): Promise<ProviderSnapshot> => {
      let meta: ProviderMeta;
      try {
        meta = resolveProviderMeta(providerId);
      } catch (error) {
        return Promise.reject(error);
      }
      const cached = sliceCachesRef.current.skaters.get(providerId);
      if (cached) {
        return cached;
      }

      const promise = (async () => {
        if (source.loadProviderSkaters) {
          const slice = await source.loadProviderSkaters(providerId, signal);
          if (slice.providerId !== providerId) {
            throw new Error(`Provider skaters do not match requested model ${providerId}.`);
          }
          return {
            schemaVersion: 1,
            season: slice.season,
            providerId,
            modelVersion: slice.modelVersion,
            syncedAt: slice.syncedAt,
            capabilities: slice.capabilities,
            attribution: slice.attribution,
            teams: [],
            games: [],
            skaters: slice.skaters,
            goalies: [],
            shots: [],
          } satisfies ProviderSnapshot;
        }
        if (source.loadProvider) {
          return getLegacySnapshot(meta, signal);
        }
        throw new Error('The data source does not provide provider skater slices.');
      })().catch((error) => {
        sliceCachesRef.current.skaters.delete(providerId);
        throw error;
      });

      sliceCachesRef.current.skaters.set(providerId, promise);
      return promise;
    },
    [getLegacySnapshot, resolveProviderMeta, source],
  );

  const loadProviderComparisonSnapshot = useCallback(
    (providerId: ProviderId, signal?: AbortSignal): Promise<ProviderSnapshot> => {
      let meta: ProviderMeta;
      try {
        meta = resolveProviderMeta(providerId);
      } catch (error) {
        return Promise.reject(error);
      }
      const cached = sliceCachesRef.current.comparison.get(providerId);
      if (cached) {
        return cached;
      }

      const promise = (async () => {
        if (
          source.loadProviderTeams &&
          source.loadProviderSkaters &&
          source.loadProviderGoalies
        ) {
          const [teamsSlice, skatersSlice, goaliesSlice] = await Promise.all([
            source.loadProviderTeams(providerId, signal),
            source.loadProviderSkaters(providerId, signal),
            source.loadProviderGoalies(providerId, signal),
          ]);
          if (
            teamsSlice.providerId !== providerId ||
            skatersSlice.providerId !== providerId ||
            goaliesSlice.providerId !== providerId
          ) {
            throw new Error(`Provider slices do not match requested model ${providerId}.`);
          }
          return {
            schemaVersion: 1,
            season: teamsSlice.season,
            providerId,
            modelVersion: teamsSlice.modelVersion,
            syncedAt: teamsSlice.syncedAt,
            capabilities: teamsSlice.capabilities,
            attribution: teamsSlice.attribution,
            teams: teamsSlice.teams,
            games: [],
            skaters: skatersSlice.skaters,
            goalies: goaliesSlice.goalies,
            shots: [],
          } satisfies ProviderSnapshot;
        }
        if (source.loadProvider) {
          return getLegacySnapshot(meta, signal);
        }
        throw new Error('The data source does not provide provider comparison slices.');
      })().catch((error) => {
        sliceCachesRef.current.comparison.delete(providerId);
        throw error;
      });

      sliceCachesRef.current.comparison.set(providerId, promise);
      return promise;
    },
    [getLegacySnapshot, resolveProviderMeta, source],
  );

  const loadPlayerIndex = useCallback(
    async (signal?: AbortSignal): Promise<PlayerIndex | null> => {
      if (!source.loadPlayerIndex) {
        return null;
      }
      return source.loadPlayerIndex(signal);
    },
    [source],
  );

  const loadPlayerStats = useCallback(
    async (signal?: AbortSignal): Promise<PlayerStatsIndex | null> => {
      if (!source.loadPlayerStats) {
        return null;
      }
      return source.loadPlayerStats(signal);
    },
    [source],
  );

  const loadTeamPayload = useCallback(
    async (teamAbbrev: string, signal?: AbortSignal): Promise<TeamPayload | null> => {
      if (!source.loadTeam) {
        return null;
      }
      return source.loadTeam(teamAbbrev.trim().toUpperCase(), signal);
    },
    [source],
  );

  const loadPlayerPayload = useCallback(
    async (playerId: number, signal?: AbortSignal): Promise<PlayerPayload | null> => {
      if (!source.loadPlayer) {
        return null;
      }
      return source.loadPlayer(playerId, signal);
    },
    [source],
  );

  const selectModel = useCallback(
    (modelId: string) => {
      if (!league) {
        return false;
      }
      const normalized = modelId.trim().toLowerCase();
      const option = modelOptions.find((entry) => entry.providerId === normalized);
      if (!option?.selectable) {
        return false;
      }
      setSelectedModelId(option.providerId);
      writeStoredActiveModel(storage, option.providerId);
      if (typeof window !== 'undefined') {
        replaceUrl(modelSelectionUrl(window.location, option.providerId));
      }
      return true;
    },
    [league, modelOptions, replaceUrl, storage],
  );

  const directory = useMemo(() => {
    if (!league) {
      return null;
    }
    return buildTeamDirectory(league, {
      activeProviderMeta,
      activeProviderTeams,
    });
  }, [league, activeProviderMeta, activeProviderTeams]);

  const selectedTeam = useMemo(
    () => directory?.teams.find((entry) => entry.team.abbrev === selectedTeamAbbrev) ?? null,
    [directory, selectedTeamAbbrev],
  );

  const retry = useCallback(() => {
    sliceCachesRef.current.team.clear();
    sliceCachesRef.current.skaters.clear();
    sliceCachesRef.current.comparison.clear();
    legacySnapshotsRef.current.clear();
    setReloadVersion((version) => version + 1);
  }, []);

  const value = useMemo<TeamContextValue>(
    () => ({
      leagueStatus,
      leagueError,
      league,
      directory,
      selectedTeamAbbrev,
      selectedTeam,
      selectTeam,
      activeModel: directory?.activeModel ?? null,
      activeModelId: activeModelIdValue,
      activeModelOption,
      activeProviderMeta,
      activeModelStatus,
      activeModelError,
      modelOptions,
      modelNotice,
      selectModel,
      loadPlayerIndex,
      loadPlayerStats,
      loadTeamPayload,
      loadPlayerPayload,
      loadProviderTeamData,
      loadProviderSkaterSnapshot,
      loadProviderComparisonSnapshot,
      selectedPlayerId,
      setSelectedPlayerId,
      teamChangeVersion,
      modelChangeVersion,
      retry,
    }),
    [
      leagueStatus,
      leagueError,
      league,
      directory,
      selectedTeamAbbrev,
      selectedTeam,
      selectTeam,
      activeModelIdValue,
      activeModelOption,
      activeProviderMeta,
      activeModelStatus,
      activeModelError,
      modelOptions,
      modelNotice,
      selectModel,
      loadPlayerIndex,
      loadPlayerStats,
      loadTeamPayload,
      loadPlayerPayload,
      loadProviderTeamData,
      loadProviderSkaterSnapshot,
      loadProviderComparisonSnapshot,
      selectedPlayerId,
      teamChangeVersion,
      modelChangeVersion,
      retry,
    ],
  );

  return <TeamContext.Provider value={value}>{children}</TeamContext.Provider>;
}

export function useTeamContext(): TeamContextValue {
  const context = useContext(TeamContext);
  if (!context) {
    throw new Error('useTeamContext must be used inside a TeamProvider.');
  }
  return context;
}

export function useTeamScopedState<T>(
  initialValue: T | (() => T),
): [T, Dispatch<SetStateAction<T>>] {
  const { selectedTeamAbbrev, teamChangeVersion, modelChangeVersion } = useTeamContext();
  const [state, setState] = useState(initialValue);
  const scopeRef = useRef({
    abbrev: selectedTeamAbbrev,
    version: teamChangeVersion,
    modelVersion: modelChangeVersion,
  });

  if (
    scopeRef.current.abbrev !== selectedTeamAbbrev ||
    scopeRef.current.version !== teamChangeVersion ||
    scopeRef.current.modelVersion !== modelChangeVersion
  ) {
    scopeRef.current = {
      abbrev: selectedTeamAbbrev,
      version: teamChangeVersion,
      modelVersion: modelChangeVersion,
    };
    setState(
      typeof initialValue === 'function' ? (initialValue as () => T)() : initialValue,
    );
  }

  return [state, setState];
}
