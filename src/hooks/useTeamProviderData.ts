import { useCallback, useEffect, useState } from 'react';
import { useTeamContext } from '../context/TeamContext';
import type { ProviderSnapshot } from '../types/data';

export type ProviderDataStatus = 'loading' | 'ready' | 'unavailable' | 'error';

export interface ProviderDataState {
  status: ProviderDataStatus;
  snapshot: ProviderSnapshot | null;
  error: string | null;
  retry: () => void;
}

type LocalStatus = 'idle' | 'loading' | 'ready' | 'error';

function combineStatus({
  leagueStatus,
  leagueError,
  activeModelStatus,
  activeModelError,
  localStatus,
  localError,
}: {
  leagueStatus: 'loading' | 'ready' | 'error';
  leagueError: string | null;
  activeModelStatus: 'idle' | 'loading' | 'ready' | 'unavailable' | 'error';
  activeModelError: string | null;
  localStatus: LocalStatus;
  localError: string | null;
}): { status: ProviderDataStatus; error: string | null } {
  if (leagueStatus === 'error') {
    return { status: 'error', error: leagueError };
  }
  if (activeModelStatus === 'unavailable') {
    return { status: 'unavailable', error: null };
  }
  if (activeModelStatus === 'error') {
    return { status: 'error', error: activeModelError };
  }
  if (leagueStatus !== 'ready' || activeModelStatus !== 'ready') {
    return { status: 'loading', error: null };
  }
  if (localStatus === 'error') {
    return { status: 'error', error: localError };
  }
  if (localStatus !== 'ready') {
    return { status: 'loading', error: null };
  }
  return { status: 'ready', error: null };
}

export function useTeamProviderData(): ProviderDataState {
  const {
    leagueStatus,
    leagueError,
    activeModelStatus,
    activeModelError,
    activeModelOption,
    activeProviderMeta,
    selectedTeamAbbrev,
    loadProviderTeamData,
  } = useTeamContext();
  const [localStatus, setLocalStatus] = useState<LocalStatus>('idle');
  const [localError, setLocalError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<ProviderSnapshot | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);
  const providerId = activeModelOption?.providerId ?? activeProviderMeta?.providerId ?? null;

  useEffect(() => {
    if (
      leagueStatus !== 'ready' ||
      activeModelStatus !== 'ready' ||
      !selectedTeamAbbrev ||
      !providerId
    ) {
      setLocalStatus('idle');
      setLocalError(null);
      setSnapshot(null);
      return;
    }
    const controller = new AbortController();
    setLocalStatus('loading');
    setLocalError(null);
    setSnapshot((current) => {
      if (current && current.providerId !== providerId) {
        return null;
      }
      return current;
    });
    loadProviderTeamData(providerId, selectedTeamAbbrev, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) {
          return;
        }
        setSnapshot(loaded);
        setLocalStatus('ready');
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setSnapshot(null);
        setLocalError(error instanceof Error ? error.message : String(error));
        setLocalStatus('error');
      });
    return () => controller.abort();
  }, [
    activeModelStatus,
    leagueStatus,
    loadProviderTeamData,
    providerId,
    reloadVersion,
    selectedTeamAbbrev,
  ]);

  const retry = useCallback(() => {
    setReloadVersion((version) => version + 1);
  }, []);

  const combined = combineStatus({
    leagueStatus,
    leagueError,
    activeModelStatus,
    activeModelError,
    localStatus,
    localError,
  });
  return {
    status: combined.status,
    snapshot: combined.status === 'ready' ? snapshot : null,
    error: combined.error,
    retry,
  };
}

export function useActiveProviderSkaters(): ProviderDataState {
  const {
    leagueStatus,
    leagueError,
    activeModelStatus,
    activeModelError,
    activeModelOption,
    activeProviderMeta,
    loadProviderSkaterSnapshot,
  } = useTeamContext();
  const [localStatus, setLocalStatus] = useState<LocalStatus>('idle');
  const [localError, setLocalError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<ProviderSnapshot | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);
  const providerId = activeModelOption?.providerId ?? activeProviderMeta?.providerId ?? null;

  useEffect(() => {
    if (leagueStatus !== 'ready' || activeModelStatus !== 'ready' || !providerId) {
      setLocalStatus('idle');
      setLocalError(null);
      setSnapshot(null);
      return;
    }
    const controller = new AbortController();
    setLocalStatus('loading');
    setLocalError(null);
    loadProviderSkaterSnapshot(providerId, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) {
          return;
        }
        setSnapshot(loaded);
        setLocalStatus('ready');
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setSnapshot(null);
        setLocalError(error instanceof Error ? error.message : String(error));
        setLocalStatus('error');
      });
    return () => controller.abort();
  }, [
    activeModelStatus,
    leagueStatus,
    loadProviderSkaterSnapshot,
    providerId,
    reloadVersion,
  ]);

  const retry = useCallback(() => {
    setReloadVersion((version) => version + 1);
  }, []);

  const combined = combineStatus({
    leagueStatus,
    leagueError,
    activeModelStatus,
    activeModelError,
    localStatus,
    localError,
  });
  return {
    status: combined.status,
    snapshot: combined.status === 'ready' ? snapshot : null,
    error: combined.error,
    retry,
  };
}
