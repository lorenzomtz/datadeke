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
  ProviderId,
  ProviderMeta,
  ProviderSnapshot,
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
  activeModelStatus: ActiveModelStatus;
  activeModelError: string | null;
  activeProviderSnapshot: ProviderSnapshot | null;
  modelOptions: ModelOption[];
  modelNotice: string | null;
  selectModel: (modelId: string) => boolean;
  loadProviderSnapshot: (
    providerId: ProviderId,
    signal?: AbortSignal,
  ) => Promise<ProviderSnapshot>;
  loadPlayerIndex: (signal?: AbortSignal) => Promise<PlayerIndex | null>;
  loadTeamPayload: (
    teamAbbrev: string,
    signal?: AbortSignal,
  ) => Promise<TeamPayload | null>;
  loadPlayerPayload: (
    playerId: number,
    signal?: AbortSignal,
  ) => Promise<PlayerPayload | null>;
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
  const [activeProviderSnapshot, setActiveProviderSnapshot] = useState<ProviderSnapshot | null>(null);
  const [activeModelStatus, setActiveModelStatus] = useState<ActiveModelStatus>('idle');
  const [activeModelError, setActiveModelError] = useState<string | null>(null);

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

  const loadProviderSnapshot = useCallback(
    async (providerId: ProviderId, signal?: AbortSignal): Promise<ProviderSnapshot> => {
      if (!league) {
        throw new Error('The league snapshot is not loaded.');
      }
      const meta = league.providers?.find((provider) => provider.providerId === providerId);
      if (!meta) {
        throw new Error(`Provider ${providerId} is missing from the league snapshot.`);
      }
      if (meta.status !== 'available' || !meta.href) {
        throw new Error(meta.reason ?? `Provider ${providerId} is unavailable for this sync.`);
      }
      const snapshot = await source.loadProvider(meta, signal);
      if (snapshot.providerId !== providerId) {
        throw new Error(
          `Provider snapshot ${snapshot.providerId} does not match requested model ${providerId}.`,
        );
      }
      return snapshot;
    },
    [league, source],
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

  useEffect(() => {
    if (!league) {
      setActiveProviderSnapshot(null);
      setActiveModelStatus('idle');
      setActiveModelError(null);
      return;
    }
    if (!activeProviderMeta) {
      setActiveProviderSnapshot(null);
      setActiveModelStatus('unavailable');
      setActiveModelError(null);
      return;
    }
    if (!activeProviderMeta.capabilities?.team || !activeProviderMeta.href) {
      setActiveProviderSnapshot(null);
      setActiveModelStatus('unavailable');
      setActiveModelError(null);
      return;
    }

    const controller = new AbortController();
    setActiveProviderSnapshot(null);
    setActiveModelStatus('loading');
    setActiveModelError(null);

    source
      .loadProvider(activeProviderMeta, controller.signal)
      .then((snapshot) => {
        if (controller.signal.aborted) {
          return;
        }
        if (snapshot.providerId !== activeProviderMeta.providerId) {
          throw new Error(
            `Provider snapshot ${snapshot.providerId} does not match active model ${activeProviderMeta.providerId}.`,
          );
        }
        setActiveProviderSnapshot(snapshot);
        setActiveModelStatus('ready');
      })
      .catch((providerError: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setActiveProviderSnapshot(null);
        setActiveModelError(errorMessage(providerError));
        setActiveModelStatus('error');
      });

    return () => controller.abort();
  }, [league, activeProviderMeta, source]);

  const directory = useMemo(() => {
    if (!league) {
      return null;
    }
    return buildTeamDirectory(league, {
      activeProviderMeta,
      activeProviderSnapshot,
    });
  }, [league, activeProviderMeta, activeProviderSnapshot]);

  const selectedTeam = useMemo(
    () => directory?.teams.find((entry) => entry.team.abbrev === selectedTeamAbbrev) ?? null,
    [directory, selectedTeamAbbrev],
  );

  const retry = useCallback(() => {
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
      activeModelStatus,
      activeModelError,
      activeProviderSnapshot,
      modelOptions,
      modelNotice,
      selectModel,
      loadProviderSnapshot,
      loadPlayerIndex,
      loadTeamPayload,
      loadPlayerPayload,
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
      activeModelStatus,
      activeModelError,
      activeProviderSnapshot,
      modelOptions,
      modelNotice,
      selectModel,
      loadProviderSnapshot,
      loadPlayerIndex,
      loadTeamPayload,
      loadPlayerPayload,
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
