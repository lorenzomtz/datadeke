import { useEffect, useState } from 'react';
import { useTeamContext } from '../context/TeamContext';
import type { PlayerRef } from '../types/data';

export type PlayerIndexStatus = 'idle' | 'loading' | 'ready';

export function usePlayerIndex(): {
  players: readonly PlayerRef[] | null;
  status: PlayerIndexStatus;
} {
  const { leagueStatus, loadPlayerIndex } = useTeamContext();
  const [players, setPlayers] = useState<readonly PlayerRef[] | null>(null);
  const [status, setStatus] = useState<PlayerIndexStatus>('idle');

  useEffect(() => {
    if (leagueStatus !== 'ready') {
      setStatus('idle');
      return;
    }
    const controller = new AbortController();
    setStatus('loading');
    loadPlayerIndex(controller.signal)
      .then((index) => {
        if (controller.signal.aborted) {
          return;
        }
        setPlayers(index?.players ?? []);
        setStatus('ready');
      })
      .catch(() => {
        if (controller.signal.aborted) {
          return;
        }
        setPlayers([]);
        setStatus('ready');
      });
    return () => controller.abort();
  }, [leagueStatus, loadPlayerIndex]);

  return { players, status };
}
