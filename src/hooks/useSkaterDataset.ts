import { useEffect, useMemo } from 'react';
import { usePlayersData } from '../context/PlayersDataContext';
import { useTeamContext } from '../context/TeamContext';
import {
  ALL_LEAGUE_MIN_GAMES_PLAYED,
  buildSkaterDataset,
  type SkaterDatasetData,
  type SkaterScope,
} from '../lib/skaterDataset';
import type { MetricResult } from '../lib/derivedAnalytics';
import { usePlayerIndex } from './usePlayerIndex';

export interface UseSkaterDatasetOptions {
  scope: SkaterScope;
  selectedTeamAbbrev?: string | null;
  minGamesPlayed?: number;
}

export interface UseSkaterDatasetResult {
  status: 'loading' | 'ready';
  result: MetricResult<SkaterDatasetData> | null;
  data: SkaterDatasetData | null;
}

function normalizeAbbrev(value: unknown): string {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

export function useSkaterDataset(
  options: UseSkaterDatasetOptions,
): UseSkaterDatasetResult {
  const {
    leagueStatus,
    selectedTeam,
    selectedTeamAbbrev,
    activeModelStatus,
    activeProviderSnapshot,
  } = useTeamContext();
  const { players, status: playerIndexStatus } = usePlayerIndex();
  const { officialStatsByPlayer, requestOfficialStats } = usePlayersData();
  const teamAbbrev =
    normalizeAbbrev(options.selectedTeamAbbrev) ||
    normalizeAbbrev(selectedTeam?.team.abbrev) ||
    normalizeAbbrev(selectedTeamAbbrev);

  const targetPlayers = useMemo(
    () =>
      (players ?? []).filter(
        (player) =>
          player.positionGroup !== 'goalie' &&
          (options.scope === 'all' ||
            normalizeAbbrev(player.teamAbbrev) === teamAbbrev),
      ),
    [options.scope, players, teamAbbrev],
  );

  useEffect(() => {
    if (playerIndexStatus !== 'ready' || targetPlayers.length === 0) {
      return;
    }
    requestOfficialStats(targetPlayers.map((player) => player.playerId));
  }, [playerIndexStatus, requestOfficialStats, targetPlayers]);

  const statsReady = targetPlayers.every((player) =>
    officialStatsByPlayer.has(player.playerId),
  );

  const result = useMemo(() => {
    if (
      leagueStatus !== 'ready' ||
      activeModelStatus !== 'ready' ||
      !activeProviderSnapshot ||
      playerIndexStatus !== 'ready' ||
      !statsReady
    ) {
      return null;
    }
    return buildSkaterDataset(
      activeProviderSnapshot,
      players,
      officialStatsByPlayer,
      {
        scope: options.scope,
        selectedTeamAbbrev: teamAbbrev,
        minGamesPlayed:
          options.minGamesPlayed ?? ALL_LEAGUE_MIN_GAMES_PLAYED,
      },
    );
  }, [
    activeModelStatus,
    activeProviderSnapshot,
    leagueStatus,
    officialStatsByPlayer,
    options.minGamesPlayed,
    options.scope,
    playerIndexStatus,
    players,
    statsReady,
    teamAbbrev,
  ]);

  return {
    status: result ? 'ready' : 'loading',
    result,
    data: result?.value ?? null,
  };
}
