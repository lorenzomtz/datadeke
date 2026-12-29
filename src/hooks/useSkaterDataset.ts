import { useEffect, useMemo } from 'react';
import { usePlayersData } from '../context/PlayersDataContext';
import { useTeamContext } from '../context/TeamContext';
import {
  ALL_LEAGUE_MIN_GAMES_PLAYED,
  buildSkaterDataset,
  normalizeSkaterTeamAbbrev,
  type SkaterDatasetData,
  type SkaterScope,
} from '../lib/skaterDataset';
import type { MetricResult } from '../lib/derivedAnalytics';
import { useActiveProviderSkaters } from './useTeamProviderData';
import { usePlayerIndex } from './usePlayerIndex';

export interface UseSkaterDatasetOptions {
  scope: SkaterScope;
}

export interface UseSkaterDatasetResult {
  status: 'loading' | 'ready' | 'error' | 'unavailable';
  result: MetricResult<SkaterDatasetData> | null;
  data: SkaterDatasetData | null;
  error: string | null;
  retry: () => void;
}

export function useSkaterDataset(
  options: UseSkaterDatasetOptions,
): UseSkaterDatasetResult {
  const { leagueStatus, selectedTeam, selectedTeamAbbrev } = useTeamContext();
  const {
    status: skaterDataStatus,
    snapshot: skaterSnapshot,
    error: skaterDataError,
    retry: retrySkaters,
  } = useActiveProviderSkaters();
  const { players, status: playerIndexStatus } = usePlayerIndex();
  const { officialStatsByPlayer, requestOfficialStats } = usePlayersData();
  const teamAbbrev =
    normalizeSkaterTeamAbbrev(selectedTeam?.team.abbrev) ||
    normalizeSkaterTeamAbbrev(selectedTeamAbbrev);

  const targetPlayers = useMemo(
    () =>
      (players ?? []).filter(
        (player) =>
          player.positionGroup !== 'goalie' &&
          (options.scope === 'all' ||
            normalizeSkaterTeamAbbrev(player.teamAbbrev) === teamAbbrev),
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
      skaterDataStatus !== 'ready' ||
      !skaterSnapshot ||
      playerIndexStatus !== 'ready' ||
      !statsReady
    ) {
      return null;
    }
    return buildSkaterDataset(
      skaterSnapshot,
      players,
      officialStatsByPlayer,
      {
        scope: options.scope,
        selectedTeamAbbrev: teamAbbrev,
        minGamesPlayed: ALL_LEAGUE_MIN_GAMES_PLAYED,
      },
    );
  }, [
    skaterDataStatus,
    skaterSnapshot,
    leagueStatus,
    officialStatsByPlayer,
    options.scope,
    playerIndexStatus,
    players,
    statsReady,
    teamAbbrev,
  ]);

  if (skaterDataStatus === 'error') {
    return {
      status: 'error',
      result: null,
      data: null,
      error: skaterDataError,
      retry: retrySkaters,
    };
  }
  if (skaterDataStatus === 'unavailable') {
    return {
      status: 'unavailable',
      result: null,
      data: null,
      error: null,
      retry: retrySkaters,
    };
  }
  return {
    status: result ? 'ready' : 'loading',
    result,
    data: result?.value ?? null,
    error: null,
    retry: retrySkaters,
  };
}
