import { scaleLinear } from 'd3-scale';
import type {
  PlayerRef,
  ProviderPlayerRecord,
  ProviderSnapshot,
  ProviderValueMetadata,
} from '../types/data';
import { deriveTeamAnalytics, type MetricResult } from './derivedAnalytics';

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
  gamesPlayedByPlayer?: ReadonlyMap<number, number | null> | null;
}

function cloneMetadata(metadata: ProviderValueMetadata): ProviderValueMetadata {
  return {
    ...metadata,
    attribution: { ...metadata.attribution },
  };
}

function snapshotMetadata(snapshot: ProviderSnapshot): ProviderValueMetadata {
  return cloneMetadata({
    providerId: snapshot.providerId,
    modelVersion: snapshot.modelVersion,
    syncedAt: snapshot.syncedAt,
    attribution: snapshot.attribution,
  });
}

function unavailableLeaders(
  reason: string,
  metadata: ProviderValueMetadata,
): MetricResult<FinishingLeadersData> {
  return {
    value: null,
    provenance: 'unavailable',
    reason,
    metadata: cloneMetadata(metadata),
  };
}

function finiteNonNegative(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function stringField(record: ProviderPlayerRecord, ...fields: string[]): string | null {
  for (const field of fields) {
    const value = (record as Record<string, unknown>)[field];
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

function resolveGamesPlayed(
  record: ProviderPlayerRecord,
  gamesPlayedByPlayer: ReadonlyMap<number, number | null> | null | undefined,
): number | null {
  const fromOfficial = gamesPlayedByPlayer?.get(record.playerId);
  if (typeof fromOfficial === 'number' && Number.isFinite(fromOfficial) && fromOfficial >= 0) {
    return fromOfficial;
  }
  return finiteNonNegative(record.gamesPlayed);
}

function resolveName(
  record: ProviderPlayerRecord,
  playerRef: PlayerRef | undefined,
): string {
  const refName = playerRef?.name?.trim();
  if (refName) {
    return refName;
  }
  const providerName = stringField(record, 'playerName');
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
    return unavailableLeaders(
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
    return unavailableLeaders(
      `Provider ${snapshot.providerId} does not include skater records for ${normalized}.`,
      metadata,
    );
  }

  let excludedCount = 0;
  const eligible: Array<{
    record: ProviderPlayerRecord;
    goals: number;
    xg: number;
    goalsMinusXg: number;
  }> = [];
  for (const record of teamRecords) {
    const goals = finiteNonNegative(record.goals);
    const xg = finiteNonNegative(record.xg);
    if (goals === null || xg === null) {
      excludedCount += 1;
      continue;
    }
    eligible.push({
      record,
      goals,
      xg,
      goalsMinusXg: goals - xg,
    });
  }

  if (eligible.length === 0) {
    return unavailableLeaders(
      `Provider ${snapshot.providerId} skater records for ${normalized} are missing goals or xG values.`,
      metadata,
    );
  }

  eligible.sort(
    (left, right) =>
      right.goalsMinusXg - left.goalsMinusXg ||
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
    const { record, goals, xg, goalsMinusXg } = entry;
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
      positionCode:
        playerRef?.positionCode ??
        stringField(record, 'positionCode', 'position'),
      headshotUrl: playerRef?.headshotUrl ?? null,
      gamesPlayed: resolveGamesPlayed(record, options.gamesPlayedByPlayer),
      goals,
      xg,
      goalsMinusXg,
      bar,
    };
  });

  const analytics = deriveTeamAnalytics(snapshot, normalized);
  return {
    value: {
      metadata: cloneMetadata(metadata),
      teamAbbrev: normalized,
      leaders,
      excludedCount,
      maxAbsGoalsMinusXg,
      teamTotal: analytics.metrics.goalsMinusXgFor,
      teamGoalsFor: analytics.metrics.goalsFor.value,
      teamXgFor: analytics.metrics.xgFor.value,
    },
    provenance: 'derived',
    reason: null,
    metadata: cloneMetadata(metadata),
  };
}
