import { scaleLinear } from 'd3-scale';
import type {
  PlayerRef,
  ProviderPlayerRecord,
  ProviderSnapshot,
  ProviderValueMetadata,
} from '../types/data';
import {
  derivedMetric,
  deriveGoalsMinusXg,
  deriveTeamAnalytics,
  snapshotMetadata,
  unavailableMetric,
  type MetricResult,
} from './derivedAnalytics';
export interface FinishingOfficialStats {
  goals: number | null;
  gamesPlayed: number | null;
}

export interface FinishingLeaderBar {
  side: 'positive' | 'negative' | 'neutral';
  leftPct: number;
  widthPct: number;
}

export interface FinishingLeaderRow {
  rank: number;
  playerId: number;
  name: string;
  positionCode: string | null;
  headshotUrl: string | null;
  gamesPlayed: number | null;
  goals: number;
  xg: number;
  goalsMinusXg: number;
  bar: FinishingLeaderBar;
}

export interface FinishingLeadersData {
  metadata: ProviderValueMetadata;
  teamAbbrev: string;
  leaders: FinishingLeaderRow[];
  excludedCount: number;
  maxAbsGoalsMinusXg: number;
  teamTotal: MetricResult<number>;
  teamGoalsFor: number | null;
  teamXgFor: number | null;
}

export interface FinishingLeadersOptions {
  players?: readonly PlayerRef[] | null;
  officialStatsByPlayer?: ReadonlyMap<number, FinishingOfficialStats> | null;
  officialTeamGoalsFor?: number | null;
}

function finiteNonNegative(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function resolveGamesPlayed(
  record: ProviderPlayerRecord,
  officialStats: FinishingOfficialStats | undefined,
): number | null {
  return finiteNonNegative(officialStats?.gamesPlayed) ?? finiteNonNegative(record.gamesPlayed);
}

function resolveName(
  record: ProviderPlayerRecord,
  playerRef: PlayerRef | undefined,
): string {
  const refName = playerRef?.name?.trim();
  if (refName) {
    return refName;
  }
  const providerName = record.playerName?.trim();
  if (providerName) {
    return providerName;
  }
  return `Player ${record.playerId}`;
}

export function buildFinishingLeaders(
  snapshot: ProviderSnapshot,
  teamAbbrev: string,
  options: FinishingLeadersOptions = {},
): MetricResult<FinishingLeadersData> {
  const normalized = teamAbbrev.trim().toUpperCase();
  const metadata = snapshotMetadata(snapshot);
  if (!snapshot.capabilities.skater) {
    return unavailableMetric<FinishingLeadersData>(
      `Provider ${snapshot.providerId} does not publish skater data (skater capability unavailable).`,
      metadata,
    );
  }

  const playersById = new Map(
    (options.players ?? []).map((player) => [player.playerId, player] as const),
  );
  const teamRecords = snapshot.skaters.filter(
    (record) => record.teamAbbrev.trim().toUpperCase() === normalized,
  );
  if (teamRecords.length === 0) {
    return unavailableMetric<FinishingLeadersData>(
      `Provider ${snapshot.providerId} does not include skater records for ${normalized}.`,
      metadata,
    );
  }

  let excludedCount = 0;
  const eligible: Array<{
    record: ProviderPlayerRecord;
    officialStats: FinishingOfficialStats | undefined;
    goals: number;
    xg: number;
    rawGoalsMinusXg: number;
    goalsMinusXg: number;
  }> = [];
  for (const record of teamRecords) {
    const officialStats = options.officialStatsByPlayer?.get(record.playerId);
    const goals = finiteNonNegative(officialStats?.goals ?? record.goals);
    const xg = finiteNonNegative(record.xg);
    if (goals === null || xg === null) {
      excludedCount += 1;
      continue;
    }
    const rawGoalsMinusXg = goals - xg;
    eligible.push({
      record,
      officialStats,
      goals,
      xg,
      rawGoalsMinusXg,
      goalsMinusXg: Number(rawGoalsMinusXg.toFixed(1)),
    });
  }

  if (eligible.length === 0) {
    return unavailableMetric<FinishingLeadersData>(
      `Provider ${snapshot.providerId} skater records for ${normalized} are missing goals or xG values.`,
      metadata,
    );
  }

  eligible.sort(
    (left, right) =>
      right.rawGoalsMinusXg - left.rawGoalsMinusXg ||
      right.goals - left.goals ||
      left.record.playerId - right.record.playerId,
  );
  const top = eligible.slice(0, 5);
  const maxAbsGoalsMinusXg = Math.max(...top.map((entry) => Math.abs(entry.goalsMinusXg)), 0);
  const scale =
    maxAbsGoalsMinusXg > 0
      ? scaleLinear()
          .domain([-maxAbsGoalsMinusXg, maxAbsGoalsMinusXg])
          .range([0, 100])
          .clamp(true)
      : null;
  const zeroPct = scale ? scale(0) : 50;

  const leaders: FinishingLeaderRow[] = top.map((entry, index) => {
    const { record, officialStats, goals, xg, goalsMinusXg } = entry;
    const playerRef = playersById.get(record.playerId);
    const mapped = scale ? Number(scale(goalsMinusXg).toFixed(2)) : zeroPct;
    const bar: FinishingLeaderBar =
      goalsMinusXg === 0 || !scale
        ? { side: 'neutral', leftPct: 50, widthPct: 0 }
        : {
            side: goalsMinusXg > 0 ? 'positive' : 'negative',
            leftPct: Number(Math.min(zeroPct, mapped).toFixed(2)),
            widthPct: Number(Math.abs(mapped - zeroPct).toFixed(2)),
          };

    return {
      rank: index + 1,
      playerId: record.playerId,
      name: resolveName(record, playerRef),
      positionCode: playerRef?.positionCode ?? null,
      headshotUrl: playerRef?.headshotUrl ?? null,
      gamesPlayed: resolveGamesPlayed(record, officialStats),
      goals,
      xg,
      goalsMinusXg,
      bar,
    };
  });

  const analytics = deriveTeamAnalytics(snapshot, normalized);
  const officialTeamGoalsFor = finiteNonNegative(options.officialTeamGoalsFor);
  const teamGoalsFor = officialTeamGoalsFor ?? analytics.metrics.goalsFor.value;
  const teamTotal =
    officialTeamGoalsFor === null
      ? analytics.metrics.goalsMinusXgFor
      : deriveGoalsMinusXg(
          officialTeamGoalsFor,
          analytics.metrics.xgFor.value,
          analytics.metadata,
          { goals: 'Official team goals for', xg: 'provider xG for' },
        );
  return derivedMetric<FinishingLeadersData>(
    {
      metadata,
      teamAbbrev: normalized,
      leaders,
      excludedCount,
      maxAbsGoalsMinusXg,
      teamTotal,
      teamGoalsFor,
      teamXgFor: analytics.metrics.xgFor.value,
    },
    metadata,
  );
}
