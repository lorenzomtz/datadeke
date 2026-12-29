import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  createEmptySkaterOfficialStats,
  parseSkaterOfficialStats,
  type SkaterOfficialStats,
  type SkaterScope,
} from '../lib/skaterDataset';
import { useTeamContext, useTeamScopedState } from './TeamContext';

const OFFICIAL_STATS_BATCH_SIZE = 24;

interface PlayersDataContextValue {
  officialStatsByPlayer: ReadonlyMap<number, SkaterOfficialStats>;
  requestOfficialStats: (playerIds: readonly number[]) => void;
  scope: SkaterScope;
  setScope: (scope: SkaterScope) => void;
}

const PlayersDataContext = createContext<PlayersDataContextValue | null>(null);

export function PlayersDataProvider({ children }: { children: ReactNode }) {
  const { loadPlayerPayload, loadPlayerStats } = useTeamContext();
  const loadPlayerPayloadRef = useRef(loadPlayerPayload);
  loadPlayerPayloadRef.current = loadPlayerPayload;
  const [officialStatsByPlayer, setOfficialStatsByPlayer] = useState<
    Map<number, SkaterOfficialStats>
  >(new Map());
  const [scope, setScope] = useTeamScopedState<SkaterScope>('selected');
  const requestedRef = useRef<Set<number>>(new Set());
  const queueRef = useRef<number[]>([]);
  const runningRef = useRef(false);
  const mountedRef = useRef(true);
  const controllerRef = useRef(new AbortController());
  const statsModeRef = useRef<'loading' | 'slice' | 'legacy'>('loading');

  useEffect(() => {
    mountedRef.current = true;
    const controller = new AbortController();
    controllerRef.current = controller;
    return () => {
      mountedRef.current = false;
      controller.abort();
    };
  }, []);

  const runQueue = useCallback(() => {
    if (runningRef.current || statsModeRef.current !== 'legacy') {
      return;
    }
    runningRef.current = true;
    void (async () => {
      while (mountedRef.current && queueRef.current.length > 0) {
        const chunk = queueRef.current.splice(0, OFFICIAL_STATS_BATCH_SIZE);
        const results = await Promise.all(
          chunk.map(async (playerId) => {
            for (let attempt = 0; attempt < 2; attempt += 1) {
              try {
                const payload = await loadPlayerPayloadRef.current(
                  playerId,
                  controllerRef.current.signal,
                );
                return [
                  playerId,
                  payload
                    ? parseSkaterOfficialStats(payload.player.seasonStats)
                    : createEmptySkaterOfficialStats(),
                ] as const;
              } catch {
                if (attempt === 1) {
                  break;
                }
              }
            }
            return [playerId, createEmptySkaterOfficialStats()] as const;
          }),
        );
        if (!mountedRef.current) {
          break;
        }
        setOfficialStatsByPlayer((current) => {
          const next = new Map(current);
          for (const [playerId, stats] of results) {
            next.set(playerId, stats);
          }
          return next;
        });
      }
      runningRef.current = false;
    })();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    loadPlayerStats(controller.signal)
      .then((index) => {
        if (cancelled) {
          return;
        }
        if (index) {
          const next = new Map<number, SkaterOfficialStats>();
          for (const entry of index.players) {
            next.set(entry.playerId, parseSkaterOfficialStats(entry.seasonStats));
          }
          statsModeRef.current = 'slice';
          setOfficialStatsByPlayer(next);
          return;
        }
        statsModeRef.current = 'legacy';
        runQueue();
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        statsModeRef.current = 'legacy';
        runQueue();
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [loadPlayerStats, runQueue]);

  const requestOfficialStats = useCallback(
    (playerIds: readonly number[]) => {
      if (statsModeRef.current === 'slice') {
        return;
      }
      const added: number[] = [];
      for (const raw of playerIds) {
        if (
          typeof raw !== 'number' ||
          !Number.isInteger(raw) ||
          raw <= 0 ||
          requestedRef.current.has(raw)
        ) {
          continue;
        }
        requestedRef.current.add(raw);
        added.push(raw);
      }
      if (added.length === 0) {
        return;
      }
      queueRef.current.push(...added);
      if (statsModeRef.current === 'legacy') {
        runQueue();
      }
    },
    [runQueue],
  );

  const value = useMemo<PlayersDataContextValue>(
    () => ({ officialStatsByPlayer, requestOfficialStats, scope, setScope }),
    [officialStatsByPlayer, requestOfficialStats, scope, setScope],
  );

  return (
    <PlayersDataContext.Provider value={value}>
      {children}
    </PlayersDataContext.Provider>
  );
}

export function usePlayersData(): PlayersDataContextValue {
  const context = useContext(PlayersDataContext);
  if (!context) {
    throw new Error('usePlayersData must be used inside a PlayersDataProvider.');
  }
  return context;
}
